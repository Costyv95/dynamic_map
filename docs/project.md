# Dynamic Map Project

## Overview
Dynamic Map is a Home Assistant custom integration that turns a floor plan
into a live, interactive SVG map with a built-in visual editor. Users draw
rooms, place device badges ("shortcuts"), decor and walls, and control the
home spatially from any dashboard, wall tablet or the Companion app.

## Architecture
Three parts share one rendering implementation.

### 1. Home Assistant integration (Python)
`custom_components/dynamic_map/`: `__init__.py` registers the HTTP views, the
static paths (`/dynamic_map_ui` for the frontend, `/dynamic_map_data` for the
data dir) and the editor as a **native custom panel** (`dynamic-map-panel`,
admin only). `views.py` holds the authenticated REST API (`/api/dynamic_map/*`, reads),
`house_service.py` the service every editor saves with (`dynamic_map.save`), `storage.py` the HA-free filename rules and payload
validation (unit-tested in `tests/`), `texture_gen.py` the Claude texture
generation.

### 2. The map card (`custom:custom-svg-map`)
`frontend/custom-svg-map.js` is a thin web component. It composes:
- `core/Viewport.js` - pure auto-crop, rotation, flips and viewBox math.
- `core/MapScene.js` - builds the SVG scene (background or room plate, rooms,
  labels, walls, decor, badges) into a "scene host".
- `core/RoomStyles.js` - room fills, "on" glow, focus and selection.
- `shortcuts/` - the badge compositor: `MapShortcut.js` evaluates states and
  renders the layout built by `ShortcutLayout.js` through `ShortcutRender.js`
  and the `components/` renderers; `ShortcutGlow.js`, `ShortcutFx.js`,
  `ShortcutDefs.js`, `ShortcutInteractions.js` and `ShortcutDeps.js` carry
  the effects, defs, tap handling and the entity-dependency skip.
- `card/` - card-only features: `AmbientTint.js`, `PresenceLayer.js`,
  `RoomFocus.js` (tap actions and zooming to a room), `OverlayManager.js` + `overlay/*` (long-press menus).
  - `chrome/` - the frame round the map and its controls. A new control gets
    its own file, fills a slot of `host.frame` (`Frame.js`) and is listed in
    `Controls.js`; something seldom needed is an entry in `MenuItems.js`.
  - `modes/` - what the map shows. A new mode is one entry in
    `MapModes.js` (tint, badge, count); tabs, room colours and badges follow.
  - `chores/` - all of Chores.

### 3. The editor
Entry points: `dynamic-map-panel.js` (the HA panel; receives `hass`, mounts
the shell in a shadow root, API calls go through `hass.fetchWithAuth`) and
`editor.html` + `editor.js` (standalone/dev page in an HA iframe, legacy
token path). Both boot `EditorApp` from `editor.js`.
- `editor/EditorCanvas.js` mounts the **same** `core/MapScene` in an `<svg>`
  and adds `editor/EditOverlay.js` (selection box, resize/rotate handles,
  corner handles, drawing previews) in map coordinates with handle sizes
  scaled by 1/zoom. Badges are real `MapShortcut`s (`interactive = false`,
  `forcedState` for the state preview); `editor/HassBridge.js` feeds live
  state into the preview.
- `editor/ToolRouter.js` turns Pointer Events into calls on
  `tools/ShortcutTool.js`, `tools/RoomTool.js`, `tools/WallTool.js`; unclaimed
  drags pan the `core/Camera.js`, the same camera as the card's (there `bindPointers` makes every drag a pan).
- `editor/EditorStateManager.js` holds the floor data, selection, layers
  (rooms / objects / decor / walls) and undo (`HistoryManager.js`).
- `editor/EditorUI.js` owns `ui/Toolbar.js` and `ui/Inspector.js`; the
  inspector shows `ui/RoomPanel.js`, `ui/ShortcutPanel.js` (with
  `SizePanel`, `ActionsPanel`, `StatesPanel`, `ConditionsBuilder`,
  `VacuumPanel`), `ui/WallPanel.js` or `ui/LayerList.js`. Dialogs and toasts
  come from `ui/Dialog.js`; floor, outside-dashboard, recompute, raw-JSON and
  menu-layout dialogs live next to them. On narrow screens the inspector is a
  bottom sheet.

### Shared
`shared/ShortcutGeometry.js` is the one resolver/writer for a badge's frame
per orientation; `OrientationProps.js` the low-level oriented read/write;
`SensorPill.js`, `WallGeometry.js`, `ProgressBar.js`, `Color.js`,
`MapGeometry.js`, `ActionRunner.js`, `ApiManager.js`.

### Cleaning a place said in words
`dynamic_map.clean_area` (#8832) sends a Roborock to "around the dining table", "between the sofa and the TV", "the
corner of the office by the piano" or a room the robot has no name for. `vacuum_area.py` turns the words into at most
five rectangles on the house map, `vacuum_align.py` lays that map over the robot's by the rooms both know by name, and
`vacuum_clean.py` is the service. Nothing about furniture is kept: it is read at each request. Of the robot's map only
the last fit is kept (`.storage/dynamic_map.vacuum_align`); when the map's rooms or zero point changed, the next real
request is refused once, says so, and the new fit is used from then on. `dry_run: true` moves nothing and answers with
the rectangles, `ready` or `why_not`, and a picture. The robot gets `app_zoned_clean` with `[x0, y0, x1, y1, passes]`
in its millimetres, the same command the Xiaomi vacuum map card sends for Roborock. "The side of the living room by the windows"
is the half of the room at that wall; a window or a door belongs to every room whose wall it is in (`Floor.stands_in`), a plural finds the thing, and
several at the same side need no question (#8854).

## Data
Everything lives in `<config>/dynamic_map_data/`: `rooms_floorN.json`,
`shortcuts_floorN.json`, `config_floorN.json` (canvas, floor colour,
rotation mode, flips, walls), `outside.json`, `icons/`. Floors are drawn:
furniture, doors and windows are objects with a drawn `kind`
(`frontend/object_kinds.json`; the list of things is in `docs/house_app.md`). A `bg_floorN.png` is read only on a floor without a canvas. The schema is
unchanged by the 4.0 unification; keys starting with `_` are editor runtime
state and are never saved.

## Rules
- Every source and test file stays at or under 300 lines.
- The card and the editor never render the same thing twice: new visuals go
  into `core/` or `shortcuts/` and both pick them up.
- Verify through the real entry points (`tests/EditorBoot.test.js`,
  `tests/Panel.test.js`) and in a real browser (`scratch/browser_check/`).

## Dependencies
Home Assistant (`http`, `frontend`), PolyBool.js (room split/merge), HACS
layout. Tests: vitest + jsdom (frontend), pytest (backend).
