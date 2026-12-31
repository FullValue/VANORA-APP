import { detachPush } from "./push"
import { useSyncExternalStore } from "react"
import { App as NativeApp } from "@capacitor/app"
import { Capacitor } from "@capacitor/core"
import type { User } from "@supabase/supabase-js"
import {
  backendMode,
  invokeFunction,
  fetchGiftCardForCheckout,
  fetchLoyalty,
  fetchMyBookings,
  fetchMyGiftCards,
  fetchMyLaunchAlerts,
  fetchMyTickets,
  fetchMyStockAlerts,
  setStockAlert,
  fetchMyVip,
  refreshContent,
  type EventTicket,
  type VipStatus,
  deleteNotification,
  fetchNotifications,
  readNotifications,
  watchNotifications,
  type NotificationRow,
  fetchMyOrders,
  redeemReward,
  requestFavor,
  requestRefund,
  supabase,
  trackBooking,
  trackOrder,
  type GiftCardRow,
  type Loyalty,
  type MyBooking,
} from "../backend"
import { demoMode, exitDemo } from "./demoMode"
import { syncCart } from "./cart"
import { syncFavorites } from "./favorites"
import {
  buildNotifications,
  fromTrackedOrder,
  type CustomerOrder,
  type OrderNotification,
} from "./orderTracking"

// Compte client (Supabase) : inscription, connexion, profil et commandes.
// Les commandes passées sans compte restent retrouvables avec leur numéro et leur e-mail.
const isNative = Capacitor.isNativePlatform()
const AUTH_RETURN = "shop.96571490650.app://auth"
const LAST_READ_KEY = "vanora.notifications.read.v1"
const GUESTS_KEY = "vanora.guest.orders.v1"
const GUEST_BOOKINGS_KEY = "vanora.guest.bookings.v1"
const GUEST_GIFTS_KEY = "vanora.guest.gifts.v1"

export type CustomerProfile = {
  firstName: string
  lastName: string
  phone: string
  address1: string
  address2: string
  zip: string
  city: string
  countryCode: string
}

export type Customer = CustomerProfile & { email: string }

export type OrdersState = {
  status: "unavailable" | "signedOut" | "loading" | "ready" | "error"
  orders: CustomerOrder[]
  bookings: MyBooking[]
  loyalty: Loyalty | null
  giftCards: GiftCardRow[]
  launchAlerts: string[]
  vip: VipStatus | null
  tickets: EventTicket[]
  stockAlerts: string[]
  inbox: NotificationRow[]
  // Fil du compte indisponible : le suivi se calcule alors à partir des commandes
  inboxReady: boolean
  liveNotification: NotificationRow | null
  notifications: OrderNotification[]
  unread: number
  customerName: string | null
  customer: Customer | null
  passwordRecovery: boolean
  error: string | null
}

const safe = {
  get(key: string) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key)
    } catch {
      // Rien à retirer
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {
      // Sans stockage, l'information dure le temps de la visite
    }
  },
}

let state: OrdersState = {
  status: supabase ? "loading" : "unavailable",
  orders: [],
  bookings: [],
  loyalty: null,
  giftCards: [],
  launchAlerts: [],
  vip: null,
  tickets: [],
  stockAlerts: [],
  inbox: [],
  inboxReady: false,
  liveNotification: null,
  notifications: [],
  unread: 0,
  customerName: null,
  customer: null,
  passwordRecovery: false,
  error: null,
}
const listeners = new Set<() => void>()

