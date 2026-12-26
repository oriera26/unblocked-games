/**
 * ui.js · tot el que dibuixa i manipula el DOM.
 *
 * El mòdul no coneix cap global: rep els elements que necessita per
 * paràmetre o els busca per id, que és prou perquè el HTML està a la
 * nostra disposició. El que fa és agrupar el codi que abans vivia
 * escampat dins del <script> inline d'index.html, i treure'n els
 * `onclick=` que hi havia agafats al DOM.
 */

import {
    CATEGORIES,
    CATEGORY_ALL,
    CHUNK_SIZE,
    LOGO_DARK,
    LOGO_LIGHT,
    MAX_DOM_CARDS,
    REVEAL_STAGGER
} from './config.js';
import { filters, isFavorite, stats } from './state.js';
import { iconMarkup } from './icons.js';
import { localeOf, t } from './i18n.js';
import { isOfflineGame, stateOf } from './offline-games.js';
import { isPokiAvailable, isPokiGame } from './poki-status.js';
import { isRemoteVideo, rawUrl } from './remote-assets.js';
import { isPinned, pinnedFirst } from './catalogue.js';
import { buildProviderBadge, mountBadgesIn, openProviderModal } from './badges.js';

/**
 * L'adreça d'un vídeo.
 *
 * Els vídeos no viuen ni al lloc publicat ni al paquet de l'app
 * d'escriptori: són massa grossos per als dos (1 GB de
 * previsualitzacions en hover) i el navegador els pot tocar sense cap
 * carregador, perquè GitHub els dóna el tipus MIME que toca. Així que
 * es serveixen sempre des del repositori, igual al web i a l'app.
 *
 * @param {string} path ruta local del vídeo
 * @returns {string}
 */
function videoSrc(path) {
    return isRemoteVideo(path) ? rawUrl(path) : path;
}

export const $ = (id) => document.getElementById(id);

// LQIP helpers from lqip.js (loaded via defer before this module)
const { getImageUrls, HERO_SIZES } = window;

/* ================================================================
   Categories
   ================================================================ */

/**
 * L'etiqueta d'una categoria en l'idioma actiu.
 *
 * Si la clau no és enlloc (fitxer d'idioma pendent de carregar), es fa
 * servir el català que porta la pròpia constant: `t()` en aquest cas
 * retornaria la clau literal, i `cat.accio` a la píldora seria pitjor
 * que `Acció`.
 */
function categoryText(category) {
    const text = t(category.key);
    return text === category.key ? category.label : text;
}

/**
 * Construeix les píldores de categoria dins de #pillWrapper.
 *
 * Abans es creaven amb `item.onclick = ...`, un atributi de funció que
 * no serialitza i que impedeix que el botó respongui al teclado. Aquí
 * cada píldora és un <button>, que ja és focusable i ja té el
 * comportament d'Espai i Retorn de gratuït.
 */
/**
 * Context de l'acordió de categories del mòbil: el catàleg sencer i el
 * callback que llança un joc. `main.js` el fixa un cop (setAccordionContext)
 * i l'acordió el fa servir per construir, en desplegar una categoria, la
 * llista de jocs d'aquella categoria.
 */
let accordionCtx = { games: [], onLaunchGame: null };

/** Fixa el catàleg i el llançador de l'acordió mòbil. */
export function setAccordionContext(ctx) {
    if (ctx && Array.isArray(ctx.games)) accordionCtx = ctx;
}

/** Quants jocs es mostren per tanda a l'acordió abans de «Mostra'n més». */
const ACCORDION_CHUNK = 40;

export function renderCategories(onSelect) {
    const wrapper = $('pillWrapper');
    const list = $('filterList');
    if (!wrapper && !list) return;

    wrapper?.replaceChildren();

    // `replaceChildren` s'emporta també el fons que remarca la categoria
    // activa, i `moveActivePill` el necessita per pintar-lo sota la
    // píndola triada. El tornem a crear sempre, abans de les píndoles.
    const activeBg = document.createElement('div');
    activeBg.className = 'category-active-bg';
    activeBg.id = 'activePill';
    wrapper?.appendChild(activeBg);

    for (const category of CATEGORIES) {
        const active = category.id === filters.category;

        /* La píldora de l'escriptori. */
        if (wrapper) {
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'category-item';
            pill.id = `cat-${category.id}`;
            pill.setAttribute('aria-pressed', String(active));
            pill.innerHTML = `${iconMarkup(category.icon, { size: 13 })}<span>${categoryText(category)}</span>`;
            pill.addEventListener('click', () => onSelect(category.id));

            wrapper.appendChild(pill);
        }
    }

    /* El full lateral del mòbil: les categories, en acordió. Cada una es
       desplega i ensenya la llista de jocs d'aquella categoria (es
       construeix per tandes, només en obrir-la). */
    if (list) buildCategoryAccordion(list, onSelect);

    watchPills();
    watchCategoryScroll();
}

/**
 * Construeix l'acordió de categories dins del full lateral del mòbil.
 *
 * Cada categoria és una capçalera (icona, nom i fletxa) que en prémer-la
 * es desplega i mostra els seus jocs. Només n'hi ha una d'oberta alhora:
 * en obrir-ne una, les altres es tanquen. En desplegar-ne una també es
 * aplica el filtre de categoria, perquè la graella que queda darrere
 * mostri el mateix que l'acordió ensenya.
 *
 * @param {HTMLElement} list  el contenidor #filterList
 * @param {(categoryId: string) => void} onSelect
 */
