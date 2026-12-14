import { useEffect, useRef, useState } from "react"

type Family = { label: string; color: string; image: string; notes: string }

// « Votre famille olfactive » : un éventail de mouillettes (les touches à parfum en papier).
// - Vrai défilement natif au doigt, chaque mouillette se cale au centre (aucun saut de position).
// - La mouillette du centre se lève et se redresse, les autres s'inclinent en éventail : calculé par le
//   navigateur à partir du défilement lui-même, sans script.
// - Fil automatique : la barre se remplit, puis la mouillette suivante vient au centre.
//   Au toucher tout se fige ; le fil repart après quelques secondes sans contact.
const IDLE_AFTER_TOUCH = 5000
const STEP_SECONDS = 3.2

export function FamiliesRail({ families, onOpen }: { families: Family[]; onOpen: (label: string) => void }) {
  const track = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLElement>(null)
  const progress = useRef(0)
  const idleTimer = useRef(0)
  const frame = useRef(0)
  const [index, setIndex] = useState(0)
  const [held, setHeld] = useState(false)
  const [visible, setVisible] = useState(true)
  const [round, setRound] = useState(0)
  const reduced =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  const running = families.length > 1 && !reduced && !held && visible

  // Rangée calée à gauche (comme le titre) : la famille active est celle alignée sur le bord gauche
  const EDGE = 20
  const goTo = (i: number) => {
    const el = track.current
    const item = el?.children[i] as HTMLElement | undefined
    if (!el || !item) return
    const max = el.scrollWidth - el.clientWidth
    const target = Math.min(Math.max(0, item.offsetLeft - EDGE), max)
    // Les dernières bulles ne peuvent pas venir au bord : on les active sans bouger la rangée
    if (Math.abs(target - el.scrollLeft) < 2) setIndex(i)
    else el.scrollTo({ left: target, behavior: "smooth" })
  }

  const onScroll = () => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const el = track.current
      if (!el) return
      const edge = el.scrollLeft + EDGE
      let best = 0
      let gap = Infinity
      Array.from(el.children).forEach((child, i) => {
        const d = Math.abs((child as HTMLElement).offsetLeft - edge)
        if (d < gap) {
          gap = d
          best = i
        }
      })
      const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2
      setIndex((current) => (atEnd && current >= best ? current : best))
    })
  }

  const hold = () => {
    setHeld(true)
    clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => {
      setHeld(false)
      setRound((r) => r + 1)
    }, IDLE_AFTER_TOUCH)
  }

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
    progress.current = 0
    if (bar.current) bar.current.style.transform = "scaleX(0)"
  }, [index, round])

  useEffect(() => {
    if (!running) return
    let last = performance.now()
    let raf = 0
    let asked = false
    const tick = (now: number) => {
      progress.current = Math.min(1, progress.current + (now - last) / (STEP_SECONDS * 1000))
      last = now
      if (bar.current) bar.current.style.transform = `scaleX(${progress.current})`
      if (progress.current >= 1 && !asked) {
        asked = true
        goTo(index + 1 < families.length ? index + 1 : 0)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, index, round, families.length])

  const active = families[index]
  if (!active) return null
  return (
    <div className="fr">
      <div
        className="fr-track"
        ref={track}
        onScroll={onScroll}
        onTouchStart={hold}
        onPointerDown={hold}
        onWheel={hold}
        aria-roledescription="carrousel"
      >
        {families.map((f, i) => (
          <button
            key={f.label}
            className={i === index ? "fp is-active" : "fp"}
            style={{ ["--c1" as string]: f.color }}
            onClick={() => (i === index ? onOpen(f.label) : goTo(i))}
            aria-label={i === index ? `Ouvrir la famille ${f.label}` : `Voir : ${f.label}`}
          >
            <span className="fp-orb" aria-hidden="true">
              <span className="fp-media" aria-hidden="true">
                {/* Bichromie dans la couleur de la famille ; la photo se colore quand l'affiche arrive au centre */}
                <img className="fp-duo" src={f.image} alt="" loading={i < 4 ? "eager" : "lazy"} decoding="async" draggable={false} />
                <img className="fp-true" src={f.image} alt="" loading={i < 4 ? "eager" : "lazy"} decoding="async" draggable={false} />
              </span>
            </span>
            <span className="fp-name" aria-hidden="true" style={{ ["--len" as string]: String([...f.label].length) }}>
              {[...f.label].map((ch, k) => (
                <span key={k} style={{ ["--k" as string]: String(k) }}>
                  {ch}
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>
      <div className="hc-thread fr-thread" aria-hidden="true">
        <span className="hc-bars">
          {families.map((f, i) => (
            <span key={f.label} className={i < index ? "is-done" : ""} onClick={() => goTo(i)}>
              {i === index && !reduced && <i ref={bar} />}
            </span>
          ))}
        </span>
      </div>
    </div>
  )
}
