/**
 * badges.js · els badges de proveïdor de les targetes de joc.
 *
 * Cada targeta porta un badge rodó, sense text i només amb la icona del
 * proveïdor del joc: Poki, CrazyGames, els jocs de la casa (UlaGames),
 * els jocs fets amb IA (amb el logotip del model: Claude, OpenAI/Astra,
 * Gemini…) i, per a la resta, un globus genèric.
 *
 * El badge és un botó independent de la targeta: en pitjar-lo no s'obre
 * el joc, sinó un modal que pregunta si es vol jugar des del lloc
 * oficial. Si es confirma, l'enllaç oficial s'obre en una pestanya nova
 * (`target="_blank" rel="noopener noreferrer"`); si el joc no té lloc
 * oficial (els de la casa i els locals), el modal ofereix jugar-hi aquí.
 *
 * Les icones viuen a `badge-icons.js` (dades pures). Es muntan en dos
 * temps: la targeta neix amb l'esquelet del badge (skeleton) i la icona
 * s'injecta al fotograma següent (`mountBadgesIn`), i així la construcció
 * del fragment de la graella no s'encareix amb tants SVG.
 */

import { BADGE_ICONS } from './badge-icons.js';
import { applyI18n, t } from './i18n.js';

/* ================================================================
    Proveïdors
    ================================================================ */

/**
 * Resol el proveïdor d'una entrada del catàleg.
 *
 * L'ordre de senyals és del més explícit al més genèric: un camp
 * `provider` manual, el tipus `ia`, el prefix de l'url (poki-/crazygames-),
 * els jocs de la casa i, per últim, els altres.
 *
 * @param {object} game
 * @returns {{id: string, icon: string, labelKey: string, model?: string, officialUrl: string|null}}
 */
export function resolveProvider(game) {
    const url = typeof game.url === 'string' ? game.url : '';

    // Un proveïdor explícit mana sobre la inferència.
    if (game.provider && BADGE_ICONS[game.provider]) {
        return { id: game.provider, icon: game.provider, labelKey: providerLabelKey(game.provider), officialUrl: game.officialUrl ?? null };
    }

    // Jocs fets amb IA: el badge porta el logotip del model.
    if (game.type === 'ia' || url.startsWith('ia-')) {
        const model = normalizeModel(game.model);
        return {
            id: 'ia',
            icon: model,
            model,
            labelKey: 'provider.ia',
            officialUrl: game.officialUrl ?? game.external ?? null
        };
    }

    if (url.startsWith('poki-')) {
        return { id: 'poki', icon: 'poki', labelKey: 'provider.poki', officialUrl: game.officialUrl ?? pokiOfficialUrl(url) };
    }

    if (url.startsWith('crazygames-')) {
        return { id: 'crazygames', icon: 'crazygames', labelKey: 'provider.crazygames', officialUrl: game.officialUrl ?? crazyOfficialUrl(url) };
    }

    // Els jocs de la casa (tipus `ula` o les cards hero).
    if (game.type === 'ula' || game.hero === true) {
        return { id: 'ula', icon: 'ula', labelKey: 'provider.ula', officialUrl: game.officialUrl ?? null };
    }

    return { id: 'other', icon: 'other', labelKey: 'provider.other', officialUrl: game.officialUrl ?? null };
}

/** La clau d'i18n de l'etiqueta d'un proveïdor. */
function providerLabelKey(id) {
    switch (id) {
        case 'poki': return 'provider.poki';
        case 'crazygames': return 'provider.crazygames';
        case 'ula': return 'provider.ula';
        case 'ia': return 'provider.ia';
        default: return 'provider.other';
    }
}

/** Redueix el camp `model` del joc a la clau de la icona corresponent. */
function normalizeModel(model) {
    const m = String(model ?? '').toLowerCase();
    if (m.includes('claude') || m.includes('opus') || m.includes('sonnet') || m.includes('haiku') || m.includes('anthropic')) return 'claude';
    if (m.includes('openai') || m.includes('gpt') || m.includes('astra') || m.includes('chatgpt')) return 'openai';
    if (m.includes('gemini') || m.includes('google')) return 'gemini';
    return 'ai'; // IA genèric (model desconegut o no verificat)
}

