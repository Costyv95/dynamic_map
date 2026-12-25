# Dynamic Floorplan Map

A Home Assistant custom integration that turns your floor plan into a live, interactive SVG map — with a built-in visual editor in the HA sidebar. Draw rooms, place device shortcuts, and control your home spatially from any dashboard, wall tablet, or the companion app.

Since 4.0 the editor renders with the card's own SVG code, so what you see while editing is exactly what the dashboard shows, and it runs as a native Home Assistant panel (no iframe) that works on phones and in the Companion app.

## Features

- **Interactive map card** (`custom:custom-svg-map`) — rooms light up with their entities, shortcuts show live state (lights, sensors, vacuum, media), auto-rotation fits any screen orientation, pinch/pan/zoom.
- **Native sidebar editor** — draw, split, merge and reshape room polygons; place and style shortcut objects; undo/redo; no external tools required. The live preview is the card itself (same SVG renderer, live entity state).
- **Editor layers** — the editor edits one layer at a time (🏠 **Rooms** / 📍 **Objects** / 🪴 **Decor** / 🧱 **Walls**); the other layers dim and stop taking clicks. Room drawing and reshaping are on while the Rooms layer is active. `Delete`/`Backspace` removes the selection (undoable); the inspector's Delete buttons ask first.
- **Two layouts, plain words** — the card shows a landscape layout on wide screens and a portrait layout on phones. In the object's *Size & position* panel choose whether edits apply to **Both layouts**, **Landscape** or **Portrait**; a *Copy* button syncs one onto the other. Width, height and rotation are in map units with an aspect lock.
- **Editor helpers** — `Shift`-click selects several objects: drag them together, align or spread them from the inspector, match their size, delete them at once. Alignment guides snap a dragged badge to other badges and room centres/edges (hold `Alt` to drag freely); arrow keys nudge the selection (`Shift` = 10 units); `Esc` clears it. A room linked to an HA area offers **Add N devices as objects**, placing badges for the area's unplaced devices. Floors can be renamed (⋯ menu). The Save button turns amber while there are unsaved changes; a local draft survives a reload and the editor offers to restore it.
- **Phone friendly** — the inspector becomes a bottom sheet on narrow screens, handles grow for touch, and the editor opens on the portrait layout when held upright.
- **Bluetooth proxies** — the 📡 **Proxies** layer lists every proxy Bermuda knows (from `/api/dynamic_map/fingerprints`). Press *Place*, tap the spot where the proxy physically sits, drag to fine-tune, Save. Stored per floor as `ble_proxies: [{id: <proxy MAC>, name, position: [x%, y%]}]` in `config_floorN.json`, in the same map percent as calibration spots, for position estimation.
- **Offline proxy alerts** — `binary_sensor.<proxy>_offline` (device class *problem*) per Bermuda proxy, attached to the proxy's device so it sits in its room: once every entity of the proxy has been unavailable for 2 minutes, the card shows a red room alert ("Office Proxy offline") until it is back.
- **Radio map** — once proxies are placed and a floor has 6+ calibration spots, a multi-wall path-loss model per proxy (`radio_model.py`: log distance vs. log map distance and room boundaries crossed) predicts what every proxy should hear across the floor. Its per-room gaps compete with the fingerprints' (best of the two wins), it places the dot in rooms that have no spots of their own, and inside a room it is averaged with the fingerprint estimate. Leave-one-out on 26 floor-2 spots: right room 13 → 16 of 26, median error 23 → 19 map-%.
- **Walls** — draw architectural walls as thick polylines: click ✏️ Draw Wall, click corners on the map (segments snap to horizontal/vertical within 10° — hold `Shift` for a free angle), `Enter` commits, `Esc` cancels. Drag a corner handle to reshape, drag the body to move; per-wall thickness and color. Walls are pure scenery — the card strokes them above the rooms and below decor, and they never take a tap.
- **Room panel** — tapping a room (default `zoom` action) opens a glass panel with everything in the room's Home Assistant area: lights and switches as toggles (dimmable lights get a brightness slider), covers/locks/media/vacuum buttons, a climate stepper, sensor values, an *All off* button while anything is on, a *Needs attention* list, the area's scenes and scripts as chips, and a 24-hour temperature chart with a time axis (touch or hover it to read the exact time and value). Unavailable devices are listed last without controls. On phones it is a bottom sheet that keeps the room visible above it (drag the grip to expand). Set `room_panel: false` to turn it off, `room_panel_max: 20` to show more rows.
- **Controls beside the map** — one row on top (floors, outside weather, search, one menu) and one at the foot (*Lights / Climate / Chores*, and what the chosen one can do), the same for every look and host. Nothing lies on a room, every target is at least 44 px, and narrow cards give the actions a line of their own. The menu holds what is seldom needed: edit, calibrate positions, how the map is drawn and turned, and the outside values a narrow row has no space for.
- **Turn off N lights** — in *Lights*, a button at the foot counts the lights that are on and switches them all off after a second tap (`lights_off_button: false` hides it).
- **Quick actions** — buttons at the foot of the map in *Lights*, edited in the editor (⋯ → Quick actions, stored in `quick_actions.json`) or in the card config as `quick_actions:` with `{name, icon, service, data, confirm}` or the shorthand `{entity: switch.pump}` (toggle, chip lit while on).
- **Out-of-season objects hide** — with [ha_tools](https://github.com/Costyv95/ha_tools) installed, the card hides every object and quick-action chip whose entity ha_tools lists as out of position (labels such as `Cooling: On` while the Cooling dial is Off). ha_tools decides; the card subscribes to `ha_tools/hidden/subscribe`. Without ha_tools nothing is hidden, and the editor always shows everything.
- **Search** — the magnifier in the top row finds any badge, room or device of a linked area across all floors. Picking a result switches the floor if needed, zooms to the badge (pulsing it) or the room, and opens the room panel.
- **Room alerts** — a badge in a room's corner counts open doors/windows (amber), leak, smoke, gas, carbon-monoxide, safety and problem alarms (red) and robot vacuum to-dos (indigo: add water, empty the dirty tank, clean the sensors, replace brushes/filter, dock or robot errors) in its area; the robot's items land in the room of its badge (or its area, or the room its "current room" sensor names) and get a *Done* button that resets the consumable. The robot's entities are found through Home Assistant's registry (by translation key, on both the robot and its dock), so renamed entities still report their to-dos. Tap it to zoom to the room and see the list under *Needs attention*; each row opens the entity's more-info dialog. At the foot, a line explains the badges while any is visible. `room_alerts: false` turns it off; `room_alerts: {unavailable: true}` (or a list like `[open, danger, unavailable]`) also counts unavailable devices (grey).
- **Aligned robot map** — the integration republishes each Roborock map as an image entity (e.g. `image.saros_20x_home_aligned`): trimmed to the part that is actually drawn, padded out to a landscape shape so it fills a card, and carrying its own `calibration_points` and `rooms` attributes. Point the Xiaomi vacuum map card at that one entity for both the picture and the calibration and it stays aligned by itself, including after the robot re-maps your home:
  ```yaml
  type: custom:xiaomi-vacuum-map-card
  entity: vacuum.saros_20x
  vacuum_platform: Roborock
  map_source: {camera: image.saros_20x_home_aligned}
  calibration_source: {entity: image.saros_20x_home_aligned, attribute: calibration_points}
  ```
  In `configuration.yaml`, `vacuum_maps: false` turns the entities off and `vacuum_map_aspect: 1.34` pads to a different shape (`false` keeps the trimmed shape).
- **Chores** — with the Crumbs integration (`sensor.crumbs_house_chores`, or `chores_entity:`) a *Chores* tab appears at the foot. Chores mode dims the devices, colours each room by its chores (jam red: late, amber: due soon or today, green: nothing due; rooms with no Crumbs room stay plain) and badges the count due. A room is matched by its HA area id, else by the area's or the room's name. Tapping a room lists its chores with status and "last done N d ago · who". On cards at least 600 px wide the list is a fixed column on the left and the room is framed beside it; phones keep the bottom sheet. A *who's doing it* switch (at the foot, remembered per device) picks the person, and each chore's Done button credits them via `crumbs.complete_chore`. Every chore also has a mark on the map, without opening a room, coloured by its freshness (Crumbs `state`): green ✓ done recently (first 20% of its cycle), gray not due yet, yellow ! in the last 20% (due day included), red ! late. A chore about a piece of furniture (title keywords → furniture kind, e.g. bedsheets → bed, tub → bathtub, closets → wardrobe, windows → the room's window) sits on that object; the rest line up under the room's name. On the overview a mark tap opens its room; in the open room it credits the picked person like Done. The legend's red *N late* chip lists every late chore in the house, grouped by room, with Done buttons; a room heading on the shown floor opens that room. Older sensors without `state` get the same rule from `last_done`, `every_days`, `due` and `late_days`. `default_mode: chores` starts there, `chores: false` removes it, and `mode_toggle: false` hides the tabs so a host can drive them with `card.setMapMode('lights'|'climate'|'chores')`; every change fires `dm-mode-change` (`detail.mode`).
- **Climate** — a tab at the foot once the house has a temperature sensor: every room is coloured from cool blue to warm red across `temperature_range: [16, 28]` and badged with its reading, which comes from the room's `temperature_entity`, a sensor badge in the room, or a room sensor of its area (never a gadget's own battery or chip). Climate devices stay in view, the others step back.
- **Room actions** — tap a room to smoothly zoom into it (making its shortcuts easy to tap), toggle its light (or all lights in its HA area), open more-info, or select rooms for vacuum segment cleaning. Configurable per card and per room.
- **Outside** — outdoor data in the top row (a weather entity for temperature and conditions, humidity, pollen, wind). Managed from the editor, stored in `outside.json`.
- **Drawn floors** — every floor is vector data you build in the editor: walls (centre-line polylines with a thickness), rooms (polygons linked to HA areas), and furniture, doors and windows drawn from a kind and a size (`shared/Furniture.js`: sofa, bed, dining table with chairs, wardrobe, kitchen counter, bathtub, stairs, door with its swing, window, and more). Nothing is scanned or traced from a picture, so the plan stays sharp at any zoom and takes the host's colours (see `THEME.md`). Floors are auto-discovered; ＋ in the editor adds one as a blank canvas (`canvas: {w, h}` in `config_floorN.json`), and 🎨 sets its floor colour.

> **Auto-discovery caveat:** if your card config lists `floors: [...]` explicitly, newly added floors will NOT appear until you add them there — or simply remove the `floors:` line to let the card discover floors from the backend.
- **Theme-aware** — the card follows your HA theme (light/dark); the editor follows your OS theme.

## Installation (HACS)

1. HACS → Integrations → Custom Repositories → add this repo as **Integration**.
2. Install **Dynamic Floorplan Map** and restart Home Assistant.
3. Add to `configuration.yaml`:

```yaml
dynamic_map:
  # Optional: enables the editor's "✨ Generate texture" button (Claude-drawn
  # object artwork). Two backends, first one configured wins:
  #  - a claude-agent service (headless Claude Code on your subscription,
  #    see https://github.com/Costyv95/home_net claude-agent/):
  # texture_sidecar_url: http://192.168.1.202:8098
  # texture_sidecar_token: !secret claude_agent_token   # claude-agent bearer token
  #  - or the paid Anthropic API. ALWAYS reference a !secret for the key:
  # anthropic_api_key: !secret anthropic_api_key
  # texture_model: claude-opus-4-8
```

4. Restart HA. A **Map Editor** entry appears in the sidebar (admin only). It is a native panel: it uses your HA session directly, also in the Companion app.
5. Add the card resource (Settings → Dashboards → Resources): `/dynamic_map_ui/custom-svg-map.js` (JavaScript Module).

## Card configuration

```yaml
type: custom:custom-svg-map
# All options are optional:
default_floor: 2          # floor shown first
floors: [1, 2]            # omit to auto-discover from saved data
floor_names:              # switcher labels (default "Floor N")
  1: Ground
  2: Upstairs
room_tap_action: zoom     # zoom | toggle | area_toggle | more-info | none
vacuum_entity: vacuum.silvester
outside_bar: true         # set false to hide the outside dashboard on this card
```

**Outside dashboard**: open the editor → *🌤️ Outside Dashboard* and add items. Each item is
`{entity_id, icon?, name?, unit?, attribute?}` — weather entities automatically show a condition
icon plus the current temperature, numeric sensors show their value with the entity's (or an
overridden) unit, and tapping a chip opens the entity's more-info dialog. Items live in
`dynamic_map_data/outside.json` and apply to every floor.

