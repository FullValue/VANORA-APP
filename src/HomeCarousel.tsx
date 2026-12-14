import { useEffect, useRef, useState, type ReactNode } from "react"
import type { HomeCard } from "./backend"

// Carrousel d'accueil « À la une ».
// - Vrai défilement natif au doigt, calé sur la carte du centre (aucun saut de position, aucune copie).
// - Profondeur et parallaxe calculées par le navigateur à partir du défilement lui-même (sans script).
// - Fil automatique : la barre de la carte active se remplit ; pleine, la carte suivante glisse au centre.
//   Au toucher, le fil se fige ; il repart après quelques secondes sans contact.
// - En fin de série, retour fluide à la première carte.
const IDLE_AFTER_TOUCH = 5000

export function HomeCarousel({
  cards,
  autoplay = true,
  seconds = 5,
  onOpen,
  preview = false,
  media,
}: {
  cards: HomeCard[]
  autoplay?: boolean
  seconds?: number
  onOpen: (card: HomeCard) => void
  preview?: boolean
  // Visuel animé à la place de l'image, pour les cartes qui en ont un (créateurs)
  media?: (card: HomeCard) => ReactNode
}) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [held, setHeld] = useState(false)
  const [visible, setVisible] = useState(true)
  // Change à chaque reprise : relance le fil de la carte active depuis le début
  const [round, setRound] = useState(0)
  const idleTimer = useRef(0)
  const frame = useRef(0)
  const many = cards.length > 1
  const reduced =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  const running = many && autoplay && !reduced && !held && visible

  const goTo = (i: number) => {
    const el = track.current
    const card = el?.children[i] as HTMLElement | undefined
    if (!el || !card) return
    el.scrollTo({ left: card.offsetLeft + card.offsetWidth / 2 - el.clientWidth / 2, behavior: "smooth" })
  }

  // Carte au centre, lue à chaque image du défilement (lecture seule)
  const onScroll = () => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const el = track.current
      if (!el) return
      const center = el.scrollLeft + el.clientWidth / 2
      let best = 0
      let gap = Infinity
      Array.from(el.children).forEach((child, i) => {
        const c = child as HTMLElement
        const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - center)
        if (d < gap) {
          gap = d
          best = i
        }
      })
      setIndex((current) => (current === best ? current : best))
    })
  }

  // Contact : le fil se fige, puis repart après un temps sans toucher
  const hold = () => {
    setHeld(true)
    clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => {
      setHeld(false)
      setRound((r) => r + 1)
    }, IDLE_AFTER_TOUCH)
  }

  // Hors écran ou app en arrière-plan : le fil attend
  useEffect(() => {
    const el = track.current
    if (!el) return
    const seen = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting && !document.hidden), {
      threshold: 0.4,
    })
    seen.observe(el)
    const onVisibility = () => setVisible(!document.hidden)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      seen.disconnect()
      document.removeEventListener("visibilitychange", onVisibility)
      clearTimeout(idleTimer.current)
      cancelAnimationFrame(frame.current)
    }
  }, [])

  useEffect(() => {
    setIndex(0)
    track.current?.scrollTo({ left: 0 })
  }, [cards.length])

  const duration = Math.min(Math.max(seconds, 2), 15)
  const bar = useRef<HTMLElement>(null)
  const progress = useRef(0)

  // Nouvelle carte au centre, ou reprise après un contact : le fil repart de zéro
  useEffect(() => {
    progress.current = 0
    if (bar.current) bar.current.style.transform = "scaleX(0)"
  }, [index, round])

  // Le fil avance image par image tant qu'il tourne ; plein, la carte suivante glisse au centre
  useEffect(() => {
    if (!running) return
    let last = performance.now()
    let raf = 0
    let asked = false
    const tick = (now: number) => {
      progress.current = Math.min(1, progress.current + (now - last) / (duration * 1000))
      last = now
      if (bar.current) bar.current.style.transform = `scaleX(${progress.current})`
      if (progress.current >= 1 && !asked) {
        asked = true
        goTo(index + 1 < cards.length ? index + 1 : 0)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, index, round, duration, cards.length])

  if (cards.length === 0) return null
  return (
    <div className={`hc${preview ? " hc--preview" : ""}${running ? "" : " is-paused"}`}>
      <div
        className="hc-track"
        ref={track}
        onScroll={onScroll}
        onTouchStart={hold}
        onPointerDown={hold}
        onWheel={hold}
        aria-roledescription="carrousel"
      >
        {cards.map((card, i) => {
          const strength = Math.min(Math.max(Number(card.overlay ?? 45), 0), 100) / 100
          const custom = media?.(card)
          return (
            <button
              key={card.id}
              className={`hc-card hc-${card.text_position || "bas-gauche"}${i === index ? " is-active" : ""}`}
              onClick={() => (i === index ? onOpen(card) : goTo(i))}
              aria-label={i === index ? undefined : `Voir : ${card.title}`}
              style={{ color: card.text_color || "#ffffff" }}
            >
              <span className="hc-media" aria-hidden="true">
                {custom ? (
                  custom
                ) : card.image ? (
                  <img src={card.image} alt="" loading={i <= 1 ? "eager" : "lazy"} decoding="async" draggable={false} />
                ) : (
                  <span className="hc-stone" />
                )}
              </span>
              <span className="hc-shade" style={{ ["--hc-shade" as string]: String(strength) }} aria-hidden="true" />
              <span className="hc-copy">
                <span className="hc-line">
                  <b>{card.title}</b>
                </span>
                {card.subtitle && (
                  <span className="hc-line">
                    <small>{card.subtitle}</small>
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>
      {many && (
        <div className="hc-thread" aria-hidden="true">
          <span className="hc-count">
            <b key={index}>{String(index + 1).padStart(2, "0")}</b>
            <i>/ {String(cards.length).padStart(2, "0")}</i>
          </span>
          <span className="hc-bars">
            {cards.map((card, i) => (
              <span key={card.id} className={i < index ? "is-done" : ""} onClick={() => goTo(i)}>
                {i === index && autoplay && !reduced && <i ref={bar} />}
              </span>
            ))}
          </span>
        </div>
      )}
    </div>
  )
}
