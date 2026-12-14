#!/usr/bin/env node
/**
 * test-layout.mjs · prova end-to-end de la maquetació.
 *
 * Tres coses que no es veuen en les proves de dades, però que es
 * trencen de vegades i costen molt de trobar:
 *
 *   1. Que el CSS es parseja com toca. Un comentari amb l'obertura
 *      trencada (`—` en lloc de `/*`) fa que el navegador s'ofereixi
 *      la regla següent: el selector es converteix en una barreja de
 *      paraules i la regla deixa d'existir sense cap error visible.
 *      Aquest cas ja va passar: la regla `.card-wrapper` es va perdre
 *      i les targetes es van quedar sense `position: relative`.
 *
 *   2. Que la graella de jocs omple l'amplada i no deixa forats a la
 *      darrera fila. La graella és un `flex` (no un `grid`) justament
 *      per això: en un grid, la fila a meitat deixa buits.
 *
 *   3. Que el nav del mòbil es redueix al logotip i al botó de menú,
 *      i que el desplegable que cau sota la barra conté el segment de
 *      pestanyes, la resta de botons i el desplegable de configuració
 *      (un desplegable dins d'un altre), tot dins de la pantalla.
 *
 *   4. Que les targetes 2x2 (els jocs de Poki) ocupen el doble
 *      d'amplada a l'escriptori i a la tauleta, que la portada
 *      continua sent quadrada, que no deixen forats a la fila i que
 *      al mòbil no apareixen: allà tots els jocs són iguals.
 *
 * Cal el navegador Edge instal·lat (s'obre amb `channel: 'msedge'`).
 *
 * Ús:
 *   node tools/test-layout.mjs
 */
import { createStaticServer } from './server.js';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

const server = createStaticServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'msedge' });
/* Sense service worker: el que es vol comprovar és el CSS del
   repositori, no el que pot tenir a la memòria cau. */
const context = await browser.newContext({ serviceWorkers: 'block' });

/* La pàgina es recarrega sola quan detecta contingut nou: `update.js`
   ho comprova quatre segons després d'arribar i, sense service worker,
   acaba recarregant la pàgina igualment. A les proves això trencaria
   el test a mitjan camí (l'element clicat desapareix i el clic no
   arriba a fer res), així que el navegador arrenca amb la versió
   ja recordada: no hi ha res nou i la pàgina es queda quieta. */
const versio = JSON.parse(
    await readFile(new URL('../version.json', import.meta.url), 'utf8')
).version;
await context.addInitScript((v) => {
    try {
        localStorage.setItem('ula:content-version', v);
    } catch {
        /* sense espai o sense permís: no és greu */
    }
}, versio);

let errors = 0;
function comprova(etiqueta, ok, detall = '') {
    console.log(`${ok ? '✅' : '❌'} ${etiqueta}${detall ? ' — ' + detall : ''}`);
    if (!ok) errors++;
}

/* ================================================================
   1. El CSS es parseja
   ================================================================ */

console.log('=== el CSS es parseja ===');
{
    const page = await context.newPage();
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });

    const info = await page.evaluate(() => {
        /* Selectors suspects: si un comentari s'ha trencat, el selector
           que en surt és una barreja de paraules. */
        const suspects = [];
        for (const sheet of document.styleSheets) {
            let rules;
            try { rules = sheet.cssRules; } catch { continue; }
            for (const r of rules) {
                const s = r.selectorText;
                if (!s) continue;
                if (/[—–⚡·]/.test(s) || /\s{2,}/.test(s)) {
                    suspects.push({ full: sheet.href?.split('/').pop(), sel: s.slice(0, 100) });
                }
            }
        }
        const card = document.querySelector('#gameGrid > .card-wrapper');
        const cs = card ? getComputedStyle(card) : null;
        return {
            suspects,
            card: cs ? {
                display: cs.display,
                position: cs.position,
                cursor: cs.cursor,
                contain: cs.contain,
                contentVisibility: cs.contentVisibility,
            } : null,
        };
    });

    comprova('cap selector trencat', info.suspects.length === 0,
        info.suspects.map((s) => `${s.full}: ${s.sel}`).join(' | '));
    comprova('la regla `.card-wrapper` s’aplica', !!info.card
        && info.card.display === 'flex'
        && info.card.position === 'relative'
        && info.card.cursor === 'pointer',
        info.card ? JSON.stringify(info.card) : 'no hi ha cap targeta');

    await page.close();
}

/* ================================================================
   2. La graella omple l'amplada
   ================================================================ */

