-- Rattachement, contrôle quotidien, stock VIP et produits éligibles. Comptes fictifs, jamais en production.
-- Rejouer : base de test vide, cercle_stub_supabase.sql, tables de rattachement_stub.sql, 032, 034 (deux fois) puis ce fichier.
create table resultats (cas text, ok boolean, detail text);
create function v(p_cas text, p_ok boolean, p_detail text default '') returns void language sql as $$ insert into resultats values (p_cas, coalesce(p_ok, false), p_detail) $$;
create function cmd(p_ref text, p_user uuid, p_channel text, p_cents int, p_code text default null, p_cancel boolean default false, p_qty int default 1) returns jsonb language sql as $$
  select cercle_ingest_shopify(jsonb_build_object('order_ref', p_ref, 'user_id', p_user, 'channel', p_channel, 'paid_at', now(), 'cancelled', p_cancel,
    'discount_codes', case when p_code is null then '[]'::jsonb else jsonb_build_array(p_code) end,
    'lines', jsonb_build_array(jsonb_build_object('line_ref', p_ref || '-1', 'variant_ref', 'v1', 'title', 'Parfum', 'quantity', p_qty, 'price_cents', p_cents,
      'allocations', case when p_code is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('cents', 1000, 'kind', 'code', 'code', p_code)) end)))) $$;
do $$
declare
  a uuid; b uuid; o uuid; m jsonb; x text; n int;
