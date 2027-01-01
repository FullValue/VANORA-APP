import { HomeCarousel } from "./HomeCarousel"
import { CartCercle, CercleSpace, CercleTiers, ProductCercleNote, PurchaseRecap, VipSelection, type CercleCheckout, type CercleTotals } from "./Cercle"
import { joinEventWaitlist, onEventWaitlist } from "./backend"
import { clearCercle, eur, pts, refreshCercle, refreshPublicVariants, useCercle } from "./commerce/cercle"
import { FamiliesRail } from "./FamiliesRail"
import { familiesOf, familyShelf, isNewProduct, productsForTarget, setNewBadgeDays, targetChips, targetIsEmpty, type ShopTarget } from "./commerce/shopTarget"
import { demoMode, enterDemo, exitDemo } from "./commerce/demoMode"
import {
  startTransition,
  createContext,
  Fragment,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"

type Screen = "seller" | "onboarding" | "home" | "shop" | "product" | "article" | "contact" | "favorites" | "auth" | "profile" | "bookings" | "payment" | "paid" | "cart" | "orders" | "order" | "experiences" | "booking" | "booking-confirmed" | "journal" | "launch" | "account" | "loyalty" | "vip" | "gift" | "ai" | "notifications" | "preferences" | "admin" | "discovery" | "event" | "tickets" | "createurs" | "createur"

type IconName = "home" | "bag" | "spark" | "journal" | "user" | "search" | "bell" | "arrow" | "back" | "heart" | "plus" | "minus" | "calendar" | "check" | "close" | "filter" | "gift" | "star" | "clock" | "map" | "chevron" | "scan" | "settings" | "share" | "flacon" | "medal" | "phone" | "mail" | "video" | "ticket" | "store" | "help" | "shield" | "box"

// Export Shopify VANORA du 29/10/2026 (instantané : prix et stocks à resynchroniser)
import catalogue from "./data/catalogue.json"
import createurs from "./data/createurs.json"
// Visuels du thème : photos éditoriales, pyramides Atelier Materi, films des maisons
import visuels from "./data/visuels.json"
import {
  journal,
  journalCategories,
  type JournalArticle,
  type JournalCategory,
} from "./data/journal"
import qrcode from "qrcode-generator"
import { addLoyaltyCardToWallet, walletKind } from "./commerce/wallet"
import { allowOffers, clearBadge, enablePush, offersAllowed, pushState, pushSupported, startPush, type PushState } from "./commerce/push"
import Admin, { adminEntry } from "./admin/Admin"
import Seller, { sellerEntry } from "./seller/Seller"
import { dismissTeamLive, readTeamInbox, removeTeamNotification, startTeam, useTeam } from "./seller/team"
import {
  NotificationCenter,
  NotificationToast,
  type CenterItem,
  type NotificationCategory,
} from "./notifications/NotificationCenter"
import {
  addLaunchAlert,
  adminSession,
  cardLive,
  type HomeCard,
  backendMode,
  bookSlot,
  bookVipEvent,
  localVip,
  requestVipAccess,
  vipRequestSent,
  type EventTicket,
  refreshContent,
  cancelVipTicket,
  fetchEventAvailability,
  fetchGiftCardForCheckout,
  cancelBookingByClient,
  rescheduleBookingByClient,
  type CoffretFormat,
  type VipEvent,
  isOn,
  lookupGiftCard,
  removeLaunchAlert,
  useContent,
  type Experience,
  type GiftCardRow,
  type VisualOverride,
  type CreatorOverride,
  type Settings,
  type Launch as LaunchRow,
  currentUserId,
} from "./backend"
import { BOX_HANDLE, useCart } from "./commerce/cart"
import {
  buyGiftCard,
  payVipTicket,
  getQuote,
  giftCardShare,
  inAppPayment,
  openExternalCheckout,
  payInApp,
  findRelayPoints,
  type FulfillmentMode,
  type Quote,
  type RelayPoint,
  type ShippingAddress,
} from "./commerce/payment"
import { toggleFavorite, useFavorites } from "./commerce/favorites"
import {
  askRefund,
  customerSignIn,
  customerSignUp,
  deleteAccount,
  dismissLiveNotification,
  readInbox,
  removeFromInbox,
  findOrder,
  markNotificationsRead,
  redeemLoyaltyReward,
  refreshOrders,
  rememberBooking,
  rememberCheckout,
  rememberGiftPurchase,
  notificationsLastRead,
  sendFavorRequest,
  toggleStockAlert,
  sendPasswordReset,
  signOut,
  updatePassword,
  updateProfile,
  useOrders,
  afterShopifyCheckout,
  knownOrders,
} from "./commerce/customerAccount"
import {
  orderProgress,
  orderSteps,
  pickupSteps,
  type CustomerOrder,
} from "./commerce/orderTracking"
import {
  discountOf,
  featuredHandles,
  hiddenHandles,
  productByHandle,
  setCatalogueOverrides,
  useCatalogueVersion,
  catalogueVersion,
  type CatalogueProduct,
} from "./commerce/liveCatalogue"
import { createCheckoutUrl, shopifyConfigured } from "./commerce/shopify"
import { App as NativeApp } from "@capacitor/app"
import { rememberViewed, useRecentlyViewed } from "./commerce/localCache"
import {
  flyToCart,
  reducedMotion,
  screenTransition,
  sizedImage,
  startEdgeBack,
  startOffscreenPause,
  startReveals,
  warmImage,
  type NavDirection,
} from "./motion"


const photos = {
  hero: catalogue.hero ?? "/vanora/editorial/magistral-hero.jpg",
  perfume: "/vanora/editorial/magistral-golden-boa.jpg",
  perfumeAlt: "/vanora/editorial/magistral-black-sativa.jpg",
  editorial: "/vanora/editorial/magistral-sweet-venin.jpg",
  stone: "/vanora/editorial/gift-marble.jpg",
}


// Ouvre la recherche depuis n'importe quel en-tête
const SearchContext = createContext<() => void>(() => {})

// Retour : revient à l'écran d'où l'on vient (avec sa position), sinon à l'écran proposé
const NavContext = createContext<(fallback: () => void) => void>((fallback) => fallback())

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
}

// Recherche dans le nom, la maison, la famille, les notes et le type ; le nom compte le plus
function searchProducts(query: string): CatalogueProduct[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  return catalogue.products
    .map((p) => {
      const name = normalize(p.name)
      const brand = normalize(p.brand)
      const rest = normalize(
        [
          p.family,
          p.type,
          ...p.notes.top,
          ...p.notes.heart,
          ...p.notes.base,
        ].join(" "),
      )
      let score = 0
      for (const w of words) {
        if (name.startsWith(w)) score += 6
        else if (name.includes(w)) score += 4
        else if (brand.includes(w)) score += 3
        else if (rest.includes(w)) score += 1
        else return { p, score: 0 }
      }
      return { p, score: score + (p.available ? 0.5 : 0) }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.p)
}

function productsIn(handle: string): CatalogueProduct[] {
  const collection = catalogue.collections.find((c) => c.handle === handle)
  return (collection?.products ?? [])
    .filter((h) => !hiddenHandles.has(h))
    .map((h) => productByHandle.get(h))
    .filter((p): p is CatalogueProduct => Boolean(p))
}

// Les deux formats sont préparés une fois : les recréer pour chaque prix ralentissait les listes
const euroWhole = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 0 })
const euroCents = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2 })
function euro(value: number) {
  return (value % 1 ? euroCents : euroWhole).format(value)
}

const isNew = (handle: string) => isNewProduct(handle)

function toCard(p: CatalogueProduct) {
  const discount = discountOf(p)
  return {
    discount: discount?.percent ?? null,
    oldPrice: discount ? euro(discount.oldPrice) : null,
    handle: p.handle,
    brand: p.brand,
    name: p.name,
    price: `${p.fromPrice ? "Dès " : ""}${euro(p.price)}`,
    image: p.images[0],
    tag: !p.available ? "Épuisé" : isNew(p.handle) ? "Nouveau" : "",
  }
}

type NavItem = { screen: Screen; label: string }
// Toujours deux onglets de chaque côté du Conseiller, pour qu'il reste au centre de la barre.
// Le Journal reste dans la barre, même avant ses premiers articles (il s'annonce alors « Bientôt disponible »).
const navItemsFor = (_settings: Pick<Settings, "feature_journal" | "loyalty_enabled">): NavItem[] => [
  { screen: "home", label: "Accueil" },
  { screen: "shop", label: "Boutique" },
  { screen: "journal", label: "Journal" },
  { screen: "account", label: "Mon compte" },
]

const featuredProducts = (collection?: string | null) =>
  (featuredHandles().length > 0
    ? featuredHandles().flatMap((h) => {
        const product = productByHandle.get(h)
        return product ? [product] : []
      })
    : productsIn(collection?.trim() || "nouveautes"))
    .filter((p) => p.available)
    .slice(0, 8)
    .map(toCard)

const shopCategories = [
  { handle: "nouveautes", label: "Nouveautés" },
  { handle: "nos-meilleures-ventes", label: "Meilleures ventes" },
  { handle: "nos-parfums", label: "Tous les parfums" },
  { handle: "parfums-boises", label: "Boisés" },
  { handle: "parfums-floraux", label: "Floraux" },
  { handle: "parfums-orientaux", label: "Orientaux" },
  { handle: "parfums-gourmands", label: "Gourmands" },
  { handle: "parfums-ambres", label: "Ambrés" },
  { handle: "pour-elle", label: "Pour elle" },
  { handle: "pour-lui", label: "Pour lui" },
  { handle: "bougies-parfumees", label: "Bougies" },
  { handle: "produits-corps", label: "Corps" },
]

type OpenProduct = (handle: string) => void
// Boutique ouverte depuis une carte du carrousel : son titre et ses filtres
export type ShopPreset = { title: string; target: ShopTarget }

function Icon({ name, size = 20 }: { name: IconName, size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    video: (
      <>
        <rect x="3" y="6.5" width="12" height="11" rx="2.5" />
        <path d="m15 10.5 6-3.5v10l-6-3.5" />
      </>
    ),
    ticket: (
      <>
        <path d="M4 7h16v3.2a1.8 1.8 0 0 0 0 3.6V17H4v-3.2a1.8 1.8 0 0 0 0-3.6V7Z" />
        <path d="M14.5 7.5v1.6M14.5 11.2v1.6M14.5 14.9v1.6" />
      </>
    ),
    store: (
      <>
        <path d="M4.5 11v9h15v-9" />
        <path d="M3 9.500 4.800 4h14.400L21 9.500a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Z" />
        <path d="M9.500 20v-5h5v5" />
      </>
    ),
    help: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.400 9.600a2.700 2.700 0 1 1 3.900 2.400c-.800.400-1.300 1-1.300 1.900" />
        <path d="M12 17v.2" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 5 6v5.500c0 4.200 2.900 7.600 7 9.500 4.100-1.900 7-5.300 7-9.500V6l-7-3Z" />
        <path d="m9 12 2.200 2.200 4-4.200" />
      </>
    ),
    box: (
      <>
        <path d="M3.500 8 12 3.500 20.500 8v8L12 20.500 3.500 16V8Z" />
        <path d="M3.500 8 12 12.500 20.500 8M12 12.500v8" />
      </>
    ),
    phone: (
      <path d="M6.5 3h3l1.5 4.5-2 1.5a12 12 0 0 0 6 6l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2C10.7 19.5 4.5 13.3 4.5 5a2 2 0 0 1 2-2Z" />
    ),
    mail: (
      <>
        <path d="M3.5 6h17v12h-17V6Z" />
        <path d="m4 7 8 6.5L20 7" />
      </>
    ),
    home: (
      <>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5.5 9.5V21h13V9.5M9 21v-7h6v7" />
      </>
    ),
    bag: (
      <>
        <path d="M5 8h14l-1 13H6L5 8Z" />
        <path d="M9 9V6a3 3 0 0 1 6 0v3" />
      </>
    ),
    spark: (
      <>
        <path d="M12 2c.6 5.2 3.2 8 8 9-4.8 1-7.4 3.8-8 9-.6-5.2-3.2-8-8-9 4.8-1 7.4-3.8 8-9Z" />
        <path d="M19 2v4M21 4h-4" />
      </>
    ),
    journal: (
      <>
        <path d="M5 4h13a2 2 0 0 1 2 2v14H7a3 3 0 0 1-3-3V5a1 1 0 0 1 1-1Z" />
        <path d="M7 4v16M10 8h7M10 12h6" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c.7-5 3.3-7 8-7s7.3 2 8 7" />
      </>
    ),
    search: (
      <>
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m16 16 5 5" />
      </>
    ),
    bell: (
      <>
        <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 7H3s3 0 3-7Z" />
        <path d="M10 20h4" />
      </>
    ),
    arrow: (
      <>
        <path d="M5 12h14M14 7l5 5-5 5" />
      </>
    ),
    back: (
      <>
        <path d="M19 12H5M10 7l-5 5 5 5" />
      </>
    ),
    heart: (
      <path d="M20.5 5.5c-2-2-5.2-1.8-7 .4L12 7.7l-1.5-1.8c-1.8-2.2-5-2.4-7-.4-2.1 2.1-1.9 5.5.3 7.4L12 20l8.2-7.1c2.2-1.9 2.4-5.3.3-7.4Z" />
    ),
    plus: (
      <>
        <path d="M12 5v14M5 12h14" />
      </>
    ),
    minus: <path d="M5 12h14" />,
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 3v4M17 3v4M3 10h18" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    close: (
      <>
        <path d="m6 6 12 12M18 6 6 18" />
      </>
    ),
    filter: (
      <>
        <path d="M4 7h16M7 12h10M10 17h4" />
      </>
    ),
    gift: (
      <>
        <rect x="3" y="8" width="18" height="13" rx="1" />
        <path d="M12 8v13M3 12h18M12 8H8.5a2.5 2.5 0 1 1 2.1-3.8L12 8Zm0 0h3.5a2.5 2.5 0 1 0-2.1-3.8L12 8Z" />
      </>
    ),
    flacon: (
      <>
        <path d="M9.5 3h5v3.2l1.6 2.6V20a1 1 0 0 1-1 1h-6.2a1 1 0 0 1-1-1V8.8l1.6-2.6V3Z" />
        <path d="M9.5 12.5h5" />
      </>
    ),
    medal: (
      <>
        <circle cx="12" cy="9" r="5.5" />
        <path d="m8.6 13.6-1.4 8 4.8-2.5 4.8 2.5-1.4-8" />
      </>
    ),
    star: (
      <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    map: (
      <>
        <path d="M12 22s7-7 7-13a7 7 0 1 0-14 0c0 6 7 13 7 13Z" />
        <circle cx="12" cy="9" r="2" />
      </>
    ),
    chevron: <path d="m9 5 7 7-7 7" />,
    share: (
      <>
        <path d="M12 15V3.5M8 7l4-4 4 4" />
        <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
      </>
    ),
    scan: (
      <>
        <path d="M8 3H4a1 1 0 0 0-1 1v4M16 3h4a1 1 0 0 1 1 1v4M8 21H4a1 1 0 0 1-1-1v-4M16 21h4a1 1 0 0 0 1-1v-4" />
        <path d="M7 12h10" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19 13.5v-3l-2-.7-.6-1.4.9-1.9-2.1-2.1-1.9.9-1.4-.6-.7-2h-3l-.7 2-1.4.6-1.9-.9-2.1 2.1.9 1.9-.6 1.4-2 .7v3l2 .7.6 1.4-.9 1.9 2.1 2.1 1.9-.9 1.4.6.7 2h3l.7-2 1.4-.6 1.9.9 2.1-2.1-.9-1.9.6-1.4 2-.7Z" />
      </>
    ),
  }
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

