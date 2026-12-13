#!/usr/bin/env node
/**
 * check-app-package.mjs · el paquet de l'app d'escriptori.
 *
 * L'app d'escriptori no és el lloc web: és el lloc web servit des del
 * disc, amb alguns fitxers que **no** hi van perquè no calen (i perquè
 * el paquet ha de caber dins un instal·lador).
 *
 * Aquesta eina simula el filtre d'electron-builder (`build.extraResources[0].filter`)
 * amb la mateixa lògica que fa servir electron-builder (minimatch, l'últim
 * patró que coincideix mana i el filtre també es mira per als
 * directoris) i en calcula el resultat: què hi aniria, quant pesaria i
 * quines coses s'hi quedarien fora.
 *
 * Fa tres comprovacions:
 *
 *   1. **La mida.** L'instal·lador de Windows el fa el NSIS, que té un
 *      límit dur de 2 GB: amb un paquet més gran, `makensis` peta amb
 *      «Internal compiler error #12345» i no es publica res. El límit
 *      que es posa aquí és de 1,2 GB per als recursos del lloc, que
 *      amb el runtime d'Electron deixa l'instal·lador al voltant dels
 *      700 MB: llarg de marge.
 *   2. **El que hi ha de ser i el que no.** Els vídeos, els jocs
 *      remots i els jocs offline grans no hi han de ser (es serveixen
 *      des del repositori); les portades publicades, els LQIP i els
 *      jocs del lloc han d'hi ser tots.
 *   3. **Les peticions del navegador.** Es carrega el lloc en un
 *      navegador de veritat, es registren les peticions que van al
 *      servidor local i es comprova que totes hi són al paquet: si el
 *      navegador demana alguna cosa que no viatja, l'app es queda
 *      sense.
 *
 * Ús: node tools/check-app-package.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { Minimatch } from 'minimatch';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';
import { trackedFiles } from './site-files.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const MB = 1024 * 1024;
const GB = 1024 * MB;

/**
 * El límit dels recursos del lloc dins el paquet.
 *
 * El NSIS no pot fer un instal·lador de més de 2 GB. El runtime
 * d'Electron ocupa ~250 MB (i ~100 MB comprimit), de manera que els
 * recursos del lloc no poden passar de ~1,7 GB. Aquí es posa un límit
 * molt més baix (1,2 GB) perquè l'instal·lador no quedi al fil de la
 *Synopsis: es vol un instal·lador que es pugui baixar de una tirada.
 */
const LIMIT_SITE = Math.round(1.2 * GB);

/* --- El filtre, replicat d'electron-builder --------------------------- */

/**
 * Normalitza un patró com ho fa electron-builder.
 *
 * @param {string} pattern
 * @returns {string}
 */
function normalitza(pattern) {
    if (pattern.startsWith('./')) pattern = pattern.slice(2);
    return path.posix.normalize(pattern.replace(/\\/g, '/'));
}

/**
 * Els patrons compilats, com els fa `FileMatcher.computeParsedPatterns`.
 *
 * @param {string[]} patterns
 * @returns {Minimatch[]}
 */
function compila(patterns) {
    const out = [];
    for (const pattern of patterns) {
        const p = normalitza(pattern);
        const parsed = new Minimatch(p, { dot: true });
        out.push(parsed);
        /* Els patrons que no tenen punt ni comodins, com una carpeta,
           també es apliquen al que hi ha dins. */
        if (!p.includes('.') && !hasMagic(parsed)) {
            out.push(new Minimatch(`${p}/**/*`, { dot: true }));
        }
    }
    return out;
}

/**
 * El patró té comodins? (el mateix criteri que electron-builder)
 *
 * @param {Minimatch} parsed
 * @returns {boolean}
 */
function hasMagic(parsed) {
    if (parsed.set.length > 1) return true;
    for (const part of parsed.set[0]) {
        if (typeof part !== 'string') return true;
    }
    return false;
}

/**
 * El filtre: `true` si el fitxer (o directori) hi va al paquet.
 *
 * @param {Minimatch[]} patterns
 * @param {string} rel ruta relativa a l'arrel, amb barres `/`
 * @param {boolean} isDir
 * @returns {boolean}
 */
