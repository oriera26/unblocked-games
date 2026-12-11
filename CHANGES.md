# Changes Log

Registre de canvis i d'errors trobats, pensat per fer servir com a cos del
commit. Tot és **local**; encara no s'ha fet `push`.

## El GTA V es queda amb l'encuat de ported2browser.app

S'havia provat de substituir l'encuat del GTA V (`assets/games/gta5.html`)
per un que apuntés directament al joc de **FivePlay**
(`https://v2.fiveplay.lol/`), que sí que es deixa posar dins d'un
requadre i que carregava el motor sense obrir una pestanya nova.

**No s'ha fet, i no s'ha de fer**: aquell lloc mostra anuncis intrusius
i anuncis pornogràfics dins del mateix requadre. El GTA V, doncs, torna
a l'encuat anterior (`https://ported2browser.app/game/gta-5-browser/`),
que és una pàgina d'arribada amb els enllaços per començar la partida
al lloc original.

Per deixar-ho ben net, s'han retirat també els permisos que feia
falta per a FivePlay:

- `assets/games/_embed/embed.js` — l'entrada `gta5` torna a apuntar a
  `ported2browser.app`.
- `assets/games/gta5.html` — la CSP, el botó «Obrir el joc» i l'ajuda
  tornen a la versió anterior.
- `index.html` i `server.js` — `v2.fiveplay.lol` ja no és a la llista
  d'orígens que es poden encuar (`frame-src`).

## El recàrreg del canvi d'aïllament és silenciós

El canvi d'aïllament (quan un joc obliga el catàleg a ser una pàgina
aïllada, o al revés) es fa recarregant la pàgina: les capçaleres que ho
decideixen només es poden posar en una càrrega nova. El recàrreg, però,
**no es pot veure**: l'usuari ha de veure la pantalla de càrrega, no el
catàleg carregant-se de zero.

### Com funciona

- En pitjar el joc, la pantalla de càrrega (la negra amb el mando) tapa
  el catàleg **de cop**, i la navegació passa al fotograma següent: el
  recàrreg sembla un carregament, no una pàgina nova.
- La pàgina nova arrenca amb la pantalla de càrrega (ja és al HTML, és
  el primer que es veu) i **no la treu fins que el joc s'ha obert**:
  l'usuari no veu mai el catàleg.
