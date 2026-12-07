/*
 * test-embed-quenq.mjs · prova de la cadena d'incrustació amb CDP.
 *
 *  1. Serv el lloc des de http://localhost (l'origen que Quenq deixa
 *     requendrar) i obre les pàgines de GTA III, Vice City i San Andreas.
 *  2. Comprova que el navegador NO rebutja el requadre (cap error de CSP
 *     frame-ancestors) i que el joc es veu dins del requadre.
 *
 * Sense Chromium de Playwright: es fa servir l'Edge instal·lat amb el
 * protocol de DevTools.
 */
import { spawn } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStaticServer } from '../server.js';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT_CDP = 9345;
const WAIT = Number(process.env.EMBED_WAIT || 20000);

/* --- el servidor del lloc --------------------------------------------- */

const server = createStaticServer();
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const sitePort = server.address().port;
const base = `http://localhost:${sitePort}`;   // 'localhost', no 127.0.0.1

/* --- l'Edge headless --------------------------------------------------- */

const profile = join(tmpdir(), 'edge-embed-profile');
rmSync(profile, { recursive: true, force: true });

const edge = spawn(EDGE, [
    '--headless=new',
    `--remote-debugging-port=${PORT_CDP}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-features=msEdgeFirstRunExperience',
    '--window-size=1400,950',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    'about:blank'
], { stdio: ['ignore', 'pipe', 'pipe'] });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cdpJson(path) {
    const res = await fetch(`http://127.0.0.1:${PORT_CDP}${path}`);
    return res.json();
}

let version = null;
for (let i = 0; i < 40; i++) {
    try { version = await cdpJson('/json/version'); break; } catch { await sleep(500); }
}
if (!version) {
    console.log('!! Edge no ha arrencat');
    edge.kill();
    process.exit(1);
}

const targets = await cdpJson('/json/list');
const target = targets.find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);

let msgId = 0;
const pending = new Map();
const events = [];

const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    ws.send(JSON.stringify(msg));
});

await new Promise((r) => ws.addEventListener('open', r));

ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
        else p.resolve(msg.result);
        return;
    }
    events.push(msg);
});

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');

/* --- la prova ---------------------------------------------------------- */

let failures = 0;
const ok = (name, cond, extra = '') => {
    if (!cond) failures++;
    console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
};

for (const game of ['gta3', 'vicecity', 'sanandreas']) {
    events.length = 0;
    await send('Page.navigate', { url: `${base}/assets/games/${game}.html` });
    await sleep(WAIT);

    const errors = events
        .filter((e) => e.method === 'Log.entryAdded' && e.params.entry.level === 'error')
        .map((e) => e.params.entry.text);
    const csp = errors.filter((t) => /frame-ancestors/i.test(t));

    ok(`${game}: el navegador no rebutja el requadre (CSP)`, csp.length === 0,
        csp.length ? csp[0].slice(0, 140) : '');

    // El joc de Quenq és un requadre fora de procés (OOPIF): té el seu propi
    // target, i s'hi connecta per llegir-ne el contingut.
    const targets = await send('Target.getTargets');
    const gameTarget = targets.targetInfos.find(
        (t) => t.type === 'iframe' && /quenq\.com/.test(t.url));
    ok(`${game}: el requadre ha carregat l'adreça del joc`,
        !!gameTarget, gameTarget?.url || '(cap target)');

    let text = '';
    if (gameTarget) {
        const attached = await send('Target.attachToTarget', {
            targetId: gameTarget.targetId, flatten: true
        });
        const sessionId = attached.sessionId;
        await send('Runtime.enable', {}, sessionId);
        const r = await send('Runtime.evaluate', {
            expression: 'document.body ? document.body.innerText : ""',
            returnByValue: true
        }, sessionId);
        text = r.result?.value || '';
        await send('Target.detachFromTarget', { sessionId }).catch(() => {});
    }
    ok(`${game}: el joc es veu dins del requadre`, text.trim().length > 0,
        JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 60)));

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`test-embed-${game}.png`, Buffer.from(shot.data, 'base64'));
}

/* --- cas B: l'origen NO té permís per requendrar ------------------------ */

console.log('\n--- cas B: origen fora de la llista blanca (el cas real fins que\n'
    + '    Quenq afegeixi el domini) ---');

events.length = 0;
await send('Page.navigate', { url: `http://127.0.0.1:${sitePort}/assets/games/sanandreas.html` });
await sleep(8000);

const blockedErrors = events
    .filter((e) => e.method === 'Log.entryAdded' && e.params.entry.level === 'error')
    .map((e) => e.params.entry.text);
ok('cas B: el navegador rebutja el requadre (frame-ancestors)',
    blockedErrors.some((t) => /frame-ancestors/i.test(t)));

const state = await send('Runtime.evaluate', {
    expression: `JSON.stringify({
      href: document.getElementById('ug-open')?.getAttribute('href'),
      visible: !!document.getElementById('ug-open')?.offsetParent,
      barHidden: document.getElementById('ug-bar')?.classList.contains('is-hidden')
    })`,
    returnByValue: true
});
const st = JSON.parse(state.result.value);
ok('cas B: hi ha el botó "Obrir a Quenq" a la vista',
    st.visible === true && /quenq\.com\/apps\/san-andreas/.test(st.href || ''), st.href || '(cap href)');

const shotB = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync('test-embed-bloquejat.png', Buffer.from(shotB.data, 'base64'));

/* --- cas C: el flux del catàleg ----------------------------------------- */

console.log('\n--- cas C: el catàleg obre el joc ---');

await send('Page.navigate', { url: `${base}/` });
await sleep(3000);

// El catàleg carrega les fitxes a poc a poc (scroll infinit): cal arribar
// fins on són les jocs de GTA.
let found = false;
for (let i = 0; i < 80 && !found; i++) {
    const r = await send('Runtime.evaluate', {
        expression: `(() => {
          const el = document.querySelector('[data-url="gta3.html"]');
          if (el) { el.scrollIntoView({ block: 'center' }); return 'found'; }
          const box = document.getElementById('scrollContainer') || document.scrollingElement;
          box.scrollTop = box.scrollHeight;
          return 'more';
        })()`,
        returnByValue: true
    });
    found = r.result.value === 'found';
    if (!found) await sleep(350);
}
ok('cas C: la fitxa de GTA III és al catàleg', found);

if (found) {
    await send('Runtime.evaluate', {
        expression: `document.querySelector('[data-url="gta3.html"]').click()`
    });
}

await sleep(9000);
const frameSrc = await send('Runtime.evaluate', {
    expression: `document.getElementById('gameIframe')?.getAttribute('src') || ''`,
    returnByValue: true
});
ok('cas C: la fitxa obre la pàgina del joc', /gta3\.html/.test(frameSrc.result.value),
    frameSrc.result.value || '(cap src)');

const shotC = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync('test-embed-cataleg.png', Buffer.from(shotC.data, 'base64'));

console.log(failures ? `\n${failures} comprovacions fallides` : '\nTotes les comprovacions correctes');
ws.close();
edge.kill();
server.close();
process.exit(failures ? 1 : 0);
