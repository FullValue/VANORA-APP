-- Notifications sur l'écran verrouillé, envois ciblés et flows automatiques.
-- À exécuter après 036_points_sur_promotions.sql. Peut être relancé sans risque.
-- Rien ne part tant qu'aucun flow n'est activé et qu'aucun message n'est envoyé depuis l'administration.

-- --- Téléphones inscrits et accord du client pour les offres
create table if not exists push_devices (
  token text primary key check (length(token) between 32 and 400),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create index if not exists push_devices_user on push_devices (user_id);

-- L'accord est daté : c'est la preuve demandée par la CNIL. Sans accord, aucune offre sur l'écran verrouillé.
create table if not exists push_consents (
  user_id uuid primary key references auth.users (id) on delete cascade,
  offers boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Adresse de la fonction d'envoi et secret partagé avec elle
create table if not exists push_config (
  id int primary key default 1 check (id = 1),
  function_url text not null,
  push_secret text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);
insert into push_config (function_url) values ('https://ccwtjmkejpcbeihnoynr.supabase.co/functions/v1/push')
  on conflict (id) do nothing;

alter table notifications add column if not exists marketing boolean not null default false;
alter table notifications add column if not exists source text;
alter table notifications add column if not exists push_state text check (push_state in ('attente', 'envoi', 'envoye', 'echec'));
create index if not exists notifications_push on notifications (created_at) where push_state = 'attente';
create index if not exists notifications_source on notifications (source) where source is not null;

-- --- Messages envoyés par l'équipe
create table if not exists notification_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 80),
  body text not null default '' check (length(body) <= 240),
  target text,
  audience jsonb not null default '{}'::jsonb,
  status text not null default 'programmee' check (status in ('programmee', 'envoyee', 'annulee')),
  send_at timestamptz not null default now(),
  sent_at timestamptz,
  recipients int not null default 0,
  created_by uuid,
  created_at timestamptz not null default now()
);

