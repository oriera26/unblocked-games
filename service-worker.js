/* ============================================================
   SERVICE WORKER · ulaGames
   ============================================================ */

/* Els placeholders (LQIP) van amb la seva pròpia cau: són minúsculs
   i no canvien, però la versió canvia quan es regenereen. */
const LQIP_CACHE = 'lqip-v2';
const OFFLINE_CACHE = 'ula-offline-games';

/* Sostres de les caches. `cache.put()` no té límit i, sense podar-les,
   les caches de jocs i d'assets creixien indefinidament a cada visita.
   Es trauen les entrades més antigues (la Cache API retorna les claus en
   ordre d'inserció, que és el més a prop d'un LRU que hi ha). */
const GAMES_CACHE_MAX = 40;
const RUNTIME_CACHE_MAX = 80;

/* Els jocs que passen d'aquest pes no s'emmagatzemen sols: obrir un
   client de 70 MB ompliria la cau sense que l'usuari hagi demanat res, i
   aquests jocs ja es tornen a baixar a demanda cada cop que es juguen.
   El comptatge es fa sobre el cos descomprimit de debò: la
   `content-length` de GitHub Pages mesura la mida comprimida. */
const GAMES_CACHE_MAX_BYTES = 20 * 1024 * 1024;

/* Frescor de les imatges del catàleg. Dins d'aquesta finestra la cau
   mana i no es toca la xarxa; passada, es revalida de fons. Sense això,
   cada vista tornava a demanar cada portada (el servidor local envia
   `no-cache` i el navegador no té res a què agafar-se). */
const IMAGE_REVALIDATE_MS = 24 * 60 * 60 * 1000;

/**
 * Tot es resol respecte d'aquest mateix fitxer.
 *
 * El mateix lloc es publica a l'arrel (server.js local, Electron) i a un
 * subdirectori (GitHub Pages el serveix a /unblocked-games/). Un path que
 * comença per `/` apuntaria sempre a l'arrel del domini i, allà dalt,
 * precachejaria 404 i cauria offline. Resolt contra `self.location`, en
 * canvi, funciona als dos llocs sense cap configuració.
 */
const rel = (path) => new URL(path, self.location.href).href;

/** Carpeta dels jocs, tal com es veu a l'URL d'aquesta publicació. */
const GAMES_PATH = new URL('./assets/games/', self.location.href).pathname;

/**
 * Carpeta dels jocs offline. Es reconeix pel camí perquè el SW no
 * coneix el catàleg: aquests jocs es serveixen des de la cau pròpia,
 * sense el pedaç de volum (seria llegir 50 MB de text a cada obertura)
 * i sense desar-los automàticament a la xarxa.
 */
const OFFLINE_GAMES_PATH = new URL('./assets/offline/', self.location.href).pathname;

/**
 * Els jocs offline que no viuen al lloc publicat: on es baixen.
 *
 * El lloc publicat a GitHub Pages té un límit d'1 GB i els sis jocs
 * offline ocupen 220 MB. Al lloc web es baixen des del mateix
 * repositori, amb `raw.githubusercontent.com` (CORS obert, sense ocupa
 * espai al lloc); un cop baixats, el SW els serveix des de la memòria
 * cau i el joc funciona sense xarxa, com sempre.
 *
 * El mateix mapa és a `assets/js/offline-sources.js`, que en seria el
 * mòdul ES. El SW no pot importar mòduls, així que el porta escrit a mà:
 * `tools/check-all.mjs` (comprovació 13) avisa si els dos deixen de
 * coincidir.
 */
const OFFLINE_SOURCES = {
    '1v1.lol.html':
        'https://raw.githubusercontent.com/oriera26/unblocked-games/main/assets/offline/1v1.lol.html',
    'escaperoad.html':
        'https://raw.githubusercontent.com/oriera26/unblocked-games/main/assets/offline/escaperoad.html',
    'granny.html':
        'https://raw.githubusercontent.com/oriera26/unblocked-games/main/assets/offline/granny.html',
    'papascheeseria.html':
        'https://raw.githubusercontent.com/oriera26/unblocked-games/main/assets/offline/papascheeseria.html',
    'rocketsoccerderby.html':
        'https://raw.githubusercontent.com/oriera26/unblocked-games/main/assets/offline/rocketsoccerderby.html',
    'subwaysurfershavana.html':
        'https://raw.githubusercontent.com/oriera26/unblocked-games/main/assets/offline/subwaysurfershavana.html'
};

/**
 * L'adreça del repositori d'un joc offline, si en té.
 *
 * @param {string} pathname camí del joc dins del lloc
 * @returns {string|null}
 */
