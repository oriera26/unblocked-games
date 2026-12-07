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
})();
