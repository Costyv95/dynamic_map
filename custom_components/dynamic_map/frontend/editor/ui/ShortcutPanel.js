import { el, field, section, textInput, select, checkbox, colorInput, numberInput } from './dom.js';
import { OBJECT_KINDS, drawnKind, isDrawnKind, kindOf } from '../../shared/ObjectKinds.js';
import { withParts } from '../../shared/ObjectParts.js';
import { confirmDialog, toast } from './Dialog.js';
import { readProp, writeProp, overrideBadge, previewState, layerOf } from './binding.js';
import { SHORTCUT_TYPES } from './Presets.js';
import { applyTypePreset } from '../../shared/DeviceBadge.js';
import { renderSizePanel } from './SizePanel.js';
import { renderActionsPanel } from './ActionsPanel.js';
import { renderStatesPanel } from './StatesPanel.js';
import { renderVacuumPanel } from './VacuumPanel.js';
import { unitsFor } from '../../shared/FloorPlan.js';
import { ApiManager } from '../../shared/ApiManager.js';
import { openRawJson } from './RawJsonDialog.js';

/** The inspector for a selected object or decor item. */
export function renderShortcutPanel(ctx, sc) {
    const { state } = ctx;
    if (!sc.config) sc.config = {};
    const decor = layerOf(sc) === 'decor';
    const st = previewState(sc, state);
    const parts = [
        st ? el('div.dm-badge', { style: { alignSelf: 'flex-start' } }, `Editing state: ${st.name || 'state'}`,
            el('button', { type: 'button', onClick: () => { state.togglePreviewState(state.previewStateIdx); ctx.refresh(); } }, '× stop')) : null,
        renderIdentity(ctx, sc, decor),
        decor ? renderFurniture(ctx, sc) : null,
        decor && drawnKind(sc) ? null : renderLook(ctx, sc),
        renderSizePanel(ctx, sc),
        sc.type === 'sensor' && !decor ? renderSensorFields(ctx, sc) : null,
        sc.type === 'vacuum' && !decor ? renderVacuumPanel(ctx, sc) : null,
        !decor || sc.entity_id ? renderActionsPanel(ctx, sc) : null,
        !decor || sc.entity_id ? renderStatesPanel(ctx, sc) : null,
        renderFooter(ctx, sc)
    ];
    return parts;
}

const kindOptions = (keep) => Object.entries(OBJECT_KINDS).filter(([k, v]) => keep(k) && v.group !== 'clutter').map(([value, { label }]) => ({ value, label }));

/** What an object can be a part of: every object but itself and its own parts. */
function wholes(state, sc) {
    const own = withParts(state.shortcuts, [sc.id]);
    return [{ value: '', label: 'Nothing' }, ...state.shortcuts.filter(o => !own.has(o.id)).map(o => ({ value: o.id, label: o.name || o.id })).sort((a, b) => a.label.localeCompare(b.label))];
}

function renderIdentity(ctx, sc, decor) {
    const { state, app } = ctx;
    const commit = () => { state.saveState(); state.requestDrawCallback(); };
    const entity = textInput({ value: sc.entity_id || '', placeholder: 'e.g. light.desk_lamp', list: 'entityList',
        onInput: (v) => { retargetEntity(sc, v); state.requestDrawCallback(); }, onChange: () => { commit(); ctx.refresh(); } });
    const entityField = app.attachAutocomplete(entity);
    const parents = [{ value: 'home', label: 'Home (global)' }, { value: `floor_${state.activeFloor}`, label: `This floor (Floor ${state.activeFloor})` },
        ...state.rooms.map(r => ({ value: r.id, label: `Room: ${r.name || 'Unnamed'}` }))];
    return section('Object', [
        field('Name', textInput({ value: sc.name || '', placeholder: 'e.g. Desk lamp', onInput: (v) => { sc.name = v; state.requestDrawCallback(); }, onChange: () => { commit(); ctx.syncLists(); } })),
        field('Entity', entityField, { hint: decor ? 'A Home Assistant device that belongs to this: its state then shows on it, and a tap works what is safe to tap (never a lock or a valve).' : 'The Home Assistant entity this badge shows and controls.' }),
        decor ? null : field('What it is', select([{ value: '', label: 'Not said' }, ...kindOptions(k => !isDrawnKind(k))], sc.kind || '', (v) => { if (v) sc.kind = v; else delete sc.kind; commit(); ctx.refresh(); })),
        field('Part of', select(wholes(state, sc), sc.part_of || '', (v) => { if (v) sc.part_of = v; else delete sc.part_of; commit(); }), { hint: 'A part moves and turns with what it belongs to.' }),
        decor ? null : field('Type', select(SHORTCUT_TYPES, sc.type || 'generic', (v) => { applyTypePreset(sc, v); commit(); ctx.refresh(); }),
            { hint: 'Picking a type fills in sensible states and actions once; you can change them below.' }),
        decor ? null : field('Belongs to', select(parents, sc.parent || 'home', (v) => { sc.parent = v; commit(); })),
        decor ? null : field('Availability entity (optional)', textInput({ value: sc.config.availability_entity || '', placeholder: 'e.g. button.desk_lamp_identify', list: 'entityList',
            onChange: (v) => writeProp(ctx, sc, 'availability_entity', v || undefined) }),
            { hint: 'Greys the badge out when this entity is unavailable.' })
    ], { key: 'sc-identity' });
}

