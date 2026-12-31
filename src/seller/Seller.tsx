import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Capacitor } from "@capacitor/core"
import catalogue from "../data/catalogue.json"
import { useCatalogueVersion, type CatalogueProduct } from "../commerce/liveCatalogue"
import type { OrderStatus } from "../backend"
import {
  LostReply,
  publicPointsRule,
  sellerAdvance,
  sellerBenefitPurchase,
  sellerBenefits,
  sellerCheckLine,
  sellerGiftDebit,
  sellerHistory,
  sellerOrders,
  sellerPurchase,
  sellerScan,
  sellerSendTracking,
  sellerStepBack,
  sellerStock,
  type Benefits,
  type BenefitUse,
  type HistoryRow,
  type Purchase,
  type Scanned,
  type ScannedGift,
  type ScannedMember,
  type SellerLine,
  type SellerOrder,
  type SellerOrders,
  type StaffAction,
  type StockLevels,
} from "../backend/seller"
import { onNewOrder, readTeamInbox, useTeam, vibrate } from "./team"

const euros = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })
const stamp = (iso: string) => {
  const d = new Date(iso)
  const two = (n: number) => String(n).padStart(2, "0")
  return `${two(d.getDate())}.${two(d.getMonth() + 1)} à ${d.getHours()}h${two(d.getMinutes())}`
}
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`
const failure = (e: unknown) => (e instanceof Error ? e.message : "Une erreur est survenue. Réessayez.")
const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()

const actionLabels: Record<StaffAction, string> = {
  preparation: "En préparation",
  prete: "Commande prête",
  expediee: "Expédiée",
  remise: "Remise au client",
  livree: "Livrée",
  annulee: "Annulée",
  retour: "Retour en arrière",
  achat: "Achat en boutique",
  carte_cadeau: "Carte cadeau débitée",
}
const statusLabel = (o: SellerOrder) =>
  ({
    confirmee: "Payée",
    preparation: "En préparation",
    expediee: o.pickup ? "Prête" : "Expédiée",
    livree: o.pickup ? "Remise au client" : "Livrée",
    annulee: "Annulée",
  })[o.status]

const icons = {
  back: <path d="m14.5 5-7 7 7 7" />,
  next: <path d="m9.500 5 7 7-7 7" />,
  orders: <path d="M4 8.500 12 4l8 4.500v7L12 20l-8-4.500v-7ZM4 8.500l8 4.500 8-4.500M12 13v7" />,
  scan: <path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M4 12h16" />,
  stock: <path d="M10 3.500h4M12 3.500v3M8.500 6.500h7l1.500 3v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9l1.500-3ZM7 13h10" />,
  history: <path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500M4.500 4.500V8H8M12 8v4.200l2.800 1.600" />,
  check: <path d="m5.500 12.500 4.200 4.200 8.800-9.400" />,
} satisfies Record<string, ReactNode>
const Glyph = ({ name, size = 22 }: { name: keyof typeof icons; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {icons[name]}
  </svg>
)

function Problem({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="sl-problem" role="alert">
      <p>{text}</p>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          Réessayer
        </button>
      )}
    </div>
  )
}

// --- Commandes
type Tab = keyof SellerOrders
const tabs: { key: Tab; label: string; empty: string }[] = [
  { key: "a_preparer", label: "À préparer", empty: "Aucune commande à préparer." },
  { key: "pretes", label: "Prêtes", empty: "Aucune commande prête ou en route." },
  { key: "terminees", label: "Terminées", empty: "Aucune commande terminée." },
]
const tabOf = (status: OrderStatus): Tab =>
  status === "confirmee" || status === "preparation" ? "a_preparer" : status === "expediee" ? "pretes" : "terminees"

// Photo, maison et format viennent du catalogue Shopify ; sans correspondance, le titre de la commande suffit
function describe(line: SellerLine) {
  const products = catalogue.products as CatalogueProduct[]
  type V = { id?: string; label: string }
  const product =
    (line.variant && products.find((p) => (p.variants as V[]).some((v) => v.id === line.variant))) ||
    products.find((p) => plain(p.name) === plain(line.title) || plain(line.title).startsWith(`${plain(p.name)} – `))
  const variants = (product?.variants ?? []) as V[]
  const variant = variants.find((v) => v.id && v.id === line.variant) ?? (variants.length === 1 ? variants[0] : null)
  return {
    image: product?.images[0] ?? null,
    brand: product?.brand ?? null,
    name: product && variant ? product.name : line.title,
    size: variant && variant.label !== "Default Title" ? variant.label : null,
  }
}

function LineBody({ line }: { line: SellerLine }) {
  const d = describe(line)
  return (
    <>
      {d.image ? <img src={d.image} alt="" loading="lazy" /> : <i className="sl-noimg"><Glyph name="stock" /></i>}
      <span className="sl-line-text">
        {d.brand && <small>{d.brand}</small>}
        <b>{d.name}</b>
        {d.size && <small>{d.size}</small>}
      </span>
      <strong className={line.quantity > 1 ? "sl-qty is-many" : "sl-qty"}>× {line.quantity}</strong>
    </>
  )
}

export function OrdersView({ focus, onFocused }: { focus?: string | null; onFocused?: () => void }) {
  useCatalogueVersion()
  const [data, setData] = useState<SellerOrders | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>("a_preparer")
  const [openId, setOpenId] = useState<string | null>(null)
  // Une lecture partie avant une action ne doit pas réafficher l'état d'avant
  const version = useRef(0)
  const reload = useCallback(async () => {
    const at = ++version.current
    try {
      const next = await sellerOrders()
      if (at !== version.current) return
      setData(next)
      setError(null)
    } catch (e) {
      if (at === version.current) setError(failure(e))
    }
  }, [])
  useEffect(() => {
    void reload()
    const tick = () => {
      if (!document.hidden) void reload()
    }
    const timer = window.setInterval(tick, 15000)
    document.addEventListener("visibilitychange", tick)
    const off = onNewOrder(tick)
    return () => {
      version.current++
      clearInterval(timer)
      document.removeEventListener("visibilitychange", tick)
      off()
    }
  }, [reload])
  const place = useCallback((order: SellerOrder) => {
    version.current++
    setData((old) => {
      if (!old) return old
      const key = tabOf(order.status)
      const next = Object.fromEntries(
        tabs.map((t) => [t.key, old[t.key].map((o) => (o.id === order.id ? order : o)).filter((o) => o.id !== order.id || t.key === key)]),
      ) as SellerOrders
      if (!next[key].some((o) => o.id === order.id)) {
        next[key] = [...next[key], order].sort((a, b) =>
          key === "terminees" ? b.created_at.localeCompare(a.created_at) : a.created_at.localeCompare(b.created_at),
        )
      }
      return next
    })
  }, [])
  const all = data ? [...data.a_preparer, ...data.pretes, ...data.terminees] : []
  // Arrivée par une notification : la commande s'ouvre dès qu'elle est lue
  useEffect(() => {
    if (!focus || !data) return
    const found = all.find((o) => o.id === focus)
    if (found) {
      setTab(tabOf(found.status))
      setOpenId(focus)
      onFocused?.()
    } else {
      void reload()
      onFocused?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, data])
  const open = all.find((o) => o.id === openId)
  useBack(Boolean(open), () => setOpenId(null))
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" })
  }, [openId])
  if (open) {
    return <OrderSheet key={open.id} order={open} onBack={() => setOpenId(null)} onChange={place} onReload={reload} />
  }
  const list = data?.[tab] ?? []
  return (
    <section className="sl-page">
      <h1>Commandes</h1>
      <div className="sl-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
            {t.label}
            {t.key !== "terminees" && data && data[t.key].length > 0 && <i>{data[t.key].length}</i>}
          </button>
        ))}
      </div>
      {error && <Problem text={data ? "Pas de réseau : cette liste n’est peut-être plus à jour." : error} onRetry={() => void reload()} />}
      {!data && !error && <p className="sl-empty">Chargement des commandes…</p>}
      {data && list.length === 0 && <p className="sl-empty">{tabs.find((t) => t.key === tab)!.empty}</p>}
      <div className="sl-orders">
        {list.map((o) => {
          const items = o.lines.reduce((n, l) => n + l.quantity, 0)
          return (
            <button key={o.id} type="button" className="sl-order" onClick={() => setOpenId(o.id)}>
              <span className="sl-order-main">
                <b>{o.customer || o.code}</b>
                <small>
                  {o.code} · {stamp(o.created_at)}
                </small>
                <span>
                  {plural(items, "article")} · {o.pickup ? "Retrait en boutique" : "Livraison"}
                </span>
              </span>
              <span className="sl-order-side">
                {o.refund_requested && o.status !== "annulee" ? (
                  <em className="is-warn">Remboursement</em>
                ) : (
                  o.status !== "confirmee" && <em className={o.status === "annulee" ? "is-warn" : ""}>{statusLabel(o)}</em>
                )}
                <Glyph name="next" size={17} />
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function OrderSheet({
  order,
  onBack,
  onChange,
  onReload,
}: {
  order: SellerOrder
  onBack: () => void
  onChange: (o: SellerOrder) => void
  onReload: () => Promise<void>
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [tracking, setTracking] = useState("")
  const working = useRef(false)
  const run = async (what: string, task: () => Promise<void>) => {
    if (working.current) return
    working.current = true
    setBusy(what)
    setMessage(null)
    try {
      await task()
    } catch (e) {
      setMessage(failure(e))
      await onReload()
    } finally {
      working.current = false
      setBusy(null)
    }
  }
  const preparing = order.status === "preparation"
  const left = order.lines.filter((l) => !l.checked_by).length
  const next =
    order.status === "confirmee"
      ? "Commencer"
      : preparing
        ? order.pickup
          ? "Commande prête"
          : "Expédier"
        : order.status === "expediee"
          ? order.pickup
            ? "Remise au client"
            : "Livrée"
          : null
  const blocked = preparing && left > 0
  const advance = () =>
    run("next", async () => {
      const { changed, ...updated } = await sellerAdvance(order.id, order.status, tracking)
      onChange(updated)
      void vibrate()
      window.scrollTo({ top: 0, behavior: "smooth" })
      if (changed && updated.status === "expediee" && !updated.pickup && updated.tracking) {
        await sellerSendTracking(updated.id).catch(() =>
          setMessage("Commande expédiée. L’e-mail avec le numéro de suivi n’est pas parti : prévenez un administrateur."),
        )
      }
    })
  const previous = { preparation: "Payée", expediee: "En préparation", livree: order.pickup ? "Prête" : "Expédiée" }[
    order.status as "preparation" | "expediee" | "livree"
  ]
  const a = order.address
  return (
    <section className={next ? "sl-page has-action" : "sl-page"}>
      <button type="button" className="sl-back" onClick={onBack}>
        <Glyph name="back" size={20} /> Commandes
      </button>
      <h1>{order.customer || order.code}</h1>
      <p className="sl-sub">
        {order.code} · {stamp(order.created_at)} · {euros(order.amount_cents)}
      </p>
      <p className="sl-state">
        {order.last
          ? `${order.last.action === "retour" ? statusLabel(order) : actionLabels[order.last.action]} · ${order.last.actor} · ${stamp(order.last.at)}`
          : statusLabel(order)}
      </p>
      {order.refund_requested && order.status !== "annulee" && (
        <Problem text="Le client demande un remboursement. Voyez avec un administrateur avant de continuer." />
      )}
      {message && <Problem text={message} />}
      <div className="sl-lines">
        {order.lines.map((line) =>
          preparing ? (
            <button
              key={line.key}
              type="button"
              className={line.checked_by ? "sl-line is-checked" : "sl-line"}
              role="checkbox"
              aria-checked={Boolean(line.checked_by)}
              disabled={busy !== null}
              onClick={() =>
                run(line.key, async () => onChange(await sellerCheckLine(order.id, line.key, !line.checked_by)))
              }
            >
              <LineBody line={line} />
              <span className="sl-box">{line.checked_by && <Glyph name="check" size={20} />}</span>
            </button>
          ) : (
            <div key={line.key} className="sl-line">
              <LineBody line={line} />
            </div>
          ),
        )}
      </div>
      <div className="sl-where">
        <b>{order.pickup ? "Retrait en boutique" : order.relay ? "Point relais" : (order.shipping ?? "Livraison")}</b>
        {!order.pickup && order.relay && (
          <p>
            {order.relay.name}
            <br />
            {order.relay.address1}
            <br />
            {order.relay.zip} {order.relay.city}
          </p>
        )}
        {!order.pickup && !order.relay && a && (
          <p>
            {order.customer}
            <br />
            {a.address1 ? (
              <>
                {a.address1}
                {a.address2 && `, ${a.address2}`}
                <br />
              </>
            ) : null}
            {[a.zip, a.city].filter(Boolean).join(" ")}
            {a.country && a.country !== "FR" && `, ${a.country}`}
          </p>
        )}
        {a?.phone && <a href={`tel:${a.phone.replace(/\s+/g, "")}`}>{a.phone}</a>}
        {order.tracking && <p>Suivi : {order.tracking}</p>}
      </div>
      {preparing && !order.pickup && (
        <label className="sl-field">
          <span>Numéro de suivi (facultatif)</span>
          <input
            value={tracking}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            maxLength={60}
            onChange={(e) => setTracking(e.target.value)}
          />
        </label>
      )}
      {previous && (
        <button
          type="button"
          className="sl-undo"
          disabled={busy !== null}
          onClick={() => {
            if (window.confirm(`Remettre cette commande à l’état « ${previous} » ?`)) {
              void run("back", async () => onChange(await sellerStepBack(order.id, order.status)))
            }
          }}
        >
          Revenir en arrière
        </button>
      )}
      {next && (
        <div className="sl-action">
          <button type="button" className="sl-main" disabled={blocked || busy !== null} onClick={advance}>
            {busy === "next" ? "Un instant…" : blocked ? `Encore ${plural(left, "article")} à cocher` : next}
          </button>
        </div>
      )}
    </section>
  )
}

// --- Scanner
const toCents = (text: string) => {
  const clean = text.replace(/[\s €]/g, "").replace(",", ".")
  return /^\d{1,7}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : 0
}
// Chaque confirmation porte sa clé : un double appui, ou un appel rejoué par le réseau, ne compte qu'une fois
type Pending = { key: string; cents: number }

export function ScannerView({ autoStart = false }: { autoStart?: boolean }) {
  const [code, setCode] = useState("")
  const [typed, setTyped] = useState("")
  const [manual, setManual] = useState(!Capacitor.isNativePlatform())
  const [card, setCard] = useState<Scanned | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reset = () => {
    setCard(null)
    setCode("")
    setTyped("")
    setError(null)
  }
  const read = async (value: string) => {
    if (!value.trim()) return
    setBusy(true)
    setError(null)
    try {
      const found = await sellerScan(value)
      setCode(value)
      setCard(found)
      void vibrate(found.type === "membre" || found.type === "carte_cadeau" ? "success" : "warning")
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }
  const scan = async () => {
    if (!Capacitor.isNativePlatform()) {
      setManual(true)
      return
    }
    reset()
    let value = ""
    try {
      const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } = await import("@capacitor/barcode-scanner")
      const result = await CapacitorBarcodeScanner.scanBarcode({
        hint: CapacitorBarcodeScannerTypeHint.ALL,
        scanInstructions: "Visez le code de la carte",
      })
      value = result.ScanResult
    } catch (e) {
      setManual(true)
      // Fermer la caméra n'est pas une erreur ; un refus d'accès, si
      if (/permission|denied|access|OS-PLUG-BARC-0007/i.test(String((e as { code?: string }).code ?? "") + failure(e))) {
        setError("L’appareil photo est refusé. Autorisez-le dans Réglages › VANORA, ou saisissez le code.")
      }
      return
    }
    if (value) await read(value)
  }
  useEffect(() => {
    if (autoStart && Capacitor.isNativePlatform()) void scan()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useBack(Boolean(card), reset)
  if (card?.type === "carte_cadeau") return <GiftResult key={code} card={card} code={code} onUpdate={setCard} onScan={scan} onClose={reset} />
  if (card?.type === "membre") return <MemberResult key={code} card={card} code={code} onScan={scan} onClose={reset} />
  const unknown = card && {
    inconnue: ["Carte inconnue", "Ce code n’est ni une carte membre ni une carte cadeau VANORA. Il faut le code entier. Une carte cadeau achetée sur le site Shopify ne se lit pas ici : elle s’utilise à la caisse Shopify."],
    qr_expire: ["Code expiré", "Demandez au client de rouvrir sa carte dans l’app, puis scannez à nouveau."],
    trop_d_essais: ["Trop d’essais", "Patientez une minute avant de scanner à nouveau."],
  }[card.type]
  return (
    <section className="sl-page sl-scan">
      <h1>Scanner</h1>
      {unknown ? (
        <div className="sl-notice">
          <b>{unknown[0]}</b>
          <p>{unknown[1]}</p>
        </div>
      ) : (
        <p className="sl-sub">Carte membre ou carte cadeau : l’app reconnaît la carte toute seule.</p>
      )}
      {error && <Problem text={error} />}
      {Capacitor.isNativePlatform() && (
        <button type="button" className="sl-main" disabled={busy} onClick={() => void scan()}>
          <Glyph name="scan" /> {busy ? "Lecture…" : "Scanner une carte"}
        </button>
      )}
      {manual ? (
        <form
          className="sl-manual"
          onSubmit={(e) => {
            e.preventDefault()
            void read(typed)
          }}
        >
          <label className="sl-field">
            <span>Code de la carte</span>
            <input
              value={typed}
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setTyped(e.target.value)
                if (card) setCard(null)
              }}
            />
          </label>
          <button className="sl-second" disabled={busy || !typed.trim()}>
            {busy ? "Lecture…" : "Vérifier la carte"}
          </button>
        </form>
      ) : (
        <button type="button" className="sl-undo" onClick={() => setManual(true)}>
          Saisir le code à la main
        </button>
      )}
    </section>
  )
}

function Amount({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="sl-amount">
      <span>{label}</span>
      <span>
        <input inputMode="decimal" autoComplete="off" placeholder="0,00" value={value} onChange={(e) => onChange(e.target.value)} />
        <b>€</b>
      </span>
    </label>
  )
}

function Lost({ what, onScan }: { what: string; onScan: () => void }) {
  return (
    <section className="sl-page">
      <h1>Réponse perdue</h1>
      <div className="sl-notice">
        <p>
          Le réseau a coupé : {what} est peut-être déjà passé. Ne recommencez pas. Scannez à nouveau la carte pour le
          vérifier.
        </p>
      </div>
      <button type="button" className="sl-main" onClick={onScan}>
        <Glyph name="scan" /> Scanner à nouveau
      </button>
    </section>
  )
}

const giftStates: Record<ScannedGift["state"], string> = {
  valable: "Valable",
  expiree: "Expirée",
  desactivee: "Désactivée",
  epuisee: "Entièrement utilisée",
}

function GiftResult({
  card,
  code,
  onUpdate,
  onScan,
  onClose,
}: {
  card: ScannedGift
  code: string
  onUpdate: (c: ScannedGift) => void
  onScan: () => void
  onClose: () => void
}) {
  const [text, setText] = useState("")
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lost, setLost] = useState(false)
  const working = useRef(false)
  const cents = toCents(text)
  const over = cents > card.balance_cents
  const debit = async () => {
    if (!pending || working.current) return
    working.current = true
    setBusy(true)
    setError(null)
    try {
      onUpdate(await sellerGiftDebit(pending.key, code, pending.cents))
      setText("")
      setPending(null)
      void vibrate()
    } catch (e) {
      setPending(null)
      if (e instanceof LostReply || !(e instanceof Error) || e.name === "AbortError") setLost(true)
      else setError(e.message)
    } finally {
      working.current = false
      setBusy(false)
    }
  }
  if (lost) return <Lost what="le débit" onScan={() => (Capacitor.isNativePlatform() ? onScan() : onClose())} />
  const done = card.debited_cents
  return (
    <section className="sl-page">
      <button type="button" className="sl-back" onClick={onClose}>
        <Glyph name="back" size={20} /> Scanner
      </button>
      <p className="sl-kind">Carte cadeau · se termine par {card.ending}</p>
      <p className="sl-big">{euros(card.balance_cents)}</p>
      <p className="sl-sub">
        <em className={card.state === "valable" ? "sl-tag is-ok" : "sl-tag"}>{giftStates[card.state]}</em>
        sur {euros(card.initial_cents)} au départ
      </p>
      <p className="sl-last">
        {card.expires_at ? `Valable jusqu’au ${new Date(card.expires_at).toLocaleDateString("fr-FR")}` : "Sans date limite"}
      </p>
      {done ? (
        <div className="sl-notice is-ok" role="status">
          <b>{euros(done)} débités</b>
          <p>{card.balance_cents > 0 ? `Il reste ${euros(card.balance_cents)} sur la carte.` : "La carte est entièrement utilisée."}</p>
        </div>
      ) : (
        card.last && (
          <p className="sl-last">
            Dernier mouvement : {card.last.amount_cents > 0 ? "+" : "−"}
            {euros(Math.abs(card.last.amount_cents))} le {stamp(card.last.at)}
          </p>
        )
      )}
      {error && <Problem text={error} />}
      {done ? (
        <button type="button" className="sl-main" onClick={() => (Capacitor.isNativePlatform() ? onScan() : onClose())}>
          <Glyph name="scan" /> Scanner une autre carte
        </button>
      ) : card.state !== "valable" ? null : pending ? (
        <div className="sl-confirm">
          <b>Débiter {euros(pending.cents)} ?</b>
          <p>Il restera {euros(card.balance_cents - pending.cents)} sur la carte.</p>
          <button type="button" className="sl-main" disabled={busy} onClick={() => void debit()}>
            {busy ? "Débit en cours…" : "Confirmer le débit"}
          </button>
          <button type="button" className="sl-undo" disabled={busy} onClick={() => setPending(null)}>
            Modifier le montant
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            setError(null)
            if (cents > 0 && !over) setPending({ key: crypto.randomUUID(), cents })
          }}
        >
          <Amount label="Montant à débiter" value={text} onChange={setText} />
          <button
            type="button"
            className="sl-chip"
            onClick={() => setText((card.balance_cents / 100).toFixed(2).replace(".", ","))}
          >
            Tout le solde
          </button>
          {over && <p className="sl-hint">Le solde est de {euros(card.balance_cents)}.</p>}
          <button className="sl-main" disabled={cents <= 0 || over}>
            {cents > 0 && !over ? `Débiter ${euros(cents)}` : "Débiter"}
          </button>
        </form>
      )}
    </section>
  )
}

function MemberResult({ card, code, onScan, onClose }: { card: ScannedMember; code: string; onScan: () => void; onClose: () => void }) {
  const [text, setText] = useState("")
  const [pending, setPending] = useState<Pending | null>(null)
  const [done, setDone] = useState<Purchase | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lost, setLost] = useState(false)
  const working = useRef(false)
  const [benefits, setBenefits] = useState<Benefits | null>(null)
  const [use, setUse] = useState<BenefitUse | null>(null)
  const [noPromo, setNoPromo] = useState(false)
  const [onPromo, setOnPromo] = useState(false)
  useEffect(() => {
    if (!card.enabled || card.mine) return
    let current = true
    // Sans réponse, l'achat reste possible sans avantage
    void sellerBenefits(code).then((b) => current && setBenefits(b), () => undefined)
    void publicPointsRule().then((on) => current && setOnPromo(on === true), () => undefined)
    return () => {
      current = false
    }
  }, [card.enabled, card.mine, code])
  const cents = toCents(text)
  const over = cents > card.max_cents
  const choices = benefits?.open
    ? [
        ...(benefits.vouchers ?? []).map((v) => ({
          use: { kind: "bon", id: v.id } as BenefitUse,
          label: `Bon de ${euros(v.value_cents)}`,
          until: v.expires_at,
          saving: Math.min(v.value_cents, cents),
          short: cents < (benefits.min_cents ?? 0),
        })),
        ...(benefits.birthday
          ? [{
              use: { kind: "anniversaire", id: benefits.birthday.id } as BenefitUse,
              label: `Anniversaire −${benefits.birthday.rate} %`,
              until: benefits.birthday.expires_at,
              saving: Math.round((cents * benefits.birthday.rate) / 100),
              short: false,
            }]
          : []),
      ]
    : []
  const chosen = choices.find((c) => c.use.id === use?.id)
  const name = `${card.first_name}${card.initial ? ` ${card.initial}.` : ""}`
  const add = async () => {
    if (!pending || working.current) return
    working.current = true
    setBusy(true)
    setError(null)
    try {
      setDone(chosen ? await sellerBenefitPurchase(pending.key, code, pending.cents, chosen.use) : await sellerPurchase(pending.key, code, pending.cents))
      void vibrate()
    } catch (e) {
      if (e instanceof LostReply || !(e instanceof Error) || e.name === "AbortError") setLost(true)
      else setError(e.message)
    } finally {
      setPending(null)
      working.current = false
      setBusy(false)
    }
  }
  if (lost) return <Lost what="l’achat" onScan={() => (Capacitor.isNativePlatform() ? onScan() : onClose())} />
  const points = done ? done.total : card.points
  return (
    <section className="sl-page">
      <button type="button" className="sl-back" onClick={onClose}>
        <Glyph name="back" size={20} /> Scanner
      </button>
      <p className="sl-kind">Carte membre</p>
      <p className="sl-big">{name}</p>
      <p className="sl-sub">
        {plural(points, "point")}
        {benefits?.tier && ` · ${{ bronze: "Bronze", silver: "Silver", vip: "VIP" }[benefits.tier]}`}
      </p>
      {!done && card.last && (
        <p className="sl-last">
          Dernier achat en boutique : {euros(card.last.amount_cents)} le {stamp(card.last.at)}
        </p>
      )}
      {error && <Problem text={error} />}
      {done ? (
        <>
          <div className="sl-notice is-ok" role="status">
            <b>
              {done.pending ? `${plural(done.points, "point")} à venir` : `+${plural(done.points, "point")}`}
            </b>
            <p>
              Achat de {euros(done.amount_cents)} enregistré
              {done.saving_cents ? `, avantage de ${euros(done.saving_cents)} déduit` : ""}.
              {done.pending && " Les points seront ajoutés après le délai de retour."} Le client est prévenu.
            </p>
          </div>
          <button type="button" className="sl-main" onClick={() => (Capacitor.isNativePlatform() ? onScan() : onClose())}>
            <Glyph name="scan" /> Scanner une autre carte
          </button>
        </>
      ) : card.mine ? (
        <div className="sl-notice">
          <p>C’est votre carte. Demandez à un collègue d’enregistrer votre achat.</p>
        </div>
      ) : !card.enabled ? (
        <div className="sl-notice">
          <p>Les points en boutique ne sont pas encore activés par VANORA.</p>
        </div>
      ) : pending ? (
        <div className="sl-confirm">
          {chosen ? (
            <>
              <b>À encaisser : {euros(pending.cents - chosen.saving)}</b>
              <p>
                {euros(pending.cents)} − {euros(chosen.saving)} ({chosen.label.toLowerCase()}) pour {name}
              </p>
              <label className="sl-check">
                <input type="checkbox" checked={noPromo} disabled={busy} onChange={(e) => setNoPromo(e.target.checked)} />
                <span>Aucun article en prix barré ou en promotion, ni carte cadeau, dans cet achat</span>
              </label>
            </>
          ) : (
            <>
              <b>Enregistrer {euros(pending.cents)} ?</b>
              <p>Montant payé en boutique par {name}</p>
            </>
          )}
          <button type="button" className="sl-main" disabled={busy || Boolean(chosen && !noPromo)} onClick={() => void add()}>
            {busy ? "Enregistrement…" : chosen ? "Utiliser l’avantage et enregistrer" : "Confirmer l’achat"}
          </button>
          <button type="button" className="sl-undo" disabled={busy} onClick={() => setPending(null)}>
            Modifier le montant
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            setError(null)
            setNoPromo(false)
            if (cents > 0 && !over && !chosen?.short) setPending({ key: crypto.randomUUID(), cents })
          }}
        >
          <Amount label={benefits?.open ? (onPromo ? "Montant des articles" : "Articles au prix hors promotion") : "Montant payé en boutique"} value={text} onChange={setText} />
          {benefits?.open && <p className="sl-last">{onPromo ? "Au prix affiché, promotions comprises, sans les cartes cadeaux. Avant tout avantage." : "Sans les articles en promotion ni les cartes cadeaux, avant tout avantage."}</p>}
          {over && <p className="sl-hint">Maximum {euros(card.max_cents)} par achat.</p>}
          {choices.length > 0 && (
            <fieldset className="sl-benefits">
              <legend>Avantage du client, un seul par achat</legend>
              <label>
                <input type="radio" name="avantage" checked={!chosen} onChange={() => setUse(null)} />
                <span>Sans avantage</span>
              </label>
              {choices.map((c) => (
                <label key={c.use.id}>
                  <input type="radio" name="avantage" checked={chosen?.use.id === c.use.id} onChange={() => setUse(c.use)} />
                  <span>
                    {c.label}
                    <small>
                      Jusqu’au {new Date(c.until).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}
                      {c.use.kind === "bon" && ` · dès ${euros(benefits?.min_cents ?? 0)}`}
                    </small>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {chosen && <p className="sl-hint">Refusé si un article est en prix barré ou en promotion. Dans ce cas, choisissez « Sans avantage » : les points comptent quand même.</p>}
          {chosen?.short && cents > 0 && <p className="sl-hint">Ce bon s’utilise dès {euros(benefits?.min_cents ?? 0)} d’achat.</p>}
          <button className="sl-main" disabled={cents <= 0 || over || Boolean(chosen?.short)}>
            {chosen ? "Voir le montant à encaisser" : "Ajouter les points"}
          </button>
        </form>
      )}
    </section>
  )
}

// --- Stock, en lecture seule
export function StockView() {
  const live = useCatalogueVersion()
  const [query, setQuery] = useState("")
  const [outOnly, setOutOnly] = useState(false)
  const [shown, setShown] = useState(40)
  const [open, setOpen] = useState<string | null>(null)
  const products = useMemo(
    () =>
      [...(catalogue.products as CatalogueProduct[])]
        .filter((p) => !(p as { isGiftCard?: boolean }).isGiftCard)
        .sort((a, b) => a.name.localeCompare(b.name, "fr"))
        .map((p) => ({ p, text: plain(`${p.name} ${p.brand}`), missing: p.variants.filter((v) => !v.available) })),
    [live],
  )
  const words = plain(query).split(/\s+/).filter(Boolean)
  const found = products.filter((x) => words.every((w) => x.text.includes(w)))
  const out = found.filter((x) => x.missing.length > 0)
  const list = outOnly ? out : found
  return (
    <section className="sl-page">
      <h1>Stock</h1>
      <input
        className="sl-search"
        type="search"
        enterKeyHint="search"
        aria-label="Chercher un parfum ou une maison"
        placeholder="Parfum ou maison"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setShown(40)
        }}
      />
      <button type="button" className="sl-chip" aria-pressed={outOnly} onClick={() => setOutOnly(!outOnly)}>
        En rupture <i>{out.length}</i>
      </button>
      {list.length === 0 && <p className="sl-empty">{outOnly ? "Aucune rupture ici." : "Aucun parfum ne correspond."}</p>}
      <div className="sl-stock">
        {list.slice(0, shown).map(({ p, missing }) => (
          <article key={p.handle}>
            <button type="button" className="sl-line" aria-expanded={open === p.handle} onClick={() => setOpen(open === p.handle ? null : p.handle)}>
              {p.images[0] ? <img src={p.images[0]} alt="" loading="lazy" /> : <i className="sl-noimg"><Glyph name="stock" /></i>}
              <span className="sl-line-text">
                <small>{p.brand}</small>
                <b>{p.name}</b>
                {missing.length > 0 && (
                  <small className="is-out">
                    {missing.length === p.variants.length ? "En rupture" : `${missing.map((v) => v.label).join(", ")} en rupture`}
                  </small>
                )}
              </span>
            </button>
            {open === p.handle && <Levels handle={p.handle} />}
          </article>
        ))}
      </div>
      {list.length > shown && (
        <button type="button" className="sl-undo" onClick={() => setShown(shown + 60)}>
          Voir plus
        </button>
      )}
    </section>
  )
}

function Levels({ handle }: { handle: string }) {
  const [state, setState] = useState<{ levels?: StockLevels; error?: string }>({})
  const load = useCallback(() => {
    let current = true
    setState({})
    sellerStock(handle).then(
      (levels) => current && setState({ levels }),
      (e) => current && setState({ error: failure(e) }),
    )
    return () => {
      current = false
    }
  }, [handle])
  useEffect(load, [load])
  if (state.error) return <Problem text={state.error} onRetry={load} />
  if (!state.levels) return <p className="sl-levels">Lecture du stock…</p>
  return (
    <dl className="sl-levels">
      {state.levels.variants.map((v) => (
        <div key={v.id}>
          <dt>{v.title === "Default Title" ? "Format unique" : v.title}</dt>
          <dd className={state.levels!.tracked && v.quantity <= 0 ? "is-out" : ""}>
            {state.levels!.tracked ? v.quantity : "Non suivi"}
          </dd>
        </div>
      ))}
    </dl>
  )
}

// --- Historique
export function HistoryView() {
  const [rows, setRows] = useState<HistoryRow[] | null>(null)
  const [more, setMore] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async (before: number | null) => {
    setBusy(true)
    setError(null)
    try {
      const next = await sellerHistory(before)
      setRows((old) => (before ? [...(old ?? []), ...next] : next))
      setMore(next.length === 40)
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => {
    void load(null)
  }, [load])
  const days: { label: string; rows: HistoryRow[] }[] = []
  for (const row of rows ?? []) {
    const date = new Date(row.at)
    const label =
      date.toDateString() === new Date().toDateString()
        ? "Aujourd’hui"
        : date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })
    if (days[days.length - 1]?.label === label) days[days.length - 1].rows.push(row)
    else days.push({ label, rows: [row] })
  }
  const what = (r: HistoryRow) =>
    r.action === "achat"
      ? `${euros(r.amount_cents ?? 0)} · ${r.detail} · ${plural(r.points ?? 0, "point")}`
      : r.action === "carte_cadeau"
        ? `${euros(r.amount_cents ?? 0)} · carte ${r.detail}`
        : [r.order_code, r.detail].filter(Boolean).join(" · suivi ")
  return (
    <section className="sl-page">
      <h1>Historique</h1>
      {!rows && !error && <p className="sl-empty">Chargement…</p>}
      {rows?.length === 0 && <p className="sl-empty">Aucune action pour le moment.</p>}
      {days.map((d) => (
        <div key={d.label} className="sl-day">
          <h2>{d.label}</h2>
          {d.rows.map((r) => (
            <div key={r.id} className="sl-event">
              <time>
                {new Date(r.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", "h")}
              </time>
              <span>
                <b>{actionLabels[r.action]}</b>
                <small>{what(r)}</small>
              </span>
              <em>{r.mine ? "Vous" : r.actor}</em>
            </div>
          ))}
        </div>
      ))}
      {error && <Problem text={error} onRetry={() => void load(rows?.length ? rows[rows.length - 1].id : null)} />}
      {rows && rows.length > 0 && more && !error && (
        <button type="button" className="sl-undo" disabled={busy} onClick={() => void load(rows[rows.length - 1].id)}>
          {busy ? "Chargement…" : "Voir plus"}
        </button>
      )}
    </section>
  )
}

// Bouton retour d'Android : ferme d'abord la fiche ouverte
function useBack(active: boolean, close: () => void) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!active) return
    const listener = (e: Event) => {
      e.preventDefault()
      latest.current()
    }
    window.addEventListener("vanora:back", listener)
    return () => window.removeEventListener("vanora:back", listener)
  }, [active])
}

// --- L'espace vendeur : quatre onglets, une seule action par écran
type Space = "orders" | "scan" | "stock" | "history"
export const sellerEntry: { tab: Space; order: string | null; scan: boolean } = { tab: "orders", order: null, scan: false }

export default function Seller({ onExit }: { onExit: () => void }) {
  const { role, inbox, live } = useTeam()
  const [space, setSpace] = useState<Space>(sellerEntry.tab)
  const [focus, setFocus] = useState<string | null>(sellerEntry.order)
  const [round, setRound] = useState(0)
  const start = useRef(sellerEntry.scan)
  useEffect(() => {
    Object.assign(sellerEntry, { tab: "orders", order: null, scan: false })
    // Une notification touchée alors que l'espace est déjà ouvert
    const open = (e: Event) => {
      setSpace("orders")
      setFocus((e as CustomEvent<string>).detail)
    }
    window.addEventListener("vanora:seller-order", open)
    return () => window.removeEventListener("vanora:seller-order", open)
  }, [])
  // Voir la liste des commandes, c'est avoir lu leurs notifications
  const unread = inbox.filter((n) => !n.read_at).length
  useEffect(() => {
    if (space === "orders" && unread > 0 && !live) void readTeamInbox(null)
  }, [space, unread, live])
  if (role === "client") {
    return (
      <main className="seller">
        <section className="sl-page">
          <h1>Espace vendeur</h1>
          <p className="sl-empty">Ce compte n’a pas accès à l’espace vendeur.</p>
          <button type="button" className="sl-main" onClick={onExit}>
            Retour à l’app
          </button>
        </section>
      </main>
    )
  }
  const items: { key: Space; label: string; icon: keyof typeof icons }[] = [
    { key: "orders", label: "Commandes", icon: "orders" },
    { key: "scan", label: "Scanner", icon: "scan" },
    { key: "stock", label: "Stock", icon: "stock" },
    { key: "history", label: "Historique", icon: "history" },
  ]
  return (
    <main className="seller">
      <header className="sl-top">
        <button type="button" onClick={onExit}>
          <Glyph name="back" size={20} /> Mon compte
        </button>
        <span>Espace vendeur</span>
      </header>
      {space === "orders" && <OrdersView key={round} focus={focus} onFocused={() => setFocus(null)} />}
      {space === "scan" && <ScannerView key={round} autoStart={start.current} />}
      {space === "stock" && <StockView key={round} />}
      {space === "history" && <HistoryView key={round} />}
      <nav className="sl-nav" aria-label="Espace vendeur">
        {items.map((x) => (
          <button
            key={x.key}
            type="button"
            aria-current={space === x.key ? "page" : undefined}
            onClick={() => {
              start.current = false
              setSpace(x.key)
              setRound(round + 1)
              window.scrollTo({ top: 0, behavior: "instant" })
            }}
          >
            <Glyph name={x.icon} size={23} />
            <span>{x.label}</span>
            {x.key === "orders" && space !== "orders" && unread > 0 && <i>{unread}</i>}
          </button>
        ))}
      </nav>
    </main>
  )
}
