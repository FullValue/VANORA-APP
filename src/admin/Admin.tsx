import { demoMode } from "../commerce/demoMode"
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import {
  AdmIcon,
  AdminSearch,
  AdminTabs,
  AreaPage,
  areaOf,
  areaTitle,
  closeSheet,
  FocusField,
  leaveForm,
  rememberTab,
  Shortcuts,
  Switch,
  Toast,
  unsaved,
  type Area,
  type SearchField,
} from "./navigation"
import { HomeCarousel } from "../HomeCarousel"
import CercleAdmin from "./CercleAdmin"
import NotificationsAdmin from "./NotificationsAdmin"
import { shopifyConfigured } from "../commerce/shopify"
import { HistoryView, OrdersView, ScannerView } from "../seller/Seller"
import { adminSetRole, adminStaff, type Role, type StaffMember } from "../backend/seller"
import { supabase } from "../backend"
import { FAMILIES, productsForTarget, targetIsEmpty, targetOptions, type ShopTarget } from "../commerce/shopTarget"
import { Capacitor } from "@capacitor/core"
import { customerSignIn, signOut } from "../commerce/customerAccount"
import { productByHandle, useCatalogueVersion } from "../commerce/liveCatalogue"
import catalogue from "../data/catalogue.json"
import createursData from "../data/createurs.json"
import visuels from "../data/visuels.json"
import { NotificationCenter, type CenterItem, type NotificationCategory } from "../notifications/NotificationCenter"
import {
  adminAnswerFavor,
  adminInsertMany,
  adminAdjustGiftCard,
  adminAdjustPoints,
  adminCustomers,
  adminFindMember,
  adminIssueGiftCard,
  adminList,
  adminNotifyLaunch,
  adminSendMessage,
  adminSetVip,
  adminCreateBooking,
  adminMoveBooking,
  adminNotifyRestock,
  deleteNotification,
  fetchNotifications,
  readNotifications,
  watchNotifications,
  type NotificationRow,
  adminRemove,
  cardLive,
  useContent,
  type HomeCard,
  type Settings,
  adminPatch,
  adminSave,
  adminSession,
  adminSetGiftCardStatus,
  adminSetRedemptionStatus,
  adminUpload,
  backendMode,
  invokeFunction,
  type AdminCustomer,
  type VipEvent,
  type FavorRequest,
  type ProductPromotion,
  type VisualOverride,
  type AdminGiftCard,
  type AdminMember,
  type AdminRedemption,
  type AdminSession,
  type GiftCardMovement,
  type Booking,
  type Checkout,
  type Experience,
  type LaunchAlert,
  type OrderStatus,
  type Launch,
  type MaisonOverride,
  type CreatorOverride,
  type ProductOverride,
  type Row,
  type Slot,
  type TableName,
} from "../backend"

// Administration Vanora, dans l'app mobile. Seuls les produits, prix et stocks se créent dans Shopify.
const SHOP = "https://admin.shopify.com/store/c60uks-ff"

type Field = {
  key: string
  label: string
  type?: "text" | "textarea" | "number" | "datetime" | "bool" | "image" | "video" | "select" | "color"
  options?: { value: string; label: string }[]
  required?: boolean
  help?: string
  // Intertitre du formulaire ; « advanced » : rangé dans « Options avancées »
  group?: string
  advanced?: boolean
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
  help: "Le plus petit nombre s’affiche en premier. Plus simple : le bouton « Changer l’ordre » de la liste.",
  advanced: true,
}

const sections: Record<string, Section> = {
  Expériences: {
    table: "experiences",
    title: "Expériences",
    intro: "Ce que vos clients peuvent réserver. Ajoutez ensuite des créneaux.",
    singular: "une expérience",
    defaults: { published: true, max_participants: 1, position: 0 },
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
      { key: "video", label: "Film (affiché sur l’accueil)", type: "video" },
      { key: "duration_min", label: "Durée (minutes)", type: "number" },
      { key: "location", label: "Lieu" },
      { key: "price", label: "Prix (€)", type: "number" },
      {
        key: "payment_note",
        label: "Mention de paiement",
        help: "Par exemple : À régler sur place. L’app n’encaisse pas les réservations.",
      },
      { key: "max_participants", label: "Participants maximum par réservation", type: "number", required: true },
      { key: "vip_only", label: "Réservée aux membres du Cercle", type: "bool" },
      {
        key: "min_notice_hours",
        label: "Délai minimal de réservation (heures)",
        type: "number",
        help: "Par exemple 24 : on ne peut plus réserver un créneau qui commence dans moins de 24 h.",
      },
      {
        key: "cancel_deadline_hours",
        label: "Annulation ou déplacement possible jusqu’à (heures avant)",
        type: "number",
        help: "Au-delà, le client doit vous contacter.",
      },
      { key: "requires_validation", label: "Valider chaque réservation à la main", type: "bool" },
      position,
      published,
    ],
  },
  Journal: {
    table: "articles",
    title: "Journal",
    intro: "Les articles du Journal.",
    singular: "un article",
    slugFrom: "title",
    defaults: { published: true, category: "matieres", minutes: 4, position: 0 },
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
      { key: "image", label: "Photo principale", type: "image" },
      { key: "video", label: "Film (remplace la photo en tête d’article)", type: "video" },
      { key: "minutes", label: "Temps de lecture (minutes)", type: "number" },
      { key: "collection", advanced: true, label: "Collection Shopify liée", help: "Son identifiant, par exemple nos-meilleures-ventes." },
      { key: "body", label: "Texte", type: "textarea", help: "Une ligne vide sépare deux paragraphes. Commencez une ligne par ## pour un intertitre, par > pour une citation." },
      position,
      published,
    ],
  },
  Sorties: {
    table: "launches",
    title: "Prochaines sorties",
    intro: "Les parfums à venir. La première sortie de la liste s’affiche sur l’accueil ; chacune a sa bannière sur la page « Prochaines sorties ». Les clients peuvent demander à être prévenus.",
    singular: "une sortie",
    defaults: { published: true, position: 0 },
    summary: (r) => String(r.title),
    detail: (r) => [r.brand, r.expected_label].filter(Boolean).join(" · "),
    fields: [
      { key: "title", label: "Nom du parfum", required: true },
      { key: "brand", label: "Maison" },
      { key: "kicker", label: "Surtitre de la bannière", help: "Par exemple : Avant-première. Vide : « Bientôt »." },
      { key: "expected_label", label: "Arrivée prévue", help: "Texte libre, par exemple : Janvier 2027" },
      { key: "image", label: "Photo de la bannière", type: "image" },
      { key: "video", label: "Film de la bannière (remplace la photo)", type: "video" },
      { key: "description", label: "Description", type: "textarea" },
      { key: "notes", label: "Notes annoncées", help: "Séparées par des virgules, par exemple : Oud, Ambre, Vanille." },
      {
        key: "product_handle",
        label: "Fiche du parfum, une fois arrivé",
        help: "Son identifiant Shopify. Renseigné, le bouton « Me prévenir » devient « Voir le parfum ».",
      },
      position,
      published,
    ],
  },
  "Événements VIP": {
    table: "vip_events",
    title: "Événements VIP",
    intro: "Les rendez-vous de la boutique : tout le monde les voit sur l’accueil, seuls les membres du Cercle peuvent y prendre une place. Les inscrits se voient dans « Participants ».",
    singular: "un événement",
    defaults: { published: true, position: 0, max_per_booking: 2, booking_open: true },
    summary: (r) => String(r.title),
    detail: (r) =>
      [
        r.starts_at ? dateTime(String(r.starts_at)) : r.date_label,
        r.capacity != null && `${r.capacity} places`,
        r.price ? `${r.price} €` : "gratuit",
        r.deposit && `acompte ${r.deposit} €`,
      ]
        .filter(Boolean)
        .join(" · "),
    fields: [
      { key: "title", label: "Titre", required: true },
      { key: "starts_at", label: "Date et heure", type: "datetime" },
      { key: "location", label: "Lieu" },
      { key: "description", label: "Description", type: "textarea" },
      { key: "image", label: "Photo de fond", type: "image" },
      { key: "video", label: "Film de fond (remplace la photo)", type: "video" },
      { key: "capacity", label: "Nombre de places", type: "number", help: "Vide : sans limite." },
      { key: "max_per_booking", label: "Places maximum par membre", type: "number", required: true },
      { key: "price", label: "Prix par personne (€)", type: "number", help: "Vide ou 0 : réservation gratuite." },
      {
        key: "deposit",
        label: "Acompte par personne (€)",
        type: "number",
        help: "Payé dans l’app à la réservation ; le reste se règle sur place. Vide : le prix entier est payé dans l’app.",
      },
      { key: "booking_open", label: "Réservations ouvertes", type: "bool" },
      { key: "date_label", advanced: true, label: "Date affichée en texte (facultatif)", help: "Utilisée seulement sans date précise." },
      position,
      published,
    ],
  },
  Annonces: {
    table: "announcements",
    title: "Annonces",
    intro: "Elles arrivent dans les notifications de tous les clients, à la date choisie. Pour écrire à un seul client, passez par « Clients ».",
    singular: "une annonce",
    defaults: { published: true },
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
    intro: "Ce que le programme de fidélité permet d’obtenir. Son activation et les points par euro se règlent dans « Système de points ».",
    singular: "une récompense",
    defaults: { published: true, position: 0 },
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

const coffretSection: Section = {
  table: "coffret_formats",
  title: "Coffrets",
  intro: "Les formats de coffret découverte proposés aux clients. Les suppléments et exclusions se règlent parfum par parfum dans « Produits ».",
  singular: "un format",
  defaults: { published: true, position: 0, sample_count: 5, allow_duplicates: false },
  summary: (r) => String(r.title),
  detail: (r) => [`${r.sample_count} échantillons`, r.sample_label, r.price != null && `${r.price} €`].filter(Boolean).join(" · "),
  fields: [
    { key: "title", label: "Nom du format", required: true, help: "Par exemple : Discovery Set 5 ou Grand coffret 10" },
    { key: "sample_count", label: "Nombre d’échantillons", type: "number", required: true },
    { key: "sample_label", label: "Contenance d’un échantillon", help: "Par exemple : 1,5 ml" },
    { key: "price", label: "Prix du coffret (€)", type: "number", required: true },
    {
      key: "collection",
      label: "Parfums proposés",
      type: "select",
      options: catalogue.collections.map((c) => ({ value: c.handle, label: c.handle })),
      help: "Vide : tous les parfums disponibles.",
    },
    { key: "allow_duplicates", label: "Autoriser plusieurs fois le même parfum", type: "bool" },
    { key: "description", label: "Texte de présentation", type: "textarea" },
    { key: "image", label: "Photo", type: "image" },
    position,
    { key: "published", label: "Proposé dans l’app", type: "bool" },
  ],
}

const settingsGroups: Record<string, { intro: string; fields: Field[] }> = {
  "La boutique": {
    intro: "Les coordonnées affichées dans l’app et utilisées pour le retrait en boutique.",
    fields: [
      { key: "shop_name", label: "Nom de la boutique" },
      { key: "address", label: "Adresse" },
      { key: "opening_hours", label: "Horaires", type: "textarea" },
      { key: "phone", label: "Téléphone" },
      { key: "email", label: "E-mail de contact" },
    ],
  },
  "L’accueil": {
    intro: "Ce que le client voit en ouvrant l’app. Laissé vide, le contenu d’origine reste affiché.",
    fields: [
      { key: "hero_image", group: "En haut de l’accueil", label: "Photo d’accueil", type: "image" },
      { key: "hero_subtitle", label: "Phrase d’accueil", help: "Sous « Bonjour » en haut de l’accueil." },
      { key: "home_explore_label", label: "Bouton « Explorer les parfums »" },
      { key: "home_advisor_label", label: "Bouton « Trouver mon parfum »" },
      { key: "home_promo_title", label: "Titre de la rangée promotions", help: "Par exemple : Promotions" },
      { key: "home_families_title", label: "Titre de la rangée des familles olfactives", help: "Par exemple : Votre famille olfactive" },
      {
        key: "new_badge_days", group: "Badge « Nouveau »",
        label: "Durée du badge « Nouveau » (jours)",
        type: "number",
        help: "Un parfum de la collection Shopify « Nouveautés » garde le badge tant qu’il a été mis en ligne il y a moins de ce nombre de jours. Vide : 45 jours.",
      },
      { key: "home_maisons_title", group: "Titres des rubriques", label: "Titre du bandeau des maisons", help: "Ce bandeau est masqué sur l’accueil pour le moment : ce titre n’est pas affiché." },
      { key: "home_maisons_subtitle", label: "Titre de la page Créateurs", help: "Par exemple : Des créateurs singuliers" },
      { key: "home_gift_title", label: "Titre de la carte cadeau" },
      { key: "home_advisor_title", label: "Conseiller : titre" },
      { key: "home_advisor_text", label: "Conseiller : texte" },
      { key: "home_launch_title", label: "Titre des sorties" },
      { key: "home_experience_title", label: "Titre des expériences" },
      { key: "onboarding_title", group: "Écran d’inscription", label: "Écran d’inscription : titre" },
      { key: "onboarding_subtitle", label: "Écran d’inscription : suite du titre" },
      { key: "onboarding_video", label: "Écran d’inscription : film", type: "video" },
      { key: "vip_image", group: "Espace VIP", label: "Photo de l’espace VIP", type: "image" },
    ],
  },
  "Fonctions de l’app": {
    intro: "Chaque changement est enregistré aussitôt et visible dans l’app, sans mise à jour à publier.",
    fields: [
      { key: "feature_delivery", group: "Commander et recevoir", label: "Livraison à domicile", type: "bool" },
      { key: "feature_pickup", label: "Retrait en boutique", type: "bool" },
      { key: "relay_enabled", label: "Mondial Relay au paiement", type: "bool", help: "Fonctionne une fois les identifiants Mondial Relay ajoutés." },
      { key: "feature_discount_codes", label: "Codes promotionnels au paiement", type: "bool" },
      { key: "gift_cards_enabled", label: "Vente de cartes cadeaux", type: "bool" },
      { key: "coffret_enabled", label: "Coffret découverte", type: "bool" },
      { key: "feature_refunds", label: "Bouton de demande de remboursement", type: "bool" },
      { key: "feature_favors", group: "Accueil et découverte", label: "Bouton « Demander une faveur » dans les favoris", type: "bool" },
      { key: "feature_promotions_home", label: "Rangée des promotions sur l’accueil", type: "bool" },
      { key: "feature_families_home", label: "Rangée des familles olfactives sur l’accueil", type: "bool" },
      { key: "feature_advisor", label: "Conseiller olfactif", type: "bool" },
      { key: "feature_journal", label: "Journal", type: "bool" },
      { key: "feature_launches", label: "Prochaines sorties", type: "bool" },
      { key: "feature_experiences", group: "Rendez-vous et VIP", label: "Expériences et réservations", type: "bool" },
      { key: "feature_vip", label: "Espace VIP", type: "bool" },
      { key: "loyalty_enabled", group: "Fidélité", label: "Programme de fidélité", type: "bool" },
      { key: "wallet_enabled", label: "Carte de fidélité dans Apple Wallet et Google Wallet", type: "bool" },
    ],
  },
  "Système de points": {
    intro: "Combien rapporte un achat. Les récompenses se gèrent dans « Récompenses », les clients dans « Fidélité clients ».",
    fields: [
      { key: "loyalty_enabled", label: "Activer le programme de fidélité", type: "bool" },
      {
        key: "loyalty_points_per_euro",
        label: "Points gagnés par euro dépensé",
        type: "number",
        help: "Appliqué aux nouvelles commandes passées avec un compte : changer ce nombre ne modifie pas les points déjà gagnés. Une commande annulée ne rapporte rien.",
      },
      {
        key: "store_points_enabled",
        label: "Points en boutique avec le scanner",
        type: "bool",
        help: "Un vendeur scanne la carte du client et saisit le montant payé, sans les cartes cadeaux. Un article en prix barré rapporte des points mais bloque les bons. Une fois allumé, seul ce scan rapporte des points en boutique : les ventes reçues de la caisse Shopify ne comptent pas une seconde fois.",
      },
      { key: "store_purchase_max_euros", label: "Montant maximum par achat scanné, en euros", type: "number" },
      { key: "loyalty_intro", label: "Présentation de la fidélité", type: "textarea" },
    ],
  },
  "Carte Wallet": {
    intro: "La carte de fidélité que le client ajoute à Apple Wallet (iPhone) ou Google Wallet (Android). Son solde de points se met à jour tout seul. Elle n’apparaît que si le programme de fidélité est actif.",
    fields: [
      { key: "wallet_enabled", label: "Proposer la carte Wallet dans l’écran Fidélité", type: "bool" },
      {
        key: "wallet_background",
        type: "color",
        label: "Couleur de fond",
        help: "Code couleur, par exemple #F3ECE2 (crème, par défaut) ou #2B241D (brun). Le logo passe en clair sur un fond sombre.",
      },
      { key: "wallet_foreground", type: "color", label: "Couleur du texte", help: "Vide : choisie selon le fond. Par exemple #2B241D." },
      { key: "wallet_label", type: "color", label: "Couleur des intitulés", help: "Vide : choisie selon le fond. Par exemple #8A6F52." },
      {
        key: "wallet_back_text",
        label: "Texte au dos de la carte",
        type: "textarea",
        help: "Affiché en premier au dos de la carte. La présentation de la fidélité et les coordonnées de la boutique suivent d’elles-mêmes.",
      },
    ],
  },
  "Vente de cartes": {
    intro: "Les cartes vendues dans l’app. Les cartes déjà émises restent utilisables si la vente est coupée.",
    fields: [
      { key: "gift_cards_enabled", label: "Vendre des cartes cadeaux dans l’app", type: "bool", help: "Si la carte cadeau Vanora existe dans Shopify, ses montants et son paiement viennent de Shopify ; les montants ci-dessous servent sinon." },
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
    ],
  },
  "Coffret découverte": {
    intro: "Activation générale et livraison. Les formats, prix et nombres d’échantillons se règlent dans « Coffrets ».",
    fields: [
      { key: "coffret_enabled", label: "Proposer le coffret dans l’app", type: "bool" },
      {
        key: "coffret_shipping_price",
        label: "Livraison d’un coffret seul (€)",
        type: "number",
        help: "Commandé avec un parfum, le coffret suit la livraison Shopify. Seul, ce tarif s’applique. Vide : retrait en boutique uniquement.",
      },
    ],
  },
  "Mondial Relay": {
    intro: "Option proposée au paiement, avec votre propre tarif.",
    fields: [
      { key: "relay_enabled", label: "Proposer Mondial Relay au paiement", type: "bool" },
      { key: "relay_price", label: "Tarif (€)", type: "number" },
      { key: "relay_free_above", label: "Offert à partir de (€)", type: "number" },
    ],
  },
  "Le Cercle VIP": {
    intro: "Qui entre dans le Cercle et ce que voient les clients. Les rendez-vous se gèrent dans « Événements VIP », les membres dans « Clients ».",
    fields: [
      {
        key: "vip_threshold_euros",
        label: "Devenir membre à partir de (€ d’achats)",
        type: "number",
        help: "Total des commandes passées avec un compte, hors commandes annulées. Vide : uniquement sur votre invitation, depuis « Clients ».",
      },
      { key: "vip_title", label: "Titre" },
      { key: "vip_intro", label: "Présentation", type: "textarea" },
      { key: "vip_benefits", label: "Avantages", type: "textarea", help: "Un avantage par ligne." },
    ],
  },
}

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
  // Arrivée depuis la recherche : le réglage demandé est amené à l'écran et mis en évidence
  const focused = useContext(FocusField) === field.key
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focused) box.current?.scrollIntoView({ block: "center" })
  }, [focused])
  const control = () => {
    switch (field.type) {
      case "color":
        return (
          <span className="ad-color">
            <input
              type="color"
              aria-label={field.label}
              value={/^#[0-9a-f]{6}$/i.test(text) ? text : "#f3ece2"}
              onChange={(e) => onChange(e.target.value.toUpperCase())}
            />
            <input value={text} placeholder="Automatique" onChange={(e) => onChange(e.target.value || null)} />
          </span>
        )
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
      case "video":
        return (
          <div className="adm-image">
            {text && (field.type === "video" ? <video src={text} controls muted playsInline /> : <img src={text} alt="" />)}
            <span className="ad-file">
              {uploading
                ? "Envoi en cours…"
                : `${text ? "Changer" : "Choisir"} ${field.type === "video" ? "le film" : "la photo"}`}
            <input
              type="file"
              aria-label={field.label}
              accept={field.type === "video" ? "video/mp4,video/*" : "image/*"}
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
            </span>
            {text && (
              <button type="button" className="adm-link" onClick={() => onChange(null)}>
                Retirer
              </button>
            )}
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
      <div ref={box} className={focused ? "ad-target" : undefined}>
        <Switch checked={Boolean(value)} label={field.label} help={field.help} onChange={onChange} />
      </div>
    )
  }
  return (
    <div ref={box} className={focused ? "ad-target" : undefined}>
    <label className="adm-field">
      <span>
        {field.label}
        {field.required && <i> obligatoire</i>}
      </span>
      {control()}
      {field.key === "body" && (
        <span className="adm-insert">
          <small>{uploading ? "Envoi de la photo…" : "Insérer une photo à la fin du texte :"}</small>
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
                const url = await adminUpload(file)
                onChange(`${text.trim()}\n\n![](${url})\n\n`)
                e.target.value = ""
              } catch (err) {
                setError(err instanceof Error ? err.message : "Envoi impossible.")
              } finally {
                setUploading(false)
              }
            }}
          />
          {error && <small className="adm-error">{error}</small>}
        </span>
      )}
      {field.help && <small>{field.help}</small>}
    </label>
    </div>
  )
}

