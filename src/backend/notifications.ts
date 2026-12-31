// Envois ciblés et flows : lecture et écriture pour l'administration.
import { backendMode, supabase } from "./index"

export type RuleType =
  | "sans_achat" | "achat_recent" | "jamais_achete" | "a_achete" | "pas_achete" | "commandes" | "depense" | "canal"
  | "inscrit" | "bon" | "presque_bon" | "cadeau" | "anniversaire"
export type Rule = {
  type: RuleType
  jours?: number
  min?: number
  canal?: "boutique" | "web" | "app"
  // Parfums ou maisons choisis : leurs déclinaisons Shopify, et leur nom pour les relire
  variants?: string[]
  choix?: string[]
}
export type Audience = {
  tiers?: ("bronze" | "silver" | "vip")[]
  mode?: "toutes" | "une"
  regles?: Rule[]
  clients?: string[]
  noms?: string[]
}
export type Trigger =
  | "inscription" | "achat" | "inactif" | "presque_bon" | "bon_disponible" | "bon_expire" | "statut" | "cadeau" | "anniversaire"
export type FlowStep = { id?: string; delay_minutes: number; title: string; body: string; target: string | null; envoyes?: number; lus?: number }
export type Flow = { id?: string; name: string; trigger: Trigger; audience: Audience; points: number; enabled: boolean; steps: FlowStep[] }
export type Campaign = {
  id: string
  title: string
  body: string
  target: string | null
  audience: Audience
  status: "programmee" | "envoyee" | "annulee"
  send_at: string
  sent_at: string | null
  recipients: number
  lus: number
  recus: number
}
export type AudienceCount = { clients: number; telephones: number }

const messages: Record<string, string> = {
  ACCES_REFUSE: "Seuls les administrateurs peuvent envoyer des notifications.",
  MESSAGE_INVALIDE: "Écrivez un titre avant d’envoyer.",
  ENVOI_DEJA_PARTI: "Cet envoi est déjà parti.",
  FLOW_INCOMPLET: "Donnez un nom au flow et un titre à chaque message.",
  FLOW_TROP_LONG: "Un flow contient douze messages au plus.",
  FLOW_INTROUVABLE: "Ce flow n’existe plus.",
  FILTRE_INCONNU: "Un des filtres n’est pas reconnu.",
  "Could not find the function": "Les notifications ciblées ne sont pas encore installées sur la base.",
}

async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase!.rpc(name, args)
  if (error) throw new Error(messages[Object.keys(messages).find((k) => error.message.includes(k)) ?? ""] ?? error.message)
  return data as T
}

