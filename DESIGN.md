---
name: UnblockedGames by Ula
description: Catàleg de jocs unblocked al navegador, amb capçal i barra de pestanyes de vidre liquid a mòbil i barra clàssica a l'escriptori.
colors:
  accent: "#007AFF"
  accent-dark: "#0A84FF"
  bg-light: "#eef1f6"
  bg-dark: "#05060a"
  text-light: "#1d1d1f"
  text-dark: "#f5f5f7"
  glass-light: "rgba(255, 255, 255, 0.62)"
  glass-dark: "rgba(48, 51, 62, 0.74)"
typography:
  display:
    fontFamily: "SF Pro Display, sans-serif"
    fontSize: "26px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "SF Pro Display, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "SF Pro Display, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "SF Pro Display, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "SF Pro Display, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "1px"
rounded:
  card: "14px"
  control: "12px"
  sheet: "20px"
  pill: "28px"
  liquid: "24px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "14px"
  lg: "20px"
  xl: "32px"
components:
  nav-pill:
    backgroundColor: "{colors.glass-light}"
    textColor: "{colors.text-light}"
    rounded: "{rounded.pill}"
    height: "56px"
  nav-pill-dark:
    backgroundColor: "{colors.glass-dark}"
    textColor: "{colors.text-dark}"
    rounded: "{rounded.pill}"
    height: "56px"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
  button-primary-dark:
    backgroundColor: "{colors.accent-dark}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
  menu-sheet:
    backgroundColor: "{colors.glass-light}"
    textColor: "{colors.text-light}"
    rounded: "{rounded.liquid}"
    width: "340px"
  menu-sheet-dark:
    backgroundColor: "{colors.glass-dark}"
    textColor: "{colors.text-dark}"
    rounded: "{rounded.liquid}"
    width: "340px"
  tab-bar:
    backgroundColor: "{colors.glass-light}"
    textColor: "{colors.text-light}"
    rounded: "26px"
    height: "62px"
  game-card:
    backgroundColor: "{colors.glass-light}"
    textColor: "{colors.text-light}"
    rounded: "{rounded.card}"
    padding: "0px"
---

# Design System: UnblockedGames by Ula

## Overview

**Creative North Star: "La finestra on juga la finestra"**

El producte és un catàleg enorme de jocs que es jugen dins d'un requadre. La
metàfora és la **finestra**: el joc hi viu a dins, i tot el que hi ha al voltant
—la barra, les categories, el menú— és **l'ampit i el vidre de la finestra**,
no l'habitació. Això fixa una regla que governa tot el sistema: **el
contingut és sòlid i el vidre és dels controls**. Les targetes, els títols i el
text es pinten sobre el fons; el vidre només el duen les superfícies que
floten per damunt (el capçal, la píl·la de pestanyes, la tira de categories i
el full lateral), i per
això el vidre a iOS 26 no és un efecte decoratiu estèstic: és el material de
la *capa de navegació*.

Hi ha dos llocs, i el sistema els tracta com a llocs diferents, no com un
d adapts l'altre:

- **L'escriptori** és una finestra gran i immobil: la barra és una píl·la
  translúcida penjada a dalt, centrada, amb el logotip, les pestanyes i els
  botons en fila. El vidre és fi i net (7 px de desfoque, 115 % de
  saturació), perquè al darrere hi ha una sola capa de contingut.
- **El mòbil** és una finestra que es porta a la mà: el **capçal** és una
  barra de vidre liquid **a dalt** (logotip a l'esquerra, botó de menú a la
  dreta), la **navegació principal** és una píl·la flotant **a la part de
  baix** (Jocs, Estadístiques, Social i Perfil), i els **filtres** viuen en
  un **full lateral de la dreta** de 340 px, a una capa molt alta. Aquí el
  vidre és fort (24 px, 180 %), perquè hi ha contingut passant per sota i el
  control ha de continuar llegible.

**Key Characteristics:**

- **El vidre és dels controls, mai del contingut.** Les targetes dels jocs no
  tenen `backdrop-filter`: el fons translúcid les fa flotar, el gruix de vidre
  el tenen només les superfícies de control.
- **La geometria és la de la plataforma.** 44 px de toc al mòbil, píldora i
  segment de pestanyes a l'escriptori, i el mateix llenguatge de vora
  arrodonida a les dues.
- **Cap element tapa el contingut sense raó.** Quan el contingut passa per
  sota d'un control, es difumina; quan una llista es talla, la vora es
  difumina. El jugador sempre sap què hi ha sota.
