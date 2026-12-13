/**
 * make-batches.mjs · agrupa les portades i els vídeos en llots `.tar.gz`.
 *
 * L'ordre dels jocs és, exactament, l'ordre en què es mostren a la
 * pantalla: el de `buildCatalogue(GAMES)` (`assets/js/catalogue.js`).
 * Aquesta eina no reordena res per compte propi: es queda amb el
 * resultat de `buildCatalogue` i el talla en llots de 8.
 *
 * Cada llot conté:
 *   - `manifest.json` a l'arrel, amb la llista de jocs i les mides
 *     dels fitxers que hi ha dins, per poder reconstruir el llot
 *     sense obrir l'archive;
 *   - les portades (`assets/images/...`) i els vídeos (`assets/videos/...`)
 *     amb les rutes originals, per poder desembolcar a l'arrel del
 *     projecte sense tocar res.
 *
 * Ús:  node tools/make-batches.mjs
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Header } from 'tar';

import { GAMES } from '../assets/js/gameList.js';
import { buildCatalogue } from '../assets/js/catalogue.js';

/** Jocs per llot (l'últim llot pot quedar amb els que faltin). */
const BATCH_SIZE = 8;

/** Nivell de compressió gzip: el màxim. */
const GZIP_LEVEL = 9;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'build', 'batches');

const TAR_BLOCK = 512;

/**
 * Un camp PAX, amb el prefix de longitud que l'especificació demana.
 *
 * @param {string} field nom del camp (`path`, `size`, `mtime`...)
 * @param {string|number} value
 * @returns {string}
 */
function paxField(field, value) {
    const text = ` ${field}=${value}\n`;
    const byteLen = Buffer.byteLength(text, 'utf8');
    let digits = Math.floor(Math.log(byteLen) / Math.log(10)) + 1;
    if (byteLen + digits >= Math.pow(10, digits)) digits += 1;
    return `${digits + byteLen}${text}`;
}

/**
 * Capçalera estesa PAX per a les rutes que no són ASCII.
 *
 * El camp `name` de la pròpia capçalera PAX ha de ser ASCII: si no,
 * `bsdtar` (el `tar` de Windows) no la llegeix i deixa l'entrada fora
 * de l'archive. Per això aquí el nom és `PaxHeader/<índex>`, i la ruta
 * real viatja al camp `path` del cos PAX, que sí que és UTF-8.
 *
 * Nota: el `bsdtar` de Windows no pot extreure `assets/images/clʘ.webp`
 * (U+0298) perquè el codi de pàgina local no el representa; fa el mateix
 * amb els archives que crea el propi GNU tar. Amb GNU tar (Linux, macOS,
 * WSL, Git Bash) i amb el paquet `tar` de Node la ruta surt exacta.
 *
 * @param {string} entryPath ruta real dins de l'archive
 * @param {number} size mida en bytes del contingut
 * @param {number} mtime moment de la modificació (segons des de l'epoch)
 * @param {number} index número d'entrada dins del llot
 * @returns {Buffer} el bloc de capçalera PAX
 */
function paxHeader(entryPath, size, mtime, index) {
    const body = paxField('path', entryPath)
        + paxField('size', size)
        + paxField('mtime', Math.floor(mtime));
    const bodyLen = Buffer.byteLength(body, 'utf8');

    /* capçalera (512) + cos, completat a blocs de 512 */
    const buf = Buffer.alloc(TAR_BLOCK * Math.ceil(1 + bodyLen / TAR_BLOCK));
    new Header({
        path: `PaxHeader/${index}`,
        mode: 0o644,
        uid: 0,
        gid: 0,
        size: bodyLen,
        mtime: new Date(mtime * 1000),
        type: 'ExtendedHeader',
        uname: '',
        gname: '',
    }).encode(buf);
    buf.write(body, TAR_BLOCK, bodyLen, 'utf8');
    return buf;
}

