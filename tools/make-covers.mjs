#!/usr/bin/env node
/**
 * make-covers.mjs · les portades del catàleg, optimitzades i al repositori.
 *
 * De cada portada del catàleg hi ha d'haver:
 *
 *   - la portada sencera (`assets/images/<base>.<ext>`): la font, de
 *     400 px. No es publica: al lloc hi va la versió optimitzada.
 *   - la portada publicada (`assets/images/<base>-150.webp`): 150×150,
 *     en webp, amb la mida ajustada a la franja de 7–12 KB. És la
 *     que es veu a la targeta. Les portades del catàleg viuen al
 *     mateix repositori: cap servei extern, cap dependència.
 *   - el LQIP (`assets/images/lqip/<base>.webp`): 16×16, de com a
 *     màxim 250 B. És el *placeholder* que es veu al fons del requadre
 *     fins que la portada ha carregat.
 *
 * La mida s'ajusta fitxer a fitxer, no amb una qualitat única: es
 * codifica a la qualitat màxima (100) i, si el resultat no cabeix a
 * 12 KB, es baixa la qualitat a poc a poc fins que hi cab. D'aquesta
 * manera una portada molt detallada no passa de 12 KB i una de molt
 * simple (un fons pla, una lletra) es queda en pocs kilobytes en
 * lloc de fer-se gran per.uniformar el criteri.
 *
 * El LQIP es fa igual: es codifica a 40 i, si passa de 250 B, es
 * baixa la qualitat fins que hi cab. Els que no hi caben ni així
 * (no en hauria d'haver) es tornen a fer amb menys desenfoque.
 *
 * Ús:
 *   node tools/make-covers.mjs [--dry-run] [--force] [--limit N]
 */

