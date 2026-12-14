# Desplegament

El producte té tres formes de publicar-se i totes comparteixen el mateix
principi: **el que es desa és el que es serveix**. No hi ha cap pas de
compilació de la web.

## La web: GitHub Pages

### Com es publica

El workflow [`.github/workflows/pages.yml`](../.github/workflows/pages.yml) es
dispara a cada push a `main` i fa tres coses:

1. Crea `_site/` i hi copia el **llistat explícit** de fitxers de l'arrel:
   `index.html`, `offline.html`, `manifest.json`, `service-worker.js`,
   `version.json` i el fitxer de verificació de Google. Si en falta algun, el
   workflow **falla** en lloc de publicar un lloc trencat.
2. Hi afegeix `.nojekyll` (GitHub Pages no ha de passar per Jekyll) i copia
   `assets/` **menys els fitxers que no caben** (vegeu «Els fitxers que no
   es publiquen»).
3. Comprova la mida del lloc i la de l'artefacte, i **falla** si alguna
   passa del límit.
4. Puja `_site/` com a artefacte i el desplega.

Tot això ho fa `tools/build-site.mjs`: el lloc es construeix amb la mateixa
llista d'exclusions que fa servir `tools/check-site-size.mjs`, de manera que
el que es comprova i el que es publica no poden divergir.

La llista és explícita a propòsit: és una comprovació de què es publica. Si
algún dia s'afegeix un fitxer nou a l'arrel, cal afegir-lo a la llista del
workflow i a la del filtre d'`electron-builder` (`package.json`), perquè el
lloc i l'app han de servir exactament el mateix.

### Els fitxers que no es publiquen

El lloc publicat té un límit d'**1 GB de dades descomprimides** (i l'artefacte
que es puja, un altre d'1 GiB). Amb tots els jocs, els vídeos i les portades
hi ha havia uns 3,1 GB, i el desplegament fallava.

Els fitxers que no s'hi publiquen **no es perden**: continuen al repositori i
es serveixen des d'allà, amb `raw.githubusercontent.com`, que els deixa amb
CORS obert (`*`) i sense ocupar espai al lloc publicat:

| Què | On viu ara | Com s'aconsegueix |
| --- | --- | --- |
| Els 42 jocs autònoms de més de 2 MB | `raw.githubusercontent.com` | El carregador `assets/games/_remote-loader.html` el baixa i l'escriu dins del requadre |
| Els sis jocs offline grans (220 MB) | `raw.githubusercontent.com` | El `service worker` els baixa i els desa a la memòria cau; després es juguen sense xarxa |
| Els vídeos i els seus posters | `raw.githubusercontent.com` | Directament: el navegador ja els sap tocar (`video/webm`, `image/webp`) |

Les **portades no en necessiten cap d'aquestes dues coses**: viuen al lloc
publicat, al mateix repositori, i ni tan sols depenen d'un servei extern.
De cada portada hi ha tres versions:

| Fitxer | Mida | Es publica? |
| --- | --- | --- |
| `assets/images/<base>.webp` | 400×400 | No: és la font, i es queda al repositori per tornar-ho a generar |
| `assets/images/<base>-150.webp` | 150×150, 7–12 KB | Sí: és la portada que es veu a la targeta |
| `assets/images/lqip/<base>.webp` | 16×16, ≤250 B | Sí: és el *placeholder* que es veu mentre la portada arriba |

Les genera `tools/make-covers.mjs`, que per a cada portada cerca la millor
qualitat que encara cab a 12 KB. La llista d'exclusions que les originals no
es publiquen la genera `tools/make-remote-list.mjs`, igual que la resta.

GitHub serveix els `.html` com a `text/plain` (per no executar codi d'un
repositori aliè) i el navegador no dibuixa un document de text com si fos una
pàgina: per això el joc passa pel carregador, que el baixa i el posa dins del
requadre. El joc queda al mateix origen que el catàleg, així que continua
sent un joc normal: mateix origen, mateix aïllament, mateix control de
volum.

Els jocs offline ho fan d'una altra manera: el `service worker` els baixa del
repositori i els serveix com a `text/html` (ell mateix canvia el tipus, que és
el que el navegador necessita per dibuixar-los). Un cop a la memòria cau, el
joc es juga sense xarxa com sempre.

### La política de referrer

