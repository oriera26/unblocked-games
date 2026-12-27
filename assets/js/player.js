/**
 * player.js · obrir i tancar un joc dins del modal.
 *
 * Aquesta peça porta l'obertura i el tancament: un spinner que no ha de
 * quedar penjat i un iframe que no ha de quedar carregant una pàgina
 * trencada. El temps de joc el compta `playtime.js`, que només suma els
 * segons que l'usuari hi és de debò.
 *
 * Hi ha una peça més: en un dispositiu tàctil el joc no es carrega de
 * primeres, sinó que abans surt l'avís que la web no està optimitzat
 * per a mòbils. Mentre l'avís és a pantalla, l'iframe segueix a
 * about:blank: no s'ha demanat cap joc encara.
 */

import { FALLBACK_DURATION, LOADER_DURATION, OFFLINE_URL } from './config.js';
import { siteUrl } from './site-root.js';
import { filters, getGamePerformance, getPlayerZoom, recordPlay } from './state.js';
import { bindPlaytimeFrame, startPlaytime, stopPlaytime } from './playtime.js';
import { bindVolumeGame, clearVolumeGame, gameKeyOf, syncVolumeGame, watchVolumeGame } from './volume.js';
import { perfModeEnabled } from './settings.js';
import { gameSrc, isRemote, remoteFile, remoteLoader } from './game-path.js';
import { downloadGame, isOfflineGame, isOfflineReady } from './offline-games.js';
import { isAvailable } from './game-availability.js';
import { showBootScreen } from './boot-screen.js';
import { startQuietReload } from './quiet-mode.js';
import { isMobileDevice } from './device.js';

// Es reexporta perquè les eines (tools/test-server.mjs) l'importen d'aquí.
export { gameSrc } from './game-path.js';

let loaderTimeout = null;
let fallbackTimeout = null;
let hideTimeout = null;

/** Mínim de temps que es mostra l'animació del loader (ms), perquè sempre
 *  es vegi la animació d'entrada fins que el joc hagi carregat. */
const MIN_LOADER_MS = 2000;
let loaderStartTime = 0;

/** Quan s'ha obert el joc actual, i quin és. */
let sessionStart = null;
let currentGame = null;

/**
 * El listener de `load` de l'iframe.
 *
 * Es conserva la referència en comptes de confiar en `{ once: true }`.
 * Abans cada `launchGame` afegia un listener nou sense treure l'anterior:
 * si es tancava el modal abans que l'iframe acabés de carregar, el
 * listener vell sobrevivia i es disparava a la càrrega del joc
 * següent, amagant el spinner del joc nou quan encara no havia carregat.
 */
let onIframeLoad = null;

function clearTimer(handle) {
    if (handle) clearTimeout(handle);
}

/* --- El spinner --------------------------------------------------- */

function showLoader() {
    const overlay = document.getElementById('loaderOverlay');
    if (!overlay) return;

    // Si s'està amagant una obertura anterior, cancel·lem-la abans de
    // tornar-lo a ensenya: al cap d'uns segons el seu `display: none`
    // amagaria el spinner nou.
    if (hideTimeout) {
        clearTimeout(hideTimeout);
        hideTimeout = null;
    }

    loaderStartTime = Date.now();
    overlay.style.display = 'flex';
    overlay.style.opacity = '1';
}

function hideLoader() {
    const overlay = document.getElementById('loaderOverlay');
    if (!overlay) return;

    if (hideTimeout) clearTimeout(hideTimeout);
    overlay.style.opacity = '0';

    hideTimeout = setTimeout(() => {
        overlay.style.display = 'none';
        overlay.style.opacity = '';
        hideTimeout = null;
    }, 400);
}

/* --- Avís de mòbil ------------------------------------------------- */

/**
 * Cal posar l'avís abans del joc?
 *
 * Només en telèfons i tauletes. Un portàtil amb pantalla tàctil hi ha ratí i
 * el joc es juga igual de bé, així que l'avís de mòbil seria una mentira.
 * `device.js` decideix pel tipus de plataforma, no pel ratí.
 */
function needsGate() {
    return isMobileDevice();
}

/** El joc que s'obrirà quan es pitji «Entesos». */
let gatePending = null;
let gateBound = false;

