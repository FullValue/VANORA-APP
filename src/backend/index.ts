import { readCache, writeCache } from "../commerce/localCache"
import { useSyncExternalStore } from "react"
import { demoMode } from "../commerce/demoMode"
import { demoAuth, demoFetch } from "../commerce/demo"
import { createClient } from "@supabase/supabase-js"
import { journal, type JournalArticle, type JournalBlock } from "../data/journal"
import { localSeed } from "./localSeed"

// Contenus gérés par Vanora. Trois modes :
// - supabase : la vraie base, dès que les clés sont renseignées ;
// - local : uniquement en développement, données gardées sur cet appareil pour essayer l'admin ;
// - none : en production sans base, l'app n'affiche aucun contenu inventé et l'admin reste fermée.
const env = import.meta.env
const url: string | undefined = env.VITE_SUPABASE_URL
const anonKey: string | undefined = env.VITE_SUPABASE_ANON_KEY
export const backendMode: "supabase" | "local" | "none" =
  url && anonKey ? "supabase" : env.DEV ? "local" : "none"
export const supabase =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: { flowType: "pkce", detectSessionInUrl: false, ...(demoMode ? demoAuth : {}) },
        ...(demoMode ? { global: { fetch: demoFetch } } : {}),
      })
    : null

export type Experience = {
  id: string
  kicker: string | null
  title: string
  description: string | null
  duration_min: number | null
  location: string | null
  price: number | null
  payment_note: string | null
  image: string | null
  video?: string | null
  vip_only?: boolean
  min_notice_hours?: number
  cancel_deadline_hours?: number
  requires_validation?: boolean
  max_participants: number
  position: number
  published: boolean
}
export type Slot = {
  id: string
  experience_id: string
  starts_at: string
  capacity: number
  closed: boolean
}
export type PublicSlot = {
  id: string
  experience_id: string
  starts_at: string
  remaining: number
}
export type Booking = {
  id: string
  code: string
  slot_id: string
  name: string
  email: string
  phone: string | null
  participants: number
  status: "en_attente" | "confirmee" | "annulee" | "honoree" | "absent"
  source?: "app" | "telephone" | "boutique"
  note: string | null
  created_at: string
}
export type Launch = {
  id: string
  brand: string | null
  title: string
  description: string | null
  expected_label: string | null
  image: string | null
  // Ajoutés par supabase/025_sorties_bannieres.sql : film de bannière, surtitre, notes, fiche du parfum une fois arrivé
  video?: string | null
  kicker?: string | null
  notes?: string | null
  product_handle?: string | null
  position: number
  published: boolean
}
export type LaunchAlert = { id: string; launch_id: string; email: string; created_at: string }
export type VipEvent = {
  id: string
  title: string
  date_label: string | null
  description: string | null
  image: string | null
  video?: string | null
  starts_at?: string | null
  location?: string | null
  capacity?: number | null
  price?: number | null
  deposit?: number | null
  max_per_booking?: number
  booking_open?: boolean
  position: number
  published: boolean
}
export type Announcement = {
  id: string
  title: string
  body: string | null
  published_at: string
  published: boolean
}
export type Reward = {
  id: string
  title: string
  points: number | null
  description: string | null
  credit_euros?: number | null
  position: number
  published: boolean
}
export type ArticleRow = {
  id: string
  category: JournalArticle["category"]
  kicker: string | null
  title: string
  excerpt: string | null
  image: string | null
  video: string | null
  minutes: number
  family: string | null
  collection: string | null
  body: string | null
  position: number
  published: boolean
}
export type Settings = {
  id: number
  hero_subtitle: string | null
  shop_name: string | null
  address: string | null
  opening_hours: string | null
  phone: string | null
  email: string | null
  loyalty_intro: string | null
  vip_intro: string | null
  vip_benefits: string | null
  loyalty_enabled?: boolean
  loyalty_points_per_euro?: number | null
  store_points_enabled?: boolean
  store_purchase_max_euros?: number | null
  wallet_enabled?: boolean
  wallet_background?: string | null
  wallet_foreground?: string | null
  wallet_label?: string | null
  wallet_back_text?: string | null
  relay_enabled?: boolean
  relay_price?: number | null
  relay_free_above?: number | null
  gift_cards_enabled?: boolean
  gift_card_amounts?: string | null
  gift_card_validity_months?: number | null
  hero_image?: string | null
  home_collection?: string | null
  home_collection_title?: string | null
  onboarding_title?: string | null
  onboarding_subtitle?: string | null
  vip_image?: string | null
  feature_advisor?: boolean
  feature_journal?: boolean
  feature_experiences?: boolean
  feature_launches?: boolean
  feature_vip?: boolean
  feature_delivery?: boolean
  feature_pickup?: boolean
  feature_discount_codes?: boolean
  feature_refunds?: boolean
  feature_favors?: boolean
  feature_promotions_home?: boolean
  feature_families_home?: boolean
  home_families_title?: string | null
  home_explore_label?: string | null
  home_advisor_label?: string | null
  home_new_eyebrow?: string | null
  home_promo_title?: string | null
  home_maisons_title?: string | null
  home_maisons_eyebrow?: string | null
  home_maisons_subtitle?: string | null
  home_gift_title?: string | null
  home_advisor_title?: string | null
  home_advisor_text?: string | null
  home_launch_title?: string | null
  home_experience_eyebrow?: string | null
  home_experience_title?: string | null
  home_journal_title?: string | null
  vip_title?: string | null
  vip_threshold_euros?: number | null
  coffret_enabled?: boolean
  coffret_title?: string | null
  coffret_price?: number | null
  coffret_count?: number | null
  coffret_sample_label?: string | null
  coffret_collection?: string | null
  coffret_description?: string | null
  coffret_image?: string | null
  coffret_shipping_price?: number | null
  onboarding_video?: string | null
  home_carousel_autoplay?: boolean
  home_carousel_seconds?: number | null
  // Ajouté par supabase/030_badge_nouveau.sql
  new_badge_days?: number | null
}

// Une fonction n'est coupée que si Vanora l'a décidé
export const isOn = (value: boolean | undefined) => value !== false