function setOrdersState(next: Partial<OrdersState>) {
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

const unreadOf = (notifications: OrderNotification[]) => {
  const lastRead = notificationsLastRead()
  return notifications.filter((n) => n.at > lastRead).length
}

export function markNotificationsRead() {
  const now = new Date().toISOString()
  safe.set(LAST_READ_KEY, now)
  setOrdersState({ unread: 0 })
  // Lu sur un appareil, lu sur tous : gardé avec le compte
  if (state.customer) void supabase?.auth.updateUser({ data: { notifications_read_at: now } })
}

// --- Commandes
type GuestReference = { email: string; reference: string }
let accountOrders: CustomerOrder[] = []
let guestOrders: CustomerOrder[] = []

const guestReferences = (): GuestReference[] => {
  try {
    const stored = JSON.parse(safe.get(GUESTS_KEY) ?? "[]")
    // Les anciennes références sans le champ attendu sont ignorées
    return Array.isArray(stored) ? stored.filter((r) => r?.reference && r?.email) : []
  } catch {
    return []
  }
}

function publishOrders(next: Partial<OrdersState> = {}) {
  const seen = new Set<string>()
  const orders = [...accountOrders, ...guestOrders]
    .filter((o) => !seen.has(o.id) && Boolean(seen.add(o.id)))
    .sort((a, b) => b.processedAt.localeCompare(a.processedAt))
  // Connecté, le suivi de ses commandes arrive par le fil du compte : seules les autres se calculent ici
  const followed = state.customer && state.inboxReady
    ? orders.filter((o) => !accountOrders.some((own) => own.id === o.id))
    : orders
  const notifications = buildNotifications(followed)
  setOrdersState({ ...next, orders, notifications, unread: unreadOf(notifications) })
}

type GuestBooking = { code: string; email: string }

const guestBookings = (): GuestBooking[] => {
  try {
    const stored = JSON.parse(safe.get(GUEST_BOOKINGS_KEY) ?? "[]")
    return Array.isArray(stored) ? stored.filter((r) => r?.code && r?.email) : []
  } catch {
    return []
  }
}

// Une réponse arrivée après un changement de compte ne doit jamais s'afficher
const accountChanged = (email: string | undefined) => state.customer?.email !== email

async function refreshBookings() {
  const who = state.customer?.email
  const [mine, ...guests] = await Promise.allSettled([
    state.customer ? fetchMyBookings() : Promise.resolve([]),
    ...guestBookings().map((r) => trackBooking(r.code, r.email)),
  ])
  if (accountChanged(who)) return
  const own = mine.status === "fulfilled" ? (mine.value as MyBooking[]) : []
  const found = guests.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value as MyBooking] : []))
  const seen = new Set<string>()
  setOrdersState({
    bookings: [...own, ...found]
      .filter((b) => !seen.has(b.code) && Boolean(seen.add(b.code)))
      .sort((a, b) => b.starts_at.localeCompare(a.starts_at)),
  })
}

type GuestGift = { checkoutId: string; email: string }

const guestGifts = (): GuestGift[] => {
  try {
    const stored = JSON.parse(safe.get(GUEST_GIFTS_KEY) ?? "[]")
    return Array.isArray(stored) ? stored.filter((r) => r?.checkoutId && r?.email) : []
  } catch {
    return []
  }
}

async function refreshGiftCards() {
  const who = state.customer?.email
  const [mine, ...guests] = await Promise.allSettled([
    state.customer ? fetchMyGiftCards() : Promise.resolve([]),
    ...guestGifts().map((r) => fetchGiftCardForCheckout(r.checkoutId, r.email)),
  ])
  if (accountChanged(who)) return
  const own = mine.status === "fulfilled" ? (mine.value as GiftCardRow[]) : []
  const found = guests.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value as GiftCardRow] : []))
  const seen = new Set<string>()
  setOrdersState({
    giftCards: [...own, ...found]
      .filter((c) => !seen.has(c.code) && Boolean(seen.add(c.code)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
  })
}

async function refreshInbox() {
  const who = state.customer?.email
  if (!who) {
    setOrdersState({ inbox: [], inboxReady: false })
    return
  }
  try {
    const inbox = await fetchNotifications("client")
    if (!accountChanged(who)) {
      setOrdersState({ inbox, inboxReady: true })
      publishOrders()
    }
  } catch {
    if (!accountChanged(who)) setOrdersState({ inboxReady: false })
  }
}

export async function readInbox(ids: string[] | null) {
  const now = new Date().toISOString()
  setOrdersState({
    inbox: state.inbox.map((n) => (!n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: now } : n)),
  })
  await readNotifications("client", ids).catch(() => refreshInbox())
}

export async function removeFromInbox(id: string) {
  setOrdersState({ inbox: state.inbox.filter((n) => n.id !== id) })
  await deleteNotification(id).catch(() => refreshInbox())
}

export function dismissLiveNotification() {
  setOrdersState({ liveNotification: null })
}

let stopWatching: (() => void) | null = null

function watchInbox(userId: string | null) {
  stopWatching?.()
  stopWatching = null
  if (!userId) return
  stopWatching = watchNotifications(userId, (row) => {
    if (row.audience === "client" && row.user_id === userId) {
      setOrdersState({ liveNotification: row })
      void refreshOrders()
    }
  })
}

// Après l'achat d'une carte : un client connecté la retrouve par son compte
export function rememberGiftPurchase(checkoutId: string, email: string) {
  if (!state.customer) {
    const others = guestGifts().filter((r) => r.checkoutId !== checkoutId)
    safe.set(GUEST_GIFTS_KEY, JSON.stringify([...others, { checkoutId, email: email.trim().toLowerCase() }]))
  }
  for (const delay of [3000, 8000, 20000]) {
    setTimeout(() => void refreshGiftCards(), delay)
  }
}

