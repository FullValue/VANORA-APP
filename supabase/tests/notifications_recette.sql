-- Recette des notifications : à lancer sur une base de test, jamais en production.
create table if not exists resultats (n serial, cas text, ok boolean, detail text);
truncate resultats;
create or replace function verifie(p_cas text, p_ok boolean, p_detail text default null) returns void language sql as $$
  insert into resultats (cas, ok, detail) values (p_cas, coalesce(p_ok, false), p_detail) $$;
create or replace function refuse(p_cas text, p_sql text, p_motif text) returns void language plpgsql as $$
begin execute p_sql; perform verifie(p_cas, false, 'accepté'); exception when others then perform verifie(p_cas, sqlerrm like '%' || p_motif || '%', sqlerrm); end $$;

delete from auth.users;
insert into auth.users (id, email, raw_user_meta_data, created_at) values
  ('00000000-0000-4000-8000-00000000000a', 'admin@test', '{"first_name":"Ada"}', now() - interval '1 year'),
  ('00000000-0000-4000-8000-00000000000b', 'bronze@test', '{"first_name":"Bruno"}', now() - interval '1 year'),
  ('00000000-0000-4000-8000-00000000000c', 'silver@test', '{"first_name":"Sonia"}', now() - interval '1 year'),
  ('00000000-0000-4000-8000-00000000000d', 'vip@test', '{}', now() - interval '1 year');
insert into admins (user_id) values ('00000000-0000-4000-8000-00000000000a') on conflict do nothing;
update cercle_rules set enabled = true;
insert into cercle_tier_grants (user_id, tier, until, granted_at) values
  ('00000000-0000-4000-8000-00000000000c', 'silver', now() + interval '1 year', now() - interval '10 days'),
  ('00000000-0000-4000-8000-00000000000d', 'vip', now() + interval '1 year', now() - interval '10 days');
insert into cercle_members (user_id, voucher_cents) values ('00000000-0000-4000-8000-00000000000b', 16000)
  on conflict (user_id) do update set voucher_cents = 16000;
delete from notifications;

-- Téléphone et accord
select set_config('test.uid', '00000000-0000-4000-8000-00000000000b', false);
select register_push(repeat('b', 64), 'ios');
select verifie('Accord éteint par défaut', not my_push_offers());
select refuse('Client : envois refusés', $$select admin_send_campaign('{"title":"x"}')$$, 'ACCES_REFUSE');
select refuse('Client : flows refusés', $$select admin_flows()$$, 'ACCES_REFUSE');
select refuse('Client : comptage refusé', $$select admin_audience_count('{}')$$, 'ACCES_REFUSE');
select cercle_notify('00000000-0000-4000-8000-00000000000b', 'Bon prêt', 'x');
select verifie('Suivi : part sans accord offres', (select push_state from notifications where title = 'Bon prêt') = 'attente');
select cercle_notify('00000000-0000-4000-8000-00000000000c', 'Sans téléphone', 'x');
select verifie('Sans téléphone : reste dans l’app', (select push_state is null from notifications where title = 'Sans téléphone'));

