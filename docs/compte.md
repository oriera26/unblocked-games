# El compte

El compte és **opcional**: el catàleg es pot fer servir sencer sense entrar ni
crear res. El que aporta és sincronitzar el progrés entre dispositius i poder
parlar amb altres jugadors.

## El projecte

| Camp | Valor |
| --- | --- |
| Projecte | `unblocked-games-by-ula` |
| Consola | [console.firebase.google.com/project/unblocked-games-by-ula](https://console.firebase.google.com/project/unblocked-games-by-ula) |
| App web | *Unblocked Games Web* |

## On viu la configuració

| Fitxer | Què hi fa |
| --- | --- |
| `assets/js/firebase-config.js` | La configuració pública que el navegador necessita per parlar amb Firebase. Exporta `FIREBASE_CONFIG`, `IS_CONFIGURED` i `SESSION_MODE`. |
| `.firebaserc` | El projecte per defecte de la línia d'ordres |
| `config/firebase.json` | Apunta a les regles i als índexs de Firestore |
| `config/firestore.rules` | Qui pot llegir i escriure. **L'única font de seguretat de debò.** |
| `config/firestore.indexes.json` | Índexs compostos |
| `assets/vendor/firebase-*.js` | El SDK de Firebase, baixat del CDN amb els imports reescrits perquè es carregui del **propi origen**. |

> **La clau d'API de `firebase-config.js` és pública per disseny.** És el que el
> navegador ha de rebre per parlar amb Firebase, i com que no hi ha cap pas de
> compilació (GitHub Pages serveix els fitxers tal com estan), viu al
> repositori. El que protegeix les dades és `firestore.rules`, no amagar
> aquesta clau.

## Com funciona

Tot viu a `assets/js/auth.js` i no toca res més: la resta de mòduls s'hi
enganxen amb `onAuthChange` i esperen `whenAuthReady()` abans de decidir què
fan amb les dades del disc. Fins que Firebase no diu qui hi ha, no es pot
saber si el que hi ha al `localStorage` és d'un convidat o d'un compte.

| Peça | Què fa |
| --- | --- |
| El botó del nav | Sense sessió hi surt la icona de sempre; amb sessió, s'omple amb l'accent i hi surt **la inicial del correu** (no la foto de Google: no cal afegir `googleusercontent` a la CSP per una imatge de 32 px). |
| El modal | Un sol modal amb dos panells (`#authGuest` i `#authAccount`) que es mostren segons si hi ha sessió. |
| El SDK | **Es carrega mandrós.** Només es baixa (uns 300 kB) si hi ha el rastre d'una sessió anterior o quan algú prem un botó d'entrar. |
| La sessió | Ho diu `SESSION_MODE` a `firebase-config.js`: `local` (per defecte), `session` (es tanca en tancar la pestanya) o `none` (només memòria). |
| Els errors | Es tradueixen, no s'ensenyen en cru: `auth.*` → `auth.err.*` segons el codi de Firebase. |

Si `firebase-config.js` digués `IS_CONFIGURED: false`, `initAuth()` esborra el
botó i el modal, i la pàgina funciona igual que sempre.

## Les quatre escletxes de la CSP

- `script-src` deixa passar **`apis.google.com`**: abans d'obrir el popup, el
  SDK baixa d'aquí el carregador de Google (`gapi`) *dins de la nostra pàgina*
  i en fa servir el `gapi.iframes` per parlar amb l'iframe del projecte.
  Sense això el popup ni s'arriba a obrir.
- `frame-src` i `connect-src` incorporen el domini del projecte
  (`<projectId>.firebaseapp.com`), que és on viu l'iframe del popup.
- `connect-src` també deixa passar `identitytoolkit.googleapis.com` (entrar i
  crear compte), `securetoken.googleapis.com` (renovar el token) i
  `firestore.googleapis.com` (la sincronització).
- `Cross-Origin-Opener-Policy` és **`same-origin-allow-popups`**, no
  `same-origin`: amb `same-origin`, el popup de Google arriba sense accés a
  `window.opener` i la resposta no torna mai.

A l'app d'escriptori, `electron/main.js` té a més una llista blanca per al
popup d'entrada.

## Com es guarden les dades

Tot és per sota de l'usuari, i la regla és que cadascú només toca lo seu:

```
users/{uid}                 Metadades del compte
users/{uid}/state/{clau}    Progrés de l'aplicació: una entrada per clau `ula*` de localStorage
users/{uid}/saves/{joc}     Els saves d'un joc concret, un document per joc
```

Límits del pla gratuït que cal tenir presents: **1 MiB per document** i
**20.000 escriptures al dia**. D'aquí ve que els saves es parteixin per joc i
que les escriptures es retardin i s'agrupin en lloc d'escriure a cada canvi.

## Què cal fer a la consola

Aquests passos **no es poden fer des de la línia d'ordres** i s'han de fer un
cop a la consola de Firebase:

1. **Authentication → Sign-in method** → activar **Email/Password** i **Google**.
2. **Build → Firestore Database → Create database** → mode de producció. El
   projecte nou surt amb l'API de Cloud Firestore desactivada, així que cal
   prémer el botó que ofereix la pròpia consola per activar-la.
3. **Authentication → Settings → Authorized domains** → afegir
   `oriera26.github.io` i `127.0.0.1` (el domini de l'app d'escriptori).

Fins que els proveïdors no estiguin activats, els intents d'entrar donaran
error i la resta de l'aplicació continuarà funcionant exactament com ara.

## Desplegar les regles

Les regles viuen a `config/`, així que cal indicar la configuració:

```bash
firebase deploy --only firestore:rules --config config/firebase.json --project unblocked-games-by-ula
```

## Mai no s'han de pujar aquestes coses

Les credencials de compte de servei (`.json` de *service account*), els secrets
del client OAuth i qualsevol token d'accés. El repositori és públic: hi ha
comprovacions automàtiques que ho revisen a cada passada.
