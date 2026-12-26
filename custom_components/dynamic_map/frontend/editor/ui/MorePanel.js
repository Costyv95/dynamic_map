import { el, button, checkbox, field, glyph, section, segmented } from './dom.js';
import { openShortcutsHelp } from './HelpDialog.js';
import { openDialog, promptDialog, toast } from './Dialog.js';
import { openAddFloorDialog, openBackgroundDialog, openDeleteFloorDialog } from './FloorDialogs.js';
import { openOutsideDialog } from './OutsideDialog.js';
import { openQuickActionsDialog } from './QuickActionsDialog.js';
import { openScanDialog } from './ScanDialog.js';

const row = (icon, label, run, hint) => el('button.dm-row-btn', { type: 'button', onClick: run },
    glyph(icon), el('span', {}, label, hint ? el('span.dm-hint', {}, hint) : null), glyph('next', 18));

/** What is needed seldom: the floor itself, what else the map shows, how it is turned, and help. */
export function renderMorePanel(ctx) {
    const { app, canvas, state } = ctx;
    return [
        app.scan ? el('div.dm-rows', {}, row('scan', 'Scan a room', () => openScanDialog(app), 'Film it with this phone; furniture and sizes follow')) : null,
        section('This floor', [
            row('edit', 'Rename', () => rename(app)),
            row('water', 'Floor colour', () => openBackgroundDialog(app)),
            row('trash', 'Delete this floor', () => openDeleteFloorDialog(app)),
            row('floors', 'Add another floor', () => openAddFloorDialog(app))
        ], { key: 'more-floor' }),
        section('Also on the map', [
            row('cloud', 'Weather and readings on top', () => openOutsideDialog(app)),
            row('bolt', 'Buttons at the bottom', () => openQuickActionsDialog(app), 'Scenes, scripts and switches'),
            row('antenna', 'Bluetooth proxies', () => { state.setActiveLayer('proxies'); app.ui.show(null); state.requestDrawCallback(); }, 'Where each one sits, to find people by room')
        ], { key: 'more-map' }),
        section('How it is turned', turning(ctx), { key: 'more-turn' }),
        section('Help and code', [
            row('keyboard', 'Keyboard and mouse', () => openShortcutsHelp()),
            row('code', 'Dashboard card code', () => openYamlDialog(app, state))
        ], { key: 'more-help', open: false })
    ];
}

/** The saved rotation and mirroring, and which of the two layouts is being edited. */
function turning({ app, canvas, state }) {
    // Rotation and flips are saved in config_floorN.json: mark the floor unsaved (#1738).
    const change = (fn) => { fn(); canvas.layout(); state.onRevision?.(); app.ui.refresh(); };
    const mode = canvas.activeMode, flips = canvas.flips[mode] || { h: false, v: false };
    const flip = (label, axis) => checkbox(label, !!flips[axis], (on) => change(() => { canvas.flips[mode] = { ...flips, [axis]: on }; }));
    return [
        field('Turn the map', segmented([
            { value: 'auto', label: 'To fit' }, { value: 'horizontal', label: 'Wide' }, { value: 'vertical', label: 'Tall' }
        ], canvas.rotationMode, (v) => change(() => { canvas.rotationMode = v; }))),
        canvas.rotationMode === 'auto' ? null : [flip('Mirror left to right', 'h'), flip('Mirror top to bottom', 'v')],
        field('Edit it as seen on', segmented([{ value: 'horizontal', label: 'Wide screens' }, { value: 'vertical', label: 'Phones' }], mode, (v) => app.setLayout(v))),
        checkbox('Move things on both at once', canvas.linkOrientations !== false, (on) => app.setLinked(on))
    ];
}

async function rename(app) {
    const floor = app.state.activeFloor;
    const name = await promptDialog('Rename this floor', 'Leave it empty to use its number.', { value: app.floorNames?.[String(floor)] || '', placeholder: `Floor ${floor}`, okLabel: 'Rename' });
    if (name === null) return;
    try { await app.renameFloor(name); toast('Floor renamed.', 'ok'); } catch (e) { toast(`The floor was not renamed: ${e.message}`, 'error'); }
}

function openYamlDialog(app, state) {
    const floors = app.floors || [], vacuum = (state.shortcuts || []).find(sc => sc.type === 'vacuum' && sc.entity_id);
    const yaml = [`type: custom:custom-svg-map`, `default_floor: ${state.activeFloor}`, floors.length && `floors: [${floors.join(', ')}]`, vacuum && `vacuum_entity: ${vacuum.entity_id}`].filter(Boolean).join('\n') + '\n';
    const ta = el('textarea.dm-mono', { readOnly: true });
    ta.value = yaml;
    return openDialog({ title: 'Dashboard card code', body: [el('p', {}, 'Paste this into a Manual card in Home Assistant. Without the floors line the card finds the floors itself.'), ta,
        navigator.clipboard ? button('Copy', () => navigator.clipboard.writeText(yaml).then(() => toast('Copied.', 'ok'), () => toast('This browser does not allow copying. Select the text instead.', 'error')), { icon: 'copy' }) : null],
    buttons: [{ label: 'Close', value: 'ok', primary: true }] });
}
