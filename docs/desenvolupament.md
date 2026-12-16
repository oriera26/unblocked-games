# Desenvolupament

## Què cal tenir

| | |
| --- | --- |
| **Node.js 24** | Per al servidor local, les eines i l'empaquetat |
| **npm** | Viene amb Node |
| **Cap més** | El lloc no té dependències en temps d'execució |

```bash
npm install
```

## Les quatre ordres

```bash
npm run serve     # servidor local a http://127.0.0.1:3000
npm run check     # les 21 comprovacions automàtiques
npm start         # l'app d'escriptori en mode desenvolupament
npm run dist      # instal·lador de Windows
npm run dist:linux # paquet de Debian/Ubuntu
```

I les que serveixen per al cicle de publicació:

```bash
npm run check:size      # què ocuparia el lloc publicat
npm run check:app       # què aniria al paquet de l'app (amb navegador)
npm run check:live      # obre el lloc publicat i comprova que funciona
npm run check:workflows # com han anat els workflows del push
npm run make:filter     # genera el filtre del paquet de l'app
npm run make:batches    # fa els llots de portades i vídeos
npm run notes           # el text de canvis de la propera release
npm run measure         # mesura la càrrega inicial
```

### El servidor local

`tools/server.js` és un servidor estàtic **sense dependències**, fet amb els
mòduls que venen amb Node. Fa tres coses:

1. Serveix el projecte com a fitxes estàtiques.
2. S'escolta en un port i avisa quan ja hi és.
3. Engega `offline.html` per a qualsevol ruta que no existeixi.

**Per què cal un servidor i no es pot obrir el fitxer directament?** Perquè
l'aplicació usa mòduls ES: el navegador rebutja `import` des d'un fitxer
obert amb `file://` (el mòdul no seria del mateix origen). A més, un service
worker tampoc no es registra mai des de `file://`.

El 404 respon amb `offline.html` i no amb `index.html` perquè un error de
xarxa en un joc ha de mostrar la pàgina d'«aquest joc no funciona», no el
catàleg sencer com si res.

Accepta un port com a argument:

```bash
node tools/server.js 8080
```

I, a Windows, hi ha un script que s'encarrega de comprovar que Node hi és:

```bash
tools\servidor-local.bat
```

### Les comprovacions

`npm run check` executa `tools/check-all.mjs`, que fa vint-i-cinc comprovacions:

| # | Què comprova |
| --- | --- |
| 1 | Que el catàleg tingui tots els camps i que les categories existeixin |
| 2 | Que no hi hagi URLs duplicades |
| 3 | Que els fitxers dels jocs existeixin al disc |
| 4 | Que les portades dels jocs nous existeixin en les tres variants (font, `-150` i LQIP) |
| 5 | Que tots els mòduls ES de `assets/js/` compilin |
| 6 | Que les còpies offline dels Penalty Shooters tinguin el manifest complet |
| 7 | Que els adaptadors locals no necessitin cap URL externa |
| 8 | Que el servidor local serveixi el lloc i els jocs nous amb el `Content-Type` correcte |
| 9 | Que l'ordre de mostrar deixi els jocs fixats al principi i els jocs de Poki al final |
| 9b | Que els dos jocs fixats hi siguin, tinguin els fitxers i es puguin jugar |
| 10 | Que l'avís de mòbil només surti en telèfons i taulettes |
| 11 | Que l'arrel del repositori contingui només el que hi ha de ser |
| 12 | Que els botons del modal només apareguin quan es mou el ratí |
| 13 | Que el mapa dels jocs offline remots coincideixi entre el service worker i el mòdul ES |
| 14 | Que el precache del service worker i les exclusions del lloc publiquin existents i no deixin cap joc remot al lloc |
| 15 | Que la maquetació estigui bé: el CSS es parseja, la graella omple l'amplada sense forats, les targetes 2x2 ocupen el doble i el mòbil té capçal a dalt, píl·la de pestanyes al fons i full lateral de filtres amb la configuració dins |
| 16 | Que cada portada tingui la versió publicada (150 px, de 7 a 12 KB) i el seu LQIP (≤250 B), i que no hi hagi cap adreça externa |
| 17 | Que els recursos lleugers estiguin bé: les fonts en WOFF2, el subconjunt d'icones, el logotip en WebP i que els originals no es publiquin |
| 18 | Que el filtre del paquet de l'app (`package.json`) estigui al dia amb la llista d'exclusions |
| 19 | Que el paquet de l'app càpiga en un instal·lador (el NSIS no passa de 2 GB), que no porti material mort i que no li falti res del que cal |
| 20 | Que totes les peticions que el navegador fa al servidor local existeixin dins del paquet de l'app |
| 21 | Que el workflow de release tingui la marca per saltar la release i que estigui documentada |
| 22 | Que el lloc es recuperi sol quan el service worker es queda sense resposta |
| 23 | Que el requadre del modal demani el referrer (`same-origin`) i que un joc del mateix origen (Smash Karts) el rebi, arribi al menú i no llenci cap URI buit |
| 24 | Que el *My Perfect Hotel* conservi la partida quan es tanca i es reobre, que la carpeta persistent es desi sola, que hi hagi còpia de seguretat al `localStorage` i que no hi hagi cap anunci automàtic (només l'anunci recompensat, i només si l'usuari ha clicat) |

