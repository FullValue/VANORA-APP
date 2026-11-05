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
