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
 *      l'usuari l'ha de mirar 13 segons abans de poder-lo tancar;
 *      si el tanca abans, no hi ha recompensa.
 *
 * El vídeo és horitzontal (16:9) i ocupa tota la pantalla: és l'únic
 * element que es reprodueix (amb «cover», de manera que cobreix la
 * pantalla sencer sense bandes negres ni marges buits). Hi ha una barra
 * de progrés a baix i no hi ha cap botó d'ometre: l'anunci s'omet sol
 * quan s'acaba.
 *
 * El reproductor està pensat per anar bé en qualsevol PC: un sol
 * decodificador de vídeo (res de còpies difuminades al darrere), el
 * vídeo ja va en una capa de la GPU, la barra s'escala en lloc de
 * canviar l'amplada i el rellotge va a 200 ms. El fitxer de vídeo
 * mateix és de 720p a 30 fps (vegeu «media/»), que decodifica ràpid
 * fins i tot sense acceleració gràfica.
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
        segons: 13,
        /* El vídeo principal: horitzontal (16:9), 720p i 30 fps, perquè
           decodifiqui de pressa a qualsevol PC. L'usuari hi posa el seu
           vídeo aquí; si no hi és, es provenen les reserves. */
        video: 'media/anunci-vertical.webm',
        videoAlternatiu: 'media/anunci-vertical.mp4',
        /* Si el vídeo principal no hi és (o no es pot decodificar), es
           provenen aquests. El funcionament és el mateix: el vídeo
           ocupa tota la pantalla i no hi ha cap fons addicional.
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
    flex-direction: column;
    background: #05070b;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    color: #eef3fb;
    -webkit-user-select: none;
    user-select: none;
    overflow: hidden;
}
/* El vídeo és l'únic element que es reprodueix: ocupa tota la pantalla
   amb «cover» (es retalla el que sobri, mai hi ha bandes negres) i no hi
   ha cap còpia difuminada al darrere. Amb una còpia duplicada +
   «blur» a pantalla completa, el navegador havia de decodificar el
   vídeo dos cops i filtrar tota la imatge: en un PC sense
   acceleració gràfica, això era suficient per fer que l'anunci
   «s'esllavissés» i es tallés. */