/** Enganxa el botó «Entesos» un sol cop. */
export function initGate() {
    if (gateBound) return;
    const accept = document.getElementById('gateAccept');
    if (!accept) return;
    gateBound = true;

    accept.addEventListener('click', () => {
        const game = gatePending;
        hideGate();
        if (game) openGame(game);
    });

    /* El botó de l'avís de joc no disponible tanca el modal: el joc
       no s'ha carregat i no hi ha res a veure-hi. */
    document.getElementById('gameUnavailableClose')?.addEventListener('click', close);
}

/**
 * Mostra l'avís i deixa el joc a punt.
 *
 * Es desa la identitat del joc, no s'obre res: l'iframe continua a
 * about:blank i, si l'usuari tanca el modal en comptes de pitjar
 * «Entesos», no s'ha carregat ni comptat cap partida.
 */
function showGate(game) {
    const gate = document.getElementById('mobileGate');
    const modal = document.getElementById('gameModal');

    if (!gate || !modal) {
        // Sense elements no hi ha mur possible: segueix tocant el joc.
        openGame(game);
        return;
    }

    gatePending = game;
    gate.hidden = false;
    modal.classList.add('active');
}

function hideGate() {
    gatePending = null;
    const gate = document.getElementById('mobileGate');
    if (gate) gate.hidden = true;
}

/* --- Obertura ----------------------------------------------------- */

/**
 * Els jocs que demanen aïllament (cross-origin isolation).
 *
 * GTA San Andreas i GTA Liberty City Stories fan servir fils compartits
 * (`SharedArrayBuffer`) i el navegador només els deixa executar en una
 * pàgina aïllada.
 *
 * @param {object} game
 * @returns {boolean} si el joc ha de tenir la pàgina aïllada
 */
function needsIsolation(game) {
    return Boolean(game && game.coi === true);
}

/**
 * El catàleg (la pàgina de dalt del modal) està aïllat?
 *
 * Un joc que demana fils compartits només hi pot córrer dins si tota la
 * cadena està aïllada: el requadre del joc, el modal i el catàleg. El
 * serveix el service worker, que posa les capçaleres d'aïllament a
 * `index.html`. Si no hi ha service worker (app d'Electron, primera
 * visita), el catàleg no està aïllat i el joc s'ha d'obrir en una
 * pestanya nova, que sí que es pot aïllar.
 *
 * @returns {boolean}
 */
function topIsIsolated() {
    return window.crossOriginIsolated === true;
}

/**
 * L'adreça del joc amb la marca que demana l'aïllament.
 *
 * El service worker posa les capçaleres d'aïllament a les pàgines que
 * es demanen amb `?coi=1`.
 *
 * @param {object} game
 * @param {string} [loadSrc] l'adreça amb què es carrega el joc
 * @returns {string}
 */
function isolatedSrc(game, loadSrc) {
    const src = loadSrc || gameSrc(game);
    return `${src}${src.includes('?') ? '&' : '?'}coi=1`;
}

/**
 * Els jocs que s'han d'obrir en una pestanya nova.
 *
 * Cap joc del catàleg ho demana ja (`tab: true` no el té ningú): es
 * conserva per a jocs que no es puguin jugar dins d'un requadre.
 *
 * @param {object} game
 * @returns {boolean}
 */
function opensInTab(game) {
    return Boolean(game && game.tab === true);
}

/** Obre el joc en una pestanya nova. */
function openInTab(game, loadSrc) {
    const url = loadSrc || gameSrc(game);
    const win = window.open(siteUrl(url), '_blank', 'noopener');
    if (!win) window.location.href = siteUrl(url);
}

/**
 * El joc es serveix des d'un altre lloc?
 *
 * Els GTA que necessiten fils compartits s'encuen directament des de
 * la pàgina del joc (`direct`), que és d'un altre domini. El navegador
 * no deixa llegir el document d'aquests requadres, de manera que el
 * codi no pot saber si han carregat.
 *
 * @param {object} game
 * @returns {boolean}
 */
function isExternalGame(game) {
    if (!game) return false;
    if (typeof game.direct === 'string' && /^https?:/i.test(game.direct)) return true;
    return /^https?:/i.test(gameSrc(game));
}

/**
 * Els jocs de tercers (els que s'encauen des de ported2browser.app).
 *
 * Dins d'un catàleg aïllat, el navegador carrega el requadre interior
 * en un context sense galetes (`credentialless`): el joc hi funciona,
 * però les seves partides són efímeres i s'esborren en recarregar el
 * catàleg. Per aixè, quan el catàleg és aïllat i es volen jugar
 * aquests jocs, es torna a carregar la pàgina sense aïllament.
 *
 * @param {object} game
 * @returns {boolean}
 */
