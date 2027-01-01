// Promotions créées dans l'administration, appliquées par Shopify en remises automatiques : app, site et caisse.
// Réservé aux administrateurs (jeton vérifié par Supabase). Déploiement : supabase functions deploy promotions --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2"
import { admin } from "../_shared/cercle.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "private, no-store" } })

type Promo = {
  id: string; title: string; percent: number; everything: boolean; variants: string[]
  starts_at: string; ends_at: string | null; active: boolean; shopify_id: string | null
}
class Refusal extends Error {}
type Errors = { userErrors: { message: string }[] }
const check = (e: Errors) => {
  if (e.userErrors.length) throw new Refusal(`Shopify a refusé : ${e.userErrors.map((x) => x.message).join(" ; ")}`)
}
const BATCH = 100

async function remove(id: string) {
  const data = await admin<{ discountAutomaticDelete: { deletedAutomaticDiscountId: string | null; userErrors: { message: string }[] } }>(
    `mutation Off($id: ID!) { discountAutomaticDelete(id: $id) { deletedAutomaticDiscountId userErrors { message } } }`, { id })
  const errors = data.discountAutomaticDelete.userErrors
  // Déjà supprimée à la main dans Shopify : le résultat voulu est atteint
  if (errors.length && !errors.every((e) => /does not exist|n.existe pas/i.test(e.message))) check({ userErrors: errors })
}

