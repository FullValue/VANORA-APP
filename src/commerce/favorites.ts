import { useSyncExternalStore } from "react"

// Favoris gardés sur l'appareil : Shopify ne propose pas de liste de souhaits dans ses comptes clients
const KEY = "vanora.favorites.v1"

let favorites: string[] = (() => {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    return Array.isArray(parsed) ? parsed.filter((h) => typeof h === "string") : []
  } catch {
    return []
  }
})()
const listeners = new Set<() => void>()

export function toggleFavorite(handle: string) {
  favorites = favorites.includes(handle)
    ? favorites.filter((h) => h !== handle)
    : [handle, ...favorites]
  try {
    localStorage.setItem(KEY, JSON.stringify(favorites))
  } catch {
    // Sans stockage, les favoris durent le temps de la visite
  }
  listeners.forEach((listener) => listener())
}

export function useFavorites() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => favorites,
  )
}
