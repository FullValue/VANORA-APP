// Contenus d'exemple du mode local (développement, sans clés Supabase) : la preview ressemble
// à une app où Vanora a tout activé. Rien d'ici ne part en production ni dans la base.
// Dès qu'une rubrique est modifiée dans l'admin locale, ce sont ses lignes enregistrées qui comptent.

const DAY = 24 * 3600 * 1000
// Un jour à venir, à heure fixe : les exemples restent « à venir » quel que soit le jour d'ouverture
const inDays = (days: number, hour: number, minutes = 0) => {
  const date = new Date(Date.now() + days * DAY)
  date.setHours(hour, minutes, 0, 0)
  return date
}
const dateLabel = (date: Date) =>
  date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) +
  " · " +
  date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ")

const address = "30 rue Henri Barbusse, Nanterre"

const settings = {
  id: 1,
  shop_name: "VANORA Parfums",
  address,
  // Comme sur le site : la carte cadeau se vend déjà, aux mêmes montants
  gift_cards_enabled: true,
  gift_card_amounts: "50, 100, 150, 200, 300",
  loyalty_enabled: true,
  loyalty_points_per_euro: 1,
  loyalty_intro: "Chaque euro dépensé vous rapporte un point, en boutique comme dans l’application.",
  vip_title: "Une relation privilégiée au parfum",
  vip_intro:
    "Le Cercle VANORA réunit nos clients les plus fidèles : avant-premières, soirées privées et attentions réservées.",
  vip_benefits: [
    "Places réservées aux événements de la boutique",
    "Avant-premières sur les nouvelles créations",
    "Un échantillon offert à chaque commande",
    "Un conseiller attitré, sur rendez-vous",
  ].join("\n"),
  vip_threshold_euros: 500,
  feature_advisor: true,
  feature_journal: true,
  feature_experiences: true,
  feature_launches: true,
  feature_vip: true,
}

const experiences = [
  {
    id: "exemple-decouverte",
    kicker: "Expérience en boutique",
    title: "Trouver votre signature",
    description:
      "Quarante-cinq minutes avec un conseiller pour explorer les familles olfactives, sentir une sélection faite pour vous et repartir avec trois échantillons.",
    duration_min: 45,
    location: address,
    price: null,
    payment_note: "Offert, sur réservation",
    image: "/vanora/films/giardini-di-toscana.jpg",
    video: "/vanora/films/giardini-di-toscana.mp4",
    max_participants: 2,
    position: 0,
    published: true,
  },
  {
    id: "exemple-atelier",
    kicker: "Atelier",
    title: "L’atelier des matières",
    description:
      "Oud, ambre, iris, vétiver : apprenez à reconnaître les grandes matières premières de la parfumerie de niche.",
    duration_min: 90,
    location: address,
    price: 35,
    payment_note: "Réglé en boutique, déduit de votre achat",
    image: "/vanora/journal/ambre.jpg",
    max_participants: 6,
    position: 1,
    published: true,
  },
  {
    id: "exemple-prive",
    kicker: "Cercle VANORA",
    title: "La boutique rien que pour vous",
    description: "Une heure en privé avec votre conseiller, avant l’ouverture, pour choisir sans vous presser.",
    duration_min: 60,
    location: address,
    price: null,
    payment_note: "Réservé aux membres du Cercle",
    image: "/vanora/journal/oriental.jpg",
    vip_only: true,
    max_participants: 2,
    position: 2,
    published: true,
  },
]

// Trois créneaux par expérience sur les deux prochaines semaines
const slots = experiences.flatMap((experience, e) =>
  [3, 6, 10].map((days, s) => ({
    id: `${experience.id}-creneau-${s}`,
    experience_id: experience.id,
    starts_at: inDays(days + e, [11, 15, 17][s], s === 1 ? 30 : 0).toISOString(),
    capacity: experience.max_participants,
    closed: false,
  })),
)