function passa(patterns, rel, isDir) {
    if (rel === 'node_modules') return false;

    let match = false;
    for (const pattern of patterns) {
        /* Només es Tested els inclusions quan encara no ha quadrat, i
           les exclusions quan ja ha quadrat: és la lògica exacta
           d'electron-builder. */
        if (match !== pattern.negate) continue;
        match = pattern.match(rel, isDir && !pattern.negate);
    }
    return match;
}

/* --- El recorregut ----------------------------------------------------- */

/**
 * Els fitxers que anirien al paquet, amb la mida de cada un.
 *
 * Només es consideren els fitxers **versionats**: al servidor de GitHub
 * el paquet es construeix des d'un checkout del repositori, i allà no hi
 * ha els fitxers que `.gitignore` deixa fora (els jocs de Poki que es
 * queden al disc per poder-hi jugar en local). Si la simulació comptés
 * aquests fitxers, donaria un paquet més gran del que serà de debò.
 *
 * @param {string[]} filter
 * @returns {{rel: string, size: number}[]}
 */
function fitxersDelPaquet(filter) {
    const patterns = compila(filter);
    const out = [];

    /* Els fitxers que hi ha al repositori. */
    const versionats = new Set(trackedFiles() ?? []);

    /* Es recorre només el que pot contenir alguna cosa del paquet:
       `assets/` i l'arrel. La resta (`.git`, `node_modules`, `dist`,
       `_site`) el filtre l'exclou igual. */
    const arrels = ['assets'];

    for (const arrel of arrels) {
        const base = resolve(ROOT, arrel);
        if (!fs.existsSync(base)) continue;
        const pila = [base];
        while (pila.length) {
            const dir = pila.pop();
            for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
                const abs = path.join(dir, entrada.name);
                const rel = path.relative(ROOT, abs).split(path.sep).join('/');
                const isDir = entrada.isDirectory();
                if (!passa(patterns, rel, isDir)) continue;
                if (isDir) pila.push(abs);
                else {
                    if (versionats.size && !versionats.has(rel)) continue;
                    out.push({ rel, size: fs.statSync(abs).size });
                }
            }
        }
    }

    /* Els fitxers de l'arrel que s'han demanat explícitament. */
    for (const rel of [
        'index.html', 'offline.html', 'manifest.json', 'service-worker.js',
        'version.json', 'tools/server.js', '.nojekyll',
        'googlea299b6218e33ce08.html'
    ]) {
        if (!passa(patterns, rel, false)) continue;
        const abs = resolve(ROOT, rel);
        if (fs.existsSync(abs)) out.push({ rel, size: fs.statSync(abs).size });
    }

    return out;
}

/* --- Les comprovacions ------------------------------------------------- */

/**
 * Comprova el paquet de l'app.
 *
 * @returns {Promise<{ok: boolean, errors: string[], avisos: string[], total: number}>}
 */
