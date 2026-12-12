/* make-remote-list.mjs · genera `assets/js/remote-assets.js`.
 *
 * Els jocs grans que es publiquen al lloc fan pesar l'artefacte de
 * GitHub Pages (el límit és 1 GB de dades descomprimides). Els jocs
 * autònoms (cap fitxer germà) es poden servir des del mateix
 * repositori, amb `raw.githubusercontent.com`, que els deixa amb CORS
 * obert i sense ocupar espai al lloc publicat.
 *
 * Un joc és «autònom» quan el seu HTML no enllaça cap fitxer que
 * també vis al repositori: aleshores es pot carregar sol, sense que
 * cap germà hagi de pujar al lloc publicat al seu costat.
 *
 * Els jocs amb germans (Unity, jocs amb fitxers de dades) es queden al
 * lloc: el germà sortiria amb `text/plain` i el navegador el
 * bloquejaria per MIME estricte.
 *
 * Ús: node tools/make-remote-list.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MB = 1048576;

/** A partir d'aquest pes, el joc es serveix des del repositori. */
const MIN_SIZE = 2 * MB;

/** On viu el codi del lloc publicat. */
const REPO_OWNER = 'oriera26';
const REPO_NAME = 'unblocked-games';
const REPO_BRANCH = 'main';

const tracked = execFileSync('git', ['ls-files', '-z', 'assets/games'], { maxBuffer: 1e9 })
    .toString().split('\0').filter(Boolean);

const sizeOf = new Map();
for (const f of tracked) {
    try { const st = fs.statSync(f); if (st.isFile()) sizeOf.set(f, st.size); } catch { /* */ }
}

