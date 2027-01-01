// Administration du Cercle VANORA V2 : mise en service, règles, cadeaux, échantillons, sélection VIP,
// campagnes publiques, contrôle des membres, alertes et journal. Toute modification est journalisée en base.
import { useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { FocusField } from "./navigation"
import { adminFindMember, invokeFunction, supabase } from "../backend"
import { CercleSpace, CercleTiers } from "../Cercle"
import { levelsOf, tierLabel, type Cercle, type CerclePerk, type CercleStep, type Tier } from "../commerce/cercle"
import { productByHandle, useCatalogueVersion } from "../commerce/liveCatalogue"

const db = () => {
  if (!supabase) throw new Error("Base de données indisponible.")
  return supabase
}
const eur = (c: number) => `${(c / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €`
const day = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" }) : "—"
const errorText = (e: unknown) => {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)
  if (m.includes("CONFLIT_OFFRES")) return "Une autre offre active couvre déjà une de ces références sur la même période."
  if (m.includes("OFFRE_ACTIVE_A_SUSPENDRE") || m.includes("ETAT_OFFRE_INTERDIT")) return "Ce changement d’état n’est pas autorisé (une offre active ne se modifie pas : suspendez-la d’abord)."
  if (m.includes("PALIERS_INCOHERENTS")) return "Le seuil VIP doit être plus haut que le seuil Silver, et aucun seuil ne peut être à zéro."
  if (m.includes("PALIERS_EN_DOUBLE")) return "Deux paliers ont le même nom ou le même nombre de points."
  if (m.includes("TROP_DE_PALIERS")) return "Trois paliers ajoutés au maximum."
  if (m.includes("ACCES_REFUSE")) return "Accès réservé à l’équipe."
  return m || "L’opération a échoué."
}

type Rules = Record<string, number | boolean | string | null>

function useTable<T>(table: string, order = "created_at") {
  const [rows, setRows] = useState<T[]>([])
  const [error, setError] = useState<string | null>(null)
  const refresh = useCallback(async () => {
    const { data, error } = await db().from(table).select("*").order(order, { ascending: false })
    if (error) setError(errorText(error))
    else setRows((data ?? []) as T[])
  }, [table, order])
  useEffect(() => {
    void refresh()
  }, [refresh])
  return { rows, error, refresh }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const wanted = useContext(FocusField) === title
  const [open, setOpen] = useState(wanted)
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!wanted) return
    setOpen(true)
    box.current?.scrollIntoView({ block: "start" })
  }, [wanted])
  return (
    <section className="adm-panel" ref={box}>
      <button className="adm-cc-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <b>{title}</b>
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && <div className="adm-cc-body">{children}</div>}
    </section>
  )
}

// --- Mise en service et règles
const RULE_FIELDS: [string, string, "cents" | "int"][] = [
  ["tranche_cents", "Points par bon", "cents"],
  ["voucher_min_cents", "Minimum d’achat du bon (€)", "cents"],
  ["voucher_months", "Validité du bon (mois)", "int"],
  ["birthday_days", "Durée anniversaire (jours)", "int"],
  ["return_days", "Délai avant de créditer les points (0 : dès le paiement)", "int"],
]

function RulesPanel() {
  const [rules, setRules] = useState<Rules | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await db().from("cercle_rules").select("*").eq("id", 1).maybeSingle()
    if (error) return setErr(errorText(error))
    setRules(data as Rules)
    setDraft(
      Object.fromEntries(
        RULE_FIELDS.map(([k, , t]) => [k, String(t === "cents" ? Number(data?.[k] ?? 0) / 100 : data?.[k] ?? "")]),
      ),
    )
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  if (!rules) return <p className="adm-empty">{err ?? "Chargement…"}</p>
  const save = async (patch: Rules) => {
    setErr(null)
    setMsg(null)
    const { error } = await db().from("cercle_rules").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1)
    if (error) setErr(errorText(error))
    else {
      setMsg("Enregistré et journalisé.")
      await load()
    }
  }
  return (
    <>
      <div className="adm-cc-status">
        <div>
          <b>{rules.enabled ? "Le Cercle V2 est en service" : "Le Cercle V2 est désactivé"}</b>
          <small>
            {rules.enabled
              ? `Depuis le ${day(rules.live_since as string)} · règles ${rules.rules_version}. Seuls les achats payés depuis cette date comptent.`
              : "Les clients voient toujours l’ancienne carte de fidélité. Activez après la recette."}
          </small>
        </div>
        <button
          className={rules.enabled ? "adm-secondary" : "adm-primary"}
          onClick={() => {
            const text = rules.enabled
              ? "Désactiver le Cercle V2 ? Les membres retrouveront l’ancienne carte ; le registre est conservé."
              : "Mettre le Cercle V2 en service maintenant ? À faire uniquement après le feu vert de la recette."
            if (window.confirm(text)) void save({ enabled: !rules.enabled })
          }}
        >
          {rules.enabled ? "Désactiver" : "Mettre en service"}
        </button>
      </div>
      <form
        className="adm-form"
        onSubmit={(e) => {
          e.preventDefault()
          const patch: Rules = {}
          for (const [k, , t] of RULE_FIELDS) {
            const n = Number((draft[k] ?? "").replace(",", "."))
            if (!Number.isFinite(n)) return setErr("Valeur invalide.")
            patch[k] = t === "cents" ? Math.round(n * 100) : Math.round(n)
          }
          patch.rules_version = String(rules.rules_version ?? "V2.0")
          if ("public_points" in rules) patch.public_points = Boolean(rules.public_points)
          // Colonne ajoutée par 034 : absente d'une base plus ancienne, on n'y touche pas
          if ("eligible_collection" in rules) patch.eligible_collection = String(rules.eligible_collection ?? "").trim() || null
          void save(patch)
        }}
      >
        <p className="adm-intro">Règles communes à tous. Les seuils, bons, anniversaires, échantillons et cadeaux de chaque statut se règlent dans « Paliers ».</p>
        {RULE_FIELDS.map(([k, label]) => (
          <label className="adm-field" key={k}>
            <span>{label}</span>
            <input inputMode="decimal" value={draft[k] ?? ""} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
          </label>
        ))}
        {"eligible_collection" in rules && (
          <label className="adm-field">
            <span>Collection des produits éligibles aux bons et à l’anniversaire</span>
            <input
              value={String(rules.eligible_collection ?? "")}
              placeholder="eligible-cercle"
              autoCapitalize="none"
              onChange={(e) => setRules({ ...rules, eligible_collection: e.target.value })}
            />
            <small>
              Fin de l’adresse de la collection dans Shopify, sans les articles en prix barré. Vide : sur le site, les bons
              passent sur toute la boutique ; l’app, elle, les refuse toujours avec un prix barré.
              S’applique aux bons créés ensuite.
            </small>
          </label>
        )}
        {"public_points" in rules && (
          <label className="adm-check">
            <input
              type="checkbox"
              checked={Boolean(rules.public_points)}
              onChange={(e) => setRules({ ...rules, public_points: e.target.checked })}
            />
            Les articles en promotion rapportent aussi des points, sur le prix payé
          </label>
        )}
        <label className="adm-field">
          <span>Version des règles</span>
          <input value={String(rules.rules_version ?? "")} onChange={(e) => setRules({ ...rules, rules_version: e.target.value })} />
          <small>Changez la version à chaque modification : chaque achat garde la version appliquée.</small>
        </label>
        {err && <p className="adm-error">{err}</p>}
        {msg && <p className="adm-ok">{msg}</p>}
        <div className="adm-actions">
          <button className="adm-primary">Enregistrer les règles</button>
        </div>
      </form>
    </>
  )
}

// --- Paliers : une fiche par palier, le nombre de clients concernés avant d'enregistrer, et ce que voit le client
type Gift = { id: string; tier: string; title: string; description: string | null; image: string | null; stock_boutique: number; stock_colis: number; active: boolean }
type Sample = { id: string; title: string; image: string | null; stock: number; active: boolean }
type Step = CercleStep & { active: boolean }
type StepDraft = { id: string; name: string; points: string; days: string; voucher: string; birthday: string; samples: string; look: Tier }
type Counts = Record<string, number>

