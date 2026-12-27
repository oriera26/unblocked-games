import { siteUrl } from './site-root.js';

/**
 * game-availability.js · sap si un joc es pot jugar de veritat.
 *
 * Els jocs de Poki encara no es publiquen: només van al repositori el
 * codi i les imatges. En obrir-ne un, el servidor respon 404 i el
 * jugador es quedaria amb un requadre trencat o amb la pàgina
 * d'error del servidor.
 *
 * Abans d'obrir un joc es fa una petició HEAD a la seva adreça:
 *
 *   - Si el fitxer hi és (200), el joc s'obre com sempre. En local
 *     passa perquè els jocs són al disc; al lloc publicat, quan es
 *     publiquin.
 *   - Si no hi és (404), es mostra l'avís «Aquest joc encara no està
 *     disponible» i no es carrega res.
 *
 * El resultat es recorda per adreça: un joc no es torna a preguntar
 * dues vegades. I el que es recorda no hi és mai «sí que hi és» per
 * error: si el servidor no contesta (sense xarxa), el joc s'obre i
 * que el reproductor decideixi què fer.
 */

/** Les adrecies que ja s'han comprovat: adreça → hi és o no. */
const checked = new Map();

/**
 * Hi ha el joc al servidor?
 *
 * @param {string} src adreça del joc dins del lloc
 * @returns {Promise<boolean>} true si el joc es pot obrir
 */
export async function isAvailable(src) {
    if (!src) return true;

    const known = checked.get(src);
    if (known !== undefined) return known;

    let ok;
    try {
        const res = await fetch(siteUrl(src), { method: 'HEAD', cache: 'no-store' });
        ok = res.ok;
    } catch {
        /* Sense xarxa no es pot saber. No es bloqueja el joc: potser
           el service worker el té a la memòria cau i sí que funciona. */
        ok = true;
    }

    checked.set(src, ok);
    return ok;
}