- **Cap doble feina.** Un sol model mental per a l'ús diari: prémer, jugar,
  tancar.

## Colors

Una paleta **restringida**: un fons fred, un text fred i **un sol accent**,
el blau d'Apple, que és el que diu què és actiu i què es pot prémer. La resta
són transparències de blanc (a la llum) o de gris fred (a la fosc).

### Primary

- **Blau d'acció** (`#007AFF` a la llum, `#0A84FF` a la fosc): la pestanya
  activa, el botó «Juga», l'indicador de favorit, el focus. És l'únic color
  saturat de la interfície, i per això no cal llegir res per saber què és
  interactiu.

### Neutral

- **Celi** (`#eef1f6`): el fons a la llum. Fred i clar, perquè les targetes
  (que són imatges saturades) han de saltar.
- **Nit** (`#05060a`): el fons a la fosc. No és un gris, és un blau-neó
  gairebé negre: el blau i el groc de l'activitat hi tenen lloc.
- **Grafit** (`#1d1d1f`) i **Blanc** (`#f5f5f7`): els textos, invertits amb
  el tema.
- **Vidre** (blanc al 16–22 % a la llum, gris fred al 22–40 % a la fosc): el
  cos de les superfícies translúcides, sempre per sobre d'un fons propi
  `--glass-bg-soft` que és una mica més opac.

### Named Rules

**The One Blue Rule.** Un sol color saturat a tota la interfície. Si un
element és blau, és actiu o és una acció; si no, és estructura.

**The Glass Is Not Content Rule.** El contingut (targetes, títols, text del
joc) no porta `backdrop-filter`. El vidre el porten les superfícies de
control, i el seu cos ha de ser prou opac perquè el text es llegeixi sobre
qualsevol fons.

## Typography

**Display / Body / Label Fonts:** SF Pro Display (WOFF2 local, 9 pesos),
amb `sans-serif` com a reserva. Caràcter: neutral, geomètric, llegible a
mida petita; és la tipografia del sistema de referència d'Apple i fa que el
producte sembli natiu al telèfon i net a l'escriptori.

### Hierarchy

- **Display** (800, 26 px, −0,02 em): el títol de les estadístiques.
- **Headline** (700, 18 px): el títol de la fitxa del joc dins del modal.
- **Title** (700, 15 px): el nom del joc a la targeta i el títol d'una
  secció.
- **Body** (400, 14 px): les descripcions.
- **Label** (700, 11 px, +1 px, majúscules): les capçaleres de secció
  («CONFIGURACIÓ») i les etiquetes petites.
- **Línia de llista** (600, 16 px, al mòbil): el text de les files del menú.
  A mòbil el text puja a 16 px perquè és el mínim de llegibilitat d'Apple, i
  a 44 px d'alçada de fila.
- **Distintiu** (700, 11 px): la versió, a la fila de sincronització.

## Layout

- **Escriptori (≥641 px):** barra fixa a dalt (`top: 15px`), centrada,
  `max-width: 900px`, alçada 56 px. El logotip a l'esquerra, el segment de
  pestanyes centrat en absolut, els botons a la dreta. La tira de categories
  és una píl·la flotant al centre inferior.