function offlineSourceFor(pathname) {
    if (typeof pathname !== 'string') return null;
    const match = pathname.match(/assets\/offline\/([^/?#]+)$/);
    if (!match) return null;
    return OFFLINE_SOURCES[match[1]] || null;
}

/**
 * El pedaç de volum que corre dins de cada joc.
 *
 * S'insereix a l'HTML del joc abans que cap dels seus scripts, que és
 * l'únic moment en què es pot interceptar el so de Web Audio. El camí és
 * absolut perquè l'HTML el resol contra la URL del joc
 * (`assets/games/...`), no contra la d'aquest fitxer.
 */
const VOLUME_SRC = new URL('./assets/js/game-volume.js', self.location.href).href;

/** Marca que deixa el pedaç al document, per no ficar-lo dues vegades. */
const VOLUME_TAG_ID = '__ulaVolumeTag';

/* Recursos essencials per funcionar offline.

   Els CSS hi són perquè, sense ells, la primera visita sense xarxa
   mostraria index.html sense estil. offline.js també, que la pàgina
   «sense connexió» no pot córrer amb scripts en línia. */
const PRECACHE_URLS = [
    './',
    './index.html',
    './offline.html',
    './manifest.json',
    './assets/css/main.css',
    './assets/css/layout.css',
    './assets/css/components.css',
    './assets/css/skeleton.css',
    './assets/css/boot.css',
    './assets/css/responsive.css',
    './assets/css/social.css',
    './assets/css/social-notify.css',
    './assets/css/lqip.css',
    './assets/css/fonts.css',
    './assets/js/gameList.js',
    './assets/js/gameList-ugs.js',
    './assets/js/game-names.js',
    './assets/js/lqip.js',
    './assets/js/remote-assets.js',
    './assets/js/offline-sources.js',
    './assets/js/main.js',
    './assets/js/grid-fit.js',
    './assets/js/nav-menu.js',
    './assets/js/game-volume.js',
    './assets/js/offline.js',
    './assets/js/boot-watch.js',
    './assets/vendor/lucide-icons.min.js',
    './assets/images/orb-blurred.webp',
    './assets/icons/icon-256x256.png',
    './assets/icons/icon-512x512.png',
    './assets/icons/icon-large-dark.webp',
    './assets/icons/icon-large-light.webp'
];

/** Versió que s'usa si version.json no es pot llegir. */
const FALLBACK_VERSION = 'ula-v1.0.0';

/**
 * Llegeix la versió des de version.json (comú amb l'app).
 * S'executa una sola vegada a l'instal·lació.
 *
 * Cal comprovar `resp.ok` i que el cos siga JSON de debò: quan el fitxer
 * no existeix, GitHub Pages respon 404 amb la pàgina d'error en HTML i
 * `resp.json()` petava amb «Unexpected token '<'». Amb `resp.ok` es
 * detecta abans i el fallback queda net.
 */
let CACHE_VERSION = null;

async function loadCacheVersion() {
    if (CACHE_VERSION) return CACHE_VERSION;
    try {
        const resp = await fetch(rel('./version.json'), { cache: 'no-store' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const text = await resp.text();
        if (!text.trimStart().startsWith('{')) throw new Error('la resposta no és JSON');
        const data = JSON.parse(text);
        CACHE_VERSION = data.version || FALLBACK_VERSION;
    } catch (e) {
        console.warn('[SW] No s\'ha pogut llegir version.json, usant fallback', e);
        CACHE_VERSION = FALLBACK_VERSION;
    }
    return CACHE_VERSION;
}

/**
 * Marca una promesa com a feina de fons de l'esdeveniment sense que un
 * rebuig puga tombar la resposta que es lliura al navegador.
 *
 * `waitUntil` només pot allargar la vida de l'esdeveniment mentre aquest
 * encara és viu; si ja no ho és, la feina de fons es deixa córrer igual.
 */
function keepAlive(event, work) {
    const safe = Promise.resolve(work).catch(() => {});
    try {
        event.waitUntil(safe);
    } catch {
        /* l'esdeveniment ja no és extensible: no hi ha res a fer */
    }
    return safe;
}

/**
 * Obté els noms de cache actualitzats amb la versió actual.
 */
async function getCacheNames() {
    const version = await loadCacheVersion();
    return {
        static: version + '-static',
        games: version + '-games',
        runtime: version + '-runtime'
    };
}

/**
 * Les caches que porten la versió al nom.
 *
 * Són les que es buiden quan hi ha contingut nou. Els jocs desats
 * (`ula-offline-games`) i els LQIP (`lqip-v1`) no en tenen i no es
 * toquen: no tenen res a veure amb la versió del catàleg.
 *
 * @param {string} key
 * @returns {boolean}
 */
function isVersionedCache(key) {
    return /^ula-v.*-(static|games|runtime)$/.test(key);
}

/**
 * `version.json` sempre va a la xarxa.
 *
 * És el fitxer que diu quina versió hi ha desplegada. Si se servís
 * des de la memòria cau, la comparació de versions no serviria de
 * res: la pàgina compararia el fitxer vell amb el fitxer vell i
 * creuria que tot és al dia.
 *
 * @param {Request} request
 * @param {FetchEvent} event
 */
async function serveVersion(request, event) {
    try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response && response.ok) {
            const copy = response.clone();
            keepAlive(event, caches.open(LQIP_CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
    } catch (err) {
        const cached = await caches.match(request, { ignoreVary: true });
        if (cached) return cached;
        return new Response(JSON.stringify({ version: FALLBACK_VERSION }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

/**
 * Precacha els recursos essencials.
 */
async function precacheResources() {
    const { static: staticCache } = await getCacheNames();
    const cache = await caches.open(staticCache);
    const failures = [];
    await Promise.all(
        PRECACHE_URLS.map(async (url) => {
            try {
                await cache.add(url);

                /* `cache.add()` no s'hi fixa: hi desa el cos tal qual,
                   encara que sigui de zero bytes. GitHub Pages deixa a la
                   seva CDN entrades buides just després d'un
                   desplegament, i un `index.html` buit a la cau deixa el
                   lloc sense catalleg fins que la versió de la cache
                   canvia. Aquí es mira què ha quedat desat i, si és
                   buit, es treu: l'HTML i els mòduls tornaran de la
                   xarxa, que és on estan bé. */
                const desada = await cache.match(url);
                if (desada) {
                    const cos = await desada.arrayBuffer();
                    if (!cos.byteLength) {
                        await cache.delete(url);
                        throw new Error('la resposta és buida');
                    }
                }
            } catch (err) {
                failures.push(url);
                await cache.delete(url).catch(() => {});
                console.warn('[SW] No s\'ha pogut precachejar:', url, err);
            }
        })
    );
    if (failures.length) {
        console.warn(`[SW] precache incomplet (${failures.length}):`, failures.join(', '));
    }
}

/**
 * Neteja caches antigues (només les que no són les actuals).
 */
async function cleanupOldCaches() {
    const { static: staticCache, games: gamesCache, runtime: runtimeCache } = await getCacheNames();
    const keys = await caches.keys();
    await Promise.all(
        keys
            .filter(
                (key) =>
                    key.startsWith('ula-') &&
                    key !== staticCache &&
                    key !== gamesCache &&
                    key !== runtimeCache &&
                    key !== OFFLINE_CACHE &&
                    key !== LQIP_CACHE
            )
            .map((key) => caches.delete(key))
    );
    await self.clients.claim();
}

/* ============================================================
   INSTALL · Precache
   ============================================================ */
self.addEventListener('install', (event) => {
    event.waitUntil(
        precacheResources()
            .then(() => self.skipWaiting())
    );
});

/* ============================================================
   ACTIVATE · Neteja caches antigues
   ============================================================ */
self.addEventListener('activate', (event) => {
    event.waitUntil(cleanupOldCaches());
});

/**
 * Posició just després de l'etiqueta d'obertura del `<head>`.
 *
 * Si no n'hi ha, es fa servir el `<!doctype>`: inserir abans del
 * doctype posaria el document en mode quirks i el joc sortiria tot
 * torçat. I si no hi ha cap dels dos, no s'insereix res — millor un
 * joc sense control de volum que un joc trencat.
 */
function headEndIndex(html) {
    const head = html.match(/<head(?:\s[^>]*)?>/i);
    if (head) return head.index + head[0].length;

    const doctype = html.match(/<!doctype[^>]*>/i);
    if (doctype) return doctype.index + doctype[0].length;

    return -1;
}

/**
 * Lliura un joc amb el pedaç de volum dins del seu HTML.
 *
 * La resposta es llegeix i es torna a construir amb una línia més; el
 * que es desa a la cache és el fitxer original, així que el pedaç es
 * reinserta cada cop i mai no es pot encabir dues vegades.
 *
 * Qualsevol error torna la resposta tal com ve: un joc sense pedaç és
 * un joc que no es pot abaixar de volum, que és molt millor que un joc
 * que no s'obre.
 *
 * @param {Request} request
 * @param {URL} url
 */
async function serveGame(request, url, event) {
    const { games: gamesCache } = await getCacheNames();
    const cache = await caches.open(gamesCache);
    let response = await cache.match(request);

    if (!response) {
        try {
            response = await fetch(request);
        } catch (err) {
            // Sense xarxa: si hi ha una còpia (encara que siga d'un altre
            // query) es lliura; si no, un error de debò.
            return (await caches.match(request)) || Response.error();
        }
        if (response && response.ok) {
            keepAlive(event, storeGame(cache, gamesCache, request, response.clone()));
        }
    }

    return (await withVolumeTag(response, url)) || Response.error();
}

async function withVolumeTag(response, url) {
    try {
        if (!response) return Response.error();
        if (!response.ok) return response;

        const type = response.headers.get('content-type') || '';
        const isHtml = /\.(html?|xhtml)$/i.test(url.pathname) || type.includes('text/html');
        if (!isHtml) return response;

        const html = await response.text();
        const at = headEndIndex(html);
        const tag = `<script src="${VOLUME_SRC}" id="${VOLUME_TAG_ID}"></scr` + 'ipt>';

        const patched = at >= 0 && !html.includes(VOLUME_TAG_ID)
            ? html.slice(0, at) + tag + html.slice(at)
            : html;

        const headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.delete('content-encoding');

        /* Els jocs s'encuen des del catàleg, que és una pàgina aïllada
         * (`Cross-Origin-Embedder-Policy`). En una pàgina així, el
         * navegador només deixa carregar un document que també declari la
         * seva política d'aïllament i en permeti el framing.
         *
         * Les pàgines nostres que encauen un joc d'un altre domini
         * (`ug-frame`) NO s'aïllen: el requadre interior es carregaria en
         * un context sense galetes i el joc hi perdria les partides en
         * recarregar el catàleg. Quan el catàleg sí que és aïllat
         * (`?isolated=1`), el requadre interior rep l'atribut
         * `credentialless` (`embed.js`) i el joc es carrega igual. */
        headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
        headers.set('Cross-Origin-Opener-Policy', 'same-origin');
        if (!patched.includes('ug-frame') || wantsIsolatedShell(url.href)) {
            headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
        }

        /* Aïllament entre orígens (cross-origin isolation).
         *
         * alguns jocs (GTA San Andreas, GTA Liberty City Stories) fan servir
         * fils compartits (`SharedArrayBuffer`) i el navegador només els
         * deixa executar en una pàgina "cross-origin isolated": una pàgina
         * de dalt amb `Cross-Origin-Opener-Policy` i
         * `Cross-Origin-Embedder-Policy`. GitHub Pages no permet posar
         * capçaleres, però el service worker sí que pot: si la URL del joc
         * porta `?coi=1`, la resposta s'hi serveix amb aquestes capçaleres
         * i la pestanya nova on s'obre el joc queda aïllada. */
        if (url.searchParams.has('coi')) {
            headers.set('Cross-Origin-Opener-Policy', 'same-origin');
            headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
            headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
        }

        return new Response(patched, {
            status: response.status,
            statusText: response.statusText,
            headers
        });
    } catch (err) {
        console.warn('[SW] No s\'ha pogut insertar el pedaç de volum:', err);
        return response;
    }
}

/* ============================================================
   OFFLINE · jocs grossos que només es baixen a petició
   ============================================================ */

/**
 * Serveix un joc offline des de la seva cau, si hi és.
 *
 * Si no hi és, es deixa passar la xarxa sense desar-lo: aquests jocs
 * només s'incorporen a la cau amb `DOWNLOAD_OFFLINE`, quan l'usuari ho
 * demana. Així navegar pel catàleg no baixa 50 MB.
 *
 * Sense pedaç de volum a propòsit: inserir-ho obligaria a llegir el
 * fitxer sencer com a text. `game-volume.js` ja sap injectar-se des de
 * la pàgina mare quan el SW no l'hi ha posat.
 */
async function serveOffline(request) {
    const cache = await caches.open(OFFLINE_CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;

    /* El joc no és a la cau. Si no es publica al lloc (els grans van al
       repositori), es baixa de allí, es desa a la cau i es serveix. */
    const url = new URL(request.url);
    const source = offlineSourceFor(url.pathname);
    if (source) {
        try {
            const response = await fetch(source, { cache: 'no-store' });
            if (response.ok) {
                /* El repositori serveix el HTML com a text; nosaltres el
                   servim com a document, que és el que el navegador ha
                   de dibuixar. Es serveix en streaming: el joc comença a
                   pintar abans d'haver baixat els 38 MB sencers. */
                const body = response.body;
                if (!body) {
                    const buffer = await response.arrayBuffer();
                    const storable = new Response(buffer, { status: 200, headers: { 'Content-Type': 'text/html' } });
                    await cache.put(request, storable.clone());
                    return storable;
                }
                const storable = new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' } });
                const perLaCau = storable.clone();
                await cache.put(request, perLaCau);
                return storable;
            }
        } catch {
            /* sense xarxa no hi ha res a fer */
        }
        return Response.error();
    }

    try {
        return await fetch(request);
    } catch {
        return (await caches.match(request)) || Response.error();
    }
}

/** Envia un missatge al client que ha demanat la baixada. */
function postToClient(client, data) {
    try {
        if (client && client.postMessage) client.postMessage(data);
    } catch {
        /* el client pot haver-se tancat */
    }
}

/**
 * Baixa un joc offline amb avenç i el desa a la cau.
 *
 * El cos es compta mentre passa i s'entrega a la cau tal qual, sense
 * retenir-lo sencer a memòria. Abans s'acumulaven tots els trossos en un
 * array i al final es feia un Blob: per un joc de 50 MB aixñó volia dir
 * uns 50 MB a RAM (o més, si el Blob copiava). Els avisos de progrés es
 * limiten per temps perquè un fitxer gran no generi milers de missatges.
 */
async function downloadOffline(absUrl, client) {
    try {
        const cache = await caches.open(OFFLINE_CACHE);

        /* D'on es baixa: del lloc mateix (jocs locals) o del repositori
           (els que no es publiquen perquè són massa grossos). */
        const path = new URL(absUrl).pathname;
        const source = offlineSourceFor(path);
        const from = source || absUrl;

        const response = await fetch(from, { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        /* El repositori serveix el HTML com a text; nosaltres el servim
           com a document, que és el que el navegador ha de dibuixar. */
        const type = source ? 'text/html' : (response.headers.get('content-type') || 'text/html');
        const total = Number(response.headers.get('content-length')) || 0;

        let bytes = 0;
        let lastTick = 0;
        let body = response.body;

        if (body && typeof TransformStream === 'function') {
            const counter = new TransformStream({
                transform(chunk, controller) {
                    bytes += chunk.byteLength;

                    const now = Date.now();
                    if (now - lastTick > 150) {
                        lastTick = now;
                        postToClient(client, { type: 'OFFLINE_PROGRESS', url: absUrl, received: bytes, total });
                    }

                    controller.enqueue(chunk);
                }
            });
            body = body.pipeThrough(counter);
        }

        let storable;
        if (body) {
            storable = new Response(body, { status: 200, headers: { 'Content-Type': type } });
        } else {
            const blob = await response.blob();
            bytes = blob.size;
            storable = new Response(blob, { status: 200, headers: { 'Content-Type': type } });
        }

        await cache.put(absUrl, storable);
        postToClient(client, { type: 'OFFLINE_DONE', url: absUrl, bytes: total || bytes });
    } catch (err) {
        console.warn('[SW] baixada offline fallida:', absUrl, err);
        postToClient(client, { type: 'OFFLINE_ERROR', url: absUrl });
    }
}

/**
 * Serveix una imatge des de la cau d'assets.
 *
 * Dins de la finestra de frescor no es toca la xarxa: el catàleg sencer
 * es pot recórrer amb una sola descàrrega per portada. Passada la
 * finestra, es lliura la còpia de seguida i s'actualitza de fons (el
 * mateix tracte que la resta d'assets, però sense la petició a cada
 * vista). Si encara no hi ha còpia, es baixa i es desa.
 *
 * Quan la xarxa falla es mira a les altres caches: el logotip i l'orba
 * surten del precache d'INSTALL i han de seguir sortint sense xarxa.
 */
async function serveImage(request, event) {
    const { runtime: runtimeCache } = await getCacheNames();
    const cache = await caches.open(runtimeCache);
    let cached = await cache.match(request);

    /* Una portada buida a la cau és un requadre trencat a la targeta:
       es treu i es torna a demanar a la xarxa. */
    if (cached && respostaBuida(cached)) {
        await cache.delete(request).catch(() => {});
        cached = null;
    }

    if (cached && Date.now() - dateOf(cached) < IMAGE_REVALIDATE_MS) return cached;

    const network = fetch(request).then((response) => {
        if (response && response.ok && !respostaBuida(response)) {
            keepAlive(
                event,
                cache
                    .put(request, response.clone())
                    .then(() => trimCache(runtimeCache, RUNTIME_CACHE_MAX))
            );
        }
        return response;
    });

    if (cached) {
        // Es lliura la còpia i s'actualitza de fons.
        keepAlive(event, network);
        return cached;
    }

    try {
        return await network;
    } catch {
        return (await caches.match(request)) || Response.error();
    }
}

/**
 * Serveix LQIP amb cache-first permanent.
 * No hi ha expiració: els LQIP són petits i no canvien.
 */
async function serveLQIP(request, event) {
    const cache = await caches.open(LQIP_CACHE);
    let cached = await cache.match(request);

    /* Un LQIP buit és un requadre gris que no s'acaba mai: es treu. */
    if (cached && respostaBuida(cached)) {
        await cache.delete(request).catch(() => {});
        cached = null;
    }

    if (cached) return cached;

    try {
        const response = await fetch(request);
        if (response && response.ok && !respostaBuida(response)) {
            keepAlive(event, cache.put(request, response.clone()));
        }
        return response;
    } catch {
        return (await caches.match(request)) || Response.error();
    }
}

/** Quan es va rebre una resposta (0 si la capçalera no ho diu). */
function dateOf(response) {
    return Date.parse(response.headers.get('date') || '') || 0;
}

/**
 * Una resposta buida no serveix de res i, sobretot, no es pot deixar
 * a la memòria cau.
 *
 * GitHub Pages, just després d'un desplegament, deixa a la seva CDN
 * algunes entrades amb el cos buit: HTTP 200 amb zero bytes. Si es
 * desen així, el navegador es queda amb un fitxer buit i el lloc deixa
 * de funcionar fins que canvia la versió de la cache, perquè la
 * resposta buida té «prioritat» sobre la de la xarxa (l'HTML queda
 * en blanc, el CSS no s'aplica, el mòdul del catàleg no carrega i la
 * pàgina cau al text «El catàleg no s'ha pogut carregar»).
 *
 * Ara, abans de desar res, es mira si la resposta té cos; si és buida
 * es rebutja i es torna a demanar a la xarxa.
 *
 * @param {Response} response
 * @returns {boolean} true si la resposta no té cos
 */
function respostaBuida(response) {
    if (!response) return true;
    const len = response.headers.get('content-length');
    if (len !== null && len !== '') return Number(len) === 0;
    return false;
}

/**
 * Poda una cau si passa del màxim, traient les entrades més antigues.
 *
 * @param {string} cacheName
 * @param {number} max
 */
async function trimCache(cacheName, max) {
    try {
        const cache = await caches.open(cacheName);
        const keys = await cache.keys();
        if (keys.length <= max) return;
        const excess = keys.length - max;
        await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
    } catch (err) {
        console.warn('[SW] no s\'ha pogut podar la cau', cacheName, err);
    }
}

/**
 * Desa un joc a la cau tret que passi del sostre de mida.
 *
 * El cos es va comptant mentre passa; si se supera el sostre, la
 * insercció s'avorta i no queda res desat (la Cache API no confirma
 * l'entrada fins que el cos acaba sencer). L'usuari no en pateix res:
 * el joc li arriba per l'altra branca del `clone`, que va a part.
 */
function storeGame(cache, cacheName, request, response) {
    const body = response.body;
    const done = () => trimCache(cacheName, GAMES_CACHE_MAX);

    // Sense cos o sense TransformStream (navegadors vells) es desa tal
    // com es feia abans; hi ha marge de sobres a la cau.
    if (!body || typeof TransformStream !== 'function') {
        return cache
            .put(request, response)
            .then(done)
            .catch(() => {});
    }

    let seen = 0;
    const counted = body.pipeThrough(
        new TransformStream({
            transform(chunk, controller) {
                seen += chunk.byteLength;
                if (seen > GAMES_CACHE_MAX_BYTES) {
                    controller.error(new Error('el joc passa del sostre de la cau'));
                    return;
                }
                controller.enqueue(chunk);
            }
        })
    );

    // El cos que arriba aquí ja ve descomprimit: les capçaleres de mida
    // i de compressió de l'origen deixarien de ser certes.
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');

    const storable = new Response(counted, {
        status: response.status,
        statusText: response.statusText,
        headers
    });

    return cache
        .put(request, storable)
        .then(done)
        .catch(() => {
            /* passat del sostre: no es desa, i prou */
        });
}

/* ============================================================
   FETCH · Estratègies per tipus de recurs
   ============================================================ */

/**
 * Resposta de navegació d'últim recurs.
 *
 * `Response.error()` seria vàlida, però el navegador la converteix en la
 * seua pantalla d'error genèrica. Una pàgina pròpia, encara que siga
 * mínima, deixa clar què ha passat i permet reintentar.
 */
function offlineFallbackResponse() {
    const html = '<!DOCTYPE html><html lang="ca"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<title>Sense connexió</title></head>' +
        '<body style="margin:0;min-height:100vh;display:flex;flex-direction:column;' +
        'align-items:center;justify-content:center;gap:.75rem;padding:1.5rem;' +
        'background:#05060a;color:#e6e9ef;font:16px/1.5 system-ui,sans-serif;text-align:center">' +
        '<h1 style="margin:0;font-size:1.5rem">Sense connexió</h1>' +
        '<p style="margin:0;color:#9aa3b2">No s\'ha pogut carregar la pàgina. ' +
        'Comprova la connexió i torna-ho a provar.</p>' +
        '<button onclick="location.reload()" style="margin-top:.5rem;padding:.6rem 1.2rem;' +
        'border:0;border-radius:.6rem;background:#007AFF;color:#fff;font:inherit;cursor:pointer">' +
        'Torna-ho a provar</button></body></html>';

    return new Response(html, {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
}

/**
 * Navegació: xarxa primer, després la còpia més recent i, finalment, la
 * pàgina sense connexió.
 *
 * Totes les branques han de resoldre's amb un `Response`. Si la promesa
 * de `respondWith` es resol amb `undefined` (el que passava abans, perquè
 * el `.then` retornava el resultat de `cache.put`), el navegador tomba la
 * navegació amb ERR_FAILED i el lloc sencer sembla caigut.
 */
async function serveNavigation(request, event) {
    const names = await getCacheNames();
    const shell = isAppShell(request.url);
    /* La carcassa només s'aïlla quan l'URL ho demana (`?isolated=1`).
     * Així el catàleg només és aïllat mentre hi ha un joc que ho
     * necessiti: sense aïllament, els jocs de tercers conserven les
     * partides (vegeu `withVolumeTag`). */
    const isolated = shell && wantsIsolatedShell(request.url);

    try {
        const response = await fetch(request);

        if (response && response.ok && !respostaBuida(response)) {
            const copy = response.clone();
            keepAlive(
                event,
                caches
                    .open(names.runtime)
                    .then((cache) => cache.put(request, copy))
                    .then(() => trimCache(names.runtime, RUNTIME_CACHE_MAX))
            );
        } else if (response && response.ok) {
            /* La CDN ha servit la pàgina buida. Millor la còpia que hi
               ha a la memòria cau (si en té) que no una pàgina en blanc. */
            const desada = await caches.match(request, { ignoreVary: true });
            if (desada && !respostaBuida(desada)) {
                return isolated ? withIsolation(desada) : desada;
            }
        }

        return isolated ? withIsolation(response) : response;
    } catch (err) {
        const cached = await caches.match(request, { ignoreVary: true });
        /* Un HTML buit a la cau és pitjor que no tenir-ne: es passa de
           llarg i es torna a demanar a la xarxa. */
        if (cached && !respostaBuida(cached)) {
            return isolated ? withIsolation(cached) : cached;
        }

        const offline = await caches.match(rel('./offline.html'), { ignoreVary: true });
        return offline || offlineFallbackResponse();
    }
}

/**
 * L'adreça demana el catàleg aïllat (`?isolated=1`).
 *
 * @param {string} rawUrl
 * @returns {boolean}
 */
function wantsIsolatedShell(rawUrl) {
    try {
        return new URL(rawUrl).searchParams.get('isolated') === '1';
    } catch {
        return false;
    }
}

/**
 * Detecta si el dispositiu és un mòbil utilitzar user agent hints.
 *
 * @returns {boolean}
 */
function isMobileDevice() {
    if (typeof navigator !== 'undefined') {
        const ua = navigator.userAgent || '';

        // Android (telèfon o tauleta) i iOS/iPadOS.
        if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;

        // iPadOS 13+ en mode «escriptori»: sembla un Mac, però es toca.
        if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1) return true;

        // Client Hints: la resposta del navegador, que és la que mana.
        const hints = navigator.userAgentData;
        if (hints && typeof hints.mobile === 'boolean') return hints.mobile;

        return false;
    }
    return false;
}

/**
 * La carcassa del lloc (`index.html`) és la pàgina de dalt de tots els
 * jocs que s'juguen dins del modal.
 *
 * @param {string} rawUrl
 * @returns {boolean} si l'adreça és la pàgina principal del lloc
 */
/**
 * Detecta si el dispositiu és un mòbil utilitzar user agent hints.
 *
 * @returns {boolean}
 */
function isMobileDevice() {
    if (typeof navigator !== 'undefined') {
        const ua = navigator.userAgent || '';

        // Android (telèfon o tauleta) i iOS/iPadOS.
        if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;

        // iPadOS 13+ en mode «escriptori»: sembla un Mac, però es toca.
        if (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1) return true;

        // Client Hints: la resposta del navegador, que és la que mana.
        const hints = navigator.userAgentData;
        if (hints && typeof hints.mobile === 'boolean') return hints.mobile;

        return false;
    }
    return false;
}

/* La carcassa del lloc (`index.html`) és la pàgina de dalt de tots els
 * jocs que s'juguen dins del modal.
 *
 * @param {string} rawUrl
 * @returns {boolean} si l'adreça és la pàgina principal del lloc
 */
function isAppShell(rawUrl) {
    try {
        const pathname = new URL(rawUrl).pathname;
        /* L'àmbit pot ser una subcarpeta (GitHub Pages serveix el lloc a
           `/unblocked-games/`): l'arrel és la de l'àmbit, no la del domini. */
        const scope = new URL(self.registration.scope).pathname;
        return pathname === scope || pathname === `${scope}index.html`;
    } catch {
        return false;
    }
}

/**
 * Aïlla la resposta entre orígens (cross-origin isolation).
 *
 * Perquè un joc pugui fer servir fils compartits (`SharedArrayBuffer`)
 * dins d'un requadre, cal que tota la cadena estigui aïllada: la pàgina
 * de dalt i cadascun dels seus ancestres. Això només es pot fer amb
 * capçaleres, i GitHub Pages no deixa posar-ne; el service worker sí.
 *
 * `Cross-Origin-Opener-Policy: same-origin` talla la relació amb la
 * finestra que s'obre des del lloc: per això el login amb Google es fa
 * amb redirecció i no amb finestra emergent (`auth.js` ho té en compte).
 *
 * `Cross-Origin-Embedder-Policy: credentialless` és el mode tolerant:
 * els recursos d'altres dominis es carreguen sense galetes i sense
 * capçalera `Cross-Origin-Resource-Policy`, de manera que els jocs
 * externs continuen carregant com sempre.
 *
 * @param {Response} response
 * @returns {Response} la mateixa resposta, amb les capçaleres d'aïllament
 */
function withIsolation(response) {
    if (!response || !response.ok || response.status === 204) return response;

    try {
        const headers = new Headers(response.headers);
        headers.set('Cross-Origin-Opener-Policy', 'same-origin');
        headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
        headers.set('Cross-Origin-Resource-Policy', 'cross-origin');

        return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers
        });
    } catch (err) {
        console.warn('[SW] No s\'han pogut posar les capçaleres d\'aïllament:', err);
        return response;
    }
}

/**
 * Assets estàtics: cau primer amb revalidació de fons.
 *
 * Igual que la navegació, mai no pot resoldre's amb `undefined`: quan la
 * xarxa falla i no hi ha còpia, es retorna un `Response` d'error.
 */
async function serveAsset(request, event) {
    const names = await getCacheNames();
    const cache = await caches.open(names.runtime);
    let cached = await cache.match(request);

    /* Una entrada buida a la cau no serveix de res: es treu i es torna
       a demanar a la xarxa. */
    if (cached && respostaBuida(cached)) {
        await cache.delete(request).catch(() => {});
        cached = null;
    }

    const network = fetch(request).then((response) => {
        if (response && response.ok && !respostaBuida(response)) {
            keepAlive(
                event,
                cache
                    .put(request, response.clone())
                    .then(() => trimCache(names.runtime, RUNTIME_CACHE_MAX))
            );
        }
        return response;
    });

    if (cached) {
        keepAlive(event, network);
        return cached;
    }

    try {
        return await network;
    } catch {
        return (await caches.match(request)) || Response.error();
    }
}

self.addEventListener('fetch', (event) => {
    const request = event.request;

    /* Ignora mètodes no-GET */
    if (request.method !== 'GET') return;

    /* Ignora peticions a altres orígens (analytics, CDN externs, etc.) */
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    /* La versió: sempre de la xarxa, mai de la memòria cau. */
    if (url.pathname.endsWith('/version.json')) {
        event.respondWith(serveVersion(request, event).catch(() => Response.error()));
        return;
    }

    /* LQIP: cache-first permanent, sense expiració */
    if (url.pathname.includes('/lqip/') && url.pathname.endsWith('.webp')) {
        event.respondWith(serveLQIP(request, event).catch(() => Response.error()));
        return;
    }

    /* Jocs offline: només des de la cau pròpia, sense pedaç de volum. */
    if (url.pathname.startsWith(OFFLINE_GAMES_PATH)) {
        event.respondWith(serveOffline(request).catch(() => Response.error()));
        return;
    }

    /* Jocs: cache-first amb fallback a xarxa, i amb el pedaç de volum
       insertat a l'HTML abans de lliurar-lo. */
    if (url.pathname.startsWith(GAMES_PATH)) {
        event.respondWith(serveGame(request, url, event).catch(() => Response.error()));
        return;
    }

    /* HTML / navegació: network-first amb fallback offline.html */
    if (request.mode === 'navigate' || request.destination === 'document') {
        event.respondWith(serveNavigation(request, event).catch(() => offlineFallbackResponse()));
        return;
    }

    /* Imatges del catàleg: cau amb revalidació diària */
    if (request.destination === 'image') {
        event.respondWith(serveImage(request, event).catch(() => Response.error()));
        return;
    }

    /* Assets estàtics: cache-first amb revalidació */
    event.respondWith(serveAsset(request, event).catch(() => Response.error()));
});

/* ============================================================
   MISSATGES · Neteja de cache des de l'app
   ============================================================ */
/**
 * El missatge ve de la pàgina de l'aplicació i no d'un joc.
 *
 * Els jocs viuen al mateix origen i també són clients del service
 * worker: sense aquest filtre, un joc qualsevol podria enviar
 * `CLEAR_CACHE`, `DOWNLOAD_OFFLINE` o `SKIP_WAITING` i abusar dels
 * privilegis del SW (DoS buidant caches, forçar una actualització...).
 * Es descarten els clients la URL dels quals és un joc.
 */
function isAppClient(event) {
    const source = event.source;
    if (!source || typeof source.url !== 'string' || !source.url) return false;

    let pathname;
    try {
        pathname = new URL(source.url).pathname;
    } catch {
        return false;
    }

    return !pathname.startsWith(GAMES_PATH) && !pathname.startsWith(OFFLINE_GAMES_PATH);
}

/**
 * L'URL és un joc offline legítim: mateix origen, dins de
 * `assets/offline/` i un fitxer directe de la carpeta (ni `..` ni
 * subcarpetes). Així un joc no pot fer que el SW baixi o esborri res
 * de fora d'aquella carpeta.
 */
function isOfflineGameUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return false;

    let url;
    try {
        url = new URL(rawUrl);
    } catch {
        return false;
    }

    if (url.origin !== self.location.origin) return false;
    if (!url.pathname.startsWith(OFFLINE_GAMES_PATH)) return false;
    if (url.pathname.includes('..')) return false;

    const rest = url.pathname.slice(OFFLINE_GAMES_PATH.length);
    return rest.length > 0 && !rest.includes('/');
}

self.addEventListener('message', (event) => {
    if (!event.data) return;

    // Els missatges privilegiats només s'accepten de la pàgina de
    // l'aplicació, mai d'un joc.
    if (!isAppClient(event)) return;

    if (event.data.type === 'CLEAR_CACHE') {
        event.waitUntil(
            caches.keys()
                .then((keys) =>
                    Promise.all(keys.filter((k) => k.startsWith('ula-')).map((k) => caches.delete(k)))
                )
                .then(() => {
                    if (event.source && event.source.postMessage) {
                        event.source.postMessage({ type: 'CACHE_CLEARED' });
                    }
                })
        );
    }

    if (event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }

    /* Neteja del contingut versionat.
       Buida només les caches que porten la versió al nom: els jocs
       desats i els LQIP es queden, perquè no tenen res a veure amb la
       versió del catàleg. */
    if (event.data.type === 'REFRESH_CONTENT') {
        event.waitUntil(
            caches
                .keys()
                .then((keys) => Promise.all(keys.filter(isVersionedCache).map((k) => caches.delete(k))))
                .then(() => {
                    if (event.source && event.source.postMessage) {
                        event.source.postMessage({ type: 'CONTENT_REFRESHED' });
                    }
                })
        );
    }

    if (event.data.type === 'DOWNLOAD_OFFLINE') {
        if (!isOfflineGameUrl(event.data.url)) return;
        event.waitUntil(downloadOffline(event.data.url, event.source));
    }

    if (event.data.type === 'DELETE_OFFLINE') {
        if (!isOfflineGameUrl(event.data.url)) return;
        event.waitUntil(caches.open(OFFLINE_CACHE).then((cache) => cache.delete(event.data.url)));
    }

    if (event.data.type === 'GET_VERSION') {
        loadCacheVersion().then((version) => {
            const payload = { type: 'VERSION', version };
            // La pàgina pregunta amb un MessageChannel; si no n'hi ha,
            // es respon pel client que ha enviat el missatge.
            if (event.ports && event.ports[0]) event.ports[0].postMessage(payload);
            else if (event.source && event.source.postMessage) event.source.postMessage(payload);
        });
    }
});