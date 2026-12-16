# Els jocs

Al catàleg hi ha jocs de tres origens, i cadascú es comporta una mica
diferent. La diferència no és de forma (tots s'obren al mateix modal) sinó de
fon: on viu el motor i què cal perquè funcioni.

## Els jocs de la casa

*ulaFootball*, *Neon Arena* i *Escape Road 3* viuen al repositori, a
`assets/games/`. El motor i les dades són nostres i s'executen al mateix origen
que el catàleg, així que comparteixen el `storage`, el pedaç de volum i, si
l'usuari ho vol, l'emmagatzematge persistent.

## El referrer del requadre del modal

Els jocs del mateix origen es juguen dins d'un requadre (el modal del catàleg),
i alguns d'ells —*Smash Karts*— construeixen un URI amb el **referrer** quan
detecten que estan dins d'un requadre. Amb el referrer buit, el motor del joc
llança `UriFormatException: Invalid URI: The URI is empty`, la inicialització
s'atura i el joc es queda a la pantalla de càrrega per sempre: **cap error
visible a la pàgina**, només a la consola del requadre.

Per això el requadre del catàleg demana el referrer amb
`referrerpolicy="same-origin"` i no amb `no-referrer`:

| Política | El joc rep | Què passa |
| --- | --- | --- |
| `no-referrer` | res | el joc es queda penjat a la càrrega |
| `same-origin` | l'adreça del catàleg, perquè és del mateix origen | el joc arrenca i arriba al menú |

Amb `same-origin`, els jocs de tercers (que són d'un altre domini) **no**
reben cap referrer: només el reben els del mateix origen, i el que reben és
l'adreça del mateix lloc que els serveix. La prova que hovigila és
`tools/test-game-frame.mjs` (comprovació 23 de `tools/check-all.mjs`).

## Els jocs amb còpia local

Hi ha jocs que **no són del catàleg de Poki** però que sí que tenen els
fitxers dins del repositori, perquè la seva còpia local substitueix la del
mirror de Poki (que no es publica):

| Joc | Carpeta | Què hi ha |
| --- | --- | --- |
| *BuildNow.GG* | `assets/games/buildnow-gg/` | El build de Unity (WebGL) publicat originalment a CrazyGames: carregador, wasm, dades i framework, més el `StreamingAssets` amb el catàleg d'Addressables |
| *Smash Karts* | `assets/games/smash-karts/` | El lloc sencer de smashkarts.io: HTML, estils, scripts, imatges, el build de Unity i els 163 *bundles* d'Addressables |

En tots dos casos el joc s'obre **des del mateix origen**, sense cap petició
a un servidor de tercers per als fitxers: l'única cosa que continua anant
cap fora és el compte i el servidor del joc (que no es poden copiar, perquè
són el backend d'un joc en línia).

La còpia de *Smash Karts* la fa `tools/mirror-smash-karts.mjs`, que baixa el
lloc original i hi aplica les adaptacions que la còpia local necessita:

- **L'adreça dels addressables ha de ser absoluta.** Unity rebutja les
  rutes relatives quan carrega el catàleg («Invalid path in
  TextDataProvider») i els *bundles* («Invalid path in AssetBundleProvider»).
  L'índex resol l'adreça contra la pàgina actual (`document.baseURI`), de
  manera que serveix al lloc web, en local i a l'app d'escriptori sense
  saber l'origen de antemunt.
- **Les rutes interiors del catàleg** porten el marcador
  `{UnityEngine.AddressableAssets.Addressables.RuntimePath}`, que el motor
  resol a l'adreça de `StreamingAssets` del mateix origen on s'està servint
  el joc.
- **No hi ha anuncis ni mètriques**: el proveïdor d'anuncis és el de buit i
  les mètriques de Firebase estan apagades.
- **No es registra cap service worker** (dos service workers al mateix
  origen es barallen) ni el detector de devtools (que no és del joc).

### *My Perfect Hotel*: l'únic joc de Poki que es publica

La resta de jocs de Poki tenen el mirror al disc, però el codi no es puja al
repositori (el `.gitignore` exclou les carpetes `poki-`). *My Perfect
Hotel* és l'excepció: el seu mirror
(`assets/games/poki-my-perfect-hotel/`) està complet —136 fitxers: el build
d'Unity, el catàleg d'Addressables i tots els *bundles*— i el joc arrenca i
es juga des del mateix origen.

Al catàleg és el primer joc de Poki que té codi publicat: el mapa
`POKI_REDIRECT` de [`poki-status.js`](../assets/js/poki-status.js) el apunta
a `poki-my-perfect-hotel/index.html`, i la resta resol a `__unavailable__/`,
que és el que fa que sorti l'avís «encara no disponible».

#### La partida no es perd

El joc és un Unity WebGL i desa la partida amb el `PlayerPrefs` d'Unity,
que viatja dins d'un fitxer del sistema de fitxers virtual
(`/idbfs/<hash>/PlayerPrefs`) i que Emscripten desa a l'IndexedDB del
navegador. Hi ha quatre peces, totes al mirror del joc:

| Fitxer | Què fa |
| --- | --- |
| `loaders/ula-save.js` | Recupera el punter de la partida si s'ha perdut (vegeu més avall) |
| `loaders/ula-flush.js` | Còpia de seguretat de la partida i restauració en arrencar |
| `loaders/master-loader.js` | Espera la recuperació abans de carregar Unity i remapa `/idbfs` |
| `index.html` | Activa `autoSyncPersistentDataPath` a la configuració de Unity |

**El desat automàtic.** Sense `autoSyncPersistentDataPath`, Emscripten només
sincronitza la carpeta persistent quan el codi del joc crida
`JS_FileSystem_Sync()` a mà (una API que Emscripten marca com d'obsoleta i
que avisa a la consola). Si el joc es tanca abans, la partida es perd. Amb
l'opció activa, Emscripten marca cada fitxer modificat i desa la carpeta
persistent tot sol. `createUnityInstance` copia les claus de `window.config`
al `Module`, de manera que l'opció només cal posar-la a la configuració.

**Però el desat automàtic no bastava.** Emscripten desa la carpeta amb un
temporitzador:

```
stream_ops.close → IDBFS.queuePersist → setTimeout(syncfs, 0)
```

Quan la pestanya queda en segon pla, el navegador limita els temporitzadors i,
passats uns minuts, congela la pàgina del tot: el `setTimeout` no s'executa i
la partida es queda a la memòria del joc, sense arribar mai a l'IndexedDB. Quan
l'usuari tanca la pestanya, la pàgina mor i la dada es perd. En canvi, quan es
tanca només el modal de joc, el context encara viu uns instants, el temporitzador
s'executa i la partida arriba a l'IndexedDB — per això el problema només
passava en tancar la pestanya.

`loaders/ula-flush.js` hi posa remei, sense tocar ni el joc ni l'Emscripten:

- **Captura el fitxer del joc.** Aquesta build d'Unity no exporta el `FS`
  d'Emscripten (`Module.FS` i `Module.syncfs` són `undefined`), de manera que
  el fitxer es localitza interceptant el `lookup`/`mknod` del muntatge IDBFS
  (`Module.__unityIdbfsMount`), que és l'única via que hi ha. D'aquí es
  llegeix el contingut del `PlayerPrefs` (la memòria del joc, no una còpia).
- **En desa una còpia en dos llocs que no depenen del navegador.** A
  l'IndexedDB, amb una escriptura pròpia (que no passa pel `setTimeout`
  d'Emscripten, que és el que es congela), i al `localStorage`, que és síncron
  i per tant sobreviu al tancament de la pestanya. La còpia del
  `localStorage` es desa en base64 a la clau `ula_playerprefs_respalds`.
- **Ho fa quan toca, no només quan canvia.** Cada 500 ms mira si el fitxer ha
  canviat i, a més, en desa una còpia forçada quan la pestanya s'amaga
  (`visibilitychange`) o es tanca (`pagehide`, `beforeunload`).
- **Restaura en arrencar.** Si el `PlayerPrefs` de l'IndexedDB falta, està
  corrupte o és més vell que la còpia del `localStorage`, hi posa la còpia
  nova. La restauració s'encadena a `window.ulaSaveRecovery`, que el
  carregador de Poki espera abans de carregar Unity: el joc llegeix la
  partida nova a la primera.
- **Valida el que desa i el que restaura.** Per guardar, exigeix la capçalera
  `UnityPrf` dels `PlayerPrefs` d'Unity; per restaurar, a més, que hi hagi
  alguna de les claus que hi desa el joc (`savedGame`, `SaveVersion`,
  `currentHotelId`, `StartedHotels`, `SoftCurrencyFlowData`).

**El punter de la partida.** La carpeta `/idbfs/<hash>` és el MD5 de la URL
del directori del joc, i canvia si el joc es serveix des d'una adreça
diferent. El carregador de Poki ho resol amb un punter: la clau
`savegame_idbfs_hash` del `localStorage` recorda la carpeta on hi ha la
partida real. El `localStorage` i l'IndexedDB no sempre aguanten el mateix:
si el navegador esborra les dades del lloc (o l'usuari obre el joc en una
finestra privada), el punter desapareix però la partida pot continuar intacta
a l'IndexedDB — i el joc sembla que ha perdut el progrés.

`loaders/ula-save.js` hi posa remei: quan la clau no hi és, mira l'IndexedDB,
troba la carpeta de la partida més recent que contingui un `PlayerPrefs` i
torna a escriure el punter. El carregador de Poki espera aquesta promesa
abans de llegir la clau, de manera que el joc troba la partida a la primera.

> L'aplicació d'escriptori usa un port fix (el 3131) i el lloc web un
> altre: són orígens diferents, així que l'`IndexedDB` i el `localStorage`
> són diferents i la partida **no** es comparteix entre l'app i el web.

#### Els anuncis

El mirror fa dos fitxers nous al costat del carregador de Poki
(`loaders/ula-ads.js`) i una bandera a l'índex:

- **Cap anunci automàtic.** `window.__poki_no_ads = true` és l'interruptor
  oficial del SDK de Poki: el SDK no carrega la pila d'anuncis (ni el GPT de
  Google ni l'IMA) i no fa cap petició a fora. A més, `ula-ads.js` connecta
  `commercialBreak` i `displayAd` perquè no facin res mai, encara que el SDK
  canviés de criteri. No cal `window.pokiAdBlock`: amb `__poki_no_ads` el
  `PokiSDK.init()` resol (no falla), de manera que el joc rep «ready» i
  continua amb el seu botó de bonificació en lloc del mode «adblock».
- **L'anunci recompensat és un vídeo curt.** Quan l'usuari prem el botó
  «anunci» del joc, el `rewardedBreak` del SDK mostra el vídeo de
  `media/anunci-vertical.webm` (reserva `.mp4`): cal mirar-lo 13 segons per
  obtenir la bonificació. Si es cancel·la amb la tecla `Esc` abans
  d'hora, no hi ha bonificació.
- **Només si l'usuari ha clicat.** El codi de Unity pot demanar l'anunci
  sense que l'usuari hagi clicat res. `ula-ads.js` vigila els clics (amb un
  marge de 6 segons) i, si no n'hi ha hagut, rebutja la crida: ni vídeo ni
  bonificació. Així la bonificació sempre costa una acció explícita.
- **Cap botó d'ometre.** L'anunci es tanca sol quan s'han mirat els 13
  segons (llavors hi ha bonificació). No hi ha cap botó a la pantalla: el
  jugador és un element de vídeo, una barra de progrés i un text.

**El reproductor.** El vídeo és horitzontal (16:9) i ocupa tota la pantalla
amb `object-fit: cover`: no hi ha bandes negres ni marges buits, i no hi ha
cap còpia duplicada del vídeo al darrere. La barra de progrés està a baix i
avança amb `transform: scaleX()` (la pinta el compositor de la GPU, sense
repintar la pàgina). El rellotge va a 200 ms. Amb una sola còpia i sense
`filter: blur()` a pantalla completa, el navegador només ha de decodificar el
vídeo un cop: abans, en un PC sense acceleració gràfica, l'anunci s'esllavissava
i es tallava.

El vídeo de l'anunci és el definitiu de la casa («Unblocked Games by Ula»),
13,38 s. Viu al directori `media/` del joc, en dos formats:

| Fitxer | Format | Per a què |
| --- | --- | --- |
| `media/anunci-vertical.webm` | VP9, 1280×720 a 30 fps | El que usen pràcticament tots els navegadors |
| `media/anunci-vertical.mp4` | H.264 Main, 1280×720 a 30 fps | La reserva per a navegadors que no tenen VP9 |

Els dos fitxers estan **recomprimits a 720p i 30 fps** perquè l'anunci vagi
bé a qualsevol PC: el 1080p a 50 fps que hi havia abans trigava a
decodificar-se (0,35× el temps real amb VP9, és a dir, que el vídeo anava a
cua i es tallava). Ara el VP9 decodifica a 21× el temps real i l'H.264 a 6,2×.
L'àudio del vídeo original era silenci digital (−91 dB), de manera que s'ha
eliminat i no ocupa espai. El vídeo tampoc no té marc d'aigua.

Per canviar-lo, només cal substituir aquests dos fitxers (el mateix nom i
la mateixa relació 16:9). Si el vídeo principal no hi és o no es pot
decodificar, el reproductor recorre les reserves
(`assets/videos/poki/*-low.webm` al repositori).

## Els jocs de tercers (`tercers: true`)

El motor i les dades els serveix qui els publica. El nostre lloc només hi posa
el requadre (`assets/games/_embed/embed.js`):

```
assets/games/gta3.html
  └── ug-frame  →  https://ported2browser.app/embed/gta-3/
```

Hi ha dos tipus:

- **Encuat normal**: la pàgina del joc va dins d'un requadre d'un altre domini
  (`ported2browser.app`, `ported2browser.pages.dev`).
- **Substitució** (`direct`): el requadre és substituït per la pàgina del joc
  mateixa. És el cas dels jocs que necessiten fils compartits: sense aquest
  nivell extra, el navegador no els deixa executar (`SharedArrayBuffer`
  només funciona en una cadena del tot aïllada).

### Que ningú no s'hagi de perdre una partida

Un joc de tercers ha de poder guardar la partida al navegador. Si el catàleg és
una pàgina aïllada, el navegador carrega el requadre interior **sense galetes**
(`credentialless`) i les partides són efímeres: en recarregar el catàleg, es
perden.

Per això el catàleg **no sempre és aïllat**: és dinàmic. Quan s'obre un joc
que vol conservar les partides, el catàleg es desaïlla amb un recàrreg
invisible; quan s'obre un joc que necessita fils compartits, s'aïlla. Tot això
a [`aillament.md`](aillament.md).

## Els jocs importats

- **El paquet UGS** (`gameList-ugs.js`): 1.240 entrades. Els fitxers del joc
  no són al repositori: es serveixen des del seu propi lloc, i el catàleg en
  mostra la portada i el vídeo.
- **Les còpies `cl*`**: jocs servits des del mateix origen, amb portada i
  vídeo propis.

## Els jocs offline

Set jocs viuen a `assets/offline/` i es poden baixar des del mateix navegador
(*ulaFootball*, *1v1.lol*, *Granny*, *Papa's Cheeseria*, *Escape Road*,
*Rocket Soccer Derby* i *Subway Surfers Havana*). Es tracten especialment:
el service worker els serveix des d'una cache pròpia i no els deixa anar a la
xarxa. Detall a [offline.md](offline.md).

## El patró de les pàgines de joc

Les pàgines d'un joc tenen tres formes:

| Forma | Quan | Com s'obre |
| --- | --- | --- |
| `clalguna-cosa.html` | Joc servit des del mateix origen | `assets/games/clalguna-cosa.html` |
| `direct` | El joc és el document sencer | `location.replace(url)` al requadre |
| `ugsfml/...` | Joc importat, servit per un altre lloc | URL d'origen |

En tots els casos, el joc **substitueix** el contingut del requadre del modal:
no hi ha una pàgina nostra entremig. Això és el que permet que els jocs amb
fils compartits funcionin dins del modal.

## Els errors, quan un joc no carrega

- **El fitxer no hi és** (jocs de Poki encara no publicats): es mostra l'avís
  «encara no disponible» dins del modal, sense tocar el requadre.
- **La xarxa falla**: el service worker respon amb `offline.html`, que diu que
  el joc no funciona. El catàleg no es torna a mostrar.
- **El joc triga molt**: passat un marge (10 s, 40 s per als jocs offline) es
  substitueix el requadre per la pàgina d'error, tret que el joc sigui
  d'un altre origen (aleshores no es pot saber si ha carregat i es deixa
  estar).

## El tancament

Es tanca amb la ✕ del modal, amb `Esc` o amb el botó del navegador. En sortir
es guarda el temps jugat, es compta la partida i el joc deixa de consumeix
memòria (el requadre es buida).
