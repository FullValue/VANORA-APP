// Essai de la fonction promotions avec un faux Shopify et une fausse base
import fs from "node:fs"; import {createRequire} from "node:module"
const r=createRequire(fs.realpathSync("/Users/m/Desktop/VANORA-APP/node_modules/vite")+"/package.json"); const {rolldown}=await import(r.resolve("rolldown"))
const b=await rolldown({input:"/Users/m/Desktop/VANORA-APP/supabase/functions/promotions/index.ts",platform:"neutral",plugins:[{name:"m",resolveId(s){if(s.startsWith("npm:@supabase"))return "\0sb"; if(s.endsWith("_shared/cercle.ts"))return "\0sh"},load(i){if(i==="\0sb")return "export const createClient=()=>globalThis.DB"; if(i==="\0sh")return "export const admin=(q,v)=>globalThis.SHOP(q,v)"}}]}); await b.write({file:"/tmp/promo-test.mjs",format:"esm"}); await b.close()
let rows=[],shop=new Map(),n=0,fail=null,handler
globalThis.Deno={env:{get:()=>"x"},serve:h=>handler=h}
const hit=(a,b)=>a.everything||b.everything||a.variants.some(v=>b.variants.includes(v))
const guard=x=>{const o=x.active&&rows.find(p=>p.id!==x.id&&p.active&&hit(p,x)&&p.starts_at<(x.ends_at??"9")&&x.starts_at<(p.ends_at??"9"));return o?{message:"PROMOTION_EN_CONFLIT:"+o.title}:null}
globalThis.DB={auth:{getUser:async t=>({data:{user:t==="admin"||t==="client"?{id:t}:null}})},from:t=>{let op,val,id;const q={select:()=>q,eq:(k,v)=>{id=v;return q},insert:v=>{op="i";val=v;return q},update:v=>{op="u";val=v;return q},delete:()=>{op="d";return q},maybeSingle:async()=>t==="admins"?{data:id==="admin"?{}:null}:{data:rows.find(r=>r.id===id)??null},single:async()=>{if(op==="i"){const x={id:"p"+ ++n,active:false,shopify_id:null,...val};rows.push(x);return{data:{...x}}}const x=rows.find(r=>r.id===id),y={...x,...val},e=guard(y);if(e)return{error:e};Object.assign(x,val);return{data:{...x}}},then:f=>{if(op==="d")rows=rows.filter(r=>r.id!==id);f({error:null})}};return q}}
globalThis.SHOP=async(q,v)=>{if(fail==="net")throw new Error("Shopify 500");if(q.includes("BasicCreate")){if(fail==="refus")return{discountAutomaticBasicCreate:{automaticDiscountNode:null,userErrors:[{message:"limite"}]}};const id="d"+ ++n;shop.set(id,{...v.input,v:[...(v.input.customerGets.items.products?.productVariantsToAdd??["*"])]});return{discountAutomaticBasicCreate:{automaticDiscountNode:{id},userErrors:[]}}}if(q.includes("BasicUpdate")){if(fail==="lot")return{discountAutomaticBasicUpdate:{userErrors:[{message:"trop"}]}};shop.get(v.id).v.push(...v.input.customerGets.items.products.productVariantsToAdd);return{discountAutomaticBasicUpdate:{userErrors:[]}}}const ok=shop.delete(v.id);return{discountAutomaticDelete:{deletedAutomaticDiscountId:ok?v.id:null,userErrors:ok?[]:[{message:"Automatic discount does not exist."}]}}}
await import("/tmp/promo-test.mjs"); console.error=()=>{}
const g=i=>"gid://shopify/ProductVariant/"+i, go=async(body,t="admin")=>{const x=await handler(new Request("http://x",{method:"POST",headers:{authorization:"Bearer "+t},body:JSON.stringify(body)}));return{s:x.status,...await x.json()}}
let ok=0,ko=0;const V=(t,c)=>{c?ok++:(ko++,console.log("KO",t))}
const P=(title,variants,o={})=>({action:"enregistrer",title,percent:20,variants,active:true,...o})
V("client refuse",(await go(P("x",[g(1)]),"client")).s===403);V("anonyme refuse",(await go(P("x",[g(1)]),"zz")).s===401)
let a=await go(P("Noel",[g(1),g(2)]));V("creee",a.s===200&&a.active&&shop.size===1&&[...shop.values()][0].customerGets.value.percentage===.2)
let b2=await go(P("Oud",[g(3)]));V("deuxieme promo",b2.s===200&&shop.size===2);V("combinables entre elles",[...shop.values()].every(x=>x.combinesWith.productDiscounts&&!x.combinesWith.orderDiscounts))
let c=await go(P("Bis",[g(2)]));V("conflit",c.s===409&&/Noel/.test(c.error)&&shop.size===2&&rows.length===3&&!rows[2].active)
a=await go(P("Noel 2",[g(1)],{id:a.id,percent:30}));V("modifiee sans doublon",a.s===200&&shop.size===2&&[...shop.values()].some(x=>x.title==="Noel 2"&&x.v.length===1))
V("arret",(await go({action:"arreter",id:a.id})).active===false&&shop.size===1);V("relance",(await go({action:"lancer",id:a.id})).active&&shop.size===2)
let big=await go(P("Grande",Array.from({length:250},(_,i)=>g(1000+i))));V("250 formats",big.s===200&&[...shop.values()].at(-1).v.length===250)
fail="lot";let l=await go(P("Lot",Array.from({length:150},(_,i)=>g(5000+i))));V("lot incomplet annule",l.s===409&&shop.size===3&&!rows.at(-1).active);fail="refus";let f=await go(P("Ref",[g(9)]));V("refus Shopify garde arretee",f.s===409&&!rows.at(-1).active)
fail="net";let h=await go({action:"arreter",id:a.id});V("Shopify muet : reste active",h.s===503&&rows.find(r=>r.id===a.id).active);fail=null
shop.clear();V("deja supprimee dans Shopify",(await go({action:"supprimer",id:a.id})).s===200&&!rows.find(r=>r.id===a.id))
V("pourcentage",(await go(P("z",[g(1)],{percent:0}))).s===409);V("sans article",(await go(P("z",[]))).s===409);V("faux article",(await go(P("z",["x"]))).s===409);V("dates",(await go(P("z",[g(1)],{starts_at:"2027-02-02",ends_at:"2027-02-01"}))).s===409)
console.log(ok+"/"+(ok+ko))
