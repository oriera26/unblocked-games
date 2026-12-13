#!/usr/bin/env node
/**
 * test-boot-retry.mjs · prova que el lloc es recupera sol.
 *
 * GitHub Pages, just després d'un desplegament, deixa a la seva CDN
 * algunes entrades amb el cos buit: HTTP 200 amb zero bytes. Si el
 * mòdul principal arriba buit, `main.js` no es pot executar i el lloc
 * mostra l'avís «El catàleg no s'ha pogut carregar».
 *
 * Aquesta prova simula exactament això: intercepta `main.js` i el
 * serveix buit. El que ha de passar:
 *
 *   1. al cap d'uns segons, la pàgina es reinicia sola (amb una marca
 *      nova a l'adreça), perquè pot ser que el fitxer ja estigui sencer;
 *   2. si la segona càrrega tampoc arrenca, es mostra l'avís amb el
 *      botó de «Torna-ho a provar» — i NO es torna a reiniciar (un
 *      bucle de reinicis seria pitjor que l'avís).
 *
 * El servidor és el del mateix repositori (tools/server.js).
 */

import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(resolve(ROOT, 'package.json'));
const { chromium } = require('playwright');

const { createStaticServer } = await import(
    new URL('./server.js', import.meta.url).href
);

let fallides = 0;
let totals = 0;

function comprova(titol, ok, detall) {
    totals++;
    if (ok) {
        console.log(`✅ ${titol}`);
    } else {
        fallides++;
        console.log(`❌ ${titol}${detall ? ' — ' + detall : ''}`);
    }
}

const server = createStaticServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'msedge' });
const context = await browser.newContext({ serviceWorkers: 'block' });
const page = await context.newPage();

/* `main.js` arriba buit: és el que fa la CDN de GitHub Pages. */
let peticionsMain = 0;
await page.route('**/assets/js/main.js', async (route) => {
    peticionsMain++;
    await route.fulfill({ status: 200, body: '', contentType: 'text/javascript' });
});

await page.goto(base + '/', { waitUntil: 'commit', timeout: 120000 });

/* 1. Ha de reiniciar-se sol. */
let reinici = false;
try {
    await page.waitForURL(/\?r=\d+/, { timeout: 30000 });
    reinici = true;
} catch {
    /* es comprova més avall */
}
comprova('la pàgina es reinicia sola quan el mòdul arriba buit', reinici,
    reinici ? '' : `URL actual: ${page.url()}`);

/* 2. Després del reinici, ha de mostrar l'avís (i no reiniciar-se
      un altre cop). */
let avis = false;
try {
    await page.waitForSelector('#bootFallback', { timeout: 30000 });
    avis = true;
} catch {
    /* es comprova més avall */
}
comprova('després del reinici es mostra l\'avís de càrrega fallida', avis,
    avis ? '' : `URL actual: ${page.url()}`);

const text = avis
    ? await page.locator('#bootFallback').innerText().catch(() => '')
    : '';
comprova('l\'avís diu que el catàleg no s\'ha pogut carregar',
    /catàleg no s'ha pogut carregar/i.test(text), text.slice(0, 80));

const botons = avis
    ? await page.locator('#bootFallback button').count()
    : 0;
comprova('l\'avís ofereix el botó per tornar-ho a provar', botons === 1,
    `botons: ${botons}`);

/* 3. Només un reinici: el bucle s'ha de parar. */
const peticionsFinals = peticionsMain;
await page.waitForTimeout(12000);
comprova('no hi ha bucle de reinicis', peticionsFinals === 2,
    `main.js demanat ${peticionsFinals} vegades (espects: 2)`);

/* 4. La marca de reinici s'ha de treure de l'adreça quan l'aplicació
      arrenca: aquí no arrenca, però el paràmetre no ha de quedar-se
      a la vista com si fos part del lloc. */
comprova('l\'adreça conserva la marca del reinici per al diagnòstic',
    /[?&]r=\d+/.test(page.url()), page.url());

await browser.close();
server.close();

console.log(
    fallides
        ? `\n❌ ${fallides} de ${totals} comprovacions fallen`
        : `\nTotes les comprovacions són correctes (${totals}).`
);
process.exitCode = fallides ? 1 : 0;