-- Envois ciblés
select set_config('test.uid', '00000000-0000-4000-8000-00000000000a', false);
select verifie('Audience : tous', (admin_audience_count('{}') ->> 'clients')::int = 4, admin_audience_count('{}')::text);
select verifie('Audience : Silver', (admin_audience_count('{"tiers":["silver"]}') ->> 'clients')::int = 1);
select verifie('Audience : Silver et VIP', (admin_audience_count('{"tiers":["silver","vip"]}') ->> 'clients')::int = 2);
select verifie('Audience : un client', (admin_audience_count('{"clients":["00000000-0000-4000-8000-00000000000d"]}') ->> 'clients')::int = 1);
select verifie('Audience : liste vide, personne', (admin_audience_count('{"clients":[]}') ->> 'clients')::int = 0);
select verifie('Audience : presque un bon', (admin_audience_count('{"regles":[{"type":"presque_bon","min":50}]}') ->> 'clients')::int = 1);
select verifie('Audience : jamais acheté', (admin_audience_count('{"regles":[{"type":"jamais_achete"}]}') ->> 'clients')::int = 4);
select admin_send_campaign('{"title":"Offre {prenom}","body":"Statut {statut}, encore {points} points pour {bon}","audience":{"tiers":["bronze"]}}');
select verifie('Texte personnalisé', exists (select 1 from notifications where title = 'Offre Bruno' and body = 'Statut Bronze, encore 40 points pour 10 €'), (select string_agg(title || '|' || body, ' ; ') from notifications where source like 'envoi:%'));
select verifie('Offre sans accord : pas sur l’écran verrouillé', (select push_state is null from notifications where title = 'Offre Bruno'));
select verifie('Sans prénom : texte propre', notif_text('Bonjour {prenom}, bienvenue', '00000000-0000-4000-8000-00000000000d') = 'Bonjour, bienvenue');
select set_config('test.uid', '00000000-0000-4000-8000-00000000000b', false);
select set_my_push_offers(true);
select set_config('test.uid', '00000000-0000-4000-8000-00000000000a', false);
select admin_send_campaign('{"title":"Après accord","audience":{"tiers":["bronze"]}}');
select verifie('Offre avec accord : écran verrouillé', (select push_state from notifications where title = 'Après accord' and user_id::text like '%b') = 'attente');
select admin_send_campaign(jsonb_build_object('title', 'Plus tard', 'send_at', now() + interval '1 day'));
select verifie('Programmé : pas encore parti', not exists (select 1 from notifications where title = 'Plus tard'));
select admin_cancel_campaign((select id from notification_campaigns where title = 'Plus tard'));
update notification_campaigns set send_at = now() - interval '1 hour' where title = 'Plus tard';
select campaigns_run();
select verifie('Annulé : ne part jamais', not exists (select 1 from notifications where title = 'Plus tard'));
select refuse('Annuler un envoi parti', $$select admin_cancel_campaign((select id from notification_campaigns where title = 'Après accord'))$$, 'ENVOI_DEJA_PARTI');
select campaigns_run();
select verifie('Un envoi ne part qu’une fois', (select count(*) from notifications where title = 'Après accord' and user_id::text like '%b') = 1);

-- File d'envoi
create temp table lot as select * from push_claim(50);
select verifie('Lot réservé avec le jeton', (select count(*) from lot where token = repeat('b', 64)) = 2, (select count(*)::text from lot));
select verifie('Jamais pris deux fois', (select count(*) from push_claim(50)) = 0);
select push_done(array(select id from lot), '{}', array[repeat('b', 64)]);
select verifie('Envoyé, téléphone désinstallé retiré', not exists (select 1 from push_devices) and (select count(*) from notifications where push_state = 'envoye') = 2);

-- Flows
select verifie('Modèles éteints', not exists (select 1 from notification_flows where enabled) and (select count(*) from notification_flows) = 5);
select verifie('Aucun flow actif : rien ne part', flows_run((current_date + 12)::timestamp at time zone 'Europe/Paris') = 0);
create temp table f as select admin_save_flow('{"name":"Après achat","trigger":"achat","audience":{"tiers":["bronze"]},"steps":[
  {"delay_minutes":0,"title":"Merci {prenom}","body":""},{"delay_minutes":4320,"title":"Trois jours"},{"delay_minutes":14400,"title":"Dix jours"}]}') as id;
select refuse('Flow sans message', $$select admin_save_flow('{"name":"x","trigger":"achat","steps":[]}')$$, 'FLOW_INCOMPLET');
create or replace function a(p_days numeric, p_hour int) returns timestamptz language sql as $$
  select ((now() at time zone 'Europe/Paris')::date + p_days::int + make_time(p_hour, 0, 0)) at time zone 'Europe/Paris' $$;
insert into cercle_lines (user_id, order_ref, line_ref, paid_at, quantity, net_cents, reason, rules_version) values
  ('00000000-0000-4000-8000-00000000000b', 'ANCIENNE', '1', a(-1, 12), 1, 1000, 'HORS_REMISE', 't');
