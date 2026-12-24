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
// Un seul mécanisme pour toute l'app. Les positions viennent de l'IntersectionObserver, qui les calcule hors du
// défilement : aucune mesure n'est demandée au navigateur pendant que le doigt fait défiler la page.
// Un bloc déjà visible n'est jamais masqué ; un bloc dépassé par un défilement rapide s'affiche aussitôt.
const REVEAL =
  ".section-heading, .product-card, .editorial-card, .journal-row, .journal-lead, .olfactory > .eyebrow, .olfactory > h2, .olfactory-visual, .olfactory-character, .product-facts, .pdp-services, .same-house-seal, .experience-list article, .reward-card, .account-tiles button, .insert, .launch-card, .stone-ticket, .private-event, .niche, .atelier-advisor, .circle-pass, .createur-words blockquote, .promo-more, .reco, .circle-perks li, .circle-door, .home-world, .event-poster, .vbr, .stone-strip, .pdp-perfumer"

let observer: IntersectionObserver | null = null
const seen = new WeakSet<Element>()

function reveal(node: HTMLElement, delay: number) {
  node.style.setProperty("--rv-delay", `${delay}ms`)
  node.classList.add("rv-in")
  window.setTimeout(() => {
    node.classList.remove("rv", "rv-in")
    node.style.removeProperty("--rv-delay")
  }, 700 + delay)
}

function onIntersect(entries: IntersectionObserverEntry[]) {
  let i = 0
  for (const entry of entries) {
    const node = entry.target as HTMLElement
    const r = entry.boundingClientRect
    const waiting = node.classList.contains("rv")
    if (!waiting) {
      // Première mesure : seul ce qui est encore sous l'écran attend son tour
      if (!entry.isIntersecting && r.height > 0 && r.top >= innerHeight) node.classList.add("rv")
      else observer?.unobserve(node)
    } else if (entry.isIntersecting) {
      observer?.unobserve(node)
      if (r.top < innerHeight * 0.55) node.classList.remove("rv")
      else reveal(node, Math.min(i++, 3) * 50)
    } else if (r.bottom < 0) {
      observer?.unobserve(node)
      node.classList.remove("rv")
    }
  }
}

function watch(node: HTMLElement) {
  if (seen.has(node)) return
  seen.add(node)
  // Rangée qui défile de côté : elle arrive d'un bloc, jamais carte par carte sous le doigt
  if (node.closest(".admin-mode") || node.parentElement?.closest(".horizontal-list, .event-rail, .hc-track")) return
  observer?.observe(node)
}

export function startReveals() {
  if (reducedMotion() || !("IntersectionObserver" in window)) return () => {}
  observer = new IntersectionObserver(onIntersect, { rootMargin: "0px 0px 4% 0px" })
  const scan = (root: Element | Document) => {
    if (root instanceof HTMLElement && root.matches(REVEAL)) watch(root)
    root.querySelectorAll<HTMLElement>(REVEAL).forEach(watch)
  }
  // Seuls les éléments ajoutés sont examinés, pas toute la page à chaque changement
  const mutations = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) if (node instanceof Element) scan(node)
  })
  mutations.observe(document.body, { childList: true, subtree: true })
  scan(document)
  return () => {
    mutations.disconnect()
    observer?.disconnect()
    observer = null
  }
}

// --- Animations en boucle : en pause dès que leur section sort de l'écran
export function startOffscreenPause() {
  if (!("IntersectionObserver" in window)) return () => {}
  const visible = new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.target.classList.toggle("is-off", !e.isIntersecting)
    },
    { rootMargin: "25% 0px 25% 0px" },
  )
  const watched = new WeakSet<Element>()
  let pending = 0
  const scan = () => {
    pending = 0
    document.querySelectorAll(".app > main > *, .app > main > .section > *").forEach((el) => {
      if (watched.has(el)) return
      watched.add(el)
      visible.observe(el)
    })
  }
  const mutations = new MutationObserver(() => {
    pending ||= window.setTimeout(scan, 200)
  })
  mutations.observe(document.body, { childList: true, subtree: true })
  scan()
  return () => {
    mutations.disconnect()
    visible.disconnect()
    clearTimeout(pending)
  }
}

// --- Retour par glissement depuis le bord gauche, comme dans les apps iPhone.
// Un repère suit le doigt ; relâché assez loin (ou d'un geste vif), on revient à l'écran précédent.
export function startEdgeBack(canGoBack: () => boolean, goBack: () => void) {
  let x0 = 0
  let y0 = 0
  let t0 = 0
  let dx = 0
  let state: "idle" | "maybe" | "drag" = "idle"
  let hint: HTMLElement | null = null
  const place = () => {
    if (!hint) return
    const p = Math.min(dx / 90, 1)
    hint.style.transform = `translate3d(${-44 + p * 60}px, 0, 0) scale(${0.7 + p * 0.3})`
    hint.style.opacity = String(p)
    hint.classList.toggle("is-ready", p === 1)
  }
  const end = (go: boolean) => {
    const node = hint
    hint = null
    state = "idle"
    if (node) {
      node.classList.add("is-leaving")
      node.style.opacity = "0"
      node.style.transform = `translate3d(${go ? 40 : -44}px, 0, 0) scale(.8)`
      window.setTimeout(() => node.remove(), 260)
    }
    if (go) goBack()
  }
  const start = (e: TouchEvent) => {
    if (state !== "idle" || e.touches.length !== 1) return
    const t = e.touches[0]
    if (t.clientX > 22 || !canGoBack()) return
    x0 = t.clientX
    y0 = t.clientY
    t0 = performance.now()
    dx = 0
    state = "maybe"
  }
  const move = (e: TouchEvent) => {
    if (state === "idle") return
    const t = e.touches[0]
    dx = Math.max(0, t.clientX - x0)
    const dy = Math.abs(t.clientY - y0)
    if (state === "maybe") {
      if (dy > 10 && dy > dx) state = "idle"
      else if (dx > 10) {
        state = "drag"
        hint = document.createElement("span")
        hint.className = "edge-back"
        hint.style.top = `${y0 - 22}px`
        document.body.appendChild(hint)
      }
    }
    if (state === "drag") {
      if (e.cancelable) e.preventDefault()
      place()
    }
  }
  const stop = () => {
    if (state === "drag") end(dx > 90 || (dx > 45 && performance.now() - t0 < 260))
    state = "idle"
  }
  const cancel = () => (state === "drag" ? end(false) : void (state = "idle"))
  document.addEventListener("touchstart", start, { passive: true })
  document.addEventListener("touchmove", move, { passive: false })
  document.addEventListener("touchend", stop)
  document.addEventListener("touchcancel", cancel)
  return () => {
    document.removeEventListener("touchstart", start)
    document.removeEventListener("touchmove", move)
    document.removeEventListener("touchend", stop)
    document.removeEventListener("touchcancel", cancel)
    hint?.remove()
  }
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
