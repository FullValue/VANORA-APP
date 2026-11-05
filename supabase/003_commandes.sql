-- Commandes gérées par Vanora : le statut saisi dans l'admin s'affiche dans l'app.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 002_paiement_et_compte.sql.

alter table checkouts
  add column order_code text unique,
  add column order_status text
    check (order_status in ('confirmee', 'preparation', 'expediee', 'livree', 'annulee')),
  add column status_history jsonb not null default '[]'::jsonb;

create policy "admin modifie" on checkouts for update using (is_admin()) with check (is_admin());

-- Chaque changement de statut est daté : c'est ce qui alimente les notifications du client
create function record_order_status() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.order_status is distinct from old.order_status and new.order_status is not null then
    new.status_history := old.status_history
      || jsonb_build_object('status', new.order_status, 'at', now());
  end if;
  return new;
end;
$$;

create trigger checkouts_status_history
  before update on checkouts
  for each row execute function record_order_status();

-- Le client ne voit une commande qu'avec sa référence et son e-mail
create function track_order(p_reference text, p_email text)
returns table (
  id uuid,
  order_code text,
  order_status text,
  status_history jsonb,
  amount_cents int,
  created_at timestamptz,
  payload jsonb
)
language sql stable security definer set search_path = public as $$
  select c.id, c.order_code, c.order_status, c.status_history, c.amount_cents, c.created_at, c.payload
  from checkouts c
  where c.order_code is not null
    and c.email = lower(trim(p_email))
    and (c.id::text = trim(p_reference) or c.order_code = upper(trim(p_reference)))
$$;
revoke all on function track_order(text, text) from public;
grant execute on function track_order(text, text) to anon, authenticated;
