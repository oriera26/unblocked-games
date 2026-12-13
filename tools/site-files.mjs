#!/usr/bin/env node
/**
 * site-files.mjs · què es publica al lloc i què no.
 *
 * El lloc publicat a GitHub Pages té un límit d'1 GB i el repositori en
 * té molt més. Els fitxers que no caben **no es perden**: continuen al
 * repositori i es serveixen des d'allà (o des d'una xarxa de
 * distribució de continguts).
 *
 * La llista del que no es publica és `tools/remote-files.txt`: una ruta
 * per línia, relativa a l'arrel del repositori. La genera
 * `tools/make-remote-list.mjs`.
 *
 * Aquest mòdul és el que comparteixen les dues eines que ho fan servir:
 * `tools/build-site.mjs` (copia el lloc) i `tools/check-site-size.mjs`
 * (nogens menys, en calcula la mida). Fer-ho amb una sola llista evita
 * que el que es comprova i el que es publica divergeixin.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Els fitxers de l'arrel que es publiquen (llista explícita). */
export const ROOT_FILES = [
    'index.html',
    'offline.html',
    'manifest.json',
    'service-worker.js',
    'version.json',
    'googlea299b6218e33ce08.html'
];

/**
 * Llegeix la llista del que no es publica.
 *
 * @returns {string[]} rutas relatives a l'arrel del repositori
 */
export function loadExclusions() {
    const fitxer = resolve(ROOT, 'tools/remote-files.txt');
    if (!fs.existsSync(fitxer)) return [];
    return fs
        .readFileSync(fitxer, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'))
        .map((l) => l.replace(/\\/g, '/').replace(/^\/+/, ''));
}

/**
 * El fitxer queda fora perquè el seu nom (o el d'una de les
 * carpetes que el contenen) és a la llista d'exclusions?
 *
 * @param {Set<string>} exclusions
 * @param {string} rel ruta relativa amb barres
 * @returns {boolean}
 */
function exclou(exclusions, rel) {
    if (exclusions.has(rel)) return true;
    const parts = rel.split('/');
    for (let i = 1; i < parts.length; i++) {
        if (exclusions.has(parts.slice(0, i).join('/'))) return true;
    }
    return false;
}

/**
 * Els fitxers que hi ha al repositori, és a dir, els versionats.
 *
 * Això no és un detall menor: al servidor de GitHub Pages hi ha el
 * que hi ha **al repositori**, i al repositori no hi ha els fitxers
 * que `.gitignore` deixa fora (els jocs de Poki que es queden al disc
 * per poder-hi jugar en local, per exemple). Si la mida es calcula
 * recorrent el disc, el compte local seria més gran que el real, i les
 * xifres que s'han publicat no correspondrien al que s'ha desplegat.
 *
 * Si el `git` no hi és (o el directori no és un repositori), es torna
 * a la cerca pel disc: és pitjor, però millor que no calcular res.
 *
 * @returns {string[]|null} null si no es pot saber
 */
export function trackedFiles() {
    try {
        const out = execFileSync('git', ['ls-files', '-z'], {
            cwd: ROOT,
            maxBuffer: 1024 * 1024 * 512,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore']
        });
        return out.split('\0').filter(Boolean).map((f) => f.split(path.sep).join('/'));
    } catch {
        return null;
    }
}

/**
 * Els fitxers que es publiquen, amb la mida de cada un.
 *
 * @param {string[]} exclusions
 * @returns {{rel: string, abs: string, size: number}[]}
 */
export function collectFiles(exclusions) {
    /* Una carpeta exclosa porta la barra final: tot el que hi ha a
       dins queda fora. */
    const carpetes = new Set(
        exclusions.filter((e) => e.endsWith('/')).map((e) => e.slice(0, -1))
    );
    const fitxers = new Set(exclusions.filter((e) => !e.endsWith('/')));

    const out = [];

    /* Els fitxers versionats: és el que hi haurà al repositori, i
       per tant el que es pot publicar. */
    const versionats = trackedFiles();

    if (versionats) {
        for (const rel of versionats) {
            const esAsset = rel.startsWith('assets/');
            if (!esAsset && !ROOT_FILES.includes(rel)) continue;
            if (esAsset) {
                if (exclou(fitxers, rel)) continue;
                /* Una carpeta exclosa (amb la barra final a la llista)
                   exclou tot el que hi ha a dins: cal mirar tots els
                   antecessors de la ruta, no només el nom del fitxer. */
                if (exclou(carpetes, rel)) continue;
            }
            const abs = resolve(ROOT, rel);
            let size;
            try {
                const st = fs.statSync(abs);
                if (!st.isFile()) continue;
                size = st.size;
            } catch {
                continue;
            }
            out.push({ rel, abs, size });
        }
        return out;
    }

    /* Sense `git`, es recorre el disc (com es feia abans). */
    const stack = [resolve(ROOT, 'assets')];
    while (stack.length) {
        const dir = stack.pop();
        for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
            const abs = path.join(dir, entrada.name);
            const rel = path.relative(ROOT, abs).split(path.sep).join('/');
            if (carpetes.has(rel)) continue;
            if (fitxers.has(rel)) continue;
            if (entrada.isDirectory()) stack.push(abs);
            else if (entrada.isFile()) {
                out.push({ rel, abs, size: fs.statSync(abs).size });
            }
        }
    }
    for (const rel of ROOT_FILES) {
        const abs = resolve(ROOT, rel);
        if (fs.existsSync(abs)) {
            out.push({ rel, abs, size: fs.statSync(abs).size });
        }
    }
    return out;
}

/** La mida total del que es publica. */
export function totalSize(files) {
    return files.reduce((a, f) => a + f.size, 0);
}

/** Els mateixos fitxers, agrupats per les dues primeres carpetes. */
export function byGroup(files) {
    const grups = new Map();
    for (const f of files) {
        const grup = f.rel.split('/').slice(0, 2).join('/');
        grups.set(grup, (grups.get(grup) || 0) + f.size);
    }
    return [...grups.entries()].sort((a, b) => b[1] - a[1]);
}
