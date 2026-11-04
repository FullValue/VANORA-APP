import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"

type Screen = "onboarding" | "home" | "shop" | "product" | "article" | "discovery" | "cart" | "checkout" | "order" | "experiences" | "booking" | "booking-confirmed" | "journal" | "launch" | "account" | "loyalty" | "vip" | "gift" | "ai" | "notifications" | "preferences" | "admin"

type IconName = "home" | "bag" | "spark" | "journal" | "user" | "search" | "bell" | "arrow" | "back" | "heart" | "plus" | "minus" | "calendar" | "check" | "close" | "filter" | "gift" | "star" | "clock" | "map" | "chevron" | "scan" | "settings"

// Export Shopify VANORA du 29/10/2026 (instantané : prix et stocks à resynchroniser)
import catalogue from "./data/catalogue.json"
// Visuels du thème : photos éditoriales, pyramides Atelier Materi, films des maisons
import visuels from "./data/visuels.json"
import {
  journal,
  journalCategories,
  type JournalArticle,
  type JournalCategory,
} from "./data/journal"

type CatalogueProduct = typeof catalogue.products[number]

const photos = {
  hero: catalogue.hero ?? "/vanora/editorial/magistral-hero.jpg",
  perfume: "/vanora/editorial/magistral-golden-boa.jpg",
  perfumeAlt: "/vanora/editorial/magistral-black-sativa.jpg",
  editorial: "/vanora/editorial/magistral-sweet-venin.jpg",
  stone: "/vanora/editorial/gift-marble.jpg",
}

const productByHandle = new Map(catalogue.products.map((p) => [p.handle, p]))

// Ouvre la recherche depuis n'importe quel en-tête
const SearchContext = createContext<() => void>(() => {})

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
    .map((h) => productByHandle.get(h))
    .filter((p): p is CatalogueProduct => Boolean(p))
}

function euro(value: number) {
  return value.toLocaleString("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: value % 1 ? 2 : 0,
  })
}

const newHandles = new Set(
  catalogue.collections.find((c) => c.handle === "nouveautes")?.products,
)

function toCard(p: CatalogueProduct) {
  return {
    handle: p.handle,
    brand: p.brand,
    name: p.name,
    price: `${p.fromPrice ? "Dès " : ""}${euro(p.price)}`,
    image: p.images[0],
    tag: !p.available ? "Épuisé" : newHandles.has(p.handle) ? "Nouveau" : "",
  }
}

const navItems: { screen: Screen, label: string, icon: IconName }[] = [
  { screen: "home", label: "Accueil", icon: "home" },
  { screen: "shop", label: "Boutique", icon: "bag" },
  { screen: "journal", label: "Journal", icon: "journal" },
  { screen: "account", label: "Mon compte", icon: "user" },
]

const products = productsIn("nouveautes")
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

