// Depuració ràpida: què diu el navegador de la nostra pàgina d'incrustació?
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStaticServer } from '../server.js';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT_CDP = 9346;

const server = createStaticServer();
await new Promise((d) => server.listen(0, '127.0.0.1', d));
const base = `http://localhost:${server.address().port}`;

const profile = join(tmpdir(), 'edge-dbg-profile');
rmSync(profile, { recursive: true, force: true });
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT_CDP}`,
    `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1200,800', 'about:blank'],
    { stdio: ['ignore', 'pipe', 'pipe'] });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cdpJson = async (p) => (await fetch(`http://127.0.0.1:${PORT_CDP}${p}`)).json();

let version = null;
for (let i = 0; i < 40; i++) { try { version = await cdpJson('/json/version'); break; } catch { await sleep(500); } }
const target = (await cdpJson('/json/list')).find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);

let id = 0; const pending = new Map(); const logs = [];
const send = (method, params = {}) => new Promise((res, rej) => {
    const mid = ++id; pending.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params }));
});
await new Promise((r) => ws.addEventListener('open', r));
ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
    if (m.method === 'Runtime.consoleAPICalled') logs.push(`[console.${m.params.type}] ` + (m.params.args || []).map((a) => a.value ?? a.description ?? a.type).join(' '));
    if (m.method === 'Log.entryAdded') logs.push(`[log.${m.params.entry.level}] ${m.params.entry.text} (${m.params.entry.source})`);
    if (m.method === 'Runtime.exceptionThrown') logs.push(`[excepció] ${m.params.exceptionDetails?.text} ${m.params.exceptionDetails?.exception?.description || ''}`);
    if (m.method === 'Network.loadingFailed') logs.push(`[network] ${m.params.errorText} ${m.params.type} ${m.params.blockedReason || ''}`);
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) logs.push(`[${m.params.response.status}] ${m.params.response.url}`);
});
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Network.enable');

await send('Page.navigate', { url: `${base}/assets/games/gta3.html` });
await sleep(8000);

const ev = await send('Runtime.evaluate', {
    expression: `JSON.stringify({
      game: document.body.dataset.game,
      frameSrc: document.getElementById('ug-frame')?.getAttribute('src'),
      frameSrcProp: document.getElementById('ug-frame')?.src,
      hasEmbedJs: typeof window.MIRROR,
      loading: !!document.getElementById('ug-loading'),
      scripts: [...document.scripts].map(s => s.src || 'inline')
    })`, returnByValue: true
});
console.log('ESTAT:', ev.result.value);
console.log('\nLOGS:');
for (const l of logs) console.log(' ', String(l).slice(0, 300));

ws.close(); edge.kill(); server.close(); process.exit(0);
