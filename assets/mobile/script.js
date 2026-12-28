/* ==========================================================================
   mobile/script.js · experiència mòbil (redisseny complet).
   Pager de 5 panells: Jocs, Categories (+ llista), Estadístiques, Social
   i Perfil (perfil + configuració). Navbar: logo esquerra + nom de pestanya a la dreta.
   Dock de 5 pestanyes amb indicador live.
   Integra els mòduls reals de l'escriptori: gameList, catalogue, ui, player,
   volume, auth, settings, i18n, boot-screen, state, router i social.
   ========================================================================== */

import { GAMES } from '../js/gameList.js';
import { buildCatalogue } from '../js/catalogue.js';
import { CATEGORIES, CATEGORY_ALL, STORAGE_KEYS } from '../js/config.js';
import { filterGames, renderStats as renderStatsView } from '../js/ui.js';
import { launch, close, initGate } from '../js/player.js';
import { initPlayerMenu } from '../js/volume.js';
import { initAuth, onAuthChange, currentUser } from '../js/auth.js';
import {
    initCacheControl, initProgressReset, registerServiceWorker,
    perfModeEnabled, initLangSelect
} from '../js/settings.js';
import { initI18n, t, onLangChange, applyI18n, localeOf } from '../js/i18n.js';
import { hideBootScreen } from '../js/boot-screen.js';
import { stats, checkStreak, resetProgress, filters } from '../js/state.js';
import { go as goView, viewFromUrl } from '../js/router.js';
import { siteUrl } from '../js/site-root.js';
import { resolveProvider } from '../js/badges.js';
import { BADGE_ICONS } from '../js/badge-icons.js';

let socialState = null;
async function ensureSocialState() {
    if (socialState) return socialState;
    const mod = await import('../js/social-store.js');
    socialState = mod.state;
    return socialState;
}

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const PANEL = { HOME: 0, CATEGORIES: 1, STATS: 2, SOCIAL: 3, PROFILE: 4 };

/* ------------------------------------------------------------------ Estat */
let catalogue = [];
let gameByName = new Map();
let currentPanel = PANEL.HOME;
let listOpen = false;
let currentCategory = CATEGORY_ALL;
let currentCategoryName = '';
let currentQuery = '';

/* ------------------------------------------------------------------ Cobertes */
function getCoverUrl(game) {
    if (!game || !game.image) return '';
    const urls = window.getImageUrls?.(game.image);
    if (urls && urls.full) return siteUrl(urls.full);
    return '';
}

function coverStyle(cover) {
    return cover ? ` style="background-image:url('${cover.replace(/'/g, '%27')}')"` : '';
}

function fallbackSvg() {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"
        fill="none" stroke="rgba(255,255,255,.45)" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="10" r="2"/><path d="M7 6l5 5 5-5"/></svg>`;
}

/* Icona del proveïdor a la targeta d'inici (Poki, CrazyGames, UlaGames, IA, altre). */
function providerBadgeHtml(key) {
    const ico = BADGE_ICONS && BADGE_ICONS[key];
    if (!ico) return '';
    const stroke = ico.mode === 'stroke' ? ' stroke="currentColor" stroke-width="2" fill="none"' : '';
    const paths = ico.paths.map((p) => {
        const fill = p.fill ? ` fill="${escapeHtml(p.fill)}"` : '';
        return `<path d="${escapeHtml(p.d)}"${fill}${stroke} stroke-linecap="round" stroke-linejoin="round"/>`;
    }).join('');
    return `<div class="mob-provider-badge"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${ico.viewBox}">${paths}</svg></div>`;
}

function escapeHtml(str = '') {
    const d = document.createElement('div');
    d.textContent = String(str);
    return d.innerHTML;
}

function isFavorite(url) {
    try {
        const favs = JSON.parse(localStorage.getItem(STORAGE_KEYS.favorites) || '[]');
        return Array.isArray(favs) && favs.includes(url);
    } catch {
        return false;
    }
}