export type ProductOverride = {
  handle: string
  hidden: boolean
  description: string | null
  family: string | null
  gender: string | null
  perfumer: string | null
  seasons: string | null
  notes_top: string | null
  notes_heart: string | null
  notes_base: string | null
  sillage: number | null
  longevity: number | null
  featured_position?: number | null
  coffret_supplement?: number | null
  coffret_excluded?: boolean
}
export type CoffretFormat = {
  id: string
  title: string
  sample_count: number
  sample_label: string | null
  price: number
  description: string | null
  image: string | null
  collection: string | null
  allow_duplicates: boolean
  position: number
  published: boolean
}
export type ProductPromotion = {
  handle: string
  title: string
  percent: number
  active: boolean
  ends_at: string | null
  notified_count: number
  notified_at: string | null
  vip_only?: boolean
}
// Promotion créée dans l'admin et appliquée par Shopify, sur les formats choisis ou toute la boutique
export type ShopPromotion = {
  id: string
  title: string
  percent: number
  everything: boolean
  variants: string[]
  starts_at: string
  ends_at: string | null
  active: boolean
}
export type VisualOverride = {
  key: string
  image: string | null
  video: string | null
  hidden: boolean
}
export type FavorRequest = {
  id: string
  client_name: string | null
  client_email: string | null
  message: string
  products: { handle: string; title: string }[]
  status: "nouvelle" | "traitee"
  reply: string | null
  replied_at: string | null
  created_at: string
}
// Carte du carrousel d'accueil : ouvre la Boutique avec ses filtres
export type HomeCard = {
  id: string
  name: string
  title: string
  subtitle: string | null
  image: string | null
  text_position: "haut-gauche" | "haut-centre" | "centre" | "bas-gauche" | "bas-centre"
  text_color: string
  overlay: number
  position: number
  published: boolean
  starts_at: string | null
  ends_at: string | null
  target: import("../commerce/shopTarget").ShopTarget
}
// Visible maintenant : active et dans sa période d'affichage
export const cardLive = (c: HomeCard, now = new Date().toISOString()) =>
  c.published && (!c.starts_at || c.starts_at <= now) && (!c.ends_at || c.ends_at > now)

// Créateur (parfumeur) retouché dans l'admin : son histoire, son portrait, ou masqué.
// Ajouté par supabase/028_createurs_admin.sql ; la clé est le nom tel qu'il s'affiche dans l'app.
export type CreatorOverride = {
  name: string
  bio: string | null
  photo: string | null
  hidden: boolean
}
export type MaisonOverride = {
  handle: string
  hidden: boolean
  image: string | null
  logo: string | null
  position?: number | null
}

export type OrderStatus = "confirmee" | "preparation" | "expediee" | "livree" | "annulee"

export type Checkout = {
  id: string
  email: string
  amount_cents: number
  status: "en_attente" | "creation" | "commandee" | "erreur" | "abandonnee"
  gift_card_cents?: number
  order_code: string | null
  order_status: OrderStatus | null
  refund_requested_at: string | null
  stripe_intent: string | null
  shopify_order: string | null
  tracking_number?: string | null
  error: string | null
  created_at: string
  payload: {
    address: {
      firstName: string
      lastName: string
      address1: string
      address2?: string
      zip: string
      city: string
      countryCode: string
      phone?: string
    }
    lines: { title: string; quantity: number }[]
    shipping: {
      title: string
      price: number
      pickup?: boolean
      relayPoint?: { id: string; name: string; address1: string; zip: string; city: string } | null
    }
    discount: { code: string; amount: number } | null
    giftCard?: { cents: number } | null
  }
}

export type TableName =
  | "settings"
  | "experiences"
  | "slots"
  | "bookings"
  | "launches"
  | "launch_alerts"
  | "vip_events"
  | "announcements"
  | "rewards"
  | "articles"
  | "checkouts"
  | "gift_cards"
  | "product_overrides"
  | "maison_overrides"
  | "product_promotions"
  | "visual_overrides"
  | "favor_requests"
  | "creator_overrides"
  | "event_tickets"
  | "coffret_formats"
  | "stock_alerts"
  | "gift_card_movements"
  | "reward_redemptions"
  | "home_cards"
  | "promotions"

export type Row = Record<string, unknown> & { id?: string | number }

// --- Texte des articles : « ## Titre » et « > citation », séparés par une ligne vide
export function textToBlocks(text: string | null): JournalBlock[] {
  return (text ?? "")
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      if (part.startsWith(">")) return { quote: part.replace(/^>\s?/gm, "") }
      const photo = part.match(/^!\[[^\]]*\]\((\S+)\)$/)
      if (photo) return { image: photo[1] }
      const heading = part.match(/^##\s*(.+?)(?:\n([\s\S]*))?$/)
      if (heading) return { title: heading[1].trim(), text: heading[2]?.trim() || undefined }
      return { text: part }
    })
}

