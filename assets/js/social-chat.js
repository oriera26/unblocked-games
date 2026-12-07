/**
 * social-chat.js · el xat dins del panell lateral (pestanya Xat).
 *
 * Dues pantalles dins de la mateixa targeta: l'inici, amb la llista de
 * converses (un canal per lliga i un xat per persona) i la conversa
 * oberta, amb la seva capçalera, el registre i el formulari. Com al
 * hub, l'estructura es munta una sola vegada i el refresc només toca el
 * que canvia: així l'input no perd ni el text ni el focus quan arriba
 * un missatge nou.
 *
 * No hi ha xat global: es parla en privat (amb una persona o amb una
 * lliga). A la llista, el cercle blau és el compte de missatges no
 * llegits i al costat hi ha l'hora del darrer missatge.
 */

import {
    state, sendChatMessage, myUid,
    chatHome, showChatHome, openChatChannel, openChatWith,
    markChannelRead, lastMessageAt
} from './social-store.js';
import { esc, t, timeAgo, avatarMarkup, activityLabel, presenceClass, hydrate } from './social-ui.js';

let root = null;

/** Fins on està pintat el registre: canal, quants missatges i quin és l'últim. */
let messagesSig = null;

/** Oblida el que hi ha pintat (per exemple, després d'un canvi d'idioma). */
export function invalidate() {
    messagesSig = null;
}

export function mountChat(container) {
    root = container;

    root.innerHTML = `
        <div class="soc-chat">
            <div class="soc-chat-home" id="chatHomeView">
                <p class="soc-chat-home-title" id="chatHomeTitle">${t('social.chatHome')}</p>
                <div class="soc-chat-people" id="chatPeople"></div>
            </div>
            <div class="soc-chat-thread" id="chatThread" hidden>
                <div class="soc-chat-thread-head">
                    <button type="button" class="soc-chat-back" id="chatBack" aria-label="${t('social.back')}">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
                             stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M15 18l-6-6 6-6"/>
                        </svg>
                    </button>
                    <span class="soc-avatar soc-avatar-mini" id="chatThreadAvatar"></span>
                    <span class="soc-chat-thread-id">
                        <span class="soc-chat-thread-name" id="chatThreadName"></span>
                        <span class="soc-chat-thread-sub" id="chatThreadSub"></span>
                    </span>
                </div>
                <div class="soc-chat-log" id="chatLog" role="log" aria-live="polite"></div>
                <form class="soc-chat-form" id="chatForm">
                    <input id="chatInput" class="soc-chat-input" type="text" maxlength="500"
                           placeholder="${t('social.type_message')}"
                           aria-label="${t('social.type_message')}"
                           autocomplete="off" spellcheck="false">
                    <button id="chatSendBtn" class="soc-btn soc-btn-primary" type="submit">${t('social.send')}</button>
                </form>
            </div>
        </div>
    `;

    root.querySelector('#chatForm').addEventListener('submit', (event) => {
        event.preventDefault();
        send();
    });

    root.querySelector('#chatBack').addEventListener('click', () => showChatHome());

    // Una sola escolta per a les files de la llista, que es repinten.
    root.querySelector('#chatPeople').addEventListener('click', async (event) => {
        const row = event.target.closest('[data-chat]');
        if (!row) return;

        if (row.dataset.chat === 'league') {
            openChatChannel(row.dataset.id);
            return;
        }

        await openChatWith(row.dataset.uid, {
            name: row.dataset.name,
            icon: row.dataset.icon,
            photo: row.dataset.photo,
            status: row.dataset.status
        });
    });
}

export function destroyChat() {
    messagesSig = null;
    root = null;
}

/* ================================================================
   Enviar
   ================================================================ */

async function send() {
    const input = root?.querySelector('#chatInput');
    if (!input) return;

    const text = input.value.trim();
    if (!text) return;

    input.value = '';
    input.focus();

    const result = await sendChatMessage(state.chat.active, text);
    if (!result.ok && input.value === '') input.value = text; // no es perd el que s'ha escrit
}

