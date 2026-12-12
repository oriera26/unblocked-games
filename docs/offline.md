# Offline

El lloc ha de funcionar sense connexió: és una PWA instal·lable i una app
d'escriptori que pot estar sense xarxa. Tot-ho fa el `service worker`.

## Les cau

| Cache | Què hi viu | Quant es conserva |
| --- | --- | --- |
| `ula-runtime-v<versió>` | Les pàgines i els recursos que s'han demanat | 80 entrades (les més recents) |
| `ula-games-v<versió>` | Els jocs jugats | 40 entrades i 20 MB com a molt |
| `ula-offline-games` | Els jocs que l'usuari ha baixat a propòsit | fins que l'usuari els esborra |
| `lqip-v1` | Les miniatures borroses de les portades | permanent |

El nom de les cau porta la versió: quan es publica una versió nova, les cau
velles es poden esborrar netes (`cleanupOldCaches()`).

## El precache

En instal·lar-se, el `service worker` baixa el que cal per a que el catàleg
s'obri sense xarxa: la carcassa, els estils, els mòduls, les traduccions i
les icones. La llista és `PRECACHE_URLS`, al mateix fitxer.

## La resposta a una navegació

1. **Xarxa**: si hi ha resposta, es serveix i es desa a la cau.
2. **Cau**: si no hi ha xarxa, es serveix la còpia que hi ha.
3. **`offline.html`**: si no hi ha cap de les dues, es mostra la pàgina sense
   connexió.

La pàgina sense connexió **no carrega res de cap CDN**: el seu CSS i el seu JS
viuen al repositori. Altrament, la pàgina d'error fallaria justament quan
serveix.

## El cas particular: un joc que no carrega

Si el que falla és un **joc** dins del modal, el requadre ha de mostrar que el
joc no funciona, no el catàleg sencer. Per això el 404 del servidor local
també respon amb `offline.html` i no amb `index.html`.

## Els jocs offline

Set jocs viuen a `assets/offline/` i es poden baixar des del propi navegador:
*ulaFootball*, *1v1.lol*, *Granny*, *Papa's Cheeseria*, *Escape Road*,
*Rocket Soccer Derby* i *Subway Surfers Havana*.

Es tracten de manera especial al servei, perquè són grossos (220 MB en total)
i l'usuari ha demanat explícitament tenir-los:

- **No es desen automàticament** a la xarxa: només quan l'usuari pitja
  «descarrega». Si no, visitar el catàleg baixaria 220 MB.
- **No s'hi injecta el pedaç de volum**: llegir 50 MB de text a cada obertura
  seria un temps mort.
- **El servei és el del joc, no el de la xarxa**: el `service worker` els
  respon des de la cache i no arriba a tocar la xarxa un cop baixats.
- La targeta mostra l'estat (descarregant, instal·lat, esborrant) i l'usuari
  els pot esborrar quan vulguis.

Els sis grans **no es publiquen** al lloc web: ocupen 220 MB i el lloc de
GitHub Pages té un límit d'1 GB. Es baixen del mateix repositori
(`raw.githubusercontent.com`), i el `service worker` els desa a la memòria
cau igual que si s'haguessin baixat del lloc. Un cop baixats, es juguen
sense xarxa com sempre. A l'app d'escriptori i al servidor local els fitxers
són al disc, i allà no cal baixar res. Vegeu
[desplegament.md](desplegament.md#els-fitxers-que-no-es-publiquen).

## El pedaç de volum

Cada joc ha de tenir el mateix control de volum que la resta de l'aplicació.
Com que el joc és un document d'un altre origen, no se li pot injectar codi
directament: el `service worker` **insereix un `<script>`** a l'HTML del joc
abans que cap altre script (`game-volume.js`). El camí és absolut perquè
l'HTML el resol contra la seva pròpia URL, no contra la del `service worker`.

## Les imatges

Les portades es revaliden de fons: dins d'una finestra de 24 hores la cau
mana i no es toca la xarxa; passada, es revalida. Sense això, cada vista
tornava a demanar cada portada.

Les imatges tenen, a més, laVariant **LQIP** (una versió de pocs píxels,
borrosa): es pot veure de seguida i la portada bona substitueix el LQIP quan
arriba.

## La versió

`version.json` és el que fa que el botó d'actualització de la navbar
funcioni: en cada visita es llegeix i, si és més nova que la que té el
`service worker`, es proposa l'actualització. És l'**única** via
d'actualització del producte: no hi ha cap comprovació automàtica que
molesti l'usuari.
