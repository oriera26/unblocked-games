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
   3. Les targetes 2x2 (els jocs de Poki)
   ================================================================ */

console.log('\n=== les targetes 2x2 ===');
/* A l'escriptori i a la tauleta hi ha targetes que ocupen el doble
   (una peça 2x2 dins la graella); al mòbil no: allà tots els jocs
   són del mateix tamany. */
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
    await page.waitForTimeout(600);

    /* Simula una fila amb targetes 2x2: les mateixes que hi ha al
       final del catàleg (els jocs de Poki). Es marquen targetes de la
       primera fila, que és la que es veu a pantalla: les que queden
       lluny no estan maquetades pel navegador (tenen
       `content-visibility: auto`) i les seves mides no serien reals. */
    await page.evaluate(() => {
        const cards = [...document.querySelectorAll('#gameGrid > .card-wrapper')];
        const primeraFila = cards.filter((c) => c.offsetTop === cards[0].offsetTop);
        /* L'última de la fila sempre, i una de més si la fila és
           prou llarga (al mòbil la fila només en té dues). */
        const marques = new Set([primeraFila.length - 1]);
        if (primeraFila.length > 3) marques.add(2);
        marques.forEach((i) => primeraFila[i]?.classList.add('featured'));
    });
    await page.waitForTimeout(400);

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
   4. El nav del mòbil
   ================================================================ */

