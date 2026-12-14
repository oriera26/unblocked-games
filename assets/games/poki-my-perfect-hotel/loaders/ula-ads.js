/* ula-ads.js · el sistema d'anuncis del «My Perfect Hotel».
 *
 * Les regles són aquestes:
 *
 *   1. Cap anunci automàtic. Els anuncis que interrompen el joc
 *      (intersticials, els de pantalla completa) no es mostren mai:
 *      el joc continua igual, sense pauses ni finestres. El sistema
 *      d'anuncis de Poki es queda en mode «sense anuncis», així que
 *      ni tan sols carrega la pila d'anuncis (ni el GPT de Google ni
 *      l'IMA) i no fa cap petició a fora.
 *
 *   2. Els anuncis recompensats (els que el joc offers per una
 *      bonificació) sí que es poden veure, però només quan l'usuari
 *      demana la bonificació d'un botó del joc. El vídeo és curt i
 *      l'usuari l'ha de mirar 5 segons abans de poder-lo tancar;
 *      si el tanca abans, no hi ha recompensa.
 *
 * El vídeo és vertical (9:16), així que la resta de la pantalla
 * s'emplena amb una còpia del mateix vídeo, difuminada: el requadre
 * central queda net i el fons no deixa veure els marges en negre.
 *
 * Aquest fitxer el carrega l'index.html del joc abans del carregador
 * de Poki, perquè ha de poder interceptar l'assignació de
 * `window.PokiSDK` (el carregador de Poki i el seu nucli s'encarreguen
 * d'aquesta variable en moments diferents).
 */
