// Reçoit les commandes passées sur la page de paiement Shopify (depuis l'app ou le site) et les range
// dans « checkouts », comme celles payées dans l'app : le client les retrouve dans « Mes commandes »,
// gagne ses points de fidélité et reçoit les notifications de suivi.
// Webhooks à créer dans Shopify → Paramètres → Notifications → Webhooks, au format JSON, vers l'adresse
// de cette fonction : « Création de commande », « Mise à jour de commande », « Annulation de commande ».
// Secret : SHOPIFY_WEBHOOK_SECRET (la clé affichée sous la liste des webhooks dans Shopify).
// Déploiement : supabase functions deploy shopify-orders --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2"

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

// Signature Shopify : HMAC-SHA256 du corps brut, encodé en base64, avec la clé des webhooks
async function signedByShopify(body: string, signature: string) {
  const secret = Deno.env.get("SHOPIFY_WEBHOOK_SECRET")
  if (!secret || !signature) return false
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)))
  const expected = btoa(String.fromCharCode(...mac))
  if (expected.length !== signature.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
  return diff === 0
}

type ShopifyOrder = {
  id: number
  name: string
  email?: string | null
  contact_email?: string | null
  created_at: string
  cancelled_at?: string | null
  total_price: string
  tags?: string
  note_attributes?: { name: string; value: string }[]
  line_items: { title: string; variant_title?: string | null; quantity: number }[]
  shipping_lines?: { title: string; price: string }[]
  shipping_address?: { first_name?: string; last_name?: string; zip?: string; city?: string } | null
  billing_address?: { first_name?: string; last_name?: string } | null
  fulfillment_status?: string | null
  fulfillments?: { status?: string; shipment_status?: string | null; tracking_number?: string | null; tracking_company?: string | null }[]
}

type Status = "confirmee" | "preparation" | "expediee" | "livree" | "annulee"

// État de suivi déduit de Shopify : annulée, livrée, expédiée, sinon confirmée
function statusOf(order: ShopifyOrder): Status {
  if (order.cancelled_at) return "annulee"
  const shipments = order.fulfillments ?? []
  if (shipments.some((f) => f.shipment_status === "delivered")) return "livree"
  if (order.fulfillment_status === "fulfilled" || shipments.some((f) => f.status === "success")) return "expediee"
  if (order.fulfillment_status === "partial") return "preparation"
  return "confirmee"
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 })
  const body = await req.text()
  if (!(await signedByShopify(body, req.headers.get("x-shopify-hmac-sha256") ?? ""))) {
    return new Response("Signature invalide", { status: 401 })
  }
  const order = JSON.parse(body) as ShopifyOrder
  // Commandes payées dans l'app par Stripe et recopiées dans Shopify : déjà enregistrées
  if ((order.tags ?? "").split(",").map((t) => t.trim()).includes("app-vanora")) return new Response("déjà connue")
  const email = (order.email || order.contact_email || "").trim().toLowerCase()
  const amountCents = Math.round(Number(order.total_price) * 100)
  if (!email || !(amountCents > 0)) return new Response("ignorée")

  const attribute = (name: string) => order.note_attributes?.find((a) => a.name === name)?.value ?? null
  const userId = attribute("_vanora_user")
  const shipping = order.shipping_lines?.[0]
  const person = order.shipping_address ?? order.billing_address ?? {}
  const status = statusOf(order)
  const tracking = order.fulfillments?.find((f) => f.tracking_number)?.tracking_number ?? null
  const payload = {
    source: "shopify",
    fromApp: attribute("_vanora_app") === "1",
    address: { email, firstName: person.first_name ?? "", lastName: person.last_name ?? "", zip: order.shipping_address?.zip, city: order.shipping_address?.city },
    lines: order.line_items.map((l) => ({
      title: l.variant_title ? `${l.title} – ${l.variant_title}` : l.title,
      quantity: l.quantity,
    })),
    shipping: {
      title: shipping?.title ?? "Livraison",
      price: Number(shipping?.price ?? 0),
      pickup: !order.shipping_address,
    },
  }
  const now = new Date().toISOString()

  const { data: existing, error: readError } = await db
    .from("checkouts")
    .select("id, order_status, status_history, user_id")
    .eq("shopify_order", order.name)
    .maybeSingle()
  if (readError) return new Response("base indisponible", { status: 500 })

  if (!existing) {
    // En deux temps, comme une commande payée dans l'app : l'attribution du numéro déclenche
    // les points de fidélité et la notification « Commande confirmée »
    const { data: created, error: insertError } = await db
      .from("checkouts")
      .insert({ email, amount_cents: amountCents, payload, status: "creation", shopify_order: order.name, user_id: userId, created_at: order.created_at })
      .select("id")
      .single()
    if (insertError) return new Response("enregistrement impossible", { status: 500 })
    const { error: codeError } = await db
      .from("checkouts")
      .update({
        status: "commandee",
        order_code: order.name,
        order_status: status,
        status_history: [{ status, at: order.created_at }],
        tracking_number: tracking,
      })
      .eq("id", created.id)
    if (codeError) return new Response("enregistrement impossible", { status: 500 })
    return new Response("enregistrée")
  }

  // Commande déjà connue : seul un changement d'état (expédition, livraison, annulation) est repris
  const history = (existing.status_history ?? []) as { status: Status; at: string }[]
  const update: Record<string, unknown> = { payload, tracking_number: tracking }
  if (!existing.user_id && userId) update.user_id = userId
  if (existing.order_status !== status) {
    update.order_status = status
    update.status_history = [...history, { status, at: now }]
  }
  const { error: updateError } = await db.from("checkouts").update(update).eq("id", existing.id)
  if (updateError) return new Response("mise à jour impossible", { status: 500 })
  return new Response("mise à jour")
})
