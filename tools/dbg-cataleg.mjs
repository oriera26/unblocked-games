// Debug: com es renderitzen les fitxes del catàleg i on hi ha la de GTA III?
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStaticServer } from '../server.js';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT_CDP = 9349;

const server = createStaticServer();
await new Promise((d) => server.listen(0, '127.0.0.1', d));
const base = `http://localhost:${server.address().port}`;

const profile = join(tmpdir(), 'edge-dbg2');
rmSync(profile, { recursive: true, force: true });
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT_CDP}`,
    `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1400,950', 'about:blank'],
    { stdio: ['ignore', 'pipe', 'pipe'] });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cdpJson = async (p) => (await fetch(`http://127.0.0.1:${PORT_CDP}${p}`)).json();
let v = null;
for (let i = 0; i < 40; i++) { try { v = await cdpJson('/json/version'); break; } catch { await sleep(500); } }
const target = (await cdpJson('/json/list')).find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);

let id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
    const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params }));
});
await new Promise((r) => ws.addEventListener('open', r));
ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
});
await send('Runtime.enable'); await send('Page.enable');

await send('Page.navigate', { url: `${base}/` });
await sleep(5000);

const r = await send('Runtime.evaluate', {
    expression: `JSON.stringify({
      total: document.querySelectorAll('[data-url]').length,
      gta: [...document.querySelectorAll('[data-url]')].filter(e => /gta/i.test(e.dataset.url)).map(e => e.dataset.url),
      sample: [...document.querySelectorAll('[data-url]')].slice(0,5).map(e => e.dataset.url),
      categories: [...document.querySelectorAll('[data-category], .category, .cat-tab, nav button')].slice(0,12).map(e => (e.dataset.category || e.textContent || '').trim().slice(0,20)),
      bodyHas: document.body.innerText.includes('Grand Theft Auto')
    })`, returnByValue: true
});
console.log(r.result.value);

ws.close(); edge.kill(); server.close(); process.exit(0);
