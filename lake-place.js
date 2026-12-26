// Photography: his lake at night. The painting gives the sky, the far shore and him on his island; the water is
// live, a real mirror with slow ripples, so he, the island and the passing photographs all reflect in it. The gold
// ring of the painting becomes the photographs' own orbit of star dust, on the same line.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createOrbit } from './works-orbit.js';
import { BASE_D } from './journey-places.js';

const BASE_FOV = 42;
const J = 'assets/journey/';
// the painting: 1774 x 887, its far waterline at row 410; one pixel at his distance, in world units
const PIC = { w: 1774, h: 887, horizon: 410 };
const S = 2 * BASE_D * Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) / PIC.h;
const px = (x, y) => new THREE.Vector3((x - PIC.w / 2) * S, (PIC.horizon - y) * S, 0);
const noiseGLSL = /* glsl */`
    float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`;


function tex(src) { const t = new THREE.TextureLoader().load(src); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

export async function buildLake({ mobile, works }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x02090b);
    const WY = px(0, 681).y;          // his island's waterline is the water line

    // the sky and far shore, far off, so they hold still like a real horizon while he and the works move;
    // its bottom row (the shore's waterline) sits on the water, which mirrors it from there down
    const DP = 300, kP = DP / BASE_D;
    const PH = 673;                    // the plate: 260 rows of sky added above the painting, down to row 412
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(PIC.w * S * kP, PH * S * kP), new THREE.MeshBasicMaterial({ map: tex(J + 'lake-plate.webp'), toneMapped: false }));
    plate.position.set(0, WY + PH * S * kP / 2, BASE_D - DP);
    plate.renderOrder = -2;
    scene.add(plate);

    // stars, fine and twinkling, over the upper sky
    const SN = mobile ? 1400 : 3200;
    const sp = new Float32Array(SN * 3), sa = new Float32Array(SN * 2);
    for (let i = 0; i < SN; i++) {
        const u = Math.random() * Math.PI * 2, y = Math.pow(Math.random(), 0.8) * 0.85 + 0.13;
        const r = Math.sqrt(1 - y * y);
        sp.set([Math.cos(u) * r * 60, y * 60, Math.sin(u) * r * 60 - 10], i * 3);
        sa.set([Math.pow(Math.random(), 3), Math.random() * 6.28], i * 2);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sg.setAttribute('a', new THREE.BufferAttribute(sa, 2));
    const gU = { uTime: { value: 0 }, uScale: { value: 1 }, uFocus: { value: BASE_D }, uText: { value: new THREE.Vector2(0, 0) } };
    const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
        uniforms: gU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec2 a; uniform float uTime; uniform vec2 uText; varying float vA;
            void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0);
                gl_PointSize = 1.0 + a.x * 2.6;
                float tw = 0.5 + 0.5 * sin(uTime * (0.6 + a.x * 2.0) + a.y * 9.0);
                vA = (0.25 + 0.75 * a.x) * (0.45 + 0.55 * tw * tw);
                gl_Position = projectionMatrix * mv;
                vec2 ndc = gl_Position.xy / gl_Position.w;
                vA *= uText.x == 0.0 ? 1.0 : mix(0.15, 1.0, smoothstep(-0.02, 0.25, ndc.x * -uText.x + 0.3)); }`,
        fragmentShader: `varying float vA; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
            gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * exp(-r * 4.0) * vA, 1.0); }`
    }));
    stars.frustumCulled = false;
    stars.renderOrder = -1;
    scene.add(stars);


    // the water: a real mirror, broken by slow ripples, darker and bluer as it nears
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const shader = {
        name: 'LakeShader',
        uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 } },
        vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
            void main() { vUv = textureMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz;
                gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
        fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec4 vUv; varying vec3 vW;
            ${noiseGLSL}
            void main() {
                float d = length(vW.xz - cameraPosition.xz);
                vec2 q = vW.xz * vec2(0.55, 1.6);
                vec2 rip = vec2(vnoise(q + vec2(uTime * 0.12, 0.0)) - 0.5, vnoise(q * 1.7 - vec2(0.0, uTime * 0.09)) - 0.5);
                rip *= 0.035 * smoothstep(60.0, 4.0, d);
                vec4 uv = vUv; uv.xy += rip * uv.w;
                vec3 refl = texture2DProj(tDiffuse, uv).rgb;
                vec3 view = normalize(cameraPosition - vW);
                float fres = 0.34 + 0.66 * pow(1.0 - clamp(view.y, 0.0, 1.0), 3.0);
                vec3 deep = vec3(0.004, 0.018, 0.022);
                vec3 c = mix(deep, refl * vec3(0.8, 0.92, 0.95), fres);
                gl_FragColor = vec4(c, 1.0);
                #include <colorspace_fragment>
            }`
    };
    const water = new Reflector(new THREE.PlaneGeometry(2400, 2400), {
        textureWidth: Math.round(window.innerWidth * dpr * (mobile ? 0.4 : 0.6)), textureHeight: Math.round(window.innerHeight * dpr * (mobile ? 0.4 : 0.6)),
        clipBias: 0.003, shader, multisample: mobile ? 0 : 4
    });
    water.rotation.x = -Math.PI / 2;
    water.position.y = WY;
    scene.add(water);


    // him and his island, cut from the painting, standing on the water
    const fb = [595, 167, 1154, 684];
    const fw = (fb[2] - fb[0]) * S, fh = (fb[3] - fb[1]) * S;
    const fgeo = new THREE.PlaneGeometry(fw, fh); fgeo.translate(0, fh / 2, 0);
    const fig = new THREE.Mesh(fgeo, new THREE.MeshBasicMaterial({ map: tex(J + 'lake-figure.webp'), transparent: true, depthWrite: false, toneMapped: false }));
    fig.position.copy(px((fb[0] + fb[2]) / 2, fb[3]));
    fig.renderOrder = 2;
    scene.add(fig);

    // mist lying on the water
    const mistTex = (() => {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
    })();
    const mists = [];
    [[-9, -10, 22, 0.1], [8, -14, 26, 0.09], [0, -24, 40, 0.08], [-4, 2, 16, 0.05]].forEach(([x, z, w, o], i) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.18), new THREE.MeshBasicMaterial({ map: mistTex, color: 0x8fcfcf, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        m.position.set(x, WY + 0.35, z); m.userData = { x, o, ph: i * 1.7 };
        scene.add(m); mists.push(m);
    });


    // the photographs ride the painted ring's own line, and lift as they pass under his open hand
    const FH = (630 - 172) * S;
    const ringC = px(872, 0).setY(-1.3225 * BASE_D / 11);
    const orbit = works?.length ? createOrbit({
        scene, works, mobile, key: 'photography', ar: 0.8, size: FH, center: ringC,
        rx: 440 * S, rz: 3.55, tilt: [0, 0], hand: px(748, 266).setZ(0.15), panelK: 1.1, glowAt: px(880, 380), sun: px(860, -160).setZ(-6), fog: [0.012, 0.045, 0.046]
    }) : null;

    return {
        scene, gU, orbit, mists, focusX: 0, shiftX: -0.04, Ww: PIC.w * S, noPhoneFrame: false,
        fovFor(a) {
            const v = a > 2 ? 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * 2 / a) : THREE.MathUtils.degToRad(BASE_FOV);
            return THREE.MathUtils.radToDeg(v) * 0.94;
        },
        update(t) {
            gU.uTime.value = t;
            water.material.uniforms.uTime.value = t;
            mists.forEach(m => { m.position.x = m.userData.x + Math.sin(t * 0.05 + m.userData.ph) * 1.5; m.material.opacity = m.userData.o * (0.8 + 0.2 * Math.sin(t * 0.2 + m.userData.ph)); });
            fig.scale.y = 1 + Math.sin(t * 1.1) * 0.002;
        }
    };
}
