// Live 3D night-forest hero (sample).
// A real-time WebGL world: thousands of lit moss, leaf and spore particles with depth of field,
// drifting mist, a refractive glass malseography mark and a few glowing butterflies.
// Assets: none downloaded. The moss, grass and fern shapes are generated in this file, so there
// are no third-party models or licences to credit. Three.js is MIT-licensed.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildPlace, BASE_D } from './journey-places.js';
import { bindOrbitInput } from './works-orbit.js';
import { buildLake } from './lake-place.js';
// the way in: the code has arrived; the first world's pictures fill the rest of the line as they load
window.__plSet?.(0.22);
THREE.DefaultLoadingManager.onProgress = (url, loaded, total) => window.__plSet?.(0.22 + 0.7 * loaded / Math.max(total, 8));

const host = document.getElementById('world-gl');
const stillImg = document.getElementById('world-still');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = Math.min(window.innerWidth, window.innerHeight) < 700 || /Mobi|Android/i.test(navigator.userAgent);

const probe = document.createElement('canvas');
if (!(probe.getContext('webgl2'))) {
    document.documentElement.classList.add('no-webgl');
    throw new Error('WebGL2 not available, showing the still image');
}

// ---------- renderer, scene, camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
host.appendChild(renderer.domElement);

const BG = new THREE.Color(0x040b0c);
const scene = new THREE.Scene();
scene.background = BG;
const pmrem = new THREE.PMREMGenerator(renderer);
// a dark studio with a few soft light strips: the glass stays clear, and its edges catch the light
const envScene = new THREE.Scene();
envScene.background = new THREE.Color(0x020606);
[[0, 6, -2, 10, 1.2, 0xbff3ff, 4], [-6, 1, 2, 1.0, 8, 0x9fe8d8, 3], [6, 2, 1, 1.0, 7, 0xffd9a0, 3.5], [0, -5, 3, 12, 0.8, 0x4fa7a0, 1.5]].forEach(([x, y, z, w, h, c, k]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m);
});
const envTex = pmrem.fromScene(envScene, 0.02).texture;

const camera = new THREE.PerspectiveCamera(mobile ? 58 : 42, 1, 0.1, 800);
const CAM_BASE = new THREE.Vector3(0, 1.2, 15);
const LOOK = new THREE.Vector3(0, -0.6, 0);

// a tiny seeded random, so the forest is the same on every visit
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;

// soft value noise for the terrain
function noise2(x, z) {
    const s = Math.sin(x * 0.31 + z * 0.17) * 0.6 + Math.sin(x * 0.11 - z * 0.23) * 0.9
        + Math.sin(x * 0.53 + z * 0.41 + 1.3) * 0.35 + Math.cos(z * 0.07 + x * 0.05) * 1.2;
    return s;
}
const ground = (x, z) => -5.2 + noise2(x, z) * 0.9 + Math.max(0, Math.abs(x) - 5) * 0.18 - Math.max(0, z - 4) * 0.1;

// ---------- particles ----------
const BASE_N = mobile ? 34000 : 95000, COUNT = BASE_N;   // the flowers are real 3D flowers now (see below), not points
const pos = new Float32Array(COUNT * 3);
const col = new Float32Array(COUNT * 3);
const size = new Float32Array(COUNT);
const kind = new Float32Array(COUNT);    // 0 moss, 1 foliage, 2 spore, 3 dew glint
const phase = new Float32Array(COUNT);

const PAL = {
    moss: [[0.16, 0.30, 0.13], [0.30, 0.45, 0.16], [0.44, 0.55, 0.20], [0.20, 0.38, 0.30], [0.55, 0.62, 0.26]],
    leaf: [[0.10, 0.26, 0.20], [0.18, 0.40, 0.33], [0.36, 0.58, 0.50], [0.52, 0.70, 0.62], [0.30, 0.44, 0.18]],
    gold: [[1.0, 0.82, 0.45], [0.95, 0.70, 0.32]],
    fern: [[0.30, 0.55, 0.32], [0.42, 0.66, 0.36], [0.55, 0.74, 0.40], [0.26, 0.50, 0.42], [0.62, 0.78, 0.48]],
    dew: [[0.75, 0.92, 1.0], [0.62, 0.86, 0.90], [0.95, 1.0, 0.95]]
};
const pick = a => a[(rnd() * a.length) | 0];

// ---- plant shapes, built in code: moss cushions, grass tufts and fern fronds ----
// a stable hash, so each blade and frond keeps its own shape for every particle that samples it
const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const clearing = (x, z) => Math.hypot((x - 0.6) / 4.5, (z + 4.5) / 3.2);   // the open, lit glade under the mark

// moss cushions: soft domes, packed in patches, leaving dark gaps between them
const cushions = [];
for (let tries = 0; cushions.length < (mobile ? 520 : 1100) && tries < 20000; tries++) {
    const x = gauss() * 20, z = -32 + Math.pow(rnd(), 0.75) * 40;
    if (noise2(x * 1.3 + 3.0, z * 1.3) < -0.6 + rnd() * 0.8) continue;
    const R = 0.22 + Math.pow(rnd(), 2) * (clearing(x, z) < 1 ? 0.5 : 1.0);
    cushions.push({ x, z, y: ground(x, z), R, hr: 0.45 + rnd() * 0.45 });
}
// grass tufts: thin arching blades, mostly around the glade and between the cushions
const tufts = [];
for (let i = 0; i < (mobile ? 70 : 140); i++) {
    const x = gauss() * 16, z = -28 + Math.pow(rnd(), 0.8) * 34;
    tufts.push({ x, z, y: ground(x, z), h: 0.8 + rnd() * 1.3, n: 6 + ((rnd() * 10) | 0), id: i });
}
// ferns: crowns of arching fronds framing the glade and filling the sides
const ferns = [];
for (let i = 0; i < (mobile ? 10 : 16); i++) {
    const side = i % 2 ? 1 : -1;
    const x = i < 10 ? side * (2.6 + rnd() * 4.5) : side * (6 + rnd() * 9);
    const z = i < 10 ? -9 + rnd() * 9 : -20 + rnd() * 14;
    ferns.push({ x, z, y: ground(x, z), L: 2.4 + rnd() * 1.8, n: 7 + ((rnd() * 3) | 0), rot: rnd() * 6.28, id: i });
}

// ---- the forest's frame: tall old trees at the sides, branches and hanging strands overhead, a canopy with a gap for the light,
//      and glowing flowers around the glade (all built here, as points, like the rest of the forest) ----
const trees = [];
for (let k = 0; k < (mobile ? 4 : 6); k++) for (const side of [-1, 1]) {
    const x = side * (5.8 + k * 2.1 + rnd() * 1.4), z = -2.5 - k * 3.6 - rnd() * 2.5;
    trees.push({ x, z, y: ground(x, z) - 0.3, R: 0.42 + rnd() * 0.38 - k * 0.03, top: 15 + rnd() * 4, lean: -side * (0.5 + rnd() * 0.9), side, id: 40 + trees.length });
}
// a trunk's centre at height fraction u: leaning in towards the glade as it rises
const trunkAt = (tr, u) => [tr.x + tr.lean * u * u, tr.y + (tr.top - tr.y) * u, tr.z + Math.sin(tr.id + u * 2) * 0.3 * u];
const branches = [];
trees.forEach((tr, ti) => { const n = 2 + (ti % 2);
    for (let b = 0; b < n; b++) { const u = 0.45 + b * 0.16 + rnd() * 0.08, o = trunkAt(tr, u);
        branches.push({ o, dx: -tr.side * (2.2 + rnd() * 3.2), dy: 0.6 + rnd() * 1.4, dz: (rnd() - 0.5) * 2.5, droop: 0.8 + rnd() * 1.2, id: ti * 7 + b }); } });
// strands of leaves hanging from the branches, each ending in a small glowing bead
const strands = [];
branches.forEach(br => { for (let s = 0; s < 2; s++) { const u = 0.3 + rnd() * 0.7;
    const x = br.o[0] + br.dx * u, y = br.o[1] + br.dy * u - br.droop * u * u, z = br.o[2] + br.dz * u;
    strands.push({ x, y, z, L: 0.8 + rnd() * 2.0, id: strands.length }); } });
