import { DEFAULT_DATA_BASE } from './DataUrl.js';

/**
 * How a Home Assistant entity shows on the map when nobody chose anything:
 * its type, icon, states and actions. The editor fills new badges with it, and
 * a device on a piece of furniture is drawn with it (DeviceFace.js).
 */
export const TYPE_FOR = { light: 'light', media_player: 'media', vacuum: 'vacuum', climate: 'generic', switch: 'generic', fan: 'generic', input_boolean: 'generic', cover: 'generic', lock: 'generic', binary_sensor: 'generic', valve: 'generic', camera: 'generic' };
const ICON_FOR = { switch: '🔌', fan: '🌀', input_boolean: '🔘', cover: '🪟', lock: '🔒', climate: '🌡️', media_player: '🎵', light: '💡', vacuum: '🤖', valve: '🚰', binary_sensor: '🔔', camera: '📷' };
const ICON_FOR_CLASS = { door: '🚪', garage_door: '🚪', opening: '🚪', window: '🪟', motion: '🏃', occupancy: '🏃', presence: '🏃', moisture: '💧', smoke: '🔥', heat: '🔥', lock: '🔒' };

/** The icon of an entity: a door's contact shows a door, not the bell of its domain. */
export const iconFor = (hass, id) => {
    const domain = id.split('.')[0];
    return (domain === 'binary_sensor' && ICON_FOR_CLASS[hass?.states?.[id]?.attributes?.device_class]) || ICON_FOR[domain] || '';
};

const uid = (p) => `${p}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

const OFF = '#64748b', ON = '#10b981';
const TOGGLES = ['light', 'switch', 'fan', 'input_boolean', 'media_player', 'climate', 'cover'];   // a tap must not unlock a door or open a valve

const PRESETS = {
    generic: (entity) => ({
        states: entity ? [
            ...['off', 'standby', 'closed', 'locked'].map(value => ({ id: uid('st'), name: value, state_entity: entity, operator: '==', value, color: OFF })),
            { id: uid('st'), name: 'on', is_default: true, color: ON }
        ] : [],
        actions: TOGGLES.includes(entity.split('.')[0]) ? [{ id: uid('act'), type: 'TOGGLE', trigger: 'tap', action_entity: entity }] : []
    }),
    vacuum: (entity) => ({
        states: [
            { id: uid('st'), name: 'Docked', state_entity: entity, operator: '==', value: 'docked', color: '#10b981', icon: '🔋', image: `${DEFAULT_DATA_BASE}/icons/dock.svg` },
            { id: uid('st'), name: 'Cleaning', state_entity: entity, operator: '==', value: 'cleaning', color: '#3b82f6', icon: '🧹', image: `${DEFAULT_DATA_BASE}/icons/vacuum.svg` },
            { id: uid('st'), name: 'Returning', state_entity: entity, operator: '==', value: 'returning', color: '#f59e0b', icon: '🏠', image: `${DEFAULT_DATA_BASE}/icons/vacuum_return.svg` },
            { id: uid('st'), name: 'Error', state_entity: entity, operator: '==', value: 'error', color: '#ef4444', icon: '⚠️', image: `${DEFAULT_DATA_BASE}/icons/vacuum_error.svg` }
        ],
        actions: [
            { id: uid('act'), type: 'ROOM_SELECTOR', trigger: 'overlay', action_entity: entity },
            { id: uid('act'), type: 'VACUUM_SCHEDULES', trigger: 'overlay', action_entity: entity, name: 'Schedules', icon: '🗓️' },
            { id: uid('act'), type: 'CALL_SERVICE', trigger: 'overlay', action_entity: entity, service: 'vacuum.return_to_base', name: 'Return to Dock', icon: '🏠' },
            { id: uid('act'), type: 'CALL_SERVICE', trigger: 'overlay', action_entity: entity, service: 'vacuum.start', name: 'Clean House', icon: '🧹' }
        ]
    }),
    light: (entity) => ({
        states: [
            { id: uid('st'), name: 'On', state_entity: entity, operator: '==', value: 'on', color: '#fbbf24', icon: '💡' },
            { id: uid('st'), name: 'Off', state_entity: entity, operator: '==', value: 'off', color: '#475569', icon: '💡' }
        ],
        actions: [
            { id: uid('act'), type: 'TOGGLE', trigger: 'tap', action_entity: entity },
            { id: uid('act'), type: 'SLIDER', trigger: 'overlay', action_entity: entity }
        ]
    }),
    sensor: (entity, cfg) => {
        const t = cfg.temperature_entity, h = cfg.humidity_entity;
        return {
            states: [
                { id: uid('st'), name: 'Temperature Cold', state_entity: t, operator: '<', value: '19', color: '#3b82f6', icon: '❄️' },
                { id: uid('st'), name: 'Temperature Comfort', state_entity: t, operator: 'between', value: '19-22', color: '#10b981', icon: '🌡️' },
                { id: uid('st'), name: 'Temperature Warm', state_entity: t, operator: '>', value: '22', color: '#f97316', icon: '🔥' },
                { id: uid('st'), name: 'Humidity Dry', state_entity: h, operator: '<', value: '40', color: '#eab308', icon: '🌵' },
                { id: uid('st'), name: 'Humidity Normal', state_entity: h, operator: 'between', value: '40-60', color: '#10b981', icon: '💧' },
                { id: uid('st'), name: 'Humidity Wet', state_entity: h, operator: '>', value: '60', color: '#3b82f6', icon: '🌧️' }
            ],
            actions: [
                // No tap action: a tap cycles the readings (#1743).
                { id: uid('act'), type: 'SENSOR_OVERLAY', trigger: 'long_press', action_entity: entity }
            ]
        };
    }
};

/** Fill in default states/actions for `type` when the shortcut has none. */
export function applyTypePreset(sc, type) {
    sc.type = type;
    if (!sc.config) sc.config = {};
    const cfg = sc.config;
    if (type === 'sensor') {
        cfg.temperature_entity = cfg.temperature_entity || sc.entity_id || 'sensor.room_temperature';
        cfg.humidity_entity = cfg.humidity_entity || 'sensor.room_humidity';
    }
    const make = PRESETS[type];
    if (!make) return;
    const preset = make(sc.entity_id || '', cfg);
    if (!cfg.states || cfg.states.length === 0) cfg.states = preset.states;
    if (!cfg.actions || cfg.actions.length === 0) cfg.actions = preset.actions;
}

/** Build one badge for an entity, using the type presets. */
export function badgeFor(hass, id, pos, roomId, scale = 3) {
    const domain = id.split('.')[0];
    const st = hass.states[id] || { attributes: {} };
    const name = (st.attributes && st.attributes.friendly_name) || id.split('.')[1].replace(/_/g, ' ');
    const sc = { id: `sc_${Date.now()}_${Math.floor(Math.random() * 1e4)}`, name, entity_id: id, position: pos, parent: roomId,
        scale, scaleX: scale, scaleY: scale, config: { shape: 'circle', color: '#0ea5e9' } };
    if (domain === 'sensor') {
        sc.type = 'sensor';
        sc.config.temperature_entity = id;
        delete sc.config.shape;
    } else {
        sc.type = TYPE_FOR[domain] || 'generic';
        sc.config.icon = iconFor(hass, id);
    }
    applyTypePreset(sc, sc.type);
    return sc;
}
