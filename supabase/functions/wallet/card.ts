// Contenu d'une carte de fidélité, commun à Apple Wallet et Google Wallet.
// Tout vient de la base : solde, récompenses et apparence réglés dans l'admin.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2"

export type Card = {
  serial: string
  authToken: string
  userId: string
  points: number
  memberCode: string
  vip: boolean
  name: string | null
  nextReward: { title: string; points: number } | null
  updatedAt: string
  // Le Cercle V2 : statut, jauge vers le prochain bon et bon à utiliser ; null tant qu'il n'est pas en service
  cercle: { tier: "bronze" | "silver" | "vip"; name: string | null; points: number; goal: number; reward: string; voucher: string | null } | null
}

export type Look = {
  organization: string
  background: string
  foreground: string
  label: string
  darkBackground: boolean
  back: { label: string; value: string }[]
}

export type PassRow = { serial: string; user_id: string; auth_token: string; updated_at: string }

// Couleurs de l'icône de l'app : marbre crème et brun VANORA
const DEFAULTS = { background: "#F3ECE2", foreground: "#2B241D", label: "#8A6F52" }

const hex = (v: unknown, fallback: string) =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : fallback

const isDark = (h: string) => {
  const n = parseInt(h.slice(1), 16)
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)
  return lum < 140
}

export async function loadLook(db: SupabaseClient): Promise<Look & { enabled: boolean }> {
  const { data: s } = await db.from("settings").select("*").eq("id", 1).maybeSingle()
  const background = hex(s?.wallet_background, DEFAULTS.background)
  const back: Look["back"] = []
  if (s?.wallet_back_text) back.push({ label: "À SAVOIR", value: s.wallet_back_text })
  if (s?.loyalty_intro) back.push({ label: "LE PROGRAMME", value: s.loyalty_intro })
  const shop = [s?.shop_name, s?.address].filter(Boolean).join("\n")
  if (shop) back.push({ label: "LA BOUTIQUE", value: shop })
  if (s?.opening_hours) back.push({ label: "HORAIRES", value: s.opening_hours })
  if (s?.phone) back.push({ label: "TÉLÉPHONE", value: s.phone })
  if (s?.email) back.push({ label: "E-MAIL", value: s.email })
  back.push({ label: "SITE", value: "https://vanora-parfums.com" })
  return {
    enabled: Boolean(s?.loyalty_enabled && s?.wallet_enabled),
    organization: s?.shop_name || "VANORA",
    background,
    foreground: hex(s?.wallet_foreground, isDark(background) ? "#F6EFE4" : DEFAULTS.foreground),
    label: hex(s?.wallet_label, isDark(background) ? "#C9B08A" : DEFAULTS.label),
    darkBackground: isDark(background),
    back,
  }
}

// Crée la carte du client à la première demande, puis renvoie toujours la même
export async function ensurePass(db: SupabaseClient, userId: string): Promise<PassRow> {
  const { data: found } = await db.from("wallet_passes").select("*").eq("user_id", userId).maybeSingle()
  if (found) return found as PassRow
  const { data, error } = await db.from("wallet_passes").insert({ user_id: userId }).select("*").single()
  if (error) {
    // Deux demandes en même temps : la seconde relit celle créée par la première
    const { data: again } = await db.from("wallet_passes").select("*").eq("user_id", userId).single()
    return again as PassRow
  }
  return data as PassRow
}

const euros = (cents: number) =>
  `${(cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}\u00a0€`

async function loadCercle(db: SupabaseClient, userId: string): Promise<Card["cercle"]> {
  const { data: rules } = await db.from("cercle_rules").select("*").eq("id", 1).maybeSingle()
  if (!rules?.enabled) return null
  const [level, tier, member, vouchers] = await Promise.all([
    // Palier ajouté par l'équipe : son nom et son bon. Absent avant 039, la carte garde alors les montants du statut
    db.rpc("cercle_level", { p_user: userId }),
    db.rpc("cercle_tier", { p_user: userId }),
    db.from("cercle_members").select("voucher_cents").eq("user_id", userId).maybeSingle(),
    db.from("cercle_vouchers").select("value_cents").eq("user_id", userId).eq("status", "disponible")
      .gt("expires_at", new Date().toISOString()).order("expires_at").limit(1),
  ])
  const failed = tier.error ?? member.error ?? vouchers.error
  if (failed) throw new Error(`Cercle illisible : ${failed.message}`)
  const t = tier.data as "bronze" | "silver" | "vip"
  const ready = vouchers.data?.[0]?.value_cents
  return {
    tier: t,
    points: Math.floor(Number(member.data?.voucher_cents ?? 0) / 100),
    goal: Math.round(Number(rules.tranche_cents) / 100),
    name: level.data?.step ? String(level.data.name) : null,
    reward: `Bon de ${euros(Number(level.data?.voucher_cents ?? rules[`voucher_${t}_cents`]))}`,
    voucher: ready ? euros(Number(ready)) : null,
  }
}

export async function loadCard(db: SupabaseClient, pass: PassRow): Promise<Card> {
  const [{ data, error }, cercle] = await Promise.all([
    db.rpc("wallet_card_data", { p_user: pass.user_id }),
    loadCercle(db, pass.user_id),
  ])
  if (error || !data) throw new Error(`Carte illisible : ${error?.message ?? "client introuvable"}`)
  return {
    serial: pass.serial,
    authToken: pass.auth_token,
    userId: pass.user_id,
    points: cercle?.points ?? Number(data.points ?? 0),
    memberCode: data.member_code,
    vip: cercle ? cercle.tier === "vip" : Boolean(data.vip),
    cercle,
    name: data.name ? (cercle ? String(data.name) : String(data.name).toUpperCase()) : null,
    nextReward: cercle
      ? { title: cercle.reward, points: cercle.goal }
      : data.next_reward
      ? { title: data.next_reward.title, points: Number(data.next_reward.points) }
      : null,
    updatedAt: pass.updated_at,
  }
}