- **Mòbil (≤640 px):** capçal fixe a **dalt** (16 px laterals, 56 px
  d'alçada, `env(safe-area-inset-top)` respectada) amb el logotip i el botó
  de menú de 44 px; **píl·la de pestanyes flotant al fons** (62 px, 12 px de
  marge inferior, àrea segura respectada) amb les quatre pestanyes; i **cap
  tira de categories flotant**: els filtres són la llista del full lateral.
  El contingut té `padding-top` per sota el capçal i `padding-bottom` per
  sobre la píl·la, de manera que cap targeta queda sota cap control.
- **Densitat:** el catàleg és una graella de quadrats d'aspecte 1:1. Al
  mòbil, les targetes ocupen tota l'amplada útil amb 14 px de marge lateral.
- **Ritme d'espai:** 6 / 10 / 14 / 20 / 32 px. Entre el contingut i la
  vora hi ha sempre més aire que entre el contingut i el títol.

## Elevation & Depth

L'elevació es fa amb **vidre i ombra difusa**, mai amb vores dures ni
ombres curtes. Hi ha tres materials, cadascun amb la seva ombra:

### Shadow Vocabulary

- **Vitrí** (`--glass-shadow`): `0 8px 22px rgba(15,20,40,0.10)` +
  `0 2px 6px rgba(15,20,40,0.06)` — ombra de superfície, la que fa flotar el
  nav i les píndoles de l'escriptori.
- **Vitrí liquid** (`--liquid-shadow`): `0 18px 40px rgba(15,20,40,0.18)` +
  `0 4px 12px rgba(15,20,40,0.10)` — l'ombra de la capa de navegació a
  mòbil: més llarga, perquè la peça flota per damunt del contingut.
- **Menú** (`--glass-menu-bg` al 92 %): fons propi i opac. Un menú que es
  transparenci sobre una portada no es llegeix; per això el desplegable de
  configuració té fons propi i la resta de vidre, no.

**The Layering Rule.** El contingut és pla (la targeta té ombra només en
passar el ratí, `0 16px 32px rgba(15,20,40,0.18)`, en un pseudo-element per
no pintar-la dues vegades). Els controls són els únics que tenen ombra
permanent.

**The Edge Fade Rule.** Quan un element surt per sota d'un control, el
contingent es difumina amb un degradat (`body::before`). A dalt i a sota el
fading **no és igual, i no ha de ser-ho**: sota el capçal (112 px, 55 %) el
contingut es dissol a poc a poc i el vidre deixa veure què hi ha al
darrere —és el que fa que el capçal sigui vidre i no una caixa—; sota la
píl·la del peu (170 px, 92 %) el contingut s'esvaeix del tot, perquè allà el
control ha de llegir-se per damunt de qualsevol cosa. Quan una llista es
talla pel costat (les categories), la vora es difumina. La vora mai talla en
sec.

La vora que amaga contingut **només hi és quan hi ha contingut per
amagar**: a la dreta de la tira de categories, només si encara queda
per desplaçar; a l'esquerra, només si ja se n'ha desplaçat. Una vora
que no amaga res no es dibuixa (si es dibuixés, la última categoria
semblaria truncada sense motiu).

I es difumina amb una **màscara**, no amb un color opac per damunt: el
text desapareix a poc a poc i, sobretot, la vora arrodonit de la càpsula
de vidre queda **sencera**. Amb pintura a sobre, el contorn s'esborrava i
la càpsula semblava trencada.

**The Opaque Fallback Rule.** Quan no hi ha desfoque (mode rendiment, o
navegador que no el suporta), el material no pot quedar translúcid: un cos
semi-transparent sense desfoque deixa veure el contingut de fons a través del
text. Per això `--liquid-*` (i `--glass-*`) tenen una variant **opaca** que
conserva el color, la vora i la forma, i només deixa de ser transparent.

## Shapes

- **Píldora** (28 px): la barra de navegació i el segment de pestanyes. És
  la forma de les superfícies que abraonen el contingut.
- **Full de vidre** (24 px en mòbil, 20 px a l'escriptori): el menú. Un
  sheet és arrodonit, mai quadrat: ha de llegir-se com un objecte, no com
  un bloque de la pàgina.
- **Targeta** (14 px): el quadrat de la portada. Un quadrat, no un squircle:
  l'angle havia de ser un racó normal.
- **Control** (12 px): files de menú, següents, interruptors.
- **Vores blaves:** l'element actiu (pestanya, botó de menú obert) porta
  `border: 1px solid rgba(255,255,255,0.25)` sobre el blau, la vora
  especular del material.

## Components

**Barra de navegació.** Una píl·la de 56 px. A l'escriptori, translúcida i
centrada a dalt; a mòbil, de vidre liquid i **fixa a dalt**, amb el logotip
a l'esquerra i el botó de menú a la dreta. En tocat, l'alçada no canvia
mai: el que apareix i desapareix és el full lateral, no el capçal.

**Barra de pestanyes (mòbil).** Una píl·la de vidre liquid de 62 px,
flotant a la part de baix (16 px laterals, 12 px de marge inferior, àrea
segura respectada), amb les quatre pestanyes principals: Jocs, Estadístiques,
Social i Perfil. Cada pestanya és un botó de 44 px amb icona de 20 px i
etiqueta de 10 px; l'activa es marca en blau, amb un fons blau al 12 % i la
vora especular. La pestanya del perfil mostra l'avatar (la foto, la inicial
o la icona de persona). És la navegació principal del mòbil: el segment blau
de la barra d'escriptori no hi és.

**Segment de pestanyes.** Una píl·la de vidre fi (4 px de farciment,
radis 40 px) amb un fons blau que llisca cap a la pestanya triada amb
`cubic-bezier(0.34, 1.56, 0.64, 1)` (una mica de sobrepassament, com a iOS).

**Botó de menú (mòbil).** Cercle de 44 px, vora de vidre, tres línies de
16×2 px. Obert, es posa blau i les línies es recullen en creu (`X`).

**Full lateral (mòbil).** Full de vidre liquid de 340 px com a molt
(88 vw), **ancorat a la vora dreta** de la pantalla, que neix sota el capçal
i baixa fins al peu, amb `z-index: 1250` (a una capa molt alta, per damunt
del contingut i de la píl·la de pestanyes). Un vel ennoga el contingut i
tanca el full. Les files fan 44 px, amb icona de 20 px a l'esquerra, text de
16 px i l'accessori a la dreta (la versió, la fletxa de la configuració).
El tancar és **el botó de menú del capçal**, que es converteix en creu: un
sol control per tancar, mai dos (dues creus alhora confonen).

**Fila de filtre.** 44 px, com les files d'iOS: icona en un requadre arrodonit
de 28 px a l'esquerra, el nom al costat i la fletxa a la dreta. La fila
activa es veu **en blau i en negreta**, i la seva icona es posa en blau
semblant. Triar un filtre filtra el catàleg i tanca el full.

**Fila de configuració.** 44 px, icona de 18 px, etiqueta de 13 px i
descripció de 11 px al 62 % d'opacitat. Les files que són **accions** (restablir
el progrés, netejar la memòria cau) porten una fletxa a la dreta: sense ella
la fila sembla un avís i no un botó. Al mòbil, la configuració substitueix
les files del menú dins del mateix full, amb un botó de retorn (`<`) a la
capçalera.

