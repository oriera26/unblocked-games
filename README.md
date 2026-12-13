<div align="center">
  <a href="https://ibb.co/ZpjfKzr0">
    <img src="https://i.ibb.co/9kDp2H07/Gemini-Generated-Image-72qch772qch772qc.jpg" alt="UnblockedGames by Ula" width="760">
  </a>

  <h1>UnblockedGames by Ula</h1>

  <p><strong>4.485 jocs al navegador.</strong> Sense instal·lar res, sense registre i amb suport offline.</p>

  <p>
    <a href="https://oriera26.github.io/unblocked-games/">
      <img src="https://img.shields.io/badge/juga--hi-al%20navegador-007AFF?style=for-the-badge&logo=githubpages&logoColor=white" alt="Juga-hi al navegador">
    </a>
    <a href="https://github.com/oriera26/unblocked-games/releases/latest">
      <img src="https://img.shields.io/badge/descarrega-Windows%20%7C%20Linux-0A84FF?style=for-the-badge&logo=electron&logoColor=white" alt="Descarrega l'app">
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/jocs-4.485-007AFF" alt="4.485 jocs">
    <img src="https://img.shields.io/badge/idiomes-100-007AFF" alt="100 idiomes">
    <img src="https://img.shields.io/badge/PWA-offline-007AFF" alt="PWA offline">
    <img src="https://img.shields.io/badge/Electron-Windows%20%7C%20Linux-007AFF" alt="Windows i Linux">
  </p>
</div>

---

## 🎮 Què és

**UnblockedGames by Ula** és un catàleg de jocs unblocked per jugar directament
al navegador, sense descarregar res ni crear cap compte. Es publica com a web
estàtica a GitHub Pages i, a més, com a aplicació d'escriptori per a **Windows**
i **Linux**.

Tots els jocs viuen dins del mateix modal: es pitja una targeta i el joc s'obre
a pantalla completa, amb la mateixa navegació, el mateix volum i els mateixos
favorits que la resta del catàleg.

## ✨ Funcions

- **4.485 jocs** de tot tipus, organitzats en categories (Acció, Puzle,
  Esports, Retro, GTA, Offline, Ula i Altres).
- **7 jocs offline** que es poden baixar des del propi navegador (*ulaFootball*,
  *1v1.lol*, *Granny*, *Papa's Cheeseria*, *Escape Road*, *Rocket Soccer Derby*
  i *Subway Surfers Havana*): es guarden en una memòria cau dedicada i es poden
  esborrar quan vulguis.