function needsPlainCatalog(game) {
    return Boolean(game && game.tercers === true);
}

/**
 * Es potdem posar les capçaleres d'aïllament?
 *
 * A la web, només el service worker les pot posar (GitHub Pages no
 * deixa capçaleres): si encara no controla la pàgina, no hi ha manera
 * de deixar el catàleg aïllat. A l'app d'Electron, el servidor local
 * les posa sempre que l'URL ho demani.
 *
 * @returns {boolean}
 */
function canBecomeIsolated() {
    if (window.ulaDesktop) return true;
    return Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);
}

/**
 * Espera que el service worker controli la pàgina.
 *
 * A la primera visita el service worker es registra justament quan la
 * pàgina ja s'ha carregat, i el control arriba un moment després.
 * Sense el seu control no es poden posar les capçaleres d'aïllament,
 * i el joc que les necessita s'hauria d'obrir en una pestanya nova.
 * Es dona una espera curta: si el control arriba, el canvi es fa amb
 * un recàrreg i el joc s'obre al modal.
 *
 * @param {number} timeoutMs
 * @returns {Promise<boolean>} si el service worker controla la pàgina
 */
function waitForServiceWorker(timeoutMs = 2000) {
    if (!('serviceWorker' in navigator)) return Promise.resolve(false);
    if (navigator.serviceWorker.controller) return Promise.resolve(true);

    return new Promise((resolve) => {
        let done = false;

        const finish = (ok) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            navigator.serviceWorker.removeEventListener('controllerchange', onChange);
            resolve(ok);
        };

        const onChange = () => finish(Boolean(navigator.serviceWorker.controller));
        const timer = setTimeout(() => finish(false), timeoutMs);

        navigator.serviceWorker.addEventListener('controllerchange', onChange);

        // Si el service worker ja s'ha registrat, el control pot arribar
        // en qualsevol moment (el `clients.claim()` del SW ho fa).
        navigator.serviceWorker.ready
            .then(() => {
                if (navigator.serviceWorker.controller) finish(true);
            })
            .catch(() => {});
    });
}

/**
 * L'aïllament que demana el joc: `'1'` aïllat, `'0'` sense aïllar.
 *
 * @param {object} game
 * @returns {'1'|'0'|null} null si el joc és indiferent a l'aïllament
 */
function wantedIsolation(game) {
    if (needsIsolation(game)) return '1';
    if (needsPlainCatalog(game)) return '0';
    return null;
}

/** L'aïllament actual del catàleg. */
function currentIsolation() {
    return topIsIsolated() ? '1' : '0';
}

/**
 * Ja s'ha provat de canviar l'aïllament i no s'ha aconseguit?
 *
 * Serveix per no ficar-se en un bucle de recàrregues: si el service
 * worker que controla la pàgina és vell (encara no coneix
 * `?isolated=1`), el canvi no s'ha de fer una vegada i una altra.
 *
 * @param {'1'|'0'} want
 * @returns {boolean}
 */
function isolationAlreadyTried(want) {
    try {
        return sessionStorage.getItem('ula:aillament') === want;
    } catch {
        return false;
    }
}

/** Oblida el canvi d'aïllament intentat. */
function forgetIsolationAttempt() {
    try {
        sessionStorage.removeItem('ula:aillament');
    } catch {
        // Sense sessionStorage no hi ha res a recordar.
    }
}

/**
 * Recarrega el catàleg amb l'aïllament que toca i obre el joc.
 *
 * L'aïllament el decideixen les capçaleres de la resposta, i les
 * capçaleres només es poden posar en una càrrega nova: així que el
 * canvi es fa recarregant la pàgina amb l'etiqueta pertinent
 * (`?isolated=1`) i l'URL torna a demanar el joc (`?open=...`), que
 * s'obre tot seguit (`main.js`).
 *
 * El recàrreg és silenciós: es marca com a tal (amb l'estat del catàleg
 * perquè el torni a deixar on era) i es posa la pantalla de càrrega a
 * l'instant. L'usuari no veu el catàleg carregant-se de zero: només la
 * càrrega, com a l'arrencada de tota la vida.
 *
 * @param {object} game
 * @param {boolean} isolated si el catàleg ha de quedar aïllat
 */
