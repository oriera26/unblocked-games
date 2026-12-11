# L'app d'escriptori

El mateix catàleg, empaquetat com a aplicació per a Windows i Linux. La
diferència amb la web és mínima, i és intencionat: el que funciona al
navegador funciona aquí.

## Com funciona

`electron/main.js` fa dues coses i prou:

1. **Engega el servidor local** (`tools/server.js`), que serveix el lloc a
   `http://127.0.0.1:3131`.
2. **Obre una finestra** que apunta a aquella adreça.

No hi ha cap còpi del catàleg dins l'app en temps de desenvolupament: es
serveix el mateix repositori que hi ha al directori de treball. En un build
empaquetat, el lloc viatja com a `resources/site` (via `extraResources`).

## El port fix

El port (`3131`) és fixe a propòsit: l'origen (esquema + host + port) és la
clau del `localStorage` i de la cache del `service worker`. Amb un port a
l'atzar, cada engegada començaria sense favorits, sense tema i amb les cau
buides. Si el 3131 està ocupat (una altra còpia de l'app o un `npm start`),
es deixa que el sistema trii un de lliure.

## Diferències amb la web

| | Web | App d'escriptori |
| --- | --- | --- |
| Capçaleres | Les posa el `service worker` | Les posa el servidor local, sempre |
| Aïllament | Dinàmic, segons el joc | El servidor pot posar-les en qualsevol moment |
| Comptes | Popup de Google al navegador | Popup dins de l'app, amb llista blanca de dominis (`electron/main.js`) |
| Avís de mòbil | Sí, en telèfons i tauletes | **No**: l'app té finestra i teclat |
| Service worker | Sí | No cal (el servidor ja ho fa) |

La diferència que més es nota és la tercera: `signInWithPopup` obre una
finestra filla i, al navegador del sistema, la resposta no tornaria mai.
Dins de l'app, el popup és de debò i es tanca amb `postMessage`. Per això
hi ha una llista blanca de dominis autoritzats (el projecte de Firebase,
`accounts.google.com`, `apis.google.com` i `gstatic.com`); la resta
d'enllaços segueixen obrint-se fora.

## El menú

No hi ha barra de menú. Tot l'operativa va amb dreceres:

| Dreça | Què fa |
| --- | --- |
| `F11` | Pantalla completa |
| `F5` / `Ctrl+R` | Recarregar |
| `Ctrl` `+` / `-` | Zoom |

El joc es queda amb tota l'alçada de la finestra, sense interfície al voltant.

## Empaquetar

```bash
npm run dist         # instal·lador de Windows (.exe, NSIS)
npm run dist:linux   # paquet de Debian/Ubuntu (.deb)
```

`electron-builder` s'encarrega de tot. La configuració és al `package.json`
(`build`):

- `files`: només el codi de l'app (`electron/main.js` i `electron/preload.cjs`).
- `extraResources`: el lloc sencer (`index.html`, `offline.html`,
  `manifest.json`, `service-worker.js`, `version.json`, `tools/server.js`,
  `.nojekyll`, el fitxer de verificació de Google i `assets/**`) a
  `resources/site`. Sónen *recursos*, no dins de l'asar, perquè s'han de
  llegir com a fitxers normals.

Les icones són les de `assets/icons/`.

## El workflow

`.github/workflows/release.yml` construeix els dos instal·ladors i els puja
a les *Releases* de GitHub. Cada versió publica:

- `UnblockedGames-by-Ula-<versió>-win-x64.exe`
- `UnblockedGames-by-Ula-<versió>-linux-x64.deb`

## Els avisos de l'app

A l'ordinador no es mostra l'avís «el catàleg no està optimitzat per a
mòbils»: l'app té finestra, teclat i ratí. El criteri viu a
[`device.js`](../assets/js/device.js) i és el mateix que fa servir la web.

A més, l'app deixa `window.ulaDesktop` a `true` (ho fa el *preload*,
[`electron/preload.cjs`](../electron/preload.cjs)). Sense això, la pàgina no
sabia que era l'app i oferia d'instal·lar-la com si fos una web.
