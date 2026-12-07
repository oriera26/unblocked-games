/* Arrenca el motor d'Escape Road 3 i mostra el progrés. */
(function () {
    'use strict';

    var start = performance.now();
    var progressElement = document.getElementById('progress_fill');
    var container = document.getElementById('unity-container');
    var canvas = document.getElementById('unity-canvas');
    var loadingBar = document.getElementById('loadingBlock');
    var progressText = document.getElementById('progress_text');

    var script = document.createElement('script');
    script.src = window.ER3.loaderUrl;

    script.onload = function () {
        createUnityInstance(canvas, window.ER3.config, function (progress) {
            progressElement.style.width = 100 * progress + '%';
            progressText.textContent = 'Carregant el joc... ' + Math.round(progress * 100) + '%';
            if (progress >= 99) {
                progressText.textContent = 'Preparant la partida...';
            }
        }).then(function (unityInstance) {
            window.unityInstance = unityInstance;
            container.style.display = 'block';
            setTimeout(function () {
                loadingBar.style.display = 'none';
                window.focus();
                console.info('[Escape Road 3] carregat en', Math.round(performance.now() - start), 'ms');
            }, 500);
        }).catch(function (message) {
            console.error("[Escape Road 3] no s'ha pogut arrencar:", message);
            progressElement.style.width = '100%';
            progressText.textContent = "No s'ha pogut carregar el joc: " + message;
        });
    };

    script.onerror = function () {
        progressText.textContent = "No s'ha pogut carregar el motor del joc.";
    };

    document.body.appendChild(script);
})();
