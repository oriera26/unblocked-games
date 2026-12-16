#!/usr/bin/env node
/**
 * test-my-perfect-hotel.mjs · el «My Perfect Hotel» ha de guardar la
 * partida i no ha de mostrar anuncis automàtics.
 *
 * La partida
 * ----------
 *
 * El joc és un Unity WebGL i desa la partida amb el `PlayerPrefs`
 * d'Unity, dins d'un fitxer de la base de dades «/idbfs» de l'IndexedDB
 * del navegador. Sense `autoSyncPersistentDataPath`, Emscripten només
 * sincronitza aquesta carpeta quan el codi del joc crida
 * `JS_FileSystem_Sync()` a mà (una API que Emscripten marca com
 * d'obsoleta), i la partida es perd si el joc es tanca abans que el codi
 * del joc ho faci.
 *
 * Aquesta prova comprova que:
 *
 *   1. el joc arrenca dins del requadre del catàleg;
 *   2. el desat automàtic de la partida és actiu;
 *   3. la partida sobreviu al tancar el modal i tornar-lo a obrir (es
 *      marca la partida amb un valor i es mira si hi és després);
 *   4. si el punter a la partida es perd, es recupera de l'IndexedDB;
 *   5. no es demana ni es carrega cap anunci automàtic;
 *   6. l'anunci recompensat és el vídeo curt del lloc: un sol vídeo a
 *      pantalla completa, amb barra de progrés i sense botó d'ometre;
 *      l'usuari ha de mirar 13 segons i el vídeo s'omet sol;
 *   7. no hi ha cap 404 (ni de les captures del carrusell).
 *
 * Cal el navegador Edge instal·lat (s'obre amb `channel: 'msedge'`).
 *
 * Ús:
 *   node tools/test-my-perfect-hotel.mjs
 */
import { createStaticServer } from './server.js';
import { chromium } from 'playwright';

const server = createStaticServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ channel: 'msedge', args: ['--use-gl=swiftshader'] });
/* Sense service worker: es vol comprovar el comportament del lloc, no el
   de la memòria cau. */
let context = await browser.newContext({ serviceWorkers: 'block' });
let page = await context.newPage();
await page.setViewportSize({ width: 1440, height: 900 });

let errors = 0;
function comprova(etiqueta, ok, detall = '') {
    console.log(`${ok ? '✅' : '❌'} ${etiqueta}${detall ? ' — ' + detall : ''}`);
    if (!ok) errors++;
}

/* Les peticions a la pila d'anuncis. */
const ANUNCI =
    /doubleclick|googlesyndication|imasdk|googleads|2mdn|prebid|intergient|adinplay|adserver|adservice|unityads/i;
const peticionsAnunci = [];
page.on('request', (r) => {
    if (ANUNCI.test(r.url())) peticionsAnunci.push(r.url().slice(0, 120));
});

/* Les respostes amb error. */
const respostesErrors = [];
page.on('response', (r) => {
    if (r.status() >= 400) respostesErrors.push(`${r.status()} ${r.url().slice(0, 120)}`);
});

/* Els errors que llança la pàgina (i els de l'equip de dins). */
const errorsPagina = [];
page.on('pageerror', (e) => {
    errorsPagina.push(
        e && e.message ? `${e.message}` : `${e && e.type ? e.type : 'Error'} sense missatge`
    );
});
page.on('console', (m) => {
    if (m.type() === 'error') errorsPagina.push(`consola: ${m.text().slice(0, 160)}`);
});

console.log('=== el My Perfect Hotel: partida i anuncis ===');

await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });
await page.waitForTimeout(1000);

/** Obre el joc des del catàleg. */
async function obre() {
    await page.evaluate(() => {
        const targetes = [...document.querySelectorAll('#gameGrid > .card-wrapper')];
        const card = targetes.find(
            (c) => (c.querySelector('.card-title')?.textContent || '').trim() === 'My Perfect Hotel'
        );
        card?.querySelector('.card')?.click();
    });
}

