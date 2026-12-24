-- Le Cercle VANORA, version 2 (cahier des charges du 20 décembre 2026).
-- Un seul registre de fidélité côté serveur pour l'application, le site et la boutique.
-- Deux compteurs, tenus en centimes : points de statut (rang sur douze mois) et points vers le prochain bon.
-- Désactivé tant que VANORA n'a pas donné son feu vert dans l'administration ; les règles ne s'appliquent
-- qu'aux achats payés après la mise en service. Rien n'est effacé de l'ancienne carte.
-- À exécuter une fois dans l'éditeur SQL de Supabase. Rejouable.

-- --- Réglages (valeurs du cahier des charges, modifiables par VANORA)
create table if not exists cercle_rules (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  live_since timestamptz,
  silver_cents int not null default 50000 check (silver_cents > 0),
  vip_cents int not null default 110000 check (vip_cents > 0),
  vip_days int not null default 3 check (vip_days > 0),
  tranche_cents int not null default 20000 check (tranche_cents > 0),
  voucher_bronze_cents int not null default 1000 check (voucher_bronze_cents > 0),
  voucher_silver_cents int not null default 2000 check (voucher_silver_cents > 0),
  voucher_vip_cents int not null default 2000 check (voucher_vip_cents > 0),
  voucher_min_cents int not null default 15000 check (voucher_min_cents >= 0),
  voucher_months int not null default 6 check (voucher_months > 0),
  birthday_bronze int not null default 10 check (birthday_bronze between 0 and 90),
  birthday_silver int not null default 15 check (birthday_silver between 0 and 90),
  birthday_vip int not null default 20 check (birthday_vip between 0 and 90),
  birthday_days int not null default 30 check (birthday_days > 0),
  samples_bronze int not null default 2 check (samples_bronze >= 0),
  samples_silver int not null default 3 check (samples_silver >= 0),
  samples_vip int not null default 4 check (samples_vip >= 0),
  return_days int not null default 14 check (return_days >= 0),
  rules_version text not null default 'V2.0',
  updated_at timestamptz not null default now()
);
insert into cercle_rules (id) values (1) on conflict do nothing;

-- --- Membres : reliquat vers le prochain bon et date d'anniversaire (jour et mois seulement)
create table if not exists cercle_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  voucher_cents int not null default 0 check (voucher_cents >= 0),
  birth_day int check (birth_day between 1 and 31),
  birth_month int check (birth_month between 1 and 12),
  shopify_customer_id text,
  updated_at timestamptz not null default now()
);

-- --- Lignes de commande : le motif est figé au paiement
create table if not exists cercle_lines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  order_ref text not null,
  line_ref text not null,
  variant_ref text,
  title text not null default '',
  channel text not null default 'web' check (channel in ('app', 'web', 'boutique')),
  paid_at timestamptz not null,
  quantity int not null check (quantity > 0),
  returned_quantity int not null default 0,
  net_cents int not null check (net_cents >= 0),
  reason text not null check (reason in (
    'HORS_REMISE', 'PUBLIC', 'TARIF_VIP', 'BON', 'ANNIVERSAIRE', 'CADEAU', 'PORT', 'CARTE_CADEAU', 'ECHANTILLON', 'A_VERIFIER'
  )),
  status_cents int not null default 0 check (status_cents >= 0),
  voucher_cents int not null default 0 check (voucher_cents >= 0),
  state text not null default 'en_attente' check (state in ('en_attente', 'valide')),
  validate_after timestamptz,
  validated_at timestamptz,
  offer_ref text,
  rules_version text not null,
  created_at timestamptz not null default now(),
  unique (order_ref, line_ref),
  check (returned_quantity between 0 and quantity)
);
create index if not exists cercle_lines_user on cercle_lines (user_id, paid_at);

-- --- Rangs garantis douze mois
create table if not exists cercle_tier_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tier text not null check (tier in ('silver', 'vip')),
  granted_at timestamptz not null default now(),
  until timestamptz not null,
  order_ref text,
  revoked_at timestamptz
);
create index if not exists cercle_tier_grants_user on cercle_tier_grants (user_id);

-- --- Cadeaux de passage : sélection gérée par VANORA, un droit par membre et par statut
create table if not exists cercle_gifts (
  id uuid primary key default gen_random_uuid(),
  tier text not null check (tier in ('silver', 'vip')),
  title text not null,
  description text,
  image text,
  stock_boutique int not null default 0 check (stock_boutique >= 0),
  stock_colis int not null default 0 check (stock_colis >= 0),
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists cercle_gift_rights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tier text not null check (tier in ('silver', 'vip')),
  status text not null default 'ouvert' check (status in ('ouvert', 'choisi', 'remis', 'annule')),
  gift_id uuid references cercle_gifts (id) on delete set null,
  gift_title text,
  delivery text check (delivery in ('boutique', 'colis')),
  order_ref text,
  opened_at timestamptz not null default now(),
  chosen_at timestamptz,
  delivered_at timestamptz,
  unique (user_id, tier)
);

-- --- Bons d'achat : nominatifs, un par commande, valables six mois calendaires
create table if not exists cercle_vouchers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code text not null unique,
  value_cents int not null check (value_cents > 0),
  tier text not null check (tier in ('bronze', 'silver', 'vip')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'disponible' check (status in ('disponible', 'utilise', 'annule')),
  source_order text,
  used_order text,
  used_at timestamptz,
  restored_from uuid references cercle_vouchers (id) on delete set null,
  shopify_discount_id text,
  created_at timestamptz not null default now()
);
create index if not exists cercle_vouchers_user on cercle_vouchers (user_id);

-- --- Anniversaire : une fois par an, taux figé le jour J
create table if not exists cercle_birthdays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  year int not null,
  rate int not null check (rate between 1 and 90),
  tier text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  code text not null unique,
  status text not null default 'disponible' check (status in ('disponible', 'utilise')),
  used_order text,
  shopify_discount_id text,
  created_at timestamptz not null default now(),
  unique (user_id, year)
);

-- --- Sélection privée VIP : VANORA garde la main sur chaque offre
create table if not exists cercle_vip_offers (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null check (kind in ('permanente', 'mois', 'ponctuelle')),
  rate int not null check (rate between 1 and 90),
  house text,
  variants text[] not null default '{}',
  channels text[] not null default '{app,web,boutique}',
  market text not null default 'FR',
  starts_at timestamptz,
  ends_at timestamptz,
  quota_per_account int check (quota_per_account > 0),
  stock int check (stock >= 0),
  state text not null default 'brouillon' check (state in ('brouillon', 'validee', 'active', 'suspendue', 'terminee')),
  justification text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'permanente' or (starts_at is not null and ends_at is not null)),
  check (kind <> 'ponctuelle' or (stock is not null and quota_per_account is not null)),
  check (starts_at is null or ends_at is null or ends_at > starts_at)
);

create table if not exists cercle_vip_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  offer_id uuid not null references cercle_vip_offers (id) on delete cascade,
  code text not null unique,
  shopify_discount_id text,
  -- Codes coupés lors d'une suspension : gardés pour reconnaître une commande déjà passée
  old_codes text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (user_id, offer_id)
);

-- --- Promotions publiques (Noël, Black Friday…) : identifiées même si le prix est changé directement dans Shopify
create table if not exists cercle_public_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  channels text[] not null default '{app,web,boutique}',
  variants text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- --- Échantillons proposés au panier
