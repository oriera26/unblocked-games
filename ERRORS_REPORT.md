# Llista d'errors i problemes trobats a l'aplicació unblocked-games

## 🔴 Errors Crítics (Blocants)

### 1. **CORS a les Cloud Functions de Firebase** (Blocant les dades d'usuari)
- **Fitxers afectats**: `cloud.js`, `startup-data.js` (Smash Karts)
- **Problema**: Les crides a `getStartupDataMulti`, `getUserDataMulti`, `checkAndRestoreArchiveMulti` a `us-central1-unblocked-games-by-ula.cloudfunctions.net` (i altres regions) fallen per CORS: `No 'Access-Control-Allow-Origin' header is present`
- **Impacte**: El login funciona, però no es poden carregar/guardar dades d'usuari (partides, progrés, temporades)
- **Estat**: **No es pot solucionar des del client** - cal configurar CORS a les Cloud Functions de Firebase

### 2. **Firebase Realtime Database URL** (Advertència)
- **Fitxer**: `assets/js/firebase-config.js` 
- **Problema**: Falta `databaseURL` a la configuració
- **Impacte**: Advertència a consola: `Please ensure that you have the URL of your Firebase Realtime Database instance configured correctly`
- **Estat**: ✅ **SOLUCIONAT** - Afegit `databaseURL: "https://unblocked-games-by-ula-default-rtdb.firebaseio.com"` al `firebase-config.js`

---

## 🟠 Errors Importants (Funcionals)

### 3. **Smash Karts - Login i Photon falla** (Parcialment resolt)
- **Fitxers**: `assets/games/smash-karts/index.html`, `assets/games/smash-karts/scripts/auth.js`
- **Problema**: 
  - L'error `auth/argument-error` a Photon (`ReturnCode: 32755`) indica un problema amb l'autenticació personalitzada
  - El login amb email funciona, però la connexió a Photon falla
- **Problema CORS a Cloud Functions**: `getUserDataMulti`, `getStartupDataMulti` bloquejats
- **Estat**: Parcialment resolt (configurat projecte Firebase `unblocked-games-by-ula`), pendent CORS

### 4. **BuildNow.GG - CORS i iframes** (Parcialment resolt)
- **Fitxer**: `assets/games/buildnow-gg/index.html`
- **Problema**: L'iframe carrega des de `soulpeacemind.com` - pot tenir problemes de CORS o cookies
- **Estat**: Parcialment resolt (substituït per versió iframe), pendent proves

### 5. **Service Worker - version.json** (Resolt)
- **Problema**: `version.json` no existia, causava error `ENOENT` al service worker
- **Estat**: ✅ **SOLUCIONAT** - Creat `version.json`

---

## 🟡 Errors Menors / Advertències

### 6. **Firebase Database URL** (Resolt)
- **Fitxer**: `assets/js/firebase-config.js`
- **Problema**: Falta `databaseURL` - causava advertència a consola
- **Estat**: ✅ **SOLUCIONAT** - Afegit `databaseURL: "https://unblocked-games-by-ula-default-rtdb.firebaseio.com"`

### 6. **Bid Boss - Iframe CORS/Cloudflare** (Parcialment resolt)
- **Fitxer**: `assets/games/crazygames-bid-boss/index.html`
- **Problema**: L'iframe a `games.crazygames.com` pot tenir problemes de cookies/Cloudflare
- **Estat**: Parcialment resolt - Substituït redirect per iframe amb CSP permesiva

### 7. **Imatges buides a la cache del Service Worker** (Gestionat)
- **Fitxer**: `service-worker.js` línia 678-683
- **Problema**: GitHub Pages serveix entrades buides (0 bytes) just després del desplegament
- **Estat**: Gestionat - El SW detecta i elimina entrades buides (`respostaBuida`)

### 7. **CSP massa permisiva a Smash Karts** (Potencial)
- **Fitxer**: `assets/games/smash-karts/index.html`
- **Problema**: CSP molt permissiva per permetre Firebase, Google Ads, etc.
- **Risc**: XSS potencial si algun domini extern es veu compromès

