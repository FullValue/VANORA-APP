// Notifications sur l'écran verrouillé des iPhone (APNs).
// La base réveille cette fonction dès qu'une notification est à envoyer ; elle prend les lots en attente et les remet à Apple.
// Déploiement : supabase functions deploy push --no-verify-jwt (l'appel est vérifié par un secret partagé avec la base).
// Secrets, saisis par VANORA dans Supabase :
//   APNS_KEY      contenu du fichier AuthKey_XXXX.p8 (Apple Developer › Keys, service « Apple Push Notifications »)
//   APNS_KEY_ID   identifiant de cette clé (10 caractères)
//   APPLE_TEAM_ID identifiant de l'équipe Apple
import { createClient } from "npm:@supabase/supabase-js@2"
import { importPKCS8, SignJWT } from "npm:jose@5.9.6"

type Job = { id: string; token: string; platform: "ios" | "android"; title: string; body: string | null; target: string | null; unread: number }

const TOPIC = Deno.env.get("APNS_TOPIC") ?? "com.vanoraparfums.app"
const HOST = Deno.env.get("APNS_HOST") ?? "https://api.push.apple.com"
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

const same = (a: string, b: string) => {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// Apple accepte le même jeton pendant une heure et refuse qu'on en change trop souvent
let bearer: { value: string; until: number } | null = null
async function authorization() {
  if (bearer && bearer.until > Date.now()) return bearer.value
  const key = await importPKCS8(Deno.env.get("APNS_KEY")!.replace(/\\n/g, "\n"), "ES256")
  const value = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: Deno.env.get("APNS_KEY_ID")! })
    .setIssuer(Deno.env.get("APPLE_TEAM_ID")!)
    .setIssuedAt()
    .sign(key)
  bearer = { value, until: Date.now() + 45 * 60_000 }
  return value
}

// « mort » : l'app n'est plus sur ce téléphone, son jeton est oublié
async function send(job: Job): Promise<"envoye" | "echec" | "mort"> {
  const res = await fetch(`${HOST}/3/device/${job.token}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${await authorization()}`,
      "apns-topic": TOPIC,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 86_400),
      "apns-collapse-id": job.id,
    },
    body: JSON.stringify({
      aps: { alert: { title: job.title, ...(job.body ? { body: job.body } : {}) }, sound: "default", badge: job.unread },
      id: job.id,
      target: job.target,
    }),
  })
  if (res.ok) {
    await res.body?.cancel()
    return "envoye"
  }
  const reason = String((await res.json().catch(() => ({})))?.reason ?? res.status)
  if (res.status === 410 || reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic") return "mort"
  if (reason === "ExpiredProviderToken") bearer = null
  console.error("APNs", res.status, reason)
  return "echec"
}

Deno.serve(async (req) => {
  const { data: config } = await db.from("push_config").select("push_secret").eq("id", 1).single()
  if (req.method !== "POST" || !config || !same(req.headers.get("x-push-secret") ?? "", config.push_secret)) {
    return new Response("Accès refusé.", { status: 403 })
  }
  // Clé Apple absente : rien n'est réservé, les notifications partiront une fois la clé ajoutée (dans les 24 h)
  if (!Deno.env.get("APNS_KEY") || !Deno.env.get("APNS_KEY_ID") || !Deno.env.get("APPLE_TEAM_ID")) {
    return Response.json({ error: "Clé Apple absente." }, { status: 503 })
  }
  const total = { envoyes: 0, echecs: 0, retires: 0 }
  for (let round = 0; round < 20; round++) {
    const { data, error } = await db.rpc("push_claim", { p_limit: 200 })
    if (error) {
      console.error("push_claim", error.message)
      break
    }
    const jobs = ((data ?? []) as Job[]).filter((j) => j.platform === "ios")
    if (!data?.length) break
    const sent: string[] = []
    const failed: string[] = []
    const dead: string[] = []
    for (let i = 0; i < jobs.length; i += 25) {
      await Promise.all(
        jobs.slice(i, i + 25).map(async (job) => {
          const result = await send(job).catch((e) => (console.error("APNs", (e as Error).message), "echec" as const))
          if (result === "envoye") sent.push(job.id)
          else failed.push(job.id)
          if (result === "mort") dead.push(job.token)
        }),
      )
    }
    const { error: saved } = await db.rpc("push_done", { p_sent: sent, p_failed: failed, p_dead: dead })
    if (saved) console.error("push_done", saved.message)
    total.envoyes += sent.length
    total.echecs += failed.length - dead.length
    total.retires += dead.length
  }
  return Response.json(total)
})
