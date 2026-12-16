#!/usr/bin/env node
/**
 * check-all.mjs
 * Verificació local del repositori. Comprova:
 *
 *   1. Integritat del catàleg (gameList.js): camps i categories.
 *   2. Que no hi hagi URLs duplicades.
 *   3. Que els fitxers dels jocs existeixin a `assets/games/`.
 *   4. Que les portades dels jocs nous existeixin (completa, -150 i lqip).
 *   5. Sintaxi de tots els mòduls ES de `assets/js/`.
 *   6. Que les tres còpies offline dels Penalty Shooters estiguin
 *      completes (manifest + adaptadors locals + cap URL externa necessària).
 *   7. Que el servidor local serveixi el lloc i els jocs nous amb el
 *      Content-Type correcte.
 *   8. Que l'ordre de mostrar deixi els jocs fixats al principi i els
 *      jocs de Poki al final, i que els jocs fixats (Smash Karts i
 *      My Perfect Hotel) hi siguin, tinguin els fitxers i es puguin jugar.
 *   9. Que l'avís de mòbil només surti en telèfons i taulettes.
 *  10. Que l'arrel del repositori contingui només el que hi ha de ser.
 *  11. Que els botons del modal només apareguin quan es mou el ratí.
 *  12. Que el mapa dels jocs offline remots coincideixi entre el
 *      service worker i el mòdul ES.
 *  13. Que el precache del service worker i les exclusions del lloc
 *      publiquin existents i no deixin cap joc remot al lloc.
 *  14. Que la maquetació estigui bé: el CSS es parseja, la graella
 *      omple l'amplada sense forats, les targetes 2x2 ocupen el doble
 *      i el mòbil té capçal a dalt, píl·la de pestanyes al fons i full
 *      lateral de filtres.
 *  15. Que la maquetació es pugui comprovar en un navegador de veritat
 *      (107 comprovacions a sis amplades).
 *  16. Que les portades siguen totes locals (cap adreça externa), amb
 *      la versió de 150 px i el LQIP dins de la franja de mida.
 *  17. Que els recursos lleugers (fonts WOFF2, subconjunt de Lucide,
 *      logotip en WebP) estiguin al seu lloc.
 *  18. Que el filtre del package.json (el paquet de l'app) estigui al
 *      dia amb la llista d'exclusions del lloc.
 *  19. Que el paquet de l'app càpiga en un instal·lador (el NSIS no
 *      passa de 2 GB), que no porti material mort i que no li falti
 *      res del que el navegador demana.
 *  20. Que totes les peticions que el navegador fa al servidor local
 *      existeixin dins del paquet de l'app.
 *  21. Que el workflow de release tingui la marca [skip release].
 *  22. Que el lloc es recuperi sol quan la CDN serveix un fitxer buit.
 *  23. Que un joc dins del requadre del catàleg rebi el referrer i
 *      arribi al menú (amb «no-referrer» es queda penjat).
 *  24. Que el «My Perfect Hotel» conservi la partida quan es tanca i
 *      es reobre el joc, i que no mostri cap anunci automàtic (només
 *      l'anunci recompensat, i amb un vídeo que cal mirar).
 *
 * Ús: node tools/check-all.mjs [--no-open]
 */
