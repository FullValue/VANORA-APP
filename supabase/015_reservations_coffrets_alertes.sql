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

-- Le coffret réglé par Vanora jusqu'ici devient le premier format (rien n'est créé sans prix)
insert into coffret_formats (title, sample_count, sample_label, price, description, image, collection)
  select s.coffret_title, s.coffret_count, s.coffret_sample_label,
         s.coffret_price, s.coffret_description, s.coffret_image, s.coffret_collection
  from settings s where s.id = 1 and s.coffret_price is not null;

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
