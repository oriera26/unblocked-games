/**
 * site-root.js · compto el lloc des de qualsevol pàgina del repositori.
 *
 * Aquest mòdul no fa cap petició: només decideix l'URL del repositori.
 * Els mòduls compartits el fan servir per construir referències relatives
 * des de `assets/mobile/` sense canviar el comportament de la pàgina
 * principal, que ja resol les rutes des d'arrel.
 */

export const SITE_ROOT = new URL('../../', import.meta.url).href;

/**
 * Converteix una ruta relativa del repositori en una URL absoluta.
 *
 * Les URLs absolutes (http/https, `protocol-relative` i coordenades
 * com `about:blank`) es deixen tal qual: són el que diuen.
 *
 * @param {string} path
 * @returns {string}
 */
export function siteUrl(path) {
    if (!path || typeof path !== 'string') return path;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) return path;
    return new URL(path, SITE_ROOT).href;
}