function buildCategoryAccordion(list, onSelect) {
    list.replaceChildren();
    list.classList.add('cat-accordion');

    for (const category of CATEGORIES) {
        const header = document.createElement('button');
        header.type = 'button';
        header.className = 'cat-acc-header';
        header.dataset.category = category.id;
        header.setAttribute('aria-expanded', 'false');
        header.innerHTML =
            `<span class="cat-acc-icon">${iconMarkup(category.icon, { size: 18 })}</span>` +
            `<span class="cat-acc-label">${categoryText(category)}</span>` +
            '<svg class="cat-acc-chevron" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ' +
            'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" ' +
            'stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

        const panel = document.createElement('div');
        panel.className = 'cat-acc-panel';
        panel.hidden = true;

        let built = false;

        const close = () => {
            panel.hidden = true;
            header.setAttribute('aria-expanded', 'false');
            header.classList.remove('open');
        };

        header.addEventListener('click', () => {
            const wasOpen = !panel.hidden;
            // Una sola categoria oberta alhora.
            for (const other of list.querySelectorAll('.cat-acc-header.open')) {
                if (other === header) continue;
                other.classList.remove('open');
                other.setAttribute('aria-expanded', 'false');
                const otherPanel = other.nextElementSibling;
                if (otherPanel) otherPanel.hidden = true;
            }
            if (wasOpen) {
                close();
                return;
            }
            if (!built) {
                buildAccordionGames(category, panel);
                built = true;
            }
            panel.hidden = false;
            header.setAttribute('aria-expanded', 'true');
            header.classList.add('open');
            // sincronitza el filtre de la graella amb la categoria oberta
            onSelect(category.id);
        });

        list.appendChild(header);
        list.appendChild(panel);
    }
}

/**
 * Omple el panell d'una categoria amb els seus jocs, per tandes.
 *
 * Les categories grosses (els de Poki en són de milers) no es poden
 * renderitzar totes de cop: es mostren les primeres `ACCORDION_CHUNK` i,
 * si'n queden més, un botó «Mostra'n més» que-ne afegeix unes altres tantes.
 *
 * @param {object} category
 * @param {HTMLElement} panel
 */
function buildAccordionGames(category, panel) {
    const isAll = category.id === 'tots';
    const games = accordionCtx.games.filter((g) =>
        isAll ? true : (g.type ?? '').toLowerCase() === category.id
    );

    panel.replaceChildren();
    let shown = 0;

    const renderChunk = () => {
        const slice = games.slice(shown, shown + ACCORDION_CHUNK);
        const frag = document.createDocumentFragment();
        for (const game of slice) {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'cat-acc-game';
            row.textContent = game.name;
            row.addEventListener('click', () => {
                if (accordionCtx.onLaunchGame) accordionCtx.onLaunchGame(game);
                // Tanca el full lateral: el que es volia era jugar.
                document.dispatchEvent(new CustomEvent('ula:close-drawer'));
            });
            frag.appendChild(row);
        }
        shown += slice.length;

        const oldMore = panel.querySelector('.cat-acc-more');
        if (oldMore) oldMore.remove();
        panel.appendChild(frag);

        if (shown < games.length) {
            const more = document.createElement('button');
            more.type = 'button';
            more.className = 'cat-acc-more';
            more.textContent = t('accordion.more');
            more.addEventListener('click', renderChunk);
            panel.appendChild(more);
        }
    };

    renderChunk();
}

/**
 * Marca la fila activa del full lateral.
 *
 * La fila activa és la que té el nom en blau i en negreta, i la icona
 * en blau: és el que diu a l'ull «ara estàs filtrant per això».
 *
 * @param {string} [categoryId] la categoria activa; per defecte, la del filtre
 */
function syncFilterRows(categoryId = filters.category) {
    for (const row of document.querySelectorAll('.filter-row')) {
        const active = row.dataset.category === categoryId;
        row.classList.toggle('active', active);
        row.setAttribute('aria-pressed', String(active));
    }
}

/* ================================================================
   La vora difuminada de la tira de categories
   ================================================================ */

/**
 * Marca quins extrems de la tira amaguen alguna cosa.
 *
 * La vora difuminada (l'efecte de vora d'iOS) ha de dir la veritat:
 * si es dibuixa sempre a la dreta, al final del desplaçament amaga
 * res i, a més, la categoria que hi ha al costat sembla trencada.
 * I si no es dibuixa mai a l'esquerra, el contingut que es talla
 * allà es talla en sec.
 *
 * Ho resolen dues classes al contenidor: `has-more-left` i
 * `has-more-right`. El CSS les converteix en la mida de la vora.
 */
function syncCategoryEdges() {
    const wrapper = $('pillWrapper');
    const container = $('categoryContainer');
    if (!wrapper || !container) return;

    const max = Math.max(0, wrapper.scrollWidth - wrapper.clientWidth);
    const left = wrapper.scrollLeft;

    /* Un píxel de marge: sense ell, una píldora que queda a mig
       píxel faria marxar la vora massa aviat. */
    container.classList.toggle('has-more-left', left > 1);
    container.classList.toggle('has-more-right', left < max - 1);
}

/**
 * Vigila el desplaçament de la tira i la torna a dibuixar.
 *
 * El `scroll` es pot disparar moltes vegades per fotograma, així que
 * el càlcul es posa en un `requestAnimationFrame`: així la vora
 * canvia un cop per fotograma i no per esdeveniment.
 *
 * El `resize` hi ha és perquè la tira canvia d'amplada quan canvia
 * la finestra, i aleshores el que queda per desplaçar és un altre.
 */
let categoryScrollBound = false;

function watchCategoryScroll() {
    const wrapper = $('pillWrapper');
    if (!wrapper) return;

    if (!categoryScrollBound) {
        categoryScrollBound = true;

        let pending = false;
        const update = () => {
            pending = false;
            syncCategoryEdges();
        };

        wrapper.addEventListener('scroll', () => {
            if (pending) return;
            pending = true;
            requestAnimationFrame(update);
        }, { passive: true });

        window.addEventListener('resize', update, { passive: true });
    }

    syncCategoryEdges();
}

/** Marca com a activa la píldora de la categoria filtrada. */
export function setActiveCategory(categoryId) {
    for (const pill of document.querySelectorAll('.category-item')) {
        const active = pill.id === `cat-${categoryId}`;
        pill.classList.toggle('active', active);
        pill.setAttribute('aria-pressed', String(active));
    }
    syncFilterRows(categoryId);
    moveActivePill();
    observePills();
}

/**
 * Desplaça el fons quadrat que remarca la píldora activa perquè
 * quedi a sota de la píldora corresponent.
 *
 * Depèn de les mides reals dels elements, així que s'ha de cridar
 * després que el navegador hagi maquetat: abans del primer paint, les
 * mides són zero i el fons aniria a la cantonada.
 */
