import { useSyncExternalStore } from "react"
import { App as NativeApp } from "@capacitor/app"
import { Browser } from "@capacitor/browser"
import { Capacitor, CapacitorHttp } from "@capacitor/core"
import { invokeFunction } from "../backend"
import {
  buildNotifications,
  type CustomerOrder,
  type OrderNotification,
} from "./orderTracking"

// Connexion du client à son compte Shopify (OAuth PKCE, client public, sans secret dans l'app)
// puis lecture de ses commandes. Shopify envoie le code de connexion et garde les mots de passe.
const env = import.meta.env ?? {}
const domain: string | undefined = env.VITE_SHOPIFY_STORE_DOMAIN
const clientId: string | undefined = env.VITE_SHOPIFY_CUSTOMER_CLIENT_ID
const isNative = Capacitor.isNativePlatform()
const NATIVE_REDIRECT = "shop.96571490650.app://callback"

// Dans l'app native, les appels passent par la couche réseau du téléphone
async function request(
  url: string,
  init: { method?: string; headers?: Record<string, string>; form?: Record<string, string>; json?: unknown } = {},
): Promise<{ ok: boolean; status: number; json: () => Promise<any> }> {
  if (isNative) {
    const res = await CapacitorHttp.request({
      url,
      method: init.method ?? "GET",
      headers: init.headers,
      data: init.form ?? init.json,
    })
    const data = typeof res.data === "string" ? JSON.parse(res.data || "null") : res.data
    return { ok: res.status < 400, status: res.status, json: async () => data }
  }
  return fetch(url, {
    method: init.method,
    headers: init.headers,
    body: init.form ? new URLSearchParams(init.form) : init.json ? JSON.stringify(init.json) : undefined,
  })
}

export const customerAccountsConfigured = Boolean(domain && clientId)

const TOKENS_KEY = "vanora.customer.tokens.v1"
const LAST_READ_KEY = "vanora.notifications.read.v1"
const PENDING_KEY = "vanora.customer.pending.v1"

type Tokens = {
  accessToken: string
  refreshToken?: string
  idToken?: string
  expiresAt: number
}

export type OrdersState = {
  status: "unavailable" | "signedOut" | "loading" | "ready" | "error"
  orders: CustomerOrder[]
  notifications: OrderNotification[]
  unread: number
  customerName: string | null
  error: string | null
}

const safe = {
  get(key: string, store: Storage = localStorage) {
    try {
      return store.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string, store: Storage = localStorage) {
    try {
      store.setItem(key, value)
    } catch {
      // Sans stockage, la session dure le temps de la page
    }
  },
  remove(key: string, store: Storage = localStorage) {
    try {
      store.removeItem(key)
    } catch {
      // Rien à retirer
    }
  },
}

let tokens: Tokens | null = (() => {
  try {
    return JSON.parse(safe.get(TOKENS_KEY) ?? "null")
  } catch {
    return null
  }
})()

const unreadOf = (notifications: OrderNotification[]) => {
  const lastRead = safe.get(LAST_READ_KEY) ?? ""
  return notifications.filter((n) => n.at > lastRead).length
}

let state: OrdersState = {
  status: !customerAccountsConfigured ? "unavailable" : tokens ? "loading" : "signedOut",
  orders: [],
  notifications: [],
  unread: 0,
  customerName: null,
  error: null,
}
const listeners = new Set<() => void>()

export function setOrdersState(next: Partial<OrdersState>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

export function useOrders() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

export const notificationsLastRead = () => safe.get(LAST_READ_KEY) ?? ""

// --- Commandes retrouvées sans compte : gardées sur l'appareil, relues auprès du serveur
type GuestReference = { email: string; orderName?: string; checkoutId?: string }
const GUESTS_KEY = "vanora.guest.orders.v1"
let accountOrders: CustomerOrder[] = []
let guestOrders: CustomerOrder[] = []

const guestReferences = (): GuestReference[] => {
  try {
    return JSON.parse(safe.get(GUESTS_KEY) ?? "[]")
  } catch {
    return []
  }
}

function publishOrders(next: Partial<OrdersState> = {}) {
  const seen = new Set<string>()
  const orders = [...accountOrders, ...guestOrders]
    .filter((o) => !seen.has(o.id) && Boolean(seen.add(o.id)))
    .sort((a, b) => b.processedAt.localeCompare(a.processedAt))
  const notifications = buildNotifications(orders)
  setOrdersState({ ...next, orders, notifications, unread: unreadOf(notifications) })
}

function forgetAccount(status: OrdersState["status"]) {
  accountOrders = []
  publishOrders({ status, customerName: null })
}

export async function refreshGuestOrders() {
  const references = guestReferences()
  if (references.length === 0) return
  const results = await Promise.allSettled(
    references.map((reference) =>
      invokeFunction<{ order: CustomerOrder | null }>("order-tracking", reference),
    ),
  )
  guestOrders = results.flatMap((r) => (r.status === "fulfilled" && r.value.order ? [r.value.order] : []))
  publishOrders()
}

function rememberReference(reference: GuestReference) {
  safe.set(GUESTS_KEY, JSON.stringify([...guestReferences(), reference]))
}

// Après un paiement dans l'app : la commande apparaît dès que Shopify l'a créée
export function rememberCheckout(checkoutId: string, email: string) {
  rememberReference({ checkoutId, email: email.trim().toLowerCase() })
  for (const delay of [4000, 12000, 30000]) {
    setTimeout(() => void refreshGuestOrders(), delay)
  }
}

export async function findOrder(orderName: string, email: string) {
  const reference = { orderName: orderName.trim(), email: email.trim().toLowerCase() }
  const { order } = await invokeFunction<{ order: CustomerOrder | null }>("order-tracking", reference)
  if (!order) throw new Error("Aucune commande ne correspond à ce numéro et à cet e-mail.")
  rememberReference(reference)
  guestOrders = [...guestOrders, order]
  publishOrders()
  return order
}

export function markNotificationsRead() {
  safe.set(LAST_READ_KEY, new Date().toISOString())
  setOrdersState({ unread: 0 })
}

const base64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")

const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)))

