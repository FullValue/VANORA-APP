import { useCallback, useEffect, useState, type FormEvent } from "react"
import { Capacitor } from "@capacitor/core"
import {
  adminAdjustGiftCard,
  adminAdjustPoints,
  adminFindMember,
  adminIssueGiftCard,
  adminList,
  adminRemove,
  adminSave,
  adminSession,
  adminSetGiftCardStatus,
  adminSetRedemptionStatus,
  adminSignIn,
  adminSignOut,
  adminUpload,
  backendMode,
  type AdminGiftCard,
  type AdminMember,
  type AdminRedemption,
  type AdminSession,
  type GiftCardMovement,
  type Booking,
  type Checkout,
  type DeletionRequest,
  type Experience,
  type LaunchAlert,
  type OrderStatus,
  type Launch,
  type Row,
  type Slot,
  type TableName,
} from "../backend"

// Administration Vanora : contenus propres à l'app. Tout le reste se gère dans Shopify.
const SHOP = "https://admin.shopify.com/store/c60uks-ff"

type Field = {
  key: string
  label: string
  type?: "text" | "textarea" | "number" | "datetime" | "bool" | "image" | "select"
  options?: { value: string; label: string }[]
  required?: boolean
  help?: string
}

type Section = {
  table: TableName
  title: string
  intro: string
  singular: string
  fields: Field[]
  summary: (row: Row) => string
  detail?: (row: Row) => string
  defaults: Row
  // Clé primaire saisie : le titre donne l'adresse de l'article
  slugFrom?: string
}

const published: Field = { key: "published", label: "Visible dans l’app", type: "bool" }
const position: Field = {
  key: "position",
  label: "Ordre d’affichage",
  type: "number",
  help: "Le plus petit nombre s’affiche en premier.",
}

const sections: Record<string, Section> = {
  Expériences: {
    table: "experiences",
    title: "Expériences",
    intro: "Ce que vos clients peuvent réserver. Ajoutez ensuite des créneaux.",
    singular: "une expérience",
    defaults: { published: false, max_participants: 1, position: 0 },
    summary: (r) => String(r.title),
    detail: (r) =>
      [
        r.duration_min && `${r.duration_min} min`,
        r.location,
        r.price != null && r.price !== "" && `${r.price} €`,
      ]
        .filter(Boolean)
        .join(" · "),
    fields: [
      { key: "title", label: "Titre", required: true },
      { key: "kicker", label: "Surtitre", help: "Par exemple : Immersion signature" },
      { key: "description", label: "Description", type: "textarea" },
      { key: "image", label: "Photo", type: "image" },
      { key: "duration_min", label: "Durée (minutes)", type: "number" },
      { key: "location", label: "Lieu" },
      { key: "price", label: "Prix (€)", type: "number" },
      {
        key: "payment_note",
        label: "Mention de paiement",
        help: "Par exemple : À régler sur place. L’app n’encaisse pas les réservations.",
      },
      { key: "max_participants", label: "Participants maximum par réservation", type: "number", required: true },
      position,
      published,
    ],
  },
  Journal: {
    table: "articles",
    title: "Journal",
    intro: "Vos articles. Dans le texte : « ## » pour un intertitre, « > » pour une citation, une ligne vide entre les paragraphes.",
    singular: "un article",
    slugFrom: "title",
    defaults: { published: false, category: "matieres", minutes: 4, position: 0 },
    summary: (r) => String(r.title),
    detail: (r) => String(r.kicker ?? ""),
    fields: [
      { key: "title", label: "Titre", required: true },
      { key: "kicker", label: "Surtitre" },
      {
        key: "category",
        label: "Rubrique",
        type: "select",
        required: true,
        options: [
          { value: "matieres", label: "Les matières" },
          { value: "guide", label: "Le guide" },
          { value: "maisons", label: "Les maisons" },
        ],
      },
      { key: "excerpt", label: "Résumé", type: "textarea" },
      { key: "image", label: "Photo", type: "image" },
      { key: "minutes", label: "Temps de lecture (minutes)", type: "number" },
      { key: "collection", label: "Collection Shopify liée", help: "Son identifiant, par exemple nos-meilleures-ventes." },
      { key: "body", label: "Texte", type: "textarea" },
      position,
      published,
    ],
  },
  Sorties: {
    table: "launches",
    title: "Prochaines sorties",
    intro: "Les parfums à venir. Les clients peuvent demander à être prévenus.",
    singular: "une sortie",
    defaults: { published: false, position: 0 },
    summary: (r) => String(r.title),
    detail: (r) => [r.brand, r.expected_label].filter(Boolean).join(" · "),
    fields: [
      { key: "title", label: "Nom du parfum", required: true },
      { key: "brand", label: "Maison" },
      { key: "expected_label", label: "Arrivée prévue", help: "Texte libre, par exemple : Janvier 2027" },
      { key: "description", label: "Description", type: "textarea" },
      { key: "image", label: "Photo", type: "image" },
      position,
      published,
    ],
  },
  "Événements VIP": {
    table: "vip_events",
    title: "Événements VIP",
    intro: "Les rendez-vous du Cercle. Le texte du programme se règle dans « Réglages ».",
    singular: "un événement",
    defaults: { published: false, position: 0 },
    summary: (r) => String(r.title),
    detail: (r) => String(r.date_label ?? ""),
    fields: [
      { key: "title", label: "Titre", required: true },
      { key: "date_label", label: "Date", help: "Texte libre, par exemple : 24 janvier · 18:30" },
      { key: "description", label: "Description", type: "textarea" },
      { key: "image", label: "Photo", type: "image" },
      position,
      published,
    ],
  },
  Annonces: {
    table: "announcements",
    title: "Annonces",
    intro: "Elles apparaissent dans les notifications de l’app. Aucun envoi sur le téléphone pour l’instant.",
    singular: "une annonce",
    defaults: { published: false },
    summary: (r) => String(r.title),
    detail: (r) => (r.published_at ? dateTime(String(r.published_at)) : ""),
    fields: [
      { key: "title", label: "Titre", required: true },
      { key: "body", label: "Message", type: "textarea" },
      { key: "published_at", label: "Date de publication", type: "datetime", required: true },
      published,
    ],
  },
  Récompenses: {
    table: "rewards",
    title: "Récompenses",
    intro: "Ce que le programme de fidélité permet d’obtenir. Son activation et les points par euro se règlent dans « Réglages ».",
    singular: "une récompense",
    defaults: { published: false, position: 0 },
    summary: (r) => String(r.title),
    detail: (r) => (r.points != null ? `${r.points} points` : ""),
    fields: [
      { key: "title", label: "Titre", required: true },
      { key: "points", label: "Points nécessaires", type: "number", help: "Sans nombre de points, la récompense s’affiche sans pouvoir être échangée." },
      {
        key: "credit_euros",
        label: "Avoir offert (€)",
        type: "number",
        help: "Facultatif. Le client reçoit aussitôt un code utilisable au paiement. Sans montant, il présente sa récompense en boutique.",
      },
      { key: "description", label: "Description", type: "textarea" },
      position,
      published,
    ],
  },
}

