// Retours en cours : points suspendus, rendus ou repris (039)
import { PGlite } from "@electric-sql/pglite"; import fs from "node:fs"
const R="/Users/m/Desktop/VANORA-APP/supabase/", rd=f=>fs.readFileSync(R+f,"utf8"), db=new PGlite(), un=s=>s.replace(/create extension[^;]*;/g,"")
const grab=(f,n)=>{const t=rd(f);const i=t.search(new RegExp(`create (or replace )?function ${n}\\(`));const a=t.indexOf("$$",i);return t.slice(i,t.indexOf("$$",a+2)+3)}
await db.exec(rd("tests/cercle_stub_supabase.sql")+`alter table settings add column if not exists loyalty_points_per_euro numeric; alter table auth.users add column if not exists raw_user_meta_data jsonb; create function loyalty_summary(p uuid) returns jsonb language sql as $$ select '{}'::jsonb $$; create table if not exists loyalty_adjustments(user_id uuid, points int, note text);`)
await db.exec(grab("006_cartes_cadeaux_et_points.sql","gift_code_clean")); await db.exec(un(rd("032_cercle_v2.sql"))); await db.exec(grab("033_espace_vendeur.sql","cercle_is_open")); await db.exec(grab("033_espace_vendeur.sql","member_points")); await db.exec(rd("036_points_sur_promotions.sql"))
await db.exec("update cercle_rules set enabled=true; update cercle_rules set live_since=now()-interval '400 days'"); await db.exec(rd("039_points_immediats_promotions.sql")); await db.exec(rd("039_points_immediats_promotions.sql"))
let n=0,ok=0,ko=0; const user=async()=>{const u=`00000000-0000-4000-8000-${String(++n).padStart(12,"0")}`;await db.exec(`insert into auth.users(id,email) values('${u}','u${n}@t')`);return u}
const buy=(u,ref,...l)=>db.exec(`select cercle_ingest_order('${JSON.stringify({order_ref:ref,user_id:u,channel:"web",paid_at:new Date(Date.now()-5000).toISOString(),lines:l.map(([p,q=1],i)=>({line_ref:ref+i,title:"x",quantity:q,price_cents:p*100,properties:{},allocations:[]}))})}'::jsonb)`)
const ret=(ref,o)=>db.exec(`select cercle_sync_returns('${ref}','${JSON.stringify(o)}'::jsonb)`), refund=(ref,l,q)=>db.exec(`select cercle_return_line('${ref}','${l}',${q})`)
const st=async u=>{const r=(await db.query(`select (select status_cents from cercle_window('${u}',now()))/100 s,(select voucher_cents from cercle_members where user_id='${u}')/100 v,(select count(*) from cercle_vouchers where user_id='${u}' and status='disponible')::int b,(select count(*) from cercle_vouchers where user_id='${u}' and status='suspendu')::int p`)).rows[0];return [r.s,r.v,r.b,r.p].join()}
const V=(t,x,y)=>{x===y?ok++:(ko++,console.log("KO",t,x,"attendu",y))}
let u=await user(); await buy(u,"A",[100],[60]); await ret("A",{A1:1}); V("seul l'article retourne est suspendu",await st(u),"100,100,0,0"); await ret("A",{A1:1}); V("pas deux fois",await st(u),"100,100,0,0")
await ret("A",{}); V("retour refuse : points rendus",await st(u),"160,160,0,0"); await ret("A",{A1:1}); await refund("A","A1",1); V("rembourse",await st(u),"100,100,0,0"); await ret("A",{}); V("cloture apres remboursement",await st(u),"100,100,0,0")
u=await user(); await buy(u,"B",[250]); await ret("B",{B0:1}); V("bon en pause",await st(u),"0,0,0,1"); await ret("B",{}); V("bon rendu",await st(u),"250,50,1,0")
await ret("B",{B0:1}); await refund("B","B0",1); V("bon annule au remboursement",await st(u),"0,0,0,0")
u=await user(); await buy(u,"C",[50,3]); await ret("C",{C0:2}); V("2 unites sur 3",await st(u),"50,50,0,0"); await refund("C","C0",1); V("1 remboursee, 1 encore en retour",await st(u),"50,50,0,0"); await ret("C",{}); V("fin",await st(u),"100,100,0,0")
u=await user(); await buy(u,"D",[250]); await db.exec(`update cercle_vouchers set status='utilise',used_order='Z' where user_id='${u}'`); await ret("D",{D0:1}); V("bon deja utilise : zero sans dette",await st(u),"0,0,0,0"); await ret("D",{}); V("retour annule : solde d'avant",await st(u),"250,50,0,0")
u=await user(); await buy(u,"E",[200]); await ret("E",{E0:1}); await buy(u,"F",[90]); await ret("E",{}); V("achat pendant le retour",await st(u),"290,90,1,0")
try{await db.exec("update cercle_rules set vip_cents=100");V("palier incoherent","accepte","refuse")}catch{ok++}
console.log(`${ok}/${ok+ko}`)
