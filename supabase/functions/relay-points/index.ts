// Recherche des points relais Mondial Relay autour d'un code postal.
// Secrets requis : MONDIAL_RELAY_ENSEIGNE et MONDIAL_RELAY_PRIVATE_KEY.
// Déploiement : supabase functions deploy relay-points --no-verify-jwt
import { crypto } from "jsr:@std/crypto@1"
import { encodeHex } from "jsr:@std/encoding@1/hex"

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

const tag = (xml: string, name: string) =>
  xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1]?.trim() ?? ""

const decode = (text: string) =>
  text.replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  try {
    const body = await req.json()
    const zip = String(body.zip ?? "").trim()
    const country = String(body.countryCode ?? "FR").toUpperCase()
    if (!/^[A-Z0-9 -]{3,10}$/i.test(zip)) return reply({ error: "Merci d’indiquer un code postal valide." }, 400)
    if (!/^[A-Z]{2}$/.test(country)) return reply({ error: "Pays invalide." }, 400)

    // L'ordre de ces champs est imposé par Mondial Relay : la signature en dépend
    const fields: [string, string][] = [
      ["Enseigne", Deno.env.get("MONDIAL_RELAY_ENSEIGNE")!],
      ["Pays", country],
      ["NumPointRelais", ""],
      ["Ville", ""],
      ["CP", zip],
      ["Latitude", ""],
      ["Longitude", ""],
      ["Taille", ""],
      ["Poids", ""],
      ["Action", ""],
      ["DelaiEnvoi", "0"],
      ["RayonRecherche", ""],
      ["TypeActivite", ""],
      ["NACE", ""],
      ["NombreResultats", "15"],
    ]
    const toSign = fields.map(([, v]) => v).join("") + Deno.env.get("MONDIAL_RELAY_PRIVATE_KEY")
    const digest = await crypto.subtle.digest("MD5", new TextEncoder().encode(toSign))
    const security = encodeHex(digest).toUpperCase()
    const params = fields.map(([k, v]) => `<${k}>${v}</${k}>`).join("")
    const envelope = `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><WSI4_PointRelais_Recherche xmlns="http://www.mondialrelay.fr/webservice/">${params}<Security>${security}</Security></WSI4_PointRelais_Recherche></soap:Body></soap:Envelope>`

    const res = await fetch("https://api.mondialrelay.com/Web_Services.asmx", {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        SOAPAction: "http://www.mondialrelay.fr/webservice/WSI4_PointRelais_Recherche",
      },
      body: envelope,
    })
    const xml = await res.text()
    const stat = tag(xml, "STAT")
    if (stat !== "0") {
      console.error("Mondial Relay STAT", stat)
      return reply({ error: "La recherche de points relais est momentanément indisponible." }, 502)
    }
    const points = [...xml.matchAll(/<PointRelais_Details>([\s\S]*?)<\/PointRelais_Details>/g)]
      .map(([, p]) => ({
        id: tag(p, "Num"),
        name: decode(tag(p, "LgAdr1")),
        address1: decode(tag(p, "LgAdr3")),
        zip: tag(p, "CP"),
        city: decode(tag(p, "Ville")),
        countryCode: tag(p, "Pays") || country,
        distance: Number(tag(p, "Distance")) || null,
      }))
      .filter((p) => p.id && p.name)
    return reply({ points })
  } catch (error) {
    console.error(error)
    return reply({ error: "La recherche de points relais est momentanément indisponible." }, 500)
  }
})
