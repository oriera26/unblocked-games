#!/usr/bin/env node
/**
 * make-app-filter.mjs · el filtre del paquet de l'app d'escriptori.
 *
 * L'app d'escriptori serveix el mateix lloc que la web, però des del
 * disc. El que hi va al paquet es decideix amb el filtre
 * `build.extraResources[0].filter` del `package.json`.
 *
 * El problema de mantenir-lo a mà és que la llista és llarga (42
 * jocs) i canvia cada vegada que el catàleg canvia: un joc nou que
 * no es publiqués al lloc també és, a l'app, un fitxer que no cal
 * portar. Aquest fitxer ho resol: el filtre es **genera** a partir
 * de `tools/remote-files.txt` (la mateixa llista que fa servir el lloc
 * publicat), i `--check` diu si el `package.json` està al dia.
 *
 * Per què cal excloure tants fitxers? Perquè el paquet ha de caber
 * dins un instal·lador. El NSIS (el que fa l'instal·lador de Windows)
 * té un límit dur de 2 GB: amb un paquet més gran, `makensis` peta amb
 * «Internal compiler error #12345» i no es pot publicar res. Amb el
 * filtre de sota el paquet baixa de ~3 GB a 912 MB i l'instal·lador
 * torna a sortir (692 MB).
 *
 * Els que s'exclouen són, tots, material que **mai no se serveix del
 * disc**, ni a l'app:
 *
 *   - Els vídeos (1 GB): el lloc web ja els baixa del repositori
 *     (`raw.githubusercontent.com`) i l'app fa el mateix. Són previsualitzacions
 *     en hover: no valen la pena d'un gigabyte d'instal·lador.
 *   - Els jocs "remots" (1 GB): són els autònoms que no caben al lloc
 *     publicat. Quan no en hi ha còpia al disc, `_remote-loader.html`
 *     els baixa sempre del repositori.
 *
 * Els sis jocs offline grans (220 MB) **sí que hi van**: a l'app
 * d'escriptori no hi ha service worker, i el joc s'ha d'obrir del disc.
 *
 * Ús:
 *   node tools/make-app-filter.mjs           # actualitza el package.json
 *   node tools/make-app-filter.mjs --check   # diu si està al dia
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PKG = resolve(ROOT, 'package.json');
const LLISTA = resolve(ROOT, 'tools', 'remote-files.txt');

/* --- El filtre, en l'ordre en què s'ha d'aplicar ---------------------- */

/*
 * L'ordre importa: electron-builder aplica l'últim patró que coincideix
 * i el filtre també es mira per als directoris. Per tant:
 *
 *   1. s'inclou tot el que hi ha sota `assets/`;
 *   2. es treu el que no cal (vídeos i jocs remots);
 *   3. es torna a incloure el que es va treure per error (les
 *      portades publicades i els LQIP).
 */
const BASE = [
    /* L'arrel del lloc i el servidor local que l'app engega. */
    'index.html',
    'offline.html',
    'manifest.json',
    'service-worker.js',
    'version.json',
    'tools/server.js',
    '.nojekyll',
    'googlea299b6218e33ce08.html',

    /* Tots els recursos. */
    'assets/**/*',

    /* Els vídeos: previsualitzacions en hover que es baixen del
       repositori, com al lloc web. Són 1 GB que no cal endur. */
    '!assets/videos/**/*'
];

/** Les exclusions que depenen del catàleg (jocs remots). */
const DYNAMIC = [
    /* Els jocs remots: `_remote-loader.html` els baixa del repositori. */
    ...remoteGames().map((p) => `!${p}`)
];