export async function checkAppPackage() {
    const errors = [];
    const avisos = [];

    const pkg = JSON.parse(fs.readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
    const filter = pkg.build?.extraResources?.[0]?.filter;
    if (!Array.isArray(filter)) {
        return {
            ok: false,
            errors: ['el package.json no té build.extraResources[0].filter'],
            avisos,
            total: 0
        };
    }

    const fitxers = fitxersDelPaquet(filter);
    const total = fitxers.reduce((a, f) => a + f.size, 0);
    const rutes = new Set(fitxers.map((f) => f.rel));

    /* 1. La mida. */
    if (total > LIMIT_SITE) {
        errors.push(
            `el paquet fa ${(total / GB).toFixed(2)} GB i el límit és ` +
            `${(LIMIT_SITE / GB).toFixed(1)} GB: l'instal·lador de Windows ` +
            `no es podrà construir (el NSIS no passa de 2 GB)`
        );
    }

    /* 2. El que hi ha de ser i el que no. */
    const exclusions = fs.existsSync(resolve(ROOT, 'tools', 'remote-files.txt'))
        ? fs
            .readFileSync(resolve(ROOT, 'tools', 'remote-files.txt'), 'utf8')
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('#'))
        : [];

    const noHiHaDeSer = [
        ...filter
            .filter((p) => p.startsWith('!') && !p.includes('*'))
            .map((p) => p.slice(1))
            .filter((p) => p.startsWith('assets/'))
    ];
    for (const rel of noHiHaDeSer) {
        if (rutes.has(rel)) {
            errors.push(`${rel} hi hauria de ser al paquet però hi és`);
        }
    }

    /* Els vídeos, sencer: no en pot quedar cap. */
    const videos = fitxers.filter((f) => f.rel.startsWith('assets/videos/'));
    if (videos.length) {
        errors.push(
            `el paquet encara hi porta ${videos.length} vídeos ` +
            `(${(videos.reduce((a, f) => a + f.size, 0) / MB).toFixed(1)} MB)`
        );
    }

    /* Les portades publicades i els LQIP: hi han de ser tots. */
    const sensePortada = fs
        .readdirSync(resolve(ROOT, 'assets', 'images'))
        .filter((n) => n.endsWith('-150.webp'))
        .filter((n) => !rutes.has(`assets/images/${n}`));
    if (sensePortada.length) {
        errors.push(
            `${sensePortada.length} portades publicades no van al paquet ` +
            `(p. ex. ${sensePortada[0]})`
        );
    }

    const lqipDir = resolve(ROOT, 'assets', 'images', 'lqip');
    if (fs.existsSync(lqipDir)) {
        const senseLqip = fs
            .readdirSync(lqipDir)
            .filter((n) => n.endsWith('.webp'))
            .filter((n) => !rutes.has(`assets/images/lqip/${n}`));
        if (senseLqip.length) {
            errors.push(
                `${senseLqip.length} LQIP no van al paquet ` +
                `(p. ex. ${senseLqip[0]})`
            );
        }
    }

    /* Els jocs del lloc publicat: hi han de ser tots (són els que
       l'app serveix del disc, sense xarxa). Els que el lloc publicat
       NO té (els remots, que van a `remote-files.txt`) no hi han de
       ser: l'app els baixa del repositori. */    const remote = new Set(
        exclusions.filter((p) => p.startsWith('assets/games/'))
    );
    const totsElsJocs = [];
    const stack = [resolve(ROOT, 'assets', 'games')];
    const versionats = new Set(trackedFiles() ?? []);
    while (stack.length) {
        const dir = stack.pop();
        for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
            const abs = path.join(dir, entrada.name);
            if (entrada.isDirectory()) stack.push(abs);
            else {
                const rel = path.relative(ROOT, abs).split(path.sep).join('/');
                /* Només els jocs que hi ha al repositori: els que es
                   queden al disc (els de Poki, que `.gitignore` deixa
                   fora) no es publiquen ni s'instal·len. */
                if (versionats.size && !versionats.has(rel)) continue;
                if (rel.endsWith('.html')) totsElsJocs.push(rel);
            }
        }
    }
    const senseJoc = totsElsJocs.filter((p) => !remote.has(p) && !rutes.has(p));
    if (senseJoc.length) {
        errors.push(
            `${senseJoc.length} jocs del lloc publicat no van al paquet ` +
            `(p. ex. ${senseJoc[0]})`
        );
    }

    /* Els vídeos de previsualització: no van al paquet (són 1 GB) i
       es serveixen des del repositori. Per cada joc que en té, el
       fitxer ha d'existir al repositori, que és el que serveix
       `raw.githubusercontent.com`. */
    const { GAMES } = await import('../assets/js/gameList.js');
    const ambVideo = GAMES.filter((g) => g.video);
    const videoFora = ambVideo.filter((g) => !g.video.startsWith('assets/videos/poki/'));
    if (videoFora.length) {
        errors.push(
            `${videoFora.length} jocs tenen un vídeo que no és de la carpeta ` +
            `poki (p. ex. ${videoFora[0].video}): no se sabria d'on servir-lo`
        );
    }
    const senseVideo = ambVideo.filter(
        (g) => !fs.existsSync(resolve(ROOT, g.video))
    );
    if (senseVideo.length) {
        errors.push(
            `${senseVideo.length} vídeos del catàleg no existeixen al repositori ` +
            `(p. ex. ${senseVideo[0].video})`
        );
    }

    /* Els jocs offline grans: han d'estar al paquet. A l'app
       d'escriptori no hi ha service worker (`settings.js` no el
       registra quan `window.ulaDesktop` és cert), de manera que el joc
       s'obre directament del disc: si el fitxer no hi és, el joc no
       s'obre. */
    const offline = exclusions.filter((p) => p.startsWith('assets/offline/'));
    const senseOffline = offline.filter((p) => !rutes.has(p));
    if (senseOffline.length) {
        errors.push(
            `${senseOffline.length} jocs offline no van al paquet ` +
            `(p. ex. ${senseOffline[0]}): a l'app no hi ha service worker ` +
            `i el joc s'ha d'obrir del disc`
        );
    }

    /* El precache del service worker: tot el que hi ha llistat s'ha
       de poder demanar al servidor local, i al paquet. */
    const sw = fs.readFileSync(resolve(ROOT, 'service-worker.js'), 'utf8');
    const bloc = sw.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/);
    const precache = bloc
        ? [...bloc[1].matchAll(/'([^']*)'/g)].map((m) => m[1])
        : [];
    const sensePrecache = precache.filter((p) => {
        const rel = p === '' || p === './' ? 'index.html' : p.replace(/^\.\//, '');
        return !rutes.has(rel);
    });
    if (sensePrecache.length) {
        errors.push(
            `${sensePrecache.length} fitxers del precache no van al paquet ` +
            `(p. ex. ${sensePrecache[0]})`
        );
    }

    return {
        ok: errors.length === 0,
        errors,
        avisos,
        total,
        fitxers,
        rutes,
        precache: precache.length,
        videos: ambVideo.length,
        offline: offline.length
    };
}

