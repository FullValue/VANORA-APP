// Enregistre une commande payée. Partagé entre le webhook Stripe et le paiement
// entièrement réglé par carte cadeau, qui ne passe pas par Stripe.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { type Email, esc, euros, layout, sendQuietly } from "./email.ts"

const money = (amount: number) => ({
  shopMoney: { amount: amount.toFixed(2), currencyCode: "EUR" },
})

// Jeton de l'API Admin de Shopify. Deux façons de le fournir dans les secrets Supabase :
// - SHOPIFY_ADMIN_TOKEN : un jeton fixe (ancienne application personnalisée) ;
// - SHOPIFY_CLIENT_ID et SHOPIFY_CLIENT_SECRET : l'identifiant et le secret d'une application du Dev Dashboard,
//   installée sur la boutique. Shopify délivre alors un jeton valable 24 heures, redemandé avant son expiration.
let issued: { token: string; until: number } | null = null
export async function shopifyAdminToken(): Promise<string | null> {
  const fixed = Deno.env.get("SHOPIFY_ADMIN_TOKEN")
  if (fixed) return fixed
  const id = Deno.env.get("SHOPIFY_CLIENT_ID")
  const secret = Deno.env.get("SHOPIFY_CLIENT_SECRET")
  const domain = Deno.env.get("SHOPIFY_STORE_DOMAIN")
  if (!id || !secret || !domain) return null
  if (issued && issued.until > Date.now() + 60_000) return issued.token
  const res = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }),
  })
  if (!res.ok) throw new Error(`Shopify a refusé de délivrer un jeton (${res.status})`)
  const body = await res.json()
  issued = { token: String(body.access_token), until: Date.now() + Number(body.expires_in ?? 3600) * 1000 }
  return issued.token
}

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
        ? // Prix de vente lu chez Shopify au moment du paiement, pour que la commande corresponde au montant payé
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
        "X-Shopify-Access-Token": (await shopifyAdminToken())!,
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

// Alerte envoyée à l'équipe pour chaque commande payée : tout ce qu'il faut pour la préparer,
// et les quantités à retirer du stock Shopify, que l'app ne peut pas modifier elle-même
// deno-lint-ignore no-explicit-any
export function newOrderEmail(claimed: any, code: string, to: string): Email {
  const { address, lines, shipping, discount, giftCard, promoDiscount } = claimed.payload
  const relay = shipping.relayPoint
  const domain = Deno.env.get("SHOPIFY_STORE_DOMAIN")
  const row = (left: string, right = "") =>
    `<tr><td style="padding:6px 0;border-bottom:1px solid #eee7dd">${left}</td><td style="padding:6px 0;border-bottom:1px solid #eee7dd;text-align:right;white-space:nowrap">${right}</td></tr>`
  const items = lines
    .map((l: { quantity: number; title: string; unitPrice?: number }) =>
      row(`${l.quantity} × ${esc(l.title)}`, l.unitPrice ? euros(Math.round(l.unitPrice * l.quantity * 100)) : ""),
    )
    .join("")
  const reduction = (discount?.amount ?? 0) + (promoDiscount ?? 0)
  const destination = shipping.pickup
    ? "<b>Retrait en boutique</b>"
    : relay
      ? `<b>Point Relais n° ${esc(relay.id)}</b><br>${esc(relay.name)}<br>${esc(relay.address1)}<br>${esc(relay.zip)} ${esc(relay.city)} (${esc(relay.countryCode)})`
      : `${esc(address.address1)}${address.address2 ? `<br>${esc(address.address2)}` : ""}<br>${esc(address.zip)} ${esc(address.city)} (${esc(address.countryCode)})`
  const stock = lines
    .filter((l: { merchandiseId: string | null }) => l.merchandiseId)
    .map((l: { quantity: number; title: string }) => {
      const label = `−${l.quantity} · ${esc(l.title)}`
      return domain
        ? `<li><a href="https://${domain}/admin/products?query=${encodeURIComponent(l.title)}" style="color:#29261f">${label}</a></li>`
        : `<li>${label}</li>`
    })
    .join("")
  return {
    to,
    replyTo: address.email,
    subject: `Nouvelle commande ${code} · ${euros(claimed.amount_cents)}`,
    html: layout(
      `Nouvelle commande ${code}`,
      `<p><b>${esc(address.firstName)} ${esc(address.lastName)}</b><br>${esc(address.email)}${address.phone ? ` · ${esc(address.phone)}` : ""}</p>
<table style="width:100%;border-collapse:collapse;font-size:15px">${items}
${row(esc(shipping.title), euros(Math.round(shipping.price * 100)))}
${reduction > 0 ? row(`Réduction${discount?.code ? ` (${esc(discount.code)})` : ""}`, `−${euros(Math.round(reduction * 100))}`) : ""}
${row("<b>Total payé</b>", `<b>${euros(claimed.amount_cents)}</b>`)}</table>
${giftCard?.cents ? `<p style="color:#716e68;font-size:13px">Dont carte cadeau : ${euros(giftCard.cents)}</p>` : ""}
<p style="margin-top:18px">${destination}</p>
${stock ? `<p style="margin:20px 0 6px"><b>À retirer du stock Shopify</b></p><ul style="margin:0;padding-left:18px">${stock}</ul>` : ""}
<p style="margin-top:20px;color:#716e68;font-size:13px">Passez la commande en « En préparation » puis « Expédiée » dans l’admin VANORA : le client est prévenu à chaque étape. Répondre à cet e-mail écrit directement au client.</p>`,
    ),
  }
}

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
  const code = claimed.order_code ?? orderCode(claimed.id)
  await save({
    order_code: code,
    order_status: claimed.order_status ?? "confirmee",
  })
  // Une seule alerte par commande : une reprise après erreur a déjà son numéro
  if (!claimed.order_code) {
    const { data: shop } = await db.from("settings").select("email").eq("id", 1).maybeSingle()
    if (shop?.email) await sendQuietly(newOrderEmail(claimed, code, shop.email))
  }
  const order = (await shopifyAdminToken())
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
