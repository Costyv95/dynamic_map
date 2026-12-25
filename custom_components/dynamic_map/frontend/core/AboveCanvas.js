/**
 * The graphics-card half of the From above look: one canvas that shows a
 * floor's colours times the sum of its lights (shared/Above.js). It knows
 * nothing of the house; it draws when it is given other light, and an idle map costs nothing.
 */
const MAX_LIGHTS = 48;

const VERTEX = `#version 300 es
out vec2 at;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); at = vec2(p.x + 1., 1. - p.y) / 2.; gl_Position = vec4(p, 0, 1); }`;

const FRAGMENT = `#version 300 es
precision highp float; precision mediump sampler2DArray;
uniform sampler2D colors; uniform sampler2DArray lights; uniform vec3 light[${MAX_LIGHTS}]; uniform int layer[${MAX_LIGHTS}]; uniform int count;
in vec2 at; out vec4 result;
vec3 soften(vec3 x) { vec3 over = max(x - .7, 0.); return min(x, .7) + .3 * (1. - exp(-over / .3)); }
vec3 encode(vec3 c) { return mix(1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, c * 12.92, step(c, vec3(.0031308))); }
void main() {
    vec4 c = texture(colors, at); vec3 sum = vec3(0);
    for (int i = 0; i < count; i++) { float v = texture(lights, vec3(at, float(layer[i]))).r; sum += v * v * light[i]; }
    result = vec4(encode(soften(c.rgb * sum)) * c.a, c.a);
}`;

/** Whether this browser has the graphics the look needs; asked once. */
let able = null;
export function canDrawAbove() {
    if (able === null) {
        try {
            const gl = document.createElement('canvas').getContext('webgl2');
            able = !!gl;
            if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
        } catch (e) { able = false; }
    }
    return able;
}

function program(gl) {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`the look's shader failed: ${gl.getProgramInfoLog(p)}`);
    return p;
}

function smooth(gl, target, min) {
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

export class AboveCanvas {
    /** `about` as in shared/Above.js; `onLost()` when the graphics card takes the canvas away. */
    constructor(about, onLost) {
        this.about = about;
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'dm-above-picture';
        this.canvas.addEventListener('webglcontextlost', () => { if (!this.closed) onLost(); });
    }

    /** Hand both pictures (blobs) to the graphics card. */
    async load({ color, light }) {
        const { w, h, cols } = this.about.light, plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
        const [colors, sheet] = await Promise.all([createImageBitmap(color, plain), createImageBitmap(light, plain)]);
        const count = Math.min(this.about.lights.length, MAX_LIGHTS);
        const layers = await Promise.all(Array.from({ length: count }, (_, i) => createImageBitmap(sheet, (i % cols) * w, Math.floor(i / cols) * h, w, h)));
        if (this.closed) return;
        this.canvas.width = colors.width;
        this.canvas.height = colors.height;
        const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
        if (!gl) throw new Error('no WebGL2');
        const p = this.program = program(gl);
        gl.useProgram(p);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, colors);
        smooth(gl, gl.TEXTURE_2D, gl.LINEAR);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R8, w, h, count);
        layers.forEach((layer, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RED, gl.UNSIGNED_BYTE, layer));
        smooth(gl, gl.TEXTURE_2D_ARRAY, gl.LINEAR);
        gl.uniform1i(gl.getUniformLocation(p, 'colors'), 0);
        gl.uniform1i(gl.getUniformLocation(p, 'lights'), 1);
        [colors, sheet, ...layers].forEach(b => b.close());
    }

    /** Draw with one [r, g, b] per light; the ones that give nothing cost nothing. */
    draw(light) {
        const { gl, program: p } = this;
        if (!gl || this.closed) return;
        const on = light.map((c, i) => ({ c, i })).filter(({ c, i }) => i < MAX_LIGHTS && Math.max(...c) > 0.0005);
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.uniform1i(gl.getUniformLocation(p, 'count'), on.length);
        if (on.length) {
            gl.uniform3fv(gl.getUniformLocation(p, 'light'), on.flatMap(({ c }) => c));
            gl.uniform1iv(gl.getUniformLocation(p, 'layer'), on.map(({ i }) => i));
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    close() {
        this.closed = true;
        this.canvas.remove();
        this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    }
}