GitHub Pages no posa cap capçalera `Referrer-Policy`: el requadre del modal
demanà el referrer amb `referrerpolicy="same-origin"` i els jocs del mateix
origen el reben (el que permet que *Smash Karts* arribi al menú dins del
modal; vegeu [`arquitectura.md`](arquitectura.md)). El servidor local i el de
l'app d'escriptori (`tools/server.js`) posen `Referrer-Policy: same-origin` a
les respostes dels jocs, perquè allà el comportament sigui el mateix que al
web: amb `no-referrer` els jocs del mateix origen es quedarien penjats a la
pantalla de càrrega.

La llista del que no es publica és `tools/remote-files.txt`, i la genera
`tools/make-remote-list.mjs` (igual que `assets/js/remote-assets.js`, que és
el que sap el codi quins jocs són remots). **Cal tornar-los a generar** quan
s'afegeixi un joc gros o una portada:

```bash
node tools/make-remote-list.mjs
```

A l'app d'escriptori i al servidor local els **jocs** són al disc, i allà es
fa servir la còpia local: és més ràpid i funciona sense xarxa. Els vídeos,
en canvi, es baixen del repositori als dos llocs (el mateix criteri que al
web), perquè al paquet de l'app no hi caben i l'instal·lador de Windows no
pot passar de 2 GB. Els sis jocs offline grans, en canvi, **sí que van al
paquet de l'app**: allà no hi ha service worker, i el joc s'ha d'obrir
directament del disc.

### La mida

El mateix repositori pot dir què ocupa el lloc abans de publicar-lo:

```bash
node tools/check-site-size.mjs
```

Ho calcula amb les mateixes exclusions que fa el workflow, i falla si el lloc
passa dels 1.000.000.000 bytes. El workflow ho comprova també (i ho fa
abans de pujar res), de manera que un lloc massa gran no arriba mai a
publicar-se a mitges.

El lloc es construeix amb `tools/build-site.mjs`, que deixa el resultat a
`_site/` i en calcula també la mida de l'artefacte (el tar comprimit que es
puja). Amb l'actual lloc, el publicat fa ~693 MB (72,6 % del límit) i
l'artefacte ~44 MB: els dos plafons (1.000.000.000 de bytes descomprimits i
1.073.741.824 per a l'artefacte) estan amb escreix.

La mida es calcula sobre els fitxers **versionats**, que són els que hi
haurà al checkout del servidor: els que `.gitignore` deixa al disc (els
jocs de Poki que es queden per jugar-hi en local) no es publiquen ni
s'instal·len, i si es comptessin les xifres no correspondrien al que
realment s'ha desplegat.

La mida s'ha reduït de cop en tres fronts:

- **Les portades**: les de 400 px no es publiquen; al lloc hi ha les de
  150 px (7–12 KB cada una) i els LQIP (menys de 250 B).
- **Les fonts**: el lloc fa servir WOFF2 (un quart del que ocupaven els
  OTF) i en preloada només les dues que es veuen a la primera pantalla.
- **Els recursos que no cal a l'inici**: la taula de nivells (79 KB) es
  demana només quan s'obre les estadístiques, la llista d'idiomes (100
  botons) no es crea fins que s'obre el desplegable, i els mòduls del Social
  (uns 130 KB) només es carreguen si hi ha sessió.

### Els domnis

| On | Adreça |
| --- | --- |
| Pàgina pública | `https://oriera26.github.io/unblocked-games/` |
| Verificació de Google | `https://oriera26.github.io/unblocked-games/googlea299b6218e33ce08.html` |

### La versió

`version.json` és el mecanisme d'actualització del client:

```json
{ "version": "ula-v1.29.0" }
```

En cada visita, `update.js` la llegeix i, si és més nova que la versió que
té el `service worker`, ofereix el botó d'actualització. **Cal pujar-la a mà
amb cada canvi que afecti el client** (HTML, CSS, mòduls, service worker): si
no, els usuaris es quedaran amb la versió antiga servida des de la cau.

El `service worker` neteja les cau velles: el nom de cada cau porta la versió,
de manera que la versió nova substitueix netament la vella.

## L'app d'escriptori: Releases

El workflow [`.github/workflows/release.yml`](../.github/workflows/release.yml)
s'encarrega de tot el procés, en tres feines:

### 0. Quan **no** cal fer release

Cada release publica uns 1,5 GB d'instal·ladors (el `.exe` i el `.deb` de
l'última versió eren de 616 MB i 609 MB; amb el mirror publicat de *My
Perfect Hotel* creixen uns 150 MB). Un commit que només toca la documentació o
les eines no ha de gastar un número de versió ni pujar 1,5 GB. Per això, si el
missatge del commit conté la marca `[skip release]`, el workflow no fa res: ni
tan sols
baixa el repositori (3 GB), perquè la comprovació va abans del `checkout`.

