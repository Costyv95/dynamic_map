import { icon } from '../../shared/Icons.js';
import { menuItems } from './MenuItems.js';

/**
 * The one menu of the map, last in the top row: everything a person needs
 * seldom. What is in it is MenuItems.js; this draws the three kinds of item and
 * opens and closes it.
 *
 *   { icon, label, run, failed }   a row to tap; closes the menu, or shows `failed` when run() throws
 *   { label, options: [{ label, on, pick }] }   one of a few; the menu stays open
 *   { readings: [{ label, value, run }] }   values that did not fit in the top row
 */
export function buildMenu(host) {
    const btn = document.createElement('button');
    btn.className = 'dm-tool dm-menu-btn';
    btn.innerHTML = icon('menu');
    btn.title = 'More';
    btn.setAttribute('aria-label', 'More');
    btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('click', () => (host._menu ? closeMenu(host) : openMenu(host, btn)));
    host.frame.tools.appendChild(btn);
    closeMenu(host);
}

export function closeMenu(host) {
    if (!host._menu) return;
    const { el, scrim, btn, stop } = host._menu;
    host._menu = null;
    stop.abort();
    el.remove();
    scrim.remove();
    btn.setAttribute('aria-expanded', 'false');
}

/** Draw an open menu again: something in it changed. */
export function refreshMenu(host) {
    if (host._menu) host._menu.el.replaceChildren(head(host), ...menuItems(host).map(item => draw(host, item)));
}

function openMenu(host, btn) {
    const el = document.createElement('div'), scrim = document.createElement('div'), stop = new AbortController();
    scrim.className = 'dm-menu-scrim';   // phones only: takes the tap that closes the sheet, so it does not also land on the map
    scrim.addEventListener('click', () => closeMenu(host));
    el.className = 'dm-menu';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'More');
    host._menu = { el, scrim, btn, stop };
    refreshMenu(host);
    host.renderRoot.append(scrim, el);
    btn.setAttribute('aria-expanded', 'true');
    const away = (e) => { if (!e.composedPath().some(n => n === el || n === scrim || n === btn)) closeMenu(host); };
    document.addEventListener('pointerdown', away, { signal: stop.signal });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(host); btn.focus(); } }, { signal: stop.signal });
    el.querySelector('.dm-menu-row, .dm-seg-btn')?.focus({ preventScroll: true });
}

/** The sheet's title line on a phone; the drop-down on wide cards goes without (ChromeStyles.js). */
function head(host) {
    const line = document.createElement('div'), title = document.createElement('span');
    const close = button('dm-tool', () => { const { btn } = host._menu; closeMenu(host); btn.focus(); });
    line.className = 'dm-menu-head';
    title.textContent = 'Map';
    close.innerHTML = icon('close');
    close.setAttribute('aria-label', 'Close');
    line.append(title, close);
    return line;
}

function draw(host, item) {
    if (item.options) return choice(host, item);
    if (item.readings) return readings(host, item);
    return action(host, item);
}

function button(className, run) {
    const btn = document.createElement('button');
    btn.className = className;
    btn.addEventListener('click', run);
    return btn;
}

function action(host, item) {
    const row = button('dm-menu-row', async () => {
        row.disabled = true;
        try {
            await item.run();
            closeMenu(host);
        } catch (error) {
            console.error(error);
            row.lastChild.textContent = item.failed || 'That did not work. Tap to try again.';
            row.classList.add('dm-failed');
        } finally { row.disabled = false; }
    });
    row.innerHTML = `${icon(item.icon)}<span></span>`;
    row.lastChild.textContent = item.label;
    return row;
}

function choice(host, item) {
    const box = document.createElement('div'), label = document.createElement('span'), group = document.createElement('div');
    box.className = 'dm-menu-choice';
    label.textContent = item.label;
    group.className = 'dm-seg';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', item.label);
    group.append(...item.options.map(option => {
        const btn = button('dm-seg-btn', () => { option.pick(); refreshMenu(host); });
        btn.textContent = option.label;
        btn.setAttribute('aria-pressed', String(!!option.on));
        return btn;
    }));
    box.append(label, group);
    return box;
}

function readings(host, item) {
    const box = document.createElement('div');
    box.className = 'dm-menu-readings';
    box.append(Object.assign(document.createElement('span'), { textContent: 'Outside' }), ...item.readings.map(reading => {
        const row = button('dm-menu-row', () => { closeMenu(host); reading.run(); });
        row.append(...[reading.label, reading.value].map(text => Object.assign(document.createElement('span'), { textContent: text })));
        return row;
    }));
    return box;
}
