import { el, button, section } from './dom.js';
import { framesOf, alignTargets, distributeTargets, applyTargets, matchSizeTargets, applySizes } from '../Align.js';

/** Two or more chosen things: line them up, space them, give them one size. The first one chosen stays where it is. */
export function renderMultiPanel(ctx) {
    const { state, canvas } = ctx;
    const shortcuts = state.selectionIndices().map(i => state.shortcuts[i]).filter(Boolean), [first] = shortcuts;
    const opts = () => ({ mode: canvas.activeMode, imgW: canvas.imgW, imgH: canvas.imgH, hass: canvas._hass });
    const writeOpts = () => ({ ...opts(), mode: canvas.linkOrientations === false ? canvas.activeMode : 'both' });
    const run = (fn) => () => { fn(); state.saveState(); state.requestDrawCallback(); ctx.refresh(); };
    const align = (label, how) => button(label, run(() => applyTargets(alignTargets(framesOf(shortcuts, opts()), how, framesOf([first], opts())[0]), writeOpts())));
    const spread = (label, axis) => button(label, run(() => applyTargets(distributeTargets(framesOf(shortcuts, opts()), axis), writeOpts())), { disabled: shortcuts.length < 3, title: 'For three or more' });
    return [
        section('Line up', [
            el('p.dm-hint', {}, `${first.name || 'The first one'} stays, the others move to it.`),
            el('div.dm-row', {}, align('Left', 'left'), align('Centre', 'center'), align('Right', 'right')),
            el('div.dm-row', {}, align('Top', 'top'), align('Middle', 'middle'), align('Bottom', 'bottom'))
        ], { key: 'multi-align' }),
        section('Space evenly', el('div.dm-row', {}, spread('Across', 'x'), spread('Down', 'y')), { key: 'multi-space' }),
        section('Size', button(`Same size and angle as ${first.name || 'the first one'}`, run(() => applySizes(matchSizeTargets(framesOf(shortcuts, opts())), writeOpts()))), { key: 'multi-size' })
    ];
}
