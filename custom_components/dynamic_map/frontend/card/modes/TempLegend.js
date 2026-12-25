import { addAction } from '../chrome/Frame.js';
import { roomTemperature, tempColor, temperatureRange } from './RoomTemperature.js';

/** Climate's scale of colours, in the foot; it says so when no room of the floor has a reading. */
export function buildTempLegend(host) {
    const [min, max] = temperatureRange(host);
    const stops = [0, 0.25, 0.5, 0.75, 1].map(k => tempColor(min + (max - min) * k, min, max));
    const el = document.createElement('div');
    el.className = 'dm-temp-legend';
    el.innerHTML = '<span class="dm-tl-scale"><span></span><span class="dm-tl-bar"></span><span></span></span><span class="dm-tl-none">No temperature reading on this floor</span>';
    const [low, bar, high] = el.firstChild.children;
    low.textContent = `${min}°`;
    high.textContent = `${max}°`;
    bar.style.background = `linear-gradient(90deg, ${stops.join(', ')})`;
    addAction(host, 'climate', el);
    host.tempLegend = el;
}

export function updateTempLegend(host, hass) {
    if (!host.tempLegend || host.mapMode !== 'climate') return;
    host.tempLegend.classList.toggle('dm-empty', !(host.rooms || []).some(room => roomTemperature(host, hass, room) !== null));
}
