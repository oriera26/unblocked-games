/* Ponts entre el joc (Unity) i el JavaScript de la pàgina.
 *
 * El codi del joc crida aquestes funcions quan passa una acció (o un
 * error) perquè la pàgina original les tenia. Aquí només hi posem
 * versions buides: les mètriques i els anuncis d'azgame no es tenen
 * en aquesta còpia, però el joc ha de poder cridar-les sense que
 * l'excepció aturi l'escena de càrrega.
 */

/* Analítiques: no esSendingen res, però el joc les crida. */
function firebaseLogEvent(eventName, msg) {
    console.info('[Escape Road 3]', eventName, msg ?? '');
}

function firebaseLogEventParameter(eventName, eventParam) {
    console.info('[Escape Road 3]', eventName, eventParam ?? '');
}

function firebaseSetUserProperties(props) {
    /* sense analítiques no hi ha res a desar */
}

/* Pont de la SDK d'azgame: el joc hi parla amb varies funcions. */
function gmEvent(eventName, msg) {
    console.info('[Escape Road 3]', eventName, msg ?? '');
}

function gmStartGame(callbackFunction) {
    if (typeof callbackFunction === 'function') callbackFunction();
}

function gmStartAds(callbackFunction) {
    if (typeof callbackFunction === 'function') callbackFunction();
}

/* L'objecte que el joc busca a la finestra. Les funcions retornen
   l'objecte mateix perquè el joc pugui encadenar-les
   (`GMGameSDK.init(...).setVersion(...)`). */
window.GMSOFT_SDKTYPE = 'gm';
window.GMGameSDK = {
    init: function () { return window.GMGameSDK; },
    setVersion: function () { return window.GMGameSDK; },
    setSDKType: function () { return window.GMGameSDK; },
    SetSDKType: function () { return window.GMGameSDK; },
    setUserProperties: function () { return window.GMGameSDK; },
    trackEvent: function () {},
    trackEventParams: function () {},
    trackEventParameter: function () {}
};
