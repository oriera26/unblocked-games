#!/usr/bin/env node
/**
 * mirror-smash-karts.mjs · baixa el lloc de Smash Karts al repositori.
 *
 * Comanda:
 *   node tools/mirror-smash-karts.mjs [--check] [--refresh]
 *
 * Què fa:
 *   1. Baixa l'índex i els fitxers petits del lloc (scripts, css,
 *      imatges, manifest) i el build de Unity (`Build2020New/`).
 *   2. Baixa el catàleg d'Addressables i tots els bundles que hi ha
 *      referits, i reescriu les adreces del CDN perquè apuntin a la
 *      còpia local.
 *   3. Neutralitza el detector de devtools, el service worker i les
 *      mètriques del lloc original: la còpia és nostra i no ha de
 *      trucar a ningú ni registrar-se amb cap servei extern.
 *   4. Comprova que no quedi cap fitxer per baixar i que les rutes
 *      interiors del catàleg existeixin al disc.
 *
 * El joc és de Unity amb Addressables: el motor carrega el catàleg i els
 * bundles amb rutes **absolutes** (el CDN original). Una ruta relativa
 * fa que Unity rebutgi el fitxer («Invalid path in TextDataProvider» i
 * «Invalid path in AssetBundleProvider»). Per això les rutes interiors
 * del catàleg es posen amb el marcador `{UnityEngine.AddressableAssets.
 * Addressables.RuntimePath}`, que el motor resol a l'adreça de
 * `StreamingAssets` del mateix origen on s'està servint el joc: al lloc
 * web, en local i a l'app d'escriptori, sense saber l'origen de
 * antemunt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEST = resolve(ROOT, 'assets', 'games', 'smash-karts');
const WEBGL = path.join(DEST, 'assetbundles', 'remote', 'webgl');

/** El lloc original. */
const SITE = 'https://www.smashkarts.io';
/** El CDN on són els bundles i el catàleg remot. */
const CDN = 'https://smashkartsgc.b-cdn.net';

const ARGS = { check: false, refresh: false };
for (const a of process.argv.slice(2)) {
    if (a === '--check') ARGS.check = true;
    else if (a === '--refresh') ARGS.refresh = true;
}

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let baixats = 0;
let iguals = 0;
let nous = 0;

/**
 * Baixa un fitxer i el deixa al destí.
 *
 * @param {string} rel ruta dins de la carpeta del joc
 * @param {string} url d'on el treure
 * @param {(buf: Buffer) => Buffer} [transforma] es aplica al text
 * @param {boolean} [nomésSiFalta] no tornis a baixar un fitxer que ja hi és
 * @returns {Promise<boolean>} hi ha hagut canvis?
 */
async function baixa(rel, url, transforma, nomésSiFalta) {
    const dest = path.join(DEST, rel);

    if (nomésSiFalta && !ARGS.refresh && fs.existsSync(dest)) {
        iguals++;
        return false;
    }

    let res;
    try {
        res = await fetch(url, {
            headers: { 'User-Agent': UA, Referer: SITE + '/' },
            redirect: 'follow'
        });
    } catch (e) {
        console.log(`  ! no s'ha pogut connectar: ${rel}`);
        return false;
    }
    if (!res.ok) {
        console.log(`  ! HTTP ${res.status}: ${rel}`);
        return false;
    }

    const buf = Buffer.from(await res.arrayBuffer());
    const final = transforma ? transforma(buf) : buf;

    if (!ARGS.refresh && fs.existsSync(dest)) {
        const abans = fs.readFileSync(dest);
        if (abans.equals(final)) {
            iguals++;
            return false;
        }
    }

    if (ARGS.check) {
        console.log(`  ~ canviaria: ${rel}`);
        return true;
    }

    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, final);
    if (fs.existsSync(dest) && fs.statSync(dest).size === final.length) {
        /* el fitxer ja existia i s'ha canviat */
        baixats++;
    } else {
        nous++;
    }
    console.log(`  + ${rel} (${(final.length / 1024).toFixed(0)} kB)`);
    return true;
}

/**
 * Les rutes interiors del catàleg: del CDN a la còpia local.
 *
 * @param {Buffer} buf
 * @returns {Buffer}
 */
function rutesLocals(buf) {
    const text = buf.toString('utf8');
    return Buffer.from(
        text.replaceAll(
            `"${CDN}/assetbundles/remote/webgl/`,
            '"{UnityEngine.AddressableAssets.Addressables.RuntimePath}/../../assetbundles/remote/webgl/'
        )
    );
}

/**
 * L'adreça del hash del catàleg, al mateix origen.
 *
 * @param {Buffer} buf
 * @returns {Buffer}
 */
function hashLocal(buf) {
    return Buffer.from(
        buf.toString('utf8').replaceAll(`"${CDN}/assetbundles/remote/webgl/`, '"assetbundles/remote/webgl/')
    );
}

