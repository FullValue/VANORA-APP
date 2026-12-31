-- La carte Apple Wallet suit le Cercle : points, bon à utiliser et statut.
-- À exécuter après 037_notifications_et_flows.sql, avec la nouvelle fonction « wallet ». Peut être relancé sans risque.
-- Jusqu'ici, seule une notification rafraîchissait la carte ; un achat du Cercle n'en crée pas toujours une.

create or replace function wallet_on_cercle() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_user uuid := new.user_id;
begin
  -- Une seule mise à jour par achat : la date de la carte est celle de la transaction en cours
  if exists (select 1 from wallet_passes w where w.user_id = v_user and w.updated_at < now()) then
    perform wallet_push(v_user);
  end if;
  return null;
exception when others then
  -- Un achat, un bon ou un retour ne doit jamais échouer à cause de la carte
  raise warning 'wallet: %', sqlerrm;
  return null;
end $$;
revoke all on function wallet_on_cercle() from public, anon, authenticated;

drop trigger if exists cercle_members_wallet on cercle_members;
create trigger cercle_members_wallet after update of voucher_cents on cercle_members
  for each row when (old.voucher_cents is distinct from new.voucher_cents) execute function wallet_on_cercle();

drop trigger if exists cercle_vouchers_wallet_new on cercle_vouchers;
create trigger cercle_vouchers_wallet_new after insert on cercle_vouchers
  for each row execute function wallet_on_cercle();
drop trigger if exists cercle_vouchers_wallet on cercle_vouchers;
create trigger cercle_vouchers_wallet after update of status on cercle_vouchers
  for each row when (old.status is distinct from new.status) execute function wallet_on_cercle();

drop trigger if exists cercle_tier_grants_wallet_new on cercle_tier_grants;
create trigger cercle_tier_grants_wallet_new after insert on cercle_tier_grants
  for each row execute function wallet_on_cercle();
drop trigger if exists cercle_tier_grants_wallet on cercle_tier_grants;
create trigger cercle_tier_grants_wallet after update on cercle_tier_grants
  for each row when (old.revoked_at is distinct from new.revoked_at or old.until is distinct from new.until)
  execute function wallet_on_cercle();
