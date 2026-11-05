// E-mail de test, envoyé depuis l'admin à l'adresse de contact de la boutique.
// Réservé à l'équipe : le compte est vérifié par Supabase.
// Déploiement : supabase functions deploy notify --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2"
import { layout, sendEmail } from "../_shared/email.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  })

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return reply({ error: "Méthode non autorisée." }, 405)
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  const { data } = token ? await db.auth.getUser(token) : { data: { user: null } }
  if (!data.user) return reply({ error: "Accès refusé." }, 403)
  const { data: admin } = await db.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle()
  if (!admin) return reply({ error: "Accès refusé." }, 403)
  const { data: settings } = await db.from("settings").select("email").eq("id", 1).maybeSingle()
  if (!settings?.email) return reply({ error: "Renseignez d’abord l’e-mail de contact, puis enregistrez." }, 400)
  try {
    await sendEmail({
      to: settings.email,
      subject: "E-mail de test VANORA",
      html: layout("Les e-mails fonctionnent", "<p>Cet e-mail confirme que l’app VANORA peut envoyer ses messages.</p>"),
    })
  } catch (error) {
    // Le message de Resend dit précisément ce qu'il faut corriger
    return reply({ error: (error as Error).message }, 502)
  }
  return reply({ ok: true, to: settings.email })
})
