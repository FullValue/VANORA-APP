// Reçoit les commandes passées sur la page de paiement Shopify (depuis l'app ou le site) et les range
// dans « checkouts », comme celles payées dans l'app : le client les retrouve dans « Mes commandes »,
// gagne ses points de fidélité et reçoit les notifications de suivi.
// Webhooks à créer dans Shopify → Paramètres → Notifications → Webhooks, au format JSON, vers l'adresse
// de cette fonction : « Création de commande », « Mise à jour de commande », « Annulation de commande ».
// Secret : SHOPIFY_WEBHOOK_SECRET (la clé affichée sous la liste des webhooks dans Shopify).
// Déploiement : supabase functions deploy shopify-orders --no-verify-jwt
// Le Cercle VANORA : chaque ligne payée est rangée dans le registre de fidélité avec son motif ; ajouter aussi
// le webhook « Création de remboursement » pour inverser les lignes retournées.
import { createClient } from "npm:@supabase/supabase-js@2"
import { syncMemberCodes } from "../_shared/cercle.ts"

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
  processed_at?: string | null
  cancelled_at?: string | null
  financial_status?: string | null
  source_name?: string | null
  discount_codes?: { code: string }[]
  discount_applications?: { type: string; code?: string | null; title?: string | null }[]
  total_price: string
  tags?: string
  note_attributes?: { name: string; value: string }[]
  line_items: {
    id: number
    variant_id?: number | null
    title: string
    variant_title?: string | null
    quantity: number
    price: string
    gift_card?: boolean
    properties?: { name: string; value: string }[]
    discount_allocations?: { amount: string; discount_application_index: number }[]
  }[]
  shipping_lines?: { title: string; price: string }[]
  shipping_address?: {
    first_name?: string; last_name?: string; address1?: string | null; address2?: string | null
    zip?: string; city?: string; country_code?: string; phone?: string | null
  } | null
  phone?: string | null
  billing_address?: { first_name?: string; last_name?: string } | null
  fulfillment_status?: string | null
  fulfillments?: {
    status?: string
    shipment_status?: string | null
    tracking_number?: string | null
    tracking_company?: string | null
    created_at?: string
    updated_at?: string
  }[]
}

type Status = "confirmee" | "preparation" | "expediee" | "livree" | "annulee"

// État de suivi déduit de Shopify : annulée, livrée, expédiée, sinon confirmée
function statusOf(order: ShopifyOrder): Status {
  if (order.cancelled_at) return "annulee"
  const shipments = order.fulfillments ?? []
  if (shipments.some((f) => f.shipment_status === "delivered")) return "livree"
  // Vente à la caisse : le client repart avec ses articles
  if (order.source_name === "pos" && order.fulfillment_status === "fulfilled") return "livree"
  if (order.fulfillment_status === "fulfilled" || shipments.some((f) => f.status === "success")) return "expediee"
  if (order.fulfillment_status === "partial") return "preparation"
  return "confirmee"
}

// Shopify ne connaît pas la préparation faite dans l'app : une simple mise à jour de la commande chez lui
// ne doit jamais la faire reculer (« En préparation » redevenait « Confirmée »)
const ORDER: Status[] = ["confirmee", "preparation", "expediee", "livree", "annulee"]
const movesForward = (from: Status | null, to: Status) => ORDER.indexOf(to) > ORDER.indexOf(from ?? "confirmee")

const cents = (amount: string | number | null | undefined) => Math.round(Number(amount ?? 0) * 100)
const PAID = ["paid", "partially_refunded", "refunded"]

// Membre de la commande : compte de l'app transmis au panier, sinon e-mail du client (site, caisse)
async function memberOf(order: ShopifyOrder): Promise<string | null> {
  const fromApp = order.note_attributes?.find((a) => a.name === "_vanora_user")?.value
  if (fromApp) return fromApp
  const email = (order.email || order.contact_email || "").trim().toLowerCase()
  if (!email) return null
  const { data } = await db.rpc("cercle_user_by_email", { p_email: email })
  return (data as string | null) ?? null
}

// Lignes de la commande pour le registre : le motif de chaque remise vient du décompte Shopify
async function toCercle(order: ShopifyOrder) {
  if (!PAID.includes(order.financial_status ?? "paid") && !order.cancelled_at) return
  const userId = await memberOf(order)
  if (!userId) return
  const apps = order.discount_applications ?? []
  const tags = (order.tags ?? "").split(",").map((t) => t.trim())
  const channel = order.source_name === "pos"
    ? "boutique"
    : order.note_attributes?.some((a) => a.name === "_vanora_app" && a.value === "1") || tags.includes("app-vanora")
      ? "app"
      : "web"
  // Remise du produit : livraison constatée, sinon expédition + quelques jours d'acheminement, retrait au départ
  const shipments = (order.fulfillments ?? []).filter((f) => f.status === "success")
  const delivered = shipments.find((f) => f.shipment_status === "delivered")
  const fulfilledAt = delivered?.updated_at
    ?? (shipments[0]?.created_at
      ? new Date(new Date(shipments[0].created_at).getTime() + (order.shipping_address ? 5 : 0) * 86_400_000).toISOString()
      : null)
  const { error } = await db.rpc("cercle_ingest_order", {
    p_order: {
      order_ref: order.name,
      user_id: userId,
      channel,
      paid_at: order.processed_at ?? order.created_at,
      fulfilled_at: fulfilledAt,
      cancelled: Boolean(order.cancelled_at),
      discount_codes: (order.discount_codes ?? []).map((d) => d.code),
      samples: (order.note_attributes?.find((a) => a.name === "_cercle_echantillons")?.value ?? "").split(", ").filter(Boolean),
      lines: order.line_items.map((l) => ({
        line_ref: String(l.id),
        variant_ref: l.variant_id ? `gid://shopify/ProductVariant/${l.variant_id}` : null,
        title: l.variant_title ? `${l.title} – ${l.variant_title}` : l.title,
        quantity: l.quantity,
        price_cents: cents(l.price),
        gift_card: Boolean(l.gift_card),
        properties: Object.fromEntries((l.properties ?? []).map((p) => [p.name, p.value])),
        allocations: (l.discount_allocations ?? []).map((a) => {
          const app = apps[a.discount_application_index]
          return {
            cents: cents(a.amount),
            kind: app?.type === "discount_code" ? "code" : app?.type ?? "manual",
            code: app?.code ?? null,
          }
        }),
      })),
    },
  })
  // Le Cercle V2 (032) n'est pas encore installé : la commande est enregistrée quand même
  if (error?.code === "PGRST202") return
  if (error) throw new Error(error.message)
  await syncMemberCodes(db, userId).catch((e) => console.error("codes du Cercle", e))
}