const TIERS: Tier[] = ["bronze", "silver", "vip"]
const MAX_STEPS = 3
type FieldRow = [string, string, string, "cents" | "int"]
const tierFields = (t: Tier): FieldRow[] => [
  ...(t === "bronze" ? [] : [[`${t}_cents`, "Points à atteindre", "sur douze mois", "cents"] as FieldRow]),
  ...(t === "vip" ? [["vip_days", "Jours d’achat", "distincts", "int"] as FieldRow] : []),
  [`voucher_${t}_cents`, "Bon", "en euros", "cents"],
  [`birthday_${t}`, "Anniversaire", "remise en %", "int"],
  [`samples_${t}`, "Échantillons", "au choix", "int"],
]
const STEP_FIELDS: [Exclude<keyof StepDraft, "look">, string, string][] = [
  ["points", "Points à atteindre", "sur douze mois"],
  ["days", "Jours d’achat", "0 : sans condition"],
  ["voucher", "Bon", "en euros"],
  ["birthday", "Anniversaire", "remise en %"],
  ["samples", "Échantillons", "au choix"],
]
const ALL_TIER_FIELDS = TIERS.flatMap(tierFields)
const draftOf = (rules: Rules): Record<string, string> =>
  Object.fromEntries(ALL_TIER_FIELDS.map(([k, , , t]) => [k, String(t === "cents" ? Number(rules[k] ?? 0) / 100 : (rules[k] ?? ""))]))
const stepDraftOf = (s: CercleStep): StepDraft => ({
  id: s.id, name: s.name, points: String(s.points_cents / 100), days: String(s.days), voucher: String(s.voucher_cents / 100), birthday: String(s.birthday), samples: String(s.samples), look: s.look,
})

// Valeurs saisies, prêtes à enregistrer, ou la raison du refus
function readDraft(draft: Record<string, string>, steps: StepDraft[]): { patch: Record<string, number>; steps: CercleStep[] } | { problem: string } {
  const number = (text: string | undefined, whole: boolean) => {
    const clean = (text ?? "").trim().replace(",", ".")
    const n = Number(clean)
    return !clean || !Number.isFinite(n) || n < 0 || (whole && !Number.isInteger(n)) ? null : n
  }
  const patch: Record<string, number> = {}
  for (const t of TIERS) {
    for (const [k, label, , kind] of tierFields(t)) {
      const n = number(draft[k], kind === "int")
      if (n === null) return { problem: `${tierLabel(t)}, « ${label} » : indiquez un nombre${kind === "int" ? " entier" : ""}.` }
      patch[k] = kind === "cents" ? Math.round(n * 100) : n
    }
    if (patch[`voucher_${t}_cents`] <= 0) return { problem: `${tierLabel(t)} : le bon ne peut pas valoir zéro.` }
    if (patch[`birthday_${t}`] > 90) return { problem: `${tierLabel(t)} : la remise d’anniversaire ne peut pas dépasser 90 %.` }
  }
  if (patch.silver_cents <= 0 || patch.vip_cents <= patch.silver_cents) return { problem: "Le seuil VIP doit être plus haut que le seuil Silver, et aucun seuil ne peut être à zéro." }
  if (patch.vip_days < 1) return { problem: "Le statut VIP demande au moins un jour d’achat." }
  const names = new Set(["bronze", "silver", "vip"])
  const goals = new Set([patch.silver_cents, patch.vip_cents])
  const out: CercleStep[] = []
  for (const s of steps) {
    const name = s.name.trim()
    if (!name) return { problem: "Donnez un nom au nouveau palier." }
    if (names.has(name.toLowerCase())) return { problem: `Deux paliers s’appellent « ${name} ».` }
    names.add(name.toLowerCase())
    const values: Partial<Record<keyof StepDraft, number>> = {}
    for (const [k, label] of STEP_FIELDS) {
      const whole = k !== "points" && k !== "voucher"
      const n = number(s[k], whole)
      if (n === null) return { problem: `${name}, « ${label} » : indiquez un nombre${whole ? " entier" : ""}.` }
      values[k] = n
    }
    const points_cents = Math.round(values.points! * 100)
    if (points_cents <= 0) return { problem: `${name} : le nombre de points ne peut pas être à zéro.` }
    if (goals.has(points_cents)) return { problem: `${name} : un autre palier demande déjà ${values.points} points.` }
    goals.add(points_cents)
    if (values.voucher! <= 0) return { problem: `${name} : le bon ne peut pas valoir zéro.` }
    if (values.birthday! > 90) return { problem: `${name} : la remise d’anniversaire ne peut pas dépasser 90 %.` }
    out.push({ id: s.id, name, points_cents, days: values.days!, voucher_cents: Math.round(values.voucher! * 100), birthday: values.birthday!, samples: values.samples!, look: s.look })
  }
  return { patch, steps: out }
}

// « V2.0 » devient « V2.1 » : chaque achat garde la version appliquée le jour du paiement
const nextVersion = (v: unknown) => {
  const text = String(v ?? "V2.0")
  return /\d+$/.test(text) ? text.replace(/\d+$/, (n) => String(Number(n) + 1)) : `${text}.1`
}

