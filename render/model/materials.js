/**
 * What things are made of. A material has a real colour (the 3D file of a
 * floor, #7714) and is plaster in the From above pictures, except what is
 * `keep`: a screen or a hob is black in both.
 */
import * as THREE from 'three';

const PLASTER = '#f4f3f0', FLOOR = '#ecebe7', ROOM_SHARE = 0.17;

const REAL = {
    wood: '#9a7150', oak: '#d3bb98', dark: '#4b4640', white: '#f3f1ec', fabric: '#8d9a94', cushion: '#a3aea8',
    linen: '#ece8df', duvet: '#9fb0bd', pillow: '#f7f5f0', stone: '#d9d5cc', steel: '#b9bdc0', porcelain: '#fbfbf9',
    leaf: '#7f9b78', soil: '#6b5a4a', rug: '#d8cfc0', line: '#a9a6a0'
};
const KEEP = { black: '#26282b', leaf: '#b7c7ae', soil: '#b9ada0', line: '#cfccc6' };

export function makeMaterials({ real = false } = {}) {
    const made = new Map();
    return (name) => {
        if (!made.has(name)) made.set(name, new THREE.MeshBasicMaterial({ color: (real && REAL[name]) || KEEP[name] || (name[0] === '#' ? name : PLASTER) }));
        return made.get(name);
    };
}

/** A room's floor: plaster with a share of the room's own colour. */
export function floorColor(room) {
    const c = new THREE.Color(FLOOR);
    return `#${(room?.color ? c.lerp(new THREE.Color(room.color), ROOM_SHARE) : c).getHexString()}`;
}