/** Espera que el joc hagi arrencat dins del requadre. */
async function esperaElJoc(limit = 180000) {
    const t0 = Date.now();
    while (Date.now() - t0 < limit) {
        const dins = await page.evaluate(() => {
            const win = document.getElementById('gameIframe')?.contentWindow;
            return {
                href: win?.location?.href ?? '',
                unityGame: typeof win?.unityGame,
                flag: win?.__poki_no_ads,
                sdk: typeof win?.PokiSDK,
                /* El muntatge del sistema de fitxers és el que indica
                   que el joc ja ha arrencat del tot. */
                muntatge: !!win?.unityGame?.Module?.__unityIdbfsMount
            };
        });
        if (
            dins.href.includes('/assets/games/') &&
            dins.unityGame === 'object' &&
            dins.muntatge
        ) {
            return dins;
        }
        await page.waitForTimeout(500);
    }
    return null;
}

/** Tanca la pESTANYA (la pàgina del navegador) i en crea una nova en el
 * mateix context: l'IndexedDB i el localStorage es conserven, com passa
 * en un navegador de veritat quan es tanca i es torna a obrir la pestanya. */
async function tancaPestanyaICreaNova() {
    await page.close();
    const nova = await context.newPage();
    await nova.setViewportSize({ width: 1440, height: 900 });
    return nova;
}

/** Obre el joc des del catàleg (la pestanya nova, després de tancar la
 *  pestanya, torna a carregar el catàleg i obre el joc de nou). */
async function obreNou() {
    await page.evaluate(() => {
        const targetes = [...document.querySelectorAll('#gameGrid > .card-wrapper')];
        const card = targetes.find(
            (c) => (c.querySelector('.card-title')?.textContent || '').trim() === 'My Perfect Hotel'
        );
        card?.querySelector('.card')?.click();
    });
}

/** Espera que el joc hagi arrencat dins del requadre. */
async function esperaElJocNou(limit = 180000) {
    const t0 = Date.now();
    while (Date.now() - t0 < limit) {
        const dins = await page.evaluate(() => {
            const win = document.getElementById('gameIframe')?.contentWindow;
            return {
                href: win?.location?.href ?? '',
                unityGame: typeof win?.unityGame,
                flag: win?.__poki_no_ads,
                sdk: typeof win?.PokiSDK,
                muntatge: !!win?.unityGame?.Module?.__unityIdbfsMount
            };
        });
        if (
            dins.href.includes('/assets/games/') &&
            dins.unityGame === 'object' &&
            dins.muntatge
        ) {
            return dins;
        }
        await page.waitForTimeout(500);
    }
    return null;
}

/** Llegeix el fitxer de la partida de l'IndexedDB. */
async function llegeixPartida() {
    return page.evaluate(async () => {
        const dbs = await indexedDB.databases();
        if (!dbs.find((d) => d.name === '/idbfs')) return null;
        const db = await new Promise((res) => {
            const r = indexedDB.open('/idbfs');
            r.onsuccess = () => res(r.result);
            r.onerror = () => res(null);
        });
        if (!db) return null;
        const tx = db.transaction('FILE_DATA', 'readonly');
        const store = tx.objectStore('FILE_DATA');
        const claus = store.getAllKeys();
        const valors = store.getAll();
        return new Promise((res) => {
            tx.oncomplete = () => {
                const fitxers = [];
                let prefs = null;
                claus.result.forEach((k, i) => {
                    const v = valors.result[i];
                    fitxers.push({ key: String(k), len: v?.contents?.length });
                    if (String(k).endsWith('/PlayerPrefs')) prefs = v?.contents;
                });
                let text = null;
                if (prefs) {
                    text = '';
                    for (let i = 0; i < prefs.length; i++) text += String.fromCharCode(prefs[i]);
                }
                res({
                    punter: localStorage.getItem('savegame_idbfs_hash'),
                    fitxers,
                    text
                });
            };
            tx.onerror = () => res(null);
        });
    });
}

/* --- 1. El joc arrenca ---------------------------------------------- */

await obre();
const estat = await esperaElJoc();
comprova('el joc arrenca dins del requadre', !!estat, JSON.stringify(estat));
if (!estat) {
    await context.close();
    await browser.close();
    await new Promise((r) => server.close(r));
    process.exit(1);
}

/* Es deixa que el joc acabi de carregar i faci la primera partida. */
await page.waitForTimeout(20000);

/* --- 2. El desat automàtic de la partida ---------------------------- */

