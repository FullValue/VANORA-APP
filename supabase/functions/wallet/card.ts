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

export async function loadCard(db: SupabaseClient, pass: PassRow): Promise<Card> {
  const { data, error } = await db.rpc("wallet_card_data", { p_user: pass.user_id })
  if (error || !data) throw new Error(`Carte illisible : ${error?.message ?? "client introuvable"}`)
  return {
    serial: pass.serial,
    authToken: pass.auth_token,
    userId: pass.user_id,
    points: Number(data.points ?? 0),
    memberCode: data.member_code,
    vip: Boolean(data.vip),
    name: data.name ? String(data.name).toUpperCase() : null,
    nextReward: data.next_reward
      ? { title: data.next_reward.title, points: Number(data.next_reward.points) }
      : null,
    updatedAt: pass.updated_at,
  }
}
