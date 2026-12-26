/**
 * game-path.js · la ruta d'un joc dins del projecte.
 *
 * Viu en un mòdul propi perquè el necessiten `player.js`, la capa
 * offline i `volume.js`, i posar-lo a `player.js` crearia un cicle
 * d'imports (player → offline → player).
 *
 * Els jocs normals surten de `assets/games/`; els offline, de
 * `assets/offline/`, que és la carpeta que el service worker tracta de
 * manera especial.
 *
 * Els jocs remots (els que no caben al lloc publicat) continuen al
 * repositori i es serveixen des d'allà: el lloc on es viu el joc i el
 * lloc on es busca el fitxer no sempre és el mateix, i això ho
 * distingeix `remote-assets.js`.
 */

import { GAMES_DIR, OFFLINE_GAMES_DIR } from './config.js';
import { resolvePokiUrl } from './poki-status.js';
import { isRemoteGame, loaderUrl, rawUrl } from './remote-assets.js';

/**
 * La ruta del fitxer HTML d'un joc.
 *
 * Al llistat hi ha tres formes de nom i s'han de respectar totes:
 *
 *   crossbarchallenge.html  -> tal qual
 *   clextremerun3d          -> sense extensió, hi afegim .html
 *   clsuperkidadventure.htm -> extensió .htm, NO hi afegim .html
 *
 * El cas .htm és el que fa que no es pugui decidir amb un `endsWith('.html')`:
 * hi ha un joc que es diu exactament així i el fitxer real és
 * `clsuperkidadventure.htm`. Afegir-hi .html donava un 404.
 *
 * @param {{url: string, type?: string}|string} game entrada del catàleg,
 *        o només l'url (compatibilitat amb el codi antic)
 */
export function gameSrc(game) {
    /* Els jocs externus (els de IA, que viuen en el seu propi domini)
       porten l'adreça absoluta al camp `external`: es fa servir tal qual,
       sense prefix ni extensió. `player.js` la carrega en el requadre (o en
       una pestanya nova, si porten `noFrame`). */
    if (game && typeof game === 'object' && typeof game.external === 'string' && /^https?:\/\//i.test(game.external)) {
        return game.external;
    }

    const url = typeof game === 'string' ? game : game.url;
    const offline =
        typeof game === 'object' &&
        game !== null &&
        (game.type === 'offline' || game.offline === true);
    const dir = offline ? OFFLINE_GAMES_DIR : GAMES_DIR;
    const src = resolvePokiUrl(url);
    const hasExtension = /\.[a-z0-9]+$/i.test(src);
    return `${dir}${hasExtension ? src : `${src}.html`}`;
}

/**
 * El joc es serveix des del repositori i no des del lloc publicat?
 *
 * @param {string} src ruta local del joc
 * @returns {boolean}
 */
export function isRemote(src) {
    return isRemoteGame(src);
}

/**
 * L'adreça del carregador per a un joc remot.
 *
 * El carregador baixa el joc del repositori i l'escriu dins del
 * requadre: GitHub serveix els `.html` com a text i el navegador no
 * dibuixa un text com si fos una pàgina.
 *
 * @param {string} src ruta local del joc
 * @returns {string}
 */
export function remoteLoader(src) {
    return loaderUrl(src);
}

/**
 * L'adreça del joc dins del repositori.
 *
 * @param {string} src ruta local del joc
 * @returns {string}
 */
export function remoteFile(src) {
    return rawUrl(src);
}
