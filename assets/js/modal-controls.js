/**
 * modal-controls.js · els botons del modal, només quan es mou el cursor.
 *
 * El menú (⋮), la pantalla completa i el tancar viuen a dalt del joc, però
 * tapen el joc i, quan hi jugues, no serveixen per a res. Tenen sentit
 * només quan l'usuari està movent el ratí.
 *
 * Hi ha tres regles, i les tres són perquè els botons no molestin:
 *
 *   1. **Només el ratí.** Les tecles no mostren res: en un joc, una
 *      fletxa és una ordre de joc, no un intent de veure els botons.
 *   2. **No el ratí del joc.** Quan un joc agafa el cursor (*pointer
 *      lock*), el ratí ja no és de l'usuari: moure'l és moure la càmera.
 *      Aleshores els botons han d'estar amagats.
 *   3. **Es tornen a amagar.** Passats uns segons sense moure el cursor,
 *      els botons desapareixen.
 *
 * Una dificultat: el joc viu dins d'un iframe i els esdeveniments de
 * ratí **no** travessen la vora. Per això, quan el joc és del mateix
 * origen (tots els locals) s'escolta també dins del requadre; quan ve
 * d'un altre origen, es detecta el pas del cursor per la vora.
 */

/** Segons de quietud que s'aguanten abans que els botons s'amaguin. */
const IDLE_MS = 2500;

/** La classe que amaga els botons (la posa el CSS). */
const CLASS_HIDDEN = 'controls-hidden';

/** Cada quant es revisa si el joc dins del requadre és un de nou. */
const REVISIO_MS = 1000;

let hideTimer = null;
let frameWin = null;
let frameDoc = null;
let frameHandler = null;
let revisioTimer = null;
let started = false;

function byId(id) {
    return document.getElementById(id);
}

function modal() {
    return byId('gameModal');
}

function content() {
    return modal()?.querySelector('.modal-content') ?? null;
}

/** El panell del menú (volum, zoom, favorit...) està obert? */
function menuOpen() {
    const panel = byId('gameMenuPanel');
    return Boolean(panel) && !panel.hidden;
}

/**
 * Es pot amagar els botons?
 *
 * Només en dispositius amb ratí de debò. En un telèfon no hi ha cursor
 * que es pugui moure: si els botons s'amaguessin, no hi hauria manera de
 * tancar el joc.
 */
function canAutoHide() {
    try {
        return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    } catch {
        return false;
    }
}

/** Programa l'amagada dels botons d'aquí a uns segons. */
function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = null;
    if (!canAutoHide()) return;
    hideTimer = setTimeout(hide, IDLE_MS);
}

/** Enseña els botons i torna a armar l'amagada. */
function show() {
    const box = content();
    if (!box) return;
    box.classList.remove(CLASS_HIDDEN);
    scheduleHide();
}

/** Amaga els botons, si no hi ha res obert que s'ha de poder llegir. */
function hide() {
    clearTimeout(hideTimer);
    hideTimer = null;
    const box = content();
    if (!box) return;
    // El panell del menú obert no s'amaga: la gent l'ha de poder llegir.
    if (menuOpen()) return;
    box.classList.add(CLASS_HIDDEN);
}

/**
 * El cursor s'ha mogut de debò?
 *
 * `movementX` i `movementY` són el desplaçament real del punter. Si tots
 * dos són zero, el cursor no s'ha mogut: hi ha `mousemove` sense
 * moviment (en moure la finestra, per exemple) i no han de comptar.
 */
function realMovement(event) {
    if (typeof event.movementX === 'number' && event.movementX === 0 && event.movementY === 0) {
        return false;
    }
    return true;
}

/** Comprova si el ratí està agafat pel navegador o pel joc. */
function cursorCaptured(win) {
    if (document.pointerLockElement) return true;
    try {
        if (win?.document?.pointerLockElement) return true;
    } catch {
        // El joc és d'un altre origen: no hi podem mirar.
    }
    return false;
}

/** Moviment del cursor: es mostren els botons. */
function onMove(event, win) {
    if (!realMovement(event)) return;
    if (cursorCaptured(win)) return;
    if (!modal()?.classList.contains('active')) return;
    show();
}