function TiersPanel() {
  const [rules, setRules] = useState<Rules | null>(null)
  const [stored, setStored] = useState<Step[]>([])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [steps, setSteps] = useState<StepDraft[]>([])
  const [counts, setCounts] = useState<{ avant: Counts; apres: Counts } | null>(null)
  const [noCount, setNoCount] = useState(false)
  const [shown, setShown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const gifts = useTable<Gift>("cercle_gifts")
  const perks = useTable<CerclePerk>("cercle_perks")
  const fresh = useRef<string | null>(null)

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([db().from("cercle_rules").select("*").eq("id", 1).maybeSingle(), db().from("cercle_steps").select("*").order("points_cents")])
    if (r.error || !r.data) return setErr(r.error ? errorText(r.error) : "Règles introuvables.")
    const list = ((s.data ?? []) as Step[]).sort((a, b) => a.points_cents - b.points_cents)
    setRules(r.data as Rules)
    setDraft(draftOf(r.data as Rules))
    setStored(list)
    setSteps(list.filter((x) => x.active).map(stepDraftOf))
  }, [])
  useEffect(() => {
    load().catch((e) => setErr(errorText(e)))
  }, [load])

  const active = stored.filter((s) => s.active)
  const read = readDraft(draft, steps)
  const valid = "patch" in read ? read : null
  const reset = () => {
    setDraft(draftOf(rules!))
    setSteps(active.map(stepDraftOf))
  }
  const dirty = rules ? JSON.stringify([draft, steps]) !== JSON.stringify([draftOf(rules), active.map(stepDraftOf)]) : false
  // Seuils à l'essai, sous une forme stable : le comptage ne repart que s'ils changent
  const trial = valid
    ? JSON.stringify({ p_silver: valid.patch.silver_cents, p_vip: valid.patch.vip_cents, p_days: valid.patch.vip_days, p_steps: valid.steps.map(({ id, points_cents, days }) => ({ id, points_cents, days })) })
    : ""

  // Clients par palier, aujourd'hui et avec les seuils saisis : calculé par la base, rien n'est enregistré
  useEffect(() => {
    if (!trial) return
    let stale = false
    const timer = window.setTimeout(async () => {
      const { data, error } = await db().rpc("admin_cercle_paliers", JSON.parse(trial))
      if (stale) return
      setNoCount(Boolean(error))
      setCounts(error ? null : (data as { avant: Counts; apres: Counts }))
    }, 350)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [trial, stored])

  if (!rules) return <p className="adm-empty">{err ?? "Chargement…"}</p>

  // Ordre des fiches : celui des seuils enregistrés, un palier tout juste ajouté reste en bas le temps de le remplir
  const cards: { key: string; tier?: Tier; step?: StepDraft; rank: number }[] = [
    ...TIERS.map((t) => ({ key: t as string, tier: t, rank: t === "bronze" ? 0 : Number(rules[`${t}_cents`]) })),
    ...steps.map((s) => ({ key: s.id, step: s, rank: active.find((x) => x.id === s.id)?.points_cents ?? Infinity })),
  ].sort((a, b) => a.rank - b.rank)
  const nameOf = (key: string) => (TIERS.includes(key as Tier) ? tierLabel(key as Tier) : steps.find((s) => s.id === key)?.name.trim() || stored.find((s) => s.id === key)?.name || "Nouveau palier")
  const before = (k: string) => counts?.avant[k] ?? 0
  const after = (k: string) => counts?.apres[k] ?? 0
  const clients = (n: number) => `${n.toLocaleString("fr-FR")} client${n > 1 ? "s" : ""}`

  const addStep = (again?: Step) => {
    setMsg(null)
    if (again) return setSteps([...steps, stepDraftOf(again)])
    const id = crypto.randomUUID()
    const top = Math.max(Number(rules.vip_cents), ...active.map((s) => s.points_cents)) / 100
    fresh.current = id
    setSteps([...steps, {
      id, name: "", points: String(Math.round((top * 1.5) / 50) * 50), days: "0", voucher: draft.voucher_vip_cents, birthday: draft.birthday_vip, samples: draft.samples_vip, look: "vip",
    }])
  }
  const edit = (id: string, patch: Partial<StepDraft>) => {
    setMsg(null)
    setSteps(steps.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }
  const save = async () => {
    if (!valid) return
    const keys = [...new Set([...Object.keys(counts?.avant ?? {}), ...Object.keys(counts?.apres ?? {})])]
    const moved = keys.filter((k) => before(k) !== after(k))
    const effect = !counts ? "Le nombre de clients concernés n’a pas pu être calculé."
      : moved.length ? moved.map((k) => `${nameOf(k)} : ${before(k)} → ${clients(after(k))}`).join("\n") : "Aucun client ne change de palier."
    if (!window.confirm(`Enregistrer ces paliers ? Ils s’appliquent tout de suite.\n\n${effect}`)) return
    setBusy(true)
    setErr(null)
    setMsg(null)
    const version = nextVersion(rules.rules_version)
    const { error } = await db().rpc("admin_cercle_save_paliers", { p_rules: { ...valid.patch, rules_version: version }, p_steps: valid.steps })
    setBusy(false)
    if (error) return setErr(errorText(error))
    setMsg(`Enregistré et journalisé. Version des règles : ${version}.`)
    await load()
  }

  return (
    <>
      <p className="adm-intro">
        Un palier déjà gagné reste garanti jusqu’à sa date de révision. Un nouveau montant de bon ou d’anniversaire vaut pour les suivants, pas
        pour ceux déjà offerts.
      </p>
      {cards.map(({ key, tier, step }) => {
        const points = Number((step?.points ?? "").replace(",", ".")) * 100
        const rights: Tier = tier ?? (points >= Number(rules.vip_cents) ? "vip" : points >= Number(rules.silver_cents) ? "silver" : "bronze")
        const saved = Boolean(tier) || active.some((s) => s.id === key)
        const changed = before(key) !== after(key)
        return (
          <article className={`adm-tier ${tier ? `is-${tier}` : "is-step"}`} key={key}>
            <header>
              <img src={`/vanora/cartes/palier-${step?.look ?? tier}.webp`} alt="" />
              <div>
                <h3>{nameOf(key)}</h3>
                <small>
                  {tier === "bronze" ? "Dès l’inscription" : tier ? "Statut de base" : rights === "vip" ? "Garde tous les droits VIP" : rights === "silver" ? "Garde les droits Silver" : "Avant Silver"}
                </small>
              </div>
              {counts && valid && (
                <p className={changed ? "is-moving" : ""} aria-live="polite">
                  {changed && <s>{before(key).toLocaleString("fr-FR")}</s>}
                  <b>{after(key).toLocaleString("fr-FR")}</b>
                  <small>client{after(key) > 1 ? "s" : ""}</small>
                </p>
              )}
            </header>
            <div className="adm-tier-fields">
              {step && (
                <label className="is-wide">
                  <span>Nom du palier</span>
                  <input maxLength={14} placeholder="Gold" value={step.name} ref={(el) => { if (el && fresh.current === key) { fresh.current = null; el.focus() } }} onChange={(e) => edit(key, { name: e.target.value })} />
                </label>
              )}
              {step && (
                <div className="adm-metal is-wide" role="radiogroup" aria-label="Métal de la plaque">
                  {TIERS.map((t) => (
                    <button type="button" role="radio" aria-checked={step.look === t} key={t} onClick={() => edit(key, { look: t })}>
                      <img src={`/vanora/cartes/palier-${t}.webp`} alt="" />
                      {t === "vip" ? "Or" : t === "silver" ? "Argent" : "Bronze"}
                    </button>
                  ))}
                </div>
              )}
              {tier && tierFields(tier).map(([k, label, hint]) => (
                <label key={k} className={valid && valid.patch[k] !== Number(rules[k]) ? "is-changed" : ""}>
                  <span>{label}</span>
                  <input inputMode="decimal" value={draft[k] ?? ""} onChange={(e) => { setMsg(null); setDraft({ ...draft, [k]: e.target.value }) }} />
                  <small>{hint}</small>
                </label>
              ))}
              {step && STEP_FIELDS.map(([k, label, hint]) => {
                const was = active.find((s) => s.id === key)
                return (
                  <label key={k} className={!was || stepDraftOf(was)[k] !== step[k] ? "is-changed" : ""}>
                    <span>{label}</span>
                    <input inputMode="decimal" value={step[k]} onChange={(e) => edit(key, { [k]: e.target.value })} />
                    <small>{k === "days" && rights === "vip" ? `au moins ${draft.vip_days}, comme VIP` : hint}</small>
                  </label>
                )
              })}
            </div>
            {saved ? (
              <TierExtras
                tier={key}
                name={nameOf(key)}
                gifts={gifts.rows.filter((g) => g.tier === key)}
                perks={perks.rows.filter((p) => p.tier === key).reverse()}
                error={gifts.error ?? perks.error}
                refresh={async () => { await Promise.all([gifts.refresh(), perks.refresh()]) }}
              />
            ) : (
              <p className="adm-intro">Enregistrez ce palier pour lui ajouter des cadeaux et des avantages.</p>
            )}
            <div className="adm-tier-foot">
              {valid && (
                <button type="button" className="adm-tier-see" aria-expanded={shown === key} onClick={() => setShown(shown === key ? null : key)}>
                  {shown === key ? "Masquer l’aperçu" : "Voir comme un client"}
                </button>
              )}
              {step && (
                <button type="button" className="adm-tier-see is-off" onClick={() => setSteps(steps.filter((s) => s.id !== key))}>
                  Retirer ce palier
                </button>
              )}
            </div>
            {shown === key && valid && (
              <div className="adm-tier-preview">
                <CercleTiers
                  key={trial}
                  c={sampleCercle(key, { ...rules, ...valid.patch }, valid.steps, perks.rows, gifts.rows.filter((g) => g.active && g.stock_boutique + g.stock_colis > 0).map((g) => g.tier))}
                />
              </div>
            )}
          </article>
        )
      })}
      {steps.length < MAX_STEPS ? (
        <div className="adm-tier-new">
          <button type="button" className="adm-plus" onClick={() => addStep()}>
            <i aria-hidden="true">+</i>
            <span>
              Ajouter un palier
              <small>Entre deux statuts ou au-dessus du VIP, selon ses points</small>
            </span>
          </button>
          {stored.filter((s) => !steps.some((x) => x.id === s.id)).map((s) => (
            <button type="button" className="adm-secondary" key={s.id} onClick={() => addStep(s)}>
              Remettre « {s.name} »
            </button>
          ))}
        </div>
      ) : (
        <p className="adm-intro">Trois paliers ajoutés au maximum, pour que la jauge reste lisible sur un téléphone.</p>
      )}
      {noCount && <p className="adm-intro">Le nombre de clients par palier n’est pas disponible pour le moment.</p>}
      {err && <p className="adm-error" role="alert">{err}</p>}
      {msg && <p className="adm-ok" role="status">{msg}</p>}
      {dirty && (
        <div className="adm-tier-save">
          {"problem" in read && <p className="adm-error" role="alert">{read.problem}</p>}
          <div className="adm-actions">
            <button type="button" className="adm-primary" disabled={busy || !valid} onClick={() => void save()}>
              {busy ? "Enregistrement…" : "Enregistrer les paliers"}
            </button>
            <button type="button" className="adm-secondary" onClick={reset}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </>
  )
}

// Ce que le palier offre en plus : un cadeau (le client le choisit, le stock est suivi) ou un avantage (une ligne sur son palier)
type Extra = { kind: "cadeau"; row: Gift | null } | { kind: "avantage"; row: CerclePerk | null }
function TierExtras({ tier, name, gifts, perks, error, refresh }: { tier: string; name: string; gifts: Gift[]; perks: CerclePerk[]; error: string | null; refresh: () => Promise<void> }) {
  const [open, setOpen] = useState<Extra | "choix" | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (action: PromiseLike<{ error: unknown }>, close = true) => {
    setErr(null)
    setBusy(true)
    const { error } = await action
    setBusy(false)
    if (error) return setErr(errorText(error))
    if (close) setOpen(null)
    await refresh()
  }
  const submit = (e: FormEvent<HTMLFormElement>, extra: Extra) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const text = (k: string) => String(f.get(k) ?? "").trim()
    if (!text("title")) return setErr("Donnez-lui un nom.")
    if (extra.kind === "cadeau") {
      const values = {
        title: text("title"), description: text("description") || null, image: text("image") || null,
        stock_boutique: Math.max(0, Math.round(Number(text("stock_boutique")) || 0)), stock_colis: Math.max(0, Math.round(Number(text("stock_colis")) || 0)),
      }
      const t = db().from("cercle_gifts")
      return void run(extra.row ? t.update(values).eq("id", extra.row.id) : t.insert({ ...values, tier }))
    }
    const values = { title: text("title"), detail: text("detail") || null, above: f.get("above") === "on" }
    const t = db().from("cercle_perks")
    void run(extra.row ? t.update(values).eq("id", extra.row.id) : t.insert({ ...values, tier }))
  }
  const form = (extra: Extra) => (
    <form className="adm-tier-edit" key={extra.row?.id ?? extra.kind} onSubmit={(e) => submit(e, extra)}>
      <label className="adm-field">
        <span>{extra.kind === "cadeau" ? "Cadeau" : "Avantage"}</span>
        <input name="title" required maxLength={60} autoFocus={!extra.row} defaultValue={extra.row?.title ?? ""} placeholder={extra.kind === "cadeau" ? "Parfum offert 10 ml" : "Gravure du flacon"} />
      </label>
      {extra.kind === "cadeau" ? (
        <>
          <div className="adm-tier-fields">
            <label>
              <span>Stock en boutique</span>
              <input name="stock_boutique" type="number" min={0} defaultValue={extra.row?.stock_boutique ?? 0} />
            </label>
            <label>
              <span>Stock pour colis</span>
              <input name="stock_colis" type="number" min={0} defaultValue={extra.row?.stock_colis ?? 0} />
            </label>
          </div>
          <label className="adm-field">
            <span>Description <i>(facultatif)</i></span>
            <input name="description" defaultValue={extra.row?.description ?? ""} />
          </label>
          <label className="adm-field">
            <span>Adresse de l’image <i>(facultatif)</i></span>
            <input name="image" inputMode="url" autoCapitalize="none" defaultValue={extra.row?.image ?? ""} />
          </label>
        </>
      ) : (
        <>
          <label className="adm-field">
            <span>Affiché à droite <i>(facultatif)</i></span>
            <input name="detail" maxLength={24} defaultValue={extra.row?.detail ?? ""} placeholder="Offert" />
          </label>
          <label className="adm-check">
            <input name="above" type="checkbox" defaultChecked={extra.row?.above ?? true} />
            Aussi pour les paliers au-dessus
          </label>
        </>
      )}
      {err && <p className="adm-error" role="alert">{err}</p>}
      <div className="adm-actions">
        <button className="adm-primary" disabled={busy}>{extra.row ? "Enregistrer" : "Ajouter"}</button>
        <button type="button" className="adm-secondary" onClick={() => { setErr(null); setOpen(null) }}>Annuler</button>
        {extra.row && extra.kind === "cadeau" && (
          <button type="button" className="adm-secondary" disabled={busy} onClick={() => void run(db().from("cercle_gifts").update({ active: !extra.row!.active }).eq("id", extra.row!.id))}>
            {extra.row.active ? "Ne plus proposer" : "Proposer de nouveau"}
          </button>
        )}
        {extra.row && extra.kind === "avantage" && (
          <button
            type="button"
            className="adm-danger"
            disabled={busy}
            onClick={() => window.confirm(`Supprimer l’avantage « ${extra.row!.title} » ? Il disparaîtra de la carte des clients.`) && void run(db().from("cercle_perks").delete().eq("id", extra.row!.id))}
          >
            Supprimer
          </button>
        )}
      </div>
    </form>
  )
  const editing = open && open !== "choix" ? open : null
  const line = (extra: Extra & { row: Gift | CerclePerk }, state: string, off = false) => (
    <div className={`adm-extra${off ? " is-off" : ""}`} key={extra.row.id}>
      {editing?.row?.id === extra.row.id ? form(extra) : (
        <button type="button" onClick={() => { setErr(null); setOpen(extra) }}>
          <span>
            <b>{extra.row.title}</b>
            <small>{state}</small>
          </span>
          <em>Modifier</em>
        </button>
      )}
    </div>
  )
  return (
    <div className="adm-tier-extras">
      <h4>Cadeaux et avantages {name}</h4>
      {error && <p className="adm-error" role="alert">{error}</p>}
      {gifts.map((g) => {
        const stock = g.stock_boutique + g.stock_colis
        return line({ kind: "cadeau", row: g }, !g.active ? "Cadeau · retiré" : stock ? `Cadeau · ${g.stock_boutique} en boutique, ${g.stock_colis} pour colis` : "Cadeau · sans stock, pas proposé", !g.active || !stock)
      })}
      {perks.map((p) => line({ kind: "avantage", row: p }, `Avantage · ${p.detail || "Oui"}${p.above ? "" : " · ce palier seulement"}`))}
      {open === "choix" ? (
        <div className="adm-tier-choice">
          <button type="button" onClick={() => setOpen({ kind: "cadeau", row: null })}>
            <b>Un cadeau</b>
            <small>{tier === "bronze" ? "À choisir après le premier achat. Vous suivez le stock." : "À choisir en arrivant à ce palier. Vous suivez le stock."}</small>
          </button>
          <button type="button" onClick={() => setOpen({ kind: "avantage", row: null })}>
            <b>Un avantage</b>
            <small>Une ligne affichée au client, comme « Gravure offerte ».</small>
          </button>
        </div>
      ) : editing && !editing.row ? (
        form(editing)
      ) : (
        <button type="button" className="adm-plus" onClick={() => { setErr(null); setOpen("choix") }}>
          <i aria-hidden="true">+</i>
          <span>Ajouter un cadeau ou un avantage</span>
        </button>
      )}
    </div>
  )
}

// --- Échantillons
function SamplesPanel() {
  const { rows, error, refresh } = useTable<Sample>("cercle_samples")
  const [title, setTitle] = useState("")
  const [stock, setStock] = useState("0")
  const [err, setErr] = useState<string | null>(null)
  const update = async (id: string, patch: Partial<Sample>) => {
    const { error } = await db().from("cercle_samples").update(patch).eq("id", id)
    if (error) setErr(errorText(error))
    await refresh()
  }
  return (
    <>
      <p className="adm-intro">Le membre choisit au panier selon son statut ; le choix arrive dans la commande Shopify (« _cercle_echantillons »).</p>
      {(error || err) && <p className="adm-error">{error ?? err}</p>}
      {rows.map((s) => (
        <div className="adm-cc-row" key={s.id}>
          <div>
            <b>{s.title}</b>
            <small>{s.active ? "Proposé" : "Retiré"}</small>
          </div>
          <label>
            Stock
            <input type="number" min={0} defaultValue={s.stock} onBlur={(e) => update(s.id, { stock: Number(e.target.value) })} />
          </label>
          <button className="adm-secondary" onClick={() => update(s.id, { active: !s.active })}>
            {s.active ? "Retirer" : "Proposer"}
          </button>
        </div>
      ))}
      <form
        className="adm-form"
        onSubmit={async (e) => {
          e.preventDefault()
          const { error } = await db().from("cercle_samples").insert({ title, stock: Number(stock) })
          if (error) return setErr(errorText(error))
          setTitle("")
          await refresh()
        }}
      >
        <label className="adm-field">
          <span>Échantillon</span>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="adm-field">
          <span>Stock</span>
          <input type="number" min={0} value={stock} onChange={(e) => setStock(e.target.value)} />
        </label>
        <div className="adm-actions">
          <button className="adm-primary">Ajouter</button>
        </div>
      </form>
    </>
  )
}

// --- Sélection privée VIP : brouillon → validée → active → suspendue → terminée
type Offer = {
  id: string
  title: string
  kind: string
  rate: number
  house: string | null
  variants: string[]
  channels: string[]
  starts_at: string | null
  ends_at: string | null
  quota_per_account: number | null
  stock: number | null
  state: string
  justification: string | null
}
const NEXT: Record<string, [string, string][]> = {
  brouillon: [["validee", "Valider"]],
  validee: [["active", "Activer"], ["brouillon", "Repasser en brouillon"]],
  active: [["suspendue", "Suspendre"], ["terminee", "Terminer"]],
  suspendue: [["active", "Réactiver"], ["terminee", "Terminer"]],
  terminee: [],
}
const RATE_HINT: Record<string, string> = { permanente: "10 %", mois: "15 à 20 %", ponctuelle: "25 à 30 %" }

function VipOffersPanel() {
  const { rows, error, refresh } = useTable<Offer>("cercle_vip_offers")
  const [ok, setOk] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const blank = { title: "", kind: "permanente", rate: "10", house: "", variants: [] as string[], starts_at: "", ends_at: "", quota: "", stock: "", justification: "" }
  const [f, setF] = useState(blank)
  const move = async (o: Offer, state: string) => {
    setErr(null)
    setOk(null)
    if (state === "active" && !window.confirm(`Activer « ${o.title} » ? Les codes VIP seront créés à la demande des membres.`)) return
    const { error } = await db().from("cercle_vip_offers").update({ state, updated_at: new Date().toISOString() }).eq("id", o.id)
    if (error) setErr(errorText(error))
    else if (o.state === "active") await cut(o)
    await refresh()
  }
  // Les codes déjà distribués sont coupés dans Shopify : plus aucun passage sur le site ni en caisse
  const cut = async (o: Offer) => {
    try {
      const { coupes } = await invokeFunction<{ coupes: number }>("cercle", { action: "couper", offer: o.id })
      setOk(`« ${o.title} » est arrêtée. ${coupes} code${coupes > 1 ? "s" : ""} coupé${coupes > 1 ? "s" : ""} dans Shopify.`)
    } catch (e) {
      setErr(`« ${o.title} » est arrêtée dans l’app, mais des codes restent actifs dans Shopify : ${errorText(e)} Touchez « Couper les codes » pour réessayer.`)
    }
  }
  return (
    <>
      {ok && <p className="adm-ok">{ok}</p>}
      <p className="adm-intro">
        Repères : permanente {RATE_HINT.permanente}, du mois {RATE_HINT.mois}, ponctuelle {RATE_HINT.ponctuelle}. Une offre active ne
        se modifie pas ; deux offres actives ne peuvent pas couvrir la même référence.
      </p>
      {(error || err) && <p className="adm-error">{error ?? err}</p>}
      {rows.map((o) => (
        <div className="adm-cc-row" key={o.id}>
          <div>
            <b>
              {o.title} · −{o.rate} % · {o.kind}
            </b>
            <small>
              {o.state} · {o.variants.length} référence{o.variants.length > 1 ? "s" : ""}
              {o.starts_at ? ` · du ${day(o.starts_at)} au ${day(o.ends_at)}` : ""}
              {o.stock != null ? ` · stock ${o.stock}` : ""}
              {o.quota_per_account ? ` · ${o.quota_per_account}/compte` : ""}
            </small>
          </div>
          {(o.state === "suspendue" || o.state === "terminee") && (
            <button className="adm-secondary" onClick={() => { setErr(null); void cut(o) }}>
              Couper les codes
            </button>
          )}
          {NEXT[o.state]?.map(([s, label]) => (
            <button key={s} className="adm-secondary" onClick={() => move(o, s)}>
              {label}
            </button>
          ))}
        </div>
      ))}
      <form
        className="adm-form"
        onSubmit={async (e) => {
          e.preventDefault()
          setErr(null)
          if (f.variants.length === 0) return setErr("Choisissez au moins un article.")
          const { error } = await db()
            .from("cercle_vip_offers")
            .insert({
              title: f.title,
              kind: f.kind,
              rate: Number(f.rate),
              house: f.house || null,
              variants: f.variants,
              starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : null,
              ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null,
              quota_per_account: f.quota ? Number(f.quota) : null,
              stock: f.stock ? Number(f.stock) : null,
              justification: f.justification || null,
            })
          if (error) return setErr(errorText(error))
          setF(blank)
          await refresh()
        }}
      >
        <h3>Nouvelle offre (brouillon)</h3>
        <label className="adm-field">
          <span>Titre</span>
          <input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </label>
        <label className="adm-field">
          <span>Type</span>
          <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            <option value="permanente">Sélection permanente</option>
            <option value="mois">Sélection du mois</option>
            <option value="ponctuelle">Édition ponctuelle</option>
          </select>
        </label>
        <label className="adm-field">
          <span>Remise (%)</span>
          <input inputMode="numeric" required value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} />
          <small>Repère : {RATE_HINT[f.kind]}. Hors repère, indiquez une justification.</small>
        </label>
        <label className="adm-field">
          <span>Maison</span>
          <input value={f.house} onChange={(e) => setF({ ...f, house: e.target.value })} />
        </label>
        <References value={f.variants} onChange={(variants) => setF({ ...f, variants })} />
        <label className="adm-field">
          <span>Début</span>
          <input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />
        </label>
        <label className="adm-field">
          <span>Fin</span>
          <input type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} />
        </label>
        <label className="adm-field">
          <span>Quantité par compte</span>
          <input inputMode="numeric" value={f.quota} onChange={(e) => setF({ ...f, quota: e.target.value })} />
        </label>
        <label className="adm-field">
          <span>Stock alloué</span>
          <input inputMode="numeric" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} />
        </label>
        <label className="adm-field">
          <span>Justification</span>
          <input value={f.justification} onChange={(e) => setF({ ...f, justification: e.target.value })} />
        </label>
        <div className="adm-actions">
          <button className="adm-primary">Créer le brouillon</button>
        </div>
      </form>
    </>
  )
}

