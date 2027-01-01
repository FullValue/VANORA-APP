// Paliers et avantages ajoutés par l'équipe (039), sur une base en mémoire avec toutes les migrations. Jamais en production.
// Lancer : copier avec outils-de-test/package.json dans un dossier temporaire, npm install, node paliers_recette.mjs
import { PGlite } from "@electric-sql/pglite"
import fs from "node:fs"

const ROOT = process.env.VANORA_SUPABASE ?? "/Users/m/Desktop/VANORA-APP/supabase"
const db = new PGlite()
const files = fs.readdirSync(ROOT).filter((f) => /^\d{3}_.*\.sql$/.test(f) && !/a_executer|a_coller|^016/.test(f)).sort()
for (const f of ["tests/vendeur_stub_supabase.sql", "schema.sql", ...files, files.at(-1)]) {
  await db.exec(fs.readFileSync(`${ROOT}/${f}`, "utf8").replace(/create extension[^;]*;/g, ""))
}
await db.exec("update cercle_rules set enabled = true; update cercle_rules set live_since = now() - interval '900 days'")

let ok = 0, ko = 0, n = 0
const check = (what, good, detail = "") => { if (good) ok++; else { ko++; console.log("KO", what, JSON.stringify(detail)) } }
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0] ?? {})[0]
const all = async (sql, args = []) => (await db.query(sql, args)).rows
const as = (id) => db.query("select set_config('test.uid', $1, false)", [id ?? ""])
const refused = async (sql, args = []) => { try { await db.query(sql, args); return "accepté" } catch (e) { return e.message } }
const member = async () => {
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`
  await db.query("insert into auth.users (id, email) values ($1, $2)", [id, `m${n}@essai.test`])
  return id
}
const order = (user, ref, euros, daysAgo = 0) => db.query("select cercle_ingest_shopify($1)", [JSON.stringify({
  order_ref: ref, user_id: user, channel: "web", paid_at: new Date(Date.now() - daysAgo * 86400000 - 60000).toISOString(), cancelled: false, discount_codes: [],
  lines: [{ line_ref: `${ref}-1`, variant_ref: "v1", title: "Parfum", quantity: 1, price_cents: euros * 100, allocations: [] }],
})])
const level = async (user) => { const l = await one("select cercle_level($1)", [user]); return `${l.tier}/${l.name}` }
const bons = async (user) => (await all("select value_cents v from cercle_vouchers where user_id = $1 and status = 'disponible' order by issued_at, value_cents", [user])).map((r) => r.v / 100).sort((a, b) => a - b).join(",")
const right = (user, tier) => one("select status from cercle_gift_rights where user_id = $1 and tier = $2", [user, tier])

const GOLD = "a0000000-0000-4000-8000-000000000001", PRESTIGE = "a0000000-0000-4000-8000-000000000002"
const gold = { id: GOLD, name: "Gold", points_cents: 80000, days: 0, voucher_cents: 2500, birthday: 18, samples: 3, look: "silver" }
const prestige = { id: PRESTIGE, name: "Prestige", points_cents: 200000, days: 1, voucher_cents: 4000, birthday: 25, samples: 6, look: "vip" }
const save = (rules, steps) => refused("select admin_cercle_save_paliers($1, $2)", [JSON.stringify(rules), JSON.stringify(steps)])

const admin = await member(), client = await member()
await db.query("insert into admins (user_id) values ($1)", [admin])

// 1. Droits et contrôles
await as(client)
check("client : enregistrement refusé", (await save({}, [gold])).includes("ACCES_REFUSE"))
check("client : comptage refusé", (await refused("select admin_cercle_paliers(50000, 110000, 3)")).includes("ACCES_REFUSE"))
await as(admin)
check("sans palier ajouté : rien ne change", await level(client) === "bronze/Bronze")
check("deux paliers créés", await save({ rules_version: "V2.1" }, [gold, prestige]) === "accepté" && await one("select count(*)::int from cercle_steps where active") === 2)
check("même seuil que le VIP refusé", (await save({}, [gold, { ...prestige, points_cents: 110000 }])).includes("PALIERS_EN_DOUBLE"))
check("même nom refusé, majuscules comprises", (await save({}, [gold, { ...prestige, name: "gold" }])).includes("PALIERS_EN_DOUBLE"))
check("nom d'un statut de base refusé", (await save({}, [{ ...gold, name: "Silver" }])).includes("PALIERS_EN_DOUBLE"))
check("plus de trois refusés", (await save({}, [1, 2, 3, 4].map((i) => ({ ...gold, id: `a0000000-0000-4000-8000-00000000001${i}`, name: `P${i}`, points_cents: 60000 + i * 100 })))).includes("TROP_DE_PALIERS"))
check("autre réglage refusé par cette porte", (await save({ enabled: false }, [gold])).includes("REGLE_INCONNUE"))
check("seuils impossibles refusés", (await save({ silver_cents: 120000 }, [gold])).includes("PALIERS_INCOHERENTS"))
check("après les refus : tout est resté en place", await one("select string_agg(name || points_cents, ',' order by points_cents) from cercle_steps where active") === "Gold80000,Prestige200000"
  && await one("select silver_cents from cercle_rules") === 50000)

// 2. Montée, bons au montant exact de chaque palier, cadeau
await db.query("insert into cercle_gifts (tier, title, stock_boutique, stock_colis) values ($1, 'Parfum offert', 2, 0)", [GOLD])
const a = await member()
await order(a, "A1", 900)
check("900 points : palier Gold, statut de base Silver", await level(a) === "silver/Gold", await level(a))
check("bons : 10 à 200, 10 à 400, 20 à 600, 25 à 800", await bons(a) === "10,10,20,25", await bons(a))
check("cadeaux Silver et Gold ouverts", await right(a, "silver") === "ouvert" && await right(a, GOLD) === "ouvert")
check("message de bienvenue Gold", await one("select count(*)::int from notifications where user_id = $1 and title = 'Bienvenue au palier Gold'", [a]) === 1)
await as(a)
const card = await one("select my_cercle()")
check("carte : palier, prochain bon, échantillons", card.tier === "silver" && card.step === GOLD && card.next_voucher_value_cents === 2500 && card.samples === 3, card)
check("carte : liste des paliers et leur métal", card.steps.map((s) => `${s.name}/${s.look}`).join() === "Gold/silver,Prestige/vip")
check("carte : paliers qui offrent un cadeau", card.gift_tiers.join() === GOLD, card.gift_tiers)
check("carte : date de révision", Boolean(card.review_at))
const rightId = await one("select id from cercle_gift_rights where user_id = $1 and tier = $2", [a, GOLD])
check("cadeau Gold choisi, stock débité", await refused("select cercle_choose_gift($1, (select id from cercle_gifts where tier = $2), 'boutique')", [rightId, GOLD]) === "accepté"
  && await one("select stock_boutique from cercle_gifts where tier = $1", [GOLD]) === 1)

// 3. Retour remboursé : palier, garantie et cadeau non remis tombent, stock rendu
await as(admin)
await db.query("select cercle_return_line('A1', 'A1-1', 1)")
check("retour : plus de palier", await level(a) === "bronze/Bronze", await level(a))
check("retour : cadeau annulé, stock rendu", await right(a, GOLD) === "annule" && await one("select stock_boutique from cercle_gifts where tier = $1", [GOLD]) === 2)
await order(a, "A2", 850)
check("nouvel achat : palier et cadeau reviennent", await level(a) === "silver/Gold" && await right(a, GOLD) === "ouvert")

// 4. Au-dessus du VIP : les jours d'achat du VIP restent exigés, et les droits VIP sont gardés
const b = await member()
await order(b, "B1", 2100)
check("2 100 points en un jour : Gold, pas Prestige", await level(b) === "silver/Gold", await level(b))
await order(b, "B2", 20, 1)
await order(b, "B3", 20, 2)
check("trois jours d'achat : VIP et Prestige", await level(b) === "vip/Prestige", await level(b))
await as(b)
check("Prestige ouvre la sélection VIP", (await one("select my_vip_selection()"))?.unlocked === true)
await as(admin)

// 5. Garantie douze mois, puis retrait de points
await db.query("update cercle_lines set paid_at = paid_at - interval '13 months' where user_id = $1", [b])
check("achats de plus d'un an : palier encore garanti", await level(b) === "vip/Prestige", await level(b))
await db.query("update cercle_step_grants set until = now() - interval '1 day' where user_id = $1", [b])
await db.query("update cercle_tier_grants set until = now() - interval '1 day' where user_id = $1", [b])
check("garantie finie : retour à Bronze", await level(b) === "bronze/Bronze", await level(b))
const c = await member()
await db.query("select admin_cercle_adjust($1, 820, 'geste')", [c])
check("points ajoutés à la main : Gold", await level(c) === "silver/Gold", await level(c))
await db.query("select admin_cercle_adjust($1, -100, 'correction')", [c])
check("points retirés : retour à Silver", await level(c) === "silver/Silver" && await right(c, GOLD) === "annule", await level(c))

// 6. Anniversaire et échantillons du palier
const d = await member()
await db.query("insert into cercle_members (user_id, birth_day, birth_month) select $1, extract(day from t), extract(month from t) from (select now() at time zone 'Europe/Paris' t) x", [d])
await order(d, "D1", 850)
check("anniversaire au taux du palier", await one("select rate from cercle_birthdays where user_id = $1", [d]) === 18)

// 7. Cadeau Bronze : au premier achat, seulement s'il existe
const e = await member()
await order(e, "E1", 50)
check("sans cadeau Bronze : rien", await right(e, "bronze") === undefined)
await db.exec("insert into cercle_gifts (tier, title, stock_boutique, stock_colis) values ('bronze', 'Miniature', 5, 5)")
const f = await member()
await order(f, "F1", 50)
check("premier achat : cadeau Bronze", await right(f, "bronze") === "ouvert")
await order(f, "F2", 50)
check("un seul cadeau Bronze par client", await one("select count(*)::int from cercle_gift_rights where user_id = $1", [f]) === 1)
await order(a, "A3", 30)
check("un client Silver ne reçoit pas le cadeau Bronze", await right(a, "bronze") === undefined)

// 8. Comptage avant d'enregistrer
const now = await one("select admin_cercle_paliers(50000, 110000, 3)")
check("aujourd'hui : chaque client compté une fois", Object.values(now.avant).reduce((s, x) => s + x, 0) === await one("select count(*)::int from cercle_members") && JSON.stringify(now.avant) === JSON.stringify(now.apres), now)
const without = await one("select admin_cercle_paliers(50000, 110000, 3, '[]')")
check("sans les paliers ajoutés : les clients Gold repassent en Silver", without.avant[GOLD] === 2 && without.apres[GOLD] === undefined && without.apres.silver === without.avant.silver + 2, without)
const tried = await one("select admin_cercle_paliers(50000, 110000, 3, $1)", [JSON.stringify([{ id: "essai", points_cents: 5000, days: 1 }])])
check("palier à l'essai compté sans être enregistré", tried.apres.essai >= 2 && await one("select count(*)::int from cercle_steps") === 2, tried)

// 9. Avantages libres
check("avantage ajouté", await refused("insert into cercle_perks (tier, title, detail) values ('bronze', 'Emballage cadeau', 'Offert')") === "accepté")
check("palier inventé refusé", (await refused("insert into cercle_perks (tier, title) values ('platine', 'x')")).includes("cercle_perks_tier_check"))
await as(f)
check("avantage visible sur la carte", (await one("select my_cercle()")).perks[0]?.title === "Emballage cadeau")
await db.exec("set role authenticated")
check("client : avantage non modifiable", (await refused("insert into cercle_perks (tier, title) values ('bronze', 'x')")).includes("row-level security"))
check("client : palier non modifiable", (await refused("update cercle_steps set voucher_cents = 99900")).includes("permission denied"))
await db.exec("reset role")
await as(admin)

// 10. Palier retiré : les clients reprennent leur statut, rien n'est perdu
check("Gold retiré", await save({}, [prestige]) === "accepté" && await level(a) === "silver/Silver", await level(a))
check("Gold remis : les clients le retrouvent", await save({}, [gold, prestige]) === "accepté" && await level(a) === "silver/Gold", await level(a))
check("journal tenu", await one("select count(*)::int from cercle_audit where entity in ('cercle_steps', 'cercle_perks')") >= 5)

console.log(`${ok}/${ok + ko}`)
process.exitCode = ko ? 1 : 0
