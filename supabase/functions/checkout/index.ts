// Prépare le paiement. Tous les montants sont recalculés ici à partir de Shopify :
// l'app n'envoie jamais de prix, et ne peut donc pas en falsifier.
// Déploiement : supabase functions deploy checkout --no-verify-jwt
import Stripe from "npm:stripe@17"
import { createClient } from "npm:@supabase/supabase-js@2"
import { finishOrder, orderCode } from "../_shared/order.ts"
import { promoLineReduction } from "../_shared/promo.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  })

class Refusal extends Error {}

type Line = { handle: string; variant: string; quantity: number }
type Address = {
  email: string
  firstName: string
  lastName: string
  address1: string
  address2?: string
  zip: string
  city: string
  countryCode: string
  phone?: string
}

const db = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

const stripeClient = () => new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!)

const RELAY_HANDLE = "mondial-relay"
const PICKUP_HANDLE = "retrait-boutique"

// Tarif réglé par Vanora dans l'admin ; l'option n'existe que si elle est activée
async function relayOption(merchandise: number, countryCode: string) {
  if (!Deno.env.get("MONDIAL_RELAY_ENSEIGNE")) return null
  if (!["FR", "BE", "LU", "NL", "ES", "PT", "AT", "DE", "IT"].includes(countryCode)) return null
  const { data } = await db()
    .from("settings")
    .select("relay_enabled, relay_price, relay_free_above")
    .eq("id", 1)
    .single()
  if (!data?.relay_enabled || data.relay_price == null) return null
  const free = data.relay_free_above != null && merchandise >= Number(data.relay_free_above)
  return {
    handle: RELAY_HANDLE,
    title: "Mondial Relay – Point Relais",
    cost: free ? 0 : Number(data.relay_price),
    relay: true,
  }
}

function readRelayPoint(value: Record<string, unknown> | undefined) {
  const point = {
    id: text(value?.id, 10),
    name: text(value?.name),
    address1: text(value?.address1),
    zip: text(value?.zip, 20),
    city: text(value?.city),
    countryCode: text(value?.countryCode, 2).toUpperCase(),
  }
  if (!/^[0-9A-Za-z]{1,10}$/.test(point.id) || !point.name || !point.address1 || !point.zip || !point.city) {
    throw new Refusal("Merci de choisir un point relais.")
  }
  return point
}

