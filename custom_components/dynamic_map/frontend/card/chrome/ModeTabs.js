import { icon } from '../../shared/Icons.js';
import { MODES, setMapMode } from '../modes/MapModes.js';

/** Lights | Climate | Chores at the foot. `mode_toggle: false` leaves them out, for a host that calls setMapMode itself. */
export function buildModeTabs(host) {
    host.modeTabs = null;
    if (host.config.mode_toggle === false) return;
    const group = document.createElement('div');
    group.className = 'dm-seg dm-modes';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'What the map shows');
    group.append(...MODES.map(mode => {
        const btn = document.createElement('button');
        btn.className = 'dm-seg-btn';
        btn.dataset.tab = mode.id;
        btn.innerHTML = `${icon(mode.icon)}<span>${mode.label}<b class="dm-count"></b></span>`;
        btn.addEventListener('click', () => setMapMode(host, mode.id));
        return btn;
    }));
    host.frame.modes.appendChild(group);
    host.modeTabs = group;
    updateModeTabs(host, host._hass);
}

/** A mode the house has nothing for is not offered; one alone is no choice. */
export function updateModeTabs(host, hass) {
    if (!host.modeTabs) return;
    let shown = 0;
    MODES.forEach((mode, i) => {
        const btn = host.modeTabs.children[i], here = host.mapMode === mode.id;
        btn.hidden = !here && !!mode.offered && !mode.offered(host, hass);
        if (!btn.hidden) shown++;
        btn.setAttribute('aria-pressed', String(here));
        const n = mode.count ? mode.count(host, hass) : 0;
        btn.querySelector('.dm-count').textContent = n > 0 ? ` ${n}` : '';
    });
    host.modeTabs.hidden = shown < 2;
}
