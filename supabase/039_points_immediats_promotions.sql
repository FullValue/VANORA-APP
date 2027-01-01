-- Points crédités dès l'achat, ajout et retrait de points à la main, points suspendus pendant un retour Shopify,
-- paliers réglables et promotions créées depuis l'administration.
-- Décisions du 1er janvier 2027 : plus de délai de 14 jours ; pendant un retour, seuls les points des articles retournés
-- sont suspendus. Ils reviennent si le retour est refusé ou annulé, et sont repris au remboursement.
-- À exécuter après 038_carte_wallet_cercle.sql. Peut être relancé sans risque ; à relancer si 032 est exécuté de nouveau.

-- --- 0. Paliers et avantages ajoutés par l'équipe
-- Bronze, Silver et VIP restent les trois statuts de base : ils ouvrent la sélection VIP, les avant-premières et la carte Wallet.
-- Un palier ajouté se place entre eux, ou au-dessus du VIP, selon ses points : il garde les droits du statut qui le précède
-- et remplace ses montants (bon, anniversaire, échantillons) par les siens.
create table if not exists cercle_steps (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 14),
  points_cents int not null check (points_cents > 0),
  days int not null default 0 check (days >= 0),
  voucher_cents int not null check (voucher_cents > 0),
  birthday int not null check (birthday between 0 and 90),
  samples int not null check (samples >= 0),
  -- Métal de la plaque, choisi par l'équipe : sans effet sur les droits
  look text not null default 'vip' check (look in ('bronze', 'silver', 'vip')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Palier ajouté atteint : garanti douze mois, comme Silver et VIP
create table if not exists cercle_step_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  step_id uuid not null references cercle_steps (id) on delete cascade,
  granted_at timestamptz not null default now(),
  until timestamptz not null,
  order_ref text,
  revoked_at timestamptz
);
create index if not exists cercle_step_grants_user on cercle_step_grants (user_id);
-- Avantage libre, affiché au client sur son palier. tier : bronze, silver, vip ou l'identifiant d'un palier ajouté
create table if not exists cercle_perks (
  id uuid primary key default gen_random_uuid(),
  tier text not null,
  title text not null check (length(trim(title)) between 1 and 60),
  detail text check (length(detail) <= 24),
  -- Les paliers au-dessus en profitent aussi
  above boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now()
);
-- Un cadeau peut être rattaché à Bronze (au premier achat) ou à un palier ajouté
do $$
declare t text;
begin
  foreach t in array array['cercle_gifts', 'cercle_gift_rights', 'cercle_perks'] loop
    execute format('alter table %I drop constraint if exists %I', t, t || '_tier_check');
    execute format('alter table %I add constraint %I check (tier in (''bronze'', ''silver'', ''vip'') or tier ~ ''^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'')', t, t || '_tier_check');
  end loop;
  foreach t in array array['cercle_steps', 'cercle_step_grants', 'cercle_perks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists "admin lit" on %I', t);
    execute format('create policy "admin lit" on %I for select using (is_admin())', t);
  end loop;
  -- Les paliers passent par admin_cercle_save_paliers, qui contrôle l'ensemble ; les avantages s'écrivent directement
  grant insert, update, delete on cercle_perks to authenticated;
  drop policy if exists "admin modifie" on cercle_perks;
  create policy "admin modifie" on cercle_perks for all using (is_admin()) with check (is_admin());
  foreach t in array array['cercle_steps', 'cercle_perks'] loop
    execute format('drop trigger if exists %I on %I', t || '_journal', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function cercle_audit_trigger()', t || '_journal', t);
  end loop;
end $$;

-- Palier ajouté actif : le plus haut atteint, ou encore garanti, au-dessus du statut de base du membre
create or replace function cercle_step_at(p_user uuid, p_status int, p_days int, p_tier text) returns cercle_steps
language sql stable security definer set search_path = public as $$
  select s from cercle_steps s, cercle_rules r
  where r.id = 1 and s.active
    and s.points_cents > case p_tier when 'vip' then r.vip_cents when 'silver' then r.silver_cents else 0 end
    and (
      (p_status >= s.points_cents and p_days >= greatest(s.days, case when s.points_cents >= r.vip_cents then r.vip_days else 0 end))
      or exists (select 1 from cercle_step_grants g where g.user_id = p_user and g.step_id = s.id and g.revoked_at is null and g.until > now())
    )
  order by s.points_cents desc limit 1
$$;
-- Ce que le membre reçoit aujourd'hui : son palier, son bon, son anniversaire et ses échantillons
create or replace function cercle_level(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r cercle_rules;
  w record;
  s cercle_steps;
  v_tier text := cercle_tier(p_user);
begin
  select * into r from cercle_rules where id = 1;
  select * into w from cercle_window(p_user, now());
  s := cercle_step_at(p_user, w.status_cents, w.days, v_tier);
  return jsonb_build_object(
    'tier', v_tier, 'step', s.id,
    'name', coalesce(s.name, case v_tier when 'vip' then 'VIP' when 'silver' then 'Silver' else 'Bronze' end),
    'voucher_cents', coalesce(s.voucher_cents, cercle_voucher_value(v_tier)),
    'birthday', coalesce(s.birthday, case v_tier when 'vip' then r.birthday_vip when 'silver' then r.birthday_silver else r.birthday_bronze end),
    'samples', coalesce(s.samples, case v_tier when 'vip' then r.samples_vip when 'silver' then r.samples_silver else r.samples_bronze end));
end $$;
revoke all on function cercle_step_at(uuid, int, int, text) from public, anon, authenticated;
revoke all on function cercle_level(uuid) from public, anon, authenticated;
grant execute on function cercle_level(uuid) to service_role;

-- Droit à un cadeau : une seule fois par membre et par palier ; un droit annulé avant remise se rouvre
create or replace function cercle_open_gift(p_user uuid, p_tier text, p_order text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into cercle_gift_rights (user_id, tier, order_ref) values (p_user, p_tier, p_order)
    on conflict (user_id, tier) do update
      set status = 'ouvert', order_ref = excluded.order_ref, opened_at = now(),
          gift_id = null, gift_title = null, delivery = null, chosen_at = null
      where cercle_gift_rights.status = 'annule';
  return found;
end $$;
revoke all on function cercle_open_gift(uuid, text, text) from public, anon, authenticated;

-- Nouveau rang : garanti douze mois, et un cadeau au premier passage (Silver et VIP comme en 032, puis les paliers ajoutés)
create or replace function cercle_reach(p_user uuid, p_status int, p_days int, p_order text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_computed text := cercle_tier_of(p_status, p_days);
  v_tier text;
  v_gift boolean;
  s cercle_steps;
begin
  foreach v_tier in array array['silver', 'vip'] loop
    continue when cercle_rank(v_computed) < cercle_rank(v_tier);
    if not exists (
      select 1 from cercle_tier_grants g
      where g.user_id = p_user and g.tier = v_tier and g.revoked_at is null and g.until > now()
    ) then
      insert into cercle_tier_grants (user_id, tier, until, order_ref)
        values (p_user, v_tier, now() + interval '12 months', p_order);
    end if;
    if cercle_open_gift(p_user, v_tier, p_order) then
      perform cercle_notify(
        p_user,
        case v_tier when 'vip' then 'Bienvenue dans le Cercle VIP' else 'Bienvenue dans le Cercle Silver' end,
        'Pour célébrer votre nouveau statut, choisissez votre cadeau dans la sélection qui vous est réservée.'
      );
    end if;
  end loop;
  -- Cadeau Bronze : au premier achat, seulement si l'équipe en propose un
  if v_computed = 'bronze' and p_status > 0 and cercle_granted(p_user) = 'bronze'
    and exists (select 1 from cercle_gifts where tier = 'bronze' and active and stock_boutique + stock_colis > 0) then
    if cercle_open_gift(p_user, 'bronze', p_order) then
      perform cercle_notify(p_user, 'Un cadeau vous attend', 'Pour votre premier achat dans le Cercle, choisissez votre cadeau sur votre carte.');
    end if;
  end if;
  for s in
    select x.* from cercle_steps x, cercle_rules r
    where r.id = 1 and x.active and p_status >= x.points_cents
      and p_days >= greatest(x.days, case when x.points_cents >= r.vip_cents then r.vip_days else 0 end)
    order by x.points_cents
  loop
    continue when exists (
      select 1 from cercle_step_grants g where g.user_id = p_user and g.step_id = s.id and g.revoked_at is null and g.until > now()
    );
    insert into cercle_step_grants (user_id, step_id, until, order_ref) values (p_user, s.id, now() + interval '12 months', p_order);
    v_gift := exists (select 1 from cercle_gifts where tier = s.id::text and active) and cercle_open_gift(p_user, s.id::text, p_order);
    perform cercle_notify(p_user, 'Bienvenue au palier ' || s.name,
      case when v_gift then 'Pour célébrer votre nouveau statut, choisissez votre cadeau dans la sélection qui vous est réservée.'
        else 'Vos nouveaux avantages vous attendent sur votre carte.' end);
  end loop;
end;
$$;

-- Paliers ajoutés perdus par un retour (p_order) ou un retrait de points (p_before : points d'avant) : garantie et cadeau non remis tombent
create or replace function cercle_steps_drop(p_user uuid, p_order text, p_before int) returns void
language plpgsql security definer set search_path = public as $$
declare
  g record;
  w record;
  v cercle_gift_rights;
begin
  for g in
    select x.id, x.granted_at, s.id as step, s.name, s.points_cents, s.days from cercle_step_grants x join cercle_steps s on s.id = x.step_id
    where x.user_id = p_user and x.revoked_at is null and x.until > now()
      and case when p_order is null then s.points_cents <= p_before else x.order_ref = p_order end
  loop
    if p_order is null then
      select * into w from cercle_window(p_user, now());
    else
      -- Les points en pause pour un autre retour ne font pas perdre le palier
      select * into w from cercle_window(p_user, g.granted_at, null, false);
    end if;
    continue when w.status_cents >= g.points_cents and (p_order is null or w.days >= g.days);
    update cercle_step_grants set revoked_at = now() where id = g.id;
    select * into v from cercle_gift_rights where user_id = p_user and tier = g.step::text for update;
    if found and v.status = 'remis' and p_order is not null then
      perform cercle_alert(p_user, p_order, 'cadeau_deja_remis',
        'Retour sur la commande ' || p_order || ' : le cadeau ' || g.name || ' a déjà été remis. Le membre n''est pas débité.');
    elsif found and v.status in ('ouvert', 'choisi') then
      update cercle_gifts set
        stock_boutique = stock_boutique + case when v.delivery = 'boutique' then 1 else 0 end,
        stock_colis = stock_colis + case when v.delivery = 'colis' then 1 else 0 end
        where id = v.gift_id and v.status = 'choisi';
      update cercle_gift_rights set status = 'annule' where id = v.id;
    end if;
  end loop;
end $$;
revoke all on function cercle_steps_drop(uuid, text, int) from public, anon, authenticated;

-- Offre anniversaire au taux du palier (reste identique à 032)
create or replace function cercle_open_birthday(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  m cercle_members;
  v_today date := cercle_day(now());
  v_year int;
  v_day date;
  v_tier text;
  v_rate int;
begin
  select * into r from cercle_rules where id = 1;
  select * into m from cercle_members where user_id = p_user;
  if m.birth_day is null or m.birth_month is null then
    return;
  end if;
  foreach v_year in array array[extract(year from v_today)::int - 1, extract(year from v_today)::int] loop
    -- 29 février : le 28 les années ordinaires
    v_day := make_date(v_year, m.birth_month, 1)
      + (least(m.birth_day, extract(day from (make_date(v_year, m.birth_month, 1) + interval '1 month - 1 day'))::int) - 1);
    continue when v_today < v_day or v_today > v_day + (r.birthday_days - 1);
    continue when exists (select 1 from cercle_birthdays b where b.user_id = p_user and b.year = v_year);
    continue when not exists (
      select 1 from cercle_lines l
      where l.user_id = p_user and l.state = 'valide' and l.validated_at > now() - interval '12 months'
    );
    v_tier := cercle_tier(p_user);
    v_rate := (cercle_level(p_user) ->> 'birthday')::int;
    continue when v_rate <= 0;
    insert into cercle_birthdays (user_id, year, rate, tier, starts_at, ends_at, code)
      values (
        p_user, v_year, v_rate, v_tier,
        (v_day::timestamp at time zone 'Europe/Paris'),
        cercle_end_of_day(v_day + (r.birthday_days - 1)),
        cercle_code('ANNIV')
      );
    perform cercle_notify(p_user, 'Joyeux anniversaire',
      'Votre offre anniversaire vous attend sur votre carte pendant ' || r.birthday_days || ' jours.');
  end loop;
end;
$$;
-- Messages personnalisés : nom et bon du palier (reste identique à 037)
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
  v := replace(v, '{statut}', cercle_level(p_user) ->> 'name');
  v := replace(v, '{points}', ceil((r.tranche_cents - coalesce((select voucher_cents from cercle_members where user_id = p_user), 0)) / 100.0)::int::text);
  v := replace(v, '{bon}', round((cercle_level(p_user) ->> 'voucher_cents')::int / 100.0)::int::text || ' €');
  return trim(v);
end $$;

-- --- 1. Ajustements faits par l'équipe : à part des achats, ils ne comptent ni comme commande ni comme jour d'achat
create table if not exists cercle_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status_cents int not null default 0,
  voucher_cents int not null default 0,
  note text not null check (length(trim(note)) between 1 and 200),
  author uuid,
  created_at timestamptz not null default now()
);
create index if not exists cercle_adjustments_user on cercle_adjustments (user_id, created_at);
alter table cercle_adjustments enable row level security;
revoke all on cercle_adjustments from anon, authenticated;

-- Articles en cours de retour dans Shopify : leurs points ne comptent plus tant que le retour n'est pas terminé
alter table cercle_lines add column if not exists suspended_quantity int not null default 0;
-- Points déjà dépensés dans un bon utilisé au moment de la suspension : jamais débités, donc pas rendus non plus
alter table cercle_lines add column if not exists suspended_missing int not null default 0;
alter table cercle_lines drop constraint if exists cercle_lines_suspended;
alter table cercle_lines add constraint cercle_lines_suspended
  check (suspended_quantity >= 0 and suspended_missing >= 0 and returned_quantity + suspended_quantity <= quantity);
alter table cercle_vouchers drop constraint if exists cercle_vouchers_status_check;
alter table cercle_vouchers add constraint cercle_vouchers_status_check check (status in ('disponible', 'utilise', 'annule', 'suspendu'));

-- Points de statut et jours d'achat distincts sur les douze mois qui précèdent p_at, ajustements compris.
-- p_suspended faux : compte aussi les articles en cours de retour (pour juger un rang, pas pour l'afficher)
drop function if exists cercle_window(uuid, timestamptz, text);
create or replace function cercle_window(
  p_user uuid, p_at timestamptz, p_exclude_order text default null, p_suspended boolean default true,
  out status_cents int, out days int
)
language sql stable set search_path = public as $$
  select
    greatest(0, coalesce(sum(cercle_kept(l.status_cents, l.quantity, l.returned_quantity + case when p_suspended then l.suspended_quantity else 0 end)), 0) + coalesce((
      select sum(a.status_cents) from cercle_adjustments a
      where a.user_id = p_user and a.created_at > p_at - interval '12 months' and a.created_at <= p_at
    ), 0))::int,
    count(distinct cercle_day(l.paid_at)) filter (where cercle_kept(l.status_cents, l.quantity, l.returned_quantity + case when p_suspended then l.suspended_quantity else 0 end) > 0)::int
  from cercle_lines l
  where l.user_id = p_user
    and l.state = 'valide'
    and l.paid_at > p_at - interval '12 months'
    and l.paid_at <= p_at
    and (p_exclude_order is null or l.order_ref <> p_exclude_order)
$$;

-- p_points positif : ajoute, et émet les bons gagnés. Négatif : retire, et annule les bons encore disponibles devenus indus.
create or replace function cercle_adjust(p_user uuid, p_points int, p_note text, p_author uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  w record;
  v_before text;
  v_after text;
  v_v int;
  v_status int := p_points * 100;
  v_had int;
  v_voucher int := p_points * 100;
  v_ref text := 'AJUSTEMENT-' || gen_random_uuid();
  v_new int := 0;
  v_cut int := 0;
  v_missing int := 0;
  v cercle_vouchers;
  g cercle_tier_grants;
  v_right cercle_gift_rights;
begin
  if p_points is null or p_points = 0 or abs(p_points) > 100000 or coalesce(trim(p_note), '') = '' then
    raise exception 'AJUSTEMENT_INVALIDE';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'CLIENT_INCONNU'; end if;
  select * into r from cercle_rules where id = 1;
  perform pg_advisory_xact_lock(hashtext('cercle-' || p_user::text));
  insert into cercle_members (user_id) values (p_user) on conflict do nothing;
  select m.voucher_cents into v_v from cercle_members m where m.user_id = p_user for update;
  select * into w from cercle_window(p_user, now());
  v_before := cercle_tier_of(w.status_cents, w.days);
  v_had := w.status_cents;
  -- Le statut ne descend jamais sous zéro
  v_status := greatest(v_status, -w.status_cents);

  v_v := v_v + v_voucher;
  while v_v < 0 loop
    select * into v from cercle_vouchers x
      where x.user_id = p_user and x.status = 'disponible' and x.expires_at > now() and x.restored_from is null
      order by x.issued_at desc limit 1;
    if not found then
      -- Les points ont déjà servi : on s'arrête à zéro, sans dette
      v_missing := ceil(-v_v / 100.0);
      v_voucher := v_voucher - v_v;
      v_v := 0;
      exit;
    end if;
    update cercle_vouchers set status = 'annule' where id = v.id;
    v_cut := v_cut + 1;
    v_v := v_v + r.tranche_cents;
  end loop;

  insert into cercle_adjustments (user_id, status_cents, voucher_cents, note, author)
    values (p_user, v_status, v_voucher, trim(p_note), p_author);
  select * into w from cercle_window(p_user, now());
  v_after := cercle_tier_of(w.status_cents, w.days);

  if p_points > 0 then
    perform cercle_reach(p_user, w.status_cents, w.days, v_ref);
    while v_v >= r.tranche_cents loop
      v_v := v_v - r.tranche_cents;
      insert into cercle_vouchers (user_id, code, value_cents, tier, expires_at, source_order)
        values (p_user, cercle_code('CERCLE'), (cercle_level(p_user) ->> 'voucher_cents')::int, cercle_tier(p_user),
          cercle_end_of_day((cercle_day(now()) + make_interval(months => r.voucher_months))::date), v_ref);
      v_new := v_new + 1;
    end loop;
  elsif cercle_rank(v_after) < cercle_rank(v_before) then
    -- Le retrait fait perdre un statut : sa garantie de douze mois et son cadeau non remis tombent avec lui
    for g in select * from cercle_tier_grants where user_id = p_user and revoked_at is null and until > now()
      and cercle_rank(tier) > cercle_rank(v_after) and cercle_rank(tier) <= cercle_rank(v_before)
    loop
      update cercle_tier_grants set revoked_at = now() where id = g.id;
      select * into v_right from cercle_gift_rights where user_id = p_user and tier = g.tier for update;
      if found and v_right.status in ('ouvert', 'choisi') then
        if v_right.status = 'choisi' and v_right.gift_id is not null then
          update cercle_gifts set
            stock_boutique = stock_boutique + case when v_right.delivery = 'boutique' then 1 else 0 end,
            stock_colis = stock_colis + case when v_right.delivery = 'colis' then 1 else 0 end
            where id = v_right.gift_id;
        end if;
        update cercle_gift_rights set status = 'annule' where id = v_right.id;
      end if;
    end loop;
  end if;

  if p_points < 0 then perform cercle_steps_drop(p_user, null, v_had); end if;

  update cercle_members set voucher_cents = v_v, updated_at = now() where user_id = p_user;
  insert into cercle_audit (author, author_email, entity, entity_id, action, after)
    values (p_author, (select email from auth.users where id = p_author), 'cercle_adjustments', p_user::text,
      case when p_points > 0 then 'ajout' else 'retrait' end,
      jsonb_build_object('points', p_points, 'motif', trim(p_note), 'bons_emis', v_new, 'bons_annules', v_cut, 'deja_utilises', v_missing));
  perform cercle_notify(p_user,
    case when p_points > 0 then '+' || p_points || ' points' else p_points || ' points' end, trim(p_note));
  return jsonb_build_object('points', v_v / 100, 'bons_emis', v_new, 'bons_annules', v_cut, 'deja_utilises', v_missing, 'statut', cercle_tier(p_user));
end $$;
revoke all on function cercle_adjust(uuid, int, text, uuid) from public, anon, authenticated;

create or replace function admin_cercle_adjust(p_user uuid, p_points int, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  return cercle_adjust(p_user, p_points, p_note, auth.uid());
end $$;
revoke all on function admin_cercle_adjust(uuid, int, text) from public, anon;
grant execute on function admin_cercle_adjust(uuid, int, text) to authenticated;

-- L'écran « Fidélité clients » déjà installé agit maintenant sur le vrai compteur du Cercle
create or replace function admin_adjust_points(p_user uuid, p_points int, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  if p_points is null or p_points = 0 or coalesce(trim(p_note), '') = '' then raise exception 'AJUSTEMENT_INVALIDE'; end if;
  if cercle_is_open() then
    perform cercle_adjust(p_user, p_points, p_note, auth.uid());
  else
    insert into loyalty_adjustments (user_id, points, note) values (p_user, p_points, trim(p_note));
  end if;
end $$;

create or replace function admin_loyalty_member(p_query text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_user auth.users%rowtype;
  v_clean text := gift_code_clean(p_query);
  v_sum jsonb;
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  select * into v_user from auth.users u
    where lower(u.email) = lower(trim(p_query)) or (length(v_clean) = 12 and member_code(u.id) = v_clean) limit 1;
  if not found then return null; end if;
  v_sum := loyalty_summary(v_user.id);
  if cercle_is_open() then
    v_sum := v_sum || jsonb_build_object('points', member_points(v_user.id), 'history', coalesce((
      select jsonb_agg(h order by h.at desc) from (
        select l.paid_at as at, l.order_ref || ' · ' || l.title as label,
          cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity + l.suspended_quantity) / 100 as points
        from cercle_lines l where l.user_id = v_user.id
        union all
        select a.created_at, a.note, a.voucher_cents / 100 from cercle_adjustments a where a.user_id = v_user.id
        order by 1 desc limit 40
      ) h
    ), '[]'::jsonb));
  end if;
  return v_sum || jsonb_build_object('user_id', v_user.id, 'email', v_user.email,
    'first_name', v_user.raw_user_meta_data ->> 'first_name', 'last_name', v_user.raw_user_meta_data ->> 'last_name');
end $$;

-- --- 2. Retours en cours dans Shopify
-- Fixe le nombre d'unités suspendues d'une ligne. Baisse : les points quittent le solde, les bons qu'ils avaient ouverts
-- sont mis en pause. Hausse : tout revient. Sans effet si rien ne change.
create or replace function cercle_suspend_line(p_id uuid, p_quantity int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  l cercle_lines;
  w record;
  v cercle_vouchers;
  v_to int;
  v_diff int;
  v_v int;
  v_back int;
  v_tier text;
begin
  select * into r from cercle_rules where id = 1;
  select * into l from cercle_lines where id = p_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtext('cercle-' || l.user_id::text));
  select * into l from cercle_lines where id = p_id for update;
  v_to := least(greatest(p_quantity, 0), l.quantity - l.returned_quantity);
  if v_to = l.suspended_quantity then return false; end if;
  v_diff := cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity + v_to)
    - cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity + l.suspended_quantity);
  update cercle_lines set suspended_quantity = v_to where id = l.id;
  -- Points pas encore crédités : la ligne attend simplement la fin du retour
  if l.state <> 'valide' then return true; end if;

  insert into cercle_members (user_id) values (l.user_id) on conflict do nothing;
  select m.voucher_cents into v_v from cercle_members m where m.user_id = l.user_id for update;
  v_v := v_v + v_diff;
  if v_diff < 0 then
    while v_v < 0 loop
      select * into v from cercle_vouchers x
        where x.user_id = l.user_id and x.status = 'disponible' and x.restored_from is null
        order by (x.source_order = l.order_ref) desc, x.issued_at desc limit 1;
      if not found then
        update cercle_lines set suspended_missing = suspended_missing - v_v where id = l.id;
        v_v := 0;
        exit;
      end if;
      update cercle_vouchers set status = 'suspendu' where id = v.id;
      v_v := v_v + r.tranche_cents;
    end loop;
  else
    v_back := least(l.suspended_missing, v_diff);
    update cercle_lines set suspended_missing = suspended_missing - v_back where id = l.id;
    v_v := v_v - v_back;
    while v_v >= r.tranche_cents loop
      select * into v from cercle_vouchers x
        where x.user_id = l.user_id and x.status = 'suspendu'
        order by (x.source_order = l.order_ref) desc, x.issued_at limit 1;
      if found then
        -- Même bon, même échéance. Coupé dans Shopify entre-temps, il reçoit un nouveau code ; déjà dépensé, il reste utilisé
        update cercle_vouchers x set
          status = case when u.order_ref is null then 'disponible' else 'utilise' end,
          used_order = u.order_ref, used_at = u.paid_at,
          code = case when u.order_ref is null and x.shopify_deactivated then cercle_code('CERCLE') else x.code end,
          shopify_discount_id = case when u.order_ref is null and x.shopify_deactivated then null else x.shopify_discount_id end,
          shopify_deactivated = x.shopify_deactivated and u.order_ref is not null
          from (select 1) one left join lateral (
            select order_ref, paid_at from cercle_lines where offer_ref = v.code and reason = 'BON' limit 1
          ) u on true
          where x.id = v.id;
      else
        v_tier := cercle_tier(l.user_id);
        insert into cercle_vouchers (user_id, code, value_cents, tier, expires_at, source_order)
          values (l.user_id, cercle_code('CERCLE'), (cercle_level(l.user_id) ->> 'voucher_cents')::int, v_tier,
            cercle_end_of_day((cercle_day(now()) + make_interval(months => r.voucher_months))::date), l.order_ref);
      end if;
      v_v := v_v - r.tranche_cents;
    end loop;
    -- Plus aucun retour en cours : un bon en pause que les points ne couvrent plus a déjà été remplacé par un autre
    if not exists (select 1 from cercle_lines x where x.user_id = l.user_id and x.suspended_quantity > 0) then
      update cercle_vouchers set status = 'annule' where user_id = l.user_id and status = 'suspendu';
    end if;
  end if;
  update cercle_members set voucher_cents = v_v, updated_at = now() where user_id = l.user_id;
  if v_diff >= 0 then
    select * into w from cercle_window(l.user_id, now());
    perform cercle_reach(l.user_id, w.status_cents, w.days, l.order_ref);
  end if;
  return true;
end $$;
revoke all on function cercle_suspend_line(uuid, int) from public, anon, authenticated;

-- État des retours d'une commande, relu dans Shopify. p_lines : { "identifiant de ligne": unités en cours de retour }.
-- Une ligne absente n'est plus en retour. Renvoie le membre si quelque chose a changé.
create or replace function cercle_sync_returns(p_order text, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l record;
  v_user uuid;
  v_changed boolean := false;
begin
  for l in select id, user_id, line_ref from cercle_lines where order_ref = p_order order by line_ref loop
    v_user := l.user_id;
    v_changed := cercle_suspend_line(l.id, coalesce((p_lines ->> l.line_ref)::int, 0)) or v_changed;
  end loop;
  if not v_changed then return null; end if;
  perform cercle_settle(v_user);
  return v_user;
end $$;
revoke all on function cercle_sync_returns(text, jsonb) from public, anon, authenticated;
grant execute on function cercle_sync_returns(text, jsonb) to service_role;

-- Retour remboursé : la ligne est d'abord rétablie, puis reprise (reste identique à 032)
create or replace function cercle_return_line(p_order text, p_line text, p_quantity int)
returns void language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  l cercle_lines;
  v_delta int;
  v_status_back int;
  v_voucher_back int;
  v_v int;
  v_voucher cercle_vouchers;
  g cercle_tier_grants;
  w record;
  v_right cercle_gift_rights;
  v_suspended int;
begin
  select * into r from cercle_rules where id = 1;
  select * into l from cercle_lines where order_ref = p_order and line_ref = p_line for update;
  if not found then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('cercle-' || l.user_id::text));
  v_delta := least(greatest(p_quantity, 0), l.quantity - l.returned_quantity);
  if v_delta = 0 then
    return;
  end if;
  -- Article suspendu pendant son retour : ses points reviennent d'abord, puis sont repris pour de bon
  v_suspended := l.suspended_quantity;
  if v_suspended > 0 then
    perform cercle_suspend_line(l.id, 0);
  end if;
  v_status_back := cercle_kept(l.status_cents, l.quantity, l.returned_quantity)
    - cercle_kept(l.status_cents, l.quantity, l.returned_quantity + v_delta);
  v_voucher_back := cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity)
    - cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity + v_delta);
  update cercle_lines set returned_quantity = returned_quantity + v_delta where id = l.id;
  -- Ligne pas encore validée : rien n'avait été crédité
  if l.state <> 'valide' then
    perform cercle_suspend_line(l.id, v_suspended - v_delta);
    return;
  end if;

  -- Compteur vers le bon : on annule les bons indus encore disponibles, du plus récent au plus ancien
  select m.voucher_cents into v_v from cercle_members m where m.user_id = l.user_id for update;
  v_v := coalesce(v_v, 0) - v_voucher_back;
  while v_v < 0 loop
    select * into v_voucher from cercle_vouchers v
      where v.user_id = l.user_id and v.status = 'disponible' and v.restored_from is null
      order by (v.source_order = p_order) desc, v.issued_at desc
      limit 1;
    if not found then
      perform cercle_alert(l.user_id, p_order, 'bon_deja_utilise',
        'Retour sur la commande ' || p_order || ' : un bon obtenu grâce à cet achat a déjà servi. Le membre n''est pas débité.');
      v_v := 0;
      exit;
    end if;
    update cercle_vouchers set status = 'annule' where id = v_voucher.id;
    v_v := v_v + r.tranche_cents;
  end loop;
  update cercle_members set voucher_cents = v_v, updated_at = now() where user_id = l.user_id;

  -- Rang : un rang obtenu grâce aux articles retournés est retiré, et son cadeau s'il n'a pas été remis
  if v_status_back > 0 then
    for g in
      select * from cercle_tier_grants
      where user_id = l.user_id and order_ref = p_order and revoked_at is null and until > now()
    loop
      select * into w from cercle_window(l.user_id, g.granted_at, null, false);
      if cercle_rank(cercle_tier_of(w.status_cents, w.days)) < cercle_rank(g.tier) then
        update cercle_tier_grants set revoked_at = now() where id = g.id;
        select * into v_right from cercle_gift_rights
          where user_id = l.user_id and tier = g.tier and order_ref = g.order_ref for update;
        if found then
          if v_right.status = 'remis' then
            perform cercle_alert(l.user_id, p_order, 'cadeau_deja_remis',
              'Retour sur la commande ' || p_order || ' : le cadeau ' || g.tier || ' a déjà été remis. Le membre n''est pas débité.');
          elsif v_right.status in ('ouvert', 'choisi') then
            if v_right.status = 'choisi' and v_right.gift_id is not null then
              update cercle_gifts set
                stock_boutique = stock_boutique + case when v_right.delivery = 'boutique' then 1 else 0 end,
                stock_colis = stock_colis + case when v_right.delivery = 'colis' then 1 else 0 end
                where id = v_right.gift_id;
            end if;
            update cercle_gift_rights set status = 'annule' where id = v_right.id;
          end if;
        end if;
      end if;
    end loop;
    perform cercle_steps_drop(l.user_id, p_order, null);
  end if;
  -- Le reste de la ligne, s'il est encore en retour, reste suspendu
  perform cercle_suspend_line(l.id, v_suspended - v_delta);
end;
$$;

-- Validation d'une commande : une ligne en cours de retour attend (reste identique à 032)
create or replace function cercle_validate_order(p_user uuid, p_order text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  v_window record;
  v_days date[];
  v_status int;
  v_status_only int;
  v_dual int;
  v_v int;
  v_need int;
  v_tier text;
  v_value int;
  v_day date;
  v_paid timestamptz;
  v_issued int := 0;
begin
  select * into r from cercle_rules where id = 1;
  -- Seules les lignes dont le délai de retour est passé sont validées
  if not exists (
    select 1 from cercle_lines l
    where l.user_id = p_user and l.order_ref = p_order and l.state = 'en_attente' and l.suspended_quantity = 0
      and l.validate_after is not null and l.validate_after <= now()
  ) then
    return;
  end if;

  select array_agg(distinct cercle_day(l.paid_at)) into v_days
    from cercle_lines l
    where l.user_id = p_user and l.state = 'valide' and l.paid_at > now() - interval '12 months'
      and cercle_kept(l.status_cents, l.quantity, l.returned_quantity + l.suspended_quantity) > 0;
  v_days := coalesce(v_days, array[]::date[]);
  select w.status_cents into v_status from cercle_window(p_user, now()) w;

  select
    coalesce(sum(cercle_kept(l.status_cents - l.voucher_cents, l.quantity, l.returned_quantity)), 0),
    coalesce(sum(cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity)), 0),
    min(l.paid_at)
  into v_status_only, v_dual, v_paid
  from cercle_lines l
  where l.user_id = p_user and l.order_ref = p_order and l.state = 'en_attente' and l.suspended_quantity = 0
    and l.validate_after is not null and l.validate_after <= now();

  -- La date d'achat compte une seule fois par jour, et seulement si l'achat rapporte des points de statut
  v_day := cercle_day(v_paid);
  if v_status_only + v_dual > 0 and v_paid > now() - interval '12 months' and not v_day = any (v_days) then
    v_days := v_days || v_day;
  end if;
  -- Un achat de plus de douze mois ne compte plus pour le rang, mais reste crédité vers le bon
  if v_paid <= now() - interval '12 months' then
    v_status_only := 0;
  end if;

  update cercle_lines l set state = 'valide', validated_at = now()
    where l.user_id = p_user and l.order_ref = p_order and l.state = 'en_attente' and l.suspended_quantity = 0
      and l.validate_after is not null and l.validate_after <= now();

  insert into cercle_members (user_id) values (p_user) on conflict do nothing;
  select m.voucher_cents into v_v from cercle_members m where m.user_id = p_user for update;

  -- D'abord la date et les points réservés au statut
  v_status := v_status + v_status_only;
  perform cercle_reach(p_user, v_status, coalesce(array_length(v_days, 1), 0), p_order);

  -- Puis les deux compteurs en parallèle, tranche par tranche
  loop
    v_need := r.tranche_cents - v_v;
    exit when v_dual < v_need;
    v_dual := v_dual - v_need;
    v_v := 0;
    if v_paid > now() - interval '12 months' then
      v_status := v_status + v_need;
    end if;
    perform cercle_reach(p_user, v_status, coalesce(array_length(v_days, 1), 0), p_order);
    -- Rang actif à ce seuil précis : calcul pas à pas ou rang garanti
    v_tier := cercle_tier_of(v_status, coalesce(array_length(v_days, 1), 0));
    if cercle_rank(cercle_granted(p_user)) > cercle_rank(v_tier) then
      v_tier := cercle_granted(p_user);
    end if;
    v_value := coalesce((cercle_step_at(p_user, v_status, coalesce(array_length(v_days, 1), 0), v_tier)).voucher_cents, cercle_voucher_value(v_tier));
    insert into cercle_vouchers (user_id, code, value_cents, tier, expires_at, source_order)
      values (
        p_user, cercle_code('CERCLE'), v_value, v_tier,
        cercle_end_of_day((cercle_day(now()) + make_interval(months => r.voucher_months))::date),
        p_order
      );
    v_issued := v_issued + 1;
  end loop;
  v_v := v_v + v_dual;
  if v_paid > now() - interval '12 months' then
    v_status := v_status + v_dual;
  end if;
  perform cercle_reach(p_user, v_status, coalesce(array_length(v_days, 1), 0), p_order);

  update cercle_members set voucher_cents = v_v, updated_at = now() where user_id = p_user;

  if v_issued > 0 then
    perform cercle_notify(
      p_user,
      case when v_issued > 1 then v_issued || ' nouveaux bons sont disponibles' else 'Votre bon est disponible' end,
      'Retrouvez-le sur votre carte du Cercle.'
    );
  end if;
end;
$$;

-- --- 3. Paliers réglables : un réglage impossible est refusé, et l'équipe voit son effet avant d'enregistrer
create or replace function cercle_rules_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.silver_cents <= 0 or new.vip_cents <= new.silver_cents or new.vip_days < 1 or new.tranche_cents <= 0 then
    raise exception 'PALIERS_INCOHERENTS';
  end if;
  if new.enabled and new.live_since is null then
    new.live_since := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Nombre de clients par palier, aujourd'hui et avec d'autres seuils ; un statut déjà gagné reste garanti.
-- p_steps : paliers ajoutés à essayer, [{ id, points_cents, days }] ; absent : ceux enregistrés
drop function if exists admin_cercle_paliers(int, int, int);
create or replace function admin_cercle_paliers(p_silver int, p_vip int, p_days int, p_steps jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  return (
    with r as (select * from cercle_rules where id = 1), m as (
      select u.user_id, w.status_cents, w.days, cercle_tier_of(w.status_cents, w.days) as calcule, cercle_granted(u.user_id) as garanti,
        case when w.status_cents >= p_vip and w.days >= p_days then 'vip' when w.status_cents >= p_silver then 'silver' else 'bronze' end as futur
      from cercle_members u, lateral cercle_window(u.user_id, now()) w
    ), t as (
      select m.*, case when cercle_rank(calcule) >= cercle_rank(garanti) then calcule else garanti end as avant,
        case when cercle_rank(futur) >= cercle_rank(garanti) then futur else garanti end as apres from m
    ), essai as (
      select (x ->> 'id') as id, (x ->> 'points_cents')::int as points_cents, (x ->> 'days')::int as days from jsonb_array_elements(p_steps) x where p_steps is not null
      union all select s.id::text, s.points_cents, s.days from cercle_steps s where s.active and p_steps is null
    ), n as (
      select coalesce((cercle_step_at(t.user_id, t.status_cents, t.days, t.avant)).id::text, t.avant) as avant,
        coalesce((
          select e.id from essai e
          where e.points_cents > case t.apres when 'vip' then p_vip when 'silver' then p_silver else 0 end
            and ((t.status_cents >= e.points_cents and t.days >= greatest(e.days, case when e.points_cents >= p_vip then p_days else 0 end))
              or exists (select 1 from cercle_step_grants g where g.user_id = t.user_id and g.step_id::text = e.id and g.revoked_at is null and g.until > now()))
          order by e.points_cents desc limit 1
        ), t.apres) as apres from t
    )
    select jsonb_build_object(
      'avant', jsonb_build_object('bronze', 0, 'silver', 0, 'vip', 0) || coalesce((select jsonb_object_agg(avant, c) from (select avant, count(*) c from n group by 1) x), '{}'),
      'apres', jsonb_build_object('bronze', 0, 'silver', 0, 'vip', 0) || coalesce((select jsonb_object_agg(apres, c) from (select apres, count(*) c from n group by 1) x), '{}'))
  );
end $$;
revoke all on function admin_cercle_paliers(int, int, int, jsonb) from public, anon;
grant execute on function admin_cercle_paliers(int, int, int, jsonb) to authenticated;

-- Enregistre les trois statuts et les paliers ajoutés ensemble : tout passe ou rien ne passe.
-- p_rules : colonnes de cercle_rules à changer ; p_steps : la liste complète, un palier absent est retiré
create or replace function admin_cercle_save_paliers(p_rules jsonb, p_steps jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  x jsonb;
begin
  if not is_admin() then raise exception 'ACCES_REFUSE'; end if;
  if exists (select 1 from jsonb_object_keys(p_rules) k where k not in (
    'silver_cents', 'vip_cents', 'vip_days', 'voucher_bronze_cents', 'voucher_silver_cents', 'voucher_vip_cents',
    'birthday_bronze', 'birthday_silver', 'birthday_vip', 'samples_bronze', 'samples_silver', 'samples_vip', 'rules_version')) then
    raise exception 'REGLE_INCONNUE';
  end if;
  select * into r from cercle_rules where id = 1 for update;
  r := jsonb_populate_record(r, p_rules);
  update cercle_rules set silver_cents = r.silver_cents, vip_cents = r.vip_cents, vip_days = r.vip_days,
    voucher_bronze_cents = r.voucher_bronze_cents, voucher_silver_cents = r.voucher_silver_cents, voucher_vip_cents = r.voucher_vip_cents,
    birthday_bronze = r.birthday_bronze, birthday_silver = r.birthday_silver, birthday_vip = r.birthday_vip,
    samples_bronze = r.samples_bronze, samples_silver = r.samples_silver, samples_vip = r.samples_vip, rules_version = r.rules_version
    where id = 1;
  if jsonb_array_length(p_steps) > 3 then raise exception 'TROP_DE_PALIERS'; end if;
  update cercle_steps set active = false, updated_at = now()
    where active and id not in (select (e ->> 'id')::uuid from jsonb_array_elements(p_steps) e);
  for x in select * from jsonb_array_elements(p_steps) loop
    insert into cercle_steps (id, name, points_cents, days, voucher_cents, birthday, samples, look)
      values ((x ->> 'id')::uuid, trim(x ->> 'name'), (x ->> 'points_cents')::int, (x ->> 'days')::int, (x ->> 'voucher_cents')::int, (x ->> 'birthday')::int, (x ->> 'samples')::int, coalesce(x ->> 'look', 'vip'))
      on conflict (id) do update set name = excluded.name, points_cents = excluded.points_cents, days = excluded.days,
        voucher_cents = excluded.voucher_cents, birthday = excluded.birthday, samples = excluded.samples, look = excluded.look, active = true, updated_at = now()
        where (cercle_steps.name, cercle_steps.points_cents, cercle_steps.days, cercle_steps.voucher_cents, cercle_steps.birthday, cercle_steps.samples, cercle_steps.look, cercle_steps.active)
          is distinct from (excluded.name, excluded.points_cents, excluded.days, excluded.voucher_cents, excluded.birthday, excluded.samples, excluded.look, true);
  end loop;
  -- Deux paliers au même seuil ou au même nom : impossible de savoir lequel afficher
  if exists (select 1 from (
      select points_cents as v from cercle_steps where active union all select r.silver_cents union all select r.vip_cents) y group by v having count(*) > 1)
    or exists (select 1 from (
      select lower(name) as v from cercle_steps where active union all select unnest(array['bronze', 'silver', 'vip'])) y group by v having count(*) > 1) then
    raise exception 'PALIERS_EN_DOUBLE';
  end if;
end $$;
revoke all on function admin_cercle_save_paliers(jsonb, jsonb) from public, anon;
grant execute on function admin_cercle_save_paliers(jsonb, jsonb) to authenticated;

-- --- 4. Lecture de la carte : ajustements et retours en cours dans l'historique
create or replace function my_cercle() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  r cercle_rules;
  v_window record;
  v_tier text;
  v_review timestamptz;
  v_v int;
  m cercle_members;
  v_level jsonb;
begin
  if v_user is null then
    return null;
  end if;
  select * into r from cercle_rules where id = 1;
  if not r.enabled then
    return jsonb_build_object('enabled', false);
  end if;
  perform cercle_settle(v_user);
  select * into m from cercle_members where user_id = v_user;
  select * into v_window from cercle_window(v_user, now());
  v_tier := cercle_tier(v_user);
  select max(g.until) into v_review from cercle_tier_grants g
    where g.user_id = v_user and g.revoked_at is null and g.until > now() and g.tier = v_tier;
  v_v := coalesce(m.voucher_cents, 0);
  v_level := cercle_level(v_user);
  select greatest(v_review, max(g.until)) into v_review from cercle_step_grants g
    where g.user_id = v_user and g.revoked_at is null and g.until > now() and g.step_id = (v_level ->> 'step')::uuid;
  return jsonb_build_object(
    'enabled', true,
    'tier', v_tier,
    'step', v_level -> 'step',
    -- Paliers et avantages ajoutés par l'équipe
    'steps', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'points_cents', s.points_cents, 'days', s.days,
      'voucher_cents', s.voucher_cents, 'birthday', s.birthday, 'samples', s.samples, 'look', s.look) order by s.points_cents) from cercle_steps s where s.active), '[]'::jsonb),
    'gift_tiers', coalesce((select jsonb_agg(distinct g.tier) from cercle_gifts g where g.active and g.stock_boutique + g.stock_colis > 0), '[]'::jsonb),
    'perks', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'tier', p.tier, 'title', p.title, 'detail', p.detail, 'above', p.above) order by p.position, p.created_at) from cercle_perks p), '[]'::jsonb),
    'review_at', v_review,
    'status_cents', v_window.status_cents,
    'days', v_window.days,
    'voucher_cents', v_v,
    'next_voucher_value_cents', v_level -> 'voucher_cents',
    'member_code', member_code(v_user),
    'birth_day', m.birth_day,
    'birth_month', m.birth_month,
    'samples', v_level -> 'samples',
    'rules', jsonb_build_object(
      'silver_cents', r.silver_cents, 'vip_cents', r.vip_cents, 'vip_days', r.vip_days,
      'tranche_cents', r.tranche_cents, 'voucher_min_cents', r.voucher_min_cents, 'voucher_months', r.voucher_months,
      'voucher_bronze_cents', r.voucher_bronze_cents, 'voucher_silver_cents', r.voucher_silver_cents,
      'voucher_vip_cents', r.voucher_vip_cents, 'birthday_days', r.birthday_days,
      'birthday', jsonb_build_object('bronze', r.birthday_bronze, 'silver', r.birthday_silver, 'vip', r.birthday_vip),
      'samples', jsonb_build_object('bronze', r.samples_bronze, 'silver', r.samples_silver, 'vip', r.samples_vip),
      'return_days', r.return_days
    ),
    'pending', (
      select jsonb_build_object(
        'status_cents', coalesce(sum(cercle_kept(l.status_cents, l.quantity, l.returned_quantity)), 0),
        'voucher_cents', coalesce(sum(cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity)), 0),
        'next_validation', min(l.validate_after)
      )
      from cercle_lines l where l.user_id = v_user and l.state = 'en_attente'
    ),
    -- Articles en cours de retour : points et bons en pause
    'suspended', (
      select jsonb_build_object(
        'status_cents', coalesce(sum(cercle_kept(l.status_cents, l.quantity, l.returned_quantity) - cercle_kept(l.status_cents, l.quantity, l.returned_quantity + l.suspended_quantity)), 0),
        'vouchers', (select count(*) from cercle_vouchers v where v.user_id = v_user and v.status = 'suspendu')
      )
      from cercle_lines l where l.user_id = v_user and l.suspended_quantity > 0
    ),
    'vouchers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'code', v.code, 'value_cents', v.value_cents, 'tier', v.tier, 'issued_at', v.issued_at,
        'expires_at', v.expires_at, 'status', case when v.status = 'disponible' and v.expires_at < now() then 'expire' else v.status end,
        'ready', v.shopify_discount_id is not null
      ) order by v.expires_at)
      from cercle_vouchers v
      where v.user_id = v_user and (v.status = 'disponible' or v.issued_at > now() - interval '12 months')
    ), '[]'::jsonb),
    'birthday', (
      select jsonb_build_object('code', b.code, 'rate', b.rate, 'starts_at', b.starts_at, 'ends_at', b.ends_at,
        'status', case when b.status = 'disponible' and b.ends_at < now() then 'expire' else b.status end,
        'ready', b.shopify_discount_id is not null)
      from cercle_birthdays b where b.user_id = v_user and b.ends_at > now() - interval '7 days'
      order by b.year desc limit 1
    ),
    'gifts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'tier', g.tier, 'status', g.status, 'gift_title', g.gift_title, 'delivery', g.delivery,
        'opened_at', g.opened_at, 'chosen_at', g.chosen_at, 'delivered_at', g.delivered_at
      ) order by g.opened_at)
      from cercle_gift_rights g where g.user_id = v_user and g.status <> 'annule'
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(h order by h.paid_at desc) from (
        select l.order_ref, l.title, l.reason, l.state, l.paid_at, l.validate_after, l.channel,
          cercle_kept(l.status_cents, l.quantity, l.returned_quantity + l.suspended_quantity) as status_cents,
          cercle_kept(l.voucher_cents, l.quantity, l.returned_quantity + l.suspended_quantity) as voucher_cents,
          l.returned_quantity > 0 as returned,
          cercle_kept(l.status_cents, l.quantity, l.returned_quantity) - cercle_kept(l.status_cents, l.quantity, l.returned_quantity + l.suspended_quantity) as suspended_cents
        from cercle_lines l where l.user_id = v_user
        union all
        select '', a.note, 'AJUSTEMENT', 'valide', a.created_at, null::timestamptz, 'boutique', a.status_cents, a.voucher_cents, false, 0
        from cercle_adjustments a where a.user_id = v_user
        order by paid_at desc limit 40
      ) h
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function admin_cercle_member(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w record;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  perform cercle_settle(p_user);
  select * into w from cercle_window(p_user, now());
  return jsonb_build_object(
    'tier', cercle_tier(p_user),
    'level', cercle_level(p_user) ->> 'name',
    'status_cents', w.status_cents,
    'days', w.days,
    'voucher_cents', coalesce((select voucher_cents from cercle_members where user_id = p_user), 0),
    'review_at', (select max(until) from cercle_tier_grants where user_id = p_user and revoked_at is null and until > now()),
    'vouchers', coalesce((select jsonb_agg(to_jsonb(v) order by v.issued_at desc) from cercle_vouchers v where v.user_id = p_user), '[]'::jsonb),
    'gifts', coalesce((select jsonb_agg(to_jsonb(g) || jsonb_build_object('tier_name', coalesce((select s.name from cercle_steps s where s.id::text = g.tier), g.tier)) order by g.opened_at)
      from cercle_gift_rights g where g.user_id = p_user), '[]'::jsonb),
    'birthday', (select jsonb_build_object('day', birth_day, 'month', birth_month) from cercle_members where user_id = p_user),
    'lines', coalesce((select jsonb_agg(to_jsonb(l) order by l.paid_at desc) from cercle_lines l where l.user_id = p_user), '[]'::jsonb),
    'adjustments', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from cercle_adjustments a where a.user_id = p_user), '[]'::jsonb),
    'alerts', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from cercle_alerts a where a.user_id = p_user and a.resolved_at is null), '[]'::jsonb)
  );