/* ================================================================
   Refresc
   ================================================================ */

export function refresh() {
    if (!root || state.status !== 'ready') return;

    const thread = state.chat.view === 'thread';
    root.querySelector('#chatHomeView').hidden = thread;
    root.querySelector('#chatThread').hidden = !thread;

    if (thread) refreshThread();
    else refreshHome();

    hydrate(root);
}

/** Els textos que depenen de l'idioma es repassen a cada refresc. */
function refreshLabels() {
    root.querySelector('#chatHomeTitle').textContent = t('social.chatHome');
    root.querySelector('#chatBack').setAttribute('aria-label', t('social.back'));
    root.querySelector('#chatInput').placeholder = t('social.type_message');
    root.querySelector('#chatSendBtn').textContent = t('social.send');
}

/* --- Pantalla d'inici: la llista de converses -------------------- */

function refreshHome() {
    refreshLabels();

    const rows = [];

    /* Un canal per cada lliga de què som membres. */
    for (const channel of state.chat.channels) {
        if (channel.kind !== 'league') continue;
        rows.push(`
            <button type="button" class="soc-chat-person" data-chat="league" data-id="${esc(channel.id)}">
                <span class="soc-avatar soc-avatar-mini"><span class="soc-avatar-glyph">${esc(channel.icon || '🏆')}</span></span>
                <span class="soc-person-name">${esc(channel.name || t('social.league'))}</span>
            </button>
        `);
    }

    /* Les converses privades. A la dreta, el cercle blau amb el compte
       de missatges no llegits; a l'esquerra, l'hora del darrer. */
    for (const person of chatHome()) {
        const unread = Number(person.unread ?? 0);
        const lastAt = Number(person.lastAt ?? 0);
        rows.push(`
            <button type="button" class="soc-chat-person ${unread ? 'has-unread' : ''}" data-chat="dm"
                    data-uid="${esc(person.uid)}"
                    data-name="${esc(person.name ?? '')}"
                    data-icon="${esc(person.icon ?? '')}"
                    data-photo="${esc(person.photo ?? '')}"
                    data-status="${esc(person.status ?? 'offline')}">
                <span class="soc-avatar soc-avatar-mini ${presenceClass(person)}">
                    ${avatarMarkup(person)}
                </span>
                <span class="soc-person-name">${esc(person.name ?? 'Jugador')}</span>
                <span class="soc-chat-when">${lastAt ? timeAgo(lastAt) : ''}</span>
                ${unread ? `<span class="soc-unread" aria-label="${t('social.unread', { n: unread })}">${unread > 99 ? '+99' : unread}</span>` : ''}
            </button>
        `);
    }

    if (!rows.length) {
        rows.push(`
            <div class="soc-empty">
                <span class="soc-empty-icon" aria-hidden="true">💬</span>
                <p>${t('social.noChats')}</p>
            </div>
        `);
    }

    root.querySelector('#chatPeople').innerHTML = rows.join('');
}

/* --- Conversa oberta --------------------------------------------- */

function refreshThread() {
    refreshLabels();

    const channel = state.chat.channels.find((c) => c.id === state.chat.active);
    if (!channel) return;

    const name = channel.kind === 'dm'
        ? (channel.name || 'Jugador')
        : (channel.name || t('social.league'));

    const nameEl = root.querySelector('#chatThreadName');
    if (nameEl.textContent !== name) nameEl.textContent = name;

    const sub = channel.kind === 'dm' ? activityLabel(channel) : '';
    const subEl = root.querySelector('#chatThreadSub');
    subEl.hidden = !sub;
    if (subEl.textContent !== sub) subEl.textContent = sub;

    const avatar = root.querySelector('#chatThreadAvatar');
    const signature = `${channel.id}|${channel.photo ?? ''}|${channel.icon ?? ''}|${channel.name ?? ''}`;
    if (avatar.dataset.signature !== signature) {
        avatar.dataset.signature = signature;
        avatar.innerHTML = channel.kind === 'dm'
            ? avatarMarkup(channel)
            : `<span class="soc-avatar-glyph">${esc(channel.icon || '🏆')}</span>`;
    }

    /* La conversa oberta no té missatges pendents. */
    markChannelRead(channel.id);

    refreshMessages();
}