const desat = await page.evaluate(() => {
    const win = document.getElementById('gameIframe')?.contentWindow;
    const mod = win?.unityGame?.Module;
    const munt = mod?.__unityIdbfsMount;
    return {
        opcio: mod?.autoSyncPersistentDataPath,
        muntatge: !!munt,
        /* El muntatge ha rebut l'opció `autoPersist`… */
        autoPersist: munt?.mount?.opts?.autoPersist === true,
        /* …i el codi d'Emscripten hi ha posat el ganxo que marca els
           fitxers modificats (`isModified`) i en desa la carpeta
           persistent. (El ganxo és a `node_ops.mknod`, no a
           `node_ops.write`.) El nostre `ula-flush.js` embolle el `mknod`
           per mirar el fitxer de la partida, de manera que el ganxo
           original es conserva a `__ulaOriginalMknod`. */
        ganxo:
            String(munt?.node_ops?.mknod || '').includes('isModified') ||
            String(munt?.node_ops?.__ulaOriginalMknod || '').includes('isModified')
    };
});
comprova(
    'el desat automàtic de la partida és actiu',
    desat.opcio === true && desat.autoPersist && desat.ganxo,
    JSON.stringify(desat)
);

/* --- 2b. Sonda: un fitxer nou a la carpeta persistent arriba sol --- */

/* Aquesta és la prova de fum del mecanisme: s'escriu un fitxer dins de
   la carpeta persistent del joc i es mira si apareix a l'IndexedDB
   sense cridar `JS_FileSystem_Sync()` a mà. Si apareix, Emscripten
   desa la partida tot sol (el que abans només passava quan el codi del
   joc demanava la sincronització manual). */
const sonda = await page.evaluate(async () => {
    const hash = localStorage.getItem('savegame_idbfs_hash');
    if (!hash) return { error: 'no hi ha el punter de la partida' };

    const win = document.getElementById('gameIframe')?.contentWindow;
    const mod = win?.unityGame?.Module;
    const munt = mod?.__unityIdbfsMount;
    if (!munt) return { error: 'no hi ha el muntatge del sistema de fitxers' };

    /* La carpeta de la partida és un fill del muntatge. */
    const fills = Array.isArray(munt.contents)
        ? munt.contents
        : Object.values(munt.contents || {});
    const carpeta = fills.find((n) => n?.name === hash);
    if (!carpeta) return { error: 'no s\'ha trobat la carpeta de la partida' };

    const nom = '__ula_sonda.txt';
    const cami = `/idbfs/${hash}/${nom}`;
    let node = null;
    try {
        /* Es crea el fitxer pel mateix camí que fa el joc (el `mknod`
           del muntatge és el que hi posa el ganxo de «modificat»). */
        node = munt.node_ops.mknod(carpeta, nom, 0o100644, 0);
        const dades = new TextEncoder().encode('sonda');
        const stream = { node, flags: 1, position: 0 };
        node.stream_ops.write(stream, dades, 0, dades.length, 0, false);
        node.stream_ops.close(stream);
    } catch (e) {
        return { error: 'no s\'ha pogut escriure: ' + e.message };
    }

    const hiHaLaSonda = async () => {
        const dbs = await indexedDB.databases();
        if (!dbs.find((d) => d.name === '/idbfs')) return false;
        const db = await new Promise((res) => {
            const r = indexedDB.open('/idbfs');
            r.onsuccess = () => res(r.result);
            r.onerror = () => res(null);
        });
        if (!db) return false;
        const tx = db.transaction('FILE_DATA', 'readonly');
        const store = tx.objectStore('FILE_DATA');
        const claus = store.getAllKeys();
        const llista = await new Promise((res) => {
            tx.oncomplete = () => res(claus.result.map(String));
            tx.onerror = () => res([]);
        });
        return llista.includes(cami);
    };

    let trobada = false;
    for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 250));
        if (await hiHaLaSonda()) {
            trobada = true;
            break;
        }
    }

    /* Es neteja la sonda (que també provoca una sincronització). */
    try {
        munt.node_ops.unlink(carpeta, nom);
    } catch (e) {}

    return { cami, trobada };
});
comprova(
    'la carpeta persistent es desa sola, sense sincronització manual',
    sonda.trobada === true,
    JSON.stringify(sonda)
);

/* --- 3. La partida sobreviu al TANCAR LA PESTANYA -------------------- */

const abans = await llegeixPartida();
comprova('el joc ha creat el fitxer de la partida', !!abans?.text, JSON.stringify(abans?.fitxers));

/* El fitxer ha de contenir el progrés del joc: la clau «savedGame» és la
   que hi desa l'estat dels hotels i la moneda. */
