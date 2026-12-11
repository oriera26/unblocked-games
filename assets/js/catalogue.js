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
 *   2. Es posa en ordre: **els jocs de Poki van al final**.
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
 * L'ordre en què es mostren els jocs.
 *
 * **Els jocs de Poki van al final del llistat.** El catàleg comença per
 * la resta: els jocs de la casa, els que tenen portada i vídeo propis,
 * els del paquet UGS... Dins de cada grup es manté l'ordre original, de
 * manera que ningú no canvia de lloc dins del seu grup.
 *
 * @param {object[]} games
 * @returns {object[]} una còpia ordenada
 */
export function orderForDisplay(games) {
    const altres = [];
    const poki = [];

    for (const game of games) {
        (isPokiGame(game.url) ? poki : altres).push(game);
    }

    return [...altres, ...poki];
}