create table if not exists cercle_samples (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  image text,
  stock int not null default 0 check (stock >= 0),
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now()
);

-- --- Alertes au service client, notifications Shopify déjà traitées, journal des changements
create table if not exists cercle_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  order_ref text,
  kind text not null,
  message text not null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists cercle_webhook_events (
  id text primary key,
  topic text,
  received_at timestamptz not null default now()
);

create table if not exists cercle_audit (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  author uuid,
  author_email text,
  entity text not null,
  entity_id text,
  action text not null,
  before jsonb,
  after jsonb
);

-- --- Accès : chacun lit ses propres droits, l'administration lit et règle tout
alter table cercle_rules enable row level security;
alter table cercle_members enable row level security;
alter table cercle_lines enable row level security;
alter table cercle_tier_grants enable row level security;
alter table cercle_gifts enable row level security;
alter table cercle_gift_rights enable row level security;
alter table cercle_vouchers enable row level security;
alter table cercle_birthdays enable row level security;
alter table cercle_vip_offers enable row level security;
alter table cercle_vip_codes enable row level security;
alter table cercle_public_campaigns enable row level security;
alter table cercle_samples enable row level security;
alter table cercle_alerts enable row level security;
alter table cercle_webhook_events enable row level security;
alter table cercle_audit enable row level security;

do $$
declare
  t text;
begin
  -- Lecture administrateur partout
  foreach t in array array[
    'cercle_rules', 'cercle_members', 'cercle_lines', 'cercle_tier_grants', 'cercle_gifts', 'cercle_gift_rights',
    'cercle_vouchers', 'cercle_birthdays', 'cercle_vip_offers', 'cercle_vip_codes', 'cercle_public_campaigns',
    'cercle_samples', 'cercle_alerts', 'cercle_audit'
  ] loop
    execute format('drop policy if exists "admin lit" on %I', t);
    execute format('create policy "admin lit" on %I for select using (is_admin())', t);
  end loop;
  -- Paramétrage modifiable par l'administration (chaque changement est journalisé)
  foreach t in array array['cercle_rules', 'cercle_gifts', 'cercle_vip_offers', 'cercle_public_campaigns', 'cercle_samples'] loop
    execute format('drop policy if exists "admin modifie" on %I', t);
    execute format('create policy "admin modifie" on %I for all using (is_admin()) with check (is_admin())', t);
  end loop;
end;
$$;

-- Le membre lit ses propres lignes et droits ; la sélection VIP et ses taux ne sont jamais lisibles directement
drop policy if exists "membre lit" on cercle_lines;
create policy "membre lit" on cercle_lines for select using (user_id = auth.uid());
drop policy if exists "membre lit" on cercle_vouchers;
create policy "membre lit" on cercle_vouchers for select using (user_id = auth.uid());
drop policy if exists "membre lit" on cercle_gift_rights;
create policy "membre lit" on cercle_gift_rights for select using (user_id = auth.uid());
drop policy if exists "lecture des cadeaux" on cercle_gifts;
create policy "lecture des cadeaux" on cercle_gifts for select using (auth.uid() is not null and active);
drop policy if exists "lecture des échantillons" on cercle_samples;
create policy "lecture des échantillons" on cercle_samples for select using (active);
drop policy if exists "lecture des promotions publiques" on cercle_public_campaigns;
create policy "lecture des promotions publiques" on cercle_public_campaigns for select using (active);

