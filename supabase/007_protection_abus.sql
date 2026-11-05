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
