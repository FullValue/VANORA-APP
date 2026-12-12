// Mouvement de l'app : transitions d'écran, apparitions au défilement, images préchargées.
// Tout est facultatif : sans prise en charge, ou si l'utilisateur réduit les animations,
// l'app change d'écran immédiatement.
import { flushSync } from "react-dom"

export type NavDirection = "forward" | "back" | "tab"

type Transition = { finished: Promise<void>; ready?: Promise<void>; skipTransition: () => void }
type TransitionDocument = Document & {
  startViewTransition?: (update: () => void) => Transition
}

export const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

// Dernier élément touché : sert à faire « voyager » la photo du parfum vers sa fiche
let lastTouched: Element | null = null
document.addEventListener(
  "pointerdown",
  (e) => {
    lastTouched = e.target as Element
  },
  { capture: true, passive: true },
)

const HERO = "product-hero"
let running: Transition | null = null

function cardImage(handle: string, from: ParentNode | Element | null) {
  const selector = `[data-handle="${CSS.escape(handle)}"]`
  const card =
    from instanceof Element ? from.closest<HTMLElement>(selector) : null
  if (card) return card.querySelector<HTMLElement>("img")
  // Au retour : la carte du parfum la plus proche du centre de l'écran
  let best: HTMLElement | null = null
  let bestGap = Infinity
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    const r = el.getBoundingClientRect()
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue
    const gap = Math.abs(r.top + r.height / 2 - innerHeight / 2)
    if (gap < bestGap) {
      bestGap = gap
      best = el.querySelector<HTMLElement>("img")
    }
  }
  return best
}

// Change d'écran avec une transition. `update` modifie l'état React ; `settle` s'exécute
// juste après le rendu (défilement à restaurer) et avant que le nouvel écran soit montré.
export function screenTransition(
  direction: NavDirection,
  update: () => void,
  settle: () => void,
  hero?: { handle: string; when: "leaving" | "arriving" },
) {
  const doc = document as TransitionDocument
  if (!doc.startViewTransition || reducedMotion()) {
    flushSync(update)
    settle()
    tagReveals()
    return
  }
  const root = document.documentElement
  let tagged: HTMLElement | null = null
  const onProductPage = Boolean(document.querySelector(".pdp-gallery"))
  if (hero?.when === "leaving" && !onProductPage) {
    tagged = cardImage(hero.handle, lastTouched)
    if (tagged) tagged.style.viewTransitionName = HERO
  }
  running?.skipTransition()
  root.dataset.nav = direction
  const transition = doc.startViewTransition(() => {
    if (tagged) tagged.style.viewTransitionName = ""
    tagged = null
    flushSync(update)
    settle()
    tagReveals()
    if (hero?.when === "arriving" && !document.querySelector(".pdp-gallery")) {
      tagged = cardImage(hero.handle, null)
      if (tagged) tagged.style.viewTransitionName = HERO
    }
  })
  running = transition
  // Une transition interrompue par la suivante rejette aussi « ready » : sans conséquence, on l'ignore
  void transition.ready?.catch(() => {})
  void transition.finished
    .catch(() => {})
    .then(() => {
      if (tagged) tagged.style.viewTransitionName = ""
      if (running === transition) {
        running = null
        delete root.dataset.nav
      }
    })
}

// --- Apparition au défilement
// Les blocs sous la ligne de flottaison montent doucement quand ils entrent à l'écran.
// Ceux déjà visibles ne sont jamais masqués : la transition d'écran suffit.
const REVEAL =
  ".section-heading, .product-card, .editorial-card, .journal-row, .journal-lead, .maison-card, .olfactory > .eyebrow, .olfactory > h2, .olfactory-visual, .olfactory-character, .product-facts, .pdp-services, .same-house-seal, .experience-list article, .reward-card, .account-tiles button, .insert, .launch-card, .stone-ticket, .private-event, .niche, .atelier-advisor, .circle-pass, .createur-tile, .createur-words blockquote, .promo-more, .reco, .circle-perks li, .circle-door, .launch-card, .home-world, .event-poster"

let observer: IntersectionObserver | null = null
const seen = new WeakSet<Element>()