/** Moviment del cursor dins del requadre del joc (si és del mateix origen). */
function onFrameMove(event) {
    onMove(event, frameWin);
}

/**
 * El cursor ha sortit del requadre cap al marc del modal.
 *
 * Quan el joc és d'un altre origen, els esdeveniments de ratí de dins no
 * arriben al document. Sortir del requadre és l'única pista que hi ha
 * que el cursor s'ha mogut.
 */
function onFrameOut() {
    if (!modal()?.classList.contains('active')) return;
    show();
}

/**
 * Escolta dins del requadre del joc.
 *
 * Només es pot si el joc és del mateix origen: en un requadre d'un altre
 * origen, el navegador no deixa ni registrar-hi un listener.
 *
 * Es torna a cridar quan el joc canvia: el document nou té una finestra
 * nova, i els listeners de la vella no hi serveixen.
 */
function attachFrame() {
    const iframe = byId('gameIframe');
    if (!iframe) return;

    let win = null;
    let doc = null;
    try {
        win = iframe.contentWindow;
        if (!win || typeof win.addEventListener !== 'function') return;
        doc = win.document;
    } catch {
        // El joc és d'un altre origen: no hi podem entrar.
        return;
    }

    // És el mateix document que ja teníem escoltat: res a fer.
    if (doc && doc === frameDoc) return;

    // El joc anterior ja no hi és: es treu el listener vell.
    if (frameWin && frameHandler) {
        try {
            frameWin.removeEventListener('mousemove', frameHandler, true);
        } catch {
            // El requadre ja no existeix: res a fer.
        }
    }

    frameWin = win;
    frameDoc = doc;
    frameHandler = onFrameMove;
    win.addEventListener('mousemove', frameHandler, true);

    // Si el joc agafa el cursor, els botons s'amaguen de seguida.
    // L'esdeveniment es llança al document del joc, però en fase de
    // captura passa pel requadre.
    win.addEventListener(
        'pointerlockchange',
        () => {
            try {
                if (win.document?.pointerLockElement) hide();
            } catch {
                // El joc és d'un altre origen: no hi podem mirar.
            }
        },
        true
    );
}

/**
 * Els botons del modal només apareixen quan es mou el cursor.
 *
 * S'ha de cridar una sola vegada, en arrencar la pàgina.
 */
export function initModalControls() {
    if (started) return;
    started = true;

    if (!modal()) return;

    // El cursor de la pàgina: el del marc del modal i el del fons.
    document.addEventListener('mousemove', (event) => onMove(event, null), { passive: true });

    // Si un joc agafa el cursor, els botons s'amaguen de seguida.
    document.addEventListener('pointerlockchange', () => {
        if (document.pointerLockElement) hide();
    });

    const iframe = byId('gameIframe');
    if (iframe) {
        iframe.addEventListener('load', attachFrame);
        iframe.addEventListener('mouseout', onFrameOut);
        attachFrame();
    }

    // En obrir-se el modal, els botons es veuen un moment: l'usuari
    // acaba de moure el ratí per triar el joc. Només en la transició:
    // altres canvis de classe del modal (l'aïllament, per exemple) no
    // han de fer saltar els botons.
    let modalWasActive = modal().classList.contains('active');
    new MutationObserver(() => {
        const active = modal().classList.contains('active');
        if (active === modalWasActive) return;
        modalWasActive = active;
        if (active) {
            show();
            // Mentre el modal és obert es revisa si el joc del requadre és
            // un de nou: l'esdeveniment `load` pot arribar tard, i fins
            // llavors el ratí dins del joc no es veu.
            clearInterval(revisioTimer);
            revisioTimer = setInterval(attachFrame, REVISIO_MS);
        } else {
            clearInterval(revisioTimer);
            revisioTimer = null;
            hide();
        }
    }).observe(modal(), { attributes: true, attributeFilter: ['class'] });

    // El panell del menú: mentre està obert no s'amaga res, i quan es
    // tanca els botons tornen a amagar-se amb el temps normal.
    const panel = byId('gameMenuPanel');
    if (panel) {
        new MutationObserver(() => {
            if (menuOpen()) show();
            else scheduleHide();
        }).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
    }
}
