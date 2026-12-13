#!/usr/bin/env node
/**
 * poki-mirror.mjs · baixa jocs de poki.com al repositori.
 *
 * Comanda:
 *   node tools/poki-mirror.mjs --list slugs.txt [--start N] [--count N]
 *                              [--jobs N] [--timeout N] [--skip-existing]
 *
 * Què fa, per cada joc:
 *   1. Llegeix la pàgina del joc a poki.com (HTTP) i en treu les dades:
 *      títol, portada i el vídeo de la miniatura.
 *   2. Obre la pàgina en un navegador i captura tota la xarxa que fa el
 *      motor del joc (`*.gdn.poki.com`).
 *   3. Baixa aquests fitxers al repositori: `assets/games/poki-<slug>/...`
 *      i en deixa els recursos que només apareixen als fitxers de dades.
 *   4. Converteix el vídeo de la miniatura en un WebM (per reproduir-lo en
 *      bucle) i en un WebP animat (per si el WebM no arxa), i els deixa a
 *      `assets/videos/poki/<slug>.webm` i `.webp`.
 *   5. Baixa la portada del joc i en fa les mides que usa el catàleg:
 *      `assets/images/poki-<slug>.webp` (la font, que no es publica),
 *      `assets/images/poki-<slug>-150.webp` (la que es veu a la targeta)
 *      i `assets/images/lqip/poki-<slug>.webp` (el *placeholder*).
 *   6. Escriu `assets/games/poki-<slug>/poki.json` amb les dades del joc.
 *
 * No comprova que el joc funcioni: només el baixa.
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdir, writeFile, readFile, readdir, stat, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/* Si no queda espai, s'atura en lloc de deixar el disc a zero. */
const MIN_FREE_MB = 700;

/* ============================================================
   Arguments
   ============================================================ */

function parseArgs(argv) {
    const out = {
        list: null,
        out: 'assets/games',
        videos: 'assets/videos/poki',
        images: 'assets/images',
        start: 0,
        count: Infinity,
        jobs: 2,
        timeout: 45,
        skipExisting: false,
        repair: false,
        http: false,
        port: 9500 + Math.floor(Math.random() * 400)
    };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--list') out.list = argv[++i];
        else if (a === '--out') out.out = argv[++i];
        else if (a === '--videos') out.videos = argv[++i];
        else if (a === '--images') out.images = argv[++i];
        else if (a === '--start') out.start = Number(argv[++i]);
        else if (a === '--count') out.count = Number(argv[++i]);
        else if (a === '--jobs') out.jobs = Number(argv[++i]);
        else if (a === '--timeout') out.timeout = Number(argv[++i]);
        else if (a === '--port') out.port = Number(argv[++i]);
        else if (a === '--skip-existing') out.skipExisting = true;
        else if (a === '--repair') out.repair = true;
        else if (a === '--http') out.http = true;
    }
    return out;
}

const ARGS = parseArgs(process.argv.slice(2));

if (!ARGS.list) {
    console.error('Falta --list <fitxer amb els slugs>');
    process.exit(1);
}

/* ============================================================
   Utilitats
   ============================================================ */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freeMb() {
    try {
        const out = spawnSync('powershell.exe', ['-NoProfile', '-Command', '(Get-PSDrive C).Free/1MB'], {
            encoding: 'utf8'
        });
        /* En català el separador decimal és la coma. */
        const n = Number(String(out.stdout).trim().replace(',', '.'));
        return Number.isFinite(n) ? Math.floor(n) : 999999;
    } catch {
        return 999999;
    }
}

async function saveFile(path, data) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
}

/** Escriu de manera atòmica: si dues baixades es creuen, el fitxer
 *  final sempre queda sencer (es renombra per damunt del que hi ha). */
async function saveFileAtomic(path, data) {
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.part-${process.pid}`;
    await writeFile(tmp, data);
    try {
        await rename(tmp, path);
    } catch {
        try {
            await rm(tmp, { force: true });
        } catch {
            /* res */
        }
        return false;
    }
    return true;
}

/* ============================================================
   Baixada HTTP
   ============================================================ */

async function fetchBuffer(url, headers = {}) {
    const res = await fetch(url, {
        headers: {
            'User-Agent': UA,
            'Accept-Language': 'en-US,en;q=0.9',
            ...headers
        },
        redirect: 'follow'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
}

/**
 * Baixa un fitxer sense compressió de transport.
 *
 * Els jocs d'Unity tenen fitxers `.br` i `.gz` que el CDN serveix
 * comprimits (amb `Content-Encoding: br`). Quan es desen al disc es
 * vol el contingut original, perquè el nostre servidor no pot enviar
 * la capçalera `Content-Encoding` que el motor d'Unity espera.
 *
 * @param {string} url
 * @param {object} headers
 * @returns {Promise<Buffer>}
 */
async function fetchBufferIdentity(url, headers = {}) {
    return fetchBuffer(url, { ...headers, 'Accept-Encoding': 'identity' });
}

async function fetchText(url, headers = {}) {
    return (await fetchBuffer(url, headers)).toString('utf8');
}

/* ============================================================
   Client CDP (Chromium DevTools Protocol)
   ============================================================ */

class Cdp {
    constructor(ws) {
        this.ws = ws;
        this.id = 0;
        this.pending = new Map();
        this.listeners = [];
        ws.addEventListener('message', (ev) => {
            const msg = JSON.parse(ev.data);
            if (msg.id && this.pending.has(msg.id)) {
                const p = this.pending.get(msg.id);
                this.pending.delete(msg.id);
                if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
                else p.resolve(msg.result);
                return;
            }
            for (const fn of this.listeners) fn(msg);
        });
    }

    send(method, params = {}, sessionId) {
        const id = ++this.id;
        const payload = { id, method, params };
        if (sessionId) payload.sessionId = sessionId;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            this.ws.send(JSON.stringify(payload));
            setTimeout(() => {
                if (this.pending.has(id)) {
                    this.pending.delete(id);
                    reject(new Error(`temps esgotat: ${method}`));
                }
            }, 120000);
        });
    }

    on(fn) {
        this.listeners.push(fn);
    }
}

async function startBrowser(port) {
    const profile = join(process.env.TEMP || 'C:/Users/Usuari/AppData/Local/Temp', `poki-mirror-${port}`);
    await mkdir(profile, { recursive: true });
    const edge = spawn(
        EDGE,
        [
            '--headless=new',
            `--remote-debugging-port=${port}`,
            `--user-data-dir=${profile}`,
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-extensions',
            '--window-size=1200,800',
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            'about:blank'
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    let info = null;
    for (let i = 0; i < 60; i++) {
        try {
            info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
            break;
        } catch {
            await sleep(500);
        }
    }
    if (!info) throw new Error('no s\'ha pogut arrencar el navegador');

    const ws = new WebSocket(info.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
        ws.addEventListener('open', res, { once: true });
        ws.addEventListener('error', rej, { once: true });
    });
    const cdp = new Cdp(ws);
    await cdp.send('Target.setDiscoverTargets', { discover: true });
    return { edge, cdp };
}

/* ============================================================
   Dades del joc (llegides de la pàgina de poki.com)
   ============================================================ */

/** Treu les comilles i les barres escapades del JSON emb埋. */
function plainify(html) {
    return html.replace(/\\"/g, '"').replace(/\\u002F/g, '/').replace(/\\\//g, '/');
}

/** Busca la coincidència més propera a una posició donada. */
function nearest(text, index, regex) {
    let best = null;
    let bestDist = Infinity;
    for (const m of text.matchAll(regex)) {
        const d = Math.abs(m.index - index);
        if (d < bestDist) {
            bestDist = d;
            best = m;
        }
    }
    return bestDist < 4000 ? best : null;
}

function parseMeta(html, slug) {
    const plain = plainify(html);
    const meta = {};

    const ogTitle = plain.match(/<meta[^>]+property="og:title"[^>]+content="([^"]{1,160})"/i);
    const htmlTitle = plain.match(/<title>([^<]{1,160})<\/title>/i);
    meta.title = (ogTitle?.[1] || htmlTitle?.[1] || slug)
        .replace(/\s*[-–|]\s*Play Online.*$/i, '')
        .replace(/\s*[-–|]\s*Poki.*$/i, '')
        .trim();

    const ogImage = plain.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);
    if (ogImage) meta.image = ogImage[1];
    else {
        const imgs = [...plain.matchAll(/"image":\{"path":"([^"]+)"/g)].map((m) => m[1]);
        const hit = imgs.find((p) => p.includes(slug)) || imgs[1];
        if (hit) meta.image = `https://img.poki-cdn.com/${hit}`;
    }

    /* El desenvolupador va just abans del títol del joc a les llistes. */
    const devByTitle = plain.match(
        new RegExp(`"developer":"([^"]{1,80})"[^}]{0,120}?"title":"${meta.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`)
    );
    const dev = plain.match(/"developer":"([^"]{1,80})"/);
    meta.developer = (devByTitle?.[1] || dev?.[1] || '').trim();

    /* El vídeo: el `animated_thumbnail` que és a prop del títol del joc. */
    const titleIdx = plain.indexOf(`"title":"${meta.title}"`);
    const thumb = nearest(
        plain,
        titleIdx >= 0 ? titleIdx : 0,
        /"animated_thumbnail":"([0-9a-f-]{36})/g
    );
    if (thumb) meta.thumbnail = thumb[1];
    else {
        const any = plain.match(/"animated_thumbnail":"([0-9a-f-]{36})/);
        if (any) meta.thumbnail = any[1];
    }

    const p4d = plain.match(/"pokifordevs_game_id":"([0-9a-f-]{36})"/);
    if (p4d) meta.p4d = p4d[1];

    /* La categoria de Poki: serveix per ordenar el joc dins del
       catàleg (esports, puzle, acció...). */
    const cat = plain.match(/"applicationSubCategory":"([^"]{1,60})"/);
    if (cat) meta.category = cat[1];

    return meta;
}

