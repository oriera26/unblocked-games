/* grid-fit.js · el topall de la mida d'una targeta.
 *
 * La graella del catàleg és un `flex` (vegeu `layout.css`): la fila
 * que queda a meitat estira les seves targetes per omplir l'amplada,
 * i així no queden forats a la dreta. El problema d'això és que, si
 * queda una sola targeta (una cerca amb un resultat), s'estendria tota
 * l'amplada de la pantalla.
 *
 * Aquest mòdul calcula el topall: com a molt, quatre columnes. Ho
 * fa a partir de l'amplada real del contenidor, del mínim de la
 * targeta (`--card-min`) i de la separació (`gap`), i el deixa a la
 * variable `--card-max` de la graella.
 *
 * S'actualitza quan canvia l'amplada del contenidor (amb un
 * `ResizeObserver`) i quan canvia el mínim o la separació (que són
 * punts de talls del CSS).
 */

/** Quantes columnes pot ocupar, com a molt, una targeta. */
const MAX_COLUMNES = 4;

/**
 * El nombre de columnes que hi caben amb l'amplada donada.
 *
 * @param {number} ample amplada del contenidor
 * @param {number} minim amplada mínima d'una targeta
 * @param {number} gap separació entre targetes
 * @returns {number}
 */
function columnes(ample, minim, gap) {
    if (ample <= 0 || minim <= 0) return 1;
    return Math.max(1, Math.floor((ample + gap) / (minim + gap)));
}

/**
 * Calcula el topall i el deixa a la graella.
 *
 * @param {HTMLElement} grid
 */
function calcula(grid) {
    const ample = grid.clientWidth;
    if (!ample) return;

    const cs = getComputedStyle(grid);
    const gap = parseFloat(cs.columnGap) || 0;
    const minim = parseFloat(cs.getPropertyValue('--card-min')) || 140;

    const n = columnes(ample, minim, gap);
    /* L'amplada que té cada targeta quan la fila és plena. */
    const ampladaTargeta = (ample - (n - 1) * gap) / n;
    /* I el topall: com a molt, quatre columnes. */
    const topall = MAX_COLUMNES * ampladaTargeta;

    grid.style.setProperty('--card-max', `${Math.round(topall)}px`);
}

/**
 * Prepara el càlcul del topall.
 *
 * @returns {void}
 */
export function initGridFit() {
    const grid = document.getElementById('gameGrid');
    if (!grid) return;

    calcula(grid);

    /* L'amplada del contenidor canvia quan es redimensiona la finestra,
       quan es canvia de vista i quan el marge lateral apareix o
       desapareix (la barra de cerca del nav en mousa cap enrere). */
    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => calcula(grid));
        ro.observe(grid);
    } else {
        window.addEventListener('resize', () => calcula(grid));
    }

    /* Els punts de talls del CSS canvien `--card-min` i el `gap`:
       en canviar de mida de pantalla s'ha de tornar a calcular. */
    window.matchMedia('(min-width: 641px)').addEventListener('change', () => calcula(grid));
    window.matchMedia('(min-width: 1440px)').addEventListener('change', () => calcula(grid));
}
