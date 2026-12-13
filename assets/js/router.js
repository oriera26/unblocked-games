/**
 * router.js · quina vista es mostra i com s'hi arriba.
 *
 * L'aplicació té quatre vistes: arcade, stats, social i 404. Abans el
 * canvi es feia amb una funció global i la vista es triava de dues maneres
 * diferents segons qui ho demanés, de manera que l'estat es desincronitzava
 * fàcilment. Aquí hi ha un únic `go()`, i tothom hi passa per ell.
 */

import { VIEW_TRANSITION_MS } from './config.js';

export const VIEWS = ['arcade', 'stats', 'social'];

/** La vista que hi ha visible ara mateix. */
let current = 'arcade';

/** Hi ha una transició en marxa? Ignora els clics que hi arriben. */
let animating = false;

function viewEl(id) {
    return document.getElementById(`view-${id}`);
}

/** Les vistes que mostren el selector de categories. */
function showsCategories(id) {
    return id === 'arcade' || id === '404';
}

function markNav(id) {
    for (const link of document.querySelectorAll('.nav-link')) {
        link.classList.toggle('active', link.dataset.view === id);
    }
    /* La barra de pestanyes del mòbil té els seus propis botons: han
       de saber també quina vista és l'activa. */
    for (const tab of document.querySelectorAll('.tab-item[data-view]')) {
        const active = tab.dataset.view === id;
        tab.classList.toggle('is-active', active);
        if (active) tab.setAttribute('aria-current', 'page');
        else tab.removeAttribute('aria-current');
    }
    moveNavPill();
}

/**
 * Col·loca el fons blau sota la pestanya activa.
 *
 * Depèn de les mides reals dels elements, així que s'ha de cridar amb
 * maquetat fet; el moviment el fa la transició CSS del fons.
 *
 * Al mòbil, la píldola viu dins del menú desplegable: quan el menú
 * és tancat no té mida, i llavors no es toca el fons (es conserva
 * la darrera posició bona). El menú el torna a col·locar quan s'obre.
 */
export function moveNavPill() {
    const active = document.querySelector('.nav-link.active');
    const bg = document.getElementById('activeTab');
    if (!active || !bg) return;

    /* Sense mida no hi ha res a col·locar: això passa quan la píldola
       està amagada (menú del mòbil tancat). */
    if (!active.offsetWidth) return;

    bg.style.width = `${active.offsetWidth}px`;
    bg.style.left = `${active.offsetLeft}px`;
    // Ara que té la mida de debò es pot ensenyar (el CSS el té
    // amagat perquè, sense col·locar, era un filet blau de 2px).
    bg.classList.add('is-placed');
}

function showCategoriesBar(visible) {
    const bar = document.getElementById('categoryContainer');
    /* Una classe i no un `style` en línia: al mòbil la tira de
       categories no es veu (els filtres viuen dins del full lateral)
       i un `display: block` en línia guanyaria el CSS del mòbil. */
    bar?.classList.toggle('is-off', !visible);
}

/**
 * Vés a una vista. Retorna cert si s'ha canviat.
 *
 * @param {string} id
 * @param {{animate?: boolean, direction?: 'forward'|'back', onArrive?: (id: string) => void}} [options]
 */
export function go(id, options = {}) {
    const { animate = true, direction = 'forward', onArrive } = options;

    if (!viewEl(id)) {
        console.warn(`[ula] vista desconeguda: ${id}`);
        return false;
    }
    if (id === current) {
        onArrive?.(id);
        return false;
    }

    // El 404 no té link al nav; hi posem l'arcade, que és on tornarem.
    markNav(showsCategories(id) ? 'arcade' : id);
    showCategoriesBar(showsCategories(id));

    const from = viewEl(current);
    const to = viewEl(id);

    if (!animate) {
        for (const view of document.querySelectorAll('.view')) view.classList.remove('active');
        // L'estil inline no pot quedar-se atrapat d'una vista a una altra:
        // `display: none` inline guanyaria `.view.active { display: block }`
        // i la vista activa no es veuria (l'error de "la llista desapareix").
        to.style.display = '';
        to.classList.add('active');
        current = id;
        writeUrl(id);
        onArrive?.(id);
        return true;
    }

    if (animating) return false;
    animating = true;

    // El CSS ho defineix així: slideFromRight entra per la dreta i
    // slideToLeft surt per l'esquerra. Avançar és, doncs, empènyer el
    // contingut nou des de la dreta mentre el vell surt per l'esquerra;
    // retrocedir és el revés.
    const forward = direction === 'forward';
    const outClass = forward ? 'animate-out-left' : 'animate-out-right';
    const inClass = forward ? 'animate-in-right' : 'animate-in-left';

    from?.classList.remove('active');
    from?.classList.add(outClass);
    // Idem que en el cas sense animació: netegem qualsevol `display: none`
    // inline pendent abans d'activar-la.
    to.style.display = '';
    to.classList.add('active', inClass);

    setTimeout(() => {
        // En sortir no cal amagar `from` a mà: `.view` ja té `display: none`
        // de base i a més li llevem `active` i la classe d'animació. Posar-hi
        // un `display: none` inline era el que trencava la tornada.
        from?.classList.remove(outClass);
        to.classList.remove(inClass);
        animating = false;
        current = id;
        writeUrl(id);
        onArrive?.(id);
    }, VIEW_TRANSITION_MS);

    return true;
}

