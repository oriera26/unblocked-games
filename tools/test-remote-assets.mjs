#!/usr/bin/env node
/**
 * test-remote-assets.mjs · prova end-to-end de les imatges i dels vídeos
 * que no viuen al lloc publicat.
 *
 * Al lloc web:
 *
 *   - les portades de 400 px són a imgBB (i el mapa `image-urls.js` diu
 *     on és cada una);
 *   - els vídeos i els seus posters són al repositori.
 *
 * El servidor simula el lloc publicat (no té les portades pujades ni
 * els vídeos) i el test comprova que el navegador les carrega igual des
 * de la xarxa, i que el codi tria l'adreça correcta.
 *
 * Cal el navegador Edge instal·lat (s'obre amb `channel: 'msedge'`).
 *
 * Ús:
 *   node tools/test-remote-assets.mjs [--site]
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
const { GAMES } = await import('../assets/js/gameList.js');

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
    '.txt': 'text/plain; charset=utf-8',
    '.wasm': 'application/wasm',
    '.data': 'application/octet-stream'
};

/* Les exclusions del lloc publicat. */
const EXCLUSIONS = fs.existsSync('tools/remote-files.txt')
    ? fs.readFileSync('tools/remote-files.txt', 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'))
    : [];

function excluit(rel) {
    return EXCLUSIONS.some((patro) => {
        const net = patro.replace(/^\//, '').replace(/\/$/, '');
        if (!net) return false;
        if (patro.endsWith('/')) return rel === net || rel.startsWith(net + '/');
        return rel === net;
    });
}

const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (rel === '') rel = 'index.html';

    if (rel.startsWith('assets/') && excluit(rel.replace(/^assets\//, ''))) {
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
page.on('pageerror', (e) => errores.push('pageerror: ' + String(e.message).slice(0, 200)));

await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(9000);

/* --- Les portades ------------------------------------------------- */

console.log('=== les portades ===');
const portades = await page.evaluate(async () => {
    const mapa = window.IMAGE_URLS || {};
    const claus = Object.keys(mapa).slice(0, 5);
    const resultats = [];
    for (const ruta of claus) {
        const urls = window.getImageUrls(ruta);
        /* A localhost el codi fa servir la còpia del disc (és el
           comportament de l'app d'escriptori i del servidor local).
           Al lloc publicat, en canvi, la portada és la del mapa. */
        const remota = mapa[ruta];
        const img = new Image();
        img.src = remota;
        await new Promise((res) => {
            if (img.complete) return res();
            img.addEventListener('load', res, { once: true });
            img.addEventListener('error', res, { once: true });
            setTimeout(res, 6000);
        });
        resultats.push({
            ruta: ruta.split('/').pop(),
            remota: remota.slice(0, 52),
            deImgbb: remota.includes('i.ibb.co'),
            amplada: img.naturalWidth,
            /* La versió petita i el LQIP han de seguir sent del lloc. */
            smallDelLloc: urls.small.startsWith('assets/images/')
        });
    }
    return resultats;
});
for (const p of portades) console.log('  ', JSON.stringify(p));

/* --- Els vídeos ---------------------------------------------------- */

console.log('\n=== els vídeos ===');
const ambVideo = GAMES.filter((g) => g.video).slice(0, 3);
const videos = await page.evaluate(async (jocs) => {
    const resultats = [];
    for (const joc of jocs) {
        /* El codi del producte (`ui.js`) fa servir aquesta adreça. */
        const { rawUrl } = await import('./assets/js/remote-assets.js');
        const src = rawUrl(joc.video);
        const v = document.createElement('video');
        v.muted = true;
        v.preload = 'metadata';
        v.src = src;
        await new Promise((res) => {
            if (v.readyState >= 1) return res();
            v.addEventListener('loadedmetadata', res, { once: true });
            v.addEventListener('error', res, { once: true });
            setTimeout(res, 10000);
        });
        resultats.push({
            joc: joc.name,
            src: src.slice(-40),
            delRepo: src.includes('raw.githubusercontent'),
            amplada: v.videoWidth,
            readyState: v.readyState
        });
    }
    return resultats;
}, ambVideo);
for (const v of videos) console.log('  ', JSON.stringify(v));

console.log('\nerrors:', errores.slice(0, 5).join('\n  ') || '(cap)');

await browser.close();
server.close();