/* Les referències relatives que poden tirar d'un germà del repo. */
const REL = [
    /["'`]([^"'`\s]*\.(?:js|mjs|wasm|data|json|png|jpg|webp|ogg|wav|mp3|m4a|glb|bundle|unityweb|txt|css|html))["'`]/gi,
    /\b(?:fetch|importScripts|new Worker)\s*\(\s*["'`]([^"'`\s]+)["'`]/gi,
    /\bsrc\s*=\s*["'`]([^"'`]+)["'`]/gi,
    /\bhref\s*=\s*["'`]([^"'`]+)["'`]/gi
];

function siblingsOf(file) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
    const deps = new Set();
    for (const re of REL) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text)) !== null) {
            const p = m[1];
            if (!p) continue;
            if (/^(https?:)?\/\//i.test(p)) continue;
            if (/^(data:|blob:|#|mailto:|javascript:)/i.test(p)) continue;
            if (p.startsWith('/')) continue;
            deps.add(p.split(/[?#]/)[0]);
        }
    }
    const dir = path.posix.dirname(file);
    return [...deps].filter((d) => sizeOf.has(path.posix.normalize(path.posix.join(dir, d))));
}

const remote = [];
for (const f of tracked) {
    if (!f.endsWith('.html')) continue;
    const size = sizeOf.get(f);
    if (size < MIN_SIZE) continue;
    if (siblingsOf(f).length) continue;
    remote.push(f);
}
remote.sort();

/* La llista que es publica: el fitxer que es genera. */
const out = `/**
 * remote-assets.js · els fitxers que no viuen al lloc publicat.
 *
 * El lloc publicat a GitHub Pages té un límit d'1 GB de dades
 * descomprimides. Els jocs mésgrossos i els vídeos no hi caben, però no
 * cal pujar-los a cap altre servei: el mateix repositori els serveix
 * amb \`raw.githubusercontent.com\`, amb CORS obert (\`*\`), que és el que
 * permet llegir-los des del navegador.
 *
 * Només els \`.html\` tenen una dificultat: GitHub els serveix com
 * \`text/plain\` per no executar codi d'un repositori aliè, i el
 * navegador no dibuixa un document de text com si fos una pàgina. Per
 * això el joc es carrega amb \`_remote-loader.html\`, que el baixa, li
 * posa la seva adreça i l'escriu dins del requadre de la mateixa
 * manera que si l'hagués servit el lloc mateix.
 *
 * Aquest fitxer el genera \`tools/make-remote-list.mjs\`; no s'ha de
 * tocar a mà.
 */

/** L'arrel dels fitxers crus del repositori. */
export const RAW_BASE = 'https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/';

/** El carregador: baixa el joc i el posa dins del requadre. */
export const LOADER_PATH = 'assets/games/_remote-loader.html';

/** Els vídeos, que se serveixen directament (el navegador els pot tocar). */
export const REMOTE_VIDEO_DIR = 'assets/videos/poki/';

/**
 * Els jocs que es serveixen des del repositori.
 *
 * Són els autònoms (cap fitxer germà) que pesen més de 2 MB. Els
 * jocs amb germans es queden al lloc publicat: el germà sortiria com
 * \`text/plain\` i el navegador el bloquejaria.
 */
export const REMOTE_GAMES = new Set([
${remote.map((f) => `    ${JSON.stringify(f)}`).join(',\n')}
]);

/**
 * El lloc és el de sempre o és una còpia local?
 *
 * A l'app d'escriptori i al servidor local els fitxers són al disc: és
 * més ràpid i funciona sense xarxa. Al lloc publicat, en canvi, els
 * jocs grossos i els vídeos no hi són i cal buscar-los al repositori.
 *
 * @returns {boolean}
 */
export function isLocalHost() {
    if (typeof location === 'undefined' || !location.hostname) return false;
    return /^(localhost|127\\.0\\.0\\.1|\\[::1\\])$/i.test(location.hostname);
}

/**
 * El joc es serveix des del repositori?
 *
 * @param {string} src ruta local del joc
 * @returns {boolean}
 */
export function isRemoteGame(src) {
    return typeof src === 'string' && REMOTE_GAMES.has(src);
}

/**
 * L'adreça del fitxer al repositori.
 *
 * @param {string} path ruta dins el repositori
 * @returns {string}
 */
export function rawUrl(path) {
    return RAW_BASE + String(path).split('/').map(encodeURIComponent).join('/');
}

/**
 * L'adreça del carregador per a un joc remot.
 *
 * @param {string} src ruta local del joc
 * @returns {string}
 */
export function loaderUrl(src) {
    const path = String(src).split('/').map(encodeURIComponent).join('/');
    return \`\${LOADER_PATH}?p=\${path}\`;
}

/**
 * El vídeo es serveix des del repositori?
 *
 * @param {string} src ruta local del vídeo
 * @returns {boolean}
 */
export function isRemoteVideo(src) {
    return typeof src === 'string' && src.startsWith(REMOTE_VIDEO_DIR);
}
`;

fs.writeFileSync('assets/js/remote-assets.js', out);

/* La llista que el workflow de GitHub Pages fa servir per no publicar
   aquests fitxers: són massa grossos per al lloc i es serveixen des
   del repositori. */

/* Les portades que estan a imgBB tampoc hi van al lloc: el mapa
   `image-urls.js` diu on són. */
const portades = [];
try {
    const m = fs.readFileSync('assets/js/image-urls.js', 'utf8')
        .match(/window\.IMAGE_URLS\s*=\s*(\{[\s\S]*?\});/);
    if (m) portades.push(...Object.keys(JSON.parse(m[1])));
} catch {
    /* encara no hi ha mapa: no s'exclou res */
}

/* Els jocs offline que no es publiquen: es baixen del mateix
   repositori i el service worker els desa a la memòria cau. */
const offlineRemots = [];
try {
    const { OFFLINE_SOURCES } = await import('../assets/js/offline-sources.js');
    for (const nom of Object.keys(OFFLINE_SOURCES)) {
        const rel = `assets/offline/${nom}`;
        if (fs.existsSync(rel)) offlineRemots.push(rel);
    }
} catch {
    /* encara no hi ha mapa: no s'exclou res */
}

/* Els patrons són rutes relatives a l'arrel del repositori: una per
   línia. Les carpetes porten la barra final, i volen dir que tot el
   que hi ha a dins queda fora. */
const exclusions = [
    '# Els fitxers que no es publiquen: es serveixen des del repositori.',
    '# Els videos (i els seus posters) van sencers fora del lloc publicat.',
    'assets/videos/poki/',
    '# Els jocs autonoms que pesen mes de 2 MB.',
    ...remote.map((f) => f.replace(/\\/g, '/')),
    '# Els jocs offline que no es publiquen (es baixen del repositori).',
    ...offlineRemots.map((f) => f.replace(/\\/g, '/')),
    '# Les portades que son a imgBB.',
    ...portades.map((f) => f.replace(/\\/g, '/'))
];
fs.writeFileSync('tools/remote-files.txt', exclusions.join('\n') + '\n');

const total = remote.reduce((a, f) => a + sizeOf.get(f), 0);
console.log(`remote-assets.js: ${remote.length} jocs remots, ${(total / MB).toFixed(1)} MB`);
console.log(`tools/remote-files.txt: ${exclusions.length - 5} exclusions (${portades.length} portades, ${offlineRemots.length} jocs offline)`);
