/**
 * The floors, first in the top row. A floor without a name of its own is
 * "Floor 2" while it is the one shown and "2" otherwise, and always "2" on a
 * narrow card (ChromeStyles.js hides the word).
 */
function write(host, btn) {
    const label = host.floorLabel(btn.dataset.floor), number = /^(Floor )(.+)$/.exec(label);
    btn.replaceChildren(number ? number[2] : label);
    if (number) btn.prepend(Object.assign(document.createElement('span'), { className: 'dm-floor-word', textContent: number[1] }));
    btn.setAttribute('aria-label', label);
}

export function buildFloorTabs(host) {
    const floors = host.config.floors || [];
    if (floors.length < 2) return;
    const group = document.createElement('div');
    group.className = 'dm-seg dm-floors';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Floor');
    group.append(...floors.map(floor => {
        const btn = document.createElement('button');
        btn.className = 'dm-seg-btn';
        btn.dataset.floor = String(floor);
        btn.setAttribute('aria-pressed', String(floor == host.activeFloor));
        write(host, btn);
        btn.addEventListener('click', () => {
            if (host.activeFloor == floor) return;
            host.activeFloor = floor;
            host.loadData();
        });
        return btn;
    }));
    host.frame.floors.appendChild(group);
}

/** The names given in the editor; the tabs take them when they arrive. */
export async function loadFloorNames(host, hass) {
    try {
        const data = await hass.callApi('GET', 'dynamic_map/floors');
        if (!(data && data.names)) return;
        host._floorNames = data.names;
        if (host.frame) host.frame.floors.querySelectorAll('[data-floor]').forEach(btn => write(host, btn));
    } catch (e) { /* names are optional */ }
}