/** L'url oficial d'un joc de Poki a poki.com. */
function pokiOfficialUrl(url) {
    const slug = url.slice('poki-'.length).split('/')[0];
    return slug ? `https://poki.com/en/g/${slug}` : null;
}

/** L'url oficial d'un joc de CrazyGames. */
function crazyOfficialUrl(url) {
    const slug = url.slice('crazygames-'.length).split('/')[0];
    return slug ? `https://www.crazygames.com/game/${slug}` : null;
}

/* ================================================================
    La icona (SVG en linea)
    ================================================================ */

/** Comptador per donar un id únic a cada degradat instanciat. */
let gradientSeq = 0;

/**
 * Construeix l'SVG d'una icona de marca.
 *
 * Les icones de traç (`mode: 'stroke'`) es dibuixen amb `stroke` i
 * hereten el color del text; les de ple (`mode: 'fill'`) s'omplen amb el
 * seu color de marca. El degradat del Gemini rep un id únic per instanci
 * perquè vàris badges alhora no comparteixin un id duplicat.
 *
 * @param {string} iconKey clau dins de BADGE_ICONS
 * @returns {string} markup SVG o '' si la icona no existeix
 */
export function buildIconSvg(iconKey) {
    const icon = BADGE_ICONS[iconKey];
    if (!icon) return '';

    const stroke = icon.mode === 'stroke';
    let defs = '';
    let paths = '';

    for (const p of icon.paths) {
        let fill = p.fill;
        if (icon.gradient && typeof fill === 'string' && fill.includes('__GEMINI_GRAD__')) {
            const id = `ulaGem${++gradientSeq}`;
            const stops = icon.gradient.stops;
            defs +=
                `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">` +
                stops.map((c, i) => `<stop offset="${Math.round((i / (stops.length - 1)) * 100)}%" stop-color="${c}"/>`).join('') +
                `</linearGradient>`;
            fill = `url(#${id})`;
        }

        if (stroke) {
            paths += `<path d="${p.d}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`;
        } else {
            paths += `<path d="${p.d}" fill="${fill || 'currentColor'}"/>`;
        }
    }

    if (defs) defs = `<defs>${defs}</defs>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${icon.viewBox}" width="100%" height="100%" focusable="false" aria-hidden="true">${defs}${paths}</svg>`;
}

/* ================================================================
    El botó de la targeta
    ================================================================ */

/**
 * Crea el botó de badge d'una targeta. Neix amb l'esquelet (skeleton);
 * la icona la posa `mountBadgesIn` al fotograma següent.
 *
 * @param {object} game
 * @returns {HTMLButtonElement}
 */
export function buildProviderBadge(game) {
    const info = resolveProvider(game);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'provider-badge is-loading';
    btn.dataset.action = 'provider';
    btn.dataset.provider = info.id;
    btn.dataset.icon = info.icon;
    if (info.model) btn.dataset.model = info.model;

    const label = t(info.labelKey);
    btn.setAttribute('aria-label', t('badge.aria', { provider: label }));
    btn.title = label;

    return btn;
}

/**
 * Munta les icones dels badges que encara són a l'esquelet.
 *
 * Es crida després d'afegir un bloc de targetes al DOM: fins llavors el
 * badge només porta el skeleton, i així la construcció del fragment (que
 * pot ser de desenes de targetes) no paga el cost d'analitzar tants SVG.
 *
 * @param {ParentNode} root
 * @returns {number} quantes icones s'han muntat
 */
export function mountBadgesIn(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return 0;
    const badges = root.querySelectorAll('.provider-badge.is-loading');
    let mounted = 0;

    for (const btn of badges) {
        const svg = buildIconSvg(btn.dataset.icon);
        btn.classList.remove('is-loading');
        btn.classList.add('is-mounted');
        if (svg) {
            btn.innerHTML = svg;
            mounted++;
        }
    }
    return mounted;
}