// Articles choisis par leur nom : l'équipe n'a jamais à recopier un identifiant Shopify
type Reference = { id: string; name: string; label: string; crossed: boolean }
export function References({ value, onChange, crossedPrices = false, maisons = false }: { value: string[]; onChange: (ids: string[]) => void; crossedPrices?: boolean; maisons?: boolean }) {
  useCatalogueVersion()
  const [query, setQuery] = useState("")
  const [showAll, setShowAll] = useState(false)
  const clean = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  const products = [...productByHandle.values()].filter((p) => !(maisons && (p as unknown as { isGiftCard?: boolean }).isGiftCard)).map((p) => ({
    brand: p.brand,
    name: `${p.name} · ${p.brand}`,
    variants: (p.variants as { id?: string; label: string; price: number; compareAt?: number | null }[])
      .filter((v) => v.id)
      .map((v): Reference => ({ id: v.id!, name: `${p.name} · ${p.brand}`, label: v.label, crossed: Number(v.compareAt ?? 0) > v.price })),
  }))
  const all = products.flatMap((p) => p.variants)
  const known = new Map(all.map((r) => [r.id, r]))
  const words = clean(query.trim()).split(/\s+/).filter(Boolean)
  const found = words.length ? products.filter((p) => p.variants.length && words.every((w) => clean(p.name).includes(w))).slice(0, 12) : []
  // Une maison entière d'un toucher
  const brands = maisons && words.length
    ? [...new Set(products.map((p) => p.brand).filter((b) => b && words.every((w) => clean(b).includes(w))))].slice(0, 4).map((b) => ({
        name: b,
        ids: products.filter((p) => p.brand === b).flatMap((p) => p.variants.map((v) => v.id)),
      })).filter((b) => b.ids.length)
    : []
  const crossed = all.filter((r) => r.crossed && !value.includes(r.id))
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  return (
    <div className="adm-refs">
      <label className="adm-field">
        <span>Articles concernés</span>
        <input
          type="search"
          value={query}
          placeholder="Rechercher un parfum ou une maison"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        />
      </label>
      {words.length > 0 && found.length === 0 && <p className="adm-empty">Aucun article trouvé.</p>}
      {brands.map((b) => {
        const on = b.ids.every((id) => value.includes(id))
        return (
          <div className="adm-ref" key={`maison-${b.name}`}>
            <span>Toute la maison {b.name}</span>
            <div>
              <button type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((id) => !b.ids.includes(id)) : [...new Set([...value, ...b.ids])])}>
                {b.ids.length} formats
              </button>
            </div>
          </div>
        )
      })}
      {found.map((p) => (
        <div className="adm-ref" key={p.name}>
          <span>{p.name}</span>
          <div>
            {p.variants.map((v) => (
              <button type="button" key={v.id} aria-pressed={value.includes(v.id)} onClick={() => toggle(v.id)}>
                {v.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      {crossedPrices && crossed.length > 0 && (
        <button type="button" className="adm-secondary" onClick={() => onChange([...value, ...crossed.map((r) => r.id)])}>
          Ajouter les {crossed.length} formats en prix barré
        </button>
      )}
      <p className="adm-intro">
        {value.length === 0 ? "Aucun article choisi." : `${value.length} format${value.length > 1 ? "s" : ""} choisi${value.length > 1 ? "s" : ""} :`}
      </p>
      {(showAll ? value : value.slice(0, 8)).map((id) => (
        <div className="adm-ref" key={id}>
          <span>{known.has(id) ? `${known.get(id)!.name} · ${known.get(id)!.label}` : "Article retiré du catalogue"}</span>
          <div>
            <button type="button" onClick={() => toggle(id)}>
              Retirer
            </button>
          </div>
        </div>
      ))}
      {value.length > 8 && (
        <div className="adm-actions">
          <button type="button" className="adm-secondary" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Réduire la liste" : `Voir les ${value.length - 8} autres`}
          </button>
          <button type="button" className="adm-secondary" onClick={() => onChange([])}>
            Tout retirer
          </button>
        </div>
      )}
    </div>
  )
}

// --- Campagnes publiques : 0 point et aucun autre avantage sur les références concernées
type Campaign = { id: string; title: string; starts_at: string; ends_at: string; variants: string[]; active: boolean }

function CampaignsPanel() {
  const { rows, error, refresh } = useTable<Campaign>("cercle_public_campaigns")
  const [f, setF] = useState({ title: "", starts_at: "", ends_at: "", variants: [] as string[] })
  const [err, setErr] = useState<string | null>(null)
  return (
    <>
      <p className="adm-intro">
        Promotions ouvertes à tous (Noël, soldes…). Déclarez ici une opération avec ses dates : ses articles ne se cumulent
        pas avec un bon. Les prix barrés bloquent déjà les bons dans l’app, sans rien déclarer. Leurs points suivent le réglage « Les articles en promotion rapportent aussi des points ». Les codes et remises automatiques Shopify sont déjà reconnus.
      </p>
      {(error || err) && <p className="adm-error">{error ?? err}</p>}
      {rows.map((c) => (
        <div className="adm-cc-row" key={c.id}>
          <div>
            <b>{c.title}</b>
            <small>
              {day(c.starts_at)} → {day(c.ends_at)} · {c.variants.length} références · {c.active ? "active" : "arrêtée"}
            </small>
          </div>
          <button
            className="adm-secondary"
            onClick={async () => {
              const { error } = await db().from("cercle_public_campaigns").update({ active: !c.active }).eq("id", c.id)
              if (error) setErr(errorText(error))
              await refresh()
            }}
          >
            {c.active ? "Arrêter" : "Réactiver"}
          </button>
        </div>
      ))}
      <form
        className="adm-form"
        onSubmit={async (e) => {
          e.preventDefault()
          setErr(null)
          if (f.variants.length === 0) return setErr("Choisissez au moins un article.")
          if (f.ends_at <= f.starts_at) return setErr("La fin doit être après le début.")
          const { error } = await db()
            .from("cercle_public_campaigns")
            .insert({
              title: f.title,
              starts_at: new Date(f.starts_at).toISOString(),
              ends_at: new Date(f.ends_at).toISOString(),
              variants: f.variants,
            })
          if (error) return setErr(errorText(error))
          setF({ title: "", starts_at: "", ends_at: "", variants: [] })
          await refresh()
        }}
      >
        <label className="adm-field">
          <span>Nom</span>
          <input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </label>
        <label className="adm-field">
          <span>Début</span>
          <input type="datetime-local" required value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />
        </label>
        <label className="adm-field">
          <span>Fin</span>
          <input type="datetime-local" required value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} />
        </label>
        <References value={f.variants} onChange={(variants) => setF({ ...f, variants })} crossedPrices />
        <div className="adm-actions">
          <button className="adm-primary">Ajouter</button>
        </div>
      </form>
    </>
  )
}

// --- Membre : compteurs, lignes, bons, cadeaux, alertes
type MemberView = {
  tier: string
  // Nom du palier affiché au client, renvoyé depuis 039
  level?: string
  status_cents: number
  days: number
  voucher_cents: number
  review_at: string | null
  vouchers: { id: string; code: string; value_cents: number; status: string; expires_at: string }[]
  gifts: { id: string; tier: string; tier_name?: string; status: string; gift_title: string | null; delivery: string | null }[]
  birthday: { day: number | null; month: number | null } | null
  lines: { id: string; order_ref: string; title: string; reason: string; state: string; channel: string; net_cents: number; status_cents: number; voucher_cents: number; quantity: number; returned_quantity: number; suspended_quantity?: number; paid_at: string; validate_after: string | null }[]
  alerts: { id: string; message: string; created_at: string }[]
  adjustments?: { id: string; note: string; voucher_cents: number; status_cents: number; created_at: string }[]
}
const REASONS = ["HORS_REMISE", "PUBLIC", "TARIF_VIP", "BON", "ANNIVERSAIRE", "CADEAU", "CARTE_CADEAU", "ECHANTILLON"]

// Ajouter ou retirer des points : les bons gagnés ou devenus indus suivent aussitôt
function AdjustPoints({ userId, onDone }: { userId: string; onDone: () => Promise<void> }) {
  const [points, setPoints] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const n = Math.trunc(Number(points))
  const apply = async (sign: 1 | -1) => {
    if (!(n > 0) || !note.trim()) return setResult("Indiquez un nombre de points et un motif.")
    if (!window.confirm(sign > 0 ? `Ajouter ${n} points à ce client ?` : `Retirer ${n} points à ce client ? Un bon gagné avec ces points sera annulé s’il n’a pas servi.`)) return
    setBusy(true)
    const { data, error } = await db().rpc("admin_cercle_adjust", { p_user: userId, p_points: sign * n, p_note: note })
    setBusy(false)
    if (error) return setResult(errorText(error))
    const r = data as { bons_annules: number; deja_utilises: number }
    if (r.deja_utilises > 0) window.alert(`${r.deja_utilises} points avaient déjà servi à un bon utilisé : le compteur est à zéro, sans dette.`)
    // Un bon annulé ne doit plus passer sur le site : Shopify est mis à jour tout de suite
    if (r.bons_annules > 0) {
      await invokeFunction("cercle", { action: "membre", user: userId }).catch(() => window.alert("Points retirés. Le bon annulé n’a pas encore été coupé dans Shopify : il le sera à la prochaine ouverture de l’app par le client."))
    }
    await onDone()
  }
  return (
    <form className="adm-form" onSubmit={(e) => e.preventDefault()}>
      <h4>Ajouter ou retirer des points</h4>
      <label className="adm-field">
        <span>Nombre de points</span>
        <input inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value.replace(/\D/g, "").slice(0, 5))} />
      </label>
      <label className="adm-field">
        <span>Motif, visible par le client</span>
        <input maxLength={200} placeholder="Par exemple : retour de la commande 1234" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {result && <p className="adm-error" role="alert">{result}</p>}
      <div className="adm-actions">
        <button type="button" className="adm-primary" disabled={busy} onClick={() => void apply(1)}>Ajouter</button>
        <button type="button" className="adm-danger" disabled={busy} onClick={() => void apply(-1)}>Retirer</button>
      </div>
    </form>
  )
}

function MemberPanel() {
  const [query, setQuery] = useState("")
  const [who, setWho] = useState<{ user_id: string; email: string } | null>(null)
  const [m, setM] = useState<MemberView | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = async (userId: string) => {
    const { data, error } = await db().rpc("admin_cercle_member", { p_user: userId })
    if (error) throw error
    setM(data as MemberView)
  }
  const find = async () => {
    setErr(null)
    try {
      let q = query.trim()
      if (/^VC-/i.test(q)) {
        const { data, error } = await db().rpc("admin_cercle_pass", { p_token: q })
        if (error) throw new Error(error.message.includes("QR_EXPIRE") ? "QR code expiré : demandez au client de rouvrir sa carte." : error.message)
        q = data as string
      }
      const found = await adminFindMember(q)
      if (!found) {
        setWho(null)
        setM(null)
        return setErr("Aucun membre trouvé.")
      }
      setWho({ user_id: found.user_id, email: found.email })
      await load(found.user_id)
    } catch (e) {
      setErr(errorText(e))
    }
  }
  const act = async (fn: () => PromiseLike<{ error: unknown }>) => {
    setErr(null)
    const { error } = await fn()
    if (error) setErr(errorText(error))
    if (who) await load(who.user_id)
  }
  return (
    <>
      <form
        className="adm-form"
        onSubmit={(e) => {
          e.preventDefault()
          void find()
        }}
      >
        <label className="adm-field">
          <span>E-mail, numéro de carte ou code du QR</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="adm-actions">
          <button className="adm-primary">Rechercher</button>
        </div>
      </form>
      {err && <p className="adm-error">{err}</p>}
      {who && m && (
        <div className="adm-cc-member">
          <h3>{who.email}</h3>
          <p>
            <b>{m.level ?? tierLabel(m.tier as Tier)}</b> · statut {Math.floor(m.status_cents / 100)} pts sur 12 mois · {m.days} jour(s) d’achat · vers le
            bon {Math.floor(m.voucher_cents / 100)} pts · révision {day(m.review_at)}
          </p>
          {m.birthday?.day && (
            <p>
              Anniversaire : {m.birthday.day}/{m.birthday.month}
            </p>
          )}
          {m.alerts.map((a) => (
            <div className="adm-cc-row is-alert" key={a.id}>
              <div>
                <b>{a.message}</b>
                <small>{day(a.created_at)}</small>
              </div>
              <button className="adm-secondary" onClick={() => act(() => db().rpc("admin_cercle_resolve_alert", { p_alert: a.id }))}>
                Traitée
              </button>
            </div>
          ))}
          <AdjustPoints key={`${who.user_id}/${m.adjustments?.length ?? 0}`} userId={who.user_id} onDone={() => load(who.user_id)} />
          <h4>Bons</h4>
          {m.vouchers.length === 0 && <p className="adm-empty">Aucun bon.</p>}
          {m.vouchers.map((v) => (
            <p key={v.id}>
              {v.code} · {eur(v.value_cents)} · {v.status} · jusqu’au {day(v.expires_at)}
            </p>
          ))}
          <h4>Cadeaux de passage</h4>
          {m.gifts.length === 0 && <p className="adm-empty">Aucun.</p>}
          {m.gifts.map((g) => (
            <div className="adm-cc-row" key={g.id}>
              <div>
                <b>
                  {(g.tier_name ?? g.tier).toUpperCase()} · {g.gift_title ?? "à choisir"}
                </b>
                <small>
                  {g.status}
                  {g.delivery ? ` · ${g.delivery}` : ""}
                </small>
              </div>
              {g.status === "choisi" && (
                <>
                  <button className="adm-secondary" onClick={() => act(() => db().rpc("admin_cercle_gift", { p_right: g.id, p_action: "remis" }))}>
                    Remis
                  </button>
                  <button className="adm-secondary" onClick={() => act(() => db().rpc("admin_cercle_gift", { p_right: g.id, p_action: "liberer" }))}>
                    Libérer
                  </button>
                </>
              )}
            </div>
          ))}
          {(m.adjustments?.length ?? 0) > 0 && <h4>Points ajoutés ou retirés</h4>}
          {m.adjustments?.map((a) => (
            <p key={a.id}>
              {a.voucher_cents > 0 ? "+" : ""}
              {a.voucher_cents / 100} points · {a.note} · {day(a.created_at)}
            </p>
          ))}
          <h4>Lignes d’achat</h4>
          {m.lines.length === 0 && <p className="adm-empty">Aucun achat depuis la mise en service.</p>}
          {m.lines.map((l) => (
            <div className={`adm-cc-row${l.reason === "A_VERIFIER" ? " is-alert" : ""}`} key={l.id}>
              <div>
                <b>
                  {l.order_ref} · {l.title}
                </b>
                <small>
                  {l.channel} · payé {eur(l.net_cents)} · {l.reason} · statut +{Math.floor(l.status_cents / 100)} / bon +
                  {Math.floor(l.voucher_cents / 100)} · {l.state === "valide" ? "validé" : `en attente${l.validate_after ? ` (${day(l.validate_after)})` : ""}`}
                  {l.returned_quantity > 0 ? ` · ${l.returned_quantity}/${l.quantity} retourné` : ""}
                  {(l.suspended_quantity ?? 0) > 0 ? ` · retour en cours : points de ${l.suspended_quantity}/${l.quantity} en pause` : ""}
                </small>
              </div>
              {l.order_ref.startsWith("BOUTIQUE-") && l.returned_quantity < l.quantity && (
                <button
                  className="adm-secondary"
                  onClick={() =>
                    window.confirm(
                      `Annuler cet achat de ${eur(l.net_cents)} ? Ses points seront repris. Pour un retour partiel, scannez ensuite la carte avec le montant conservé.`,
                    ) && void act(() => db().rpc("admin_cercle_cancel_store", { p_order: l.order_ref }))
                  }
                >
                  Annuler l’achat
                </button>
              )}
              {l.reason === "A_VERIFIER" && (
                <select
                  defaultValue=""
                  onChange={(e) =>
                    e.target.value &&
                    act(() => db().rpc("admin_cercle_verify_line", { p_line: l.id, p_reason: e.target.value, p_validate_after: l.validate_after }))
                  }
                >
                  <option value="">Classer…</option>
                  {REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

// --- Alertes et journal
type Alert = { id: string; order_ref: string | null; kind: string; message: string; created_at: string; resolved_at: string | null }
type Audit = { id: string; at: string; author_email: string | null; entity: string; entity_id: string | null; action: string }

function AlertsPanel() {
  const { rows, refresh } = useTable<Alert>("cercle_alerts")
  const open = rows.filter((a) => !a.resolved_at)
  return (
    <>
      {open.length === 0 && <p className="adm-empty">Aucune alerte ouverte.</p>}
      {open.map((a) => (
        <div className="adm-cc-row is-alert" key={a.id}>
          <div>
            <b>{a.message}</b>
            <small>
              {a.kind}
              {a.order_ref ? ` · ${a.order_ref}` : ""} · {day(a.created_at)}
            </small>
          </div>
          <button
            className="adm-secondary"
            onClick={async () => {
              await db().rpc("admin_cercle_resolve_alert", { p_alert: a.id })
              await refresh()
            }}
          >
            Traitée
          </button>
        </div>
      ))}
    </>
  )
}

function AuditPanel() {
  const { rows } = useTable<Audit>("cercle_audit", "at")
  return (
    <>
      {rows.length === 0 && <p className="adm-empty">Aucune modification enregistrée.</p>}
      {rows.slice(0, 100).map((a) => (
        <p className="adm-cc-audit" key={a.id}>
          {new Date(a.at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} · {a.author_email ?? "système"} · {a.action} {a.entity}
          {a.entity_id ? ` ${a.entity_id.slice(0, 8)}` : ""}
        </p>
      ))}
    </>
  )
}

// --- Avant-premières : sorties non publiées, montrées plus tôt aux membres Silver et VIP
function PreviewsPanel() {
  const launches = useTable<{ id: string; title: string; brand: string | null; published: boolean }>("launches", "position")
  const previews = useTable<{ launch_id: string; starts_at: string }>("cercle_previews", "starts_at")
  const [err, setErr] = useState<string | null>(null)
  const hidden = launches.rows.filter((l) => !l.published)
  const local = (iso: string) => {
    const d = new Date(iso)
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  }
  const save = async (id: string, value: string) => {
    setErr(null)
    const { error } = value
      ? await db().from("cercle_previews").upsert({ launch_id: id, starts_at: new Date(value).toISOString() })
      : await db().from("cercle_previews").delete().eq("launch_id", id)
    if (error) setErr(errorText(error))
    await previews.refresh()
  }
  return (
    <>
      <p className="adm-intro">
        Créez la sortie dans « Sorties » sans la publier, puis indiquez ici à partir de quand les membres Silver et VIP la découvrent (repère : 7 jours avant). Publiez-la ensuite pour tous.
      </p>
      {(err || previews.error) && <p className="adm-error">{err ?? previews.error}</p>}
      {hidden.length === 0 && <p className="adm-empty">Aucune sortie en attente de publication.</p>}
      {hidden.map((l) => {
        const at = previews.rows.find((p) => p.launch_id === l.id)?.starts_at
        return (
          <label className="adm-field" key={`${l.id}-${at ?? ""}`}>
            <span>{[l.brand, l.title].filter(Boolean).join(" · ")}</span>
            <input type="datetime-local" defaultValue={at ? local(at) : ""} onBlur={(e) => void save(l.id, e.target.value)} />
          </label>
        )
      })}
    </>
  )
}

// --- Aperçu : la carte telle que la voit chaque rang, avec un compte fictif jamais enregistré
export function sampleCercle(key: string, rules: Rules = {}, steps: CercleStep[] = [], perks: CerclePerk[] = [], giftTiers: string[] = []): Cercle {
  const now = Date.now()
  const at = (days: number) => new Date(now + days * 86_400_000).toISOString()
  const n = (name: string, standard: number) => Number(rules[name] ?? standard)
  const tranche = n("tranche_cents", 20000)
  const perTier = (name: string, standard: [number, number, number]) => ({ bronze: n(`${name}_bronze`, standard[0]), silver: n(`${name}_silver`, standard[1]), vip: n(`${name}_vip`, standard[2]) })
  const all: Cercle["rules"] = {
    silver_cents: n("silver_cents", 50000), vip_cents: n("vip_cents", 110000), vip_days: n("vip_days", 3), tranche_cents: tranche,
    voucher_min_cents: n("voucher_min_cents", 15000), voucher_months: n("voucher_months", 6),
    voucher_bronze_cents: n("voucher_bronze_cents", 1000), voucher_silver_cents: n("voucher_silver_cents", 2000), voucher_vip_cents: n("voucher_vip_cents", 2000),
    birthday_days: n("birthday_days", 30), birthday: perTier("birthday", [10, 15, 20]), samples: perTier("samples", [2, 3, 4]), return_days: n("return_days", 0),
  }
  const levels = levelsOf({ rules: all, steps })
  const mine = Math.max(0, levels.findIndex((l) => l.key === key))
  const level = levels[mine]
  const next = levels[mine + 1]
  const tier = level.rights
  const value = level.voucher
  // Un client un peu après l'entrée de son palier, quels que soient les seuils
  const whole = (cents: number) => Math.round(cents / 1000) * 1000
  const status = next ? Math.min(Math.max(level.goal, whole(level.goal + (next.goal - level.goal) * (mine === 0 ? 0.52 : 0.37))), next.goal - 100) : whole(level.goal * 1.22)
  const waiting = all.return_days > 0 && mine === 1
  return {
    enabled: true,
    tier,
    step: level.key === tier ? null : level.key,
    steps,
    perks,
    gift_tiers: giftTiers,
    review_at: mine === 0 ? null : at(210),
    status_cents: status,
    days: next ? Math.max(level.days, next.days > 0 ? next.days - 1 : 0, Math.min(1, mine + 1)) : level.days + 1,
    voucher_cents: whole(tranche * [0.3, 0.6, 0.8][Math.min(mine, 2)]),
    next_voucher_value_cents: value,
    member_code: "EXEMPLE",
    birth_day: 12,
    birth_month: 5,
    samples: level.samples,
    rules: all,
    pending: waiting ? { status_cents: 9000, voucher_cents: 9000, next_validation: at(9) } : { status_cents: 0, voucher_cents: 0, next_validation: null },
    vouchers: [{ id: "x", code: "EXEMPLE-BON", value_cents: value, tier, issued_at: at(-20), expires_at: at(160), status: "disponible", ready: true }],
    birthday: null,
    gifts: mine === 0 || !(level.key === tier || giftTiers.includes(level.key)) ? [] : [{ id: "g", tier: level.key, status: "ouvert", gift_title: null, delivery: null }],
    history: [
      { order_ref: "EXEMPLE", title: "Parfum d’exemple", reason: "HORS_REMISE", state: "valide", paid_at: at(-20), validate_after: at(-6), status_cents: 20000, voucher_cents: 20000, returned: false },
    ],
  }
}

function PreviewPanel() {
  const [key, setKey] = useState("bronze")
  const [data, setData] = useState<{ rules: Rules; steps: CercleStep[]; perks: CerclePerk[]; gifts: string[] } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const load = async () => {
      const [r, s, p, g] = await Promise.all([
        db().from("cercle_rules").select("*").eq("id", 1).maybeSingle(),
        db().from("cercle_steps").select("*"),
        db().from("cercle_perks").select("*"),
        db().from("cercle_gifts").select("*"),
      ])
      if (r.error) throw r.error
      setData({
        rules: (r.data as Rules) ?? {},
        steps: ((s.data ?? []) as Step[]).filter((x) => x.active),
        perks: (p.data ?? []) as CerclePerk[],
        gifts: ((g.data ?? []) as Gift[]).filter((x) => x.active && x.stock_boutique + x.stock_colis > 0).map((x) => x.tier),
      })
    }
    load().catch((e) => setErr(errorText(e)))
  }, [])
  if (!data) return <p className="adm-empty">{err ?? "Chargement…"}</p>
  const sample = (k: string) => sampleCercle(k, data.rules, data.steps, data.perks, data.gifts)
  return (
    <>
      <p className="adm-intro">Compte fictif, avec les règles enregistrées. Rien n’est modifié.</p>
      <div className="adm-actions">
        {levelsOf(sample("bronze")).map((l) => (
          <button key={l.key} className={l.key === key ? "adm-primary" : "adm-secondary"} onClick={() => setKey(l.key)}>
            {l.name}
          </button>
        ))}
      </div>
      <CercleSpace key={key} preview c={sample(key)} onShop={() => undefined} onCart={() => undefined} shopAddress={null} />
    </>
  )
}

function Settle() {
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <div className="adm-actions">
      <button
        className="adm-secondary"
        onClick={async () => {
          const { data, error } = await db().rpc("admin_cercle_settle_all")
          setMsg(error ? errorText(error) : `${data ?? 0} membre(s) rapproché(s) : points arrivés à échéance validés, anniversaires ouverts.`)
        }}
      >
        Valider les points arrivés à échéance
      </button>
      {msg && <p className="adm-ok">{msg}</p>}
    </div>
  )
}

// Commandes Shopify relues chaque nuit, pour rattraper une notification perdue
function OrdersControl() {
  const [last, setLast] = useState<{ at: string | null; result: string | null } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const run = useCallback(async (start: boolean) => {
    const { data, error } = await db().rpc("admin_cercle_controle", { p_lancer: start })
    if (error) return setMsg(errorText(error))
    setLast(data as { at: string | null; result: string | null })
    setMsg(start ? "Contrôle lancé. Touchez « Actualiser » dans une minute pour lire le résultat." : null)
  }, [])
  useEffect(() => {
    void run(false)
  }, [run])
  return (
    <>
      <p className="adm-intro">
        {last?.at
          ? `Dernier contrôle : ${new Date(last.at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}. ${last.result ?? ""}`
          : "Aucun contrôle pour le moment. L’application Shopify doit être reliée."}
      </p>
      {msg && <p className="adm-ok">{msg}</p>}
      <div className="adm-actions">
        <button className="adm-secondary" onClick={() => void run(true)}>
          Vérifier les commandes maintenant
        </button>
        <button className="adm-secondary" onClick={() => void run(false)}>
          Actualiser
        </button>
      </div>
    </>
  )
}

export default function CercleAdmin() {
  return (
    <div className="adm-cc">
      <Section title="Mise en service et règles">
        <RulesPanel />
      </Section>
      <Section title="Paliers">
        <TiersPanel />
      </Section>
      <Section title="Aperçu par statut">
        <PreviewPanel />
      </Section>
      <Section title="Avant-premières Silver et VIP">
        <PreviewsPanel />
      </Section>
      <Section title="Membre : points, bons et achats">
        <MemberPanel />
      </Section>
      <Section title="Alertes à vérifier">
        <AlertsPanel />
      </Section>
      <Section title="Contrôle des commandes Shopify">
        <OrdersControl />
      </Section>
      <Section title="Échantillons">
        <SamplesPanel />
      </Section>
      <Section title="Sélection privée VIP">
        <VipOffersPanel />
      </Section>
      <Section title="Campagnes publiques">
        <CampaignsPanel />
      </Section>
      <Section title="Journal des modifications">
        <AuditPanel />
      </Section>
      <Settle />
    </div>
  )
}
