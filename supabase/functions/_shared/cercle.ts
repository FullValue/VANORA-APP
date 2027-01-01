// Le Cercle VANORA : codes Shopify nominatifs pour les bons, l'anniversaire et la sélection privée VIP.
// Chaque code est réservé au compte Shopify du membre, utilisable une fois et ne se cumule avec aucune autre offre
// (sauf les tarifs VIP entre eux, plusieurs références VIP pouvant figurer sur une même commande).
// Le même code fonctionne dans l'application, sur le site et en caisse : Shopify garantit un seul débit.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { shopifyAdminToken } from "./order.ts"

export async function admin<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const token = await shopifyAdminToken()
  if (!token) throw new Error("API Admin Shopify non configurée")
  const res = await fetch(`https://${Deno.env.get("SHOPIFY_STORE_DOMAIN")}/admin/api/2026-10/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  })
  if (!res.ok) throw new Error(`Shopify ${res.status}`)
  const body = await res.json()
  if (body.errors?.length) throw new Error(body.errors[0].message)
  return body.data as T
}

const euros = (cents: number) => (cents / 100).toFixed(2)
const noCombination = { orderDiscounts: false, productDiscounts: false, shippingDiscounts: false }

// Compte Shopify du membre, retrouvé par e-mail ou créé, puis gardé sur sa fiche
async function shopifyCustomer(db: SupabaseClient, userId: string): Promise<string> {
  const { data: member } = await db.from("cercle_members").select("shopify_customer_id").eq("user_id", userId).maybeSingle()
  if (member?.shopify_customer_id) return member.shopify_customer_id
  const { data: user } = await db.auth.admin.getUserById(userId)
  const email = user.user?.email?.trim().toLowerCase()
  if (!email) throw new Error("Membre sans e-mail")
  const found = await admin<{ customers: { nodes: { id: string }[] } }>(
    `query Find($q: String!) { customers(first: 1, query: $q) { nodes { id } } }`,
    { q: `email:"${email.replace(/"/g, "")}"` },
  )
  let id = found.customers.nodes[0]?.id
  if (!id) {
    const created = await admin<{ customerCreate: { customer: { id: string } | null; userErrors: { message: string }[] } }>(
      `mutation Create($input: CustomerInput!) { customerCreate(input: $input) { customer { id } userErrors { message } } }`,
      { input: { email } },
    )
    if (!created.customerCreate.customer) throw new Error(created.customerCreate.userErrors[0]?.message ?? "Client Shopify impossible à créer")
    id = created.customerCreate.customer.id
  }
  await db.from("cercle_members").upsert({ user_id: userId, shopify_customer_id: id }, { onConflict: "user_id" })
  return id
}

async function createCode(input: Record<string, unknown>): Promise<string> {
  const data = await admin<{
    discountCodeBasicCreate: { codeDiscountNode: { id: string } | null; userErrors: { field: string[]; message: string }[] }
  }>(
    `mutation Create($input: DiscountCodeBasicInput!) {
      discountCodeBasicCreate(basicCodeDiscount: $input) { codeDiscountNode { id } userErrors { field message } }
    }`,
    { input },
  )
  const node = data.discountCodeBasicCreate.codeDiscountNode
  if (!node) throw new Error(data.discountCodeBasicCreate.userErrors.map((e) => e.message).join(" ; "))
  return node.id
}

async function deactivate(id: string) {
  const data = await admin<{ discountCodeDeactivate: { userErrors: { message: string }[] } }>(
    `mutation Off($id: ID!) { discountCodeDeactivate(id: $id) { userErrors { message } } }`,
    { id },
  )
  const errors = data.discountCodeDeactivate.userErrors
  if (errors.length) throw new Error(errors.map((e) => e.message).join(" ; "))
}

// Articles sur lesquels un bon ou l'anniversaire s'applique : la collection choisie par VANORA, sinon toute la boutique.
// Shopify calcule alors le minimum d'achat sur les seuls articles de cette collection.
async function eligibleItems(db: SupabaseClient): Promise<Record<string, unknown>> {
  const { data: handle, error } = await db.rpc("cercle_eligible_collection")
  if (error && error.code !== "PGRST202") throw new Error(error.message)
  if (!handle) return { all: true }
  const found = await admin<{ collectionByIdentifier: { id: string } | null }>(
    `query Eligible($handle: String!) { collectionByIdentifier(identifier: { handle: $handle }) { id } }`,
    { handle },
  )
  // Collection supprimée ou renommée : aucun bon n'est ouvert à toute la boutique par erreur
  if (!found.collectionByIdentifier) throw new Error(`Collection « ${handle} » introuvable dans Shopify`)
  return { collections: { add: [found.collectionByIdentifier.id] } }
}

