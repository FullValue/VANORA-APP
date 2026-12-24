-- Rejouer : base Postgres de test vide, puis cercle_stub_supabase.sql, 032_cercle_v2.sql et ce fichier. Jamais en production.
-- Recette du cahier des charges, comptes fictifs locaux uniquement
\set ON_ERROR_STOP 1
update cercle_rules set enabled = true;
update cercle_rules set live_since = now() - interval '2 years';
create table resultats (cas text, ok boolean, detail text);

-- Commande de test : lignes { reason, net } validées tout de suite
create function t_user(p text) returns uuid language sql as $$ insert into auth.users (email) values (p || '@test.local') returning id $$;
create function t_order(p_user uuid, p_ref text, p_days_ago int, p_lines jsonb) returns void language plpgsql as $$
declare l jsonb; i int := 0; c record;
begin
  for l in select * from jsonb_array_elements(p_lines) loop
    i := i + 1;
    select * into c from cercle_credits(l->>'reason', (l->>'net')::int);
    insert into cercle_lines (user_id, order_ref, line_ref, title, paid_at, quantity, net_cents, reason, status_cents, voucher_cents, validate_after, rules_version)
      values (p_user, p_ref, i::text, coalesce(l->>'title', 'article'), now() - make_interval(days => p_days_ago), 1, (l->>'net')::int, l->>'reason', c.status_cents, c.voucher_cents, now() - interval '1 second', 'V2.0');
  end loop;
  perform cercle_settle(p_user);
end $$;
create function t_state(p_user uuid) returns text language sql as $$
  select format('rang=%s statut=%s jours=%s reliquat=%s bons=%s cadeaux=%s',
    cercle_tier(p_user), (cercle_window(p_user, now())).status_cents/100, (cercle_window(p_user, now())).days,
    coalesce((select voucher_cents/100 from cercle_members where user_id = p_user), 0),
    coalesce((select string_agg((value_cents/100)::text || '€' || case status when 'annule' then '(annulé)' when 'utilise' then '(utilisé)' else '' end, '+' order by issued_at, value_cents) from cercle_vouchers where user_id = p_user), '-'),
    coalesce((select string_agg(tier || ':' || status, ',' order by tier) from cercle_gift_rights where user_id = p_user), '-'))
$$;
create function t_check(p_cas text, p_user uuid, p_expected text) returns void language sql as $$
  insert into resultats values (p_cas, t_state(p_user) = p_expected, t_state(p_user) || case when t_state(p_user) <> p_expected then '   ATTENDU: ' || p_expected else '' end)
$$;
create function t_vip(p_user uuid, p_voucher int) returns void language sql as $$
  insert into cercle_tier_grants (user_id, tier, until) values (p_user, 'silver', now() + interval '6 months'), (p_user, 'vip', now() + interval '6 months');
  insert into cercle_gift_rights (user_id, tier, status) values (p_user, 'silver', 'remis'), (p_user, 'vip', 'remis');
  insert into cercle_members (user_id, voucher_cents) values (p_user, p_voucher);
$$;