/** Les exclusions i re-inclusions fixes dels recursos lleugers. */
const LLEUGERS = [
    /* Les portades originals de 400 px (79 MB): al lloc i a l'app es
       fa servir la versió de 150 px. */
    '!assets/images/*.*',
    'assets/images/*-150.webp',
    /* Els LQIP (els fons de les targetes). */
    'assets/images/lqip/**/*',
    /* L'orbe: el fons de la pàgina. */
    'assets/images/orb-blurred.webp',

    /* Les fonts originals OTF: es fa servir els WOFF2. */
    '!assets/fonts/*.OTF',
    '!assets/fonts/*.otf',

    /* La biblioteca sencera de Lucide: es fa servir el subconjunt. */
    '!assets/vendor/lucide.min.js',

    /* Les icones que cap codi no fa servir. L'`icon.ico` sí que es
       fa servir, però com a icona de l'instal·lador (es llegeix del
       repositori en compilar, no cal que vagi dins el paquet). */
    '!assets/icons/favicon.png',
    '!assets/icons/icon-pla.png',
    '!assets/icons/icon.ico',
    '!assets/icons/icon-large-dark.png',
    '!assets/icons/icon-large-light.png'
];

/* --- Les llistes que venen del catàleg -------------------------------- */

/**
 * La llista d'exclusions del lloc publicat.
 *
 * @returns {string[]} rutas relatives a l'arrel del repositori
 */
function exclusions() {
    if (!fs.existsSync(LLISTA)) {
        throw new Error(
            'no hi ha tools/remote-files.txt: primer cal `node tools/make-remote-list.mjs`'
        );
    }
    return fs
        .readFileSync(LLISTA, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'))
        .map((l) => l.replace(/\\/g, '/').replace(/^\/+/, ''));
}

/**
 * Els jocs que no es publiquen al lloc i que, per tant, l'app tampoc
 * no en porta (es baixen del repositori).
 *
 * Els sis jocs offline grans (`assets/offline/`) **no** són d'aquests:
 * a l'app s'han d'obrir del disc i, per tant, hi van.
 *
 * @returns {string[]}
 */
function remoteGames() {
    return exclusions().filter((p) => p.startsWith('assets/games/'));
}

/**
 * Els jocs offline grans: **sí que van al paquet**.
 *
 * A l'app d'escriptori no hi ha service worker (`settings.js` no el
 * registra quan `window.ulaDesktop` és cert), de manera que el joc
 * s'obre directament del disc i el `service worker` no el pot servir
 * des de la memòria cau. Si el fitxer no hi és, el joc no s'obre.
 *
 * @returns {string[]}
 */
function offlineGames() {
    return exclusions().filter((p) => p.startsWith('assets/offline/'));
}

/* --- El filtre complet ------------------------------------------------ */

/** @returns {string[]} */
export function filter() {
    return [...BASE, ...DYNAMIC, ...LLEUGERS];
}

/* --- L'escriptura ------------------------------------------------------ */

/**
 * El `package.json` amb el filtre nou.
 *
 * @returns {string} el text sencer del fitxer
 */
function packageJsonAmbFiltre() {
    const original = fs.readFileSync(PKG, 'utf8');
    const pkg = JSON.parse(original);

    const extra = pkg.build?.extraResources?.[0];
    if (!extra || !Array.isArray(extra.filter)) {
        throw new Error('el package.json no té build.extraResources[0].filter');
    }
    extra.filter = filter();

    /* Es conserva el finals de línia del fitxer original: en Windows
       és CRLF i en Linux LF, i barrejar-ho fa que el diff del
       package.json surti sencer. */
    const eol = original.includes('\r\n') ? '\r\n' : '\n';
    const text = JSON.stringify(pkg, null, 2).replace(/\n/g, eol) + eol;
    return text;
}

/* --- L'execució -------------------------------------------------------- */

const CHECK = process.argv.includes('--check');

try {
    const text = packageJsonAmbFiltre();
    const actual = fs.readFileSync(PKG, 'utf8');

    if (CHECK) {
        if (actual !== text) {
            console.error(
                '❌ el filtre del package.json no està al dia.\n' +
                '   Cal fer: node tools/make-app-filter.mjs'
            );
            process.exit(1);
        }
        console.log(
            `✅ el filtre del package.json està al dia ` +
            `(${remoteGames().length} jocs remots exclosos, ` +
            `${offlineGames().length} jocs offline al paquet)`
        );
    } else {
        fs.writeFileSync(PKG, text);
        console.log(
            `package.json: filtre actualitzat ` +
            `(${remoteGames().length} jocs remots exclosos, ` +
            `${offlineGames().length} jocs offline al paquet)`
        );
    }
} catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(1);
}