/**
 * Les opcions del joc, sense anuncis ni mètriques.
 *
 * Al lloc original els anuncis els serveix AdinPlay i les mètriques
 * van a Firebase Analytics. Aquí no hi ha res d'això: el proveïdor
 * d'anuncis és el de buit (`AdProviderDummy`, que el joc ja sap
 * tractar) i les mètriques estan apagades.
 *
 * @param {Buffer} buf
 * @returns {Buffer}
 */
function senseAnuncios(buf) {
    const text = buf.toString('utf8');
    return Buffer.from(
        text
            .replace(/enableFirebaseAnalytics=!0/g, 'enableFirebaseAnalytics=!1')
            .replace(
                /displayAdProvider=AdProvider\w+,videoAdProvider=AdProvider\w+/g,
                'displayAdProvider=AdProviderDummy,videoAdProvider=AdProviderDummy'
            )
    );
}

/**
 * L'script d'autenticació del joc, sense la consulta al CDN.
 *
 * El joc pregunta a `cdn.tall.team` quin país és el jugador per
 * adaptar la botiga. Aquí aquesta consulta no serveix de res (i trigava
 * dos segons a fallar), de manera que el país es queda buit.
 *
 * @param {Buffer} buf
 * @returns {Buffer}
 */
function sensePais(buf) {
    const text = buf.toString('utf8');
    return Buffer.from(
        text.replace(
            /countryIdPromise=Promise\.race\(\[[\s\S]*?\]\)/,
            'countryIdPromise=Promise.resolve("")'
        )
    );
}

/**
 * L'índex del joc, adaptat a la còpia local.
 *
 * @param {Buffer} buf
 * @returns {Buffer}
 */
function indexLocal(buf) {
    let text = buf.toString('utf8');

    /* 1. El detector de devtools no és del joc. */
    text = text.replace(
        /\s*<script src="scripts\/cc\.js"><\/script>/,
        '\n<!-- (còpia local: es treu el detector de devtools, que no és del joc) -->'
    );

    /* 2. El service worker del lloc original: dos service workers al
          mateix origen es barallen, i el del catàleg ja s'encarrega. */
    text = text.replace(
        /\tif \('serviceWorker' in navigator\)\s*\n\s*\{\s*\n\s*navigator\.serviceWorker\.register\('service-worker2\.js'\);\s*\n\s*\}/,
        "\t// (còpia local: no es registra cap service worker, el del catàleg ja\n" +
            "\t//  s'encarrega d'això i dos service workers al mateix origen es\n" +
            "\t//  barallen)"
    );

    /* 3. Les mètriques del lloc original no s'envien. */
    text = text.replace(
        /\n(\t*)(analytics = firebase\.analytics\(\);)/,
        "\n$1// (còpia local: no s'envien esdeveniments d'anàlisi a la consola original)\n$1// $2"
    );
    text = text.replace(
        /\n(\t*)(gtag\('config',[^\n]*)/,
        "\n$1// $2"
    );

    /* 4. El lloc original serveix els fitxers de Unity comprimits amb
          Brotli (`.br`). Aquí hi ha els fitxers sense comprimir, que és
          el que sap llegir el motor sense cap lletxa. */
    text = text
        .replaceAll('.data.br"', '.data"')
        .replaceAll('.wasm.br"', '.wasm"')
        .replaceAll('.framework.js.br"', '.framework.js"');

    /* 5. Els fitxers del joc són a la còpia local. */
    text = text.replace(
        /const cdnUrls = \{\s*\n\s*bunny: \{[^}]*\},\s*\n\s*cf: \{[^}]*\},?\s*\n\};/,
        [
            '// (còpia local: l\'adreça dels addressables ha de ser ABSOLUTA. Unity',
            '//  rebutja les rutes relatives quan carrega el catàleg — «Invalid path',
            '//  in TextDataProvider» — i al CDN original no hi ha res a què tirar:',
            '//  el catàleg i els bundles han de venir del mateix origen, on estan',
            '//  baixats. Es resolen contra la pàgina actual, que és la mateixa',
            '//  carpeta del joc al lloc web i a l\'app d\'escriptori.)',
            'const localAddressablesUrl = new URL("assetbundles/remote/webgl", document.baseURI).href;',
            'const cdnUrls = {',
            '\tbunny: { build: "Build2020New", addressables: localAddressablesUrl },',
            '\tcf: { build: "Build2020New", addressables: localAddressablesUrl },',
            '};'
        ].join('\n')
    );

    return Buffer.from(text);
}

/* ================================================================
   1. L'índex i els fitxers petits
   ================================================================ */
console.log('[smash-karts] l\'índex i els fitxers petits');
await baixa('index.html', `${SITE}/index.html`, indexLocal);

