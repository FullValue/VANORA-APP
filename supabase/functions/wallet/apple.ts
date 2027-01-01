// Carte Apple Wallet : fabrication du fichier .pkpass signé et envoi des mises à jour aux iPhone.
// Secrets Supabase : APPLE_PASS_P12 (certificat « Pass Type ID » exporté en .p12, encodé en base64)
// et APPLE_PASS_P12_PASSWORD (son mot de passe, vide s'il n'en a pas).
import forge from "npm:node-forge@1.3.1"
import { zipSync } from "npm:fflate@0.8.2"
import { images } from "./images.ts"
import type { Card, Look } from "./card.ts"

type Signer = {
  cert: forge.pki.Certificate
  key: forge.pki.PrivateKey
  wwdr: forge.pki.Certificate
  passTypeId: string
  teamId: string
  certPem: string
  keyPem: string
}

let signer: Promise<Signer> | null = null

export const appleConfigured = () => Boolean(Deno.env.get("APPLE_PASS_P12"))

// Certificat intermédiaire d'Apple (public), exigé dans chaque signature de carte
async function loadWwdr() {
  const res = await fetch("https://www.apple.com/certificateauthority/AppleWWDRCAG4.cer")
  if (!res.ok) throw new Error(`Certificat Apple WWDR indisponible (${res.status})`)
  const der = new Uint8Array(await res.arrayBuffer())
  return forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.binary.raw.encode(der)))
}

async function loadSigner(): Promise<Signer> {
  const p12b64 = Deno.env.get("APPLE_PASS_P12")
  if (!p12b64) throw new Error("APPLE_PASS_P12 manquant")
  const p12 = forge.pkcs12.pkcs12FromAsn1(
    forge.asn1.fromDer(forge.util.decode64(p12b64.replace(/\s+/g, ""))),
    Deno.env.get("APPLE_PASS_P12_PASSWORD") ?? "",
  )
  const cert = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag]?.[0]?.cert
  const key = (
    p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0] ??
    p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag]?.[0]
  )?.key
  if (!cert || !key) throw new Error("Le fichier .p12 ne contient pas le certificat et sa clé")
  // Le certificat porte lui-même l'identifiant de carte (UID) et l'équipe Apple (OU)
  const passTypeId = Deno.env.get("APPLE_PASS_TYPE_ID") ??
    String(cert.subject.getField({ type: "0.9.2342.19200300.100.1.1" })?.value ?? "")
  const teamId = Deno.env.get("APPLE_TEAM_ID") ?? String(cert.subject.getField("OU")?.value ?? "")
  if (!passTypeId.startsWith("pass.") || !teamId) {
    throw new Error("Le certificat n'est pas un certificat « Pass Type ID »")
  }
  return {
    cert,
    key,
    wwdr: await loadWwdr(),
    passTypeId,
    teamId,
    certPem: forge.pki.certificateToPem(cert),
    keyPem: forge.pki.privateKeyToPem(key),
  }
}

export function getSigner() {
  signer ??= loadSigner().catch((e) => {
    signer = null
    throw e
  })
  return signer
}

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

const sha1 = async (data: Uint8Array<ArrayBuffer>) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", data)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")

const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

// --- Cartes en pierre du Cercle : images rangées dans le stockage public (media/wallet/v2)
type Files = Record<string, Uint8Array<ArrayBuffer>>
const TIERS = {
  bronze: { name: "Bronze", background: "rgb(42, 23, 12)" },
  silver: { name: "Silver", background: "rgb(30, 31, 34)" },
  vip: { name: "VIP", background: "rgb(36, 24, 12)" },
}
const artCache = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()

function art(name: string) {
  let file = artCache.get(name)
  if (!file) {
    file = fetch(`${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/media/wallet/v2/${name}`).then(async (res) => {
      if (!res.ok) throw new Error(`Image Wallet ${name} : ${res.status}`)
      return new Uint8Array(await res.arrayBuffer())
    })
    file.catch(() => artCache.delete(name))
    // Le serveur garde peu d'images à la fois
    if (artCache.size > 12) artCache.delete(artCache.keys().next().value!)
    artCache.set(name, file)
  }
  return file
}

async function stoneCard(c: NonNullable<Card["cercle"]>, card: Card, backFields: unknown[]) {
  const look = TIERS[c.tier]
  // Un cran tous les dix points ; un bon à utiliser remplit le logo. En VIP, le logo est toujours en or.
  const level = Math.max(0, Math.min(20, Math.floor((c.points / c.goal) * 20)))
  const full = String(c.voucher ? 20 : level).padStart(2, "0")
  const poster = c.tier === "vip" ? "affiche-vip" : `affiche-${c.tier}-${full}`
  const strip = `bandeau-${c.tier}-${full}`
  const [poster2, poster3, strip2, strip3] = await Promise.all(
    [`${poster}@2x.png`, `${poster}@3x.png`, `${strip}@2x.png`, `${strip}@3x.png`].map(art),
  )
  const points = {
    key: "points",
    label: "Points",
    value: `${c.points} / ${c.goal}`,
    changeMessage: "Votre solde VANORA : %@ points.",
  }
  const header = c.voucher ? { key: "voucher", label: "Bon à utiliser", value: c.voucher, changeMessage: "Un bon de %@ vous attend." } : points
  const member = { key: "member", label: "Membre", value: card.name ?? card.memberCode }
  const reward = c.voucher
    ? { ...points, textAlignment: "PKTextAlignmentRight" }
    : { key: "reward", label: "À débloquer", value: c.reward, textAlignment: "PKTextAlignmentRight" }
  const tier = { key: "tier", value: c.name ?? look.name }
  return {
    pass: {
      backgroundColor: look.background,
      foregroundColor: "rgb(251, 240, 220)",
      labelColor: "rgb(222, 206, 180)",
      // iOS 27 affiche l'image pleine carte ; les versions d'avant prennent la carte classique à bandeau
      posterGeneric: { headerFields: [header], primaryFields: [member, reward], footerFields: [tier], backFields },
      storeCard: {
        headerFields: [header],
        secondaryFields: [member, { ...tier, label: "Statut", textAlignment: "PKTextAlignmentRight" }],
        auxiliaryFields: [{ ...reward, textAlignment: "PKTextAlignmentLeft" }],
        backFields,
      },
    },
    files: {
      "artwork@2x.png": poster2,
      "artwork@3x.png": poster3,
      "strip@2x.png": strip2,
      "strip@3x.png": strip3,
      "primaryLogo.png": fromBase64(images["primary-logo.png"]),
      "primaryLogo@2x.png": fromBase64(images["primary-logo@2x.png"]),
      "primaryLogo@3x.png": fromBase64(images["primary-logo@3x.png"]),
    } as Files,
  }
}

