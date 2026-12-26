import OBJECT_KINDS from '../object_kinds.json' with { type: 'json' };

/**
 * What a thing in the house is: one list, object_kinds.json, which Home
 * Assistant's side reads too (objects.py).
 *
 *   label    its name for people
 *   group    'furniture' and 'opening' are drawn from their size (FurnitureKinds.js),
 *            'device' shows as a badge, 'clutter' is what only happens to lie there
 *   size     usual width and depth in centimetres
 *   standard [width, depth, give]: the size such a thing is made in, in centimetres (null: any), and by how many percent it varies (house_scale.py)
 *   takes    domains of the Home Assistant entities that can belong to it
 *   like     kinds with the same word are easily taken for each other by a scan (scan_match.py)
 *   flat     lies under everything else (a rug)
 *   lasting  false: a scan leaves it out (Costi, #7666)
 *
 * A new kind is a new line there; `other` is for what has none.
 */
export { OBJECT_KINDS };

/** What an object is, or null: its `kind`; in files from before the object list (#7744), its drawing. */
export const kindOf = (sc) => sc.kind || sc.config?.furniture || null;

const DRAWN = ['furniture', 'opening'];
export const isDrawnKind = (kind) => DRAWN.includes(OBJECT_KINDS[kind]?.group);

/** The kind an object is drawn as from its size, or null when it has a picture of its own or is a badge (also the badge on a drawn object, DeviceFace.js). */
export function drawnKind(sc) {
    const kind = kindOf(sc);
    return !sc.config?.image && !sc.face_of && isDrawnKind(kind) ? kind : null;
}