export function blocksToText(blocks: JournalBlock[]) {
  return blocks
    .map((b) =>
      [
        b.title && `## ${b.title}`,
        b.text,
        b.quote && `> ${b.quote}`,
        b.image && `![](${b.image})`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n")
}


// --- Mode local (développement uniquement)
const localKey = (table: string) => `vanora.dev.${table}`
function localRead<T>(table: TableName): T[] {
  try {
    const stored = localStorage.getItem(localKey(table))
    if (stored) return JSON.parse(stored)
  } catch {
    // Stockage indisponible : on repart des valeurs initiales
  }
  // Cartes du carrousel créées par supabase/021_carrousel_accueil.sql sur une base neuve
  if (table === "home_cards") {
    const shopify = "https://cdn.shopify.com/s/files/1/0965/7149/0650/collections/"
    return (
      [
        ["Bons plans", "Perfumeshots.jpg?v=1761672324", { promo: true }],
        ["Nouveautés", "2025-08-27T185711.036.jpg?v=1761672261", { news: true }],
        ["Hype du moment", "Fernando_Gomez.jpg?v=1756314071", { collections: ["nos-meilleures-ventes"] }],
        // Ajoutée par supabase/024_carte_createurs.sql : ouvre la page des créateurs
        ["Des créateurs singuliers", "../files/444D255F-C6B9-4723-89C9-2C911F29D2C1.webp?v=1785435802", { page: "createurs" }],
        ["Corps & soins", "2_a9231b2f-d10d-4802-a839-787ee40a1971.jpg?v=1763294175", { collections: ["produits-corps"] }],
        ["Cheveux", "ELEMIS_PRO-COLLAGEN_TONING_MIST_-_Brume_visage.jpg?v=1763301280", { collections: ["brumes-corps-cheveux"] }],
        ["Maison", "3_1c1524e7-3bf5-453c-92b3-50b6f70d07f3.jpg?v=1763304766", { collections: ["bougies-parfumees", "lessive"] }],
      ] as const
    ).map(([title, file, target], position) => ({
      id: `local-${position}`,
      name: title,
      title,
      subtitle: null,
      image: `${shopify}${file}&width=900`,
      text_position: "bas-gauche",
      text_color: "#ffffff",
      overlay: 45,
      position,
      published: true,
      starts_at: null,
      ends_at: null,
      target,
    })) as T[]
  }
  // Tout le reste part des contenus d'exemple : la preview montre l'app avec chaque rubrique activée
  return import.meta.env.DEV ? (localSeed(table) as T[]) : []
}
function localWrite(table: TableName, rows: unknown[]) {
  localStorage.setItem(localKey(table), JSON.stringify(rows))
}
function localAvailableSlots(): PublicSlot[] {
  const now = new Date().toISOString()
  const published = new Set(
    localRead<Experience>("experiences").filter((e) => e.published).map((e) => e.id),
  )
  const bookings = localRead<Booking>("bookings").filter((b) => b.status !== "annulee")
  return localRead<Slot>("slots")
    .filter((s) => !s.closed && s.starts_at > now && published.has(s.experience_id))
    .map((s) => ({
      id: s.id,
      experience_id: s.experience_id,
      starts_at: s.starts_at,
      remaining:
        s.capacity -
        bookings.filter((b) => b.slot_id === s.id).reduce((n, b) => n + b.participants, 0),
    }))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
}

// --- Contenu public
export type Content = {
  loaded: boolean
  settings: Partial<Settings>
  experiences: Experience[]
  slots: PublicSlot[]
  launches: Launch[]
  vipEvents: VipEvent[]
  announcements: Announcement[]
  rewards: Reward[]
  productOverrides: ProductOverride[]
  maisonOverrides: MaisonOverride[]
  promotions: ProductPromotion[]
  shopPromotions?: ShopPromotion[]
  visualOverrides: VisualOverride[]
  coffretFormats: CoffretFormat[]
  homeCards: HomeCard[]
  creatorOverrides: CreatorOverride[]
}
let content: Content = {
  loaded: false,
  settings: {},
  experiences: [],
  slots: [],
  launches: [],
  vipEvents: [],
  announcements: [],
  rewards: [],
  productOverrides: [],
  maisonOverrides: [],
  promotions: [],
  visualOverrides: [],
  coffretFormats: [],
  homeCards: [],
  creatorOverrides: [],
}
const listeners = new Set<() => void>()

function applyArticles(rows: ArticleRow[]) {
  const next: JournalArticle[] = rows.map((r) => ({
    id: r.id,
    category: r.category,
    kicker: r.kicker ?? "",
    title: r.title,
    excerpt: r.excerpt ?? "",
    image: r.image ?? "",
    video: r.video ?? undefined,
    minutes: r.minutes,
    family: r.family ?? undefined,
    collection: r.collection ?? undefined,
    body: textToBlocks(r.body),
  }))
  // Le tableau est modifié sur place : tous les écrans qui le lisent suivent
  journal.splice(0, journal.length, ...next)
}

const byPosition = <T extends { position: number }>(rows: T[]) =>
  [...rows].sort((a, b) => a.position - b.position)

async function publicTable<T>(table: TableName, order = "position"): Promise<T[]> {
  if (backendMode === "local") {
    // Journal du mode local : les articles et la capsule du site, tant que rien n'a été saisi dans l'admin
    if (table === "articles" && localStorage.getItem(localKey(table)) === null)
      return (await import("../data/journalSite.json")).default as unknown as T[]
    return localRead<T & { published?: boolean }>(table).filter((r) => r.published !== false)
  }
  if (!supabase) return []
  const { data, error } = await supabase.from(table).select("*").order(order)
  if (error) throw error
  // Un administrateur connecté peut lire les brouillons : l'app ne les montre qu'une fois publiés
  return (data as (T & { published?: boolean })[]).filter((r) => r.published !== false)
}

export async function refreshContent() {
  if (backendMode === "none") {
    // Sans base en production, aucun contenu rédactionnel n'est présenté comme publié
    journal.splice(0, journal.length)
    content = { ...content, loaded: true }
    listeners.forEach((l) => l())
    return
  }
  try {
    const [settings, experiences, launches, vipEvents, announcements, rewards, articles, slots, productOverrides, maisonOverrides, promotions, visualOverrides, coffretFormats, homeCards, creatorOverrides, shopPromotions] =
      await Promise.all([
        publicTable<Settings>("settings", "id"),
        publicTable<Experience>("experiences"),
        publicTable<Launch>("launches"),
        publicTable<VipEvent>("vip_events"),
        publicTable<Announcement>("announcements", "published_at"),
        publicTable<Reward>("rewards"),
        publicTable<ArticleRow>("articles"),
        backendMode === "local"
          ? Promise.resolve(localAvailableSlots())
          : supabase!.rpc("available_slots").then(({ data, error }) => {
              if (error) throw error
              return data as PublicSlot[]
            }),
        publicTable<ProductOverride>("product_overrides", "handle").catch(() => []),
        publicTable<MaisonOverride>("maison_overrides", "handle").catch(() => []),
        publicTable<ProductPromotion>("product_promotions", "handle").catch(() => []),
        publicTable<VisualOverride>("visual_overrides", "key").catch(() => []),
        publicTable<CoffretFormat>("coffret_formats").catch(() => []),
        publicTable<HomeCard>("home_cards").catch(() => []),
        // Table ajoutée par 028 : absente d'une base plus ancienne, l'app garde simplement les créateurs d'origine
        publicTable<CreatorOverride>("creator_overrides", "name").catch(() => []),
        publicTable<ShopPromotion>("promotions", "starts_at").catch(() => []),
      ])
    const now = new Date().toISOString()
    applyArticles(byPosition(articles))
    cachedArticles = byPosition(articles)
    content = {
      loaded: true,
      settings: settings[0] ?? {},
      experiences: byPosition(experiences),
      slots,
      launches: byPosition(launches),
      vipEvents: byPosition(vipEvents),
      announcements: announcements
        .filter((a) => a.published_at <= now)
        .sort((a, b) => b.published_at.localeCompare(a.published_at)),
      rewards: byPosition(rewards),
      productOverrides,
      maisonOverrides,
      promotions,
      shopPromotions,
      visualOverrides,
      coffretFormats: byPosition(coffretFormats),
      homeCards: byPosition(homeCards),
      creatorOverrides,
    }
    // Gardé sur l'appareil : la prochaine ouverture affiche ces contenus sans attendre le réseau
    if (backendMode !== "local" && !demoMode) writeCache(CONTENT_CACHE, { content, articles: cachedArticles })
  } catch (error) {
    console.warn("Contenus Vanora indisponibles", error)
    content = { ...content, loaded: true }
  }
  listeners.forEach((l) => l())
}

const CONTENT_CACHE = "content.v1"
let cachedArticles: ArticleRow[] = []

// Contenus publics de la dernière visite (7 jours au plus), remplacés dès que la base répond
function restoreContent() {
  if (backendMode === "local" || backendMode === "none") return
  const cached = readCache<{ content: Content; articles: ArticleRow[] }>(CONTENT_CACHE, 7 * 24 * 3600 * 1000)
  if (!cached?.content) return
  try {
    applyArticles(cached.articles ?? [])
    content = { ...content, ...cached.content, loaded: true }
  } catch (error) {
    console.warn("Cache des contenus ignoré.", error)
  }
}

export function useContent() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => content,
  )
}