function Button({
  children,
  onClick,
  variant = "dark",
  disabled = false,
  icon,
  className = "",
  type = "button",
}: {
  children: ReactNode
  onClick?: () => void
  type?: "button" | "submit"
  variant?: "dark" | "light" | "outline" | "bronze"
  disabled?: boolean
  icon?: IconName
  className?: string
}) {
  return (
    <button
      type={type}
      className={`button button-${variant} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      <span>{children}</span>
      {icon && <Icon name={icon} />}
    </button>
  )
}

// Nombre d'une pastille : au-delà de 99, « 99+ » pour rester lisible
const badgeText = (value: string | number) => (Number(value) > 99 ? "99+" : String(value))

function IconButton({
  icon,
  label,
  onClick,
  badge,
}: {
  icon: IconName
  label: string
  onClick?: () => void
  badge?: string
}) {
  return (
    <button
      type="button"
      className="icon-button"
      onClick={onClick}
      aria-label={label}
    >
      <Icon name={icon} />
      {badge && (
        <span className="badge" key={badge}>
          {badgeText(badge)}
        </span>
      )}
    </button>
  )
}

function FavoriteButton({ handle }: { handle: string }) {
  const on = useFavorites().includes(handle)
  return (
    <button
      type="button"
      className={on ? "icon-button is-favorite" : "icon-button"}
      aria-label={on ? "Retirer des favoris" : "Ajouter aux favoris"}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation()
        tapFeedback()
        if (!on)
          e.currentTarget.animate(
            [{ transform: "scale(1)" }, { transform: "scale(1.32)" }, { transform: "scale(.94)" }, { transform: "scale(1)" }],
            { duration: 460, easing: "cubic-bezier(.3,.7,.2,1)" },
          )
        toggleFavorite(handle)
      }}
    >
      <Icon name="heart" />
    </button>
  )
}

function Header({
  title,
  onBack,
  localBack = false,
  onNavigate,
  cart = true,
}: {
  title?: string
  onBack?: () => void
  // Vrai quand le retour revient à l'étape précédente du même écran
  localBack?: boolean
  onNavigate: (s: Screen) => void
  cart?: boolean
}) {
  const back = useContext(NavContext)
  const openSearch = useContext(SearchContext)
  const { count } = useCart()
  const { unread } = useFeed()
  return (
    <header className="header">
      {onBack ? (
        <IconButton
          icon="back"
          label="Retour"
          onClick={() => (localBack ? onBack() : back(onBack))}
        />
      ) : (
        <button className="wordmark" onClick={() => onNavigate("home")}>
          <img src="/vanora/logo-wordmark.png" alt="VANORA" />
        </button>
      )}
      {title && <span className="header-title">{title}</span>}
      <div className="header-actions">
        {!onBack && (
          <IconButton icon="search" label="Rechercher" onClick={openSearch} />
        )}
        {!onBack && (
          <IconButton
            icon="bell"
            label="Notifications"
            onClick={() => onNavigate("notifications")}
            badge={unread > 0 ? String(unread) : undefined}
          />
        )}
        {cart && (
          <IconButton
            icon="bag"
            label="Panier"
            onClick={() => onNavigate("cart")}
            badge={count > 0 ? String(count) : undefined}
          />
        )}
      </div>
    </header>
  )
}

function SectionTitle({
  title,
  action,
  onAction,
}: {
  title: string
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
      </div>
      {action && (
        <button className="text-action" onClick={onAction}>
          {action} <Icon name="arrow" size={16} />
        </button>
      )}
    </div>
  )
}

// Pages immersives (Cercle, événement, sorties, créateur, expériences) : pas d'en-tête,
// le visuel monte jusqu'en haut de l'écran et seul un bouton retour flotte dessus.
function FloatBack({ onBack }: { onBack: () => void }) {
  const back = useContext(NavContext)
  return (
    <header className="float-bar">
      <button type="button" className="pdp-bar-button" aria-label="Retour" onClick={() => back(onBack)}>
        <Icon name="back" />
      </button>
    </header>
  )
}

function ProductCard({
  product,
  onClick,
}: {
  product: ReturnType<typeof toCard>
  onClick: () => void
}) {
  return (
    <article
      className="product-card"
      data-handle={product.handle}
      onClick={onClick}
      // La grande photo de la fiche se charge dès que le doigt se pose
      onPointerDown={() => warmImage(sizedImage(product.image, 1080))}
    >
      <div className="product-image">
        <img
          ref={(img) => {
            if (img?.complete) img.classList.add("is-loaded")
          }}
          src={sizedImage(product.image, 480)}
          alt={`${product.brand} — ${product.name}`}
          loading="lazy"
          decoding="async"
          onLoad={(e) => e.currentTarget.classList.add("is-loaded")}
          onError={(e) => e.currentTarget.classList.add("is-loaded")}
        />
        {/* En haut à gauche : « Offre spéciale » en promotion, puis Nouveau ou Épuisé ; la remise chiffrée est près du prix */}
        {(product.discount || product.tag) && (
          <span className="product-tags">
            {product.discount ? <span className="offer-tag">Offre spéciale</span> : null}
            {product.tag && <span className="chip">{product.tag}</span>}
          </span>
        )}
        <FavoriteButton handle={product.handle} />
      </div>
      <div className="product-meta">
        <div>
          <span className="brand">{product.brand}</span>
          <h3>{product.name}</h3>
        </div>
        {product.oldPrice ? (
          <span className="card-sale">
            <strong>{product.price}</strong>
            <s>{product.oldPrice}</s>
            {product.discount ? <em>−{product.discount} %</em> : null}
          </span>
        ) : (
          <strong>{product.price}</strong>
        )}
      </div>
    </article>
  )
}

// Icônes pleines de la barre de navigation
const navGlyphs: Partial<Record<Screen, ReactNode>> = {
  home: (
    <path d="M10.7 3.3a2 2 0 0 1 2.6 0l7.2 6.1c.5.4.8 1 .8 1.6v8.3a2.2 2.2 0 0 1-2.2 2.2h-3.6v-5.6a1.1 1.1 0 0 0-1.1-1.1h-4.8a1.1 1.1 0 0 0-1.1 1.1v5.6H4.9a2.2 2.2 0 0 1-2.2-2.2V11c0-.6.3-1.2.8-1.6l7.2-6.1Z" />
  ),
  shop: (
    <>
      <path d="M6.3 7.6h11.4c.9 0 1.6.7 1.7 1.6l.8 10.2a2.1 2.1 0 0 1-2.1 2.3H5.9a2.1 2.1 0 0 1-2.1-2.3l.8-10.2c.1-.9.8-1.6 1.7-1.6Z" />
      <path
        d="M8.7 10V6.4a3.3 3.3 0 0 1 6.6 0V10"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  journal: (
    <path d="M2.6 6.1c0-.7.5-1.3 1.2-1.4 2.9-.5 5.6-.1 7.6 1.4v14.6c-2.1-1.3-4.8-1.7-7.7-1.2a.9.9 0 0 1-1.1-.9V6.1ZM21.4 6.1c0-.7-.5-1.3-1.2-1.4-2.9-.5-5.6-.1-7.6 1.4v14.6c2.1-1.3 4.8-1.7 7.7-1.2.6.1 1.1-.3 1.1-.9V6.1Z" />
  ),
  // Carte membre pleine, puce et ligne évidées
  loyalty: (
    <path
      fillRule="evenodd"
      d="M4.6 5h14.8A2.6 2.6 0 0 1 22 7.6v8.8a2.6 2.6 0 0 1-2.6 2.6H4.6A2.6 2.6 0 0 1 2 16.4V7.6A2.6 2.6 0 0 1 4.6 5Zm1.9 3.4a.9.9 0 0 0-.9.9v2.4c0 .5.4.9.9.9h3.2c.5 0 .9-.4.9-.9V9.3a.9.9 0 0 0-.9-.9H6.5Zm-.1 6.3a.8.8 0 0 0 0 1.6h7.2a.8.8 0 0 0 0-1.6H6.4Z"
    />
  ),
  favorites: (
    <path d="M12 20.6s-7.6-4.5-9.3-9.4C1.5 7.8 3.7 4.4 7.2 4.4c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.5 0 5.7 3.4 4.5 6.8-1.7 4.9-9.3 9.4-9.3 9.4Z" />
  ),
}

// Retour haptique léger au toucher, quand l'appareil le permet
function tapFeedback() {
  navigator.vibrate?.(8)
}

function BottomNav({
  current,
  onNavigate,
}: {
  current: Screen
  onNavigate: (s: Screen) => void
}) {
  const { customerName } = useOrders()
  const { count: cartCount } = useCart()
  const { settings } = useContent()
  const advisorOn = isOn(settings.feature_advisor)
  const items = navItemsFor(settings)
  const active = items.some((item) => item.screen === current)
    ? current
    : current === "product" || current === "cart" || current === "discovery"
      ? "shop"
      : current === "booking" || current === "booking-confirmed"
        ? "experiences"
        : current === "launch" || current === "article"
          ? "journal"
          : current === "createurs" || current === "createur"
            ? "home"
          : ["loyalty", "vip", "gift", "notifications", "preferences", "orders", "order", "profile", "auth", "contact", "bookings", "favorites", "tickets"].includes(
                current,
              )
            ? "account"
            : current
  return (
    <nav
      className="bottom-nav"
      aria-label="Navigation principale"
      style={{ gridTemplateColumns: `repeat(${items.length + (advisorOn ? 1 : 0)}, minmax(0, 1fr))` }}
    >
      {/* Fond de la barre : bande blanche et bosse arrondie autour du bouton central */}
      <div className="nav-surface" aria-hidden="true">
        {advisorOn && (
          <svg className="nav-bump" viewBox="0 0 120 100">
            <path d="M0 50C14 50 20 48 24.9 42A36 36 0 0 1 95.1 42C100 48 106 50 120 50V100H0Z" />
          </svg>
        )}
      </div>
      {items.map((item, i) => (
        <Fragment key={item.screen}>
          {advisorOn && i === 2 && // Conseiller olfactif au centre : monogramme gravé dans le travertin
          (
            <button
              className={
                current === "ai" ? "nav-advisor active" : "nav-advisor"
              }
              onClick={() => {
                tapFeedback()
                onNavigate("ai")
              }}
              aria-label="Conseiller olfactif"
            >
              <span className="nav-advisor-stone">
                <img
                  className="engraved-logo"
                  src="/vanora/logo-mark.png"
                  alt=""
                />
              </span>
              <span className="nav-label">Conseiller</span>
            </button>
          )}
          <button
            className={active === item.screen ? "nav-item active" : "nav-item"}
            aria-current={active === item.screen ? "page" : undefined}
            onClick={() => {
              tapFeedback()
              // Déjà sur la page de l'onglet : retour en haut. Depuis une de ses sous-pages : retour à l'onglet.
              if (current === item.screen) window.scrollTo({ top: 0, behavior: "smooth" })
              else onNavigate(item.screen)
            }}
          >
            <span className="nav-icon">
              {item.screen === "account" ? (
                <span className="nav-avatar">
                  {customerName ? customerName.charAt(0).toUpperCase() : <Icon name="user" size={15} />}
                </span>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  width="27"
                  height="27"
                  fill="currentColor"
                >
                  {navGlyphs[item.screen]}
                </svg>
              )}
              {item.screen === "shop" && cartCount > 0 && (
                <i
                  className="nav-dot"
                  aria-label={`${cartCount} article${cartCount > 1 ? "s" : ""} au panier`}
                />
              )}
            </span>
            <span className="nav-label">{item.label}</span>
          </button>
        </Fragment>
      ))}
    </nav>
  )
}

// Filtre de gravure du site (snippets/vanora-stone-engraving.liquid) : arête haute en creux,
// arête basse éclairée, face taillée translucide qui laisse voir la pierre.
function StoneEngravingFilter({
  id,
  paper = false,
}: {
  id: string
  paper?: boolean
}) {
  return (
    <filter
      id={id}
      x="-8%"
      y="-12%"
      width="116%"
      height="124%"
      colorInterpolationFilters="sRGB"
    >
      {paper ? (
        <>
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -0.2126 -0.7152 -0.0722 0 1"
            result="ink"
          />
          <feComposite
            in="ink"
            in2="SourceAlpha"
            operator="in"
            result="ink-alpha"
          />
          <feComponentTransfer in="ink-alpha" result="shape">
            <feFuncA type="linear" slope="2.8" intercept="-0.06" />
          </feComponentTransfer>
        </>
      ) : (
        <feComponentTransfer in="SourceAlpha" result="shape">
          <feFuncA type="linear" slope="1.05" intercept="-0.025" />
        </feComponentTransfer>
      )}
      <feGaussianBlur in="shape" stdDeviation="0.5" result="soft-shape" />
      <feOffset in="soft-shape" dx="0.65" dy="1.15" result="lower-shape" />
      <feComposite
        in="shape"
        in2="lower-shape"
        operator="out"
        result="upper-edge"
      />
      <feFlood floodColor="#302316" floodOpacity="0.85" result="shadow-color" />
      <feComposite
        in="shadow-color"
        in2="upper-edge"
        operator="in"
        result="inset-shadow"
      />
      <feComposite
        in="lower-shape"
        in2="shape"
        operator="out"
        result="lower-edge"
      />
      <feFlood
        floodColor="#fffdf7"
        floodOpacity="0.95"
        result="highlight-color"
      />
      <feComposite
        in="highlight-color"
        in2="lower-edge"
        operator="in"
        result="stone-highlight"
      />
      <feFlood floodColor="#54412d" floodOpacity="0.64" result="face-color" />
      <feComposite
        in="face-color"
        in2="shape"
        operator="in"
        result="carved-face"
      />
      <feMerge>
        <feMergeNode in="carved-face" />
        <feMergeNode in="inset-shadow" />
        <feMergeNode in="stone-highlight" />
      </feMerge>
    </filter>
  )
}

function StoneFilters() {
  return (
    <svg
      className="stone-filters"
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <StoneEngravingFilter id="vanora-engraving" />
        <StoneEngravingFilter id="vanora-engraving-paper" paper />
      </defs>
    </svg>
  )
}

// Logos sur fond blanc, gravés avec la variante « papier » sur le site
const paperLogos = new Set([
  "noeme",
  "ph-fragrances",
  "birsen-sara",
  "carma-profvmvm",
  "maison-narcose",
  "obvious",
  "relicta",
])

function EngravedLogo({
  handle,
  src,
  alt,
}: {
  handle: string
  src: string
  alt: string
}) {
  return (
    <img
      className={
        paperLogos.has(handle)
          ? "engraved-logo engraved-logo--paper"
          : "engraved-logo"
      }
      src={src}
      alt={alt}
      loading="lazy"
    />
  )
}

// Recto de la carte cadeau du site (snippets/vanora-gift-card.liquid)
function GiftCardFront({ amount }: { amount?: string }) {
  return (
    <span className="vgc__face vgc__face--front">
      <span className="vgc__top">
        <span className="vgc__label">Carte cadeau</span>
        <span className="vgc__amount">{amount}</span>
      </span>
      <span className="vgc__brand">
        <img className="vgc__logo" src="/vanora/logo-wordmark.png" alt="Vanora" />
        <span className="vgc__tagline">Parfums d’exception</span>
      </span>
      <span className="vgc__bottom">
        <span>Une attention. Mille possibilités.</span>
        <span aria-hidden="true">↗</span>
      </span>
    </span>
  )
}

// La même carte en miniature pour l'accueil et la Boutique : même dessin, simplement réduite
function GiftCardMini({ amount }: { amount?: string }) {
  return (
    <span className="vgc-mini" aria-hidden="true">
      <span className="vgc vgc--mini">
        <span className="vgc__body">
          <GiftCardFront amount={amount} />
        </span>
      </span>
    </span>
  )
}

// Coffret animé : le couvercle s'ouvre, trois fioles descendent à l'intérieur, puis il se referme
function KitBox() {
  return (
    <span className="kit-box" aria-hidden="true">
      <span className="kb-glow" />
      <span className="kb-float">
        <span className="kb-scene">
          <span className="kb-ground" />
          <span className="kb-face kb-in kb-back" />
          <span className="kb-face kb-in kb-left" />
          <span className="kb-face kb-in kb-floor" />
          {[0, 1, 2].map((i) => (
            <span key={i} className="kb-vial" style={{ ["--i" as string]: String(i) }}>
              <i />
            </span>
          ))}
          <span className="kb-face kb-out kb-right" />
          <span className="kb-face kb-out kb-front">
            <span className="kb-mark" />
          </span>
          <span className="kb-hinge">
            <span className="kb-lid">
              <span className="kb-lid-top">
                <span className="kb-mark" />
              </span>
              <span className="kb-lid-under" />
              <span className="kb-lip kb-lip-front" />
              <span className="kb-lip kb-lip-back" />
              <span className="kb-lip kb-lip-side kb-lip-right" />
              <span className="kb-lip kb-lip-side kb-lip-left" />
            </span>
          </span>
        </span>
      </span>
      <i className="spark" />
      <i className="spark" />
      <i className="spark" />
    </span>
  )
}

// Affiche du bas de l'accueil : une vraie photo, le titre posé dessus ; la photo glisse dans son cadre avec le défilement (--p)
function Poster({
  image,
  video,
  title,
  note,
  dark = false,
  low = false,
  wide = false,
  soon = false,
  children,
  onOpen,
}: {
  image: string
  video?: string
  title: string
  note?: string
  dark?: boolean
  low?: boolean
  wide?: boolean
  // Pas encore ouvert : image grisée sous un voile, « Bientôt » en filigrane
  soon?: boolean
  children?: ReactNode
  onOpen: () => void
}) {
  const cls = ["poster", wide && "is-wide", dark && "is-dark", low && "is-low", soon && "is-soon"].filter(Boolean).join(" ")
  return (
    <button className={cls} data-sp onClick={onOpen}>
      {video ? <LoopFilm src={video} poster={image} /> : <img src={image} alt="" loading="lazy" />}
      {children}
      <span className="poster-copy">
        <b>{title}</b>
        {note && <small>{note}</small>}
      </span>
      {soon && <em>Bientôt</em>}
    </button>
  )
}

// Les films démarrent un par un, espacés : trois d'un coup feraient trébucher le défilement
let nextFilmAt = 0
function filmTurn() {
  const now = performance.now()
  nextFilmAt = Math.max(now + 500, nextFilmAt + 350)
  return nextFilmAt - now
}

// Film muet en boucle : chargé seulement à l'approche de l'écran (l'image fixe attend à sa place), en pause dès qu'il en sort
function LoopFilm({ src, poster }: { src: string; poster: string }) {
  const film = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = film.current
    if (!el || reducedMotion()) return
    let wait = 0
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          // Jamais pendant un changement d'onglet : le film part une fois la page posée
          clearTimeout(wait)
          wait = window.setTimeout(() => {
            if (!el.src) el.src = src
            el.play().catch(() => {})
          }, filmTurn())
        } else {
          clearTimeout(wait)
          el.pause()
        }
      },
      { rootMargin: "120px 0px" },
    )
    seen.observe(el)
    return () => {
      clearTimeout(wait)
      seen.disconnect()
    }
  }, [src])
  return <video ref={film} poster={poster} muted loop playsInline preload="none" aria-hidden="true" />
}

// Bande en boucle qui avance seule (de droite à gauche) et se fait défiler au doigt.
// Le contenu est doublé : passé la moitié, on revient d'une moitié en arrière, sans que cela se voie.
// Le doigt met l'avance en pause ; elle reprend doucement deux secondes après le dernier geste.
// Les bulles apparaissent une seule fois quand la rangée arrive à l'écran ; ensuite rien ne bouge tout seul
function useRevealOnce(ref: { current: HTMLElement | null }) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (reducedMotion() || !("IntersectionObserver" in window)) {
      el.classList.add("is-in")
      return
    }
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        el.classList.add("is-in")
        seen.disconnect()
      },
      { threshold: 0.2 },
    )
    seen.observe(el)
    return () => seen.disconnect()
  }, [ref])
}

// Objets du bas de l'accueil : chacun suit le défilement (--p va de 0 à 1 pendant sa traversée de l'écran)
function useScrollProgress(root: { current: HTMLElement | null }) {
  useEffect(() => {
    const el = root.current
    if (!el || reducedMotion()) return
    let frame = 0
    const update = () => {
      frame = 0
      // D'abord toutes les lectures, ensuite toutes les écritures : une seule mise en page par image
      const items = [...el.querySelectorAll<HTMLElement>("[data-sp]")].map((item) => [item, item.getBoundingClientRect()] as const)
      for (const [item, r] of items) {
        if (r.bottom < -80 || r.top > innerHeight + 80) continue
        const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height))).toFixed(3)
        if (item.style.getPropertyValue("--p") !== p) item.style.setProperty("--p", p)
      }
    }
    const onScroll = () => {
      frame ||= requestAnimationFrame(update)
    }
    update()
    addEventListener("scroll", onScroll, { passive: true })
    addEventListener("resize", onScroll)
    return () => {
      removeEventListener("scroll", onScroll)
      removeEventListener("resize", onScroll)
      cancelAnimationFrame(frame)
    }
  }, [root])
}

// Bandeau « Nos maisons d'exception » du site (sections/vanora-brands.liquid), masqué sur l'accueil pour l'instant
const SHOW_MAISONS_BAND: boolean = false
function EngravedMaisons({
  title,
  open,
}: {
  title?: string | null
  open: (handle: string) => void
}) {
  const maisons = catalogue.maisons.filter((m) => m.logo)
  return (
    <section className="vbr">
      <h2 className="vbr__title">{title?.trim() || "Nos maisons d’exception"}</h2>
      <div className="vbr__viewport">
        <div className="vbr__track">
          {[0, 1].map((pass) => (
            <div className="vbr__group" key={pass} aria-hidden={pass === 1}>
              {maisons.map((m) => (
                <button
                  className={`vbr__item vbr__item--${m.handle}`}
                  key={m.handle}
                  tabIndex={pass === 1 ? -1 : undefined}
                  onClick={() => open(m.handle)}
                >
                  <EngravedLogo handle={m.handle} src={m.logo!} alt={m.title} />
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// Parfumeurs des maisons, repris du site Vanora (champs produit nom / photo / mot du parfumeur)
type Createur = { name: string; photo: string; bio?: string; crop?: boolean; products: { handle: string; word?: string }[] }
// Retouches faites dans l'admin (rubrique Créateurs) : histoire, portrait, ou créateur masqué
let creatorOverrides: CreatorOverride[] = []
function setCreatorOverrides(rows: CreatorOverride[]) {
  creatorOverrides = rows
  fichesCache = null
}
const creatorRule = (name: string) => creatorOverrides.find((o) => o.name === name)
// Le créateur tel qu'il doit s'afficher, ou rien s'il est masqué. Un portrait changé n'est plus recadré.
const shownCreateur = <T extends Createur>(c: T): T | null => {
  const rule = creatorRule(c.name)
  if (!rule) return c
  if (rule.hidden) return null
  return {
    ...c,
    bio: rule.bio?.trim() || c.bio,
    photo: rule.photo || c.photo,
    crop: rule.photo ? false : c.crop,
  }
}
const createursOf = (handle: string) =>
  ((createurs as Record<string, Createur[]>)[handle] ?? []).flatMap((c) => {
    const shown = shownCreateur(c)
    return shown ? [shown] : []
  })
// Une carte par maison qui a un logo, chaque parfumeur une seule fois (certains créent pour plusieurs maisons)
const carteCreateurs = () => {
  const used = new Set<string>()
  const cards: { maison: (typeof catalogue.maisons)[number]; createur: Createur; handle: string }[] = []
  for (const maison of catalogue.maisons) {
    if (!maison.logo) continue
    const createur = createursOf(maison.handle).find(
      (c) => !used.has(c.name) && c.products.some((p) => productByHandle.has(p.handle)),
    )
    if (!createur) continue
    used.add(createur.name)
    cards.push({ maison, createur, handle: createur.products.find((p) => productByHandle.has(p.handle))!.handle })
  }
  return cards
}

// Portrait en noir et blanc, sans effet de pellicule
function FilmFrame({ src, crop }: { src: string; crop?: boolean }) {
  // Portrait demandé assez grand pour rester net sur un écran Retina (jusqu'à la pleine largeur)
  const sharp = src.replace(/([?&]width=)\d+/, "$11500")
  return (
    <span className={crop ? "film is-crop" : "film"}>
      <img src={sharp} alt="" loading="lazy" decoding="async" />
    </span>
  )
}

// Petite version du portrait, floutée une fois pour toutes : seule son opacité change ensuite
const blurOf = (src: string) => src.replace(/([?&]width=)\d+/, "$1160")

// Logo de la maison en version noire détourée (public/vanora/logos/mark), lisible sur le blanc
const markOf = (logo: string) => logo.replace(/^\/vanora\/logos\/([^/]+)\.\w+$/, "/vanora/logos/mark/$1.png")

// Chaque carte est floutée avec le logo de sa maison ; celle qui entre entièrement dans l'écran se révèle
// Parfumeur(s) de chaque parfum, avec son mot quand le site en donne un
const parfumeursByProduct = (() => {
  const map = new Map<string, { createur: Createur; word?: string }[]>()
  for (const list of Object.values(createurs as Record<string, Createur[]>))
    for (const c of list)
      for (const p of c.products) {
        const found = map.get(p.handle) ?? []
        if (!found.some((f) => f.createur.name === c.name)) found.push({ createur: c, word: p.word })
        map.set(p.handle, found)
      }
  return map
})()

// Tous les parfumeurs présents au catalogue, chacun une seule fois, avec ses maisons et ses créations.
// Deux sources : les portraits du site (createurs.json) et la ligne « Parfumeur » de chaque fiche produit.
type FicheCreateur = Createur & { maisons: (typeof catalogue.maisons)[number][] }
// « Coralie Spicher et Fabrice Pellegrin » désigne deux parfumeurs
const perfumerNames = (value?: string | null) =>
  (value ?? "")
    .split(/\s+et\s+|,|&|\//)
    .map((n) => n.trim())
    .filter((n) => n.length > 2)
let fichesCache: { version: number; fiches: FicheCreateur[] } | null = null
const fichesCreateurs = () => {
  if (fichesCache?.version === catalogueVersion()) return fichesCache.fiches
  // Seuls les parfums visibles comptent : un parfum masqué dans l'admin ou retiré de Shopify sort des fiches
  const visible = productsForTarget({})
  const shown = new Set(visible.map((p) => p.handle))
  const fiches = new Map<string, FicheCreateur>()
  const sheet = (name: string, from?: Createur) => {
    const fiche = fiches.get(name) ?? { name, photo: "", ...from, products: [], maisons: [] }
    fiches.set(name, fiche)
    return fiche
  }
  for (const handle of Object.keys(createurs as Record<string, Createur[]>)) {
    const maison = catalogue.maisons.find((m) => m.handle === handle)
    for (const c of (createurs as Record<string, Createur[]>)[handle]) {
      const products = c.products.filter((p) => shown.has(p.handle))
      if (products.length === 0) continue
      const fiche = sheet(c.name, c)
      for (const p of products) if (!fiche.products.some((x) => x.handle === p.handle)) fiche.products.push(p)
      if (maison && !fiche.maisons.includes(maison)) fiche.maisons.push(maison)
      if (!fiche.bio && c.bio) fiche.bio = c.bio
      if (!fiche.photo && c.photo) fiche.photo = c.photo
    }
  }
  for (const product of visible) {
    for (const name of perfumerNames(product.perfumer)) {
      const fiche = sheet(name)
      if (!fiche.products.some((x) => x.handle === product.handle)) fiche.products.push({ handle: product.handle })
      const maison = catalogue.maisons.find((m) => product.collections.includes(m.handle))
      if (maison && !fiche.maisons.includes(maison)) fiche.maisons.push(maison)
    }
  }
  const sorted = [...fiches.values()]
    .flatMap((f) => {
      const shown = shownCreateur(f)
      return shown ? [shown] : []
    })
    .sort((a, b) => a.name.localeCompare(b.name, "fr"))
  fichesCache = { version: catalogueVersion(), fiches: sorted }
  return sorted
}
// Initiales gravées, pour les parfumeurs dont le site n'a pas de portrait
const initialsOf = (name: string) =>
  name
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("")
// Ouvre la fiche d'un créateur depuis n'importe quel écran (carrousel, fiche produit)
const CreateurContext = createContext<(name: string) => void>(() => {})

// Carte « créateurs » du carrousel d'accueil : un portrait toutes les 3 secondes. Chacun arrive flouté
// derrière le logo de sa maison, puis se révèle. L'horloge sert de repère : toutes les copies restent ensemble.
const ROTOR_MS = 3000
function CreateurRotor() {
  const cards = carteCreateurs()
  const [tick, setTick] = useState(() => Math.floor(Date.now() / ROTOR_MS))
  const count = cards.length
  useEffect(() => {
    if (count < 2 || reducedMotion()) return
    let timer = 0
    const plan = () => {
      timer = window.setTimeout(() => {
        if (!document.hidden) setTick(Math.floor(Date.now() / ROTOR_MS))
        plan()
      }, ROTOR_MS - (Date.now() % ROTOR_MS) + 20)
    }
    plan()
    return () => window.clearTimeout(timer)
  }, [count])
  // Le portrait suivant est chargé d'avance
  useEffect(() => {
    if (count < 2) return
    new Image().src = cards[(tick + 1) % count].createur.photo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, count])
  if (count === 0) return null
  return (
    <span className="hc-rotor" aria-hidden="true">
      {(count > 1 ? [tick - 1, tick] : [tick]).map((n) => {
        const { maison, createur } = cards[n % count]
        return (
          <span key={n} className={n === tick ? "hc-rotor-slide is-current" : "hc-rotor-slide"}>
            <FilmFrame src={createur.photo} crop={createur.crop} />
            <span className={createur.crop ? "createur-blur is-crop" : "createur-blur"}>
              <img src={blurOf(createur.photo)} alt="" />
            </span>
            <i className="createur-veil" />
            <img className="createur-mark" src={markOf(maison.logo!)} alt="" />
          </span>
        )
      })}
    </span>
  )
}

function Createurs({ onOpen, large = false }: { onOpen: (name: string) => void; large?: boolean }) {
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const list = listRef.current
    if (!list || typeof IntersectionObserver === "undefined") return
    const cards = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.target.classList.toggle("is-revealed", e.intersectionRatio >= 0.9)),
      { root: list, threshold: [0, 0.5, 0.9, 1] },
    )
    list.querySelectorAll(".createur-card").forEach((card) => cards.observe(card))
    const live = new IntersectionObserver(([e]) => list.classList.toggle("is-live", e.isIntersecting), { threshold: 0.45 })
    live.observe(list)
    return () => {
      cards.disconnect()
      live.disconnect()
    }
  }, [])
  return (
    <div className={large ? "horizontal-list createur-list createur-list--large" : "horizontal-list createur-list"} ref={listRef}>
      <div className="createur-track">
        {carteCreateurs().map(({ maison, createur }) => (
          <article className="createur-card" key={maison.handle} onClick={() => onOpen(createur.name)}>
            <span className="createur-photo">
              <FilmFrame src={createur.photo} crop={createur.crop} />
              <span className={createur.crop ? "createur-blur is-crop" : "createur-blur"}>
                <img src={blurOf(createur.photo)} alt="" />
              </span>
              <i className="createur-veil" />
              <img className="createur-mark" src={markOf(maison.logo!)} alt={maison.title} />
            </span>
            <b>{createur.name}</b>
          </article>
        ))}
      </div>
    </div>
  )
}

// Page des créateurs : le carrousel de portraits en grand, puis tous les parfumeurs du catalogue
function CreateursPage({ go, openCreateur }: { go: (s: Screen) => void; openCreateur: (name: string) => void }) {
  const { settings } = useContent()
  const fiches = fichesCreateurs()
  const [query, setQuery] = useState("")
  const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  const shown = fiches.filter(
    (f) => !query.trim() || fold([f.name, ...f.maisons.map((m) => m.title)].join(" ")).includes(fold(query.trim())),
  )
  return (
    <>
      <Header title="Créateurs" onBack={() => go("home")} onNavigate={go} />
      <main className="page createurs-page">
        <div className="page-intro compact">
          <h1>{settings.home_maisons_subtitle?.trim() || "Des créateurs singuliers"}</h1>
          <p>Les parfumeurs qui signent les créations choisies par VANORA.</p>
        </div>
        <Createurs large onOpen={openCreateur} />
        <SectionTitle title="Tous les créateurs" />
        <label className="createur-search">
          <Icon name="search" size={17} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Un parfumeur, une maison"
            aria-label="Chercher un créateur"
          />
        </label>
        <div className="createur-grid">
          {shown.map((f) => (
            <button className="createur-tile" key={f.name} onClick={() => openCreateur(f.name)}>
              <span className="createur-tile-photo">
                {f.photo ? <FilmFrame src={f.photo} crop={f.crop} /> : <i>{initialsOf(f.name)}</i>}
              </span>
              <b>{f.name}</b>
              <small>{f.maisons.map((m) => m.title).join(" · ")}</small>
              <em>
                {f.products.length} parfum{f.products.length > 1 ? "s" : ""} chez VANORA
              </em>
            </button>
          ))}
        </div>
        {shown.length === 0 && <p className="orders-message">Aucun créateur ne correspond à cette recherche.</p>}
      </main>
    </>
  )
}

// Fiche d'un créateur : son portrait, son histoire, ses mots, puis les parfums qu'il a signés
function CreateurPage({
  go,
  name,
  openProduct,
  openCollection,
}: {
  go: (s: Screen) => void
  name: string
  openProduct: OpenProduct
  openCollection: (handle: string) => void
}) {
  const fiche = fichesCreateurs().find((f) => f.name === name)
  if (!fiche) return null
  const creations = fiche.products.map((p) => productByHandle.get(p.handle)!)
  const words = fiche.products.filter((p) => p.word)
  const maisons = fiche.maisons.map((m) => m.title)
  const pour = maisons.length > 1 ? `${maisons.slice(0, -1).join(", ")} et ${maisons[maisons.length - 1]}` : maisons[0]
  return (
    <>
      <FloatBack onBack={() => go("createurs")} />
      <main className="page createur-page">
        <div className={fiche.photo ? "createur-hero" : "createur-hero is-stone"}>
          {fiche.photo ? <FilmFrame src={fiche.photo} crop={fiche.crop} /> : <i className="createur-initials">{initialsOf(fiche.name)}</i>}
          <div className="createur-hero-copy">
            <small>Parfumeur</small>
            <h1>{fiche.name}</h1>
          </div>
        </div>
        {fiche.maisons.length > 0 && (
          <div className="createur-maisons">
            {fiche.maisons.map((m) => (
              <button key={m.handle} onClick={() => openCollection(m.handle)}>
                {m.title}
              </button>
            ))}
          </div>
        )}
        <section className="createur-story">
          {fiche.bio ? (
            <>
              <h2>Son histoire</h2>
              <p>{fiche.bio}</p>
            </>
          ) : (
            <p>
              {fiche.name} signe {creations.length > 1 ? `${creations.length} des créations` : "une des créations"} que VANORA
              propose{pour ? `, pour ${pour}` : ""}.
            </p>
          )}
        </section>
        {words.length > 0 && (
          <section className="createur-words">
            <h2>Ses mots</h2>
            {words.map((p) => (
              <blockquote key={p.handle} onClick={() => openProduct(p.handle)}>
                {p.word}
                <cite>{productByHandle.get(p.handle)!.name}</cite>
              </blockquote>
            ))}
          </section>
        )}
        <SectionTitle title={creations.length > 1 ? "Ses créations" : "Sa création"} />
        <div className="product-grid">
          {creations.map((p) => (
            <ProductCard key={p.handle} product={toCard(p)} onClick={() => openProduct(p.handle)} />
          ))}
        </div>
      </main>
    </>
  )
}

// Maisons dont le logo existe en version noire détourée (public/vanora/logos/mark), la plus nette une fois passée en blanc
const cutoutLogos = new Set([
  "atelier-materi", "bey", "by-kilian", "essential-parfums", "frederic-malle", "goldfield-banks", "les-eaux-primordiales",
  "librery", "noeme", "oman-luxury", "ph-fragrances", "phenom", "relicta", "silona", "versatile",
])
// Logo fourni sur un fond plein (photo JPEG) : il ne se détoure pas proprement
const onPaper = (m: { handle: string; logo?: string | null }) =>
  paperLogos.has(m.handle) || /\.jpe?g(\?|$)/i.test(m.logo ?? "")

// Carrousel des maisons : la photo d'abord, puis le logo de la maison qui vient se poser dessus en blanc
// quand la carte est entièrement à l'écran. Sans photo, le logo est simplement gravé dans le travertin.
// Photos et logos se changent dans l'admin (Maisons).
function Maisons({ open }: { open: (handle: string) => void }) {
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const list = listRef.current
    if (!list || typeof IntersectionObserver === "undefined") return
    const cards = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.target.classList.toggle("is-revealed", e.intersectionRatio >= 0.9)),
      { root: list, threshold: [0, 0.5, 0.9, 1] },
    )
    list.querySelectorAll(".maison-card").forEach((card) => cards.observe(card))
    return () => cards.disconnect()
  }, [])
  return (
    <div className="horizontal-list maison-list" ref={listRef}>
      {catalogue.maisons.map((m) => (
        <button
          className={m.image ? "maison-card" : "maison-card is-stone"}
          key={m.handle}
          aria-label={m.title}
          onClick={() => open(m.handle)}
        >
          {m.image ? (
            <>
              <img className="maison-photo" src={m.image} alt="" loading="lazy" />
              <img className="maison-blur" src={m.image} alt="" loading="lazy" />
              {m.logo ? (
                <img
                  className={!cutoutLogos.has(m.handle) && onPaper(m) ? "maison-mark is-paper" : "maison-mark"}
                  src={cutoutLogos.has(m.handle) ? markOf(m.logo) : m.logo}
                  alt=""
                  loading="lazy"
                />
              ) : (
                <b className="maison-mark maison-name">{m.title}</b>
              )}
            </>
          ) : m.logo && (cutoutLogos.has(m.handle) || !onPaper(m)) ? (
            <EngravedLogo handle={m.handle} src={m.logo} alt="" />
          ) : (
            <b className="maison-name is-engraved">{m.title}</b>
          )}
        </button>
      ))}
    </div>
  )
}

const boxAvailable = (settings: Partial<Settings>, formats: CoffretFormat[]) =>
  Boolean(settings.coffret_enabled && formats.length > 0)

// Parfums choisis depuis une fiche produit, repris à l'ouverture du coffret
let discoveryDraft: string[] = []

// Coffret découverte : format, parfums, puis récapitulatif avant le panier
function Discovery({ go }: { go: (s: Screen) => void }) {
  const navBack = useContext(NavContext)
  useCatalogueVersion()
  const { settings, loaded, coffretFormats, productOverrides } = useContent()
  const cart = useCart()
  const [formatId, setFormatId] = useState<string | null>(coffretFormats.length === 1 ? coffretFormats[0].id : null)
  const [selected, setSelected] = useState<string[]>(() => {
    const draft = discoveryDraft
    discoveryDraft = []
    return draft
  })
  const [step, setStep] = useState<"choix" | "recap">("choix")
  const [query, setQuery] = useState("")
  useEffect(() => {
    if (!formatId && coffretFormats.length === 1) setFormatId(coffretFormats[0].id)
  }, [coffretFormats, formatId])
  const format = coffretFormats.find((f) => f.id === formatId)
  const rule = (handle: string) => productOverrides.find((o) => o.handle === handle)
  const supplementOf = (handle: string) => Number(rule(handle)?.coffret_supplement ?? 0)
  if (loaded && !boxAvailable(settings, coffretFormats)) {
    return (
      <>
        <Header title="Coffret découverte" onBack={() => go("home")} onNavigate={go} cart={false} />
        <main className="page">
          <p className="orders-message">Le coffret découverte n’est pas disponible pour le moment.</p>
        </main>
      </>
    )
  }
  if (!format) {
    return (
      <>
        <Header title="Coffret découverte" onBack={() => go("home")} onNavigate={go} cart={false} />
        <main className="page discovery-page">
          <div className="page-intro compact">
            <h1>Choisissez votre coffret</h1>
          </div>
          <div className="coffret-formats">
            {coffretFormats.map((f) => (
              <button key={f.id} className="coffret-format" onClick={() => setFormatId(f.id)}>
                {f.image && <img src={f.image} alt="" />}
                <span>
                  <b>{f.title}</b>
                  <small>
                    {f.sample_count} échantillon{f.sample_count > 1 ? "s" : ""}
                    {f.sample_label ? ` de ${f.sample_label}` : ""}
                  </small>
                  {f.description && <small>{f.description}</small>}
                </span>
                <strong>{euro(Number(f.price))}</strong>
              </button>
            ))}
          </div>
        </main>
      </>
    )
  }
  const count = format.sample_count
  const pool = (format.collection ? productsIn(format.collection) : catalogue.products).filter(
    (p) => p.available && /parfum|extrait|eau de/i.test(p.type ?? "") && !rule(p.handle)?.coffret_excluded,
  )
  const words = normalize(query).split(/\s+/).filter(Boolean)
  const list = words.length
    ? pool.filter((p) => {
        const text = normalize([p.name, p.brand, ...p.notes.top, ...p.notes.heart, ...p.notes.base].join(" "))
        return words.every((w) => text.includes(w))
      })
    : pool
  const chosen = selected.filter((h) => pool.some((p) => p.handle === h)).slice(0, count)
  const add = (handle: string) => setSelected((s) => (s.length < count ? [...s, handle] : s))
  const removeAt = (index: number) => setSelected((s) => s.filter((_, i) => i !== index))
  const toggle = (handle: string) => {
    const index = chosen.indexOf(handle)
    if (index >= 0 && !format.allow_duplicates) removeAt(index)
    else add(handle)
  }
  const supplements = chosen.reduce((sum, h) => sum + supplementOf(h), 0)
  const total = Number(format.price) + supplements
  const left = count - chosen.length
  const back = () => (step === "recap" ? setStep("choix") : coffretFormats.length > 1 ? setFormatId(null) : navBack(() => go("home")))
  if (step === "recap") {
    return (
      <>
        <Header title={format.title} onBack={back} localBack onNavigate={go} cart={false} />
        <main className="page discovery-page">
          <div className="page-intro compact">
            <h1>Votre coffret</h1>
            <p>
              {count} échantillon{count > 1 ? "s" : ""}
              {format.sample_label ? ` de ${format.sample_label}` : ""}, préparés par VANORA.
            </p>
          </div>
          <div className="coffret-recap">
            {chosen.map((handle, i) => {
              const product = productByHandle.get(handle)
              return (
                <div key={`${handle}/${i}`}>
                  <span className="coffret-recap-index">{i + 1}</span>
                  {product?.images[0] && <img src={product.images[0]} alt="" />}
                  <span>
                    <small>{product?.brand}</small>
                    <b>{product?.name}</b>
                  </span>
                  {supplementOf(handle) > 0 && <em>+ {euro(supplementOf(handle))}</em>}
                </div>
              )
            })}
          </div>
          <div className="summary">
            <div>
              <span>{format.title}</span>
              <b>{euro(Number(format.price))}</b>
            </div>
            {supplements > 0 && (
              <div>
                <span>Suppléments</span>
                <b>+ {euro(supplements)}</b>
              </div>
            )}
            <div className="total">
              <span>Total</span>
              <strong>{euro(total)}</strong>
            </div>
          </div>
          <Button
            icon="bag"
            onClick={() => {
              cart.add(BOX_HANDLE, `${format.id}|${chosen.join(",")}`)
              go("cart")
            }}
          >
            Ajouter au panier · {euro(total)}
          </Button>
          <Button variant="outline" onClick={() => setStep("choix")}>
            Modifier ma sélection
          </Button>
        </main>
      </>
    )
  }
  return (
    <>
      <Header title={format.title} onBack={back} localBack onNavigate={go} cart={false} />
      <main className="page discovery-page">
        <div className="page-intro compact">
          <h1>Composez votre coffret</h1>
          <p>
            {format.description?.trim() ||
              `Choisissez ${count} parfums${format.sample_label ? `, en échantillons de ${format.sample_label}` : ""}.`}
          </p>
        </div>
        <div className="progress-block">
          <div className="progress-copy">
            <strong>
              {chosen.length} sur {count}
            </strong>
            <span>
              {left === 0 ? "Votre coffret est complet" : `${left} emplacement${left > 1 ? "s" : ""} restant${left > 1 ? "s" : ""}`}
            </span>
          </div>
          <div className="progress-track">
            <i style={{ width: `${(chosen.length / count) * 100}%` }} />
          </div>
        </div>
        <div className="sample-tray" style={{ gridTemplateColumns: `repeat(${Math.min(count, 6)}, 1fr)` }}>
          {Array.from({ length: count }, (_, x) => (
            <button
              type="button"
              key={x}
              className={chosen[x] ? "tray-slot filled" : "tray-slot"}
              aria-label={chosen[x] ? `Retirer ${productByHandle.get(chosen[x])?.name}` : "Emplacement libre"}
              onClick={() => chosen[x] && removeAt(x)}
            >
              {chosen[x] ? (
                <>
                  <i />
                  <span>{x + 1}</span>
                </>
              ) : (
                <Icon name="plus" size={15} />
              )}
            </button>
          ))}
        </div>
        <label className="search-bar discovery-search">
          <Icon name="search" />
          <input
            value={query}
            placeholder="Rechercher un parfum, une maison, une note"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="sample-list">
          {list.length === 0 && <p className="orders-message">Aucun parfum ne correspond.</p>}
          {list.slice(0, 120).map((p) => {
            const times = chosen.filter((h) => h === p.handle).length
            return (
              <article className={times ? "sample selected" : "sample"} key={p.handle} onClick={() => toggle(p.handle)}>
                <img src={p.images[0]} alt="" loading="lazy" />
                <div>
                  <span>{p.brand}</span>
                  <h3>{p.name}</h3>
                  <p>
                    {format.sample_label || "Échantillon"}
                    {supplementOf(p.handle) > 0 && ` · + ${euro(supplementOf(p.handle))}`}
                    {times > 1 && ` · × ${times}`}
                  </p>
                </div>
                <button type="button" aria-label={times ? "Retirer" : "Ajouter"}>
                  <Icon name={times && !format.allow_duplicates ? "check" : "plus"} />
                </button>
              </article>
            )
          })}
        </div>
        <div className="sticky-buy discovery-buy">
          <div>
            <span>
              {format.title} · {count}
              {format.sample_label ? ` × ${format.sample_label}` : ""}
            </span>
            <strong>{euro(total)}</strong>
          </div>
          <Button disabled={left !== 0} icon="arrow" onClick={() => setStep("recap")}>
            {left === 0 ? "Voir le récapitulatif" : `Encore ${left}`}
          </Button>
        </div>
      </main>
    </>
  )
}

// Compte de l'équipe VANORA connecté : donne accès aux raccourcis d'administration
// Jamais en démonstration, et seulement si le compte admin est bien celui qui est connecté dans l'app
function useIsAdmin() {
  const email = useOrders().customer?.email
  const [admin, setAdmin] = useState(false)
  useEffect(() => {
    setAdmin(false)
    if (demoMode || !email) return
    let current = true
    adminSession().then(
      (session) => {
        if (current) setAdmin(Boolean(session) && session!.email.toLowerCase() === email.toLowerCase())
      },
      () => current && setAdmin(false),
    )
    return () => {
      current = false
    }
  }, [email])
  return admin
}

function Home({
  go,
  openEvent,
  openProduct,
  openCollection,
  openPreset,
}: {
  go: (s: Screen) => void
  openEvent: (id: string) => void
  openProduct: OpenProduct
  openCollection: (handle: string) => void
  openPreset: (preset: ShopPreset) => void
}) {
  const { unread } = useFeed()
  const { customerName, customer, loyalty, vip } = useOrders()
  const { settings, experiences, launches, rewards, coffretFormats, vipEvents, homeCards } = useContent()
  // Une carte dont les filtres ne trouvent aucun produit (par exemple aucune promotion en cours) attend son heure
  const liveCards = homeCards.filter(
    (c) =>
      cardLive(c) &&
      (c.target?.page === "createurs" ? carteCreateurs().length > 0 : productsForTarget(c.target ?? {}).length > 0),
  )
  const { count: cartCount } = useCart()
  const atelier = useRef<HTMLElement>(null)
  useScrollProgress(atelier)
  const openSearch = useContext(SearchContext)
  // Chaque univers reste visible ; tant que Vanora ne l'a pas activé dans l'admin, il annonce sa venue
  const [soon, setSoon] = useState<string | null>(null)
  useEffect(() => {
    if (!soon) return
    const t = window.setTimeout(() => setSoon(null), 2200)
    return () => window.clearTimeout(t)
  }, [soon])
  const openOr = (ready: boolean, screen: Screen, label: string) => () => (ready ? go(screen) : setSoon(label))
  const launchOn = launches.length > 0 && isOn(settings.feature_launches)
  const experiencesOn = isOn(settings.feature_experiences)
  const { cercle } = useCercle()
  // Une fois le Cercle V2 en service, son espace VIP est toujours visible : verrouillé avec ses conditions, ou ouvert
  const vipOn =
    Boolean(cercle) ||
    (isOn(settings.feature_vip) && Boolean(settings.vip_intro || settings.vip_threshold_euros || vip?.vip))
  const upcomingEvents = upcomingOf(vipEvents)
  const experience = experiences[0]
  const launch = launches[0]
  const gift = giftAmounts(settings).length > 0
  const boxOn = boxAvailable(settings, coffretFormats)
  const firstFormat = coffretFormats[0]
  const nextReward = loyalty
    ? rewards
        .filter((r) => r.points != null && r.points > loyalty.points)
        .sort((a, b) => Number(a.points) - Number(b.points))[0]
    : undefined
  // Parfums en promotion, que la remise vienne de Shopify (prix barré) ou de l'admin Vanora
  // Un produit offert (prix à 0 €) n'est pas une promotion à mettre en avant
  const promotedAll = catalogue.products.filter((p) => p.available && p.price > 0 && discountOf(p))
  const families = useMemo(() => familyShelf(), [])
  const isAdmin = useIsAdmin()
  const { role } = useTeam()
  const promoCount = promotedAll.length
  const promoted = promotedAll.slice(0, 12).map(toCard)
  return (
    <>
      <main>
        <section className="home-top">
          <img className="home-top-photo" src={settings.hero_image || photos.hero} alt="" />
          <header className="home-top-bar">
            <button className="wordmark" onClick={() => go("home")}>
              <img src="/vanora/logo-wordmark.png" alt="VANORA" />
            </button>
            <div className="home-top-actions">
              {(isAdmin || role === "vendeur") && (
                <IconButton
                  icon="scan"
                  label="Scanner une carte"
                  onClick={() => {
                    if (isAdmin) {
                      adminEntry.scan = true
                      go("admin")
                    } else {
                      Object.assign(sellerEntry, { tab: "scan", scan: true })
                      go("seller")
                    }
                  }}
                />
              )}
              <IconButton
                icon="search"
                label="Rechercher"
                onClick={openSearch}
              />
              <IconButton
                icon="bell"
                label="Notifications"
                onClick={() => go("notifications")}
                badge={unread > 0 ? String(unread) : undefined}
              />
              <IconButton
                icon="bag"
                label="Panier"
                onClick={() => go("cart")}
                badge={cartCount > 0 ? String(cartCount) : undefined}
              />
            </div>
          </header>
          <div className="home-top-copy">
            <h1>Bonjour{customerName ? ` ${customerName}` : ""}.</h1>
            {settings.hero_subtitle && <p>{settings.hero_subtitle}</p>}
          </div>
          {(settings.loyalty_enabled || cercle) && (
            <div className="home-card">
              <LoyaltyCard
                name={customer ? customerName : null}
                vip={Boolean(customer) && cercle?.tier === "vip"}
                points={customer && cercle ? pts(cercle.voucher_cents) : customer && loyalty ? loyalty.points : undefined}
                onOpen={() => go(customer ? "loyalty" : "auth")}
              />
              {!customer ? (
                <p className="home-card-note">Touchez la carte pour vous connecter</p>
              ) : cercle ? (
                <p className="home-card-note">
                  {cercle.vouchers.some((v) => v.status === "disponible")
                    ? "Un bon vous attend sur votre carte"
                    : `Plus que ${pts(cercle.rules.tranche_cents - cercle.voucher_cents)} points pour votre bon de ${eur(cercle.next_voucher_value_cents)}`}
                </p>
              ) : (
                loyalty &&
                (nextReward || rewards.some((r) => r.points != null && r.points <= loyalty.points)) && (
                  <p className="home-card-note">
                    {nextReward
                      ? `Plus que ${Number(nextReward.points) - loyalty.points} points pour ${nextReward.title}`
                      : "Une récompense vous attend"}
                  </p>
                )
              )}
            </div>
          )}
          <div className="home-top-tiles">
            <button onClick={() => go("shop")} className="home-tile">
              <span className="home-tile-ico"><Icon name="flacon" size={18} /></span>
              <span className="home-tile-label">{settings.home_explore_label?.trim() || "Explorer les parfums"}</span>
            </button>
            {isOn(settings.feature_advisor) ? (
              <button onClick={() => go("ai")} className="home-tile">
                <span className="home-tile-ico"><Icon name="spark" size={18} /></span>
                <span className="home-tile-label">{settings.home_advisor_label?.trim() || "Trouver mon parfum"}</span>
              </button>
            ) : (
              <button onClick={openOr(boxOn, "discovery", "Coffret découverte")} className="home-tile">
                <span className="home-tile-ico"><Icon name="gift" size={18} /></span>
                <span className="home-tile-label">Composer mon coffret</span>
              </button>
            )}
          </div>
        </section>
        {liveCards.length > 0 && (
          <section className="home-carousel" aria-label="À la une">
            <HomeCarousel
              cards={liveCards}
              autoplay={settings.home_carousel_autoplay !== false}
              seconds={Number(settings.home_carousel_seconds ?? 5)}
              media={(card) => (card.target?.page === "createurs" ? <CreateurRotor /> : null)}
              onOpen={(card) =>
                card.target?.page === "createurs"
                  ? go("createurs")
                  : openPreset({ title: card.title, target: card.target ?? {} })
              }
            />
          </section>
        )}
        {isOn(settings.feature_families_home) && families.length > 0 && (
          <section className="section home-families">
            <SectionTitle title={settings.home_families_title?.trim() || "Votre famille olfactive"} />
            <FamiliesRail families={families} onOpen={(label) => openPreset({ title: label, target: { families: [label] } })} />
          </section>
        )}
        {isOn(settings.feature_promotions_home) && promoted.length > 0 && (
          <section className="section home-promos">
            <SectionTitle title={settings.home_promo_title?.trim() || "Promotions"} />
            <div className="horizontal-list">
              {promoted.map((p) => (
                <ProductCard key={p.handle} product={p} onClick={() => openProduct(p.handle)} />
              ))}
              {/* En bout de rangée : une plaque de travertin « SALE » qui ouvre toutes les promotions */}
              <button
                className="promo-more"
                onClick={() => openPreset({ title: settings.home_promo_title?.trim() || "Promotions", target: { promo: true } })}
              >
                <span className="promo-more-word" aria-hidden="true">SALE</span>
                <span className="promo-more-copy">
                  <b>Toutes les promotions</b>
                  <small>
                    {promoCount} parfum{promoCount > 1 ? "s" : ""}
                  </small>
                </span>
                <span className="promo-more-go">
                  <Icon name="arrow" size={17} />
                </span>
              </button>
            </div>
          </section>
        )}
        {/* Le bandeau « Nos maisons d'exception » est masqué ; les créateurs ont leur carte dans le carrousel du haut */}
        {SHOW_MAISONS_BAND && <EngravedMaisons open={openCollection} title={settings.home_maisons_title} />}
        {/* Bas de l'accueil : tout se passe à même la page blanche, sans carte ni fond */}
        <section className="atelier" ref={atelier} aria-label="L’atelier VANORA">
          {/* Affiches : photos des parfums et du coffret découverte vendus par VANORA (public/vanora/atelier) */}
          <div className="posters">
            <Poster
              wide
              image="/vanora/atelier/coffret.webp"
              title={`Composer mon ${coffretFormats.length > 1 ? "coffret" : (firstFormat?.title ?? "coffret")}`}
              note={
                !boxOn
                  ? "Bientôt"
                  : coffretFormats.length > 1
                    ? `Dès ${euro(Math.min(...coffretFormats.map((f) => Number(f.price))))}`
                    : `${firstFormat?.sample_count} échantillons · ${euro(Number(firstFormat?.price))}`
              }
              onOpen={openOr(boxOn, "discovery", "Coffret découverte")}
            />
            <Poster
              image="/vanora/editorial/travertin.jpg"
              title={settings.home_gift_title?.trim() || "La carte cadeau"}
              note={gift ? `Dès ${euro(Math.min(...giftAmounts(settings)))}` : "Bientôt"}
              onOpen={() => go("gift")}
            >
              <GiftCardMini />
            </Poster>
            {isOn(settings.feature_advisor) && (
              <Poster dark low image="/vanora/films/plume-impression.jpg" video="/vanora/films/plume-impression.mp4" title={settings.home_advisor_title?.trim() || "Quel parfum vous ressemble ?"} onOpen={() => go("ai")} />
            )}
            {!(experiencesOn && experience) && (
              <Poster soon image="/vanora/atelier/experience.webp" video="/vanora/atelier/experience.mp4" title="Expérience en boutique" onOpen={() => setSoon("Expérience en boutique")} />
            )}
            {upcomingEvents.length === 0 && (
              <Poster soon image="/vanora/films/obvious.jpg" video="/vanora/films/obvious.mp4" title="Les événements VANORA" onOpen={() => setSoon("Événements")} />
            )}
          </div>
          {/* Sortie et expérience : deux vitrines au format du coffret et de la carte cadeau, un peu plus hautes,
              le titre posé sur l'image sous un léger voile sombre */}
          {((launch && launchOn) || (experiencesOn && experience)) && (
            <div className={launch && launchOn && experiencesOn && experience ? "atelier-duo" : "atelier-duo is-single"}>
              {launch && launchOn && (
                <button className="niche niche-photo" onClick={() => go("launch")}>
                  <span className="niche-well">
                    {launch.video ? (
                      <video src={launch.video} poster={launch.image ?? undefined} autoPlay muted loop playsInline />
                    ) : (
                      launch.image && <img src={launch.image} alt="" loading="lazy" />
                    )}
                    <i>{launch.kicker?.trim() || "Bientôt"}</i>
                    <span className="niche-caption">
                      <b>{settings.home_launch_title?.trim() || "Prochaines sorties"}</b>
                      <small>{[launch.brand, launch.expected_label].filter(Boolean).join(" · ") || launch.title}</small>
                    </span>
                  </span>
                </button>
              )}
              {experiencesOn && experience && (
                <button className="niche niche-photo" onClick={() => go("experiences")}>
                  <span className="niche-well">
                    {experience.video ? (
                      <video src={experience.video} poster={experience.image ?? undefined} autoPlay muted loop playsInline />
                    ) : (
                      experience.image && <img src={experience.image} alt="" loading="lazy" />
                    )}
                    <i>{experience.vip_only ? "Expérience VIP" : "Sur mesure"}</i>
                    <span className="niche-caption">
                      <b>{experience.title}</b>
                      <small>{settings.home_experience_title?.trim() || experience.kicker || "Expérience en boutique"}</small>
                    </span>
                  </span>
                </button>
              )}
            </div>
          )}
          {/* Événements de la boutique : ouverts à tous, les places sont réservées aux membres du Cercle */}
          {upcomingEvents.length > 0 && (
            <div className="atelier-block atelier-events">
              <h2 className="atelier-heading">Les événements VANORA</h2>
              <div className="event-rail">
                {upcomingEvents.map((event) => (
                  <EventPoster key={event.id} event={event} onOpen={() => openEvent(event.id)} />
                ))}
              </div>
            </div>
          )}
          {/* Ce qui n'est pas encore ouvert s'annonce sur une plaque ; Sorties et Cercle n'apparaissent qu'activés dans l'admin */}
          {/* Le Cercle VIP : une carte noire à filet doré, comme un carton d'invitation */}
          {vipOn && (
            <button className="circle-pass" onClick={() => go("vip")}>
              <span className="circle-pass-mark" aria-hidden="true" />
              <span className="circle-pass-seal">
                <img className="engraved-logo" src="/vanora/logo-mark.png" alt="" />
              </span>
              <span className="circle-pass-copy">
                <small>{vip?.vip ? "Vous êtes membre" : "Accès privé"}</small>
                <b>Le Cercle VIP</b>
                <em>{vip?.vip ? (cercle ? "Votre sélection et vos invitations" : "Vos places et vos attentions") : cercle ? "Voir les conditions d’accès" : "Sur demande ou sur invitation"}</em>
              </span>
              <span className="circle-pass-go">
                <Icon name="arrow" size={17} />
              </span>
            </button>
          )}
        </section>
        {soon && (
          <p className="pdp-toast" role="status" key={soon}>
            {soon} · Bientôt disponible
          </p>
        )}
      </main>
    </>
  )
}

// Univers pas encore ouvert par Vanora : visible, avec la mention « Bientôt disponible »
function SoonCard({ icon, title, ready = false, onOpen }: { icon: IconName; title: string; ready?: boolean; onOpen: () => void }) {
  return (
    <button className="soon-card" onClick={onOpen}>
      <span className="home-tile-ico"><Icon name={icon} size={18} /></span>
      <b>{title}</b>
      {ready ? <Icon name="arrow" size={16} /> : <em>Bientôt disponible</em>}
    </button>
  )
}

// Encarts éditoriaux de la grille, d'après les règles du thème (structure/regles-encarts.json) :
// services (kit, carte cadeau, expérience) puis mises en avant produit ; films et visuels
// propres à la maison dans une collection maison. Aucun encart ne compte comme produit.
type Insert = { kind: "kit" } | { kind: "gift" } | { kind: "experience" } | {
  kind: "film"
  maison: string
  title: string
  video: string
  poster: string
} | { kind: "editorial", product: CatalogueProduct, image: string, label: string }

const editorialImages = visuels.editorial as Record<string, string>
const maisonFilms = visuels.films as Record<string, {
  video: string
  poster: string
}>

// Films et photos réglés dans l'admin : remplacés, masqués ou ajoutés par-dessus ceux d'origine
const originalEditorial = { ...editorialImages }
const originalFilms = { ...maisonFilms }

function applyVisualOverrides(rows: VisualOverride[]) {
  for (const key of Object.keys(editorialImages)) delete editorialImages[key]
  for (const key of Object.keys(maisonFilms)) delete maisonFilms[key]
  Object.assign(editorialImages, originalEditorial)
  Object.assign(maisonFilms, originalFilms)
  for (const row of rows) {
    const [kind, ...rest] = row.key.split(":")
    const handle = rest.join(":")
    if (kind === "editorial") {
      if (row.hidden) delete editorialImages[handle]
      else if (row.image) editorialImages[handle] = row.image
    } else if (kind === "film") {
      if (row.hidden) {
        delete maisonFilms[handle]
      } else {
        const video = row.video ?? maisonFilms[handle]?.video
        if (video) maisonFilms[handle] = { video, poster: row.image ?? maisonFilms[handle]?.poster ?? "" }
      }
    }
  }
}

function editorialFor(products: CatalogueProduct[], label: string) {
  const list = [...new Map(products.map((p) => [p.handle, p])).values()]
  const curated = list.filter((p) => editorialImages[p.handle])
  const others = list.filter(
    (p) => !editorialImages[p.handle] && p.available && p.images.length > 1,
  )
  return [...curated, ...others].map(
    (p): Insert => ({
      kind: "editorial",
      product: p,
      image: editorialImages[p.handle] ?? p.images[1],
      label,
    }),
  )
}

function shopInserts(collection: string, list: CatalogueProduct[]): Insert[] {
  const maison = catalogue.maisons.find((m) => m.handle === collection)
  if (maison) {
    const film = maisonFilms[collection]
    if (list.length <= 3 && !film) return []
    return [
      ...(film
        ? [
            {
              kind: "film",
              maison: collection,
              title: maison.title,
              ...film,
            } as Insert,
          ]
        : []),
      ...editorialFor(list, "La maison").slice(0, 3),
      { kind: "kit" },
      { kind: "gift" },
    ]
  }
  const editorial = editorialFor(
    [
      ...list.filter((p) => editorialImages[p.handle]),
      ...productsIn("nouveautes"),
    ],
    "À découvrir",
  )
  const films = Object.entries(maisonFilms).map(
    ([handle, film]): Insert => ({
      kind: "film",
      maison: handle,
      title: catalogue.maisons.find((m) => m.handle === handle)?.title ?? "",
      ...film,
    }),
  )
  const mixed: Insert[] = []
  for (
    let i = 0;
    i < Math.max(editorial.length, films.length) && mixed.length < 12;
    i++
  ) {
    if (editorial[i]) mixed.push(editorial[i])
    if (films[i]) mixed.push(films[i])
  }
  return [{ kind: "kit" }, { kind: "gift" }, { kind: "experience" }, ...mixed]
}

function ShopInsert({
  insert,
  go,
  openProduct,
  openCollection,
}: {
  insert: Insert
  go: (s: Screen) => void
  openProduct: OpenProduct
  openCollection: (handle: string) => void
}) {
  const { experiences, settings } = useContent()
  const experience = experiences[0]
  if (insert.kind === "kit")
    return (
      <article className="shop-insert insert-kit" onClick={() => go("discovery")}>
        <div className="insert-copy">
          <h2>Composez votre coffret</h2>
          <span className="insert-link">
            Choisir mes parfums <Icon name="arrow" size={15} />
          </span>
        </div>
        <KitBox />
      </article>
    )
  if (insert.kind === "gift")
    return (
      <article className="shop-insert insert-gift" onClick={() => go("gift")}>
        <div className="insert-copy">
          <h2>Offrez une carte cadeau</h2>
          <span className="insert-link">
            Choisir un montant <Icon name="arrow" size={15} />
          </span>
        </div>
        <GiftCardMini />
      </article>
    )
  if (insert.kind === "experience")
    return (
      <article
        className="shop-insert insert-photo"
        onClick={() => go("experiences")}
      >
        <img src={experience?.image || settings.hero_image || photos.hero} alt="" loading="lazy" />
        <div className="insert-copy">
          <span className="kicker">{(experience?.kicker || "Expérience en boutique")}</span>
          <h2>{experience?.title || "Venez sentir, prendre le temps, choisir"}</h2>
          <span className="insert-link">
            Réserver un moment <Icon name="arrow" size={15} />
          </span>
        </div>
      </article>
    )
  if (insert.kind === "film")
    return (
      <article
        className="shop-insert insert-photo insert-film"
        onClick={() => openCollection(insert.maison)}
      >
        <video
          src={insert.video}
          poster={insert.poster}
          autoPlay
          muted
          loop
          playsInline
          preload="none"
        />
        <div className="insert-copy">
          <h2>{insert.title}</h2>
          <span className="insert-link">
            Découvrir la maison <Icon name="arrow" size={15} />
          </span>
        </div>
      </article>
    )
  return (
    <article
      className="shop-insert insert-photo"
      onClick={() => openProduct(insert.product.handle)}
    >
      <img src={insert.image} alt="" loading="lazy" />
      <div className="insert-copy">
        <span className="kicker">
          {insert.label} · {insert.product.brand}
        </span>
        <h2>{insert.product.name}</h2>
        <span className="insert-link">
          {toCard(insert.product).price} <Icon name="arrow" size={15} />
        </span>
      </div>
    </article>
  )
}

// Notes les plus présentes dans les parfums du catalogue (aucune liste écrite à la main)
function frequentNotes(limit = 8) {
  const counts = new Map<string, { label: string; n: number }>()
  for (const p of catalogue.products) {
    const seen = new Set<string>()
    for (const note of [...p.notes.top, ...p.notes.heart, ...p.notes.base]) {
      const label = note.trim()
      const key = label.toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      const entry = counts.get(key)
      if (entry) entry.n++
      else counts.set(key, { label: label[0].toUpperCase() + label.slice(1), n: 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, limit).map((e) => e.label)
}

// Page de recherche : monte du bas jusqu'en haut, suggestions puis résultats en direct
function SearchSheet({
  onClose,
  onSubmit,
  openProduct,
  openCollection,
}: {
  onClose: () => void
  onSubmit: (query: string) => void
  openProduct: OpenProduct
  openCollection: (handle: string) => void
}) {
  const [query, setQuery] = useState("")
  const [leaving, setLeaving] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const focus = setTimeout(() => input.current?.focus(), 320)
    document.body.style.overflow = "hidden"
    return () => {
      clearTimeout(focus)
      document.body.style.overflow = ""
    }
  }, [])
  // Joue l'animation de sortie avant de fermer, puis enchaîne l'action
  const leave = (then?: () => void) => {
    setLeaving(true)
    setTimeout(() => {
      onClose()
      then?.()
    }, 280)
  }
  const submit = (q: string) => q.trim() && leave(() => onSubmit(q.trim()))
  const results = query.trim().length >= 2 ? searchProducts(query) : []
  const maisonsFound =
    query.trim().length >= 2
      ? catalogue.maisons
          .filter((m) => normalize(m.title).includes(normalize(query)))
          .slice(0, 3)
      : []
  return (
    <div className={leaving ? "search-layer is-leaving" : "search-layer"}>
      <div className="search-backdrop" onClick={() => leave()} />
      <section
        className="search-sheet"
        role="dialog"
        aria-label="Rechercher un parfum"
      >
        <div className="sheet-handle" />
        <form
          className="search-sheet-bar"
          onSubmit={(e) => {
            e.preventDefault()
            submit(query)
          }}
        >
          <label className="search-field">
            <Icon name="search" size={19} />
            <input
              ref={input}
              type="search"
              enterKeyHint="search"
              placeholder="Un parfum, une maison, une note…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                aria-label="Effacer"
                onClick={() => setQuery("")}
              >
                <Icon name="close" size={14} />
              </button>
            )}
          </label>
          <button
            type="button"
            className="search-cancel"
            onClick={() => leave()}
          >
            Annuler
          </button>
        </form>
        <div className="search-content">
          {query.trim().length < 2 ? (
            <>
              <section className="search-group">
                <h3>Notes les plus présentes</h3>
                <div className="search-chips">
                  {frequentNotes().map((x) => (
                    <button key={x} onClick={() => submit(x)}>
                      {x}
                    </button>
                  ))}
                </div>
              </section>
              {journal.some((a) => a.category === "matieres" && a.collection) && (
              <section className="search-group">
                <h3>Par famille olfactive</h3>
                <div className="search-families">
                  {journal
                    .filter((a) => a.category === "matieres" && a.collection)
                    .map((a) => (
                      <button
                        key={a.id}
                        onClick={() =>
                          leave(() => openCollection(a.collection!))
                        }
                      >
                        <img src={a.image} alt="" />
                        <span>
                          {catalogue.collections
                            .find((c) => c.handle === a.collection)
                            ?.title.replace("Parfums ", "")}
                        </span>
                      </button>
                    ))}
                </div>
              </section>
              )}
              <section className="search-group">
                <h3>Nos maisons</h3>
                <div className="search-maisons">
                  {catalogue.maisons
                    .filter((m) => m.logo)
                    .slice(0, 12)
                    .map((m) => (
                      <button
                        key={m.handle}
                        onClick={() => leave(() => openCollection(m.handle))}
                      >
                        <i>
                          <img
                            className={/\.jpe?g(\?|$)/i.test(m.logo!) ? "is-paper" : undefined}
                            src={m.logo!}
                            alt=""
                          />
                        </i>
                        <span>{m.title}</span>
                      </button>
                    ))}
                </div>
              </section>
            </>
          ) : (
            <>
              {maisonsFound.map((m) => (
                <button
                  key={m.handle}
                  className="search-result search-result--maison"
                  onClick={() => leave(() => openCollection(m.handle))}
                >
                  {m.logo ? <img src={m.logo} alt="" /> : <span />}
                  <span>
                    <small>Maison</small>
                    <b>{m.title}</b>
                  </span>
                  <Icon name="chevron" size={16} />
                </button>
              ))}
              {results.slice(0, 6).map((p) => (
                <button
                  key={p.handle}
                  className="search-result"
                  onClick={() => leave(() => openProduct(p.handle))}
                >
                  <img src={p.images[0]} alt="" />
                  <span>
                    <small>{p.brand}</small>
                    <b>{p.name}</b>
                  </span>
                  <em>{toCard(p).price}</em>
                </button>
              ))}
              {results.length > 0 ? (
                <Button icon="arrow" onClick={() => submit(query)}>
                  Voir les {results.length} parfums
                </Button>
              ) : (
                maisonsFound.length === 0 && (
                  <p className="search-empty">
                    Aucun parfum ne correspond à « {query} ». Essayez une note,
                    comme vanille ou oud.
                  </p>
                )
              )}
            </>
          )}
        </div>
      </section>
    </div>
  )
}

// Concentration lisible à partir du type Shopify, quelle que soit sa casse
function concentrationOf(p: CatalogueProduct) {
  const t = (p.type ?? "").toLowerCase()
  if (t.includes("extrait")) return "Extrait de parfum"
  if (t.includes("eau de parfum")) return "Eau de parfum"
  if (t.includes("eau de toilette")) return "Eau de toilette"
  if (t.includes("eau de cologne")) return "Eau de cologne"
  if (t.includes("huile")) return "Huile de parfum"
  if (t.trim() === "parfum") return "Parfum"
  return ""
}

// Format d'un flacon à partir de sa variante : « 100ml », « 100 ML » et « 100 ml » se regroupent
function sizeOf(label: string) {
  const match = label.replace(",", ".").match(/(\d+(?:\.\d+)?)\s*ml/i)
  return match ? `${Number(match[1])} ml` : ""
}

// Filtres et longueur de liste retenus le temps d'aller voir un parfum :
// au retour, la boutique est exactement telle qu'on l'a laissée
let shopMemory: {
  key: string
  limit: number
  family: string[]
  brand: string[]
  maxPrice: string
  inStock: boolean
  sort: string
  concentration: string
  size: string
} | null = null

// Présentation d'une collection : une ligne, dépliable, pour que les parfums restent sur le premier écran
function ShopIntro({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  if (text.length < 70) return <p>{text}</p>
  return (
    <p className={open ? "shop-intro is-open" : "shop-intro"}>
      <span>{text}</span>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? "Réduire" : "Lire la suite"}
      </button>
    </p>
  )
}

function Shop({
  go,
  openProduct,
  collection,
  setCollection,
  query,
  preset,
  setPreset,
}: {
  go: (s: Screen) => void
  openProduct: OpenProduct
  collection: string
  setCollection: (handle: string) => void
  query: string
  preset: ShopPreset | null
  setPreset: (preset: ShopPreset | null) => void
}) {
  const openSearch = useContext(SearchContext)
  const [filter, setFilter] = useState(false)
  const memoryKey = preset ? `p:${JSON.stringify(preset)}` : query ? `q:${query}` : `c:${collection}`
  const [memory] = useState(() => (shopMemory?.key === memoryKey ? shopMemory : null))
  const [limit, setLimit] = useState(memory?.limit ?? 24)
  // Première ouverture : les fiches visibles d'abord, le reste sitôt la transition finie, sans bloquer le doigt.
  // Au retour, tout est affiché d'emblée pour retrouver la même position.
  const [partial, setPartial] = useState(!memory)
  useEffect(() => {
    if (!partial) return
    const timer = window.setTimeout(() => startTransition(() => setPartial(false)), 420)
    return () => clearTimeout(timer)
  }, [partial])
  // Plusieurs familles et plusieurs maisons peuvent être cochées à la fois
  const [family, setFamily] = useState<string[]>(memory?.family ?? [])
  const [brand, setBrand] = useState<string[]>(memory?.brand ?? [])
  const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value])
  const [maxPrice, setMaxPrice] = useState(memory?.maxPrice ?? "")
  const [inStock, setInStock] = useState(memory?.inStock ?? false)
  const [sort, setSort] = useState(memory?.sort ?? "")
  const [concentration, setConcentration] = useState(memory?.concentration ?? "")
  const [size, setSize] = useState(memory?.size ?? "")
  useEffect(() => {
    shopMemory = { key: memoryKey, limit, family, brand, maxPrice, inStock, sort, concentration, size }
  })
  const unfiltered = preset ? productsForTarget(preset.target) : query ? searchProducts(query) : productsIn(collection)
  // Familles proposées : les noms propres de la liste de référence, seulement celles présentes dans la sélection
  const familyOptions = [...new Set(unfiltered.flatMap(familiesOf))].sort((a, b) => a.localeCompare(b, "fr"))
  const brandOptions = [...new Set(unfiltered.map((p) => p.brand).filter(Boolean))].sort()
  const concentrationOptions = [...new Set(unfiltered.map(concentrationOf).filter(Boolean))].sort()
  const sizeOptions = [...new Set(unfiltered.flatMap((p) => p.variants.map((v) => sizeOf(v.label))).filter(Boolean))].sort(
    (a, b) => parseFloat(a) - parseFloat(b),
  )
  const filtersActive = Boolean(family.length || brand.length || maxPrice || inStock || sort || concentration || size)
  // Jauge de prix : du moins cher au plus cher de la sélection, par pas de 5 €
  const priceCeil = Math.max(5, Math.ceil(Math.max(0, ...unfiltered.map((p) => p.price)) / 5) * 5)
  const priceFloor = Math.floor(Math.min(priceCeil, ...unfiltered.map((p) => p.price)) / 5) * 5
  const list = unfiltered
    .filter(
      (p) =>
        (family.length === 0 || familiesOf(p).some((f) => family.includes(f))) &&
        (brand.length === 0 || brand.includes(p.brand)) &&
        (!maxPrice || p.price <= Number(maxPrice)) &&
        (!inStock || p.available) &&
        (!concentration || concentrationOf(p) === concentration) &&
        (!size || p.variants.some((v) => sizeOf(v.label) === size)),
    )
    // Sans tri choisi, les parfums disponibles passent devant ; l'ordre de la collection est gardé dans chaque groupe.
    // Une recherche garde son classement par pertinence.
    .sort((a, b) =>
      sort === "asc"
        ? a.price - b.price
        : sort === "desc"
          ? b.price - a.price
          : query
            ? 0
            : Number(b.available) - Number(a.available),
    )
  // Filtres en cours, affichés sous la barre : un toucher en retire un
  const sortLabel = sort === "asc" ? "Prix croissant" : sort === "desc" ? "Prix décroissant" : ""
  const activeFilters = [
    ...family.map((x) => ({ label: x, clear: () => setFamily((l) => l.filter((y) => y !== x)) })),
    ...brand.map((x) => ({ label: x, clear: () => setBrand((l) => l.filter((y) => y !== x)) })),
    concentration && { label: concentration, clear: () => setConcentration("") },
    size && { label: size, clear: () => setSize("") },
    maxPrice && { label: `Moins de ${maxPrice} €`, clear: () => setMaxPrice("") },
    inStock && { label: "Disponibles", clear: () => setInStock(false) },
    sortLabel && { label: sortLabel, clear: () => setSort("") },
  ].filter(Boolean) as { label: string; clear: () => void }[]
  const resetFilters = () => {
    setFamily([])
    setBrand([])
    setMaxPrice("")
    setInStock(false)
    setSort("")
    setConcentration("")
    setSize("")
  }
  const { experiences, settings: shopSettings, coffretFormats: shopFormats } = useContent()
  const inserts = (query || preset || filtersActive ? [] : shopInserts(collection, list)).filter(
    (i) =>
      (i.kind !== "gift" || giftAmounts(shopSettings).length > 0) &&
      (i.kind !== "kit" || boxAvailable(shopSettings, shopFormats)) &&
      (i.kind !== "experience" || (experiences.length > 0 && isOn(shopSettings.feature_experiences))),
  )
  const current = query || preset
    ? undefined
    : catalogue.collections.find((c) => c.handle === collection)
  const categories =
    query || preset || shopCategories.some((c) => c.handle === collection)
      ? shopCategories
      : [{ handle: collection, label: current?.title ?? "" }, ...shopCategories]
  // Choisir une catégorie quitte le mode recherche (setCollection remet la recherche à zéro)
  const choose = (handle: string) => {
    setCollection(handle)
    setLimit(24)
  }
  return (
    <>
      <Header onNavigate={go} />
      <main className="page">
        <div className="page-intro">
          <h1>{preset ? preset.title : query ? `« ${query} »` : (current?.title ?? "La boutique")}</h1>
          {preset || query ? (
            <p>
              {preset
                ? `${list.length} référence${list.length > 1 ? "s" : ""} sélectionnée${list.length > 1 ? "s" : ""} pour vous.`
                : `${list.length} parfum${list.length > 1 ? "s" : ""} correspond${
                    list.length > 1 ? "ent" : ""
                  } à votre recherche.`}
            </p>
          ) : (
            <ShopIntro
              key={collection}
              text={current?.description || "Des fragrances choisies pour leur écriture, leur matière et leur émotion."}
            />
          )}
        </div>
        {preset && (
          <div className="preset-chips">
            {targetChips(preset.target).map((chip) => (
              <button
                key={chip.label}
                aria-label={`Retirer le filtre ${chip.label}`}
                onClick={() =>
                  setPreset(targetIsEmpty(chip.without) ? null : { ...preset, target: chip.without })
                }
              >
                {chip.label} <span aria-hidden="true">×</span>
              </button>
            ))}
            <button className="preset-clear" onClick={() => setPreset(null)}>
              Tout effacer
            </button>
          </div>
        )}
        {/* Catégories, nombre de résultats et filtres : la barre reste en haut pendant le défilement */}
        <div className="shop-bar">
        <div className="category-row">
          {query && (
            <button
              className="category active search-chip"
              onClick={openSearch}
            >
              <Icon name="search" size={13} /> {query}
            </button>
          )}
          {categories.map((c) => (
            <button
              className={
                !query && !preset && c.handle === collection
                  ? "category active"
                  : "category"
              }
              key={c.handle}
              onClick={() => choose(c.handle)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="catalog-toolbar">
          <span>
            {list.length} référence{list.length > 1 ? "s" : ""}
          </span>
          <button className={activeFilters.length ? "filter-open is-on" : "filter-open"} onClick={() => setFilter(true)}>
            <Icon name="filter" size={17} /> Filtrer
            {activeFilters.length > 0 && <i>{activeFilters.length}</i>}
          </button>
        </div>
        {activeFilters.length > 0 && (
          <div className="filter-chips">
            {activeFilters.map((f) => (
              <button key={f.label} onClick={f.clear} aria-label={`Retirer ${f.label}`}>
                {f.label} <span aria-hidden="true">×</span>
              </button>
            ))}
            <button className="filter-chips-clear" onClick={resetFilters}>
              Tout effacer
            </button>
          </div>
        )}
        </div>
        <div className="product-grid">
          {list.slice(0, partial ? 6 : limit).map((p, i) => {
            // Un encart pleine largeur après les deux premiers rangs, puis tous les quatre rangs
            const slot = i >= 3 && (i - 3) % 8 === 0 ? (i - 3) / 8 : -1
            const insert = slot >= 0 ? inserts[slot] : undefined
            return (
              <Fragment key={p.handle}>
                <ProductCard
                  product={toCard(p)}
                  onClick={() => openProduct(p.handle)}
                />
                {insert && i < list.length - 1 && (
                  <ShopInsert
                    insert={insert}
                    go={go}
                    openProduct={openProduct}
                    openCollection={choose}
                  />
                )}
              </Fragment>
            )
          })}
        </div>
        {list.length === 0 && (
          <div className="search-empty search-empty--page">
            <p>Aucun parfum ne correspond à cette recherche.</p>
            <Button variant="outline" onClick={openSearch}>
              Modifier la recherche
            </Button>
          </div>
        )}
        {!partial && limit < list.length && (
          <div className="load-more">
            <p>
              Vous avez vu {limit} parfums sur {list.length}
            </p>
            <div className="load-progress">
              <i style={{ width: `${(limit / list.length) * 100}%` }} />
            </div>
            <button onClick={() => setLimit((l) => l + 24)}>Voir plus</button>
          </div>
        )}
        {!partial && (
          <section className="section shop-maisons">
            <SectionTitle title="Nos maisons" />
            <Maisons open={choose} />
          </section>
        )}
        {filter && (
          <div className="sheet-backdrop" onClick={() => setFilter(false)}>
            <aside
              className="bottom-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sheet-handle" />
              <div className="sheet-title">
                <h2>Filtrer</h2>
                <IconButton
                  icon="close"
                  label="Fermer"
                  onClick={() => setFilter(false)}
                />
              </div>
              <div className="filter-group">
                <span>Trier</span>
                <div className="filter-pills">
                  {[
                    ["", "Pertinence"],
                    ["asc", "Prix croissant"],
                    ["desc", "Prix décroissant"],
                  ].map(([value, label]) => (
                    <button key={value} className={sort === value ? "is-on" : ""} onClick={() => setSort(value)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {familyOptions.length > 0 && (
                <div className="filter-group">
                  <span>Famille olfactive</span>
                  <div className="filter-pills">
                    {familyOptions.map((x) => (
                      <button key={x} className={family.includes(x) ? "is-on" : ""} onClick={() => setFamily((l) => toggle(l, x))}>
                        {x}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="filter-group">
                <span className="filter-price-head">
                  Prix maximum
                  <b>{maxPrice ? `Jusqu’à ${maxPrice} €` : "Tous les prix"}</b>
                </span>
                <input
                  className="filter-range"
                  type="range"
                  min={priceFloor}
                  max={priceCeil}
                  step={5}
                  value={maxPrice ? Number(maxPrice) : priceCeil}
                  style={{ ["--fill" as string]: `${(((maxPrice ? Number(maxPrice) : priceCeil) - priceFloor) / Math.max(priceCeil - priceFloor, 1)) * 100}%` }}
                  onChange={(e) => setMaxPrice(Number(e.target.value) >= priceCeil ? "" : e.target.value)}
                  aria-label="Prix maximum"
                />
                <span className="filter-range-ends">
                  <small>{priceFloor} €</small>
                  <small>{priceCeil} €</small>
                </span>
              </div>
              {brandOptions.length > 0 && (
                <div className="filter-group">
                  <span>Maisons</span>
                  <div className="filter-pills">
                    {brandOptions.map((x) => (
                      <button key={x} className={brand.includes(x) ? "is-on" : ""} onClick={() => setBrand((l) => toggle(l, x))}>
                        {x}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <label className="filter-row">
                <span>Concentration</span>
                <select value={concentration} onChange={(e) => setConcentration(e.target.value)}>
                  <option value="">Toutes</option>
                  {concentrationOptions.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </label>
              <label className="filter-row">
                <span>Format</span>
                <select value={size} onChange={(e) => setSize(e.target.value)}>
                  <option value="">Tous</option>
                  {sizeOptions.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </label>
              <label className="filter-row filter-switch">
                <span>Disponibles uniquement</span>
                <input type="checkbox" role="switch" checked={inStock} onChange={(e) => setInStock(e.target.checked)} />
              </label>
              <div className="sheet-actions">
                <button onClick={resetFilters} className="reset">
                  Réinitialiser
                </button>
                <Button onClick={() => setFilter(false)}>
                  Afficher {list.length} résultat{list.length > 1 ? "s" : ""}
                </Button>
              </div>
            </aside>
          </div>
        )}
      </main>
    </>
  )
}

// Familles de matières : chaque note du catalogue est rattachée à une famille illustrée.
// L'ordre compte (« Bois de santal » est un bois, « Ambre gris » une résine).
const noteFamilies: {
  key: string
  label: string
  tint: string
  words: string[]
  icon: ReactNode
}[] = [
  {
    key: "cuir",
    label: "Cuir & tabac",
    tint: "#7a5a43",
    words: ["cuir", "daim", "tabac", "castor", "bouleau", "animal"],
    icon: (
      <path d="M7 4c2 1 8 1 10 0l1 4 2 2-1 6 1 4c-3-1-9-1-14 0l1-4-1-6 2-2 1-4Z" />
    ),
  },
  {
    key: "ambre",
    label: "Résines & ambres",
    tint: "#b07a3c",
    words: [
      "ambre",
      "ambrox",
      "benjoin",
      "ciste",
      "encens",
      "oliban",
      "myrrhe",
      "labdanum",
      "styrax",
      "résine",
      "elemi",
      "élémi",
      "elémi",
      "baume",
      "ambrofix",
      "beenjoin",
    ],
    icon: (
      <>
        <path d="M12 3c3.5 4.6 6 8 6 11a6 6 0 0 1-12 0c0-3 2.5-6.4 6-11Z" />
        <path d="M9.5 14.5a2.6 2.6 0 0 0 2.5 2.5" />
      </>
    ),
  },
  {
    key: "gourmand",
    label: "Gourmandises",
    tint: "#8a6a4a",
    words: [
      "vanill",
      "caramel",
      "tonka",
      "amande",
      "pralin",
      "cacao",
      "chocolat",
      "café",
      "miel",
      "rhum",
      "lait",
      "guimauve",
      "crème",
      "barbe",
      "pistache",
      "sésame",
      "coumarine",
      "sucre",
      "noisette",
      "biscuit",
      "meringue",
      "datte",
      "cognac",
      "whisky",
      "liqueur",
      "cassonade",
      "popcorn",
      "noix",
      "tofee",
      "toffee",
      "madeleine",
      "riz",
      "brandy",
      "champagne",
      "cire",
      "cappuccino",
      "caramal",
      "alcool",
    ],
    icon: (
      <>
        <path d="M6 20C5 13 9 5 18 4c1 8-4 15-12 16Z" />
        <path d="M6 20c3-4 6-8 11-14" />
      </>
    ),
  },
  {
    key: "epice",
    label: "Épices",
    tint: "#a4542f",
    words: [
      "safran",
      "cardamome",
      "gingembre",
      "cannelle",
      "canelle",
      "poivre",
      "muscade",
      "girofle",
      "giroffle",
      "coriand",
      "épice",
      "epice",
      "cumin",
      "piment",
      "anis",
      "badiane",
      "curcuma",
      "baies roses",
      "epicé",
      "épicé",
    ],
    icon: (
      <path d="M12 3l2 6.3L20.6 8 16 12l4.6 4-6.6-1.3L12 21l-2-6.3L3.4 16 8 12 3.4 8 10 9.3 12 3Z" />
    ),
  },
  {
    key: "fleur",
    label: "Fleurs",
    tint: "#b98a8f",
    words: [
      "rose",
      "jasmin",
      "iris",
      "tubéreuse",
      "géranium",
      "violette",
      "héliotrope",
      "ylang",
      "fleur",
      "osmanthus",
      "muguet",
      "magnolia",
      "pivoine",
      "lys",
      "freesia",
      "gardénia",
      "tiaré",
      "frangipan",
      "mimosa",
      "néroli",
      "neroli",
      "davana",
      "narcisse",
      "orchidée",
      "œillet",
      "oeillet",
      "orris",
      "champaca",
      "lilas",
      "hibiscus",
      "camélia",
      "hedione",
      "tubereuse",
      "cyclamen",
      "immortelle",
      "gèranium",
      "feuri",
      "fleuri",
      "violettte",
      "tagète",
      "paradisone",
    ],
    icon: (
      <>
        <circle cx="12" cy="12" r="2.2" />
        <path d="M12 9.8C10 7.5 10.4 4 12 3c1.6 1 2 4.5 0 6.8ZM12 14.2c2 2.3 1.6 5.8 0 6.8-1.6-1-2-4.5 0-6.8ZM9.8 12C7.5 14 4 13.6 3 12c1-1.6 4.5-2 6.8 0ZM14.2 12c2.3-2 5.8-1.6 6.8 0-1 1.6-4.5 2-6.8 0Z" />
      </>
    ),
  },
  {
    key: "agrume",
    label: "Agrumes",
    tint: "#c9a23f",
    words: [
      "bergamote",
      "citron",
      "mandarine",
      "pamplemousse",
      "orange",
      "agrume",
      "yuzu",
      "petit grain",
      "petitgrain",
      "lime",
      "cédrat",
      "pomelo",
      "clémentine",
      "kumquat",
      "tangerine",
      "bigarade",
      "biragade",
      "madarine",
    ],
    icon: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 4v16M4 12h16M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6" />
      </>
    ),
  },
  {
    key: "fruit",
    label: "Fruits",
    tint: "#b45f5a",
    words: [
      "framboise",
      "pêche",
      "peche",
      "cassis",
      "pomme",
      "poire",
      "figue",
      "prune",
      "ananas",
      "cerise",
      "mangue",
      "melon",
      "fraise",
      "litchi",
      "abricot",
      "fruit",
      "passion",
      "coco",
      "baie",
      "grenade",
      "mûre",
      "groseille",
      "raisin",
      "rhubarbe",
      "goyave",
      "banane",
      "cranberry",
      "myrtille",
      "coing",
      "figuier",
    ],
    icon: (
      <>
        <circle cx="12" cy="14" r="6" />
        <path d="M12 8c0-2 1-4 3-5M12 8c-2-2-4-2-6-1 1 2 3 2 6 1Z" />
      </>
    ),
  },
  {
    key: "vert",
    label: "Notes vertes & aromatiques",
    tint: "#6f7c4c",
    words: [
      "lavande",
      "basilic",
      "menthe",
      "romarin",
      "sauge",
      "thé",
      "maté",
      "eucalyptus",
      "herbe",
      "feuille",
      "carotte",
      "galbanum",
      "verveine",
      "estragon",
      "thym",
      "absinthe",
      "armoise",
      "tomate",
      "cannabis",
      "fougère",
      "verte",
      "vert",
      "angélique",
      "angelique",
      "myrte",
    ],
    icon: (
      <>
        <path d="M5 19C5 10 10 5 20 4c0 10-5 15-15 15Z" />
        <path d="M5 19 15 9" />
      </>
    ),
  },
  {
    key: "marin",
    label: "Notes marines",
    tint: "#5b7a86",
    words: [
      "marin",
      "sel",
      "aquati",
      "ozon",
      "algue",
      "embrun",
      "pluie",
      "iod",
    ],
    icon: (
      <path d="M3 9c3-2 6 2 9 0s6 2 9 0M3 14c3-2 6 2 9 0s6 2 9 0M3 19c3-2 6 2 9 0s6 2 9 0" />
    ),
  },
  {
    key: "bois",
    label: "Bois",
    tint: "#6b5440",
    words: [
      "cèdre",
      "cédre",
      "cedre",
      "santal",
      "vétiver",
      "vètiver",
      "vetiver",
      "bois",
      "oud",
      "gaïac",
      "gaiac",
      "cyprès",
      "papyrus",
      "amberwood",
      "palissandre",
      "cashmeran",
      "cypriol",
      "mousse",
      "patchouli",
      "amyris",
      "pin",
      "sapin",
      "akigalawood",
      "cachemire",
      "racine",
      "cade",
      "cetalox",
      "georgywood",
      "genévrier",
      "gaîac",
    ],
    icon: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1.6" />
      </>
    ),
  },
  {
    key: "musc",
    label: "Muscs & notes poudrées",
    tint: "#9a8b7a",
    words: [
      "musc",
      "ambrette",
      "aldéhyde",
      "aldehyde",
      "linge",
      "poudr",
      "iso e",
      "civette",
      "peau",
    ],
    icon: (
      <>
        <circle cx="12" cy="12" r="3" />
        <circle cx="12" cy="12" r="6" strokeDasharray="1.5 2.5" />
        <circle cx="12" cy="12" r="9" strokeDasharray="1 3.5" />
      </>
    ),
  },
]

function noteFamily(note: string) {
  const n = note.toLowerCase()
  return (
    noteFamilies.find((f) => f.words.some((w) => n.includes(w))) ??
    noteFamilies[noteFamilies.length - 1]
  )
}

function NoteChip({ note }: { note: string }) {
  const family = noteFamily(note)
  return (
    <li className="note-chip" title={family.label}>
      <span className="note-icon" style={{ color: family.tint }}>
        <svg viewBox="0 0 24 24" width="18" height="18" className="icon">
          {family.icon}
        </svg>
      </span>
      {note.trim()}
    </li>
  )
}

type StrataTier = {
  label: string
  // Le mouvement traduit la volatilité : la tête s'évapore, le cœur éclot, le fond se dépose
  motion: "rise" | "bloom" | "settle"
  time: string
  when: string
  notes: string[]
}

// Nom court d'une matière pour l'aperçu : « Essence de bergamote » devient « Bergamote »
function shortNote(note: string) {
  const short = note
    .trim()
    .replace(/^(essence|absolue|extrait|huile essentielle|accord|notes?)\s+(de\s+|d['’]\s*|du\s+)?/i, "")
  return short.charAt(0).toUpperCase() + short.slice(1)
}

const strataCopy: Record<StrataTier["motion"], string> = {
  rise: "Les molécules les plus légères, celles qui s’envolent en premier.",
  bloom: "Le caractère du parfum, qui se révèle quand la tête s’efface.",
  settle: "Les matières denses, qui restent sur la peau et signent le sillage.",
}

// Les trois strates : plaques de travertin empilées. À l'entrée dans l'écran, chaque plaque
// se soulève à son tour et révèle ses matières ; un toucher ouvre la plaque choisie.
function NoteStrata({ tiers }: { tiers: StrataTier[] }) {
  const root = useRef<HTMLDivElement>(null)
  const [lit, setLit] = useState<number | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [progress, setProgress] = useState(0)
  const [played, setPlayed] = useState(false)
  const timers = useRef<number[]>([])
  const stopSequence = () => {
    timers.current.forEach((t) => clearTimeout(t))
    timers.current = []
    setLit(null)
  }
  useEffect(() => {
    const el = root.current
    if (!el) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        setPlayed(true)
        if (reduced) {
          setProgress(1)
          return
        }
        // Séquence automatique : une plaque après l'autre, puis tout se repose
        const step = 1900
        tiers.forEach((_, i) => {
          timers.current.push(
            window.setTimeout(() => {
              setLit(i)
              setProgress((i + 1) / tiers.length)
            }, 500 + i * step),
          )
        })
        timers.current.push(
          window.setTimeout(() => setLit(null), 500 + tiers.length * step),
        )
      },
      { threshold: 0.4 },
    )
    observer.observe(el)
    return () => {
      observer.disconnect()
      timers.current.forEach((t) => clearTimeout(t))
    }
  }, [tiers])
  const toggle = (i: number) => {
    stopSequence()
    setProgress(1)
    tapFeedback()
    setOpen((o) => (o === i ? null : i))
  }
  const active = open ?? lit
  return (
    <div
      ref={root}
      className={`strata${played ? " is-played" : ""}${active !== null ? " has-active" : ""}`}
      style={{ "--progress": progress } as CSSProperties}
    >
      <div className="strata-rail" aria-hidden="true">
        <i />
        {tiers.map((t, i) => (
          <span key={t.label} className={active === i ? "is-on" : ""}>
            {t.time}
          </span>
        ))}
      </div>
      <ol className="strata-stack">
        {tiers.map((tier, i) => {
          const state =
            open === i ? "is-open" : lit === i ? "is-lit" : active !== null ? "is-rest" : ""
          return (
            <li
              key={tier.label}
              className={`stratum stratum--${tier.motion} ${state}`}
              style={{ "--i": i } as CSSProperties}
            >
              <button
                className="stratum-face"
                aria-expanded={open === i}
                onClick={() => toggle(i)}
              >
                <span className="stratum-sheen" aria-hidden="true" />
                <span className="stratum-particles" aria-hidden="true">
                  {Array.from({ length: 9 }, (_, k) => (
                    <i key={k} style={{ "--k": k } as CSSProperties} />
                  ))}
                </span>
                <span className="stratum-index">0{i + 1}</span>
                <span className="stratum-title">{tier.label}</span>
                <span className="stratum-when">{tier.when}</span>
                <span className="stratum-count">
                  {tier.notes.length} matière{tier.notes.length > 1 ? "s" : ""}
                  <Icon name="plus" size={14} />
                </span>
                <ul className="stratum-preview">
                  {tier.notes.slice(0, 4).map((n, k) => (
                    <li key={n} style={{ "--n": k } as CSSProperties}>
                      {shortNote(n)}
                    </li>
                  ))}
                </ul>
              </button>
              <div className="stratum-body">
                <div>
                  <p>{strataCopy[tier.motion]}</p>
                  <ul className="stratum-notes">
                    {tier.notes.map((n, k) => (
                      <StratumNote key={n} note={n} index={k} />
                    ))}
                  </ul>
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      <p className="strata-hint">
        Touchez une strate pour découvrir toutes ses matières
      </p>
    </div>
  )
}

function StratumNote({ note, index }: { note: string; index: number }) {
  const family = noteFamily(note)
  return (
    <li style={{ "--n": index, "--tint": family.tint } as CSSProperties}>
      <span className="stratum-note-icon">
        <svg viewBox="0 0 24 24" width="20" height="20" className="icon">
          {family.icon}
        </svg>
      </span>
      <span>
        <b>{note.trim()}</b>
        <small>{family.label}</small>
      </span>
    </li>
  )
}

function OlfactoryPyramid({ product }: { product: CatalogueProduct }) {
  const tiers = [
    {
      label: "Tête",
      motion: "rise",
      time: "0 min",
      when: "Les premières minutes",
      notes: product.notes.top,
    },
    {
      label: "Cœur",
      motion: "bloom",
      time: "30 min",
      when: "Après 30 minutes",
      notes: product.notes.heart,
    },
    {
      label: "Fond",
      motion: "settle",
      time: product.longevity ? `${product.longevity} h` : "Sillage",
      when: product.longevity
        ? `Jusqu’à ${product.longevity} heures`
        : "Le sillage qui demeure",
      notes: product.notes.base,
    },
  ]
    // Une note saisie deux fois dans la fiche ne s'affiche qu'une fois
    .map((t) => ({
      ...t,
      notes: t.notes.filter(
        (n, i, all) =>
          n.trim().length > 1 &&
          all.findIndex((o) => o.trim().toLowerCase() === n.trim().toLowerCase()) === i,
      ),
    }))
    .filter((t) => t.notes.length > 0) as StrataTier[]
  const visual =
    visuels.notes[(product.handle as keyof typeof visuels.notes)] ??
    visuels.editorial[(product.handle as keyof typeof visuels.editorial)]
  const families = [
    ...new Set(
      [...product.notes.top, ...product.notes.heart, ...product.notes.base].map(
        (n) => noteFamily(n).label,
      ),
    ),
  ].slice(0, 4)
  if (tiers.length === 0) return null
  return (
    <section className="olfactory">
      <h2>Ce que l’on sent, et quand</h2>
      {visual && (
        <figure className="olfactory-visual">
          <img
            src={visual}
            alt={`Les matières de ${product.name}`}
            loading="lazy"
          />
          <figcaption>Les matières de {product.name}</figcaption>
        </figure>
      )}
      <NoteStrata tiers={tiers} />
      <div className="olfactory-character">
        {families.length > 0 && (
          <div className="character-row">
            <span>Matières dominantes</span>
            <p>{families.join(" · ")}</p>
          </div>
        )}
        {product.sillage && (
          <div className="character-row">
            <span>Sillage</span>
            <div
              className="gauge-dots"
              aria-label={`Sillage ${product.sillage} sur 5`}
            >
              {[1, 2, 3, 4, 5].map((x) => (
                <i key={x} className={x <= product.sillage! ? "on" : ""} />
              ))}
            </div>
          </div>
        )}
        {product.longevity && (
          <div className="character-row">
            <span>Tenue</span>
            <div className="gauge-bar">
              <i
                style={{
                  width: `${Math.min(product.longevity / 12, 1) * 100}%`,
                }}
              />
              <b>{product.longevity} h</b>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

// Parfums proches : matières en commun et même famille, hors de la maison déjà présentée
function similarProducts(product: CatalogueProduct): CatalogueProduct[] {
  const notesOf = (p: CatalogueProduct) =>
    [...p.notes.top, ...p.notes.heart, ...p.notes.base].map(normalize).filter((n) => n.length > 1)
  const isPerfume = (p: CatalogueProduct) => /parfum|extrait|eau de/i.test(p.type ?? "")
  const mine = new Set(notesOf(product))
  const family = product.family?.split(" ")[0] ?? ""
  if (mine.size === 0 && !family) return []
  return catalogue.products
    .filter(
      (p) =>
        p.handle !== product.handle &&
        p.brand !== product.brand &&
        p.available &&
        isPerfume(p) === isPerfume(product),
    )
    .map((p) => ({
      p,
      score:
        notesOf(p).filter((n) => mine.has(n)).length +
        (family && (p.family?.split(" ")[0] ?? "") === family ? 2 : 0),
    }))
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((x) => x.p)
}

// Visuels en plein écran : on glisse d'une photo à l'autre, on touche pour zoomer
function Lightbox({
  images,
  start,
  label,
  onClose,
}: {
  images: string[]
  start: number
  label: string
  onClose: () => void
}) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(start)
  const [zoomed, setZoomed] = useState(false)
  useEffect(() => {
    const el = track.current
    if (el) el.scrollLeft = start * el.clientWidth
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    const { overflow } = document.body.style
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = overflow
    }
  }, [])
  const toggleZoom = (e: { currentTarget: HTMLDivElement; clientX: number; clientY: number }) => {
    const slide = e.currentTarget
    const r = slide.getBoundingClientRect()
    const fx = (e.clientX - r.left) / r.width
    const fy = (e.clientY - r.top) / r.height
    const next = !zoomed
    setZoomed(next)
    if (next)
      requestAnimationFrame(() => {
        slide.scrollLeft = (slide.scrollWidth - slide.clientWidth) * fx
        slide.scrollTop = (slide.scrollHeight - slide.clientHeight) * fy
      })
  }
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={label}>
      <div
        ref={track}
        className={zoomed ? "lightbox-track is-zoomed" : "lightbox-track"}
        onScroll={(e) => {
          if (!zoomed)
            setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))
        }}
      >
        {images.map((src, i) => (
          <div
            key={src}
            className={zoomed && i === index ? "lightbox-slide is-zoomed" : "lightbox-slide"}
            onClick={toggleZoom}
          >
            <img src={sizedImage(src, 1600)} alt={`${label}, visuel ${i + 1}`} />
          </div>
        ))}
      </div>
      <button type="button" className="lightbox-close" aria-label="Fermer" onClick={onClose}>
        <Icon name="close" />
      </button>
      <span className="lightbox-count">
        {index + 1} / {images.length}
      </span>
      <p className="lightbox-hint">{zoomed ? "Touchez pour revenir" : "Touchez l’image pour zoomer"}</p>
    </div>
  )
}

// Photo « avec décor » (mise en scène, fond coloré) ou flacon détouré sur fond clair ? On regarde le pourtour
// d'une miniature : un bord presque blanc signale un détouré. Les photos avec décor remplissent tout le cadre.
const sceneCache = new Map<string, boolean>()
function isScenePhoto(src: string): Promise<boolean> {
  const known = sceneCache.get(src)
  if (known !== undefined) return Promise.resolve(known)
  return new Promise((resolve) => {
    const probe = new Image()
    probe.crossOrigin = "anonymous"
    probe.onerror = () => resolve(false)
    probe.onload = () => {
      try {
        const size = 20
        const canvas = document.createElement("canvas")
        canvas.width = canvas.height = size
        const context = canvas.getContext("2d")
        if (!context) return resolve(false)
        context.fillStyle = "#fff"
        context.fillRect(0, 0, size, size)
        context.drawImage(probe, 0, 0, size, size)
        const { data } = context.getImageData(0, 0, size, size)
        let light = 0
        let total = 0
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++) {
            if (x > 0 && x < size - 1 && y > 0 && y < size - 1) continue
            const i = (y * size + x) * 4
            total++
            if (Math.min(data[i], data[i + 1], data[i + 2]) > 226) light++
          }
        const scene = light / total < 0.72
        sceneCache.set(src, scene)
        resolve(scene)
      } catch {
        // Image non lisible (origine sans autorisation) : on garde la présentation détourée
        resolve(false)
      }
    }
    probe.src = sizedImage(src, 64)
  })
}
function useScenePhotos(images: string[]) {
  const [scenes, setScenes] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(images.filter((src) => sceneCache.has(src)).map((src) => [src, sceneCache.get(src)!])),
  )
  useEffect(() => {
    let alive = true
    for (const src of images)
      void isScenePhoto(src).then((scene) => {
        if (alive && scene) setScenes((s) => (s[src] ? s : { ...s, [src]: true }))
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [images.join("|")])
  return scenes
}

function Product({
  go,
  product,
  openProduct,
  openCollection,
}: {
  go: (s: Screen) => void
  product: CatalogueProduct
  openProduct: OpenProduct
  openCollection: (handle: string) => void
}) {
  const back = useContext(NavContext)
  const openCreateur = useContext(CreateurContext)
  const { settings, experiences } = useContent()
  const { customer, stockAlerts } = useOrders()
  const soldOut = !product.variants.some((v) => v.available)
  const watching = stockAlerts.includes(product.handle)
  const [alertBusy, setAlertBusy] = useState(false)
  const [alertError, setAlertError] = useState<string | null>(null)
  useEffect(() => {
    if (!alertError) return
    const timer = window.setTimeout(() => setAlertError(null), 4000)
    return () => window.clearTimeout(timer)
  }, [alertError])
  const firstAvailable = product.variants.findIndex((v) => v.available)
  const [variantIndex, setVariantIndex] = useState(Math.max(firstAvailable, 0))
  const [slide, setSlide] = useState(0)
  const [added, setAdded] = useState(false)
  const [zoom, setZoom] = useState<number | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [solid, setSolid] = useState(false)
  const [copied, setCopied] = useState(false)
  const gallery = useRef<HTMLDivElement>(null)
  const scenes = useScenePhotos(product.images)
  const buy = useRef<HTMLDivElement>(null)
  const cartIcon = useRef<HTMLSpanElement>(null)
  const addedTimer = useRef(0)
  const cart = useCart()
  const recent = useRecentlyViewed()
  const variant = product.variants[variantIndex] ?? product.variants[0]
  const onSale = Boolean(variant.compareAt && variant.compareAt > variant.price)
  const promoEndsAt = (product as unknown as { promoEndsAt?: string | null }).promoEndsAt
  // 1 € payé = 1 point, sur le prix affiché. Une carte cadeau ne rapporte pas de points.
  const earnedPoints = (product as unknown as { isGiftCard?: boolean }).isGiftCard
    ? 0
    : Math.floor(variant.price * (Number(settings.loyalty_points_per_euro) || 1))
  const traits = [
    ["Concentration", concentrationOf(product)],
    ["Famille", product.family ?? ""],
    ["Genre", product.gender ?? ""],
  ].filter(([, v]) => v) as [string, string][]
  const facts = [
    product.perfumer && ["Parfumeur", product.perfumer],
    product.seasons.length > 0 && ["Saisons", product.seasons.join(", ")],
  ].filter(Boolean) as [string, string][]
  const maison = catalogue.maisons.find((m) =>
    product.collections.includes(m.handle),
  )
  const sameHouse = catalogue.products
    .filter((p) => p.brand === product.brand && p.handle !== product.handle)
    .sort((a, b) => Number(b.available) - Number(a.available))
    .slice(0, 10)
  const similar = useMemo(() => similarProducts(product), [product.handle, catalogue.products.length])
  const viewed = recent
    .filter((h) => h !== product.handle && !hiddenHandles.has(h))
    .map((h) => productByHandle.get(h))
    .filter((p): p is CatalogueProduct => Boolean(p))
    .slice(0, 8)
  // Parfumeurs de ce parfum (portraits du site ou ligne « Parfumeur ») qui signent d'autres créations du catalogue
  const byPerfumer = [
    ...new Set([
      ...(parfumeursByProduct.get(product.handle) ?? []).map((x) => x.createur.name),
      ...perfumerNames(product.perfumer),
    ]),
  ]
    .map((name) => {
      const fiche = fichesCreateurs().find((f) => f.name === name)
      const others = (fiche?.products ?? [])
        .filter((x) => x.handle !== product.handle)
        .map((x) => productByHandle.get(x.handle)!)
        .sort((a, b) => Number(b.available) - Number(a.available))
        .slice(0, 10)
      return { fiche: fiche!, others }
    })
    .filter((x) => x.fiche && x.others.length > 0)
    .slice(0, 2)
  // Services réellement proposés par la boutique (réglages de l'admin)
  const services = [
    isOn(settings.feature_delivery) &&
      settings.relay_enabled &&
      settings.relay_price != null &&
      settings.relay_free_above != null && {
        icon: "map" as IconName,
        title: "Point relais offert",
        text: `Dès ${euro(Number(settings.relay_free_above))} d’achat`,
      },
    isOn(settings.feature_pickup) &&
      Boolean(settings.address?.trim()) && {
        icon: "store" as IconName,
        title: "Retrait en boutique",
        text: settings.shop_name?.trim() || "Chez VANORA",
      },
    isOn(settings.feature_experiences) &&
      experiences.length > 0 && {
        icon: "calendar" as IconName | null,
        title: "Le sentir avant de choisir",
        text: "Réserver un moment en boutique",
        onClick: () => go("experiences"),
      },
  ].filter(Boolean) as { icon: IconName; title: string; text: string; onClick?: () => void }[]
  const longDescription = (product.description?.length ?? 0) > 280
  // Lien du site public, pas l'adresse technique de la boutique
  const shareUrl = `https://vanora-parfums.com/products/${product.handle}`
  const canShare =
    shopifyConfigured && (typeof navigator.share === "function" || Boolean(navigator.clipboard))

  useEffect(() => {
    rememberViewed(product.handle)
    // Les autres visuels sont prêts avant qu'on glisse dessus
    product.images.slice(1, 3).forEach((src) => warmImage(sizedImage(src, 1080)))
  }, [product.handle])

  // La barre du haut devient pleine une fois la photo passée ; la photo recule légèrement
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const el = gallery.current
      if (!el) return
      const height = el.offsetHeight
      const y = Math.max(window.scrollY, 0)
      el.style.setProperty("--scroll", String(Math.min(y / height, 1)))
      setSolid(y > height - 110)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      cancelAnimationFrame(frame)
      clearTimeout(addedTimer.current)
    }
  }, [])

  const share = async () => {
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: `${product.name} — ${product.brand}`, url: shareUrl })
      } else {
        await navigator.clipboard.writeText(shareUrl)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 2200)
      }
    } catch {
      // Partage annulé par l'utilisateur : rien à signaler
    }
  }
  const addToCart = () => {
    cart.add(product.handle, variant.label)
    tapFeedback()
    if (product.images[0])
      flyToCart(buy.current, cartIcon.current, sizedImage(product.images[0], 160))
    setAdded(true)
    clearTimeout(addedTimer.current)
    addedTimer.current = window.setTimeout(() => setAdded(false), 3400)
  }

  return (
    <>
      <header className={solid ? "pdp-bar is-solid" : "pdp-bar"}>
        <button
          type="button"
          className="pdp-bar-button"
          aria-label="Retour"
          onClick={() => back(() => go("shop"))}
        >
          <Icon name="back" />
        </button>
        <span className="pdp-bar-title" aria-hidden={!solid}>
          <small>{product.brand}</small>
          <b>{product.name}</b>
        </span>
        <div className="pdp-bar-actions">
          {canShare && (
            <button type="button" className="pdp-bar-button" aria-label="Partager" onClick={share}>
              <Icon name={copied ? "check" : "share"} />
            </button>
          )}
          <button
            type="button"
            className="pdp-bar-button"
            aria-label={cart.count > 0 ? `Panier, ${cart.count} article${cart.count > 1 ? "s" : ""}` : "Panier"}
            onClick={() => go("cart")}
          >
            <span ref={cartIcon} className="pdp-cart-icon">
              <Icon name="bag" />
            </span>
            {cart.count > 0 && (
              <span className="badge" key={cart.count}>
                {badgeText(cart.count)}
              </span>
            )}
          </button>
        </div>
      </header>
      {copied && <p className="pdp-toast" role="status">Lien copié</p>}
      <main className="product-page pdp">
        <div className={scenes[product.images[slide]] ? "pdp-gallery on-scene" : "pdp-gallery"} ref={gallery}>
          <div
            className="gallery-track"
            onScroll={(e) =>
              setSlide(
                Math.round(
                  e.currentTarget.scrollLeft / e.currentTarget.clientWidth,
                ),
              )
            }
          >
            {product.images.map((src, i) => (
              <button
                type="button"
                className={scenes[src] ? "pdp-slide is-scene" : "pdp-slide"}
                key={src}
                aria-label={`Agrandir le visuel ${i + 1}`}
                onClick={() => setZoom(i)}
              >
                <img
                  src={sizedImage(src, 1080)}
                  alt={`${product.brand} — ${product.name}, visuel ${i + 1}`}
                  loading={i === 0 ? "eager" : "lazy"}
                  decoding="async"
                  style={
                    i === 0
                      ? ({
                          // Même photo en petit, déjà chargée par la carte : rien ne clignote à l'ouverture
                          backgroundImage: `url("${sizedImage(src, 480)}")`,
                          viewTransitionName: slide === 0 ? "product-hero" : undefined,
                        } as CSSProperties)
                      : undefined
                  }
                />
              </button>
            ))}
          </div>
          <div className="pdp-gallery-foot">
            {onSale ? (
              <span className="offer-tag">Offre spéciale</span>
            ) : !product.available ? (
              <span className="chip">Épuisé</span>
            ) : isNew(product.handle) ? (
              <span className="chip">Nouveau</span>
            ) : (
              <span />
            )}
            {product.images.length > 1 && (
              <div className="pdp-dots" aria-label={`Visuel ${slide + 1} sur ${product.images.length}`}>
                {product.images.map((src, i) => (
                  <i key={src} className={i === slide ? "on" : ""} />
                ))}
              </div>
            )}
            <FavoriteButton handle={product.handle} />
          </div>
        </div>
        <section className="product-info pdp-info">
          {/* La maison à gauche, la disponibilité en face */}
          <div className="pdp-head">
            {maison ? (
              <button type="button" className="pdp-brand" onClick={() => openCollection(maison.handle)}>
                {maison.logo && (cutoutLogos.has(maison.handle) || !onPaper(maison)) && (
                  <img
                    className="pdp-brand-logo"
                    src={cutoutLogos.has(maison.handle) ? markOf(maison.logo) : maison.logo}
                    alt=""
                  />
                )}
                <span>
                  {product.brand}
                  <Icon name="arrow" size={12} />
                </span>
              </button>
            ) : (
              <span className="pdp-brand">
                <span>{product.brand}</span>
              </span>
            )}
            <span className={variant.available ? "pdp-stock" : "pdp-stock is-out"}>
              <i />
              {variant.available ? "En stock" : "Épuisé"}
            </span>
          </div>
          <h1>{product.name}</h1>
          {product.type && <p className="subline">{product.type}</p>}
          {/* Prix : un seul chiffre fort ; en promotion, l'ancien prix barré et la remise en pastille discrète */}
          <div className="pdp-price" key={variant.label}>
            <strong>{euro(variant.price)}</strong>
            {onSale && <s>{euro(variant.compareAt!)}</s>}
            {onSale && <em>−{Math.round((1 - variant.price / variant.compareAt!) * 100)} %</em>}
          </div>
          <p className="pdp-price-note">
            Prix TTC
            {onSale && promoEndsAt && ` · Offre jusqu’au ${orderDate(promoEndsAt)}`}
          </p>
          <div className="option-block">
            <div className="option-label">
              <b>{product.variants.length > 1 ? "Choisir la contenance" : "Contenance"}</b>
            </div>
            <div className="pdp-sizes" role="radiogroup" aria-label="Contenance">
              {product.variants.map((v, i) => {
                const sale = Boolean(v.compareAt && v.compareAt > v.price)
                return (
                  <button
                    type="button"
                    role="radio"
                    key={v.label}
                    aria-checked={i === variantIndex}
                    className={`pdp-size${i === variantIndex ? " selected" : ""}${v.available ? "" : " is-out"}`}
                    onClick={() => {
                      tapFeedback()
                      setVariantIndex(i)
                    }}
                  >
                    <b>{v.label}</b>
                    {product.variants.length > 1 && (
                      <small>
                        {v.available ? (
                          <>
                            {sale && <s>{euro(v.compareAt!)}</s>} {euro(v.price)}
                          </>
                        ) : (
                          "Épuisé"
                        )}
                      </small>
                    )}
                  </button>
                )
              })}
            </div>
            <ProductCercleNote variantId={(variant as { id?: string }).id} />
          </div>
          {/* Toujours visible, connecté ou non : les points que rapporte cet achat. Sans compte, un toucher ouvre la connexion */}
          {earnedPoints > 0 && (
            <button type="button" className="pdp-loyalty" onClick={() => go(customer ? "loyalty" : "auth")}>
              <span className="pdp-loyalty-ico">
                <img className="engraved-logo" src="/vanora/logo-mark.png" alt="" />
              </span>
              <span className="pdp-loyalty-copy">
                <small>{customer ? "Avec cet achat" : "Connectez-vous ou créez votre compte"}</small>
                <b>
                  Gagnez <em>+{earnedPoints} points</em> de fidélité
                </b>
              </span>
              <Icon name="chevron" size={15} />
            </button>
          )}
          <ProductExtras product={product} go={go} />
          {traits.length > 0 && (
            <dl className="pdp-specs">
              {traits.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {(parfumeursByProduct.get(product.handle) ?? [])
            .flatMap((entry) => {
              const createur = shownCreateur(entry.createur)
              return createur ? [{ createur, word: entry.word }] : []
            })
            .map(({ createur, word }) => (
            <section className="pdp-perfumer" key={createur.name}>
              <div
                className="pdp-perfumer-head"
                role="button"
                tabIndex={0}
                onClick={() => openCreateur(createur.name)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    openCreateur(createur.name)
                  }
                }}
              >
                <span className="pdp-perfumer-photo">
                  <FilmFrame src={createur.photo} crop={createur.crop} />
                </span>
                <p>
                  <small>Créé par</small>
                  <b>{createur.name}</b>
                </p>
                <Icon name="arrow" size={16} />
              </div>
              {word && <blockquote>{word}</blockquote>}
            </section>
          ))}
          {product.description && (
            <div className={longDescription && !expanded ? "pdp-description is-clamped" : "pdp-description"}>
              <p className="description">{product.description}</p>
              {longDescription && (
                <button type="button" className="pdp-more" onClick={() => setExpanded((x) => !x)}>
                  {expanded ? "Réduire" : "Lire la suite"}
                </button>
              )}
            </div>
          )}
          <OlfactoryPyramid product={product} />
          {facts.length > 0 && (
            <dl className="product-facts">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  {k === "Parfumeur" ? (
                    <dd className="fact-links">
                      {perfumerNames(v).map((name) => (
                        <button key={name} type="button" onClick={() => openCreateur(name)}>
                          {name}
                        </button>
                      ))}
                    </dd>
                  ) : (
                    <dd>{v}</dd>
                  )}
                </div>
              ))}
            </dl>
          )}
          {services.length > 0 && (
            <ul className="pdp-services">
              {services.map((s) => {
                const body = (
                  <>
                    <span className="pdp-service-icon">
                      <Icon name={s.icon} size={17} />
                    </span>
                    <span>
                      <b>{s.title}</b>
                      <small>{s.text}</small>
                    </span>
                    {s.onClick && <Icon name="arrow" size={15} />}
                  </>
                )
                return (
                  <li key={s.title}>
                    {s.onClick ? (
                      <button type="button" onClick={s.onClick}>
                        {body}
                      </button>
                    ) : (
                      <div>{body}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        {sameHouse.length > 0 && (
          <section className="section same-house">
            {maison?.logo && (
              <div className="same-house-seal">
                <EngravedLogo
                  handle={maison.handle}
                  src={maison.logo}
                  alt={maison.title}
                />
              </div>
            )}
            <SectionTitle
              title="Découvrir d’autres parfums de la même maison"
              action={maison ? "Voir la maison" : undefined}
              onAction={
                maison ? () => openCollection(maison.handle) : undefined
              }
            />
            <div className="horizontal-list">
              {sameHouse.map((p) => (
                <ProductCard
                  key={p.handle}
                  product={toCard(p)}
                  onClick={() => openProduct(p.handle)}
                />
              ))}
            </div>
          </section>
        )}
        {similar.length > 0 && (
          <section className="section pdp-similar">
            <SectionTitle title="Dans le même esprit" />
            <div className="horizontal-list">
              {similar.map((p) => (
                <ProductCard
                  key={p.handle}
                  product={toCard(p)}
                  onClick={() => openProduct(p.handle)}
                />
              ))}
            </div>
          </section>
        )}
        {/* Le parfumeur de ce parfum et ses autres créations ; sans parfumeur connu, les parfums vus récemment */}
        {byPerfumer.map(({ fiche, others }) => (
          <section className="section pdp-creator" key={fiche.name}>
            <button type="button" className="pdp-creator-head" onClick={() => openCreateur(fiche.name)}>
              <span className="pdp-creator-photo">
                {fiche.photo ? <FilmFrame src={fiche.photo} crop={fiche.crop} /> : <i>{initialsOf(fiche.name)}</i>}
              </span>
              <span className="pdp-creator-copy">
                <small>D’autres créations de</small>
                <b>{fiche.name}</b>
              </span>
              <Icon name="arrow" size={17} />
            </button>
            <div className="horizontal-list">
              {others.map((p) => (
                <ProductCard key={p.handle} product={toCard(p)} onClick={() => openProduct(p.handle)} />
              ))}
            </div>
          </section>
        ))}
        {byPerfumer.length === 0 && viewed.length > 0 && (
          <section className="section pdp-viewed">
            <SectionTitle title="Vus récemment" />
            <div className="horizontal-list pdp-viewed-list">
              {viewed.map((p) => (
                <button
                  type="button"
                  key={p.handle}
                  data-handle={p.handle}
                  className="pdp-viewed-item"
                  onClick={() => openProduct(p.handle)}
                >
                  <span>
                    <img src={sizedImage(p.images[0], 240)} alt="" loading="lazy" />
                  </span>
                  <small>{p.brand}</small>
                  <b>{p.name}</b>
                </button>
              ))}
            </div>
          </section>
        )}
        {added && (
          <button type="button" className="pdp-added" onClick={() => go("cart")}>
            <Icon name="check" size={15} />
            <span>Ajouté au panier</span>
            <b>Voir le panier</b>
          </button>
        )}
        <div className="sticky-buy" ref={buy}>
          <div>
            <span>{variant.label}</span>
            <strong key={variant.label} className={onSale ? "is-sale" : undefined}>
              {euro(variant.price)}
            </strong>
          </div>
          {soldOut ? (
            // Parfum entièrement épuisé : le bouton d'achat devient l'alerte de retour en stock
            <Button
              variant={watching ? "outline" : undefined}
              icon={watching ? "check" : "bell"}
              disabled={alertBusy}
              onClick={async () => {
                if (!customer) {
                  go("auth")
                  return
                }
                setAlertBusy(true)
                setAlertError(null)
                try {
                  await toggleStockAlert(product.handle, product.name)
                } catch (err) {
                  setAlertError(err instanceof Error ? err.message : "L’alerte n’a pas pu être enregistrée.")
                } finally {
                  setAlertBusy(false)
                }
              }}
            >
              {watching ? "Vous serez prévenu" : "Me prévenir du retour"}
            </Button>
          ) : (
            <Button disabled={!variant.available} onClick={addToCart} icon={added ? "check" : "bag"}>
              {!variant.available ? "Épuisé" : added ? "Ajouté au panier" : "Ajouter au panier"}
            </Button>
          )}
        </div>
        {alertError && (
          <p className="pdp-toast" role="alert">
            {alertError}
          </p>
        )}
      </main>
      {zoom != null && (
        <Lightbox
          images={product.images}
          start={zoom}
          label={`${product.brand} — ${product.name}`}
          onClose={() => setZoom(null)}
        />
      )}
    </>
  )
}

// Sous l'achat : choisir le parfum en échantillon dans un coffret (l'alerte de retour est dans la barre d'achat)
function ProductExtras({ product, go }: { product: CatalogueProduct; go: (s: Screen) => void }) {
  const { settings, coffretFormats, productOverrides } = useContent()
  const sampleable =
    boxAvailable(settings, coffretFormats) &&
    product.available &&
    /parfum|extrait|eau de/i.test(product.type ?? "") &&
    !productOverrides.find((o) => o.handle === product.handle)?.coffret_excluded
  if (!sampleable) return null
  return (
    <section className="product-extras">
      {sampleable && (
        <button
          className="product-sample"
          onClick={() => {
            discoveryDraft = [product.handle]
            go("discovery")
          }}
        >
          <Icon name="flacon" size={16} />
          <span>
            <b>Le découvrir en échantillon</b>
            <small>Ajoutez-le à un coffret découverte</small>
          </span>
          <Icon name="arrow" size={15} />
        </button>
      )}
    </section>
  )
}

// Panier vide : de quoi repartir tout de suite, les meilleures ventes et la carte cadeau
function CartEmpty({ go, openProduct }: { go: (s: Screen) => void; openProduct: OpenProduct }) {
  const { settings } = useContent()
  const best = productsIn("nos-meilleures-ventes")
    .filter((p) => p.available)
    .slice(0, 8)
    .map(toCard)
  const gift = giftAmounts(settings)
  return (
    <div className="cart-empty">
      <span className="cart-empty-ico">
        <Icon name="bag" size={24} />
      </span>
      <p>Votre panier est vide.</p>
      <Button onClick={() => go("shop")} icon="arrow">
        Découvrir les parfums
      </Button>
      {best.length > 0 && (
        <section className="cart-ideas">
          <h2>Les plus aimés</h2>
          <div className="horizontal-list">
            {best.map((p) => (
              <ProductCard key={p.handle} product={p} onClick={() => openProduct(p.handle)} />
            ))}
          </div>
        </section>
      )}
      {gift.length > 0 && (
        <button className="cart-gift" onClick={() => go("gift")}>
          <GiftCardMini amount={euro(Math.min(...gift))} />
          <span>
            <b>Offrir une carte cadeau</b>
            <small>Dès {euro(Math.min(...gift))}, envoyée par e-mail</small>
          </span>
          <Icon name="arrow" size={17} />
        </button>
      )}
    </div>
  )
}

function Cart({
  go,
  openProduct,
  onPaid,
}: {
  go: (s: Screen) => void
  onPaid: (order: string) => void
  openProduct: OpenProduct
}) {
  const cart = useCart()
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { customer } = useOrders()
  // Le Cercle : avantage choisi et échantillons, transmis au paiement Shopify
  const cercleCheckout = useRef<(() => Promise<CercleCheckout>) | null>(null)
  const [cercleTotals, setCercleTotals] = useState<CercleTotals | null>(null)
  const { cercle } = useCercle()
  // Un panier avec coffret se règle dans l'app, sans les codes du Cercle : rien ne doit y être promis
  const hasBox = cart.lines.some((l) => l.handle === BOX_HANDLE)
  const saving = (cercleTotals?.savingCents ?? 0) / 100
  const shipping = cercleTotals?.shippingCents ?? null
  const estimated = cart.subtotal - saving + (shipping ?? 0) / 100
  const cercleItems = cart.lines
    .filter((l) => l.handle !== BOX_HANDLE)
    .map((l) => ({
      key: `${l.handle}/${l.variant}`,
      title: l.product.name,
      variantId: (l.product.variants.find((v) => v.label === l.variant) as { id?: string } | undefined)?.id,
      unitCents: Math.round(l.price * 100),
      quantity: l.quantity,
      giftCard: Boolean((l.product as { isGiftCard?: boolean }).isGiftCard),
      collections: (l.product as { collections?: string[] }).collections,
      crossed: Boolean(l.compareAt && l.compareAt > l.price),
    }))
  // Les parfums se paient sur la page de paiement Shopify : la commande arrive dans Shopify comme celles du site.
  // Le coffret découverte n'existe pas dans Shopify : il reste réglé dans l'app (Stripe).
  const pay = async () => {
    if (cart.lines.some((l) => l.handle === BOX_HANDLE)) {
      if (inAppPayment) go("payment")
      else setError("Le coffret découverte se commande depuis l’app mobile VANORA.")
      return
    }
    setPaying(true)
    setError(null)
    try {
      const cercle = cercleCheckout.current ? await cercleCheckout.current() : { codes: [], attributes: [] }
      const url = await createCheckoutUrl(
        cart.lines.map(({ handle, variant, quantity }) => ({ handle, variant, quantity })),
        { email: customer?.email, userId: await currentUserId(), discountCodes: cercle.codes, attributes: cercle.attributes },
      )
      const known = knownOrders()
      await openExternalCheckout(url, () => {
        void afterShopifyCheckout(known, cart.clear).then((order) => order && onPaid(order.name))
      })
      setPaying(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Le paiement n’a pas pu démarrer.")
      setPaying(false)
    }
  }
  return (
    <>
      <Header
        title="Mon panier"
        onBack={() => go("shop")}
        onNavigate={go}
        cart={false}
      />
      <main className="page cart-page">
        <div className="cart-heading">
          <h1>Votre sélection</h1>
          <span>
            {cart.count} article{cart.count > 1 ? "s" : ""}
          </span>
        </div>
        {cart.lines.length === 0 ? (
          <CartEmpty go={go} openProduct={openProduct} />
        ) : (
          <>
            {cart.lines.map((line) => (
              <article className="cart-item" key={`${line.handle}/${line.variant}`}>
                <img
                  src={line.product.images[0]}
                  alt=""
                  onClick={() => (line.handle === BOX_HANDLE ? go("discovery") : openProduct(line.handle))}
                />
                <div>
                  <span className="brand">{line.product.brand}</span>
                  <h3>{line.product.name}</h3>
                  <p>
                    {[line.handle === BOX_HANDLE ? null : line.variant, line.product.type, !line.available && "Épuisé"]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <div className="quantity">
                    <button
                      aria-label={line.quantity === 1 ? "Retirer du panier" : "Retirer un article"}
                      onClick={() =>
                        cart.setQuantity(line.handle, line.variant, line.quantity - 1)
                      }
                    >
                      <Icon name="minus" />
                    </button>
                    <span>{line.quantity}</span>
                    <button
                      aria-label="Ajouter un article"
                      onClick={() =>
                        cart.setQuantity(line.handle, line.variant, line.quantity + 1)
                      }
                    >
                      <Icon name="plus" />
                    </button>
                  </div>
                </div>
                {line.compareAt && line.compareAt > line.price ? (
                  <span className="promo-price">
                    <s>{euro(line.compareAt * line.quantity)}</s>
                    <strong>{euro(line.total)}</strong>
                  </span>
                ) : (
                  <strong>{euro(line.total)}</strong>
                )}
              </article>
            ))}
            {!hasBox && (
              <CartCercle
                items={cercleItems}
                controller={cercleCheckout}
                country={customer?.countryCode || "FR"}
                onTotals={setCercleTotals}
              />
            )}
            {hasBox && cercle && (
              <p className="cc-note">Commandez le coffret séparément pour utiliser vos avantages du Cercle sur vos parfums.</p>
            )}
            <div className="summary">
              <div>
                <span>Sous-total</span>
                <b>{euro(cart.subtotal)}</b>
              </div>
              {saving > 0 && (
                <div>
                  <span>Avantage du Cercle</span>
                  <b>− {euro(saving)}</b>
                </div>
              )}
              <div>
                <span>Livraison{shipping ? " (à partir de)" : ""}</span>
                <span>{shipping === null ? "Calculée à l’étape suivante" : shipping === 0 ? "Offerte" : euro(shipping / 100)}</span>
              </div>
              <div className="total">
                <span>Total TTC estimé</span>
                <strong>{euro(estimated)}</strong>
              </div>
            </div>
            <div className="checkout-actions">
              <Button
                onClick={pay}
                disabled={paying || !shopifyConfigured}
                icon="arrow"
              >
                {paying
                  ? "Préparation du paiement…"
                  : shopifyConfigured
                    ? "Continuer vers le paiement"
                    : "Paiement bientôt disponible"}
              </Button>
              {error && (
                <p className="checkout-error" role="alert">
                  {error}
                </p>
              )}
              <p>
                {shopifyConfigured
                  ? inAppPayment
                    ? demoMode
                      ? "Démonstration : le paiement est simulé, aucun montant n’est débité."
                      : "Paiement sécurisé par Stripe. Code promo et carte cadeau à saisir à l’étape suivante."
                    : "Paiement sécurisé par Shopify. Code promo à saisir à l’étape suivante."
                  : "La boutique n’est pas encore connectée : aucune commande ne peut être passée."}
              </p>
            </div>
          </>
        )}
      </main>
    </>
  )
}

// Pays desservis par la boutique, tels que configurés dans Shopify
const shippingCountries: [string, string][] = [
  ["FR", "France"], ["DE", "Allemagne"], ["AT", "Autriche"], ["BE", "Belgique"], ["BG", "Bulgarie"],
  ["CY", "Chypre"], ["HR", "Croatie"], ["DK", "Danemark"], ["ES", "Espagne"], ["EE", "Estonie"],
  ["FI", "Finlande"], ["GR", "Grèce"], ["HU", "Hongrie"], ["IE", "Irlande"], ["IT", "Italie"],
  ["LV", "Lettonie"], ["LT", "Lituanie"], ["LU", "Luxembourg"], ["MT", "Malte"], ["NL", "Pays-Bas"],
  ["PL", "Pologne"], ["PT", "Portugal"], ["RO", "Roumanie"], ["SK", "Slovaquie"], ["SI", "Slovénie"],
  ["SE", "Suède"], ["CZ", "Tchéquie"],
]

function Payment({ go }: { go: (s: Screen) => void }) {
  const cart = useCart()
  const { customer } = useOrders()
  const { settings: shop } = useContent()
  const [address, setAddress] = useState<ShippingAddress>({
    email: customer?.email ?? "",
    firstName: customer?.firstName ?? "",
    lastName: customer?.lastName ?? "",
    address1: customer?.address1 ?? "",
    address2: customer?.address2 ?? "",
    zip: customer?.zip ?? "",
    city: customer?.city ?? "",
    countryCode: customer?.countryCode ?? "FR",
    phone: customer?.phone ?? "",
  })
  const [code, setCode] = useState("")
  const [giftCode, setGiftCode] = useState("")
  const deliveryOn = isOn(shop.feature_delivery)
  const pickupOn = isOn(shop.feature_pickup)
  const [chosenMode, setMode] = useState<FulfillmentMode>("delivery")
  // Un seul mode proposé par Vanora : il s'impose, sans choix à faire
  const mode: FulfillmentMode = !deliveryOn ? "pickup" : !pickupOn ? "delivery" : chosenMode
  const [quote, setQuote] = useState<Quote | null>(null)
  const [delivery, setDelivery] = useState<string | null>(null)
  const [relayZip, setRelayZip] = useState("")
  const [relayPoints, setRelayPoints] = useState<RelayPoint[] | null>(null)
  const [relayPoint, setRelayPoint] = useState<RelayPoint | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const entries = cart.lines.map(({ handle, variant, quantity }) => ({ handle, variant, quantity }))
  const change = (key: keyof ShippingAddress, value: string) => {
    setAddress((a) => ({ ...a, [key]: value }))
    // L'adresse change les modes et les tarifs : ils doivent être recalculés
    setQuote(null)
    setDelivery(null)
    setRelayPoints(null)
    setRelayPoint(null)
  }
  const field = (
    key: keyof ShippingAddress,
    label: string,
    type = "text",
    autoComplete?: string,
  ) => (
    <label>
      {label}
      <input
        type={type}
        autoComplete={autoComplete}
        value={address[key]}
        onChange={(e) => change(key, e.target.value)}
      />
    </label>
  )
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Une erreur est survenue.")
    } finally {
      setBusy(false)
    }
  }
  const showOptions = () =>
    run(async () => {
      const next = await getQuote(entries, address, code.trim(), mode, giftCode.trim())
      setQuote(next)
      setDelivery(next.options[0]?.handle ?? null)
      setRelayZip(address.zip)
    })
  const searchRelays = () =>
    run(async () => {
      setRelayPoint(null)
      setRelayPoints(await findRelayPoints(relayZip, address.countryCode))
    })
  const option = quote?.options.find((o) => o.handle === delivery)
  const total = quote && option ? quote.merchandise + option.cost : null
  const giftCents =
    total !== null && quote?.giftCardBalanceCents != null
      ? giftCardShare(Math.round(total * 100), quote.giftCardBalanceCents)
      : 0
  const due = total !== null ? (Math.round(total * 100) - giftCents) / 100 : null
  return (
    <>
      <Header
        title="Paiement sécurisé"
        onBack={() => go("cart")}
        onNavigate={go}
        cart={false}
      />
      <main className="page checkout-page">
        {!customer && (
          <button className="payment-signin" onClick={() => go("auth")}>
            Déjà client ? Se connecter pour retrouver vos informations
          </button>
        )}
        {deliveryOn && pickupOn && <section className="form-section">
          <h2>Comment recevoir votre commande ?</h2>
          <div className="choice-row">
            {(
              [
                ["delivery", "Livraison"],
                ["pickup", "Retrait en boutique"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                className={mode === value ? "choice selected" : "choice"}
                aria-pressed={mode === value}
                onClick={() => {
                  setMode(value)
                  setQuote(null)
                  setDelivery(null)
                  setRelayPoint(null)
                  setError(null)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </section>}
        <section className="form-section">
          <h2>Vos coordonnées</h2>
          {field("email", "Adresse e-mail", "email", "email")}
          <div className="two-cols">
            {field("firstName", "Prénom", "text", "given-name")}
            {field("lastName", "Nom", "text", "family-name")}
          </div>
          {field("phone", "Téléphone (facultatif)", "tel", "tel")}
        </section>
        {mode === "delivery" && (
        <section className="form-section">
          <h2>Adresse de livraison</h2>
          {field("address1", "Adresse", "text", "address-line1")}
          {field("address2", "Complément (facultatif)", "text", "address-line2")}
          <div className="two-cols">
            {field("zip", "Code postal", "text", "postal-code")}
            {field("city", "Ville", "text", "address-level2")}
          </div>
          <label>
            Pays
            <select
              value={address.countryCode}
              onChange={(e) => change("countryCode", e.target.value)}
            >
              {shippingCountries.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </section>
        )}
        <section className="form-section">
          {isOn(shop.feature_discount_codes) && (
            <label>
              Code promotionnel (facultatif)
              <input
                value={code}
                autoCapitalize="characters"
                onChange={(e) => {
                  setCode(e.target.value)
                  setQuote(null)
                }}
              />
            </label>
          )}
          {inAppPayment && (
            <label>
              Carte cadeau VANORA (facultatif)
              <input
                value={giftCode}
                autoCapitalize="characters"
                autoComplete="off"
                onChange={(e) => {
                  setGiftCode(e.target.value)
                  setQuote(null)
                }}
              />
            </label>
          )}
        </section>
        {!quote && (
          <Button disabled={busy} onClick={showOptions} icon="arrow">
            {busy ? "Calcul…" : mode === "pickup" ? "Voir le total" : "Voir les modes de livraison"}
          </Button>
        )}
        {quote && (
          <section className="checkout-panel">
            <h2>{mode === "pickup" ? "Retrait en boutique" : "Mode de livraison"}</h2>
            {quote.options.length === 0 && (
              <p>Aucune livraison n’est disponible pour cette adresse.</p>
            )}
            {mode === "delivery" && quote.options.map((o) => (
              <button
                key={o.handle}
                className={delivery === o.handle ? "delivery selected" : "delivery"}
                aria-pressed={delivery === o.handle}
                onClick={() => setDelivery(o.handle)}
              >
                <span>
                  <b>{o.title}</b>
                </span>
                <strong>{o.cost === 0 ? (o.pickup ? "Gratuit" : "Offerte") : euro(o.cost)}</strong>
              </button>
            ))}
            {option?.pickup && (
              <div className="pickup-info">
                <b>{shop.shop_name ?? "Boutique VANORA"}</b>
                {shop.address && <span>{shop.address}</span>}
                {shop.opening_hours && <small>{shop.opening_hours}</small>}
                <span>Nous vous prévenons dans l’app dès que votre commande est prête.</span>
              </div>
            )}
            {option?.relay && (
              <div className="relay-picker">
                <label>
                  Code postal du point relais
                  <input value={relayZip} onChange={(e) => setRelayZip(e.target.value)} />
                </label>
                <Button variant="outline" disabled={busy || !relayZip.trim()} onClick={searchRelays}>
                  Chercher les points relais
                </Button>
                {relayPoints?.length === 0 && <p>Aucun point relais trouvé près de ce code postal.</p>}
                {relayPoints?.map((point) => (
                  <button
                    key={point.id}
                    className={relayPoint?.id === point.id ? "delivery selected" : "delivery"}
                    aria-pressed={relayPoint?.id === point.id}
                    onClick={() => setRelayPoint(point)}
                  >
                    <span>
                      <b>{point.name}</b>
                      <small>
                        {point.address1}, {point.zip} {point.city}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {quote.discountRefused && (
              <p className="checkout-error">Ce code promotionnel n’est pas valable pour ce panier.</p>
            )}
            {quote.giftCardRefused && (
              <p className="checkout-error">Cette carte cadeau n’est pas valable ou son solde est épuisé.</p>
            )}
            <div className="summary">
              <div>
                <span>Articles</span>
                <b>{euro(quote.merchandiseBefore)}</b>
              </div>
              {quote.promoDiscount > 0 && (
                <div className="summary-promo">
                  <span>Promotion</span>
                  <b>− {euro(quote.promoDiscount)}</b>
                </div>
              )}
              {quote.discount > 0 && (
                <div>
                  <span>Réduction {quote.discountCode}</span>
                  <b>− {euro(quote.discount)}</b>
                </div>
              )}
              <div>
                <span>{option?.pickup ? "Retrait" : "Livraison"}</span>
                <span>{option ? (option.cost === 0 ? (option.pickup ? "Gratuit" : "Offerte") : euro(option.cost)) : "—"}</span>
              </div>
              {giftCents > 0 && (
                <div>
                  <span>Carte cadeau</span>
                  <b>− {euro(giftCents / 100)}</b>
                </div>
              )}
              <div className="total">
                <span>{giftCents > 0 ? "Reste à payer" : "Total TTC"}</span>
                <strong>{due !== null ? euro(due) : "—"}</strong>
              </div>
            </div>
            <Button
              disabled={busy || !delivery || (option?.relay && !relayPoint)}
              icon="arrow"
              onClick={() =>
                run(async () => {
                  const checkoutId = await payInApp(
                    entries,
                    address,
                    code.trim(),
                    delivery!,
                    option?.relay ? relayPoint : null,
                    mode,
                    quote.giftCardBalanceCents != null ? giftCode.trim() : "",
                  )
                  if (checkoutId) {
                    rememberCheckout(checkoutId, address.email)
                    cart.clear()
                    go("paid")
                  }
                })
              }
            >
              {busy
                ? "Préparation…"
                : due === 0
                  ? "Régler avec ma carte cadeau"
                  : due !== null
                    ? `Payer ${euro(due)}`
                    : "Payer"}
            </Button>
            <p className="legal">
              En payant, vous acceptez les{" "}
              <a href="https://vanora-parfums.com/policies/terms-of-sale" target="_blank" rel="noreferrer">
                conditions générales de vente
              </a>
              .
            </p>
          </section>
        )}
        {error && (
          <p className="checkout-error" role="alert">
            {error}
          </p>
        )}
      </main>
    </>
  )
}

// order : numéro de la commande réglée sur Shopify ; rien après un paiement dans l'app
function Paid({ go, order }: { go: (s: Screen) => void; order: string | null }) {
  return (
    <>
      <Header title="Commande" onNavigate={go} cart={false} />
      <main className="page success-page">
        <div className="success-icon">
          <Icon name="check" size={30} />
        </div>
        <h1>Merci.</h1>
        <p>
          {demoMode
            ? "Commande simulée : aucun montant n’a été débité. Son suivi apparaît dans vos commandes."
            : order
              ? `Votre commande ${order} est enregistrée. Son suivi arrive dans vos notifications.`
              : "Votre commande est enregistrée. Son suivi arrive dans vos notifications, et Stripe vous envoie le reçu par e-mail."}
        </p>
        {order && <PurchaseRecap order={order} onCard={() => go("loyalty")} />}
        <Button variant="outline" onClick={() => go("orders")}>
          Suivre ma commande
        </Button>
        <Button onClick={() => go("home")} icon="arrow">
          Retour à l’accueil
        </Button>
      </main>
    </>
  )
}

const orderDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  })

// Retrouver une commande sans compte, avec son numéro et l'e-mail utilisé
function OrderLookup({ openOrder }: { openOrder: (id: string) => void }) {
  const [orderName, setOrderName] = useState("")
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <form
      className="form-section order-lookup"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError(null)
        try {
          const order = await findOrder(orderName, email)
          openOrder(order.id)
        } catch (err) {
          setError(err instanceof Error ? err.message : "Le suivi est momentanément indisponible.")
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2>Suivre une commande</h2>
      <label>
        Numéro de commande
        <input
          required
          value={orderName}
          onChange={(e) => setOrderName(e.target.value)}
        />
      </label>
      <label>
        E-mail de la commande
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      {error && (
        <p className="checkout-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy} icon="arrow">
        {busy ? "Recherche…" : "Suivre ma commande"}
      </Button>
    </form>
  )
}

function OrderTrack({ order }: { order: CustomerOrder }) {
  const progress = orderProgress(order)
  if (progress.cancelled) return null
  const steps = order.pickup ? pickupSteps : orderSteps
  return (
    <>
      <div className="order-track" aria-hidden="true">
        {steps.map((label, i) => (
          <i
            key={label}
            className={
              i < progress.step ? "done" : i === progress.step ? "active" : ""
            }
          />
        ))}
      </div>
      <div className="track-labels">
        {steps.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </>
  )
}

function Orders({
  go,
  openOrder,
}: {
  go: (s: Screen) => void
  openOrder: (id: string) => void
}) {
  const { orders, status, error } = useOrders()
  return (
    <>
      <Header
        title="Mes commandes"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page orders-page">
        {status === "loading" && orders.length === 0 && (
          <p className="orders-message">Chargement de vos commandes…</p>
        )}
        {error && (
          <p className="checkout-error" role="alert">
            {error}
          </p>
        )}
        {orders.map((order) => {
              const progress = orderProgress(order)
              const first = order.lineItems.nodes[0]
              const others = order.lineItems.nodes.length - 1
              return (
                <button
                  className="order-row"
                  key={order.id}
                  onClick={() => openOrder(order.id)}
                >
                  {first?.image && <img src={first.image.url} alt="" />}
                  <span>
                    <small>COMMANDE {order.name}</small>
                    <b>
                      {first?.name}
                      {others > 0 && ` + ${others}`}
                    </b>
                    <em>{progress.label}</em>
                    <span>
                      {orderDate(order.processedAt)} ·{" "}
                      {euro(Number(order.totalPrice.amount))}
                    </span>
                  </span>
                  <Icon name="chevron" size={16} />
                </button>
              )
        })}
        <OrderLookup openOrder={openOrder} />
        {status === "signedOut" && (
          <Button variant="outline" onClick={() => go("auth")}>
            Se connecter à mon compte
          </Button>
        )}
      </main>
    </>
  )
}

function Order({ go, orderId }: { go: (s: Screen) => void; orderId: string | null }) {
  const { orders } = useOrders()
  const { settings: shop } = useContent()
  const order = orders.find((o) => o.id === orderId) ?? null
  const progress = order && orderProgress(order)
  return (
    <>
      <Header
        title={order ? `Commande ${order.name}` : "Commande"}
        onBack={() => go("orders")}
        onNavigate={go}
        cart={false}
      />
      <main className="page order-page">
        <>
          {!order || !progress ? (
            <div className="orders-message">
              <p>Cette commande est introuvable.</p>
            </div>
          ) : (
            <>
              <article className="status-card">
                <div>
                  <span>Statut</span>
                  <b>{progress.label}</b>
                </div>
                {progress.detail && <p className="order-detail">{progress.detail}</p>}
                <OrderTrack order={order} />
              </article>
              {order.fulfillments.nodes
                // Commande Vanora : la carte du colis n'apparaît qu'avec un numéro de suivi
                .filter((shipment) => !order.manualEvents || shipment.trackingInformation.length > 0)
                .map((shipment, i) => {
                const expected = shipment.estimatedDeliveryAt
                return (
                  <article className="shipment-card" key={shipment.id}>
                    <h2>
                      {order.fulfillments.nodes.length > 1 ? `Colis ${i + 1}` : "Votre colis"}
                    </h2>
                    {expected && (
                      <p>Livraison estimée le {orderDate(expected)}</p>
                    )}
                    {shipment.trackingInformation.length === 0 && (
                      <p>Le numéro de suivi sera affiché dès qu’il sera disponible.</p>
                    )}
                    {shipment.trackingInformation.map((t) => (
                      <div key={t.number ?? t.url ?? t.company}>
                        <p>
                          {t.company ?? "Transporteur"}
                          {t.number && ` · ${t.number}`}
                        </p>
                        {t.url && (
                          <a href={t.url} target="_blank" rel="noreferrer">
                            Suivre mon colis <Icon name="arrow" size={15} />
                          </a>
                        )}
                      </div>
                    ))}
                  </article>
                )
              })}
              <div className="order-summary">
                <h2>Récapitulatif</h2>
                {order.lineItems.nodes.map((line, i) => (
                  <div key={`${line.name}/${i}`}>
                    <span>
                      {line.quantity} × {line.name}
                      {line.variantTitle && ` · ${line.variantTitle}`}
                    </span>
                  </div>
                ))}
                <div>
                  <span>Passée le</span>
                  <span>{orderDate(order.processedAt)}</span>
                </div>
                {order.pickup && (
                  <div>
                    <span>Retrait</span>
                    <span>{shop.address ?? "En boutique"}</span>
                  </div>
                )}
                {order.shippingAddress?.city && (
                  <div>
                    <span>Livraison à</span>
                    <span>
                      {[order.shippingAddress.zip, order.shippingAddress.city]
                        .filter(Boolean)
                        .join(" ")}
                    </span>
                  </div>
                )}
                <div>
                  <span>Total TTC</span>
                  <b>{euro(Number(order.totalPrice.amount))}</b>
                </div>
                {Boolean(order.giftCardCents) && (
                  <div>
                    <span>Dont carte cadeau</span>
                    <span>{euro((order.giftCardCents ?? 0) / 100)}</span>
                  </div>
                )}
              </div>
              {order.manualEvents && <RefundRequest order={order} />}
              {order.statusPageUrl && <a
                className="order-status-link"
                href={order.statusPageUrl}
                target="_blank"
                rel="noreferrer"
              >
                Voir le détail sur Shopify
              </a>}
            </>
          )}
        </>
      </main>
    </>
  )
}

function Experiences({
  go,
  openExperience,
}: {
  go: (s: Screen) => void
  openExperience: (id: string) => void
}) {
  const { experiences, loaded } = useContent()
  const [hero, ...others] = experiences
  return (
    <>
      {hero ? <FloatBack onBack={() => go("home")} /> : <Header title="Expériences" onBack={() => go("home")} onNavigate={go} />}
      <main className={hero ? "page experiences-page" : "page"}>
        {!hero && loaded && (
          <p className="orders-message">Aucune expérience n’est proposée pour le moment.</p>
        )}
        {hero && (
          <article className="experience-hero">
            {hero.video ? (
              <video src={hero.video} poster={hero.image ?? undefined} autoPlay muted loop playsInline />
            ) : (
              hero.image && <img src={hero.image} alt="" />
            )}
            <div className="experience-overlay">
              <small className="experience-eyebrow">Expériences olfactives</small>
              {hero.vip_only ? (
                <span className="vip-only-tag">Réservé au Cercle</span>
              ) : (
                hero.kicker && <span className="kicker">{hero.kicker}</span>
              )}
              <h2>{hero.title}</h2>
              <ExperienceFacts experience={hero} />
              <Button variant="light" onClick={() => openExperience(hero.id)} icon="arrow">
                Réserver
              </Button>
            </div>
          </article>
        )}
        {hero?.description && <p className="experience-description">{hero.description}</p>}
        {others.length > 0 && (
          <>
            <SectionTitle title="À votre rythme" />
            <div className="experience-list">
              {others.map((e, i) => (
                <article key={e.id} onClick={() => openExperience(e.id)}>
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    {e.vip_only && <span className="vip-only-tag">Réservé au Cercle</span>}
                    <h3>{e.title}</h3>
                    {e.description && <p>{e.description}</p>}
                  </div>
                  <Icon name="arrow" />
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  )
}

function ExperienceFacts({ experience }: { experience: Experience }) {
  return (
    <div className="facts">
      {experience.duration_min != null && (
        <span>
          <Icon name="clock" /> {experience.duration_min} min
        </span>
      )}
      {experience.location && (
        <span>
          <Icon name="map" /> {experience.location}
        </span>
      )}
      {experience.price != null && <span>{euro(Number(experience.price))}</span>}
    </div>
  )
}

const slotDay = (iso: string) => new Date(iso).toDateString()
const slotTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
const slotLongDate = (iso: string) => {
  const text = new Date(iso).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

type ConfirmedBooking = {
  code: string
  startsAt: string
  experience: Experience
}

function Booking({
  go,
  experienceId,
  onBooked,
}: {
  go: (s: Screen) => void
  experienceId: string | null
  onBooked: (booking: ConfirmedBooking) => void
}) {
  const { experiences, slots: allSlots } = useContent()
  const experience = experiences.find((e) => e.id === experienceId)
  const slots = allSlots.filter((s) => s.experience_id === experienceId && s.remaining > 0)
  const days = [...new Set(slots.map((s) => slotDay(s.starts_at)))]
  const [day, setDay] = useState<string | null>(null)
  const [slotId, setSlotId] = useState<string | null>(null)
  const [participants, setParticipants] = useState(1)
  const { customer } = useOrders()
  const [name, setName] = useState(
    customer ? [customer.firstName, customer.lastName].filter(Boolean).join(" ") : "",
  )
  const [email, setEmail] = useState(customer?.email ?? "")
  const [phone, setPhone] = useState(customer?.phone ?? "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const activeDay = day && days.includes(day) ? day : days[0]
  const daySlots = slots.filter((s) => slotDay(s.starts_at) === activeDay)
  const slot = slots.find((s) => s.id === slotId)
  const maximum = Math.min(experience?.max_participants ?? 1, slot?.remaining ?? Infinity)
  const count = Math.min(participants, maximum)
  const header = (
    <Header
      title="Réserver"
      onBack={() => go("experiences")}
      onNavigate={go}
      cart={false}
    />
  )
  if (!experience) {
    return (
      <>
        {header}
        <main className="page">
          <p className="orders-message">Cette expérience n’est plus disponible.</p>
        </main>
      </>
    )
  }
  const submit = async () => {
    if (!slot) return
    setBusy(true)
    setError(null)
    try {
      const booked = await bookSlot({ slotId: slot.id, name, email, phone, participants: count })
      rememberBooking(booked.code, email)
      onBooked({ ...booked, experience })
    } catch (e) {
      setError(e instanceof Error ? e.message : "La réservation a échoué.")
      setSlotId(null)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {header}
      <main className="page booking-page">
        {experience.kicker && <span className="kicker">{experience.kicker}</span>}
        <h1>{experience.title}</h1>
        <ExperienceFacts experience={experience} />
        {days.length === 0 ? (
          <p className="orders-message">Aucun créneau n’est ouvert pour le moment.</p>
        ) : (
          <>
            <h3 className="slot-title">Choisissez une date</h3>
            <div className="days">
              {days.map((d) => {
                const date = new Date(d)
                return (
                  <button
                    key={d}
                    className={activeDay === d ? "active" : ""}
                    onClick={() => {
                      setDay(d)
                      setSlotId(null)
                    }}
                  >
                    <span>{date.toLocaleDateString("fr-FR", { weekday: "short" })}</span>
                    <b>{date.getDate()}</b>
                    <span>{date.toLocaleDateString("fr-FR", { month: "short" })}</span>
                  </button>
                )
              })}
            </div>
            <h3 className="slot-title">Créneaux disponibles</h3>
            <div className="slots">
              {daySlots.map((s) => (
                <button
                  className={slotId === s.id ? "selected" : ""}
                  onClick={() => setSlotId(s.id)}
                  key={s.id}
                >
                  {slotTime(s.starts_at)}
                </button>
              ))}
            </div>
            <div className="participants">
              <div>
                <span>Participants</span>
                <small>
                  {maximum} personne{maximum > 1 ? "s" : ""} maximum
                </small>
              </div>
              <div className="quantity">
                <button
                  aria-label="Retirer un participant"
                  disabled={count <= 1}
                  onClick={() => setParticipants(count - 1)}
                >
                  <Icon name="minus" />
                </button>
                <span>{count}</span>
                <button
                  aria-label="Ajouter un participant"
                  disabled={count >= maximum}
                  onClick={() => setParticipants(count + 1)}
                >
                  <Icon name="plus" />
                </button>
              </div>
            </div>
            <section className="form-section">
              <h2>Vos coordonnées</h2>
              <label>
                Prénom et nom
                <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label>
                E-mail
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label>
                Téléphone (facultatif)
                <input
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
            </section>
            {slot && (
              <article className="booking-summary">
                <span>Votre rendez-vous</span>
                <h3>
                  {slotLongDate(slot.starts_at)} à {slotTime(slot.starts_at)}
                </h3>
                <p>
                  {[
                    `${count} personne${count > 1 ? "s" : ""}`,
                    experience.duration_min != null && `${experience.duration_min} min`,
                    experience.price != null && euro(Number(experience.price)),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {experience.payment_note && <p>{experience.payment_note}</p>}
              </article>
            )}
            {error && (
              <p className="checkout-error" role="alert">
                {error}
              </p>
            )}
            <Button
              disabled={!slot || busy || !name.trim() || !email.trim()}
              onClick={submit}
              icon="arrow"
            >
              {busy ? "Réservation…" : "Confirmer la réservation"}
            </Button>
          </>
        )}
      </main>
    </>
  )
}

// Fichier calendrier standard, lisible par Apple, Google et Outlook
function downloadCalendar(booking: ConfirmedBooking) {
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")
  const escape = (text: string) => text.replace(/([\\,;])/g, "\\$1").replace(/\n/g, "\\n")
  const start = new Date(booking.startsAt)
  const end = new Date(start.getTime() + (booking.experience.duration_min ?? 60) * 60000)
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//VANORA//Reservations//FR",
    "BEGIN:VEVENT",
    `UID:${booking.code}@vanora-parfums.com`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${escape(`VANORA · ${booking.experience.title}`)}`,
    booking.experience.location && `LOCATION:${escape(booking.experience.location)}`,
    `DESCRIPTION:${escape(`Réservation ${booking.code}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean)
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }))
  const link = document.createElement("a")
  link.href = url
  link.download = `vanora-${booking.code}.ics`
  link.click()
  URL.revokeObjectURL(url)
}

function BookingConfirmed({
  go,
  booking,
}: {
  go: (s: Screen) => void
  booking: ConfirmedBooking | null
}) {
  const { settings } = useContent()
  if (!booking) {
    return (
      <>
        <Header title="Réservation" onNavigate={go} cart={false} />
        <main className="page">
          <Button onClick={() => go("home")}>Retour à l’accueil</Button>
        </main>
      </>
    )
  }
  return (
    <>
      <Header title="Réservation" onNavigate={go} cart={false} />
      <main className="page success-page">
        <div className="success-icon">
          <Icon name="check" size={30} />
        </div>
        <h1>{booking.experience.requires_validation ? "VANORA vous confirme très vite" : "À bientôt chez VANORA"}</h1>
        <p>Notez bien votre numéro. Avec un compte, votre réservation et ses changements arrivent aussi dans vos notifications.</p>
        <article className="stone-ticket">
          <span>
            {slotLongDate(booking.startsAt)} · {slotTime(booking.startsAt)}
          </span>
          <h2>{booking.experience.title}</h2>
          <div>
            {booking.experience.duration_min != null && (
              <span>
                <Icon name="clock" /> {booking.experience.duration_min} min
              </span>
            )}
            {booking.experience.location && (
              <span>
                <Icon name="map" /> {booking.experience.location}
              </span>
            )}
          </div>
          <strong>RÉSERVATION {booking.code}</strong>
        </article>
        {booking.experience.payment_note && <p>{booking.experience.payment_note}</p>}
        <Button variant="outline" icon="calendar" onClick={() => downloadCalendar(booking)}>
          Ajouter au calendrier
        </Button>
        {(settings.phone || settings.email) && (
          <p className="booking-change">
            Une question sur votre rendez-vous ? Contactez-nous :{" "}
            {settings.email && <a href={`mailto:${settings.email}`}>{settings.email}</a>}
            {settings.email && settings.phone && " · "}
            {settings.phone && <a href={`tel:${settings.phone}`}>{settings.phone}</a>}
          </p>
        )}
        <Button onClick={() => go("home")}>Terminer</Button>
      </main>
    </>
  )
}

// Parfums mis en avant par un article : produits choisis, collection, ou famille de notes
function articleProducts(article: JournalArticle) {
  if (article.products)
    return article.products
      .map((h) => productByHandle.get(h))
      .filter((p): p is CatalogueProduct => Boolean(p))
  if (article.collection) return productsIn(article.collection)
  return catalogue.products.filter(
    (p) =>
      [...p.notes.top, ...p.notes.heart, ...p.notes.base].filter(
        (n) => noteFamily(n).key === article.family,
      ).length >= 2,
  )
}

// Matières les plus présentes dans les parfums de l'article
function articleMaterials(article: JournalArticle, list: CatalogueProduct[]) {
  const counts = new Map<string, { label: string, count: number }>()
  for (const p of list)
    for (const n of [...p.notes.top, ...p.notes.heart, ...p.notes.base]) {
      const label = n.trim()
      if (label.length < 2) continue
      if (article.family && noteFamily(label).key !== article.family) continue
      const key = label.toLowerCase()
      const entry = counts.get(key) ?? { label, count: 0 }
      entry.count++
      counts.set(key, entry)
    }
  return [...counts.values()]
    .sort((x, y) => y.count - x.count)
    .slice(0, 8)
    .map((e) => e.label.charAt(0).toUpperCase() + e.label.slice(1))
}

// Ouverture du Journal : la photo entière, le titre dessous, rien par-dessus l'image
function JournalLead({ article, onOpen }: { article: JournalArticle; onOpen: (id: string) => void }) {
  return (
    <article className="journal-lead" onClick={() => onOpen(article.id)}>
      <img src={article.image} alt="" loading="lazy" />
      <h2>{article.title}</h2>
      <p>{article.excerpt}</p>
      <JournalMeta article={article} />
    </article>
  )
}

function JournalMeta({ article }: { article: JournalArticle }) {
  return (
    <span className="journal-meta">
      <b>{article.kicker}</b> {article.minutes} min
    </span>
  )
}

function JournalRow({ article, onOpen }: { article: JournalArticle; onOpen: (id: string) => void }) {
  return (
    <article className="journal-row" onClick={() => onOpen(article.id)}>
      <div>
        <h3>{article.title}</h3>
        <JournalMeta article={article} />
      </div>
      <img src={article.image} alt="" loading="lazy" />
    </article>
  )
}

function Journal({
  go,
  openArticle,
}: {
  go: (s: Screen) => void
  openArticle: (id: string) => void
}) {
  const [category, setCategory] = useState<JournalCategory | "all">("all")
  const [kind, setKind] = useState<"articles" | "videos">("articles")
  const { settings } = useContent()
  if (journal.length === 0 || !journalOn(settings)) {
    return (
      <>
        <div className="journal-head">
          <Header onNavigate={go} />
          <h1>Journal</h1>
        </div>
        <main className="journal-page">
          <SoonCard icon="journal" title="Matières, savoir-faire et coulisses" onOpen={() => undefined} />
        </main>
      </>
    )
  }
  // Deux rayons : les articles à lire et les capsules à regarder (un article qui porte une vidéo)
  const videos = journal.filter((a) => a.video)
  const articles = journal.filter((a) => !a.video)
  const showing = kind === "videos" && videos.length > 0 ? "videos" : articles.length > 0 ? "articles" : "videos"
  // Une rubrique vide n'est pas proposée
  const tabs = journalCategories.filter((c) => c.key === "all" || articles.some((a) => a.category === c.key))
  const list = articles.filter((a) => category === "all" || a.category === category)
  return (
    <>
      <div className="journal-head">
        <Header onNavigate={go} />
        <h1>Journal</h1>
      </div>
      <main className="journal-page">
        {videos.length > 0 && articles.length > 0 && (
          <div className="journal-kinds" role="tablist" aria-label="Rayons du Journal">
            <button role="tab" aria-selected={showing === "articles"} onClick={() => setKind("articles")}>
              <Icon name="journal" size={17} /> Blog
            </button>
            <button role="tab" aria-selected={showing === "videos"} onClick={() => setKind("videos")}>
              <Icon name="video" size={17} /> Médias
            </button>
          </div>
        )}
        {showing === "videos" ? (
          <div className="journal-videos">
            {videos.map((a) => (
              <article className="journal-video" key={a.id} onClick={() => openArticle(a.id)}>
                <img src={a.image} alt="" loading="lazy" />
                <span className="journal-video-play" aria-hidden="true" />
                <div>
                  <JournalMeta article={a} />
                  <h2>{a.title}</h2>
                  <p>{a.excerpt}</p>
                </div>
              </article>
            ))}
            <p className="journal-videos-more">D’autres capsules arrivent bientôt.</p>
          </div>
        ) : (
          <>
            {tabs.length > 2 && (
              <div className="journal-tabs" role="tablist">
                {tabs.map((c) => (
                  <button key={c.key} role="tab" aria-selected={c.key === category} onClick={() => setCategory(c.key)}>
                    {c.label}
                  </button>
                ))}
              </div>
            )}
            {/* Une grande ouverture, puis les articles à lire ; une nouvelle ouverture tous les cinq articles */}
            <div className="journal-flow" key={category}>
              {list.map((a, i) =>
                i % 5 === 0 ? (
                  <JournalLead key={a.id} article={a} onOpen={openArticle} />
                ) : (
                  <JournalRow key={a.id} article={a} onOpen={openArticle} />
                ),
              )}
            </div>
          </>
        )}
      </main>
    </>
  )
}

function Article({
  go,
  article,
  openArticle,
  openProduct,
  openCollection,
}: {
  go: (s: Screen) => void
  article: JournalArticle
  openArticle: (id: string) => void
  openProduct: OpenProduct
  openCollection: (handle: string) => void
}) {
  const back = useContext(NavContext)
  const list = articleProducts(article)
  const materials = articleMaterials(article, list)
  const picks = list.filter((p) => p.available).slice(0, 10)
  const more = journal
    .filter((a) => a.id !== article.id)
    .sort(
      (x, y) =>
        Number(y.category === article.category) -
        Number(x.category === article.category),
    )
    .slice(0, 3)
  return (
    <main className="article-page">
      <div className="article-bar">
        <IconButton icon="back" label="Retour" onClick={() => back(() => go("journal"))} />
      </div>
      <header className="article-head">
        <JournalMeta article={article} />
        <h1>{article.title}</h1>
      </header>
      {article.video ? (
        <video className="article-cover" src={article.video} poster={article.image} controls playsInline preload="metadata" />
      ) : (
        <img className="article-cover" src={article.image} alt="" />
      )}
      <div className="article-body">
        <p className="article-lead">{article.excerpt}</p>
        {article.body.map((block, i) =>
          block.quote ? (
            <blockquote key={i}>{block.quote}</blockquote>
          ) : (
            <div className="article-block" key={i}>
              {block.title && <h2>{block.title}</h2>}
              {block.text && <p>{block.text}</p>}
              {block.image && <img className="article-photo" src={block.image} alt="" loading="lazy" />}
            </div>
          ),
        )}
        {materials.length > 0 && (
          <section className="article-materials">
            <h2>Ce que l’on retrouve dans nos flacons</h2>
            <ul>
              {materials.map((m) => (
                <NoteChip key={m} note={m} />
              ))}
            </ul>
          </section>
        )}
      </div>
      {picks.length > 0 && (
        <section className="section article-picks">
          <SectionTitle
            title={
              article.category === "maisons"
                ? "Les créations de la maison"
                : "Les parfums de cet univers"
            }
            action={article.collection ? "Tout voir" : undefined}
            onAction={
              article.collection
                ? () => openCollection(article.collection!)
                : undefined
            }
          />
          <div className="horizontal-list">
            {picks.map((p) => (
              <ProductCard
                key={p.handle}
                product={toCard(p)}
                onClick={() => openProduct(p.handle)}
              />
            ))}
          </div>
        </section>
      )}
      <section className="section">
        <SectionTitle title="À lire aussi" />
        <div className="journal-flow">
          {more.map((a) => (
            <JournalRow key={a.id} article={a} onOpen={openArticle} />
          ))}
        </div>
      </section>
    </main>
  )
}

// Événement complet : le membre s'inscrit, la première place libérée lui est signalée
function EventWaitlist({ eventId }: { eventId: string }) {
  const [on, setOn] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    void onEventWaitlist(eventId).then(setOn, () => setOn(false))
  }, [eventId])
  if (on === null) return null
  return (
    <>
      <Button
        variant="outline"
        icon="bell"
        onClick={async () => {
          setError(null)
          try {
            setOn(await joinEventWaitlist(eventId, !on))
          } catch (e) {
            setError(e instanceof Error ? e.message : "L’inscription n’a pas abouti.")
          }
        }}
      >
        {on ? "Quitter la liste d’attente" : "Rejoindre la liste d’attente"}
      </Button>
      {on && <p className="event-closed">Nous vous préviendrons dès qu’une place se libère.</p>}
      {error && <p className="checkout-error">{error}</p>}
    </>
  )
}

function LaunchCard({ launch, go, openProduct }: { launch: LaunchRow; go: (s: Screen) => void; openProduct: OpenProduct }) {
  const { customer, launchAlerts } = useOrders()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const done = launchAlerts.includes(launch.id)
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      await refreshOrders()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.")
    } finally {
      setBusy(false)
    }
  }
  // « Disponible » seulement si la fiche existe, n'est pas masquée et peut s'acheter
  const linked = launch.product_handle ? productByHandle.get(launch.product_handle.trim()) : undefined
  const arrived = linked && linked.available && !hiddenHandles.has(linked.handle) ? linked : undefined
  const notes = (launch.notes ?? "")
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean)
  return (
    <article className="launch-card">
      {/* Bannière réglée dans l'admin : film ou photo, surtitre, maison, nom, arrivée prévue */}
      <div className={launch.image || launch.video ? "launch-banner" : "launch-banner is-stone"}>
        {launch.video ? (
          <video src={launch.video} poster={launch.image ?? undefined} autoPlay muted loop playsInline />
        ) : (
          launch.image && <img src={launch.image} alt="" />
        )}
        <span className="launch-chip">{arrived ? "Disponible" : launch.kicker?.trim() || "Bientôt"}</span>
        <div className="launch-banner-copy">
          {launch.brand && <small>{launch.brand}</small>}
          <h2>{launch.title}</h2>
          {launch.expected_label && !arrived && <p>Arrivée prévue · {launch.expected_label}</p>}
        </div>
      </div>
      {launch.description && <p className="launch-text">{launch.description}</p>}
      {notes.length > 0 && (
        <div className="launch-notes">
          {notes.map((n, i) => (
            <i key={`${i}-${n}`}>{n}</i>
          ))}
        </div>
      )}
      {error && (
        <p className="checkout-error" role="alert">
          {error}
        </p>
      )}
      {arrived ? (
        <Button icon="arrow" onClick={() => openProduct(arrived.handle)}>
          Voir le parfum
        </Button>
      ) : !customer ? (
        <Button variant="outline" icon="bell" onClick={() => go("auth")}>
          Se connecter pour être prévenu
        </Button>
      ) : done ? (
        <div className="inline-success">
          <Icon name="check" />
          <span>C’est noté : vous recevrez une notification à son arrivée.</span>
          <button
            className="inline-link"
            disabled={busy}
            onClick={() => void run(() => removeLaunchAlert(launch.id))}
          >
            Ne plus me prévenir
          </button>
        </div>
      ) : (
        <Button
          disabled={busy}
          icon="bell"
          onClick={() => void run(() => addLaunchAlert(launch.id, customer.email))}
        >
          Me prévenir
        </Button>
      )}
    </article>
  )
}

function Launch({ go, openProduct }: { go: (s: Screen) => void; openProduct: OpenProduct }) {
  const { launches: published, loaded } = useContent()
  const { previews } = useCercle()
  // Avant-premières du Cercle d'abord, puis les sorties annoncées à tous
  const launches = [...previews.map((p) => ({ ...p, kicker: p.kicker?.trim() || "Avant-première" })), ...published]
  return (
    <>
      {launches.length === 0 ? (
        <Header title="Prochaines sorties" onBack={() => go("home")} onNavigate={go} cart={false} />
      ) : (
        <FloatBack onBack={() => go("home")} />
      )}
      <main className={launches.length === 0 ? "page" : "page launch-page"}>
        {launches.length === 0 && loaded && (
          <p className="orders-message">Aucune sortie annoncée pour le moment.</p>
        )}
        {launches.map((launch) => (
          <LaunchCard go={go} openProduct={openProduct} key={launch.id} launch={launch} />
        ))}
      </main>
    </>
  )
}

// Éléments en orbite autour du monogramme : matières (anneau extérieur), maisons (intérieur)
const orbitOuter = ["floral", "hesperide", "gourmand", "boise", "fruite", "ambre"]
const orbitInner = ["oman-luxury", "giardini-di-toscana", "xerjoff", "plume-impression"]

function Onboarding({ go }: { go: (s: Screen) => void }) {
  const { settings } = useContent()
  const ring = (ids: string[], kind: "matiere" | "maison") =>
    ids.map((id, i) => {
      const maison = catalogue.maisons.find((m) => m.handle === id)
      const src = kind === "matiere" ? `/vanora/journal/${id}.jpg` : maison?.logo
      return (
        <span
          key={id}
          className={`orbit-item orbit-item--${kind}`}
          style={{ "--a": `${(360 / ids.length) * i + (kind === "maison" ? 20 : 0)}deg`, "--d": i } as CSSProperties}
        >
          <span>
            {src && (
              <img
                className={kind === "maison" ? "engraved-logo" : ""}
                src={src}
                alt=""
              />
            )}
          </span>
        </span>
      )
    })
  return (
    <main className="onboarding ob-step-0">
      <div className="ob-screen">
        <section className="ob-start">
          <video
            className="ob-start-film"
            src={settings.onboarding_video || "/vanora/films/plume-impression.mp4"}
            poster="/vanora/films/plume-impression.jpg"
            autoPlay
            muted
            loop
            playsInline
          />
          <div className="orbit" aria-hidden="true">
            <i className="orbit-ring orbit-ring--outer" />
            <i className="orbit-ring orbit-ring--inner" />
            <div className="orbit-track orbit-track--outer">{ring(orbitOuter, "matiere")}</div>
            <div className="orbit-track orbit-track--inner">{ring(orbitInner, "maison")}</div>
            <span className="orbit-core">
              <img className="engraved-logo" src="/vanora/logo-mark.png" alt="" />
            </span>
          </div>
          <div className="ob-start-copy">
            <img className="ob-start-wordmark" src="/vanora/logo-wordmark.png" alt="VANORA" />
            <h1>
              {settings.onboarding_title?.trim() || "La parfumerie de niche"}
              <span>{settings.onboarding_subtitle?.trim() || "à votre image"}</span>
            </h1>
            <button className="ob-start-cta" onClick={() => go("auth")}>
              Se connecter ou créer un compte
            </button>
            <button className="ob-start-skip" onClick={() => go("home")}>
              Continuer sans compte
            </button>
          </div>
        </section>
      </div>
    </main>
  )
}

function Account({
  go,
  openOrder,
}: {
  go: (s: Screen) => void
  openOrder: (id: string) => void
}) {
  const ordersState = useOrders()
  const feed = useFeed()
  const favoriteCount = useFavorites().length
  const { settings: shop, vipEvents } = useContent()
  const signedIn = ordersState.status === "ready"
  // L'accès administrateur n'apparaît que pour un compte de l'équipe réellement connecté
  const isAdmin = useIsAdmin()
  const team = useTeam()
  const toPrepare = team.inbox.filter((n) => !n.read_at).length
  const { cercle } = useCercle()
  const displayName =
    [ordersState.customer?.firstName, ordersState.customer?.lastName].filter(Boolean).join(" ") || null
  const activeOrder = ordersState.orders.find((o) => orderProgress(o).active)
  const orderCount = ordersState.orders.length
  const [soon, setSoon] = useState<string | null>(null)
  useEffect(() => {
    if (!soon) return
    const timer = setTimeout(() => setSoon(null), 2200)
    return () => clearTimeout(timer)
  }, [soon])
  const experiencesOn = isOn(shop.feature_experiences)
  const giftOn = giftAmounts(shop).length > 0
  const vipOn =
    Boolean(cercle) ||
    (isOn(shop.feature_vip) && Boolean(shop.vip_intro || shop.vip_threshold_euros || ordersState.vip?.vip))
  const SOON = "Bientôt disponible"
  const tiles: { icon: IconName; label: string; note: string; ready: boolean; screen: Screen }[] = [
    {
      icon: "box",
      label: "Commandes",
      screen: "orders",
      ready: true,
      note:
        ordersState.status !== "ready"
          ? "Suivre un colis"
          : activeOrder
            ? "1 en cours"
            : orderCount > 0
              ? `${orderCount} commande${orderCount > 1 ? "s" : ""}`
              : "Aucune commande",
    },
    {
      icon: "heart",
      label: "Favoris",
      screen: "favorites",
      ready: true,
      note: favoriteCount > 0 ? `${favoriteCount} parfum${favoriteCount > 1 ? "s" : ""}` : "Aucun pour l’instant",
    },
    {
      icon: "calendar",
      label: "Réservations",
      screen: ordersState.bookings.length > 0 ? "bookings" : "experiences",
      ready: experiencesOn || ordersState.bookings.length > 0,
      note:
        ordersState.bookings.length > 0
          ? `${ordersState.bookings.length} réservation${ordersState.bookings.length > 1 ? "s" : ""}`
          : experiencesOn
            ? "Réserver un moment"
            : SOON,
    },
    {
      icon: "gift",
      label: "Cartes cadeaux",
      screen: "gift",
      ready: giftOn || ordersState.giftCards.length > 0,
      note:
        ordersState.giftCards.length > 0
          ? `${ordersState.giftCards.length} carte${ordersState.giftCards.length > 1 ? "s" : ""}`
          : giftOn
            ? "Offrir"
            : SOON,
    },
  ]
  type AccountLine = { icon: IconName; label: string; note?: string; ready?: boolean; screen: Screen }
  const seats = ordersState.tickets.reduce((n, t) => n + t.quantity, 0)
  const universe: AccountLine[] = [
    ...(ordersState.tickets.length > 0 || upcomingOf(vipEvents).length > 0
      ? [
          {
            icon: "ticket" as const,
            label: "Mes invitations",
            note: seats > 0 ? `${seats} place${seats > 1 ? "s" : ""}` : undefined,
            screen: "tickets" as const,
          },
        ]
      : []),
    { icon: "spark", label: "Trouver mon parfum", screen: "ai", ready: isOn(shop.feature_advisor) },
    ...(vipOn
      ? [{ icon: "medal" as const, label: "Le Cercle VIP", note: ordersState.vip?.vip ? "Membre" : undefined, screen: "vip" as const }]
      : []),
  ]
  const settings: AccountLine[] = [
    ...(signedIn ? [{ icon: "user" as const, label: "Mon profil et mon adresse", screen: "profile" as const }] : []),
    {
      icon: "bell",
      label: "Notifications",
      note: feed.unread > 0 ? `${feed.unread} nouvelle${feed.unread > 1 ? "s" : ""}` : undefined,
      screen: "notifications",
    },
    { icon: "shield", label: "Mes données", screen: "preferences" },
    { icon: "help", label: "Aide et contact", screen: "contact" },
    ...(isAdmin ? [{ icon: "settings" as const, label: "Administration", screen: "admin" as const }] : []),
  ]
  const lines = (list: AccountLine[]) => (
    <div className="account-lines">
      {list.map(({ ready = true, ...x }) => (
        <button key={x.label} onClick={() => (ready ? go(x.screen) : setSoon(x.label))}>
          <Icon name={x.icon} size={19} />
          <b>{x.label}</b>
          {(x.note || !ready) && <small>{ready ? x.note : SOON}</small>}
          {ready && <Icon name="chevron" size={15} />}
        </button>
      ))}
    </div>
  )
  return (
    <>
      <Header onNavigate={go} />
      <main className="account-page">
        <h1 className="account-title">{displayName ?? "Mon compte"}</h1>

        {(shop.loyalty_enabled || cercle) && (
          <div className="account-card">
            <LoyaltyCard
              name={displayName}
              vip={signedIn && cercle?.tier === "vip"}
              points={signedIn && cercle ? pts(cercle.voucher_cents) : signedIn && ordersState.loyalty ? ordersState.loyalty.points : undefined}
              onOpen={() => go("loyalty")}
            />
          </div>
        )}

        {signedIn && cercle && <CercleTiers c={cercle} onOpen={() => go("loyalty")} />}

        {(ordersState.status === "signedOut" || (backendMode === "local" && !signedIn)) && (
          <div className="account-auth">
            <button
              className="account-auth-main"
              onClick={() => {
                authStartMode = "login"
                go("auth")
              }}
            >
              <span>Se connecter</span>
            </button>
            <button
              onClick={() => {
                authStartMode = "signup"
                go("auth")
              }}
            >
              Créer un compte
            </button>
          </div>
        )}

        {activeOrder && (
          <article className="account-order" onClick={() => openOrder(activeOrder.id)}>
            {activeOrder.lineItems.nodes[0]?.image && (
              <img src={activeOrder.lineItems.nodes[0].image.url} alt="" />
            )}
            <div>
              <small>Commande {activeOrder.name}</small>
              <b>{activeOrder.lineItems.nodes[0]?.name}</b>
              <span>{orderProgress(activeOrder).label}</span>
              <ol className="order-steps">
                {["Préparée", "Expédiée", "Livrée"].map((x, i) => (
                  <li key={x} className={i < orderProgress(activeOrder).step ? "is-done" : ""}>
                    {x}
                  </li>
                ))}
              </ol>
            </div>
          </article>
        )}

        <div className="account-tiles">
          {tiles.map((t) => (
            <button key={t.label} onClick={() => (t.ready ? go(t.screen) : setSoon(t.label))}>
              <span className="home-tile-ico">
                <Icon name={t.icon} size={18} />
              </span>
              <span>
                <b>{t.label}</b>
                <small>{t.note}</small>
              </span>
            </button>
          ))}
        </div>

        {team.role === "vendeur" &&
          lines([
            {
              icon: "store",
              label: "Espace vendeur",
              note: toPrepare > 0 ? `${toPrepare} nouvelle${toPrepare > 1 ? "s" : ""}` : undefined,
              screen: "seller",
            },
          ])}
        {lines(universe)}
        {lines(settings)}

        {signedIn && (
          <button
            className="account-logout"
            onClick={() => {
              void signOut()
              go("home")
            }}
          >
            Se déconnecter
          </button>
        )}
        {soon && (
          <p className="pdp-toast" role="status" key={soon}>
            {soon} · {SOON}
          </p>
        )}
      </main>
    </>
  )
}

// Carte de fidélité : recto travertin et monogramme gravé, verso programme.
// Le solde de points s'affichera ici quand il sera relié aux commandes.
function LoyaltyCard({
  name,
  points,
  vip = false,
  onOpen,
}: {
  name: string | null
  // Membre VIP : travertin et plaque d'or poli, monogramme gravé
  vip?: boolean
  // Sur l'accueil : les points s'affichent sur la carte et un toucher ouvre « Ma carte »
  points?: number
  onOpen?: () => void
}) {
  const [flipped, setFlipped] = useState(false)
  // Safari peut peindre le verso par-dessus le recto pendant l'arrivée : il reste masqué jusqu'au premier retournement
  const [turned, setTurned] = useState(false)
  const [shining, setShining] = useState(false)
  const shineTimer = useRef(0)
  const card = useRef<HTMLButtonElement>(null)
  // Relance le passage de lumière : la classe est retirée puis remise à l'image suivante
  const shine = () => {
    setShining(false)
    clearTimeout(shineTimer.current)
    requestAnimationFrame(() => {
      setShining(true)
      shineTimer.current = window.setTimeout(() => setShining(false), 2600)
    })
  }
  useEffect(() => {
    // Un passage de lumière une fois la carte arrivée à l'écran (après le préloader), puis régulièrement sur l'accueil
    let first = 0
    const start = () => {
      first = window.setTimeout(shine, onOpen ? 1150 : 950)
    }
    if (document.documentElement.classList.contains("app-entering")) window.addEventListener("vanora:reveal", start, { once: true })
    else start()
    const again = onOpen ? window.setInterval(shine, 7000) : 0
    return () => {
      window.removeEventListener("vanora:reveal", start)
      clearTimeout(first)
      clearInterval(again)
      clearTimeout(shineTimer.current)
    }
  }, [])
  // Reflet qui suit le doigt ou la souris
  const tilt = (e: ReactPointerEvent) => {
    const el = card.current
    if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`)
    el.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`)
    el.style.setProperty("--tx", `${((e.clientY - r.top) / r.height - 0.5) * -8}deg`)
    el.style.setProperty("--ty", `${((e.clientX - r.left) / r.width - 0.5) * 10}deg`)
  }
  const untilt = () => {
    card.current?.style.setProperty("--tx", "0deg")
    card.current?.style.setProperty("--ty", "0deg")
  }
  return (
    <div className={onOpen ? "loyalty-stage is-home" : "loyalty-stage"}>
      <button
        ref={card}
        type="button"
        className={`loyalty-card is-revealed${flipped ? " is-flipped" : ""}${turned ? " has-turned" : ""}${shining ? " is-shining" : ""}`}
        aria-label={onOpen ? "Ma carte VANORA" : flipped ? "Voir le recto de la carte" : "Voir le verso de la carte"}
        onClick={() => {
          tapFeedback()
          if (onOpen) return onOpen()
          setTurned(true)
          setFlipped((f) => !f)
          shine()
        }}
        onPointerMove={tilt}
        onPointerLeave={untilt}
      >
        <span className="loyalty-card-body">
          <span className={vip ? "loyalty-face loyalty-front is-vip" : "loyalty-face loyalty-front"}>
            <span className="loyalty-label">{vip ? "Le Cercle VANORA" : "Carte membre"}</span>
            {name && <span className="loyalty-front-name">{name}</span>}
            {points != null && (
              <span className="loyalty-front-points">
                <b>{points}</b> {points > 1 ? "points" : "point"}
              </span>
            )}
            <span className="loyalty-gloss" />
            <span className="loyalty-sweep" />
          </span>
          <span className="loyalty-face loyalty-back">
            <span className="loyalty-back-top">
              <img className="loyalty-back-mark" src="/vanora/logo-mark.png" alt="" />
            </span>
            <span className="loyalty-title">Carte membre</span>
            <span className="loyalty-back-bottom">
              <span>
                {name && (
                  <>
                    <small>Membre</small>
                    <b>{name}</b>
                  </>
                )}
              </span>
              <span className="loyalty-seal">
                <img src="/vanora/logo-mark.png" alt="" />
              </span>
            </span>
            <span className="loyalty-gloss" />
            <span className="loyalty-sweep" />
          </span>
        </span>
      </button>
      {!onOpen && <p className="loyalty-hint">Touchez la carte pour la retourner</p>}
    </div>
  )
}

// Solde qui défile jusqu'à sa valeur à l'ouverture de la carte
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? value : 0,
  )
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(value)
    let frame = 0
    const start = performance.now()
    const from = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 1100)
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(Math.round(from + (value - from) * eased))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <b>{shown}</b>
}

// Horaires du jour, lus dans le texte saisi par Vanora (« Lundi : 11h30 – 20h30 », une ligne par jour)
function todayHours(text: string | null | undefined) {
  if (!text) return null
  const day = new Date().toLocaleDateString("fr-FR", { weekday: "long" })
  const line = text
    .split("\n")
    .find((l) => l.trim().toLowerCase().startsWith(day.toLowerCase()))
  return line ? line.split(/:(.+)/)[1]?.trim() || null : null
}

// QR code dessiné en vecteurs : net à toutes les tailles, sans image à télécharger
function QrCode({ value }: { value: string }) {
  const qr = qrcode(0, "M")
  qr.addData(value)
  qr.make()
  const size = qr.getModuleCount()
  let path = ""
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
    }
  }
  return (
    <svg className="qr-code" viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label={`QR code ${value}`}>
      <path d={path} fill="currentColor" />
    </svg>
  )
}

const redemptionLabels = {
  en_attente: "À présenter en boutique",
  utilisee: "Utilisée",
  annulee: "Annulée",
}

// Bouton « Ajouter à Apple Wallet » ou « Ajouter à Google Wallet », selon le téléphone
function WalletButton() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const add = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const added = await addLoyaltyCardToWallet()
      if (added && walletKind === "apple") setMessage("Votre carte est dans Apple Wallet. Vos points s’y mettent à jour tout seuls.")
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "La carte n’a pas pu être ajoutée. Merci de réessayer.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button className="wallet-button" type="button" disabled={busy} onClick={() => void add()}>
        <svg viewBox="0 0 32 24" width="30" height="22" aria-hidden="true">
          <rect x="1" y="1" width="30" height="22" rx="4" fill="#fff" />
          <rect x="3" y="4" width="26" height="5" rx="1.5" fill="#3FA9F5" />
          <rect x="3" y="7.5" width="26" height="5" rx="1.5" fill="#F5B83F" />
          <rect x="3" y="11" width="26" height="5" rx="1.5" fill="#E8574B" />
          <path d="M1 14h9a6 6 0 0 0 12 0h9v5a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4z" fill="#d9d9d9" />
        </svg>
        <span>
          <small>{busy ? "Préparation…" : "Ajouter à"}</small>
          <b>{walletKind === "apple" ? "Apple Wallet" : "Google Wallet"}</b>
        </span>
      </button>
      <p className="wallet-note" role="status">
        {message ?? "Votre carte et votre QR code toujours à portée de main, même sans ouvrir l’app."}
      </p>
    </>
  )
}

function Loyalty({ go }: { go: (s: Screen) => void }) {
  const { settings, rewards, loaded } = useContent()
  const { customerName, customer, loyalty } = useOrders()
  const { cercle, loaded: cercleLoaded } = useCercle()
  const cartCount = useCart().count
  useEffect(() => {
    void refreshCercle()
  }, [])
  const nextReward = loyalty
    ? rewards
        .filter((r) => r.points != null && r.points > loyalty.points)
        .sort((a, b) => Number(a.points) - Number(b.points))[0]
    : undefined
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const redeem = async (reward: { id: string; title: string; points: number | null }) => {
    if (!window.confirm(`Échanger ${reward.points} points contre « ${reward.title} » ?`)) return
    setBusy(reward.id)
    setError(null)
    try {
      await redeemLoyaltyReward(reward.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : "L’échange a échoué. Merci de réessayer.")
    } finally {
      setBusy(null)
    }
  }
  return (
    <>
      <Header
        title="Ma carte VANORA"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page loyalty-page">
        {cercle && customer ? (
          <>
            <LoyaltyCard name={customerName} vip={cercle.tier === "vip"} />
            <CercleSpace
              c={cercle}
              onShop={() => go("shop")}
              onCart={() => go(cartCount > 0 ? "cart" : "shop")}
              onVip={() => go("vip")}
              shopAddress={settings.address ?? null}
              wallet={settings.wallet_enabled ? <WalletButton /> : null}
            />
          </>
        ) : (
        <>
        {loaded && cercleLoaded && !settings.loyalty_enabled && (
          <p className="orders-message">Votre carte membre VANORA arrive très bientôt.</p>
        )}
        {settings.loyalty_enabled && <LoyaltyCard name={customerName} />}
        {settings.loyalty_enabled && customer && loyalty && (
          <>
            <section className="loyalty-summary">
              <p className="loyalty-balance">
                <CountUp value={loyalty.points} />
                <span>{loyalty.points > 1 ? "points" : "point"}</span>
              </p>
              {nextReward && (
                <>
                  <p className="loyalty-next">
                    Plus que {Number(nextReward.points) - loyalty.points} points pour {nextReward.title}
                  </p>
                  <span className="loyalty-progress">
                    <i style={{ width: `${Math.min(100, (loyalty.points / Number(nextReward.points)) * 100)}%` }} />
                  </span>
                </>
              )}
            </section>
            <section className="member-pass">
              <QrCode value={loyalty.member_code} />
              <b>{loyalty.member_code}</b>
              <small>Présentez ce code à la caisse de la boutique.</small>
            </section>
            {settings.wallet_enabled && <WalletButton />}
            {(settings.address || settings.opening_hours) && (
              <section className="loyalty-shop">
                <h2>{settings.shop_name || "La boutique"}</h2>
                {settings.address && <p>{settings.address}</p>}
                {todayHours(settings.opening_hours) && <p>Aujourd’hui : {todayHours(settings.opening_hours)}</p>}
                <div className="loyalty-shop-actions">
                  {settings.address && (
                    <a href={`https://maps.apple.com/?q=${encodeURIComponent(settings.address)}`} target="_blank" rel="noreferrer">
                      Itinéraire
                    </a>
                  )}
                  {settings.phone && <a href={`tel:${settings.phone.replace(/\s+/g, "")}`}>Appeler</a>}
                </div>
              </section>
            )}
          </>
        )}
        {settings.loyalty_enabled && !customer && (
          <Button variant="outline" onClick={() => go("auth")}>
            Se connecter pour voir mes points
          </Button>
        )}
        {settings.loyalty_enabled && settings.loyalty_intro && (
          <p className="content-text">{settings.loyalty_intro}</p>
        )}
        {settings.loyalty_enabled && rewards.length > 0 && (
          <>
            <SectionTitle title="Récompenses" />
            {error && (
              <p className="checkout-error" role="alert">
                {error}
              </p>
            )}
            {rewards.map((reward) => (
              <article className="reward-card" key={reward.id}>
                <div className="reward-icon">
                  <Icon name="gift" />
                </div>
                <div>
                  {reward.points != null && <span>{reward.points} points</span>}
                  <h3>{reward.title}</h3>
                  {reward.description && <p>{reward.description}</p>}
                  {reward.credit_euros != null && (
                    <p>Un avoir de {euro(Number(reward.credit_euros))}, utilisable au paiement.</p>
                  )}
                </div>
                {customer && loyalty && reward.points != null && reward.points > 0 && (
                  <button
                    className="reward-redeem"
                    disabled={busy !== null || loyalty.points < reward.points}
                    onClick={() => void redeem(reward)}
                  >
                    {busy === reward.id ? "…" : "Échanger"}
                  </button>
                )}
              </article>
            ))}
          </>
        )}
        {settings.loyalty_enabled && loyalty && loyalty.redemptions.length > 0 && (
          <>
            <SectionTitle title="Mes récompenses" />
            {loyalty.redemptions.map((r) => (
              <article className="loyalty-line" key={r.id}>
                <div>
                  <b>{r.title}</b>
                  <small>
                    {r.gift_code ? "Avoir disponible dans vos cartes cadeaux" : redemptionLabels[r.status]}
                    {r.status === "en_attente" && ` · code ${r.code}`}
                  </small>
                </div>
                {r.gift_code && (
                  <button className="inline-link" onClick={() => go("gift")}>
                    Voir
                  </button>
                )}
              </article>
            ))}
          </>
        )}
        {settings.loyalty_enabled && loyalty && loyalty.history.length === 0 && (
          <>
            <SectionTitle title="Historique des points" />
            <p className="loyalty-empty">Aucun mouvement de points pour l’instant.</p>
          </>
        )}
        {settings.loyalty_enabled && loyalty && loyalty.history.length > 0 && (
          <>
            <SectionTitle title="Historique des points" />
            {loyalty.history.map((h, i) => (
              <article className="loyalty-line" key={`${h.at}/${i}`}>
                <div>
                  <b>{h.label}</b>
                  <small>{orderDate(h.at)}</small>
                </div>
                <strong>
                  {h.points > 0 ? "+" : "−"}
                  {Math.abs(h.points)}
                </strong>
              </article>
            ))}
          </>
        )}
        </>
        )}
      </main>
    </>
  )
}

const eventDate = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  })

// Événements à venir : sans date, un événement reste annoncé
const upcomingOf = (events: VipEvent[]) => {
  const now = new Date().toISOString()
  return events.filter((e) => !e.starts_at || e.starts_at > now)
}
const eventDay = (iso: string) => ({
  day: new Date(iso).toLocaleDateString("fr-FR", { day: "numeric" }),
  month: new Date(iso).toLocaleDateString("fr-FR", { month: "short" }).replace(".", ""),
})

// Affiche d'un événement dans le carrousel de l'accueil
function EventPoster({ event, onOpen }: { event: VipEvent; onOpen: () => void }) {
  const date = event.starts_at ? eventDay(event.starts_at) : null
  return (
    <button className="event-poster" onClick={onOpen}>
      {event.video ? (
        <video src={event.video} poster={event.image ?? undefined} autoPlay muted loop playsInline />
      ) : (
        event.image && <img src={event.image} alt="" loading="lazy" />
      )}
      {date && (
        <span className="event-stone" aria-hidden="true">
          <b>{date.day}</b>
          <small>{date.month}</small>
        </span>
      )}
      <span className="event-poster-copy">
        <small>{event.starts_at ? eventDate(event.starts_at) : (event.date_label ?? "Date à venir")}</small>
        <b>{event.title}</b>
        {event.location && <em>{event.location}</em>}
      </span>
    </button>
  )
}

// Invitation : billet de travertin, talon détachable avec le code à présenter
function TicketCard({ ticket, fresh = false, onOpen }: { ticket: EventTicket; fresh?: boolean; onOpen?: () => void }) {
  const due = ticket.total_cents - ticket.amount_cents
  return (
    <article className={`ticket${fresh ? " is-fresh" : ""}`} onClick={onOpen}>
      <div className="ticket-paper">
        <div className="ticket-main">
          <span className="ticket-kicker">
            Invitation · {ticket.quantity} place{ticket.quantity > 1 ? "s" : ""}
          </span>
          <h3>{ticket.title}</h3>
          {ticket.starts_at && <p>{eventDate(ticket.starts_at)}</p>}
          {ticket.location && <p>{ticket.location}</p>}
          {due > 0 && <p>{euro(due / 100)} à régler sur place</p>}
        </div>
        <div className="ticket-stub">
          <img className="engraved-logo" src="/vanora/logo-mark.png" alt="" />
          <small>Code</small>
          <b>{ticket.code}</b>
        </div>
      </div>
    </article>
  )
}

// Page d'un événement : tout le monde lit le programme, seuls les membres du Cercle prennent une place
function EventPage({ go, eventId }: { go: (s: Screen) => void; eventId: string | null }) {
  const { settings, vipEvents, loaded } = useContent()
  const { customer, vip, tickets } = useOrders()
  const { cercle } = useCercle()
  const event = vipEvents.find((e) => e.id === eventId)
  const [availability, setAvailability] = useState<Record<string, number | null>>({})
  const [quantity, setQuantity] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [issued, setIssued] = useState<EventTicket | null>(null)
  const [paid, setPaid] = useState(false)
  useEffect(() => {
    void fetchEventAvailability().then(setAvailability)
  }, [tickets.length])
  if (!event)
    return (
      <>
        <Header title="Événement" onBack={() => go("home")} onNavigate={go} cart={false} />
        <main className="page">
          <p className="orders-message">{loaded ? "Cet événement n’est plus proposé." : "…"}</p>
        </main>
      </>
    )
  const isVip = Boolean(vip?.vip)
  const remaining = availability[event.id]
  const price = Number(event.price) || 0
  const deposit = price > 0 ? Math.min(Number(event.deposit ?? price), price) : 0
  const max = Math.max(1, Math.min(event.max_per_booking ?? 2, remaining ?? 99))
  const full = remaining === 0
  const closed = event.booking_open === false || (event.starts_at ? event.starts_at <= new Date().toISOString() : false)
  const mine = tickets.filter((t) => t.event_id === event.id && t.status !== "annule")
  const vipOn = isOn(settings.feature_vip) && Boolean(settings.vip_intro || settings.vip_threshold_euros)
  const threshold = vip?.threshold_cents ?? (settings.vip_threshold_euros ? Math.round(settings.vip_threshold_euros * 100) : null)
  const book = async () => {
    setBusy(true)
    setError(null)
    try {
      if (price > 0) {
        if (await payVipTicket(event.id, quantity, customer?.email ?? "")) setPaid(true)
      } else {
        const code = await bookVipEvent(event.id, quantity)
        tapFeedback()
        setIssued({
          id: code,
          code,
          event_id: event.id,
          title: event.title,
          starts_at: event.starts_at ?? null,
          location: event.location ?? null,
          quantity,
          amount_cents: 0,
          total_cents: 0,
          status: "reserve",
          created_at: new Date().toISOString(),
        })
      }
      await refreshOrders()
    } catch (err) {
      setError(err instanceof Error ? err.message : "La réservation a échoué.")
    } finally {
      setBusy(false)
    }
  }
  const date = event.starts_at ? eventDay(event.starts_at) : null
  return (
    <>
      <FloatBack onBack={() => go("home")} />
      <main className="event-page">
        <section className="event-hero">
          {event.video ? (
            <video src={event.video} poster={event.image ?? undefined} autoPlay muted loop playsInline />
          ) : (
            event.image && <img src={event.image} alt="" />
          )}
          {date && (
            <span className="event-stone" aria-hidden="true">
              <b>{date.day}</b>
              <small>{date.month}</small>
            </span>
          )}
        </section>
        <section className="event-sheet">
          <span className="kicker">{event.starts_at ? eventDate(event.starts_at) : (event.date_label ?? "Date à venir")}</span>
          <h1>{event.title}</h1>
          <ul className="event-facts">
            {event.location && (
              <li>
                <Icon name="map" size={17} /> {event.location}
              </li>
            )}
            <li>
              <Icon name="ticket" size={17} />{" "}
              {price > 0
                ? `${euro(price)} par personne${deposit < price ? ` · acompte ${euro(deposit)} dans l’app` : ""}`
                : "Offert aux membres du Cercle"}
            </li>
            {remaining != null && (
              <li>
                <Icon name="user" size={17} />{" "}
                {full ? "Complet" : `${remaining} place${remaining > 1 ? "s" : ""} restante${remaining > 1 ? "s" : ""}`}
              </li>
            )}
          </ul>
          {event.description && (
            <div className="event-text">
              {event.description.split(/\n{2,}/).map((paragraph, i) => (
                <p key={i}>{paragraph}</p>
              ))}
            </div>
          )}
          {mine.length > 0 && (
            <div className="event-mine">
              <h2>Votre invitation</h2>
              {mine.map((t) => (
                <TicketCard key={t.id} ticket={t} onOpen={() => go("tickets")} />
              ))}
            </div>
          )}
          {paid && (
            <div className="inline-success">
              <Icon name="check" />
              <span>Votre billet est payé. Il arrive dans vos invitations.</span>
            </div>
          )}
          {error && (
            <p className="checkout-error" role="alert">
              {error}
            </p>
          )}
          {closed || full ? (
            <>
              <p className="event-closed">{full ? "Cet événement est complet." : "Les réservations sont fermées."}</p>
              {full && !closed && isVip && <EventWaitlist eventId={event.id} />}
            </>
          ) : isVip ? (
            <div className="event-book">
              <div className="event-quantity" aria-label="Nombre de places">
                <button type="button" aria-label="Une place de moins" onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
                  <Icon name="minus" size={15} />
                </button>
                <span>
                  {quantity} place{quantity > 1 ? "s" : ""}
                </span>
                <button type="button" aria-label="Une place de plus" onClick={() => setQuantity((q) => Math.min(max, q + 1))}>
                  <Icon name="plus" size={15} />
                </button>
              </div>
              {price > 0 && !inAppPayment ? (
                <small>Le paiement se fait depuis l’app mobile.</small>
              ) : (
                <Button disabled={busy} onClick={() => void book()} icon="arrow">
                  {busy
                    ? "…"
                    : price > 0
                      ? `${deposit < price ? "Payer l’acompte" : "Payer"} ${euro(deposit * quantity)}`
                      : mine.length > 0
                        ? "Prendre d’autres places"
                        : "Prendre ma place"}
                </Button>
              )}
            </div>
          ) : (
            <div className="event-gate">
              <span className="event-gate-seal">
                <img className="engraved-logo" src="/vanora/logo-mark.png" alt="" />
              </span>
              <b>Les places sont réservées aux membres VIP</b>
              <p>
                {cercle
                  ? "Le statut VIP s’obtient avec vos achats. Suivez votre progression sur votre carte."
                  : "Le Cercle VANORA s’ouvre sur demande, ou sur invitation de VANORA."}
              </p>
              {vipOn && !cercle && <CircleRequest go={go} tone="dark" />}
              {(vipOn || cercle) && (
                <button type="button" className="event-gate-link" onClick={() => go("vip")}>
                  Découvrir le Cercle <Icon name="arrow" size={15} />
                </button>
              )}
              {backendMode === "local" && (
                <button
                  type="button"
                  className="event-gate-preview"
                  onClick={() => {
                    localVip.set(true)
                    void refreshOrders()
                  }}
                >
                  Aperçu local : voir le parcours d’un membre
                </button>
              )}
            </div>
          )}
          {isVip && backendMode === "local" && (
            <button
              type="button"
              className="event-gate-preview is-dark"
              onClick={() => {
                localVip.set(false)
                void refreshOrders()
              }}
            >
              Aperçu local : revenir en simple client
            </button>
          )}
        </section>
      </main>
      {issued && (
        <div className="ticket-reveal" role="dialog" aria-modal="true" aria-label="Votre invitation">
          <p className="ticket-reveal-title">Votre place est réservée</p>
          <TicketCard ticket={issued} fresh />
          <div className="ticket-reveal-actions">
            <Button variant="light" onClick={() => go("tickets")} icon="arrow">
              Voir mes invitations
            </Button>
            <button type="button" className="inline-link" onClick={() => setIssued(null)}>
              Fermer
            </button>
          </div>
        </div>
      )}
    </>
  )
}

// Mes invitations : les places prises aux événements de la boutique
function Tickets({ go, openEvent }: { go: (s: Screen) => void; openEvent: (id: string) => void }) {
  const { vipEvents } = useContent()
  const { tickets } = useOrders()
  const [cancelError, setCancelError] = useState<string | null>(null)
  const now = new Date().toISOString()
  const live = tickets.filter((t) => t.status !== "annule")
  const upcoming = live.filter((t) => !t.starts_at || t.starts_at > now)
  const past = live.filter((t) => t.starts_at && t.starts_at <= now)
  const others = upcomingOf(vipEvents).filter((e) => !live.some((t) => t.event_id === e.id))
  return (
    <>
      <Header title="Mes invitations" onBack={() => go("account")} onNavigate={go} cart={false} />
      <main className="page tickets-page">
        {live.length === 0 && (
          <p className="orders-message">Vos places aux événements VANORA apparaîtront ici.</p>
        )}
        {cancelError && <p className="checkout-error">{cancelError}</p>}
        {upcoming.map((t) => (
          <div className="ticket-row" key={t.id}>
            <TicketCard ticket={t} onOpen={() => openEvent(t.event_id)} />
            {t.status === "reserve" && (
              <button
                className="inline-link"
                onClick={async () => {
                  if (!window.confirm("Libérer cette place ?")) return
                  setCancelError(null)
                  try {
                    await cancelVipTicket(t.id)
                    await refreshOrders()
                  } catch (err) {
                    setCancelError(err instanceof Error ? err.message : "L’annulation a échoué.")
                  }
                }}
              >
                Libérer cette place
              </button>
            )}
          </div>
        ))}
        {past.length > 0 && (
          <>
            <SectionTitle title="Déjà vécus" />
            {past.map((t) => (
              <div className="ticket-row is-past" key={t.id}>
                <TicketCard ticket={t} />
              </div>
            ))}
          </>
        )}
        {others.length > 0 && (
          <>
            <SectionTitle title="À venir en boutique" />
            <div className="event-rail">
              {others.map((event) => (
                <EventPoster key={event.id} event={event} onOpen={() => openEvent(event.id)} />
              ))}
            </div>
          </>
        )}
      </main>
    </>
  )
}

// Demande d'accès au Cercle : un seul geste, transmis à l'équipe VANORA qui répond dans les notifications
function CircleRequest({ go, tone = "light" }: { go: (s: Screen) => void; tone?: "light" | "dark" }) {
  const { customer } = useOrders()
  const who = customer?.email ?? ""
  const [sent, setSent] = useState(() => vipRequestSent(who))
  useEffect(() => setSent(vipRequestSent(who)), [who])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (sent)
    return (
      <p className={`circle-sent is-${tone}`} role="status">
        <Icon name="check" size={16} /> Demande envoyée. VANORA vous répond dans vos notifications.
      </p>
    )
  if (!customer && backendMode !== "local")
    return (
      <Button variant={tone === "dark" ? "light" : undefined} onClick={() => go("auth")} icon="arrow">
        Se connecter pour demander l’accès
      </Button>
    )
  return (
    <>
      <Button
        variant={tone === "dark" ? "light" : undefined}
        disabled={busy}
        icon="arrow"
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await requestVipAccess(who)
            setSent(true)
          } catch (err) {
            setError(err instanceof Error ? err.message : "La demande n’a pas pu être envoyée.")
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? "Envoi…" : "Demander à rejoindre le Cercle"}
      </Button>
      {error && (
        <p className="checkout-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

// Page du Cercle : une entrée en matière, comment y entrer, ce qu'il offre, puis les rendez-vous à venir
// L'icône d'une attention suit ce qu'elle promet (les lignes sont saisies librement dans l'admin)
const perkIcon = (text: string): IconName => {
  const t = text.toLowerCase()
  if (/événement|evenement|soirée|soiree|place|invitation|rendez-vous privé/.test(t)) return "ticket"
  if (/avant-première|avant-premiere|nouveaut|sortie|exclusi/.test(t)) return "spark"
  if (/échantillon|echantillon|parfum|flacon|miniature/.test(t)) return "flacon"
  if (/conseiller|accompagn|rendez-vous|sur mesure/.test(t)) return "user"
  if (/livraison|expédition|expedition|colis/.test(t)) return "box"
  if (/offert|cadeau|remise|avantage|attention/.test(t)) return "gift"
  return "medal"
}
function Vip({ go, openEvent, openProduct }: { go: (s: Screen) => void; openEvent: (id: string) => void; openProduct: OpenProduct }) {
  const { settings, vipEvents, loaded } = useContent()
  const { vip, tickets, customerName } = useOrders()
  const { cercle } = useCercle()
  const isVip = Boolean(vip?.vip)
  const benefits = (settings.vip_benefits ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
  const upcoming = upcomingOf(vipEvents)
  const seats = tickets.filter((t) => t.status !== "annule")
  return (
    <>
      <FloatBack onBack={() => go("account")} />
      <main className="page circle-page">
        <section className="circle-hero">
          {settings.vip_image && <img src={settings.vip_image} alt="" />}
          <span className="circle-seal">
            <img className="engraved-logo" src="/vanora/logo-mark.png" alt="" />
          </span>
          <small>{isVip ? "Membre du Cercle" : "Le Cercle VANORA"}</small>
          <h1>{settings.vip_title?.trim() || "Une relation privilégiée au parfum"}</h1>
          {settings.vip_intro && <p>{settings.vip_intro}</p>}
        </section>

        <VipSelection
          productsFor={(ids) =>
            [...productByHandle.values()]
              .filter((p) => p.variants.some((v) => ids.includes((v as { id?: string }).id ?? "")))
              .map((p) => ({ handle: p.handle, name: p.name, brand: p.brand, image: p.images[0], price: p.price }))
          }
          onOpen={(h) => openProduct(h)}
        />

        {isVip ? (
          <section className="circle-member">
            <span className="circle-member-ico">
              <Icon name="medal" size={22} />
            </span>
            <div>
              <b>{customerName ? `${customerName}, vous êtes membre` : "Vous êtes membre du Cercle"}</b>
              <small>Vos places et vos avantages vous attendent ci-dessous.</small>
            </div>
          </section>
        ) : (
          loaded && !cercle && (
            <section className="circle-door">
              <h2>Entrer dans le Cercle</h2>
              <div className="circle-ways">
                <div>
                  <i>1</i>
                  <b>Sur demande</b>
                  <small>Envoyez votre demande : l’équipe VANORA vous répond.</small>
                </div>
                <div>
                  <i>2</i>
                  <b>Sur invitation</b>
                  <small>VANORA invite ses clients les plus fidèles.</small>
                </div>
              </div>
              <CircleRequest go={go} />
            </section>
          )
        )}

        {benefits.length > 0 && (
          <section className="circle-section">
            <h2>Les attentions du Cercle</h2>
            <ul className="circle-perks">
              {benefits.map((benefit) => (
                <li key={benefit}>
                  <span>
                    <Icon name={perkIcon(benefit)} size={19} />
                  </span>
                  {benefit}
                </li>
              ))}
            </ul>
          </section>
        )}

        {isVip && seats.length > 0 && (
          <section className="circle-section">
            <h2>Vos places</h2>
            <div className="ticket-list">
              {seats.slice(0, 2).map((t) => (
                <TicketCard key={t.id} ticket={t} onOpen={() => go("tickets")} />
              ))}
            </div>
            <button type="button" className="circle-link" onClick={() => go("tickets")}>
              Toutes mes invitations <Icon name="arrow" size={15} />
            </button>
          </section>
        )}

        {upcoming.length > 0 && (
          <section className="circle-section">
            <h2>Les prochains rendez-vous</h2>
            <p className="circle-note">
              {isVip ? "Choisissez un rendez-vous pour y prendre votre place." : "Ouverts à la lecture pour tous, réservés aux membres."}
            </p>
            <div className="event-rail">
              {upcoming.map((event) => (
                <EventPoster key={event.id} event={event} onOpen={() => openEvent(event.id)} />
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  )
}

// Carte marbre du site (snippets/vanora-gift-card.liquid) : recto montant, verso message.
function GiftCard({
  amount,
  to,
  message,
  from,
  back,
  onFlip,
}: {
  amount: string
  to?: string
  message?: string
  from?: string
  // Face montrée, pilotée par la page : le dos pendant qu'on écrit le message, le recto pour le montant
  back: boolean
  onFlip: () => void
}) {
  return (
    <div
      className={`vgc${back ? " is-back" : ""}${message ? " is-personal" : ""}`}
    >
      <button
        type="button"
        className="vgc__stage"
        aria-label="Faire tourner la carte cadeau Vanora"
        onClick={onFlip}
      >
        <span className="vgc__body">
          <GiftCardFront amount={amount} />
          <span className="vgc__face vgc__face--back" aria-hidden="true">
            <span className="vgc__label">
              {to ? `Pour ${to}` : "L’art d’offrir"}
            </span>
            <span className="vgc__back-message">
              {message || (
                <>
                  À vous de choisir
                  <br />
                  votre prochaine émotion.
                </>
              )}
            </span>
            <span className="vgc__bottom">
              <span>
                {from ? `De ${from}` : "VANORA Parfums"}
              </span>
              <span>vanora-parfums.com</span>
            </span>
          </span>
        </span>
      </button>
      <p className="vgc__hint">Touchez la carte pour la faire tourner</p>
    </div>
  )
}

// Journal : affiché seulement quand Vanora l'active et a publié au moins un article
const journalOn = (settings: Pick<Settings, "feature_journal">) => isOn(settings.feature_journal) && journal.length > 0

// Montants réglés par Vanora dans l'admin ; sans montant, l'offre reste masquée
// Carte cadeau du site (produit Shopify « carte-cadeau-vanora ») : en vente par défaut, avec les montants
// réglés dans Shopify, payée sur la page de paiement Shopify qui émet le code et l'envoie par e-mail.
// Sans ce produit, on revient aux cartes de l'app (montants et activation dans le back-office).
const SHOP_GIFT_HANDLE = "carte-cadeau-vanora"
const shopGiftVariants = () =>
  shopifyConfigured
    ? (productByHandle.get(SHOP_GIFT_HANDLE)?.variants ?? []).filter((v) => v.available && v.price > 0)
    : []
// L'interrupteur « Vente de cartes cadeaux » du back-office commande la vente dans tous les cas.
const giftAmounts = (settings: Pick<Settings, "gift_cards_enabled" | "gift_card_amounts">) =>
  !settings.gift_cards_enabled
    ? []
    : shopGiftVariants().length > 0
    ? shopGiftVariants().map((v) => v.price)
    : settings.gift_cards_enabled
    ? String(settings.gift_card_amounts ?? "")
        .split(/[^0-9]+/)
        .map(Number)
        .filter((n) => n > 0)
    : []

// Nouveaux codes : 4 groupes de 4 caractères. Les premières cartes commençaient par « VC ».
const formatGiftCode = (code: string) =>
  /^VC[0-9A-F]{16}$/.test(code)
    ? `VC-${(code.slice(2).match(/.{1,4}/g) ?? []).join("-")}`
    : (code.match(/.{1,4}/g) ?? []).join("-")

function GiftCardTicket({ card }: { card: GiftCardRow }) {
  const [copied, setCopied] = useState(false)
  const code = formatGiftCode(card.code)
  const usable = card.status === "active" && (!card.expires_at || card.expires_at > new Date().toISOString())
  return (
    <article className="gift-ticket">
      <span className="kicker">
        {card.origin === "recompense" ? "Avoir membre" : "Carte cadeau"}
        {card.recipient_name && ` · pour ${card.recipient_name}`}
      </span>
      {usable && <QrCode value={card.code} />}
      <b className="gift-ticket-code">{code}</b>
      <p>
        Solde : <strong>{euro(card.balance_cents / 100)}</strong> sur {euro(card.initial_cents / 100)}
        {card.expires_at && ` · valable jusqu’au ${orderDate(card.expires_at)}`}
      </p>
      {usable ? (
        <p>À saisir au paiement, ou à présenter en boutique.</p>
      ) : (
        <p className="checkout-error">Cette carte n’est plus utilisable.</p>
      )}
      <div className="gift-ticket-actions">
        <button
          className="inline-link"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code)
              setCopied(true)
            } catch {
              setCopied(false)
            }
          }}
        >
          {copied ? "Code copié" : "Copier le code"}
        </button>
        <a
          className="inline-link"
          href={`mailto:?subject=${encodeURIComponent("Votre carte cadeau VANORA")}&body=${encodeURIComponent(
            `Voici votre carte cadeau VANORA de ${euro(card.balance_cents / 100)} : ${code}\n\nÀ saisir au moment du paiement dans l’app VANORA.`,
          )}`}
        >
          Envoyer par e-mail
        </a>
      </div>
    </article>
  )
}

// La carte est émise par le serveur dès que Stripe confirme le paiement, en quelques secondes
function GiftPurchased({ checkoutId, email }: { checkoutId: string; email: string }) {
  const [card, setCard] = useState<GiftCardRow | null>(null)
  const [late, setLate] = useState(false)
  useEffect(() => {
    let tries = 0
    const timer = window.setInterval(async () => {
      tries += 1
      if (tries > 20) setLate(true)
      if (tries > 40) window.clearInterval(timer)
      const found = await fetchGiftCardForCheckout(checkoutId, email).catch(() => null)
      if (found) {
        setCard(found)
        window.clearInterval(timer)
      }
    }, 3000)
    return () => window.clearInterval(timer)
  }, [checkoutId, email])
  return (
    <section className="gift-purchased">
      <div className="success-icon">
        <Icon name="check" size={30} />
      </div>
      {card ? (
        <>
          <h1>Votre carte est prête.</h1>
          <p>Gardez bien ce code : il sert à régler une commande dans l’app VANORA.</p>
          <GiftCardTicket card={card} />
        </>
      ) : (
        <>
          <h1>Votre carte arrive…</h1>
          <p>
            {late
              ? "L’émission prend plus de temps que prévu. Votre carte apparaîtra sur cet écran dès qu’elle sera prête. En cas de doute, contactez VANORA avec votre reçu."
              : "Encore quelques secondes."}
          </p>
        </>
      )}
    </section>
  )
}

function Gift({ go }: { go: (s: Screen) => void }) {
  const { settings, loaded } = useContent()
  const { customer, giftCards } = useOrders()
  useCatalogueVersion()
  const shopGift = settings.gift_cards_enabled ? shopGiftVariants() : []
  const viaShopify = shopGift.length > 0
  const amounts = giftAmounts(settings)
  const [amount, setAmount] = useState<number | null>(null)
  const [email, setEmail] = useState(customer?.email ?? "")
  const [firstName, setFirstName] = useState(customer?.firstName ?? "")
  const [lastName, setLastName] = useState(customer?.lastName ?? "")
  const [recipientName, setRecipientName] = useState("")
  const [recipientEmail, setRecipientEmail] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [purchase, setPurchase] = useState<{ checkoutId: string; email: string } | null>(null)
  const [checkCode, setCheckCode] = useState("")
  const [checkResult, setCheckResult] = useState<string | null>(null)
  // Carte offerte ou pour soi, et face de la carte montrée en haut de page
  const [offered, setOffered] = useState(true)
  const [back, setBack] = useState(false)
  const chosen = amount ?? amounts[0] ?? null
  return (
    <>
      <Header
        title="Carte cadeau"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page gift-page">
        {purchase ? (
          <GiftPurchased checkoutId={purchase.checkoutId} email={purchase.email} />
        ) : (
          <>
            {loaded && amounts.length === 0 && (
              <p className="orders-message">Bientôt disponible : la vente de cartes cadeaux n’est pas encore ouverte. Vous pouvez déjà vérifier le solde d’une carte reçue.</p>
            )}
            {chosen !== null && (
              <>
                <div className="gift-stage">
                  <GiftCard
                    amount={euro(chosen)}
                    to={offered ? recipientName || undefined : undefined}
                    message={offered ? message || undefined : undefined}
                    from={firstName || undefined}
                    back={back}
                    onFlip={() => setBack((b) => !b)}
                  />
                </div>
                <form
                  className="gift-form"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    setBusy(true)
                    setError(null)
                    try {
                      if (viaShopify) {
                        const variant = shopGift.find((v) => v.price === chosen)!
                        const to = offered ? recipientEmail.trim() : ""
                        const url = await createCheckoutUrl(
                          [
                            {
                              handle: SHOP_GIFT_HANDLE,
                              variant: variant.label,
                              quantity: 1,
                              // Destinataire renseigné : Shopify lui envoie la carte avec le message
                              attributes: to
                                ? [
                                    { key: "__shopify_send_gift_card_to_recipient", value: "on" },
                                    { key: "Recipient email", value: to },
                                    ...(recipientName.trim() ? [{ key: "Recipient name", value: recipientName.trim() }] : []),
                                    ...(message.trim() ? [{ key: "Message", value: message.trim() }] : []),
                                  ]
                                : [],
                            },
                          ],
                          { email: email.trim() || customer?.email, userId: await currentUserId() },
                        )
                        await openExternalCheckout(url)
                        return
                      }
                      const checkoutId = await buyGiftCard({
                        amount: chosen,
                        address: { email, firstName, lastName },
                        recipientName: offered ? recipientName : "",
                        recipientEmail: offered ? recipientEmail : "",
                        message: offered ? message : "",
                      })
                      if (checkoutId) {
                        rememberGiftPurchase(checkoutId, email)
                        setPurchase({ checkoutId, email: email.trim().toLowerCase() })
                      }
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Le paiement n’a pas abouti.")
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  <section className="gift-step">
                    <div className="gift-step-head">
                      <i>1</i>
                      <h2>Le montant</h2>
                    </div>
                    <div className="gift-amounts">
                      {amounts.map((value) => (
                        <button
                          type="button"
                          key={value}
                          className={value === chosen ? "choice selected" : "choice"}
                          aria-pressed={value === chosen}
                          onClick={() => {
                            setAmount(value)
                            setBack(false)
                          }}
                        >
                          {euro(value)}
                        </button>
                      ))}
                    </div>
                  </section>
                  <section className="gift-step">
                    <div className="gift-step-head">
                      <i>2</i>
                      <h2>Pour qui ?</h2>
                    </div>
                    <div className="gift-who">
                      <button type="button" aria-pressed={offered} onClick={() => setOffered(true)}>
                        Pour offrir
                      </button>
                      <button
                        type="button"
                        aria-pressed={!offered}
                        onClick={() => {
                          setOffered(false)
                          setBack(false)
                        }}
                      >
                        Pour moi
                      </button>
                    </div>
                    {offered ? (
                      <>
                        <label>
                          Son prénom
                          <input
                            maxLength={100}
                            placeholder="Facultatif"
                            value={recipientName}
                            onFocus={() => setBack(true)}
                            onChange={(e) => setRecipientName(e.target.value)}
                          />
                        </label>
                        <label>
                          Votre message <span className="gift-count">{message.length} / 300</span>
                          <textarea
                            maxLength={300}
                            rows={3}
                            placeholder="Facultatif : il s’écrit au dos de la carte"
                            value={message}
                            onFocus={() => setBack(true)}
                            onChange={(e) => setMessage(e.target.value)}
                          />
                        </label>
                        <label>
                          Son e-mail
                          <input
                            type="email"
                            autoComplete="off"
                            placeholder="Facultatif"
                            value={recipientEmail}
                            onChange={(e) => setRecipientEmail(e.target.value)}
                          />
                          <small className="field-help">
                            Renseigné, la carte lui est envoyée directement avec votre message. Sinon vous la recevez et
                            l’offrez vous-même.
                          </small>
                        </label>
                      </>
                    ) : (
                      <p className="gift-note">La carte et son code vous sont envoyés par e-mail.</p>
                    )}
                  </section>
                  <section className="gift-step">
                    <div className="gift-step-head">
                      <i>3</i>
                      <h2>Vos coordonnées</h2>
                    </div>
                    <label>
                      Adresse e-mail
                      <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                    </label>
                    <div className="two-cols">
                      <label>
                        Prénom
                        <input required autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                      </label>
                      <label>
                        Nom
                        <input required autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
                      </label>
                    </div>
                  </section>
                  <div className="gift-pay">
                    <p className="gift-summary">
                      <span>
                        {offered && recipientName.trim() ? `Carte cadeau pour ${recipientName.trim()}` : "Carte cadeau VANORA"}
                      </span>
                      <b>{euro(chosen)}</b>
                    </p>
                    {error && (
                      <p className="checkout-error" role="alert">
                        {error}
                      </p>
                    )}
                    {viaShopify || inAppPayment ? (
                      <Button type="submit" disabled={busy} icon="arrow">
                        {busy ? "Préparation…" : `Payer ${euro(chosen)}`}
                      </Button>
                    ) : (
                      <p className="orders-message">L’achat d’une carte cadeau se fait depuis l’app mobile.</p>
                    )}
                    <p className="legal">
                      {viaShopify
                        ? "Paiement sécurisé par Shopify. Le code est envoyé par e-mail après le paiement ; il s’utilise sur le site et au paiement Shopify depuis l’app."
                        : "Le code s’affiche ici après le paiement et vous est envoyé par e-mail. Il s’utilise dans l’app VANORA, pas sur le site."}
                    </p>
                  </div>
                </form>
              </>
            )}
            {giftCards.length > 0 && (
              <>
                <SectionTitle title="Mes cartes" />
                {giftCards.map((card) => (
                  <GiftCardTicket key={card.code} card={card} />
                ))}
              </>
            )}
            <details className="gift-balance">
              <summary>
                Vous avez reçu une carte ? Vérifier son solde
                <Icon name="chevron" size={16} />
              </summary>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                setCheckResult(null)
                try {
                  const found = await lookupGiftCard(checkCode)
                  setCheckResult(
                    found
                      ? `Solde disponible : ${euro(found.balance_cents / 100)}${found.expires_at ? `, jusqu’au ${orderDate(found.expires_at)}` : ""}.`
                      : "Cette carte n’est pas valable.",
                  )
                } catch (err) {
                  setCheckResult(err instanceof Error ? err.message : "La vérification a échoué.")
                }
              }}
            >
              <label>
                Code de la carte
                <input
                  required
                  autoCapitalize="characters"
                  autoComplete="off"
                  value={checkCode}
                  onChange={(e) => {
                    setCheckCode(e.target.value)
                    setCheckResult(null)
                  }}
                />
              </label>
              {checkResult && <p role="status">{checkResult}</p>}
              <Button type="submit" variant="outline">
                Vérifier
              </Button>
            </form>
            </details>
          </>
        )}
      </main>
    </>
  )
}

// Conseiller olfactif : trois questions (matières, intensité, saison), puis une recommandation
// calculée sur les notes, le sillage et les saisons réellement renseignés dans le catalogue
const advisorIntensities = [
  { key: "soft", label: "Discret", hint: "Près de la peau", match: (n: number) => n <= 3 },
  { key: "mid", label: "Présent", hint: "On le remarque", match: (n: number) => n === 4 },
  { key: "strong", label: "Intense", hint: "Il laisse un sillage", match: (n: number) => n >= 5 },
] as const
const advisorSeasons = [
  { key: "warm", label: "Les beaux jours", hint: "Printemps et été", words: ["printemps", "été"] },
  { key: "cold", label: "La saison froide", hint: "Automne et hiver", words: ["automne", "hiver"] },
] as const
function AIAdvisor({
  go,
  openProduct,
}: {
  go: (s: Screen) => void
  openProduct: OpenProduct
}) {
  const [chosen, setChosen] = useState<string[]>([])
  const [intensity, setIntensity] = useState<string | null>(null)
  const [season, setSeason] = useState<string | null>(null)
  // 0 matières, 1 intensité, 2 saison, 3 résultats
  const [step, setStep] = useState(0)
  const done = step === 3
  const wantedIntensity = advisorIntensities.find((i) => i.key === intensity)
  const wantedSeason = advisorSeasons.find((x) => x.key === season)
  const results = done
    ? catalogue.products
        .filter((p) => p.available)
        .map((p) => {
          const notes = [...p.notes.top, ...p.notes.heart, ...p.notes.base].filter(
            (n) => n.trim().length > 1 && chosen.includes(noteFamily(n).key),
          )
          const strong = Boolean(wantedIntensity && p.sillage && wantedIntensity.match(p.sillage))
          const seasons = p.seasons.join(" ").toLowerCase()
          const timely = Boolean(wantedSeason && wantedSeason.words.some((w) => seasons.includes(w)))
          return { product: p, notes, strong, timely, score: notes.length * 2 + (strong ? 1.5 : 0) + (timely ? 1 : 0) }
        })
        .filter((r) => r.notes.length > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
    : []
  const back = () => (step === 0 ? go("home") : setStep(step - 1))
  const choice = (
    options: readonly { key: string; label: string; hint: string }[],
    value: string | null,
    set: (key: string | null) => void,
  ) => (
    <div className="advisor-options">
      {options.map((o) => (
        <button key={o.key} className={value === o.key ? "is-selected" : ""} aria-pressed={value === o.key} onClick={() => set(o.key)}>
          <b>{o.label}</b>
          <small>{o.hint}</small>
        </button>
      ))}
      <button className={value === null ? "is-selected is-any" : "is-any"} aria-pressed={value === null} onClick={() => set(null)}>
        <b>Peu importe</b>
      </button>
    </div>
  )
  return (
    <>
      <Header title="Conseiller olfactif" onBack={back} localBack={step > 0} onNavigate={go} cart={false} />
      <main className="page ai-page">
        {!done ? (
          <>
            <section className="ai-intro">
              <div className="ai-orbit">
                <img className="engraved-logo" src="/vanora/logo-mark.png" alt="" />
              </div>
              <div className="advisor-steps" aria-label={`Question ${step + 1} sur 3`}>
                {[0, 1, 2].map((i) => (
                  <i key={i} className={i <= step ? "is-on" : ""} />
                ))}
              </div>
              <h1 key={step}>
                {step === 0 ? "Quelles matières vous attirent ?" : step === 1 ? "Quelle présence ?" : "Pour quelle saison ?"}
              </h1>
              <p>
                {step === 0
                  ? "Choisissez-en une ou plusieurs : nous cherchons dans tout le catalogue VANORA."
                  : step === 1
                    ? "Un parfum qui reste près de vous, ou qui se fait remarquer."
                    : "Certains parfums s’épanouissent à la chaleur, d’autres au froid."}
              </p>
            </section>
            {step === 0 && (
              <div className="quick-replies advisor-choices">
                {noteFamilies.map((family) => (
                  <button
                    key={family.key}
                    className={chosen.includes(family.key) ? "is-selected" : ""}
                    aria-pressed={chosen.includes(family.key)}
                    onClick={() =>
                      setChosen((c) => (c.includes(family.key) ? c.filter((k) => k !== family.key) : [...c, family.key]))
                    }
                  >
                    {family.label}
                  </button>
                ))}
              </div>
            )}
            {step === 1 && choice(advisorIntensities, intensity, setIntensity)}
            {step === 2 && choice(advisorSeasons, season, setSeason)}
            <Button disabled={chosen.length === 0} onClick={() => setStep(step + 1)} icon="arrow">
              {step === 2 ? "Voir ma sélection" : "Continuer"}
            </Button>
          </>
        ) : (
          <>
            <h1>
              {results.length > 1
                ? `${results.length} pistes pour vous`
                : results.length === 1
                  ? "Une piste pour vous"
                  : "Aucune piste pour l’instant"}
            </h1>
            {results.length === 0 && <p>Aucun parfum disponible ne correspond à ce choix pour le moment.</p>}
            <div className="recommendations">
              {results.map(({ product, notes, strong, timely }, i) => {
                const card = toCard(product)
                return (
                  <button className="reco" key={product.handle} data-handle={product.handle} onClick={() => openProduct(product.handle)}>
                    <span className="reco-rank">{String(i + 1).padStart(2, "0")}</span>
                    <span className="reco-photo">
                      <img src={card.image} alt="" />
                    </span>
                    <span className="reco-copy">
                      <small>{card.brand}</small>
                      <b>{card.name}</b>
                      <span className="reco-notes">
                        {[...new Set(notes.map(shortNote))].slice(0, 3).map((n) => (
                          <i key={n}>{n}</i>
                        ))}
                      </span>
                      {(strong || timely) && (
                        <em>
                          {[strong && `Sillage ${wantedIntensity!.label.toLowerCase()}`, timely && wantedSeason!.hint]
                            .filter(Boolean)
                            .join(" · ")}
                        </em>
                      )}
                      <strong>
                        {card.price} <Icon name="arrow" size={15} />
                      </strong>
                    </span>
                  </button>
                )
              })}
            </div>
            <Button variant="outline" onClick={() => setStep(0)}>
              Modifier mes choix
            </Button>
          </>
        )}
      </main>
    </>
  )
}

// Fil du client : son compte, le suivi calculé pour les commandes sans compte, et les annonces de Vanora
type FeedItem = CenterItem & { target: string | null; stored: boolean }

function useFeed() {
  const { notifications, inbox } = useOrders()
  const team = useTeam()
  const { announcements } = useContent()
  const lastRead = notificationsLastRead()
  const items: FeedItem[] = [
    ...[...inbox, ...team.inbox].map((n) => ({
      id: n.id,
      category: n.category as NotificationCategory,
      title: n.title,
      body: n.body,
      at: n.created_at,
      read: Boolean(n.read_at),
      removable: true,
      openable: Boolean(n.target),
      target: n.target,
      stored: true,
    })),
    ...notifications.map((n) => ({
      id: n.id,
      category: "commande" as const,
      title: n.title,
      body: n.body,
      at: n.at,
      read: n.at <= lastRead,
      removable: false,
      openable: true,
      target: `order:${n.orderId}`,
      stored: false,
    })),
    ...announcements.map((a) => ({
      id: a.id,
      category: "annonce" as const,
      title: a.title,
      body: a.body,
      at: a.published_at,
      read: a.published_at <= lastRead,
      removable: false,
      openable: false,
      target: null,
      stored: false,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  return { items, unread: items.filter((n) => !n.read).length }
}

function openNotificationTarget(
  target: string | null,
  go: (s: Screen) => void,
  openOrder: (id: string) => void,
  openProduct: OpenProduct,
) {
  if (target?.startsWith("order:")) openOrder(target.slice(6))
  else if (target?.startsWith("product:")) openProduct(target.slice(8))
  else if (target?.startsWith("vendeur:")) {
    Object.assign(sellerEntry, { tab: "orders", order: target.slice(8) })
    window.dispatchEvent(new CustomEvent("vanora:seller-order", { detail: target.slice(8) }))
    go("seller")
  } else if (target?.startsWith("screen:")) go(target.slice(7) as Screen)
}

// Le client choisit : les nouvelles de ses commandes sur l'écran verrouillé, et à part, les offres
function PushChoice() {
  const [state, setState] = useState<PushState | null>(null)
  const [offers, setOffers] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    clearBadge()
    const read = () => void pushState().then(setState, () => undefined)
    read()
    void offersAllowed().then(setOffers, () => undefined)
    // Au retour des Réglages de l'iPhone, l'état peut avoir changé
    const onVisible = () => !document.hidden && read()
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [])
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Votre choix n’a pas été enregistré.")
    } finally {
      setBusy(false)
    }
  }
  if (!state) return null
  return (
    <section className="push-choice">
      {state !== "actif" ? (
        <>
          <h2>Soyez prévenu, même app fermée</h2>
          <p>
            {state === "refuse"
              ? "Les notifications de VANORA sont coupées. Pour les recevoir : Réglages de l’iPhone, Apps, VANORA, Notifications."
              : "Le suivi de vos commandes, vos rendez-vous et vos bons, directement sur votre écran."}
          </p>
          {state === "a_demander" && (
            <button type="button" className="push-on" disabled={busy} onClick={() => void run(async () => setState(await enablePush()))}>
              Activer les notifications
            </button>
          )}
        </>
      ) : (
        <label>
          <span>
            <b>Offres et nouveautés</b>
            <small>En plus du suivi de vos commandes. Vous pouvez arrêter à tout moment.</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={offers}
            disabled={busy}
            onChange={(e) => {
              const on = e.target.checked
              void run(async () => {
                await allowOffers(on)
                setOffers(on)
              })
            }}
          />
          <i aria-hidden="true" />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

function Notifications({
  go,
  openOrder,
  openProduct,
}: {
  go: (s: Screen) => void
  openOrder: (id: string) => void
  openProduct: OpenProduct
}) {
  const { items } = useFeed()
  const { role } = useTeam()
  const { customer } = useOrders()
  return (
    <>
      <Header
        title="Notifications"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page notifications-page">
        {customer && pushSupported && <PushChoice />}
        <NotificationCenter
          title="Notifications"
          items={items}
          categories={["vip", "promotion", "commande", "remboursement", "reservation", "fidelite", "carte_cadeau", "faveur", "sortie", "message", "annonce"]}
          emptyTitle="Rien pour le moment"
          emptyText="Le suivi de vos commandes, vos réservations, vos points et les nouvelles de VANORA arriveront ici."
          onOpen={(item) => {
            const feed = item as FeedItem
            if (feed.stored) {
              if (!feed.read) void (feed.target?.startsWith("vendeur:") ? readTeamInbox : readInbox)([feed.id])
            } else {
              markNotificationsRead()
            }
            openNotificationTarget(feed.target, go, openOrder, openProduct)
          }}
          onReadAll={() => {
            markNotificationsRead()
            if (customer) void readInbox(null)
            if (role === "vendeur") void readTeamInbox(null)
          }}
          onRemove={(item) =>
            void ((item as FeedItem).target?.startsWith("vendeur:") ? removeTeamNotification : removeFromInbox)(item.id)
          }
          footer={
            !customer && (
              <div className="nc-signin">
                <p>Avec un compte, vos notifications vous suivent sur tous vos appareils.</p>
                <Button variant="outline" onClick={() => go("auth")} icon="arrow">
                  Se connecter
                </Button>
              </div>
            )
          }
        />
      </main>
    </>
  )
}

function Preferences({ go }: { go: (s: Screen) => void }) {
  const { customer } = useOrders()
  const { settings } = useContent()
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <Header
        title="Mes données"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page preferences-page">
        <h1>Mes données</h1>
        {customer ? (
          <>
            <p>
              Vos coordonnées se modifient dans{" "}
              <button className="inline-link" onClick={() => go("profile")}>
                votre profil
              </button>
              .
            </p>
            <section className="danger-zone">
              <h2>Suppression du compte</h2>
              <p>
                Votre compte, vos points et vos récompenses seront supprimés définitivement. Vos commandes
                sont conservées pour nos obligations légales, sans lien avec votre compte. Vos cartes cadeaux
                restent utilisables avec leur code : notez-les avant de continuer.
              </p>
              <form
                className="form-section"
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (!window.confirm("Supprimer définitivement votre compte ?")) return
                  setBusy(true)
                  setError(null)
                  try {
                    await deleteAccount(password)
                    go("home")
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "La suppression a échoué.")
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                <label>
                  Votre mot de passe
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                {error && (
                  <p className="checkout-error" role="alert">
                    {error}
                  </p>
                )}
                <Button type="submit" variant="outline" disabled={busy}>
                  {busy ? "Suppression…" : "Supprimer mon compte"}
                </Button>
              </form>
            </section>
          </>
        ) : (
          <>
            <p>Connectez-vous pour modifier vos coordonnées ou supprimer votre compte.</p>
            <Button variant="outline" onClick={() => go("auth")}>
              Se connecter
            </Button>
            <p>
              Sans compte, écrivez à VANORA pour toute demande sur vos données
              {settings.email && (
                <>
                  {" : "}
                  <a className="inline-link" href={`mailto:${settings.email}`}>
                    {settings.email}
                  </a>
                </>
              )}
              .
            </p>
          </>
        )}
      </main>
    </>
  )
}

// Écran demandé par le dernier bouton touché : connexion ou inscription
let authStartMode: "login" | "signup" = "login"

function AuthScreen({ go }: { go: (s: Screen) => void }) {
  const { customer } = useOrders()
  const [mode, setMode] = useState<"login" | "signup" | "reset">(authStartMode)
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => {
    if (customer) go("account")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer])
  const switchMode = (next: typeof mode) => {
    setMode(next)
    setError(null)
    setMessage(null)
  }
  const titles = { login: "Connexion", signup: "Créer un compte", reset: "Mot de passe oublié" }
  return (
    <>
      <Header title={titles[mode]} onBack={() => go("account")} onNavigate={go} cart={false} />
      <main className="page auth-page">
        <form
          className="form-section"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError(null)
            setMessage(null)
            try {
              if (mode === "login") {
                await customerSignIn(email, password)
              } else if (mode === "signup") {
                const ready = await customerSignUp({ email, password, firstName, lastName })
                if (!ready) {
                  setMessage("Votre compte est créé. Confirmez-le avec le lien envoyé à votre adresse e-mail.")
                  setMode("login")
                }
              } else {
                await sendPasswordReset(email)
                setMessage("Si un compte existe, un e-mail vient de vous être envoyé pour choisir un nouveau mot de passe.")
              }
            } catch (err) {
              setError(err instanceof Error ? err.message : "Une erreur est survenue.")
            } finally {
              setBusy(false)
            }
          }}
        >
          <h1>{titles[mode]}</h1>
          {mode === "signup" && (
            <div className="two-cols">
              <label>
                Prénom
                <input required autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </label>
              <label>
                Nom
                <input required autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </label>
            </div>
          )}
          <label>
            E-mail
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {mode !== "reset" && (
            <label>
              Mot de passe
              <input
                type="password"
                required
                minLength={mode === "signup" ? 8 : undefined}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          {error && (
            <p className="checkout-error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <div className="inline-success">
              <Icon name="check" />
              <span>{message}</span>
            </div>
          )}
          <Button type="submit" disabled={busy} icon="arrow">
            {busy
              ? "Veuillez patienter…"
              : mode === "login"
                ? "Se connecter"
                : mode === "signup"
                  ? "Créer mon compte"
                  : "Recevoir le lien"}
          </Button>
          {mode === "signup" && (
            <p className="legal">
              Vos données servent à gérer votre compte et vos commandes :{" "}
              <a href="https://vanora-parfums.com/policies/privacy-policy" target="_blank" rel="noreferrer">
                politique de confidentialité
              </a>
              .
            </p>
          )}
        </form>
        <div className="auth-links">
          {mode !== "login" && (
            <button onClick={() => switchMode("login")}>J’ai déjà un compte</button>
          )}
          {mode !== "signup" && (
            <button onClick={() => switchMode("signup")}>Créer un compte</button>
          )}
          {mode === "login" && (
            <button onClick={() => switchMode("reset")}>Mot de passe oublié ?</button>
          )}
          {backendMode === "supabase" && mode !== "reset" && (
            <button onClick={enterDemo}>Essayer en démonstration</button>
          )}
        </div>
      </main>
    </>
  )
}

// Saisie d'un nouveau mot de passe : depuis le profil ou depuis le lien reçu par e-mail
function PasswordForm({ onDone }: { onDone?: () => void }) {
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  return (
    <form
      className="form-section"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError(null)
        setDone(false)
        try {
          await updatePassword(password)
          setPassword("")
          setDone(true)
          onDone?.()
        } catch (err) {
          setError(err instanceof Error ? err.message : "Le mot de passe n’a pas été changé.")
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2>Nouveau mot de passe</h2>
      <label>
        Mot de passe (8 caractères minimum)
        <input
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && (
        <p className="checkout-error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <div className="inline-success">
          <Icon name="check" />
          <span>Votre mot de passe a été changé.</span>
        </div>
      )}
      <Button type="submit" variant="outline" disabled={busy}>
        {busy ? "Enregistrement…" : "Changer le mot de passe"}
      </Button>
    </form>
  )
}

function Profile({ go }: { go: (s: Screen) => void }) {
  const { customer } = useOrders()
  const [profile, setProfile] = useState({
    firstName: customer?.firstName ?? "",
    lastName: customer?.lastName ?? "",
    phone: customer?.phone ?? "",
    address1: customer?.address1 ?? "",
    address2: customer?.address2 ?? "",
    zip: customer?.zip ?? "",
    city: customer?.city ?? "",
    countryCode: customer?.countryCode ?? "FR",
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const field = (key: keyof typeof profile, label: string, autoComplete?: string) => (
    <label>
      {label}
      <input
        autoComplete={autoComplete}
        value={profile[key]}
        onChange={(e) => {
          setSaved(false)
          setProfile((p) => ({ ...p, [key]: e.target.value }))
        }}
      />
    </label>
  )
  return (
    <>
      <Header title="Mon profil" onBack={() => go("account")} onNavigate={go} cart={false} />
      <main className="page profile-page">
        {!customer ? (
          <div className="orders-message">
            <p>Connectez-vous pour accéder à votre profil.</p>
            <Button onClick={() => go("auth")} icon="arrow">
              Se connecter
            </Button>
          </div>
        ) : (
          <>
            <p className="profile-email">{customer.email}</p>
            <form
              className="form-section"
              onSubmit={async (e) => {
                e.preventDefault()
                setBusy(true)
                setError(null)
                try {
                  await updateProfile(profile)
                  setSaved(true)
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Le profil n’a pas été enregistré.")
                } finally {
                  setBusy(false)
                }
              }}
            >
              <h2>Mes informations</h2>
              <div className="two-cols">
                {field("firstName", "Prénom", "given-name")}
                {field("lastName", "Nom", "family-name")}
              </div>
              {field("phone", "Téléphone", "tel")}
              <h2>Mon adresse de livraison</h2>
              {field("address1", "Adresse", "address-line1")}
              {field("address2", "Complément", "address-line2")}
              <div className="two-cols">
                {field("zip", "Code postal", "postal-code")}
                {field("city", "Ville", "address-level2")}
              </div>
              <label>
                Pays
                <select
                  value={profile.countryCode}
                  onChange={(e) => setProfile((p) => ({ ...p, countryCode: e.target.value }))}
                >
                  {shippingCountries.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {error && (
                <p className="checkout-error" role="alert">
                  {error}
                </p>
              )}
              {saved && (
                <div className="inline-success">
                  <Icon name="check" />
                  <span>Vos informations sont enregistrées.</span>
                </div>
              )}
              <Button type="submit" disabled={busy}>
                {busy ? "Enregistrement…" : "Enregistrer"}
              </Button>
            </form>
            <PasswordForm />
            <button
              className="account-logout"
              onClick={() => {
                void signOut()
                go("home")
              }}
            >
              Se déconnecter
            </button>
          </>
        )}
      </main>
    </>
  )
}

// Demande de remboursement : Vanora la reçoit dans ses notifications et dans ses commandes
function RefundRequest({ order }: { order: CustomerOrder }) {
  const { settings } = useContent()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mail = settings.email
    ? `mailto:${settings.email}?subject=${encodeURIComponent(`Demande de remboursement ${order.name}`)}&body=${encodeURIComponent(`Bonjour,\n\nJe souhaite demander l’annulation et le remboursement de ma commande ${order.name}.\n\nMerci.`)}`
    : null
  if (order.cancelledAt) return null
  if (!isOn(settings.feature_refunds) && !order.refundRequestedAt) return null
  if (order.refundRequestedAt) {
    return (
      <div className="refund-box">
        <div className="inline-success">
          <Icon name="check" />
          <span>Votre demande de remboursement a été transmise à VANORA.</span>
        </div>
        {mail && (
          <a className="order-status-link" href={mail}>
            Écrire à VANORA au sujet de cette demande
          </a>
        )}
      </div>
    )
  }
  return (
    <div className="refund-box">
      {error && (
        <p className="checkout-error" role="alert">
          {error}
        </p>
      )}
      <Button
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await askRefund(order)
          } catch (err) {
            setError(err instanceof Error ? err.message : "La demande n’a pas pu être envoyée.")
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? "Envoi…" : "Demander un remboursement"}
      </Button>
    </div>
  )
}

const bookingStatusLabels = {
  en_attente: "En attente de confirmation",
  confirmee: "Confirmée",
  annulee: "Annulée",
  honoree: "Réalisée",
  absent: "Absence",
}

function BookingActions({ booking }: { booking: import("./backend").MyBooking }) {
  const { slots } = useContent()
  const [moving, setMoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const open = booking.status === "en_attente" || booking.status === "confirmee"
  const deadline = new Date(booking.starts_at).getTime() - (booking.cancel_deadline_hours ?? 24) * 3600000
  if (!open || !booking.email) return null
  if (Date.now() >= deadline) {
    return <small className="booking-deadline">Le délai pour modifier ou annuler en ligne est passé.</small>
  }
  const others = slots.filter(
    (s) => s.experience_id === booking.experience_id && s.id !== booking.slot_id && s.remaining >= booking.participants,
  )
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      await refreshOrders()
      await refreshContent()
      setMoving(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Le changement a échoué.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="booking-actions">
      <small>
        Modifiable jusqu’au {slotLongDate(new Date(deadline).toISOString())} à {slotTime(new Date(deadline).toISOString())}
      </small>
      {moving ? (
        <div className="booking-move">
          {others.length === 0 && <p>Aucun autre créneau disponible pour le moment.</p>}
          {others.slice(0, 12).map((s) => (
            <button key={s.id} disabled={busy} onClick={() => void run(() => rescheduleBookingByClient(booking.code, booking.email!, s.id))}>
              {slotLongDate(s.starts_at)} à {slotTime(s.starts_at)}
            </button>
          ))}
          <button className="inline-link" onClick={() => setMoving(false)}>
            Garder mon créneau
          </button>
        </div>
      ) : (
        <div className="booking-buttons">
          <Button variant="outline" disabled={busy} onClick={() => setMoving(true)}>
            Déplacer
          </Button>
          <button
            className="inline-link"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Annuler cette réservation ?")) void run(() => cancelBookingByClient(booking.code, booking.email!))
            }}
          >
            Annuler la réservation
          </button>
        </div>
      )}
      {error && <p className="checkout-error">{error}</p>}
    </div>
  )
}

function Reservations({ go }: { go: (s: Screen) => void }) {
  const { bookings } = useOrders()
  const { settings } = useContent()
  const now = new Date().toISOString()
  return (
    <>
      <Header title="Mes réservations" onBack={() => go("account")} onNavigate={go} cart={false} />
      <main className="page bookings-page">
        {bookings.length === 0 && (
          <div className="orders-message">
            <p>Vous n’avez pas encore de réservation.</p>
            <Button onClick={() => go("experiences")} icon="arrow">
              Découvrir les expériences
            </Button>
          </div>
        )}
        {bookings.map((b) => (
          <article className="booking-card" key={b.code}>
            <span className="kicker">
              {b.status === "confirmee" && b.starts_at < now ? "Passée" : bookingStatusLabels[b.status]}
            </span>
            <h2>{b.title}</h2>
            <p>
              {slotLongDate(b.starts_at)} à {slotTime(b.starts_at)}
            </p>
            <p>
              {[
                `${b.participants} personne${b.participants > 1 ? "s" : ""}`,
                b.duration_min != null && `${b.duration_min} min`,
                b.location,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {b.payment_note && <p>{b.payment_note}</p>}
            <small>Réservation {b.code}</small>
            <BookingActions booking={b} />
          </article>
        ))}
        {bookings.length > 0 && (settings.email || settings.phone) && (
          <p className="booking-change">
            Pour déplacer ou annuler, contactez-nous :{" "}
            {settings.email && <a href={`mailto:${settings.email}`}>{settings.email}</a>}
            {settings.email && settings.phone && " · "}
            {settings.phone && <a href={`tel:${settings.phone}`}>{settings.phone}</a>}
          </p>
        )}
      </main>
    </>
  )
}

const FAVOR_MESSAGE =
  "Bonjour, voici les parfums que j’aimerais m’offrir. Préparez-vous prochainement des promotions sur ces parfums ? Un geste serait-il possible ? Merci !"

// Envoie les favoris à l'équipe Vanora, avec un message préparé que le client peut modifier
function FavorRequestBox({
  go,
  products,
}: {
  go: (s: Screen) => void
  products: { handle: string; title: string }[]
}) {
  const { customer } = useOrders()
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState(FAVOR_MESSAGE)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (sent) {
    return (
      <section className="favor-box">
        <div className="inline-success">
          <Icon name="check" />
          <span>Votre demande est partie chez VANORA. La réponse arrivera dans vos notifications.</span>
        </div>
      </section>
    )
  }
  return (
    <section className="favor-box">
      <h2>Demander une faveur</h2>
      <p>
        Envoyez {products.length > 1 ? `vos ${products.length} favoris` : "votre favori"} à l’équipe VANORA : elle peut vous
        répondre avec une promotion ou un geste.
      </p>
      {!customer ? (
        <Button
          variant="outline"
          icon="arrow"
          onClick={() => {
            authStartMode = "login"
            go("auth")
          }}
        >
          Se connecter pour demander
        </Button>
      ) : !open ? (
        <Button icon="arrow" onClick={() => setOpen(true)}>
          Demander une faveur
        </Button>
      ) : (
        <form
          className="form-section"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError(null)
            try {
              await sendFavorRequest(message, products)
              setSent(true)
            } catch (err) {
              setError(err instanceof Error ? err.message : "L’envoi a échoué.")
            } finally {
              setBusy(false)
            }
          }}
        >
          <label>
            Votre message
            <textarea rows={5} maxLength={1000} required value={message} onChange={(e) => setMessage(e.target.value)} />
          </label>
          {error && (
            <p className="checkout-error" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy} icon="arrow">
            {busy ? "Envoi…" : "Envoyer ma demande"}
          </Button>
        </form>
      )}
    </section>
  )
}

function Favorites({
  go,
  openProduct,
}: {
  go: (s: Screen) => void
  openProduct: OpenProduct
}) {
  const handles = useFavorites()
  const { settings } = useContent()
  const list = handles.flatMap((h) => {
    const product = productByHandle.get(h)
    return product ? [toCard(product)] : []
  })
  return (
    <>
      <Header
        title="Mes favoris"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page">
        {list.length === 0 ? (
          <div className="orders-message">
            <p>Touchez le cœur d’un parfum pour le retrouver ici.</p>
            <Button onClick={() => go("shop")} icon="arrow">
              Découvrir les parfums
            </Button>
          </div>
        ) : (
          <div className="product-grid">
            {list.map((p) => (
              <ProductCard key={p.handle} product={p} onClick={() => openProduct(p.handle)} />
            ))}
          </div>
        )}
        {list.length > 0 && isOn(settings.feature_favors) && (
          <FavorRequestBox go={go} products={list.map((p) => ({ handle: p.handle, title: `${p.brand} ${p.name}` }))} />
        )}
      </main>
    </>
  )
}

// Pages légales publiées sur la boutique Shopify : elles restent à jour sans republier l'app
const legalLinks = [
  ["Livraison", "/policies/shipping-policy"],
  ["Retours et remboursements", "/policies/refund-policy"],
  ["Conditions générales de vente", "/policies/terms-of-sale"],
  ["Conditions d’utilisation", "/policies/terms-of-service"],
  ["Politique de confidentialité", "/policies/privacy-policy"],
  ["Mentions légales", "/policies/legal-notice"],
  ["Renoncer au contrat", "/pages/renoncer-au-contrat-ici"],
  ["Médiation de la consommation", "/pages/mediation-de-la-consommation"],
]

function Contact({ go }: { go: (s: Screen) => void }) {
  const { settings } = useContent()
  return (
    <>
      <Header
        title="Aide et contact"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page contact-page">
        <h1>{settings.shop_name ?? "Nous contacter"}</h1>
        {settings.address && (
          <p className="contact-address">
            <Icon name="map" size={17} /> {settings.address}
          </p>
        )}
        {/* Trois gestes directs ; « Écrire » passe par la page contact du site tant que l'e-mail n'est pas saisi dans l'admin */}
        <div className="contact-actions">
          {settings.phone && (
            <a href={`tel:${settings.phone.replace(/\(0\)/g, "").replace(/[^+\d]/g, "")}`}>
              <span>
                <Icon name="phone" size={20} />
              </span>
              Appeler
            </a>
          )}
          {settings.address && (
            <a href={`https://maps.apple.com/?q=${encodeURIComponent(settings.address)}`} target="_blank" rel="noreferrer">
              <span>
                <Icon name="map" size={20} />
              </span>
              Itinéraire
            </a>
          )}
          <a
            href={settings.email ? `mailto:${settings.email}` : "https://vanora-parfums.com/pages/contact"}
            target={settings.email ? undefined : "_blank"}
            rel="noreferrer"
          >
            <span>
              <Icon name="mail" size={20} />
            </span>
            Écrire
          </a>
        </div>
        {(settings.opening_hours || settings.phone || settings.email) && (
          <div className="contact-card">
            {settings.opening_hours && (
              <div>
                <small>Horaires</small>
                <p className="contact-hours">{settings.opening_hours}</p>
              </div>
            )}
            {settings.phone && (
              <div>
                <small>Téléphone</small>
                <p>{settings.phone}</p>
              </div>
            )}
            {settings.email && (
              <div>
                <small>E-mail</small>
                <p>{settings.email}</p>
              </div>
            )}
          </div>
        )}
        <h2 className="contact-legal-title">Informations</h2>
        <div className="contact-links">
          {legalLinks.map(([label, path]) => (
            <a key={path} href={`https://vanora-parfums.com${path}`} target="_blank" rel="noreferrer">
              {label}
              <Icon name="chevron" size={15} />
            </a>
          ))}
        </div>
      </main>
    </>
  )
}

type NavState = {
  screen: Screen
  productHandle: string
  articleId: string
  collection: string
  query: string
  experienceId: string | null
  eventId: string | null
  createur: string
  orderId: string | null
  preset: ShopPreset | null
}
// Onglets de la barre du bas : y aller remet le fil d'Ariane à zéro
const ROOT_SCREENS: Screen[] = ["home", "shop", "journal", "account"]
// Écrans de fin de parcours : on n'y revient pas avec « retour »
const END_SCREENS: Screen[] = ["paid", "booking-confirmed", "admin", "seller", "onboarding"]

// Les carrousels avancent tout doucement tant qu'on ne les touche pas ; un toucher rend la main pour 6 s
function useAutoCarousels() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const SPEED = 24 // px par seconde
    const IDLE = 6000
    const stops: (() => void)[] = []
    const attached = new WeakSet<HTMLElement>()
    const attach = (list: HTMLElement) => {
      attached.add(list)
      list.classList.add("is-auto")
      const track = list.firstElementChild as HTMLElement | null
      if (!track) return
      // Décalage ajouté par l'animation, en plus du défilement du doigt
      let offset = 0
      let max = 0
      let dir = 1
      let speed = 0
      let last = 0
      let holdUntil = performance.now() + 1800
      let holding = false
      let raf = 0
      // Le décalage devient un vrai défilement : le doigt reprend exactement là où l'animation en est
      const fold = () => {
        speed = 0
        if (!offset) return
        const at = list.scrollLeft + offset
        offset = 0
        track.style.transform = ""
        list.scrollLeft = at
      }
      const tick = (t: number) => {
        raf = 0
        if (!list.isConnected) return
        const dt = last ? Math.min(t - last, 48) : 16
        last = t
        if (!holding && t > holdUntil && !document.hidden) {
          if (!offset) max = list.scrollWidth - list.clientWidth
          if (max > 8) {
            const pos = list.scrollLeft + offset
            // Départ progressif, et ralentissement à l'approche de chaque bout
            const left = Math.max(dir > 0 ? max - pos : pos, 0)
            const target = SPEED * Math.min(1, 0.08 + left / 60)
            speed += (target - speed) * Math.min(1, dt / 500)
            let next = pos + (dir * speed * dt) / 1000
            if (next >= max || next <= 0) {
              next = next >= max ? max : 0
              dir = next === max ? -1 : 1
              speed = 0
              holdUntil = t + 1400
            }
            offset = next - list.scrollLeft
            track.style.transform = `translate3d(${-offset}px, 0, 0)`
          }
        }
        raf = requestAnimationFrame(tick)
      }
      const run = () => {
        if (!raf) {
          last = 0
          raf = requestAnimationFrame(tick)
        }
      }
      const halt = () => {
        cancelAnimationFrame(raf)
        raf = 0
      }
      const grab = () => {
        holding = true
        fold()
      }
      const release = () => {
        holding = false
        holdUntil = performance.now() + IDLE
      }
      const wheel = () => {
        fold()
        holdUntil = performance.now() + IDLE
      }
      // Inertie après le doigt : on attend qu'elle soit finie
      const scrolled = () => {
        if (!offset) holdUntil = Math.max(holdUntil, performance.now() + 1400)
      }
      list.addEventListener("scroll", scrolled, { passive: true })
      list.addEventListener("touchstart", grab, { passive: true })
      list.addEventListener("pointerdown", grab)
      list.addEventListener("touchend", release)
      list.addEventListener("touchcancel", release)
      list.addEventListener("pointerup", release)
      list.addEventListener("pointercancel", release)
      list.addEventListener("wheel", wheel, { passive: true })
      const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? run() : halt()))
      seen.observe(list)
      stops.push(() => {
        halt()
        if (!list.isConnected) offset = 0
        seen.disconnect()
        list.removeEventListener("touchstart", grab)
        list.removeEventListener("pointerdown", grab)
        list.removeEventListener("touchend", release)
        list.removeEventListener("touchcancel", release)
        list.removeEventListener("pointerup", release)
        list.removeEventListener("pointercancel", release)
        list.removeEventListener("wheel", wheel)
        list.removeEventListener("scroll", scrolled)
        fold()
      })
    }
    let pending = 0
    const scan = () => {
      pending = 0
      document.querySelectorAll<HTMLElement>("main .createur-list").forEach((list) => {
        if (!attached.has(list)) attach(list)
      })
    }
    scan()
    const watcher = new MutationObserver(() => {
      if (!pending) pending = window.setTimeout(scan, 300)
    })
    const root = document.getElementById("root")
    if (root) watcher.observe(root, { childList: true, subtree: true })
    return () => {
      watcher.disconnect()
      clearTimeout(pending)
      stops.forEach((stop) => stop())
    }
  }, [])
}

function App() {
  // Réaffiche l'app quand Shopify a mis le catalogue à jour
  useCatalogueVersion()
  const { productOverrides, maisonOverrides, promotions, shopPromotions, visualOverrides, creatorOverrides: creatorRows } = useContent()
  const isVip = Boolean(useOrders().vip?.vip)
  // Carte du Cercle relue à chaque connexion ; à la déconnexion, les données privées sont vidées aussitôt, où que l'on soit
  const cercleEmail = useOrders().customer?.email
  useEffect(() => {
    clearCercle()
    if (cercleEmail) void refreshCercle()
    void refreshPublicVariants()
  }, [cercleEmail])
  // Appliqué pendant le rendu : les pages créateurs lisent ces retouches dès ce passage
  if (creatorOverrides !== creatorRows) setCreatorOverrides(creatorRows)
  const { settings: appSettings } = useContent()
  setNewBadgeDays(appSettings.new_badge_days)
  useEffect(() => {
    applyVisualOverrides(visualOverrides)
    setCatalogueOverrides(productOverrides, maisonOverrides, promotions, isVip, shopPromotions)
  }, [productOverrides, maisonOverrides, promotions, shopPromotions, visualOverrides, isVip])
  // « #inscription » dans l'adresse ouvre directement le parcours d'inscription
  const [screen, setScreen] = useState<Screen>(() =>
    window.location.hash === "#admin"
        ? "admin"
        : window.location.hash === "#inscription"
          ? "onboarding"
          : "home",
  )
  const { passwordRecovery, liveNotification, customer: account } = useOrders()
  const accountEmail = account?.email ?? null
  useEffect(() => {
    void startTeam(accountEmail)
  }, [accountEmail])
  const { live: newOrder } = useTeam()
  useEffect(() => {
    if (!newOrder) return
    const timer = window.setTimeout(dismissTeamLive, 8000)
    return () => clearTimeout(timer)
  }, [newOrder])
  // Le préloader (index.html) attend la première image de l'app avant de se retirer
  useEffect(() => {
    window.dispatchEvent(new Event("vanora:ready"))
  }, [])
  useAutoCarousels()
  useEffect(() => {
    if (!liveNotification) return
    const timer = window.setTimeout(dismissLiveNotification, 6000)
    return () => clearTimeout(timer)
  }, [liveNotification])
  const [experienceId, setExperienceId] = useState<string | null>(null)
  const [eventId, setEventId] = useState<string | null>(null)
  const [createur, setCreateur] = useState("")
  const [booking, setBooking] = useState<ConfirmedBooking | null>(null)
  const [orderId, setOrderId] = useState<string | null>(null)
  const [paidOrder, setPaidOrder] = useState<string | null>(null)
  useEffect(() => {
    if (screen !== "paid") setPaidOrder(null)
  }, [screen])
  const [productHandle, setProductHandle] = useState(
    () => featuredProducts()[0]?.handle ?? catalogue.products[0].handle,
  )
  const [collection, setCollection] = useState("nouveautes")
  const [articleId, setArticleId] = useState(() => journal[0]?.id ?? "")
  const [query, setQuery] = useState("")
  const [preset, setPreset] = useState<ShopPreset | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)

  // --- Navigation : chaque écran quitté est retenu avec sa position de défilement,
  // pour que « retour » ramène exactement là d'où l'on vient.
  const nav: NavState = { screen, productHandle, articleId, collection, query, experienceId, eventId, createur, orderId, preset }
  const navRef = useRef(nav)
  navRef.current = nav
  const trail = useRef<(NavState & { scrollY: number })[]>([])
  const returning = useRef(false)
  // Chaque onglet retrouve l'endroit où on l'a laissé
  const tabScroll = useRef<Partial<Record<Screen, number>>>({})
  const applyNav = (next: Partial<NavState>) => {
    if (next.screen !== undefined) setScreen(next.screen)
    if (next.productHandle !== undefined) setProductHandle(next.productHandle)
    if (next.articleId !== undefined) setArticleId(next.articleId)
    if (next.collection !== undefined) setCollection(next.collection)
    if (next.query !== undefined) setQuery(next.query)
    if (next.experienceId !== undefined) setExperienceId(next.experienceId)
    if (next.eventId !== undefined) setEventId(next.eventId)
    if (next.createur !== undefined) setCreateur(next.createur)
    if (next.orderId !== undefined) setOrderId(next.orderId)
    if (next.preset !== undefined) setPreset(next.preset)
  }
  const travel = (next: Partial<NavState> & { screen: Screen }) => {
    const from = navRef.current
    const target = { ...from, ...next }
    if ((Object.keys(target) as (keyof NavState)[]).every((k) => target[k] === from[k])) {
      window.scrollTo({ top: 0, behavior: "smooth" })
      return
    }
    const toRoot = ROOT_SCREENS.includes(next.screen)
    if (!returning.current) {
      if (toRoot || END_SCREENS.includes(next.screen)) trail.current = []
      else if (!END_SCREENS.includes(from.screen)) {
        trail.current.push({ ...from, scrollY: window.scrollY })
        if (trail.current.length > 40) trail.current.shift()
      }
    }
    const direction: NavDirection = returning.current
      ? "back"
      : toRoot && ROOT_SCREENS.includes(from.screen)
        ? "tab"
        : next.screen === "home"
          ? "back"
          : "forward"
    if (ROOT_SCREENS.includes(from.screen)) tabScroll.current[from.screen] = window.scrollY
    // Onglet rouvert tel quel : même position. Avec une nouvelle sélection (collection, recherche) : en haut
    const sameContent = Object.keys(next).length === 1
    const top = direction === "tab" && sameContent ? (tabScroll.current[next.screen] ?? 0) : 0
    screenTransition(
      direction,
      () => applyNav(next),
      () => window.scrollTo({ top, behavior: "instant" }),
      next.screen === "product" && next.productHandle
        ? { handle: next.productHandle, when: "leaving" }
        : undefined,
    )
  }
  const goBack = (fallback: () => void) => {
    const previous = trail.current.pop()
    if (previous) {
      const { scrollY, ...state } = previous
      const from = navRef.current
      screenTransition(
        "back",
        () => applyNav(state),
        () => window.scrollTo({ top: scrollY, behavior: "instant" }),
        from.screen === "product" ? { handle: from.productHandle, when: "arriving" } : undefined,
      )
      return
    }
    returning.current = true
    try {
      fallback()
    } finally {
      returning.current = false
    }
  }
  const go = (next: Screen) => travel({ screen: next })
  const openOrder = (id: string) => travel({ screen: "order", orderId: id })
  const openEvent = (id: string) => travel({ screen: "event", eventId: id })
  const openCreateur = (name: string) => travel({ screen: "createur", createur: name })
  const openProduct: OpenProduct = (handle) => travel({ screen: "product", productHandle: handle })
  // Une notification touchée depuis l'écran verrouillé ouvre la page dont elle parle
  const openPush = useRef<(target: string | null) => void>(() => undefined)
  openPush.current = (target) => (target ? openNotificationTarget(target, go, openOrder, openProduct) : go("notifications"))
  useEffect(() => void startPush((target) => openPush.current(target)), [])
  const openArticle = (id: string) => travel({ screen: "article", articleId: id })
  const chooseCollection = (handle: string) => {
    setCollection(handle)
    setQuery("")
    setPreset(null)
  }
  const submitSearch = (q: string) => travel({ screen: "shop", query: q, preset: null })
  const openCollection = (handle: string) => travel({ screen: "shop", collection: handle, query: "", preset: null })
  const openPreset = (next: ShopPreset) => travel({ screen: "shop", query: "", preset: next })

  // Bouton retour d'Android : ferme ce qui est ouvert, revient en arrière, puis quitte depuis l'accueil
  const hardwareBack = useRef(() => {})
  hardwareBack.current = () => {
    if (document.querySelector(".lightbox")) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
      return
    }
    if (searchOpen) {
      setSearchOpen(false)
      return
    }
    // Une fiche ouverte dans l'espace vendeur se ferme avant de quitter l'espace
    if (!window.dispatchEvent(new Event("vanora:back", { cancelable: true }))) return
    if (navRef.current.screen === "home" && trail.current.length === 0) {
      void NativeApp.exitApp()
      return
    }
    goBack(() => go("home"))
  }
  useEffect(() => {
    const listener = NativeApp.addListener("backButton", () => hardwareBack.current())
    const stops = [
      startReveals(),
      startOffscreenPause(),
      startEdgeBack(
        () =>
          !["home", "payment", "onboarding", "admin", "seller"].includes(navRef.current.screen) &&
          (trail.current.length > 0 || !ROOT_SCREENS.includes(navRef.current.screen)) &&
          !document.querySelector(".lightbox, .search-layer, .sheet-backdrop, .cc-sheet"),
        () => hardwareBack.current(),
      ),
    ]
    return () => {
      void listener.then((l) => l.remove())
      stops.forEach((stop) => stop())
    }
  }, [])
  const screens: Record<Screen, ReactNode> = {
    home: (
      <Home
        go={go}
        openEvent={openEvent}
        openProduct={openProduct}
        openCollection={openCollection}
        openPreset={openPreset}
      />
    ),
    shop: (
      <Shop
        go={go}
        openProduct={openProduct}
        collection={collection}
        setCollection={chooseCollection}
        query={query}
        preset={preset}
        setPreset={setPreset}
      />
    ),
    product: (
      <Product
        key={productHandle}
        go={go}
        product={productByHandle.get(productHandle)!}
        openProduct={openProduct}
        openCollection={openCollection}
      />
    ),
    cart: (
      <Cart
        go={go}
        openProduct={openProduct}
        onPaid={(order) => {
          // Le client est peut-être déjà parti ailleurs : on ne le dérange pas
          if (navRef.current.screen !== "cart") return
          setPaidOrder(order)
          go("paid")
        }}
      />
    ),
    payment: <Payment go={go} />,
    paid: <Paid go={go} order={paidOrder} />,
    orders: <Orders go={go} openOrder={openOrder} />,
    order: <Order go={go} orderId={orderId} />,
    experiences: <Experiences
        go={go}
        openExperience={(id) => travel({ screen: "booking", experienceId: id })}
      />,
    booking: <Booking
        go={go}
        experienceId={experienceId}
        onBooked={(b) => {
          setBooking(b)
          go("booking-confirmed")
        }}
      />,
    "booking-confirmed": <BookingConfirmed go={go} booking={booking} />,
    journal: <Journal go={go} openArticle={openArticle} />,
    article: journal.some((a) => a.id === articleId) ? (
      <Article
        key={articleId}
        go={go}
        article={journal.find((a) => a.id === articleId)!}
        openArticle={openArticle}
        openProduct={openProduct}
        openCollection={openCollection}
      />
    ) : (
      <Journal go={go} openArticle={openArticle} />
    ),
    launch: <Launch go={go} openProduct={openProduct} />,
    account: <Account go={go} openOrder={openOrder} />,
    onboarding: <Onboarding go={go} />,
    loyalty: <Loyalty go={go} />,
    vip: <Vip go={go} openEvent={openEvent} openProduct={openProduct} />,
    event: <EventPage go={go} eventId={eventId} />,
    tickets: <Tickets go={go} openEvent={openEvent} />,
    createurs: <CreateursPage go={go} openCreateur={openCreateur} />,
    createur: fichesCreateurs().some((f) => f.name === createur) ? (
      <CreateurPage key={createur} go={go} name={createur} openProduct={openProduct} openCollection={openCollection} />
    ) : (
      <CreateursPage go={go} openCreateur={openCreateur} />
    ),
    gift: <Gift go={go} />,
    discovery: <Discovery go={go} />,
    ai: <AIAdvisor go={go} openProduct={openProduct} />,
    notifications: <Notifications go={go} openOrder={openOrder} openProduct={openProduct} />,
    preferences: <Preferences go={go} />,
    contact: <Contact go={go} />,
    auth: <AuthScreen go={go} />,
    profile: <Profile go={go} />,
    bookings: <Reservations go={go} />,
    favorites: <Favorites go={go} openProduct={openProduct} />,
    seller: <Seller onExit={() => go("account")} />,
    admin: (
      <Admin
        onExit={() => {
          history.replaceState(null, "", location.pathname)
          go("home")
        }}
      />
    ),
  }
  // La barre du bas reste sur toutes les pages, sauf l'accueil de premier lancement, l'administration
  // et le paiement sécurisé, qui garde tout l'écran jusqu'à la fin
  const noNav: Screen[] = ["onboarding", "payment", "admin", "seller"]
  return (
    <SearchContext.Provider value={() => setSearchOpen(true)}>
      <NavContext.Provider value={goBack}>
      <CreateurContext.Provider value={openCreateur}>
      <div className={screen === "admin" ? "app admin-mode" : screen === "seller" ? "app seller-mode" : noNav.includes(screen) ? "app" : "app has-nav"}>
        <StoneFilters />
        {passwordRecovery ? (
          <>
            <Header title="Nouveau mot de passe" onNavigate={go} cart={false} />
            <main className="page">
              <PasswordForm />
            </main>
          </>
        ) : (
          screens[screen]
        )}
        {!noNav.includes(screen) && (
          <BottomNav current={screen} onNavigate={go} />
        )}
        {demoMode && (
          <button className="demo-pill" onClick={exitDemo}>
            Démonstration · <u>Quitter</u>
          </button>
        )}
        {newOrder && (
          <NotificationToast
            key={newOrder.id}
            category="commande"
            title={newOrder.title}
            body={newOrder.body}
            onClose={dismissTeamLive}
            onOpen={() => {
              dismissTeamLive()
              void readTeamInbox([newOrder.id])
              openNotificationTarget(newOrder.target, go, openOrder, openProduct)
            }}
          />
        )}
        {!newOrder && liveNotification && screen !== "admin" && screen !== "notifications" && (
          <NotificationToast
            category={liveNotification.category}
            title={liveNotification.title}
            body={liveNotification.body}
            onClose={dismissLiveNotification}
            onOpen={() => {
              dismissLiveNotification()
              go("notifications")
            }}
          />
        )}
        {searchOpen && (
          <SearchSheet
            onClose={() => setSearchOpen(false)}
            onSubmit={submitSearch}
            openProduct={openProduct}
            openCollection={openCollection}
          />
        )}
      </div>
      </CreateurContext.Provider>
      </NavContext.Provider>
    </SearchContext.Provider>
  )
}

export default App
