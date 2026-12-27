/**
 * mobile-redirect.js · redirecció automàtica a la versió mòbil.
 *
 * Si l'usuari entra a index.html des d'un dispositiu mòbil o d'una
 * pantalla estreta (<= 768 px), es redirigeix a assets/mobile/mobile.html.
 * No s'activa si ja estem a la versió mòbil ni si hi ha el paràmetre
 * ?desktop=1 o ?force=desktop (per permetre forçar la vista escriptori).
 */

(function () {
    var path = window.location.pathname;

    /* Ja estem a la versió mòbil: no fem res. */
    if (path.indexOf('/assets/mobile/mobile.html') !== -1) return;

    /* L'usuari ha forçat la vista escriptori. */
    var params = new URLSearchParams(window.location.search);
    if (params.get('desktop') === '1' || params.get('force') === 'desktop') return;

    /* Detecció de mòbil: userAgent o amplada de pantalla estreta. */
    var isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
        navigator.userAgent || navigator.platform || ''
    );
    var isNarrow = window.matchMedia('(max-width: 768px)').matches;

    if (!isMobileUA && !isNarrow) return;

    /* Redirigeix preservant el path relatiu i la consulta URL. */
    var target = 'assets/mobile/mobile.html';
    var search = window.location.search;
    if (search) {
        /* Elimina el paràmetre de forçat per no portar-lo al mòbil. */
        params.delete('desktop');
        params.delete('force');
        var qs = params.toString();
        if (qs) target += '?' + qs;
    }

    window.location.replace(target);
})();
