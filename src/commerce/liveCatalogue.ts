import { useSyncExternalStore } from "react"
import catalogue from "../data/catalogue.json"
import {
  liveProductsQuery,
  mergeLiveProducts,
  type LiveProduct,
} from "./mergeCatalogue"
import { shopifyConfigured, storefront } from "./shopify"

type CatalogueData = typeof catalogue
export type CatalogueProduct = CatalogueData["products"][number]

// L'app s'affiche aussitôt avec le catalogue embarqué, puis Shopify prend le relais.
// Sans réseau, le paiement revérifie de toute façon le stock et le prix côté boutique.
export const productByHandle = new Map(catalogue.products.map((p) => [p.handle, p]))

const REFRESH_AFTER = 5 * 60 * 1000
let version = 0
let lastLoad = 0
let loading = false
const listeners = new Set<() => void>()

async function fetchAll() {
  const products: LiveProduct[] = []
  let after: string | null = null
  for (;;) {
    const data: {
      products: {
        pageInfo: { hasNextPage: boolean; endCursor: string }
        nodes: LiveProduct[]
      }
    } = await storefront(liveProductsQuery, { after })
    products.push(...data.products.nodes)
    if (!data.products.pageInfo.hasNextPage) return products
    after = data.products.pageInfo.endCursor
  }
}

function apply(live: LiveProduct[]) {
  mergeLiveProducts(catalogue as never, live)
  const present = new Set(catalogue.products.map((p) => p.handle))
  // Un produit retiré reste connu pour ne pas casser une fiche ouverte ou un panier, mais n'est plus vendable
  for (const [handle, product] of productByHandle) {
    if (!present.has(handle)) {
      product.available = false
      product.variants.forEach((v) => (v.available = false))
    }
  }
  for (const product of catalogue.products) productByHandle.set(product.handle, product)
  // Une collection supprimée de Shopify ne doit plus apparaître comme une rubrique vide
  catalogue.collections = catalogue.collections.filter((c) => c.products.length > 0)
  for (const maison of catalogue.maisons) {
    const collection = catalogue.collections.find((c) => c.handle === maison.handle)
    if (collection) maison.count = collection.products.length
  }
  version += 1
  listeners.forEach((listener) => listener())
}

async function load() {
  if (!shopifyConfigured || loading) return
  loading = true
  try {
    apply(await fetchAll())
    lastLoad = Date.now()
  } catch (error) {
    console.warn("Catalogue Shopify indisponible, catalogue embarqué conservé.", error)
  } finally {
    loading = false
  }
}

export function startLiveCatalogue() {
  void load()
  // Au retour sur l'app, les changements faits dans Shopify s'affichent sans republier
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastLoad > REFRESH_AFTER) void load()
  })
}

export function useCatalogueVersion() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => version,
  )
}
