-- Numéro de suivi saisi par Vanora dans l'admin : transmis au client dans sa notification
-- et sur l'écran de sa commande. Les commandes ne passent plus par Shopify.

alter table checkouts add column if not exists tracking_number text;

-- Le client retrouve son numéro de suivi dans « Mes commandes » et dans le suivi sans compte
drop function if exists my_orders();
create function my_orders()
  returns table(id uuid, email text, order_code text, order_status text, status_history jsonb, amount_cents integer,
                created_at timestamptz, refund_requested_at timestamptz, payload jsonb, tracking_number text)
  language sql stable security definer set search_path = public as $$
  select c.id, c.email, c.order_code, c.order_status, c.status_history, c.amount_cents,
         c.created_at, c.refund_requested_at, c.payload, c.tracking_number
  from checkouts c
  where c.order_code is not null and c.user_id = auth.uid()
$$;
grant execute on function my_orders() to anon, authenticated, service_role;

drop function if exists track_order(text, text);
create function track_order(p_reference text, p_email text)
  returns table(id uuid, email text, order_code text, order_status text, status_history jsonb, amount_cents integer,
                created_at timestamptz, refund_requested_at timestamptz, payload jsonb, tracking_number text)
  language sql stable security definer set search_path = public as $$
  select c.id, c.email, c.order_code, c.order_status, c.status_history, c.amount_cents,
         c.created_at, c.refund_requested_at, c.payload, c.tracking_number
  from checkouts c
  where c.order_code is not null
    and c.email = lower(trim(p_email))
    and (c.id::text = trim(p_reference) or c.order_code = upper(trim(p_reference)))
$$;
grant execute on function track_order(text, text) to anon, authenticated, service_role;

create or replace function notify_checkout() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_pickup boolean := coalesce((new.payload -> 'shipping' ->> 'pickup')::boolean, false);
  v_client text := trim(concat(new.payload -> 'address' ->> 'firstName', ' ', new.payload -> 'address' ->> 'lastName'));
  v_target text := 'order:' || new.id;
  v_tracking text := nullif(trim(coalesce(new.tracking_number, '')), '');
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
      when 'expediee' then case when v_pickup then ' vous attend en boutique.'
        when v_tracking is not null then ' a été expédiée. Numéro de suivi : ' || v_tracking || '.'
        else ' a été expédiée.' end
      when 'livree' then case when v_pickup then ' a été retirée en boutique.' else ' a été livrée.' end
      when 'annulee' then ' a été annulée.'
    end;
    if v_title is not null then
      perform notify_client(new.user_id, 'commande', v_title, v_body, v_target);
    end if;
  elsif v_tracking is not null and v_tracking is distinct from nullif(trim(coalesce(old.tracking_number, '')), '')
        and new.order_code is not null and not v_pickup then
    -- Numéro ajouté ou corrigé après l'expédition
    perform notify_client(new.user_id, 'commande', 'Suivi de votre colis',
      'Commande ' || new.order_code || ' · numéro de suivi : ' || v_tracking || '.', v_target);
  end if;
  if new.refund_requested_at is not null and old.refund_requested_at is null then
    perform notify_client(new.user_id, 'remboursement', 'Demande de remboursement transmise',
      'VANORA a bien reçu votre demande pour la commande ' || new.order_code || '.', v_target);
    perform notify_team('remboursement', 'Remboursement demandé · ' || new.order_code,
      v_client || ' · ' || euros_label(new.amount_cents), 'admin:Commandes');
  end if;
  if new.status = 'erreur' and old.status is distinct from 'erreur' and new.order_code is not null then
    perform notify_team('commande', 'Problème sur la commande ' || new.order_code,
      'Payée, mais pas encore enregistrée. Stripe va réessayer.', 'admin:Commandes');
  end if;
  return new;
end;
$$;

revoke execute on function my_orders() from public;
revoke execute on function track_order(text, text) from public;