/**
 * Capçaleres d'un fitxer dins del tar (format ustar).
 *
 * S'usa la classe `Header` del paquet `tar`, que ja és dependència
 * del projecte: calcula el checksum i el camp `prefix` correctament.
 *
 * Quan la ruta no és ASCII (p. ex. `assets/images/clÖoo.webp`) cal una
 * capçalera estesa PAX abans de la normal; si no, el nom es trunca.
 *
 * @param {string} entryPath ruta dins de l'archive (amb `/`)
 * @param {number} size mida en bytes del contingut
 * @param {number} mtime moment de la modificació (segons des de l'epoch)
 * @param {number} index número d'entrada dins del llot
 * @returns {Buffer[]} els blocs de capçalera, en ordre
 */
function tarHeaders(entryPath, size, mtime, index) {
    const header = new Header({
        path: entryPath,
        mode: 0o644,
        uid: 0,
        gid: 0,
        size,
        mtime: new Date(mtime * 1000),
        type: 'File',
        uname: '',
        gname: '',
    });
    const needsPax = header.encode();
    if (!needsPax) return [header.block];

    return [paxHeader(entryPath, size, mtime, index), header.block];
}

/**
 * Genera el contingut d'un tar (sense comprimir) entrada per entrada.
 *
 * @param {{path: string, abs: string, size: number, mtime: number, content?: Buffer}[]} entries
 */
async function* tarChunks(entries) {
    for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        for (const block of tarHeaders(entry.path, entry.size, entry.mtime, i)) {
            yield block;
        }

        if (entry.content) {
            yield entry.content;
        } else {
            const stream = fs.createReadStream(entry.abs);
            for await (const chunk of stream) yield chunk;
        }

        /* el contingut s'ha de completar fins a un bloc de 512 bytes */
        const padding = (TAR_BLOCK - (entry.size % TAR_BLOCK)) % TAR_BLOCK;
        if (padding) yield Buffer.alloc(padding);
    }

    /* dues entrades buides per tancar l'archive */
    yield Buffer.alloc(TAR_BLOCK * 2);
}

/**
 * Escriu un llot comprimit.
 *
 * @param {string} outFile ruta del `.tar.gz` de sortida
 * @param {{path: string, abs: string, size: number, mtime: number, content?: Buffer}[]} entries
 */
async function writeArchive(outFile, entries) {
    const gzip = zlib.createGzip({ level: GZIP_LEVEL });
    const out = fs.createWriteStream(outFile);
    await pipeline(Readable.from(tarChunks(entries)), gzip, out);
}

/**
 * Ruta dins del projecte -> ruta dins de l'archive.
 * Es rebutja qualsevol ruta que surti del projecte.
 */
function archivePath(relPath) {
    const abs = path.resolve(ROOT, relPath);
    const rel = path.relative(ROOT, abs);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(`ruta fora del projecte: ${relPath}`);
    }
    return { abs, rel: rel.split(path.sep).join('/') };
}

/**
 * Les imatges que el lloc fa servir de la portada d'un joc: la versió
 * de 150 px (`<base>-150.webp`) i el seu *placeholder* (LQIP).
 *
 * El catàleg apunta a la portada original de 400 px, que ja no es
 * publica: la font de la portada de 150 px i del LQIP és el mateix
 * nom sense l'extensió.
 *
 * @param {string} imagePath ruta de la portada original
 * @returns {{rel: string, abs: string, size: number, lqip: boolean}[]}
 */
function portadaPublicada(imagePath) {
    if (!imagePath) return [];
    if (!/^assets\/images\/[^/]+\.(?:webp|png|jpe?g)$/i.test(imagePath)) return [];

    const base = imagePath.replace(/\.[^.]+$/, '');
    const out = [];

    const portada = {
        rel: `${base}-150.webp`,
        abs: path.resolve(ROOT, 'assets', 'images', `${path.basename(base)}-150.webp`)
    };
    if (exists(portada.abs)) {
        out.push({ ...portada, size: fileSize(portada.abs) ?? 0, lqip: false });
    }

    const lqip = {
        rel: `assets/images/lqip/${path.basename(base)}.webp`,
        abs: path.resolve(ROOT, 'assets', 'images', 'lqip', `${path.basename(base)}.webp`)
    };
    if (exists(lqip.abs)) {
        out.push({ ...lqip, size: fileSize(lqip.abs) ?? 0, lqip: true });
    }

    return out;
}