export function moveActivePill() {
    const active = document.querySelector('.category-item.active');
    const pill = $('activePill');
    if (!active || !pill) return;

    pill.style.width = `${active.offsetWidth}px`;
    pill.style.left = `${active.offsetLeft}px`;
}

/**
 * Manté el fons de la categoria activa al seu lloc.
 *
 * `moveActivePill` llegeix mides reals (offsetWidth/offsetLeft), i hi ha
 * dos moments en què aquestes mides canvien sense que cap clic ho
 * provoqui: en canviar d'idioma (les etiquetes fan una altra amplada) i
 * quan la barra passa d'amagada a visible (en tornar de les vistes
 * d'estadístiques o social les mides encara eren zero i el fons quedava
 * invisible). Un ResizeObserver sobre la barra i la píndola activa
 * cobreix tots dos casos i qualsevol altre canvi de mida.
 *
 * El reposicionament va dins d'un rAF per no llegir mides dins del
 * mateix callback de l'observer, que dispararia l'avís de bucle.
 */
let pillObserver = null;

function watchPills() {
    if (pillObserver || typeof ResizeObserver !== 'function') return;
    /* La mida de la barra decideix quant queda per desplaçar, així
       que en canviar (tipografia carregada, canvi d'idioma, finestra
       estreta) les vores s'han de recalcular. */
    pillObserver = new ResizeObserver(() => requestAnimationFrame(() => {
        moveActivePill();
        syncCategoryEdges();
    }));
    observePills();
}

/** La barra i la píndola activa són les que es vigilen. */
function observePills() {
    if (!pillObserver) return;
    pillObserver.disconnect();

    const wrapper = $('pillWrapper');
    if (wrapper) pillObserver.observe(wrapper);

    const active = document.querySelector('.category-item.active');
    if (active) pillObserver.observe(active);
}

/* ================================================================
   El grid de jocs
   ================================================================ */

/** Quantes targetes s'han dibuixat ja, per saber on continuar. */
let itemsShown = 0;

/** Els jocs que apliquen els filtres actius, en ordre. */
let visibleGames = [];

export function setVisibleGames(games) {
    visibleGames = games;
}

/**
 * Dibuixa una targeta de joc.
 *
 * El nom i l'URL es posen amb `textContent` i `dataset`, mai
 * interpolats dins d'un `innerHTML`: hi ha jocs com `Don't Fall` i
 * `FNAF 4` amb apostrofs, i construir l'etiqueta amb cadena feia que
 * l'apòstrof trenqués l'atribut onclick de la estrella i, amb un nom
 * amb cometa, trenqués tot el markup.
 */
/**
 * Només acceptem portades locals sota `assets/images/` amb una extensió
 * d'imatge coneguda.
 *
 * `gameList.js` és dades controlades, però si mai una entrada arribés
 * amb `javascript:` o `data:` maliciós, `img.src = game.image` el
 * carregaria. El filtre el deixa fora.
 */
function safeCoverImage(src) {
    if (typeof src !== 'string') return null;
    if (!src.startsWith('assets/images/')) return null;
    if (src.includes('..')) return null;
    return /\.(webp|jpe?g|png|gif|avif)$/i.test(src) ? src : null;
}

/* ================================================================
   La portada de les targetes
   ================================================================ */

/**
 * Les rutes de la mateixa portada.
 *
 *   - `full`: la portada optimitzada (150 px), la que es veu a la
 *     targeta.
 *   - `lqip`: un|text minuscule que va al fons (el CSS ho fa),
 *     perquè el requadre mai no quedi buit.
 *
 * @param {object} game
 * @returns {{full: string, small: string, lqip: string}|null}
 */
function coverUrls(game) {
    const src = game.image ? safeCoverImage(game.image) : null;
    if (!src) return null;
    return getImageUrls(src);
}

/**
 * La portada d'una targeta: una imatge i el LQIP al darrere.
 *
 * La portada és la versió optimitzada de 150 px, que ja és prou
 * petita per anar sola (abans hi havia una versió de 140 px
 * desfocada a sota i la gran a dalt: dos paquets per targeta).
 * Fins que la imatge ha carregat, el que es veu és el LQIP —els
 * colors de la portada, esborrats— i el CSS el treu quan la imatge
 * ja hi és.
 *
 * @param {object} game
 * @param {{eager?: boolean, hero?: boolean}} [options]
 * @returns {{fig: HTMLElement|null, blur: HTMLImageElement|null,
 *            full: HTMLImageElement|null, urls: object|null}}
 */
function buildCover(game, { eager = false, hero = false } = {}) {
    const urls = coverUrls(game);

    if (!urls) {
        /* Sense portada local no hi ha res a ensenyar: la targeta es
           queda amb el fons de vidre. */
        return { fig: null, blur: null, full: null, urls: null };
    }

    const fig = document.createElement('figure');
    fig.className = hero ? 'img-wrap hero-cover' : 'img-wrap';
    fig.style.setProperty('--lqip', `url('${urls.lqip}')`);

    /* La portada. Amaga't (opacitat 0) fins que ha carregat: el que
       es veu abans és el LQIP. */
    const full = document.createElement('img');
    full.className = 'cover-full';
    full.src = urls.full;
    full.width = 150;
    full.height = 150;
    full.decoding = 'async';
    full.alt = game.name;
    full.loading = eager ? 'eager' : 'lazy';

    fig.append(full);
    return { fig, blur: null, full, urls };
}

/**
 * Quan es posa la imatge en alta qualitat.
 *
 * Només quan la portada ha carregat: ni el vídeo del ratolí ni res
 * més han de poder retardar-la. Abans el vídeo era una condició
 * més, i un vídeo que no arribava deixava la portada esborrada per
 * sempre.
 *
 * @param {{fig: HTMLElement|null, full: HTMLImageElement|null}} media
 */
function armCardMedia({ fig, full }) {
    if (!fig || !full) return;

    const reveal = () => fig.classList.add('loaded');

    if (full.complete && full.naturalWidth > 0) {
        reveal();
        return;
    }

    full.addEventListener('load', reveal, { once: true });
    full.addEventListener('error', () => {
        /* La portada no ha arribat: es queda el LQIP, que al menys
           és el color de la portada. Millor un requadre amb color
           que no pas un forat negre. */
        full.classList.add('error');
    }, { once: true });
}

