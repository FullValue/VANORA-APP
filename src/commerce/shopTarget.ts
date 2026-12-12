// Filtres d'une carte du carrousel : la Boutique les applique, l'admin les compose.
// Dans un même groupe un produit doit correspondre à l'un des choix ; entre groupes, à tous.
import catalogue from "../data/catalogue.json"
import { discountOf, hiddenHandles, type CatalogueProduct } from "./liveCatalogue"

export type ShopTarget = {
  types?: string[]
  collections?: string[]
  brands?: string[]
  tags?: string[]
  // Familles olfactives de l'export (Boisé, Floral…) : un produit « Floral Boisé » appartient aux deux
  families?: string[]
  promo?: boolean
  news?: boolean
  // La carte ouvre une page de l'app au lieu de la Boutique (les filtres sont alors ignorés)
  page?: "createurs"
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()

// « Eau De Parfum », « Eau de parfum » et « eau de parfum » forment une seule catégorie
export const categoryOf = (p: CatalogueProduct) => {
  const t = (p.type ?? "").trim().toLowerCase()
  return t ? t[0].toUpperCase() + t.slice(1) : ""
}
export const tagsOf = (p: CatalogueProduct) => ((p as { tags?: string[] }).tags ?? []).filter(Boolean)

// Familles reconnues dans la fiche de chaque parfum, avec les graphies rencontrées dans l'export
export const FAMILIES: { label: string; stems: string[] }[] = [
  { label: "Boisé", stems: ["bois"] },
  { label: "Floral", stems: ["floral", "florient"] },
  { label: "Gourmand", stems: ["gourmand", "sucre", "lacte", "amande"] },
  { label: "Oriental", stems: ["orient"] },
  { label: "Fruité", stems: ["fruit"] },
  { label: "Ambré", stems: ["ambr"] },
  { label: "Agrumes", stems: ["hesper", "agrume"] },
  { label: "Vanillé", stems: ["vanill"] },
  { label: "Épicé", stems: ["epic"] },
  { label: "Musqué", stems: ["musq"] },
  { label: "Frais & marin", stems: ["aquati", "marin", "frais"] },
  { label: "Cuir", stems: ["cuir", "cuiir"] },
  { label: "Poudré", stems: ["poudr"] },
  { label: "Aromatique", stems: ["aromati", "aomati"] },
  { label: "Oud", stems: ["oud"] },
]
export const familyOf = (p: CatalogueProduct) => fold(String((p as { family?: string }).family ?? ""))
const inFamily = (p: CatalogueProduct, label: string) => {
  const f = familyOf(p)
  return Boolean(f) && (FAMILIES.find((x) => x.label === label)?.stems ?? [fold(label)]).some((s) => f.includes(s))
}

// « Nouveau » : dans la collection Shopify « Nouveautés » ET mis en ligne depuis moins de N jours
// (réglage « Durée du badge Nouveau » de l'admin, 45 jours par défaut). Un parfum ancien resté dans la
// collection perd donc son badge tout seul.
let newBadgeDays = 45
export const setNewBadgeDays = (days: number | null | undefined) => {
  newBadgeDays = days && days > 0 ? days : 45
}
// Familles reconnues d'un parfum, sous leur nom propre (fautes de saisie et doublons regroupés)
export const familiesOf = (p: CatalogueProduct) => FAMILIES.filter((f) => inFamily(p, f.label)).map((f) => f.label)

export const isNewProduct = (handle: string) => {
  const inCollection = catalogue.collections.find((c) => c.handle === "nouveautes")?.products.includes(handle) ?? false
  if (!inCollection) return false
  const product = catalogue.products.find((p) => p.handle === handle) as { publishedAt?: string; createdAt?: string } | undefined
  const since = product?.publishedAt ?? product?.createdAt
  if (!since) return true
  return Date.now() - new Date(since).getTime() < newBadgeDays * 24 * 3600 * 1000
}

export const targetIsEmpty = (t: ShopTarget) =>
  !t.types?.length && !t.collections?.length && !t.brands?.length && !t.tags?.length && !t.families?.length && !t.promo && !t.news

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
      (!t.families?.length || t.families.some((f) => inFamily(p, f))) &&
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
  const drop = <K extends "types" | "collections" | "brands" | "tags" | "families">(key: K, value: string): ShopTarget => ({
    ...t,
    [key]: (t[key] ?? []).filter((x) => x !== value),
  })
  if (t.promo) chips.push({ label: "En promotion", without: { ...t, promo: false } })
  if (t.news) chips.push({ label: "Nouveautés", without: { ...t, news: false } })
  for (const c of t.collections ?? []) chips.push({ label: title(c), without: drop("collections", c) })
  for (const x of t.families ?? []) chips.push({ label: x, without: drop("families", x) })
  for (const x of t.types ?? []) chips.push({ label: x, without: drop("types", x) })
  for (const x of t.brands ?? []) chips.push({ label: x, without: drop("brands", x) })
  for (const x of t.tags ?? []) chips.push({ label: `#${x}`, without: drop("tags", x) })
  return chips
}

// Bulles des familles sur l'accueil : photo d'ambiance (Unsplash), couleur de la bulle et notes phares
const FAMILY_VISUALS: Record<string, { image: string; color: string; notes: string }> = {
  Oriental: { image: "oriental", color: "#8a4b22", notes: "Oud · Ambre · Encens" },
  Vanillé: { image: "vanille", color: "#d9b47a", notes: "Vanille · Benjoin · Tonka" },
  Floral: { image: "floral", color: "#c76a86", notes: "Rose · Jasmin · Iris" },
  Fruité: { image: "fruite", color: "#f28c6b", notes: "Pêche · Fruits rouges · Léger" },
  Gourmand: { image: "gourmand", color: "#a8642e", notes: "Caramel · Praline · Sucré" },
  Boisé: { image: "boise", color: "#6b4e34", notes: "Cèdre · Santal · Vétiver" },
  Épicé: { image: "epice", color: "#a3401f", notes: "Poivre · Cardamome · Cannelle" },
  Musqué: { image: "musque", color: "#cfc4ba", notes: "Musc · Poudré · Lacté" },
  Agrumes: { image: "agrumes", color: "#f2a93b", notes: "Bergamote · Agrumes · Frais" },
}

// Familles proposées sur l'accueil : celles qui ont une bulle et assez de parfums, les plus fournies d'abord
export function familyShelf(min = 3) {
  return FAMILIES.flatMap((f) => {
    const visual = FAMILY_VISUALS[f.label]
    if (!visual) return []
    const count = productsForTarget({ families: [f.label] }).length
    return count >= min
      ? [{ label: f.label, count, image: `/vanora/familles/${visual.image}.jpg`, color: visual.color, notes: visual.notes }]
      : []
  }).sort((a, b) => b.count - a.count)
}