const REFRESH_AFTER = 5 * 60 * 1000
let lastLoad = 0
export function startContent() {
  const load = () => {
    lastLoad = Date.now()
    void refreshContent()
  }
  restoreContent()
  load()
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastLoad > REFRESH_AFTER) load()
  })
}

// --- Actions du public
const bookingMessages: Record<string, string> = {
  COMPLET: "Ce créneau vient d’être complet. Merci d’en choisir un autre.",
  CRENEAU_INDISPONIBLE: "Ce créneau n’est plus disponible.",
  TROP_DE_PARTICIPANTS: "Le nombre de participants dépasse la limite de cette expérience.",
  NOM_INVALIDE: "Merci d’indiquer votre nom.",
  EMAIL_INVALIDE: "Merci d’indiquer une adresse e-mail valide.",
  PARTICIPANTS_INVALIDES: "Le nombre de participants est invalide.",
  SORTIE_INDISPONIBLE: "Cette sortie n’est plus disponible.",
  TROP_DE_DEMANDES: "Trop de demandes pour le moment. Merci de réessayer plus tard.",
  VIP_REQUIS: "Ce rendez-vous est réservé aux membres du Cercle VANORA.",
  DELAI_DEPASSE: "Le délai pour modifier cette réservation est dépassé. Contactez VANORA.",
  RESERVATION_CLOSE: "Cette réservation ne peut plus être modifiée.",
  RESERVATION_INTROUVABLE: "Réservation introuvable.",
  PAS_DE_FAVORIS: "Ajoutez d’abord des parfums à vos favoris.",
  CONNEXION_REQUISE: "Connectez-vous pour envoyer cette demande.",
  MESSAGE_INVALIDE: "Merci d’écrire un message.",
  DEJA_RESERVE: "Cet e-mail a déjà une réservation sur ce créneau.",
}
const friendly = (message: string) =>
  Object.entries(bookingMessages).find(([code]) => message.includes(code))?.[1] ??
  "Une erreur est survenue. Merci de réessayer."

