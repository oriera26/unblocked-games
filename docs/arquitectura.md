# Arquitectura

El projecte és una **web estàtica**: cap pas de compilació, cap framework, cap
dependència en temps d'execució. El navegador rep els mateixos fitxers que
hi ha al repositori. Això és el que permet que la web i l'app d'escriptori
siguin exactament el mateix producte.

## Les capes

```
┌──────────────────────────────────────────────────────────────┐
│ index.html          La carcassa: navbar, catàleg i modal      │
├──────────────────────────────────────────────────────────────┤
│ assets/js/         51 mòduls ES, sense build                │
│   main.js          Punt d'entrada: enganxa les peces         │
│   ui.js            Targetes, cerca, categories,Infinite scroll│
│   player.js        Obrir un joc, aïllament, volum, error      │
│   catalogue.js     Neteja i ordre del llistat                │
│   state.js         Progrés, favorits, ratxa (localStorage)   │
│   …                (vegeu la llista de mòduls al final)      │
├──────────────────────────────────────────────────────────────┤
│ service-worker.js  Cau, precache i capçaleres d'aïllament   │
├──────────────────────────────────────────────────────────────┤
│ assets/games/      Els jocs (HTML) i els seus recursos       │
│ assets/offline/    Els jocs que es poden baixar               │
└──────────────────────────────────────────────────────────────┘
```

### La carcassa (`index.html`)

Un sol document: la barra de navegació, el catàleg, el modal del joc i els
avís (mòbil, joc no disponible). Els mòduls i les traduccions s'hi carreguen
amb `defer`, i el manifest i la CSP hi són declarats.

El nav té tres parts: el logotip (`nav-left`), les pestanyes (`nav-center`) i
els botons (`nav-right`). Les dues darreres van dins d'un `nav-panel`, que a
l'escriptori fa `display: contents` (és a dir, no hi ha cap caixa: el nav
continua sent una sola fila) i al mòbil és el **full lateral de vidre que
neix sota el capçal i s'obre a la vora dreta**, amb totes les opcions dins.
La configuració s'hi obre com un desplegable més: al mòbil el panell de
configuració surt del fluxu del botó (`display: contents`) i ocupa tota
l'amplada del full.

A sota del nav hi ha la **píl·la de pestanyes del mòbil** (`#tabBar`): Jocs,
Estadístiques, Social i Perfil. És la navegació principal del telèfon i no
existeix a l'escriptori, on el segment blau del nav fa la mateixa feina. La
tira de categories (`#categoryContainer`) es crea dues vegades des del mateix
catàleg `CATEGORIES`: en píldores a l'escriptori i en files `[Icona] Nom >`
per al mòbil; al mòbil la tira es queda amagada (`display: none`).

### La interfície mòbil: patrons d'iOS

Al mòbil (≤640 px) la interfície segueix els patrons d'Apple, i no pas una
adaptació del disseny d'escriptori:

| Patró | Com s'aplica aquí |
| --- | --- |
| Els controls surten per damunt del contingut | El capçal (dalt) i la píl·la de pestanyes (fons) són fixes i floten; el contingut hi passa per sota i s'esvaeix a la vora |
| La zona del polze | La navegació principal és la píl·la flotant **a la part de baix** (Jocs, Estadístiques, Social i Perfil; 16 px laterals, 12 px de marge inferior, àrea segura respectada) |
| El capçal no tapa el sistema | El capçal és a dalt, però **sota l'àrea segura** (`env(safe-area-inset-top)`): ni la bateria, ni les dades, ni l'hora hi cauen a sota |
| Menús, no cortines | El menú és un **full lateral de com a molt 340 px** (88 vw), ancorat a la vora dreta, que neix sota el capçal i baixa fins al peu (`z-index: 1250`). El vel (`#sheetBackdrop`, `z-index: 1150`) ennoga el contingut i el tanca |
| Objectius de toc de 44 pt | Les files del menú, les files de filtre i el botó de menú fan 44 px |
| Llista, no pàgina | Les files són llistes amb icona, text de 16 px i accessori a la dreta (la versió, la fletxa de la configuració). Les files de filtre porten `[Icona] Nom >`, i l'activa va en blau i en negreta |
| Material de vidre | `--liquid-*` (main.css): cos translúcid, desfoque fort, vora lluminosa i brill especular. S'aplica al capçal, a la píl·la de pestanyes i al full lateral. El vidre és de la **capa de navegació**, no del contingut |
| Vora en desplaçar-se | El contingut es difumina sota el capçal i sota la píl·la (`body::before`), i la tira de categories es difumina als extrems que amaguen contingut: a la dreta només si encara queda per desplaçar, a l'esquerra només si ja se n'ha desplaçat. La difuminació es fa amb una **màscara**, no amb un color opac, perquè la vora arrodonida de la càpsula de vidre quedi sencera (`syncCategoryEdges`, `assets/js/ui.js`) |