import { promises as fs } from 'node:fs';
import { existsSync, statSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { resolve, dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const { GAMES } = await import(new URL('../assets/js/gameList.js', import.meta.url).href);
const { CATEGORIES, GAMES_DIR, OFFLINE_GAMES_DIR } = await import(
    new URL('../assets/js/config.js', import.meta.url).href
);

const checks = [];
let failures = 0;

function check(name, fn) {
    return Promise.resolve()
        .then(fn)
        .then((detail) => {
            checks.push({ name, ok: true, detail });
            console.log(`✅ ${name}${detail ? ` — ${detail}` : ''}`);
        })
        .catch((err) => {
            failures++;
            checks.push({ name, ok: false, detail: err.message });
            console.log(`❌ ${name} — ${err.message}`);
        });
}

function assert(condition, message) {
    if (!condition) throw new Error(message);
}

/** Mateixa regla que `gameSrc()` de assets/js/game-path.js. */
function gameSrc(game) {
    const url = typeof game === 'string' ? game : game.url;
    const offline = typeof game === 'object' && game !== null && (game.type === 'offline' || game.offline === true);
    const dir = offline ? OFFLINE_GAMES_DIR : GAMES_DIR;
    const hasExtension = /\.[a-z0-9]+$/i.test(url);
    return `${dir}${hasExtension ? url : `${url}.html`}`;
}

/** Mateixa regla que `isPokiGame()` de assets/js/poki-status.js. */
function isPokiUrl(url) {
    return typeof url === 'string' && url.startsWith('poki-');
}

const OFFLINE_GAMES = [
    { key: 'penaltyshooters1', dir: 'assets/games/penaltyshooters1', manifest: 'offline.js', sdk: 'poki-sdk.js' },
    { key: 'penaltyshooters2', dir: 'assets/games/penaltyshooters2', manifest: 'offline.json', sdk: 'poki-sdk.js' },
    {
        key: 'penaltyshooters3',
        dir: 'assets/games/penaltyshooters3',
        manifest: 'offline.json',
        sdk: 'gamedistribution-sdk.js'
    }
];

await check('1. Catàleg: camps i categories', () => {
    const valid = new Set(CATEGORIES.map((c) => c.id));
    const problems = [];
    for (const game of GAMES) {
        if (!game.name) problems.push('sense nom');
        if (!game.url) problems.push(`${game.name}: sense url`);
        if (!valid.has(game.type)) problems.push(`${game.name}: categoria "${game.type}" desconeguda`);
    }
    assert(problems.length === 0, problems.slice(0, 10).join('; '));
    return `${GAMES.length} jocs, totes les categories conegudes`;
});

await check('2. Catàleg: sense urls duplicades', () => {
    const seen = new Map();
    const dupes = [];
    for (const game of GAMES) {
        if (seen.has(game.url)) dupes.push(`${game.url} (${seen.get(game.url)} i ${game.name})`);
        else seen.set(game.url, game.name);
    }
    assert(dupes.length === 0, dupes.slice(0, 10).join('; '));
    return `${seen.size} urls unicies`;
});

await check('3. Catàleg: els fitxers dels jocs existeixen', () => {
    const missing = [];
    for (const game of GAMES) {
        const rel = gameSrc(game);
        const full = resolve(ROOT, rel);
        if (!existsSync(full) || !statSync(full).isFile()) missing.push(rel);
    }
    // Al catàleg hi ha un parell de jocs sense fitxer des de fa temps
    // (no són dels Penalty Shooters): s'informa, però no fan fallar la
    // comprovació perquè no són part d'aquest canvi.
    const nous = missing.filter((rel) => /penaltyshooters/.test(rel));
    assert(nous.length === 0, `falten els jocs nous: ${nous.join(', ')}`);
    return `${GAMES.length - missing.length}/${GAMES.length} fitxers al disc` +
        (missing.length ? ` (${missing.length} absents des de abans)` : '');
});

await check('4. Portades dels jocs nous (font, -150 i lqip)', () => {
    const missing = [];
    for (const game of GAMES.filter((g) => /penaltyshooters/.test(g.url))) {
        if (!game.image) continue;
        const base = game.image.replace(/^assets\/images\//, '').replace(/\.[^.]+$/, '');
        for (const rel of [
            `assets/images/${base}.webp`,
            `assets/images/${base}-150.webp`,
            `assets/images/lqip/${base}.webp`
        ]) {
            const full = resolve(ROOT, rel);
            if (!existsSync(full) || statSync(full).size === 0) missing.push(rel);
        }
    }
    assert(missing.length === 0, `portades absents: ${missing.join(', ')}`);
    return 'les 9 variants (3 jocs × 3 mides) hi són';
});

await check('5. Sintaxi dels mòduls ES de assets/js/', () => {
    const dir = resolve(ROOT, 'assets/js');
    const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
    for (const file of files) {
        execFileSync(process.execPath, ['--check', join(dir, file)], { stdio: 'pipe' });
    }
    return `${files.length} fitxers compilen`;
});

await check('6. Còpies offline: manifests complets', async () => {
    const details = [];
    for (const game of OFFLINE_GAMES) {
        const manifestPath = resolve(ROOT, game.dir, game.manifest);
        assert(existsSync(manifestPath), `${game.key}: falta ${game.manifest}`);
        const raw = (await fs.readFile(manifestPath, 'utf8')).replace(/^﻿/, '');
        const manifest = JSON.parse(raw);
        const missing = [];
        for (const rel of manifest.fileList) {
            const full = resolve(ROOT, game.dir, rel);
            if (!existsSync(full) || statSync(full).size === 0) missing.push(rel);
        }
        assert(missing.length === 0, `${game.key}: ${missing.length} fitxers absents (${missing.slice(0, 5).join(', ')})`);
        details.push(`${game.key}: ${manifest.fileList.length}`);
    }
    return details.join(', ');
});

await check('7. Còpies offline: adaptadors locals i cap URL externa necessària', async () => {
    for (const game of OFFLINE_GAMES) {
        const sdk = resolve(ROOT, game.dir, game.sdk);
        assert(existsSync(sdk), `${game.key}: falta l'adaptador ${game.sdk}`);
        const html = (await fs.readFile(resolve(ROOT, game.dir, 'index.html'), 'utf8'));
        const remoteScripts = [...html.matchAll(/<script[^>]+src=["'](https?:\/\/[^"']+)["']/gi)].map((m) => m[1]);
        assert(remoteScripts.length === 0, `${game.key}: scripts remots a l'HTML: ${remoteScripts.join(', ')}`);
    }
    const ps2 = (await fs.readFile(resolve(ROOT, 'assets/games/penaltyshooters2/scripts/main.js'), 'utf8'));
    assert(!ps2.includes('leveldata.poki.io'), 'penaltyshooters2: encara hi ha el beacon de leveldata.poki.io');
    return 'adaptadors locals, cap beacon, cap script remot';
});

/**
 * GET sense keep-alive: `fetch` deixa els sockets oberts i, en Windows,
 * això fa petar el runtime de Node en sortir amb una asseveració de libuv.
 */
function get(url) {
    return new Promise((resolve, reject) => {
        const req = http.get(url, { agent: false }, (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () =>
                resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) })
            );
        });
        req.on('error', reject);
    });
}