function exists(file) {
    return fs.existsSync(file);
}

/** Mida en bytes d'un fitxer, o `null` si no hi és. */
function fileSize(file) {
    try {
        return fs.statSync(file).size;
    } catch {
        return null;
    }
}

/**
 * `--limit N` deixa fer una prova ràpida amb només els primers N jocs.
 * Sense el flag, es processa tot el catàleg.
 */
function parseLimit(argv) {
    const at = argv.indexOf('--limit');
    if (at === -1) return Infinity;
    const value = Number(argv[at + 1]);
    if (!Number.isInteger(value) || value <= 0) {
        throw new Error('--limit ha de ser un enter positiu');
    }
    return value;
}

async function main() {
    const started = Date.now();

    /* 1. L'ordre de mostrar, sense tocar-hi res */
    let games = buildCatalogue(GAMES);
    const limit = parseLimit(process.argv.slice(2));
    if (Number.isFinite(limit)) {
        games = games.slice(0, limit);
        console.log(`(prova: només els primers ${games.length} jocs)`);
    }
    console.log(`Jocs al catàleg (ordre de mostrar): ${games.length}`);

    /* 2. Els llots */
    const batches = [];
    for (let i = 0; i < games.length; i += BATCH_SIZE) {
        batches.push(games.slice(i, i + BATCH_SIZE));
    }

    await fsp.mkdir(OUT_DIR, { recursive: true });

    /* fora els llots d'una execució anterior, per no deixar files vells */
    for (const file of await fsp.readdir(OUT_DIR)) {
        if (/^batch-\d{4}\.tar\.gz$/.test(file) || file === 'index.json') {
            await fsp.rm(path.join(OUT_DIR, file), { force: true });
        }
    }

    /* 3. Es crea llot a llot */
    const index = [];
    let totalGames = 0;
    let totalArchiveBytes = 0;
    let totalMediaBytes = 0;
    let totalManifestBytes = 0;
    let gamesWithoutImage = 0;
    let gamesWithoutVideo = 0;
    let duplicateFiles = 0;

    for (let b = 0; b < batches.length; b++) {
        const batchGames = batches[b];
        const archiveName = `batch-${String(b + 1).padStart(4, '0')}.tar.gz`;

        /* els fitxers del llot, sense repetir cap ruta */
        const seen = new Set();
        const entries = [];
        const files = [];
        const manifestGames = [];

        for (const game of batchGames) {
            const manifestGame = {
                name: game.name,
                url: game.url,
                image: typeof game.image === 'string' ? game.image : '',
                imageSize: null,
                /* Les rutes que hi ha dins de l'archive. El lloc ja no
                   fa servir la portada original de 400 px: en fa servir
                   la de 150 px i el seu *placeholder* (LQIP). Els llots
                   doncs es porten aquestes dues, que són les que
                   serveix el catàleg, i no l'original. */
                imageFiles: [],
                lqip: '',
                lqipSize: null,
                video: typeof game.video === 'string' ? game.video : '',
                videoSize: null,
            };

            for (const kind of ['image', 'video']) {
                const rel = manifestGame[kind];
                if (!rel) continue;

                const { abs, rel: archiveRel } = archivePath(rel);
                if (!exists(abs)) continue;

                const size = fileSize(abs);
                if (size === null) continue;

                manifestGame[`${kind}Size`] = size;

                if (seen.has(archiveRel)) {
                    /* el mateix fitxer per a dos jocs del llot: només hi va una vegada */
                    duplicateFiles++;
                    continue;
                }
                seen.add(archiveRel);

                const stat = fs.statSync(abs);
                entries.push({
                    path: archiveRel,
                    abs,
                    size,
                    mtime: Math.floor(stat.mtimeMs / 1000),
                });
                files.push({ path: archiveRel, size });
            }

            /* La portada que serveix el lloc: la de 150 px i el LQIP. */
            const portada = portadaPublicada(manifestGame.image);
            if (portada) {
                for (const p of portada) {
                    if (seen.has(p.rel)) continue;
                    seen.add(p.rel);
                    const stat = fs.statSync(p.abs);
                    entries.push({
                        path: p.rel,
                        abs: p.abs,
                        size: p.size,
                        mtime: Math.floor(stat.mtimeMs / 1000),
                    });
                    files.push({ path: p.rel, size: p.size });
                    manifestGame.imageFiles.push(p.rel);
                    if (p.lqip) {
                        manifestGame.lqip = p.rel;
                        manifestGame.lqipSize = p.size;
                    }
                }
            }

            if (manifestGame.imageSize === null) gamesWithoutImage++;
            if (manifestGame.videoSize === null) gamesWithoutVideo++;

            manifestGames.push(manifestGame);
        }

        /* el manifest va primer a l'archive: així es veu de seguida què hi ha */
        const manifest = {
            batch: archiveName.replace(/\.tar\.gz$/, ''),
            batchIndex: b + 1,
            generatedAt: new Date().toISOString(),
            gameCount: manifestGames.length,
            games: manifestGames,
            files,
        };
        const manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8');

        entries.unshift({
            path: 'manifest.json',
            abs: '',
            size: manifestBuffer.length,
            mtime: Math.floor(Date.now() / 1000),
            content: manifestBuffer,
        });

        const outFile = path.join(OUT_DIR, archiveName);
        await writeArchive(outFile, entries);

        const archiveSize = fileSize(outFile) ?? 0;
        const mediaBytes = entries.reduce((sum, e) => sum + e.size, 0) - manifestBuffer.length;

        totalGames += manifestGames.length;
        totalArchiveBytes += archiveSize;
        totalMediaBytes += mediaBytes;
        totalManifestBytes += manifestBuffer.length;

        index.push({
            archive: archiveName,
            gameCount: manifestGames.length,
            size: archiveSize,
            games: manifestGames.map((g) => ({ name: g.name, url: g.url })),
        });

        if ((b + 1) % 25 === 0 || b === batches.length - 1) {
            const elapsed = (Date.now() - started) / 1000;
            console.log(
                `  ${b + 1}/${batches.length} llots · ${(totalArchiveBytes / 1048576).toFixed(1)} MiB · ${elapsed.toFixed(0)}s`
            );
        }
    }

    /* 4. L'índex de tots els llots */
    const indexDoc = {
        generatedAt: new Date().toISOString(),
        batchSize: BATCH_SIZE,
        batchCount: batches.length,
        totalGames,
        totalArchiveBytes,
        totalMediaBytes,
        totalManifestBytes,
        gamesWithoutImage,
        gamesWithoutVideo,
        batches: index,
    };
    await fsp.writeFile(
        path.join(OUT_DIR, 'index.json'),
        JSON.stringify(indexDoc, null, 2) + '\n',
        'utf8'
    );

    /* 5. Resum */
    const mb = (n) => (n / 1048576).toFixed(1) + ' MiB';
    const saved = totalMediaBytes > 0
        ? ((1 - totalArchiveBytes / totalMediaBytes) * 100).toFixed(2)
        : '0';
    const elapsed = ((Date.now() - started) / 1000).toFixed(1);

    console.log('');
    console.log('Fet.');
    console.log(`  Llots:                 ${batches.length}`);
    console.log(`  Jocs inclosos:         ${totalGames}`);
    console.log(`  Sense portada:         ${gamesWithoutImage}`);
    console.log(`  Sense vídeo:           ${gamesWithoutVideo}`);
    console.log(`  Fitxers repetits:      ${duplicateFiles}`);
    console.log(`  Mida original (media):  ${mb(totalMediaBytes)} (${totalMediaBytes} bytes)`);
    console.log(`  Manifests:             ${mb(totalManifestBytes)} (${totalManifestBytes} bytes)`);
    console.log(`  Mida dels .tar.gz:     ${mb(totalArchiveBytes)} (${totalArchiveBytes} bytes)`);
    console.log(`  Diferència:            ${saved}% respecte de l'original`);
    console.log(`  Temps:                 ${elapsed}s`);
    console.log(`  Sortida:               ${OUT_DIR}`);
}

main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