const canopy = [];
for (let i = 0; i < (mobile ? 60 : 120); i++) {
    let x = gauss() * 15; if (x > -1.2 && x < 4.4) x += x < 1.6 ? -3.6 : 3.6;      // a gap where the light comes down
    canopy.push({ x, y: 6.2 + rnd() * 3.5 + Math.abs(x) * 0.1, z: -4 - rnd() * 18, R: 0.8 + rnd() * 1.6 });
}
const flowers = [];
for (let tries = 0; flowers.length < (mobile ? 50 : 110) && tries < 4000; tries++) {
    const x = gauss() * 9 + 0.6, z = -4.5 + gauss() * 7, c = clearing(x, z);
    if (c < 0.9 || c > 2.6) continue;
    flowers.push({ x, z, y: ground(x, z) + 0.15 + rnd() * 0.35, R: 0.07 + rnd() * 0.07, n: 5 + ((rnd() * 2) | 0), rot: rnd() * 6.28, gold: rnd() < 0.25 });
}
const PALX = { bark: [[0.09, 0.11, 0.09], [0.13, 0.14, 0.11], [0.07, 0.10, 0.10], [0.16, 0.20, 0.13]], petal: [[0.92, 1.0, 0.96], [0.80, 0.96, 0.90], [0.96, 0.98, 1.0]] };
function extra(i) {
    const r = 0.95;   // the trees, branches and canopy now come from the painted forest behind; only the glowing flowers are built here
    let x, y, z, c, s, k = 1, lit = 1;
    if (r < 0.2) {
        // moss: points on the trunk's skin, flaring into roots at its foot, with moss low down on the side towards the glade
        const tr = trees[(rnd() * trees.length) | 0], u = Math.pow(rnd(), 2.0) * 0.22, a = rnd() * 6.283;
        const [cx0, cy0, cz0] = trunkAt(tr, u), flare = 1 + 1.6 * Math.pow(1 - Math.min(1, u * 9), 2) * (0.6 + 0.4 * Math.sin(a * 5 + tr.id));
        const rr = tr.R * (1 - u * 0.45) * flare * (0.94 + 0.12 * Math.sin(a * 9 + u * 40 + tr.id)) * 1.04;   // just on the bark's skin
        x = cx0 + Math.cos(a) * rr; z = cz0 + Math.sin(a) * rr; y = cy0;
        const towards = Math.max(0, -Math.cos(a) * tr.side);
        c = pick(PAL.moss); s = 0.03 + rnd() * 0.03; k = 0; lit = 0.3 + 0.8 * towards;
    } else if (r < 0.52) {
        // branches: arcs reaching in over the glade, leaves clustered along their outer half
        const br = branches[(rnd() * branches.length) | 0], u = rnd();
        const bx = br.o[0] + br.dx * u, by = br.o[1] + br.dy * u - br.droop * u * u, bz = br.o[2] + br.dz * u;
        if (u < 0.35 || rnd() < 0.25) { x = bx + gauss() * 0.06; y = by + gauss() * 0.06; z = bz + gauss() * 0.06; c = pick(PALX.bark); s = 0.03 + rnd() * 0.02; k = 0; lit = 0.5; }
        else { const sp = 0.5 + u * 0.6; x = bx + gauss() * sp; y = by + gauss() * sp * 0.5 - 0.15; z = bz + gauss() * sp; c = pick(PAL.leaf); s = 0.03 + rnd() * 0.03; lit = 0.5 + 0.5 * rnd(); }
    } else if (r < 0.66) {
        // hanging strands, swaying, a bead of light at each tip
        const st = strands[(rnd() * strands.length) | 0], u = Math.pow(rnd(), 0.8);
        x = st.x + Math.sin(u * 3 + st.id) * 0.12 * u + gauss() * 0.13; y = st.y - st.L * u + gauss() * 0.05; z = st.z + gauss() * 0.13;
        if (u > 0.97) { c = rnd() < 0.5 ? pick(PAL.gold) : pick(PAL.dew); s = 0.04 + rnd() * 0.03; k = 3; }
        else { c = pick(PAL.leaf); s = 0.022 + rnd() * 0.02; lit = 0.55 + 0.4 * u; }
    } else if (r < 0.88) {
        // the canopy: dark leaf masses overhead, edged with light where the sky shows through
        const cp = canopy[(rnd() * canopy.length) | 0], az = rnd() * 6.283, up = rnd() * 2 - 1, rr = cp.R * Math.cbrt(rnd());
        x = cp.x + Math.cos(az) * Math.sqrt(1 - up * up) * rr; y = cp.y + up * rr * 0.55; z = cp.z + Math.sin(az) * Math.sqrt(1 - up * up) * rr;
        c = rnd() < 0.5 ? pick(PAL.fern) : pick(PAL.leaf); s = 0.04 + rnd() * 0.045; lit = 0.45 + 0.6 * Math.max(0, -up) + (rr > cp.R * 0.75 ? 0.45 : 0);
    } else {
        // glowing flowers: little rings of pale petals around a warm heart
        const f = flowers[(rnd() * flowers.length) | 0];
        if (rnd() < 0.2) { x = f.x + gauss() * 0.02; y = f.y + 0.01; z = f.z + gauss() * 0.02; c = pick(PAL.gold); s = 0.03; }
        else { const p = (rnd() * f.n) | 0, a = f.rot + p / f.n * 6.283, d = f.R * (0.35 + 0.65 * rnd());
            x = f.x + Math.cos(a) * d; y = f.y + Math.sin(d * 8) * 0.01; z = f.z + Math.sin(a) * d * 0.8; c = f.gold ? [1.0, 0.86, 0.6] : pick(PALX.petal); s = 0.026 + rnd() * 0.014; }
        k = 3; c = c.map(v => v * 0.85);
    }
    const v = (0.6 + rnd() * 0.4) * (k === 3 ? 1 : lit);
    pos.set([x, y, z], i * 3); col.set([c[0] * v, c[1] * v, c[2] * v], i * 3);
    size[i] = s; kind[i] = k; phase[i] = rnd() * 6.283;
}

for (let i = 0; i < COUNT; i++) {
    if (i >= BASE_N) { extra(i); continue; }
    const r = rnd();
    let x, y, z, c, s, k, lit = 1;
    if (r < 0.42) {
        // moss: points on the skin of a cushion, lighter on top, in shade low on the sides
        const m = cushions[(rnd() * cushions.length) | 0];
        const az = rnd() * 6.283, up = Math.sqrt(rnd());
        const ring = Math.sqrt(1 - up * up), d = 0.92 + rnd() * 0.08;
        x = m.x + Math.cos(az) * ring * m.R * d; z = m.z + Math.sin(az) * ring * m.R * d;
        y = m.y + up * m.R * m.hr * d;
        c = pick(PAL.moss); s = 0.022 + rnd() * 0.03; k = 0; lit = 0.35 + 0.75 * up;
    } else if (r < 0.6) {
        // grass: along a blade that rises and arches over
        const tf = tufts[(rnd() * tufts.length) | 0];
        const b = (rnd() * tf.n) | 0;
        const ang = hash(tf.id, b) * 6.283, lean = 0.25 + hash(b, tf.id) * 0.7, hb = tf.h * (0.55 + hash(tf.id + 7, b) * 0.6);
        const bx = tf.x + Math.cos(ang * 1.7) * 0.14, bz = tf.z + Math.sin(ang * 1.7) * 0.14;
        const t = Math.pow(rnd(), 0.8);
        x = bx + Math.cos(ang) * lean * hb * t * t; z = bz + Math.sin(ang) * lean * hb * t * t;
        y = tf.y + hb * (t - 0.35 * lean * t * t);
        c = pick(PAL.leaf); s = (0.026 - t * 0.016) + rnd() * 0.008; k = 1; lit = 0.45 + 0.7 * t;
    } else if (r < 0.93) {
        // ferns: a rachis arching out of the crown, with leaflets that shrink toward the tip
        const f = ferns[(rnd() * ferns.length) | 0];
        const fr = (rnd() * f.n) | 0;
        const az = f.rot + fr / f.n * 6.283 + (hash(f.id, fr) - 0.5) * 0.5;
        const L = f.L * (0.75 + hash(fr, f.id) * 0.4), rise = 0.75 + hash(f.id + 3, fr) * 0.4;
        const u = Math.pow(rnd(), 0.85);
        const dx = Math.cos(az), dz = Math.sin(az);
        const rx = f.x + dx * L * u, rz = f.z + dz * L * u, ry = f.y + L * (rise * u - 0.95 * u * u);
        if (rnd() < 0.14) { x = rx; y = ry; z = rz; s = 0.02 + rnd() * 0.01; lit = 0.6; }
        else {
            const side = rnd() < 0.5 ? -1 : 1, v = rnd();
            const pl = 0.3 * L * Math.pow(1 - u, 0.7) * Math.min(1, u * 5);
            const px = -dz * side, pz = dx * side;
            x = rx + (px * 0.9 + dx * 0.35) * pl * v; z = rz + (pz * 0.9 + dz * 0.35) * pl * v;
            y = ry - 0.25 * pl * v * v;
            s = 0.024 + rnd() * 0.02; lit = 0.55 + 0.55 * (1 - v) * (1 - u * 0.5);
        }
        c = pick(PAL.fern); k = 1; lit = 0.5 + lit * 0.7;
    } else if (r < 0.975) {
        // spores and dust drifting in the air
        x = gauss() * 20; y = -4 + rnd() * 14; z = -30 + rnd() * 40;
        c = rnd() < 0.3 ? pick(PAL.gold) : pick(PAL.dew); s = 0.014 + rnd() * 0.026; k = 2;
    } else {
        // dew glints sitting on the moss
        const m = cushions[(rnd() * cushions.length) | 0];
        const az = rnd() * 6.283, up = 0.4 + rnd() * 0.6, ring = Math.sqrt(1 - up * up);
        x = m.x + Math.cos(az) * ring * m.R; z = m.z + Math.sin(az) * ring * m.R; y = m.y + up * m.R * m.hr + 0.02;
        c = pick(PAL.dew).map(v => v * 0.7); s = 0.015 + rnd() * 0.022; k = 3;
    }
    // patches of light and shadow across the forest floor
    const patch = Math.min(1, Math.max(0, (noise2(x * 0.9 - 5.0, z * 0.9 + 2.0) + 1.2) / 2.6));
    const v = (0.55 + rnd() * 0.45) * (k === 0 ? (0.3 + 0.9 * patch * patch) * lit : k === 1 ? (0.6 + 0.5 * patch) * lit : 1);
    pos.set([x, y, z], i * 3); col.set([c[0] * v, c[1] * v, c[2] * v], i * 3);
    size[i] = s; kind[i] = k; phase[i] = rnd() * 6.283;
}
const pgeo = new THREE.BufferGeometry();
pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
pgeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
pgeo.setAttribute('size', new THREE.BufferAttribute(size, 1));
pgeo.setAttribute('kind', new THREE.BufferAttribute(kind, 1));
pgeo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));

