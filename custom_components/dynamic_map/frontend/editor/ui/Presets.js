import { OBJECT_KINDS } from '../../shared/ObjectKinds.js';
import { unitsFor } from '../../shared/FloorPlan.js';

export const SHORTCUT_TYPES = [
    { value: 'generic', label: 'Generic device' },
    { value: 'light', label: 'Light' },
    { value: 'sensor', label: 'Sensor (temperature / humidity)' },
    { value: 'vacuum', label: 'Robot vacuum' },
    { value: 'media', label: 'Media player' }
];

export function newObject(color) {
    return { id: `sc_${Date.now()}`, name: 'New object', type: 'generic', position: [50, 50], config: { shape: 'circle', color: color || '#0ea5e9' } };
}

/**
 * Scenery-only item: drawn furniture (shared/Furniture.js; a cabinet until
 * another kind is picked), rotates with the plan, never interactive.
 */
export function newDecor(floorConfig, kind = 'cabinet') {
    const size = OBJECT_KINDS[kind].size.map(cm => unitsFor(cm, floorConfig));
    return {
        id: `sc_${Date.now()}`, name: 'New decor', kind, type: 'generic', position: [50, 50], scaleX: size[0] / 24, scaleY: size[1] / 24,
        config: { shape: 'rect', color: '#94a3b8', transparent: true, decor: true, autoRotate: true, proportional: false }
    };
}
