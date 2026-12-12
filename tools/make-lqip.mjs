#!/usr/bin/env node
/**
 * make-lqip.mjs · completa les tres mides de cada portada.
 *
 * De cada portada del catàleg hi ha d'haver:
 *
 *   - la portada sencera (`assets/images/<base>.<ext>`);
 *   - la versió petita (`assets/images/<base>-140.<ext>`), que es veu
 *     desfocada mentre arriba la gran;
 *   - el LQIP (`assets/images/lqip/<base>.webp`), un|text minúscula que
 *     va al fons del requadre perquè mai no quedi un forat negre.
 *
 * Les portades de Poki ja venen amb les tres (ho fa el mirror). Les
 * portades pròpies del projecte, en canvi, són algunes en `.jpg` i
 * altres en `.png`: es van quedar sense la versió petita o sense el
 * LQIP, i això es veu com un requadre buida abans que arribi la
 * portada.
 *
 * Aquesta eina les completa. No fa res a les que ja hi són.
 *
 * Ús:
 *   node tools/make-lqip.mjs [--dry-run] [--force]
 */

import { readFileSync, existsSync, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIST_FILE = join(ROOT, 'assets', 'js', 'gameList.js');
const IMAGES = join(ROOT, 'assets', 'images');
const LQIP = join(IMAGES, 'lqip');

const DRY = process.argv.includes('--dry-run');

/* Torna a fer els LQIP que ja hi ha: cal per canviar-ne la mida. */
const FORCE = process.argv.includes('--force');

/** Les entrades del catàleg: només ens interessa la portada. */
function catalogImages() {
    const src = readFileSync(LIST_FILE, 'utf8');
    return [...src.matchAll(/image:\s*"([^"]+)"/g)].map((m) => m[1]);
}

/** El nom base sense directori ni extensió. */
function baseName(rel) {
    return rel.replace(/^assets\/images\//, '').replace(/\.[^.]+$/, '');
}

/**
 * Fa el LQIP: una versió minúscula i esborrada de la portada.
 *
 * Són 16×16 px: prou petits per ser un fons (cada fitxer pesa menys
 * d'1 KB) i prou grans perquè amb el difuminat es reconegui la imatge
 * sense fer-se un embolic de colors.
 *
 * @param {string} source fitxer de partida
 * @param {string} dest on s'escriu
 */
async function makeLqip(source, dest) {
    await sharp(source)
        .resize({ width: 16, height: 16, fit: 'inside' })
        .blur(0.8)
        .webp({ quality: 40 })
        .toFile(dest);
}

/**
 * Fa la versió petita (140 px) de la portada.
 *
 * @param {string} source
 * @param {string} dest
 */
async function makeSmall(source, dest) {
    await sharp(source)
        .resize({ width: 140, height: 140, fit: 'cover' })
        .webp({ quality: 72 })
        .toFile(dest);
}

const images = catalogImages();
const seen = new Set();
let madeLqip = 0;
let madeSmall = 0;
let skipped = 0;

for (const rel of images) {
    const full = join(ROOT, rel);
    if (!existsSync(full) || statSync(full).size === 0) { skipped++; continue; }

    const base = baseName(rel);
    if (seen.has(base)) continue;
    seen.add(base);

    /* 1. La versió petita. Sempre en `.webp`, que és el que busca el
          navegador (`lqip.js` construeix la ruta així, sense saber
          quina extensió té la portada del catàleg). */
    const small = join(IMAGES, `${base}-140.webp`);
    if (!existsSync(small) || statSync(small).size === 0) {
        try {
            if (!DRY) await makeSmall(full, small);
            madeSmall++;
            console.log(`  -140  ${base}-140.webp`);
        } catch (err) {
            /* Algunes portades són d'un format que sharp no llegeix.
               No hi ha res a fer: la portada sencera es veu igual, només
               que sense el borro difuminat de la versió petita. */
            console.log(`  ! no s'ha pogut fer ${base}-140.webp: ${err.message}`);
        }
    }

    /* 2. El LQIP. Sempre en `.webp`: és el que busca el navegador. */
    const lqip = join(LQIP, `${base}.webp`);
    if (FORCE || !existsSync(lqip) || statSync(lqip).size === 0) {
        /* La font és la versió petita si hi és (ja és baixa resolució);
           si no, la portada sencera. */
        const source = existsSync(small) ? small : full;
        try {
            if (!DRY) await makeLqip(source, lqip);
            madeLqip++;
            console.log(`  lqip  ${base}.webp`);
        } catch (err) {
            console.log(`  ! no s'ha pogut fer lqip ${base}.webp: ${err.message}`);
        }
    }
}

console.log(`[lqip] ${images.length} entrades · ${madeSmall} versions -140 noves · ${madeLqip} lqip nous · ${skipped} sense portada`);
if (DRY) console.log('[lqip] --dry-run: no s\'ha escrit res');
