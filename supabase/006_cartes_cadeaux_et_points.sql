-- Cartes cadeaux VANORA et échange de points de fidélité.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 005_fidelite_et_reservations.sql.

-- Réglages : tout reste désactivé tant que Vanora ne l'a pas décidé dans l'admin
alter table settings
  add column gift_cards_enabled boolean not null default false,
  add column gift_card_amounts text,
  add column gift_card_validity_months int check (gift_card_validity_months > 0);

-- Une récompense peut donner un avoir, utilisable au paiement comme une carte cadeau
alter table rewards add column credit_euros numeric(10, 2) check (credit_euros > 0);

create table gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  initial_cents int not null check (initial_cents > 0),
  balance_cents int not null check (balance_cents >= 0),
  status text not null default 'active' check (status in ('active', 'desactivee')),
  origin text not null check (origin in ('achat', 'recompense', 'boutique')),
  user_id uuid references auth.users (id) on delete set null,
  buyer_email text,
  recipient_name text,
  message text,
  checkout_id uuid unique references checkouts (id) on delete set null,
  note text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index on gift_cards (user_id);

create table gift_card_movements (
  id uuid primary key default gen_random_uuid(),
  gift_card_id uuid not null references gift_cards (id) on delete cascade,
  amount_cents int not null,
  kind text not null check (kind in ('emission', 'utilisation', 'liberation', 'ajustement')),
  checkout_id uuid references checkouts (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index on gift_card_movements (gift_card_id, created_at desc);

-- amount_cents reste le total de la commande ; Stripe encaisse ce total moins la carte cadeau
alter table checkouts
  add column gift_card_id uuid references gift_cards (id) on delete set null,
  add column gift_card_cents int not null default 0 check (gift_card_cents >= 0),
  add column loyalty_points int not null default 0 check (loyalty_points >= 0);
alter table checkouts add constraint checkouts_gift_card_max check (gift_card_cents <= amount_cents);
alter table checkouts drop constraint checkouts_status_check;
alter table checkouts add constraint checkouts_status_check
  check (status in ('en_attente', 'creation', 'commandee', 'erreur', 'abandonnee'));

create table loyalty_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  points int not null check (points <> 0),
  note text not null,
  created_at timestamptz not null default now()
);
create index on loyalty_adjustments (user_id);

create table reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  reward_id uuid references rewards (id) on delete set null,
  title text not null,
  points int not null check (points > 0),
  status text not null default 'en_attente' check (status in ('en_attente', 'utilisee', 'annulee')),
  gift_card_id uuid references gift_cards (id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on reward_redemptions (user_id);

-- Écriture réservée aux fonctions ci-dessous, lecture réservée aux administrateurs
alter table gift_cards enable row level security;
alter table gift_card_movements enable row level security;
alter table loyalty_adjustments enable row level security;
alter table reward_redemptions enable row level security;
create policy "admin lit" on gift_cards for select using (is_admin());
create policy "admin lit" on gift_card_movements for select using (is_admin());
create policy "admin lit" on loyalty_adjustments for select using (is_admin());
create policy "admin lit" on reward_redemptions for select using (is_admin());

-- Les points sont figés au taux du jour de la commande : changer le taux ne touche pas au passé
create function award_order_points() returns trigger
language plpgsql set search_path = public as $$
declare
  v_rate numeric;
begin
  if new.order_code is not null and old.order_code is null and new.user_id is not null then
    select s.loyalty_points_per_euro into v_rate from settings s
      where s.id = 1 and s.loyalty_enabled;
    new.loyalty_points := coalesce(floor(new.amount_cents / 100.0 * v_rate)::int, 0);
  end if;
  return new;
end;
$$;

create trigger checkouts_award_points
  before update on checkouts
  for each row execute function award_order_points();

-- --- Outils internes
create function gift_code_clean(p_code text) returns text
language sql immutable set search_path = public as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'))
$$;

create function new_gift_card(
  p_cents int, p_origin text, p_user uuid, p_buyer text, p_recipient text,
  p_message text, p_checkout uuid, p_note text
) returns gift_cards
language plpgsql security definer set search_path = public as $$
declare
  v_months int;
  v_card gift_cards;
begin
  select s.gift_card_validity_months into v_months from settings s where s.id = 1;
  insert into gift_cards (
    code, initial_cents, balance_cents, origin, user_id, buyer_email,
    recipient_name, message, checkout_id, note, expires_at
  ) values (
    'VC' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
         || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
    p_cents, p_cents, p_origin, p_user, p_buyer, p_recipient, p_message, p_checkout, p_note,
    case when v_months is null then null else now() + make_interval(months => v_months) end
  ) returning * into v_card;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, checkout_id, note)
    values (v_card.id, p_cents, 'emission', p_checkout, p_note);
  return v_card;
end;
$$;

create function member_code(p_user uuid) returns text
language sql immutable set search_path = public as $$
  select 'VM' || upper(substr(replace(p_user::text, '-', ''), 1, 10))
$$;

create function loyalty_balance(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select (
    coalesce((select sum(c.loyalty_points) from checkouts c
              where c.user_id = p_user and c.order_code is not null
                and c.order_status is distinct from 'annulee'), 0)
    + coalesce((select sum(a.points) from loyalty_adjustments a where a.user_id = p_user), 0)
    - coalesce((select sum(r.points) from reward_redemptions r
                where r.user_id = p_user and r.status <> 'annulee'), 0)
  )::int
$$;

create function loyalty_summary(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'points', greatest(loyalty_balance(p_user), 0),
    'member_code', member_code(p_user),
    'history', coalesce((
      select jsonb_agg(h order by h.at desc) from (
        select c.created_at as at, 'Commande ' || c.order_code as label, c.loyalty_points as points
          from checkouts c
          where c.user_id = p_user and c.order_code is not null and c.loyalty_points > 0
            and c.order_status is distinct from 'annulee'
        union all
        select a.created_at, a.note, a.points from loyalty_adjustments a where a.user_id = p_user
        union all
        select r.created_at, r.title, -r.points from reward_redemptions r
          where r.user_id = p_user and r.status <> 'annulee'
      ) h
    ), '[]'::jsonb),
    'redemptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'code', r.code, 'title', r.title, 'points', r.points, 'status', r.status,
        'created_at', r.created_at, 'gift_code', g.code
      ) order by r.created_at desc)
      from reward_redemptions r
      left join gift_cards g on g.id = r.gift_card_id
      where r.user_id = p_user
    ), '[]'::jsonb)
  )
