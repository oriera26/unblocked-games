# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Qui vol jugar ràpid.** Sense registre, sense descàrrega, sense instal·lació.
  Entra, busca un joc i hi juga. La situació és el moment de pocs minuts: a
  l'escola, a l'aula, en un temps de pati.
- **Qui té poc espai o poca connexió.** Els jocs offline es baixen quan es
  volen, la resta es cauen automàticament i el lloc es pot instal·lar com a
  PWA. La situació és una connexió intermitent o un dispositiu amb poc
  espai.
- **Qui juga amb el mòbil.** La situació és una pantalla de 390 px amb la
  mà alç del cap, d'un dit. L'avís honest —que el catàleg no està optimitzat
  per a pantalles petites— apareix només en telèfons i taulettes.
- **Qui juga amb el comandament.** Tots els jocs reben entrada de teclat,
  ratí i comandament (`gamepad`).

## Product Purpose

**UnblockedGames by Ula** és un catàleg de jocs unblocked que es juguen al
navegador, sense instal·lar res i sense obligar a crear un compte. La mateixa
base de codi serveix la web (GitHub Pages) i l'aplicació d'escriptori
(Windows i Linux).

El catàleg és **gran** (4.522 entrades, 4.485 jocs sense duplicats), **ràpid**
(cerca instantània, sense recàrrega de pàgina) i **coherent** (tot s'obre al
mateix modal, amb el mateix volum, els mateixos favorits i el mateix
historial). L'èxit es mesura en una cosa: que un jugador trobi un joc i hi
jugui sense haver d'instal·lar, registrar-se ni sortir del lloc.

## Positioning

El lloc existeix perquè a les escoles i a moltes empreses hi ha filtres que
bloquegen alguns llocs de jocs. El catàleg no fa res especial per a eludir-
los: publica els jocs en un lloc accessible i deixa que cada dispositiu
decideixi què obre. El mecanisme propi no és el catàleg sinó **l'estructura
que el fa servir**: un únic modal per a tots els jocs, un compte opcional per
a la sincronització i un catàleg que viu al mateix servei que els jocs
grans, sense dependre de cap servei extern per dibuixar-se.

## Operating Context

- La majoria de sessions són curtes i en pantalla de mòbil, sovint amb una
  sola mà.
- El joc s'obre dins del catàleg, sense canviar de pestanya: qui juga conserva
  la cerca, la categoria i el desplaçament.
- Els jocs de tercers tenen el mateix tractament (modal, volum, favorits) que
  els propis, encara que el motor i les dades els serveixi qui els publica.
- L'aplicació d'escriptori empaqueta el catàleg i els jocs offline per
  funcionar sense xarxa; els vídeos i els jocs mésgrossos es serveixen des
  del repositori.
- La interfície ha de fer el mateix paper a dos mons: un navegador d'escriptori
  i un telèfon. L'adequació al mòbil no és una versió estretita del
  disseny d'escriptori: és un disseny propi, amb capçal a dalt, barra de
  pestanyes flotant al peu i filtres en un full lateral a la dreta.
- El telèfon té una sola mà lliure i poca pantalla: la navegació principal
  viu a la zona del polze, els filtres viuen en un menú lateral i cap control
  tapa la bateria, les dades ni l'hora.

## Capabilities and Constraints

- Tot s'obre dins d'un modal. L'excepció són els jocs que el navegador no
  deixa incrustar (per exemple, els que necessiten fils compartits quan no hi
  ha capçalera d'aïllament): en aquest cas s'obre en una pestanya nova.
- El compte (correu o Google) existeix per sincronitzar el progrés entre
  dispositius i per al xat, però **no cal** per jugar.
- Els botons del modal només apareixen quan es mou el ratí; en pantalla tàctil
  no s'amaguen mai.
- L'avís de mòbil només apareix en **telèfons i taulettes** (tipus de
  plataforma), mai en un ordinador amb pantalla tàctil.