`room_tap_action`:
- `zoom` (default) — animates the camera into the room so its shortcuts are large and easy to tap. Tap the room again, the room-name pill, or the background to zoom back out; pinch/wheel zooming out also releases the focus.
- `toggle` — toggles the room's configured entity; if the room has no entity but is linked to an HA area, toggles the area's lights.
- `area_toggle` — always toggles the linked HA area's lights.
- `more-info` — opens the HA more-info dialog for the room entity.
- `none` — taps are ignored.

Any shortcut color (base, per-state, sensor pill) accepts the special value `entity` — it resolves live to the bound light's current `rgb_color`, so e.g. a bulb glows in whatever color the light is showing. A room can override the card-level action with its own `tap_action` (set via Raw JSON in the editor, or in `rooms_floorN.json`).

## Data files

Everything lives in `<config>/dynamic_map_data/`:

| File | Content |
|---|---|
| `rooms_floorN.json` | Room polygons (percent coordinates), names, colors, HA `area_id`/`entity_id` links |
| `shortcuts_floorN.json` | The things in the house, one record each: `kind`, linked entity or `entities`, `part_of`, per-orientation position and scale, states, actions (`docs/house_app.md`, "The things in the house") |
| `config_floorN.json` | Per-floor `canvas` {w, h} (map units), floor colour, rotation mode, flips, and the `walls` array (polylines: `points` in percent of the canvas, `thickness` in map units, `color`) |
| `bg_floorN.png` | Only on floors made before floors were drawn (no `canvas`): read as the background, never written. The editor's 🎨 dialog can retire it. |
| `icons/` | Custom icon images offered in the editor |

