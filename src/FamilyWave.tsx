import { useEffect, useRef, useState, type PointerEvent } from "react"

type Family = { label: string; image: string; color: string }

// « Votre famille olfactive » : les matières bord à bord, sur toute la largeur de l'écran.
// - Le doigt glisse : les tranches se gonflent sous lui comme une vague, sans palier ; au lâcher, la plus proche s'ouvre.
// - Un toucher sur une tranche fermée l'ouvre ; sur la tranche ouverte, il mène à ses parfums.
// - À l'arrivée à l'écran, les tranches montent l'une après l'autre. Ensuite rien ne bouge sans le doigt.
const OPEN = 7

export function FamilyWave({ families, onOpen }: { families: Family[]; onOpen: (label: string) => void }) {
  const row = useRef<HTMLDivElement>(null)
  const start = useRef<number | null>(null)
  const slid = useRef(false)
  const [open, setOpen] = useState(0)

  useEffect(() => {
    const el = row.current
    if (!el) return
    const seen = new IntersectionObserver(
      ([entry]) => {
        // Pendant le chargement la page est encore courte et la rangée semble visible : on attend la vraie arrivée
        if (!entry.isIntersecting || document.documentElement.classList.contains("app-entering")) return
        el.classList.add("is-in")
        seen.disconnect()
      },
      { threshold: 0.25 },
    )
    seen.observe(el)
    return () => seen.disconnect()
  }, [])

  const down = (e: PointerEvent) => {
    start.current = e.clientX
    slid.current = false
  }
  const move = (e: PointerEvent) => {
    const el = row.current
    if (!el || start.current === null) return
    if (!slid.current && Math.abs(e.clientX - start.current) < 8) return
    slid.current = true
    el.classList.add("is-sliding")
    // Position du doigt exprimée en tranches ; chaque largeur dépend de sa distance au doigt
    const at = Math.min(Math.max((e.clientX - el.offsetLeft) / el.offsetWidth, 0), 1) * families.length - 0.5
    Array.from(el.children).forEach((child, i) => {
      ;(child as HTMLElement).style.flexGrow = String(1 + (OPEN - 1) * Math.exp(-((i - at) ** 2) / 0.7))
    })
    setOpen(Math.min(Math.max(Math.round(at), 0), families.length - 1))
  }
  const end = () => {
    start.current = null
    const el = row.current
    if (!el) return
    el.classList.remove("is-sliding")
    Array.from(el.children).forEach((child) => ((child as HTMLElement).style.flexGrow = ""))
  }

  return (
    <div className="fw" ref={row} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {families.map((f, i) => (
        <button
          key={f.label}
          className={i === open ? "fw-slice is-open" : "fw-slice"}
          style={{ background: f.color, ["--k" as string]: String(i) }}
          aria-label={i === open ? `Voir les parfums : ${f.label}` : f.label}
          onClick={() => {
            if (slid.current) return
            if (i === open) onOpen(f.label)
            else setOpen(i)
          }}
        >
          <img src={f.image} alt="" loading="lazy" decoding="async" draggable={false} />
          <span className="fw-side" aria-hidden="true">{f.label}</span>
          <span className="fw-name" aria-hidden="true">
            <b>{f.label}</b>
            <small>Voir les parfums</small>
          </span>
        </button>
      ))}
    </div>
  )
}