async function create(p: Promo): Promise<string> {
  const items = (variants: string[]) => p.everything ? { all: true } : { products: { productVariantsToAdd: variants } }
  const data = await admin<{ discountAutomaticBasicCreate: { automaticDiscountNode: { id: string } | null } & Errors }>(
    `mutation On($input: DiscountAutomaticBasicInput!) {
      discountAutomaticBasicCreate(automaticBasicDiscount: $input) { automaticDiscountNode { id } userErrors { message } }
    }`,
    { input: {
      title: p.title,
      startsAt: p.starts_at,
      endsAt: p.ends_at,
      customerGets: { value: { percentage: Number(p.percent) / 100 }, items: items(p.variants.slice(0, BATCH)) },
      // Plusieurs promotions dans un même panier, chacune sur ses articles ; jamais avec un bon
      combinesWith: { productDiscounts: true, orderDiscounts: false, shippingDiscounts: true },
    } })
  check(data.discountAutomaticBasicCreate)
  const id = data.discountAutomaticBasicCreate.automaticDiscountNode!.id
  try {
    for (let i = BATCH; !p.everything && i < p.variants.length; i += BATCH) {
      const more = await admin<{ discountAutomaticBasicUpdate: Errors }>(
        `mutation More($id: ID!, $input: DiscountAutomaticBasicInput!) {
          discountAutomaticBasicUpdate(id: $id, automaticBasicDiscount: $input) { userErrors { message } }
        }`, { id, input: { customerGets: { items: items(p.variants.slice(i, i + BATCH)) } } })
      check(more.discountAutomaticBasicUpdate)
    }
  } catch (e) {
    // Une promotion incomplète afficherait des prix que le client ne paierait pas
    await remove(id)
    throw e
  }
  return id
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return reply({ error: "Méthode non autorisée." }, 405)
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  const { data } = token ? await db.auth.getUser(token) : { data: { user: null } }
  if (!data.user) return reply({ error: "Merci de vous reconnecter." }, 401)
  const { data: member } = await db.from("admins").select("user_id").eq("user_id", data.user.id).maybeSingle()
  if (!member) return reply({ error: "Accès réservé à l’équipe." }, 403)
  const body = await req.json().catch(() => ({}))

  const write = async (id: string, patch: Partial<Promo>) => {
    const { data: row, error } = await db.from("promotions").update(patch).eq("id", id).select("*").single()
    const other = error?.message.match(/PROMOTION_EN_CONFLIT:(.*)/)?.[1]
    if (other) throw new Refusal(`Un de ces articles est déjà dans la promotion « ${other} » aux mêmes dates.`)
    if (error) throw new Error(error.message)
    return row as Promo
  }
  // Arrêt : Shopify d'abord, pour ne jamais appliquer une remise que l'admin dit arrêtée
  const stop = async (p: Promo) => {
    if (p.shopify_id) await remove(p.shopify_id)
    return p.active || p.shopify_id ? await write(p.id, { active: false, shopify_id: null }) : p
  }
  const start = async (p: Promo) => {
    if (p.ends_at && new Date(p.ends_at) <= new Date()) throw new Refusal("Cette promotion est terminée : changez sa date de fin.")
    // Réservée d'abord dans la base : elle refuse deux promotions sur le même article
    await write(p.id, { active: true })
    let shopify: string | null = null
    try {
      shopify = await create(p)
      return await write(p.id, { shopify_id: shopify })
    } catch (e) {
      if (shopify) await remove(shopify).catch((err) => console.error("remise à supprimer", shopify, err))
      await write(p.id, { active: false, shopify_id: null }).catch((err) => console.error(err))
      throw e
    }
  }
  const read = async (id: unknown) => {
    const { data: row } = await db.from("promotions").select("*").eq("id", String(id ?? "")).maybeSingle()
    if (!row) throw new Refusal("Cette promotion n’existe plus.")
    return row as Promo
  }

  try {
    if (body.action === "enregistrer") {
      const variants = [...new Set((Array.isArray(body.variants) ? body.variants : []).map(String))]
      const percent = Number(body.percent)
      const starts = new Date(body.starts_at || Date.now()), ends = body.ends_at ? new Date(body.ends_at) : null
      if (!String(body.title ?? "").trim()) throw new Refusal("Donnez un nom à la promotion.")
      if (!(percent >= 1 && percent <= 90)) throw new Refusal("La réduction doit être entre 1 et 90 %.")
      if (!body.everything && !variants.length) throw new Refusal("Choisissez au moins un article.")
      if (!variants.every((v) => /^gid:\/\/shopify\/ProductVariant\/\d+$/.test(v))) throw new Refusal("Un article n’est pas reconnu par Shopify.")
      if (Number.isNaN(+starts) || (ends && (Number.isNaN(+ends) || ends <= starts))) throw new Refusal("La fin doit être après le début.")
      const fields = { title: String(body.title).trim().slice(0, 80), percent, everything: Boolean(body.everything),
        variants: body.everything ? [] as string[] : variants as string[], starts_at: starts.toISOString(), ends_at: ends?.toISOString() ?? null }
      let row: Promo
      if (body.id) {
        const before = await stop(await read(body.id))
        row = await write(before.id, fields)
      } else {
        const { data: created, error } = await db.from("promotions").insert(fields).select("*").single()
        if (error) throw new Error(error.message)
        row = created as Promo
      }
      if (body.active === false) return reply(row)
      try {
        return reply(await start(row))
      } catch (e) {
        // La promotion reste enregistrée, arrêtée : rien de saisi n'est perdu
        if (e instanceof Refusal) throw new Refusal(`${e.message} Elle est enregistrée, mais arrêtée.`)
        throw e
      }
    }
    if (body.action === "lancer") return reply(await start(await stop(await read(body.id))))
    if (body.action === "arreter") return reply(await stop(await read(body.id)))
    if (body.action === "supprimer") {
      const row = await stop(await read(body.id))
      const { error } = await db.from("promotions").delete().eq("id", row.id)
      if (error) throw new Error(error.message)
      return reply({ supprimee: true })
    }
    return reply({ error: "Action inconnue." }, 400)
  } catch (e) {
    if (e instanceof Refusal) return reply({ error: e.message }, 409)
    console.error("promotions", e)
    return reply({ error: "Shopify n’a pas répondu. Vérifiez l’état de la promotion, puis réessayez." }, 503)
  }
})
