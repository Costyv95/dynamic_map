/**
 * ✎ next to the floor chips, and the editor it opens in the card's place. The
 * host sets `card.editorUrl` to the editor's file (dynamic-map-panel.js) for a
 * person who may edit, null otherwise; the file loads at the first tap. The card
 * fires `dm-editing` ({open}) as the editor opens and closes, for a host that asks
 * for the right to edit, or reads more, only then.
 */
const PENCIL = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/></svg>';
const NARROW_PX = 870;

export function buildEditButton(host) {
    host.topLeftUI?.querySelector('.dm-edit-btn')?.remove();
    if (!host.topLeftUI || !host._editorUrl) return;
    const btn = document.createElement('button');
    btn.className = 'dm-icon-btn dm-edit-btn';
    btn.innerHTML = PENCIL;
    label(btn, 'Edit the map');
    btn.addEventListener('click', (e) => { e.stopPropagation(); void openEditor(host, btn); });
    host.topLeftUI.appendChild(btn);
}

const tell = (host, open) => host.dispatchEvent(new CustomEvent('dm-editing', { detail: { open } }));

function label(btn, text) { btn.title = text; btn.setAttribute('aria-label', text); }

async function openEditor(host, btn) {
    if (host._editor || btn.disabled) return;
    btn.disabled = true;
    try {
        await import(/* @vite-ignore */ host._editorUrl);
        const editor = document.createElement('dynamic-map-panel');
        editor.className = host.className;   // a host's theme rule for the card is the editor's too
        editor.hosted = true;
        editor.floor = host.activeFloor;
        editor.narrow = host.clientWidth < NARROW_PX;
        editor.hass = host._hass;
        editor.addEventListener('dm-close', () => closeEditor(host));
        host._editor = editor;
        host.after(editor);
        host.style.display = 'none';
        tell(host, true);
        label(btn, 'Edit the map');
    } catch (error) {
        console.error(error);
        label(btn, 'The editor did not load. Tap to try again.');
        btn.classList.add('dm-failed');
        return;
    } finally { btn.disabled = false; }
    btn.classList.remove('dm-failed');
}

/** The map again; also when the card leaves the page. */
export function closeEditor(host) {
    if (!host._editor) return;
    host._editor.remove();
    host._editor = null;
    host.style.display = '';
    tell(host, false);
}
