# The house app

The one place the house is stored (#7632). It runs on the docker host (`192.168.1.202:8160`,
container `house`, `house_app/`), and Home Assistant, Portal and the app's own page show and edit
the same house.

| What | Where |
|---|---|
| Current files (floors, rooms, objects, lists, icons) | `/opt/data/house/files`, same names and shapes as before (README, "Data files") |
| Every save: who, when, which files | `/opt/data/house/history.jsonl` |
| Every version of a file, last 500 saves | `/opt/data/house/history/<revision>/` |
| API | the docstring of `house_app/app.py`; bearer token `HOUSE_TOKEN` (Yale project `house`). To only read the 3D files: `HOUSE_MODELS_TOKEN` (Yale project `house-models`) |

## How an edit travels

1. Every editor, in Home Assistant, on the app's page or in Portal, calls the service
   `dynamic_map.save` with the files that changed and the version (sha256) each was read at. The
   integration checks who may write: an administrator, or a user in `house_writers` (the house app's, and
   Portal's), which checked the person first and names them in `by`. Generated drawings and `change_objects` take the same way.
2. `house_link.py` sends the save to the app. All files of a save are written, or none. A save that
   names the version it started from (`base`) is refused when someone else saved in between. The editor then
   offers their version and keeps the refused edits as a draft on that device.
3. The integration copies the changed files into `/config/dynamic_map_data` and tells open maps and editors to
   read again (an editor with unsaved edits only says so). It also follows the app with a waiting read, so a save made elsewhere arrives in about a second.

`/config/dynamic_map_data` is a copy: an edit made there by hand is undone at the next save or
restart. Phone positioning, the card and Portal read that copy, so the map works while the app is
down; only saving fails, and says so. An app that has no floors (a lost disk) is never copied.

## The things in the house

`shortcuts_floorN.json` is the one list of the things on a floor (#7744): furniture, doors, lamps, sensors, appliances.
Every look, the 3D file, the chores and the services read it. One record per thing:

| Field | Meaning |
|---|---|
| `id` | lasting; a rescan or a replacement keeps it |
| `kind` | one of `frontend/object_kinds.json`: its label, usual size, which entities it takes, and whether it is furniture, an opening, a device or clutter. A new kind is one entry there |
| `entity_id`, `entities` | the entity that shows and works it, and more that belong to it. Neither is needed |
| `part_of` | the object this is a part of; a part moves and turns with it |
| `position`, `scaleX`, `scaleY`, `rotation` | in the units of the drawing, like walls and rooms, so correcting the floor's scale moves everything together |
| `above`, `tall`, `size` | metres: height over the floor, own height (both also in the 3D drawing), and the real size of a thing shown as a badge |
| `scanned` | the time of the last scan that saw it. Without it no scan ever did, and it takes more than a scan to remove it |
| `matched` | `{entity_id, why, unconfirmed?}`: the new-device rule linked that entity, and why; `unconfirmed` until a person agrees |
| `source`, `unconfirmed` | `agent` or `scan` when no person put it there; `unconfirmed` until a person says it is right |

**Drawn objects with a device.** A sofa, fridge or door with an `entity_id` is drawn from its size, and its device's badge stands on it
(`shared/DeviceFace.js`). That badge is made when the floor is read (id `<id>~device`) and never saved. A tap on a lock or a valve does nothing.

**Changing them.** The editor, or the service `dynamic_map.change_objects` with a list of operations, all saved together or none:

```yaml
changes:
  - {do: move, id: fur_f2_2_sofa, by: [0.5, 0]}     # metres, x to the right and y down on the map
  - {do: turn, room: Living room, by: 180}          # a whole room, around its middle
  - {do: link, id: fur_f2_9_fridge, entity_id: switch.fridge}
```

The operations are `add`, `move`, `turn`, `resize`, `rename`, `replace`, `link`, `unlink`, `attach`, `copy`, `confirm` and `remove`
(`object_ops.py` says what each takes). `list_objects` finds objects by floor, room, kind, name or entity.

**Places in words.** `add` and `move` take a `place` instead of coordinates: `{near: sofa, side: left}`, `{on: desk}`, `{between: [sofa, tv_unit]}`
or `{room: Office, spot: middle | wall | corner}`. `placing.py` lists the places that could be meant, the best first, and takes the first where the
whole thing is inside the room and on nobody else's floor space (`needs_floor` in `object_kinds.json`: a rug and a ceiling light need none, a
door needs its swing). A full room refuses, unless `tight: true`. Sides are those seen by somebody who looks at the thing's front. Wherever an id
is asked for, a name or kind that only one object has will do; `room` beside it says where to look, and several matches are answered with their ids.

**For other agents.** Read with `list_objects` (a short list also says what stands beside each object, on which side and how far). Write with `own_only: true`
unless a person asked you to change what is theirs: it refuses to touch anything a person placed, kept or changed. What you add is marked on every
map: a dashed outline, and for whoever may edit a "?" that asks Keep or Remove (`card/Unconfirmed.js`). Niffty does all this with her tool `house_objects`
(ha_agent, `niffty_core/crates/tools`): anyone but a guest may have her pencil something in or take that back; changing a person's things follows the
same rule as the editor, so an admin is asked unless one is signed in.

**A new device.** Three minutes after a device is added to Home Assistant (named and given a room by then) a rule looks for the thing it is
(`device_match.py`): kind, room, shared name, and without a room where its Bluetooth is heard. One free thing well ahead of the others is linked
at once, marked with a "?" on the map (Right or Undo) and told to the phones in `dynamic_map: ask:`, with the reason. Otherwise the phones get
one question with a lettered picture: a free thing, a new one, a part of a thing that has a device, or not on the map. At most three questions
are open at a time (`new_devices.py`). Things a scan found are candidates like all others; a thing whose entity is gone from Home Assistant is free again.
`dynamic_map.new_devices` lists what waits and the things that look like a device and have none; `dynamic_map.answer_device` answers for a person.
Without `ask:` nothing of this runs. Android shows only the first three buttons: use an iPhone. The first start takes every device as known.
`ha_tests/` tries it in a real Home Assistant, in a venv of its own: `uv venv --python 3.14 V && uv pip install --python V/bin/python
pytest-homeassistant==<the house's HA version> habluetooth numpy pillow && V/bin/python -m pytest --asyncio-mode=auto ha_tests`.

**Scanned again.** A scan is compared with the house, never written over it (`rescan.py`, #7749). `compare(floors, found, clear, scan, scope)` takes what
a scan found (kind, place and size in metres, already lined up with the house) and which places it saw well, and answers with a plan: clear changes,
questions, and what stays unseen with the reason. A recognized thing keeps its id, name, devices, parts and settings (`scan_match.py`). What a person
placed or kept moves or goes only with a yes, and all sure moves of such things are one question. Not seen is not gone: a sensor, a plug or a strip of
light is never missed, nor is anything whose place was out of view. What has a device is always asked about before it goes, and its parts stay.
The scope is the house, `{floor}`, `{room}`, or `{id}` for one object or one part; `checked()` applies a plan and refuses any change outside of it.
`worth_filming()` lists what the next scan should look at. `like` in `object_kinds.json` says which kinds a scan easily takes for each other.
Before that, `scan_fit.py` lays the scanned walls onto the map: which room, which way round (doors and windows decide), and how many of the map's
metres one real metre is (`stretch`). A map whose scale was a guess gets the measured one (`metres_per_unit`) first: things keep their place on the
drawing, and only then their sizes can be compared. One scale is wrong for all floors alike, as they stand on each other. `sure` is False when another
room or way round fits nearly as well.
`house_scale.py` checks that scale with the things in the house: a counter, a door or a bathtub is made in a `standard` size (`object_kinds.json`), so
together they say how far off the map is, and which of them do not fit the rest. The service `dynamic_map.house_scale` tells it to any agent, and with
`correct: true` puts all floors right in one save; a scan's `measured` stretch is used when the things agree with it and refused when they contradict it.
Not connected yet: the program that finds the things in a recording (#7666) calls both.

**Who did what.** The app compares every save with the one before and logs each object that changed in
`/opt/data/house/objects.jsonl` (`house_app/object_log.py`): when, who, and how (`hand`, `agent`, `scan`, `system`, `undo`).
No caller has to report anything. `object_history` reads the log; `undo_object_change` takes back one save, or one object of it, and
is refused when the object was changed again since.

## Its own page

`https://house.tailad1bae.ts.net` (house.home.lan leads there) is the map and the editor without Home Assistant's interface or Portal:
`frontend/page/`, built into `house_app/web` by `deploy.sh`. You sign in with Yale: home_net's gate stands in
front, and Yale decides who may use it (Access, People: tick House map). Whoever may open it may edit.

Home Assistant knows the page as one user, **House app** (not an admin, listed in `house_writers`). Its token,
`HA_TOKEN`, stays in the app. `ha_proxy.py` passes the websocket and the few paths the card needs on under `/ha`,
after asking the gate whose session the browser's cookie is (port 8160 is open on the LAN, so a header proves
nothing), and only for requests from the page itself. It writes the person's address into every save, so the history
says who. An open page is asked again every 10 minutes and closes when the sign-in has ended.

## One map, three hosts

The card and the editor never know where they run. The card opens the editor in its own place and
takes it away again (`card/EditButton.js`). A host gives them:

| | Home Assistant | The app's page | Portal |
|---|---|---|---|
| `hass` (states, services, `fetchWithAuth`, `callApi`) | its own | `page/hass.js`, over `/ha` | its map program's adapter |
| Colours | Home Assistant's theme | `page/index.html` | its theme, mapped to `--dm-*` (`THEME.md`) |
| `card.editorUrl`, the editor's file, for a person who may edit | not set: the sidebar has the editor | `/app/dynamic-map-panel.js` | when its core says this screen may, or may ask (#7671) |
| `dm-editing` (`{open}`), the card's event as the editor opens and closes | not used | not used | asks an admin's phone, reads the entity list, and gives the right back |
| `hass.saveHint`, shown while a save waits | not set | not set | that an admin must approve it on their phone (#7671) |
| `hass.entityList`, `[{id, name}]` to pick from, when `states` has only some | not set | not set | from its core, after its check (#7671) |

Anything else a host would need to know about the map belongs in the card or the editor, once.

## Operate

- Deploy the app: `house_app/deploy.sh`, from a clean checkout of `origin/main`. Home Assistant: `scratch/deploy.sh`.
- Home Assistant's configuration: `dynamic_map: {house_url: "http://192.168.1.202:8160", house_token: !secret house_token, house_writers: [<user ids of House app and, once its check is live, Portal>]}`.
- Go back to files in Home Assistant: remove those two lines and restart. The copy is complete.
- Bring back an old version: copy it from `history/<revision>/` to `files/` and restart the container.
- Backup: the flow `ha_agent/map-snapshot` commits the files to git every night.

## Looks

The map can be drawn in more than one way: Pictures (each device's own artwork), Drawing (ink lines, one round icon per device, a room yellow while a lamp in it is on) and From above (the floor in 3D seen from the ceiling, lit by the lamps that are on). The button on the map switches; each screen keeps its own choice, and `look: drawing` in the card's config sets the first one. A look is a set of drawing rules in `frontend/core/Looks.js`; taps, chores, people and alerts are the same in all of them.

### Walls, doors and windows

A wall is saved unbroken. A door or window is a piece of furniture standing in it, and every look (Pictures, Drawing, From above, the 3D files) cuts the wall where the piece is now: `shared/Openings.js`. So a door is moved, added or deleted like any other piece, and nobody draws gaps. A door cuts only a wall it runs along and lies within about 25 cm of.

### From above

`render/` builds each floor in 3D from its walls, rooms, furniture and lamps, and draws two pictures: the colours without light, and a sheet with one grey picture per light (sky, sun, each lamp) of how much of it arrives where. Light adds up, so the card (`core/AboveCanvas.js`) makes any evening from them on the graphics card, with each lamp's real colour and brightness, and redraws only when a lamp or the sun changes.

- `above_floorN_lights.json` names the state of the floor it was drawn from (`shared/Above.js`, `aboveKey`). After an edit that moves something, the card shows Drawing until the new pictures are there; it does the same on a screen that cannot draw them.
- The app signals `house.saved` 20 s after the last save, and the Flows flow `dynamic_map/map-pictures` (`flows/`) draws the floors that changed. It also runs every night. By hand: `flows run dynamic_map/map-pictures`.
- Pictures are not kept in the history: they can be drawn again.
- To look at a change in the drawing code: `node render/render.mjs --dir IN OUT --floor N`, where IN holds a floor's three json files.
- How high a lamp hangs is not in the map: `render/model/lamps.js` decides by the name of its picture.

### The house in 3D

The same flow also makes one 3D file per floor, for whoever wants to walk or fly through the house (first user: Portal's drone screensaver, #7722). `render/model/real.js` builds it: true sizes and heights, real colours, doors standing open, stairs with a hole above them. Binary glTF 2.0, metres, y up.

- `GET /api/house/models` lists the files with their sha256; `GET /api/house/models/floorN.glb` is the file (`house_app/models.py`). They stay in the house app: not in git, not in Home Assistant, no history.
- Every room, ceiling, wall, door, window, lamp and piece of furniture is a node with its own origin: `room_ID`, `ceiling_ID`, `wall_ID`, `door_ID`, `window_ID`, `lamp_ID`, `furniture_ID`, under `floor_N`. The ids are the map's, so a name stays the same when the floor is drawn again. The node's `extras` say what it is (`kind`, `id`, `name`, a lamp's `points` and `power`).
- The files of one house share one zero point, so loading them all gives the whole house. `model` in `config_floorN.json` places a floor (its keys: `render/model/real.js`), and `metres_per_unit` gives its scale. The map's editor keeps both and does not show them.
- The map knows no heights. `asset.extras` says which numbers are estimates; the scan (#7666) replaces them.
- To look at one: `node render/render.mjs --dir IN OUT --floor N` also writes `OUT/floorN.glb`.

## Recordings of the house (#7666)

https://house.tailad1bae.ts.net/scan takes a zipped recording of the iPhone app Stray Scanner (video, depth, camera positions) in pieces, and goes on after a lost connection (`house_app/scans.py`, `frontend/page/scan.js`). The page is for the first bench, and leads to Portal for the rest.

- Stored on .202 in `/opt/data/house-scans`, outside the house's data and its backup: it is private and must never reach git. The app looks inside the zip and refuses what is no recording.
- Then it signals `house.scanned`, and the flow `dynamic_map/scan-received` copies the file to the desktop (`~/.local/share/house-scans`) and wakes `ha_dev`.
- Pieces may come in any order, several at once and twice: every answer says what is there (`got`), and once the recording is whole and kept `done`.
- **Scan a room** in the map's menu, and under More in the editor (`editor/ui/ScanDialog.js`), film where the host can: Portal's iPhone app, which sets `card.scan` (Safari cannot read the depth sensor). The house app's own page sets `card.scanPage` instead: there the menu opens `/scan`, whose button opens Portal. Portal's side is `programs/map/components/map/mapScan.js` and `apps/mobile` HouseScan*.swift.
- That app has no sign-in here. It gets a pass from `dynamic_map.scan_pass` (for who manages the house): an address and a signed text that open one recording's name for a day (`house_app/scan_pass.py`, #7842). Same pieces, `Authorization: Bearer PASS`.
- Its recording is the same zip plus `roomplan.json` (Apple's walls, doors, windows and furniture, in the same coordinates as the camera positions) and `scan.json` (floor, axes, length).
- A broken upload leaves a `.part` file there; delete it by hand when nobody goes on with it.
