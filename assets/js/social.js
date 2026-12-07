/**
 * social.js · l'orquestrador de la secció Social.
 *
 * Munta l'esquelet (capçalera, columna del hub i barra lateral) segons
 * l'estat de la sessió i reparteix els refrescs:
 *
 *   - la botiga avisa de cada canvi i d'aquí en surt un sol refresc per
 *     fotograma (`scheduleRefresh`): els esclats de canvis es fonen
 *   - fora de la vista del Social no es pinta res; tot queda pendent
 *     fins que s'hi torna (main.js hi passa en arribar-hi)
 *   - de la barra lateral només es repinta la pestanya visible
 *
 * L'esquelet NO es torna a muntar a cada canvi: sinó el xat perdria el
 * text escrit i el hub el focus del cercador.
 */

import {
    state,
    onSocialChange,
    startSocialStore,
    retrySocialStore,
    claimGift,
    notify,
    openChatWith,
    openLeagueChannel,
    syncSocialData
} from './social-store.js';
import { mountHub, destroyHub, invalidate as invalidateHub, refresh as refreshHub } from './social-hub.js';
import { mountChat, destroyChat, invalidate as invalidateChat, refresh as refreshChat } from './social-chat.js';
import { initSocialNotify } from './social-notify.js';
import { openProfile } from './social-modals.js';
import { esc, get, t, timeAgo, avatarMarkup, presenceClass, hydrate } from './social-ui.js';
import { onLangChange } from './i18n.js';
import { currentView } from './router.js';

let root = null;
let mounted = false;
let unsubscribeStore = null;
let langBound = false;
let chatBound = false;

/** chat | activity | gifts: només es repinta la pestanya visible. */
let activeTab = 'chat';

/** Un refresc per fotograma: els esclats de canvis es fonen. */
let refreshScheduled = false;

/** Darrer estat pintat fora de «ready»: no es repeteix porta ni càrrega. */
let lastStatus = null;

/** Per no repintar l'avatar del sidebar (i recarregar la foto) sense canvis. */
let profileSignature = '';

/** Una sincronització manual alhora. */
let syncing = false;

/**
 * El Social en segon pla.
 *
 * Connecta l'escolta del xat privat i l'avís flotant dels missatges
 * sense muntar la interfície del Social. Així l'usuari rep els
 * missatges i veu l'avís encara que no hagi entrat mai al Social: és
 * justament el cas de qui està jugant.
 */
export function startSocialBackground() {
    startSocialStore();
    initSocialNotify();
}

/* ================================================================
   Entrada
   ================================================================ */

export function initSocial(node) {
    root = node || document.getElementById('socialRoot');
    if (!root) return;

    if (!unsubscribeStore) {
        unsubscribeStore = onSocialChange(handleStatus);
        // onSocialChange crida el listener de seguida; si no, aquests dos
        // ja hi serien.
    }

    if (!langBound) {
        langBound = true;
        onLangChange(() => renderCurrent());
    }

    if (!chatBound) {
        chatBound = true;
        // Des de la fitxa d'una persona (o des d'on calgui): obre el xat
        // amb ella i porta la barra lateral a la pestanya del xat.
        window.addEventListener('ula:chat', (event) => {
            if (!root) return;
            selectTab('chat');
            openChatWith(event.detail?.uid, event.detail ?? {}).catch(() => {});
        });

        // Des de la targeta d'una lliga: obre el seu canal de xat.
        window.addEventListener('ula:league-chat', (event) => {
            if (!root) return;
            selectTab('chat');
            openLeagueChannel(event.detail?.leagueId);
        });
    }

    startSocialStore();

    // En entrar-hi (o tornar-hi), pinta l'estat actual: mentre érem fora
    // no s'hi ha pintat res.
    handleStatus(state.status);
}

/* ================================================================
   Estats de la pàgina
   ================================================================ */

/** Som a la vista del Social? Fora d'aquí no s'hi pinta res. */
function enRuta() {
    return currentView() === 'social';
}

/**
 * Demana un refresc per al proper fotograma. Si n'arriben deu en un
 * esclat (les escoltes de Firestore solen venir de dues en dues), només
 * se'n fa un. Amb la pestanya amagada queda pendent fins que es veu.
 */