select admin_toggle_flow((select id from f), true);
update notification_flows set enabled_at = a(0, 1) where id = (select id from f);
insert into cercle_lines (user_id, order_ref, line_ref, paid_at, quantity, net_cents, reason, rules_version) values
  ('00000000-0000-4000-8000-00000000000b', 'N1', '1', a(1, 22), 1, 1000, 'HORS_REMISE', 't'),
  ('00000000-0000-4000-8000-00000000000c', 'N2', '1', a(1, 22), 1, 1000, 'HORS_REMISE', 't');
delete from notifications;
select verifie('La nuit : on attend', flows_run(a(1, 23)) = 0 and not exists (select 1 from notifications where title like 'Merci%'));
select flows_run(a(2, 10));
select verifie('Le matin : premier message, au bon statut', (select array_agg(title) from notifications) = array['Merci Bruno'], (select string_agg(title, ',') from notifications));
select flows_run(a(2, 11));
select verifie('Pas de doublon', (select count(*) from notifications) = 1);
select verifie('L’achat d’avant l’activation ne compte pas', not exists (select 1 from notification_flow_sent where ref = 'ANCIENNE'));
select flows_run(a(5, 10)); select flows_run(a(12, 10));
select verifie('Trois messages à trois moments', (select array_agg(title order by title) from notifications) = array['Dix jours', 'Merci Bruno', 'Trois jours'], (select string_agg(title, ',') from notifications));
select admin_save_flow(jsonb_build_object('id', (select id from f), 'name', 'Après achat', 'trigger', 'achat', 'audience', '{"tiers":["bronze"]}'::jsonb,
  'steps', (select jsonb_agg(jsonb_build_object('id', id, 'delay_minutes', delay_minutes, 'title', title || ' !') order by position) from notification_flow_steps where flow_id = (select id from f) and position < 2)));
select flows_run(a(3, 10));
select verifie('Modifier un flow ne renvoie rien', (select count(*) from notifications) = 3);
select verifie('Message retiré', (select count(*) from notification_flow_steps where flow_id = (select id from f)) = 2);
select admin_toggle_flow((select id from f), false);
insert into cercle_lines (user_id, order_ref, line_ref, paid_at, quantity, net_cents, reason, rules_version) values
  ('00000000-0000-4000-8000-00000000000b', 'N3', '1', a(3, 9), 1, 1000, 'HORS_REMISE', 't');
select flows_run(a(3, 11));
select verifie('Flow coupé : plus rien', (select count(*) from notifications) = 3);

-- Avant une date : bon qui expire
delete from notifications;
insert into cercle_vouchers (user_id, code, value_cents, tier, expires_at) values ('00000000-0000-4000-8000-00000000000c', 'TEST-EXP', 2000, 'silver', a(33, 23));
select admin_toggle_flow('f1000000-0000-4000-8000-000000000003', true);
select flows_run(a(2, 10));
select verifie('Trop tôt avant l’expiration', not exists (select 1 from notifications));
select flows_run(a(3, 12));
select verifie('Un mois avant', (select array_agg(title) from notifications) = array['Votre bon expire dans un mois']);
update cercle_vouchers set status = 'utilise' where code = 'TEST-EXP';
select flows_run(a(30, 12));
select verifie('Bon utilisé : le rappel ne part pas', (select count(*) from notifications) = 1);
do $$ declare t text; n int; begin
  foreach t in array array['inscription', 'achat', 'inactif', 'presque_bon', 'bon_disponible', 'bon_expire', 'statut', 'cadeau', 'anniversaire'] loop
    begin select count(*) into n from flow_events(t, 50); perform verifie('Déclencheur ' || t, true);
    exception when others then perform verifie('Déclencheur ' || t, false, sqlerrm); end;
  end loop; end $$;
select admin_delete_flow((select id from f));
select verifie('Flow supprimé', not exists (select 1 from notification_flows where name = 'Après achat'));
select verifie('Écrans admin lisibles', jsonb_array_length(admin_flows()) = 5 and jsonb_array_length(admin_campaigns()) = 3, admin_campaigns()::text);
select verifie('Tables fermées à l’app', not has_table_privilege('authenticated', 'notification_flows', 'select') and not has_table_privilege('anon', 'push_devices', 'select')
  and not has_function_privilege('authenticated', 'push_claim(int)', 'execute') and has_function_privilege('service_role', 'push_claim(int)', 'execute'));

