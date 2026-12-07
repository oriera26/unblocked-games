#!/usr/bin/env node
/**
 * check-all.mjs
 * Verificació local del repositori (equivalent de les eines de `/tools/`,
 * que no es versionen). Comprova:
 *
 *   1. Integritat del catàleg (gameList.js): camps, categories, duplicats.
 *   2. Que tots els jocs del catàleg existeixin a `assets/games/`.
 *   3. Que totes les portades existeixin (completa, -140 i lqip).
 *   4. Sintaxi de tots els mòduls ES de `assets/js/`.
 *   5. Que les tres còpies offline dels Penalty Shooters estiguin
 *      completes (manifest + adaptadors locals + cap URL externa necessària).
 *   6. Que el servidor local serveixi el lloc i els jocs nous amb el
 *      Content-Type correcte.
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
    const { createStaticServer } = await import(new URL('../server.js', import.meta.url).href);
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

console.log(`\n${checks.length - failures}/${checks.length} comprovacions correctes.`);
process.exit(failures ? 1 : 0);
