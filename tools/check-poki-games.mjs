#!/usr/bin/env node
/**
 * check-poki-games.mjs · comprova que els jocs de Poki baixats estan
 * complets i que el que diu el manifest hi és.
 *
 * Per cada joc:
 *   - l'index.html hi ha?
 *   - tots els fitxers que l'HTML i el fitxer de dades apunten hi ha al
 *     disc?
 *   - hi ha la portada i el vídeo?
 *
 * No obre el navegador: això és una comprovació de fitxers, i és
 * ràpida. La prova de veritat (que el joc arrenqui) la fa el navegador.
 */

import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GAMES_DIR = join(ROOT, 'assets', 'games');
const LIST_FILE = join(ROOT, 'assets', 'js', 'gameList.js');
const problemsFileIndex = process.argv.indexOf('--problems-file');
const problemsFile = problemsFileIndex >= 0 ? process.argv[problemsFileIndex + 1] : null;

const ASSET_RE = /["'`]([a-zA-Z0-9_\-/.]{2,180}\.(?:webp|png|jpg|jpeg|ogg|mp3|wav|json|xml|bin|atlas|woff2?|js|css|wasm|dat|data|mjs))["'`]/g;
const HTML_REF_RE = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;

function plainify(text) {
    return text.replace(/\\"/g, '"').replace(/\\u002F/g, '/').replace(/\\\//g, '/');
}

async function walk(dir) {
    const files = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) files.push(...(await walk(full)));
        else files.push(full);
    }
    return files;
}