-- Filtres sur les achats : B a acheté le parfum 111 il y a 90 jours, C les parfums 111 et 222 (deux commandes), D a tout retourné
delete from cercle_lines;
insert into cercle_lines (user_id, order_ref, line_ref, variant_ref, paid_at, quantity, returned_quantity, net_cents, reason, channel, rules_version) values
  ('00000000-0000-4000-8000-00000000000b', 'F1', '1', '111', now() - interval '90 days', 1, 0, 12000, 'HORS_REMISE', 'boutique', 't'),
  ('00000000-0000-4000-8000-00000000000c', 'F2', '1', 'gid://shopify/ProductVariant/111', now() - interval '40 days', 1, 0, 12000, 'HORS_REMISE', 'web', 't'),
  ('00000000-0000-4000-8000-00000000000c', 'F3', '1', '222', now() - interval '5 days', 2, 1, 30000, 'HORS_REMISE', 'web', 't'),
  ('00000000-0000-4000-8000-00000000000d', 'F4', '1', '111', now() - interval '5 days', 1, 1, 12000, 'HORS_REMISE', 'web', 't');
create or replace function cible(p jsonb) returns text language sql as $$
  select coalesce(string_agg(right(u::text, 1), '' order by u), '') from notification_audience(p) u $$;
create or replace function filtre(p_cas text, p jsonb, p_attendu text) returns void language sql as $$ select verifie('Filtre : ' || p_cas, cible(p) = p_attendu, cible(p)) $$;
select filtre('a acheté ce parfum', '{"regles":[{"type":"a_achete","variants":["111"]}]}', 'bc');
select filtre('a acheté ce parfum depuis 60 jours', '{"regles":[{"type":"a_achete","variants":["111"],"jours":60}]}', 'c');
select filtre('n’a pas acheté ce parfum', '{"regles":[{"type":"pas_achete","variants":["222"]}]}', 'abd');
select filtre('sans achat depuis 60 jours', '{"regles":[{"type":"sans_achat","jours":60}]}', 'b');
select filtre('achat récent', '{"regles":[{"type":"achat_recent","jours":30}]}', 'c');
select filtre('jamais acheté, retours compris', '{"regles":[{"type":"jamais_achete"}]}', 'ad');
select filtre('au moins deux commandes', '{"regles":[{"type":"commandes","min":2}]}', 'c');
select filtre('a dépensé 150 €', '{"regles":[{"type":"depense","min":150}]}', 'c');
select filtre('a dépensé 150 € en 30 jours, exactement', '{"regles":[{"type":"depense","min":150,"jours":30}]}', 'c');
select filtre('a dépensé 151 € en 30 jours', '{"regles":[{"type":"depense","min":151,"jours":30}]}', '');
select filtre('achète en boutique', '{"regles":[{"type":"canal","canal":"boutique"}]}', 'b');
select filtre('deux filtres réunis', '{"regles":[{"type":"a_achete","variants":["111"]},{"type":"pas_achete","variants":["222"]}]}', 'b');
select filtre('l’un ou l’autre', '{"mode":"une","regles":[{"type":"canal","canal":"boutique"},{"type":"commandes","min":2}]}', 'bc');
select filtre('statut et achat', '{"tiers":["silver"],"regles":[{"type":"a_achete","variants":["111"]}]}', 'c');
select refuse('Filtre inconnu refusé', $$select admin_audience_count('{"regles":[{"type":"nimporte"}]}')$$, 'FILTRE_INCONNU');
select refuse('Filtre inconnu refusé dans un flow', $$select admin_save_flow('{"name":"x","trigger":"achat","audience":{"regles":[{"type":"nimporte"}]},"steps":[{"delay_minutes":0,"title":"x"}]}')$$, 'FILTRE_INCONNU');
