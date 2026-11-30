-- Installation complète de la base VANORA, en une seule fois, sur un projet Supabase vide.
-- Tout passe ou rien ne passe : en cas d'erreur, la base reste telle qu'elle était.
-- Ordre : schema.sql, 002 à 013, 014_cercle_vip.sql, 015, 017, les articles du journal, puis 018.
-- (014_puis_016 et 016 ne servent qu'à corriger une base où 015 a été passé avant 014.)
begin;


-- =====================================================================
-- schema.sql
-- =====================================================================
-- Base de données de l'administration Vanora (Supabase / PostgreSQL).
-- Produits, prix, stocks, commandes, clients et promotions restent dans Shopify : rien ici ne les duplique.
-- À exécuter une fois dans l'éditeur SQL de Supabase, puis supabase/seed_articles.sql.

-- Comptes autorisés à administrer. Ajouter un membre de l'équipe :
--   insert into admins (user_id) select id from auth.users where email = 'prenom@vanora-parfums.com';
create table admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid())
$$;

create table settings (
  id int primary key default 1 check (id = 1),
  hero_subtitle text,
  shop_name text,
  address text,
  opening_hours text,
  phone text,
  email text,
  loyalty_intro text,
  vip_intro text,
  vip_benefits text
);
insert into settings (id, shop_name, address)
values (1, 'VANORA Parfums', '30 rue Henri Barbusse, Nanterre');

create table experiences (
  id uuid primary key default gen_random_uuid(),
  kicker text,
  title text not null,
  description text,
  duration_min int check (duration_min > 0),
  location text,
  price numeric(10, 2) check (price >= 0),
  payment_note text,
  image text,
  max_participants int not null default 1 check (max_participants > 0),
  position int not null default 0,
  published boolean not null default false
);

create table slots (
  id uuid primary key default gen_random_uuid(),
  experience_id uuid not null references experiences (id) on delete cascade,
  starts_at timestamptz not null,
  capacity int not null default 1 check (capacity > 0),
  closed boolean not null default false
);
create index on slots (experience_id, starts_at);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  -- « restrict » : un créneau qui a des réservations ne disparaît pas par erreur
  slot_id uuid not null references slots (id) on delete restrict,
  name text not null,
  email text not null,
  phone text,
  participants int not null check (participants > 0),
  status text not null default 'confirmee' check (status in ('confirmee', 'annulee', 'honoree')),
  note text,
  created_at timestamptz not null default now()
);
create index on bookings (slot_id);

create table launches (
  id uuid primary key default gen_random_uuid(),
  brand text,
  title text not null,
  description text,
  expected_label text,
  image text,
  position int not null default 0,
  published boolean not null default false
);

create table launch_alerts (
  id uuid primary key default gen_random_uuid(),
  launch_id uuid not null references launches (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  unique (launch_id, email)
);

create table vip_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  date_label text,
  description text,
  image text,
  position int not null default 0,
  published boolean not null default false
);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  published_at timestamptz not null default now(),
  published boolean not null default false
);

create table rewards (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  points int check (points >= 0),
  description text,
  position int not null default 0,
  published boolean not null default false
);

create table articles (
  id text primary key,
  category text not null default 'matieres' check (category in ('matieres', 'guide', 'maisons')),
  kicker text,
  title text not null,
  excerpt text,
  image text,
  video text,
  minutes int not null default 4,
  family text,
  collection text,
  body text,
  position int not null default 0,
  published boolean not null default false
);

-- Droits : tout est fermé par défaut, le public ne lit que ce qui est publié
alter table admins enable row level security;
alter table settings enable row level security;
alter table experiences enable row level security;
alter table slots enable row level security;
alter table bookings enable row level security;
alter table launches enable row level security;
alter table launch_alerts enable row level security;
alter table vip_events enable row level security;
alter table announcements enable row level security;
alter table rewards enable row level security;
alter table articles enable row level security;

create policy "chacun voit son propre statut admin" on admins
  for select using (user_id = auth.uid());

create policy "lecture publique" on settings for select using (true);
create policy "admin modifie" on settings for update using (is_admin()) with check (is_admin());

create policy "publié ou admin" on experiences for select using (published or is_admin());
create policy "publié ou admin" on launches for select using (published or is_admin());
create policy "publié ou admin" on vip_events for select using (published or is_admin());
create policy "publié ou admin" on rewards for select using (published or is_admin());
create policy "publié ou admin" on articles for select using (published or is_admin());
create policy "publié ou admin" on announcements
  for select using ((published and published_at <= now()) or is_admin());

create policy "admin écrit" on experiences for all using (is_admin()) with check (is_admin());
create policy "admin écrit" on launches for all using (is_admin()) with check (is_admin());
create policy "admin écrit" on vip_events for all using (is_admin()) with check (is_admin());
create policy "admin écrit" on rewards for all using (is_admin()) with check (is_admin());
create policy "admin écrit" on articles for all using (is_admin()) with check (is_admin());
create policy "admin écrit" on announcements for all using (is_admin()) with check (is_admin());
create policy "admin écrit" on slots for all using (is_admin()) with check (is_admin());
-- Coordonnées des clients : administrateurs uniquement
create policy "admin écrit" on bookings for all using (is_admin()) with check (is_admin());
create policy "admin écrit" on launch_alerts for all using (is_admin()) with check (is_admin());

-- Le public voit les places restantes, jamais les réservations
create function available_slots()
returns table (id uuid, experience_id uuid, starts_at timestamptz, remaining int)
language sql stable security definer set search_path = public as $$
  select s.id, s.experience_id, s.starts_at,
         (s.capacity - coalesce((
           select sum(b.participants) from bookings b
           where b.slot_id = s.id and b.status <> 'annulee'
         ), 0))::int
  from slots s
  join experiences e on e.id = s.experience_id and e.published
  where not s.closed and s.starts_at > now()
  order by s.starts_at
$$;

