/*
 * test-embeds.mjs · prova de les pàgines d'incrustació amb CDP.
 *
 * Per cada joc:
 *   1. s'obre la pàgina local del joc;
 *   2. es prem el botó "Start" del requadre (el que veu l'usuari);
 *   3. es comprova que el joc s'ha carregat dins del requadre.
 *
 * Sense Chromium de Playwright: es fa servir l'Edge instal·lat amb el
 * protocol de DevTools. Els jocs externs són requadres fora de procés
 * (OOPIF), així que s'hi connecta pel seu propi target.
 */
import { spawn } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStaticServer } from '../server.js';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT_CDP = 9351;
const WAIT = Number(process.env.EMBED_WAIT || 12000);

const GAMES = [
    { file: 'gta3.html', host: 'ported2browser.app', game: /browsergames|iii\.quenq/ },
    { file: 'vicecity.html', host: 'ported2browser.app', game: /pizzaedition|vc\.quenq/ },
    { file: 'sanandreas.html', host: 'ported2browser.app', game: /pages\.dev|san\.quenq/ },
    { file: 'gta5.html', host: 'ported2browser.app', game: /playgta5/ },
    { file: 'gta-liberty-city-stories.html', host: 'ported2browser.app', game: /pages\.dev/ },
    { file: 'gta2.html', host: 'ported2browser.app', game: /browsergames/ },
    { file: 'rocket-league.html', host: 'ported2browser.app', game: /wasm\.rip/ },
    { file: 'zelda-ocarina-of-time.html', host: 'ported2browser.app', game: /browsergames/ },
    { file: 'hollow-knight.html', host: 'ported2browser.app', game: /browsergames/ },
    { file: 'escape-road-3.html', host: 'gamea.azgame.io', game: /gamea\.azgame\.io/ }
];

/* --- el servidor del lloc --------------------------------------------- */

const server = createStaticServer();
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const sitePort = server.address().port;
const base = `http://localhost:${sitePort}`;

/* --- l'Edge headless --------------------------------------------------- */

const profile = join(tmpdir(), 'edge-embeds-profile');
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

const target = (await cdpJson('/json/list')).find((t) => t.type === 'page');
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

/* --- eines ------------------------------------------------------------- */

const targets = async () => {
    const t = await send('Target.getTargets');
    return t.targetInfos.filter((x) => x.type === 'iframe' || x.type === 'page');
};

async function inFrame(targetInfo, expression) {
    const attached = await send('Target.attachToTarget', {
        targetId: targetInfo.targetId, flatten: true
    });
    const sessionId = attached.sessionId;
    try {
        await send('Runtime.enable', {}, sessionId);
        const r = await send('Runtime.evaluate', {
            expression, returnByValue: true, awaitPromise: true
        }, sessionId);
        return r.result?.value;
    } finally {
        await send('Target.detachFromTarget', { sessionId }).catch(() => {});
    }
}

let failures = 0;
const ok = (name, cond, extra = '') => {
    if (!cond) failures++;
    console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
};

/* --- la prova ---------------------------------------------------------- */

for (const game of GAMES) {
    events.length = 0;
    await send('Page.navigate', { url: `${base}/assets/games/${game.file}` });
    await sleep(6000);

    // 1. el requadre del servei extern s'ha carregat?
    let frames = await targets();
    const host = frames.find((f) => f.url.includes(game.host));
    ok(`${game.file}: el requadre carrega ${game.host}`, !!host,
        host ? host.url.slice(0, 70) : 'cap requadre');

    if (host) {
        // 2. es prem "Start" (el botó que veu l'usuari), si n'hi ha.
        const clicked = await inFrame(host, `(() => {
            const b = document.querySelector('#start-embed, #start-game');
            if (!b) return 'no-start';
            b.disabled = false;
            b.click();
            return 'clic';
        })()`);
        await sleep(WAIT);
    }

    // 3. el joc és dins d'un requadre fills?
    frames = await targets();
    const inner = frames.find((f) => game.game.test(f.url));
    ok(`${game.file}: el joc s'ha carregat dins del requadre`, !!inner,
        inner ? inner.url.slice(0, 70) : 'cap joc');

    if (inner) {
        const info = await inFrame(inner, `JSON.stringify({
            title: document.title,
            canvas: document.querySelectorAll('canvas').length,
            text: (document.body ? document.body.innerText : '').replace(/\\s+/g,' ').trim().slice(0, 70),
            ready: document.readyState
        })`);
        let parsed = {};
        try { parsed = JSON.parse(info); } catch { parsed = { raw: String(info).slice(0, 80) }; }
        const alive = parsed.canvas > 0 || (parsed.text && parsed.text.length > 0);
        ok(`${game.file}: el joc té contingut`, !!alive,
            `canvas=${parsed.canvas} ready=${parsed.ready} ${JSON.stringify(parsed.text || '')}`);
    }

    const errors = events
        .filter((e) => e.method === 'Log.entryAdded' && e.params.entry.level === 'error')
        .map((e) => e.params.entry.text);
    const csp = errors.filter((t) => /frame-ancestors/i.test(t));
    ok(`${game.file}: el navegador no rebutja el requadre`, csp.length === 0,
        csp.length ? csp[0].slice(0, 120) : '');

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`test-embed-${game.file.replace('.html', '')}.png`,
        Buffer.from(shot.data, 'base64'));
}

console.log(failures ? `\n${failures} comprovacions fallides` : '\nTotes les comprovacions correctes');
ws.close();
edge.kill();
server.close();
process.exit(failures ? 1 : 0);