do $$ declare u uuid;
begin
  -- 01 · Premier seuil : 199,99 € puis 0,01 € = un seul bon Bronze de 10 €, compteur à zéro
  u := t_user('cas01');
  perform t_order(u, 'C01-A', 5, '[{"reason":"HORS_REMISE","net":19999}]');
  perform t_order(u, 'C01-B', 4, '[{"reason":"HORS_REMISE","net":1}]');
  perform t_check('01 Premier seuil', u, 'rang=bronze statut=200 jours=2 reliquat=0 bons=10€ cadeaux=-');

  -- 02 · Changement de statut : 500 → Silver ; 1100 sur deux jours → Silver ; 3e jour → VIP
  u := t_user('cas02');
  perform t_order(u, 'C02-A', 30, '[{"reason":"HORS_REMISE","net":50000}]');
  perform t_check('02a 500 points', u, 'rang=silver statut=500 jours=1 reliquat=100 bons=10€+10€ cadeaux=silver:ouvert');
  perform t_order(u, 'C02-B', 20, '[{"reason":"HORS_REMISE","net":60000}]');
  perform t_check('02b 1100 sur deux jours', u, 'rang=silver statut=1100 jours=2 reliquat=100 bons=10€+10€+20€+20€+20€ cadeaux=silver:ouvert');
  perform t_order(u, 'C02-C', 10, '[{"reason":"HORS_REMISE","net":100}]');
  perform t_check('02c troisieme jour', u, 'rang=vip statut=1101 jours=3 reliquat=101 bons=10€+10€+20€+20€+20€ cadeaux=silver:ouvert,vip:ouvert');

  -- 03 · Tarif VIP seul : 199 points vers le bon + 210 € VIP → +210 statut, reliquat 199, aucun bon
  u := t_user('cas03'); perform t_vip(u, 19900);
  perform t_order(u, 'C03', 3, '[{"reason":"TARIF_VIP","net":21000}]');
  perform t_check('03 Tarif VIP seul', u, 'rang=vip statut=210 jours=1 reliquat=199 bons=- cadeaux=silver:remis,vip:remis');

  -- 04 · Panier mixte : 140 + 210 € VIP + 60 € hors remise → +270 statut, un bon de 20 €, 0 restant
  u := t_user('cas04'); perform t_vip(u, 14000);
  perform t_order(u, 'C04', 3, '[{"reason":"TARIF_VIP","net":21000,"title":"flacon VIP"},{"reason":"HORS_REMISE","net":6000}]');
  perform t_check('04 Panier mixte', u, 'rang=vip statut=270 jours=1 reliquat=0 bons=20€ cadeaux=silver:remis,vip:remis');
  -- 05 · Retour du flacon VIP : −210 statut, bon conservé, 60 de statut gardés
  perform cercle_return_line('C04', '1', 1);
  perform t_check('05 Retour flacon VIP', u, 'rang=vip statut=60 jours=1 reliquat=0 bons=20€ cadeaux=silver:remis,vip:remis');

  -- 06 · Retour hors remise (depuis le 04) : −60 statut, bon non utilisé annulé, 140 vers le bon
  u := t_user('cas06'); perform t_vip(u, 14000);
  perform t_order(u, 'C06', 3, '[{"reason":"TARIF_VIP","net":21000},{"reason":"HORS_REMISE","net":6000}]');
  perform cercle_return_line('C06', '2', 1);
  perform t_check('06 Retour hors remise', u, 'rang=vip statut=210 jours=1 reliquat=140 bons=20€(annulé) cadeaux=silver:remis,vip:remis');

  -- Exemple page 2 : VIP avec 160 points, 300 € hors remise → 2 bons de 20 €, reste 60
  u := t_user('p2a'); perform t_vip(u, 16000);
  perform t_order(u, 'P2A', 3, '[{"reason":"HORS_REMISE","net":30000}]');
  perform t_check('p2 300 hors remise', u, 'rang=vip statut=300 jours=1 reliquat=60 bons=20€+20€ cadeaux=silver:remis,vip:remis');
  -- 210 € en offre publique + 60 € hors remise → +60 / +60, un bon, reste 20
  u := t_user('p2d'); perform t_vip(u, 16000);
  perform t_order(u, 'P2D', 3, '[{"reason":"PUBLIC","net":21000},{"reason":"HORS_REMISE","net":6000}]');
  perform t_check('p2 public + hors remise', u, 'rang=vip statut=60 jours=1 reliquat=20 bons=20€ cadeaux=silver:remis,vip:remis');

  -- Exemple page 4 : cinq achats 200, 200, 100, 300, 300 sur cinq jours
  u := t_user('p4');
  perform t_order(u, 'P4-1', 50, '[{"reason":"HORS_REMISE","net":20000}]');
  perform t_check('p4 achat 1', u, 'rang=bronze statut=200 jours=1 reliquat=0 bons=10€ cadeaux=-');
  perform t_order(u, 'P4-2', 40, '[{"reason":"HORS_REMISE","net":20000}]');
  perform t_order(u, 'P4-3', 30, '[{"reason":"HORS_REMISE","net":10000}]');
  perform t_check('p4 achat 3', u, 'rang=silver statut=500 jours=3 reliquat=100 bons=10€+10€ cadeaux=silver:ouvert');
  perform t_order(u, 'P4-4', 20, '[{"reason":"HORS_REMISE","net":30000}]');
  perform t_check('p4 achat 4', u, 'rang=silver statut=800 jours=4 reliquat=0 bons=10€+10€+20€+20€ cadeaux=silver:ouvert');
  perform t_order(u, 'P4-5', 10, '[{"reason":"HORS_REMISE","net":30000}]');
  perform t_check('p4 achat 5', u, 'rang=vip statut=1100 jours=5 reliquat=100 bons=10€+10€+20€+20€+20€ cadeaux=silver:ouvert,vip:ouvert');

  -- Passage Silver : un premier panier de 500 € → deux bons de 10 €, cadeau Silver, 100 restants
  u := t_user('silver500');
  perform t_order(u, 'S500', 2, '[{"reason":"HORS_REMISE","net":50000}]');
  perform t_check('Passage Silver 500', u, 'rang=silver statut=500 jours=1 reliquat=100 bons=10€+10€ cadeaux=silver:ouvert');

  -- 10 · Cadeaux : pas de doublon après retour puis nouvelle montée
  u := t_user('cas10');
  perform t_order(u, 'C10-A', 9, '[{"reason":"HORS_REMISE","net":50000}]');
  perform cercle_cancel_order('C10-A');
  perform t_check('10a retour du passage Silver', u, 'rang=bronze statut=0 jours=0 reliquat=0 bons=10€(annulé)+10€(annulé) cadeaux=silver:annule');
  perform t_order(u, 'C10-B', 8, '[{"reason":"HORS_REMISE","net":50000}]');
  perform t_check('10b remontée Silver', u, 'rang=silver statut=500 jours=1 reliquat=100 bons=10€(annulé)+10€(annulé)+10€+10€ cadeaux=silver:ouvert');
  perform cercle_settle(u);
  perform t_check('10c nouvelle connexion', u, 'rang=silver statut=500 jours=1 reliquat=100 bons=10€(annulé)+10€(annulé)+10€+10€ cadeaux=silver:ouvert');

  -- 11 · Doublons : une notification rejouée n'a aucun effet, un remboursement rejoué non plus
  insert into resultats values ('11a notification rejouée', cercle_first_delivery('evt-1', 'orders/create') and not cercle_first_delivery('evt-1', 'orders/create'), '');
  u := t_user('cas11');
  perform t_order(u, 'C11', 5, '[{"reason":"HORS_REMISE","net":30000}]');
  perform cercle_return_line('C11', '1', 1);
  perform cercle_return_line('C11', '1', 1);
  perform t_check('11b remboursement rejoué', u, 'rang=bronze statut=0 jours=0 reliquat=0 bons=10€(annulé) cadeaux=-');
