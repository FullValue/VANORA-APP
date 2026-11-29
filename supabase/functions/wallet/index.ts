// Carte de fidélité dans Apple Wallet et Google Wallet.
// Déploiement : supabase functions deploy wallet --no-verify-jwt
// (Apple et Google appellent cette fonction sans compte Supabase : chaque route vérifie son propre jeton.)
//
// Routes :
//   POST /wallet/link                    l'app demande ses liens (compte connecté)
//   GET  /wallet/apple/:serial?t=jeton   télécharge la carte .pkpass (ouvre « Ajouter à Apple Wallet »)
//   GET  /wallet/google-logo.jpg         logo public exigé par Google
//   POST /wallet/push                    appelé par la base quand des points changent (secret partagé)
//   /wallet/v1/...                       service web Apple Wallet (inscription des iPhone, mises à jour)
import { createClient } from "npm:@supabase/supabase-js@2"
import { appleConfigured, buildPkpass, getSigner, pushToDevice } from "./apple.ts"
import { ensurePass, loadCard, loadLook, type PassRow } from "./card.ts"
import { googleConfigured, googleSaveUrl, googleUpdate } from "./google.ts"
import { googleLogo } from "./images.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } })

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
const BASE = `${Deno.env.get("SUPABASE_URL")}/functions/v1/wallet`
const LOGO_URL = `${BASE}/google-logo.jpg`