La comprovació 15 és `tools/test-layout.mjs`, que obre Edge (no cal
Chromium) i fa cent set comprovacions de la maquetació a sis amplades de
pantalla, entre elles les del capçal mòbil, la píl·la de pestanyes, el full
lateral de filtres i el mode rendiment. Es pot fer sola:

```bash
node tools/test-layout.mjs
```

La comprovació 23 és `tools/test-game-frame.mjs`: obre el catàleg, fa clic a la
targeta de *Smash Karts* i comprova que el joc rep el referrer, que arriba al
menú dins del requadre i que a la consola no hi ha cap «Invalid URI». També es
pot fer sola:

```bash
node tools/test-game-frame.mjs
```

Amb `--open` obre els jocs en finestres reals ( útil per mirar-los a mà);
sense això, no obre res.

La comprovació 24 és `tools/test-my-perfect-hotel.mjs`. Arrenca el servidor
local, obre Edge (no cal Chromium) i fa dues rondes amb el *My Perfect
Hotel*: la primera comprova que el joc arrenca, que el desat automàtic
d'Emscripten és actiu, que la carpeta persistent es desa sola i que hi ha
còpia de seguretat al `localStorage`; després **tanca la pestanya** (la
pàgina del navegador, no el modal), en obre una de nova al mateix context i
comprova que la partida hi continua i que el progrés no s'ha reiniciat. Després
comprova que no es demani cap anunci automàtic, que l'anunci recompensat
sigui un sol vídeo a pantalla completa de 720p amb barra de progrés i sense
botó d'ometre, que s'omete sol als 13 segons amb bonificació, i que no hi
hagi cap petició fallida.

```bash
node tools/test-my-perfect-hotel.mjs
```

> Aquesta prova **s'ha de fer sola**: dues finestres Unity WebGL alhora donen
> falsos errors de càrrega (és un flake conegut del motor del joc).

### Comprovar que el que s'ha publicat funciona

Publicar no és el mateix que funcionar. Hi ha dues eines per mirar-ho
després del push:

```bash
npm run check:live       # obre el lloc publicat amb un navegador i comprova que funciona
npm run check:workflows  # mira a GitHub com han anat els workflows del push
```

`check:live` comprova que les rutes principals responen, que el catàleg es
dibuixa, que les portades es carreguen (ni una trencada), que el menú del
mòbil s'obre amb totes les files i que no hi ha cap error de pàgina.
`check:workflows` mira els dos workflows del push i diu si han anat bé; amb
`--watch` espera que acabin (fins a 45 minuts).

### El pes de la primera pantalla

```bash
npm run measure
```

Obre el lloc en Edge, apunta totes les peticions i diu quant pesen, amb la
compressió que fa GitHub Pages (brotli per al text, gzip per a la resta).
Ara mateix: **174 peticions i 1.004 KB comprimits**, un **72 % menys** que
abans de les optimitzacions (3.594 KB); i la primera targeta apareix en
1,4 s en lloc de 2,6 s. La millora es mesura, no es presumeix.

### La mida del lloc

