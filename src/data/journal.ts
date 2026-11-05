// Journal des matières. Visuels issus du site (série « 14 juin » sur travertin, aperçu du Journal) ;
// l'article « L'art de choisir un parfum » reprend le texte de sections/vanora-journal-preview.liquid.
// Les parfums et matières associés à chaque article sont calculés depuis le catalogue.

export type JournalCategory = "matieres" | "guide" | "maisons"

export type JournalBlock = { title?: string; text?: string; quote?: string; image?: string }

export type JournalArticle = {
  id: string
  category: JournalCategory
  kicker: string
  title: string
  excerpt: string
  image: string
  video?: string
  minutes: number
  // Famille de notes (clé de noteFamilies) pour les matières phares
  family?: string
  // Collection Shopify ou liste de produits mis en avant en fin d'article
  collection?: string
  products?: string[]
  body: JournalBlock[]
}

export const journalCategories: { key: JournalCategory | "all"; label: string }[] = [
  { key: "all", label: "Tout" },
  { key: "matieres", label: "Les matières" },
  { key: "guide", label: "Le guide" },
  { key: "maisons", label: "Les maisons" },
]

const matiere = (
  id: string,
  title: string,
  excerpt: string,
  family: string | undefined,
  collection: string | undefined,
  body: JournalBlock[],
): JournalArticle => ({
  id,
  category: "matieres",
  kicker: "Les matières",
  title,
  excerpt,
  image: `/vanora/journal/${id}.jpg`,
  minutes: 4,
  family,
  collection,
  body,
})

