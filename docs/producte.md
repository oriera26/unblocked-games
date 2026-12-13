# El producte

**UnblockedGames by Ula** és un catàleg de jocs unblocked que es juguen al
navegador, sense instal·lar res i sense obligar a crear un compte. La mateixa
base de codi serveix la web (GitHub Pages) i l'aplicació d'escriptori
(Windows i Linux).

## La proposta

Un catàleg **gran** (4.485 jocs), **ràpid** (cerca instantània, sense
recàrrega de pàgina) i **coherent** (tot s'obre al mateix modal, amb el
mateix volum, els mateixos favorits i el mateix historial).

El títol del producte no és "unblocked" per casualitat: el lloc existeix
perquè a les escoles i a moltes empreses hi ha filtres que bloquegen alguns
llocs de jocs. El catàleg no fa res especial per a eludir-los: simplement
publica els jocs en un lloc accessible i deixa que cada dispositiu decideixi
què obre.

## A qui va adreçat

- **Qui vol jugar ràpid.** Sense registre, sense descàrrega, sense instal·lació.
- **Qui té poc espai o poca connexió.** Els jocs offline es baixen quan es
  vulen, la resta es cauen automàticament i el lloc es pot instal·lar com a
  PWA.
- **Qui juga amb el mòbil.** Hi ha un avís honest: el catàleg no està
  optimitzat per a pantalles petites, però el joc s'obre igual.
- **Qui juga amb el comandament.** Tots els jocs reben entrada de teclat,
  ratí i comandament (`gamepad`).

## Les decisions de producte

### Tot s'obre dins del modal

Pitjar una targeta obre el joc **dins del catàleg**, no en una pestanya nova.
Així el jugador no surt mai del lloc: conserva la cerca, la categoria i el
desplaçament, i tanca el joc amb la mateixa acció amb què l'ha obert.

L'excepció són els jocs que el navegador no deixa incrustar (per exemple, els
que necessiten fils compartits quan no hi ha capçalera d'aïllament): en aquest
cas s'obre en una pestanya nova i el catàleg hi torna enrere.

### Els jocs de tercers tenen el mateix tractament

El motor i les dades de molts jocs els serveix qui els publica; nosaltres només
hi posem el requadre. Però el tractament és el mateix: mateix modal, mateix
volum, mateixos favorits. La diferència és de fons, no de forma: s'ha de
decidir en quin moment es canvia l'aïllament del catàleg (-ho explica
[aillament.md](aillament.md)).

### Un compte opcional, no unmur

El compte (correu o Google) existeix per sincronitzar el progrés entre
dispositius i per al xat, però **no cal** per jugar. sense compte, el progrés
vis és al navegador i el producte funciona igual.

### Els botons del modal només quan es mou el ratí

El menú (⋮), la pantalla completa i el tancar viuen a dalt del joc i el tapen.
Per això només apareixen **quan l'usuari mou el ratí**, i tornen a amagar-se
passats uns segons de quietud. Les tecles no els mostren (en un joc, una
fletxa és una ordre, no un intent de veure els botons) i, quan un joc agafa
el cursor —el *pointer lock*—, es mantenen amagats perquè el ratí ja no és de
l'usuari. En pantalla tàctil no s'amaguen mai: no hi ha cursor que es pugui
moure i, sense botons, no hi hauria manera de tancar el joc.

Ho decideix [`modal-controls.js`](../assets/js/modal-controls.js).

### Al mòbil: capçal a dalt, pestanyes al fons i filtres a la dreta

En una pantalla de 640 px o menys, la barra de navegació no hi cap: hi ha el
logotip a l'esquerra i el botó de tres línies a la dreta. I a més canvia de
lloc i de forma. El mòbil té **tres superfícies de control**, totes de vidre
liquid:

- **El capçal**, fix a **dalt** (16 px de marge lateral, 56 px d'alçada,
  `env(safe-area-inset-top)` respetada), amb el logotip a l'esquerra i el
  botó de menú a la dreta. Queda per damunt del contingut quan es desplaça,
  i el contingut hi passa per sota i s'esvaeix.
- **La píl·la de pestanyes**, flotant a **la part de baix** (16 px de marge
  lateral, 12 px de marge inferior, àrea segura respetada), a la zona del
  polze, on hi arriba el dit sense grimpar pel capdamunt. Hi ha les quatre
  pestanyes principals: **Jocs, Estadístiques, Social i Perfil**. La del
  Perfil mostra l'avatar (la foto, la inicial o la icona de persona).
