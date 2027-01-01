import { PGlite } from "@electric-sql/pglite"; import fs from "node:fs"
const R="/Users/m/Desktop/VANORA-APP/supabase/", rd=f=>fs.readFileSync(R+f,"utf8"), db=new PGlite()
const go=async(n,s)=>{try{return await db.exec(s)}catch(e){console.log("KO",n,e.message);process.exit(1)}}
const un=s=>s.replace(/create extension[^;]*;/g,"")
const grab=(f,n)=>{const t=rd(f);const i=t.search(new RegExp(`create (or replace )?function ${n}\\(`));const a=t.indexOf("$$",i);return t.slice(i,t.indexOf("$$",a+2)+3)}
await go("stub",rd("tests/cercle_stub_supabase.sql")+`
alter table auth.users add column if not exists raw_user_meta_data jsonb default '{}', add column if not exists created_at timestamptz default now();
alter table settings add column if not exists loyalty_points_per_euro numeric, add column if not exists loyalty_enabled boolean default true; insert into settings(id) values(1) on conflict do nothing;
create table if not exists loyalty_adjustments(user_id uuid, points int, note text, created_at timestamptz default now());
create function loyalty_summary(p uuid) returns jsonb language sql stable as $$ select jsonb_build_object('points',0,'history','[]'::jsonb,'redemptions','[]'::jsonb) $$;
create function loyalty_balance(p uuid) returns int language sql stable as $$ select 0 $$;`)
await go("gift",grab("006_cartes_cadeaux_et_points.sql","gift_code_clean")); await go("032",un(rd("032_cercle_v2.sql")))
await go("open",grab("033_espace_vendeur.sql","cercle_is_open")); await go("mp",grab("033_espace_vendeur.sql","member_points")); await go("036",rd("036_points_sur_promotions.sql"))
await go("sd","alter function is_admin() security definer; grant usage on schema auth to anon");
const U="00000000-0000-4000-8000-0000000000", a=U+"a0", b=U+"b0", c=U+"c0", d=U+"d0", e_=U+"e0"
await go("base",`insert into auth.users(id,email) values ('${a}','admin@t'),('${b}','b@t'),('${c}','c@t'),('${d}','d@t'),('${e_}','e@t'); insert into admins values('${a}'); update cercle_rules set enabled=true; update cercle_rules set live_since=now()-interval '400 days';`)
const cmd=(ref,u,eur,o={})=>`select cercle_ingest_order('${JSON.stringify({order_ref:ref,user_id:u,channel:o.ch??"web",paid_at:o.at??new Date(Date.now()-1000).toISOString(),fulfilled_at:null,lines:[{line_ref:"1",variant_ref:"v1",title:"Parfum",quantity:1,price_cents:eur*100,gift_card:!!o.gc,properties:{},allocations:o.al??[]}]})}'::jsonb)`
await go("attente",cmd("OLD1",e_,120)+";"+cmd("OLD2",e_,50,{al:[{cents:1000,kind:"manual"}]}))
let ok=0,ko=0; const q=async s=>(await db.query(s)).rows[0]; const v=(t,x,y)=>{const g=JSON.stringify(x)===JSON.stringify(y);g?ok++:ko++;if(!g)console.log("KO",t,x,"attendu",y)}
const pts=async u=>(await q(`select coalesce((select voucher_cents from cercle_members where user_id='${u}'),0)/100 p`)).p, tier=async u=>(await q(`select cercle_tier('${u}') t`)).t, bons=async u=>+(await q(`select count(*) n from cercle_vouchers where user_id='${u}' and status='disponible'`)).n
v("avant : en attente",await pts(e_),0)
await go("039",rd("039_points_immediats_promotions.sql")); await go("039 bis",rd("039_points_immediats_promotions.sql"))
v("attente liberee, remise manuelle comprise",await pts(e_),160); v("plus d'attente",+(await q("select count(*) n from cercle_lines where state='en_attente'")).n,0)
v("bande reglee",+(await q("select loyalty_points_per_euro p from settings")).p,1)
for(const ch of["web","app","boutique"]){const u=U+({web:"10",app:"11",boutique:"12"})[ch];await go("u",`insert into auth.users(id,email) values('${u}','${ch}@t')`);await go(ch,cmd("N-"+ch,u,90,{ch}));v("immediat "+ch,await pts(u),90)}
await go("b",cmd("B1",b,250)); v("bon des 200",[await pts(b),await bons(b)],[50,1]); await go("b bis",cmd("B1",b,250)); v("pas deux fois",[await pts(b),await bons(b)],[50,1])
await go("gc",cmd("B2",b,100,{gc:true})); v("carte cadeau 0",await pts(b),50)
await go("promo",cmd("B3",b,100,{al:[{cents:2000,kind:"automatic"}]})); v("promo auto sur prix paye",await pts(b),130)
const as=async(u,s)=>{await db.exec(`select set_config('test.uid','${u}',false)`);try{return (await db.query(s)).rows[0]}catch(e){return e.message}}
v("client refuse",await as(b,`select admin_cercle_adjust('${b}',100,'x')`),"ACCES_REFUSE")
let x=(await as(a,`select admin_cercle_adjust('${c}',120,'Geste') r`)).r; v("ajout",[x.points,x.bons_emis],[120,0])
x=(await as(a,`select admin_cercle_adjust('${c}',500,'Geste') r`)).r; v("ajout avec bons",[x.points,x.bons_emis,x.statut],[20,3,"silver"])
x=(await as(a,`select admin_cercle_adjust('${c}',-130,'Retour') r`)).r; v("retrait : un bon annule",[x.points,x.bons_annules,x.statut],[90,1,"bronze"])
v("cadeau du statut retire",(await q(`select status from cercle_gift_rights where user_id='${c}'`)).status,"annule")
await go("use",`update cercle_vouchers set status='utilise' where user_id='${c}'and status='disponible'`)
x=(await as(a,`select admin_cercle_adjust('${c}',-200,'Retour') r`)).r; v("bon deja utilise : zero sans dette",[x.points,x.deja_utilises],[0,110])
await go("vieil ecran",`select set_config('test.uid','${a}',false); select admin_adjust_points('${d}',45,'Achat')`); v("ancien ecran agit sur le Cercle",await pts(d),45)
const m=(await as(a,"select admin_loyalty_member('d@t') r")).r; v("ancien ecran lit le Cercle",[m.points,m.history.length,m.history[0].points],[45,1,45])
const mc=(await as(d,"select my_cercle() r")).r; v("historique client",[mc.history[0].title,mc.history[0].reason],["Achat","AJUSTEMENT"]); v("fiche admin",(await as(a,`select admin_cercle_member('${d}') r`)).r.adjustments.length,1)
v("sans motif",await as(a,`select admin_cercle_adjust('${d}',5,' ')`),"AJUSTEMENT_INVALIDE"); v("pas un jour d'achat",(await q(`select days from cercle_window('${d}',now())`)).days,0)
await go("annul",`select cercle_cancel_order('N-web')`); v("remboursement Shopify reprend",await pts(U+"10"),0)
const P=async(t,ex)=>{try{await db.exec(`insert into promotions(title,percent,active,everything,variants,starts_at,ends_at) values('${t}',20,true,${ex})`);return"ok"}catch(e){return e.message}}
v("promo 1",await P("Noel","false,array['v1','v2'],now()-interval '1 day',now()+interval '5 day'"),"ok"); v("promo 2 autre article",await P("Oud","false,array['v3'],now()-interval '1 day',null"),"ok")
v("meme article refuse",await P("Bis","false,array['v2'],now(),null"),"PROMOTION_EN_CONFLIT:Noel"); v("apres la fin",await P("Apres","false,array['v2'],now()+interval '6 day',null"),"ok"); v("toute la boutique en conflit",(await P("Tout","true,'{}',now(),null")).startsWith("PROMOTION_EN_CONFLIT"),true)
await go("role","select set_config('test.uid','',false); set role anon"); v("public : en cours seulement",+(await q("select count(*) n from promotions")).n,2); v("public ne peut pas ecrire",(await P("x","false,array['z'],now(),null")).includes("permission denied"),true)
console.log(`${ok}/${ok+ko}`)
