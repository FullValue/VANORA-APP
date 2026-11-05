-- Paiements Stripe et demandes de suppression de compte.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après schema.sql.

create table checkouts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  amount_cents int not null check (amount_cents > 0),
  payload jsonb not null,
  status text not null default 'en_attente'
    check (status in ('en_attente', 'creation', 'commandee', 'erreur')),
  stripe_intent text unique,
  shopify_order text,
  error text,
  created_at timestamptz not null default now()
);
create index on checkouts (created_at desc);

-- Écriture réservée aux fonctions serveur, lecture réservée aux administrateurs
alter table checkouts enable row level security;
create policy "admin lit" on checkouts for select using (is_admin());

create table account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table account_deletion_requests enable row level security;
create policy "admin gère" on account_deletion_requests
  for all using (is_admin()) with check (is_admin());

create function request_account_deletion(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_email is null or length(p_email) > 320 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'EMAIL_INVALIDE';
  end if;
  insert into account_deletion_requests (email)
    values (lower(trim(p_email)))
    on conflict (email) do update set handled = false, created_at = now();
end;
$$;
revoke all on function request_account_deletion(text) from public;
grant execute on function request_account_deletion(text) to anon, authenticated;

-- Mondial Relay : activation et tarifs, réglés dans l'admin
alter table settings
  add column relay_enabled boolean not null default false,
  add column relay_price numeric(10, 2) check (relay_price >= 0),
  add column relay_free_above numeric(10, 2) check (relay_free_above >= 0);