/** Atura una portada que ja no interessa i allibera el seu bitmap. */
function cancelCover(img) {
    img.dataset.cancelled = '1';
    img.removeAttribute('src');
    img.removeAttribute('srcset');
    img.dispatchEvent(new CustomEvent('cover-cancel'));
}

/**
 * L'avís dels jocs de Poki que encara no tenen còpia local.
 *
 * El mateix text que mostra el reproductor quan es vol jugar un joc
 * que no existeix: així es veu de seguida que encara no es pot jugar,
 * encara que el joc aparegui al catàleg.
 */
function unavailableBadge() {
    const badge = document.createElement('span');
    badge.className = 'unavailable-badge';
    badge.textContent = t('game.unavailable.title');
    badge.setAttribute('role', 'note');
    return badge;
}

function buildCard(game, globalIndex = Infinity) {
    const favorite = isFavorite(game.url);

    const wrapper = document.createElement('div');
    wrapper.className = 'card-wrapper';
    wrapper.dataset.url = game.url;
    if (favorite) wrapper.classList.add('favorite-card');
    /* Targetes 2x2: ocupen dues files i dues columnes de la graella.
       Els jocs fixats (Smash Karts i My Perfect Hotel) queden al mateix
       tamany que la resta, encara que el catàleg els marqui com a
       «destacats»: són la portada del lloc i han de tenir la mateixa
       mida que les altres targetes, sinó que el de Smash Karts destaqui
       del tot per la seva mida i no pel seu lloc. */
    if (game.featured && !isPinned(game.url)) wrapper.classList.add('featured');

    /* Un joc de Poki sense codi local es pot veure però no jugar:
       queda esbojat (ho fa el CSS) i amb l'avís a sobre. */
    const unavailable = isPokiGame(game.url) && !isPokiAvailable(game.url);
    if (unavailable) wrapper.classList.add('unavailable-card');

    const favButton = document.createElement('button');
    favButton.type = 'button';
    favButton.className = favorite ? 'fav-btn active' : 'fav-btn';
    favButton.dataset.action = 'favorite';
    favButton.setAttribute('aria-label', t(favorite ? 'card.fav.remove' : 'card.fav.add'));
    favButton.setAttribute('aria-pressed', String(favorite));
    favButton.innerHTML = iconMarkup('star', { size: 18, fill: favorite ? '#FFD60A' : 'none' });

    const media = document.createElement('div');
    media.className = 'card';

    /* Les primeres targetes del llistat es demanen abans: la primera
       de totes, amb prioritat alta. */
    const eager = globalIndex < 6;
    const cover = buildCover(game, { eager });

    if (cover.fig) {
        media.appendChild(cover.fig);
        if (globalIndex === 0) cover.full.setAttribute('fetchpriority', 'high');
    }

    if (isOfflineGame(game)) media.appendChild(offlineBadge(game));
    if (unavailable) media.appendChild(unavailableBadge());

    /* Vídeo de la miniatura (jocs de Poki).
       Engegat en segon pla: el navegador en queda els metadades (uns
       pocs KB) i el fitxer sencer només es baixa quan el ratolí
       queda damunt de la targeta. */
    let video = null;
    if (game.video) {
        video = document.createElement('video');
        video.className = 'card-video';
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.preload = 'metadata';
        video.src = videoSrc(game.video);
        video.dataset.src = videoSrc(game.video);
        /* Reserva: hi ha una versió de qualitat baixa del mateix vídeo
           (`-low.webm`). Si l'alta no es pot carregar, es prova la
           baixa en lloc de deixar el requadre negre. */
        const low = videoSrc(game.video.replace(/\.webm$/, '-low.webm'));
        if (low !== game.video) {
            video.dataset.low = low;
            video.addEventListener('error', () => {
                if (video.dataset.lowTried) return;
                video.dataset.lowTried = '1';
                video.src = video.dataset.low;
                video.load();
            });
        }
        /* El poster és el primer fotograma del vídeo, en petit. Sense
           això, el vídeo es veu com un requadre negre fins que fa el
           primer dibuix, i al fer passar el cursor per la targeta el
           salt de la portada al vídeo es nota massa. */
        const poster = videoSrc(game.video.replace(/\.webm$/, '.webp'));
        if (poster !== game.video) video.poster = poster;
        video.setAttribute('aria-hidden', 'true');
        media.appendChild(video);
    }

    /* La portada s'afina quan ha carregat: el vídeo no hi té res a
       veure (el vídeo es posa a sobre, i el que mana és que la
       imatge estigui llista). */
    armCardMedia({ fig: cover.fig, full: cover.full });

    const title = document.createElement('div');
    title.className = 'card-title';
    title.textContent = game.name;

    /* El badge del proveïdor: un botó independent (icona + skeleton). Va
       dins de `.card` perquè quedi sobre la portada; `bindGrid` el tracta
       com a acció pròpia (obre el modal del lloc oficial, no el joc). */
    const providerBadge = buildProviderBadge(game);
    media.appendChild(providerBadge);

    wrapper.append(favButton, media, title);
    return wrapper;
}

/**
 * La card de presentació dels jocs de la casa (`hero: true`).
 *
 * No és una targeta de la graella retocada: és una peça nova, amb la
 * portada a l'esquerra i el nom, una explicació i el botó de jugar a la
 * dreta. Les cards de la casa van dins d'un `.hero-row` que les
 * reparteix en dues columnes.
 *
 * El botó no té comportament propi: la card sencera és clicable (el
 * delegat del grid decideix entre obrir i baixar) i el botó només
 * ensenya l'estat de la baixada, com el badge de les targetes.
 */