function scheduleRefresh() {
    if (refreshScheduled) return;
    refreshScheduled = true;
    requestAnimationFrame(() => {
        refreshScheduled = false;
        refreshDynamic();
    });
}

function handleStatus(status) {
    // Fora de la vista no es pinta res: qui hi arribi trobarà l'estat a
    // punt perquè `initSocial` torna a cridar això en entrar-hi.
    if (!enRuta()) return;

    if (status === 'ready') {
        if (!mounted) {
            renderShell();
            mounted = true;
        }
        scheduleRefresh();
        return;
    }

    if (mounted) {
        destroyHub();
        destroyChat();
        profileSignature = '';
        mounted = false;
    }

    // Un mateix estat de porta/càrrega no es repinta; l'error sí, que pot
    // ser un error diferent (per exemple, després de reintentar).
    if (status === lastStatus && status !== 'error') return;
    lastStatus = status;

    if (status === 'loading') renderLoading();
    else if (status === 'error') renderError();
    else renderGate();
}

function renderCurrent() {
    // Canvi d'idioma: el text viu al DOM pintat i les seccions guarden
    // signatures del contingut. Es buiden perquè es torni a dibuixar tot
    // amb el nou idioma.
    invalidateHub();
    invalidateChat();
    lastStatus = null;
    handleStatus(state.status);
}

/* ================================================================
   Porta d'accés (sense sessió), càrrega i error
   ================================================================ */

function renderGate() {
    root.innerHTML = `
        <div class="social-page">
            <div class="soc-gate social-card">
                <span class="soc-gate-icon" aria-hidden="true">🔐</span>
                <h3>${t('auth.signin_required')}</h3>
                <p>${t('social.subtitle')}</p>
                <button type="button" class="btn-primary soc-btn soc-btn-primary" id="socialSigninBtn">
                    ${t('auth.signin')}
                </button>
            </div>
        </div>
    `;

    root.querySelector('#socialSigninBtn')?.addEventListener('click', () => {
        document.getElementById('authModal')?.classList.add('active');
    });
}

function renderLoading() {
    root.innerHTML = `
        <div class="social-page">
            <div class="soc-gate social-card" aria-busy="true">
                <span class="soc-spinner" aria-hidden="true"></span>
                <h3>${t('social.loading')}</h3>
            </div>
        </div>
    `;
}

function renderError() {
    root.innerHTML = `
        <div class="social-page">
            <div class="soc-gate social-card">
                <span class="soc-gate-icon" aria-hidden="true">⚠️</span>
                <h3>${t('social.error_loading')}</h3>
                <button type="button" class="soc-btn soc-btn-primary" id="socialRetryBtn">
                    ${t('ui.retry')}
                </button>
            </div>
        </div>
    `;

    root.querySelector('#socialRetryBtn')?.addEventListener('click', () => retrySocialStore());
}

/* ================================================================
   L'esquelet amb sessió
   ================================================================ */

