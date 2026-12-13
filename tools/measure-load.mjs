#!/usr/bin/env node
/**
 * measure-load.mjs · quant pesa la primera pantalla.
 *
 * Obre el lloc en un navegador real i apunta totes les peticions que
 * fa: quants fitxers demana, quant ocupen i quant ocuparien un cop
 * comprimits (amb brotli per al text i gzip per a la resta, que és el
 * que fa GitHub Pages).
 *
 * El resultat és el que permet veure si un canvi ha valgut la pena:
 * sense aquesta eina, «optimitzar» és una sensació.
 *
 * Cal el navegador Edge instal·lat (s'obre amb `channel: 'msedge'`).
 *
 * Ús:
 *   node tools/measure-load.mjs
 */
import { createStaticServer } from './server.js';
import { chromium } from 'playwright';
import zlib from 'node:zlib';

const server = createStaticServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'msedge' });
const context = await browser.newContext({ serviceWorkers: 'block' });

const peticions = [];
const page = await context.newPage();
page.on('response', (res) => {
    peticions.push({
        url: res.url().replace(base, ''),
        type: res.request().resourceType(),
        status: res.status()
    });
});

const t0 = Date.now();
await page.goto(base + '/', { waitUntil: 'commit' });
await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 60000 });
const tCards = Date.now() - t0;
await page.waitForTimeout(4000);

/* Ara es tornen a demanar una per una per saber quant ocupen de
   debò, i quant ocuparien un cop comprimits. */
const mides = new Map();
for (const p of peticions) {
    if (mides.has(p.url)) continue;
    try {
        const res = await fetch(base + p.url);
        const buf = Buffer.from(await res.arrayBuffer());
        const text = res.headers.get('content-type')?.match(/text|javascript|json|xml|svg/) ?? false;
        const comprimit = text
            ? zlib.brotliCompressSync(buf).length
            : zlib.gzipSync(buf, { level: 6 }).length;
        mides.set(p.url, { bytes: buf.length, comprimit, type: p.type });
    } catch {
        /* el que no es pot demanar no es compta */
    }
}

let total = 0;
let totalComprimit = 0;
const perTipus = {};
for (const [url, m] of mides) {
    total += m.bytes;
    totalComprimit += m.comprimit;
    perTipus[m.type] = perTipus[m.type] || { n: 0, bytes: 0, comprimit: 0 };
    perTipus[m.type].n++;
    perTipus[m.type].bytes += m.bytes;
    perTipus[m.type].comprimit += m.comprimit;
}

console.log(`temps fins a la primera targeta: ${tCards} ms`);
console.log(`peticions: ${peticions.length} (${mides.size} úniques)`);
console.log(`bytes sense comprimir: ${(total / 1024).toFixed(1)} KB`);
console.log(`bytes comprimits (brotli/gzip, com GitHub Pages): ${(totalComprimit / 1024).toFixed(1)} KB`);
console.log('--- per tipus:');
for (const [k, v] of Object.entries(perTipus).sort((a, b) => b[1].comprimit - a[1].comprimit)) {
    console.log(
        `  ${k.padEnd(12)} ${String(v.n).padStart(4)} peticions  ` +
        `${(v.bytes / 1024).toFixed(1).padStart(9)} KB → ${(v.comprimit / 1024).toFixed(1).padStart(8)} KB`
    );
}
console.log('--- les 15 més grans (comprimides):');
for (const [url, m] of [...mides].sort((a, b) => b[1].comprimit - a[1].comprimit).slice(0, 15)) {
    console.log(`  ${(m.comprimit / 1024).toFixed(1).padStart(9)} KB  ${m.type.padEnd(10)} ${url.slice(0, 80)}`);
}

await browser.close();
server.close();
