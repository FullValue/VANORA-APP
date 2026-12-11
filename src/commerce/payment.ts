import { Capacitor } from "@capacitor/core"
import { Browser } from "@capacitor/browser"
import { PaymentSheetEventsEnum, Stripe } from "@capacitor-community/stripe"
import { invokeFunction } from "../backend"
import type { CartEntry } from "./cart"
import { demoMode } from "./demoMode"
import { demoOrder } from "./demo"
import { productByHandle } from "./liveCatalogue"

// Paiement dans l'app : la fiche de paiement Stripe s'ouvre par-dessus l'écran.
// Les montants sont calculés par le serveur, à partir des prix et livraisons Shopify.
const publishableKey: string | undefined = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY
const appleMerchantId: string | undefined = import.meta.env.VITE_APPLE_MERCHANT_ID

export const inAppPayment = demoMode || (Capacitor.isNativePlatform() && Boolean(publishableKey))

export type ShippingAddress = {
  email: string
  firstName: string
  lastName: string
  address1: string
  address2: string
  zip: string
  city: string
  countryCode: string
  phone: string
}

export type DeliveryOption = { handle: string; title: string; cost: number; relay?: boolean; pickup?: boolean }

export type RelayPoint = {
  id: string
  name: string
  address1: string
  zip: string
  city: string
  countryCode: string
  distance: number | null
}

export type Quote = {
  merchandiseBefore: number
  merchandise: number
  discount: number
  discountCode: string | null
  discountRefused: boolean
  promoDiscount: number
  options: DeliveryOption[]
  giftCardBalanceCents: number | null
  giftCardRefused: boolean
}

// Même règle que le serveur : Stripe refuse moins de 50 centimes, la carte laisse ce minimum
export const giftCardShare = (totalCents: number, balanceCents: number) => {
  const share = Math.min(totalCents, balanceCents)
  const rest = totalCents - share
  return rest > 0 && rest < 50 ? Math.max(totalCents - 50, 0) : share
}

const toLines = (entries: CartEntry[]) =>
  entries.map(({ handle, variant, quantity }) => ({ handle, variant, quantity }))

export type FulfillmentMode = "delivery" | "pickup"

// Démonstration : les vrais prix du catalogue, sans appel au serveur ni paiement
const demoLines = (entries: CartEntry[]) =>
  entries.flatMap((e) => {
    const product = productByHandle.get(e.handle)
    const variant = product?.variants.find((v) => v.label === e.variant)
    if (!product || !variant) return []
    return [{ title: `${product.brand} — ${product.name}`, quantity: e.quantity, price: variant.price }]
  })
const demoTotal = (entries: CartEntry[]) =>
  Math.round(demoLines(entries).reduce((sum, l) => sum + l.price * l.quantity, 0) * 100) / 100

function demoQuote(entries: CartEntry[], code: string, mode: FulfillmentMode, giftCode: string): Quote {
  const total = demoTotal(entries)
  return {
    merchandiseBefore: total,
    merchandise: total,
    discount: 0,
    discountCode: null,
    discountRefused: Boolean(code),
    promoDiscount: 0,
    options: [
      mode === "pickup"
        ? { handle: "pickup", title: "Retrait en boutique", cost: 0, pickup: true }
        : { handle: "demo", title: "Livraison (démonstration)", cost: 0 },
    ],
    giftCardBalanceCents: null,
    giftCardRefused: Boolean(giftCode),
  }
}

export function getQuote(
  entries: CartEntry[],
  address: ShippingAddress,
  discountCode: string,
  mode: FulfillmentMode,
  giftCardCode: string,
): Promise<Quote> {
  if (demoMode) return Promise.resolve(demoQuote(entries, discountCode, mode, giftCardCode))
  return invokeFunction<Quote>("checkout", {
    action: "quote",
    mode,
    lines: toLines(entries),
    address,
    discountCode,
    giftCardCode,
  })
}

export async function findRelayPoints(zip: string, countryCode: string) {
  const { points } = await invokeFunction<{ points: RelayPoint[] }>("relay-points", { zip, countryCode })
  return points
}

let initialized = false

