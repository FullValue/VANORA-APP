// Applique les données Shopify au catalogue embarqué, sans rien recharger ailleurs dans l'app.
// Les notes, la famille et le parfumeur restent ceux de l'export : ces champs sont des métachamps,
// lisibles uniquement avec une clé Storefront.
export type LiveProduct = {
  handle: string
  title: string
  vendor: string
  productType: string
  description: string
  availableForSale: boolean
  isGiftCard: boolean
  publishedAt?: string
  tags: string[]
  images: { nodes: { url: string }[] }
  variants: {
    nodes: {
      id?: string
      title: string
      availableForSale: boolean
      price: { amount: string }
      compareAtPrice: { amount: string } | null
    }[]
  }
  collections: { nodes: { handle: string }[] }
}

type Variant = { label: string; price: number; compareAt: number | null; available: boolean; id?: string }

type Product = {
  handle: string
  name: string
  brand: string
  type: string
  price: number
  fromPrice: boolean
  available: boolean
  variants: Variant[]
  images: string[]
  description: string
  collections: string[]
  [key: string]: unknown
}

type Catalogue = {
  products: Product[]
  collections: { handle: string; products: string[] }[]
}

// Même largeur que l'export : assez nette pour la fiche produit, sans télécharger l'original
const sized = (url: string) => `${url}${url.includes("?") ? "&" : "?"}width=720`

// Un article à 0 € (cadeau « offert » réservé à une commande sur le site) n'est jamais vendu seul dans l'app :
// on écarte ses formats gratuits, et le produit disparaît s'il n'en reste aucun.
const sellable = (v: { price: { amount: string } }) => Number(v.price.amount) > 0

export function mergeLiveProducts(catalogue: Catalogue, liveAll: LiveProduct[]) {
  const live = liveAll.filter((p) => p.variants.nodes.some(sellable))
  const liveHandles = new Set(live.map((p) => p.handle))
  const known = new Map(catalogue.products.map((p) => [p.handle, p]))

  for (const remote of live) {
    // Promotion faite dans Shopify (prix barré) : l'app affiche le prix réduit et l'ancien prix, comme le site.
    // Même règle que le paiement (supabase/functions/checkout). Une promotion réglée dans l'admin Vanora
    // s'applique ensuite sur ce prix.
    const variants: Variant[] = remote.variants.nodes.filter(sellable).map((v) => {
      const price = Number(v.price.amount)
      const compareAt = v.compareAtPrice ? Number(v.compareAtPrice.amount) : 0
      return { label: v.title, price, compareAt: compareAt > price ? compareAt : null, available: v.availableForSale, ...(v.id ? { id: v.id } : {}) }
    })
    if (variants.length === 0) continue
    const prices = variants.map((v) => v.price)
    const fields = {
      name: remote.title,
      brand: remote.vendor,
      type: remote.productType,
      price: Math.min(...prices),
      fromPrice: new Set(prices).size > 1,
      available: remote.availableForSale,
      isGiftCard: remote.isGiftCard,
      variants,
      images: remote.images.nodes.map((i) => sized(i.url)),
      description: remote.description,
      collections: remote.collections.nodes.map((c) => c.handle),
      tags: remote.tags ?? [],
      // Date de mise en ligne dans Shopify : sert au badge « Nouveau »
      ...(remote.publishedAt ? { publishedAt: remote.publishedAt } : {}),
    }
    const existing = known.get(remote.handle)
    if (existing) {
      Object.assign(existing, fields)
    } else {
      // Nouveau produit : visible tout de suite, sans pyramide tant que les notes ne sont pas lues
      const created = {
        handle: remote.handle,
        ...fields,
        notes: { top: [], heart: [], base: [] },
        family: "",
        gender: "",
        sillage: null,
        longevity: null,
        perfumer: "",
        seasons: [],
        createdAt: new Date().toISOString(),
      } as Product
      catalogue.products.unshift(created)
      known.set(remote.handle, created)
    }
  }

  // Un produit retiré de la boutique disparaît des listes
  catalogue.products = catalogue.products.filter((p) => liveHandles.has(p.handle))

  // Les nouveaux arrivent en tête de collection ; l'ordre des autres ne bouge pas
  for (const collection of catalogue.collections) {
    const inCollection = new Set(
      live
        .filter((p) => p.collections.nodes.some((c) => c.handle === collection.handle))
        .map((p) => p.handle),
    )
    const kept = collection.products.filter((h) => inCollection.has(h))
    const keptSet = new Set(kept)
    collection.products = [...[...inCollection].filter((h) => !keptSet.has(h)), ...kept]
  }
  return catalogue
}

export const liveProductsQuery = `query LiveProducts($after: String) {
  products(first: 250, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      handle title vendor productType description availableForSale isGiftCard tags publishedAt
      images(first: 10) { nodes { url } }
      variants(first: 100) { nodes { id title availableForSale price { amount } compareAtPrice { amount } } }
      collections(first: 30) { nodes { handle } }
    }
  }
}`