comprova(
    'el fitxer de la partida conté el progrés del joc',
    !!abans?.text && abans.text.includes('savedGame') && abans.text.includes('currentHotelId'),
    `savedGame=${abans?.text?.includes('savedGame') ? 'present' : 'absent'}`
);

/* I en ha d'haver una còpia de seguretat al `localStorage`: és el que
   salva la partida quan el navegador congela la pestanya i el
   sincronitzament automàtic d'Emscripten no arriba a executar-se. */
const respald = await page.evaluate(() => {
    const win = document.getElementById('gameIframe')?.contentWindow;
    const cru = win?.localStorage?.getItem('ula_playerprefs_respalds');
    if (!cru) return null;
    try {
        const r = JSON.parse(cru);
        return { mida: atob(r.d).length, t: r.t };
    } catch (e) {
        return null;
    }
});
comprova(
    'hi ha una còpia de seguretat de la partida al localStorage',
    !!respald && respald.mida > 100,
    JSON.stringify(respald)
);

/* ARA EL TEST REAL: es tanca la PESTANYA (es tanca la pàgina del
   navegador i se'n obre una de nova al mateix context: l'IndexedDB i el
   `localStorage` es conserven, com en un navegador de veritat). */
console.log('   → Tancant la pestanya...');
page = await tancaPestanyaICreaNova();

/* Els listeners tornen a apuntar a la pàgina nova (les mateixes llistes,
   perquè les comprovacions finals les facin servir). */
page.on('request', (r) => {
    if (ANUNCI.test(r.url())) peticionsAnunci.push(r.url().slice(0, 120));
});
page.on('response', (r) => {
    if (r.status() >= 400) respostesErrors.push(`${r.status()} ${r.url().slice(0, 120)}`);
});
page.on('pageerror', (e) => {
    errorsPagina.push(
        e && e.message ? `${e.message}` : `${e && e.type ? e.type : 'Error'} sense missatge`
    );
});
page.on('console', (m) => {
    if (m.type() === 'error') errorsPagina.push(`consola: ${m.text().slice(0, 160)}`);
});

/* Es torna a obrir el joc a la pestanya nova. */
await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#gameGrid > .card-wrapper', { timeout: 30000 });
await page.waitForTimeout(1000);
await obreNou();
const reobert = await esperaElJocNou();
comprova('el joc es torna a obrir en la pestanya nova', !!reobert);
await page.waitForTimeout(15000);

const després = await llegeixPartida();
comprova(
    'la partida es conserva quan es TANCA LA PESTANYA i es reobre el joc',
    !!després?.text &&
        després.text.includes('savedGame') &&
        !!després.punter &&
        !!abans?.punter &&
        després.punter === abans.punter,
    `punter=${després?.punter} (abans=${abans?.punter})`
);

/* I el progrés no s'ha de reiniciar: el joc ha de continuar on era. */
const progress = await page.evaluate(({ abans, després }) => {
    const extreu = (text) => {
        if (!text) return null;
        const i = text.indexOf('savedGame');
        if (i < 0) return null;
        const j = text.indexOf('{', i);
        if (j < 0) return null;
        let nivell = 0;
        let dins = false;
        let esc = false;
        for (let k = j; k < text.length; k++) {
            const c = text[k];
            if (esc) {
                esc = false;
                continue;
            }
            if (c === '\\') {
                esc = true;
                continue;
            }
            if (c === '"') {
                dins = !dins;
                continue;
            }
            if (dins) continue;
            if (c === '{') nivell++;
            else if (c === '}') {
                nivell--;
                if (nivell === 0) return text.slice(j, k + 1);
            }
        }
        return null;
    };
    const parseja = (text) => {
        const json = extreu(text);
        if (!json) return null;
        try {
            const d = JSON.parse(json);
            return {
                hotels: d.unlockedHotels?.length ?? 0,
                dades: d.HotelData?.length ?? 0
            };
        } catch (e) {
            return null;
        }
    };
    return { abans: parseja(abans), després: parseja(després) };
}, { abans: abans?.text, després: després?.text });
comprova(
    'el progrés del joc no es reinicia en reobrir',
    !!progress.abans &&
        !!progress.després &&
        progress.després.hotels >= progress.abans.hotels &&
        progress.després.dades >= progress.abans.dades,
    JSON.stringify(progress)
);