end $$;

-- 07 · Échéance : six mois calendaires, fin du jour heure de Paris ; 31 août → 28 février
insert into resultats select '07 échéance 31 août', cercle_end_of_day(('2026-08-31'::date + interval '6 months')::date) = '2027-02-28 23:59:59.999999+01', cercle_end_of_day(('2026-08-31'::date + interval '6 months')::date)::text;

-- 08 · Anniversaire VIP : taux 20 % figé le jour J
do $$ declare u uuid; b record; begin
  u := t_user('anniv'); perform t_vip(u, 0);
  perform t_order(u, 'AN', 40, '[{"reason":"HORS_REMISE","net":1000}]');
  update cercle_members set birth_day = extract(day from (now() at time zone 'Europe/Paris'))::int, birth_month = extract(month from (now() at time zone 'Europe/Paris'))::int where user_id = u;
  perform cercle_settle(u);
  select * into b from cercle_birthdays where user_id = u;
  insert into resultats values ('08 anniversaire VIP 20 %', b.rate = 20 and b.ends_at > now() + interval '29 days', 'taux=' || b.rate || ' fin=' || b.ends_at);
  perform cercle_settle(u);
  insert into resultats values ('08b une seule fois par an', (select count(*) from cercle_birthdays where user_id = u) = 1, '');
