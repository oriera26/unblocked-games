#!/usr/bin/env node
/**
 * check-live-site.mjs · comprova que el lloc publicat funciona.
 *
 * Publicar no és el mateix que funcionar. Aquesta eina obre el lloc
 * publicat de debò (amb un navegador, no amb `curl`) i comprova que:
 *
 *   - les rutes principals responen;
 *   - el catàleg es dibuixa (hi ha targetes);
 *   - les portades es carreguen (ni una sola trencada ni LQIP penjat);
 *   - el menú del mòbil s'obre i es veuen totes les files;
 *   - el badge de versió s'omple;
 *   - no hi ha cap error de pàgina ni cap resposta 404.
 *
 * Ús:
 *   node tools/check-live-site.mjs [url]
 *
 * Per defecte mira el lloc de GitHub Pages del repositori.
 */
import { chromium } from 'playwright';

const BASE = (process.argv[2] || 'https://oriera26.github.io/unblocked-games').replace(/\/+$/, '');

/** Les rutes que no poden fallar. */
const RUTES = [
    '/',
    '/version.json',
    '/manifest.json',
    '/service-worker.js',
    '/assets/css/main.css',
    '/assets/js/gameList.js',
    '/assets/js/ui.js',
    '/assets/js/remote-assets.js',
    '/assets/js/nav-menu.js',
    '/assets/vendor/lucide-icons.min.js',
    '/assets/fonts/SFPRODISPLAYREGULAR.woff2',
    '/assets/icons/icon-large-dark.webp',
    '/assets/icons/icon_32x32.png',
    '/assets/images/orb-blurred.webp'
];

const errors = [];
const avisos = [];

/* --- Les rutes ------------------------------------------------------- */

console.log(`=== les rutes de ${BASE} ===`);
for (const ruta of RUTES) {
    try {
        const res = await fetch(BASE + ruta, { cache: 'no-store' });
        const bytes = (await res.arrayBuffer()).byteLength;
        const ok = res.status === 200;
        if (!ok) errors.push(`${ruta} ha respost ${res.status}`);
        console.log(
            `  ${ok ? '✅' : '❌'} ${String(res.status).padEnd(4)} ` +
            `${(bytes / 1024).toFixed(1).padStart(8)} KB  ${ruta}`
        );
    } catch (err) {
        errors.push(`${ruta}: ${err.message}`);
        console.log(`  ❌ error       ${ruta}  (${err.message})`);
    }
}

const versio = await fetch(BASE + '/version.json', { cache: 'no-store' })
    .then((r) => r.json())
    .catch(() => null);
console.log(`\n  versió publicada: ${versio?.version ?? '(no s\'ha pogut llegir)'}`);

/* --- El navegador ---------------------------------------------------- */

console.log('\n=== el lloc, en un navegador de veritat ===');

const browser = await chromium.launch({ channel: 'msedge' });
const context = await browser.newContext({ serviceWorkers: 'block' });

const pagErrors = [];
const resIgles = [];

/**
 * Una pàgina nova amb elsceptors d'errors i de respostes dolentes.
 *
 * @returns {Promise<import('playwright').Page>}
 */
async function page_setup() {
    const page = await context.newPage();
    page.on('pageerror', (e) => pagErrors.push(String(e.message).slice(0, 200)));
    page.on('response', (res) => {
        if (res.status() >= 400) {
            resIgles.push(`${res.status()} ${res.url().replace(BASE, '')}`);
        }
    });
    return page;
}

/* L'escriptori: el catàleg i les portades. */
const desk = await page_setup();
await desk.setViewportSize({ width: 1440, height: 900 });
const t0 = Date.now();
await desk.goto(BASE + '/', { waitUntil: 'commit' });
await desk.waitForSelector('#gameGrid > .card-wrapper', { timeout: 60000 });
const tCards = Date.now() - t0;
await desk.waitForTimeout(4000);

