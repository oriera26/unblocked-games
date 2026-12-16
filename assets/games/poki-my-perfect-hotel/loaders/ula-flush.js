/* ula-flush.js · la partida del «My Perfect Hotel» no es pot perdre.
 *
 * El problema
 * -----------
 *
 * El joc desa la partida amb el `PlayerPrefs` d'Unity, que viu al
 * sistema de fitxers virtual d'Emscripten, a `/idbfs/<hash>/PlayerPrefs`.
 * Aquest sistema de fitxers és de la classe «IDBFS»: el que hi ha a la
 * memòria s'escriu a l'IndexedDB del navegador amb `IDBFS.syncfs()`.
 *
 * Unity ja demana que la carpeta persistent es sincronitzi sola
 * (`autoSyncPersistentDataPath: true`), però ho fa amb un temporitzador:
 *
 *     stream_ops.close → IDBFS.queuePersist → setTimeout(syncfs, 0)
 *
 * Aquest `setTimeout` és el problema. Quan la pestanya queda en segon
 * pla, el navegador limita els temporitzadors i, passats uns minuts,
 * congela la pàgina del tot: el temporitzador no s'executa i la
 * partida es queda a la memòria del joc, sense arribar mai a l'IndexedDB.
 * Quan l'usuari tanca la pestanya, la pàgina mor i la dada es perd.
 *
 * En canvi, quan es tanca només el modal de joc, el context de la
 * pàgina encara viu uns instants, el temporitzador s'executa i la
 * partida arriba a l'IndexedDB. Per això el problema només passava en
 * tancar la pestanya.
 *
 * La solució
 * ----------
 *
 * Aquest fitxer fa tres coses, sense tocar ni el joc ni l'Emscripten:
 *
 *   1. Agafa el mateix fitxer del sistema de fitxers virtual que usa el
 *      joc (interceptant el `lookup`/`mknod` del muntatge IDBFS, que és
 *      l'única via que hi ha: aquesta build no exporta el `FS`).
 *   2. Cada cop que el fitxer canvia, en copia el contingut a dos llocs
 *      que no depenen del navegador:
 *        · a l'IndexedDB, amb una escriptura pròpia (no depèn del
 *          `setTimeout` d'Emscripten, que és el que es congela);
 *        · al `localStorage`, que és síncron i per tant sobreviu al
 *          tancament de la pestanya.
 *   3. En arrencar, si el `PlayerPrefs` de l'IndexedDB falta, està
 *      corrupte o és més vell que la còpia del `localStorage`, restaura
 *      la còpia nova. La restauració es fa abans que Unity arrenqui
 *      (dins de `window.ulaSaveRecovery`, que el carregador de Poki
 *      espera), de manera que el joc llegeix la partida nova.
 *
 * Aquest fitxer el carrega l'index.html del joc (dins del requadre del
 * catàleg), perquè ha de tenir accés al mateix `Module` d'Unity i al
 * mateix `localStorage` i IndexedDB que el joc.
 */
