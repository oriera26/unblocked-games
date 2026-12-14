# El catàleg

El catàleg és la dada i la interfície alhora: una llista de 4.522 entrades
que es filtren, es busquen i es mostren a mida d'un ratllo.

## Les dades

Viuen a `assets/js/gameList.js` (i `gameList-ugs.js`, el paquet importat).
Són dades pures: el fitxer no fa res, només exporta la llista.

```js
{ name: "Grand Theft Auto IV", url: "gta4/index.html",
  image: "assets/images/gta4.webp", type: "gta", coi: true }
```

| Camp | Què vol dir |
| --- | --- |
| `name` | El títol que veu l'usuari. Els de Poki duen entitats HTML i es netegen a [`catalogue.js`](../assets/js/catalogue.js). |
| `url` | El fitxer dins `assets/games/`, sense el prefix. Sense extensió, se li posa `.html`. |
| `image` | La portada (`assets/images/`). Buida = es dibuixa la icona de mando. |
| `video` | El vídeo de la targeta (`assets/videos/`), si en té. |
| `type` | La categoria: ha de coincidir amb un id de [`config.js`](../assets/js/config.js). |
| `featured` | Destaca la targeta a la portada del catàleg. |
| `hero` | Es presenta amb una card gran (portada + text + botó), com les de la casa. |
| `offline` | El joc viu a `assets/offline/` i es pot baixar. |
| `tercers` | El joc el serveix un altre lloc: el nostre només hi posa el requadre. |
| `coi` | El joc necessita fils compartits (`SharedArrayBuffer`) i, per tant, una pàgina aïllada. |
| `direct` | La URL del joc mateix: el requadre és substituït per la pàgina del joc. |

### De què venen les entrades

| Origen | Entrades | Notes |
| --- | --- | --- |
| Jocs de la casa | 3 | *ulaFootball*, *Neon Arena*, *Escape Road 3* |
| Poki | 1.525 | Mirror local amb portada i vídeo |
| Paquet UGS | 1.240 | Import massiu; els fitxers es serveixen des del seu repositori |
| Copiats i de tercers | 1.753 | Inclou els GTA i les còpies `cl*` |

## L'ordre

L'ordre final és el resultat de quatre ordenacions, aplicades en ordre:

1. **L'ordre base** — `orderForDisplay()` (a `catalogue.js`): **els jocs
   fixats van al principi i els jocs de Poki van al final**. Dins de cada
   grup es manté l'ordre original, de manera que ningú no canvia de lloc
   dins del seu grup.
2. **Els disponibles primer** — un joc de Poki que encara no s'ha publicat es
   queda al final del seu grup i se li posa l'etiqueta «encara no disponible».
3. **Els favorits primer** — si el jugador ha marcat un joc com a favorit,
   puja a dalt de tot.
4. **Els fixats al davant de tot** — els jocs fixats es posen al principi
   fins i tot quan hi ha favorits.

El motiu de la primera ordenació és de producte: el catàleg és enorme i la
majoria venen de Poki. El llistat ha de començar per la selecció (els jocs de
la casa, els que tenen portada i vídeo propis, el paquet UGS) i acabar amb el
gran bloc de Poki.

### Els jocs fixats

Dos jocs es fixen al **principi del llistat**, i la llista es manté així
sigui quin sigui el filtre o la categoria:

| Joc | Per què |
| --- | --- |
| *Smash Karts* | Còpia local completa del llot de smashkarts.io: el build d'Unity, els 163 *bundles* d'Addressables i el catàleg. No depèn de cap CDN. |
| *My Perfect Hotel* | Mirror local de Poki complet i publicat: el build d'Unity i tots els bundles. També es juga des del mateix origen. |

Es fixen a `PINNED_GAMES`, dins de [`catalogue.js`](../assets/js/catalogue.js),
i no a `gameList.js`, que és un catàleg generat: la llista de fixats és una
decisió del lloc, i ha de valer igual al web, a l'app d'escriptori i a les
eines del repositori.

A la pàgina, els dos jocs fixats són les **primeres targetes de la graella**,
a l'escriptori, a la tauleta i al mòbil. El que veus per damunt no és un joc
sino la fila de presentació de la casa (*ulaFootball* i *Neon Arena*, els
jocs propis del lloc), que té la seva pròpia peça i ocupa tota l'amplada.

