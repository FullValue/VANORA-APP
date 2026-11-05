import { useSyncExternalStore } from "react"
import catalogue from "../data/catalogue.json"
import {
  liveProductsQuery,
  mergeLiveProducts,
  type LiveProduct,
} from "./mergeCatalogue"
import { shopifyConfigured, storefront } from "./shopify"
import type { MaisonOverride, ProductOverride } from "../backend"

type CatalogueData = typeof catalogue
export type CatalogueProduct = CatalogueData["products"][number]

// L'app s'affiche aussitôt avec le catalogue embarqué, puis Shopify prend le relais.
// Sans réseau, le paiement revérifie de toute façon le stock et le prix côté boutique.
export const productByHandle = new Map(catalogue.products.map((p) => [p.handle, p]))

// Corrections saisies dans l'admin : appliquées par-dessus l'export et Shopify
let productOverrides: ProductOverride[] = []
let maisonOverrides: MaisonOverride[] = []
const allMaisons = [...catalogue.maisons]
const hiddenProducts = new Map<string, CatalogueProduct>()
export const hiddenHandles = new Set<string>()

const noteList = (value: string | null) =>
  (value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)

function restoreHidden() {
  catalogue.products.push(...hiddenProducts.values())
  hiddenProducts.clear()
  hiddenHandles.clear()
}

function applyOverrides() {
  restoreHidden()
  for (const row of productOverrides) {
    const product = productByHandle.get(row.handle)
    if (!product) continue
    if (row.description?.trim()) product.description = row.description
    if (row.family?.trim()) product.family = row.family
    if (row.gender?.trim()) product.gender = row.gender
    if (row.perfumer?.trim()) product.perfumer = row.perfumer
    if (row.seasons?.trim()) product.seasons = noteList(row.seasons)
    if (row.notes_top?.trim()) product.notes.top = noteList(row.notes_top)
    if (row.notes_heart?.trim()) product.notes.heart = noteList(row.notes_heart)
    if (row.notes_base?.trim()) product.notes.base = noteList(row.notes_base)
    if (row.sillage != null) product.sillage = row.sillage
    if (row.longevity != null) product.longevity = row.longevity
    if (row.hidden) {
      hiddenProducts.set(row.handle, product)
      hiddenHandles.add(row.handle)
    }
  }
  catalogue.products = catalogue.products.filter((p) => !hiddenHandles.has(p.handle))
  for (const maison of allMaisons) {
    const row = maisonOverrides.find((m) => m.handle === maison.handle)
    if (row?.image) maison.image = row.image
    if (row?.logo) maison.logo = row.logo
  }
  catalogue.maisons = allMaisons.filter((m) => !maisonOverrides.some((o) => o.handle === m.handle && o.hidden))
}

export function setCatalogueOverrides(products: ProductOverride[], maisons: MaisonOverride[]) {
  productOverrides = products
  maisonOverrides = maisons
  applyOverrides()
  version += 1
  listeners.forEach((listener) => listener())
}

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
  restoreHidden()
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
  applyOverrides()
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