/* --- Les peticions del navegador --------------------------------------- */

/** L'arrel del repositori dins `raw.githubusercontent.com`. */
const RAW_BASE =
    'https://raw.githubusercontent.com/oriera26/unblocked-games/main/';

/**
 * Carrega el lloc en un navegador de veritat i comprova que totes les
 * peticions que van al servidor local existeixen dins del paquet.
 *
 * Les peticions que van al repositori (els vídeos i els jocs remots)
 * es comproven contra el repositori: el fitxer hi ha de ser.
 *
 * @param {Set<string>} rutes les rutes que hi ha al paquet
 * @returns {Promise<{ok: boolean, errors: string[], local: number, extern: number}>}
 */
/**
 * Avalua una funció a la pàgina, tolerant que es torni a carregar.
 *
 * El lloc comprova la versió del contingut quan s'obre i, si ha
 * canviat, es torna a carregar (és el que fa `update.js`). En un
 * navegador nou, això pot passar justament mentre la comprovació
 * llisca la llista: el context d'execució desapareix i Playwright
 * llença «Execution context was destroyed». Quan passa, s'espera que
 * la pàgina torni a estar a punt i es torna a provar.
 *
 * @param {import('playwright').Page} page
 * @param {() => void} fn
 * @returns {Promise<void>}
 */
async function avaluaSiCal(page, fn) {
    for (let intent = 0; intent < 4; intent++) {
        try {
            await page.evaluate(fn);
            return;
        } catch (err) {
            const msg = String(err && err.message ? err.message : err);
            if (!/Execution context was destroyed|navigation|Target closed/i.test(msg)) throw err;
            await page
                .waitForSelector('#gameGrid > .card-wrapper', { timeout: 60000 })
                .catch(() => {});
            await page.waitForTimeout(1000);
        }
    }
    throw new Error("la pàgina no s'ha estabilitzat");
}

