import { LOOKS, chooseLook } from '../core/Looks.js';

/** The button that draws the map in the next look; this screen keeps the choice (core/Looks.js). */
const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18v14H3zM3 12h7M14 12h7M12 5v4M12 15v4"/></svg>';

export function buildLookSwitch(host) {
    if (!host.topLeftUI) return;
    const next = LOOKS[(LOOKS.findIndex(l => l === host.look) + 1) % LOOKS.length];
    const btn = document.createElement('button');
    btn.className = 'dm-icon-btn dm-look-btn';
    btn.innerHTML = ICON;
    btn.title = `Draw the map as: ${next.label}`;
    btn.setAttribute('aria-label', btn.title);
    btn.addEventListener('click', (e) => { e.stopPropagation(); chooseLook(host, next.id); });
    host.topLeftUI.appendChild(btn);
}
