// Espace vendeur : tout passe par les fonctions « seller_… » de la base, qui vérifient le rôle à chaque appel.
import { demoMode } from "../commerce/demoMode"
import { adminSession, invokeFunction, supabase, type OrderStatus } from "./index"

export type Role = "client" | "vendeur" | "admin"

export type SellerLine = {
  key: string
  title: string
  quantity: number
  variant: string | null
  checked_by: string | null
}
export type StaffAction =
  | "preparation" | "prete" | "expediee" | "remise" | "livree" | "annulee" | "retour" | "achat" | "carte_cadeau"
export type SellerOrder = {
  id: string
  code: string
  created_at: string
  status: OrderStatus
  amount_cents: number
  pickup: boolean
  shipping: string | null
  relay: { id: string; name: string; address1: string; zip: string; city: string } | null
  customer: string
  address: {
    address1: string | null
    address2: string | null
    zip: string | null
    city: string | null
    country: string | null
    phone: string | null
  } | null
  tracking: string | null
  refund_requested: boolean
  lines: SellerLine[]
  last: { action: StaffAction; actor: string; at: string } | null
}
export type SellerOrders = { a_preparer: SellerOrder[]; pretes: SellerOrder[]; terminees: SellerOrder[] }

type LastUse = { at: string; amount_cents: number } | null
export type ScannedGift = {
  type: "carte_cadeau"
  ending: string
  balance_cents: number
  initial_cents: number
  expires_at: string | null
  state: "valable" | "expiree" | "desactivee" | "epuisee"
  last: LastUse
  debited_cents?: number
}
export type ScannedMember = {
  type: "membre"
  first_name: string
  initial: string
  points: number
  mine: boolean
  enabled: boolean
  max_cents: number
  last: LastUse
}
export type Scanned = ScannedGift | ScannedMember | { type: "inconnue" | "qr_expire" | "trop_d_essais" }
export type Purchase = { amount_cents: number; points: number; pending: boolean; total: number; saving_cents?: number }
// Avantages du Cercle utilisables en boutique ; les codes ne quittent jamais le serveur
export type Benefits = {
  open: boolean
  tier?: "bronze" | "silver" | "vip"
  min_cents?: number
  vouchers?: { id: string; value_cents: number; expires_at: string }[]
  birthday?: { id: string; rate: number; expires_at: string } | null
}
export type BenefitUse = { kind: "bon" | "anniversaire"; id: string }

export type HistoryRow = {
  id: number
  at: string
  actor: string
  action: StaffAction
  order_code: string | null
  amount_cents: number | null
  points: number | null
  detail: string | null
  mine: boolean
}
export type StaffMember = {
  user_id: string
  email: string
  name: string | null
  role: "vendeur" | "admin"
  created_at: string
  is_me: boolean
}
export type StockLevels = { tracked: boolean; variants: { id: string; title: string; quantity: number }[] }

const messages: Record<string, string> = {
  ACCES_REFUSE: "Votre accès vendeur n’est plus actif. Voyez avec un administrateur.",
  COMMANDE_INTROUVABLE: "Cette commande n’existe plus.",
  COMMANDE_INCOMPLETE: "Cochez d’abord tous les articles.",
  ETAT_CHANGE: "Un collègue vient de faire avancer cette commande. Elle a été mise à jour.",
  ARTICLE_CHANGE: "Les articles de cette commande ont changé. Vérifiez la liste.",
  CARTE_INSUFFISANTE: "Rien n’a été débité : le solde a changé ou la carte n’est plus valable. Scannez-la à nouveau.",
  CARTE_INCONNUE: "Cette carte n’est plus reconnue. Demandez au client de rouvrir sa carte, puis scannez à nouveau.",
  MONTANT_INVALIDE: "Indiquez un montant valable.",
  MONTANT_TROP_ELEVE: "Ce montant dépasse le maximum autorisé pour un achat.",
  MONTANT_TROP_FAIBLE: "Ce montant ne rapporte aucun point.",
  PROPRE_CARTE: "Vous ne pouvez pas ajouter de points sur votre propre carte.",
  POINTS_BOUTIQUE_INACTIFS: "Les points en boutique ne sont pas encore activés par VANORA.",
  MINIMUM_NON_ATTEINT: "Le minimum d’achat du bon n’est pas atteint.",
  AVANTAGE_INDISPONIBLE: "Cet avantage n’est plus disponible. Scannez la carte à nouveau.",
  AVANTAGE_DEJA_UTILISE: "Cet avantage vient d’être utilisé en ligne. Enregistrez l’achat sans avantage.",
  AVANTAGE_SUSPENDU: "Shopify ne répond pas : l’avantage ne peut pas être utilisé pour l’instant. Rien n’a été enregistré.",
  OPERATION_INVALIDE: "Cette opération n’est plus valable. Scannez la carte à nouveau.",
  RETRAIT_DE_SOI: "Vous ne pouvez pas changer votre propre accès.",
  COMPTE_INTROUVABLE: "Ce compte n’existe plus.",
}

