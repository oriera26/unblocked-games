#!/usr/bin/env node
/**
 * test-offline-games.mjs · prova end-to-end dels jocs offline remots.
 *
 * El servidor simula el lloc publicat: `assets/offline/<joc>.html` no
 * hi és (al lloc web es baixen del repositori). El test obre el joc i
 * comprova que:
 *
 *   1. el servei worker el baixa del repositori,
 *   2. el guarda a la memòria cau,
 *   3. el joc s'obre i es dibuixa com un document HTML (no com text).
 *
 * Cal el navegador Edge instal·lat (s'obre amb `channel: 'msedge'`).
 *
 * Ús:
 *   node tools/test-offline-games.mjs [nom del joc] [--site]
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
const { OFFLINE_SOURCES } = await import('../assets/js/offline-sources.js');

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webm': 'video/webm',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8',
    '.wasm': 'application/wasm',
    '.data': 'application/octet-stream'
};

/* Els jocs que no es publiquen: el servidor hi dóna un 404, com al
   lloc publicat. */
const noPublicats = new Set(Object.keys(OFFLINE_SOURCES).map((n) => `assets/offline/${n}`));

const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (rel === '') rel = 'index.html';

    if (noPublicats.has(rel)) {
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
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await context.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push('pageerror: ' + String(e.message).slice(0, 200)));
page.on('console', (m) => {
    const txt = m.text();
    if (txt.includes('[SW]') || txt.includes('[ula]')) console.log('   >', txt.slice(0, 220));
    if (m.type() === 'error') errores.push('console: ' + txt.slice(0, 200));
});

/* El que diu el servei worker (el seu console no arriba al de la
   pàgina). */
context.on('serviceworker', (worker) => {
    console.log('   [SW] service worker:', worker.url().split('/').pop());
    worker.on('console', (m) => console.log('   [SW]', m.text().slice(0, 220)));
});

/* El service worker es registra i recarrega la pàgina a la primera
   visita: s'espera que agafi el control. */
await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);

const controlat = await page.evaluate(() => !!navigator.serviceWorker.controller);
console.log('el servei worker controla la pàgina:', controlat);

/* S'obre el joc offline. La primera vegada no s'ha baixat: la pàgina
   engega la baixada i el servei worker la fa des de Dropbox. */
const nom = process.argv[2] || 'ulafootball.html';
console.log('\n=== joc offline: ' + nom + ' ===');
const t0 = Date.now();
await page.goto(base + '/?open=' + encodeURIComponent(nom), { waitUntil: 'domcontentloaded' });

let estat = null;
const aLaCau = async () => page.evaluate(async () => {
    const cau = await caches.open('ula-offline-games');
    const claus = await cau.keys();
    return claus.map((k) => k.url.split('/').pop());
});

/* Primera obertura: el joc no s'ha baixat, la pàgina engega la
   baixada i no l'obre. */
console.log('   (es tanca el modal i es torna a obrir: el joc no s\'obre fins que està baixat)');
for (let i = 0; i < 180; i++) {
    const claus = await aLaCau();
    if (claus.includes(nom)) { console.log('   baixat a la cau:', claus.join(', ')); break; }
    if (i % 10 === 9) console.log(`   encara es baixa… (${i + 1} s)`);
    await page.waitForTimeout(1000);
}

/* Segona obertura: ja està a la cau, així que s'obre de debò. */
await page.goto(base + '/?open=' + encodeURIComponent(nom), { waitUntil: 'domcontentloaded' });
for (let i = 0; i < 60; i++) {
    estat = await page.evaluate(() => {
        const f = document.getElementById('gameIframe');
        const doc = f && f.contentDocument;
        return {
            src: f ? f.getAttribute('src') : null,
            title: doc ? doc.title : null,
            bodyLen: doc && doc.body ? doc.body.innerHTML.length : -1,
            scripts: doc ? doc.querySelectorAll('script').length : -1,
            canvases: doc ? doc.querySelectorAll('canvas').length : -1,
            text: doc && doc.body ? (doc.body.innerText || '').slice(0, 80) : ''
        };
    });
    if (estat.title && estat.bodyLen > 2000) break;
    await page.waitForTimeout(1000);
}
console.log('  ', JSON.stringify(estat));
console.log('   ms:', Date.now() - t0);

/* El servei worker ha d'haver demanat el joc al repositori. */
const peticions = await page.evaluate(() => performance.getEntriesByType('resource')
    .map((e) => e.name)
    .filter((n) => n.includes('raw.githubusercontent')));
console.log('   peticions al repositori:', peticions.length);

console.log('\nerrors:', errores.slice(0, 8).join('\n  ') || '(cap)');

await browser.close();
server.close();