export const journal: JournalArticle[] = [
  {
    id: "guide",
    category: "guide",
    kicker: "Le guide",
    title: "L’art de choisir un parfum",
    excerpt:
      "Une invitation à prendre le temps, à explorer et à trouver une fragrance qui vous ressemble.",
    image: "/vanora/journal/guide.jpg",
    minutes: 5,
    collection: "nos-meilleures-ventes",
    body: [
      {
        text: "Un parfum se découvre comme une rencontre. Il se choisit avec le temps, l’envie et un peu de curiosité.",
      },
      {
        title: "Commencer par une envie",
        text: "Une promenade en forêt, un bouquet fraîchement cueilli, la douceur d’un souvenir. Choisir un parfum peut commencer par une image ou une émotion. Prenez le temps de nommer ce qui vous attire.",
      },
      {
        title: "Explorer les univers olfactifs",
        text: "Boisé, floral, frais ou ambré : ces univers sont des portes d’entrée pour parcourir notre sélection. Ils invitent à découvrir des créations et à affiner ses envies.",
      },
      { quote: "Le plaisir de la découverte fait partie du choix." },
      {
        title: "Faire de la découverte un moment à soi",
        text: "En boutique, nos conseillers vous accompagnent dans l’exploration des maisons et de leurs créations. Partagez vos goûts, vos souvenirs et les occasions pour lesquelles vous recherchez un parfum.",
      },
    ],
  },
  matiere(
    "boise",
    "L’univers des accords boisés",
    "Matières, textures, souvenirs : une promenade dans l’un des univers de Vanora.",
    "bois",
    "parfums-boises",
    [
      {
        text: "Les bois donnent au parfum sa charpente. Secs ou crémeux, fumés ou résineux, ils prolongent le sillage et ancrent les notes plus volatiles.",
      },
      {
        title: "Des bois aux mille textures",
        text: "Le cèdre apporte une sécheresse presque crayonnée, le santal une rondeur lactée, le vétiver une terre humide et racinaire. L’oud, plus animal et plus sombre, signe les compositions les plus intenses.",
      },
      { quote: "Un bois se porte comme une étoffe : il réchauffe sans peser." },
      {
        title: "Le porter",
        text: "Toute l’année, à toute heure. Les accords boisés se marient aux agrumes le jour et aux ambres le soir.",
      },
    ],
  ),
  matiere(
    "floral",
    "Le parfum, un souvenir en fleurs",
    "Rose, jasmin, tubéreuse : les fleurs racontent mieux que tout le temps qui passe.",
    "fleur",
    "parfums-floraux",
    [
      {
        text: "La fleur est la matière la plus ancienne de la parfumerie. Elle se décline en bouquets lumineux ou en soliflores qui explorent une seule fleur sous toutes ses facettes.",
      },
      {
        title: "Fleurs blanches, fleurs poudrées",
        text: "Jasmin, tubéreuse et fleur d’oranger forment la famille solaire et capiteuse des fleurs blanches. Rose, iris et violette penchent vers une douceur plus poudrée.",
      },
      {
        title: "Le porter",
        text: "Un floral frais pour le jour, une fleur blanche plus opulente pour le soir et les occasions.",
      },
    ],
  ),
  matiere(
    "hesperide",
    "Hespéridés, l’éclat des agrumes",
    "Bergamote, citron, mandarine : la fraîcheur qui ouvre les compositions.",
    "agrume",
    "parfums-hesperides",
    [
      {
        text: "Les hespéridés tirent leur nom du jardin des Hespérides et de ses pommes d’or. Ce sont les notes de tête par excellence : vives, pétillantes et fugaces.",
      },
      {
        title: "Une fraîcheur à retenir",
        text: "Pressées à froid, les écorces livrent des huiles très volatiles. Les parfumeurs les accompagnent de bois ou de muscs pour prolonger leur lumière.",
      },
      {
        title: "Le porter",
        text: "Aux beaux jours, au réveil, après le sport. Une vaporisation sur les vêtements prolonge leur éclat.",
      },
    ],
  ),
  matiere(
    "ambre",
    "L’ambre, une chaleur dorée",
    "Benjoin, ciste, labdanum : des résines qui enveloppent la peau.",
    "ambre",
    "parfums-ambres",
    [
      {
        text: "En parfumerie, l’ambre n’est pas une matière unique mais un accord : une chaleur résineuse, souvent vanillée, construite autour du benjoin, du ciste et du labdanum.",
      },
      {
        title: "Résines et baumes",
        text: "Récoltées sur l’écorce des arbres, les résines apportent une profondeur douce et une excellente tenue. L’ambre gris, plus salin, en est un cousin marin.",
      },
      { quote: "Un accord ambré se reconnaît à la chaleur qu’il laisse sur la peau." },
    ],
  ),
  matiere(
    "oriental",
    "Oud et encens, les orientaux",
    "Des fumées sacrées aux bois précieux : l’intensité des parfums d’Orient.",
    undefined,
    "parfums-orientaux",
    [
      {
        text: "Les parfums orientaux associent résines, épices, bois précieux et fumées. Ils sont parmi les plus intenses et les plus tenaces de la parfumerie.",
      },
      {
        title: "L’encens et l’oud",
        text: "L’encens, ou oliban, apporte une fumée claire et minérale. L’oud, issu du bois d’agar, offre une profondeur animale et boisée très recherchée.",
      },
      {
        title: "Le porter",
        text: "En soirée et à la saison froide. Une à deux vaporisations suffisent.",
      },
    ],
  ),
  matiere(
    "epice",
    "Les épices, un voyage en flacon",
    "Safran, cardamome, poivre : des notes qui réveillent et réchauffent.",
    "epice",
    undefined,
    [
      {
        text: "Les épices ont tracé les premières routes du parfum. Elles se divisent en épices fraîches, comme le poivre rose ou la cardamome, et en épices chaudes, comme la cannelle ou le clou de girofle.",
      },
      {
        title: "Relever une composition",
        text: "En petite touche, une épice réveille un floral ou un boisé. En dose plus généreuse, elle devient la signature d’un parfum.",
      },
    ],
  ),
  matiere(
    "cuir",
    "Le cuir, une élégance sombre",
    "Daim, tabac, bouleau : le cuir se raconte en nuances.",
    "cuir",
    "parfums-cuires",
    [
      {
        text: "L’accord cuir est né de la parfumerie des gantiers, qui parfumaient les peaux pour en adoucir l’odeur. Il évoque aujourd’hui l’élégance et la sensualité.",
      },
      {
        title: "Du daim au cuir de Russie",
        text: "Le daim est doux et poudré, le cuir de Russie fumé et goudronné grâce au bouleau. Le tabac et l’iris l’accompagnent souvent.",
      },
    ],
  ),
  matiere(
    "aromatique",
    "Les aromatiques, un jardin d’herbes",
    "Lavande, sauge, romarin : la fraîcheur verte des plantes.",
    "vert",
    "parfums-aromatiques",
    [
      {
        text: "Les notes aromatiques viennent des herbes de garrigue et du potager. Elles apportent une fraîcheur verte, propre et légèrement camphrée.",
      },
      {
        title: "Le porter",
        text: "Une famille de jour, idéale au printemps et en été, souvent associée aux agrumes et aux bois clairs.",
      },
    ],
  ),
  matiere(
    "musc",
    "Les muscs, une seconde peau",
    "Doux, propres, enveloppants : les muscs prolongent l’intimité du parfum.",
    "musc",
    "parfums-musques",
    [
      {
        text: "Les muscs blancs utilisés aujourd’hui sont des molécules de synthèse : elles remplacent l’ancien musc animal et apportent une douceur de linge propre et de peau.",
      },
      {
        title: "Le fixateur discret",
        text: "Placés en note de fond, les muscs ralentissent l’évaporation des autres matières et rendent le sillage plus intime.",
      },
    ],
  ),
  matiere(
    "gourmand",
    "Gourmands, la douceur assumée",
    "Vanille, caramel, praliné : des parfums qui se savourent.",
    "gourmand",
    "parfums-gourmands",
    [
      {
        text: "La famille gourmande s’inspire de la pâtisserie et de la confiserie. Elle s’est imposée dans les années 1990 et se décline aujourd’hui avec beaucoup de raffinement.",
      },
      {
        title: "Au-delà du sucre",
        text: "La vanille, la fève tonka et l’amande se marient aux bois, aux épices ou aux fleurs pour éviter l’excès de sucre.",
      },
    ],
  ),
  matiere(
    "fruite",
    "Fruités, la gourmandise acidulée",
    "Pêche, figue, fruits rouges : la vitalité des fruits mûrs.",
    "fruit",
    "parfums-fruites",
    [
      {
        text: "Les notes fruitées apportent de la jutosité et de la joie. Elles sont presque toujours recréées par accord, car les fruits ne livrent pas d’essence naturelle.",
      },
      {
        title: "Le porter",
        text: "Pour le jour et la belle saison. Les fruits sombres, prune ou cassis, se portent aussi le soir.",
      },
    ],
  ),
  {
    id: "widian",
    category: "maisons",
    kicker: "Les maisons",
    title: "Widian, la lumière des Émirats",
    excerpt:
      "Des oasis d’Abu Dhabi aux grandes capitales : une maison qui compose des voyages.",
    image: "/vanora/journal/widian.jpg",
    minutes: 3,
    collection: "widian",
    body: [
      {
        text: "Chez Widian, chaque parfum porte le nom d’un lieu. Liwa s’inspire des couleurs irisées d’une oasis située au cœur d’Abu Dhabi ; Hili, composé par Jordi Fernández, fait rencontrer les fleurs blanches, la vanille et les facettes crémeuses du lait de coco.",
      },
      {
        title: "Une collection de destinations",
        text: "Sahara explore un accord ambré et épicé autour du safran, London mêle le thé au cuir, New York s’ouvre sur la bergamote et la mandarine.",
      },
    ],
  },
  {
    id: "soleil-infidele",
    category: "maisons",
    kicker: "Les maisons",
    title: "Soleil Infidèle, de Laurent Mazzone",
    excerpt: "Une partition solaire, à la sensualité exotique et magnétique.",
    image: "/vanora/journal/soleil-infidele.jpg",
    minutes: 2,
    products: ["soleil-infidele"],
    collection: "laurent-mazzone",
    body: [
      {
        text: "Une partition solaire, à la sensualité exotique et magnétique. Un concentré de voyage en flacon, aux couleurs bleu turquoise d’une plage à l’autre bout du monde.",
      },
    ],
  },
  {
    id: "maison-magistral",
    category: "maisons",
    kicker: "Les maisons",
    title: "Maison Magistral, trois films",
    excerpt: "Golden Boa, Black Sativa, Sweet Venin : une maison qui se regarde autant qu’elle se sent.",
    image: "/vanora/editorial/magistral-hero.jpg",
    video: "/vanora/editorial/magistral-hero.mp4",
    minutes: 2,
    collection: "maison-magistral",
    body: [
      {
        text: "Maison Magistral accompagne chacune de ses créations d’un film. Golden Boa, Black Sativa et Sweet Venin y prennent la forme de courts récits visuels.",
      },
    ],
  },
]
