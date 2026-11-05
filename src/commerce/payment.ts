import { Capacitor } from "@capacitor/core"
import { Browser } from "@capacitor/browser"
import { PaymentSheetEventsEnum, Stripe } from "@capacitor-community/stripe"
import { invokeFunction } from "../backend"
import type { CartEntry } from "./cart"

// Paiement dans l'app : la fiche de paiement Stripe s'ouvre par-dessus l'écran.
// Les montants sont calculés par le serveur, à partir des prix et livraisons Shopify.
const publishableKey: string | undefined = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY
const appleMerchantId: string | undefined = import.meta.env.VITE_APPLE_MERCHANT_ID

export const inAppPayment = Capacitor.isNativePlatform() && Boolean(publishableKey)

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
  options: DeliveryOption[]
}

const toLines = (entries: CartEntry[]) =>
  entries.map(({ handle, variant, quantity }) => ({ handle, variant, quantity }))

export type FulfillmentMode = "delivery" | "pickup"

export function getQuote(
  entries: CartEntry[],
  address: ShippingAddress,
  discountCode: string,
  mode: FulfillmentMode,
) {
  return invokeFunction<Quote>("checkout", {
    action: "quote",
    mode,
    lines: toLines(entries),
    address,
    discountCode,
  })
}

export async function findRelayPoints(zip: string, countryCode: string) {
  const { points } = await invokeFunction<{ points: RelayPoint[] }>("relay-points", { zip, countryCode })
  return points
}

let initialized = false

// Renvoie la référence du paiement si le client a payé, rien s'il a fermé la fiche
export async function payInApp(
  entries: CartEntry[],
  address: ShippingAddress,
  discountCode: string,
  deliveryHandle: string,
  relayPoint: RelayPoint | null,
  mode: FulfillmentMode,
): Promise<string | null> {
  const { clientSecret, checkoutId } = await invokeFunction<{
    clientSecret: string
    checkoutId: string
  }>("checkout", {
    action: "pay",
    mode,
    lines: toLines(entries),
    address,
    discountCode,
    deliveryHandle,
    relayPoint,
  })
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
  return paymentResult === PaymentSheetEventsEnum.Completed ? checkoutId : null
}

// Sans Stripe configuré, le paiement passe par la page sécurisée de la boutique
export async function openExternalCheckout(url: string) {
  if (Capacitor.isNativePlatform()) await Browser.open({ url })
  else window.location.assign(url)
}
