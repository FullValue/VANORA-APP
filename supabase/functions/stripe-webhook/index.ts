// Appelée par Stripe après un paiement réussi : crée la commande dans Shopify.
// C'est Shopify qui envoie ensuite la confirmation et gère l'expédition et le suivi.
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
    shippingAddress: deliveryAddress,
    billingAddress: shippingAddress,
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
            sendReceipt: true,
            sendFulfillmentReceipt: true,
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
  const { data: claimed, error: claimError } = await db
    .from("checkouts")
    .update({ status: "creation", stripe_intent: intent.id, error: null })
    .eq("id", checkoutId)
    .in("status", ["en_attente", "erreur"])
    .select("*")
    .maybeSingle()
  if (claimError) return new Response("base indisponible", { status: 500 })
  if (!claimed) return new Response("déjà traité")

  try {
    if (intent.amount_received !== claimed.amount_cents) {
      throw new Error(`Montant reçu ${intent.amount_received}, attendu ${claimed.amount_cents}`)
    }
    const order = await createShopifyOrder(
      claimed.payload,
      claimed.amount_cents,
      intent.id,
      !intent.livemode,
    )
    await db
      .from("checkouts")
      .update({ status: "commandee", shopify_order: order.name })
      .eq("id", checkoutId)
    return new Response("ok")
  } catch (error) {
    // Paiement encaissé sans commande : visible dans l'admin, et Stripe réessaiera
    console.error(error)
    await db
      .from("checkouts")
      .update({ status: "erreur", error: String(error).slice(0, 1000) })
      .eq("id", checkoutId)
    return new Response("commande non créée", { status: 500 })
  }
})
