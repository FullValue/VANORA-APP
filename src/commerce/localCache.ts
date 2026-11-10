// Cache local : la dernière version connue du catalogue et des contenus est gardée sur
// l'appareil. L'app s'ouvre aussitôt avec, même sans réseau, puis se met à jour en arrière-plan.
// Rien de personnel ni de secret n'y est rangé : uniquement des données publiques.
import { useSyncExternalStore } from "react"

const PREFIX = "vanora.cache."

export function readCache<T>(name: string, maxAgeMs?: number): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + name)
    if (!raw) return null
    const { at, data } = JSON.parse(raw) as { at: number; data: T }
    if (maxAgeMs && Date.now() - at > maxAgeMs) return null
    return data
  } catch {
    return null
  }
}

export function writeCache(name: string, data: unknown) {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify({ at: Date.now(), data }))
  } catch {
    // Mémoire pleine ou navigation privée : on libère notre place et on continue sans cache
    try {
      localStorage.removeItem(PREFIX + name)
    } catch {
      /* stockage indisponible */
    }
  }
}

// --- Parfums consultés récemment (sur cet appareil)
const VIEWED = "vanora.viewed"
const listeners = new Set<() => void>()
let viewed: string[] = (() => {
  try {
    const list = JSON.parse(localStorage.getItem(VIEWED) ?? "[]")
    return Array.isArray(list) ? list.filter((h) => typeof h === "string") : []
  } catch {
    return []
  }
})()

export function rememberViewed(handle: string) {
  if (viewed[0] === handle) return
  viewed = [handle, ...viewed.filter((h) => h !== handle)].slice(0, 12)
  try {
    localStorage.setItem(VIEWED, JSON.stringify(viewed))
  } catch {
    /* stockage indisponible */
  }
  listeners.forEach((l) => l())
}

export function useRecentlyViewed() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => viewed,
  )
}