(function () {
    'use strict';

    const PUNTER = 'savegame_idbfs_hash';
    const RESPLD = 'ula_playerprefs_respalds';
    const BASE_DADES = '/idbfs';
    const BOT = 'FILE_DATA';
    const NOM_FITXER = 'PlayerPrefs';

    /* Les claus que el joc hi desa (per validar que el fitxer és bo). */
    const CLAUS_CONEGUDES = [
        'savedGame',
        'SaveVersion',
        'currentHotelId',
        'StartedHotels',
        'SoftCurrencyFlowData'
    ];

    /* Cada quanttemps es mira si el fitxer ha canviat (ms). */
    const PERIODE_MIRA = 500;
    /* Cada quanttemps s'escriu a l'IndexedDB (ms). */
    const PERIODE_ESCRIPTURA = 1500;

    /* --- el contingut del joc ------------------------------------------ */

    /* El node del fitxer `PlayerPrefs` dins del sistema de fitxers
       virtual, i l'última signatura que s'ha vist. */
    let node = null;
    let signatura = '';

    /**
     * Una signatura barata del contingut (mida + suma dels bytes).
     * @param {Uint8Array} dades
     * @returns {string}
     */
    function signa(dades) {
        let suma = 0;
        for (let i = 0; i < dades.length; i++) suma = (suma + dades[i]) >>> 0;
        return `${dades.length}:${suma}`;
    }

    /**
     * Llegeix el contingut del node capturat (la memòria del joc).
     * @returns {Uint8Array|null}
     */
    function llegeixElContingut() {
        if (!node) return null;
        const dades = node.contents;
        if (!dades || typeof dades.length !== 'number') return null;
        const usats = typeof node.usedBytes === 'number' ? node.usedBytes : dades.length;
        return dades.slice(0, Math.min(usats, dades.length));
    }

    /**
     * El fitxer té la capçalera dels `PlayerPrefs` d'Unity? Ho fa servir
     * per descartar a la memòria i guardar-ne una còpia.
     * @param {Uint8Array} dades
     * @returns {boolean}
     */
    function teCapcalera(dades) {
        if (!dades || dades.length < 16) return false;
        const capcalera = String.fromCharCode.apply(null, Array.from(dades.slice(0, 8)));
        return capcalera === 'UnityPrf';
    }

    /**
     * El fitxer `PlayerPrefs` és complet i serveix? A més de la capçalera
     * ha de tenir alguna de les claus que hi desa el joc (al principi de
     * la partida encara no hi són totes).
     * @param {Uint8Array} dades
     * @returns {boolean}
     */
    function esValid(dades) {
        if (!teCapcalera(dades)) return false;

        let text = '';
        for (let i = 0; i < dades.length; i++) text += String.fromCharCode(dades[i]);
        return CLAUS_CONEGUDES.some((clau) => text.includes(clau));
    }

    /* --- l'IndexedDB --------------------------------------------------- */

    /**
     * Obre la base de dades de l'IDBFS.
     * @returns {Promise<IDBDatabase|null>}
     */
    function obreBaseDades() {
        return new Promise((res) => {
            let requeriment;
            try {
                requeriment = indexedDB.open(BASE_DADES);
            } catch (e) {
                res(null);
                return;
            }
            requeriment.onsuccess = () => res(requeriment.result);
            requeriment.onerror = () => res(null);
            requeriment.onblocked = () => res(null);
        });
    }

    /**
     * Normalitza una marca de temps a mil·lisegons. A l'IndexedDB la
     * marca de temps pot ser un número o un objecte `Date` (Emscripten
     * hi posa `stat.mtime`, que és una data), i la comparació s'ha de
     * fer sempre en mil·lisegons.
     *
     * @param {any} ts
     * @returns {number}
     */
    function aMillis(ts) {
        if (!ts) return 0;
        if (typeof ts === 'number') return ts;
        if (typeof ts.getTime === 'function') return ts.getTime();
        return 0;
    }

    /**
     * Llegeix el `PlayerPrefs` de l'IndexedDB.
     * @param {string} hash
     * @returns {Promise<{contingut: Uint8Array, timestamp: number, mode: number}|null>}
     */
    async function llegeixDeIndexedDB(hash) {
        const db = await obreBaseDades();
        if (!db) return null;
        return new Promise((res) => {
            try {
                const tx = db.transaction([BOT], 'readonly');
                const store = tx.objectStore(BOT);
                const req = store.get(`/idbfs/${hash}/${NOM_FITXER}`);
                req.onsuccess = () => {
                    const valor = req.result;
                    if (!valor) {
                        res(null);
                        return;
                    }
                    const contingut =
                        valor.contents instanceof Uint8Array
                            ? valor.contents
                            : new Uint8Array(valor.contents || []);
                    res({
                        contingut,
                        timestamp: aMillis(valor.timestamp),
                        mode: valor.mode || 33206
                    });
                };
                req.onerror = () => res(null);
                /* S'ha de tancar la connexió: si es deixa oberta, impedeix
                   que l'Emscripten pugui pujar la versió de la base de
                   dades (i el joc no arrenca). */
                tx.oncomplete = () => db.close();
                tx.onerror = () => db.close();
            } catch (e) {
                res(null);
            }
        });
    }

    /**
     * Escriu el `PlayerPrefs` a l'IndexedDB. Aquesta escriptura és
     * nostra (no la d'Emscripten): no depèn de cap temporitzador, de
     * manera que el navegador no la pot congelar quan la pestanya es
     * queda en segon pla.
     *
     * @param {string} hash
     * @param {Uint8Array} contingut
     * @param {number} mode
     * @returns {Promise<boolean>}
     */
    async function escriuAIndexedDB(hash, contingut, mode) {
        const db = await obreBaseDades();
        if (!db) return false;
        return new Promise((res) => {
            try {
                const tx = db.transaction([BOT], 'readwrite');
                const store = tx.objectStore(BOT);
                /* El mateix format que fa servir l'IDBFS d'Emscripten:
                   la marca de temps és un objecte `Date` (Emscripten hi
                   posa `stat.mtime`), perquè el codi de Poki la llegeix
                   amb `getTime()` i la posa dins d'un índex. */
                const valor = {
                    timestamp: new Date(),
                    mode: mode || 33206,
                    contents: contingut
                };
                const req = store.put(valor, `/idbfs/${hash}/${NOM_FITXER}`);
                req.onsuccess = () => res(true);
                req.onerror = () => res(false);
                tx.onerror = () => res(false);
                /* S'ha de tancar la connexió: si es deixa oberta, impedeix
                   que l'Emscripten pugui pujar la versió de la base de
                   dades (i el joc no arrenca). */
                tx.oncomplete = () => db.close();
            } catch (e) {
                res(false);
            }
        });
    }

    /* --- el còpia de seguretat (localStorage) -------------------------- */

    /**
     * Codifica el contingut en base64 (per chunks, que `btoa` no accepta
     * arguments infinitament llargs).
     * @param {Uint8Array} dades
     * @returns {string}
     */
    function aBase64(dades) {
        let text = '';
        const mida = 0x8000;
        for (let i = 0; i < dades.length; i += mida) {
            text += String.fromCharCode.apply(null, Array.from(dades.slice(i, i + mida)));
        }
        return btoa(text);
    }

    /**
     * Descodifica un base64 en bytes.
     * @param {string} base64
     * @returns {Uint8Array}
     */
    function deBase64(base64) {
        const text = atob(base64);
        const dades = new Uint8Array(text.length);
        for (let i = 0; i < text.length; i++) dades[i] = text.charCodeAt(i);
        return dades;
    }

    /**
     * Desa la còpia de seguretat al `localStorage`. És síncron: quan la
     * pestanya es tanca, la dada ja hi és.
     *
     * @param {Uint8Array} contingut
     * @returns {boolean}
     */
    function desaElRespald(contingut) {
        try {
            const respld = {
                v: 1,
                t: Date.now(),
                d: aBase64(contingut)
            };
            localStorage.setItem(RESPLD, JSON.stringify(respld));
            return true;
        } catch (e) {
            /* Si no hi ha espai (o el mode privat ho bloqueja), es
               continua igual: la còpia a l'IndexedDB ja és feta. */
            return false;
        }
    }

    /**
     * Recupera la còpia de seguretat del `localStorage`.
     * @returns {{contingut: Uint8Array, timestamp: number}|null}
     */
    function recuperaElRespald() {
        try {
            const cru = localStorage.getItem(RESPLD);
            if (!cru) return null;
            const respld = JSON.parse(cru);
            if (!respld || respld.v !== 1 || !respld.d) return null;
            const contingut = deBase64(respld.d);
            if (!esValid(contingut)) return null;
            return { contingut, timestamp: aMillis(respld.t) };
        } catch (e) {
            return null;
        }
    }

    /* --- capturar el fitxer del joc ------------------------------------ */

    /**
     * Intercepta el muntatge IDBFS per poder trobar el node del fitxer
     * `PlayerPrefs`. Aquesta build d'Unity no exporta el `FS` d'Emscripten,
     * de manera que és l'única via que hi ha per llegir el que té el joc
     * a la memòria.
     *
     * @param {any} munt
     */
    function interceptaElMuntatge(munt) {
        const ops = munt?.node_ops;
        if (!ops || ops.__ula) return;
        ops.__ula = true;

        const originalLookup = ops.lookup;
        const originalMknod = ops.mknod;

        /* Es guarden les operacions originals: el codi d'Emscripten hi
           posa el ganxo que marca els fitxers modificats (`isModified`)
           i en desa la carpeta persistent. Les proves i el diagnòstic
           en necessiten (per mirar que el ganxo hi és). */
        ops.__ulaOriginalLookup = originalLookup;
        ops.__ulaOriginalMknod = originalMknod;

        const mira = (pare, nom, fill) => {
            try {
                if (nom !== NOM_FITXER) return;
                /* La carpeta del joc és el hash de la URL: 32 caràcters
                   hexadecimals. */
                const carpeta = pare && pare.name;
                if (typeof carpeta !== 'string' || !/^[0-9a-f]{32}$/.test(carpeta)) return;
                node = fill;
                signatura = '';
            } catch (e) {
                /* res */
            }
        };

        ops.lookup = function (pare, nom) {
            const fill = originalLookup.apply(this, arguments);
            mira(pare, nom, fill);
            return fill;
        };

        ops.mknod = function (pare, nom, mode, dev) {
            const fill = originalMknod.apply(this, arguments);
            mira(pare, nom, fill);
            return fill;
        };
    }

    /* --- el cicle de desat --------------------------------------------- */

    let ultimEscrit = 0;
    let ocupat = false;

    /**
     * Comprova si el fitxer ha canviat i, si és així, en desa una còpia
     * a l'IndexedDB i al `localStorage`.
     * @param {boolean} forçat
     */
    async function miraElCanvi(forçat) {
        if (!node || ocupat) return;
        ocupat = true;
        try {
            const contingut = llegeixElContingut();
            if (!contingut || contingut.length < 16) return;
            /* Per guardar una còpia només cal que sigui un fitxer de
               `PlayerPrefs` (amb la capçalera); per restaurar-lo, en canvi,
               es vol que estigui complet (vegeu `esValid`). */
            if (!teCapcalera(contingut)) return;

            const ara = signa(contingut);
            if (!forçat && ara === signatura) return;
            signatura = ara;

            /* El `localStorage` és síncron: el progrés queda garantit
               encara que la pestanya es tanqui ara mateix. */
            desaElRespald(contingut);

            /* I l'IndexedDB, amb la nostra pròpia escriptura (que no
               depèn del temporitzador d'Emscripten). */
            const moment = Date.now();
            if (forçat || moment - ultimEscrit > PERIODE_ESCRIPTURA) {
                ultimEscrit = moment;
                const hash = node.parent && node.parent.name;
                if (hash) {
                    await escriuAIndexedDB(hash, contingut, node.mode);
                }
            }
        } finally {
            ocupat = false;
        }
    }

    /* --- la restauració en arrencar ------------------------------------- */

    /**
     * Si la còpia de seguretat és més nova que la de l'IndexedDB (o
     * aquesta no hi és o està corrupta), es restaura.
     *
     * @returns {Promise<void>}
     */
    async function restauraElRespald() {
        try {
            const hash = localStorage.getItem(PUNTER);
            if (!hash) return;

            const respld = recuperaElRespald();
            if (!respld) return;

            const actual = await llegeixDeIndexedDB(hash);
            const actualValid = actual ? esValid(actual.contingut) : false;

            /* Si ja hi ha una còpia vàlida i és tan nova com el
               respatd (o més nova), no cal fer res. */
            if (actualValid && actual.timestamp >= respld.timestamp) return;

            const fet = await escriuAIndexedDB(hash, respld.contingut, actual?.mode);
            if (fet) {
                console.info(
                    '[ula] s\'ha restaurat la partida des de la còpia de seguretat (el ' +
                        'desat automàtic no havia arribat a temps)'
                );
            }
        } catch (e) {
            console.warn('[ula] no s\'ha pogut restaurar la còpia de seguretat:', e);
        }
    }

    /* --- l'arrencada ---------------------------------------------------- */

    /**
     * Espera que Unity arrenqui, intercepta el muntatge i es queda
     * vigilant el fitxer de la partida.
     */
    function esperaElJoc() {
        const t0 = Date.now();
        const comprova = () => {
            const munt = window.unityGame?.Module?.__unityIdbfsMount;
            if (munt) {
                interceptaElMuntatge(munt);
                clearInterval(rellotge);
                clearTimeout(limit);
                iniciaLaVigilancia();
                return;
            }
            /* Si en 90 s no hi ha muntatge, el joc no ha arrencat: no
               val la pena continuar esperant. */
            if (Date.now() - t0 > 90000) {
                clearInterval(rellotge);
                clearTimeout(limit);
            }
        };
        const rellotge = setInterval(comprova, 100);
        const limit = setTimeout(() => clearInterval(rellotge), 95000);
        comprova();
    }

    /**
     * La vigilància: mira el fitxer, i quan la pestanya s'amaga o es
     * tanca, en desa una còpia a l'instant.
     */
    function iniciaLaVigilancia() {
        setInterval(() => {
            miraElCanvi(false);
        }, PERIODE_MIRA);

        /* Quan la pestanya s'amaga (es canvia de pestanya, es
           minimitza, es bloqueja la pantalla) és quan el navegador
           congela els temporitzadors: cal desar-ho abans de que
           passi. */
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) miraElCanvi(true);
        });

        /* I quan es tanca del tot: el `localStorage` (síncron) encara
           hi arriba, l'IndexedDB potser no. */
        window.addEventListener('pagehide', () => {
            miraElCanvi(true);
        });
        window.addEventListener('beforeunload', () => {
            miraElCanvi(true);
        });
    }

    /* La restauració s'ha de fer abans que Unity arrenqui: el
       carregador de Poki espera `window.ulaSaveRecovery` abans de
       carregar el joc, així que s'hi encadena. */
    const restauracio = restauraElRespald();
    window.ulaSaveRecovery = window.ulaSaveRecovery
        ? Promise.all([window.ulaSaveRecovery, restauracio]).then(() => {})
        : restauracio;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', esperaElJoc);
    } else {
        esperaElJoc();
    }

    /* Per al diagnòstic i les proves. */
    window.ulaFlush = {
        restauraElRespald,
        recuperaElRespald,
        llegeixDeIndexedDB,
        escriuAIndexedDB,
        esValid,
        teCapcalera,
        miraElCanvi,
        contingut: () => llegeixElContingut()
    };
})();
