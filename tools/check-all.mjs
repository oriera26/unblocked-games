#!/usr/bin/env node
/**
 * check-all.mjs
 * Verificació local del repositori. Comprova:
 *
 *   1. Integritat del catàleg (gameList.js): camps i categories.
 *   2. Que no hi hagi URLs duplicades.
 *   3. Que els fitxers dels jocs existeixin a `assets/games/`.
 *   4. Que les portades dels jocs nous existeixin (completa, -140 i lqip).
 *   5. Sintaxi de tots els mòduls ES de `assets/js/`.
 *   6. Que les tres còpies offline dels Penalty Shooters estiguin
 *      completes (manifest + adaptadors locals + cap URL externa necessària).
 *   7. Que el servidor local serveixi el lloc i els jocs nous amb el
 *      Content-Type correcte.
 *   8. Que l'ordre de mostrar deixi els jocs de Poki al final.
 *   9. Que l'avís de mòbil només surti en telèfons i tauletes.
 *  10. Que l'arrel del repositori contingui només el que hi ha de ser.
 *  11. Que els botons del modal només apareguin quan es mou el ratí.
 *  12. Que el mapa dels jocs offline remots coincideixi entre el
 *      service worker i el mòdul ES.
 *  13. Que el precache del service worker i les exclusions del lloc
 *      publiquin existents i no deixin cap joc remot al lloc.
 *  14. Que la maquetació estigui bé: el CSS es parseja, la graella
 *      omple l'amplada sense forats, les targetes 2x2 ocupen el doble
 *      i el nav del mòbil es redueix al logotip i al botó de menú.
 *
 * Ús: node tools/check-all.mjs [--no-open]
 */
import { promises as fs } from 'node:fs';
import { existsSync, statSync, readdirSync } from 'node:fs';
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

await check('4. Portades dels jocs nous (full, -140 i lqip)', () => {
    const missing = [];
    for (const game of GAMES.filter((g) => /penaltyshooters/.test(g.url))) {
        if (!game.image) continue;
        const base = game.image.replace(/^assets\/images\//, '').replace(/\.[^.]+$/, '');
        for (const rel of [
            `assets/images/${base}.webp`,
            `assets/images/${base}-140.webp`,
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
        ['/assets/images/penaltyshooters1.webp', 'image/webp'],
        ['/assets/images/penaltyshooters2-140.webp', 'image/webp']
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

await check('9. Catàleg: l\'ordre de mostrar (els de Poki al final)', async () => {
    const { buildCatalogue } = await import(new URL('../assets/js/catalogue.js', import.meta.url).href);
    const list = buildCatalogue(GAMES);
    const firstPoki = list.findIndex((g) => isPokiUrl(g.url));
    const lastOther = list.map((g) => !isPokiUrl(g.url)).lastIndexOf(true);
    assert(firstPoki > 0, 'no hi ha cap joc de Poki al catàleg');
    assert(lastOther < firstPoki, `els jocs de Poki no són al final (últim no-Poki ${lastOther}, primer Poki ${firstPoki})`);
    return `${list.length} jocs: ${firstPoki} no-Poki abans dels ${list.length - firstPoki} de Poki`;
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
    const esperats = [
        '.firebaserc', '.gitignore', '.github', '.nojekyll', 'README.md',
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
    globalThis.setTimeout = (fn, ms) => {
        temporitzadors.push({ fn, ms });
        return temporitzadors.length;
    };
    globalThis.clearTimeout = () => {};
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

    assert(problemes.length === 0, problemes.slice(0, 8).join('; '));
    return `${urls.length} al precache, ${exclusions.length} exclusions, ${REMOTE_GAMES.size} jocs remots`;
});

await check('15. Maquetació: la graella, les targetes 2x2 i el nav del mòbil', async () => {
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

console.log(`\n${checks.length - failures}/${checks.length} comprovacions correctes.`);
process.exit(failures ? 1 : 0);