function reloadForGame(game, isolated) {
    const url = new URL(window.location.href);
    url.searchParams.set('open', game.url);
    if (isolated) url.searchParams.set('isolated', '1');
    else url.searchParams.delete('isolated');

    try {
        sessionStorage.setItem('ula:aillament', isolated ? '1' : '0');
    } catch {
        // Sense sessionStorage el canvi es fa igual, però no es recorda.
    }

    /* L'estat del catàleg (categoria, cerca i desplaçament) es desa
     * perquè el recàrreg no perdi el lloc on era l'usuari. De la cerca
     * es guarda el text tal com estava, no el filtrat: el que
     * l'usuari ha escrit és el que ha de tornar a veure. */
    const scroller = document.getElementById('scrollContainer');
    const search = document.getElementById('gameSearch');
    startQuietReload({
        categoria: filters.category,
        cerca: search ? search.value : filters.search,
        despl: scroller ? scroller.scrollTop : window.scrollY
    });

    // La pantalla de càrrega tapa el catàleg de cop: el recàrreg ha de
    // semblar un carregament, no una pàgina nova.
    showBootScreen(true);

    /* Es navega en el fotograma següent: així la pantalla de càrrega
     * s'ha dibuixat abans que la pàgina comenci a marxar. */
    requestAnimationFrame(() => {
        requestAnimationFrame(() => window.location.replace(url.href));
    });
}

/**
 * Fa que el joc s'obri amb l'aïllament que li toca.
 *
 * Hi ha dos tipus de joc i les dues cares del problema:
 *
 * - Els que demanen fils compartits (GTA IV, San Andreas, Liberty City)
 *   només funcionen dins d'un catàleg aïllat.
 * - Els de tercers (GTA III, GTA 2, Vice City, GTA V, Rocket League,
 *   Zelda, Hollow Knight) han de quedar fora de l'aïllament: dins,
 *   el navegador els carrega sense galetes i perden les partides en
 *   recarregar el catàleg.
 *
 * Quan no hi haчина, el catàleg es canvia d'aïllament recarregant-se
 * amb l'etiqueta pertinent (`?isolated=1`).
 *
 * @param {object} game
 * @param {string} [loadSrc] l'adreça amb què es carrega el joc
 * @returns {boolean} si s'ha de deixar de continuar (s'ha recarregat la
 *   pàgina o s'ha obert una pestanya)
 */
function handleIsolation(game, loadSrc) {
    const want = wantedIsolation(game);
    if (want === null) return false;

    // L'estat ja és el que toca: no cal recordar cap intent.
    if (want === currentIsolation()) {
        forgetIsolationAttempt();
        return false;
    }

    /* El canvi ja s'ha intentat i no s'ha aconseguit: el service worker
     * que controla la pàgina és vell i encara aïlla sempre. No es torna
     * a recarregar (seria un bucle): es fa el millor que es pot. */
    if (isolationAlreadyTried(want)) {
        if (want === '1') openIsolated(game, loadSrc);
        else openInTab(game, loadSrc);
        return true;
    }

    /* Sense service worker no hi ha manera de posar les capçaleres:
     * l'aïllament només es pot demanar amb una pestanya nova, on el
     * joc és de primera classe. */
    if (want === '1' && !canBecomeIsolated()) {
        openIsolated(game, loadSrc);
        return true;
    }

    reloadForGame(game, want === '1');
    return true;
}

/**
 * L'adreça del joc dins del modal.
 *
 * Els jocs aïllats s'han d'obrir a la pàgina del joc directament: el
 * navegador només deixa que un requadre tingui fils compartits si el
 * document que hi viu és el fill directe de la pàgina aïllada. Si al mig
 * hi ha una pàgina nostra (que és el que fa la pestanya nova), el joc es
 * queda sense aïllament i no pot jugar.
 *
 * @param {object} game
 * @param {string} [loadSrc] l'adreça amb què es carrega el joc
 * @returns {string}
 */
function modalSrc(game, loadSrc) {
    if (needsIsolation(game) && game.direct) return game.direct;

    const src = loadSrc || gameSrc(game);

    /* Dins d'un catàleg aïllat, la pàgina que encua el joc de tercers
     * també ha de declarar la seva política d'aïllament (si no, el
     * navegador no la deixa instal·lar). L'etiqueta ho demana al
     * service worker i al servidor local. */
    if (needsPlainCatalog(game) && topIsIsolated()) {
        return `${src}${src.includes('?') ? '&' : '?'}isolated=1`;
    }

    return src;
}

