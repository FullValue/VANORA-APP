// E-mails envoyés depuis l'admin : test vers l'adresse de la boutique, et numéro de suivi au client.
// Réservé à l'équipe : le compte est vérifié par Supabase.
// Déploiement : supabase functions deploy notify --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2"
import { esc, layout, sendEmail } from "../_shared/email.ts"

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
  const body = await req.json().catch(() => ({}))
  // Un vendeur ne peut envoyer que le numéro de suivi d'une commande expédiée
  if (!admin) {
    const { data: seller } = await db.from("sellers").select("user_id").eq("user_id", data.user.id).maybeSingle()
    if (!seller || body.action !== "shipped") return reply({ error: "Accès refusé." }, 403)
  }
  const { data: settings } = await db.from("settings").select("email").eq("id", 1).maybeSingle()
  // Numéro de suivi saisi dans l'admin : le client reçoit le lien pour suivre son colis
  if (body.action === "shipped") {
    const { data: order } = await db
      .from("checkouts")
      .select("email, order_code, order_status, tracking_number, payload")
      .eq("id", String(body.checkoutId ?? ""))
      .maybeSingle()
    const tracking = order?.tracking_number?.trim()
    if (!order?.order_code || !tracking || (!admin && order.order_status !== "expediee")) return reply({ error: "Commande ou numéro de suivi introuvable." }, 400)
    const url = `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(tracking)}`
    try {
      await sendEmail({
        to: order.email,
        replyTo: settings?.email ?? null,
        subject: `Votre commande ${order.order_code} est en route`,
        html: layout(
          "Votre colis est en route",
          `<p>Bonjour ${esc(order.payload?.address?.firstName ?? "")},</p>
<p>Votre commande <b>${esc(order.order_code)}</b> a été expédiée${order.payload?.shipping?.title ? ` en ${esc(order.payload.shipping.title)}` : ""}.</p>
<p>Numéro de suivi : <b>${esc(tracking)}</b></p>
<p style="margin:22px 0"><a href="${esc(url)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#29261f;color:#fff;text-decoration:none">Suivre mon colis</a></p>
<p style="color:#716e68;font-size:13px">Une question ? Répondez simplement à cet e-mail.</p>`,
        ),
      })
    } catch (error) {
      return reply({ error: (error as Error).message }, 502)
    }
    return reply({ ok: true })
  }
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
