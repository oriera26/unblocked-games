/**
 * update.js · manté el contingut del lloc al dia.
 *
 * Dues coses, amb la mateixa base:
 *
 *  - En entrar a la pàgina es llegeix `version.json` directament de la
 *    xarxa (mai de la memòria cau) i es compara amb la versió que té
 *    el service worker. Si no coincideixen, hi ha contingut nou: es
 *    netejen les caches versionades, es baixa el service worker nou i
 *    es torna a carregar la pàgina.
 *  - El botó «Actualitza» fa la mateixa comprovació, però a petició de
 *    qui el pitja, i avisa si ja hi era tot al dia.
 *
 * Per què una versió i no una data: `version.json` és un fitxer
 * petit que GitHub Pages serveix amb la data de publicació; quan es
 * puja una versió nova del catàleg, el fitxer canvia i tothom que
 * entra ho veu al moment.
 */

import { t } from './i18n.js';

/** `version.json` a l'arrel del lloc (serveix en l'arrel i en un subdirectori). */
const VERSION_URL = new URL('../../version.json', import.meta.url).href;

/** Espera abans de comprovar en entrar: no competeix amb la càrrega inicial. */
const AUTO_CHECK_DELAY = 4000;

/** Es crea un sol cop: el `controllerchange` pot arrive més d'una vegada. */
let reloading = false;
let toastTimer = null;

/* ================================================================
   Avisos
   ============================================================ */

/**
 * Un avís curt a la cantonada de la pantalla.
 *
 * El lloc no té cap sistema de toasts: el que hi ha (la campana de les
 * notificacions) és per als avisos socials i no té res a veure amb una
 * actualització del contingut.
 *
 * @param {string} text
 * @param {'info'|'ok'|'error'} kind
 */
export function showToast(text, kind = 'info') {
    if (!text) return;

    let toast = document.getElementById('ulaToast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'ulaToast';
        toast.className = 'ula-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        document.body.appendChild(toast);
    }

    toast.textContent = text;
    toast.dataset.kind = kind;
    toast.classList.add('show');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 4200);
}

/* ================================================================
   Versions
   ============================================================ */

