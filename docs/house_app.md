# The house app

The one place the house is stored (#7632). It runs on the docker host (`192.168.1.202:8160`,
container `house`, `house_app/`), and Home Assistant, Portal and the app's own page show and edit
the same house.

| What | Where |
|---|---|
| Current files (floors, rooms, objects, lists, icons) | `/opt/data/house/files`, same names and shapes as before (README, "Data files") |
| Every save: who, when, which files | `/opt/data/house/history.jsonl` |
| Every version of a file, last 500 saves | `/opt/data/house/history/<revision>/` |
| API | the docstring of `house_app/app.py`; bearer token `HOUSE_TOKEN` (Yale project `house`) |

## How an edit travels

1. Every editor, in Home Assistant, on the app's page or in Portal, calls the service
   `dynamic_map.save` with the files that changed and the version (sha256) each was read at. The
   integration checks who may write: an administrator, or Portal's user (`house_writers`), whose core
   checked the person and names them in `by`. Generated drawings and `save_shortcut` take the same way.
2. `house_link.py` sends the save to the app. All files of a save are written, or none. A save that
   names the version it started from (`base`) is refused when someone else saved in between. The editor then
   offers their version and keeps the refused edits as a draft on that device.
3. The integration copies the changed files into `/config/dynamic_map_data` and tells open maps and editors to
   read again (an editor with unsaved edits only says so). It also follows the app with a waiting read, so a save made elsewhere arrives in about a second.

`/config/dynamic_map_data` is a copy: an edit made there by hand is undone at the next save or
restart. Phone positioning, the card and Portal read that copy, so the map works while the app is
down; only saving fails, and says so. An app that has no floors (a lost disk) is never copied.

## Its own page

`https://house.home.lan` is the map and the editor without Home Assistant's interface or Portal:
`frontend/page/`, built into `house_app/web` by `deploy.sh`. You sign in with your Home Assistant
account; the page never sees `HOUSE_TOKEN`. Caddy passes Home Assistant's paths (sign-in, websocket,
`/api/dynamic_map`, the map's files) to Home Assistant under the same address, so an edit takes the
way above and only administrators get the pencil that opens the editor.

## One map, three hosts

The card and the editor never know where they run. The card opens the editor in its own place and
takes it away again (`card/EditButton.js`). A host gives them:

| | Home Assistant | The app's page | Portal |
|---|---|---|---|
| `hass` (states, services, `fetchWithAuth`, `callApi`) | its own | `page/hass.js` | its map program's adapter |
| Colours | Home Assistant's theme | `page/index.html` | its theme, mapped to `--dm-*` (`THEME.md`) |
| `card.editorUrl`, the editor's file, for a person who may edit | not set: the sidebar has the editor | `/app/dynamic-map-panel.js` | not set yet (#7665) |
| `hass.saveHint`, shown while a save waits | not set | not set | that an admin must approve it on their phone (#7671) |
| `hass.entityList`, `[{id, name}]` to pick from, when `states` has only some | not set | not set | from its core, after its check (#7671) |

Anything else a host would need to know about the map belongs in the card or the editor, once.

## Operate

- Deploy the app: `house_app/deploy.sh`, from a clean checkout of `origin/main`. Home Assistant: `scratch/deploy.sh`.
- Home Assistant's configuration: `dynamic_map: {house_url: "http://192.168.1.202:8160", house_token: !secret house_token, house_writers: [<Portal's user id>]}`.
- Go back to files in Home Assistant: remove those two lines and restart. The copy is complete.
- Bring back an old version: copy it from `history/<revision>/` to `files/` and restart the container.
- Backup: the flow `ha_agent/map-snapshot` commits the files to git every night.
