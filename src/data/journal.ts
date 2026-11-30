// Journal : les articles sont rédigés et publiés par Vanora dans l'admin (table « articles »).
// L'app n'embarque aucun article : sans article publié, le Journal n'apparaît pas.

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

// Rempli au chargement avec les articles publiés par Vanora
export const journal: JournalArticle[] = []