console.log('\n=== la graella omple l’amplada ===');
for (const width of [1920, 1440, 1280, 1024, 768, 390]) {
    const page = await context.newPage();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    /* Les targetes apareixen quan l'aplicació ja ha arrencat: fins
       llavors el router encara no escolta les pestanyes. */
    await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });

    const m = await page.evaluate(() => {
        const grid = document.getElementById('gameGrid');
        if (!grid) return null;
        const g = grid.getBoundingClientRect();
        const cards = [...grid.querySelectorAll(':scope > .card-wrapper')];
        if (!cards.length) return { error: 'no hi ha targetes' };

        /* Agrupa les targetes per fila. Es fa servir `offsetTop` (la
           posició de maquetació) i no `getBoundingClientRect`: les
           targetes tenen una animació d'entrada que les despla uns
           píxels, i així les files quedarien trencades. */
        const files = [];
        for (const c of cards) {
            const fila = files.find((f) => Math.abs(f.top - c.offsetTop) < 2);
            if (fila) fila.items.push(c.getBoundingClientRect());
            else files.push({ top: c.offsetTop, items: [c.getBoundingClientRect()] });
        }

        const drets = files.map((f) => Math.max(...f.items.map((i) => i.right)));
        const esquerres = files.map((f) => Math.min(...f.items.map((i) => i.left)));
        return {
            /* La primera fila ha de tocar les dues vores del contingut. */
            voraEsq: Math.round(esquerres[0] - g.left),
            voraDre: Math.round(g.right - drets[0]),
            /* Les files amb tres targetes o més han d'omplir l'amplada.
               Les que en tenen menys topen amb `--card-max` (una sola
               targeta no ha d'ocupar tota la pantalla) i llavors es
               centren: el buit sobrant es reparteix. */
            forats: files.map((f, i) => ({
                targetes: f.items.length,
                dre: Math.round(g.right - drets[i]),
                esq: Math.round(esquerres[i] - g.left),
            })).filter((x) => x.targetes >= 3 && x.dre > 2),
            /* Les files curtes han d'estar centrades. */
            descentrades: files.map((f, i) => ({
                targetes: f.items.length,
                esq: Math.round(esquerres[i] - g.left),
                dre: Math.round(g.right - drets[i]),
            })).filter((x) => x.targetes < 3 && Math.abs(x.esq - x.dre) > 3),
            files: files.map((f) => f.items.length),
            /* Les portades han de seguir sent quadrades. Només es
               comproven les targetes que el navegador ha maquetat de
               debò: les que queden lluny de la pantalla tenen
               `content-visibility: auto` i el navegador no les calcula
               (l'amplada la sap el flex, però l'alçada és la de
               reserva, no la real). */
            quadrades: cards.map((c) => {
                const img = c.querySelector('.card');
                if (!img) return { classe: c.className, error: 'sense portada' };
                const w = c.getBoundingClientRect();
                /* Només les que es veuen: aquestes sí que estan
                   maquetades. */
                if (w.bottom <= 0 || w.top >= window.innerHeight) return null;
                const r = img.getBoundingClientRect();
                return {
                    classe: c.className,
                    w: Math.round(r.width * 10) / 10,
                    h: Math.round(r.height * 10) / 10,
                };
            }).filter((x) => x !== null)
                .filter((x) => x.error || Math.abs(x.w - x.h) >= 2),
        };
    });

    if (!m || m.error) {
        comprova(`${width}px: la graella es dibuixa`, false, m?.error || 'no hi ha graella');
    } else {
        comprova(`${width}px: sense vores buides als laterals`,
            m.voraEsq <= 2 && m.voraDre <= 2,
            `esq=${m.voraEsq} dre=${m.voraDre}`);
        comprova(`${width}px: cap fila amb forats`, m.forats.length === 0,
            `files=${m.files.join(',')} forats=${JSON.stringify(m.forats)}`);
        comprova(`${width}px: les files curtes estan centrades`, m.descentrades.length === 0,
            JSON.stringify(m.descentrades));
        comprova(`${width}px: les portades són quadrades`, m.quadrades.length === 0,
            JSON.stringify(m.quadrades.slice(0, 4)));
    }
    await page.close();
}

/* ================================================================
   3. Les targetes 2x2 (els jocs fixats i els de Poki)
   ================================================================ */

console.log('\n=== les targetes 2x2 ===');
/* A l'escriptori i a la tauleta hi ha targetes que ocupen el doble
   (una peça 2x2 dins la graella); al mòbil no: allà tots els jocs
   són del mateix tamany. Les 2x2 són les de Poki, que són al final
   del llistat; per mesurar-ne una de debò es cerca un text que en
   porti una (el navegador no maqueta les que queden lluny: tenen
   `content-visibility: auto`). Els jocs fixats del capçal tenen la
   mida normal, com la resta. */