La marca és **explícita**: sense ella, cada push a `main` fa release, com
sempre. AIXÍ s'havia de fer per als commits que només canvien el text.

La marca ha de ser **una línia sencera** del missatge del commit. Si
apareix enmarcada dins una frase, no compta: així un commit que explica
la marca no es confon amb un commit que la demana de debò.

```bash
git commit -m "Actualitza la documentació" -m "[skip release]"
```

### 1. `versio` — calcula la versió

- Si el push ja té una tag `vX.Y.Z`, la reutilitza (no es gasten números).
- Si no, calcula la següent amb **cascada base 10** (`v1.0.9` → `v1.1.0`,
  `v1.9.9` → `v2.0.0`).

**La tag no es crea aquí.** Es crea al pas `release`, que només s'executa si
els dos compilats han anat bé. Així un build trencat (que va passar durant
un temps, perquè el paquet de l'app es va fer massa gran per al NSIS) no
es consumeix cap número de versió: les tags `v1.5.6` … `v1.6.0` es van
crear sense cap release al darrere i no hi ha cap instal·lador publicat
des de la `v1.5.5`.

Tot viu al mateix fitxer per un motiu concret: la tag la crea el token del
mateix workflow, i GitHub no llença cap altre workflow a partir d'un esdeveniment
provocat per un token del repositori. Amb un `auto-tag.yml` separat, la
compilació no s'activaria mai sense un PAT.

### 2. `build` — compila

| Runner | Ordre | Sortida |
| --- | --- | --- |
| `windows-latest` | `npm run dist` | `UnblockedGames-by-Ula-<versió>-win-x64.exe` (NSIS) |
| `ubuntu-latest` | `npm run dist:linux` | `UnblockedGames-by-Ula-<versió>-linux-amd64.deb` |

Abans de compilar, la versió de la tag s'escriu al `package.json` del
checkout efímer (sense cap commit de tornada), perquè els noms dels binaris
i la versió que veu l'usuari dins de l'app coincideixin amb la tag.

> **El paquet de Windows té un límit dur.** L'instal·lador el construeix el
> NSIS, un programa de 32 bits que no pot fer un instal·lador de més de
> 2 GB. El paquet de l'app ha de quedar per sota (ara és de 913 MB), i per
> això hi ha `tools/make-app-filter.mjs` (que genera el filtre del
> `package.json`) i `tools/check-app-package.mjs` (que el simula i avisa si
> es passa de límit). Els dos els crida `npm run check`.

### 3. `release` — publica

Crea la tag (si encara no existeix) i puja **exactament dos fitxers** a la
*Release*, i compon la secció de canvis amb
[`tools/release-notes.mjs`](../tools/release-notes.mjs): resumeix els
**commits fets des de l'última versió publicada** (el títol és el títol
del commit i la resta, la descripció), no només els de l'últim push. Així
un llançament manual queda igual de ben documentat, i els commits que no
havien fet release perquè eren només documentació apareixen a la propera
release, que és on toca. GitHub afegeix pel seu compte el *Source code* en
ZIP i tar.gz.

## El que es comprova després de publicar

Publicar no és el mateix que funcionar. Per això els dos workflows
comproven el resultat de debò:

- **Pages**: un pas després del desplegament obre el lloc publicat i
  comprova que responen la portada, el `version.json`, el `manifest.json`,
  el `service worker`, els mòduls principals, el CSS, les fonts, el logotip
  i l'orbe — i que la versió publicada és la del repositori. Si no,
  el workflow queda en vermell.
- **Release**: si un dels dos compilats falla, no hi ha tag ni release, i
  el número de versió es queda gastat per a la següent.

## Quan la CDN serveix fitxers buits

GitHub Pages, just després d'un desplegament, deixa a la seva CDN
algunes entrades amb el cos buit: HTTP 200 amb zero bytes. No és un
error del repositori ni del workflow — el fitxer publicat és correcte
— sinó de la memòria cau del CDN, i l'entrada buida expira sola (el
`cache-control` és de deu minuts).

Sembla petit, però no ho és: si el mòdul principal arriba buit,
`main.js` no es pot executar i el lloc mostra l'avís «El catàleg no s'ha
pogut carregar» en lloc del catàleg.

