# Theming the map and its editor

One set of `--dm-*` CSS custom properties, declared once in
`shared/Theme.js`, gives both the map (`custom-svg-map`) and the editor
(`dynamic-map-panel`) their look. In Home Assistant the defaults follow the HA
theme (`--primary-color`, `--card-background-color`, ...). A host page
restyles them by setting any token on the two elements. A rule in the host
document beats their own `:host` values, so a theme is one rule and needs no
change here. Set them on the elements: a value on a parent is only inherited,
and the default wins over it.

```css
custom-svg-map, dynamic-map-panel {
  --dm-accent: var(--home-accent);
  --dm-surface: var(--home-bg);
}
```

`tests/Theme.test.js` fails if the stylesheet reads a token that is not
declared, or if a declared token is missing from this list.

## Surface and text

| Token | Default | Used for |
|---|---|---|
| `--dm-accent` | HA `--primary-color` | quick actions that are on, focus ring, selected room, switches, trend line |
| `--dm-on-accent` | `#ffffff` | text and thumbs on an accent fill |
| `--dm-surface` | HA card background | behind the map and the two rows of controls; text on the main button |
| `--dm-text` | HA primary text | chrome text |
| `--dm-muted` | HA secondary text | captions, counts, sheet handle |
| `--dm-border` | HA divider | hairlines |

The two rows of controls are flat: `--dm-surface`, `--dm-text` and `--dm-muted`, the chosen one on `--dm-fill`,
the main button in `--dm-text`.

## Glass (what floats over the map: room panel, menu, search)

| Token | Default |
|---|---|
| `--dm-glass` | card background at 72% |
| `--dm-glass-strong` | card background at 94% |
| `--dm-glass-border` | divider at 45% |
| `--dm-blur` | `blur(14px) saturate(1.4)` (the backdrop-filter) |
| `--dm-shadow` | `0 8px 28px rgba(0,0,0,.18)` |
| `--dm-hover` | grey 14%, hover only on hover-capable pointers |
| `--dm-fill` | grey 16%, resting buttons and close circles |
| `--dm-fill-strong` | grey 30%, off switches and pressed hover |

## State colours

| Token | Default |
|---|---|
| `--dm-success` | `#10b981` |
| `--dm-warning` | `#d97706` |
| `--dm-danger` | HA `--error-color` |
| `--dm-info` | `#0ea5e9` |

## Shape, type and motion

| Token | Default |
|---|---|
| `--dm-radius-pill` | `999px` |
| `--dm-radius-lg` | `18px` (panels, sheets) |
| `--dm-radius-md` | `12px` (menus, rows) |
| `--dm-radius-sm` | `8px` (menu buttons) |
| `--dm-font` | HA font family |
| `--dm-font-size` | `13px` |
| `--dm-font-size-sm` | `11px` |
| `--dm-ease` | `ease` |
| `--dm-duration` | `0.2s` |
| `--dm-tap` | `36px`, raised to `44px` under `(pointer: coarse)` |

## Floor picture and decor

| Token | Default |
|---|---|
| `--dm-floor-paper` | unset. With `--dm-floor-ink`, the floor's own colours for a host that is not white: the card recolours the floor picture once (on a canvas, kept for the page) and draws the floor colour, the `fit` plate and grey walls in the same scale. White becomes paper, black becomes ink, and the greys blend between them; saturated colours (a coloured wall) stay as drawn. Any CSS colour, also `color-mix()` or a `var()` of the host's theme. Prefer this to a filter: nothing is repainted per frame and the result is designed rather than inverted. When the host changes it (night falls), the open floor is redrawn within a few seconds of the next state change. |
| `--dm-floor-ink` | unset. What black becomes on the floor (walls and furniture lines), e.g. `#7d879a`. The same tone recolours decor pictures (SVG greys are rewritten, raster decor goes through the canvas), so a toned decor layer ignores `--dm-object-filter`. Floors are kept for the page and the other floors are prepared while the card is idle, so a floor switch draws from memory. |
| `--dm-floor-filter` | `none`. A CSS filter on the floor itself: the background PNG, the floor colour under it, in `fit` mode the room plate, and a room's resting tint (a lit or picked room keeps its glow). It also applies on top of the paper and ink, e.g. to dim the floor at night; a dark host should set the paper and ink above and leave this alone. |
| `--dm-object-filter` | `none`. A CSS filter on decor shortcuts (furniture and other drawings marked `decor`). On a dark host, e.g. `brightness(0.75)`, or `invert(0.85) hue-rotate(180deg)` for line drawings. Device icons are not filtered: their colours and state images carry meaning. |
| `--dm-room-label` | unset. Room name colour. Unset, it is dark slate on the floor, in the floor tone when one is set (so it reads on a dark host too). |
| `--dm-room-label-halo` | unset. The thin outline behind room names that keeps them legible over furniture. Unset, the floor colour (toned). |
| `--dm-pin-scale` | `1`. Size of a person's dot. |
| `--dm-pin-filter` | `none`. A CSS filter on a person's dot, e.g. `brightness(0)` for a printed look. |
| `--dm-pin-ink-filter` | `none`. The same for the initial in the dot. |
| `--dm-glow-opacity` | `1`. How strongly a lamp that is on glows, and in the Drawing look how strongly its room is lit; `0` for a look without light. |
| `--dm-reading-filter` | `none`. A CSS filter on a sensor's reading and its strike-through line. |
| `--dm-picture-filter` | `none`. A CSS filter on device pictures and the weather's emoji, e.g. `grayscale(1)`. |
| `--dm-lamp` | `#f2b33d`. The Drawing look: the mark of a lamp that is on. A look without colour sets its ink here. |
| `--dm-on-lamp` | `#2a1c00`. The icon on that mark. A look without colour sets its paper here. |

Furniture, doors and windows are vector drawings (`shared/Furniture.js`) in greys, so the floor tone maps them like the walls; no picture is toned for them.

The Drawing look (`core/Looks.js`) always draws in two colours: the paper and ink above when the host sets both, else `--dm-surface` and `--dm-text`.

## HUD (long-press menus, sensor gauges, room selection)

These stay dark by default so they read over any map. A light host can
point them at its own surface.

| Token | Default |
|---|---|
| `--dm-hud-bg` | `rgba(15,23,42,.92)` |
| `--dm-hud-text` | `#ffffff` |
| `--dm-hud-muted` | `#94a3b8` |
| `--dm-hud-border` | white 15% |
| `--dm-hud-fill` | white 10% |
| `--dm-hud-fill-strong` | white 20% |
| `--dm-hud-accent` | `#38bdf8` (live slider readout) |
| `--dm-hud-shadow` | `0 16px 36px rgba(0,0,0,.5)` |

## The editor's own

| Token | Default |
|---|---|
| `--dm-page` | HA page background, behind the editor's panels |
| `--dm-field` | HA secondary background: inputs, resting buttons, list rows |
| `--dm-accent-soft` | the accent at 12% (focus ring, badges) |
| `--dm-tap` | `44px` in the editor |

## Touch

The rows' controls are 44 px everywhere. Under `(pointer: coarse)` every other control grows to `--dm-tap`
(`card/TouchStyles.js`). Hover tints apply only under `(hover: hover)`. On a
narrow card (under 600px wide, or an upright card under 900px such as the wall tablet) the map's menu, the room panel and the long-press menu dock to the
bottom edge as sheets. One-finger drags still scroll a dashboard; pinch
zooms the map. `prefers-reduced-motion` turns transitions off.