-- --- Journal : auteur, date, valeurs avant et après chaque changement du paramétrage
create or replace function cercle_audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into cercle_audit (author, author_email, entity, entity_id, action, before, after)
  values (
    auth.uid(),
    (select u.email from auth.users u where u.id = auth.uid()),
    tg_table_name,
    coalesce(case when tg_op = 'DELETE' then old.id else new.id end)::text,
    lower(tg_op),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['cercle_rules', 'cercle_gifts', 'cercle_vip_offers', 'cercle_public_campaigns', 'cercle_samples'] loop
    execute format('drop trigger if exists %I on %I', t || '_journal', t);
    execute format(
      'create trigger %I after insert or update or delete on %I for each row execute function cercle_audit_trigger()',
      t || '_journal', t
    );
  end loop;
end;
$$;

-- Mise en service : la date est figée au premier feu vert ; une offre VIP passe par ses états dans l'ordre
create or replace function cercle_rules_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.enabled and new.live_since is null then
    new.live_since := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists cercle_rules_guard on cercle_rules;
create trigger cercle_rules_guard before update on cercle_rules for each row execute function cercle_rules_guard();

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
     and (new.rate, new.variants, new.starts_at, new.ends_at, new.quota_per_account, new.stock)
       is distinct from (old.rate, old.variants, old.starts_at, old.ends_at, old.quota_per_account, old.stock) then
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
drop trigger if exists cercle_offer_guard on cercle_vip_offers;
create trigger cercle_offer_guard before insert or update on cercle_vip_offers
  for each row execute function cercle_offer_guard();

-- --- Outils
create or replace function cercle_day(p_at timestamptz) returns date
language sql immutable as $$ select (p_at at time zone 'Europe/Paris')::date $$;

-- Fin du jour, heure de Paris
create or replace function cercle_end_of_day(p_day date) returns timestamptz
language sql immutable as $$ select ((p_day + 1)::timestamp at time zone 'Europe/Paris') - interval '1 microsecond' $$;

create or replace function cercle_rank(p_tier text) returns int
language sql immutable as $$ select case p_tier when 'vip' then 2 when 'silver' then 1 else 0 end $$;

create or replace function cercle_tier_of(p_status int, p_days int) returns text
language sql stable set search_path = public as $$
  select case
    when p_status >= r.vip_cents and p_days >= r.vip_days then 'vip'
    when p_status >= r.silver_cents then 'silver'
    else 'bronze'
  end
  from cercle_rules r where r.id = 1
$$;

create or replace function cercle_code(p_prefix text) returns text
language sql volatile as $$
  select p_prefix || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
$$;

-- Points d'une ligne encore comptés (lignes retournées déduites au prorata)
create or replace function cercle_kept(p_cents int, p_quantity int, p_returned int) returns int
language sql immutable as $$
  select case when p_quantity <= 0 then 0 else round(p_cents::numeric * (p_quantity - p_returned) / p_quantity)::int end
$$;

-- Crédits d'une ligne selon le tarif réellement appliqué
create or replace function cercle_credits(p_reason text, p_net int, out status_cents int, out voucher_cents int)
language sql immutable as $$
  select
    case when p_reason in ('HORS_REMISE', 'BON', 'ANNIVERSAIRE', 'TARIF_VIP') then p_net else 0 end,
    case when p_reason in ('HORS_REMISE', 'BON', 'ANNIVERSAIRE') then p_net else 0 end
$$;

-- Points de statut et jours d'achat distincts, validés, sur les douze mois qui précèdent p_at
create or replace function cercle_window(
  p_user uuid, p_at timestamptz, p_exclude_order text default null,
  out status_cents int, out days int
)
language sql stable set search_path = public as $$
  select
    coalesce(sum(cercle_kept(l.status_cents, l.quantity, l.returned_quantity)), 0)::int,
    count(distinct cercle_day(l.paid_at)) filter (where cercle_kept(l.status_cents, l.quantity, l.returned_quantity) > 0)::int
  from cercle_lines l
  where l.user_id = p_user
    and l.state = 'valide'
    and l.paid_at > p_at - interval '12 months'
    and l.paid_at <= p_at
    and (p_exclude_order is null or l.order_ref <> p_exclude_order)
$$;

-- Rang garanti encore en cours
create or replace function cercle_granted(p_user uuid, p_at timestamptz default now()) returns text
language sql stable set search_path = public as $$
  select coalesce((
    select g.tier from cercle_tier_grants g
    where g.user_id = p_user and g.revoked_at is null and g.granted_at <= p_at and g.until > p_at
    order by cercle_rank(g.tier) desc limit 1
  ), 'bronze')
$$;

-- Rang actif : le meilleur entre le calcul sur douze mois et le rang garanti
create or replace function cercle_tier(p_user uuid, p_at timestamptz default now()) returns text
language sql stable set search_path = public as $$
  select case when cercle_rank(c) >= cercle_rank(g) then c else g end
  from (
    select cercle_tier_of(w.status_cents, w.days) as c, cercle_granted(p_user, p_at) as g
    from cercle_window(p_user, p_at) w
  ) t
$$;

create or replace function cercle_voucher_value(p_tier text) returns int
language sql stable set search_path = public as $$
  select case p_tier when 'vip' then r.voucher_vip_cents when 'silver' then r.voucher_silver_cents else r.voucher_bronze_cents end
  from cercle_rules r where r.id = 1
$$;

create or replace function cercle_notify(p_user uuid, p_title text, p_body text, p_target text default 'loyalty')
returns void language sql security definer set search_path = public as $$
  insert into notifications (audience, user_id, category, title, body, target)
  values ('client', p_user, 'fidelite', p_title, p_body, p_target)
$$;

create or replace function cercle_alert(p_user uuid, p_order text, p_kind text, p_message text)
returns void language sql security definer set search_path = public as $$
  insert into cercle_alerts (user_id, order_ref, kind, message) values (p_user, p_order, p_kind, p_message);
  insert into notifications (audience, category, title, body, target)
  values ('admin', 'fidelite', 'Le Cercle : contrôle à faire', p_message, 'admin');
$$;

-- Nouveau rang : garanti douze mois, et un cadeau au premier passage Silver puis VIP
create or replace function cercle_reach(p_user uuid, p_status int, p_days int, p_order text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_computed text := cercle_tier_of(p_status, p_days);
  v_tier text;
begin
  foreach v_tier in array array['silver', 'vip'] loop
    continue when cercle_rank(v_computed) < cercle_rank(v_tier);
    if not exists (
      select 1 from cercle_tier_grants g
      where g.user_id = p_user and g.tier = v_tier and g.revoked_at is null and g.until > now()
    ) then
      insert into cercle_tier_grants (user_id, tier, until, order_ref)
        values (p_user, v_tier, now() + interval '12 months', p_order);
    end if;
    -- Une seule fois par membre et par statut ; un droit annulé avant remise se rouvre
    insert into cercle_gift_rights (user_id, tier, order_ref) values (p_user, v_tier, p_order)
      on conflict (user_id, tier) do update
        set status = 'ouvert', order_ref = excluded.order_ref, opened_at = now(),
            gift_id = null, gift_title = null, delivery = null, chosen_at = null
        where cercle_gift_rights.status = 'annule';
    if found then
      perform cercle_notify(
        p_user,
        case v_tier when 'vip' then 'Bienvenue dans le Cercle VIP' else 'Bienvenue dans le Cercle Silver' end,
        'Pour célébrer votre nouveau statut, choisissez votre cadeau dans la sélection qui vous est réservée.'
      );
    end if;
  end loop;
end;
$$;

-- Validation d'une commande : on avance par seuils, avec le rang actif à chaque seuil
create or replace function cercle_validate_order(p_user uuid, p_order text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  v_window record;
  v_days date[];
  v_status int;
  v_status_only int;
  v_dual int;
  v_v int;
  v_need int;
  v_tier text;
  v_value int;
  v_day date;
  v_paid timestamptz;
  v_issued int := 0;
begin
  select * into r from cercle_rules where id = 1;
  -- Seules les lignes dont le délai de retour est passé sont validées
  if not exists (
    select 1 from cercle_lines l
    where l.user_id = p_user and l.order_ref = p_order and l.state = 'en_attente'
      and l.validate_after is not null and l.validate_after <= now()
  ) then
    return;
  end if;

  select array_agg(distinct cercle_day(l.paid_at)) into v_days
    from cercle_lines l
    where l.user_id = p_user and l.state = 'valide' and l.paid_at > now() - interval '12 months'
      and cercle_kept(l.status_cents, l.quantity, l.returned_quantity) > 0;
  v_days := coalesce(v_days, array[]::date[]);
  select w.status_cents into v_status from cercle_window(p_user, now()) w;

  select
    coalesce(sum(cercle_kept(l.status_cents - l.voucher_cents, l.quantity, l.returned_quantity)), 0),
    coalesce(sum(cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity)), 0),
    min(l.paid_at)
  into v_status_only, v_dual, v_paid
  from cercle_lines l
  where l.user_id = p_user and l.order_ref = p_order and l.state = 'en_attente'
    and l.validate_after is not null and l.validate_after <= now();

  -- La date d'achat compte une seule fois par jour, et seulement si l'achat rapporte des points de statut
  v_day := cercle_day(v_paid);
  if v_status_only + v_dual > 0 and v_paid > now() - interval '12 months' and not v_day = any (v_days) then
    v_days := v_days || v_day;
  end if;
  -- Un achat de plus de douze mois ne compte plus pour le rang, mais reste crédité vers le bon
  if v_paid <= now() - interval '12 months' then
    v_status_only := 0;
  end if;

  update cercle_lines l set state = 'valide', validated_at = now()
    where l.user_id = p_user and l.order_ref = p_order and l.state = 'en_attente'
      and l.validate_after is not null and l.validate_after <= now();

  insert into cercle_members (user_id) values (p_user) on conflict do nothing;
  select m.voucher_cents into v_v from cercle_members m where m.user_id = p_user for update;

  -- D'abord la date et les points réservés au statut
  v_status := v_status + v_status_only;
  perform cercle_reach(p_user, v_status, coalesce(array_length(v_days, 1), 0), p_order);

  -- Puis les deux compteurs en parallèle, tranche par tranche
  loop
    v_need := r.tranche_cents - v_v;
    exit when v_dual < v_need;
    v_dual := v_dual - v_need;
    v_v := 0;
    if v_paid > now() - interval '12 months' then
      v_status := v_status + v_need;
    end if;
    perform cercle_reach(p_user, v_status, coalesce(array_length(v_days, 1), 0), p_order);
    -- Rang actif à ce seuil précis : calcul pas à pas ou rang garanti
    v_tier := cercle_tier_of(v_status, coalesce(array_length(v_days, 1), 0));
    if cercle_rank(cercle_granted(p_user)) > cercle_rank(v_tier) then
      v_tier := cercle_granted(p_user);
    end if;
    v_value := cercle_voucher_value(v_tier);
    insert into cercle_vouchers (user_id, code, value_cents, tier, expires_at, source_order)
      values (
        p_user, cercle_code('CERCLE'), v_value, v_tier,
        cercle_end_of_day((cercle_day(now()) + make_interval(months => r.voucher_months))::date),
        p_order
      );
    v_issued := v_issued + 1;
  end loop;
  v_v := v_v + v_dual;
  if v_paid > now() - interval '12 months' then
    v_status := v_status + v_dual;
  end if;
  perform cercle_reach(p_user, v_status, coalesce(array_length(v_days, 1), 0), p_order);

  update cercle_members set voucher_cents = v_v, updated_at = now() where user_id = p_user;

  if v_issued > 0 then
    perform cercle_notify(
      p_user,
      case when v_issued > 1 then v_issued || ' nouveaux bons sont disponibles' else 'Votre bon est disponible' end,
      'Retrouvez-le sur votre carte du Cercle.'
    );
  end if;
end;
$$;

-- Retour d'articles : on inverse seulement les lignes retournées
create or replace function cercle_return_line(p_order text, p_line text, p_quantity int)
returns void language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  l cercle_lines;
  v_delta int;
  v_status_back int;
  v_voucher_back int;
  v_v int;
  v_voucher cercle_vouchers;
  g cercle_tier_grants;
  w record;
  v_right cercle_gift_rights;
begin
  select * into r from cercle_rules where id = 1;
  select * into l from cercle_lines where order_ref = p_order and line_ref = p_line for update;
  if not found then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('cercle-' || l.user_id::text));
  v_delta := least(greatest(p_quantity, 0), l.quantity - l.returned_quantity);
  if v_delta = 0 then
    return;
  end if;
  v_status_back := cercle_kept(l.status_cents, l.quantity, l.returned_quantity)
    - cercle_kept(l.status_cents, l.quantity, l.returned_quantity + v_delta);
  v_voucher_back := cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity)
    - cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity + v_delta);
  update cercle_lines set returned_quantity = returned_quantity + v_delta where id = l.id;
  -- Ligne pas encore validée : rien n'avait été crédité
  if l.state <> 'valide' then
    return;
  end if;

  -- Compteur vers le bon : on annule les bons indus encore disponibles, du plus récent au plus ancien
  select m.voucher_cents into v_v from cercle_members m where m.user_id = l.user_id for update;
  v_v := coalesce(v_v, 0) - v_voucher_back;
  while v_v < 0 loop
    select * into v_voucher from cercle_vouchers v
      where v.user_id = l.user_id and v.status = 'disponible' and v.restored_from is null
      order by (v.source_order = p_order) desc, v.issued_at desc
      limit 1;
    if not found then
      perform cercle_alert(l.user_id, p_order, 'bon_deja_utilise',
        'Retour sur la commande ' || p_order || ' : un bon obtenu grâce à cet achat a déjà servi. Le membre n''est pas débité.');
      v_v := 0;
      exit;
    end if;
    update cercle_vouchers set status = 'annule' where id = v_voucher.id;
    v_v := v_v + r.tranche_cents;
  end loop;
  update cercle_members set voucher_cents = v_v, updated_at = now() where user_id = l.user_id;

  -- Rang : un rang obtenu grâce aux articles retournés est retiré, et son cadeau s'il n'a pas été remis
  if v_status_back > 0 then
    for g in
      select * from cercle_tier_grants
      where user_id = l.user_id and order_ref = p_order and revoked_at is null and until > now()
    loop
      select * into w from cercle_window(l.user_id, g.granted_at);
      if cercle_rank(cercle_tier_of(w.status_cents, w.days)) < cercle_rank(g.tier) then
        update cercle_tier_grants set revoked_at = now() where id = g.id;
        select * into v_right from cercle_gift_rights
          where user_id = l.user_id and tier = g.tier and order_ref = g.order_ref for update;
        if found then
          if v_right.status = 'remis' then
            perform cercle_alert(l.user_id, p_order, 'cadeau_deja_remis',
              'Retour sur la commande ' || p_order || ' : le cadeau ' || g.tier || ' a déjà été remis. Le membre n''est pas débité.');
          elsif v_right.status in ('ouvert', 'choisi') then
            if v_right.status = 'choisi' and v_right.gift_id is not null then
              update cercle_gifts set
                stock_boutique = stock_boutique + case when v_right.delivery = 'boutique' then 1 else 0 end,
                stock_colis = stock_colis + case when v_right.delivery = 'colis' then 1 else 0 end
                where id = v_right.gift_id;
            end if;
            update cercle_gift_rights set status = 'annule' where id = v_right.id;
          end if;
        end if;
      end if;
    end loop;
  end if;