function prefersReducedMotion() {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/* ------------------------------------------------------------------ Navbar (nom de pestanya) */
function panelName(idx) {
    switch (idx) {
        case PANEL.HOME: return t('nav.jocs');
        case PANEL.CATEGORIES: return listOpen && currentCategoryName ? currentCategoryName : t('nav.filters');
        case PANEL.STATS: return t('nav.stats');
        case PANEL.SOCIAL: return t('nav.social');
        case PANEL.PROFILE: return t('nav.profileShort');
        default: return t('nav.jocs');
    }
}

function updateTabName() {
    const el = $('#tabName');
    if (el) {
        el.textContent = panelName(currentPanel);
        el.classList.remove('mob-tab-name-beta');
    }
}

/* ------------------------------------------------------------------ Graella de jocs (Jocs) */
/* Es pinta per tandes: amb 4.500 jocs, crear-los tots de cop i demanar
   4.500 cobertes a l'hora ofegava la xarxa i el fil principal (sobretot
   en mòbils). La resta s'afegeixen en arribar al final del panell. */
const PAGE_SIZE = 48;
const gridList = { items: [], shown: 0 };

function makeGridCard(game) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'mob-game-card';
    card.dataset.url = game.url;
    card.dataset.name = game.name || '';
    card.setAttribute('aria-label', game.name || 'Joc');

    const cover = getCoverUrl(game);
    const providerBadge = providerBadgeHtml(resolveProvider(game).icon);
    card.innerHTML = `
        <div class="mob-game-cover"${coverStyle(cover)}>
            ${cover ? '' : fallbackSvg()}
            <div class="mob-game-cover-skeleton">
                <div class="mob-skeleton-cover"></div>
            </div>
        </div>
        <div class="mob-game-caption">
            <div class="mob-game-title">${escapeHtml(game.name || game.id || 'Joc')}</div>
            ${providerBadge}
        </div>
    `;

    // Skeleton individual mentre la cover es carrega
    if (cover) {
        const img = new Image();
        img.src = cover;
        img.onload = () => card.classList.add('cover-loaded');
        img.onerror = () => card.classList.add('cover-loaded');
    } else {
        card.classList.add('cover-loaded');
    }

    card.addEventListener('click', () => launch(game));
    return card;
}

function appendGridBatch() {
    const grid = $('#gameGrid');
    if (!grid || gridList.shown >= gridList.items.length) return;

    const end = Math.min(gridList.shown + PAGE_SIZE, gridList.items.length);
    const frag = document.createDocumentFragment();
    for (let i = gridList.shown; i < end; i++) frag.appendChild(makeGridCard(gridList.items[i]));
    grid.appendChild(frag);
    gridList.shown = end;
}

function renderGrid() {
    const grid = $('#gameGrid');
    const empty = $('#gameEmpty');
    const skeleton = $('#gameSkeleton');
    if (!grid) return;

    filters.category = CATEGORY_ALL;
    filters.search = currentQuery.trim().toLowerCase();
    const list = filterGames(catalogue);

    grid.hidden = false;
    empty.hidden = true;
    if (skeleton) skeleton.hidden = true;
    grid.replaceChildren();
    gridList.items = list;
    gridList.shown = 0;

    if (list.length === 0) {
        grid.hidden = true;
        empty.hidden = false;
        return;
    }

    appendGridBatch();
}

/* Pre-carrega una carátula a la cache del navegador sense mostrar-la. */
function preloadCover(src) {
    if (!src) return;
    const img = new Image();
    img.src = src;
}

/* Carrusel de carátules per a cada targeta de categoria.
   Canvia només quan la següent imatge s'ha carregat i pre-carrega
   fins a 5 imatges de ventatge per evitar talls de cobertura. */
const catCarouselIntervals = new Map();

function getCategoryCovers(games) {
    return games
        .map((g) => getCoverUrl(g))
        .filter(Boolean);
}

function startCategoryCarousel(cardEl, games) {
    const catId = cardEl.dataset.cat;
    if (catCarouselIntervals.has(catId)) {
        clearInterval(catCarouselIntervals.get(catId));
        catCarouselIntervals.delete(catId);
    }

    const cover = cardEl.querySelector('.mob-cat-cover');
    if (!cover) return;

    const covers = getCategoryCovers(games);
    if (covers.length === 0) return;

    // Velocitat diferent per categoria (0.8s - 2.8s), calculada determinísticament
    let hash = 0;
    for (let i = 0; i < catId.length; i++) {
        hash = ((hash << 5) - hash) + catId.charCodeAt(i);
        hash |= 0;
    }
    const speedMs = 800 + (Math.abs(hash) % 2000);

    // Neteja qualsevol imatge previa del cover
    cover.innerHTML = '';

    let idx = 0;
    let img = document.createElement('img');
    img.className = 'mob-cat-img';
    img.src = covers[0];
    img.alt = '';
    cover.appendChild(img);

    // Pre-carrega les següents 5 imatges de ventatge
    for (let k = 1; k <= 5; k++) preloadCover(covers[(idx + k) % covers.length]);

    const interval = setInterval(async () => {
        idx = (idx + 1) % covers.length;
        const next = document.createElement('img');
        next.className = 'mob-cat-img mob-cat-fade';
        next.src = covers[idx];
        next.alt = '';
        cover.appendChild(next);

        // Espera a que la següent imatge s'hagi carregat abans del crossfade
        await new Promise((resolve) => {
            if (next.complete && next.naturalWidth) resolve();
            else next.addEventListener('load', resolve, { once: true });
        });

        requestAnimationFrame(() => {
            next.classList.remove('mob-cat-fade');
            img.classList.add('mob-cat-fade');
        });
        setTimeout(() => {
            if (cover.contains(img)) cover.removeChild(img);
            img = next;
        }, 500);

        // Pre-carrega les següents 5 imatges de ventatge
        for (let k = 1; k <= 5; k++) preloadCover(covers[(idx + k) % covers.length]);
    }, speedMs);

    catCarouselIntervals.set(catId, interval);
}