function renderShell() {
    profileSignature = '';

    root.innerHTML = `
        <div class="social-page">
            <header class="social-header">
                <div>
                    <div class="social-title-row">
                        <h2>${t('social.title')}</h2>
                        <span class="soc-beta">${t('social.beta')}</span>
                    </div>
                    <p>${t('social.subtitle')}</p>
                </div>

                <div class="social-header-actions">
                    <button type="button" class="soc-btn soc-sync-btn" id="socialSyncBtn"
                            aria-label="${t('social.sync')}" data-i18n-aria="social.sync">
                        <span class="soc-ico" data-lucide="refresh-cw" data-size="15"></span>
                        <span id="socialSyncLabel" data-i18n="social.sync">${t('social.sync')}</span>
                    </button>
                    <span class="social-sync-status" id="socialSyncStatus"
                          role="status" aria-live="polite"></span>
                </div>
            </header>

            <div class="social-layout">
                <main class="social-main" id="hubRoot"></main>

                <aside class="social-sidebar">
                    <section class="social-card soc-profile-card">
                        <button type="button" class="soc-profile-btn" id="sidebarProfileBtn" aria-label="${t('ui.my_account')}">
                            <span class="soc-avatar soc-avatar-lg" id="sidebarAvatar"></span>
                            <span class="soc-profile-info">
                                <span class="soc-profile-name" id="sidebarName">…</span>
                                <span class="soc-profile-desc" id="sidebarDesc"></span>
                            </span>
                        </button>
                    </section>

                    <section class="social-card soc-sidebar-card">
                        <div class="soc-tabs" role="tablist" id="sidebarTabs">
                            <button type="button" class="soc-tab active" data-tab="chat" role="tab" aria-selected="true">
                                ${t('social.tab.chat')}
                            </button>
                            <button type="button" class="soc-tab" data-tab="activity" role="tab" aria-selected="false">
                                ${t('social.tab.activity')}
                            </button>
                            <button type="button" class="soc-tab" data-tab="gifts" role="tab" aria-selected="false">
                                ${t('social.tab.gifts')}
                            </button>
                        </div>

                        <div class="soc-tabpanel" id="sidebarChatTab"></div>
                        <div class="soc-tabpanel" id="sidebarActivityTab" hidden></div>
                        <div class="soc-tabpanel" id="sidebarGiftsTab" hidden></div>
                    </section>
                </aside>
            </div>
        </div>
    `;

    // Els panells de la barra lateral: el xat ve seleccionat per defecte.
    root.querySelector('#sidebarTabs').addEventListener('click', (event) => {
        const tab = event.target.closest('[data-tab]');
        if (!tab) return;
        selectTab(tab.dataset.tab);
    });

    root.querySelector('#sidebarProfileBtn').addEventListener('click', () => openProfile());
    root.querySelector('#socialSyncBtn')?.addEventListener('click', syncSocial);

    // Delegació per als panells d'activitat i regals (vàlida per sempre:
    // els contenidors no es tornen a crear).
    root.querySelector('#sidebarActivityTab').addEventListener('click', (event) => {
        const row = event.target.closest('[data-uid]');
        if (row) openProfile(row.dataset.uid);
    });

    root.querySelector('#sidebarGiftsTab').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-gift]');
        if (!button) return;

        button.disabled = true;
        const result = await claimGift(button.dataset.gift);
        button.disabled = false;

        if (result.ok) notify(get('social.giftClaimed'));
        else if (result.reason === 'funds') notify(get('social.noFunds'));
        else notify(get('social.error_action'));
    });

    activeTab = 'chat';

    mountHub(root.querySelector('#hubRoot'));
    mountChat(root.querySelector('#sidebarChatTab'));
}

/**
 * El botó de sincronitzar: porta les estadístiques locals al perfil i a
 * les lligues. Mentre treballa es desactiva; en acabar, l'estat es diu
 * al costat del botó (i queda al registre d'avisos).
 */
async function syncSocial() {
    if (syncing || !root) return;

    const button = root.querySelector('#socialSyncBtn');
    const label = root.querySelector('#socialSyncLabel');
    const status = root.querySelector('#socialSyncStatus');
    if (!button || !label || !status) return;

    syncing = true;
    button.disabled = true;
    button.classList.add('is-syncing');
    label.textContent = get('sync.status.syncing');
    status.textContent = get('sync.status.syncing');
    status.dataset.state = 'syncing';

    let result;
    try {
        result = await syncSocialData();
    } catch {
        result = { ok: false };
    }

    syncing = false;

    if (button.isConnected) {
        button.disabled = false;
        button.classList.remove('is-syncing');
        label.textContent = get('social.sync');
    }

    if (status.isConnected) {
        status.textContent = get(result.ok ? 'sync.status.synced' : 'sync.status.error');
        status.dataset.state = result.ok ? 'synced' : 'error';

        // El missatge no s'ha de quedar per sempre; el botó ja torna a
        // estar actiu per si cal repetir-ho.
        window.setTimeout(() => {
            if (!status.isConnected) return;
            status.textContent = '';
            status.dataset.state = '';
        }, 4000);
    }

    notify(get(result.ok ? 'sync.status.synced' : 'sync.status.error'));
}

function selectTab(name) {
    activeTab = name;

    const tabs = { chat: 'sidebarChatTab', activity: 'sidebarActivityTab', gifts: 'sidebarGiftsTab' };

    for (const [id, panelId] of Object.entries(tabs)) {
        const panel = root.querySelector(`#${panelId}`);
        const tab = root.querySelector(`[data-tab="${id}"]`);
        const active = id === name;
        panel.hidden = !active;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
    }

    // El panell que s'acaba de mostrar pot estar pendent de pintar: fora
    // de la pestanya visible no es refresca ningú.
    if (name === 'chat') refreshChat();
    else if (name === 'activity') refreshActivity();
    else refreshGifts();
    hydrate(root);
}