L'escriptori no canvia: la barra continua a dalt, centrada, amb el logotip,
les tres pestanyes i els botons a la dreta.

La **CSP** és la primera línia de defensa: `script-src 'self'` vol dir que
només s'executa codi del mateix origen. Als jocs de tercers els hi encua el
servei que els publica; el nostre codi no s'hi barreja.

### Els mòduls (`assets/js/`)

`main.js` és el punt d'entrada i és **deliberadament prim**: no hi ha cap regla
de negoci, només enllaços. La lògica viu en mòduls petits, cada un amb una
responsabilitat:

| Mòdul | De què s'ocupa |
| --- | --- |
| `main.js` | Arrencada, filtres, obertura del joc demanat per l'URL |
| `catalogue.js` | Construeix el llistat final: neteja els noms, elimina duplicats, posa els jocs fixats al principi i els jocs de Poki al final |
| `gameList.js`, `gameList-ugs.js` | Les dades del catàleg (4522 entrades) |
| `ui.js` | Dibuixa targetes, cerca, la llista de filtres (píldores a l'escriptori, files al mòbil) i Infinite scroll |
| `player.js` | Obre el joc dins del modal, decideix l'aïllament i gestiona el volum |
| `modal-controls.js` | Els botons del modal només quan es mou el ratí |
| `router.js` | Les vistes (`arcade`, `stats`, `social`, `profile`, `404`) sense recàrrega i el canvi de pestanya a la píl·la del mòbil |
| `nav-menu.js` | El capçal i el full lateral del mòbil (logotip + botó de menú), la píl·la de pestanyes i el vel que tanca el full |
| `grid-fit.js` | El topall de la mida de les targetes de la graella |
| `state.js` | Progrés, favorits i ratxa al `localStorage` |
| `volume.js`, `game-volume.js` | El volum de cada joc, dins i fora del requadre |
| `offline-games.js`, `offline.js` | Els jocs que es poden baixar i la seva memòria cau |
| `update.js` | El botó d'actualització de la navbar |
| `quiet-mode.js`, `boot-screen.js` | El recàrreg invisible i la pantalla de càrrega |
| `device.js` | Si el dispositiu és un mòbil de debò |
| `i18n.js`, `game-names.js` | Els 100 idiomes i els títols nets |
| `auth.js`, `cloud.js`, `sync-core.js` | El compte i la sincronització |
| `social-*.js` | El xat, les lligues i les imatges pujades |

### El service worker (`service-worker.js`)

És el que fa possible que el lloc funcioni **sense connexió** i, alhora, el
que pot posar les capçaleres d'aïllament que GitHub Pages no deixa posar.
Ho explica [offline.md](offline.md) i [aillament.md](aillament.md).

### Les imatges: portada i *placeholder*

Cada targeta dibuixa **una sola imatge**: la portada de 150 px. Mentre aquesta
no ha arribat, el que es veu és el **LQIP**, una còpia de 16×16 (menys de
250 B) de la mateixa portada, que el navegador escala com a fons. El LQIP no
se treu quan arriba la imatge, sinó quan la classe `loaded` de la targeta es
posa: això ho fa `ui.js`, en l'event `load` de la imatge. Si el vídeo del
ratolí encara no ha arribat, el LQIP hi queda al davant (el vídeo només tapa
la portada quan ja té fotograma: `is-playing`).

Les rutes es resolen a `lqip.js`, que és l'únic lloc on es sap on viu cada
portada: `assets/images/<base>-150.webp` i `assets/images/lqip/<base>.webp`.
Les genera `tools/make-covers.mjs` a partir de les originals de 400 px, que
es queden al repositori com a font i **no es publiquen**.

### El pes de la pàgina

La primera pantalla carrega poc més d'1 MB (comprimit, com ho serveix GitHub
Pages), i ésFruit de quatre decisions:

- **Les fonts en WOFF2**, que ocupen un quart dels OTF. De les tres que hi
  ha, només es preloaden les dues que es veuen a la primera pantalla.
- **Lucide en subconjunt**: de les 2.126 icones de la biblioteca, la web
  n'utilitza 80. El subconjunt (`assets/vendor/lucide-icons.min.js`) pesa
  15 KB; la sencera (436 KB) no es publica.
- **El Social en segon pla**: els seus mòduls (uns 130 KB) només es
  carreguen si hi ha sessió, i en segon pla (`requestIdleCallback`).
- **El que no cal a l'inici, no es carrega**: la taula de nivells (79 KB) es
  demana només quan s'obren les estadístiques, i les cent opcions de la
  llista d'idiomes no es creen fins que s'obre el desplegable.

## Els fluxos principals

### Obrir un joc

```
usuari pitja una targeta
        │
        ├─► ui.js: filtratge i dibuix de la targeta
        │
        └─► player.js: launch(joc)
                 │
                 ├─ hi ha el joc al disc?  (game-availability.js)
                 ├─ cal un altre aïllament? → recàrreg silenciós  (quiet-mode.js)
                 ├─ és un mòbil de debò?   → avís i «Entesos»
                 └─► openGame(): el joc entra al modal
                         ├─ el service worker injecta el pedaç de volum
                         └─ l'iframe carrega assets/games/... o el lloc de tercers
```

### El referrer del requadre del modal

El requadre del modal es crea amb `referrerpolicy="same-origin"` (a
`index.html` i a `player.js`), no amb `no-referrer`. Alguns jocs del mateix
origen —*Smash Karts*— construeixen un URI amb `document.referrer` quan
detecten que estan dins d'un requadre: amb el referrer buit, el motor del joc
llança `UriFormatException: Invalid URI: The URI is empty`, la inicialització
s'atura i el joc es queda a la pantalla de càrrega per sempre, sense cap error
visible a la pàgina (només a la consola del requadre).

Amb `same-origin`, els jocs del mateix origen reben l'adreça del catàleg i els
de tercers no en reben cap: el referrer que rebran és sempre del mateix lloc
que els serveix el joc. El servidor local (`tools/server.js`) posa
`Referrer-Policy: same-origin` a les respostes dels jocs perquè el
comportament de l'app d'escriptori sigui el mateix que el del web (a GitHub
Pages no hi ha cap capçalera `Referrer-Policy`).

### Dins del joc: la partida i els anuncis del *My Perfect Hotel*

El *My Perfect Hotel* és un Unity WebGL publicat sencer al lloc, i el seu
mirror porta tres fitxers propis al costat del carregador de Poki
(`assets/games/poki-my-perfect-hotel/loaders/`):

```
index.html
  ├─ window.__poki_no_ads = true     ← el SDK de Poki no carrega la pila d'anuncis
  ├─ window.config.autoSyncPersistentDataPath = true
  │                                     ← Emscripten desa la partida tot sol
  └─ loaders/ula-save.js              ← recupera el punter de la partida
     loaders/ula-flush.js             ← còpia de seguretat i restauració de la partida
     loaders/ula-ads.js               ← el sistema d'anuncis
     loaders/master-loader.js          ← espera la recuperació i remapa /idbfs
```

