#!/usr/bin/env node
/**
 * poki-video-quality.mjs · puja la qualitat dels vídeos de Poki.
 *
 * Els vídeos que hi ha a `assets/videos/poki/` es van baixar en una
 * sola mida (192x192, 15 fps) per estalviar espai. Al CDN de Poki el
 * mateix vídeo hi és en tres: 3x3 (314x314, la millor), 2x2 (204x204)
 * i 1x1 (94x94, la pitjor).
 *
 * Aquest eina torna a baixar el vídeo en la millor qualitat possible i
 * deixa també la pitjor com a reserva:
 *
 *   assets/videos/poki/<slug>.webm      la millor (el que es reprodueix)
 *   assets/videos/poki/<slug>-low.webm  la pitjor (la reserva)
 *
 * El remuxeig no fa cap encoding: el fitxer del CDN ja és VP9, només
 * se'n canvia el contenidor de MP4 a WebM. La qualitat és, doncs,
 * exactament la del CDN.
 *
 * Ús:
 *   node tools/poki-video-quality.mjs            # només el que falta
 *   node tools/poki-video-quality.mjs --force    # ho torna a fer tot
 *   node tools/poki-video-quality.mjs --limit 20 # proves
 */

import { readdirSync, readFileSync, statSync, existsSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname, '..');
const GAMES_DIR = join(ROOT, 'assets/games');
const VIDEOS_DIR = join(ROOT, 'assets/videos/poki');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const LIMIT = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : Infinity;
const CONCURRENCY = args.includes('--jobs') ? Number(args[args.indexOf('--jobs') + 1]) : 5;

/** Els vídeos que ja tenen les dues qualitats no es tornen a tocar. */
function alreadyDone(slug) {
    if (FORCE) return false;
    const low = join(VIDEOS_DIR, `${slug}-low.webm`);
    return existsSync(low) && statSync(low).size > 0;
}

/** Els slugs amb vídeo al catàleg i el seu id al CDN. */
function collectJobs() {
    const jobs = [];
    for (const dir of readdirSync(GAMES_DIR, { withFileTypes: true })) {
        if (!dir.isDirectory() || !dir.name.startsWith('poki-')) continue;
        const slug = dir.name.slice('poki-'.length);
        const manifest = join(GAMES_DIR, dir.name, 'poki.json');
        if (!existsSync(manifest)) continue;
        let data;
        try {
            data = JSON.parse(readFileSync(manifest, 'utf8'));
        } catch {
            continue;
        }
        if (!data.thumbnail) continue;
        if (!existsSync(join(VIDEOS_DIR, `${slug}.webm`))) continue;
        if (alreadyDone(slug)) continue;
        jobs.push({ slug, thumbnail: data.thumbnail });
    }
    return jobs.slice(0, LIMIT);
}

async function fetchBuffer(url) {
    const res = await fetch(url, {
        headers: { 'User-Agent': UA, Referer: 'https://poki.com/' },
        redirect: 'follow'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
}

/**
 * Descarrega el vídeo del CDN i el deixa en WebM.
 *
 * @param {string} thumbnail id del vídeo
 * @param {string} variant `3x3` (millor) o `1x1` (pitjor)
 * @param {string} dest on s'escriu el `.webm`
 */
async function fetchVariant(thumbnail, variant, dest) {
    const url = `https://v.poki-cdn.com/${thumbnail}/thumbnail.${variant}.vp9.mp4`;
    const tmp = join(tmpdir(), `poki-q-${variant}-${Date.now()}-${Number(process.hrtime.bigint() % 100000n)}.mp4`);
    try {
        const raw = await fetchBuffer(url);
        writeFileSync(tmp, raw);
        const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-c', 'copy', dest], {
            encoding: 'utf8'
        });
        if (ff.status !== 0 || !existsSync(dest)) {
            throw new Error(`ffmpeg: ${(ff.stderr || '').trim().split('\n').pop() || 'error'}`);
        }
        return statSync(dest).size;
    } finally {
        try {
            unlinkSync(tmp);
        } catch {
            /* res */
        }
    }
}

async function runJob(job) {
    const high = join(VIDEOS_DIR, `${job.slug}.webm`);
    const low = join(VIDEOS_DIR, `${job.slug}-low.webm`);
    try {
        const highBytes = await fetchVariant(job.thumbnail, '3x3', high);
        const lowBytes = await fetchVariant(job.thumbnail, '1x1', low);
        return { ok: true, slug: job.slug, highBytes, lowBytes };
    } catch (e) {
        return { ok: false, slug: job.slug, error: e.message };
    }
}

async function pool(items, size, worker) {
    let next = 0;
    const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
        while (next < items.length) {
            const item = items[next++];
            const result = await worker(item);
            process.stdout.write(
                result.ok
                    ? `  ${result.slug}: ${(result.highBytes / 1024).toFixed(0)}K + ${(result.lowBytes / 1024).toFixed(0)}K\n`
                    : `  ${result.slug}: ERROR ${result.error}\n`
            );
        }
    });
    await Promise.all(runners);
}

const jobs = collectJobs();
console.log(`[vídeos] ${jobs.length} per actualitzar (de ${readdirSync(VIDEOS_DIR).filter((f) => f.endsWith('.webm') && !f.includes('-low.')).length} al catàleg)`);
if (jobs.length === 0) process.exit(0);

let done = 0;
let failed = 0;
let highTotal = 0;
let lowTotal = 0;
await pool(jobs, CONCURRENCY, async (job) => {
    const r = await runJob(job);
    done++;
    if (r.ok) {
        highTotal += r.highBytes;
        lowTotal += r.lowBytes;
    } else {
        failed++;
    }
    if (done % 25 === 0 || done === jobs.length) {
        console.log(`  [${done}/${jobs.length}] alta ${(highTotal / 1048576).toFixed(0)} MB · baixa ${(lowTotal / 1048576).toFixed(0)} MB · fallits ${failed}`);
    }
    return r;
});

console.log(`[vídeos] fet: ${done - failed}, fallits: ${failed}`);
console.log(`[vídeos] espi nou: ${((highTotal + lowTotal) / 1048576).toFixed(0)} MB`);
