// Le Cercle VANORA côté app : lecture du registre serveur, codes nominatifs, choix du cadeau.
// Aucun tarif privé n'est embarqué dans l'app : la sélection VIP n'arrive qu'après vérification du statut.
import { useSyncExternalStore } from "react"
import { invokeFunction, supabase, type Launch } from "../backend"
import { demoMode } from "./demoMode"

export type Tier = "bronze" | "silver" | "vip"

export type CercleVoucher = {
  id: string
  code: string
  value_cents: number
  tier: Tier
  issued_at: string
  expires_at: string
  status: "disponible" | "utilise" | "annule" | "expire" | "suspendu"
  ready: boolean
}

export type CercleLine = {
  order_ref: string
  title: string
  reason: string
  state: "en_attente" | "valide"
  paid_at: string
  validate_after: string | null
  status_cents: number
  voucher_cents: number
  returned: boolean
  // Points en pause pendant un retour Shopify
  suspended_cents?: number
}

export type CercleGiftRight = {
  id: string
  // bronze, silver, vip ou l’identifiant d’un palier ajouté
  tier: string
  status: "ouvert" | "choisi" | "remis"
  gift_title: string | null
  delivery: "boutique" | "colis" | null
}

// Palier ajouté par l'équipe, entre les trois statuts ou au-dessus du VIP
export type CercleStep = { id: string; name: string; points_cents: number; days: number; voucher_cents: number; birthday: number; samples: number; look: Tier }
export type CerclePerk = { id: string; tier: string; title: string; detail: string | null; above: boolean }

export type Cercle = {
  enabled: true
  tier: Tier
  // Renvoyés depuis 039 ; absents d'une base plus ancienne
  step?: string | null
  steps?: CercleStep[]
  perks?: CerclePerk[]
  gift_tiers?: string[]
  review_at: string | null
  status_cents: number
  days: number
  voucher_cents: number
  next_voucher_value_cents: number
  member_code: string
  birth_day: number | null
  birth_month: number | null
  samples: number
  rules: {
    silver_cents: number
    vip_cents: number
    vip_days: number
    tranche_cents: number
    voucher_min_cents: number
    // Renvoyé depuis 039 ; absent d'une base plus ancienne
    voucher_months?: number
    voucher_bronze_cents: number
    voucher_silver_cents: number
    voucher_vip_cents: number
    birthday_days: number
    birthday: Record<Tier, number>
    samples: Record<Tier, number>
    return_days: number
  }
  pending: { status_cents: number; voucher_cents: number; next_validation: string | null }
  vouchers: CercleVoucher[]
  birthday: { code: string; rate: number; starts_at: string; ends_at: string; status: string; ready: boolean } | null
  gifts: CercleGiftRight[]
  history: CercleLine[]
}

export type VipOffer = {
  id: string
  title: string
  kind: "permanente" | "mois" | "ponctuelle"
  rate: number
  house: string | null
  variants: string[]
  ends_at: string | null
  quota_per_account: number | null
  // Code nominatif déjà créé pour ce membre
  code?: string | null
}

type State = {
  cercle: Cercle | null
  loaded: boolean
  publicVariants: Set<string>
  // Collection Shopify des produits éligibles aux bons et à l'anniversaire ; null : toute la boutique
  eligibleCollection: string | null
  // Les articles en promotion rapportent aussi des points, sur le prix payé
  publicPoints: boolean
  vip: { unlocked: boolean; offers: VipOffer[] }
  // Sorties découvertes en avance (Silver et VIP)
  previews: Launch[]
  // Premier cadeau proposé au prochain statut, tel que VANORA l'a nommé dans l'admin
  nextGift: string | null
}

const locked = () => ({ vip: { unlocked: false, offers: [] as VipOffer[] }, previews: [] as Launch[], nextGift: null as string | null })
let state: State = { cercle: null, loaded: false, publicVariants: new Set(), eligibleCollection: null, publicPoints: false, ...locked() }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useCercle() {
  return useSyncExternalStore(subscribe, () => state)
}

const messages: Record<string, string> = {
  CONNEXION_REQUISE: "Connectez-vous pour accéder au Cercle.",
  CADEAU_INDISPONIBLE: "Ce cadeau n’est plus disponible.",
  CADEAU_EPUISE: "Ce cadeau vient d’être épuisé à cet endroit. Choisissez-en un autre ou revenez au réassort.",
  ANNIVERSAIRE_DEJA_RENSEIGNE: "Votre date d’anniversaire est déjà enregistrée. Pour la corriger, contactez la boutique.",
  DATE_INVALIDE: "Cette date n’existe pas.",
}
const explain = (message: string) =>
  messages[Object.keys(messages).find((k) => message.includes(k)) ?? ""] ?? "Une erreur est survenue. Merci de réessayer."