for (const { width, doble } of [
    { width: 1920, doble: true },
    { width: 1024, doble: true },
    { width: 768, doble: true },
    { width: 641, doble: true },
    { width: 640, doble: false },
    { width: 390, doble: false },
]) {
    const page = await context.newPage();
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });

    /* Les targetes 2x2 ja no són a la primera fila: els jocs fixats
       (Smash Karts i My Perfect Hotel) tenen la mida normal, com la
       resta. Per mesurar una 2x2 de debò es cerca un text que porti
       un joc «destacat» de Poki: en cercar «arena» surten 16 jocs, un
       d'ells de mida doble i la resta normals, i és la fila real que
       es veu a pantalla que es mesura. */
    await page.evaluate(() => {
        const search = document.getElementById('gameSearch');
        if (!search) return;
        search.value = 'arena';
        search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(400);
    await page.waitForSelector('#gameGrid > .card-wrapper.featured', { timeout: 30000 });
    await page.waitForTimeout(300);

    const m = await page.evaluate(() => {
        const grid = document.getElementById('gameGrid');
        const g = grid.getBoundingClientRect();
        const cards = [...grid.querySelectorAll(':scope > .card-wrapper')];

        const files = [];
        for (const c of cards) {
            const fila = files.find((f) => Math.abs(f.top - c.offsetTop) < 2);
            if (fila) fila.items.push(c); else files.push({ top: c.offsetTop, items: [c] });
        }
        const fila = files.find((f) => f.items.some((c) => c.classList.contains('featured')));
        if (!fila) return { error: 'no hi ha cap fila amb targetes 2x2' };

        const dades = fila.items.map((c) => {
            const cover = c.querySelector('.card');
            const r = c.getBoundingClientRect();
            const cr = cover.getBoundingClientRect();
            const title = c.querySelector('.card-title')?.getBoundingClientRect();
            return {
                feat: c.classList.contains('featured'),
                w: r.width,
                cw: cr.width,
                ch: cr.height,
                /* Distància de la portada al capdamunt de la targeta:
                   si el contingut està centrat, no és zero. */
                top: cr.top - r.top,
                /* I el marge de sota: del final del contingut al final
                   de la targeta. Si els dos marges són iguals, el
                   contingut està centrat de debò (i no penjat). */
                bottom: title ? r.bottom - title.bottom : r.bottom - cr.bottom,
                h: r.height
            };
        });

        const normals = dades.filter((x) => !x.feat);
        const grans = dades.filter((x) => x.feat);

        /* L'amplada d'una columna: la de la targeta normal més
           estreta. (Una targeta sola a la fila s'estira tota, així que
           no serveix com a referència.) */
        const refer = Math.min(
            ...cards.filter((c) => !c.classList.contains('featured'))
                .map((c) => c.getBoundingClientRect().width));
        /* La separació real entre targetes (canvia amb la mida). */
        const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;

        const dreta = Math.max(...fila.items.map((c) => c.getBoundingClientRect().right));
        return {
            normals: normals.length,
            grans: grans.length,
            /* Una targeta 2x2 ha de ser el doble d'amplada que una de
               normal (és a dir, dues columnes amb la separació de
               mig), i la portada ha de continuar sent quadrada. */
            ample: grans.length > 0 ? grans[0].w : 0,
            ampleEsperada: refer > 0 ? 2 * refer + gap : 0,
            ampladaNormal: refer,
            quadrades: grans.every((x) => Math.abs(x.cw - x.ch) < 2),
            mides: grans.map((x) => `${x.cw}|${x.ch}`),
            /* El contingut de les targetes petites s'ha de centrar en
               la fila: si quedés a dalt, hi hauria un forat buit a
               sota (la fila és el doble d'alta per culpa de la 2x2).
               El centre vol dir que el marge de dalt i el de sota
               són iguals. */
            centrades: normals.length === 0 || normals.every(
                (x) => x.top > 20 && Math.abs(x.top - x.bottom) <= 4
            ),
            /* Els dos marges, per poder veure què ha fallat. */
            marges: normals.map((x) => `sup=${Math.round(x.top)} inf=${Math.round(x.bottom)}`),
            forat: Math.round(g.right - dreta),
        };
    });

    if (m.error) {
        comprova(`${width}px: hi ha una fila amb targetes 2x2`, false, m.error);
    } else if (doble) {
        comprova(`${width}px: la targeta 2x2 és el doble d'amplada`,
            Math.abs(m.ample - m.ampleEsperada) <= 4,
            `amplada=${Math.round(m.ample)} esperada=${Math.round(m.ampleEsperada)}`);
        comprova(`${width}px: la portada 2x2 és quadrada`, m.quadrades,
            `mides=${m.mides.join(',')}`);
        comprova(`${width}px: les targetes petites queden centrades a la fila`,
            m.centrades, JSON.stringify(m.marges ?? ''));
    } else {
        /* Al mòbil no hi ha 2x2: la targeta marcada és de la mateixa
           amplada que les altres. */
        comprova(`${width}px: no hi ha targetes 2x2`,
            Math.abs(m.ample - m.ampladaNormal) <= 2,
            `amplada=${Math.round(m.ample)} normal=${Math.round(m.ampladaNormal)}`);
    }
    comprova(`${width}px: la fila no deixa forat a la dreta`,
        m.forat <= 2, `forat=${m.forat}px`);

    await page.close();
}

/* ================================================================
   4. El mòbil: capçal, píl·la de pestanyes i full lateral
   ================================================================ */

console.log('\n=== el mòbil: capçal, píl·la de pestanyes i full lateral ===');
{
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });
    await page.waitForTimeout(400);

    const visible = (sel) => page.evaluate((s) => {
        const el = document.querySelector(s);
        if (!el) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getBoundingClientRect().width > 0;
    }, sel);

    /* --- EL CAPÇAL (a dalt) ------------------------------------
       El capçal és el logotip i el botó de menú, i viu a la part
       de dalt, per sota de l'àrea segura del sistema. */
    const capcal = await page.evaluate(() => {
        const barra = document.querySelector('.nav-left').getBoundingClientRect();
        const logo = document.querySelector('#logoLink').getBoundingClientRect();
        const burger = document.querySelector('#navBurger').getBoundingClientRect();
        const nav = document.querySelector('nav');
        const cs = getComputedStyle(nav);
        const cbarra = getComputedStyle(document.querySelector('.nav-left'));
        return {
            top: Math.round(barra.top),
            alada: Math.round(barra.height),
            logoEsq: Math.round(logo.left),
            burgerEsq: Math.round(burger.left),
            burgerDret: Math.round(burger.right),
            mateixaFila: Math.abs(logo.top - burger.top) < 14,
            pantalla: window.innerWidth,
            /* El marc del nav és un marc: no pot tapar els tocs. */
            marcToques: cs.pointerEvents,
            barraToques: cbarra.pointerEvents,
            /* I no pot tenir desfoque: el desfoque crea un context
               d'apilament i el full lateral no arribaria al peu. */
            marcFiltre: cs.backdropFilter,
        };
    });

    comprova('el capçal és a dalt', capcal.top <= 60, `top=${capcal.top}px`);
    comprova('el capçal és una barra de 56 px', capcal.alada === 56, `${capcal.alada}px`);
    comprova('el logotip és a l\'esquerra i el botó de menú a la dreta',
        capcal.logoEsq < capcal.burgerEsq && capcal.burgerDret >= capcal.pantalla - 32
        && capcal.mateixaFila, JSON.stringify(capcal));
    comprova('el marc del nav no intercepta els tocs del contingut',
        capcal.marcToques === 'none' && capcal.barraToques === 'auto',
        `marc=${capcal.marcToques} barra=${capcal.barraToques}`);
    comprova('el marc del nav no té desfoque (el full lateral ha d\'arribar al peu)',
        capcal.marcFiltre === 'none', `filtre=${capcal.marcFiltre}`);

    /* --- LA PÍL·LA DE PESTANYES (a baix) ----------------------
       Quatre pestanyes en una píl·la flotant, a la zona del
       polze, amb la mateixa alçada i el mateix material a tots
       dos caps de la pantalla. */
    const pila = await page.evaluate(() => {
        const bar = document.getElementById('tabBar');
        const r = bar.getBoundingClientRect();
        const items = [...bar.querySelectorAll('.tab-item')].map((b) => {
            const br = b.getBoundingClientRect();
            return {
                vista: b.dataset.view ?? 'perfil',
                etiqueta: b.querySelector('.tab-label')?.textContent.trim() ?? '',
                actiu: b.classList.contains('is-active'),
                w: Math.round(br.width),
                h: Math.round(br.height),
            };
        });
        return {
            top: Math.round(r.top),
            bottom: Math.round(r.bottom),
            ample: Math.round(r.width),
            pantalla: window.innerHeight,
            pantallaAmpla: window.innerWidth,
            z: Number(getComputedStyle(bar).zIndex),
            items,
        };
    });

    comprova('la píl·la de pestanyes és al peu de la pantalla',
        pila.bottom >= pila.pantalla - 30, `bottom=${pila.bottom} pantalla=${pila.pantalla}`);
    comprova('la píl·la té les quatre pestanyes',
        pila.items.length === 4, pila.items.map((i) => i.etiqueta).join(' / '));
    comprova('les pestanyes són Jocs, Estadístiques, Social i Perfil',
        pila.items.map((i) => i.vista).join('|') === 'arcade|stats|social|perfil'
        && pila.items.every((i) => i.etiqueta.length > 0),
        pila.items.map((i) => `${i.vista}:${i.etiqueta}`).join(' / '));
    comprova('cada pestanya té el mínim tactil de 44 px',
        pila.items.every((i) => i.h >= 44), pila.items.map((i) => `${i.w}x${i.h}`).join(' '));
    comprova('hi ha una pestanya activa', pila.items.filter((i) => i.actiu).length === 1);
    comprova('la píl·la no tapa tota l\'amplada (hi ha marge als laterals)',
        pila.ample <= pila.pantallaAmpla - 24, `ample=${pila.ample}px`);
    comprova('la píl·la és per damunt del contingut (z ≥ 1000)',
        pila.z >= 1000, `z=${pila.z}`);

    /* --- El contingut no ha de quedar sota cap cap -------------- */
    const contingut = await page.evaluate(() => {
        const cont = document.getElementById('scrollContainer');
        const cs = getComputedStyle(cont);
        const barra = document.querySelector('.nav-left').getBoundingClientRect();
        const pila = document.getElementById('tabBar').getBoundingClientRect();
        const cards = [...document.querySelectorAll('#gameGrid > .card-wrapper')];
        const primera = cards[0]?.getBoundingClientRect();

        /* Es baixa tot el fons: l'última targeta ha de quedar per damunt
           de la píl·la, no sota. */
        cont.scrollTop = cont.scrollHeight;
        const darrera = cards[cards.length - 1]?.getBoundingClientRect();

        return {
            paddingTop: Math.round(parseFloat(cs.paddingTop)),
            paddingBottom: Math.round(parseFloat(cs.paddingBottom)),
            primeraTop: primera ? Math.round(primera.top) : 0,
            barraBottom: Math.round(barra.bottom),
            darreraBottom: darrera ? Math.round(darrera.bottom) : 0,
            pilaTop: Math.round(pila.top),
        };
    });
    comprova('el contingut no comença sota el capçal',
        contingut.primeraTop >= contingut.barraBottom - 2,
        `primera=${contingut.primeraTop} capçal=${contingut.barraBottom}`);
    comprova('el contingut acaba per damunt de la píl·la de pestanyes',
        contingut.darreraBottom <= contingut.pilaTop,
        `darrera=${contingut.darreraBottom} píl·la=${contingut.pilaTop}`);
    comprova('el marge inferior és prou alt per la píl·la',
        contingut.paddingBottom >= 76, `${contingut.paddingBottom}px`);

    /* --- Al mòbil no hi ha tira de categories -------------------
       Els filtres viuen dins del full lateral. */
    comprova('al mòbil no es veu la tira de categories',
        !(await visible('#categoryContainer')));
    comprova('al mòbil no es veu el segment de pestanyes de la barra',
        !(await visible('.nav-center')));

    /* --- OBRIR EL FULL LATERAL DE LA DRETA ---------------------- */
    await page.click('#navBurger');

    /* S'espera que el full i el vel hagin arribat al seu lloc, no un
       temps fix: amb el temps fix la mesura es feia a mitjan
       transició quan la màquina anava carregada, i la prova fallava
       sense que hi hagués res malament. */
    await page.waitForFunction(
        () => {
            const vel = document.getElementById('sheetBackdrop');
            const full = document.getElementById('navMenu');
            if (!vel || !full) return false;
            const estic = getComputedStyle(vel);
            if (estic.opacity !== '1' || estic.pointerEvents === 'none') return false;
            return Math.abs(full.getBoundingClientRect().right - window.innerWidth) <= 1;
        },
        null,
        { timeout: 10000 }
    );
    await page.waitForTimeout(120);

    const full = await page.evaluate(() => {
        const p = document.getElementById('navMenu').getBoundingClientRect();
        const barra = document.querySelector('.nav-left').getBoundingClientRect();
        const vel = document.getElementById('sheetBackdrop');
        return {
            obert: document.querySelector('nav').classList.contains('menu-open'),
            top: Math.round(p.top),
            bottom: Math.round(p.bottom),
            left: Math.round(p.left),
            right: Math.round(p.right),
            ample: Math.round(p.width),
            pantalla: window.innerHeight,
            pantallaAmpla: window.innerWidth,
            barraBottom: Math.round(barra.bottom),
            z: Number(getComputedStyle(document.getElementById('navMenu')).zIndex),
            velVisible: getComputedStyle(vel).opacity !== '0'
                && getComputedStyle(vel).pointerEvents !== 'none',
        };
    });

    comprova('el menú s\'obre', full.obert);
    comprova('el full és a la dreta de la pantalla',
        Math.abs(full.right - full.pantallaAmpla) <= 1, `right=${full.right}`);
    comprova('el full neix sota el capçal',
        full.top >= full.barraBottom, `top=${full.top} capçal=${full.barraBottom}`);
    comprova('el full baixa fins al peu de la pantalla',
        full.bottom <= full.pantalla && full.bottom >= full.pantalla - 2,
        `bottom=${full.bottom} pantalla=${full.pantalla}`);
    comprova('el full no tapa tota l\'amplada (≤340 px)',
        full.ample <= 340 && full.ample <= full.pantallaAmpla - 32,
        `ample=${full.ample}px`);
    comprova('el full és a una capa molt alta (z ≥ 1200)', full.z >= 1200, `z=${full.z}`);
    comprova('el vel del full ennoga el contingut', full.velVisible);

    /* --- ELS FILTRES: llista d'iOS ----------------------------
       Icona, nom i fletxa; l'activa, en blau i en negreta. */
    const filtres = await page.evaluate(() => {
        const files = [...document.querySelectorAll('#filterList .filter-row')];
        return {
            total: files.length,
            files: files.map((f) => {
                const cs = getComputedStyle(f);
                return {
                    id: f.dataset.category,
                    icona: !!f.querySelector('.filter-row-icon svg'),
                    etiqueta: f.querySelector('.filter-row-label')?.textContent.trim() ?? '',
                    fletxa: !!f.querySelector('.filter-row-chevron'),
                    actiu: f.classList.contains('active'),
                    pressio: f.getAttribute('aria-pressed'),
                    color: cs.color,
                    pes: cs.fontWeight,
                    h: Math.round(f.getBoundingClientRect().height),
                };
            }),
            capcalera: document.querySelector('.sheet-title')?.textContent.trim() ?? '',
            /* Hi ha un sol control de tancament: el botó de menú del
               capçal, que es converteix en creu. El full no en té
               cap de propi: dues creus alhora confonen. */
            tancaments: document.querySelectorAll('.sheet-close, .nav-burger[aria-expanded="true"]').length,
        };
    });

    comprova('el full té els nou filtres', filtres.total === 9,
        String(filtres.total));
    comprova('cada filtre té icona, nom i fletxa',
        filtres.files.every((f) => f.icona && f.fletxa && f.etiqueta.length > 0),
        JSON.stringify(filtres.files.map((f) => f.etiqueta)));
    comprova('cada fila de filtre té el mínim tactil de 44 px',
        filtres.files.every((f) => f.h >= 44), JSON.stringify(filtres.files.map((f) => f.h)));
    comprova('només un filtre és l\'actiu',
        filtres.files.filter((f) => f.actiu).length === 1);
    const activa = filtres.files.find((f) => f.actiu);
    const inactiva = filtres.files.find((f) => !f.actiu);
    comprova('el filtre actiu és en blau i en negreta',
        !!activa && activa.pes === '700' && !!inactiva && activa.color !== inactiva.color,
        `activa=${activa?.color}/${activa?.pes} inactiva=${inactiva?.color}/${inactiva?.pes}`);
    comprova('el capçal del full diu «Categories»',
        filtres.capcalera === 'Categories', filtres.capcalera);
    comprova('hi ha un sol control de tancar (el botó de menú, en creu)',
        filtres.tancaments === 1, String(filtres.tancaments));

    /* El perfil NO és una fila del full: al mòbil és una pestanya. */
    comprova('el perfil no és una fila del full (és una pestanya)',
        !(await visible('#accountBtn')));

    /* --- TRIAR UN FILTRE: filtra i tanca el full ---------------- */
    const idAbans = await page.evaluate(() =>
        document.querySelectorAll('#gameGrid > .card-wrapper').length);
    await page.click('#filterList .filter-row[data-category="puzle"]');
    await page.waitForTimeout(800);
    const triat = await page.evaluate(() => ({
        obert: document.querySelector('nav').classList.contains('menu-open'),
        activa: document.querySelector('.filter-row.active')?.dataset.category,
        cartes: document.querySelectorAll('#gameGrid > .card-wrapper').length,
        vista: document.querySelector('.view.active')?.id,
    }));
    comprova('triar un filtre tanca el full', !triat.obert, JSON.stringify(triat));
    comprova('el filtre triat queda actiu a la llista',
        triat.activa === 'puzle', JSON.stringify(triat));
    comprova('triar un filtre canvia el catàleg',
        triat.cartes !== idAbans, `${idAbans} → ${triat.cartes}`);

    /* --- LES MANERES DE TANCAR EL FULL -------------------------- */
    const obert = () => page.evaluate(() =>
        document.querySelector('nav').classList.contains('menu-open'));

    await page.click('#navBurger');
    await page.waitForTimeout(400);
    comprova('el botó de menú obre el full', await obert());
    await page.click('#navBurger');
    await page.waitForTimeout(400);
    comprova('el mateix botó tanca el full', !(await obert()));

    /* El botó de menú es converteix en creu quan el full s obre,
       i la creu el tanca. */
    await page.click('#navBurger');
    await page.waitForTimeout(400);
    const creu = await page.evaluate(() => ({
        expandit: document.getElementById('navBurger').getAttribute('aria-expanded'),
        color: getComputedStyle(document.getElementById('navBurger')).backgroundColor,
    }));
    comprova('el botó de menú es converteix en creu en obrir el full',
        creu.expandit === 'true', JSON.stringify(creu));
    await page.click('#navBurger');
    await page.waitForTimeout(400);
    comprova('la creu tanca el full', !(await obert()));

    await page.click('#navBurger');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    comprova('la tecla Escape tanca el full', !(await obert()));

    await page.click('#navBurger');
    await page.waitForTimeout(400);
    await page.click('#sheetBackdrop', { position: { x: 40, y: 500 } });
    await page.waitForTimeout(400);
    comprova('tocar el vel tanca el full', !(await obert()));

    /* --- LA PÍL·LA DE PESTANYES NAVEGA ------------------------- */
    await page.click('#tabBar .tab-item[data-view="stats"]');
    await page.waitForTimeout(900);
    const vista = await page.evaluate(() => ({
        vista: document.querySelector('.view.active')?.id,
        activa: document.querySelector('.tab-item.is-active')?.dataset.view,
        segment: document.querySelector('.nav-link.active')?.dataset.view,
    }));
    comprova('la pestanya «Estadístiques» obre la vista de les estadístiques',
        vista.vista === 'view-stats', JSON.stringify(vista));
    comprova('la pestanya activa de la píl·la es marca',
        vista.activa === 'stats', JSON.stringify(vista));
    comprova('el segment de l\'escriptori també canvia',
        vista.segment === 'stats', JSON.stringify(vista));

    /* I en tornar a «Jocs», la píl·la torna a l'inici. */
    await page.click('#tabBar .tab-item[data-view="arcade"]');
    await page.waitForTimeout(900);
    const torna = await page.evaluate(() => ({
        vista: document.querySelector('.view.active')?.id,
        activa: document.querySelector('.tab-item.is-active')?.dataset.view,
    }));
    comprova('la pestanya «Jocs» torna al catàleg',
        torna.vista === 'view-arcade' && torna.activa === 'arcade', JSON.stringify(torna));

    /* --- A ESCRIPTORI TOT TORNA AL DE SEMPRE ------------------- */
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.waitForTimeout(700);
    const escriptori = await page.evaluate(() => {
        const n = document.querySelector('nav').getBoundingClientRect();
        return {
            top: Math.round(n.top),
            alada: Math.round(n.height),
            amplada: Math.round(n.width),
            centre: Math.abs((n.left + n.right) / 2 - window.innerWidth / 2),
        };
    });
    comprova('a escriptori el botó de menú desapareix', !(await visible('#navBurger')));
    comprova('a escriptori hi ha el segment i els botons',
        (await visible('.nav-center')) && (await visible('.nav-right')));
    comprova('a escriptori no hi ha la píl·la de pestanyes',
        !(await visible('#tabBar')));
    comprova('a escriptori la tira de categories torna',
        await visible('#categoryContainer'));
    comprova('a escriptori la barra torna a dalt i centrada',
        escriptori.top <= 30 && escriptori.alada === 56 && escriptori.centre <= 2,
        JSON.stringify(escriptori));

    await page.close();
}