end $$;

-- 09 · Offre publique : à Noël, ligne remisée sans code → 0 point, aucun jour acquis
do $$ declare u uuid; v_var text := 'gid://shopify/ProductVariant/1'; begin
  u := t_user('noel');
  insert into cercle_public_campaigns (title, starts_at, ends_at, variants) values ('Noël', now() - interval '10 days', now() + interval '10 days', array[v_var]);
  perform cercle_ingest_order(jsonb_build_object('order_ref', '#N1', 'user_id', u, 'channel', 'boutique', 'paid_at', now() - interval '5 days',
    'lines', jsonb_build_array(jsonb_build_object('line_ref', 'l1', 'variant_ref', v_var, 'title', 'Coffret Noël', 'quantity', 1, 'price_cents', 21000, 'allocations', '[]'::jsonb))));
  insert into resultats values ('09 offre publique sans code', (select reason = 'PUBLIC' and status_cents = 0 from cercle_lines where order_ref = '#N1') and t_state(u) like 'rang=bronze statut=0 jours=0%', t_state(u));
  -- Remise automatique Shopify → PUBLIC ; remise inconnue → à vérifier, points en attente
  perform cercle_ingest_order(jsonb_build_object('order_ref', '#N2', 'user_id', u, 'channel', 'web', 'paid_at', now(),
    'lines', jsonb_build_array(
      jsonb_build_object('line_ref', 'a', 'variant_ref', 'x', 'title', 'auto', 'quantity', 1, 'price_cents', 10000, 'allocations', jsonb_build_array(jsonb_build_object('cents', 1000, 'kind', 'automatic'))),
      jsonb_build_object('line_ref', 'b', 'variant_ref', 'y', 'title', 'manuel', 'quantity', 1, 'price_cents', 10000, 'allocations', jsonb_build_array(jsonb_build_object('cents', 1000, 'kind', 'manual'))),
      jsonb_build_object('line_ref', 'c', 'variant_ref', 'z', 'title', 'carte', 'quantity', 1, 'price_cents', 5000, 'gift_card', true, 'allocations', '[]'::jsonb),
      jsonb_build_object('line_ref', 'd', 'variant_ref', 'w', 'title', 'plein tarif', 'quantity', 2, 'price_cents', 7500, 'allocations', '[]'::jsonb))));
  insert into resultats select '09b classement des lignes', string_agg(line_ref || '=' || reason || ':' || status_cents, ' ' order by line_ref) = 'a=PUBLIC:0 b=A_VERIFIER:0 c=CARTE_CADEAU:0 d=HORS_REMISE:15000', string_agg(line_ref || '=' || reason || ':' || status_cents, ' ' order by line_ref) from cercle_lines where order_ref = '#N2';
  insert into resultats values ('09c alerte au support', exists (select 1 from cercle_alerts where order_ref = '#N2' and kind = 'tarif_incertain'), '');
  insert into resultats values ('09d points en attente avant remise', (select bool_and(state = 'en_attente') from cercle_lines where order_ref = '#N2'), '');
end $$;