**La persistència.** Unity desa la partida al `PlayerPrefs`, dins del sistema
de fitxers virtual (`/idbfs/<hash>/PlayerPrefs`), que Emscripten desa a
l'IndexedDB. Amb `autoSyncPersistentDataPath`, cada escriptura marca el
fitxer com a modificat i en desa la carpeta persistent a l'instant: la
partida no depèn de que el joc demani la sincronització a mà (que és el que
feia que es perdés en tancar el modal). El carregador de Poki recorda la
carpeta de la partida amb la clau `savegame_idbfs_hash` del `localStorage`;
`ula-save.js` la recupera de l'IndexedDB si s'ha perdut, i el
`master-loader.js` n'espera la recuperació abans de carregar Unity.

**La còpia de seguretat (`ula-flush.js`).** El desat automàtic
d'Emscripten es fa amb un `setTimeout(syncfs, 0)`: quan la pestanya queda en
segon pla, el navegador congela els temporitzadors i la sincronització no
s'executa; en tancar la pestanya, la partida es perd. `ula-flush.js` ho
salvarium: intercepta el `lookup`/`mknod` del muntatge IDBFS (aquesta build
no exporta el `FS` d'Emscripten) per.agafar el `PlayerPrefs` de la memòria
del joc i en desa una còpia a l'IndexedDB (escriptura pròpia, sense
temporitzadors) i al `localStorage` (síncron). Quan la pestanya s'amaga o es
tanca, en força el desat; i en arrencar, si la còpia de l'IndexedDB falta,
està corrupta o és més vella, la restaura (dins de `window.ulaSaveRecovery`,
que el carregador de Poki espera abans de carregar Unity).

**Els anuncis.** `ula-ads.js` intercepta `window.PokiSDK` i en connecta tres
mètodes amb un accessor (no amb una assignació simple, perquè el nucli de
Poki els reassigna després):

| Mètode | Què fa |
| --- | --- |
| `commercialBreak` | Res: el joc continua sense pauses ni finestres |
| `displayAd` | Res |
| `rewardedBreak` | Mostra el vídeo curt i concedeix la bonificació |

El vídeo és 16:9 i ocupa tota la pantalla amb un sol element de vídeo
(`object-fit: cover`), sense còpies difuminades al darrere i sense cap botó
d'ometre: la barra de progrés de baix avança amb `transform: scaleX()` i
l'anunci s'omet sol als 13 segons, quan es concedeix la bonificació. La
bonificació només es concedeix si l'usuari ha clicat alguna cosa en els
darrers sis segons: si el joc demana l'anunci sol, la crida es rebutja sense
vídeo i sense bonificació.

El vídeo és l'anunci definitiu de la casa: 13,38 s, reencodejat a 1280×720
i 30 fps (VP9 i H.264, sense àudio) al directori `media/` del joc
(`anunci-vertical.webm`, que és el que usen tots els navegadors moderns, i
`anunci-vertical.mp4`, que és la reserva). Per canviar-lo, només cal
substituir-los.

### Els jocs que no viuen al lloc publicat
Els jocs massa grossos per al límit de GitHub Pages no es publiquen: es
serveixen des del repositori mateix. N'hi ha de dos tipus:

- **Els autònoms** (cap fitxer germà): el carregador
  `assets/games/_remote-loader.html` baixa el joc i l'escriu dins del
  requadre. GitHub serveix els `.html` com a `text/plain` i el navegador no
  dibuixa un text com si fos una pàgina; el carregador hi posa la base i el
  document sencer.
- **Els jocs offline** (els sis grans de `assets/offline/`): el `service
  worker` els baixa del repositori, els desa a la memòria cau i els serveix
  com a `text/html`. Un cop baixats, es juguen sense xarxa.

En tots dos casos el joc acaba sent del mateix origen que el catàleg, i per
tant continua sent un joc normal: mateix origen, mateix aïllament, mateix
control de volum. Els fitxers locals (a l'app d'escriptori i al servidor
local) tenen prioritat i no es toquen.

### Els vídeos: sempre des del repositori

Els vídeos són previsualitzacions en *hover* i ocupen 1,039 MB. No s'han
publicat mai al lloc web (no hi caben) i **no van tampoc al paquet de
l'app d'escriptori** (farien l'instal·lador impossible de construir: el
NSIS no passa de 2 GB).

