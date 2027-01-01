// Le Cercle VANORA : carte, statut, bons, cadeaux de passage, anniversaire, panier, fiche produit, espace VIP.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from "react"
import qrcode from "qrcode-generator"
import { shippingByCase } from "./commerce/shipping"
import {
  availableSamples,
  chooseGift,
  dateFr,
  eur,
  giftsFor,
  memberPass,
  levelName,
  levelsOf,
  myLevel,
  nextTierText,
  preferOffer,
  preferredOffer,
  pts,
  reasonLabel,
  refreshCercle,
  setBirthday,
  useCercle,
  vipCodeFor,
  voucherValueFor,
  type Cercle,
  type CercleGift,
  type CercleGiftRight,
  type CercleSample,
  type CercleVoucher,
  type VipOffer,
} from "./commerce/cercle"

const isUsable = (v: CercleVoucher) => v.status === "disponible" && new Date(v.expires_at) > new Date()

function Qr({ value }: { value: string }) {
  const qr = qrcode(0, "M")
  qr.addData(value)
  qr.make()
  const size = qr.getModuleCount()
  let path = ""
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
  return (
    <svg className="qr-code" viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label="QR code de votre carte">
      <rect x="-2" y="-2" width={size + 4} height={size + 4} fill="#fff" />
      <path d={path} fill="currentColor" />
    </svg>
  )
}

// --- Carte en pierre : statut, bon disponible, rainure dorée vers le prochain bon, prochain cadeau
export function CercleCard({ c, nextGift, onOpen }: { c: Cercle; nextGift?: string | null; onOpen?: () => void }) {
  const usable = c.vouchers.filter(isUsable)
  const best = usable[0]
  const tranche = c.rules.tranche_cents
  const left = tranche - c.voucher_cents
  const next = c.next_voucher_value_cents
  const progress = Math.max(0, Math.min(100, (c.voucher_cents / tranche) * 100))
  const toChoose = c.gifts.some((g) => g.status === "ouvert")
  return (
    <>
      <button type="button" className={`cc-card is-${levelsOf(c)[myLevel(c)].look}`} onClick={onOpen} aria-label="Voir le détail de mon statut">
        <span className="cc-card-top">
          <small>Le Cercle VANORA</small>
          <b>Membre {levelName(c)}</b>
        </span>
        <strong className="cc-card-title">
          {usable.length > 1
            ? `${usable.length} bons sont disponibles`
            : best
              ? `Votre bon de ${eur(best.value_cents)} est disponible`
              : `Plus que ${pts(left)} points pour débloquer votre bon de ${eur(next)}`}
        </strong>
        {best && (
          <span className="cc-card-sub">
            Dès {eur(c.rules.voucher_min_cents)}, jusqu’au {dateFr(best.expires_at)}
          </span>
        )}
        <span className="cc-rail" aria-hidden="true">
          {progress > 0 && <i style={{ "--p": `${Math.max(4, progress)}%` } as CSSProperties} />}
        </span>
        <span className="cc-card-foot">
          <span>
            <small>{toChoose ? "Votre cadeau" : nextGift ? "Prochain cadeau" : "Prochain bon"}</small>
            <b>{toChoose ? "À choisir" : (nextGift ?? eur(next))}</b>
          </span>
          <em>
            {pts(c.voucher_cents)} / {pts(tranche)}
          </em>
        </span>
      </button>
      {c.pending.voucher_cents + c.pending.status_cents > 0 && (
        <p className="cc-card-pending">
          {pts(Math.max(c.pending.voucher_cents, c.pending.status_cents))} points en attente de validation
          {c.pending.next_validation ? `, prévue le ${dateFr(c.pending.next_validation)}` : ""}
        </p>
      )}
    </>
  )
}

// --- Les paliers : des plaques de métal à faire glisser. Le reflet suit le doigt, la jauge se remplit d'or,
// et les privilèges changent avec la plaque au centre.
// Nombre qui défile jusqu'à sa valeur quand la section arrive à l'écran
function Rolling({ value, run }: { value: number; run: boolean }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (!run) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(value)
    let frame = 0
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 1300)
      setShown(Math.round(value * (1 - Math.pow(1 - t, 4))))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, run])
  return <>{shown.toLocaleString("fr-FR")}</>
}

// Le sceau d'un palier atteint : une pièce d'or poli se retourne, son anneau se trace, la coche se grave, puis l'éclat
const RAYS = Array.from({ length: 16 }, (_, i) => i * 22.5)
function Seal() {
  return (
    <span className="cc-seal" aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <circle className="cc-seal-halo" cx="60" cy="60" r="35" />
        <circle className="cc-seal-ring" cx="60" cy="60" r="41" pathLength={1} transform="rotate(-90 60 60)" />
        {RAYS.map((a, i) => (
          <path key={a} className="cc-seal-ray" pathLength={1} d={`M60 ${i % 2 ? 14 : 13}V${i % 2 ? 6 : 1}`} transform={`rotate(${a} 60 60)`} />
        ))}
      </svg>
      <span className="cc-seal-coin">
        <svg viewBox="0 0 48 48">
          <path pathLength={1} d="m14.5 24.8 6.6 6.6L34 18.2" />
        </svg>
      </span>
    </span>
  )
}

