#!/usr/bin/env node
/**
 * test-remote-games.mjs · prova end-to-end dels jocs remots.
 *
 * Un servidor que serveix el repositori però dona 404 als jocs
 * remots, com passa al lloc publicat (no hi caben). Amb això es proves
 * que el reproductor detecta que el joc no hi és, carrega el
 * carregador, baixa el joc del repositori i el fa jugar.
 *
 * També prova que un joc normal (que sí que hi és) es continua
 * carregant des del lloc, sense passar pel carregador.
 *
 * Cal el navegador Edge instal·lat (s'obre amb `channel: 'msedge'`).
 *
 * Ús:
 *   node tools/test-remote-games.mjs [--site]
 *
 * Amb `--site` el servidor serveix `_site/` (el lloc ja construït, tal
 * com es publica) en lloc del repositori: és la prova més fidel.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const REPO = process.cwd();
const SITE = path.join(REPO, '_site');
const ROOT = process.argv.includes('--site') && fs.existsSync(SITE) ? SITE : REPO;
const { REMOTE_GAMES } = await import('../assets/js/remote-assets.js');

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webm': 'video/webm',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.txt': 'text/plain; charset=utf-8',
    '.map': 'application/json',
    '.wasm': 'application/wasm',
    '.data': 'application/octet-stream'
};

const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (rel === '') rel = 'index.html';

    /* El lloc publicat no té els jocs remots. */
    const relRepo = rel.startsWith('assets/') ? rel : `assets/${rel}`;
    const senseRemots = process.argv.includes('--amb-local');
    if (!senseRemots && REMOTE_GAMES.has(relRepo)) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('no hi és');
        return;
    }

    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('no');
        return;
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const stat = fs.statSync(file);
    res.writeHead(200, { 'content-type': type, 'content-length': stat.size, 'cache-control': 'no-store' });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errores = [];
page.on('pageerror', (e) => errores.push('pageerror: ' + String(e.message).slice(0, 200) + ' || ' + String(e.stack || '').split('\n').slice(0, 3).join(' | ').slice(0, 400)));
page.on('console', (m) => {
    const txt = m.text();
    if (txt.includes('[ula-loader]')) { console.log('   >', txt.slice(0, 200)); return; }
    if (m.type() === 'error') errores.push('console: ' + txt.slice(0, 200));
});

async function obrir(iurl, etiqueta) {
    console.log('\n=== ' + etiqueta + ' ===');
    const t0 = Date.now();
    await page.goto(base + '/?open=' + encodeURIComponent(iurl), { waitUntil: 'domcontentloaded' });

    /* Es va observant com canvia el requadre: el carregador baixa el
       joc del repositori i el substitueix dins del requadre. */
    const passos = [];
    for (let i = 0; i < 40; i++) {
        const est = await page.evaluate(() => {
            const f = document.getElementById('gameIframe');
            if (!f) return { src: null };
            const doc = f.contentDocument;
            const root = doc && doc.documentElement;
            return {
                src: f.getAttribute('src'),
                carregador: Boolean(root && root.hasAttribute('data-ula-remote-loader')),
                title: doc ? doc.title : null,
                bodyLen: doc && doc.body ? doc.body.innerHTML.length : -1,
                scripts: doc ? doc.querySelectorAll('script').length : -1,
                canvases: doc ? doc.querySelectorAll('canvas').length : -1,
                text: doc && doc.body ? (doc.body.innerText || '').slice(0, 100) : ''
            };
        });
        passos.push(est);
        if (est.title && est.title !== 'Carregant el joc…' && est.bodyLen > 5000) break;
        await page.waitForTimeout(700);
    }
    const info = passos[passos.length - 1];
    console.log('  ', JSON.stringify(info));
    console.log('   passos:', passos.map((p) => (p.carregador ? 'carregador' : (p.title || p.src || '—'))).join(' → '));
    console.log('   ms:', Date.now() - t0);
    return info;
}

/* El service worker es registra i recarrega la pàgina: la primera
   visita deixa el servei worker enlloc, i llavors l'URL amb el joc
   s'obre sense que la pàgina es torni a carregar. */
await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);

const remot = 'ugs/eagler/eaglercraft-26-2-single-a-07-aaa-7656796892.html';
const info = await obrir(remot, 'JOC REMOT (71,9 MB)');

/* El joc ha d'haver demanat el repositori. */
const peticions = await page.evaluate(() => performance.getEntriesByType('resource')
    .map((e) => e.name)
    .filter((n) => n.includes('raw.githubusercontent')));
console.log('   peticions al repositori:', peticions.length, peticions.slice(0, 2).map((p) => p.split('/').pop()).join(', '));

/* Ara un joc normal: ha de continuar sortint del lloc. */
const { GAMES } = await import('../assets/js/gameList.js');
const normal = process.argv.includes('--amb-local')
    ? GAMES.find((g) => g.url === remot)
    : GAMES.find((g) => g.url && g.url.endsWith('.html') && g.url.startsWith('ugs/') && !REMOTE_GAMES.has(`assets/games/${g.url}`));
if (normal) {
    const info2 = await obrir(normal.url, 'JOC LOCAL (' + normal.url + ')');
    console.log('   ha passat pel carregador?', info2.carregador ? 'SÍ (mal)' : 'no (correct)');
}

console.log('\nerrors:', errores.slice(0, 8).join('\n  ') || '(cap)');

await browser.close();
server.close();