$$;

-- --- Carte cadeau : consultation
create function gift_card_lookup(p_code text)
returns table (code text, balance_cents int, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select g.code, g.balance_cents, g.expires_at
  from gift_cards g
  where g.code = gift_code_clean(p_code)
    and g.status = 'active'
    and (g.expires_at is null or g.expires_at > now())
$$;

create function my_gift_cards()
returns table (
  code text, initial_cents int, balance_cents int, status text, origin text,
  recipient_name text, expires_at timestamptz, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select g.code, g.initial_cents, g.balance_cents, g.status, g.origin,
         g.recipient_name, g.expires_at, g.created_at
  from gift_cards g
  where g.user_id = auth.uid()
  order by g.created_at desc
$$;

-- Achat sans compte : la carte se retrouve avec la référence du paiement et l'e-mail utilisé
create function gift_card_for_checkout(p_checkout uuid, p_email text)
returns table (
  code text, initial_cents int, balance_cents int, status text, origin text,
  recipient_name text, expires_at timestamptz, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select g.code, g.initial_cents, g.balance_cents, g.status, g.origin,
         g.recipient_name, g.expires_at, g.created_at
  from gift_cards g
  join checkouts c on c.id = g.checkout_id
  where c.id = p_checkout and c.email = lower(trim(p_email))
$$;

-- --- Carte cadeau : réservées au serveur de paiement
create function issue_gift_card(p_checkout uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_checkout checkouts%rowtype;
  v_card gift_cards;
  v_code text;
begin
  select g.code into v_code from gift_cards g where g.checkout_id = p_checkout;
  if found then
    return v_code; -- Stripe peut rappeler : une seule carte par paiement
  end if;
  select * into v_checkout from checkouts c where c.id = p_checkout;
  if not found then
    raise exception 'COMMANDE_INTROUVABLE';
  end if;
  v_card := new_gift_card(
    v_checkout.amount_cents, 'achat', v_checkout.user_id, v_checkout.email,
    v_checkout.payload -> 'gift' ->> 'recipientName',
    v_checkout.payload -> 'gift' ->> 'message',
    p_checkout, null
  );
  return v_card.code;
end;
$$;

-- Le montant est retiré de la carte dès la préparation du paiement : deux achats simultanés
-- ne peuvent pas utiliser le même solde.
create function gift_card_hold(p_code text, p_checkout uuid, p_cents int) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if p_cents is null or p_cents <= 0 then
    raise exception 'MONTANT_INVALIDE';
  end if;
  update gift_cards g set balance_cents = g.balance_cents - p_cents
    where g.code = gift_code_clean(p_code)
      and g.status = 'active'
      and (g.expires_at is null or g.expires_at > now())
      and g.balance_cents >= p_cents
    returning g.id into v_id;
  if v_id is null then
    raise exception 'CARTE_INSUFFISANTE';
  end if;
  update checkouts c set gift_card_id = v_id, gift_card_cents = p_cents where c.id = p_checkout;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, checkout_id)
    values (v_id, -p_cents, 'utilisation', p_checkout);
  return v_id;
end;
$$;

-- Paiement abandonné : le montant revient sur la carte, une seule fois
create function gift_card_release(p_checkout uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_card uuid;
  v_cents int;
begin
  update checkouts c set status = 'abandonnee'
    where c.id = p_checkout and c.status = 'en_attente' and c.gift_card_id is not null
    returning c.gift_card_id, c.gift_card_cents into v_card, v_cents;
  if v_card is null then
    return false;
  end if;
  update gift_cards g set balance_cents = g.balance_cents + v_cents where g.id = v_card;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, checkout_id)
    values (v_card, v_cents, 'liberation', p_checkout);
  return true;
end;
$$;

-- --- Fidélité : côté client
create function my_loyalty() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then null
    when s.loyalty_enabled then loyalty_summary(auth.uid())
  end
  from settings s
  where s.id = 1
$$;

create function redeem_reward(p_reward_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_reward rewards%rowtype;
  v_card gift_cards;
  v_code text;
begin
  if v_user is null then
    raise exception 'CONNEXION_REQUISE';
  end if;
  -- Deux demandes simultanées du même client ne peuvent pas dépenser les mêmes points
  perform pg_advisory_xact_lock(hashtext('fidelite-' || v_user::text));
  if not exists (select 1 from settings s where s.id = 1 and s.loyalty_enabled) then
    raise exception 'FIDELITE_INACTIVE';
  end if;
  select * into v_reward from rewards r
    where r.id = p_reward_id and r.published and r.points > 0;
  if not found then
    raise exception 'RECOMPENSE_INDISPONIBLE';
  end if;
  if loyalty_balance(v_user) < v_reward.points then
    raise exception 'POINTS_INSUFFISANTS';
  end if;
  v_code := 'RW' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  if v_reward.credit_euros is not null then
    v_card := new_gift_card(
      round(v_reward.credit_euros * 100)::int, 'recompense', v_user, null, null, null, null, v_reward.title
    );
  end if;
  insert into reward_redemptions (code, user_id, reward_id, title, points, status, gift_card_id, used_at)
    values (
      v_code, v_user, v_reward.id, v_reward.title, v_reward.points,
      case when v_card.id is null then 'en_attente' else 'utilisee' end,
      v_card.id,
      case when v_card.id is null then null else now() end
    );
  return loyalty_summary(v_user);
end;
$$;

-- --- Administration : chaque fonction vérifie elle-même le compte
create function admin_issue_gift_card(p_cents int, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_card gift_cards;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_cents is null or p_cents <= 0 then
    raise exception 'MONTANT_INVALIDE';
  end if;
  v_card := new_gift_card(p_cents, 'boutique', null, null, null, null, null, nullif(trim(p_note), ''));
  return v_card.code;
end;
$$;

create function admin_adjust_gift_card(p_id uuid, p_cents int, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_cents is null or p_cents = 0 or coalesce(trim(p_note), '') = '' then
    raise exception 'AJUSTEMENT_INVALIDE';
  end if;
  update gift_cards g set balance_cents = g.balance_cents + p_cents
    where g.id = p_id and g.balance_cents + p_cents >= 0;
  if not found then
    raise exception 'SOLDE_INSUFFISANT';
  end if;
  insert into gift_card_movements (gift_card_id, amount_cents, kind, note)
    values (p_id, p_cents, 'ajustement', trim(p_note));
end;
$$;

create function admin_set_gift_card_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  update gift_cards g set status = p_status where g.id = p_id;
end;
$$;

create function admin_loyalty_member(p_query text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_user auth.users%rowtype;
  v_clean text := gift_code_clean(p_query);
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  select * into v_user from auth.users u
    where lower(u.email) = lower(trim(p_query))
       or (length(v_clean) = 12 and member_code(u.id) = v_clean)
    limit 1;
  if not found then
    return null;
  end if;
  return loyalty_summary(v_user.id) || jsonb_build_object(
    'user_id', v_user.id,
    'email', v_user.email,
    'first_name', v_user.raw_user_meta_data ->> 'first_name',
    'last_name', v_user.raw_user_meta_data ->> 'last_name'
  );
end;
$$;

create function admin_adjust_points(p_user uuid, p_points int, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_points is null or p_points = 0 or coalesce(trim(p_note), '') = '' then
    raise exception 'AJUSTEMENT_INVALIDE';
  end if;
  insert into loyalty_adjustments (user_id, points, note) values (p_user, p_points, trim(p_note));
end;
$$;

-- Annuler rend les points ; un avoir déjà émis se gère depuis les cartes cadeaux
create function admin_set_redemption_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_status not in ('utilisee', 'annulee') then
    raise exception 'STATUT_INVALIDE';
  end if;
  update reward_redemptions r
    set status = p_status, used_at = case when p_status = 'utilisee' then now() end
    where r.id = p_id and r.status = 'en_attente';
  if not found then
    raise exception 'RECOMPENSE_DEJA_TRAITEE';
  end if;
end;
$$;

-- Le solde calculé par 005 est remplacé par my_loyalty()
drop function my_loyalty_points();

-- --- Droits. Supabase ouvre les nouvelles fonctions à tous : on referme explicitement.
do $$
declare
  f text;
begin
  foreach f in array array[
    'gift_code_clean(text)',
    'new_gift_card(int, text, uuid, text, text, text, uuid, text)',
    'member_code(uuid)',
    'loyalty_balance(uuid)',
    'loyalty_summary(uuid)',
    'award_order_points()',
    'gift_card_lookup(text)',
    'my_gift_cards()',
    'gift_card_for_checkout(uuid, text)',
    'issue_gift_card(uuid)',
    'gift_card_hold(text, uuid, int)',
    'gift_card_release(uuid)',
    'my_loyalty()',
    'redeem_reward(uuid)',
    'admin_issue_gift_card(int, text)',
    'admin_adjust_gift_card(uuid, int, text)',
    'admin_set_gift_card_status(uuid, text)',
    'admin_loyalty_member(text)',
    'admin_adjust_points(uuid, int, text)',
    'admin_set_redemption_status(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;

grant execute on function gift_card_lookup(text) to anon, authenticated, service_role;
grant execute on function gift_card_for_checkout(uuid, text) to anon, authenticated;
grant execute on function my_gift_cards() to authenticated;
grant execute on function my_loyalty() to authenticated;
grant execute on function redeem_reward(uuid) to authenticated;
grant execute on function issue_gift_card(uuid) to service_role;
grant execute on function gift_card_hold(text, uuid, int) to service_role;
grant execute on function gift_card_release(uuid) to service_role;
grant execute on function admin_issue_gift_card(int, text) to authenticated;
grant execute on function admin_adjust_gift_card(uuid, int, text) to authenticated;
grant execute on function admin_set_gift_card_status(uuid, text) to authenticated;
grant execute on function admin_loyalty_member(text) to authenticated;
grant execute on function admin_adjust_points(uuid, int, text) to authenticated;
grant execute on function admin_set_redemption_status(uuid, text) to authenticated;
