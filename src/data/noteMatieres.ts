// Associe chaque note du catalogue (756 libellés, fautes comprises) à une illustration.
// L'ordre compte : la règle la plus précise d'abord (« poivre rose » avant « rose »).
export type NoteArtKey =
  | "bergamote" | "citron" | "citronVert" | "orange" | "mandarine" | "pamplemousse"
  | "neroli" | "jasmin" | "tubereuse" | "rose" | "pivoine" | "iris" | "violette"
  | "ylang" | "geranium" | "muguet" | "lys" | "osmanthus" | "fleur"
  | "vanille" | "tonka" | "amande" | "cafe" | "cacao" | "noisette"
  | "ambre" | "encens" | "myrrhe" | "labdanum" | "ambreGris"
  | "santal" | "cedre" | "oud" | "gaiac" | "bois" | "vetiver" | "patchouli" | "mousse" | "conifere"
  | "musc" | "poudre" | "aldehyde" | "cuir" | "tabac"
  | "safran" | "poivreRose" | "poivreNoir" | "cardamome" | "cannelle" | "girofle" | "muscade" | "gingembre" | "epices"
  | "framboise" | "cassis" | "cerise" | "fraise" | "pomme" | "poire" | "peche" | "prune" | "figue" | "ananas" | "mangue" | "melon" | "fruit"
  | "coco" | "miel" | "caramel" | "lait" | "alcool" | "lavande" | "herbes" | "the" | "feuille" | "marin"

const rules: [NoteArtKey, RegExp][] = [
  ["poivreRose", /poivre rose|baies? roses?|schinus/],
  ["poivreNoir", /poivre|sichuan|timut/],
  ["muscade", /muscade/],
  ["musc", /\bmuscs?\b|ambrette|cetalox|civette|peau|castoreum|animal/],
  ["neroli", /neroli|fleurs? d.?oranger|petit.?grain|bigarade|biragade/],
  ["bergamote", /bergamote/],
  ["citronVert", /citron vert|lime|combava|kaffir/],
  ["citron", /citron|cedrat|yuzu|verveine|agrume|hesperid/],
  ["pamplemousse", /pamplemousse|pomelo/],
  ["mandarine", /mandarine|madarine|tangerine|clementine/],
  ["orange", /orange/],
  ["santal", /santal/],
  ["cedre", /cedre|cedar/],
  ["oud", /\boud\b|bois d.?agar|agarwood/],
  ["gaiac", /gaiac|palissandre|bois de rose|bouleau|\bcade\b/],
  ["conifere", /sapin|\bpin\b|cypres|genevrier|baie de genievre|myrte/],
  ["tubereuse", /tubereuse|gardenia|frangipan|tiare|magnolia|fleurs? blanche/],
  ["jasmin", /jasmin|hedione|paradisone/],
  ["ylang", /ylang|mimosa|immortelle|davana/],
  ["pivoine", /pivoine|orchidee|cyclamen|freesia|lotus|lotier/],
  ["rose", /\brose|rosat/],
  ["iris", /iris|\borris\b/],
  ["violette", /feuilles? de violette|violette|heliotrope/],
  ["geranium", /geranium/],
  ["muguet", /muguet/],
  ["lys", /\blys\b|\blis\b/],
  ["osmanthus", /osmanthus/],
  ["vanille", /vanill/],
  ["tonka", /tonka|coumarine/],
  ["amande", /amande|pistache|sesame|\bnoix\b(?! de coco)/],
  ["cafe", /cafe|cappuccino/],
  ["cacao", /cacao|chocolat/],
  ["noisette", /noisette|praline|fruits secs/],
  ["ambreGris", /ambre gris|ambroxan|ambrofix|cashmeran|amberwood|georgywood|iso e/],
  ["encens", /encens|oliban|elemi|fumee|papier d.?armenie/],
  ["myrrhe", /myrrhe|styrax|baume|tolu|gurjum/],
  ["labdanum", /labdanum|ciste|benjoin/],
  ["ambre", /ambr/],
  ["patchouli", /patchouli/],
  ["vetiver", /vetiver|cypriol|racine|carotte/],
  ["mousse", /mousse(?! de lait)|lichen/],
  ["cuir", /cuir|daim|suede/],
  ["tabac", /tabac|cannabis/],
  ["safran", /safran/],
  ["cardamome", /cardamome/],
  ["cannelle", /cannelle|canelle|cinnamon|cumin/],
  ["girofle", /girofle|giroffle|badiane|anis/],
  ["gingembre", /gingembre/],
  ["epices", /epice|coriand/],
  ["framboise", /framboise|fruits? rouge|grenade|mure|groseille/],
  ["cassis", /cassis|myrtille|raisin|cranberry/],
  ["cerise", /cerise|griotte/],
  ["fraise", /fraise|barbe a papa/],
  ["poire", /poire|coing/],
  ["pomme", /pomme/],
  ["peche", /peche|abricot|nectarine/],
  ["prune", /prune|datte|rhubarbe/],
  ["figue", /figu/],
  ["ananas", /ananas/],
  ["mangue", /mangue|passion|goyave|litchi|banane|fruits? exotique/],
  ["melon", /melon|pasteque/],
  ["fruit", /fruit/],
  ["coco", /\bcoco\b|tropical/],
  ["miel", /miel|cire/],
  ["caramel", /caramel|tof+ee|sucre|cassonade|guimauve|popcorn|madeleine|riz/],
  ["lait", /\blait|creme|linge/],
  ["alcool", /rhum|cognac|brandy|liqueur|champagne|whisky|vin\b/],
  ["lavande", /lavande|lavandin/],
  ["herbes", /basilic|menthe|romarin|sauge|thym|estragon|armoise|absinthe|angelique|eucalyptus|mate|galbanum|herbe/],
  ["the", /\bthe\b/],
  ["feuille", /feuille|vert|fougere|tomate/],
  ["marin", /marin|\bsel\b|aquati|ozon|algue|embrun|pluie|iod|solaire/],
  ["poudre", /poudr/],
  ["aldehyde", /aldehyde/],
  ["bois", /bois|papyrus|amyris|akigalawood|boise/],
  ["fleur", /fleur|floral|petale/],
]

// Teinte du médaillon, posée derrière l'illustration
const groundOf: Partial<Record<NoteArtKey, string>> = {}

export function noteArtKey(note: string): NoteArtKey | null {
  const n = note
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'")
    .replace(/œ/g, "oe")
  return rules.find(([, re]) => re.test(n))?.[0] ?? null
}

export { groundOf }
