import { resolveOrientedStrict } from '../shared/OrientationProps.js';

/** Whether any entity a badge stands for is unavailable. */
export function isUnavailable(host, hass) {
    const cfg = host.config;
    let entities;
    if (cfg.availability_entity) entities = [cfg.availability_entity];
    else if (host.sc.entity_id) entities = [host.sc.entity_id];
    else entities = [cfg.entity, cfg.state_entity, cfg.display_entity, cfg.temperature_entity, cfg.humidity_entity].filter(Boolean);
    return !!(hass && hass.states) && entities.some((e) => {
        const s = hass.states[e];
        return !!s && (s.state === 'unavailable' || s.state === 'unknown');
    });
}

/** Grey out + strike through an unavailable badge. */
export function updateAvailability(host, hass, isSensor) {
    const gone = isUnavailable(host, hass);
    const filter = gone ? 'grayscale(100%) opacity(45%)' : '';
    host.bgGroup.style.filter = filter;
    if (host.iconText) host.iconText.style.filter = filter;
    host.unavailableLine.style.display = gone ? 'block' : 'none';
    if (gone) {
        const num = (v) => {
            const r = resolveOrientedStrict(v, host.activeMode);
            return Number.isFinite(r) ? r : undefined;
        };
        const scale = num(host.sc.scale) ?? 1.0;
        const sX = num(host.scaleX) ?? num(host.sc.scaleX) ?? scale;
        const sY = num(host.scaleY) ?? num(host.sc.scaleY) ?? scale;
        const lineRx = isSensor ? (host._pillHalfW ?? 26 * sX) : 12 * sX;
        host.unavailableLine.setAttribute('x1', -lineRx * 0.7);
        host.unavailableLine.setAttribute('y1', -12 * sY * 0.7);
        host.unavailableLine.setAttribute('x2', lineRx * 0.7);
        host.unavailableLine.setAttribute('y2', 12 * sY * 0.7);
    }
    return gone;
}
