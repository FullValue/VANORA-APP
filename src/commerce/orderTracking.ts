import type { TrackedOrder } from "../backend"

// Traduit les données de commande Shopify en étapes de suivi et en notifications.
// Aucune donnée n'est inventée : sans événement du transporteur, on en reste au dernier état connu.
export type ShipmentStatus =
  | "ATTEMPTED_DELIVERY"
  | "CARRIER_PICKED_UP"
  | "CONFIRMED"
  | "DELAYED"
  | "DELIVERED"
  | "FAILURE"
  | "IN_TRANSIT"
  | "LABEL_PRINTED"
  | "LABEL_PURCHASED"
  | "OUT_FOR_DELIVERY"
  | "PICKED_UP"
  | "READY_FOR_PICKUP"

export type Fulfillment = {
  id: string
  status: string | null
  createdAt: string
  estimatedDeliveryAt: string | null
  latestShipmentStatus: ShipmentStatus | null
  trackingInformation: { company: string | null; number: string | null; url: string | null }[]
  events: { nodes: { id: string; status: ShipmentStatus; happenedAt: string }[] }
}

export type CustomerOrder = {
  id: string
  name: string
  processedAt: string
  cancelledAt: string | null
  financialStatus: string | null
  fulfillmentStatus: string
  statusPageUrl: string
  totalPrice: { amount: string; currencyCode: string }
  lineItems: {
    nodes: {
      name: string
      quantity: number
      variantTitle: string | null
      image: { url: string } | null
    }[]
  }
  shippingAddress: { city: string | null; zip: string | null } | null
  fulfillments: { nodes: Fulfillment[] }
  // Statuts saisis par Vanora dans l'admin
  manualEvents?: { status: TrackedOrder["order_status"]; at: string }[]
  contactEmail?: string
  pickup?: boolean
  refundRequestedAt?: string | null
  giftCardCents?: number
}

// Commande suivie par Vanora : même présentation qu'une commande Shopify
export function fromTrackedOrder(row: TrackedOrder): CustomerOrder {
  const atOf = (status: TrackedOrder["order_status"]) =>
    row.status_history.filter((e) => e.status === status).pop()?.at ?? row.created_at
  const shipped = row.order_status === "expediee" || row.order_status === "livree"
  const relay = row.payload.shipping.relayPoint
  return {
    id: row.id,
    name: row.order_code,
    processedAt: row.created_at,
    cancelledAt: row.order_status === "annulee" ? atOf("annulee") : null,
    financialStatus: "PAID",
    fulfillmentStatus: shipped ? "FULFILLED" : row.order_status === "preparation" ? "IN_PROGRESS" : "UNFULFILLED",
    statusPageUrl: "",
    totalPrice: { amount: String(row.amount_cents / 100), currencyCode: "EUR" },
    shippingAddress: row.payload.shipping.pickup
      ? null
      : relay
      ? { city: `${relay.name}, ${relay.city}`, zip: null }
      : { city: row.payload.address.city ?? null, zip: row.payload.address.zip ?? null },
    lineItems: {
      nodes: row.payload.lines.map((l) => ({
        name: l.title,
        quantity: l.quantity,
        variantTitle: null,
        image: null,
      })),
    },
    fulfillments: {
      nodes: shipped
        ? [
            {
              id: `${row.id}/expedition`,
              status: "SUCCESS",
              createdAt: atOf("expediee"),
              estimatedDeliveryAt: null,
              latestShipmentStatus: row.order_status === "livree" ? "DELIVERED" : null,
              // Numéro saisi par Vanora dans l'admin : suivi sur le site de La Poste
              trackingInformation: row.tracking_number
                ? [
                    {
                      company: row.payload.shipping.title.split(" – ")[0] || "Colissimo",
                      number: row.tracking_number,
                      url: `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(row.tracking_number)}`,
                    },
                  ]
                : [],
              events: { nodes: [] },
            },
          ]
        : [],
    },
    manualEvents: row.status_history,
    contactEmail: row.email,
    pickup: Boolean(row.payload.shipping.pickup),
    refundRequestedAt: row.refund_requested_at,
    giftCardCents: row.payload.giftCard?.cents ?? 0,
  }
}

const pickupCopy: Partial<Record<TrackedOrder["order_status"], [string, string]>> = {
  expediee: ["Commande prête à retirer", "vous attend en boutique."],
  livree: ["Commande retirée", "a été retirée en boutique."],
}

const manualCopy: Record<TrackedOrder["order_status"], [string, string]> = {
  confirmee: ["Commande confirmée", "est bien enregistrée."],
  preparation: ["Commande en préparation", "est en cours de préparation."],
  expediee: ["Commande expédiée", "a été expédiée."],
  livree: ["Commande livrée", "a été livrée."],
  annulee: ["Commande annulée", "a été annulée."],
}

export const pickupSteps = ["Confirmée", "Préparation", "Prête", "Retirée"]

export const orderSteps = ["Confirmée", "Préparation", "Expédiée", "Livrée"]

