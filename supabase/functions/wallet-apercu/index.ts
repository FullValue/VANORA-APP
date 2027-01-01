// Cartes Wallet d'essai, pour juger le rendu sur un vrai iPhone avant de changer celles des clients.
// Aucun accès à la base : noms et numéros inventés, la carte ne se met jamais à jour.
// Déploiement : supabase functions deploy wallet-apercu --no-verify-jwt ; à supprimer une fois le design validé.
//   GET /wallet-apercu/bronze-160 · silver-90 · vip-160 · bronze-bon
// Elle s'éteint d'elle-même à la date ci-dessous.
import { buildPkpass } from "../wallet/apple.ts"
import type { Card, Look } from "../wallet/card.ts"

const UNTIL = Date.parse("2027-01-15T00:00:00Z")

const look: Look = {
  organization: "VANORA",
  background: "#F3ECE2",
  foreground: "#2B241D",
  label: "#8A6F52",
  darkBackground: false,
  back: [{ label: "CARTE D’ESSAI", value: "Cette carte sert à vérifier le design. Elle ne donne droit à aucun avantage." }],
}
const people = {
  bronze: { name: "Clara Dupont", code: "VM1A2B3C4D5E", reward: "10\u00a0€" },
  silver: { name: "Yanis Morel", code: "VM7F03A9C21E", reward: "20\u00a0€" },
  vip: { name: "Inès Laurent", code: "VMC4E81B70D6", reward: "20\u00a0€" },
}

Deno.serve(async (req) => {
  const demo = new URL(req.url).pathname.replace(/^.*?\/wallet-apercu\/?/, "")
  const m = /^(bronze|silver|vip)-(\d{1,3}|bon)$/.exec(demo)
  if (req.method !== "GET" || Date.now() > UNTIL || !m) return new Response("Introuvable.", { status: 404 })
  const tier = m[1] as keyof typeof people
  const who = people[tier]
  const points = m[2] === "bon" ? 0 : Math.min(199, Number(m[2]))
  const card: Card = {
    serial: `essai-${tier}`,
    authToken: "",
    userId: "",
    points,
    memberCode: who.code,
    vip: tier === "vip",
    name: who.name,
    nextReward: null,
    updatedAt: new Date().toISOString(),
    cercle: { tier, name: null, points, goal: 200, reward: `Bon de ${who.reward}`, voucher: m[2] === "bon" ? who.reward : null },
  }
  try {
    return new Response(await buildPkpass(card, look, null), {
      headers: { "Content-Type": "application/vnd.apple.pkpass", "Content-Disposition": `attachment; filename="vanora-${demo}.pkpass"`, "Cache-Control": "no-store" },
    })
  } catch (e) {
    console.error(e)
    return new Response("La carte n’a pas pu être préparée.", { status: 500 })
  }
})