function reveal(el: Element, delay: number) {
  const node = el as HTMLElement
  node.style.setProperty("--rv-delay", `${delay}ms`)
  node.classList.add("rv-in")
  observer?.unobserve(el)
  const done = () => {
    node.removeEventListener("transitionend", onEnd)
    node.classList.remove("rv", "rv-in")
    node.style.removeProperty("--rv-delay")
  }
  // Seule la fin de sa propre transition compte, pas celle d'un élément qu'il contient
  const onEnd = (e: TransitionEvent) => {
    if (e.target === node && e.propertyName === "transform") done()
  }
  node.addEventListener("transitionend", onEnd)
  // Filet de sécurité si la transition n'a pas lieu (élément retiré, onglet masqué)
  window.setTimeout(done, 1400 + delay)
}

export function tagReveals() {
  if (reducedMotion() || !("IntersectionObserver" in window)) return
  observer ??= new IntersectionObserver(
    (entries) => {
      let i = 0
      for (const entry of entries) {
        if (!entry.isIntersecting || !entry.target.classList.contains("rv")) continue
        reveal(entry.target, Math.min(i++, 5) * 70)
        // Dans une liste qui défile de côté, toute la rangée apparaît d'un coup :
        // les cartes encore hors champ à droite sont prêtes quand on glisse
        const row = entry.target.parentElement
        if (row && row.scrollWidth > row.clientWidth + 4)
          for (const sibling of row.children)
            if (sibling !== entry.target && sibling.classList.contains("rv") && !sibling.classList.contains("rv-in"))
              reveal(sibling, Math.min(i++, 5) * 70)
      }
    },
    { rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
  )
  for (const el of document.querySelectorAll(REVEAL)) {
    if (seen.has(el)) continue
    seen.add(el)
    if (el.closest(".admin-mode")) continue
    const r = el.getBoundingClientRect()
    if (r.top < innerHeight * 0.96 || r.height === 0) continue
    el.classList.add("rv")
    observer.observe(el)
  }
}

let scheduled = false
export function startReveals() {
  if (reducedMotion()) return () => {}
  const schedule = () => {
    if (scheduled) return
    scheduled = true
    requestAnimationFrame(() => {
      scheduled = false
      tagReveals()
    })
  }
  const mutations = new MutationObserver(schedule)
  mutations.observe(document.body, { childList: true, subtree: true })
  schedule()
  return () => mutations.disconnect()
}

// --- Images Shopify à la bonne taille : plus légères, donc plus vite affichées et mises en cache
export function sizedImage(url: string, width: number) {
  if (!url || !url.includes("cdn.shopify.com")) return url
  return /[?&]width=\d+/.test(url)
    ? url.replace(/([?&]width=)\d+/, `$1${width}`)
    : `${url}${url.includes("?") ? "&" : "?"}width=${width}`
}

const warmed = new Set<string>()
// Charge une image à l'avance (au toucher d'une carte) pour que la fiche s'ouvre déjà prête
export function warmImage(url: string | undefined) {
  if (!url || warmed.has(url)) return
  warmed.add(url)
  if (warmed.size > 400) warmed.clear()
  const img = new Image()
  img.decoding = "async"
  img.src = url
}

// Vignette qui s'envole vers le panier
export function flyToCart(from: Element | null, to: Element | null, src: string) {
  if (!from || !to || reducedMotion()) return
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const size = 64
  const ghost = document.createElement("img")
  ghost.src = src
  ghost.alt = ""
  ghost.className = "fly-ghost"
  ghost.style.left = `${a.left + a.width / 2 - size / 2}px`
  ghost.style.top = `${a.top + a.height / 2 - size / 2}px`
  document.body.appendChild(ghost)
  const dx = b.left + b.width / 2 - (a.left + a.width / 2)
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  const flight = ghost.animate(
    [
      { transform: "translate(0,0) scale(.6)", opacity: 0 },
      { transform: `translate(${dx * 0.2}px, ${dy * 0.45 - 40}px) scale(1.1)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${dx}px, ${dy}px) scale(.22)`, opacity: 0.4 },
    ],
    { duration: 720, easing: "cubic-bezier(.3,.7,.2,1)" },
  )
  flight.onfinish = () => {
    ghost.remove()
    to.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.28)" }, { transform: "scale(1)" }],
      { duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)" },
    )
  }
}