Aquesta fila va **sempre abans** de les targetes, i és un detall de maquetació
que no és opcional: la graella és un `flex` que es parteix en línies, i una
peça que ocupa tota l'amplada talla la línia on és. Si la fila de la casa
anés després de les targetes fixades, la primera línia es quedaria amb només
dues targetes, que creixerien fins al màxim i deixarem uns marges buids de
171 px als dos laterals. Per això `loadMore()` (a [`ui.js`](../assets/js/ui.js))
munta les files de la casa en un fragment apart i les afegeix abans de les
targetes del bloc.

### Quins jocs de Poki es poden jugar de veritat

De les 1.525 entrades de Poki:

| | Entrades | Què passa |
| --- | --- | --- |
| **Amb codi publicat** | **165** | S'obren i es juguen: el fitxer HTML viu al lloc i el reproductor el carrega |
| **Sense codi publicat** | **1.360** | Es veuen al catàleg, esbojats i amb l'etiqueta «encara no disponible»; en obrir-los surt l'avís dins del modal |

El que decideix-ho és el mapa `POKI_REDIRECT` de
[`poki-status.js`](../assets/js/poki-status.js): cada entrada hi apunta al
fitxer real del joc. Una entrada de Poki que **no** hi és resol a
`__unavailable__/<slug>.html`, que no existeix: això és el que fa que el
reproductor mostri l'avís en lloc d'un requadre trencat. Els 165 jocs amb
codi tenen **tots** el fitxer al lloc publicat (verificat amb una petició
HEAD a cadascun).

Els jocs de Poki que encara no tenen codi **no es perden**: el mirror local
(`assets/games/poki-<slug>/`) es queda al repositori de treball. Les
carpetes `poki-` estan al `.gitignore` a propòsit: el codi de Poki no es
publica amb el lloc, només les portades i els vídeos. L'**excepció** és
*My Perfect Hotel*, que sí que es publica: el seu mirror està complet i
s'ha comprovat que el joc arrenca i es juga.