const launches = [
  {
    id: "exemple-sortie-1",
    brand: "Les Eaux Primordiales",
    title: "La prochaine création de la maison",
    description:
      "Une nouvelle composition rejoint bientôt la collection. Demandez à être prévenu dès son arrivée en boutique.",
    expected_label: "Début d’année",
    kicker: "Avant-première",
    notes: "Bergamote, Iris, Bois de santal",
    image: "/vanora/films/les-eaux-primordiales.jpg",
    video: "/vanora/films/les-eaux-primordiales.mp4",
    position: 0,
    published: true,
  },
  {
    id: "exemple-sortie-2",
    brand: "Simone Andreoli",
    title: "Un nouveau carnet de voyage",
    description: "La maison italienne prépare une création solaire, attendue chez VANORA au printemps.",
    expected_label: "Printemps",
    image: "/vanora/films/simone-andreoli.jpg",
    position: 1,
    published: true,
  },
]

const eventDates = [inDays(9, 19), inDays(17, 15), inDays(30, 19, 30)]
const vipEvents = [
  {
    id: "exemple-soiree-nouveautes",
    title: "Soirée découverte des nouveautés",
    date_label: dateLabel(eventDates[0]),
    description:
      "Une soirée en petit comité pour découvrir les dernières arrivées en boutique, guidés par notre équipe.\n\nDégustation olfactive, échanges autour des matières et coupe de bienvenue.",
    image: "/vanora/films/plume-impression.jpg",
    starts_at: eventDates[0].toISOString(),
    location: address,
    capacity: 24,
    price: null,
    max_per_booking: 2,
    booking_open: true,
    position: 0,
    published: true,
  },
  {
    id: "exemple-atelier-sillage",
    title: "Atelier : composer son sillage",
    date_label: dateLabel(eventDates[1]),
    description:
      "Un après-midi pour apprendre à superposer deux parfums et créer un sillage qui n’appartient qu’à vous.\n\nChaque participant repart avec son duo en format voyage.",
    image: "/vanora/journal/soleil-infidele.jpg",
    starts_at: eventDates[1].toISOString(),
    location: address,
    capacity: 12,
    price: 25,
    max_per_booking: 2,
    booking_open: true,
    position: 1,
    published: true,
  },
  {
    id: "exemple-nocturne",
    title: "Nocturne : les ambres et les ouds",
    date_label: dateLabel(eventDates[2]),
    description:
      "La boutique reste ouverte tard pour une traversée des orientaux : ambres, ouds et résines, de la plus douce à la plus intense.",
    image: "/vanora/journal/widian.jpg",
    starts_at: eventDates[2].toISOString(),
    location: address,
    capacity: 30,
    price: null,
    max_per_booking: 2,
    booking_open: true,
    position: 2,
    published: true,
  },
]

const announcements = [
  {
    id: "exemple-annonce-1",
    title: "Les événements VANORA arrivent",
    body: "Soirées, ateliers et nocturnes : retrouvez le programme sur l’accueil. Les places sont réservées aux membres du Cercle.",
    published_at: new Date(Date.now() - DAY).toISOString(),
    published: true,
  },
  {
    id: "exemple-annonce-2",
    title: "La carte cadeau est disponible",
    body: "De 50 € à 300 €, envoyée par e-mail à la personne de votre choix.",
    published_at: new Date(Date.now() - 4 * DAY).toISOString(),
    published: true,
  },
]

const rewards = [
  {
    id: "exemple-recompense-1",
    title: "Un échantillon au choix",
    points: 100,
    description: "2 ml de la création qui vous intrigue.",
    position: 0,
    published: true,
  },
  {
    id: "exemple-recompense-2",
    title: "10 € sur votre prochaine commande",
    points: 300,
    description: "À valoir en boutique ou dans l’application.",
    credit_euros: 10,
    position: 1,
    published: true,
  },
  {
    id: "exemple-recompense-3",
    title: "Un format voyage offert",
    points: 600,
    description: "10 ml, parmi une sélection de maisons.",
    position: 2,
    published: true,
  },
]

const seed: Record<string, unknown[]> = {
  settings: [settings],
  experiences,
  slots,
  launches,
  vip_events: vipEvents,
  announcements,
  rewards,
}

export const localSeed = (table: string): unknown[] => seed[table] ?? []