// Alerte de retour en stock : rattachée au compte, le client est prévenu par notification
export async function toggleStockAlert(handle: string, title: string) {
  const { data } = (await supabase?.auth.getUser()) ?? { data: { user: null } }
  const user = data.user
  if (!user) throw new Error("Connectez-vous pour être prévenu.")
  const on = !state.stockAlerts.includes(handle)
  await setStockAlert(user.id, handle, title, on)
  setOrdersState({ stockAlerts: on ? [...state.stockAlerts, handle] : state.stockAlerts.filter((h) => h !== handle) })
}

export async function sendFavorRequest(message: string, products: { handle: string; title: string }[]) {
  await requestFavor(message, products)
  await refreshInbox()
}

export async function redeemLoyaltyReward(rewardId: string) {
  setOrdersState({ loyalty: await redeemReward(rewardId) })
  await refreshGiftCards()
}

// Après une réservation : un client connecté la retrouve par son compte
export function rememberBooking(code: string, email: string) {
  if (!state.customer) {
    const others = guestBookings().filter((r) => r.code !== code)
    safe.set(GUEST_BOOKINGS_KEY, JSON.stringify([...others, { code, email: email.trim().toLowerCase() }]))
  }
  void refreshBookings()
}

// Retour de la page de paiement Shopify : la commande arrive par webhook quelques secondes après.
// Si une commande absente avant l'ouverture du paiement apparaît, le panier est vidé et elle est renvoyée.
export const knownOrders = () => new Set(state.orders.map((o) => o.id))

export async function afterShopifyCheckout(known: Set<string>, clearCart: () => void): Promise<CustomerOrder | null> {
  // Le paiement a été ouvert juste avant : une nouvelle commande de la dernière demi-heure est celle-ci
  const since = Date.now() - 30 * 60 * 1000
  for (const wait of [0, 4000, 10000, 20000]) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
    await refreshOrders()
    const fresh = state.orders.find((o) => !known.has(o.id) && new Date(o.processedAt).getTime() >= since)
    if (fresh) {
      clearCart()
      return fresh
    }
  }
  return null
}

export async function refreshOrders() {
  const references = guestReferences()
  const who = state.customer?.email
  void refreshBookings()
  void refreshGiftCards()
  void refreshInbox()
  if (state.customer) {
    fetchMyLaunchAlerts().then(
      (launchAlerts) => {
        if (!accountChanged(who)) setOrdersState({ launchAlerts })
      },
      () => undefined,
    )
    fetchMyStockAlerts().then(
      (stockAlerts) => {
        if (!accountChanged(who)) setOrdersState({ stockAlerts })
      },
      () => undefined,
    )
    Promise.all([fetchMyVip(), fetchMyTickets()]).then(
      ([vip, tickets]) => {
        if (!accountChanged(who)) setOrdersState({ vip, tickets })
      },
      () => undefined,
    )
    fetchLoyalty().then(
      (loyalty) => {
        if (!accountChanged(who)) setOrdersState({ loyalty })
      },
      () => {
        if (!accountChanged(who)) setOrdersState({ loyalty: null })
      },
    )
  } else if (backendMode === "local") {
    // Sans base : le statut de membre et les invitations d'essai vivent sur cet appareil
    setOrdersState({ loyalty: null, launchAlerts: [], stockAlerts: [] })
    void Promise.all([fetchMyVip(), fetchMyTickets()]).then(([vip, tickets]) => setOrdersState({ vip, tickets }))
  } else {
    setOrdersState({ loyalty: null, launchAlerts: [], vip: null, tickets: [], stockAlerts: [] })
  }
  const [mine, ...guests] = await Promise.allSettled([
    state.customer ? fetchMyOrders() : Promise.resolve([]),
    ...references.map((r) => trackOrder(r.reference, r.email)),
  ])
  if (accountChanged(who)) return
  if (mine.status === "fulfilled") accountOrders = (mine.value ?? []).map(fromTrackedOrder)
  guestOrders = guests.flatMap((r) =>
    r.status === "fulfilled" && r.value ? [fromTrackedOrder(r.value as never)] : [],
  )
  const failed = mine.status === "rejected"
  publishOrders({
    error: failed ? "Impossible de récupérer vos commandes pour le moment." : null,
  })
}