/* ------------------------------------------------------------------ Categories (2 columnes) */
function renderCategories() {
    const cols = $('#categoryCols');
    if (!cols) return;
    const frag = document.createDocumentFragment();

    for (const cat of CATEGORIES) {
        if (cat.id === CATEGORY_ALL) continue;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'mob-cat-card';
        card.dataset.cat = cat.id;

        const games = catalogue.filter((g) => (g.type ?? '').toLowerCase() === cat.id);
        const cover = games.length ? getCoverUrl(games[0]) : '';

        card.innerHTML = `
            <div class="mob-cat-cover">${cover ? `<img class="mob-cat-img" src="${escapeHtml(cover)}" alt="">` : fallbackSvg()}</div>
            <div class="mob-cat-info">
                <h3 class="mob-cat-name">${escapeHtml(t(cat.key) || cat.label)}</h3>
                <span class="mob-cat-count">${games.length} ${t('nav.jocs').toLowerCase()}</span>
            </div>
        `;

        card.addEventListener('click', () => openCategory(cat.id, t(cat.key) || cat.label));
        frag.appendChild(card);

        void startCategoryCarousel(card, games);
    }

    cols.replaceChildren(frag);
}

/* ------------------------------------------------------------------ Llista d'una categoria */
const listList = { items: [], shown: 0 };

function makeListRow(game) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'mob-list-row';
    row.dataset.url = game.url;
    row.dataset.name = game.name || '';

    const cover = getCoverUrl(game);
    const fav = isFavorite(game.url);

    row.innerHTML = `
        <div class="mob-list-cover"${coverStyle(cover)}>${cover ? '' : fallbackSvg()}</div>
        <div class="mob-list-info">
            <div class="mob-list-name">${escapeHtml(game.name || game.id || 'Joc')}</div>
            <span class="mob-list-badge"${fav ? ` aria-label="${escapeHtml(t('card.fav.remove'))}"` : ''}>${fav ? '★' : '▶ ' + escapeHtml(t('offline.play'))}</span>
        </div>
        <svg class="mob-list-chev" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m9 18 6-6-6-6"/>
        </svg>
    `;

    row.addEventListener('click', () => launch(game));
    return row;
}

function appendListBatch() {
    const listEl = $('#gameList');
    if (!listEl || !listOpen || listList.shown >= listList.items.length) return;

    const end = Math.min(listList.shown + PAGE_SIZE, listList.items.length);
    const frag = document.createDocumentFragment();
    for (let i = listList.shown; i < end; i++) frag.appendChild(makeListRow(listList.items[i]));
    listEl.appendChild(frag);
    listList.shown = end;
}

function openCategory(catId, catName) {
    currentCategory = catId;
    currentCategoryName = catName;
    listOpen = true;

    const prevCat = filters.category;
    const prevSearch = filters.search;
    filters.category = catId;
    filters.search = '';
    const list = filterGames(catalogue);
    filters.category = prevCat;
    filters.search = prevSearch;

    const listEl = $('#gameList');
    const titleEl = $('#listTitle');
    const colsWrap = $('#catColsWrap');
    const listView = $('#categoryListView');
    if (!listEl || !titleEl) return;

    titleEl.textContent = catName;
    listList.items = list;
    listList.shown = 0;
    listEl.replaceChildren();

    if (list.length === 0) {
        listEl.innerHTML = `<p class="mob-history-empty">${escapeHtml(t('view.empty.title'))}</p>`;
    } else {
        appendListBatch();
    }

    colsWrap.hidden = true;
    listView.hidden = false;

    const panel = $('#panelCategories');
    if (panel) panel.scrollTop = 0;

    updateTabName();
    syncDockActive();
}

function closeCategory() {
    listOpen = false;
    currentCategory = CATEGORY_ALL;
    currentCategoryName = '';
    const colsWrap = $('#catColsWrap');
    const listView = $('#categoryListView');
    if (colsWrap) colsWrap.hidden = false;
    if (listView) listView.hidden = true;
    updateTabName();
}