end;
$$;

-- Commande annulée ou entièrement remboursée : toutes les lignes sont retournées, le bon utilisé revient une fois
create or replace function cercle_cancel_order(p_order text)
returns void language plpgsql security definer set search_path = public as $$
declare
  l record;
  v cercle_vouchers;
begin
  for l in select line_ref, quantity - returned_quantity as left_qty from cercle_lines where order_ref = p_order loop
    perform cercle_return_line(p_order, l.line_ref, l.left_qty);
  end loop;
  for v in
    select * from cercle_vouchers
    where used_order = p_order and status = 'utilise' and expires_at > now()
      and not exists (select 1 from cercle_vouchers x where x.restored_from = cercle_vouchers.id)
  loop
    insert into cercle_vouchers (user_id, code, value_cents, tier, expires_at, source_order, restored_from)
      values (v.user_id, cercle_code('CERCLE'), v.value_cents, v.tier, v.expires_at, v.source_order, v.id);
  end loop;
  update cercle_birthdays set status = 'disponible', used_order = null
    where used_order = p_order and ends_at > now();
end;
$$;

-- Anniversaire : ouvert le jour J pour 30 jours, si un achat a été validé dans les douze derniers mois
create or replace function cercle_open_birthday(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  m cercle_members;
  v_today date := cercle_day(now());
  v_year int;
  v_day date;
  v_tier text;
  v_rate int;
begin
  select * into r from cercle_rules where id = 1;
  select * into m from cercle_members where user_id = p_user;
  if m.birth_day is null or m.birth_month is null then
    return;
  end if;
  foreach v_year in array array[extract(year from v_today)::int - 1, extract(year from v_today)::int] loop
    -- 29 février : le 28 les années ordinaires
    v_day := make_date(v_year, m.birth_month, 1)
      + (least(m.birth_day, extract(day from (make_date(v_year, m.birth_month, 1) + interval '1 month - 1 day'))::int) - 1);
    continue when v_today < v_day or v_today > v_day + (r.birthday_days - 1);
    continue when exists (select 1 from cercle_birthdays b where b.user_id = p_user and b.year = v_year);
    continue when not exists (
      select 1 from cercle_lines l
      where l.user_id = p_user and l.state = 'valide' and l.validated_at > now() - interval '12 months'
    );
    v_tier := cercle_tier(p_user);
    v_rate := case v_tier when 'vip' then r.birthday_vip when 'silver' then r.birthday_silver else r.birthday_bronze end;
    continue when v_rate <= 0;
    insert into cercle_birthdays (user_id, year, rate, tier, starts_at, ends_at, code)
      values (
        p_user, v_year, v_rate, v_tier,
        (v_day::timestamp at time zone 'Europe/Paris'),
        cercle_end_of_day(v_day + (r.birthday_days - 1)),
        cercle_code('ANNIV')
      );
    perform cercle_notify(p_user, 'Joyeux anniversaire',
      'Votre offre anniversaire vous attend sur votre carte pendant ' || r.birthday_days || ' jours.');
  end loop;
end;
$$;

-- Mise à jour d'un membre : validations dues et anniversaire
create or replace function cercle_settle(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  o record;
begin
  if not exists (select 1 from cercle_rules where id = 1 and enabled) then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('cercle-' || p_user::text));
  for o in
    select l.order_ref, min(l.paid_at) as paid
    from cercle_lines l
    where l.user_id = p_user and l.state = 'en_attente'
      and l.validate_after is not null and l.validate_after <= now()
    group by l.order_ref
    order by paid
  loop
    perform cercle_validate_order(p_user, o.order_ref);
  end loop;
  perform cercle_open_birthday(p_user);
end;
$$;

-- --- Réception d'une commande Shopify (appelée par la fonction shopify-orders, avec la clé serveur)
-- p_order : { order_ref, user_id, channel, paid_at, fulfilled_at, cancelled, discount_codes[],
--             lines: [{ line_ref, variant_ref, title, quantity, price_cents, gift_card, properties{},
--                       allocations: [{ cents, kind: 'code'|'automatic'|'manual'|'script', code }] }] }
create or replace function cercle_ingest_order(p_order jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  v_user uuid := nullif(p_order ->> 'user_id', '')::uuid;
  v_ref text := p_order ->> 'order_ref';
  v_channel text := coalesce(p_order ->> 'channel', 'web');
  v_paid timestamptz := (p_order ->> 'paid_at')::timestamptz;
  v_fulfilled timestamptz := nullif(p_order ->> 'fulfilled_at', '')::timestamptz;
  v_line jsonb;
  v_alloc jsonb;
  v_reason text;
  v_net int;
  v_discount int;
  v_code text;
  v_credits record;
  v_unknown boolean;
  v_offer text;
  v_validate timestamptz;
  v_new int := 0;
begin
  select * into r from cercle_rules where id = 1;
  if not r.enabled or r.live_since is null or v_user is null or v_paid < r.live_since then
    return jsonb_build_object('pris_en_compte', false);
  end if;
  -- Retrait en boutique ou passage en caisse : le délai court dès le paiement ; sinon dès la remise
  v_validate := case
    when v_channel = 'boutique' then v_paid + make_interval(days => r.return_days)
    when v_fulfilled is not null then v_fulfilled + make_interval(days => r.return_days)
  end;

  if not exists (select 1 from cercle_lines where order_ref = v_ref) then
    for v_line in select * from jsonb_array_elements(coalesce(p_order -> 'lines', '[]'::jsonb)) loop
      v_discount := 0;
      v_reason := null;
      v_unknown := false;
      v_offer := null;
      for v_alloc in select * from jsonb_array_elements(coalesce(v_line -> 'allocations', '[]'::jsonb)) loop
        continue when coalesce((v_alloc ->> 'cents')::int, 0) <= 0;
        v_discount := v_discount + (v_alloc ->> 'cents')::int;
        v_code := upper(coalesce(v_alloc ->> 'code', ''));
        if v_alloc ->> 'kind' = 'code' and exists (select 1 from cercle_vouchers where code = v_code and user_id = v_user) then
          v_reason := coalesce(v_reason, 'BON'); v_offer := v_code;
        elsif v_alloc ->> 'kind' = 'code' and exists (select 1 from cercle_birthdays where code = v_code and user_id = v_user) then
          v_reason := coalesce(v_reason, 'ANNIVERSAIRE'); v_offer := v_code;
        elsif v_alloc ->> 'kind' = 'code' and exists (select 1 from cercle_vip_codes where (code = v_code or v_code = any (old_codes)) and user_id = v_user) then
          v_reason := 'TARIF_VIP'; v_offer := v_code;
        elsif v_alloc ->> 'kind' in ('code', 'automatic', 'script') then
          v_reason := 'PUBLIC';
        else
          v_unknown := true;
        end if;
      end loop;
      v_net := greatest(0, (v_line ->> 'price_cents')::int * (v_line ->> 'quantity')::int - v_discount);

      if coalesce((v_line ->> 'gift_card')::boolean, false) then
        v_reason := 'CARTE_CADEAU';
      elsif v_line -> 'properties' ? '_cercle_cadeau' then
        v_reason := 'CADEAU';
      elsif v_line -> 'properties' ? '_cercle_echantillon' then
        v_reason := 'ECHANTILLON';
      -- Prix de campagne même sans réduction affichée par Shopify
      elsif exists (
        select 1 from cercle_public_campaigns c
        where c.active and v_line ->> 'variant_ref' = any (c.variants)
          and v_paid >= c.starts_at and v_paid < c.ends_at and v_channel = any (c.channels)
      ) then
        v_reason := 'PUBLIC';
      elsif v_reason = 'PUBLIC' then
        null;
      elsif v_unknown then
        v_reason := 'A_VERIFIER';
      elsif v_reason is null then
        v_reason := 'HORS_REMISE';
      end if;

      select * into v_credits from cercle_credits(v_reason, v_net);
      insert into cercle_lines (
        user_id, order_ref, line_ref, variant_ref, title, channel, paid_at, quantity, net_cents, reason,
        status_cents, voucher_cents, validate_after, offer_ref, rules_version
      ) values (
        v_user, v_ref, v_line ->> 'line_ref', v_line ->> 'variant_ref', coalesce(v_line ->> 'title', ''), v_channel,
        v_paid, (v_line ->> 'quantity')::int, v_net, v_reason,
        v_credits.status_cents, v_credits.voucher_cents,
        case when v_reason = 'A_VERIFIER' then null else v_validate end,
        v_offer, r.rules_version
      );
      v_new := v_new + 1;
      if v_reason = 'A_VERIFIER' then
        perform cercle_alert(v_user, v_ref, 'tarif_incertain',
          'Commande ' || v_ref || ' : remise non identifiée sur « ' || coalesce(v_line ->> 'title', '') || ' ». Points en attente de contrôle.');
      end if;
    end loop;

    -- Contrôles que Shopify Basic ne fait pas sur le site et en caisse : signalés à l'équipe, sans débiter le membre
    if exists (select 1 from cercle_lines where order_ref = v_ref and reason = 'PUBLIC')
       and exists (select 1 from cercle_lines where order_ref = v_ref and reason in ('BON', 'ANNIVERSAIRE', 'TARIF_VIP')) then
      perform cercle_alert(v_user, v_ref, 'cumul',
        'Commande ' || v_ref || ' : un avantage du Cercle a été utilisé avec une promotion publique.');
    end if;
    if exists (select 1 from cercle_lines where order_ref = v_ref and reason = 'BON')
       and (select coalesce(sum((x ->> 'price_cents')::int * (x ->> 'quantity')::int), 0)
            from jsonb_array_elements(p_order -> 'lines') x
            join cercle_lines l on l.order_ref = v_ref and l.line_ref = x ->> 'line_ref'
            where l.reason in ('BON', 'HORS_REMISE')) < r.voucher_min_cents then
      perform cercle_alert(v_user, v_ref, 'minimum_bon',
        'Commande ' || v_ref || ' : bon utilisé sous le minimum de produits éligibles.');
    end if;

    -- Échantillons choisis au panier : le stock baisse une seule fois, dans la limite du rang
    update cercle_samples set stock = greatest(0, stock - 1)
      where title in (
        select trim(x) from jsonb_array_elements_text(coalesce(p_order -> 'samples', '[]'::jsonb)) x
        limit (case cercle_tier(v_user) when 'vip' then r.samples_vip when 'silver' then r.samples_silver else r.samples_bronze end)
      );

    -- Bons et offre anniversaire utilisés sur cette commande
    for v_code in select upper(x) from jsonb_array_elements_text(coalesce(p_order -> 'discount_codes', '[]'::jsonb)) x loop
      update cercle_vouchers set status = 'utilise', used_order = v_ref, used_at = v_paid
        where code = v_code and user_id = v_user and status = 'disponible';
      update cercle_birthdays set status = 'utilise', used_order = v_ref
        where code = v_code and user_id = v_user and status = 'disponible';
    end loop;
  else
    -- Commande déjà connue : la remise fait courir le délai de retour
    update cercle_lines set validate_after = v_validate
      where order_ref = v_ref and state = 'en_attente' and reason <> 'A_VERIFIER'
        and validate_after is distinct from v_validate and v_validate is not null;
  end if;

  if coalesce((p_order ->> 'cancelled')::boolean, false) then
    perform cercle_cancel_order(v_ref);
  end if;
  perform cercle_settle(v_user);
  return jsonb_build_object('pris_en_compte', true, 'lignes', v_new);
end;
$$;

-- Notification Shopify déjà traitée : une relance n'a aucun nouvel effet
create or replace function cercle_first_delivery(p_id text, p_topic text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into cercle_webhook_events (id, topic) values (p_id, p_topic);
  return true;
exception when unique_violation then
  return false;
end;
$$;

-- --- Côté membre
create or replace function my_cercle() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  r cercle_rules;
  v_window record;
  v_tier text;
  v_review timestamptz;
  v_v int;
  m cercle_members;
begin
  if v_user is null then
    return null;
  end if;
  select * into r from cercle_rules where id = 1;
  if not r.enabled then
    return jsonb_build_object('enabled', false);
  end if;
  perform cercle_settle(v_user);
  select * into m from cercle_members where user_id = v_user;
  select * into v_window from cercle_window(v_user, now());
  v_tier := cercle_tier(v_user);
  select max(g.until) into v_review from cercle_tier_grants g
    where g.user_id = v_user and g.revoked_at is null and g.until > now() and g.tier = v_tier;
  v_v := coalesce(m.voucher_cents, 0);
  return jsonb_build_object(
    'enabled', true,
    'tier', v_tier,
    'review_at', v_review,
    'status_cents', v_window.status_cents,
    'days', v_window.days,
    'voucher_cents', v_v,
    'next_voucher_value_cents', cercle_voucher_value(v_tier),
    'member_code', member_code(v_user),
    'birth_day', m.birth_day,
    'birth_month', m.birth_month,
    'samples', case v_tier when 'vip' then r.samples_vip when 'silver' then r.samples_silver else r.samples_bronze end,
    'rules', jsonb_build_object(
      'silver_cents', r.silver_cents, 'vip_cents', r.vip_cents, 'vip_days', r.vip_days,
      'tranche_cents', r.tranche_cents, 'voucher_min_cents', r.voucher_min_cents,
      'voucher_bronze_cents', r.voucher_bronze_cents, 'voucher_silver_cents', r.voucher_silver_cents,
      'voucher_vip_cents', r.voucher_vip_cents, 'birthday_days', r.birthday_days,
      'birthday', jsonb_build_object('bronze', r.birthday_bronze, 'silver', r.birthday_silver, 'vip', r.birthday_vip),
      'samples', jsonb_build_object('bronze', r.samples_bronze, 'silver', r.samples_silver, 'vip', r.samples_vip),
      'return_days', r.return_days
    ),
    'pending', (
      select jsonb_build_object(
        'status_cents', coalesce(sum(cercle_kept(l.status_cents, l.quantity, l.returned_quantity)), 0),
        'voucher_cents', coalesce(sum(cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity)), 0),
        'next_validation', min(l.validate_after)
      )
      from cercle_lines l where l.user_id = v_user and l.state = 'en_attente'
    ),
    'vouchers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'code', v.code, 'value_cents', v.value_cents, 'tier', v.tier, 'issued_at', v.issued_at,
        'expires_at', v.expires_at, 'status', case when v.status = 'disponible' and v.expires_at < now() then 'expire' else v.status end,
        'ready', v.shopify_discount_id is not null
      ) order by v.expires_at)
      from cercle_vouchers v
      where v.user_id = v_user and (v.status = 'disponible' or v.issued_at > now() - interval '12 months')
    ), '[]'::jsonb),
    'birthday', (
      select jsonb_build_object('code', b.code, 'rate', b.rate, 'starts_at', b.starts_at, 'ends_at', b.ends_at,
        'status', case when b.status = 'disponible' and b.ends_at < now() then 'expire' else b.status end,
        'ready', b.shopify_discount_id is not null)
      from cercle_birthdays b where b.user_id = v_user and b.ends_at > now() - interval '7 days'
      order by b.year desc limit 1
    ),
    'gifts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'tier', g.tier, 'status', g.status, 'gift_title', g.gift_title, 'delivery', g.delivery,
        'opened_at', g.opened_at, 'chosen_at', g.chosen_at, 'delivered_at', g.delivered_at
      ) order by g.opened_at)
      from cercle_gift_rights g where g.user_id = v_user and g.status <> 'annule'
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(h order by h.paid_at desc) from (
        select l.order_ref, l.title, l.reason, l.state, l.paid_at, l.validate_after, l.channel,
          cercle_kept(l.status_cents, l.quantity, l.returned_quantity) as status_cents,
          cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity) as voucher_cents,
          l.returned_quantity > 0 as returned
        from cercle_lines l where l.user_id = v_user
        order by l.paid_at desc limit 40
      ) h
    ), '[]'::jsonb)
  );
