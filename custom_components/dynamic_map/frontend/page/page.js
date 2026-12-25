import { connectHass, dashboardCard, needsSignIn, signIn } from './hass.js';

/**
 * The house app's own page: the map, and the editor for whoever may save. The
 * card (custom-svg-map.js) is on the page; the editor's file loads on Edit.
 */
const HA_HOME = 'http://ha.home.lan';   // Home Assistant's own page, for an entity's details
const version = new URL(import.meta.url).search;
const $ = (id) => document.getElementById(id);
let mayEdit = false;
let hass = null, card = null, editor = null, opening = false;

function say(text, retry) {
    $('message').hidden = !text;
    $('message-text').textContent = text || '';
    $('retry').hidden = !retry;
}

function showEditor(on) {
    $('map').hidden = on;
    $('editor').hidden = !on;
}

/** The map follows the house; whoever may save gets its edit button. */
function showHass(next) {
    card.hass = next;
    const may = !!next.user?.is_admin;
    if (may !== mayEdit) { mayEdit = may; card.onEdit = may ? openEditor : null; }
}

async function openEditor(floor) {
    if (opening || editor) return;
    opening = true;
    try {
        await import(/* its own file, only now */ `${location.origin}/app/dynamic-map-panel.js${version}`);
        editor = document.createElement('dynamic-map-panel');
        editor.hass = hass;
        editor.floor = floor;
        editor.narrow = matchMedia('(max-width: 870px)').matches;
        editor.addEventListener('hass-toggle-menu', closeEditor);   // its menu button leads back here
        $('editor').replaceChildren(editor);
        showEditor(true);
    } catch (error) {
        console.error(error);
        say('The editor did not load. Check the connection and try again.', true);
    } finally { opening = false; }
}

function closeEditor() {
    if (editor?.app?.dirty?.dirty && !confirm('Leave without saving? Your changes stay on this device as a draft.')) return;
    editor?.remove();
    editor = null;
    showEditor(false);
}

async function start() {
    say('Opening the house…');
    try {
        const auth = await signIn();
        const connection = await connectHass(auth, (next) => {
            hass = next;
            if (card) showHass(next);
            if (editor) editor.hass = next;
        });
        connection.addEventListener('disconnected', () => say('Lost the house. Reconnecting…'));
        connection.addEventListener('ready', () => say(''));
        connection.addEventListener('reconnect-error', () => { say('Your sign-in ended.', true); });
        await customElements.whenDefined('custom-svg-map');
        card = document.createElement('custom-svg-map');
        card.setConfig({ ...await dashboardCard(connection), type: 'custom:custom-svg-map' });
        if (hass) showHass(hass);
        card.addEventListener('hass-more-info', (e) => {
            const id = e.detail?.entityId;
            if (id) open(`${HA_HOME}/?more-info-entity-id=${encodeURIComponent(id)}`, '_blank', 'noopener');
        });
        $('map').replaceChildren(card);
        showEditor(false);
        say('');
    } catch (error) {
        console.error(error);
        say(needsSignIn(error) ? 'Your sign-in ended.' : 'Home Assistant is not answering, so the map cannot open yet.', true);
    }
}

$('retry').addEventListener('click', () => location.reload());
start();