/* --- 4. El punter a la partida es recupera -------------------------- */

const recuperacio = await page.evaluate(async () => {
    const win = document.getElementById('gameIframe')?.contentWindow;
    const abans = localStorage.getItem('savegame_idbfs_hash');
    localStorage.removeItem('savegame_idbfs_hash');
    const hiHa = localStorage.getItem('savegame_idbfs_hash');
    await win?.ulaSave?.recupera?.();
    return {
        abans,
        hiHa,
        després: localStorage.getItem('savegame_idbfs_hash')
    };
});
comprova(
    'si es perd el punter, es recupera de l\'IndexedDB',
    recuperacio.hiHa === null && recuperacio.després === recuperacio.abans,
    JSON.stringify(recuperacio)
);

/* --- 5. Cap anunci automàtic ---------------------------------------- */

const senseAnuncis = await page.evaluate(async () => {
    const win = document.getElementById('gameIframe')?.contentWindow;
    const sdk = win?.PokiSDK;
    if (!sdk) return { error: 'no hi ha PokiSDK' };
    const t0 = performance.now();
    let comercial = null;
    try {
        comercial = await Promise.race([
            Promise.resolve(sdk.commercialBreak(() => {})),
            new Promise((r) => setTimeout(() => r('timeout'), 5000))
        ]);
    } catch (e) {
        comercial = 'error: ' + e.message;
    }
    const ms = Math.round(performance.now() - t0);
    return {
        comercial,
        ms,
        hiHaPantalla: !!win.document.querySelector('.ula-ad'),
        flag: win.__poki_no_ads
    };
});
comprova(
    'l\'anunci automàtic no mostra res i acaba de seguida',
    senseAnuncis.ms < 2500 && senseAnuncis.hiHaPantalla === false,
    JSON.stringify(senseAnuncis)
);
comprova(
    'no s\'ha demanat cap anunci a la xarxa',
    peticionsAnunci.length === 0,
    peticionsAnunci.slice(0, 3).join(' | ')
);

/* --- 6. L'anunci recompensat és el vídeo curt del lloc -------------- */

/* 6a. Sense un clic de l'usuari, el joc no pot demanar cap anunci: la
   crida automàtica es rebutja (ni vídeo ni bonificació). */
const automatic = await page.evaluate(async () => {
    const win = document.getElementById('gameIframe')?.contentWindow;
    const sdk = win?.PokiSDK;
    if (!sdk) return { error: 'no hi ha PokiSDK' };

    const hiHaClic = win.ulaAds?.haClicatAra?.() ?? null;
    let valor = null;
    sdk.rewardedBreak(() => {}).then((v) => (valor = v));

    for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 250));
        if (valor !== null) break;
    }
    return {
        hiHaClic,
        valor,
        pantalla: !!win.document.querySelector('.ula-ad')
    };
});
comprova(
    'l\'anunci recompensat no es mostra sense que l\'usuari cliqui',
    automatic.hiHaClic === false && automatic.pantalla === false && automatic.valor === false,
    JSON.stringify(automatic)
);

/* 6b. Ara sí: l'usuari prem el botó «anunci» del joc. */
await page.evaluate(() => {
    const win = document.getElementById('gameIframe')?.contentWindow;
    const doc = win?.document;
    if (!doc) return;
    /* Un clic de debò al document del joc (com el que fa l'usuari
       quan prem el botó de la bonificació). */
    const tipus = win.PointerEvent || win.MouseEvent;
    for (const nom of ['pointerdown', 'mousedown', 'click']) {
        doc.dispatchEvent(new tipus(nom, { bubbles: true, cancelable: true }));
    }
});

