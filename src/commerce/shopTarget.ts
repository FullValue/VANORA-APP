// Filtres d'une carte du carrousel : la Boutique les applique, l'admin les compose.
// Dans un même groupe un produit doit correspondre à l'un des choix ; entre groupes, à tous.
import catalogue from "../data/catalogue.json"
import { discountOf, hiddenHandles, type CatalogueProduct } from "./liveCatalogue"

export type ShopTarget = {
  types?: string[]
  collections?: string[]
  brands?: string[]
  tags?: string[]
  promo?: boolean
  news?: boolean
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()

// « Eau De Parfum », « Eau de parfum » et « eau de parfum » forment une seule catégorie
export const categoryOf = (p: CatalogueProduct) => {
  const t = (p.type ?? "").trim().toLowerCase()
  return t ? t[0].toUpperCase() + t.slice(1) : ""
}
export const tagsOf = (p: CatalogueProduct) => ((p as { tags?: string[] }).tags ?? []).filter(Boolean)

export const isNewProduct = (handle: string) =>
  catalogue.collections.find((c) => c.handle === "nouveautes")?.products.includes(handle) ?? false

export const targetIsEmpty = (t: ShopTarget) =>
  !t.types?.length && !t.collections?.length && !t.brands?.length && !t.tags?.length && !t.promo && !t.news

export function productsForTarget(t: ShopTarget): CatalogueProduct[] {
  const visible = (p: CatalogueProduct) => !hiddenHandles.has(p.handle) && !(p as { isGiftCard?: boolean }).isGiftCard
  // Une collection garde l'ordre choisi par Vanora dans Shopify
  const base = t.collections?.length
    ? [...new Set(t.collections.flatMap((h) => catalogue.collections.find((c) => c.handle === h)?.products ?? []))]
        .map((h) => catalogue.products.find((p) => p.handle === h))
        .filter((p): p is CatalogueProduct => Boolean(p))
    : catalogue.products
  const types = new Set((t.types ?? []).map(fold))
  const brands = new Set((t.brands ?? []).map(fold))
  const tags = new Set((t.tags ?? []).map(fold))
  return base.filter(
    (p) =>
      visible(p) &&
      (!types.size || types.has(fold(p.type ?? ""))) &&
      (!brands.size || brands.has(fold(p.brand ?? ""))) &&
      (!tags.size || tagsOf(p).some((x) => tags.has(fold(x)))) &&
      (!t.promo || discountOf(p) !== null) &&
      (!t.news || isNewProduct(p.handle)),
  )
}

// Choix proposés dans l'admin : uniquement ce qui existe dans le catalogue
export function targetOptions() {
  const products = catalogue.products.filter((p) => !(p as { isGiftCard?: boolean }).isGiftCard)
  const unique = (values: string[]) => {
    const seen = new Map<string, string>()
    for (const v of values) if (v.trim() && !seen.has(fold(v))) seen.set(fold(v), v.trim())
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "fr"))
  }
  return {
    types: unique(products.map(categoryOf)),
    brands: unique(products.map((p) => p.brand ?? "")),
    tags: unique(products.flatMap(tagsOf)),
    collections: catalogue.collections
      .filter((c) => c.products.length > 0)
      .map((c) => ({ value: c.handle, label: (c as { title?: string }).title ?? c.handle }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr")),
  }
}

// Libellés des filtres, affichés et retirables dans la Boutique
export function targetChips(t: ShopTarget) {
  const title = (h: string) => (catalogue.collections.find((c) => c.handle === h) as { title?: string } | undefined)?.title ?? h
  const chips: { label: string; without: ShopTarget }[] = []
  const drop = <K extends "types" | "collections" | "brands" | "tags">(key: K, value: string): ShopTarget => ({
    ...t,
    [key]: (t[key] ?? []).filter((x) => x !== value),
  })
  if (t.promo) chips.push({ label: "En promotion", without: { ...t, promo: false } })
  if (t.news) chips.push({ label: "Nouveautés", without: { ...t, news: false } })
  for (const c of t.collections ?? []) chips.push({ label: title(c), without: drop("collections", c) })
  for (const x of t.types ?? []) chips.push({ label: x, without: drop("types", x) })
  for (const x of t.brands ?? []) chips.push({ label: x, without: drop("brands", x) })
  for (const x of t.tags ?? []) chips.push({ label: `#${x}`, without: drop("tags", x) })
  return chips
}