const U = {
    uTime: { value: 0 },
    uScale: { value: 1 },
    uFocus: { value: 14 },
    uMouse: { value: new THREE.Vector3(0, 0, 999) },
    uPull: { value: 0 },
    uBg: { value: BG },
    uPool: { value: new THREE.Vector3(0.6, -4.4, -4.5) },
    uBeam: { value: new THREE.Vector3(4.6, 0, -3) }
};
const pmat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: /* glsl */`
        attribute vec3 color; attribute float size; attribute float kind; attribute float phase;
        uniform float uTime, uScale, uFocus, uPull; uniform vec3 uMouse, uPool, uBeam;
        varying vec3 vCol; varying float vBlur; varying float vKind; varying float vDepth; varying float vLit;
        void main() {
            vec3 p = position;
            // gentle life: leaves sway, spores drift upward and wander
            float t = uTime;
            if (kind < 1.5) { p.x += sin(t * 0.7 + phase + p.y * 0.4) * 0.03 * (kind + 0.3); p.y += sin(t * 0.9 + phase) * 0.015; }
            else if (kind < 2.5) {
                p.y = mod(position.y + t * 0.12 + phase, 14.0) - 4.0;
                p.x += sin(t * 0.3 + phase * 2.0) * 0.6; p.z += cos(t * 0.25 + phase) * 0.4;
            }
            // particles part around the cursor
            vec3 d = p - uMouse;
            float near = exp(-dot(d, d) / 5.5) * uPull;
            p += normalize(d + vec3(0.0001)) * near * 1.6;

            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            float depth = -mv.z;
            // depth of field: out-of-focus particles grow into soft bokeh discs
            float blur = clamp(abs(depth - uFocus) / (uFocus * 0.6), 0.0, 2.0);
            vBlur = blur;
            float s = size * (1.0 + blur * 1.6);
            bool spore = kind > 1.5 && kind < 2.5;
            // spores are fine stars: they barely grow out of focus, and twinkle instead
            if (spore) s = size * (0.8 + blur * 0.3) * (0.85 + 0.35 * sin(t * (1.2 + fract(phase) * 1.5) + phase * 5.0));
            else if (kind > 1.5) s *= 1.0 + 0.4 * sin(t * 2.0 + phase * 5.0);
            gl_PointSize = min(s * uScale / depth, spore ? 7.0 : 48.0);
            gl_Position = projectionMatrix * mv;

            // light: a cool pool of light on the forest floor, a warm shaft from the canopy, and mist with distance
            float pool = 1.3 / (1.0 + dot(p - uPool, p - uPool) * 0.22);
            vec2 bd = vec2(p.x - (uBeam.x + p.y * 0.18), p.z - uBeam.z);
            float beam = exp(-dot(bd, bd) / 7.0) * smoothstep(-6.0, 6.0, p.y);
            float rim = 0.3 + 0.5 * smoothstep(-6.0, 3.0, p.y);
            vec3 c = color * rim;
            c += color * vec3(0.55, 0.95, 1.0) * pool * 0.9;
            c += vec3(1.0, 0.78, 0.45) * beam * 0.4 * (0.4 + color.g);
            if (kind > 2.5) c *= 1.2 + pool * 1.5; else if (kind > 1.5) c *= 0.7 + pool;
            vLit = pool + beam;
            vCol = c;
            vKind = kind;
            vDepth = depth;
        }`,
    fragmentShader: /* glsl */`
        uniform vec3 uBg;
        varying vec3 vCol; varying float vBlur; varying float vKind; varying float vDepth; varying float vLit;
        void main() {
            vec2 q = gl_PointCoord * 2.0 - 1.0;
            float r2 = dot(q, q);
            if (r2 > 1.0) discard;
            // in focus: a tiny lit sphere; out of focus: a soft flat bokeh disc
            vec3 n = vec3(q.x, -q.y, sqrt(1.0 - r2));
            float diff = 0.55 + 0.45 * dot(n, normalize(vec3(-0.3, 0.7, 0.6)));
            float spec = pow(max(dot(n, normalize(vec3(-0.25, 0.55, 0.8))), 0.0), 24.0);
            float sharp = clamp(1.0 - vBlur, 0.0, 1.0);
            vec3 c = vCol * mix(1.0, diff, sharp) + spec * sharp * (0.25 + vLit * 0.4);
            float a = mix(0.35 / (1.0 + vBlur * 2.0), 1.0, sharp) * smoothstep(1.0, mix(0.55, 0.92, sharp), r2);
            if (vKind > 1.5 && vKind < 2.5) { a = smoothstep(1.0, 0.0, r2) * 0.9 / (1.0 + vBlur * 1.2); c *= 0.55 + 0.9 * exp(-r2 * 6.0); }
            else if (vKind > 1.5) a = max(a, 0.5 * smoothstep(1.0, 0.0, r2));
            // mist swallows the far forest
            float fog = 1.0 - exp(-pow(max(vDepth - 8.0, 0.0) * 0.045, 1.6));
            c = mix(c, uBg * 1.6 + vec3(0.02, 0.05, 0.06), fog);
            gl_FragColor = vec4(c, a);
            #include <colorspace_fragment>
        }`,
    transparent: false,
    alphaToCoverage: true,
    depthWrite: true
});
const points = new THREE.Points(pgeo, pmat);
points.frustumCulled = false;
scene.add(points);