let loading: Promise<void> | null = null

// Relit la carte ; si un bon ou l'offre anniversaire n'a pas encore son code Shopify, le serveur le crée
export function refreshCercle(): Promise<void> {
  if (loading) return loading
  loading = (async () => {
    try {
      if (!supabase || demoMode) {
        set({ cercle: null, loaded: true })
        return
      }
      const { data: session } = await supabase.auth.getSession()
      if (!session.session) {
        set({ cercle: null, loaded: true, ...locked() })
        return
      }
      const userId = session.session.user.id
      const { data, error } = await supabase.rpc("my_cercle")
      if (error || !data?.enabled) {
        set({ cercle: null, loaded: true, ...locked() })
        return
      }
      let cercle = data as Cercle
      const waiting =
        cercle.vouchers.some((v) => v.status === "disponible" && !v.ready) ||
        (cercle.birthday?.status === "disponible" && !cercle.birthday.ready)
      if (waiting) {
        await invokeFunction("cercle", { action: "sync" }).catch(() => undefined)
        const again = await supabase.rpc("my_cercle")
        if (!again.error && again.data?.enabled) cercle = again.data as Cercle
      }
      const nextTier = levelsOf(cercle)[myLevel(cercle) + 1]?.key
      const [vip, previews, eligible, onPublic, gifts] = await Promise.all([
        supabase.rpc("my_vip_selection"),
        supabase.rpc("my_cercle_previews"),
        supabase.rpc("cercle_eligible_collection"),
        supabase.rpc("cercle_public_points"),
        nextTier ? giftsFor(nextTier).catch(() => []) : Promise.resolve([]),
      ])
      // Déconnexion ou autre compte entre-temps : ces données privées ne sont plus à afficher
      const { data: now } = await supabase.auth.getSession()
      if (now.session?.user.id !== userId) {
        window.setTimeout(() => void refreshCercle(), 0)
        return
      }
      set({ cercle, loaded: true, eligibleCollection: (eligible.data as string | null) ?? null, publicPoints: onPublic.data === true, previews: (previews.data as Launch[] | null) ?? [], nextGift: gifts.find((g) => g.stock_boutique > 0 || g.stock_colis > 0)?.title ?? null, vip: vip.data?.unlocked ? { unlocked: true, offers: vip.data.offers ?? [] } : { unlocked: false, offers: [] } })
    } catch {
      set({ loaded: true })
    } finally {
      loading = null
    }
  })()
  return loading
}

export async function refreshPublicVariants() {
  if (!supabase || demoMode) return
  const { data } = await supabase.rpc("cercle_public_variants")
  if (Array.isArray(data)) set({ publicVariants: new Set(data as string[]) })
}

export function clearCercle() {
  set({ cercle: null, ...locked() })
  preferred = null
}

export async function setBirthday(day: number, month: number) {
  const { error } = await supabase!.rpc("set_my_birthday", { p_day: day, p_month: month })
  if (error) throw new Error(explain(error.message))
  await refreshCercle()
}

export type CercleGift = { id: string; tier: string; title: string; description: string | null; image: string | null; stock_boutique: number; stock_colis: number }

export async function giftsFor(tier: string): Promise<CercleGift[]> {
  const { data } = await supabase!.from("cercle_gifts").select("*").eq("tier", tier).eq("active", true).order("position")
  return (data ?? []) as CercleGift[]
}

export async function chooseGift(right: string, gift: string, delivery: "boutique" | "colis") {
  const { error } = await supabase!.rpc("cercle_choose_gift", { p_right: right, p_gift: gift, p_delivery: delivery })
  if (error) throw new Error(explain(error.message))
  await refreshCercle()
}

export type CercleSample = { id: string; title: string; image: string | null; stock: number }

export async function availableSamples(): Promise<CercleSample[]> {
  const { data } = await supabase!.from("cercle_samples").select("id, title, image, stock").eq("active", true).gt("stock", 0).order("position")
  return (data ?? []) as CercleSample[]
}

export async function vipCodeFor(offer: string): Promise<string> {
  const { code } = await invokeFunction<{ code: string }>("cercle", { action: "vip", offer })
  return code
}