/* ================================================================
   Refresc de les peces que viuen aquí
   ================================================================ */

function refreshDynamic() {
    if (!root || !mounted || state.status !== 'ready' || !enRuta()) return;

    refreshSidebarProfile();
    refreshHub();

    // De la barra lateral, només la pestanya que es veu: les altres
    // queden pendents i es pinten en canviar-hi.
    if (activeTab === 'chat') refreshChat();
    else if (activeTab === 'activity') refreshActivity();
    else refreshGifts();

    hydrate(root);
}

function refreshSidebarProfile() {
    const me = state.me;
    if (!me) return;

    const signature = `${me.photo}|${me.icon}|${me.name}|${me.username}|${me.lvl}|${me.status}|${state.giftBalance}`;
    if (signature === profileSignature) return;
    profileSignature = signature;

    const avatar = root.querySelector('#sidebarAvatar');
    const name = root.querySelector('#sidebarName');
    const desc = root.querySelector('#sidebarDesc');

    avatar.className = `soc-avatar soc-avatar-lg ${presenceClass(me)}`;
    avatar.innerHTML = avatarMarkup(me);

    name.textContent = me.name ?? 'Jugador';

    const level = t('stats.level');
    desc.textContent = me.username ? `@${me.username} · ${level} ${me.lvl ?? 1}` : `${level} ${me.lvl ?? 1}`;
}

/* ================================================================
   Panell d'activitat
   ================================================================ */

function refreshActivity() {
    const panel = root.querySelector('#sidebarActivityTab');
    if (!panel) return;

    const feed = state.feed;

    if (!feed.length) {
        panel.innerHTML = `
            <div class="soc-empty">
                <span class="soc-empty-icon" aria-hidden="true">✨</span>
                <p>${t('social.noActivity')}</p>
            </div>
        `;
        return;
    }

    panel.innerHTML = `<div class="soc-list">${feed.map((item) => `
        <div class="soc-activity" ${item.actorUid ? `data-uid="${esc(item.actorUid)}" role="button" tabindex="0"` : ''}>
            <span class="soc-avatar soc-avatar-mini">
                ${avatarMarkup({ name: item.actorName, icon: item.actorIcon, photo: item.actorPhoto })}
            </span>
            <span class="soc-activity-main">
                <span class="soc-activity-name">${esc(item.actorName ?? 'Jugador')}</span>
                <span class="soc-activity-game">${esc(item.game ?? '')}${item.score ? ` · ${esc(item.score)}` : ''}</span>
            </span>
            <span class="soc-when">${timeAgo(item.at)}</span>
        </div>
    `).join('')}</div>`;
}

/* ================================================================
   Panell de regals
   ================================================================ */

function refreshGifts() {
    const panel = root.querySelector('#sidebarGiftsTab');
    if (!panel) return;

    const balance = `<div class="soc-balance">🎁 ${t('social.credits', { n: state.giftBalance })}</div>`;

    if (!state.gifts.length) {
        panel.innerHTML = balance + `
            <div class="soc-empty">
                <span class="soc-empty-icon" aria-hidden="true">🎁</span>
                <p>${t('social.noGifts')}</p>
            </div>
        `;
        return;
    }

    panel.innerHTML = balance + `<div class="soc-list">${state.gifts.map((gift) => {
        const price = Math.max(0, Number(gift.price) || 0);
        const cost = price > 0
            ? `<span class="soc-chip">${esc(price)} ⭐</span>`
            : '';

        return `
            <div class="soc-gift">
                <span class="soc-gift-icon" aria-hidden="true">${esc(gift.icon ?? '🎁')}</span>
                <span class="soc-gift-label">${esc(gift.label ?? '')}</span>
                ${cost}
                <button type="button" class="soc-btn soc-btn-primary" data-gift="${esc(gift.id)}">
                    ${t('social.claim')}
                </button>
            </div>
        `;
    }).join('')}</div>`;
}