/** Extreu les entrades de Poki del catàleg generat. */
function parseCatalogPoki(src) {
    const entries = [];
    for (const line of src.split(/\r?\n/)) {
        if (!/url\s*:\s*"poki-/.test(line)) continue;

        const read = (key) => line.match(new RegExp(`${key}\\s*:\\s*"([^"]*)"`))?.[1] || '';
        const url = read('url');
        const slug = url.match(/^poki-(.+)\/index\.html$/)?.[1] || '';
        entries.push({
            slug,
            name: read('name'),
            url,
            image: read('image'),
            type: read('type'),
            video: read('video')
        });
    }
    return entries;
}

async function main() {
    const dirs = (await readdir(GAMES_DIR, { withFileTypes: true }))
        .filter((d) => d.isDirectory() && d.name.startsWith('poki-'))
        .map((d) => d.name);

    let ok = 0;
    const problems = [];
    const catalogProblems = [];
    let totalBytes = 0;

    for (const name of dirs) {
        const dir = join(GAMES_DIR, name);
        const manifestFile = join(dir, 'poki.json');
        if (!existsSync(manifestFile)) {
            problems.push(`${name}: sense poki.json`);
            continue;
        }

        const manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
        const slug = manifest.slug;

        if (!existsSync(join(dir, 'index.html'))) {
            problems.push(`${name}: falta index.html`);
            continue;
        }

        /* Portada i vídeo */
        if (!manifest.cover || !existsSync(join(ROOT, manifest.cover))) {
            problems.push(`${name}: falta la portada`);
        }
        if (manifest.video && !existsSync(join(ROOT, manifest.video))) {
            problems.push(`${name}: falta el vídeo`);
        }

        /* Els recursos que apunten els fitxers del joc. */
        const files = await walk(dir);
        const missing = new Set();
        const basenames = new Set(files.map((f) => f.split(/[\\/]/).pop()));
        const texts = files.filter((f) => /\.(html|js|json)$/i.test(f) && !f.endsWith('poki.json'));

        for (const file of texts) {
            let text;
            try {
                text = await readFile(file, 'utf8');
            } catch {
                continue;
            }
            const refs = new Set();
            const plain = plainify(text);
            for (const m of plain.matchAll(HTML_REF_RE)) refs.add(m[1]);
            for (const m of plain.matchAll(ASSET_RE)) refs.add(m[1]);

            for (const ref of refs) {
                if (!ref || ref.startsWith('//') || ref.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(ref)) continue;
                if (ref.includes('${') || ref.includes('{{')) continue;
                if (ref.startsWith('/')) continue;
                const clean = ref.split('?')[0].split('#')[0];
                if (!clean || clean.includes('..')) continue;
                const refDir = /[\\/]loaders[\\/]/i.test(file) ? dirname(file) : dir;
                const full = join(refDir, clean);
                const basename = clean.split(/[\\/]/).pop();
                if (!existsSync(full) && !basenames.has(basename)) missing.add(clean);
            }
        }

        if (missing.size) {
            problems.push(`${name}: falten ${missing.size} fitxers (${[...missing].slice(0, 4).join(', ')})`);
            continue;
        }

        let bytes = 0;
        for (const file of files) bytes += (await stat(file)).size;
        totalBytes += bytes;
        ok++;
    }

    /* Les entrades de Poki del catàleg també han de ser completes. */
    const catalogSrc = await readFile(LIST_FILE, 'utf8').catch(() => '');
    const catalogEntries = parseCatalogPoki(catalogSrc);
    for (const entry of catalogEntries) {
        const label = entry.slug ? `poki-${entry.slug}` : entry.url || entry.name || 'entrada sense URL';
        if (!entry.name) catalogProblems.push(`${label}: el catàleg no té name`);
        if (!entry.url) catalogProblems.push(`${label}: el catàleg no té url`);
        if (!entry.image) catalogProblems.push(`${label}: el catàleg no té image`);
        if (!entry.type) catalogProblems.push(`${label}: el catàleg no té type`);
        if (!entry.slug) {
            catalogProblems.push(`${label}: URL de Poki no reconeguda`);
            continue;
        }

        const dir = join(GAMES_DIR, `poki-${entry.slug}`);
        if (!existsSync(dir)) {
            catalogProblems.push(`${label}: no hi ha carpeta`);
            continue;
        }

        const manifestFile = join(dir, 'poki.json');
        if (!existsSync(manifestFile)) {
            catalogProblems.push(`${label}: no hi ha poki.json`);
            continue;
        }

        let manifest;
        try {
            manifest = JSON.parse(await readFile(manifestFile, 'utf8'));
        } catch {
            catalogProblems.push(`${label}: poki.json no és JSON vàlid`);
            continue;
        }

        if (entry.image && !existsSync(join(ROOT, entry.image))) {
            catalogProblems.push(`${label}: falta la portada del catàleg`);
        }
        if (manifest.cover && !existsSync(join(ROOT, manifest.cover))) {
            catalogProblems.push(`${label}: falta la portada declarada al manifest`);
        }
        if (manifest.video) {
            if (!entry.video) {
                catalogProblems.push(`${label}: el manifest declara vídeo, però el catàleg no`);
            } else if (!existsSync(join(ROOT, entry.video))) {
                catalogProblems.push(`${label}: falta el vídeo del catàleg`);
            }
        }
    }

    console.log(`[poki] ${ok}/${dirs.length} jocs complets · ${(totalBytes / 1048576).toFixed(1)} MB`);
    console.log(`[poki] catàleg: ${catalogEntries.length} entrades de Poki · ${catalogProblems.length} amb problemes`);
    if (problems.length) {
        console.log(`[poki] ${problems.length} amb problemes:`);
        for (const p of problems.slice(0, 40)) console.log('  -', p);
        if (problems.length > 40) console.log(`  ... i ${problems.length - 40} més`);
    }
    if (catalogProblems.length) {
        console.log(`[poki] ${catalogProblems.length} entrades del catàleg amb problemes:`);
        for (const p of catalogProblems.slice(0, 40)) console.log('  -', p);
        if (catalogProblems.length > 40) console.log(`  ... i ${catalogProblems.length - 40} més`);
    }
    if (problemsFile) {
        await writeFile(problemsFile, [...problems, ...catalogProblems].join('\n'), 'utf8');
        console.log(`[poki] llista completa de problemes: ${problemsFile}`);
    }
}

main().catch((err) => {
    console.error('[poki] error:', err);
    process.exit(1);
});