// ---------- mist, light pool and god rays (soft billboards) ----------
function fbmCanvas(sz, soft) {
    const cv = document.createElement('canvas'); cv.width = cv.height = sz;
    const g = cv.getContext('2d');
    const img = g.createImageData(sz, sz);
    const rr = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
    const vn = (x, y) => {
        const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
        const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
        const a = rr(xi, yi), b = rr(xi + 1, yi), c = rr(xi, yi + 1), d = rr(xi + 1, yi + 1);
        return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
    };
    for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
        let v = 0, amp = 0.5, f = 4 / sz;
        for (let o = 0; o < 5; o++) { v += vn(x * f, y * f) * amp; amp *= 0.5; f *= 2; }
        const dx = x / sz - 0.5, dy = y / sz - 0.5;
        const fall = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 2);
        const a = Math.pow(v, soft) * Math.pow(fall, 1.4);
        const i = (y * sz + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
const mistTex = fbmCanvas(mobile ? 128 : 192, 0.9);
const mists = [];
const mistDefs = [];
for (let i = 0; i < (mobile ? 7 : 12); i++) {
    mistDefs.push({ x: (rnd() - 0.5) * 18, y: -4.6 + rnd() * 2.2, z: 5 - i * 3.2, w: 18 + rnd() * 16, h: 4 + rnd() * 5,
        c: [0x6fa9ad, 0x4f8d8f, 0x9fd3d6, 0x3e7476][i % 4], o: 0.045 + rnd() * 0.04 });
}
mistDefs.forEach((m, i) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(m.w, m.h),
        new THREE.MeshBasicMaterial({ map: mistTex, color: m.c, transparent: true, opacity: m.o, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    mesh.position.set(m.x, m.y, m.z);
    mesh.userData = { ...m, ph: i * 1.7 };
    scene.add(mesh); mists.push(mesh);
});
function radial(stops) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const pool = new THREE.Mesh(new THREE.PlaneGeometry(16, 16),
    new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(170,230,240,0.22)'], [0.3, 'rgba(90,170,190,0.12)'], [0.65, 'rgba(50,120,130,0.04)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
pool.rotation.x = -Math.PI / 2 + 0.25; pool.position.set(0.6, -4.6, -4.5);
scene.add(pool);
// light shafts from the canopy: long soft additive planes
const shaftTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
    const g = cv.getContext('2d');
    const gx = g.createLinearGradient(0, 0, 64, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)'); gx.addColorStop(0.5, 'rgba(255,255,255,1)'); gx.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gx; g.fillRect(0, 0, 64, 256);
    g.globalCompositeOperation = 'destination-in';
    const gy = g.createLinearGradient(0, 0, 0, 256);
    gy.addColorStop(0, 'rgba(0,0,0,0.9)'); gy.addColorStop(0.7, 'rgba(0,0,0,0.35)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gy; g.fillRect(0, 0, 64, 256);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const shafts = [];
[[4.4, 0.18, 3.2, 0.08], [5.8, 0.22, 1.8, 0.06], [2.8, 0.14, 2.2, 0.04], [7.0, 0.26, 2.6, 0.04]].forEach(([x, tilt, w, o], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 22),
        new THREE.MeshBasicMaterial({ map: shaftTex, color: 0xffd99a, transparent: false, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    m.position.set(x, 5, -5 - i * 0.8); m.rotation.z = tilt;
    m.userData = { o, ph: i * 2.3 };
    scene.add(m); shafts.push(m);
});

// the forest itself: Maleesa's night forest picture, far behind the live plants, always filling the view
const backTex = new THREE.TextureLoader().load('assets/journey/forest-back.webp'); backTex.colorSpace = THREE.SRGBColorSpace;
const back = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: backTex, depthWrite: false, toneMapped: false, fog: false }));
back.position.set(0, -5.2, -40); back.renderOrder = -10; scene.add(back);
// low mist lying in bands between the trees and over the glade
for (let i = 0; i < (mobile ? 4 : 7); i++) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(30 + rnd() * 20, 3 + rnd() * 2.5),
        new THREE.MeshBasicMaterial({ map: mistTex, color: [0x8fc8c6, 0x6fa9ad, 0xa8dcd8][i % 3], transparent: true, opacity: 0.07 + rnd() * 0.05, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const m = { x: (rnd() - 0.5) * 10, y: -4.9 + rnd() * 1.2, z: -6 - i * 5, o: mesh.material.opacity };
    mesh.position.set(m.x, m.y, m.z); mesh.userData = { ...m, ph: 9 + i * 2.3 }; scene.add(mesh); mists.push(mesh);
}
// more light from the canopy gap: wider, softer shafts
[[4.6, 0.2, 5.0, 0.05], [6.4, 0.24, 3.6, 0.045], [3.0, 0.16, 2.6, 0.03]].forEach(([x, tilt, w, o], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 26),
        new THREE.MeshBasicMaterial({ map: shaftTex, color: i % 2 ? 0xbfe8dc : 0xffe0a8, transparent: false, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    m.position.set(x, 6, -8 - i * 1.5); m.rotation.z = tilt;
    m.userData = { o, ph: 5 + i * 1.9 };
    scene.add(m); shafts.push(m);
});
// a still pool in the glade, holding the blue light and a soft reflection of the mark's glow
// the mark's light lying on the ground: no rings, no edge, just a soft uneven glow fading into the plants and mist
const softGlow = (() => {
    const cv = document.createElement('canvas'), N = 256; cv.width = cv.height = N; const g = cv.getContext('2d'), img = g.createImageData(N, N);
    const rr = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
    const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
        const a = rr(xi, yi), b = rr(xi + 1, yi), c = rr(xi, yi + 1), d = rr(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dx = x / N - 0.5, dy = y / N - 0.5, r2 = (dx * dx + dy * dy) * 4;
        let n = 0, amp = 0.5, f = 3 / N; for (let o = 0; o < 4; o++) { n += vn(x * f + 7, y * f + 3) * amp; amp *= 0.5; f *= 2; }
        const a = Math.exp(-r2 * 3.2) * (0.55 + 0.75 * n) * Math.max(0, 1 - r2);
        const i = (y * N + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.min(255, a * 200);
    }
    g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const water = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: softGlow, color: 0x8fd6dc, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
water.rotation.x = -Math.PI / 2; water.scale.set(7, 4.5, 1); water.position.set(0.4, -4.75, -3.2); scene.add(water);

// flowers: real little 3D blooms (five separate, rounded, cupped petals, shaded darker at the base, and a clear gold
// centre) on thin stems with grassy leaves, scattered loosely over the whole slope: some in small groups, many alone.
// Pale mint white, lit by the mark's teal glow and the amber light at the right, dimming into the dark further off.
// A few big ones right in front of the camera are drawn out of focus.
const bloomGeo = (() => {
    const pos = [], col = [], idx = [];
    for (let p = 0; p < 5; p++) {
        const a0 = p / 5 * Math.PI * 2 + (p % 2) * 0.06, base = pos.length / 3, R = 9, A = 12;
        pos.push(0, 0, 0); col.push(0.42, 0.5, 0.46);
        for (let r = 1; r <= R; r++) for (let k = 0; k <= A; k++) {
            const u = r / R, w = (k / A - 0.5) * 2;                      // u: base to tip, w: side to side
            const half = 0.34 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.62) * (1 - Math.pow(u, 6) * 0.55);
            const lx = 0.08 + u * 0.92, ly = w * half;                   // a rounded petal leaving a gap at the centre
            const ca = Math.cos(a0), sa = Math.sin(a0);
            const x = lx * ca - ly * sa, y = lx * sa + ly * ca, z = u * u * 0.38 - Math.abs(w) * 0.05 * u;
            pos.push(x, y, z);
            const sh = 0.5 + 0.5 * Math.pow(u, 0.7) - Math.abs(w) * 0.12 * u; col.push(sh * 0.94, sh, sh * 0.97);
        }
        const at = (r, k) => base + 1 + (r - 1) * (A + 1) + k;
        for (let k = 0; k < A; k++) idx.push(base, at(1, k), at(1, k + 1));
        for (let r = 1; r < R; r++) for (let k = 0; k < A; k++) idx.push(at(r, k), at(r + 1, k), at(r + 1, k + 1), at(r, k), at(r + 1, k + 1), at(r, k + 1));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals(); return g;
})();
const bladeGeo = (() => {   // one tapered, gently curved blade, 1 unit tall, standing on its base
    const pos = [], idx = [], N = 6;
    for (let i = 0; i <= N; i++) { const u = i / N, w = 0.5 * (1 - u) + 0.04; pos.push(-w, u, u * u * 0.25, w, u, u * u * 0.25); }
    for (let i = 0; i < N; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
})();
const bloomMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x1d3a35, roughness: 0.5, metalness: 0, side: THREE.DoubleSide, vertexColors: true });
const heartMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0x8a5a14, roughness: 0.65, metalness: 0 });
const bladeMat = new THREE.MeshStandardMaterial({ color: 0x3f6a4a, emissive: 0x0a1a12, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
const BN = mobile ? 90 : 220;
const blooms = new THREE.InstancedMesh(bloomGeo, bloomMat, BN), hearts = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 12, 8), heartMat, BN);
const blades = new THREE.InstancedMesh(bladeGeo, bladeMat, BN * 3);
{
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3();
    const glowAt = new THREE.Vector3(0.6, -4.4, -4.5), warmC = new THREE.Color(1.0, 0.88, 0.7);
    const probe = new THREE.PerspectiveCamera(42, 1.6, 0.1, 800); probe.position.copy(CAM_BASE); probe.lookAt(LOOK); probe.updateMatrixWorld();
    const free = (x, y, z) => {   // keep the headline (lower left) and the small text (lower right) clear
        const n = v.set(x, y, z).project(probe);
        if (Math.abs(n.x) > 1.15 || n.y > 0.2 || n.y < -1.1) return false;
        if (n.x < 0.0 && n.y < -0.5) return false;
        if (n.x > 0.5 && n.y < -0.65) return false;
        return true;
    };
    // a jittered grid over the slope, the same on both sides: each cell gets one flower or a small group of two or three,
    // so they spread evenly with open space between, and the glade under the mark stays clear
    const spots = [], COLS = mobile ? 7 : 12, ROWS = mobile ? 5 : 6;
    for (let r = 0; r < ROWS; r++) for (let cI = 0; cI < COLS; cI++) {
        if (rnd() < 0.12) continue;
        const cx = -13 + (cI + 0.2 + rnd() * 0.6) * 26 / COLS, cz = -15 + (r + 0.2 + rnd() * 0.6) * 17 / ROWS;
        const n = rnd() < 0.45 ? 1 : 2 + Math.floor(rnd() * 2);
        for (let k = 0; k < n; k++) {
            const x = cx + (k ? gauss() * 0.4 : 0), z = cz + (k ? gauss() * 0.35 : 0);
            if (clearing(x, z) < 0.85) continue;
            const y = ground(x, z) + 0.18 + rnd() * 0.5;
            if (free(x, y, z)) spots.push({ x, y, z });
        }
    }
    let bi = 0;
    spots.forEach((p, i) => {
        const near = Math.max(0, p.z + 4), S = (0.13 + rnd() * 0.08) * (1 + near * 0.07);
        e.set(-Math.PI / 2 + 0.55 + (rnd() - 0.5) * 0.9, rnd() * 6.28, (rnd() - 0.5) * 0.9); q.setFromEuler(e);
        m.compose(v.set(p.x, p.y, p.z), q, sc.setScalar(S)); blooms.setMatrixAt(i, m);
        up.set(0, 0, 1).applyQuaternion(q);
        m.compose(v.set(p.x, p.y, p.z).addScaledVector(up, S * 0.1), q, sc.set(S * 0.6, S * 0.6, S * 0.45)); hearts.setMatrixAt(i, m);
        const d2 = v.set(p.x, p.y, p.z).distanceToSquared(glowAt), lit = 0.3 + 1.15 * Math.exp(-d2 / 16), warm = Math.max(0, Math.min(1, (p.x - 2) / 6));
        const far = Math.exp(-Math.max(0, -p.z - 4) * 0.085), L = Math.min(1.25, (0.25 + lit) * far * (0.85 + rnd() * 0.3));
        c.setRGB(0.88, 1.0, 0.96).lerp(warmC, warm * 0.55).multiplyScalar(L); blooms.setColorAt(i, c);
        hearts.setColorAt(i, c.setRGB(1, 0.8, 0.45).multiplyScalar(0.55 + L * 0.5));
        // the stem, down to the ground, then two grassy leaves
        const gy = ground(p.x, p.z) - 0.05, h = p.y - gy;
        e.set((rnd() - 0.5) * 0.15, rnd() * 6.28, (rnd() - 0.5) * 0.15); q.setFromEuler(e);
        m.compose(v.set(p.x, gy, p.z), q, sc.set(0.035, h, 1)); blades.setMatrixAt(bi, m);
        blades.setColorAt(bi++, c.setRGB(0.6, 0.85, 0.65).multiplyScalar(0.35 + L * 0.45));
        for (let k = 0; k < 2; k++) {
            e.set((rnd() - 0.5) * 0.9, rnd() * 6.28, (rnd() - 0.5) * 0.9); q.setFromEuler(e);
            m.compose(v.set(p.x + gauss() * 0.06, gy, p.z + gauss() * 0.06), q, sc.set(0.07 + rnd() * 0.05, h * (0.5 + rnd() * 0.5), 1));
            blades.setMatrixAt(bi, m); blades.setColorAt(bi++, c.setRGB(0.55, 0.85, 0.6).multiplyScalar(0.3 + L * 0.4));
        }
    });
    blooms.count = hearts.count = spots.length; blades.count = bi;
    for (const o of [blooms, hearts, blades]) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
    scene.add(blades, blooms, hearts);
}
// the few nearest flowers, out of focus: soft blurred blooms close to the lens at the sides
{
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
    g.filter = 'blur(10px)'; g.translate(128, 128);
    for (let p = 0; p < 5; p++) { g.save(); g.rotate(p / 5 * Math.PI * 2); g.fillStyle = 'rgba(225,245,238,0.9)'; g.beginPath(); g.ellipse(0, -46, 30, 44, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
    g.fillStyle = 'rgba(255,210,130,0.95)'; g.beginPath(); g.arc(0, 0, 20, 0, Math.PI * 2); g.fill();
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const near = mobile ? [[-2.6, -1.9, 9.0, 0.9], [2.4, -1.6, 9.4, 0.7]] :
        [[-7.4, -2.2, 6.2, 1.3], [-6.4, -1.4, 7.4, 0.8], [7.2, -1.2, 6.6, 1.1], [6.0, -0.6, 8.0, 0.7], [-8.6, -0.4, 5.0, 0.9], [8.4, -2.6, 5.2, 1.0]];
    for (const [x, y, z, s] of near) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5, color: new THREE.Color(0.75, 0.9, 0.85) }));
        sp.position.set(x, y, z); sp.scale.setScalar(s); sp.material.rotation = rnd() * 6.28; scene.add(sp);
    }
}
// fireflies: soft warm lights wandering low between the ferns, each slowly breathing on and off
const FF = mobile ? 50 : 110, ffPos = new Float32Array(FF * 3), ffCol = new Float32Array(FF * 3), ffD = [];
for (let i = 0; i < FF; i++) { const x = gauss() * 12, z = -14 + rnd() * 20;
    ffD.push({ x, z, y: ground(x, z) + 0.4 + rnd() * 2.6, ph: rnd() * 6.28, sp: 0.2 + rnd() * 0.4, r: 0.3 + rnd() * 0.9, b: 0.4 + rnd() * 0.8, warm: rnd() < 0.75 }); }
const ffGeo = new THREE.BufferGeometry(); ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3)); ffGeo.setAttribute('color', new THREE.BufferAttribute(ffCol, 3));
const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ map: glowTexFF(), size: mobile ? 1.0 : 0.85, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
fireflies.frustumCulled = false; scene.add(fireflies); setTimeout(() => updateFireflies(0));
function glowTexFF() { return radial([[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(255,255,255,0.7)'], [0.4, 'rgba(255,255,255,0.12)'], [1, 'rgba(0,0,0,0)']]); }
function updateFireflies(t) {
    for (let i = 0; i < FF; i++) { const f = ffD[i], a = t * f.sp + f.ph;
        ffPos[i * 3] = f.x + Math.sin(a) * f.r * 1.6; ffPos[i * 3 + 1] = f.y + Math.sin(a * 1.7) * 0.35; ffPos[i * 3 + 2] = f.z + Math.cos(a * 0.8) * f.r;
        const on = Math.pow(0.5 + 0.5 * Math.sin(t * (0.6 + f.sp) + f.ph * 3), 3) * f.b;
        ffCol[i * 3] = (f.warm ? 1.6 : 0.9) * on; ffCol[i * 3 + 1] = (f.warm ? 1.25 : 1.5) * on; ffCol[i * 3 + 2] = (f.warm ? 0.55 : 1.3) * on; }
    ffGeo.attributes.position.needsUpdate = true; ffGeo.attributes.color.needsUpdate = true;
}

// ---------- the glass malseography mark ----------
// traced from assets/images/logo.png (2000 px artboard)
const LOGO = [
    [[513, 403], [1013, 692], [1161, 583], [1161, 1013], [911, 1154], [911, 1224], [1160, 1364], [1160, 1528], [771, 1302], [771, 1068], [1021, 927], [1021, 864], [513, 575]],
    [[513, 691], [864, 899], [662, 1013], [662, 1536], [513, 1450]],
    [[1271, 503], [1419, 395], [1419, 1450], [1271, 1535]]
];
const mark = new THREE.Group();
const glass = new THREE.MeshPhysicalMaterial({
    color: 0xeafcff, metalness: 0, roughness: 0.04, transmission: 1, thickness: 1.4, ior: 1.5,
    iridescence: 0.45, iridescenceIOR: 1.25, iridescenceThicknessRange: [300, 640],
    clearcoat: 1, clearcoatRoughness: 0.03, envMap: envTex, envMapIntensity: 1.6,
    specularIntensity: 1, attenuationColor: new THREE.Color(0xcff5ec), attenuationDistance: 9
});
LOGO.forEach(poly => {
    const sh = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2((x - 966) / 560, -(y - 965) / 560)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.32, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: mobile ? 3 : 6, curveSegments: 1 });
    g.translate(0, 0, -0.16);
    mark.add(new THREE.Mesh(g, glass));
});
mark.position.set(0, 0.2, 0);
scene.add(mark);
// a soft light behind the glass so its edges read against the dark
const halo = new THREE.Mesh(new THREE.PlaneGeometry(7, 7),
    // additive but not "transparent", so the glass refracts it (three's transmission pass only sees opaque objects)
    new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(190,245,235,0.75)'], [0.35, 'rgba(90,170,160,0.22)'], [1, 'rgba(0,0,0,0)']]), transparent: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
halo.position.set(0, 0.1, -1.6);
scene.add(halo);
const key = new THREE.DirectionalLight(0xffe2b0, 2.2); key.position.set(3, 8, 4); scene.add(key);
const fill = new THREE.PointLight(0x8fe6ff, 30, 14, 2); fill.position.set(-2, -2, 3); scene.add(fill);

// ---------- glowing butterflies ----------
const wingTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(20, 64, 4, 40, 64, 100);
    gr.addColorStop(0, 'rgba(255,248,215,1)'); gr.addColorStop(0.45, 'rgba(255,205,110,0.95)'); gr.addColorStop(1, 'rgba(255,170,60,0.0)');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(6, 64);
    g.bezierCurveTo(30, 4, 120, -6, 118, 40); g.bezierCurveTo(116, 62, 70, 66, 40, 66);
    g.bezierCurveTo(90, 74, 104, 112, 80, 122); g.bezierCurveTo(52, 130, 20, 96, 6, 64); g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(8, 64); g.quadraticCurveTo(50, 40 + i * 12, 110, 20 + i * 22); g.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const glowTex = (() => {   // a true gaussian glow that reaches zero well inside its square, so no edge ever shows
    const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), im = g.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const r = Math.hypot(i + 0.5 - N / 2, j + 0.5 - N / 2) / (N / 2), o = (j * N + i) * 4;
        const a = (0.9 * Math.exp(-r * r * 14) + 0.3 * Math.exp(-r * r * 4.5)) * Math.max(0, 1 - r * r) ** 2;
        im.data[o] = 255; im.data[o + 1] = 215; im.data[o + 2] = 140; im.data[o + 3] = Math.round(Math.min(1, a) * 255);
    }
    g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const flies = [];
for (let i = 0; i < 3; i++) {
    const b = new THREE.Group();
    const wm = new THREE.MeshBasicMaterial({ map: wingTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, color: new THREE.Color(1.35, 1.15, 0.85) });
    const wg = new THREE.PlaneGeometry(0.42, 0.42); wg.translate(0.21, 0, 0);
    const L = new THREE.Mesh(wg, wm), R = new THREE.Mesh(wg, wm);
    R.scale.x = -1;
    const wings = new THREE.Group(); wings.add(L, R); wings.rotation.x = -1.1;
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: new THREE.Color(1.05, 0.9, 0.65) }));
    gl.scale.setScalar(1.5);
    b.add(wings, gl);
    b.userData = { L, R, ph: i * 2.1, r: 2.2 + i * 1.1, sp: 0.22 + i * 0.05, y: 0.4 + i * 0.8, sc: 0.9 - i * 0.15 };
    b.scale.setScalar(b.userData.sc);
    scene.add(b); flies.push(b);
}