/**
 * Decor drawn by shared/Furniture.js: pick a kind (or a picture), plus the
 * few knobs that change how a kind draws. Picking a kind on a fresh item
 * sizes it to that kind's usual size.
 */
function renderFurniture(ctx, sc) {
    const { state } = ctx;
    const cfg = sc.config;
    const opts = () => (cfg.furniture_opts = cfg.furniture_opts || {});
    const setOpt = (key, value) => {
        if (value === undefined || value === false || value === '' || Number.isNaN(value)) delete opts()[key];
        else opts()[key] = value;
        if (!Object.keys(cfg.furniture_opts).length) delete cfg.furniture_opts;
        state.saveState(); state.requestDrawCallback();
    };
    const pick = (v) => {
        const usual = (k) => OBJECT_KINDS[k].size.map(cm => unitsFor(cm, ctx.canvas.floorConfig));
        if (v) {
            // Still at the previous kind's usual size (never resized): take the new one's.
            const prev = drawnKind(sc);
            const near = (scale, px) => typeof scale === 'number' && Math.abs(scale * 24 - px) < 0.5;
            const untouched = prev ? near(sc.scaleX, usual(prev)[0]) && near(sc.scaleY, usual(prev)[1]) : !cfg.image;
            sc.kind = v;
            cfg.shape = 'rect'; cfg.transparent = true; cfg.proportional = false;
            if (untouched) { [sc.scaleX, sc.scaleY] = usual(v).map(u => u / 24); }
            if (sc.name === 'New decor' || !sc.name || (prev && sc.name === OBJECT_KINDS[prev].label)) sc.name = OBJECT_KINDS[v].label;
        } else {
            delete sc.kind; delete cfg.furniture_opts;
        }
        state.saveState(); state.requestDrawCallback(); ctx.refresh();
    };
    const kind = drawnKind(sc) || '';
    const o = cfg.furniture_opts || {};
    const isDoor = kind === 'door' || kind === 'double_door';
    return section('Drawing', [
        field('Draw as', select([{ value: '', label: 'Picture / texture' }, ...kindOptions(isDrawnKind)], kind, pick),
            { hint: 'Furniture, doors and windows are drawn from their size, in the floor\'s colours. Rotate them with the size handles.' }),
        kind ? checkbox(isDoor ? 'Hinge on the right' : 'Mirror', !!o.mirror, (on) => setOpt('mirror', on || undefined)) : null,
        isDoor ? field('Cut the wall (thickness)', numberInput({ value: o.cut, min: 0, step: 1, placeholder: '0 = the wall already has a gap', onChange: (v) => setOpt('cut', v > 0 ? v : undefined) }),
            { hint: 'Paints the wall under the doorway away, so a door can sit on an unbroken wall.' }) : null,
        kind === 'stairs' ? field('Steps', numberInput({ value: o.steps, min: 2, step: 1, placeholder: 'auto', onChange: (v) => setOpt('steps', v) })) : null,
        kind === 'stairs' ? checkbox('Arrow points the other way', !!o.down, (on) => setOpt('down', on || undefined)) : null,
        kind === 'sofa' ? field('Seats', numberInput({ value: o.seats, min: 1, max: 6, step: 1, placeholder: 'auto', onChange: (v) => setOpt('seats', v) })) : null,
        kind === 'dining_table' ? field('Chairs per long side', numberInput({ value: o.per_side, min: 1, max: 6, step: 1, placeholder: 'auto', onChange: (v) => setOpt('per_side', v) })) : null,
        kind === 'table' || kind === 'dining_table' || kind === 'rug' ? checkbox('Round', !!o.round, (on) => setOpt('round', on || undefined)) : null
    ], { key: 'sc-furniture' });
}

/** Changing the entity also re-points states/actions that followed the old one. */
function retargetEntity(sc, newId) {
    const old = sc.entity_id;
    if (newId) sc.entity_id = newId; else delete sc.entity_id;
    (sc.config.states || []).forEach(st => { if (!st.state_entity || st.state_entity === old) st.state_entity = newId; });
    (sc.config.actions || []).forEach(a => { if (!a.action_entity || a.action_entity === old) a.action_entity = newId; });
}

