-- VANORA : espace vendeur. À coller en entier dans l'éditeur SQL de Supabase, puis Run.
-- Regroupe 029 et 033. Peut être relancé sans risque.

-- Commandes passées sur la page de paiement Shopify, reçues par la fonction shopify-orders.
-- Une commande Shopify n'est enregistrée qu'une fois : son numéro (#1234) est unique.
-- À exécuter une fois dans l'éditeur SQL de Supabase. Rejouable.
create unique index if not exists checkouts_shopify_order_unique on checkouts (shopify_order) where shopify_order is not null;

-- Espace vendeur : un employé de la boutique prépare les commandes, scanne les cartes et consulte le stock.
-- Il n'a aucun accès direct aux tables : tout passe par les fonctions « seller_… », qui vérifient son rôle,
-- ne renvoient que l'utile (jamais d'e-mail) et écrivent le journal.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 031. Fonctionne avec ou sans 032 (Cercle V2). Rejouable.

-- --- Rôles
create table if not exists sellers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table sellers enable row level security;
revoke all on sellers from anon, authenticated;

create or replace function is_seller() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sellers where user_id = auth.uid())
$$;

create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or is_seller()
$$;

create or replace function my_role() returns text
language sql stable security definer set search_path = public as $$
  select case when is_admin() then 'admin' when is_seller() then 'vendeur' else 'client' end
$$;

create or replace function require_staff() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_staff() then
    raise exception 'ACCES_REFUSE';
  end if;
end;
$$;

