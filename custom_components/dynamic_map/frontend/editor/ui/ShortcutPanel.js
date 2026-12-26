import { el, button, field, section, textInput, select, checkbox, colorInput, numberInput } from './dom.js';
import { OBJECT_KINDS, drawnKind, isDrawnKind } from '../../shared/ObjectKinds.js';
import { withParts } from '../../shared/ObjectParts.js';
import { toast } from './Dialog.js';
import { readProp, writeProp, overrideBadge, previewState, layerOf } from './binding.js';
import { SHORTCUT_TYPES } from './Presets.js';
import { applyTypePreset } from '../../shared/DeviceBadge.js';
import { renderLayoutFields, renderSizePanel } from './SizePanel.js';
import { renderActionsPanel } from './ActionsPanel.js';
import { renderStatesPanel } from './StatesPanel.js';
import { renderVacuumPanel } from './VacuumPanel.js';
import { unitsFor } from '../../shared/FloorPlan.js';
import { ApiManager } from '../../shared/ApiManager.js';
import { openRawJson } from './RawJsonDialog.js';

/** The inspector for a chosen thing: what it is and its size first, then what is changed seldom, folded. */
export function renderShortcutPanel(ctx, sc) {
    const { state } = ctx;
    if (!sc.config) sc.config = {};
    const decor = layerOf(sc) === 'decor', st = previewState(sc, state);
    return [
        st ? el('div.dm-note', {}, `Editing how it looks when "${st.name || 'this state'}".`,
            button('Stop', () => { state.togglePreviewState(state.previewStateIdx); ctx.refresh(); })) : null,
        renderIdentity(ctx, sc, decor),
        renderSizePanel(ctx, sc),
        decor && drawnKind(sc) ? null : renderLook(ctx, sc),
        sc.type === 'sensor' && !decor ? renderSensorFields(ctx, sc) : null,
        sc.type === 'vacuum' && !decor ? renderVacuumPanel(ctx, sc) : null,
        !decor || sc.entity_id ? renderActionsPanel(ctx, sc) : null,
        !decor || sc.entity_id ? renderStatesPanel(ctx, sc) : null,
        renderAdvanced(ctx, sc, decor)
    ];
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
    const device = textInput({ value: sc.entity_id || '', placeholder: decor ? 'None. Type a name to find one' : 'Type a name to find one',
        onInput: (v) => { retargetEntity(sc, v); state.requestDrawCallback(); }, onChange: () => { commit(); ctx.refresh(); } });
    return section('What it is', [
        field('Name', textInput({ value: sc.name || '', placeholder: 'e.g. Desk lamp', onInput: (v) => { sc.name = v; state.requestDrawCallback(); }, onChange: () => { commit(); ctx.syncLists(); } })),
        decor ? drawingFields(ctx, sc) : null,
        field(decor ? 'Device in it' : 'Device', app.attachAutocomplete(device), { hint: decor && !sc.entity_id ? 'With one, it shows whether that is on, and a tap switches what is safe to switch.' : null }),
        decor ? null : field('Kind', select([{ value: '', label: 'Not said' }, ...kindOptions(k => !isDrawnKind(k))], sc.kind || '', (v) => { if (v) sc.kind = v; else delete sc.kind; commit(); ctx.refresh(); }))
    ], { key: 'sc-what' });
}

/** What nearly nobody needs: how it hangs together with other things, the two layouts, its inner picture, its data. */
function renderAdvanced(ctx, sc, decor) {
    const { state } = ctx;
    const commit = () => { state.saveState(); state.requestDrawCallback(); };
    const parents = [{ value: 'home', label: 'The whole home' }, { value: `floor_${state.activeFloor}`, label: ctx.app.floorLabel(state.activeFloor) },
        ...state.rooms.map(r => ({ value: r.id, label: r.name || 'Unnamed room' }))];
    return section('Advanced', [
        field('Part of', select(wholes(state, sc), sc.part_of || '', (v) => { if (v) sc.part_of = v; else delete sc.part_of; commit(); }), { hint: 'It then moves and turns with that.' }),
        decor ? null : [
            field('Type', select(SHORTCUT_TYPES, sc.type || 'generic', (v) => { applyTypePreset(sc, v); commit(); ctx.refresh(); }), { hint: 'Another type fills in its usual looks and actions.' }),
            field('Belongs to', select(parents, sc.parent || 'home', (v) => { sc.parent = v; commit(); })),
            field('Greyed out while this is unavailable', textInput({ value: sc.config.availability_entity || '', placeholder: 'e.g. button.desk_lamp_identify', list: 'entityList',
                onChange: (v) => writeProp(ctx, sc, 'availability_entity', v || undefined) }))
        ],
        renderLayoutFields(ctx, sc),
        button('Edit as JSON', () => openRawJson(ctx, sc), { icon: 'code' })
    ], { key: 'sc-advanced', open: false });
}

