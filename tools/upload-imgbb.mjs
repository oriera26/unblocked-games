/* upload-imgbb.mjs · puja les portades del catàleg a imgBB.
 *
 * Les portades de 400 px ocupen 74 MB al lloc publicat, i el lloc té
 * un límit d'1 GB. imgBB les allotja sense ocupar espai al lloc i les
 * serveix ràpid (amb una xarxa de distribució de continguts).
 *
 * El resultat és un mapa `assets/js/image-urls.js` que diu on és cada
 * portada. Les versions petites (-140.webp) i el LQIP es queden al
 * lloc: són petites i es descàrguen de seguida, i així el lloc es
 * porta la millor part del pes.
 *
 * La pujada es pot interrompre i reprendre: el mapa parcial es desa
 * a cada fi de tanda.
 *
 * La clau es pot canviar sense tocar el fitxer (imgBB limita les
 * pujades per clau, i amb una de nova es reprèn el que faltava):
 *
 *   IMGBB_KEY=... node tools/upload-imgbb.mjs
 *
 * Se'n poden passar diverses, separades per punt i coma. Quan una
 * arriba al límit, l'eina passa a la següent sola, i quan una es
 * desbloqueja hi torna:
 *
 *   IMGBB_KEYS=clau1;clau2 node tools/upload-imgbb.mjs
 *
 * Ús: node tools/upload-imgbb.mjs [nombre màxim de pujades]
 */
import fs from 'node:fs';
import crypto from 'node:crypto';

/* Les claus del compte. Es poden substituir amb les variables
   d'entorn `IMGBB_KEY` (una) o `IMGBB_KEYS` (vàlides, separades per
   punt i coma): així una clau nova no acaba versionada. */
const KEYS = (
    process.env.IMGBB_KEYS
    || process.env.IMGBB_KEY
    || '8b637ed83e6f630986aabd80f72df887'
).split(';').map((s) => s.trim()).filter(Boolean);

const MAP_FILE = 'assets/js/image-urls.js';
const PARTS_FILE = 'assets/js/image-urls.part.json';

/* Comprovar que l'API respon abans de començar. */
const CONCURRENCY = 4;

/* --- Les imatges que cal pujar ------------------------------------- */

/* Les portades que diu el catàleg (400 px). */
const { GAMES } = await import('../assets/js/gameList.js');
const { GAMES_UGS } = await import('../assets/js/gameList-ugs.js');

const wanted = new Set();
for (const g of [...GAMES, ...GAMES_UGS]) {
    if (!g || typeof g.image !== 'string') continue;
    const p = g.image.replace(/\\/g, '/');
    if (!p.startsWith('assets/images/')) continue;
    if (!/\.(webp|png|jpe?g)$/i.test(p)) continue;
    if (!fs.existsSync(p)) continue;
    wanted.add(p);
}

/* --- El mapa ------------------------------------------------------- */

let mapa = {};
if (fs.existsSync(MAP_FILE)) {
    const m = fs.readFileSync(MAP_FILE, 'utf8').match(/window\.IMAGE_URLS\s*=\s*(\{[\s\S]*?\});/);
    if (m) {
        try { mapa = JSON.parse(m[1]); } catch { mapa = {}; }
    }
}
if (fs.existsSync(PARTS_FILE)) {
    try { Object.assign(mapa, JSON.parse(fs.readFileSync(PARTS_FILE, 'utf8'))); } catch { /* */ }
}

const pendents = [...wanted].filter((p) => !mapa[p]);
console.log(`portades: ${wanted.size} | ja pujades: ${wanted.size - pendents.length} | pendents: ${pendents.length}`);

const limit = Number(process.argv[2] || 0);
const llista = limit > 0 ? pendents.slice(0, limit) : pendents;

/* --- La pujada ----------------------------------------------------- */

function multipart(key, buffer, filename, contentType) {
    const boundary = '----ula' + crypto.randomBytes(12).toString('hex');
    const camp = (k, v) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`;
    const fitxer = `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="${filename}"\r\n`
        + `Content-Type: ${contentType}\r\n\r\n` + buffer.toString('binary') + '\r\n';
    const body = Buffer.from(
        camp('key', key)
        + camp('name', filename.replace(/\.[^.]+$/, ''))
        + camp('expiration', '0')
        + fitxer
        + `--${boundary}--\r\n`,
        'binary');
    return { body, type: `multipart/form-data; boundary=${boundary}` };
}

/** La clau que s'està usant ara. */
let clauIndex = 0;

async function pujar(path) {
    const buffer = fs.readFileSync(path);
    const ext = path.split('.').pop().toLowerCase();
    const type = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' }[ext]
        || 'application/octet-stream';

    let intents = 0;
    let limitades = 0;
    while (intents < 6) {
        intents++;
        const key = KEYS[clauIndex];
        /* El cos es fa cada cop: hi va la clau, i pot canviar. */
        const { body, type: contentType } = multipart(key, buffer, path.split('/').pop(), type);
        try {
            const res = await fetch(`https://api.imgbb.com/1/upload?key=${key}`, {
                method: 'POST',
                headers: { 'Content-Type': contentType },
                body,
            });
            const json = await res.json().catch(() => null);
            if (json && json.success && json.data && json.data.url) return json.data.url;
            const motiu = json && json.error ? json.error.message : `HTTP ${res.status}`;
            /* El límit de pujades d'imgBB no és un error de la imatge:
               és l'API que diu «ara no». Es passa a la clau següent; si
               totes estan limitades, es torna a la cua perquè s'esperi
               i es torni a provar més tard. */
            if (/rate limit/i.test(motiu)) {
                limitades++;
                clauIndex = (clauIndex + 1) % KEYS.length;
                if (limitades >= KEYS.length) return { error: motiu, limit: true };
                continue;
            }
            if (intents >= 3) return { error: motiu };
            await new Promise((r) => setTimeout(r, 1500 * intents));
        } catch (err) {
            if (intents >= 3) return { error: String(err && err.message ? err.message : err) };
            await new Promise((r) => setTimeout(r, 1500 * intents));
        }
    }
    return { error: 'sense resposta' };
}