// Bon ou anniversaire utilisé en boutique : son code est coupé dans Shopify avant tout enregistrement, puis on vérifie
// qu'il n'a pas déjà servi en ligne. Renvoie faux s'il a déjà servi.
export async function takeInStore(id: string): Promise<boolean> {
  // Déjà coupé lors d'un essai précédent : l'erreur est sans importance, c'est l'état relu qui compte
  const failure = await deactivate(id).then(() => null, (e) => e)
  const data = await admin<{ codeDiscountNode: { codeDiscount: { asyncUsageCount?: number; status?: string } } | null }>(
    `query Used($id: ID!) { codeDiscountNode(id: $id) { codeDiscount { ... on DiscountCodeBasic { asyncUsageCount status } } } }`,
    { id },
  )
  const code = data.codeDiscountNode?.codeDiscount
  if (code && code.status !== "EXPIRED") throw failure ?? new Error(`Code encore ${code.status}`)
  return (code?.asyncUsageCount ?? 0) === 0
}

// L'achat en boutique n'a pas pu être enregistré : le client retrouve son avantage
export async function giveBack(id: string) {
  const data = await admin<{ discountCodeActivate: { userErrors: { message: string }[] } }>(
    `mutation On($id: ID!) { discountCodeActivate(id: $id) { userErrors { message } } }`,
    { id },
  )
  const errors = data.discountCodeActivate.userErrors
  if (errors.length) throw new Error(errors.map((e) => e.message).join(" ; "))
}

// Met Shopify à jour pour un membre : nouveaux bons et anniversaire à créer, bons annulés ou en pause à couper
export async function syncMemberCodes(db: SupabaseClient, userId: string) {
  await cutIfNotVip(db, userId)
  const { data: rules } = await db.from("cercle_rules").select("voucher_min_cents").eq("id", 1).single()
  const [{ data: vouchers }, { data: birthdays }, { data: cancelled }] = await Promise.all([
    db.from("cercle_vouchers").select("*").eq("user_id", userId).eq("status", "disponible").is("shopify_discount_id", null),
    db.from("cercle_birthdays").select("*").eq("user_id", userId).eq("status", "disponible").is("shopify_discount_id", null),
    db.from("cercle_vouchers").select("id, shopify_discount_id").eq("user_id", userId).in("status", ["annule", "suspendu"])
      .not("shopify_discount_id", "is", null).eq("shopify_deactivated", false),
  ])
  const now = new Date()
  const pending = [...(vouchers ?? []), ...(birthdays ?? [])].filter((x) => new Date(x.expires_at ?? x.ends_at) > now)
  if (pending.length === 0 && (cancelled ?? []).length === 0) return
  const customer = pending.length > 0 ? await shopifyCustomer(db, userId) : null
  const items = pending.length > 0 ? await eligibleItems(db) : null

  for (const v of (vouchers ?? []).filter((x) => new Date(x.expires_at) > now)) {
    const id = await createCode({
      title: `Le Cercle — bon de ${euros(v.value_cents)} €`,
      code: v.code,
      startsAt: now.toISOString(),
      endsAt: v.expires_at,
      context: { customers: { add: [customer] } },
      customerGets: { value: { discountAmount: { amount: euros(v.value_cents), appliesOnEachItem: false } }, items },
      minimumRequirement: { subtotal: { greaterThanOrEqualToSubtotal: euros(rules?.voucher_min_cents ?? 15000) } },
      usageLimit: 1,
      appliesOncePerCustomer: true,
      combinesWith: noCombination,
    })
    await db.from("cercle_vouchers").update({ shopify_discount_id: id }).eq("id", v.id)
  }
  for (const b of (birthdays ?? []).filter((x) => new Date(x.ends_at) > now)) {
    const id = await createCode({
      title: `Le Cercle — anniversaire −${b.rate} %`,
      code: b.code,
      startsAt: b.starts_at,
      endsAt: b.ends_at,
      context: { customers: { add: [customer] } },
      customerGets: { value: { percentage: b.rate / 100 }, items },
      usageLimit: 1,
      appliesOncePerCustomer: true,
      combinesWith: noCombination,
    })
    await db.from("cercle_birthdays").update({ shopify_discount_id: id }).eq("id", b.id)
  }
  // Bon annulé, ou en pause pendant un retour : il ne doit plus passer nulle part. Rétabli, il recevra un nouveau code
  for (const c of cancelled ?? []) {
    await deactivate(c.shopify_discount_id)
    await db.from("cercle_vouchers").update({ shopify_deactivated: true }).eq("id", c.id)
  }
}

