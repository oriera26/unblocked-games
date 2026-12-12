#!/usr/bin/env node
/**
 * check-site-size.mjs · la mida del lloc que es publicarà.
 *
 * El lloc publicat a GitHub Pages té dos plafons:
 *
 *   - 1.000.000.000 bytes de dades descomprimides (el backend rebutja
 *     el lloc si es passa);
 *   - 1.073.741.824 bytes per a l'artefacte (tar + deflate 6), que és
 *     el que avisa `upload-pages-artifact`.
 *
 * Aquesta eina calcula el que hi hauria de quedar a `_site/` **amb les
 * mateixes exclusions que fa el workflow**, sense necessitat de
 * construir res: així es pot comprovar abans de fer commit.
 *
 * Ús:
 *   node tools/check-site-size.mjs
 */
import {
    byGroup,
    collectFiles,
    loadExclusions,
    totalSize
} from './site-files.mjs';

/** Els mateixos plafons que el workflow. */
const LIMIT_SITE = 1_000_000_000;
const LIMIT_ARTIFACT = 1_073_741_824;

const exclusions = loadExclusions();
if (!exclusions.length) {
    console.error('⚠️  tools/remote-files.txt no hi és: el càlcul no seria correcte.');
    console.error('   Fes: node tools/make-remote-list.mjs');
    process.exit(1);
}

const files = collectFiles(exclusions);
const total = totalSize(files);

const mb = (n) => (n / 1048576).toFixed(1).padStart(8);

console.log('=== el que es publica a _site ===');
const arrel = files.filter((f) => !f.rel.includes('/'));
const assets = files.filter((f) => f.rel.includes('/'));
console.log(` arrel (${arrel.length} fitxers)          ${mb(totalSize(arrel))} MB`);
console.log(` assets (${assets.length} fitxers)     ${mb(totalSize(assets))} MB`);
console.log(` total (${files.length} fitxers)        ${mb(total)} MB`);
console.log(` exclusions aplicades          ${String(exclusions.length).padStart(8)}`);

const pct = ((total / LIMIT_SITE) * 100).toFixed(1);
console.log(`\n lloc: ${total} bytes = ${pct}% del límit de ${LIMIT_SITE}`);

/* On encara pesa: els blocs mésgrossos que queden al lloc. */
console.log('\n=== els blocs mésgrossos que queden al lloc ===');
for (const [grup, bytes] of byGroup(assets)) {
    if (bytes < 5 * 1048576) continue;
    console.log(` ${mb(bytes)} MB  ${grup}`);
}

if (total >= LIMIT_SITE) {
    console.error(`\n❌ El lloc fa ${total} bytes i el límit és ${LIMIT_SITE}.`);
    process.exit(1);
}

/* L'artefacte és un tar comprimit: sempre és més petit que l'original,
   això sí que es pot dir sense fer res. */
console.log(`\n✅ El lloc és dins del límit (l'artefacte comprimit serà més petit: el límit és ${LIMIT_ARTIFACT}).`);
