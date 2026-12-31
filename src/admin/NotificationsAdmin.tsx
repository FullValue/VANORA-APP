// Notifications aux clients : envoi ciblé, flows automatiques, historique.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { adminCustomers, backendMode, type AdminCustomer } from "../backend"
import {
  audienceCount,
  cancelCampaign,
  deleteFlow,
  listCampaigns,
  listFlows,
  saveFlow,
  sendCampaign,
  testNotification,
  toggleFlow,
  type Audience,
  type AudienceCount,
  type Campaign,
  type Flow,
  type FlowStep,
  type Rule,
  type RuleType,
  type Trigger,
} from "../backend/notifications"
import { productByHandle, useCatalogueVersion } from "../commerce/liveCatalogue"
import { closeSheet, leaveForm, Switch, Toast, unsaved } from "./navigation"

const TIERS = [
  ["bronze", "Bronze"],
  ["silver", "Silver"],
  ["vip", "VIP"],
] as const

const TARGETS: [string, string][] = [
  ["screen:loyalty", "Sa carte de fidélité"],
  ["screen:shop", "La boutique"],
  ["screen:ai", "Le conseiller olfactif"],
  ["screen:launch", "Les prochaines sorties"],
  ["screen:vip", "L’espace VIP"],
  ["screen:experiences", "Les rendez-vous"],
  ["screen:journal", "Le Journal"],
  ["screen:gift", "Les cartes cadeaux"],
]