// Tarif privé VIP : un code par membre et par offre, limité aux variantes autorisées
export async function vipCode(db: SupabaseClient, userId: string, offerId: string): Promise<string> {
  const { data: existing } = await db.from("cercle_vip_codes").select("code, shopify_discount_id")
    .eq("user_id", userId).eq("offer_id", offerId).maybeSingle()
  // Statut et offre vérifiés à chaque demande, même si le code existe déjà
  const { data: tier } = await db.rpc("cercle_tier", { p_user: userId })
  if (tier !== "vip") throw new Error("RESERVE_VIP")
  const { data: offer } = await db.from("cercle_vip_offers").select("*").eq("id", offerId).eq("state", "active").maybeSingle()
  const now = new Date()
  if (!offer || (offer.starts_at && new Date(offer.starts_at) > now) || (offer.ends_at && new Date(offer.ends_at) <= now)
    || (offer.stock !== null && offer.stock <= 0)) {
    throw new Error("OFFRE_INDISPONIBLE")
  }
  if (existing?.shopify_discount_id) return existing.code
  const customer = await shopifyCustomer(db, userId)
  const code = existing?.code ?? `VIP-${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`
  const id = await createCode({
    title: `Le Cercle VIP — ${offer.title}`,
    code,
    startsAt: now.toISOString(),
    ...(offer.ends_at ? { endsAt: offer.ends_at } : {}),
    context: { customers: { add: [customer] } },
    customerGets: { value: { percentage: offer.rate / 100 }, items: { products: { productVariantsToAdd: offer.variants } } },
    ...(offer.quota_per_account ? { usageLimit: offer.quota_per_account, appliesOncePerCustomer: offer.quota_per_account === 1 } : {}),
    // Plusieurs références VIP sur la même commande, jamais avec un bon, l'anniversaire ou une autre promotion
    combinesWith: { orderDiscounts: false, productDiscounts: true, shippingDiscounts: false },
  })
  await db.from("cercle_vip_codes").upsert(
    { user_id: userId, offer_id: offerId, code, shopify_discount_id: id },
    { onConflict: "user_id,offer_id" },
  )
  return code
}

// Coupe des codes VIP dans Shopify et prépare un nouveau code pour une éventuelle reprise
async function cutCodes(db: SupabaseClient, rows: { id: string; code: string; old_codes: string[]; shopify_discount_id: string }[]) {
  for (const row of rows) {
    await deactivate(row.shopify_discount_id)
    const { error } = await db.from("cercle_vip_codes").update({
      code: `VIP-${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
      old_codes: [...row.old_codes, row.code],
      shopify_discount_id: null,
    }).eq("id", row.id)
    if (error) throw new Error(error.message)
  }
  return rows.length
}

// Offre suspendue ou terminée : aucun code déjà distribué ne doit encore passer, ni sur le site ni en caisse
export async function cutOffer(db: SupabaseClient, offerId: string) {
  const { data } = await db.from("cercle_vip_codes").select("id, code, old_codes, shopify_discount_id")
    .eq("offer_id", offerId).not("shopify_discount_id", "is", null)
  return await cutCodes(db, data ?? [])
}

// Membre qui n'est plus VIP : ses codes privés sont coupés
export async function cutIfNotVip(db: SupabaseClient, userId: string) {
  const { data } = await db.from("cercle_vip_codes").select("id, code, old_codes, shopify_discount_id")
    .eq("user_id", userId).not("shopify_discount_id", "is", null)
  if (!data?.length) return 0
  const { data: tier, error } = await db.rpc("cercle_tier", { p_user: userId })
  if (error || tier === "vip") return 0
  return await cutCodes(db, data)
}
