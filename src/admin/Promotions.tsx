// Promotions : plusieurs à la fois, sur des parfums, des maisons ou toute la boutique.
// Shopify applique chaque remise (app, site et caisse) ; l'app affiche le même prix.
import { useEffect, useState } from "react"
import { adminList, adminRemove, removePromotion, savePromotion, setPromotion, type ProductPromotion, type ShopPromotion } from "../backend"
import { discountOf, productByHandle, useCatalogueVersion } from "../commerce/liveCatalogue"
import { References } from "./CercleAdmin"
import { closeSheet, leaveForm, Switch, Toast, unsaved } from "./navigation"

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
const toInput = (iso: string | null) => {
  if (!iso) return ""
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
const state = (p: ShopPromotion) => {
  const now = new Date().toISOString()
  if (p.ends_at && new Date(p.ends_at).toISOString() <= now) return "Terminée"
  if (!p.active) return "Arrêtée"
  return new Date(p.starts_at).toISOString() > now ? "Programmée" : "En cours"
}
const reach = (p: Pick<ShopPromotion, "everything" | "variants">) => (p.everything ? "toute la boutique" : plural(p.variants.length, "format"))
const message = (e: unknown) => (e instanceof Error ? e.message : "L’enregistrement a échoué.")

type Draft = { id?: string; title: string; percent: string; everything: boolean; variants: string[]; starts: string; ends: string }
const blank: Draft = { title: "", percent: "", everything: false, variants: [], starts: "", ends: "" }

function Editor({ initial, onDone, onClose }: { initial: Draft; onDone: (text: string) => void; onClose: () => void }) {
  useCatalogueVersion()
  const [f, setF] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<Draft>) => {
    unsaved.current = true
    setF((x) => ({ ...x, ...patch }))
  }
  useEffect(() => {
    closeSheet.current = onClose
    return () => {
      closeSheet.current = null
      unsaved.current = false
    }
  }, [onClose])
  const percent = Number(f.percent.replace(",", "."))
  const missing = !f.title.trim()
    ? "Donnez un nom à la promotion."
    : !(percent >= 1 && percent <= 90)
      ? "Indiquez une réduction entre 1 et 90 %."
      : !f.everything && !f.variants.length
        ? "Choisissez au moins un article."
        : f.ends && f.ends <= (f.starts || toInput(new Date().toISOString()))
          ? "La fin doit être après le début."
          : null
  // Un exemple réel vaut mieux qu'un pourcentage : le premier article choisi, avant et après
  const sample = [...productByHandle.values()]
    .flatMap((p) => (p.variants as { id?: string; label: string; price: number; basePrice?: number }[]).map((v) => ({ p, v })))
    .find(({ p, v }) => v.id && !(p as unknown as { isGiftCard?: boolean }).isGiftCard && (f.everything || f.variants.includes(v.id)))
  const base = sample ? (sample.v.basePrice ?? sample.v.price) : 0
  const euro = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" })
  const save = async (active: boolean) => {
    if (missing) return setError(missing)
    const scope = f.everything ? "toute la boutique" : plural(f.variants.length, "format")
    if (active && !window.confirm(`Appliquer −${percent} % sur ${scope}${f.starts ? ` à partir du ${when(new Date(f.starts).toISOString())}` : " maintenant"} ? Le prix change dans l’app, sur le site et en caisse Shopify.`)) return
    setBusy(true)
    setError(null)
    try {
      await savePromotion({
        ...(f.id ? { id: f.id } : {}),
        title: f.title.trim(),
        percent,
        everything: f.everything,
        variants: f.everything ? [] : f.variants,
        starts_at: new Date(f.starts || Date.now()).toISOString(),
        ends_at: f.ends ? new Date(f.ends).toISOString() : null,
        active,
      })
      unsaved.current = false
      onDone(active ? "Promotion enregistrée." : "Enregistrée, sans être lancée.")
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="adm-panel adm-form" onSubmit={(e) => { e.preventDefault(); void save(true) }}>
      <h2>{f.id ? "Modifier la promotion" : "Nouvelle promotion"}</h2>
      <label className="adm-field">
        <span>Nom, visible par le client au paiement</span>
        <input maxLength={80} placeholder="Par exemple : Semaine des bois" value={f.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="adm-field">
        <span>Réduction (%)</span>
        <input inputMode="decimal" placeholder="20" value={f.percent} onChange={(e) => set({ percent: e.target.value })} />
      </label>
      <Switch label="Toute la boutique" help="Sauf les cartes cadeaux. Impossible si une autre promotion court aux mêmes dates." checked={f.everything} onChange={(everything) => set({ everything })} />
      {!f.everything && <References value={f.variants} onChange={(variants) => set({ variants })} maisons />}
      {sample && percent >= 1 && percent <= 90 && (
        <p className="adm-intro">
          Exemple : {sample.p.name}, {sample.v.label} passe de {euro(base)} à <b>{euro(Math.round(base * (100 - percent)) / 100)}</b>.
        </p>
      )}
      <label className="adm-field">
        <span>Début (facultatif : tout de suite)</span>
        <input type="datetime-local" value={f.starts} onChange={(e) => set({ starts: e.target.value })} />
      </label>
      <label className="adm-field">
        <span>Fin (facultatif : jusqu’à l’arrêt)</span>
        <input type="datetime-local" value={f.ends} onChange={(e) => set({ ends: e.target.value })} />
      </label>
      <p className="adm-intro">
        La réduction s’ajoute au prix actuel, même déjà barré. Les points sont calculés sur le prix payé, et aucun bon du Cercle ne se cumule.
      </p>
      {error && <p className="adm-error" role="alert">{error}</p>}
      <div className="adm-actions">
        <button className="adm-primary" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer et lancer"}</button>
        <button type="button" className="adm-secondary" disabled={busy} onClick={() => void save(false)}>Enregistrer sans lancer</button>
        <button type="button" className="adm-secondary" onClick={() => leaveForm() && onClose()}>Fermer</button>
      </div>
    </form>
  )
}

export default function Promotions() {
  const version = useCatalogueVersion()
  const [rows, setRows] = useState<ShopPromotion[] | null>(null)
  const [old, setOld] = useState<ProductPromotion[]>([])
  const [editing, setEditing] = useState<Draft | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const load = async () => {
    try {
      const list = await adminList<ShopPromotion>("promotions")
      setRows(list.sort((a, b) => b.starts_at.localeCompare(a.starts_at)))
      setOld(await adminList<ProductPromotion>("product_promotions").catch(() => []))
    } catch (e) {
      setRows([])
      setError(/promotions/.test(message(e)) ? "Les promotions ne sont pas encore installées sur la base." : message(e))
    }
  }
  useEffect(() => void load(), [])
  const act = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(id)
    setError(null)
    try {
      await fn()
      setNote(done)
    } catch (e) {
      setError(message(e))
    } finally {
      await load()
      setBusy(null)
    }
  }
  if (editing) {
    return (
      <Editor
        initial={editing}
        onClose={() => { setEditing(null); void load() }}
        onDone={(text) => { setEditing(null); setNote(text); void load() }}
      />
    )
  }
  const crossed = version >= 0 ? [...productByHandle.values()].filter((p) => p.available && discountOf(p)).length : 0
  return (
    <>
      <p className="adm-intro">
        Créez autant de promotions que nécessaire, jusqu’à 25 en même temps. Shopify applique la réduction dans l’app, sur le site et en caisse.
      </p>
      <div className="adm-actions">
        <button className="adm-primary" onClick={() => setEditing(blank)}>Nouvelle promotion</button>
      </div>
      {error && <p className="adm-error" role="alert">{error}</p>}
      {rows?.length === 0 && !error && <p className="adm-empty">Aucune promotion pour le moment.</p>}
      {rows?.map((p) => (
        <section className="adm-panel adm-promo" key={p.id}>
          <Switch
            label={`${p.title} · −${Number(p.percent)} %`}
            help={`${state(p)} · ${reach(p)} · du ${when(p.starts_at)}${p.ends_at ? ` au ${when(p.ends_at)}` : ", sans date de fin"}`}
            checked={p.active && state(p) !== "Terminée"}
            disabled={busy !== null || state(p) === "Terminée"}
            onChange={(on) => void act(p.id, () => setPromotion(p, on), on ? "Promotion lancée." : "Promotion arrêtée, le prix normal revient.")}
          />
          <div className="adm-actions">
            <button
              className="adm-secondary"
              disabled={busy !== null}
              onClick={() => setEditing({ id: p.id, title: p.title, percent: String(Number(p.percent)), everything: p.everything, variants: p.variants, starts: toInput(p.starts_at), ends: toInput(p.ends_at) })}
            >
              Modifier
            </button>
            <button
              className="adm-danger"
              disabled={busy !== null}
              onClick={() => window.confirm(`Supprimer « ${p.title} » ? Le prix normal revient aussitôt.`) && void act(p.id, () => removePromotion(p.id), "Promotion supprimée.")}
            >
              Supprimer
            </button>
          </div>
        </section>
      ))}
      <p className="adm-intro">
        {plural(crossed, "parfum affiche", "parfums affichent")} un prix barré en ce moment, promotions ci-dessus comprises. Les autres prix barrés se
        règlent dans Shopify, sur la fiche du produit : « Prix » et « Prix comparé ».
      </p>
      {old.length > 0 && (
        <section className="adm-panel adm-list">
          <h2>Anciennes promotions, sans effet</h2>
          {old.map((o) => (
            <button key={o.handle} disabled={busy !== null} onClick={() => window.confirm(`Retirer « ${o.title} » de la liste ?`) && void act(o.handle, () => adminRemove("product_promotions", o.handle), "Retirée de la liste.")}>
              <span><b>{o.title} · −{Math.round(Number(o.percent))} %</b><small>Créée avant le paiement par Shopify</small></span>
              <em>Retirer</em>
            </button>
          ))}
        </section>
      )}
      {note && <Toast text={note} onClose={() => setNote(null)} />}
    </>
  )
}