- **Cerca instantània** i filtres de categoria amb una interfície àgil i animada.
- **Interfície mòbil pròpia** (directrius d'Apple, iOS 26 / Liquid Glass): capçal de
  vidre a dalt, barra de pestanyes flotant al peu i filtres en un full lateral
  a la dreta.
- **Volum per joc**: cada joc recorda el seu propi nivell de so.
- **100 idiomes** amb canvi d'idioma en calent.
- **El teu perfil**: ratxa actual, puntuació, nivell, temps jugat i historial
  detallat de partides.
- **Favorits** per tenir a mà els jocs de sempre.
- **Tema clar i fosc** i **mode rendiment** per a equips modestos.
- **PWA instal·lable**: funciona offline i s'obre en la seva pròpia finestra.
- **App d'escriptori** per a Windows i Linux a partir de la mateixa base de codi.

## 🌐 Juga-hi al navegador

Obre-ho directament a **[oriera26.github.io/unblocked-games](https://oriera26.github.io/unblocked-games/)**.

En ser una PWA, la pots instal·lar com una app des del mateix navegador i
continuar jugant sense connexió.

### On viu el contingut

La web és estàtica i GitHub Pages posa un límit d'1 GB al que es publica.
Per això el que no hi cab —els jocs mésgrossos i els vídeos— **no s'ha
perdut**: continua al mateix repositori i se serveix des d'allà. El navegador
ho descarrega igual, i un cop a la memòria cau, es juga sense connexió.
Les portades, en canvi, es publiquen totes: les de 400 px no hi caben, però
al seu lloc hi ha la versió de 150 px i el seu *placeholder*, de manera que el
catàleg es dibuixa sense dependre de cap servei extern.
Ho explica [`docs/desplegament.md`](docs/desplegament.md#els-fitxers-que-no-es-publiquen).

## 💻 App d'escriptori

A cada versió es publiquen dos binaris a **[Releases](https://github.com/oriera26/unblocked-games/releases/latest)**:

| Plataforma | Format |
| --- | --- |
| Windows | Instal·lador `.exe` (NSIS, un sol clic) |
| Linux (Debian/Ubuntu) | Paquet `.deb` |

## 🔬 Voleu saber com funciona per dins?

Aquest repositori no és només una pila de fitxers: cada decisió hi és explicada
en **[`docs/`](docs/)**, que és on viu la documentació del producte.

A la arrel del repositori hi ha, a més, la documentació de disseny:

| Document | Què hi trobaràs |
| --- | --- |
| [`PRODUCT.md`](PRODUCT.md) | La veritat del producte: qui és, què ofereix i què no es pot trencar |
| [`DESIGN.md`](DESIGN.md) | El sistema visual: colors, tipografia, formes, elevació i què fer i què no fer |

I la documentació del projecte, a [`docs/`](docs/):

| Document | Què hi trobaràs |
| --- | --- |
| [`docs/producte.md`](docs/producte.md) | Què és el producte, per a qui és i què ofereix |
| [`docs/arquitectura.md`](docs/arquitectura.md) | Les capes del projecte i els fluxos principals |
| [`docs/cataleg.md`](docs/cataleg.md) | Com es construeix el catàleg i com es filtra |
| [`docs/jocs.md`](docs/jocs.md) | Els tres tipus de joc i com s'encauen dins del modal |
| [`docs/aillament.md`](docs/aillament.md) | L'aïllament entre orígens, el `credentialless` i el recàrreg silenciós |
| [`docs/offline.md`](docs/offline.md) | El service worker, les cau i els jocs offline |
| [`docs/escriptori.md`](docs/escriptori.md) | L'app d'Electron i com es empaqueta |
| [`docs/compte.md`](docs/compte.md) | El compte, Firebase i les dades de l'usuari |
| [`docs/desplegament.md`](docs/desplegament.md) | GitHub Pages, els releases i les regles |
| [`docs/desenvolupament.md`](docs/desenvolupament.md) | Com treballar-hi: servidor local i comprovacions |

## 🛠️ Desenvolupament en quatre línies

Cal tenir **Node.js** instal·lat.

```bash
npm install             # instal·la Electron i les eines de compilació
npm run serve           # servidor local a http://127.0.0.1:3000
npm run check           # les 20 comprovacions automàtiques
npm start               # obre l'app d'escriptori en mode desenvolupament
```

Més detalls a [`docs/desenvolupament.md`](docs/desenvolupament.md).

### Comprovar que el que s'ha publicat funciona

Un push no es considera fet fins que el lloc publicat respon i hi ha
instal·lador nou a la *Release*. Hi ha dues eines per verificar-ho:

```bash
npm run check:live       # obre el lloc publicat amb un navegador i comprova que funciona
npm run check:workflows  # mira a GitHub com han anat els workflows del push
```

## 📁 Estructura

```
.
├── index.html            La interfície del catàleg
├── service-worker.js     PWA: cau i funcionalitat offline
├── manifest.json         Manifest de la PWA
├── version.json          Versió publicada (serveix el botó d'actualització)
├── offline.html          Pàgina sense connexió
├── PRODUCT.md            La veritat del producte (per a les eines i les IA)
├── DESIGN.md             El sistema visual (tokens, formes, regles)
├── assets/               El lloc: estils, mòduls, jocs, imatges, vídeos, idiomes
├── docs/                 La documentació del producte
├── tools/                Servidor local, comprovacions i eines
├── config/               Configuració de Firebase (Firestore)
├── electron/             Codi de l'app d'escriptori
├── .impeccable/          Els briefs de superfície i el sidecar del sistema visual
└── .github/workflows/    Publicació a Pages i construcció dels releases
```

## 📜 Crèdits

Fet amb 💖 per **Ula** · © 2026 Ula. Tots els drets reservats.

Els jocs inclosos són propietat dels seus autors i es distribueixen als seus
repositoris o plataformes originals.