/** Obre el joc aïllat en una pestanya nova. */
function openIsolated(game, loadSrc) {
    const url = isolatedSrc(game, loadSrc);
    const win = window.open(siteUrl(url), '_blank', 'noopener');
    // Si el navegador bloqueja la pestanya nova, es deixa el joc en la
    // pestanya actual: la pàgina detecta que no és aïllada i avisa.
    if (!win) window.location.href = siteUrl(url);
}

export async function launch(game) {
    cancelTimers();
    hideLoader();

    const localSrc = gameSrc(game);

    /* Els jocs remots no viuen al lloc publicat (no hi caben): es
       serveixen des del repositori, amb el carregador que baixa el
       fitxer i l'escriu dins del requadre. Si en tenim una còpia al
       disc —a l'app d'escriptori i al servidor local— es fa servir la
       del disc: és més ràpida i el joc queda al mateix origen. */
    let loadSrc = localSrc;
    let remote = false;

    /* Els jocs que bloquegen els requadres (`frame-ancestors`, com els de
       IA que s'obren en una pestanya nova) no es poden jugar dins: s'obren
       directament en una pestanya nova, amb l'adreça externa. */
    if (game && game.noFrame === true) {
        openInTab(game, loadSrc);
        return;
    }

    if (isRemote(localSrc)) {
        if (await isAvailable(localSrc)) {
            loadSrc = localSrc;
        } else {
            remote = true;
            loadSrc = remoteLoader(localSrc);
            if (!(await isAvailable(remoteFile(localSrc)))) {
                showUnavailable(game);
                return;
            }
        }
    } else if (isLocalGame(game) && !(await isAvailable(localSrc))) {
        /* Un joc que encara no s'ha publicat (els de Poki, ara mateix)
           es detecta abans d'obrir-lo: si el servidor no el té, es
           mostra l'avís «encara no està disponible» en lloc d'un
           requadre trencat. La comprovació és asíncrona, així que
           l'avís de mòbil i la càrrega es fan després. */
        showUnavailable(game);
        return;
    }

    // Un joc offline que encara no s'ha baixat no s'obre: s'engega la
    // baixada i prou. La targeta n'ensenya el progrés i, quan acaba, el
    // joc ja es pot obrir. Així no es baixen 50 MB per accident.
    if (isOfflineGame(game) && !isOfflineReady(game)) {
        downloadGame(game);
        return;
    }

    // El joc ha de tenir el catàleg amb l'aïllament que li toca: si no
    // l'ha, el catàleg es canvia d'aïllament (recarregant la pàgina) i
    // el joc s'obre al modal. Sense service worker no hi ha manera de
    // posar les capçaleres: aleshores el joc s'obre en una pestanya nova,
    // que sí que es pot aïllar.
    //
    // A la primera visita el service worker es pot estar registrant: es
    // dona una espera curta abans de decidir, que pot evitar la
    // pestanya nova.
    if (wantedIsolation(game) !== null && !canBecomeIsolated()) {
        await waitForServiceWorker();
    }

    if (handleIsolation(game, loadSrc)) return;

    // Els jocs que encauen un altre domini no poden viure dins del catàleg
    // aïllat: s'obren en una pestanya nova.
    if (opensInTab(game) && topIsIsolated()) {
        openInTab(game, loadSrc);
        return;
    }

    // El volum és de cada joc i la interfície l'ha de tenir abans que
    // l'usuari pugui pitjar res: també quan encara només hi ha l'avís
    // de mòbil a pantalla i el joc no s'ha carregat.
    bindVolumeGame(gameSrc(game));

    if (needsGate()) {
        showGate(game);
        return;
    }

    openGame(game, loadSrc, remote);
}

/**
 * Aplica el mode rendiment i el zoom del joc en obrir-lo.
 *
 * El mode rendiment el pot haver triat l'usuari per a aquell joc des del
 * menú del reproductor; sense tria pròpia, val el que digui l'ajust
 * global. El zoom és una sola tria per a tots els jocs i s'aplica amb
 * `--game-zoom` al modal: el CSS fa la resta (mai amb el zoom de la
 * pàgina, que es menjaria la interfície).
 */
