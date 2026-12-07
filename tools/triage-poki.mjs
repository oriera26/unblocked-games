#!/usr/bin/env node
/**
 * triage-poki.mjs · separa els jocs que NO juguen dels que només
 * perden un favicon o un manifest.
 *
 * Un joc que no arrenca és el que perd el CÓDIG (el .js del joc, el
 * carregador, el paquet .wasm/.data) o un fitxer que l'index carrega
 * de veritat (un <script src> o el __filesToLoad d'OpenFL). Perdir
 * un favicon, un manifest.webmanifest o una icona no impedeix jugar.
 */

import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GAMES_DIR = join(ROOT, 'assets', 'games');

/** Fitxers que no molesten si falten: no hi ha codi dependent. */
const COSMETIC = /(?:^|\/)(?:favicon(?:\.[a-z0-9]+)?|icon(?:-16x16|-32x32|-128|-256)?\.png|apple-touch-icon[^/]*\.png|index\.icon\.png|index\.apple-touch-icon\.png|logo192\.png|manifest\.(?:json|webmanifest)|browserconfig\.xml|safari-pinned-tab\.svg|site\.webmanifest)$/i;

/** Extensions que sí que són codi o dades del joc. */
const CODE_EXT = /\.(?:js|mjs|json|wasm|data|dat|atlas|bin|swf|unityweb)$/i;

async function walk(dir) {
    const files = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) files.push(...(await walk(full)));
        else files.push(full);
    }
    return files;
}

const list = process.argv[2];
const raw = await readFile(list, 'utf8');
const entries = raw.split(/\r?\n/).filter(Boolean).map((line) => {
    const colon = line.indexOf(': ');
    const name = colon >= 0 ? line.slice(0, colon) : line;
    const rest = colon >= 0 ? line.slice(colon + 2) : '';
    return { name, rest, refs: [...rest.matchAll(/fitxer absent: ([^·]+)/g)].map((m) => m[1].trim()) };
});

const broken = [];
const cosmeticOnly = [];

for (const entry of entries) {
    const dir = join(GAMES_DIR, entry.name);
    if (!existsSync(dir)) { broken.push({ ...entry, why: 'no hi ha la carpeta' }); continue; }

    const files = await walk(dir);
    const basenames = new Set(files.map((f) => f.split(/[\\/]/).pop()));

    // Els fitxers de codi que l'index carrega de debò.
    const html = await readFile(join(dir, 'index.html'), 'utf8').catch(() => '');
    const scriptRefs = [];
    for (const m of html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) scriptRefs.push(m[1]);
    for (const m of html.matchAll(/__filesToLoad\s*=\s*\{([^}]*)\}/gi)) {
        for (const s of m[1].matchAll(/["']([^"']+)["']\s*:/g)) scriptRefs.push(s[1]);
    }

    const missingCode = [];
    for (const ref of scriptRefs) {
        if (!ref || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) continue;
        const clean = ref.split('?')[0].split('#')[0];
        if (!clean || clean.startsWith('/')) continue;
        const base = clean.split(/[\\/]/).pop();
        if (!existsSync(join(dir, clean)) && !basenames.has(base)) missingCode.push(clean);
    }

    const hasCode = files.some((f) => CODE_EXT.test(f) && !f.endsWith('poki.json'));

    if (!hasCode) {
        broken.push({ ...entry, why: 'sense cap fitxer de codi (.js/.json/.wasm/.data)' });
        continue;
    }
    if (missingCode.length) {
        broken.push({ ...entry, why: `falta codi: ${missingCode.slice(0, 3).join(', ')}` });
        continue;
    }
    cosmeticOnly.push({ ...entry, why: entry.rest || 'només fitxers cosmètics' });
}

console.log(`[triage] ${broken.length} jocs que NO juguen`);
for (const b of broken) console.log('  X', b.name, '·', b.why);
console.log(`[triage] ${cosmeticOnly.length} jocs que juguen però perden fitxers cosmètics`);
for (const c of cosmeticOnly.slice(0, 40)) console.log('  -', c.name, '·', c.why.slice(0, 100));
if (cosmeticOnly.length > 40) console.log(`  ... i ${cosmeticOnly.length - 40} més`);

await (await import('node:fs/promises')).writeFile(
    'C:/Users/Usuari/AppData/Local/Temp/opencode/poki-broken.txt',
    broken.map((b) => `${b.name}\t${b.why}`).join('\n'),
    'utf8'
);
console.log('[triage] llista de trencats: C:/Users/Usuari/AppData/Local/Temp/opencode/poki-broken.txt');
