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

/**
 * Demana una ruta i, si ve buida, torna-ho a provar.
 *
 * GitHub Pages deixa a la seva CDN algunes entrades amb el cos buit
 * (HTTP 200 amb zero bytes) just després d'un desplegament. No és un
 * problema del lloc: l'entrada buida expira sola i, mentrat duri, la
 * comprovació donaria un fals negatiu. Es torna a demanar la ruta
 * (fins a quatre vegades) i, si continua buida, es queda amb un avís.
 *
 * @param {string} ruta
 * @returns {Promise<{res: Response, bytes: number, buits: number, text: string}>}
 */
async function fetchAmbRetents(ruta) {
    let buits = 0;
    for (let intent = 0; intent < 4; intent++) {
        const res = await fetch(BASE + ruta, { cache: 'no-store' });
        const cos = await res.arrayBuffer();
        const bytes = cos.byteLength;
        if (bytes > 0 || res.status !== 200) {
            return { res, bytes, buits, text: new TextDecoder().decode(cos) };
        }
        buits++;
        await new Promise((r) => setTimeout(r, 1500));
    }
    const res = await fetch(BASE + ruta, { cache: 'no-store' });
    const cos = await res.arrayBuffer();
    return {
        res,
        bytes: cos.byteLength,
        buits,
        text: new TextDecoder().decode(cos)
    };
}

console.log(`=== les rutes de ${BASE} ===`);
for (const ruta of RUTES) {
    try {
        const { res, bytes, buits } = await fetchAmbRetents(ruta);
        const ok = res.status === 200 && bytes > 0;
        if (!ok) errors.push(`${ruta} ha respost ${res.status}${bytes ? '' : ' (cos buit)'}`);
        if (buits) avisos.push(`${ruta}: ${buits} respostes buides de la CDN (al final va bé)`);
        console.log(
            `  ${ok ? '✅' : '❌'} ${String(res.status).padEnd(4)} ` +
            `${(bytes / 1024).toFixed(1).padStart(8)} KB  ${ruta}` +
            (buits ? `  (${buits} buits reintentats)` : '')
        );
    } catch (err) {
        errors.push(`${ruta}: ${err.message}`);
        console.log(`  ❌ error       ${ruta}  (${err.message})`);
    }
}

const versio = await fetchAmbRetents('/version.json')
    .then((r) => {
        try {
            return JSON.parse(r.text);
        } catch {
            return null;
        }
    })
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

/**
 * Espera que aparegui la graella, recarregant si cal.
 *
 * La CDN de GitHub Pages pot servir un mòdul buit just després d'un
 * desplegament: en aquest cas la pàgina no arrenca i el pla B de
 * `boot-watch.js` la recarrega sol. Aquí, si la graella no apareix,
 * es recarrega la pàgina una vegada i s'espera de nou: la prova ha de
 * mesurar el lloc, no l'estat de la CDN en un instant determinat.
 *
 * @param {import('playwright').Page} page
 */
async function esperaLaGraella(page) {
    try {
        await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 45000 });
        return;
    } catch {
        /* es recarrega */
    }
    await page.reload({ waitUntil: 'commit' });
    await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 60000 });
}

/* L'escriptori: el catàleg i les portades. */
const desk = await page_setup();
await desk.setViewportSize({ width: 1440, height: 900 });
const t0 = Date.now();
await desk.goto(BASE + '/', { waitUntil: 'commit' });
await esperaLaGraella(desk);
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

/* El mòbil: el capçal, la píl·la de pestanyes i el full lateral. */
const mob = await page_setup();
await mob.setViewportSize({ width: 390, height: 844 });
await mob.goto(BASE + '/', { waitUntil: 'commit' });
await esperaLaGraella(mob);
await mob.waitForTimeout(2500);

const nav = await mob.evaluate(() => {
    const boto = document.getElementById('navBurger');
    boto?.click();
    return { hiHaBoto: Boolean(boto) };
});
await mob.waitForTimeout(900);