export function CercleTiers({ c, onOpen }: { c: Cercle; onOpen?: () => void }) {
  const r = c.rules
  const levels = levelsOf(c)
  const mine = myLevel(c)
  const last = levels.length - 1
  const box = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(mine)
  const [seen, setSeen] = useState(false)
  const plural = (n: number, one: string) => `${n.toLocaleString("fr-FR")} ${one}${n > 1 ? "s" : ""}`
  const missing = (i: number) => {
    const points = Math.ceil(Math.max(0, levels[i].goal - c.status_cents) / 100)
    const days = Math.max(0, levels[i].days - c.days)
    const parts = [points > 0 && plural(points, "point"), days > 0 && `${plural(days, "jour")} d’achat`].filter(Boolean)
    return parts.length ? `Encore ${parts.join(" et ")}` : "Bientôt débloqué"
  }
  // Position sur le parcours : chaque médaille à égale distance, et l'or s'arrête juste avant un palier pas encore obtenu
  const below = levels.filter((l) => l.goal <= c.status_cents).length - 1
  const along = below >= last ? last : below + (c.status_cents - levels[below].goal) / (levels[below + 1].goal - levels[below].goal)
  const way = mine === last ? 1 : Math.max(mine, Math.min(along, mine + 0.92)) / last
  // Une ligne par privilège : sa valeur à chaque palier, ou à partir duquel il s'ouvre
  const given = (k: string) => k === "silver" || k === "vip" || Boolean(c.gift_tiers?.includes(k))
  const perks: [string, string, (string | null)[], string][] = [
    ["bon", `Bon tous les ${pts(r.tranche_cents)} points`, levels.map((l) => eur(l.voucher)), ""],
    ["anniversaire", "Pour votre anniversaire", levels.map((l) => `−${l.birthday} %`), ""],
    ["echantillons", "Échantillons au choix", levels.map((l) => String(l.samples)), ""],
    ["cadeau", "Cadeau de bienvenue", levels.map((l) => (given(l.key) ? "Offert" : null)), levels[active].goal < r.silver_cents ? "Dès Silver" : "Au passage Silver"],
    ["avant-premieres", "Avant-premières", levels.map((l) => (l.rights !== "bronze" ? "Oui" : null)), "Dès Silver"],
    ["selection", "Sélection privée et soirées", levels.map((l) => (l.rights === "vip" ? "Oui" : null)), "Réservé aux VIP"],
    ...(c.perks ?? []).flatMap((p): [string, string, (string | null)[], string][] => {
      const from = levels.findIndex((l) => l.key === p.tier)
      if (from < 0) return []
      return [[p.id, p.title, levels.map((_, i) => (i === from || (p.above && i > from) ? p.detail || "Oui" : null)), `${p.above ? "Dès" : "Réservé au palier"} ${levels[from].name}`]]
    }),
  ]

  // Chaque plaque connaît sa distance au centre : inclinaison et reflet en découlent, sans rendu React
  const place = () => {
    const el = track.current
    if (!el) return
    const middle = el.scrollLeft + el.clientWidth / 2
    let best = 0
    let nearest = Infinity
    Array.from(el.children).forEach((node, i) => {
      const card = node as HTMLElement
      const o = (card.offsetLeft + card.offsetWidth / 2 - middle) / card.offsetWidth
      card.style.setProperty("--o", Math.max(-1.2, Math.min(1.2, o)).toFixed(3))
      if (Math.abs(o) < nearest) [nearest, best] = [Math.abs(o), i]
    })
    setActive(best)
  }
  const slide = (i: number, smooth = true) => {
    const el = track.current
    const card = el?.children[i] as HTMLElement | undefined
    if (!el || !card) return
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    el.scrollTo({ left: card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2, behavior: smooth && !calm ? "smooth" : "instant" })
  }
  useEffect(() => {
    slide(mine, false)
    place()
    const el = track.current!
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(place)
    }
    el.addEventListener("scroll", onScroll, { passive: true })
    const size = new ResizeObserver(onScroll)
    size.observe(el)
    const view = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.35 })
    view.observe(box.current!)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener("scroll", onScroll)
      size.disconnect()
      view.disconnect()
    }
  }, [mine])

  return (
    <section className={`cc-tiers${seen ? " is-seen" : ""}`} ref={box}>
      <header className="cc-tiers-head">
        <h2>Mes paliers</h2>
        <p>
          <b>
            <Rolling value={pts(c.status_cents)} run={seen} />
          </b>{" "}
          points en douze mois
        </p>
      </header>
      <div className={`cc-way${levels.length > 4 ? " is-many" : ""}`}>
        <span className="cc-way-line" aria-hidden="true">
          <i style={{ "--way": way } as CSSProperties} />
        </span>
        {mine < last && <span className="cc-way-tip" style={{ "--way": way } as CSSProperties} aria-hidden="true" />}
        {levels.map((l, i) => (
          <button
            key={l.key}
            type="button"
            className={`${i <= mine ? "is-got" : ""}${i === active ? " is-on" : ""}`}
            aria-pressed={i === active}
            aria-label={`Voir le palier ${l.name}`}
            style={{ "--i": i } as CSSProperties}
            onClick={() => slide(i)}
          >
            <img src={`/vanora/cartes/palier-${l.look}.webp`} alt="" />
            <span>{l.name}</span>
          </button>
        ))}
      </div>
      <div className="cc-plaques" ref={track} role="group" aria-label="Les paliers">
        {levels.map((l, i) => (
          <button
            key={l.key}
            type="button"
            className={`cc-plaque is-${l.look}${i === active ? " is-on" : ""}`}
            style={{ "--i": Math.abs(i - mine) } as CSSProperties}
            onClick={() => (i === active ? onOpen?.() : slide(i))}
          >
            <span className="cc-plaque-body">
              <span className="cc-plaque-light" aria-hidden="true" />
              <span className={`cc-plaque-copy${l.name.length > 9 ? " is-long" : ""}`}>
                <b>{l.name}</b>
                <small>{i === mine ? "Votre statut" : i < mine ? "" : missing(i)}</small>
              </span>
              {i > mine && <em>{`${pts(Math.min(c.status_cents, l.goal)).toLocaleString("fr-FR")} / ${pts(l.goal).toLocaleString("fr-FR")}`}</em>}
              {i <= mine && (
                <span className="cc-plaque-done">
                  <Seal />
                  <span>Palier atteint</span>
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
      <dl className="cc-perks" aria-live="polite">
        {perks.map(([key, label, values, from], i) => {
          const value = values[active]
          return (
            <div key={key} className={value ? "" : "is-none"}>
              <dt>{label}</dt>
              <dd key={`${active}-${value}`} style={{ "--i": i } as CSSProperties}>
                {value ?? from}
              </dd>
            </div>
          )
        })}
      </dl>
      {onOpen && (
        <button type="button" className="cc-link" onClick={onOpen}>
          Ouvrir ma carte et mes bons
        </button>
      )}
    </section>
  )
}

// --- Espace complet de la carte
export function CercleSpace({
  c,
  onShop,
  onCart,
  onVip,
  shopAddress,
  wallet,
  preview = false,
}: {
  c: Cercle
  onShop: () => void
  onCart: () => void
  onVip?: () => void
  shopAddress: string | null
  // Bouton « Ajouter à Apple Wallet », fourni par la page
  wallet?: ReactNode
  // Aperçu de l'administration : compte fictif, aucun appel au serveur
  preview?: boolean
}) {
  const [detail, setDetail] = useState(false)
  const [picking, setPicking] = useState<CercleGiftRight | null>(null)
  const [pass, setPass] = useState<{ token: string; expires_at: string } | null>(null)
  const [passError, setPassError] = useState<string | null>(null)
  const { publicPoints, nextGift } = useCercle()
  const usable = c.vouchers.filter(isUsable)
  const openRights = c.gifts.filter((g) => g.status === "ouvert")

  // QR temporaire : renouvelé avant son expiration tant que l'écran est ouvert
  useEffect(() => {
    if (preview) return
    let timer = 0
    const load = () =>
      memberPass().then(
        (p) => {
          setPass(p)
          setPassError(null)
          timer = window.setTimeout(load, Math.max(30_000, new Date(p.expires_at).getTime() - Date.now() - 30_000))
        },
        (e) => setPassError(e instanceof Error ? e.message : "QR code indisponible."),
      )
    void load()
    return () => clearTimeout(timer)
  }, [preview])

  const use = (code: string) => {
    preferOffer(code)
    onCart()
  }

  return (
    <div className="cc-space">
      <CercleCard c={c} nextGift={preview ? "Coffret découverte" : nextGift} onOpen={() => setDetail(true)} />
      <CercleTiers c={c} />
      {onVip && (
        <button type="button" className="cc-link" onClick={onVip}>
          {c.tier === "vip" ? "Voir ma sélection privée VIP" : "La sélection privée VIP et ses conditions"}
        </button>
      )}

      {openRights.map((g) => (
        <section className="cc-gift-banner" key={g.id}>
          <h2>{g.tier === "bronze" ? "Un cadeau pour votre premier achat." : `Bienvenue au palier ${levelName(c, g.tier)}.`}</h2>
          <p>{g.tier === "bronze" ? "Pour vous remercier," : "Pour célébrer votre nouveau statut,"} choisissez votre cadeau dans la sélection qui vous est réservée.</p>
          <button type="button" className="cc-primary" disabled={preview} onClick={() => setPicking(g)}>
            Choisir mon cadeau
          </button>
        </section>
      ))}
      {c.gifts
        .filter((g) => g.status !== "ouvert")
        .map((g) => (
          <p className="cc-note" key={g.id}>
            Cadeau {levelName(c, g.tier)} : {g.gift_title}
            {g.status === "remis" ? " · remis" : g.delivery === "boutique" ? " · à retirer en boutique" : " · joint à votre prochain colis"}
          </p>
        ))}

      {(usable.length > 0 || (c.birthday && c.birthday.status === "disponible")) && (
        <section className="cc-block">
          <h2>Mes avantages</h2>
          {c.birthday && c.birthday.status === "disponible" && (
            <article className="cc-offer">
              <div>
                <b>Anniversaire · −{c.birthday.rate} %</b>
                <small>Sur les articles éligibles d’une commande, jusqu’au {dateFr(c.birthday.ends_at)} inclus</small>
              </div>
              <button type="button" disabled={!c.birthday.ready} onClick={() => use(c.birthday!.code)}>
                {c.birthday.ready ? "Utiliser" : "Préparation…"}
              </button>
            </article>
          )}
          {usable.map((v) => (
            <article className="cc-offer" key={v.id}>
              <div>
                <b>Bon de {eur(v.value_cents)}</b>
                <small>
                  Valable jusqu’au {dateFr(v.expires_at)} inclus · dès {eur(c.rules.voucher_min_cents)} de produits éligibles
                </small>
                <code>{v.code}</code>
              </div>
              <button type="button" disabled={!v.ready} onClick={() => use(v.code)}>
                {v.ready ? "Utiliser" : "Préparation…"}
              </button>
            </article>
          ))}
          <p className="cc-fine">
            Un seul avantage par commande, non cumulable avec un article en promotion (prix barré), une offre en cours ou le
            tarif VIP. Le bon est nominatif,
            ni fractionnable, ni échangeable contre de l’argent. En boutique ou sur le site, donnez le code du bon.
          </p>
        </section>
      )}

      <section className="member-pass">
        {pass ? <Qr value={pass.token} /> : <div className="qr-placeholder" />}
        <b>{c.member_code}</b>
        <small>{passError ?? "Présentez ce QR code en caisse. Il change toutes les cinq minutes."}</small>
      </section>
      {wallet}

      {c.birth_day == null && !preview && <BirthdayForm days={c.rules.birthday_days} />}

      <section className="cc-block">
        <h2>Mes achats</h2>
        {c.history.length === 0 && <p className="cc-note">Vos achats apparaîtront ici, avec leurs points.</p>}
        {c.history.map((h, i) => (
          <article className="cc-line" key={`${h.order_ref}-${i}`}>
            <div>
              <b>{h.title || h.order_ref}</b>
              <small>
                {h.order_ref && `${h.order_ref} · `}
                {reasonLabel[h.reason] ?? h.reason}
                {h.returned ? " · retourné" : ""}
                {(h.suspended_cents ?? 0) > 0 ? ` · retour en cours, ${pts(h.suspended_cents!)} points en pause` : ""}
              </small>
            </div>
            <span>
              {h.status_cents > 0 ? `+${pts(h.status_cents)}` : h.status_cents < 0 ? `−${pts(-h.status_cents)}` : "0"}
              <small>{h.state === "valide" ? (h.status_cents < 0 ? "retirés" : "crédités") : h.validate_after ? `le ${dateFr(h.validate_after)}` : "en attente"}</small>
            </span>
          </article>
        ))}
      </section>

      <button type="button" className="cc-link" onClick={onShop}>
        Découvrir les parfums
      </button>
      {shopAddress && <p className="cc-fine">Votre carte vaut aussi à la boutique : {shopAddress}.</p>}

      {detail && <StatusSheet c={c} onClose={() => setDetail(false)} />}
      {picking && <GiftPicker right={picking} name={levelName(c, picking.tier)} onClose={() => setPicking(null)} />}
    </div>
  )
}

// --- Détail du statut et conditions
function StatusSheet({ c, onClose }: { c: Cercle; onClose: () => void }) {
  const r = c.rules
  const { publicPoints } = useCercle()
  const next = nextTierText(c)
  const levels = levelsOf(c)
  const mine = myLevel(c)
  // Plus de trois paliers : le tableau défile, ouvert sur la colonne du membre
  const table = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const own = table.current?.querySelector<HTMLElement>("th.is-mine")
    if (own) table.current!.scrollLeft = own.offsetLeft - 120
  }, [])
  const access = (i: number) => {
    const { goal, days } = levels[i]
    return goal === 0 ? "À l’inscription" : `${pts(goal)} points${days > 0 ? ` et ${days} jour${days > 1 ? "s" : ""} d’achat${days > 1 ? " distincts" : ""}` : ""}`
  }
  const rows: [string, string[]][] = [
    ["Accès sur 12 mois", levels.map((_, i) => access(i))],
    [`Bon tous les ${pts(r.tranche_cents)} points`, levels.map((l) => eur(l.voucher))],
    ["Cadeau de passage", levels.map((l) => (l.key === "silver" || l.key === "vip" || c.gift_tiers?.includes(l.key) ? "1 au choix" : "—"))],
    ["Échantillons sur demande", levels.map((l) => `${l.samples} au choix`)],
    [`Anniversaire · ${r.birthday_days} jours`, levels.map((l) => `−${l.birthday} %`)],
    ["Avant-premières", levels.map((l) => (l.rights === "bronze" ? "—" : "Oui"))],
    ["Précommandes privées", levels.map((l) => (l.rights === "vip" ? "Bientôt" : "—"))],
    ["Événements, masterclasses", levels.map((l) => (l.rights === "vip" ? "Sur invitation" : "—"))],
    ["Sélection privée", levels.map((l) => (l.rights === "vip" ? "Selon l’offre" : "—"))],
    ...(c.perks ?? []).flatMap((p): [string, string[]][] => {
      const from = levels.findIndex((l) => l.key === p.tier)
      return from < 0 ? [] : [[p.title, levels.map((_, i) => (i === from || (p.above && i > from) ? p.detail || "Oui" : "—"))]]
    }),
  ]
  return (
    <div className="cc-sheet" role="dialog" aria-modal="true" aria-label="Mon statut" onClick={onClose}>
      <div className="cc-sheet-body" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="cc-close" onClick={onClose} aria-label="Fermer">
          ×
        </button>
        <small className="cc-eyebrow">Mon statut</small>
        <h2>{levelName(c)}</h2>
        <p>
          {pts(c.status_cents)} points de statut sur douze mois · {c.days} jour{c.days > 1 ? "s" : ""} d’achat
        </p>
        {c.review_at && <p>Statut garanti jusqu’au {dateFr(c.review_at)}, date de sa révision.</p>}
        {next && <p className="cc-next">{next}</p>}
        <div className={`cc-table-box${levels.length > 3 ? " is-wide" : ""}`} ref={table}>
          <table className="cc-table" style={levels.length > 3 ? { minWidth: 96 + levels.length * 82 } : undefined}>
            <thead>
              <tr>
                <th>Privilège</th>
                {levels.map((l, i) => (
                  <th key={l.key} className={i === mine ? "is-mine" : ""}>
                    {l.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, cells], i) => (
                <tr key={`${label}-${i}`}>
                  <td>{label}</td>
                  {cells.map((cell, j) => (
                    <td key={levels[j].key}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>Les conditions</h3>
        <ul className="cc-conditions">
          <li>
            {publicPoints ? "1 € payé = 1 point, articles en promotion compris," : "1 € payé au prix hors remise = 1 point,"} vers le statut et
            vers le prochain bon.
          </li>
          <li>
            {publicPoints ? "La" : "Les articles en promotion publique, la"} livraison, les cartes cadeaux et les cadeaux ne rapportent pas de
            points.
          </li>
          <li>
            Un bon ou l’offre anniversaire ne s’applique pas à un achat contenant un article en promotion, prix barré compris.
          </li>
          <li>Un achat au tarif VIP compte uniquement pour le maintien du statut.</li>
          <li>
            {r.return_days > 0 ? `Les points sont crédités ${r.return_days} jours après le paiement` : "Les points sont crédités dès le paiement"} ; le
            reliquat vers le bon est conservé. Ceux d’un achat retourné sont repris.
          </li>
          <li>
            Bon utilisable dès {eur(r.voucher_min_cents)} de produits éligibles, un par commande, valable {r.voucher_months ?? 6} mois
            jusqu’à la fin du dernier jour.
          </li>
          <li>Un seul avantage tarifaire par commande. L’anniversaire s’applique sans plafond, une fois par an, pendant {r.birthday_days} jours.</li>
        </ul>
      </div>
    </div>
  )
}

// --- Choisir mon cadeau : retrait en boutique ou ajout au prochain colis
function GiftPicker({ right, name, onClose }: { right: CercleGiftRight; name: string; onClose: () => void }) {
  const [gifts, setGifts] = useState<CercleGift[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    void giftsFor(right.tier).then(setGifts, () => setGifts([]))
  }, [right.tier])
  const inStock = (gifts ?? []).filter((g) => g.stock_boutique > 0 || g.stock_colis > 0)
  const pick = async (g: CercleGift, delivery: "boutique" | "colis") => {
    if (!window.confirm(`Choisir « ${g.title} » ${delivery === "boutique" ? "à retirer en boutique" : "dans votre prochain colis"} ?`)) return
    setBusy(true)
    setError(null)
    try {
      await chooseGift(right.id, g.id, delivery)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Le choix n’a pas pu être enregistré.")
      setGifts(await giftsFor(right.tier).catch(() => gifts))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="cc-sheet" role="dialog" aria-modal="true" aria-label="Choisir mon cadeau" onClick={onClose}>
      <div className="cc-sheet-body" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="cc-close" onClick={onClose} aria-label="Fermer">
          ×
        </button>
        <small className="cc-eyebrow">Cadeau {name}</small>
        <h2>Choisir mon cadeau</h2>
        {error && <p className="checkout-error">{error}</p>}
        {gifts === null && <p className="cc-note">Chargement de la sélection…</p>}
        {gifts !== null && inStock.length === 0 && (
          <p className="cc-note">
            La sélection est épuisée pour le moment. Votre droit reste actif : nous vous préviendrons dès le réassort.
          </p>
        )}
        {inStock.map((g) => (
          <article className="cc-gift" key={g.id}>
            {g.image && <img src={g.image} alt="" />}
            <div>
              <b>{g.title}</b>
              {g.description && <small>{g.description}</small>}
              <span className="cc-gift-actions">
                {g.stock_boutique > 0 && (
                  <button type="button" disabled={busy} onClick={() => pick(g, "boutique")}>
                    Retrait en boutique
                  </button>
                )}
                {g.stock_colis > 0 && (
                  <button type="button" disabled={busy} onClick={() => pick(g, "colis")}>
                    Dans mon prochain colis
                  </button>
                )}
              </span>
            </div>
          </article>
        ))}
        <p className="cc-fine">Le cadeau n’entre ni dans le minimum d’achat, ni dans les points, ni dans le seuil de livraison offerte.</p>
      </div>
    </div>
  )
}

function BirthdayForm({ days }: { days: number }) {
  const [day, setDay] = useState("")
  const [month, setMonth] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const months = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await setBirthday(Number(day), Number(month))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="cc-block cc-birthday">
      <h2>Mon anniversaire</h2>
      <p className="cc-note">Le jour et le mois suffisent. Une offre vous attendra chaque année pendant {days} jours.</p>
      <div className="cc-birthday-fields">
        <select value={day} onChange={(e) => setDay(e.target.value)} aria-label="Jour">
          <option value="">Jour</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </select>
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mois">
          <option value="">Mois</option>
          {months.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <button type="button" disabled={!day || !month || busy} onClick={save}>
          Enregistrer
        </button>
      </div>
      {error && <p className="checkout-error">{error}</p>}
    </section>
  )
}

// --- Panier : une seule offre tarifaire, la meilleure proposée, le membre peut refuser
export type CercleCartItem = {
  key: string
  title: string
  variantId?: string
  unitCents: number
  quantity: number
  giftCard?: boolean
  collections?: string[]
  // Prix barré dans Shopify : une promotion, qui rapporte des points mais bloque les bons et l'anniversaire
  crossed?: boolean
}

// Repris par le récapitulatif du panier ; le port reste nul (inconnu) tant que Shopify ne l'a pas chiffré
export type CercleTotals = { savingCents: number; shippingCents: number | null }

export type CercleCheckout = { codes: string[]; attributes: { key: string; value: string }[] }

type Option =
  | { kind: "none"; saving: 0 }
  | { kind: "voucher"; voucher: CercleVoucher; saving: number }
  | { kind: "birthday"; code: string; rate: number; saving: number }
  | { kind: "vip"; offers: VipOffer[]; saving: number }

const optionKey = (o: Option) =>
  o.kind === "voucher" ? o.voucher.code : o.kind === "birthday" ? o.code : o.kind

export function CartCercle({
  items,
  controller,
  country,
  onTotals,
}: {
  items: CercleCartItem[]
  // Destination du port comparé : pays du compte, France par défaut
  country: string
  onTotals: (t: CercleTotals | null) => void
  controller: MutableRefObject<(() => Promise<CercleCheckout>) | null>
}) {
  const { cercle: c, vip, publicVariants, eligibleCollection, publicPoints } = useCercle()
  const [chosen, setChosen] = useState<string | null>(null)
  const [samples, setSamples] = useState<CercleSample[]>([])
  const [picked, setPicked] = useState<string[]>([])

  useEffect(() => {
    void refreshCercle()
  }, [])
  useEffect(() => {
    if (c && c.samples > 0) void availableSamples().then(setSamples, () => setSamples([]))
  }, [c?.samples])

  const grossCents = items.reduce((s, i) => s + i.unitCents * i.quantity, 0)
  const offers = useMemo(() => {
    if (!c) return null
    const isPublic = (i: CercleCartItem) => Boolean(i.variantId && publicVariants.has(i.variantId))
    const hasPublic = items.some(isPublic)
    // Tout article en promotion, prix barré compris, bloque les bons et l'anniversaire pour la commande entière
    const noVoucher = hasPublic || items.some((i) => i.crossed && !i.giftCard)
    const fullPrice = items.filter((i) => !i.giftCard && !isPublic(i))
    // Bons et anniversaire : seulement la collection choisie par VANORA, si elle en a choisi une
    const eligible = eligibleCollection ? fullPrice.filter((i) => i.collections?.includes(eligibleCollection)) : fullPrice
    const eligibleCents = eligible.reduce((s, i) => s + i.unitCents * i.quantity, 0)
    const vipOf = (i: CercleCartItem) =>
      vip.unlocked && i.variantId ? vip.offers.find((o) => o.variants.includes(i.variantId!)) : undefined
    const options: Option[] = [{ kind: "none", saving: 0 }]
    if (!hasPublic) {
      // Bons : dès le minimum de produits autorisés, avant le bon et hors port
      if (!noVoucher && eligibleCents >= c.rules.voucher_min_cents) {
        for (const v of c.vouchers.filter((x) => isUsable(x) && x.ready)) {
          options.push({ kind: "voucher", voucher: v, saving: Math.min(v.value_cents, eligibleCents) })
        }
      }
      if (!noVoucher && c.birthday && c.birthday.status === "disponible" && c.birthday.ready && new Date(c.birthday.starts_at) <= new Date()) {
        options.push({ kind: "birthday", code: c.birthday.code, rate: c.birthday.rate, saving: Math.round((eligibleCents * c.birthday.rate) / 100) })
      }
      const vipItems = fullPrice.filter(vipOf)
      if (vipItems.length > 0) {
        const offers = [...new Set(vipItems.map((i) => vipOf(i)!))]
        options.push({
          kind: "vip",
          offers,
          saving: vipItems.reduce((s, i) => s + Math.round((i.unitCents * i.quantity * vipOf(i)!.rate) / 100), 0),
        })
      }
    }
    // Articles qui rapportent des points : tout sauf les cartes cadeaux, promotions comprises si la règle le prévoit
    const earning = publicPoints ? items.filter((i) => !i.giftCard) : fullPrice
    return { hasPublic, noVoucher, earning, eligible, eligibleCents, options, vipOf }
  }, [c, vip, publicVariants, eligibleCollection, publicPoints, items])

  // Port de chaque offre, chiffré par Shopify au montant après avantage
  const [shipping, setShipping] = useState<{ key: string; costs: Record<string, number> } | null>(null)
  const request =
    offers && items.every((i) => i.variantId)
      ? JSON.stringify({
          country,
          lines: items.map((i) => ({ variantId: i.variantId!, quantity: i.quantity })),
          cases: offers.options.map((o) => ({
            key: optionKey(o),
            netCents: grossCents - o.saving,
            codes:
              o.kind === "voucher" ? [o.voucher.code]
              : o.kind === "birthday" ? [o.code]
              : o.kind === "vip" && o.offers.every((x) => x.code) ? o.offers.map((x) => x.code!)
              : [],
          })),
        })
      : null
  useEffect(() => {
    if (!request) return
    let current = true
    const timer = window.setTimeout(() => {
      const { lines, cases, country: to } = JSON.parse(request)
      shippingByCase(lines, grossCents, cases, to).then(
        (costs) => current && costs && setShipping({ key: request, costs }),
        () => undefined,
      )
    }, 350)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [request])
  const costs = shipping && shipping.key === request ? shipping.costs : null

  const analysis = useMemo(() => {
    if (!offers) return null
    // Meilleur total livré ; à égalité on préserve les bons, puis le bon qui expire en premier
    const gain = (o: Option) => o.saving - (costs?.[optionKey(o)] ?? 0)
    const rank = (o: Option) => (o.kind === "voucher" ? 1 : 0)
    const best = [...offers.options].sort(
      (a, b) =>
        gain(b) - gain(a) ||
        rank(a) - rank(b) ||
        (a.kind === "voucher" && b.kind === "voucher" ? a.voucher.expires_at.localeCompare(b.voucher.expires_at) : 0),
    )[0]
    return { ...offers, best }
  }, [offers, costs])

  const selected: Option | undefined = analysis
    ? analysis.options.find((o) => optionKey(o) === (chosen ?? preferredOffer() ?? optionKey(analysis.best))) ?? analysis.best
    : undefined

  const prepare = async (): Promise<CercleCheckout> => {
    const parcelGifts = (c?.gifts ?? []).filter((g) => g.status === "choisi" && g.delivery === "colis" && g.gift_title)
    const attributes = [
      ...(picked.length > 0 ? [{ key: "_cercle_echantillons", value: picked.join(", ") }] : []),
      // Cadeau de passage à joindre : visible à la préparation de la commande
      ...(parcelGifts.length > 0 ? [{ key: "_cercle_cadeau_a_joindre", value: parcelGifts.map((g) => g.gift_title).join(", ") }] : []),
    ]
    if (!selected || selected.kind === "none") return { codes: [], attributes }
    if (selected.kind === "voucher") return { codes: [selected.voucher.code], attributes }
    if (selected.kind === "birthday") return { codes: [selected.code], attributes }
    try {
      const codes = await Promise.all(selected.offers.map((o) => vipCodeFor(o.id)))
      return { codes, attributes }
    } catch {
      // Service indisponible : l'avantage est suspendu et le nouveau total est confirmé par le membre
      if (window.confirm("Votre tarif VIP est momentanément indisponible. Continuer au prix public ?")) return { codes: [], attributes }
      throw new Error("Paiement annulé : réessayez dans un instant pour bénéficier de votre tarif VIP.")
    }
  }
  controller.current = c ? prepare : null

  const savingCents = selected?.saving ?? 0
  const shippingCents = selected && costs ? costs[optionKey(selected)] : null
  useEffect(() => {
    onTotals(c ? { savingCents, shippingCents } : null)
  }, [Boolean(c), savingCents, shippingCents])
  useEffect(() => () => onTotals(null), [])

  if (!c || !analysis || !selected) return null

  // Points prévus après validation, selon l'offre retenue
  const project = () => {
    let status = 0
    let voucher = 0
    const vipSel = selected.kind === "vip"
    const ratio = selected.kind === "voucher" || selected.kind === "birthday"
      ? Math.max(0, analysis.eligibleCents - selected.saving) / Math.max(1, analysis.eligibleCents)
      : 1
    for (const i of analysis.earning) {
      const offer = vipSel ? analysis.vipOf(i) : undefined
      const gross = i.unitCents * i.quantity
      if (offer) status += Math.round((gross * (100 - offer.rate)) / 100)
      else {
        // La remise ne porte que sur les articles éligibles
        const net = Math.round(gross * (analysis.eligible.includes(i) ? ratio : 1))
        status += net
        voucher += net
      }
    }
    return { status, voucher }
  }
  const p = project()
  // Solde prévisionnel vers le prochain bon, achats déjà en attente compris
  const ahead = c.voucher_cents + c.pending.voucher_cents + p.voucher
  const newVouchers = Math.floor(ahead / c.rules.tranche_cents)
  const baseShipping = costs?.none ?? null
  const optionLabel = (o: Option) =>
    o.kind === "none"
      ? "Sans avantage"
      : o.kind === "voucher"
        ? `Bon de ${eur(o.voucher.value_cents)} · jusqu’au ${dateFr(o.voucher.expires_at)}`
        : o.kind === "birthday"
          ? `Anniversaire −${o.rate} %`
          : "Tarif VIP"

  return (
    <section className="cc-cart">
      <h2>Le Cercle · {levelName(c)}</h2>
      {analysis.hasPublic && (
        <p className="cc-note">
          Un article de votre panier bénéficie déjà d’une offre{publicPoints ? "" : " et ne rapporte pas de points"}. Bons et tarifs du Cercle ne
          s’appliquent pas à cette commande ; vos bons restent disponibles.
        </p>
      )}
      {!analysis.hasPublic && analysis.noVoucher && (c.vouchers.some(isUsable) || c.birthday?.status === "disponible") && (
        <p className="cc-note">
          Votre panier contient un article en promotion : bons et offre anniversaire ne s’y appliquent pas. Ils restent
          disponibles pour un prochain achat.
        </p>
      )}
      {analysis.options.length > 1 && (
        <div className="cc-options" role="radiogroup" aria-label="Avantage du Cercle">
          {analysis.options.map((o) => (
            <label key={optionKey(o)} className={optionKey(o) === optionKey(selected) ? "is-on" : ""}>
              <input
                type="radio"
                name="cercle-offer"
                checked={optionKey(o) === optionKey(selected)}
                onChange={() => {
                  setChosen(optionKey(o))
                  preferOffer(null)
                }}
              />
              <span>{optionLabel(o)}</span>
              {o.saving > 0 && <b>−{eur(o.saving)}</b>}
            </label>
          ))}
        </div>
      )}
      {selected.kind === "none" &&
        !analysis.noVoucher &&
        c.vouchers.some(isUsable) &&
        analysis.eligibleCents < c.rules.voucher_min_cents && (
          <p className="cc-note">
            Votre bon s’utilise dès {eur(c.rules.voucher_min_cents)} de produits éligibles (encore{" "}
            {eur(c.rules.voucher_min_cents - analysis.eligibleCents)}).
          </p>
        )}
      <p className="cc-projection">
        {selected.kind === "vip" && `${eur(selected.saving)} économisés grâce à votre tarif VIP. `}
        {selected.kind !== "vip" && selected.saving > 0 && `${eur(selected.saving)} d’économie immédiate. `}
        Dès le paiement, {pts(p.status)} points pour votre statut et {pts(p.voucher)} points vers votre bon.
      </p>
      <p className="cc-note">
        Solde prévisionnel :{" "}
        {newVouchers > 0 && `${newVouchers} nouveau${newVouchers > 1 ? "x" : ""} bon${newVouchers > 1 ? "s" : ""} et `}
        {pts(ahead % c.rules.tranche_cents)} points sur {pts(c.rules.tranche_cents)}.
      </p>
      {shippingCents !== null && baseShipping !== null && shippingCents !== baseShipping && (
        <p className="cc-note cc-shipping" role="status">
          {shippingCents === 0
            ? "Avec cet avantage, la livraison devient offerte."
            : baseShipping === 0
              ? `Avec cet avantage, la livraison n’est plus offerte : ${eur(shippingCents)}.`
              : `Avec cet avantage, la livraison passe de ${eur(baseShipping)} à ${eur(shippingCents)}.`}
        </p>
      )}
      <p className="cc-fine">
        {shippingCents !== null && "Avantages comparés livraison comprise, au tarif le moins cher. "}
        Le port définitif dépend de l’adresse saisie au paiement ; il ne rapporte pas de points.
      </p>
      {c.samples > 0 && samples.length > 0 && (
        <div className="cc-samples">
          <h3>
            Vos échantillons · {picked.length}/{c.samples} au choix
          </h3>
          {samples.map((s) => {
            const on = picked.includes(s.title)
            return (
              <label key={s.id} className={on ? "is-on" : ""}>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={!on && picked.length >= c.samples}
                  onChange={() => setPicked(on ? picked.filter((x) => x !== s.title) : [...picked, s.title])}
                />
                {s.title}
              </label>
            )
          })}
        </div>
      )}
    </section>
  )
}

// --- Après le paiement : points de la commande, date de validation et prochain bon
export function PurchaseRecap({ order, onCard }: { order: string; onCard: () => void }) {
  const { cercle: c } = useCercle()
  const [picking, setPicking] = useState<CercleGiftRight | null>(null)
  const lines = c?.history.filter((h) => h.order_ref === order) ?? []
  const known = lines.length > 0
  // La commande vient d'arriver : la carte est relue jusqu'à ce que ses points y figurent
  useEffect(() => {
    if (known) return
    void refreshCercle()
    const timers = [4000, 12000].map((d) => window.setTimeout(() => void refreshCercle(), d))
    return () => timers.forEach(clearTimeout)
  }, [order, known])
  if (!c) return null
  if (!known) return <p className="cc-note" role="status">Vos points apparaîtront dans votre carte du Cercle dans quelques instants.</p>
  const status = lines.reduce((s, l) => s + l.status_cents, 0)
  const voucher = lines.reduce((s, l) => s + l.voucher_cents, 0)
  const waiting = lines.some((l) => l.state === "en_attente")
  const date = lines.map((l) => l.validate_after).filter(Boolean).sort().at(-1)
  const ahead = c.voucher_cents + c.pending.voucher_cents
  const left = c.rules.tranche_cents - (ahead % c.rules.tranche_cents)
  const earned = Math.floor(ahead / c.rules.tranche_cents)
  const right = c.gifts.find((g) => g.status === "ouvert")
  return (
    <section className="cc-recap">
      <h2>Vos points du Cercle</h2>
      {lines.map((l, i) => (
        <article className="cc-line" key={i}>
          <div>
            <b>{l.title}</b>
            <small>{reasonLabel[l.reason] ?? l.reason}</small>
          </div>
          <span>{l.status_cents > 0 ? `+${pts(l.status_cents)}` : "0"}</span>
        </article>
      ))}
      <p className="cc-projection">
        {pts(status)} points pour votre statut et {pts(voucher)} points vers votre bon.
      </p>
      {waiting && (
        <p className="cc-note">
          {date
            ? `Validation prévue le ${dateFr(date)}.`
            : "Vos points arrivent dans quelques instants."}
        </p>
      )}
      <p className="cc-note">
        {earned > 0
          ? `Une fois vos points validés, ${earned > 1 ? `${earned} nouveaux bons vous attendront` : "un nouveau bon vous attendra"}.`
          : `${waiting ? "Une fois vos points validés, plus" : "Plus"} que ${Math.ceil(left / 100)} points pour débloquer votre bon de ${eur(c.next_voucher_value_cents)}.`}
      </p>
      {right && (
        <button type="button" className="cc-primary" onClick={() => setPicking(right)}>
          Choisir mon cadeau
        </button>
      )}
      <button type="button" className="cc-link" onClick={onCard}>
        Voir ma carte du Cercle
      </button>
      {picking && <GiftPicker right={picking} name={levelName(c, picking.tier)} onClose={() => setPicking(null)} />}
    </section>
  )
}

// --- Fiche produit : ce que rapporte l'article
export function ProductCercleNote({ variantId }: { variantId?: string }) {
  const { cercle: c, vip, publicVariants, publicPoints } = useCercle()
  if (!c || !variantId) return null
  if (publicVariants.has(variantId)) {
    return (
      <p className="cc-product-note">
        {publicPoints
          ? "Cet article bénéficie déjà d’une offre. Vos points sont calculés sur le prix payé."
          : "Cet article bénéficie déjà d’une offre et ne rapporte pas de points."}
      </p>
    )
  }
  const offer = vip.unlocked ? vip.offers.find((o) => o.variants.includes(variantId)) : undefined
  if (offer) {
    return (
      <p className="cc-product-note is-vip">
        Votre tarif VIP s’applique (−{offer.rate} % au panier). Cet achat compte uniquement pour le maintien de votre statut.
      </p>
    )
  }
  return null
}

// --- Sélection privée : verrouillée hors VIP, sans détail des offres
export function VipSelection({
  productsFor,
  onOpen,
}: {
  productsFor: (variants: string[]) => { handle: string; name: string; brand: string; image?: string; price: number }[]
  onOpen: (handle: string) => void
}) {
  const { cercle: c, vip } = useCercle()
  const opened = useRef(false)
  useEffect(() => {
    if (!opened.current) {
      opened.current = true
      void refreshCercle()
    }
  }, [])
  if (!c) return null
  if (!vip.unlocked) {
    return (
      <section className="cc-block cc-locked">
        <h2>La sélection privée</h2>
        <p className="cc-note">
          Cette rubrique se déverrouille au statut VIP : {pts(c.rules.vip_cents)} points de statut sur douze mois et{" "}
          {c.rules.vip_days} jours d’achat distincts.
        </p>
        {nextTierText(c) && <p className="cc-note">{nextTierText(c)}</p>}
      </section>
    )
  }
  return (
    <section className="cc-block">
      <h2>La sélection privée</h2>
      {vip.offers.length === 0 && <p className="cc-note">Votre prochaine sélection arrive bientôt.</p>}
      {vip.offers.map((o) => (
        <div className="cc-vip-offer" key={o.id}>
          <h3>
            {o.title} · −{o.rate} %
          </h3>
          <small>
            {o.kind === "permanente" ? "Sélection permanente" : o.kind === "mois" ? "Sélection du mois" : "Édition ponctuelle"}
            {o.ends_at ? ` · jusqu’au ${dateFr(o.ends_at)}` : ""}
            {o.quota_per_account ? ` · ${o.quota_per_account} par compte` : ""}
          </small>
          <div className="cc-vip-products">
            {productsFor(o.variants).map((p) => (
              <button type="button" key={p.handle} onClick={() => onOpen(p.handle)}>
                {p.image && <img src={p.image} alt="" />}
                <span>{p.brand}</span>
                <b>{p.name}</b>
                <small>
                  <s>{eur(Math.round(p.price * 100))}</s> {eur(Math.round(p.price * (100 - o.rate)))}
                </small>
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="cc-fine">Tarif appliqué au panier sur les références sélectionnées, sans autre avantage en complément.</p>
    </section>
  )
}

export { voucherValueFor }
