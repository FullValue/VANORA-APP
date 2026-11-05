-- Fonctions optionnelles, accueil et fiches produit modifiables, panier et alertes liés au compte,
-- clients et équipe dans l'admin.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 008_favoris.sql.

-- Contenus de l'accueil et fonctions activables. Tout reste activé par défaut : rien ne change tant que Vanora ne décide pas.
alter table settings
  add column hero_image text,
  add column home_collection text,
  add column home_collection_title text,
  add column onboarding_title text,
  add column onboarding_subtitle text,
  add column vip_image text,
  add column feature_advisor boolean not null default true,
  add column feature_journal boolean not null default true,
  add column feature_experiences boolean not null default true,
  add column feature_launches boolean not null default true,
  add column feature_vip boolean not null default true,
  add column feature_delivery boolean not null default true,
  add column feature_pickup boolean not null default true,
  add column feature_discount_codes boolean not null default true,
  add column feature_refunds boolean not null default true,
  add constraint settings_one_fulfillment check (feature_delivery or feature_pickup);

-- Prix, stock et photos viennent de Shopify ; le reste d'une fiche se complète ou se corrige ici
create table product_overrides (
  handle text primary key,
  hidden boolean not null default false,
  description text,
  family text,
  gender text,
  perfumer text,
  seasons text,
  notes_top text,
  notes_heart text,
  notes_base text,
  sillage int check (sillage between 1 and 5),
  longevity int check (longevity between 1 and 24),
  updated_at timestamptz not null default now()
);

create table maison_overrides (
  handle text primary key,
  hidden boolean not null default false,
  image text,
  logo text,
  updated_at timestamptz not null default now()
);

alter table product_overrides enable row level security;
alter table maison_overrides enable row level security;
create policy "lecture publique" on product_overrides for select using (true);
create policy "lecture publique" on maison_overrides for select using (true);
create policy "admin écrit" on product_overrides for all using (is_admin()) with check (is_admin());
create policy "admin écrit" on maison_overrides for all using (is_admin()) with check (is_admin());

-- Panier retrouvé sur tous les appareils du client
create table carts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  entries jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table carts enable row level security;
create policy "client lit son panier" on carts
  for select to authenticated using (user_id = auth.uid());
create policy "client crée son panier" on carts
  for insert to authenticated with check (user_id = auth.uid());
create policy "client modifie son panier" on carts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on carts from anon;
grant select, insert, update on carts to authenticated;

-- Alertes de sorties liées au compte
alter table launch_alerts add column user_id uuid references auth.users (id) on delete cascade;
create index on launch_alerts (user_id);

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
  insert into launch_alerts as a (launch_id, email, user_id)
    values (p_launch_id, lower(trim(p_email)), auth.uid())
    on conflict (launch_id, email) do update set user_id = coalesce(a.user_id, excluded.user_id);
end;
$$;

create function my_launch_alerts() returns setof uuid
language sql stable security definer set search_path = public as $$
  select a.launch_id from launch_alerts a where a.user_id = auth.uid()
$$;

create function remove_launch_alert(p_launch_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from launch_alerts a where a.launch_id = p_launch_id and a.user_id = auth.uid()
$$;

-- --- Administration : clients
create function admin_customers(p_search text)
returns table (
  user_id uuid, email text, first_name text, last_name text, phone text,
  created_at timestamptz, orders int, spent_cents int, points int, member_code text, is_admin boolean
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
           exists (select 1 from admins a where a.user_id = u.id)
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

-- --- Administration : équipe
create function admin_team()
returns table (user_id uuid, email text, created_at timestamptz, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  return query
    select a.user_id, u.email::text, a.created_at, a.user_id = auth.uid()
    from admins a join auth.users u on u.id = a.user_id
    order by a.created_at;
end;
$$;

create function admin_add_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'COMPTE_INTROUVABLE';
  end if;
  insert into admins (user_id) values (v_user) on conflict do nothing;
end;
$$;

create function admin_remove_admin(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  -- Personne ne se retire soi-même : la boutique garde toujours au moins un administrateur
  if p_user = auth.uid() then
    raise exception 'RETRAIT_DE_SOI';
  end if;
  delete from admins a where a.user_id = p_user;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'my_launch_alerts()',
    'remove_launch_alert(uuid)',
    'admin_customers(text)',
    'admin_team()',
    'admin_add_admin(text)',
    'admin_remove_admin(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
