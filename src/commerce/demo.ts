// Serveur de démonstration : répond à la place de Supabase, sur l'appareil et en mémoire.
// Seules les lectures de contenus publics passent par le réseau, sans compte.
// Toute autre demande reste ici, et une demande inconnue est refusée : rien n'atteint la production.
import { productByHandle } from "./liveCatalogue"

type Row = Record<string, any>
const PUBLIC_TABLES = new Set([
  "settings", "experiences", "launches", "vip_events", "announcements", "rewards", "articles",
  "product_overrides", "maison_overrides", "product_promotions", "visual_overrides", "coffret_formats", "home_cards",
])
const USER = "00000000-0000-4000-8000-000000000001"
const EMAIL = "demo@example.com"
const MEMBER = "VAN-DEMO"
const now = () => new Date().toISOString()
const daysAgo = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
const uid = () => crypto.randomUUID()

let user: Row = {
  id: USER,
  aud: "authenticated",
  role: "authenticated",
  email: EMAIL,
  app_metadata: {},
  created_at: daysAgo(60),
  user_metadata: {
    first_name: "Client",
    last_name: "Démonstration",
    phone: "",
    address1: "1 rue de la Démonstration",
    address2: "",
    zip: "92000",
    city: "Nanterre",
    country_code: "FR",
  },
}
const session = () => ({
  access_token: "demo",
  refresh_token: "demo",
  token_type: "bearer",
  expires_in: 864000,
  expires_at: Math.floor(Date.now() / 1000) + 864000,
  user,
})

const stored = new Map<string, string>([["vanora-demo-auth", JSON.stringify(session())]])
export const demoAuth = {
  storageKey: "vanora-demo-auth",
  autoRefreshToken: false,
  storage: {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
  },
}

const db: Record<string, Row[]> = {}
const loading: Record<string, Promise<void>> = {}

function notify(audience: "client" | "admin", category: string, title: string, body: string, at = now()) {
  db.notifications.unshift({
    id: uid(), audience, user_id: audience === "client" ? USER : null, category, title, body,
    target: null, read_at: null, created_at: at,
  })
}

let seeded = false
function seed() {
  if (seeded) return
  seeded = true
  db.notifications = []
  db.checkouts = []
  // La démonstration montre l'app d'un client : jamais l'accès administrateur
  db.admins = []
  db.favorites = []
  db.carts = []
  db.loyalty = [{ at: daysAgo(20), label: "Points d’exemple", points: 120 }]
  db.reward_redemptions = []
  const products = [...productByHandle.values()].filter((p) => p.variants.some((v) => v.available)).slice(0, 4)
  const order = (code: string, status: string, age: number, p: (typeof products)[number]) => {
    const v = p.variants.find((x) => x.available)!
    const steps = ["confirmee", "preparation", "expediee", "livree"]
    db.checkouts.push({
      id: uid(), user_id: USER, email: EMAIL, amount_cents: Math.round(v.price * 100), status: "commandee",
      gift_card_cents: 0, order_code: code, order_status: status, refund_requested_at: null, stripe_intent: null,
      shopify_order: null, tracking_number: null, error: null, created_at: daysAgo(age),
      status_history: steps
        .slice(0, steps.indexOf(status) + 1)
        .map((s, i) => ({ status: s, at: daysAgo(age - i) })),
      payload: {
        address: customerAddress(),
        lines: [{ title: `${p.brand} — ${p.name}`, quantity: 1 }],
        shipping: { title: "Livraison", price: 0 }, discount: null, giftCard: null,
      },
    })
  }
  if (products[0]) order("DEMO-1001", "livree", 24, products[0])
  if (products[1]) order("DEMO-1002", "preparation", 2, products[1])
  db.favorites = products.slice(1, 4).map((p, i) => ({ user_id: USER, handle: p.handle, created_at: daysAgo(i + 1) }))
  db.favor_requests = [{
    id: uid(), client_name: "Client Démonstration", client_email: EMAIL,
    message: "Demande d’exemple : conseil pour un cadeau.", products: [], status: "nouvelle",
    reply: null, replied_at: null, created_at: daysAgo(1),
  }]
  notify("client", "commande", "Commande livrée", "Votre commande DEMO-1001 a été livrée.", daysAgo(21))
  notify("client", "commande", "Commande en préparation", "Votre commande DEMO-1002 est en cours de préparation.", daysAgo(1))
  notify("admin", "commande", "Nouvelle commande", "DEMO-1002 · commande d’exemple", daysAgo(2))
}

