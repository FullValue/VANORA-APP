// Essai de la fonction shopify-orders : vraies migrations sur une base en mémoire (PGlite), vrai code partagé du Cercle,
// faux Shopify. Les notifications de retour reprennent la forme donnée par la documentation Shopify (API 2026-10).
// Lancer : copier avec outils-de-test/package.json dans un dossier temporaire, npm install, node shopify_orders_recette.mjs
import { PGlite } from "@electric-sql/pglite"
import { createHmac } from "node:crypto"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import fs from "node:fs"

const REPO = process.env.VANORA_REPO ?? "/Users/m/Desktop/VANORA-APP"
const ROOT = `${REPO}/supabase`

// --- Base : toutes les migrations, jusqu'à 039 (ou 038 pour vérifier que la fonction supporte une base pas encore à jour)
async function base(last) {
  const db = new PGlite()
  const files = fs.readdirSync(ROOT).filter((f) => /^\d{3}_.*\.sql$/.test(f) && !/a_executer|a_coller|^016/.test(f) && Number(f.slice(0, 3)) <= last).sort()
  for (const f of ["tests/vendeur_stub_supabase.sql", "schema.sql", ...files]) {
    await db.exec(fs.readFileSync(`${ROOT}/${f}`, "utf8").replace(/create extension[^;]*;/g, ""))
  }
  await db.exec("update cercle_rules set enabled = true; update cercle_rules set live_since = now() - interval '300 days'")
  return db
}

// --- Client Supabase réduit à ce que la fonction utilise, branché sur la vraie base
const types = new Map()
async function typeOf(db, table, column) {
  if (!types.has(table)) {
    const { rows } = await db.query("select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1", [table])
    types.set(table, new Map(rows.map((r) => [r.column_name, r.data_type])))
  }
  return types.get(table).get(column)
}
function client(db) {
  const failure = (e) => ({ data: null, error: { message: e.message, code: /function .* does not exist/.test(e.message) ? "PGRST202" : e.code } })
  const json = (v) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v)
  const from = (table) => {
    let op = "select", cols = "*", values = null, options = {}, one = null, conflict = null, returning = false
    const where = [], args = []
    const arg = (v) => `$${args.push(v)}`
    const q = {
      select: (c = "*", o = {}) => { if (op === "select") [cols, options] = [c, o]; else [cols, returning] = [c, true]; return q },
      insert: (v) => { [op, values] = ["insert", v]; return q },
      update: (v) => { [op, values] = ["update", v]; return q },
      upsert: (v, o) => { [op, values, conflict] = ["insert", v, o.onConflict]; return q },
      eq: (k, v) => { where.push(() => `${k} = ${arg(v)}`); return q },
      in: (k, v) => { where.push(() => `${k}::text = any(${arg(v)}::text[])`); return q },
      is: (k) => { where.push(() => `${k} is null`); return q },
      not: (k) => { where.push(() => `${k} is not null`); return q },
      single: () => { one = "single"; return q },
      maybeSingle: () => { one = "maybe"; return q },
      then: (ok, ko) => run().then(ok, ko),
    }
    async function run() {
      try {
        const put = async (k) => arg((await typeOf(db, table, k)) === "ARRAY" ? values[k] : json(values[k]))
        let sql
        if (op === "insert") {
          const keys = Object.keys(values), slots = []
          for (const k of keys) slots.push(await put(k))
          sql = `insert into ${table} (${keys}) values (${slots})`
          if (conflict) sql += ` on conflict (${conflict}) do update set ${keys.map((k) => `${k} = excluded.${k}`)}`
        } else if (op === "update") {
          const sets = []
          for (const k of Object.keys(values)) sets.push(`${k} = ${await put(k)}`)
          sql = `update ${table} set ${sets}`
        } else sql = `select ${options.head ? "count(*)::int as n" : cols} from ${table}`
        if (where.length) sql += ` where ${where.map((w) => w()).join(" and ")}`
        if (op !== "select" && returning) sql += ` returning ${cols}`
        const { rows } = await db.query(op === "select" ? `select to_jsonb(q) as r from (${sql}) q` : returning ? `with q as (${sql}) select to_jsonb(q) as r from q` : sql, args)
        if (options.head) return { data: null, count: rows[0].r.n, error: null }
        const data = rows.map((r) => r.r)
        if (one === "single" && data.length !== 1) return { data: null, error: { message: "une ligne attendue", code: "PGRST116" } }
        return { data: one ? (data[0] ?? null) : data, error: null }
      } catch (e) { return failure(e) }
    }
    return q
  }
  return {
    from,
    rpc: async (name, params = {}) => {
      try {
        const keys = Object.keys(params)
        const { rows } = await db.query(`select to_jsonb(${name}(${keys.map((k, i) => `${k} => $${i + 1}`)})) as r`, keys.map((k) => json(params[k])))
        return { data: rows[0]?.r ?? null, error: null }
      } catch (e) { return failure(e) }
    },
    auth: { admin: { getUserById: async (id) => ({ data: { user: (await db.query("select id, email from auth.users where id = $1", [id])).rows[0] ?? null } }) } },
  }
}