const shipmentCopy: Record<ShipmentStatus, { title: string; detail: string; step: number }> = {
  LABEL_PURCHASED: { title: "Colis en préparation", detail: "L’étiquette de transport est créée.", step: 1 },
  LABEL_PRINTED: { title: "Colis en préparation", detail: "L’étiquette de transport est imprimée.", step: 1 },
  CONFIRMED: { title: "Expédition confirmée", detail: "Le transporteur a enregistré votre colis.", step: 1 },
  CARRIER_PICKED_UP: { title: "Colis remis au transporteur", detail: "Votre colis a quitté notre atelier.", step: 2 },
  IN_TRANSIT: { title: "Colis en transit", detail: "Votre colis est en route.", step: 2 },
  OUT_FOR_DELIVERY: { title: "En cours de livraison", detail: "Votre colis arrive aujourd’hui.", step: 2 },
  READY_FOR_PICKUP: { title: "Disponible au retrait", detail: "Votre colis vous attend à votre point de retrait.", step: 2 },
  ATTEMPTED_DELIVERY: { title: "Tentative de livraison", detail: "Le transporteur n’a pas pu livrer votre colis.", step: 2 },
  DELAYED: { title: "Livraison retardée", detail: "Le transporteur signale un retard.", step: 2 },
  FAILURE: { title: "Problème de livraison", detail: "Le transporteur signale un incident sur votre colis.", step: 2 },
  DELIVERED: { title: "Colis livré", detail: "Votre colis a été livré.", step: 3 },
  PICKED_UP: { title: "Colis retiré", detail: "Vous avez retiré votre colis.", step: 3 },
}

const fulfillmentStep = (f: Fulfillment) =>
  f.latestShipmentStatus ? shipmentCopy[f.latestShipmentStatus].step : 2

export type OrderProgress = {
  cancelled: boolean
  // Index de l'étape atteinte dans orderSteps
  step: number
  label: string
  detail: string | null
  active: boolean
}

export function orderProgress(order: CustomerOrder): OrderProgress {
  // Retrait en boutique : mêmes étapes, sans vocabulaire d'expédition
  if (order.pickup && !order.cancelledAt && order.fulfillments.nodes.length > 0) {
    const done = order.fulfillments.nodes[0].latestShipmentStatus === "DELIVERED"
    return {
      cancelled: false,
      step: done ? 3 : 2,
      label: done ? "Retirée en boutique" : "Prête à retirer",
      detail: done ? null : "Votre commande vous attend en boutique.",
      active: !done,
    }
  }
  if (order.cancelledAt) {
    return { cancelled: true, step: 0, label: "Annulée", detail: null, active: false }
  }
  const shipments = order.fulfillments.nodes
  const partial = order.fulfillmentStatus === "PARTIALLY_FULFILLED"
  if (shipments.length > 0) {
    // Plusieurs colis : la commande avance au rythme du moins avancé
    const slowest = shipments.reduce((a, b) => (fulfillmentStep(b) < fulfillmentStep(a) ? b : a))
    const step = Math.min(fulfillmentStep(slowest), partial ? 2 : 3)
    const copy = slowest.latestShipmentStatus && shipmentCopy[slowest.latestShipmentStatus]
    const label = partial ? "Expédiée en partie" : copy ? copy.title : "Expédiée"
    return { cancelled: false, step, label, detail: copy?.detail ?? null, active: step < 3 }
  }
  if (order.fulfillmentStatus === "ON_HOLD") {
    return { cancelled: false, step: 1, label: "En attente", detail: "Votre commande est momentanément en attente.", active: true }
  }
  if (order.fulfillmentStatus === "IN_PROGRESS" || order.fulfillmentStatus === "PENDING_FULFILLMENT") {
    return { cancelled: false, step: 1, label: "En préparation", detail: null, active: true }
  }
  return { cancelled: false, step: 0, label: "Confirmée", detail: "Votre commande sera bientôt préparée.", active: true }
}

export type OrderNotification = {
  id: string
  orderId: string
  title: string
  body: string
  at: string
}

// Chaque notification correspond à un vrai événement de la commande
export function buildNotifications(orders: CustomerOrder[]): OrderNotification[] {
  const items: OrderNotification[] = []
  for (const order of orders) {
    if (order.manualEvents) {
      for (const event of order.manualEvents) {
        const [title, end] =
          (order.pickup && pickupCopy[event.status]) || manualCopy[event.status]
        items.push({
          id: `${order.id}/${event.status}/${event.at}`,
          orderId: order.id,
          title,
          body: `Votre commande ${order.name} ${end}`,
          at: event.at,
        })
      }
      continue
    }
    items.push({
      id: `${order.id}/placed`,
      orderId: order.id,
      title: "Commande confirmée",
      body: `Votre commande ${order.name} est bien enregistrée.`,
      at: order.processedAt,
    })
    if (order.cancelledAt) {
      items.push({
        id: `${order.id}/cancelled`,
        orderId: order.id,
        title: "Commande annulée",
        body: `Votre commande ${order.name} a été annulée.`,
        at: order.cancelledAt,
      })
    }
    for (const shipment of order.fulfillments.nodes) {
      const carrier = shipment.trackingInformation[0]?.company
      items.push({
        id: `${shipment.id}/created`,
        orderId: order.id,
        title: "Commande expédiée",
        body: `${order.name} a été expédiée${carrier ? ` avec ${carrier}` : ""}.`,
        at: shipment.createdAt,
      })
      for (const event of shipment.events.nodes) {
        const copy = shipmentCopy[event.status]
        if (!copy) continue
        items.push({
          id: event.id,
          orderId: order.id,
          title: copy.title,
          body: `${order.name} : ${copy.detail}`,
          at: event.happenedAt,
        })
      }
    }
  }
  return items.sort((a, b) => b.at.localeCompare(a.at))
}

export function relativeDate(iso: string, now = Date.now()) {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return "À l’instant"
  if (minutes < 60) return `Il y a ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `Il y a ${hours} h`
  if (hours < 48) return "Hier"
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })
}
