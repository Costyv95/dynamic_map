import { el, button, iconButton, textInput } from './dom.js';
import { openDialog, toast } from './Dialog.js';
import { ApiManager } from '../../shared/ApiManager.js';

/**
 * Outside dashboard: the global outside.json, a fixed info bar
 * (temperature, pollen, weather…) at the top of the card.
 */
function row(item = {}) {
    const r = el('div.outside-row', {},
        textInput({ value: item.entity_id || '', placeholder: 'entity_id, e.g. sensor.outdoor_temp', list: 'entityList' }),
        textInput({ value: item.icon || '', placeholder: 'Icon' }),
        textInput({ value: item.name || '', placeholder: 'Label' }),
        textInput({ value: item.unit !== undefined ? item.unit : '', placeholder: 'Unit' }),
        textInput({ value: item.attribute || '', placeholder: 'Attribute' }),
        iconButton('trash', 'Remove', () => r.remove()));
    const [entity, icon, name, unit, attr] = r.querySelectorAll('input');
    entity.classList.add('o-entity'); icon.classList.add('o-icon'); name.classList.add('o-name'); unit.classList.add('o-unit'); attr.classList.add('o-attr');
    return r;
}

/** Read the rows back into outside.json items (empty entity rows dropped). */
export function collectRows(root) {
    const items = [];
    root.querySelectorAll('.outside-row').forEach(r => {
        const entity = r.querySelector('.o-entity').value.trim();
        if (!entity) return;
        const item = { entity_id: entity };
        const icon = r.querySelector('.o-icon').value.trim();
        const name = r.querySelector('.o-name').value.trim();
        const unit = r.querySelector('.o-unit').value.trim();
        const attr = r.querySelector('.o-attr').value.trim();
        if (icon) item.icon = icon;
        if (name) item.name = name;
        if (unit) item.unit = unit;
        if (attr) item.attribute = attr;
        items.push(item);
    });
    return items;
}

export async function openOutsideDialog() {
    const rows = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } });
    let items = [];
    try { items = await ApiManager.fetchOutside(); } catch (e) { toast(e.message, 'error', 5000); return; }
    items.forEach(it => rows.appendChild(row(it)));
    if (!items.length) rows.appendChild(row());
    const v = await openDialog({ title: 'Weather and readings on top', width: 720, body: [
        el('p.dm-hint', {}, 'A weather entity shows its icon and temperature. Without a label only the value shows. Attribute reads that instead of the state.'),
        rows,
        button('Add', () => rows.appendChild(row()), { icon: 'plus' })
    ], buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Save', value: 'ok', primary: true }] });
    if (v !== 'ok') return;
    const out = collectRows(rows);
    try {
        await ApiManager.saveOutside(out);
        toast(`Saved ${out.length} outside item${out.length === 1 ? '' : 's'}.`, 'ok');
    } catch (err) {
        toast(`Save failed: ${err.message}`, 'error', 5000);
    }
}
