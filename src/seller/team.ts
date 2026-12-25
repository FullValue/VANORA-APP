// Rôle du compte connecté et notifications du vendeur, partagés par toutes les pages de l'app.
import { useSyncExternalStore } from "react"
import { Capacitor } from "@capacitor/core"
import { deleteNotification, fetchNotifications, readNotifications, watchNotifications, type NotificationRow } from "../backend"
import { fetchRole, type Role } from "../backend/seller"

type Team = { role: Role; inbox: NotificationRow[]; live: NotificationRow | null }
const empty: Team = { role: "client", inbox: [], live: null }
let state = empty
const listeners = new Set<() => void>()
const set = (next: Partial<Team>) => {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}
export const useTeam = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )

// Une nouvelle commande est arrivée : la liste ouverte se recharge aussitôt
const orderListeners = new Set<() => void>()
export function onNewOrder(listener: () => void) {
  orderListeners.add(listener)
  return () => void orderListeners.delete(listener)
}

export async function vibrate(kind: "success" | "warning" = "success") {
  if (!Capacitor.isNativePlatform()) {
    navigator.vibrate?.(kind === "success" ? 60 : [60, 60, 60])
    return
  }
  try {
    const { Haptics, NotificationType } = await import("@capacitor/haptics")
    await Haptics.notification({ type: kind === "success" ? NotificationType.Success : NotificationType.Warning })
  } catch {
    // Un téléphone sans vibreur ne doit rien bloquer
  }
}

let session = 0
let stop = () => {}
let seen = new Set<string>()

async function reload(id: number, announce: boolean) {
  const inbox = await fetchNotifications("vendeur").catch(() => null)
  if (!inbox || id !== session) return
  const fresh = inbox.filter((n) => !seen.has(n.id) && !n.read_at)
  seen = new Set(inbox.map((n) => n.id))
  set({ inbox, ...(announce && fresh[0] ? { live: fresh[0] } : {}) })
  if (announce && fresh.length) {
    void vibrate()
    orderListeners.forEach((l) => l())
  }
}

// À appeler à chaque changement de compte
export async function startTeam(email: string | null) {
  const id = ++session
  stop()
  stop = () => {}
  seen = new Set()
  set(empty)
  if (!email) return
  const role = await fetchRole().catch(() => "client" as const)
  if (id !== session) return
  set({ role })
  if (role !== "vendeur") return
  await reload(id, false)
  if (id !== session) return
  const unwatch = watchNotifications("vendeur", (row) => {
    if (row.audience === "vendeur") void reload(id, true)
  })
  // Le temps réel peut se couper en arrière-plan : une relecture régulière rattrape ce qui manque
  const catchUp = () => {
    if (!document.hidden) void reload(id, true)
  }
  const timer = window.setInterval(catchUp, 30000)
  document.addEventListener("visibilitychange", catchUp)
  stop = () => {
    unwatch()
    clearInterval(timer)
    document.removeEventListener("visibilitychange", catchUp)
  }
}

export const dismissTeamLive = () => set({ live: null })

export async function readTeamInbox(ids: string[] | null) {
  const now = new Date().toISOString()
  set({ inbox: state.inbox.map((n) => (!n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: now } : n)) })
  await readNotifications("vendeur", ids).catch(() => reload(session, false))
}

export async function removeTeamNotification(id: string) {
  set({ inbox: state.inbox.filter((n) => n.id !== id) })
  await deleteNotification(id).catch(() => reload(session, false))
}
