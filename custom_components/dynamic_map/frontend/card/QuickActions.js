/**
 * Quick-action chips at the bottom of the card, from the card config:
 *
 *   quick_actions:
 *     - name: All off
 *       icon: 🌙
 *       service: light.turn_off
 *       data: { entity_id: all }
 *       confirm: true          # two taps
 *     - entity: switch.garden  # shorthand: toggle, chip lit while on
 *       name: Garden
 *
 * A built-in "All lights off · N" chip (two taps) leads the row while any
 * light is on; `lights_off_button: false` removes it. While the Guest mode dial is On it skips
 * the lights that dial holds (see GUEST_DIAL).
 */

const CONFIRM_MS = 4000;

/**
 * Built-in chip: switch off every light that is on (two taps). Off with `lights_off_button: false`.
 * It names those lights rather than sending `entity_id: all`: Portal's hass passes entity targets
 * only, and refused "all" (#1369). The chip then switches off exactly the lights it counts.
 */
const LIGHTS_OFF = { builtin: 'lights_off', name: 'All lights off', icon: '🌙', call: { domain: 'light', service: 'turn_off', data: {} }, entity: null, confirm: true };

/**
 * Guest mode (ha_agent guest_mode.yaml): while this dial is On, the ids in its `guest_entities`
 * attribute belong to a guest's room, and house-wide moves leave them alone. The chip neither
 * counts nor switches them off; tapping them on the map still works.
 */
export const GUEST_DIAL = 'input_select.guest_mode';

/** The ids Guest mode holds right now (empty unless the dial is On). */
export function guestHeld(hass) {
    const dial = hass && hass.states ? hass.states[GUEST_DIAL] : null;
    const ids = dial && dial.state === 'On' && dial.attributes ? dial.attributes.guest_entities : null;
    return new Set(Array.isArray(ids) ? ids : []);
}

/** The lights that are on right now, minus those Guest mode holds. */
export function lightsOn(hass) {
    if (!hass || !hass.states) return [];
    const held = guestHeld(hass);
    return Object.keys(hass.states).filter(id => id.startsWith('light.') && hass.states[id].state === 'on' && !held.has(id));
}

/** How many lights are on right now. */
export function lightsOnCount(hass) {
    return lightsOn(hass).length;
}

/** Normalise one config entry into { name, icon, call, entity, confirm }. */
export function normalizeAction(a) {
    if (!a || typeof a !== 'object') return null;
    let call = null;
    if (a.service && typeof a.service === 'string' && a.service.includes('.')) {
        const [domain, service] = a.service.split('.', 2);
        call = { domain, service, data: { ...(a.data || {}) } };
    } else if (a.entity) {
        call = { domain: a.entity.split('.')[0], service: 'toggle', data: { entity_id: a.entity } };
    }
    if (!call) return null;
    const entity = a.entity || (typeof call.data.entity_id === 'string' && call.data.entity_id !== 'all' ? call.data.entity_id : null);
    return { name: a.name || (entity ? entity.split('.')[1].replace(/_/g, ' ') : a.service), icon: a.icon || '', call, entity, confirm: !!a.confirm };
}

export function buildQuickActions(host) {
    host.quickActions = null;
    // Card YAML first, then the global quick_actions.json managed in the editor.
    const raw = [...(Array.isArray(host.config.quick_actions) ? host.config.quick_actions : []), ...(Array.isArray(host.quickActionItems) ? host.quickActionItems : [])];
    const items = raw.map(normalizeAction).filter(Boolean);
    if (host.config.lights_off_button !== false) items.unshift({ ...LIGHTS_OFF });
    if (!items.length) return;
    const bar = document.createElement('div');
    bar.className = 'dm-quick-actions';
    bar.addEventListener('pointerdown', e => e.stopPropagation());
    host._quickEls = items.map(item => {
        const chip = document.createElement('button');
        chip.className = 'dm-quick-chip';
        chip.innerHTML = `<span class="dm-qc-icon"></span><span class="dm-qc-name"></span>`;
        chip.querySelector('.dm-qc-icon').textContent = item.icon;
        chip.querySelector('.dm-qc-icon').style.display = item.icon ? '' : 'none';
        chip.querySelector('.dm-qc-name').textContent = item.name;
        chip.title = item.name;
        let armed = null;
        chip.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!host._hass) return;
            if (item.confirm && !armed) {
                chip.classList.add('dm-armed');
                chip.querySelector('.dm-qc-name').textContent = 'Tap again';
                armed = setTimeout(() => { armed = null; chip.classList.remove('dm-armed'); chip.querySelector('.dm-qc-name').textContent = item.name; }, CONFIRM_MS);
                return;
            }
            if (armed) { clearTimeout(armed); armed = null; chip.classList.remove('dm-armed'); chip.querySelector('.dm-qc-name').textContent = item.name; }
            if (item.builtin === 'lights_off') {
                const ids = lightsOn(host._hass);
                if (ids.length) host._hass.callService('light', 'turn_off', { entity_id: ids });
            } else {
                host._hass.callService(item.call.domain, item.call.service, item.call.data);
            }
            chip.classList.add('dm-fired');
            setTimeout(() => chip.classList.remove('dm-fired'), 350);
        });
        bar.appendChild(chip);
        return { chip, item };
    });
    host.renderRoot.appendChild(bar);
    host.quickActions = bar;
    if (host._hass) updateQuickActions(host, host._hass);
}

/** Light up chips whose entity is on. */
export function updateQuickActions(host, hass) {
    if (!host._quickEls || !hass || !hass.states) return;
    host._quickEls.forEach(({ chip, item }) => {
        if (item.builtin === 'lights_off') {
            const n = lightsOnCount(hass);
            chip.hidden = n === 0;                                   // nothing to switch off: stay out of the way
            item.name = n ? `All lights off · ${n}` : 'All lights off';
            if (!chip.classList.contains('dm-armed')) chip.querySelector('.dm-qc-name').textContent = item.name;
            chip.title = n ? `${n} light${n === 1 ? '' : 's'} on — tap twice to switch them all off` : item.name;
            return;
        }
        const st = item.entity ? hass.states[item.entity] : null;
        chip.classList.toggle('dm-on', !!st && ['on', 'playing', 'open', 'unlocked', 'cleaning', 'heat', 'cool'].includes(st.state));
        chip.classList.toggle('dm-unavailable', !!item.entity && (!st || st.state === 'unavailable'));
    });
}
