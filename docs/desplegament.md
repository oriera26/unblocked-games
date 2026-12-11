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
   sencer `assets/`.
3. Puja `_site/` com a artefacte i el desplega.

La llista és explícita a propòsit: és una comprovació de què es publica. Si
algún dia s'afegeix un fitxer nou a l'arrel, cal afegir-lo a la llista del
workflow i a la del filtre d'`electron-builder` (`package.json`), perquè el
lloc i l'app han de servir exactament el mateix.

### Els domnis

| On | Adreça |
| --- | --- |
| Pàgina pública | `https://oriera26.github.io/unblocked-games/` |
| Verificació de Google | `https://oriera26.github.io/unblocked-games/googlea299b6218e33ce08.html` |

### La versió

`version.json` és el mecanisme d'actualització del client:

```json
{ "version": "ula-v1.27.0" }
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

### 1. `versio` — calcula i crea la tag

- Si el push ja té una tag `vX.Y.Z`, la reutilitza (no es gasten números).
- Si no, calcula la següent amb **cascada base 10** (`v1.0.9` → `v1.1.0`,
  `v1.9.9` → `v2.0.0`) i crea la tag `vX.Y.Z`.

Tot viu al mateix fitxer per un motiu concret: la tag la crea el token del
mateix workflow, i GitHub no llença cap altre workflow a partir d'un esdeveniment
provocat per un token del repositori. Amb un `auto-tag.yml` separat, la
compilació no s'activaria mai sense un PAT.

### 2. `build` — compila

| Runner | Ordre | Sortida |
| --- | --- | --- |
| `windows-latest` | `npm run dist` | `UnblockedGames-by-Ula-<versió>-win-x64.exe` (NSIS) |
| `ubuntu-latest` | `npm run dist:linux` | `UnblockedGames-by-Ula-<versió>-linux-x64.deb` |

Abans de compilar, la versió de la tag s'escriu al `package.json` del
checkout efímer (sense cap commit de tornada), perquè els noms dels binaris
i la versió que veu l'usuari dins de l'app coincideixin amb la tag.

### 3. `release` — publica

Puja **exactament dos fitxers** a la *Release* de la tag, i compon la secció
de canvis amb els missatges dels commits del push (el primer línia és el
títol, la resta la descripció). GitHub afegeix pel seu compte el
*Source code* en ZIP i tar.gz.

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
justificats a [compte.md](compte.md).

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

1. `npm run check` → les 11 comprovacions en verd.
2. Provar a mà el que ha canviat (al navegador i, si toca, a l'app).
3. Pujar `version.json` amb la versió nova (`ula-vX.Y.Z`).
4. Commit i push a `main`.
5. Pages publica; Release calcula la tag, compila i publica els dos
   instal·ladors.
6. Comprovar la web publicada i descarregar l'instal·lador de Windows i el
   paquet de Linux per verificar-los.
