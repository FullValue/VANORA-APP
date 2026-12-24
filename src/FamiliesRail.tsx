import { useEffect, useRef } from "react"

type Family = { label: string; color: string; image: string; notes: string }

// « Votre famille olfactive » : des bulles de tailles différentes, une grande puis deux petites, etc.
// - Vrai défilement natif au doigt ; la bulle coupée au bord droit montre qu'il y a une suite.
// - À l'arrivée à l'écran elles montent une à une, puis flottent doucement, chacune à son rythme.
// - Elles grossissent en entrant et la photo glisse dedans : calculé par le navigateur à partir du défilement.
// - Rien n'avance tout seul ; hors écran, le flottement s'arrête. Un toucher ouvre la famille.
export function FamiliesRail({ families, onOpen }: { families: Family[]; onOpen: (label: string) => void }) {
  const rail = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = rail.current
    if (!el) return
    const seen = new IntersectionObserver(
      ([entry]) => {
        // Pendant le chargement la page est encore courte et la rangée semble visible : on attend qu'elle le soit vraiment
        if (entry.isIntersecting && !document.documentElement.classList.contains("app-entering")) el.classList.add("is-in")
        el.classList.toggle("is-live", entry.isIntersecting)
      },
      { threshold: 0.15 },
    )
    seen.observe(el)
    return () => seen.disconnect()
  }, [])

  const columns: Family[][] = []
  for (let i = 0; i < families.length; ) {
    const size = columns.length % 2 === 0 ? 1 : 2
    columns.push(families.slice(i, i + size))
    i += size
  }

  let n = 0
  return (
    <div className="fb" ref={rail}>
      {columns.map((column, c) => (
        <div key={column[0].label} className={c % 2 === 0 ? "fb-col is-big" : "fb-col"}>
          {column.map((f) => {
            const k = n++
            return (
              <button key={f.label} className="fb-item" style={{ ["--k" as string]: String(k) }} onClick={() => onOpen(f.label)}>
                <span className="fb-grow">
                  <span className="fb-orb" style={{ background: f.color }}>
                    <img src={f.image} alt="" loading={k < 5 ? "eager" : "lazy"} decoding="async" draggable={false} />
                  </span>
                </span>
                <span className="fb-name">{f.label}</span>
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
