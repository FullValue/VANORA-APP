// Quantités exactes en stock, lues en direct chez Shopify. Lecture seule, réservée à l'équipe :
// le jeton Shopify reste sur le serveur et cette fonction ne sait rien modifier.
// Autorisation Shopify nécessaire : read_products (et read_inventory selon la boutique).
// Déploiement : supabase functions deploy stock --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2"
import { shopifyAdminToken } from "../_shared/order.ts"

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return reply({ error: "Méthode non autorisée." }, 405)
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  const { data } = token ? await db.auth.getUser(token) : { data: { user: null } }
  if (!data.user) return reply({ error: "Accès refusé." }, 403)
  const [{ data: admin }, { data: seller }] = await Promise.all([
    db.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle(),
    db.from("sellers").select("user_id").eq("user_id", data.user.id).maybeSingle(),
  ])
  if (!admin && !seller) return reply({ error: "Accès refusé." }, 403)
  const { handle } = await req.json().catch(() => ({}))
  if (typeof handle !== "string" || !handle || handle.length > 255) return reply({ error: "Parfum introuvable." }, 400)
  try {
    const access = await shopifyAdminToken()
    if (!access) throw new Error("aucun jeton Shopify")
    const res = await fetch(`https://${Deno.env.get("SHOPIFY_STORE_DOMAIN")}/admin/api/2026-10/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": access },
      body: JSON.stringify({
        query: `query Stock($handle: String!) {
          productByIdentifier(identifier: { handle: $handle }) {
            tracksInventory
            variants(first: 100) { nodes { id title inventoryQuantity } }
          }
        }`,
        variables: { handle },
      }),
    })
    const body = await res.json()
    if (!res.ok || body.errors) throw new Error(JSON.stringify(body.errors ?? res.status))
    const product = body.data?.productByIdentifier
    if (!product) return reply({ error: "Parfum introuvable dans Shopify." }, 404)
    return reply({
      tracked: Boolean(product.tracksInventory),
      variants: product.variants.nodes.map((v: { id: string; title: string; inventoryQuantity: number | null }) => ({
        id: v.id,
        title: v.title,
        quantity: v.inventoryQuantity ?? 0,
      })),
    })
  } catch (error) {
    console.error("stock", error)
    return reply({ error: "Shopify ne répond pas. Réessayez dans un instant." }, 503)
  }
})
