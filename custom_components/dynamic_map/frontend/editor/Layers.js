/**
 * What the editor edits, one kind at a time: the tabs (ui/LayerBar.js), and
 * the words the sheet's head uses for each (ui/SheetHead.js). A layer without
 * a tab is opened from More.
 */
export const LAYERS = [
    { id: 'objects', tab: 'Devices', icon: 'plug', title: 'Devices', add: 'Add a device' },
    { id: 'decor', tab: 'Furniture', icon: 'sofa', title: 'Furniture', add: 'Add furniture' },
    { id: 'rooms', tab: 'Rooms', icon: 'rooms', title: 'Rooms', add: 'Draw a room' },
    { id: 'walls', tab: 'Walls', icon: 'wall', title: 'Walls', add: 'Draw a wall' },
    { id: 'proxies', title: 'Bluetooth proxies' }
];

export const layer = (id) => LAYERS.find(l => l.id === id) || LAYERS[0];
