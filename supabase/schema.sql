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
