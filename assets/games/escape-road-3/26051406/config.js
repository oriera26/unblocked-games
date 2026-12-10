/* Rutes del motor i de les dades d'Escape Road 3.
 *
 * Tot és local, al mateix origen: el joc el servim nosaltres des de
 * `assets/games/escape-road-3/`, de manera que es pot jugar dins del
 * modal del catàleg (una pàgina aïllada) sense que el navegador
 * bloquegi el requadre.
 */
(function () {
    'use strict';

    var versionFolder = 'escape-road-3/26051406/';
    var buildUrl = versionFolder + 'Build';

    window.ER3 = {
        loaderUrl: buildUrl + '/escape-road-3-v26051406.loader.js',
        config: {
            dataUrl: buildUrl + '/escape-road-3-v26051406.data.unityweb',
            frameworkUrl: buildUrl + '/escape-road-3-v26051406.framework.js.unityweb',
            codeUrl: buildUrl + '/escape-road-3-v26051406.wasm.unityweb',
            streamingAssetsUrl: versionFolder + 'StreamingAssets',
            companyName: 'ulaGames',
            productName: 'Escape Road 3',
            productVersion: '26051406',
            gameId: 'escape-road-3'
        }
    };

    /* El motor del joc (el que va posar el lloc que l'hosting) fa servir
     * un objecte global `config` amb les dades del lloc: sense ell, el
     * motor llança un error en arrencar i queden sense definir diverses
     * funcions seves.
     *
     * Les mètriques i els anuncis no es fan servir (es deixa l'adreça de
     * l'API buida), de manera que el joc no crida res fora del nostre
     * lloc i funciona igual. */
    window.config = window.config || {};
    window.config.gameId = 'escape-road-3';
    window.config.eventAPI = '';
    window.config.eventLog = false;
})();