// Relie la flèche « Retour » de l'en-tête à la fermeture de la fiche ouverte
function useSheet(close?: () => void) {
  const latest = useRef(close)
  latest.current = close
  const open = Boolean(close)
  useEffect(() => {
    if (!open) return
    window.scrollTo(0, 0)
    const handler = () => latest.current?.()
    closeSheet.current = handler
    return () => {
      if (closeSheet.current === handler) closeSheet.current = null
    }
  }, [open])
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
  const dirty = fields.some((f) => (row[f.key] ?? "") !== (initial[f.key] ?? ""))
  useEffect(() => {
    unsaved.current = dirty
    return () => {
      unsaved.current = false
    }
  }, [dirty])
  useSheet(onCancel)
  const wanted = useContext(FocusField)
  const main = fields.filter((f) => !f.advanced)
  const advanced = fields.filter((f) => f.advanced)
  const input = (field: Field) => (
    <FieldInput
      key={field.key}
      field={field}
      value={row[field.key]}
      onChange={(value) => {
        setSaved(false)
        setRow((r) => ({ ...r, [field.key]: value }))
      }}
    />
  )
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
      {main.map((field) => [field.group && <h3 key={`h-${field.key}`}>{field.group}</h3>, input(field)])}
      {advanced.length > 0 && (
        <details className="ad-more" open={advanced.some((f) => f.key === wanted) || undefined}>
          <summary>Options avancées</summary>
          {advanced.map(input)}
        </details>
      )}
      {error && (
        <p className="adm-error" role="alert">
          {error}
        </p>
      )}
      {saved && !error && !onCancel && <p className="adm-ok">Enregistré.</p>}
      <div className={dirty ? "adm-actions ad-save is-on" : "adm-actions ad-save"}>
        <button className="adm-primary" disabled={busy || (!dirty && Boolean(initial.id))}>
          {busy ? "Enregistrement…" : !dirty && initial.id ? "Aucun changement" : saveLabel}
        </button>
        {onCancel && (
          <button type="button" className="adm-secondary" onClick={() => leaveForm() && onCancel()}>
            Annuler
          </button>
        )}
      </div>
      {onDelete && (
        <button
          type="button"
          className="adm-danger ad-delete"
          disabled={busy}
          onClick={() => {
            if (window.confirm("Supprimer définitivement cet élément ?")) void run(onDelete)
          }}
        >
          Supprimer
        </button>
      )}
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
  const [query, setQuery] = useState("")
  const [sorting, setSorting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const [toast, setToast] = useState<{ text: string; undo?: () => Promise<void> } | null>(null)
  if (editing) {
    return (
      <div className="adm-panel">
        <h2>{editing.id ? section.summary(editing) : `Ajouter ${section.singular}`}</h2>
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
  const ordered = [...(rows ?? [])].sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
  const wanted = query.trim().toLowerCase()
  const shown = wanted ? ordered.filter((r) => `${section.summary(r)} ${section.detail?.(r) ?? ""}`.toLowerCase().includes(wanted)) : ordered
  const act = async (action: () => Promise<void>, done: string, undo?: () => Promise<void>) => {
    setBusy(true)
    setFail(null)
    try {
      await action()
      await reload()
      setToast({ text: done, undo })
    } catch (err) {
      setFail(err instanceof Error ? err.message : "L’enregistrement a échoué.")
    } finally {
      setBusy(false)
    }
  }
  const show = (row: Row, on: boolean) => adminPatch(section.table, String(row.id), { published: on })
  const move = (from: number, to: number) => {
    const next = [...ordered]
    next.splice(to, 0, ...next.splice(from, 1))
    void act(async () => {
      for (const [i, row] of next.entries()) if (Number(row.position ?? -1) !== i) await adminPatch(section.table, String(row.id), { position: i })
    }, "Nouvel ordre enregistré.")
  }
  const sortable = section.fields.some((f) => f.key === "position") && ordered.length > 1
  return (
    <>
      <div className="adm-head">
        <p>{section.intro}</p>
        <div className="adm-actions">
          <button className="adm-primary" onClick={() => setEditing({ ...section.defaults })}>
            Ajouter {section.singular}
          </button>
          {sortable && (
            <button className="adm-secondary" aria-pressed={sorting} onClick={() => setSorting(!sorting)}>
              {sorting ? "Terminé" : "Changer l’ordre"}
            </button>
          )}
        </div>
      </div>
      {error && <p className="adm-error">{error}</p>}
      {fail && <p className="adm-error">{fail}</p>}
      {ordered.length > 7 && !sorting && (
        <input className="ad-filter" type="search" placeholder="Chercher dans la liste" aria-label="Chercher dans la liste" value={query} onChange={(e) => setQuery(e.target.value)} />
      )}
      <div className="ad-list ad-rows">
        {rows?.length === 0 && <p className="adm-empty">Rien pour le moment. Commencez par ajouter {section.singular}.</p>}
        {rows && rows.length > 0 && shown.length === 0 && <p className="adm-empty">Aucun résultat pour « {query} ».</p>}
        {(sorting ? ordered : shown).map((row, i) => (
          <div key={String(row.id)} className={row.published ? "ad-item" : "ad-item is-off"}>
            <button type="button" onClick={() => setEditing(row)}>
              {typeof row.image === "string" && row.image && <img src={row.image} alt="" loading="lazy" />}
              <span>
                <b>{section.summary(row)}</b>
                <small>{[section.detail?.(row), !row.published && "masqué"].filter(Boolean).join(" · ")}</small>
              </span>
            </button>
            {sorting ? (
              <span className="ad-order">
                <button type="button" aria-label={`Monter ${section.summary(row)}`} disabled={busy || i === 0} onClick={() => move(i, i - 1)}>
                  ↑
                </button>
                <button type="button" aria-label={`Descendre ${section.summary(row)}`} disabled={busy || i === ordered.length - 1} onClick={() => move(i, i + 1)}>
                  ↓
                </button>
              </span>
            ) : (
              <label className="ad-switch is-bare">
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={`${section.summary(row)} visible dans l’app`}
                  checked={Boolean(row.published)}
                  disabled={busy}
                  onChange={(e) => {
                    const on = e.target.checked
                    void act(
                      () => show(row, on),
                      on ? "Visible dans l’app." : "Masqué dans l’app.",
                      () => show(row, !on),
                    )
                  }}
                />
                <i aria-hidden="true" />
              </label>
            )}
          </div>
        ))}
      </div>
      {toast && (
        <Toast
          text={toast.text}
          onClose={() => setToast(null)}
          onUndo={
            toast.undo &&
            (() => {
              const undo = toast.undo!
              void act(undo, "Changement annulé.")
            })
          }
        />
      )}
    </>
  )
}

const weekDays = [
  [1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Jeu"], [5, "Ven"], [6, "Sam"], [0, "Dim"],
] as const

// Toute une période en une fois : jours, horaires et places
function SlotSeries({
  experiences,
  onDone,
  onCancel,
}: {
  experiences: { value: string; label: string }[]
  onDone: (count: number) => Promise<void>
  onCancel: () => void
}) {
  const today = new Date().toISOString().slice(0, 10)
  const [experience, setExperience] = useState(experiences[0]?.value ?? "")
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5, 6])
  const [times, setTimes] = useState("10:00, 14:00, 16:30")
  const [capacity, setCapacity] = useState(4)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const hours = times.split(/[,;\s]+/).filter(Boolean)
  const planned: string[] = []
  const invalid = hours.some((t) => !/^([01]?\d|2[0-3])[:h]([0-5]\d)$/.test(t))
  if (!invalid && from && to) {
    for (const day = new Date(`${from}T12:00`); day <= new Date(`${to}T12:00`); day.setDate(day.getDate() + 1)) {
      if (!days.includes(day.getDay())) continue
      for (const time of hours) {
        const [h, m] = time.split(/[:h]/).map(Number)
        const start = new Date(day)
        start.setHours(h, m, 0, 0)
        if (start.getTime() > Date.now()) planned.push(start.toISOString())
      }
    }
  }
  return (
    <form
      className="adm-panel adm-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (planned.length === 0 || planned.length > 500) {
          setError(planned.length ? "500 créneaux au maximum en une fois." : "Aucun créneau à venir avec ces choix.")
          return
        }
        setBusy(true)
        setError(null)
        try {
          await adminInsertMany(
            "slots",
            planned.map((starts_at) => ({ experience_id: experience, starts_at, capacity, closed: false })),
          )
          await onDone(planned.length)
        } catch (err) {
          setError(err instanceof Error ? err.message : "L’ajout a échoué.")
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2>Ajouter des dates</h2>
      <label className="adm-field">
        <span>Expérience</span>
        <select value={experience} onChange={(e) => setExperience(e.target.value)}>
          {experiences.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="adm-field">
        <span>Du</span>
        <input type="date" required min={today} value={from} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <label className="adm-field">
        <span>Au</span>
        <input type="date" required min={from} value={to} onChange={(e) => setTo(e.target.value)} />
      </label>
      <div className="adm-field">
        <span>Jours</span>
        <div className="adm-days">
          {weekDays.map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={days.includes(value) ? "is-on" : ""}
              aria-pressed={days.includes(value)}
              onClick={() => setDays((d) => (d.includes(value) ? d.filter((x) => x !== value) : [...d, value]))}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <label className="adm-field">
        <span>Horaires</span>
        <input required value={times} onChange={(e) => setTimes(e.target.value)} />
        <small>Séparés par des virgules, par exemple : 10:00, 14:00, 16:30</small>
      </label>
      <label className="adm-field">
        <span>Places par créneau</span>
        <input type="number" min="1" required value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} />
      </label>
      <p className={invalid ? "adm-error" : "adm-intro"}>
        {invalid ? "Un horaire n’est pas valide." : `${planned.length} créneau${planned.length > 1 ? "x" : ""} à créer.`}
      </p>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-actions">
        <button className="adm-primary" disabled={busy || invalid}>
          {busy ? "Ajout…" : "Créer les créneaux"}
        </button>
        <button type="button" className="adm-secondary" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  )
}

function Slots({ open }: { open: (tab: string) => void }) {
  const experiences = useRows<Experience>("experiences")
  const slots = useRows<Slot>("slots")
  const bookings = useRows<Booking>("bookings")
  const options = (experiences.rows ?? []).map((e) => ({ value: e.id, label: e.title }))
  const [editing, setEditing] = useState<Row | null>(null)
  const [series, setSeries] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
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
  if (experiences.rows && options.length === 0) {
    return (
      <div className="adm-panel adm-first-step">
        <h2>D’abord une expérience</h2>
        <p>Un créneau appartient à une expérience : créez-en une, puis revenez ici pour ouvrir ses dates.</p>
        <div className="adm-actions">
          <button className="adm-primary" onClick={() => open("Expériences")}>
            Créer une expérience
          </button>
        </div>
      </div>
    )
  }
  if (series) {
    return (
      <SlotSeries
        experiences={options}
        onCancel={() => setSeries(false)}
        onDone={async (count) => {
          await slots.reload()
          setSeries(false)
          setMessage(`${count} créneau${count > 1 ? "x" : ""} ajouté${count > 1 ? "s" : ""}.`)
        }}
      />
    )
  }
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
        <p>Les dates et horaires que vos clients peuvent réserver.</p>
        <div className="adm-actions">
          <button className="adm-primary" onClick={() => setSeries(true)}>
            Ajouter des dates
          </button>
          <button
            className="adm-secondary"
            onClick={() => setEditing({ experience_id: options[0]?.value, capacity: 1, closed: false })}
          >
            Un seul créneau
          </button>
        </div>
      </div>
      {message && <p className="adm-ok">{message}</p>}
      {slots.error && <p className="adm-error">{slots.error}</p>}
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
  en_attente: "À valider",
  confirmee: "Confirmée",
  honoree: "Réalisée",
  absent: "Absent",
  annulee: "Annulée",
}

const sourceLabels = { app: "App", telephone: "Téléphone", boutique: "Boutique" }

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("fr-CA")
const startOfWeek = (d: Date) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return x
}

function NewBooking({
  slots,
  title,
  onDone,
  onCancel,
}: {
  slots: Slot[]
  title: (id: string) => string
  onDone: (code: string) => Promise<void>
  onCancel: () => void
}) {
  const upcoming = slots
    .filter((s) => s.starts_at > new Date(Date.now() - 3600000).toISOString())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const [slotId, setSlotId] = useState(upcoming[0]?.id ?? "")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [participants, setParticipants] = useState(1)
  const [note, setNote] = useState("")
  const [source, setSource] = useState<"telephone" | "boutique">("telephone")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="adm-panel adm-form"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError(null)
        try {
          await onDone(await adminCreateBooking({ slotId, name, email, phone, participants, note, source }))
        } catch (err) {
          setError(err instanceof Error ? err.message : "La réservation a échoué.")
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2>Nouveau rendez-vous</h2>
      <label className="adm-field">
        <span>Créneau</span>
        <select required value={slotId} onChange={(e) => setSlotId(e.target.value)}>
          {upcoming.map((s) => (
            <option key={s.id} value={s.id}>
              {dateTime(s.starts_at)} · {title(s.experience_id)}
            </option>
          ))}
        </select>
      </label>
      <label className="adm-field">
        <span>Pris</span>
        <select value={source} onChange={(e) => setSource(e.target.value as "telephone" | "boutique")}>
          <option value="telephone">Par téléphone</option>
          <option value="boutique">En boutique</option>
        </select>
      </label>
      <label className="adm-field">
        <span>Nom du client</span>
        <input required value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="adm-field">
        <span>Téléphone</span>
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      <label className="adm-field">
        <span>E-mail (facultatif)</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <small>S’il a un compte avec cet e-mail, le rendez-vous apparaît dans son app.</small>
      </label>
      <label className="adm-field">
        <span>Nombre de personnes</span>
        <input type="number" min="1" required value={participants} onChange={(e) => setParticipants(Number(e.target.value))} />
      </label>
      <label className="adm-field">
        <span>Note interne (facultatif)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-actions">
        <button className="adm-primary" disabled={busy || !slotId}>
          {busy ? "Enregistrement…" : "Enregistrer le rendez-vous"}
        </button>
        <button type="button" className="adm-secondary" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  )
}

function Bookings() {
  const bookings = useRows<Booking>("bookings")
  const slots = useRows<Slot>("slots")
  const experiences = useRows<Experience>("experiences")
  const [view, setView] = useState<"jour" | "semaine" | "liste">("jour")
  const [day, setDay] = useState(() => new Date())
  const [experienceFilter, setExperienceFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")
  const [creating, setCreating] = useState(false)
  const [moving, setMoving] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const slotOf = (b: Booking) => slots.rows?.find((s) => s.id === b.slot_id)
  const title = (id: string) => experiences.rows?.find((e) => e.id === id)?.title ?? "Expérience supprimée"
  const reload = async () => {
    await Promise.all([bookings.reload(), slots.reload()])
  }
  const shift = (step: number) =>
    setDay((d) => {
      const x = new Date(d)
      x.setDate(x.getDate() + step * (view === "semaine" ? 7 : 1))
      return x
    })
  const weekStart = startOfWeek(day)
  const weekDaysList = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart)
    d.setDate(d.getDate() + i)
    return d
  })
  const visible = [...(bookings.rows ?? [])]
    .filter((b) => {
      const slot = slotOf(b)
      if (!slot) return false
      if (experienceFilter && slot.experience_id !== experienceFilter) return false
      if (statusFilter && b.status !== statusFilter) return false
      if (view === "jour") return dayKey(slot.starts_at) === dayKey(day.toISOString())
      if (view === "semaine") return weekDaysList.some((d) => dayKey(d.toISOString()) === dayKey(slot.starts_at))
      return true
    })
    .sort((a, b) => (slotOf(a)?.starts_at ?? "").localeCompare(slotOf(b)?.starts_at ?? ""))
  const setStatus = async (booking: Booking, status: Booking["status"]) => {
    setError(null)
    try {
      await adminSave("bookings", { id: booking.id, status })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Le statut n’a pas été enregistré.")
    }
  }
  if (creating) {
    return (
      <NewBooking
        slots={slots.rows ?? []}
        title={title}
        onCancel={() => setCreating(false)}
        onDone={async (code) => {
          await reload()
          setCreating(false)
          setMessage(`Rendez-vous ${code} enregistré.`)
        }}
      />
    )
  }
  const row = (b: Booking) => {
    const slot = slotOf(b)!
    const sameExperience = (slots.rows ?? [])
      .filter((s) => s.experience_id === slot.experience_id && s.id !== slot.id && s.starts_at > new Date().toISOString())
      .sort((x, y) => x.starts_at.localeCompare(y.starts_at))
    return (
      <article key={b.id} className={`adm-booking is-${b.status}`}>
        <div className="adm-booking-time">
          <b>{new Date(slot.starts_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</b>
          {view !== "jour" && <small>{new Date(slot.starts_at).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}</small>}
        </div>
        <div className="adm-booking-main">
          <b>
            {b.name} · {b.participants} pers.
          </b>
          <small>
            {title(slot.experience_id)} · {b.code} · {sourceLabels[b.source ?? "app"]}
          </small>
          <small>
            {b.email && <a href={`mailto:${b.email}`}>{b.email}</a>}
            {b.email && b.phone && " · "}
            {b.phone && <a href={`tel:${b.phone}`}>{b.phone}</a>}
          </small>
          {b.note && <small>Note : {b.note}</small>}
          {moving === b.id && (
            <select
              aria-label="Nouveau créneau"
              defaultValue=""
              onChange={async (e) => {
                if (!e.target.value) return
                setError(null)
                try {
                  await adminMoveBooking(b.id, e.target.value)
                  await reload()
                  setMoving(null)
                  setMessage("Rendez-vous déplacé. Le client est prévenu dans l’app.")
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Le déplacement a échoué.")
                }
              }}
            >
              <option value="">Choisir le nouveau créneau</option>
              {sameExperience.map((s) => (
                <option key={s.id} value={s.id}>
                  {dateTime(s.starts_at)}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="adm-booking-side">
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
          {(b.status === "confirmee" || b.status === "en_attente") && (
            <button className="adm-link" onClick={() => setMoving(moving === b.id ? null : b.id)}>
              {moving === b.id ? "Fermer" : "Déplacer"}
            </button>
          )}
        </div>
      </article>
    )
  }
  const pending = (bookings.rows ?? []).filter((b) => b.status === "en_attente").length
  return (
    <>
      <div className="adm-head">
        <p>
          L’agenda des rendez-vous.{pending > 0 && <b> {pending} demande{pending > 1 ? "s" : ""} à valider.</b>}
        </p>
        <button className="adm-primary" onClick={() => setCreating(true)}>
          Nouveau rendez-vous
        </button>
      </div>
      {message && <p className="adm-ok">{message}</p>}
      {(error || bookings.error) && <p className="adm-error">{error ?? bookings.error}</p>}
      <div className="adm-panel adm-agenda-bar">
        <div className="adm-views">
          {(["jour", "semaine", "liste"] as const).map((v) => (
            <button key={v} className={view === v ? "is-on" : ""} onClick={() => setView(v)}>
              {v === "jour" ? "Jour" : v === "semaine" ? "Semaine" : "Liste"}
            </button>
          ))}
        </div>
        {view !== "liste" && (
          <div className="adm-date-nav">
            <button aria-label="Précédent" onClick={() => shift(-1)}>
              ‹
            </button>
            <b>
              {view === "jour"
                ? day.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })
                : `Semaine du ${weekStart.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`}
            </b>
            <button aria-label="Suivant" onClick={() => shift(1)}>
              ›
            </button>
            <button className="adm-link" onClick={() => setDay(new Date())}>
              Aujourd’hui
            </button>
          </div>
        )}
        <div className="adm-filters">
          <select aria-label="Expérience" value={experienceFilter} onChange={(e) => setExperienceFilter(e.target.value)}>
            <option value="">Toutes les expériences</option>
            {(experiences.rows ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
          <select aria-label="Statut" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Tous les statuts</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {view === "semaine" ? (
        weekDaysList.map((d) => {
          const list = visible.filter((b) => dayKey(slotOf(b)!.starts_at) === dayKey(d.toISOString()))
          return (
            <section key={d.toISOString()} className="adm-panel adm-agenda-day">
              <h2>{d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</h2>
              {list.length === 0 ? <p className="adm-empty">Aucun rendez-vous.</p> : list.map(row)}
            </section>
          )
        })
      ) : (
        <div className="adm-panel adm-agenda-day">
          {visible.length === 0 ? <p className="adm-empty">Aucun rendez-vous.</p> : visible.map(row)}
        </div>
      )}
    </>
  )
}

function StockAlerts() {
  useCatalogueVersion()
  const alerts = useRows<{ user_id: string; handle: string; title: string | null; created_at: string }>("stock_alerts")
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const groups = [...new Set((alerts.rows ?? []).map((a) => a.handle))].map((handle) => {
    const rows = (alerts.rows ?? []).filter((a) => a.handle === handle)
    const product = productByHandle.get(handle)
    return { handle, count: rows.length, title: product?.name ?? rows[0].title ?? handle, back: Boolean(product?.available) }
  })
  groups.sort((a, b) => Number(b.back) - Number(a.back) || b.count - a.count)
  return (
    <>
      <p className="adm-intro">
        Les clients qui attendent le retour d’un parfum épuisé. Quand il revient en stock dans Shopify, prévenez-les : ils
        reçoivent une notification qui ouvre le parfum, puis l’alerte se ferme.
      </p>
      {message && <p className="adm-ok">{message}</p>}
      {(error || alerts.error) && <p className="adm-error">{error ?? alerts.error}</p>}
      <div className="adm-panel adm-list">
        {groups.length === 0 && <p className="adm-empty">Aucune alerte pour le moment.</p>}
        {groups.map((g) => (
          <div key={g.handle} className="adm-row">
            <span>
              <b>{g.title}</b>
              <small>
                {g.count} client{g.count > 1 ? "s" : ""} en attente · {g.back ? "de nouveau en stock" : "toujours épuisé"}
              </small>
            </span>
            <div className="adm-actions">
              <button
                className={g.back ? "adm-primary" : "adm-secondary"}
                disabled={busy !== null}
                onClick={async () => {
                  if (!g.back && !window.confirm("Ce parfum semble encore épuisé. Prévenir quand même ?")) return
                  setBusy(g.handle)
                  setError(null)
                  try {
                    const n = await adminNotifyRestock(g.handle)
                    setMessage(`${n} client${n > 1 ? "s" : ""} prévenu${n > 1 ? "s" : ""}.`)
                    await alerts.reload()
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "L’envoi a échoué.")
                  } finally {
                    setBusy(null)
                  }
                }}
              >
                {busy === g.handle ? "Envoi…" : "Prévenir"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

function Alerts() {
  const alerts = useRows<LaunchAlert & { user_id: string | null }>("launch_alerts")
  const launches = useRows<Launch>("launches")
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const list = alerts.rows ?? []
  const launchIds = [...new Set(list.map((a) => a.launch_id))]
  const notify = async (launchId: string, count: number) => {
    if (!window.confirm(`Envoyer une notification à ${count} client${count > 1 ? "s" : ""} ?`)) return
    setBusy(launchId)
    setMessage(null)
    setError(null)
    try {
      const sent = await adminNotifyLaunch(launchId)
      setMessage(`${sent} client${sent > 1 ? "s" : ""} prévenu${sent > 1 ? "s" : ""}.`)
      await alerts.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : "L’envoi a échoué.")
    } finally {
      setBusy(null)
    }
  }
  return (
    <>
      <p className="adm-intro">
        Quand une sortie arrive, prévenez les clients qui l’ont demandé : chacun reçoit une seule notification, puis sa
        demande disparaît de cette liste.
      </p>
      {message && <p className="adm-ok">{message}</p>}
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-panel adm-list">
        {launchIds.length === 0 && <p className="adm-empty">Aucune demande pour le moment.</p>}
        {launchIds.map((launchId) => {
          const requests = list.filter((a) => a.launch_id === launchId && a.user_id)
          const withoutAccount = list.filter((a) => a.launch_id === launchId && !a.user_id).length
          return (
            <div key={launchId} className="adm-row">
              <span>
                <b>{launches.rows?.find((l) => l.id === launchId)?.title}</b>
                <small>
                  {requests.length} client{requests.length > 1 ? "s" : ""} à prévenir
                  {withoutAccount > 0 && ` · ${withoutAccount} demande${withoutAccount > 1 ? "s" : ""} sans compte, en attente de l’envoi par e-mail`}
                </small>
              </span>
              {requests.length > 0 && (
                <div className="adm-actions">
                  <button
                    className="adm-primary"
                    disabled={busy !== null}
                    onClick={() => void notify(launchId, requests.length)}
                  >
                    {busy === launchId ? "Envoi…" : "Prévenir"}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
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

function Orders({ onPrepare }: { onPrepare: () => void }) {
  const { rows, error, reload } = useRows<Checkout>("checkouts")
  const [open, setOpen] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [tracking, setTracking] = useState<Record<string, string>>({})
  const [shippingId, setShippingId] = useState<string | null>(null)
  const [shipped, setShipped] = useState<string | null>(null)
  // Numéro de suivi : la commande passe en « Expédiée » et le client reçoit le lien par e-mail
  const ship = async (order: Checkout) => {
    const number = (tracking[order.id] ?? order.tracking_number ?? "").replace(/\s+/g, "").toUpperCase()
    if (!number) return
    setSaveError(null)
    setShipped(null)
    setShippingId(order.id)
    try {
      await adminSave("checkouts", { id: order.id, tracking_number: number })
      try {
        await invokeFunction("notify", { action: "shipped", checkoutId: order.id })
        setShipped(`Numéro envoyé à ${order.email}.`)
      } catch (err) {
        setSaveError(
          `Numéro enregistré, mais l’e-mail n’est pas parti : ${err instanceof Error ? err.message : "réessayez."}`,
        )
      }
      await reload()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Le numéro de suivi n’a pas été enregistré.")
    } finally {
      setShippingId(null)
    }
  }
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
        Le détail de chaque commande, les annulations et les numéros de suivi. Pour faire avancer une commande, ouvrez
        « Préparation » : les articles s’y cochent un par un et le client est prévenu à chaque étape.
      </p>
      {error && <p className="adm-error">{error}</p>}
      {saveError && <p className="adm-error">{saveError}</p>}
      {shipped && <p className="adm-ok">{shipped}</p>}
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
                <em className={order.order_status === "annulee" ? "" : "is-on"}>
                  {shipping.pickup && order.order_status === "expediee"
                    ? "Prête à retirer"
                    : shipping.pickup && order.order_status === "livree"
                      ? "Retirée"
                      : orderStatusLabels[order.order_status ?? "confirmee"]}
                </em>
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
                  {order.order_status !== "annulee" && (
                    <div className="adm-actions">
                      {order.order_status !== "livree" && (
                        <button className="adm-primary" onClick={onPrepare}>
                          Préparer
                        </button>
                      )}
                      <button
                        className="adm-secondary"
                        onClick={() => {
                          if (window.confirm(`Annuler la commande ${order.order_code} ? Le client est prévenu. Le remboursement se fait dans Stripe.`)) {
                            void change(order, "annulee")
                          }
                        }}
                      >
                        Annuler la commande
                      </button>
                    </div>
                  )}
                  {!shipping.pickup && (order.order_status === "expediee" || order.order_status === "livree") && (
                    <form
                      className="adm-tracking"
                      onSubmit={(e) => {
                        e.preventDefault()
                        void ship(order)
                      }}
                    >
                      <input
                        aria-label={`Numéro de suivi de la commande ${order.order_code}`}
                        placeholder="Numéro de suivi Colissimo"
                        autoCapitalize="characters"
                        autoCorrect="off"
                        value={tracking[order.id] ?? order.tracking_number ?? ""}
                        onChange={(e) => setTracking({ ...tracking, [order.id]: e.target.value })}
                      />
                      <button
                        className="adm-primary"
                        disabled={
                          shippingId === order.id ||
                          !(tracking[order.id] ?? order.tracking_number ?? "").trim() ||
                          (tracking[order.id] ?? order.tracking_number) === order.tracking_number
                        }
                      >
                        {shippingId === order.id ? "Envoi…" : order.tracking_number ? "Corriger" : "Envoyer"}
                      </button>
                    </form>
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

// Nouveaux codes : 4 groupes de 4 caractères. Les premières cartes commençaient par « VC ».
const formatGiftCode = (code: string) =>
  /^VC[0-9A-F]{16}$/.test(code)
    ? `VC-${(code.slice(2).match(/.{1,4}/g) ?? []).join("-")}`
    : (code.match(/.{1,4}/g) ?? []).join("-")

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

const cleanCode = (code: string) => code.toUpperCase().replace(/[^0-9A-Z]/g, "")

// Ce que Vanora doit savoir d'un coup d'œil au comptoir
function cardVerdict(card: AdminGiftCard) {
  if (card.status !== "active") return { label: "Désactivée", tone: "is-bad", usable: false }
  if (card.expires_at && card.expires_at <= new Date().toISOString()) {
    return { label: "Expirée", tone: "is-bad", usable: false }
  }
  if (card.balance_cents === 0) return { label: "Entièrement utilisée", tone: "is-bad", usable: false }
  if (card.balance_cents < card.initial_cents) {
    return { label: "Déjà utilisée en partie", tone: "is-warn", usable: true }
  }
  return { label: "Jamais utilisée", tone: "is-good", usable: true }
}

function GiftCardCheck({
  cards,
  movements,
  orders,
  onChange,
}: {
  cards: AdminGiftCard[]
  movements: GiftCardMovement[]
  orders: Checkout[]
  onChange: () => Promise<void>
}) {
  const [code, setCode] = useState("")
  const [checked, setChecked] = useState<string | null>(null)
  const [amount, setAmount] = useState("")
  const [state, setState] = useState<{ ok?: string; error?: string; busy?: boolean }>({})
  const card = checked ? cards.find((c) => c.code === checked) : undefined
  const verdict = card && cardVerdict(card)
  const history = card
    ? movements.filter((m) => m.gift_card_id === card.id).sort((a, b) => b.created_at.localeCompare(a.created_at))
    : []
  return (
    <div className="adm-panel adm-form adm-gift-check">
      <h2>Vérifier une carte</h2>
      <form
        className="adm-gift-check-row"
        onSubmit={(e) => {
          e.preventDefault()
          setState({})
          setAmount("")
          setChecked(cleanCode(code))
        }}
      >
        <input
          aria-label="Code de la carte"
          placeholder="XXXX-XXXX-XXXX-XXXX"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          value={code}
          onChange={(e) => {
            setCode(e.target.value)
            setChecked(null)
          }}
        />
        <button className="adm-primary">Vérifier</button>
      </form>
      {checked && !card && <p className="adm-gift-verdict is-bad">Aucune carte ne porte ce code.</p>}
      {card && verdict && (
        <>
          <p className={`adm-gift-verdict ${verdict.tone}`}>
            <b>{verdict.label}</b>
            <span>
              Solde {euros(card.balance_cents)} sur {euros(card.initial_cents)}
              {card.expires_at && ` · valable jusqu’au ${dateTime(card.expires_at)}`}
            </span>
          </p>
          <p>
            {history.map((m) => {
              const order = m.checkout_id ? orders.find((o) => o.id === m.checkout_id)?.order_code : null
              return (
                <span key={m.id}>
                  {dateTime(m.created_at)} · {movementLabels[m.kind]} · {signedEuros(m.amount_cents)}
                  {order && ` · commande ${order}`}
                  {m.note && ` · ${m.note}`}
                  <br />
                </span>
              )
            })}
          </p>
          {verdict.usable && (
            <form
              className="adm-gift-check-row"
              onSubmit={async (e) => {
                e.preventDefault()
                const cents = Math.round(Number(amount.replace(",", ".")) * 100)
                if (!(cents > 0) || cents > card.balance_cents) {
                  setState({ error: `Indiquez un montant entre 0,01 € et ${euros(card.balance_cents)}.` })
                  return
                }
                setState({ busy: true })
                try {
                  await adminAdjustGiftCard(card.id, -cents, "Utilisée en boutique")
                  await onChange()
                  setAmount("")
                  setState({ ok: `${euros(cents)} débités de la carte.` })
                } catch (err) {
                  setState({ error: err instanceof Error ? err.message : "Le débit a échoué." })
                }
              }}
            >
              <input
                aria-label="Montant utilisé en boutique"
                inputMode="decimal"
                placeholder="Montant utilisé (€)"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <button className="adm-secondary" disabled={state.busy}>
                Débiter
              </button>
            </form>
          )}
          {state.ok && <p className="adm-ok">{state.ok}</p>}
          {state.error && <p className="adm-error">{state.error}</p>}
        </>
      )}
    </div>
  )
}

function GiftCards() {
  const { rows, error, reload } = useRows<AdminGiftCard>("gift_cards")
  const movements = useRows<GiftCardMovement>("gift_card_movements")
  const orders = useRows<Checkout>("checkouts")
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
        La vente se règle dans « Vente de cartes ».
      </p>
      {error && <p className="adm-error">{error}</p>}
      {actionError && <p className="adm-error">{actionError}</p>}
      <GiftCardCheck
        cards={rows ?? []}
        movements={movements.rows ?? []}
        orders={orders.rows ?? []}
        onChange={refresh}
      />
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
              <em className={cardVerdict(card).usable ? "is-on" : ""}>{cardVerdict(card).label}</em>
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
      // QR temporaire du Cercle V2 : il renvoie le numéro de carte s'il a moins de cinq minutes
      let code = value.trim()
      if (/^VC-/i.test(code) && supabase) {
        const { data, error: passError } = await supabase.rpc("admin_cercle_pass", { p_token: code })
        if (passError) throw new Error(passError.message.includes("QR_EXPIRE") ? "QR code expiré : demandez au client de rouvrir sa carte." : "QR code non reconnu.")
        code = data as string
      }
      setMember(await adminFindMember(code))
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

function EmailTest() {
  const [state, setState] = useState<{ busy?: boolean; ok?: string; error?: string }>({})
  return (
    <div className="adm-panel adm-form">
      <h2>E-mails</h2>
      <p className="adm-intro">
        Les cartes cadeaux et le mot de passe oublié partent par e-mail depuis contact@vanora-parfums.com. Ce bouton
        envoie un message de test à l’e-mail de contact enregistré ci-dessus.
      </p>
      {state.ok && <p className="adm-ok">{state.ok}</p>}
      {state.error && <p className="adm-error">{state.error}</p>}
      <div className="adm-actions">
        <button
          type="button"
          className="adm-secondary"
          disabled={state.busy}
          onClick={async () => {
            setState({ busy: true })
            try {
              const { to } = await invokeFunction<{ to: string }>("notify", {})
              setState({ ok: `Envoyé à ${to}. Regardez la boîte de réception, et les indésirables.` })
            } catch (err) {
              setState({ error: err instanceof Error ? err.message : "L’envoi a échoué." })
            }
          }}
        >
          {state.busy ? "Envoi…" : "Envoyer un e-mail de test"}
        </button>
      </div>
    </div>
  )
}

// Indique si les certificats Apple et Google sont installés sur le serveur
function WalletStatus() {
  const [state, setState] = useState<
    { apple: boolean; appleError: string | null; google: boolean; cards: number } | { error: string } | null
  >(null)
  useEffect(() => {
    if (demoMode) return
    invokeFunction<{ apple: boolean; appleError: string | null; google: boolean; cards: number }>("wallet/status", {})
      .then(setState)
      .catch((e) => setState({ error: e instanceof Error ? e.message : "État indisponible." }))
  }, [])
  return (
    <div className="adm-panel adm-form">
      <h2>État des cartes</h2>
      {!state && <p className="adm-intro">{demoMode ? "État réel masqué en démonstration." : "Vérification…"}</p>}
      {state && "error" in state && (
        <p className="adm-error">La fonction serveur « wallet » ne répond pas : {state.error}</p>
      )}
      {state && !("error" in state) && (
        <>
          <p className={state.apple ? "adm-ok" : "adm-error"}>
            Apple Wallet :{" "}
            {state.apple
              ? "prêt."
              : state.appleError
                ? `certificat refusé (${state.appleError}).`
                : "certificat Apple pas encore installé."}
          </p>
          <p className={state.google ? "adm-ok" : "adm-error"}>
            Google Wallet : {state.google ? "prêt." : "compte Google pas encore installé."}
          </p>
          <p className="adm-intro">
            {state.cards} carte{state.cards > 1 ? "s" : ""} créée{state.cards > 1 ? "s" : ""} par vos clients.
          </p>
        </>
      )}
    </div>
  )
}

// Une page d'interrupteurs s'enregistre à chaque geste, avec retour en arrière
function InstantSwitches({ fields, row, reload }: { fields: Field[]; row: Row; reload: () => Promise<void> }) {
  const [pending, setPending] = useState<Row>({})
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const wanted = useContext(FocusField)
  const target = useRef<HTMLDivElement>(null)
  useEffect(() => target.current?.scrollIntoView({ block: "center" }), [])
  const set = async (field: Field, on: boolean, undoable = true) => {
    setPending((p) => ({ ...p, [field.key]: on }))
    setError(null)
    try {
      await adminSave("settings", { id: 1, [field.key]: on })
      await reload()
      setToast({ text: `${field.label} : ${on ? "activé" : "désactivé"}`, undo: undoable ? () => void set(field, !on, false) : undefined })
    } catch (err) {
      setError(err instanceof Error ? err.message : "L’enregistrement a échoué.")
    } finally {
      setPending(({ [field.key]: _done, ...rest }) => rest)
    }
  }
  const groups = fields.reduce<{ title: string; fields: Field[] }[]>((all, f) => {
    if (f.group || all.length === 0) all.push({ title: f.group ?? "", fields: [] })
    all[all.length - 1].fields.push(f)
    return all
  }, [])
  return (
    <>
      {error && <p className="adm-error" role="alert">{error}</p>}
      {groups.map((g) => (
        <section className="ad-group" key={g.title}>
          {g.title && <h2>{g.title}</h2>}
          <div className="ad-list">
            {g.fields.map((f) => (
              <div key={f.key} ref={f.key === wanted ? target : undefined} className={f.key === wanted ? "ad-target" : undefined}>
                <Switch
                  label={f.label}
                  help={f.help}
                  checked={Boolean(f.key in pending ? pending[f.key] : row[f.key])}
                  disabled={f.key in pending}
                  onChange={(on) => void set(f, on)}
                />
              </div>
            ))}
          </div>
        </section>
      ))}
      {toast && <Toast text={toast.text} onUndo={toast.undo} onClose={() => setToast(null)} />}
    </>
  )
}

function SettingsPanel({ group }: { group: string }) {
  const { rows, error, reload } = useRows<Row>("settings")
  if (error) return <p className="adm-error">{error}</p>
  if (!rows) return null
  return (
    <>
      <p className="adm-intro">{settingsGroups[group].intro}</p>
      {settingsGroups[group].fields.every((f) => f.type === "bool") ? (
        <InstantSwitches fields={settingsGroups[group].fields} row={rows[0] ?? { id: 1 }} reload={reload} />
      ) : (
      <div className="adm-panel">
        <Editor
          key={group}
          fields={settingsGroups[group].fields}
          initial={rows[0] ?? { id: 1 }}
          onSave={async (row) => {
            await adminSave("settings", { ...row, id: 1 })
            await reload()
          }}
        />
      </div>
      )}
      {group === "La boutique" && <EmailTest />}
      {group === "Carte Wallet" && <WalletStatus />}
    </>
  )
}

function Products() {
  useCatalogueVersion()
  const { rows, error, reload } = useRows<ProductOverride>("product_overrides")
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState<string | null>(null)
  const clean = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  const all = [...productByHandle.values()]
  const hidden = (handle: string) => rows?.some((r) => r.handle === handle && r.hidden)
  const found = query.trim()
    ? all.filter((p) => clean(`${p.name} ${p.brand}`).includes(clean(query.trim())))
    : all.filter((p) => rows?.some((r) => r.handle === p.handle))
  if (editing) {
    const product = productByHandle.get(editing)!
    const current = (value: unknown) => (value ? `Actuellement : ${value}` : "Vide pour l’instant.")
    const fields: Field[] = [
      { key: "hidden", label: "Masquer ce produit dans l’app", type: "bool" },
      {
        key: "coffret_supplement",
        label: "Supplément dans un coffret (€)",
        type: "number",
        help: "Ajouté au prix du coffret quand ce parfum y est choisi. Vide : sans supplément.",
      },
      { key: "coffret_excluded", label: "Ne pas proposer ce parfum en échantillon", type: "bool" },
      {
        key: "featured_position",
        label: "Position sur l’accueil",
        type: "number",
        help: "Indiquez 1, 2, 3… pour mettre ce parfum dans le carrousel de l’accueil. Vide : pas de sélection manuelle.",
      },
      { key: "notes_top", label: "Notes de tête", help: `Séparées par des virgules. ${current(product.notes.top.join(", "))}` },
      { key: "notes_heart", label: "Notes de cœur", help: current(product.notes.heart.join(", ")) },
      { key: "notes_base", label: "Notes de fond", help: current(product.notes.base.join(", ")) },
      { key: "family", label: "Famille olfactive", help: current(product.family) },
      { key: "gender", label: "Genre", help: current(product.gender) },
      { key: "perfumer", label: "Parfumeur", help: current(product.perfumer) },
      { key: "seasons", label: "Saisons", help: `Séparées par des virgules. ${current(product.seasons.join(", "))}` },
      { key: "sillage", label: "Sillage (1 à 5)", type: "number", help: current(product.sillage) },
      { key: "longevity", label: "Tenue (heures)", type: "number", help: current(product.longevity) },
      { key: "description", label: "Description", type: "textarea", help: "Laissée vide, celle de Shopify s’affiche." },
    ]
    return (
      <div className="adm-panel">
        <h2>{product.name}</h2>
        <p className="adm-intro">
          {product.brand}. Le nom, le prix, le stock et les photos se changent dans Shopify. Un champ laissé vide
          garde la valeur actuelle.
        </p>
        <Editor
          fields={fields}
          initial={rows?.find((r) => r.handle === editing) ?? { handle: editing, hidden: false }}
          onCancel={() => setEditing(null)}
          onSave={async (row) => {
            await adminSave("product_overrides", row)
            await reload()
            setEditing(null)
          }}
        />
      </div>
    )
  }
  return (
    <>
      <p className="adm-intro">
        Cherchez un parfum pour compléter ses notes, sa famille ou sa tenue, ou pour le masquer. Sans recherche, seuls
        les produits déjà modifiés sont listés.
      </p>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-panel adm-form">
        <label className="adm-field">
          <span>Rechercher un parfum ou une maison</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      <div className="adm-panel adm-list">
        {found.length === 0 && <p className="adm-empty">Aucun produit.</p>}
        {found.slice(0, 40).map((p) => (
          <button key={p.handle} onClick={() => setEditing(p.handle)}>
            <span>
              <b>{p.name}</b>
              <small>{p.brand}</small>
            </span>
            <em className={hidden(p.handle) ? "" : "is-on"}>{hidden(p.handle) ? "Masqué" : "Visible"}</em>
          </button>
        ))}
      </div>
    </>
  )
}

// Prix de référence d'un parfum, avant toute promotion
const basePriceOf = (handle: string) => {
  const variants = (productByHandle.get(handle)?.variants ?? []) as { price: number; basePrice?: number }[]
  const prices = variants.map((v) => v.basePrice ?? v.price)
  return prices.length ? Math.min(...prices) : 0
}

function PromotionEditor({
  handle,
  title,
  current,
  onDone,
  onCancel,
}: {
  handle: string
  title: string
  current?: ProductPromotion
  onDone: () => Promise<void>
  onCancel: () => void
}) {
  const base = basePriceOf(handle)
  const [percent, setPercent] = useState(current ? String(Math.round(Number(current.percent) * 100) / 100) : "")
  const [price, setPrice] = useState(current ? (base * (100 - Number(current.percent)) / 100).toFixed(2) : "")
  const [endsAt, setEndsAt] = useState(toLocalInput(current?.ends_at))
  const [active, setActive] = useState(current?.active ?? true)
  const [vipOnly, setVipOnly] = useState(current?.vip_only ?? false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const value = Number(percent.replace(",", "."))
  const valid = value > 0 && value < 100
  const onPrice = (next: string) => {
    setPrice(next)
    const amount = Number(next.replace(",", "."))
    if (amount > 0 && amount < base) setPercent(String(Math.round((1 - amount / base) * 100000) / 1000))
  }
  const onPercent = (next: string) => {
    setPercent(next)
    const amount = Number(next.replace(",", "."))
    if (amount > 0 && amount < 100) setPrice((Math.round(base * (100 - amount)) / 100).toFixed(2))
  }
  return (
    <form
      className="adm-panel adm-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!valid) {
          setError("Indiquez une réduction entre 1 et 99 %, ou un nouveau prix plus bas.")
          return
        }
        setBusy(true)
        setError(null)
        try {
          await adminSave("product_promotions", {
            handle,
            title,
            percent: value,
            active,
            vip_only: vipOnly,
            ends_at: endsAt ? new Date(endsAt).toISOString() : null,
          })
          await onDone()
        } catch (err) {
          setError(err instanceof Error ? err.message : "L’enregistrement a échoué.")
        } finally {
          setBusy(false)
        }
      }}
    >
      <h2>{title}</h2>
      <p className="adm-intro">Prix actuel : {euros(Math.round(base * 100))} pour la plus petite contenance.</p>
      <label className="adm-field">
        <span>Réduction (%)</span>
        <input inputMode="decimal" value={percent} onChange={(e) => onPercent(e.target.value)} />
      </label>
      <label className="adm-field">
        <span>Ou nouveau prix (€)</span>
        <input inputMode="decimal" value={price} onChange={(e) => onPrice(e.target.value)} />
        <small>La même réduction s’applique à toutes les contenances.</small>
      </label>
      <label className="adm-field">
        <span>Fin de la promotion (facultatif)</span>
        <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
      </label>
      <label className="adm-check">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Promotion active
      </label>
      <label className="adm-check">
        <input type="checkbox" checked={vipOnly} onChange={(e) => setVipOnly(e.target.checked)} />
        Réservée aux membres du Cercle
      </label>
      <p className="adm-intro">
        Les clients qui ont ce parfum en favori reçoivent aussitôt une notification, au lancement et si la réduction
        augmente.
      </p>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-actions">
        <button className="adm-primary" disabled={busy}>
          {busy ? "Enregistrement…" : "Enregistrer la promotion"}
        </button>
        <button type="button" className="adm-secondary" onClick={onCancel}>
          Annuler
        </button>
        {current && (
          <button
            type="button"
            className="adm-danger"
            onClick={async () => {
              if (!window.confirm("Supprimer cette promotion ? Le prix normal revient aussitôt.")) return
              await adminRemove("product_promotions", handle)
              await onDone()
            }}
          >
            Supprimer
          </button>
        )}
      </div>
    </form>
  )
}

function Promotions() {
  useCatalogueVersion()
  const { rows, error, reload } = useRows<ProductPromotion>("product_promotions")
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState<{ handle: string; title: string } | null>(null)
  const clean = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  const found = query.trim()
    ? [...productByHandle.values()]
        .filter((p) => clean(`${p.name} ${p.brand}`).includes(clean(query.trim())))
        .slice(0, 25)
    : []
  if (editing) {
    return (
      <PromotionEditor
        {...editing}
        current={rows?.find((r) => r.handle === editing.handle)}
        onCancel={() => setEditing(null)}
        onDone={async () => {
          await reload()
          setEditing(null)
        }}
      />
    )
  }
  const isLive = (r: ProductPromotion) => r.active && (!r.ends_at || r.ends_at > new Date().toISOString())
  return (
    <>
      <p className="adm-intro">
        {shopifyConfigured
          ? "Les prix se décident dans Shopify : sur la fiche du produit, indiquez le prix réduit dans « Prix » et l’ancien prix dans « Prix comparé ». L’app les affiche aussitôt, et le client paie ce prix. Les promotions créées auparavant ici ne changent plus aucun prix : vous pouvez les supprimer."
          : "Cherchez un parfum pour le mettre en promotion : l’ancien prix barré et la réduction s’affichent partout dans l’app, et le client paie ce nouveau prix."}
      </p>
      {error && <p className="adm-error">{error}</p>}
      {!shopifyConfigured && (
        <div className="adm-panel adm-form">
          <label className="adm-field">
            <span>Rechercher un parfum ou une maison</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        </div>
      )}
      {found.length > 0 && (
        <div className="adm-panel adm-list">
          {found.map((p) => (
            <button key={p.handle} onClick={() => setEditing({ handle: p.handle, title: p.name })}>
              <span>
                <b>{p.name}</b>
                <small>
                  {p.brand} · {euros(Math.round(basePriceOf(p.handle) * 100))}
                </small>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      )}
      <div className="adm-panel adm-list">
        <h2>Promotions</h2>
        {rows?.length === 0 && <p className="adm-empty">Aucune promotion pour le moment.</p>}
        {rows?.map((r) => (
          <button key={r.handle} onClick={() => setEditing({ handle: r.handle, title: r.title })}>
            <span>
              <b>
                {r.title} · −{Math.round(Number(r.percent))} %
              </b>
              <small>
                {r.ends_at ? `Jusqu’au ${dateTime(r.ends_at)} · ` : ""}
                {r.notified_count} client{r.notified_count > 1 ? "s" : ""} prévenu{r.notified_count > 1 ? "s" : ""}
              </small>
            </span>
            <em className={isLive(r) && !shopifyConfigured ? "is-on" : ""}>{shopifyConfigured ? "Sans effet" : isLive(r) ? "En cours" : "Arrêtée"}</em>
          </button>
        ))}
      </div>
    </>
  )
}

function Participants() {
  const tickets = useRows<{
    id: string
    code: string
    event_id: string
    name: string | null
    email: string | null
    quantity: number
    amount_cents: number
    total_cents: number
    status: "en_attente" | "reserve" | "paye" | "annule"
    created_at: string
  }>("event_tickets")
  const events = useRows<VipEvent>("vip_events")
  const [error, setError] = useState<string | null>(null)
  const list = [...(events.rows ?? [])].sort((a, b) => String(a.starts_at ?? "").localeCompare(String(b.starts_at ?? "")))
  return (
    <>
      <p className="adm-intro">Qui vient à chaque rendez-vous, combien de personnes, et ce qui reste à régler sur place.</p>
      {(error || tickets.error) && <p className="adm-error">{error ?? tickets.error}</p>}
      {list.length === 0 && <p className="adm-empty">Aucun événement pour le moment.</p>}
      {list.map((event) => {
        const rows = (tickets.rows ?? []).filter((t) => t.event_id === event.id && (t.status === "reserve" || t.status === "paye"))
        const people = rows.reduce((n, t) => n + t.quantity, 0)
        const onSite = rows.reduce((n, t) => n + (t.total_cents - t.amount_cents), 0)
        return (
          <section key={event.id} className="adm-panel adm-list">
            <h2>{event.title}</h2>
            <p className="adm-intro">
              {event.starts_at ? `${dateTime(event.starts_at)} · ` : ""}
              <b>
                {people} personne{people > 1 ? "s" : ""}
                {event.capacity ? ` sur ${event.capacity}` : ""}
              </b>
              {onSite > 0 && ` · ${euros(onSite)} à encaisser sur place`}
            </p>
            {rows.length === 0 && <p className="adm-empty">Personne pour l’instant.</p>}
            {rows.map((t) => (
              <div key={t.id} className="adm-row">
                <span>
                  <b>
                    {t.name || t.email} · {t.quantity} place{t.quantity > 1 ? "s" : ""}
                  </b>
                  <small>
                    {t.email} · code {t.code} ·{" "}
                    {t.status === "paye"
                      ? `payé ${euros(t.amount_cents)}${t.total_cents > t.amount_cents ? `, reste ${euros(t.total_cents - t.amount_cents)}` : ""}`
                      : "réservé, gratuit"}
                  </small>
                </span>
                <div className="adm-actions">
                  <button
                    className="adm-secondary"
                    onClick={async () => {
                      if (!window.confirm("Annuler cette inscription ? Un éventuel remboursement se fait dans Stripe.")) return
                      try {
                        await adminSave("event_tickets", { id: t.id, status: "annule" })
                        await tickets.reload()
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "L’annulation a échoué.")
                      }
                    }}
                  >
                    Annuler
                  </button>
                </div>
              </div>
            ))}
          </section>
        )
      })}
    </>
  )
}

function Favors({ open }: { open: (tab: string) => void }) {
  const { rows, error, reload } = useRows<FavorRequest>("favor_requests")
  const [replies, setReplies] = useState<Record<string, string>>({})
  const [actionError, setActionError] = useState<string | null>(null)
  const list = [...(rows ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))
  return (
    <>
      <p className="adm-intro">
        Les clients vous envoient leurs parfums favoris. Répondez-leur ici : la réponse arrive dans leurs notifications.
      </p>
      {error && <p className="adm-error">{error}</p>}
      {actionError && <p className="adm-error">{actionError}</p>}
      <div className="adm-panel adm-orders">
        {list.length === 0 && <p className="adm-empty">Aucune demande pour le moment.</p>}
        {list.map((r) => (
          <article key={r.id}>
            <div className="adm-order-head">
              <div className="adm-favor-who">
                <b>{r.client_name || r.client_email}</b>
                <small>
                  {r.client_email} · {dateTime(r.created_at)}
                </small>
              </div>
              <em className={r.status === "nouvelle" ? "" : "is-on"}>{r.status === "nouvelle" ? "À traiter" : "Répondue"}</em>
            </div>
            <div className="adm-order-detail">
              <p>{r.message}</p>
              <p>
                {r.products.map((p) => (
                  <span key={p.handle}>
                    {p.title}
                    <br />
                  </span>
                ))}
              </p>
              {r.reply ? (
                <p>Votre réponse : {r.reply}</p>
              ) : (
                <form
                  className="adm-form"
                  onSubmit={async (e) => {
                    e.preventDefault()
                    setActionError(null)
                    try {
                      await adminAnswerFavor(r.id, replies[r.id] ?? "")
                      await reload()
                    } catch (err) {
                      setActionError(err instanceof Error ? err.message : "L’envoi a échoué.")
                    }
                  }}
                >
                  <label className="adm-field">
                    <span>Votre réponse</span>
                    <textarea
                      rows={3}
                      required
                      value={replies[r.id] ?? ""}
                      onChange={(e) => setReplies((all) => ({ ...all, [r.id]: e.target.value }))}
                    />
                  </label>
                  <div className="adm-actions">
                    <button className="adm-primary">Répondre</button>
                    <button type="button" className="adm-secondary" onClick={() => open("Promotions")}>
                      Créer une promotion
                    </button>
                  </div>
                </form>
              )}
            </div>
          </article>
        ))}
      </div>
    </>
  )
}

function Visuals() {
  useCatalogueVersion()
  const { rows, error, reload } = useRows<VisualOverride>("visual_overrides")
  const [editing, setEditing] = useState<{ key: string; label: string; film: boolean } | null>(null)
  const [query, setQuery] = useState("")
  const films = visuels.films as Record<string, { video: string; poster: string }>
  const editorial = visuels.editorial as Record<string, string>
  const maisons = catalogue.maisons as { handle: string; title: string }[]
  const row = (key: string) => rows?.find((r) => r.key === key)
  if (editing) {
    const fields: Field[] = [
      { key: "hidden", label: "Masquer dans l’app", type: "bool" },
      ...(editing.film ? [{ key: "video", label: "Film", type: "video" as const, help: "MP4 de 50 Mo au maximum." }] : []),
      { key: "image", label: editing.film ? "Image affichée avant le film" : "Photo", type: "image" },
    ]
    return (
      <div className="adm-panel">
        <h2>{editing.label}</h2>
        <Editor
          fields={fields}
          initial={row(editing.key) ?? { key: editing.key, hidden: false }}
          onCancel={() => setEditing(null)}
          onSave={async (next) => {
            await adminSave("visual_overrides", next)
            await reload()
            setEditing(null)
          }}
        />
      </div>
    )
  }
  const clean = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  const found = query.trim()
    ? [...productByHandle.values()].filter((p) => clean(`${p.name} ${p.brand}`).includes(clean(query.trim()))).slice(0, 20)
    : []
  const state = (key: string) => {
    const r = row(key)
    return r?.hidden ? "Masqué" : r ? "Modifié" : "D’origine"
  }
  return (
    <>
      <p className="adm-intro">
        Les films et photos affichés entre les parfums de la boutique. Remplacez-les, masquez-les ou ajoutez-en, sans
        mise à jour de l’app. Les photos des parfums eux-mêmes se changent dans Shopify.
      </p>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-panel adm-list">
        <h2>Films des maisons</h2>
        {maisons.map((m) => {
          const key = `film:${m.handle}`
          const has = Boolean(films[m.handle]) || Boolean(row(key))
          return (
            <button key={m.handle} onClick={() => setEditing({ key, label: `Film · ${m.title}`, film: true })}>
              <span>
                <b>{m.title}</b>
              </span>
              <em className={has ? "is-on" : ""}>{has ? state(key) : "Ajouter"}</em>
            </button>
          )
        })}
      </div>
      <div className="adm-panel adm-list">
        <h2>Photos mises en avant</h2>
        <div className="adm-form">
          <label className="adm-field">
            <span>Ajouter ou changer la photo d’un parfum</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un parfum" />
          </label>
        </div>
        {found.map((p) => (
          <button
            key={p.handle}
            onClick={() => setEditing({ key: `editorial:${p.handle}`, label: `Photo · ${p.name}`, film: false })}
          >
            <span>
              <b>{p.name}</b>
              <small>{p.brand}</small>
            </span>
            <span aria-hidden="true">›</span>
          </button>
        ))}
        {Object.keys(editorial).map((handle) => (
          <button
            key={handle}
            onClick={() =>
              setEditing({
                key: `editorial:${handle}`,
                label: `Photo · ${productByHandle.get(handle)?.name ?? handle}`,
                film: false,
              })
            }
          >
            <span>
              <b>{productByHandle.get(handle)?.name ?? handle}</b>
            </span>
            <em className="is-on">{state(`editorial:${handle}`)}</em>
          </button>
        ))}
      </div>
    </>
  )
}

function Maisons() {
  const { rows, error, reload } = useRows<MaisonOverride>("maison_overrides")
  const [editing, setEditing] = useState<string | null>(null)
  const maisons = catalogue.maisons as { handle: string; title: string }[]
  const fields: Field[] = [
    { key: "hidden", label: "Masquer cette maison", type: "bool" },
    { key: "position", label: "Ordre d’affichage", type: "number", help: "Le plus petit nombre s’affiche en premier." },
    { key: "image", label: "Photo", type: "image", help: "Laissée vide, la photo d’origine reste affichée." },
    { key: "logo", label: "Logo", type: "image", help: "Laissé vide, le logo d’origine reste affiché." },
  ]
  if (editing) {
    return (
      <div className="adm-panel">
        <h2>{maisons.find((m) => m.handle === editing)?.title ?? editing}</h2>
        <Editor
          fields={fields}
          initial={rows?.find((r) => r.handle === editing) ?? { handle: editing, hidden: false }}
          onCancel={() => setEditing(null)}
          onSave={async (row) => {
            await adminSave("maison_overrides", row)
            await reload()
            setEditing(null)
          }}
        />
      </div>
    )
  }
  return (
    <>
      <p className="adm-intro">Les maisons viennent des collections Shopify. Changez ici leur photo, leur logo ou leur visibilité.</p>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-panel adm-list">
        {maisons.map((m) => {
          const off = rows?.some((r) => r.handle === m.handle && r.hidden)
          return (
            <button key={m.handle} onClick={() => setEditing(m.handle)}>
              <span>
                <b>{m.title}</b>
              </span>
              <em className={off ? "" : "is-on"}>{off ? "Masquée" : "Visible"}</em>
            </button>
          )
        })}
      </div>
    </>
  )
}

// Créateurs (parfumeurs) : ceux du site avec leur portrait, et ceux lus dans la ligne « Parfumeur » des fiches.
// On y écrit leur histoire, on change leur portrait, ou on masque un nom saisi par erreur.
function Creators() {
  useCatalogueVersion()
  const { rows, error, reload } = useRows<CreatorOverride>("creator_overrides")
  const [editing, setEditing] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const names = useMemo(() => {
    const all = new Set<string>()
    for (const list of Object.values(createursData as Record<string, { name: string }[]>)) for (const c of list) all.add(c.name)
    for (const p of catalogue.products as { perfumer?: string | null }[])
      for (const n of (p.perfumer ?? "").split(/\s+et\s+|,|&|\//)) if (n.trim().length > 2) all.add(n.trim())
    return [...all].sort((x, y) => x.localeCompare(y, "fr"))
  }, [])
  const fields: Field[] = [
    { key: "bio", label: "Son histoire", type: "textarea", help: "Quelques lignes : son parcours, sa manière de composer. Affichée sur sa fiche." },
    { key: "photo", label: "Portrait", type: "image", help: "Laissé vide, le portrait d’origine reste affiché (ou ses initiales s’il n’y en a pas)." },
    { key: "hidden", label: "Masquer ce créateur", type: "bool", help: "Pour un nom saisi par erreur dans une fiche produit." },
  ]
  if (editing) {
    return (
      <div className="adm-panel">
        <h2>{editing}</h2>
        <Editor
          fields={fields}
          initial={rows?.find((r) => r.name === editing) ?? { name: editing, hidden: false }}
          onCancel={() => setEditing(null)}
          onSave={async (row) => {
            await adminSave("creator_overrides", row)
            await reload()
            setEditing(null)
          }}
        />
      </div>
    )
  }
  const shown = names.filter((n) => n.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <>
      <p className="adm-intro">
        Les créateurs viennent des fiches produits. Écrivez ici leur histoire, changez leur portrait, ou masquez un nom
        saisi par erreur.
      </p>
      {error && <p className="adm-error">{error}</p>}
      <label className="adm-field">
        <span>Chercher un créateur</span>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nom" />
      </label>
      <div className="adm-panel adm-list">
        {shown.map((name) => {
          const rule = rows?.find((r) => r.name === name)
          return (
            <button key={name} onClick={() => setEditing(name)}>
              <span>
                <b>{name}</b>
              </span>
              <em className={rule?.hidden ? "" : "is-on"}>
                {rule?.hidden ? "Masqué" : rule?.bio?.trim() ? "Histoire écrite" : "Sans histoire"}
              </em>
            </button>
          )
        })}
      </div>
    </>
  )
}

function CustomerMessage({ customer }: { customer: AdminCustomer }) {
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [state, setState] = useState<{ ok?: string; error?: string; busy?: boolean }>({})
  return (
    <form
      className="adm-form adm-customer-message"
      onSubmit={async (e) => {
        e.preventDefault()
        setState({ busy: true })
        try {
          await adminSendMessage(customer.user_id, title, body)
          setTitle("")
          setBody("")
          setState({ ok: "Message envoyé dans ses notifications." })
        } catch (err) {
          setState({ error: err instanceof Error ? err.message : "L’envoi a échoué." })
        }
      }}
    >
      <label className="adm-field">
        <span>Titre du message</span>
        <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="adm-field">
        <span>Message</span>
        <textarea rows={3} maxLength={800} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      {state.ok && <p className="adm-ok">{state.ok}</p>}
      {state.error && <p className="adm-error">{state.error}</p>}
      <div className="adm-actions">
        <button className="adm-primary" disabled={state.busy}>
          Envoyer
        </button>
      </div>
    </form>
  )
}

// « Accès » : client, vendeur ou administrateur. Le serveur vérifie que la demande vient d'un administrateur.
const roleLabels: Record<Role, string> = { client: "Client", vendeur: "Vendeur", admin: "Administrateur" }
function useStaff() {
  const [staff, setStaff] = useState<StaffMember[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    try {
      setStaff(await adminStaff())
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lecture impossible.")
    }
  }, [])
  useEffect(() => {
    void reload()
  }, [reload])
  return { staff, error, reload }
}

function AccessChoice({
  userId,
  name,
  role,
  isMe,
  onChanged,
}: {
  userId: string
  name: string
  role: Role
  isMe: boolean
  onChanged: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <label className="adm-field">
      <span>Accès</span>
      <select
        value={role}
        disabled={busy || isMe}
        onChange={async (e) => {
          const next = e.target.value as Role
          const ask =
            next === "admin"
              ? `Donner à ${name} tous les droits d’administration : clients, prix, réglages et accès ?`
              : role === "admin"
                ? `Retirer à ${name} les droits d’administration ?`
                : null
          if (ask && !window.confirm(ask)) return
          setBusy(true)
          setError(null)
          try {
            await adminSetRole(userId, next)
            await onChanged()
          } catch (err) {
            setError(err instanceof Error ? err.message : "Le changement a échoué.")
          } finally {
            setBusy(false)
          }
        }}
      >
        {(Object.keys(roleLabels) as Role[]).map((r) => (
          <option key={r} value={r}>
            {roleLabels[r]}
          </option>
        ))}
      </select>
      <small>
        {isMe
          ? "Vous ne pouvez pas changer votre propre accès."
          : "Un vendeur prépare les commandes, scanne les cartes et consulte le stock. Rien d’autre."}
      </small>
      {error && <p className="adm-error">{error}</p>}
    </label>
  )
}

function Customers({ onLoyalty }: { onLoyalty: () => void }) {
  const team = useStaff()
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<AdminCustomer[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      adminCustomers(query).then(
        (list) => {
          setRows(list)
          setError(null)
        },
        (err: Error) => setError(err.message),
      )
    }, 250)
    return () => clearTimeout(timer)
  }, [query, version])
  const setVip = async (customer: AdminCustomer, status: "vip" | "non_vip" | null) => {
    setError(null)
    try {
      await adminSetVip(customer.user_id, status)
      setVersion((v) => v + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Le changement a échoué.")
    }
  }
  return (
    <>
      <p className="adm-intro">
        Les comptes créés dans l’app. Touchez un client pour lui écrire : le message arrive dans ses notifications.
      </p>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-panel adm-form">
        <label className="adm-field">
          <span>Rechercher par nom ou e-mail</span>
          <input autoCapitalize="none" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      <div className="adm-panel adm-orders">
        {rows?.length === 0 && <p className="adm-empty">Aucun client.</p>}
        {rows?.map((c) => (
          <article key={c.user_id}>
            <div className="adm-order-head">
              <button onClick={() => setOpen(open === c.user_id ? null : c.user_id)}>
                <b>{[c.first_name, c.last_name].filter(Boolean).join(" ") || c.email}</b>
                <small>
                  {c.email}
                  {c.phone && ` · ${c.phone}`}
                </small>
                <small>
                  {c.orders} commande{c.orders > 1 ? "s" : ""} · {euros(c.spent_cents)} · {c.points} points
                </small>
              </button>
              {team.staff?.some((m) => m.user_id === c.user_id) ? (
                <em className="is-on">{roleLabels[team.staff.find((m) => m.user_id === c.user_id)!.role]}</em>
              ) : (
                c.is_vip && <em className="is-on">VIP</em>
              )}
            </div>
            {open === c.user_id && (
              <div className="adm-order-detail">
                <p>Numéro de membre : {c.member_code}</p>
                {team.staff && (
                  <AccessChoice
                    userId={c.user_id}
                    name={[c.first_name, c.last_name].filter(Boolean).join(" ") || c.email}
                    role={team.staff.find((m) => m.user_id === c.user_id)?.role ?? "client"}
                    isMe={Boolean(team.staff.find((m) => m.user_id === c.user_id)?.is_me)}
                    onChanged={team.reload}
                  />
                )}
                <p>
                  Cercle VIP :{" "}
                  <b>
                    {c.is_vip
                      ? c.vip_source === "manuel"
                        ? "membre, sur votre invitation"
                        : "membre, grâce à ses achats"
                      : c.vip_source === "manuel"
                        ? "retiré par vous"
                        : "non membre"}
                  </b>
                </p>
                <div className="adm-actions">
                  {!c.is_vip && (
                    <button className="adm-primary" onClick={() => void setVip(c, "vip")}>
                      Faire entrer dans le Cercle
                    </button>
                  )}
                  {c.is_vip && (
                    <button className="adm-secondary" onClick={() => void setVip(c, "non_vip")}>
                      Retirer du Cercle
                    </button>
                  )}
                  {c.vip_source === "manuel" && (
                    <button className="adm-secondary" onClick={() => void setVip(c, null)}>
                      Revenir au seuil d’achats
                    </button>
                  )}
                </div>
                <CustomerMessage customer={c} />
                <div className="adm-actions">
                  <button className="adm-secondary" onClick={onLoyalty}>
                    Gérer ses points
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

function Team({ onCustomers }: { onCustomers: () => void }) {
  const { staff, error, reload } = useStaff()
  return (
    <>
      <p className="adm-intro">
        La personne crée d’abord son compte dans l’app. Ouvrez ensuite sa fiche dans « Clients » et choisissez son accès :
        vendeur ou administrateur.
      </p>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-actions">
        <button className="adm-primary" onClick={onCustomers}>
          Choisir une personne
        </button>
      </div>
      <div className="adm-panel adm-form">
        {!staff && !error && <p className="adm-empty">Chargement…</p>}
        {staff?.map((m) => (
          <div key={m.user_id}>
            <p>
              <b>{m.name ?? m.email}</b>
              {m.name && ` · ${m.email}`}
              {m.is_me && " · vous"}
            </p>
            <AccessChoice userId={m.user_id} name={m.name ?? m.email} role={m.role} isMe={m.is_me} onChanged={reload} />
          </div>
        ))}
      </div>
    </>
  )
}

function Dashboard({ open, onCounts }: { open: (tab: string) => void; onCounts: (counts: Partial<Record<Area, number>>) => void }) {
  const orders = useRows<Checkout>("checkouts")
  const bookings = useRows<Booking>("bookings")
  const slots = useRows<Slot>("slots")
  const experiences = useRows<Experience>("experiences")
  const now = new Date()
  const today = now.toDateString()
  const iso = now.toISOString()
  const active = (bookings.rows ?? []).filter((b) => b.status === "confirmee" || b.status === "en_attente")
  const slotOf = (b: Booking) => slots.rows?.find((s) => s.id === b.slot_id)
  const todayList = active.filter((b) => {
    const slot = slotOf(b)
    return slot && new Date(slot.starts_at).toDateString() === today
  })
  const upcoming = active
    .filter((b) => (slotOf(b)?.starts_at ?? "") > iso)
    .sort((a, b) => (slotOf(a)?.starts_at ?? "").localeCompare(slotOf(b)?.starts_at ?? ""))
  const openSlots = (slots.rows ?? []).filter((s) => !s.closed && s.starts_at > iso).length
  const placed = (orders.rows ?? []).filter((c) => c.order_code && c.order_status !== "annulee")
  const toPrepare = placed.filter((c) => c.order_status === "confirmee" || c.order_status === "preparation").length
  const monthAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString()
  const revenue = placed.filter((c) => c.created_at > monthAgo).reduce((sum, c) => sum + (c.amount_cents ?? 0), 0)
  const refunds = placed.filter((c) => c.refund_requested_at).length
  const favors = useRows<FavorRequest>("favor_requests")
  const waiting = (bookings.rows ?? []).filter((b) => b.status === "en_attente" && (slotOf(b)?.starts_at ?? "") > iso).length
  const newFavors = (favors.rows ?? []).filter((f) => f.status === "nouvelle").length
  const loading = [orders, bookings, slots, favors].some((t) => t.rows === null && !t.error)
  const failed = [orders, bookings, slots, favors].some((t) => t.error)
  const todo = [
    { n: toPrepare, one: "commande à préparer", many: "commandes à préparer", tab: "Préparation" },
    { n: refunds, one: "remboursement demandé", many: "remboursements demandés", tab: "Commandes" },
    { n: waiting, one: "réservation à confirmer", many: "réservations à confirmer", tab: "Réservations" },
    { n: newFavors, one: "demande de faveur à lire", many: "demandes de faveur à lire", tab: "Demandes de faveur" },
    { n: todayList.length, one: "rendez-vous aujourd’hui", many: "rendez-vous aujourd’hui", tab: "Réservations" },
  ].filter((t) => t.n > 0)
  useEffect(() => {
    onCounts({ ventes: toPrepare + refunds, clients: waiting + newFavors })
  }, [toPrepare, refunds, waiting, newFavors])
  return (
    <>
      <section className="ad-group ad-todo">
        <h2>À faire maintenant</h2>
        <div className="ad-list">
          {todo.map((t) => (
            <button key={t.one} type="button" onClick={() => open(t.tab)}>
              <strong>{t.n}</strong>
              <span>
                <b>{t.n > 1 ? t.many : t.one}</b>
              </span>
              <span className="ad-arrow" aria-hidden="true">›</span>
            </button>
          ))}
          {todo.length === 0 && (
            <p className="ad-calm">{loading ? "Chargement…" : failed ? "Certaines informations n’ont pas pu être lues." : "Tout est à jour, rien ne vous attend."}</p>
          )}
        </div>
      </section>
      <Shortcuts open={open} />
      <section className="ad-group">
        <h2>En un coup d’œil</h2>
        <div className="ad-figures">
          <button type="button" onClick={() => open("Commandes")}>
            <strong>{euros(revenue)}</strong>
            <span>de ventes sur 30 jours</span>
          </button>
          <button type="button" onClick={() => open("Réservations")}>
            <strong>{upcoming.length}</strong>
            <span>{upcoming.length > 1 ? "réservations à venir" : "réservation à venir"}</span>
          </button>
          <button type="button" onClick={() => open("Créneaux")}>
            <strong>{openSlots}</strong>
            <span>{openSlots > 1 ? "créneaux ouverts" : "créneau ouvert"}</span>
          </button>
        </div>
      </section>
      {upcoming.length > 0 && <div className="adm-panel adm-list">
        <h2>Prochains rendez-vous</h2>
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
      </div>}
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
            await customerSignIn(email, password)
            const session = await adminSession()
            if (!session) throw new Error("Ce compte n’a pas accès à l’administration.")
            onDone(session)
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

function useTeamNotifications() {
  const [rows, setRows] = useState<NotificationRow[]>([])
  const reload = useCallback(async () => {
    setRows(await fetchNotifications("admin").catch(() => []))
  }, [])
  useEffect(() => {
    void reload()
    const stop = watchNotifications("equipe", (row) => {
      if (row.audience === "admin") void reload()
    })
    const onVisible = () => {
      if (!document.hidden) void reload()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [reload])
  return { rows, reload, setRows }
}

function TeamNotifications({
  feed,
  open,
}: {
  feed: ReturnType<typeof useTeamNotifications>
  open: (tab: string) => void
}) {
  const items: (CenterItem & { target: string | null })[] = feed.rows.map((n) => ({
    id: n.id,
    category: n.category as NotificationCategory,
    title: n.title,
    body: n.body,
    at: n.created_at,
    read: Boolean(n.read_at),
    removable: true,
    openable: Boolean(n.target),
    target: n.target,
  }))
  return (
    <NotificationCenter
      title="Notifications"
      items={items}
      categories={["commande", "vip", "faveur", "remboursement", "reservation", "carte_cadeau", "fidelite"]}
      emptyTitle="Tout est calme"
      emptyText="Les commandes, les réservations, les demandes de faveur et les remboursements arriveront ici, dès qu’ils ont lieu."
      onOpen={(item) => {
        const row = feed.rows.find((n) => n.id === item.id)
        if (!item.read) {
          feed.setRows((all) => all.map((n) => (n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n)))
          void readNotifications("admin", [item.id]).catch(() => feed.reload())
        }
        if (row?.target?.startsWith("admin:")) open(row.target.slice(6))
      }}
      onReadAll={() => {
        feed.setRows((all) => all.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })))
        void readNotifications("admin", null).catch(() => feed.reload())
      }}
      onRemove={(item) => {
        feed.setRows((all) => all.filter((n) => n.id !== item.id))
        void deleteNotification(item.id).catch(() => feed.reload())
      }}
    />
  )
}

// Chaque réglage se trouve par son nom dans la recherche ; les fiches renvoient à leur liste
const searchFields: SearchField[] = [
  ...Object.entries(settingsGroups).flatMap(([tab, g]) => g.fields.map((f) => ({ tab, key: f.key, label: f.label, help: f.help }))),
  ...[
    "Mise en service et règles", "Aperçu par statut", "Avant-premières Silver et VIP", "Membre : contrôle et lignes", "Alertes à vérifier",
    "Contrôle des commandes Shopify", "Cadeaux de passage", "Échantillons", "Sélection privée VIP", "Campagnes publiques", "Journal des modifications",
  ].map((label) => ({ tab: "Le Cercle V2", key: label, label })),
]

// Raccourci « Scanner une carte » de l'accueil : ouvre directement le scanner et l'appareil photo
export const adminEntry = { scan: false }

export default function Admin({ onExit }: { onExit: () => void }) {
  const [session, setSession] = useState<AdminSession | undefined>(undefined)
  const [tab, setCurrent] = useState<string | null>(adminEntry.scan ? "Scanner" : null)
  const [area, setArea] = useState<Area | "home">(adminEntry.scan ? "clients" : "home")
  const [wanted, setWanted] = useState<string | null>(null)
  const [counts, setCounts] = useState<Partial<Record<Area, number>>>({})
  const [version, setVersion] = useState(0)
  // Ouvre une rubrique (et, depuis la recherche, un réglage précis) ; null revient à la liste
  const setTab = (next: string | null, field?: string) => {
    if (!leaveForm()) return
    if (next) rememberTab(next)
    setWanted(field ?? null)
    setCurrent(next)
    setVersion((v) => v + 1)
  }
  const goArea = (next: Area | "home") => {
    if (!leaveForm()) return
    setWanted(null)
    setCurrent(null)
    setArea(next)
    window.scrollTo(0, 0)
  }
  const scanNow = useRef(adminEntry.scan)
  useEffect(() => {
    adminEntry.scan = false
  }, [])
  const notifications = useTeamNotifications()
  const unreadTeam = notifications.rows.filter((n) => !n.read_at).length
  useEffect(() => {
    adminSession().then(setSession, () => setSession(null))
  }, [])
  useEffect(() => {
    if (!wanted) window.scrollTo(0, 0)
  }, [tab, wanted])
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
      <header className="adm-bar">
        {tab ? (
          <button
            aria-label="Retour"
            onClick={() => {
              const close = closeSheet.current
              if (!close) setTab(null)
              else if (leaveForm()) close()
            }}
          >
            ←
          </button>
        ) : null}
        <b>
          {tab ?? (area === "home" ? "Administration" : areaTitle(area))}
          {tab && areaOf(tab) && <small>{areaTitle(areaOf(tab)!)}</small>}
        </b>
        <button className="ad-bell" aria-label={unreadTeam > 0 ? `Notifications, ${unreadTeam} à regarder` : "Notifications"} onClick={() => setTab("Notifications")}>
          <AdmIcon name="bell" />
          {unreadTeam > 0 && <em>{unreadTeam}</em>}
        </button>
        <button className="ad-exit" onClick={() => leaveForm() && onExit()}>
          Voir l’app
        </button>
      </header>
      <main className="adm-main">
        {backendMode === "local" && (
          <p className="adm-banner">
            Aperçu avec des exemples : rien n’est envoyé ni enregistré en ligne.
          </p>
        )}
        <FocusField.Provider value={wanted}>
        {tab === null && area === "home" && (
          <AdminSearch fields={searchFields} open={setTab}>
            <Dashboard open={setTab} onCounts={setCounts} />
            {backendMode === "supabase" && (
              <button
                className="ad-signout"
                onClick={async () => {
                  await signOut()
                  onExit()
                }}
              >
                Se déconnecter
                <small>{session.email}</small>
              </button>
            )}
          </AdminSearch>
        )}
        {tab === null && area !== "home" && <AreaPage area={area} open={setTab} />}
        {tab === "Notifications" && <TeamNotifications feed={notifications} open={setTab} />}
        {tab === "Réservations" && <Bookings />}
        {tab === "Créneaux" && <Slots open={setTab} />}
        {tab === "Carrousel d’accueil" && <HomeCardsAdmin />}
        {tab === "Promotions" && <Promotions />}
        {tab === "Participants" && <Participants />}
        {tab === "Alertes de stock" && <StockAlerts />}
        {tab === "Coffrets" && <Collection key="coffrets" section={coffretSection} />}
        {tab === "Demandes de faveur" && <Favors open={setTab} />}
        {tab === "Films et visuels" && <Visuals />}
        {tab === "Alertes sorties" && <Alerts />}
        {tab === "Préparation" && <OrdersView />}
        {tab === "Scanner" && <ScannerView autoStart={scanNow.current} />}
        {tab === "Historique" && <HistoryView />}
        {tab === "Commandes" && <Orders onPrepare={() => setTab("Préparation")} />}
        {tab === "Fidélité clients" && <LoyaltyMembers />}
        {tab === "Le Cercle V2" && <CercleAdmin />}
        {tab === "Notifications clients" && <NotificationsAdmin />}
        {tab === "Cartes cadeaux" && <GiftCards />}
        {tab === "Clients" && <Customers onLoyalty={() => setTab("Fidélité clients")} />}
        {tab === "Produits" && <Products />}
        {tab === "Maisons" && <Maisons />}
        {tab === "Créateurs" && <Creators />}
        {tab === "Équipe" && <Team onCustomers={() => setTab("Clients")} />}
        {tab === "Shopify" && <ShopifyLinks />}
        {tab && settingsGroups[tab] && <SettingsPanel key={`${tab}-${version}`} group={tab} />}
        {tab && sections[tab] && <Collection key={tab} section={sections[tab]} />}
        </FocusField.Provider>
      </main>
      <AdminTabs current={(tab && areaOf(tab)) || (tab ? "home" : area)} badges={counts} onChange={goArea} />
    </div>
  )
}

// --- Carrousel d'accueil : cartes administrables, chacune ouvre la Boutique avec ses filtres
const cardPositions = [
  { value: "bas-gauche", label: "En bas à gauche" },
  { value: "bas-centre", label: "En bas, centré" },
  { value: "centre", label: "Au centre" },
  { value: "haut-gauche", label: "En haut à gauche" },
  { value: "haut-centre", label: "En haut, centré" },
]
const cardColors = [
  { value: "#ffffff", label: "Blanc" },
  { value: "#f4ecdd", label: "Ivoire" },
  { value: "#2b241d", label: "Encre" },
]
const blankCard: Partial<HomeCard> = {
  name: "",
  title: "",
  subtitle: null,
  image: null,
  text_position: "bas-gauche",
  text_color: "#ffffff",
  overlay: 45,
  published: false,
  starts_at: null,
  ends_at: null,
  target: {},
}

const cardStatus = (c: HomeCard) => {
  const now = new Date().toISOString()
  if (!c.published) return { label: "Inactive", on: false }
  if (c.starts_at && c.starts_at > now) return { label: `Dès le ${shortDate(c.starts_at)}`, on: false }
  if (c.ends_at && c.ends_at <= now) return { label: "Terminée", on: false }
  if (productsForTarget(c.target ?? {}).length === 0) return { label: "Masquée", on: false }
  return { label: c.ends_at ? `Jusqu’au ${shortDate(c.ends_at)}` : "Visible", on: true }
}
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

function HomeCardsAdmin() {
  const { rows, error, reload } = useRows<HomeCard>("home_cards")
  const { settings } = useContent()
  const [order, setOrder] = useState<HomeCard[]>([])
  const [editing, setEditing] = useState<Partial<HomeCard> | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [fail, setFail] = useState<string | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [dragging, setDragging] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (rows) setOrder([...rows].sort((a, b) => a.position - b.position))
  }, [rows])

  const run = async (action: () => Promise<void>, done?: string) => {
    setBusy(true)
    setFail(null)
    setMessage(null)
    try {
      await action()
      await reload()
      if (done) setMessage(done)
    } catch (err) {
      setFail(err instanceof Error ? err.message : "L’enregistrement a échoué.")
    } finally {
      setBusy(false)
    }
  }

  // Glisser-déposer au doigt : la poignée suit le doigt, l'ordre s'enregistre au lâcher
  const onMove = (e: React.PointerEvent) => {
    if (!dragging || !list.current) return
    const items = [...list.current.querySelectorAll<HTMLElement>("[data-card]")]
    const others = items.filter((el) => el.dataset.card !== dragging)
    const target = others.filter((el) => {
      const r = el.getBoundingClientRect()
      return r.top + r.height / 2 < e.clientY
    }).length
    setOrder((current) => {
      const moving = current.find((c) => c.id === dragging)
      if (!moving) return current
      const rest = current.filter((c) => c.id !== dragging)
      const next = [...rest.slice(0, target), moving, ...rest.slice(target)]
      return next.every((c, i) => c.id === current[i].id) ? current : next
    })
  }
  const onDrop = () => {
    if (!dragging) return
    setDragging(null)
    const changed = order.filter((c, i) => c.position !== i)
    if (changed.length === 0) return
    void run(async () => {
      for (const c of changed) await adminPatch("home_cards", String(c.id), { position: order.indexOf(c) })
    }, "Nouvel ordre enregistré.")
  }

  if (editing) {
    return (
      <CardEditor
        initial={editing}
        onCancel={() => setEditing(null)}
        onSave={async (row) => {
          await adminSave("home_cards", row)
          await reload()
          setEditing(null)
          setMessage("Carte enregistrée.")
        }}
        onDelete={
          editing.id
            ? async () => {
                await adminRemove("home_cards", String(editing.id))
                await reload()
                setEditing(null)
                setMessage("Carte supprimée.")
              }
            : undefined
        }
      />
    )
  }

  const live = order.filter((c) => cardLive(c) && productsForTarget(c.target ?? {}).length > 0)
  return (
    <>
      <div className="adm-head">
        <p>
          Les cartes en tête de l’accueil. Chacune ouvre la Boutique avec ses filtres. Glissez la poignée ⠿ pour
          changer l’ordre.
        </p>
        <button className="adm-primary" onClick={() => setEditing({ ...blankCard, position: order.length })}>
          Ajouter une carte
        </button>
      </div>
      {error && <p className="adm-error">{error}</p>}
      {fail && <p className="adm-error">{fail}</p>}
      {message && <p className="adm-ok">{message}</p>}
      <div className="adm-panel adm-list hca-list" ref={list} onPointerMove={onMove} onPointerUp={onDrop} onPointerCancel={onDrop}>
        {rows?.length === 0 && (
          <p className="adm-empty">Aucune carte : la section est masquée sur l’accueil.</p>
        )}
        {order.map((card) => {
          const status = cardStatus(card)
          return (
            <div key={card.id} data-card={card.id} className={dragging === card.id ? "hca-row is-dragging" : "hca-row"}>
              <span
                className="hca-handle"
                aria-label={`Déplacer ${card.title}`}
                onPointerDown={(e) => {
                  e.currentTarget.releasePointerCapture?.(e.pointerId)
                  setDragging(card.id)
                }}
              >
                ⠿
              </span>
              <button className="hca-main" onClick={() => setEditing(card)}>
                {card.image ? <img src={card.image} alt="" /> : <i />}
                <span>
                  <b>{card.title}</b>
                  <small>
                    {card.name && card.name !== card.title ? `${card.name} · ` : ""}
                    {card.target?.page === "createurs"
                      ? "Ouvre la page des créateurs"
                      : productsForTarget(card.target ?? {}).length > 0
                      ? `${productsForTarget(card.target ?? {}).length} produits`
                      : "Aucun produit pour l’instant : masquée sur l’accueil"}
                  </small>
                </span>
              </button>
              <button
                className={status.on ? "hca-status is-on" : "hca-status"}
                disabled={busy}
                aria-label={card.published ? "Désactiver la carte" : "Activer la carte"}
                onClick={() =>
                  void run(
                    () => adminPatch("home_cards", String(card.id), { published: !card.published }),
                    card.published ? "Carte désactivée." : "Carte activée.",
                  )
                }
              >
                {status.label}
              </button>
              <div className="hca-more">
                <button
                  className="adm-link"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const { id: _id, ...copy } = card as HomeCard & { created_at?: string }
                      delete (copy as { created_at?: string }).created_at
                      await adminSave("home_cards", {
                        ...copy,
                        name: `${card.name || card.title} (copie)`,
                        published: false,
                        position: order.length,
                      })
                    }, "Carte dupliquée, inactive pour l’instant.")
                  }
                >
                  Dupliquer
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <section className="adm-panel adm-form">
        <h2>Défilement</h2>
        <CarouselTiming settings={settings} onSaved={() => setMessage("Réglages du défilement enregistrés.")} />
      </section>

      <section className="adm-panel">
        <div className="hca-preview-head">
          <h2>Aperçu de l’accueil</h2>
          <button className="adm-secondary" onClick={() => setShowPreview((v) => !v)}>
            {showPreview ? "Masquer" : "Afficher"}
          </button>
        </div>
        {showPreview &&
          (live.length > 0 ? (
            <>
              <p className="adm-intro">
                {live.length} carte{live.length > 1 ? "s" : ""} visible{live.length > 1 ? "s" : ""} maintenant, dans cet
                ordre.
              </p>
              <HomeCarousel
                preview
                cards={live}
                autoplay={settings.home_carousel_autoplay !== false}
                seconds={Number(settings.home_carousel_seconds ?? 5)}
                onOpen={() => undefined}
              />
            </>
          ) : (
            <p className="adm-empty">Aucune carte visible maintenant : la section est masquée sur l’accueil.</p>
          ))}
      </section>
    </>
  )
}

function CarouselTiming({ settings, onSaved }: { settings: Partial<Settings>; onSaved: () => void }) {
  const [autoplay, setAutoplay] = useState(settings.home_carousel_autoplay !== false)
  const [seconds, setSeconds] = useState(Number(settings.home_carousel_seconds ?? 5))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <label className="adm-check">
        <input type="checkbox" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} />
        Défilement automatique
      </label>
      <label className="adm-field">
        <span>Durée d’affichage de chaque carte : {seconds} s</span>
        <input
          type="range"
          min={3}
          max={10}
          step={1}
          value={seconds}
          disabled={!autoplay}
          onChange={(e) => setSeconds(Number(e.target.value))}
        />
        <small>Le défilement s’arrête quelques secondes quand le client touche le carrousel.</small>
      </label>
      {error && <p className="adm-error">{error}</p>}
      <div className="adm-actions">
        <button
          className="adm-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              await adminSave("settings", { id: 1, home_carousel_autoplay: autoplay, home_carousel_seconds: seconds })
              onSaved()
            } catch (err) {
              setError(err instanceof Error ? err.message : "L’enregistrement a échoué.")
            } finally {
              setBusy(false)
            }
          }}
        >
          Enregistrer
        </button>
      </div>
    </>
  )
}

// Choix multiple dans une liste du catalogue, avec recherche
function MultiPick({
  label,
  options,
  value,
  onChange,
  empty,
}: {
  label: string
  options: { value: string; label: string }[]
  value: string[]
  onChange: (next: string[]) => void
  empty?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  const shown = options.filter((o) => fold(o.label).includes(fold(search)))
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v
  return (
    <div className="adm-field hca-pick">
      <span>{label}</span>
      <div className="hca-chosen">
        {value.map((v) => (
          <button key={v} type="button" onClick={() => onChange(value.filter((x) => x !== v))}>
            {labelOf(v)} <span aria-hidden="true">×</span>
          </button>
        ))}
        <button type="button" className="hca-add" onClick={() => setOpen((o) => !o)}>
          {open ? "Fermer" : value.length ? "Modifier" : "Choisir"}
        </button>
      </div>
      {open &&
        (options.length === 0 ? (
          <small>{empty ?? "Rien à choisir dans le catalogue."}</small>
        ) : (
          <div className="hca-options">
            {options.length > 8 && (
              <input placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} />
            )}
            <div>
              {shown.map((o) => (
                <label key={o.value} className="adm-check">
                  <input
                    type="checkbox"
                    checked={value.includes(o.value)}
                    onChange={(e) =>
                      onChange(e.target.checked ? [...value, o.value] : value.filter((x) => x !== o.value))
                    }
                  />
                  {o.label}
                </label>
              ))}
            </div>
          </div>
        ))}
    </div>
  )
}

function CardEditor({
  initial,
  onSave,
  onCancel,
  onDelete,
}: {
  initial: Partial<HomeCard>
  onSave: (row: Row) => Promise<void>
  onCancel: () => void
  onDelete?: () => Promise<void>
}) {
  useCatalogueVersion()
  const [row, setRow] = useState<Partial<HomeCard>>(initial)
  useSheet(onCancel)
  const dirty = JSON.stringify(row) !== JSON.stringify(initial)
  useEffect(() => {
    unsaved.current = dirty
    return () => {
      unsaved.current = false
    }
  }, [dirty])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof HomeCard>(key: K, value: HomeCard[K] | null) => setRow((r) => ({ ...r, [key]: value }))
  const target: ShopTarget = row.target ?? {}
  const setTarget = (next: ShopTarget) => set("target", next)
  const options = useMemo(() => targetOptions(), [])
  const count = productsForTarget(target).length
  const toOptions = (values: string[]) => values.map((v) => ({ value: v, label: v }))
  const field = (key: keyof HomeCard, label: string, type?: Field["type"], help?: string, required?: boolean) => (
    <FieldInput
      field={{ key, label, type, help, required }}
      value={row[key]}
      onChange={(value) => setRow((r) => ({ ...r, [key]: value }))}
    />
  )
  return (
    <form
      className="adm-form hca-editor"
      onSubmit={async (e: FormEvent) => {
        e.preventDefault()
        if (!row.title?.trim()) return setError("Indiquez un titre.")
        if (row.starts_at && row.ends_at && row.ends_at <= row.starts_at) {
          return setError("La fin d’affichage doit venir après le début.")
        }
        setBusy(true)
        setError(null)
        try {
          const clean = { ...row } as Row
          delete clean.created_at
          await onSave({ ...clean, name: row.name?.trim() || row.title.trim(), title: row.title.trim() })
        } catch (err) {
          setError(err instanceof Error ? err.message : "L’enregistrement a échoué.")
        } finally {
          setBusy(false)
        }
      }}
    >
      <div className="adm-panel hca-live">
        <small>Aperçu</small>
        <HomeCarousel
          preview
          cards={[{ ...(blankCard as HomeCard), ...row, id: "apercu", title: row.title || "Titre de la carte" } as HomeCard]}
          onOpen={() => undefined}
        />
        <small>
          {target.page === "createurs"
            ? "Cette carte ouvre la page des créateurs."
            : `${count} produit${count > 1 ? "s" : ""} dans la Boutique avec ces filtres.`}
        </small>
      </div>

      <section className="adm-panel adm-form">
        <h2>Contenu</h2>
        {field("name", "Nom interne", "text", "Visible uniquement dans l’administration.")}
        {field("title", "Titre affiché", "text", undefined, true)}
        {field("subtitle", "Sous-titre (facultatif)")}
        {field("image", "Image de fond", "image", "Format portrait conseillé, au moins 1000 px de large.")}
      </section>

      <section className="adm-panel adm-form">
        <h2>Mise en forme</h2>
        <FieldInput
          field={{ key: "text_position", label: "Position du texte", type: "select", required: true, options: cardPositions }}
          value={row.text_position}
          onChange={(v) => set("text_position", v as HomeCard["text_position"])}
        />
        <div className="adm-field">
          <span>Couleur du texte</span>
          <div className="hca-colors">
            {cardColors.map((c) => (
              <button
                key={c.value}
                type="button"
                className={row.text_color === c.value ? "is-on" : ""}
                onClick={() => set("text_color", c.value)}
              >
                <i style={{ background: c.value }} /> {c.label}
              </button>
            ))}
            <label>
              <input type="color" value={row.text_color ?? "#ffffff"} onChange={(e) => set("text_color", e.target.value)} />
              Autre
            </label>
          </div>
        </div>
        <label className="adm-field">
          <span>Dégradé sous le texte : {row.overlay ?? 45} %</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={row.overlay ?? 45}
            onChange={(e) => set("overlay", Number(e.target.value))}
          />
        </label>
      </section>

      <section className="adm-panel adm-form">
        <h2>Destination</h2>
        <label className="adm-check">
          <input
            type="checkbox"
            checked={target.page === "createurs"}
            onChange={(e) => setTarget(e.target.checked ? { page: "createurs" } : {})}
          />
          Ouvrir la page des créateurs (au lieu de la Boutique)
        </label>
        {target.page !== "createurs" && (
          <>
        <p className="adm-intro">
          Sans filtre, la carte ouvre tout le catalogue. Dans une même liste, un produit doit correspondre à l’un des
          choix ; entre les listes, à tous.
        </p>
        <label className="adm-check">
          <input type="checkbox" checked={Boolean(target.promo)} onChange={(e) => setTarget({ ...target, promo: e.target.checked })} />
          Produits en promotion
        </label>
        <label className="adm-check">
          <input type="checkbox" checked={Boolean(target.news)} onChange={(e) => setTarget({ ...target, news: e.target.checked })} />
          Nouveautés (collection Shopify « Nouveautés »)
        </label>
        <MultiPick
          label="Collections"
          options={options.collections}
          value={target.collections ?? []}
          onChange={(v) => setTarget({ ...target, collections: v })}
        />
        <MultiPick
          label="Catégories (type de produit)"
          options={toOptions(options.types)}
          value={target.types ?? []}
          onChange={(v) => setTarget({ ...target, types: v })}
        />
        <MultiPick
          label="Familles olfactives"
          options={toOptions(FAMILIES.map((f) => f.label))}
          value={target.families ?? []}
          onChange={(v) => setTarget({ ...target, families: v })}
        />
        <MultiPick
          label="Marques"
          options={toOptions(options.brands)}
          value={target.brands ?? []}
          onChange={(v) => setTarget({ ...target, brands: v })}
        />
        <MultiPick
          label="Tags Shopify"
          options={toOptions(options.tags)}
          value={target.tags ?? []}
          onChange={(v) => setTarget({ ...target, tags: v })}
          empty="Aucun tag n’est encore renseigné sur les produits dans Shopify."
        />
        {!targetIsEmpty(target) && (
          <button type="button" className="adm-link" onClick={() => setTarget({})}>
            Retirer tous les filtres (tout le catalogue)
          </button>
        )}
          </>
        )}
      </section>

      <section className="adm-panel adm-form">
        <h2>Publication</h2>
        <FieldInput
          field={{ key: "published", label: "Carte active", type: "bool" }}
          value={row.published}
          onChange={(v) => set("published", Boolean(v))}
        />
        {field("starts_at", "Début d’affichage (facultatif)", "datetime")}
        {field("ends_at", "Fin d’affichage (facultatif)", "datetime", "Pratique pour une opération commerciale.")}
        {field("position", "Position dans le carrousel", "number", "0 en premier. Vous pouvez aussi glisser les cartes dans la liste.")}
      </section>

      {error && (
        <p className="adm-error" role="alert">
          {error}
        </p>
      )}
      <div className="adm-actions">
        <button className="adm-primary" disabled={busy}>
          {busy ? "Enregistrement…" : "Enregistrer"}
        </button>
        <button type="button" className="adm-secondary" onClick={onCancel}>
          Annuler
        </button>
        {onDelete && (
          <button
            type="button"
            className="adm-danger"
            disabled={busy}
            onClick={async () => {
              if (!window.confirm("Supprimer définitivement cette carte ?")) return
              setBusy(true)
              try {
                await onDelete()
              } catch (err) {
                setError(err instanceof Error ? err.message : "La suppression a échoué.")
                setBusy(false)
              }
            }}
          >
            Supprimer
          </button>
        )}
      </div>
    </form>
  )
}