export type BookingRequest = {
  slotId: string
  name: string
  email: string
  phone: string
  participants: number
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export async function bookSlot(request: BookingRequest): Promise<{ code: string; startsAt: string }> {
  if (backendMode === "local") {
    if (!request.name.trim()) throw new Error(bookingMessages.NOM_INVALIDE)
    if (!EMAIL_PATTERN.test(request.email.trim())) throw new Error(bookingMessages.EMAIL_INVALIDE)
    const slot = localAvailableSlots().find((s) => s.id === request.slotId)
    if (!slot) throw new Error(bookingMessages.CRENEAU_INDISPONIBLE)
    if (slot.remaining < request.participants) throw new Error(bookingMessages.COMPLET)
    const code = `VA-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
    const rows = localRead<Booking>("bookings")
    localWrite("bookings", [
      ...rows,
      {
        id: crypto.randomUUID(),
        code,
        slot_id: request.slotId,
        name: request.name.trim(),
        email: request.email.trim().toLowerCase(),
        phone: request.phone.trim() || null,
        participants: request.participants,
        status: "confirmee",
        note: null,
        created_at: new Date().toISOString(),
      },
    ])
    void refreshContent()
    return { code, startsAt: slot.starts_at }
  }
  if (!supabase) throw new Error("Les réservations ne sont pas encore ouvertes.")
  const { data, error } = await supabase.rpc("book_slot", {
    p_slot_id: request.slotId,
    p_name: request.name,
    p_email: request.email,
    p_phone: request.phone,
    p_participants: request.participants,
  })
  if (error) throw new Error(friendly(error.message))
  void refreshContent()
  const row = (data as { code: string; starts_at: string }[])[0]
  return { code: row.code, startsAt: row.starts_at }
}

export async function addLaunchAlert(launchId: string, email: string) {
  if (!EMAIL_PATTERN.test(email.trim())) throw new Error(bookingMessages.EMAIL_INVALIDE)
  if (backendMode === "local") {
    const rows = localRead<LaunchAlert>("launch_alerts")
    const normalized = email.trim().toLowerCase()
    if (!rows.some((r) => r.launch_id === launchId && r.email === normalized)) {
      localWrite("launch_alerts", [
        ...rows,
        {
          id: crypto.randomUUID(),
          launch_id: launchId,
          email: normalized,
          created_at: new Date().toISOString(),
        },
      ])
    }
    return
  }
  if (!supabase) throw new Error("Les alertes ne sont pas encore ouvertes.")
  const { error } = await supabase.rpc("add_launch_alert", {
    p_launch_id: launchId,
    p_email: email,
  })
  if (error) throw new Error(friendly(error.message))
}

export type TrackedOrder = {
  id: string
  email: string
  refund_requested_at: string | null
  order_code: string
  order_status: OrderStatus
  tracking_number?: string | null
  status_history: { status: OrderStatus; at: string }[]
  amount_cents: number
  created_at: string
  payload: {
    address: { zip?: string; city?: string }
    lines: { title: string; quantity: number }[]
    shipping: {
      title: string
      price: number
      pickup?: boolean
      relayPoint?: { id: string; name: string; city: string } | null
    }
    giftCard?: { cents: number } | null
  }
}

export async function trackOrder(reference: string, email: string): Promise<TrackedOrder | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc("track_order", {
    p_reference: reference,
    p_email: email,
  })
  if (error) throw new Error("Le suivi est momentanément indisponible.")
  return (data as TrackedOrder[])[0] ?? null
}

export type MyBooking = {
  code: string
  status: Booking["status"]
  participants: number
  starts_at: string
  title: string
  duration_min: number | null
  location: string | null
  payment_note: string | null
  slot_id?: string
  experience_id?: string
  cancel_deadline_hours?: number
  email?: string | null
}

export async function fetchMyBookings(): Promise<MyBooking[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc("my_bookings")
  if (error) throw new Error(error.message)
  return data as MyBooking[]
}

export async function trackBooking(code: string, email: string): Promise<MyBooking | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc("track_booking", { p_code: code, p_email: email })
  if (error) throw new Error(error.message)
  return (data as MyBooking[])[0] ?? null
}

export type LoyaltyRedemption = {
  id: string
  code: string
  title: string
  points: number
  status: "en_attente" | "utilisee" | "annulee"
  created_at: string
  gift_code: string | null
}

export type Loyalty = {
  points: number
  member_code: string
  history: { at: string; label: string; points: number }[]
  redemptions: LoyaltyRedemption[]
}

export async function fetchLoyalty(): Promise<Loyalty | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc("my_loyalty")
  if (error) throw new Error(error.message)
  return data as Loyalty | null
}

const loyaltyMessages: Record<string, string> = {
  POINTS_INSUFFISANTS: "Vous n’avez pas assez de points pour cette récompense.",
  RECOMPENSE_INDISPONIBLE: "Cette récompense n’est plus disponible.",
  FIDELITE_INACTIVE: "Votre carte membre VANORA arrive très bientôt.",
  CONNEXION_REQUISE: "Connectez-vous pour échanger vos points.",
}

export async function redeemReward(rewardId: string): Promise<Loyalty> {
  if (!supabase) throw new Error(loyaltyMessages.FIDELITE_INACTIVE)
  const { data, error } = await supabase.rpc("redeem_reward", { p_reward_id: rewardId })
  if (error) {
    const known = Object.keys(loyaltyMessages).find((key) => error.message.includes(key))
    throw new Error(known ? loyaltyMessages[known] : "L’échange a échoué. Merci de réessayer.")
  }
  return data as Loyalty
}

export type GiftCardRow = {
  code: string
  initial_cents: number
  balance_cents: number
  status: "active" | "desactivee"
  origin: "achat" | "recompense" | "boutique"
  recipient_name: string | null
  expires_at: string | null
  created_at: string
}

export async function fetchMyGiftCards(): Promise<GiftCardRow[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc("my_gift_cards")
  if (error) throw new Error(error.message)
  return data as GiftCardRow[]
}

export async function fetchGiftCardForCheckout(checkoutId: string, email: string): Promise<GiftCardRow | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc("gift_card_for_checkout", {
    p_checkout: checkoutId,
    p_email: email,
  })
  if (error) throw new Error(error.message)
  return (data as GiftCardRow[])[0] ?? null
}

export async function lookupGiftCard(
  code: string,
): Promise<{ code: string; balance_cents: number; expires_at: string | null } | null> {
  if (!supabase) throw new Error("La vérification n’est pas disponible pour le moment.")
  const { data, error } = await supabase.rpc("gift_card_lookup", { p_code: code })
  if (error) throw new Error("La vérification a échoué. Merci de réessayer.")
  return data[0] ?? null
}

// Identifiant du client connecté, transmis au paiement Shopify pour retrouver sa commande ensuite
export async function currentUserId(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

export async function fetchMyOrders(): Promise<TrackedOrder[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc("my_orders")
  if (error) throw new Error(error.message)
  return data as TrackedOrder[]
}

export async function requestRefund(orderId: string, email: string) {
  if (!supabase) throw new Error("Cette demande n’est pas disponible pour le moment.")
  const { data, error } = await supabase.rpc("request_refund", {
    p_order_id: orderId,
    p_email: email,
  })
  if (error) throw new Error("La demande n’a pas pu être enregistrée. Merci de réessayer.")
  return data as string
}

// Fonctions serveur : les messages d'erreur destinés au client viennent du serveur
export async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Le paiement n’est pas disponible pour le moment.")
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    const response = (error as { context?: Response }).context
    const detail = await response?.json?.().catch(() => null)
    throw new Error(detail?.error ?? "Connexion impossible. Merci de réessayer.")
  }
  return data as T
}

export async function fetchMyLaunchAlerts(): Promise<string[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc("my_launch_alerts")
  if (error) throw new Error(error.message)
  return data as string[]
}

export async function removeLaunchAlert(launchId: string) {
  if (!supabase) return
  const { error } = await supabase.rpc("remove_launch_alert", { p_launch_id: launchId })
  if (error) throw new Error("Le retrait a échoué. Merci de réessayer.")
}

// --- Cercle VIP
export type VipStatus = {
  vip: boolean
  source: "manuel" | "automatique" | null
  spent_cents: number
  threshold_cents: number | null
}
export type EventTicket = {
  id: string
  code: string
  event_id: string
  title: string
  starts_at: string | null
  location: string | null
  quantity: number
  amount_cents: number
  total_cents: number
  status: "en_attente" | "reserve" | "paye" | "annule"
  created_at: string
}

const vipMessages: Record<string, string> = {
  VIP_REQUIS: "Ce rendez-vous est réservé aux membres du Cercle VANORA.",
  COMPLET: "Il ne reste plus assez de places pour ce rendez-vous.",
  TROP_DE_PLACES: "Ce nombre de places dépasse la limite par réservation.",
  EVENEMENT_INDISPONIBLE: "Ce rendez-vous n’est plus ouvert à la réservation.",
  BILLET_PAYANT: "Ce rendez-vous se règle par paiement.",
  ANNULATION_IMPOSSIBLE: "Cette place ne peut plus être annulée dans l’app. Contactez VANORA.",
  CONNEXION_REQUISE: "Connectez-vous pour continuer.",
  DEJA_MEMBRE: "Vous faites déjà partie du Cercle.",
  DEMANDE_DEJA_ENVOYEE: "Votre demande est déjà entre les mains de VANORA.",
}
const vipError = (message: string) =>
  vipMessages[Object.keys(vipMessages).find((k) => message.includes(k)) ?? ""] ??
  "Une erreur est survenue. Merci de réessayer."

// Demande d'accès au Cercle (supabase/026_demande_cercle.sql) : transmise à l'équipe, qui répond dans les notifications.
// L'appareil retient qu'elle est partie, pour ne pas la proposer deux fois.
const VIP_REQUEST_KEY = "vanora.vip.request"
// Vrai si ce compte (et non un autre client du même téléphone) a fait sa demande depuis moins de 30 jours,
// le délai après lequel le serveur en accepte une nouvelle
export const vipRequestSent = (who: string) => {
  try {
    const saved = JSON.parse(localStorage.getItem(VIP_REQUEST_KEY) ?? "null") as { who?: string; at?: string } | null
    if (!saved?.at || saved.who !== who) return false
    return Date.now() - new Date(saved.at).getTime() < 30 * 24 * 3600 * 1000
  } catch {
    return false
  }
}
export async function requestVipAccess(who: string, message = "") {
  if (backendMode !== "local") {
    if (!supabase) throw new Error("Cette demande n’est pas disponible pour le moment.")
    const { error } = await supabase.rpc("request_vip_access", { p_message: message })
    if (error && !error.message.includes("DEMANDE_DEJA_ENVOYEE")) throw new Error(vipError(error.message))
  }
  try {
    localStorage.setItem(VIP_REQUEST_KEY, JSON.stringify({ who, at: new Date().toISOString() }))
  } catch {
    // Stockage indisponible : la demande est partie, elle sera simplement reproposée
  }
}

// --- Mode local : statut de membre et invitations gardés sur cet appareil, pour essayer le parcours
const LOCAL_VIP_KEY = "vanora.dev.vip"
const LOCAL_TICKETS_KEY = "vanora.dev.event_tickets"
export const localVip = {
  get: () => backendMode === "local" && localStorage.getItem(LOCAL_VIP_KEY) === "1",
  set: (on: boolean) => (on ? localStorage.setItem(LOCAL_VIP_KEY, "1") : localStorage.removeItem(LOCAL_VIP_KEY)),
}
function localTickets(): EventTicket[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_TICKETS_KEY) ?? "[]")
  } catch {
    return []
  }
}
const localSeatsTaken = (eventId: string) =>
  localTickets()
    .filter((t) => t.event_id === eventId && t.status !== "annule")
    .reduce((n, t) => n + t.quantity, 0)

export async function fetchMyVip(): Promise<VipStatus | null> {
  if (backendMode === "local")
    return { vip: localVip.get(), source: localVip.get() ? "manuel" : null, spent_cents: 0, threshold_cents: null }
  if (!supabase) return null
  const { data, error } = await supabase.rpc("my_vip")
  if (error) throw new Error(error.message)
  return data as VipStatus | null
}

export async function fetchMyTickets(): Promise<EventTicket[]> {
  if (backendMode === "local") return localTickets().filter((t) => t.status !== "annule")
  if (!supabase) return []
  const { data, error } = await supabase.rpc("my_event_tickets")
  if (error) throw new Error(error.message)
  return data as EventTicket[]
}

export async function fetchEventAvailability(): Promise<Record<string, number | null>> {
  if (backendMode === "local")
    return Object.fromEntries(
      localRead<VipEvent>("vip_events").map((e) => [
        e.id,
        e.capacity == null ? null : Math.max(e.capacity - localSeatsTaken(e.id), 0),
      ]),
    )
  if (!supabase) return {}
  const { data, error } = await supabase.rpc("vip_event_availability")
  if (error) return {}
  return Object.fromEntries((data as { event_id: string; remaining: number | null }[]).map((r) => [r.event_id, r.remaining]))
}

export async function fetchVipTeaser(): Promise<number> {
  if (!supabase) return 0
  const { data } = await supabase.rpc("vip_events_teaser")
  return Number(data ?? 0)
}

export async function bookVipEvent(eventId: string, quantity: number): Promise<string> {
  if (backendMode === "local") {
    const event = localRead<VipEvent>("vip_events").find((e) => e.id === eventId)
    if (!localVip.get()) throw new Error(vipMessages.VIP_REQUIS)
    if (!event || event.booking_open === false) throw new Error(vipMessages.EVENEMENT_INDISPONIBLE)
    if (event.capacity != null && localSeatsTaken(eventId) + quantity > event.capacity) throw new Error(vipMessages.COMPLET)
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("")
    const total = Math.round(Number(event.price ?? 0) * 100) * quantity
    const ticket: EventTicket = {
      id: crypto.randomUUID(),
      code,
      event_id: eventId,
      title: event.title,
      starts_at: event.starts_at ?? null,
      location: event.location ?? null,
      quantity,
      amount_cents: 0,
      total_cents: total,
      status: "reserve",
      created_at: new Date().toISOString(),
    }
    localStorage.setItem(LOCAL_TICKETS_KEY, JSON.stringify([...localTickets(), ticket]))
    return code
  }
  if (!supabase) throw new Error(vipMessages.CONNEXION_REQUISE)
  const { data, error } = await supabase.rpc("book_vip_event", { p_event: eventId, p_quantity: quantity })
  if (error) throw new Error(vipError(error.message))
  return data as string
}

export async function cancelVipTicket(id: string) {
  if (backendMode === "local") {
    localStorage.setItem(
      LOCAL_TICKETS_KEY,
      JSON.stringify(localTickets().map((t) => (t.id === id ? { ...t, status: "annule" } : t))),
    )
    return
  }
  if (!supabase) return
  const { error } = await supabase.rpc("cancel_vip_ticket", { p_id: id })
  if (error) throw new Error(vipError(error.message))
}

export async function cancelBookingByClient(code: string, email: string) {
  if (!supabase) throw new Error(bookingMessages.CRENEAU_INDISPONIBLE)
  const { error } = await supabase.rpc("cancel_booking", { p_code: code, p_email: email })
  if (error) throw new Error(friendly(error.message))
}

export async function rescheduleBookingByClient(code: string, email: string, slotId: string) {
  if (!supabase) throw new Error(bookingMessages.CRENEAU_INDISPONIBLE)
  const { error } = await supabase.rpc("reschedule_booking", { p_code: code, p_email: email, p_slot: slotId })
  if (error) throw new Error(friendly(error.message))
}

export async function fetchMyStockAlerts(): Promise<string[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from("stock_alerts").select("handle")
  if (error) throw new Error(error.message)
  return (data as { handle: string }[]).map((r) => r.handle)
}

export async function setStockAlert(userId: string, handle: string, title: string, on: boolean) {
  if (!supabase) return
  const { error } = on
    ? await supabase.from("stock_alerts").upsert({ user_id: userId, handle, title }, { ignoreDuplicates: true })
    : await supabase.from("stock_alerts").delete().eq("user_id", userId).eq("handle", handle)
  if (error) throw new Error("L’alerte n’a pas pu être enregistrée. Merci de réessayer.")
}

export async function requestFavor(message: string, products: { handle: string; title: string }[]) {
  if (!supabase) throw new Error("Cette demande n’est pas disponible pour le moment.")
  const { error } = await supabase.rpc("request_favor", { p_message: message, p_products: products })
  if (error) throw new Error(friendly(error.message))
}

// --- Notifications : un fil par client, un fil partagé par l'équipe
export type NotificationRow = {
  id: string
  audience: "client" | "admin" | "vendeur"
  user_id: string | null
  category: "commande" | "remboursement" | "reservation" | "fidelite" | "carte_cadeau" | "sortie" | "message" | "promotion" | "faveur" | "vip"
  title: string
  body: string | null
  target: string | null
  read_at: string | null
  created_at: string
}

export async function fetchNotifications(audience: NotificationRow["audience"]): Promise<NotificationRow[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("audience", audience)
    .order("created_at", { ascending: false })
    .limit(200)
  if (error) throw new Error(error.message)
  return data as NotificationRow[]
}

export async function readNotifications(audience: NotificationRow["audience"], ids: string[] | null) {
  if (!supabase) return
  const { error } = await supabase.rpc("read_notifications", { p_audience: audience, p_ids: ids })
  if (error) throw new Error(error.message)
}

export async function deleteNotification(id: string) {
  if (!supabase) return
  const { error } = await supabase.rpc("delete_notification", { p_id: id })
  if (error) throw new Error(error.message)
}

// Prévient dès qu'une notification arrive ; la base ne transmet que ce que le compte a le droit de lire
export function watchNotifications(name: string, onChange: (row: NotificationRow) => void) {
  if (!supabase || demoMode) return () => undefined
  const client = supabase
  const channel = client
    .channel(`notifications-${name}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (payload) => {
      onChange(payload.new as NotificationRow)
    })
    .subscribe()
  return () => {
    void client.removeChannel(channel)
  }
}

// --- Administration : la base refuse elle-même tout accès à un compte non administrateur
const adminMessages: Record<string, string> = {
  SOLDE_INSUFFISANT: "Le solde de la carte ne peut pas devenir négatif.",
  AJUSTEMENT_INVALIDE: "Indiquez un montant et un motif.",
  MONTANT_INVALIDE: "Indiquez un montant valide.",
  RECOMPENSE_DEJA_TRAITEE: "Cette récompense a déjà été traitée.",
  ACCES_REFUSE: "Ce compte n’a pas accès à l’administration.",
  COMPTE_INTROUVABLE: "Aucun compte avec cet e-mail : la personne doit d’abord créer son compte dans l’app.",
  RETRAIT_DE_SOI: "Vous ne pouvez pas vous retirer vous-même de l’équipe.",
  COMPLET: "Ce créneau n’a plus assez de places.",
  CRENEAU_INDISPONIBLE: "Ce créneau n’existe plus.",
  RESERVATION_INVALIDE: "Indiquez au moins un nom et un nombre de personnes.",
  MESSAGE_INVALIDE: "Indiquez au moins un titre.",
}

async function adminCall<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Dans l’aperçu, cette rubrique reste vide : elle se remplit dans l’app, avec les vrais clients.")
  const { data, error } = await supabase.rpc(name, args)
  if (error) {
    const known = Object.keys(adminMessages).find((key) => error.message.includes(key))
    throw new Error(known ? adminMessages[known] : error.message)
  }
  return data as T
}

