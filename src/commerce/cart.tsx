import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { supabase, useContent } from "../backend"
import { productByHandle, useCatalogueVersion } from "./liveCatalogue"

export type CartEntry = { handle: string; variant: string; quantity: number }

// Coffret découverte : la « variante » porte les parfums choisis, séparés par des virgules
export const BOX_HANDLE = "__coffret"

const STORAGE_KEY = "vanora.cart.v1"
// Compte auquel appartient la copie de l'appareil ; vide : panier d'un visiteur sans compte
const OWNER_KEY = "vanora.cart.owner.v1"

const readOwner = () => {
  try {
    return localStorage.getItem(OWNER_KEY)
  } catch {
    return null
  }
}

const writeOwner = (value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(OWNER_KEY)
    else localStorage.setItem(OWNER_KEY, value)
  } catch {
    // Sans stockage, le panier du compte reste lu depuis la base
  }
}

let owner = readOwner()
let syncedUser: string | null = null
let replaceEntries: ((next: CartEntry[]) => void) | null = null
let currentEntries: CartEntry[] = []
let pendingUser: string | null | undefined

let saveTimer = 0
function saveToAccount(entries: CartEntry[]) {
  const user = syncedUser
  if (!user || !supabase) return
  clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    void supabase
      ?.from("carts")
      .upsert({ user_id: user, entries, updated_at: new Date().toISOString() })
      .then(({ error }) => {
        if (error) console.warn("Panier non enregistré sur le compte", error.message)
      })
  }, 500)
}

const validEntries = (value: unknown): CartEntry[] =>
  Array.isArray(value)
    ? value.filter(
        (e: CartEntry) =>
          typeof e?.handle === "string" &&
          typeof e.variant === "string" &&
          Number.isInteger(e.quantity) &&
          e.quantity > 0,
      )
    : []

// Appelée à chaque changement de compte
export async function syncCart(userId: string | null) {
  // L'écran du panier n'est peut-être pas encore monté : on rejouera à son arrivée
  if (!replaceEntries) {
    pendingUser = userId
    return
  }
  if (!userId) {
    syncedUser = null
    clearTimeout(saveTimer)
    // Le téléphone peut changer de main : le panier du compte ne reste pas après la déconnexion
    if (owner) {
      owner = null
      writeOwner(null)
      replaceEntries([])
    }
    return
  }
  if (!supabase || syncedUser === userId) return
  const { data, error } = await supabase.from("carts").select("entries").eq("user_id", userId).maybeSingle()
  // Base injoignable : le panier actuel reste affiché, rien n'est écrasé
  if (error) return
  const saved = validEntries(data?.entries)
  // Le panier d'un visiteur s'ajoute à celui du compte. Une copie du même compte est remplacée,
  // sinon un article retiré sur un autre appareil reviendrait.
  const merged = [...saved]
  if (!owner) {
    for (const entry of currentEntries) {
      const found = merged.findIndex((e) => e.handle === entry.handle && e.variant === entry.variant)
      if (found >= 0) merged[found] = { ...merged[found], quantity: Math.max(merged[found].quantity, entry.quantity) }
      else merged.push(entry)
    }
  }
  owner = userId
  writeOwner(userId)
  syncedUser = userId
  replaceEntries(merged)
}

// Le stockage peut être indisponible (navigation privée) : le panier fonctionne alors en mémoire
function readStored(): CartEntry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")
    if (!Array.isArray(parsed)) return []
    // La validité des produits se vérifie à l'affichage : un produit récent n'est connu qu'après Shopify
    return parsed.filter(
      (e: CartEntry) =>
        typeof e?.handle === "string" &&
        typeof e.variant === "string" &&
        Number.isInteger(e.quantity) &&
        e.quantity > 0,
    )
  } catch {
    return []
  }
}

function useCartState() {
  const [entries, setEntries] = useState<CartEntry[]>(readStored)
  const catalogueVersion = useCatalogueVersion()
  const { settings, coffretFormats, productOverrides } = useContent()
  useEffect(() => {
    currentEntries = entries
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
    } catch {
      // Sans stockage, le panier reste valable jusqu'à la fermeture de la page
    }
    saveToAccount(entries)
  }, [entries])
  useEffect(() => {
    replaceEntries = setEntries
    if (pendingUser !== undefined) {
      const user = pendingUser
      pendingUser = undefined
      void syncCart(user)
    }
    return () => {
      replaceEntries = null
    }
  }, [])

  return useMemo(() => {
    const lines = entries.flatMap((entry) => {
      if (entry.handle === BOX_HANDLE) {
        const [formatId, list] = entry.variant.includes("|")
          ? entry.variant.split("|")
          : [coffretFormats[0]?.id, entry.variant]
        const format = coffretFormats.find((f) => f.id === formatId)
        if (!settings.coffret_enabled || !format) return []
        const handles = (list ?? "").split(",").filter(Boolean)
        const supplements = handles.reduce(
          (sum, h) => sum + Number(productOverrides.find((o) => o.handle === h)?.coffret_supplement ?? 0),
          0,
        )
        const price = Math.round((Number(format.price) + supplements) * 100) / 100
        const names = handles.map((h) => productByHandle.get(h)?.name).filter(Boolean)
        return [
          {
            ...entry,
            product: {
              handle: BOX_HANDLE,
              name: format.title,
              brand: "VANORA",
              type: names.join(", "),
              images: [format.image || "/vanora/editorial/travertin.jpg"],
            } as unknown as NonNullable<ReturnType<typeof productByHandle.get>>,
            available: names.length === handles.length,
            price,
            compareAt: null,
            total: price * entry.quantity,
            isBox: true,
          },
        ]
      }
      const product = productByHandle.get(entry.handle)
      const variant = product?.variants.find((v) => v.label === entry.variant)
      // Jamais d'article à 0 € dans un panier (cadeaux « offert » du site)
      if (!product || !variant || !(variant.price > 0)) return []
      return [
        {
          ...entry,
          product,
          available: variant.available,
          price: variant.price,
          compareAt: (variant as { compareAt?: number | null }).compareAt ?? null,
          total: variant.price * entry.quantity,
        },
      ]
    })
    const same = (e: CartEntry, handle: string, variant: string) =>
      e.handle === handle && e.variant === variant
    return {
      lines,
      count: lines.reduce((sum, l) => sum + l.quantity, 0),
      subtotal: lines.reduce((sum, l) => sum + l.total, 0),
      clear() {
        setEntries([])
      },
      add(handle: string, variant: string) {
        setEntries((current) =>
          current.some((e) => same(e, handle, variant))
            ? current.map((e) =>
                same(e, handle, variant) ? { ...e, quantity: e.quantity + 1 } : e,
              )
            : [...current, { handle, variant, quantity: 1 }],
        )
      },
      setQuantity(handle: string, variant: string, quantity: number) {
        setEntries((current) =>
          quantity <= 0
            ? current.filter((e) => !same(e, handle, variant))
            : current.map((e) => (same(e, handle, variant) ? { ...e, quantity } : e)),
        )
      },
    }
  }, [entries, catalogueVersion, settings, coffretFormats, productOverrides])
}

type Cart = ReturnType<typeof useCartState>
const CartContext = createContext<Cart | null>(null)

export function CartProvider({ children }: { children: ReactNode }) {
  const cart = useCartState()
  return <CartContext.Provider value={cart}>{children}</CartContext.Provider>
}

export function useCart() {
  const cart = useContext(CartContext)
  if (!cart) throw new Error("useCart doit être utilisé dans CartProvider")
  return cart
}