/* --- La cua -------------------------------------------------------- */

let fetes = 0;
let errors = 0;
let ultimes = [];
/* Quan l'API diu «ara no», s'espera i es torna a provar. */
const ESPERA_LIMIT = Number(process.env.IMGBB_ESPERA_MS || 5 * 60 * 1000);
/* Quantes vegades es prova després del límit. Amb 5 min d'espera, 24
   intents són dues hores: passat això l'API sembla tenir un límit més
   llarg i no val la pena continuar esperant en segon pla.

   Per deixar-la penjant més estona (el límit d'imgBB pot durar fins a
   un dia) es pot pujar el límit d'intents:

     IMGBB_MAX_ESPERES=120 IMGBB_ESPERA_MS=600000 node tools/upload-imgbb.mjs

   La pujada reprèn on s'havia quedat, així que es pot deixar en
   segon pla i tornar-hi quan vulguis. */
const MAX_ESPERES = Number(process.env.IMGBB_MAX_ESPERES || 24);

/** L'hora, per saber quan ha passat cada cosa. */
function hora() {
    return new Date().toISOString().slice(11, 19);
}

/**
 * Escriu el mapa de les imatges pujades.
 *
 * S'escriu de tant en tant i sempre al final: si la pujada es talla,
 * el lloc ha de saber on és cada portada que ja és a imgBB.
 */
function escriuMapa() {
    const claus = Object.keys(mapa).sort();
    const contingut = `/**
 * image-urls.js · on són les portades del catàleg.
 *
 * Les portades de 400 px no viuen al lloc publicat (són massa
 * grosses per al límit de GitHub Pages): estan a imgBB, que les serveix
 * amb una xarxa de distribució de continguts. Aquest fitxer és el
 * mapa entre la ruta local i l'adreça real.
 *
 * Les versions petites i el LQIP sí que són al lloc: són lleugeres i
 * es descàrguen de seguida.
 *
 * El genera \`tools/upload-imgbb.mjs\`; no s'ha de tocar a mà.
 */
window.IMAGE_URLS = {
${claus.map((k) => `    ${JSON.stringify(k)}: ${JSON.stringify(mapa[k])}`).join(',\n')}
};
`;
    fs.writeFileSync(MAP_FILE, contingut);
    fs.writeFileSync(PARTS_FILE, JSON.stringify(mapa));
    return claus.length;
}

async function treballa(path) {
    const res = await pujar(path);
    if (typeof res === 'string') {
        mapa[path] = res;
        fetes++;
    } else {
        errors++;
        ultimes.push(`${path}: ${res.error}`);
        if (ultimes.length > 8) ultimes.shift();
    }
    if ((fetes + errors) % 50 === 0) {
        console.log(`  ${fetes} pujades, ${errors} errors`);
        escriuMapa();
    }
    return res;
}

const t0 = Date.now();
let acabat = false;
let cua = llista.slice();
let esperes = 0;

while (cua.length && !acabat) {
    const tanda = cua.slice(0, CONCURRENCY);
    const resultats = await Promise.all(tanda.map(treballa));

    /* Si l'API ha dit que el límit de pujades s'ha esgotat, no es
       gafa més: s'espera una estona i es reprèn on s'havia quedat. */
    const limitat = resultats.some((r) => r && typeof r === 'object' && r.limit);
    if (limitat) {
        errors -= resultats.filter((r) => r && typeof r === 'object' && r.limit).length;
        esperes++;
        console.log(
            `\n  [${hora()}] límit de pujades d'imgBB (intent ${esperes}/${MAX_ESPERES}).`
            + ` S'espera ${ESPERA_LIMIT / 1000} s i es reprén…`
        );
        escriuMapa();
        if (esperes >= MAX_ESPERES) {
            console.log('\n  S\'ha acabat el termini d\'espera. Es deixa el mapa com és;'
                + ' es pot tornar a executar l\'eina per continuar.');
            acabat = true;
            break;
        }
        await new Promise((r) => setTimeout(r, ESPERA_LIMIT));
        /* Es torna a fer la llista del que falta: les que sí que s'han
           pujat en aquesta tanda ja són al mapa i no es tornen a pujar. */
        cua = cua.filter((p) => !mapa[p]);
        continue;
    }
    cua = cua.slice(tanda.length);
}
fs.writeFileSync(PARTS_FILE, JSON.stringify(mapa));

console.log(`\npujades: ${fetes} | errors: ${errors} | temps: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (ultimes.length) console.log('errors primers:\n  ' + ultimes.join('\n  '));

/* --- El fitxer final ----------------------------------------------- */

/* El mapa s'escriu sempre amb el que s'ha pujat fins al moment: el lloc
   ha de saber on és cada portada que hi ha a imgBB, encara que la pujada
   no s'hagi acabat. Les que no hi són encara es serveixen des del lloc
   mateix (el mapa només les hi treu quan hi són). */
const totalAdreces = escriuMapa();
console.log(`\n${MAP_FILE} escrit amb ${totalAdreces} adreces.`);

const faltan = [...wanted].filter((p) => !mapa[p]).length;
if (faltan === 0) {
    if (fs.existsSync(PARTS_FILE)) fs.unlinkSync(PARTS_FILE);
    console.log('\n✅ Totes les portades són a imgBB.');
} else {
    console.log(`\nFalten ${faltan} imatges: el mapa parcial és a ${PARTS_FILE}.`);
}
