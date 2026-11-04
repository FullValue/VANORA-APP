-- Articles déjà présents dans l'app, repris tels quels. Vanora peut les modifier ou les supprimer dans l'admin.
insert into articles (id, category, kicker, title, excerpt, image, video, minutes, family, collection, body, position, published) values
('guide', 'guide', 'Le guide', 'L’art de choisir un parfum', 'Une invitation à prendre le temps, à explorer et à trouver une fragrance qui vous ressemble.', '/vanora/journal/guide.jpg', null, 5, null, 'nos-meilleures-ventes', 'Un parfum se découvre comme une rencontre. Il se choisit avec le temps, l’envie et un peu de curiosité.

## Commencer par une envie
Une promenade en forêt, un bouquet fraîchement cueilli, la douceur d’un souvenir. Choisir un parfum peut commencer par une image ou une émotion. Prenez le temps de nommer ce qui vous attire.

## Explorer les univers olfactifs
Boisé, floral, frais ou ambré : ces univers sont des portes d’entrée pour parcourir notre sélection. Ils invitent à découvrir des créations et à affiner ses envies.

> Le plaisir de la découverte fait partie du choix.

## Faire de la découverte un moment à soi
En boutique, nos conseillers vous accompagnent dans l’exploration des maisons et de leurs créations. Partagez vos goûts, vos souvenirs et les occasions pour lesquelles vous recherchez un parfum.', 0, true),
('boise', 'matieres', 'Les matières', 'L’univers des accords boisés', 'Matières, textures, souvenirs : une promenade dans l’un des univers de Vanora.', '/vanora/journal/boise.jpg', null, 4, 'bois', 'parfums-boises', 'Les bois donnent au parfum sa charpente. Secs ou crémeux, fumés ou résineux, ils prolongent le sillage et ancrent les notes plus volatiles.

## Des bois aux mille textures
Le cèdre apporte une sécheresse presque crayonnée, le santal une rondeur lactée, le vétiver une terre humide et racinaire. L’oud, plus animal et plus sombre, signe les compositions les plus intenses.

> Un bois se porte comme une étoffe : il réchauffe sans peser.

## Le porter
Toute l’année, à toute heure. Les accords boisés se marient aux agrumes le jour et aux ambres le soir.', 1, true),
('floral', 'matieres', 'Les matières', 'Le parfum, un souvenir en fleurs', 'Rose, jasmin, tubéreuse : les fleurs racontent mieux que tout le temps qui passe.', '/vanora/journal/floral.jpg', null, 4, 'fleur', 'parfums-floraux', 'La fleur est la matière la plus ancienne de la parfumerie. Elle se décline en bouquets lumineux ou en soliflores qui explorent une seule fleur sous toutes ses facettes.

## Fleurs blanches, fleurs poudrées
Jasmin, tubéreuse et fleur d’oranger forment la famille solaire et capiteuse des fleurs blanches. Rose, iris et violette penchent vers une douceur plus poudrée.

## Le porter
Un floral frais pour le jour, une fleur blanche plus opulente pour le soir et les occasions.', 2, true),
('hesperide', 'matieres', 'Les matières', 'Hespéridés, l’éclat des agrumes', 'Bergamote, citron, mandarine : la fraîcheur qui ouvre les compositions.', '/vanora/journal/hesperide.jpg', null, 4, 'agrume', 'parfums-hesperides', 'Les hespéridés tirent leur nom du jardin des Hespérides et de ses pommes d’or. Ce sont les notes de tête par excellence : vives, pétillantes et fugaces.

## Une fraîcheur à retenir
Pressées à froid, les écorces livrent des huiles très volatiles. Les parfumeurs les accompagnent de bois ou de muscs pour prolonger leur lumière.

## Le porter
Aux beaux jours, au réveil, après le sport. Une vaporisation sur les vêtements prolonge leur éclat.', 3, true),
('ambre', 'matieres', 'Les matières', 'L’ambre, une chaleur dorée', 'Benjoin, ciste, labdanum : des résines qui enveloppent la peau.', '/vanora/journal/ambre.jpg', null, 4, 'ambre', 'parfums-ambres', 'En parfumerie, l’ambre n’est pas une matière unique mais un accord : une chaleur résineuse, souvent vanillée, construite autour du benjoin, du ciste et du labdanum.

## Résines et baumes
Récoltées sur l’écorce des arbres, les résines apportent une profondeur douce et une excellente tenue. L’ambre gris, plus salin, en est un cousin marin.

> Un accord ambré se reconnaît à la chaleur qu’il laisse sur la peau.', 4, true),
('oriental', 'matieres', 'Les matières', 'Oud et encens, les orientaux', 'Des fumées sacrées aux bois précieux : l’intensité des parfums d’Orient.', '/vanora/journal/oriental.jpg', null, 4, null, 'parfums-orientaux', 'Les parfums orientaux associent résines, épices, bois précieux et fumées. Ils sont parmi les plus intenses et les plus tenaces de la parfumerie.

## L’encens et l’oud
L’encens, ou oliban, apporte une fumée claire et minérale. L’oud, issu du bois d’agar, offre une profondeur animale et boisée très recherchée.

## Le porter
En soirée et à la saison froide. Une à deux vaporisations suffisent.', 5, true),
('epice', 'matieres', 'Les matières', 'Les épices, un voyage en flacon', 'Safran, cardamome, poivre : des notes qui réveillent et réchauffent.', '/vanora/journal/epice.jpg', null, 4, 'epice', null, 'Les épices ont tracé les premières routes du parfum. Elles se divisent en épices fraîches, comme le poivre rose ou la cardamome, et en épices chaudes, comme la cannelle ou le clou de girofle.

## Relever une composition
En petite touche, une épice réveille un floral ou un boisé. En dose plus généreuse, elle devient la signature d’un parfum.', 6, true),
('cuir', 'matieres', 'Les matières', 'Le cuir, une élégance sombre', 'Daim, tabac, bouleau : le cuir se raconte en nuances.', '/vanora/journal/cuir.jpg', null, 4, 'cuir', 'parfums-cuires', 'L’accord cuir est né de la parfumerie des gantiers, qui parfumaient les peaux pour en adoucir l’odeur. Il évoque aujourd’hui l’élégance et la sensualité.

## Du daim au cuir de Russie
Le daim est doux et poudré, le cuir de Russie fumé et goudronné grâce au bouleau. Le tabac et l’iris l’accompagnent souvent.', 7, true),
('aromatique', 'matieres', 'Les matières', 'Les aromatiques, un jardin d’herbes', 'Lavande, sauge, romarin : la fraîcheur verte des plantes.', '/vanora/journal/aromatique.jpg', null, 4, 'vert', 'parfums-aromatiques', 'Les notes aromatiques viennent des herbes de garrigue et du potager. Elles apportent une fraîcheur verte, propre et légèrement camphrée.

## Le porter
Une famille de jour, idéale au printemps et en été, souvent associée aux agrumes et aux bois clairs.', 8, true),
('musc', 'matieres', 'Les matières', 'Les muscs, une seconde peau', 'Doux, propres, enveloppants : les muscs prolongent l’intimité du parfum.', '/vanora/journal/musc.jpg', null, 4, 'musc', 'parfums-musques', 'Les muscs blancs utilisés aujourd’hui sont des molécules de synthèse : elles remplacent l’ancien musc animal et apportent une douceur de linge propre et de peau.

## Le fixateur discret
Placés en note de fond, les muscs ralentissent l’évaporation des autres matières et rendent le sillage plus intime.', 9, true),
('gourmand', 'matieres', 'Les matières', 'Gourmands, la douceur assumée', 'Vanille, caramel, praliné : des parfums qui se savourent.', '/vanora/journal/gourmand.jpg', null, 4, 'gourmand', 'parfums-gourmands', 'La famille gourmande s’inspire de la pâtisserie et de la confiserie. Elle s’est imposée dans les années 1990 et se décline aujourd’hui avec beaucoup de raffinement.

## Au-delà du sucre
La vanille, la fève tonka et l’amande se marient aux bois, aux épices ou aux fleurs pour éviter l’excès de sucre.', 10, true),
('fruite', 'matieres', 'Les matières', 'Fruités, la gourmandise acidulée', 'Pêche, figue, fruits rouges : la vitalité des fruits mûrs.', '/vanora/journal/fruite.jpg', null, 4, 'fruit', 'parfums-fruites', 'Les notes fruitées apportent de la jutosité et de la joie. Elles sont presque toujours recréées par accord, car les fruits ne livrent pas d’essence naturelle.

## Le porter
Pour le jour et la belle saison. Les fruits sombres, prune ou cassis, se portent aussi le soir.', 11, true),
('widian', 'maisons', 'Les maisons', 'Widian, la lumière des Émirats', 'Des oasis d’Abu Dhabi aux grandes capitales : une maison qui compose des voyages.', '/vanora/journal/widian.jpg', null, 3, null, 'widian', 'Chez Widian, chaque parfum porte le nom d’un lieu. Liwa s’inspire des couleurs irisées d’une oasis située au cœur d’Abu Dhabi ; Hili, composé par Jordi Fernández, fait rencontrer les fleurs blanches, la vanille et les facettes crémeuses du lait de coco.

## Une collection de destinations
Sahara explore un accord ambré et épicé autour du safran, London mêle le thé au cuir, New York s’ouvre sur la bergamote et la mandarine.', 12, true),
('soleil-infidele', 'maisons', 'Les maisons', 'Soleil Infidèle, de Laurent Mazzone', 'Une partition solaire, à la sensualité exotique et magnétique.', '/vanora/journal/soleil-infidele.jpg', null, 2, null, 'laurent-mazzone', 'Une partition solaire, à la sensualité exotique et magnétique. Un concentré de voyage en flacon, aux couleurs bleu turquoise d’une plage à l’autre bout du monde.', 13, true),
('maison-magistral', 'maisons', 'Les maisons', 'Maison Magistral, trois films', 'Golden Boa, Black Sativa, Sweet Venin : une maison qui se regarde autant qu’elle se sent.', '/vanora/editorial/magistral-hero.jpg', '/vanora/editorial/magistral-hero.mp4', 2, null, 'maison-magistral', 'Maison Magistral accompagne chacune de ses créations d’un film. Golden Boa, Black Sativa et Sweet Venin y prennent la forme de courts récits visuels.', 14, true)
on conflict (id) do nothing;