- **El full lateral de la dreta**, que apareix en prémer el botó de menú:
  estret (com a molt 340 px, 88 vw), ancorat a la vora dreta i a una capa molt
  alta (`z-index: 1250`), de manera que neix sota el capçal i baixa fins al
  peu. Dins hi ha la llista de filtres, en files `[Icona] Nom >`, amb l'activa
  en blau i en negreta; i les files de botons (cerca, sincronització, tema i
  compte). Les files fan 44 px —el mínim tactil d'Apple— amb icona i text de
  16 px.

El segment de pestanyes i la tira de categories de l'escriptori **no hi
són**: al mòbil la navegació és la píl·la del fons i els filtres són la llista
del full. La píl·la i el capçal surten per damunt del contingut, i el que
passa per sota es difumina a poc a poc (l'efecte de vora d'iOS), de manera que
res queda tallat en sec.

La configuració, al seu torn, **s'obre com un desplegable dins del
desplegable**: el panell de configuració no penja del botó (sortiria per la
vora de la pantalla), sinó que ocupa tota l'amplada del full, amb un botó de
retorn enrere. I la llista d'idiomes, un tercer nivell, s'obre dins de la
configuració. Res no queda fora de la targeta: el desplegable creix
perquè hi cabgui tot.

El full lateral es tanca amb **el mateix botó de menú** (que es converteix en
creu), amb un clic fora (el vel), amb `Esc` i en triar un filtre (que filtra
el catàleg i tanca el full); en passar a una pantalla més gran, es tanca sol.
Ho decideix [`nav-menu.js`](../assets/js/nav-menu.js).

### Els jocs de Poki van al final

El catàleg és enorme i la majoria venen de Poki. Però el llistat comença per
la resta: els jocs de la casa, els que tenen portada i vídeo propis, els del
paquet UGS… Els de Poki van al final, en el seu ordre. Ho decideix
`orderForDisplay()`, a [`catalogue.js`](../assets/js/catalogue.js).

### L'avís de mòbil només si hi ha mòbil de debò

Un portàtil amb pantalla tàctil no és un mòbil: hi ha ratí i el joc es juga
igual de bé. L'avís només apareix en **telèfons i tauletes**, cosa que decideix
[`device.js`](../assets/js/device.js) pel tipus de plataforma (Android, iPhone,
iPad) i no pel ratí: un ordinador amb pantalla tàctil no s'hi confon.

## Els números

| | |
| --- | --- |
| Jocs al catàleg | 4.485 (4.522 entrades, sense duplicats) |
| D'origen Poki | 1.526 |
| Del paquet UGS | 1.240 |
| Propis, copiats i de tercers | 1.759 |
| Idiomes | 100 |
| Mida del repositori | ~3,3 GB (1,9 GB de jocs, 1 GB de vídeos, 220 MB d'jocs offline i 101 MB de portades) |
| Mida del lloc publicat | ~693 MB (72,6 % del límit de GitHub Pages, que és de 1.000.000.000 de bytes) |
| Mida del paquet de l'app | ~913 MB de recursos + el runtime d'Electron (l'instal·lador creix uns 150 MB respecte de l'última versió) |
| Dependències en temps d'execució | cap |

El lloc publicat és molt més petit que el repositori perquè el que no hi
cabeix —els jocs mésgrossos i els vídeos— es serveix des del repositori
mateix. Les portades, en canvi, **sí que hi són totes**: les de 400 px no
es publiquen, però al seu lloc hi ha la versió de 150 px (7–12 KB) i el seu
*placeholder* (16×16, menys de 250 B), de manera que el catàleg no depèn de
cap servei extern per dibuixar-se. Ho explica
[desplegament.md](desplegament.md#els-fitxers-que-no-es-publiquen).

L'app d'escriptori fa el mateix amb el seu paquet: es queda amb els jocs
del lloc, les portades, el LQIP i els sis jocs offline grans (que sense
service worker s'han d'obrir del disc), i deixa fora els vídeos i els jocs
autònoms que el navegador ja baixa del repositori. Així el catàleg i els
jocs funcionen sense xarxa, i l'instal·lador no arriba als 2 GB que el
NSIS no pot passar.

## El que el producte **no** fa

- No lleva ni amaga cap filtre de xarxa: publica el contingut i ja està.
- No copia el motor dels jocs de tercers: encua el que ells publiquen.
- No obliga a crear un compte ni a deixar dades personals per jugar.
