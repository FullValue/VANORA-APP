// Client Storefront API : transforme le panier de l'app en vrai panier Shopify et renvoie
// l'adresse du checkout. Paiement, livraison et confirmation sont gérés par Shopify.
// Seule une clé publique Storefront doit figurer ici : jamais de clé Admin dans l'app.
const env = import.meta.env ?? {}
const domain: string | undefined = env.VITE_SHOPIFY_STORE_DOMAIN
const token: string | undefined = env.VITE_SHOPIFY_STOREFRONT_TOKEN
const apiVersion: string = env.VITE_SHOPIFY_API_VERSION || "2026-10"

export const shopifyConfigured = Boolean(domain)

export type CheckoutLine = { handle: string; variant: string; quantity: number; attributes?: { key: string; value: string }[] }

export async function storefront<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  if (!domain) throw new Error("La boutique Shopify n’est pas encore connectée.")
  let response: Response
  try {
    response = await fetch(`https://${domain}/api/${apiVersion}/graphql.json`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "X-Shopify-Storefront-Access-Token": token } : {}),
      },
      body: JSON.stringify({ query, variables }),
    })
  } catch {
    throw new Error("Connexion impossible. Vérifiez votre réseau et réessayez.")
  }
  if (!response.ok) {
    throw new Error(`La boutique ne répond pas (erreur ${response.status}).`)
  }
  const body = (await response.json()) as {
    data?: T
    errors?: { message: string }[]
  }
  if (body.errors?.length || !body.data) {
    throw new Error(body.errors?.[0]?.message ?? "Réponse invalide de la boutique.")
  }
  return body.data
}

// « 50 Ml », « 50ml » et « 50 ml » désignent la même contenance
const sameLabel = (text: string) => text.toLowerCase().replace(/\s+/g, "")

type RemoteVariant = { id: string; title: string; availableForSale: boolean }

// Le catalogue local ne connaît pas les identifiants Shopify : on les retrouve à partir du produit
async function resolveVariants(lines: CheckoutLine[]) {
  const handles = [...new Set(lines.map((l) => l.handle))]
  const declarations = handles.map((_, i) => `$h${i}: String!`).join(", ")
  const fields = handles
    .map(
      (_, i) =>
        `p${i}: product(handle: $h${i}) { title variants(first: 100) { nodes { id title availableForSale } } }`,
    )
    .join("\n")
  const variables = Object.fromEntries(handles.map((h, i) => [`h${i}`, h]))
  const data = await storefront<
    Record<string, { title: string; variants: { nodes: RemoteVariant[] } } | null>
  >(`query Variants(${declarations}) {\n${fields}\n}`, variables)

  return lines.map((line) => {
    const product = data[`p${handles.indexOf(line.handle)}`]
    if (!product) {
      throw new Error(`« ${line.handle} » n’est plus disponible à la vente.`)
    }
    const variants = product.variants.nodes
    const match =
      variants.find((v) => sameLabel(v.title) === sameLabel(line.variant)) ??
      (variants.length === 1 ? variants[0] : undefined)
    if (!match) {
      throw new Error(`Le format ${line.variant} de ${product.title} est introuvable.`)
    }
    if (!match.availableForSale) {
      throw new Error(`${product.title} (${line.variant}) est épuisé.`)
    }
    return { merchandiseId: match.id, quantity: line.quantity, ...(line.attributes?.length ? { attributes: line.attributes } : {}) }
  })
}

// Client connecté dans l'app : son e-mail préremplit le paiement, et son identifiant suit la commande
// (attribut caché « _vanora_user ») pour qu'elle apparaisse dans « Mes commandes » et donne des points.
export type CheckoutBuyer = {
  email?: string | null
  userId?: string | null
  // Le Cercle : codes nominatifs choisis au panier et échantillons transmis à la préparation
  discountCodes?: string[]
  attributes?: { key: string; value: string }[]
}

export async function createCheckoutUrl(lines: CheckoutLine[], buyer: CheckoutBuyer = {}): Promise<string> {
  const input: Record<string, unknown> = { lines: await resolveVariants(lines) }
  if (buyer.email) input.buyerIdentity = { email: buyer.email, countryCode: "FR" }
  input.attributes = [
    { key: "_vanora_app", value: "1" },
    ...(buyer.userId ? [{ key: "_vanora_user", value: buyer.userId }] : []),
    ...(buyer.attributes ?? []),
  ]
  if (buyer.discountCodes?.length) input.discountCodes = buyer.discountCodes
  const data = await storefront<{
    cartCreate: {
      cart: { checkoutUrl: string } | null
      userErrors: { message: string }[]
    }
  }>(
    `mutation CreateCart($input: CartInput!) @inContext(country: FR, language: FR) {
      cartCreate(input: $input) {
        cart { checkoutUrl }
        userErrors { message }
      }
    }`,
    { input },
  )
  const { cart, userErrors } = data.cartCreate
  if (userErrors.length > 0) throw new Error(userErrors[0].message)
  if (!cart) throw new Error("Impossible de préparer le paiement.")
  return cart.checkoutUrl
}
