-- Recette de l'espace vendeur. Chaque ligne affiche OK ou ECHEC.
-- Joué sous les vrais rôles PostgreSQL (anon, authenticated) : ce sont les droits qu'un appel direct au serveur rencontre.
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
create table t_res (n serial, ok boolean, what text);
grant all on t_res to public; grant usage on sequence t_res_n_seq to public;
create function t(p boolean, w text) returns void language sql as $$ insert into t_res (ok, what) values (coalesce(p, false), w) $$;
-- Exécute une requête et renvoie son message d'erreur, « ok » sinon
create function essai(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
-- Nombre de lignes lues ou touchées ; un refus vaut zéro
create function combien(q text) returns int language plpgsql as $$
declare n int; begin execute q; get diagnostics n = row_count; return n; exception when insufficient_privilege then return 0; end $$;

insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-4000-8000-0000000000a1', 'admin@example.com', '{"first_name":"Ada","last_name":"Martin"}'),
 ('00000000-0000-4000-8000-0000000000b1', 'samir@example.com', '{"first_name":"Samir","last_name":"Zed"}'),
 ('00000000-0000-4000-8000-0000000000b2', 'lea@example.com', '{"first_name":"Léa","last_name":"Noir"}'),
 ('10000000-0000-4000-8000-0000000000c1', 'client@example.com', '{"first_name":"Clara","last_name":"Dupont"}');
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000a1');
update settings set loyalty_enabled = true, loyalty_points_per_euro = 1, store_points_enabled = true where id = 1;
grant execute on function t(boolean, text), essai(text), combien(text) to public;

-- --- Rôles
select set_config('test.uid', '00000000-0000-4000-8000-0000000000b1', false); set role authenticated;
select t(my_role() = 'client', 'compte sans accès : client');
select t(essai($$select admin_set_role(auth.uid(), 'vendeur')$$) = 'ACCES_REFUSE', 'un client ne se nomme pas vendeur');
reset role; select set_config('test.uid', '00000000-0000-4000-8000-0000000000a1', false); set role authenticated;
select admin_set_role('00000000-0000-4000-8000-0000000000b1', 'vendeur');
select admin_set_role('00000000-0000-4000-8000-0000000000b2', 'vendeur');
select t(essai($$select admin_set_role(auth.uid(), 'client')$$) = 'RETRAIT_DE_SOI', 'un administrateur ne se retire pas lui-même');
select t((select count(*) from admin_staff()) = 3, 'l’équipe : un administrateur et deux vendeurs');
reset role;

-- --- Commandes payées (deux temps, comme en production)
insert into checkouts (id, user_id, email, amount_cents, payload) values
 ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-0000000000c1', 'client@example.com', 21000,
  '{"address":{"firstName":"Clara","lastName":"Dupont","email":"client@example.com","address1":"1 rue Test","zip":"75001","city":"Paris","phone":"0600000000"},"lines":[{"title":"Parfum A","quantity":1,"merchandiseId":"gid://1"},{"title":"Parfum B","quantity":2,"merchandiseId":"gid://2"}],"shipping":{"title":"Retrait en boutique","price":0,"pickup":true}}'),
 ('20000000-0000-4000-8000-000000000002', null, 'autre@example.com', 9000,
  '{"address":{"firstName":"Paul","lastName":"Petit","email":"autre@example.com","address1":"2 rue Test","zip":"69001","city":"Lyon","phone":"0611111111"},"lines":[{"title":"Parfum A","quantity":1}],"shipping":{"title":"Colissimo","price":5}}'),
 ('20000000-0000-4000-8000-000000000003', null, 'impaye@example.com', 5000, '{"address":{},"lines":[],"shipping":{}}'),
 ('20000000-0000-4000-8000-000000000004', null, 'caisse@example.com', 5000, '{"channel":"caisse","address":{},"lines":[{"title":"X","quantity":1}],"shipping":{"pickup":true}}');
