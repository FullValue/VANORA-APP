import { PGlite } from "@electric-sql/pglite"; import fs from "node:fs"
const R="/Users/m/Desktop/VANORA-APP/supabase/", rd=f=>fs.readFileSync(R+f,"utf8"), db=new PGlite()
const go=async(n,s)=>{try{await db.exec(s)}catch(e){console.log("KO",n,e.message);process.exit(1)}}
await go("stub",rd("tests/cercle_stub_supabase.sql")+`
create schema net; create table net.envois(id serial, url text, body jsonb, headers jsonb);
create function net.http_post(url text, body jsonb default '{}', headers jsonb default '{}') returns bigint language sql as $$ insert into net.envois(url,body,headers) values ($1,$2,$3) returning id::bigint $$;
alter table settings add column if not exists loyalty_enabled boolean default true, add column if not exists shop_name text; insert into settings(id) values (1) on conflict do nothing;`)
const s17=rd("017_cartes_wallet.sql").replace(/create extension[^;]*;/g,"")
// seules les tables, l'envoi et le declencheur comptent ici
const fin=s17.indexOf("-- Couleurs ou texte"); await go("017",s17.slice(0,fin))
await go("032",rd("032_cercle_v2.sql").replace(/create extension[^;]*;/g,""))
await go("038",rd("038_carte_wallet_cercle.sql")); await go("038 bis",rd("038_carte_wallet_cercle.sql"))
const u="00000000-0000-4000-8000-0000000000b1", v="00000000-0000-4000-8000-0000000000b2"
await go("comptes",`insert into auth.users(id,email) values('${u}','a@t'),('${v}','b@t'); insert into wallet_passes(user_id) values('${u}'); insert into cercle_members(user_id,voucher_cents) values('${u}',0),('${v}',0);`)
let ok=0,ko=0; const n=async()=>+(await db.query("select count(*) c from net.envois")).rows[0].c
const cas=async(t,sql,att)=>{await new Promise(r=>setTimeout(r,8)); const a=await n(); let err=""; try{await db.exec(sql)}catch(e){err=e.message} const d=await n()-a; const b=d===att&&!err; b?ok++:ko++; console.log(b?"ok":"KO",t,d,err)}
await cas("points ajoutes",`update cercle_members set voucher_cents=5000 where user_id='${u}'`,1)
await cas("points identiques",`update cercle_members set voucher_cents=5000 where user_id='${u}'`,0)
await cas("client sans carte",`update cercle_members set voucher_cents=9000 where user_id='${v}'`,0)
await cas("bon cree",`insert into cercle_vouchers(user_id,code,value_cents,tier,expires_at) values('${u}','X1',1000,'bronze',now()+interval '1 year')`,1)
await cas("bon utilise",`update cercle_vouchers set status='utilise' where code='X1'`,1)
await cas("statut silver",`insert into cercle_tier_grants(user_id,tier,until) values('${u}','silver',now()+interval '1 year')`,1)
await cas("statut retire",`update cercle_tier_grants set revoked_at=now() where user_id='${u}'`,1)
await cas("un achat complet = un seul envoi",`begin; update cercle_members set voucher_cents=1000 where user_id='${u}'; insert into cercle_vouchers(user_id,code,value_cents,tier,expires_at) values('${u}','X2',1000,'bronze',now()+interval '1 year'); insert into cercle_tier_grants(user_id,tier,until) values('${u}','vip',now()+interval '1 year'); commit;`,1)
await go("panne","alter table wallet_config rename to wallet_config_x")
await cas("wallet en panne : l'achat passe",`update cercle_members set voucher_cents=2000 where user_id='${u}'`,0)
const r=(await db.query(`select voucher_cents from cercle_members where user_id='${u}'`)).rows[0].voucher_cents; r===2000?ok++:ko++; console.log(r===2000?"ok":"KO","points bien enregistres",r)
await go("retour","alter table wallet_config_x rename to wallet_config")
const h=(await db.query("select body,headers,url from net.envois order by id desc limit 1")).rows[0]; const g=h.body.user_id===u&&h.headers["x-wallet-secret"]?.length===64&&h.url.endsWith("/wallet/push"); g?ok++:ko++; console.log(g?"ok":"KO","adresse et secret")
console.log(`${ok}/${ok+ko}`)
