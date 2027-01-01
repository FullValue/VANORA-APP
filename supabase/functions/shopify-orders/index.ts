// Reçoit les commandes passées sur la page de paiement Shopify (depuis l'app ou le site) et les range
// dans « checkouts », comme celles payées dans l'app : le client les retrouve dans « Mes commandes »,
// gagne ses points de fidélité et reçoit les notifications de suivi.
// Webhooks à créer dans Shopify → Paramètres → Notifications → Webhooks, au format JSON, vers l'adresse
// de cette fonction : « Création de commande », « Mise à jour de commande », « Annulation de commande ».
// Secret : SHOPIFY_WEBHOOK_SECRET (la clé affichée sous la liste des webhooks dans Shopify).
// Déploiement : supabase functions deploy shopify-orders --no-verify-jwt
// Le Cercle VANORA : chaque ligne payée est rangée dans le registre de fidélité avec son motif ; ajouter aussi
// le webhook « Création de remboursement » pour inverser les lignes retournées.
// Retours : chaque nuit, la fonction s'abonne elle-même aux notifications de retour (autorisation read_returns) ; les points
// des articles en cours de retour sont suspendus, puis rendus ou repris. Base nécessaire : 039_points_immediats_promotions.sql.
// Rattachement au membre : compte de l'app, numéro de carte saisi au panier (attribut « Carte VANORA »),
// compte Shopify connu, puis e-mail. Base nécessaire : supabase/034_cercle_rattachement.sql.
// Contrôle quotidien : appelée par la base avec l'en-tête « x-vanora-controle », la fonction relit les commandes
// récentes chez Shopify (autorisation read_orders) et rattrape celles dont la notification s'est perdue.
import { createClient } from "npm:@supabase/supabase-js@2"
import { admin, cutOffer, syncMemberCodes } from "../_shared/cercle.ts"
import { shopifyAdminToken } from "../_shared/order.ts"

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

// Signature Shopify : HMAC-SHA256 du corps brut, encodé en base64, avec la clé des webhooks
// ou, pour les notifications de retour auxquelles l'application s'abonne elle-même, avec le secret de l'application
const signedByShopify = async (body: string, signature: string) =>
  await signedWith(Deno.env.get("SHOPIFY_WEBHOOK_SECRET"), body, signature) ||
  await signedWith(Deno.env.get("SHOPIFY_CLIENT_SECRET"), body, signature)

async function signedWith(secret: string | undefined, body: string, signature: string) {
  if (!secret || !signature) return false
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)))
  const expected = btoa(String.fromCharCode(...mac))
  if (expected.length !== signature.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
  return diff === 0
}

type Refund = { refund_line_items?: { id: number; line_item_id: number; quantity: number }[] }