begin
  insert into auth.users (email) values ('a@test.local') returning id into a;
  insert into auth.users (email) values ('b@test.local') returning id into b;

  -- Fidélité actuelle, Cercle V2 désactivé
  update settings set loyalty_enabled = true, loyalty_points_per_euro = 1;
  perform card_order_points(a, '#1', 8550, false); perform card_order_points(a, '#1', 8550, false);
  perform v('V1 : points par carte comptés une fois', (select sum(points) from loyalty_adjustments where user_id = a) = 85);
  perform card_order_points(a, '#1', 8550, true); perform card_order_points(a, '#1', 8550, true);
  perform v('V1 : annulation reprend les points une fois', (select sum(points) from loyalty_adjustments where user_id = a) = 0);

  -- À qui est la commande ?
  m := cercle_member_of(null, ' vm-' || lower(substr(member_code(a), 3)) || ' ', 'gid://1', 'proche@test.local');
  perform v('carte reconnue malgré la mise en forme', m ->> 'user_id' = a::text and m ->> 'via' = 'carte');
  perform v('carte avec un autre e-mail : adresse non affichée', m ->> 'personnel' = 'false');
  perform v('carte d''un proche : compte Shopify non lié', not exists (select 1 from cercle_members where shopify_customer_id = 'gid://1'));
  m := cercle_member_of(null, member_code(a), null, 'A@test.local');
  perform v('carte avec le même e-mail : commande personnelle', m ->> 'personnel' = 'true');
  m := cercle_member_of(null, 'VM0000000000', null, 'b@test.local');
  perform v('carte inconnue : signalée, e-mail utilisé', m ->> 'carte_inconnue' = 'true' and m ->> 'user_id' = b::text);
  perform cercle_unknown_card('#9', 'VMxx'); perform cercle_unknown_card('#9', 'VMxx');
  perform v('carte inconnue : une seule alerte', (select count(*) from cercle_alerts where kind = 'carte_inconnue') = 1);
  m := cercle_member_of(null, null, 'gid://2', 'b@test.local');
  m := cercle_member_of(null, null, 'gid://2', 'nouvelle-adresse@test.local');
  perform v('compte Shopify retenu quand l''e-mail change', m ->> 'user_id' = b::text and m ->> 'via' = 'client_shopify');
  m := cercle_member_of(null, null, 'gid://2', null);
  perform v('vente sans e-mail rattachée au compte Shopify', m ->> 'user_id' = b::text);
  perform v('compte de l''app prioritaire', cercle_member_of(a::text, member_code(b), null, null) ->> 'user_id' = a::text);
  perform v('identifiant falsifié ignoré', cercle_member_of('nimporte', null, null, null) ->> 'user_id' is null
    and cercle_member_of(gen_random_uuid()::text, null, null, null) ->> 'user_id' is null);

  update cercle_rules set enabled = true; update cercle_rules set live_since = now() - interval '1 day';

  -- Boutique : le scan seul rapporte des points
  update settings set store_points_enabled = true;
  insert into cercle_vouchers (user_id, code, value_cents, tier, expires_at) values (a, 'CERCLE-TEST', 1000, 'bronze', now() + interval '1 month');
  perform cmd('#POS', a, 'boutique', 20000, 'CERCLE-TEST');
  perform v('caisse : pas de second crédit après le scan', not exists (select 1 from cercle_lines where order_ref = '#POS'));
  perform v('caisse : le bon est bien utilisé', (select status = 'utilise' and used_order = '#POS' from cercle_vouchers where code = 'CERCLE-TEST'));
  perform cmd('#POS', a, 'boutique', 20000, 'CERCLE-TEST', true); perform cmd('#POS', a, 'boutique', 20000, 'CERCLE-TEST', true);
  perform v('caisse annulée : bon rendu une seule fois', (select count(*) from cercle_vouchers where user_id = a and status = 'disponible') = 1);
  update settings set store_points_enabled = false;
  perform cmd('#POS2', a, 'boutique', 20000);
  perform v('sans scan, la caisse Shopify rapporte les points', exists (select 1 from cercle_lines where order_ref = '#POS2' and status_cents = 20000));

  -- Remboursement : notification et contrôle quotidien, un seul effet
  perform v('remboursement avant la commande : non perdu', cercle_refund_line('r1', '#W-1', 1) is null and not exists (select 1 from cercle_webhook_events where id = 'refund-line-r1'));
  perform cmd('#W', a, 'web', 5000, null, false, 3);
  perform cercle_refund_line('r1', '#W-1', 1); perform cercle_refund_line('r1', '#W-1', 1);
  perform v('même remboursement reçu deux fois', (select returned_quantity from cercle_lines where order_ref = '#W') = 1);
  perform cercle_refund_line('r2', '#W-1', 1);
  perform v('second remboursement distinct', (select returned_quantity from cercle_lines where order_ref = '#W') = 2);

  -- Stock VIP
  insert into cercle_vip_offers (title, kind, rate, variants, stock, quota_per_account, starts_at, ends_at)
    values ('Édition', 'ponctuelle', 25, array['v1'], 3, 5, now() - interval '1 hour', now() + interval '1 day') returning id into o;
  update cercle_vip_offers set state = 'validee' where id = o; update cercle_vip_offers set state = 'active' where id = o;
  insert into cercle_vip_codes (user_id, offer_id, code, old_codes) values (a, o, 'VIP-A', array['VIP-VIEUX']);
  perform cmd('#V1', a, 'web', 5000, 'VIP-A', false, 2); perform cmd('#V1', a, 'web', 5000, 'VIP-A', false, 2);
  perform v('stock VIP : baisse une fois par commande', (select stock from cercle_vip_offers where id = o) = 1);
  perform cmd('#V2', a, 'web', 5000, 'VIP-VIEUX');
  perform v('stock VIP épuisé, équipe prévenue', (select stock from cercle_vip_offers where id = o) = 0 and exists (select 1 from cercle_alerts where kind = 'stock_vip_epuise'));
  perform cmd('#V3', a, 'web', 5000, 'VIP-A');
  perform v('vente au-delà du stock signalée, jamais négatif', (select stock from cercle_vip_offers where id = o) = 0 and exists (select 1 from cercle_alerts where kind = 'stock_vip_depasse'));
  perform cercle_refund_line('r3', '#V1-1', 1);
  perform v('retour : stock VIP rendu', (select stock from cercle_vip_offers where id = o) = 1);
  begin update cercle_vip_offers set stock = 50 where id = o; x := 'accepté'; exception when others then x := sqlerrm; end;
  perform v('offre active toujours protégée', x = 'OFFRE_ACTIVE_A_SUSPENDRE', x);

  -- Produits éligibles et contrôle
  perform v('collection vide : toute la boutique', cercle_eligible_collection() is null);
  update cercle_rules set eligible_collection = ' eligible-cercle ';
  perform v('collection lue sans espaces', cercle_eligible_collection() = 'eligible-cercle');
  begin perform admin_cercle_controle(true); x := 'accepté'; exception when others then x := sqlerrm; end;
  perform v('contrôle réservé à l''administration', x = 'ACCES_REFUSE', x);
  insert into admins values (b); perform set_config('test.uid', b::text, true);
  perform v('administrateur : contrôle lancé', admin_cercle_controle(true) is not null);

end $$;
select v('secret et rattachement fermés aux clients',
  not has_table_privilege('authenticated', 'cercle_controle', 'select') and not has_table_privilege('anon', 'cercle_controle', 'select')
  and not has_function_privilege('authenticated', 'cercle_member_of(text,text,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'cercle_ingest_shopify(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'cercle_controle_lancer()', 'execute')
  and not has_function_privilege('anon', 'admin_cercle_controle(boolean)', 'execute'));