console.log('\n=== el nav del mòbil ===');
{
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });

    const visible = (sel) => page.evaluate((s) => {
        const el = document.querySelector(s);
        if (!el) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getBoundingClientRect().width > 0;
    }, sel);

    const geo = await page.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        const nav = r('nav');
        const logo = r('#logoLink');
        const burger = r('#navBurger');
        return {
            navDret: Math.round(nav.right),
            logoDret: Math.round(logo.right),
            burgerEsq: Math.round(burger.left),
            mateixaFila: Math.abs(logo.top - burger.top) < 14,
        };
    });

    comprova('el botó de menú es veu', await visible('#navBurger'));
    comprova('amb el menú tancat no hi ha pestanyes ni botons',
        !(await visible('.nav-center')) && !(await visible('.nav-right')));
    comprova('el logotip és a l’esquerra i el botó a la dreta',
        geo.logoDret < geo.burgerEsq && geo.burgerEsq > geo.navDret - 60 && geo.mateixaFila,
        JSON.stringify(geo));

    await page.click('#navBurger');
    await page.waitForTimeout(500);

    comprova('el menú obert mostra el segment de pestanyes', await visible('.nav-center'));
    comprova('el menú obert mostra els botons', await visible('.nav-right'));
    const pestanyes = await page.evaluate(() =>
        [...document.querySelectorAll('.nav-link')].map((l) => l.textContent.trim()));
    comprova('hi ha les tres pestanyes', pestanyes.length === 3, pestanyes.join(' / '));

    /* El segment blau ha de coincidir amb la pestanya activa. El
       segment llisca amb una transició de 0,45 s, així que cal
       esperar que s'aturi abans de comparar les mides. */
    const segment = await page.waitForFunction(() => {
        const bg = document.getElementById('activeTab').getBoundingClientRect();
        const link = document.querySelector('.nav-link.active').getBoundingClientRect();
        return Math.abs(bg.left - link.left) < 2 && Math.abs(bg.width - link.width) < 2;
    }, null, { timeout: 5000 }).then(() => true).catch(async () => {
        const d = await page.evaluate(() => {
            const bg = document.getElementById('activeTab');
            const active = document.querySelector('.nav-link.active');
            const b = bg.getBoundingClientRect();
            const a = active.getBoundingClientRect();
            return `bg=${Math.round(b.left)}x${Math.round(b.width)} link=${Math.round(a.left)}x${Math.round(a.width)} ` +
                `style=${bg.style.left}/${bg.style.width} offset=${active.offsetLeft}/${active.offsetWidth} ` +
                `pare=${active.offsetParent?.className}`;
        });
        return d;
    });
    comprova('el segment blau és sota la pestanya activa', segment === true, segment === true ? '' : segment);

    /* El desplegable ha de ser un full compacte que surt per DAMUNT
       de la barra del nav (que és una píl·la flotant a la part de
       baix), i no un llençol a tota l'amplada penjat a sota. */
    const panel = await page.evaluate(() => {
        const p = document.getElementById('navMenu').getBoundingClientRect();
        const n = document.querySelector('nav').getBoundingClientRect();
        return {
            perSobre: p.bottom <= n.top + 2,
            fullBottom: Math.round(p.bottom),
            navTop: Math.round(n.top),
            dinsPantalla: p.left >= 0 && p.right <= window.innerWidth && p.bottom <= window.innerHeight,
            ample: Math.round(p.width),
            ampleNav: Math.round(n.width),
            navAlada: Math.round(n.height),
            navBottom: Math.round(n.bottom),
            pantalla: window.innerHeight,
            ancoratDreta: Math.abs(p.right - n.right) < 40
        };
    });
    comprova('el desplegable surt per damunt de la barra del nav', panel.perSobre,
        `fullBottom=${panel.fullBottom} navTop=${panel.navTop}`);
    comprova('el desplegable no surt de la pantalla', panel.dinsPantalla,
        `ample=${panel.ample}px`);
    comprova('el desplegable no ocupa tota l\'amplada (≤320 px)', panel.ample <= 320,
        `ample=${panel.ample}px, barra=${panel.ampleNav}px`);
    comprova('el desplegable està ancorat a la dreta, com el botó de menú', panel.ancoratDreta,
        `amplada=${panel.ample}px`);
    comprova('la barra del nav és una píl·la flotant a la part de baix',
        panel.navBottom >= panel.pantalla - 30,
        `navBottom=${panel.navBottom} pantalla=${panel.pantalla}`);

    /* --- Les files del desplegable ------------------------------
       Cinc files curtes, en aquest ordre: el perfil, la cerca, la
       sincronització (amb la versió al costat), el tema i la
       configuració. La barra del nav no canvia de mida: el que
       canvia és el full, que puja per damunt de la barra. */
    const files = await page.evaluate(() => {
        const mides = [];
        for (const sel of ['#accountBtn', '#searchContainer', '#updateWrap', '.theme-btn', '#settingsBtn']) {
            const el = document.querySelector(sel);
            if (!el) return { error: `falta ${sel}` };
            const r = el.getBoundingClientRect();
            mides.push({
                sel,
                x: Math.round(r.x),
                w: Math.round(r.width),
                h: Math.round(r.height),
                etiqueta: el.querySelector('.nav-row-label')?.textContent.trim() ?? '',
                versio: el.querySelector('.nav-version')?.textContent.trim() ?? '',
            });
        }
        const nav = document.querySelector('nav').getBoundingClientRect();
        const panel = document.getElementById('navMenu').getBoundingClientRect();
        const cerca = document.getElementById('gameSearch').getBoundingClientRect();
        return {
            mides,
            navAlada: Math.round(nav.height),
            panelAlada: Math.round(panel.height),
            cercaAmple: Math.round(cerca.width),
        };
    });

    if (files.error) {
        comprova('el desplegable té les cinc files', false, files.error);
    } else {
        const esperat = ['El meu perfil', 'Cerca', 'Sincronitzar Versió', 'Canvia el tema', 'Configuració'];
        comprova('les files del menú tenen el text correcte',
            files.mides.every((m, i) => m.etiqueta === esperat[i]),
            files.mides.map((m) => `${m.etiqueta}`).join(' / '));
        comprova('les files són compactes (44 px, el mínim tactil) i ocupen l\'amplada del full',
            files.mides.every((m) => m.h >= 44 && m.h <= 46 && m.w >= 260),
            files.mides.map((m) => `${m.w}x${m.h}`).join(' '));
        comprova('les files estan alineades a l\'esquerra',
            new Set(files.mides.map((m) => m.x)).size === 1,
            files.mides.map((m) => m.x).join(','));
        comprova('la versió és al costat de la fila de sincronització',
            /^v\d/.test(files.mides[2].versio), files.mides[2].versio);
        comprova('la barra del nav no canvia de mida en obrir el menú',
            files.navAlada === 56, `${files.navAlada}px`);
        comprova('el desplegable és compacte (≤340 px)', files.panelAlada <= 340,
            `${files.panelAlada}px`);
        comprova('el camp de cerca ja és expandit', files.cercaAmple > 100,
            `${files.cercaAmple}px`);
    }

    /* El desplegable de configuració ha de quedar dins del desplegable
       del nav: és un desplegable dins d'un altre, no un panell flotant
       que penga per fora. */
    await page.click('#settingsBtn');
    await page.waitForTimeout(500);
    const config = await page.evaluate(() => {
        const m = document.getElementById('settingsMenu');
        const r = m.getBoundingClientRect();
        const p = document.getElementById('navMenu').getBoundingClientRect();
        return {
            obert: m.classList.contains('open'),
            dinsDelPanel: r.left >= p.left - 1 && r.right <= p.right + 1 && r.bottom <= p.bottom + 1,
            dinsPantalla: r.left >= 0 && r.right <= window.innerWidth,
        };
    });
    comprova('el desplegable de configuració s’obre', config.obert);
    comprova('el desplegable de configuració és dins del desplegable del nav',
        config.dinsDelPanel, JSON.stringify(config));
    comprova('el desplegable de configuració queda dins de la pantalla',
        config.dinsPantalla);

    /* En prémer «Configuració», tot el desplegable es converteix en
       la configuració: les files del menú s'amaguen i només queda el
       panell, amb el botó de plegar per tornar enrere. */
    const vistaConfig = await page.evaluate(() => {
        const nav = document.querySelector('nav');
        const visible = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return false;
            const cs = getComputedStyle(el);
            return cs.display !== 'none' && cs.visibility !== 'hidden';
        };
        return {
            configOpen: nav.classList.contains('config-open'),
            pestanyes: visible('.nav-center'),
            perfil: visible('#accountBtn'),
            tema: visible('.theme-btn'),
            cerca: visible('#searchContainer'),
            botóConfig: visible('#settingsBtn'),
            panell: visible('#settingsMenu'),
            plegar: visible('#settingsFold'),
        };
    });
    comprova('en obrir la configuració, el desplegable es converteix en ella',
        vistaConfig.configOpen && vistaConfig.panell && !vistaConfig.pestanyes
        && !vistaConfig.perfil && !vistaConfig.tema && !vistaConfig.cerca
        && !vistaConfig.botóConfig, JSON.stringify(vistaConfig));
    comprova('hi ha el botó de plegar per tornar al menú', vistaConfig.plegar);

    /* I la llista d'idiomes, un tercer nivell, dins de la
       configuració.

       Les cent opcions **no es creen en arrencar**: en arrencar són
       cent botons al DOM que no es veuen, i el navegador baixa la
       font «medium» (109 KB) només per dibuixar-los. La llista es
       construeix quan s'obre. */
    const abans = await page.evaluate(() => ({
        opcions: document.getElementById('langMenu').children.length,
        trigger: document.getElementById('langCurrent').textContent
    }));
    comprova('la llista d’idiomes no es crea en arrencar',
        abans.opcions === 0 && Boolean(abans.trigger), JSON.stringify(abans));

    await page.click('#langTrigger');
    await page.waitForTimeout(400);
    const idioma = await page.evaluate(() => {
        const l = document.getElementById('langMenu').getBoundingClientRect();
        const c = document.getElementById('settingsMenu').getBoundingClientRect();
        return {
            obert: document.getElementById('langMenu').classList.contains('open') ||
                document.getElementById('langSelect').classList.contains('open'),
            dins: l.left >= c.left - 1 && l.right <= c.right + 1,
            opcions: document.getElementById('langMenu').children.length,
            marcada: document.getElementById('langMenu').querySelectorAll('.lang-option.active').length,
        };
    });
    comprova('la llista d’idiomes s’obre dins de la configuració',
        idioma.obert && idioma.dins, JSON.stringify(idioma));
    comprova('en obrir-se, la llista crea les cent opcions i en marca una',
        idioma.opcions === 100 && idioma.marcada === 1, JSON.stringify(idioma));

    /* I el botó de plegar: en prémer-lo, es torna al menú anterior
       (les files del menú tornen a sortir i la configuració es
       tanca). */
    await page.click('#settingsFold');
    await page.waitForTimeout(400);
    const torna = await page.evaluate(() => ({
        configOpen: document.querySelector('nav').classList.contains('config-open'),
        pestanyes: getComputedStyle(document.querySelector('.nav-center')).display !== 'none',
        perfil: getComputedStyle(document.getElementById('accountBtn')).display !== 'none',
        config: document.getElementById('settingsMenu').classList.contains('open'),
    }));
    comprova('el botó de plegar torna al menú anterior',
        !torna.configOpen && torna.pestanyes && torna.perfil && !torna.config,
        JSON.stringify(torna));

    /* En tancar el desplegable del nav, la configuració s'ha de
       tancar també: si no, en reobrir-la sortiria sola. */
    await page.click('#navBurger');
    await page.waitForTimeout(400);
    const tancatTot = await page.evaluate(() => ({
        nav: document.querySelector('nav').classList.contains('menu-open'),
        config: document.getElementById('settingsMenu').classList.contains('open'),
    }));
    comprova('en tancar el menú es tanca també la configuració',
        !tancatTot.nav && !tancatTot.config, JSON.stringify(tancatTot));

    /* Tancar el menú en canviar de pestanya. */
    await page.click('#navBurger');
    await page.waitForTimeout(400);
    await page.click('#link-stats');
    await page.waitForTimeout(800);
    const tancat = await page.evaluate(() => ({
        obert: document.querySelector('nav').classList.contains('menu-open'),
        vista: document.querySelector('.view.active')?.id,
    }));
    comprova('en canviar de pestanya el menú es tanca', !tancat.obert && tancat.vista === 'view-stats',
        JSON.stringify(tancat));

    /* --- Les maneres de tancar el menú --------------------------
       Amb la barra ara a la part de baix, el menú s'obre i es tanca
       amb el mateix botó, i el tancament ha de funcionar igual que
       abans: el botó, la tecla Escape i un clic fora. */
    const obert = () => page.evaluate(() =>
        document.querySelector('nav').classList.contains('menu-open'));

    await page.click('#navBurger');
    await page.waitForTimeout(400);
    comprova('el botó de menú obre el desplegable', await obert());
    await page.click('#navBurger');
    await page.waitForTimeout(400);
    comprova('el mateix botó tanca el desplegable', !(await obert()));

    await page.click('#navBurger');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    comprova('la tecla Escape tanca el desplegable', !(await obert()));

    await page.click('#navBurger');
    await page.waitForTimeout(400);
    /* Un clic al mig de la pantalla, lluny del full i de la barra. */
    await page.mouse.click(30, 120);
    await page.waitForTimeout(400);
    comprova('un clic fora tanca el desplegable', !(await obert()));

    /* En tornar a escriptori, el nav ha de tornar a ser el de sempre. */
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.waitForTimeout(600);
    comprova('a escriptori el botó de menú desapareix', !(await visible('#navBurger')));
    comprova('a escriptori hi ha el segment i els botons',
        (await visible('.nav-center')) && (await visible('.nav-right')));

    /* I a escriptori la barra torna a ser la de sempre: a dalt,
       centrada, amb la mateixa alçada. */
    const escriptori = await page.evaluate(() => {
        const n = document.querySelector('nav').getBoundingClientRect();
        return {
            top: Math.round(n.top),
            alada: Math.round(n.height),
            amplada: Math.round(n.width),
            centre: Math.abs((n.left + n.right) / 2 - window.innerWidth / 2),
        };
    });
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
        const nav = getComputedStyle(document.querySelector('nav'));
        const panel = getComputedStyle(document.getElementById('navMenu'));
        return {
            actiu: document.body.classList.contains('performance-mode'),
            navFons: nav.backgroundColor,
            navAlfa: alfa(nav.backgroundColor),
            navImatge: nav.backgroundImage,
            panelFons: panel.backgroundColor,
            panelAlfa: alfa(panel.backgroundColor),
            navFiltre: nav.backdropFilter,
        };
    });
    comprova('el mode rendiment s’activa', mode.actiu, JSON.stringify(mode));
    comprova('en mode rendiment la barra no deixa veure el contingut a través',
        mode.navAlfa === 1 && mode.navImatge === 'none',
        `fons=${mode.navFons} alfa=${mode.navAlfa} imatge=${mode.navImatge}`);
    comprova('en mode rendiment el menú no deixa veure el contingut a través',
        mode.panelAlfa === 1, `fons=${mode.panelFons} alfa=${mode.panelAlfa}`);

    await page.close();
}

/* ================================================================
   6. La vora difuminada de la tira de categories
   ================================================================ */

console.log('\n=== la vora de la tira de categories ===');
{
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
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
            overlay: getComputedStyle(document.getElementById('categoryContainer'), '::after').backgroundImage,
        };
    });
    comprova('la càpsula de la tira conserva el contorn arrodonit',
        capsula.radi === '20px' && capsula.vora === '1px',
        `radi=${capsula.radi} vora=${capsula.vora}`);
    comprova('la vora difuminada no tapa la càpsula amb un degradat opac',
        capsula.overlay === 'none', `overlay=${capsula.overlay}`);
    comprova('el contingut es difumina amb una màscara, no amb pintura',
        capsula.mascara.includes('linear-gradient'), `mascara=${capsula.mascara.slice(0, 40)}`);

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