- El catàleg torna **on era**: la mateixa categoria, la mateixa cerca
  (amb el text tal com l'havia escrit) i el mateix desplaçament.
- La marca que diu «aquest recàrreg és silenciós» només serveix si
  l'URL demana un joc (`?open=...`): si l'usuari recarrega la pàgina a
  mà, el catàleg surt normal.

### Què s'ha canviat

- `assets/js/quiet-mode.js` (nou) — la marca del recàrreg silenciós i
  l'estat del catàleg que es conserva.
- `assets/js/boot-screen.js` (nou) — `showBootScreen()` / 
  `hideBootScreen()`. La pantalla de càrrega **no s'esborra del DOM**
  quan s'amaga: ha de poder tornar a ensenyar-se per al recàrreg.
- `assets/js/player.js` — `reloadForGame()` desa l'estat del catàleg,
  ensenya la pantalla de càrrega i navega al fotograma següent.
- `assets/js/main.js` — `restoreCatalogueState()` i `restoreScroll()`
  tornen a posar el catàleg on era; el joc de l'URL s'obre **abans** de
  treure la pantalla de càrrega.
- `assets/css/boot.css` — `.boot-screen.is-instant`: la pantalla
  apareix sense esvaïment (el recàrreg ja fa de transició).

## Aïllament dinàmic: les partides dels jocs de tercers es conserven

El catàleg era una pàgina aïllada (`Cross-Origin-Embedder-Policy`) sempre,
perquè GTA IV, San Andreas i Liberty City Stories fan servir fils
compartits (`SharedArrayBuffer`). En un catàleg aïllat, el navegador
carrega els jocs de tercers en un context sense galetes
(`credentialless`): hi funcionen, però **les partides s'esborren en
recarregar el catàleg**.

Ara el catàleg **només s'aïlla quan cal**: les capçaleres depenen de
l'URL (`?isolated=1`), i el catàleg es canvia d'aïllament recarregant-se
amb l'etiqueta pertinent. El joc demanat s'obre automàticament després
del recàrreg (`?open=...`).

### Com funciona

- GTA IV, San Andreas i Liberty City Stories (necessiten fils
  compartits): si el catàleg no és aïllat, es recarrega amb
  `?isolated=1` i el joc s'obre al modal.
- GTA III, GTA 2, Vice City, GTA V, Rocket League, Zelda OOT i Hollow
  Knight (jocs de tercers, que han de guardar les partides): si el
  catàleg és aïllat, es recarrega sense aïllament i el joc s'obre al
  modal amb el seu emmagatzematge normal.
- Sense service worker no es poden posar les capçaleres: aleshores els
  jocs de fils compartits s'obren en una pestanya nova (`?coi=1`), com
  abans. A la primera visita es dona una espera curta (2 s) al service
  worker perquè prengui el control de la pàgina: si hi arriba, el joc
  s'obre al modal igual.
- Si el canvi d'aïllament no s'aconsegueix (service worker vell), es
  recorda el intent a `sessionStorage` i no es torna a recarregar: es
  fa el millor que es pot (pestanya aïllada o pestanya normal) en lloc
  de ficar-se en un bucle.

### Què s'ha canviat

- `service-worker.js` i `server.js` — la carcassa del lloc només rep les
  capçaleres d'aïllament quan l'URL porta `?isolated=1`. Les pàgines que
  encauen un joc d'un altre domini (`ug-frame`) tornen a quedar fora de
  l'aïllament (el joc conserva les partides), excepte quan se les demana
  explícitament amb la mateixa etiqueta.
- `assets/js/player.js` — `reloadForGame()` (recàrrega amb l'aïllament
  que toca i el joc a l'URL), `needsPlainCatalog()` (jocs de tercers),
  `canBecomeIsolated()` (si les capçaleres es poden posar),
  `handleIsolation()` (decideix què cal fer) i `waitForServiceWorker()`
  (espera el control del service worker a la primera visita).
- `assets/js/main.js` — `openFromUrl()` obre el joc que demana l'URL
  després del recàrreg i treu l'etiqueta (és de una sola vegada).
- `assets/js/gameList.js` — els set jocs de tercers es marquen amb
  `tercers: true`.
- `assets/games/_embed/embed.js` — l'atribut `credentialless` només s'hi
  posa quan la pàgina és aïllada (que és el cas en què el navegador el
  demana); altrament el joc es carrega com un requadre normal i conserva
  les partides.

### Comprovat

- GTA III des d'un catàleg normal: el requadre interior es carrega **sense**
  `credentialless` i la partida hi és després de recarregar el catàleg.
- GTA IV des d'un catàleg normal: recàrrega a `/?isolated=1`, el catàleg
  queda aïllat i el joc s'obre al modal.
- GTA III des d'un catàleg aïllat: recàrrega sense aïllament i el joc
  s'obre al modal.
- Alternar GTA IV → GTA III → GTA IV a la mateixa pestanya: cada canvi
  d'aïllament es fa amb un sol recàrreg, sense bucles.
- Sense service worker: GTA IV s'obre en una pestanya nova aïllada.
- Recàrreg silenciós: en pitjar el joc, la pantalla de càrrega tapa el
  catàleg a l'instant; a la pàgina nova el catàleg no es veu fins que
  el joc s'ha obert; la cerca, la categoria i el desplaçament es
  recuperen.
- `node tools/check-all.mjs --no-open`: 8/8.

## Els jocs externs s'obren dins del modal

GTA III, GTA 2, Vice City, GTA V, Rocket League, Zelda OOT i Hollow Knight
s'obrien en una pestanya nova perquè el navegador rebutjava el seu requadre
dins del catàleg. Ara **s'obren tots dins del modal**, com la resta de jocs.

### Per què es rebutjava

El catàleg és una pàgina aïllada (`Cross-Origin-Embedder-Policy`), i en una
pàgina així el navegador només deixa instal·lar un requadre si el document
que hi va dins declara la seva pròpia política d'aïllament
(`coep-frame-resource-needs-coep-header`). Els jocs de tercers no ho fan: el
seu codi no es pot canviar.

### La solució: l'atribut `credentialless`

El requadre interior dels jocs encuats (`assets/games/_embed/embed.js`) es
carrega ara amb l'atribut `credentialless`: el navegador l'installa dins del
catàleg aïllat sense galetes i sense que el joc hagi de declarar cap
política d'aïllament. Els seus fills (el marc del lloc que l'hosting) es
carreguen igual, i el joc funciona dins del modal.

En canvi, les pàgines nostres que encauen un joc d'un altre domini
(`ug-frame`) **sí que s'aïllen** ara: el service worker i el servidor local
ja no les hi excluen. Sense això el navegador ni tan sols les deixava
instal·lar dins del modal.

Els jocs que hi juguen per primera vegada perden la partida en tornar a
carregar el catàleg: el context sense galetes és buidat. Els que estan al
nostre propi origen (GTA IV, Escape Road 3) no es veuen afectats.

Als navegadors que no coneixen l'atribut (Firefox), el joc no s'instal·la i
s'ofereix jugar-lo en una pestanya nova.

### Què s'ha canviat

- `assets/games/_embed/embed.js` — el requadre interior es carrega amb
  `credentialless`; avís amb la sortida a pestanya nova si el navegador no
  el coneix. Es treuen de la llista `allow` dues funcions que el navegador
  no reconeix (`web-share` i `pointer-lock`).
- `service-worker.js` i `server.js` — les pàgines de joc s'aïllen
  sempre (`Cross-Origin-Embedder-Policy: credentialless`), també les que
  encauen un joc de tercers.
- `assets/js/gameList.js` — els set jocs ja no s'obreixen en pestanya nova
  (es treu la marca `tab`).
- `assets/games/escape-road-3/26051406/config.js` — es defineix l'objecte
  global `config` que el motor del joc fa servir: sense ell, el motor
  llançava un error en arrencar i queden sense definir diverses funcions
  seves.

## Grand Theft Auto IV dins del modal + opció «Sincronitza versió» fora

S'afegeix **Grand Theft Auto IV** al catàleg (4.485 jocs) i **s'elimina
l'opció «Sincronitza versió»** del modal de configuració: només queda el
botó d'actualització de la barra de navegació.

### GTA IV

El joc es serveix des del mateix lloc (`assets/games/gta4/`, 16 MB) en lloc
d'encuar-lo des d'un altre domini. Així s'obre **dins del modal**, com la
 resta dels GTA, i el service worker li posa les capçaleres d'aïllament
(`Cross-Origin-Opener-Policy` i `Cross-Origin-Embedder-Policy`) que el
joc necessita per als fils compartits (`SharedArrayBuffer`) i per a WebGPU.

El disc del joc (6,6 GB) no es copia: el primer arrencament el baixa del
repositori oficial de l'autor i l'instal·la al navegador, igual que fa
a la pàgina original.

### Què s'ha canviat

- `assets/games/gta4/` — còpia local del joc: `index.html`, el motor
  (`gta4.js`, `gta4.wasm.gz`), els seus scripts (`scene3d.js`, `webui.js`,
  `gameinput.js`, `demo.js`, `touchinput.js`, `record.js`), les imatges i
  les tipografies del menú (`app0/`) i les descripcions del disc
  (`disc/disc.json`, `disc/lazy.json`).
- `assets/games/gta4/index.html` — l'HTML del joc, amb un retoc: si el
  servidor entrega el `.wasm.gz` ja descomprimit, no es torna a
  descomprimir.
- `assets/js/gameList.js` — entrada «Grand Theft Auto IV» després de GTA
  III, amb `type: "gta"` i `coi: true`. La categoria GTA queda ordenada:
  Grand Theft Auto, GTA 2, Liberty City Stories, GTA III, GTA IV, Vice
  City, San Andreas i GTA V.
- `assets/js/ui.js` — àlies de cerca per a GTA IV (`gta 4`, `gta iv`,
  `gta4`, `grand theft auto 4`).
- `assets/images/` — portada `gta4.webp` (400×400) amb el logotip del joc,
  la versió `gta4-140.webp` i el LQIP `lqip/gta4.webp`.
- `index.html`, `assets/js/settings.js`, `assets/js/main.js` i
  `assets/lang/{ca,en}.json` — fora del modal de configuració l'opció
  «Sincronitza versió» (i el codi que la manejava). El botó de la barra de
  navegació es queda.
- `README.md` i `version.json` — el recompte de jocs i la versió
  (`ula-v1.24.0`).

## Importació del paquet UGS: 4.484 jocs al catàleg

S'importa el ZIP `UGS-Files` (2.944 HTML) i el catàleg passa de 1.864 a
**4.484 jocs**. Els jocs que Poki servia amb una versió diferent es
substitueixen per la del paquet; es conserven la portada i el vídeo de Poki.
Els de Poki que no tenen versió al paquet es mostren igual, però amb l'avís
«Aquest joc encara no està disponible», esbojats i al final del llistat.

### Què s'ha canviat

- `assets/games/ugs/` — 1.368 fitxers del paquet (736 MB), ordenats per
  `html5/`, `flash/`, `emu/<plataforma>/`, `fnf/` i `eagler/`. Els 124 jocs
  que ja existien conserven el seu camí actual (`ugs/<slug>.html`); la resta
  de Poki comparteix el mateix espai de noms.
- `assets/js/gameList-ugs.js` — les 1.240 entrades noves (757 de consola i
  Flash a «retro», 483 a «altres»). `gameList.js` les concatena al final.
- `assets/js/poki-status.js` — les 165 redireccions de Poki al codi nou i les
  funcions `isPokiGame`, `isPokiAvailable` i `resolvePokiUrl`. Els jocs de
  Poki sense versió al paquet porten a `__unavailable__/<slug>.html`, que no
  existeix: així el reproductor falla igual en local i al lloc publicat.
- `assets/js/game-names.js` — `decodeEntities`, que treu les entitats HTML
  (`'`, `&`) dels títols de Poki en carregar, no al fitxer de dades.
- `assets/js/main.js` — el catàleg es construeix en dues passes: es
  descodifiquen els noms i es treuen les entrades que comparteixen fitxer,
  conservant la de Poki (que té portada i vídeo).
- `assets/js/ui.js` i `assets/css/components.css` — classe
  `unavailable-card`, el distintiu `unavailable-badge` i l'ordre
  `availableFirst()` abans del de favorits.
- `assets/videos/poki/` — 1.465 vídeos de Poki rebaixats en dues qualitats:
  el fitxer normal és la millor (314×314) i el `-low.webm` la pitjor (94×94),
  que es fa servir de reserva si el primer no carrega. S'hi mantenen els
  posters `.webp` que ja hi havia.
- `tools/poki-video-quality.mjs` — l'eina que baixa les dues qualitats;
  `tools/poki-mirror.mjs` i `tools/poki-catalog.mjs` s'actualitzen perquè
  els manifests portin el camp `videoLow` i el catàleg conservi
  `...GAMES_UGS`.
- `service-worker.js` — el precache dels mòduls nous.

### Fora del paquet

- Els 3 HTML de més de 100 MB no es poden pujar a GitHub (límit de 100 MB per
  fitxer): `clrabbithole106.html` (464,9 MB), `clColorboxmustard.html`
  (161,6 MB) i `clgdwaveover100mb.html` (115,5 MB).
- Els directoris `assets/games/poki-*` (8,5 GB) continuen fora del
  repositori, com abans.

### Verificació

- `npm run check` → **8/8 correctes** (4.521 entrades, totes amb el fitxer
  al disc i 42 mòduls ES que compilen).
- Playwright (Chromium): el catàleg mostra 4.484 targetes sense errors de
  consola; els jocs de Poki amb codi carreguen (vídeo de 314×314 en marxa) i
  els que no en tenen mostren l'avís amb opacitat 0,5 i cap distintiu.
- Els títols es llegeixen nets al cercador («Papa's Pastaria»).

## Categoria GTA's: GTA III i Vice City com a còpies pròpies (dades a catbox)

S'afegeix la categoria **GTA's** (icona Rockstar pròpia) i es netegen les
entrades GTA disperses. El catàleg queda amb: Grand Theft Auto, GTA III,
GTA: Vice City, GTA: San Andreas (pàgina informativa amb compte enrere) i
GTA V.

- `assets/games/_mirror/loader.js` — carregador compartit: baixa les parts
  `.tar.gz` de `files.catbox.moe`, les descomprimeix (gzip + tar en
  streaming) i les instal·la a l'OPFS; després intercepta `fetch` i
  `XMLHttpRequest` perquè el motor llegeixi les dades del navegador. Un cop
  instal·lat, el joc no fa cap petició externa.
- `assets/games/gta3/` i `assets/games/vicecity/` — còpies del motor
  (petites) amb la CSP, el carregador i les rutes absolutes reescrites a
  relatives. A Vice City també es treu la redirecció a quenq.com del
  `index.html` i del motor, i la font de Google es serveix local.
- Les dades grosses (GTA 3: 111 MiB; Vice City: ~339 MiB amb els efectes de
  so) es parteixen en `*.tar.gz` de menys de 200 MB (`tools/quenq-mirror`,
  no versionat) per pujar-les a catbox. Fins que no es pujin, els
  `parts.json` estan buits i el carregador ho avisa.
- `assets/games/sanandreas.html` — San Andreas no es pot servir des d'aquesta
  web: el seu codi només permet `san.quenq.com`/`localhost` i té un avís que
  prohibeix tocar les comprovacions d'amfitrió; a més la seva CSP no permet
  embeder-lo des del nostre domini. De moment queda una pàgina informativa amb
  compte enrere fins al 10/12/2026.
- Portades noves (`clgta3`, `clgtavicecity`, `clgtasanandreas`) amb variants
  400×400, 140×140 i lqip.
- `assets/js/config.js`, `assets/js/icons.js`, `assets/lang/*.json`,
  `assets/js/gameList.js`, `assets/js/ui.js` — categoria, icona, traduccions,
  entrades i àlies de cerca.

### Verificació

- Playwright (Chromium): GTA III i Vice City instal·len les parts a l'OPFS,
  arrenquen (canvas 1280×720), tornen a obrir-se sense descarregar res, i amb
  la xarxa tallada segueixen servint les dades; zero peticions externes i zero
  errors de consola.
- `npm run check` → **8/8 correctes**.

## Penalty Shooters 1, 2 i 3: còpies completes i offline

El catàleg tenia només el 3, i era un wrapper que carregava el joc de
GameDistribution des de la xarxa. Ara els tres jocs són còpies completes
dins del repositori i funcionen sense cap connexió: el 1 i el 2 de les build
oficials de Poki (`*.gdn.poki.com`) i el 3 del build de GameDistribution que
embebeix la llista regional de Poki.

### Què s'ha canviat

- `assets/games/penaltyshooters1/` — build de Construct 2 de Poki: 149 fitxers
  del manifest offline (`offline.js`) més `index.html`, `offlineClient.js`,
  `sw.js` i `offline.js`.
- `assets/games/penaltyshooters2/` — build de Construct 3 de Poki: 90 fitxers
  del manifest (`offline.json`) més `index.html`, `offline.json` i `sw.js`.
- `assets/games/penaltyshooters3/` — build de GameDistribution (Construct 3):
  311 fitxers del manifest més `index.html`, `offline.json` i `sw.js`.
  L'antic `assets/games/penaltyshooters3.html` (el wrapper amb l'iframe
  remote) s'ha esborrat.
- Adaptadors locals en lloc dels SDK publicitaris remots:
  - `poki-sdk.js` (1 i 2): `PokiSDK` amb les API que fa servir el joc,
    sense anunci ni xarxa.
  - `gamedistribution-sdk.js` i `crazygames-sdk.js` (3): `gdsdk` i
    `CrazyGamesConstructSDK` locals.
- `assets/games/penaltyshooters2/scripts/main.js`: el beacon de
  `leveldata.poki.io` (que depenia de `poki_doBeacon`, activat al projecte)
  s'ha desactivat: la còpia local no ha de trucar cap servidor de Poki.
- `assets/games/penaltyshooters3/index.html`: els dos adaptadors es carreguen
  de forma sincrona abans del runtime, i es treuen les injeccions
  dinàmiques equivalents de `scripts/project/main.js` i
  `scripts/project/gd-sdk.js` (hi havia una carrera: el joc podia cridar el
  SDK abans que existís).
- `server.js`: nous Content-Type per als fitxers que necessiten aquests jocs
  (`.wasm`, `.glb`, `.gltf`, `.m4a`, `.txt`). Abans el servidor local
  responia 415 i el 2 i el 3 no arrencaven a l'app d'escriptori.
- `assets/js/gameList.js`: entrades de *Penalty Shooters*, *Penalty Shooters
  2* i *Penalty Shooters 3* (el 3 passa de `penaltyshooters3.html` a
  `penaltyshooters3/index.html`).
- `assets/images/`: portades oficials de Poki per al 1 i el 2, amb les
  variants de 400×400, 140×140 i lqip de 16×16.

### Verificació

- Manifests: 149 + 90 + 311 fitxers, tots al disc i tots servits amb HTTP
  200 pel servidor local.
- Playwright (Chromium): els tres jocs arrenquen, renderitzen i es juguen
  dins l'iframe del reproductor, amb els service workers actius i sense cap
  petició externa, cap error de consola i cap error de pàgina.
- `npm run check` → **8/8 correctes**.

## Correcció: el lloc no s'obria (ERR_FAILED + version.json 404)

Símptomes: `Failed to convert value to 'Response'`, `The FetchEvent for
"…/unblocked-games/" resulted in a network error response`, l'avís
`version.json: Unexpected token '<'` i, al final, `ERR_FAILED`.

### Causes

1. **La navegació responia `undefined`.** Al gestor de `fetch`, la branca
   `request.mode === 'navigate'` feia `fetch(request).then((response) => {
   … return cache.put(...) })`. `cache.put` resol a `undefined`, així que
   `respondWith` rebia `undefined` i el navegador tombava la navegació amb
   ERR_FAILED. Passava a *totes* les càrregues de pàgina un cop el service
   worker agafava el control, i per això el lloc sencer semblava caigut.
2. **La branca d'assets podia resoldre `undefined`.** `return cached ||
   fetchPromise`, amb `fetchPromise.catch(() => cached)` quan no hi ha
   còpia, també donava un `undefined` a `respondWith` (mateix TypeError).
3. **`version.json` no es publicava.** El workflow `pages.yml` copiava a
   `_site` un llistat fix de fitxers i no hi havia `version.json`; GitHub
   Pages responia 404 amb la pàgina d'error en HTML i `resp.json()` petava
   amb `Unexpected token '<'`. Passava el mateix a l'app d'escriptori
   (`extraResources` de `package.json`).
4. **`storeGame` podava una cau inexistent.** Cridava `trimCache(GAMES_CACHE,
   …)` i `GAMES_CACHE` no està definit enlloc: la poda sempre fallava.

### Què s'ha canviat

- `service-worker.js`
  - `serveNavigation()` i `serveAsset()` noves: **totes** les branques
    resolen un `Response`. Si la xarxa falla, es mira la cau i, si no hi
    ha res, es retorna una pàgina pròpia «Sense connexió» (503) en comptes
    de `Response.error()` o `undefined`.
  - `keepAlive(event, work)`: marca la feina de fons amb `waitUntil` sense
    que un rebuig puga tombar la resposta.
  - `loadCacheVersion()` comprova `resp.ok` i que el cos comence per `{`
    abans de fer `JSON.parse`; el fallback ja no escup l'error de sintaxi.
  - `serveGame`, `serveImage`, `serveLQIP` i `serveOffline` tenen fallback
    a la cau i mai no retornen `undefined`.
  - `storeGame(cache, cacheName, …)` rep el nom real de la cau i la poda
    funciona.
  - `GET_VERSION` respon pel `MessagePort` que envia la pàgina (abans
    responia pel `client` i la comprovació de versió sempre caducava).
- `.github/workflows/pages.yml` i `package.json`: `version.json` passa a
  formar part del lloc publicat i de l'app d'escriptori.
- `assets/js/settings.js`: el registre del SW usa `updateViaCache: 'none'`,
  fa `registration.update()` i envia `SKIP_WAITING` a la versió en espera;
  arreglats els `</div>` que tancaven un `<span>` al botó de sincronitzar.
- `version.json`: pujada a `ula-v1.18.0` per forçar la rotació de caches.

## Secció Social (navbar → hub → xat → lligues)

Petició: una secció **Social** al costat de *Jocs* i *Estadístiques*, amb
hub d'amics i presència, cerca, notificacions, lligues/competicions/duels,
xat, feed d'activitat, regals i mode espectador. I, en un segon moment,
que tot això estigués **en codi modular** en comptes d'un sol fitxer.

### Què s'ha fet

- `index.html`
  - Afegida la píndola `<span class="nav-link" id="link-social"
    data-view="social" data-i18n="nav.social">Social</span>` dins de
    `.nav-center`, entre *Estadístiques* i el final del contenidor.
  - Eliminats el botó `#socialBtn` i el menú desplegable `#socialMenu`
    que s'havien afegit abans a `.nav-right` i que desbordaven la barra.
  - Eliminat el bloc `<script>` que hi havia al final del document i que
    només servia per obrir/tancar aquell menú.
  - Restaurada la clausura `</html>` i la línia en blanc que s'havien
    perdut durant les proves.
  - Nova secció `<section id="view-social" class="view">` amb una
    capçalera (`nav.social` + `social.subtitle`) i `<div id="socialRoot">`.
  - Nou enllaç a `assets/css/social.css`, **abans** de `responsive.css`
    perquè els punts de tall puguin guanyar-lo.
  - L'ordre final de `.nav-right` és: `#searchContainer`,
    `#settingsWrap`, `#themeBtn`, `#accountBtn`.

- `assets/js/` — el Social, en set mòduls plans (no un de sol):
  - `social-store.js` — l'única capa que sap com es desa l'estat
    (`localStorage`, clau `ulaSocial`), amb dades de demostració
    (`seed`/`merge`/`ensureChat`), consultes (`findPerson`,
    `iconOfName`), `notify` i la setmana ISO de la lliga.
  - `social-ui.js` — utilitats de dibuix: `byId`, `esc`, `t` (traducció
    **ja escapada**), `get` (traducció crua, per a atributs i dades),
    noms d'estat/activitat, `timeAgo` i `countdown`.
  - `social-hub.js` — les quatre targetes (amics, lliga, activitat,
    regals), la cerca, i `handleAction` amb totes les mutacions.
  - `social-modals.js` — mini-perfil i mode espectador.
  - `social-chat.js` — el calaix: canals, «escrivint…», reaccions i
    mini-jocs.
  - `social-sim.js` — la presència simulada (cada 12 s un amic canvia
    d'estat) i el reinici setmanal de la lliga.
  - `social.js` — l'orquestrador: munta les peces, escolta els botons
    dels modals i repinta quan canvia l'idioma.
  - El graf queda **sense cicles**: `store → ui`, `hub → modals`,
    `social.js` ho enganxa tot. Els botons `[data-soc]` de dins dels
    modals els escolta l'orquestrador, no el hub.
- `assets/css/social.css` — estil glass propi (classes `soc-*`), amb
  punts de tall per a tauleta i mòbil.
- `assets/lang/*.json` (100 fitxers)
  - Afegida la clau `nav.social` just després de `nav.stats`.
  - Afegides les **32 claus `social.*`** després de `nav.social`, en el
    mateix ordre a tots els fitxers. Traduïdes una a una als ~98 idiomes
    que no són `ca` ni `en` (fet amb grups de subagents en paral·lel).
- `assets/js/router.js` — `'social'` a `VIEWS` i comentari al dia.
- `assets/js/main.js` — `initSocial()` després de l'idioma i del compte.
- `assets/js/config.js` — `STORAGE_KEYS.social = 'ulaSocial'`.

### Errors trobats i arreglats

1. **`renderChat()` cridava `chatMessageRow`, que no existeix.** El
   render de missatges feia servir `messageRow`. En unificar-ho, el xat
   hauria petat en pintar l'historial. Unificat a `messageRow`.
2. **`social.giftSend` no existeix a `ca.json`.** L'antic codi demanava
   aquesta clau (singular) quan l'única que hi ha és `social.giftSent`.
   `check-lang` ho hauria marcat com a «clau usada però absent». El botó
   de regal fa servir `social.accept`, i `social.giftSent` s'usa per a la
   notificació d'enviar un regal des del mini-perfil.
3. **L'enllaç profund `?view=social` no obria la secció.** `main.js`
   només navegava cap a `stats` quan l'URL ho demanava; recarregar la
   pàgina a la secció Social tornava a *Jocs*. Afegit el cas `social`.
4. **La campana comptava les sol·licituds d'amistat.** Amb dues
   sol·licituds pendents, la insígnia marcava «2» tot i no haver-hi cap
   notificació, i en obrir-la no hi sortien. Ara compta només
   notificacions no llegides; les sol·licituds tenen la seva secció.
5. **`tt()` no el veia `check-lang`.** Les claus amb majúscules
   (`social.searchPlayers`, `social.noFriends`, `social.chatPh`,
   `social.status*`) només es detecten amb crides `t('…')` o `get('…')`,
   i `tt('…')` no encaixava amb cap patró. Renombrat a `t` (text escapat)
   i `get` (text cru per a dades i atributs).
6. **L'aragonès (`an`) va quedar en anglès.** El subagent del grup
   `am/an/ar` en va traduir dos i va deixar aquest. Traduït a mà
   (`tools/tmp/fix-an-social.mjs`), respectant ordre, indentació i salts
   de línia del fitxer.

### Què **no** s'ha tocat

- `assets/games/clgtavicecity.html` i `assets/games/clhollowknight.html`
  estan modificats al directori de treball però són **fora d'aquest
  canvi** (l'últim ja ho estava abans de començar; el primer és la
  pàgina original de gtavice.city i no el wrapper net del repositori). No
  s'inclouen al commit.

## Sincronització del compte (claus i fitxers compartits)

La feina de sincronització del compte comparteix fitxers amb el Social
(`config.js`, `main.js` i els 100 fitxers d'idioma amb les claus
`sync.*`), així que va al mateix commit:

- `assets/js/state.js` — `readCloudState()` i `applyCloudState()`.
- `assets/js/cloud.js`, `assets/js/cloud-ui.js`, `assets/js/sync-core.js`
  — motor de sincronització i interfície del modal de conflictes.
- `assets/css/components.css` — estil `.auth-sync` i `#syncModal`.
- `assets/js/config.js` — `SYNC_INTERVAL_MS`, `SYNC_IDB_INTERVAL_MS` i
  les claus `sync.*` de `STORAGE_KEYS`.

## Verificació

- `node tools/check-all.mjs` → **9/9 correctes**.
- `node tools/check-lang.mjs` → **100 idiomes × 123 claus**, ordre i
  marcadors correctes, **cap avís** de clau sense usar.
- `node tools/check-modules.mjs` → **31 mòduls, graf correcte**.
- `node tools/tmp/pw-navbar.mjs` (Chromium) → **7/7 OK**: logotip a
  l'esquerra, 3 píndoles amb els textos exactes, ordre de `.nav-right`
  correcte, res no desborda, clic a *Social* sense excepcions, 0 errors
  de consola.
- `node tools/tmp/pw-social.mjs` (Chromium) → **54/54 OK**, entre d'altres:
  les 4 targetes del hub, 6 amics, 9 posicions de lliga amb ascensos i
  descensos, el temporitzador del torneig, la cerca que filtra, desafiar
  (campana), fixar, mini-perfil amb 3 estadístiques, mode espectador,
  regalar, acceptar/rebutjar sol·licituds, reclamar regals, reaccionar al
  feed, el xat (4 canals, enviar missatge, mini-joc, reaccions, tancar),
  el canvi d'idioma en calent i l'enllaç `?view=social`; sense
  desbordament horitzontal ni a 1366 ni a 390 px, i 0 errors de consola.

---

*Fitxer de treball; es farà servir com a missatge del commit local.*
