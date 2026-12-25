import { choresState, levelColor } from './Chores.js';
import { buildWhoToggle, updateWhoToggle } from './ChoreWho.js';
import { buildChoreObjects, updateChoreObjects } from './ChoreObjects.js';
import { floorChoresChip } from './FloorChores.js';
import { lateCount, soonCount, openLateChores } from './LateChores.js';
import { addAction } from '../chrome/Frame.js';

/**
 * What Chores mode adds beside the rooms' colours and badges (modes/MapModes.js):
 * a freshness mark on every chore's furniture (ChoreObjects.js) and, in the
 * foot, the legend ("N late" lists them house-wide, LateChores.js) and "who's
 * doing it" (ChoreWho.js). A room tap lists its chores, docked on the left.
 */
export function buildChoresMode(host) {
    host.choresLegend = null;
    host.choresWho = null;
    host.choreObjects = null;
    host._floorChoresOpen = false;
    host._floorChoresShown = false;
    host._lateChoresOpen = false;
    host._lateChoresShown = false;
    if (host.config.chores === false) return;
    const legend = document.createElement('div');
    legend.className = 'dm-chores-legend';
    addAction(host, 'chores', legend);
    host.choresLegend = legend;
    buildWhoToggle(host);
    buildChoreObjects(host);
}

export function updateChoresMode(host, hass) {
    updateLegend(host, choresState(host, hass), hass);
    updateWhoToggle(host, hass);
    updateChoreObjects(host, hass);
}

function updateLegend(host, st, hass) {
    const el = host.choresLegend;
    if (!el) return;
    const a = st && st.attributes ? st.attributes : {};
    const late = st ? lateCount(host, hass) : 0;
    const counted = st ? soonCount(host, hass) : null;
    const soon = counted !== null ? counted : Number(a.due) || 0;
    const items = [];
    if (late) items.push(['overdue', `${late} late`]);
    if (soon) items.push(['due', counted !== null ? `${soon} soon` : `${soon} due today`]);
    if (!items.length && st) items.push(['calm', 'All done']);
    const floor = floorChoresChip(host, hass);
    el.hidden = host.mapMode !== 'chores' || !items.length;
    el.replaceChildren(...items.map(([level, text]) => {
        const s = document.createElement(level === 'overdue' ? 'button' : 'span');
        s.className = 'dm-cl-item';
        s.innerHTML = '<span class="dm-cl-dot"></span><span></span>';
        s.firstChild.style.background = levelColor(level);
        s.lastChild.textContent = text;
        if (level === 'overdue') {   // the late list, house-wide
            s.classList.add('dm-cl-floor', 'dm-cl-late');
            s.title = 'All late chores';
            s.addEventListener('click', (e) => { e.stopPropagation(); openLateChores(host); });
        }
        return s;
    }), ...(floor ? [floor] : []));
}