function buildHeroCard(game, globalIndex = Infinity) {
    const card = document.createElement('article');
    card.className = 'hero-card';
    card.dataset.url = game.url;

    const cover = document.createElement('div');
    cover.className = 'hero-card__cover';

    const art = buildCover(game, { eager: true, hero: true });
    if (art.fig) {
        cover.appendChild(art.fig);
        armCardMedia({ fig: art.fig, full: art.full });
    }

    if (game.credit) {
        const credit = document.createElement('span');
        credit.className = 'hero-card__credit';
        credit.textContent = game.credit;
        cover.appendChild(credit);
    }

    // El badge del proveïdor, sobre la portada de la card de la casa.
    cover.appendChild(buildProviderBadge(game));

    const title = document.createElement('h3');
    title.className = 'hero-card__title';
    title.textContent = game.name;

    const desc = document.createElement('p');
    desc.className = 'hero-card__desc';
    desc.textContent = t(game.descKey ?? 'ula.desc');

    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'hero-card__btn';
    paintHeroButton(play, stateOf(game), isOfflineGame(game));

    const body = document.createElement('div');
    body.className = 'hero-card__body';
    body.append(title, desc, play);

    card.append(cover, body);
    return card;
}

/**
 * L'estat de la baixada al botó de la card de la casa: el mateix
 * contracte que `paintOfflineBadge`, però amb text llegible al botó.
 */
function paintHeroButton(button, info, offline) {
    // Els jocs de la casa que no es baixen (Neon Arena) no passen per la
    // cua de descàrrega: per al botó és com si ja estiguessin a punt.
    const state = offline ? info.state : 'ready';
    button.dataset.offlineState = state;

    if (state === 'downloading') {
        button.innerHTML = `<span class="hero-card__percent">${info.percent || 0}%</span>`;
        button.title = t('offline.downloading');
        button.setAttribute('aria-label', t('offline.downloading'));
        return;
    }

    if (state === 'ready') {
        button.innerHTML =
            `${iconMarkup('play', { size: 16, fill: 'currentColor' })}<span>${t('offline.play')}</span>`;
        button.title = t('offline.play');
        button.setAttribute('aria-label', t('offline.play'));
        return;
    }

    if (state === 'failed') {
        button.innerHTML = `${iconMarkup('rotate-cw', { size: 16 })}<span>${t('offline.failed')}</span>`;
        button.title = t('offline.failed');
        button.setAttribute('aria-label', t('offline.failed'));
        return;
    }

    button.innerHTML = `${iconMarkup('download', { size: 16 })}<span>${t('offline.download')}</span>`;
    button.title = t('offline.download');
    button.setAttribute('aria-label', t('offline.download'));
}

/**
 * El botó de descàrrega/estat d'un joc offline.
 *
 * No rep clics (la targeta sencera ja decideix entre baixar i obrir):
 * només és l'indicador de l'estat, que canvia en rebre l'avenç.
 */
function offlineBadge(game) {
    const badge = document.createElement('span');
    badge.className = 'offline-btn';
    badge.setAttribute('role', 'img');
    badge.tabIndex = -1;
    paintOfflineBadge(badge, stateOf(game));
    return badge;
}

function paintOfflineBadge(badge, info) {
    badge.dataset.offlineState = info.state;

    if (info.state === 'downloading') {
        badge.innerHTML = `<span class="offline-percent">${info.percent || 0}%</span>`;
        badge.title = t('offline.downloading');
        badge.setAttribute('aria-label', t('offline.downloading'));
        return;
    }

    if (info.state === 'ready') {
        badge.innerHTML = iconMarkup('play', { size: 16, fill: 'currentColor' });
        badge.title = t('offline.play');
        badge.setAttribute('aria-label', t('offline.play'));
        return;
    }

    if (info.state === 'error') {
        badge.innerHTML = iconMarkup('rotate-cw', { size: 16 });
        badge.title = t('offline.failed');
        badge.setAttribute('aria-label', t('offline.failed'));
        return;
    }

    badge.innerHTML = iconMarkup('download', { size: 16 });
    badge.title = t('offline.download');
    badge.setAttribute('aria-label', t('offline.download'));
}

/**
 * Repinta el badge d'una targeta ja dibuixada, si és al DOM.
 * (La virtualització en té poques de vives; la resta es pinten en
 * construir-se amb l'estat que els toqui.)
 */
export function updateOfflineCard(url, info) {
    const grid = $('gameGrid');
    if (!grid) return;

    for (const card of grid.querySelectorAll('.card-wrapper, .hero-card')) {
        if (card.dataset.url !== url) continue;

        if (card.classList.contains('hero-card')) {
            const button = card.querySelector('.hero-card__btn');
            /* Només els jocs offline notifiquen canvis d'estat, així que
               la card que s'està repintant és sempre descarregable. */
            if (button) paintHeroButton(button, info, true);
        } else {
            const badge = card.querySelector('.offline-btn');
            if (badge) paintOfflineBadge(badge, info);
        }
        return;
    }
}

/** Buida el grid i deixa el comptador a zero. */
export function resetGrid() {
    const grid = $('gameGrid');
    if (!grid) return;

    // Sense `src`, els bitmaps de les portades que es desmunten queden
    // lliures per al navegador.
    for (const img of grid.querySelectorAll('img')) cancelCover(img);
    grid.replaceChildren();
    itemsShown = 0;
}

/**
 * Torna a provar les portades que han fallat explicitament.
 *
 * Només reintenta imatges amb classe `.error` (fallida confirmada),
 * no les que encara estan carregant. Màxim 3 intents per imatge.
 */
export function retryCovers() {
    const grid = $('gameGrid');
    if (!grid) return;

    for (const fig of grid.querySelectorAll('.img-wrap')) {
        const img = fig.querySelector('.cover-full');
        if (!img || !img.classList.contains('error')) continue;

        const wrapper = fig.closest('.card-wrapper, .hero-card');
        if (!wrapper) continue;

        const game = visibleGames.find(g => g.url === wrapper.dataset.url);
        if (game) rebuildImage(fig, game);
    }
}

/**
 * Torna a demanar la portada d'una targeta que havia fallat.
 *
 * Es crea una imatge nova (la vella pot haver quedat a mitges) i
 * es torna a deixar el requadre engegat: el LQIP hi torna a fer de
 * placeholder, i la imatge es posa quan arriba.
 */
function rebuildImage(fig, game) {
    const oldImg = fig.querySelector('.cover-full');
    const retryCount = parseInt(oldImg?.dataset.retryCount || '0', 10);
    if (retryCount >= 3) return;

    const urls = coverUrls(game);
    if (!urls) return;

    const isHero = fig.classList.contains('hero-cover');
    const newImg = document.createElement('img');
    newImg.className = 'cover-full';
    newImg.src = urls.full;
    newImg.width = 150;
    newImg.height = 150;
    newImg.decoding = 'async';
    newImg.alt = game.name;
    newImg.loading = 'lazy';
    newImg.dataset.retryCount = String(retryCount + 1);

    oldImg?.replaceWith(newImg);
    fig.classList.remove('loaded');

    armCardMedia({ fig, full: newImg });
}