import { readFileSync, readdirSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IMAGES = join(ROOT, 'assets', 'images');
const LQIP = join(IMAGES, 'lqip');

/**
 * Les imatges de la carpeta que no són portades.
 *
 *   - `orb-blurred.webp` és la textura de fons de l'orbe (el CSS la
 *     fa servir) i no té res a veure amb el catàleg.
 *   - `ico.ico` és el favicon dels jocs.
 *
 * Els residus d'eines antigues (`*.tmp.webp`) també s'hi barregen: es
 * detecten pel nom (`imatges()` les deixa fora) i, a més, la llista
 * d'exclusions del lloc (`tools/make-remote-list.mjs`) els deixa fora
 * de la publicació.
 */
const NO_COBERTES = new Set(['orb-blurred.webp', 'ico.ico']);

/* --- Les mides que es busquen ---------------------------------- */

/** El costat de la portada publicada. */
const COVER_SIZE = 150;

/** La franja de mida on ha de caure la portada publicada. */
const COVER_MIN = 7 * 1024;
const COVER_MAX = 12 * 1024;

/** El costat del LQIP (16×16: prou petit per ser un fons). */
const LQIP_SIZE = 16;

/** El LQIP no pot passar d'aquí: és un *placeholder*, no una imatge. */
const LQIP_MAX = 250;

/* --- Les opcions de la línia d'ordre ----------------------------- */

const DRY = process.argv.includes('--dry-run');
const FORCE = process.argv.includes('--force');
const limitArg = process.argv.indexOf('--limit');
const LIMIT = limitArg >= 0 ? Number(process.argv[limitArg + 1]) : Infinity;

/**
 * Les imatges de la carpeta `assets/images/`.
 *
 * No només les que diu el catàleg: hi ha portades que es van quedar
 * al repositori sense que en quedi cap entrada (còpies de jocs,
 * versions antigues). Es tracten igual: així tota imatge té la seva
 * versió publicada i el seu LQIP, i les originals es poden quedar al
 * repositori sense que al lloc hi quedin.
 *
 * @returns {string[]} rutas relatives a l'arrel del repositori
 */
function imatges() {
    const out = [];
    for (const entry of readdirSync(IMAGES, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const name = entry.name;
        /* Les que no són portades. */
        if (NO_COBERTES.has(name)) continue;
        /* Les versions publicades no són fonts: si es tractessin com
           a fonts, cada portada es clonaria (`-150-150.webp`). */
        if (name.endsWith('-150.webp')) continue;
        /* Els residus d'operacions (`clFIFA10.tmp.webp`): són
           leftovers d'eines antigues, no portades de cap joc. Si es
           tractessin com a fonts, es generaria una portada
           `clFIFA10.tmp-150.webp` i un LQIP que no serveixen per a
           res (i que fins i tot es publicarien). */
        if (name.includes('.tmp')) continue;
        if (!/\.(webp|png|jpe?g|gif|ico|bmp)$/i.test(name)) continue;
        out.push(`assets/images/${name}`);
    }
    return out;
}

/**
 * La font preferida d'un nom base.
 *
 * Algunes portades estan en dos formats (`cl2048.jpg` i
 * `cl2048.webp`). La del catàleg és el webp, i és la que es fa
 * servir sempre: altrament la versió publicada podria venir d'una
 * captura antiga en JPEG.
 *
 * @param {{rel: string, base: string, full: string}[]} jobs
 * @returns {{rel: string, base: string, full: string}[]}
 */
function triaFonts(jobs) {
    const ordre = { '.webp': 0, '.png': 1, '.jpg': 2, '.jpeg': 2, '.gif': 3, '.bmp': 4, '.ico': 5 };
    const millor = new Map();
    for (const job of jobs) {
        const ext = job.rel.slice(job.rel.lastIndexOf('.')).toLowerCase();
        const prioritat = ordre[ext] ?? 9;
        const actual = millor.get(job.base);
        if (!actual || prioritat < actual.prioritat) {
            millor.set(job.base, { ...job, prioritat });
        }
    }
    return [...millor.values()].map(({ prioritat, ...job }) => job);
}

/** El nom base sense directori ni extensió. */
function baseName(rel) {
    return rel.replace(/^assets\/images\//, '').replace(/\.[^.]+$/, '');
}

/**
 * La font de la portada, en un format que el `sharp` llegeixi.
 *
 * Els `.ico` (els icones de Windows) no els llegeix: es parsea el
 * fitxer i es queda amb el quadre més gran que hi hagi dins en PNG,
 * que és el que sí que es pot llegir. Els altres quadres d'un `.ico`
 * són DIB, que el `sharp` tampoc no entén.
 *
 * @param {string} source
 * @returns {Promise<string|Buffer>}
 */
async function readSource(source) {
    if (!source.toLowerCase().endsWith('.ico')) return source;

    const buf = readFileSync(source);
    /* Capçalera d'un ICO: reservat (2), tipus (2 = 1, icona) i
       quants quadres hi ha (2). */
    if (buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return source;

    const count = buf.readUInt16LE(4);
    let best = null;
    for (let i = 0; i < count; i++) {
        const o = 6 + i * 16;
        const width = buf.readUInt8(o) || 256;
        const size = buf.readUInt32LE(o + 8);
        const offset = buf.readUInt32LE(o + 12);
        const data = buf.subarray(offset, offset + size);
        /* Només els quadres en PNG. */
        if (data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') continue;
        if (!best || width > best.width) best = { width, data };
    }
    return best ? best.data : source;
}

/**
 * La portada publicada: 150×150 en webp, dins de la franja de mida.
 *
 * La qualitat no es fixa igual per a totes les imatges: es busca la
 * millor que encara cab a 12 KB. Les que tenen transparència tenen
 * un canal alfa que el webp codifica a part, i aquest canal sol
 * ser el que fa el fitxer gran: per això la qualitat de l'alfa
 * (`alphaQuality`) es busca també.
 *
 * @param {string} source
 * @returns {Promise<{buffer: Buffer, quality: number, alphaQuality: number, size: number}>}
 */
async function encodeCover(source) {
    const meta = await sharp(source).metadata();
    const alpha = Boolean(meta.hasAlpha);

    /* Les qualitats, de la millor a la pitjor. */
    const QUALITATS = [100, 92, 84, 76, 68, 60, 52, 44, 36, 28, 20];
    /* Les qualitats de l'alfa, de la millor a la pitjor. */
    const ALPHAS = alpha ? [60, 40, 20, 10, 5, 0] : [100];

    for (const quality of QUALITATS) {
        for (const alphaQuality of ALPHAS) {
            const buffer = await sharp(source)
                .resize({ width: COVER_SIZE, height: COVER_SIZE, fit: 'cover' })
                .webp({ quality, alphaQuality, effort: 4 })
                .toBuffer();

            /* Cab: és la millor qualitat que hi ha hagut (la primera
               que passa, perquè les es provenen de millor a pitjor). */
            if (buffer.length <= COVER_MAX) {
                return { buffer, quality, alphaQuality, size: buffer.length };
            }
        }
    }

    /* Cap combinació hi cap: es queda amb la de qualitat més baixa,
       que és la més petita de les que s'han provat. */
    const buffer = await sharp(source)
        .resize({ width: COVER_SIZE, height: COVER_SIZE, fit: 'cover' })
        .webp({ quality: QUALITATS[QUALITATS.length - 1], alphaQuality: 0, effort: 6 })
        .toBuffer();
    return { buffer, quality: 20, alphaQuality: 0, size: buffer.length };
}

/**
 * El LQIP: 16×16, esborrat i de com a màxim 250 bytes.
 *
 * L'alfa es codifica sempre amb qualitat zero: en un requadre de
 * 16 px cap que es vegi la diferència, i el canal alfa perdut era
 * el que feia alguns LQIP pesats.
 *
 * @param {string} source la portada publicada (150 px)
 * @returns {Promise<{buffer: Buffer, quality: number, size: number}>}
 */
async function encodeLqip(source) {
    for (const quality of [40, 32, 24, 16, 8]) {
        const buffer = await sharp(source)
            .resize({ width: LQIP_SIZE, height: LQIP_SIZE, fit: 'cover' })
            .blur(0.8)
            .webp({ quality, alphaQuality: 0, effort: 4 })
            .toBuffer();
        if (buffer.length <= LQIP_MAX) return { buffer, quality, size: buffer.length };
    }
    /* Cap qualitat hi cap: es fa amb desenfoque més fort, que
       comprimeix molt millor. */
    const buffer = await sharp(source)
        .resize({ width: LQIP_SIZE, height: LQIP_SIZE, fit: 'cover' })
        .blur(1.6)
        .webp({ quality: 10, alphaQuality: 0, effort: 6 })
        .toBuffer();
    return { buffer, quality: 10, size: buffer.length };
}

/* ================================================================
   La feina
   ================================================================ */

const images = imatges();
const seen = new Set();
const feines = [];

for (const rel of images) {
    const base = baseName(rel);
    if (seen.has(base)) continue;
    seen.add(base);

    const full = join(ROOT, rel);
    if (!existsSync(full) || statSync(full).size === 0) continue;
    feines.push({ rel, base, full });
}

/* Si un mateix nom base hi ha en dos formats, es queda el preferit. */
const feinesTriades = triaFonts(feines);

const totals = { portades: 0, lqip: 0, fora: 0, errors: 0, bytes: 0, lqipBytes: 0 };
const mides = [];
const midesLqip = [];

async function processa(job) {
    const cover = join(IMAGES, `${job.base}-150.webp`);
    const lqip = join(LQIP, `${job.base}.webp`);
    const input = await readSource(job.full);

    /* 1. La portada publicada. */
    const ferCover = FORCE || !existsSync(cover) || statSync(cover).size === 0;
    if (ferCover) {
        try {
            const { buffer, size } = await encodeCover(input);
            if (!DRY) writeFileSync(cover, buffer);
            totals.portades++;
            totals.bytes += size;
            mides.push(size);
        } catch (err) {
            totals.errors++;
            console.log(`  ! no s'ha pogut fer ${job.base}-150.webp: ${err.message}`);
        }
    }

    /* 2. El LQIP. */
    const ferLqip = FORCE || !existsSync(lqip) || statSync(lqip).size === 0;
    if (ferLqip) {
        try {
            /* La font és la portada publicada si hi és (ja és baixa
               resolució); si no, la portada sencera. */
            const source = existsSync(cover) ? cover : input;
            const { buffer, size } = await encodeLqip(source);
            if (!DRY) writeFileSync(lqip, buffer);
            totals.lqip++;
            totals.lqipBytes += size;
            midesLqip.push(size);
        } catch (err) {
            totals.errors++;
            console.log(`  ! no s'ha pogut fer lqip ${job.base}.webp: ${err.message}`);
        }
    }
}

/* Es processen deu a la vegada: `sharp` ja treballa en fils propis,
   i en cadena seria massa lent per a tres mil portades. */
const cua = feinesTriades.slice(0, LIMIT);
const CONCURRENCIA = 10;
let fetes = 0;

await Promise.all(
    Array.from({ length: CONCURRENCIA }, async () => {
        while (cua.length) {
            const job = cua.shift();
            await processa(job);
            fetes++;
            if (fetes % 250 === 0) console.log(`  ${fetes}/${cua.length + fetes}…`);
        }
    })
);

function resum(mides2, total) {
    if (!mides2.length) return 'cap';
    const ordenades = [...mides2].sort((a, b) => a - b);
    const suma = ordenades.reduce((a, b) => a + b, 0);
    return `mitj ${Math.round(suma / ordenades.length)} B, mín ${ordenades[0]} B, màx ${ordenades[ordenades.length - 1]} B`;
}

console.log(`[covers] ${images.length} imatges a la carpeta · ${feinesTriades.length} bases úniques`);
console.log(`[covers] ${totals.portades} portades noves · ${totals.lqip} lqip nous · ${totals.errors} errors`);
if (mides.length) {
    const dins = mides.filter((s) => s >= COVER_MIN && s <= COVER_MAX).length;
    console.log(`[covers] mida de les portades: ${resum(mides, totals.bytes)} · dins 7–12 KB: ${dins}/${mides.length}`);
}
if (midesLqip.length) {
    const dins = midesLqip.filter((s) => s <= LQIP_MAX).length;
    console.log(`[covers] mida dels lqip: ${resum(midesLqip, totals.lqipBytes)} · de 250 B o menys: ${dins}/${midesLqip.length}`);
}
if (DRY) console.log("[covers] --dry-run: no s'ha escrit res");