/* ------------------------------------------------------------------ Estadístiques */
async function refreshStats() {
    // Les xifres (ratxa, punts, nivell i temps) les pinta la mateixa
    // funció que a l'escriptori.
    try {
        await renderStatsView();
    } catch { /* el llistat propi es dibuixa igualment */ }

    const listEl = $('#statsList');
    if (!listEl) return;

    const history = stats.gameHistory ?? {};
    const names = Object.keys(history).sort(
        (a, b) => new Date(history[b].lastPlayed ?? 0) - new Date(history[a].lastPlayed ?? 0)
    );

    if (!names.length) {
        listEl.innerHTML = `<p class="mob-history-empty">${escapeHtml(t('stats.empty'))}</p>`;
        return;
    }

    const playsLabel = t('stats.th.plays');
    const fragment = document.createDocumentFragment();
    for (const name of names.slice(0, 30)) {
        const entry = history[name] ?? {};
        const game = gameByName.get(name);
        const cover = game ? getCoverUrl(game) : '';
        const when = entry.lastPlayed ? new Date(entry.lastPlayed) : null;
        const mins = Math.floor((entry.timePlayed ?? 0) / 60);

        const row = document.createElement('div');
        row.className = 'mob-list-row mob-stat-row';
        row.innerHTML = `
            <div class="mob-list-cover"${coverStyle(cover)}>${cover ? '' : fallbackSvg()}</div>
            <div class="mob-list-info">
                <div class="mob-list-name">${escapeHtml(name)}</div>
                <span class="mob-list-badge">${escapeHtml(String(entry.count ?? 0))} ${escapeHtml(playsLabel)}</span>
                ${mins > 0 ? `<span class="mob-stat-when">${mins} min jugats</span>` : ''}
            </div>
            <span class="mob-stat-when">${when && !Number.isNaN(when.getTime())
                ? escapeHtml(when.toLocaleDateString(localeOf(), { day: 'numeric', month: 'short' }))
                : ''}</span>
        `;
        fragment.appendChild(row);
    }
    listEl.replaceChildren(fragment);
}

/* ------------------------------------------------------------------ Perfil */
const AVATAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
const DOCK_USER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;

// El perfil del Social (nom i foto pujada) és la font preferent quan hi ha sessió.
let socialProfile = null;

function profilePhoto(user) {
    return socialProfile?.photo || user?.photoURL || '';
}

function profileDisplayName(user) {
    return socialProfile?.name?.trim() || user?.displayName?.trim() || user?.email || '?';
}

function paintAvatar(el, user) {
    if (!el) return;
    const photo = profilePhoto(user);
    if (photo) {
        el.innerHTML = `<img class="mob-avatar-photo" src="${escapeHtml(photo)}" alt="" referrerpolicy="no-referrer">`;
    } else if (user) {
        const name = profileDisplayName(user);
        el.innerHTML = `<span class="mob-profile-initial">${escapeHtml(name.charAt(0).toUpperCase())}</span>`;
    } else {
        el.innerHTML = AVATAR_SVG;
    }
}

/* La icona de la pestanya Perfil al dock: foto (o inicial) si hi ha sessió,
   la silueta de sempre si és un convidat. */
function paintDockProfile(user) {
    const el = $('#dockProfileIco');
    if (!el) return;
    const photo = profilePhoto(user);
    if (photo) {
        el.innerHTML = `<img class="dock-avatar-img" src="${escapeHtml(photo)}" alt="" referrerpolicy="no-referrer">`;
    } else if (user) {
        const name = profileDisplayName(user);
        el.innerHTML = `<span class="dock-avatar-initial">${escapeHtml(name.charAt(0).toUpperCase())}</span>`;
    } else {
        el.innerHTML = DOCK_USER_SVG;
    }
}

function syncSocialProfile() {
    import('../js/social-store.js')
        .then((store) => {
            socialProfile = store.state?.me ?? null;
            try {
                store.onSocialChange(() => {
                    socialProfile = store.state?.me ?? null;
                    renderProfile();
                });
            } catch { /* sense subscripció */ }
            renderProfile();
        })
        .catch(() => { /* el Social no està disponible: es queda el compte bàsic */ });
}