/** La versió que hi ha a la xarxa ara mateix (mai des de la memòria cau). */
async function networkVersion() {
    const res = await fetch(VERSION_URL, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.version || null;
}

/** On es recorda la darrera versió vista (si no hi ha service worker). */
const STORED_VERSION = 'ula:content-version';

function storedVersion() {
    try {
        return localStorage.getItem(STORED_VERSION);
    } catch {
        return null;
    }
}

/**
 * Posa la versió que té el navegador al costat del botó.
 *
 * Al mòbil, el botó d'actualització és una fila del menú amb el nom
 * «Sincronitzar Versió» i la versió al costat: així es veu quina
 * versió s'està fent servir sense haver d'obrir res.
 *
 * @param {string} elementId
 * @returns {void}
 */
export function initVersionBadge(elementId = 'updateVersion') {
    const el = document.getElementById(elementId);
    if (!el) return;

    const paint = (version) => {
        if (!version) return;
        /* `ula-v1.29.0` → `v1.29.0`: el prefix és del repositori i
           al menú no hi ha res a fer. */
        el.textContent = String(version).replace(/^ula-/, '');
    };

    /* El que es recorda és el punt de partida: si hi ha, el distintiu
       és correcte des del primer moment. */
    paint(storedVersion());

    /* I el de la xarxa, que és el cert: al servidor pot haver-hi
       una versió més nova que la que el navegador recorda. */
    networkVersion()
        .then(paint)
        .catch(() => {
            /* sense xarxa es queda el que es recordava */
        });
}

function rememberVersion(version) {
    try {
        if (version) localStorage.setItem(STORED_VERSION, version);
    } catch {
        /* sense espai o sense permís: no és greu */
    }
}

/**
 * El registre del service worker, sense esperar-lo indefinidament.
 *
 * `navigator.serviceWorker.ready` no resol mai si no hi ha cap worker
 * actiu (o si la instal·lació encara no ha acabat), i el botó quedaria
 * penjat sense fer res. Aquí es pregunta pel registre i, si no hi és,
 * s'espera una estona curta.
 */
async function getRegistration(timeout = 4000) {
    if (!('serviceWorker' in navigator)) return null;
    try {
        const registration = await Promise.race([
            navigator.serviceWorker.getRegistration(),
            new Promise((resolve) => setTimeout(() => resolve(null), timeout))
        ]);
        if (registration) return registration;
    } catch {
        /* res */
    }
    try {
        return await Promise.race([
            navigator.serviceWorker.ready,
            new Promise((resolve) => setTimeout(() => resolve(null), timeout))
        ]);
    } catch {
        return null;
    }
}

/** La versió que té el service worker ara mateix. */
function swVersion(registration) {
    const worker = registration.active || registration.waiting || registration.installing;
    if (!worker) return Promise.resolve(null);

    return new Promise((resolve) => {
        const channel = new MessageChannel();
        const done = (value) => {
            clearTimeout(timer);
            try {
                channel.port1.close();
            } catch {
                /* ja tancat */
            }
            resolve(value);
        };
        const timer = setTimeout(() => done(null), 2500);
        channel.port1.onmessage = (event) => done(event?.data?.version ?? null);
        try {
            worker.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
        } catch {
            done(null);
        }
    });
}

/**
 * Buida només les caches versionades.
 *
 * Els jocs desats (`ula-offline-games`) i els LQIP (`lqip-v1`) no es
 * toquen: no tenen res a veure amb la versió del catàleg i sí que
 * costen espai i temps de baixar.
 *
 * @param {ServiceWorkerRegistration|null} registration
 */
function refreshContent(registration) {
    const worker = registration?.active;
    if (!worker) return Promise.resolve(false);

    return new Promise((resolve) => {
        const channel = new MessageChannel();
        const done = (value) => {
            clearTimeout(timer);
            try {
                channel.port1.close();
            } catch {
                /* ja tancat */
            }
            resolve(value);
        };
        const timer = setTimeout(() => done(false), 3000);
        channel.port1.onmessage = (event) => done(event?.data?.type === 'CONTENT_REFRESHED');
        try {
            worker.postMessage({ type: 'REFRESH_CONTENT' }, [channel.port2]);
        } catch {
            done(false);
        }
    });
}

/** Hi ha un joc obert? No es pot recarregar la pàgina amb un joc en marxa. */
function gameIsOpen() {
    const modal = document.getElementById('gameModal');
    return Boolean(modal && modal.classList.contains('active'));
}

/* ================================================================
   Comprovació
   ============================================================ */

/**
 * Comprova si hi ha contingut nou i, si n'hi ha, l'actualitza.
 *
 * @param {{ manual?: boolean }} options  `manual`: ho ha demanat el botó
 * @returns {Promise<boolean>} si s'ha actualitzat alguna cosa
 */
export async function checkForUpdate({ manual = false } = {}) {
    if (!('serviceWorker' in navigator)) {
        if (manual) showToast(t('update.unavailable'), 'error');
        return false;
    }

    const registration = await getRegistration();

    let netVersion;
    try {
        netVersion = await networkVersion();
    } catch (err) {
        console.warn('[ula] no s\'ha pogut llegir version.json', err);
        if (manual) showToast(t('update.error'), 'error');
        return false;
    }

    const swCurrent = registration ? await swVersion(registration) : null;
    /* Sense service worker, la versió es recorda al navegador: serveix
       per saber si el contingut del servidor ha canviat. */
    const currentVersion = swCurrent || storedVersion();

    /* Sense versió coneguda (o versions iguals) no hi ha res a fer. */
    if (!netVersion || netVersion === currentVersion) {
        rememberVersion(netVersion);
        if (manual) {
            showToast(
                currentVersion ? `${t('update.upToDate')} (${currentVersion})` : t('update.upToDate'),
                'ok'
            );
        }
        return false;
    }

    /* Hi ha contingut nou. */
    if (gameIsOpen()) {
        /* Amb un joc en marxa no es recarrega res: s'avisa i es deixa
           que el botó del nav faci la feina quan es tanqui el joc. */
        showToast(t('update.available'), 'info');
        return false;
    }

    if (manual) showToast(t('update.checking'), 'info');

    await refreshContent(registration);

    const before = registration?.active;
    if (registration) {
        try {
            await registration.update();
        } catch (err) {
            console.warn('[ula] no s\'ha pogut actualitzar el service worker', err);
        }
    }

    rememberVersion(netVersion);

    const after = registration?.active;
    if (!after || after === before) {
        /* El service worker no ha canviat (només canvien els jocs o les
           imatges): amb les caches netes, netejar el navegador ja és
           prou per veure-ho tot. */
        window.location.reload();
        return true;
    }

    /* El worker nou ja és actiu: el canvi de controlador recarrega la
       pàgina. Si això no arribés, es recarrega igual després d'un
       moment. */
    setTimeout(() => {
        if (!reloading) window.location.reload();
    }, 1500);

    return true;
}

/* ================================================================
   Arrencada
   ============================================================ */

/**
 * Enganxa el botó «Actualitza» i comprova el contingut en entrar.
 *
 * @param {string} buttonId
 */
export function initUpdate(buttonId = 'updateBtn') {
    const button = document.getElementById(buttonId);
    if (button) {
        button.addEventListener('click', async () => {
            button.disabled = true;
            button.classList.add('is-busy');
            try {
                await checkForUpdate({ manual: true });
            } finally {
                setTimeout(() => {
                    button.disabled = false;
                    button.classList.remove('is-busy');
                }, 1200);
            }
        });
    }

    /* Quan el servei worker nou pren el control, la pàgina es recarrega
       sola: així el catàleg mostra la versió nova sense que ningú
       hagi de fer res. */
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (reloading) return;
            reloading = true;
            window.location.reload();
        });
    }

    /* Comprovació automàtica en entrar. */
    if ('serviceWorker' in navigator) {
        setTimeout(() => {
            checkForUpdate({ manual: false }).catch(() => {});
        }, AUTO_CHECK_DELAY);
    }

    /* El distintiu de la versió, al costat del botó. */
    initVersionBadge();
}
