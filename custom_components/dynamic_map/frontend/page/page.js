import { connectHass, dashboardCard, signedOut } from './hass.js';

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

/** The map follows the house; Edit in its menu opens the editor in the map's place. */
function showHass(hass) {
    card.hass = hass;
    card.scanPage = '/scan';
    card.editorUrl = `${location.origin}/app/dynamic-map-panel.js${version}`;
}

async function start() {
    say('Opening the house…');
    try {
        if (await signedOut()) return say('Your sign-in ended.', true);   // reloading goes by Yale
        const connection = await connectHass((next) => {
            hass = next;
            if (card) showHass(next);
        });
        connection.addEventListener('disconnected', async () => {
            say('Lost the house. Reconnecting…');
            if (await signedOut()) say('Your sign-in ended.', true);
        });
        connection.addEventListener('ready', () => say(''));
        connection.addEventListener('reconnect-error', () => say('Home Assistant refused the house app.', true));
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
        say('Home Assistant is not answering, so the map cannot open yet.', true);
    }
}

$('retry').addEventListener('click', () => location.reload());
start();
