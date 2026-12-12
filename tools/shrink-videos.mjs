#!/usr/bin/env node
/**
 * shrink-videos.mjs · encunya els vídeos de les targetes.
 *
 * Els vídeos de `assets/videos/poki/` són les miniatures animades que
 * es veuen al passar el cursor per una targeta. originals eren de
 * 314x314, 6 segons i **50 fps**: per a una previsualització petita
 * això és molt més del necessari, i ells soles sumaven 1 GB al
 * repositori (i el doble d'això al paquet de GitHub Pages, que té un
 * límit d'1 GB).
 *
 * Aquest script els reencoda a 15 fps amb VP9. La qualitat pràcticament
 * no hi canvia (SSIM > 0,98 respecte de l'original, mesurant sobre les
 * mateixes imatges): el que es perd és el moviment intermedi, que en una
 * previsualització en bucle de 314 píxels no es veu.
 *
 * També esborra les versions `-low.webm`: eren la reserva per a
 * connexions lentes, i amb el vídeo petit ja no cal (el codi de
 * `assets/js/ui.js` tampoc les busca).
 *
 * ⚠️  Aquesta eina **destructiva**: esborra fitxers i substitueix els
 * originals. Per defecte no fa res: només diu quanta estalvaria. Per
 * tocar els fitxers cal demanar-ho explícitament:
 *
 *   node tools/shrink-videos.mjs                      # només mesura
 *   node tools/shrink-videos.mjs --executa            # reencoda
 *   node tools/shrink-videos.mjs --esborra-reserva    # esborra els -low
 *
 * La decisió actual del producte és **conservar els originals de 50 fps**:
 * els vídeos no es publiquen al lloc web (es serveixen des del
 * repositori), així que no ocupen espai del lloc i, per tant, no cal
 * reencodar-los. Aquesta eina es queda per si algun dia es volgués
 * reduir la mida del repositori.
 *
 * Ús: node tools/shrink-videos.mjs [--executa] [--esborra-reserva] [--jobs N]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'assets', 'videos', 'poki');

const args = process.argv.slice(2);
/* Per defecte no es toca res: cal `--executa` per reencodar i
   `--esborra-reserva` per esborrar els `-low.webm`. */
const executa = args.includes('--executa');
const esborraReserva = args.includes('--esborra-reserva');
const jobsArg = args.indexOf('--jobs');
const JOBS = jobsArg >= 0 ? Number(args[jobsArg + 1]) : Math.max(1, Math.min(6, os.cpus().length - 1));

/** Fotogrames per segon del vídeo reencodat. */
const FPS = 15;
/** Taxa de bits del vídeo reencodat. */
const BITRATE = '120k';

/** Reencoda un fitxer i el substitueix si el resultat és més petit. */
async function shrink(file) {
    const tmp = `${file}.shrunk.webm`;
    try {
        await run(
            'ffmpeg',
            [
                '-hide_banner', '-loglevel', 'error', '-y',
                '-i', file,
                '-vf', `fps=${FPS}`,
                '-c:v', 'libvpx-vp9',
                '-b:v', BITRATE,
                '-deadline', 'good',
                '-cpu-used', '4',
                '-row-mt', '1',
                '-an',
                tmp
            ],
            { maxBuffer: 1024 * 1024 * 16 }
        );

        const before = fs.statSync(file).size;
        const after = fs.statSync(tmp).size;
        if (after === 0 || after >= before) {
            fs.unlinkSync(tmp);
            return { file, before, after: before, changed: false };
        }
        if (!executa) fs.unlinkSync(tmp);
        else fs.renameSync(tmp, file);
        return { file, before, after, changed: true };
    } catch (err) {
        try { fs.unlinkSync(tmp); } catch { /* ja no hi és */ }
        return { file, error: err.message };
    }
}

if (!fs.existsSync(DIR)) {
    console.error(`No hi ha la carpeta ${DIR}`);
    process.exit(1);
}

const all = fs.readdirSync(DIR).filter((n) => n.endsWith('.webm'));
const lows = all.filter((n) => n.endsWith('-low.webm'));
const highs = all.filter((n) => !n.endsWith('-low.webm'));

console.log(`Vídeos: ${highs.length} alts i ${lows.length} de reserva`);
let lowBytes = 0;
for (const n of lows) lowBytes += fs.statSync(path.join(DIR, n)).size;
console.log(`Els de reserva sumen ${(lowBytes / 1048576).toFixed(1)} MB`);

let done = 0;
let before = 0;
let after = 0;
let errors = 0;
const started = Date.now();

/** Treu els fitxers de la cua, en paral·lel, i en reporta el progrés. */
async function worker() {
    for (;;) {
        const name = highs.shift();
        if (!name) return;
        const res = await shrink(path.join(DIR, name));
        done++;
        if (res.error) {
            errors++;
            console.error(`  ! ${name}: ${res.error}`);
        } else {
            before += res.before;
            after += res.after;
        }
        if (done % 50 === 0 || done === highs.length + 0) {
            const mins = ((Date.now() - started) / 60000).toFixed(1);
            console.log(
                `  ${done}/${highs.length + 0} · ${(before / 1048576).toFixed(0)} MB → ${(after / 1048576).toFixed(0)} MB · ${mins} min`
            );
        }
    }
}

await Promise.all(Array.from({ length: JOBS }, () => worker()));

if (esborraReserva && lows.length) {
    for (const n of lows) fs.unlinkSync(path.join(DIR, n));
    console.log(`Esborrats ${lows.length} vídeos de reserva (-low.webm)`);
} else if (esborraReserva) {
    console.log('No hi ha vídeos de reserva per esborrar.');
}

if (!executa) {
    console.log('\n(Resum només: no s\'ha tocat cap fitxer. Per fer-ho, cal --executa.)');
}

console.log(`\nAlts: ${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(1)} MB`);
console.log(`Estalvi total: ${((before - after + lowBytes) / 1048576).toFixed(1)} MB`);
if (errors) console.log(`Errors: ${errors}`);
