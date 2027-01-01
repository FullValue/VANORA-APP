// Navigation de l'administration : cinq onglets, une recherche, l'accueil « À faire maintenant ».
// Les noms des rubriques servent d'adresse (les notifications ouvrent « admin:Commandes ») : ne pas les renommer.
import { createContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"

// --- Réglage à montrer en arrivant depuis la recherche, et formulaire non enregistré
export const FocusField = createContext<string | null>(null)
export const unsaved = { current: false }
// Fiche ouverte dans une liste : la flèche « Retour » la referme avant de quitter la rubrique
export const closeSheet: { current: (() => void) | null } = { current: null }
export const leaveForm = () => {
  if (unsaved.current && !window.confirm("Vos modifications ne sont pas enregistrées. Quitter quand même ?")) return false
  unsaved.current = false
  return true
}

export type Area = "ventes" | "clients" | "catalogue" | "app"
type Entry = { tab: string; text: string; words?: string }

const areas: { id: Area; title: string; groups: { title: string; entries: Entry[] }[] }[] = [
  {
    id: "ventes",
    title: "Ventes",
    groups: [
      {
        title: "Commandes",
        entries: [
          { tab: "Préparation", text: "Cocher les articles et faire avancer les commandes", words: "colis expedier retrait preparer" },
          { tab: "Commandes", text: "Toutes les commandes, le suivi et les remboursements", words: "remboursement annuler numero de suivi" },
          { tab: "Historique", text: "Ce que l’équipe a fait, et quand", words: "journal vendeur" },
          { tab: "Mondial Relay", text: "Le tarif et l’activation au paiement", words: "livraison point relais" },
        ],
      },
      {
        title: "Offres et cartes cadeaux",
        entries: [
          { tab: "Promotions", text: "Créer, programmer et arrêter plusieurs promotions", words: "remise solde reduction prix barre maison" },
          { tab: "Cartes cadeaux", text: "Vérifier, créer ou ajuster une carte", words: "solde code bon cadeau" },
          { tab: "Vente de cartes", text: "Les montants proposés et la validité", words: "carte cadeau montant" },
        ],
      },
    ],
  },
  {
    id: "clients",
    title: "Clients",
    groups: [
      {
        title: "En boutique et à distance",
        entries: [
          { tab: "Scanner", text: "Lire la carte d’un client ou une carte cadeau", words: "qr code camera points achat" },
          { tab: "Clients", text: "Les fiches, les messages et les accès", words: "compte email message vip" },
          { tab: "Demandes de faveur", text: "Répondre aux demandes envoyées depuis les favoris", words: "reponse favoris" },
          { tab: "Notifications clients", text: "Envois ciblés et flows automatiques", words: "notification push message flow scenario campagne filtre cibler annonce" },
          { tab: "Annonces", text: "Un message affiché à tous dans l’app", words: "notification message publier" },
        ],
      },
      {
        title: "Fidélité",
        entries: [
          { tab: "Le Cercle V2", text: "Statuts, bons, cadeaux, échantillons et sélection VIP", words: "palier seuil bronze silver vip bon cadeau anniversaire regle" },
          { tab: "Fidélité clients", text: "Le solde de points de chaque client", words: "ajouter retirer points" },
          { tab: "Récompenses", text: "Ce que les points permettent d’obtenir", words: "avoir points" },
          { tab: "Système de points", text: "Points par euro et points en boutique", words: "fidelite euro scanner" },
          { tab: "Carte Wallet", text: "La carte dans Apple Wallet et Google Wallet", words: "apple google portefeuille couleur" },
        ],
      },
      {
        title: "Rendez-vous",
        entries: [
          { tab: "Réservations", text: "L’agenda, les confirmations et les déplacements", words: "rdv calendrier" },
          { tab: "Créneaux", text: "Vos disponibilités", words: "horaires disponibilite ouvrir fermer" },
          { tab: "Expériences", text: "Ce que l’on peut réserver", words: "service seance" },
        ],
      },
      {
        title: "Cercle VIP",
        entries: [
          { tab: "Le Cercle VIP", text: "La présentation et les conditions d’entrée", words: "avantages seuil membre" },
          { tab: "Événements VIP", text: "Les soirées et leurs places", words: "evenement invitation soiree" },
          { tab: "Participants", text: "Qui vient à chaque événement", words: "inscrits liste" },
        ],
      },
    ],
  },
  {
    id: "catalogue",
    title: "Catalogue",
    groups: [
      {
        title: "Parfums",
        entries: [
          { tab: "Produits", text: "Masquer un parfum, changer sa photo ou son film", words: "parfum visible" },
          { tab: "Maisons", text: "Les photos et logos des maisons", words: "marque logo" },
          { tab: "Créateurs", text: "Les portraits et les histoires", words: "nez parfumeur" },
          { tab: "Alertes de stock", text: "Les clients qui attendent un retour", words: "rupture prevenir" },
          { tab: "Shopify", text: "Prix, stocks et livraison, dans Shopify", words: "prix stock livraison code promotionnel" },
        ],
      },
      {
        title: "Coffrets",
        entries: [
          { tab: "Coffrets", text: "Les formats, les prix et les échantillons", words: "decouverte discovery" },
          { tab: "Coffret découverte", text: "L’activation et la livraison", words: "livraison coffret" },
        ],
      },
      {
        title: "Prochaines sorties",
        entries: [
          { tab: "Sorties", text: "Les parfums à venir et leur bannière", words: "lancement nouveaute" },
          { tab: "Alertes sorties", text: "Les clients à prévenir le jour J", words: "prevenir liste" },
        ],
      },
    ],
  },
  {
    id: "app",
    title: "L’app",
    groups: [
      {
        title: "Apparence",
        entries: [
          { tab: "L’accueil", text: "La photo, les titres et l’écran d’inscription", words: "hero image titre onboarding" },
          { tab: "Carrousel d’accueil", text: "Les grandes cartes en haut de l’accueil", words: "banniere carte affiche ordre" },
          { tab: "Films et visuels", text: "Remplacer ou masquer les films et photos", words: "video photo" },
          { tab: "Journal", text: "Les articles", words: "blog texte" },
        ],
      },
      {
        title: "Réglages",
        entries: [
          { tab: "Fonctions de l’app", text: "Allumer ou éteindre chaque fonction", words: "activer desactiver option" },
          { tab: "La boutique", text: "Adresse, horaires, téléphone et e-mail", words: "contact coordonnees" },
          { tab: "Équipe", text: "Les vendeurs et les administrateurs", words: "acces role vendeur" },
        ],
      },
    ],
  },
]

const entries = areas.flatMap((a) => a.groups.flatMap((g) => g.entries.map((e) => ({ ...e, area: a.id, place: `${a.title} · ${g.title}` }))))
export const areaOf = (tab: string): Area | null => entries.find((e) => e.tab === tab)?.area ?? null
export const areaTitle = (id: Area) => areas.find((a) => a.id === id)!.title

// --- Pictogrammes au trait
const paths: Record<string, ReactNode> = {
  home: <path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />,
  ventes: <path d="M5 8h14l-1 12H6zM9 8V7a3 3 0 0 1 6 0v1" />,
  clients: <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.6 2.7-6 6-6s6 2.4 6 6M16 4.6a3.5 3.5 0 0 1 0 6M18 14.6c1.9.9 3 2.9 3 5.4" />,
  catalogue: <path d="M10 3h4v3h-4zM8 9.5C8 7.5 9.5 6 12 6s4 1.5 4 3.5V19a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2zM8 13h8" />,
  app: <path d="M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM10.5 18h3" />,
  search: <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5" />,
  scan: <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" />,
  box: <path d="m4 8 8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" />,
  percent: <path d="M6 18 18 6M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM16 17.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" />,
  megaphone: <path d="M4 10v4h3l8 4V6l-8 4zM18 9.5a4 4 0 0 1 0 5M8 14l1 5h2" />,
  bell: <path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 20.5h4" />,
}
export const AdmIcon = ({ name }: { name: string }) => (
  <svg className="ad-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    {paths[name]}
  </svg>
)

// --- Rubriques récemment ouvertes, sur cet appareil
const RECENT = "vanora.admin.recents"
const readRecent = (): string[] => {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? "[]")
    return Array.isArray(list) ? list.filter((t) => areaOf(String(t))) : []
  } catch {
    return []
  }
}
export const rememberTab = (tab: string) => {
  if (!areaOf(tab)) return
  try {
    localStorage.setItem(RECENT, JSON.stringify([tab, ...readRecent().filter((t) => t !== tab)].slice(0, 4)))
  } catch {
    // Mémoire de l'appareil indisponible : les raccourcis récents restent vides
  }
}

