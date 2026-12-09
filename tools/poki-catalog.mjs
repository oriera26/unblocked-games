#!/usr/bin/env node
/**
 * poki-catalog.mjs · posa els jocs de Poki al catàleg.
 *
 * Què fa:
 *   1. Llegeix els manifests `poki.json` de cada carpeta de joc de Poki
 *      (el que ha baixat `poki-mirror.mjs`).
 *   2. Per cada joc de Poki, mira si el catàleg ja té un joc amb el
 *      mateix nom. Si el té, el substitueix: el joc passa a ser la
 *      còpia local de Poki, amb la portada de Poki i el seu vídeo.
 *   3. Els jocs de Poki que no són al catàleg s'hi afegeixen al capdamunt
 *      (després dels jocs de la casa), amb la portada, el vídeo i la
 *      categoria deduïda del títol.
 *   4. Marca alguns jocs com a «destacats»: ocupen 2x2 a la graella.
 *
 * El fitxer `assets/js/gameList.js` es torna a escriure sencer, però
 * conservant el mateix format i l'ordre de les entrades que ja hi havia.
 * Els jocs del paquet UGS no es toquen: són un mòdul apart
 * (`gameList-ugs.js`) i aquí només s'hi enganxa la seva llista.
 *
 * Ús:
 *   node tools/poki-catalog.mjs [--dry-run] [--featured-every N]
 */

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIST_FILE = join(ROOT, 'assets', 'js', 'gameList.js');
const GAMES_DIR = join(ROOT, 'assets', 'games');

/* Els jocs del paquet UGS viuen en un mòdul apart: el generador no
   els toca, només cal saber quanta n'hi ha perquè el recompte del
   capçal del fitxer sigui correcte. */
const { GAMES_UGS } = await import(new URL('../assets/js/gameList-ugs.js', import.meta.url).href);
const UGS_COUNT = GAMES_UGS.length;

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const FEATURED_EVERY = Number((args.find((a) => a.startsWith('--featured-every')) || '').split('=')[1]) || 7;

/* ============================================================
   El catàleg
   ============================================================ */

/** Les entrades són una línia cadascuna: `{ name: "...", url: "..." }`. */
function parseGameList(src) {
    const games = [];
    const lines = src.split('\n');
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const start = line.indexOf('{');
        if (start < 0 || !/name\s*:/.test(line)) continue;
        const end = line.lastIndexOf('}');
        if (end < start) continue;

        const body = line.slice(start + 1, end);
        const game = {};
        for (const m of body.matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*"([^"]*)"/g)) {
            game[m[1]] = m[2];
        }
        /* Els indicadors (`featured: true`) no són textos: es llegeixen
           a part, que si no es perdrien en cada escriptura. */
        for (const m of body.matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*true\b/g)) {
            game[m[1]] = true;
        }
        if (game.name) {
            game.__line = i;
            games.push(game);
        }
    }
    return games;
}

/** Escriu l'entrada amb el mateix ordre de claus que fa servir el fitxer. */
const FIELD_ORDER = ['name', 'url', 'image', 'type', 'offline', 'hero', 'descKey', 'credit', 'tab', 'coi', 'direct', 'video', 'featured'];

function formatGame(game) {
    const parts = [];
    for (const key of FIELD_ORDER) {
        const value = game[key];
        if (value === undefined || value === null || value === '' || value === false) continue;
        if (key === 'offline' || key === 'hero' || key === 'tab' || key === 'coi' || key === 'featured') {
            parts.push(`${key}: true`);
        } else {
            parts.push(`${key}: "${String(value).replace(/"/g, '\\"')}"`);
        }
    }
    return `    { ${parts.join(', ')} }`;
}

/* ============================================================
   Els jocs de Poki
   ============================================================ */

async function readManifests() {
    if (!existsSync(GAMES_DIR)) return [];
    const dirs = await readdir(GAMES_DIR, { withFileTypes: true });
    const manifests = [];

    for (const dir of dirs) {
        if (!dir.isDirectory() || !dir.name.startsWith('poki-')) continue;
        const file = join(GAMES_DIR, dir.name, 'poki.json');
        if (!existsSync(file)) continue;
        try {
            const data = JSON.parse(await readFile(file, 'utf8'));
            if (!data.title) continue;
            manifests.push(data);
        } catch {
            /* manifest trencat: es deixa passar */
        }
    }

    return manifests;
}