// La carte simple d'avant le Cercle : couleurs réglées dans l'admin
function plainCard(card: Card, look: Look, backFields: unknown[]) {
  const secondary = [{ key: "member", label: "MEMBRE", value: card.name ?? card.memberCode }]
  if (card.vip) secondary.push({ key: "status", label: "STATUT", value: "Cercle VIP" })
  return {
    pass: {
      backgroundColor: rgb(look.background),
      foregroundColor: rgb(look.foreground),
      labelColor: rgb(look.label),
      storeCard: {
        headerFields: [{
          key: "points",
          label: "POINTS",
          value: card.points,
          changeMessage: "Votre solde VANORA est de %@ points.",
        }],
        secondaryFields: secondary,
        auxiliaryFields: card.nextReward
          ? [{
            key: "next",
            label: "PROCHAINE RÉCOMPENSE",
            value: `${card.nextReward.title} · encore ${card.nextReward.points - card.points} pts`,
          }]
          : [],
        backFields,
      },
    },
    files: {} as Files,
  }
}

// webServiceURL absent : carte d'essai, qui ne se met pas à jour
export async function buildPkpass(card: Card, look: Look, webServiceURL: string | null): Promise<Uint8Array<ArrayBuffer>> {
  const s = await getSigner()
  const backFields = look.back.map((f, i) => ({ key: `back${i}`, label: f.label, value: f.value }))
  const design = card.cercle ? await stoneCard(card.cercle, card, backFields) : plainCard(card, look, backFields)
  const pass = {
    formatVersion: 1,
    passTypeIdentifier: s.passTypeId,
    teamIdentifier: s.teamId,
    serialNumber: card.serial,
    ...(webServiceURL ? { authenticationToken: card.authToken, webServiceURL } : {}),
    organizationName: look.organization,
    description: `Carte membre ${look.organization}`,
    sharingProhibited: true,
    barcodes: [{
      format: "PKBarcodeFormatQR",
      message: card.memberCode,
      messageEncoding: "iso-8859-1",
      altText: card.memberCode,
    }],
    ...design.pass,
  }

  const logo = card.cercle || look.darkBackground ? "logo-light" : "logo-dark"
  const files: Files = {
    "pass.json": new TextEncoder().encode(JSON.stringify(pass)),
    "icon.png": fromBase64(images["icon.png"]),
    "icon@2x.png": fromBase64(images["icon@2x.png"]),
    "icon@3x.png": fromBase64(images["icon@3x.png"]),
    "logo.png": fromBase64(images[`${logo}.png`]),
    "logo@2x.png": fromBase64(images[`${logo}@2x.png`]),
    "logo@3x.png": fromBase64(images[`${logo}@3x.png`]),
    ...design.files,
  }
  const manifest: Record<string, string> = {}
  for (const [name, data] of Object.entries(files)) manifest[name] = await sha1(data)
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest))

  // Signature PKCS#7 détachée du manifeste, avec le certificat intermédiaire d'Apple
  const p7 = forge.pkcs7.createSignedData()
  p7.content = forge.util.createBuffer(forge.util.binary.raw.encode(manifestBytes))
  p7.addCertificate(s.cert)
  p7.addCertificate(s.wwdr)
  p7.addSigner({
    key: s.key as forge.pki.rsa.PrivateKey,
    certificate: s.cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
    ],
  })
  p7.sign({ detached: true })
  const signature = forge.util.binary.raw.decode(forge.asn1.toDer(p7.toAsn1()).getBytes())

  return zipSync({ ...files, "manifest.json": manifestBytes, signature }) as Uint8Array<ArrayBuffer>
}

// Prévient un iPhone que la carte a changé : il vient ensuite relire la carte lui-même
export async function pushToDevice(pushToken: string): Promise<number> {
  const s = await getSigner()
  // deno-lint-ignore no-explicit-any
  const createHttpClient = (Deno as any).createHttpClient
  if (!createHttpClient) throw new Error("Envoi vers Apple indisponible sur ce serveur")
  let client
  try {
    client = createHttpClient({ cert: s.certPem, key: s.keyPem, http2: true, http1: false })
  } catch {
    client = createHttpClient({ certChain: s.certPem, privateKey: s.keyPem })
  }
  try {
    const res = await fetch(`https://api.push.apple.com/3/device/${pushToken}`, {
      method: "POST",
      headers: { "apns-topic": s.passTypeId },
      body: "{}",
      // @ts-ignore option propre à Deno
      client,
    })
    await res.body?.cancel()
    return res.status
  } finally {
    client.close?.()
  }
}