// --- Recherche : rubriques, puis chaque réglage par son nom
export type SearchField = { tab: string; key: string; label: string; help?: string }
const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, " ")

function useSearch(query: string, fields: SearchField[]) {
  return useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean)
    if (words.length === 0) return null
    const has = (text: string) => words.every((w) => text.includes(w))
    const score = (label: string) => (plain(label).startsWith(words[0]) ? 0 : words.every((w) => plain(label).includes(w)) ? 1 : 2)
    return {
      tabs: entries
        .filter((e) => has(plain(`${e.tab} ${e.text} ${e.words ?? ""} ${e.place}`)))
        .sort((a, b) => score(a.tab) - score(b.tab)),
      fields: fields
        .filter((f) => has(plain(`${f.label} ${f.help ?? ""}`)))
        .sort((a, b) => score(a.label) - score(b.label))
        .slice(0, 12),
    }
  }, [query, fields])
}

const Arrow = () => (
  <span className="ad-arrow" aria-hidden="true">
    ›
  </span>
)

export function EntryList({ items, open }: { items: Entry[]; open: (tab: string) => void }) {
  return (
    <div className="ad-list">
      {items.map((e) => (
        <button key={e.tab} type="button" onClick={() => open(e.tab)}>
          <span>
            <b>{e.tab}</b>
            <small>{e.text}</small>
          </span>
          <Arrow />
        </button>
      ))}
    </div>
  )
}