function renderLook(ctx, sc) {
    const { state } = ctx;
    const badge = (prop) => overrideBadge(ctx, sc, prop);
    const tilingVal = readProp(sc, state, 'image_tiling', undefined);
    const genBtn = el('button', { type: 'button', onClick: () => generateTexture(ctx, sc, genBtn) }, '✨ Generate texture from description');
    return section('Look', [
        el('div.dm-row', {},
            field('Shape', select([{ value: 'circle', label: 'Circle' }, { value: 'rect', label: 'Rectangle' }], readProp(sc, state, 'shape', sc.shape || 'circle'),
                (v) => { writeProp(ctx, sc, 'shape', v); if (sc.shape !== undefined) sc.shape = v; ctx.refresh(); }), { badge: badge('shape') }),
            field('Colour', colorInput(readProp(sc, state, 'color', ''),
                (v) => { writeProp(ctx, sc, 'color', v, { commit: false }); localStorage.setItem('lastShortcutColor', v); },
                (v) => { writeProp(ctx, sc, 'color', v); ctx.refresh(); }), { badge: badge('color') })),
        el('div.dm-row', {},
            field('Icon', textInput({ value: readProp(sc, state, 'icon', ''), placeholder: '💡, mdi:lamp or empty', list: 'iconList',
                onInput: (v) => writeProp(ctx, sc, 'icon', v, { commit: false }), onChange: (v) => { writeProp(ctx, sc, 'icon', v); ctx.refresh(); } }), { badge: badge('icon') }),
            field('Image', textInput({ value: readProp(sc, state, 'image', ''), placeholder: '/local/img.png (beats the icon)', list: 'iconList',
                onInput: (v) => writeProp(ctx, sc, 'image', v, { commit: false }), onChange: (v) => { writeProp(ctx, sc, 'image', v); ctx.refresh(); } }), { badge: badge('image') })),
        field('Tile image', select([{ value: 'off', label: 'Stretch to fit' }, { value: 'axis', label: 'Repeat along the shape' }, { value: 'both', label: 'Repeat in both directions' }],
            tilingVal === 'both' ? 'both' : (tilingVal ? 'axis' : 'off'),
            (v) => writeProp(ctx, sc, 'image_tiling', v === 'off' ? undefined : (v === 'both' ? 'both' : true))), { badge: badge('image_tiling') }),
        el('div.dm-row', {},
            checkbox('Background shape', !readProp(sc, state, 'transparent', false), (on) => writeProp(ctx, sc, 'transparent', on ? undefined : true)),
            checkbox('Border and depth', readProp(sc, state, 'border', true) !== false, (on) => writeProp(ctx, sc, 'border', on ? undefined : false),
                { title: 'Off = flat ink like the floorplan (walls). On = white outline, gloss and shadow (badges).' })),
        field('Description for texture generation', textInput({ value: sc.description || '', placeholder: 'e.g. a pink flamingo-shaped table lamp',
            onInput: (v) => { sc.description = v; }, onChange: () => state.saveState() })),
        genBtn
    ], { key: 'sc-look' });
}

async function generateTexture(ctx, sc, btn) {
    const description = (sc.description || '').trim() || (sc.name || '').trim();
    if (!description) { toast('Fill in a description (or at least the name) first.', 'error'); return; }
    const st = previewState(sc, ctx.state);
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = '⏳ Generating… this can take a minute';
    try {
        const result = await ApiManager.generateTexture(description, {
            stateDescription: st?.description || undefined,
            tileable: !!(st?.image_tiling ?? sc.config?.image_tiling),
            style: sc.config?.decor ? 'decor' : undefined
        });
        if (st) st.image = result.path; else sc.config.image = result.path;
        ctx.state.saveState();
        ctx.state.requestDrawCallback();
        ctx.refresh();
        toast('Texture generated.', 'ok');
    } catch (e) {
        toast(`Texture generation failed: ${e.message}`, 'error', 5000);
    } finally {
        btn.disabled = false;
        btn.textContent = label;
    }
}

function renderSensorFields(ctx, sc) {
    const { state } = ctx;
    const badge = (prop) => overrideBadge(ctx, sc, prop);
    return section('Sensor readings', [
        field('Temperature entity', textInput({ value: readProp(sc, state, 'temperature_entity', ''), placeholder: 'sensor.room_temperature', list: 'entityList',
            onChange: (v) => writeProp(ctx, sc, 'temperature_entity', v || undefined) }), { badge: badge('temperature_entity') }),
        field('Humidity entity', textInput({ value: readProp(sc, state, 'humidity_entity', ''), placeholder: 'sensor.room_humidity', list: 'entityList',
            onChange: (v) => writeProp(ctx, sc, 'humidity_entity', v || undefined) }), { badge: badge('humidity_entity'), hint: 'Tap the pill on the dashboard to switch between the two readings.' }),
        field('Value template', textInput({ value: readProp(sc, state, 'value_template', ''), placeholder: "{states('sensor.entity')}°C", mono: true,
            onChange: (v) => writeProp(ctx, sc, 'value_template', v || undefined) }), { badge: badge('value_template') })
    ], { key: 'sc-sensor' });
}

function renderFooter(ctx, sc) {
    const { state } = ctx;
    return el('div.dm-row', {},
        el('button', { type: 'button', title: 'Duplicate next to the original', onClick: () => { state.duplicateSelection(); ctx.select(); } }, '⧉ Duplicate'),
        el('button', { type: 'button', onClick: () => openRawJson(ctx, sc) }, '{ } JSON'),
        el('button.danger', { type: 'button', onClick: async () => {
            if (!(await confirmDialog('Delete object', `Delete "${sc.name || 'this object'}"? Undo is available afterwards.`, { okLabel: 'Delete', danger: true }))) return;
            state.deleteSelection();
            ctx.select();
        } }, '🗑 Delete'));
}