-- « Samir Z. » : le nom affiché dans le journal et sur les cartes scannées
create or replace function short_name(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select nullif(trim(concat_ws(' ',
    nullif(trim(u.raw_user_meta_data ->> 'first_name'), ''),
    upper(left(nullif(trim(u.raw_user_meta_data ->> 'last_name'), ''), 1)) || '.'
  )), '')
  from auth.users u where u.id = p_user
$$;

-- Toute l'équipe, administrateurs et vendeurs
create or replace function admin_staff()
returns table (user_id uuid, email text, name text, role text, created_at timestamptz, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  return query
    select s.uid, u.email::text, short_name(s.uid), s.r, s.c, s.uid = auth.uid()
    from (
      select a.user_id uid, 'admin' r, a.created_at c from admins a
      union all
      select v.user_id, 'vendeur', v.created_at from sellers v
      where not exists (select 1 from admins a where a.user_id = v.user_id)
    ) s join auth.users u on u.id = s.uid
    order by s.r, s.c;
end;
$$;

create or replace function admin_set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  -- Personne ne change son propre accès : la boutique garde toujours un administrateur
  if p_user = auth.uid() then
    raise exception 'RETRAIT_DE_SOI';
  end if;
  if p_role is null or p_role not in ('client', 'vendeur', 'admin') then
    raise exception 'ROLE_INVALIDE';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'COMPTE_INTROUVABLE';
  end if;
  delete from sellers where user_id = p_user and p_role <> 'vendeur';
  delete from admins where user_id = p_user and p_role <> 'admin';
  if p_role = 'vendeur' then
    insert into sellers (user_id) values (p_user) on conflict do nothing;
  elsif p_role = 'admin' then
    insert into admins (user_id) values (p_user) on conflict do nothing;
  end if;
end;
$$;

-- --- Réglages de la boutique
alter table settings
  add column if not exists store_points_enabled boolean not null default false,
  add column if not exists store_purchase_max_euros numeric(10, 2) not null default 5000
    check (store_purchase_max_euros > 0);

-- --- Journal : écrit par la base, jamais modifié ni effacé. Le nom y est recopié : il reste si le compte disparaît.
create table if not exists staff_journal (
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  user_id uuid,
  actor text not null,
  action text not null check (action in (
    'preparation', 'prete', 'expediee', 'remise', 'livree', 'annulee', 'retour', 'achat', 'carte_cadeau'
  )),
  checkout_id uuid,
  order_code text,
  amount_cents int,
  points int,
  detail text
);
create index if not exists staff_journal_at on staff_journal (at desc);
create index if not exists staff_journal_order on staff_journal (checkout_id, id desc);
alter table staff_journal enable row level security;
revoke all on staff_journal from anon, authenticated;

create or replace function staff_journal_locked() returns trigger
language plpgsql as $$
begin
  raise exception 'JOURNAL_PROTEGE';
end;
$$;
drop trigger if exists staff_journal_locked on staff_journal;
create trigger staff_journal_locked before update or delete on staff_journal
  for each row execute function staff_journal_locked();
drop trigger if exists staff_journal_no_truncate on staff_journal;
create trigger staff_journal_no_truncate before truncate on staff_journal
  for each statement execute function staff_journal_locked();

-- Chaque changement d'état est journalisé, qu'il vienne d'un vendeur, de l'administration ou de Shopify
create or replace function journal_checkout() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_pickup boolean := coalesce((new.payload -> 'shipping' ->> 'pickup')::boolean, false);
begin
  if new.order_code is null or old.order_code is null or new.order_status is not distinct from old.order_status then
    return new;
  end if;
  insert into staff_journal (user_id, actor, action, checkout_id, order_code, amount_cents, detail)
  select auth.uid(),
    case when auth.uid() is null then 'Shopify' else coalesce(short_name(auth.uid()), 'Équipe VANORA') end,
    a, new.id, new.order_code, new.amount_cents,
    case when a = 'expediee' then nullif(new.tracking_number, '') end
  from (select case
    when current_setting('vanora.retour', true) = '1' or new.order_status = 'confirmee' then 'retour'
    when new.order_status = 'preparation' then 'preparation'
    when new.order_status = 'expediee' then case when v_pickup then 'prete' else 'expediee' end
    when new.order_status = 'livree' then case when v_pickup then 'remise' else 'livree' end
    when new.order_status = 'annulee' then 'annulee'
  end a) x where a is not null;
  return new;
end;
$$;
drop trigger if exists checkouts_journal on checkouts;
create trigger checkouts_journal after update on checkouts
  for each row execute function journal_checkout();

-- Une correction (« Revenir en arrière ») n'envoie pas « Commande expédiée » une seconde fois au client
drop trigger if exists checkouts_notify on checkouts;
create trigger checkouts_notify after update on checkouts
  for each row when (coalesce(current_setting('vanora.retour', true), '') <> '1')
  execute function notify_checkout();

-- --- Liste de préparation : une coche par ligne. La clé suit le contenu : si Shopify modifie la commande,
-- la ligne changée est à revérifier.
create table if not exists order_checks (
  checkout_id uuid not null references checkouts (id) on delete cascade,
  line_key text not null,
  actor text not null,
  at timestamptz not null default now(),
  primary key (checkout_id, line_key)
);
alter table order_checks enable row level security;
revoke all on order_checks from anon, authenticated;

create or replace function order_lines(p_payload jsonb)
returns table (pos int, line_key text, title text, quantity int, variant_ref text)
language sql immutable set search_path = public as $$
  select l.n::int,
    l.n || '-' || md5(concat_ws('|', l.v ->> 'title', l.v ->> 'quantity', l.v ->> 'merchandiseId')),
    coalesce(l.v ->> 'title', 'Article'), coalesce((l.v ->> 'quantity')::int, 1), l.v ->> 'merchandiseId'
  from jsonb_array_elements(coalesce(p_payload -> 'lines', '[]'::jsonb)) with ordinality l(v, n)
$$;

create or replace function order_unchecked(c checkouts) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from order_lines(c.payload) l
  where not exists (select 1 from order_checks k where k.checkout_id = c.id and k.line_key = l.line_key)
$$;

-- Ce que l'équipe voit d'une commande : jamais l'e-mail ; adresse et téléphone seulement pour une livraison
create or replace function seller_order_json(c checkouts) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id,
    'code', c.order_code,
    'created_at', c.created_at,
    'status', coalesce(c.order_status, 'confirmee'),
    'amount_cents', c.amount_cents,
    'pickup', x.pickup,
    'shipping', c.payload -> 'shipping' ->> 'title',
    'relay', case when not x.pickup then nullif(c.payload -> 'shipping' -> 'relayPoint', 'null'::jsonb) end,
    'customer', trim(concat(x.a ->> 'firstName', ' ', x.a ->> 'lastName')),
    'address', case when not x.pickup then jsonb_build_object(
      'address1', x.a ->> 'address1', 'address2', x.a ->> 'address2', 'zip', x.a ->> 'zip',
      'city', x.a ->> 'city', 'country', x.a ->> 'countryCode', 'phone', nullif(x.a ->> 'phone', '')
    ) end,
    'tracking', nullif(c.tracking_number, ''),
    'refund_requested', c.refund_requested_at is not null,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', l.line_key, 'title', l.title, 'quantity', l.quantity, 'variant', l.variant_ref, 'checked_by', k.actor
      ) order by l.pos)
      from order_lines(c.payload) l
      left join order_checks k on k.checkout_id = c.id and k.line_key = l.line_key
    ), '[]'::jsonb),
    'last', (
      select jsonb_build_object('action', j.action, 'actor', j.actor, 'at', j.at)
      from staff_journal j where j.checkout_id = c.id order by j.id desc limit 1
    )
  )
  from (select c.payload -> 'address' a, coalesce((c.payload -> 'shipping' ->> 'pickup')::boolean, false) pickup) x
