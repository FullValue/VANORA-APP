-- Événements de la boutique : tout le monde peut les découvrir (carrousel de l'accueil, page de l'événement),
-- seuls les membres du Cercle peuvent prendre une place.
-- À exécuter une fois dans Supabase → SQL Editor. Peut être relancé sans risque.

-- Lecture : un événement publié est visible de tous ; les brouillons restent réservés à l'équipe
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
create policy "publié ou admin" on vip_events for select using (published or is_admin());
grant select on vip_events to anon, authenticated;

-- Places restantes : affichées à tous sur la page de l'événement
create or replace function vip_event_availability()
returns table (event_id uuid, remaining int)
language sql stable security definer set search_path = public as $$
  select e.id, case when e.capacity is null then null else greatest(e.capacity - event_seats_taken(e.id), 0) end
  from vip_events e
  where e.published
$$;
grant execute on function vip_event_availability() to anon, authenticated;

-- La réservation ne change pas : vip_event_check refuse toujours qui n'est pas membre du Cercle (VIP_REQUIS).