`npm run check:size` calcula què ocuparia el lloc publicat, amb les
exclusions que fa el workflow, i falla si passa dels 1.000.000.000 de bytes
(límit de GitHub Pages). Cal executar-lo quan s'afegeix un joc gros o una
portada nova:

```bash
npm run check:size
```

El mateix lloc es pot construir de debò (és el que fa el workflow, i el que
serves per provar el lloc tal com es publicarà):

```bash
node tools/build-site.mjs      # deixa el lloc a _site/
```

Si cal que un fitxer nou **no** es publiqui (perquè és massa gros), cal
regenerar la llista d'exclusions i el mapa dels jocs remots:

```bash
npm run check:remote
```

## L'estructura del codi

```
assets/js/       Els mòduls ES del producte
assets/games/    Els jocs (HTML) i els seus recursos
assets/offline/  Els set jocs que es poden baixar
assets/images/   Les portades (font, -150 i LQIP)
assets/videos/   Els vídeos de les targetes
assets/lang/     Les 100 traduccions
assets/css/      Els estils
tools/           El servidor, les comprovacions i les eines
electron/        L'app d'escriptori
config/          La configuració de Firebase
docs/            Aquesta documentació
```

Les regles de la casa:

- **Els fitxers de codi estan comentats en català** i expliquen *per què*,
  no només què fan. Quan una cosa sembla òbvia i no ho és, el comentari és
  precisament el que fa falta.
- **Els noms de fitxers i funcions són en anglès**: comparteixen el codi amb
  eines estàndard. Els textos que veu l'usuari i els comentaris, en català.
- **Sense dependències en temps d'execució**: cap framework, cap build.
- **El codi de tercers no es toca**: els jocs i les seues carpetes són del
  servei que els publica; només s'hi encua el requadre.

## Les eines

| Eina | Per a què serveix |
| --- | --- |
| `tools/server.js` | El servidor local (sense dependències) |
| `tools/check-all.mjs` | Les comprovacions |
| `tools/test-layout.mjs` | La maquetació: la graella, les targetes 2x2 i el nav del mòbil |
| `tools/check-site-size.mjs` | La mida del lloc publicat, amb les exclusions del workflow |
| `tools/build-site.mjs` | Prepara `_site/` (el que es publica) i en comprova la mida |
| `tools/make-remote-list.mjs` | Genera la llista dels jocs remots i les exclusions del workflow |
| `tools/make-covers.mjs` | Les portades publicades (150 px, 7–12 KB) i els LQIP (16 px, ≤250 B) |
| `tools/make-lucide.mjs` | El subconjunt de Lucide que fa servir la web (15 KB en lloc de 436) |
| `tools/make-icons.mjs` | El logotip en WebP i les icones de la PWA, a la mida justa |
| `tools/make-fonts.py` | Les fonts en WOFF2 (necessita `fonttools` i `brotli`) |
| `tools/make-app-filter.mjs` | El filtre del paquet de l'app d'escriptori (amb `--check`, que avisa si el `package.json` s'ha quedat vell) |
| `tools/check-app-package.mjs` | Simula el filtre de l'electron-builder: què aniria al paquet, quant pesaria i si hi falta res |
| `tools/check-live-site.mjs` | Obre el lloc publicat amb un navegador i comprova que funciona (catàleg, portades, menú del mòbil, errors) |
| `tools/check-workflows.mjs` | Mira a GitHub com han anat els workflows del push (amb `--watch`, espera que acabin) |
| `tools/measure-load.mjs` | Quant pesa la primera pantalla (amb la compressió de GitHub Pages) |
| `tools/crop-images-1to1.mjs` | Retalla les portades a format 1:1 |
| `tools/check-poki-games.mjs`, `tools/check-poki-strict.mjs` | Comproven que els jocs de Poki estiguin bé |
| `tools/poki-mirror.mjs`, `tools/poki-catalog.mjs` | Mirror i catàleg de Poki |
| `tools/poki-download-all.ps1` | Baixa els recursos de Poki |
| `tools/test-embeds.mjs`, `tools/test-embed-quenq.mjs` | Proven els encuats de jocs de tercers |
| `tools/dbg-cataleg.mjs`, `tools/dbg-embed.mjs` | Depuració del catàleg i dels encuats |
| `tools/test-infinite-scroll.cjs` | Prova el carregament progressiu del llistat |
| `tools/make-batches.mjs` | Fa els llots de portades i vídeos |
| `tools/test-remote-games.mjs` | Prova end-to-end que els jocs remots es carreguen des del repositori |
| `tools/test-offline-games.mjs` | Prova end-to-end que els jocs offline es baixen i es juguen |
| `tools/test-remote-assets.mjs` | Prova end-to-end que les portades i els vídeos es carreguen |

### Les eines que generen els recursos

Hi ha cinc eines que no proven el codi sinó que **el generen**, i que
s'han de tornar a fer quan canvia la font:

```sh
node tools/make-covers.mjs [--force]   # portades de 150 px i LQIP
node tools/make-lucide.mjs              # subconjunt d'icones
node tools/make-icons.mjs               # logotip en WebP i icones de la PWA
python tools/make-fonts.py              # fonts en WOFF2 (fonttools + brotli)
node tools/make-app-filter.mjs          # filtre del paquet de l'app
```

Les originals (els PNG del logotip, els OTF de les fonts, la biblioteca
sencera de Lucide i les portades de 400 px) es queden al repositori, com a
font per tornar-ho a fer, i **no es publiquen**: la llista d'exclusions
(`tools/remote-files.txt`, que genera `tools/make-remote-list.mjs`) en sap
dir quins són.

### Els llots de portades i vídeos

`tools/make-batches.mjs` agrupa les portades i els vídeos del catàleg en
arxius `.tar.gz`, **en l'ordre exactament en què es mostren els jocs** (l'ordre
de `buildCatalogue()`, el mateix que veu l'usuari a la pantalla).

Cada llot:

- té entre 5 i 10 jocs;
- conserva les rutes originals dins l'archive (`assets/images/...`,
  `assets/videos/...`), de manera que es pot desembolcar a l'arrel del
  projecte sense tocar res;
