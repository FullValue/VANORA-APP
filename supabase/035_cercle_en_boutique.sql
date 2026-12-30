-- Le Cercle VANORA en boutique, avec le scanner de l'espace vendeur : utiliser un bon ou l'offre anniversaire,
-- et annuler un achat quand le client rapporte ses articles.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 034 et avant de redéployer la fonction « cercle ». Rejouable.

-- --- 1. Avantages du client, montrés au vendeur après le scan. Jamais les codes : ils serviraient en ligne.
create or replace function seller_benefits(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  perform require_staff();
  if not cercle_is_open() or not rate_limit_hit('avantages-' || auth.uid(), 40, 60) then
    return jsonb_build_object('open', false);
  end if;
  v_user := scanned_member(p_code);
  if v_user is null or v_user = auth.uid() then
    return jsonb_build_object('open', false);
  end if;
  perform cercle_settle(v_user);
  return jsonb_build_object(
    'open', true,
    'tier', cercle_tier(v_user),
    'min_cents', (select voucher_min_cents from cercle_rules where id = 1),
    'vouchers', coalesce((
      select jsonb_agg(jsonb_build_object('id', v.id, 'value_cents', v.value_cents, 'expires_at', v.expires_at) order by v.expires_at)
      from cercle_vouchers v where v.user_id = v_user and v.status = 'disponible' and v.expires_at > now()
    ), '[]'::jsonb),
    'birthday', (
      select jsonb_build_object('id', b.id, 'rate', b.rate, 'expires_at', b.ends_at)
      from cercle_birthdays b
      where b.user_id = v_user and b.status = 'disponible' and b.starts_at <= now() and b.ends_at > now()
      order by b.year desc limit 1
    )
  );
end;
$$;

-- --- 2. Achat réglé avec un avantage. Appelée par la fonction serveur « cercle », jamais par l'app : le code doit d'abord
-- être coupé dans Shopify. p_final = false : contrôle seulement, et code à couper ; true : enregistrement.
-- p_cents : articles au prix hors remise, avant l'avantage.
create or replace function seller_benefit_purchase(
  p_staff uuid, p_key uuid, p_code text, p_cents int, p_kind text, p_benefit uuid, p_final boolean
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_request text := md5(concat_ws('|', 'avantage', gift_code_clean(p_code), p_cents, p_kind, p_benefit));
  o staff_operations;
  s settings;
  r cercle_rules;
  v_user uuid;
  v_saving int;
  v_net int;
  v_discount text;
  v_offer text;
  v_label text;
  v_result jsonb;
begin
  if not exists (select 1 from admins where user_id = p_staff) and not exists (select 1 from sellers where user_id = p_staff) then
    raise exception 'ACCES_REFUSE';
  end if;
  if p_key is null then
    raise exception 'OPERATION_INVALIDE';
  end if;
  -- Même clé : même réponse, sans second effet
  if p_final then
    insert into staff_operations (key, user_id, request) values (p_key, p_staff, v_request) on conflict do nothing;
  end if;
  select * into o from staff_operations where key = p_key;
  if found and (o.user_id <> p_staff or o.request <> v_request) then
    raise exception 'OPERATION_INVALIDE';
  end if;
  if o.result is not null then
    return jsonb_build_object('done', o.result);
  end if;

  v_user := scanned_member(p_code);
  if v_user is null then
    raise exception 'CARTE_INCONNUE';
  end if;
  if v_user = p_staff then
    raise exception 'PROPRE_CARTE';
  end if;
  select * into s from settings where id = 1;
  if not (s.store_points_enabled and s.loyalty_enabled) or not cercle_is_open() then
    raise exception 'POINTS_BOUTIQUE_INACTIFS';
  end if;
  if p_cents is null or p_cents <= 0 then
    raise exception 'MONTANT_INVALIDE';
  end if;
  if p_cents > round(s.store_purchase_max_euros * 100) then
    raise exception 'MONTANT_TROP_ELEVE';
  end if;
  select * into r from cercle_rules where id = 1;
  perform pg_advisory_xact_lock(hashtext('cercle-' || v_user::text));

  if p_kind = 'bon' then
    select least(v.value_cents, p_cents), v.shopify_discount_id, v.code, 'bon de ' || euros_label(v.value_cents)
      into v_saving, v_discount, v_offer, v_label
      from cercle_vouchers v
      where v.id = p_benefit and v.user_id = v_user and v.status = 'disponible' and v.expires_at > now() for update;
    if v_offer is not null and p_cents < r.voucher_min_cents then
      raise exception 'MINIMUM_NON_ATTEINT';
    end if;
  elsif p_kind = 'anniversaire' then
    select round(p_cents * b.rate / 100.0)::int, b.shopify_discount_id, b.code, 'anniversaire −' || b.rate || ' %'
      into v_saving, v_discount, v_offer, v_label
      from cercle_birthdays b
      where b.id = p_benefit and b.user_id = v_user and b.status = 'disponible' and b.starts_at <= now() and b.ends_at > now() for update;
  end if;
  if v_offer is null then
    raise exception 'AVANTAGE_INDISPONIBLE';
  end if;
  v_net := p_cents - v_saving;
  if not p_final then
    return jsonb_build_object('discount_id', v_discount);
  end if;

  -- Registre commun : la ligne porte son motif, le bon passe à « utilisé », les points portent sur le net payé
  perform cercle_ingest_order(jsonb_build_object(
    'order_ref', 'BOUTIQUE-' || p_key, 'user_id', v_user, 'channel', 'boutique', 'paid_at', now(),
    'discount_codes', jsonb_build_array(v_offer),
    'lines', jsonb_build_array(jsonb_build_object(
      'line_ref', p_key, 'title', 'Achat en boutique', 'quantity', 1, 'price_cents', p_cents,
      'allocations', jsonb_build_array(jsonb_build_object('cents', v_saving, 'kind', 'code', 'code', v_offer))))));
  perform notify_client(v_user, 'fidelite', 'Achat en boutique enregistré',
    'Votre avantage a été utilisé : ' || v_label || '. ' || v_net / 100 || ' points à venir, une fois le délai de retour passé.', 'screen:loyalty');
  insert into staff_journal (user_id, actor, action, amount_cents, points, detail)
    values (p_staff, coalesce(short_name(p_staff), 'Équipe VANORA'), 'achat', v_net, v_net / 100,
      coalesce(short_name(v_user), 'Membre') || ' · ' || v_label);
  v_result := jsonb_build_object('type', 'achat', 'member', md5(v_user::text), 'amount_cents', v_net, 'saving_cents', v_saving,
    'points', v_net / 100, 'pending', true, 'total', member_points(v_user));
  update staff_operations set result = v_result where key = p_key;
  return jsonb_build_object('done', v_result);
end;
$$;

-- Un même bon passé en ligne et en boutique au même instant : signalé à l'équipe, sans débiter le membre
create or replace function cercle_double_use() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reason = 'BON' and exists (
       select 1 from cercle_vouchers v where v.code = new.offer_ref and v.status = 'utilise' and v.used_order <> new.order_ref)
     and not exists (select 1 from cercle_alerts where order_ref = new.order_ref and kind = 'bon_deux_fois') then
    perform cercle_alert(new.user_id, new.order_ref, 'bon_deux_fois',
      'Commande ' || new.order_ref || ' : le bon utilisé avait déjà servi sur un autre achat.');
  end if;
  return null;
end;
$$;
drop trigger if exists cercle_double_use on cercle_lines;
create trigger cercle_double_use after insert on cercle_lines for each row execute function cercle_double_use();

-- --- 3. Achat rapporté : points, statut, bons et cadeaux indus sont repris comme pour un remboursement Shopify.
-- Retour partiel : annuler l'achat, puis scanner de nouveau la carte avec le montant conservé.
create or replace function admin_cercle_cancel_store(p_order text) returns void
language plpgsql security definer set search_path = public as $$
declare
  l cercle_lines;
begin
  if not is_admin() then
    raise exception 'ACCES_REFUSE';
  end if;
  -- Seuls les achats scannés : ceux de Shopify s'annulent dans Shopify, qui fait foi pour les remboursements
  select * into l from cercle_lines where order_ref = p_order and order_ref like 'BOUTIQUE-%' for update;
  if not found or l.returned_quantity >= l.quantity then
    raise exception 'ACHAT_DEJA_ANNULE';
  end if;
  perform cercle_cancel_order(p_order);
  -- L'offre anniversaire rendue repart avec un nouveau code : l'ancien a été coupé dans Shopify
  if l.reason = 'ANNIVERSAIRE' then
    update cercle_birthdays set code = cercle_code('ANNIV'), shopify_discount_id = null
      where code = l.offer_ref and status = 'disponible';
  end if;
  insert into cercle_audit (author, author_email, entity, entity_id, action, before, after)
    values (auth.uid(), (select email from auth.users where id = auth.uid()), 'cercle_lines', l.id::text, 'retour_boutique',
      to_jsonb(l), (select to_jsonb(x) from cercle_lines x where x.id = l.id));
end;
$$;
revoke all on function cercle_double_use() from public, anon, authenticated;
revoke all on function seller_benefit_purchase(uuid, uuid, text, int, text, uuid, boolean) from public, anon, authenticated;
grant execute on function seller_benefit_purchase(uuid, uuid, text, int, text, uuid, boolean) to service_role;
revoke all on function seller_benefits(text) from public, anon;
grant execute on function seller_benefits(text) to authenticated;
revoke all on function admin_cercle_cancel_store(text) from public, anon;
grant execute on function admin_cercle_cancel_store(text) to authenticated;

select 'installé' as cercle_en_boutique;
