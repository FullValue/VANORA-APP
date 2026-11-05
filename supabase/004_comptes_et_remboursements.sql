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