-- Réserve une place. Le verrou sur le créneau empêche deux clients de prendre la dernière place.
create function book_slot(
  p_slot_id uuid, p_name text, p_email text, p_phone text, p_participants int
) returns table (code text, starts_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_slot slots%rowtype;
  v_max int;
  v_taken int;
  v_code text;
begin
  if coalesce(trim(p_name), '') = '' or length(p_name) > 200 then
    raise exception 'NOM_INVALIDE';
  end if;
  if p_email is null or length(p_email) > 320 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  if p_participants is null or p_participants < 1 then
    raise exception 'PARTICIPANTS_INVALIDES';
  end if;

  select * into v_slot from slots s where s.id = p_slot_id for update;
  if not found or v_slot.closed or v_slot.starts_at <= now() then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  select e.max_participants into v_max from experiences e
    where e.id = v_slot.experience_id and e.published;
  if not found then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  if p_participants > v_max then
    raise exception 'TROP_DE_PARTICIPANTS';
  end if;
  select coalesce(sum(b.participants), 0) into v_taken from bookings b
    where b.slot_id = p_slot_id and b.status <> 'annulee';
  if v_taken + p_participants > v_slot.capacity then
    raise exception 'COMPLET';
  end if;

  v_code := 'VA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into bookings (code, slot_id, name, email, phone, participants)
    values (v_code, p_slot_id, trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_participants);
  return query select v_code, v_slot.starts_at;
end;
$$;

create function add_launch_alert(p_launch_id uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_email is null or length(p_email) > 320 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  if not exists (select 1 from launches l where l.id = p_launch_id and l.published) then
    raise exception 'SORTIE_INDISPONIBLE';
  end if;
  insert into launch_alerts (launch_id, email)
    values (p_launch_id, lower(trim(p_email)))
    on conflict (launch_id, email) do nothing;
end;
$$;

-- Les fonctions sont privées par défaut, seules celles-ci sont ouvertes au public
revoke all on function available_slots() from public;
revoke all on function book_slot(uuid, text, text, text, int) from public;
revoke all on function add_launch_alert(uuid, text) from public;
grant execute on function available_slots() to anon, authenticated;
grant execute on function book_slot(uuid, text, text, text, int) to anon, authenticated;
grant execute on function add_launch_alert(uuid, text) to anon, authenticated;

-- Photos envoyées depuis l'admin : lecture publique, écriture réservée aux administrateurs
insert into storage.buckets (id, name, public) values ('media', 'media', true);
create policy "lecture publique" on storage.objects for select using (bucket_id = 'media');
create policy "admin envoie" on storage.objects for insert with check (bucket_id = 'media' and is_admin());
create policy "admin modifie" on storage.objects for update using (bucket_id = 'media' and is_admin());
create policy "admin supprime" on storage.objects for delete using (bucket_id = 'media' and is_admin());


-- =====================================================================
-- 002_paiement_et_compte.sql
-- =====================================================================
-- Paiements Stripe et demandes de suppression de compte.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après schema.sql.

create table checkouts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  amount_cents int not null check (amount_cents > 0),
  payload jsonb not null,
  status text not null default 'en_attente'
    check (status in ('en_attente', 'creation', 'commandee', 'erreur')),
  stripe_intent text unique,
  shopify_order text,
  error text,
  created_at timestamptz not null default now()
);
create index on checkouts (created_at desc);

-- Écriture réservée aux fonctions serveur, lecture réservée aux administrateurs
alter table checkouts enable row level security;
create policy "admin lit" on checkouts for select using (is_admin());

create table account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table account_deletion_requests enable row level security;
create policy "admin gère" on account_deletion_requests
  for all using (is_admin()) with check (is_admin());

create function request_account_deletion(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_email is null or length(p_email) > 320 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  insert into account_deletion_requests (email)
    values (lower(trim(p_email)))
    on conflict (email) do update set handled = false, created_at = now();
end;
$$;
revoke all on function request_account_deletion(text) from public;
grant execute on function request_account_deletion(text) to anon, authenticated;

-- Mondial Relay : activation et tarifs, réglés dans l'admin
alter table settings
  add column relay_enabled boolean not null default false,
  add column relay_price numeric(10, 2) check (relay_price >= 0),
  add column relay_free_above numeric(10, 2) check (relay_free_above >= 0);


-- =====================================================================
-- 003_commandes.sql
-- =====================================================================
-- Commandes gérées par Vanora : le statut saisi dans l'admin s'affiche dans l'app.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 002_paiement_et_compte.sql.

alter table checkouts
  add column order_code text unique,
  add column order_status text
    check (order_status in ('confirmee', 'preparation', 'expediee', 'livree', 'annulee')),
  add column status_history jsonb not null default '[]'::jsonb;

create policy "admin modifie" on checkouts for update using (is_admin()) with check (is_admin());

-- Chaque changement de statut est daté : c'est ce qui alimente les notifications du client
create function record_order_status() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.order_status is distinct from old.order_status and new.order_status is not null then
    new.status_history := old.status_history
      || jsonb_build_object('status', new.order_status, 'at', now());
  end if;
  return new;
end;
$$;

create trigger checkouts_status_history
  before update on checkouts
  for each row execute function record_order_status();

-- Le client ne voit une commande qu'avec sa référence et son e-mail
create function track_order(p_reference text, p_email text)
returns table (
  id uuid,
  order_code text,
  order_status text,
  status_history jsonb,
  amount_cents int,
  created_at timestamptz,
  payload jsonb
)
language sql stable security definer set search_path = public as $$
  select c.id, c.order_code, c.order_status, c.status_history, c.amount_cents, c.created_at, c.payload
  from checkouts c
  where c.order_code is not null
    and c.email = lower(trim(p_email))
    and (c.id::text = trim(p_reference) or c.order_code = upper(trim(p_reference)))
$$;
revoke all on function track_order(text, text) from public;
grant execute on function track_order(text, text) to anon, authenticated;


-- =====================================================================
-- 004_comptes_et_remboursements.sql
-- =====================================================================
-- Comptes clients et demandes de remboursement.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 003_commandes.sql.

alter table checkouts
  add column user_id uuid references auth.users (id) on delete set null,
  add column refund_requested_at timestamptz;
create index on checkouts (user_id);

-- Le type de retour change : la fonction doit être recréée
drop function track_order(text, text);

create function track_order(p_reference text, p_email text)
returns table (
  id uuid,
  email text,
  order_code text,
  order_status text,
  status_history jsonb,
  amount_cents int,
  created_at timestamptz,
  refund_requested_at timestamptz,
  payload jsonb
)
language sql stable security definer set search_path = public as $$
  select c.id, c.email, c.order_code, c.order_status, c.status_history, c.amount_cents,
         c.created_at, c.refund_requested_at, c.payload
  from checkouts c
  where c.order_code is not null
    and c.email = lower(trim(p_email))
    and (c.id::text = trim(p_reference) or c.order_code = upper(trim(p_reference)))
$$;
revoke all on function track_order(text, text) from public;
grant execute on function track_order(text, text) to anon, authenticated;

-- Les commandes payées avec ce compte : le lien vient du serveur de paiement, pas de l'e-mail saisi
create function my_orders()
returns table (
  id uuid,
  email text,
  order_code text,
  order_status text,
  status_history jsonb,
  amount_cents int,
  created_at timestamptz,
  refund_requested_at timestamptz,
  payload jsonb
)
language sql stable security definer set search_path = public as $$
  select c.id, c.email, c.order_code, c.order_status, c.status_history, c.amount_cents,
         c.created_at, c.refund_requested_at, c.payload
  from checkouts c
  where c.order_code is not null and c.user_id = auth.uid()
$$;
revoke all on function my_orders() from public;
grant execute on function my_orders() to authenticated;

-- Demande de remboursement : par le compte de la commande, ou par son e-mail pour un achat sans compte
create function request_refund(p_order_id uuid, p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  update checkouts c
    set refund_requested_at = coalesce(c.refund_requested_at, now())
    where c.id = p_order_id
      and c.order_code is not null
      and (c.user_id = auth.uid() or c.email = lower(trim(p_email)))
    returning c.order_code into v_code;
  if v_code is null then
    raise exception 'COMMANDE_INTROUVABLE';
  end if;
  return v_code;
end;
$$;
revoke all on function request_refund(uuid, text) from public;
grant execute on function request_refund(uuid, text) to anon, authenticated;


-- =====================================================================
-- 005_fidelite_et_reservations.sql
-- =====================================================================
-- Fidélité pilotée par l'admin, réservations du client, reprise des commandes bloquées.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 004_comptes_et_remboursements.sql.

-- Moment où le serveur a pris une commande en charge : permet de reprendre après une panne
alter table checkouts add column claimed_at timestamptz;

-- Fidélité : désactivée tant que Vanora ne l'a pas décidé dans l'admin
alter table settings
  add column loyalty_enabled boolean not null default false,
  add column loyalty_points_per_euro numeric(10, 2) check (loyalty_points_per_euro >= 0);

-- Solde calculé sur les commandes du compte. Une commande annulée ne rapporte rien.
create function my_loyalty_points() returns int
language sql stable security definer set search_path = public as $$
  select case
    when s.loyalty_enabled and s.loyalty_points_per_euro is not null then
      coalesce((
        select floor(sum(c.amount_cents) / 100.0 * s.loyalty_points_per_euro)::int
        from checkouts c
        where c.user_id = auth.uid()
          and c.order_code is not null
          and c.order_status is distinct from 'annulee'
      ), 0)
  end
  from settings s
  where s.id = 1
$$;
revoke all on function my_loyalty_points() from public;
grant execute on function my_loyalty_points() to authenticated;

-- Réservations rattachées au compte du client
alter table bookings add column user_id uuid references auth.users (id) on delete set null;
create index on bookings (user_id);

-- Même contrôle des places qu'avant, en retenant le compte connecté
create or replace function book_slot(
  p_slot_id uuid, p_name text, p_email text, p_phone text, p_participants int
) returns table (code text, starts_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_slot slots%rowtype;
  v_max int;
  v_taken int;
  v_code text;
begin
  if coalesce(trim(p_name), '') = '' or length(p_name) > 200 then
    raise exception 'NOM_INVALIDE';
  end if;
  if p_email is null or length(p_email) > 320 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  if p_participants is null or p_participants < 1 then
    raise exception 'PARTICIPANTS_INVALIDES';
  end if;

  select * into v_slot from slots s where s.id = p_slot_id for update;
  if not found or v_slot.closed or v_slot.starts_at <= now() then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  select e.max_participants into v_max from experiences e
    where e.id = v_slot.experience_id and e.published;
  if not found then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  if p_participants > v_max then
    raise exception 'TROP_DE_PARTICIPANTS';
  end if;
  select coalesce(sum(b.participants), 0) into v_taken from bookings b
    where b.slot_id = p_slot_id and b.status <> 'annulee';
  if v_taken + p_participants > v_slot.capacity then
    raise exception 'COMPLET';
  end if;

  v_code := 'VA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into bookings (code, slot_id, user_id, name, email, phone, participants)
    values (v_code, p_slot_id, auth.uid(), trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_participants);
  return query select v_code, v_slot.starts_at;
end;
$$;

create function my_bookings()
returns table (
  code text, status text, participants int, starts_at timestamptz,
  title text, duration_min int, location text, payment_note text
)
language sql stable security definer set search_path = public as $$
  select b.code, b.status, b.participants, s.starts_at,
         e.title, e.duration_min, e.location, e.payment_note
  from bookings b
  join slots s on s.id = b.slot_id
  join experiences e on e.id = s.experience_id
  where b.user_id = auth.uid()
  order by s.starts_at desc
$$;
revoke all on function my_bookings() from public;
grant execute on function my_bookings() to authenticated;

-- Réservation faite sans compte : retrouvée avec son numéro et son e-mail
create function track_booking(p_code text, p_email text)
returns table (
  code text, status text, participants int, starts_at timestamptz,
  title text, duration_min int, location text, payment_note text
)
language sql stable security definer set search_path = public as $$
  select b.code, b.status, b.participants, s.starts_at,
         e.title, e.duration_min, e.location, e.payment_note
  from bookings b
  join slots s on s.id = b.slot_id
  join experiences e on e.id = s.experience_id
  where b.code = upper(trim(p_code)) and b.email = lower(trim(p_email))
$$;
revoke all on function track_booking(text, text) from public;
grant execute on function track_booking(text, text) to anon, authenticated;


-- =====================================================================
-- 006_cartes_cadeaux_et_points.sql
-- =====================================================================
-- Cartes cadeaux VANORA et échange de points de fidélité.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 005_fidelite_et_reservations.sql.

-- Réglages : tout reste désactivé tant que Vanora ne l'a pas décidé dans l'admin
alter table settings
  add column gift_cards_enabled boolean not null default false,
  add column gift_card_amounts text,
  add column gift_card_validity_months int check (gift_card_validity_months > 0);

-- Une récompense peut donner un avoir, utilisable au paiement comme une carte cadeau
alter table rewards add column credit_euros numeric(10, 2) check (credit_euros > 0);

create table gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  initial_cents int not null check (initial_cents > 0),
  balance_cents int not null check (balance_cents >= 0),
  status text not null default 'active' check (status in ('active', 'desactivee')),
  origin text not null check (origin in ('achat', 'recompense', 'boutique')),
  user_id uuid references auth.users (id) on delete set null,
  buyer_email text,
  recipient_name text,
  message text,
  checkout_id uuid unique references checkouts (id) on delete set null,
  note text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index on gift_cards (user_id);

create table gift_card_movements (
  id uuid primary key default gen_random_uuid(),
  gift_card_id uuid not null references gift_cards (id) on delete cascade,
  amount_cents int not null,
  kind text not null check (kind in ('emission', 'utilisation', 'liberation', 'ajustement')),
  checkout_id uuid references checkouts (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index on gift_card_movements (gift_card_id, created_at desc);

-- amount_cents reste le total de la commande ; Stripe encaisse ce total moins la carte cadeau
alter table checkouts
  add column gift_card_id uuid references gift_cards (id) on delete set null,
  add column gift_card_cents int not null default 0 check (gift_card_cents >= 0),
  add column loyalty_points int not null default 0 check (loyalty_points >= 0);
alter table checkouts add constraint checkouts_gift_card_max check (gift_card_cents <= amount_cents);
alter table checkouts drop constraint checkouts_status_check;
alter table checkouts add constraint checkouts_status_check
  check (status in ('en_attente', 'creation', 'commandee', 'erreur', 'abandonnee'));

create table loyalty_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  points int not null check (points <> 0),
  note text not null,
  created_at timestamptz not null default now()
);
create index on loyalty_adjustments (user_id);

create table reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  reward_id uuid references rewards (id) on delete set null,
  title text not null,
  points int not null check (points > 0),
  status text not null default 'en_attente' check (status in ('en_attente', 'utilisee', 'annulee')),
  gift_card_id uuid references gift_cards (id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on reward_redemptions (user_id);

-- Écriture réservée aux fonctions ci-dessous, lecture réservée aux administrateurs
alter table gift_cards enable row level security;
alter table gift_card_movements enable row level security;
alter table loyalty_adjustments enable row level security;
alter table reward_redemptions enable row level security;
create policy "admin lit" on gift_cards for select using (is_admin());
create policy "admin lit" on gift_card_movements for select using (is_admin());
create policy "admin lit" on loyalty_adjustments for select using (is_admin());
create policy "admin lit" on reward_redemptions for select using (is_admin());

-- Les points sont figés au taux du jour de la commande : changer le taux ne touche pas au passé
create function award_order_points() returns trigger
language plpgsql set search_path = public as $$
declare
  v_rate numeric;
begin
  if new.order_code is not null and old.order_code is null and new.user_id is not null then
    select s.loyalty_points_per_euro into v_rate from settings s
      where s.id = 1 and s.loyalty_enabled;
    new.loyalty_points := coalesce(floor(new.amount_cents / 100.0 * v_rate)::int, 0);
  end if;
  return new;
end;
$$;

create trigger checkouts_award_points
  before update on checkouts
  for each row execute function award_order_points();

-- --- Outils internes
create function gift_code_clean(p_code text) returns text
language sql immutable set search_path = public as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'))
$$;

create function new_gift_card(
  p_cents int, p_origin text, p_user uuid, p_buyer text, p_recipient text,
  p_message text, p_checkout uuid, p_note text
) returns gift_cards
language plpgsql security definer set search_path = public as $$
declare
  v_months int;
  v_card gift_cards;
begin
  select s.gift_card_validity_months into v_months from settings s where s.id = 1;
  insert into gift_cards (
    code, initial_cents, balance_cents, origin, user_id, buyer_email,
    recipient_name, message, checkout_id, note, expires_at
  ) values (
    'VC' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
         || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
    p_cents, p_cents, p_origin, p_user, p_buyer, p_recipient, p_message, p_checkout, p_note,
    case when v_months is null then null else now() + make_interval(months => v_months) end
  ) returning * into v_card;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, checkout_id, note)
    values (v_card.id, p_cents, 'emission', p_checkout, p_note);
  return v_card;
end;
$$;

create function member_code(p_user uuid) returns text
language sql immutable set search_path = public as $$
  select 'VM' || upper(substr(replace(p_user::text, '-', ''), 1, 10))
$$;

create function loyalty_balance(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select (
    coalesce((select sum(c.loyalty_points) from checkouts c
              where c.user_id = p_user and c.order_code is not null
                and c.order_status is distinct from 'annulee'), 0)
    + coalesce((select sum(a.points) from loyalty_adjustments a where a.user_id = p_user), 0)
    - coalesce((select sum(r.points) from reward_redemptions r
                where r.user_id = p_user and r.status <> 'annulee'), 0)
  )::int
$$;

create function loyalty_summary(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'points', greatest(loyalty_balance(p_user), 0),
    'member_code', member_code(p_user),
    'history', coalesce((
      select jsonb_agg(h order by h.at desc) from (
        select c.created_at as at, 'Commande ' || c.order_code as label, c.loyalty_points as points
          from checkouts c
          where c.user_id = p_user and c.order_code is not null and c.loyalty_points > 0
            and c.order_status is distinct from 'annulee'
        union all
        select a.created_at, a.note, a.points from loyalty_adjustments a where a.user_id = p_user
        union all
        select r.created_at, r.title, -r.points from reward_redemptions r
          where r.user_id = p_user and r.status <> 'annulee'
      ) h
    ), '[]'::jsonb),
    'redemptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'code', r.code, 'title', r.title, 'points', r.points, 'status', r.status,
        'created_at', r.created_at, 'gift_code', g.code
      ) order by r.created_at desc)
      from reward_redemptions r
      left join gift_cards g on g.id = r.gift_card_id
      where r.user_id = p_user
    ), '[]'::jsonb)
  )
$$;

-- --- Carte cadeau : consultation
create function gift_card_lookup(p_code text)
returns table (code text, balance_cents int, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select g.code, g.balance_cents, g.expires_at
  from gift_cards g
  where g.code = gift_code_clean(p_code)
    and g.status = 'active'
    and (g.expires_at is null or g.expires_at > now())
$$;

create function my_gift_cards()
returns table (
  code text, initial_cents int, balance_cents int, status text, origin text,
  recipient_name text, expires_at timestamptz, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select g.code, g.initial_cents, g.balance_cents, g.status, g.origin,
         g.recipient_name, g.expires_at, g.created_at
  from gift_cards g
  where g.user_id = auth.uid()
  order by g.created_at desc
$$;

-- Achat sans compte : la carte se retrouve avec la référence du paiement et l'e-mail utilisé
create function gift_card_for_checkout(p_checkout uuid, p_email text)
returns table (
  code text, initial_cents int, balance_cents int, status text, origin text,
  recipient_name text, expires_at timestamptz, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select g.code, g.initial_cents, g.balance_cents, g.status, g.origin,
         g.recipient_name, g.expires_at, g.created_at
  from gift_cards g
  join checkouts c on c.id = g.checkout_id
  where c.id = p_checkout and c.email = lower(trim(p_email))
$$;

-- --- Carte cadeau : réservées au serveur de paiement
create function issue_gift_card(p_checkout uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_checkout checkouts%rowtype;
  v_card gift_cards;
  v_code text;
begin
  select g.code into v_code from gift_cards g where g.checkout_id = p_checkout;
  if found then
    return v_code; -- Stripe peut rappeler : une seule carte par paiement
  end if;
  select * into v_checkout from checkouts c where c.id = p_checkout;
  if not found then
    raise exception 'COMMANDE_INTROUVABLE';
  end if;
  v_card := new_gift_card(
    v_checkout.amount_cents, 'achat', v_checkout.user_id, v_checkout.email,
    v_checkout.payload -> 'gift' ->> 'recipientName',
    v_checkout.payload -> 'gift' ->> 'message',
    p_checkout, null
  );
  return v_card.code;
end;
$$;

-- Le montant est retiré de la carte dès la préparation du paiement : deux achats simultanés
-- ne peuvent pas utiliser le même solde.
create function gift_card_hold(p_code text, p_checkout uuid, p_cents int) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if p_cents is null or p_cents <= 0 then
    raise exception 'MONTANT_INVALIDE';
  end if;
  update gift_cards g set balance_cents = g.balance_cents - p_cents
    where g.code = gift_code_clean(p_code)
      and g.status = 'active'
      and (g.expires_at is null or g.expires_at > now())
      and g.balance_cents >= p_cents
    returning g.id into v_id;
  if v_id is null then
    raise exception 'CARTE_INSUFFISANTE';
  end if;
  update checkouts c set gift_card_id = v_id, gift_card_cents = p_cents where c.id = p_checkout;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, checkout_id)
    values (v_id, -p_cents, 'utilisation', p_checkout);
  return v_id;
end;
$$;

-- Paiement abandonné : le montant revient sur la carte, une seule fois
create function gift_card_release(p_checkout uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_card uuid;
  v_cents int;
begin
  update checkouts c set status = 'abandonnee'
    where c.id = p_checkout and c.status = 'en_attente' and c.gift_card_id is not null
    returning c.gift_card_id, c.gift_card_cents into v_card, v_cents;
  if v_card is null then
    return false;
  end if;
  update gift_cards g set balance_cents = g.balance_cents + v_cents where g.id = v_card;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, checkout_id)
    values (v_card, v_cents, 'liberation', p_checkout);
  return true;
end;
$$;

-- --- Fidélité : côté client
create function my_loyalty() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then null
    when s.loyalty_enabled then loyalty_summary(auth.uid())
  end
  from settings s
  where s.id = 1
$$;

create function redeem_reward(p_reward_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_reward rewards%rowtype;
  v_card gift_cards;
  v_code text;
begin
  if v_user is null then
    raise exception 'CONNEXION_REQUISE';
  end if;
  -- Deux demandes simultanées du même client ne peuvent pas dépenser les mêmes points
  perform pg_advisory_xact_lock(hashtext('fidelite-' || v_user::text));
  if not exists (select 1 from settings s where s.id = 1 and s.loyalty_enabled) then
    raise exception 'FIDELITE_INACTIVE';
  end if;
  select * into v_reward from rewards r
    where r.id = p_reward_id and r.published and r.points > 0;
  if not found then
    raise exception 'RECOMPENSE_INDISPONIBLE';
  end if;
  if loyalty_balance(v_user) < v_reward.points then
    raise exception 'POINTS_INSUFFISANTS';
  end if;
  v_code := 'RW' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  if v_reward.credit_euros is not null then
    v_card := new_gift_card(
      round(v_reward.credit_euros * 100)::int, 'recompense', v_user, null, null, null, null, v_reward.title
    );
  end if;
  insert into reward_redemptions (code, user_id, reward_id, title, points, status, gift_card_id, used_at)
    values (
      v_code, v_user, v_reward.id, v_reward.title, v_reward.points,
      case when v_card.id is null then 'en_attente' else 'utilisee' end,
      v_card.id,
      case when v_card.id is null then null else now() end
    );
  return loyalty_summary(v_user);
end;
$$;

-- --- Administration : chaque fonction vérifie elle-même le compte
create function admin_issue_gift_card(p_cents int, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_card gift_cards;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_cents is null or p_cents <= 0 then
    raise exception 'MONTANT_INVALIDE';
  end if;
  v_card := new_gift_card(p_cents, 'boutique', null, null, null, null, null, nullif(trim(p_note), ''));
  return v_card.code;
end;
$$;

create function admin_adjust_gift_card(p_id uuid, p_cents int, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_cents is null or p_cents = 0 or coalesce(trim(p_note), '') = '' then
    raise exception 'AJUSTEMENT_INVALIDE';
  end if;
  update gift_cards g set balance_cents = g.balance_cents + p_cents
    where g.id = p_id and g.balance_cents + p_cents >= 0;
  if not found then
    raise exception 'SOLDE_INSUFFISANT';
  end if;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, note)
    values (p_id, p_cents, 'ajustement', trim(p_note));
end;
$$;

create function admin_set_gift_card_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  update gift_cards g set status = p_status where g.id = p_id;
end;
$$;

create function admin_loyalty_member(p_query text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_user auth.users%rowtype;
  v_clean text := gift_code_clean(p_query);
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  select * into v_user from auth.users u
    where lower(u.email) = lower(trim(p_query))
       or (length(v_clean) = 12 and member_code(u.id) = v_clean)
    limit 1;
  if not found then
    return null;
  end if;
  return loyalty_summary(v_user.id) || jsonb_build_object(
    'user_id', v_user.id,
    'email', v_user.email,
    'first_name', v_user.raw_user_meta_data ->> 'first_name',
    'last_name', v_user.raw_user_meta_data ->> 'last_name'
  );
end;
$$;

create function admin_adjust_points(p_user uuid, p_points int, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_points is null or p_points = 0 or coalesce(trim(p_note), '') = '' then
    raise exception 'AJUSTEMENT_INVALIDE';
  end if;
  insert into loyalty_adjustments (user_id, points, note) values (p_user, p_points, trim(p_note));
end;
$$;

-- Annuler rend les points ; un avoir déjà émis se gère depuis les cartes cadeaux
create function admin_set_redemption_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_status not in ('utilisee', 'annulee') then
    raise exception 'STATUT_INVALIDE';
  end if;
  update reward_redemptions r
    set status = p_status, used_at = case when p_status = 'utilisee' then now() end
    where r.id = p_id and r.status = 'en_attente';
  if not found then
    raise exception 'RECOMPENSE_DEJA_TRAITEE';
  end if;
end;
$$;

-- Le solde calculé par 005 est remplacé par my_loyalty()
drop function my_loyalty_points();

-- --- Droits. Supabase ouvre les nouvelles fonctions à tous : on referme explicitement.
do $$
declare
  f text;
begin
  foreach f in array array[
    'gift_code_clean(text)',
    'new_gift_card(int, text, uuid, text, text, text, uuid, text)',
    'member_code(uuid)',
    'loyalty_balance(uuid)',
    'loyalty_summary(uuid)',
    'award_order_points()',
    'gift_card_lookup(text)',
    'my_gift_cards()',
    'gift_card_for_checkout(uuid, text)',
    'issue_gift_card(uuid)',
    'gift_card_hold(text, uuid, int)',
    'gift_card_release(uuid)',
    'my_loyalty()',
    'redeem_reward(uuid)',
    'admin_issue_gift_card(int, text)',
    'admin_adjust_gift_card(uuid, int, text)',
    'admin_set_gift_card_status(uuid, text)',
    'admin_loyalty_member(text)',
    'admin_adjust_points(uuid, int, text)',
    'admin_set_redemption_status(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;

grant execute on function gift_card_lookup(text) to anon, authenticated, service_role;
grant execute on function gift_card_for_checkout(uuid, text) to anon, authenticated;
grant execute on function my_gift_cards() to authenticated;
grant execute on function my_loyalty() to authenticated;
grant execute on function redeem_reward(uuid) to authenticated;
grant execute on function issue_gift_card(uuid) to service_role;
grant execute on function gift_card_hold(text, uuid, int) to service_role;
grant execute on function gift_card_release(uuid) to service_role;
grant execute on function admin_issue_gift_card(int, text) to authenticated;
grant execute on function admin_adjust_gift_card(uuid, int, text) to authenticated;
grant execute on function admin_set_gift_card_status(uuid, text) to authenticated;
grant execute on function admin_loyalty_member(text) to authenticated;
grant execute on function admin_adjust_points(uuid, int, text) to authenticated;
grant execute on function admin_set_redemption_status(uuid, text) to authenticated;


-- =====================================================================
-- 007_protection_abus.sql
-- =====================================================================
-- Limite les abus sur les fonctions ouvertes au public.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 006_cartes_cadeaux_et_points.sql.

create table rate_limits (
  key text primary key,
  hits int not null,
  window_start timestamptz not null
);
-- Aucun accès direct : seules les fonctions ci-dessous y écrivent
alter table rate_limits enable row level security;

-- Renvoie faux quand la limite est dépassée. L'adresse IP n'est conservée que sous forme d'empreinte.
create function rate_limit_hit(p_key text, p_max int, p_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_hits int;
  v_since timestamptz := now() - make_interval(secs => p_seconds);
begin
  insert into rate_limits as r (key, hits, window_start)
    values (md5(p_key), 1, now())
    on conflict (key) do update set
      hits = case when r.window_start < v_since then 1 else r.hits + 1 end,
      window_start = case when r.window_start < v_since then now() else r.window_start end
    returning hits into v_hits;
  if random() < 0.01 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_max;
end;
$$;

-- Adresse du client telle que transmise par Supabase ; sans adresse, aucune limite par IP
create function client_ip() returns text
language plpgsql stable set search_path = public as $$
declare
  v_headers json;
begin
  v_headers := nullif(current_setting('request.headers', true), '')::json;
  return coalesce(
    v_headers ->> 'cf-connecting-ip',
    nullif(trim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), '')
  );
end;
$$;

create function ip_within_limit(p_action text, p_max int, p_seconds int) returns boolean
language plpgsql set search_path = public as $$
declare
  v_ip text := client_ip();
begin
  return v_ip is null or rate_limit_hit(p_action || ':' || v_ip, p_max, p_seconds);
end;
$$;

-- Réservation : même contrôle des places, plus une limite par appareil et pas de doublon par e-mail
create or replace function book_slot(
  p_slot_id uuid, p_name text, p_email text, p_phone text, p_participants int
) returns table (code text, starts_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_slot slots%rowtype;
  v_max int;
  v_taken int;
  v_code text;
begin
  if not ip_within_limit('reservation', 10, 3600) then
    raise exception 'TROP_DE_DEMANDES';
  end if;
  if coalesce(trim(p_name), '') = '' or length(p_name) > 200 then
    raise exception 'NOM_INVALIDE';
  end if;
  if p_email is null or length(p_email) > 320 or trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  if p_participants is null or p_participants < 1 then
    raise exception 'PARTICIPANTS_INVALIDES';
  end if;

  select * into v_slot from slots s where s.id = p_slot_id for update;
  if not found or v_slot.closed or v_slot.starts_at <= now() then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  select e.max_participants into v_max from experiences e
    where e.id = v_slot.experience_id and e.published;
  if not found then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  if p_participants > v_max then
    raise exception 'TROP_DE_PARTICIPANTS';
  end if;
  if exists (
    select 1 from bookings b
    where b.slot_id = p_slot_id and b.email = lower(trim(p_email)) and b.status <> 'annulee'
  ) then
    raise exception 'DEJA_RESERVE';
  end if;
  select coalesce(sum(b.participants), 0) into v_taken from bookings b
    where b.slot_id = p_slot_id and b.status <> 'annulee';
  if v_taken + p_participants > v_slot.capacity then
    raise exception 'COMPLET';
  end if;

  v_code := 'VA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into bookings (code, slot_id, user_id, name, email, phone, participants)
    values (v_code, p_slot_id, auth.uid(), trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_participants);
  return query select v_code, v_slot.starts_at;
end;
$$;

create or replace function add_launch_alert(p_launch_id uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not ip_within_limit('alerte', 30, 3600) then
    raise exception 'TROP_DE_DEMANDES';
  end if;
  if p_email is null or length(p_email) > 320 or trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  if not exists (select 1 from launches l where l.id = p_launch_id and l.published) then
    raise exception 'SORTIE_INDISPONIBLE';
  end if;
  insert into launch_alerts (launch_id, email)
    values (p_launch_id, lower(trim(p_email)))
    on conflict (launch_id, email) do nothing;
end;
$$;

-- La suppression de compte passe désormais par le compte connecté : plus de demande par simple e-mail
drop function request_account_deletion(text);

revoke all on function rate_limit_hit(text, int, int) from public, anon, authenticated;
revoke all on function client_ip() from public, anon, authenticated;
revoke all on function ip_within_limit(text, int, int) from public, anon, authenticated;
grant execute on function rate_limit_hit(text, int, int) to service_role;


-- =====================================================================
-- 008_favoris.sql
-- =====================================================================
-- Favoris rattachés au compte du client.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 007_protection_abus.sql.

create table favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  handle text not null check (length(handle) between 1 and 255),
  created_at timestamptz not null default now(),
  primary key (user_id, handle)
);

-- Chaque client ne voit et ne modifie que ses propres favoris
alter table favorites enable row level security;
create policy "client lit ses favoris" on favorites
  for select to authenticated using (user_id = auth.uid());
create policy "client ajoute ses favoris" on favorites
  for insert to authenticated with check (user_id = auth.uid());
create policy "client retire ses favoris" on favorites
  for delete to authenticated using (user_id = auth.uid());

revoke all on favorites from anon;
grant select, insert, delete on favorites to authenticated;


-- =====================================================================
-- 009_gestion_complete.sql
-- =====================================================================
-- Fonctions optionnelles, accueil et fiches produit modifiables, panier et alertes liés au compte,
-- clients et équipe dans l'admin.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 008_favoris.sql.

-- Contenus de l'accueil et fonctions activables. Tout reste activé par défaut : rien ne change tant que Vanora ne décide pas.
alter table settings
  add column hero_image text,
  add column home_collection text,
  add column home_collection_title text,
  add column onboarding_title text,
  add column onboarding_subtitle text,
  add column vip_image text,
  add column feature_advisor boolean not null default true,
  add column feature_journal boolean not null default true,
  add column feature_experiences boolean not null default true,
  add column feature_launches boolean not null default true,
  add column feature_vip boolean not null default true,
  add column feature_delivery boolean not null default true,
  add column feature_pickup boolean not null default true,
  add column feature_discount_codes boolean not null default true,
  add column feature_refunds boolean not null default true,
  add constraint settings_one_fulfillment check (feature_delivery or feature_pickup);

-- Prix, stock et photos viennent de Shopify ; le reste d'une fiche se complète ou se corrige ici
create table product_overrides (
  handle text primary key,
  hidden boolean not null default false,
  description text,
  family text,
  gender text,
  perfumer text,
  seasons text,
  notes_top text,
  notes_heart text,
  notes_base text,
  sillage int check (sillage between 1 and 5),
  longevity int check (longevity between 1 and 24),
  updated_at timestamptz not null default now()
);

create table maison_overrides (
  handle text primary key,
  hidden boolean not null default false,
  image text,
  logo text,
  updated_at timestamptz not null default now()
);

alter table product_overrides enable row level security;
alter table maison_overrides enable row level security;
create policy "lecture publique" on product_overrides for select using (true);
create policy "lecture publique" on maison_overrides for select using (true);
create policy "admin écrit" on product_overrides for all using (is_admin()) with check (is_admin());
create policy "admin écrit" on maison_overrides for all using (is_admin()) with check (is_admin());

-- Panier retrouvé sur tous les appareils du client
create table carts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  entries jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table carts enable row level security;
create policy "client lit son panier" on carts
  for select to authenticated using (user_id = auth.uid());
create policy "client crée son panier" on carts
  for insert to authenticated with check (user_id = auth.uid());
create policy "client modifie son panier" on carts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on carts from anon;
grant select, insert, update on carts to authenticated;

-- Alertes de sorties liées au compte
alter table launch_alerts add column user_id uuid references auth.users (id) on delete cascade;
create index on launch_alerts (user_id);

create or replace function add_launch_alert(p_launch_id uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not ip_within_limit('alerte', 30, 3600) then
    raise exception 'TROP_DE_DEMANDES';
  end if;
  if p_email is null or length(p_email) > 320 or trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  if not exists (select 1 from launches l where l.id = p_launch_id and l.published) then
    raise exception 'SORTIE_INDISPONIBLE';
  end if;
  insert into launch_alerts as a (launch_id, email, user_id)
    values (p_launch_id, lower(trim(p_email)), auth.uid())
    on conflict (launch_id, email) do update set user_id = coalesce(a.user_id, excluded.user_id);
end;
$$;

create function my_launch_alerts() returns setof uuid
language sql stable security definer set search_path = public as $$
  select a.launch_id from launch_alerts a where a.user_id = auth.uid()
$$;

create function remove_launch_alert(p_launch_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from launch_alerts a where a.launch_id = p_launch_id and a.user_id = auth.uid()
$$;

-- --- Administration : clients
create function admin_customers(p_search text)
returns table (
  user_id uuid, email text, first_name text, last_name text, phone text,
  created_at timestamptz, orders int, spent_cents int, points int, member_code text, is_admin boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  return query
    select u.id, u.email::text,
           u.raw_user_meta_data ->> 'first_name', u.raw_user_meta_data ->> 'last_name', u.raw_user_meta_data ->> 'phone',
           u.created_at,
           coalesce(o.n, 0)::int, coalesce(o.total, 0)::int,
           greatest(loyalty_balance(u.id), 0), member_code(u.id),
           exists (select 1 from admins a where a.user_id = u.id)
    from auth.users u
    left join lateral (
      select count(*) n, sum(c.amount_cents) total from checkouts c
      where c.user_id = u.id and c.order_code is not null and c.order_status is distinct from 'annulee'
    ) o on true
    where coalesce(trim(p_search), '') = ''
       or u.email ilike '%' || trim(p_search) || '%'
       or coalesce(u.raw_user_meta_data ->> 'first_name', '') ilike '%' || trim(p_search) || '%'
       or coalesce(u.raw_user_meta_data ->> 'last_name', '') ilike '%' || trim(p_search) || '%'
    order by u.created_at desc
    limit 200;
end;
$$;

-- --- Administration : équipe
create function admin_team()
returns table (user_id uuid, email text, created_at timestamptz, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  return query
    select a.user_id, u.email::text, a.created_at, a.user_id = auth.uid()
    from admins a join auth.users u on u.id = a.user_id
    order by a.created_at;
end;
$$;

create function admin_add_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'COMPTE_INTROUVABLE';
  end if;
  insert into admins (user_id) values (v_user) on conflict do nothing;
end;
$$;

create function admin_remove_admin(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  -- Personne ne se retire soi-même : la boutique garde toujours au moins un administrateur
  if p_user = auth.uid() then
    raise exception 'RETRAIT_DE_SOI';
  end if;
  delete from admins a where a.user_id = p_user;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'my_launch_alerts()',
    'remove_launch_alert(uuid)',
    'admin_customers(text)',
    'admin_team()',
    'admin_add_admin(text)',
    'admin_remove_admin(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;


-- =====================================================================
-- 010_notifications.sql
-- =====================================================================
-- Centre de notifications : un fil pour chaque client, un fil partagé pour l'équipe Vanora.
-- Les notifications naissent ici, au moment de l'événement : aucune action ne peut les oublier.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 009_gestion_complete.sql.

create table notifications (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('client', 'admin')),
  user_id uuid references auth.users (id) on delete cascade,
  category text not null check (category in (
    'commande', 'remboursement', 'reservation', 'fidelite', 'carte_cadeau', 'sortie', 'message'
  )),
  title text not null,
  body text,
  target text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check ((audience = 'client') = (user_id is not null))
);
create index on notifications (user_id, created_at desc);
create index on notifications (audience, created_at desc);

alter table notifications enable row level security;
create policy "client lit les siennes" on notifications
  for select to authenticated using (audience = 'client' and user_id = auth.uid());
create policy "équipe lit le fil admin" on notifications
  for select to authenticated using (audience = 'admin' and is_admin());
revoke all on notifications from anon;
grant select on notifications to authenticated;

-- Les nouvelles notifications arrivent sans recharger l'app
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table notifications;
  end if;
end;
$$;

-- --- Outils internes
create function notify_client(p_user uuid, p_category text, p_title text, p_body text, p_target text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (audience, user_id, category, title, body, target)
  select 'client', p_user, p_category, p_title, p_body, p_target
  where p_user is not null
$$;

create function notify_team(p_category text, p_title text, p_body text, p_target text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (audience, category, title, body, target)
  values ('admin', p_category, p_title, p_body, p_target)
$$;

create function euros_label(p_cents int) returns text
language sql immutable set search_path = public as $$
  select replace(to_char(p_cents / 100.0, 'FM999999990.00'), '.', ',') || ' €'
$$;

-- --- Commandes
create function notify_checkout() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_pickup boolean := coalesce((new.payload -> 'shipping' ->> 'pickup')::boolean, false);
  v_client text := trim(concat(new.payload -> 'address' ->> 'firstName', ' ', new.payload -> 'address' ->> 'lastName'));
  v_target text := 'order:' || new.id;
  v_title text;
  v_body text;
begin
  if new.order_code is not null and old.order_code is null then
    perform notify_client(new.user_id, 'commande', 'Commande confirmée',
      'Votre commande ' || new.order_code || ' est bien enregistrée.', v_target);
    perform notify_team('commande', 'Nouvelle commande ' || new.order_code,
      v_client || ' · ' || euros_label(new.amount_cents) || case when v_pickup then ' · Retrait en boutique' else '' end,
      'admin:Commandes');
    if new.loyalty_points > 0 then
      perform notify_client(new.user_id, 'fidelite', '+' || new.loyalty_points || ' points',
        'Gagnés avec la commande ' || new.order_code || '.', 'screen:loyalty');
    end if;
  elsif new.order_status is distinct from old.order_status and new.order_code is not null then
    v_title := case new.order_status
      when 'preparation' then 'Commande en préparation'
      when 'expediee' then case when v_pickup then 'Commande prête à retirer' else 'Commande expédiée' end
      when 'livree' then case when v_pickup then 'Commande retirée' else 'Commande livrée' end
      when 'annulee' then 'Commande annulée'
    end;
    v_body := 'Votre commande ' || new.order_code || case new.order_status
      when 'preparation' then ' est en cours de préparation.'
      when 'expediee' then case when v_pickup then ' vous attend en boutique.' else ' a été expédiée.' end
      when 'livree' then case when v_pickup then ' a été retirée en boutique.' else ' a été livrée.' end
      when 'annulee' then ' a été annulée.'
    end;
    if v_title is not null then
      perform notify_client(new.user_id, 'commande', v_title, v_body, v_target);
    end if;
  end if;
  if new.refund_requested_at is not null and old.refund_requested_at is null then
    perform notify_client(new.user_id, 'remboursement', 'Demande de remboursement transmise',
      'VANORA a bien reçu votre demande pour la commande ' || new.order_code || '.', v_target);
    perform notify_team('remboursement', 'Remboursement demandé · ' || new.order_code,
      v_client || ' · ' || euros_label(new.amount_cents), 'admin:Commandes');
  end if;
  if new.status = 'erreur' and old.status is distinct from 'erreur' and new.order_code is not null then
    perform notify_team('commande', 'Problème sur la commande ' || new.order_code,
      'Payée, mais non enregistrée dans Shopify. Stripe va réessayer.', 'admin:Commandes');
  end if;
  return new;
end;
$$;

create trigger checkouts_notify after update on checkouts
  for each row execute function notify_checkout();

-- --- Cartes cadeaux : le code reste dans « Mes cartes », jamais dans le texte d'une notification
create function notify_gift_card() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.origin = 'achat' then
    perform notify_client(new.user_id, 'carte_cadeau', 'Votre carte cadeau est prête',
      'Carte de ' || euros_label(new.initial_cents) || ' disponible dans vos cartes cadeaux.', 'screen:gift');
    perform notify_team('carte_cadeau', 'Carte cadeau vendue · ' || euros_label(new.initial_cents),
      coalesce(new.buyer_email, ''), 'admin:Cartes cadeaux');
  elsif new.origin = 'recompense' then
    perform notify_client(new.user_id, 'carte_cadeau', 'Votre avoir est disponible',
      'Avoir de ' || euros_label(new.initial_cents) || ', à utiliser au paiement.', 'screen:gift');
  end if;
  return new;
end;
$$;

create trigger gift_cards_notify after insert on gift_cards
  for each row execute function notify_gift_card();

-- --- Réservations
create function notify_booking() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_when text;
begin
  select e.title, to_char(s.starts_at at time zone 'Europe/Paris', 'DD/MM/YYYY à HH24"h"MI')
    into v_title, v_when
    from slots s join experiences e on e.id = s.experience_id
    where s.id = new.slot_id;
  if tg_op = 'INSERT' then
    perform notify_client(new.user_id, 'reservation', 'Réservation confirmée',
      v_title || ', le ' || v_when || '.', 'screen:bookings');
    perform notify_team('reservation', 'Nouvelle réservation · ' || v_title,
      new.name || ' · ' || new.participants || ' pers. · le ' || v_when, 'admin:Réservations');
  elsif new.status is distinct from old.status and new.status = 'annulee' then
    perform notify_client(new.user_id, 'reservation', 'Réservation annulée',
      v_title || ', le ' || v_when || '.', 'screen:bookings');
  end if;
  return new;
end;
$$;

create trigger bookings_notify after insert or update on bookings
  for each row execute function notify_booking();

-- --- Fidélité
create function notify_points() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_client(new.user_id, 'fidelite',
    case when new.points > 0 then '+' || new.points else '−' || abs(new.points) end || ' points',
    new.note, 'screen:loyalty');
  return new;
end;
$$;

create trigger loyalty_adjustments_notify after insert on loyalty_adjustments
  for each row execute function notify_points();

create function notify_redemption() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform notify_client(new.user_id, 'fidelite', 'Récompense obtenue',
      new.title || ' · ' || new.points || ' points utilisés.', 'screen:loyalty');
    if new.status = 'en_attente' then
      perform notify_team('fidelite', 'Récompense à remettre', new.title || ' · code ' || new.code, 'admin:Fidélité clients');
    end if;
  elsif new.status is distinct from old.status then
    perform notify_client(new.user_id, 'fidelite',
      case new.status when 'utilisee' then 'Récompense remise' else 'Récompense annulée, points rendus' end,
      new.title, 'screen:loyalty');
  end if;
  return new;
end;
$$;

create trigger reward_redemptions_notify after insert or update on reward_redemptions
  for each row execute function notify_redemption();

-- --- Lecture et suppression
create function read_notifications(p_audience text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or (p_audience = 'admin' and not is_admin()) then
    raise exception 'ACCES_REFUSE';
  end if;
  update notifications n set read_at = now()
    where n.read_at is null
      and n.audience = p_audience
      and (p_audience = 'admin' or n.user_id = auth.uid())
      and (p_ids is null or n.id = any (p_ids));
end;
$$;

create function delete_notification(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'ACCES_REFUSE';
  end if;
  delete from notifications n
    where n.id = p_id
      and ((n.audience = 'client' and n.user_id = auth.uid()) or (n.audience = 'admin' and is_admin()));
end;
$$;

-- --- Envois par Vanora
create function admin_send_message(p_user uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if coalesce(trim(p_title), '') = '' then
    raise exception 'MESSAGE_INVALIDE';
  end if;
  perform notify_client(p_user, 'message', trim(p_title), nullif(trim(p_body), ''), null);
end;
$$;

-- Chaque client ayant demandé l'alerte reçoit une seule notification, puis sa demande est close
create function admin_notify_launch(p_launch_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_launch launches%rowtype;
  v_count int := 0;
  v_alert launch_alerts%rowtype;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  select * into v_launch from launches l where l.id = p_launch_id;
  if not found then
    raise exception 'SORTIE_INDISPONIBLE';
  end if;
  for v_alert in
    delete from launch_alerts a where a.launch_id = p_launch_id and a.user_id is not null returning *
  loop
    perform notify_client(v_alert.user_id, 'sortie',
      coalesce(v_launch.brand || ' · ', '') || v_launch.title || ' est arrivé',
      'Vous aviez demandé à être prévenu de cette sortie.', 'screen:shop');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'notify_client(uuid, text, text, text, text)',
    'notify_team(text, text, text, text)',
    'euros_label(int)',
    'notify_checkout()',
    'notify_gift_card()',
    'notify_booking()',
    'notify_points()',
    'notify_redemption()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'read_notifications(text, uuid[])',
    'delete_notification(uuid)',
    'admin_send_message(uuid, text, text)',
    'admin_notify_launch(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;


-- =====================================================================
-- 011_promotions_et_faveurs.sql
-- =====================================================================
-- Promotions réglées par Vanora, demandes de faveur des clients, contrôle complet des visuels et textes.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 010_notifications.sql.

alter table notifications drop constraint notifications_category_check;
alter table notifications add constraint notifications_category_check check (category in (
  'commande', 'remboursement', 'reservation', 'fidelite', 'carte_cadeau', 'sortie', 'message', 'promotion', 'faveur'
));

-- --- Promotions : le pourcentage suffit, le serveur de paiement l'applique à toutes les contenances
create table product_promotions (
  handle text primary key,
  title text not null,
  percent numeric(8, 5) not null check (percent > 0 and percent < 100),
  active boolean not null default true,
  ends_at timestamptz,
  notified_count int not null default 0,
  notified_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table product_promotions enable row level security;
create policy "lecture publique" on product_promotions for select using (true);
create policy "admin écrit" on product_promotions for all using (is_admin()) with check (is_admin());

-- Dès qu'une promotion démarre ou s'améliore, chaque client qui a ce parfum en favori est prévenu
create function notify_promotion() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  if new.active and (new.ends_at is null or new.ends_at > now())
     and (
       -- Enregistrer une promotion existante passe aussi par ce cas : elle n'est pas nouvelle pour autant
       (tg_op = 'INSERT' and not exists (select 1 from product_promotions p where p.handle = new.handle))
       or (tg_op = 'UPDATE' and (not old.active or new.percent > old.percent))
     ) then
    insert into notifications (audience, user_id, category, title, body, target)
      select 'client', f.user_id, 'promotion',
             new.title || ' est à −' || round(new.percent) || ' %',
             'Le parfum que vous avez aimé est en promotion.',
             'product:' || new.handle
      from favorites f where f.handle = new.handle;
    get diagnostics v_count = row_count;
    new.notified_count := v_count;
    new.notified_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger product_promotions_notify before insert or update on product_promotions
  for each row execute function notify_promotion();

-- --- Demandes de faveur
create table favor_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  client_name text,
  client_email text,
  message text not null,
  products jsonb not null,
  status text not null default 'nouvelle' check (status in ('nouvelle', 'traitee')),
  reply text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index on favor_requests (created_at desc);
alter table favor_requests enable row level security;
create policy "admin lit" on favor_requests for select using (is_admin());

create function request_favor(p_message text, p_products jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user auth.users%rowtype;
  v_products jsonb;
  v_titles text;
  v_count int;
  v_name text;
begin
  select * into v_user from auth.users u where u.id = auth.uid();
  if not found then
    raise exception 'CONNEXION_REQUISE';
  end if;
  if coalesce(trim(p_message), '') = '' or length(p_message) > 1000 then
    raise exception 'MESSAGE_INVALIDE';
  end if;
  if (select count(*) from favor_requests r
      where r.user_id = v_user.id and r.created_at > now() - interval '1 day') >= 3 then
    raise exception 'TROP_DE_DEMANDES';
  end if;
  -- Seuls les parfums réellement en favori sont transmis
  select jsonb_agg(jsonb_build_object('handle', f.handle, 'title', left(p.value ->> 'title', 200))),
         string_agg(left(p.value ->> 'title', 200), ', '),
         count(*)
    into v_products, v_titles, v_count
    from jsonb_array_elements(p_products) p
    join favorites f on f.user_id = v_user.id and f.handle = p.value ->> 'handle';
  if coalesce(v_count, 0) = 0 then
    raise exception 'PAS_DE_FAVORIS';
  end if;
  v_name := nullif(trim(concat(v_user.raw_user_meta_data ->> 'first_name', ' ', v_user.raw_user_meta_data ->> 'last_name')), '');
  insert into favor_requests (user_id, client_name, client_email, message, products)
    values (v_user.id, v_name, v_user.email, trim(p_message), v_products);
  perform notify_client(v_user.id, 'faveur', 'Demande de faveur transmise',
    'VANORA a bien reçu votre demande pour ' || v_count || ' parfum' || case when v_count > 1 then 's' else '' end || '.', null);
  perform notify_team('faveur', 'Demande de faveur · ' || coalesce(v_name, v_user.email), v_titles, 'admin:Demandes de faveur');
end;
$$;

create function admin_answer_favor(p_id uuid, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if coalesce(trim(p_reply), '') = '' then
    raise exception 'MESSAGE_INVALIDE';
  end if;
  update favor_requests r
    set reply = trim(p_reply), status = 'traitee', replied_at = now()
    where r.id = p_id
    returning r.user_id into v_user;
  perform notify_client(v_user, 'faveur', 'VANORA a répondu à votre demande', trim(p_reply), null);
end;
$$;

-- --- Visuels et films : remplacer, masquer ou ajouter sans publier de mise à jour
create table visual_overrides (
  key text primary key check (key ~ '^(film|editorial):.+'),
  image text,
  video text,
  hidden boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table visual_overrides enable row level security;
create policy "lecture publique" on visual_overrides for select using (true);
create policy "admin écrit" on visual_overrides for all using (is_admin()) with check (is_admin());

alter table product_overrides add column featured_position int;
alter table maison_overrides add column position int;

-- Textes de l'accueil : laissés vides, ceux d'origine restent affichés
alter table settings
  add column home_explore_label text,
  add column home_advisor_label text,
  add column home_new_eyebrow text,
  add column home_promo_title text,
  add column home_maisons_title text,
  add column home_maisons_eyebrow text,
  add column home_maisons_subtitle text,
  add column home_gift_title text,
  add column home_advisor_title text,
  add column home_advisor_text text,
  add column home_launch_title text,
  add column home_experience_eyebrow text,
  add column home_experience_title text,
  add column home_journal_title text,
  add column vip_title text,
  add column onboarding_video text,
  add column feature_favors boolean not null default true,
  add column feature_promotions_home boolean not null default true;

do $$
declare
  f text;
begin
  execute 'revoke all on function notify_promotion() from public, anon, authenticated';
  foreach f in array array['request_favor(text, jsonb)', 'admin_answer_favor(uuid, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;


-- =====================================================================
-- 012_coffret_et_accueil.sql
-- =====================================================================
-- Coffret découverte à composer, film des expériences, carte cadeau visible sur l'accueil.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 011_promotions_et_faveurs.sql.

-- Valeurs de départ reprises de la maquette d'origine (coffret 5 × 1,5 ml à 25 €, cartes dès 50 €).
-- Vanora les change dans Administration → Coffret découverte et → Vente de cartes.
alter table settings
  add column coffret_enabled boolean not null default true,
  add column coffret_title text not null default 'Discovery Set',
  add column coffret_price numeric(10, 2) default 25 check (coffret_price > 0),
  add column coffret_count int not null default 5 check (coffret_count between 1 and 12),
  add column coffret_sample_label text default '1,5 ml',
  add column coffret_collection text,
  add column coffret_description text,
  add column coffret_image text,
  add column coffret_shipping_price numeric(10, 2) check (coffret_shipping_price >= 0);

update settings
  set gift_cards_enabled = true,
      gift_card_amounts = coalesce(nullif(trim(gift_card_amounts), ''), '50, 100, 150, 200')
  where id = 1 and coalesce(trim(gift_card_amounts), '') = '';

alter table experiences add column video text;


-- =====================================================================
-- 013_codes_cartes_cadeaux.sql
-- =====================================================================
-- Codes de carte cadeau impossibles à deviner : 4 groupes de 4 caractères, lettres et chiffres tirés au hasard.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 012_coffret_et_accueil.sql.

-- 32 caractères sans ceux qui se confondent (0 et O, 1 et I) : chaque caractère vaut 5 bits de hasard,
-- soit 80 bits par code. Le hasard vient du générateur cryptographique de PostgreSQL.
create function gift_card_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  v_code text := '';
  v_index int := 0;
begin
  while length(v_code) < 16 loop
    -- Les octets 6 et 8 d'un UUID portent sa version : ils ne sont pas aléatoires et sont sautés
    if v_index % 16 not in (6, 8) then
      v_code := v_code || substr(v_alphabet, get_byte(v_bytes, v_index) % 32 + 1, 1);
    end if;
    v_index := v_index + 1;
  end loop;
  return v_code;
end;
$$;

create or replace function new_gift_card(
  p_cents int, p_origin text, p_user uuid, p_buyer text, p_recipient text,
  p_message text, p_checkout uuid, p_note text
) returns gift_cards
language plpgsql security definer set search_path = public as $$
declare
  v_months int;
  v_card gift_cards;
  v_try int := 0;
begin
  select s.gift_card_validity_months into v_months from settings s where s.id = 1;
  loop
    begin
      insert into gift_cards (
        code, initial_cents, balance_cents, origin, user_id, buyer_email,
        recipient_name, message, checkout_id, note, expires_at
      ) values (
        gift_card_code(), p_cents, p_cents, p_origin, p_user, p_buyer, p_recipient, p_message, p_checkout, p_note,
        case when v_months is null then null else now() + make_interval(months => v_months) end
      ) returning * into v_card;
      exit;
    exception when unique_violation then
      -- Deux codes identiques sont pratiquement impossibles ; si cela arrive, on en tire un autre
      v_try := v_try + 1;
      if v_try >= 5 then
        raise;
      end if;
    end;
  end loop;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, checkout_id, note)
    values (v_card.id, p_cents, 'emission', p_checkout, p_note);
  return v_card;
end;
$$;

revoke all on function gift_card_code() from public, anon, authenticated;
revoke all on function new_gift_card(int, text, uuid, text, text, text, uuid, text) from public, anon, authenticated;


-- =====================================================================
-- 014_cercle_vip.sql
-- =====================================================================
-- Cercle VIP : statut accordé par Vanora ou gagné par les achats, événements privés avec places et billets,
-- expériences et promotions réservées.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 013_codes_cartes_cadeaux.sql.

alter table notifications drop constraint notifications_category_check;
alter table notifications add constraint notifications_category_check check (category in (
  'commande', 'remboursement', 'reservation', 'fidelite', 'carte_cadeau', 'sortie', 'message', 'promotion', 'faveur', 'vip'
));

-- Vide : seule Vanora fait entrer quelqu'un dans le Cercle
alter table settings add column vip_threshold_euros numeric(10, 2) check (vip_threshold_euros > 0);

-- Décision de Vanora pour un client : elle l'emporte toujours sur le seuil d'achats
create table vip_overrides (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null check (status in ('vip', 'non_vip')),
  updated_at timestamptz not null default now()
);
alter table vip_overrides enable row level security;
create policy "admin lit" on vip_overrides for select using (is_admin());

create function vip_spent(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(c.amount_cents), 0)::int
  from checkouts c
  where c.user_id = p_user and c.order_code is not null and c.order_status is distinct from 'annulee'
$$;

create function is_vip(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_user is null then false
    when exists (select 1 from vip_overrides o where o.user_id = p_user)
      then (select o.status = 'vip' from vip_overrides o where o.user_id = p_user)
    else coalesce((
      select s.vip_threshold_euros is not null and vip_spent(p_user) >= round(s.vip_threshold_euros * 100)
      from settings s where s.id = 1
    ), false)
  end
$$;

create function my_vip() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'vip', is_vip(auth.uid()),
    'source', case
      when exists (select 1 from vip_overrides o where o.user_id = auth.uid()) then 'manuel'
      when is_vip(auth.uid()) then 'automatique'
    end,
    'spent_cents', vip_spent(auth.uid()),
    'threshold_cents', (select round(s.vip_threshold_euros * 100)::int from settings s where s.id = 1)
  )
  where auth.uid() is not null
$$;

-- Le seuil franchi par une commande fait entrer le client dans le Cercle, une seule fois
create function welcome_vip_by_spend() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_threshold int;
  v_after int;
begin
  if new.order_code is null or old.order_code is not null or new.user_id is null then
    return new;
  end if;
  if exists (select 1 from vip_overrides o where o.user_id = new.user_id) then
    return new;
  end if;
  select round(s.vip_threshold_euros * 100)::int into v_threshold from settings s where s.id = 1;
  if v_threshold is null then
    return new;
  end if;
  v_after := vip_spent(new.user_id);
  if v_after >= v_threshold and v_after - new.amount_cents < v_threshold then
    perform notify_client(new.user_id, 'vip', 'Bienvenue dans le Cercle VANORA',
      'Vos achats vous ouvrent les rendez-vous privés et les attentions du Cercle.', 'screen:vip');
  end if;
  return new;
end;
$$;

create trigger checkouts_vip after update on checkouts
  for each row execute function welcome_vip_by_spend();

create function admin_set_vip(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_was boolean;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_status is not null and p_status not in ('vip', 'non_vip') then
    raise exception 'STATUT_INVALIDE';
  end if;
  v_was := is_vip(p_user);
  if p_status is null then
    delete from vip_overrides o where o.user_id = p_user;
  else
    insert into vip_overrides (user_id, status) values (p_user, p_status)
      on conflict (user_id) do update set status = excluded.status, updated_at = now();
  end if;
  if not v_was and is_vip(p_user) then
    perform notify_client(p_user, 'vip', 'Bienvenue dans le Cercle VANORA',
      'VANORA vous ouvre ses rendez-vous privés et les attentions du Cercle.', 'screen:vip');
  end if;
end;
$$;

-- Le type de retour change : la liste des clients montre maintenant leur statut VIP
drop function admin_customers(text);
create function admin_customers(p_search text)
returns table (
  user_id uuid, email text, first_name text, last_name text, phone text,
  created_at timestamptz, orders int, spent_cents int, points int, member_code text, is_admin boolean,
  is_vip boolean, vip_source text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  return query
    select u.id, u.email::text,
           u.raw_user_meta_data ->> 'first_name', u.raw_user_meta_data ->> 'last_name', u.raw_user_meta_data ->> 'phone',
           u.created_at,
           coalesce(o.n, 0)::int, coalesce(o.total, 0)::int,
           greatest(loyalty_balance(u.id), 0), member_code(u.id),
           exists (select 1 from admins a where a.user_id = u.id),
           is_vip(u.id),
           case
             when exists (select 1 from vip_overrides v where v.user_id = u.id) then 'manuel'
             when is_vip(u.id) then 'automatique'
           end
    from auth.users u
    left join lateral (
      select count(*) n, sum(c.amount_cents) total from checkouts c
      where c.user_id = u.id and c.order_code is not null and c.order_status is distinct from 'annulee'
    ) o on true
    where coalesce(trim(p_search), '') = ''
       or u.email ilike '%' || trim(p_search) || '%'
       or coalesce(u.raw_user_meta_data ->> 'first_name', '') ilike '%' || trim(p_search) || '%'
       or coalesce(u.raw_user_meta_data ->> 'last_name', '') ilike '%' || trim(p_search) || '%'
    order by u.created_at desc
    limit 200;
end;
$$;

-- --- Événements privés : dates, places et billets
alter table vip_events
  add column starts_at timestamptz,
  add column location text,
  add column capacity int check (capacity > 0),
  add column price numeric(10, 2) check (price >= 0),
  -- Acompte payé dans l'app, par place ; vide : le prix entier est payé dans l'app
  add column deposit numeric(10, 2) check (deposit > 0),
  add column video text,
  add column max_per_booking int not null default 2 check (max_per_booking between 1 and 20),
  add column booking_open boolean not null default true;

-- Les rendez-vous ne sont transmis qu'aux membres du Cercle et à l'équipe
-- Toutes les anciennes règles de lecture sont retirées, quel que soit leur nom exact dans la base
do $$
declare
  v_policy record;
begin
  for v_policy in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'vip_events' and cmd = 'SELECT'
  loop
    execute format('drop policy %I on vip_events', v_policy.policyname);
  end loop;
end;
$$;
create policy "membres du Cercle ou admin" on vip_events
  for select using ((published and is_vip(auth.uid())) or is_admin());

-- Les autres clients savent seulement que des rendez-vous existent
create function vip_events_teaser() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from vip_events e
  where e.published and (e.starts_at is null or e.starts_at > now())
$$;

create table event_tickets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  event_id uuid not null references vip_events (id) on delete restrict,
  user_id uuid references auth.users (id) on delete set null,
  name text,
  email text,
  quantity int not null check (quantity > 0),
  -- Payé dans l'app (acompte ou prix entier) et prix total, pour savoir ce qui reste à régler sur place
  amount_cents int not null default 0 check (amount_cents >= 0),
  total_cents int not null default 0 check (total_cents >= 0),
  status text not null check (status in ('en_attente', 'reserve', 'paye', 'annule')),
  checkout_id uuid unique references checkouts (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on event_tickets (event_id);
create index on event_tickets (user_id);
alter table event_tickets enable row level security;
create policy "admin lit" on event_tickets for select using (is_admin());
create policy "admin modifie" on event_tickets for update using (is_admin()) with check (is_admin());

-- Un paiement en cours garde ses places 30 minutes ; au-delà, elles reviennent aux autres
create function event_seats_taken(p_event uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(t.quantity), 0)::int from event_tickets t
  where t.event_id = p_event
    and (t.status in ('reserve', 'paye') or (t.status = 'en_attente' and t.created_at > now() - interval '30 minutes'))
$$;

create function vip_event_availability()
returns table (event_id uuid, remaining int)
language sql stable security definer set search_path = public as $$
  select e.id, case when e.capacity is null then null else greatest(e.capacity - event_seats_taken(e.id), 0) end
  from vip_events e
  where e.published and (is_vip(auth.uid()) or is_admin())
$$;

-- Contrôles communs à la réservation gratuite et au billet payant ; verrouille l'événement
create function vip_event_check(p_event uuid, p_user uuid, p_quantity int) returns vip_events
language plpgsql security definer set search_path = public as $$
declare
  v_event vip_events%rowtype;
begin
  if p_user is null then
    raise exception 'CONNEXION_REQUISE';
  end if;
  if not is_vip(p_user) then
    raise exception 'VIP_REQUIS';
  end if;
  select * into v_event from vip_events e where e.id = p_event for update;
  if not found or not v_event.published or not v_event.booking_open
     or (v_event.starts_at is not null and v_event.starts_at <= now()) then
    raise exception 'EVENEMENT_INDISPONIBLE';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > v_event.max_per_booking then
    raise exception 'TROP_DE_PLACES';
  end if;
  if v_event.capacity is not null and event_seats_taken(p_event) + p_quantity > v_event.capacity then
    raise exception 'COMPLET';
  end if;
  return v_event;
end;
$$;

create function book_vip_event(p_event uuid, p_quantity int) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_event vip_events;
  v_user auth.users%rowtype;
  v_code text := 'VB' || left(gift_card_code(), 8);
begin
  v_event := vip_event_check(p_event, auth.uid(), p_quantity);
  if coalesce(v_event.price, 0) > 0 then
    raise exception 'BILLET_PAYANT';
  end if;
  select * into v_user from auth.users u where u.id = auth.uid();
  insert into event_tickets (code, event_id, user_id, name, email, quantity, status)
    values (
      v_code, p_event, v_user.id,
      nullif(trim(concat(v_user.raw_user_meta_data ->> 'first_name', ' ', v_user.raw_user_meta_data ->> 'last_name')), ''),
      v_user.email, p_quantity, 'reserve'
    );
  return v_code;
end;
$$;

-- Billet payant : appelé par le serveur de paiement avant d'ouvrir la fiche Stripe
create function hold_vip_tickets(p_checkout uuid, p_event uuid, p_user uuid, p_quantity int) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_event vip_events;
  v_user auth.users%rowtype;
  v_amount int;
begin
  v_event := vip_event_check(p_event, p_user, p_quantity);
  if coalesce(v_event.price, 0) = 0 then
    raise exception 'BILLET_GRATUIT';
  end if;
  -- Un acompte supérieur au prix n'a pas de sens : le prix entier s'applique alors
  v_amount := round(least(coalesce(v_event.deposit, v_event.price), v_event.price) * 100)::int * p_quantity;
  select * into v_user from auth.users u where u.id = p_user;
  insert into event_tickets (code, event_id, user_id, name, email, quantity, amount_cents, total_cents, status, checkout_id)
    values (
      'VB' || left(gift_card_code(), 8), p_event, p_user,
      nullif(trim(concat(v_user.raw_user_meta_data ->> 'first_name', ' ', v_user.raw_user_meta_data ->> 'last_name')), ''),
      v_user.email, p_quantity, v_amount, round(v_event.price * 100)::int * p_quantity, 'en_attente', p_checkout
    );
  return v_amount;
end;
$$;

-- Le client a payé : sa place est confirmée, même si le délai de garde vient d'expirer
create function confirm_vip_tickets(p_checkout uuid) returns void
language sql security definer set search_path = public as $$
  update event_tickets t set status = 'paye' where t.checkout_id = p_checkout and t.status <> 'paye'
$$;

create function release_vip_tickets(p_checkout uuid) returns void
language sql security definer set search_path = public as $$
  update event_tickets t set status = 'annule' where t.checkout_id = p_checkout and t.status = 'en_attente'
$$;

create function my_event_tickets()
returns table (
  id uuid, code text, event_id uuid, title text, starts_at timestamptz, location text,
  quantity int, amount_cents int, total_cents int, status text, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select t.id, t.code, t.event_id, e.title, e.starts_at, e.location, t.quantity, t.amount_cents, t.total_cents,
         t.status, t.created_at
  from event_tickets t join vip_events e on e.id = t.event_id
  where t.user_id = auth.uid() and t.status in ('reserve', 'paye')
  order by e.starts_at nulls last
$$;

-- Une place gratuite peut être libérée par le client ; un billet payé se règle avec Vanora
create function cancel_vip_ticket(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update event_tickets t set status = 'annule'
    where t.id = p_id and t.user_id = auth.uid() and t.status = 'reserve'
      and exists (select 1 from vip_events e where e.id = t.event_id and (e.starts_at is null or e.starts_at > now()));
  if not found then
    raise exception 'ANNULATION_IMPOSSIBLE';
  end if;
end;
$$;

create function notify_ticket() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_title text;
begin
  select e.title into v_title from vip_events e where e.id = new.event_id;
  if (tg_op = 'INSERT' and new.status = 'reserve') or (tg_op = 'UPDATE' and new.status = 'paye' and old.status <> 'paye') then
    perform notify_client(new.user_id, 'vip',
      case when new.status = 'paye' then 'Billet confirmé' else 'Place réservée' end,
      v_title || ' · ' || new.quantity || ' place' || case when new.quantity > 1 then 's' else '' end
        || ' · code ' || new.code || '.', 'screen:vip');
    perform notify_team('vip', 'Inscription · ' || v_title,
      coalesce(new.name, new.email, '') || ' · ' || new.quantity || ' place' || case when new.quantity > 1 then 's' else '' end
        || case when new.amount_cents > 0 then ' · ' || euros_label(new.amount_cents)
             || case when new.total_cents > new.amount_cents then ' d’acompte, ' || euros_label(new.total_cents - new.amount_cents) || ' sur place' else '' end
           else '' end,
      'admin:Événements VIP');
  elsif tg_op = 'UPDATE' and new.status = 'annule' and old.status in ('reserve', 'paye') then
    perform notify_team('vip', 'Désistement · ' || v_title,
      coalesce(new.name, new.email, '') || ' · ' || new.quantity || ' place' || case when new.quantity > 1 then 's' else '' end,
      'admin:Événements VIP');
  end if;
  return new;
end;
$$;

create trigger event_tickets_notify after insert or update on event_tickets
  for each row execute function notify_ticket();

-- --- Expériences et promotions réservées au Cercle
alter table experiences add column vip_only boolean not null default false;
alter table product_promotions add column vip_only boolean not null default false;

create or replace function book_slot(
  p_slot_id uuid, p_name text, p_email text, p_phone text, p_participants int
) returns table (code text, starts_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_slot slots%rowtype;
  v_max int;
  v_vip_only boolean;
  v_taken int;
  v_code text;
begin
  if not ip_within_limit('reservation', 10, 3600) then
    raise exception 'TROP_DE_DEMANDES';
  end if;
  if coalesce(trim(p_name), '') = '' or length(p_name) > 200 then
    raise exception 'NOM_INVALIDE';
  end if;
  if p_email is null or length(p_email) > 320 or trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  if p_participants is null or p_participants < 1 then
    raise exception 'PARTICIPANTS_INVALIDES';
  end if;

  select * into v_slot from slots s where s.id = p_slot_id for update;
  if not found or v_slot.closed or v_slot.starts_at <= now() then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  select e.max_participants, e.vip_only into v_max, v_vip_only from experiences e
    where e.id = v_slot.experience_id and e.published;
  if not found then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  if v_vip_only and not is_vip(auth.uid()) then
    raise exception 'VIP_REQUIS';
  end if;
  if p_participants > v_max then
    raise exception 'TROP_DE_PARTICIPANTS';
  end if;
  if exists (
    select 1 from bookings b
    where b.slot_id = p_slot_id and b.email = lower(trim(p_email)) and b.status <> 'annulee'
  ) then
    raise exception 'DEJA_RESERVE';
  end if;
  select coalesce(sum(b.participants), 0) into v_taken from bookings b
    where b.slot_id = p_slot_id and b.status <> 'annulee';
  if v_taken + p_participants > v_slot.capacity then
    raise exception 'COMPLET';
  end if;

  v_code := 'VA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into bookings (code, slot_id, user_id, name, email, phone, participants)
    values (v_code, p_slot_id, auth.uid(), trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_participants);
  return query select v_code, v_slot.starts_at;
end;
$$;

-- Une promotion du Cercle ne prévient que les membres qui ont ce parfum en favori
create or replace function notify_promotion() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  if new.active and (new.ends_at is null or new.ends_at > now())
     and (
       (tg_op = 'INSERT' and not exists (select 1 from product_promotions p where p.handle = new.handle))
       or (tg_op = 'UPDATE' and (not old.active or new.percent > old.percent))
     ) then
    insert into notifications (audience, user_id, category, title, body, target)
      select 'client', f.user_id, 'promotion',
             new.title || ' est à −' || round(new.percent) || ' %',
             case when new.vip_only then 'Une attention réservée au Cercle, sur un parfum que vous aimez.'
                  else 'Le parfum que vous avez aimé est en promotion.' end,
             'product:' || new.handle
      from favorites f
      where f.handle = new.handle and (not new.vip_only or is_vip(f.user_id));
    get diagnostics v_count = row_count;
    new.notified_count := v_count;
    new.notified_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- --- Droits
do $$
declare
  f text;
begin
  foreach f in array array[
    'vip_spent(uuid)', 'event_seats_taken(uuid)', 'vip_event_check(uuid, uuid, int)',
    'welcome_vip_by_spend()', 'notify_ticket()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['hold_vip_tickets(uuid, uuid, uuid, int)', 'confirm_vip_tickets(uuid)', 'release_vip_tickets(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array[
    'my_vip()', 'book_vip_event(uuid, int)', 'my_event_tickets()', 'cancel_vip_ticket(uuid)',
    'vip_event_availability()', 'admin_set_vip(uuid, text)', 'admin_customers(text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'grant execute on function vip_events_teaser() to anon, authenticated';
  -- La règle de lecture des événements l'appelle pour chaque visiteur : elle doit rester exécutable
  execute 'grant execute on function is_vip(uuid) to anon, authenticated, service_role';
end;
$$;


-- =====================================================================
-- 015_reservations_coffrets_alertes.sql
-- =====================================================================
-- Immersions gérées comme un vrai agenda, coffrets à plusieurs formats, alertes de retour en stock.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 014_cercle_vip.sql.

alter table notifications drop constraint notifications_category_check;
alter table notifications add constraint notifications_category_check check (category in (
  'commande', 'remboursement', 'reservation', 'fidelite', 'carte_cadeau', 'sortie', 'message', 'promotion', 'faveur',
  'vip', 'stock'
));

-- =====================================================================
-- Immersions : délais réglés par expérience, statuts complets, prises de rendez-vous par l'équipe
-- =====================================================================
alter table experiences
  add column min_notice_hours int not null default 2 check (min_notice_hours >= 0),
  add column cancel_deadline_hours int not null default 24 check (cancel_deadline_hours >= 0),
  add column requires_validation boolean not null default false;

alter table bookings drop constraint bookings_status_check;
alter table bookings add constraint bookings_status_check
  check (status in ('en_attente', 'confirmee', 'annulee', 'honoree', 'absent'));
-- Un rendez-vous pris par téléphone peut ne pas avoir d'e-mail
alter table bookings alter column email drop not null;
alter table bookings add column source text not null default 'app' check (source in ('app', 'telephone', 'boutique'));

-- Places prises : une demande en attente de validation garde sa place
create function slot_taken(p_slot uuid, p_except uuid default null) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(b.participants), 0)::int from bookings b
  where b.slot_id = p_slot and b.status in ('en_attente', 'confirmee') and (p_except is null or b.id <> p_except)
$$;

-- Seuls les créneaux encore réservables sont proposés : délai minimal de chaque expérience compris
create or replace function available_slots()
returns table (id uuid, experience_id uuid, starts_at timestamptz, remaining int)
language sql stable security definer set search_path = public as $$
  select s.id, s.experience_id, s.starts_at, (s.capacity - slot_taken(s.id))::int
  from slots s
  join experiences e on e.id = s.experience_id and e.published
  where not s.closed and s.starts_at > now() + make_interval(hours => e.min_notice_hours)
  order by s.starts_at
$$;

create or replace function book_slot(
  p_slot_id uuid, p_name text, p_email text, p_phone text, p_participants int
) returns table (code text, starts_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_slot slots%rowtype;
  v_exp experiences%rowtype;
  v_code text;
begin
  if not ip_within_limit('reservation', 10, 3600) then
    raise exception 'TROP_DE_DEMANDES';
  end if;
  if coalesce(trim(p_name), '') = '' or length(p_name) > 200 then
    raise exception 'NOM_INVALIDE';
  end if;
  if p_email is null or length(p_email) > 320 or trim(p_email) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  if p_participants is null or p_participants < 1 then
    raise exception 'PARTICIPANTS_INVALIDES';
  end if;
  select * into v_slot from slots s where s.id = p_slot_id for update;
  if not found or v_slot.closed then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  select * into v_exp from experiences e where e.id = v_slot.experience_id and e.published;
  if not found or v_slot.starts_at <= now() + make_interval(hours => v_exp.min_notice_hours) then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  if v_exp.vip_only and not is_vip(auth.uid()) then
    raise exception 'VIP_REQUIS';
  end if;
  if p_participants > v_exp.max_participants then
    raise exception 'TROP_DE_PARTICIPANTS';
  end if;
  if exists (
    select 1 from bookings b
    where b.slot_id = p_slot_id and b.email = lower(trim(p_email)) and b.status in ('en_attente', 'confirmee')
  ) then
    raise exception 'DEJA_RESERVE';
  end if;
  if slot_taken(p_slot_id) + p_participants > v_slot.capacity then
    raise exception 'COMPLET';
  end if;
  v_code := 'VA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into bookings (code, slot_id, user_id, name, email, phone, participants, status)
    values (
      v_code, p_slot_id, auth.uid(), trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''), p_participants,
      case when v_exp.requires_validation then 'en_attente' else 'confirmee' end
    );
  return query select v_code, v_slot.starts_at;
end;
$$;

-- La réservation du client : par son compte, ou par son numéro et son e-mail sans compte
create function own_booking(p_code text, p_email text) returns bookings
language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings%rowtype;
begin
  select * into v_booking from bookings b
    where b.code = upper(trim(p_code))
      and ((auth.uid() is not null and b.user_id = auth.uid()) or b.email = lower(trim(p_email)))
    for update;
  if not found then
    raise exception 'RESERVATION_INTROUVABLE';
  end if;
  return v_booking;
end;
$$;

-- Le client annule ou déplace lui-même, jusqu'à la date limite choisie par Vanora
create function booking_deadline_ok(p_booking bookings) returns boolean
language sql stable security definer set search_path = public as $$
  select s.starts_at - make_interval(hours => e.cancel_deadline_hours) > now()
  from slots s join experiences e on e.id = s.experience_id
  where s.id = p_booking.slot_id
$$;

create function cancel_booking(p_code text, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings;
begin
  v_booking := own_booking(p_code, p_email);
  if v_booking.status not in ('en_attente', 'confirmee') then
    raise exception 'RESERVATION_CLOSE';
  end if;
  if not booking_deadline_ok(v_booking) then
    raise exception 'DELAI_DEPASSE';
  end if;
  update bookings b set status = 'annulee' where b.id = v_booking.id;
end;
$$;

create function reschedule_booking(p_code text, p_email text, p_slot uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings;
  v_old slots%rowtype;
  v_new slots%rowtype;
  v_exp experiences%rowtype;
begin
  v_booking := own_booking(p_code, p_email);
  if v_booking.status not in ('en_attente', 'confirmee') then
    raise exception 'RESERVATION_CLOSE';
  end if;
  if not booking_deadline_ok(v_booking) then
    raise exception 'DELAI_DEPASSE';
  end if;
  select * into v_old from slots s where s.id = v_booking.slot_id;
  select * into v_new from slots s where s.id = p_slot for update;
  if not found or v_new.closed or v_new.experience_id <> v_old.experience_id or v_new.id = v_old.id then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  select * into v_exp from experiences e where e.id = v_new.experience_id;
  if v_new.starts_at <= now() + make_interval(hours => v_exp.min_notice_hours) then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  if slot_taken(p_slot) + v_booking.participants > v_new.capacity then
    raise exception 'COMPLET';
  end if;
  update bookings b set slot_id = p_slot where b.id = v_booking.id;
  return v_new.starts_at;
end;
$$;

-- Le type de retour change : la réservation donne maintenant son créneau et ses délais
drop function my_bookings();
drop function track_booking(text, text);

create function my_bookings()
returns table (
  code text, status text, participants int, starts_at timestamptz,
  title text, duration_min int, location text, payment_note text,
  slot_id uuid, experience_id uuid, cancel_deadline_hours int, email text
)
language sql stable security definer set search_path = public as $$
  select b.code, b.status, b.participants, s.starts_at, e.title, e.duration_min, e.location, e.payment_note,
         s.id, e.id, e.cancel_deadline_hours, b.email
  from bookings b
  join slots s on s.id = b.slot_id
  join experiences e on e.id = s.experience_id
  where b.user_id = auth.uid()
  order by s.starts_at desc
$$;

create function track_booking(p_code text, p_email text)
returns table (
  code text, status text, participants int, starts_at timestamptz,
  title text, duration_min int, location text, payment_note text,
  slot_id uuid, experience_id uuid, cancel_deadline_hours int, email text
)
language sql stable security definer set search_path = public as $$
  select b.code, b.status, b.participants, s.starts_at, e.title, e.duration_min, e.location, e.payment_note,
         s.id, e.id, e.cancel_deadline_hours, b.email
  from bookings b
  join slots s on s.id = b.slot_id
  join experiences e on e.id = s.experience_id
  where b.code = upper(trim(p_code)) and b.email = lower(trim(p_email))
$$;

-- Rendez-vous pris par téléphone ou en boutique : capacité contrôlée, sans délai minimal
create function admin_create_booking(
  p_slot uuid, p_name text, p_email text, p_phone text, p_participants int, p_note text, p_source text
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_slot slots%rowtype;
  v_code text := 'VA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_email text := nullif(lower(trim(p_email)), '');
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if coalesce(trim(p_name), '') = '' or p_participants is null or p_participants < 1 then
    raise exception 'RESERVATION_INVALIDE';
  end if;
  if coalesce(p_source, '') not in ('telephone', 'boutique') then
    raise exception 'RESERVATION_INVALIDE';
  end if;
  select * into v_slot from slots s where s.id = p_slot for update;
  if not found then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  if slot_taken(p_slot) + p_participants > v_slot.capacity then
    raise exception 'COMPLET';
  end if;
  insert into bookings (code, slot_id, user_id, name, email, phone, participants, note, status, source)
    values (
      v_code, p_slot,
      (select u.id from auth.users u where v_email is not null and lower(u.email) = v_email limit 1),
      trim(p_name), v_email, nullif(trim(p_phone), ''), p_participants, nullif(trim(p_note), ''), 'confirmee', p_source
    );
  return v_code;
end;
$$;

-- Replanifier un rendez-vous : la capacité du nouveau créneau est vérifiée
create function admin_move_booking(p_id uuid, p_slot uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_booking bookings%rowtype;
  v_slot slots%rowtype;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  select * into v_booking from bookings b where b.id = p_id for update;
  select * into v_slot from slots s where s.id = p_slot for update;
  if v_booking.id is null or v_slot.id is null then
    raise exception 'CRENEAU_INDISPONIBLE';
  end if;
  if slot_taken(p_slot, p_id) + v_booking.participants > v_slot.capacity then
    raise exception 'COMPLET';
  end if;
  update bookings b set slot_id = p_slot where b.id = p_id;
end;
$$;

-- Le client est prévenu de chaque étape de sa réservation, l'équipe de chaque demande
create or replace function notify_booking() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_when text;
begin
  select e.title, to_char(s.starts_at at time zone 'Europe/Paris', 'DD/MM/YYYY à HH24"h"MI')
    into v_title, v_when
    from slots s join experiences e on e.id = s.experience_id
    where s.id = new.slot_id;
  if tg_op = 'INSERT' then
    if new.status = 'en_attente' then
      perform notify_client(new.user_id, 'reservation', 'Demande de réservation reçue',
        v_title || ', le ' || v_when || '. VANORA vous confirme très vite.', 'screen:bookings');
      perform notify_team('reservation', 'Réservation à valider · ' || v_title,
        new.name || ' · ' || new.participants || ' pers. · le ' || v_when, 'admin:Réservations');
    else
      perform notify_client(new.user_id, 'reservation', 'Réservation confirmée',
        v_title || ', le ' || v_when || '.', 'screen:bookings');
      if new.source = 'app' then
        perform notify_team('reservation', 'Nouvelle réservation · ' || v_title,
          new.name || ' · ' || new.participants || ' pers. · le ' || v_when, 'admin:Réservations');
      end if;
    end if;
    return new;
  end if;
  if new.slot_id is distinct from old.slot_id then
    perform notify_client(new.user_id, 'reservation', 'Réservation déplacée',
      v_title || ', désormais le ' || v_when || '.', 'screen:bookings');
    perform notify_team('reservation', 'Réservation déplacée · ' || v_title,
      new.name || ' · désormais le ' || v_when, 'admin:Réservations');
  end if;
  if new.status is distinct from old.status then
    if new.status = 'confirmee' and old.status = 'en_attente' then
      perform notify_client(new.user_id, 'reservation', 'Réservation confirmée',
        v_title || ', le ' || v_when || '.', 'screen:bookings');
    elsif new.status = 'annulee' then
      perform notify_client(new.user_id, 'reservation', 'Réservation annulée',
        v_title || ', le ' || v_when || '.', 'screen:bookings');
      perform notify_team('reservation', 'Annulation · ' || v_title,
        new.name || ' · ' || new.participants || ' pers. · le ' || v_when, 'admin:Réservations');
    end if;
  end if;
  return new;
end;
$$;

-- =====================================================================
-- Coffrets : plusieurs formats, suppléments et exclusions par parfum
-- =====================================================================
create table coffret_formats (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  sample_count int not null check (sample_count between 1 and 12),
  sample_label text,
  price numeric(10, 2) not null check (price > 0),
  description text,
  image text,
  collection text,
  allow_duplicates boolean not null default false,
  position int not null default 0,
  published boolean not null default true
);
alter table coffret_formats enable row level security;
create policy "publié ou admin" on coffret_formats for select using (published or is_admin());
create policy "admin écrit" on coffret_formats for all using (is_admin()) with check (is_admin());

-- (Installation neuve : aucun format de coffret n'est créé. Vanora les ajoute dans Admin → Catalogue → Coffrets.)

alter table product_overrides
  add column coffret_supplement numeric(10, 2) check (coffret_supplement >= 0),
  add column coffret_excluded boolean not null default false;

-- =====================================================================
-- Alertes de retour en stock
-- =====================================================================
create table stock_alerts (
  user_id uuid not null references auth.users (id) on delete cascade,
  handle text not null check (length(handle) between 1 and 255),
  title text,
  created_at timestamptz not null default now(),
  primary key (user_id, handle)
);
alter table stock_alerts enable row level security;
create policy "client lit ses alertes" on stock_alerts for select to authenticated using (user_id = auth.uid() or is_admin());
create policy "client crée ses alertes" on stock_alerts for insert to authenticated with check (user_id = auth.uid());
create policy "client retire ses alertes" on stock_alerts for delete to authenticated using (user_id = auth.uid());
revoke all on stock_alerts from anon;
grant select, insert, delete on stock_alerts to authenticated;

-- Le parfum est revenu : chaque client inscrit est prévenu une fois, puis son alerte est close
create function admin_notify_restock(p_handle text) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_count int := 0;
  v_alert stock_alerts%rowtype;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  for v_alert in delete from stock_alerts a where a.handle = p_handle returning * loop
    perform notify_client(v_alert.user_id, 'stock', coalesce(v_alert.title, 'Votre parfum') || ' est de retour',
      'Le parfum que vous attendiez est de nouveau disponible.', 'product:' || p_handle);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['slot_taken(uuid, uuid)', 'own_booking(text, text)', 'booking_deadline_ok(bookings)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['cancel_booking(text, text)', 'reschedule_booking(text, text, uuid)', 'track_booking(text, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
  foreach f in array array[
    'my_bookings()', 'admin_create_booking(uuid, text, text, text, int, text, text)',
    'admin_move_booking(uuid, uuid)', 'admin_notify_restock(text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;


-- =====================================================================
-- 017_cartes_wallet.sql
-- =====================================================================
-- Carte de fidélité dans Apple Wallet et Google Wallet.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 014_puis_016_a_executer.sql.
-- La fonction serveur « wallet » fabrique les cartes ; ce fichier garde la trace des cartes
-- installées et prévient la fonction dès que les points d'un client changent.

create extension if not exists pg_net;

-- Réglages visibles dans l'admin (la table settings est lisible par tous : aucun secret ici)
alter table settings
  add column wallet_enabled boolean not null default false,
  add column wallet_background text check (wallet_background ~ '^#[0-9A-Fa-f]{6}$'),
  add column wallet_foreground text check (wallet_foreground ~ '^#[0-9A-Fa-f]{6}$'),
  add column wallet_label text check (wallet_label ~ '^#[0-9A-Fa-f]{6}$'),
  add column wallet_back_text text;

-- Une carte par client. Le jeton sert à Apple et Google pour relire la carte, et au lien de téléchargement
create table wallet_passes (
  serial text primary key default replace(gen_random_uuid()::text, '-', ''),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  auth_token text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  google_saved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Les iPhone où la carte est installée, pour leur envoyer les mises à jour
create table wallet_devices (
  device_id text not null,
  serial text not null references wallet_passes (serial) on delete cascade,
  push_token text not null,
  created_at timestamptz not null default now(),
  primary key (device_id, serial)
);
create index on wallet_devices (serial);

-- Adresse de la fonction et secret partagé avec elle. Personne ne lit cette table depuis l'app
create table wallet_config (
  id int primary key default 1 check (id = 1),
  function_url text not null,
  push_secret text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);
insert into wallet_config (function_url)
  values ('https://ccwtjmkejpcbeihnoynr.supabase.co/functions/v1/wallet');

alter table wallet_passes enable row level security;
alter table wallet_devices enable row level security;
alter table wallet_config enable row level security;
create policy "admin lit" on wallet_passes for select using (is_admin());

-- Prévient la fonction : elle date la carte et envoie la mise à jour aux téléphones
create function wallet_push(p_user uuid, p_all boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_config wallet_config;
begin
  if not p_all and not exists (select 1 from wallet_passes w where w.user_id = p_user) then
    return;
  end if;
  if p_all then
    update wallet_passes set updated_at = now();
  else
    update wallet_passes set updated_at = now() where user_id = p_user;
  end if;
  select * into v_config from wallet_config where id = 1;
  perform net.http_post(
    url := v_config.function_url || '/push',
    body := jsonb_build_object('user_id', p_user, 'all', p_all),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-wallet-secret', v_config.push_secret)
  );
end;
$$;
revoke all on function wallet_push(uuid, boolean) from public, anon, authenticated;

-- Chaque mouvement de points passe par une notification « fidelite » ; une commande annulée par « commande »
create function wallet_on_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.audience = 'client' and new.user_id is not null and new.category in ('fidelite', 'commande', 'vip') then
    perform wallet_push(new.user_id);
  end if;
  return new;
end;
$$;
create trigger notifications_wallet after insert on notifications
  for each row execute function wallet_on_notification();

-- Couleurs ou texte changés dans l'admin : toutes les cartes se mettent à jour
create function wallet_on_settings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.wallet_background, new.wallet_foreground, new.wallet_label, new.wallet_back_text,
      new.loyalty_intro, new.shop_name, new.address, new.phone, new.email, new.opening_hours)
     is distinct from
     (old.wallet_background, old.wallet_foreground, old.wallet_label, old.wallet_back_text,
      old.loyalty_intro, old.shop_name, old.address, old.phone, old.email, old.opening_hours) then
    perform wallet_push(null, true);
  end if;
  return new;
end;
$$;
create trigger settings_wallet after update on settings
  for each row execute function wallet_on_settings();

-- Une récompense ajoutée ou modifiée change « la prochaine récompense » affichée sur les cartes
create function wallet_on_rewards() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform wallet_push(null, true);
  return null;
end;
$$;
create trigger rewards_wallet after insert or update or delete on rewards
  for each statement execute function wallet_on_rewards();

-- Tout ce qu'affiche la carte d'un client, lu par la fonction serveur seulement
create function wallet_card_data(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'points', greatest(loyalty_balance(u.id), 0),
    'member_code', member_code(u.id),
    'vip', is_vip(u.id),
    'name', nullif(trim(concat(u.raw_user_meta_data ->> 'first_name', ' ', u.raw_user_meta_data ->> 'last_name')), ''),
    'next_reward', (
      select jsonb_build_object('title', r.title, 'points', r.points)
      from rewards r
      where r.published and r.points is not null and r.points > greatest(loyalty_balance(u.id), 0)
      order by r.points
      limit 1
    )
  )
  from auth.users u
  where u.id = p_user
$$;

do $$
begin
  execute 'revoke all on function wallet_card_data(uuid) from public, anon, authenticated';
  execute 'grant execute on function wallet_card_data(uuid) to service_role';
  execute 'revoke all on function wallet_on_notification() from public, anon, authenticated';
  execute 'revoke all on function wallet_on_settings() from public, anon, authenticated';
  execute 'revoke all on function wallet_on_rewards() from public, anon, authenticated';
end;
$$;


-- =====================================================================
-- seed_articles.sql
-- =====================================================================
-- Articles déjà présents dans l'app, repris tels quels. Vanora peut les modifier ou les supprimer dans l'admin.
insert into articles (id, category, kicker, title, excerpt, image, video, minutes, family, collection, body, position, published) values
('guide', 'guide', 'Le guide', 'L’art de choisir un parfum', 'Une invitation à prendre le temps, à explorer et à trouver une fragrance qui vous ressemble.', '/vanora/journal/guide.jpg', null, 5, null, 'nos-meilleures-ventes', 'Un parfum se découvre comme une rencontre. Il se choisit avec le temps, l’envie et un peu de curiosité.

## Commencer par une envie
Une promenade en forêt, un bouquet fraîchement cueilli, la douceur d’un souvenir. Choisir un parfum peut commencer par une image ou une émotion. Prenez le temps de nommer ce qui vous attire.

## Explorer les univers olfactifs
Boisé, floral, frais ou ambré : ces univers sont des portes d’entrée pour parcourir notre sélection. Ils invitent à découvrir des créations et à affiner ses envies.

> Le plaisir de la découverte fait partie du choix.

## Faire de la découverte un moment à soi
En boutique, nos conseillers vous accompagnent dans l’exploration des maisons et de leurs créations. Partagez vos goûts, vos souvenirs et les occasions pour lesquelles vous recherchez un parfum.', 0, true),
('boise', 'matieres', 'Les matières', 'L’univers des accords boisés', 'Matières, textures, souvenirs : une promenade dans l’un des univers de Vanora.', '/vanora/journal/boise.jpg', null, 4, 'bois', 'parfums-boises', 'Les bois donnent au parfum sa charpente. Secs ou crémeux, fumés ou résineux, ils prolongent le sillage et ancrent les notes plus volatiles.

## Des bois aux mille textures
Le cèdre apporte une sécheresse presque crayonnée, le santal une rondeur lactée, le vétiver une terre humide et racinaire. L’oud, plus animal et plus sombre, signe les compositions les plus intenses.

> Un bois se porte comme une étoffe : il réchauffe sans peser.

## Le porter
Toute l’année, à toute heure. Les accords boisés se marient aux agrumes le jour et aux ambres le soir.', 1, true),
('floral', 'matieres', 'Les matières', 'Le parfum, un souvenir en fleurs', 'Rose, jasmin, tubéreuse : les fleurs racontent mieux que tout le temps qui passe.', '/vanora/journal/floral.jpg', null, 4, 'fleur', 'parfums-floraux', 'La fleur est la matière la plus ancienne de la parfumerie. Elle se décline en bouquets lumineux ou en soliflores qui explorent une seule fleur sous toutes ses facettes.

## Fleurs blanches, fleurs poudrées
Jasmin, tubéreuse et fleur d’oranger forment la famille solaire et capiteuse des fleurs blanches. Rose, iris et violette penchent vers une douceur plus poudrée.

## Le porter
Un floral frais pour le jour, une fleur blanche plus opulente pour le soir et les occasions.', 2, true),
('hesperide', 'matieres', 'Les matières', 'Hespéridés, l’éclat des agrumes', 'Bergamote, citron, mandarine : la fraîcheur qui ouvre les compositions.', '/vanora/journal/hesperide.jpg', null, 4, 'agrume', 'parfums-hesperides', 'Les hespéridés tirent leur nom du jardin des Hespérides et de ses pommes d’or. Ce sont les notes de tête par excellence : vives, pétillantes et fugaces.

## Une fraîcheur à retenir
Pressées à froid, les écorces livrent des huiles très volatiles. Les parfumeurs les accompagnent de bois ou de muscs pour prolonger leur lumière.

## Le porter
Aux beaux jours, au réveil, après le sport. Une vaporisation sur les vêtements prolonge leur éclat.', 3, true),
('ambre', 'matieres', 'Les matières', 'L’ambre, une chaleur dorée', 'Benjoin, ciste, labdanum : des résines qui enveloppent la peau.', '/vanora/journal/ambre.jpg', null, 4, 'ambre', 'parfums-ambres', 'En parfumerie, l’ambre n’est pas une matière unique mais un accord : une chaleur résineuse, souvent vanillée, construite autour du benjoin, du ciste et du labdanum.

## Résines et baumes
Récoltées sur l’écorce des arbres, les résines apportent une profondeur douce et une excellente tenue. L’ambre gris, plus salin, en est un cousin marin.

> Un accord ambré se reconnaît à la chaleur qu’il laisse sur la peau.', 4, true),
('oriental', 'matieres', 'Les matières', 'Oud et encens, les orientaux', 'Des fumées sacrées aux bois précieux : l’intensité des parfums d’Orient.', '/vanora/journal/oriental.jpg', null, 4, null, 'parfums-orientaux', 'Les parfums orientaux associent résines, épices, bois précieux et fumées. Ils sont parmi les plus intenses et les plus tenaces de la parfumerie.

## L’encens et l’oud
L’encens, ou oliban, apporte une fumée claire et minérale. L’oud, issu du bois d’agar, offre une profondeur animale et boisée très recherchée.

## Le porter
En soirée et à la saison froide. Une à deux vaporisations suffisent.', 5, true),
('epice', 'matieres', 'Les matières', 'Les épices, un voyage en flacon', 'Safran, cardamome, poivre : des notes qui réveillent et réchauffent.', '/vanora/journal/epice.jpg', null, 4, 'epice', null, 'Les épices ont tracé les premières routes du parfum. Elles se divisent en épices fraîches, comme le poivre rose ou la cardamome, et en épices chaudes, comme la cannelle ou le clou de girofle.

## Relever une composition
En petite touche, une épice réveille un floral ou un boisé. En dose plus généreuse, elle devient la signature d’un parfum.', 6, true),
('cuir', 'matieres', 'Les matières', 'Le cuir, une élégance sombre', 'Daim, tabac, bouleau : le cuir se raconte en nuances.', '/vanora/journal/cuir.jpg', null, 4, 'cuir', 'parfums-cuires', 'L’accord cuir est né de la parfumerie des gantiers, qui parfumaient les peaux pour en adoucir l’odeur. Il évoque aujourd’hui l’élégance et la sensualité.

## Du daim au cuir de Russie
Le daim est doux et poudré, le cuir de Russie fumé et goudronné grâce au bouleau. Le tabac et l’iris l’accompagnent souvent.', 7, true),
('aromatique', 'matieres', 'Les matières', 'Les aromatiques, un jardin d’herbes', 'Lavande, sauge, romarin : la fraîcheur verte des plantes.', '/vanora/journal/aromatique.jpg', null, 4, 'vert', 'parfums-aromatiques', 'Les notes aromatiques viennent des herbes de garrigue et du potager. Elles apportent une fraîcheur verte, propre et légèrement camphrée.

## Le porter
Une famille de jour, idéale au printemps et en été, souvent associée aux agrumes et aux bois clairs.', 8, true),
('musc', 'matieres', 'Les matières', 'Les muscs, une seconde peau', 'Doux, propres, enveloppants : les muscs prolongent l’intimité du parfum.', '/vanora/journal/musc.jpg', null, 4, 'musc', 'parfums-musques', 'Les muscs blancs utilisés aujourd’hui sont des molécules de synthèse : elles remplacent l’ancien musc animal et apportent une douceur de linge propre et de peau.

## Le fixateur discret
Placés en note de fond, les muscs ralentissent l’évaporation des autres matières et rendent le sillage plus intime.', 9, true),
('gourmand', 'matieres', 'Les matières', 'Gourmands, la douceur assumée', 'Vanille, caramel, praliné : des parfums qui se savourent.', '/vanora/journal/gourmand.jpg', null, 4, 'gourmand', 'parfums-gourmands', 'La famille gourmande s’inspire de la pâtisserie et de la confiserie. Elle s’est imposée dans les années 1990 et se décline aujourd’hui avec beaucoup de raffinement.

## Au-delà du sucre
La vanille, la fève tonka et l’amande se marient aux bois, aux épices ou aux fleurs pour éviter l’excès de sucre.', 10, true),
('fruite', 'matieres', 'Les matières', 'Fruités, la gourmandise acidulée', 'Pêche, figue, fruits rouges : la vitalité des fruits mûrs.', '/vanora/journal/fruite.jpg', null, 4, 'fruit', 'parfums-fruites', 'Les notes fruitées apportent de la jutosité et de la joie. Elles sont presque toujours recréées par accord, car les fruits ne livrent pas d’essence naturelle.

## Le porter
Pour le jour et la belle saison. Les fruits sombres, prune ou cassis, se portent aussi le soir.', 11, true),
('widian', 'maisons', 'Les maisons', 'Widian, la lumière des Émirats', 'Des oasis d’Abu Dhabi aux grandes capitales : une maison qui compose des voyages.', '/vanora/journal/widian.jpg', null, 3, null, 'widian', 'Chez Widian, chaque parfum porte le nom d’un lieu. Liwa s’inspire des couleurs irisées d’une oasis située au cœur d’Abu Dhabi ; Hili, composé par Jordi Fernández, fait rencontrer les fleurs blanches, la vanille et les facettes crémeuses du lait de coco.

## Une collection de destinations
Sahara explore un accord ambré et épicé autour du safran, London mêle le thé au cuir, New York s’ouvre sur la bergamote et la mandarine.', 12, true),
('soleil-infidele', 'maisons', 'Les maisons', 'Soleil Infidèle, de Laurent Mazzone', 'Une partition solaire, à la sensualité exotique et magnétique.', '/vanora/journal/soleil-infidele.jpg', null, 2, null, 'laurent-mazzone', 'Une partition solaire, à la sensualité exotique et magnétique. Un concentré de voyage en flacon, aux couleurs bleu turquoise d’une plage à l’autre bout du monde.', 13, true),
('maison-magistral', 'maisons', 'Les maisons', 'Maison Magistral, trois films', 'Golden Boa, Black Sativa, Sweet Venin : une maison qui se regarde autant qu’elle se sent.', '/vanora/editorial/magistral-hero.jpg', '/vanora/editorial/magistral-hero.mp4', 2, null, 'maison-magistral', 'Maison Magistral accompagne chacune de ses créations d’un film. Golden Boa, Black Sativa et Sweet Venin y prennent la forme de courts récits visuels.', 14, true)
on conflict (id) do nothing;


-- =====================================================================
-- 018_rubriques_masquees.sql
-- =====================================================================
-- Espace VIP, Expériences et réservations, Prochaines sorties, Coffret découverte : masqués tant que Vanora ne les active pas.
-- Vanora les active dans l'admin → Réglages → Fonctions de l'app, une fois leur contenu prêt.
-- Déjà appliqué sur la base en ligne le 30 novembre 2026.
alter table settings
  alter column feature_experiences set default false,
  alter column feature_launches set default false,
  alter column feature_vip set default false,
  alter column coffret_enabled set default false;

update settings set feature_experiences = false, feature_launches = false, feature_vip = false, coffret_enabled = false;

commit;