function refreshMessages() {
    const log = root.querySelector('#chatLog');
    if (!log) return;

    const channelId = state.chat.active;
    const messages = state.chat.messages[channelId] ?? [];
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;

    const keyOf = (message) => message
        ? `${message.fromUid ?? ''}|${message.at ?? 0}|${String(message.text ?? '').length}`
        : '';
    const lastKey = keyOf(messages[messages.length - 1]);

    const sameChannel = messagesSig !== null && messagesSig.channel === channelId;
    const switched = !sameChannel;

    // Mateix canal i mateix final: no hi ha res de nou (les reaccions no
    // es pinten), així que el registre es queda tal com era.
    if (sameChannel && messagesSig.count === messages.length && messagesSig.last === lastKey) {
        log.dataset.ready = '1';
        return;
    }

    // Només han arribat missatges al darrere: s'afegeixen les files noves
    // i la resta del registre es queda quiet.
    const appendable = sameChannel
        && messagesSig.count > 0
        && messagesSig.count < messages.length
        && messagesSig.last === keyOf(messages[messagesSig.count - 1]);

    if (!messages.length) {
        log.innerHTML = `
            <div class="soc-empty soc-empty-chat">
                <span class="soc-empty-icon" aria-hidden="true">💬</span>
                <p>${t('social.no_messages')}</p>
            </div>
        `;
        messagesSig = { channel: channelId, count: 0, last: '' };
        log.dataset.ready = '1';
        if (switched) log.scrollTop = 0;
        return;
    }

    if (appendable) {
        let previousAuthor = messages[messagesSig.count - 1].fromUid
            ?? messages[messagesSig.count - 1].fromName ?? '';

        const html = messages.slice(messagesSig.count).map((message) => {
            const mine = Boolean(message.fromUid) && message.fromUid === myUid();
            const author = message.fromUid ?? message.fromName ?? '';
            const withName = !mine && author !== previousAuthor;
            previousAuthor = author;
            return messageRow(message, { mine, withName });
        }).join('');

        log.insertAdjacentHTML('beforeend', html);
    } else {
        // El nom dels altres només surt al primer missatge d'una tongada de
        // la mateixa persona; del meu compte no en surt mai res.
        let previousAuthor = null;
        log.innerHTML = messages.map((message) => {
            const mine = Boolean(message.fromUid) && message.fromUid === myUid();
            const author = message.fromUid ?? message.fromName ?? '';
            const withName = !mine && author !== previousAuthor;
            previousAuthor = author;
            return messageRow(message, { mine, withName });
        }).join('');
    }

    messagesSig = { channel: channelId, count: messages.length, last: lastKey };
    log.dataset.ready = '1';

    // Canviar de conversa comença a baix de tot, com un xat de debò.
    if (nearBottom || switched) log.scrollTop = log.scrollHeight;
}

/** Una fila del registre. El nom dels altres va a sobre de la bombolla
    (mai a dins), i només quan «withName» ho demana; la meva fila no
    porta capçalera. */
function messageRow(message, { mine, withName }) {
    const name = message.fromName ?? 'Jugador';

    const head = mine ? '' : `
                <div class="soc-msg-head">
                    ${withName ? `<span class="soc-msg-name">${esc(name)}</span>` : ''}
                    <span class="soc-msg-time">${timeAgo(message.at)}</span>
                </div>`;

    return `
        <div class="soc-msg ${mine ? 'is-me' : ''}">
            <span class="soc-avatar soc-avatar-mini ${mine ? 'soc-avatar-online' : 'soc-avatar-offline'}">
                ${avatarMarkup({ name, icon: message.fromIcon, photo: '' })}
            </span>
            <div class="soc-msg-body">${head}
                <div class="soc-msg-bubble">
                    <p class="soc-msg-text">${esc(message.text ?? '')}</p>
                </div>
            </div>
        </div>
    `;
}