// ---------- post: bloom for real glow, then tone mapping ----------
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: mobile ? 2 : 4, type: THREE.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), mobile ? 0.45 : 0.6, 0.55, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- the places after the forest ----------
const PLACES = [
    { id: 'world', plate: 'assets/journey/hero-plate.webp', depth: 'assets/journey/hero-depth.png', figure: 'assets/journey/hero-figure.webp',
      size: [1672, 941], figBox: [720, 530, 950, 914], feet: [850, 884], rimDir: [-0.014, -0.004], depthScale: 0.3, bg: 0x08231f }
];
const J = 'assets/journey/';
const place = (id, size, figBox, feet, extra = {}) => ({ id, plate: J + id + '-plate.webp', depth: J + id + '-depth.png', figure: J + id + '-figure.webp', size, figBox, feet, ...extra });
PLACES.push(
    place('memory-tree', [1536, 864], [170, 200, 510, 864], [270, 838], { rimDir: [0.012, -0.006], depthScale: 0.28 }),
    place('prism-door', [1536, 864], [1040, 160, 1490, 824], [1320, 790], { rimDir: [-0.014, -0.004], rim: [1.0, 0.9, 0.7], warmth: 0.6 }),
    place('star-river', [1536, 864], [570, 320, 890, 864], [720, 842], { rimDir: [0.012, -0.004], rim: [0.75, 0.95, 1.0], warmth: 0.25 }),
    place('light-rings', [1536, 864], [110, 220, 460, 764], [285, 733], { rimDir: [0.014, -0.006], rim: [1.0, 0.85, 0.6], warmth: 0.6 }),
    place('floating', [1536, 864], [420, 40, 1120, 820], [770, 480], { figK: 0.97, depthScale: 0.22, shiftX: -0.05,
        works: (window.JOURNEY_WORKS?.projects || []) }),
    place('recent', [1672, 941], [1160, 270, 1560, 854], [1395, 825], { rimDir: [-0.012, -0.006], warmth: 0.55 }),
    place('contact', [1672, 941], [500, 420, 1090, 941], [795, 941], { rimDir: [0.0, -0.012], rim: [1.0, 0.82, 0.5], depthScale: 0.2, warmth: 0.6, noPhoneFrame: true })
);
// the way on from each place: the camera flies into something already in its picture, and the next place opens inside it
// (image pixels): the sunlight between the trees, a hanging photo, the light doorway, the river of stars, the ring of light,
// the light falling from above in chapter five, the glowing horizon of the river of light
const PORTALS = { world: [1103, 140], 'memory-tree': [522, 222], 'prism-door': [966, 430], 'star-river': [1290, 246],
    'light-rings': [440, 176], floating: [799, 70], recent: [1003, 468] };
const _pt = new THREE.Vector3(), _pl = new THREE.Vector3();
// the first place loads right away; the rest load in the background, in order
const places = [];
const build = o => o.kind === 'lake' ? buildLake({ ...o, mobile }) : buildPlace({ ...o, mobile, reduce });
places[0] = await build(PLACES[0]);
// each later place has a promise, so a move can wait for its place before it starts (never midway)
const placeP = [Promise.resolve(places[0])];
for (let i = 1; i < PLACES.length; i++) placeP[i] = placeP[i - 1].then(() => build(PLACES[i])).then(P => (places[i] = P));
const renderPass = composer.passes[0];
const flashEl = document.getElementById('flash');
let orbitActive = null, capX = -1, capY = -1, capK = '';
// ---------- a category's own scene, inside chapter five ----------
// each needs only a scene and its works; the door flies in, "Back to all works", Back or Escape fly out to the same spot
const JW = window.JOURNEY_WORKS || {};
const scenePlace = (k, size, figBox, feet, extra) => ({ id: k, plate: J + 'sc-' + k + '-plate.webp', depth: J + 'sc-' + k + '-depth.png', figure: J + 'sc-' + k + '-figure.webp',
    size, figBox, feet, depthScale: 0.24, works: JW[k] || [], orbitKey: k, shiftX: -0.05, ...extra });