// Les adresses sont découvertes auprès de la boutique, comme le recommande Shopify
async function openIdConfig() {
  const res = await request(`https://${domain}/.well-known/openid-configuration`)
  if (!res.ok) throw new Error("Service de connexion indisponible.")
  return (await res.json()) as {
    authorization_endpoint: string
    token_endpoint: string
    end_session_endpoint: string
  }
}

const redirectUri = () =>
  isNative ? NATIVE_REDIRECT : env.VITE_SHOPIFY_CUSTOMER_REDIRECT_URI || `${location.origin}/`

export async function signIn() {
  const config = await openIdConfig()
  const verifier = randomToken()
  const authState = randomToken()
  const nonce = randomToken()
  safe.set(PENDING_KEY, JSON.stringify({ verifier, state: authState }))
  const challenge = base64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  )
  const url = new URL(config.authorization_endpoint)
  url.search = new URLSearchParams({
    client_id: clientId!,
    response_type: "code",
    redirect_uri: redirectUri(),
    scope: "openid email customer-account-api:full",
    state: authState,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    locale: "fr",
  }).toString()
  if (isNative) await Browser.open({ url: url.toString() })
  else location.assign(url.toString())
}

function saveTokens(body: {
  access_token: string
  refresh_token?: string
  id_token?: string
  expires_in?: number
}) {
  tokens = {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? tokens?.refreshToken,
    idToken: body.id_token ?? tokens?.idToken,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  }
  safe.set(TOKENS_KEY, JSON.stringify(tokens))
}

function forget() {
  tokens = null
  safe.remove(TOKENS_KEY)
}

async function tokenRequest(params: Record<string, string>) {
  const config = await openIdConfig()
  const res = await request(config.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    form: { client_id: clientId!, ...params },
  })
  if (!res.ok) throw new Error("La connexion a échoué. Veuillez réessayer.")
  saveTokens(await res.json())
}

// Retour de la page de connexion Shopify
export const isSignInReturn = () => new URLSearchParams(location.search).has("state")

async function finishSignIn(search: string) {
  const params = new URLSearchParams(search)
  const code = params.get("code")
  const returned = params.get("state")
  if (!returned) return
  const pending = JSON.parse(safe.get(PENDING_KEY) ?? "null")
  safe.remove(PENDING_KEY)
  if (!isNative) history.replaceState(null, "", location.pathname)
  if (!code || !pending || pending.state !== returned) {
    throw new Error("La connexion n’a pas abouti. Veuillez réessayer.")
  }
  await tokenRequest({
    grant_type: "authorization_code",
    code,
    code_verifier: pending.verifier,
    redirect_uri: redirectUri(),
  })
}

