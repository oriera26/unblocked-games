/**
 * lqip.js · les rutes de la portada i les seves tres mides.
 *
 * Script clàssic: s'adjunta a `window` (no és un mòdul ES) i el
 * mòdul `ui.js` el recull en arrencar.
 *
 * De cada portada hi ha tres versions:
 *
 *   - `full`: la imatge de debò (400 px).
 *   - `small`: la mateixa imatge en 140 px. És la que es veu
 *     desfocada mentre la gran arriba.
 *   - `lqip`: un|text minuscule que va al fons del requadre (el CSS
 *     el posa), perquè mai no quedi un forat negre.
 */

window.HERO_SIZES = '(min-width: 1600px) 800px, 100vw';

window.getImageUrls = function (gameImage) {
    if (!gameImage || typeof gameImage !== 'string') return null;
    const normalized = gameImage.replace(/\\/g, '/');
    if (!normalized.startsWith('assets/images/')) return null;
    const base = normalized
        .replace('assets/images/', '')
        .replace(/\.[^.]+$/, '');
    return {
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
        full:  normalized,
        small: `assets/images/${base}-140.webp`,
        lqip:  `../images/lqip/${base}.webp`,
        sizes: '(min-width: 1600px) 400px, (max-width: 640px) 50vw, 140px'
    };
};