// Remboursement : seules les lignes retournées sont inversées
async function refundToCercle(refund: { refund_line_items?: { line_item_id: number; quantity: number }[] }) {
  const users = new Set<string>()
  for (const item of refund.refund_line_items ?? []) {
    const { data: line } = await db.from("cercle_lines").select("order_ref, user_id").eq("line_ref", String(item.line_item_id)).maybeSingle()
    if (!line) continue
    const { error } = await db.rpc("cercle_return_line", { p_order: line.order_ref, p_line: String(item.line_item_id), p_quantity: item.quantity })
    if (error) throw new Error(error.message)
    users.add(line.user_id)
  }
  for (const u of users) await syncMemberCodes(db, u).catch((e) => console.error("codes du Cercle", e))
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 })
  const body = await req.text()
  if (!(await signedByShopify(body, req.headers.get("x-shopify-hmac-sha256") ?? ""))) {
    return new Response("Signature invalide", { status: 401 })
  }
  // Une notification relancée par Shopify n'a jamais de second effet
  const eventId = req.headers.get("x-shopify-webhook-id")
  const topic = req.headers.get("x-shopify-topic") ?? ""
  if (eventId) {
    const { data: seen } = await db.from("cercle_webhook_events").select("id").eq("id", eventId).maybeSingle()
    if (seen) return new Response("déjà traitée")
  }
  const done = async (message: string) => {
    if (eventId) await db.rpc("cercle_first_delivery", { p_id: eventId, p_topic: topic })
    return new Response(message)
  }
  try {
    if (topic === "refunds/create") {
      await refundToCercle(JSON.parse(body))
      return await done("remboursement pris en compte")
    }
    await toCercle(JSON.parse(body) as ShopifyOrder)
  } catch (e) {
    console.error("Le Cercle", e)
    return new Response("registre indisponible", { status: 500 })
  }
  const order = JSON.parse(body) as ShopifyOrder
  // Commandes payées dans l'app par Stripe et recopiées dans Shopify : déjà enregistrées
  if ((order.tags ?? "").split(",").map((t) => t.trim()).includes("app-vanora")) return await done("déjà connue")
  const email = (order.email || order.contact_email || "").trim().toLowerCase()
  const amountCents = Math.round(Number(order.total_price) * 100)
  if (!email || !(amountCents > 0)) return await done("ignorée")

  // Une commande se prépare une fois payée : Shopify rappelle cette fonction quand le paiement arrive
  const paid = PAID.includes(order.financial_status ?? "paid")

  const attribute = (name: string) => order.note_attributes?.find((a) => a.name === name)?.value ?? null
  const userId = attribute("_vanora_user")
  const shipping = order.shipping_lines?.[0]
  const person = order.shipping_address ?? order.billing_address ?? {}
  const status = statusOf(order)
  const tracking = order.fulfillments?.find((f) => f.tracking_number)?.tracking_number ?? null
  const payload = {
    source: "shopify",
    fromApp: attribute("_vanora_app") === "1",
    ...(order.source_name === "pos" ? { channel: "caisse" } : {}),
    address: {
      email,
      firstName: person.first_name ?? "",
      lastName: person.last_name ?? "",
      address1: order.shipping_address?.address1 ?? "",
      address2: order.shipping_address?.address2 ?? "",
      zip: order.shipping_address?.zip,
      city: order.shipping_address?.city,
      countryCode: order.shipping_address?.country_code,
      phone: order.shipping_address?.phone ?? order.phone ?? "",
    },
    lines: order.line_items.map((l) => ({
      title: l.variant_title ? `${l.title} – ${l.variant_title}` : l.title,
      quantity: l.quantity,
      ...(l.variant_id ? { merchandiseId: `gid://shopify/ProductVariant/${l.variant_id}` } : {}),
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
    if (!paid) return await done("en attente de paiement")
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
    return await done("enregistrée")
  }

  // Commande déjà connue : seul un changement d'état (expédition, livraison, annulation) est repris
  const history = (existing.status_history ?? []) as { status: Status; at: string }[]
  const update: Record<string, unknown> = { payload, tracking_number: tracking }
  if (!existing.user_id && userId) update.user_id = userId
  if (movesForward(existing.order_status as Status | null, status)) {
    update.order_status = status
    update.status_history = [...history, { status, at: now }]
  }
  const { error: updateError } = await db.from("checkouts").update(update).eq("id", existing.id)
  if (updateError) return new Response("mise à jour impossible", { status: 500 })
  return await done("mise à jour")
})