- porta, a més de la portada original, **la versió de 150 px i el LQIP**
  (`assets/images/<base>-150.webp` i `assets/images/lqip/<base>.webp`):
  són les imatges que serveix el catàleg, i el `manifest.json` les
  referencia als camps `imageFiles` i `lqip`;
- inclou un `manifest.json` amb la llista de jocs i la mida en bytes de cada
  fitxer inclòs.

La sortida és a `build/batches/`, amb un `index.json` que resumeix tots els
llots. Serveix per moure o guardar les imatges del catàleg amb poc overhead i
descarregar-les més ràpid, sense tenir milers de fitxers petits.

## El fluxe d'un canvi

1. Edita el fitxer (amb l'eina d'edició, no amb scripts que reescriugin el
   fitxer sencer).
2. `npm run check`.
3. Prova a mà amb `npm run serve`.
4. Si toca el client, puja `version.json` amb la versió nova.
5. Commit i push.
6. **Comprova que ha anat bé**: `npm run check:workflows -- --watch` per
   veure els workflows i `npm run check:live` per obrir el lloc publicat
   i veure que funciona. Un push no es considera fet fins que el lloc
   publicat respon i hi ha instal·lador nou a la *Release*.

## Les coses que no s'han de tocar sense mirar abans

- **`assets/games/`** i **`assets/offline/`**: són jocs de tercers. S'hi
  encua el requadre; no es modifica el motor.
- **`config/firestore.rules`**: és l'única cosa que protegeix les dades dels
  usuaris. Abans de tocar-lo, llegir-lo sencer.
- **Les capçaleres d'aïllament** (`tools/server.js` i `service-worker.js`):
  són delicades i estan connectades amb la política de Firefox i amb el
  recàrreg silenciós. Tot això s'explica a [aillament.md](aillament.md).

## Git

- La branca principal és `main` i és la que es publica.
- Cada commit explica **per què**, no només què: el títol és el que es veu a
  la secció de canvis de la *Release*.
- Els fitxers de més de 50 MB no es poden pujar amb `git push` normals: GitHub
  ho rebutja i l'operació acaba amb un avís, encara que la pujada del codi
  hagi anat bé. Cal `git lfs` o pujar-los per una altra via.