export type AdminGiftCard = GiftCardRow & {
  id: string
  buyer_email: string | null
  message: string | null
  note: string | null
}
export type GiftCardMovement = {
  id: string
  gift_card_id: string
  amount_cents: number
  kind: "emission" | "utilisation" | "liberation" | "ajustement"
  checkout_id: string | null
  note: string | null
  created_at: string
}
export type AdminRedemption = LoyaltyRedemption & { user_id: string }
export type AdminMember = Loyalty & {
  user_id: string
  email: string
  first_name: string | null
  last_name: string | null
}

export type AdminCustomer = {
  user_id: string
  email: string
  first_name: string | null
  last_name: string | null
  phone: string | null
  created_at: string
  orders: number
  spent_cents: number
  points: number
  member_code: string
  is_admin: boolean
  is_vip?: boolean
  vip_source?: "manuel" | "automatique" | null
}
export type TeamMember = { user_id: string; email: string; created_at: string; is_me: boolean }

export const adminCreateBooking = (input: {
  slotId: string
  name: string
  email: string
  phone: string
  participants: number
  note: string
  source: "telephone" | "boutique"
}) =>
  adminCall<string>("admin_create_booking", {
    p_slot: input.slotId,
    p_name: input.name,
    p_email: input.email,
    p_phone: input.phone,
    p_participants: input.participants,
    p_note: input.note,
    p_source: input.source,
  })