function Icon({ name, size = 20 }: { name: IconName, size?: number }) {
  const paths: Record<IconName, ReactNode> = {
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
}: {
  children: ReactNode
  onClick?: () => void
  variant?: "dark" | "light" | "outline" | "bronze"
  disabled?: boolean
  icon?: IconName
  className?: string
}) {
  return (
    <button
      type="button"
      className={`button button-${variant} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      <span>{children}</span>
      {icon && <Icon name={icon} />}
    </button>
  )
}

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
      {badge && <span className="badge">{badge}</span>}
    </button>
  )
}

function Header({
  title,
  onBack,
  onNavigate,
  cart = true,
}: {
  title?: string
  onBack?: () => void
  onNavigate: (s: Screen) => void
  cart?: boolean
}) {
  const openSearch = useContext(SearchContext)
  return (
    <header className="header">
      {onBack ? (
        <IconButton icon="back" label="Retour" onClick={onBack} />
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
            badge="2"
          />
        )}
        {cart && (
          <IconButton
            icon="bag"
            label="Panier"
            onClick={() => onNavigate("cart")}
            badge="2"
          />
        )}
      </div>
    </header>
  )
}

function SectionTitle({
  eyebrow,
  title,
  action,
  onAction,
}: {
  eyebrow?: string
  title: string
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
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

function ProductCard({
  product,
  onClick,
}: {
  product: typeof products[number]
  onClick: () => void
}) {
  return (
    <article className="product-card" onClick={onClick}>
      <div className="product-image">
        <img
          src={product.image}
          alt={`${product.brand} — ${product.name}`}
          loading="lazy"
        />
        {product.tag && <span className="chip">{product.tag}</span>}
        <IconButton icon="heart" label="Ajouter aux favoris" />
      </div>
      <div className="product-meta">
        <div>
          <span className="brand">{product.brand}</span>
          <h3>{product.name}</h3>
        </div>
        <strong>{product.price}</strong>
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
  const active =
    current === "product" || current === "discovery"
      ? "shop"
      : current === "booking" || current === "booking-confirmed"
        ? "experiences"
        : current === "launch" || current === "article"
          ? "journal"
          : ["loyalty", "vip", "gift", "notifications", "preferences"].includes(
                current,
              )
            ? "account"
            : current
  return (
    <nav className="bottom-nav" aria-label="Navigation principale">
      {/* Fond de la barre : bande blanche et bosse arrondie autour du bouton central */}
      <div className="nav-surface" aria-hidden="true">
        <svg className="nav-bump" viewBox="0 0 120 100">
          <path d="M0 50C14 50 20 48 24.9 42A36 36 0 0 1 95.1 42C100 48 106 50 120 50V100H0Z" />
        </svg>
      </div>
      {navItems.map((item, i) => (
        <Fragment key={item.screen}>
          {i ===
            2 && // Conseiller olfactif au centre : monogramme gravé dans le travertin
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
              if (active === item.screen)
                window.scrollTo({ top: 0, behavior: "smooth" })
              else onNavigate(item.screen)
            }}
          >
            <span className="nav-icon">
              {item.screen === "account" ? (
                <span className="nav-avatar">CM</span>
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
              {item.screen === "shop" && (
                <i className="nav-dot" aria-label="2 articles au panier" />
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

// Bandeau « Nos maisons d'exception » du site (sections/vanora-brands.liquid)
function EngravedMaisons({ open }: { open: (handle: string) => void }) {
  const maisons = catalogue.maisons.filter((m) => m.logo)
  return (
    <section className="vbr">
      <h2 className="vbr__title">Nos maisons d’exception</h2>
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

function Maisons({ open }: { open: (handle: string) => void }) {
  return (
    <div className="horizontal-list maison-list">
      {catalogue.maisons.map((m) => (
        <article
          className="maison-card"
          key={m.handle}
          onClick={() => open(m.handle)}
        >
          {m.image && <img src={m.image} alt="" loading="lazy" />}
          <div>
            {m.logo && <img className="maison-logo" src={m.logo} alt="" />}
            <p>
              <b>{m.title}</b>
              <span>{m.count} créations</span>
            </p>
          </div>
        </article>
      ))}
    </div>
  )
}

function Home({
  go,
  openProduct,
  openCollection,
  openArticle,
}: {
  go: (s: Screen) => void
  openProduct: OpenProduct
  openCollection: (handle: string) => void
  openArticle: (id: string) => void
}) {
  const openSearch = useContext(SearchContext)
  return (
    <>
      <main>
        <section className="home-top">
          <img className="home-top-photo" src={photos.hero} alt="" />
          <header className="home-top-bar">
            <button className="wordmark" onClick={() => go("home")}>
              <img src="/vanora/logo-wordmark.png" alt="VANORA" />
            </button>
            <div className="home-top-actions">
              <IconButton
                icon="search"
                label="Rechercher"
                onClick={openSearch}
              />
              <IconButton
                icon="bell"
                label="Notifications"
                onClick={() => go("notifications")}
                badge="2"
              />
              <IconButton
                icon="bag"
                label="Panier"
                onClick={() => go("cart")}
                badge="2"
              />
            </div>
          </header>
          <div className="home-top-copy">
            <h1>Bonjour Camille.</h1>
            <p>Votre signature vous attend.</p>
          </div>
          <button className="home-member-card" onClick={() => go("loyalty")}>
            <img className="engraved-logo" src="/vanora/logo-mark.png" alt="" />
            <span className="home-member-copy">
              <small>CARTE MEMBRE · CAMILLE MARTIN</small>
              <b>420 points</b>
              <span className="home-member-progress">
                <i style={{ width: "84%" }} />
              </span>
              <small>80 points avant votre prochaine récompense</small>
            </span>
            <Icon name="arrow" size={18} />
          </button>
          <div className="home-top-tiles">
            <button onClick={() => go("shop")}>
              <Icon name="bag" size={20} />
              <span>Explorer les parfums</span>
            </button>
            <button onClick={() => go("discovery")}>
              <Icon name="spark" size={20} />
              <span>Composer mon coffret</span>
            </button>
          </div>
        </section>
        <section className="section">
          <SectionTitle
            eyebrow="À DÉCOUVRIR"
            title="Nouveautés"
            action="Tout voir"
            onAction={() => go("shop")}
          />
          <div className="horizontal-list">
            {products.map((p) => (
              <ProductCard
                key={p.handle}
                product={p}
                onClick={() => openProduct(p.handle)}
              />
            ))}
          </div>
        </section>
        <EngravedMaisons open={openCollection} />
        <section className="section">
          <SectionTitle
            eyebrow="NOS MAISONS"
            title="Des créateurs singuliers"
          />
          <Maisons open={openCollection} />
        </section>
        <section className="home-bento">
          <button
            className="bento-tile bento-kit"
            onClick={() => go("discovery")}
          >
            <span className="eyebrow">SUR MESURE</span>
            <h2>Composer mon Discovery Set</h2>
            <span className="bento-vials" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((x) => (
                <i key={x} />
              ))}
            </span>
            <span className="bento-foot">
              5 échantillons <Icon name="arrow" size={15} />
            </span>
          </button>
          <button className="bento-tile bento-gift" onClick={() => go("gift")}>
            <span className="eyebrow">À OFFRIR</span>
            <h2>La carte cadeau VANORA</h2>
            <span className="bento-gift-card" aria-hidden="true">
              <img src="/vanora/logo-wordmark.png" alt="" />
              <small>PARFUMS D’EXCEPTION</small>
            </span>
            <span className="bento-foot">
              Dès €50 <Icon name="arrow" size={15} />
            </span>
          </button>
          <button className="bento-advisor" onClick={() => go("ai")}>
            <span className="bento-advisor-stone">
              <img
                className="engraved-logo"
                src="/vanora/logo-mark.png"
                alt=""
              />
            </span>
            <span className="bento-advisor-copy">
              <b>Quel parfum vous ressemble ?</b>
              <small>Votre conseiller olfactif vous guide</small>
            </span>
            <Icon name="arrow" size={17} />
          </button>
        </section>
        <section className="section">
          <SectionTitle
            eyebrow="LA GALERIE VANORA"
            title="Vivre le parfum autrement"
          />
          <article className="editorial-card" onClick={() => go("experiences")}>
            <video
              src="/vanora/editorial/magistral-hero.mp4"
              poster="/vanora/editorial/magistral-hero.jpg"
              autoPlay
              muted
              loop
              playsInline
            />
            <div>
              <span className="eyebrow">IMMERSION OLFACTIVE</span>
              <h2>Un voyage privé au cœur des matières</h2>
              <p>90 min · Paris 2e · Dès 45 €*</p>
              <Button variant="light" icon="arrow">
                Réserver
              </Button>
            </div>
          </article>
        </section>
        <section className="section home-journal">
          <SectionTitle
            eyebrow="LE JOURNAL"
            title="Le Journal des matières"
            action="Tout lire"
            onAction={() => go("journal")}
          />
          <JournalFeature article={journal[0]} onOpen={openArticle} />
          <div className="horizontal-list matiere-list">
            {journal
              .filter((a) => a.category === "matieres")
              .map((a) => (
                <MatiereCard key={a.id} article={a} onOpen={openArticle} />
              ))}
          </div>
        </section>
      </main>
    </>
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
  if (insert.kind === "kit")
    return (
      <article
        className="shop-insert insert-kit"
        onClick={() => go("discovery")}
      >
        <div className="insert-copy">
          <span className="eyebrow">KIT DÉCOUVERTE</span>
          <h2>Composez votre kit découverte</h2>
          <p>5 échantillons de votre choix, à vivre chez vous.</p>
          <span className="insert-link">
            Composer <Icon name="arrow" size={15} />
          </span>
        </div>
        <div className="insert-vials" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((x) => (
            <i key={x} />
          ))}
        </div>
      </article>
    )
  if (insert.kind === "gift")
    return (
      <article className="shop-insert insert-gift" onClick={() => go("gift")}>
        <div className="insert-copy">
          <span className="eyebrow">L’ART D’OFFRIR</span>
          <h2>Offrez une carte cadeau</h2>
          <span className="insert-link">
            Choisir un montant <Icon name="arrow" size={15} />
          </span>
        </div>
        <div className="insert-gift-card" aria-hidden="true">
          <span>CARTE CADEAU</span>
          <img src="/vanora/logo-wordmark.png" alt="" />
          <small>PARFUMS D’EXCEPTION</small>
        </div>
      </article>
    )
  if (insert.kind === "experience")
    return (
      <article
        className="shop-insert insert-photo"
        onClick={() => go("experiences")}
      >
        <img src={photos.hero} alt="" loading="lazy" />
        <div className="insert-copy">
          <span className="eyebrow">EXPÉRIENCE EN BOUTIQUE</span>
          <h2>Venez sentir, prendre le temps, choisir</h2>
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
          <span className="eyebrow">LE FILM DE LA MAISON</span>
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
        <span className="eyebrow">
          {insert.label.toUpperCase()} · {insert.product.brand.toUpperCase()}
        </span>
        <h2>{insert.product.name}</h2>
        <span className="insert-link">
          {toCard(insert.product).price} <Icon name="arrow" size={15} />
        </span>
      </div>
    </article>
  )
}

const popularSearches = [
  "Oud",
  "Vanille",
  "Rose",
  "Santal",
  "Fleur d’oranger",
  "Musc",
  "Ambre",
  "Safran",
]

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
                <h3>Recherches populaires</h3>
                <div className="search-chips">
                  {popularSearches.map((x) => (
                    <button key={x} onClick={() => submit(x)}>
                      {x}
                    </button>
                  ))}
                </div>
              </section>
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
                        <img src={m.logo!} alt="" />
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
                    <small>MAISON</small>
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
                    <small>{p.brand.toUpperCase()}</small>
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

function Shop({
  go,
  openProduct,
  collection,
  setCollection,
  query,
}: {
  go: (s: Screen) => void
  openProduct: OpenProduct
  collection: string
  setCollection: (handle: string) => void
  query: string
}) {
  const openSearch = useContext(SearchContext)
  const [filter, setFilter] = useState(false)
  const [limit, setLimit] = useState(24)
  const list = query ? searchProducts(query) : productsIn(collection)
  const inserts = query ? [] : shopInserts(collection, list)
  const current = query
    ? undefined
    : catalogue.collections.find((c) => c.handle === collection)
  const categories =
    query || shopCategories.some((c) => c.handle === collection)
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
          <span className="eyebrow">
            {query ? "VOTRE RECHERCHE" : "LA SÉLECTION VANORA"}
          </span>
          <h1>{query ? `« ${query} »` : (current?.title ?? "La boutique")}</h1>
          <p>
            {query
              ? `${list.length} parfum${list.length > 1 ? "s" : ""} correspond${
                  list.length > 1 ? "ent" : ""
                } à votre recherche.`
              : current?.description ||
                "Des fragrances choisies pour leur écriture, leur matière et leur émotion."}
          </p>
        </div>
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
                !query && c.handle === collection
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
        <article className="discovery-banner" onClick={() => go("discovery")}>
          <div>
            <span className="eyebrow">À COMPOSER</span>
            <h2>Votre coffret découverte</h2>
            <p>5 échantillons · 25 €*</p>
          </div>
          <div className="vial-row">
            {[1, 2, 3, 4, 5].map((x) => (
              <i key={x} />
            ))}
          </div>
          <Icon name="arrow" />
        </article>
        <div className="catalog-toolbar">
          <span>
            {list.length} référence{list.length > 1 ? "s" : ""}
          </span>
          <button onClick={() => setFilter(true)}>
            <Icon name="filter" size={18} /> Filtrer
          </button>
        </div>
        <div className="product-grid">
          {list.slice(0, limit).map((p, i) => {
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
        {limit < list.length && (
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
        <section className="section shop-maisons">
          <SectionTitle eyebrow="PAR MAISON" title="Nos maisons" />
          <Maisons open={choose} />
        </section>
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
              {[
                "Famille olfactive",
                "Notes",
                "Prix",
                "Format et contenance",
                "Concentration",
                "Disponibilité",
              ].map((x, i) => (
                <button className="filter-row" key={x}>
                  <span>{x}</span>
                  {i === 0 && <span className="selected-filter">Boisé</span>}
                  <Icon name="chevron" size={17} />
                </button>
              ))}
              <div className="sheet-actions">
                <button onClick={() => setFilter(false)} className="reset">
                  Réinitialiser
                </button>
                <Button onClick={() => setFilter(false)}>
                  Afficher 18 résultats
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
    .map((t) => ({ ...t, notes: t.notes.filter((n) => n.trim().length > 1) }))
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
      <span className="eyebrow">LA PYRAMIDE OLFACTIVE</span>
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
  const firstAvailable = product.variants.findIndex((v) => v.available)
  const [variantIndex, setVariantIndex] = useState(Math.max(firstAvailable, 0))
  const [slide, setSlide] = useState(0)
  const [added, setAdded] = useState(false)
  const variant = product.variants[variantIndex]
  const facts = [
    product.perfumer && ["Parfumeur", product.perfumer],
    product.gender && ["Genre", product.gender],
    product.seasons.length > 0 && ["Saisons", product.seasons.join(", ")],
  ].filter(Boolean) as [string, string][]
  const maison = catalogue.maisons.find((m) =>
    product.collections.includes(m.handle),
  )
  const sameHouse = catalogue.products
    .filter((p) => p.brand === product.brand && p.handle !== product.handle)
    .sort((a, b) => Number(b.available) - Number(a.available))
    .slice(0, 10)
  return (
    <>
      <Header title="Détail" onBack={() => go("shop")} onNavigate={go} />
      <main className="product-page">
        <div className="product-gallery">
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
              <img
                key={src}
                src={src}
                alt={`${product.brand} — ${product.name}, visuel ${i + 1}`}
              />
            ))}
          </div>
          <div className="gallery-actions">
            <span>
              {slide + 1} / {product.images.length}
            </span>
            <IconButton icon="heart" label="Ajouter aux favoris" />
          </div>
        </div>
        <section className="product-info">
          <span className="brand">{product.brand}</span>
          <h1>{product.name}</h1>
          <p className="subline">
            {[product.type, product.family].filter(Boolean).join(" · ")}
          </p>
          <strong className="price">
            {euro(variant.price)} TTC
            {variant.compareAt && (
              <s className="compare-at">{euro(variant.compareAt)}</s>
            )}
          </strong>
          <div className="option-block">
            <div className="option-label">
              <b>Contenance</b>
              <span>{variant.available ? "En stock" : "Épuisé"}</span>
            </div>
            <div className="choice-row">
              {product.variants.map((v, i) => (
                <button
                  key={v.label}
                  className={i === variantIndex ? "choice selected" : "choice"}
                  onClick={() => setVariantIndex(i)}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          {product.description && (
            <p className="description">{product.description}</p>
          )}
          <OlfactoryPyramid product={product} />
          {facts.length > 0 && (
            <dl className="product-facts">
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <button className="detail-row">
            <span>Description & composition</span>
            <Icon name="plus" />
          </button>
          <button className="detail-row">
            <span>Conseils VANORA</span>
            <Icon name="plus" />
          </button>
          <button className="detail-row">
            <span>Informations & précautions</span>
            <Icon name="plus" />
          </button>
          <article className="sample-callout">
            <div>
              <Icon name="spark" />
              <div>
                <b>Envie de le découvrir d’abord ?</b>
                <p>Ajoutez l’échantillon à votre Discovery Set.</p>
              </div>
            </div>
            <button onClick={() => go("discovery")}>Composer</button>
          </article>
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
              eyebrow={`LA MAISON ${product.brand.toUpperCase()}`}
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
        <div className="sticky-buy">
          <div>
            <span>{variant.label}</span>
            <strong>{euro(variant.price)}</strong>
          </div>
          <Button
            disabled={!variant.available}
            onClick={() => {
              setAdded(true)
              setTimeout(() => setAdded(false), 1600)
            }}
            icon={added ? "check" : "bag"}
          >
            {!variant.available
              ? "Épuisé"
              : added
                ? "Ajouté au panier"
                : "Ajouter au panier"}
          </Button>
        </div>
      </main>
    </>
  )
}

function Discovery({ go }: { go: (s: Screen) => void }) {
  const [selected, setSelected] = useState<number[]>([0, 1])
  const toggle = (i: number) =>
    setSelected((s) =>
      s.includes(i) ? s.filter((x) => x !== i) : s.length < 5 ? [...s, i] : s,
    )
  const samples = products
  return (
    <>
      <Header
        title="Discovery Set"
        onBack={() => go("shop")}
        onNavigate={go}
        cart={false}
      />
      <main className="page discovery-page">
        <div className="page-intro compact">
          <span className="eyebrow">ÉTAPE 2 SUR 3</span>
          <h1>Composez votre coffret</h1>
          <p>Sélectionnez 5 échantillons de 1,5 ml.</p>
        </div>
        <div className="progress-block">
          <div className="progress-copy">
            <strong>{selected.length} sur 5</strong>
            <span>
              {selected.length === 5
                ? "Votre coffret est complet"
                : `${5 - selected.length} emplacement${
                    5 - selected.length > 1 ? "s" : ""
                  } restant${5 - selected.length > 1 ? "s" : ""}`}
            </span>
          </div>
          <div className="progress-track">
            <i style={{ width: `${selected.length * 20}%` }} />
          </div>
        </div>
        <div className="sample-tray">
          {[0, 1, 2, 3, 4].map((x) => (
            <div
              key={x}
              className={
                selected[x] !== undefined ? "tray-slot filled" : "tray-slot"
              }
            >
              {selected[x] !== undefined ? (
                <>
                  <i />
                  <span>{selected[x] + 1}</span>
                </>
              ) : (
                <Icon name="plus" size={15} />
              )}
            </div>
          ))}
        </div>
        <div className="search-bar">
          <Icon name="search" />
          <span>Rechercher une fragrance ou une note</span>
          <Icon name="filter" />
        </div>
        <div className="sample-list">
          {samples.map((p, i) => (
            <article
              className={selected.includes(i) ? "sample selected" : "sample"}
              key={i}
              onClick={() => toggle(i)}
            >
              <img src={p.image} alt="" />
              <div>
                <span>{p.brand}</span>
                <h3>{p.name}</h3>
                <p>1,5 ml · Sans supplément</p>
              </div>
              <button aria-label={selected.includes(i) ? "Retirer" : "Ajouter"}>
                <Icon name={selected.includes(i) ? "check" : "plus"} />
              </button>
            </article>
          ))}
        </div>
        <div className="sticky-buy discovery-buy">
          <div>
            <span>Coffret 5 × 1,5 ml*</span>
            <strong>25 €</strong>
          </div>
          <Button disabled={selected.length !== 5} onClick={() => go("cart")}>
            Vérifier ma sélection
          </Button>
        </div>
      </main>
    </>
  )
}

function Cart({ go }: { go: (s: Screen) => void }) {
  const [qty, setQty] = useState(1)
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
          <span>2 articles</span>
        </div>
        <article className="cart-item">
          <img src={photos.perfume} alt="" />
          <div>
            <span className="brand">MAISON VIOLET</span>
            <h3>Un Air d’Apogée</h3>
            <p>50 ml · Eau de parfum</p>
            <div className="quantity">
              <button onClick={() => setQty(Math.max(1, qty - 1))}>
                <Icon name="minus" />
              </button>
              <span>{qty}</span>
              <button onClick={() => setQty(qty + 1)}>
                <Icon name="plus" />
              </button>
            </div>
          </div>
          <strong>{145 * qty} €</strong>
        </article>
        <article className="cart-item set-item">
          <div className="mini-tray">
            {[1, 2, 3, 4, 5].map((x) => (
              <i key={x} />
            ))}
          </div>
          <div>
            <span className="brand">VANORA</span>
            <h3>Discovery Set</h3>
            <p>5 × 1,5 ml · Composition complète</p>
            <button className="underlined" onClick={() => go("discovery")}>
              Voir la composition
            </button>
          </div>
          <strong>25 €</strong>
        </article>
        <div className="cart-options">
          <button>
            <span>
              <Icon name="gift" /> Code promotionnel
            </span>
            <Icon name="plus" />
          </button>
          <button>
            <span>
              <Icon name="gift" /> Utiliser une carte cadeau
            </span>
            <Icon name="plus" />
          </button>
          <button onClick={() => go("loyalty")}>
            <span>
              <Icon name="star" /> Appliquer une récompense
            </span>
            <span className="bronze">Disponible</span>
          </button>
        </div>
        <div className="summary">
          <div>
            <span>Sous-total</span>
            <b>{170 + (qty - 1) * 145} €</b>
          </div>
          <div>
            <span>Livraison</span>
            <span>Calculée à l’étape suivante</span>
          </div>
          <div className="total">
            <span>Total TTC</span>
            <strong>{170 + (qty - 1) * 145} €</strong>
          </div>
        </div>
        <div className="checkout-actions">
          <Button onClick={() => go("checkout")} icon="arrow">
            Continuer vers le paiement
          </Button>
          <p>Paiement sécurisé · Vous pourrez continuer en invité.</p>
        </div>
      </main>
    </>
  )
}

function Checkout({ go }: { go: (s: Screen) => void }) {
  const [step, setStep] = useState(1)
  return (
    <>
      <Header
        title="Paiement sécurisé"
        onBack={() => go("cart")}
        onNavigate={go}
        cart={false}
      />
      <main className="page checkout-page">
        <div className="checkout-brand">
          <span>VANORA</span>
          <small>CHECKOUT SHOPIFY INTÉGRÉ · DÉMONSTRATION</small>
        </div>
        <div className="stepper">
          {["Coordonnées", "Livraison", "Paiement"].map((x, i) => (
            <span className={step >= i + 1 ? "active" : ""} key={x}>
              <i>{step > i + 1 ? "✓" : i + 1}</i>
              {x}
            </span>
          ))}
        </div>
        {step === 1 && (
          <section className="checkout-panel">
            <h2>Vos coordonnées</h2>
            <label>
              Adresse e-mail
              <input defaultValue="camille@exemple.fr" />
            </label>
            <label>
              Prénom et nom
              <input placeholder="Camille Martin" />
            </label>
            <label>
              Adresse
              <input placeholder="12 rue du Sentier" />
            </label>
            <div className="two-cols">
              <label>
                Code postal
                <input placeholder="75002" />
              </label>
              <label>
                Ville
                <input placeholder="Paris" />
              </label>
            </div>
            <label className="checkbox">
              <input type="checkbox" /> Enregistrer mes informations pour plus
              tard
            </label>
            <Button onClick={() => setStep(2)} icon="arrow">
              Choisir la livraison
            </Button>
          </section>
        )}
        {step === 2 && (
          <section className="checkout-panel">
            <h2>Mode de livraison</h2>
            <button className="delivery selected">
              <span>
                <b>Livraison standard</b>
                <small>2 à 4 jours ouvrés</small>
              </span>
              <strong>Offerte</strong>
            </button>
            <button className="delivery">
              <span>
                <b>Retrait boutique</b>
                <small>Paris 2e · sous 2 h</small>
              </span>
              <strong>0 €</strong>
            </button>
            <Button onClick={() => setStep(3)} icon="arrow">
              Continuer au paiement
            </Button>
          </section>
        )}
        {step === 3 && (
          <section className="checkout-panel">
            <h2>Paiement</h2>
            <div className="secure-note">
              <Icon name="check" /> Les moyens proposés dépendent de votre
              appareil et des options activées.
            </div>
            <button className="delivery selected">
              <span>
                <b>Carte bancaire</b>
                <small>•••• •••• •••• 4242</small>
              </span>
              <Icon name="check" />
            </button>
            <div className="summary compact-summary">
              <div>
                <span>Total à payer</span>
                <strong>170 €</strong>
              </div>
            </div>
            <Button onClick={() => go("order")} icon="arrow">
              Payer 170 €
            </Button>
            <p className="legal">
              En confirmant, vous acceptez les conditions générales de vente.
            </p>
          </section>
        )}
      </main>
    </>
  )
}

function Order({ go }: { go: (s: Screen) => void }) {
  return (
    <>
      <Header title="Commande" onNavigate={go} cart={false} />
      <main className="page success-page">
        <div className="success-icon">
          <Icon name="check" size={30} />
        </div>
        <span className="eyebrow">COMMANDE CONFIRMÉE</span>
        <h1>Merci, Camille.</h1>
        <p>
          Votre commande <b>VN-240318</b> est bien enregistrée. Un e-mail de
          confirmation vous a été envoyé.
        </p>
        <article className="status-card">
          <div>
            <span>STATUT</span>
            <b>En préparation</b>
          </div>
          <div className="order-track">
            <i className="done" />
            <i className="active" />
            <i />
            <i />
          </div>
          <div className="track-labels">
            <span>Confirmée</span>
            <span>Préparation</span>
            <span>Expédiée</span>
            <span>Livrée</span>
          </div>
        </article>
        <div className="order-summary">
          <h2>Récapitulatif</h2>
          <div>
            <span>2 articles</span>
            <b>170 € TTC</b>
          </div>
          <div>
            <span>Livraison standard</span>
            <span>Offerte</span>
          </div>
          <div>
            <span>Adresse</span>
            <span>Paris 2e</span>
          </div>
        </div>
        <Button onClick={() => go("home")} icon="arrow">
          Retour à l’accueil
        </Button>
      </main>
    </>
  )
}

function Experiences({ go }: { go: (s: Screen) => void }) {
  return (
    <>
      <Header onNavigate={go} />
      <main className="page">
        <div className="page-intro">
          <span className="eyebrow">LA GALERIE VANORA</span>
          <h1>Expériences olfactives</h1>
          <p>Entrez dans la matière, guidé par un conseiller VANORA.</p>
        </div>
        <article className="experience-hero">
          <img
            src={photos.perfumeAlt}
            alt="Expérience olfactive, visuel de démonstration"
          />
          <div className="experience-overlay">
            <span className="eyebrow">IMMERSION SIGNATURE</span>
            <h2>Le langage des matières</h2>
            <div className="facts">
              <span>
                <Icon name="clock" /> 90 min
              </span>
              <span>
                <Icon name="map" /> Paris 2e
              </span>
              <span>45 €*</span>
            </div>
            <Button variant="light" onClick={() => go("booking")} icon="arrow">
              Découvrir
            </Button>
          </div>
        </article>
        <SectionTitle eyebrow="AUTRES RENDEZ-VOUS" title="À votre rythme" />
        <div className="experience-list">
          <article>
            <span>01</span>
            <div>
              <h3>Consultation privée</h3>
              <p>Un accompagnement individuel pour trouver votre signature.</p>
            </div>
            <Icon name="arrow" />
          </article>
          <article>
            <span>02</span>
            <div>
              <h3>Découverte en duo</h3>
              <p>Une exploration guidée à partager.</p>
            </div>
            <Icon name="arrow" />
          </article>
        </div>
        <p className="demo-note">
          * Tarif et durée présentés à titre d’exemple.
        </p>
      </main>
    </>
  )
}

function Booking({ go }: { go: (s: Screen) => void }) {
  const [day, setDay] = useState(1)
  const [slot, setSlot] = useState("14:30")
  return (
    <>
      <Header
        title="Réserver"
        onBack={() => go("experiences")}
        onNavigate={go}
        cart={false}
      />
      <main className="page booking-page">
        <span className="eyebrow">IMMERSION SIGNATURE</span>
        <h1>Choisissez votre rendez-vous</h1>
        <div className="booking-facts">
          <span>
            <Icon name="clock" /> 90 min
          </span>
          <span>
            <Icon name="map" /> Galerie VANORA, Paris 2e
          </span>
        </div>
        <div className="month-heading">
          <button>
            <Icon name="back" />
          </button>
          <h2>Avril 2025*</h2>
          <button>
            <Icon name="arrow" />
          </button>
        </div>
        <div className="days">
          {["Lun 14", "Mar 15", "Mer 16", "Jeu 17", "Ven 18"].map((x, i) => (
            <button
              key={x}
              className={day === i ? "active" : ""}
              onClick={() => setDay(i)}
            >
              <span>{x.split(" ")[0]}</span>
              <b>{x.split(" ")[1]}</b>
            </button>
          ))}
        </div>
        <h3 className="slot-title">Créneaux disponibles</h3>
        <div className="slots">
          {["10:30", "12:00", "14:30", "16:00", "17:30"].map((x, i) => (
            <button
              disabled={i === 1}
              className={slot === x ? "selected" : ""}
              onClick={() => setSlot(x)}
              key={x}
            >
              {x}
              {i === 1 && <small>Complet</small>}
            </button>
          ))}
        </div>
        <div className="participants">
          <div>
            <span>Participants</span>
            <small>2 personnes maximum</small>
          </div>
          <div className="quantity">
            <button>
              <Icon name="minus" />
            </button>
            <span>1</span>
            <button>
              <Icon name="plus" />
            </button>
          </div>
        </div>
        <article className="booking-summary">
          <span>VOTRE RENDEZ-VOUS</span>
          <h3>Mardi 15 avril à {slot}</h3>
          <p>1 personne · 90 min · 45 €*</p>
        </article>
        <Button onClick={() => go("booking-confirmed")} icon="arrow">
          Confirmer la réservation
        </Button>
        <p className="demo-note">
          * Données de démonstration, à confirmer par VANORA.
        </p>
      </main>
    </>
  )
}

function BookingConfirmed({ go }: { go: (s: Screen) => void }) {
  return (
    <>
      <Header title="Réservation" onNavigate={go} cart={false} />
      <main className="page success-page">
        <div className="success-icon">
          <Icon name="check" size={30} />
        </div>
        <span className="eyebrow">RÉSERVATION CONFIRMÉE</span>
        <h1>À bientôt chez VANORA</h1>
        <p>
          Votre immersion est réservée. Les informations pratiques sont
          disponibles ci-dessous.
        </p>
        <article className="stone-ticket">
          <span>MARDI 15 AVRIL · 14:30</span>
          <h2>Le langage des matières</h2>
          <div>
            <span>
              <Icon name="clock" /> 90 min
            </span>
            <span>
              <Icon name="map" /> Paris 2e
            </span>
          </div>
          <strong>RÉSERVATION VA-1842</strong>
        </article>
        <Button variant="outline" icon="calendar">
          Ajouter au calendrier
        </Button>
        <div className="button-pair">
          <Button variant="outline">Déplacer</Button>
          <Button variant="outline">Annuler</Button>
        </div>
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

function JournalFeature({
  article,
  onOpen,
}: {
  article: JournalArticle
  onOpen: (id: string) => void
}) {
  return (
    <article className="journal-feature" onClick={() => onOpen(article.id)}>
      <img src={article.image} alt="" loading="lazy" />
      <div>
        <span className="eyebrow">{article.kicker.toUpperCase()}</span>
        <h2>{article.title}</h2>
        <p>{article.excerpt}</p>
        <span className="journal-read">
          Lire l’article · {article.minutes} min <Icon name="arrow" size={15} />
        </span>
      </div>
    </article>
  )
}

function MatiereCard({
  article,
  onOpen,
}: {
  article: JournalArticle
  onOpen: (id: string) => void
}) {
  return (
    <article className="matiere-card" onClick={() => onOpen(article.id)}>
      <img src={article.image} alt="" loading="lazy" />
      <h3>{article.title}</h3>
    </article>
  )
}

function JournalRow({
  article,
  onOpen,
}: {
  article: JournalArticle
  onOpen: (id: string) => void
}) {
  return (
    <article className="journal-row" onClick={() => onOpen(article.id)}>
      <img src={article.image} alt="" loading="lazy" />
      <div>
        <small>{article.kicker.toUpperCase()}</small>
        <h3>{article.title}</h3>
        <p>{article.minutes} min de lecture</p>
      </div>
      <Icon name="arrow" size={17} />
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
  const openSearch = useContext(SearchContext)
  const [category, setCategory] = useState<JournalCategory | "all">("all")
  const featured = journal[0]
  const matieres = journal.filter((a) => a.category === "matieres")
  const list = journal.filter(
    (a) =>
      a.id !== featured.id &&
      (category === "all" || a.category === category) &&
      !(category === "all" && a.category === "matieres"),
  )
  return (
    <>
      <main>
        <section className="home-top journal-top">
          <img
            className="home-top-photo"
            src="/vanora/journal/oriental.jpg"
            alt=""
          />
          <header className="home-top-bar">
            <button className="wordmark" onClick={() => go("home")}>
              <img src="/vanora/logo-wordmark.png" alt="VANORA" />
            </button>
            <div className="home-top-actions">
              <IconButton
                icon="search"
                label="Rechercher"
                onClick={openSearch}
              />
              <IconButton
                icon="bag"
                label="Panier"
                onClick={() => go("cart")}
                badge="2"
              />
            </div>
          </header>
          <div className="journal-top-copy">
            <span>LES RÉCITS DE VANORA</span>
            <h1>Le Journal des matières</h1>
            <p>
              Des matières, des maisons et des inspirations. Entrez dans notre
              univers olfactif.
            </p>
          </div>
          <button
            className="journal-top-feature"
            onClick={() => openArticle(featured.id)}
          >
            <small>
              {featured.kicker.toUpperCase()} · {featured.minutes} MIN
            </small>
            <b>{featured.title}</b>
            <Icon name="arrow" size={18} />
          </button>
        </section>
        <div className="page journal-page">
          <div className="category-row">
            {journalCategories.map((c) => (
              <button
                key={c.key}
                className={c.key === category ? "category active" : "category"}
                onClick={() => setCategory(c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>
          {(category === "all" || category === "matieres") && (
            <section className="journal-block">
              <SectionTitle
                eyebrow="L’ABÉCÉDAIRE"
                title="Les familles olfactives"
              />
              {category === "matieres" ? (
                <div className="matiere-grid">
                  {matieres.map((a) => (
                    <MatiereCard key={a.id} article={a} onOpen={openArticle} />
                  ))}
                </div>
              ) : (
                <div className="horizontal-list matiere-list">
                  {matieres.map((a) => (
                    <MatiereCard key={a.id} article={a} onOpen={openArticle} />
                  ))}
                </div>
              )}
            </section>
          )}
          {list.length > 0 && (
            <section className="journal-block">
              <SectionTitle
                eyebrow="À LIRE"
                title={
                  category === "maisons" ? "Les maisons" : "Les derniers récits"
                }
              />
              <div className="journal-rows">
                {list.map((a) => (
                  <JournalRow key={a.id} article={a} onOpen={openArticle} />
                ))}
              </div>
            </section>
          )}
          {(category === "all" || category === "guide") && (
            <JournalFeature article={featured} onOpen={openArticle} />
          )}
        </div>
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
      <section className="article-hero">
        {article.video ? (
          <video
            src={article.video}
            poster={article.image}
            autoPlay
            muted
            loop
            playsInline
          />
        ) : (
          <img src={article.image} alt="" />
        )}
        <div className="article-hero-bar">
          <IconButton
            icon="back"
            label="Retour"
            onClick={() => go("journal")}
          />
          <IconButton icon="heart" label="Enregistrer l’article" />
        </div>
        <div className="article-hero-copy">
          <span>{article.kicker.toUpperCase()}</span>
          <h1>{article.title}</h1>
        </div>
      </section>
      <div className="article-body">
        <p className="article-meta">
          {article.minutes} min de lecture · Journal Vanora
        </p>
        <p className="article-lead">{article.excerpt}</p>
        {article.body.map((block, i) =>
          block.quote ? (
            <blockquote key={i}>{block.quote}</blockquote>
          ) : (
            <div className="article-block" key={i}>
              {block.title && <h2>{block.title}</h2>}
              {block.text && <p>{block.text}</p>}
            </div>
          ),
        )}
        {materials.length > 0 && (
          <section className="article-materials">
            <span className="eyebrow">LES MATIÈRES PHARES</span>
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
            eyebrow="À SENTIR"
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
        <SectionTitle eyebrow="POURSUIVRE LA DÉCOUVERTE" title="À lire aussi" />
        <div className="journal-rows">
          {more.map((a) => (
            <JournalRow key={a.id} article={a} onOpen={openArticle} />
          ))}
        </div>
      </section>
    </main>
  )
}

function Launch({ go }: { go: (s: Screen) => void }) {
  const [alert, setAlert] = useState(false)
  return (
    <>
      <Header
        title="Prochaine sortie"
        onBack={() => go("journal")}
        onNavigate={go}
        cart={false}
      />
      <main className="page launch-page">
        <div className="launch-visual">
          <img
            src={photos.perfumeAlt}
            alt="Flacon à venir, visuel de démonstration"
          />
          <span>BIENTÔT</span>
        </div>
        <span className="brand">MAISON CRIVELLI</span>
        <h1>Safran Secret</h1>
        <p className="launch-date">Arrivée prévisionnelle · Mai 2025*</p>
        <p>
          Une création autour d’un safran sombre, contrasté par une lumière
          minérale. Davantage d’informations seront communiquées à l’approche du
          lancement.
        </p>
        <div className="notice">
          <Icon name="bell" />
          <div>
            <b>Soyez informé en priorité</b>
            <p>
              Une notification vous sera envoyée lorsque la fragrance sera
              disponible.
            </p>
          </div>
        </div>
        <Button onClick={() => setAlert(true)} icon={alert ? "check" : "bell"}>
          {alert ? "Alerte activée" : "Me prévenir"}
        </Button>
        <p className="demo-note">
          * Date donnée à titre indicatif et susceptible d’évoluer. Aucun achat
          n’est ouvert à ce stade.
        </p>
      </main>
    </>
  )
}

// Nom court de chaque famille olfactive du Journal
const familyLabels: Record<string, string> = {
  boise: "Boisé",
  floral: "Floral",
  hesperide: "Hespéridé",
  ambre: "Ambré",
  oriental: "Oriental",
  epice: "Épicé",
  cuir: "Cuir",
  aromatique: "Aromatique",
  musc: "Musqué",
  gourmand: "Gourmand",
  fruite: "Fruité",
}

function AppleGlyph() {
  return (
    <svg viewBox="0 0 17 20" width="15" height="17" fill="currentColor" aria-hidden="true">
      <path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9C3.6 4.8 2 5.8 1.1 7.3c-1.9 3.2-.5 8 1.3 10.6.9 1.3 1.9 2.7 3.3 2.6 1.3-.1 1.8-.8 3.4-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.2-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.9-1.1-3-4.3ZM11.5 3c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.1.1 2.3-.6 3-1.5Z" />
    </svg>
  )
}

// Parcours d'inscription : écran de départ en orbite, fenêtre « Commencer »,
// prénom, matières préférées, puis la carte membre qui s'ouvre.
// Le numéro et le code SMS sont mis de côté pour l'instant (SKIP_PHONE).
const SKIP_PHONE = true

// Éléments en orbite autour du monogramme : matières (anneau extérieur), maisons (intérieur)
const orbitOuter = ["floral", "hesperide", "gourmand", "boise", "fruite", "ambre"]
const orbitInner = ["oman-luxury", "giardini-di-toscana", "xerjoff", "plume-impression"]

function Onboarding({ go }: { go: (s: Screen) => void }) {
  const [step, setStep] = useState(0)
  const [sheet, setSheet] = useState(false)
  const [phone, setPhone] = useState("")
  const [code, setCode] = useState("")
  const [firstName, setFirstName] = useState("")
  const [families, setFamilies] = useState<string[]>([])
  const codeInput = useRef<HTMLInputElement>(null)
  const next = () => setStep((x) => x + 1)
  const matieres = journal.filter((a) => a.category === "matieres")
  useEffect(() => {
    if (step === 4) setTimeout(() => codeInput.current?.focus(), 350)
  }, [step])
  useEffect(() => {
    if (code.length === 6) {
      const t = setTimeout(next, 450)
      return () => clearTimeout(t)
    }
  }, [code])
  const start = () => {
    tapFeedback()
    setSheet(false)
    setStep(SKIP_PHONE ? 5 : 3)
  }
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
    <main className={`onboarding ob-step-${step}`}>
      <div className="ob-screen" key={step}>
        {step === 0 && (
          <section className="ob-start">
            <video
              className="ob-start-film"
              src="/vanora/films/plume-impression.mp4"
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
                La parfumerie de niche
                <span>à votre image</span>
              </h1>
              <button className="ob-start-cta" onClick={() => setSheet(true)}>
                Commencer
              </button>
            </div>
          </section>
        )}
        {step === 3 && (
          <section className="ob-form">
            <img className="ob-form-mark" src="/vanora/logo-mark.png" alt="" />
            <h1>Quel est votre numéro ?</h1>
            <div className="ob-phone-field">
              <span className="ob-country">🇫🇷 +33 <Icon name="chevron" size={12} /></span>
              <input
                inputMode="tel"
                autoComplete="tel"
                placeholder="6 12 34 56 78"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, ""))}
                autoFocus
              />
            </div>
            <p className="ob-legal">
              En continuant, vous acceptez de recevoir un <b>SMS</b> de VANORA pour
              vérifier votre numéro.
            </p>
            <button
              className="ob-next"
              aria-label="Continuer"
              disabled={phone.replace(/\s/g, "").length < 9}
              onClick={next}
            >
              <Icon name="arrow" size={20} />
            </button>
          </section>
        )}
        {step === 4 && (
          <section className="ob-form">
            <button className="ob-back" aria-label="Retour" onClick={() => setStep(3)}>
              <Icon name="back" size={20} />
            </button>
            <h1>Saisissez le code reçu</h1>
            <p className="ob-sub">Envoyé au +33 {phone || "6 12 34 56 78"}</p>
            <label className="ob-code">
              <input
                ref={codeInput}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
              {Array.from({ length: 6 }, (_, i) => (
                <span
                  key={i}
                  className={i < code.length ? "is-filled" : i === code.length ? "is-current" : ""}
                >
                  {code[i] ?? ""}
                </span>
              ))}
            </label>
            <button className="ob-link">Renvoyer le code</button>
          </section>
        )}
        {step === 5 && (
          <section className="ob-form">
            <h1>Comment vous appelez-vous ?</h1>
            <p className="ob-sub">Votre prénom figurera sur votre carte membre.</p>
            <input
              className="ob-input"
              placeholder="Prénom"
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              autoFocus
            />
            <button
              className="ob-next"
              aria-label="Continuer"
              disabled={firstName.trim().length < 2}
              onClick={next}
            >
              <Icon name="arrow" size={20} />
            </button>
          </section>
        )}
        {step === 6 && (
          <section className="ob-form ob-families">
            <h1>Quelles matières vous attirent ?</h1>
            <p className="ob-sub">Choisissez-en au moins une. Vous pourrez affiner plus tard.</p>
            <div className="ob-family-grid">
              {matieres.map((a) => {
                const on = families.includes(a.id)
                return (
                  <button
                    key={a.id}
                    className={on ? "is-on" : ""}
                    onClick={() =>
                      setFamilies((f) => (on ? f.filter((x) => x !== a.id) : [...f, a.id]))
                    }
                  >
                    <img src={a.image} alt="" />
                    <span>{familyLabels[a.id]}</span>
                    {on && (
                      <i>
                        <Icon name="check" size={13} />
                      </i>
                    )}
                  </button>
                )
              })}
            </div>
            <button className="ob-cta" disabled={families.length === 0} onClick={next}>
              Continuer · {families.length} sélectionnée{families.length > 1 ? "s" : ""}
            </button>
          </section>
        )}
        {step === 7 && (
          <section className="ob-ready">
            <span className="ob-ready-card">
              <img className="engraved-logo" src="/vanora/logo.png" alt="" />
              <span className="loyalty-label">CARTE MEMBRE</span>
              <span className="ob-ready-name">{(firstName || "Camille").toUpperCase()}</span>
              <span className="loyalty-sweep" />
            </span>
            <h1>Bienvenue, {firstName || "Camille"}</h1>
            <p className="ob-sub">
              Votre carte membre est prête. Chaque achat vous rapporte des points,
              en boutique comme en ligne.
            </p>
            <button className="ob-cta" onClick={() => go("home")}>
              Entrer chez VANORA
            </button>
          </section>
        )}
      </div>
      {sheet && (
        <div className="ob-sheet-layer" onClick={() => setSheet(false)}>
          <section className="ob-sheet ob-sheet--start" onClick={(e) => e.stopPropagation()}>
            <header>
              <span className="ob-sheet-icon">
                <img src="/vanora/logo-mark.png" alt="" />
              </span>
              <button aria-label="Fermer" onClick={() => setSheet(false)}>
                <Icon name="close" size={14} />
              </button>
            </header>
            <h2>Commencer</h2>
            <p>
              Créez votre carte membre, suivez vos commandes et retrouvez vos parfums
              préférés.
            </p>
            <button className="ob-choice ob-choice--dark" onClick={start}>
              Continuer avec le téléphone
            </button>
            <button className="ob-choice" onClick={start}>
              Continuer avec l’e-mail
            </button>
            <div className="ob-choice-row">
              <button className="ob-choice" aria-label="Continuer avec Apple" onClick={start}>
                <AppleGlyph />
              </button>
              <button className="ob-choice" aria-label="Continuer avec Google" onClick={start}>
                <b className="ob-google">G</b>
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}

function Account({
  go,
  openProduct,
}: {
  go: (s: Screen) => void
  openProduct: OpenProduct
}) {
  // Commande d'exemple illustrée par un vrai produit du catalogue
  const order = products[0]
  const profile = ["boise", "ambre", "epice"]
    .map((id) => journal.find((a) => a.id === id))
    .filter((a): a is JournalArticle => Boolean(a))
  const tiles: { icon: IconName; label: string; note: string; screen?: Screen }[] = [
    { icon: "bag", label: "Commandes", note: "1 en préparation" },
    { icon: "calendar", label: "Réservations", note: "1 à venir", screen: "experiences" },
    { icon: "heart", label: "Favoris", note: "6 parfums" },
    { icon: "gift", label: "Cartes cadeaux", note: "Offrir", screen: "gift" },
  ]
  const settings: { icon: IconName; label: string; note?: string; screen?: Screen }[] = [
    { icon: "bell", label: "Notifications", note: "2 nouvelles", screen: "notifications" },
    { icon: "settings", label: "Préférences et consentements", screen: "preferences" },
    { icon: "map", label: "Adresses" },
    { icon: "user", label: "Informations personnelles" },
    { icon: "journal", label: "Aide et contact" },
    { icon: "scan", label: "Aperçu administration", screen: "admin" },
  ]
  return (
    <>
      <Header onNavigate={go} />
      <main className="account-page">
        <section className="account-hero">
          <div className="account-id">
            <span className="account-avatar">CM</span>
            <div>
              <h1>Camille Martin</h1>
              <p>Membre depuis mars 2025 · Statut Éclat</p>
            </div>
          </div>
          <button className="account-pass" onClick={() => go("loyalty")}>
            <span className="account-pass-top">
              <img src="/vanora/logo-mark.png" alt="" />
              <span>CARTE DE FIDÉLITÉ</span>
              <Icon name="arrow" size={16} />
            </span>
            <span className="account-pass-points">
              <b>{loyalty.points}</b> pts
            </span>
            <span className="account-pass-stamps">
              {Array.from({ length: loyalty.goal }, (_, i) => (
                <i key={i} className={i < loyalty.stamps ? "is-stamped" : ""} />
              ))}
            </span>
            <span className="account-pass-note">
              Plus que {loyalty.goal - loyalty.stamps} tampons avant votre échantillon offert
            </span>
          </button>
        </section>

        <div className="account-body">
          <div className="account-tiles">
            {tiles.map((t) => (
              <button key={t.label} onClick={() => t.screen && go(t.screen)}>
                <Icon name={t.icon} size={20} />
                <b>{t.label}</b>
                <small>{t.note}</small>
              </button>
            ))}
          </div>

          <SectionTitle eyebrow="EN COURS" title="Votre commande" />
          <article className="account-order" onClick={() => openProduct(order.handle)}>
            <img src={order.image} alt="" />
            <div>
              <small>COMMANDE VN-239104*</small>
              <b>{order.name}</b>
              <span>{order.brand}</span>
              <ol className="order-steps">
                {["Préparée", "Expédiée", "Livrée"].map((x, i) => (
                  <li key={x} className={i === 0 ? "is-done" : ""}>
                    {x}
                  </li>
                ))}
              </ol>
            </div>
          </article>

          <SectionTitle
            eyebrow="MON PROFIL OLFACTIF"
            title="Vos matières de prédilection"
          />
          <div className="account-profile">
            {profile.map((a) => (
              <button key={a.id} onClick={() => go("journal")}>
                <img src={a.image} alt="" />
                <span>{familyLabels[a.id]}</span>
              </button>
            ))}
          </div>
          <button className="account-advisor" onClick={() => go("ai")}>
            <span className="bento-advisor-stone">
              <img className="engraved-logo" src="/vanora/logo-mark.png" alt="" />
            </span>
            <span>
              <b>Affiner mon profil</b>
              <small>Quelques questions avec votre conseiller olfactif</small>
            </span>
            <Icon name="arrow" size={17} />
          </button>

          <article className="account-vip" onClick={() => go("vip")}>
            <img src="/vanora/editorial/magistral-hero.jpg" alt="" />
            <div>
              <span className="eyebrow">MON ESPACE VIP</span>
              <h2>Avant-premières et rendez-vous privés</h2>
              <span className="insert-link">
                Découvrir le programme <Icon name="arrow" size={15} />
              </span>
            </div>
          </article>

          <div className="account-settings">
            {settings.map((x) => (
              <button key={x.label} onClick={() => x.screen && go(x.screen)}>
                <span className="menu-icon">
                  <Icon name={x.icon} size={18} />
                </span>
                <span>
                  <b>{x.label}</b>
                  {x.note && <small>{x.note}</small>}
                </span>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
          <button className="account-logout" onClick={() => go("onboarding")}>
            Se déconnecter
          </button>
          <p className="demo-note">* Données de démonstration.</p>
        </div>
      </main>
    </>
  )
}

// Données de démonstration : 1 € = 1 point, un tampon tous les 50 points,
// 10 tampons = un échantillon offert (500 points)
const loyalty = {
  name: "Camille Martin",
  points: 420,
  stamps: 8,
  goal: 10,
  number: "VN-0482-91CM",
}

// Compte de 0 à la valeur cible une fois `start` vrai
function useCountUp(target: number, start: boolean, duration = 1400) {
  const [value, setValue] = useState(0)
  useEffect(() => {
    if (!start) return
    let frame = 0
    const begin = performance.now()
    const tick = (now: number) => {
      const t = Math.min((now - begin) / duration, 1)
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, start, duration])
  return value
}

// Carte de fidélité : recto travertin et monogramme gravé, verso points et tampons.
// Elle se retourne seule à l'arrivée sur la page, puis à chaque toucher.
function LoyaltyCard() {
  const [flipped, setFlipped] = useState(false)
  const [revealed, setRevealed] = useState(false)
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
  const points = useCountUp(loyalty.points, revealed)
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const flip = setTimeout(() => {
      setFlipped(true)
      if (!reduced) shine()
    }, reduced ? 0 : 900)
    const reveal = setTimeout(() => setRevealed(true), reduced ? 0 : 1500)
    return () => {
      clearTimeout(flip)
      clearTimeout(reveal)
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
    <div className="loyalty-stage">
      <button
        ref={card}
        type="button"
        className={`loyalty-card${flipped ? " is-flipped" : ""}${revealed ? " is-revealed" : ""}${shining ? " is-shining" : ""}`}
        aria-label={flipped ? "Voir le recto de la carte" : "Voir mes points"}
        onClick={() => {
          tapFeedback()
          setFlipped((f) => !f)
          setRevealed(true)
          shine()
        }}
        onPointerMove={tilt}
        onPointerLeave={untilt}
      >
        <span className="loyalty-card-body">
          <span className="loyalty-face loyalty-front">
            <span className="loyalty-label">CARTE MEMBRE</span>
            <img className="engraved-logo loyalty-mark" src="/vanora/logo.png" alt="VANORA" />
            <span className="loyalty-front-name">{loyalty.name.toUpperCase()}</span>
            <span className="loyalty-gloss" />
            <span className="loyalty-sweep" />
          </span>
          <span className="loyalty-face loyalty-back">
            <span className="loyalty-back-top">
              <img className="loyalty-back-mark" src="/vanora/logo-mark.png" alt="" />
              <span className="loyalty-points">
                <b>{points}</b> pts
              </span>
            </span>
            <span className="loyalty-title">CARTE DE FIDÉLITÉ</span>
            <span className="loyalty-number">VANORA •••• •••• {loyalty.number}</span>
            <span className="loyalty-stamps">
              {Array.from({ length: loyalty.goal }, (_, i) => (
                <i
                  key={i}
                  className={i < loyalty.stamps ? "is-stamped" : ""}
                  style={{ "--s": i } as CSSProperties}
                >
                  {i >= loyalty.stamps && (i + 1) % 5 === 0 ? i + 1 : ""}
                </i>
              ))}
            </span>
            <span className="loyalty-back-bottom">
              <span>
                <small>Membre</small>
                <b>{loyalty.name}</b>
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
      <p className="loyalty-hint">Touchez la carte pour la retourner</p>
    </div>
  )
}

function StampsPanel() {
  const left = loyalty.goal - loyalty.stamps
  return (
    <section className="stamps-panel">
      <div className="stamps-head">
        <span className="stamps-medal" aria-hidden="true">
          <img src="/vanora/logo-mark.png" alt="" />
        </span>
        <div>
          <p className="stamps-count">
            <b>{loyalty.stamps}</b> / {loyalty.goal} tampons
          </p>
          <p className="stamps-rule">
            {loyalty.points} points · 1 € d’articles = 1 point, en boutique comme en ligne
          </p>
          <p className="stamps-goal">
            Plus que {left} tampon{left > 1 ? "s" : ""} → 1 échantillon offert
          </p>
        </div>
      </div>
      <div className="stamps-grid">
        {Array.from({ length: loyalty.goal }, (_, i) => (
          <span
            key={i}
            className={
              i < loyalty.stamps
                ? "stamp is-stamped"
                : i === loyalty.stamps
                  ? "stamp is-next"
                  : i === loyalty.goal - 1
                    ? "stamp is-reward"
                    : "stamp"
            }
            style={{ "--s": i } as CSSProperties}
          >
            {i < loyalty.stamps ? (
              <img src="/vanora/logo-mark.png" alt="" />
            ) : i === loyalty.goal - 1 ? (
              <Icon name="gift" size={18} />
            ) : (
              i + 1
            )}
          </span>
        ))}
      </div>
      <div className="stamps-legend">
        <span><i className="is-stamped" /> obtenu</span>
        <span><i /> à venir</span>
      </div>
    </section>
  )
}

function Loyalty({ go }: { go: (s: Screen) => void }) {
  const [reward, setReward] = useState(false)
  return (
    <>
      <Header
        title="Fidélité"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page loyalty-page">
        <LoyaltyCard />
        <StampsPanel />
        <button className="wallet-button" type="button">
          <svg viewBox="0 0 32 24" width="30" height="22" aria-hidden="true">
            <rect x="1" y="1" width="30" height="22" rx="4" fill="#f4f1ea" />
            <rect x="1" y="4" width="30" height="5" fill="#d9b26b" />
            <rect x="1" y="8" width="30" height="5" fill="#b56b55" />
            <rect x="1" y="12" width="30" height="5" fill="#6f8a7c" />
            <path d="M1 15h9.5a5.5 5.5 0 0 0 11 0H31v4a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4v-4Z" fill="#e8e2d6" />
          </svg>
          <span>
            <small>Ajouter à</small>
            <b>Apple Wallet</b>
          </span>
        </button>
        <p className="wallet-note">
          Vos tampons s’y mettent à jour tout seuls, et la carte s’affiche sur
          votre écran verrouillé quand vous passez en boutique.
        </p>
        <section className="tier">
          <div>
            <span>Progression statut</span>
            <b>Éclat</b>
          </div>
          <div className="progress-track">
            <i style={{ width: "68%" }} />
          </div>
          <p>Exemple : encore 320 points pour atteindre le statut Sillage.</p>
        </section>
        <SectionTitle eyebrow="VOS AVANTAGES" title="Récompenses" />
        <article className="reward-card">
          <div className="reward-icon">
            <Icon name="gift" />
          </div>
          <div>
            <span>500 POINTS*</span>
            <h3>Échantillon au choix</h3>
            <p>Applicable à votre prochain panier éligible.</p>
          </div>
          <button onClick={() => setReward(!reward)}>
            {reward ? <Icon name="check" /> : "Voir"}
          </button>
        </article>
        {reward && (
          <div className="inline-success">
            <Icon name="check" />
            <span>
              Récompense sélectionnée. Elle sera validée explicitement au
              panier.
            </span>
          </div>
        )}
        <SectionTitle title="Historique récent" />
        <div className="history">
          <div>
            <span>Achat en boutique</span>
            <b>+ 145</b>
            <small>12 mars 2025</small>
          </div>
          <div>
            <span>Commande VN-239104</span>
            <b>+ 90</b>
            <small>28 février 2025</small>
          </div>
        </div>
        <p className="demo-note">
          * Seuils et avantages présentés comme exemples, à valider.
        </p>
      </main>
    </>
  )
}

function Vip({ go }: { go: (s: Screen) => void }) {
  const [registered, setRegistered] = useState(false)
  return (
    <>
      <Header
        title="Espace VIP"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page vip-page">
        <section className="vip-hero">
          <span className="eyebrow">CERCLE VANORA</span>
          <h1>Une relation privilégiée au parfum</h1>
          <p>
            Un statut attribué selon votre relation avec VANORA. Il ne s’agit
            pas d’un abonnement payant.
          </p>
        </section>
        <div className="vip-status">
          <Icon name="star" />
          <div>
            <span>VOTRE PROGRESSION*</span>
            <h3>Statut non actif</h3>
            <p>Chaque découverte vous rapproche du Cercle.</p>
          </div>
        </div>
        <SectionTitle
          eyebrow="APERÇU PUBLIC"
          title="Les attentions du Cercle"
        />
        <ul className="benefits">
          <li>
            <Icon name="check" /> Invitations à des rencontres privées
          </li>
          <li>
            <Icon name="check" /> Découvertes en avant-première
          </li>
          <li>
            <Icon name="check" /> Accompagnement olfactif privilégié
          </li>
        </ul>
        <SectionTitle
          eyebrow="ÉVÉNEMENT PRIVÉ"
          title="Conversation avec un parfumeur"
        />
        <article className="private-event">
          <div>
            <span>24 MAI · 18:30*</span>
            <h3>Le geste du parfumeur</h3>
            <p>
              Présentation publique. Les informations privées et la réservation
              sont réservées aux membres VIP.
            </p>
          </div>
          <Button disabled={!registered} onClick={() => setRegistered(true)}>
            {registered ? "Inscription confirmée" : "Réservé aux VIP"}
          </Button>
        </article>
        <Button variant="outline">Voir les conditions du programme</Button>
        <p className="demo-note">
          * Critères, dates et avantages d’exemple, non contractuels.
        </p>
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
}: {
  amount: string
  to?: string
  message?: string
  from?: string
}) {
  const [back, setBack] = useState(false)
  return (
    <div
      className={`vgc${back ? " is-back" : ""}${message ? " is-personal" : ""}`}
    >
      <button
        type="button"
        className="vgc__stage"
        aria-label="Faire tourner la carte cadeau Vanora"
        onClick={() => setBack((b) => !b)}
      >
        <span className="vgc__body">
          <span className="vgc__face vgc__face--front">
            <span className="vgc__top">
              <span className="vgc__label">CARTE CADEAU</span>
              <span className="vgc__amount">{amount}</span>
            </span>
            <span className="vgc__brand">
              <img
                className="vgc__logo"
                src="/vanora/logo-wordmark.png"
                alt="Vanora"
              />
              <span className="vgc__tagline">PARFUMS D’EXCEPTION</span>
            </span>
            <span className="vgc__bottom">
              <span>Une attention. Mille possibilités.</span>
              <span aria-hidden="true">↗</span>
            </span>
          </span>
          <span className="vgc__face vgc__face--back" aria-hidden="true">
            <span className="vgc__label">
              {to ? `POUR ${to.toUpperCase()}` : "L’ART D’OFFRIR"}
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
                {from ? `DE ${from.toUpperCase()}` : "VANORA PARFUMS"}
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

function Gift({ go }: { go: (s: Screen) => void }) {
  const [amount, setAmount] = useState("€200")
  const [to, setTo] = useState("")
  const [message, setMessage] = useState("")
  const [sent, setSent] = useState(false)
  return (
    <>
      <Header
        title="Carte cadeau"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page gift-page">
        <div className="page-intro compact">
          <span className="eyebrow">À OFFRIR</span>
          <h1>Une liberté à composer</h1>
          <p>La carte cadeau VANORA est envoyée immédiatement par e-mail.</p>
        </div>
        <div className="gift-stage">
          <span className="gift-stage__kicker">
            UNE ATTENTION SIGNÉE VANORA
          </span>
          <GiftCard amount={amount} to={to} message={message} />
          <span className="gift-stage__kicker">
            LE PLAISIR D’OFFRIR. LA LIBERTÉ DE CHOISIR.
          </span>
        </div>
        <section className="form-section">
          <h2>Choisissez votre montant</h2>
          <div className="choice-row gift-amounts">
            {["€50", "€100", "€150", "€200", "€300"].map((x) => (
              <button
                key={x}
                className={amount === x ? "choice selected" : "choice"}
                onClick={() => setAmount(x)}
              >
                {x}
              </button>
            ))}
          </div>
          <label>
            Nom du destinataire
            <input
              placeholder="Prénom et nom"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <label>
            E-mail du destinataire
            <input placeholder="email@exemple.fr" />
          </label>
          <label>
            Votre message
            <textarea
              placeholder="Quelques mots personnels…"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <div className="secure-note">
            <Icon name="clock" /> Envoi immédiat après confirmation du paiement.
          </div>
          <Button onClick={() => setSent(true)} icon={sent ? "check" : "arrow"}>
            {sent ? "Carte prête à être envoyée" : `Continuer · ${amount}`}
          </Button>
        </section>
        <p className="demo-note">
          Codes fictifs. L’envoi programmé et le montant libre sont des
          extensions optionnelles.
        </p>
      </main>
    </>
  )
}

function AIAdvisor({ go }: { go: (s: Screen) => void }) {
  const [stage, setStage] = useState(0)
  return (
    <>
      <Header
        title="Conseiller olfactif"
        onBack={() => go("home")}
        onNavigate={go}
        cart={false}
      />
      <main className="page ai-page">
        {stage === 0 ? (
          <>
            <section className="ai-intro">
              <div className="ai-orbit">
                <Icon name="spark" size={34} />
              </div>
              <span className="eyebrow">GALERIE / GALLERY AI</span>
              <h1>Votre conseiller olfactif</h1>
              <p>
                Partagez vos goûts et vos envies. Nous vous proposerons une
                sélection issue exclusivement du catalogue VANORA.
              </p>
            </section>
            <div className="privacy-box">
              <b>Vos choix vous appartiennent</b>
              <p>
                Le partage avec le service IA nécessite votre accord.
                L’enregistrement du profil reste facultatif et le refus ne
                bloque jamais la boutique.
              </p>
            </div>
            <Button onClick={() => setStage(1)} icon="arrow">
              Commencer
            </Button>
            <button className="underlined center">
              Continuer sans enregistrer mon profil
            </button>
          </>
        ) : stage === 1 ? (
          <>
            <div className="chat-heading">
              <span className="online-dot" />{" "}
              <div>
                <b>Votre conseiller VANORA</b>
                <small>En ligne</small>
              </div>
            </div>
            <div className="messages">
              <div className="message assistant">
                Bonjour Camille. Pour quelle occasion cherchez-vous un parfum
                aujourd’hui ?
              </div>
              <div className="quick-replies">
                {[
                  "Tous les jours",
                  "Une soirée",
                  "Un cadeau",
                  "Je souhaite explorer",
                ].map((x) => (
                  <button key={x} onClick={() => setStage(2)}>
                    {x}
                  </button>
                ))}
              </div>
              <div className="message user">Je souhaite explorer</div>
              <div className="message assistant thinking">
                <i />
                <i />
                <i />
              </div>
            </div>
            <div className="chat-input">
              <span>Écrivez votre réponse…</span>
              <button>
                <Icon name="arrow" />
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="eyebrow">VOTRE SÉLECTION</span>
            <h1>Trois pistes pour vous</h1>
            <p>
              À partir de vos affinités pour les bois doux, l’iris et les
              sillages enveloppants.
            </p>
            <div className="recommendations">
              {products.map((p, i) => (
                <article key={p.name}>
                  <img src={p.image} alt="" />
                  <div>
                    <span>{p.brand}</span>
                    <h3>{p.name}</h3>
                    <p>
                      {i === 0
                        ? "L’iris poudré et le tabac doux prolongent votre goût pour les matières enveloppantes."
                        : "Une piste complémentaire, minérale et texturée."}
                    </p>
                    <strong>{p.price}</strong>
                    <div>
                      <button onClick={() => go("product")}>
                        Voir le parfum
                      </button>
                      <button onClick={() => go("discovery")}>Tester</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <Button variant="outline">Enregistrer mon profil olfactif</Button>
            <p className="demo-note">
              Intégration réelle à Gallery AI : dépendance technique à
              confirmer.
            </p>
          </>
        )}
      </main>
    </>
  )
}

function Notifications({ go }: { go: (s: Screen) => void }) {
  return (
    <>
      <Header
        title="Notifications"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page notifications-page">
        <div className="notification-tabs">
          <button className="active">Toutes</button>
          <button>Commandes</button>
          <button>Alertes</button>
        </div>
        <div className="notification-list">
          <article className="unread" onClick={() => go("order")}>
            <span className="notif-icon">
              <Icon name="bag" />
            </span>
            <div>
              <b>Votre commande est en préparation</b>
              <p>La commande VN-240318 sera bientôt remise au transporteur.</p>
              <small>Il y a 12 min</small>
            </div>
            <i />
          </article>
          <article className="unread" onClick={() => go("launch")}>
            <span className="notif-icon">
              <Icon name="bell" />
            </span>
            <div>
              <b>Une sortie à suivre</b>
              <p>La date prévisionnelle de Safran Secret a été mise à jour.</p>
              <small>Hier</small>
            </div>
            <i />
          </article>
          <article>
            <span className="notif-icon">
              <Icon name="calendar" />
            </span>
            <div>
              <b>Votre immersion approche</b>
              <p>Retrouvez les informations pratiques de votre réservation.</p>
              <small>12 mars</small>
            </div>
          </article>
        </div>
      </main>
    </>
  )
}

function Preferences({ go }: { go: (s: Screen) => void }) {
  const [toggles, setToggles] = useState([true, false, true])
  const [deleting, setDeleting] = useState(false)
  return (
    <>
      <Header
        title="Préférences"
        onBack={() => go("account")}
        onNavigate={go}
        cart={false}
      />
      <main className="page preferences-page">
        <h1>Préférences et consentements</h1>
        <p>Choisissez les communications que vous souhaitez recevoir.</p>
        {[
          "Notifications de service",
          "Actualités et inspirations VANORA",
          "Mises à jour Wallet",
        ].map((x, i) => (
          <div className="toggle-row" key={x}>
            <div>
              <b>{x}</b>
              <p>
                {i === 0
                  ? "Commandes, réservations et alertes demandées."
                  : i === 1
                    ? "Nouveautés, journal et invitations, avec votre accord."
                    : "Solde et changements de vos cartes."}
              </p>
            </div>
            <button
              className={toggles[i] ? "toggle on" : "toggle"}
              onClick={() =>
                setToggles((t) => t.map((v, j) => (j === i ? !v : v)))
              }
            >
              <i />
            </button>
          </div>
        ))}
        <section className="danger-zone">
          <h2>Suppression du compte</h2>
          <p>
            Vous pouvez demander la suppression de votre compte. Certaines
            données peuvent être conservées pour respecter nos obligations
            légales.
          </p>
          <Button variant="outline" onClick={() => setDeleting(true)}>
            Demander la suppression
          </Button>
        </section>
        {deleting && (
          <div className="sheet-backdrop">
            <aside className="bottom-sheet confirm-sheet">
              <div className="sheet-handle" />
              <h2>Confirmer votre demande ?</h2>
              <p>
                Une vérification d’identité sera nécessaire. Cette action
                n’annule pas automatiquement les commandes ou réservations en
                cours.
              </p>
              <Button
                onClick={() => {
                  setDeleting(false)
                  go("account")
                }}
              >
                Envoyer la demande
              </Button>
              <Button variant="outline" onClick={() => setDeleting(false)}>
                Annuler
              </Button>
            </aside>
          </div>
        )}
      </main>
    </>
  )
}

function Admin({ go }: { go: (s: Screen) => void }) {
  const [tab, setTab] = useState("Tableau de bord")
  const tabs = [
    "Tableau de bord",
    "Agenda",
    "Clients",
    "Fidélité & VIP",
    "Événements",
    "Contenus",
    "Campagnes",
    "Promotions",
    "Synchronisations",
  ]
  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-logo">
          VANORA <small>ADMINISTRATION</small>
        </div>
        <nav>
          {tabs.map((x, i) => (
            <button
              key={x}
              onClick={() => setTab(x)}
              className={tab === x ? "active" : ""}
            >
              <Icon
                name={
                  ([
                    "home",
                    "calendar",
                    "user",
                    "star",
                    "spark",
                    "journal",
                    "bell",
                    "gift",
                    "settings",
                  ] as IconName[])[i]
                }
              />
              {x}
              {x === "Synchronisations" && <i>3</i>}
            </button>
          ))}
        </nav>
        <button className="back-app" onClick={() => go("account")}>
          <Icon name="back" /> Retour à l’app
        </button>
      </aside>
      <main className="admin-main">
        <header>
          <div>
            <span>VANORA · PARIS</span>
            <h1>{tab}</h1>
          </div>
          <div className="admin-user">
            <div>CM</div>
            <span>
              Camille Martin<small>Administratrice</small>
            </span>
          </div>
        </header>
        {tab === "Tableau de bord" ? (
          <>
            <section className="admin-metrics">
              <article>
                <span>RÉSERVATIONS DU JOUR</span>
                <strong>8</strong>
                <small>6 confirmées · 2 en attente</small>
              </article>
              <article>
                <span>CLIENTS À ACCUEILLIR</span>
                <strong>14</strong>
                <small>Prochain rendez-vous à 10:30</small>
              </article>
              <article>
                <span>ACTIONS À TRAITER</span>
                <strong>5</strong>
                <small>3 synchronisations · 2 validations</small>
              </article>
            </section>
            <section className="admin-grid">
              <article className="admin-panel agenda-panel">
                <div className="panel-heading">
                  <div>
                    <span>AUJOURD’HUI</span>
                    <h2>Agenda</h2>
                  </div>
                  <button>Vue semaine</button>
                </div>
                {[
                  ["10:30", "Consultation privée", "Léa Morel"],
                  ["12:00", "Immersion signature", "Tom Bernard · 2 pers."],
                  ["14:30", "Le langage des matières", "Camille Martin"],
                  ["17:00", "Découverte en duo", "Ana & Léo"],
                ].map((x, i) => (
                  <div className="appointment" key={x[0]}>
                    <span>{x[0]}</span>
                    <i className={`appointment-line tone-${i}`} />
                    <div>
                      <b>{x[1]}</b>
                      <small>{x[2]}</small>
                    </div>
                    <em>{i === 1 ? "En attente" : "Confirmé"}</em>
                  </div>
                ))}
              </article>
              <article className="admin-panel">
                <div className="panel-heading">
                  <div>
                    <span>À TRAITER</span>
                    <h2>Synchronisations</h2>
                  </div>
                  <i className="error-count">3</i>
                </div>
                <div className="sync-error">
                  <Icon name="close" />
                  <div>
                    <b>Commande Shopify non rapprochée</b>
                    <small>VN-240291 · Il y a 8 min</small>
                  </div>
                </div>
                <div className="sync-error">
                  <Icon name="close" />
                  <div>
                    <b>Profil client incomplet</b>
                    <small>Réservation VA-1848</small>
                  </div>
                </div>
                <button className="admin-link">
                  Voir les erreurs <Icon name="arrow" />
                </button>
              </article>
            </section>
            <section className="admin-panel">
              <div className="panel-heading">
                <div>
                  <span>ACTIVITÉ</span>
                  <h2>Actions récentes</h2>
                </div>
                <button>Journal complet</button>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Client / objet</th>
                    <th>Collaborateur</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      Correction de points{" "}
                      <span className="status success">Validée</span>
                    </td>
                    <td>Amélie Roux</td>
                    <td>Sarah L.</td>
                    <td>Aujourd’hui, 09:42</td>
                  </tr>
                  <tr>
                    <td>
                      Attribution VIP <span className="status">Justifiée</span>
                    </td>
                    <td>Marc Delon</td>
                    <td>Camille M.</td>
                    <td>Hier, 18:12</td>
                  </tr>
                </tbody>
              </table>
            </section>
          </>
        ) : (
          <AdminModule tab={tab} />
        )}
      </main>
    </div>
  )
}

function AdminModule({ tab }: { tab: string }) {
  const copy: Record<string, [string, string, string[]]> = {
    Agenda: [
      "Agenda des expériences",
      "Gérez les horaires, les capacités, les conseillers et les fermetures.",
      ["Vue jour", "Vue semaine", "Vue liste"],
    ],
    Clients: [
      "Fiches clients",
      "Consultez les commandes, réservations, consentements et notes internes.",
      ["Tous les clients", "Nouveaux", "VIP"],
    ],
    "Fidélité & VIP": [
      "Règles de fidélité",
      "Simulez les paliers, corrigez les points et attribuez les statuts avec motif.",
      ["Règles", "Historique", "Simulation"],
    ],
    Événements: [
      "Événements privés",
      "Gérez capacités, invitations, participants et présences.",
      ["À venir", "Brouillons", "Terminés"],
    ],
    Contenus: [
      "Journal & sorties",
      "Publiez articles, actualités et lancements liés au catalogue.",
      ["Articles", "Actualités", "Sorties"],
    ],
    Campagnes: [
      "Campagnes",
      "Préparez un aperçu, envoyez un test et programmez vos communications.",
      ["Brouillons", "Programmées", "Journal d’envoi"],
    ],
    Promotions: [
      "Codes promotionnels",
      "Définissez montant, période, éligibilité, limites et règles de cumul.",
      ["Actifs", "Planifiés", "Expirés"],
    ],
    Synchronisations: [
      "Erreurs à traiter",
      "Analysez et résolvez les écarts entre VANORA et Shopify.",
      ["Ouvertes", "Résolues", "Journal"],
    ],
  }
  const [title, desc, filters] = copy[tab]
  return (
    <>
      <div className="module-head">
        <div>
          <h2>{title}</h2>
          <p>{desc}</p>
        </div>
        <Button icon="plus">Créer</Button>
      </div>
      <div className="admin-filters">
        {filters.map((x, i) => (
          <button className={i === 0 ? "active" : ""} key={x}>
            {x}
          </button>
        ))}
      </div>
      <section className="admin-panel empty-module">
        <div className="module-illustration">
          <Icon name="settings" size={30} />
        </div>
        <h3>Vue {filters[0].toLowerCase()}</h3>
        <p>
          Ce module illustre l’architecture prévue et les états de gestion
          sensibles avec confirmation, motif et historique.
        </p>
        <Button variant="outline">Ouvrir un exemple</Button>
      </section>
    </>
  )
}

// Reprise du preloader du site (snippets/vanora-preloader.liquid) : sceau gravé sur travertin,
// joué une seule fois à l'arrivée dans l'application.
function EntryPreloader() {
  const [phase, setPhase] = useState<"running" | "leaving" | "done">(() =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "done"
      : "running",
  )
  useEffect(() => {
    if (phase === "done") return
    const leave = setTimeout(() => setPhase("leaving"), 2600)
    const remove = setTimeout(() => setPhase("done"), 3300)
    return () => {
      clearTimeout(leave)
      clearTimeout(remove)
    }
  }, [])
  if (phase === "done") return null
  return (
    <div
      className={`vanora-entry is-running${
        phase === "leaving" ? " is-leaving" : ""
      }`}
      aria-hidden="true"
    >
      <div className="vanora-entry__seal">
        <span className="vanora-entry__mark vanora-entry__mark--edge" />
        <span className="vanora-entry__mark vanora-entry__mark--cut" />
        <span className="vanora-entry__mark vanora-entry__mark--light" />
      </div>
    </div>
  )
}

function App() {
  // « #inscription » dans l'adresse ouvre directement le parcours d'inscription
  const [screen, setScreen] = useState<Screen>(() =>
    window.location.hash === "#inscription" ? "onboarding" : "home",
  )
  const [productHandle, setProductHandle] = useState(products[0].handle)
  const [collection, setCollection] = useState("nouveautes")
  const [articleId, setArticleId] = useState(journal[0].id)
  const [query, setQuery] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" })
  }, [screen, productHandle, articleId, query])
  const go = (next: Screen) => setScreen(next)
  const openProduct: OpenProduct = (handle) => {
    setProductHandle(handle)
    setScreen("product")
  }
  const openArticle = (id: string) => {
    setArticleId(id)
    setScreen("article")
  }
  const chooseCollection = (handle: string) => {
    setCollection(handle)
    setQuery("")
  }
  const submitSearch = (q: string) => {
    setQuery(q)
    setScreen("shop")
  }
  const openCollection = (handle: string) => {
    chooseCollection(handle)
    setScreen("shop")
  }
  const screens: Record<Screen, ReactNode> = {
    home: (
      <Home
        go={go}
        openProduct={openProduct}
        openCollection={openCollection}
        openArticle={openArticle}
      />
    ),
    shop: (
      <Shop
        go={go}
        openProduct={openProduct}
        collection={collection}
        setCollection={chooseCollection}
        query={query}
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
    discovery: <Discovery go={go} />,
    cart: <Cart go={go} />,
    checkout: <Checkout go={go} />,
    order: <Order go={go} />,
    experiences: <Experiences go={go} />,
    booking: <Booking go={go} />,
    "booking-confirmed": <BookingConfirmed go={go} />,
    journal: <Journal go={go} openArticle={openArticle} />,
    article: (
      <Article
        key={articleId}
        go={go}
        article={journal.find((a) => a.id === articleId)!}
        openArticle={openArticle}
        openProduct={openProduct}
        openCollection={openCollection}
      />
    ),
    launch: <Launch go={go} />,
    account: <Account go={go} openProduct={openProduct} />,
    onboarding: <Onboarding go={go} />,
    loyalty: <Loyalty go={go} />,
    vip: <Vip go={go} />,
    gift: <Gift go={go} />,
    ai: <AIAdvisor go={go} />,
    notifications: <Notifications go={go} />,
    preferences: <Preferences go={go} />,
    admin: <Admin go={go} />,
  }
  const noNav: Screen[] = [
    "onboarding",
    "article",
    "cart",
    "checkout",
    "order",
    "booking",
    "booking-confirmed",
    "product",
    "discovery",
    "launch",
    "loyalty",
    "vip",
    "gift",
    "ai",
    "notifications",
    "preferences",
    "admin",
  ]
  return (
    <SearchContext.Provider value={() => setSearchOpen(true)}>
      <div className={screen === "admin" ? "app admin-mode" : "app"}>
        <StoneFilters />
        <EntryPreloader />
        {screens[screen]}
        {!noNav.includes(screen) && (
          <BottomNav current={screen} onNavigate={go} />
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
    </SearchContext.Provider>
  )
}

export default App