Aquest mateix ordre el comparteixen les eines del repositori: el
[generador de llots](desenvolupament.md#llots-de-portades-i-vídeos) treu
exactament el mateix que es veu a la pantalla.

## Les categories

| Id | Nom | Què hi ha |
| --- | --- | --- |
| `tots` | Tots | No filtra |
| `accio` | Acció | ... |
| `puzle` | Puzle | ... |
| `esports` | Esports | ... |
| `retro` | Retro | ... |
| `gta` | GTA's | Els Grand Theft Auto, en l'ordre de la saga |
| `offline` | Offline | Els que es poden baixar |
| `ula` | Ula | Els de la casa |
| `altres` | Altres | La resta |

Les categories són un filtre, no una jerarquia: triar-ne una no canvia l'ordre
dins de la categoria.

A l'escriptori, les nou píldores no caben en una pantalla estreta, així que la
tira es desplaça horitzontalment. Els extrems que es tallen es difumen amb
una màscara, i només es difuminen quan hi ha contingut per veure: al final
del desplaçament, la darrera categoria («Altres») es veu sencera, amb el
contorn arrodonit de la càpsula intacte. Ho decideix
[`syncCategoryEdges`](../assets/js/ui.js), i el CSS ho tradueix en les classes
`has-more-left` i `has-more-right`.

Al **mòbil** la tira de píldores no hi és: les mateixes nou categories es
dibuixen com a **files `[Icona] Nom >` dins del full lateral de la dreta**, i
l'activa es marca en blau i en negreta. Les dues llistes es construeixen
des del mateix catàleg `CATEGORIES`, de manera que no poden divergir, i
`setActiveCategory()` les sincronitza totes dues.

## La cerca

La cerca és instantània i filtra per nom (sense distingir majúscules i
minúscules i tolerant als accents). Cada keystroke refà el llistat; no hi ha
cap consulta al servidor ni cap espera.

La cerca i la categoria es combinen: el que no passa les dues condicions no
es mostra.

## La Targeta

Cada targeta mostra la portada (amb un **LQIP**: una versió minuscule i borrosa
de 16×16 que s'ensenya mentre arriba la imatge bona), el títol, la categoria
i, si el joc en té, el vídeo en bucle. El LQIP el genera `tools/make-covers.mjs`
i el service worker el serveix des d'una cache pròpia.

El LQIP **no se treu fins que la portada ha carregat**: el que el treu és la
classe `loaded` de la targeta, que posa el codi quan la imatge rep l'event
`load`. Si el vídeo del ratolí encara no ha arribat, el que es veu és el LQIP
(el vídeo només tapa la portada quan ja té fotograma: `is-playing`).

Les portades viuen **totes al mateix repositori**, sense cap servei extern:

| Fitxer | Mida | Què és |
| --- | --- | --- |
| `assets/images/<base>.webp` | 400×400 | La font. No es publica: al lloc hi ha la de 150 px. |
| `assets/images/<base>-150.webp` | 150×150, 7–12 KB | La portada publicada: la que es veu a la targeta. |
| `assets/images/lqip/<base>.webp` | 16×16, ≤250 B | El *placeholder*: el fons mentre la portada arriba. |

Ho genera `tools/make-covers.mjs`, que ajusta la qualitat fitxer a fitxer
(cerca la millor qualitat que encara cab a 12 KB) i ho explica
[desplegament.md](desplegament.md#els-fitxers-que-no-es-publiquen).

## La graella

Les targetes es col·loquen en una graella que ocupa tota l'amplada
del contenidor, sense vores buides als laterals: en un monitor de 1920 px
el catàleg s'escorre de banda a banda, i les vistes que sí que tenen
columnes laterals (estadístiques, social) es mantenen centrades.

La graella és un `flex` i no un `grid` per un motiu concret: en un grid,
la darrera fila (la que queda a meitat) deixa forats a la dreta, perquè
les columnes que sobren no es recapten. En un `flex` amb `flex-wrap`, la
línia a meitat estira les seves targetes i la fila omple l'amplada de
debò.

Hi ha un topall, però: `assets/js/grid-fit.js` calcula `--card-max` (quatre
columnes) perquè una targeta sola — una cerca amb un resultat — no s'estigui
tota l'amplada de la pantalla. Quan una fila topa amb el topall, queda
centrada: el buit sobrant es reparteix i no queda tot a la dreta.

El mateix mòdul calcula `--card-min`, que és l'amplada mínima d'una
targeta i el que decideix quantes columnes hi caben. Els punts de tall
del CSS el canvien (140 px per defecte, 115 px al mòbil, 180 px a partir
de 1440 px).

### Les targetes 2x2

Els jocs de Poki (`featured: true`) ocupaven dues files i dues columnes
quan la graella era un `grid`. Ara que la graella és un `flex`, el doble
d'amplada el dóna la regla `.grid > .card-wrapper.featured`: el doble de
base i el doble de creixement. L'alçada doble surt sola, perquè la
portada és quadrada.

Una fila amb una targeta 2x2 és el doble d'alta que les altres. Perquè
les targetes petites no quedin penjades a dalt amb un forat buit a sota,
el contingut es centra en vertical (`justify-content: center` a
`.card-wrapper`).

**Al mòbil no hi ha targetes 2x2.** En dues columnes, una peça 2x2 es
quedaria amb la fila sencera i descol·locs la resta; per això, a 640 px
o menys la regla `featured` torna a ser com la de les targetes normals i
tots els jocs tenen el mateix tamany. A la tauleta i a l'escriptori, la
peça 2x2 torna a aparèixer, sempre mesurant exactament dues columnes.

**Els jocs fixats del capçal no són 2x2.** *Smash Karts* va marcat com a
«destacat» al catàleg generat (`gameList.js`), i el codi del lloc li treu la
marca: els jocs fixats són la portada del lloc i han de tenir la mateixa mida
que la resta, sinó que el de Smash Karts destaqui del tot per la seva mida i
no pel seu lloc. La regla viu a `ui.js` (`buildCard`), no a `gameList.js`,
que és un catàleg generat i no es toca.

## L'infinite scroll

El llistat no es dibuixa sencer: es dibuixen les primeres targetes i, quan
l'usuari arriba al final, se'n carreguen més (`load-queue.js`). El comportament
està pensat per a llestes de milers d'elements: el canvi de categoria o de
cerca buida la cua i torna a començar.

## On es veu el progrés

L'estat del jugador (favorits, ratxa, temps jugat, historial) viu al
`localStorage`, sota claus `ula*`. `state.js` és l'únic mòdul que hi escriu;
la resta s'hi enganxa. Si l'usuari entra al compte, el mateix progrés es
sincronitza amb Firestore (vegeu [compte.md](compte.md)).