// --- Faux Shopify
const shop = { orders: new Map(), returns: new Map(), hooks: [], codes: new Map(), calls: [], down: false, noReturns: false, hookRefused: false, pageSize: 100, n: 0 }
const DOMAIN = "essai.myshopify.com"
const reply = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers })
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input))
  if (url.host !== DOMAIN) throw new Error(`appel réseau interdit : ${url.host}`)
  if (shop.down) return reply({}, 500)
  if (url.pathname.endsWith("/access_token")) return reply({ access_token: "jeton", expires_in: 3600 })
  const single = /\/orders\/(\d+)\.json$/.exec(url.pathname)
  if (single) return shop.orders.has(Number(single[1])) ? reply({ order: shop.orders.get(Number(single[1])) }) : reply({}, 404)
  if (url.pathname.endsWith("/orders.json")) {
    const from = Number(url.searchParams.get("page_info") ?? 0), all = [...shop.orders.values()]
    const next = from + shop.pageSize < all.length ? { link: `<https://${DOMAIN}/admin/api/2026-10/orders.json?page_info=${from + shop.pageSize}>; rel="next"` } : {}
    return reply({ orders: all.slice(from, from + shop.pageSize) }, 200, next)
  }
  const { query, variables: v } = JSON.parse(init.body)
  const name = /(?:query|mutation)\s+(\w+)/.exec(query)[1]
  shop.calls.push(name)
  const denied = { errors: [{ message: "Access denied for returns field. Required access: `read_returns` access scope." }] }
  const num = (gid) => Number(gid.split("/").pop())
  if (name === "Returns") {
    if (shop.noReturns) return reply(denied)
    const list = [...shop.returns.values()].filter((r) => r.order === num(v.id))
    return reply({ data: { order: { returns: { nodes: list.map((r) => ({
      status: r.status,
      returnLineItems: { nodes: r.lines.map(([line, quantity, refundedQuantity = 0]) => ({ quantity, refundedQuantity, fulfillmentLineItem: { lineItem: { id: `gid://shopify/LineItem/${line}` } } })) },
    })) } } } })
  }
  if (name === "OrderOfReturn") {
    const r = shop.returns.get(num(v.id))
    return reply({ data: { return: r ? { order: { id: `gid://shopify/Order/${r.order}` } } : null } })
  }
  if (name === "Hooks") return reply(shop.noReturns ? denied : { data: { webhookSubscriptions: { nodes: shop.hooks } } })
  if (name === "Watch") {
    if (shop.hookRefused) return reply({ data: { webhookSubscriptionCreate: { userErrors: [{ message: "refusé" }] } } })
    shop.hooks.push({ topic: v.topic, uri: v.hook.uri })
    return reply({ data: { webhookSubscriptionCreate: { userErrors: [] } } })
  }
  if (name === "Find") return reply({ data: { customers: { nodes: [{ id: "gid://shopify/Customer/77" }] } } })
  if (query.includes("discountCodeBasicCreate")) {
    const id = `gid://shopify/DiscountCodeNode/${++shop.n}`
    shop.codes.set(id, { code: v.input.code, active: true })
    return reply({ data: { discountCodeBasicCreate: { codeDiscountNode: { id }, userErrors: [] } } })
  }
  if (query.includes("discountCodeDeactivate")) {
    shop.codes.get(v.id).active = false
    return reply({ data: { discountCodeDeactivate: { userErrors: [] } } })
  }
  throw new Error(`requête Shopify non simulée : ${name}`)
}

// --- La fonction, avec ses vrais fichiers partagés
const fromVite = createRequire(`${fs.realpathSync(`${REPO}/node_modules/vite`)}/package.json`)
const { rolldown } = await import(fromVite.resolve("rolldown"))
const bundle = await rolldown({
  input: `${ROOT}/functions/shopify-orders/index.ts`, platform: "neutral",
  plugins: [{ name: "supabase", resolveId: (s) => (s.startsWith("npm:@supabase") ? "\0sb" : null), load: (i) => (i === "\0sb" ? "export const createClient = () => globalThis.DB" : null) }],
})
const out = `${fs.mkdtempSync(`${tmpdir()}/shopify-orders-`)}/fonction.mjs`
await bundle.write({ file: out, format: "esm" })
await bundle.close()

