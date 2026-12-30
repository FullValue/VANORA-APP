-- Bons, anniversaire et retours en boutique (035). Comptes fictifs, jamais en production.
-- Rejouer : base de test vide, vendeur_stub_supabase.sql, schema.sql, 001 à 034 dans l'ordre, 035 et 036 (deux fois) puis ce fichier.
create table resultats (cas text, ok boolean, detail text);
create function v(p_cas text, p_ok boolean, p_detail text default '') returns void language sql as $$ insert into resultats values (p_cas, coalesce(p_ok, false), p_detail) $$;
create function essai(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-4000-8000-0000000000a1', 'admin@example.com', '{"first_name":"Ada","last_name":"Martin"}'),
 ('30000000-0000-4000-8000-0000000000b1', 'samir@example.com', '{"first_name":"Samir","last_name":"Zed"}'),
 ('10000000-0000-4000-8000-0000000000c1', 'clara@example.com', '{"first_name":"Clara","last_name":"Dupont"}'),
 ('20000000-0000-4000-8000-0000000000d1', 'paul@example.com', '{"first_name":"Paul","last_name":"Petit"}');
insert into admins values ('00000000-0000-4000-8000-0000000000a1');
insert into sellers (user_id) values ('30000000-0000-4000-8000-0000000000b1');
update settings set loyalty_enabled = true, store_points_enabled = true where id = 1;
do $$
declare
  s uuid := '30000000-0000-4000-8000-0000000000b1'; ad uuid := '00000000-0000-4000-8000-0000000000a1';
  c uuid := '10000000-0000-4000-8000-0000000000c1'; p uuid := '20000000-0000-4000-8000-0000000000d1';
  carte text := member_code('10000000-0000-4000-8000-0000000000c1');
  b uuid; b2 uuid; an uuid; k uuid := gen_random_uuid(); k2 uuid := gen_random_uuid(); j jsonb; x text; old text;
  f text := 'select seller_benefit_purchase(%L, %L, %L, %s, %L, %L, %L)';
begin
  insert into cercle_vouchers (user_id, code, value_cents, tier, expires_at, shopify_discount_id) values (c, 'CERCLE-A', 2000, 'silver', now() + interval '1 month', 'gid://1') returning id into b;
  insert into cercle_vouchers (user_id, code, value_cents, tier, expires_at) values (c, 'CERCLE-PERIME', 1000, 'bronze', now() - interval '1 day') returning id into b2;
  perform set_config('test.uid', s::text, true);
  perform v('Cercle éteint : aucun avantage montré', seller_benefits(carte) = '{"open": false}');
  perform v('Cercle éteint : bon refusé', essai(format(f, s, k, carte, 20000, 'bon', b, false)) = 'POINTS_BOUTIQUE_INACTIFS');
  update cercle_rules set enabled = true; update cercle_rules set live_since = now() - interval '1 day', return_days = 0;

  j := seller_benefits(carte);
  perform v('le vendeur voit le bon valable seulement', jsonb_array_length(j -> 'vouchers') = 1 and j -> 'vouchers' -> 0 ->> 'value_cents' = '2000');
  perform v('le code du bon n''est jamais montré', j::text not like '%CERCLE-%' and j::text not like '%gid%');
  perform v('un client ne voit pas les avantages d''un autre', essai(format('select set_config(''test.uid'', %L, true); select seller_benefits(%L)', p, carte)) = 'ACCES_REFUSE');
  perform set_config('test.uid', s::text, true);

  perform v('149,99 € : refusé', essai(format(f, s, k, carte, 14999, 'bon', b, false)) = 'MINIMUM_NON_ATTEINT');
  perform v('bon périmé : refusé', essai(format(f, s, k, carte, 20000, 'bon', b2, false)) = 'AVANTAGE_INDISPONIBLE');
  perform v('bon d''un autre membre : refusé', essai(format(f, s, k, member_code(p), 20000, 'bon', b, false)) = 'AVANTAGE_INDISPONIBLE');
  perform v('compte qui n''est pas vendeur : refusé', essai(format(f, p, k, carte, 20000, 'bon', b, false)) = 'ACCES_REFUSE');
  perform v('sa propre carte : refusé', essai(format(f, s, k, member_code(s), 20000, 'bon', b, false)) = 'PROPRE_CARTE');
  perform v('contrôle : code à couper, rien d''enregistré', seller_benefit_purchase(s, k, carte, 15000, 'bon', b, false) = '{"discount_id": "gid://1"}'
    and (select status from cercle_vouchers where id = b) = 'disponible' and not exists (select 1 from cercle_lines));

  j := seller_benefit_purchase(s, k, carte, 15000, 'bon', b, true) -> 'done';
  perform v('150 € avec un bon de 20 € : 130 € et 130 points', j ->> 'amount_cents' = '13000' and j ->> 'saving_cents' = '2000' and j ->> 'points' = '130', j::text);
  perform v('registre : motif et points sur le net payé', exists (select 1 from cercle_lines where user_id = c and reason = 'BON' and net_cents = 13000 and status_cents = 13000 and voucher_cents = 13000));
  perform v('bon utilisé', (select status = 'utilise' and used_order = 'BOUTIQUE-' || k from cercle_vouchers where id = b));
  perform v('même clé rejouée : même réponse, un seul achat', seller_benefit_purchase(s, k, carte, 15000, 'bon', b, true) -> 'done' = j and (select count(*) from cercle_lines) = 1);
  perform v('même clé, autre montant : refusé', essai(format(f, s, k, carte, 16000, 'bon', b, true)) = 'OPERATION_INVALIDE');
  perform v('bon déjà utilisé : refusé', essai(format(f, s, k2, carte, 20000, 'bon', b, true)) = 'AVANTAGE_INDISPONIBLE');
  perform v('journal du vendeur', exists (select 1 from staff_journal where user_id = s and action = 'achat' and amount_cents = 13000 and detail like '%bon de%'));
  perform v('aucune alerte sur un achat normal', not exists (select 1 from cercle_alerts));

  -- Le même bon arrive aussi d'une commande en ligne
  perform cercle_ingest_order(jsonb_build_object('order_ref', '#D', 'user_id', c, 'channel', 'web', 'paid_at', now(), 'discount_codes', jsonb_build_array('CERCLE-A'),
    'lines', jsonb_build_array(jsonb_build_object('line_ref', 'd1', 'title', 'P', 'quantity', 1, 'price_cents', 20000, 'allocations', jsonb_build_array(jsonb_build_object('cents', 2000, 'kind', 'code', 'code', 'CERCLE-A'))))));
  perform v('bon servi deux fois : une alerte', (select count(*) from cercle_alerts where kind = 'bon_deux_fois') = 1);

  -- Anniversaire VIP, sans plafond : 600 € → 120 €
  insert into cercle_birthdays (user_id, year, rate, tier, starts_at, ends_at, code, shopify_discount_id) values (c, 2000, 20, 'vip', now() - interval '1 day', now() + interval '20 days', 'ANNIV-A', 'gid://2') returning id into an;
  perform v('anniversaire proposé', seller_benefits(carte) -> 'birthday' ->> 'rate' = '20');
  j := seller_benefit_purchase(s, k2, carte, 60000, 'anniversaire', an, true) -> 'done';
  perform v('anniversaire −20 % sur 600 € : 480 €', j ->> 'amount_cents' = '48000' and j ->> 'saving_cents' = '12000');
  perform v('anniversaire : une seule fois', essai(format(f, s, gen_random_uuid(), carte, 60000, 'anniversaire', an, true)) = 'AVANTAGE_INDISPONIBLE');

  -- Retours
  perform v('un vendeur n''annule pas un achat', essai(format('select admin_cercle_cancel_store(%L)', 'BOUTIQUE-' || k)) = 'ACCES_REFUSE');
  perform set_config('test.uid', ad::text, true);
  perform admin_cercle_cancel_store('BOUTIQUE-' || k);
  perform v('achat rapporté : bon rendu une fois, avec un nouveau code', (select count(*) from cercle_vouchers where restored_from = b and status = 'disponible' and code <> 'CERCLE-A' and shopify_discount_id is null) = 1);
  perform v('annulé une seule fois', essai(format('select admin_cercle_cancel_store(%L)', 'BOUTIQUE-' || k)) = 'ACHAT_DEJA_ANNULE');
  perform admin_cercle_cancel_store('BOUTIQUE-' || k2);
  perform v('anniversaire rendu avec un nouveau code', (select status = 'disponible' and code <> 'ANNIV-A' and shopify_discount_id is null from cercle_birthdays where id = an));
  perform v('commande Shopify : non annulable ici', essai($q$select admin_cercle_cancel_store('#D')$q$) = 'ACHAT_DEJA_ANNULE');
  perform v('retours journalisés', (select count(*) from cercle_audit where action = 'retour_boutique') = 2);

  -- Achat simple de 500 € puis rapporté : statut, bons et cadeau repris
  perform cercle_ingest_order(jsonb_build_object('order_ref', 'BOUTIQUE-S', 'user_id', p, 'channel', 'boutique', 'paid_at', now() - interval '1 minute',
    'lines', jsonb_build_array(jsonb_build_object('line_ref', 's1', 'title', 'Achat', 'quantity', 1, 'price_cents', 50000))));
  perform v('achat de 500 € : Silver, deux bons, un cadeau', cercle_tier(p) = 'silver' and (select count(*) from cercle_vouchers where user_id = p and status = 'disponible') = 2 and (select count(*) from cercle_gift_rights where user_id = p and status = 'ouvert') = 1);
  perform admin_cercle_cancel_store('BOUTIQUE-S');
  perform v('rapporté : tout est repris', cercle_tier(p) = 'bronze' and not exists (select 1 from cercle_vouchers where user_id = p and status = 'disponible') and not exists (select 1 from cercle_gift_rights where user_id = p and status = 'ouvert'));

  -- 1 € payé = 1 point, promotions comprises (036)
  insert into cercle_public_campaigns (title, starts_at, ends_at, variants) values ('Noël', now() - interval '1 day', now() + interval '1 day', array['promo']);
  perform cercle_ingest_order(jsonb_build_object('order_ref', '#N1', 'user_id', p, 'channel', 'web', 'paid_at', now(), 'lines', jsonb_build_array(
    jsonb_build_object('line_ref', 'n1', 'variant_ref', 'promo', 'title', 'Promo', 'quantity', 2, 'price_cents', 10400),
    jsonb_build_object('line_ref', 'n2', 'title', 'Remise automatique', 'quantity', 1, 'price_cents', 10000, 'allocations', jsonb_build_array(jsonb_build_object('cents', 2000, 'kind', 'automatic'))),
    jsonb_build_object('line_ref', 'n3', 'title', 'Carte cadeau', 'quantity', 1, 'price_cents', 5000, 'gift_card', true))));
  perform v('promotion déclarée : points sur le prix payé', (select reason = 'PUBLIC' and status_cents = 20800 and voucher_cents = 20800 from cercle_lines where line_ref = 'n1'));
  perform v('remise automatique : points sur le net', (select reason = 'PUBLIC' and status_cents = 8000 and voucher_cents = 8000 from cercle_lines where line_ref = 'n2'));
  perform v('carte cadeau : toujours 0 point', (select status_cents = 0 and voucher_cents = 0 from cercle_lines where line_ref = 'n3'));
  perform v('tarif VIP : statut seulement', (select status_cents = 100 and voucher_cents = 0 from cercle_credits('TARIF_VIP', 100)));
  update cercle_rules set public_points = false;
  perform v('réglage éteint : 0 point sur les promotions, comme le cahier des charges', (select status_cents = 0 and voucher_cents = 0 from cercle_credits('PUBLIC', 100)));
  perform v('réglage changé : les achats passés gardent leurs points', (select status_cents = 20800 from cercle_lines where line_ref = 'n1'));
end $$;
select v('fonctions fermées', not has_function_privilege('authenticated', 'seller_benefit_purchase(uuid,uuid,text,int,text,uuid,boolean)', 'execute')
  and not has_function_privilege('anon', 'seller_benefits(text)', 'execute') and has_function_privilege('service_role', 'seller_benefit_purchase(uuid,uuid,text,int,text,uuid,boolean)', 'execute'));
