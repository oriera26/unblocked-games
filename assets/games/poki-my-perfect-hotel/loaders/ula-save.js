/* ula-save.js · la partida del «My Perfect Hotel» no es pot perdre.
 *
 * On desa el joc
 * ---------------
 *
 * El joc és un Unity WebGL i desa la partida amb el `PlayerPrefs` d'Unity,
 * que viatja dins d'un fitxer del sistema de fitxers virtual
 * (`/idbfs/<hash>/PlayerPrefs`) i que Emscripten desa a l'IndexedDB del
 * navegador. La carpeta `<hash>` és el MD5 de la carpeta on viu la pàgina
 * del joc, de manera que canvia si el joc es serveix des d'una adreça
 * diferent.
 *
 * El carregador de Poki (`master-loader.js`) ho resol amb un punter: la
 * clau `savegame_idbfs_hash` del `localStorage` recorda la carpeta on hi ha
 * la partida real i el carregador remapa les rutes perquè la partida es
 * llegeixi i s'escigui sempre allà.
 *
 * El problema
 * -----------
 *
 * Aquest punter viu al `localStorage`, i el `localStorage` i l'IndexedDB no
 * sempre aguanten el mateix: si el navegador esborra les dades del lloc
 * (o l'usuari obre el joc en una finestra privada), el punter desapareix
 * però la partida pot continuar intacta a l'IndexedDB. El joc llavors
 * crea una carpeta nova i sembla que el progrés s'hagi perdut, quan en
 * realitat encara és allà.
 *
 * La solució
 * ----------
 *
 * Aquest fitxer, quan la clau del punter no hi és, mira l'IndexedDB i
 * recupera la carpeta de la partida més recent que contingui un
 * `PlayerPrefs`. El punter torna a llocalStorage i el joc torna a trobar
 * la seva partida.
 *
 * S'ha de carregar abans del `master-loader.js` (que és qui llegeix el
 * punter) i el carregador espera que aquesta promesa s'acabi abans de
 * carregar Unity.
 */
(function () {
    'use strict';

    const CLAU = 'savegame_idbfs_hash';
    const BASE_DADES = '/idbfs';
    const BOT = 'FILE_DATA';

    /**
     * Obre la base de dades de l'IDBFS.
     *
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
     * Llegeix totes les claus i els valors de l'IDBFS.
     *
     * @param {IDBDatabase} db
     * @returns {Promise<{claus: IDBValidKey[], valors: any[]}|null>}
     */
    function llegeix(db) {
        return new Promise((res) => {
            try {
                const tx = db.transaction([BOT], 'readonly');
                const store = tx.objectStore(BOT);
                const claus = store.getAllKeys();
                const valors = store.getAll();
                tx.oncomplete = () => res({ claus: claus.result, valors: valors.result });
                tx.onerror = () => res(null);
                tx.onabort = () => res(null);
            } catch (e) {
                res(null);
            }
        });
    }

    /**
     * Busca la carpeta de la partida més recent.
     *
     * @param {{claus: IDBValidKey[], valors: any[]}} dades
     * @returns {{carpeta: string, moment: number}|null}
     */
    function buscaCarpeta(dades) {
        let millor = null;
        dades.claus.forEach((clau, i) => {
            const text = String(clau);
            if (!text.startsWith(`${BASE_DADES}/`)) return;
            if (!text.endsWith('/PlayerPrefs')) return;
            const carpeta = text.slice(BASE_DADES.length + 1).split('/')[0];
            if (!carpeta) return;

            const marca = dades.valors[i]?.timestamp;
            let moment = 0;
            if (marca instanceof Date) moment = marca.getTime();
            else if (typeof marca === 'number') moment = marca;
            else if (typeof marca === 'string') moment = Date.parse(marca) || 0;

            if (!millor || moment > millor.moment) millor = { carpeta, moment };
        });
        return millor;
    }

    /**
     * Recupera el punter de la partida si s'ha perdut.
     *
     * @returns {Promise<void>}
     */
    async function recupera() {
        try {
            if (localStorage.getItem(CLAU)) return;
            if (!indexedDB || !indexedDB.databases) return;

            const existe = await indexedDB.databases();
            if (!existe.some((d) => d.name === BASE_DADES)) return;

            const db = await obreBaseDades();
            if (!db) return;

            const dades = await llegeix(db);
            if (!dades) return;

            const carpeta = buscaCarpeta(dades);
            if (!carpeta) return;

            localStorage.setItem(CLAU, carpeta.carpeta);
            console.info(
                `[ula] s'ha recuperat el punter de la partida del «My Perfect Hotel» (${carpeta.carpeta})`
            );
        } catch (e) {
            /* Si no es pot recuperar, el joc funciona igual: crearà una
               partida nova. No val la pena de trencar res per això. */
            console.warn('[ula] no s\'ha pogut recuperar el punter de la partida:', e);
        }
    }

    /* El carregador de Poki espera aquesta promesa abans de carregar
       Unity: en cas contrari, llegiria el punter abans de temps. */
    window.ulaSaveRecovery = recupera();

    /* Per a les proves i per al diagnòstic. */
    window.ulaSave = { recupera, buscaCarpeta };
})();
