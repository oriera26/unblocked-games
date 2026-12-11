/**
 * device.js · què dispositiu hi ha al davant.
 *
 * Una sola pregunta, la mateixa a tots els llocs: «és un telèfon o una
 * tauleta, o és un equip amb ratí?». La resposta **no** es pot donar
 * només amb `(pointer: coarse)`: un portàtil amb pantalla tàctil també
 * la compleix quan l'usuari hi toca, i aleshores l'usuari d'ordinador
 * rebrà avisos de mòbil sense cap motiu.
 *
 * El que distingeix un mòbil d'un portàtil tàctil és la **plataforma**:
 * el navegador sap si el dispositiu és Android o un iPhone, i ho diu
 * sense que l'usuari hagi tocat res. El punter només serveix per a
 * saber si es pot fer hover o arrossegar (al menú lateral).
 */

/** L'app d'escriptori té finestra, teclat i ratí: mai és un mòbil. */
function isDesktopApp() {
    return Boolean(window.ulaDesktop);
}

/**
 * El dispositiu és un telèfon o una tauleta?
 *
 * Es mira la plataforma, no el punter:
 *
 *   - **Android i iOS/iPadOS**: el nom apareix a l'user agent i no hi ha
 *     manera d'equivocar-se. A l'iPadOS 13 en mode «escriptori» l'user
 *     agent diu «Macintosh», però el dispositiu té punter tàctil de debò.
 *   - **User-Agent Client Hints** (Chrome, Edge, Opera): el navegador diu
 *     directament si el dispositiu és mòbil. En un portàtil amb pantalla
 *     tàctil diu que **no** ho és, encara que l'usuari estigui tocant.
 *   - **La resta** (Firefox a l'ordinador, qualsevol navegador de
 *     sobretaula): no és un mòbil.
 *
 * @returns {boolean}
 */
export function isMobileDevice() {
    if (isDesktopApp()) return false;

    const ua = navigator.userAgent || '';

    // Android (telèfon o tauleta) i iOS/iPadOS.
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;

    // iPadOS 13+ en mode «escriptori»: sembla un Mac, però es toca.
    if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1) return true;

    // Client Hints: la resposta del navegador, que és la que mana.
    const hints = navigator.userAgentData;
    if (hints && typeof hints.mobile === 'boolean') return hints.mobile;

    return false;
}
