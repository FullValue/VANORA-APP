// Supprime le compte du client connecté. Le compte vient du jeton vérifié par Supabase :
// personne ne peut supprimer le compte d'un autre en connaissant son e-mail.
// Les commandes restent pour la comptabilité, sans lien vers le compte supprimé.
// Déploiement : supabase functions deploy delete-account --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2"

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
  if (!data.user) return reply({ error: "Merci de vous reconnecter." }, 401)
  // Un compte administrateur se retire d'abord de l'équipe : l'admin ne doit pas perdre son dernier accès par erreur
  const { data: admin } = await db.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle()
  if (admin) return reply({ error: "Un compte administrateur ne peut pas être supprimé depuis l’app." }, 400)
  const { error } = await db.auth.admin.deleteUser(data.user.id)
  if (error) {
    console.error(error)
    return reply({ error: "La suppression a échoué. Merci de réessayer." }, 500)
  }
  return reply({ deleted: true })
})
