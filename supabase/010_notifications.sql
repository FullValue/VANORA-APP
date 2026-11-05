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
