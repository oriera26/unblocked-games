---
version: 1
slug: "mobile"
primary_target: "mobile"
related_targets: []
---

# Superfície: interfície mòbil del catàleg (≤640 px)

## Abast

La capa de navegació i de control del catàleg en pantalles de telèfon i
tauleta: el capçal de dalt, la píl·la de pestanyes del fons, el full lateral
de filtres i el desplegable de configuració que hi viu a dins. L'escriptori
(≥641 px) **no hi cau**: la seva barra, a dalt, es manté tal com és.

## Mode

Operate (amb read secundari): qui obre el lloc vol **trobar un joc i
jugar-hi**, i en un telèfon ho fa amb una sola mà, amb el dit gros i sense
mirar la barra.

##úblic

Qui juga amb el mòbil: nens i adults a l'escola, a casa o en el transport.
Amb una sola mà lliure, poc espai i una connexió que pot fallar.

## Feina

Trobar un joc (cerca o categoria), obrir-lo dins del catàleg i jugar sense
sortir-ne. El camí més curt a la partida és el que s'ha de protegir.

## Prova

El catàleg ha de fer veure el joc abans de clic: portada real, títol,
descripció i un botó «Juga» que obre el modal. Res de text de farciment:
les 4.522 entrades del catàleg són el contingut.

## Restriccions

- Conservar l'arrel mínima, la documentació i Poki al final del llistat.
- Els jocs fixats (Smash Karts i My Perfect Hotel) es juguen des del mateix
  origen i han d'estar al principi del llistat, també al mòbil.
- No tocar `assets/js/gameList.js`.
- L'avís de mòbil només en telèfons i taulettes.
- El contingut segueix sent sòlid: el vidre és dels controls.
- L'escriptori no canvia.

## Direcció

Interfície mòbil pròpia, construïda sobre els patrons d'Apple (iOS 26):
navegació principal a la zona del polze, capçal a dalt sota l'àrea segura,
menús laterals i no cortines, objectius de toc de 44 pt, llistes amb icona i
text de 16 px, i vidre liquid només a la capa de navegació.

## Decisions obertes

Cap. La direcció està fixada pel brief de l'usuari (directrius d'Apple) i per
la roda de conceptes que la skill imposa; en mode automàtic s'infereix del
brief i es declara així al lliurament.

## Direction contract

**THESIS:** A mòbil, la navegació ha de ser un objecte que es té a mà, no una
barra que s'ha d'arribar. La idea que aquesta superfície té és la **finestra
de vidre flotant**: un capçal de vidre liquid a dalt, sota l'àrea segura,
amb el logotip i un sol botó de menú, i una píl·la de pestanyes al fons, a la
zona del polze, on hi arriba el dit sense grimpar pel capdamunt. Els filtres
no ocupen cap espai al costat del contingut: viuen en un **full lateral de
la dreta**, a una capa molt alta, que neix sota el capçal. El tòpic per
defecte que rebutja és el menú desplegable de cortina —la fulla que baixa
des de la capçalera i tapa la pantalla—, la tira de categories flotant que
apunta al contingut i també el tauler d'escriptori estret: aquí no hi ha cap
rejilla de botons.

**OWN-WORLD:** Material de vidre liquid, no «glassmorphism» de plantilla:
cos translúcid amb un lleu gradient de llum que entra per dalt, desfoque de
24 px i saturació del 180 %, vora lluminosa de 1 px i brill especular
interior. La paleta és restringida: un sol accent saturat (el blau
`#007AFF`, que passa a `#0A84FF` en fosc), fons fred `#eef1f6` i `#05060a`,
vidre de blanc al 62 % a la llum i gris fred al 74 % a la fosc. Les formes
són píl·la (28 px) per al capçal, píl·la (26 px) per a la barra de pestanyes,
full (24 px) per al menú lateral, control (12 px) per a les files i quadrat
(14 px) per a les targetes. La tipografia és SF Pro Display local, i al mòbil
el text de llista puja a 16 px.

**STORY:** qui obre el lloc veu el catàleg a pantalla completa, un capçal de
vidre a dalt (logotip a l'esquerra, botó de tres línies a la dreta) i una
píl·la de pestanyes al peu (Jocs, Estadístiques, Social, Perfil): la
navegació principal és al seu abast, sense grimpar. Res li indica que hi hagi
un filtre, però quan toca el botó de tres línies veu que el full lateral
neix a la dreta, a una capa molt alta, amb files d'icona, nom i fletxa que
es toquen amb un dit. Creu: aquí hi ha un lloc on premer, i és al seu abast.
En prémer «Configuració», el full es converteix en la configuració, amb
fletxa de retorn: la pantalla no canvia, el contingut del full canvia. Al
final creu que el lloc està fet per a ell, no que és una pàgina web petita.

**FIRST VIEWPORT:** la primera pantalla és el catàleg, sense cap capçalera
ni cartell: les targetes ocupen tota l'amplada útil amb 14 px de marge
lateral i comencen sota el capçal. A dalt, el capçal de vidre (358 px
d'amplada, 56 px d'alçada, 16 px de marge lateral, sota l'àrea segura) porta
el logotip a l'esquerra i el botó circular de 44 px a la dreta. A la part de
baix, la píl·la de pestanyes (358 px d'amplada, 62 px d'alçada, 16 px de
marge lateral, 12 px de marge inferior) porta les quatre pestanyes i l'avatar
al Perfil. Cap tira de categories: els filtres són la llista del full
lateral. L'acció principal —obrir un joc— és a les targetes, no pas a la
barra.

**FORM:** forma escollida: superfícies de control flotants (capçal a dalt i
píl·la de pestanyes al fons) amb full lateral ancorat a la vora dreta.
Posició a la llista de formes: tercer lloc, després de la graella i de la
targeta. seed: none (pinned) — la direcció està fixada pel brief de l'usuari
(«directrius d'Apple», «iOS 26 / Liquid Glass», «the tab bar should be a
floating pill at the bottom», «menú lateral dret a capa molt alta»), que
fixen el món visual sencer i el tipus de superfície, de manera que la roda de
conceptes no es va fer.

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with
the finish review, the verdict, DESIGN.md, and every shipping raster carrying
its provenance"