(function () {
    'use strict';

    /* --- configuració ------------------------------------------------ */

    const CONFIG = {
        /* Segons que cal mirar abans de poder tancar l'anunci. */
        segons: 5,
        /* El vídeo principal: vertical (9:16). L'usuari hi posa el seu
           vídeo aquí; si no hi és, es provenen les reserves. */
        video: 'media/anunci-vertical.webm',
        videoAlternatiu: 'media/anunci-vertical.mp4',
        /* Vídeo de l'anunci definitiu (16:9, ~13 s). La resta de la
           pantalla s'emplena amb una còpia difuminada del mateix vídeo.
           Els vídeos de Poki no es publiquen al lloc (són massa
           grossos per al límit de GitHub Pages): es serveixen des del
           mateix repositori, que els deixa amb CORS obert. */
        reserves: [
            {
                src:
                    'https://raw.githubusercontent.com/oriera26/unblocked-games/main/assets/videos/poki/zombie-rush-low.webm',
                nom: 'Zombie Rush'
            },
            {
                src:
                    'https://raw.githubusercontent.com/oriera26/unblocked-games/main/assets/videos/poki/tunnel-rush-low.webm',
                nom: 'Tunnel Rush'
            },
            {
                src:
                    'https://raw.githubusercontent.com/oriera26/unblocked-games/main/assets/videos/poki/merge-round-racers-low.webm',
                nom: 'Merge Round Racers'
            }
        ],
        /* Temps màxim que s'espera un vídeo abans de provar el següent. */
        tempsCarregaMs: 8000,
        /* Text de la pantalla. */
        texts: {
            titol: 'Anunci',
            espera: 'Mira {s} s per obtenir la recompensa',
            llest: 'Ja pots tancar i obtenir la recompensa',
            tanca: 'Tancar',
            cancela: 'Cancel·lar',
            error: "No s'ha pogut carregar l'anunci."
        }
    };

    /* --- l'últim clic de l'usuari ------------------------------------ */

    /* El joc demana l'anunci recompensat des del codi de Unity, que no
       pot saber si l'usuari ha clicat o no. Per això es mira si hi ha
       hagut un clic recent: si el joc demana l'anunci sense que l'usuari
       hagi clicat res, és una crida automàtica i no es mostra cap
       anunci (ni es concedeix cap bonificació). Amb el vídeo de la
       bonificació, l'usuari sempre ha de prémer el botó «anunci» del
       joc, així que el clic sempre hi és. */
    const FINESTRA_CLIC_MS = 6000;
    let ultimClic = -Infinity;

    function marcaClic() {
        ultimClic = performance.now();
    }

    ['pointerdown', 'mousedown', 'touchstart', 'click'].forEach((event) => {
        window.addEventListener(event, marcaClic, true);
    });

    /* --- estil ------------------------------------------------------- */

    const ESTIL = `
.ula-ad {
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #05070b;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    color: #eef3fb;
    -webkit-user-select: none;
    user-select: none;
}
.ula-ad-fons {
    position: absolute;
    inset: -15%;
    overflow: hidden;
    pointer-events: none;
}
.ula-ad-fons video {
    width: 100%;
    height: 100%;
    object-fit: cover;
    filter: blur(46px) saturate(1.25) brightness(.5);
    transform: scale(1.15);
}
.ula-ad-marco {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    max-width: 94vw;
}
.ula-ad-mar {
    display: block;
    width: min(88vw, 810px);
    height: auto;
    aspect-ratio: 16 / 9;
    object-fit: contain;
    /* Transparent a propòsit: si el vídeo no és exactament 16:9, les
       franjes que quedin mostren el vídeo difuminat del fons, en lloc
       de bandes negres. */
    background: transparent;
    border-radius: 20px;
    box-shadow: 0 28px 70px rgba(0, 0, 0, .65);
}
.ula-ad-titol {
    margin: 0;
    font-size: 13px;
    letter-spacing: .18em;
    text-transform: uppercase;
    color: rgba(238, 243, 251, .72);
}
.ula-ad-barra {
    width: min(78vw, 420px);
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, .2);
    overflow: hidden;
}
.ula-ad-barra > i {
    display: block;
    height: 100%;
    width: 0;
    border-radius: 999px;
    background: linear-gradient(90deg, #37d67a, #7cf2c0);
    transition: width .12s linear;
}
.ula-ad-avís {
    margin: 0;
    font-size: 15px;
    color: rgba(238, 243, 251, .9);
    text-align: center;
    min-height: 1.2em;
}
.ula-ad-botons {
    display: flex;
    gap: 10px;
}
.ula-ad button {
    appearance: none;
    border: 0;
    border-radius: 999px;
    padding: 11px 26px;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    background: #37d67a;
    color: #062012;
    transition: opacity .15s ease, transform .15s ease;
}
.ula-ad button:disabled {
    opacity: .38;
    cursor: default;
}
.ula-ad button:not(:disabled):hover {
    transform: translateY(-1px);
}
.ula-ad button.secundari {
    background: rgba(255, 255, 255, .16);
    color: #eef3fb;
}
.ula-ad-error {
    margin: 0;
    max-width: 30ch;
    text-align: center;
    font-size: 15px;
    color: #ffb4b4;
}
`;

    let estilAfegit = false;

    function afegeixEstil() {
        if (estilAfegit) return;
        estilAfegit = true;
        const style = document.createElement('style');
        style.textContent = ESTIL;
        (document.head || document.documentElement).appendChild(style);
    }

    /* --- el reproductor ---------------------------------------------- */

    /**
     * Crea la pantalla de l'anunci. El vídeo s'hi posa després (quan
     * arriba), perquè la pantalla surti de seguida: l'usuari ha de veure
     * que el botó ha fet clic, encara que el vídeo trigui una mica a
     * baixar.
     *
     * @returns {{element: HTMLElement, mar: HTMLVideoElement, fons: HTMLVideoElement,
     *            barra: HTMLElement, avís: HTMLElement, bTanca: HTMLButtonElement,
     *            bCancela: HTMLButtonElement}}
     */
    function creaPantalla() {
        afegeixEstil();

        const element = document.createElement('div');
        element.className = 'ula-ad';
        element.setAttribute('role', 'dialog');
        element.setAttribute('aria-modal', 'true');
        element.setAttribute('aria-label', 'Anunci');

        element.innerHTML = `
            <div class="ula-ad-fons"><video muted playsinline loop></video></div>
            <div class="ula-ad-marco">
                <p class="ula-ad-titol">${CONFIG.texts.titol}</p>
                <video class="ula-ad-mar" playsinline></video>
                <div class="ula-ad-barra"><i></i></div>
                <p class="ula-ad-avís"></p>
                <div class="ula-ad-botons">
                    <button type="button" class="ula-ad-tanca" disabled>${CONFIG.texts.tanca}</button>
                    <button type="button" class="ula-ad-secundari ula-ad-cancel·la">${CONFIG.texts.cancela}</button>
                </div>
            </div>`;

        const fons = element.querySelector('.ula-ad-fons video');
        const mar = element.querySelector('.ula-ad-mar');
        const barra = element.querySelector('.ula-ad-barra > i');
        const avís = element.querySelector('.ula-ad-avís');
        const bTanca = element.querySelector('.ula-ad-tanca');
        const bCancela = element.querySelector('.ula-ad-secundari');

        return { element, mar, fons, barra, avís, bTanca, bCancela };
    }

    /**
     * Es crea el vídeo. Si el principal no es pot decodificar, es prova
     * el següent de la llista.
     *
     * @param {{src: string, nom?: string}[]} candidats
     * @returns {Promise<{src: string, nom?: string}>}
     */
    function carregaVideo(candidats) {
        return new Promise((resolve, reject) => {
            let index = 0;

            const prova = () => {
                if (index >= candidats.length) {
                    reject(new Error("cap vídeo de l'anunci s'ha pogut carregar"));
                    return;
                }
                const candidat = candidats[index++];
                const video = document.createElement('video');
                video.preload = 'auto';
                video.muted = true;
                video.playsInline = true;
                video.loop = true;
                video.src = candidat.src;

                let resolta = false;
                const neteja = () => {
                    resolta = true;
                    clearTimeout(temps);
                    video.removeEventListener('canplay', neteja);
                    video.removeEventListener('error', neteja);
                };
                const temps = setTimeout(() => {
                    if (resolta) return;
                    neteja();
                    prova();
                }, CONFIG.tempsCarregaMs);

                video.addEventListener('canplay', () => {
                    if (resolta) return;
                    neteja();
                    resolve(candidat);
                });
                video.addEventListener('error', () => {
                    if (resolta) return;
                    neteja();
                    prova();
                });
                video.load();
            };

            prova();
        });
    }

    /**
     * Mostra l'anunci recompensat.
     *
     * @param {any[]} args els arguments que el joc passa a `rewardedBreak`
     * @returns {Promise<boolean>} `true` si l'usuari ha mirat l'anunci
     *          sencer i hi ha recompensa; `false` si ha cancel·lat.
     */
    function mostraAnunciRecompensat(args) {
        /* El SDK de Poki rep un objecte amb `onStart` (o una funció) per
           avisar que l'anunci comença. Aquí el cridem quan el vídeo
           s'engega, que és quan el joc s'ha de pausar. */
        let onStart = null;
        const primer = args && args[0];
        if (typeof primer === 'function') onStart = primer;
        else if (primer && typeof primer === 'object' && typeof primer.onStart === 'function') {
            onStart = primer.onStart;
        }

        return new Promise((resolve) => {
            const candidats = [
                { src: CONFIG.video },
                { src: CONFIG.videoAlternatiu },
                ...CONFIG.reserves
            ];

            let pantalla = null;
            let resolta = false;

            const acabat = (recompensa) => {
                if (resolta) return;
                resolta = true;
                document.removeEventListener('keydown', tecla, true);
                if (pantalla) {
                    pantalla.element.remove();
                    for (const v of [pantalla.mar, pantalla.fons]) {
                        if (!v) continue;
                        v.pause();
                        v.removeAttribute('src');
                        v.load();
                    }
                }
                resolve(recompensa);
            };

            const tecla = (event) => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    acabat(false);
                }
            };

            carregaVideo(candidats).then(
                (video) => {
                    pantalla = creaPantalla(video);
                    document.body.appendChild(pantalla.element);

                    const mar = pantalla.mar;
                    const fons = pantalla.fons;
                    const barra = pantalla.barra;
                    const avís = pantalla.avís;
                    const bTanca = pantalla.bTanca;

                    /* El temps de reproducció real (no es compta mentre
                       està en pausa ni si l'usuari endavant el vídeo). */
                    const inici = performance.now();
                    let mirat = 0;
                    let darrer = performance.now();
                    let sonant = false;
                    let haReproduit = false;
                    let aturatDesde = 0;
                    let intents = 0;
                    let jaFocusat = false;

                    const mira = () => {
                        const ara = performance.now();

                        /* Si el vídeo s'ha aturat, es torna a provar de
                           reproduir-lo (el navegador el pot aturar sol). */
                        if (!sonant && mar.paused && ++intents % 10 === 0) {
                            mar.muted = true;
                            mar.play().catch(() => {});
                        }

                        /* L'usuari no pot quedar atrapat: si el vídeo no
                           s'ha pogut reproduir (o fa massa temps que
                           s'ha aturat), el temps compta igual. */
                        if (!sonant) {
                            if (!haReproduit && ara - inici > 3000) {
                                sonant = true;
                            } else if (haReproduit && ara - aturatDesde > 2000) {
                                sonant = true;
                            }
                        }

                        if (sonant) mirat += ara - darrer;
                        darrer = ara;

                        const objectiu = CONFIG.segons * 1000;
                        const proporcio = Math.min(1, mirat / objectiu);
                        barra.style.width = `${proporcio * 100}%`;

                        const resten = Math.max(0, Math.ceil((objectiu - mirat) / 1000));
                        if (proporcio >= 1) {
                            avís.textContent = CONFIG.texts.llest;
                            bTanca.disabled = false;
                            if (!jaFocusat) {
                                jaFocusat = true;
                                bTanca.focus({ preventScroll: true });
                            }
                        } else {
                            avís.textContent = CONFIG.texts.espera.replace('{s}', String(resten));
                        }
                    };

                    const rellotge = setInterval(() => {
                        mira();
                        if (resolta) clearInterval(rellotge);
                    }, 100);

                    /* Els esdeveniments es connecten al vídeo que hi ha
                       a la pantalla (no al candidat que s'ha provat:
                       aquell objecte només porta l'adreça). */
                    mar.addEventListener('play', () => {
                        sonant = true;
                        haReproduit = true;
                        darrer = performance.now();
                    });
                    mar.addEventListener('pause', () => {
                        sonant = false;
                        aturatDesde = performance.now();
                        darrer = performance.now();
                    });
                    mar.addEventListener('ended', () => {
                        /* El vídeo és més curt que l'obligatori: es
                           torna a començar. */
                        mar.currentTime = 0;
                        mar.play().catch(() => {});
                    });

                    /* El botó de tancar només fa cosa quan ja s'ha mirat
                       el temps obligatori. */
                    bTanca.addEventListener('click', () => {
                        if (bTanca.disabled) return;
                        acabat(true);
                    });
                    pantalla.bCancela.addEventListener('click', () => acabat(false));

                    document.addEventListener('keydown', tecla, true);

                    /* El vídeo del fons va amb so apagat; el del centre,
                       amb so. Si el navegador el bloqueja (no hi ha hagut
                       cap gest), es torna a provar en silenci. */
                    mar.muted = false;
                    fons.muted = true;
                    const arrenca = () => {
                        const p = mar.play();
                        if (p && typeof p.catch === 'function') {
                            p.catch(() => {
                                mar.muted = true;
                                mar.play().catch(() => {});
                            });
                        }
                        fons.play().catch(() => {});
                    };
                    arrenca();

                    if (typeof onStart === 'function') {
                        try {
                            onStart();
                        } catch (e) {
                            console.warn("[ula] onStart de l'anunci:", e);
                        }
                    }
                },
                (error) => {
                    console.error("[ula] no s'ha pogut mostrar l'anunci:", error);
                    /* Sense vídeo no hi ha anunci: no hi ha recompensa,
                       i s'ho diu a l'usuari. */
                    const cap = document.createElement('div');
                    cap.className = 'ula-ad';
                    cap.innerHTML = `
                        <div class="ula-ad-marco">
                            <p class="ula-ad-titol">${CONFIG.texts.titol}</p>
                            <p class="ula-ad-error">${CONFIG.texts.error}</p>
                            <button type="button" class="ula-ad-secundari">${CONFIG.texts.tanca}</button>
                        </div>`;
                    document.body.appendChild(cap);
                    const b = cap.querySelector('button');
                    b.addEventListener('click', () => {
                        cap.remove();
                        acabat(false);
                    });
                    document.addEventListener('keydown', tecla, true);
                }
            );
        });
    }

    /* --- lligat amb el SDK de Poki ----------------------------------- */

    /**
     * Envolta un mètode del SDK perquè el que es mostri sigui el
     * reproductor nostre i no l'anunci de Poki.
     *
     * Es fa amb un accessor (`get`/`set`) i no amb una assignació
     * simple, perquè el nucli de Poki (`poki-sdk-core.js`) copia els
     * seus mètodes sobre `window.PokiSDK` després que el carregador
     * l'hagi creat: amb una assignació simple, el mètode de Poki
     * sobreescriuria el nostre i l'anunci de Poki tornaria a
     * aparèixer. Amb l'accessor, qualsevol assignació posterior queda
     * connectada a l'instant.
     *
     * @param {any} sdk
     * @param {string} nom
     * @param {Function} fabricant crea el nostre mètode a partir de l'original
     */
    function connectaMetode(sdk, nom, fabricant) {
        const actual = sdk[nom];
        /* Ja és el nostre: no hi ha res a fer. */
        if (typeof actual === 'function' && actual.__ula) return;

        const envoltat = fabricant(typeof actual === 'function' ? actual : null);
        envoltat.__ula = true;
        envoltat.__ulaOriginal = typeof actual === 'function' ? actual : null;

        try {
            Object.defineProperty(sdk, nom, {
                configurable: true,
                enumerable: true,
                get() {
                    return envoltat;
                },
                set(v) {
                    /* El nucli de Poki reassigna el mètode: es guarda,
                       però el que s'executa continua sent el nostre. */
                    if (typeof v === 'function') envoltat.__ulaOriginal = v;
                }
            });
        } catch (e) {
            if (typeof actual === 'function') sdk[nom] = envoltat;
        }
    }

    /**
     * Prepara el SDK de Poki perquè es comporti com es vol.
     *
     * @param {any} sdk
     * @returns {any}
     */
    function connecta(sdk) {
        if (!sdk || typeof sdk !== 'object') return sdk;

        /* L'anunci recompensat: el vídeo curt nostre. */
        connectaMetode(sdk, 'rewardedBreak', () =>
            function rewardedBreak(...args) {
                /* Sense un clic recent de l'usuari, la crida és
                   automàtica: no es mostra cap anunci i no hi ha
                   bonificació. */
                if (performance.now() - ultimClic > FINESTRA_CLIC_MS) {
                    console.info("[ula] l'anunci recompensat s'ha demanat sense cap clic: es rebutja");
                    return Promise.resolve(false);
                }
                return mostraAnunciRecompensat(args);
            }
        );

        /* Els anuncis que interrompen el joc: mai. */
        connectaMetode(sdk, 'commercialBreak', () =>
            function commercialBreak(...args) {
                const cb = args.find((a) => typeof a === 'function');
                if (cb) {
                    try {
                        cb();
                    } catch (e) {
                        console.warn("[ula] onStart de l'anunci automàtic:", e);
                    }
                }
                return Promise.resolve();
            }
        );

        /* Publicitat mostrada pel joc (sense recompensa): res. */
        connectaMetode(sdk, 'displayAd', () => function displayAd() {});

        return sdk;
    }

    /* El carregador de Poki (`poki-sdk.js`) assigna `window.PokiSDK` i
       el seu nucli (`poki-sdk-core.js`) hi copia després els seus mètodes
       (entre d'ells, el `rewardedBreak` de debò). Es captura l'assignació
       de la variable per poder-hi connectar sempre, quan passi. */
    let valor = typeof window.PokiSDK === 'undefined' ? undefined : window.PokiSDK;

    try {
        Object.defineProperty(window, 'PokiSDK', {
            configurable: true,
            get() {
                return valor;
            },
            set(sdk) {
                valor = connecta(sdk);
            }
        });
    } catch (e) {
        /* Si no es pot interceptar la variable, es connecta quan pugui. */
        valor = connecta(valor);
    }

    if (valor) connecta(valor);

    /* Per a les proves i per al diagnòstic. */
    window.ulaAds = {
        mostra: mostraAnunciRecompensat,
        config: CONFIG,
        haClicatAra: () => performance.now() - ultimClic <= FINESTRA_CLIC_MS,
        ultimClic: () => ultimClic
    };
})();
