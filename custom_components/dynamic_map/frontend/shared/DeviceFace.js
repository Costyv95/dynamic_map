import { drawnKind } from './ObjectKinds.js';
import { BASE_SIZE, shortcutFrame } from './ShortcutGeometry.js';
import { TYPE_FOR, iconFor, applyTypePreset } from './DeviceBadge.js';

/**
 * The device on a drawn object. A sofa, a fridge or a door that has an entity is
 * still drawn from its size; on top of it stands the entity's badge, which
 * is a map badge like any other: it shows the state, takes taps, lights the
 * room. It is made here each time and never saved. The object's own actions and
 * states are the badge's; without any it gets the usual ones of its domain.
 */
const SHARE = 0.55, MIN = 24, MAX = 60;   // of the object's shorter side; map units

export const faceId = (sc) => `${sc.id}~device`;
export const hasFace = (sc) => !!sc.entity_id && !!drawnKind(sc);

export function deviceFace(sc, hass = null) {
    const id = sc.entity_id, domain = id.split('.')[0], own = sc.config || {}, sensor = domain === 'sensor';
    const { w, h } = shortcutFrame(sc), scale = Math.max(MIN, Math.min(MAX, Math.min(w, h) * SHARE)) / BASE_SIZE;
    const face = {
        id: faceId(sc), face_of: sc.id, kind: sc.kind, name: sc.name, entity_id: id, position: sc.position, parent: sc.parent, above: sc.above,
        scale, scaleX: scale, scaleY: scale,
        config: { actions: own.actions, states: own.states, availability_entity: own.availability_entity, glow: own.glow, glow_color: own.glow_color }
    };
    if (sensor) {
        const unit = hass?.states?.[id]?.attributes?.unit_of_measurement || '';
        face.type = 'sensor';
        Object.assign(face.config, { temperature_entity: id, value_template: own.value_template || `{states('${id}')}${unit}` });
    } else {
        Object.assign(face.config, { shape: 'circle', color: '#0ea5e9', icon: own.icon || iconFor(hass, id) || '🔌' });
        applyTypePreset(face, TYPE_FOR[domain] || 'generic');
    }
    return face;
}

/** The objects of a floor as they are drawn: each drawn one with a device as two, the drawing and the device's badge. */
export function withFaces(objects, hass = null) {
    return (objects || []).flatMap(sc => (hasFace(sc) ? [{ ...sc, entity_id: undefined }, deviceFace(sc, hass)] : [sc]));
}