-- --- Flows : un déclencheur, des clients concernés, plusieurs messages à des moments différents
create table if not exists notification_flows (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  trigger text not null check (trigger in (
    'inscription', 'achat', 'inactif', 'presque_bon', 'bon_disponible', 'bon_expire', 'statut', 'cadeau', 'anniversaire'
  )),
  -- Statuts et filtres : même forme que pour un envoi (voir notif_match) ; vide : tous les clients
  audience jsonb not null default '{}'::jsonb,
  -- « Presque un bon » : nombre de points restants qui déclenche le flow
  points int not null default 50 check (points between 1 and 1000),
  enabled boolean not null default false,
  -- Seuls les événements survenus après l'activation comptent : allumer un flow n'écrit pas à tout l'historique
  enabled_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists notification_flow_steps (
  id uuid primary key default gen_random_uuid(),
  flow_id uuid not null references notification_flows (id) on delete cascade,
  position int not null default 0,
  -- Minutes après l'événement ; négatif : avant (expiration d'un bon, anniversaire)
  delay_minutes int not null default 0 check (delay_minutes between -525600 and 525600),
  title text not null check (length(trim(title)) between 1 and 80),
  body text not null default '' check (length(body) <= 240),
  target text
);
create index if not exists notification_flow_steps_flow on notification_flow_steps (flow_id, position);
-- Un même message n'est envoyé qu'une fois par client et par événement
create table if not exists notification_flow_sent (
  step_id uuid not null references notification_flow_steps (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  ref text not null,
  sent_at timestamptz not null default now(),
  primary key (step_id, user_id, ref)
);

do $$
declare t text;
begin
  foreach t in array array['push_devices', 'push_consents', 'push_config', 'notification_campaigns', 'notification_flows',
    'notification_flow_steps', 'notification_flow_sent'] loop
    -- Aucune règle d'accès : tout passe par les fonctions ci-dessous
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end $$;

-- --- L'app du client
create or replace function register_push(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'CONNEXION_REQUISE'; end if;
  -- Un téléphone suit le dernier compte connecté
  insert into push_devices (token, user_id, platform) values (p_token, auth.uid(), p_platform)
    on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, seen_at = now();
end $$;

create or replace function unregister_push(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from push_devices where token = p_token and user_id = auth.uid()
$$;

create or replace function my_push_offers() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select offers from push_consents where user_id = auth.uid()), false)
$$;

create or replace function set_my_push_offers(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'CONNEXION_REQUISE'; end if;
  insert into push_consents (user_id, offers) values (auth.uid(), p_on)
    on conflict (user_id) do update set offers = excluded.offers, updated_at = now();
end $$;

-- --- File d'envoi : chaque notification d'un client part aussi sur son téléphone, s'il l'a accepté
create or replace function push_mark() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.audience = 'client' and new.push_state is null
     and exists (select 1 from push_devices d where d.user_id = new.user_id)
     and (not new.marketing or exists (select 1 from push_consents c where c.user_id = new.user_id and c.offers)) then
    new.push_state := 'attente';
  end if;
  return new;
end $$;
drop trigger if exists notifications_push_mark on notifications;
create trigger notifications_push_mark before insert on notifications for each row execute function push_mark();

create or replace function push_wake() returns void
language plpgsql security definer set search_path = public as $$
declare c push_config;
begin
  select * into c from push_config where id = 1;
  perform net.http_post(
    url := c.function_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', c.push_secret)
  );
exception when others then
  -- Une commande ou un bon ne doit jamais échouer à cause d'une notification
  raise warning 'push: %', sqlerrm;
end $$;

create or replace function push_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from added where push_state = 'attente') then perform push_wake(); end if;
  return null;
end $$;
drop trigger if exists notifications_push_wake on notifications;
create trigger notifications_push_wake after insert on notifications
  referencing new table as added for each statement execute function push_after_insert();

-- La fonction « push » réserve un lot : une notification n'est jamais prise deux fois
create or replace function push_claim(p_limit int default 200)
returns table (id uuid, token text, platform text, title text, body text, target text, unread int)
language sql security definer set search_path = public as $$
  with lot as (
    select n.id from notifications n
    where n.push_state = 'attente' and n.created_at > now() - interval '1 day'
    order by n.created_at limit p_limit for update skip locked
  ), pris as (
    update notifications n set push_state = 'envoi' from lot where n.id = lot.id
    returning n.id, n.user_id, n.title, n.body, n.target
  )
  select p.id, d.token, d.platform, p.title, p.body, p.target,
    (select count(*)::int from notifications x where x.audience = 'client' and x.user_id = p.user_id and x.read_at is null)
  from pris p join push_devices d on d.user_id = p.user_id
$$;
create or replace function push_done(p_sent uuid[], p_failed uuid[], p_dead text[]) returns void
language sql security definer set search_path = public as $$
  update notifications set push_state = 'envoye' where id = any (p_sent);
  update notifications set push_state = 'echec' where id = any (p_failed) and not (id = any (p_sent));
  delete from push_devices where token = any (p_dead);
$$;

-- --- Texte personnalisé : {prenom} {statut} {points} {bon}
create or replace function notif_text(p_text text, p_user uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v text := p_text;
  v_tier text;
  r cercle_rules;
  v_first text;
begin
  if v is null or v !~ '\{[a-z]+\}' then return v; end if;
  select * into r from cercle_rules where id = 1;
  v_tier := cercle_tier(p_user);
  select nullif(trim(raw_user_meta_data ->> 'first_name'), '') into v_first from auth.users where id = p_user;
  -- Sans prénom, « Bonjour {prenom}, » devient « Bonjour, »
  v := case when v_first is null then regexp_replace(v, '\s*\{prenom\}', '', 'g') else replace(v, '{prenom}', v_first) end;
  v := replace(v, '{statut}', case v_tier when 'vip' then 'VIP' when 'silver' then 'Silver' else 'Bronze' end);
  v := replace(v, '{points}', ceil((r.tranche_cents - coalesce((select voucher_cents from cercle_members where user_id = p_user), 0)) / 100.0)::int::text);
  v := replace(v, '{bon}', round(cercle_voucher_value(v_tier) / 100.0)::int::text || ' €');
  return trim(v);
end $$;

-- --- À qui écrire
-- p : { "clients": [uuid…] }, ou { "tiers": ["silver"…], "mode": "toutes" | "une", "regles": [ { "type": …, … } ] }
-- Les achats viennent des commandes rattachées au compte ; un article entièrement retourné ne compte plus.
create or replace function notif_rule(p jsonb, p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_days int := (p ->> 'jours')::int;
  v_since timestamptz := case when v_days is null then '-infinity'::timestamptz else now() - make_interval(days => v_days) end;
begin
  case p ->> 'type'
    when 'achat_recent' then
      return exists (select 1 from cercle_lines l where l.user_id = p_user and l.returned_quantity < l.quantity and l.paid_at >= v_since);
    when 'sans_achat' then
      return (select max(l.paid_at) from cercle_lines l where l.user_id = p_user and l.returned_quantity < l.quantity) < v_since;
    when 'jamais_achete' then
      return not exists (select 1 from cercle_lines l where l.user_id = p_user and l.returned_quantity < l.quantity);
    when 'a_achete' then
      return exists (select 1 from cercle_lines l where l.user_id = p_user and l.returned_quantity < l.quantity
        and l.paid_at >= v_since and p -> 'variants' ? regexp_replace(l.variant_ref, '^.*/', ''));
    when 'pas_achete' then
      return not exists (select 1 from cercle_lines l where l.user_id = p_user and l.returned_quantity < l.quantity
        and l.paid_at >= v_since and p -> 'variants' ? regexp_replace(l.variant_ref, '^.*/', ''));
    when 'commandes' then
      return (select count(distinct l.order_ref) from cercle_lines l where l.user_id = p_user and l.returned_quantity < l.quantity and l.paid_at >= v_since)
        >= coalesce((p ->> 'min')::int, 1);
    when 'depense' then
      return (select coalesce(sum(cercle_kept(l.net_cents, l.quantity, l.returned_quantity)), 0) from cercle_lines l
        where l.user_id = p_user and l.reason not in ('PORT', 'CARTE_CADEAU') and l.paid_at >= v_since) >= coalesce((p ->> 'min')::numeric, 0) * 100;
    when 'canal' then
      return exists (select 1 from cercle_lines l where l.user_id = p_user and l.returned_quantity < l.quantity and l.channel = p ->> 'canal' and l.paid_at >= v_since);
    when 'inscrit' then
      return exists (select 1 from auth.users u where u.id = p_user and u.created_at >= v_since);
    when 'bon' then
      return exists (select 1 from cercle_vouchers v where v.user_id = p_user and v.status = 'disponible' and v.expires_at > now());
    when 'cadeau' then
      return exists (select 1 from cercle_gift_rights g where g.user_id = p_user and g.status = 'ouvert');
    when 'anniversaire' then
      return exists (select 1 from cercle_members m where m.user_id = p_user and m.birth_month = extract(month from now() at time zone 'Europe/Paris')::int);
    when 'presque_bon' then
      return exists (select 1 from cercle_members m, cercle_rules r where m.user_id = p_user and r.id = 1
        and m.voucher_cents >= r.tranche_cents - coalesce((p ->> 'min')::int, 50) * 100);
    else
      -- Un filtre inconnu n'élargit jamais l'envoi
      raise exception 'FILTRE_INCONNU';
  end case;
end $$;

create or replace function notif_match(p jsonb, p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_rules jsonb := coalesce(p -> 'regles', '[]'::jsonb);
  v_rule jsonb;
  v_any boolean := coalesce(p ->> 'mode', 'toutes') = 'une';
  v_ok boolean;
begin
  if jsonb_typeof(p -> 'clients') = 'array' then return p -> 'clients' ? p_user::text; end if;
  if coalesce(jsonb_array_length(p -> 'tiers'), 0) > 0 and not (p -> 'tiers' ? cercle_tier(p_user)) then return false; end if;
  if jsonb_array_length(v_rules) = 0 then return true; end if;
  for v_rule in select * from jsonb_array_elements(v_rules) loop
    v_ok := coalesce(notif_rule(v_rule, p_user), false);
    if v_ok = v_any then return v_any; end if;
  end loop;
  return not v_any;
end $$;

create or replace function notification_audience(p jsonb) returns setof uuid
language sql stable security definer set search_path = public as $$
  select u.id from auth.users u where notif_match(p, u.id)
$$;

-- --- Événements suivis par les flows : qui, quoi, et l'instant de départ
create or replace function flow_events(p_trigger text, p_points int)
returns table (user_id uuid, ref text, anchor timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  case p_trigger
    when 'inscription' then
      return query select u.id, 'compte'::text, u.created_at from auth.users u;
    when 'achat' then
      return query select l.user_id, l.order_ref, min(l.paid_at) from cercle_lines l
        group by l.user_id, l.order_ref having bool_or(l.returned_quantity < l.quantity);
    when 'inactif' then
      -- Un nouvel achat déplace le départ : les messages suivants s'arrêtent d'eux-mêmes
      return query select l.user_id, max(l.paid_at)::text, max(l.paid_at) from cercle_lines l group by l.user_id;
    when 'presque_bon' then
      return query select m.user_id, 'bon-' || (select count(*) from cercle_vouchers v where v.user_id = m.user_id), m.updated_at
        from cercle_members m, cercle_rules r where r.id = 1 and m.voucher_cents >= r.tranche_cents - p_points * 100;
    when 'bon_disponible' then
      return query select v.user_id, v.id::text, v.issued_at from cercle_vouchers v where v.status = 'disponible' and v.expires_at > now();
    when 'bon_expire' then
      return query select v.user_id, v.id::text, v.expires_at - interval '14 hours' from cercle_vouchers v where v.status = 'disponible' and v.expires_at > now();
    when 'statut' then
      return query select g.user_id, g.id::text, g.granted_at from cercle_tier_grants g where g.revoked_at is null and g.until > now();
    when 'cadeau' then
      return query select g.user_id, g.id::text || g.opened_at::text, g.opened_at from cercle_gift_rights g where g.status = 'ouvert';
    when 'anniversaire' then
      -- L'année passée, celle-ci et la prochaine : un message peut partir avant ou après le jour même
      return query select m.user_id, y.y::text,
          (make_date(y.y, m.birth_month, 1) + (least(m.birth_day, extract(day from make_date(y.y, m.birth_month, 1) + interval '1 month - 1 day')::int) - 1))::timestamp
            at time zone 'Europe/Paris' + interval '10 hours'
        from cercle_members m, generate_series(extract(year from now())::int - 1, extract(year from now())::int + 1) y(y)
        where m.birth_day is not null and m.birth_month is not null;
  end case;
end $$;

create or replace function flows_run(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare
  f record;
  v_hour int := extract(hour from p_now at time zone 'Europe/Paris')::int;
  v_n int := 0;
  v_total int := 0;
begin
  -- Jamais la nuit : ce qui tombe entre 20 h et 9 h part le matin
  if v_hour < 9 or v_hour >= 20 then return 0; end if;
  if not exists (select 1 from cercle_rules where id = 1 and enabled) then return 0; end if;
  for f in
    select s.id as step, s.title, s.body, s.target, s.delay_minutes, w.id as flow, w.trigger, w.audience, w.points, w.enabled_at
    from notification_flows w join notification_flow_steps s on s.flow_id = w.id
    where w.enabled order by w.created_at, s.position
  loop
    with prets as (
      select e.user_id, e.ref from flow_events(f.trigger, f.points) e
      where e.anchor + make_interval(mins => f.delay_minutes) <= p_now
        -- Ni l'historique d'avant l'activation, ni un message en retard de plus de deux jours
        and e.anchor + make_interval(mins => f.delay_minutes) > greatest(f.enabled_at, p_now - interval '2 days')
        -- Un achat, un bon ou un statut d'avant l'activation ne déclenche rien ; une échéance à venir, si
        and (e.anchor > f.enabled_at or f.trigger in ('inactif', 'bon_expire', 'anniversaire'))
        and notif_match(f.audience, e.user_id)
    ), nouveaux as (
      insert into notification_flow_sent (step_id, user_id, ref) select f.step, p.user_id, p.ref from prets p
      on conflict do nothing returning user_id
    )
    insert into notifications (audience, user_id, category, title, body, target, marketing, source)
      select 'client', n.user_id, 'message', notif_text(f.title, n.user_id), nullif(notif_text(f.body, n.user_id), ''), f.target, true, 'flow:' || f.step
      from nouveaux n;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end $$;

create or replace function campaigns_run() returns int
language plpgsql security definer set search_path = public as $$
declare
  c notification_campaigns;
  v_n int;
  v_total int := 0;
begin
  for c in select * from notification_campaigns where status = 'programmee' and send_at <= now() for update skip locked loop
    insert into notifications (audience, user_id, category, title, body, target, marketing, source)
      select 'client', u, 'message', notif_text(c.title, u), nullif(notif_text(c.body, u), ''), c.target, true, 'envoi:' || c.id
      from notification_audience(c.audience) u;
    get diagnostics v_n = row_count;
    update notification_campaigns set status = 'envoyee', sent_at = now(), recipients = v_n where id = c.id;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end $$;

create or replace function notifications_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform campaigns_run();
  perform flows_run();
  if exists (select 1 from notifications where push_state = 'attente' and created_at between now() - interval '1 day' and now() - interval '3 minutes') then
    perform push_wake();
  end if;
end $$;

-- --- Administration
create or replace function admin_audience_count(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  return (
    select jsonb_build_object(
      'clients', count(*),
      'telephones', count(*) filter (where exists (select 1 from push_devices d where d.user_id = u)
        and exists (select 1 from push_consents c where c.user_id = u and c.offers))
    ) from notification_audience(p) u
  );
end $$;

create or replace function admin_campaigns() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(c) - 'created_by' || jsonb_build_object(
      'lus', (select count(*) from notifications n where n.source = 'envoi:' || c.id and n.read_at is not null),
      'recus', (select count(*) from notifications n where n.source = 'envoi:' || c.id and n.push_state = 'envoye')
    ) order by c.send_at desc)
    from (select * from notification_campaigns order by send_at desc limit 60) c
  ), '[]'::jsonb);
end $$;

-- send_at absent : part tout de suite
create or replace function admin_send_campaign(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_at timestamptz := coalesce((p ->> 'send_at')::timestamptz, now());
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  if coalesce(trim(p ->> 'title'), '') = '' then raise exception 'MESSAGE_INVALIDE'; end if;
  insert into notification_campaigns (title, body, target, audience, send_at, created_by)
    values (trim(p ->> 'title'), coalesce(trim(p ->> 'body'), ''), nullif(p ->> 'target', ''), coalesce(p -> 'audience', '{}'::jsonb), v_at, auth.uid())
    returning id into v_id;
  if v_at <= now() then perform campaigns_run(); end if;
  return (select to_jsonb(c) - 'created_by' from notification_campaigns c where c.id = v_id);
end $$;

create or replace function admin_cancel_campaign(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  update notification_campaigns set status = 'annulee' where id = p_id and status = 'programmee';
  if not found then raise exception 'ENVOI_DEJA_PARTI'; end if;
end $$;

-- Essai : le message n'arrive que chez la personne qui l'écrit
create or replace function admin_test_notification(p_title text, p_body text, p_target text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  insert into notifications (audience, user_id, category, title, body, target)
    values ('client', auth.uid(), 'message', notif_text(p_title, auth.uid()), nullif(notif_text(p_body, auth.uid()), ''), nullif(p_target, ''));
end $$;

create or replace function admin_flows() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(f) || jsonb_build_object('steps', coalesce((
      select jsonb_agg(to_jsonb(s) || jsonb_build_object(
        'envoyes', (select count(*) from notification_flow_sent x where x.step_id = s.id),
        'lus', (select count(*) from notifications n where n.source = 'flow:' || s.id and n.read_at is not null)
      ) order by s.position)
      from notification_flow_steps s where s.flow_id = f.id), '[]'::jsonb)) order by f.created_at)
    from notification_flows f
  ), '[]'::jsonb);
end $$;

create or replace function admin_save_flow(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_steps jsonb := coalesce(p -> 'steps', '[]'::jsonb);
  v_step jsonb;
  v_step_id uuid;
  v_keep uuid[] := '{}';
  i int := 0;
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  if coalesce(trim(p ->> 'name'), '') = '' or jsonb_array_length(v_steps) = 0 then raise exception 'FLOW_INCOMPLET'; end if;
  if jsonb_array_length(v_steps) > 12 then raise exception 'FLOW_TROP_LONG'; end if;
  perform notif_match(p -> 'audience' || '{"mode": "toutes"}', auth.uid());
  if v_id is null then
    insert into notification_flows (name, trigger, audience, points)
      values (trim(p ->> 'name'), p ->> 'trigger', coalesce(p -> 'audience', '{}'::jsonb), coalesce((p ->> 'points')::int, 50))
      returning id into v_id;
  else
    -- Changer de déclencheur repart d'aujourd'hui : l'historique du nouveau ne compte pas
    update notification_flows set name = trim(p ->> 'name'),
        enabled_at = case when trigger is distinct from p ->> 'trigger' and enabled then now() else enabled_at end,
        trigger = p ->> 'trigger', audience = coalesce(p -> 'audience', '{}'::jsonb),
        points = coalesce((p ->> 'points')::int, 50)
      where id = v_id;
    if not found then raise exception 'FLOW_INTROUVABLE'; end if;
  end if;
  for v_step in select * from jsonb_array_elements(v_steps) loop
    if coalesce(trim(v_step ->> 'title'), '') = '' then raise exception 'FLOW_INCOMPLET'; end if;
    v_step_id := null;
    -- Un message gardé conserve son identifiant, donc la liste de ceux qui l'ont déjà reçu
    update notification_flow_steps set position = i, delay_minutes = (v_step ->> 'delay_minutes')::int, title = trim(v_step ->> 'title'),
        body = coalesce(trim(v_step ->> 'body'), ''), target = nullif(v_step ->> 'target', '')
      where id = (v_step ->> 'id')::uuid and flow_id = v_id returning id into v_step_id;
    if v_step_id is null then
      insert into notification_flow_steps (flow_id, position, delay_minutes, title, body, target)
        values (v_id, i, (v_step ->> 'delay_minutes')::int, trim(v_step ->> 'title'), coalesce(trim(v_step ->> 'body'), ''), nullif(v_step ->> 'target', ''))
        returning id into v_step_id;
    end if;
    v_keep := v_keep || v_step_id;
    i := i + 1;
  end loop;
  delete from notification_flow_steps where flow_id = v_id and not (id = any (v_keep));
  return v_id;
end $$;

create or replace function admin_toggle_flow(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  update notification_flows set enabled = p_on, enabled_at = case when p_on then now() end where id = p_id and enabled is distinct from p_on;
end $$;

create or replace function admin_delete_flow(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  delete from notification_flows where id = p_id;
end $$;

-- --- Droits
do $$
declare f text;
begin
  foreach f in array array['push_mark()', 'push_wake()', 'push_after_insert()', 'push_claim(int)', 'push_done(uuid[],uuid[],text[])',
    'notif_text(text,uuid)', 'notif_rule(jsonb,uuid)', 'notif_match(jsonb,uuid)', 'notification_audience(jsonb)', 'flow_events(text,int)', 'flows_run(timestamptz)', 'campaigns_run()', 'notifications_tick()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['push_claim(int)', 'push_done(uuid[],uuid[],text[])'] loop
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array['register_push(text,text)', 'unregister_push(text)', 'my_push_offers()', 'set_my_push_offers(boolean)',
    'admin_audience_count(jsonb)', 'admin_campaigns()', 'admin_send_campaign(jsonb)', 'admin_cancel_campaign(uuid)',
    'admin_test_notification(text,text,text)', 'admin_flows()', 'admin_save_flow(jsonb)', 'admin_toggle_flow(uuid,boolean)', 'admin_delete_flow(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- --- Modèles prêts à relire : tous éteints
insert into notification_flows (id, name, trigger, points) values
  ('f1000000-0000-4000-8000-000000000001', 'Bienvenue', 'inscription', 50),
  ('f1000000-0000-4000-8000-000000000002', 'Presque un bon', 'presque_bon', 50),
  ('f1000000-0000-4000-8000-000000000003', 'Bon qui expire', 'bon_expire', 50),
  ('f1000000-0000-4000-8000-000000000004', 'On ne vous voit plus', 'inactif', 50),
  ('f1000000-0000-4000-8000-000000000005', 'Cadeau à choisir', 'cadeau', 50)
  on conflict (id) do nothing;
insert into notification_flow_steps (flow_id, position, delay_minutes, title, body, target)
select v.* from (values
  ('f1000000-0000-4000-8000-000000000001'::uuid, 0, 60, 'Bienvenue chez VANORA', 'Bonjour {prenom}, votre carte du Cercle vous attend dans l’app.', 'screen:loyalty'),
  ('f1000000-0000-4000-8000-000000000001'::uuid, 1, 4320, 'Trouvez votre parfum', 'Quelques questions suffisent pour découvrir ceux qui vous ressemblent.', 'screen:ai'),
  ('f1000000-0000-4000-8000-000000000002'::uuid, 0, 1440, 'Plus que {points} points', 'Votre bon de {bon} est tout près, {prenom}.', 'screen:loyalty'),
  ('f1000000-0000-4000-8000-000000000003'::uuid, 0, -43200, 'Votre bon expire dans un mois', 'Pensez à l’utiliser, en boutique ou dans l’app.', 'screen:loyalty'),
  ('f1000000-0000-4000-8000-000000000003'::uuid, 1, -4320, 'Plus que trois jours', 'Votre bon arrive à sa date limite.', 'screen:loyalty'),
  ('f1000000-0000-4000-8000-000000000004'::uuid, 0, 86400, 'De nouveaux parfums vous attendent', 'Venez les découvrir, {prenom}.', 'screen:shop'),
  ('f1000000-0000-4000-8000-000000000005'::uuid, 0, 4320, 'Votre cadeau {statut} vous attend', 'Choisissez-le dans votre carte du Cercle.', 'screen:loyalty')
) v(flow_id, position, delay_minutes, title, body, target)
where not exists (select 1 from notification_flow_steps s where s.flow_id = v.flow_id);

-- --- Toutes les cinq minutes
do $$
begin
  begin perform cron.unschedule('notifications-tick'); exception when others then null; end;
  perform cron.schedule('notifications-tick', '*/5 * * * *', 'select notifications_tick()');
exception when others then
  raise notice 'pg_cron indisponible : les envois programmés et les flows ne partiront pas tout seuls';
end $$;
