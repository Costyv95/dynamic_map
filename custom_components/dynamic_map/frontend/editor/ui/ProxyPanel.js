import { el, button, iconButton } from './dom.js';

/**
 * Proxies layer inspector: every Bluetooth proxy Bermuda knows, with
 * Place / Move / Remove for this floor (stored as config.ble_proxies).
 */
export function renderProxyPanel(ctx) {
    const { state, app } = ctx;
    const arm = (p) => { state.placingProxy = { id: p.id, name: p.name }; state.selectedProxyId = p.id; ctx.select(); };
    const remove = (p) => { if (state.removeProxy(p.id)) { state.saveState(); ctx.select(); } };
    const ids = new Set(state.knownProxies.map(p => p.id));
    // Placed here but no longer reported by Bermuda (renamed, removed): still listed so it can be removed.
    const rows = [...state.knownProxies, ...state.proxies.filter(p => !ids.has(p.id)).map(p => ({ ...p, gone: true }))];

    const items = rows.map(p => {
        const placed = state.proxies.find(q => q.id === p.id);
        const placing = state.placingProxy && state.placingProxy.id === p.id;
        const status = p.gone ? 'not in Bermuda' : (p.online === false ? 'offline' : (placed ? 'placed' : 'not placed'));
        return el(`div.dm-list-item${p.id === state.selectedProxyId ? '.active' : ''}`, {},
            el('span.dm-swatch-dot', { style: { background: p.gone || p.online === false ? '#94a3b8' : '#7c3aed' } }),
            el('span', { title: p.id }, p.name || p.id, el('span.dm-hint', {}, status)),
            p.gone || placing ? null : button(placed ? 'Move' : 'Place', () => arm(p)),
            placed ? iconButton('trash', `Take ${p.name || p.id} off this floor`, () => remove(p)) : null);
    });

    return [
        el('p.dm-hint', {}, 'Drag each one to where it is plugged in. A faded one is not placed yet; it shows in the middle of its room. The house uses these places to tell who is in which room.'),
        items.length ? el('div.dm-list', {}, items) : el('div.dm-empty', {}, 'No proxies found. One is listed once it hears a tracked phone.'),
        button('Look for proxies again', () => app.loadProxies(), { icon: 'turn' })
    ];
}
