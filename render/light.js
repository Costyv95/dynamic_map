/**
 * The pictures of one floor, seen straight from above: its colours without
 * light, and for every light (sky, sun, each lamp) how much of it arrives
 * where. Light adds up, so the card makes any evening from these.
 *
 * Soft shadows and smooth edges come from drawing each light many times, a
 * little moved, and taking the mean.
 */
import * as THREE from 'three';
import { mergeAll, meshOf } from './model/merge.js';

const SKY = { passes: 48, shade: 0.27 };              // `shade`: sky light that reaches every corner
const SUN = { passes: 16, from: [-0.45, 0.8, -0.4], soft: 0.045 };
const LAMP_PASSES = 10, COLOR_PASSES = 12;
const GOLDEN = 2.39996;

const quadVertex = 'varying vec2 at; void main(){ at=uv; gl_Position=vec4(position.xy,0.,1.); }';

/** Adds pictures up in full precision. */
class Sum {
    constructor(renderer, w, h) {
        this.renderer = renderer; this.w = w; this.h = h; this.count = 0;
        this.one = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
        this.all = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false });
        this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
            uniforms: { t: { value: this.one.texture }, k: { value: 1 } }, vertexShader: quadVertex,
            fragmentShader: 'uniform sampler2D t; uniform float k; varying vec2 at; void main(){ gl_FragColor=texture2D(t,at)*k; }',
            blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true
        }));
        this.quad.frustumCulled = false;
        this.stage = new THREE.Scene().add(this.quad);
        this.eye = new THREE.Camera();
    }
    clear() { this.renderer.setRenderTarget(this.all); this.renderer.clear(); }
    add(scene, camera, share) {
        const { renderer, w, h } = this, n = ++this.count;
        camera.setViewOffset(w, h, (n * 0.754877) % 1 - 0.5, (n * 0.569840) % 1 - 0.5, w, h);
        renderer.setRenderTarget(this.one);
        renderer.clear();
        renderer.render(scene, camera);
        this.quad.material.uniforms.k.value = share;
        renderer.setRenderTarget(this.all);
        renderer.render(this.stage, this.eye);
    }
    /** RGBA floats, the first row at the top. */
    read() {
        const { w, h } = this, up = new Float32Array(w * h * 4), out = new Float32Array(w * h * 4);
        this.renderer.readRenderTargetPixels(this.all, 0, 0, w, h, up);
        for (let y = 0; y < h; y++) out.set(up.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
        return out;
    }
    dispose() { this.one.dispose(); this.all.dispose(); this.quad.material.dispose(); }
}

function makeRenderer() {
    const renderer = new THREE.WebGLRenderer({ alpha: true });
    renderer.getContext().getExtension('EXT_float_blend');
    renderer.autoClear = false;
    renderer.setClearColor(0, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    return renderer;
}

function cameraAbove({ box, scale }) {
    const w = box.w * scale / 2, h = box.h * scale / 2, camera = new THREE.OrthographicCamera(-w, w, h, -h, 1, 30);
    camera.up.set(0, 0, -1);
    camera.position.set((box.x + box.w / 2) * scale, 20, (box.y + box.h / 2) * scale);
    camera.lookAt(camera.position.x, 0, camera.position.z);
    return camera;
}

const sizeAt = (box, density) => [Math.round(box.w * density), Math.round(box.h * density)];

/** The floor's own colours: { w, h, rgba } in linear light, premultiplied. */
export function drawColor(floor, density) {
    const renderer = makeRenderer(), [w, h] = sizeAt(floor.plan.box, density), scene = new THREE.Scene(), sum = new Sum(renderer, w, h);
    for (const [material, geometry] of floor.painted) scene.add(meshOf(geometry, material));
    sum.clear();
    for (let i = 0; i < COLOR_PASSES; i++) sum.add(scene, cameraAbove(floor.plan), 1 / COLOR_PASSES);
    const rgba = sum.read();
    sum.dispose(); renderer.dispose(); renderer.forceContextLoss();
    return { w, h, rgba };
}

function daylight(scene, plan) {
    const size = Math.hypot(plan.box.w, plan.box.h) * plan.scale / 2 + 0.5, light = new THREE.DirectionalLight('#fff', Math.PI);
    const mid = new THREE.Vector3((plan.box.x + plan.box.w / 2) * plan.scale, 0, (plan.box.y + plan.box.h / 2) * plan.scale);
    Object.assign(light.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: 50 });
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.bias = -0.0006;
    light.shadow.normalBias = 0.02;
    light.castShadow = true;
    light.target.position.copy(mid);
    scene.add(light, light.target);
    return { light, from: (x, y, z) => light.position.set(x, y, z).normalize().multiplyScalar(20).add(mid) };
}