// Comparaison en temps constant : un jeton ne se devine pas caractère par caractère
const same = (a: string, b: string) => {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function passBySerial(serial: string): Promise<PassRow | null> {
  const { data } = await db.from("wallet_passes").select("*").eq("serial", serial).maybeSingle()
  return (data as PassRow) ?? null
}

async function pkpassResponse(pass: PassRow) {
  const look = await loadLook(db)
  const card = await loadCard(db, pass)
  const file = await buildPkpass(card, look, BASE)
  return new Response(file, {
    headers: {
      "Content-Type": "application/vnd.apple.pkpass",
      "Content-Disposition": `attachment; filename="vanora.pkpass"`,
      "Last-Modified": new Date(pass.updated_at).toUTCString(),
      "Cache-Control": "no-store",
    },
  })
}

// --- Service web Apple Wallet (https://developer.apple.com/documentation/walletpasses)
async function appleWebService(req: Request, parts: string[]): Promise<Response> {
  const auth = req.headers.get("authorization")?.replace(/^ApplePass\s+/i, "") ?? ""
  const signer = await getSigner()

  // POST|DELETE v1/devices/:device/registrations/:passType/:serial
  if (parts[1] === "devices" && parts[3] === "registrations" && parts.length === 6) {
    const [, , device, , passType, serial] = parts
    const pass = await passBySerial(serial)
    if (passType !== signer.passTypeId || !pass || !same(auth, pass.auth_token)) return new Response(null, { status: 401 })
    if (req.method === "DELETE") {
      await db.from("wallet_devices").delete().eq("device_id", device).eq("serial", serial)
      return new Response(null, { status: 200 })
    }
    const { pushToken } = await req.json().catch(() => ({}))
    if (!pushToken) return new Response(null, { status: 400 })
    const { data: existing } = await db.from("wallet_devices").select("device_id")
      .eq("device_id", device).eq("serial", serial).maybeSingle()
    await db.from("wallet_devices").upsert({ device_id: device, serial, push_token: pushToken })
    return new Response(null, { status: existing ? 200 : 201 })
  }

  // GET v1/devices/:device/registrations/:passType?passesUpdatedSince=…
  if (parts[1] === "devices" && parts[3] === "registrations" && parts.length === 5 && req.method === "GET") {
    const [, , device, , passType] = parts
    if (passType !== signer.passTypeId) return new Response(null, { status: 404 })
    const { data: regs } = await db.from("wallet_devices").select("serial").eq("device_id", device)
    if (!regs?.length) return new Response(null, { status: 204 })
    const since = new URL(req.url).searchParams.get("passesUpdatedSince")
    let query = db.from("wallet_passes").select("serial, updated_at").in("serial", regs.map((r) => r.serial))
    if (since && !Number.isNaN(Number(since))) query = query.gt("updated_at", new Date(Number(since)).toISOString())
    const { data: passes } = await query
    if (!passes?.length) return new Response(null, { status: 204 })
    const last = Math.max(...passes.map((p) => new Date(p.updated_at).getTime()))
    return json({ serialNumbers: passes.map((p) => p.serial), lastUpdated: String(last) })
  }

  // GET v1/passes/:passType/:serial
  if (parts[1] === "passes" && parts.length === 4 && req.method === "GET") {
    const [, , passType, serial] = parts
    const pass = await passBySerial(serial)
    if (passType !== signer.passTypeId || !pass || !same(auth, pass.auth_token)) return new Response(null, { status: 401 })
    const since = req.headers.get("if-modified-since")
    // Les dates HTTP sont à la seconde : on compare à la seconde
    if (since && Math.floor(new Date(pass.updated_at).getTime() / 1000) <= Math.floor(new Date(since).getTime() / 1000)) {
      return new Response(null, { status: 304 })
    }
    return pkpassResponse(pass)
  }

  // POST v1/log : messages d'erreur envoyés par les iPhone
  if (parts[1] === "log" && req.method === "POST") {
    const body = await req.json().catch(() => null)
    console.warn("Apple Wallet log", JSON.stringify(body?.logs ?? body))
    return new Response(null, { status: 200 })
  }
  return new Response(null, { status: 404 })
}

// --- Mise à jour demandée par la base de données
async function push(userId: string | null, all: boolean) {
  const look = await loadLook(db)
  let query = db.from("wallet_passes").select("*")
  if (!all) query = query.eq("user_id", userId)
  const { data: passes } = await query
  let apple = 0
  let google = 0
  for (const pass of (passes ?? []) as (PassRow & { google_saved: boolean })[]) {
    if (appleConfigured()) {
      const { data: devices } = await db.from("wallet_devices").select("device_id, push_token").eq("serial", pass.serial)
      for (const d of devices ?? []) {
        try {
          const status = await pushToDevice(d.push_token)
          // 410 : la carte a été retirée de cet iPhone
          if (status === 410) await db.from("wallet_devices").delete().eq("device_id", d.device_id).eq("serial", pass.serial)
          else if (status === 200) apple++
          else console.error("APNs", status)
        } catch (e) {
          console.error("APNs", (e as Error).message)
        }
      }
    }
    if (googleConfigured() && pass.google_saved) {
      try {
        await googleUpdate(await loadCard(db, pass), look, LOGO_URL, all && google === 0)
        google++
      } catch (e) {
        console.error("Google Wallet", (e as Error).message)
      }
    }
  }
  return { apple, google }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  const path = new URL(req.url).pathname.replace(/^.*?\/wallet\/?/, "")
  const parts = path.split("/").filter(Boolean)

  try {
    if (parts[0] === "google-logo.jpg") {
      const bytes = Uint8Array.from(atob(googleLogo), (c) => c.charCodeAt(0))
      return new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } })
    }

    if (parts[0] === "v1") {
      if (!appleConfigured()) return new Response(null, { status: 404 })
      return await appleWebService(req, parts)
    }

    if (parts[0] === "push" && req.method === "POST") {
      const { data: config } = await db.from("wallet_config").select("push_secret").eq("id", 1).single()
      if (!config || !same(req.headers.get("x-wallet-secret") ?? "", config.push_secret)) return json({ error: "Accès refusé." }, 403)
      const body = await req.json().catch(() => ({}))
      return json(await push(body.user_id ?? null, Boolean(body.all)))
    }

    // Téléchargement par l'iPhone : le jeton de la carte tient lieu de mot de passe
    if (parts[0] === "apple" && parts[1] && req.method === "GET") {
      const pass = await passBySerial(parts[1])
      const t = new URL(req.url).searchParams.get("t") ?? ""
      if (!pass || !same(t, pass.auth_token)) return new Response("Carte introuvable.", { status: 404 })
      const look = await loadLook(db)
      if (!look.enabled || !appleConfigured()) return new Response("Carte indisponible.", { status: 404 })
      return await pkpassResponse(pass)
    }

    if (parts[0] === "link" && req.method === "POST") {
      const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
      const { data } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } }
      if (!data.user) return json({ error: "Merci de vous reconnecter." }, 401)
      const look = await loadLook(db)
      if (!look.enabled) return json({ error: "La carte Wallet n’est pas proposée pour le moment." }, 404)
      const pass = await ensurePass(db, data.user.id)
      const body = await req.json().catch(() => ({}))
      const result: { apple?: string; google?: string } = {}
      if (appleConfigured()) result.apple = `${BASE}/apple/${pass.serial}?t=${pass.auth_token}`
      if (googleConfigured() && body.google) {
        result.google = await googleSaveUrl(await loadCard(db, pass), look, LOGO_URL)
        await db.from("wallet_passes").update({ google_saved: true }).eq("serial", pass.serial)
      }
      return json(result)
    }

    // État pour l'admin : quelles cartes sont prêtes à être proposées
    if (parts[0] === "status" && req.method === "POST") {
      const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
      const { data } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } }
      if (!data.user) return json({ error: "Accès refusé." }, 403)
      const { data: admin } = await db.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle()
      if (!admin) return json({ error: "Accès refusé." }, 403)
      let appleError: string | null = null
      if (appleConfigured()) {
        try {
          await getSigner()
        } catch (e) {
          appleError = (e as Error).message
        }
      }
      const { count } = await db.from("wallet_passes").select("serial", { count: "exact", head: true })
      return json({
        apple: appleConfigured() && !appleError,
        appleError,
        google: googleConfigured(),
        cards: count ?? 0,
      })
    }

    return json({ error: "Introuvable." }, 404)
  } catch (e) {
    console.error(e)
    return json({ error: "La carte n’a pas pu être préparée. Merci de réessayer." }, 500)
  }
})