/**
 * Escriu la vista a la barra d'adreces.
 *
 * El manifest.json anuncia dos accesos directes, `/?view=arcade` i
 * `/?view=stats`, però res llegia el paràmetre: obrir-los sempre mostrava
 * l'arcade. Ara l'estat es reflecteix a l'URL amb `replaceState`, de
 * manera que el botó enrere no acumula un històric de pantalles que
 * l'usuari no ha navegat de debò.
 */
function writeUrl(id) {
    const url = new URL(window.location.href);
    if (id === 'arcade') url.searchParams.delete('view');
    else url.searchParams.set('view', id);

    try {
        history.replaceState({ view: id }, '', url);
    } catch {
        // Algunes finestres (sandbox, alguns WebView d'Electron amb
        // file://) no permeten history. No és motiu per aturar res.
    }
}

/** L'id demanat a l'URL, si n'hi ha un de vàlid. */
export function viewFromUrl() {
    const requested = new URL(window.location.href).searchParams.get('view');
    return VIEWS.includes(requested) ? requested : 'arcade';
}

export function currentView() {
    return current;
}

/**
 * Enganxa el routing a la interfície.
 *
 * @param {{ onArrive?: (id: string) => void }} hooks
 */
export function startRouter({ onArrive } = {}) {
    // El logo torna sempre a l'arcade.
    document.querySelector('.logo')?.addEventListener('click', () => {
        go('arcade', { direction: 'back', onArrive });
    });

    for (const link of document.querySelectorAll('.nav-link')) {
        link.addEventListener('click', () => {
            // Avançar és anar de l'arcade a les estadístiques; des de les
            // estadístiques qualsevol altra cosa és retrocedir.
            const forward = current === 'arcade';
            go(link.dataset.view, { direction: forward ? 'forward' : 'back', onArrive });
        });
    }

    /* La barra de pestanyes del mòbil: el mateix routing, però amb
       els seus botons (amb icona i amb la foto de perfil). */
    for (const tab of document.querySelectorAll('.tab-item[data-view]')) {
        tab.addEventListener('click', () => {
            const forward = current === 'arcade';
            go(tab.dataset.view, { direction: forward ? 'forward' : 'back', onArrive });
        });
    }

    // L'enllaç profund pot arribar en qualsevol moment.
    window.addEventListener('popstate', () => {
        go(viewFromUrl(), { animate: false, onArrive });
    });

    // El fons lliscant de la pestanya activa necessita mides reals: es
    // col·loca un cop maquetat i, a partir d'aquí, qualsevol canvi
    // d'amplada —idioma, zoom, tipografia— el torna a situar. El rAF
    // evita llegir mides dins del propi callback de l'observer.
    requestAnimationFrame(moveNavPill);
    window.addEventListener('resize', moveNavPill);

    const center = document.querySelector('.nav-center');
    if (center && typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => requestAnimationFrame(moveNavPill));
        ro.observe(center);
        /* Al mòbil la píldora ocupa tota l'amplada del desplegable: el
           seu contenidor no canvia de mida, però el text de les
           pestanyes sí que pot canviar (amb l'idioma, o quan la font
           carrega tard i el text es torna a dibuixar amb les mides
           bones). Es observen les pestanyes per saber quan s'ha de
           tornar a col·locar el fons blau. */
        for (const link of center.querySelectorAll('.nav-link')) ro.observe(link);
    }

    /* La font del nav pot arribar després de la primera pintada: les
       pestanyes canvien de mida i el fons blau es queda a l'antic
       lloc. */
    if (document.fonts?.ready) {
        document.fonts.ready.then(() => requestAnimationFrame(moveNavPill));
    }

    return viewFromUrl();
}