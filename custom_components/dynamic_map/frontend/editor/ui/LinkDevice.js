import { el, field, textInput } from './dom.js';
import { openDialog, toast } from './Dialog.js';
import { OBJECT_KINDS, kindOf, isDrawnKind } from '../../shared/ObjectKinds.js';
import { badgeFor } from '../../shared/DeviceBadge.js';
import { roomOfBadge } from '../../card/BadgeRoom.js';
import { gridInRoom, typicalScale, selectBadge } from './AreaImport.js';

/**
 * Adding a device: it goes on an object that is already in the house, or
 * becomes a new one. The objects offered are the drawn ones without a device,
 * those in the device's room first, then those called like it ("Fridge plug",
 * "Fridge"), then those its kind of device fits.
 */
const NEW = 'new';

/** The Home Assistant area of an entity: its own, else its device's. */
function areaOf(hass, id) {
    const entry = hass?.entities?.[id];
    return entry ? entry.area_id || hass.devices?.[entry.device_id]?.area_id || null : null;
}

const words = (text) => String(text || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2);

/** [{ sc, room, named, near, fits }] of the objects `entityId` may belong to, the best first. */
export function objectsFor(entityId, { shortcuts, rooms }, hass) {
    const domain = entityId.split('.')[0], area = areaOf(hass, entityId);
    const said = new Set(words(`${entityId.split('.')[1]} ${hass?.states?.[entityId]?.attributes?.friendly_name || ''}`));
    return shortcuts.filter(sc => isDrawnKind(kindOf(sc)) && !sc.entity_id).map(sc => {
        const room = roomOfBadge(rooms, sc);
        return { sc, room, named: words(`${sc.name} ${OBJECT_KINDS[kindOf(sc)].label}`).filter(w => said.has(w)).length, near: !!area && room?.area_id === area, fits: OBJECT_KINDS[kindOf(sc)].takes.includes(domain) };
    }).filter(o => o.fits || o.near).sort((a, b) => (b.near - a.near) || (b.named - a.named) || (b.fits - a.fits) || String(a.sc.name).localeCompare(String(b.sc.name)));
}

/** A new object for the device, in its room when that is on this floor. */
function addNew(ctx, id) {
    const { state, canvas } = ctx, hass = canvas._hass || { states: {} }, area = areaOf(hass, id);
    const room = state.rooms.find(r => area && r.area_id === area);
    const pos = room ? gridInRoom(room, 1, canvas.imgW, canvas.imgH)[0] : [50, 50];
    const sc = badgeFor(hass, id, pos, room ? room.id : undefined, typicalScale(state.shortcuts));
    state.shortcuts.push(sc);
    return sc;
}

/** Put the device on object `to`, or on a new one; one undo step, and it is selected. */
export function placeDevice(ctx, id, to = NEW) {
    const known = ctx.state.shortcuts.find(sc => sc.entity_id === id);
    if (known) { selectBadge(ctx, known.id); toast(`${known.name || id} is already on this floor.`); return known; }
    const sc = to === NEW ? addNew(ctx, id) : ctx.state.shortcuts.find(s => s.id === to);
    sc.entity_id = id;
    ctx.state.saveState();
    selectBadge(ctx, sc.id);
    toast(to === NEW ? `Added ${sc.name}. Drag it into place.` : `${sc.name} now shows this device.`, 'ok');
    return sc;
}

/** Ask which device (unless `entityId` says) and where it goes. */
export async function openAddDevice(ctx, entityId = '') {
    const { state, canvas, app } = ctx;
    let id = entityId, to = NEW;
    const list = el('div.dm-list.dm-object-choice', { role: 'radiogroup', 'aria-label': 'Where it goes' });
    const choice = (value, name, hint) => el('label.dm-list-item', {},
        el('input', { type: 'radio', name: 'dm-object', value, checked: value === to, onChange: () => { to = value; } }),
        el('span', { style: { flex: '1' } }, name), el('span.dm-hint', {}, hint));
    const show = () => {
        const found = id.includes('.') ? objectsFor(id, state, canvas._hass).slice(0, 40) : [];
        to = NEW;
        list.replaceChildren(choice(NEW, 'A new object', 'its own badge'), ...found.map(({ sc, room }) =>
            choice(sc.id, sc.name || OBJECT_KINDS[kindOf(sc)].label, [OBJECT_KINDS[kindOf(sc)].label, room?.name].filter(Boolean).join(' · '))));
    };
    const pick = textInput({ value: id, placeholder: 'e.g. media_player.living_room', onInput: (v) => { id = v.trim(); show(); } });
    const body = [entityId ? null : field('Device', app.attachAutocomplete(pick)), field('It belongs to', list)];
    show();
    const answer = await openDialog({ title: 'Add a device', body, buttons: [{ label: 'Cancel', value: 'cancel' }, ...(entityId ? [] : [{ label: 'Without a device', value: 'blank' }]), { label: 'Add', value: 'ok', primary: true }] });
    if (answer === 'blank') { app.addObject(); return null; }
    if (answer !== 'ok') return null;
    if (!/^\w+\.\w+$/.test(id)) { toast('Pick a device first.', 'error'); return null; }
    return placeDevice(ctx, id, to);
}
