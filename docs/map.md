> Updated 2026-09-11 with the 4.0 unification (ADR 013).

# Dynamic Map Project Map

## Overview
A Home Assistant custom integration: an interactive SVG floorplan card plus a
visual editor. Since 4.0 the card and the editor render through the same
scene code; the editor is a native HA custom panel.

## Module topology

- **`custom_components/dynamic_map/`** - the integration package
  - `__init__.py` - views, static paths, custom panel registration.
  - `views.py` - authenticated REST API (`/api/dynamic_map/*`, reads); `house_service.py` - `dynamic_map.save`, how every editor saves.
  - `storage.py` - filename rules, floor discovery, payload validation (tested in `tests/`; the house app uses it too).
  - `house_link.py` - where a save goes, and how Home Assistant follows the house app.
  - `texture_gen.py` - Claude-drawn object artwork.
- **`house_app/`** - the service that owns the house's files (`docs/house_app.md`).
- **`frontend/`**
  - `build.mjs` - builds the card and the editor panel into one file each; what is deployed.
  - `custom-svg-map.js` - the Lovelace card element (composition only).
  - `dynamic-map-panel.js` - the HA custom panel element (shadow root, `hass` in).
  - `editor.js` - `EditorApp`, mounted by the panel in `editor/Shell.js`'s markup.
  - **`page/`** - the house app's own page: `hass.js` is its connection to Home Assistant.
  - **`core/`** - shared scene: `Viewport.js` (pure math), `MapScene.js` (SVG builder), `RoomStyles.js`, `Camera.js` (pointer-event viewBox camera).
  - **`shortcuts/`** - badge compositor: `MapShortcut.js`, `ShortcutLayout.js`, `ShortcutRender.js`, `ShortcutGlow.js`, `ShortcutFx.js`, `ShortcutDefs.js`, `ShortcutInteractions.js`, `ShortcutDeps.js`, `ConditionEvaluator.js`, `TemplateEvaluator.js`, `components/` renderers.
  - **`card/`** - card-only. `chrome/`: the frame round the map (`Frame.js`: slots in the top row and the foot) and the controls that fill it (`Controls.js` lists them; `Menu.js` draws the menu, `MenuItems.js` is what is in it). `modes/`: Lights, Climate, Chores as one list (`MapModes.js`), the rooms' badges and Climate. `chores/`: everything of Chores. Beside them `RoomPanel.js`, `RoomFocus.js`, `PresenceLayer.js`, `Editing.js`, `OverlayManager.js` + `overlay/` (per action type).
  - **`editor/`** - `EditorCanvas.js`, `EditOverlay.js`, `ToolRouter.js`, `tools/` (Shortcut / Room / Wall), `HitTest.js`, `EditorStateManager.js`, `HistoryManager.js`, `EditorUI.js`, `ui/` (toolbar, inspector, panels, dialogs, dom helpers).
  - **`shared/`** - `FloorPlan.js` (a floor's canvas and plate), `Furniture.js` (parametric furniture, doors, windows), `ShortcutGeometry.js` (badge frame per orientation), `OrientationProps.js`, `SensorPill.js`, `WallGeometry.js`, `Openings.js` (doors and windows cut out of the walls), `ProgressBar.js`, `Color.js`, `MapGeometry.js`, `ActionRunner.js`, `HassApi.js` + `ApiManager.js` (the editor's one door to its host).
  - **`tests/`** - vitest + jsdom; `EditorBoot.test.js` and `Panel.test.js` boot the real entries.
- **`scratch/`** - `deploy.sh`, `check_lines.sh` (300-line rule), `browser_check/` (headless Chrome harness, see its README).
- **`docs/`** - `project.md` (architecture), `history.md` (ADRs), `plan_unification.md`, `todo.md`.

## Key entry points
1. Card: `frontend/custom-svg-map.js`
2. Panel: `frontend/dynamic-map-panel.js` -> `editor.js` (`EditorApp`)
3. Backend: `custom_components/dynamic_map/__init__.py`

## Hotspots
- `shortcuts/ShortcutLayout.js` - the state > config > default precedence for every visual key; change with a test.
- `shared/ShortcutGeometry.js` - the only place that converts width/height into the stored scales.
- `editor/EditorCanvas.js#refresh` - decides between a cheap update and a full scene rebuild.
