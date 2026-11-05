import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { productByHandle, useCatalogueVersion } from "./liveCatalogue"

export type CartEntry = { handle: string; variant: string; quantity: number }

const STORAGE_KEY = "vanora.cart.v1"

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
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
    } catch {
      // Sans stockage, le panier reste valable jusqu'à la fermeture de la page
    }
  }, [entries])

  return useMemo(() => {
    const lines = entries.flatMap((entry) => {
      const product = productByHandle.get(entry.handle)
      const variant = product?.variants.find((v) => v.label === entry.variant)
      if (!product || !variant) return []
      return [
        {
          ...entry,
          product,
          available: variant.available,
          price: variant.price,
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
  }, [entries, catalogueVersion])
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