export function AreaPage({ area, open }: { area: Area; open: (tab: string) => void }) {
  return (
    <>
      {areas
        .find((a) => a.id === area)!
        .groups.map((g) => (
          <section className="ad-group" key={g.title}>
            <h2>{g.title}</h2>
            <EntryList items={g.entries} open={open} />
          </section>
        ))}
    </>
  )
}

export function AdminSearch({
  fields,
  open,
  children,
}: {
  fields: SearchField[]
  open: (tab: string, field?: string) => void
  children: ReactNode
}) {
  const [query, setQuery] = useState("")
  const found = useSearch(query, fields)
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <div className="ad-search">
        <AdmIcon name="search" />
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          placeholder="Que voulez-vous changer ?"
          aria-label="Chercher une rubrique ou un réglage"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            aria-label="Effacer la recherche"
            onClick={() => {
              setQuery("")
              input.current?.focus()
            }}
          >
            ×
          </button>
        )}
      </div>
      {!found ? (
        children
      ) : found.tabs.length + found.fields.length === 0 ? (
        <p className="ad-none">Rien pour « {query} ». Essayez un mot plus simple, par exemple « horaires » ou « livraison ».</p>
      ) : (
        <>
          {found.tabs.length > 0 && (
            <section className="ad-group">
              <h2>Rubriques</h2>
              <EntryList items={found.tabs} open={open} />
            </section>
          )}
          {found.fields.length > 0 && (
            <section className="ad-group">
              <h2>Réglages</h2>
              <div className="ad-list">
                {found.fields.map((f) => (
                  <button key={`${f.tab}-${f.key}`} type="button" onClick={() => open(f.tab, f.key)}>
                    <span>
                      <b>{f.label}</b>
                      <small>Dans « {f.tab} »</small>
                    </span>
                    <Arrow />
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  )
}

const shortcuts = [
  { tab: "Scanner", label: "Scanner une carte", icon: "scan" },
  { tab: "Préparation", label: "Préparer les commandes", icon: "box" },
  { tab: "Promotions", label: "Faire une promotion", icon: "percent" },
  { tab: "Notifications clients", label: "Écrire aux clients", icon: "megaphone" },
]

export function Shortcuts({ open }: { open: (tab: string) => void }) {
  const [recent] = useState(readRecent)
  return (
    <>
      <div className="ad-shortcuts">
        {shortcuts.map((s) => (
          <button key={s.tab} type="button" onClick={() => open(s.tab)}>
            <AdmIcon name={s.icon} />
            {s.label}
          </button>
        ))}
      </div>
      {recent.length > 0 && (
        <section className="ad-group">
          <h2>Ouvert récemment</h2>
          <div className="ad-chips">
            {recent.map((t) => (
              <button key={t} type="button" onClick={() => open(t)}>
                {t}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

export function AdminTabs({
  current,
  badges,
  onChange,
}: {
  current: Area | "home"
  badges: Partial<Record<Area | "home", number>>
  onChange: (area: Area | "home") => void
}) {
  return (
    <nav className="ad-tabs" aria-label="Rubriques de l’administration">
      {[{ id: "home" as const, title: "Accueil" }, ...areas].map((a) => (
        <button key={a.id} type="button" className={current === a.id ? "is-on" : ""} aria-current={current === a.id ? "page" : undefined} onClick={() => onChange(a.id)}>
          <i>
            <AdmIcon name={a.id} />
            {(badges[a.id] ?? 0) > 0 && <em>{badges[a.id]}</em>}
          </i>
          {a.title}
        </button>
      ))}
    </nav>
  )
}

// --- Bouton à bascule, à la place des cases à cocher
export function Switch({ checked, label, help, disabled, onChange }: { checked: boolean; label: string; help?: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="ad-switch">
      <span>
        <b>{label}</b>
        {help && <small>{help}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  )
}

// Message bref en bas d'écran, avec retour en arrière
export function Toast({ text, onUndo, onClose }: { text: string; onUndo?: () => void; onClose: () => void }) {
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const t = window.setTimeout(() => close.current(), 6000)
    return () => clearTimeout(t)
  }, [text])
  return (
    <div className="ad-toast" role="status">
      <span>{text}</span>
      {onUndo && (
        <button type="button" onClick={onUndo}>
          Annuler
        </button>
      )}
    </div>
  )
}