/** Yields { id, w, h, values } for the sky, the sun and each lamp; `values` is the light on every pixel (one channel). */
export function* drawLights(floor, density) {
    const renderer = makeRenderer(), { plan } = floor, [w, h] = sizeAt(plan.box, density), sum = new Sum(renderer, w, h);
    const scene = new THREE.Scene(), camera = cameraAbove(plan);
    const body = meshOf(mergeAll(floor.painted.values()), new THREE.MeshLambertMaterial({ color: '#fff' }));
    body.castShadow = body.receiveShadow = true;
    const beyond = meshOf(new THREE.PlaneGeometry(100, 100).rotateX(-Math.PI / 2).translate(0, -0.02, 0), body.material);
    beyond.receiveShadow = true;   // ground around the house, so its edge has no dark rim
    scene.add(body, beyond);
    const values = () => { const all = sum.read(), out = new Float32Array(w * h); for (let i = 0; i < out.length; i++) out[i] = all[i * 4]; return out; };

    const { light, from } = daylight(scene, plan), everywhere = new THREE.AmbientLight('#fff', SKY.shade * Math.PI);
    scene.add(everywhere);
    light.intensity = (1 - SKY.shade) * Math.PI;
    sum.clear();
    for (let i = 0; i < SKY.passes; i++) {
        const up = Math.sqrt(1 - (i + 0.5) / SKY.passes * 0.93), out = Math.sqrt(1 - up * up);
        from(Math.cos(i * GOLDEN) * out, up, Math.sin(i * GOLDEN) * out);
        sum.add(scene, camera, 1 / SKY.passes);
    }
    yield { id: 'sky', w, h, values: values() };

    scene.remove(everywhere);
    light.intensity = Math.PI;
    sum.clear();
    for (let i = 0; i < SUN.passes; i++) {
        const q = Math.sqrt((i + 0.5) / SUN.passes) * SUN.soft, [x, y, z] = SUN.from;
        from(x + Math.cos(i * GOLDEN) * q, y + Math.sin(i * GOLDEN) * q, z + Math.cos(i * GOLDEN * 1.7) * q);
        sum.add(scene, camera, 1 / SUN.passes);
    }
    yield { id: 'sun', w, h, values: values() };
    scene.remove(light, light.target);
    light.dispose();

    if (floor.full) {   // seen by the lamps' shadows only
        const full = meshOf(floor.full, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
        full.castShadow = true;
        scene.add(full);
    }
    for (const lamp of floor.lamps) {
        const bulb = new THREE.PointLight('#fff', lamp.power * Math.PI, 0, 2), n = Math.max(LAMP_PASSES, lamp.points.length);
        bulb.castShadow = true;
        bulb.shadow.mapSize.set(512, 512);
        Object.assign(bulb.shadow.camera, { near: 0.03, far: 16 });
        bulb.shadow.bias = -0.002;
        bulb.shadow.normalBias = 0.03;
        scene.add(bulb);
        sum.clear();
        for (let i = 0; i < n; i++) {
            const [x, y, z] = lamp.points[i % lamp.points.length], q = lamp.size * Math.sqrt((i + 0.5) / n);
            bulb.position.set(x + Math.cos(i * GOLDEN) * q, y, z + Math.sin(i * GOLDEN) * q);
            sum.add(scene, camera, 1 / n);
        }
        yield { id: lamp.id, w, h, values: values() };
        scene.remove(bulb);
        bulb.dispose();
    }
    sum.dispose(); renderer.dispose(); renderer.forceContextLoss();
}
