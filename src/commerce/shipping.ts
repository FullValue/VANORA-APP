// Frais de livraison selon l'avantage choisi au panier. Les tarifs viennent toujours de Shopify : on lui fait
// chiffrer le panier réel, puis des paniers d'essai au montant obtenu après chaque avantage (le port peut
// redevenir payant quand une remise fait passer sous le seuil de livraison offerte).
import { productByHandle } from "./liveCatalogue"
import { storefront } from "./shopify"

export type ShippingLine = { variantId: string; quantity: number }
// Une offre possible : son montant de produits après avantage et ses codes s'ils existent déjà
export type ShippingCase = { key: string; netCents: number; codes: string[] }

type QuotedCart = {
  cost: { subtotalAmount: { amount: string } }
  discountCodes: { code: string; applicable: boolean }[]
  deliveryGroups: { nodes: { deliveryOptions: { estimatedCost: { amount: string } }[] }[] }
} | null

type Trial = { lines: ShippingLine[]; codes: string[] }

const cents = (amount: string) => Math.round(Number(amount) * 100)

// Livraison la moins chère proposée pour ce panier
function cheapest(cart: QuotedCart): number | null {
  if (!cart || cart.deliveryGroups.nodes.length === 0) return null
  let total = 0
  for (const group of cart.deliveryGroups.nodes) {
    if (group.deliveryOptions.length === 0) return null
    total += Math.min(...group.deliveryOptions.map((o) => cents(o.estimatedCost.amount)))
  }
  return total
}

// Une ou deux références en vente dont le total encadre le montant voulu, au plus près
export function around(target: number, prices: { id: string; cents: number }[]) {
  let below: { sum: number; ids: string[] } | null = null
  let above: { sum: number; ids: string[] } | null = null
  const keep = (sum: number, ids: string[]) => {
    if (sum <= target && (!below || sum > below.sum)) below = { sum, ids }
    if (sum >= target && (!above || sum < above.sum)) above = { sum, ids }
  }
  prices.forEach((a, i) => {
    keep(a.cents, [a.id])
    for (let j = i + 1; j < prices.length; j++) keep(a.cents + prices[j].cents, [a.id, prices[j].id])
  })
  return { below: below as { sum: number; ids: string[] } | null, above: above as { sum: number; ids: string[] } | null }
}

async function priceCarts(trials: Trial[], country: string): Promise<QuotedCart[]> {
  const variables = Object.fromEntries(
    trials.map((t, i) => [
      `i${i}`,
      {
        lines: t.lines.map((l) => ({ merchandiseId: l.variantId, quantity: l.quantity })),
        ...(t.codes.length > 0 ? { discountCodes: t.codes } : {}),
        buyerIdentity: { countryCode: country },
        // Le pays suffit : aucune adresse du client n'est envoyée pour cette estimation
        delivery: { addresses: [{ selected: true, oneTimeUse: true, address: { deliveryAddress: { countryCode: country } } }] },
      },
    ]),
  )
  const data = await storefront<Record<string, { cart: QuotedCart }>>(
    `mutation Shipping(${trials.map((_, i) => `$i${i}: CartInput!`).join(", ")}) @inContext(country: FR, language: FR) {
      ${trials
        .map(
          (_, i) => `c${i}: cartCreate(input: $i${i}) {
        cart {
          cost { subtotalAmount { amount } }
          discountCodes { code applicable }
          deliveryGroups(first: 5) { nodes { deliveryOptions { estimatedCost { amount } } } }
        }
      }`,
        )
        .join("\n")}
    }`,
    variables,
  )
  return trials.map((_, i) => data[`c${i}`]?.cart ?? null)
}

// Port le moins cher pour chaque offre, en centimes ; null si Shopify ne permet pas de le connaître
export async function shippingByCase(
  lines: ShippingLine[],
  grossCents: number,
  cases: ShippingCase[],
  country: string,
): Promise<Record<string, number> | null> {
  const prices = [...productByHandle.values()].flatMap((p) =>
    p.variants.flatMap((v) => {
      const id = (v as { id?: string }).id
      return id && v.available && v.price > 0 ? [{ id, cents: Math.round(v.price * 100) }] : []
    }),
  )
  const trials: Trial[] = [{ lines, codes: [] }]
  const add = (t: Trial) => trials.push(t) - 1
  const probes = new Map<number, number[]>()
  const probe = (net: number) => {
    if (probes.has(net)) return
    const { below, above } = around(net, prices)
    const wanted = below && above && below.sum === above.sum ? [below] : [below, above]
    probes.set(net, wanted.flatMap((w) => (w ? [add({ lines: w.ids.map((variantId) => ({ variantId, quantity: 1 })), codes: [] })] : [])))
  }
  const exact = new Map<string, number>()
  probe(grossCents)
  for (const c of cases) {
    if (c.netCents === grossCents) continue
    probe(c.netCents)
    if (c.codes.length > 0) exact.set(c.key, add({ lines, codes: c.codes }))
  }
  const carts = await priceCarts(trials, country)
  const base = cheapest(carts[0])
  if (base === null) return null
  // Montants encadrants : si le tarif change entre les deux, on retient le plus cher pour ne rien promettre à tort
  const estimate = (net: number) => {
    const found = (probes.get(net) ?? []).map((i) => cheapest(carts[i]))
    return found.length === 0 || found.some((f) => f === null) ? null : Math.max(...(found as number[]))
  }
  // Le port de ce panier ne dépend pas que du montant (poids, profil particulier) : pas d'estimation possible
  const reliable = estimate(grossCents) === base
  const result: Record<string, number> = {}
  for (const c of cases) {
    if (c.netCents === grossCents) {
      result[c.key] = base
      continue
    }
    const real = exact.has(c.key) ? carts[exact.get(c.key)!] : null
    const accepted = real && real.discountCodes.length > 0 && real.discountCodes.every((d) => d.applicable)
    const cost = accepted ? cheapest(real) : reliable ? estimate(c.netCents) : null
    if (cost === null) return null
    result[c.key] = cost
  }
  return result
}