export async function checkAppRequests(rutes) {
    const { createStaticServer } = await import('./server.js');
    const { chromium } = await import('playwright');

    const server = createStaticServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;

    const browser = await chromium.launch({ channel: 'msedge' });
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });

    const errors = [];
    const locals = new Set();
    const externs = [];

    /* Les peticions al repositori es tallen: no es vol baixar un
       gigabyte de vídeos per comprovar que el navegador les demana. */
    await page.route('**/*', async (route) => {
        const url = route.request().url();
        if (url.startsWith(base)) {
            locals.add(decodeURIComponent(new URL(url).pathname).replace(/^\//, ''));
            await route.continue();
            return;
        }
        externs.push(url);
        await route.abort();
    });

    try {
        await page.goto(base + '/', { waitUntil: 'commit' });
        await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 60000 });
        await page.waitForTimeout(2000);

        /* Es fa lliscar la llista perquè carreguin les targetes de
           Poki, que són les que tenen vídeo: sense això la meitat de
           les peticions no es fan i la comprovació no val per a res. */
        for (let i = 0; i < 12; i++) {
            await avaluaSiCal(page, () => {
                const sc = document.getElementById('scrollContainer');
                if (sc) sc.scrollTop = sc.scrollHeight;
                else window.scrollTo(0, document.body.scrollHeight);
            });
            await page.waitForTimeout(700);
        }
        await page.waitForTimeout(1500);

        /* Els vídeos només es demanen en *hover*, i els jocs que en tenen
           són els de Poki, que són al final de la llista (es trigaria
           milers de targetes a arribar-hi). Es filtra el cercador per
           un joc de Poki per dibuixar-lo de seguida: així es comprova
           de debò que l'adreça del vídeo apunta al repositori i que el
           fitxer hi és.

           A l'escriptori el camp de cerca està amagat darrere del botó
           de la lupa, així que no es pot escriure-hi amb el ratí: es
           posa el valor i es dispara l'event `input`, que és exactament
           el que fa el codi quan l'usuari escriu. */
        await avaluaSiCal(page, () => {
            const input = document.getElementById('gameSearch');
            input.value = '1010 Color Match';
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await page.waitForTimeout(1500);
        await page.waitForTimeout(1500);
    } finally {
        await browser.close();
        server.close();
    }

    /* Les peticions locals han d'estar al paquet. */
    for (const rel of locals) {
        if (!rel || rel === 'index.html') continue;
        if (!rutes.has(rel)) {
            errors.push(`el navegador demana ${rel} i no és al paquet`);
        }
    }

    /* Les peticions al repositori: el fitxer hi ha de ser. */
    let externsRaw = 0;
    for (const url of externs) {
        if (!url.startsWith(RAW_BASE)) continue;
        externsRaw++;
        const rel = decodeURIComponent(url.slice(RAW_BASE.length).split('?')[0]);
        if (!fs.existsSync(resolve(ROOT, rel))) {
            errors.push(`el navegador demana ${rel} al repositori i no hi és`);
        }
    }

    /* Si no s'ha demanat cap vídeo al repositori, la part de dalt no
       s'ha comprovat de debò: cal avisar-ne, perquè la comprovació
       donaria un fals veredicte de "tot correcte". */
    if (externsRaw === 0) {
        errors.push(
            'el navegador no ha demanat cap vídeo al repositori: ' +
            'la comprovació dels vídeos no s\'ha exercitat'
        );
    }

    return {
        ok: errors.length === 0,
        errors,
        local: locals.size,
        extern: externs.length,
        externsRaw
    };
}

/* --- L'execució -------------------------------------------------------- */

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const r = await checkAppPackage();
    console.log(`paquet de l'app: ${r.fitxers?.length ?? 0} fitxers, ` +
        `${(r.total / MB).toFixed(1)} MB ` +
        `(${(r.total / LIMIT_SITE * 100).toFixed(0)} % del límit de ` +
        `${(LIMIT_SITE / GB).toFixed(1)} GB) · ` +
        `${r.videos ?? 0} vídeos al repositori, ${r.offline ?? 0} jocs offline ` +
        `al paquet, ${r.precache ?? 0} al precache`);
    if (!r.ok) {
        for (const e of r.errors) console.error(`❌ ${e}`);
        process.exit(1);
    }

    if (process.argv.includes('--browser')) {
        const peticions = await checkAppRequests(r.rutes);
        console.log(
            `peticions: ${peticions.local} al servidor local, ` +
            `${peticions.extern} al repositori ` +
            `(${peticions.externsRaw} vídeos)`
        );
        if (!peticions.ok) {
            for (const e of peticions.errors) console.error(`❌ ${e}`);
            process.exit(1);
        }
    }

    console.log('✅ el paquet està dins dels limits i no hi ha material mort.');
}
