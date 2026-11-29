-- Carte de fidélité dans Apple Wallet et Google Wallet.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 014_puis_016_a_executer.sql.
-- La fonction serveur « wallet » fabrique les cartes ; ce fichier garde la trace des cartes
-- installées et prévient la fonction dès que les points d'un client changent.

create extension if not exists pg_net;

-- Réglages visibles dans l'admin (la table settings est lisible par tous : aucun secret ici)
alter table settings
  add column wallet_enabled boolean not null default false,
  add column wallet_background text check (wallet_background ~ '^#[0-9A-Fa-f]{6}$'),
  add column wallet_foreground text check (wallet_foreground ~ '^#[0-9A-Fa-f]{6}$'),
  add column wallet_label text check (wallet_label ~ '^#[0-9A-Fa-f]{6}$'),
  add column wallet_back_text text;

-- Une carte par client. Le jeton sert à Apple et Google pour relire la carte, et au lien de téléchargement
create table wallet_passes (
  serial text primary key default replace(gen_random_uuid()::text, '-', ''),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  auth_token text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  google_saved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Les iPhone où la carte est installée, pour leur envoyer les mises à jour
create table wallet_devices (
  device_id text not null,
  serial text not null references wallet_passes (serial) on delete cascade,
  push_token text not null,
  created_at timestamptz not null default now(),
  primary key (device_id, serial)
);
create index on wallet_devices (serial);

-- Adresse de la fonction et secret partagé avec elle. Personne ne lit cette table depuis l'app
create table wallet_config (
  id int primary key default 1 check (id = 1),
  function_url text not null,
  push_secret text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);
insert into wallet_config (function_url)
  values ('https://ccwtjmkejpcbeihnoynr.supabase.co/functions/v1/wallet');

alter table wallet_passes enable row level security;
alter table wallet_devices enable row level security;
alter table wallet_config enable row level security;
create policy "admin lit" on wallet_passes for select using (is_admin());

-- Prévient la fonction : elle date la carte et envoie la mise à jour aux téléphones
create function wallet_push(p_user uuid, p_all boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_config wallet_config;
begin
  if not p_all and not exists (select 1 from wallet_passes w where w.user_id = p_user) then
    return;
  end if;
  if p_all then
    update wallet_passes set updated_at = now();
  else
    update wallet_passes set updated_at = now() where user_id = p_user;
  end if;
  select * into v_config from wallet_config where id = 1;
  perform net.http_post(
    url := v_config.function_url || '/push',
    body := jsonb_build_object('user_id', p_user, 'all', p_all),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-wallet-secret', v_config.push_secret)
  );
end;
$$;
revoke all on function wallet_push(uuid, boolean) from public, anon, authenticated;

-- Chaque mouvement de points passe par une notification « fidelite » ; une commande annulée par « commande »
create function wallet_on_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.audience = 'client' and new.user_id is not null and new.category in ('fidelite', 'commande', 'vip') then
    perform wallet_push(new.user_id);
  end if;
  return new;
end;
$$;
create trigger notifications_wallet after insert on notifications
  for each row execute function wallet_on_notification();

-- Couleurs ou texte changés dans l'admin : toutes les cartes se mettent à jour
create function wallet_on_settings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.wallet_background, new.wallet_foreground, new.wallet_label, new.wallet_back_text,
      new.loyalty_intro, new.shop_name, new.address, new.phone, new.email, new.opening_hours)
     is distinct from
     (old.wallet_background, old.wallet_foreground, old.wallet_label, old.wallet_back_text,
      old.loyalty_intro, old.shop_name, old.address, old.phone, old.email, old.opening_hours) then
    perform wallet_push(null, true);
  end if;
  return new;
end;
$$;
create trigger settings_wallet after update on settings
  for each row execute function wallet_on_settings();

-- Une récompense ajoutée ou modifiée change « la prochaine récompense » affichée sur les cartes
create function wallet_on_rewards() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform wallet_push(null, true);
  return null;
end;
$$;
create trigger rewards_wallet after insert or update or delete on rewards
  for each statement execute function wallet_on_rewards();

-- Tout ce qu'affiche la carte d'un client, lu par la fonction serveur seulement
create function wallet_card_data(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'points', greatest(loyalty_balance(u.id), 0),
    'member_code', member_code(u.id),
    'vip', is_vip(u.id),
    'name', nullif(trim(concat(u.raw_user_meta_data ->> 'first_name', ' ', u.raw_user_meta_data ->> 'last_name')), ''),
    'next_reward', (
      select jsonb_build_object('title', r.title, 'points', r.points)
      from rewards r
      where r.published and r.points is not null and r.points > greatest(loyalty_balance(u.id), 0)
      order by r.points
      limit 1
    )
  )
  from auth.users u
  where u.id = p_user
$$;

do $$
begin
  execute 'revoke all on function wallet_card_data(uuid) from public, anon, authenticated';
  execute 'grant execute on function wallet_card_data(uuid) to service_role';
  execute 'revoke all on function wallet_on_notification() from public, anon, authenticated';
  execute 'revoke all on function wallet_on_settings() from public, anon, authenticated';
  execute 'revoke all on function wallet_on_rewards() from public, anon, authenticated';
end;
$$;