async function validAccessToken() {
  if (!tokens) return null
  if (tokens.expiresAt - Date.now() > 60_000) return tokens.accessToken
  if (!tokens.refreshToken) {
    forget()
    return null
  }
  try {
    await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refreshToken })
    return tokens.accessToken
  } catch {
    forget()
    return null
  }
}

const ordersQuery = `query CustomerOrders {
  customer {
    firstName
    orders(first: 30, reverse: true) {
      nodes {
        id name processedAt cancelledAt financialStatus fulfillmentStatus statusPageUrl
        totalPrice { amount currencyCode }
        shippingAddress { city zip }
        lineItems(first: 30) { nodes { name quantity variantTitle image { url } } }
        fulfillments(first: 10) {
          nodes {
            id status createdAt estimatedDeliveryAt latestShipmentStatus
            trackingInformation { company number url }
            events(first: 30) { nodes { id status happenedAt } }
          }
        }
      }
    }
  }
}`

export async function refreshOrders() {
  if (!customerAccountsConfigured) return
  const token = await validAccessToken()
  if (!token) {
    forgetAccount("signedOut")
    return
  }
  if (state.orders.length === 0) setOrdersState({ status: "loading", error: null })
  try {
    const discovery = await request(`https://${domain}/.well-known/customer-account-api`)
    const { graphql_api: endpoint } = (await discovery.json()) as { graphql_api: string }
    const res = await request(endpoint, {
      method: "POST",
      // Le jeton s'envoie tel quel, sans préfixe « Bearer »
      headers: { "Content-Type": "application/json", Authorization: token },
      json: { query: ordersQuery },
    })
    if (res.status === 401) {
      forget()
      forgetAccount("signedOut")
      return
    }
    const body = (await res.json()) as {
      data?: { customer: { firstName: string | null; orders: { nodes: CustomerOrder[] } } }
      errors?: { message: string }[]
    }
    if (body.errors?.length || !body.data) {
      throw new Error(body.errors?.[0]?.message ?? "Réponse invalide.")
    }
    accountOrders = body.data.customer.orders.nodes
    publishOrders({
      status: "ready",
      customerName: body.data.customer.firstName,
      error: null,
    })
  } catch (error) {
    console.warn("Commandes indisponibles", error)
    setOrdersState({ status: "error", error: "Impossible de récupérer vos commandes pour le moment." })
  }
}

export async function signOut() {
  const hint = tokens?.idToken
  forget()
  forgetAccount("signedOut")
  if (!customerAccountsConfigured || !hint) return
  const config = await openIdConfig()
  const url = new URL(config.end_session_endpoint)
  url.search = new URLSearchParams({
    id_token_hint: hint,
    post_logout_redirect_uri: redirectUri(),
  }).toString()
  if (isNative) await Browser.open({ url: url.toString() })
  else location.assign(url.toString())
}

const REFRESH_AFTER = 2 * 60 * 1000
let lastLoad = 0

export function startCustomerAccount() {
  void refreshGuestOrders()
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastLoad > REFRESH_AFTER) {
      lastLoad = Date.now()
      void refreshGuestOrders()
    }
  })
  if (!customerAccountsConfigured) return
  const load = () => {
    lastLoad = Date.now()
    void refreshOrders()
  }
  const finish = (search: string) => {
    setOrdersState({ status: "loading" })
    finishSignIn(search).then(load, (error: Error) =>
      setOrdersState({ status: "signedOut", error: error.message }),
    )
  }
  if (isNative) {
    // Shopify rouvre l'app à la fin de la connexion
    void NativeApp.addListener("appUrlOpen", ({ url }) => {
      if (!url.startsWith(NATIVE_REDIRECT)) return
      void Browser.close()
      finish(new URL(url).search)
    })
  }
  if (!isNative && isSignInReturn()) finish(location.search)
  else load()
  // Le statut d'un colis change sans que l'app le sache : on relit au retour dans l'app
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && tokens && Date.now() - lastLoad > REFRESH_AFTER) load()
  })
}