---

## 🟢 Cosmetics / Millores (No errors)

### 8. **Manifest.json** - `short_name` massa llarg
- **Fitxer**: `manifest.json`
- **Problema**: `short_name` supera els 12 caràcters recomanats per Chrome

### 9. **Version.json duplicat** (Resolt)
- S'havia eliminat per error, tornat a crear

### 8. **gameList.js** - Mida gran (1.867 jocs)
- El fitxer `gameList.js` té 500KB+ - carregar-lo tot bloqueja la primera pintura
- **Suggerència**: Separar en chunks o carregar lazy

### 9. **Service Worker - Offline Sources Duplicats**
- **Fitxers**: `service-worker.js` (línia 66-79) i `assets/js/offline-sources.js`
- **Problema**: El mapa `OFFLINE_SOURCES` és duplicat en dos llocs
- **Risc**: Inconsistència si s'actualitza un i no l'altre

### 10. **Smash Karts - Firebase Config duplicada**
- **Fitxers**: `assets/games/smash-karts/index.html` i `assets/js/firebase-config.js`
- **Problema**: La configuració de Firebase és duplicada (una a `index.html` i l'altra al mòdul compartit)

---

## ✅ Errors Ja Solucionats

| # | Error | Estat | Commit |
|---|-------|-------|--------|
| 1 | `version.json` missing (service worker error) | ✅ Solucionat | `d52bceb3` |
| 2 | Firebase config - missing `databaseURL` | ✅ Solucionat | `d52bceb3` |
| 3 | Smash Karts - Firebase projecte incorrecte | ✅ Solucionat | `271fa203` |
| 4 | Smash Karts - Firebase errors no triggern joc | ✅ Solucionat | `143f86bf` |
| 5 | Bid Boss - Redirect en lloc d'iframe | ✅ Solucionat | `dcb952be` |
| 6 | BuildNow.GG - Versió local pesada | ✅ Solucionat | `6951562c` |
| 7 | `version.json` eliminat per error | ✅ Restaurat | `a6d65320` |

---

## 📋 Plana d'Acció Pendents (Ordre de Prioritat)

### Prioritat ALTA (Cal fer manualment a Firebase Console)
1. **Afegir `oriera26.github.io` a Firebase Auth → Authorized domains**
2. **Configurar CORS a Cloud Functions** (`getStartupDataMulti`, `getUserDataMulti`, `checkAndRestoreArchiveMulti`):
   ```javascript
   // A cada funció cloud:
   res.set('Access-Control-Allow-Origin', 'https://oriera26.github.io');
   res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
   res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
   if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
   ```
3. **Deploy funcions**: `firebase deploy --only functions`

### Prioritat MITJA (Codi)
1. **Netejar duplicació `OFFLINE_SOURCES`** (service-worker.js + offline-sources.js)
2. **Unificar Firebase config de Smash Karts** (usar `firebase-config.js` compartit)
2. **Reduir CSP de Smash Karts** (només dominis necessaris)
3. **Fix `manifest.json` short_name**

### Prioritat BAIXA
1. **Lazy-load `gameList.js`** (code-splitting)
2. **Optimitzar `optimitzaOrba()`** - fa 7s timeout abans de mesurar FPS
3. **Netejar `console.warn` / `console.log` excessius en producció**

---

## Resum Executiu

| Categoria | Total | Solucionats | Pendents (Requereixen accion manual) | Pendents (Codi) |
|-----------|-------|-------------|-------------------------------------|-----------------|
| Crítics   | 2     | 1           | 1 (CORS Cloud Functions)           | 0               |
| Importants| 3     | 2           | 1 (Photon auth Smash Karts)        | 1               |
| Menors    | 6     | 4           | 0                                   | 2               |
| **Total** | **11**| **7**       | **1**                              | **3**           |

**Acció immediata requerida**: Configurar CORS a Firebase Cloud Functions i afegir domini a Firebase Auth.