const SUB_DEFS = {
    // filming along a golden ribbon: the works ride the ribbon like a film trail, butterflies with them
    video: scenePlace('video', [1774, 887], [630, 40, 1090, 880], [880, 815], { orbitBox: [640, 110, 1080, 850],
        path: [[740, 505, 0.2], [600, 468, 0.1], [520, 415, 0], [575, 355, -0.2], [720, 292, -0.6], [870, 248, -0.9], [1010, 215, -0.6], [1160, 165, -0.3], [1330, 105, -0.6],
            [1480, 240, -2.2], [1380, 520, -2.4], [1120, 610, -2.6], [900, 600, -2.4], [780, 560, -1.2]],
        palette: [[1, 0.82, 0.48], [1, 0.9, 0.66]], flow: 0.012, dustN: 2200, sun: [1000, -40],
        extras: { butterflies: 3, flyScale: 0.8, palette: [[1, 0.8, 0.45], [1, 0.88, 0.6], [1, 0.74, 0.38]], face: [870, 170],
            perches: [[985, 178, 'him'], [812, 236, 'him'], [1137, 763, 'paint'], [1243, 800, 'paint'], [604, 746, 'paint'], [1010, 690, 'paint']] } }),
    // arranging an interface: the works float round him, joined by thin gold lines
    uiux: scenePlace('uiux', [1672, 941], [560, 50, 1100, 885], [835, 860], { sun: [900, -80], hand: [668, 128] }),
    // painting with light: the ribbon of paint carries the works; flowers glow as they pass
    graphic: scenePlace('graphic', [1672, 941], [540, 90, 1010, 920], [830, 815], { orbitBox: [550, 100, 990, 835],
        path: [[602, 168, 0.2], [780, 95, 0], [960, 150, -0.3], [1050, 280, -0.8], [930, 365, -1.4], [720, 425, -1.2], [565, 505, -0.3], [640, 570, 0.8],
            [820, 612, 1.6], [1010, 640, 1.4], [1105, 690, 0.8], [1260, 560, -1.8], [1290, 330, -2.4], [1180, 110, -2], [880, 30, -1.2], [660, 80, -0.3]],
        palette: [[1, 0.78, 0.38], [1, 0.5, 0.45], [0.55, 1, 0.78], [1, 0.84, 0.5]], flow: 0.01, dustN: 2200, sun: [700, -60], hand: [602, 168],
        extras: { butterflies: 3, flyScale: 0.8, palette: [[1, 0.8, 0.42], [1, 0.55, 0.45], [0.6, 1, 0.8], [1, 0.86, 0.55]], face: [805, 235],
            perches: [[612, 182, 'him'], [745, 500, 'him'], [596, 790, 'paint'], [655, 840, 'paint'], [912, 770, 'paint'], [980, 712, 'paint'], [1015, 790, 'paint']],
            glows: [[548, 852, [1, 0.75, 0.4]], [660, 835, [1, 0.8, 0.45]], [545, 765, [1, 0.5, 0.45]], [972, 712, [1, 0.5, 0.45]], [630, 545, [1, 0.55, 0.5]],
            [1035, 795, [1, 0.6, 0.5]], [1092, 660, [0.6, 1, 0.8]], [480, 770, [1, 0.5, 0.45]], [770, 760, [1, 0.85, 0.5]], [935, 640, [1, 0.8, 0.5]]] } }),
    photography: { id: 'photography', kind: 'lake', works: JW.photography || [] }
};
const SUB_PORTALS = { video: [1035, 215], uiux: [960, 262], graphic: [602, 168] };
const subReady = {}, subLoading = {};
const subEl = document.getElementById('sub');
let subKey = null, subP = 0, subTarget = 0, subOpener = null;
const loadSub = k => subLoading[k] || (subLoading[k] = build(SUB_DEFS[k]).then(P => (subReady[k] = P)));
async function openSub(k, opener) {
    if (!SUB_DEFS[k] || subKey === k) return;
    subOpener = opener || null;
    await loadSub(k);
    subKey = k; subTarget = 1;
    if (history.state?.sub !== k) history.pushState({ sub: k }, '', '#' + k);
    subEl.hidden = false;
    void subEl.offsetWidth;            // let the scene's words start hidden, so they fade in after the flight instead of popping in over chapter five
    await new Promise(r => requestAnimationFrame(r));
    document.documentElement.classList.add('in-sub');
    window.dispatchEvent(new CustomEvent('subopen', { detail: { key: k } }));
    setTimeout(() => subEl.querySelector('.sub-back')?.focus({ preventScroll: true }), reduce ? 0 : 1400);
    if (reduce) { subP = 1; document.documentElement.classList.add('sub-arrived'); renderStill(); }
}
function closeSub() {
    if (!subKey) return;
    subTarget = 0;
    document.documentElement.classList.remove('in-sub', 'sub-arrived');
    if (reduce) { subP = 0; finishClose(); renderStill(); }
}
function finishClose() {
    subEl.hidden = true; subKey = null;
    settleSoon(60);
    subOpener?.focus?.({ preventScroll: true });
}
window.__sub = { open: openSub, back: () => (history.state?.sub ? history.back() : closeSub()) };
// a scene is fetched only when it may be wanted: pointing at or focusing its door
['pointerover', 'focusin'].forEach(ev => document.addEventListener(ev, e => { const d = e.target.closest?.('.door'); if (d && SUB_DEFS[d.dataset.gallery]) loadSub(d.dataset.gallery); }));
window.addEventListener('popstate', e => { if (e.state?.sub) openSub(e.state.sub); else closeSub(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape' && subKey && !document.documentElement.classList.contains('gallery-open')) window.__sub.back(); });
const orbitOf = key => subReady[key]?.orbit || places[stages.findIndex(st => st.id === key) - 1]?.orbit;
bindOrbitInput(document.querySelector('#projects .stage-copy'), () => orbitOf('projects'), () => camera,
    { reduce, redraw: reduce ? () => renderStill() : null, isActive: () => orbitActive === 'projects' });
Object.keys(SUB_DEFS).forEach(key => bindOrbitInput(subEl?.querySelector('.stage-copy'), () => orbitOf(key), () => camera,
    { reduce, redraw: reduce ? () => renderStill() : null, isActive: () => orbitActive === key }));
// a short pause before the ring answers, so sweeping down the list doesn't set off every row
let hlTimer = 0;
window.addEventListener('orbithighlight', ev => {
    clearTimeout(hlTimer);
    const id = ev.detail?.id || null;
    hlTimer = setTimeout(() => { orbitOf('projects')?.setHighlight(id); if (reduce) renderStill(); }, id ? 130 : 220);
});
window.__orbit = { rectOf: (key, i) => orbitOf(key)?.rectOf(i, camera, innerWidth, innerHeight), focus: key => orbitOf(key)?.focus ?? 0 };
const stages = [...document.querySelectorAll('[data-stage]')];

// ---------- layout ----------
let VW = 1, VH = 1;
function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    VW = w; VH = h;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    // portrait screens: come closer so the mark keeps its presence
    CAM_BASE.z = w / h < 0.8 ? 10.5 : 15;
    mark.scale.setScalar(w / h < 0.8 ? 0.95 : 1);
}
const scaleFor = fov => VH * renderer.getPixelRatio() * 0.5 / Math.tan(THREE.MathUtils.degToRad(fov / 2));
resize();
window.addEventListener('resize', () => { resize(); onScroll(); if (reduce) renderStill(); }, { passive: true });

// ---------- interaction ----------
const mouse = new THREE.Vector2(0, 0), mouseT = new THREE.Vector2(0, 0);
let pullT = 0;
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3();
window.addEventListener('pointermove', e => {
    mouseT.set(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    pullT = 1;
}, { passive: true });
document.addEventListener('pointerleave', () => { pullT = 0; });

// G is the journey position: stage index plus how far through that stage the page has scrolled
let G = 0;
function onScroll() {
    let g = 0;
    stages.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        const local = Math.min(1, Math.max(0, -r.top / r.height));
        el.style.setProperty('--t', local.toFixed(3));
        if (r.top <= 1) g = i + local;
    });
    G = g;
    const here = Math.min(stages.length - 1, Math.floor(G + 0.25));
    document.querySelectorAll('.rail a').forEach((a, i) => a.classList.toggle('is-here', i === here));
    document.querySelectorAll('.rail-step').forEach(b => { b.disabled = b.dataset.dir < 0 ? here <= 0 : here >= stages.length - 1; });
    document.documentElement.style.setProperty('--hero-p', Math.min(1, G * 1.6).toFixed(3));
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// ---------- navigation: every move settles on a place ----------
// Places are crossed by moves, never left half-way: one wheel or trackpad gesture, swipe or key press moves one place,
// links and the side points glide (or, far away, dissolve) to a place's resting spot, and any free scroll that stops
// (a scrollbar drag, a reload, a resize) is carried on to the nearest place.
const REST = i => i === 0 ? 0 : 0.4;                       // where each place rests: its words fully in view
const yFor = i => stages[i].offsetTop + REST(i) * stages[i].offsetHeight;
const nearest = () => { let b = 0, bd = 1e9; stages.forEach((_, i) => { const d = Math.abs(G - (i + REST(i))); if (d < bd) { bd = d; b = i; } }); return b; };
const nav = { anim: null, at: 0, veil: 0, snapGs: false, settleT: 0 };
const easeIO = k => 0.5 - 0.5 * Math.cos(Math.PI * k);     // a sine ease: soft start, soft landing, no jolt anywhere
const openUI = () => document.documentElement.classList.contains('gallery-open') || !!subKey;
// the top bar marks the section you are in
const topLinks = [...document.querySelectorAll('.lab-links a, .lab-contact')];
function markTop(i) { const id = stages[i]?.id, map = { world: 'story', forest: '' }; const want = '#' + (id in map ? map[id] : id);
    topLinks.forEach(a => a.getAttribute('href') === want ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')); }
{ const mb = document.querySelector('.lab-menu'), nv = document.querySelector('.lab-nav');
  mb?.addEventListener('click', () => { const o = nv.classList.toggle('menu-open'); mb.setAttribute('aria-expanded', String(o)); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && nv?.classList.contains('menu-open')) { nv.classList.remove('menu-open'); mb.setAttribute('aria-expanded', 'false'); mb.focus(); } }); }
function setHash(i) { markTop(i); if (!subKey && location.hash !== '#' + stages[i].id) history.replaceState(history.state, '', '#' + stages[i].id); try { sessionStorage.setItem('mg-at', String(i)); } catch (e) {} }
async function goTo(i, o = {}) {
    i = Math.max(0, Math.min(stages.length - 1, i));
    const from = nav.anim ? nav.anim.i : nav.pendingI ?? nearest();
    nav.pendingI = i;
    const far = Math.abs(i - from) > 1 && !o.glide;
    if (i >= 1) await placeP[i - 1];                       // the next place is ready before the crossing starts
    const dur = reduce || o.instant ? 0 : o.dur ?? (far ? (o.quick ? 1.25 : 1.8) : (Math.min(i, from) === 0 ? 3.4 : 3.0));
    if (nav.pendingI !== i) return;                       // a newer move was asked for while this one waited
    nav.pendingI = null;
    // a move asked while another glides on from where it is, at the speed it already has: no stop and restart
    const prev = nav.anim && !nav.anim.far ? nav.anim : null, v0 = prev ? prev.vel || 0 : 0;
    nav.anim = { i, from: scrollY, v0, fromI: from, dir: Math.sign(i - from) || 1, t0: performance.now(), dur, far: far || reduce, jumped: false };
    setHash(i);
    requestAnimationFrame(navTick);
}
function navTick(now) {
    const a = nav.anim; if (!a) return;
    const k = a.dur ? Math.min(1, (now - a.t0) / (a.dur * 1000)) : 1;
    if (a.far) {
        // far away, or reduced motion: a short dissolve through the mist, a jump, and back out of it
        nav.veil = reduce && !a.dur ? 0 : (k < 0.4 ? easeIO(k / 0.4) : 1 - easeIO((k - 0.4) / 0.6));
        if ((k >= 0.4 || !a.dur) && !a.jumped) { a.jumped = true; window.scrollTo(0, yFor(a.i)); onScroll(); nav.snapGs = true; }
    } else {
        // a smooth curve from where it is (at its speed) to the resting spot, landing at rest; soft at both ends
        const D = a.dur, T = yFor(a.i), k2 = k * k, k3 = k2 * k, k4 = k3 * k, k5 = k4 * k;
        const h0 = 1 - 10 * k3 + 15 * k4 - 6 * k5, h1 = k - 6 * k3 + 8 * k4 - 3 * k5, h2 = 10 * k3 - 15 * k4 + 6 * k5;
        const d0 = -30 * k2 + 60 * k3 - 30 * k4, d1 = 1 - 18 * k2 + 32 * k3 - 15 * k4, d2 = 30 * k2 - 60 * k3 + 30 * k4;
        const y = a.from * h0 + a.v0 * D * h1 + T * h2;
        a.vel = D ? (a.from * d0 + a.v0 * D * d1 + T * d2) / D : 0;     // pixels per second, for a move that follows on
        window.scrollTo(0, y);
    }
    if (k < 1) return requestAnimationFrame(navTick);
    window.scrollTo(0, yFor(a.i)); onScroll();
    nav.anim = null; nav.at = a.i; nav.veil = 0; nav.doneAt = now;
    settleSoon(300);                                        // in case the page changed size under the move
    if (reduce) renderStill?.();
}
const step = dir => goTo((nav.anim ? nav.anim.i : nav.pendingI ?? nearest()) + dir);
function settleSoon(ms = 170) {
    clearTimeout(nav.settleT);
    nav.settleT = setTimeout(() => {
        if (nav.anim || (subKey && !document.documentElement.classList.contains('in-sub'))) return settleSoon(ms);
        if (openUI()) return;
        const i = nearest();
        if (Math.abs(scrollY - yFor(i)) > 2) goTo(i, { glide: true, dur: reduce ? 0 : 1.1 });
    }, ms);
}
window.addEventListener('scroll', () => { if (!nav.anim) settleSoon(); }, { passive: true });
window.addEventListener('resize', () => settleSoon(250));
// a scroll inside the words (a long list, the phone sheet) stays there while it can still move
function canScrollInside(el, dir) {
    if (!(el instanceof Element)) return false;
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        const cs = getComputedStyle(el);
        if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 60)
            if (dir > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
    }
    return false;
}
// wheel and trackpad: one gesture (its momentum included) is one move; turning the other way turns back at once
let wInside = false, wAcc = 0, wLast = 0, wUsed = false, wPrev = 0, wPeak = 0, wFell = false, wRise = 0, wLow = 0;
window.addEventListener('wheel', e => {
    if (e.ctrlKey) return;
    if (document.getElementById('preload') && !document.documentElement.classList.contains('preloaded')) { e.preventDefault(); return; }   // still at the door
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { if (!openUI()) e.preventDefault(); return; }   // sideways: no half-scroll of the page
    if (subKey && !document.documentElement.classList.contains('in-sub')) { e.preventDefault(); return; }   // flying back out: wait for it
    if (openUI()) return;
    const dir = Math.sign(e.deltaY); if (!dir) return;
    const now = performance.now(), gap = now - wLast, mag = Math.abs(e.deltaY); wLast = now;
    // reading: a gesture that scrolls the words belongs to the words, all of it, its coasting included;
    // reaching the end of them does not carry on into the next place, only a fresh push afterwards does
    if (gap >= 220) { wInside = false; wPeak = 0; wFell = false; }
    if (canScrollInside(e.target, dir)) { wUsed = true; wAcc = 0; wInside = true; wPrev = mag; wPeak = Math.max(wPeak, mag); wFell = false; return; }
    e.preventDefault();
    if (wInside) {
        const rising = wFell && mag > wPrev * 1.4 + 20;
        wPeak = Math.max(wPeak, mag); if (mag < wPeak * 0.3) wFell = true; wPrev = mag;
        if (!rising) return;                                   // still the reading gesture's coast: let it fade out
        wInside = false; wUsed = false; wAcc = 0; wPeak = mag; wFell = false;   // fingers pushed again: a new gesture
    }
    // a new gesture only after a real pause and a fresh push: a fading tail (momentum, even on a busy device) is the same gesture
    const fading = mag <= wPrev * 1.15 + 1 && gap < 1200;
    // a trackpad's momentum only ever fades; once it has faded, a rise again means the fingers pushed anew
    const prog = nav.anim && nav.anim.dur ? (performance.now() - nav.anim.t0) / (nav.anim.dur * 1000) : 1;
    wLow = wFell ? Math.min(wLow, mag) : mag;
    wRise = wFell && mag > wLow * 3 + 20 ? wRise + 1 : 0;          // clearly up from the coast's low point, twice in a row
    const fresh = wUsed && wRise >= 2 && prog > 0.55 && (!nav.anim || !nav.anim.v0);   // and at most one follow-on move
    if ((gap > 220 && !fading) || fresh) { wUsed = false; wAcc = 0; wPeak = 0; wFell = false; wRise = 0; }
    wPeak = Math.max(wPeak, mag); if (mag < wPeak * 0.3) wFell = true;
    wPrev = mag;
    if (nav.anim && dir !== nav.anim.dir && !nav.anim.far) { wUsed = true; wAcc = 0; goTo(nav.anim.fromI); return; }
    if (wUsed) return;
    wAcc += e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
    if (Math.abs(wAcc) > 60) { wUsed = true; step(dir); }   // a small nudge does nothing; a real push moves one place
}, { passive: false });
// touch: a vertical swipe is one move; sideways stays with the works' ring
let tY = null, tX = 0;
window.addEventListener('touchstart', e => { tY = openUI() || e.touches.length > 1 ? null : e.touches[0].clientY; tX = e.touches[0].clientX; }, { passive: true });
window.addEventListener('touchmove', e => {
    if (tY == null) return;
    const dy = tY - e.touches[0].clientY, dx = tX - e.touches[0].clientX;
    if (Math.abs(dy) > Math.abs(dx)) { if (canScrollInside(e.target, Math.sign(dy))) { tY = null; return; } e.preventDefault(); }
}, { passive: false });
window.addEventListener('touchend', e => {
    if (tY == null) return;
    const t = e.changedTouches[0], dy = tY - t.clientY, dx = tX - t.clientX; tY = null;
    if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        const dir = Math.sign(dy);
        if (nav.anim && dir !== nav.anim.dir && !nav.anim.far) goTo(nav.anim.fromI); else step(dir);
    }
});
// keys
window.addEventListener('keydown', e => {
    if (openUI() || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    const tg = e.target, field = tg.closest?.('input, textarea, select, [contenteditable]');
    if (field) return;
    let d = 0;
    if (e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) d = 1;
    else if (e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) d = -1;
    else if (e.key === 'Home') { e.preventDefault(); return goTo(0); }
    else if (e.key === 'End') { e.preventDefault(); return goTo(stages.length - 1); }
    if (!d) return;
    if (e.key === ' ' && tg.closest?.('button, a, summary')) return;
    if (canScrollInside(tg, d)) return;
    e.preventDefault(); step(d);
});
// links to a place (side points, Work, Contact, the logo) go to its resting spot
document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href^="#"]'); if (!a) return;
    const id = a.getAttribute('href').slice(1), el = id && document.getElementById(id);
    const st = el && (el.matches('[data-stage]') ? el : el.closest('[data-stage]')); if (!st) return;
    e.preventDefault();
    const i = stages.indexOf(st);
    const quick = a.closest('.lab-links, .lab-contact') ? { quick: true } : {};
    document.querySelector('.lab-nav')?.classList.remove('menu-open'); document.querySelector('.lab-menu')?.setAttribute('aria-expanded', 'false');
    if (subKey) { window.__sub.back(); setTimeout(() => goTo(i, quick), reduce ? 50 : 1600); } else goTo(i, quick);
});
// the up and down buttons beside the side points: one press, one place
document.querySelectorAll('.rail-step').forEach(b => b.addEventListener('click', () => { if (!openUI()) step(+b.dataset.dir); }));
window.__nav = { goTo, nearest, yFor, state: nav, G: () => G };
// arrive settled: a place named in the address, else where this visit last rested, else the start
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
{
    const h = location.hash.slice(1), byHash = stages.findIndex(st => st.id === h);
    let i = byHash >= 0 ? byHash : SUB_DEFS[h] ? stages.findIndex(st => st.id === 'projects') : -1;
    if (i < 0) { try { i = +(sessionStorage.getItem('mg-at') || 0); } catch (e) { i = 0; } }
    i = Math.max(0, Math.min(stages.length - 1, i || 0));
    if (i === 0) { window.scrollTo(0, 0); onScroll(); }
    else (async () => { await placeP[i - 1]; window.scrollTo(0, yFor(i)); onScroll(); nav.snapGs = true; nav.at = i; setHash(i); if (reduce) renderStill?.(); })();
}

