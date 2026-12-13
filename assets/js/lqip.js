/**
 * lqip.js · les rutes de la portada i les seves dues mides.
 *
 * Script clàssic: s'adjunta a `window` (no és un mòdul ES) i el
 * mòdul `ui.js` el recull en arrencar.
 *
 * De cada portada hi ha dues versions, totes dues al mateix
 * repositori (cap servei extern):
 *
 *   - `full`: la portada optimitzada, 150×150 en webp i d'entre 7 i
 *     12 KB. És la que es veu a la targeta. La genera
 *     `tools/make-covers.mjs`.
 *   - `lqip`: un|text minuscule (16×16, de com a màxim 250 B) que va
 *     al fons del requadre (el CSS el posa), perquè mai no quedi un
 *     forat buit. El *placeholder* no se substitueix per la portada
 *     fins que aquesta ha carregat.
 *
 * La portada de 400 px (la font) no es publica: al lloc hi va la
 * versió optimitzada de 150 px, que és la que es veu a la targeta.
 */

window.HERO_SIZES = '(min-width: 1600px) 800px, 100vw';

window.getImageUrls = function (gameImage) {
    if (!gameImage || typeof gameImage !== 'string') return null;
    const normalized = gameImage.replace(/\\/g, '/');
    if (!normalized.startsWith('assets/images/')) return null;
    const base = normalized
        .replace('assets/images/', '')
        .replace(/\.[^.]+$/, '');

    /* Rutes relatives, no absolutes: el lloc viu al subdirectori
       `/unblocked-games/` de GitHub Pages i allà `/assets/...` no
       existeix. Les absolutes feien fallar la primera petició de
       cada portada i l'haverien de refer amb la reserva.

       El LQIP és diferent: s'usa dins d'una variable CSS, i les
       URL d'una variable es resolen contra el full d'estil que les
       fa servir (`assets/css/lqip.css`), no contra el document. Per
       això va amb `../`: des d'`assets/css/` arriba a
       `assets/images/lqip/`, tant al servidor local com a GitHub
       Pages. */
    const full = `assets/images/${base}-150.webp`;
    return {
        full,
        /* La versió petita és la mateixa que la gran: la portada
           optimitzada ja és prou petita per anar sola, i carregar-la
           dues vegades seria wastejar un paquet. */
        small: full,
        lqip: `../images/lqip/${base}.webp`,
        sizes: '(min-width: 1600px) 400px, (max-width: 640px) 50vw, 150px'
    };
};
