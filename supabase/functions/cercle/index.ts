// Le Cercle VANORA côté membre : codes Shopify nominatifs (bons, anniversaire, tarif VIP).
// Le compte vient du jeton vérifié par Supabase : personne n'obtient le code d'un autre membre.
// Réponses privées, jamais mises en cache. Déploiement : supabase functions deploy cercle --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2"
import { cutOffer, giveBack, syncMemberCodes, takeInStore, vipCode } from "../_shared/cercle.ts"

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
  // Équipe : des points retirés ont annulé un bon, son code est coupé dans Shopify sans attendre le client
  if (body.action === "membre") {
    const { data: member } = await db.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle()
    if (!member) return reply({ error: "Accès réservé à l’équipe." }, 403)
    try {
      await syncMemberCodes(db, String(body.user ?? ""))
      return reply({ synced: true })
    } catch (e) {
      console.error(e)
      return reply({ error: "Shopify n’a pas confirmé la mise à jour des bons." }, 503)
    }
  }
  // Vendeur : achat en boutique réglé avec un bon ou l'offre anniversaire du client. La base vérifie le rôle et les règles.
  if (body.action === "boutique") {
    const purchase = async (final: boolean) => {
      const { data: answer, error } = await db.rpc("seller_benefit_purchase", {
        p_staff: data.user!.id, p_key: body.key, p_code: String(body.code ?? ""), p_cents: body.cents,
        p_kind: String(body.kind ?? ""), p_benefit: body.benefit, p_final: final,
      })
      if (error) throw new Error(error.message)
      return answer as { done?: unknown; discount_id?: string | null }
    }
    const refused = (code: string, status = 409) => reply({ error: code, code }, status)
    let taken: string | null = null
    try {
      const check = await purchase(false)
      if (check.done) return reply(check.done)
      if (check.discount_id) {
        try {
          const free = await takeInStore(check.discount_id)
          if (!free) return refused("AVANTAGE_DEJA_UTILISE")
          taken = check.discount_id
        } catch (e) {
          // Shopify indisponible : l'avantage est suspendu, il pourrait encore servir en ligne
          console.error("avantage en boutique", e)
          await giveBack(check.discount_id).catch(() => undefined)
          return refused("AVANTAGE_SUSPENDU", 503)
        }
      }
      return reply((await purchase(true)).done)
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      const code = message.match(/^[A-Z_]{6,}$/)?.[0]
      // Refus certain de la base : rien n'est enregistré. Sinon le doute profite au contrôle : le code reste coupé.
      if (code && taken) await giveBack(taken).catch((err) => console.error("avantage à réactiver", taken, err))
      if (code) return refused(code)
      console.error("achat en boutique", message)
      if (taken) {
        await db.rpc("cercle_alert", { p_user: null, p_order: null, p_kind: "avantage_a_verifier",
          p_message: "Un avantage utilisé en boutique n’a pas pu être confirmé. Scannez de nouveau la carte du client pour vérifier son dernier achat." })
      }
      return reply({ error: "INCERTAIN" }, 500)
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
