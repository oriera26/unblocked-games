/**
 * boot-watch.js · el pla B si l'aplicació no arriba a arrencar.
 *
 * És un script clàssic (no un mòdul) carregat amb `defer` just abans de
 * `main.js`. Si el mòdul no arriba mai —xarxa caiguda, servidor a
 * mitges—, aquest fitxer igualment corre i, al cap d'uns segons,
 * converteix la graella buida en un avís amb un botó per tornar-ho a
 * provar. Si l'aplicació arrenca, `main.js` despacha `ula:boot-ok` al
 * document i el temporitzador s'apaga.
 *
 * També apaga la pàgina de càrrega (la negra amb el mando) quan es
 * queda sense graella: sinó, l'usuari es quedaria mirant un pantalló
 * negre sense saber què passa.
 *
 * I si la pàgina sí que ha arribat però l'aplicació no arrenca, es
 * recarrega una sola vegada automàticament. GitHub Pages, just
 * després d'un desplegament, deixa a la seva CDN algunes entrades amb
 * el cos buit: un mòdul bui[t] fa que `main.js` no pugui executar-se
 * i el lloc mostri aquest avís. Una segona càrrega, un moment
 * després, ja troba el fitxer sencer (l'entrada buida de la CDN
 * expira sola). Si tot i així no arrenca, es mostra l'avís amb el
 * botó, com sempre.
 *
 * El text va escrit a mà en tres idiomes: quan aquesta pantalla surt,
 * `i18n.js` no s'ha pogut carregar i no hi ha ningú que tradueixi res.
 * Es tria pel que diu el navegador; la resta d'idiomes veuen l'anglès.
 */

(function () {
    'use strict';

    /** Marge generós: en una xarxa lenta la graella pot trigar, i el pla
        B no ha de sortir mentre l'aplicació encara pot arribar. */
    var LIMIT_MS = 9000;

    /** La marca del reinici: només se'n fa un per pestanya. */
    var RETRY_KEY = 'ula:boot-retry';

    var STRINGS = {
        ca: [
            'El catàleg no s\'ha pogut carregar',
            'Sembla que la connexió no va. Comprova-la i torna-ho a provar.',
            'Torna-ho a provar'
        ],
        es: [
            'El catálogo no se ha podido cargar',
            'Parece que la conexión no funciona. Compruébala y vuelve a intentarlo.',
            'Vuelve a intentarlo'
        ],
        en: [
            'The catalog could not load',
            'Your connection seems to be down. Check it and try again.',
            'Try again'
        ]
    };

    function strings() {
        var lang = String(navigator.language || 'en').slice(0, 2).toLowerCase();
        return STRINGS[lang] || STRINGS.en;
    }

    // El forat del logotip del nav porta un esquelet (`logo-loading` al
    // HTML). S'ha de treure tan bon punt la imatge és sencera: si
    // esperéssim l'arrencada dels mòduls, en una xarxa lenta el PNG
    // arribaria molt abans i el shimmer es veuria per les vores
    // transparents del logo. ui.js fa la mateixa comprovació quan corre.
    (function watchLogo() {
        var img = document.getElementById('logoImg');
        if (!img) return;
        var clear = function () {
            img.classList.remove('logo-loading');
        };
        if (img.complete && img.naturalWidth) return clear();
        img.addEventListener('load', clear, { once: true });
        img.addEventListener('error', clear, { once: true });
    })();

    var timer = null;
    var ok = false;

    /**
     * Reinicia la pàgina una sola vegada.
     *
     * Només quan la xarxa hi és (sinó no hi ha res a reintentar) i
     * quan encara no s'ha reintentat en aquesta pestanya. La marca es
     * desa a `sessionStorage`: en sortir i tornar a entrar, es pot
     * provar de nou.
     *
     * @returns {boolean} si s'ha demanat el reinici
     */
    function tryReload() {
        if (ok || document.documentElement.dataset.booted === '1') return false;
        if (navigator.onLine === false) return false;

        var jaRetat = false;
        try {
            jaRetat = sessionStorage.getItem(RETRY_KEY) === '1';
        } catch (e) {
            /* sense sessionStorage no es pot recordar: no es reinicia */
            return false;
        }
        if (jaRetat) return false;

        try {
            sessionStorage.setItem(RETRY_KEY, '1');
        } catch (e) {
            return false;
        }

        /* Es torna a demanar la pàgina amb una marca nova, perquè el
           navegador tampoc no serveixi la còpia que té a la memòria
           cau. */
        var url = new URL(window.location.href);
        url.searchParams.set('r', String(Date.now()));
        window.location.replace(url.toString());
        return true;
    }

    function showFallback() {
        // Si l'aplicació ja ha arrencat (o el document ja n'ha estat
        // informat), no hi ha res a fer.
        if (ok || document.documentElement.dataset.booted === '1') return;

        var grid = document.getElementById('gameGrid');
        if (!grid) return;

        // La pàgina de càrrega (la negra amb el mando) tapa la graella:
        // si el mòdul no ha arribat, no hi ha res a ensenyar a sota.
        var boot = document.getElementById('bootScreen');
        if (boot) {
            boot.classList.add('is-hidden');
            window.setTimeout(function () { boot.remove(); }, 700);
        }

        var text = strings();

        var panel = document.createElement('div');
        panel.className = 'boot-fallback';
        panel.id = 'bootFallback';

        var title = document.createElement('p');
        title.className = 'boot-fallback-title';
        title.textContent = text[0];

        var desc = document.createElement('p');
        desc.className = 'boot-fallback-text';
        desc.textContent = text[1];

        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'reset-btn boot-fallback-btn';
        button.textContent = text[2];
        button.addEventListener('click', function () {
            window.location.reload();
        });

        panel.appendChild(title);
        panel.appendChild(desc);
        panel.appendChild(button);

        grid.classList.remove('skeleton-grid');
        grid.replaceChildren(panel);
    }

    /** La crida que fa `main.js` quan l'aplicació ja corre. */
    document.addEventListener('ula:boot-ok', function () {
        ok = true;
        if (timer) clearTimeout(timer);
        timer = null;
        document.documentElement.dataset.booted = '1';

        /* Es treu la marca del reinici de l'adreça: l'usuari no ha de
           veure un paràmetre que no li diu res. */
        try {
            var url = new URL(window.location.href);
            if (url.searchParams.has('r')) {
                url.searchParams.delete('r');
                history.replaceState(null, '', url.toString());
            }
        } catch (e) {
            /* amb `file://` el navegador no deixa canviar l'adreça: no
               és res, la marca és inocua */
        }
    });

    // Si la connexió torna abans que l'usuari hi faci res, es recarrega
    // sol: aquesta pantalla només hi és perquè no hi havia xarxa.
    window.addEventListener('online', function () {
        if (!ok) window.location.reload();
    });

    timer = setTimeout(function () {
        /* Abans de mostrar l'avís, es prova un reinici: si el problema
           és un fitxer buit servit per la CDN, la segona càrrega ja
           el trobarà sencer. */
        if (tryReload()) return;
        showFallback();
    }, LIMIT_MS);
})();
