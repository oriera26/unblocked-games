#!/usr/bin/env node
/**
 * make-icons.mjs · el logotip i les icones de la web, en la mida justa.
 *
 * Hi ha tres coses que es poden optimitzar:
 *
 *   1. **El logotip.** El PNG de la barra és de 631×163 (52 KB), però
 *      a la pantalla es veu amb 34 px d'alçada (28 al mòbil). Es
 *      genera un WebP de 320 px d'amplada, que és el doble dels que
 *      cal en una pantalla de retina, i es fa servir aquest. Un PNG
 *      de 52 KB per un logotip de 34 px era molt.
 *
 *   2. **Les icones de la PWA.** Els PNG de 1024, 512 i 256 px eren
 *      PNG de 32 bits, sense paleta, i ocupaven 656, 231 i 74 KB.
 *      Amb paleta i compressió al màxim es queden igual de boniques
 *      i ocupen una fracció.
 *
 *   3. **Les icones que no es fan servir.** `favicon.png` (894 KB),
 *      `icon-pla.png` (1,1 MB) i `icon.ico` (162 KB) no les usa res
 *      del lloc: són material de l'app d'escriptori i de la PWA. Es
 *      queden al repositori, però no es publiquen (ho fa la llista
 *      d'exclusions, `tools/make-remote-list.mjs`).
 *
 * Ús:
 *   node tools/make-icons.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = resolve(ROOT, 'assets', 'icons');

/* --- El logotip ---------------------------------------------------- */

/** L'amplada del WebP del logotip (el doble del que es veu). */
const LOGO_WIDTH = 320;

/**
 * El logotip en WebP, a la mida que es fa servir.
 *
 * @param {string} src
 * @returns {Promise<{out: string, before: number, after: number}>}
 */
async function logotip(src) {
    const out = src.replace(/\.png$/, '.webp');
    const before = fs.statSync(src).size;

    const buffer = await sharp(src)
        .resize({ width: LOGO_WIDTH })
        .webp({ quality: 92, alphaQuality: 100, effort: 6 })
        .toBuffer();

    fs.writeFileSync(out, buffer);
    return { out, before, after: buffer.length };
}

/* --- Les icones ---------------------------------------------------- */

/**
 * Les icones de la PWA, amb paleta i compressió al màxim.
 *
 * Són dibuixos plans (el logotip de l'app), on 256 colors es veuen
 * igual que 16 milions, i el fitxer es queda en una fracció.
 *
 * @param {string} src
 * @returns {Promise<{out: string, before: number, after: number}>}
 */
async function icona(src) {
    const out = src;
    const before = fs.statSync(src).size;

    const buffer = await sharp(src)
        .png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 })
        .toBuffer();

    /* No es deixa el fitxer més gran del que era. */
    if (buffer.length >= before) return { out, before, after: before };

    fs.writeFileSync(out, buffer);
    return { out, before, after: buffer.length };
}

/**
 * L'orbe: el fons blau desenfocat que flota al darrere de la pàgina.
 *
 * És un 400×400 amb canal alfa, i el dibuix és una bomba de color
 * difumada: no hi ha cap contorn, i per això es pot comprimir molt
 * sense que es noti. Abans ocupava 35 KB.
 *
 * @returns {Promise<{out: string, before: number, after: number}>}
 */
async function orbe() {
    const src = resolve(ROOT, 'assets', 'images', 'orb-blurred.webp');
    const out = src;
    const before = fs.statSync(src).size;

    const buffer = await sharp(src)
        .webp({ quality: 72, alphaQuality: 20, effort: 6 })
        .toBuffer();

    if (buffer.length >= before) return { out, before, after: before };

    /* S'escriu en un fitxer temporal i es renombra: el fitxer original
       pot estar obert (el navegador el té a la memòria cau, o el
       servidor local hi té un descriptor obert) i, en Windows, no es
       pot sobreescriure. */
    const tmp = `${src}.tmp`;
    fs.writeFileSync(tmp, buffer);
    for (let intent = 0; intent < 10; intent++) {
        try {
            fs.rmSync(src, { force: true });
            fs.renameSync(tmp, src);
            return { out, before, after: buffer.length };
        } catch {
            /* El fitxer és obert en un altre procés: s'espera una
               fracció de segon i es torna a provar. */
            await new Promise((r) => setTimeout(r, 250));
        }
    }
    /* Al final queda el fitxer nou a part, i s'avisa de què cal
       tancar per poder-lo posar al seu lloc. */
    console.warn(
        `  ! no s'ha pogut posar ${path.basename(src)} al seu lloc: ` +
        `tanca el servidor local i torna-ho a provar. El fitxer nou és ${path.basename(tmp)}`
    );
    return { out, before, after: before };
}

const LOGOS = ['icon-large-dark.png', 'icon-large-light.png'];
const ICONES = ['icon-256x256.png', 'icon-512x512.png', 'icon_1024x1024.png'];

let abans = 0;
let despres = 0;

for (const nom of LOGOS) {
    const src = resolve(ICONS, nom);
    if (!fs.existsSync(src)) continue;
    const r = await logotip(src);
    abans += r.before;
    despres += r.after;
    console.log(
        `  logotip  ${path.basename(r.out).padEnd(26)} ` +
        `${(r.before / 1024).toFixed(1).padStart(7)} KB → ${(r.after / 1024).toFixed(1).padStart(6)} KB`
    );
}

for (const nom of ICONES) {
    const src = resolve(ICONS, nom);
    if (!fs.existsSync(src)) continue;
    const r = await icona(src);
    abans += r.before;
    despres += r.after;
    console.log(
        `  icona    ${path.basename(r.out).padEnd(26)} ` +
        `${(r.before / 1024).toFixed(1).padStart(7)} KB → ${(r.after / 1024).toFixed(1).padStart(6)} KB`
    );
}

{
    const r = await orbe();
    abans += r.before;
    despres += r.after;
    console.log(
        `  orbe     ${path.basename(r.out).padEnd(26)} ` +
        `${(r.before / 1024).toFixed(1).padStart(7)} KB → ${(r.after / 1024).toFixed(1).padStart(6)} KB`
    );
}

console.log(
    `\n[icons] ${(abans / 1024).toFixed(1)} KB → ${(despres / 1024).toFixed(1)} KB ` +
    `(i el logotip en WebP: ${(abans / 1024).toFixed(1)} KB → ${(despres / 1024).toFixed(1)} KB)`
);
