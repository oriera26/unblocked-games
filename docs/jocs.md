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