const settingsFields: Field[] = [
  { key: "hero_subtitle", label: "Phrase d’accueil", help: "Sous « Bonjour » en haut de l’accueil." },
  { key: "shop_name", label: "Nom de la boutique" },
  { key: "address", label: "Adresse" },
  { key: "opening_hours", label: "Horaires", type: "textarea" },
  { key: "phone", label: "Téléphone" },
  { key: "email", label: "E-mail de contact" },
  { key: "relay_enabled", label: "Proposer Mondial Relay au paiement", type: "bool" },
  { key: "relay_price", label: "Tarif Mondial Relay (€)", type: "number" },
  { key: "relay_free_above", label: "Mondial Relay offert à partir de (€)", type: "number" },
  { key: "loyalty_enabled", label: "Activer le programme de fidélité dans l’app", type: "bool" },
  {
    key: "loyalty_points_per_euro",
    label: "Points gagnés par euro dépensé",
    type: "number",
    help: "Appliqué aux nouvelles commandes passées avec un compte : changer ce nombre ne modifie pas les points déjà gagnés. Une commande annulée ne rapporte rien.",
  },
  { key: "loyalty_intro", label: "Présentation de la fidélité", type: "textarea" },
  { key: "gift_cards_enabled", label: "Vendre des cartes cadeaux dans l’app", type: "bool" },
  {
    key: "gift_card_amounts",
    label: "Montants proposés (€)",
    help: "Séparés par des virgules, par exemple : 50, 100, 150. Aucune carte n’est en vente sans montant.",
  },
  {
    key: "gift_card_validity_months",
    label: "Validité des cartes (mois)",
    type: "number",
    help: "Vide : sans limite. S’applique aux cartes émises ensuite.",
  },
  { key: "vip_intro", label: "Présentation du Cercle VIP", type: "textarea" },
  { key: "vip_benefits", label: "Avantages VIP", type: "textarea", help: "Un avantage par ligne." },
]

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  })

// Valeur d'un champ datetime-local, à l'heure de l'appareil
const toLocalInput = (iso: unknown) => {
  if (!iso) return ""
  const d = new Date(String(iso))
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: Field
  value: unknown
  onChange: (value: unknown) => void
}) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const text = value == null ? "" : String(value)
  const control = () => {
    switch (field.type) {
      case "textarea":
        return (
          <textarea
            rows={field.key === "body" ? 14 : 4}
            value={text}
            onChange={(e) => onChange(e.target.value)}
          />
        )
      case "number":
        return (
          <input
            type="number"
            min="0"
            step="any"
            required={field.required}
            value={text}
            onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          />
        )
      case "datetime":
        return (
          <input
            type="datetime-local"
            required={field.required}
            value={toLocalInput(value)}
            onChange={(e) =>
              onChange(e.target.value ? new Date(e.target.value).toISOString() : null)
            }
          />
        )
      case "select":
        return (
          <select
            required={field.required}
            value={text}
            onChange={(e) => onChange(e.target.value)}
          >
            {!field.required && <option value="">—</option>}
            {field.options?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )
      case "image":
        return (
          <div className="adm-image">
            {text && <img src={text} alt="" />}
            <input
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                setUploading(true)
                setError(null)
                try {
                  onChange(await adminUpload(file))
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Envoi impossible.")
                } finally {
                  setUploading(false)
                }
              }}
            />
            {text && (
              <button type="button" className="adm-link" onClick={() => onChange(null)}>
                Retirer la photo
              </button>
            )}
            {uploading && <small>Envoi…</small>}
            {error && <small className="adm-error">{error}</small>}
          </div>
        )
      default:
        return (
          <input
            required={field.required}
            value={text}
            onChange={(e) => onChange(e.target.value)}
          />
        )
    }
  }
  if (field.type === "bool") {
    return (
      <label className="adm-check">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
        {field.label}
      </label>
    )
  }
  return (
    <label className="adm-field">
      <span>
        {field.label}
        {field.required && " *"}
      </span>
      {control()}
      {field.help && <small>{field.help}</small>}
    </label>
  )
}