// ---------- loop ----------
const FLASH = 0.2;                 // half-width of the pass through mist between places, in stages
const tent = x => { const f = Math.max(0, 1 - Math.abs(x)); return f * f * (3 - 2 * f); };   // a soft rise and fall
let t = 0, last = 0, visible = true, gs = 0;
const ss = (a, b, v) => { const x = Math.min(1, Math.max(0, (v - a) / (b - a))); return x * x * (3 - 2 * x); };
function update(dt) {
    t += dt;
    U.uTime.value = t;
    mouse.lerp(mouseT, Math.min(1, dt * 4));
    U.uPull.value += (pullT - U.uPull.value) * Math.min(1, dt * 2);
    if (nav.snapGs) { gs = G; nav.snapGs = false; }
    gs += (G - gs) * (reduce ? 1 : Math.min(1, dt * 12));   // moves are eased already: follow closely, so nothing lags into a crossing

    // the pass of light at each boundary between stages
    let flash = 0;
    for (let k = 1; k < stages.length; k++) flash = Math.max(flash, tent((gs - k) / FLASH));
    // flying into, or back out of, a category's scene
    if (subKey) {
        subP = reduce ? subTarget : Math.max(0, Math.min(1, subP + Math.sign(subTarget - subP) * dt / 3.2));
        // the scene's words come in only once the scene itself is there, and leave as soon as the flight back starts
        document.documentElement.classList.toggle('sub-arrived', !!subKey && subTarget === 1 && subP > 0.62);
        flash = Math.max(flash, tent((subP - 0.5) / 0.24));
        if (subTarget === 0 && subP === 0) finishClose();
    }
    flash = reduce ? nav.veil : Math.max(nav.veil, flash);
    if (flashEl) flashEl.style.opacity = Math.pow(flash, 1.4).toFixed(3);

    const idx = Math.min(stages.length - 1, Math.floor(gs));
    if (idx === 0) {
        // the forest: drift, then travel in and straight through the glass mark
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderPass.scene = scene;
        const sp = gs;
        const e = ss(0.45, 1.0, sp);
        camera.fov = camera.aspect < 0.8 ? 60 : 42;
        camera.position.set(
            (CAM_BASE.x + Math.sin(t * 0.13) * 0.6 + mouse.x * 0.7) * (1 - e),
            CAM_BASE.y + Math.sin(t * 0.17) * 0.25 * (1 - e) + mouse.y * 0.35 * (1 - e) - ss(0, 0.5, sp) * 1.2 + (mark.position.y + 1.2) * e,
            CAM_BASE.z - Math.pow(sp, 1.35) * (CAM_BASE.z + 2.5)
        );
        camera.lookAt((LOOK.x + mouse.x * 0.3) * (1 - e), LOOK.y * (1 - e) + mark.position.y * e, -30 * e + LOOK.z * (1 - e));
        camera.updateProjectionMatrix();
        U.uScale.value = scaleFor(camera.fov);
        U.uFocus.value = Math.max(2, camera.position.distanceTo(mark.position));

        ray.setFromCamera(mouse, camera);
        plane.constant = -mark.position.z;
        if (ray.ray.intersectPlane(plane, hit)) U.uMouse.value.copy(hit);

        mark.rotation.y = (Math.sin(t * 0.35) * 0.22 + mouse.x * 0.3) * (1 - e);
        mark.rotation.x = (Math.sin(t * 0.27) * 0.08 - mouse.y * 0.15) * (1 - e);
        mark.position.y = 0.2 + Math.sin(t * 0.6) * 0.12 * (1 - e);

        mists.forEach(m => { m.position.x = m.userData.x + Math.sin(t * 0.05 + m.userData.ph) * 2.2; m.material.opacity = m.userData.o * (0.8 + 0.2 * Math.sin(t * 0.2 + m.userData.ph)); m.quaternion.copy(camera.quaternion); });
        shafts.forEach(s => { s.material.opacity = s.userData.o * (0.7 + 0.3 * Math.sin(t * 0.3 + s.userData.ph)); });
        halo.quaternion.copy(camera.quaternion);
        { const d = camera.position.z - back.position.z, hh = 2 * d * Math.tan(camera.fov * Math.PI / 360) * 1.14, k = Math.max(hh, hh * camera.aspect / 1.7778);
          back.scale.set(k * 1.7778, k, 1); back.position.x = camera.position.x * 0.6; back.position.y = camera.position.y - (camera.position.y + 0.6) / 15 * d * 0.9; }
        updateFireflies(t);
        flies.forEach(b => {
            const u = b.userData, a = t * u.sp + u.ph;
            b.position.set(Math.cos(a) * u.r * 1.3, u.y + Math.sin(a * 2.0) * 0.6, Math.sin(a) * u.r * 0.8 + 0.5);
            const flap = Math.sin(t * 9 + u.ph * 3) * 0.9;
            u.L.rotation.y = flap; u.R.rotation.y = -flap;
            b.rotation.y = -a + Math.PI / 2;
        });
    } else {
        // a place: arrive out of the light, drift slowly through the layered painting, then on into the next
        const SP = subKey && subP > 0.5 ? subReady[subKey] : null;     // inside a category's scene
        const P = SP || places[idx - 1] || places.filter(Boolean).at(-1);
        renderer.toneMapping = THREE.NoToneMapping;
        renderPass.scene = P.scene;
        const lt = SP ? 0.45 : gs - idx;
        const push = SP ? 0 : ss(0, 0.5, subKey ? subP : 0);           // chapter five leans in before the flight
        const arrive = SP ? ss(0.5, 1, subP) : ss(0, FLASH * 2.2, lt), leave = SP ? 0 : ss(1 - FLASH * 1.2, 1, lt);
        camera.fov = P.fovFor(camera.aspect);
        if (P.feather) P.feather.value = reduce ? 0 : Math.pow(1 - arrive, 0.8);
        const calm = 1 - Math.max(ss(0.5, 0.8, lt), 1 - ss(0, 0.3, lt));   // drifting and pointer lean fade out while crossing
        const sway = Math.sin(lt * Math.PI) * 0.5;
        // wide screens: some places slide him right, to leave the words their own clear side
        const fx = camera.aspect < 1 ? P.focusX * Math.min(1, (1 - camera.aspect) * 2) : (P.shiftX || 0) * P.Ww * Math.min(1, (camera.aspect - 1) * 2);
        // phones: step back a little and frame him higher, clear of the short text along the bottom
        const tall = camera.aspect < 0.8 && !P.noPhoneFrame ? 1 : 0;
        // inside a category's scene: a little further back and higher, so his head keeps clear air above it
        const fy = -0.95 * tall + (SP ? 0.35 : 0), back = 2.0 * tall + (SP ? 1.3 : 0);
        camera.position.set(
            fx + sway * 0.7 + mouse.x * 0.35 * calm + Math.sin(t * 0.15) * 0.08 * calm,
            fy + 0.12 * (1 - lt) + mouse.y * 0.18 * calm + Math.sin(t * 0.21) * 0.05 * calm,
            BASE_D + back + 1.0 - lt * (2.0 - tall * 1.2) + (1 - arrive) * 0.7 - leave * (PORTALS[PLACES[idx - 1]?.id] ? 0 : 3.5) - push * 3.2
        );
        _pl.set(fx + sway * 0.25, fy, 0);
        // a work scene is entered out of the thing he is working with (the camera's lens, the interface in his hand, the brush),
        // and left back into it: the same move, played by the flight in and out
        const def = SP ? SUB_DEFS[subKey] : PLACES[idx - 1], po = SP ? SUB_PORTALS[subKey] : def && PORTALS[def.id];
        const into = SP ? 1 - arrive : Math.min(1, Math.max(0, (lt - 0.5) / 0.5));   // linear here: the move itself is already eased
        let figFade = 1;
        if (po && into > 0 && !reduce) {
            // into the element: the camera slides over to it and goes in, slowly at first, its light filling the view as the mist passes
            // one calm glide straight in: the eye keeps looking ahead (no turning, so no edge of the picture ever shows)
            // and drifts across to the element as it closes in, so the element grows steadily into the whole view
            const go = Math.pow(into, 1.15), W2 = P.Ww, H2 = P.Hw;
            _pt.set((po[0] / def.size[0] - 0.5) * W2, (0.5 - po[1] / def.size[1]) * H2, 0);
            const ox = _pt.x * go, oy = _pt.y * go;
            camera.position.set(camera.position.x + (ox - camera.position.x) * go, camera.position.y + (oy - camera.position.y) * go, camera.position.z + (BASE_D * 0.24 - camera.position.z) * go);
            _pl.set(_pl.x + (ox - _pl.x) * go, _pl.y + (oy - _pl.y) * go, 0);
            camera.fov *= 1 - 0.3 * go * go;
            // he steps out of the way: passing close by him would fill the view, so he fades as the eye goes on past
            if (!SP) figFade = 1 - ss(0.2, 0.65, go);
        }
        if (!SP && push > 0) figFade = Math.min(figFade, 1 - ss(0.3, 0.9, push));
        if (P.figure) P.figure.material.opacity = figFade;
        if (!SP && push > 0 && P.orbit && P.orbit.layout && !reduce) {
            // into the floating panel in focus: turn to it and close in as the flight to the work scene begins
            const L = P.orbit.layout, k = push * push * (3 - 2 * push);
            camera.lookAt(_pl); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
            _pt.set(L.x, L.y, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(BASE_D).add(camera.position);
            _pl.lerp(_pt, Math.min(1, k * 1.3));
            camera.fov *= 1 - 0.35 * k * k;
        }
        camera.lookAt(_pl);
        camera.updateProjectionMatrix();
        P.gU.uScale.value = scaleFor(camera.fov);
        P.gU.uFocus.value = BASE_D - 0.6;
        // the stars keep clear of the words: their side on wide screens, the bottom on phones
        const phone = camera.aspect < 0.8;
        const stageEl = SP ? subEl : stages[idx];
        const side = stageEl?.dataset.side;
        P.gU.uText.value.set(phone || side === 'center' ? 0 : (side === 'right' ? 1 : -1), phone ? 1 : side === 'center' ? -1 : 0);
        if (P.orbit) {
            const O = P.orbit;
            O.uText.value.copy(P.gU.uText.value);
            // the words' own edge: measured once per size, so works never sit under them
            const pc = stageEl?.querySelector('.place-copy');
            if (pc && (O._ew !== VW || O._eh !== VH)) {
                O._ew = VW; O._eh = VH;
                const r = pc.getBoundingClientRect(), right = side !== 'right';
                const px = [...pc.children].reduce((m, c) => { const b = c.getBoundingClientRect(); return b.width ? (right ? Math.max(m, b.right) : Math.min(m, b.left)) : m; }, right ? r.left : r.right);
                O.uEdge.value = right ? px / VW * 2 - 1 : -(px / VW * 2 - 1);
            }
            O.reduce = reduce;
            const on = SP ? subP > 0.95 : !subKey && lt > 0.12 && lt < 0.62;   // the panels settle away before the glide on, and back after it
            orbitActive = on ? O.key : null;
            O.setActive(on);
            if (!SP) O.setScroll((lt - 0.12) / 0.66);
            O.update(t, dt, camera, mouse);
            // the caption sits right under the work in focus
            const L = O.layout, hN = L.w * camera.aspect / O.ar;
            const cx = Math.round((L.x - L.w / 2 + 1) / 2 * VW), cy = Math.round((1 - (L.y - hN / 2)) / 2 * VH);
            if (cx !== capX || cy !== capY || O.key !== capK) { capX = cx; capY = cy; capK = O.key; document.documentElement.style.setProperty('--wc-x-' + O.key, cx + 'px'); document.documentElement.style.setProperty('--wc-y-' + O.key, cy + 'px'); }
            if (SP) document.querySelector(`#sub .work-caption[data-key="${O.key}"]:not(.is-placed)`)?.classList.add('is-placed');
        }
        P.update(t, camera, dt, mouse);
    }
}
function frame(now) {
    if (!visible) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    update(dt);
    composer.render();
    requestAnimationFrame(frame);
}
// reduced motion: no flight and no flashes; each stage is shown still, at its rest pose
function renderStill() {
    const i = Math.min(stages.length - 1, Math.round(G - 0.2));
    G = i === 0 ? 0 : i + 0.5;
    gs = G; update(0.016);
    composer.render();
}
if (reduce) {
    update(3); renderStill();
    let raf = 0;
    window.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { onScroll(); renderStill(); }); }, { passive: true });
} else {
    new IntersectionObserver(([e]) => {
        visible = e.isIntersecting;
        if (visible) { last = 0; requestAnimationFrame(frame); }
    }).observe(host);
}
document.documentElement.classList.add('world-ready');
window.__plDone?.();
if (stillImg) stillImg.setAttribute('aria-hidden', 'true');

// debug hook for screenshots: advance the world without the clock
window.__places = places;
window.__heroStep = s => { visible = false; onScroll(); for (let i = 0; i < Math.round(s * 30); i++) update(1 / 30); gs = G; update(1 / 30); composer.render(); };
window.__heroG = v => { visible = false; G = gs = v; update(1 / 30); composer.render(); };
