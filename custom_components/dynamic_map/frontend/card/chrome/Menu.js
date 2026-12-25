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
    const { el, btn, stop } = host._menu;
    host._menu = null;
    stop.abort();
    el.remove();
    btn.setAttribute('aria-expanded', 'false');
}

/** Draw an open menu again: something in it changed. */
export function refreshMenu(host) {
    if (host._menu) host._menu.el.replaceChildren(...menuItems(host).map(item => draw(host, item)));
}

function openMenu(host, btn) {
    const el = document.createElement('div'), stop = new AbortController();
    el.className = 'dm-menu';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'More');
    host._menu = { el, btn, stop };
    refreshMenu(host);
    host.renderRoot.appendChild(el);
    btn.setAttribute('aria-expanded', 'true');
    const away = (e) => { if (!e.composedPath().some(n => n === el || n === btn)) closeMenu(host); };
    document.addEventListener('pointerdown', away, { signal: stop.signal });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(host); btn.focus(); } }, { signal: stop.signal });
    el.querySelector('button')?.focus({ preventScroll: true });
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
    box.append(...item.readings.map(reading => {
        const row = button('dm-menu-row', () => { closeMenu(host); reading.run(); });
        row.append(...[reading.label, reading.value].map(text => Object.assign(document.createElement('span'), { textContent: text })));
        return row;
    }));
    return box;
}
