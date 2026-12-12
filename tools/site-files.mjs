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
