/** The line icon (Icons.js) that stands for an entity in a list: by what it measures, else by its domain. */
const BY_CLASS = {
    temperature: 'thermometer', humidity: 'water', moisture: 'water', illuminance: 'sun', power: 'bolt', energy: 'bolt', battery: 'battery',
    co2: 'cloud', pm25: 'cloud', gas: 'cloud', carbon_monoxide: 'cloud', motion: 'person', occupancy: 'person', presence: 'person',
    door: 'door', opening: 'door', garage_door: 'door', window: 'window', smoke: 'flame', safety: 'alert', problem: 'alert'
};
const BY_DOMAIN = {
    light: 'bulb', switch: 'plug', fan: 'fan', input_boolean: 'power', cover: 'window', lock: 'lock', climate: 'thermometer',
    media_player: 'music', vacuum: 'robot', person: 'person', device_tracker: 'person', scene: 'bulb', script: 'play'
};

export function entityIcon(id, deviceClass) {
    return BY_CLASS[deviceClass] || BY_DOMAIN[String(id || '').split('.')[0]] || 'gauge';
}