**Targeta de joc.** Quadrat d'aspecte 1:1, portada WebP de 150×150 amb
`object-fit: cover`, LQIP de 16×16 com a fons fins que la imatge carrega, i
vídeo en bucle només en passar el ratí (i mai abans que el ratí hi arribi).

**Categories.** Píl·la de vidre fi, desplaçable horitzontalment, amb pastilles
de 11 px en versaleta-capçalera i el fons de la categoria activa desplaçat
amb la mateixa corba que el segment de pestanyes. El fons actiu cobreix
**tota l'alçada** de la pastilla: si el text hi arriba a dalt o a sota del
blau, es veu que el remarcat és més curt que la lletra. A l'**escriptori**;
al mòbil els filtres són les files `[Icona] Nom >` del full lateral.

## Do's and Don'ts

### Do:

- **Do** posar el control on el dit hi arriba: al mòbil, la navegació
  principal (Jocs, Estadístiques, Social, Perfil) viu a la píl·la del fons.
- **Do** deixar el capçal a dalt, per sota de l'àrea segura: la bateria, les
  dades i l'hora hi viuen, i res s'ha de ficar-hi a sota.
- **Do** respectar els 44 px de toc a mòbil: files de menú i botó de menú.
- **Do** fer que el contingut que passa per sota d'un control es difumini,
  mai es talli en sec.
- **Do** mantenir el blau `--accent` com l'únic color saturat i l'únic que
  vol dir «actiu» o «acció».
- **Do** usar `--liquid-*` (cos, filtre de 24 px, vora lluminosa i brill
  especular) a la capa de navegació mòbil i `--glass-*` (filtre de 7 px) a
  l'escriptori.
- **Do** respectar l'àrea segura (`env(safe-area-inset-*)`) i el marge de
  12 px inferior de la barra.
- **Do** donar al text de la interfície contrast sobre qualsevol fons: si el
  fons del menú és translúcid, el cos ha de ser prou opac.
- **Do** opacificar el material (`--liquid-*`, `--glass-*`) quan no hi ha
  desfoque: en mode rendiment, un cos translúcid deixa veure el contingut de
  fons a través del text.

### Don't:

- **Don't** posar `backdrop-filter` al contingut (targetes, targetes de
  joc, títols): el vidre pertany a la capa de control.
- **Don't** obrir el menú com una cortina que baixa des de la capçalera: és
  un **full lateral de la dreta**, que neix sota el capçal.
- **Don't** deixar el full a tota l'amplada del mòbil: com a molt 340 px,
  ancorat a la vora dreta.
- **Don't** mantenir la tira de categories flotant al mòbil: allà els
  filtres són la llista del full lateral, i la píl·la del fons és la
  navegació.
- **Don't** posar dues creus per tancar el mateix full: un sol control.
- **Don't** fer files de menú de menys de 44 px, ni text de menys de 16 px.
- **Don't** allargar la barra quan s'obre el menú: 56 px sempre, i el que
  canvia és el full.
- **Don't** afegir un segon color saturat: l'accent blau és l'únic.
- **Don't** carregar el vídeo d'una miniatura abans que el ratí hi arribi.
