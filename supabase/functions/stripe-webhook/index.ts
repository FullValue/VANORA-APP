// Appelée par Stripe après un paiement réussi : enregistre la commande, que Vanora suit dans l'admin,
// ou émet la carte cadeau achetée.
// Si SHOPIFY_ADMIN_TOKEN est renseigné, la commande est aussi créée dans Shopify pour décompter le stock.
// Déploiement : supabase functions deploy stripe-webhook --no-verify-jwt
import Stripe from "npm:stripe@17"
import { createClient } from "npm:@supabase/supabase-js@2"
import { giftCardEmails, sendQuietly } from "../_shared/email.ts"
import { finishOrder } from "../_shared/order.ts"

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!)
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

Deno.serve(async (req) => {
  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(
      await req.text(),
      req.headers.get("stripe-signature") ?? "",
      Deno.env.get("STRIPE_WEBHOOK_SECRET")!,
    )
  } catch {
    return new Response("Signature invalide", { status: 400 })
  }
  if (event.type !== "payment_intent.succeeded") return new Response("ignoré")

  const intent = event.data.object as Stripe.PaymentIntent
  const checkoutId = intent.metadata.checkout_id
  if (!checkoutId) return new Response("sans commande")

  // Stripe peut renvoyer le même événement : une seule exécution prend la main
  const now = new Date()
  const claim = { status: "creation", stripe_intent: intent.id, error: null, claimed_at: now.toISOString() }
  let { data: claimed, error: claimError } = await db
    .from("checkouts")
    .update(claim)
    .eq("id", checkoutId)
    .in("status", ["en_attente", "erreur"])
    .select("*")
    .maybeSingle()
  if (claimError) return new Response("base indisponible", { status: 500 })
  if (!claimed) {
    // Prise en charge restée sans suite depuis 2 minutes : le serveur a planté, on reprend
    const retry = await db
      .from("checkouts")
      .update(claim)
      .eq("id", checkoutId)
      .eq("status", "creation")
      .lt("claimed_at", new Date(now.getTime() - 2 * 60 * 1000).toISOString())
      .select("*")
      .maybeSingle()
    if (retry.error) return new Response("base indisponible", { status: 500 })
    claimed = retry.data
  }
  if (!claimed) {
    const { data: current } = await db.from("checkouts").select("status").eq("id", checkoutId).maybeSingle()
    // Traitement en cours ailleurs : Stripe doit rappeler plus tard. Déjà commandée : terminé.
    return current?.status === "creation"
      ? new Response("en cours", { status: 503 })
      : new Response("déjà traité")
  }

  try {
    // La part réglée par carte cadeau ne passe pas par Stripe
    const expected = claimed.amount_cents - (claimed.gift_card_cents ?? 0)
    if (intent.amount_received !== expected) {
      throw new Error(`Montant reçu ${intent.amount_received}, attendu ${expected}`)
    }
    if (claimed.payload.kind === "vip_ticket") {
      // Billet ou acompte payé : la place est confirmée et le client prévenu par la base
      const { error: ticketError } = await db.rpc("confirm_vip_tickets", { p_checkout: checkoutId })
      if (ticketError) throw new Error(ticketError.message)
      const { error: saveError } = await db.from("checkouts").update({ status: "commandee" }).eq("id", checkoutId)
      if (saveError) throw new Error(saveError.message)
    } else if (claimed.payload.kind === "gift_card") {
      const { data: giftCode, error: issueError } = await db.rpc("issue_gift_card", { p_checkout: checkoutId })
      if (issueError) throw new Error(issueError.message)
      const { error: saveError } = await db.from("checkouts").update({ status: "commandee" }).eq("id", checkoutId)
      if (saveError) throw new Error(saveError.message)
      // Arrivé ici, la carte vient d'être émise : un rappel de Stripe sur une commande finie s'arrête avant
      {
        const [{ data: card }, { data: shop }] = await Promise.all([
          db.from("gift_cards").select("expires_at").eq("checkout_id", checkoutId).maybeSingle(),
          db.from("settings").select("email").eq("id", 1).maybeSingle(),
        ])
        const gift = claimed.payload.gift ?? {}
        await sendQuietly(
          ...giftCardEmails({
            code: giftCode,
            cents: claimed.amount_cents,
            buyerFirstName: claimed.payload.address.firstName,
            buyerEmail: claimed.email,
            recipientName: gift.recipientName,
            recipientEmail: gift.recipientEmail,
            message: gift.message,
            expiresAt: card?.expires_at,
            replyTo: shop?.email ?? null,
          }),
        )
      }
    } else {
      await finishOrder(db, claimed, intent.id, !intent.livemode)
    }
    return new Response("ok")
  } catch (error) {
    // Commande enregistrée mais absente de Shopify : signalée dans l'admin, et Stripe réessaiera
    console.error(error)
    await db
      .from("checkouts")
      .update({ status: "erreur", error: String(error).slice(0, 1000) })
      .eq("id", checkoutId)
    return new Response("commande non créée", { status: 500 })
  }
})