Per això l'adreça del vídeo es resol ** sempre** cap al repositori
(`raw.githubusercontent.com`), sense cap distinció entre la web i l'app:
`ui.js` ho fa amb `videoSrc()`, que crida `rawUrl()` del mòdul
`remote-assets.js`. Abans hi havia un `isLocalHost()` que triava entre la
còpia local i la remota; s'ha eliminat perquè ja no hi ha cap còpia local
que servir.

Això no es nota: el vídeo es descarrega igual, el navegador el posa en
cache i la previsualització funciona com abans. El que no hi ha és un
gigabyte d'instal·lador.

### Els sis jocs offline grans

Els sis jocs de `assets/offline/` (220 MB) **sí que van al paquet de l'app**,
perquè allà no hi ha `service worker` (`settings.js` no el registra quan
`window.ulaDesktop` és cert) i el joc s'ha d'obrir directament del disc. A
la web es comporten com sempre: el `service worker` els baixa del repositori
i els desa a la memòria cau.

La diferència la marca `tools/make-app-filter.mjs`, que genera el filtre del
paquet a partir de la mateixa llista d'exclusions que fa servir el lloc
publicat, i `tools/check-app-package.mjs`, que simula el filtre i avisa si
falta res o si el paquet es fa massa gran.

### El recàrreg silenciós

Algunes decisions (l'aïllament del catàleg) només es poden prendre en una
càrrega nova, perquè depenen de capçaleres HTTP. Quan cal, la pàgina es
recarrega amb l'etiqueta pertinent (`?isolated=1`) i el joc demanat s'obre
automàticament després (`?open=...`). L'usuari no veu el catàleg recarregant-se:
només la pantalla de càrrega, i el catàleg torna on era (mateixa categoria,
mateixa cerca, mateix desplaçament). Detall a [aillament.md](aillament.md).

### La resposta a un error de xarxa

El service worker respon primer de xarxa, després de la cau i, al final, amb
`offline.html`. Si el que falla és un **joc** dins del modal, el requadre
mostra `offline.html` (que diu que el joc no funciona), no el catàleg sencer.

## Les decisions que sostenen l'arquitectura

| Decisió | Motiu |
| --- | --- |
| Sense framework ni build | El lloc ha de funcionar amb els fitxers del repositori, servits per GitHub Pages. Un build afegiria una cadena de dependències que no cal per a un catàleg. |
| Mòduls ES, no unDiccionari | El navegador els carrega i els deixa en cache. Es poden llegir i depurar com a codi normal. |
| Un servei local propi, sense dependències | El mateix servidor serveix la web local i el lloc dins de l'app d'Electron, i pot posar capçaleres que GitHub Pages no accepta. |
| El `service worker` com a únic lloc amb capçaleres | És l'únic que, a la web, pot decidir si la pàgina va aïllada. |
| Dades en fitxers JS, no en JSON | Els jocs tenen camps que no són JSON (com `direct`, URLs amb paràmetres) i el llistat es filtra en memòria. |

## Els mòduls, un a un

```
auth.js           boot-screen.js     boot-watch.js       catalogue.js
cloud.js          cloud-ui.js        config.js           detection.js
device.js         firebase-config.js game-availability.js
game-names.js     game-path.js       game-volume.js      grid-fit.js
i18n.js           icons.js           imageFormats.js     league-score.js
levels.js         load-queue.js      lqip.js             main.js
modal-controls.js nav-menu.js        offline.js          offline-games.js
offline-sources.js player.js         playtime.js         poki-status.js
quiet-mode.js     remote-assets.js   router.js           settings.js
social.js         social-chat.js     social-db.js        social-hub.js
social-imgbb.js   social-modals.js   social-notify.js    social-store.js
social-ui.js      state.js           sync-core.js        ui.js
update.js         volume.js
```

(`gameList.js` i `gameList-ugs.js` són les dades del catàleg: 4.522
entrades, i no són mòduls de lògica.)