### Reading and changing the things in the house (services)

`dynamic_map.list_objects`, `change_objects`, `object_history` and `undo_object_change` work in metres and
by room, kind or name, and log who did what (`docs/house_app.md`). Use these for new work; the four
below change a badge's stored record as it is.

### Editing one shortcut (services)

For agents and scripts that should change one object, not save the whole file (#4873):

| Service | Data | Reply |
|---|---|---|
| `dynamic_map.list_shortcuts` | `floor` | `{floor, shortcuts: [{id, name, type, entity_id?, parent?, description?}]}` |
| `dynamic_map.get_shortcut` | `floor`, `id` | `{shortcut}`: the whole stored object |
| `dynamic_map.save_shortcut` | `floor`, `shortcut` | `{shortcut, created}` |
| `dynamic_map.delete_shortcut` | `floor`, `id` | `{deleted}`: pass it back to save to undo |

`save_shortcut` adds the object when its `id` is missing or unknown (it then needs `name`, `type` and `position`, given as `[x, y]` in map % for both layouts or as `{horizontal, vertical}`; `scaleX`/`scaleY` default to 1). Otherwise it changes only the keys given: `config` merges one level deep, `null` removes a key, and `_` runtime keys are dropped. A new `entity_id` must exist and a `parent` must be a room on that floor. Open cards reload through the `dynamic_map/data/subscribe` feed. An editor open on the older version follows, or refuses to save over it.

### Where the files are kept

Without further configuration, in `/config/dynamic_map_data`. With `house_url` and `house_token`, in the [house app](docs/house_app.md), and that folder is a copy of it.

## Security model

All `/api/dynamic_map/*` endpoints require Home Assistant authentication. The editor saves with the service `dynamic_map.save`, and a host that shows its page only some entities gets the list to pick from (names and areas, no states) from `dynamic_map.list_entities`. Both are open to **admins** and to the user ids listed in `dynamic_map: house_writers:` (the house app's and Portal's, which check the person first). `save` only accepts the known file names — it cannot write arbitrary files — and refuses a save based on a version that is no longer current. `save_shortcut` and `delete_shortcut` are open to admins and to the user ids listed in `dynamic_map: shortcut_writers:` (for a non-admin agent such as Niffty Core); a call without a user is refused.

## Development

Frontend tests (vitest):

```bash
cd custom_components/dynamic_map/frontend
npm install
npm test
```

Backend unit tests (no HA install needed):

```bash
python -m pytest tests/
```

Rules: every source and test file stays under 300 lines (`scratch/check_lines.sh`); new visuals go into `frontend/core/` or `frontend/shortcuts/` so the card and the editor both pick them up.

Real-browser checks (card, standalone editor, and the panel inside a throwaway Home Assistant container) are scripted in `scratch/browser_check/` — see its README. Deployment to a live box: `scratch/deploy.sh` (builds the frontend into two files in a temp dir, rsyncs, and restarts HA core only when Python changed).

Docs: [house app](docs/house_app.md) · [architecture](docs/project.md) · [module map](docs/map.md) · [decision records](docs/history.md) · [textures & style recipe](docs/textures.md) · [use cases & roadmap](docs/use_cases.md) · [sidecar](docs/server.md)
