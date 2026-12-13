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
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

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

/* Les portades originals tampoc hi van al lloc: al lloc hi ha la
   versió optimitzada de 150 px, que és la que es veu a la targeta. Les
   originals es queden al repositori, com a font per tornar a generar la
   versió publicada (`tools/make-covers.mjs`).

   Es calcula des de la carpeta: tots els fitxers d'`assets/images/` que
   tenen una versió publicada (`<base>-150.webp`). Els que no en tenen
   (l'orbe, el favicon) no es toquen, perquè s'usen directament. */
const portades = portadaOriginals();

/**
 * Les portades originals: les que tenen versió publicada.
 *
 * @returns {string[]} rutas relatives a l'arrel del repositori
 */
function portadaOriginals() {
    const out = [];
    const dir = path.join(ROOT, 'assets', 'images');
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const name = entry.name;
        /* La versió publicada: aquesta sí que va al lloc. */
        if (name.endsWith('-150.webp')) continue;
        const base = name.replace(/\.[^.]+$/, '');
        /* Si no hi ha versió publicada, el fitxer s'ha de publicar
           tal qual: en depèn algú (l'orbe, el favicon). */
        if (!fs.existsSync(path.join(dir, `${base}-150.webp`))) continue;
        out.push(`assets/images/${name}`);
    }
    return out;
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

/**
 * Els fitxers que es queden al repositori, però no es publiquen.
 *
 * Són les fonts originals (els WOFF2 que fa servir la web són molt
 * més petits), la biblioteca sencera de Lucide (la web només en
 * necessita un subconjunt), els PNG grans del logotip (el WebP fa el
 * mateix paper) i les icones que no usa ningú del lloc.
 *
 * @returns {string[]} rutas relatives a l'arrel del repositori
 */
function noPublicats() {
    const out = [];

    /* Les fonts: al lloc hi van els WOFF2. */
    const dirFonts = path.join(ROOT, 'assets', 'fonts');
    if (fs.existsSync(dirFonts)) {
        for (const name of fs.readdirSync(dirFonts)) {
            if (!/\.(otf|ttf)$/i.test(name)) continue;
            out.push(`assets/fonts/${name}`);
        }
    }

    /* Les icones que el lloc no fa servir. */
    for (const name of [
        'favicon.png',        // 894 KB: no la usa res del lloc
        'icon-pla.png',       // 1,1 MB: material de l'app d'escriptori
        'icon.ico',           // 162 KB: només per a l'instal·lador
        'icon-large-dark.png',
        'icon-large-light.png'
    ]) {
        if (fs.existsSync(path.join(ROOT, 'assets', 'icons', name))) {
            out.push(`assets/icons/${name}`);
        }
    }

    /* La biblioteca sencera de Lucide: la web fa servir només el
       subconjunt (`lucide-icons.min.js`). */
    if (fs.existsSync(path.join(ROOT, 'assets', 'vendor', 'lucide.min.js'))) {
        out.push('assets/vendor/lucide.min.js');
    }

    /* Els residus d'eines antigues (`clFIFA10.tmp.webp`): no són
       portades de cap joc, no es refereix des de res i no tenen cap
       versió publicada. Es queden al repositori (no es toquen) però
       no ocupen espai al lloc publicat. */
    const dirImages = path.join(ROOT, 'assets', 'images');
    if (fs.existsSync(dirImages)) {
        for (const name of fs.readdirSync(dirImages)) {
            if (!name.includes('.tmp')) continue;
            if (!/\.(webp|png|jpe?g|gif|ico|bmp)$/i.test(name)) continue;
            out.push(`assets/images/${name}`);
        }
        const dirLqip = path.join(dirImages, 'lqip');
        if (fs.existsSync(dirLqip)) {
            for (const name of fs.readdirSync(dirLqip)) {
                if (!name.includes('.tmp')) continue;
                if (!/\.(webp|png|jpe?g|gif|ico|bmp)$/i.test(name)) continue;
                out.push(`assets/images/lqip/${name}`);
            }
        }
    }

    return out;
}

const noPublicatsLlista = noPublicats();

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
    '# Les portades originals: al lloc hi ha la versio optimitzada de 150 px.',
    ...portades.map((f) => f.replace(/\\/g, '/')),
    '# Les fonts originals: al lloc hi ha els WOFF2, quatre vegades més petits.',
    ...noPublicatsLlista.map((f) => f.replace(/\\/g, '/'))
];
fs.writeFileSync('tools/remote-files.txt', exclusions.join('\n') + '\n');

const total = remote.reduce((a, f) => a + sizeOf.get(f), 0);
console.log(`remote-assets.js: ${remote.length} jocs remots, ${(total / MB).toFixed(1)} MB`);
console.log(
    `tools/remote-files.txt: ${exclusions.length - 6} exclusions ` +
    `(${portades.length} portades, ${offlineRemots.length} jocs offline, ` +
    `${noPublicatsLlista.length} fonts i icones)`
);