end;
$$;

-- --- 5. Commandes : points crédités au paiement
create or replace function cercle_ingest_order(p_order jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r cercle_rules;
  v_user uuid := nullif(p_order ->> 'user_id', '')::uuid;
  v_ref text := p_order ->> 'order_ref';
  v_channel text := coalesce(p_order ->> 'channel', 'web');
  v_paid timestamptz := (p_order ->> 'paid_at')::timestamptz;
  v_fulfilled timestamptz := nullif(p_order ->> 'fulfilled_at', '')::timestamptz;
  v_line jsonb;
  v_alloc jsonb;
  v_reason text;
  v_net int;
  v_discount int;
  v_code text;
  v_credits record;
  v_unknown boolean;
  v_offer text;
  v_validate timestamptz;
  v_new int := 0;
begin
  select * into r from cercle_rules where id = 1;
  if not r.enabled or r.live_since is null or v_user is null or v_paid < r.live_since then
    return jsonb_build_object('pris_en_compte', false);
  end if;
  -- Les points sont crédités dès le paiement, sur tous les canaux. Un délai reste possible : cercle_rules.return_days
  v_validate := v_paid + make_interval(days => r.return_days);

  if not exists (select 1 from cercle_lines where order_ref = v_ref) then
    for v_line in select * from jsonb_array_elements(coalesce(p_order -> 'lines', '[]'::jsonb)) loop
      v_discount := 0;
      v_reason := null;
      v_unknown := false;
      v_offer := null;
      for v_alloc in select * from jsonb_array_elements(coalesce(v_line -> 'allocations', '[]'::jsonb)) loop
        continue when coalesce((v_alloc ->> 'cents')::int, 0) <= 0;
        v_discount := v_discount + (v_alloc ->> 'cents')::int;
        v_code := upper(coalesce(v_alloc ->> 'code', ''));
        if v_alloc ->> 'kind' = 'code' and exists (select 1 from cercle_vouchers where code = v_code and user_id = v_user) then
          v_reason := coalesce(v_reason, 'BON'); v_offer := v_code;
        elsif v_alloc ->> 'kind' = 'code' and exists (select 1 from cercle_birthdays where code = v_code and user_id = v_user) then
          v_reason := coalesce(v_reason, 'ANNIVERSAIRE'); v_offer := v_code;
        elsif v_alloc ->> 'kind' = 'code' and exists (select 1 from cercle_vip_codes where (code = v_code or v_code = any (old_codes)) and user_id = v_user) then
          v_reason := 'TARIF_VIP'; v_offer := v_code;
        elsif v_alloc ->> 'kind' in ('code', 'automatic', 'script') then
          v_reason := 'PUBLIC';
        else
          -- Remise saisie à la main dans Shopify : les points portent sur le montant payé
          v_reason := coalesce(v_reason, 'PUBLIC');
        end if;
      end loop;
      v_net := greatest(0, (v_line ->> 'price_cents')::int * (v_line ->> 'quantity')::int - v_discount);

      if coalesce((v_line ->> 'gift_card')::boolean, false) then
        v_reason := 'CARTE_CADEAU';
      elsif v_line -> 'properties' ? '_cercle_cadeau' then
        v_reason := 'CADEAU';
      elsif v_line -> 'properties' ? '_cercle_echantillon' then
        v_reason := 'ECHANTILLON';
      -- Prix de campagne même sans réduction affichée par Shopify
      elsif exists (
        select 1 from cercle_public_campaigns c
        where c.active and v_line ->> 'variant_ref' = any (c.variants)
          and v_paid >= c.starts_at and v_paid < c.ends_at and v_channel = any (c.channels)
      ) then
        v_reason := 'PUBLIC';
      elsif v_reason = 'PUBLIC' then
        null;
      elsif v_unknown then
        v_reason := 'A_VERIFIER';
      elsif v_reason is null then
        v_reason := 'HORS_REMISE';
      end if;

      select * into v_credits from cercle_credits(v_reason, v_net);
      insert into cercle_lines (
        user_id, order_ref, line_ref, variant_ref, title, channel, paid_at, quantity, net_cents, reason,
        status_cents, voucher_cents, validate_after, offer_ref, rules_version
      ) values (
        v_user, v_ref, v_line ->> 'line_ref', v_line ->> 'variant_ref', coalesce(v_line ->> 'title', ''), v_channel,
        v_paid, (v_line ->> 'quantity')::int, v_net, v_reason,
        v_credits.status_cents, v_credits.voucher_cents,
        case when v_reason = 'A_VERIFIER' then null else v_validate end,
        v_offer, r.rules_version
      );
      v_new := v_new + 1;
      if v_reason = 'A_VERIFIER' then
        perform cercle_alert(v_user, v_ref, 'tarif_incertain',
          'Commande ' || v_ref || ' : remise non identifiée sur « ' || coalesce(v_line ->> 'title', '') || ' ». Points en attente de contrôle.');
      end if;
    end loop;

    -- Contrôles que Shopify Basic ne fait pas sur le site et en caisse : signalés à l'équipe, sans débiter le membre
    if exists (select 1 from cercle_lines where order_ref = v_ref and reason = 'PUBLIC')
       and exists (select 1 from cercle_lines where order_ref = v_ref and reason in ('BON', 'ANNIVERSAIRE', 'TARIF_VIP')) then
      perform cercle_alert(v_user, v_ref, 'cumul',
        'Commande ' || v_ref || ' : un avantage du Cercle a été utilisé avec une promotion publique.');
    end if;
    if exists (select 1 from cercle_lines where order_ref = v_ref and reason = 'BON')
       and (select coalesce(sum((x ->> 'price_cents')::int * (x ->> 'quantity')::int), 0)
            from jsonb_array_elements(p_order -> 'lines') x
            join cercle_lines l on l.order_ref = v_ref and l.line_ref = x ->> 'line_ref'
            where l.reason in ('BON', 'HORS_REMISE')) < r.voucher_min_cents then
      perform cercle_alert(v_user, v_ref, 'minimum_bon',
        'Commande ' || v_ref || ' : bon utilisé sous le minimum de produits éligibles.');
    end if;

    -- Échantillons choisis au panier : le stock baisse une seule fois, dans la limite du rang
    update cercle_samples set stock = greatest(0, stock - 1)
      where title in (
        select trim(x) from jsonb_array_elements_text(coalesce(p_order -> 'samples', '[]'::jsonb)) x
        limit ((cercle_level(v_user) ->> 'samples')::int)
      );

    -- Bons et offre anniversaire utilisés sur cette commande
    for v_code in select upper(x) from jsonb_array_elements_text(coalesce(p_order -> 'discount_codes', '[]'::jsonb)) x loop
      update cercle_vouchers set status = 'utilise', used_order = v_ref, used_at = v_paid
        where code = v_code and user_id = v_user and status = 'disponible';
      update cercle_birthdays set status = 'utilise', used_order = v_ref
        where code = v_code and user_id = v_user and status = 'disponible';
    end loop;
  else
    -- Commande déjà connue : la remise fait courir le délai de retour
    update cercle_lines set validate_after = v_validate
      where order_ref = v_ref and state = 'en_attente' and reason <> 'A_VERIFIER'
        and validate_after is distinct from v_validate and v_validate is not null;
  end if;

  if coalesce((p_order ->> 'cancelled')::boolean, false) then
    perform cercle_cancel_order(v_ref);
  end if;
  perform cercle_settle(v_user);
  return jsonb_build_object('pris_en_compte', true, 'lignes', v_new);
end;
$$;

alter table cercle_rules alter column return_days set default 0;
update cercle_rules set return_days = 0, updated_at = now() where id = 1 and return_days <> 0;
-- Points encore en attente : crédités maintenant, y compris ceux dont la remise était à vérifier
update cercle_lines l set reason = 'PUBLIC', status_cents = c.status_cents, voucher_cents = c.voucher_cents
  from (select x.id, k.* from cercle_lines x, lateral cercle_credits('PUBLIC', x.net_cents) k where x.state = 'en_attente' and x.reason = 'A_VERIFIER') c
  where l.id = c.id;
update cercle_lines set validate_after = paid_at where state = 'en_attente';
select cercle_settle_all();
-- Ancienne bande de points des fiches produit : 1 point par euro si rien n'était réglé
update settings set loyalty_points_per_euro = 1 where id = 1 and coalesce(loyalty_points_per_euro, 0) = 0;

-- --- 6. Promotions créées dans l'administration, appliquées par Shopify (remises automatiques)
create table if not exists promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 80),
  percent numeric(5, 2) not null check (percent > 0 and percent < 100),
  -- Vrai : toute la boutique. Sinon, les formats choisis
  everything boolean not null default false,
  variants text[] not null default '{}',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default false,
  shopify_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at),
  check (everything or cardinality(variants) > 0)
);
alter table promotions enable row level security;
-- L'app lit les promotions en cours ; seule la fonction serveur « promotions » écrit, après avoir prévenu Shopify
revoke all on promotions from anon, authenticated;
grant select on promotions to anon, authenticated;
drop policy if exists "promotions en cours" on promotions;
create policy "promotions en cours" on promotions for select
  using (is_admin() or (active and starts_at <= now() and (ends_at is null or ends_at > now())));

-- Un article n'est jamais dans deux promotions au même moment : le prix affiché est toujours le prix payé
create or replace function promotions_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_other text;
begin
  new.updated_at := now();
  if new.active then
    perform pg_advisory_xact_lock(hashtext('promotions'));
    select p.title into v_other from promotions p
      where p.id <> new.id and p.active and (p.everything or new.everything or p.variants && new.variants)
        and p.starts_at < coalesce(new.ends_at, 'infinity') and new.starts_at < coalesce(p.ends_at, 'infinity') limit 1;
    if found then raise exception 'PROMOTION_EN_CONFLIT:%', v_other; end if;
  end if;
  return new;
end $$;
drop trigger if exists promotions_guard on promotions;
create trigger promotions_guard before insert or update on promotions for each row execute function promotions_guard();

select 'installé' as points_immediats_et_promotions;