- Els jocs de Poki van al final del llistat, en el seu ordre.
- Sense dependències en temps d'execució: el lloc és HTML, CSS i JavaScript
  modular, servit tal qual.
- Les portades es publiquen en WebP de 150×150 (7–12 KB) amb un LQIP de
  16×16 (menys de 250 B) que no es treu fins que la imatge ha carregat. El
  catàleg no depèn de cap servei extern per dibuixar-se.
- L'API d'imgBB només es fa servir per a les fotos de perfil del Social, i
  les claus no es versionen mai.
- decisions obertes: cap. La interfície mòbil, la mida del lloc publicat
  (~693 MB, el 72,6 % del límit de GitHub Pages) i la del paquet de l'app
  (~913 MB de recursos; l'instal·lador creix uns 150 MB amb el mirror
  publicat de *My Perfect Hotel*) estan closes.

## Brand Commitments

- Nom: **UnblockedGames by Ula**. No se'n canvia el nom ni el logotip.
- Veu: català per defecte, directa i sense xarlat de màrqueting. Les
  interfícies estan en la llengua de l'usuari (100 idiomes disponibles).
- El producte és honest: avisa quan un joc no es pot jugar al mòbil en lloc
  d'amagar la limitació.
- L'activitat del lloc es mesura pel que **no** fa cap servei extern: cap
  analítica, cap publicitat, cap CDN de tercers per al contingut del catàleg.

## Evidence on Hand

- El catàleg viu: `assets/js/gameList.js` (4.522 entrades, no es toca).
- El llistat i la portada de cada joc, servits pel mateix domini.
- Les decisions de producte ja escrites: `docs/producte.md`, `docs/arquitectura.md`,
  `docs/cataleg.md`, `docs/jocs.md`, `docs/compte.md`, `docs/offline.md`,
  `docs/escriptori.md`, `docs/desplegament.md`.
- Les eines de verificació: `tools/test-layout.mjs`, `tools/check-live-site.mjs`,
  `tools/check-workflows.mjs`.
- No hi ha testimonials, ni estudis de cas, ni premsa: no se'n inventen cap.

## Product Principles

1. **Jugar sense fricció.** Sense registre, sense descàrrega, sense
   instal·lació, sense canviar de pestanya. Tot el que s'hi pot estalviar,
   s'estalvia.
2. **Una sola manera de fer les coses.** Un modal, un historial, uns favorits,
   uns volums: el mateix patró per a tots els jocs, sense importar d'on
   vinguin.
3. **Honestet per sobre de la comoditat.** Si un joc no es pot jugar al mòbil,
   es diu. Si una portada encara no ha carregat, es veu el seu espai buit, no
   una imatge inventada.
4. **L'interfície s'adapta al dispositiu, no al revés.** Un telèfon rep un
   disseny de telèfon (control a la zona del polze, menús i no cortines,
   objectius de toc de 44 pt). No és l'escriptori estret.
5. **El contingut és el producte.** Tot el que no és el catàleg —la barra, les
   targetes, el modal — ha de deixar el joc al centre i no ha de menjar cap
   espai ni cap atenció que no li faci falta.

## Accessibility & Inclusion

- Objectius de toc de 44 px a mòbil, perquè el dit hi encerti sense mirar.
- L'avís de mòbil només en telèfons i taulettes, decidit pel tipus de
  plataforma i no pel ratí: un ordinador amb pantalla tàctil no s'hi confon.
- El sistema operatiu decideix el tema (clar/fosc) i l'aplicació respecta
  `prefers-color-scheme` com a punt de partida.
- Els botons del modal (menú, pantalla completa, tancar) només amb ratí: en
  pantalla tàctil es mostren sempre, perquè no hi ha cursor a moure.
- El text de la interfície ha de ser llegible sobre el vidre: el material
  translúcid mai ha de deixar el contingut de fons sense contrast.
