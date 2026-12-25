import { connectHass, dashboardCard, needsSignIn, signIn } from './hass.js';

/**
 * The house app's own page: the map, and the editor for whoever may save. The
 * card (custom-svg-map.js) is on the page; it loads the editor's file on Edit.
 */
const HA_HOME = 'http://ha.home.lan';   // Home Assistant's own page, for an entity's details
const version = new URL(import.meta.url).search;
const $ = (id) => document.getElementById(id);
let hass = null, card = null;

function say(text, retry) {
    $('message').hidden = !text;
    $('message-text').textContent = text || '';
    $('retry').hidden = !retry;
}

/** The map follows the house; whoever may save gets the pencil, which opens the editor in the map's place. */
function showHass(hass) {
    card.hass = hass;
    card.editorUrl = hass.user?.is_admin ? `${location.origin}/app/dynamic-map-panel.js${version}` : null;
}

async function start() {
    say('Opening the house…');
    try {
        const auth = await signIn();
        const connection = await connectHass(auth, (next) => {
            hass = next;
            if (card) showHass(next);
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
        say('');
    } catch (error) {
        console.error(error);
        say(needsSignIn(error) ? 'Your sign-in ended.' : 'Home Assistant is not answering, so the map cannot open yet.', true);
    }
}

$('retry').addEventListener('click', () => location.reload());
start();