const customerAddress = () => {
  const m = user.user_metadata
  return {
    firstName: m.first_name, lastName: m.last_name, address1: m.address1, address2: m.address2,
    zip: m.zip, city: m.city, countryCode: m.country_code, phone: m.phone,
  }
}

// Commande simulée : aucun paiement, elle rejoint le compte de démonstration
export function demoOrder(
  lines: { title: string; quantity: number }[],
  cents: number,
  shipping: Row,
  address: Row,
) {
  seed()
  const id = uid()
  const code = `DEMO-${1001 + db.checkouts.length}`
  db.checkouts.unshift({
    id, user_id: USER, email: EMAIL, amount_cents: cents, status: "commandee", gift_card_cents: 0,
    order_code: code, order_status: "confirmee", refund_requested_at: null, stripe_intent: null,
    shopify_order: null, tracking_number: null, error: null, created_at: now(),
    status_history: [{ status: "confirmee", at: now() }],
    payload: { address, lines, shipping, discount: null, giftCard: null },
  })
  notify("client", "commande", "Commande confirmée", `Votre commande ${code} est bien enregistrée.`)
  notify("admin", "commande", "Nouvelle commande", `${code} · commande simulée`)
  return id
}

async function table(name: string, realUrl: URL, apikey: string, realFetch: typeof fetch) {
  if (!db[name] && PUBLIC_TABLES.has(name)) {
    loading[name] ??= realFetch(`${realUrl.origin}/rest/v1/${name}?select=*`, {
      headers: { apikey, Authorization: `Bearer ${apikey}` },
    }).then(async (r) => {
      if (!r.ok) throw new Error("Contenus indisponibles")
      db[name] = await r.json()
    })
    try {
      await loading[name]
    } catch (error) {
      delete loading[name]
      throw error
    }
  }
  return (db[name] ??= [])
}

const reply = (data: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  })
const refuse = (message: string) => reply({ message, code: "DEMO" }, 400)

const orderTitles: Record<string, [string, string]> = {
  confirmee: ["Commande confirmée", "est bien enregistrée."],
  preparation: ["Commande en préparation", "est en cours de préparation."],
  expediee: ["Commande expédiée", "a été expédiée."],
  livree: ["Commande livrée", "a été livrée."],
  annulee: ["Commande annulée", "a été annulée."],
}

const matches = (row: Row, params: URLSearchParams) =>
  [...params].every(([key, value]) =>
    value.startsWith("eq.") ? String(row[key]) === decodeURIComponent(value.slice(3)) : true,
  )