end;
$$;

-- Date d'anniversaire : saisie une seule fois par le membre (une correction passe par la boutique)
create or replace function set_my_birthday(p_day int, p_month int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'CONNEXION_REQUISE';
  end if;
  if p_month not between 1 and 12 or p_day not between 1 and extract(day from (make_date(2024, p_month, 1) + interval '1 month - 1 day')) then
    raise exception 'DATE_INVALIDE';
  end if;
  insert into cercle_members (user_id, birth_day, birth_month) values (auth.uid(), p_day, p_month)
    on conflict (user_id) do update set birth_day = excluded.birth_day, birth_month = excluded.birth_month, updated_at = now()
      where cercle_members.birth_day is null;
  if not found then
    raise exception 'ANNIVERSAIRE_DEJA_RENSEIGNE';
  end if;
end;
$$;

-- Choisir son cadeau : la référence est réservée au choix confirmé
create or replace function cercle_choose_gift(p_right uuid, p_gift uuid, p_delivery text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_right cercle_gift_rights;
  v_gift cercle_gifts;
begin
  select * into v_right from cercle_gift_rights where id = p_right and user_id = auth.uid() for update;
  if not found or v_right.status <> 'ouvert' then
    raise exception 'CADEAU_INDISPONIBLE';
  end if;
  if p_delivery not in ('boutique', 'colis') then
    raise exception 'REMISE_INCONNUE';
  end if;
  select * into v_gift from cercle_gifts where id = p_gift and tier = v_right.tier and active for update;
  if not found or (p_delivery = 'boutique' and v_gift.stock_boutique < 1) or (p_delivery = 'colis' and v_gift.stock_colis < 1) then
    raise exception 'CADEAU_EPUISE';
  end if;
  update cercle_gifts set
    stock_boutique = stock_boutique - case when p_delivery = 'boutique' then 1 else 0 end,
    stock_colis = stock_colis - case when p_delivery = 'colis' then 1 else 0 end
    where id = v_gift.id;
  update cercle_gift_rights set status = 'choisi', gift_id = v_gift.id, gift_title = v_gift.title,
    delivery = p_delivery, chosen_at = now()
    where id = v_right.id;
  insert into notifications (audience, category, title, body, target)
    values ('admin', 'fidelite', 'Cadeau du Cercle choisi',
      v_gift.title || ' — ' || case p_delivery when 'boutique' then 'retrait en boutique' else 'à ajouter au prochain colis' end
        || ' (carte ' || member_code(auth.uid()) || ')', 'admin');
end;
$$;

-- Sélection privée : réservée aux membres VIP, jamais exposée aux autres
create or replace function my_vip_selection() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not exists (select 1 from cercle_rules where id = 1 and enabled) then
    return jsonb_build_object('unlocked', false);
  end if;
  if cercle_tier(v_user) <> 'vip' then
    return jsonb_build_object('unlocked', false);
  end if;
  return jsonb_build_object('unlocked', true, 'offers', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'title', o.title, 'kind', o.kind, 'rate', o.rate, 'house', o.house, 'variants', o.variants,
      'ends_at', o.ends_at, 'quota_per_account', o.quota_per_account,
      'code', (select c.code from cercle_vip_codes c where c.offer_id = o.id and c.user_id = v_user and c.shopify_discount_id is not null)
    ) order by o.kind, o.ends_at nulls last)
    from cercle_vip_offers o
    where o.state = 'active' and 'app' = any (o.channels)
      and (o.starts_at is null or o.starts_at <= now()) and (o.ends_at is null or o.ends_at > now())
      and (o.stock is null or o.stock > 0)
  ), '[]'::jsonb));