const menu = await mob.evaluate(() => {
    const nav = document.querySelector('nav');
    const sheet = document.getElementById('navMenu');
    const p = sheet.getBoundingClientRect();
    const capcal = document.querySelector('.nav-left').getBoundingClientRect();
    const pila = document.getElementById('tabBar');
    const pp = pila?.getBoundingClientRect();

    /* Les files de filtre: icona, nom i fletxa. */
    const files = [...document.querySelectorAll('#filterList .filter-row')]
        .filter((e) => e.offsetParent !== null)
        .map((e) => (e.textContent || '').trim().replace(/\s+/g, ' '))
        .filter(Boolean);
    const activa = document.querySelector('#filterList .filter-row.active');
    const activaCs = activa ? getComputedStyle(activa) : null;

    /* Les pestanyes de la píl·la del peu. */
    const pestanyes = [...document.querySelectorAll('#tabBar .tab-item')]
        .filter((e) => e.offsetParent !== null);
    const activaTab = document.querySelector('#tabBar .tab-item.is-active');

    /* Un sol control de tancament: el botó de menú (que es converteix
       en creu). El full no en té cap de propi. */
    const tancadors = document.querySelectorAll('.sheet-close, #navClose').length;
    const burger = document.getElementById('navBurger');
    const burgerCs = burger ? getComputedStyle(burger) : null;

    /* La cerca, dins del full. */
    const cerca = document.getElementById('gameSearch');
    const cercaVisible = Boolean(
        cerca &&
        cerca.offsetParent !== null &&
        cerca.getBoundingClientRect().width > 0 &&
        Number(getComputedStyle(cerca).opacity) > 0.5
    );
    const filaCerca = document.querySelector('#navMenu .nav-search-label');

    return {
        obert: nav?.classList.contains('menu-open') ?? false,
        files: [...new Set(files)],
        activa: activa ? (activa.textContent || '').trim().replace(/\s+/g, ' ') : '',
        activaBlau: activaCs ? activaCs.color : '',
        activaNegreta: activaCs ? Number(activaCs.fontWeight) >= 600 : false,
        pestanyes: pestanyes.length,
        activaTab: activaTab ? (activaTab.textContent || '').trim().replace(/\s+/g, ' ') : '',
        pilaVisible: Boolean(pp && pp.width > 0),
        pilaAmple: pp ? Math.round(pp.width) : 0,
        pilaBottom: pp ? Math.round(pp.bottom) : 0,
        pantalla: window.innerHeight,
        ample: Math.round(p.width),
        amplePantalla: window.innerWidth,
        sheetRight: Math.round(p.right),
        sheetTop: Math.round(p.top),
        capcalBottom: Math.round(capcal.bottom),
        capcalTop: Math.round(capcal.top),
        tancadors,
        burgerExpandit: burger?.getAttribute('aria-expanded') ?? '',
        burgerBg: burgerCs?.backgroundColor ?? '',
        cercaVisible,
        cercaText: filaCerca?.textContent?.trim() || '',
        desbordament:
            document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
});

/* El capçal i la píl·la han de continuar visibles en desplaçar-se. */
await mob.evaluate(() => { document.getElementById('scrollContainer').scrollTop = 1200; });
await mob.waitForTimeout(700);
const desplacat = await mob.evaluate(() => {
    const capcal = document.querySelector('.nav-left').getBoundingClientRect();
    const pila = document.getElementById('tabBar').getBoundingClientRect();
    return {
        capcalVisible: capcal.top >= -2 && capcal.bottom <= window.innerHeight,
        pilaVisible: pila.bottom <= window.innerHeight + 2 && pila.top >= 0,
        capcalTop: Math.round(capcal.top),
        pilaBottom: Math.round(pila.bottom)
    };
});

console.log(`  mòbil: botó de menú ${nav.hiHaBoto ? 'present' : 'ABSENT'}`);
console.log(`  mòbil: full lateral ${menu.obert ? 'obert' : 'TANCAT'} · files: ${menu.files.join(' | ')}`);
console.log(`  mòbil: filtre actiu «${menu.activa}» (${menu.activaBlau}, negreta: ${menu.activaNegreta ? 'sí' : 'no'})`);
console.log(`  mòbil: píl·la de pestanyes ${menu.pilaVisible ? 'visible' : 'ABSENT'} · ${menu.pestanyes} pestanyes · activa «${menu.activaTab}»`);
console.log(`  mòbil: la píl·la és al fons: ${menu.pilaBottom >= menu.pantalla - 30 ? 'sí' : 'NO'} (${menu.pilaBottom} de ${menu.pantalla})`);
console.log(`  mòbil: el full és a la dreta: ${menu.sheetRight >= menu.amplePantalla - 1 ? 'sí' : 'NO'} · amplada ${menu.ample}px de ${menu.amplePantalla}px · capdamunt ${menu.sheetTop}px (capçal acaba a ${menu.capcalBottom}px)`);
console.log(`  mòbil: controls de tancament duplicats: ${menu.tancadors} · botó de menú expandit: ${menu.burgerExpandit} (${menu.burgerBg})`);
console.log(`  mòbil: camp de cerca visible: ${menu.cercaVisible ? 'sí' : 'NO'} (etiqueta: "${menu.cercaText}")`);
console.log(`  mòbil: desbordament horitzontal: ${menu.desbordament} px`);
console.log(`  mòbil: en desplaçar-se, capçal visible: ${desplacat.capcalVisible ? 'sí' : 'NO'} (top ${desplacat.capcalTop}px) · píl·la visible: ${desplacat.pilaVisible ? 'sí' : 'NO'} (bottom ${desplacat.pilaBottom}px)`);

if (!nav.hiHaBoto) errors.push('a mòbil no hi ha botó de menú');
if (!menu.obert) errors.push('a mòbil el full lateral no s\'obre');
if (menu.files.length < 9) errors.push(`el full lateral només mostra ${menu.files.length} files de filtre`);
if (!menu.activaNegreta) errors.push('el filtre actiu del full no és en negreta');
if (!/rgb\(\s*(0|10),\s*1[02]?[0-9]?/.test(menu.activaBlau) && !menu.activaBlau.includes('0, 122') && !menu.activaBlau.includes('10, 132')) {
    errors.push(`el filtre actiu del full no és blau (${menu.activaBlau})`);
}
if (menu.pestanyes !== 4) errors.push(`la píl·la del mòbil té ${menu.pestanyes} pestanyes (calen 4)`);
if (!menu.pilaVisible) errors.push('a mòbil no es veu la píl·la de pestanyes');
if (menu.pilaBottom < menu.pantalla - 30) errors.push('a mòbil la píl·la de pestanyes no és al fons');
if (menu.ample > 340) errors.push(`a mòbil el full lateral és massa ample (${menu.ample}px)`);
if (menu.sheetRight < menu.amplePantalla - 1) errors.push('a mòbil el full lateral no és a la vora dreta');
if (menu.sheetTop < menu.capcalBottom) errors.push('a mòbil el full lateral comença per sobre del capçal');
if (menu.tancadors !== 0) errors.push(`hi ha ${menu.tancadors} controls de tancament duplicats al full`);
if (menu.burgerExpandit !== 'true') errors.push('el botó de menú no es converteix en creu quan el full s\'obre');
if (!menu.cercaVisible) errors.push('a mòbil el camp de cerca no és visible');
if (menu.desbordament > 0) errors.push(`a mòbil la pàgina desborda ${menu.desbordament} px en horitzontal`);
if (!desplacat.capcalVisible) errors.push('a mòbil el capçal no continua visible en desplaçar-se');
if (!desplacat.pilaVisible) errors.push('a mòbil la píl·la no continua visible en desplaçar-se');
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