function applyPlayerPreferences(game) {
    const key = gameKeyOf(gameSrc(game));
    const choice = key === null ? null : getGamePerformance(key);

    document.body.classList.toggle('performance-mode', choice === null ? perfModeEnabled() : choice);

    const modal = document.getElementById('gameModal');
    if (modal) modal.style.setProperty('--game-zoom', String(getPlayerZoom() / 100));
}

/**
 * El requadre encara mostra el carregador i no el joc?
 *
 * Els jocs remots passen pel carregador, que baixa el fitxer del
 * repositori i l'escriu dins del requadre: el document del joc
 * substitueix el del carregador, i el navegador ho anuncia amb un
 * segon `load`.
 *
 * @param {HTMLIFrameElement} iframe
 * @returns {boolean}
 */
function remoteLoaderPending(iframe) {
    try {
        const doc = iframe.contentDocument;
        const root = doc && doc.documentElement;
        return Boolean(root && root.hasAttribute('data-ula-remote-loader'));
    } catch {
        return false;
    }
}

/**
 * Carrega el joc dins de l'iframe i obre el modal.
 *
 * @param {object} game
 * @param {string} [loadSrc] l'adreça amb què es carrega el joc
 * @param {boolean} [remote] si el joc ve del repositori
 */
function openGame(game, loadSrc, remote) {
    const iframe = document.getElementById('gameIframe');
    const modal = document.getElementById('gameModal');
    if (!iframe || !modal) return;

    // Un joc aïllat només pot jugar dins del modal si el catàleg està
    // aïllat (ni quan l'usuari accepta l'avís de mòbil): altrament es
    // canvia l'aïllament del catàleg i es torna a carregar la pàgina.
    if (handleIsolation(game, loadSrc)) return;

    // Els jocs que encauen un altre domini no poden viure dins del catàleg
    // aïllat: s'obren en una pestanya nova.
    if (opensInTab(game) && topIsIsolated()) {
        openInTab(game, loadSrc);
        return;
    }

    // L'avís de joc no disponible és de l'obertura anterior: ara sí
    // que hi ha un joc de debò.
    hideUnavailable();

    currentGame = game;
    sessionStart = Date.now();

    // La tria de mode rendiment d'aquest joc i el zoom que li toca; en
    // tancar, el mode rendiment torna a deixar manar el global (ho fa
    // `close`) i el zoom es queda per al joc següent.
    applyPlayerPreferences(game);
    document.dispatchEvent(new CustomEvent('ula:player', { detail: { game, open: true } }));

    // Els jocs aïllats s'open a la pàgina del joc, que és on el navegador
    // els deixa fer fils compartits dins del requadre.
    iframe.src = siteUrl(modalSrc(game, loadSrc));
    modal.classList.add('active');
    showLoader();

    // Mentre carrega, volume.js mira de ficar el pedaç de volum al
    // document del joc tan aviat com existeixi.
    watchVolumeGame();

    // El spinner no ha d'aguantar més de LOADER_DURATION: passat aquest
    // temps el joc és del tot alliberat encara que no hagi arribat
    // l'esdeveniment `load`.
    loaderTimeout = setTimeout(() => {
        loaderTimeout = null;
        hideLoader();
    }, LOADER_DURATION);

    // Si passat FALLBACK_DURATION no tenim res carregat, el joc no
    // funciona i és millor mostrar la pàgina d'error que un spinner
    // perpetu. Els jocs offline són molt grossos i triguen més a
    // analitzar-se: amb el mateix termini es marcaria com a trencat un
    // joc que encara s'està carregant. Els remots també: abans de ser
    // un joc, han de baixar-se del repositori.
    const fallbackMs = (isOfflineGame(game) || remote) ? FALLBACK_DURATION * 4 : FALLBACK_DURATION;
    fallbackTimeout = setTimeout(() => {
        fallbackTimeout = null;
        let doc = null;
        try {
            doc = iframe.contentDocument;
        } catch {
            doc = null;
        }
        if (doc) {
            if (doc.readyState !== 'complete') showOffline();
            return;
        }
        /* El joc és d'un altre origen (GTA San Andreas, Liberty City
         * Stories): el navegador no en deixa llegir el document, així que
         * no es pot saber si ha carregat. Aquests jocs es descarreguen el
         * motor (104 MB) després de la partida, de manera que el document
         * pot trigar una estona: no se substitueix per la pàgina
         * d'error. Si el joc no funciona, el seu propi menú ho diu. */
        if (isExternalGame(game)) return;
        showOffline();
    }, fallbackMs);

    if (onIframeLoad) iframe.removeEventListener('load', onIframeLoad);
    onIframeLoad = () => {
        /* El carregador fa dos `load`: un quan arriba el carregador i un
           altre quan el joc ja és dins del requadre. Fins que el document
           no sigui el del joc, l'esperem: si no, el spinner s'amagaria
           massa aviat i el volum esuria abans que el joc existís. */
        if (remoteLoaderPending(iframe)) return;

        iframe.removeEventListener('load', onIframeLoad);
        onIframeLoad = null;
        cancelTimers();

        // El loader ha de fer visible l’animació almenys MIN_LOADER_MS,
        // fins que el joc hagi carregat (l’iframe fa `load`).
        const elapsed = Date.now() - loaderStartTime;
        const remaining = Math.max(0, MIN_LOADER_MS - elapsed);
        setTimeout(() => {
            hideLoader();
            // Assegura el peda de volum i li passa el valor desat.
            syncVolumeGame();
            // El document del joc s nou: torna-hi a escoltar les interaccions.
            bindPlaytimeFrame(iframe);
        }, remaining);
    };
    iframe.addEventListener('load', onIframeLoad);

    recordPlay(game.name);
    startPlaytime(game.name, iframe);
}