function renderProfile() {
    const user = currentUser();
    const name = user ? (socialProfile?.name?.trim() || user.displayName?.trim() || user.email || 'Convidat') : 'Convidat';
    const mail = user ? (user.email || '') : 'Sense sessió';

    const nameEl = $('#profileName');
    const emailEl = $('#profileEmail');
    if (nameEl) nameEl.textContent = name;
    if (emailEl) emailEl.textContent = mail;

    paintAvatar($('#profileAvatar'), user);
    paintDockProfile(user);

    const signOutRow = $('#signOutRow');
    const signOutIco = signOutRow ? signOutRow.querySelector('.mob-set-ico') : null;
    const signOutLabel = signOutRow ? signOutRow.querySelector('.mob-set-label') : null;
    if (signOutRow) {
        if (user) {
            signOutRow.hidden = false;
            signOutRow.classList.add('mob-set-row');
            if (signOutIco) signOutIco.classList.add('mob-set-ico');
            if (signOutLabel) signOutLabel.classList.add('mob-set-label');
        } else {
            signOutRow.hidden = true;
            signOutRow.classList.remove('mob-set-row');
            if (signOutIco) signOutIco.classList.remove('mob-set-ico');
            if (signOutLabel) signOutLabel.classList.remove('mob-set-label');
        }
    }

    // Resum setmanal amb les dades reals de progrés.
    const weekGrid = $('#weekGrid');
    if (!weekGrid) return;

    const timeText = $('#stat-time')?.textContent || '0m';
    const history = stats.gameHistory ?? {};
    const gamesPlayed = Object.keys(history).length;

    const cards = [
        { label: t('stats.th.plays'), value: String(stats.plays ?? 0), icon: '<rect x="2" y="6" width="20" height="12" rx="5"/><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/>' },
        { label: t('stats.points'), value: String(stats.points ?? 0), icon: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>' },
        { label: t('stats.time'), value: timeText, icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
        { label: t('stats.streak'), value: `${stats.streak ?? 0}`, icon: '<path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 0-6 1-9z"/>' }
    ];

    weekGrid.innerHTML = cards.map((c) => `
        <div class="mob-week-card">
            <div class="mob-week-icon">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                     stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${c.icon}</svg>
            </div>
            <p class="mob-week-label">${escapeHtml(c.label)}</p>
            <p class="mob-week-value">${escapeHtml(c.value)} <span class="mob-week-sub">${gamesPlayed ? escapeHtml(t('stats.th.game') + ': ' + gamesPlayed) : ''}</span></p>
        </div>
    `).join('');
}

/* ------------------------------------------------------------------ Tema (clau `theme`) */
const THEME_KEY = 'theme';

function applyThemePref(dark) {
    document.body.classList.toggle('dark-theme', dark);
    document.body.classList.toggle('light-theme', !dark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#05060a' : '#ffffff';

    // iOS: barra de estatus (hora, bateria) negre en fosc, blanca en clar.
    const iosBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (iosBar) iosBar.content = dark ? 'black-translucent' : 'default';

    // El logotip té una versió clara (per a fons fosc) i una de fosca.
    const logo = $('#brandLogo');
    if (logo) {
        const want = dark ? '../icons/icon-large-dark.webp' : '../icons/icon-large-light.webp';
        if (logo.getAttribute('src') !== want) logo.setAttribute('src', want);
    }

    const row = $('#themeModeRow');
    if (row) {
        row.classList.toggle('on', dark);
        row.setAttribute('aria-checked', String(dark));
    }
    // La icona de la fila acompanya el tema: lluna de nit, sol de dia.
    const icon = $('#themeRowIco');
    if (icon) {
        icon.innerHTML = dark
            ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/></svg>`
            : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
    }
}

function setupTheme() {
    let saved = 'dark';
    try { saved = localStorage.getItem(THEME_KEY) || 'dark'; } catch { /* sense accés */ }
    const systemDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
    const initialDark = saved === 'light' ? false : saved === 'system' ? systemDark() : saved !== 'dark' ? saved !== 'light' : true;
    applyThemePref(initialDark);

    const row = $('#themeModeRow');
    const flip = () => {
        const next = !document.body.classList.contains('dark-theme');
        try { localStorage.setItem(THEME_KEY, next ? 'dark' : 'light'); } catch { /* ignore */ }
        applyThemePref(next);
    };
    row?.addEventListener('click', flip);
    row?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); }
    });

    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
        try {
            if (localStorage.getItem(THEME_KEY) === 'system') applyThemePref(systemDark());
        } catch { /* ignore */ }
    });
}

/* ------------------------------------------------------------------ Mode rendiment */
function setupPerformanceMode() {
    const row = $('#perfModeRow');
    if (!row) return;

    const apply = (on) => {
        document.body.classList.toggle('performance-mode', on);
        document.body.classList.toggle('perf-mode', on);
        row.classList.toggle('on', on);
        row.setAttribute('aria-checked', String(on));
    };

    apply(perfModeEnabled());

    const flip = () => {
        const next = !document.body.classList.contains('performance-mode');
        try { localStorage.setItem(STORAGE_KEYS.performanceMode, next ? '1' : '0'); } catch { /* ignore */ }
        apply(next);
    };

    row.addEventListener('click', flip);
    row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); }
    });
}

/* ------------------------------------------------------------------ Cerca */
function setupSearch() {
    const input = $('#searchInput');
    const clear = $('#searchClearBtn');
    const reset = $('#resetFiltersBtn');
    if (!input) return;

    let debounce;
    input.addEventListener('input', () => {
        currentQuery = input.value || '';
        clear.hidden = !currentQuery;
        clearTimeout(debounce);
        debounce = setTimeout(renderGrid, 120);
    });

    const clearAll = () => {
        input.value = '';
        currentQuery = '';
        clear.hidden = true;
        renderGrid();
    };

    clear?.addEventListener('click', () => { clearAll(); input.focus(); });
    reset?.addEventListener('click', clearAll);
}

/* ------------------------------------------------------------------ Pager + dock */
function syncDockActive(idx = currentPanel) {
    $$('.dock-tab').forEach((tab, i) => {
        const active = i === idx;
        tab.classList.toggle('is-active', active);
        if (active) tab.setAttribute('aria-current', 'page');
        else tab.removeAttribute('aria-current');
    });
}

function positionIndicator(idx) {
    const indicator = $('#dockIndicator');
    const dock = $('#glassDock');
    if (!indicator || !dock) return;
    const columnWidth = dock.clientWidth / 5;
    indicator.style.transform = `translateX(${idx * columnWidth}px)`;
}

function goToPanel(idx, { animate = false } = {}) {
    const pager = $('#pager');
    if (!pager) return;
    idx = Math.max(0, Math.min(PANEL.PROFILE, idx));
    const instant = animate && !prefersReducedMotion();
    pager.scrollTo({ left: idx * pager.clientWidth, behavior: instant ? 'smooth' : 'auto' });
    if (currentPanel === idx) {
        onPanelChange(idx);
        return;
    }
    currentPanel = idx;
    syncDockActive(idx);
    positionIndicator(idx);
    onPanelChange(idx);
}

let socialActive = false;
let socialLoad = null;
let socialBackground = null;
let socialSegmentsReady = false;

function setupSocialSegments() {
    if (socialSegmentsReady) return;
    socialSegmentsReady = true;
    const panel = $('#panelSocial');
    if (!panel) return;
    panel.addEventListener('click', (e) => {
        const btn = e.target.closest('.mob-social-seg-btn');
        if (!btn) return;
        const seg = btn.dataset.seg;
        const root = $('#socialRoot');
        const friends = $('#socialFriends');
        const leagues = $('#socialLeagues');
        $$('.mob-social-seg-btn').forEach((b) => {
            b.classList.toggle('is-active', b === btn);
        });
        // Només mostra el contingut del segment actiu
        if (root) root.hidden = seg !== 'chat';
        if (friends) friends.hidden = seg !== 'friends';
        if (leagues) leagues.hidden = seg !== 'leagues';
        if (seg === 'chat') {
            if (!socialActive) enterSocial();
        } else if (seg === 'friends') {
            renderSocialFriends(friends);
        } else if (seg === 'leagues') {
            renderSocialLeagues(leagues);
        }
    });
}

/* Renderitza el llistat d'amistats (Amics) amb dades reals de social-store */
function renderSocialFriends(el) {
    if (!el) return;
    const friends = (socialState && socialState.friends) || [];
    if (friends.length === 0) {
        el.innerHTML = `<p class="mob-history-empty" style="text-align:center; padding-top: 2rem;">Encara no tens amistats.</p>`;
        return;
    }
    const frag = document.createDocumentFragment();
    for (const f of friends) {
        const item = document.createElement('div');
        item.className = 'mob-social-friend';
        item.innerHTML = `
            <span class="mob-social-avatar">${f.icon ? `<img src="${escapeHtml(f.icon)}" alt="" width="32" height="32">` : escapeHtml(String(f.name ?? 'U').charAt(0))}</span>
            <span class="mob-social-name">${escapeHtml(f.name ?? 'Jugador')}</span>
            <span class="mob-social-sub">${f.username ? '@' + escapeHtml(f.username) : ''}</span>
        `;
        frag.appendChild(item);
    }
    el.innerHTML = '';
    el.appendChild(frag);
}

/* Renderitza el llistat de lligues (Lligues) amb dades reals de social-store */
function renderSocialLeagues(el) {
    if (!el) return;
    const leagues = (socialState && socialState.leagues) || [];
    if (leagues.length === 0) {
        el.innerHTML = `<p class="mob-history-empty" style="text-align:center; padding-top: 2rem;">Encara no pertenes a cap lliga.</p>`;
        return;
    }
    const frag = document.createDocumentFragment();
    for (const l of leagues) {
        const item = document.createElement('div');
        item.className = 'mob-social-league';
        item.innerHTML = `
            <span class="mob-social-avatar">${l.icon ? `<img src="${escapeHtml(l.icon)}" alt="" width="32" height="32">` : escapeHtml(String(l.name ?? 'L').charAt(0))}</span>
            <span class="mob-social-name">${escapeHtml(l.name ?? 'Lliga')}</span>
            <span class="mob-social-sub">${l.season ? 'Temporada ' + escapeHtml(String(l.season.n)) : ''}</span>
        `;
        frag.appendChild(item);
    }
    el.innerHTML = '';
    el.appendChild(frag);
}

function enterSocial() {
    if (socialActive) return;
    socialActive = true;
    try { goView('social', { animate: false }); } catch { /* router no disponible */ }

    const root = $('#socialRoot');
    if (root) root.hidden = false;
    if (root && !root.children.length) {
        root.innerHTML = `<p class="mob-history-empty mob-social-loading">${escapeHtml(t('social.loading'))}</p>`;
    }
    setupSocialSegments();
    if (!socialLoad) {
        socialLoad = import('../js/social.js').catch((err) => {
            socialLoad = null;
            throw err;
        });
    }
    socialLoad
        .then((mod) => mod.initSocial())
        .catch((err) => {
            console.warn('[ula] no s\'ha pogut carregar el Social', err);
            if (root) {
                root.innerHTML = `<div class="mob-history-empty">${escapeHtml(t('social.error_loading'))}</div>`;
            }
        });
}

function leaveSocial() {
    if (!socialActive) return;
    socialActive = false;
    try { goView('arcade', { animate: false }); } catch { /* res */ }
}

function startSocialBackground() {
    if (socialBackground) return socialBackground;
    const start = () => {
        socialBackground = import('../js/social.js')
            .then((mod) => mod.startSocialBackground())
            .catch(() => { socialBackground = null; });
        return socialBackground;
    };
    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(start, { timeout: 3000 });
        return null;
    }
    window.setTimeout(start, 1200);
    return null;
}

function onPanelChange(idx) {
    if (idx === PANEL.SOCIAL) enterSocial();
    else leaveSocial();

    if (idx === PANEL.STATS) {
        refreshStats();
        renderProfile();
    } else if (idx === PANEL.PROFILE) {
        renderProfile();
        refreshStats().then(renderProfile);
    } else if (idx === PANEL.CATEGORIES) {
        renderCategories();
    }
    updateTabName();
}

function setupPagerAndDock() {
    const pager = $('#pager');
    const indicator = $('#dockIndicator');
    const dock = $('#glassDock');
    const tabs = $$('.dock-tab');
    if (!pager || !indicator || !dock) return;

    let rafId = null;
    const update = () => {
        rafId = null;
        const w = pager.clientWidth;
        if (!w) return;
        const progress = pager.scrollLeft / w;
        const columnWidth = dock.clientWidth / tabs.length;
        indicator.style.transform = `translateX(${progress * columnWidth}px)`;
        const activeIdx = Math.max(0, Math.min(tabs.length - 1, Math.round(progress)));
        if (activeIdx !== currentPanel) {
            currentPanel = activeIdx;
            syncDockActive(activeIdx);
            onPanelChange(activeIdx);
        }
    };
    const schedule = () => { if (rafId == null) rafId = requestAnimationFrame(update); };

    pager.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', () => {
        schedule();
        // En rotar o canviar d'amplada, el panell actiu ha de quedar enganxat.
        requestAnimationFrame(() => { pager.scrollLeft = currentPanel * pager.clientWidth; });
    });
    requestAnimationFrame(() => requestAnimationFrame(update));

    tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => goToPanel(i));
    });

    // Posiciona l'indicador al tab actiu en carregar
    positionIndicator(currentPanel);

    pager.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' && currentPanel < tabs.length - 1) {
            e.preventDefault();
            goToPanel(currentPanel + 1);
        } else if (e.key === 'ArrowLeft' && currentPanel > 0) {
            e.preventDefault();
            goToPanel(currentPanel - 1);
        }
    });
}

/* ------------------------------------------------------------------ Càrrega incremental */
function setupInfiniteScroll() {
    const nearBottom = (el) => el.scrollHeight - el.scrollTop - el.clientHeight < 700;

    const home = $('#panelHome');
    home?.addEventListener('scroll', () => {
        if (nearBottom(home)) appendGridBatch();
    }, { passive: true });

    const cats = $('#panelCategories');
    cats?.addEventListener('scroll', () => {
        if (listOpen && nearBottom(cats)) appendListBatch();
    }, { passive: true });
}

/* ------------------------------------------------------------------ Idioma */
function setupLanguage() {
    onLangChange(() => {
        applyI18n();
        renderCategories();
        renderGrid();
        refreshStats().then(renderProfile);
        if (listOpen && currentCategory !== CATEGORY_ALL) openCategory(currentCategory, t(`cat.${currentCategory}`) || currentCategoryName);
        updateTabName();
    });
}

/* ------------------------------------------------------------------ Compte */
function openAuthModal() {
    const modal = $('#authModal');
    if (modal) modal.classList.add('active');
}

/*
 * La targeta de perfil de dalt de tot obre la configuració del perfil:
 *  - convidat → modal d'inici de sessió;
 *  - amb sessió → la mateixa fitxa d'editar perfil del Social
 *    (nom, usuari, biografia i foto). Si el perfil social encara no ha
 *    arribat, s'espera una mica; si no, s'obre el modal del compte.
 */
async function openProfileSettings() {
    const user = currentUser();
    if (!user) {
        openAuthModal();
        return;
    }

    try {
        const [modals, store] = await Promise.all([
            import('../js/social-modals.js'),
            import('../js/social-store.js')
        ]);
        if (!store.state.me) {
            startSocialBackground();
            for (let i = 0; i < 20 && !store.state.me; i++) {
                await new Promise((resolve) => setTimeout(resolve, 150));
            }
        }
        if (store.state.me) {
            socialProfile = store.state.me;
            modals.openProfileEdit();
        } else {
            openAuthModal();
        }
    } catch (err) {
        console.warn('[ula] no s\'ha pogut obrir l\'edició del perfil', err);
        openAuthModal();
    }
}

function setupAccount() {
    const card = $('#profileCard');
    const activateCard = () => { void openProfileSettings(); };
    card?.addEventListener('click', activateCard);
    card?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activateCard(); }
    });

    // Mateix camí que el botó de tancar sessió del modal del compte.
    $('#signOutRow')?.addEventListener('click', () => {
        document.getElementById('authSignOut')?.click();
    });

    onAuthChange((user) => {
        if (!user) socialProfile = null;
        renderProfile();
        if (user) {
            startSocialBackground();
            syncSocialProfile();
        }
    });
}

/* ------------------------------------------------------------------ Versió */
async function showVersion() {
    const el = $('#mobVersion');
    if (!el) return;
    try {
        const res = await fetch(siteUrl('version.json'), { cache: 'no-cache' });
        if (res.ok) {
            const data = await res.json();
            if (data && (data.version || data.commit)) {
                el.textContent = `ulaGames · v${data.version || data.commit}`;
                return;
            }
        }
    } catch { /* ignore */ }
    el.textContent = 'ulaGames';
}

/* ------------------------------------------------------------------ Esdeveniments globals */
function setupGlobalEvents() {
    $('#closeModal')?.addEventListener('click', close);
    $('#gameUnavailableClose')?.addEventListener('click', close);
    $('#gameModal')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) close();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if ($('#gameModal')?.classList.contains('active')) {
            close();
        } else if ($('#authModal')?.classList.contains('active')) {
            $('#authModal').classList.remove('active');
        }
    });

    $('#authModal')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) e.currentTarget.classList.remove('active');
    });

    $('#listBack')?.addEventListener('click', closeCategory);

    $('#brandHome')?.addEventListener('click', () => {
        if (listOpen && currentPanel === PANEL.CATEGORIES) closeCategory();
        goToPanel(PANEL.HOME);
    });
}

/* ------------------------------------------------------------------ Boot */
async function boot() {
    // Idioma abans de res: el HTML estàtic, les categories i les dades.
    await initI18n();
    applyI18n();

    // Catàleg real
    catalogue = buildCatalogue(GAMES);
    gameByName = new Map(catalogue.map((g) => [g.name, g]));

    checkStreak();

    renderCategories();
    renderGrid();
    await refreshStats();
    renderProfile();
    showVersion();

    setupPagerAndDock();
    setupInfiniteScroll();
    setupSearch();
    setupTheme();
    setupPerformanceMode();
    setupLanguage();
    setupGlobalEvents();

    // El compte (modal d'autenticació) i el Social en segon pla.
    initAuth();
    setupAccount();

    // Menú del reproductor (volum / zoom / favorit / mode rendiment)
    initPlayerMenu();

    // Avís de mòbil i joc no disponible
    initGate();

    // Accions de configuració
    initCacheControl('clearCacheBtn');
    initProgressReset('resetProgressBtn', () => {
        resetProgress();
        refreshStats().then(renderProfile);
        renderProfile();
    });

    // Selector d'idioma
    initLangSelect();

    // Service worker a l'arrel del lloc
    registerServiceWorker(false);

    // Signe que l'aplicació ja va
    document.documentElement.dataset.booted = '1';
    document.dispatchEvent(new CustomEvent('ula:boot-ok'));

    // Amaga la pantalla de càrrega
    hideBootScreen();

    // Enllaç profund: ?view=social obre la pestanya Social.
    if (viewFromUrl() === 'social') {
        goToPanel(PANEL.SOCIAL);
    }

    // Obre el joc demanat per l'URL (?open=...)
    const params = new URL(window.location.href).searchParams;
    const wanted = params.get('open');
    if (wanted) {
        params.delete('open');
        try {
            const qs = params.toString();
            history.replaceState(history.state, '', window.location.pathname + (qs ? '?' + qs : ''));
        } catch { /* ignore */ }
        const game = catalogue.find((g) => g.url === wanted);
        if (game) await launch(game);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => void boot());
} else {
    void boot();
}
