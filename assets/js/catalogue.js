/**
 * catalogue.js · el catàleg, ja net i en ordre de mostrar.
 *
 * Aquest mòdul és el lloc on es decideix què es veu i en quin ordre.
 * Abans ho feia tot `main.js`; ara viu aquí perquè el.catàleg també el
 * necessiten les eines del repositori (els llots de portades i vídeos,
 * per exemple), que han de treure exactament el mateix ordre que es
 * mostra a la pantalla.
 *
 * Dues operacions, i només dues:
 *
 *   1. Es neten els títols (els de Poki duen entitats HTML) i es
 *      resolen les entrades que comparteixen el mateix fitxer.
 *   2. Es posa en ordre: **els jocs fixats van al principi i els jocs
 *      de Poki van al final**.
 */

/**
 * Els títols que venen de Poki duen entitats HTML (`'`, `&`); es
 * descodifiquen aquí, un sol cop, perquè a la targeta i al cercador
 * es llegeixin bé.
 */
import { decodeEntities } from './game-names.js';
import { gameSrc } from './game-path.js';
import { isPokiGame } from './poki-status.js';

/**
 * Construeix el llistat del catàleg.
 *
 * Si dues entrades comparteixen el mateix fitxer (perquè el joc de
 * Poki i la seva còpia local són el mateix joc), només en queda una:
 * la de Poki, que és la que té la portada i el vídeo de l'original.
 * Dos jocs de Poki que comparteixen fitxer sí que es queden els dos:
 * al catàleg de Poki hi ha el mateix joc publicat més d'una vegada.
 *
 * @param {object[]} rawGames les entrades en brut (de `gameList.js`)
 * @returns {object[]} el llistat final, en ordre de mostrar
 */
export function buildCatalogue(rawGames) {
    const games = [];
    const byFile = new Map();

    for (const raw of rawGames) {
        const game = { ...raw, name: decodeEntities(raw.name) };
        const file = gameSrc(game);
        const current = byFile.get(file);

        if (!current) {
            byFile.set(file, game);
            games.push(game);
            continue;
        }

        if (isPokiGame(current.url) && isPokiGame(game.url)) {
            /* Dos jocs de Poki que comparteixen fitxer: es queden els dos,
               que tenen portada i vídeo propis. */
            games.push(game);
            continue;
        }

        /* Ja hi ha una entrada amb el mateix fitxer: es queda la de
           Poki, que és la que té portada i vídeo. */
        if (!current.video && game.video) {
            games[games.indexOf(current)] = game;
            byFile.set(file, game);
        }
    }

    return orderForDisplay(games);
}

/**
 * Els jocs que van al principi del llistat.
 *
 * Hi ha jocs que el lloc vol destacar per damunt de tot: són les còpies
 * locals que es juguen des del mateix origen (el mirror de Smash Karts i
 * el de My Perfect Hotel), que no depenen de cap servei extern i que el
 * jugador es troba de seguida en obrir el catàleg.
 *
 * Es fixen aquí, i no a `gameList.js`, que és un catàleg generat: la
 * llista de fixats és una decisió del lloc, no del contingut, i ha de
 * valer igual al web, a l'app d'escriptori i a les eines del
 * repositori (que construeixen el catàleg amb el mateix codi).
 */
export const PINNED_GAMES = [
    'crazygames-bid-boss/index.html',
    'smash-karts/index.html',
    'poki-my-perfect-hotel/index.html'
];

/**
 * Aquest joc va fixat al principi del llistat?
 *
 * @param {string} url l'url del catàleg
 * @returns {boolean}
 */
export function isPinned(url) {
    return typeof url === 'string' && PINNED_GAMES.includes(url);
}

/**
 * Els jocs fixats al davant, en l'ordre de la llista de fixats.
 *
 * @param {object[]} games
 * @returns {object[]}
 */
export function pinnedFirst(games) {
    const fixats = [];
    const altres = [];

    for (const game of games) {
        (isPinned(game.url) ? fixats : altres).push(game);
    }

    /* L'ordre dels fixats és el de `PINNED_GAMES`, no el que tenen al
       catàleg: la llista ha de ser la mateixa al web, a l'app i a les
       eines, encara que el catàleg es torni a generar. */
    fixats.sort((a, b) => PINNED_GAMES.indexOf(a.url) - PINNED_GAMES.indexOf(b.url));

    return [...fixats, ...altres];
}

/**
 * L'ordre en què es mostren els jocs.
 *
 * **Els jocs fixats van al principi, i els jocs de Poki van al final.**
 * El catàleg comença per la selecció (els jocs fixats, els de la casa,
 * els que tenen portada i vídeo propis, el paquet UGS) i acaba amb el
 * gran bloc de Poki. Dins de cada grup es manté l'ordre original, de
 * manera que ningú no canvia de lloc dins del seu grup.
 *
 * @param {object[]} games
 * @returns {object[]} una còpia ordenada
 */
export function orderForDisplay(games) {
    const altres = [];
    const poki = [];
    const fixats = [];

    for (const game of games) {
        if (isPinned(game.url)) fixats.push(game);
        else (isPokiGame(game.url) ? poki : altres).push(game);
    }

    /* L'ordre dels fixats és el de `PINNED_GAMES`, no el que tenen al
       catàleg: la llista ha de ser la mateixa al web, a l'app i a les
       eines, encara que el catàleg es torni a generar. */
    fixats.sort((a, b) => PINNED_GAMES.indexOf(a.url) - PINNED_GAMES.indexOf(b.url));

    return [...fixats, ...altres, ...poki];
}