const petits = [
    'manifest.json',
    'css/main.css',
    'scripts/constants.js',
    'scripts/ads-ab-test.js',
    'scripts/ads-init.js',
    'scripts/main.js',
    'scripts/auth.js',
    'scripts/startup-data.js',
    'scripts/shop.js',
    'scripts/frame-layout.js',
    'scripts/frame-bar.js',
    'scripts/house-promo-config.js',
    'scripts/house-promo.js',
    'scripts/ads-common-logic.js',
    'scripts/ads-offcanvas-logic.js',
    'scripts/ads-positioning-logic.js',
    'scripts/ads-injector.js',
    'scripts/banger.js',
    'scripts/adsbygoogle.js',
    'scripts/ads-dummy-display.js',
    'scripts/ads-dummy-video.js',
    'images/smashkarts.png',
    'images/skmobileqr.png',
    'images/r.png',
    'images/favicon.png',
    'images/icon-144.png',
    'images/icon-512.png',
    'images/SmashKartsBackground.jpg',
    'images/SmashKartsPoster.jpg'
];
for (const rel of petits) {
    let transforma;
    if (rel === 'scripts/auth.js') transforma = sensePais;
    else if (rel === 'scripts/constants.js') transforma = senseAnuncios;
    await baixa(rel, `${SITE}/${rel}`, transforma);
}

/* ================================================================
   2. El build de Unity
   ================================================================ */
console.log('[smash-karts] el build de Unity');
/* El build de Unity. El CDN només en té les versions comprimits amb
   Brotli (`.br`); els fitxers sense comprimir només hi són al lloc
   original, i a la còpia local ja hi són. */
const build = [
    'c4ce55f6fd990c1236bc84106eb955bf.loader.js',
    '00954cc4592bfaf10e4d0fde7ae3e207.framework.js',
    'd73d8c6dc74f3dfb62df86b000b3e352.wasm',
    '9ff5cfd4f9126294d93b18753b2471f0.data',
    '812464d741b829877916e06df29447eb.data'
];
for (const rel of build) {
    await baixa(`Build2020New/${rel}`, `${CDN}/Build2020New/${rel}`, undefined, true);
}

/* ================================================================
   3. Els fitxers d'Addressables
   ================================================================ */
console.log('[smash-karts] el catàleg i els bundles');
await baixa('StreamingAssets/aa/catalog.json', `${SITE}/StreamingAssets/aa/catalog.json`);
await baixa('StreamingAssets/aa/settings.json', `${SITE}/StreamingAssets/aa/settings.json`, hashLocal);

/* El catàleg remot: el que diu el nom del fitxer de l'índex. */
const index = fs.existsSync(path.join(DEST, 'index.html'))
    ? fs.readFileSync(path.join(DEST, 'index.html'), 'utf8')
    : '';
const catalogs = [...new Set([...index.matchAll(/catalog_[\d.]+\.json/g)].map((m) => m[0]))];
if (!catalogs.length) catalogs.push('catalog_2026.12.07.17.38.22.json');

for (const cat of catalogs) {
    await baixa(`assetbundles/remote/webgl/${cat}`, `${CDN}/assetbundles/remote/webgl/${cat}`, rutesLocals);
    await baixa(`assetbundles/remote/webgl/${cat.replace(/\.json$/, '.hash')}`, `${CDN}/assetbundles/remote/webgl/${cat.replace(/\.json$/, '.hash')}`);
}

/* Els bundles que hi ha al catàleg. */
const nBundles = new Set();
for (const cat of catalogs) {
    const ruta = path.join(WEBGL, cat);
    if (!fs.existsSync(ruta)) continue;
    const text = fs.readFileSync(ruta, 'utf8');
    for (const m of text.matchAll(/([0-9a-zA-Z_.-]+_[0-9a-f]{8,}\.bundle)/g)) nBundles.add(m[1]);
}
console.log(`[smash-karts] ${nBundles.size} bundles al catàleg`);
for (const b of nBundles) {
    await baixa(`assetbundles/remote/webgl/${b}`, `${CDN}/assetbundles/remote/webgl/${b}`, undefined, true);
}

/* ================================================================
   4. La comprovació final
   ================================================================ */
console.log('[smash-karts] comprovació');
const problemes = [];
for (const cat of catalogs) {
    const ruta = path.join(WEBGL, cat);
    if (!fs.existsSync(ruta)) {
        problemes.push(`falta el catàleg ${cat}`);
        continue;
    }
    const text = fs.readFileSync(ruta, 'utf8');
    for (const m of text.matchAll(/([0-9a-zA-Z_.-]+_[0-9a-f]{8,}\.bundle)/g)) {
        if (!fs.existsSync(path.join(WEBGL, m[1]))) problemes.push(`falta el bundle ${m[1]}`);
    }
}
for (const rel of ['index.html', 'StreamingAssets/aa/catalog.json', 'StreamingAssets/aa/settings.json']) {
    if (!fs.existsSync(path.join(DEST, rel))) problemes.push(`falta ${rel}`);
}

console.log(
    `[smash-karts] ${nous} de nous, ${baixats} actualitzats, ${iguals} iguals` +
        (ARGS.check ? ' (mode --check: no s\'ha escrit res)' : '')
);
if (problemes.length) {
    console.log(`[smash-karts] ${problemes.length} problemes:`);
    for (const p of problemes.slice(0, 20)) console.log('  ! ' + p);
    process.exitCode = 1;
} else {
    console.log('[smash-karts] tot hi és');
}