async function fetchPageMeta(slug) {
    const html = await fetchText(`https://poki.com/en/g/${slug}`, {
        Referer: 'https://poki.com/',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    });
    return parseMeta(html, slug);
}

/**
 * Descobreix l'adreça base del joc sense obrir el navegador.
 *
 * Poki posa el joc dins d'un requadre (`games.poki.com`) que, al seu
 * torn, enllaza amb l'adreça real del motor (`*.gdn.poki.com`). Amb les
 * dues pàgines es pot reconstruir l'adreça base i, per tant, baixar
 * els fitxers que falten sense tornar a arrencar el navegador.
 *
 * @param {string} slug
 * @returns {Promise<string|null>}
 */
async function resolveBaseUrl(slug) {
    try {
        const page = await fetchText(`https://poki.com/en/g/${slug}`, {
            Referer: 'https://poki.com/'
        });
        const plain = plainify(page);

        const file = plain.match(/"file":\{"content":"([^"]+)"/);
        if (!file) return null;

        let wrapper = file[1];
        if (wrapper.startsWith('//')) wrapper = `https:${wrapper}`;
        else if (wrapper.startsWith('/')) wrapper = `https://poki.com${wrapper}`;
        else if (!/^https?:\/\//i.test(wrapper)) return null;

        const url = new URL(wrapper);
        url.searchParams.set('site_id', '3');
        url.searchParams.set('iso_lang', 'en');
        url.searchParams.set('country', 'US');
        url.searchParams.set('poki_url', `https://poki.com/en/g/${slug}`);
        url.searchParams.set('hoist', 'yes');
        url.searchParams.set('device', 'desktop');

        const wrapperHtml = await fetchText(url.href, {
            Referer: 'https://poki.com/',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'sec-fetch-dest': 'iframe',
            'sec-fetch-mode': 'navigate',
            'sec-fetch-site': 'cross-site'
        });

        const gdn = plainify(wrapperHtml).match(
            /https?:\/\/[^\s"'<>]+\.gdn\.poki\.com\/[^\s"'<>]*index\.html/
        );
        if (!gdn) return null;

        const u = new URL(gdn[0]);
        return `${u.origin}${u.pathname.replace(/[^/]*$/, '')}`;
    } catch {
        return null;
    }
}

/* ============================================================
   Vídeo de la miniatura
   ============================================================ */

function runFfmpeg(args) {
    return spawnSync('ffmpeg', args, { encoding: 'utf8' });
}

/**
 * El CDN de Poki té el mateix vídeo en tres mides:
 *
 *   3x3  314x314   la millor qualitat que hi ha
 *   2x2  204x204   la del mig
 *   1x1   94x94    la pitjor
 *
 * Es descarguen les dues extremes: la millor és el vídeo que es
 * reprodueix a la targeta i la pitjor és la reserva, per si el primer
 * no es pot carregar.
 *
 * @param {string} thumbnail id del vídeo al CDN
 * @param {string} slug
 * @returns {Promise<{video: string, videoFallback: string|null,
 *                    videoLow: string|null, videoBytes: number}|null>}
 */
async function downloadVideo(thumbnail, slug) {
    if (!thumbnail) return null;

    /* Si el vídeo ja hi és, no es torna a baixar ni a convertir. */
    const dir = resolve(ROOT, ARGS.videos);
    const webm = join(dir, `${slug}.webm`);
    const low = join(dir, `${slug}-low.webm`);
    const webp = join(dir, `${slug}.webp`);
    if (existsSync(webm)) {
        return {
            video: `assets/videos/poki/${slug}.webm`,
            videoFallback: existsSync(webp) ? `assets/videos/poki/${slug}.webp` : null,
            videoLow: existsSync(low) ? `assets/videos/poki/${slug}-low.webm` : null,
            videoBytes: (await stat(webm)).size
        };
    }

    const best = `https://v.poki-cdn.com/${thumbnail}/thumbnail.3x3.vp9.mp4`;
    const worst = `https://v.poki-cdn.com/${thumbnail}/thumbnail.1x1.vp9.mp4`;
    const tmpBest = join(process.env.TEMP || 'C:/Users/Usuari/AppData/Local/Temp', `poki-${slug}.mp4`);
    const tmpWorst = join(process.env.TEMP || 'C:/Users/Usuari/AppData/Local/Temp', `poki-${slug}-low.mp4`);

    const rawBest = await fetchBuffer(best, { Referer: 'https://poki.com/' }).catch(() => null);
    if (!rawBest) return null;
    await saveFile(tmpBest, rawBest);

    await mkdir(dir, { recursive: true });

    /* El vídeo ja és VP9: es remuxeix (es canvia el contenidor, no
       s'encodinga) perquè la qualitat sigui exactament la del CDN. */
    let ok = false;
    const ff1 = runFfmpeg(['-y', '-loglevel', 'error', '-i', tmpBest, '-c', 'copy', webm]);
    ok = ff1.status === 0 && existsSync(webm);
    if (!ok) {
        const ff1b = runFfmpeg([
            '-y', '-loglevel', 'error', '-i', tmpBest,
            '-an', '-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0',
            '-deadline', 'realtime', '-cpu-used', '6', '-row-mt', '1',
            '-pix_fmt', 'yuv420p', webm
        ]);
        ok = ff1b.status === 0 && existsSync(webm);
    }

    /* La reserva: la pitjor qualitat del CDN. */
    let lowOk = false;
    const rawWorst = await fetchBuffer(worst, { Referer: 'https://poki.com/' }).catch(() => null);
    if (rawWorst) {
        await saveFile(tmpWorst, rawWorst);
        const ff2 = runFfmpeg(['-y', '-loglevel', 'error', '-i', tmpWorst, '-c', 'copy', low]);
        lowOk = ff2.status === 0 && existsSync(low);
        if (!lowOk) {
            const ff2b = runFfmpeg([
                '-y', '-loglevel', 'error', '-i', tmpWorst,
                '-an', '-c:v', 'libvpx-vp9', '-crf', '50', '-b:v', '0',
                '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1',
                '-pix_fmt', 'yuv420p', low
            ]);
            lowOk = ff2b.status === 0 && existsSync(low);
        }
    }

    /* WebP animat (qualitat mínima) com a reserva del vídeo. */
    if (ok && !existsSync(webp)) {
        const ff3 = runFfmpeg([
            '-y', '-loglevel', 'error', '-i', tmpBest,
            '-an', '-vf', 'scale=128:-2,fps=6',
            '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '65',
            '-loop', '0', '-preset', 'picture', webp
        ]);
        if (ff3.status !== 0 || !existsSync(webp)) {
            try {
                await (await import('node:fs/promises')).unlink(webp);
            } catch {
                /* res */
            }
        }
    }

    return {
        video: ok ? `assets/videos/poki/${slug}.webm` : null,
        videoFallback: existsSync(webp) ? `assets/videos/poki/${slug}.webp` : null,
        videoLow: lowOk ? `assets/videos/poki/${slug}-low.webm` : null,
        videoBytes: ok ? (await stat(webm)).size : 0
    };
}

/* ============================================================
   Portada
   ============================================================ */

async function downloadCover(image, slug) {
    if (!image) return null;

    /* Si ja hi és la portada (i les seves mides), no es torna a baixar. */
    const base = join(ARGS.images, `poki-${slug}`);
    const coverPath = resolve(ROOT, `${base}.webp`);
    if (existsSync(coverPath) && existsSync(resolve(ROOT, `${base}-150.webp`))) {
        return `assets/images/poki-${slug}.webp`;
    }

    const candidates = [image];
    const rawPath = image.match(/img\.poki-cdn\.com\/(?:cdn-cgi\/image\/[^/]+\/)?([0-9a-f-]+\/[^?]+)/i);
    if (rawPath) candidates.push(`https://img.poki-cdn.com/${rawPath[1]}`);

    let raw = null;
    for (const url of candidates) {
        try {
            raw = await fetchBuffer(url, { Referer: 'https://poki.com/' });
            break;
        } catch {
            /* prova el següent */
        }
    }
    if (!raw) return null;

    const tmp = join(process.env.TEMP || 'C:/Users/Usuari/AppData/Local/Temp', `poki-${slug}.img`);
    await saveFile(tmp, raw);

    const coverBase = join(ARGS.images, `poki-${slug}`);
    await mkdir(resolve(ROOT, ARGS.images, 'lqip'), { recursive: true });

    try {
        const img = sharp(tmp);
        /* La font: 400 px. No es publica: al lloc hi va la de 150. */
        await img.clone().resize(400, 400, { fit: 'cover', position: 'centre' }).webp({ quality: 82 })
            .toFile(resolve(ROOT, `${coverBase}.webp`));
        /* La versió publicada: 150 px (vegeu `tools/make-covers.mjs`,
           que és la que ajusta la qualitat a la franja de mida). */
        await img.clone().resize(150, 150, { fit: 'cover', position: 'centre' }).webp({ quality: 90 })
            .toFile(resolve(ROOT, `${coverBase}-150.webp`));
        /* El placeholder: 16×16, de com a màxim 250 B. */
        await img.clone().resize(16, 16, { fit: 'cover', position: 'centre' }).blur(0.8)
            .webp({ quality: 40, alphaQuality: 0 })
            .toFile(resolve(ROOT, ARGS.images, 'lqip', `poki-${slug}.webp`));
    } catch {
        return null;
    }

    return `assets/images/poki-${slug}.webp`;
}

/* ============================================================
   Captura del navegador
   ============================================================ */

async function openGamePage(cdp, slug) {
    const created = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const attached = await cdp.send('Target.attachToTarget', { targetId: created.targetId, flatten: true });
    const sessionId = attached.sessionId;

    const urls = new Set();
    let gameSeen = false;

    const listener = (msg) => {
        if (msg.sessionId !== sessionId) return;
        if (msg.method === 'Network.requestWillBeSent') {
            const url = msg.params.request.url;
            urls.add(url);
            if (/gdn\.poki\.com/.test(url)) gameSeen = true;
        }
    };
    cdp.on(listener);

    await cdp.send('Network.enable', {}, sessionId);
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Page.navigate', { url: `https://poki.com/en/g/${slug}` }, sessionId);

    /* Espera que el motor comenci a baixar i que la xarxa es quieti. */
    const deadline = Date.now() + ARGS.timeout * 1000;
    let lastUrl = Date.now();
    let lastCount = urls.size;
    while (Date.now() < deadline) {
        await sleep(700);
        if (urls.size !== lastCount) {
            lastCount = urls.size;
            lastUrl = Date.now();
        }
        if (gameSeen && Date.now() - lastUrl > 2500) break;
    }

    const meta = await cdp
        .send(
            'Runtime.evaluate',
            {
                expression: `(()=>{try{return JSON.stringify({
                    title: document.title,
                    html: document.documentElement.outerHTML.slice(0, 400000)
                })}catch(e){return '{}'}})()`,
                returnByValue: true
            },
            sessionId
        )
        .then((r) => JSON.parse(r.result?.value || '{}'))
        .catch(() => ({}));

    await cdp.send('Target.closeTarget', { targetId: created.targetId }).catch(() => {});
    cdp.listeners = cdp.listeners.filter((fn) => fn !== listener);

    return { urls: [...urls], html: meta.html || '', title: meta.title || '' };
}

/* ============================================================
   Camí local d'un fitxer
   ============================================================ */

/**
 * Converteix un segment de camí d'URL en un nom de fitxer local.
 *
 * Els jocs de Poki tenen noms amb espais (`Super MX - Last Season
 * v1.2.data`), que a l'URL van escapats (`%20`). Si es deixa el nom
 * escapat al disc, el servidor demana el nom desescapat i no el
 * troba: el joc no arrenca. Aquí es desescapa i, de pas, es canvien
 * els caràcters que Windows no permet en un nom de fitxer.
 *
 * @param {string} segment
 * @returns {string}
 */
function decodeSegment(segment) {
    let decoded;
    try {
        decoded = decodeURIComponent(segment);
    } catch {
        decoded = segment;
    }
    return decoded.replace(/[<>:"|?*\\]/g, '_').replace(/[. ]+$/, '') || '_';
}

/**
 * El camí local d'un recurs del joc, segons l'adreça base.
 *
 * @param {string} url
 * @param {string} baseUrl
 * @returns {string|null} ruta relativa, o null si no és del joc
 */
function urlToRel(url, baseUrl) {
    let u;
    let base;
    try {
        u = new URL(url);
        base = new URL(baseUrl);
    } catch {
        return null;
    }
    if (u.origin !== base.origin) return null;
    if (!u.pathname.startsWith(base.pathname)) return null;
    const rel = u.pathname.slice(base.pathname.length);
    const parts = rel.split('/').filter(Boolean).map(decodeSegment);
    if (!parts.length) return null;
    return parts.join('/');
}

/* ============================================================
   Fitxers del motor
   ============================================================ */

const SITE_HOSTS = [
    'poki.com',
    'a.poki-cdn.com',
    'v.poki-cdn.com',
    'img.poki-cdn.com',
    'game-cdn.poki.com',
    'cdn-cgi',
    't.poki.io',
    'api.poki.com',
    'auth.poki.com',
    'accounts.poki.com'
];

function isSiteHost(host) {
    return SITE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

function pickGameFiles(urls) {
    const files = new Map();
    for (const url of urls) {
        let u;
        try {
            u = new URL(url);
        } catch {
            continue;
        }
        const isGdn = /(^|\.)gdn\.poki\.com$/i.test(u.hostname);
        if (!isGdn && isSiteHost(u.hostname)) continue;

        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length < 2) continue;

        if (!isGdn && !/\.[a-z0-9]{2,5}$/i.test(parts[parts.length - 1])) continue;

        /* En els jocs servits des de gdn, el camí local és el que hi ha
           després de la versió: /<versió>/<camí>. */
        const raw = isGdn ? parts.slice(1).join('/') : parts.join('/');
        if (!raw || raw.endsWith('/')) continue;
        /* El nom es desescapa: el servidor demana el nom real. */
        const rel = raw.split('/').map(decodeSegment).join('/');
        files.set(rel, url);
    }
    return files;
}

/** Els fitxers de dades enllacen tots els recursos del joc. */
const ASSET_PATH = /["'`]([a-zA-Z0-9_\-/.]{2,180}\.(?:webp|png|jpg|jpeg|ogg|mp3|wav|json|xml|bin|atlas|woff2?|js|mjs|css|wasm|dat|data|m4a))["'`]/g;

/** Les referències que apareixen a l'HTML (scripts, imatges, fulls). */
const HTML_REF = /(?:src|href)\s*=\s*["']([^"']{2,220})["']/gi;

/** Els fitxers de text que poden enllçar recursos. */
const TEXT_FILE = /\.(html|js|mjs|json|css)$/i;

/**
 * Els recursos que es busquen a mà: hi ha motors que els carregaran
 * sense que el codi els enllaci amb el nom sencer (per exemple, un
 * `data.json` que el joc llegeix i construeix les adreces).
 */
const PROBE_FILES = [
    'data.json',
    'data.js',
    'game.json',
    'game.js',
    'options.js',
    'c3runtime.js',
    'main.js',
    'index.js',
    'style.css',
    'styles.css',
    'manifest.json',
    'appmanifest.json',
    'sw.js',
    'assets/data.json',
    'assets/asset-manifest.json',
    'Build/game.json',
    'build/game.json'
];

/**
 * Treu les referències a recursos d'un text (HTML, JS, JSON, CSS).
 *
 * @param {string} text
 * @returns {string[]}
 */
function extractRefs(text) {
    const refs = new Set();
    /* Molts index.html de Poki escapen les barres amb `\\/`. */
    const plain = plainify(text);
    for (const m of plain.matchAll(ASSET_PATH)) refs.add(m[1]);
    for (const m of plain.matchAll(HTML_REF)) refs.add(m[1]);
    return [...refs];
}

/**
 * Resol una referència relativa o absoluta dins de l'adreça del joc.
 *
 * @param {string} raw
 * @param {string} referer  adreça del fitxer que enllça el recurs
 * @param {string} baseUrl
 * @returns {string|null} adreça absoluta del recurs
 */
function resolveRef(raw, referer, baseUrl) {
    if (!raw) return null;
    if (raw.includes('${') || raw.includes('{{')) return null;
    if (/^(mailto:|tel:|data:|javascript:|#)/i.test(raw)) return null;
    if (raw.startsWith('//')) return null;

    let abs;
    try {
        abs = new URL(raw, referer);
    } catch {
        return null;
    }
    if (abs.protocol !== 'https:' && abs.protocol !== 'http:') return null;
    if (!urlToRel(abs.href, baseUrl)) return null;
    return abs.href;
}

/* ============================================================
   Baixada sense navegador
   ============================================================ */

/**
 * Baixa un joc sencer sense obrir el navegador.
 *
 * El navegador era la via original per veure què demanava el motor,
 * però obrir sis exemplars alhora deixava la màquina sense memòria i
 * la captura fallava. Ara es resol tot per HTTP:
 *
 *   1. Es busca l'adreça del joc (`*.gdn.poki.com`) a través de la
 *      pàgina de Poki i del requadre intermedi.
 *   2. Es baixa `index.html` i, a partir d'ell, tots els fitxers que
 *      enllacen (i els dels fitxers de text, que enllacen altres).
 *   3. Es proven els noms habituals dels motors, per si el codi els
 *      construeix en temps d'execució.
 *
 * @param {string} slug
 * @returns {Promise<object>}
 */
async function mirrorGameHttp(slug) {
    const dirName = `poki-${slug}`;
    const dir = resolve(ROOT, ARGS.out, dirName);
    const manifestPath = join(dir, 'poki.json');

    let meta = {};
    try {
        meta = await fetchPageMeta(slug);
    } catch {
        /* es queda sense dades; el títol sortirà del slug */
    }

    const baseUrl = await resolveBaseUrl(slug);
    if (!baseUrl) return { slug, error: "no s'ha pogut trobar l'adreça del joc" };

    let bytes = 0;
    let failed = 0;
    const saved = [];
    const queue = [{ rel: 'index.html', url: `${baseUrl}index.html` }];
    const seen = new Set();

    const download = async (rel, url) => {
        const dest = join(dir, rel);
        if (existsSync(dest)) {
            bytes += (await stat(dest)).size;
            saved.push(rel);
            return { ok: true, data: null, existed: true };
        }
        try {
            const data = await fetchBuffer(url, {
                Referer: 'https://games.poki.com/',
                'sec-fetch-dest': 'script',
                'sec-fetch-mode': 'no-cors',
                'sec-fetch-site': 'cross-site'
            });
            await saveFileAtomic(dest, data);
            bytes += data.length;
            saved.push(rel);
            return { ok: true, data };
        } catch {
            failed++;
            return { ok: false };
        }
    };

    while (queue.length) {
        const item = queue.shift();
        if (seen.has(item.rel)) continue;
        seen.add(item.rel);

        const res = await download(item.rel, item.url);
        if (!res.ok) {
            if (item.rel === 'index.html') {
                return { slug, error: "no s'ha pogut baixar index.html" };
            }
            continue;
        }

        /* Els fitxers de text poden enllçar altres recursos. */
        if (TEXT_FILE.test(item.rel)) {
            let text;
            try {
                text = existsSync(join(dir, item.rel))
                    ? await readFile(join(dir, item.rel), 'utf8')
                    : res.data.toString('utf8');
            } catch {
                text = (res.data || Buffer.alloc(0)).toString('utf8');
            }
            for (const raw of extractRefs(text)) {
                const abs = resolveRef(raw, item.url, baseUrl);
                if (!abs) continue;
                const rel = urlToRel(abs, baseUrl);
                if (!rel || seen.has(rel)) continue;
                queue.push({ rel, url: abs });
            }
        }
    }

    /* Els noms que el codi pot construir sol (per exemple, `data.json`
       dins d'un directori de joc). Aquí un 404 no és un error: és el
       resultat normal de preguntar per un fitxer que no hi és. */
    for (const probe of PROBE_FILES) {
        if (seen.has(probe)) continue;
        const url = `${baseUrl}${probe}`;
        try {
            const data = await fetchBuffer(url, {
                Referer: 'https://games.poki.com/',
                'sec-fetch-dest': 'script',
                'sec-fetch-mode': 'no-cors',
                'sec-fetch-site': 'cross-site'
            });
            await saveFileAtomic(join(dir, probe), data);
            bytes += data.length;
            saved.push(probe);
            seen.add(probe);
        } catch {
            /* no hi és: res */
        }
    }

    if (!saved.includes('index.html')) {
        return { slug, error: 'falta index.html' };
    }

    /* El carregador de Poki (el que arrenca el motor) ha de ser local:
       si el joc el demana a `game-cdn.poki.com` no es pot jugar des del
       nostre domini. */
    await localizeLoaders(dir, baseUrl, saved);

    /* Els service workers del joc es deixen inactius. */
    await neutralizeServiceWorkers(dir, saved);

    /* La portada del joc ha de ser la que es publica, i la pàgina ha
       de tenir la icona del lloc. */
    await patchGamePage(dir);

    /* Vídeo i portada. */
    const vid = await downloadVideo(meta.thumbnail, slug);
    const cover = await downloadCover(meta.image, slug);

    const manifest = {
        slug,
        title: meta.title || slug,
        developer: meta.developer || '',
        category: meta.category || '',
        source: `https://poki.com/en/g/${slug}`,
        gameUrl: `assets/games/${dirName}/index.html`,
        baseUrl,
        cover,
        coverUrl: meta.image || null,
        thumbnail: meta.thumbnail || null,
        video: vid?.video || null,
        videoFallback: vid?.videoFallback || null,
        videoLow: vid?.videoLow || null,
        files: [...new Set(saved)],
        bytes,
        failed,
        mirroredAt: new Date().toISOString()
    };

    await saveFile(manifestPath, JSON.stringify(manifest, null, 2));
    return { slug, files: saved.length, bytes, failed, video: !!vid?.video, cover: !!cover };
}

/**
 * Desactiva els service workers que tingui el joc.
 *
 * Els jocs de Poki en porten un de propi (per jugar fora de línia).
 * Si es queda registrat, el navegador el posa al davant del nostre
 * service worker i el joc deixa de rebre les capçaleres d'aïllament
 * (COOP/COEP) que necessiten alguns motors. Així que es deixa el
 * registre però sense fer res.
 *
 * @param {string} dir
 * @param {string[]} saved
 */
async function neutralizeServiceWorkers(dir, saved) {
    for (const rel of saved) {
        if (!/\.(js|mjs|html)$/i.test(rel)) continue;
        const path = join(dir, rel);
        let text;
        try {
            text = await readFile(path, 'utf8');
        } catch {
            continue;
        }
        if (!text.includes('serviceWorker.register')) continue;

        const fixed = text.replace(
            /navigator\s*\.\s*serviceWorker\s*\.\s*register/g,
            'Promise.resolve'
        );
        if (fixed !== text) await saveFile(path, fixed);
    }
}

/**
 * Retocs de la pàgina del joc perquè funcioni al nostre domini.
 *
 * - La portada (`config.thumbnail`) ha de ser la que es publica: el
 *   carregador de Poki la fa servir per pintar la pantalla de càrrega,
 *   i al path original (la portada de 400 px) no hi ha res al lloc
 *   publicat (allà només hi ha la de 150 px i el LQIP): la petició
 *   donava 404.
 * - La icona del lloc: sense `<link rel="icon">`, el navegador demana
 *   `/favicon.ico` a l'arrel de cada joc i reb un 404. La icona ha de
 *   ser la de 32 px (`assets/icons/icon_32x32.png`): la `favicon.png` és
 *   massa gran i no es publica.
 *
 * @param {string} dir
 * @returns {Promise<boolean>} s'ha canviat alguna cosa?
 */
async function patchGamePage(dir) {
    const indexPath = join(dir, 'index.html');
    let html;
    try {
        html = await readFile(indexPath, 'utf8');
    } catch {
        return false;
    }

    const abans = html;

    html = html.replace(
        /thumbnail:\s*(['"])(\.\.\/\.\.\/images\/poki-[^'"]+)\.webp\1/g,
        (m, comilla, path) => `thumbnail: ${comilla}${path}-150.webp${comilla}`
    );

    if (!/rel=["']icon["']/i.test(html) && /<head[^>]*>/i.test(html)) {
        html = html.replace(
            /<head([^>]*)>/i,
            '<head$1>\n\t<link rel="icon" type="image/png" sizes="32x32" ' +
                'href="../../icons/icon_32x32.png">'
        );
    }

    if (html === abans) return false;
    await saveFile(indexPath, html);
    return true;
}

/**
 * Descarrega els carregadors auxiliaris que necessita `master-loader.js`.
 *
 * El carregador principal tria `unity.js`, `unity-2020.js` o
 * `unity-beta.js` i els carrega des del mateix director del CDN. Quan el
 * carregador principal es localitza, també calen aquests fitxer al costat
 * perquè el joc pugui arrencar sense connexió.
 *
 * @param {string} dir
 * @param {string} sourceBase
 * @returns {Promise<{ files: string[], bytes: number }>}
 */
async function localizeLoaderDependencies(dir, sourceBase) {
    const loaderPath = join(dir, 'loaders', 'master-loader.js');
    if (!existsSync(loaderPath)) return { files: [], bytes: 0 };

    let text;
    try {
        text = await readFile(loaderPath, 'utf8');
    } catch {
        return { files: [], bytes: 0 };
    }

    const dependencies = [
        ...new Set(
            [...text.matchAll(/["']((?:unity|unity-2020|unity-beta)\.js)["']/g)].map((m) => m[1])
        )
    ];
    const files = [];
    let bytes = 0;

    for (const dependency of dependencies) {
        const rel = `loaders/${dependency}`;
        const dest = join(dir, 'loaders', dependency);
        if (!existsSync(dest)) {
            try {
                const data = await fetchBuffer(new URL(dependency, sourceBase).href, {
                    Referer: 'https://poki.com/'
                });
                await saveFileAtomic(dest, data);
                bytes += data.length;
            } catch {
                continue;
            }
        }
        files.push(rel);
    }

    return { files, bytes };
}

/**
 * Desplaça el carregador de Poki al joc local.
 *
 * Els jocs de Poki carreguen `master-loader.js` des del CDN. Si el
 * joc es serveix des del nostre domini, el navegador el pot demanar
 * (és un script extern), però és millor tenir-lo al mateix directori:
 * així el joc no depèn de cap servidor extern i funciona fora de línia.
 *
 * @param {string} dir
 * @param {string} baseUrl
 * @param {string[]} saved
 */
async function localizeLoaders(dir, baseUrl, saved) {
    const indexPath = join(dir, 'index.html');
    let html;
    try {
        html = await readFile(indexPath, 'utf8');
    } catch {
        return;
    }

    const refs = [...html.matchAll(/<script[^>]+src\s*=\s*["']([^"']+)["'][^>]*>/gi)].map((m) => m[1]);
    const external = refs.filter((src) => /^https?:/i.test(src) && !src.startsWith(baseUrl));
    if (!external.length) return;

    for (const src of external) {
        /* Només els carregadors de Poki: la resta (analítica, xarxes
           socials) no calen i no s'han de carregar. */
        if (!/game-cdn\.poki\.com|poki\.com\/loaders/i.test(src)) continue;

        const name = decodeSegment(src.split('/').filter(Boolean).pop() || 'loader.js');
        const rel = `loaders/${name}`;
        const dest = join(dir, rel);

        if (!existsSync(dest)) {
            try {
                const data = await fetchBuffer(src, { Referer: 'https://poki.com/' });
                await saveFileAtomic(dest, data);
            } catch {
                continue;
            }
        }

        const dependencies = await localizeLoaderDependencies(dir, new URL('.', src).href);
        saved.push(...dependencies.files);

        html = html.split(src).join(rel);
        saved.push(rel);
    }

    await saveFile(indexPath, html);
}

/**
 * Recull tots els recursos que enllacen els fitxers de text del joc.
 *
 * El navegador només baixa el que es veu a la pantalla de càrrega; però
 * el codi del joc enllena textures, sons i mòduls que es demanen més
 * tard. Sense això, la partida es quedaria sense imatges quan es jugui.
 *
 * Es revisen tots els fitxers de text del joc (no només el
 * `data.json`), i es torna a mirar els fitxers de text que apareguin
 * com a referència, perquè n'hi ha que enllacen altres.
 *
 * @param {string} dir      carpeta local del joc
 * @param {string} baseUrl  adreça base del joc a Poki
 * @returns {Promise<Map<string,string>>} ruta local -> adreça
 */
async function collectDataAssets(dir, baseUrl) {
    const extra = new Map();
    const queue = [];

    const seed = [];
    const walk = async (current) => {
        for (const entry of await readdir(current, { withFileTypes: true })) {
            const full = join(current, entry.name);
            if (entry.isDirectory()) await walk(full);
            else if (TEXT_FILE.test(entry.name) && entry.name !== 'poki.json') seed.push(full);
        }
    };
    await walk(dir);
    queue.push(...seed);

    const seen = new Set();
    while (queue.length) {
        const full = queue.shift();
        if (seen.has(full)) continue;
        seen.add(full);

        let text;
        try {
            text = await readFile(full, 'utf8');
        } catch {
            continue;
        }

        const refs = new Set();
        const plain = plainify(text);
        for (const m of plain.matchAll(ASSET_PATH)) refs.add(m[1]);
        for (const m of plain.matchAll(HTML_REF)) refs.add(m[1]);

        /* Els motors com Phaser i CreateJS construeixen les rutes des de
           la pàgina del joc, encara que el text estigui dins `js/`. Per als
           CSS, en canvi, la ruta sí que és relativa al mateix CSS. */
        const localRel = full.slice(dir.length + 1).replace(/\\/g, '/');
        const referer = /\.css$/i.test(localRel)
            ? `${baseUrl}${localRel}`
            : `${baseUrl}index.html`;

        for (const raw of refs) {
            if (!raw) continue;
            if (raw.includes('${') || raw.includes('{{')) continue;
            if (raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('data:')) continue;
            if (raw.startsWith('//')) continue;

            const abs = resolveRef(raw, referer, baseUrl);
            if (!abs) continue;
            const rel = urlToRel(abs, baseUrl);
            if (!rel) continue;
            if (existsSync(join(dir, rel))) continue;
            if (extra.has(rel)) continue;

            extra.set(rel, abs);
            if (/\.(json|js|mjs)$/i.test(rel)) queue.push(join(dir, rel));
        }
    }

    return extra;
}

/* ============================================================
   Builds d'Unity
   ============================================================ */

/**
 * Els noms dels fitxers de la build d'un joc d'Unity.
 *
 * Els jocs d'Unity de Poki tenen la build dins d'una carpeta `Build/`:
 * el codi WebAssembly, les dades del joc i el framework. Aquests noms
 * no suren enllacats a l'HTML, sinó que són dins de la configuració de
 * la pàgina (`window.config.metadata`) o dins del JSON de la build:
 *
 *   - Unity 2020+: `window.config.metadata` amb `loader_filename`,
 *     `data_filename`, `framework_filename` i `code_filename`.
 *   - Unity 2019: `window.config.unityWebglBuildUrl` apunta al JSON de
 *     la build, que al seu torn enllça la resta de fitxers.
 *
 * @param {string} dir      carpeta local del joc
 * @param {string} baseUrl  adreça base del joc a Poki
 * @returns {Promise<{ files: Map<string,string>, json: string|null }>}
 *           ruta local -> adreça, i el JSON de la build si n'hi ha
 */
async function collectUnityBuild(dir, baseUrl) {
    const files = new Map();
    let html;
    try {
        html = plainify(await readFile(join(dir, 'index.html'), 'utf8'));
    } catch {
        return { files, json: null };
    }

    /* Unity 2020+: els quatre noms són al `metadata` de la pàgina. */
    const metaMatch = html.match(/"metadata"\s*:\s*(\{[^{}]*\})/);
    if (metaMatch) {
        try {
            const meta = JSON.parse(metaMatch[1]);
            for (const key of [
                'loader_filename',
                'data_filename',
                'framework_filename',
                'code_filename'
            ]) {
                if (!meta[key]) continue;
                files.set(`Build/${meta[key]}`, `${baseUrl}Build/${meta[key]}`);
            }
        } catch {
            /* la configuració pot estar mal formada: s'ignora */
        }
    }

    /* Unity 2019: el JSON de la build enllça la resta de fitxers. */
    const buildUrl = html.match(/unityWebglBuildUrl\s*:\s*['"]([^'"]+\.json)['"]/);
    if (!buildUrl) return { files, json: null };

    const jsonRel = plainify(buildUrl[1]).replace(/^\.\//, '');
    files.set(jsonRel, new URL(jsonRel, baseUrl).href);
    return { files, json: jsonRel };
}

/**
 * Descarrega la build d'Unity d'un joc.
 *
 * Els fitxers es demanen sense compressió de transport (`Accept-Encoding:
 * identity`): el CDN de Poki els comprimeix al vol i el navegador els
 * descomprimeix automàticament. En el nostre servidor, en canvi, no
 * hi ha cap capçalera `Content-Encoding`, així que al disc hi ha de
 * quedar el contingut tal qual el veu el navegador.
 *
 * @param {string} dir      carpeta local del joc
 * @param {string} baseUrl  adreça base del joc a Poki
 * @returns {Promise<{ files: string[], bytes: number, failed: number }>}
 */
async function mirrorUnityBuild(dir, baseUrl) {
    const { files, json: jsonRel } = await collectUnityBuild(dir, baseUrl);
    const saved = [];
    let bytes = 0;
    let failed = 0;

    const download = async (rel, url) => {
        const dest = join(dir, rel);
        if (existsSync(dest)) return true;
        try {
            const data = await fetchBufferIdentity(url, {
                Referer: 'https://games.poki.com/',
                'sec-fetch-dest': 'script',
                'sec-fetch-mode': 'no-cors',
                'sec-fetch-site': 'cross-site'
            });
            await saveFileAtomic(dest, data);
            bytes += data.length;
            saved.push(rel);
            return true;
        } catch {
            failed++;
            return false;
        }
    };

    /* Primer el JSON de la build: enllça la resta de fitxers. */
    if (jsonRel) {
        const url = files.get(jsonRel);
        if (url) await download(jsonRel, url);

        let config = null;
        try {
            config = JSON.parse(await readFile(join(dir, jsonRel), 'utf8'));
        } catch {
            config = null;
        }

        if (config) {
            const folder = jsonRel.includes('/')
                ? jsonRel.slice(0, jsonRel.lastIndexOf('/'))
                : '';
            for (const key of [
                'dataUrl',
                'wasmCodeUrl',
                'wasmFrameworkUrl',
                'codeUrl',
                'frameworkUrl',
                'loaderUrl'
            ]) {
                const name = config[key];
                if (!name) continue;
                const rel = folder ? `${folder}/${name}` : name;
                if (files.has(rel)) continue;
                files.set(rel, new URL(rel, baseUrl).href);
            }
        }
    }

    for (const [rel, url] of files) {
        const free = await freeMb();
        if (free < MIN_FREE_MB) {
            console.log(`[poki] ATURAT (Unity): només queden ${free} MB lliures`);
            break;
        }
        await download(rel, url);
    }

    return { files: saved, bytes, failed };
}

/* ============================================================
   Un joc sencer
   ============================================================ */

/**
 * Repara un joc ja baixat.
 *
 * Es torna a mirar tots els fitxers de text del joc i es tornen a
 * baixar els recursos que hi falten. També hi posa la portada i el
 * vídeo si no hi eren.
 *
 * @param {string} slug
 * @returns {Promise<object>}
 */
async function repairGame(slug) {
    const dirName = `poki-${slug}`;
    const dir = resolve(ROOT, ARGS.out, dirName);
    const manifestPath = join(dir, 'poki.json');
    if (!existsSync(manifestPath)) return { slug, error: 'no hi ha manifest' };

    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    let baseUrl = manifest.baseUrl;
    if (!baseUrl) {
        baseUrl = await resolveBaseUrl(slug);
        if (!baseUrl) return { slug, error: 'no s\'ha pogut trobar l\'adreça del joc' };
        manifest.baseUrl = baseUrl;
    }

    let bytes = 0;
    let failed = 0;
    let added = 0;

    const download = async (rel, url) => {
        const dest = join(dir, rel);
        if (existsSync(dest)) return true;
        try {
            const data = await fetchBuffer(url, {
                Referer: 'https://games.poki.com/',
                'sec-fetch-dest': 'script',
                'sec-fetch-mode': 'no-cors',
                'sec-fetch-site': 'cross-site'
            });
            await saveFileAtomic(dest, data);
            bytes += data.length;
            added++;
            return true;
        } catch {
            failed++;
            return false;
        }
    };

    /* 1. Els recursos que falten. */
    const extra = new Map();
    for (let round = 0; round < 12; round++) {
        const discovered = await collectDataAssets(dir, baseUrl);
        let found = 0;
        for (const [rel, url] of discovered) {
            if (extra.has(rel)) continue;
            extra.set(rel, url);
            found++;
            await download(rel, url);
        }
        if (!found) break;
    }

    /* Els carregadors de Unity també han de quedar al costat del principal. */
    const loaderDependencies = await localizeLoaderDependencies(
        dir,
        'https://game-cdn.poki.com/loaders/v3/'
    );
    bytes += loaderDependencies.bytes;

    /* 1b. La build d'Unity (codi, dades i framework) viu a `Build/`. */
    const unity = await mirrorUnityBuild(dir, baseUrl);
    bytes += unity.bytes;
    failed += unity.failed;
    added += unity.files.length;

    /* 2. La portada i el vídeo, si no hi eren. */
    let meta = {};
    try {
        meta = await fetchPageMeta(slug);
    } catch {
        /* es queda amb el que hi ha */
    }

    if (!manifest.cover || !existsSync(resolve(ROOT, manifest.cover))) {
        const cover = await downloadCover(meta.image || manifest.coverUrl, slug);
        if (cover) {
            manifest.cover = cover;
            manifest.coverUrl = meta.image || null;
        }
    }

    if (!manifest.video || !existsSync(resolve(ROOT, manifest.video))) {
        const vid = await downloadVideo(meta.thumbnail || manifest.thumbnail, slug);
        if (vid?.video) {
            manifest.video = vid.video;
            manifest.videoFallback = vid.videoFallback || null;
            manifest.videoLow = vid.videoLow || null;
            manifest.thumbnail = meta.thumbnail || manifest.thumbnail || null;
        }
    }

    /* La portada del joc ha de ser la que es publica, i la pàgina ha
       de tenir la icona del lloc. */
    await patchGamePage(dir);

    manifest.files = [
        ...new Set([
            ...(manifest.files || []),
            ...extra.keys(),
            ...unity.files,
            ...loaderDependencies.files
        ])
    ];
    manifest.bytes = (manifest.bytes || 0) + bytes;
    manifest.failed = failed;
    manifest.repairedAt = new Date().toISOString();

    await saveFile(manifestPath, JSON.stringify(manifest, null, 2));

    return { slug, added, failed, bytes };
}

async function mirrorGame(cdp, slug) {
    const dirName = `poki-${slug}`;
    const dir = resolve(ROOT, ARGS.out, dirName);
    const manifestPath = join(dir, 'poki.json');

    if (ARGS.repair) {
        return repairGame(slug);
    }

    if (ARGS.skipExisting && existsSync(manifestPath)) {
        return { slug, skipped: true };
    }

    /* Sense navegador: tot es resol per HTTP (molt més lleu). */
    if (ARGS.http) {
        return mirrorGameHttp(slug);
    }

    /* 1. Dades del joc (HTTP; és ràpid i no necessita navegador). */
    let meta = {};
    try {
        meta = await fetchPageMeta(slug);
    } catch {
        /* es provarà amb el quees doni el navegador */
    }

    /* 2. Els fitxers del motor (navegador). */
    const { urls, html, title } = await openGamePage(cdp, slug);
    if (!meta.title || meta.title === slug) {
        const fromBrowser = parseMeta(html, slug);
        meta = { ...fromBrowser, ...meta, title: meta.title && meta.title !== slug ? meta.title : fromBrowser.title || title };
    }

    const files = pickGameFiles(urls);
    if (!files.size) {
        /* El navegador no ha capturat res (no hi ha memòria, o el joc
           no carrega en mode headless): es fa la via HTTP. */
        return mirrorGameHttp(slug);
    }

    /* L'adreça base: la del mateix index.html del joc. */
    let baseUrl = null;
    const indexUrl = files.get('index.html');
    if (indexUrl) {
        const u = new URL(indexUrl);
        baseUrl = `${u.origin}${u.pathname.replace(/[^/]*$/, '')}`;
    }

    let bytes = 0;
    let failed = 0;
    const saved = [];

    const download = async (rel, url) => {
        const dest = join(dir, rel);
        if (existsSync(dest)) {
            bytes += (await stat(dest)).size;
            saved.push(rel);
            return true;
        }
        try {
            const data = await fetchBuffer(url, {
                Referer: 'https://games.poki.com/',
                'sec-fetch-dest': 'script',
                'sec-fetch-mode': 'no-cors',
                'sec-fetch-site': 'cross-site'
            });
            await saveFileAtomic(dest, data);
            bytes += data.length;
            saved.push(rel);
            return true;
        } catch {
            failed++;
            return false;
        }
    };

    for (const [rel, url] of files) await download(rel, url);

    /* Els recursos que només apareixen als fitxers de dades. */
    if (baseUrl) {
        const extra = await collectDataAssets(dir, baseUrl);
        for (const [rel, url] of extra) await download(rel, url);
    }

    if (!saved.includes('index.html')) {
        return { slug, error: 'falta index.html' };
    }

    /* 3. Vídeo i portada. */
    const vid = await downloadVideo(meta.thumbnail, slug);
    const cover = await downloadCover(meta.image, slug);

    const manifest = {
        slug,
        title: meta.title,
        developer: meta.developer || '',
        category: meta.category || '',
        source: `https://poki.com/en/g/${slug}`,
        gameUrl: `assets/games/${dirName}/index.html`,
        baseUrl,
        cover,
        coverUrl: meta.image || null,
        thumbnail: meta.thumbnail || null,
        video: vid?.video || null,
        videoFallback: vid?.videoFallback || null,
        videoLow: vid?.videoLow || null,
        files: saved,
        bytes,
        failed,
        mirroredAt: new Date().toISOString()
    };
    await saveFile(manifestPath, JSON.stringify(manifest, null, 2));

    return {
        slug,
        title: manifest.title,
        files: saved.length,
        bytes,
        failed,
        video: Boolean(manifest.video),
        cover: Boolean(cover)
    };
}

/* ============================================================
   Bucle
   ============================================================ */

async function main() {
    const raw = await readFile(resolve(ARGS.list), 'utf8');
    const slugs = raw
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith('#'));
    const selected = slugs.slice(ARGS.start, ARGS.start + ARGS.count);
    console.log(`[poki] ${selected.length} jocs (de ${slugs.length})${ARGS.repair ? ' · mode reparació' : ''}`);

    /* En mode reparació no cal navegador: es tornen a mirar els fitxers
       que ja hi ha i es tornen a baixar els que falten. */
    let edge = null;
    let cdp = null;
    if (!ARGS.repair && !ARGS.http) {
        const browser = await startBrowser(ARGS.port);
        edge = browser.edge;
        cdp = browser.cdp;
    }

    const queue = [...selected];
    const results = [];
    let done = 0;
    let stopped = false;

    async function worker() {
        while (queue.length && !stopped) {
            const slug = queue.shift();
            if (!slug) return;
            done++;

            const free = await freeMb();
            if (free < MIN_FREE_MB) {
                console.log(`[poki] ATURAT: només queden ${free} MB lliures`);
                stopped = true;
                return;
            }

            try {
                const r = await mirrorGame(cdp, slug);
                results.push(r);
                if (r.skipped) console.log(`[${done}/${selected.length}] ${slug}: ja hi era`);
                else if (r.error) console.log(`[${done}/${selected.length}] ${slug}: ERROR ${r.error}`);
                else if (ARGS.repair) {
                    console.log(
                        `[${done}/${selected.length}] ${slug}: +${r.added} fitxers, ${(r.bytes / 1048576).toFixed(1)} MB` +
                            `${r.failed ? `, ${r.failed} fallides` : ''}`
                    );
                } else {
                    console.log(
                        `[${done}/${selected.length}] ${slug}: ${r.files} fitxers, ${(r.bytes / 1048576).toFixed(1)} MB` +
                            `${r.video ? ', vídeo' : ''}${r.cover ? ', portada' : ''}${r.failed ? `, ${r.failed} fallides` : ''}`
                    );
                }
            } catch (err) {
                results.push({ slug, error: err.message });
                console.log(`[${done}/${selected.length}] ${slug}: ERROR ${String(err.message).slice(0, 120)}`);
            }
        }
    }

    const workers = [];
    for (let i = 0; i < Math.max(1, ARGS.jobs); i++) workers.push(worker());
    await Promise.all(workers);

    const ok = results.filter((r) => !r.error && !r.skipped);
    console.log(`[poki] fet: ${ok.length}, errors: ${results.filter((r) => r.error).length}`);
    console.log(`[poki] total baixat: ${(ok.reduce((s, r) => s + (r.bytes || 0), 0) / 1048576).toFixed(1)} MB`);

    edge?.kill();
    process.exit(0);
}

main().catch((err) => {
    console.error('[poki] error:', err);
    process.exit(1);
});
