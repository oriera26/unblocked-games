#!/usr/bin/env node
/**
 * check-poki-strict.mjs · verificació real dels jocs de Poki.
 *
 * El checker general (`check-poki-games.mjs`) mira qualsevol cadena
 * entre cometes que acabi en extensió i hi ha molts falsos positius
 * (noms de classe, metadades, cadenes com "string", el nom del
 * navegador...). Aquest comprova només allò que, si no hi és, el joc
 * NO ARRANCA:
 *
 *   1. Que l'index.html existeixi i tingui <script src>, <link href>,
 *      <img src> i <source src> que existeixin al disc.
 *   2. Que el carregador principal existeixi: el fitxer .loader.js
 *      (Unity/Build), master-loader.js o l'index.
 *   3. Que el manifest sigui JSON vàlid i tingui la portada i el vídeo
 *      al disc.
 *   4. Que el catàleg tingui l'entrada corresponent.
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GAMES_DIR = join(ROOT, 'assets', 'games');
const LIST_FILE = join(ROOT, 'assets', 'js', 'gameList.js');

/** Atributs que apunten a un fitxer que cal carregar. */
const TAG_RE = /<(script|link|img|source|audio|video|iframe)\b([^>]*)>/gi;
const ATTR_RE = /\b(?:src|href|data-src)\s*=\s*["']([^"']+)["']/gi;

/** Extensions que el navegador pot demanar i que no són del joc. */
const EXTERNAL_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

async function walk(dir) {
    const files = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) files.push(...(await walk(full)));
        else files.push(full);
    }
    return files;
}

async function main() {
    const dirs = (await readdir(GAMES_DIR, { withFileTypes: true }))
        .filter((d) => d.isDirectory() && d.name.startsWith('poki-'))
        .map((d) => d.name)
        .sort();

    const strictProblems = [];
    let ok = 0;
    let totalBytes = 0;

    for (const name of dirs) {
        const dir = join(GAMES_DIR, name);
        const problems = [];

        const indexFile = join(dir, 'index.html');
        if (!existsSync(indexFile)) {
            strictProblems.push(`${name}: falta index.html`);
            continue;
        }

        const manifestFile = join(dir, 'poki.json');
        let manifest = null;
        if (!existsSync(manifestFile)) {
            problems.push('sense poki.json');
        } else {
            try {
                manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
            } catch {
                problems.push('poki.json no és JSON vàlid');
            }
        }

        if (manifest) {
            if (!manifest.cover || !existsSync(join(ROOT, manifest.cover))) {
                problems.push(`falta la portada (${manifest.cover || '—'})`);
            }
            if (manifest.video && !existsSync(join(ROOT, manifest.video))) {
                problems.push(`falta el vídeo (${manifest.video})`);
            }
        }

        /* --- Les referències directes de l'index.html --------------- */
        const html = await readFile(indexFile, 'utf8').catch(() => '');
        const refs = new Set();
        for (const m of html.matchAll(TAG_RE)) {
            for (const a of m[2].matchAll(ATTR_RE)) refs.add(a[1]);
        }

        /* Els jocs d'ActionScript (OpenFL) declaren els seus fitxers
           dins d'un objectiu: __filesToLoad = { "./Joc.js": {...} }.
           També hi ha jocs que carreguen un .js des d'un script en
           línia. Es busquen les rutes que comencen per "./" o "../",
           que són locals per definició. */
        for (const m of html.matchAll(/["']((?:\.\.?\/)[^"'<>\s]+?\.(?:js|mjs|json|wasm|data|dat|atlas|png|jpg|jpeg|webp|ogg|mp3|wav|xml|css|bin|svg))["']/gi)) {
            refs.add(m[1]);
        }

        const allFiles = await walk(dir);
        const basenames = new Set(allFiles.map((f) => f.split(/[\\/]/).pop()));

        for (const ref of refs) {
            if (!ref || EXTERNAL_RE.test(ref)) continue;
            if (ref.includes('${') || ref.includes('{{')) continue;
            const clean = ref.split('?')[0].split('#')[0];
            if (!clean) continue;
            if (clean.startsWith('/')) continue;
            const full = join(dir, clean);
            const basename = clean.split(/[\\/]/).pop();
            if (!existsSync(full) && !basenames.has(basename)) {
                problems.push(`l'index apunta a un fitxer absent: ${clean}`);
            }
        }

        /* --- El joc ha de tenir codi ------------------------------- */
        /* Un joc carregat des de l'index ha de tenir almenys un .js
           (el carregador o el joc mateix) o un paquet (.wasm/.data/
           .unityweb). Sense res d'això, l'index no fa res. */
        const hasCode = allFiles.some((f) =>
            /\.js$|\.mjs$|\.wasm$|\.data$|\.dat$|\.unityweb$|\.swf$/i.test(f) &&
            !f.endsWith('poki.json'));
        if (!hasCode) problems.push('no hi ha cap codi del joc');

        if (problems.length) {
            strictProblems.push(`${name}: ${problems.slice(0, 4).join(' · ')}`);
            continue;
        }

        let bytes = 0;
        for (const file of allFiles) bytes += (await stat(file)).size;
        totalBytes += bytes;
        ok++;
    }

    /* --- El catàleg ---------------------------------------------- */
    const src = await readFile(LIST_FILE, 'utf8').catch(() => '');
    const catalogSlugs = new Set();
    for (const line of src.split(/\r?\n/)) {
        const m = line.match(/\burl\s*:\s*"poki-([^/"]+)\/index\.html"/);
        if (m) catalogSlugs.add(m[1]);
    }

    const missingInCatalog = [];
    for (const name of dirs) {
        const slug = name.slice('poki-'.length);
        if (!catalogSlugs.has(slug)) missingInCatalog.push(name);
    }

    console.log(`[poki-estrict] ${ok}/${dirs.length} jocs sense problemes reals · ${(totalBytes / 1048576).toFixed(1)} MB`);
    console.log(`[poki-estrict] catàleg: ${catalogSlugs.size} entrades · ${missingInCatalog.length} jocs al disc que no hi són`);
    if (missingInCatalog.length) {
        for (const n of missingInCatalog.slice(0, 20)) console.log('  -', n);
        if (missingInCatalog.length > 20) console.log(`  ... i ${missingInCatalog.length - 20} més`);
    }
    if (strictProblems.length) {
        console.log(`[poki-estrict] ${strictProblems.length} jocs amb problemes reals:`);
        for (const p of strictProblems.slice(0, 40)) console.log('  -', p);
        if (strictProblems.length > 40) console.log(`  ... i ${strictProblems.length - 40} més`);
    } else {
        console.log('[poki-estrict] cap problema real');
    }

    const out = process.argv[2];
    if (out) {
        const { writeFile } = await import('node:fs/promises');
        await writeFile(out, [...strictProblems, ...missingInCatalog.map((n) => `${n}: no és al catàleg`)].join('\n'), 'utf8');
        console.log(`[poki-estrict] llista: ${out}`);
    }
}

main().catch((err) => {
    console.error('[poki-estrict] error:', err);
    process.exit(1);
});