Per això el lloc es deixa curat davant d'això:

- **El service worker no desa mai una resposta buida.** Abans de
  posar res a la memòria cau, mira que la resposta tingui cos; si és
  buida, la rebutja i la torna a demanar. Això és el que més importa:
  un HTML buit a la cau deixa el lloc sense catàleg fins que canvia la
  versió de la cache, perquè la resposta buida té «prioritat» sobre
  la de la xarxa.
- **El pla B es reinicia sol.** `boot-watch.js` (un script clàssic, que
  corre encara que els mòduls no puguin) detecta que l'aplicació no
  ha arrencat, i com que la xarxa hi és, torna a carregar la pàgina una
  vegada. La segona càrrega ja troba el fitxer sencer. Si tot i així
  no arrenca, es mostra l'avís amb el botó de «Torna-ho a provar» — mai
  un bucle de reinicis.
- **Les comprovacions reintenten.** `tools/check-live-site.mjs` torna a
  demanar una ruta que arriba buida (fins a quatre vegades) i avisa
  quan la CDN li ha servit una resposta buida, de manera que el resultat
  mesuri el lloc i no l'estat de la CDN en un instant determinat.

Comprovat el 13 de desembre de 2026: després de publicar els dos jocs
fixats, la CDN va servir entre 1 i 8 fitxers buits durant uns vint
minuts. El contingut publicat era correcte del principi al final (es va
comprovar fitxer a fitxer contra el repositori).

## Les regles de seguretat

### La CSP

Hi ha una política de contingut **estricta** declarada dues vegades:

- `index.html`, amb `<meta http-equiv="Content-Security-Policy">`, que és el
  que fa servir GitHub Pages.
- `tools/server.js`, amb capçaleres HTTP, que és el que fa servir l'app
  d'escriptori i el servidor local.

Les dues han de dir el mateix: `script-src 'self'` (només codi propi), sense
`object`, sense `base`, sense enviaments de formularis. Les úniques escletxes
són els dominis de Firebase i `apis.google.com`, tots explícits i
justificats a [compte.md](compte.md), i `raw.githubusercontent.com`, perquè
s'han de poder baixar els jocs remots i els vídeos.

La pujada d'imatges del Social (la foto de perfil) continua anant a imgBB:
en això la clau no viu al repositori, sinó a `config/imgbb` de Firestore, i
l'única concessionària del CSP és `api.imgbb.com` (per pujar) i `i.ibb.co`
(per mostrar). Les **portades del catàleg no hi tenen res a veure**: des que
viuen al repositori, el lloc ja no depèn de cap servei extern per dibuixar-les.

### Els secrets

Al repositori **no hi ha cap credencial**:

- La clau d'API de Firebase és pública per disseny: el navegador l'ha de
  tenir, i no hi ha pas de compilació. El que protegeix les dades és
  `config/firestore.rules`.
- Mai no s'han de pujar credencials de compte de servei, secrets OAuth ni
  tokens d'accés.

### Les regles de Firestore

`config/firestore.rules` és l'única font de seguretat de debò: la negativa
per defecte (`match /{document=**} { if false }`) i el control del
propietari. Es despleguen amb:

```bash
firebase deploy --only firestore:rules --config config/firebase.json --project unblocked-games-by-ula
```

## El checklist de cada publicació

1. `npm run check` → les 21 comprovacions en verd.
2. Provar a mà el que ha canviat (al navegador i, si toca, a l'app).
3. Pujar `version.json` amb la versió nova (`ula-vX.Y.Z`).
4. Commit i push a `main`.
5. Pages publica; Release calcula la tag, compila i publica els dos
   instal·ladors.
6. Comprovar que els workflows han anat bé i que la web publicada
   funciona:

```bash
npm run check:workflows -- --watch   # espera que acabin
npm run check:live                   # obre el lloc publicat
```

Si el commit **només** toca la documentació o les eines, no cal release:
s'hi posa la marca `[skip release]` al missatge i el pas 5 no fa res.
Aleshores el pas 6 només ha de mirar que Pages hagi publicat bé.

Si han canviat les portades, les fonts, el logotip o les icones, abans del
pas 3 cal tornar a generar els recursos i la llista d'exclusions:

```bash
node tools/make-covers.mjs --force
node tools/make-icons.mjs
node tools/make-lucide.mjs
python tools/make-fonts.py
node tools/make-remote-list.mjs
node tools/make-app-filter.mjs
```
