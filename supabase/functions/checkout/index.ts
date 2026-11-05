// Prépare le paiement. Tous les montants sont recalculés ici à partir de Shopify :
// l'app n'envoie jamais de prix, et ne peut donc pas en falsifier.
// Déploiement : supabase functions deploy checkout --no-verify-jwt
import Stripe from "npm:stripe@17"
import { createClient } from "npm:@supabase/supabase-js@2"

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
    .map((_, i) => `p${i}: product(handle: $h${i}) { title variants(first: 100) { nodes { id title availableForSale } } }`)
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
    return { merchandiseId: match.id as string, quantity: line.quantity, title: product.title as string }
  })
}

async function quote(lines: Line[], address: Address, code: string, pickup: boolean) {
  const resolved = await variantIds(lines)
  const data = await storefront(
    `mutation Quote($input: CartInput!) @inContext(country: FR, language: FR) {
      cartCreate(input: $input) {
        cart {
          discountCodes { code applicable }
          lines(first: 50) { nodes { quantity cost { subtotalAmount { amount } totalAmount { amount } } } }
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
  }[]
  // Shopify réduit les quantités au stock restant : le client paierait moins que ce qui serait préparé
  const count = (items: { quantity: number }[]) => items.reduce((n, l) => n + l.quantity, 0)
  if (count(nodes) !== count(lines)) {
    throw new Refusal("Le stock restant ne permet pas cette quantité. Merci de modifier votre panier.")
  }
  const before = nodes.reduce((n, l) => n + Number(l.cost.subtotalAmount.amount), 0)
  const merchandise = nodes.reduce((n, l) => n + Number(l.cost.totalAmount.amount), 0)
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
    discount: Math.round((before - merchandise) * 100) / 100,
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
    const lines = readLines(body.lines)
    const pickup = body.mode === "pickup"
    const address = readAddress(body.address, pickup)
    const code = text(body.discountCode, 100)
    const result = await quote(lines, address, code, pickup)

    if (body.action === "quote") {
      const { resolved: _resolved, ...publicQuote } = result
      return reply(publicQuote)
    }
    if (body.action !== "pay") return reply({ error: "Action inconnue." }, 400)

    const option = result.options.find((o: { handle: string }) => o.handle === body.deliveryHandle)
    if (!option) throw new Refusal("Merci de choisir un mode de livraison.")
    const total = result.merchandise + option.cost
    const amount = Math.round(total * 100)
    if (amount < 50) throw new Refusal("Le montant de cette commande est trop faible.")

    const relayPoint = option.handle === RELAY_HANDLE ? readRelayPoint(body.relayPoint) : null
    const client = db()
    // Le compte vient du jeton vérifié par Supabase, jamais d'une valeur envoyée par l'app
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
    const { data: auth } = token ? await client.auth.getUser(token) : { data: { user: null } }
    const { data: checkout, error } = await client
      .from("checkouts")
      .insert({
        user_id: auth.user?.id ?? null,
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
        },
      })
      .select("id")
      .single()
    if (error) throw error

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!)
    const intent = await stripe.paymentIntents.create(
      {
        amount,
        currency: "eur",
        automatic_payment_methods: { enabled: true },
        // Le numéro figure sur le reçu Stripe : il sert à retrouver une commande passée sans compte.
        // Même calcul que dans stripe-webhook.
        description: `Commande VANORA VN-${checkout.id.replaceAll("-", "").slice(0, 8).toUpperCase()}`,
        receipt_email: address.email,
        metadata: { checkout_id: checkout.id },
      },
      { idempotencyKey: checkout.id },
    )
    await client.from("checkouts").update({ stripe_intent: intent.id }).eq("id", checkout.id)
    return reply({ clientSecret: intent.client_secret, checkoutId: checkout.id, total })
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
