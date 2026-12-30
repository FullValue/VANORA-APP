-- Le Cercle VANORA : rattachement des achats par numéro de carte ou compte Shopify, contrôle quotidien des
-- commandes, stock des offres VIP et produits éligibles aux bons.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 032 et 033, et avant de redéployer les fonctions
-- « shopify-orders » et « cercle ». Rejouable ; à rejouer si 032 est exécuté de nouveau. N'active rien.

-- --- 1. À quel membre appartient une commande Shopify ?
-- Un compte Shopify n'est lié qu'à un seul membre
create unique index if not exists cercle_members_shopify_customer
  on cercle_members (shopify_customer_id) where shopify_customer_id is not null;

-- Dans l'ordre : compte de l'app, numéro de carte saisi au panier, compte Shopify déjà connu, puis e-mail.
-- « personnel » : l'e-mail de la commande est celui du membre (ou la commande vient de son app). Sinon la commande
-- rapporte des points mais n'apparaît pas dans son compte : elle contient l'adresse de quelqu'un d'autre.
create or replace function cercle_member_of(p_app text, p_card text, p_customer text, p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_via text;
  v_card text := gift_code_clean(p_card);
  v_email text := lower(trim(coalesce(p_email, '')));
  v_unknown boolean := false;
  v_same boolean;
begin
  if p_app ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    select u.id into v_user from auth.users u where u.id = p_app::uuid;
    v_via := 'app';
  end if;
  if v_user is null and v_card <> '' then
    if v_card ~ '^VM[0-9A-F]{10}$' then
      select u.id into v_user from auth.users u where member_code(u.id) = v_card;
    end if;
    v_via := 'carte';
    v_unknown := v_user is null;
  end if;
  if v_user is null and p_customer is not null then
    select m.user_id into v_user from cercle_members m where m.shopify_customer_id = p_customer;
    v_via := 'client_shopify';
  end if;
  if v_user is null and v_email <> '' then
    v_user := cercle_user_by_email(v_email);
    v_via := 'email';
  end if;
  if v_user is null then
    return jsonb_build_object('user_id', null, 'carte_inconnue', v_unknown);
  end if;
  v_same := v_email <> '' and exists (select 1 from auth.users u where u.id = v_user and lower(u.email) = v_email);
  -- Même e-mail des deux côtés : le compte Shopify est retenu, et servira même si l'e-mail change.
  -- Jamais sur la seule foi d'une carte : on peut commander avec la carte d'un proche.
  if v_same and p_customer is not null
     and not exists (select 1 from cercle_members m where m.shopify_customer_id = p_customer) then
    insert into cercle_members (user_id, shopify_customer_id) values (v_user, p_customer)
      on conflict (user_id) do update set shopify_customer_id = excluded.shopify_customer_id
        where cercle_members.shopify_customer_id is null;
  end if;
  return jsonb_build_object('user_id', v_user, 'via', v_via, 'personnel', v_via = 'app' or v_same, 'carte_inconnue', v_unknown);
end;
$$;

-- Numéro de carte mal saisi : signalé une seule fois à l'équipe
create or replace function cercle_unknown_card(p_order text, p_card text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from cercle_alerts where order_ref = p_order and kind = 'carte_inconnue') then
    perform cercle_alert(null, p_order, 'carte_inconnue',
      'Commande ' || p_order || ' : le numéro de carte « ' || left(p_card, 30) || ' » n''existe pas. Vérifiez-le avec le client.');
  end if;
end;
$$;

-- Fidélité actuelle (Cercle V2 désactivé) : points d'une commande du site réglée avec la carte d'un membre et un autre
-- e-mail. Rejouable : seul l'écart est ajouté, et une annulation reprend les points.
create or replace function card_order_points(p_user uuid, p_order text, p_cents int, p_cancelled boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_note text := 'Commande ' || p_order || ' avec votre carte';
  v_rate numeric;
  v_given int;
  v_due int;
begin
  if cercle_is_open() then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('carte-' || p_order));
  select coalesce(sum(points), 0) into v_given from loyalty_adjustments where user_id = p_user and note = v_note;
  if p_cancelled then
    v_due := 0;
  elsif v_given > 0 then
    -- Taux figé au jour de la commande
    return;
  else
    select s.loyalty_points_per_euro into v_rate from settings s where s.id = 1 and s.loyalty_enabled;
    v_due := floor(p_cents / 100.0 * coalesce(v_rate, 0))::int;
  end if;
  if v_due <> v_given then
    insert into loyalty_adjustments (user_id, points, note) values (p_user, v_due - v_given, v_note);
  end if;
end;
$$;

-- --- 2. Entrée des commandes Shopify dans le registre
-- En boutique, quand le vendeur scanne la carte et saisit le montant, c'est ce scan qui rapporte les points : la même
-- vente reçue de la caisse Shopify ne compte pas une seconde fois. Seuls les bons utilisés y sont relevés.
create or replace function cercle_ingest_shopify(p_order jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := nullif(p_order ->> 'user_id', '')::uuid;
  v_ref text := p_order ->> 'order_ref';
begin
  if p_order ->> 'channel' = 'boutique' and cercle_is_open()
     and (select s.store_points_enabled from settings s where s.id = 1)
     and not exists (select 1 from cercle_lines where order_ref = v_ref) then
    if coalesce((p_order ->> 'cancelled')::boolean, false) then
      perform cercle_cancel_order(v_ref);
    else
      update cercle_vouchers set status = 'utilise', used_order = v_ref, used_at = (p_order ->> 'paid_at')::timestamptz
        where user_id = v_user and status = 'disponible'
          and code in (select upper(x) from jsonb_array_elements_text(coalesce(p_order -> 'discount_codes', '[]'::jsonb)) x);
      update cercle_birthdays set status = 'utilise', used_order = v_ref
        where user_id = v_user and status = 'disponible'
          and code in (select upper(x) from jsonb_array_elements_text(coalesce(p_order -> 'discount_codes', '[]'::jsonb)) x);
    end if;
    return jsonb_build_object('pris_en_compte', false, 'motif', 'scan_en_boutique');
  end if;
  return cercle_ingest_order(p_order);
end;
$$;

-- Ligne remboursée : comptée une seule fois, que l'information vienne de la notification ou du contrôle quotidien
create or replace function cercle_refund_line(p_refund_line text, p_line text, p_quantity int) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l cercle_lines;
begin
  select * into l from cercle_lines where line_ref = p_line and order_ref not like 'BOUTIQUE-%' limit 1;
  -- Commande pas encore dans le registre : rien n'est marqué, le remboursement sera repris avec elle
  if not found then
    return null;
  end if;
  insert into cercle_webhook_events (id, topic) values ('refund-line-' || p_refund_line, 'refund') on conflict do nothing;
  if not found then
    return null;
  end if;
  perform cercle_return_line(l.order_ref, p_line, p_quantity);
  return l.user_id;
end;
$$;

-- --- 3. Stock alloué aux offres VIP : il baisse à chaque vente et remonte si l'article est retourné
create or replace function cercle_vip_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_offer uuid;
  v_sold int;
  o cercle_vip_offers;
begin
  v_sold := case when tg_op = 'INSERT' then new.quantity else old.returned_quantity - new.returned_quantity end;
  if new.reason <> 'TARIF_VIP' or v_sold = 0 then
    return null;
  end if;
  select c.offer_id into v_offer from cercle_vip_codes c
    where c.user_id = new.user_id and (c.code = new.offer_ref or new.offer_ref = any (c.old_codes)) limit 1;
  select * into o from cercle_vip_offers where id = v_offer and stock is not null for update;
  if not found then
    return null;
  end if;
  perform set_config('cercle.vente_vip', 'oui', true);
  update cercle_vip_offers set stock = greatest(0, o.stock - v_sold) where id = o.id;
  perform set_config('cercle.vente_vip', '', true);
  if v_sold > o.stock then
    perform cercle_alert(new.user_id, new.order_ref, 'stock_vip_depasse',
      'Commande ' || new.order_ref || ' : « ' || o.title || ' » vendue au-delà du stock alloué.');
  elsif v_sold = o.stock then
    perform cercle_alert(null, new.order_ref, 'stock_vip_epuise', 'Offre VIP « ' || o.title || ' » : stock alloué épuisé.');
  end if;
  return null;
end;
$$;
drop trigger if exists cercle_vip_stock on cercle_lines;
create trigger cercle_vip_stock after insert or update of returned_quantity on cercle_lines
  for each row execute function cercle_vip_stock();

-- Reprise de 032 : une offre active reste non modifiable, sauf son stock lors d'une vente
create or replace function cercle_offer_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_allowed text[];
begin
  if tg_op = 'UPDATE' and new.state <> old.state then
    v_allowed := case old.state
      when 'brouillon' then array['validee', 'terminee']
      when 'validee' then array['active', 'brouillon', 'terminee']
      when 'active' then array['suspendue', 'terminee']
      when 'suspendue' then array['active', 'terminee']
      else array[]::text[]
    end;
    if not new.state = any (v_allowed) then
      raise exception 'ETAT_OFFRE_INTERDIT';
    end if;
  end if;
  if tg_op = 'INSERT' and new.state not in ('brouillon') then
    raise exception 'ETAT_OFFRE_INTERDIT';
  end if;
  -- Une offre active ne se modifie pas en douce : on la suspend d'abord
  if tg_op = 'UPDATE' and old.state = 'active' and new.state = 'active'
     and ((new.rate, new.variants, new.starts_at, new.ends_at, new.quota_per_account)
       is distinct from (old.rate, old.variants, old.starts_at, old.ends_at, old.quota_per_account)
       or (new.stock is distinct from old.stock and coalesce(current_setting('cercle.vente_vip', true), '') <> 'oui')) then
    raise exception 'OFFRE_ACTIVE_A_SUSPENDRE';
  end if;
  -- Une même variante ne peut pas être dans deux offres actives ou validées en même temps
  if new.state in ('validee', 'active') and exists (
    select 1 from cercle_vip_offers o
    where o.id <> new.id
      and o.state in ('validee', 'active')
      and o.variants && new.variants
      and coalesce(o.starts_at, '-infinity') < coalesce(new.ends_at, 'infinity')
      and coalesce(new.starts_at, '-infinity') < coalesce(o.ends_at, 'infinity')
  ) then
    raise exception 'CONFLIT_OFFRES';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- --- 4. Produits éligibles aux bons et à l'anniversaire : une collection Shopify choisie par VANORA.
-- Vide : toute la boutique, comme avant.
alter table cercle_rules add column if not exists eligible_collection text;

create or replace function cercle_eligible_collection() returns text
language sql stable security definer set search_path = public as $$
  select nullif(trim(eligible_collection), '') from cercle_rules where id = 1
$$;

-- --- 5. Contrôle quotidien : la fonction serveur relit les commandes récentes chez Shopify et rattrape les oublis.
-- Le secret est créé ici et reste entre la base et la fonction : personne n'a à le copier.
create extension if not exists pg_net;
create table if not exists cercle_controle (
  id int primary key default 1 check (id = 1),
  function_url text not null default 'https://ccwtjmkejpcbeihnoynr.supabase.co/functions/v1/shopify-orders',
  secret text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  -- Début du dernier contrôle complet : le suivant repart de là
  checked_until timestamptz,
  last_run_at timestamptz,
  last_result text
);
insert into cercle_controle (id) values (1) on conflict do nothing;
alter table cercle_controle enable row level security;
revoke all on cercle_controle from anon, authenticated;
grant select, update on cercle_controle to service_role;

create or replace function cercle_controle_lancer() returns void
language plpgsql security definer set search_path = public as $$
declare
  c cercle_controle;
begin
  select * into c from cercle_controle where id = 1;
  perform net.http_post(
    url := c.function_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-vanora-controle', c.secret)
  );
end;
$$;

-- Administration : lancer le contrôle, ou lire seulement le résultat du dernier
create or replace function admin_cercle_controle(p_lancer boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_lancer then
    perform cercle_controle_lancer();
  end if;
  return (select jsonb_build_object('at', last_run_at, 'result', last_result) from cercle_controle where id = 1);
end;
$$;

do $$
begin
  perform cron.unschedule('cercle-controle');
exception when others then null;
end;
$$;
do $$
begin
  -- Avant la validation des points de 2 h 15 (heure universelle)
  perform cron.schedule('cercle-controle', '30 1 * * *', 'select cercle_controle_lancer()');
exception when others then
  raise notice 'pg_cron indisponible : lancez le contrôle depuis Administration › Le Cercle V2';
end;
$$;

-- --- Droits. Supabase ouvre les nouvelles fonctions à tous : on referme explicitement.
do $$
declare
  f text;
begin
  foreach f in array array[
    'cercle_member_of(text,text,text,text)', 'cercle_unknown_card(text,text)', 'card_order_points(uuid,text,int,boolean)',
    'cercle_ingest_shopify(jsonb)', 'cercle_refund_line(text,text,int)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array['cercle_vip_stock()', 'cercle_controle_lancer()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['cercle_eligible_collection()', 'admin_cercle_controle(boolean)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;

select 'installé' as cercle_rattachement;