$$;

-- Une commande n'a de numéro qu'une fois payée. Les ventes encaissées à la caisse Shopify sont déjà remises.
create or replace function seller_orders() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_staff();
  return jsonb_build_object(
    'a_preparer', coalesce((
      select jsonb_agg(seller_order_json(c) order by c.created_at) from checkouts c
      where c.order_code is not null and coalesce(c.order_status, 'confirmee') in ('confirmee', 'preparation')
        and c.payload ->> 'channel' is distinct from 'caisse'
    ), '[]'::jsonb),
    'pretes', coalesce((
      select jsonb_agg(seller_order_json(c) order by c.created_at) from checkouts c
      where c.order_code is not null and c.order_status = 'expediee'
        and c.payload ->> 'channel' is distinct from 'caisse'
    ), '[]'::jsonb),
    'terminees', coalesce((
      select jsonb_agg(seller_order_json(t.c) order by (t.c).created_at desc) from (
        select c from checkouts c
        where c.order_code is not null and c.order_status in ('livree', 'annulee')
          and c.payload ->> 'channel' is distinct from 'caisse'
        order by c.created_at desc limit 50
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function seller_lock_order(p_order uuid) returns checkouts
language plpgsql security definer set search_path = public as $$
declare
  c checkouts;
begin
  perform require_staff();
  select * into c from checkouts where id = p_order and order_code is not null for update;
  if not found then
    raise exception 'COMMANDE_INTROUVABLE';
  end if;
  c.order_status := coalesce(c.order_status, 'confirmee');
  return c;
end;
$$;

create or replace function seller_check_line(p_order uuid, p_line text, p_done boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c checkouts := seller_lock_order(p_order);
begin
  if c.order_status <> 'preparation' then
    raise exception 'ETAT_CHANGE';
  end if;
  if not exists (select 1 from order_lines(c.payload) l where l.line_key = p_line) then
    raise exception 'ARTICLE_CHANGE';
  end if;
  if p_done then
    insert into order_checks (checkout_id, line_key, actor)
      values (c.id, p_line, coalesce(short_name(auth.uid()), 'Équipe VANORA')) on conflict do nothing;
  else
    delete from order_checks where checkout_id = c.id and line_key = p_line;
  end if;
  return seller_order_json(c);
end;
$$;

-- Étape suivante. p_from est l'état affiché au vendeur : si un collègue est passé avant, rien n'est fait deux fois.
create or replace function seller_advance(p_order uuid, p_from text, p_tracking text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c checkouts := seller_lock_order(p_order);
  v_next text := case p_from when 'confirmee' then 'preparation' when 'preparation' then 'expediee' when 'expediee' then 'livree' end;
  v_pickup boolean := coalesce((c.payload -> 'shipping' ->> 'pickup')::boolean, false);
  v_tracking text := left(nullif(upper(regexp_replace(coalesce(p_tracking, ''), '[^0-9A-Za-z]', '', 'g')), ''), 60);
begin
  if v_next is null then
    raise exception 'ETAT_CHANGE';
  end if;
  if c.order_status = v_next then
    return seller_order_json(c) || jsonb_build_object('changed', false);
  end if;
  if c.order_status <> p_from then
    raise exception 'ETAT_CHANGE';
  end if;
  if v_next = 'expediee' and order_unchecked(c) > 0 then
    raise exception 'COMMANDE_INCOMPLETE';
  end if;
  update checkouts set
    order_status = v_next,
    tracking_number = case when v_next = 'expediee' and not v_pickup then coalesce(v_tracking, tracking_number) else tracking_number end
  where id = c.id returning * into c;
  return seller_order_json(c) || jsonb_build_object('changed', true);
end;
$$;

create or replace function seller_step_back(p_order uuid, p_from text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c checkouts := seller_lock_order(p_order);
  v_prev text := case p_from when 'livree' then 'expediee' when 'expediee' then 'preparation' when 'preparation' then 'confirmee' end;
  v_history jsonb;
begin
  if v_prev is null then
    raise exception 'ETAT_CHANGE';
  end if;
  if c.order_status = v_prev then
    return seller_order_json(c);
  end if;
  if c.order_status <> p_from then
    raise exception 'ETAT_CHANGE';
  end if;
  -- L'étape annulée disparaît du suivi du client ; le journal, lui, garde tout
  select coalesce(jsonb_agg(h.v order by h.n), '[]'::jsonb) into v_history
    from jsonb_array_elements(coalesce(c.status_history, '[]'::jsonb)) with ordinality h(v, n)
    where h.v ->> 'status' is distinct from p_from;
  perform set_config('vanora.retour', '1', true);
  update checkouts set order_status = v_prev where id = c.id;
  update checkouts set status_history = v_history where id = c.id returning * into c;
  perform set_config('vanora.retour', '', true);
  -- Le client avait été prévenu que sa commande l'attendait ou était partie : il doit savoir que ce n'est plus le cas
  if v_prev = 'preparation' then
    perform notify_client(c.user_id, 'commande', 'Commande de nouveau en préparation',
      'Votre commande ' || c.order_code || ' n’est pas encore prête. Nous vous prévenons dès qu’elle l’est.', 'order:' || c.id);
  end if;
  return seller_order_json(c);
end;
$$;

-- --- Notifications des vendeurs : une ligne par vendeur, donc une marque « lue » par personne
do $$
declare
  v_name text;
begin
  for v_name in
    select conname from pg_constraint
    where conrelid = 'notifications'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%audience%'
  loop
    execute format('alter table notifications drop constraint %I', v_name);
  end loop;
end;
$$;
alter table notifications add constraint notifications_audience_check
  check (audience in ('client', 'admin', 'vendeur'));
alter table notifications add constraint notifications_owner_check
  check ((audience <> 'admin') = (user_id is not null));
create unique index if not exists notifications_vendeur_unique on notifications (user_id, target) where audience = 'vendeur';

drop policy if exists "vendeur lit les siennes" on notifications;
create policy "vendeur lit les siennes" on notifications
  for select to authenticated using (audience = 'vendeur' and user_id = auth.uid() and is_seller());

create or replace function notify_sellers() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.order_code is not null and old.order_code is null
     and coalesce(new.order_status, 'confirmee') in ('confirmee', 'preparation')
     and new.payload ->> 'channel' is distinct from 'caisse' then
    insert into notifications (audience, user_id, category, title, body, target)
    select 'vendeur', s.user_id, 'commande', 'Nouvelle commande ' || new.order_code,
      'À préparer · ' || case when coalesce((new.payload -> 'shipping' ->> 'pickup')::boolean, false)
        then 'retrait en boutique' else 'livraison' end,
      'vendeur:' || new.id
    from sellers s
    on conflict do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists checkouts_notify_sellers on checkouts;
create trigger checkouts_notify_sellers after update on checkouts
  for each row execute function notify_sellers();

create or replace function read_notifications(p_audience text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_audience is null or p_audience not in ('client', 'admin', 'vendeur')
     or (p_audience = 'admin' and not is_admin()) or (p_audience = 'vendeur' and not is_seller()) then
    raise exception 'ACCES_REFUSE';
  end if;
  update notifications n set read_at = now()
    where n.read_at is null
      and n.audience = p_audience
      and (p_audience = 'admin' or n.user_id = auth.uid())
      and (p_ids is null or n.id = any (p_ids));
end;
$$;

create or replace function delete_notification(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'ACCES_REFUSE';
  end if;
  delete from notifications n
    where n.id = p_id
      and ((n.audience in ('client', 'vendeur') and n.user_id = auth.uid()) or (n.audience = 'admin' and is_admin()));
end;
$$;

-- --- Scanner. Chaque débit ou achat porte une clé tirée par le téléphone : la même clé ne compte qu'une fois.
create table if not exists staff_operations (
  key uuid primary key,
  user_id uuid not null,
  request text not null,
  result jsonb,
  created_at timestamptz not null default now()
);
alter table staff_operations enable row level security;
revoke all on staff_operations from anon, authenticated;

-- Renvoie le résultat déjà enregistré pour cette clé, ou rien si l'opération est à faire.
-- Deux appels simultanés : le second attend ici que le premier ait fini.
create or replace function staff_operation_start(p_key uuid, p_request text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o staff_operations;
begin
  if p_key is null then
    raise exception 'OPERATION_INVALIDE';
  end if;
  insert into staff_operations (key, user_id, request) values (p_key, auth.uid(), md5(p_request)) on conflict do nothing;
  if found then
    return null;
  end if;
  select * into o from staff_operations where key = p_key;
  if o.user_id <> auth.uid() or o.request <> md5(p_request) or o.result is null then
    raise exception 'OPERATION_INVALIDE';
  end if;
  return o.result;
end;
$$;

-- Membre d'un code scanné : numéro de carte complet, ou QR temporaire du Cercle V2
create or replace function scanned_member(p_code text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare
  v_clean text := gift_code_clean(p_code);
  v_user uuid;
begin
  if v_clean ~ '^VM[0-9A-F]{10}$' then
    select u.id into v_user from auth.users u where member_code(u.id) = v_clean;
  elsif v_clean ~ '^VC[0-9A-F]{16}$' and to_regclass('public.cercle_passes') is not null then
    execute 'select user_id from cercle_passes where token = $1 and expires_at > now()'
      into v_user using 'VC-' || substr(v_clean, 3);
  end if;
  return v_user;
end;
$$;

create or replace function cercle_is_open() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_open boolean := false;
begin
  if to_regclass('public.cercle_rules') is not null then
    execute 'select enabled and live_since is not null and live_since <= now() from cercle_rules where id = 1' into v_open;
  end if;
  return coalesce(v_open, false);
end;
$$;

create or replace function member_points(p_user uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare
  v_cents int;
begin
  if cercle_is_open() then
    execute 'select voucher_cents from cercle_members where user_id = $1' into v_cents using p_user;
    return coalesce(v_cents, 0) / 100;
  end if;
  return greatest(loyalty_balance(p_user), 0);
end;
$$;

create or replace function gift_card_json(g gift_cards) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'type', 'carte_cadeau',
    'ending', right(g.code, 4),
    'balance_cents', g.balance_cents,
    'initial_cents', g.initial_cents,
    'expires_at', g.expires_at,
    'state', case
      when g.status <> 'active' then 'desactivee'
      when g.expires_at is not null and g.expires_at <= now() then 'expiree'
      when g.balance_cents = 0 then 'epuisee'
      else 'valable' end,
    'last', (
      select jsonb_build_object('at', m.created_at, 'amount_cents', m.amount_cents)
      from gift_card_movements m where m.gift_card_id = g.id and m.kind <> 'emission'
      order by m.created_at desc limit 1
    )
  )
$$;

create or replace function seller_scan(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_clean text := gift_code_clean(p_code);
  v_user uuid;
  g gift_cards;
  u auth.users;
begin
  perform require_staff();
  -- Empêche d'essayer des numéros au hasard. Un code inconnu ne lève pas d'erreur, sinon l'essai ne serait pas compté.
  if not rate_limit_hit('scan-' || auth.uid(), 40, 60) then
    return jsonb_build_object('type', 'trop_d_essais');
  end if;
  v_user := scanned_member(p_code);
  if v_user is not null then
    select * into u from auth.users where id = v_user;
    return jsonb_build_object(
      'type', 'membre',
      'first_name', coalesce(nullif(trim(u.raw_user_meta_data ->> 'first_name'), ''), 'Membre'),
      'initial', upper(left(coalesce(trim(u.raw_user_meta_data ->> 'last_name'), ''), 1)),
      'points', member_points(v_user),
      'mine', v_user = auth.uid(),
      'enabled', (select s.store_points_enabled and s.loyalty_enabled from settings s where s.id = 1)
        and (cercle_is_open() or coalesce((select s.loyalty_points_per_euro from settings s where s.id = 1), 0) > 0),
      'max_cents', (select round(s.store_purchase_max_euros * 100)::int from settings s where s.id = 1),
      'last', (
        select jsonb_build_object('at', o.created_at, 'amount_cents', (o.result ->> 'amount_cents')::int)
        from staff_operations o where o.result ->> 'member' = md5(v_user::text) order by o.created_at desc limit 1
      )
    );
  end if;
  select * into g from gift_cards where code = v_clean;
  if found then
    return gift_card_json(g);
  end if;
  return jsonb_build_object('type', case when v_clean ~ '^VC[0-9A-F]{16}$' then 'qr_expire' else 'inconnue' end);
end;
$$;

create or replace function seller_gift_debit(p_key uuid, p_code text, p_cents int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_result jsonb;
  g gift_cards;
begin
  perform require_staff();
  v_result := staff_operation_start(p_key, concat_ws('|', 'carte', gift_code_clean(p_code), p_cents));
  if v_result is not null then
    return v_result;
  end if;
  if p_cents is null or p_cents <= 0 then
    raise exception 'MONTANT_INVALIDE';
  end if;
  -- La ligne est verrouillée par la mise à jour : deux débits simultanés ne dépassent jamais le solde
  update gift_cards c set balance_cents = c.balance_cents - p_cents
    where c.code = gift_code_clean(p_code)
      and c.status = 'active'
      and (c.expires_at is null or c.expires_at > now())
      and c.balance_cents >= p_cents
    returning * into g;
  if g.id is null then
    raise exception 'CARTE_INSUFFISANTE';
  end if;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, note)
    values (g.id, -p_cents, 'utilisation', 'En boutique');
  insert into staff_journal (user_id, actor, action, amount_cents, detail)
    values (auth.uid(), coalesce(short_name(auth.uid()), 'Équipe VANORA'), 'carte_cadeau', p_cents, right(g.code, 4));
  perform notify_client(g.user_id, 'carte_cadeau', 'Carte cadeau utilisée en boutique',
    euros_label(p_cents) || ' réglés. Il reste ' || euros_label(g.balance_cents) || ' sur votre carte.', 'screen:gift');
  v_result := gift_card_json(g) || jsonb_build_object('debited_cents', p_cents);
  update staff_operations set result = v_result where key = p_key;
  return v_result;
end;
$$;

create or replace function seller_purchase(p_key uuid, p_code text, p_cents int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_result jsonb;
  v_user uuid;
  s settings;
  v_points int;
  v_pending boolean := false;
begin
  perform require_staff();
  v_result := staff_operation_start(p_key, concat_ws('|', 'achat', gift_code_clean(p_code), p_cents));
  if v_result is not null then
    return v_result;
  end if;
  v_user := scanned_member(p_code);
  if v_user is null then
    raise exception 'CARTE_INCONNUE';
  end if;
  if v_user = auth.uid() then
    raise exception 'PROPRE_CARTE';
  end if;
  select * into s from settings where id = 1;
  if not (s.store_points_enabled and s.loyalty_enabled) then
    raise exception 'POINTS_BOUTIQUE_INACTIFS';
  end if;
  if p_cents is null or p_cents <= 0 then
    raise exception 'MONTANT_INVALIDE';
  end if;
  if p_cents > round(s.store_purchase_max_euros * 100) then
    raise exception 'MONTANT_TROP_ELEVE';
  end if;
  if cercle_is_open() then
    -- Cercle V2 : l'achat entre dans le registre commun et se valide après le délai de retour
    execute 'select cercle_ingest_order($1)' using jsonb_build_object(
      'order_ref', 'BOUTIQUE-' || p_key, 'user_id', v_user, 'channel', 'boutique', 'paid_at', now(),
      'lines', jsonb_build_array(jsonb_build_object(
        'line_ref', p_key, 'title', 'Achat en boutique', 'quantity', 1, 'price_cents', p_cents)));
    v_points := p_cents / 100;
    v_pending := true;
    perform notify_client(v_user, 'fidelite', 'Achat en boutique enregistré',
      euros_label(p_cents) || ' · ' || v_points || ' points à venir, une fois le délai de retour passé.', 'screen:loyalty');
  else
    v_points := floor(p_cents / 100.0 * coalesce(s.loyalty_points_per_euro, 0))::int;
    if v_points <= 0 then
      raise exception '%', case when coalesce(s.loyalty_points_per_euro, 0) > 0 then 'MONTANT_TROP_FAIBLE' else 'POINTS_BOUTIQUE_INACTIFS' end;
    end if;
    -- L'ajout prévient déjà le client et met sa carte Wallet à jour
    insert into loyalty_adjustments (user_id, points, note)
      values (v_user, v_points, 'Achat en boutique · ' || euros_label(p_cents));
  end if;
  insert into staff_journal (user_id, actor, action, amount_cents, points, detail)
    values (auth.uid(), coalesce(short_name(auth.uid()), 'Équipe VANORA'), 'achat', p_cents, v_points,
      coalesce(short_name(v_user), 'Membre'));
  v_result := jsonb_build_object('type', 'achat', 'member', md5(v_user::text), 'amount_cents', p_cents,
    'points', v_points, 'pending', v_pending, 'total', member_points(v_user));
  update staff_operations set result = v_result where key = p_key;
  return v_result;
end;
$$;

-- --- Historique : les commandes sont partagées ; achats et cartes cadeaux, chacun les siens, l'administrateur tout
create or replace function seller_history(p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_staff();
  return coalesce((
    select jsonb_agg(to_jsonb(t) order by t.id desc) from (
      select j.id, j.at, j.actor, j.action, j.order_code, j.amount_cents, j.points, j.detail,
        j.user_id = auth.uid() as mine
      from staff_journal j
      where (p_before is null or j.id < p_before)
        and (j.action not in ('achat', 'carte_cadeau') or j.user_id = auth.uid() or is_admin())
      order by j.id desc limit 40
    ) t
  ), '[]'::jsonb);
end;
$$;

-- --- Droits. Supabase ouvre les nouvelles fonctions à tous : on referme explicitement.
do $$
declare
  f text;
begin
  foreach f in array array[
    'is_seller()', 'is_staff()', 'my_role()', 'require_staff()', 'short_name(uuid)', 'admin_staff()',
    'admin_set_role(uuid, text)', 'staff_journal_locked()', 'journal_checkout()', 'order_lines(jsonb)',
    'order_unchecked(checkouts)', 'seller_order_json(checkouts)', 'seller_orders()', 'seller_lock_order(uuid)',
    'seller_check_line(uuid, text, boolean)', 'seller_advance(uuid, text, text)', 'seller_step_back(uuid, text)',
    'notify_sellers()', 'staff_operation_start(uuid, text)', 'scanned_member(text)', 'cercle_is_open()',
    'member_points(uuid)', 'gift_card_json(gift_cards)', 'seller_scan(text)', 'seller_gift_debit(uuid, text, int)',
    'seller_purchase(uuid, text, int)', 'seller_history(bigint)',
    'read_notifications(text, uuid[])', 'delete_notification(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'is_seller()', 'my_role()', 'admin_staff()', 'admin_set_role(uuid, text)', 'seller_orders()',
    'seller_check_line(uuid, text, boolean)', 'seller_advance(uuid, text, text)', 'seller_step_back(uuid, text)',
    'seller_scan(text)', 'seller_gift_debit(uuid, text, int)', 'seller_purchase(uuid, text, int)',
    'seller_history(bigint)', 'read_notifications(text, uuid[])', 'delete_notification(uuid)'
  ] loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
grant select on sellers to service_role;

-- Vérification : la dernière ligne doit afficher « installé »
select 'installé' as espace_vendeur, (select count(*) from sellers) as vendeurs, (select count(*) from admins) as administrateurs;