// --- Filtres : une phrase par filtre, avec ses valeurs à régler
const RULES: { type: RuleType; group: string; label: string; start: Rule }[] = [
  { type: "a_achete", group: "Ses achats", label: "A déjà acheté un parfum ou une maison", start: { type: "a_achete", variants: [], choix: [] } },
  { type: "pas_achete", group: "Ses achats", label: "N’a jamais acheté un parfum ou une maison", start: { type: "pas_achete", variants: [], choix: [] } },
  { type: "sans_achat", group: "Ses achats", label: "N’a rien acheté depuis un moment", start: { type: "sans_achat", jours: 60 } },
  { type: "achat_recent", group: "Ses achats", label: "A acheté récemment", start: { type: "achat_recent", jours: 30 } },
  { type: "jamais_achete", group: "Ses achats", label: "N’a encore jamais acheté", start: { type: "jamais_achete" } },
  { type: "commandes", group: "Ses achats", label: "Nombre de commandes", start: { type: "commandes", min: 2 } },
  { type: "depense", group: "Ses achats", label: "Montant dépensé", start: { type: "depense", min: 200, jours: 365 } },
  { type: "canal", group: "Ses achats", label: "Où il achète", start: { type: "canal", canal: "boutique" } },
  { type: "bon", group: "Sa carte", label: "A un bon à utiliser", start: { type: "bon" } },
  { type: "presque_bon", group: "Sa carte", label: "Est proche de son prochain bon", start: { type: "presque_bon", min: 50 } },
  { type: "cadeau", group: "Sa carte", label: "A un cadeau à choisir", start: { type: "cadeau" } },
  { type: "anniversaire", group: "Son profil", label: "Fête son anniversaire ce mois-ci", start: { type: "anniversaire" } },
  { type: "inscrit", group: "Son profil", label: "S’est inscrit récemment", start: { type: "inscrit", jours: 30 } },
]

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`
const ruleText = (r: Rule) => {
  const names = r.choix?.length ? r.choix.slice(0, 2).join(", ") + (r.choix.length > 2 ? ` et ${r.choix.length - 2} autres` : "") : "…"
  const since = r.jours ? ` en ${plural(r.jours, "jour")}` : ""
  switch (r.type) {
    case "a_achete": return `a acheté ${names}${since}`
    case "pas_achete": return `n’a pas acheté ${names}`
    case "sans_achat": return `sans achat depuis ${plural(r.jours ?? 0, "jour")}`
    case "achat_recent": return `a acheté ces ${plural(r.jours ?? 0, "dernier jour", "derniers jours")}`
    case "jamais_achete": return "n’a jamais acheté"
    case "commandes": return `au moins ${plural(r.min ?? 1, "commande")}${since}`
    case "depense": return `a dépensé ${r.min} €${since}`
    case "canal": return r.canal === "boutique" ? "achète en boutique" : r.canal === "web" ? "achète sur le site" : "achète dans l’app"
    case "bon": return "a un bon à utiliser"
    case "presque_bon": return `à moins de ${r.min} points d’un bon`
    case "cadeau": return "a un cadeau à choisir"
    case "anniversaire": return "anniversaire ce mois-ci"
    case "inscrit": return `inscrit depuis moins de ${plural(r.jours ?? 0, "jour")}`
  }
}
export const audienceText = (a: Audience) => {
  if (a.clients) return a.noms?.length ? a.noms.slice(0, 3).join(", ") + (a.noms.length > 3 ? ` et ${a.noms.length - 3} autres` : "") : plural(a.clients.length, "client choisi", "clients choisis")
  const who = a.tiers?.length ? a.tiers.map((t) => TIERS.find(([v]) => v === t)![1]).join(" et ") : "Tous les clients"
  return [who, ...(a.regles ?? []).map(ruleText)].join(a.mode === "une" ? ", ou " : ", ")
}
// Un filtre sans parfum choisi ne cible personne de précis : il doit être complété
const incomplete = (a: Audience) =>
  a.clients ? a.clients.length === 0 : (a.regles ?? []).some((r) => (r.type === "a_achete" || r.type === "pas_achete") && !r.variants?.length)

function NumberInput({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText((t) => (Number(t) === value ? t : String(value))), [value])
  return (
    <input
      className="nt-number"
      inputMode="numeric"
      aria-label={label}
      value={text}
      onChange={(e) => {
        const clean = e.target.value.replace(/\D/g, "").slice(0, 5)
        setText(clean)
        if (Number(clean) > 0) onChange(Number(clean))
      }}
      onBlur={() => setText(String(value))}
    />
  )
}

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
const shortId = (id: string) => id.replace(/^.*\//, "")

// Une maison ajoute tous ses parfums d'un coup
function PerfumePick({ rule, onChange }: { rule: Rule; onChange: (r: Rule) => void }) {
  const version = useCatalogueVersion()
  const [query, setQuery] = useState("")
  const choices = useMemo(() => {
    const houses = new Map<string, string[]>()
    const products: { name: string; ids: string[]; house: boolean }[] = []
    for (const p of productByHandle.values()) {
      const ids = (p.variants as { id?: string }[]).flatMap((v) => (v.id ? [shortId(v.id)] : []))
      if (!ids.length) continue
      products.push({ name: p.brand ? `${p.name} · ${p.brand}` : p.name, ids, house: false })
      if (p.brand) houses.set(p.brand, [...(houses.get(p.brand) ?? []), ...ids])
    }
    return [...[...houses].map(([name, ids]) => ({ name: `Toute la maison ${name}`, ids, house: true })), ...products]
  }, [version])
  const words = fold(query).split(/\s+/).filter(Boolean)
  const found = words.length ? choices.filter((c) => words.every((w) => fold(c.name).includes(w)) && !rule.choix?.includes(c.name)).slice(0, 8) : []
  const rebuild = (choix: string[]) =>
    onChange({ ...rule, choix, variants: [...new Set(choices.filter((c) => choix.includes(c.name)).flatMap((c) => c.ids))] })
  return (
    <div className="nt-pick">
      {(rule.choix ?? []).map((name) => (
        <button key={name} type="button" className="nt-tag" aria-label={`Retirer ${name}`} onClick={() => rebuild(rule.choix!.filter((c) => c !== name))}>
          {name} <span aria-hidden="true">×</span>
        </button>
      ))}
      <input type="search" placeholder={choices.length ? "Chercher un parfum ou une maison" : "Le catalogue Shopify se charge…"} disabled={!choices.length} value={query} onChange={(e) => setQuery(e.target.value)} />
      {found.map((c) => (
        <button
          key={c.name}
          type="button"
          className="nt-found"
          onClick={() => {
            rebuild([...(rule.choix ?? []), c.name])
            setQuery("")
          }}
        >
          {c.name}
        </button>
      ))}
      {words.length > 0 && found.length === 0 && <small>Aucun résultat.</small>}
    </div>
  )
}

function RuleCard({ rule, onChange, onRemove }: { rule: Rule; onChange: (r: Rule) => void; onRemove: () => void }) {
  const days = (label: string) => <NumberInput label={label} value={rule.jours ?? 30} onChange={(jours) => onChange({ ...rule, jours })} />
  // Période facultative : « depuis toujours » ou sur les derniers jours
  const period = (
    <select aria-label="Période" value={rule.jours ?? ""} onChange={(e) => onChange({ ...rule, jours: e.target.value ? Number(e.target.value) : undefined })}>
      <option value="">depuis toujours</option>
      {[...new Set([30, 90, 180, 365, ...(rule.jours ? [rule.jours] : [])])].sort((a, b) => a - b).map((d) => (
        <option key={d} value={d}>
          {d === 365 ? "ces 12 derniers mois" : d % 30 === 0 && d > 30 ? `ces ${d / 30} derniers mois` : `ces ${d} derniers jours`}
        </option>
      ))}
    </select>
  )
  const body = () => {
    switch (rule.type) {
      case "a_achete": return <><p>A acheté {period}</p><PerfumePick rule={rule} onChange={onChange} /></>
      case "pas_achete": return <><p>N’a jamais acheté</p><PerfumePick rule={rule} onChange={onChange} /></>
      case "sans_achat": return <p>N’a rien acheté depuis {days("Nombre de jours")} jours</p>
      case "achat_recent": return <p>A acheté dans les {days("Nombre de jours")} derniers jours</p>
      case "commandes": return <p>A passé au moins <NumberInput label="Nombre de commandes" value={rule.min ?? 2} onChange={(min) => onChange({ ...rule, min })} /> commandes {period}</p>
      case "depense": return <p>A dépensé au moins <NumberInput label="Montant en euros" value={rule.min ?? 200} onChange={(min) => onChange({ ...rule, min })} /> € {period}</p>
      case "presque_bon": return <p>À moins de <NumberInput label="Nombre de points" value={rule.min ?? 50} onChange={(min) => onChange({ ...rule, min })} /> points de son prochain bon</p>
      case "inscrit": return <p>Inscrit depuis moins de {days("Nombre de jours")} jours</p>
      case "canal": return (
        <p>
          Achète{" "}
          <select aria-label="Lieu d’achat" value={rule.canal} onChange={(e) => onChange({ ...rule, canal: e.target.value as Rule["canal"] })}>
            <option value="boutique">en boutique</option>
            <option value="web">sur le site</option>
            <option value="app">dans l’app</option>
          </select>
        </p>
      )
      default: return <p>{RULES.find((r) => r.type === rule.type)!.label}</p>
    }
  }
  return (
    <div className="nt-rule">
      <div>{body()}</div>
      <button type="button" aria-label="Retirer ce filtre" onClick={onRemove}>
        ×
      </button>
    </div>
  )
}

function ClientPick({ audience, onChange }: { audience: Audience; onChange: (a: Audience) => void }) {
  const [query, setQuery] = useState("")
  const [found, setFound] = useState<AdminCustomer[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (query.trim().length < 2) return setFound([])
    let stale = false
    const t = window.setTimeout(() => {
      adminCustomers(query.trim()).then(
        (rows) => !stale && (setFound(rows.slice(0, 8)), setError(null)),
        (e) => !stale && setError(backendMode === "local" ? "La recherche de clients marche une fois connecté à la vraie base." : e instanceof Error ? e.message : "Recherche impossible."),
      )
    }, 300)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [query])
  const ids = audience.clients ?? []
  const names = audience.noms ?? []
  return (
    <div className="nt-pick">
      {ids.map((id, i) => (
        <button key={id} type="button" className="nt-tag" aria-label={`Retirer ${names[i]}`} onClick={() => onChange({ clients: ids.filter((x) => x !== id), noms: names.filter((_, k) => k !== i) })}>
          {names[i]} <span aria-hidden="true">×</span>
        </button>
      ))}
      <input type="search" placeholder="Nom ou e-mail du client" value={query} onChange={(e) => setQuery(e.target.value)} />
      {error && <small>{error}</small>}
      {found
        .filter((c) => !ids.includes(c.user_id))
        .map((c) => {
          const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email
          return (
            <button
              key={c.user_id}
              type="button"
              className="nt-found"
              onClick={() => {
                onChange({ clients: [...ids, c.user_id], noms: [...names, name] })
                setQuery("")
              }}
            >
              {name}
              <small>{c.email}</small>
            </button>
          )
        })}
    </div>
  )
}

function AudienceEditor({ value, onChange, withClients = true }: { value: Audience; onChange: (a: Audience) => void; withClients?: boolean }) {
  const [adding, setAdding] = useState(false)
  const precise = Boolean(value.clients)
  const rules = value.regles ?? []
  const tiers = value.tiers ?? []
  const setRules = (regles: Rule[]) => onChange({ ...value, regles })
  return (
    <div className="nt-audience">
      {withClients && (
        <div className="adm-views" role="group" aria-label="Destinataires">
          <button type="button" className={precise ? "" : "is-on"} aria-pressed={!precise} onClick={() => precise && onChange({})}>
            Un groupe
          </button>
          <button type="button" className={precise ? "is-on" : ""} aria-pressed={precise} onClick={() => !precise && onChange({ clients: [], noms: [] })}>
            Des clients précis
          </button>
        </div>
      )}
      {precise ? (
        <ClientPick audience={value} onChange={onChange} />
      ) : (
        <>
          <div className="ad-chips" role="group" aria-label="Statut de la carte">
            <button type="button" aria-pressed={!tiers.length} onClick={() => onChange({ ...value, tiers: [] })}>
              Tous les statuts
            </button>
            {TIERS.map(([t, label]) => (
              <button key={t} type="button" aria-pressed={tiers.includes(t)} onClick={() => onChange({ ...value, tiers: tiers.includes(t) ? tiers.filter((x) => x !== t) : [...tiers, t] })}>
                {label}
              </button>
            ))}
          </div>
          {rules.length > 1 && (
            <label className="nt-mode">
              Le client doit remplir
              <select value={value.mode ?? "toutes"} onChange={(e) => onChange({ ...value, mode: e.target.value as Audience["mode"] })}>
                <option value="toutes">tous ces filtres</option>
                <option value="une">au moins un de ces filtres</option>
              </select>
            </label>
          )}
          {rules.map((r, i) => (
            <RuleCard key={i} rule={r} onChange={(next) => setRules(rules.map((x, k) => (k === i ? next : x)))} onRemove={() => setRules(rules.filter((_, k) => k !== i))} />
          ))}
          {adding ? (
            <div className="nt-menu">
              {["Ses achats", "Sa carte", "Son profil"].map((g) => (
                <div key={g}>
                  <b>{g}</b>
                  {RULES.filter((r) => r.group === g).map((r) => (
                    <button
                      key={r.type}
                      type="button"
                      onClick={() => {
                        setRules([...rules, { ...r.start }])
                        setAdding(false)
                      }}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              ))}
              <button type="button" className="adm-secondary" onClick={() => setAdding(false)}>
                Fermer
              </button>
            </div>
          ) : (
            <button type="button" className="nt-add" onClick={() => setAdding(true)}>
              + Ajouter un filtre
            </button>
          )}
        </>
      )}
    </div>
  )
}

function useCount(audience: Audience) {
  const [count, setCount] = useState<AudienceCount | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = JSON.stringify(audience)
  useEffect(() => {
    setCount(null)
    setError(null)
    if (incomplete(audience)) return
    let stale = false
    const t = window.setTimeout(() => {
      audienceCount(audience).then(
        (c) => !stale && setCount(c),
        (e) => !stale && setError(e instanceof Error ? e.message : "Comptage impossible."),
      )
    }, 350)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [key])
  return { count, error }
}

function CountLine({ audience, result }: { audience: Audience; result: ReturnType<typeof useCount> }) {
  if (result.error) return <p className="adm-error" role="alert">{result.error}</p>
  if (incomplete(audience)) return <p className="nt-count">{audience.clients ? "Choisissez au moins un client." : "Choisissez un parfum ou une maison dans le filtre."}</p>
  if (!result.count) return <p className="nt-count">Comptage…</p>
  return (
    <p className="nt-count" role="status">
      <strong>{plural(result.count.clients, "client")}</strong>
      {result.count.clients > 0 && <span>dont {result.count.telephones.toLocaleString("fr-FR")} sur l’écran verrouillé, les autres dans l’app</span>}
    </p>
  )
}

// --- Le message, avec son aperçu sur un iPhone
const VARIABLES: [string, string, string][] = [
  ["{prenom}", "Prénom", "Clara"],
  ["{statut}", "Statut", "Silver"],
  ["{points}", "Points restants", "40"],
  ["{bon}", "Valeur du bon", "20 €"],
]
const sample = (text: string) => VARIABLES.reduce((t, [k, , v]) => t.split(k).join(v), text)

type Message = { title: string; body: string; target: string | null }

function MessageFields({ value, onChange }: { value: Message; onChange: (m: Message) => void }) {
  const field = useRef<"title" | "body">("body")
  const product = value.target?.startsWith("product:") ? value.target.slice(8) : null
  return (
    <>
      <div className="nt-phone" aria-hidden="true">
        <img src="/vanora/logo-mark.png" alt="" />
        <span>
          <b>{sample(value.title) || "Titre du message"}</b>
          <small>{sample(value.body) || "Votre texte s’affichera ici."}</small>
        </span>
        <i>maintenant</i>
      </div>
      <label className="adm-field">
        <span>
          Titre <i>{value.title.length} / 80</i>
        </span>
        <input maxLength={80} value={value.title} onFocus={() => (field.current = "title")} onChange={(e) => onChange({ ...value, title: e.target.value })} />
      </label>
      <label className="adm-field">
        <span>
          Texte <i>{value.body.length} / 240</i>
        </span>
        <textarea rows={3} maxLength={240} value={value.body} onFocus={() => (field.current = "body")} onChange={(e) => onChange({ ...value, body: e.target.value })} />
      </label>
      <div className="nt-vars">
        <small>Personnaliser :</small>
        {VARIABLES.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              const f = field.current
              const next = `${value[f]}${value[f] && !value[f].endsWith(" ") ? " " : ""}${key}`
              if (next.length <= (f === "title" ? 80 : 240)) onChange({ ...value, [f]: next })
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="adm-field">
        <span>En touchant la notification, le client ouvre</span>
        <select
          value={product !== null ? "product:" : (value.target ?? "")}
          onChange={(e) => onChange({ ...value, target: e.target.value === "product:" ? `product:${productByHandle.keys().next().value}` : e.target.value || null })}
        >
          <option value="">Ses notifications</option>
          {TARGETS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
          <option value="product:">Un parfum</option>
        </select>
      </label>
      {product !== null && (
        <label className="adm-field">
          <span>Quel parfum</span>
          <select value={product} onChange={(e) => onChange({ ...value, target: `product:${e.target.value}` })}>
            {[...productByHandle.values()]
              .sort((a, b) => a.name.localeCompare(b.name, "fr"))
              .map((p) => (
                <option key={p.handle} value={p.handle}>
                  {p.name}
                  {p.brand ? ` · ${p.brand}` : ""}
                </option>
              ))}
          </select>
        </label>
      )}
    </>
  )
}

const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
const errorOf = (e: unknown) => (e instanceof Error ? e.message : "L’opération a échoué.")

function useUnsaved(dirty: boolean) {
  useEffect(() => {
    unsaved.current = dirty
    return () => {
      unsaved.current = false
    }
  }, [dirty])
}

function Compose({ onSent }: { onSent: (text: string) => void }) {
  const [audience, setAudience] = useState<Audience>({})
  const [message, setMessage] = useState<Message>({ title: "", body: "", target: "screen:loyalty" })
  const [later, setLater] = useState(false)
  const [at, setAt] = useState("")
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const result = useCount(audience)
  useUnsaved(Boolean(message.title || message.body))
  const n = result.count?.clients ?? 0
  const date = later && at ? new Date(at) : null
  const ready = message.title.trim() !== "" && n > 0 && (!later || (date !== null && date.getTime() > Date.now()))
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      await action()
    } catch (e) {
      setError(errorOf(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <section className="adm-panel nt-step">
        <h2>À qui ?</h2>
        <AudienceEditor value={audience} onChange={setAudience} />
        <CountLine audience={audience} result={result} />
      </section>
      <section className="adm-panel nt-step">
        <h2>Quel message ?</h2>
        <div className="adm-form">
          <MessageFields value={message} onChange={setMessage} />
        </div>
      </section>
      <section className="adm-panel nt-step">
        <h2>Quand ?</h2>
        <div className="adm-views" role="group" aria-label="Moment de l’envoi">
          <button type="button" className={later ? "" : "is-on"} aria-pressed={!later} onClick={() => setLater(false)}>
            Maintenant
          </button>
          <button type="button" className={later ? "is-on" : ""} aria-pressed={later} onClick={() => setLater(true)}>
            Plus tard
          </button>
        </div>
        {later && (
          <label className="adm-field">
            <span>Date et heure</span>
            <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
            {date && date.getTime() <= Date.now() && <small className="adm-error">Choisissez un moment à venir.</small>}
          </label>
        )}
      </section>
      {error && <p className="adm-error" role="alert">{error}</p>}
      {note && <p className="adm-ok" role="status">{note}</p>}
      <div className="adm-actions nt-send">
        <button
          type="button"
          className="adm-secondary"
          disabled={busy || !message.title.trim()}
          onClick={() =>
            void run(async () => {
              await testNotification(message.title, message.body, message.target)
              setNote(backendMode === "local" ? "En développement, l’essai n’est pas envoyé." : "Essai envoyé, seulement à vous.")
            })
          }
        >
          M’envoyer un essai
        </button>
        <button
          type="button"
          className="adm-primary"
          disabled={busy || !ready}
          onClick={() => {
            const text = date ? `Programmer ce message pour ${plural(n, "client")}, ${when(date.toISOString())} ?` : `Envoyer ce message à ${plural(n, "client")} maintenant ? Un envoi parti ne se rattrape pas.`
            if (!window.confirm(text)) return
            void run(async () => {
              await sendCampaign({ ...message, audience, send_at: date?.toISOString() ?? null })
              unsaved.current = false
              onSent(date ? "Envoi programmé." : `Message envoyé à ${plural(n, "client")}.`)
            })
          }}
        >
          {busy ? "Un instant…" : date ? "Programmer l’envoi" : n > 0 ? `Envoyer à ${plural(n, "client")}` : "Envoyer"}
        </button>
      </div>
    </>
  )
}

// --- Flows
const TRIGGERS: Record<Trigger, { label: string; event: string; moments: "apres" | "avant" | "deux" }> = {
  inscription: { label: "Le client crée son compte", event: "l’inscription", moments: "apres" },
  achat: { label: "Le client fait un achat", event: "l’achat", moments: "apres" },
  inactif: { label: "Le client n’achète plus", event: "son dernier achat", moments: "apres" },
  presque_bon: { label: "Le client approche d’un bon", event: "ce moment", moments: "apres" },
  bon_disponible: { label: "Un bon est disponible", event: "l’arrivée du bon", moments: "apres" },
  bon_expire: { label: "Un bon va expirer", event: "la date limite", moments: "avant" },
  statut: { label: "Le client passe Silver ou VIP", event: "le nouveau statut", moments: "apres" },
  cadeau: { label: "Un cadeau attend d’être choisi", event: "l’ouverture du cadeau", moments: "apres" },
  anniversaire: { label: "L’anniversaire du client", event: "l’anniversaire", moments: "deux" },
}
const UNITS: [number, string, string][] = [
  [1440, "jour", "jours"],
  [60, "heure", "heures"],
  [1, "minute", "minutes"],
]
const unitOf = (minutes: number) => UNITS.find(([u]) => minutes !== 0 && minutes % u === 0)?.[0] ?? 1440
const moment = (minutes: number, trigger: Trigger) => {
  if (minutes === 0) return trigger === "anniversaire" ? "Le jour même" : "Tout de suite"
  const size = Math.abs(minutes)
  const [u, one, many] = UNITS.find(([x]) => size % x === 0)!
  return `${plural(size / u, one, many)} ${minutes < 0 ? "avant" : "après"} ${TRIGGERS[trigger].event}`
}

const blankStep = (trigger: Trigger, after = 0): FlowStep => ({ delay_minutes: TRIGGERS[trigger].moments === "avant" ? -10080 : after, title: "", body: "", target: "screen:loyalty" })

function StepEditor({ step, index, trigger, only, onChange, onRemove }: { step: FlowStep; index: number; trigger: Trigger; only: boolean; onChange: (s: FlowStep) => void; onRemove: () => void }) {
  const size = Math.abs(step.delay_minutes)
  const [unit, setUnit] = useState(unitOf(step.delay_minutes))
  const moments = TRIGGERS[trigger].moments
  const sign = moments === "avant" || step.delay_minutes < 0 ? -1 : 1
  const mode = size === 0 ? "jour" : sign < 0 ? "avant" : "apres"
  return (
    <section className="adm-panel nt-flow-step">
      <header>
        <i aria-hidden="true">{index + 1}</i>
        <h3>{moment(step.delay_minutes, trigger)}</h3>
        {!only && (
          <button type="button" className="adm-link" onClick={onRemove}>
            Retirer
          </button>
        )}
      </header>
      <div className="nt-delay">
        <select
          aria-label="Moment"
          value={mode}
          onChange={(e) => onChange({ ...step, delay_minutes: e.target.value === "jour" ? 0 : (e.target.value === "avant" ? -1 : 1) * (size || unit) })}
        >
          {moments !== "avant" && <option value="jour">{trigger === "anniversaire" ? "Le jour même" : "Tout de suite"}</option>}
          {moments !== "avant" && <option value="apres">Après</option>}
          {moments !== "apres" && <option value="avant">Avant</option>}
        </select>
        {size > 0 && (
          <>
            <NumberInput label="Durée" value={Math.max(1, Math.round(size / unit))} onChange={(v) => onChange({ ...step, delay_minutes: sign * Math.min(525600, v * unit) })} />
            <select
              aria-label="Unité"
              value={unit}
              onChange={(e) => {
                const next = Number(e.target.value)
                setUnit(next)
                onChange({ ...step, delay_minutes: sign * Math.min(525600, Math.max(1, Math.round(size / unit)) * next) })
              }}
            >
              {UNITS.map(([u, , many]) => (
                <option key={u} value={u}>
                  {many}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      <div className="adm-form">
        <MessageFields value={step} onChange={(m) => onChange({ ...step, ...m })} />
      </div>
    </section>
  )
}

function FlowEditor({ initial, onClose, onSaved }: { initial: Flow; onClose: () => void; onSaved: (text: string) => void }) {
  const [flow, setFlow] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = JSON.stringify(flow) !== JSON.stringify(initial)
  useUnsaved(dirty)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    window.scrollTo(0, 0)
    const handler = () => close.current()
    closeSheet.current = handler
    return () => {
      if (closeSheet.current === handler) closeSheet.current = null
    }
  }, [])
  const result = useCount(flow.audience)
  const setSteps = (steps: FlowStep[]) => setFlow({ ...flow, steps })
  const missing = !flow.name.trim() ? "Donnez un nom au flow." : flow.steps.some((s) => !s.title.trim()) ? "Chaque message a besoin d’un titre." : incomplete(flow.audience) ? "Complétez le filtre sur les parfums." : null
  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      unsaved.current = false
      onSaved(done)
    } catch (e) {
      setError(errorOf(e))
      setBusy(false)
    }
  }
  return (
    <>
      <section className="adm-panel nt-step">
        <div className="adm-form">
          <label className="adm-field">
            <span>Nom du flow</span>
            <input maxLength={80} placeholder="Par exemple : Après un achat" value={flow.name} onChange={(e) => setFlow({ ...flow, name: e.target.value })} />
          </label>
          <label className="adm-field">
            <span>Il démarre quand</span>
            <select
              value={flow.trigger}
              onChange={(e) => {
                const trigger = e.target.value as Trigger
                const { moments } = TRIGGERS[trigger]
                // Les moments suivent le déclencheur : « avant » n'a de sens que pour une date connue
                const steps = flow.steps.map((s) => ({
                  ...s,
                  delay_minutes: moments === "avant" ? -Math.max(1440, Math.abs(s.delay_minutes)) : moments === "apres" ? Math.abs(s.delay_minutes) : s.delay_minutes,
                }))
                setFlow({ ...flow, trigger, steps })
              }}
            >
              {Object.entries(TRIGGERS).map(([t, d]) => (
                <option key={t} value={t}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          {flow.trigger === "presque_bon" && (
            <p className="nt-inline">
              Quand il reste au plus <NumberInput label="Points restants" value={flow.points} onChange={(points) => setFlow({ ...flow, points: Math.min(points, 1000) })} /> points
            </p>
          )}
        </div>
      </section>
      <section className="adm-panel nt-step">
        <h2>Pour quels clients ?</h2>
        <AudienceEditor withClients={false} value={flow.audience} onChange={(audience) => setFlow({ ...flow, audience })} />
        <CountLine audience={flow.audience} result={result} />
        <small>Ce groupe est vérifié à chaque message : un client qui n’y est plus ne reçoit pas la suite.</small>
      </section>
      <h2 className="nt-title">Les messages</h2>
      {flow.steps.map((s, i) => (
        <StepEditor
          key={s.id ?? `n${i}`}
          step={s}
          index={i}
          trigger={flow.trigger}
          only={flow.steps.length === 1}
          onChange={(next) => setSteps(flow.steps.map((x, k) => (k === i ? next : x)))}
          onRemove={() => setSteps(flow.steps.filter((_, k) => k !== i))}
        />
      ))}
      {flow.steps.length < 12 && (
        <button type="button" className="nt-add" onClick={() => setSteps([...flow.steps, blankStep(flow.trigger, Math.max(0, ...flow.steps.map((s) => s.delay_minutes)) + 4320)])}>
          + Ajouter un message à un autre moment
        </button>
      )}
      {error && <p className="adm-error" role="alert">{error}</p>}
      <div className={dirty ? "adm-actions ad-save nt-save is-on" : "adm-actions ad-save nt-save"}>
        <button type="button" className="adm-primary" disabled={busy || !dirty || missing !== null} onClick={() => void run(() => saveFlow(flow), "Flow enregistré.")}>
          {busy ? "Enregistrement…" : !dirty ? "Aucun changement" : "Enregistrer"}
        </button>
        <button type="button" className="adm-secondary" onClick={() => leaveForm() && onClose()}>
          Annuler
        </button>
        {dirty && missing && <small>{missing}</small>}
      </div>
      {flow.id && (
        <button
          type="button"
          className="adm-danger ad-delete nt-delete"
          disabled={busy}
          onClick={() => window.confirm(`Supprimer le flow « ${initial.name} » ? Il n’enverra plus rien.`) && void run(() => deleteFlow(flow.id!), "Flow supprimé.")}
        >
          Supprimer ce flow
        </button>
      )}
    </>
  )
}

function Flows({ notify, onEditing }: { notify: (t: string, undo?: () => void) => void; onEditing: (on: boolean) => void }) {
  const [flows, setFlows] = useState<Flow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Flow | null>(null)
  const load = useCallback(() => listFlows().then((f) => (setFlows(f), setError(null)), (e) => setError(errorOf(e))), [])
  useEffect(() => void load(), [load])
  useEffect(() => onEditing(editing !== null), [editing])
  if (editing) {
    return (
      <FlowEditor
        initial={editing}
        onClose={() => setEditing(null)}
        onSaved={(text) => {
          setEditing(null)
          void load()
          notify(text)
        }}
      />
    )
  }
  const set = async (f: Flow, on: boolean, undoable = true) => {
    setFlows((all) => all!.map((x) => (x.id === f.id ? { ...x, enabled: on } : x)))
    try {
      await toggleFlow(f.id!, on)
      notify(on ? `« ${f.name} » est actif.` : `« ${f.name} » est coupé.`, undoable ? () => void set(f, !on, false) : undefined)
    } catch (e) {
      setError(errorOf(e))
    }
    void load()
  }
  return (
    <>
      <div className="adm-head">
        <p>Un flow envoie ses messages tout seul, au bon moment. Les messages partent entre 9 h et 20 h, une seule fois par client et par événement.</p>
        <button className="adm-primary" onClick={() => setEditing({ name: "", trigger: "achat", audience: {}, points: 50, enabled: false, steps: [blankStep("achat")] })}>
          Créer un flow
        </button>
      </div>
      {error && <p className="adm-error" role="alert">{error}</p>}
      {!flows && !error && <p className="adm-empty">Chargement…</p>}
      {flows?.length === 0 && <p className="adm-empty">Aucun flow pour le moment.</p>}
      {flows?.map((f) => {
        const sent = f.steps.reduce((n, s) => n + (s.envoyes ?? 0), 0)
        const seen = f.steps.reduce((n, s) => n + (s.lus ?? 0), 0)
        return (
          <article key={f.id} className={f.enabled ? "nt-flow is-on" : "nt-flow"}>
            <Switch checked={f.enabled} label={f.name} help={`${TRIGGERS[f.trigger].label} · ${audienceText(f.audience)}`} onChange={(on) => void set(f, on)} />
            <button type="button" onClick={() => setEditing(f)} aria-label={`Modifier ${f.name}`}>
              <ol>
                {[...f.steps]
                  .sort((a, b) => a.delay_minutes - b.delay_minutes)
                  .map((s, i) => (
                    <li key={s.id ?? i}>
                      <small>{moment(s.delay_minutes, f.trigger)}</small>
                      <b>{sample(s.title)}</b>
                    </li>
                  ))}
              </ol>
              <span>
                {sent > 0 ? `${plural(sent, "message envoyé", "messages envoyés")}, ${plural(seen, "lu")}` : "Rien d’envoyé pour l’instant"}
                <u>Modifier</u>
              </span>
            </button>
          </article>
        )
      })}
    </>
  )
}

function History({ notify }: { notify: (t: string) => void }) {
  const [rows, setRows] = useState<Campaign[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => listCampaigns().then((c) => (setRows(c), setError(null)), (e) => setError(errorOf(e))), [])
  useEffect(() => void load(), [load])
  if (error) return <p className="adm-error" role="alert">{error}</p>
  if (!rows) return <p className="adm-empty">Chargement…</p>
  if (rows.length === 0) return <p className="adm-empty">Vos envois apparaîtront ici, avec le nombre de clients qui les ont lus.</p>
  return (
    <div className="ad-list">
      {rows.map((c) => (
        <div key={c.id} className="nt-sent">
          <span>
            <b>{sample(c.title)}</b>
            {c.body && <small>{sample(c.body)}</small>}
            <small>
              {audienceText(c.audience)}
              <br />
              {c.status === "programmee" ? `Partira ${when(c.send_at)}` : c.status === "annulee" ? "Annulé" : `Envoyé ${when(c.sent_at ?? c.send_at)}`}
            </small>
          </span>
          {c.status === "programmee" ? (
            <button
              type="button"
              className="adm-secondary"
              onClick={() =>
                window.confirm("Annuler cet envoi programmé ?") &&
                void cancelCampaign(c.id).then(
                  () => (notify("Envoi annulé."), load()),
                  (e) => setError(errorOf(e)),
                )
              }
            >
              Annuler
            </button>
          ) : c.status === "envoyee" ? (
            <em>
              <strong>{c.recipients}</strong> {c.recipients > 1 ? "clients" : "client"}
              <br />
              <strong>{c.lus}</strong> {c.lus > 1 ? "lus" : "lu"}
            </em>
          ) : null}
        </div>
      ))}
    </div>
  )
}

export default function NotificationsAdmin() {
  const [view, setView] = useState<"envoyer" | "flows" | "historique">("envoyer")
  const [editing, setEditing] = useState(false)
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const go = (next: typeof view) => leaveForm() && setView(next)
  return (
    <div className="nt">
      {!editing && (
        <div className="adm-views nt-views" role="group" aria-label="Notifications clients">
          {([["envoyer", "Envoyer"], ["flows", "Flows"], ["historique", "Historique"]] as const).map(([v, label]) => (
            <button key={v} type="button" className={view === v ? "is-on" : ""} aria-pressed={view === v} onClick={() => go(v)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {view === "envoyer" && (
        <Compose
          onSent={(text) => {
            setToast({ text })
            setView("historique")
          }}
        />
      )}
      {view === "flows" && <Flows onEditing={setEditing} notify={(text, undo) => setToast({ text, undo })} />}
      {view === "historique" && <History notify={(text) => setToast({ text })} />}
      {toast && <Toast text={toast.text} onUndo={toast.undo} onClose={() => setToast(null)} />}
    </div>
  )
}