/* ================================================================
   5. El mode rendiment al mòbil
   ================================================================ */

console.log('\n=== el mode rendiment al mòbil ===');
{
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    /* El mode rendiment s'encén abans que la pàgina carregui: el
       codi el llegeix del `localStorage` a l'arrencada. */
    await page.addInitScript(() => {
        try { localStorage.setItem('ulaPerformanceMode', '1'); } catch { /* res */ }
    });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });
    await page.waitForTimeout(800);

    await page.click('#navBurger');
    await page.waitForTimeout(500);

    /* En mode rendiment no hi ha desfoque: si el cos del vidre
       seguís sent translúcid, el contingut de fons es veuria a través
       del text i el menú seria llegible només a la sortida. Per això
       els tokens `--liquid-*` s'han d'opacificar en aquest mode. */
    const mode = await page.evaluate(() => {
        const alfa = (color) => {
            const m = color.match(/rgba?\(([^)]+)\)/);
            if (!m) return null;
            const p = m[1].split(',').map((v) => parseFloat(v));
            return p.length === 4 ? p[3] : 1;
        };
        const capcal = getComputedStyle(document.querySelector('.nav-left'));
        const pila = getComputedStyle(document.getElementById('tabBar'));
        const panel = getComputedStyle(document.getElementById('navMenu'));
        return {
            actiu: document.body.classList.contains('performance-mode'),
            capcalFons: capcal.backgroundColor,
            capcalAlfa: alfa(capcal.backgroundColor),
            capcalImatge: capcal.backgroundImage,
            capcalFiltre: capcal.backdropFilter,
            pilaAlfa: alfa(pila.backgroundColor),
            pilaFiltre: pila.backdropFilter,
            panelFons: panel.backgroundColor,
            panelAlfa: alfa(panel.backgroundColor),
            panelFiltre: panel.backdropFilter,
        };
    });
    comprova('el mode rendiment s’activa', mode.actiu, JSON.stringify(mode));
    comprova('en mode rendiment el capçal no deixa veure el contingut a través',
        mode.capcalAlfa === 1 && mode.capcalImatge === 'none',
        `fons=${mode.capcalFons} alfa=${mode.capcalAlfa} imatge=${mode.capcalImatge}`);
    comprova('en mode rendiment la píl·la no deixa veure el contingut a través',
        mode.pilaAlfa === 1, `alfa=${mode.pilaAlfa}`);
    comprova('en mode rendiment el menú no deixa veure el contingut a través',
        mode.panelAlfa === 1, `fons=${mode.panelFons} alfa=${mode.panelAlfa}`);
    comprova('en mode rendiment no hi ha desfoque enlloc',
        mode.capcalFiltre === 'none' && mode.pilaFiltre === 'none'
        && mode.panelFiltre === 'none',
        `capçal=${mode.capcalFiltre} píl·la=${mode.pilaFiltre} menú=${mode.panelFiltre}`);

    await page.close();
}

