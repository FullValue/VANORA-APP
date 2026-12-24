-- Imitation minimale de Supabase pour tester le moteur hors production
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
do $$ begin create role anon; create role authenticated; create role service_role; exception when duplicate_object then null; end $$;
create table admins (user_id uuid primary key);
create function is_admin() returns boolean language sql stable as $$ select exists (select 1 from admins where user_id = auth.uid()) $$;
create table notifications (id uuid primary key default gen_random_uuid(), audience text, user_id uuid, category text, title text, body text, target text, read_at timestamptz, created_at timestamptz default now());
create function member_code(p_user uuid) returns text language sql immutable as $$ select 'VM' || upper(substr(replace(p_user::text, '-', ''), 1, 10)) $$;
create table vip_overrides (user_id uuid primary key, status text);
create table settings (id int primary key default 1, vip_threshold_euros numeric);
create function vip_spent(p_user uuid) returns int language sql stable as $$ select 0 $$;

create table launches (id uuid primary key default gen_random_uuid(), title text, published boolean default false);
create table vip_events (id uuid primary key default gen_random_uuid(), title text, published boolean default true, starts_at timestamptz);
create table event_tickets (id uuid primary key default gen_random_uuid(), event_id uuid, user_id uuid, quantity int, status text);