/**
 * Un sol delegat per a totes les targetes.
 *
 * El delegat viu al grid, que no es recrea mai, i mira cap amunt amb
 * `closest` per saber quina targeta s'ha premut. Així ni cal un
 * `onclick` per targeta ni cal tornar-lo a assignar a cada càrrega, i
 * el cost no creix amb els 150 jocs que hi ha al DOM.
 *
 * @param {{ onLaunch: (game: object) => void, onFavorite: (url: string) => void }} handlers
 */
export function bindGrid({ onLaunch, onFavorite }) {
    const grid = $('gameGrid');
    if (!grid) return;

    grid.addEventListener('click', (event) => {
        const card = event.target.closest('.card-wrapper, .hero-card');
        if (!card || !grid.contains(card)) return;

        const game = visibleGames.find((g) => g.url === card.dataset.url);

        // El badge del proveïdor és una acció independent: obre el modal
        // del lloc oficial en lloc de llançar el joc.
        if (event.target.closest('[data-action="provider"]')) {
            event.stopPropagation();
            if (game) openProviderModal(game);
            return;
        }

        if (event.target.closest('[data-action="favorite"]')) {
            event.stopPropagation();
            onFavorite(card.dataset.url);
            return;
        }

        if (game) onLaunch(game);
    });

    /* Vídeo en bucle al passar per damunt d'una targeta.
       Un sol delegat per a tota la graella: es busca la targeta del
       ratolí amb `closest` i es fa mantenir el vídeo només d'aquella.
       El `relatedTarget` evita que el vídeo es torni a engegar quan
       el ratolí es mou dins de la mateixa targeta. */
    let playingVideo = null;

    function startVideo(video) {
        if (!video) return;
        if (!video.getAttribute('src')) {
            video.setAttribute('src', video.dataset.src || '');
            video.load();
        }
        /* La classe `is-playing` només es posa quan el vídeo ja té
           fotograma. Fins llavors el que es veu és el LQIP (els
           colors de la portada, esborrats): si la classe es posés
           abans, la portada s'amagaria i quedaria un requadre buit
           mentre el vídeo baixa. */
        const mark = () => video.classList.add('is-playing');
        video.addEventListener('playing', mark, { once: true });
        try {
            const promise = video.play();
            if (promise && typeof promise.then === 'function') {
                promise.then(mark).catch(() => {});
            }
        } catch {
            /* El navegador no deixa reproduir: es queda la portada. */
        }
    }

    function stopVideo(video) {
        if (!video) return;
        video.classList.remove('is-playing');
        try {
            video.pause();
        } catch {
            /* el navegador ja l'ha aturat */
        }
    }

    grid.addEventListener('mouseover', (event) => {
        const card = event.target.closest('.card-wrapper');
        if (!card || !grid.contains(card)) return;
        if (event.relatedTarget && card.contains(event.relatedTarget)) return;

        const video = card.querySelector('.card-video');
        if (!video) return;
        if (playingVideo && playingVideo !== video) stopVideo(playingVideo);
        playingVideo = video;
        startVideo(video);
    });

    grid.addEventListener('mouseleave', () => {
        if (!playingVideo) return;
        stopVideo(playingVideo);
        playingVideo = null;
    });
}

/**
 * Afegeix el següent bloc de targetes.
 *
 * Dues decisions que valen la pena:
 *
 *  - Un sol DocumentFragment. Sense això, cada targeta seria una
 *    inserció al DOM i el navegador maquetaria 30 cops seguides.
 *
 *  - `.visible` s'afegeix en un únic requestAnimationFrame per a tot
 *    el bloc. Aplicar la classe targeta per targeta desferia l'escalonat,
 *    que és justament el que fa que l'aparició es llegeixi com una
 *    animació i no com un cop de pantalla.
 */
export function loadMore() {
    const grid = $('gameGrid');
    if (!grid) return;

    const batch = visibleGames.slice(itemsShown, itemsShown + CHUNK_SIZE);
    if (batch.length === 0) return;

    const fragment = document.createDocumentFragment();
    // Les cards de la casa comparteixen una fila pròpia: el contenidor
    // les reparteix en dues columnes i, si només n'hi ha una, la deixa
    // ocupar tota l'amplada.
    //
    // La fila de la casa va **sempre abans** de les targetes del bloc.
    // La graella és un `flex` que es parteix en línies, i una peça que
    // ocupa tota l'amplada (`flex: 1 0 100%`) talla la línia on és:
    // si la fila de la casa anés després de les targetes fixats, la
    // primera línia es quedaria amb només dues targetes, que creixerien
    // fins al màxim i deixarem uns marges buids als dos laterals.
    const filesCasa = [];
    let heroRow = null;
    const targetes = document.createDocumentFragment();
    for (let i = 0; i < batch.length; i++) {
        const game = batch[i];
        const globalIndex = itemsShown + i;
        if (game.hero) {
            if (!heroRow) {
                heroRow = document.createElement('div');
                heroRow.className = 'hero-row';
                filesCasa.push(heroRow);
            }
            heroRow.appendChild(buildHeroCard(game, globalIndex));
        } else {
            heroRow = null;
            targetes.appendChild(buildCard(game, globalIndex));
        }
    }
    for (const fila of filesCasa) fragment.appendChild(fila);
    fragment.appendChild(targetes);
    grid.appendChild(fragment);

    itemsShown += batch.length;

    requestAnimationFrame(() => {
        const fresh = grid.querySelectorAll('.card-wrapper:not(.visible), .hero-card:not(.visible)');
        for (let i = 0; i < fresh.length; i++) {
            fresh[i].style.transitionDelay = `${i * REVEAL_STAGGER}ms`;
            fresh[i].classList.add('visible');
        }
        /* Fase 2 dels badges: la icona s'injecta ara (no en construir la
           targeta) perquè l'apèndix del fragment no pagui tants SVG. */
        mountBadgesIn(grid);
    });

    pruneGrid();
}

