/**
 * remote-assets.js · els fitxers que no viuen al lloc publicat.
 *
 * El lloc publicat a GitHub Pages té un límit d'1 GB de dades
 * descomprimides. Els jocs mésgrossos i els vídeos no hi caben, però no
 * cal pujar-los a cap altre servei: el mateix repositori els serveix
 * amb `raw.githubusercontent.com`, amb CORS obert (`*`), que és el que
 * permet llegir-los des del navegador.
 *
 * Només els `.html` tenen una dificultat: GitHub els serveix com
 * `text/plain` per no executar codi d'un repositori aliè, i el
 * navegador no dibuixa un document de text com si fos una pàgina. Per
 * això el joc es carrega amb `_remote-loader.html`, que el baixa, li
 * posa la seva adreça i l'escriu dins del requadre de la mateixa
 * manera que si l'hagués servit el lloc mateix.
 *
 * Aquest fitxer el genera `tools/make-remote-list.mjs`; no s'ha de
 * tocar a mà.
 */

/** L'arrel dels fitxers crus del repositori. */
export const RAW_BASE = 'https://raw.githubusercontent.com/oriera26/unblocked-games/main/';

/** El carregador: baixa el joc i el posa dins del requadre. */
export const LOADER_PATH = 'assets/games/_remote-loader.html';

/** Els vídeos, que se serveixen directament (el navegador els pot tocar). */
export const REMOTE_VIDEO_DIR = 'assets/videos/poki/';

/**
 * Els jocs que es serveixen des del repositori.
 *
 * Són els autònoms (cap fitxer germà) que pesen més de 2 MB. Els
 * jocs amb germans es queden al lloc publicat: el germà sortiria com
 * `text/plain` i el navegador el bloquejaria.
 */
export const REMOTE_GAMES = new Set([
    "assets/games/Dragonxclient.html",
    "assets/games/Eaglercraft-Alpha-1.2.6-Offline.html",
    "assets/games/Eaglercraft-Beta-1.3-Offline.html",
    "assets/games/Eaglercraft-Beta-1.7.3-Offline.html",
    "assets/games/Eaglercraft1.12.html",
    "assets/games/EaglercraftL_1.9_v0_7_0_Offline_Signed.html",
    "assets/games/EaglercraftX 1.8.8(u29).html",
    "assets/games/EaglercraftZ_1.11.2.html",
    "assets/games/Minceraft-I-NotMine_V6.html",
    "assets/games/Shadow_Client.html",
    "assets/games/Tuff_Client_Offline_WASM.html",
    "assets/games/clbasketbros.html",
    "assets/games/clcatmariogood.html",
    "assets/games/clescaperoad-2.html",
    "assets/games/clgdsubzero.html",
    "assets/games/clgeometrydashscratch.html",
    "assets/games/clpinkbike.html",
    "assets/games/clragdollrunners.html",
    "assets/games/clwaverun.html",
    "assets/games/eaglercraft.1.5.2.html",
    "assets/games/ugs/eagler/alpha-1-2-6-offline.html",
    "assets/games/ugs/eagler/beta-1-3-offline.html",
    "assets/games/ugs/eagler/eagler-modpack-wasm-gc-offline-2.html",
    "assets/games/ugs/eagler/eagler-modpack-wasm-gc-offline-3.html",
    "assets/games/ugs/eagler/eagler-modpack-wasm-gc-offline-4.html",
    "assets/games/ugs/eagler/eagler-modpack-wasm-gc-offline-5.html",
    "assets/games/ugs/eagler/eagler-modpack-wasm-gc-offline.html",
    "assets/games/ugs/eagler/eaglercraft-1-16-5-wasm-gc.html",
    "assets/games/ugs/eagler/eaglercraft-26-2-single-a-07-aaa-7656796892.html",
    "assets/games/ugs/eagler/eaglercraftl-1-9.html",
    "assets/games/ugs/eagler/eaglercraftx-1-11-2.html",
    "assets/games/ugs/eagler/eaglercraftx-1-20-6-wasm-gc.html",
    "assets/games/ugs/eagler/eaglercraftx-1-8-2.html",
    "assets/games/ugs/eagler/eaglercraftx-1-8-wasm-gc.html",
    "assets/games/ugs/eagler/eaglercraftx-1-8.html",
    "assets/games/ugs/eagler/my-drive-google-drive.html",
    "assets/games/ugs/html5/deltarune-a-different-snowgrave.html",
    "assets/games/ugs/html5/draw-a-perfect-circle.html",
    "assets/games/ugs/html5/hill-climb-racing-2-tweaked-and-optimized-v2-9.html",
    "assets/games/ugs/html5/minm-v6-richi2.html",
    "assets/games/ugs/html5/scampton-the-great-fight-recreate.html",
    "assets/games/ugs/html5/uno-show-apos-em-no-mercy.html"
]);

/**
 * El lloc és el de sempre o és una còpia local?
 *
 * A l'app d'escriptori i al servidor local els fitxers són al disc: és
 * més ràpid i funciona sense xarxa. Al lloc publicat, en canvi, els
 * jocs grossos i els vídeos no hi són i cal buscar-los al repositori.
 *
 * @returns {boolean}
 */
export function isLocalHost() {
    if (typeof location === 'undefined' || !location.hostname) return false;
    return /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
}

/**
 * El joc es serveix des del repositori?
 *
 * @param {string} src ruta local del joc
 * @returns {boolean}
 */
export function isRemoteGame(src) {
    return typeof src === 'string' && REMOTE_GAMES.has(src);
}

/**
 * L'adreça del fitxer al repositori.
 *
 * @param {string} path ruta dins el repositori
 * @returns {string}
 */
export function rawUrl(path) {
    return RAW_BASE + String(path).split('/').map(encodeURIComponent).join('/');
}

/**
 * L'adreça del carregador per a un joc remot.
 *
 * @param {string} src ruta local del joc
 * @returns {string}
 */
export function loaderUrl(src) {
    const path = String(src).split('/').map(encodeURIComponent).join('/');
    return `${LOADER_PATH}?p=${path}`;
}

/**
 * El vídeo es serveix des del repositori?
 *
 * @param {string} src ruta local del vídeo
 * @returns {boolean}
 */
export function isRemoteVideo(src) {
    return typeof src === 'string' && src.startsWith(REMOTE_VIDEO_DIR);
}
