// Works in orbit (Projects): bent glass panels with real thickness travel an even, tilted ring around him.
// One work at a time glides out of the ring to a large, front-facing place in the open air on his right.
// Movement has weight: drag and flick with inertia, snapping to a work; wheel sideways, arrow keys, swipe;
// a slow idle advance that waits while someone is pointing at the works. Page scroll still moves on.
import { softTex } from './softglow.js';
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
// an empty slot, clearly marked, until a work is added in data.js
function placeholderTex(ar, label = 'A new piece lands here') {
    const h = 512, w = Math.round(h * ar);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.4, h * 0.8);
    gr.addColorStop(0, '#16413b'); gr.addColorStop(1, '#071a18');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(255,236,200,${Math.random() * 0.5})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    g.strokeStyle = 'rgba(242,212,154,0.35)'; g.setLineDash([10, 8]); g.lineWidth = 2; g.strokeRect(18, 18, w - 36, h - 36);
    g.setLineDash([]); g.strokeStyle = 'rgba(242,212,154,0.6)';
    g.beginPath(); g.arc(w / 2, h * 0.42, 26, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(w / 2 - 10, h * 0.42); g.lineTo(w / 2 + 10, h * 0.42); g.moveTo(w / 2, h * 0.42 - 10); g.lineTo(w / 2, h * 0.42 + 10); g.stroke();
    g.fillStyle = 'rgba(232,241,238,0.75)'; g.textAlign = 'center';
    g.font = 'italic 34px "Perfect Harmony", "Instrument Serif", Georgia, serif'; g.fillText(label, w / 2, h * 0.6);
    g.fillStyle = 'rgba(232,241,238,0.45)'; g.font = '500 16px "Hanken Grotesk", "Inter Tight", sans-serif';
    g.fillText('P L A C E H O L D E R', w / 2, h * 0.68);
    const t = new THREE.CanvasTexture(c);
    return t;
}
const night = new THREE.Color(0.035, 0.09, 0.085);
const spillTex = softTex([[0, 'rgba(255,255,255,0.7)'], [0.45, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']]);
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (d, n) => ((d % n) + n * 1.5) % n - n / 2;   // signed distance on a ring of n

// a rounded-rect slab: a finely divided face (so it can bend) and a wall around its outline (its thickness)
function slab(w, h, r, thick, segX) {
    const face = new THREE.PlaneGeometry(w, h, segX, 4);
    const pts = [];
    const add = (x, y) => pts.push([x, y]);
    const arc = (cx, cy, a0) => { for (let k = 0; k <= 6; k++) { const a = a0 + k / 6 * Math.PI / 2; add(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } };
    const hw = w / 2, hh = h / 2, steps = segX;
    for (let k = 0; k < steps; k++) add(-hw + r + (w - 2 * r) * k / steps, -hh);
    arc(hw - r, -hh + r, -Math.PI / 2);
    for (let k = 1; k < 4; k++) add(hw, -hh + r + (h - 2 * r) * k / 4);
    arc(hw - r, hh - r, 0);
    for (let k = 1; k < steps; k++) add(hw - r - (w - 2 * r) * k / steps, hh);
    arc(-hw + r, hh - r, Math.PI / 2);
    for (let k = 1; k < 4; k++) add(-hw, hh - r - (h - 2 * r) * k / 4);
    arc(-hw + r, -hh + r, Math.PI);
    const pos = [], nrm = [], idx = [];
    pts.forEach(([x, y], i) => {
        const [x2, y2] = pts[(i + 1) % pts.length];
        const nx = y2 - y, ny = -(x2 - x), l = Math.hypot(nx, ny) || 1;
        pos.push(x, y, 0, x, y, -thick); nrm.push(nx / l, ny / l, 0, nx / l, ny / l, 0);
    });
    for (let i = 0; i < pts.length; i++) {
        const a = i * 2, b = ((i + 1) % pts.length) * 2;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const wall = new THREE.BufferGeometry();
    wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wall.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    wall.setIndex(idx);
    return { face, wall };
}

// the bend lives in the vertex shader, so it can follow speed without rebuilding anything
const boxGLSL = /* glsl */`
    float inBox(vec2 q, vec4 b) { return smoothstep(b.x - 0.04, b.x + 0.12, q.x) * smoothstep(b.z, b.z - 0.04, q.x) * smoothstep(b.y, b.y + 0.04, q.y) * smoothstep(b.w, b.w - 0.04, q.y); }`;
const bendGLSL = /* glsl */`
    uniform float uBend, uW;
    vec3 bendPos(vec3 p, inout vec3 n) {
        if (abs(uBend) < 0.001) return p;
        float R = uW / uBend, th = p.x / R, r = R - p.z;
        vec3 q = vec3(r * sin(th), p.y, R - r * cos(th));
        n = vec3(n.x * cos(th) - n.z * sin(th), n.y, n.x * sin(th) + n.z * cos(th));
        return q;
    }`;

// center: the point the ring turns around (his chest); size: his height in world units; ar: width / height of a work
// rx, rz, tilt: the ring's own shape, where a painting already draws it; hand: a point the passing works answer to
export function createOrbit({ scene, center, size, works, mobile, ar = 1.5, key = 'projects', rx, rz, tilt: tiltXZ = [0.3, -0.07], hand = null, panelK = 1, glowAt = null, sun = null, fog = [0.021, 0.08, 0.064], curve = null, palette = null, flow = 0.006, dustN = null }) {
    const n = works.length;
    const fh = size;
    const C = center.clone();
    const Rx = rx ?? fh * (mobile ? 0.36 : 0.42), Rz = rz ?? fh * 0.32;
    const tilt = new THREE.Matrix4().makeRotationX(tiltXZ[0]).multiply(new THREE.Matrix4().makeRotationZ(tiltXZ[1]));
    // three or four works keep the spacing of a ring of six, so the next ones stay in sight beside him instead of hiding behind him;
    // the open side of that ring is crossed unseen (see 'far' below)
    const few = n === 3 || n === 4;
    const step = Math.PI * 2 / (few ? 6 : n), theta0 = curve ? 0 : 0.55;
    // a painted path to follow instead of an even ring: a closed curve through the painting, sampled once
    const PS = 256, pathData = new Float32Array(PS * 2 * 4);
    let zMin = 0, zMax = 1, xSpan = Rx;
    if (curve) {
        zMin = 1e9; zMax = -1e9; let x0 = 1e9, x1 = -1e9;
        const pal = (palette || [[1, 0.88, 0.62]]).map(c => new THREE.Color(...c));
        for (let i = 0; i < PS; i++) {
            const q = curve.getPointAt(i / PS);
            pathData.set([q.x, q.y, q.z, 1], i * 4);
            const pk = i / PS * pal.length, a = pal[Math.floor(pk) % pal.length], b = pal[(Math.floor(pk) + 1) % pal.length], c = a.clone().lerp(b, pk % 1);
            pathData.set([c.r, c.g, c.b, 1], (PS + i) * 4);
            zMin = Math.min(zMin, q.z); zMax = Math.max(zMax, q.z); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x);
        }
        xSpan = (x1 - x0) / 2;
    }
    const pathTex = new THREE.DataTexture(pathData, PS, 2, THREE.RGBAFormat, THREE.FloatType);
    pathTex.wrapS = THREE.RepeatWrapping; pathTex.needsUpdate = true;
    const ringAt = (th, out) => {
        if (!curve) { const tw = th - 0.18 * Math.sin(2 * th); return out.set(Math.sin(tw) * Rx, 0, Math.cos(tw) * Rz).applyMatrix4(tilt).add(C); }
        return curve.getPointAt(((th / (Math.PI * 2)) % 1 + 1) % 1, out);
    };
    const frontOf = (th, P) => curve ? THREE.MathUtils.clamp((P.z - zMin) / Math.max(0.01, zMax - zMin), 0, 1) : (Math.cos(th) + 1) / 2;           // the ring slot nearest the open air on his right
    const W = fh * (mobile ? 0.17 : 0.185) * (ar < 1 ? 0.8 : 1) * panelK, H = W / ar, thick = W * 0.018;
    const { face, wall } = slab(W, H, Math.min(W, H) * 0.035, thick, mobile ? 16 : 28);
    const uText = { value: new THREE.Vector2(0, 0) };
    const uCap = { value: new THREE.Vector4(9, 9, 9, 9) };
    const uEdge = { value: -0.4 };                            // where the words end, across the screen: works fade out before it   // the caption's box on screen: works behind it sink into the mist

    const panels = works.map((wk, i) => {
        const t = wk.image ? loader.load(wk.image) : placeholderTex(ar, wk.label);
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
        const avg = new THREE.Color(0.9, 0.8, 0.6);
        const shared = { uBend: { value: 0.3 }, uW: { value: W }, uLight: { value: 0.6 }, uAlpha: { value: 1 }, uFocus: { value: 0 }, uText, uCap, uEdge };
        const cu = { ...shared, map: { value: t }, uCover: { value: new THREE.Vector4(1, 1, 0, 0) }, uSize: { value: new THREE.Vector2(W, H) },
            uBias: { value: 0 }, uSheen: { value: 0 }, uMist: { value: 0 }, uFog: { value: new THREE.Vector3(...fog) }, uSun: { value: new THREE.Vector2(0, 1) } };
        t.onUpdate = () => {
            const ia = t.image.width / t.image.height, pa = W / H;
            cu.uCover.value.set(ia > pa ? pa / ia : 1, ia > pa ? 1 : ia / pa, ia > pa ? (1 - pa / ia) / 2 : 0, ia > pa ? 0 : (1 - ia / pa) / 2);
            try {   // the work's own colour, for the light it throws on him
                const c = document.createElement('canvas'); c.width = c.height = 8;
                const g = c.getContext('2d'); g.drawImage(t.image, 0, 0, 8, 8);
                const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0;
                for (let k = 0; k < 256; k += 4) { r += d[k]; gg += d[k + 1]; b += d[k + 2]; }
                avg.setRGB(r / 64 / 255, gg / 64 / 255, b / 64 / 255, THREE.SRGBColorSpace);
            } catch (e) { /* a tainted image keeps the warm default */ }
        };
        const vs = /* glsl */`${bendGLSL}${boxGLSL}
            uniform vec2 uText; uniform vec4 uCap; uniform float uEdge; varying vec2 vUv; varying vec3 vN, vV; varying float vClear, vCapIn;
            void main() {
                vUv = uv; vec3 nn = normal; vec3 p = bendPos(position, nn);
                vec4 wp = modelMatrix * vec4(p, 1.0);
                vN = normalize(mat3(modelMatrix) * nn); vV = normalize(cameraPosition - wp.xyz);
                gl_Position = projectionMatrix * viewMatrix * wp;
                vec2 ndc = gl_Position.xy / gl_Position.w;
                vCapIn = inBox(ndc, uCap);
                vClear = (uText.x == 0.0 ? 1.0 : smoothstep(uEdge - 0.01, uEdge + 0.1, ndc.x * -uText.x)) * (uText.y == 0.0 ? 1.0 : smoothstep(-0.6, -0.25, ndc.y));
            }`;
        const capMat = new THREE.ShaderMaterial({
            uniforms: cu, transparent: true, side: THREE.DoubleSide, vertexShader: vs,
            fragmentShader: /* glsl */`
                uniform sampler2D map; uniform vec4 uCover; uniform vec2 uSize, uSun; uniform float uLight, uAlpha, uBias, uSheen, uFocus, uMist; uniform vec3 uFog;
                varying vec2 vUv; varying vec3 vN, vV; varying float vClear, vCapIn;
                float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
                void main() {
                    vec2 p = (vUv - 0.5) * uSize;
                    float d = box(p, uSize * 0.5, min(uSize.x, uSize.y) * 0.035), aa = fwidth(d);
                    float a = 1.0 - smoothstep(-aa, aa, d);
                    if (a <= 0.0) discard;
                    float fres = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 3.0);
                    vec3 col;
                    if (gl_FrontFacing) {
                        vec4 c = texture2D(map, vUv * uCover.xy + uCover.zw, uBias);
                        vec3 w = mix(vec3(${night.r}, ${night.g}, ${night.b}), c.rgb, c.a);
                        float l = dot(w, vec3(0.299, 0.587, 0.114));
                        vec3 truec = w * 0.92 / (1.0 + 0.5 * l * l);                      // bright works keep their detail, never bloom
                        // at rest: softer colour, cooled toward the scene's light, shaded and veiled in mist with depth
                        vec3 rest = mix(vec3(l), w, 0.55) * vec3(0.86, 0.98, 0.96) * uLight / (1.0 + 0.3 * l);
                        float mist = uMist;
                        rest = mix(rest, uFog, mist);
                        col = mix(rest, truec, uFocus);
                        col = mix(col, uFog, 0.85 * (1.0 - vClear) * (1.0 - uFocus));   // nearing the words, a work sinks into the mist
                        float band = smoothstep(0.09, 0.0, abs(vUv.x * 0.8 + vUv.y * 0.45 - uSheen));
                        col += vec3(0.95, 0.97, 1.0) * (band * 0.03 * (1.0 - 0.7 * uFocus) + fres * 0.08) * (0.4 + 0.6 * uLight);
                        // a hairline of warm light at the rim, brightest on the side that faces the sun
                        float edge = 1.0 - smoothstep(0.0, aa * 1.6, abs(d + aa * 0.9));
                        float sunSide = 0.25 + 0.75 * smoothstep(-0.3, 0.8, dot(normalize(p / uSize + 1e-4), uSun));
                        col += vec3(1.0, 0.82, 0.52) * edge * sunSide * mix(0.22, 0.75, uFocus) * (1.0 - mist * 0.8);
                    } else { col = mix(vec3(0.015, 0.04, 0.04), uFog, 0.6) + fres * 0.06; a *= 0.45 + 0.55 * uFocus; }   // seen from behind, a work is a pale shape lost in the mist, not a black card
                    // its outline melts a little into the air, like a real thing seen through damp night
                    a *= mix(0.55 + 0.45 * smoothstep(0.0, -min(uSize.x, uSize.y) * 0.06, d), 1.0, uFocus);
                    gl_FragColor = vec4(col, a * uAlpha * mix(vClear * (1.0 - vCapIn), 1.0, uFocus));
                    #include <colorspace_fragment>
                }`
        });
        const wallMat = new THREE.ShaderMaterial({
            uniforms: shared, transparent: true, vertexShader: vs,
            fragmentShader: /* glsl */`
                uniform float uLight, uAlpha, uFocus; varying vec3 vN, vV; varying float vClear, vCapIn;
                void main() {
                    float f = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.0);
                    vec3 col = mix(vec3(0.02, 0.05, 0.05), vec3(0.55, 0.44, 0.28), f * 0.5) * (0.5 + 0.5 * uLight);
                    gl_FragColor = vec4(col, (0.5 + 0.5 * uFocus) * uAlpha * mix(vClear * (1.0 - vCapIn), 1.0, uFocus));
                    #include <colorspace_fragment>
                }`
        });
        const cap = new THREE.Mesh(face, capMat), side = new THREE.Mesh(wall, wallMat);
        cap.userData.i = i;
        // its own soft light, thrown into the mist around it
        const spill = new THREE.Mesh(new THREE.PlaneGeometry(W * 2.6, H * 2.0), new THREE.MeshBasicMaterial({ map: spillTex, color: avg, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false }));
        spill.position.z = -thick * 2;
        const g = new THREE.Group(); g.add(spill, side, cap);
        scene.add(g);
        return { g, cap, side, spill, cu, shared, avg, wk, f: 0 };
    });

    // a thin orbit of star dust that the works travel along: half behind him, half in front
    const DN = dustN ?? (mobile ? 500 : 1100);
    const du = new Float32Array(DN), dj = new Float32Array(DN * 3);
    for (let k = 0; k < DN; k++) { du[k] = Math.random(); dj.set([(Math.random() - 0.5) * 0.07, (Math.random() - 0.5) * 0.05, Math.random()], k * 3); }
    const dgeo = new THREE.BufferGeometry();
    dgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DN * 3), 3));
    dgeo.setAttribute('u', new THREE.BufferAttribute(du, 1));
    dgeo.setAttribute('jit', new THREE.BufferAttribute(dj, 3));
    const dU = { uTime: { value: 0 }, uC: { value: C }, uR: { value: new THREE.Vector2(Rx, Rz) }, uTilt: { value: new THREE.Matrix3().setFromMatrix4(tilt) },
        uSide: { value: 1 }, uScale: { value: 1 }, uAlpha: { value: 1 }, uCap,
        uPath: { value: pathTex }, uCurve: { value: curve ? 1 : 0 }, uFlow: { value: flow }, uZ: { value: new THREE.Vector2(zMin, zMax) } };
    const dustMat = side => new THREE.ShaderMaterial({
        uniforms: { ...dU, uSide: { value: side } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */`
            attribute float u; attribute vec3 jit; uniform float uTime, uSide, uScale, uCurve, uFlow; uniform vec3 uC; uniform vec2 uR, uZ; uniform mat3 uTilt; uniform vec4 uCap;
            uniform sampler2D uPath;
            varying float vA; varying vec3 vCol;
            ${boxGLSL}
            void main() {
                float a = (u + uTime * uFlow) * 6.2831853;
                vec3 wp; vCol = vec3(1.0, 0.9, 0.7);
                if (uCurve > 0.5) {
                    float uu = fract(u + uTime * uFlow);
                    wp = texture2D(uPath, vec2(uu, 0.25)).xyz + vec3(jit.x, jit.y, jit.x * 0.5) * uR.x * 1.4;
                    vCol = texture2D(uPath, vec2(uu, 0.75)).rgb;
                    vA = step(0.0, (wp.z - uC.z) * uSide + 0.0001);
                } else {
                    vec3 p = vec3(sin(a) * uR.x * (1.0 + jit.x), jit.y * uR.x, cos(a) * uR.y * (1.0 + jit.x));
                    wp = uC + uTilt * p;
                    vA = step(0.0, cos(a) * uSide);
                }
                vec4 mv = modelViewMatrix * vec4(wp, 1.0);
                gl_PointSize = clamp((1.2 + jit.z * 2.4) * uScale / -mv.z * 0.012, 1.0, 4.0);
                vA *= (0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (1.0 + jit.z * 2.0) + jit.z * 40.0), 2.0)) * (0.55 + 0.45 * uSide);
                gl_Position = projectionMatrix * mv;
                vA *= 1.0 - inBox(gl_Position.xy / gl_Position.w, uCap);
            }`,
        fragmentShader: /* glsl */`
            uniform float uAlpha; varying float vA; varying vec3 vCol;
            void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0 || vA <= 0.0) discard;
                gl_FragColor = vec4(vCol * exp(-r * 4.0) * (1.0 - r) * (1.0 - r) * vA * 0.8 * uAlpha, 1.0); }`
    });
    const dustBack = new THREE.Points(dgeo, dustMat(-1)), dustFront = new THREE.Points(dgeo, dustMat(1));
    [dustBack, dustFront].forEach(p => { p.frustumCulled = false; scene.add(p); });
    dustBack.renderOrder = 1; dustFront.renderOrder = 4;

    // a soft light on him from the work in focus, in that work's own colour
    const glowTex = softTex([[0, 'rgba(255,255,255,0.8)'], [0.4, 'rgba(255,255,255,0.22)'], [1, 'rgba(255,255,255,0)']]);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(fh * 0.7, fh * 0.7), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false }));
    glow.renderOrder = 3; scene.add(glow);
    // a small warm light in his open palm, brighter while a work passes under it
    const palm = hand ? new THREE.Mesh(new THREE.PlaneGeometry(fh * 0.08, fh * 0.08), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(1, 0.85, 0.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false })) : null;
    if (palm) { palm.renderOrder = 5; scene.add(palm); }

    // star dust gathers round the work in focus as it arrives, then stays as a faint twinkle along its rim
    const GN = mobile ? 90 : 170;
    const gTgt = new Float32Array(GN * 2), gOff = new Float32Array(GN * 4);
    for (let k = 0; k < GN; k++) {
        const u = Math.random() * 2 * (W + H); let x, y;
        if (u < W) { x = -W / 2 + u; y = H / 2; } else if (u < W + H) { x = W / 2; y = H / 2 - (u - W); }
        else if (u < 2 * W + H) { x = W / 2 - (u - W - H); y = -H / 2; } else { x = -W / 2; y = -H / 2 + (u - 2 * W - H); }
        const a = Math.random() * Math.PI * 2, r = W * (0.4 + Math.random() * 0.9);
        const sp = 1.04 + Math.random() * Math.random() * 0.14;   // a loose haze just off the rim, never a dotted line on it
        gTgt.set([x * sp, y * sp], k * 2);
        gOff.set([Math.cos(a) * r, Math.sin(a) * r * 0.7, (Math.random() - 0.5) * W * 0.6, Math.random()], k * 4);
    }
    const ggeo = new THREE.BufferGeometry();
    ggeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GN * 3), 3));
    ggeo.setAttribute('tgt', new THREE.BufferAttribute(gTgt, 2));
    ggeo.setAttribute('off', new THREE.BufferAttribute(gOff, 4));
    const gather = new THREE.Points(ggeo, new THREE.ShaderMaterial({
        uniforms: { uK: { value: 1 }, uTime: { value: 0 }, uScale: { value: 1 }, uAlpha: { value: 0 }, uCap },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */`
            attribute vec2 tgt; attribute vec4 off; uniform float uK, uTime, uScale, uAlpha; uniform vec4 uCap; varying float vA;
            void main() {
                float k = clamp(uK * (0.8 + off.w * 0.4), 0.0, 1.0), e = 1.0 - pow(1.0 - k, 3.0);
                vec3 p = mix(vec3(tgt, 0.0) + off.xyz, vec3(tgt, 0.002), e);
                p.xy += vec2(sin(uTime * 0.7 + off.w * 30.0), cos(uTime * 0.6 + off.w * 20.0)) * 0.004;
                vA = uAlpha * smoothstep(0.0, 0.12, k) * mix(1.0, 0.05 + 0.16 * pow(0.5 + 0.5 * sin(uTime * (1.0 + off.w * 2.0) + off.w * 40.0), 2.0), smoothstep(0.75, 1.0, k));
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_PointSize = clamp((1.2 + off.w * 2.2) * uScale / -mv.z * 0.012, 1.0, 3.5);
                gl_Position = projectionMatrix * mv;
                float yb = gl_Position.y / gl_Position.w;
                vA *= smoothstep(uCap.y + 0.4, uCap.y + 0.44, yb);   // never over the counter and caption below the work
            }`,
        fragmentShader: /* glsl */`
            varying float vA;
            void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0 || vA <= 0.0) discard;
                gl_FragColor = vec4(vec3(1.0, 0.88, 0.62) * exp(-r * 4.0) * (1.0 - r) * (1.0 - r) * vA, 1.0); }`
    }));
    gather.frustumCulled = false; gather.renderOrder = 8; scene.add(gather);
    let gatherT0 = -10;

    // ---------- motion state: everything snaps to a work, with a spring ----------
    const S = { pos: 0, vel: 0, target: 0, base: 0, k: 0, drag: false, hover: -1, last: 0, highlight: null, idle: 0, reduce: false, active: false, aspect: 1.6 };
    const ringPos = new THREE.Vector3(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), qRing = new THREE.Quaternion(), qFocus = new THREE.Quaternion();
    const camQ = new THREE.Quaternion(), e = new THREE.Euler(), fwd2 = new THREE.Vector3();
    const focus = () => ((Math.round(S.pos) % n) + n) % n;
    let lastFocus = -1;

    // where the work in focus sits on screen, as a share of the screen (ndc)
    function focusLayout(aspect) {
        const k = ar < 1 ? ar / 1.5 * 1.25 : 1;      // photographs stand taller and narrower
        // on a phone, a work scene's front panel sits low on his coat: clear of his face above and the scene's words below
        // and on a short phone chapter five's front panel rises and shrinks a little, clear of the chapter's words
        if (aspect < 0.8) { const short = key === 'projects';   // the picture fills the phone now, so chapter five's panel always rides above the words
            return { x: 0.0, y: key !== 'projects' ? -0.06 : short ? 0.06 : ar < 1 ? -0.12 : -0.2, w: (ar < 1 ? 0.95 : 1.16) * k * (short ? 0.76 : key !== 'projects' ? 0.8 : 1) }; }
        const w = (aspect > 1.5 ? 0.42 : 0.5) * k;
        return { x: 0.85 - w / 2, y: 0.08, w };
    }

    // Maleesa, Dec 28: every works carousel (chapter five's ring and each work scene) moves more slowly and gently,
    // on its own and when moved, on computers and phones alike
    const calm = true;
    const api = {
        n, panels, ar, key, calm,
        get focus() { return focus(); },
        get layout() { return focusLayout(S.aspect); },
        set reduce(v) { S.reduce = v; },
        // page scroll sets the base work; the visitor's own moves are kept on top of it
        setScroll(p) {
            const b = Math.round(Math.max(0, Math.min(1, p)) * (n - 1));
            if (b !== S.base) { S.base = b; S.target = S.base + S.k; if (S.reduce) S.pos = S.target; }
        },
        go(i) {
            S.soft = false;
            const cur = Math.round(S.target);
            S.target = cur + wrap(i - cur, n); S.k = S.target - S.base; S.last = performance.now();
            if (S.reduce) S.pos = S.target;
        },
        step(d) { S.soft = false; api.go(Math.round(S.target) + d); },
        dragBy(d) { S.drag = true; S.soft = false; S.pos += d; S.vel = d / Math.max(0.008, S.dt || 0.016); S.last = performance.now(); },
        release() {
            S.drag = false;
            // a flick carries on a little, then settles on the nearest work
            const throwTo = S.pos + (calm ? Math.max(-1, Math.min(1, S.vel * 0.12)) : Math.max(-2.5, Math.min(2.5, S.vel * 0.22)));
            S.target = Math.round(throwTo); S.k = S.target - S.base;
            if (S.reduce) { S.pos = S.target; S.vel = 0; }
        },
        setHover(i) { S.hover = i; if (i >= 0) S.last = performance.now(); },
        // a category pointed at: after a short pause its works glide forward, the first one turns into focus
        setHighlight(id) {
            if (id === S.highlight) return;
            S.highlight = id; S.hlT = S.time || 0;
            if (!id) return;
            const order = panels.map((p, i) => i).filter(i => panels[i].wk.gallery === id);
            panels.forEach(p => { p.hlRank = order.indexOf(panels.indexOf(p)); });
            if (order.length) {
                // the nearest of its works, going the short way round
                const cur = Math.round(S.target);
                const best = order.reduce((b, i) => Math.abs(wrap(i - cur, n)) < Math.abs(wrap(b - cur, n)) ? i : b, order[0]);
                S.soft = true; api.go(best); S.soft = true;
            }
        },
        setActive(a) { S.active = a; },
        pick(ndc, camera) {
            const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, camera);
            const hit = rc.intersectObjects(panels.map(p => p.cap), false)[0];
            return hit ? hit.object.userData.i : -1;
        },
        rectOf(i, camera, vw, vh) {
            const p = panels[i]; if (!p) return null;
            p.cap.updateWorldMatrix(true, false);
            let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
            for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                tmp.set(sx * W / 2, sy * H / 2, 0).applyMatrix4(p.cap.matrixWorld).project(camera);
                const x = (tmp.x + 1) / 2 * vw, y = (1 - tmp.y) / 2 * vh;
                x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
            }
            return { left: x0, top: y0, width: x1 - x0, height: y1 - y0 };
        },
        update(t, dt, camera, mouse) {
            S.dt = dt; S.aspect = camera.aspect;
            const now = performance.now();
            // a slow advance while nobody is touching it, paused while someone points at the works
            if (!S.reduce && S.active && !S.drag && S.hover < 0 && now - S.last > (calm ? 9000 : 6000)) { S.last = now; api.step(1); }
            if (!S.drag && !S.reduce) {
                // a pointed-at category turns the ring slowly and evenly; a drag, key or click answers quickly
                const a = S.soft ? (S.target - S.pos) * (calm ? 5 : 9) - S.vel * (calm ? 4.6 : 6) : calm ? (S.target - S.pos) * 11 - S.vel * 6.6 : (S.target - S.pos) * 30 - S.vel * 10.5;
                S.vel += a * dt; S.pos += S.vel * dt;
            } else if (S.reduce) S.pos = S.target;
            const pos = S.pos, speed = Math.min(1, Math.abs(S.vel) * 0.25);

            // the focus pose: fixed to the camera, front-facing, in the open air on his right
            const L = focusLayout(camera.aspect);
            { const hN = L.w * camera.aspect / ar, b = L.y - hN / 2; uCap.value.set(L.x - L.w / 2 - 0.13, b - 0.42, L.x + L.w / 2 + 0.06, L.y + hN / 2 + 0.04); }
            const dF = camera.position.distanceTo(C) * 0.62;
            camera.getWorldDirection(fwd);
            tmp.set(L.x, L.y, 0.5).unproject(camera).sub(camera.position).normalize();
            const fPos = camera.position.clone().addScaledVector(tmp, dF / tmp.dot(fwd));
            const visH = 2 * dF * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
            const fScale = (L.w * camera.aspect / 2) * visH / W;
            camQ.copy(camera.quaternion);
            e.set(-(mouse?.y || 0) * 0.1, (mouse?.x || 0) * 0.16, 0);
            qFocus.copy(camQ).multiply(new THREE.Quaternion().setFromEuler(e));

            const fwdC = camera.position.clone().sub(C).setY(0).normalize();
            const hl = S.highlight; S.time = t;
            // the highlight eases in and out over about a second, each matching work a little after the last
            S.hlAny = THREE.MathUtils.clamp((S.hlAny || 0) + (hl ? 1 : -1) * dt / 0.9, 0, 1);
            if (S.reduce) S.hlAny = hl ? 1 : 0;
            const hlE = ss(0, 1, S.hlAny);
            let gsum = 0; const gcol = new THREE.Color(0, 0, 0);
            let handLift = 0, fMax = 0, fP = null;
            panels.forEach((p, i) => {
                const d = wrap(i - pos, n);
                const f = ss(0, 1, 1 - Math.abs(d));
                p.f = f;
                // its place on the ring; the ring opens a little around the one that has left it
                const th = d * step + theta0 + Math.sign(d) * ss(0, 1, 1 - Math.abs(Math.abs(d) - 1)) * 0.3 * Math.min(1, n - 2 * Math.abs(d));   // closing again at the far side, so a ring of two or three turns without a jump
                ringAt(th, ringPos);
                const front = frontOf(th, ringPos);
                // passing under his open hand, a work lifts a little and brightens, as if he were presenting it
                let lift = 0;
                if (hand) { const dx = (ringPos.x - hand.x) / (xSpan * 0.32); lift = Math.exp(-dx * dx) * (1 - f); ringPos.y += lift * H * 0.45; handLift = Math.max(handLift, lift); }
                const want = hl && p.wk.gallery === hl && t - S.hlT > 0.1 * Math.max(0, p.hlRank || 0) ? 1 : 0;
                p.hlL = THREE.MathUtils.clamp((p.hlL || 0) + (want ? 1 : -1) * dt / 1.0, 0, 1);
                if (S.reduce) p.hlL = want;
                const m = ss(0, 1, p.hlL) * (1 - f);           // how far this work has come forward
                const dim = hlE * (1 - m) * (1 - f);          // the others step back as gently
                ringPos.lerp(camera.position, 0.05 * m).y += fh * 0.02 * m;
                const match = m > 0.5;
                // turned mostly to us, with a little yaw along the ring
                qRing.copy(camQ).multiply(new THREE.Quaternion().setFromEuler(e.set(0, -Math.sin(th) * 0.45, 0)));
                p.g.position.lerpVectors(ringPos, fPos, f);
                p.g.quaternion.slerpQuaternions(qRing, qFocus, f);
                const rs = (0.8 + 0.32 * front) * (1 + 0.08 * m - 0.1 * dim);
                p.g.scale.setScalar(THREE.MathUtils.lerp(rs, fScale, f));
                let light = 0.36 + 0.36 * front;
                light *= (1 + 0.35 * m) * (1 - 0.45 * dim);
                if (S.hover === i) light += 0.1;
                light += lift * 0.3;
                p.shared.uLight.value = THREE.MathUtils.lerp(light, 1.0, f);
                p.cu.uMist.value = (0.12 + 0.45 * (1 - front)) * (1 - f) * (1 - 0.6 * m) + 0.25 * dim;
                if (sun) {
                    tmp.copy(sun).project(camera); fwd2.copy(p.g.position).project(camera);
                    p.cu.uSun.value.set((tmp.x - fwd2.x) * camera.aspect, tmp.y - fwd2.y).normalize();
                }
                p.spill.material.opacity = (0.04 + 0.05 * front) * (1 - f) + 0.1 * f;
                p.shared.uFocus.value = f;
                p.spill.material.color.copy(p.avg);
                if (f > fMax) { fMax = f; fP = p; }
                p.shared.uBend.value = THREE.MathUtils.lerp(0.34, 0.14, f) + speed * 0.35 * (1 - f);
                p.cu.uBias.value = THREE.MathUtils.lerp((1 - front) * 2.2 * (1 - 0.7 * m) + dim * 0.6, 0, f);
                p.cu.uSheen.value = 0.2 + th * 0.35 + (mouse?.x || 0) * 0.15 * f;
                p.shared.uAlpha.value = 1;
                // portrait phones: one clear work in front; its two neighbours wait quietly at the sides, a hint that there
                // are more; the rest melt into the mist, and nothing is ever cut by the edge of the screen
                if (S.aspect < 0.8 && f < 1) {
                    const ad = Math.abs(d);
                    fwd2.copy(p.g.position).project(camera);
                    const edge = ss(0.98, 0.72, Math.abs(fwd2.x)) * ss(0.95, 0.7, fwd2.y) * ss(-0.4, -0.08, fwd2.y);   // and never behind the words below
                    const near = ad < 1.5 ? 0.62 : 0.62 * ss(2.4, 1.5, ad);
                    p.shared.uAlpha.value = THREE.MathUtils.lerp(near * edge, 1, f);
                    p.spill.material.opacity *= near * edge;
                    p.cu.uMist.value = Math.min(1, p.cu.uMist.value + 0.25 * (1 - f));
                }
                if (few) { const far = ss(n / 2, n / 2 - 0.42, Math.abs(d)); p.shared.uAlpha.value *= far; p.spill.material.opacity *= far; }
                // behind him, in front of him, or in focus
                const behind = (curve ? ringPos.z < C.z - 0.05 : Math.cos(th) < -0.05) && f < 0.5;
                p.g.children.forEach(m => { m.renderOrder = f > 0.5 ? 7 : behind ? 1 : 4; });
                if (f > 0) { gsum += f; gcol.add(p.avg.clone().multiplyScalar(f)); }
            });
            // the light he catches from the work in focus
            glow.position.lerpVectors(fPos, glowAt || C, 0.62).add(new THREE.Vector3(0, fh * 0.05, 0.05));
            glow.quaternion.copy(camQ);
            if (gsum > 0) glow.material.color.copy(gcol.multiplyScalar(1 / gsum)).lerp(new THREE.Color(1, 0.86, 0.62), 0.35);
            glow.material.opacity = 0.2 * Math.min(1, gsum);
            if (palm) { palm.position.copy(hand); palm.quaternion.copy(camQ); palm.material.opacity = 0.06 + 0.34 * handLift * (0.85 + 0.15 * Math.sin(t * 3.0)); }
            dustBack.material.uniforms.uTime.value = dustFront.material.uniforms.uTime.value = t;
            const sc = window.innerHeight * (window.devicePixelRatio || 1);
            dustBack.material.uniforms.uScale.value = dustFront.material.uniforms.uScale.value = sc;
            if (fP) { gather.position.copy(fP.g.position); gather.quaternion.copy(fP.g.quaternion); gather.scale.copy(fP.g.scale); }
            gather.material.uniforms.uTime.value = t;
            gather.material.uniforms.uScale.value = sc;
            gather.material.uniforms.uK.value = S.reduce ? 1 : Math.min(1, (t - gatherT0) / 1.6);
            gather.material.uniforms.uAlpha.value = ss(0.5, 1, fMax);
            const fi = focus();
            if (fi !== lastFocus) { lastFocus = fi; gatherT0 = t; window.dispatchEvent(new CustomEvent('workfocus', { detail: { key, i: fi, n } })); }
        },
        uText, uEdge, uCap, curve, ringAt, get pos() { return S.pos; },
        // a point on the top edge of a work still out on the ring (somewhere a butterfly can land), or null
        edgeOf(i, out, along = 0.25) {
            const p = panels[i]; if (!p || p.f > 0.05 || !p.g.visible) return null;
            p.cap.updateWorldMatrix(true, false);
            return p.cap.localToWorld(out.set(W * along, H * 0.5, 0));
        },
        panelPos: i => panels[i]?.g.position
    };
    return api;
}

