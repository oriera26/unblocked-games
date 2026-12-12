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
| Poki | 1.526 | Mirror local amb portada i vídeo |
| Paquet UGS | 1.240 | Import massiu; els fitxers es serveixen des del seu repositori |
| Copiats i de tercers | 1.753 | Inclou els GTA i les còpies `cl*` |

## L'ordre

L'ordre final és el resultat de tres ordenacions, aplicades en ordre:

1. **L'ordre base** — `orderForDisplay()` (a `catalogue.js`): **els jocs de
   Poki van al final**. Dins de cada grup es manté l'ordre original, de manera
   que ningú no canvia de lloc dins del seu grup.
2. **Els disponibles primer** — un joc de Poki que encara no s'ha publicat es
   queda al final del seu grup i se li posa l'etiqueta «encara no disponible».
3. **Els favorits primer** — si el jugador ha marcat un joc com a favorit,
   puja a dalt de tot.

El motiu de la primera ordenació és de producte: el catàleg és enorme i la
majoria venen de Poki. El llistat ha de començar per la selecció (els jocs de
la casa, els que tenen portada i vídeo propis, el paquet UGS) i acabar amb el
gran bloc de Poki.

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

## La cerca

La cerca és instantània i filtra per nom (sense distingir majúscules i
minúscules i tolerant als accents). Cada keystroke refà el llistat; no hi ha
cap consulta al servidor ni cap espera.

La cerca i la categoria es combinen: el que no passa les dues condicions no
es mostra.

## La Targeta

Cada targeta mostra la portada (amb un **LQIP**: una versió minuscule i borrosa
de 16×16 que s'ensenya mentre arriba la imatge bona), el títol, la categoria
i, si el joc en té, el vídeo en bucle. El LQIP el genera `tools/make-lqip.mjs`
i el service worker el serveix des d'una cache pròpia.

La portada de 400 px no viu al lloc publicat (són massa grosses per al límit
de GitHub Pages): és a imgBB, i `assets/js/image-urls.js` diu on és cada una.
La versió de 140 px i el LQIP sí que són al lloc, perquè són lleugeres i
s'han de veure de seguida. Ho explica
[desplegament.md](desplegament.md#els-fitxers-que-no-es-publiquen).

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
