/** A line icon (shared/Glyphs.js) in the middle of a badge. */
export function renderGlyph(svgNS, props) {
    const path = document.createElementNS(svgNS, 'path');
    for (const [name, value] of Object.entries({
        d: props.value, fill: 'none', stroke: props.color || '#ffffff', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        transform: `scale(${props.size / 24}) translate(-12 -12)`
    })) path.setAttribute(name, value);
    path.style.pointerEvents = 'none';
    return path;
}