async function storefront(query: string, variables: Record<string, unknown>) {
  const domain = Deno.env.get("SHOPIFY_STORE_DOMAIN")
  const res = await fetch(`https://${domain}/api/2026-10/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  })
  const body = await res.json()
  if (!res.ok || body.errors?.length) {
    throw new Error(`Storefront: ${JSON.stringify(body.errors ?? res.status)}`)
  }
  return body.data
}

const sameLabel = (text: string) => text.toLowerCase().replace(/\s+/g, "")
const text = (value: unknown, max = 200) =>
  typeof value === "string" ? value.trim().slice(0, max) : ""

function readLines(value: unknown): Line[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 50) {
    throw new Refusal("Votre panier est vide.")
  }
  return value.map((l) => {
    const quantity = Number(l?.quantity)
    if (!l?.handle || !l?.variant || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new Refusal("Votre panier contient une quantité invalide.")
    }
    return { handle: String(l.handle), variant: String(l.variant), quantity }
  })
}

function readAddress(value: Record<string, unknown> | undefined, pickup: boolean): Address {
  const address: Address = {
    email: text(value?.email, 320).toLowerCase(),
    firstName: text(value?.firstName),
    lastName: text(value?.lastName),
    address1: text(value?.address1),
    address2: text(value?.address2) || undefined,
    zip: text(value?.zip, 20),
    city: text(value?.city),
    countryCode: text(value?.countryCode, 2).toUpperCase(),
    phone: text(value?.phone, 30) || undefined,
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address.email)) {
    throw new Refusal("Merci d’indiquer une adresse e-mail valide.")
  }
  if (!address.firstName || !address.lastName) {
    throw new Refusal("Merci d’indiquer votre prénom et votre nom.")
  }
  // Retrait en boutique : aucune adresse n'est nécessaire
  if (pickup) return { ...address, countryCode: "FR" }
  if (!address.address1 || !address.zip || !address.city) {
    throw new Refusal("Merci de compléter votre adresse de livraison.")
  }
  if (address.countryCode.length !== 2) throw new Refusal("Merci de choisir un pays.")
  return address
}

async function variantIds(lines: Line[]) {
  const handles = [...new Set(lines.map((l) => l.handle))]
  const declarations = handles.map((_, i) => `$h${i}: String!`).join(", ")
  const fields = handles
    .map((_, i) => `p${i}: product(handle: $h${i}) { title variants(first: 100) { nodes { id title availableForSale price { amount } compareAtPrice { amount } } } }`)
    .join("\n")
  const data = await storefront(
    `query Variants(${declarations}) {\n${fields}\n}`,
    Object.fromEntries(handles.map((h, i) => [`h${i}`, h])),
  )
  return lines.map((line) => {
    const product = data[`p${handles.indexOf(line.handle)}`]
    if (!product) throw new Refusal("Un article de votre panier n’est plus disponible.")
    const nodes = product.variants.nodes
    const match =
      nodes.find((v: { title: string }) => sameLabel(v.title) === sameLabel(line.variant)) ??
      (nodes.length === 1 ? nodes[0] : null)
    if (!match) throw new Refusal(`Le format ${line.variant} de ${product.title} n’est plus disponible.`)
    if (!match.availableForSale) throw new Refusal(`${product.title} (${line.variant}) est épuisé.`)
    // Le client paie le prix de vente de Shopify, promotion Shopify comprise (prix barré), comme sur le site
    // et comme l'app l'affiche (src/commerce/mergeCatalogue.ts). Les promotions de l'admin Vanora
    // (product_promotions) s'appliquent ensuite sur ce prix.
    const unitPrice = Number(match.price?.amount ?? 0)
    return { merchandiseId: match.id as string, quantity: line.quantity, title: product.title as string, variant: match.title as string, unitPrice }
  })
}

// Stripe refuse moins de 50 centimes : la carte laisse ce minimum plutôt qu'un reste impayable
const giftCardShare = (totalCents: number, balanceCents: number) => {
  const share = Math.min(totalCents, balanceCents)
  const rest = totalCents - share
  return rest > 0 && rest < 50 ? Math.max(totalCents - 50, 0) : share
}

// Annule le paiement Stripe, puis rend le montant à la carte. Si le client a payé entre-temps, rien ne bouge.
// deno-lint-ignore no-explicit-any
async function abandonCheckout(client: any, checkout: { id: string; stripe_intent: string | null }) {
  if (checkout.stripe_intent) {
    const stripe = stripeClient()
    try {
      await stripe.paymentIntents.cancel(checkout.stripe_intent)
    } catch {
      const intent = await stripe.paymentIntents.retrieve(checkout.stripe_intent)
      if (intent.status !== "canceled") return false
    }
  }
  const { data, error } = await client.rpc("gift_card_release", { p_checkout: checkout.id })
  if (error) throw error
  return Boolean(data)
}

// Une app fermée en plein paiement ne doit pas bloquer le solde : au bout de 30 minutes, il est rendu
// deno-lint-ignore no-explicit-any
async function releaseStaleHolds(client: any, code: string) {
  const clean = code.toUpperCase().replace(/[^0-9A-Z]/g, "")
  const { data: card } = await client.from("gift_cards").select("id").eq("code", clean).maybeSingle()
  if (!card) return
  const { data: stale } = await client
    .from("checkouts")
    .select("id, stripe_intent")
    .eq("gift_card_id", card.id)
    .eq("status", "en_attente")
    .lt("created_at", new Date(Date.now() - 30 * 60 * 1000).toISOString())
  for (const checkout of stale ?? []) await abandonCheckout(client, checkout)
}

// deno-lint-ignore no-explicit-any
async function giftCardBalance(client: any, code: string) {
  await releaseStaleHolds(client, code)
  const { data, error } = await client.rpc("gift_card_lookup", { p_code: code })
  if (error) throw error
  return (data?.[0]?.balance_cents ?? null) as number | null
}

// deno-lint-ignore no-explicit-any
async function currentUserId(client: any, req: Request) {
  // Le compte vient du jeton vérifié par Supabase, jamais d'une valeur envoyée par l'app
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  const { data } = token ? await client.auth.getUser(token) : { data: { user: null } }
  return (data.user?.id ?? null) as string | null
}

// Achat d'une carte cadeau : les montants possibles sont ceux réglés par Vanora dans l'admin
// deno-lint-ignore no-explicit-any
async function buyVipTicket(body: any, req: Request) {
  const client = db()
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  const { data: auth } = token ? await client.auth.getUser(token) : { data: { user: null } }
  const user = auth.user
  if (!user?.email) throw new Refusal("Connectez-vous pour réserver.")
  const eventId = text(body.eventId, 36)
  const quantity = Number(body.quantity)
  if (!/^[0-9a-f-]{36}$/i.test(eventId) || !Number.isInteger(quantity)) throw new Refusal("Réservation invalide.")
  const { data: event } = await client
    .from("vip_events")
    .select("title, price, deposit")
    .eq("id", eventId)
    .maybeSingle()
  if (!event || !(Number(event.price) > 0)) throw new Refusal("Ce rendez-vous n’est pas disponible.")
  const unit = Math.min(Number(event.deposit ?? event.price), Number(event.price))
  const amount = Math.round(unit * 100) * quantity
  const meta = user.user_metadata ?? {}
  const { data: checkout, error } = await client
    .from("checkouts")
    .insert({
      user_id: user.id,
      email: user.email.toLowerCase(),
      amount_cents: amount,
      payload: {
        kind: "vip_ticket",
        address: { email: user.email, firstName: meta.first_name ?? "", lastName: meta.last_name ?? "" },
        lines: [{ title: `${event.title} · ${quantity} place${quantity > 1 ? "s" : ""}`, quantity }],
        shipping: { title: "Billet électronique", code: "billet", price: 0 },
        discount: null,
        event: { id: eventId, quantity },
      },
    })
    .select("id")
    .single()
  if (error) throw error
  // Places gardées pendant le paiement ; les contrôles VIP et de capacité sont faits par la base
  const { data: held, error: holdError } = await client.rpc("hold_vip_tickets", {
    p_checkout: checkout.id,
    p_event: eventId,
    p_user: user.id,
    p_quantity: quantity,
  })
  if (holdError || held !== amount) {
    await client.from("checkouts").update({ status: "abandonnee" }).eq("id", checkout.id)
    const message = holdError?.message ?? ""
    throw new Refusal(
      message.includes("VIP_REQUIS")
        ? "Ce rendez-vous est réservé aux membres du Cercle."
        : message.includes("COMPLET")
          ? "Il ne reste plus assez de places."
          : message.includes("TROP_DE_PLACES")
            ? "Ce nombre de places dépasse la limite par réservation."
            : "Ce rendez-vous n’est plus disponible.",
    )
  }
  const intent = await stripeClient().paymentIntents.create(
    {
      amount,
      currency: "eur",
      automatic_payment_methods: { enabled: true },
      description: `Billet VANORA · ${event.title}`,
      receipt_email: user.email,
      metadata: { checkout_id: checkout.id },
    },
    { idempotencyKey: checkout.id },
  )
  await client.from("checkouts").update({ stripe_intent: intent.id }).eq("id", checkout.id)
  return reply({ clientSecret: intent.client_secret, checkoutId: checkout.id, amount: amount / 100 })
}

async function buyGiftCard(body: any, req: Request) {
  const client = db()
  const { data: settings, error: settingsError } = await client
    .from("settings")
    .select("gift_cards_enabled, gift_card_amounts")
    .eq("id", 1)
    .single()
  if (settingsError) throw settingsError
  const amounts = String(settings.gift_card_amounts ?? "")
    .split(/[^0-9]+/)
    .map(Number)
    .filter((n) => n > 0)
  const euros = Number(body.amount)
  if (!settings.gift_cards_enabled || !amounts.includes(euros)) {
    throw new Refusal("Ce montant n’est pas disponible.")
  }
  const address = readAddress(body.address, true)
  const { data: checkout, error } = await client
    .from("checkouts")
    .insert({
      user_id: await currentUserId(client, req),
      email: address.email,
      amount_cents: euros * 100,
      payload: {
        kind: "gift_card",
        address,
        lines: [{ title: `Carte cadeau VANORA ${euros} €`, quantity: 1 }],
        shipping: { title: "Envoi numérique", code: "carte-cadeau", price: 0 },
        discount: null,
        gift: {
          recipientName: text(body.recipientName) || null,
          recipientEmail: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text(body.recipientEmail, 320))
            ? text(body.recipientEmail, 320).toLowerCase()
            : null,
          message: text(body.message, 300) || null,
        },
      },
    })
    .select("id")
    .single()
  if (error) throw error
  const intent = await stripeClient().paymentIntents.create(
    {
      amount: euros * 100,
      currency: "eur",
      automatic_payment_methods: { enabled: true },
      description: `Carte cadeau VANORA ${euros} €`,
      receipt_email: address.email,
      metadata: { checkout_id: checkout.id },
    },
    { idempotencyKey: checkout.id },
  )
  await client.from("checkouts").update({ stripe_intent: intent.id }).eq("id", checkout.id)
  return reply({ clientSecret: intent.client_secret, checkoutId: checkout.id })
}

const BOX_HANDLE = "__coffret"

// Coffret découverte : une ligne propre à l'app. Format, parfums, suppléments et exclusions viennent
// de l'admin et sont vérifiés ici ; la variante transmise vaut « idDuFormat|parfum1,parfum2,… ».
async function boxLines(boxes: Line[]) {
  if (boxes.length === 0) return { lines: [], total: 0, shipping: null as number | null }
  const client = db()
  const { data: s } = await client
    .from("settings")
    .select("coffret_enabled, coffret_shipping_price")
    .eq("id", 1)
    .single()
  if (!s?.coffret_enabled) throw new Refusal("Le coffret découverte n’est pas disponible pour le moment.")
  const { data: formats } = await client.from("coffret_formats").select("*").eq("published", true).order("position")
  const lines = []
  for (const box of boxes) {
    const [formatId, list] = box.variant.includes("|") ? box.variant.split("|") : [formats?.[0]?.id, box.variant]
    const format = (formats ?? []).find((f: { id: string }) => f.id === formatId)
    if (!format) throw new Refusal("Ce format de coffret n’est plus proposé.")
    const handles = (list ?? "").split(",").map((h) => h.trim()).filter(Boolean)
    if (handles.length !== format.sample_count) {
      throw new Refusal(`Votre coffret doit contenir ${format.sample_count} parfums.`)
    }
    if (!format.allow_duplicates && new Set(handles).size !== handles.length) {
      throw new Refusal("Un même parfum ne peut figurer qu’une fois dans ce coffret.")
    }
    const unique = [...new Set(handles)]
    const { data: overrides } = await client
      .from("product_overrides")
      .select("handle, coffret_supplement, coffret_excluded, hidden")
      .in("handle", unique)
    const data = await storefront(
      `query Box(${unique.map((_, i) => `$h${i}: String!`).join(", ")}) {
        ${unique.map((_, i) => `p${i}: product(handle: $h${i}) { title vendor collections(first: 100) { nodes { handle } } }`).join("\n")}
      }`,
      Object.fromEntries(unique.map((h, i) => [`h${i}`, h])),
    )
    let supplements = 0
    const names = handles.map((handle) => {
      const product = data[`p${unique.indexOf(handle)}`]
      const rule = (overrides ?? []).find((o: { handle: string }) => o.handle === handle)
      if (!product || rule?.coffret_excluded || rule?.hidden) {
        throw new Refusal("Un parfum de votre coffret n’est plus proposé en échantillon.")
      }
      if (
        format.collection &&
        !product.collections.nodes.some((c: { handle: string }) => c.handle === format.collection)
      ) {
        throw new Refusal("Un parfum de votre coffret ne fait pas partie de ce format.")
      }
      supplements += Number(rule?.coffret_supplement ?? 0)
      return `${product.vendor} ${product.title}`
    })
    lines.push({
      merchandiseId: null,
      quantity: box.quantity,
      title: `${format.title} (${handles.length}${format.sample_label ? ` × ${format.sample_label}` : ""}) : ${names.join(", ")}`,
      unitPrice: Math.round((Number(format.price) + supplements) * 100) / 100,
      samples: handles,
      format: format.id,
    })
  }
  return {
    lines,
    total: lines.reduce((n, l) => n + l.unitPrice * l.quantity, 0),
    shipping: s.coffret_shipping_price == null ? null : Number(s.coffret_shipping_price),
  }
}

async function quote(lines: Line[], address: Address, code: string, pickup: boolean, vip = false) {
  const boxes = await boxLines(lines.filter((l) => l.handle === BOX_HANDLE))
  const shopLines = lines.filter((l) => l.handle !== BOX_HANDLE)
  if (shopLines.length === 0) {
    // Coffret seul : rien à calculer chez Shopify, la livraison suit le tarif réglé par Vanora
    const options: { handle: string; title: string; cost: number; pickup?: boolean; relay?: boolean }[] = []
    if (pickup) {
      options.push({ handle: PICKUP_HANDLE, title: "Retrait en boutique", cost: 0, pickup: true })
    } else {
      if (boxes.shipping != null) options.push({ handle: "livraison-coffret", title: "Livraison", cost: boxes.shipping })
      const relay = await relayOption(boxes.total, address.countryCode)
      if (relay) options.push(relay)
    }
    return {
      resolved: boxes.lines,
      merchandiseBefore: boxes.total,
      merchandise: boxes.total,
      discount: 0,
      promoDiscount: 0,
      discountCode: null,
      discountRefused: Boolean(code),
      options,
    }
  }
  const result = await shopQuote(shopLines, address, code, pickup, vip)
  return {
    ...result,
    resolved: [...result.resolved, ...boxes.lines],
    merchandiseBefore: result.merchandiseBefore + boxes.total,
    merchandise: result.merchandise + boxes.total,
  }
}

async function shopQuote(lines: Line[], address: Address, code: string, pickup: boolean, vip: boolean) {
  const resolved = await variantIds(lines)
  const data = await storefront(
    `mutation Quote($input: CartInput!) @inContext(country: FR, language: FR) {
      cartCreate(input: $input) {
        cart {
          discountCodes { code applicable }
          lines(first: 50) {
            nodes {
              quantity
              cost { subtotalAmount { amount } totalAmount { amount } }
              merchandise { ... on ProductVariant { id product { handle } } }
            }
          }
          deliveryGroups(first: 5) {
            nodes { deliveryOptions { handle title estimatedCost { amount } } }
          }
        }
        userErrors { message }
      }
    }`,
    {
      input: {
        lines: resolved.map(({ merchandiseId, quantity }) => ({ merchandiseId, quantity })),
        discountCodes: code ? [code] : [],
        buyerIdentity: { countryCode: address.countryCode, email: address.email },
        delivery: pickup ? undefined : {
          addresses: [
            {
              selected: true,
              oneTimeUse: true,
              address: {
                deliveryAddress: {
                  firstName: address.firstName,
                  lastName: address.lastName,
                  address1: address.address1,
                  address2: address.address2,
                  zip: address.zip,
                  city: address.city,
                  countryCode: address.countryCode,
                },
              },
            },
          ],
        },
      },
    },
  )
  const cart = data.cartCreate.cart
  if (!cart) throw new Refusal(data.cartCreate.userErrors[0]?.message ?? "Adresse de livraison refusée.")
  const nodes = cart.lines.nodes as {
    quantity: number
    cost: { subtotalAmount: { amount: string }; totalAmount: { amount: string } }
    merchandise: { id?: string; product?: { handle: string } }
  }[]
  // Écart entre le prix réduit de Shopify et le prix normal, ligne par ligne
  const unitOf = new Map(resolved.map((r) => [r.merchandiseId, r.unitPrice]))
  const regular = (l: (typeof nodes)[number]) =>
    Math.max(Number(l.cost.subtotalAmount.amount), (unitOf.get(l.merchandise.id ?? "") ?? 0) * l.quantity)
  const surcharge = (l: (typeof nodes)[number]) => regular(l) - Number(l.cost.subtotalAmount.amount)
  // Shopify réduit les quantités au stock restant : le client paierait moins que ce qui serait préparé
  const count = (items: { quantity: number }[]) => items.reduce((n, l) => n + l.quantity, 0)
  if (count(nodes) !== count(lines)) {
    throw new Refusal("Le stock restant ne permet pas cette quantité. Merci de modifier votre panier.")
  }
  const before = nodes.reduce((n, l) => n + regular(l), 0)
  // Promotions réglées dans l'admin : si elles sont illisibles, les prix Shopify s'appliquent
  const { data: promotions } = await db()
    .from("product_promotions")
    .select("handle, percent, ends_at, vip_only")
    .eq("active", true)
  const percentOf = (handle?: string) => {
    const promo = (promotions ?? []).find(
      (p: { handle: string; vip_only?: boolean }) => p.handle === handle && (!p.vip_only || vip),
    )
    return promo && (!promo.ends_at || new Date(promo.ends_at).getTime() > Date.now()) ? Number(promo.percent) : 0
  }
  const promoDiscount =
    Math.round(
      nodes.reduce((sum, l) => {
        const percent = percentOf(l.merchandise.product?.handle)
        return percent ? sum + promoLineReduction(regular(l), l.quantity, percent) : sum
      }, 0) * 100,
    ) / 100
  const afterCodes = nodes.reduce((n, l) => n + Number(l.cost.totalAmount.amount) + surcharge(l), 0)
  const merchandise = Math.max(afterCodes - promoDiscount, 0)
  const options = (cart.deliveryGroups.nodes[0]?.deliveryOptions ?? [])
    // Le point relais demande de choisir un point précis, ce que l'app ne sait pas encore faire
    .filter((o: { title: string }) => !/relais/i.test(o.title))
    .map((o: { handle: string; title: string; estimatedCost: { amount: string } }) => ({
      handle: o.handle,
      title: o.title,
      cost: Number(o.estimatedCost.amount),
    }))
  if (pickup) {
    // Retrait gratuit à la boutique : aucun transporteur, Vanora prévient quand la commande est prête
    options.length = 0
    options.push({ handle: PICKUP_HANDLE, title: "Retrait en boutique", cost: 0, pickup: true })
  } else {
    const relay = await relayOption(merchandise, address.countryCode)
    if (relay) options.push(relay)
  }
  const discountAccepted = code
    ? cart.discountCodes.some((d: { code: string; applicable: boolean }) => d.applicable)
    : false
  return {
    resolved,
    merchandiseBefore: before,
    merchandise,
    discount: Math.round((before - afterCodes) * 100) / 100,
    promoDiscount,
    discountCode: discountAccepted ? code : null,
    discountRefused: Boolean(code) && !discountAccepted,
    options,
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return reply({ error: "Méthode non autorisée." }, 405)
  try {
    const body = await req.json()
    // Chaque préparation de paiement crée une ligne et un paiement Stripe : limitée par appareil.
    // Si la limite ne peut pas être vérifiée, la vente passe quand même.
    if (body.action === "pay" || body.action === "gift_buy" || body.action === "vip_ticket") {
      const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim()
      if (ip) {
        const { data: allowed } = await db().rpc("rate_limit_hit", {
          p_key: `paiement:${ip}`,
          p_max: 30,
          p_seconds: 600,
        })
        if (allowed === false) throw new Refusal("Trop de tentatives. Merci de réessayer dans quelques minutes.")
      }
    }
    if (body.action === "gift_buy") return await buyGiftCard(body, req)
    if (body.action === "vip_ticket") return await buyVipTicket(body, req)
    if (body.action === "cancel") {
      // Le client a fermé la fiche de paiement : le montant revient sur sa carte, les places aux autres
      const client = db()
      const id = text(body.checkoutId, 36)
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ released: false })
      const { data: checkout } = await client
        .from("checkouts")
        .select("id, stripe_intent, gift_card_id, payload")
        .eq("id", id)
        .eq("email", text(body.email, 320).toLowerCase())
        .eq("status", "en_attente")
        .maybeSingle()
      if (checkout?.payload?.kind === "vip_ticket") {
        try {
          await stripeClient().paymentIntents.cancel(checkout.stripe_intent)
        } catch {
          return reply({ released: false })
        }
        await client.rpc("release_vip_tickets", { p_checkout: checkout.id })
        await client.from("checkouts").update({ status: "abandonnee" }).eq("id", checkout.id)
        return reply({ released: true })
      }
      return reply({ released: checkout?.gift_card_id ? await abandonCheckout(client, checkout) : false })
    }
    const lines = readLines(body.lines)
    const pickup = body.mode === "pickup"
    const address = readAddress(body.address, pickup)
    const { data: features } = await db()
      .from("settings")
      .select("feature_delivery, feature_pickup, feature_discount_codes")
      .eq("id", 1)
      .maybeSingle()
    if (pickup ? features?.feature_pickup === false : features?.feature_delivery === false) {
      throw new Refusal(pickup ? "Le retrait en boutique n’est pas disponible." : "La livraison n’est pas disponible.")
    }
    const code = features?.feature_discount_codes === false ? "" : text(body.discountCode, 100)
    const giftCardCode = text(body.giftCardCode, 40)
    // Le statut VIP vient du compte vérifié par Supabase, jamais d'une valeur envoyée par l'app
    const buyer = await currentUserId(db(), req)
    const { data: vip } = buyer ? await db().rpc("is_vip", { p_user: buyer }) : { data: false }
    const result = await quote(lines, address, code, pickup, vip === true)

    if (body.action === "quote") {
      const { resolved: _resolved, ...publicQuote } = result
      const balance = giftCardCode ? await giftCardBalance(db(), giftCardCode) : null
      return reply({
        ...publicQuote,
        giftCardBalanceCents: balance,
        giftCardRefused: Boolean(giftCardCode) && balance === null,
      })
    }
    if (body.action !== "pay") return reply({ error: "Action inconnue." }, 400)

    const option = result.options.find((o: { handle: string }) => o.handle === body.deliveryHandle)
    if (!option) throw new Refusal("Merci de choisir un mode de livraison.")
    const total = result.merchandise + option.cost
    const amount = Math.round(total * 100)
    if (amount <= 0) throw new Refusal("Le montant de cette commande est trop faible.")

    const client = db()
    let giftCents = 0
    if (giftCardCode) {
      const balance = await giftCardBalance(client, giftCardCode)
      if (balance === null) throw new Refusal("Cette carte cadeau n’est pas valable.")
      giftCents = giftCardShare(amount, balance)
    }
    const due = amount - giftCents
    if (due > 0 && due < 50) throw new Refusal("Le montant de cette commande est trop faible.")

    const relayPoint = option.handle === RELAY_HANDLE ? readRelayPoint(body.relayPoint) : null
    const { data: checkout, error } = await client
      .from("checkouts")
      .insert({
        user_id: await currentUserId(client, req),
        email: address.email,
        amount_cents: amount,
        payload: {
          address,
          lines: result.resolved,
          shipping: {
            title: option.title,
            code: option.handle,
            price: option.cost,
            relayPoint,
            pickup: option.handle === PICKUP_HANDLE,
          },
          discount: result.discountCode ? { code: result.discountCode, amount: result.discount } : null,
          promoDiscount: result.promoDiscount,
          giftCard: giftCents > 0 ? { cents: giftCents } : null,
        },
      })
      .select("id")
      .single()
    if (error) throw error

    if (giftCents > 0) {
      const { error: holdError } = await client.rpc("gift_card_hold", {
        p_code: giftCardCode,
        p_checkout: checkout.id,
        p_cents: giftCents,
      })
      if (holdError) {
        await client.from("checkouts").update({ status: "abandonnee" }).eq("id", checkout.id)
        if (holdError.message.includes("CARTE_INSUFFISANTE")) {
          throw new Refusal("Le solde de cette carte a changé. Merci de recalculer votre total.")
        }
        throw holdError
      }
    }

    // Tout est réglé par la carte : aucun paiement Stripe, la commande est enregistrée ici
    if (due === 0) {
      const { data: claimed, error: claimError } = await client
        .from("checkouts")
        .update({ status: "creation", claimed_at: new Date().toISOString() })
        .eq("id", checkout.id)
        .select("*")
        .single()
      if (claimError) throw claimError
      try {
        await finishOrder(client, claimed, null, false)
      } catch (finishError) {
        console.error(finishError)
        const { data: row } = await client.from("checkouts").select("order_code").eq("id", checkout.id).single()
        if (!row?.order_code) {
          await client.from("checkouts").update({ status: "en_attente" }).eq("id", checkout.id)
          await client.rpc("gift_card_release", { p_checkout: checkout.id })
          throw finishError
        }
        // Commande enregistrée mais absente de Shopify : signalée dans l'admin
        await client
          .from("checkouts")
          .update({ status: "erreur", error: String(finishError).slice(0, 1000) })
          .eq("id", checkout.id)
      }
      return reply({ clientSecret: null, checkoutId: checkout.id, total, due: 0 })
    }

    let intent: Stripe.PaymentIntent
    try {
      intent = await stripeClient().paymentIntents.create(
        {
          amount: due,
          currency: "eur",
          automatic_payment_methods: { enabled: true },
          // Le numéro figure sur le reçu Stripe : il sert à retrouver une commande passée sans compte
          description: `Commande VANORA ${orderCode(checkout.id)}`,
          receipt_email: address.email,
          metadata: { checkout_id: checkout.id },
        },
        { idempotencyKey: checkout.id },
      )
    } catch (stripeFailure) {
      // Sans paiement possible, la carte cadeau ne reste pas débitée
      if (giftCents > 0) await client.rpc("gift_card_release", { p_checkout: checkout.id })
      throw stripeFailure
    }
    await client.from("checkouts").update({ stripe_intent: intent.id }).eq("id", checkout.id)
    return reply({ clientSecret: intent.client_secret, checkoutId: checkout.id, total, due: due / 100 })
  } catch (error) {
    if (error instanceof Refusal) return reply({ error: error.message }, 400)
    // Le type d'erreur Stripe ne contient ni clé ni donnée client : il permet de diagnostiquer
    const stripeError = error as { type?: string; code?: string }
    console.error(stripeError.type, stripeError.code, error)
    return reply(
      {
        error: "Le paiement n’a pas pu être préparé. Merci de réessayer.",
        cause: stripeError.type ?? "serveur",
        code: stripeError.code,
      },
      500,
    )
  }
})