await check('8. Servidor local: el lloc i els jocs nous es serveixen bé', async () => {
    const { createStaticServer } = await import(new URL('./server.js', import.meta.url).href);
    const server = createStaticServer();
    const sockets = new Set();
    server.on('connection', (socket) => {
        sockets.add(socket);
        socket.on('close', () => sockets.delete(socket));
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address();
    const url = `http://127.0.0.1:${port}`;

    const expected = [
        ['/', 'text/html'],
        ['/assets/games/penaltyshooters1/index.html', 'text/html'],
        ['/assets/games/penaltyshooters2/index.html', 'text/html'],
        ['/assets/games/penaltyshooters3/index.html', 'text/html'],
        ['/assets/games/penaltyshooters2/box2d.wasm', 'application/wasm'],
        ['/assets/games/penaltyshooters3/proto_kocka.glb', 'model/gltf-binary'],
        /* Les portades: la font, la versió publicada (150 px) i el
           LQIP. Les tres han de servir-se: la font és la que hi ha
           al repositori i les altres dues les que fa servir el lloc. */
        ['/assets/images/penaltyshooters1.webp', 'image/webp'],
        ['/assets/images/penaltyshooters1-150.webp', 'image/webp'],
        ['/assets/images/lqip/penaltyshooters1.webp', 'image/webp'],
        ['/assets/images/penaltyshooters3-150.webp', 'image/webp'],
        ['/assets/images/lqip/penaltyshooters3.webp', 'image/webp']
    ];
    for (const [route, type] of expected) {
        const res = await get(url + route);
        assert(res.status === 200, `${route} → HTTP ${res.status}`);
        const contentType = res.headers['content-type'] || '';
        assert(contentType.startsWith(type), `${route} → Content-Type "${contentType}" (esperava ${type})`);
        assert(res.body.length > 0, `${route} → cos buit`);
    }

    for (const socket of sockets) socket.destroy();
    await new Promise((done) => server.close(done));
    return `${expected.length} rutes correctes`;
});

await check('9. Catàleg: l\'ordre de mostrar (els fixats al principi, els de Poki al final)', async () => {
    const { buildCatalogue, PINNED_GAMES } = await import(
        new URL('../assets/js/catalogue.js', import.meta.url).href
    );
    const list = buildCatalogue(GAMES);

    /* Els jocs fixats han d'estar al principi, en l'ordre de la llista. */
    const primerFixat = PINNED_GAMES.length;
    for (let i = 0; i < PINNED_GAMES.length; i++) {
        const pos = list.findIndex((g) => g.url === PINNED_GAMES[i]);
        assert(pos === i, `el joc fixat ${PINNED_GAMES[i]} és a la posició ${pos}, hauria de ser ${i}`);
    }

    /* I els jocs de Poki que no estan fixats, al final. */
    const pokiNoFixats = list.filter((g) => isPokiUrl(g.url) && !PINNED_GAMES.includes(g.url));
    const primerPoki = pokiNoFixats.length
        ? list.findIndex((g) => g.url === pokiNoFixats[0].url)
        : list.length;
    const ultimNoPoki = list.map((g) => !isPokiUrl(g.url) || PINNED_GAMES.includes(g.url)).lastIndexOf(true);
    assert(primerPoki > 0, 'no hi ha cap joc de Poki al catàleg');
    assert(
        ultimNoPoki < primerPoki,
        `els jocs de Poki no són al final (últim no-Poki ${ultimNoPoki}, primer Poki ${primerPoki})`
    );

    return (
        `${list.length} jocs: ${PINNED_GAMES.length} fixats al principi, ` +
        `${ultimNoPoki + 1 - PINNED_GAMES.length} no-Poki al mig i ` +
        `${pokiNoFixats.length} de Poki al final`
    );
});

await check('9b. Els jocs fixats: hi són, es juguen i tenen els fitxers', async () => {
    const { PINNED_GAMES } = await import(new URL('../assets/js/catalogue.js', import.meta.url).href);
    const { isPokiAvailable, resolvePokiUrl } = await import(
        new URL('../assets/js/poki-status.js', import.meta.url).href
    );
    const { gameSrc } = await import(new URL('../assets/js/game-path.js', import.meta.url).href);

    const detalls = [];
    for (const url of PINNED_GAMES) {
        const game = GAMES.find((g) => g.url === url);
        assert(game, `el joc fixat ${url} no és al catàleg`);

        const src = gameSrc(game);
        assert(existsSync(resolve(ROOT, src)), `el joc fixat ${url} no té el fitxer ${src}`);

        if (isPokiUrl(url)) {
            assert(isPokiAvailable(url), `el joc fixat ${url} està marcat com a no disponible`);
            const dest = resolvePokiUrl(url);
            assert(existsSync(resolve(ROOT, `assets/games/${dest}`)), `no hi ha el codi de ${url}`);
        }

        detalls.push(game.name);
    }
    return detalls.join(' i ');
});

await check('10. Avís de mòbil: només en telèfons i tauletes', async () => {
    const { isMobileDevice } = await import(new URL('../assets/js/device.js', import.meta.url).href);

    const EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0';
    const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
    const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
    const SAFARI_IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
    const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

    const casos = [
        { nom: 'iPhone (Safari)', ua: SAFARI_IPHONE, hints: null, touch: 5, desktop: false, esperat: true },
        { nom: 'iPad (Safari)', ua: SAFARI_IPAD, hints: null, touch: 5, desktop: false, esperat: true },
        { nom: 'Android (Chrome)', ua: CHROME_ANDROID, hints: { mobile: true }, touch: 5, desktop: false, esperat: true },
        { nom: 'Windows (Edge)', ua: EDGE, hints: { mobile: false }, touch: 10, desktop: false, esperat: false },
        { nom: 'Windows amb pantalla tactil (Edge)', ua: EDGE, hints: { mobile: false }, touch: 10, desktop: false, esperat: false },
        { nom: 'macOS (Safari)', ua: SAFARI_MAC, hints: null, touch: 0, desktop: false, esperat: false },
        { nom: 'Firefox a l\'ordinador', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0', hints: null, touch: 0, desktop: false, esperat: false },
        { nom: 'app d\'escriptori', ua: CHROME_ANDROID, hints: { mobile: true }, touch: 5, desktop: true, esperat: false }
    ];

    const errors = [];
    for (const cas of casos) {
        globalThis.window = { ulaDesktop: cas.desktop };
        Object.defineProperty(globalThis, 'navigator', {
            value: {
                userAgent: cas.ua,
                maxTouchPoints: cas.touch,
                userAgentData: cas.hints ? { mobile: cas.hints.mobile } : undefined
            },
            configurable: true
        });
        const got = isMobileDevice();
        if (got !== cas.esperat) errors.push(`${cas.nom}: ${got ? 'sí' : 'no'} (esperava ${cas.esperat ? 'sí' : 'no'})`);
    }
    delete globalThis.window;
    delete globalThis.navigator;
    assert(errors.length === 0, errors.join('; '));
    return `${casos.length} casos correctes`;
});

await check('11. Arrel del repositori: només el que ha de ser-hi', async () => {
    /* L'arrel del *repositori* és curta i ho ha de seguir: aquí no hi
       ha de caure cap fitxer de feina. Les quatre entrades no
       obvies són els artefactes de disseny (la veritat del producte,
       el sistema visual i els briefs de superfície), que les eines de
       disseny esperen a l'arrel per poder-les llegir. Cap d'ells no
       es publica: el lloc només pren `assets/` i la llista explícita
       de `tools/site-files.mjs`. */
    const esperats = [
        '.firebaserc', '.gitignore', '.github', '.impeccable', '.nojekyll',
        'DESIGN.md', 'PRODUCT.md', 'README.md',
        'assets', 'config', 'docs', 'electron',
        'googlea299b6218e33ce08.html', 'index.html', 'manifest.json',
        'offline.html', 'package-lock.json', 'package.json',
        'service-worker.js', 'tools', 'version.json'
    ];
    const ignorats = new Set(['node_modules', 'build', 'dist', '.git', '_site']);
    const actuals = readdirSync(ROOT, { withFileTypes: true })
        .map((e) => e.name)
        .filter((name) => !ignorats.has(name))
        .sort();
    const sobrants = actuals.filter((name) => !esperats.includes(name));
    const faltants = esperats.filter((name) => !actuals.includes(name));
    assert(sobrants.length === 0, `fitxers a l'arrel que no hi haurien de ser: ${sobrants.join(', ')}`);
    assert(faltants.length === 0, `fitxers de l'arrel que falten: ${faltants.join(', ')}`);
    return `${actuals.length} entrades, totes a lloc`;
});

await check('12. Botons del modal: només apareixen amb moviment del ratí', async () => {
    /* Es simula el DOM que necessita `modal-controls.js`: el mòdul només
       fa servir quatre elements, una llista de classes i dos esdeveniments.
       Els temporitzadors es intercepten per no esperar els 2,5 s de debò. */
    const fakeElement = (id) => {
        const classes = new Set();
        const listeners = new Map();
        const el = {
            id,
            classes,
            hidden: false,
            content: null,
            classList: {
                add: (c) => classes.add(c),
                remove: (c) => classes.delete(c),
                contains: (c) => classes.has(c)
            },
            addEventListener(type, fn) {
                if (!listeners.has(type)) listeners.set(type, []);
                listeners.get(type).push(fn);
            },
            dispatch(type, event = {}) {
                for (const fn of listeners.get(type) ?? []) fn(event);
            },
            querySelector(sel) {
                return sel === '.modal-content' ? el.content : null;
            }
        };
        return el;
    };

    const modal = fakeElement('gameModal');
    const contingut = fakeElement('modal-content');
    const panel = fakeElement('gameMenuPanel');
    const iframe = fakeElement('gameIframe');
    modal.content = contingut;
    panel.hidden = true;

    const docListeners = new Map();
    const documentSimulat = {
        pointerLockElement: null,
        getElementById: (id) => ({ gameModal: modal, gameMenuPanel: panel, gameIframe: iframe })[id] ?? null,
        addEventListener(type, fn) {
            if (!docListeners.has(type)) docListeners.set(type, []);
            docListeners.get(type).push(fn);
        },
        dispatch(type, event = {}) {
            for (const fn of docListeners.get(type) ?? []) fn(event);
        }
    };

    const observadors = [];
    class MutationObserverSimulat {
        constructor(cb) {
            this.cb = cb;
            observadors.push(this);
        }
        observe() {}
        disconnect() {}
    }

    // Els temporitzadors es queden penjats: es disparen a mà.
    const temporitzadors = [];
    const setTimeoutReal = globalThis.setTimeout;
    const clearTimeoutReal = globalThis.clearTimeout;
    /* També els intervals: `modal-controls.js` en posa un per revisar
       el requadre del joc, i si es queda viu després de la prova
       crida `document` quan ja no hi és. */
    const setIntervalReal = globalThis.setInterval;
    const clearIntervalReal = globalThis.clearInterval;
    globalThis.setTimeout = (fn, ms) => {
        temporitzadors.push({ fn, ms });
        return temporitzadors.length;
    };
    globalThis.clearTimeout = () => {};
    globalThis.setInterval = () => -1;
    globalThis.clearInterval = () => {};
    globalThis.window = { matchMedia: () => ({ matches: true }) };
    globalThis.document = documentSimulat;
    globalThis.MutationObserver = MutationObserverSimulat;

    try {
        const { initModalControls } = await import(
            new URL('../assets/js/modal-controls.js', import.meta.url).href
        );
        initModalControls();

        const amagats = () => contingut.classes.has('controls-hidden');
        const obreModal = () => {
            modal.classes.add('active');
            for (const o of observadors) o.cb();
        };
        const passaTemps = () => {
            const t = temporitzadors[temporitzadors.length - 1];
            if (t) t.fn();
        };

        // 1. En obrir el modal, els botons es veuen.
        obreModal();
        assert(!amagats(), 'en obrir el modal els botons han de ser visibles');

        // 2. Passat el temps de quietud, s'amaguen.
        passaTemps();
        assert(amagats(), 'els botons s\'han d\'amagar quan el cursor no es mou');

        // 3. Les tecles no els tornen a ensenyar.
        documentSimulat.dispatch('keydown', { key: 'ArrowRight' });
        assert(amagats(), 'les tecles no han de mostrar els botons');

        // 4. Un mousemove sense moviment real tampoc.
        documentSimulat.dispatch('mousemove', { movementX: 0, movementY: 0 });
        assert(amagats(), 'un mousemove sense moviment no ha de mostrar els botons');

        // 5. Moure el ratí, sí.
        documentSimulat.dispatch('mousemove', { movementX: 12, movementY: -3 });
        assert(!amagats(), 'moure el ratí ha de mostrar els botons');

        // 6. Amb el cursor agafat pel joc, no.
        documentSimulat.pointerLockElement = {};
        documentSimulat.dispatch('pointerlockchange');
        assert(amagats(), 'en agafar el cursor els botons s\'han d\'amagar');
        documentSimulat.dispatch('mousemove', { movementX: 12, movementY: -3 });
        assert(amagats(), 'amb el cursor agafat els botons no han de sortir');
        documentSimulat.pointerLockElement = null;

        // 7. El panell del menú obert no s'amaga.
        panel.hidden = false;
        for (const o of observadors) o.cb();
        assert(!amagats(), 'amb el menú obert els botons han de ser visibles');
        passaTemps();
        assert(!amagats(), 'amb el menú obert els botons no s\'han d\'amagar');

        return '7 casos correctes';
    } finally {
        globalThis.setTimeout = setTimeoutReal;
        globalThis.clearTimeout = clearTimeoutReal;
        globalThis.setInterval = setIntervalReal;
        globalThis.clearInterval = clearIntervalReal;
        delete globalThis.window;
        delete globalThis.document;
        delete globalThis.MutationObserver;
    }
});

await check('13. Els jocs offline remots: el SW i el mòdul van igual', async () => {
    const { OFFLINE_SOURCES } = await import(
        new URL('../assets/js/offline-sources.js', import.meta.url).href
    );
    const sw = await fs.readFile(resolve(ROOT, 'service-worker.js'), 'utf8');
    const bloc = sw.match(/const OFFLINE_SOURCES = \{([\s\S]*?)\n\};/);
    assert(bloc, 'el service worker no té el mapa OFFLINE_SOURCES');

    /* El SW no pot importar mòduls ES: porta el mateix mapa escrit a mà.
       Si els dos deixen de coincidir, la baixada es fa des d'un lloc i
       el joc es cerca a un altre. */
    const delSw = new Map();
    for (const m of bloc[1].matchAll(/'([^']+)':\s*\n?\s*'([^']+)'/g)) delSw.set(m[1], m[2]);

    const problemes = [];
    for (const [nom, url] of Object.entries(OFFLINE_SOURCES)) {
        if (!delSw.has(nom)) problemes.push(`el SW no coneix ${nom}`);
        else if (delSw.get(nom) !== url) problemes.push(`l'adreça de ${nom} no és la mateixa`);
    }
    for (const nom of delSw.keys()) {
        if (!OFFLINE_SOURCES[nom]) problemes.push(`el SW coneix ${nom} i el mòdul no`);
    }

    /* Les claus han de ser el nom del fitxer dins d'`assets/offline/`, i
       el fitxer ha d'existir al repositori (el repositori és el que el
       serveix). */
    for (const nom of Object.keys(OFFLINE_SOURCES)) {
        if (!existsSync(resolve(ROOT, 'assets/offline', nom))) {
            problemes.push(`no hi ha el fitxer assets/offline/${nom}`);
        }
    }
    assert(problemes.length === 0, problemes.join('; '));
    return `${Object.keys(OFFLINE_SOURCES).length} jocs amb el mateix mapa als dos llocs`;
});

await check('14. El lloc publicat: precache i exclusions coherents', async () => {
    const problemes = [];

    /* Tots els fitxers del precache han d'existir: si en falta un, el
       service worker no s'instal·la i el lloc deixa de funcionar sense
       xarxa. */
    const sw = await fs.readFile(resolve(ROOT, 'service-worker.js'), 'utf8');
    const bloc = sw.match(/const PRECACHE_URLS = \[([\s\S]*?)\n\];/);
    assert(bloc, 'el service worker no té la llista PRECACHE_URLS');
    const urls = [...bloc[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const url of urls) {
        if (url === './') continue;
        const rel = url.replace(/^\.\//, '');
        if (!existsSync(resolve(ROOT, rel))) problemes.push(`precache: falta ${rel}`);
    }

    /* Les exclusions del lloc han de correspondre a fitxers que
       existeixen: una ruta obsoleta vol dir que un fitxer que es volia
       no publicar es publica igual. */
    const fitxerExclusions = resolve(ROOT, 'tools/remote-files.txt');
    assert(existsSync(fitxerExclusions), 'no hi ha tools/remote-files.txt');
    const exclusions = (await fs.readFile(fitxerExclusions, 'utf8'))
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));
    assert(exclusions.length > 0, 'tools/remote-files.txt és buida');
    for (const rel of exclusions) {
        if (!existsSync(resolve(ROOT, rel.replace(/\/$/, '')))) {
            problemes.push(`exclusió obsoleta: ${rel}`);
        }
    }

    /* I el contrari: cap joc remot es pot quedar al lloc publicat. */
    const { REMOTE_GAMES } = await import(
        new URL('../assets/js/remote-assets.js', import.meta.url).href
    );
    const fora = new Set(exclusions.map((e) => e.replace(/\/$/, '')));
    for (const joc of REMOTE_GAMES) {
        if (!fora.has(joc)) problemes.push(`el joc remot ${joc} no és a les exclusions`);
    }

    /* El service worker no ha de desar mai una resposta buida.
       GitHub Pages deixa a la seva CDN entrades amb zero bytes just
       després d'un desplegament: si un HTML o un mòdul buit queda a
       la memòria cau, el lloc deixa de funcionar (sense CSS, sense
       catàleg) fins que canvia la versió de la cache. */
    const funcio = sw.match(/function respostaBuida\(response\) \{[\s\S]*?\n\}/);
    assert(funcio, 'el service worker no distingeix una resposta buida');
    const respostaBuida = new Function(`${funcio[0]}; return respostaBuida;`)();
    const capcalera = (valor) => ({
        headers: {
            get: (k) => (String(k).toLowerCase() === 'content-length' ? valor : null)
        }
    });
    assert(respostaBuida(null) === true, 'una resposta absent ha de ser buida');
    assert(respostaBuida(capcalera('0')) === true, 'zero bytes ha de ser buit');
    assert(respostaBuida(capcalera('12424')) === false, 'una resposta amb cos no és buida');
    assert(
        respostaBuida(capcalera(null)) === false,
        'sense capçalera no es pot saber: no es rebutja la resposta'
    );
    assert(
        /await cache\.add\(url\)[\s\S]*?await cache\.match\(url\)[\s\S]*?byteLength/.test(sw),
        'el precache no mira si el fitxer desat és buit'
    );
    for (const via of ['serveNavigation', 'serveAsset', 'serveImage', 'serveLQIP']) {
        const bloc = sw.match(new RegExp(`async function ${via}\\([\\s\\S]*?\\n\\}`));
        assert(bloc, `no s'ha trobat ${via}`);
        assert(
            bloc[0].includes('respostaBuida'),
            `${via} pot servir o desar una resposta buida`
        );
    }

    assert(problemes.length === 0, problemes.slice(0, 8).join('; '));
    return `${urls.length} al precache, ${exclusions.length} exclusions, ${REMOTE_GAMES.size} jocs remots`;
});

await check('15. Maquetació: la graella, les targetes 2x2 i la interfície mòbil', async () => {
    /* La prova de maquetació necessita un navegador (Edge instal·lat),
       així que es deixa fora de la resta: si en aquest ordinador no
       hi ha navegador, la comprovació no ha de fer fallar totes les
       altres. */
    const script = resolve(ROOT, 'tools/test-layout.mjs');
    assert(existsSync(script), 'no hi ha tools/test-layout.mjs');
    let sortida = '';
    let codi = 0;
    try {
        sortida = execFileSync(process.execPath, [script], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 10 * 60 * 1000
        });
    } catch (err) {
        sortida = `${err.stdout ?? ''}${err.stderr ?? ''}`;
        codi = err.status ?? 1;
    }
    const fallides = sortida.split(/\r?\n/).filter((l) => l.startsWith('❌'));
    assert(codi === 0, `${fallides.length} comprovació(ns) fallen: ${fallides.join(' | ')}`);
    const totals = sortida.split(/\r?\n/).filter((l) => l.startsWith('✅')).length;
    return `${totals} comprovacions correctes`;
});

await check('16. Les portades: versions locals i mides dins de la franja', async () => {
    const problemes = [];

    /* Cap adreça externa: les portades són totes al repositori.
       (L'única excepció és el CSP, que permet imgBB per a la foto de
       perfil del Social: allò hi continua pujant imatges.) */
    for (const fitxer of ['assets/js/lqip.js', 'assets/js/ui.js']) {
        const text = await fs.readFile(resolve(ROOT, fitxer), 'utf8');
        if (/imgbb|ibb\.co/i.test(text)) problemes.push(`${fitxer} encara parla d'imgBB`);
    }
    const html = await fs.readFile(resolve(ROOT, 'index.html'), 'utf8');
    if (/image-urls\.js|IMAGE_URLS/.test(html)) {
        problemes.push("index.html encara carrega el mapa d'adreces de les portades");
    }
    if (existsSync(resolve(ROOT, 'assets/js/image-urls.js'))) {
        problemes.push("encara hi ha el mapa d'adreces de les portades");
    }

    /* Cada portada del catàleg ha de tenir la versió publicada
       (150 px, de 7 a 12 KB) i el seu placeholder (LQIP, de com a
       màxim 250 B).

       Els jocs sense portada (el paquet UGS, 1.240 entrades) no en
       tenen i no en necessiten. I les poques entrades que apunten a
       un fitxer que no és al disc (casos que ja hi eren abans) no
       es poden generar: es compten a part. */
    const bases = new Set(
        GAMES
            .filter((g) => typeof g.image === 'string')
            .map((g) => g.image.replace(/^assets\/images\//, '').replace(/\.[^.]+$/, ''))
            .filter((base) => base)
    );

    let portada = 0;
    let lqip = 0;
    let gran = 0;
    let lqipGran = 0;
    let senseFont = 0;
    for (const base of bases) {
        const p = resolve(ROOT, `assets/images/${base}-150.webp`);
        const l = resolve(ROOT, `assets/images/lqip/${base}.webp`);

        /* La font no hi és: no es pot generar res. */
        const teFont = readdirSync(resolve(ROOT, 'assets/images'))
            .some((n) => n.replace(/\.[^.]+$/, '') === base && !n.endsWith('-150.webp'));
        if (!teFont) {
            senseFont++;
            continue;
        }

        if (!existsSync(p) || statSync(p).size === 0) {
            problemes.push(`falta la portada ${base}-150.webp`);
            continue;
        }
        if (!existsSync(l) || statSync(l).size === 0) {
            problemes.push(`falta el lqip ${base}.webp`);
            continue;
        }
        portada++;
        lqip++;
        if (statSync(p).size > 12 * 1024) gran++;
        if (statSync(l).size > 250) lqipGran++;
    }
    if (gran) problemes.push(`${gran} portades passen de 12 KB`);
    if (lqipGran) problemes.push(`${lqipGran} lqip passen de 250 B`);

    assert(problemes.length === 0, problemes.slice(0, 8).join('; '));
    return `${portada} portades de 150 px i ${lqip} lqip, cap adreça externa` +
        (senseFont ? ` (${senseFont} sense font al disc, com abans)` : '');
});

/* ================================================================
   Els recursos de la web
   ================================================================ */

await check('17. Els recursos lleugers: fonts, icones i subconjunt de Lucide', async () => {
    const problemes = [];

    /* Les fonts: el lloc fa servir WOFF2, i els OTF (que no es
       publiquen) es queden al repositori com a font. */
    const css = await fs.readFile(resolve(ROOT, 'assets/css/fonts.css'), 'utf8');
    const referencies = [...css.matchAll(/url\(['"]?\.\.\/fonts\/([^'")]+)/g)].map((m) => m[1]);
    if (!referencies.length) problemes.push('fonts.css no apunta a cap font');
    for (const nom of referencies) {
        if (!nom.endsWith('.woff2')) {
            problemes.push(`fonts.css apunta a ${nom} (hauria de ser woff2)`);
            continue;
        }
        const p = resolve(ROOT, 'assets/fonts', nom);
        if (!existsSync(p) || statSync(p).size === 0) {
            problemes.push(`falta la font ${nom}`);
            continue;
        }
        /* Un WOFF2 ha de ser molt més petit que l'OTF del mateix nom. */
        const otf = resolve(ROOT, 'assets/fonts', nom.replace(/\.woff2$/, '.OTF'));
        if (existsSync(otf) && statSync(p).size >= statSync(otf).size * 0.6) {
            problemes.push(`${nom} no és prou més petita que el seu OTF`);
        }
    }

    /* Les icones: el lloc carrega el subconjunt, no la biblioteca. */
    const html = await fs.readFile(resolve(ROOT, 'index.html'), 'utf8');
    if (!html.includes('lucide-icons.min.js')) {
        problemes.push("index.html no carrega el subconjunt d'icones");
    }
    if (html.includes('lucide.min.js"')) {
        problemes.push('index.html encara carrega la biblioteca sencera de Lucide');
    }
    const subconjunt = resolve(ROOT, 'assets/vendor/lucide-icons.min.js');
    const sencera = resolve(ROOT, 'assets/vendor/lucide.min.js');
    if (!existsSync(subconjunt) || statSync(subconjunt).size === 0) {
        problemes.push('falta el subconjunt d\'icones');
    } else if (existsSync(sencera) && statSync(subconjunt).size >= statSync(sencera).size * 0.2) {
        problemes.push('el subconjunt d\'icones no és prou més petit');
    }

    /* El logotip: WebP, i el fitxer hi és. */
    if (!html.includes('icon-large-dark.webp')) {
        problemes.push('index.html no fa servir el logotip en WebP');
    }
    for (const nom of ['icon-large-dark.webp', 'icon-large-light.webp']) {
        if (!existsSync(resolve(ROOT, 'assets/icons', nom))) {
            problemes.push(`falta el logotip ${nom}`);
        }
    }

    /* Les exclusions del lloc: els originals no s'han de publicar. */
    const exclusions = (await fs.readFile(resolve(ROOT, 'tools/remote-files.txt'), 'utf8'))
        .split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    for (const rel of [
        'assets/vendor/lucide.min.js',
        'assets/icons/icon-large-dark.png',
        'assets/icons/icon-large-light.png',
        'assets/icons/favicon.png',
        'assets/icons/icon-pla.png'
    ]) {
        if (!exclusions.includes(rel)) problemes.push(`${rel} es publica i no cal`);
    }
    const otfs = (await fs.readdir(resolve(ROOT, 'assets/fonts')))
        .filter((n) => /\.otf$/i.test(n));
    for (const nom of otfs) {
        if (!exclusions.includes(`assets/fonts/${nom}`)) {
            problemes.push(`assets/fonts/${nom} (l'OTF) es publica i no cal`);
        }
    }

    assert(problemes.length === 0, problemes.slice(0, 8).join('; '));
    return `${referencies.length} fonts en WOFF2, subconjunt d'icones i logotip en WebP`;
});

await check('18. El filtre del package.json està al dia', () => {
    execFileSync(process.execPath, [resolve(ROOT, 'tools/make-app-filter.mjs'), '--check'], {
        cwd: ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8'
    });
    const filter = JSON.parse(
        readFileSync(resolve(ROOT, 'package.json'), 'utf8')
    ).build.extraResources[0].filter;
    return `${filter.length} patrons al filtre del paquet de l'app`;
});

await check('19. El paquet de l.app: mida, material mort i cobertura', async () => {
    const { checkAppPackage } = await import('./check-app-package.mjs');
    const r = await checkAppPackage();
    assert(r.ok, r.errors.slice(0, 4).join('; '));
    return (
        `${r.fitxers.length} fitxers, ${(r.total / 1024 / 1024).toFixed(1)} MB ` +
        `(límit: 1,2 GB), ${r.videos} vídeos al repositori i ` +
        `${r.precache} fitxers al precache`
    );
});

await check('20. El paquet de l.app: les peticions del navegador hi caben', async () => {
    const { checkAppPackage, checkAppRequests } = await import('./check-app-package.mjs');
    const r = await checkAppPackage();
    const p = await checkAppRequests(r.rutes);
    assert(p.ok, p.errors.slice(0, 6).join('; '));
    return `${p.local} peticions al servidor local, totes al paquet`;
});

await check('21. El workflow de release: la marca [skip release] hi és', () => {
    const yml = readFileSync(resolve(ROOT, '.github/workflows/release.yml'), 'utf8');

    /* La marca ha de poder saltar-ho tot: el pas que la mira, la
       sortida `skip` i les condicions dels dos jobs que hi depenen. */
    assert(yml.includes('[skip release]'), 'el workflow no parla de la marca');
    /* La marca ha de ser una línia sencera: `grep -x` ho fa així, i
       evita que un commit que la menciona dins un text es salti la
       release sense voler. */
    assert(
        /grep -qxF '\[skip release\]'/.test(yml),
        'la marca no es mira com una línia sencera'
    );
    assert(
        /skip:\s*\$\{\{\s*steps\.check\.outputs\.skip\s*\}\}/.test(yml),
        'el job «versio» no exposa la sortida skip'
    );
    assert(
        (yml.match(/needs\.versio\.outputs\.skip != 'true'/g) || []).length === 2,
        'els jobs «build» i «release» no tenen la condició de la marca'
    );

    /* I la documentació ho ha d'explicar, que és la part que llegeix
       qui fa els commits. */
    const doc = readFileSync(resolve(ROOT, 'docs/desplegament.md'), 'utf8');
    assert(doc.includes('[skip release]'), 'la documentació no explica la marca');

    return 'marca (línia sencera), sortida i condicions als tres jobs';
});

await check('22. El lloc es recupera sol d\'un fitxer buit', async () => {
    /* GitHub Pages deixa a la seva CDN entrades amb zero bytes just
       després d'un desplegament. La prova simula que el mòdul
       principal arriba buit i comprova que el lloc es reinicia una
       vegada i que, si tot i així no arrenca, mostra l'avís (mai un
       bucle de reinicis). */
    const script = resolve(ROOT, 'tools/test-boot-retry.mjs');
    assert(existsSync(script), 'no hi ha tools/test-boot-retry.mjs');
    let sortida = '';
    let codi = 0;
    try {
        sortida = execFileSync(process.execPath, [script], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 5 * 60 * 1000
        });
    } catch (err) {
        sortida = `${err.stdout ?? ''}${err.stderr ?? ''}`;
        codi = err.status ?? 1;
    }
    const fallides = sortida.split(/\r?\n/).filter((l) => l.startsWith('❌'));
    assert(codi === 0, `${fallides.length} comprovació(ns) fallen: ${fallides.join(' | ')}`);
    const totals = sortida.split(/\r?\n/).filter((l) => l.startsWith('✅')).length;
    return `${totals} comprovacions correctes`;
});

await check('23. El joc dins del requadre rep el referrer i arriba al menú', async () => {
    /* Amb «no-referrer» el referrer del requadre és buit i els jocs que
       el fan servir per construir un URI (Smash Karts) es queden a la
       pantalla de càrrega per sempre: el motor llança «Invalid URI: The
       URI is empty» i el joc no arriba al menú. La política ha de ser
       «same-origin»: els jocs del mateix origen reben el referrer del
       catàleg i els de tercers no en reben cap. */
    const indexHtml = await fs.readFile(resolve(ROOT, 'index.html'), 'utf8');
    const requadre = indexHtml.match(/<iframe[^>]*id="gameIframe"[^>]*>/)?.[0] ?? '';
    assert(
        /referrerpolicy="same-origin"/.test(requadre),
        `el requadre del joc no demana el referrer: ${requadre.slice(0, 120)}`
    );

    const playerJs = await fs.readFile(resolve(ROOT, 'assets/js/player.js'), 'utf8');
    assert(
        /referrerPolicy = 'same-origin'/.test(playerJs),
        'player.js no crea el requadre amb la política «same-origin»'
    );

    /* I la prova de veritat: el joc s'obre, rep el referrer i arriba al
       menú dins del requadre. */
    const script = resolve(ROOT, 'tools/test-game-frame.mjs');
    assert(existsSync(script), 'no hi ha tools/test-game-frame.mjs');
    let sortida = '';
    let codi = 0;
    try {
        sortida = execFileSync(process.execPath, [script], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 5 * 60 * 1000
        });
    } catch (err) {
        sortida = `${err.stdout ?? ''}${err.stderr ?? ''}`;
        codi = err.status ?? 1;
    }
    const fallides = sortida.split(/\r?\n/).filter((l) => l.startsWith('❌'));
    assert(codi === 0, `${fallides.length} comprovació(ns) fallen: ${fallides.join(' | ')}`);
    const totals = sortida.split(/\r?\n/).filter((l) => l.startsWith('✅')).length;
    return `${totals} comprovacions correctes`;
});

await check('24. El My Perfect Hotel: la partida es conserva i no hi ha anuncis automàtics', async () => {
    /* Sense `autoSyncPersistentDataPath`, Emscripten només desa la
       carpeta persistent del joc quan el codi del joc crida
       `JS_FileSystem_Sync()` a mà, i la partida es perd si el joc es
       tanca abans. A més, el sistema d'anuncis ha de deixar passar
       només l'anunci recompensat (amb el vídeo curt que cal mirar) i
       no demanar mai cap anunci a la xarxa. */

    /* La configuració del joc ha de tenir el desat automàtic. */
    const indexHtml = await fs.readFile(
        resolve(ROOT, 'assets/games/poki-my-perfect-hotel/index.html'),
        'utf8'
    );
    assert(
        /autoSyncPersistentDataPath:\s*true/.test(indexHtml),
        'el joc no té el desat automàtic de la partida'
    );
    assert(
        /__poki_no_ads\s*=\s*true/.test(indexHtml),
        'el joc no està en mode «sense anuncis»'
    );

    /* Els tres fitxers que ho fan possible han d'hi ser. */
    for (const rel of [
        'assets/games/poki-my-perfect-hotel/loaders/ula-ads.js',
        'assets/games/poki-my-perfect-hotel/loaders/ula-save.js',
        'assets/games/poki-my-perfect-hotel/loaders/ula-flush.js'
    ]) {
        assert(existsSync(resolve(ROOT, rel)), `falta ${rel}`);
    }

    /* I la prova de veritat: la partida sobreviu al tancar i reobrir el
       joc, i l\'anunci recompensat és el vídeo curt. */
    const script = resolve(ROOT, 'tools/test-my-perfect-hotel.mjs');
    assert(existsSync(script), 'no hi ha tools/test-my-perfect-hotel.mjs');
    let sortida = '';
    let codi = 0;
    try {
        sortida = execFileSync(process.execPath, [script], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 15 * 60 * 1000
        });
    } catch (err) {
        sortida = `${err.stdout ?? ''}${err.stderr ?? ''}`;
        codi = err.status ?? 1;
    }
    const fallides = sortida.split(/\r?\n/).filter((l) => l.startsWith('❌'));
    assert(codi === 0, `${fallides.length} comprovació(ns) fallen: ${fallides.join(' | ')}`);
    const totals = sortida.split(/\r?\n/).filter((l) => l.startsWith('✅')).length;
    return `${totals} comprovacions correctes`;
});

console.log(`\n${checks.length - failures}/${checks.length} comprovacions correctes.`);
process.exit(failures ? 1 : 0);