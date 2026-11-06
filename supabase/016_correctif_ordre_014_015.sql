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
