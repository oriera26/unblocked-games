/*!
 * loader.js · les dades grosses dels jocs de quenq viuen a catbox.
 *
 * El motor del joc (re3, VCSKY, recomp) és petit i viu al repositori, però
 * les dades del joc no: ocupen des de 111 MiB (GTA 3) fins a 4,8 GiB
 * (San Andreas), i el límit de GitHub Pages és d'1 GiB per lloc. Per això
 * les dades són parts `.tar.gz` pujades a catbox, i aquest fitxer les
 * baixa, les descomprimeix i les deixa a l'OPFS del navegador.
 *
 * Un cop instal·lades, el joc es llegeix de dins del navegador i no fa
 * cap petició a la xarxa: es pot jugar sense connexió.
 *
 * Com s'usa (des de la pàgina del joc):
 *
 *     <script src="../_mirror/loader.js" data-game="gta3"></script>
 *
 * El carregador posa un `fetch` al davant del del navegador: les peticions
 * que corresponen a un fitxer instal·lat es serveixen des de l'OPFS i la
 * resta passen a la xarxa com sempre.
 */

(function () {
    'use strict';

    const script = document.currentScript;
    if (!script) return;

    const GAME = script.dataset.game || '';
    const MIRROR_BASE = new URL('.', script.src);          // .../assets/games/_mirror/
    const GAMES_BASE = new URL('../', MIRROR_BASE);         // .../assets/games/
    const GAME_BASE = new URL(GAME + '/', GAMES_BASE);      // .../assets/games/gta3/
    const MANIFEST_URL = new URL('parts.json', GAME_BASE);

    /* --- estat ------------------------------------------------------- */

    const state = {
        game: GAME,
        status: 'idle',      // idle | manifest | downloading | ready | error
        loaded: 0,
        total: 0,
        files: 0,
        error: null
    };

    const listeners = new Set();

    function emit() {
        for (const fn of listeners) {
            try { fn(state); } catch (err) { console.warn('[mirror] listener:', err); }
        }
    }

    function setStatus(status, error) {
        state.status = status;
        if (error !== undefined) state.error = error;
        emit();
    }

    /* --- el requerint d'OPFS ----------------------------------------- */

    let opfsRoot = null;

    async function getRoot() {
        if (opfsRoot) return opfsRoot;
        if (!navigator.storage?.getDirectory) {
            throw new Error('Aquest navegador no té OPFS (navigator.storage.getDirectory).');
        }
        opfsRoot = await navigator.storage.getDirectory();
        return opfsRoot;
    }

    async function dirIn(base, path, create) {
        let dir = base;
        for (const part of path.split('/').filter(Boolean)) {
            dir = await dir.getDirectoryHandle(part, { create: !!create });
        }
        return dir;
    }

    async function dirFor(path, create) {
        return dirIn(await getRoot(), path, create);
    }

    /** Carpeta de la instal·lació actual dins de l'OPFS. */
    let installRoot = '';

    async function fileIn(path) {
        if (!installRoot) return null;
        try {
            const dir = await dirIn(await getRoot(), installRoot, false);
            const parts = path.split('/').filter(Boolean);
            const name = parts.pop();
            const parent = await dirIn(dir, parts.join('/'), false);
            const handle = await parent.getFileHandle(name);
            return await handle.getFile();
        } catch {
            return null;
        }
    }

    /* --- el que s'ha instal·lat -------------------------------------- */

    /** Paths (relatius) que hi ha dins l'OPFS, per saber què podem servir. */
    const installed = new Set();
    /** Paths que han d'arribar amb la instal·lació (del manifest). */
    const expected = new Set();
    /** Promise de la instal·lació; el `fetch` l'espera. */
    let readyPromise = null;
    /** Promise del manifest; el `fetch` l'espera abans de decidir. */
    let manifestPromise = null;
    let manifestLoaded = false;

    /* --- interfície d'avanç ------------------------------------------ */

    let overlay = null;
    let overlayBar = null;
    let overlayText = null;

    function ensureOverlay() {
        if (overlay) return;
        overlay = document.createElement('div');
        overlay.setAttribute('data-mirror-ui', '1');
        overlay.style.cssText = [
            'position:fixed', 'inset:auto 0 0 0', 'z-index:2147483000',
            'padding:10px 14px', 'font:13px/1.4 system-ui,sans-serif',
            'color:#fff', 'background:rgba(12,12,14,.92)',
            'display:flex', 'flex-direction:column', 'gap:6px',
            'pointer-events:none'
        ].join(';');

        const bar = document.createElement('div');
        bar.style.cssText = 'height:6px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden';
        const fill = document.createElement('div');
        fill.style.cssText = 'height:100%;width:0;background:#4ade80;transition:width .2s';
        bar.appendChild(fill);
        overlayBar = fill;

        overlayText = document.createElement('div');
        overlayText.textContent = 'Preparant la descàrrega...';

        overlay.append(overlayText, bar);
        (document.body || document.documentElement).appendChild(overlay);
    }

    function mb(bytes) {
        return `${(bytes / 1048576).toFixed(1)} MiB`;
    }

    function updateOverlay() {
        if (!overlay) return;
        if (state.status === 'ready') {
            overlay.remove();
            overlay = null;
            overlayBar = null;
            overlayText = null;
            return;
        }
        if (state.status === 'error') {
            overlayText.textContent = state.error ? `Error: ${state.error}` : 'Error';
            overlayBar.style.background = '#ef4444';
            return;
        }
        const pct = state.total ? Math.min(100, (state.loaded / state.total) * 100) : 0;
        overlayBar.style.width = `${pct}%`;
        overlayText.textContent = state.status === 'downloading'
            ? `Baixant les dades del joc... ${pct.toFixed(0)}% (${mb(state.loaded)} / ${mb(state.total)})`
            : 'Preparant la descàrrega...';
    }

    listeners.add(updateOverlay);

    /* --- tar ----------------------------------------------------------- */

    const BLOCK = 512;
    const decoder = new TextDecoder('utf-8');

    function readString(block, from, to) {
        const slice = block.subarray(from, to);
        let end = slice.indexOf(0);
        if (end < 0) end = slice.length;
        return decoder.decode(slice.subarray(0, end));
    }

    function readSize(block) {
        const raw = readString(block, 124, 136).trim();
        if (!raw) return 0;
        const value = parseInt(raw, 8);
        return Number.isFinite(value) ? value : 0;
    }

    /**
     * Descomprimeix una part `.tar.gz` i en escriu els fitxers a l'OPFS.
     *
     * El tar es llegeix a poc a poc: un bloc de 512 bytes per capçalera i
     * les dades del fitxer a continuació. No es carrega la part sencera a
     * memòria (una part pot ser de 190 MB comprimits i centenars de MB
     * descomprimits).
     */
    async function untarGz(response, destDir) {
        const reader = response.body
            .pipeThrough(new DecompressionStream('gzip'))
            .getReader();

        let buffer = new Uint8Array(0);
        let phase = 'header';
        let remaining = 0;
        let padding = 0;
        let written = 0;
        let writable = null;

        const append = (chunk) => {
            const merged = new Uint8Array(buffer.length + chunk.length);
            merged.set(buffer, 0);
            merged.set(chunk, buffer.length);
            buffer = merged;
        };

        const take = (n) => {
            const out = buffer.subarray(0, n);
            buffer = buffer.subarray(n);
            return out;
        };

        const closeFile = async () => {
            if (writable) {
                await writable.close();
                writable = null;
            }
        };

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            append(value);

            let progressed = true;
            while (progressed) {
                progressed = false;

                if (phase === 'header') {
                    if (buffer.length < BLOCK) break;
                    const header = take(BLOCK);
                    const name = readString(header, 0, 100);
                    const prefix = readString(header, 345, 500);
                    const type = String.fromCharCode(header[156]);
                    const size = readSize(header);
                    const path = prefix ? `${prefix}/${name}` : name;

                    if (type === '5') {
                        if (path) await dirIn(destDir, path, true);
                        progressed = true;
                        continue;
                    }

                    if (type !== '0' && type !== '\0' && type !== '') {
                        // enllaç, device, pax... no hi ha res a fer
                        remaining = size;
                        padding = (BLOCK - (size % BLOCK)) % BLOCK;
                        phase = (remaining || padding) ? 'skip' : 'header';
                        progressed = true;
                        continue;
                    }

                    if (!path) {
                        remaining = size;
                        padding = (BLOCK - (size % BLOCK)) % BLOCK;
                        phase = (remaining || padding) ? 'skip' : 'header';
                        progressed = true;
                        continue;
                    }

                    const slash = path.lastIndexOf('/');
                    const parent = slash > 0
                        ? await dirIn(destDir, path.slice(0, slash), true)
                        : destDir;
                    const handle = await parent.getFileHandle(
                        slash > 0 ? path.slice(slash + 1) : path,
                        { create: true }
                    );
                    writable = await handle.createWritable();
                    remaining = size;
                    written = 0;
                    installed.add(path);
                    state.files = installed.size;
                    padding = (BLOCK - (size % BLOCK)) % BLOCK;
                    phase = remaining ? 'data' : (padding ? 'skip' : 'header');
                    if (!remaining) await closeFile();
                    progressed = true;
                    continue;
                }

                if (phase === 'data') {
                    if (!buffer.length) break;
                    const n = Math.min(remaining, buffer.length);
                    const chunk = take(n);
                    await writable.write(chunk);
                    remaining -= n;
                    written += n;
                    state.loaded += n;
                    emit();
                    if (!remaining) {
                        await closeFile();
                        padding = (BLOCK - (written % BLOCK)) % BLOCK;
                        phase = padding ? 'skip' : 'header';
                    }
                    progressed = true;
                    continue;
                }

                if (phase === 'skip') {
                    if (padding) {
                        if (!buffer.length) break;
                        const n = Math.min(padding, buffer.length);
                        take(n);
                        padding -= n;
                    }
                    if (!padding) phase = 'header';
                    progressed = true;
                    continue;
                }
            }
        }

        await closeFile();
    }

    /* --- instal·lació -------------------------------------------------- */

    async function sha256Hex(text) {
        const data = new TextEncoder().encode(text);
        const digest = await crypto.subtle.digest('SHA-256', data);
        return [...new Uint8Array(digest)]
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
    }

    async function loadManifest() {
        const response = await fetch(MANIFEST_URL, { cache: 'no-store' });
        if (!response.ok) {
            throw new Error(`No s'ha trobat el manifest de les dades (HTTP ${response.status}).`);
        }
        const text = await response.text();
        const manifest = JSON.parse(text);
        for (const file of manifest.files || []) expected.add(file.rel);
        manifestLoaded = true;
        return { text, manifest };
    }

    async function install() {
        setStatus('manifest');
        ensureOverlay();

        const { text, manifest } = await manifestPromise;

        const parts = Array.isArray(manifest.parts) ? manifest.parts : [];
        if (!parts.length) {
            throw new Error("El manifest no té cap part. Encara no s'han pujat les dades a catbox.");
        }

        state.total = (manifest.files || []).reduce((sum, f) => sum + (f.size || 0), 0)
            || parts.reduce((sum, p) => sum + (p.size || 0), 0);

        const key = (await sha256Hex(text)).slice(0, 16);
        installRoot = `mirror/${GAME}/${key}`;
        const destDir = await dirFor(installRoot, true);

        // ja hi és?
        try {
            const marker = await destDir.getFileHandle('.installed');
            const info = JSON.parse(await (await marker.getFile()).text());
            if (info.key === key && info.files === (manifest.files || []).length) {
                for (const file of manifest.files || []) installed.add(file.rel);
                state.files = installed.size;
                state.loaded = state.total;
                setStatus('ready');
                return;
            }
        } catch {
            // no hi ha marca: s'ha d'instal·lar
        }

        setStatus('downloading');

        for (const part of parts) {
            const res = await fetch(part.url, { cache: 'no-store' });
            if (!res.ok || !res.body) {
                throw new Error(`No s'ha pogut baixar ${part.name} (HTTP ${res.status}).`);
            }
            await untarGz(res, destDir);
        }

        const marker = await destDir.getFileHandle('.installed', { create: true });
        const writable = await marker.createWritable();
        await writable.write(JSON.stringify({
            key,
            files: (manifest.files || []).length,
            at: Date.now()
        }));
        await writable.close();

        setStatus('ready');
    }

    /* --- el `fetch` del navegador, amb la còpia local al davant ------- */

    const nativeFetch = window.fetch.bind(window);

    const MIME = {
        wasm: 'application/wasm',
        js: 'text/javascript; charset=utf-8',
        mjs: 'text/javascript; charset=utf-8',
        json: 'application/json; charset=utf-8',
        css: 'text/css; charset=utf-8',
        txt: 'text/plain; charset=utf-8',
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        webp: 'image/webp',
        mp3: 'audio/mpeg',
        ogg: 'audio/ogg',
        wav: 'audio/wav'
    };

    function contentTypeFor(path) {
        const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
        return MIME[ext] || 'application/octet-stream';
    }

    function candidatePaths(url) {
        const out = [];
        let pathname;
        try {
            pathname = new URL(url, window.location.href).pathname;
        } catch {
            return out;
        }
        const gamePath = GAME_BASE.pathname;
        if (pathname.startsWith(gamePath)) {
            out.push(pathname.slice(gamePath.length));
        }
        out.push(pathname.replace(/^\/+/, ''));
        return out;
    }

    window.fetch = async function (input, init) {
        const url = typeof input === 'string' || input instanceof URL
            ? String(input)
            : input?.url;

        if (url && url !== MANIFEST_URL.href) {
            // fins que el manifest no s'ha llegit no es pot saber què és
            // local; s'espera (el manifest es llegeix amb el `fetch` original)
            if (!manifestLoaded && manifestPromise) {
                try { await manifestPromise; } catch { /* es decideix igual */ }
            }

            const candidates = candidatePaths(url);
            if (candidates.some((p) => expected.has(p) || installed.has(p))) {
                if (readyPromise) {
                    try { await readyPromise; } catch { /* es torna a provar */ }
                }
                const hit = candidates.find((p) => installed.has(p));
                if (hit) {
                    const file = await fileIn(hit);
                    if (file) {
                        return new Response(file, {
                            status: 200,
                            headers: { 'Content-Type': contentTypeFor(hit) }
                        });
                    }
                }
            }
        }

        return nativeFetch(input, init);
    };

    /* --- el mateix per a XMLHttpRequest (el motor de VC carrega els
           efectes de so amb XHR, no amb fetch) --------------------------- */

    function mirrorHit(url) {
        const candidates = candidatePaths(url);
        return candidates.find((p) => installed.has(p)) || null;
    }

    function setXhrResult(xhr, result) {
        for (const [key, value] of Object.entries(result)) {
            try {
                Object.defineProperty(xhr, key, {
                    configurable: true,
                    get: () => value,
                    set: () => {}
                });
            } catch { /* ja hi és */ }
        }
    }

    function fireXhr(xhr, type) {
        try { xhr.dispatchEvent(new Event(type)); } catch { /* ignore */ }
    }

    const origXhrOpen = XMLHttpRequest.prototype.open;
    const origXhrSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        this.__mirrorArgs = { method, url: String(url), async: rest[0] !== false };
        return origXhrOpen.call(this, method, url, ...rest);
    };

    XMLHttpRequest.prototype.send = function (body) {
        const args = this.__mirrorArgs;
        if (!args || args.async === false) return origXhrSend.call(this, body);

        (async () => {
            try {
                if (!manifestLoaded && manifestPromise) await manifestPromise;
            } catch { /* es decideix igual */ }

            let hit = null;
            try {
                const candidates = candidatePaths(args.url);
                if (candidates.some((p) => expected.has(p) || installed.has(p))) {
                    if (readyPromise) await readyPromise.catch(() => {});
                    hit = candidates.find((p) => installed.has(p)) || null;
                }
            } catch { /* no és mirror */ }

            if (!hit) return origXhrSend.call(this, body);

            const file = await fileIn(hit);
            if (!file) return origXhrSend.call(this, body);

            try {
                const buf = await file.arrayBuffer();
                setXhrResult(this, {
                    readyState: 4,
                    status: 200,
                    statusText: 'OK',
                    response: buf,
                    responseText: '',
                    responseURL: args.url
                });
                fireXhr(this, 'readystatechange');
                fireXhr(this, 'load');
                fireXhr(this, 'loadend');
            } catch {
                setXhrResult(this, {
                    readyState: 4,
                    status: 0,
                    statusText: '',
                    response: null,
                    responseText: '',
                    responseURL: args.url
                });
                fireXhr(this, 'readystatechange');
                fireXhr(this, 'error');
                fireXhr(this, 'loadend');
            }
        })();
    };

    /* --- arrencada ----------------------------------------------------- */

    manifestPromise = loadManifest().catch((err) => {
        manifestLoaded = true;
        throw err;
    });

    readyPromise = manifestPromise
        .then(() => install())
        .catch((err) => {
            console.error('[mirror]', err);
            setStatus('error', err?.message || String(err));
            throw err;
        });
    readyPromise.catch(() => {}); // el rebuig ja s'ha tractat

    window.MIRROR = {
        game: GAME,
        state,
        ready: readyPromise,
        on(fn) {
            listeners.add(fn);
            fn(state);
            return () => listeners.delete(fn);
        },
        /** Esborra la còpia instal·lada i torna a baixar-la. */
        async reinstall() {
            try {
                const root = await getRoot();
                await root.removeEntry(`mirror/${GAME}`, { recursive: true });
            } catch { /* potser no existia */ }
            installed.clear();
            location.reload();
        }
    };

    window.dispatchEvent(new CustomEvent('mirror:start'));
})();