/**
 * El vídeo de miniatura del joc, si n'hi ha un de bo.
 *
 * Hi ha jocs que el mirror de Poki va deixar amb un fitxer de 0 bytes
 * (la descàrrega es va tallar a mitges). Un vídeo buit es veu com un
 * requadre negre al fer passar el cursor per la targeta, així que no es
 * posa al catàleg: la targeta es queda amb la portada.
 *
 * @param {string} slug
 * @param {object} manifest
 * @returns {string|null}
 */
function videoFor(slug, manifest) {
    if (!manifest.video) return null;
    const rel = `assets/videos/poki/${slug}.webm`;
    const full = join(ROOT, rel);
    try {
        if (statSync(full).size === 0) return null;
    } catch {
        return null;
    }
    return rel;
}

/* ============================================================
   Categories
   ============================================================ */

const SPORTS = [
    'football', 'soccer', 'basketball', 'penalty', 'golf', 'boxing', 'racing', 'drift', 'skate',
    'surf', 'ski', 'bike', 'tennis', 'volley', 'goal', 'league', 'world cup', 'sports', 'dart',
    'pool', 'billiard', 'bowling', 'archery', 'hockey', 'baseball', 'moto', 'truck', 'flight',
    'plane', 'boat', 'race', 'champion', 'cup', 'match', 'team', 'player', 'jump rope', 'athlet',
    'karate', 'taekwondo', 'judo', 'cricket', 'rugby', 'handball', 'curling', 'trophy', 'goal'
];

const PUZZLE = [
    'puzzle', '2048', 'sudoku', 'maze', 'bubble', 'block', 'merge', 'tile', 'words', 'trivia',
    'quiz', 'mahjong', 'tetris', 'escape room', 'memory', 'match', 'pair', 'find', 'hidden',
    'logic', 'number', 'word', 'crossword', 'spot', 'color', 'stack', 'drop', 'sort', 'paint',
    'dress up', 'makeover', 'clicker', 'idle', 'tycoon', 'kitchen', 'cooking', 'fashion',
    'makeup', 'decor', 'design', 'diy', 'craft', 'draw', 'coloring'
];

const ACTION = [
    'action', 'shooter', 'zombie', 'ninja', 'sword', 'stickman', 'battle', 'fight', 'war',
    'run', 'dodge', 'tower', 'parkour', 'flappy', 'sniper', 'survivor', 'hunter', 'assassin',
    'samurai', 'knight', 'hero', 'robot', 'monster', 'dragon', 'alien', 'ghost', 'horror',
    'rope', 'rope', 'escape', 'car', 'bike', 'plane', 'truck', 'tank', 'jetpack', 'grapple',
    'stick', 'slap', 'punch', 'boxing', 'wrestling', 'sumo', 'karate'
];

const RETRO = ['retro', 'classic', 'arcade', '8-bit', 'pixel', 'nes', 'snes', 'genesis', 'sega', 'nintendo'];

/** Dedueix la categoria del catàleg a partir del títol i del gènere de Poki. */
function guessType(title, category = '') {
    const text = `${title} ${category}`.toLowerCase();

    if (RETRO.some((k) => text.includes(k))) return 'retro';
    if (SPORTS.some((k) => text.includes(k))) return 'esports';
    if (PUZZLE.some((k) => text.includes(k))) return 'puzle';
    if (ACTION.some((k) => text.includes(k))) return 'accio';
    return 'altres';
}

/* ============================================================
   Coincidència de noms
   ============================================================ */

