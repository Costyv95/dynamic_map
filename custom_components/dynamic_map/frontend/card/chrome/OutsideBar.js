/**
 * The weather and what else is measured outside, in the top row. Items come
 * from the house's outside.json (managed in the editor). A row too short for all
 * of them shows the first ones; the menu lists the rest (MenuItems.js).
 */

/** HA's weather conditions in words: `partlycloudy` would otherwise read as one word. */
export const WEATHER_WORDS = {
    'clear-night': 'Clear', 'cloudy': 'Cloudy', 'fog': 'Fog', 'hail': 'Hail',
    'lightning': 'Storm', 'lightning-rainy': 'Storm', 'partlycloudy': 'Partly cloudy',
    'pouring': 'Pouring', 'rainy': 'Rain', 'snowy': 'Snow', 'snowy-rainy': 'Sleet',
    'sunny': 'Sunny', 'windy': 'Windy', 'windy-variant': 'Windy', 'exceptional': 'Warning'
};
const words = (state) => WEATHER_WORDS[state] || String(state).replace(/[-_]/g, ' ');

const isDead = (st) => !st || st.state === 'unavailable' || st.state === 'unknown';
const isWeather = (item) => !item.attribute && /^weather\./.test(item.entity_id || '');

/** One item as { value, label, icon, dead }. The icon stands in for a name the item does not have. */
export function outsideItemView(item, st) {
    const view = { value: '—', label: item.name || '', icon: item.icon || '', dead: isDead(st) };
    if (!view.dead && isWeather(item)) {
        const temp = st.attributes.temperature, known = temp !== undefined && temp !== null;
        view.value = known ? `${temp}°` : words(st.state);
        if (known && !view.label) view.label = words(st.state);
    } else if (!view.dead) {
        view.value = reading(item, st);
    }
    if (view.label) view.icon = '';
    return view;
}

function reading(item, st) {
    const raw = item.attribute ? st.attributes[item.attribute] : st.state;
    if (raw === undefined || raw === null || raw === '') return '—';
    const num = Number(raw);
    if (!Number.isFinite(num)) return words(raw);
    const unit = item.unit !== undefined ? item.unit : (st.attributes.unit_of_measurement || '');
    return `${Math.round(num * 10) / 10}${unit && !unit.startsWith('°') ? ' ' : ''}${unit}`;
}

const moreInfo = (host, item) => item.entity_id && host.dispatchEvent(new CustomEvent('hass-more-info', {
    detail: { entityId: item.entity_id }, bubbles: true, composed: true
}));

export function buildOutsideBar(host) {
    host.outsideBar = null;
    const items = host.config.outside_bar === false ? [] : host.outsideItems || [];
    if (!items.length) return;
    const bar = document.createElement('div');
    bar.className = 'dm-outside-bar';
    bar.append(...items.map(item => {
        const el = document.createElement('button');
        el.className = `dm-outside-item${isWeather(item) ? ' dm-weather' : ''}`;
        el.innerHTML = '<span class="dm-oi-icon"></span><span class="dm-oi-text"></span><span class="dm-outside-label"></span>';
        el.addEventListener('click', () => moreInfo(host, item));
        return el;
    }));
    host.frame.outside.appendChild(bar);
    host.outsideBar = bar;
    if (host._hass) updateOutsideBar(host, host._hass);
}

const stateOf = (hass, item) => (item.entity_id && hass ? hass.states[item.entity_id] : null);

export function updateOutsideBar(host, hass) {
    if (!host.outsideBar) return;
    host.outsideItems.forEach((item, i) => {
        const el = host.outsideBar.children[i], view = outsideItemView(item, stateOf(hass, item));
        el.classList.toggle('dm-unavailable', view.dead);
        [view.icon, view.value, view.label].forEach((text, k) => {
            el.children[k].textContent = text;
            el.children[k].hidden = !text;
        });
        el.setAttribute('aria-label', [view.label || item.entity_id, view.value].join(' '));
    });
}

/** The items the row has no space for (they wrap onto a line that is cut off), as menu readings. */
export function hiddenReadings(host) {
    if (!host.outsideBar) return [];
    const els = [...host.outsideBar.children], line = els[0].offsetTop;
    return host.outsideItems.filter((item, i) => els[i].offsetTop > line).map(item => {
        const view = outsideItemView(item, stateOf(host._hass, item));
        return { label: view.label || view.icon || item.entity_id, value: view.value, run: () => moreInfo(host, item) };
    });
}