// input: drag and flick, sideways wheel, arrow keys, swipe; vertical scrolling always goes to the page
export function bindOrbitInput(el, getOrbit, getCamera, { reduce, redraw, isActive }) {
    if (!el) return;
    el.style.touchAction = 'pan-y';
    const skip = t => t.closest('.place-copy, .work-caption, a, button, summary');
    const ndc = ev => new THREE.Vector2(ev.clientX / innerWidth * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
    let down = null;
    el.addEventListener('pointerdown', ev => {
        const O = getOrbit(); if (!O || skip(ev.target) || !isActive()) return;
        down = { x: ev.clientX, y: ev.clientY, lx: ev.clientX, moved: false, id: ev.pointerId };
        if (ev.pointerType === 'mouse') ev.preventDefault();   // no stray text selection while dragging
    });
    el.addEventListener('pointermove', ev => {
        const O = getOrbit(); if (!O || !isActive()) return;
        if (down && ev.pointerId === down.id) {
            const dx = ev.clientX - down.lx, tx = ev.clientX - down.x, ty = ev.clientY - down.y;
            if (!down.moved && Math.abs(tx) > 8 && Math.abs(tx) > Math.abs(ty)) { down.moved = true; el.setPointerCapture?.(ev.pointerId); el.classList.add('is-dragging'); }
            if (down.moved) { O.dragBy(-dx / (innerWidth * (innerWidth < 700 ? (O.calm ? 0.5 : 0.35) : O.calm ? 0.26 : 0.16))); redraw?.(); }
            down.lx = ev.clientX;
            return;
        }
        if (ev.pointerType === 'mouse' && !skip(ev.target)) {
            const i = O.pick(ndc(ev), getCamera());
            O.setHover(i);
            el.classList.toggle('is-over-work', i >= 0);
        }
    });
    const up = ev => {
        const O = getOrbit(); if (!O || !down || ev.pointerId !== down.id) return;
        el.classList.remove('is-dragging');
        if (down.moved) { O.release(); redraw?.(); }
        else if (!skip(ev.target)) {
            const i = O.pick(ndc(ev), getCamera());
            if (i >= 0 && i === O.focus) window.dispatchEvent(new CustomEvent('workopen', { detail: { key: O.key, i } }));
            else if (i >= 0) { O.go(i); redraw?.(); }
        }
        down = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', ev => { if (down?.moved) getOrbit()?.release(); down = null; el.classList.remove('is-dragging'); });
    el.addEventListener('pointerleave', () => { getOrbit()?.setHover(-1); el.classList.remove('is-over-work'); });
    // sideways wheel or trackpad turns the ring; up and down stays with the page
    let acc = 0, accT = 0, lastStep = 0;
    el.addEventListener('wheel', ev => {
        const O = getOrbit(); if (!O || !isActive()) return;
        if (Math.abs(ev.deltaX) <= Math.abs(ev.deltaY) && !ev.shiftKey) return;
        ev.preventDefault();
        const d = ev.shiftKey && !ev.deltaX ? ev.deltaY : ev.deltaX;
        const now = performance.now(); if (now - accT > 300) acc = 0; accT = now;
        acc += d;
        if (O.calm && now - lastStep < 900) { acc = 0; return; }   // the calm scenes: one work per gesture, at most
        if (Math.abs(acc) > (O.calm ? 90 : 60)) { O.step(Math.sign(acc)); acc = 0; lastStep = now; redraw?.(); }
    }, { passive: false });
    window.addEventListener('keydown', ev => {
        const O = getOrbit(); if (!O || !isActive() || document.querySelector('dialog[open]')) return;
        if (ev.target.closest?.('input, textarea, select')) return;
        if (ev.key === 'ArrowRight') { O.step(1); redraw?.(); ev.preventDefault(); }
        if (ev.key === 'ArrowLeft') { O.step(-1); redraw?.(); ev.preventDefault(); }
    });
}
