#!/usr/bin/env node
/**
 * make-lucide.mjs · el subconjunt de Lucide que fa servir la web.
 *
 * La biblioteca sencera de Lucide té més de mil icones i ocupa 436 KB.
 * La web, en canvi, en fa servir unes vint: la lupa, l'estrella, el
 * sol, la lluna, el botó de baixar, les de les categories… Cap de les
 * altres no sur mai a pantalla.
 *
 * Aquestes eines llegeixen la biblioteca sencera, enenen les icones que
 * s'usen de debò i escriuen un fitxer nou amb només aquelles: el
 * `lucide.icons` que hi ha al navegador és el mateix, però el que es
 * baixa és un centèssim del que hi havia.
 *
 * Els noms es detecten cercant, a tot el codi de la web, les icones
 * conegudes que hi apareguin entre cometes. Així es detecten també les
 * que es posen de manera dinàmica (les de les categories, que es
 * llegeixen de `config.js`).
 *
 * Ús:
 *   node tools/make-lucide.mjs [--check]
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = resolve(ROOT, 'assets', 'vendor', 'lucide.min.js');
const OUT = resolve(ROOT, 'assets', 'vendor', 'lucide-icons.min.js');

/* El codi on es busquen les icones. */
const SCAN = [
    'index.html',
    'offline.html',
    'assets/js',
    'assets/css'
];

/** Els fitxers que s'escanen, amb el seu text. */
function fitxers() {
    const out = [];
    for (const rel of SCAN) {
        const abs = resolve(ROOT, rel);
        if (!fs.existsSync(abs)) continue;
        const st = fs.statSync(abs);
        if (st.isFile()) {
            out.push({ rel, text: fs.readFileSync(abs, 'utf8') });
            continue;
        }
        for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
            if (!entry.isFile()) continue;
            if (!/\.(js|mjs|html|css)$/i.test(entry.name)) continue;
            const sub = `${rel}/${entry.name}`;
            out.push({ rel: sub, text: fs.readFileSync(resolve(ROOT, sub), 'utf8') });
        }
    }
    return out;
}

/** El nom en PascalCase, com els publica Lucide. */
function pascal(kebab) {
    return kebab
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('');
}

/**
 * Les icones de la biblioteca sencera.
 *
 * El fitxer és UMD i vol un `document` (per crear elements SVG). Com que
 * només en volem les dades, es carrega en una bombolla amb un `document`
 * de joguina que en sap crear elements i prou.
 *
 * @returns {Record<string, unknown>}
 */
function carregaIcons() {
    const codi = fs.readFileSync(VENDOR, 'utf8');

    /* Un DOM de ment: `createElementNS` ha de tornar un objecte amb
       `setAttribute` i `appendChild`. */
    const element = () => ({
        attributes: [],
        setAttribute(nom, valor) { this.attributes.push([nom, valor]); },
        appendChild(fill) { return fill; },
        set classList(valor) { this._class = valor; },
        get classList() { return this._class; }
    });
    const sandbox = {
        document: {
            createElementNS: () => element(),
            createElement: () => element(),
            querySelectorAll: () => []
        },
        console: { warn() {}, error() {} }
    };
    sandbox.globalThis = sandbox;
    sandbox.self = sandbox;

    vm.createContext(sandbox);
    vm.runInContext(codi, sandbox, { filename: 'lucide.min.js' });

    const lucide = sandbox.lucide;
    if (!lucide?.icons) throw new Error('no s\'ha pogut llegir lucide.icons');
    return lucide.icons;
}

const icons = carregaIcons();
const noms = Object.keys(icons);
console.log(`[lucide] la biblioteca té ${noms.length} icones`);

/* Els noms de les icones en kebab-case (el nom del fitxer de cada
   icona és el mateix). */
const perKebab = new Map();
for (const nom of noms) {
    /* Lucide publica els noms en PascalCase: `Volume2`, `ArrowUp`. El
       kebab-case es calcula a partir del nom, però hi ha casos amb
       xifres (`Volume2` → `volume-2`? no: `volume2`). Per això es
       proven tots dos formats. */
    perKebab.set(nom.toLowerCase(), nom);
}

/* Es busquen les icones que apareixen entre cometes al codi. */
const usades = new Set();
for (const { rel, text } of fitxers()) {
    for (const nom of noms) {
        /* El nom en PascalCase i en versió amb guions. */
        const kebab = nom
            .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
            .toLowerCase();
        const patrons = [
            `'${nom}'`,
            `"${nom}"`,
            `'${kebab}'`,
            `"${kebab}"`
        ];
        if (patrons.some((p) => text.includes(p))) {
            usades.add(nom);
            continue;
        }
    }
}

/* Les icones pròpies (que no són de Lucide) no hi són. */
const sortides = [...usades].sort();
console.log(`[lucide] la web en fa servir ${sortides.length}`);

/* El fitxer nou: el mateix `lucide.icons`, però amb només les icones
   que es fan servir. */
const dades = {};
for (const nom of sortides) dades[nom] = icons[nom];

const contingut = `/* lucide-icons.min.js · el subconjunt de Lucide que fa servir la web.
 *
 * Generat per \`tools/make-lucide.mjs\`: només hi ha les icones que
 * apareixen al codi (${sortides.length} de ${noms.length}), amb el
 * mateix format que la biblioteca sencera.
 *
 * La biblioteca original (\`lucide.min.js\`) es queda al repositori,
 * com a font per tornar-ho a generar.
 */
(function (a) {
    a.lucide = {
        icons: ${JSON.stringify(dades)}
    };
})(typeof globalThis !== 'undefined' ? globalThis : self);
`;

if (process.argv.includes('--check')) {
    const actual = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (actual !== contingut) {
        console.error('[lucide] el fitxer generat no coincideix: torna-ho a fer');
        process.exit(1);
    }
    console.log('[lucide] el fitxer generat és al dia');
} else {
    fs.writeFileSync(OUT, contingut);
    const kb = (Buffer.byteLength(contingut) / 1024).toFixed(1);
    console.log(`[lucide] ${OUT.replace(ROOT + path.sep, '')} · ${kb} KB`);
    console.log(`[lucide] icones: ${sortides.join(', ')}`);
}
