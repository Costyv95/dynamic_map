/**
 * The editor in the card's place. The host sets `card.editorUrl` to the
 * editor's file (dynamic-map-panel.js) for a person who may edit, null
 * otherwise; the menu then offers it (chrome/MenuItems.js) and the file loads at
 * the first tap. The card fires `dm-editing` ({open}) as the editor opens and
 * closes, for a host that asks for the right to edit, or reads more, only then.
 * A host whose device can film in 3D sets `card.scan` (editor/ui/ScanDialog.js); one that cannot, but has a page
 * that says how to, sets `card.scanPage` to its address. Either puts Scan in the menu.
 */
const NARROW_PX = 870;

export const canEdit = (host) => !!host._editorUrl;
export const canScan = (host) => canEdit(host) && !!(host.scan || host.scanPage);

const tell = (host, open) => host.dispatchEvent(new CustomEvent('dm-editing', { detail: { open } }));

/** Rejects when the editor's file does not load. */
export async function openEditor(host, { scanning = false } = {}) {
    if (host._editor || host._editorLoading) return;
    host._editorLoading = true;
    try {
        await import(/* @vite-ignore */ host._editorUrl);
    } finally { host._editorLoading = false; }
    const editor = document.createElement('dynamic-map-panel');
    editor.className = host.className;   // a host's theme rule for the card is the editor's too
    editor.hosted = true;
    editor.floor = host.activeFloor;
    editor.narrow = host.clientWidth < NARROW_PX;
    editor.hass = host._hass;
    editor.scan = host.scan;
    editor.scanning = scanning;
    editor.addEventListener('dm-close', () => closeEditor(host));
    host._editor = editor;
    host.after(editor);
    host.style.display = 'none';
    tell(host, true);
}

/** Filming here, or the page that says where: the editor shows only while its scan dialog is open. */
export async function openScan(host) {
    if (host.scan) return openEditor(host, { scanning: true });
    location.assign(host.scanPage);
}

/** The map again; also when the card leaves the page. */
export function closeEditor(host) {
    if (!host._editor) return;
    host._editor.remove();
    host._editor = null;
    host.style.display = '';
    tell(host, false);
}
