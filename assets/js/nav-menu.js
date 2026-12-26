/* nav-menu.js · el menú del nav en mòbil.
 *
 * A ≤640px el nav es redueix al logotip i al botó de tres línies, a
 * dalt de la pantalla. En tocar-lo s'obre un full LATERAL a la dreta,
 * a una capa molt alta, amb els filtres (les categories) i la resta
 * de botons (cerca, sincronització, tema i configuració).
 *
 * La configuració és un desplegable dins d'un altre: en prémer
 * «Configuració» el full sencer es converteix en la configuració, i
 * el botó de plegar (la fletxa del capdamunt) torna al menú anterior.
 *
 * El menú es tanca amb el mateix botó, amb el botó de tancar, amb un
 * clic al vel, amb un clic fora, amb Escape i en canviar de pestanya.
 * I en passar a una pantalla de més de 640px es tanca sol, perquè
 * allà el nav ja hi cab sencer i el menú no té sentit.
 *
 * La barra de pestanyes del fons (`.tab-bar`) és una altra cosa: la
 * navegació principal del mòbil, que no s'obre ni es tanca.
 */
import { moveNavPill } from './router.js';

/**
 * Tanca el desplegable de configuració, si hi és.
 *
 * Al mòbil el menú de configuració viu dins del desplegable del nav.
 * Si es deixés obert, en reobrir el desplegable la configuració
 * tornaria a sortir sola, que no és el que s'espera.
 *
 * @returns {void}
 */
function closeConfiguracio() {
    /* La llista d'idiomes és un tercer nivell: si es queda oberta
       dins d'una configuració tancada, en reobrir-la sortiria sola. */
    const lang = document.getElementById('langSelect');
    if (lang?.classList.contains('open')) {
        lang.classList.remove('open');
        document.getElementById('langTrigger')?.setAttribute('aria-expanded', 'false');
    }

    const menu = document.getElementById('settingsMenu');
    const button = document.getElementById('settingsBtn');
    if (!menu?.classList.contains('open')) return;
    menu.classList.remove('open');
    button?.classList.remove('active');
    button?.setAttribute('aria-expanded', 'false');
}

/**
 * Prepara el botó de menú.
 *
 * @returns {void}
 */
export function initNavMenu() {
    const nav = document.querySelector('nav');
    const burger = document.getElementById('navBurger');
    if (!nav || !burger) return;

    const obert = () => nav.classList.contains('menu-open');

    function close() {
        if (!obert()) return;
        nav.classList.remove('menu-open');
        burger.setAttribute('aria-expanded', 'false');
        closeConfiguracio();
    }

    function toggle() {
        const now = obert();
        nav.classList.toggle('menu-open', !now);
        burger.setAttribute('aria-expanded', String(!now));
        /* En obrir-se, el segment de pestanyes apareix: el fons blau
           sota la pestanya activa s'ha de tornar a col·locar, perquè
           fins llavors no tenia mida (era amagat). */
        if (!now) requestAnimationFrame(moveNavPill);
    }

    burger.addEventListener('click', toggle);

    /* L'acordió de categories del full lateral: les capçaleres només
       despleguen la llista de jocs (no tanquen el full), i cada joc que
       es pitja es llança i tanca el full per aquest esdeveniment (el
       llança `ui.js`). Així el dit pot navegar per categories sense
       perdre el full de vista. */
    document.addEventListener('ula:close-drawer', () => {
        setTimeout(close, 0);
    });

    /* El vel: tocar-lo tanca el full. */
    document.getElementById('sheetBackdrop')?.addEventListener('click', close);

    /* --- La configuració, un desplegable dins del desplegable ---
       Quan el panell de configuració s'obre, el desplegable del nav
       es converteix en la configuració (i no en el menú amb la
       configuració a sota). Es vigila la classe del panell: així
       funciona igual si s'obre des del botó, des d'un clic fora o
       amb la tecla Escape, sense haver-ho de saber des d'aquí. */
    const configMenu = document.getElementById('settingsMenu');
    const syncConfigView = () => {
        const open = Boolean(configMenu?.classList.contains('open'));
        nav.classList.toggle('config-open', open);
    };
    if (configMenu && typeof MutationObserver === 'function') {
        const observer = new MutationObserver(syncConfigView);
        observer.observe(configMenu, { attributes: true, attributeFilter: ['class'] });
    }

    /* El botó de plegar: torna al menú anterior. */
    document.getElementById('settingsFold')?.addEventListener('click', () => {
        closeConfiguracio();
        document.getElementById('settingsBtn')?.focus();
    });

    /* Un clic fora del nav tanca el menú. */
    document.addEventListener('click', (event) => {
        if (!obert()) return;
        if (!nav.contains(event.target)) close();
    });

    /* Escape tanca el menú. */
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && obert()) {
            close();
            burger.focus();
        }
    });

    /* En triar una pestanya, el menú es tanca: el canvi de vista és
       el que es volia, i deixar el menú obert taparia el catàleg.

       El tancament es fa en el torn següent (i no de seguida) perquè
       el router encara ha de llegir les mides de la pestanya activa
       per col·locar el segment blau: si el menú es tanqués abans, la
       píldola ja no tindria mida i el segment quedaria desplaçat. */
    for (const link of nav.querySelectorAll('.nav-link')) {
        link.addEventListener('click', () => setTimeout(close, 0));
    }

    /* En deixar el mòbil, el menú es tanca sol. */
    const ample = window.matchMedia('(min-width: 641px)');
    const alCanviar = () => { if (ample.matches) close(); };
    if (typeof ample.addEventListener === 'function') ample.addEventListener('change', alCanviar);
    else ample.addListener(alCanviar);
}

/**
 * Prepara la barra de pestanyes del fons (`.tab-bar`).
 *
 * Són les quatre pestanyes principals del mòbil: Jocs, Estadístiques,
 * Social i Perfil. Les tres primeres tenen el seu propi routing (el
 * mateix `go()` que les pestanyes de la barra d'escriptori); el perfil
 * obre el diàleg del compte, que és el que obria el botó del compte
 * del nav.
 *
 * @returns {void}
 */
export function initTabBar() {
    const bar = document.getElementById('tabBar');
    if (!bar) return;

    /* El perfil obre el mateix diàleg que el botó del compte. */
    const profile = document.getElementById('tabProfile');
    const account = document.getElementById('accountBtn');
    if (profile && account) {
        profile.addEventListener('click', () => account.click());
    } else if (profile && !account) {
        /* Sense configuració de Firebase no hi ha compte: la pestanya
           no té res a obrir, així que no es mostra. */
        profile.remove();
    }
}
