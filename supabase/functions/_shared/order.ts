// Enregistre une commande payée. Partagé entre le webhook Stripe et le paiement
// entièrement réglé par carte cadeau, qui ne passe pas par Stripe.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2"

const money = (amount: number) => ({
  shopMoney: { amount: amount.toFixed(2), currencyCode: "EUR" },
})

async function createShopifyOrder(
  // deno-lint-ignore no-explicit-any
  payload: any,
  amountCents: number,
  giftCardCents: number,
  intentId: string | null,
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
  const transaction = (gateway: string, cents: number, authorizationCode?: string) => ({
    kind: "SALE",
    status: "SUCCESS",
    gateway,
    ...(authorizationCode ? { authorizationCode } : {}),
    test,
    amountSet: money(cents / 100),
  })
  const stripeCents = amountCents - giftCardCents
  const order: Record<string, unknown> = {
    currency: "EUR",
    email: address.email,
    phone: address.phone,
    // Le coffret découverte n'existe pas dans Shopify : il devient une ligne libre, à son prix
    lineItems: lines.map((l: { merchandiseId: string | null; quantity: number; title: string; unitPrice?: number }) =>
      l.merchandiseId
        ? // Prix normal fixé par l'app (sans la réduction Shopify), pour que la commande corresponde au paiement
          { variantId: l.merchandiseId, quantity: l.quantity, ...(l.unitPrice ? { priceSet: money(l.unitPrice) } : {}) }
        : { title: l.title, quantity: l.quantity, priceSet: money(l.unitPrice ?? 0), requiresShipping: true },
    ),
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
      ...(stripeCents > 0 ? [transaction("Stripe", stripeCents, intentId ?? undefined)] : []),
      ...(giftCardCents > 0 ? [transaction("Carte cadeau VANORA", giftCardCents)] : []),
    ],
    tags: ["app-vanora"],
    note: [
      intentId && `Paiement Stripe ${intentId}`,
      giftCardCents > 0 && `Carte cadeau VANORA : ${(giftCardCents / 100).toFixed(2)} EUR`,
      relay && `Point Relais Mondial Relay n° ${relay.id} (${relay.name})`,
    ]
      .filter(Boolean)
      .join("\n"),
    test,
  }
  // Shopify n'accepte qu'une réduction par commande : code promo et promotion Vanora y sont réunis
  const reduction = (discount?.amount ?? 0) + (payload.promoDiscount ?? 0)
  if (reduction > 0) {
    order.discountCode = {
      itemFixedDiscountCode: { code: discount?.code ?? "PROMO-VANORA", amountSet: money(reduction) },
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

// Même calcul que le numéro inscrit sur le reçu Stripe
export const orderCode = (checkoutId: string) =>
  `VN-${checkoutId.replaceAll("-", "").slice(0, 8).toUpperCase()}`

export async function finishOrder(
  db: SupabaseClient,
  // deno-lint-ignore no-explicit-any
  claimed: any,
  intentId: string | null,
  test: boolean,
) {
  // Une écriture perdue ferait disparaître une commande payée : l'échec doit remonter
  const save = async (fields: Record<string, unknown>) => {
    const { error } = await db.from("checkouts").update(fields).eq("id", claimed.id)
    if (error) throw new Error(error.message)
  }
  // La commande est visible par Vanora et le client dès maintenant, même si Shopify échoue ensuite
  await save({
    order_code: claimed.order_code ?? orderCode(claimed.id),
    order_status: claimed.order_status ?? "confirmee",
  })
  const order = Deno.env.get("SHOPIFY_ADMIN_TOKEN")
    ? await createShopifyOrder(
        claimed.payload,
        claimed.amount_cents,
        claimed.gift_card_cents ?? 0,
        intentId,
        test,
      )
    : null
  await save({ status: "commandee", shopify_order: order?.name ?? null })
}