const env = { SUPABASE_URL: "https://base.test", SUPABASE_SERVICE_ROLE_KEY: "x", SHOPIFY_STORE_DOMAIN: DOMAIN, SHOPIFY_WEBHOOK_SECRET: "cle-webhooks", SHOPIFY_CLIENT_ID: "id", SHOPIFY_CLIENT_SECRET: "cle-application" }
let handler, background
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h } }
globalThis.EdgeRuntime = { waitUntil: (p) => { background = p } }
console.error = () => {}

let db
const use = (pg) => { db = pg; types.clear(); const c = client(pg); globalThis.DB = { from: (...a) => current.from(...a), rpc: (...a) => current.rpc(...a), auth: { admin: { getUserById: (...a) => current.auth.admin.getUserById(...a) } } }; current = c }
let current
const [full, old] = await Promise.all([base(39), base(38)])
use(full)
await import(out)

let ok = 0, ko = 0, event = 0
const check = (what, good, detail = "") => { if (good) ok++; else { ko++; console.log("KO", what, typeof detail === "string" ? detail : JSON.stringify(detail)) } }
const post = async (topic, body, { secret = "cle-application", id = `evt-${++event}` } = {}) => {
  const text = JSON.stringify(body)
  const res = await handler(new Request("https://base.test/functions/v1/shopify-orders", {
    method: "POST", body: text,
    headers: { "x-shopify-topic": topic, "x-shopify-webhook-id": id, "x-shopify-hmac-sha256": createHmac("sha256", secret).update(text).digest("base64") },
  }))
  return `${res.status} ${await res.text()}`
}
const q1 = async (sql, args = []) => (await db.query(sql, args)).rows[0]

// --- Jeu d'essai
let users = 0
async function member() {
  const id = `00000000-0000-4000-8000-${String(++users).padStart(12, "0")}`
  await db.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [id, `client${users}@essai.test`])
  return { id, email: `client${users}@essai.test` }
}
const order = (id, who, lines, more = {}) => {
  const o = {
    id, name: `#${id}`, email: who.email, customer: { id: 77 }, created_at: new Date().toISOString(), processed_at: new Date().toISOString(),
    financial_status: "paid", source_name: "web", total_price: String(lines.reduce((s, l) => s + l[1] * (l[2] ?? 1), 0)),
    note_attributes: [{ name: "_vanora_user", value: who.id }, { name: "_vanora_app", value: "1" }],
    line_items: lines.map(([line, price, quantity = 1]) => ({ id: line, variant_id: line + 1000, title: `Parfum ${line}`, quantity, price: String(price) })),
    fulfillment_status: "fulfilled", fulfillments: [{ status: "success", created_at: new Date().toISOString() }], refunds: [], ...more,
  }
  shop.orders.set(id, o)
  return o
}
const points = async (who) => (await q1("select status_cents from cercle_window($1, now())", [who.id])).status_cents / 100
const balance = async (who) => ((await q1("select voucher_cents from cercle_members where user_id = $1", [who.id]))?.voucher_cents ?? 0) / 100
const vouchers = async (who) => (await db.query("select status from cercle_vouchers where user_id = $1 order by issued_at", [who.id])).rows.map((r) => r.status).join(",")
const paused = async (line) => (await q1("select suspended_quantity from cercle_lines where line_ref = $1", [String(line)])).suspended_quantity
const gid = (id) => `gid://shopify/Return/${id}`
// Formes de la documentation : « order », « order_id », ou aucune commande
const withOrder = (id, orderId, status) => ({ id, admin_graphql_api_id: gid(id), status, order: { id: orderId, admin_graphql_api_id: `gid://shopify/Order/${orderId}` } })
const withOrderId = (id, orderId, status) => ({ id, admin_graphql_api_id: gid(id), order_id: orderId, status })