end;
$$;

-- Variantes en promotion publique en ce moment : elles ne rapportent pas de points et bloquent les autres offres
create or replace function cercle_public_variants() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct v), array[]::text[])
  from cercle_public_campaigns c, unnest(c.variants) v
  where c.active and c.starts_at <= now() and c.ends_at > now()
$$;

-- --- Administration
create or replace function admin_cercle_member(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w record;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  perform cercle_settle(p_user);
  select * into w from cercle_window(p_user, now());
  return jsonb_build_object(
    'tier', cercle_tier(p_user),
    'status_cents', w.status_cents,
    'days', w.days,
    'voucher_cents', coalesce((select voucher_cents from cercle_members where user_id = p_user), 0),
    'review_at', (select max(until) from cercle_tier_grants where user_id = p_user and revoked_at is null and until > now()),
    'vouchers', coalesce((select jsonb_agg(to_jsonb(v) order by v.issued_at desc) from cercle_vouchers v where v.user_id = p_user), '[]'::jsonb),
    'gifts', coalesce((select jsonb_agg(to_jsonb(g) order by g.opened_at) from cercle_gift_rights g where g.user_id = p_user), '[]'::jsonb),
    'birthday', (select jsonb_build_object('day', birth_day, 'month', birth_month) from cercle_members where user_id = p_user),
    'lines', coalesce((select jsonb_agg(to_jsonb(l) order by l.paid_at desc) from cercle_lines l where l.user_id = p_user), '[]'::jsonb),
    'alerts', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from cercle_alerts a where a.user_id = p_user and a.resolved_at is null), '[]'::jsonb)
  );
