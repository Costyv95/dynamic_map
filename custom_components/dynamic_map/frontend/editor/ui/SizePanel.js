import { el, button, field, section, segmented, numberInput, checkbox } from './dom.js';
import { shortcutFrame, writeFrame, BASE_SIZE } from '../../shared/ShortcutGeometry.js';
import { readProp, writeProp, previewState, overrideBadge } from './binding.js';
import { drawnKind } from '../../shared/ObjectKinds.js';
import { metresPerUnit } from '../../shared/FloorPlan.js';
import { isOrientationObject } from '../../shared/OrientationProps.js';

/**
 * Size and angle, in plain words: width and depth in centimetres for what is
 * drawn true to size, else in map units (the plan's pixels).
 */
export function renderSizePanel(ctx, sc) {
    const { state, canvas } = ctx;
    const opts = () => ({ mode: canvas.activeMode, state: previewState(sc, state), imgW: canvas.imgW, imgH: canvas.imgH, hass: canvas._hass });
    const frame = shortcutFrame(sc, opts());
    const isSensor = sc.type === 'sensor';
    const badge = (prop) => overrideBadge(ctx, sc, prop);

    const write = (patch, commit) => {
        writeFrame(sc, patch, { ...opts(), mode: canvas.linkOrientations === false ? canvas.activeMode : 'both' });
        if (commit) state.saveState();
        state.requestDrawCallback();
    };
    const perUnit = drawnKind(sc) && metresPerUnit(canvas.floorConfig), shown = perUnit ? perUnit * 100 : 1, cm = perUnit ? ' (cm)' : '';
    const side = (key) => numberInput({ value: round(frame[key] * shown), step: 1, min: 1, onInput: (v) => v && write({ [key]: v / shown }, false), onChange: (v) => v && write({ [key]: v / shown }, true) });
    const heightIn = side('h'), widthIn = side('w');
    if (isSensor) { widthIn.disabled = true; widthIn.title = 'A sensor pill sizes its width from the text.'; }
    const rotIn = numberInput({ value: Math.round(frame.rotation || 0), step: 15, min: -360, max: 360,
        onInput: (v) => write({ rotation: v || 0 }, false), onChange: (v) => write({ rotation: v || 0 }, true) });
    const rotSlider = el('input', { type: 'range', min: 0, max: 360, step: 5, 'aria-label': 'Angle', value: ((frame.rotation || 0) + 360) % 360,
        onInput: () => { rotIn.value = rotSlider.value; write({ rotation: +rotSlider.value }, false); },
        onChange: () => write({ rotation: +rotSlider.value }, true) });
    return section('Size and angle', [
        el('div.dm-row', {},
            field(`Width${cm}`, widthIn, { badge: badge('scaleX') }),
            field(cm ? `Depth${cm}` : 'Height', heightIn, { badge: badge('scaleY') }),
            field('Angle (°)', rotIn, { badge: badge('rotation') })),
        rotSlider,
        checkbox('Keep proportions', frame.proportional, (on) => {
            writeProp(ctx, sc, 'proportional', on);
            if (on) write({ w: Math.max(frame.w, frame.h), h: Math.max(frame.w, frame.h) }, true);
            ctx.refresh();
        })
    ], { key: 'sc-size' });
}

/** Which of the two layouts (wide screens, phones) an edit goes to, and what turns with the map. */
export function renderLayoutFields(ctx, sc) {
    const { state, canvas, app } = ctx;
    const linked = canvas.linkOrientations !== false;
    const layoutSeg = segmented([
        { value: 'both', label: 'Both', title: 'Moves, sizes and angles change on wide screens and phones together' },
        { value: 'horizontal', label: 'Wide screens', title: 'Only the layout for wide screens' },
        { value: 'vertical', label: 'Phones', title: 'Only the layout for phones held upright' }
    ], linked ? 'both' : canvas.activeMode, (v) => {
        if (v === 'both') app.setLinked(true);
        else { app.setLinked(false); app.setLayout(v); }
    });
    const diverged = layoutsDiffer(sc);
    const other = canvas.activeMode === 'horizontal' ? 'vertical' : 'horizontal';
    const names = { horizontal: 'wide screens', vertical: 'phones' };
    const copyBtn = button(`Use this place and size on ${names[other]} too`,
        () => { copyLayout(sc, canvas.activeMode, other); state.saveState(); state.requestDrawCallback(); ctx.refresh(); });
    return [
        field('Moves and sizes count for', layoutSeg, { hint: linked ? null : `Only ${names[canvas.activeMode]}. ${diverged ? 'The two differ now.' : 'The two are still the same.'}` }),
        linked ? null : copyBtn,
        checkbox('Stays upright when the map turns', !readProp(sc, state, 'autoRotate', false), (on) => { writeProp(ctx, sc, 'autoRotate', on ? undefined : true); ctx.refresh(); }),
        renderContentControls(ctx, sc)
    ];
}

const round = (v) => Math.round(v * 10) / 10;

/** Do any of position / scale / rotation hold different landscape and portrait values? */
export function layoutsDiffer(sc) {
    const keys = ['position', 'scale', 'scaleX', 'scaleY', 'rotation'];
    return keys.some(k => {
        const v = sc[k];
        return isOrientationObject(v) && JSON.stringify(v.horizontal) !== JSON.stringify(v.vertical);
    });
}

/** Copy one layout's legs onto the other for every oriented key. */
export function copyLayout(sc, from, to) {
    ['position', 'scale', 'scaleX', 'scaleY', 'rotation'].forEach(k => {
        const v = sc[k];
        if (isOrientationObject(v) && v[from] !== undefined) v[to] = JSON.parse(JSON.stringify(v[from]));
    });
}

/** Advanced: inner content offset / scale / rotation relative to the shape. */
function renderContentControls(ctx, sc) {
    const { state } = ctx;
    const matchSize = readProp(sc, state, 'content_matchSize', true) !== false;
    const matchRot = readProp(sc, state, 'content_matchRotation', true) !== false;
    const num = (prop, ph) => numberInput({ value: readProp(sc, state, prop, undefined), step: prop.includes('scale') ? 0.05 : 1, placeholder: ph,
        onInput: (v) => writeProp(ctx, sc, prop, v, { commit: false }), onChange: (v) => writeProp(ctx, sc, prop, v) });
    const body = [
        el('div.dm-row', {}, field('Offset X', num('content_x', '0')), field('Offset Y', num('content_y', '0'))),
        checkbox('Content fills the shape', matchSize, (on) => { writeProp(ctx, sc, 'content_matchSize', on ? undefined : false); ctx.refresh(); }),
        matchSize ? null : el('div.dm-row', {}, field('Content scale X', num('content_scaleX', '1')), field('Content scale Y', num('content_scaleY', '1'))),
        checkbox('Content turns with the shape', matchRot, (on) => { writeProp(ctx, sc, 'content_matchRotation', on ? undefined : false); ctx.refresh(); }),
        matchRot ? null : field('Content rotation °', num('content_rotation', '0')),
        el('div.dm-hint', {}, `1 map unit = 1 pixel of the floor plan. A default badge is ${BASE_SIZE} units.`)
    ];
    return section('Icon or picture inside it', body, { key: 'sc-content', open: false });
}
