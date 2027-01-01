import { useSyncExternalStore } from "react"
import catalogue from "../data/catalogue.json"
import {
  liveProductsQuery,
  mergeLiveProducts,
  type LiveProduct,
} from "./mergeCatalogue"
import { shopifyConfigured, storefront } from "./shopify"
import { readCache, writeCache } from "./localCache"
import type { MaisonOverride, ProductOverride, ProductPromotion, ShopPromotion } from "../backend"

type CatalogueData = typeof catalogue
export type CatalogueProduct = CatalogueData["products"][number]

// L'app s'affiche aussitôt avec le catalogue embarqué, puis Shopify prend le relais.
// Sans réseau, le paiement revérifie de toute façon le stock et le prix côté boutique.
export const productByHandle = new Map(catalogue.products.map((p) => [p.handle, p]))

// Corrections saisies dans l'admin : appliquées par-dessus l'export et Shopify
let productOverrides: ProductOverride[] = []
let maisonOverrides: MaisonOverride[] = []
let promotions: ProductPromotion[] = []
let shopPromotions: ShopPromotion[] = []
let viewerIsVip = false

type PricedVariant = { price: number; compareAt?: number | null; basePrice?: number; baseCompareAt?: number | null }
export type PromoFields = { promoPercent?: number | null; promoEndsAt?: string | null }

// Même calcul que le serveur de paiement (supabase/functions/_shared/promo.ts)
const promoUnitPrice = (price: number, percent: number) => Math.round(price * (100 - percent)) / 100

function applyPromotions() {
  const now = Date.now()
  for (const product of productByHandle.values()) {
    // Paiement sur la page Shopify : c'est Shopify qui fixe le prix. Une réduction ajoutée ici s'afficherait sans être appliquée.
    const promo = shopifyConfigured ? undefined : promotions.find(
      (p) =>
        p.handle === product.handle &&
        p.active &&
        (!p.vip_only || viewerIsVip) &&
        (!p.ends_at || new Date(p.ends_at).getTime() > now),
    )
    // Promotions créées dans l'admin : Shopify applique la même remise, l'app peut donc montrer le prix réduit
    const live = (product as unknown as { isGiftCard?: boolean }).isGiftCard ? [] : shopPromotions.filter(
      (p) => p.active && new Date(p.starts_at).getTime() <= now && (!p.ends_at || new Date(p.ends_at).getTime() > now),
    )
    let shopPromo: ShopPromotion | undefined
    const variants = product.variants as (PricedVariant & { id?: string })[]
    for (const v of variants) {
      if (v.basePrice === undefined) {
        v.basePrice = v.price
        v.baseCompareAt = v.compareAt ?? null
      }
      const own = live.find((p) => p.everything || (v.id && p.variants.includes(v.id)))
      const percent = Number(own?.percent ?? promo?.percent ?? 0)
      shopPromo ??= own
      v.price = percent ? promoUnitPrice(v.basePrice, percent) : v.basePrice
      v.compareAt = percent ? Math.max(v.basePrice, v.baseCompareAt ?? 0) : v.baseCompareAt
    }
    const prices = variants.map((v) => v.price)
    if (prices.length) product.price = Math.min(...prices)
    const fields = product as unknown as PromoFields
    // Une promotion peut ne toucher qu'un format : la remise affichée est alors calculée sur les prix
    fields.promoPercent = promo ? Number(promo.percent) : null
    fields.promoEndsAt = (shopPromo ?? promo)?.ends_at ?? null
  }
}

// Réduction affichée : promotion Vanora, ou prix barré venu de Shopify
export function discountOf(product: CatalogueProduct) {
  const variants = product.variants as PricedVariant[]
  const cheapest = variants.reduce((a, b) => (b.price < a.price ? b : a), variants[0])
  const old = cheapest?.compareAt
  if (!cheapest || !old || old <= cheapest.price) return null
  const promo = (product as unknown as PromoFields).promoPercent
  return { percent: Math.round(promo ?? (1 - cheapest.price / old) * 100), oldPrice: old }
}

export function featuredHandles() {
  return productOverrides
    .filter((o) => o.featured_position != null && !o.hidden)
    .sort((a, b) => Number(a.featured_position) - Number(b.featured_position))
    .map((o) => o.handle)
}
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
  const order = (handle: string) => maisonOverrides.find((m) => m.handle === handle)?.position ?? 9999
  catalogue.maisons = allMaisons
    .filter((m) => !maisonOverrides.some((o) => o.handle === m.handle && o.hidden))
    .sort((a, b) => order(a.handle) - order(b.handle))
  applyPromotions()
}

export function setCatalogueOverrides(
  products: ProductOverride[],
  maisons: MaisonOverride[],
  promos: ProductPromotion[],
  vip = false,
  shop: ShopPromotion[] = [],
) {
  productOverrides = products
  maisonOverrides = maisons
  promotions = promos
  viewerIsVip = vip
  shopPromotions = shop
  applyOverrides()
  version += 1
  listeners.forEach((listener) => listener())
}

const REFRESH_AFTER = 5 * 60 * 1000
let version = 0
// Numéro de version du catalogue (masquages, prix, réglages de l'admin) : sert de clé aux caches dérivés
export const catalogueVersion = () => version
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
    const live = await fetchAll()
    apply(live)
    lastLoad = Date.now()
    writeCache(CACHE, live)
  } catch (error) {
    console.warn("Catalogue Shopify indisponible, catalogue embarqué conservé.", error)
  } finally {
    loading = false
  }
}

// Dernier catalogue reçu de Shopify, gardé sur l'appareil (30 jours au plus)
const CACHE = "catalogue.v1"

export function startLiveCatalogue() {
  // Ouverture immédiate avec les derniers prix et stocks connus, avant même la réponse du réseau
  const cached = shopifyConfigured ? readCache<LiveProduct[]>(CACHE, 30 * 24 * 3600 * 1000) : null
  if (cached?.length) {
    try {
      apply(cached)
    } catch (error) {
      console.warn("Cache du catalogue ignoré.", error)
    }
  }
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