// 1. Accès et commande
const a = await member()
const first = order(501, a, [[11, 150], [12, 100]])
check("signature fausse refusée", (await post("orders/create", first, { secret: "autre" })).startsWith("401"))
check("commande enregistrée (clé des notifications)", await post("orders/create", first, { secret: "cle-webhooks", id: "double" }) === "200 enregistrée")
check("points crédités dès le paiement", await points(a) === 250, await points(a))
check("bon ouvert à 200 points, reste 50", await vouchers(a) === "disponible" && await balance(a) === 50, `${await vouchers(a)} ${await balance(a)}`)
check("code du bon créé dans Shopify", [...shop.codes.values()].filter((c) => c.active).length === 1)
check("notification répétée sans effet", await post("orders/create", first, { secret: "cle-webhooks", id: "double" }) === "200 déjà traitée" && await points(a) === 250)
check("commande rangée dans « Mes commandes »", (await q1("select count(*)::int as n from checkouts where shopify_order = '#501' and user_id = $1", [a.id])).n === 1)

// 2. Retour demandé, puis refusé
shop.returns.set(901, { order: 501, status: "REQUESTED", lines: [[12, 1]] })
check("retour demandé : accepté (clé de l'application)", await post("returns/request", withOrder(901, 501, "requested")) === "200 retour pris en compte")
check("seuls les points de l'article retourné sont en pause", await points(a) === 150 && await paused(12) === 1 && await paused(11) === 0, await points(a))
check("bon gagné grâce à lui en pause", await vouchers(a) === "suspendu", await vouchers(a))
check("son code est coupé dans Shopify", [...shop.codes.values()].every((c) => !c.active))
shop.returns.get(901).status = "DECLINED"
await post("returns/decline", withOrder(901, 501, "declined"))
check("retour refusé : points et bon rendus", await points(a) === 250 && await vouchers(a) === "disponible" && await balance(a) === 50, `${await points(a)} ${await vouchers(a)} ${await balance(a)}`)
check("bon rendu : un seul code actif", [...shop.codes.values()].filter((c) => c.active).length === 1)

// 3. Retour accepté, annulé (« order_id »), rouvert, puis clos sans remboursement
shop.returns.set(902, { order: 501, status: "OPEN", lines: [[11, 1]] })
await post("returns/approve", withOrder(902, 501, "open"))
check("retour accepté : points en pause", await points(a) === 100, await points(a))
shop.returns.get(902).status = "CANCELED"
check("retour annulé : accepté", await post("returns/cancel", withOrderId(902, 501, "canceled")) === "200 retour pris en compte")
check("retour annulé : points rendus aussitôt", await points(a) === 250, await points(a))
shop.returns.get(902).status = "OPEN"
await post("returns/reopen", withOrderId(902, 501, "open"))
check("retour rouvert : points de nouveau en pause", await points(a) === 100, await points(a))
shop.returns.get(902).status = "CLOSED"
await post("returns/close", withOrderId(902, 501, "closed"))
check("retour clos sans remboursement : points rendus", await points(a) === 250, await points(a))

// 4. Retour modifié : la notification ne nomme pas la commande ; quantité partielle
const b = await member()
await post("orders/create", order(502, b, [[21, 40, 3]]), { secret: "cle-webhooks" })
shop.returns.set(903, { order: 502, status: "OPEN", lines: [[21, 2]] })
await post("returns/approve", withOrder(903, 502, "open"))
check("deux articles sur trois en pause", await points(b) === 40 && await paused(21) === 2, await points(b))
shop.returns.get(903).lines = [[21, 1]]
check("retour modifié : commande retrouvée", await post("returns/update", { admin_graphql_api_id: gid(903), return_line_items: { removals: [{ admin_graphql_api_id: "gid://shopify/ReturnLineItem/1", delta: 1 }] } }) === "200 retour pris en compte")
check("retour modifié : un seul article en pause", await points(b) === 80 && await paused(21) === 1, await points(b))

// 5. Remboursement : points repris pour de bon, une seule fois
const refund = { id: 1, refund_line_items: [{ id: 7001, line_item_id: 21, quantity: 1 }] }
shop.orders.get(502).refunds = [refund]
shop.orders.get(502).financial_status = "partially_refunded"
shop.returns.get(903).lines = [[21, 1, 1]]
check("remboursement accepté", await post("refunds/create", refund, { secret: "cle-webhooks" }) === "200 remboursement pris en compte")
await post("orders/updated", shop.orders.get(502), { secret: "cle-webhooks" })
shop.returns.get(903).status = "CLOSED"
await post("returns/close", withOrderId(903, 502, "closed"))
check("points repris une seule fois, plus rien en pause", await points(b) === 80 && await paused(21) === 0, `${await points(b)} ${await paused(21)}`)
check("ligne : un article retourné", (await q1("select returned_quantity as n from cercle_lines where line_ref = '21'")).n === 1)

