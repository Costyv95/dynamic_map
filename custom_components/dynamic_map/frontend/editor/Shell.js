/** The markup EditorApp works in: the bar on top, the tabs, the map, the inspector and the shared input lists. */
export const SHELL = `
<div id="dm-app" class="dm-app dm-in-panel">
    <header id="toolbar" class="dm-toolbar"></header>
    <nav id="layers" class="dm-tabs" aria-label="What to edit"></nav>
    <main id="canvas-container" class="dm-map"></main>
    <aside id="inspector" class="dm-inspector"></aside>
</div>
<datalist id="entityList"></datalist>
<datalist id="iconList"></datalist>
<datalist id="serviceList">
    <option value="light.turn_on"></option><option value="light.turn_off"></option><option value="light.toggle"></option>
    <option value="switch.turn_on"></option><option value="switch.turn_off"></option><option value="switch.toggle"></option>
    <option value="script.turn_on"></option><option value="scene.turn_on"></option>
    <option value="fan.turn_on"></option><option value="fan.turn_off"></option>
    <option value="cover.open_cover"></option><option value="cover.close_cover"></option><option value="cover.stop_cover"></option>
    <option value="climate.set_temperature"></option><option value="media_player.media_play_pause"></option>
</datalist>`;