function showOffline() {
    const iframe = document.getElementById('gameIframe');
    if (iframe) iframe.src = siteUrl(OFFLINE_URL);
    cancelTimers();
    hideLoader();
    // El joc no s'ha carregat: no té sentit comptar-hi temps.
    stopPlaytime();
}

function cancelTimers() {
    clearTimer(loaderTimeout);
    clearTimer(fallbackTimeout);
    loaderTimeout = null;
    fallbackTimeout = null;
}

/* --- Avís de joc no disponible --------------------------------------- */

/**
 * El joc es serveix des d'aquest mateix lloc?
 *
 * Els jocs que venen d'un altre domini no es poden comprovar amb un
 * HEAD (el navegador rebutja la resposta per la CORS), així que es
 * consideren disponibles sense preguntar.
 *
 * @param {object} game
 * @returns {boolean}
 */
function isLocalGame(game) {
    if (!game) return false;
    if (isExternalGame(game)) return false;
    if (isOfflineGame(game)) return false;
    if (typeof game.direct === 'string' && /^https?:/i.test(game.direct)) return false;
    return true;
}

/**
 * Mostra l'avís de joc no disponible dins del modal.
 *
 * Es potxa com un mur: l'iframe no es toca (no hi ha res a
 * carregar) i el joc queda pendent de tancar.
 *
 * @param {object} game
 */
function showUnavailable(game) {
    const modal = document.getElementById('gameModal');
    const notice = document.getElementById('gameUnavailable');
    if (!modal) return;

    if (notice) {
        const title = notice.querySelector('[data-unavailable-title]');
        if (title) title.textContent = game?.name || '';
        notice.hidden = false;
    }

    modal.classList.add('active');
    hideLoader();

    // El joc no s'ha obert: el comptador de temps no ha de tirar.
    currentGame = null;
    sessionStart = null;
}

/** Amaga l'avís de joc no disponible. */
function hideUnavailable() {
    const notice = document.getElementById('gameUnavailable');
    if (notice) notice.hidden = true;
}

/* --- L'iframe ------------------------------------------------------ */

/**
 * Crea l'iframe del joc de zero, amb els atributs que toca.
 *
 * Es fa servir per substituir l'iframe vell en tancar: així el
 * navegador destrueix del tot el document del joc en lloc de quedar-se'l
 * en memòria. Els atributs han de coincidir amb el markup d'index.html.
 *
 * El `sandbox` porta `allow-same-origin` perquè els jocs necessiten el
 * mateix origen (storage, el pedaç de volum), de manera que NO és un
 * aïllament real: un joc es pot treure l'atribut amb
 * `window.frameElement`. Serveix per limitar accidents (navegar la
 * finestra de dalt, popups i descàrregues fora de control).
 */
const GAME_SANDBOX =
    'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-pointer-lock ' +
    'allow-orientation-lock allow-modals allow-downloads allow-presentation';

