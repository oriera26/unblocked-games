#!/usr/bin/env node
/**
 * test-game-frame.mjs · un joc dins del requadre del catàleg ha d'arribar al menú.
 *
 * El catàleg juga els jocs dins d'un requadre (el modal). Hi ha jocs que,
 * quan estan dins d'un requadre, construeixen un URI amb el referrer: si
 * el referrer és buit, el motor del joc llança «Invalid URI: The URI is
 * empty» i es queda a la pantalla de càrrega per sempre, sense error
 * visible a la pàgina (només a la consola del requadre).
 *
 * El referrer del requadre és «same-origin»: els jocs del mateix origen
 * (Smash Karts, My Perfect Hotel) reben el referrer del catàleg i els de
 * tercers no en reben cap. Amb «no-referrer» el joc es penja.
 *
 * Aquesta prova obre el catàleg, fa clic a la primera targeta (Smash
 * Karts, un dels jocs fixats) i comprova que:
 *
 *   1. el requadre demana el referrer («same-origin»);
 *   2. el joc rep el referrer del catàleg;
 *   3. el joc arriba al menú (l'event que el mateix joc envia);
 *   4. no hi ha cap «Invalid URI» a la consola.
 *
 * Cal el navegador Edge instal·lat (s'obre amb `channel: 'msedge'`).
 *
 * Ús:
 *   node tools/test-game-frame.mjs
 */
import { createStaticServer } from './server.js';
import { chromium } from 'playwright';

const server = createStaticServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'msedge' });
/* Sense service worker: el que es vol comprovar és el comportament del
   lloc, no el de la memòria cau. */
const context = await browser.newContext({ serviceWorkers: 'block' });
const page = await context.newPage();
await page.setViewportSize({ width: 1440, height: 900 });

let errors = 0;
function comprova(etiqueta, ok, detall = '') {
    console.log(`${ok ? '✅' : '❌'} ${etiqueta}${detall ? ' — ' + detall : ''}`);
    if (!ok) errors++;
}

/* Tot el que diu la consola del joc (és a dins del requadre). */
const consola = [];
page.on('console', (m) => consola.push(m.text()));

console.log('=== el joc dins del requadre del catàleg ===');

await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });

/* 1. La política del referrer del requadre. */
const politica = await page.getAttribute('#gameIframe', 'referrerpolicy');
comprova(
    'el requadre del joc rep el referrer (same-origin)',
    politica === 'same-origin',
    `política=${politica}`
);

/* 2. Clic a la targeta de Smash Karts. Es busca pel nom i no per la
      posició: el senyal «load_menu» que fa servir la prova és del
      motor d'aquest joc, i l'ordre dels jocs fixats pot canviar. */
const clicat = await page.evaluate(() => {
    const targetes = [...document.querySelectorAll('#gameGrid > .card-wrapper')];
    const card = targetes.find(
        (c) => (c.querySelector('.card-title')?.textContent || '').trim() === 'Smash Karts'
    );
    if (!card) return false;
    card.querySelector('.card')?.click();
    return true;
});
comprova('es troba la targeta de Smash Karts', clicat);

/* El referrer dins del requadre: ha de ser l'adreça del catàleg.
   S'espera que el document del requadre sigui ja el del joc: abans de
   carregar-lo, el requadre és un `about:blank` que hereta l'adreça del
   pare i donaria un referrer correcte sense que el joc l'hagi rebut. */
let referrer = '';
let href = '';
for (let i = 0; i < 80; i++) {
    const dins = await page.evaluate(() => {
        const doc = document.getElementById('gameIframe')?.contentDocument;
        return { href: doc?.location?.href ?? '', referrer: doc?.referrer ?? '' };
    });
    href = dins.href;
    if (dins.href.includes('/assets/games/')) {
        referrer = dins.referrer;
        break;
    }
    await page.waitForTimeout(250);
}
comprova(
    'el joc rep el referrer del catàleg',
    referrer.startsWith(base),
    `referrer=${referrer || '(buit)'} (href=${href})`
);

/* 3. El joc ha d'arribar al menú. El mateix joc ho avisa per consola
      («load_menu»), que és el senyal que fa servir el joc per dir que
      el menú ja es veu. */
const LIMIT = 180000;
const t0 = Date.now();
let menu = false;
while (Date.now() - t0 < LIMIT) {
    if (consola.some((l) => /load_menu/.test(l))) {
        menu = true;
        break;
    }
    await page.waitForTimeout(1000);
}
comprova(
    'el joc arriba al menú dins del requadre',
    menu,
    menu ? `en ${Math.round((Date.now() - t0) / 1000)} s` : `temps esgotat (${LIMIT / 1000} s)`
);

/* 4. I no hi ha d'haver cap URI buit (el que fa que el joc es pengi). */
const uriBuits = consola.filter((l) => /UriFormatException|Invalid URI/.test(l));
comprova('no hi ha cap «Invalid URI» del joc', uriBuits.length === 0, uriBuits.slice(0, 2).join(' | '));

/* I el requadre ha de tenir el joc dins (un canvas, si és un joc de
   motor). */
const dins = await page.evaluate(() => {
    const doc = document.getElementById('gameIframe')?.contentDocument;
    return {
        canvas: !!doc?.querySelector('canvas'),
        unityGame: doc?.defaultView ? typeof doc.defaultView.unityGame : 'no window'
    };
});
comprova('el joc s\'ha carregat dins del requadre', dins.canvas, JSON.stringify(dins));

await context.close();
await browser.close();
await new Promise((r) => server.close(r));

console.log(errors ? `\n❌ ${errors} comprovació(ns) fallen.` : '\n✅ tot correcte.');
process.exit(errors ? 1 : 0);