// QR code temporaire présenté en boutique (cinq minutes)
export async function memberPass(): Promise<{ token: string; expires_at: string }> {
  const { data, error } = await supabase!.rpc("my_cercle_pass")
  if (error) throw new Error(explain(error.message))
  return data as { token: string; expires_at: string }
}

// Avantage choisi depuis la carte (« Utiliser ») : le panier le propose en premier
let preferred: string | null = null
export const preferOffer = (code: string | null) => {
  preferred = code
}
export const preferredOffer = () => preferred

// --- Mise en forme
export const tierLabel = (t: Tier) => (t === "vip" ? "VIP" : t === "silver" ? "Silver" : "Bronze")
export const pts = (cents: number) => Math.floor(cents / 100)
export const eur = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }) + "\u00a0€"
export const dateFr = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })

export const reasonLabel: Record<string, string> = {
  HORS_REMISE: "Prix hors remise",
  PUBLIC: "Article en promotion",
  TARIF_VIP: "Tarif VIP, pour le statut",
  BON: "Payé avec un bon",
  ANNIVERSAIRE: "Offre anniversaire",
  CADEAU: "Cadeau",
  PORT: "Livraison",
  CARTE_CADEAU: "Carte cadeau, sans points",
  ECHANTILLON: "Échantillon",
  A_VERIFIER: "En cours de vérification",
  AJUSTEMENT: "Ajout ou retrait par VANORA",
}

// Tous les paliers, du plus bas au plus haut : les trois statuts et ceux ajoutés par l'équipe.
// look : métal de la plaque ; rights : le statut de base qui donne ses droits à un palier ajouté
export type Level = { key: string; name: string; look: Tier; rights: Tier; goal: number; days: number; voucher: number; birthday: number; samples: number }
export function levelsOf(c: Pick<Cercle, "rules" | "steps">): Level[] {
  const r = c.rules
  const base = (["bronze", "silver", "vip"] as Tier[]).map((t): Level => ({
    key: t, name: tierLabel(t), look: t, rights: t,
    goal: t === "vip" ? r.vip_cents : t === "silver" ? r.silver_cents : 0,
    days: t === "vip" ? r.vip_days : 0,
    voucher: t === "vip" ? r.voucher_vip_cents : t === "silver" ? r.voucher_silver_cents : r.voucher_bronze_cents,
    birthday: r.birthday[t], samples: r.samples[t],
  }))
  const added = (c.steps ?? []).map((s): Level => {
    const rights: Tier = s.points_cents >= r.vip_cents ? "vip" : s.points_cents >= r.silver_cents ? "silver" : "bronze"
    return { key: s.id, name: s.name, look: s.look, rights, goal: s.points_cents, days: Math.max(s.days, rights === "vip" ? r.vip_days : 0), voucher: s.voucher_cents, birthday: s.birthday, samples: s.samples }
  })
  return [...base, ...added].sort((a, b) => a.goal - b.goal)
}
export const myLevel = (c: Cercle) => {
  const levels = levelsOf(c)
  const i = c.step ? levels.findIndex((l) => l.key === c.step) : -1
  return i >= 0 ? i : levels.findIndex((l) => l.key === c.tier)
}
export const levelName = (c: Cercle, key: string = c.step ?? c.tier) =>
  levelsOf(c).find((l) => l.key === key)?.name ?? (key === "bronze" || key === "silver" || key === "vip" ? tierLabel(key) : "du Cercle")

// Ce qui manque pour le palier suivant
export function nextTierText(c: Cercle): string | null {
  const next = levelsOf(c)[myLevel(c) + 1]
  if (!next) return null
  const missing = Math.ceil(Math.max(0, next.goal - c.status_cents) / 100)
  const days = Math.max(0, next.days - c.days)
  if (missing === 0 && days > 0) {
    return days === 1
      ? `Pour devenir ${next.name}, effectuez un achat un autre jour.`
      : `Pour devenir ${next.name}, effectuez des achats sur ${days} autres jours.`
  }
  return `Encore ${missing} points de statut${days > 0 ? ` et ${days} jour${days > 1 ? "s" : ""} d’achat distinct${days > 1 ? "s" : ""}` : ""} pour devenir ${next.name}.`
}

export const voucherValueFor = (c: Cercle, tier: Tier) =>
  tier === "vip" ? c.rules.voucher_vip_cents : tier === "silver" ? c.rules.voucher_silver_cents : c.rules.voucher_bronze_cents