/* ================================================================
    El modal del lloc oficial
    ================================================================ */

let modal = null;
let onLaunchCb = null;
let pendingGame = null;

/** Construeix el modal (una sola vegada) i l'enganxa al body. */
function ensureModal() {
    if (modal) return modal;

    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.id = 'providerModal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'providerTitle');
    wrap.innerHTML =
        '<div class="modal-content provider-card">' +
            '<button type="button" class="close-modal" id="providerClose" aria-label="Tancar" data-i18n-aria="modal.close">' +
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
            '</button>' +
            '<div class="provider-card-badge" id="providerBadge" aria-hidden="true"></div>' +
            '<h2 class="provider-card-title" id="providerTitle"></h2>' +
            '<p class="provider-card-text" id="providerText"></p>' +
            '<button type="button" class="provider-card-primary" id="providerPrimary"></button>' +
            '<button type="button" class="provider-card-cancel" id="providerCancel" data-i18n="badge.modal.cancel">Cancel·lar</button>' +
        '</div>';
    document.body.appendChild(wrap);

    modal = wrap;
    wrap.querySelector('#providerClose').addEventListener('click', closeProviderModal);
    wrap.querySelector('#providerCancel').addEventListener('click', closeProviderModal);
    wrap.addEventListener('click', (event) => {
        if (event.target === wrap) closeProviderModal();
    });
    wrap.querySelector('#providerPrimary').addEventListener('click', confirmProvider);
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && wrap.classList.contains('active')) closeProviderModal();
    });

    // El modal neix després de l'applyI18n inicial: el repas aquí perquè
    // els seus `data-i18n` (tancar, cancel·lar) surtin ja en l'idioma actiu.
    applyI18n(wrap);

    return modal;
}

/**
 * Enganxa el modal del proveïdor i guarda el callback de jugar.
 * @param {(game: object) => void} onLaunch
 */
export function initProviderModal(onLaunch) {
    onLaunchCb = onLaunch;
    ensureModal();
}

/** Tanca el modal del proveïdor. */
export function closeProviderModal() {
    if (!modal) return;
    modal.classList.remove('active');
    pendingGame = null;
}

/** Omple el modal amb el joc i el proveïdor i l'obre. */
export function openProviderModal(game) {
    if (!game) return;
    ensureModal();
    pendingGame = game;

    const info = resolveProvider(game);
    const badge = modal.querySelector('#providerBadge');
    badge.innerHTML = buildIconSvg(info.icon);
    badge.dataset.provider = info.id;

    const providerLabel = t(info.labelKey);
    modal.querySelector('#providerTitle').textContent = t('badge.modal.title', { provider: providerLabel });

    const text = modal.querySelector('#providerText');
    const primary = modal.querySelector('#providerPrimary');

    if (info.officialUrl) {
        text.textContent = t('badge.modal.text.official', { game: game.name, provider: providerLabel });
        primary.textContent = t('badge.modal.open');
        primary.dataset.mode = 'official';
    } else {
        text.textContent = t('badge.modal.text.local', { game: game.name });
        primary.textContent = t('badge.modal.play');
        primary.dataset.mode = 'local';
    }

    modal.classList.add('active');
    primary.focus({ preventScroll: true });
}

/** L'acció principal del modal: obrir el lloc oficial o jugar aquí. */
function confirmProvider() {
    const game = pendingGame;
    const primary = modal?.querySelector('#providerPrimary');
    const mode = primary?.dataset.mode;
    closeProviderModal();
    if (!game) return;

    if (mode === 'official') {
        const info = resolveProvider(game);
        if (info.officialUrl) window.open(info.officialUrl, '_blank', 'noopener,noreferrer');
    } else if (mode === 'local' && onLaunchCb) {
        onLaunchCb(game);
    }
}