function Editor({
  fields,
  initial,
  onSave,
  onCancel,
  onDelete,
  saveLabel = "Enregistrer",
}: {
  fields: Field[]
  initial: Row
  onSave: (row: Row) => Promise<void>
  onCancel?: () => void
  onDelete?: () => Promise<void>
  saveLabel?: string
}) {
  const [row, setRow] = useState<Row>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  useEffect(() => setRow(initial), [initial])
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      await action()
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "L’enregistrement a échoué.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="adm-form"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void run(() => onSave(row))
      }}
    >
      {fields.map((field) => (
        <FieldInput
          key={field.key}
          field={field}
          value={row[field.key]}
          onChange={(value) => setRow((r) => ({ ...r, [field.key]: value }))}
        />
      ))}
      {error && (
        <p className="adm-error" role="alert">
          {error}
        </p>
      )}
      {saved && !error && !onCancel && <p className="adm-ok">Enregistré.</p>}
      <div className="adm-actions">
        <button className="adm-primary" disabled={busy}>
          {busy ? "Enregistrement…" : saveLabel}
        </button>
        {onCancel && (
          <button type="button" className="adm-secondary" onClick={onCancel}>
            Annuler
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            className="adm-danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Supprimer définitivement cet élément ?")) void run(onDelete)
            }}
          >
            Supprimer
          </button>
        )}
      </div>
    </form>
  )
}

function useRows<T>(table: TableName) {
  const [rows, setRows] = useState<T[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    try {
      setRows(await adminList<T>(table))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lecture impossible.")
    }
  }, [table])
  useEffect(() => {
    void reload()
  }, [reload])
  return { rows, error, reload }
}

function Collection({ section }: { section: Section }) {
  const { rows, error, reload } = useRows<Row>(section.table)
  const [editing, setEditing] = useState<Row | null>(null)
  if (editing) {
    return (
      <div className="adm-panel">
        <h2>{editing.id ? "Modifier" : `Ajouter ${section.singular}`}</h2>
        <Editor
          fields={section.fields}
          initial={editing}
          onCancel={() => setEditing(null)}
          onSave={async (row) => {
            let next = row
            if (section.slugFrom && !next.id) {
              next = { ...next, id: slugify(String(next[section.slugFrom])) }
            }
            await adminSave(section.table, next)
            await reload()
            setEditing(null)
          }}
          onDelete={
            editing.id
              ? async () => {
                  await adminRemove(section.table, String(editing.id))
                  await reload()
                  setEditing(null)
                }
              : undefined
          }
        />
      </div>
    )
  }
  return (
    <>
      <div className="adm-head">
        <p>{section.intro}</p>
        <button className="adm-primary" onClick={() => setEditing({ ...section.defaults })}>
          Ajouter {section.singular}
        </button>
      </div>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-panel adm-list">
        {rows?.length === 0 && <p className="adm-empty">Rien pour le moment.</p>}
        {[...(rows ?? [])]
          .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
          .map((row) => (
            <button key={String(row.id)} onClick={() => setEditing(row)}>
              <span>
                <b>{section.summary(row)}</b>
                <small>{section.detail?.(row)}</small>
              </span>
              <em className={row.published ? "is-on" : ""}>
                {row.published ? "Visible" : "Brouillon"}
              </em>
            </button>
          ))}
      </div>
    </>
  )
}