function rememberReference(reference: GuestReference) {
  const others = guestReferences().filter((r) => r.reference !== reference.reference)
  safe.set(GUESTS_KEY, JSON.stringify([...others, reference]))
}

// Après un paiement dans l'app : la commande apparaît dès que le serveur l'a enregistrée
export function rememberCheckout(checkoutId: string, email: string) {
  // Connecté, la commande est liée au compte : rien ne doit rester sur l'appareil
  if (!state.customer) {
    rememberReference({ reference: checkoutId, email: email.trim().toLowerCase() })
  }
  for (const delay of [3000, 8000, 20000]) {
    setTimeout(() => void refreshOrders(), delay)
  }
}

export async function findOrder(orderName: string, email: string) {
  const reference = { reference: orderName.trim(), email: email.trim().toLowerCase() }
  const row = await trackOrder(reference.reference, reference.email)
  if (!row) throw new Error("Aucune commande ne correspond à ce numéro et à cet e-mail.")
  const order = fromTrackedOrder(row)
  rememberReference(reference)
  guestOrders = [...guestOrders.filter((o) => o.id !== order.id), order]
  publishOrders()
  return order
}

export async function askRefund(order: CustomerOrder) {
  await requestRefund(order.id, order.contactEmail ?? "")
  await refreshOrders()
}

// --- Compte
function toCustomer(user: User): Customer {
  const m = user.user_metadata ?? {}
  return {
    email: user.email ?? "",
    firstName: m.first_name ?? "",
    lastName: m.last_name ?? "",
    phone: m.phone ?? "",
    address1: m.address1 ?? "",
    address2: m.address2 ?? "",
    zip: m.zip ?? "",
    city: m.city ?? "",
    countryCode: m.country_code ?? "FR",
  }
}

function applyUser(user: User | null) {
  const customer = user ? toCustomer(user) : null
  if (!customer) accountOrders = []
  const readOnAccount = user?.user_metadata?.notifications_read_at
  if (typeof readOnAccount === "string" && readOnAccount > notificationsLastRead()) {
    safe.set(LAST_READ_KEY, readOnAccount)
  }
  setOrdersState({
    status: customer ? "ready" : "signedOut",
    customer,
    customerName: customer?.firstName || null,
  })
  void refreshOrders()
  void syncFavorites(user?.id ?? null)
  void syncCart(user?.id ?? null)
  // Les rendez-vous privés ne sont transmis qu'aux membres : ils se rechargent avec le compte
  void refreshContent()
  watchInbox(user?.id ?? null)
}

const client = () => {
  if (!supabase) throw new Error("Les comptes ne sont pas disponibles pour le moment.")
  return supabase
}

const authMessage = (message: string) => {
  const text = message.toLowerCase()
  if (text.includes("invalid login")) return "E-mail ou mot de passe incorrect."
  if (text.includes("not confirmed")) return "Confirmez d’abord votre e-mail avec le lien reçu."
  if (text.includes("already registered")) return "Un compte existe déjà avec cet e-mail."
  if (text.includes("password should")) return "Le mot de passe doit contenir au moins 8 caractères."
  if (text.includes("rate limit") || text.includes("too many")) return "Trop de tentatives. Merci de réessayer dans quelques minutes."
  if (text.includes("valid email") || text.includes("invalid")) return "Cette adresse e-mail n’est pas valide."
  return "Une erreur est survenue. Merci de réessayer."
}

const authRedirect = (reset = false) =>
  isNative ? `${AUTH_RETURN}${reset ? "?reset=1" : ""}` : `${location.origin}/${reset ? "?reset=1" : ""}`

export async function customerSignIn(email: string, password: string) {
  const { data, error } = await client().auth.signInWithPassword({
    email: email.trim(),
    password,
  })
  if (error) throw new Error(authMessage(error.message))
  applyUser(data.user)
}

// Renvoie vrai si le compte est utilisable tout de suite, faux si un e-mail de confirmation est parti
export async function customerSignUp(input: {
  email: string
  password: string
  firstName: string
  lastName: string
}) {
  if (input.password.length < 8) {
    throw new Error("Le mot de passe doit contenir au moins 8 caractères.")
  }
  const { data, error } = await client().auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      emailRedirectTo: authRedirect(),
      data: { first_name: input.firstName.trim(), last_name: input.lastName.trim() },
    },
  })
  if (error) throw new Error(authMessage(error.message))
  // Supabase ne révèle pas si l'e-mail existe : un compte sans identité est un doublon
  if (data.user && data.user.identities?.length === 0) {
    throw new Error("Un compte existe déjà avec cet e-mail.")
  }
  if (data.session && data.user) {
    applyUser(data.user)
    return true
  }
  return false
}

