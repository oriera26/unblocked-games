/*!
 * embed.js · encua jocs servits per altres webs dins el catàleg.
 *
 * Els jocs de la llista no es copien en aquest lloc: el motor i les dades
 * els serveix qui els publica. Aquesta pàgina només els encua i hi posa
 * una barra (pantalla completa, ajuda i un enllaç per obrir el joc fora
 * del requadre).
 *
 * Els encàvem amb les pàgines `embed` de ported2browser.app: són les que
 * el mateix lloc usa per encuar els seus jocs, amb el botó de partida, la
 * barra de dalt i l'enllaç "Play full page". Cap d'aquestes pàgines
 * bloqueja la incrustació (no envien `X-Frame-Options` ni
 * `frame-ancestors`), de manera que es poden veure des de qualsevol
 * adreça, també des de GitHub Pages.
 *
 * Si un dia el joc deixés de carregar (o el navegador bloqués el
 * requadre), el botó "Obrir el joc" l'obre en una pestanya nova, on el
 * joc és sempre accessible.
 */

(function () {
    'use strict';

    /* --- els jocs ------------------------------------------------------ */

    const GAMES = {
        gta3: {
            title: 'Grand Theft Auto III',
            note: 'Liberty City',
            src: 'https://ported2browser.app/embed/gta-3/',
            page: 'https://ported2browser.app/game/gta-3/'
        },
        vicecity: {
            title: 'Grand Theft Auto: Vice City',
            note: 'Vice City',
            src: 'https://ported2browser.app/embed/gta-vice-city/',
            page: 'https://ported2browser.app/game/gta-vice-city/'
        },
        sanandreas: {
            title: 'Grand Theft Auto: San Andreas',
            note: 'San Andreas',
            src: 'https://ported2browser.app/embed/gta-san-andreas/',
            page: 'https://ported2browser.pages.dev/games/san-andreas/',
            direct: 'https://ported2browser.pages.dev/games/san-andreas/',
            coi: true
        },
        gta5: {
            title: 'Grand Theft Auto V',
            note: 'GTA 5',
            src: 'https://ported2browser.app/game/gta-5-browser/',
            page: 'https://ported2browser.app/game/gta-5-browser/'
        },
        libertycity: {
            title: 'Grand Theft Auto: Liberty City Stories',
            note: 'Liberty City (PSP)',
            src: 'https://ported2browser.app/embed/gta-liberty-city-stories/',
            page: 'https://ported2browser.pages.dev/games/gta-liberty-city-stories/',
            direct: 'https://ported2browser.pages.dev/games/gta-liberty-city-stories/',
            coi: true
        },
        gta2: {
            title: 'Grand Theft Auto 2',
            note: 'Liberty City (1999)',
            src: 'https://ported2browser.app/embed/gta-2/',
            page: 'https://ported2browser.app/game/gta-2/'
        },
        rocketleague: {
            title: 'Rocket League',
            note: 'Futbol amb cotxes',
            src: 'https://ported2browser.app/embed/rocket-league/',
            page: 'https://ported2browser.app/game/rocket-league/'
        },
        zeldaoot: {
            title: 'The Legend of Zelda: Ocarina of Time',
            note: 'Nintendo 64',
            src: 'https://ported2browser.app/embed/zelda-ocarina-of-time/',
            page: 'https://ported2browser.app/game/zelda-ocarina-of-time/'
        },
        hollowknight: {
            title: 'Hollow Knight',
            note: 'Metroidvania',
            src: 'https://ported2browser.app/embed/hollow-knight/',
            page: 'https://ported2browser.app/game/hollow-knight/'
        }
    };

    /* El mateix permís que demana el lloc de Quenq per als seus jocs.
     *
     * El ratolí del joc (la càmera lligada al personatge) NO va aquí: el
     * navegador no té cap funció de permisospolicy per a la captura del
     * ratolí (és el `sandbox` del requadre qui ho permet), i posar-la
     * només provocava un avís al consola. */
    const ALLOW = [
        'accelerometer', 'autoplay', 'bluetooth', 'camera', 'clipboard-read',
        'clipboard-write', 'cross-origin-isolated', 'display-capture',
        'encrypted-media', 'fullscreen', 'gamepad', 'geolocation', 'gyroscope',
        'hid', 'identity-credentials-get', 'idle-detection', 'local-fonts',
        'magnetometer', 'microphone', 'midi', 'payment', 'picture-in-picture',
        'publickey-credentials-get', 'screen-wake-lock', 'serial', 'usb',
        'window-management', 'xr-spatial-tracking', 'keyboard-map'
    ].join('; ');

    const HIDE_AFTER = 4000;   // ms sense moure el ratolí -> la barra s'amaga
    const SHOW_ZONE = 90;      // px de la part superior que tornen a fer-la sortir

    /* --- arrencada ----------------------------------------------------- */

    const key = (document.body.dataset.game || '').toLowerCase();
    const game = GAMES[key];
    if (!game) return;

    const frame = document.getElementById('ug-frame');
    const loading = document.getElementById('ug-loading');
    const bar = document.getElementById('ug-bar');
    const help = document.getElementById('ug-help');
    const openBtn = document.getElementById('ug-open');
    const fullBtn = document.getElementById('ug-full');
    const helpBtn = document.getElementById('ug-help-btn');

    const titleEl = document.getElementById('ug-title');
    if (titleEl) titleEl.textContent = game.title;
    const note = document.getElementById('ug-note');
    if (note) note.textContent = game.note;

    frame.setAttribute('allow', ALLOW);
    frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');

    /* El requadre interior carrega un joc d'un altre domini.
     *
     * Normalment aquesta pàgina no és aïllada (el catàleg tampoc): el
     * joc s'hi carrega com un requadre de sempre i conserva les
     * partides.
     *
     * Quan la pàgina sí que és aïllada (`?isolated=1`), el navegador
     * només deixa instal·lar el requadre interior si el joc declara la
     * seva pròpia política d'aïllament, cosa que no pot fer (el codi és
     * de tercers). L'atribut `credentialless` ho resol: el requadre es
     * carrega en un context sense galetes i sense capçalera
     * d'aïllament. Els seus fills (el joc dins del marc del lloc que
     * l'hosting) hereten la mateixa condició i es carreguen igual.
     *
     * Els que hi juguen per primera vegada perden la partida en començar
     * de nou: el context sense galetes és buidat quan es torna a carregar
     * el catàleg. */
    const needsCredentialless = window.crossOriginIsolated === true;
    if (needsCredentialless) frame.setAttribute('credentialless', '');

    /* Hi ha navegadors que no coneixen l'atribut `credentialless`
     * (Firefox, per exemple). En un catàleg aïllat, el navegador els
     * rebutja el requadre interior i no hi ha res a fer-hi: en aquest
     * cas s'ofereix la pestanya nova, on el joc sempre funciona. */
    const supportsCredentialless = 'credentialless' in frame;

    // L'esdeveniment es connecta ABANS de posar l'adreça: si no, es
    // perdria la càrrega de l'about:blank inicial i el tapet de
    // "carregant" esuria abans de temps.
    frame.addEventListener('load', () => {
        loading.classList.add('is-done');
        setTimeout(() => loading.remove(), 400);
    });

    // Si el requadre no arriba mai (xarxa, servidor avallat), el tapet no
    // pot quedar a la vista per sempre: el joc tampoc no es pot jugar.
    setTimeout(() => {
        if (!loading.isConnected) return;
        loading.classList.add('is-done');
        setTimeout(() => loading.remove(), 400);
    }, 20000);

    /* --- com s'obre el joc ---------------------------------------------- */

    /* GTA San Andreas i GTA Liberty City Stories fan servir fils
     * compartits (`SharedArrayBuffer`). El navegador només ho permet en
     * una pàgina "cross-origin isolated", és a dir, una pàgina de dalt
     * aïllada. El serveix el service worker: la URL del joc es demana
     * amb `?coi=1` i la resposta s'hi serveix amb les capçaleres
     * d'aïllament. */
    const needsIsolation = game.coi === true;

    if (needsIsolation && !window.crossOriginIsolated) {
        showIsolationNotice();
        return;
    }

    /* El joc ÉS el document.
     *
     * En lloc d'encuar-lo (un requadre dins d'un altre), la pàgina es
     * substitueix per la del joc: així s'executa exactament com una pàgina
     * normal, amb els seus fils compartits i sense cap nivell extra. La
     * pàgina del joc ja s'envia ella mateixa amb les capçaleres
     * d'aïllament (`Cross-Origin-Opener-Policy` i
     * `Cross-Origin-Embedder-Policy`), de manera que funciona sense cap
     * tractament més.
     *
     * Això val tant dins del modal del catàleg (el requadre del joc és
     * la pàgina del joc) com en una pestanya nova. */
    if (game.direct) {
        location.replace(game.direct);
        return;
    }

    /* sense `credentialless` el navegador rebutja el joc de tercers
     * dins d'un catàleg aïllat: millor un avís amb la sortida de la
     * pestanya nova que un requadre trencat. */
    if (needsCredentialless && !supportsCredentialless) {
        showThirdPartyNotice();
        return;
    }

    frame.src = game.src;

    /**
     * Avís per als jocs que no es poden jugar de moment.
     *
     * En lloc del text d'error del navegador (anglès i poc útil), s'explica
     * què passa i s'ofereixen les dues sortides: recarregar la pàgina (que
     * el service worker serveix aïllada) o obrir el joc en una pestanya
     * nova.
     */
    function showIsolationNotice() {
        loading.classList.add('is-done');
        setTimeout(() => loading.remove(), 400);

        const notice = document.createElement('div');
        notice.className = 'ug-notice';
        notice.innerHTML = `
            <div class="ug-notice-box">
                <h1>${game.title} necessita una pestanya aïllada</h1>
                <p>Aquest joc fa servir fils compartits (<code>SharedArrayBuffer</code>) i el
                   navegador només els deixa executar en una pàgina aïllada. Aquesta pàgina
                   encara no ho és: torna a carregar-la per jugar dins del catàleg, o obre el
                   joc en una pestanya nova.</p>
                <div class="ug-notice-actions">
                    <button type="button" class="ug-btn is-primary" data-ug-reload>Tornar a carregar</button>
                    <button type="button" class="ug-btn" data-ug-tab>Jugar en una pestanya nova</button>
                    <a class="ug-btn" href="${game.page}" target="_blank" rel="noopener">Obrir el joc directament</a>
                </div>
            </div>`;

        document.body.appendChild(notice);

        // La pestanya aïllada és aquesta mateixa pàgina demanada amb
        // `?coi=1`: el service worker la serveix amb les capçaleres.
        const url = `${location.pathname}?coi=1`;

        notice.querySelector('[data-ug-reload]').addEventListener('click', () => {
            location.reload();
        });

        notice.querySelector('[data-ug-tab]').addEventListener('click', () => {
            const win = window.open(url, '_blank', 'noopener');
            if (!win) location.href = url;
        });
    }

    /**
     * Avís per als navegadors que no saben encuar un joc de tercers
     * dins d'un catàleg aïllat.
     *
     * Sense l'atribut `credentialless` el navegador rebutja el requadre
     * interior (el joc és d'un altre domini i no declara cap política
     * d'aïllament). Es permet, així, jugar en una pestanya nova.
     */
    function showThirdPartyNotice() {
        loading.classList.add('is-done');
        setTimeout(() => loading.remove(), 400);

        const notice = document.createElement('div');
        notice.className = 'ug-notice';
        notice.innerHTML = `
            <div class="ug-notice-box">
                <h1>${game.title} no es pot encuar aquí</h1>
                <p>Aquest navegador no deixa instal·lar el joc dins del catàleg aïllat.
                   Es pot jugar igual en una pestanya nova.</p>
                <div class="ug-notice-actions">
                    <button type="button" class="ug-btn is-primary" data-ug-tab>Jugar en una pestanya nova</button>
                    <a class="ug-btn" href="${game.page}" target="_blank" rel="noopener">Obrir el joc directament</a>
                </div>
            </div>`;

        document.body.appendChild(notice);

        notice.querySelector('[data-ug-tab]').addEventListener('click', () => {
            const win = window.open(game.page, '_blank', 'noopener');
            if (!win) window.location.href = game.page;
        });
    }

    /* --- obrir el joc fora del requadre ---------------------------------- */

    openBtn.href = game.page;
    openBtn.addEventListener('click', (ev) => {
        // sense sandbox, una pestanya nova és una pestanya normal
        ev.preventDefault();
        const win = window.open(game.page, '_blank', 'noopener');
        if (!win) window.location.href = game.page;
    });

    /* --- pantalla completa ---------------------------------------------- */

    fullBtn.addEventListener('click', () => {
        const el = document.fullscreenElement ? null : frame;
        if (!el) return;
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (!req) return;
        Promise.resolve(req.call(el)).catch(() => {
            // alguns navigadors no ho permeten dins d'un iframe: almenys
            // s'amaga la barra per deixar tot l'espai al joc
            bar.classList.add('is-hidden');
        });
    });

    document.addEventListener('fullscreenchange', () => {
        if (!document.fullscreenElement) bar.classList.remove('is-hidden');
    });

    /* --- l'ajuda --------------------------------------------------------- */

    helpBtn.addEventListener('click', () => {
        help.hidden = !help.hidden;
    });

    document.addEventListener('click', (ev) => {
        if (help.hidden) return;
        if (help.contains(ev.target) || helpBtn.contains(ev.target)) return;
        help.hidden = true;
    });

    /* --- la barra s'amaga sola ------------------------------------------- */

    let timer = 0;

    function showBar() {
        bar.classList.remove('is-hidden');
        clearTimeout(timer);
        timer = setTimeout(() => bar.classList.add('is-hidden'), HIDE_AFTER);
    }

    document.addEventListener('mousemove', (ev) => {
        if (ev.clientY <= SHOW_ZONE || !bar.classList.contains('is-hidden')) {
            showBar();
        }
    });

    bar.addEventListener('focusin', showBar);
    showBar();
})();
