// Carte Google Wallet : la carte est créée chez Google, puis le client l'ajoute par un lien signé.
// Secrets Supabase : GOOGLE_WALLET_ISSUER_ID (numéro d'émetteur de la console Google Pay & Wallet)
// et GOOGLE_WALLET_SERVICE_ACCOUNT (le fichier JSON du compte de service, collé tel quel).
import { importPKCS8, SignJWT } from "npm:jose@5.9.6"
import type { Card, Look } from "./card.ts"

const API = "https://walletobjects.googleapis.com/walletobjects/v1"
const CLASS_SUFFIX = "vanora_fidelite"

type ServiceAccount = { client_email: string; private_key: string }

export const googleConfigured = () =>
  Boolean(Deno.env.get("GOOGLE_WALLET_ISSUER_ID") && Deno.env.get("GOOGLE_WALLET_SERVICE_ACCOUNT"))

const account = (): ServiceAccount => JSON.parse(Deno.env.get("GOOGLE_WALLET_SERVICE_ACCOUNT")!)
const issuer = () => Deno.env.get("GOOGLE_WALLET_ISSUER_ID")!.trim()
const classId = () => `${issuer()}.${CLASS_SUFFIX}`
const objectId = (card: Card) => `${issuer()}.${card.serial}`

let token: { value: string; expires: number } | null = null

async function accessToken() {
  if (token && token.expires > Date.now() + 60_000) return token.value
  const sa = account()
  const key = await importPKCS8(sa.private_key, "RS256")
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/wallet_object.issuer" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key)
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(`Google refuse le compte de service : ${data.error_description ?? data.error}`)
  token = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 }
  return token.value
}

// Crée l'élément chez Google, ou le remplace s'il existe déjà
async function upsert(kind: "loyaltyClass" | "loyaltyObject", id: string, body: unknown) {
  const headers = { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" }
  const put = await fetch(`${API}/${kind}/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers,
    body: JSON.stringify(body),
  })
  if (put.ok) return
  if (put.status !== 404) throw new Error(`Google Wallet ${kind} : ${put.status} ${await put.text()}`)
  await put.body?.cancel()
  const post = await fetch(`${API}/${kind}`, { method: "POST", headers, body: JSON.stringify(body) })
  if (!post.ok) throw new Error(`Google Wallet ${kind} : ${post.status} ${await post.text()}`)
}

function classBody(look: Look, logoUrl: string) {
  return {
    id: classId(),
    issuerName: look.organization,
    programName: "Carte membre VANORA",
    programLogo: { sourceUri: { uri: logoUrl }, contentDescription: { defaultValue: { language: "fr", value: look.organization } } },
    hexBackgroundColor: look.background,
    countryCode: "FR",
    reviewStatus: "UNDER_REVIEW",
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
  }
}

function objectBody(card: Card, look: Look) {
  const modules = [{
    id: "next",
    header: "Prochaine récompense",
    body: card.nextReward
      ? `${card.nextReward.title} · encore ${card.nextReward.points - card.points} points`
      : "Toutes vos récompenses sont disponibles",
  }]
  if (card.vip) modules.push({ id: "vip", header: "Statut", body: "Cercle VIP" })
  return {
    id: objectId(card),
    classId: classId(),
    state: "ACTIVE",
    accountId: card.memberCode,
    accountName: card.name ?? card.memberCode,
    loyaltyPoints: { label: "Points", balance: { int: card.points } },
    barcode: { type: "QR_CODE", value: card.memberCode, alternateText: card.memberCode },
    textModulesData: [
      ...modules,
      ...look.back.map((b, i) => ({ id: `back${i}`, header: b.label, body: b.value })),
    ],
  }
}

// Lien « Ajouter à Google Wallet » : la carte existe déjà chez Google, le lien ne porte que son identifiant
export async function googleSaveUrl(card: Card, look: Look, logoUrl: string) {
  await upsert("loyaltyClass", classId(), classBody(look, logoUrl))
  await upsert("loyaltyObject", objectId(card), objectBody(card, look))
  const sa = account()
  const jwt = await new SignJWT({
    typ: "savetowallet",
    origins: [],
    payload: { loyaltyObjects: [{ id: objectId(card) }] },
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience("google")
    .setIssuedAt()
    .sign(await importPKCS8(sa.private_key, "RS256"))
  return `https://pay.google.com/gp/v/save/${jwt}`
}

// Met à jour la carte déjà enregistrée chez Google : le téléphone la rafraîchit tout seul
export async function googleUpdate(card: Card, look: Look, logoUrl: string, withClass: boolean) {
  if (withClass) await upsert("loyaltyClass", classId(), classBody(look, logoUrl))
  await upsert("loyaltyObject", objectId(card), objectBody(card, look))
}