// 6. Cas sans effet et pannes
check("retour inconnu : sans erreur", await post("returns/update", { admin_graphql_api_id: gid(999) }) === "200 retour sans commande")
const c = await member()
const stranger = { id: "", email: "inconnu@essai.test" }
await post("orders/create", order(503, stranger, [[31, 90]], { note_attributes: [], customer: { id: 5 } }), { secret: "cle-webhooks" })
const before = shop.calls.length
shop.returns.set(904, { order: 503, status: "OPEN", lines: [[31, 1]] })
check("client sans compte : ignoré sans erreur", await post("returns/approve", withOrder(904, 503, "open")) === "200 retour pris en compte" && !shop.calls.slice(before).includes("Returns"))
await post("orders/create", order(504, c, [[41, 120]]), { secret: "cle-webhooks" })
shop.returns.set(905, { order: 504, status: "OPEN", lines: [[41, 1]] })
shop.down = true
check("Shopify en panne : réponse 500, à renvoyer", (await post("returns/approve", withOrder(905, 504, "open"), { id: "panne" })).startsWith("500") && await points(c) === 120)
shop.down = false
check("même notification renvoyée : prise en compte", await post("returns/approve", withOrder(905, 504, "open"), { id: "panne" }) === "200 retour pris en compte" && await points(c) === 0, await points(c))
shop.orders.get(504).cancelled_at = new Date().toISOString()
await post("orders/cancelled", shop.orders.get(504), { secret: "cle-webhooks" })
check("commande annulée : plus aucun point", await points(c) === 0 && await balance(c) === 0, `${await points(c)} ${await balance(c)}`)

// 7. Contrôle lancé depuis l'admin
const { secret } = await q1("select secret from cercle_controle where id = 1")
const control = async (key = secret) => {
  const res = await handler(new Request("https://base.test", { method: "POST", headers: { "x-vanora-controle": key } }))
  await background
  return { status: res.status, result: (await q1("select last_result from cercle_controle where id = 1")).last_result }
}
check("contrôle : mauvais secret refusé", (await control("faux")).status === 401)
const d = await member()
order(505, d, [[51, 60]])
shop.returns.set(906, { order: 505, status: "OPEN", lines: [[51, 1]] })
order(506, d, [[52, 70]])
shop.pageSize = 2
const run1 = await control()
check("contrôle : deux commandes perdues rattrapées, sur plusieurs pages", run1.status === 202 && run1.result.startsWith("6 commande(s) relue(s), 2 rattrapée(s)"), run1.result)
check("contrôle : aucun « Attention »", !run1.result.includes("Attention") && !run1.result.includes("échec"), run1.result)
check("contrôle : retour manqué rattrapé", await points(d) === 70 && await paused(51) === 1, await points(d))
const topics = shop.hooks.map((h) => h.topic).sort().join(",")
check("sept abonnements, vers la bonne adresse", shop.hooks.length === 7 && topics === "RETURNS_APPROVE,RETURNS_CANCEL,RETURNS_CLOSE,RETURNS_DECLINE,RETURNS_REOPEN,RETURNS_REQUEST,RETURNS_UPDATE"
  && shop.hooks.every((h) => h.uri === "https://base.test/functions/v1/shopify-orders"), topics)
const totals = [await points(a), await points(b), await points(c), await points(d)].join()
await control()
check("second contrôle : aucun doublon, mêmes points", shop.hooks.length === 7 && [await points(a), await points(b), await points(c), await points(d)].join() === totals, totals)
shop.noReturns = true
const blocked = await control()
check("sans « read_returns » : signalé, le reste continue", blocked.result.includes("Attention") && blocked.result.includes("read_returns") && blocked.result.startsWith("6 commande(s)"), blocked.result)
check("sans « read_returns » : points en pause conservés", await points(d) === 70, await points(d))
shop.noReturns = false
shop.hooks = []
shop.hookRefused = true
const refused = await control()
check("abonnement refusé par Shopify : signalé", refused.result.includes("Attention : notifications de retour non installées"), refused.result)
shop.hookRefused = false

// 8. Base pas encore à jour (038) : la fonction déployée avant le SQL 039 ne casse rien
use(old)
const e = await member()
check("sans 039 : commande enregistrée", await post("orders/create", order(601, e, [[61, 80]]), { secret: "cle-webhooks" }) === "200 enregistrée")
shop.returns.set(907, { order: 601, status: "OPEN", lines: [[61, 1]] })
check("sans 039 : retour reçu sans erreur", await post("returns/approve", withOrder(907, 601, "open")) === "200 retour pris en compte")

console.log(`${ok}/${ok + ko}`)
process.exitCode = ko ? 1 : 0
