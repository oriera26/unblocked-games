# Aïllament entre orígens

Aquest és el problema més subtil del projecte i el que més temps ha costat.
Aquest document explica el problema, les opcions descartades i la solució que
s'ha quedat.

## El problema

Algunos jocs (GTA IV, San Andreas, Liberty City Stories) fan servir **fils
compartits** (`SharedArrayBuffer`). El navegador només els deixa executar en una
pàgina **cross-origin isolated**: una pàgina amb aquestes capçaleres:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

I la cadena ha de ser **tota** aïllada: la pàgina de dalt, el requadre del
modal i el document del joc.

El problema: **GitHub Pages no deixa posar capçaleres**. L'únic que pot
decidir-ho és el `service worker`, que sí que pot respondre amb les
capçaleres que calguin.

Però hi ha un efecte secundari: en una pàgina aïllada, qualsevol requadre
d'un altre domini que no declari la seva pròpia política **no es carrega**,
perquè el navegador exigeix que tota la cadena estigui aïllada.

## La solució: `credentialless`

L'atribut `credentialless` del requadre diu al navegador: «carrega aquest
 contingut sense galetes i sense capçalera d'aïllament». El joc de tercers es
 carrega igual, i els seus fills (el joc dins del marc del lloc que el publica)
hereten la mateixa condició.

El preu: **sense galetes i amb emmagatzematge efímer**. Les partides del joc
no sobreviuen a la recàrrega de la pàgina.

Ho s'ha comprovat al navegador, no deguess:

| Situació | El requadre carrega? | Les partides sobreviuen? |
| --- | --- | --- |
| Sense `credentialless` | **No** (el navegador el bloqueja) | — |
| Amb `credentialless` | Sí | **No** (es perden en recarregar) |
| Sense aïllament a la cadena | Sí | Sí |

Per això el catàleg **no pot ser sempre aïllat**: hi ha jocs que volen
conservar les partides i jocs que no es poden jugar sense aïllament. Les dues
coses alhora són incompatibles.

## El catàleg dinàmic

El catàleg s'aïlla **només quan cal**:

- L'URL decideix: `?isolated=1` vol dir «aquest catàleg va aïllat».
- El `service worker` (a la web) i el servidor local (a l'app i al servidor)
  posen les capçaleres només si l'URL ho demana.

Quan s'obre un joc, `player.js` calcula quin aïllament li toca:

| El joc | Vol | Què fa el catàleg |
| --- | --- | --- |
| GTA IV, San Andreas, Liberty City | aïllat (fils compartits) | Si no ho és, es recarrega amb `?isolated=1` |
| GTA III, GTA 2, Vice City, GTA V, Rocket League, Zelda, Hollow Knight | sense aïllament (partides) | Si ho és, es recarrega sense l'etiqueta |

I el joc demanat s'obre automàticament després del recàrreg, perquè l'URL
també el porta: `?open=assets/games/gta4/index.html`.

## El recàrreg invisible

Un recàrreg de pàgina es veu molt: el catàleg desapareix i torna. Aquí no es
veu res, i això és el que fa que el canvi d'aïllament sigui acceptable.

- La pantalla de càrrega (la negra amb el mando) tapa el catàleg **de cop**,
  sense esvaïment, i la navegació passa al fotograma següent.
- La pàgina nova **no treu la pantalla de càrrega** fins que el joc s'ha
  obert: l'usuari no veu mai el catàleg carregant-se.
- El catàleg torna **on era**: la mateixa categoria, la mateixa cerca (amb el
  text tal com l'havia escrit) i el mateix desplaçament.
- La marca que diu «aquest recàrreg és silenciós» només serveix si l'URL
  demana un joc (`?open=...`): si l'usuari recarrega la pàgina a mà, el
  catàleg surt normal.

Ho coordinen `quiet-mode.js` (la marca i l'estat), `boot-screen.js` (la
pantalla) i `main.js` (la restauració de l'estat).

## El bucle que no hi ha de ser

Si el `service worker` que controla la pàgina és **vell** (no coneix
`?isolated=1`), el canvi d'aïllament no es pot fer i el recàrreg podria
repetir-se indefinidament.

Per això el intent es recorda a `sessionStorage` (`ula:aillament`):

- Si el canvi ja s'ha intentat i no s'ha aconseguit, **no es torna a
  recarregar**: es fa el millor que es pot (obrir el joc en una pestanya
  aïllada o en una de normal).
- Amb la primera visita, quan encara no hi ha `service worker` que controli la
  pàgina, es dona una espera curta (2 s) perquè prengui el control. Si hi
  arriba, el canvi es fa normal; si no, el joc que necessita fils compartits
  s'obre en una pestanya nova (`?coi=1`), que sí que es pot aïllar.

## El Firefox

Firefox encara no coneix l'atribut `credentialless`. En un catàleg aïllat,
el navegador rebutja el requadre interior, i no hi ha res a fer-hi. En aquest
cas, en lloc d'un requadre trencat, es mostra un avís amb un botó per
**jugar en una pestanya nova**.

## Per què no s'ha fet «sempre aïllat»

S'ha valorat fer que el catàleg surti aïllat des de la primera càrrega
(elaborat, el que evita el recàrreg per als jocs que ho necessiten). El
problema és que llavors els jocs de tercers es carreguen sense galetes i
**perden les partides en cada recàrreg**: un canvi pitjor, per a molts més
jocs. Es va mantenir, per tant, el catàleg dinàmic.
