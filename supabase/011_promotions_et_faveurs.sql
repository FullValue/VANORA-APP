-- Promotions réglées par Vanora, demandes de faveur des clients, contrôle complet des visuels et textes.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 010_notifications.sql.

alter table notifications drop constraint notifications_category_check;
alter table notifications add constraint notifications_category_check check (category in (
  'commande', 'remboursement', 'reservation', 'fidelite', 'carte_cadeau', 'sortie', 'message', 'promotion', 'faveur'
));

-- --- Promotions : le pourcentage suffit, le serveur de paiement l'applique à toutes les contenances
create table product_promotions (
  handle text primary key,
  title text not null,
  percent numeric(8, 5) not null check (percent > 0 and percent < 100),
  active boolean not null default true,
  ends_at timestamptz,
  notified_count int not null default 0,
  notified_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table product_promotions enable row level security;
create policy "lecture publique" on product_promotions for select using (true);
create policy "admin écrit" on product_promotions for all using (is_admin()) with check (is_admin());

-- Dès qu'une promotion démarre ou s'améliore, chaque client qui a ce parfum en favori est prévenu
create function notify_promotion() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  if new.active and (new.ends_at is null or new.ends_at > now())
     and (
       -- Enregistrer une promotion existante passe aussi par ce cas : elle n'est pas nouvelle pour autant
       (tg_op = 'INSERT' and not exists (select 1 from product_promotions p where p.handle = new.handle))
       or (tg_op = 'UPDATE' and (not old.active or new.percent > old.percent))
     ) then
    insert into notifications (audience, user_id, category, title, body, target)
      select 'client', f.user_id, 'promotion',
             new.title || ' est à −' || round(new.percent) || ' %',
             'Le parfum que vous avez aimé est en promotion.',
             'product:' || new.handle
      from favorites f where f.handle = new.handle;
    get diagnostics v_count = row_count;
    new.notified_count := v_count;
    new.notified_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger product_promotions_notify before insert or update on product_promotions
  for each row execute function notify_promotion();

-- --- Demandes de faveur
create table favor_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  client_name text,
  client_email text,
  message text not null,
  products jsonb not null,
  status text not null default 'nouvelle' check (status in ('nouvelle', 'traitee')),
  reply text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index on favor_requests (created_at desc);
alter table favor_requests enable row level security;
create policy "admin lit" on favor_requests for select using (is_admin());

create function request_favor(p_message text, p_products jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user auth.users%rowtype;
  v_products jsonb;
  v_titles text;
  v_count int;
  v_name text;
begin
  select * into v_user from auth.users u where u.id = auth.uid();
  if not found then
    raise exception 'CONNEXION_REQUISE';
  end if;
  if coalesce(trim(p_message), '') = '' or length(p_message) > 1000 then
    raise exception 'MESSAGE_INVALIDE';
  end if;
  if (select count(*) from favor_requests r
      where r.user_id = v_user.id and r.created_at > now() - interval '1 day') >= 3 then
    raise exception 'TROP_DE_DEMANDES';
  end if;
  -- Seuls les parfums réellement en favori sont transmis
  select jsonb_agg(jsonb_build_object('handle', f.handle, 'title', left(p.value ->> 'title', 200))),
         string_agg(left(p.value ->> 'title', 200), ', '),
         count(*)
    into v_products, v_titles, v_count
    from jsonb_array_elements(p_products) p
    join favorites f on f.user_id = v_user.id and f.handle = p.value ->> 'handle';
  if coalesce(v_count, 0) = 0 then
    raise exception 'PAS_DE_FAVORIS';
  end if;
  v_name := nullif(trim(concat(v_user.raw_user_meta_data ->> 'first_name', ' ', v_user.raw_user_meta_data ->> 'last_name')), '');
  insert into favor_requests (user_id, client_name, client_email, message, products)
    values (v_user.id, v_name, v_user.email, trim(p_message), v_products);
  perform notify_client(v_user.id, 'faveur', 'Demande de faveur transmise',
    'VANORA a bien reçu votre demande pour ' || v_count || ' parfum' || case when v_count > 1 then 's' else '' end || '.', null);
  perform notify_team('faveur', 'Demande de faveur · ' || coalesce(v_name, v_user.email), v_titles, 'admin:Demandes de faveur');
end;
$$;

create function admin_answer_favor(p_id uuid, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if coalesce(trim(p_reply), '') = '' then
    raise exception 'MESSAGE_INVALIDE';
  end if;
  update favor_requests r
    set reply = trim(p_reply), status = 'traitee', replied_at = now()
    where r.id = p_id
    returning r.user_id into v_user;
  perform notify_client(v_user, 'faveur', 'VANORA a répondu à votre demande', trim(p_reply), null);
end;
$$;

-- --- Visuels et films : remplacer, masquer ou ajouter sans publier de mise à jour
create table visual_overrides (
  key text primary key check (key ~ '^(film|editorial):.+'),
  image text,
  video text,
  hidden boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table visual_overrides enable row level security;
create policy "lecture publique" on visual_overrides for select using (true);
create policy "admin écrit" on visual_overrides for all using (is_admin()) with check (is_admin());

alter table product_overrides add column featured_position int;
alter table maison_overrides add column position int;

-- Textes de l'accueil : laissés vides, ceux d'origine restent affichés
alter table settings
  add column home_explore_label text,
  add column home_advisor_label text,
  add column home_new_eyebrow text,
  add column home_promo_title text,
  add column home_maisons_title text,
  add column home_maisons_eyebrow text,
  add column home_maisons_subtitle text,
  add column home_gift_title text,
  add column home_advisor_title text,
  add column home_advisor_text text,
  add column home_launch_title text,
  add column home_experience_eyebrow text,
  add column home_experience_title text,
  add column home_journal_title text,
  add column vip_title text,
  add column onboarding_video text,
  add column feature_favors boolean not null default true,
  add column feature_promotions_home boolean not null default true;

do $$
declare
  f text;
begin
  execute 'revoke all on function notify_promotion() from public, anon, authenticated';
  foreach f in array array['request_favor(text, jsonb)', 'admin_answer_favor(uuid, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
