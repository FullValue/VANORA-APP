-- 014 puis 016, en une seule fois. À exécuter une fois dans l'éditeur SQL de Supabase.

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


-- Correctif : à exécuter juste après 014_cercle_vip.sql, quand 015 a été exécuté avant 014.
-- Le script 014 remet une ancienne version de la réservation et de la liste des catégories de notification :
-- ce correctif rétablit celles du 015 (délai minimal, validation manuelle, alertes de retour en stock).

alter table notifications drop constraint notifications_category_check;
alter table notifications add constraint notifications_category_check check (category in (
  'commande', 'remboursement', 'reservation', 'fidelite', 'carte_cadeau', 'sortie', 'message', 'promotion', 'faveur',
  'vip', 'stock'
));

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