function Slots() {
  const experiences = useRows<Experience>("experiences")
  const slots = useRows<Slot>("slots")
  const bookings = useRows<Booking>("bookings")
  const options = (experiences.rows ?? []).map((e) => ({ value: e.id, label: e.title }))
  const [editing, setEditing] = useState<Row | null>(null)
  const title = (id: string) => experiences.rows?.find((e) => e.id === id)?.title ?? "Expérience supprimée"
  const taken = (id: string) =>
    (bookings.rows ?? [])
      .filter((b) => b.slot_id === id && b.status !== "annulee")
      .reduce((n, b) => n + b.participants, 0)
  const fields: Field[] = [
    { key: "experience_id", label: "Expérience", type: "select", options, required: true },
    { key: "starts_at", label: "Date et heure", type: "datetime", required: true },
    {
      key: "capacity",
      label: "Places disponibles",
      type: "number",
      required: true,
      help: "Nombre total de personnes accueillies sur ce créneau.",
    },
    { key: "closed", label: "Fermer ce créneau (plus de réservation)", type: "bool" },
  ]
  if (editing) {
    return (
      <div className="adm-panel">
        <h2>{editing.id ? "Modifier le créneau" : "Ajouter un créneau"}</h2>
        <Editor
          fields={fields}
          initial={editing}
          onCancel={() => setEditing(null)}
          onSave={async (row) => {
            await adminSave("slots", row)
            await slots.reload()
            setEditing(null)
          }}
          onDelete={
            editing.id
              ? async () => {
                  await adminRemove("slots", String(editing.id))
                  await slots.reload()
                  setEditing(null)
                }
              : undefined
          }
        />
      </div>
    )
  }
  const now = new Date().toISOString()
  const upcoming = (slots.rows ?? [])
    .filter((s) => s.starts_at > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  return (
    <>
      <div className="adm-head">
        <p>Les horaires réservables. Seuls les créneaux à venir sont listés.</p>
        <button
          className="adm-primary"
          disabled={options.length === 0}
          onClick={() =>
            setEditing({ experience_id: options[0]?.value, capacity: 1, closed: false })
          }
        >
          Ajouter un créneau
        </button>
      </div>
      {options.length === 0 && (
        <p className="adm-empty">Créez d’abord une expérience.</p>
      )}
      <div className="adm-panel adm-list">
        {upcoming.length === 0 && <p className="adm-empty">Aucun créneau à venir.</p>}
        {upcoming.map((slot) => (
          <button key={slot.id} onClick={() => setEditing(slot)}>
            <span>
              <b>{dateTime(slot.starts_at)}</b>
              <small>
                {title(slot.experience_id)} · {taken(slot.id)} / {slot.capacity} places
              </small>
            </span>
            <em className={slot.closed ? "" : "is-on"}>{slot.closed ? "Fermé" : "Ouvert"}</em>
          </button>
        ))}
      </div>
    </>
  )
}

const statusLabels: Record<Booking["status"], string> = {
  confirmee: "Confirmée",
  annulee: "Annulée",
  honoree: "Honorée",
}

function Bookings() {
  const bookings = useRows<Booking>("bookings")
  const slots = useRows<Slot>("slots")
  const experiences = useRows<Experience>("experiences")
  const slotOf = (b: Booking) => slots.rows?.find((s) => s.id === b.slot_id)
  const list = [...(bookings.rows ?? [])].sort((a, b) =>
    (slotOf(b)?.starts_at ?? "").localeCompare(slotOf(a)?.starts_at ?? ""),
  )
  const setStatus = async (booking: Booking, status: Booking["status"]) => {
    await adminSave("bookings", { ...booking, status })
    await bookings.reload()
  }
  return (
    <div className="adm-panel adm-table-wrap">
      {list.length === 0 && <p className="adm-empty">Aucune réservation pour le moment.</p>}
      {list.length > 0 && (
        <table className="adm-table">
          <thead>
            <tr>
              <th>Rendez-vous</th>
              <th>Client</th>
              <th>Pers.</th>
              <th>Statut</th>
            </tr>
          </thead>
          <tbody>
            {list.map((b) => {
              const slot = slotOf(b)
              return (
                <tr key={b.id} className={b.status === "annulee" ? "is-cancelled" : ""}>
                  <td>
                    <b>{slot ? dateTime(slot.starts_at) : "—"}</b>
                    <small>
                      {experiences.rows?.find((e) => e.id === slot?.experience_id)?.title} · {b.code}
                    </small>
                  </td>
                  <td>
                    <b>{b.name}</b>
                    <small>
                      <a href={`mailto:${b.email}`}>{b.email}</a>
                      {b.phone && ` · ${b.phone}`}
                    </small>
                  </td>
                  <td>{b.participants}</td>
                  <td>
                    <select
                      aria-label={`Statut de la réservation ${b.code}`}
                      value={b.status}
                      onChange={(e) => void setStatus(b, e.target.value as Booking["status"])}
                    >
                      {Object.entries(statusLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

function Alerts() {
  const alerts = useRows<LaunchAlert>("launch_alerts")
  const launches = useRows<Launch>("launches")
  const list = alerts.rows ?? []
  return (
    <div className="adm-panel adm-list">
      {list.length === 0 && <p className="adm-empty">Aucune demande pour le moment.</p>}
      {list.map((a) => (
        <div key={a.id} className="adm-row">
          <span>
            <b>
              <a href={`mailto:${a.email}`}>{a.email}</a>
            </b>
            <small>{launches.rows?.find((l) => l.id === a.launch_id)?.title}</small>
          </span>
        </div>
      ))}
    </div>
  )
}

const orderStatusLabels: Record<OrderStatus, string> = {
  confirmee: "Confirmée",
  preparation: "En préparation",
  expediee: "Expédiée",
  livree: "Livrée",
  annulee: "Annulée",
}

const euros = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })

function Orders() {
  const { rows, error, reload } = useRows<Checkout>("checkouts")
  const [open, setOpen] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  // Un paiement abandonné n'a pas de numéro de commande
  const list = [...(rows ?? [])]
    .filter((c) => c.order_code)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const change = async (order: Checkout, order_status: OrderStatus) => {
    setSaveError(null)
    try {
      await adminSave("checkouts", { id: order.id, order_status })
      await reload()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Le statut n’a pas été enregistré.")
    }
  }
  return (
    <>
      <p className="adm-intro">
        Changez le statut d’une commande : le client le voit dans l’app, avec une notification.
      </p>
      {error && <p className="adm-error">{error}</p>}
      {saveError && <p className="adm-error">{saveError}</p>}
      <div className="adm-panel adm-orders">
        {list.length === 0 && <p className="adm-empty">Aucune commande pour le moment.</p>}
        {list.map((order) => {
          const { address, lines, shipping, discount } = order.payload
          const relay = shipping.relayPoint
          return (
            <article key={order.id}>
              <div className="adm-order-head">
                <button onClick={() => setOpen(open === order.id ? null : order.id)}>
                  <b>
                    {order.order_code} · {euros(order.amount_cents)}
                  </b>
                  <small>
                    {address.firstName} {address.lastName} · {dateTime(order.created_at)}
                  </small>
                </button>
                <select
                  aria-label={`Statut de la commande ${order.order_code}`}
                  value={order.order_status ?? "confirmee"}
                  onChange={(e) => void change(order, e.target.value as OrderStatus)}
                >
                  {Object.entries(orderStatusLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {shipping.pickup && value === "expediee"
                        ? "Prête à retirer"
                        : shipping.pickup && value === "livree"
                          ? "Retirée"
                          : label}
                    </option>
                  ))}
                </select>
              </div>
              {order.refund_requested_at && (
                <p className="adm-refund">
                  Remboursement demandé le {dateTime(order.refund_requested_at)}. À faire dans Stripe, puis passer la
                  commande en « Annulée ».
                </p>
              )}
              {order.status === "erreur" && order.error && (
                <p className="adm-error">Commande non créée dans Shopify : {order.error}</p>
              )}
              {open === order.id && (
                <div className="adm-order-detail">
                  <p>
                    {lines.map((l) => (
                      <span key={l.title}>
                        {l.quantity} × {l.title}
                        <br />
                      </span>
                    ))}
                  </p>
                  <p>
                    <a href={`mailto:${order.email}`}>{order.email}</a>
                    {address.phone && ` · ${address.phone}`}
                  </p>
                  <p>
                    {shipping.title} · {euros(Math.round(shipping.price * 100))}
                    {order.payload.giftCard && (
                      <>
                        <br />
                        Dont carte cadeau : {euros(order.payload.giftCard.cents)}. En cas de remboursement,
                        recréditez-la dans « Cartes cadeaux ».
                      </>
                    )}
                    {discount && (
                      <>
                        <br />
                        Code {discount.code} : − {discount.amount} €
                      </>
                    )}
                  </p>
                  {shipping.pickup ? (
                    <p>Retrait en boutique</p>
                  ) : relay ? (
                    <p>
                      Point Relais n° {relay.id} : {relay.name}, {relay.address1}, {relay.zip} {relay.city}
                    </p>
                  ) : (
                    <p>
                      {address.address1}
                      {address.address2 && `, ${address.address2}`}
                      <br />
                      {address.zip} {address.city}, {address.countryCode}
                    </p>
                  )}
                </div>
              )}
            </article>
          )
        })}
      </div>
    </>
  )
}

const formatGiftCode = (code: string) =>
  `${code.slice(0, 2)}-${(code.slice(2).match(/.{1,4}/g) ?? []).join("-")}`

const originLabels: Record<AdminGiftCard["origin"], string> = {
  achat: "Achetée dans l’app",
  recompense: "Avoir fidélité",
  boutique: "Émise en boutique",
}

const movementLabels: Record<GiftCardMovement["kind"], string> = {
  emission: "Émission",
  utilisation: "Utilisation",
  liberation: "Paiement abandonné, montant rendu",
  ajustement: "Ajustement",
}

const signedEuros = (cents: number) => `${cents > 0 ? "+" : ""}${euros(cents)}`

function GiftCardAdjust({ card, onDone }: { card: AdminGiftCard; onDone: () => Promise<void> }) {
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  return (
    <form
      className="adm-form"
      onSubmit={async (e) => {
        e.preventDefault()
        setError(null)
        try {
          await adminAdjustGiftCard(card.id, Math.round(Number(amount.replace(",", ".")) * 100), note)
          setAmount("")
          setNote("")
          await onDone()
        } catch (err) {
          setError(err instanceof Error ? err.message : "L’ajustement a échoué.")
        }
      }}
    >
      <label className="adm-field">
        <span>Modifier le solde (€)</span>
        <input inputMode="text" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        <small>Par exemple 25 pour recréditer après un remboursement, ou -10 pour retirer.</small>
      </label>
      <label className="adm-field">
        <span>Motif</span>
        <input required value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-actions">
        <button className="adm-primary">Appliquer</button>
      </div>
    </form>
  )
}

function GiftCards() {
  const { rows, error, reload } = useRows<AdminGiftCard>("gift_cards")
  const movements = useRows<GiftCardMovement>("gift_card_movements")
  const [open, setOpen] = useState<string | null>(null)
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const [issued, setIssued] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const refresh = async () => {
    await Promise.all([reload(), movements.reload()])
  }
  const list = [...(rows ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))
  return (
    <>
      <p className="adm-intro">
        Les cartes vendues dans l’app apparaissent ici. Elles s’utilisent uniquement dans l’app, pas sur le site.
        La vente se règle dans « Réglages ».
      </p>
      {error && <p className="adm-error">{error}</p>}
      {actionError && <p className="adm-error">{actionError}</p>}
      <form
        className="adm-panel adm-form"
        onSubmit={async (e) => {
          e.preventDefault()
          setActionError(null)
          setIssued(null)
          try {
            setIssued(await adminIssueGiftCard(Math.round(Number(amount.replace(",", ".")) * 100), note))
            setAmount("")
            setNote("")
            await refresh()
          } catch (err) {
            setActionError(err instanceof Error ? err.message : "L’émission a échoué.")
          }
        }}
      >
        <h2>Émettre une carte</h2>
        <label className="adm-field">
          <span>Montant (€)</span>
          <input inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} />
          <small>Pour une vente en boutique ou un geste commercial : aucun paiement n’est encaissé ici.</small>
        </label>
        <label className="adm-field">
          <span>Motif (facultatif)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {issued && <p className="adm-ok">Carte émise. Code à transmettre au client : {formatGiftCode(issued)}</p>}
        <div className="adm-actions">
          <button className="adm-primary">Émettre</button>
        </div>
      </form>
      <div className="adm-panel adm-orders">
        {list.length === 0 && <p className="adm-empty">Aucune carte pour le moment.</p>}
        {list.map((card) => (
          <article key={card.id}>
            <div className="adm-order-head">
              <button onClick={() => setOpen(open === card.id ? null : card.id)}>
                <b>
                  {formatGiftCode(card.code)} · {euros(card.balance_cents)} / {euros(card.initial_cents)}
                </b>
                <small>
                  {originLabels[card.origin]}
                  {card.buyer_email && ` · ${card.buyer_email}`} · {dateTime(card.created_at)}
                </small>
              </button>
              <em className={card.status === "active" ? "is-on" : ""}>
                {card.status === "active" ? "Active" : "Désactivée"}
              </em>
            </div>
            {open === card.id && (
              <div className="adm-order-detail">
                {card.recipient_name && <p>Pour : {card.recipient_name}</p>}
                {card.message && <p>Message : {card.message}</p>}
                {card.note && <p>Motif : {card.note}</p>}
                <p>{card.expires_at ? `Valable jusqu’au ${dateTime(card.expires_at)}` : "Sans limite de validité"}</p>
                <p>
                  {(movements.rows ?? [])
                    .filter((m) => m.gift_card_id === card.id)
                    .sort((a, b) => b.created_at.localeCompare(a.created_at))
                    .map((m) => (
                      <span key={m.id}>
                        {dateTime(m.created_at)} · {movementLabels[m.kind]} · {signedEuros(m.amount_cents)}
                        {m.note && ` · ${m.note}`}
                        <br />
                      </span>
                    ))}
                </p>
                <GiftCardAdjust card={card} onDone={refresh} />
                <div className="adm-actions">
                  <button
                    className="adm-secondary"
                    onClick={async () => {
                      setActionError(null)
                      try {
                        await adminSetGiftCardStatus(card.id, card.status === "active" ? "desactivee" : "active")
                        await refresh()
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : "Le changement a échoué.")
                      }
                    }}
                  >
                    {card.status === "active" ? "Désactiver cette carte" : "Réactiver cette carte"}
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  )
}

function LoyaltyMembers() {
  const redemptions = useRows<AdminRedemption>("reward_redemptions")
  const [query, setQuery] = useState("")
  const [member, setMember] = useState<AdminMember | null>(null)
  const [points, setPoints] = useState("")
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [searched, setSearched] = useState(false)
  const find = async (value: string) => {
    setError(null)
    setSearched(false)
    try {
      setMember(await adminFindMember(value))
      setSearched(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "La recherche a échoué.")
    }
  }
  const scan = async () => {
    setError(null)
    try {
      const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } = await import("@capacitor/barcode-scanner")
      const { ScanResult } = await CapacitorBarcodeScanner.scanBarcode({
        hint: CapacitorBarcodeScannerTypeHint.QR_CODE,
        scanInstructions: "Visez le QR code de la carte de fidélité",
      })
      if (ScanResult) {
        setQuery(ScanResult)
        await find(ScanResult)
      }
    } catch {
      setError("Le scan n’a pas abouti. Saisissez le numéro de membre.")
    }
  }
  const setStatus = async (id: string, status: "utilisee" | "annulee") => {
    setError(null)
    try {
      await adminSetRedemptionStatus(id, status)
      await redemptions.reload()
      if (member) await find(member.email)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Le changement a échoué.")
    }
  }
  const pending = (redemptions.rows ?? [])
    .filter((r) => r.status === "en_attente")
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  return (
    <>
      <p className="adm-intro">
        Scannez la carte du client ou cherchez-le par numéro de membre ou e-mail, pour ajouter les points d’un achat
        en boutique ou remettre une récompense.
      </p>
      {error && <p className="adm-error">{error}</p>}
      <form
        className="adm-panel adm-form"
        onSubmit={(e) => {
          e.preventDefault()
          void find(query)
        }}
      >
        <label className="adm-field">
          <span>Numéro de membre ou e-mail</span>
          <input
            required
            autoCapitalize="none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="adm-actions">
          <button className="adm-primary">Chercher</button>
          {Capacitor.isNativePlatform() && (
            <button type="button" className="adm-secondary" onClick={() => void scan()}>
              Scanner le QR code
            </button>
          )}
        </div>
        {searched && !member && <p className="adm-empty">Aucun client ne correspond.</p>}
      </form>
      {member && (
        <div className="adm-panel adm-order-detail">
          <h2>
            {[member.first_name, member.last_name].filter(Boolean).join(" ") || member.email} · {member.points} points
          </h2>
          <p>
            {member.email} · {member.member_code}
          </p>
          <form
            className="adm-form"
            onSubmit={async (e) => {
              e.preventDefault()
              setError(null)
              try {
                await adminAdjustPoints(member.user_id, Math.trunc(Number(points)), note)
                setPoints("")
                setNote("")
                await find(member.email)
              } catch (err) {
                setError(err instanceof Error ? err.message : "L’ajout a échoué.")
              }
            }}
          >
            <label className="adm-field">
              <span>Ajouter ou retirer des points</span>
              <input required value={points} onChange={(e) => setPoints(e.target.value)} />
              <small>Par exemple 120, ou -50 pour retirer.</small>
            </label>
            <label className="adm-field">
              <span>Motif, visible par le client</span>
              <input required value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="adm-actions">
              <button className="adm-primary">Appliquer</button>
            </div>
          </form>
          <p>
            {member.history.slice(0, 20).map((h, i) => (
              <span key={`${h.at}/${i}`}>
                {dateTime(h.at)} · {h.label} · {h.points > 0 ? "+" : ""}
                {h.points}
                <br />
              </span>
            ))}
          </p>
        </div>
      )}
      <div className="adm-panel adm-list">
        <h2>Récompenses à remettre</h2>
        {pending.length === 0 && <p className="adm-empty">Aucune récompense en attente.</p>}
        {pending.map((r) => (
          <div key={r.id} className="adm-row">
            <span>
              <b>
                {r.title} · {r.points} points
              </b>
              <small>
                Code {r.code} · {dateTime(r.created_at)}
              </small>
            </span>
            <div className="adm-actions">
              <button className="adm-primary" onClick={() => void setStatus(r.id, "utilisee")}>
                Remise
              </button>
              <button
                className="adm-secondary"
                onClick={() => {
                  if (window.confirm("Annuler cette récompense et rendre les points au client ?")) {
                    void setStatus(r.id, "annulee")
                  }
                }}
              >
                Annuler
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

function DeletionRequests() {
  const { rows, error, reload } = useRows<DeletionRequest>("account_deletion_requests")
  return (
    <>
      <p className="adm-intro">
        Supprimez le client dans Shopify, puis marquez la demande comme traitée.
      </p>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-panel adm-list">
        {rows?.length === 0 && <p className="adm-empty">Aucune demande pour le moment.</p>}
        {rows?.map((r) => (
          <button
            key={r.id}
            onClick={async () => {
              await adminSave("account_deletion_requests", { ...r, handled: !r.handled })
              await reload()
            }}
          >
            <span>
              <b>{r.email}</b>
              <small>{dateTime(r.created_at)}</small>
            </span>
            <em className={r.handled ? "is-on" : ""}>{r.handled ? "Traitée" : "À traiter"}</em>
          </button>
        ))}
      </div>
    </>
  )
}

function SettingsPanel() {
  const { rows, error, reload } = useRows<Row>("settings")
  if (error) return <p className="adm-error">{error}</p>
  if (!rows) return null
  return (
    <div className="adm-panel">
      <Editor
        fields={settingsFields}
        initial={rows[0] ?? { id: 1 }}
        onSave={async (row) => {
          await adminSave("settings", { ...row, id: 1 })
          await reload()
        }}
      />
    </div>
  )
}

function Dashboard() {
  const bookings = useRows<Booking>("bookings")
  const slots = useRows<Slot>("slots")
  const experiences = useRows<Experience>("experiences")
  const now = new Date()
  const today = now.toDateString()
  const iso = now.toISOString()
  const active = (bookings.rows ?? []).filter((b) => b.status === "confirmee")
  const slotOf = (b: Booking) => slots.rows?.find((s) => s.id === b.slot_id)
  const todayList = active.filter((b) => {
    const slot = slotOf(b)
    return slot && new Date(slot.starts_at).toDateString() === today
  })
  const upcoming = active
    .filter((b) => (slotOf(b)?.starts_at ?? "") > iso)
    .sort((a, b) => (slotOf(a)?.starts_at ?? "").localeCompare(slotOf(b)?.starts_at ?? ""))
  const openSlots = (slots.rows ?? []).filter((s) => !s.closed && s.starts_at > iso).length
  return (
    <>
      <section className="adm-metrics">
        <article>
          <span>RENDEZ-VOUS AUJOURD’HUI</span>
          <strong>{todayList.length}</strong>
        </article>
        <article>
          <span>RÉSERVATIONS À VENIR</span>
          <strong>{upcoming.length}</strong>
        </article>
        <article>
          <span>CRÉNEAUX OUVERTS</span>
          <strong>{openSlots}</strong>
        </article>
      </section>
      <div className="adm-panel adm-list">
        <h2>Prochains rendez-vous</h2>
        {upcoming.length === 0 && <p className="adm-empty">Aucun rendez-vous à venir.</p>}
        {upcoming.slice(0, 8).map((b) => {
          const slot = slotOf(b)
          return (
            <div key={b.id} className="adm-row">
              <span>
                <b>{slot && dateTime(slot.starts_at)}</b>
                <small>
                  {experiences.rows?.find((e) => e.id === slot?.experience_id)?.title} · {b.name} ·{" "}
                  {b.participants} pers.
                </small>
              </span>
            </div>
          )
        })}
      </div>
    </>
  )
}

function ShopifyLinks() {
  const links = [
    ["Produits, prix et stocks", `${SHOP}/products`],
    ["Collections et maisons", `${SHOP}/collections`],
        ["Clients", `${SHOP}/customers`],
    ["Codes promotionnels", `${SHOP}/discounts`],
    ["Livraison et transporteurs", `${SHOP}/settings/shipping`],
  ]
  return (
    <>
      <p className="adm-intro">
        Ces éléments se gèrent dans Shopify. Toute modification apparaît ensuite dans l’app.
      </p>
      <div className="adm-panel adm-list">
        {links.map(([label, href]) => (
          <a key={href} href={href} target="_blank" rel="noreferrer">
            <b>{label}</b>
            <span aria-hidden="true">↗</span>
          </a>
        ))}
      </div>
    </>
  )
}

function SignIn({ onDone }: { onDone: (s: AdminSession) => void }) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <main className="adm-signin">
      <form
        className="adm-panel adm-form"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError(null)
          try {
            onDone(await adminSignIn(email, password))
          } catch (err) {
            setError(err instanceof Error ? err.message : "Connexion impossible.")
          } finally {
            setBusy(false)
          }
        }}
      >
        <div className="adm-logo">
          VANORA <small>ADMINISTRATION</small>
        </div>
        <label className="adm-field">
          <span>E-mail</span>
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="adm-field">
          <span>Mot de passe</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="adm-error" role="alert">
            {error}
          </p>
        )}
        <button className="adm-primary" disabled={busy}>
          {busy ? "Connexion…" : "Se connecter"}
        </button>
      </form>
    </main>
  )
}

const tabs = [
  "Tableau de bord",
  "Commandes",
  "Réservations",
  "Créneaux",
  "Expériences",
  "Journal",
  "Sorties",
  "Alertes sorties",
  "Événements VIP",
  "Annonces",
  "Récompenses",
  "Fidélité clients",
  "Cartes cadeaux",
  "Demandes de suppression",
  "Réglages",
  "Shopify",
]

export default function Admin({ onExit }: { onExit: () => void }) {
  const [session, setSession] = useState<AdminSession | undefined>(undefined)
  const [tab, setTab] = useState(tabs[0])
  useEffect(() => {
    adminSession().then(setSession, () => setSession(null))
  }, [])
  if (backendMode === "none") {
    return (
      <main className="adm-signin">
        <div className="adm-panel">
          <div className="adm-logo">
            VANORA <small>ADMINISTRATION</small>
          </div>
          <p>L’administration n’est pas encore reliée à sa base de données.</p>
        </div>
      </main>
    )
  }
  if (session === undefined) return <p className="adm-empty">Chargement…</p>
  if (!session) return <SignIn onDone={setSession} />
  return (
    <div className="adm-shell">
      <aside className="adm-sidebar">
        <div className="adm-logo">
          VANORA <small>ADMINISTRATION</small>
        </div>
        <nav>
          {tabs.map((name) => (
            <button
              key={name}
              className={tab === name ? "active" : ""}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </nav>
        <div className="adm-sidebar-foot">
          <small>{session.email}</small>
          <button onClick={onExit}>Retour à l’app</button>
          {backendMode === "supabase" && (
            <button
              onClick={async () => {
                await adminSignOut()
                setSession(null)
              }}
            >
              Se déconnecter
            </button>
          )}
        </div>
      </aside>
      <main className="adm-main">
        {backendMode === "local" && (
          <p className="adm-banner">
            Mode développement : ces données restent sur cet appareil et ne sont pas en ligne.
          </p>
        )}
        <h1>{tab}</h1>
        {tab === "Tableau de bord" && <Dashboard />}
        {tab === "Réservations" && <Bookings />}
        {tab === "Créneaux" && <Slots />}
        {tab === "Alertes sorties" && <Alerts />}
        {tab === "Commandes" && <Orders />}
        {tab === "Fidélité clients" && <LoyaltyMembers />}
        {tab === "Cartes cadeaux" && <GiftCards />}
        {tab === "Demandes de suppression" && <DeletionRequests />}
        {tab === "Réglages" && <SettingsPanel />}
        {tab === "Shopify" && <ShopifyLinks />}
        {sections[tab] && <Collection key={tab} section={sections[tab]} />}
      </main>
    </div>
  )
}