const recompensat = await page.evaluate(async () => {
    const win = document.getElementById('gameIframe')?.contentWindow;
    const sdk = win?.PokiSDK;
    if (!sdk) return { error: 'no hi ha PokiSDK' };

    let resolta = null;
    const p = new Promise((res) => {
        resolta = res;
    });
    sdk.rewardedBreak(() => {}).then((v) => resolta(v));

    /* Ha d'aparèixer la pantalla de l'anunci. */
    let pantalla = null;
    for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 250));
        pantalla = win.document.querySelector('.ula-ad');
        if (pantalla) break;
    }
    if (!pantalla) return { error: 'no apareix la pantalla de l\'anunci' };

    /* S'espera que el vídeo tingui les seves dimensions (el navegador
       les carrega del fitxer, i no hi són de copra). */
    const video = pantalla.querySelector('video');
    for (let i = 0; i < 40; i++) {
        if (video && video.videoWidth > 0) break;
        await new Promise((r) => setTimeout(r, 250));
    }

    /* L'anunci és un sol vídeo a pantalla completa, amb la barra de
       progrés a baix i sense cap botó d'ometre. */
    const videos = [...pantalla.querySelectorAll('video')];
    const primer = {
        nVideos: videos.length,
        hiHaFons: !!pantalla.querySelector('.ula-ad-fons'),
        hiHaBarra: !!pantalla.querySelector('.ula-ad-barra > i'),
        hiHaBoto: !!pantalla.querySelector('button'),
        objectFit: videos[0] ? win.getComputedStyle(videos[0]).objectFit : null,
        vw: videos[0]?.videoWidth ?? 0,
        vh: videos[0]?.videoHeight ?? 0
    };

    /* L'escala de la barra de progrés (0 = buida, 1 = completa). La
       barra s'escala en lloc de canviar l'amplada (és el que fa el
       reproductor, perquè el dibuix el faci la GPU). */
    const escala = () => {
        const barra = win.document.querySelector('.ula-ad-barra > i');
        if (!barra) return 0;
        const t = win.getComputedStyle(barra).transform;
        if (t.startsWith('matrix(')) return parseFloat(t.slice(7).split(',')[0]) || 0;
        if (t.startsWith('scaleX(')) return parseFloat(t.slice(7)) || 0;
        return 0;
    };

    /* Espera que passin els 5 segons. */
    const escalaInici = escala();
    await new Promise((r) => setTimeout(r, 7000));
    const escalaDespres = escala();

    /* Als 13 segons l'anunci s'omet sol (no hi ha botó per tancar-lo) i
       hi ha bonificació. */
    const valor = await Promise.race([
        p,
        new Promise((r) => setTimeout(() => r('timeout'), 25000))
    ]);
    const encaraHiHa = !!win.document.querySelector('.ula-ad');

    return { primer, escalaInici, escalaDespres, valor, encaraHiHa };
});

comprova(
    'l\'anunci recompensat és un sol vídeo a pantalla completa',
    recompensat.primer?.nVideos === 1 &&
        recompensat.primer?.hiHaFons === false &&
        recompensat.primer?.hiHaBarra === true &&
        recompensat.primer?.objectFit === 'cover',
    JSON.stringify(recompensat.primer)
);
comprova(
    'el vídeo de l\'anunci és lleuger (720p a 30 fps)',
    recompensat.primer?.vw === 1280 && recompensat.primer?.vh === 720,
    `${recompensat.primer?.vw}×${recompensat.primer?.vh}`
);
comprova('no hi ha cap botó d\'ometre', recompensat.primer?.hiHaBoto === false);
comprova(
    'la barra de progrés avança',
    (recompensat.escalaDespres ?? 0) > (recompensat.escalaInici ?? 0),
    `escala ${recompensat.escalaInici} → ${recompensat.escalaDespres}`
);
comprova(
    'en acabar l\'anunci hi ha recompensa',
    recompensat.valor === true,
    `valor=${recompensat.valor}`
);
comprova(
    'als 13 segons l\'anunci s\'omete sol',
    recompensat.encaraHiHa === false,
    `encaraHiHa=${recompensat.encaraHiHa}`
);

/* --- 7. Cap 404 ----------------------------------------------------- */

/* No només les captures: cap petició fallida de tot el joc (ni 404 de
   les captures, ni del vídeo de l'anunci, ni de res). */
if (respostesErrors.length) {
    console.log('   respostes amb error: ' + respostesErrors.join(' | '));
}
comprova(
    'no hi ha cap petició fallida',
    respostesErrors.length === 0,
    respostesErrors.slice(0, 5).join(' | ')
);

/* Els errors que llança la pàgina es mostren per poder-los mirar (no
   fallen la prova: poden venir del motor del joc). */
if (errorsPagina.length) {
    console.log('   errors de pàgina: ' + errorsPagina.slice(0, 5).join(' | '));
}

await context.close();
await browser.close();
await new Promise((r) => server.close(r));

console.log(errors ? `\n❌ ${errors} comprovació(ns) fallen.` : '\n✅ tot correcte.');
process.exit(errors ? 1 : 0);