// Réponse perdue : l'action a peut-être eu lieu. L'écran doit le dire, et ne jamais la renvoyer tout seul.
export class LostReply extends Error {}

async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new Error("L’espace vendeur n’est pas relié à sa base.")
  const stop = new AbortController()
  const timer = window.setTimeout(() => stop.abort(), 15000)
  try {
    const { data, error } = await supabase.rpc(name, args).abortSignal(stop.signal)
    if (error) {
      const known = Object.keys(messages).find((key) => error.message.includes(key))
      if (known) throw new Error(messages[known])
      throw new LostReply("Connexion interrompue. Vérifiez le réseau, puis réessayez.")
    }
    return data as T
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchRole(): Promise<Role> {
  if (!supabase || demoMode) return "client"
  const { data, error } = await supabase.rpc("my_role")
  if (!error) return data as Role
  // Base pas encore à jour : seul l'administrateur existe
  return (await adminSession()) ? "admin" : "client"
}

export const sellerOrders = () => call<SellerOrders>("seller_orders")
export const sellerCheckLine = (order: string, line: string, done: boolean) =>
  call<SellerOrder>("seller_check_line", { p_order: order, p_line: line, p_done: done })
export const sellerAdvance = (order: string, from: OrderStatus, tracking?: string) =>
  call<SellerOrder & { changed: boolean }>("seller_advance", {
    p_order: order, p_from: from, p_tracking: tracking?.trim() || null,
  })
export const sellerStepBack = (order: string, from: OrderStatus) =>
  call<SellerOrder>("seller_step_back", { p_order: order, p_from: from })
export const sellerSendTracking = (order: string) => invokeFunction("notify", { action: "shipped", checkoutId: order })

export const sellerScan = (code: string) => call<Scanned>("seller_scan", { p_code: code })
export const sellerGiftDebit = (key: string, code: string, cents: number) =>
  call<ScannedGift>("seller_gift_debit", { p_key: key, p_code: code, p_cents: cents })
export const sellerPurchase = (key: string, code: string, cents: number) =>
  call<Purchase>("seller_purchase", { p_key: key, p_code: code, p_cents: cents })

// Les articles en promotion rapportent-ils aussi des points ? Règle commune, réglée dans l'administration
export const publicPointsRule = () => call<boolean>("cercle_public_points")
export const sellerBenefits = (code: string) => call<Benefits>("seller_benefits", { p_code: code })
// Passe par le serveur, qui coupe le code dans Shopify avant d'enregistrer l'achat
export async function sellerBenefitPurchase(key: string, code: string, cents: number, use: BenefitUse): Promise<Purchase> {
  if (!supabase) throw new Error("L’espace vendeur n’est pas relié à sa base.")
  const lost = () => new LostReply("Connexion interrompue. Vérifiez le réseau, puis réessayez.")
  const { data, error } = await Promise.race([
    supabase.functions.invoke("cercle", { body: { action: "boutique", key, code, cents, kind: use.kind, benefit: use.id } }),
    new Promise<never>((_, reject) => window.setTimeout(() => reject(lost()), 25000)),
  ])
  if (!error) return data as Purchase
  const detail = await (error as { context?: Response }).context?.json?.().catch(() => null)
  const known = detail?.code && messages[detail.code as string]
  if (known) throw new Error(known)
  throw lost()
}

export const sellerHistory = (before: number | null) => call<HistoryRow[]>("seller_history", { p_before: before })
export const sellerStock = (handle: string) => invokeFunction<StockLevels>("stock", { handle })

export const adminStaff = () => call<StaffMember[]>("admin_staff")
export const adminSetRole = (userId: string, role: Role) => call<void>("admin_set_role", { p_user: userId, p_role: role })
