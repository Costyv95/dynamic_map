import { badgeRadius, uprightTransform } from '../RoomAlerts.js';
import { roomCorner } from '../../core/RoomLabels.js';
import { contrastText } from '../../shared/Color.js';

/** One round badge in the corner of a room, for the mode the map is in (MapModes.js `badge`). A tap opens the room. */
export function buildRoomBadges(host) {
    host.roomBadges = document.createElementNS(host.svgNS, 'g');
    host.roomBadges.classList.add('dm-room-badges');
    host.mapRoot.appendChild(host.roomBadges);
    host._roomBadgesSig = null;
}

/** Drawn again only when a badge, or the way the map lies, changed. */
export function updateRoomBadges(host, hass, badgeOf) {
    if (!host.roomBadges || !hass) return;
    const r = badgeRadius(host), upright = uprightTransform(host);
    const shown = (host.rooms || []).map(room => ({ room, badge: badgeOf ? badgeOf(host, hass, room) : null })).filter(b => b.badge);
    const sig = JSON.stringify([r.toFixed(0), upright, shown.map(({ room, badge }) => [room.id, badge])]);
    if (sig === host._roomBadgesSig) return;
    host._roomBadgesSig = sig;
    host.roomBadges.replaceChildren(...shown.map(({ room, badge }) => draw(host, room, badge, r, upright)));
}

function draw(host, room, badge, r, upright) {
    const make = (tag, attrs) => {
        const el = document.createElementNS(host.svgNS, tag);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        return el;
    };
    const { x, y } = roomCorner(room, host.imgW, host.imgH, r * 1.6);
    const g = make('g', { class: 'dm-room-badge', 'data-room-id': room.id, transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)})${upright}` });
    const text = make('text', {
        'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-weight': 700,
        'font-size': (r * (badge.text.length > 2 ? 1 : 1.25)).toFixed(1), fill: contrastText(badge.color)
    });
    text.textContent = badge.text;
    g.append(make('circle', { r: r.toFixed(1), 'stroke-width': (r * 0.18).toFixed(1), fill: badge.color }), text);
    g.addEventListener('click', (e) => { e.stopPropagation(); host.onRoomTap(room); });
    return g;
}
