import { useMemo, useState, type ReactNode } from "react"

// Centre de notifications : le même fil pour les clients et pour l'équipe Vanora.
export type NotificationCategory =
  | "commande"
  | "remboursement"
  | "reservation"
  | "fidelite"
  | "carte_cadeau"
  | "sortie"
  | "message"
  | "annonce"
  | "promotion"
  | "faveur"
  | "vip"

export type CenterItem = {
  id: string
  category: NotificationCategory
  title: string
  body: string | null
  at: string
  read: boolean
  // Une ligne stockée peut être supprimée ; les annonces et le suivi sans compte, non
  removable: boolean
  // Rien à ouvrir : la ligne se lit sur place
  openable: boolean
}

const glyphs: Record<NotificationCategory, ReactNode> = {
  vip: <path d="M4 8.500 8 12l4-6.500L16 12l4-3.500-1.700 9.500H5.700L4 8.500ZM5.700 20h12.600" />,
  promotion: <path d="M12.6 3.5H20v7.400l-9.100 9.100-7.400-7.400 9.100-9.100ZM16.500 7.500h.01" />,
  faveur: <path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20Z" />,
  commande: <path d="M6.5 8h11l1 12h-13l1-12ZM9 8V6.5a3 3 0 0 1 6 0V8" />,
  remboursement: <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4.5V8h3.5M12 8v4l2.5 1.5" />,
  reservation: <path d="M5 6.5h14v13H5v-13ZM5 10.5h14M9 4v4M15 4v4" />,
  fidelite: <path d="m12 4 2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8L12 4Z" />,
  carte_cadeau: <path d="M4 9h16v11H4V9ZM12 9v11M4 13h16M12 9S10.5 4.5 8 5.5 8.5 9 12 9Zm0 0s1.5-4.5 4-3.5S15.5 9 12 9Z" />,
  sortie: <path d="M10 3.5h4M12 3.5v3M8.5 6.5h7l1.5 3v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9l1.500-3Z" />,
  message: <path d="M4 6h16v11H9l-5 3.500V6Z" />,
  annonce: <path d="M12 4a5.500 5.500 0 0 0-5.500 5.500c0 4.500-2 6-2 6h15s-2-1.500-2-6A5.500 5.500 0 0 0 12 4ZM10 19a2 2 0 0 0 4 0" />,
}

const labels: Record<NotificationCategory, string> = {
  vip: "Cercle VIP",
  promotion: "Promotions",
  faveur: "Faveurs",
  commande: "Commandes",
  remboursement: "Remboursements",
  reservation: "Réservations",
  fidelite: "Ma carte",
  carte_cadeau: "Cartes cadeaux",
  sortie: "Sorties",
  message: "Messages",
  annonce: "Annonces",
}

const dayLabel = (iso: string, now: Date) => {
  const day = new Date(iso)
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((start(now) - start(day)) / 86400000)
  if (days <= 0) return "Aujourd’hui"
  if (days === 1) return "Hier"
  if (days < 7) return "Cette semaine"
  if (days < 31) return "Ce mois-ci"
  return day.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
}

const timeLabel = (iso: string, now: Date) => {
  const minutes = Math.round((now.getTime() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return "À l’instant"
  if (minutes < 60) return `Il y a ${minutes} min`
  const date = new Date(iso)
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
  }
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })
}