type ShopifyOrder = {
  id: number
  name: string
  email?: string | null
  contact_email?: string | null
  customer?: { id: number } | null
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
  refunds?: Refund[]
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

const attributeOf = (order: ShopifyOrder, name: string) =>
  order.note_attributes?.find((a) => a.name.trim().toLowerCase() === name.toLowerCase())?.value?.trim() || null

const emailOf = (order: ShopifyOrder) => (order.email || order.contact_email || "").trim().toLowerCase()

type Member = { user_id: string | null; via?: string; personnel?: boolean; carte_inconnue?: boolean }

// Membre de la commande ; « personnel » : la commande est bien la sienne et peut s'afficher dans son compte
async function memberOf(order: ShopifyOrder): Promise<Member> {
  const card = attributeOf(order, "Carte VANORA")
  const { data, error } = await db.rpc("cercle_member_of", {
    p_app: attributeOf(order, "_vanora_user"),
    p_card: card,
    p_customer: order.customer?.id ? `gid://shopify/Customer/${order.customer.id}` : null,
    p_email: emailOf(order),
  })
  // 034 n'est pas encore installé : seules les commandes de l'app sont rattachées
  if (error?.code === "PGRST202") {
    console.error("supabase/034_cercle_rattachement.sql n'est pas installé")
    return { user_id: attributeOf(order, "_vanora_user"), via: "app", personnel: true }
  }
  if (error) throw new Error(error.message)
  const member = data as Member
  if (card && member.carte_inconnue) await db.rpc("cercle_unknown_card", { p_order: order.name, p_card: card })
  return member
}

// Lignes de la commande pour le registre : le motif de chaque remise vient du décompte Shopify
async function toCercle(order: ShopifyOrder, userId: string | null) {
  if (!PAID.includes(order.financial_status ?? "paid") && !order.cancelled_at) return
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
  const { error } = await db.rpc("cercle_ingest_shopify", {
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
  // Le Cercle V2 (032 et 034) n'est pas encore installé : la commande est enregistrée quand même
  if (error?.code === "PGRST202") return
  if (error) throw new Error(error.message)
  // Remboursements déjà connus de Shopify : sans effet s'ils ont été pris en compte
  for (const refund of order.refunds ?? []) await refundToCercle(refund)
  await syncMemberCodes(db, userId).catch((e) => console.error("codes du Cercle", e))
  await cutSoldOut().catch((e) => console.error("offres VIP épuisées", e))
}

// Offre VIP dont le stock alloué est épuisé : ses codes ne passent plus, ni sur le site ni en caisse
async function cutSoldOut() {
  const { data } = await db.from("cercle_vip_offers").select("id").eq("stock", 0)
  for (const offer of data ?? []) await cutOffer(db, offer.id)
}

// Remboursement : seules les lignes retournées sont inversées, chacune une seule fois
async function refundToCercle(refund: Refund) {
  const users = new Set<string>()
  for (const item of refund.refund_line_items ?? []) {
    const { data, error } = await db.rpc("cercle_refund_line", {
      p_refund_line: String(item.id),
      p_line: String(item.line_item_id),
      p_quantity: item.quantity,
    })
    if (error?.code === "PGRST202") return
    if (error) throw new Error(error.message)
    if (data) users.add(data as string)
  }
  for (const u of users) await syncMemberCodes(db, u).catch((e) => console.error("codes du Cercle", e))
}

// --- Retours en cours : demandés par le client ou ouverts par l'équipe, pas encore remboursés
type ReturnsOf = {
  order: {
    returns: {
      nodes: {
        status: string
        returnLineItems: { nodes: { quantity?: number; refundedQuantity?: number; fulfillmentLineItem?: { lineItem: { id: string } } }[] }
      }[]
    }
  } | null
}
const RETURNING = ["REQUESTED", "OPEN"]
// Renseigné quand l'application n'a pas le droit de lire les retours : affiché dans le résultat du contrôle
let returnsProblem: string | null = null

async function syncReturns(order: ShopifyOrder) {
  // Un retour ne porte que sur un article déjà expédié ou remis
  if (!(order.fulfillments ?? []).length) return
  const { count, error: countError } = await db.from("cercle_lines").select("id", { count: "exact", head: true }).eq("order_ref", order.name)
  if (countError) throw new Error(countError.message)
  if (!count) return
  let data: ReturnsOf
  try {
    data = await admin<ReturnsOf>(
      `query Returns($id: ID!) { order(id: $id) { returns(first: 20, reverse: true) { nodes {
        status
        returnLineItems(first: 100) { nodes { ... on ReturnLineItem { quantity refundedQuantity fulfillmentLineItem { lineItem { id } } } } }
      } } } }`,
      { id: `gid://shopify/Order/${order.id}` },
    )
    returnsProblem = null
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    if (!/access denied|read_returns|non configurée/i.test(message)) throw e
    returnsProblem = "retours non suivis, l’autorisation « read_returns » manque dans Shopify"
    console.error("retours Shopify", message)
    return
  }
  const lines: Record<string, number> = {}
  for (const r of data.order?.returns.nodes ?? []) {
    if (!RETURNING.includes(r.status)) continue
    for (const item of r.returnLineItems.nodes) {
      const line = item.fulfillmentLineItem?.lineItem.id.split("/").pop()
      const left = (item.quantity ?? 0) - (item.refundedQuantity ?? 0)
      if (line && left > 0) lines[line] = (lines[line] ?? 0) + left
    }
  }
  const { data: user, error } = await db.rpc("cercle_sync_returns", { p_order: order.name, p_lines: lines })
  // 039 n'est pas encore installé
  if (error?.code === "PGRST202") return
  if (error) throw new Error(error.message)
  if (user) await syncMemberCodes(db, user as string).catch((e) => console.error("codes du Cercle", e))
}

// Abonnement aux notifications de retour : créé une seule fois, celles déjà en place ne sont pas touchées
const RETURN_TOPICS = ["RETURNS_REQUEST", "RETURNS_APPROVE", "RETURNS_DECLINE", "RETURNS_CANCEL", "RETURNS_CLOSE", "RETURNS_REOPEN", "RETURNS_UPDATE"]
async function watchReturns() {
  const uri = `${Deno.env.get("SUPABASE_URL")}/functions/v1/shopify-orders`
  const found = await admin<{ webhookSubscriptions: { nodes: { topic: string; uri: string }[] } }>(
    `query Hooks($topics: [WebhookSubscriptionTopic!]) { webhookSubscriptions(first: 100, topics: $topics) { nodes { topic uri } } }`,
    { topics: RETURN_TOPICS },
  )
  for (const topic of RETURN_TOPICS) {
    if (found.webhookSubscriptions.nodes.some((w) => w.topic === topic && w.uri === uri)) continue
    const made = await admin<{ webhookSubscriptionCreate: { userErrors: { message: string }[] } }>(
      `mutation Watch($topic: WebhookSubscriptionTopic!, $hook: WebhookSubscriptionInput!) {
        webhookSubscriptionCreate(topic: $topic, webhookSubscription: $hook) { userErrors { message } }
      }`,
      { topic, hook: { uri, format: "JSON" } },
    )
    const errors = made.webhookSubscriptionCreate.userErrors
    if (errors.length) throw new Error(errors.map((e) => e.message).join(" ; "))
  }
}

// Shopify n'écrit pas la commande pareil selon la notification : « order » (demandé, accepté, refusé),
// « order_id » (annulé, clos, rouvert), ou rien du tout (modifié) : elle est alors demandée à partir du retour
type ReturnNotice = { admin_graphql_api_id?: string; order_id?: number; order?: { id?: number; admin_graphql_api_id?: string } }
async function orderOfReturn(notice: ReturnNotice): Promise<number | null> {
  const known = notice.order?.id ?? notice.order_id ?? Number(notice.order?.admin_graphql_api_id?.split("/").pop())
  if (known) return known
  if (!notice.admin_graphql_api_id) return null
  const data = await admin<{ return: { order: { id: string } } | null }>(
    `query OrderOfReturn($id: ID!) { return(id: $id) { order { id } } }`,
    { id: notice.admin_graphql_api_id },
  )
  return Number(data.return?.order.id.split("/").pop()) || null
}

async function readOrder(id: number): Promise<ShopifyOrder> {
  const token = await shopifyAdminToken()
  if (!token) throw new Error("L’application Shopify n’est pas reliée")
  const res = await fetch(`https://${Deno.env.get("SHOPIFY_STORE_DOMAIN")}/admin/api/2026-10/orders/${id}.json`, {
    headers: { "X-Shopify-Access-Token": token },
  })
  if (!res.ok) throw new Error(`Shopify ${res.status}`)
  return ((await res.json()) as { order: ShopifyOrder }).order
}

// Enregistre une commande, nouvelle ou connue, et renvoie ce qui a été fait
async function handleOrder(order: ShopifyOrder, reread = false): Promise<string> {
  const member = await memberOf(order)
  await toCercle(order, member.user_id)
  // Commandes payées dans l'app par Stripe et recopiées dans Shopify : déjà enregistrées
  if ((order.tags ?? "").split(",").map((t) => t.trim()).includes("app-vanora")) return "déjà connue"
  const email = emailOf(order)
  const amountCents = Math.round(Number(order.total_price) * 100)
  // Une commande se prépare une fois payée : Shopify rappelle cette fonction quand le paiement arrive
  const paid = PAID.includes(order.financial_status ?? "paid")

  // Commande réglée avec la carte d'un membre et un autre e-mail : ses points, sans l'adresse de l'acheteur
  const byCard = member.via === "carte"
  const userId = member.user_id && (member.via === "app" || (byCard && member.personnel)) ? member.user_id : null
  if (member.user_id && byCard && !member.personnel && order.source_name !== "pos" && (paid || order.cancelled_at)) {
    const { error } = await db.rpc("card_order_points", {
      p_user: member.user_id,
      p_order: order.name,
      p_cents: amountCents,
      p_cancelled: Boolean(order.cancelled_at),
    })
    if (error) throw new Error(error.message)
  }
  if (!email || !(amountCents > 0)) return "ignorée"

  const shipping = order.shipping_lines?.[0]
  const person = order.shipping_address ?? order.billing_address ?? {}
  const status = statusOf(order)
  const tracking = order.fulfillments?.find((f) => f.tracking_number)?.tracking_number ?? null
  const payload = {
    source: "shopify",
    fromApp: attributeOf(order, "_vanora_app") === "1",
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
  if (readError) throw new Error(readError.message)

  if (!existing) {
    if (!paid) return "en attente de paiement"
    // En deux temps, comme une commande payée dans l'app : l'attribution du numéro déclenche
    // les points de fidélité et la notification « Commande confirmée »
    const { data: created, error: insertError } = await db
      .from("checkouts")
      .insert({ email, amount_cents: amountCents, payload, status: "creation", shopify_order: order.name, user_id: userId, created_at: order.created_at })
      .select("id")
      .single()
    if (insertError) throw new Error(insertError.message)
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
    if (codeError) throw new Error(codeError.message)
    return "enregistrée"
  }

  // Commande déjà connue : seul un changement d'état (expédition, livraison, annulation) est repris
  const history = (existing.status_history ?? []) as { status: Status; at: string }[]
  // Contrôle quotidien : l'API peut masquer l'adresse du client, celle déjà enregistrée est gardée
  const update: Record<string, unknown> = reread ? {} : { payload, tracking_number: tracking }
  if (!existing.user_id && userId) update.user_id = userId
  if (movesForward(existing.order_status as Status | null, status)) {
    update.order_status = status
    update.status_history = [...history, { status, at: now }]
  }
  if (Object.keys(update).length === 0) return "à jour"
  const { error: updateError } = await db.from("checkouts").update(update).eq("id", existing.id)
  if (updateError) throw new Error(updateError.message)
  return "mise à jour"
}

// --- Contrôle quotidien
async function control(since: string | null) {
  const started = new Date()
  const save = (result: string, complete: boolean) =>
    db.from("cercle_controle").update({
      last_run_at: started.toISOString(),
      last_result: result,
      ...(complete ? { checked_until: started.toISOString() } : {}),
    }).eq("id", 1)
  try {
    const token = await shopifyAdminToken()
    if (!token) {
      await save("Impossible : l’application Shopify n’est pas reliée.", false)
      return
    }
    // Sans l'autorisation, les retours ne sont pas suivis ; le reste du contrôle continue
    const watching = await watchReturns().then(() => null, (e) => {
      console.error("abonnement aux retours", e)
      return "notifications de retour non installées"
    })
    // Une journée de recouvrement ; Shopify ne donne pas accès aux commandes de plus de soixante jours
    const from = new Date(Math.max(
      since ? new Date(since).getTime() - 86_400_000 : Date.now() - 3 * 86_400_000,
      Date.now() - 59 * 86_400_000,
    ))
    let url: string | null = `https://${Deno.env.get("SHOPIFY_STORE_DOMAIN")}/admin/api/2026-10/orders.json?` +
      new URLSearchParams({ status: "any", limit: "100", order: "updated_at asc", updated_at_min: from.toISOString() })
    let read = 0, added = 0
    const failed: string[] = []
    while (url) {
      const res: Response = await fetch(url, { headers: { "X-Shopify-Access-Token": token } })
      if (!res.ok) throw new Error(`Shopify ${res.status}`)
      const { orders } = await res.json() as { orders: ShopifyOrder[] }
      for (const order of orders) {
        read++
        try {
          if (await handleOrder(order, true) === "enregistrée") added++
          await syncReturns(order)
        } catch (e) {
          console.error("contrôle", order.name, e)
          failed.push(order.name)
        }
      }
      url = res.headers.get("link")?.match(/<([^>]+)>;\s*rel="next"/)?.[1] ?? null
    }
    // Une commande en échec sera relue au prochain contrôle
    await save(
      `${read} commande(s) relue(s), ${added} rattrapée(s)${failed.length ? `, en échec : ${failed.slice(0, 10).join(", ")}` : ""}${returnsProblem ?? watching ? `. Attention : ${returnsProblem ?? watching}` : ""}.`,
      failed.length === 0,
    )
  } catch (e) {
    console.error("contrôle quotidien", e)
    await save(`Interrompu : ${e instanceof Error ? e.message : e}`, false)
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Méthode non autorisée", { status: 405 })
  const secret = req.headers.get("x-vanora-controle")
  if (secret) {
    const { data } = await db.from("cercle_controle").select("secret, checked_until").eq("id", 1).maybeSingle()
    if (!data || data.secret !== secret) return new Response("Accès refusé", { status: 401 })
    // La base n'attend pas la fin : le résultat est noté dans « cercle_controle »
    // deno-lint-ignore no-explicit-any
    ;(globalThis as any).EdgeRuntime.waitUntil(control(data.checked_until))
    return new Response("contrôle lancé", { status: 202 })
  }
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
    if (topic.startsWith("returns/")) {
      // La notification ne donne que la référence : la commande, ses remboursements et ses retours sont relus ensemble
      const id = await orderOfReturn(JSON.parse(body))
      if (!id) return await done("retour sans commande")
      const order = await readOrder(id)
      await handleOrder(order, true)
      await syncReturns(order)
      return await done("retour pris en compte")
    }
    const order = JSON.parse(body) as ShopifyOrder
    const result = await handleOrder(order)
    await syncReturns(order)
    return await done(result)
  } catch (e) {
    // Shopify renverra la notification
    console.error("commande Shopify", e)
    return new Response("enregistrement impossible", { status: 500 })
  }
})
