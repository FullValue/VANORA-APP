-- Journal : les articles du blog du site (vanora-parfums.com/blogs/infos) et la capsule vidéo des Eaux Primordiales
-- (vanora-parfums.com/pages/capsules), repris le 9 décembre 2026.
-- À exécuter une fois dans Supabase → SQL Editor. Un article déjà présent (même identifiant) n'est pas modifié :
-- les retouches faites dans l'admin sont conservées. Un article avec une vidéo apparaît dans l'onglet « Vidéos ».

insert into articles (id, category, kicker, title, excerpt, image, video, minutes, collection, body, position, published)
values
  ('capsule-les-eaux-primordiales', 'maisons', 'Capsule', 'Dans la maison des Eaux Primordiales', 'Une maison de pierre blanche, un atelier où tout se fabrique de A à Z, et un créateur qui ouvre ses portes.', '/vanora/films/les-eaux-primordiales.jpg', 'https://vanora-parfums.com/cdn/shop/t/13/assets/vanora-capsule-eaux-primordiales.mp4?v=72976135168808879151795039155', 4, 'les-eaux-primordiales', 'Vanora vous emmène dans les coulisses des Eaux Primordiales, là où naissent des parfums pensés comme des expériences.

## Les reportages Vanora

Des maisons, des ateliers, des mains. Nous partons à la rencontre de ceux qui font les parfums que nous aimons, et nous vous ramenons leurs histoires en quelques minutes.', 0, true),
  ('laboratoire-parfum-comprendre-nouvelles-matieres', 'matieres', 'Matières', 'Du laboratoire au parfum : comprendre les nouvelles matières', 'Une nouvelle matière parfumante peut ouvrir des pistes de création. Mais que change-t-elle réellement, et dans quels produits peut-elle être utilisée ?', 'https://vanora-parfums.com/cdn/shop/articles/ingredients-firgood.thumb.800.480.jpg?v=1795057520', null, 2, null, 'Avant de relier une innovation à un parfum, il faut comprendre son procédé, son usage annoncé et les limites des informations disponibles.

## Extraire autrement : l’exemple de Firgood®

dsm-firmenich décrit Firgood® comme une technologie d’extraction utilisant des ondes électromagnétiques et l’eau présente dans la biomasse. Le fournisseur présente notamment des extraits de poire, de poivre rose et de lavandin. Selon sa documentation, le procédé n’emploie pas de solvant organique d’extraction. L’intérêt olfactif doit se lire matière par matière, plutôt que se résumer à une formule publicitaire.

Ces indications décrivent la technologie du fournisseur. Elles ne constituent pas une analyse indépendante de l’empreinte environnementale de chaque extrait.

## Une innovation de diffusion n’est pas nécessairement destinée à la peau

Le 23 juin 2026, Givaudan a annoncé Scentaurus™ Aquamelon, un précurseur conçu pour les soins capillaires. L’entreprise explique que l’oxygène déclenche une libération progressive de molécules odorantes, avec un profil vert, fruité et floral. Elle mentionne également des applications pour l’entretien du linge.

C’est une information intéressante sur la recherche parfumante. Ce n’est pas une preuve que cette technologie est utilisée dans un parfum vendu chez Vanora, ni qu’elle peut être transposée telle quelle à un parfum pour la peau.

## Avant de parler d’une nouvelle matière

Trois questions guident notre lecture : quelle est la source et sa date ? Quel usage le fabricant annonce-t-il ? Quelles propriétés sont documentées, et lesquelles restent des appréciations ou des pistes de recherche ?

Un lien commercial avec une référence de notre sélection ne sera proposé que si l’information est étayée. À défaut, le sujet garde sa place comme découverte et explication, sans attribution de composition à un flacon.

## Notre angle

Comprendre une matière doit aider à explorer la parfumerie, pas compliquer le choix d’un parfum. Le journal pourra relier ces décryptages aux pages de la bibliothèque lorsqu’elles seront prêtes, en distinguant informations du fabricant, explications éditoriales et essais réellement réalisés par l’équipe.

## Sources et vérification

Documentation des fabricants consultée le 8 septembre 2026. Aucun essai en laboratoire Vanora n’a été réalisé pour ce texte.

· dsm-firmenich — technologie Firgood®

· Givaudan — annonce Scentaurus™ Aquamelon, 23 juin 2026

Photo : dsm-firmenich (Firgood®).', 1, true),
  ('pitti-fragranze-2026-florence-parfumerie-niche', 'guide', 'Actualité', 'Pitti Fragranze 2026 : la parfumerie de niche devient mondiale', 'Du 11 au 13 septembre 2026, la Stazione Leopolda de Florence, ancienne gare du XIXe siècle, accueillait la 24e édition de Pitti Fragranze. Le thème de l’année : Cura, le soin.', 'https://vanora-parfums.com/cdn/shop/articles/hFSIywD49RPsKGkzBCVXF6p7LmWCmkiHBZDNSI4Q.png?v=1795057277', null, 2, null, 'Plus de 260 marques étaient présentes, et quelque 2 200 acheteurs venus de plus de 50 pays.

## La niche continue de surperformer

L’observatoire présenté pendant le salon donne le ton : 54 % des marques interrogées déclarent une croissance supérieure à 5 % sur un an, contre 45 % l’année précédente. La parfumerie de niche et de luxe progresserait de 9 à 13 % par an, quand le grand public et les parfums de créateurs plafonnent autour de 2 à 6 %. Les grands groupes l’ont bien compris : L’Oréal a finalisé fin mars 2026 le rachat de Kering Beauté, qui inclut la maison Creed.

## Le centre de gravité se déplace

Environ 75 % des exposants venaient de l’extérieur de l’Italie. La parfumerie n’est plus seulement française ou italienne : créateurs, matières et rituels voyagent. Un espace entier était dédié à la création coréenne, avec des maisons qui construisent leur identité autour de la nature, de la mémoire et du multisensoriel. L’une d’elles a même composé un parfum inspiré de la terre du mont Jirisan. Les marques africaines étaient également très attendues.

## Le gourmand devient convivial

Le gourmand reste incontournable, mais il se partage : une marque servait à manger sur son stand, une autre proposait une glace inspirée de ses notes, une troisième un parfum de cupcake au citron. L’odeur de la nourriture devient prétexte à l’hospitalité et au lien.

## Le parfum se vit avant de s’acheter

Ateliers, jeux olfactifs, clubs de parfum, voyages de sourcing : la boutique devient un lieu d’expérience. Une marque suédoise demande même 599 secondes d’immersion avant tout achat. Comme le résumait une intervenante, le parfum est physique, l’achat vient ensuite. Le flacon, enfin, devient un objet à part entière : formes sculpturales, pierres précieuses serties, verre façon cristal.

## Notre lecture

C’est exactement la philosophie de Vanora : prendre le temps de sentir, d’essayer sur la peau, d’échanger. Le parfum de niche ne se choisit pas sur une fiche produit, il se découvre. Notre boutique et nos échantillons sont faits pour cela.

Sources : BeautyMatter, I’m Firenze Digest, WWD.

Photo : BeautyMatter.', 2, true),
  ('allergenes-parfum-etiquette-reglementation-2026', 'guide', 'Actualité', 'Allergènes : ce qui change sur l’étiquette de votre parfum depuis juillet 2026', 'Retournez un flacon ou son étui : sous la mention « Parfum » ou « Fragrance », vous trouverez une liste de noms comme Linalool, Limonene ou Coumarin. Ce sont les allergènes à déclarer obligatoirement.', 'https://vanora-parfums.com/cdn/shop/articles/CT5QJCl4M6tZLUwPBKhyPiZI3th92qgX6sB4DFiE.jpg?v=1795057280', null, 2, null, 'Et depuis l’été 2026, cette liste s’allonge nettement.

## De 26 à plus de 80 allergènes

Le règlement européen (UE) 2023/1545 a modifié l’annexe III du règlement Cosmétiques. Jusqu’ici, 26 substances parfumantes devaient être mentionnées au-delà d’un certain seuil. Le nouveau texte porte cette liste à environ 80 entrées (on lit 80, 81 ou 82 selon la façon de compter les regroupements). Y figurent désormais de nombreuses huiles essentielles et extraits naturels, comme certaines essences d’agrumes, de rose ou de jasmin.

## Le calendrier

· Depuis le 31 juillet 2026, tout nouveau produit mis sur le marché européen doit afficher le nouvel étiquetage.

· Jusqu’au 31 juillet 2028, les produits déjà sur le marché avant cette date peuvent encore être vendus avec l’ancienne étiquette.

Pendant cette période de transition, vous pourrez donc trouver côte à côte, pour un même parfum, des étuis avec l’ancienne et la nouvelle liste. Ce n’est pas le signe d’une reformulation.

## Comment lire cette liste

La présence d’un allergène ne signifie pas qu’un parfum est dangereux : ces substances ne posent problème qu’aux personnes qui y sont sensibilisées. Les seuils sont bas : un allergène doit être indiqué dès 0,001 % dans un produit qui reste sur la peau, ce qui est le cas d’un parfum. Beaucoup d’allergènes sont d’ailleurs naturellement présents dans les huiles essentielles : un parfum riche en naturels affichera souvent une liste plus longue.

## Nos conseils

Si vous avez une allergie connue, vérifiez le nom exact de la substance sur l’étui et faites toujours un essai sur une petite zone de peau avant d’adopter un nouveau parfum. En cas de doute, demandez un échantillon : c’est la meilleure façon d’apprivoiser une création sans risque. Notre équipe peut aussi vous aider à identifier des parfums adaptés.

Sources : CIRS Group, Coslaw, BeautyMatter.

Photo : BeautyMatter.', 3, true),
  ('muscs-blancs-galaxolide-nouveaux-muscs-2026', 'matieres', 'Matières', 'Les muscs de demain : pourquoi l’odeur de « peau propre » est en train de changer', 'Si un parfum vous évoque une peau fraîchement lavée, du linge séché au soleil ou un pull en cachemire, il y a de fortes chances qu’il contienne des muscs blancs.', 'https://vanora-parfums.com/cdn/shop/articles/4e949f_55bb77d72080444ba9e830388939a28c_mv2.jpg?v=1795057270', null, 2, null, 'Ces molécules de synthèse sont la colonne vertébrale de la parfumerie moderne : elles prolongent la tenue, adoucissent les accords et laissent ce sillage enveloppant que l’on aime retrouver sur un col.

## Galaxolide, un pilier sous surveillance

Parmi elles, le Galaxolide (HHCB) est l’un des muscs les plus utilisés au monde, en lessive comme en parfum fin. Il fait aujourd’hui l’objet d’un examen réglementaire attentif. En Europe, plusieurs cabinets spécialisés font état d’un avis du comité d’évaluation des risques de l’Agence européenne des produits chimiques, rendu en 2026, qui recommanderait de le classer comme toxique pour la reproduction, ce qui ouvrirait la voie à une interdiction dans les cosmétiques. Le calendrier exact reste à confirmer, mais l’industrie, elle, n’a pas attendu : la relève est déjà sur les mouillettes.

## Les nouveaux muscs présentés en 2026

Au SIMPPAR de Grasse, IFF a présenté plusieurs réponses :

· Orionide Oliffac, une base musquée aux facettes propres, onctueuses et florales, conçue pour retrouver les effets du Galaxolide ;

· Luminide, un musc renouvelable et vegan, au profil lumineux et poudré ;

· Pomarina, une molécule captive fruitée (pomme, poire) qui augmente la diffusion des notes de tête et de cœur.

Chez dsm-firmenich, c’est Vulcanolide, un musc de la maison, qui porte le sillage chaud et sensuel de Fleur de Papier, le parfum manifeste de son projet Flowers Are Watching Us.

## Musc ou muscs ?

Il n’existe pas un musc, mais des familles : macrocycliques, polycycliques, alicycliques… Chacune a sa texture, de la plus savonneuse à la plus charnelle. Les parfumeurs les superposent comme on superpose des voiles. Le remplacement d’une molécule aussi répandue que le Galaxolide ne se fait donc pas d’un coup : il faut retrouver à la fois l’odeur, la puissance et la tenue.

## Notre conseil

Les parfums « peau » restent l’une des plus belles façons de porter un parfum au quotidien. Pour les apprécier, vaporisez-les sur la peau plutôt que sur une mouillette, et attendez une heure : c’est souvent à ce moment-là que les muscs révèlent leur douceur. Nos conseillers peuvent vous orienter vers les créations musquées de la sélection Vanora.

Sources : Premium Beauty News, dsm-firmenich, Claritas Regulatory.

Photo : Claritas Regulatory.', 4, true),
  ('intelligence-artificielle-parfumerie-osmo-molecules', 'guide', 'Actualité', 'L’intelligence artificielle invente-t-elle les parfums de demain ?', 'Le 23 juin 2026, au World Perfumery Congress de Monterey, en Californie, s’est tenue une vente inédite : la start-up américaine Osmo a mis aux enchères dix molécules odorantes brevetées, découvertes grâce à l’intelligence artificielle.', 'https://vanora-parfums.com/cdn/shop/articles/osmo-ai-fragrance-molecules.jpg?v=1795057274', null, 2, null, 'Le gagnant de chaque lot obtient le droit exclusif de les utiliser, comme une molécule captive.

## Osmo, la start-up qui veut « numériser » l’odorat

Fondée par Alex Wiltschko, neuroscientifique passé par Google Brain, Osmo a levé 70 millions de dollars en février 2026, pour un total de 130 millions. La société parle d’« intelligence olfactive » : des modèles entraînés à prédire l’odeur d’une molécule à partir de sa structure, capables d’évaluer des milliards de candidats avant même de les synthétiser. Elle affirme avoir développé plus de quarante nouvelles molécules.

Parmi celles proposées aux enchères :

· Glossine, une note florale de type jasmin, annoncée pour sa longue tenue sur la peau et les tissus ;

· Melonpop, qui cherche à restituer le caractère fruité et multicouche du melon cantaloup ;

· Tonkacloud, une note chaude et gourmande proposée comme alternative à la coumarine, ingrédient dont l’usage est de plus en plus encadré.

## Les grands laboratoires n’ont pas attendu

L’IA n’est pas l’apanage des start-up. Les quatre grands groupes, Givaudan, dsm-firmenich, IFF et Symrise, l’intègrent déjà à leur travail. Givaudan utilise son système Carto pour aider ses parfumeurs à affiner leurs formules ; dsm-firmenich s’appuie sur EcoScent Compass pour intégrer l’impact environnemental dès la création. Pour les parfumeurs, ces outils règlent surtout des questions techniques (stabilité, coût, conformité) afin de libérer du temps pour la création.

## Et le parfumeur dans tout ça ?

Une machine peut proposer une molécule qui sent le jasmin. Elle ne sait pas pourquoi un jasmin vous rappelle une nuit d’été à Grasse. L’IA élargit la palette ; elle ne compose pas l’émotion. Le sujet reste d’ailleurs débattu chez les amateurs, et c’est sain : la parfumerie de niche s’est construite sur la signature d’un auteur, et c’est ce regard humain que nous continuons de rechercher dans notre sélection.

Sources : Glossy, Premium Beauty News, Trellis.

Photo : Glossy.', 5, true),
  ('dsm-firmenich-heliobliss-flowers-are-watching-us', 'matieres', 'Matières', 'Heliobliss et « Flowers Are Watching Us » : dsm-firmenich réinvente la fleur en parfumerie', 'On croit tout connaître des parfums floraux. dsm-firmenich, l’un des géants de la composition, a voulu prouver le contraire.', 'https://vanora-parfums.com/cdn/shop/articles/dsm-firmenich-unveils-flowers-are-watching-us.thumb.800.480.png?v=1795057265', null, 2, null, 'En juin 2026, à Paris, le groupe a dévoilé Flowers Are Watching Us, une expérience à la fois artistique et olfactive qui part d’une idée : la fleur n’est pas un objet de beauté figé, mais un être vivant qui s’adapte à son environnement.

## Une nouvelle molécule : Heliobliss

Au centre du projet se trouve Heliobliss, présentée comme une nouvelle molécule captive. « Captive » signifie que dsm-firmenich en garde l’exclusivité : seuls ses parfumeurs peuvent l’utiliser dans leurs créations. C’est l’un des moyens les plus puissants pour une maison de composition de signer un parfum. Le groupe n’a pas encore détaillé sa structure chimique, mais l’a placée au cœur d’une fleur lumineuse et aérienne.

## Fleur de Papier, la fleur qui n’existe pas

Pour l’illustrer, deux parfumeuses maison, Amandine Clerc-Marie et Coralie Spicher, ont composé Fleur de Papier avec le sculpteur Junior Fritz Jacquet, qui travaille le papier plié. Le parfum décrit une fleur imaginaire, multifacette, construite autour d’Heliobliss :

· un bouquet solaire avec de l’ylang séché obtenu par la technologie d’extraction Firgood ;

· une note d’onagre captée grâce à NaturePrint, une technique qui enregistre l’odeur d’une fleur vivante sans la cueillir ;

· un sillage chaud et sensuel porté par Vulcanolide et des muscs.

## Un hommage aux molécules historiques

L’installation rappelle aussi ce que la parfumerie florale doit à la chimie. Iralia, l’une des premières molécules florales du groupe, se trouve dans Mitsouko de Guerlain et dans N°5 de Chanel. Hedione, l’accord de jasmin lumineux, a marqué Eau Sauvage de Dior. Des pièces en porcelaine de Studio Ranarivelo s’inspirent de signatures florales comme Anaïs Anaïs, Pleasures, Flower by Kenzo ou Good Girl Gone Bad de Kilian. Six photographes, dont Almudena Romero et Anaïs Tondeur, complètent le parcours.

## Et ensuite ?

L’expérience doit voyager à Barcelone, São Paulo, New York et Shanghai. Pour l’amateur, le message est clair : la fleur reste le terrain de jeu favori des parfumeurs, et les floraux de demain seront moins « bouquet de mariée », plus abstraits, solaires et texturés. Le même groupe a d’ailleurs présenté en 2026 Josenol, un muguet poudré aux accents d’héliotrope, sur lequel nous revenons dans notre article consacré au muguet.

Sources : communiqué dsm-firmenich (6 juillet 2026), Perfumer & Flavorist.

Photo : dsm-firmenich.', 6, true),
  ('co2-supercritique-oud-vanille-santal-extraction', 'matieres', 'Matières', 'Oud, vanille, santal : le CO₂ supercritique change la façon d’extraire les matières rares', 'Certaines matières font rêver autant qu’elles inquiètent. L’oud, la vanille, le santal sont au cœur de la parfumerie de niche, mais leur approvisionnement pose de vraies questions : surexploitation, traçabilité, solvants.', 'https://vanora-parfums.com/cdn/shop/articles/photo-produit-N0025.jpg?v=1795057262', null, 3, null, 'En 2026, plusieurs fournisseurs ont montré qu’on pouvait faire autrement.

## Le CO2 supercritique, comment ça marche ?

Sous une certaine pression et une certaine température, le dioxyde de carbone se comporte à la fois comme un gaz et comme un liquide. Il traverse alors la matière végétale et en dissout les composés odorants, puis s’évapore entièrement en revenant à pression normale. Résultat : un extrait sans résidu de solvant, souvent plus proche de l’odeur de la matière brute. Comme le résumait la presse professionnelle après le SIMPPAR de Grasse, cette technique est de plus en plus choisie à la place de l’hexane, jugé plus polluant.

## Un oud plus moderne

Biolandes a fait son entrée dans l’extraction au CO2 avec deux matières, dont un extrait de bois d’agar (oud) du Laos conforme à la CITES, la convention qui encadre le commerce des espèces menacées. D’après les retours des professionnels qui l’ont senti, il conserve le caractère crémeux et résineux de l’oud tout en atténuant ses facettes fermentées et « d’étable ». Un oud plus balsamique, plus facile à porter, loin du style oriental très animal. L’agar est cultivé par un partenaire laotien ; l’infection naturelle du bois, qui produit la résine, prend environ deux ans.

## Une vanille de Madagascar bio

Le second extrait de Biolandes est une vanille de Madagascar biologique au CO2. Là où les absolues classiques donnent une vanille parfois lourde, le CO2 restitue davantage la gousse : boisée, légèrement fumée, presque cuirée.

## Un santal qui ménage l’Inde

Robertet, de son côté, a développé une huile essentielle biologique de Santalum album d’origine népalaise, présentée comme une alternative à la surexploitation du santal indien. La maison a aussi montré un extrait de sésame torréfié au CO2, soluble dans l’alcool, au profil gourmand proche de la noisette, et une absolue de fenugrec aux facettes d’immortelle, de café et de sirop d’érable, extraite avec des solvants biodégradables.

## Ce qu’il faut en retenir

La rareté n’est plus seulement une question de prix : c’est aussi une question de filière. Les maisons de niche qui travaillent avec ces nouveaux extraits pourront raconter précisément d’où viennent leurs matières, et proposer des ouds, des vanilles et des santals à la fois plus beaux et plus responsables.

Sources : Premium Beauty News, Essencional, Biolandes.

Photo : Biolandes.', 7, true),
  ('esxence-2026-milan-tendances-parfumerie-niche', 'guide', 'Actualité', 'Esxence 2026 : ce qu’il fallait sentir à Milan', 'Chaque année, Esxence réunit à Milan les maisons de parfumerie dite « artistique ». Pour son édition 2026, le salon s’est tenu début juin, et non plus au printemps comme à son habitude.', 'https://vanora-parfums.com/cdn/shop/articles/journal-08-esxence.jpg?v=1795038831', null, 2, null, 'Un changement de calendrier qui a eu une conséquence : une partie des nouveautés avait déjà été dévoilée à la Paris Perfume Week. Plusieurs observateurs ont même noté que les grandes lignes olfactives de la niche bougeaient peu depuis deux ans, les fruits restant omniprésents. Mais en regardant de près, quelques signaux se dégagent.

## Amouage et le rituel de l’huile

Amouage a présenté deux nouvelles huiles parfumées dans sa collection Attars :

· Suede Ibri, autour du safran, du cuir, de la violette et d’un accord suède à la nuance fumée ;

· Tonka Misfah, une fève tonka à la douceur presque vanillée, relevée de safran.

Les attars s’appliquent directement sur la peau, du bout des doigts ou au roll-on. Plus intimes qu’un spray, ils restent proches du corps et évoluent lentement. C’est l’une des tendances fortes du moment : le parfum comme geste, comme rituel.

## La lumière comme thème

Electimuss a ouvert sa nouvelle collection Auras avec Amber Bloom : agrumes, framboise et fruit de la passion, muguet, une nuance salée, ambre gris et musc. Reinvented Parfums a présenté Aether Aura, où le kiwi et l’ananas croisent l’iris, le géranium et le vétiver. Dans les deux cas, l’idée n’est plus de raconter une famille olfactive, mais une humeur, une lumière.

## Le contre-courant de la pureté

Face à la domination des parfums très sucrés, une partie des créateurs revient vers des registres d’eau, d’air et de tissu propre. Des parfums plus transparents, qui misent sur la sensation plutôt que sur la gourmandise. Les nouveaux muscs présentés par les laboratoires cette année devraient nourrir ce mouvement.

## Textures et contrastes

Fruits salés, cuirs velours, épices sur bois crémeux : la niche 2026 aime les contrastes de matière. C’est peut-être là la vraie nouveauté : des parfums qui se décrivent autant par leur toucher que par leur odeur.

Sources : La Maison du Parfum, Fragrantica (tendances), Fragrantica (tendance clean).', 8, true),
  ('simppar-2026-nouvelles-matieres-premieres-parfumerie', 'guide', 'Actualité', 'SIMPPAR 2026 : les nouvelles matières premières qui vont parfumer les années à venir', 'Les 26 et 27 mai 2026, une centaine d’exposants se sont retrouvés à Grasse pour le SIMPPAR, le salon international des matières premières de la parfumerie.', 'https://vanora-parfums.com/cdn/shop/articles/1__main_image_-_the_simppar_2026_ribbon_cutting_ceremony_with_president_of_the_societe_francaise_des_parfumeurs_eric_m.png?v=1795057259', null, 3, null, 'C’est un rendez-vous discret, réservé aux professionnels, mais c’est là que l’on voit arriver les ingrédients que les parfumeurs utiliseront dans les créations des prochaines années. Voici ce que nous en retenons.

## Le grand retour des « cœurs »

Une huile essentielle contient des dizaines de constituants. En la fractionnant, on peut isoler la partie la plus belle, son « cœur », et écarter les notes qui alourdissent. IFF, via sa filiale LMR Naturals, a présenté quatre de ces cœurs :

· Armoise Heart, plus fraîche et fruitée que l’armoise classique ;

· Lavandin Heart, moins camphrée, plus florale, avec une facette coumarinée ;

· Geranium Heart, aux accents fruités de litchi ;

· Ylang Heart, plus solaire et pétalé que l’ylang traditionnel.

## Iris et cèdre, ensemble dès l’extraction

Mane a présenté Elixiris, obtenu en co-extrayant le cèdre et l’iris, avec un procédé qui associe fractionnement et biotechnologie. Plutôt que de marier deux matières dans une formule, on les extrait ensemble : l’iris gagne en tenue boisée, le cèdre en douceur poudrée. L’ingrédient est déjà commercialisé.

## Fleur d’oranger, coco, agrumes « de saison »

Robertet a dévoilé un extrait de fleur d’oranger de Tunisie au CO2 supercritique, réalisé à partir de fleurs fraîchement cueillies dans le cadre d’un accord exclusif avec un producteur partenaire. La maison grassoise propose aussi un Colada Extract, issu de la chair de noix de coco, aux tonalités de coco râpée et d’ananas.

Chez Capua 1880, spécialiste italien des agrumes, l’idée est de proposer des agrumes fractionnés dont le profil suit la saison de récolte : amers en hiver, plus doux et juteux en été. Une façon de traiter l’agrume comme un vin, avec ses millésimes.

## Des fruits plus vrais que nature

dsm-firmenich a ajouté un second extrait de fraise obtenu par CO2 à partir du fruit entier, et lancé Firad Apple, une pomme sucrée et juteuse avec un léger effet calvados. Son procédé, la concentration à froid, capte les molécules odorantes sur une résine avant de les récupérer à l’alcool.

## Ce que cela annonce

Trois tendances se dessinent : des naturels plus « lisibles » grâce au fractionnement, des extractions plus propres (le CO2 gagne du terrain sur l’hexane), et une recherche de facettes inédites, du fruit croquant aux notes gourmandes issues de coproduits alimentaires. Autant de matières que l’on devrait retrouver dans les créations de niche des prochaines saisons.

Sources : Premium Beauty News, Essencional.

Photo : Essencional.', 9, true),
  ('givaudan-campus-52-grasse-matieres-naturelles', 'matieres', 'Matières', 'Campus 52 : Givaudan mise 55 millions sur les matières naturelles de Grasse', 'Grasse n’est pas un décor de carte postale : c’est encore aujourd’hui l’un des lieux où se décide la qualité des matières premières de la parfumerie.', 'https://vanora-parfums.com/cdn/shop/articles/givaudan-invests-chf-55-million-to.jpg?v=1795057255', null, 3, null, 'Le 17 février 2026, Givaudan, premier groupe mondial du secteur, l’a rappelé de la plus concrète des façons en annonçant un investissement de 55 millions de francs suisses (environ 60 millions d’euros) dans un nouveau centre d’excellence baptisé Campus 52.

## Un site de production et un laboratoire au même endroit

Campus 52 réunira sur un même terrain une unité de production et un laboratoire d’innovation consacrés aux ingrédients naturels. Le projet est rattaché à House of Naturals, l’entité qui regroupe chez Givaudan tout ce qui touche aux extraits, absolues et huiles essentielles. L’idée est simple : rapprocher ceux qui inventent de nouveaux procédés d’extraction de ceux qui les mettent en œuvre à l’échelle industrielle.

Selon la presse spécialisée, le campus s’installe sur une ancienne friche industrielle de 2,6 hectares du Plan de Grasse, inoccupée depuis une vingtaine d’années. Les travaux ont démarré ; l’ouverture est annoncée pour le premier trimestre 2028.

## Pourquoi les naturels redeviennent stratégiques

Pendant longtemps, l’innovation en parfumerie a surtout été synonyme de molécules de synthèse. Elles restent indispensables, mais la demande pour des naturels plus précis, plus traçables et extraits proprement n’a jamais été aussi forte. Les grandes maisons de composition se livrent désormais une véritable course aux « nouvelles facettes » : fractionner une huile essentielle pour n’en garder que le cœur, remplacer les solvants pétrochimiques par le CO2 supercritique, valoriser des coproduits agricoles.

Ces matières finissent ensuite dans les formules des parfumeurs qui travaillent pour les marques de niche. Une rose plus lumineuse, un iris moins terreux, un jasmin débarrassé de ses notes animales trop lourdes : c’est souvent là que se joue la différence entre un parfum correct et un parfum qui marque.

## Ce que cela change pour l’amateur de parfum

À court terme, rien dans votre flacon. À moyen terme, beaucoup : l’ancrage grassois de la recherche signifie davantage de matières issues de filières locales et mieux documentées, et un savoir-faire qui reste en France plutôt que de partir là où la production coûte moins cher. Pour une boutique comme Vanora, qui sélectionne des maisons attachées à la qualité de leurs matières, c’est une excellente nouvelle.

Givaudan n’est d’ailleurs pas seul à miser sur le pays grassois : le salon SIMPPAR, qui s’y tenait fin mai 2026, a montré combien les fournisseurs rivalisent d’ingéniosité autour des naturels. Nous y revenons dans un article dédié.

## À retenir

· 55 millions de francs suisses investis par Givaudan à Grasse, annonce du 17 février 2026.

· Un centre qui associe production et laboratoire d’innovation, dédié aux matières naturelles.

· Ouverture prévue au premier trimestre 2028.

Sources : Cosmetics Business, CosmeticsDesign Europe, Industries Cosmétiques, Premium Beauty News.

Photo : Givaudan, via Cosmetics Business.', 10, true),
  ('muguet-parfumerie-josenol-magnolila-lyral', 'matieres', 'Matières', 'La quête du muguet parfait : Josenol, Magnolila et l’après-Lyral', 'Le muguet est une fleur paradoxale. Tout le monde connaît son odeur, et pourtant on ne sait pas l’extraire : la fleur est dite « muette », car aucune technique ne permet d’en obtenir une essence exploitable.', 'https://vanora-parfums.com/cdn/shop/articles/sharing-innovation.thumb.800.480.jpg?v=1795057268', null, 2, null, 'Depuis plus d’un siècle, le muguet des parfums est donc une reconstruction, une illusion bâtie avec des molécules de synthèse. Diorissimo, en 1956, en reste l’exemple le plus célèbre.

## Deux piliers disparus

Pendant des décennies, deux molécules ont porté presque à elles seules cette illusion : le Lyral (HICC) et le Lilial (BMHCA). Toutes deux ont été interdites dans les cosmétiques en Europe ces dernières années, la première pour son potentiel allergisant, la seconde pour des raisons de toxicité pour la reproduction. Les parfumeurs ont dû reformuler, et les laboratoires se sont lancés dans une course pour trouver des remplaçants aussi beaux, aussi stables et plus sûrs.

## Josenol, le muguet poudré de dsm-firmenich

En 2026, dsm-firmenich a intégré Josenol à sa collection d’innovations. Le groupe le décrit comme un floral muguet délicat et poudré, avec des touches d’héliotrope et une grande stabilité, et le présente comme compatible avec les normes de l’IFRA (l’organisme qui fixe les règles d’usage des ingrédients en parfumerie). Il a été montré au SIMPPAR de Grasse en mai, aux côtés d’une version réinterprétée de l’Heliotropin Base, aux facettes de mimosa et d’amande.

## Magnolila, le pari biodégradable de Symrise

Symrise, de son côté, a mis en avant Magnolila, une molécule biodégradable au profil frais et floral qui associe muguet, lilas, rose et une touche herbacée. Le nom le dit : on est à la croisée du magnolia et du lilas, dans un registre de fleurs blanches printanières.

## Ce que cela change dans vos parfums

Ces nouvelles molécules ne sont pas de simples copies. Chacune apporte sa propre nuance, plus poudrée, plus verte ou plus rosée, et les parfumeurs les combinent pour recréer la fraîcheur humide d’un sous-bois en mai. Si votre floral préféré a « changé » ces dernières années, c’est peut-être là l’explication : les muguets d’aujourd’hui sont souvent plus transparents et plus lumineux que ceux d’hier.

Sources : Premium Beauty News, dsm-firmenich, Sharing Innovation.

Photo : dsm-firmenich.', 11, true)
on conflict (id) do nothing;
