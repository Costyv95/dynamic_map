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

1. The editor, a floor deletion, a generated drawing or the `save_shortcut` service calls Home
   Assistant's `dynamic_map` integration, which checks who may write.
2. `house_link.py` sends the save to the app. All files of a save are written, or none. A save that
   names the version it started from (`base`) is refused when someone else saved in between.
3. The integration copies the changed files into `/config/dynamic_map_data` and tells open maps to
   read again. It also follows the app with a waiting read, so a save made elsewhere arrives in about a second.

`/config/dynamic_map_data` is a copy: an edit made there by hand is undone at the next save or
restart. Phone positioning, the card and Portal read that copy, so the map works while the app is
down; only saving fails, and says so. An app that has no floors (a lost disk) is never copied.

## Operate

- Deploy the app: `house_app/deploy.sh`, from a clean checkout of `origin/main`. Home Assistant: `scratch/deploy.sh`.
- Home Assistant's configuration: `dynamic_map: {house_url: "http://192.168.1.202:8160", house_token: !secret house_token}`.
- Go back to files in Home Assistant: remove those two lines and restart. The copy is complete.
- Bring back an old version: copy it from `history/<revision>/` to `files/` and restart the container.
- Backup: the flow `ha_agent/map-snapshot` commits the files to git every night.
