---
version: 1
slug: "mobile"
primary_target: "mobile"
related_targets: []
---

# Superfície: interfície mòbil del catàleg (≤640 px)

## Abast

La capa de navegació i de control del catàleg en pantalles de telèfon i
tauleta: la barra flotant, la tira de categories, el full del menú i el
desplegable de configuració que hi viu a dins. L'escriptori (≥641 px) **no
hi cau**: la seva barra, a dalt, es manté tal com és.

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
- No tocar `assets/js/gameList.js`.
- L'avís de mòbil només en telèfons i taulettes.
- El contingut segueix sent sòlid: el vidre és dels controls.
- L'escriptori no canvia.

## Direcció

Interfície mòbil pròpia, construïda sobre els patrons d'Apple (iOS 26):
control a la zona del polze, menús i no cortines, objectius de toc de 44 pt,
llistes amb icona i text de 16 px, i vidre liquid només a la capa de
navegació.

## Decisions obertes

Cap. La direcció està fixada pel brief de l'usuari (directrius d'Apple) i per
la roda de conceptes que la skill imposa; en mode automàtic s'infereix del
brief i es declara així al lliurament.

## Direction contract

**THESIS:** A mòbil, la navegació ha de ser un objecte que es té a mà, no una
barra que s'ha d'arribar. La idea que aquesta superfície té és la **finestra
de vidre flotant**: una píl·la de vidre liquid a la part de baix de la
pantalla que conté el logotip i un sol botó, i un full compacte que neix
d'aquest botó i puja. El tòpic per defecte que rebutja és el menú desplegable
de cortina —la fulla que baixa des de la capçalera i tapa la pantalla— i
també el tauler d'escriptori estret: aquí no hi ha cap barra superior ni cap
rejilla de botons.

**OWN-WORLD:** Material de vidre liquid, no «glassmorphism» de plantilla:
cos translúcid amb un lleu gradient de llum que entra per dalt, desfoque de
24 px i saturació del 180 %, vora lluminosa de 1 px i brill especular
interior. La paleta és restringida: un sol accent saturat (el blau
`#007AFF`, que passa a `#0A84FF` en fosc), fons fred `#eef1f6` i `#05060a`,
vidre de blanc al 62 % a la llum i gris fred al 74 % a la fosc. Les formes
són píl·la (28 px) per a la barra, full (24 px) per al menú, control (12 px)
per a les files i quadrat (14 px) per a les targetes. La tipografia és SF Pro
Display local, i al mòbil el text de llista puja a 16 px.

**STORY:** qui obre el lloc veu el catàleg a pantalla completa i una única
píl·la de vidre a la part de baix: res li indica que hi hagi un menú, però
quan toca el botó de tres línies veu que el full puja per damunt de la
barra, estret, alineat a la dreta, amb files que es toquen amb un dit. Creu:
aquí hi ha un lloc on premer, i és al seu abast. En prémer «Configuració»,
el full es converteix en la configuració, amb fletxa de retorn: la pantalla
no canvia, el contingut del full canvia. Al final creu que el lloc està fet
per a ell, no que és una pàgina web petita.

**FIRST VIEWPORT:** la primera pantalla és el catàleg, sense cap capçalera
ni cartell: les targetes ocupen tota l'amplada útil amb 14 px de marge
lateral i comencen a 12 px sota la franja segura. A la part de baix, la
píl·la de vidre (358 px d'amplada, 56 px d'alçada, 16 px de marge lateral,
12 px de marge inferior) porta el logotip a l'esquerra i el botó circular de
44 px a la dreta. Just 10 px per damunt, la tira de categories (358×35 px),
desplaçable, amb la vora dreta difuminada. L'acció principal —obrir un joc—
és a les targetes, a la part superior del contingut, no pas a la barra.

**FORM:** forma escollida: superfícies de control flotants (capa de
navegació) amb full desplegable ancorat. Posició a la llista de formes:
tercer lloc, després de la graella i de la targeta. seed: none (pinned) —
la direcció està fixada pel brief de l'usuari («directrius d'Apple», «iOS 26
/ Liquid Glass», «menú per sobre de la navbar i estret»), que fixen el món
visual sencer i el tipus de superfície, de manera que la roda de conceptes
no es va fer.

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with
the finish review, the verdict, DESIGN.md, and every shipping raster carrying
its provenance"
