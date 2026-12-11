/**
 * preload.cjs · el pont entre l'app d'escriptori i la pàgina.
 *
 * L'app d'Electron i la web comparteixen el mateix codi, però l'app
 * ha de poder dir-li al catàleg que no és una pestanya de navegador:
 * no hi ha pestanya, no cal instal·lar res com a PWA i el servidor
 * local ja posa les capçaleres d'aïllament quan cal.
 *
 * Sense això, `window.ulaDesktop` era `undefined` i l'app es
 * comportava com si fos la web: oferia d'instal·lar-la, registrava
 * el service worker i els jocs que necessiten fils compartits no
 * s'aïllaven mai.
 *
 * És un preload *sandboxed*: només pot fer servir `contextBridge`, que
 * és justament el que cal. Per això és `.cjs` i no `.js`: el paquet és
 * de tipus `module` i els preloads s'executen en CommonJS.
 */
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('ulaDesktop', true);
