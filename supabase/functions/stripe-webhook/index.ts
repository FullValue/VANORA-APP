// Appelée par Stripe après un paiement réussi : enregistre la commande, que Vanora suit dans l'admin.
// Si SHOPIFY_ADMIN_TOKEN est renseigné, la commande est aussi créée dans Shopify pour décompter le stock.
// Déploiement : supabase functions deploy stripe-webhook --no-verify-jwt
import Stripe from "npm:stripe@17"
import { createClient } from "npm:@supabase/supabase-js@2"

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!)
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

const money = (amount: number) => ({
  shopMoney: { amount: amount.toFixed(2), currencyCode: "EUR" },
})

async function createShopifyOrder(
  // deno-lint-ignore no-explicit-any
  payload: any,
  amountCents: number,
  intentId: string,
  test: boolean,
) {
  const { address, lines, shipping, discount } = payload
  const shippingAddress = {
    firstName: address.firstName,
    lastName: address.lastName,
    address1: address.address1,
    address2: address.address2,
    zip: address.zip,
    city: address.city,
    countryCode: address.countryCode,
    phone: address.phone,
  }
  // Point relais : le colis part à l'adresse du point, le client reste le destinataire
  const relay = shipping.relayPoint
  const deliveryAddress = relay
    ? {
        firstName: address.firstName,
        lastName: address.lastName,
        company: relay.name,
        address1: relay.address1,
        zip: relay.zip,
        city: relay.city,
        countryCode: relay.countryCode,
        phone: address.phone,
      }
    : shippingAddress
  const order: Record<string, unknown> = {
    currency: "EUR",
    email: address.email,
    phone: address.phone,
    lineItems: lines.map((l: { merchandiseId: string; quantity: number }) => ({
      variantId: l.merchandiseId,
      quantity: l.quantity,
    })),
    customer: {
      toUpsert: {
        email: address.email,
        firstName: address.firstName,
        lastName: address.lastName,
      },
    },
    // Retrait en boutique : rien à expédier, seule l'adresse de facturation est utile
    ...(shipping.pickup ? {} : { shippingAddress: deliveryAddress, billingAddress: shippingAddress }),
    shippingLines: [{ title: shipping.title, code: shipping.code, priceSet: money(shipping.price) }],
    financialStatus: "PAID",
    taxesIncluded: true,
    transactions: [
      {
        kind: "SALE",
        status: "SUCCESS",
        gateway: "Stripe",
        authorizationCode: intentId,
        test,
        amountSet: money(amountCents / 100),
      },
    ],
    tags: ["app-vanora"],
    note: [`Paiement Stripe ${intentId}`, relay && `Point Relais Mondial Relay n° ${relay.id} (${relay.name})`]
      .filter(Boolean)
      .join("\n"),
    test,
  }
  if (discount) {
    order.discountCode = {
      itemFixedDiscountCode: { code: discount.code, amountSet: money(discount.amount) },
    }
  }
  const res = await fetch(
    `https://${Deno.env.get("SHOPIFY_STORE_DOMAIN")}/admin/api/2026-10/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": Deno.env.get("SHOPIFY_ADMIN_TOKEN")!,
      },
      body: JSON.stringify({
        query: `mutation CreateOrder($order: OrderCreateOrderInput!, $options: OrderCreateOptionsInput) {
          orderCreate(order: $order, options: $options) {
            order { id name }
            userErrors { field message }
          }
        }`,
        variables: {
          order,
          options: {
            // Le client a déjà payé : la commande doit exister, même si le stock vient de tomber à zéro
            inventoryBehaviour: "DECREMENT_IGNORING_POLICY",
            // Stripe envoie déjà le reçu au client
            sendReceipt: false,
            sendFulfillmentReceipt: false,
          },
        },
      }),
    },
  )
  const body = await res.json()
  const result = body.data?.orderCreate
  if (!res.ok || body.errors?.length || result?.userErrors?.length || !result?.order) {
    throw new Error(JSON.stringify(body.errors ?? result?.userErrors ?? res.status))
  }
  return result.order as { id: string; name: string }
}

Deno.serve(async (req) => {
  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(
      await req.text(),
      req.headers.get("stripe-signature") ?? "",
      Deno.env.get("STRIPE_WEBHOOK_SECRET")!,
    )
  } catch {
    return new Response("Signature invalide", { status: 400 })
  }
  if (event.type !== "payment_intent.succeeded") return new Response("ignoré")

  const intent = event.data.object as Stripe.PaymentIntent
  const checkoutId = intent.metadata.checkout_id
  if (!checkoutId) return new Response("sans commande")

  // Stripe peut renvoyer le même événement : une seule exécution prend la main
  const now = new Date()
  const claim = { status: "creation", stripe_intent: intent.id, error: null, claimed_at: now.toISOString() }
  let { data: claimed, error: claimError } = await db
    .from("checkouts")
    .update(claim)
    .eq("id", checkoutId)
    .in("status", ["en_attente", "erreur"])
    .select("*")
    .maybeSingle()
  if (claimError) return new Response("base indisponible", { status: 500 })
  if (!claimed) {
    // Prise en charge restée sans suite depuis 2 minutes : le serveur a planté, on reprend
    const retry = await db
      .from("checkouts")
      .update(claim)
      .eq("id", checkoutId)
      .eq("status", "creation")
      .lt("claimed_at", new Date(now.getTime() - 2 * 60 * 1000).toISOString())
      .select("*")
      .maybeSingle()
    if (retry.error) return new Response("base indisponible", { status: 500 })
    claimed = retry.data
  }
  if (!claimed) {
    const { data: current } = await db.from("checkouts").select("status").eq("id", checkoutId).maybeSingle()
    // Traitement en cours ailleurs : Stripe doit rappeler plus tard. Déjà commandée : terminé.
    return current?.status === "creation"
      ? new Response("en cours", { status: 503 })
      : new Response("déjà traité")
  }

  // Une écriture perdue ferait disparaître une commande payée : l'échec doit faire rappeler Stripe
  const save = async (fields: Record<string, unknown>) => {
    const { error } = await db.from("checkouts").update(fields).eq("id", checkoutId)
    if (error) throw new Error(error.message)
  }

  try {
    if (intent.amount_received !== claimed.amount_cents) {
      throw new Error(`Montant reçu ${intent.amount_received}, attendu ${claimed.amount_cents}`)
    }
    // La commande est visible par Vanora et le client dès maintenant, même si Shopify échoue ensuite
    await save({
      order_code: claimed.order_code ?? `VN-${checkoutId.replaceAll("-", "").slice(0, 8).toUpperCase()}`,
      order_status: claimed.order_status ?? "confirmee",
    })
    const order = Deno.env.get("SHOPIFY_ADMIN_TOKEN")
      ? await createShopifyOrder(claimed.payload, claimed.amount_cents, intent.id, !intent.livemode)
      : null
    await save({ status: "commandee", shopify_order: order?.name ?? null })
    return new Response("ok")
  } catch (error) {
    // Commande enregistrée mais absente de Shopify : signalée dans l'admin, et Stripe réessaiera
    console.error(error)
    await db
      .from("checkouts")
      .update({ status: "erreur", error: String(error).slice(0, 1000) })
      .eq("id", checkoutId)
    return new Response("commande non créée", { status: 500 })
  }
})
