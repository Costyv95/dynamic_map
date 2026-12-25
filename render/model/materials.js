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
    leaf: '#7f9b78', soil: '#6b5a4a', rug: '#d8cfc0', line: '#a9a6a0', plaster: '#f1efe9', glass: '#dfeaf0', shade: '#fff1d6'
};
const ROUGH = { steel: 0.35, porcelain: 0.2, glass: 0.05, black: 0.4, stone: 0.6, wood: 0.6, oak: 0.55 };   // else 0.9
const KEEP = { black: '#26282b', leaf: '#b7c7ae', soil: '#b9ada0', line: '#cfccc6' };

const colorOf = (name, own) => own[name] || KEEP[name] || (name[0] === '#' ? name : PLASTER);

function realMaterial(name) {
    const seeThrough = name === 'glass' ? { transparent: true, opacity: 0.25 } : {};
    const m = new THREE.MeshStandardMaterial({ color: colorOf(name, REAL), roughness: ROUGH[name] ?? 0.9, metalness: name === 'steel' ? 0.8 : 0, ...seeThrough });
    m.name = name;
    return m;
}

export function makeMaterials({ real = false } = {}) {
    const made = new Map();
    return (name) => {
        if (!made.has(name)) made.set(name, real ? realMaterial(name) : new THREE.MeshBasicMaterial({ color: colorOf(name, {}) }));
        return made.get(name);
    };
}

/** A room's floor: plaster with a share of the room's own colour. */
export function floorColor(room) {
    const c = new THREE.Color(FLOOR);
    return `#${(room?.color ? c.lerp(new THREE.Color(room.color), ROOM_SHARE) : c).getHexString()}`;
}