end;
$$;

-- Ligne au tarif incertain : VANORA tranche après contrôle, puis le délai de retour s'applique
create or replace function admin_cercle_verify_line(p_line uuid, p_reason text, p_validate_after timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare
  l cercle_lines;
  c record;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  select * into l from cercle_lines where id = p_line and state = 'en_attente' for update;
  if not found or l.reason <> 'A_VERIFIER' or p_reason not in ('HORS_REMISE', 'PUBLIC', 'TARIF_VIP') then
    raise exception 'LIGNE_INCONNUE';
  end if;
  select * into c from cercle_credits(p_reason, l.net_cents);
  update cercle_lines set reason = p_reason, status_cents = c.status_cents, voucher_cents = c.voucher_cents,
    validate_after = p_validate_after where id = l.id;
  insert into cercle_audit (author, author_email, entity, entity_id, action, before, after)
    values (auth.uid(), (select email from auth.users where id = auth.uid()), 'cercle_lines', l.id::text, 'controle',
      to_jsonb(l), (select to_jsonb(x) from cercle_lines x where x.id = l.id));
  perform cercle_settle(l.user_id);
end;
$$;

create or replace function admin_cercle_gift(p_right uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v cercle_gift_rights;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  select * into v from cercle_gift_rights where id = p_right for update;
  if not found then
    raise exception 'CADEAU_INCONNU';
  end if;
  if p_action = 'remis' and v.status = 'choisi' then
    update cercle_gift_rights set status = 'remis', delivered_at = now() where id = v.id;
  elsif p_action = 'liberer' and v.status = 'choisi' then
    -- Annulation avant remise : le stock et le droit sont libérés
    update cercle_gifts set
      stock_boutique = stock_boutique + case when v.delivery = 'boutique' then 1 else 0 end,
      stock_colis = stock_colis + case when v.delivery = 'colis' then 1 else 0 end
      where id = v.gift_id;
    update cercle_gift_rights set status = 'ouvert', gift_id = null, gift_title = null, delivery = null, chosen_at = null
      where id = v.id;
  else
    raise exception 'ACTION_IMPOSSIBLE';
  end if;
  insert into cercle_audit (author, author_email, entity, entity_id, action, before, after)
    values (auth.uid(), (select email from auth.users where id = auth.uid()), 'cercle_gift_rights', v.id::text, p_action,
      to_jsonb(v), (select to_jsonb(x) from cercle_gift_rights x where x.id = v.id));
end;
$$;

create or replace function admin_cercle_resolve_alert(p_alert uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  update cercle_alerts set resolved_at = now() where id = p_alert;
end;
$$;

-- Validation des points arrivés à échéance pour tous les membres (rapprochement quotidien)
create or replace function cercle_settle_all() returns int
language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  n int := 0;
begin
  for u in
    select distinct user_id from cercle_lines where state = 'en_attente' and validate_after <= now()
    union
    select user_id from cercle_members where birth_day is not null
  loop
    perform cercle_settle(u);
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function admin_cercle_settle_all() returns int
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  return cercle_settle_all();
end;
$$;

-- Fonctions internes : réservées au serveur
do $$
declare
  f text;
begin
  foreach f in array array[
    'cercle_reach(uuid,int,int,text)', 'cercle_validate_order(uuid,text)', 'cercle_return_line(text,text,int)',
    'cercle_cancel_order(text)', 'cercle_open_birthday(uuid)', 'cercle_settle(uuid)', 'cercle_ingest_order(jsonb)',
    'cercle_first_delivery(text,text)', 'cercle_notify(uuid,text,text,text)', 'cercle_alert(uuid,text,text,text)',
    'cercle_settle_all()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'my_cercle()', 'set_my_birthday(int,int)', 'cercle_choose_gift(uuid,uuid,text)', 'my_vip_selection()',
    'cercle_public_variants()', 'admin_cercle_member(uuid)', 'admin_cercle_verify_line(uuid,text,timestamptz)',
    'admin_cercle_gift(uuid,text)', 'admin_cercle_resolve_alert(uuid)', 'admin_cercle_settle_all()'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'grant execute on function cercle_public_variants() to anon';
end;
$$;

-- --- Liens avec Shopify (fonctions serveur uniquement)
alter table cercle_vouchers add column if not exists shopify_deactivated boolean not null default false;

-- Membre retrouvé par l'e-mail de la commande (site, caisse)
create or replace function cercle_user_by_email(p_email text) returns uuid
language sql stable security definer set search_path = public as $$
  select u.id from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1
$$;
revoke all on function cercle_user_by_email(text) from public, anon, authenticated;
revoke all on function cercle_tier(uuid, timestamptz) from public, anon;
grant execute on function cercle_tier(uuid, timestamptz) to authenticated;

-- Rapprochement quotidien : points arrivés à échéance et anniversaires, chaque nuit à 3 h 15 (si pg_cron est activé)
do $$
begin
  perform cron.unschedule('cercle-quotidien');
exception when others then null;
end;
$$;
do $$
begin
  perform cron.schedule('cercle-quotidien', '15 2 * * *', 'select cercle_settle_all()');
exception when others then
  raise notice 'pg_cron indisponible : la validation se fait à chaque ouverture de la carte et depuis l''administration';
end;
$$;

-- --- QR code temporaire du membre, lu en boutique : valable cinq minutes, jamais réutilisable après
create table if not exists cercle_passes (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
alter table cercle_passes enable row level security;

create or replace function my_cercle_pass() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_token text := 'VC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  v_until timestamptz := now() + interval '5 minutes';
begin
  if auth.uid() is null then
    raise exception 'CONNEXION_REQUISE';
  end if;
  delete from cercle_passes where user_id = auth.uid() or expires_at < now() - interval '1 day';
  insert into cercle_passes (token, user_id, expires_at) values (v_token, auth.uid(), v_until);
  return jsonb_build_object('token', v_token, 'expires_at', v_until);
end;
$$;

-- Le vendeur scanne : le QR doit être récent, il renvoie le numéro de carte du membre
create or replace function admin_cercle_pass(p_token text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  select user_id into v_user from cercle_passes where token = upper(trim(p_token)) and expires_at > now();
  if v_user is null then
    raise exception 'QR_EXPIRE';
  end if;
  return member_code(v_user);
end;
$$;
revoke all on function my_cercle_pass() from public;
grant execute on function my_cercle_pass() to authenticated;
revoke all on function admin_cercle_pass(text) from public;
grant execute on function admin_cercle_pass(text) to authenticated;

-- --- Statut VIP de toute l'app (événements, promotions réservées) : une fois le Cercle V2 en service,
-- il suit le rang du Cercle ; un statut forcé par VANORA dans l'administration reste prioritaire.
create or replace function is_vip(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_user is null then false
    when exists (select 1 from vip_overrides o where o.user_id = p_user)
      then (select o.status = 'vip' from vip_overrides o where o.user_id = p_user)
    when exists (select 1 from cercle_rules r where r.id = 1 and r.enabled)
      then cercle_tier(p_user) = 'vip'
    else coalesce((
      select s.vip_threshold_euros is not null and vip_spent(p_user) >= round(s.vip_threshold_euros * 100)
      from settings s where s.id = 1
    ), false)
  end
$$;

-- --- Cadeaux : quand une sélection épuisée est réassortie, les membres dont le droit est ouvert sont prévenus
create or replace function cercle_gift_restock() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not new.active or new.stock_boutique + new.stock_colis = 0 then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.active and old.stock_boutique + old.stock_colis > 0 then
    return new;
  end if;
  if exists (select 1 from cercle_gifts g where g.id <> new.id and g.tier = new.tier and g.active and g.stock_boutique + g.stock_colis > 0) then
    return new;
  end if;
  for v_user in select user_id from cercle_gift_rights where tier = new.tier and status = 'ouvert' loop
    perform cercle_notify(v_user, 'Votre cadeau vous attend', 'La sélection est de nouveau disponible dans le Cercle.');
  end loop;
  return new;
end;
$$;
drop trigger if exists cercle_gift_restock on cercle_gifts;
create trigger cercle_gift_restock after insert or update on cercle_gifts
  for each row execute function cercle_gift_restock();

-- --- Avant-premières : une sortie encore masquée du public se découvre plus tôt en Silver et VIP
create table if not exists cercle_previews (
  launch_id uuid primary key references launches (id) on delete cascade,
  starts_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table cercle_previews enable row level security;
drop policy if exists "admin gère" on cercle_previews;
create policy "admin gère" on cercle_previews for all using (is_admin()) with check (is_admin());

create or replace function my_cercle_previews() returns setof launches
language sql stable security definer set search_path = public as $$
  select l.* from launches l join cercle_previews p on p.launch_id = l.id
  where not l.published and p.starts_at <= now()
    and exists (select 1 from cercle_rules where id = 1 and enabled)
    and auth.uid() is not null and cercle_tier(auth.uid()) in ('silver', 'vip')
  order by p.starts_at
$$;
revoke all on function my_cercle_previews() from public;
grant execute on function my_cercle_previews() to authenticated;

-- --- Liste d'attente des événements VIP : une annulation prévient la première personne inscrite
create table if not exists event_waitlist (
  event_id uuid not null references vip_events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  primary key (event_id, user_id)
);
alter table event_waitlist enable row level security;
drop policy if exists "admin ou soi" on event_waitlist;
create policy "admin ou soi" on event_waitlist for select using (is_admin() or user_id = auth.uid());

create or replace function join_event_waitlist(p_event uuid, p_join boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'CONNEXION_REQUISE';
  end if;
  if not p_join then
    delete from event_waitlist where event_id = p_event and user_id = auth.uid();
    return false;
  end if;
  if not is_vip(auth.uid()) then
    raise exception 'VIP_REQUIS';
  end if;
  if not exists (select 1 from vip_events where id = p_event and published and (starts_at is null or starts_at > now())) then
    raise exception 'EVENEMENT_INDISPONIBLE';
  end if;
  insert into event_waitlist (event_id, user_id) values (p_event, auth.uid()) on conflict do nothing;
  return true;
end;
$$;
revoke all on function join_event_waitlist(uuid, boolean) from public;
grant execute on function join_event_waitlist(uuid, boolean) to authenticated;

create or replace function event_waitlist_next() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_seats int := new.quantity;
begin
  if new.status <> 'annule' or old.status = 'annule' then
    return new;
  end if;
  for v_user in
    select w.user_id from event_waitlist w
    join vip_events e on e.id = w.event_id
    where w.event_id = new.event_id and w.notified_at is null and (e.starts_at is null or e.starts_at > now())
    order by w.created_at limit v_seats
  loop
    perform cercle_notify(v_user, 'Une place s’est libérée', 'Retrouvez l’événement dans le Cercle pour la réserver.', 'vip');
    update event_waitlist set notified_at = now() where event_id = new.event_id and user_id = v_user;
  end loop;
  return new;
end;
$$;
drop trigger if exists event_waitlist_next on event_tickets;
create trigger event_waitlist_next after update on event_tickets
  for each row execute function event_waitlist_next();
