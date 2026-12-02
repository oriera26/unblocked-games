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
            page: 'https://ported2browser.app/game/gta-san-andreas/'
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
            page: 'https://ported2browser.app/game/gta-liberty-city-stories/'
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
        },
        escaperoad3: {
            title: 'Escape Road 3',
            note: 'Escapa del trànsit',
            src: 'https://gamea.azgame.io/escape-road-3/',
            page: 'https://gamea.azgame.io/escape-road-3/'
        }
    };

    /* El mateix permís que demana el lloc de Quenq per als seus jocs. */
    const ALLOW = [
        'accelerometer', 'autoplay', 'bluetooth', 'camera', 'clipboard-read',
        'clipboard-write', 'cross-origin-isolated', 'display-capture',
        'encrypted-media', 'fullscreen', 'gamepad', 'geolocation', 'gyroscope',
        'hid', 'identity-credentials-get', 'idle-detection', 'local-fonts',
        'magnetometer', 'microphone', 'midi', 'payment', 'picture-in-picture',
        'publickey-credentials-get', 'screen-wake-lock', 'serial', 'usb',
        'web-share', 'window-management', 'xr-spatial-tracking', 'keyboard-map'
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

    frame.src = game.src;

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