function createGameIframe() {
    const iframe = document.createElement('iframe');
    iframe.id = 'gameIframe';
    iframe.title = 'Joc';
    iframe.setAttribute('sandbox', GAME_SANDBOX);
    // Els mateixos permisos que el `iframe` del markup: el comandament i
    // l'aïllament entre orígens no es poden deixar de costat quan el
    // requadre es crea de zero després de tancar un joc.
    iframe.allow = 'autoplay; fullscreen; gamepad; cross-origin-isolated';
    /* El referrer és «same-origin», no «no-referrer»: alguns jocs del
       mateix origen (Smash Karts) construeixen un URI amb el referrer
       quan es juguen dins d'un requadre, i amb el referrer buit el joc
       es queda a la pantalla de càrrega per sempre («Invalid URI: The
       URI is empty»). Amb «same-origin» els jocs del mateix origen
       reben el referrer i els de tercers no en reben cap: el referrer
       que rebran és el del catàleg, que és del mateix origen que ells. */
    iframe.referrerPolicy = 'same-origin';
    iframe.src = 'about:blank';
    return iframe;
}

/** Substitueix l'iframe actual per un de nou i el retorna. */
function replaceGameIframe() {
    const old = document.getElementById('gameIframe');
    if (!old || !old.parentNode) return old;

    const fresh = createGameIframe();
    old.parentNode.replaceChild(fresh, old);
    return fresh;
}

/* --- Tancament ----------------------------------------------------- */

/**
 * Sur de la pantalla completa quan es tanca el joc.
 *
 * El botó de sortir-ne és dins del modal: si el modal es tanca i la
 * finestra continua a tota pàgina, el que queda a la pantalla és un
 * contingut amagat i no hi ha cap control per sortir-ne. Per això el
 * tancament sempre ho deixa com estava.
 *
 * Només es toca el que és del modal. Un joc pot haver demanat la
 * pantalla completa per ell mateix, i si l'element és una altra cosa
 * (un vídeo del joc, per exemple) allò és cosa seva, no nostra.
 */
function exitFullscreen() {
    const element = document.fullscreenElement;
    if (!element) return;

    // El joc demana pantalla completa a l'iframe, que és una finestra
    // altra: `closest` hi busca des de dins, i el document del joc no
    // pot veure el del pare.
    if (typeof element.closest !== 'function') return;
    if (!element.closest('#gameModal')) return;

    // Sense `await` i amb `catch`: el navegador pot rebutjar la sortida
    // i això no ha d'impedir tancar el joc.
    document.exitFullscreen().catch(() => {});
}

export function close() {
    exitFullscreen();
    cancelTimers();
    hideLoader();
    // Si l'usuari tanca amb l'avís a pantalla, el joc pendent es
    // descarta: no s'ha carregat i no hi ha res a tancar.
    hideGate();
    hideUnavailable();
    clearVolumeGame();

    if (sessionStart && currentGame) {
        // El comptador de temps actiu desa el que quedava i s'atura.
        stopPlaytime();
    }
    sessionStart = null;
    currentGame = null;

    // El mode rendiment que hi havia aplicat era, potser, el d'aquest
    // joc: en sortir, torna a manar l'ajust global. I el menú del
    // reproductor s'assabenta que ja no queda cap joc obert.
    document.body.classList.toggle('performance-mode', perfModeEnabled());
    document.dispatchEvent(new CustomEvent('ula:player', { detail: { game: null, open: false } }));

    const modal = document.getElementById('gameModal');
    if (modal) modal.classList.remove('active');

    const iframe = document.getElementById('gameIframe');
    if (iframe && onIframeLoad) {
        iframe.removeEventListener('load', onIframeLoad);
    }
    onIframeLoad = null;

    // Eliminar l'iframe (i no només buidar-ne la `src`) força el
    // navegador a destruir el document del joc: s'aturen així els
    // setInterval, els requestAnimationFrame, els Web Worker i els
    // AudioContext que amb un `about:blank` podien sobreviure qui sap
    // quant. El proper joc parteix sempre d'un iframe net.
    replaceGameIframe();
}

/** Estat per a les proves. */
export function currentSession() {
    return { game: currentGame, startedAt: sessionStart };
}

/** Hi ha un joc obert ara mateix? */
export function isGameOpen() {
    return currentGame !== null;
}
