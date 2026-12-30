-- Complète cercle_stub_supabase.sql avec ce que 034 attend de 006 et 033
create schema net;
create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$ select 1::bigint $$;
alter table settings add column loyalty_enabled boolean default false, add column loyalty_points_per_euro numeric, add column store_points_enabled boolean default false;
insert into settings (id) values (1);
create table loyalty_adjustments (id uuid primary key default gen_random_uuid(), user_id uuid, points int check (points <> 0), note text);
create function gift_code_clean(p_code text) returns text language sql immutable as $$ select upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')) $$;
create function cercle_is_open() returns boolean language sql stable as $$ select coalesce((select enabled and live_since is not null and live_since <= now() from cercle_rules where id = 1), false) $$;
