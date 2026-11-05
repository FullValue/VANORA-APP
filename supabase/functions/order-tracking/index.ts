// Suivi de commande sans compte : le numéro de commande et l'e-mail doivent correspondre.
// Déploiement : supabase functions deploy order-tracking --no-verify-jwt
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

const ORDER_QUERY = `query TrackOrder($query: String!) {
  orders(first: 5, query: $query) {
    nodes {
      id name email processedAt cancelledAt displayFinancialStatus displayFulfillmentStatus statusPageUrl
      totalPriceSet { shopMoney { amount currencyCode } }
      shippingAddress { city zip }
      lineItems(first: 30) { nodes { name quantity variantTitle image { url } } }
      fulfillments(first: 10) {
        id status createdAt estimatedDeliveryAt
        trackingInfo { company number url }
        events(first: 30) { nodes { id status happenedAt } }
      }
    }
  }
}`

async function findOrder(name: string, email: string) {
  const res = await fetch(
    `https://${Deno.env.get("SHOPIFY_STORE_DOMAIN")}/admin/api/2026-10/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": Deno.env.get("SHOPIFY_ADMIN_TOKEN")!,
      },
      body: JSON.stringify({ query: ORDER_QUERY, variables: { query: `name:${name}` } }),
    },
  )
  const body = await res.json()
  if (!res.ok || body.errors?.length) throw new Error(JSON.stringify(body.errors ?? res.status))
  // deno-lint-ignore no-explicit-any
  const order = body.data.orders.nodes.find((o: any) =>
    o.name.toLowerCase() === name.toLowerCase() && o.email?.toLowerCase() === email
  )
  if (!order) return null
  // Même format que le compte client Shopify : l'app affiche les deux de la même façon
  return {
    id: order.id,
    name: order.name,
    processedAt: order.processedAt,
    cancelledAt: order.cancelledAt,
    financialStatus: order.displayFinancialStatus,
    fulfillmentStatus: order.displayFulfillmentStatus,
    statusPageUrl: order.statusPageUrl,
    totalPrice: order.totalPriceSet.shopMoney,
    shippingAddress: order.shippingAddress,
    lineItems: order.lineItems,
    fulfillments: {
      // deno-lint-ignore no-explicit-any
      nodes: order.fulfillments.map((f: any) => {
        // deno-lint-ignore no-explicit-any
        const events = [...f.events.nodes].sort((a: any, b: any) => a.happenedAt.localeCompare(b.happenedAt))
        return {
          id: f.id,
          status: f.status,
          createdAt: f.createdAt,
          estimatedDeliveryAt: f.estimatedDeliveryAt,
          latestShipmentStatus: events.at(-1)?.status ?? null,
          trackingInformation: f.trackingInfo,
          events: { nodes: events },
        }
      }),
    },
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  try {
    const body = await req.json()
    const email = String(body.email ?? "").trim().toLowerCase()
    if (!email) return reply({ error: "Merci d’indiquer votre e-mail." }, 400)
    let name = String(body.orderName ?? "").trim()
    if (body.checkoutId) {
      const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
      const { data } = await db
        .from("checkouts")
        .select("shopify_order")
        .eq("id", body.checkoutId)
        .eq("email", email)
        .maybeSingle()
      // La commande est créée quelques secondes après le paiement
      if (!data?.shopify_order) return reply({ order: null })
      name = data.shopify_order
    }
    if (!name) return reply({ error: "Merci d’indiquer votre numéro de commande." }, 400)
    if (!name.startsWith("#")) name = `#${name}`
    if (!/^#[\w-]{1,30}$/.test(name)) return reply({ order: null })
    return reply({ order: await findOrder(name, email) })
  } catch (error) {
    console.error(error)
    return reply({ error: "Le suivi est momentanément indisponible." }, 500)
  }
})