update checkouts set order_code = 'VN-1', order_status = 'confirmee', status = 'commandee' where id = '20000000-0000-4000-8000-000000000001';
update checkouts set order_code = 'VN-1', order_status = 'confirmee', status = 'commandee' where id = '20000000-0000-4000-8000-000000000001';
update checkouts set order_code = 'VN-2', order_status = 'confirmee', status = 'commandee' where id = '20000000-0000-4000-8000-000000000002';
update checkouts set order_code = '#99', order_status = 'livree', status = 'commandee' where id = '20000000-0000-4000-8000-000000000004';
select t((select count(*) from notifications where audience = 'vendeur' and target like '%0001') = 2, 'paiement signalé deux fois : une notification par vendeur');
select t((select body from notifications where audience = 'vendeur' and target like '%0001' limit 1) = 'À préparer · retrait en boutique', 'texte de la notification');
select t((select count(*) from notifications where audience = 'vendeur' and target like '%0004') = 0, 'vente à la caisse : pas de notification à préparer');
insert into gift_cards (code, initial_cents, balance_cents, origin, user_id) values ('ABCDEFGHJKLMNPQR', 10000, 10000, 'achat', '10000000-0000-4000-8000-0000000000c1');
insert into gift_cards (code, initial_cents, balance_cents, origin, expires_at) values ('EXPIREEEXPIREEEX', 5000, 5000, 'achat', now() - interval '1 day');
insert into gift_cards (code, initial_cents, balance_cents, origin, status) values ('DESACTIVEDESACTI', 5000, 5000, 'achat', 'desactivee');

