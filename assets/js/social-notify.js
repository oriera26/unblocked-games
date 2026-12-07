/**
 * social-notify.js · l'avís flotant dels missatges.
 *
 * Quan l'usuari està jugant (un joc obert dins el modal) i li arriba
 * un missatge, no liFem saltar res a la cara: només un avís petit a la
 * dreta de dalt.
 *
 *   1. Primer només es veu la icona de campana, que trembla una mica.
 *   2. Un moment després s'expandeix cap a l'esquerra i ensenya qui
 *      escriu, l'hora, què diu i un botó per respondre.
 *   3. Si es prem el botó de respondre, apareix un requadre per
 *      escriure i un botó blau per enviar.
 *   4. Si l'usuari no fa res, l'avís es contrau de nou fins a la icona
 *      i desapareix amb un esvaïment.
 *
 * El mòdul viu fora de la vista del Social: l'avís ha de sortir
 * mentre es juga, que és precisament quan no es mira el Social.
 */

import { sendChatMessage, onIncomingMessage, myUid } from './social-store.js';
import { esc, t } from './social-ui.js';
import { isGameOpen } from './player.js';

/** Quant temps dura l'avís obert si l'usuari no hi fa res. */
const OPEN_MS = 9000;

/** Quant temps tarda l'avís a contraure's abans de morir. */
const COLLAPSE_MS = 700;

/** Quant temps passa abans que l'avís s'expandeixi sol. */
const EXPAND_MS = 900;

/** Si hi ha més d'un missatge pendent, l'últim és el que es mostra. */
let current = null;
let expandTimer = null;
let closeTimer = null;
let host = null;

/* ================================================================
   El contenidor
   ================================================================ */

/** Crea (només si cal) el contenidor dels avisos. */
function ensureHost() {
    if (host && host.isConnected) return host;

    host = document.createElement('div');
    host.id = 'socNotifyHost';
    host.className = 'soc-notify-host';
    document.body.appendChild(host);
    return host;
}

/* ================================================================
   L'avís
   ================================================================ */

/**
 * Mostra l'avís d'un missatge nou.
 *
 * @param {object} message
 * @param {object} channel
 */
function show(message, channel) {
    if (!host) return;

    /* Si ja hi ha un avís obert, el substitueix: el darrer missatge
       és el que interessa. */
    clearTimeout(expandTimer);
    clearTimeout(closeTimer);
    host.replaceChildren();

    const name = message.fromName || channel.name || t('social.someone');
    const when = formatTime(message.at);

    const box = document.createElement('div');
    box.className = 'soc-notif';
    box.dataset.state = 'icon';
    box.setAttribute('role', 'status');

    box.innerHTML = `
        <div class="soc-notif-body">
            <div class="soc-notif-head">
                <span class="soc-notif-name">${esc(name)}</span>
                <span class="soc-notif-time">${esc(when)}</span>
            </div>
            <div class="soc-notif-msg">${esc(String(message.text ?? '').slice(0, 140))}</div>
            <div class="soc-notif-actions">
                <button type="button" class="soc-notif-reply" title="${t('social.reply')}"
                        aria-label="${t('social.reply')}">
                    ${REPLY_ICON}
                </button>
                <form class="soc-notif-form" hidden>
                    <textarea class="soc-notif-input" rows="1" maxlength="500"
                              placeholder="${t('social.type_message')}"
                              aria-label="${t('social.type_message')}"></textarea>
                    <button type="submit" class="soc-notif-send" title="${t('social.send')}"
                            aria-label="${t('social.send')}">
                        ${SEND_ICON}
                    </button>
                </form>
            </div>
        </div>
        <button type="button" class="soc-notif-bell" aria-label="${esc(name)}">
            ${BELL_ICON}
        </button>
    `;

    host.appendChild(box);
    current = { box, channel };

    /* El botó de la campana obre l'avís (si l'usuari hi arriba
       abans de temps) i el tanca si ja era obert. */
    const bell = box.querySelector('.soc-notif-bell');
    bell.addEventListener('click', () => {
        if (box.dataset.state === 'icon') open(box);
        else close(box);
    });

    /* El botó de respondre obre el requadre per escriure. */
    const reply = box.querySelector('.soc-notif-reply');
    const form = box.querySelector('.soc-notif-form');
    const input = box.querySelector('.soc-notif-input');

    reply.addEventListener('click', () => {
        box.dataset.state = 'reply';
        form.hidden = false;
        input.focus();
        clearTimeout(closeTimer);
    });

    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            form.requestSubmit();
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            close(box);
        }
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        input.value = '';
        await sendChatMessage(channel.id, text);
        close(box);
    });

    /* El temps de vida: primer s'obre, i si l'usuari no respon, es
       contrau i desapareix. */
    expandTimer = setTimeout(() => open(box), EXPAND_MS);
    closeTimer = setTimeout(() => close(box), OPEN_MS);
}

/** Expandeix l'avís: la icona es queda a la dreta i el text s'obre
 *  cap a l'esquerra. */
function open(box) {
    if (!box.isConnected) return;
    box.dataset.state = 'open';
}

/** Contrau l'avís fins a la icona i el fa disappear. */
function close(box) {
    if (!box.isConnected) return;
    clearTimeout(expandTimer);
    clearTimeout(closeTimer);
    box.dataset.state = 'closing';
    closeTimer = setTimeout(() => {
        box.remove();
        if (current?.box === box) current = null;
    }, COLLAPSE_MS);
}

/* ================================================================
   Quan s'ha de mostrar
   ================================================================ */

/** Hi ha un joc obert? */
function playing() {
    try {
        return isGameOpen();
    } catch {
        return false;
    }
}

/** Està el navegador a pantalla completa? */
function fullscreen() {
    return Boolean(document.fullscreenElement);
}

/**
 * Es mostra l'avís?
 *
 * Només quan l'usuari està jugant i no està a pantalla completa: si
 * està a pantalla completa, el joc ocupa tot i l'avís molestaria (i
 * el navegador tampoc no el deixaria dibuixar fora). Si l'usuari no
 * està jugant, el missatge es veu al Social i no cal avís.
 */
function shouldNotify() {
    if (!myUid()) return false;
    if (currentViewIsSocial()) return false;
    if (!playing()) return false;
    if (fullscreen()) return false;
    return true;
}

/** L'usuari està mirant el Social? */
function currentViewIsSocial() {
    try {
        return document.getElementById('view-social')?.classList.contains('active') === true;
    } catch {
        return false;
    }
}

/** L'hora del missatge, en format curt (15:42). */
function formatTime(at) {
    const date = new Date(Number(at) || Date.now());
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/* ================================================================
   Arrencada
   ================================================================ */

/** Engega l'avís flotant. Es pot cridar més d'una vegada. */
export function initSocialNotify() {
    ensureHost();

    onIncomingMessage((message, channel) => {
        if (!channel || channel.kind !== 'dm') return;
        if (!message.fromUid || message.fromUid === myUid()) return;
        if (!shouldNotify()) return;
        show(message, channel);
    });
}

/** Els avisos que hi ha ara mateix (per a les proves). */
export function currentNotice() {
    return current;
}

/* ================================================================
   Icones
   ================================================================ */

const BELL_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M10.268 21a2 2 0 0 0 3.464 0"/>
    <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>
</svg>`;

const REPLY_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="9 17 4 12 9 7"/>
    <path d="M20 18v-2a4 4 0 0 0-4-4H4"/>
</svg>`;

const SEND_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <line x1="22" y1="2" x2="11" y2="13"/>
    <polygon points="22 2 15 22 11 13 2 9 22 2"/>
</svg>`;