const r = await desk.evaluate(() => {
    const cards = [...document.querySelectorAll('#gameGrid > .card-wrapper')];
    const imgs = cards.map((c) => c.querySelector('img')).filter(Boolean);
    const carregades = imgs.filter((i) => i.complete && i.naturalWidth > 0).length;
    const trencades = imgs.filter((i) => i.complete && i.naturalWidth === 0).length;
    const senseCarregar = imgs.filter((i) => !i.complete).length;
    /* El logotip ha carregat i ja no té l'esquelet? */
    const logo = document.getElementById('logoImg');
    return {
        cards: cards.length,
        imgs: imgs.length,
        carregades,
        trencades,
        senseCarregar,
        logo: logo ? { src: logo.getAttribute('src'), natural: logo.naturalWidth } : null,
        versio: document.getElementById('updateVersion')?.textContent?.trim() || '',
        /* Hi ha cap adreça externa a les portades? */
        externes: imgs.filter((i) => /^https?:/i.test(i.getAttribute('src') || '')).length,
        /* El desbordament horitzontal? */
        desbordament:
            document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
});

console.log(`  temps fins a la primera targeta: ${tCards} ms`);
console.log(
    `  targetes: ${r.cards} · imatges: ${r.imgs} ` +
    `(${r.carregades} carregades, ${r.trencades} trencades, ${r.senseCarregar} pendents)`
);
console.log(`  logotip: ${r.logo?.src} (natural ${r.logo?.natural})`);
console.log(`  badge de versió: "${r.versio}"`);
console.log(`  desbordament horitzontal: ${r.desbordament} px`);

if (r.cards < 10) errors.push(`només hi ha ${r.cards} targetes al catàleg`);
if (r.trencades > 0) errors.push(`${r.trencades} portades trencades`);
if (r.externes > 0) errors.push(`${r.externes} portades venen d'una adreça externa`);
if (r.desbordament > 0) errors.push(`la pàgina desborda ${r.desbordament} px en horitzontal`);
if (!r.logo?.natural) errors.push('el logotip no ha carregat');
if (!r.versio) avisos.push('el badge de versió és buit');

await desk.close();

/* El mòbil: el desplegable. */
const mob = await page_setup();
await mob.setViewportSize({ width: 390, height: 844 });
await mob.goto(BASE + '/', { waitUntil: 'commit' });
await mob.waitForSelector('#gameGrid > .card-wrapper', { timeout: 60000 });
await mob.waitForTimeout(2500);

const nav = await mob.evaluate(() => {
    const boto = document.getElementById('navBurger');
    const nav = document.querySelector('nav');
    const altes = nav ? nav.getBoundingClientRect().height : 0;
    boto?.click();
    return { altes, hiHaBoto: Boolean(boto) };
});
await mob.waitForTimeout(900);

const menu = await mob.evaluate(() => {
    const nav = document.querySelector('nav');
    /* Les files del desplegable: són les que tenen un text visible
       dins del panell `#navMenu`. */
    const files = [...document.querySelectorAll('#navMenu .nav-row-label')]
        .filter((e) => e.offsetParent !== null)
        .map((e) => (e.textContent || '').trim().replace(/\s+/g, ' '))
        .filter(Boolean);
    /* El camp de cerca ha de ser visible dins del desplegable. El
       input és `#gameSearch` (classe `.search-bar`) dins de
       `#searchContainer`; a l'escriptori està amagat darrere del botó
       de la lupa, i al mòbil s'ha d'expandir. */
    const cerca = document.getElementById('gameSearch');
    const cercaVisible = Boolean(
        cerca &&
        cerca.offsetParent !== null &&
        cerca.getBoundingClientRect().width > 0 &&
        Number(getComputedStyle(cerca).opacity) > 0.5
    );
    const filaCerca = document.querySelector('#navMenu .nav-search-label');
    /* La geometria del full del menú: ha de sortir per damunt de la
       barra flotant (que és al fons) i ser estret. */
    const p = document.getElementById('navMenu').getBoundingClientRect();
    const n = nav?.getBoundingClientRect();
    return {
        obert: nav?.classList.contains('menu-open') ?? false,
        files: [...new Set(files)],
        cercaVisible,
        cercaText: filaCerca?.textContent?.trim() || '',
        altes: nav ? Math.round(nav.getBoundingClientRect().height) : 0,
        perSobre: n ? p.bottom <= n.top + 2 : false,
        ample: Math.round(p.width),
        amplePantalla: window.innerWidth,
        navBottom: n ? Math.round(n.bottom) : 0,
        pantalla: window.innerHeight
    };
});

console.log(`  mòbil: botó de menú ${nav.hiHaBoto ? 'present' : 'ABSENT'}`);
console.log(`  mòbil: desplegable ${menu.obert ? 'obert' : 'TANCAT'} · files: ${menu.files.join(' | ')}`);
console.log(`  mòbil: camp de cerca visible: ${menu.cercaVisible ? 'sí' : 'NO'} (etiqueta: "${menu.cercaText}")`);
console.log(`  mòbil: alçada de la navbar ${nav.altes} → ${menu.altes} px`);
console.log(`  mòbil: el menú surt per damunt de la barra: ${menu.perSobre ? 'sí' : 'NO'} · amplada ${menu.ample}px de ${menu.amplePantalla}px`);
console.log(`  mòbil: la barra és al fons: ${menu.navBottom >= menu.pantalla - 30 ? 'sí' : 'NO'} (${menu.navBottom} de ${menu.pantalla})`);

if (!nav.hiHaBoto) errors.push('a mòbil no hi ha botó de menú');
if (!menu.obert) errors.push('a mòbil el desplegable no s\'obre');
if (menu.files.length < 4) errors.push(`el desplegable només mostra ${menu.files.length} files`);
if (!menu.cercaVisible) errors.push('a mòbil el camp de cerca no és visible');
if (!menu.perSobre) errors.push('a mòbil el desplegable no surt per damunt de la navbar');
if (menu.ample > 320) errors.push(`a mòbil el desplegable és massa ample (${menu.ample}px)`);
if (menu.navBottom < menu.pantalla - 30) errors.push('a mòbil la navbar no és la pil·la flotant del fons');
if (menu.altes !== nav.altes) {
    avisos.push(`la navbar canvia d'alçada en obrir el menú (${nav.altes} → ${menu.altes})`);
}

await mob.close();
await browser.close();

/* --- El resultat ----------------------------------------------------- */

console.log(`\n=== errors de pàgina: ${pagErrors.length ? '' : '(cap)'}`);
for (const e of pagErrors.slice(0, 8)) console.log(`  ❌ ${e}`);
if (pagErrors.length) errors.push(`${pagErrors.length} errors de pàgina`);

console.log(`=== respostes >= 400: ${resIgles.length ? '' : '(cap)'}`);
for (const e of [...new Set(resIgles)].slice(0, 10)) console.log(`  ❌ ${e}`);
if (resIgles.length) errors.push(`${resIgles.length} respostes amb error`);

for (const a of avisos) console.log(`⚠️  ${a}`);

if (errors.length) {
    console.log(`\n❌ ${errors.length} problemes:`);
    for (const e of errors) console.log(`   - ${e}`);
    process.exit(1);
}
console.log('\n✅ el lloc publicat funciona.');