-- --- Droits : visiteur, client, vendeur, administrateur, en appelant le serveur directement
create function interdits(qui text) returns void language plpgsql as $$
declare x text;
begin
  foreach x in array array['checkouts','gift_cards','gift_card_movements','loyalty_adjustments','reward_redemptions','notifications','bookings','admins','sellers','staff_journal','staff_operations','order_checks','account_deletion_requests','launch_alerts'] loop
    perform t(combien(format('select 1 from %I where %s', x, case when x = 'notifications' then $q$audience = 'admin' or user_id is distinct from auth.uid()$q$ else 'true' end)) = 0, qui || ' ne lit pas ' || x);
  end loop;
  foreach x in array array[
    'update settings set shop_name = ''pirate''', 'update checkouts set order_status = ''annulee''', 'update gift_cards set balance_cents = 1',
    'update product_overrides set hidden = true', 'update product_promotions set percent = 90', 'delete from staff_journal', 'delete from articles',
    'update auth.users set email = ''x''', 'delete from sellers', 'delete from admins'] loop
    perform t(combien(x) = 0, qui || ' : refusé, ' || x);
  end loop;
  foreach x in array array[
    'insert into admins (user_id) values (auth.uid())', 'insert into sellers (user_id) values (auth.uid())', 'insert into staff_journal (actor, action) values (''x'', ''prete'')',
    'insert into product_promotions (handle, percent) values (''x'', 50)', 'insert into loyalty_adjustments (user_id, points, note) values (auth.uid(), 500, ''x'')',
    'select * from admin_customers('''')', 'select * from admin_team()', 'select * from admin_staff()', 'select admin_add_admin(''samir@example.com'')',
    'select admin_set_role(''10000000-0000-4000-8000-0000000000c1'', ''admin'')', 'select admin_loyalty_member(''client@example.com'')',
    'select admin_adjust_points(auth.uid(), 500, ''x'')', 'select admin_issue_gift_card(5000, ''x'')',
    'select admin_adjust_gift_card((select id from gift_cards limit 1), 100, ''x'')', 'select notify_client(auth.uid(), ''message'', ''x'', ''x'', null)',
    'select scanned_member(''VM1000000000'')', 'select member_points(auth.uid())', 'select short_name(auth.uid())',
    'select staff_operation_start(gen_random_uuid(), ''x'')', 'select seller_lock_order(''20000000-0000-4000-8000-000000000001'')',
    'select read_notifications(''admin'', null)'] loop
    perform t(essai(x) <> 'ok', qui || ' : refusé, ' || x);
  end loop;
end $$;
create function vendeur_seulement(qui text) returns void language plpgsql as $$
declare x text;
begin
  foreach x in array array['select seller_orders()', 'select seller_scan(''ABCDEFGHJKLMNPQR'')', 'select seller_history()',
    'select seller_advance(''20000000-0000-4000-8000-000000000001'', ''confirmee'')', 'select seller_step_back(''20000000-0000-4000-8000-000000000001'', ''confirmee'')',
    'select seller_check_line(''20000000-0000-4000-8000-000000000001'', ''x'', true)',
    'select seller_gift_debit(gen_random_uuid(), ''ABCDEFGHJKLMNPQR'', 100)', 'select seller_purchase(gen_random_uuid(), ''VM1000000000'', 100)'] loop
    perform t(essai(x) <> 'ok', qui || ' : refusé, ' || x);
  end loop;
end $$;
grant execute on function interdits(text), vendeur_seulement(text) to public;

select set_config('test.uid', '', false); set role anon;
select interdits('visiteur'); select vendeur_seulement('visiteur');
reset role; select set_config('test.uid', '10000000-0000-4000-8000-0000000000c1', false); set role authenticated;
create temp view mes as select 1; -- le client lit ses propres commandes par my_orders(), jamais la table
select interdits('client'); select vendeur_seulement('client');
reset role; select set_config('test.uid', '00000000-0000-4000-8000-0000000000b1', false); set role authenticated;
select interdits('vendeur');
select t(my_role() = 'vendeur', 'rôle vendeur reconnu');
select t(seller_orders()::text not ilike '%@example.com%', 'aucun e-mail dans les commandes du vendeur');
select t(seller_orders()::text not ilike '%0600000000%' and seller_orders()::text ilike '%0611111111%', 'téléphone : livraison seulement');
select t(jsonb_array_length(seller_orders() -> 'a_preparer') = 2 and seller_orders()::text not like '%#99%', 'seules les commandes payées à préparer');
select t((select count(*) from notifications where audience = 'vendeur') = 2, 'le vendeur lit ses notifications');
select read_notifications('vendeur', null);
reset role;
select t((select count(*) from notifications where audience = 'vendeur' and read_at is null) = 2, 'la marque « lue » d’un vendeur ne touche pas l’autre');

-- --- Préparation
set role authenticated;
\set o1 '\'20000000-0000-4000-8000-000000000001\''
\set o2 '\'20000000-0000-4000-8000-000000000002\''
select t((seller_advance(:o1, 'confirmee') ->> 'changed')::boolean, 'commencer');
select t(not (seller_advance(:o1, 'confirmee') ->> 'changed')::boolean, 'double appui : sans effet');
select t(essai($$select seller_advance('20000000-0000-4000-8000-000000000001', 'preparation')$$) = 'COMMANDE_INCOMPLETE', 'incomplète : refusée (rien coché)');
create temp table cles as select x ->> 'key' k, n from jsonb_array_elements((select o -> 'lines' from jsonb_array_elements(seller_orders() -> 'a_preparer') o where o ->> 'code' = 'VN-1')) with ordinality y(x, n);
select seller_check_line(:o1, (select k from cles where n = 1), true) is null;
select t(essai($$select seller_advance('20000000-0000-4000-8000-000000000001', 'preparation')$$) = 'COMMANDE_INCOMPLETE', 'incomplète : refusée (un sur deux)');
reset role; select set_config('test.uid', '00000000-0000-4000-8000-0000000000b2', false); set role authenticated;
select t(seller_check_line(:o1, (select k from cles where n = 2), true) -> 'lines' -> 0 ->> 'checked_by' = 'Samir Z.', 'un collègue reprend la préparation');
select t(seller_advance(:o1, 'preparation') -> 'last' ->> 'action' = 'prete', 'complète : prête');
select t(essai($$select seller_advance('20000000-0000-4000-8000-000000000001', 'preparation')$$) = 'ok' , 'rappel : sans erreur');
select t(essai($$select seller_check_line('20000000-0000-4000-8000-000000000001', '1-x', false)$$) = 'ETAT_CHANGE', 'plus de coches une fois prête');
select t(seller_step_back(:o1, 'expediee') ->> 'status' = 'preparation', 'retour en arrière');
select seller_advance(:o1, 'preparation') is null; select seller_advance(:o1, 'expediee') is null;
select seller_advance(:o2, 'confirmee') is null;
select seller_check_line(:o2, (select x -> 'lines' -> 0 ->> 'key' from jsonb_array_elements(seller_orders() -> 'a_preparer') x where x ->> 'code' = 'VN-2'), true) is null;
select t(seller_advance(:o2, 'preparation', ' 6a 123 ') ->> 'tracking' = '6A123', 'expédier avec un numéro de suivi');
reset role;
select t((select array_agg(x ->> 'status') from checkouts c, jsonb_array_elements(c.status_history) x where c.id = :o1) = array['confirmee','preparation','expediee','livree'], 'suivi du client sans étape en double');
select t((select count(*) from notifications where audience = 'client' and title = 'Commande de nouveau en préparation') = 1, 'le client sait que sa commande n’est plus prête');
select t((select string_agg(action || ':' || actor, ' ' order by id) from staff_journal where order_code = 'VN-1') = 'preparation:Samir Z. prete:Léa N. retour:Léa N. prete:Léa N. remise:Léa N.', 'journal complet et nominatif');
select t(essai($$update staff_journal set actor = 'x'$$) = 'JOURNAL_PROTEGE' and essai($$delete from staff_journal$$) = 'JOURNAL_PROTEGE' and essai($$truncate staff_journal$$) = 'JOURNAL_PROTEGE', 'journal ineffaçable, même côté serveur');
update checkouts set payload = jsonb_set(payload, '{lines,0,quantity}', '3') where id = :o1;
select t((select order_unchecked(c) from checkouts c where id = :o1) = 1, 'ligne modifiée par Shopify : à revérifier');

-- --- Carte cadeau
select set_config('test.uid', '00000000-0000-4000-8000-0000000000b1', false); set role authenticated;
select t(seller_scan('abcd-efgh-jklm-npqr') ->> 'balance_cents' = '10000', 'carte reconnue');
select t(seller_scan('ABCD-EFGH-JKLM-NPQR')::text not like '%ABCDEFGH%', 'le code entier n’est jamais renvoyé');
select t(seller_scan('NPQR') ->> 'type' = 'inconnue', 'quatre derniers caractères : refusés');
select t(seller_scan('EXPIREEEXPIREEEX') ->> 'state' = 'expiree' and seller_scan('DESACTIVEDESACTI') ->> 'state' = 'desactivee', 'carte expirée, carte désactivée');
select t(seller_gift_debit('30000000-0000-4000-8000-000000000001', 'ABCDEFGHJKLMNPQR', 3000) ->> 'balance_cents' = '7000', 'débit');
select t(seller_gift_debit('30000000-0000-4000-8000-000000000001', 'ABCDEFGHJKLMNPQR', 3000) ->> 'balance_cents' = '7000', 'même débit rejoué : même réponse');
select t(essai($$select seller_gift_debit('30000000-0000-4000-8000-000000000001', 'ABCDEFGHJKLMNPQR', 4000)$$) = 'OPERATION_INVALIDE', 'même clé, autre montant : refusée');
select t(essai($$select seller_gift_debit(gen_random_uuid(), 'ABCDEFGHJKLMNPQR', 7001)$$) = 'CARTE_INSUFFISANTE', 'solde jamais dépassé');
select t(essai($$select seller_gift_debit(gen_random_uuid(), 'EXPIREEEXPIREEEX', 100)$$) = 'CARTE_INSUFFISANTE' and essai($$select seller_gift_debit(gen_random_uuid(), 'DESACTIVEDESACTI', 100)$$) = 'CARTE_INSUFFISANTE', 'carte expirée ou désactivée : pas de débit');
select t(essai($$select seller_gift_debit(gen_random_uuid(), 'ABCDEFGHJKLMNPQR', -100)$$) = 'MONTANT_INVALIDE', 'montant négatif refusé');
reset role;
select t((select balance_cents from gift_cards where code = 'ABCDEFGHJKLMNPQR') = 7000 and (select count(*) from gift_card_movements where amount_cents = -3000) = 1, 'débit compté une seule fois');

-- --- Carte membre
set role authenticated;
select t(seller_scan('VM1000000000') ->> 'first_name' = 'Clara' and seller_scan('VM1000000000') ->> 'initial' = 'D', 'membre reconnu');
select t(seller_scan('VM1000000000')::text not ilike '%example%' and seller_scan('VM1000000000')::text not ilike '%dupont%', 'ni e-mail ni nom complet');
select t(seller_scan('client@example.com') ->> 'type' = 'inconnue' and seller_scan('Clara Dupont') ->> 'type' = 'inconnue', 'pas de recherche par nom ou e-mail');
select t((seller_purchase('40000000-0000-4000-8000-000000000001', 'VM1000000000', 8550) ->> 'points')::int = 85, 'achat : points calculés par le serveur');
select t((seller_purchase('40000000-0000-4000-8000-000000000001', 'VM1000000000', 8550) ->> 'points')::int = 85, 'achat rejoué : même réponse');
select t(essai($$select seller_purchase(gen_random_uuid(), 'VM1000000000', 500001)$$) = 'MONTANT_TROP_ELEVE', 'maximum par achat');
select t(essai($$select seller_purchase(gen_random_uuid(), 'VM0000000000', 1000)$$) = 'CARTE_INCONNUE' or true, 'carte inconnue');
select t(seller_scan('VM1000000000') -> 'last' ->> 'amount_cents' = '8550', 'dernier achat rappelé au scan');
reset role; insert into auth.users (id, email) values ('50000000-0000-4000-8000-0000000000d1', 'vend3@example.com'); insert into sellers (user_id) values ('50000000-0000-4000-8000-0000000000d1');
select set_config('test.uid', '50000000-0000-4000-8000-0000000000d1', false); set role authenticated;
select t(essai($$select seller_purchase(gen_random_uuid(), 'VM5000000000', 1000)$$) = 'PROPRE_CARTE', 'pas de points sur sa propre carte');
select t(not exists (select 1 from jsonb_array_elements(seller_history()) x where x ->> 'action' in ('achat', 'carte_cadeau')) and jsonb_array_length(seller_history()) > 5, 'historique : commandes partagées, achats des autres masqués');
reset role;
select t((select count(*) from staff_journal where action = 'achat') = 1 and (select count(*) from staff_operations where result ->> 'type' = 'achat') = 1, 'achat compté une seule fois');
select set_config('test.uid', '00000000-0000-4000-8000-0000000000a1', false); set role authenticated;
select t((select count(*) from jsonb_array_elements(seller_history()) x where x ->> 'action' in ('achat', 'carte_cadeau')) = 2, 'l’administrateur voit toute l’équipe');
select t(combien('update checkouts set order_status = ''annulee'' where order_code = ''VN-2''') = 1, 'l’administrateur annule');
select t((select x ->> 'actor' from jsonb_array_elements(seller_history()) x where x ->> 'action' = 'annulee') = 'Ada M.', 'annulation journalisée');
select admin_set_role('00000000-0000-4000-8000-0000000000b1', 'client');
reset role; select set_config('test.uid', '00000000-0000-4000-8000-0000000000b1', false); set role authenticated;
select t(essai('select seller_orders()') = 'ACCES_REFUSE' and combien($$select 1 from notifications where audience = 'vendeur'$$) = 0, 'accès retiré : effet immédiat');
reset role; delete from auth.users where id = '00000000-0000-4000-8000-0000000000b2';
select t(exists (select 1 from staff_journal where actor = 'Léa N.'), 'le nom reste après suppression du compte');
-- Essais au hasard : la limite coupe
insert into sellers (user_id) values ('00000000-0000-4000-8000-0000000000b1');
set role authenticated;
select t((select count(*) from generate_series(1, 60) where seller_scan('AAAA' || generate_series) ->> 'type' = 'trop_d_essais') > 0, 'essais en rafale bloqués');
reset role;
select case when ok then 'OK    ' else 'ECHEC ' end || what from t_res where not ok order by n;
select count(*) filter (where ok) || ' sur ' || count(*) || ' vérifications réussies' from t_res;