export const adminMoveBooking = (id: string, slotId: string) =>
  adminCall<void>("admin_move_booking", { p_id: id, p_slot: slotId })
export const adminNotifyRestock = (handle: string) => adminCall<number>("admin_notify_restock", { p_handle: handle })
export const adminSetVip = (userId: string, status: "vip" | "non_vip" | null) =>
  adminCall<void>("admin_set_vip", { p_user: userId, p_status: status })
export const adminAnswerFavor = (id: string, reply: string) =>
  adminCall<void>("admin_answer_favor", { p_id: id, p_reply: reply })
export const adminSendMessage = (userId: string, title: string, body: string) =>
  adminCall<void>("admin_send_message", { p_user: userId, p_title: title, p_body: body })
export const adminNotifyLaunch = (launchId: string) =>
  adminCall<number>("admin_notify_launch", { p_launch_id: launchId })

export const adminCustomers = (search: string) =>
  adminCall<AdminCustomer[]>("admin_customers", { p_search: search })
export const adminTeam = () => adminCall<TeamMember[]>("admin_team", {})
export const adminAddAdmin = (email: string) => adminCall<void>("admin_add_admin", { p_email: email })
export const adminRemoveAdmin = (userId: string) => adminCall<void>("admin_remove_admin", { p_user: userId })

export const adminIssueGiftCard = (cents: number, note: string) =>
  adminCall<string>("admin_issue_gift_card", { p_cents: cents, p_note: note })
export const adminAdjustGiftCard = (id: string, cents: number, note: string) =>
  adminCall<void>("admin_adjust_gift_card", { p_id: id, p_cents: cents, p_note: note })
export const adminSetGiftCardStatus = (id: string, status: GiftCardRow["status"]) =>
  adminCall<void>("admin_set_gift_card_status", { p_id: id, p_status: status })
export const adminFindMember = (query: string) =>
  adminCall<AdminMember | null>("admin_loyalty_member", { p_query: query })
export const adminAdjustPoints = (userId: string, points: number, note: string) =>
  adminCall<void>("admin_adjust_points", { p_user: userId, p_points: points, p_note: note })
export const adminSetRedemptionStatus = (id: string, status: "utilisee" | "annulee") =>
  adminCall<void>("admin_set_redemption_status", { p_id: id, p_status: status })

export type AdminSession = { email: string } | null

export async function adminSession(): Promise<AdminSession> {
  if (backendMode === "local") return { email: "mode développement" }
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) return null
  const { data: admin } = await supabase
    .from("admins")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle()
  return admin ? { email: user.email ?? "" } : null
}