export function CategoryIcon({ category }: { category: NotificationCategory }) {
  return (
    <span className={`nc-icon nc-icon--${category}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        {glyphs[category]}
      </svg>
    </span>
  )
}

type Props = {
  eyebrow: string
  title: string
  items: CenterItem[]
  // Catégories proposées en filtres, dans l'ordre d'affichage
  categories: NotificationCategory[]
  emptyTitle: string
  emptyText: string
  onOpen: (item: CenterItem) => void
  onReadAll: () => void
  onRemove: (item: CenterItem) => void
  footer?: ReactNode
}

export function NotificationCenter({
  eyebrow,
  title,
  items,
  categories,
  emptyTitle,
  emptyText,
  onOpen,
  onReadAll,
  onRemove,
  footer,
}: Props) {
  const [filter, setFilter] = useState<"all" | "unread" | NotificationCategory>("all")
  const now = useMemo(() => new Date(), [items])
  const unread = items.filter((n) => !n.read).length
  // Un filtre sans rien dedans n'apporte rien : seuls ceux qui ont du contenu s'affichent
  const present = categories.filter((c) => items.some((n) => n.category === c))
  const active = filter !== "all" && filter !== "unread" && !present.includes(filter) ? "all" : filter
  const visible = items.filter((n) =>
    active === "all" ? true : active === "unread" ? !n.read : n.category === active,
  )
  const groups: { label: string; items: CenterItem[] }[] = []
  for (const item of visible) {
    const label = dayLabel(item.at, now)
    const group = groups[groups.length - 1]
    if (group?.label === label) group.items.push(item)
    else groups.push({ label, items: [item] })
  }
  const chip = (value: typeof filter, label: string, count?: number) => (
    <button
      key={value}
      type="button"
      className={active === value ? "nc-chip is-active" : "nc-chip"}
      aria-pressed={active === value}
      onClick={() => setFilter(value)}
    >
      {label}
      {count ? <i>{count}</i> : null}
    </button>
  )
  return (
    <div className="nc">
      <header className="nc-head">
        <span className="nc-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <div className="nc-summary">
          <p>
            {unread > 0
              ? `${unread} non lue${unread > 1 ? "s" : ""}`
              : items.length > 0
                ? "Vous êtes à jour"
                : "Rien de nouveau"}
          </p>
          {unread > 0 && (
            <button type="button" onClick={onReadAll}>
              Tout marquer comme lu
            </button>
          )}
        </div>
      </header>
      {items.length > 0 && (
        <nav className="nc-filters" aria-label="Filtrer les notifications">
          {chip("all", "Tout")}
          {chip("unread", "Non lues", unread)}
          {present.map((c) => chip(c, labels[c], items.filter((n) => n.category === c && !n.read).length))}
        </nav>
      )}
      {visible.length === 0 && (
        <div className="nc-empty">
          <CategoryIcon category="annonce" />
          <b>{items.length === 0 ? emptyTitle : "Tout est lu"}</b>
          <p>{items.length === 0 ? emptyText : "Aucune notification non lue pour le moment."}</p>
        </div>
      )}
      {groups.map((group) => (
        <section className="nc-group" key={group.label}>
          <h2>{group.label}</h2>
          <div className="nc-list">
            {group.items.map((item) => (
              <article className={item.read ? "nc-item" : "nc-item is-unread"} key={item.id}>
                <button
                  type="button"
                  className="nc-item-main"
                  disabled={!item.openable && item.read}
                  onClick={() => onOpen(item)}
                >
                  <CategoryIcon category={item.category} />
                  <span className="nc-item-text">
                    <span className="nc-item-meta">
                      {labels[item.category]} · {timeLabel(item.at, now)}
                    </span>
                    <b>{item.title}</b>
                    {item.body && <span className="nc-item-body">{item.body}</span>}
                  </span>
                  {!item.read && <i className="nc-dot" aria-label="Non lue" />}
                </button>
                {item.removable && (
                  <button
                    type="button"
                    className="nc-remove"
                    aria-label={`Supprimer : ${item.title}`}
                    onClick={() => onRemove(item)}
                  >
                    ×
                  </button>
                )}
              </article>
            ))}
          </div>
        </section>
      ))}
      {footer}
    </div>
  )
}

// Bandeau discret quand une notification arrive pendant que l'app est ouverte
export function NotificationToast({
  category,
  title,
  body,
  onOpen,
  onClose,
}: {
  category: NotificationCategory
  title: string
  body: string | null
  onOpen: () => void
  onClose: () => void
}) {
  return (
    <div className="nc-toast" role="status">
      <button type="button" className="nc-toast-main" onClick={onOpen}>
        <CategoryIcon category={category} />
        <span>
          <b>{title}</b>
          {body && <small>{body}</small>}
        </span>
      </button>
      <button type="button" className="nc-remove" aria-label="Fermer" onClick={onClose}>
        ×
      </button>
    </div>
  )
}