-- Bon utilisé puis commande annulée : rétabli une seule fois
do $$ declare u uuid; v_code text; begin
  u := t_user('bonutil');
  perform t_order(u, 'BU-1', 30, '[{"reason":"HORS_REMISE","net":20000}]');
  select code into v_code from cercle_vouchers where user_id = u;
  perform cercle_ingest_order(jsonb_build_object('order_ref', '#BU2', 'user_id', u, 'channel', 'web', 'paid_at', now(), 'discount_codes', jsonb_build_array(v_code),
    'lines', jsonb_build_array(jsonb_build_object('line_ref', 'l', 'variant_ref', 'v', 'title', 'parfum', 'quantity', 1, 'price_cents', 16000,
      'allocations', jsonb_build_array(jsonb_build_object('cents', 1000, 'kind', 'code', 'code', v_code))))));
  insert into resultats select '11c ligne payée avec un bon', reason = 'BON' and status_cents = 15000, reason || ':' || status_cents from cercle_lines where order_ref = '#BU2';
  perform cercle_ingest_order(jsonb_build_object('order_ref', '#BU2', 'user_id', u, 'channel', 'web', 'paid_at', now(), 'cancelled', true, 'lines', '[]'::jsonb));
  perform cercle_cancel_order('#BU2');
  insert into resultats values ('11d bon rétabli une fois', (select count(*) from cercle_vouchers where user_id = u and restored_from is not null) = 1, t_state(u));
end $$;

-- Sélection VIP : un Silver ne voit rien, conflit de variantes refusé, états dans l'ordre
do $$ declare u uuid; o uuid; ok boolean; begin
  u := t_user('silverlock'); perform t_order(u, 'SL', 5, '[{"reason":"HORS_REMISE","net":50000}]');
  perform set_config('test.uid', u::text, true);
  insert into resultats values ('11e sélection privée verrouillée en Silver', (my_vip_selection() ->> 'unlocked')::boolean = false and my_vip_selection() -> 'offers' is null, my_vip_selection()::text);
  insert into cercle_vip_offers (title, kind, rate, variants) values ('Permanente', 'permanente', 10, array['v1']) returning id into o;
  update cercle_vip_offers set state = 'validee' where id = o;
  update cercle_vip_offers set state = 'active' where id = o;
  begin
    insert into cercle_vip_offers (title, kind, rate, variants) values ('Conflit', 'permanente', 15, array['v1']) returning id into o;
    update cercle_vip_offers set state = 'validee' where id = o;
    ok := false;
  exception when others then ok := sqlerrm = 'CONFLIT_OFFRES';
  end;
  insert into resultats values ('offre VIP en conflit refusée', ok, '');
  begin
    insert into cercle_vip_offers (title, kind, rate, variants, state) values ('direct', 'permanente', 10, array['v9'], 'active');
    ok := false;
  exception when others then ok := sqlerrm = 'ETAT_OFFRE_INTERDIT';
  end;
  insert into resultats values ('offre activée sans validation refusée', ok, '');
  insert into resultats values ('journal des changements', (select count(*) from cercle_audit where entity = 'cercle_vip_offers') >= 3, (select count(*) from cercle_audit)::text);
end $$;