/** Que al DOM no hi hagi més de MAX_DOM_CARDS targetes. */
function pruneGrid() {
    const grid = $('gameGrid');
    if (!grid) return;

    // Un `.hero-row` pot dur més d'una card: es compten les peces, no
    // els fills, perquè la fila dels jocs de la casa no desquadri el
    // límit de la virtualització.
    let excess = grid.querySelectorAll('.card-wrapper, .hero-card').length - MAX_DOM_CARDS;
    while (excess > 0 && grid.firstElementChild) {
        const block = grid.firstElementChild;
        const count = block.classList.contains('hero-row')
            ? block.querySelectorAll('.hero-card').length
            : 1;

        // Abans de desmuntar-la, es deixa la portada: el navegador ja
        // pot alliberar el seu bitmap (RAM), perquè la targeta no hi
        // tornarà. Si la graella es refés, es reconstruiria sencera.
        // També s'avisa la cua perquè un `decode()` pendent no ocupi
        // un torn per sempre.
        for (const img of block.querySelectorAll('img')) cancelCover(img);
        block.remove();
        excess -= count;
    }
}

export function hasMoreGames() {
    return itemsShown < visibleGames.length;
}

export function shownCount() {
    return itemsShown;
}

/* ================================================================
   Filtres
   ================================================================ */

/**
 * Noms alternatius per al cercador.
 *
 * Hi ha jocs que es coneixen per una abreviació que no apareix a la
 * targeta («GTA» per a «Grand Theft Auto»). Aquí hi ha aquests àlies,
 * amb l'URL del joc com a clau —estable encara que canviï el nom—, i
 * `matches` els té en compte a més del nom.
 */
const SEARCH_ALIASES = {
    'clgta.html': ['gta', 'gta i', 'gta 1'],
    'gta2.html': ['gta 2', 'gta ii'],
    'gta3.html': ['gta 3', 'gta iii', 'gta 3 re3'],
    'gta4/index.html': ['gta 4', 'gta iv', 'gta4', 'grand theft auto 4'],
    'gta-liberty-city-stories.html': ['gta lcs', 'liberty city stories', 'gta liberty city'],
    'vicecity.html': ['gta vice city', 'gta vc', 'vice city'],
    'sanandreas.html': ['gta san andreas', 'gta sa', 'san andreas'],
    'gta5.html': ['gta 5', 'gta v'],
    'rocket-league.html': ['rocket league', 'rocket'],
    'zelda-ocarina-of-time.html': ['zelda', 'ocarina', 'zelda oot', 'ocarina of time'],
    'hollow-knight.html': ['hollow knight', 'hollowknight'],
    'escape-road-3.html': ['escape road 3', 'escape road', 'escape 3']
};

function matches(game) {
    const term = filters.search;
    const name = game.name.toLowerCase();
    const aliases = SEARCH_ALIASES[game.url] ?? [];
    const matchesSearch =
        !term ||
        name.includes(term) ||
        aliases.some((alias) => alias.includes(term));
    const matchesCategory =
        filters.category === CATEGORY_ALL ||
        (game.type ?? '').toLowerCase() === filters.category;
    return matchesSearch && matchesCategory;
}

/**
 * Els favorits primer, sense canviar l'ordre relatiu dels altres.
 *
 * `Array.prototype.sort` és estable a l'especificació des del 2019, però
 * el navegador hauria de ser capaç de garantir-ho igualment en tots
 * els casos.
 */
function favoritesFirst(games) {
    return games
        .map((game, index) => ({ game, index }))
        .sort((a, b) => {
            const aFav = isFavorite(a.game.url);
            const bFav = isFavorite(b.game.url);
            if (aFav === bFav) return a.index - b.index;
            return aFav ? -1 : 1;
        })
        .map((entry) => entry.game);
}

/**
 * Els jocs que encara no es poden jugar van al final del llistat.
 *
 * Els jocs de Poki sense codi local es mostren igual, però amb l'avís
 * i esbojats. Que quedin al final fa que el catàleg comenci pels jocs
 * que sí que es poden obrir.
 *
 * @param {object[]} games
 * @returns {object[]}
 */
function availableFirst(games) {
    return games
        .map((game, index) => ({ game, index }))
        .sort((a, b) => {
            const aAvailable = isPokiAvailable(a.game.url);
            const bAvailable = isPokiAvailable(b.game.url);
            if (aAvailable === bAvailable) return a.index - b.index;
            return aAvailable ? -1 : 1;
        })
        .map((entry) => entry.game);
}

/**
 * Els jocs fixats al davant de tot, encara que hi hagi favorits.
 *
 * Els fixats són els jocs que el lloc vol destacar (el mirror local de
 * Smash Karts i el de My Perfect Hotel). Venen per damunt dels favorits
 * perquè el jugador es trobi de seguida el que el lloc vol ensenyar.
 *
 * @param {object[]} games
 * @returns {object[]}
 */
function fixedFirst(games) {
    return pinnedFirst(games);
}

export function filterGames(games) {
    return fixedFirst(favoritesFirst(availableFirst(games.filter(matches))));
}

/* ================================================================
   Logo i tema
   ================================================================ */

/**
 * El forat del logotip fa d'esquelet fins que la imatge és sencera.
 *
 * `.logo-loading` ve del HTML perquè l'esquelet ja es vegi a la
 * primera pintada, abans que cap mòdul corri; aquí el retirem quan la
 * imatge ha arribat sencera. Si no el traguéssim, el shimmer es
 * veuria per les vores transparents del PNG per sempre. `start()`
 * (main.js) la crida aviat — la imatge no ha d'esperar l'idioma — i
 * `updateLogo` la torna a cridar en canviar de tema, que fa tornar a
 * baixar la imatge.
 */
export function watchLogoLoad() {
    const logo = $('logoImg');
    if (!logo) return;

    const clear = () => logo.classList.remove('logo-loading');
    if (logo.complete && logo.naturalWidth) {
        clear();
        return;
    }
    logo.classList.add('logo-loading');
    logo.addEventListener('load', clear, { once: true });
    logo.addEventListener('error', clear, { once: true });
}

