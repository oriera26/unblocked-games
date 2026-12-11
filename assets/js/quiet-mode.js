/**
 * quiet-mode.js · el canvi d'aïllament, en silenciós.
 *
 * Quan un joc obliga el catàleg a canviar d'aïllament, cal recarregar
 * la pàgina: les capçaleres que ho decideixen (`Cross-Origin-
 * Embedder-Policy`) només es poden posar en una càrrega nova. El
 * recàrreg, però, es pot fer en silenciós: en lloc del catàleg,
 * l'usuari ha de veure la pantalla de càrrega, i quan el joc s'obre ha
 * de trobar el catàleg on l'havia deixat (la mateixa categoria, la
 * mateixa cerca i la mateixa posició a la llista).
 *
 * Aquest mòdul guarda la marca (a `sessionStorage`, que sobreviu al
 * recàrreg però no a la finestra) i l'estat del catàleg.
 */

/** Marca: el recàrreg ve d'un canvi d'aïllament. */
const FLAG = 'ula:recarga';

/** Marca: l'estat del catàleg que es vol conservar. */
const STATE_FLAG = 'ula:estat';

/**
 * El recàrreg actual és silenciós?
 *
 * Fan falta les dues coses: la marca (que diu que hi ha hagut un canvi
 * d'aïllament) i el joc a l'URL (que diu què s'ha d'obrir). Si no hi
 * ha joc a l'URL —l'usuari ha recarregat la pàgina a mà, o ha fet
 * enrere— la marca es deixa de costat: el catàleg ha de sortir normal.
 *
 * @returns {boolean}
 */
export function isQuietReload() {
    try {
        if (sessionStorage.getItem(FLAG) !== '1') return false;
        return new URLSearchParams(window.location.search).has('open');
    } catch {
        return false;
    }
}

/**
 * Marca el recàrreg com a silenciós i hi desa l'estat del catàleg.
 *
 * @param {object} state el que es vol conservar (categoria, cerca,
 *   desplaçament...)
 */
export function startQuietReload(state) {
    try {
        sessionStorage.setItem(FLAG, '1');
        sessionStorage.setItem(STATE_FLAG, JSON.stringify(state || {}));
    } catch {
        // Sense sessionStorage no es pot recordar res: el recàrreg es
        // fa igual, només que el catàleg no recuperarà el seu estat.
    }
}

/** Esborra la marca i l'estat: el recàrreg ja s'ha fet. */
export function endQuietReload() {
    try {
        sessionStorage.removeItem(FLAG);
        sessionStorage.removeItem(STATE_FLAG);
    } catch {
        // Sense sessionStorage no hi ha res a esborrar.
    }
}

/**
 * L'estat del catàleg que es volia conservar.
 *
 * @returns {object|null}
 */
export function readQuietState() {
    try {
        const raw = sessionStorage.getItem(STATE_FLAG);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}