export async function sendPasswordReset(email: string) {
  const { error } = await client().auth.resetPasswordForEmail(email.trim(), {
    redirectTo: authRedirect(true),
  })
  if (error) throw new Error(authMessage(error.message))
}

export async function updatePassword(password: string) {
  if (password.length < 8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.")
  const { error } = await client().auth.updateUser({ password })
  if (error) throw new Error(authMessage(error.message))
  setOrdersState({ passwordRecovery: false })
}

export async function updateProfile(profile: CustomerProfile) {
  const { data, error } = await client().auth.updateUser({
    data: {
      first_name: profile.firstName.trim(),
      last_name: profile.lastName.trim(),
      phone: profile.phone.trim(),
      address1: profile.address1.trim(),
      address2: profile.address2.trim(),
      zip: profile.zip.trim(),
      city: profile.city.trim(),
      country_code: profile.countryCode,
    },
  })
  if (error) throw new Error(authMessage(error.message))
  applyUser(data.user)
}

export async function signOut() {
  if (demoMode) return exitDemo()
  // Le téléphone peut changer de main : plus aucune commande ni réservation n'y reste
  safe.remove(GUESTS_KEY)
  safe.remove(GUEST_BOOKINGS_KEY)
  safe.remove(GUEST_GIFTS_KEY)
  safe.remove(LAST_READ_KEY)
  guestOrders = []
  setOrdersState({ bookings: [], giftCards: [], inbox: [], inboxReady: false, liveNotification: null })
  applyUser(null)
  // Ce téléphone ne reçoit plus les notifications du compte ; sans réseau, on n'attend pas plus de deux secondes
  await Promise.race([detachPush().catch(() => undefined), new Promise((r) => setTimeout(r, 2000))])
  // Sans réseau, Supabase garde la session : le client serait reconnecté à la prochaine ouverture
  const failed = await client().auth.signOut().then(
    ({ error }) => Boolean(error),
    () => true,
  )
  if (failed) {
    try {
      Object.keys(localStorage)
        .filter((key) => key.startsWith("sb-") && key.endsWith("-auth-token"))
        .forEach(safe.remove)
    } catch {
      // Sans stockage, la session ne survit pas à la fermeture de l'app
    }
  }
}

// Le mot de passe est redemandé : un téléphone déverrouillé ne suffit pas à supprimer un compte
export async function deleteAccount(password: string) {
  const email = state.customer?.email
  if (!email) throw new Error("Merci de vous reconnecter.")
  const { error } = await client().auth.signInWithPassword({ email, password })
  if (error) throw new Error(authMessage(error.message))
  await invokeFunction("delete-account", {})
  await signOut()
}

// Lien d'un e-mail de confirmation ou de nouveau mot de passe
async function handleAuthReturn(url: string) {
  const params = new URL(url).searchParams
  const code = params.get("code")
  if (!code) return
  const { data, error } = await client().auth.exchangeCodeForSession(code)
  if (error) {
    setOrdersState({ error: "Ce lien n’est plus valable. Merci d’en demander un nouveau." })
    return
  }
  applyUser(data.user)
  if (params.get("reset")) setOrdersState({ passwordRecovery: true })
}

const REFRESH_AFTER = 2 * 60 * 1000
let lastLoad = 0

export function startCustomerAccount() {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastLoad > REFRESH_AFTER) {
      lastLoad = Date.now()
      void refreshOrders()
    }
  })
  if (!supabase) {
    void refreshOrders()
    return
  }
  if (isNative) {
    void NativeApp.addListener("appUrlOpen", ({ url }) => {
      if (url.startsWith(AUTH_RETURN)) void handleAuthReturn(url)
    })
  } else if (new URLSearchParams(location.search).has("code")) {
    const current = location.href
    history.replaceState(null, "", location.pathname)
    void handleAuthReturn(current)
  }
  lastLoad = Date.now()
  const client = supabase
  client.auth.getSession().then(
    async ({ data }) => {
      applyUser(data.session?.user ?? null)
      if (!data.session) return
      // Compte supprimé entre-temps : on ferme la session plutôt que d'afficher une app vide
      const { error } = await client.auth.getUser()
      if (error && [401, 403, 404].includes(Number(error.status))) {
        await client.auth.signOut({ scope: "local" }).catch(() => undefined)
        applyUser(null)
      }
    },
    () => applyUser(null),
  )
}
