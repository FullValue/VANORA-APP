import { useSyncExternalStore } from "react"
import { supabase } from "../backend"

// Sans compte, les favoris restent sur l'appareil. Avec un compte, ils sont dans Supabase
// et l'appareil n'en garde qu'une copie pour s'afficher tout de suite.
const KEY = "vanora.favorites.v1"
// Compte auquel appartient la copie de l'appareil ; vide : favoris d'un visiteur sans compte
const OWNER_KEY = "vanora.favorites.owner.v1"

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Sans stockage, les favoris durent le temps de la visite
  }
}

let favorites: string[] = (() => {
  try {
    const parsed = JSON.parse(read(KEY) ?? "[]")
    return Array.isArray(parsed) ? parsed.filter((h) => typeof h === "string") : []
  } catch {
    return []
  }
})()
let owner = read(OWNER_KEY)
// Compte dont les favoris sont à jour avec Supabase : les modifications y sont alors enregistrées
let syncedUser: string | null = null
const listeners = new Set<() => void>()

function publish(next: string[]) {
  favorites = next
  write(KEY, JSON.stringify(favorites))
  listeners.forEach((listener) => listener())
}

function setOwner(next: string | null) {
  owner = next
  write(OWNER_KEY, next)
}

export function toggleFavorite(handle: string) {
  const removing = favorites.includes(handle)
  publish(removing ? favorites.filter((h) => h !== handle) : [handle, ...favorites])
  const user = syncedUser
  if (!user || !supabase) return
  const table = supabase.from("favorites")
  const request = removing
    ? table.delete().eq("user_id", user).eq("handle", handle)
    : table.upsert({ user_id: user, handle }, { ignoreDuplicates: true })
  void Promise.resolve(request).then(
    ({ error }) => {
      if (error) undo()
    },
    () => undo(),
  )
  // Non enregistré, par exemple sans réseau : le cœur revient à son état réel
  function undo() {
    if (syncedUser !== user) return
    publish(removing ? [handle, ...favorites.filter((h) => h !== handle)] : favorites.filter((h) => h !== handle))
  }
}

// Appelée à chaque changement de compte
export async function syncFavorites(userId: string | null) {
  if (!userId) {
    syncedUser = null
    // Le téléphone peut changer de main : les favoris du compte ne restent pas après la déconnexion
    if (owner) {
      setOwner(null)
      publish([])
    }
    return
  }
  if (!supabase || syncedUser === userId) return
  const { data, error } = await supabase
    .from("favorites")
    .select("handle")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
  // Base injoignable : on garde l'affichage actuel, sans rien écraser
  if (error) return
  const saved = (data ?? []).map((row) => row.handle as string)
  // Seuls les favoris d'un visiteur rejoignent le compte. Une copie du même compte est remplacée,
  // sinon un favori retiré sur un autre appareil reviendrait.
  const guest = owner ? [] : favorites.filter((h) => !saved.includes(h))
  if (guest.length > 0) {
    const { error: mergeError } = await supabase
      .from("favorites")
      .upsert(guest.map((handle) => ({ user_id: userId, handle })), { ignoreDuplicates: true })
    if (mergeError) return
  }
  setOwner(userId)
  syncedUser = userId
  publish([...guest, ...saved])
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