/**
 * Decor drawn by shared/Furniture.js: pick a kind (or a picture), plus the
 * few knobs that change how a kind draws. An item still at its kind's usual
 * size takes that of the new one.
 */
function drawingFields(ctx, sc) {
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
            if (!sc.name || (prev && sc.name === OBJECT_KINDS[prev].label)) sc.name = OBJECT_KINDS[v].label;
        } else {
            delete sc.kind; delete cfg.furniture_opts;
        }
        state.saveState(); state.requestDrawCallback(); ctx.refresh();
    };
    const kind = drawnKind(sc) || '';
    const o = cfg.furniture_opts || {};
    const isDoor = kind === 'door' || kind === 'double_door';
    return [
        field('Drawn as', select([{ value: '', label: 'Its own picture' }, ...kindOptions(isDrawnKind)], kind, pick)),
        kind ? checkbox(isDoor ? 'Hinge on the right' : 'Mirror', !!o.mirror, (on) => setOpt('mirror', on || undefined)) : null,
        isDoor ? field('Cut the wall (thickness)', numberInput({ value: o.cut, min: 0, step: 1, placeholder: '0 = the wall already has a gap', onChange: (v) => setOpt('cut', v > 0 ? v : undefined) }),
            { hint: 'Paints the wall under the doorway away, so a door can sit on an unbroken wall.' }) : null,
        kind === 'stairs' ? field('Steps', numberInput({ value: o.steps, min: 2, step: 1, placeholder: 'auto', onChange: (v) => setOpt('steps', v) })) : null,
        kind === 'stairs' ? checkbox('Arrow points the other way', !!o.down, (on) => setOpt('down', on || undefined)) : null,
        kind === 'sofa' ? field('Seats', numberInput({ value: o.seats, min: 1, max: 6, step: 1, placeholder: 'auto', onChange: (v) => setOpt('seats', v) })) : null,
        kind === 'dining_table' ? field('Chairs per long side', numberInput({ value: o.per_side, min: 1, max: 6, step: 1, placeholder: 'auto', onChange: (v) => setOpt('per_side', v) })) : null,
        kind === 'table' || kind === 'dining_table' || kind === 'rug' ? checkbox('Round', !!o.round, (on) => setOpt('round', on || undefined)) : null
    ];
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
    const genBtn = button('Make a picture from the description', () => generateTexture(ctx, sc, genBtn));
    return section('Look', [
        el('div.dm-row', {},
            field('Shape', select([{ value: 'circle', label: 'Circle' }, { value: 'rect', label: 'Rectangle' }], readProp(sc, state, 'shape', sc.shape || 'circle'),
                (v) => { writeProp(ctx, sc, 'shape', v); if (sc.shape !== undefined) sc.shape = v; ctx.refresh(); }), { badge: badge('shape') }),
            field('Colour', colorInput(readProp(sc, state, 'color', ''),
                (v) => { writeProp(ctx, sc, 'color', v, { commit: false }); localStorage.setItem('lastShortcutColor', v); },
                (v) => { writeProp(ctx, sc, 'color', v); ctx.refresh(); }), { badge: badge('color') })),
        el('div.dm-row', {},
            field('Icon', textInput({ value: readProp(sc, state, 'icon', ''), placeholder: 'mdi:lamp, or empty', list: 'iconList',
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
    ], { key: 'sc-look', open: false });
}

async function generateTexture(ctx, sc, btn) {
    const description = (sc.description || '').trim() || (sc.name || '').trim();
    if (!description) { toast('Fill in a description (or at least the name) first.', 'error'); return; }
    const st = previewState(sc, ctx.state);
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = 'Drawing it. This can take a minute…';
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
    ], { key: 'sc-sensor', open: false });
}