/* ================================================================
   6. La vora difuminada de la tira de categories
   ================================================================ */

console.log('\n=== la vora de la tira de categories ===');
{
    /* La tira de categories és de l'escriptori: al mòbil els filtres
       viuen dins del full lateral. A 641 px és on encara desborda
       (les nou píldores no hi caben senceres). */
    const page = await context.newPage();
    await page.setViewportSize({ width: 641, height: 844 });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });
    await page.waitForTimeout(800);

    /* L'estat de la vora: quines classes té el contenidor i quina és
       la mida de la difuminació a cada extrem. */
    const vora = () => page.evaluate(() => {
        const c = document.getElementById('categoryContainer');
        const w = document.getElementById('pillWrapper');
        const cs = getComputedStyle(w);
        return {
            classes: c.className,
            scrollLeft: Math.round(w.scrollLeft),
            max: Math.round(w.scrollWidth - w.clientWidth),
            fadeLeft: parseFloat(cs.getPropertyValue('--fade-left')) || 0,
            fadeRight: parseFloat(cs.getPropertyValue('--fade-right')) || 0,
        };
    });

    /* La càpsula de vidre ha de conservar el seu contorn: si la vora
       fos un degradat opac per damunt, l'esborraria. */
    const capsula = await page.evaluate(() => {
        const c = getComputedStyle(document.getElementById('categoryContainer'));
        const w = getComputedStyle(document.getElementById('pillWrapper'));
        return {
            radi: c.borderTopLeftRadius,
            vora: c.borderTopWidth,
            fons: c.backgroundImage,
            mascara: w.maskImage,
            /* El degradat opac per damunt ja no hi ha de ser. */
            overlay: getComputedStyle(document.getElementById('categoryContainer'), '::after').backgroundImage,        };
    });
    comprova('la càpsula de la tira conserva el contorn arrodonit',
        capsula.radi === '20px' && capsula.vora === '1px',
        `radi=${capsula.radi} vora=${capsula.vora}`);
    comprova('la vora difuminada no tapa la càpsula amb un degradat opac',
        capsula.overlay === 'none', `overlay=${capsula.overlay}`);
    comprova('el contingut es difumina amb una màscara, no amb pintura',
        capsula.mascara.includes('linear-gradient'), `mascara=${capsula.mascara.slice(0, 40)}`);

    /* El fons blau de la categoria activa ha de cobrir tota l'alçada
       de la píldora. Quan el padding de la càpsula es va traslladar del
       wrapper al contenidor, el fons es va quedar amb el `top: 4px` i
       el `calc(100% - 8px)` de quan el wrapper encara el tenia: el
       remarcat quedava 8 px més curt que el text. */
    const remarque = await page.evaluate(() => {
        const actiu = document.querySelector('.category-item.active');
        const fons = document.getElementById('activePill');
        if (!actiu || !fons) return null;
        const ra = actiu.getBoundingClientRect();
        const rf = fons.getBoundingClientRect();
        return {
            alcadaPillola: Math.round(ra.height * 10) / 10,
            alcadaFons: Math.round(rf.height * 10) / 10,
            diferencia: Math.round((rf.height - ra.height) * 10) / 10,
            topFons: Math.round(rf.top - ra.top),
            /* El fons ha d'encabir la píldola: ni més alt ni més baix. */
            encaixa: rf.top <= ra.top + 1 && rf.bottom >= ra.bottom - 1
        };
    });
    comprova('el remarkable blau té tota l\'alçada de la píldora activa',
        !!remarque && remarque.encaixa && Math.abs(remarque.diferencia) <= 1,
        JSON.stringify(remarque));

    /* Al començament: hi ha més a la dreta, i res a l'esquerra. */
    const inici = await vora();
    comprova('al començament la vora només és a la dreta',
        inici.max > 0 && inici.fadeRight > 0 && inici.fadeLeft === 0,
        JSON.stringify(inici));

    /* Al mig: hi ha contingut als dos costats. */
    await page.evaluate(() => {
        const w = document.getElementById('pillWrapper');
        w.scrollLeft = Math.round((w.scrollWidth - w.clientWidth) / 2);
    });
    await page.waitForTimeout(400);
    const mig = await vora();
    comprova('al mig hi ha vora als dos extrems',
        mig.fadeLeft > 0 && mig.fadeRight > 0, JSON.stringify(mig));

    /* Al final: no hi ha res més a la dreta, així que la vora dreta ha
       de desapareixer (i la darrera categoria es veu sencera). */
    await page.evaluate(() => {
        const w = document.getElementById('pillWrapper');
        w.scrollLeft = w.scrollWidth;
    });
    await page.waitForTimeout(400);
    const final = await vora();
    comprova('al final del desplaçament la vora dreta desapareix',
        final.fadeRight === 0 && final.fadeLeft > 0, JSON.stringify(final));

    await page.close();
}

await browser.close();
server.close();

console.log(errors === 0 ? '\nTotes les comprovacions són correctes.' : `\n${errors} comprovació(ns) fallen.`);
process.exit(errors === 0 ? 0 : 1);