export async function adminSignIn(email: string, password: string): Promise<AdminSession> {
  if (!supabase) return adminSession()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new Error("E-mail ou mot de passe incorrect.")
  const session = await adminSession()
  if (!session) {
    await supabase.auth.signOut()
    throw new Error("Ce compte n’a pas accès à l’administration.")
  }
  return session
}

export async function adminSignOut() {
  await supabase?.auth.signOut()
}

export async function adminList<T>(table: TableName): Promise<T[]> {
  if (backendMode === "local") return localRead<T>(table)
  const { data, error } = await supabase!.from(table).select("*")
  if (error) throw new Error(error.message)
  return data as T[]
}

// Colonne qui identifie une ligne : la plupart des tables ont un « id », les réglages par produit,
// maison, visuel ou créateur se retrouvent par leur clé propre
const rowKey = (table: TableName) =>
  table === "product_overrides" || table === "maison_overrides" || table === "product_promotions"
    ? "handle"
    : table === "visual_overrides"
      ? "key"
      : table === "creator_overrides"
        ? "name"
        : "id"

// Change quelques champs d'une ligne existante, sans toucher aux autres
export async function adminPatch(table: TableName, id: string, patch: Row) {
  if (backendMode === "local") return adminSave(table, { ...patch, id })
  const { data, error } = await supabase!.from(table).update(patch).eq("id", id).select("id")
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error("Cet élément n’existe plus, ou votre compte ne peut pas le modifier.")
  await refreshContent()
}

export async function adminSave(table: TableName, row: Row) {
  if (backendMode === "local") {
    const rows = localRead<Row>(table)
    const key = rowKey(table) as keyof Row
    const next = key === "id" ? { ...row, id: row.id ?? crypto.randomUUID() } : row
    const exists = rows.some((r) => r[key] === next[key])
    localWrite(table, exists ? rows.map((r) => (r[key] === next[key] ? { ...r, ...next } : r)) : [...rows, next])
  } else {
    // Les réglages tiennent sur une seule ligne, créée à l'installation : on la modifie seulement
    const { error } =
      table === "settings"
        ? await supabase!.from(table).update(row).eq("id", 1)
        : table === "checkouts"
          ? await supabase!.from(table).update(row).eq("id", row.id!)
          : await supabase!.from(table).upsert(row)
    if (error) throw new Error(error.message)
  }
  await refreshContent()
}

export async function adminInsertMany(table: TableName, rows: Row[]) {
  if (backendMode === "local") {
    localWrite(table, [...localRead<Row>(table), ...rows.map((r) => ({ ...r, id: crypto.randomUUID() }))])
  } else {
    const { error } = await supabase!.from(table).insert(rows)
    if (error) throw new Error(error.message)
  }
  await refreshContent()
}

export async function adminRemove(table: TableName, id: string) {
  if (backendMode === "local") {
    if (table === "slots" && localRead<Booking>("bookings").some((b) => b.slot_id === id)) {
      throw new Error("Ce créneau a des réservations : fermez-le plutôt que de le supprimer.")
    }
    localWrite(table, localRead<Row>(table).filter((r) => r.id !== id))
  } else {
    const key = table === "product_promotions" ? "handle" : table === "visual_overrides" ? "key" : "id"
    const { error } = await supabase!.from(table).delete().eq(key, id)
    if (error) {
      throw new Error(
        error.code === "23503" || error.code === "23001"
          ? "Cet élément a des réservations : fermez-le plutôt que de le supprimer."
          : error.message,
      )
    }
  }
  await refreshContent()
}

// Promotions : la fonction serveur prévient Shopify, puis enregistre. L'app n'affiche que ce que Shopify applique.
type PromotionDraft = Omit<ShopPromotion, "id"> & { id?: string }
const overlap = (a: PromotionDraft, b: PromotionDraft) =>
  (a.everything || b.everything || a.variants.some((v) => b.variants.includes(v))) &&
  a.starts_at < (b.ends_at ?? "9") && b.starts_at < (a.ends_at ?? "9")
export async function savePromotion(draft: PromotionDraft) {
  if (backendMode === "local") {
    const other = localRead<ShopPromotion>("promotions").find((p) => p.id !== draft.id && p.active && draft.active && overlap(p, draft))
    await adminSave("promotions", { ...draft, active: draft.active && !other })
    if (other) throw new Error(`Un de ces articles est déjà dans la promotion « ${other.title} » aux mêmes dates. Elle est enregistrée, mais arrêtée.`)
    return
  }
  await invokeFunction("promotions", { action: "enregistrer", ...draft }).finally(refreshContent)
}
export async function setPromotion(promotion: ShopPromotion, active: boolean) {
  if (backendMode === "local") return savePromotion({ ...promotion, active })
  await invokeFunction("promotions", { action: active ? "lancer" : "arreter", id: promotion.id }).finally(refreshContent)
}
export async function removePromotion(id: string) {
  if (backendMode === "local") return adminRemove("promotions", id)
  await invokeFunction("promotions", { action: "supprimer", id }).finally(refreshContent)
}

export async function adminUpload(file: File): Promise<string> {
  if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
    throw new Error("Merci de choisir une image ou une vidéo.")
  }
  if (file.size > 50_000_000) throw new Error("Ce fichier dépasse 50 Mo. Merci de le compresser.")
  if (backendMode === "local") {
    if (file.size > 1_500_000) throw new Error("Image trop lourde pour le mode local (1,5 Mo).")
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error("Lecture de l’image impossible."))
      reader.readAsDataURL(file)
    })
  }
  if (demoMode) throw new Error("L’envoi de fichiers n’est pas disponible en démonstration.")
  const path = `${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9.]+/g, "-")}`
  const { error } = await supabase!.storage.from("media").upload(path, file)
  if (error) throw new Error(error.message)
  return supabase!.storage.from("media").getPublicUrl(path).data.publicUrl
}

// --- Liste d'attente d'un événement complet
export async function onEventWaitlist(eventId: string): Promise<boolean> {
  if (!supabase) return false
  const { data: session } = await supabase.auth.getSession()
  if (!session.session) return false
  const { data } = await supabase.from("event_waitlist").select("event_id").eq("event_id", eventId).eq("user_id", session.session.user.id).maybeSingle()
  return Boolean(data)
}
export async function joinEventWaitlist(eventId: string, join: boolean): Promise<boolean> {
  if (!supabase) throw new Error("La liste d’attente n’est pas disponible pour le moment.")
  const { data, error } = await supabase.rpc("join_event_waitlist", { p_event: eventId, p_join: join })
  if (error) throw new Error("L’inscription n’a pas abouti. Merci de réessayer.")
  return Boolean(data)
}
