import { el, clear, iconButton } from './dom.js';

/**
 * Modal dialogs and toasts that work inside the Companion app webview
 * (where window.prompt/confirm are unreliable). One overlay element is
 * reused; `open()` returns a promise resolved with the chosen button.
 */
let host = null;
let uiRoot = null;
let toastEl = null;

/** Where dialogs, menus and toasts mount (the app root, so shadow-DOM styles apply). */
export function setUiRoot(root) { uiRoot = root; host = null; toastEl = null; }
export function getUiRoot() { return uiRoot || document.body; }

function ensureHost() {
    if (host && host.isConnected) return host;
    host = el('div.dm-dialog-host', { hidden: true });
    getUiRoot().appendChild(host);
    return host;
}

/**
 * open({ title, body, buttons: [{label, value, primary, danger}], width })
 * Resolves with the button value ('cancel' on backdrop/Escape).
 */
export function openDialog({ title, body, buttons, width = 460 }) {
    const root = ensureHost(), before = root.getRootNode().activeElement;
    clear(root);
    root.hidden = false;
    return new Promise((resolve) => {
        const close = (v) => { root.hidden = true; clear(root); document.removeEventListener('keydown', onKey); before?.focus?.({ preventScroll: true }); resolve(v); };
        const onKey = (e) => { if (e.key === 'Escape') close('cancel'); else if (e.key === 'Tab') keepInside(card, e); };
        document.addEventListener('keydown', onKey);
        const btns = (buttons || [{ label: 'OK', value: 'ok', primary: true }]).map(b =>
            el(`button${b.primary ? '.primary' : ''}${b.danger ? '.danger' : ''}`, { type: 'button', onClick: () => close(b.value) }, b.label));
        const card = el('div.dm-dialog', { style: { width: `min(${width}px, 94vw)` }, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabIndex: -1 },
            el('div.dm-dialog-head', {}, el('h3', {}, title), iconButton('close', 'Close', () => close('cancel'))),
            el('div.dm-dialog-body', {}, body),
            el('div.dm-dialog-foot', {}, btns));
        root.appendChild(el('div.dm-backdrop', { onClick: () => close('cancel') }));
        root.appendChild(card);
        // A finger's screen has no keyboard until a field is tapped: it would cover the dialog.
        const first = !window.matchMedia?.('(pointer: coarse)').matches && card.querySelector('input, select, textarea, button.primary');
        setTimeout(() => (first || card).focus({ preventScroll: true }), 0);
    });
}

/** Tab goes round in the open dialog. */
function keepInside(card, e) {
    const all = [...card.querySelectorAll('button, input, select, textarea')].filter(n => !n.disabled && n.offsetParent), at = card.getRootNode().activeElement;
    const edge = e.shiftKey ? all[0] : all[all.length - 1];
    if (!all.length || (at !== edge && card.contains(at))) return;
    e.preventDefault();
    (e.shiftKey ? all[all.length - 1] : all[0]).focus();
}

export async function confirmDialog(title, message, { okLabel = 'OK', danger = false } = {}) {
    const v = await openDialog({
        title, body: el('p', {}, message),
        buttons: [{ label: 'Cancel', value: 'cancel' }, { label: okLabel, value: 'ok', primary: !danger, danger }]
    });
    return v === 'ok';
}

export async function promptDialog(title, message, { value = '', placeholder = '', type = 'text', okLabel = 'OK' } = {}) {
    const input = el('input', { type, placeholder });
    input.value = value;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.closest('.dm-dialog').querySelector('button.primary').click(); });
    const v = await openDialog({
        title, body: [message ? el('p', {}, message) : null, input],
        buttons: [{ label: 'Cancel', value: 'cancel' }, { label: okLabel, value: 'ok', primary: true }]
    });
    return v === 'ok' ? input.value : null;
}

export function alertDialog(title, message) {
    return openDialog({ title, body: el('p', {}, message) });
}

let toastTimer = null;

/** Short status message. kind: 'ok' | 'error' | 'info'; `action` { label, run } is a button in it. */
export function toast(message, kind = 'info', ms = 2600, action = null) {
    if (!toastEl || !toastEl.isConnected) {
        toastEl = el('div.dm-toast', { role: 'status' });
        getUiRoot().appendChild(toastEl);
    }
    const shown = toastEl;   // the editor may be gone, and its element with it, before the time is up
    shown.replaceChildren(message, ...(action ? [el('button', { type: 'button', onClick: () => { shown.classList.remove('dm-visible'); action.run(); } }, action.label)] : []));
    shown.className = `dm-toast dm-toast-${kind} dm-visible`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => shown.classList.remove('dm-visible'), ms);
}