export function updateLogo() {
    const logo = $('logoImg');
    if (!logo) return;
    const want = document.body.classList.contains('dark-theme') ? LOGO_DARK : LOGO_LIGHT;
    // Sense la guarda, reescriure la mateixa `src` tornaria a començar
    // la descàrrega del logotip a cada arrencada.
    if (logo.getAttribute('src') !== want) logo.src = want;
    watchLogoLoad();
}

/**
 * Canvia el tema i actualitza la icona del botó.
 *
 * Canvia el contingut de #themeIcon en lloc de substituir l'element.
 * Substituir-lo volia dir que el handler del botó havia de tornar a
 * capturar el SVG nou pel mateix id, i que qualsevol referència
 * antiga apuntava a un node que ja no existia.
 */
export function applyTheme(dark) {
    document.body.classList.toggle('dark-theme', dark);

    const button = $('themeIcon');
    if (button) button.innerHTML = iconMarkup(dark ? 'sun' : 'moon', { size: 16 });

    /* El color del navegador en Android (theme-color) segueix el tema:
       fons negre en tema fosc, blanc en tema clar. Això evita el flash
       blau per defecte al obrir la PWA des d'Android. */
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#05060a' : '#ffffff';

    updateLogo();
}

/* ================================================================
   Pantalla d'estadístiques
   ================================================================ */

/**
 * El locale per a les dates depèn de l'idioma triat: `ca-ES` fixava el
 * format en català per a tothom, i un castellà hauria vist «5 oct.
 * 14:30» en lloc del que ell espera.
 *
 * `localeOf` també tradueix `por` → `pt`, perquè `por` no és un tag
 * BCP47 vàlid i `toLocaleDateString('por')` llençaria error.
 */
const dateOptions = {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
};

/**
 * Una durada que s'adapta al tamany del número.
 *
 * La plantilla `stats.duration` («{d}d {h}h {m}m {s}s») porta la unitat
 * i el separador de cada idioma darrere del seu marcador, però no cal
 * mostrar-ho sempre tot: cada bloc surt quan aporta informació. Per
 * sota de l'hora, la unitat petita és viva — segons per a les xifres
 * petites («12m 30s», «45s») — i a partir d'allà el format s'allarga
 * cap a «2h 35m» i «2d 3h 15m». Un comptador «0d 0h 5m» no diu res que
 * el número no digui més bé.
 */
function formatPlaytime(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const values = {
        d: Math.floor(seconds / 86400),
        h: Math.floor((seconds % 86400) / 3600),
        m: Math.floor((seconds % 3600) / 60),
        s: seconds % 60
    };
    // Segons només quan no hi hauria cap unitat major; els minuts es
    // callen quan la xifra és de pocs segons («45s» en lloc de «0m 45s»).
    const shown = {
        d: values.d > 0,
        h: values.d > 0 || values.h > 0,
        m: !(values.d === 0 && values.h === 0 && values.m === 0),
        s: values.d === 0 && values.h === 0
    };

    const template = t('stats.duration');
    // Es parteix pels marcadors: darrere de cada un hi ha la seva unitat
    // («d », «時間 », « นาที»…) i el separador cap a la següent.
    const parts = template.split(/(\{[dhms]\})/);
    if (parts.length !== 9) return `${values.m}m ${values.s}s`;

    let out = parts[0];
    ['d', 'h', 'm', 's'].forEach((unit, index) => {
        if (!shown[unit]) return;
        out += `${values[unit]}${parts[index * 2 + 2]}`;
    });

    return out.trim();
}

function formatDate(iso) {
    if (!iso) return t('stats.never');
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return t('stats.never');
    return date.toLocaleDateString(localeOf(), dateOptions);
}

/**
 * Dibuixa la vista d'estadístiques.
 *
 * La taula de nivells (`levels.js`, 79 KB) es demana aquí, i no abans:
 * és un miler de registres que només interessen quan s'obre aquesta
 * pantalla, i carregar-los en arrencar faria perdre 79 KB a tothom
 * que no hi arriba.
 *
 * @returns {Promise<void>}
 */
export async function renderStats() {
    const streak = $('stat-streak');
    const points = $('stat-points');
    const time = $('stat-time');
    const levelEl = $('stat-level');
    const progressEl = $('level-progress');

    if (streak) streak.textContent = String(stats.streak);
    if (points) points.textContent = String(stats.points);
    if (time) time.textContent = formatPlaytime(stats.timeSeconds);

    /* El nivell: si la taula no es pot demanar (xarxa caiguda), la
       resta de la pantalla s'ha de dibuixar igual. */
    try {
        const { getLevelForPoints } = await import('./levels.js');
        const level = getLevelForPoints(stats.points);
        if (levelEl) levelEl.textContent = level.title;
        if (progressEl) progressEl.style.width = `${level.progress}%`;
    } catch {
        /* sense nivell: la resta de la vista continua igual */
    }

    const body = $('historyBody');
    if (!body) return;

    const history = stats.gameHistory ?? {};
    const names = Object.keys(history).sort(
        (a, b) => new Date(history[b].lastPlayed ?? 0) - new Date(history[a].lastPlayed ?? 0)
    );

    if (names.length === 0) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 4;
        cell.className = 'history-empty';
        cell.textContent = t('stats.empty');
        row.appendChild(cell);
        body.replaceChildren(row);
        return;
    }

    const fragment = document.createDocumentFragment();
    for (const name of names) {
        const entry = history[name];
        const row = document.createElement('tr');

        const nameCell = document.createElement('td');
        nameCell.textContent = name;

        const countCell = document.createElement('td');
        countCell.className = 'history-count';
        const badge = document.createElement('span');
        badge.className = 'game-badge';
        badge.textContent = String(entry.count ?? 0);
        countCell.appendChild(badge);

        const timeCell = document.createElement('td');
        timeCell.className = 'history-count';
        timeCell.textContent = formatPlaytime(entry.timePlayed ?? 0);

        const dateCell = document.createElement('td');
        dateCell.className = 'history-date';
        dateCell.textContent = formatDate(entry.lastPlayed);

        row.append(nameCell, countCell, timeCell, dateCell);
        fragment.appendChild(row);
    }

    body.replaceChildren(fragment);
}