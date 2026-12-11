# Documentació

Aquesta carpeta és la documentació del **producte**: què és, com està fet i per
què s'ha pres cada decisió. No és un diari de canvis ni una llista de
tasques: explica el producte perquè algú que llegeixi el codi (o que el vulgui
fer servir) pugui saber com funciona per dins.

## Ordre de lectura

| # | Document | Què hi trobaràs |
| --- | --- | --- |
| 1 | [El producte](producte.md) | Què ofereix, a qui, i les decisions de producte |
| 2 | [Arquitectura](arquitectura.md) | Les capes del projecte i els fluxos principals |
| 3 | [El catàleg](cataleg.md) | Les dades, l'ordre, les categories i el filtratge |
| 4 | [Els jocs](jocs.md) | Els tres tipus de joc i com s'encauen dins del modal |
| 5 | [Aïllament entre orígens](aillament.md) | El problema més subtil del projecte i com es resol |
| 6 | [Offline](offline.md) | El service worker, les cau i els jocs que es poden baixar |
| 7 | [L'app d'escriptori](escriptori.md) | Electron, l'empaquetat i les diferències amb la web |
| 8 | [El compte](compte.md) | Firebase, les regles i les dades de l'usuari |
| 9 | [Desplegament](desplegament.md) | GitHub Pages, els releases i les regles de seguretat |
| 10 | [Desenvolupament](desenvolupament.md) | El servidor local, les comprovacions i les eines |

## Convencions

- Els fitxers de codi estan comentats en català i expliquen **per què**, no
  només què fan. Quan una cosa sembla òbvia i no ho és, el comentari és
  precisament el que fa falta.
- Els noms de fitxers i funcions són en anglès perquè comparteixen el codi amb
  eines estàndard; els textos que veu l'usuari i els comentaris, en català.
- Les decisions que tenen alternatives (per exemple, l'aïllament dinàmic)
  s'exposen amb les opcions descartades i el motiu: així es pot refer el
  camí sense perdre el perquè.
