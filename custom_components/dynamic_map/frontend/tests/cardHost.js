import { buildFrame } from '../card/chrome/Frame.js';

/** A stand-in for the card with its frame built, for a module that draws into one of the frame's slots. */
export function cardHost(over = {}) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const host = Object.assign(new EventTarget(), {
        svgNS, renderRoot: document.createElement('div'), mapRoot: document.createElementNS(svgNS, 'g'),
        rooms: [], config: {}, imgW: 1000, imgH: 1000, floorLabel: (n) => `Floor ${n}`,
        getBoundingClientRect: () => ({ width: 1000, height: 600 })
    }, over);
    buildFrame(host);
    return host;
}
