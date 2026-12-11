/**
 * boot-screen.js · la pantalla de càrrega (la negra amb el mando).
 *
 * Tape el lloc mentre l'aplicació arrenca: és el requadre de fons de
 * la graella (amb les portades desfocades a sota) i el que evita que
 * es vegi un catàleg a mitges.
 *
 * També serveix per al canvi d'aïllament: el recàrreg ha de ser
 * invisible, i la manera de fer-ho invisible és que la pantalla de
 * càrrega no marxi mai del tot. Per això no s'esborra del DOM quan
 * s'amaga: pot tornar a ensenyar-se quan cal recarregar en silenciós.
 */

/** La pantalla de càrrega, si encara hi és al DOM. */
function bootScreen() {
    return document.getElementById('bootScreen');
}

/**
 * Ensena la pantalla de càrrega.
 *
 * @param {boolean} instant sense esvaïment: el recàrreg ja fa de
 *   transició, i un esvaïment aquí seria una espera inútil
 */
export function showBootScreen(instant = false) {
    const boot = bootScreen();
    if (!boot) return;
    boot.classList.toggle('is-instant', instant);
    boot.classList.remove('is-hidden');
}

/** Amaga la pantalla de càrrega (amb el seu esvaïment de sempre). */
export function hideBootScreen() {
    const boot = bootScreen();
    if (!boot) return;
    boot.classList.remove('is-instant');
    boot.classList.add('is-hidden');
}