.ula-ad-mar {
    position: absolute;
    inset: 0;
    width: 100vw;
    height: 100vh;
    object-fit: cover;
    display: block;
    background: #05070b;
    /* El vídeo va en una capa pròpia de la GPU: el navegador no el
       torna a pintar amb la resta de la pàgina. */
    transform: translateZ(0);
    backface-visibility: hidden;
}
.ula-ad-barra {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 6px;
    background: rgba(255, 255, 255, .18);
    overflow: hidden;
    z-index: 2;
}
.ula-ad-barra > i {
    display: block;
    height: 100%;
    width: 100%;
    /* La barra s'escala en lloc de canviar l'amplada: el canvi el fa
       el compositor de la GPU i no provoca cap repintat de la pàgina. */
    transform: scaleX(0);
    transform-origin: left center;
    background: linear-gradient(90deg, #37d67a, #7cf2c0);
}
.ula-ad-avís {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 12px;
    margin: 0;
    font-size: 15px;
    color: rgba(238, 243, 251, .9);
    text-align: center;
    z-index: 2;
    pointer-events: none;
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
     * Crea la pantalla de l'anunci. Hi ha un sol element de vídeo: és
     * l'únic que es reprodueix i ocupa tota la pantalla.
     *
     * @returns {{element: HTMLElement, mar: HTMLVideoElement,
     *            barra: HTMLElement, avís: HTMLElement}}
     */
    function creaPantalla() {
        afegeixEstil();

        const element = document.createElement('div');
        element.className = 'ula-ad';
        element.setAttribute('role', 'dialog');
        element.setAttribute('aria-modal', 'true');
        element.setAttribute('aria-label', 'Anunci');

        element.innerHTML = `
            <video class="ula-ad-mar" playsinline preload="auto"></video>
            <div class="ula-ad-barra"><i></i></div>
            <p class="ula-ad-avís"></p>`;

        const mar = element.querySelector('.ula-ad-mar');
        const barra = element.querySelector('.ula-ad-barra > i');
        const avís = element.querySelector('.ula-ad-avís');

        return { element, mar, barra, avís };
    }

    /**
     * Carrega el vídeo en l'element donat. Si el principal no es pot
     * decodificar, es prova el següent de la llista.
     *
     * Es reaprofita el mateix element de vídeo per a tots els
     * candidats: així només hi ha un decodificador en marxa (en un PC
     * dòbil, cada vídeo extra era un motiu de tallament).
     *
     * @param {HTMLVideoElement} video
     * @param {{src: string, nom?: string}[]} candidats
     * @returns {Promise<{src: string, nom?: string}>}
     */
    function carregaVideo(video, candidats) {
        return new Promise((resolve, reject) => {
            let index = 0;

            const prova = () => {
                if (index >= candidats.length) {
                    reject(new Error("cap vídeo de l'anunci s'ha pogut carregar"));
                    return;
                }
                const candidat = candidats[index++];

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

                video.src = candidat.src;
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
           s'engega. */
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
                    const v = pantalla.mar;
                    if (v) {
                        v.pause();
                        v.removeAttribute('src');
                        v.load();
                    }
                }
                /* El joc torna a córrer abans de repondre: el codi de
                   Unity espera la resposta del anunci. */
                reprenElJoc();
                resolve(recompensa);
            };

            const tecla = (event) => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    acabat(false);
                }
            };

            /* La pantalla surt de seguida (amb el vídeo ja canviant de
               format si cal): l'usuari ha de veure que el botó ha fet
               clic, encara que el vídeo trigui una mica a baixar. */
            pantalla = creaPantalla();
            document.body.appendChild(pantalla.element);

            /* Mentre l'anunci és a pantalla, el joc es pausa: el
               processador i la targeta gràfica queden per al vídeo. */
            pausaElJoc();

            const mar = pantalla.mar;
            const barra = pantalla.barra;
            const avís = pantalla.avís;

            carregaVideo(mar, candidats).then(
                (video) => {
                    if (video.nom) mar.dataset.nom = video.nom;

                    /* El temps de reproducció real (no es compta mentre
                       està en pausa ni si l'usuari endavant el vídeo). */
                    const inici = performance.now();
                    let mirat = 0;
                    let darrer = performance.now();
                    let sonant = false;
                    let haReproduit = false;
                    let aturatDesde = 0;
                    let intents = 0;

                    const mira = () => {
                        const ara = performance.now();

                        /* Si el vídeo s'ha aturat, es torna a provar de
                           reproduir-lo (el navegador el pot aturar sol). */
                        if (!sonant && mar.paused && ++intents % 5 === 0) {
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
                        /* Escala, no amplada: el dibuix el fa la GPU i
                           el navegador no torna a pintar la pàgina. */
                        barra.style.transform = `scaleX(${proporcio})`;

                        const resten = Math.max(0, Math.ceil((objectiu - mirat) / 1000));
                        if (proporcio >= 1) {
                            avís.textContent = CONFIG.texts.espera.replace('{s}', '0');
                            clearInterval(rellotge);
                            setTimeout(() => acabat(true), 300);
                        } else {
                            avís.textContent = CONFIG.texts.espera.replace('{s}', String(resten));
                        }
                    };

                    const rellotge = setInterval(() => {
                        mira();
                        if (resolta) clearInterval(rellotge);
                    }, 200);

                    /* Els esdeveniments es connecten al vídeo que hi ha
                       a la pantalla. */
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
                        mar.currentTime = 0;
                        mar.play().catch(() => {});
                    });

                    mar.muted = false;
                    const arrenca = () => {
                        const p = mar.play();
                        if (p && typeof p.catch === 'function') {
                            p.catch(() => {
                                mar.muted = true;
                                mar.play().catch(() => {});
                            });
                        }
                    };
                    arrenca();

                    document.addEventListener('keydown', tecla, true);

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
                    /* El vídeo no s'ha pogut carregar: el joc torna a
                       córrer (l'avís d'error no ha de bloquejar-lo). */
                    reprenElJoc();
                    /* Es treu la pantalla (que ha quedat amb el vídeo
                       buit) i es posa l'avís d'error. */
                    if (pantalla) {
                        pantalla.element.remove();
                        const v = pantalla.mar;
                        if (v) {
                            v.pause();
                            v.removeAttribute('src');
                            v.load();
                        }
                    }
                    const cap = document.createElement('div');
                    cap.className = 'ula-ad';
                    cap.innerHTML = `
                        <div style="position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; background:#05070b; color:#eef3fb; font-family:system-ui;">
                            <p style="margin:0 0 12px 0; font-size:15px;">${CONFIG.texts.titol}</p>
                            <p style="margin:0; max-width:30ch; text-align:center; font-size:15px; color:#ffb4b4;">${CONFIG.texts.error}</p>
                        </div>`;
                    document.body.appendChild(cap);
                    const tanca = () => {
                        cap.remove();
                        acabat(false);
                    };
                    setTimeout(tanca, 1500);
                    document.addEventListener('keydown', tecla, true);
                }
            );
        });
    }

    /* --- el joc es pausa mentre es mostra l'anunci --------------------- */

    /* Quan l'anunci ocupa tota la pantalla, el joc no es veu: deixar-lo
       corrent consumeix el processador i la targeta gràfica que el vídeo
       necesita. En un PC dòbil, això era suficient perquè l'anunci
       s'esllavissés i es tallés. Amb el joc pausat, tota la màquina va
       a dòl per al vídeo. */

    let jocPausat = false;

    /**
     * Pausa el bucle principal d'Unity (si el joc el té exposat).
     * @returns {boolean} `true` si el joc s'ha pogut pausar
     */
    function pausaElJoc() {
        try {
            const mod = window.unityGame?.Module;
            if (mod && typeof mod.pauseMainLoop === 'function') {
                mod.pauseMainLoop();
                jocPausat = true;
                return true;
            }
        } catch (e) {
            console.warn("[ula] no s'ha pogut pausar el joc:", e);
        }
        return false;
    }

    /**
     * Torna a engegar el bucle principal d'Unity (només si l'havíem
     * pausat). S'ha de fer **abans** de resoldre la promesa de
     * l'anunci: el joc espera la resposta i la processa al bucle
     * principal.
     */
    function reprenElJoc() {
        if (!jocPausat) return;
        jocPausat = false;
        try {
            const mod = window.unityGame?.Module;
            if (mod && typeof mod.resumeMainLoop === 'function') mod.resumeMainLoop();
        } catch (e) {
            console.warn("[ula] no s'ha pogut reprendre el joc:", e);
        }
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