async function presentSheet(clientSecret: string) {
  if (!initialized) {
    await Stripe.initialize({ publishableKey: publishableKey! })
    initialized = true
  }
  await Stripe.createPaymentSheet({
    paymentIntentClientSecret: clientSecret,
    merchantDisplayName: "VANORA Parfums",
    // Retour dans l'app après une validation bancaire externe
    returnURL: "shop.96571490650.app://stripe-redirect",
    countryCode: "FR",
    currencyCode: "EUR",
    enableApplePay: Boolean(appleMerchantId),
    applePayMerchantId: appleMerchantId,
  })
  const { paymentResult } = await Stripe.presentPaymentSheet()
  if (paymentResult === PaymentSheetEventsEnum.Failed) {
    throw new Error("Le paiement a échoué. Aucun montant n’a été débité.")
  }
  return paymentResult === PaymentSheetEventsEnum.Completed
}

// Billet ou acompte d'un rendez-vous du Cercle : renvoie la référence du paiement, rien si la fiche est fermée
export async function payVipTicket(eventId: string, quantity: number, email: string): Promise<string | null> {
  const { clientSecret, checkoutId } = await invokeFunction<{ clientSecret: string; checkoutId: string }>(
    "checkout",
    { action: "vip_ticket", eventId, quantity },
  )
  // Paiement non abouti : les places reviennent tout de suite aux autres membres
  const release = () => invokeFunction("checkout", { action: "cancel", checkoutId, email }).catch(() => null)
  try {
    if (await presentSheet(clientSecret)) return checkoutId
  } catch (error) {
    await release()
    throw error
  }
  await release()
  return null
}

// Achat d'une carte cadeau : renvoie la référence du paiement, rien si le client a fermé la fiche
export async function buyGiftCard(input: {
  amount: number
  address: Pick<ShippingAddress, "email" | "firstName" | "lastName">
  recipientName: string
  recipientEmail: string
  message: string
}): Promise<string | null> {
  const { clientSecret, checkoutId } = await invokeFunction<{ clientSecret: string; checkoutId: string }>(
    "checkout",
    { action: "gift_buy", ...input },
  )
  return (await presentSheet(clientSecret)) ? checkoutId : null
}

// Renvoie la référence du paiement si le client a payé, rien s'il a fermé la fiche
export async function payInApp(
  entries: CartEntry[],
  address: ShippingAddress,
  discountCode: string,
  deliveryHandle: string,
  relayPoint: RelayPoint | null,
  mode: FulfillmentMode,
  giftCardCode: string,
): Promise<string | null> {
  if (demoMode) {
    return demoOrder(
      demoLines(entries).map(({ title, quantity }) => ({ title, quantity })),
      Math.round(demoTotal(entries) * 100),
      { title: mode === "pickup" ? "Retrait en boutique" : "Livraison", price: 0, pickup: mode === "pickup" },
      address,
    )
  }
  const { clientSecret, checkoutId } = await invokeFunction<{
    clientSecret: string | null
    checkoutId: string
  }>("checkout", {
    action: "pay",
    mode,
    lines: toLines(entries),
    address,
    discountCode,
    deliveryHandle,
    relayPoint,
    giftCardCode,
  })
  // Tout est réglé par la carte cadeau : la commande est déjà enregistrée
  if (!clientSecret) return checkoutId
  // Paiement non abouti : le montant revient tout de suite sur la carte. Sinon, le serveur le rend sous 30 minutes.
  const giveBack = () =>
    giftCardCode
      ? invokeFunction("checkout", { action: "cancel", checkoutId, email: address.email }).catch(() => null)
      : Promise.resolve(null)
  try {
    if (await presentSheet(clientSecret)) return checkoutId
  } catch (error) {
    await giveBack()
    throw error
  }
  await giveBack()
  return null
}

// Paiement des parfums sur la page sécurisée de la boutique Shopify. Dans l'app mobile, elle s'ouvre
// par-dessus l'app ; à sa fermeture, onClose permet de vérifier si la commande est passée.
export async function openExternalCheckout(url: string, onClose?: () => void) {
  if (Capacitor.isNativePlatform()) {
    if (onClose) {
      const listener = await Browser.addListener("browserFinished", () => {
        void listener.remove()
        onClose()
      })
    }
    await Browser.open({ url, presentationStyle: "popover" })
  } else window.location.assign(url)
}
