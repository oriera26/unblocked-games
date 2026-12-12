#!/usr/bin/env node
/**
 * build-site.mjs · prepara el lloc que es publica.
 *
 * Crea `_site/` amb el llistat explícit de fitxers de l'arrel i tot
 * `assets/` **menys els fitxers que no caben** (la llista és
 * `tools/remote-files.txt`).
 *
 * El workflow de GitHub Pages l'executa abans de pujar l'artefacte. Fa
 * la mateixa llista que `tools/check-site-size.mjs`, de manera que el
 * que es comprova i el que es publica no poden divergir.
 *
 * Ús:
 *   node tools/build-site.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, collectFiles, loadExclusions, totalSize } from './site-files.mjs';

/** Els mateixos plafons que el workflow i que GitHub Pages imposa. */
const LIMIT_SITE = 1_000_000_000;
const LIMIT_ARTIFACT = 1_073_741_824;

const SITE = path.join(ROOT, '_site');

const exclusions = loadExclusions();
if (!exclusions.length) {
    console.error('::error::La llista tools/remote-files.txt és buida o no hi és.');
    console.error('   Fes: node tools/make-remote-list.mjs');
    process.exit(1);
}

/* Es comença de zero: si un fitxer deixa de publicar-se, no pot quedar
   a `_site/` de la build anterior. */
if (fs.existsSync(SITE)) fs.rmSync(SITE, { recursive: true, force: true });
fs.mkdirSync(SITE, { recursive: true });

const files = collectFiles(exclusions);

/* El que va a l'arrel del lloc. */
for (const f of files) {
    if (f.rel.includes('/')) continue;
    const dest = path.join(SITE, f.rel);
    if (!fs.existsSync(f.abs)) {
        console.error(`::error::Falta el fitxer ${f.rel} al repositori`);
        process.exit(1);
    }
    fs.copyFileSync(f.abs, dest);
}

/* El que va dins d'`assets/`. */
let copiats = 0;
for (const f of files) {
    if (!f.rel.includes('/')) continue;
    const dest = path.join(SITE, f.rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(f.abs, dest);
    copiats++;
    if (copiats % 2000 === 0) console.log(`  ${copiats} fitxers copiats…`);
}

/* `.nojekyll` sempre l'assegurem nosaltres, no depenem que estigui comès. */
fs.writeFileSync(path.join(SITE, '.nojekyll'), '');

const bytes = totalSize(files);
console.log(`\nlloc: ${files.length} fitxers, ${bytes} bytes (${(bytes / 1048576).toFixed(1)} MB)`);
console.log(`exclusions: ${exclusions.length}`);

if (bytes >= LIMIT_SITE) {
    console.error(`::error::El lloc publicat fa ${bytes} bytes i el límit és ${LIMIT_SITE}`);
    process.exit(1);
}

/* L'artefacte és un tar comprimit, com el que fa upload-pages-artifact.
   Es calcula de veritat: és la mida que s'ha de pujar. */
const artefacte = await midaArtefacte(SITE);
console.log(`artefacte (tar + gzip 6): ${artefacte} bytes (${(artefacte / 1048576).toFixed(1)} MB)`);
if (artefacte >= LIMIT_ARTIFACT) {
    console.error(`::error::L'artefacte fa ${artefacte} bytes i el límit és ${LIMIT_ARTIFACT}`);
    process.exit(1);
}

console.log('✅ El lloc és a punt.');

/**
 * La mida del tar comprimit, sense escriure l'artefacte al disc.
 *
 * És el mateix que fa `upload-pages-artifact`: un tar comprimit amb
 * zlib al nivell 6.
 *
 * @param {string} dir
 * @returns {Promise<number>}
 */
async function midaArtefacte(dir) {
    const { spawn } = await import('node:child_process');
    const zlib = await import('node:zlib');

    return new Promise((resolve, reject) => {
        const tar = spawn('tar', ['-cf', '-', '-C', dir, '.'], { stdio: ['ignore', 'pipe', 'inherit'] });
        const gzip = zlib.createGzip({ level: 6 });
        let bytes = 0;
        gzip.on('data', (chunk) => { bytes += chunk.length; });
        gzip.on('end', () => resolve(bytes));
        gzip.on('error', reject);
        tar.on('error', reject);
        tar.stdout.pipe(gzip);
    });
}
