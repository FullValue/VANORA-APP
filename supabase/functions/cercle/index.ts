// Le Cercle VANORA côté membre : codes Shopify nominatifs (bons, anniversaire, tarif VIP).
// Le compte vient du jeton vérifié par Supabase : personne n'obtient le code d'un autre membre.
// Réponses privées, jamais mises en cache. Déploiement : supabase functions deploy cercle --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2"
import { cutOffer, syncMemberCodes, vipCode } from "../_shared/cercle.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  })

// Limite simple contre les consultations anormales : 30 demandes par minute et par compte
const recent = new Map<string, number[]>()
function tooMany(userId: string) {
  const now = Date.now()
  const hits = (recent.get(userId) ?? []).filter((t) => now - t < 60_000)
  hits.push(now)
  recent.set(userId, hits)
  return hits.length > 30
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return reply({ error: "Méthode non autorisée." }, 405)
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  const { data } = token ? await db.auth.getUser(token) : { data: { user: null } }
  if (!data.user) return reply({ error: "Merci de vous reconnecter." }, 401)
  const body = await req.json().catch(() => ({}))
  // Équipe : une offre suspendue ou terminée est coupée partout, même si le Cercle est désactivé
  if (body.action === "couper") {
    const { data: member } = await db.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle()
    if (!member) return reply({ error: "Accès réservé à l’équipe." }, 403)
    try {
      return reply({ coupes: await cutOffer(db, String(body.offer ?? "")) })
    } catch (e) {
      console.error(e)
      return reply({ error: "Shopify n’a pas confirmé la coupure de tous les codes. Réessayez." }, 503)
    }
  }
  if (tooMany(data.user.id)) {
    // Une seule alerte par compte et par rafale
    if (recent.get(data.user.id)?.length === 31) {
      await db.rpc("cercle_alert", { p_user: data.user.id, p_order: null, p_kind: "consultations_anormales", p_message: "Un compte consulte le Cercle à un rythme anormal." })
    }
    return reply({ error: "Trop de demandes. Merci de patienter une minute." }, 429)
  }
  const { data: rules } = await db.from("cercle_rules").select("enabled").eq("id", 1).maybeSingle()
  if (!rules?.enabled) return reply({ error: "Le Cercle n’est pas encore ouvert." }, 400)
  try {
    if (body.action === "vip") {
      const code = await vipCode(db, data.user.id, String(body.offer ?? ""))
      return reply({ code })
    }
    await syncMemberCodes(db, data.user.id)
    return reply({ synced: true })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error(message)
    // Service indisponible : l'avantage est suspendu, le membre paie le prix affiché après confirmation
    if (message === "RESERVE_VIP") return reply({ error: "Cette sélection est réservée aux membres VIP." }, 403)
    if (message === "OFFRE_INDISPONIBLE") return reply({ error: "Cette offre n’est plus disponible." }, 409)
    return reply({ error: "Votre avantage est momentanément indisponible." }, 503)
  }
})