-- Compléments : cumul signalé, stock d'échantillons, réassort, avant-première, liste d'attente, code VIP coupé
do $$ declare u uuid; b uuid; w uuid; e uuid; l uuid; o uuid; n int; v_code text; j jsonb; begin
  u := t_user('cumul'); perform t_order(u, 'CU-1', 30, '[{"reason":"HORS_REMISE","net":20000}]');
  select code into v_code from cercle_vouchers where user_id = u;
  insert into cercle_samples (title, stock) values ('Éch A', 5), ('Éch B', 5), ('Éch C', 5);
  j := jsonb_build_object('order_ref', '#CU2', 'user_id', u, 'channel', 'web', 'paid_at', now(), 'discount_codes', jsonb_build_array(v_code),
    'samples', jsonb_build_array('Éch A', 'Éch B', 'Éch C'),
    'lines', jsonb_build_array(
      jsonb_build_object('line_ref', 'x1', 'variant_ref', 'v', 'title', 'a', 'quantity', 1, 'price_cents', 10000, 'allocations', jsonb_build_array(jsonb_build_object('cents', 1000, 'kind', 'code', 'code', v_code))),
      jsonb_build_object('line_ref', 'x2', 'variant_ref', 'v', 'title', 'b', 'quantity', 1, 'price_cents', 10000, 'allocations', jsonb_build_array(jsonb_build_object('cents', 2000, 'kind', 'automatic')))));
  perform cercle_ingest_order(j); perform cercle_ingest_order(j);
  insert into resultats values ('cumul et minimum signalés une fois', (select count(*) from cercle_alerts where order_ref = '#CU2' and kind in ('cumul', 'minimum_bon')) = 2, (select string_agg(kind, ',') from cercle_alerts where order_ref = '#CU2'));
  insert into resultats values ('échantillons : 2 en Bronze, déduits une fois', (select sum(stock) from cercle_samples) = 13, (select sum(stock) from cercle_samples)::text);

  u := t_user('avp'); perform t_order(u, 'AV-1', 30, '[{"reason":"HORS_REMISE","net":50000}]'); b := t_user('avpbronze');
  select count(*) into n from notifications where user_id = u;
  update cercle_gifts set stock_boutique = 0, stock_colis = 0 where tier = 'silver';
  insert into cercle_gifts (tier, title, stock_colis) values ('silver', 'Réassort', 3);
  insert into resultats values ('réassort du cadeau annoncé', (select count(*) from notifications where user_id = u) = n + 1, '');
  insert into launches (title) values ('Secret') returning id into l;
  insert into cercle_previews values (l, now() - interval '1 hour');
  perform set_config('test.uid', u::text, true); select count(*) into n from my_cercle_previews();
  perform set_config('test.uid', b::text, true);
  insert into resultats values ('avant-première : Silver oui, Bronze non', n = 1 and (select count(*) from my_cercle_previews()) = 0, n::text);

  insert into vip_events (title) values ('Masterclass') returning id into e;
  insert into vip_overrides values (u, 'vip'), (b, 'vip');
  perform join_event_waitlist(e, true);
  perform set_config('test.uid', u::text, true); perform join_event_waitlist(e, true);
  update event_waitlist set created_at = now() + interval '1 minute' where user_id = u;
  insert into event_tickets (event_id, quantity, status) values (e, 1, 'reserve');
  update event_tickets set status = 'annule' where event_id = e;
  insert into resultats values ('liste d’attente : la première personne prévenue', (select notified_at is not null from event_waitlist where user_id = b) and (select notified_at is null from event_waitlist where user_id = u), '');

  insert into cercle_vip_offers (title, kind, rate, variants) values ('Coupée', 'permanente', 10, array['vz']) returning id into o;
  insert into cercle_vip_codes (user_id, offer_id, code, old_codes) values (u, o, 'VIP-NEUF', array['VIP-ANCIEN']);
  perform cercle_ingest_order(jsonb_build_object('order_ref', '#OLD', 'user_id', u, 'channel', 'web', 'paid_at', now(),
    'lines', jsonb_build_array(jsonb_build_object('line_ref', 'o1', 'variant_ref', 'vz', 'title', 'c', 'quantity', 1, 'price_cents', 10000, 'allocations', jsonb_build_array(jsonb_build_object('cents', 1000, 'kind', 'code', 'code', 'VIP-ANCIEN'))))));
  insert into resultats select 'ancien code VIP reconnu', reason = 'TARIF_VIP', reason from cercle_lines where order_ref = '#OLD';
end $$;

select case when ok then 'OK ' else 'ÉCHEC' end || ' ' || cas || '  ' || detail from resultats;
select count(*) filter (where ok) || '/' || count(*) || ' réussis' from resultats;
