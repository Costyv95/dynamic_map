/**
 * ✎ next to the floor chips, only where the host can open the editor: the host
 * sets `card.onEdit` to a function (the house app's page, Portal) or to null.
 */
const PENCIL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/></svg>';

export function buildEditButton(host) {
    host.topLeftUI?.querySelector('.dm-edit-btn')?.remove();
    if (!host.topLeftUI || !host._onEdit) return;
    const btn = document.createElement('button');
    btn.className = 'dm-icon-btn dm-edit-btn';
    btn.title = 'Edit the map';
    btn.setAttribute('aria-label', 'Edit the map');
    btn.innerHTML = PENCIL;
    btn.addEventListener('click', (e) => { e.stopPropagation(); host._onEdit?.(host.activeFloor); });
    host.topLeftUI.appendChild(btn);
}
