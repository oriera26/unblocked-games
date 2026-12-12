/**
 * offline-sources.js · d'on es baixen els jocs offline que no viuen al
 * lloc publicat.
 *
 * Els jocs offline són grossos (entre 22 i 58 MB cada un) i, entre tots,
 * ocupen 220 MB. El lloc publicat a GitHub Pages té un límit d'1 GB i no
 * hi caben amb els jocs i els vídeos.
 *
 * Per això els sis jocs grans **no es publiquen**: continuen al
 * repositori (per a l'app d'escriptori i el servidor local, que els
 * serveixen del disc) i al lloc web es baixen des del mateix
 * repositori, amb `raw.githubusercontent.com`, que els deixa amb CORS
 * obert (`*`) i sense ocupar espai al lloc publicat.
 *
 * Un cop baixats, el `service worker` els serveix des de la memòria cau
 * i el joc funciona sense xarxa, com sempre.
 *
 * El `service worker` no pot importar mòduls ES, així que porta el mateix
 * mapa escrit a mà. `tools/check-all.mjs` (comprovació 13) avisa si els
 * dos mapes deixen de coincidir.
 */
import { rawUrl } from './remote-assets.js';

/**
 * Els jocs offline que no es publiquen: nom del fitxer → adreça.
 *
 * La clau és el nom del fitxer i no la ruta sencera perquè el lloc viu
 * sota un subdirectori (`/unblocked-games/`) i el servei local sota un
 * altre: el que importa és el nom dins de `assets/offline/`.
 */
export const OFFLINE_SOURCES = {
    '1v1.lol.html': rawUrl('assets/offline/1v1.lol.html'),
    'escaperoad.html': rawUrl('assets/offline/escaperoad.html'),
    'granny.html': rawUrl('assets/offline/granny.html'),
    'papascheeseria.html': rawUrl('assets/offline/papascheeseria.html'),
    'rocketsoccerderby.html': rawUrl('assets/offline/rocketsoccerderby.html'),
    'subwaysurfershavana.html': rawUrl('assets/offline/subwaysurfershavana.html')
};

/**
 * L'adreça d'on es baixa un joc offline.
 *
 * Accepta la ruta del repositori (`assets/offline/1v1.lol.html`) o
 * l'adreça absoluta del lloc: en tots dos casos el que importa és el
 * nom del fitxer dins de `assets/offline/`.
 *
 * @param {string} path ruta local del joc
 * @returns {string|null} l'adreça, o `null` si el joc és local
 */
export function offlineSource(path) {
    if (typeof path !== 'string' || !path) return null;
    const match = path.match(/assets\/offline\/([^/?#]+)$/);
    if (!match) return null;
    return OFFLINE_SOURCES[match[1]] || null;
}
