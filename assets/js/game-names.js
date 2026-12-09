/**
 * game-names.js · els noms dels jocs, nets.
 *
 * Els títols que venen del catàleg de Poki duen entitats HTML
 * (`'` per l'apòstrof, `&` per l'ampersand) perquè el lloc
 * on es van extreure els escrivia dins d'un atribut HTML. Aquí es
 * descodifiquen un sol cop, en carregar el catàleg, perquè a la
 * targeta, al cercador i a l'historial es llegeixin bé.
 */

/** Les entitats que apareixen als títols de Poki. */
const NAMED = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' '
};

/**
 * Descodifica les entitats HTML d'un text.
 *
 * Les entitats que no es coneixen es deixen com estan: no es pot
 * saber què volien dir i, com que el text s'escriu amb `textContent`,
 * no hi ha cap risc d'injectar codi.
 *
 * @param {string} text
 * @returns {string}
 */
export function decodeEntities(text) {
    if (typeof text !== 'string' || !text.includes('&')) return text;
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity) => {
        if (entity[0] === '#') {
            const code = entity[1] === 'x' || entity[1] === 'X'
                ? parseInt(entity.slice(2), 16)
                : parseInt(entity.slice(1), 10);
            if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return whole;
            try {
                return String.fromCodePoint(code);
            } catch {
                return whole;
            }
        }
        return NAMED[entity.toLowerCase()] ?? whole;
    });
}