const loyalty = (rate: number) => {
  const history = [
    ...db.checkouts
      .filter((c) => c.order_status !== "annulee")
      .map((c) => ({
        at: c.created_at, label: `Commande ${c.order_code}`, points: Math.floor((c.amount_cents / 100) * rate),
      })),
    ...db.loyalty,
    ...db.reward_redemptions
      .filter((r) => r.status !== "annulee")
      .map((r) => ({ at: r.created_at, label: r.title, points: -r.points })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  return {
    points: history.reduce((n, h) => n + h.points, 0),
    member_code: MEMBER,
    history,
    redemptions: db.reward_redemptions,
  }
}

async function rpc(name: string, a: Row, read: (t: string) => Promise<Row[]>): Promise<Response> {
  const points = async () => loyalty(Number((await read("settings"))[0]?.loyalty_points_per_euro ?? 0))
  const member = async () => ({
    ...(await points()), user_id: USER, email: EMAIL,
    first_name: user.user_metadata.first_name, last_name: user.user_metadata.last_name,
  })
  switch (name) {
    case "available_slots": case "my_bookings": case "my_gift_cards": case "my_launch_alerts":
    case "my_event_tickets": case "vip_event_availability": case "track_order": case "track_booking":
    case "gift_card_lookup": case "gift_card_for_checkout":
      return reply([])
    case "vip_events_teaser": case "admin_notify_restock": case "admin_notify_launch":
      return reply(0)
    case "my_vip":
      return reply({ vip: false, source: null, spent_cents: 0, threshold_cents: null })
    case "my_orders":
      return reply(db.checkouts.filter((c) => c.order_code))
    case "my_loyalty":
      return reply(await points())
    case "redeem_reward": {
      const reward = (await read("rewards")).find((r) => r.id === a.p_reward_id)
      if (!reward) return refuse("RECOMPENSE_INDISPONIBLE")
      if ((await points()).points < reward.points) return refuse("POINTS_INSUFFISANTS")
      db.reward_redemptions.unshift({
        id: uid(), user_id: USER, code: `DEMO-R${db.reward_redemptions.length + 1}`, title: reward.title,
        points: reward.points, status: "en_attente", created_at: now(), gift_code: null,
      })
      return reply(await points())
    }
    case "request_refund": {
      const order = db.checkouts.find((c) => c.id === a.p_order_id)
      if (!order) return refuse("Commande introuvable.")
      order.refund_requested_at = now()
      notify("admin", "remboursement", "Demande de remboursement", order.order_code)
      return reply(order.refund_requested_at)
    }
    case "request_favor":
      db.favor_requests.unshift({
        id: uid(), client_name: "Client Démonstration", client_email: EMAIL, message: a.p_message,
        products: a.p_products, status: "nouvelle", reply: null, replied_at: null, created_at: now(),
      })
      notify("admin", "faveur", "Nouvelle demande", a.p_message)
      return reply(null)
    case "read_notifications":
      db.notifications.forEach((n) => {
        if (n.audience === a.p_audience && (!a.p_ids || a.p_ids.includes(n.id))) n.read_at ??= now()
      })
      return reply(null)
    case "delete_notification":
      db.notifications = db.notifications.filter((n) => n.id !== a.p_id)
      return reply(null)
    case "admin_customers": {
      const m = await member()
      const q = String(a.p_search ?? "").toLowerCase()
      const found = `${m.email} ${m.first_name} ${m.last_name} ${MEMBER}`.toLowerCase().includes(q)
      return reply(found ? [{
        user_id: USER, email: EMAIL, first_name: m.first_name, last_name: m.last_name, phone: null,
        created_at: user.created_at, orders: db.checkouts.length,
        spent_cents: db.checkouts.reduce((n, c) => n + c.amount_cents, 0), points: m.points,
        member_code: MEMBER, is_admin: false, is_vip: false, vip_source: null,
      }] : [])
    }
    case "admin_team":
      return reply([{ user_id: USER, email: EMAIL, created_at: user.created_at, is_me: true }])
    case "admin_loyalty_member": {
      const q = String(a.p_query ?? "").trim().toLowerCase()
      return reply(q === EMAIL || q === MEMBER.toLowerCase() ? await member() : null)
    }
    case "admin_adjust_points":
      db.loyalty.unshift({ at: now(), label: a.p_note || "Ajustement", points: Number(a.p_points) })
      return reply(null)
    case "admin_set_redemption_status": {
      const r = db.reward_redemptions.find((x) => x.id === a.p_id)
      if (r) r.status = a.p_status
      return reply(null)
    }
    case "admin_answer_favor": {
      const f = db.favor_requests.find((x) => x.id === a.p_id)
      if (f) Object.assign(f, { status: "traitee", reply: a.p_reply, replied_at: now() })
      notify("client", "faveur", "Réponse de VANORA", a.p_reply)
      return reply(null)
    }
    case "admin_send_message":
      notify("client", "message", a.p_title, a.p_body)
      return reply(null)
  }
  return refuse("Cette action n’est pas disponible en démonstration.")
}

export const demoFetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
  const realFetch = globalThis.fetch.bind(globalThis)
  const url = new URL(input instanceof Request ? input.url : String(input))
  const headers = new Headers(init.headers)
  const method = (init.method ?? "GET").toUpperCase()
  const body: any = typeof init.body === "string" && init.body ? JSON.parse(init.body) : {}
  seed()
  const read = (t: string) => table(t, url, headers.get("apikey") ?? "", realFetch)

  if (url.pathname.startsWith("/auth/v1/")) {
    const path = url.pathname.slice(9)
    if (path === "user") {
      if (method === "PUT" && body.data) user = { ...user, user_metadata: { ...user.user_metadata, ...body.data } }
      return reply(user)
    }
    if (path === "token") return reply(session())
    if (path === "logout") return reply(null, 204)
    return refuse("Cette action n’est pas disponible en démonstration.")
  }
  if (url.pathname.startsWith("/functions/v1/")) {
    const name = url.pathname.slice(14)
    if (name === "delete-account" || name === "notify") return reply({ ok: true })
    return reply({ error: "Cette action n’est pas disponible en démonstration." }, 400)
  }
  if (url.pathname.startsWith("/rest/v1/rpc/")) return rpc(url.pathname.slice(13), body, read)
  if (url.pathname.startsWith("/rest/v1/")) {
    const name = url.pathname.slice(9)
    const rows = await read(name)
    if (method === "GET" || method === "HEAD") {
      let found = rows.filter((r) => matches(r, url.searchParams))
      const sort = url.searchParams.get("order")?.split(".")
      if (sort) {
        const dir = sort[1] === "desc" ? -1 : 1
        found = [...found].sort((x, y) => {
          const [p, q] = [x[sort[0]], y[sort[0]]]
          return (typeof p === "number" && typeof q === "number" ? p - q : String(p ?? "").localeCompare(String(q ?? ""))) * dir
        })
      }
      if (headers.get("Accept")?.includes("pgrst.object")) {
        return found[0] ? reply(found[0]) : reply({ code: "PGRST116", message: "0 rows", details: "0 rows" }, 406)
      }
      return reply(found.slice(0, Number(url.searchParams.get("limit") ?? 1000)))
    }
    if (method === "POST") {
      const key =
        name === "carts" ? ["user_id"]
        : name === "favorites" || name === "stock_alerts" ? ["user_id", "handle"]
        : name === "visual_overrides" ? ["key"]
        : ["product_overrides", "maison_overrides", "product_promotions"].includes(name) ? ["handle"]
        : name === "creator_overrides" ? ["name"]
        : ["id"]
      for (const row of Array.isArray(body) ? body : [body]) {
        const old = rows.find((r) => key.every((k) => row[k] != null && r[k] === row[k]))
        if (old) Object.assign(old, row)
        else rows.push({ id: uid(), created_at: now(), ...row })
      }
      return reply([], 201)
    }
    if (method === "PATCH") {
      for (const row of rows.filter((r) => matches(r, url.searchParams))) {
        const before = row.order_status
        Object.assign(row, body)
        if (name === "checkouts" && row.order_status !== before && orderTitles[row.order_status]) {
          row.status_history.push({ status: row.order_status, at: now() })
          const [title, end] = orderTitles[row.order_status]
          notify("client", "commande", title, `Votre commande ${row.order_code} ${end}`)
        }
      }
      return reply(null, 204)
    }
    if (method === "DELETE") {
      db[name] = rows.filter((r) => !matches(r, url.searchParams))
      return reply(null, 204)
    }
  }
  return refuse("Cette action n’est pas disponible en démonstration.")
}