// --- Développement sans base : exemples gardés sur cet appareil, aucun message ne part
const local = backendMode === "local"
const KEY = "vanora.dev.notifications"
const id = () => crypto.randomUUID()
const examples = (): { flows: Flow[]; campaigns: Campaign[] } => ({
  flows: [
    { id: id(), name: "Bienvenue", trigger: "inscription", audience: {}, points: 50, enabled: true, steps: [
      { id: id(), delay_minutes: 60, title: "Bienvenue chez VANORA", body: "Bonjour {prenom}, votre carte du Cercle vous attend dans l’app.", target: "screen:loyalty", envoyes: 64, lus: 41 },
      { id: id(), delay_minutes: 4320, title: "Trouvez votre parfum", body: "Quelques questions suffisent pour découvrir ceux qui vous ressemblent.", target: "screen:ai", envoyes: 58, lus: 22 },
    ] },
    { id: id(), name: "On ne vous voit plus", trigger: "inactif", audience: { tiers: ["silver", "vip"] }, points: 50, enabled: false, steps: [
      { id: id(), delay_minutes: 86400, title: "De nouveaux parfums vous attendent", body: "Venez les découvrir, {prenom}.", target: "screen:shop" },
      { id: id(), delay_minutes: 129600, title: "Et si vous reveniez nous voir ?", body: "Votre carte garde vos points.", target: "screen:loyalty" },
    ] },
    { id: id(), name: "Bon qui expire", trigger: "bon_expire", audience: {}, points: 50, enabled: false, steps: [
      { id: id(), delay_minutes: -43200, title: "Votre bon expire dans un mois", body: "Pensez à l’utiliser, en boutique ou dans l’app.", target: "screen:loyalty" },
      { id: id(), delay_minutes: -4320, title: "Plus que trois jours", body: "Votre bon arrive à sa date limite.", target: "screen:loyalty" },
    ] },
  ],
  campaigns: [
    { id: id(), title: "Soirée privée jeudi", body: "Les places du Cercle VIP sont ouvertes.", target: "screen:vip", audience: { tiers: ["vip"] }, status: "envoyee", send_at: new Date(Date.now() - 3 * 864e5).toISOString(), sent_at: new Date(Date.now() - 3 * 864e5).toISOString(), recipients: 12, lus: 9, recus: 8 },
  ],
})
const read = () => {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return JSON.parse(saved) as ReturnType<typeof examples>
  } catch {
    // Exemples d'origine
  }
  const fresh = examples()
  write(fresh)
  return fresh
}
const write = (data: ReturnType<typeof examples>) => localStorage.setItem(KEY, JSON.stringify(data))
const fakeCount = (a: Audience): AudienceCount => {
  if (a.clients) return { clients: a.clients.length, telephones: Math.min(a.clients.length, 1) }
  const share = a.tiers?.length ? a.tiers.reduce((n, t) => n + { bronze: 180, silver: 48, vip: 12 }[t], 0) : 240
  const clients = Math.round(share * Math.pow(0.45, a.regles?.length ?? 0))
  return { clients, telephones: Math.round(clients * 0.6) }
}

export const audienceCount = async (a: Audience) => (local ? fakeCount(a) : call<AudienceCount>("admin_audience_count", { p: a }))
export const listFlows = async () => (local ? read().flows : call<Flow[]>("admin_flows"))
export const listCampaigns = async () => (local ? read().campaigns : call<Campaign[]>("admin_campaigns"))

export async function sendCampaign(c: { title: string; body: string; target: string | null; audience: Audience; send_at: string | null }) {
  if (!local) return call<Campaign>("admin_send_campaign", { p: c })
  const data = read()
  const later = Boolean(c.send_at && c.send_at > new Date().toISOString())
  const sent: Campaign = { ...c, id: id(), status: later ? "programmee" : "envoyee", send_at: c.send_at ?? new Date().toISOString(), sent_at: null, recipients: later ? 0 : fakeCount(c.audience).clients, lus: 0, recus: 0 }
  write({ ...data, campaigns: [sent, ...data.campaigns] })
  return sent
}
export async function cancelCampaign(cid: string) {
  if (!local) return call<void>("admin_cancel_campaign", { p_id: cid })
  const data = read()
  write({ ...data, campaigns: data.campaigns.map((c) => (c.id === cid ? { ...c, status: "annulee" } : c)) })
}
export async function testNotification(title: string, body: string, target: string | null) {
  if (!local) await call<void>("admin_test_notification", { p_title: title, p_body: body, p_target: target })
}
export async function saveFlow(f: Flow) {
  if (!local) return void (await call<string>("admin_save_flow", { p: f }))
  const data = read()
  const saved = { ...f, id: f.id ?? id(), steps: f.steps.map((s) => ({ ...s, id: s.id ?? id() })) }
  write({ ...data, flows: f.id ? data.flows.map((x) => (x.id === f.id ? saved : x)) : [...data.flows, saved] })
}
export async function toggleFlow(fid: string, on: boolean) {
  if (!local) return call<void>("admin_toggle_flow", { p_id: fid, p_on: on })
  const data = read()
  write({ ...data, flows: data.flows.map((f) => (f.id === fid ? { ...f, enabled: on } : f)) })
}
export async function deleteFlow(fid: string) {
  if (!local) return call<void>("admin_delete_flow", { p_id: fid })
  const data = read()
  write({ ...data, flows: data.flows.filter((f) => f.id !== fid) })
}