function normalize(name) {
    return String(name)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

/* ============================================================
   Feina
   ============================================================ */

async function main() {
    const src = await readFile(LIST_FILE, 'utf8');
    const games = parseGameList(src);
    const manifests = await readManifests();

    console.log(`[catàleg] ${games.length} entrades · ${manifests.length} jocs de Poki al disc`);

    /* 1. Substitució dels jocs que ja hi eren. */
    const byName = new Map();
    for (const game of games) {
        const key = normalize(game.name);
        if (!byName.has(key)) byName.set(key, []);
        byName.get(key).push(game);
    }

    let replaced = 0;
    let added = 0;
    let skipped = 0;
    const used = new Set();
    const fresh = [];

    for (const manifest of manifests) {
        const slug = manifest.slug;
        const key = normalize(manifest.title);
        const candidates = byName.get(key) || [];

        const url = `poki-${slug}/index.html`;
        const image = `assets/images/poki-${slug}.webp`;
        const video = videoFor(slug, manifest);
        const type = guessType(manifest.title, manifest.category || '');

        /* Sense portada no hi ha targeta: la portada és el que fa
           reconèixer el joc a la graella. */
        if (!existsSync(join(ROOT, 'assets', 'images', `poki-${slug}.webp`))) {
            skipped++;
            continue;
        }

        const target = candidates.find((g) => !used.has(g));
        if (target) {
            used.add(target);
            target.url = url;
            target.image = image;
            /* La categoria no es toca: la del catàleg ja està triada a
               mà i el joc no canvia de gènere per ser el de Poki. */
            /* El joc és local: no cal obrir-lo en una pestanya nova ni
               tractar-lo com un recurs d'un altre domini. */
            delete target.tab;
            delete target.coi;
            delete target.direct;
            /* Si el vídeo ja no hi és (o era de 0 bytes), la referència
               vella s'ha de treure: al catàleg no hi podem deixar un
               vídeo que el servidor no servirà. */
            if (video) target.video = video;
            else delete target.video;
            replaced++;
            continue;
        }

        fresh.push({ name: manifest.title, url, image, type, video, manifest });
    }

    /* 2. Els jocs nous, al capdamunt (després dels jocs de la casa). */
    let inserted = 0;
    const decorated = fresh.map((game) => {
        inserted++;
        return game;
    });

    /* Els jocs de la casa (hero) es queden al principi; els de Poki
       venen just després, i la resta del catàleg al final. */
    const head = [];
    const rest = [];
    let heroSeen = 0;
    for (const game of games) {
        if (game.hero) {
            head.push(game);
            heroSeen++;
        } else {
            rest.push(game);
        }
    }
    /* Els dos primers (ulaFootball i Neon Arena) són els jocs de la casa;
       Escape Road 3 va immediatament després. */
    const firstRest = rest.splice(0, Math.max(0, 3 - heroSeen));

    const merged = [...head, ...firstRest, ...decorated, ...rest];

    /* 2b. Les targetes 2x2.
       Es reparteixen entre els jocs de Poki, sempre al mateix lloc:
       així la graella es veu igual passi el que passi amb les baixades.
       Els jocs de la casa (que tenen card pròpia) queden com eren. */
    let counter = 0;
    for (const game of merged) {
        if (!game.url || !game.url.startsWith('poki-')) continue;
        counter++;
        if (counter === 1 || counter % FEATURED_EVERY === 0) game.featured = true;
        else delete game.featured;
    }

    /* 3. El fitxer. */
    const header = src.slice(0, src.indexOf('export const GAMES = ['));
    const body = merged.map(formatGame).join(',\n');
    /* El capçal commentat diu quants jocs hi ha: s'actualitza. */
    const headerFixed = header.replace(/\*\s+\d+\s+jocs\./, `*  ${merged.length + UGS_COUNT} jocs.`);
    /* Els jocs del paquet UGS són un mòdul apart (`gameList-ugs.js`):
       aquí només hi ha els de Poki i els de la casa, i al final s'hi
       enganxa el ...GAMES_UGS. Si no, es perdrien. */
    const out = `${headerFixed}export const GAMES = [\n${body},\n    ...GAMES_UGS,\n];\n`;

    console.log(`[catàleg] ${replaced} substituïts · ${added + decorated.length} de Poki nous · ${skipped} sense portada · ${merged.length} entrades en total (més ${UGS_COUNT} del paquet UGS)`);

    if (DRY) {
        console.log('[catàleg] --dry-run: no s\'ha escrit res');
        console.log(merged.slice(0, 12).map(formatGame).join('\n'));
        return;
    }

    await writeFile(LIST_FILE, out, 'utf8');
    console.log('[catàleg] escrit:', LIST_FILE);
}

main().catch((err) => {
    console.error('[catàleg] error:', err);
    process.exit(1);
});
