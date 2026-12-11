import { useEffect, useRef, useState, type ReactNode } from "react"
import type { HomeCard } from "./backend"

// Carrousel d'accueil : cartes plein cadre, défilement au doigt et lecture automatique en boucle.
// Une copie de la dernière carte précède la première (et inversement) : arrivé sur une copie,
// le défilement saute sans animation sur la vraie carte, ce qui rend la boucle invisible.
const IDLE_AFTER_TOUCH = 6000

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
  const loop = cards.length > 1
  const slides = loop ? [cards[cards.length - 1], ...cards, cards[0]] : cards
  const holdUntil = useRef(0)
  const settleTimer = useRef(0)

  const step = () => {
    const el = track.current
    const first = el?.children[0] as HTMLElement | undefined
    const second = el?.children[1] as HTMLElement | undefined
    if (!el || !first) return 1
    return second ? second.offsetLeft - first.offsetLeft : first.offsetWidth
  }
  const jump = (slide: number, smooth: boolean) => {
    const el = track.current
    if (!el) return
    el.scrollTo({ left: slide * step(), behavior: smooth ? "smooth" : "auto" })
  }

  // Départ sur la vraie première carte
  useEffect(() => {
    if (loop) jump(1, false)
    setIndex(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.length])

  // Fin d'un défilement : on note la carte affichée, et on quitte les copies
  const onScroll = () => {
    clearTimeout(settleTimer.current)
    settleTimer.current = window.setTimeout(() => {
      const el = track.current
      if (!el) return
      const slide = Math.round(el.scrollLeft / step())
      if (!loop) {
        setIndex(Math.min(slide, cards.length - 1))
        return
      }
      if (slide === 0) jump(cards.length, false)
      else if (slide === cards.length + 1) jump(1, false)
      const real = slide === 0 ? cards.length - 1 : slide === cards.length + 1 ? 0 : slide - 1
      setIndex(real)
    }, 90)
  }

  // Lecture automatique : suspendue au toucher, hors écran, app en arrière-plan ou mouvements réduits
  useEffect(() => {
    if (!loop || !autoplay || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    let visible = true
    const seen = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting))
    if (track.current) seen.observe(track.current)
    const timer = window.setInterval(() => {
      if (!visible || document.hidden || Date.now() < holdUntil.current) return
      const el = track.current
      if (!el) return
      jump(Math.round(el.scrollLeft / step()) + 1, true)
    }, Math.min(Math.max(seconds, 2), 15) * 1000)
    return () => {
      clearInterval(timer)
      seen.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loop, autoplay, seconds, cards.length])

  const hold = () => {
    holdUntil.current = Date.now() + IDLE_AFTER_TOUCH
  }

  if (cards.length === 0) return null
  return (
    <div className={preview ? "hc hc--preview" : "hc"}>
      <div
        className="hc-track"
        ref={track}
        onScroll={onScroll}
        onTouchStart={hold}
        onPointerDown={hold}
        onWheel={hold}
        aria-roledescription="carrousel"
      >
        {slides.map((card, i) => {
          const copy = loop && (i === 0 || i === slides.length - 1)
          const strength = Math.min(Math.max(Number(card.overlay ?? 45), 0), 100) / 100
          return (
            <button
              key={`${card.id}-${i}`}
              className={`hc-card hc-${card.text_position || "bas-gauche"}`}
              onClick={() => onOpen(card)}
              aria-hidden={copy || undefined}
              tabIndex={copy ? -1 : undefined}
              style={{ color: card.text_color || "#ffffff" }}
            >
              {media?.(card) ? (
                media(card)
              ) : card.image ? (
                <img
                  src={card.image}
                  alt=""
                  loading={i <= 2 ? "eager" : "lazy"}
                  decoding="async"
                  draggable={false}
                />
              ) : (
                <span className="hc-stone" aria-hidden="true" />
              )}
              <span
                className="hc-shade"
                style={{ ["--hc-shade" as string]: String(strength) }}
                aria-hidden="true"
              />
              <span className="hc-copy">
                <b>{card.title}</b>
                {card.subtitle && <small>{card.subtitle}</small>}
              </span>
            </button>
          )
        })}
      </div>
      {loop && (
        <div className="hc-dots" aria-hidden="true">
          {cards.map((card, i) => (
            <i key={card.id} className={i === index ? "is-on" : ""} />
          ))}
        </div>
      )}
    </div>
  )
}
