// Places in the journey: each approved painting becomes a small 3D set.
// The plate is pushed into depth along the camera's rays (so it matches the painting exactly from the
// rest position, and opens up with parallax as the camera moves), the character stands on his own layer
// with a rim of light from the scene, and live mist, glints and a butterfly sit between the layers.
// figure.glb (optional, later): pass `model` with a loaded scene to replace the painted cut-out.
import * as THREE from 'three';

export const BASE_D = 11;          // camera distance at the rest pose
const BASE_FOV = 42;

const loader = new THREE.TextureLoader();
function tex(src, srgb = true) {
    const t = loader.load(src);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
}
function readDepth(src) {
    return new Promise(res => {
        const img = new Image();
        img.onload = () => {
            const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
            const g = c.getContext('2d'); g.drawImage(img, 0, 0);
            const d = g.getImageData(0, 0, img.width, img.height).data;
            res({ w: img.width, h: img.height, at: (u, v) => {
                const x = Math.min(img.width - 1, Math.max(0, Math.round(u * (img.width - 1))));
                const y = Math.min(img.height - 1, Math.max(0, Math.round(v * (img.height - 1))));
                return d[(y * img.width + x) * 4] / 255;
            } });
        };
        img.src = src;
    });
}
function radial(stops) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// opts: { plate, depth, size:[w,h], figure, figBox:[x0,y0,x1,y1], feet:[x,y], depthScale, bg, mist, glints, mobile }
export async function buildPlace(opts) {
    const [IW, IH] = opts.size, aspect = IW / IH;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(opts.bg || 0x06201c);
    const C = new THREE.Vector3(0, 0, BASE_D);
    const Hw = 2 * BASE_D * Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)), Ww = Hw * aspect;
    // image pixel -> point on the z = 0 picture plane
    const onPlane = (px, py) => new THREE.Vector3((px / IW - 0.5) * Ww, (0.5 - py / IH) * Hw, 0);
    const ds = opts.depthScale ?? 0.32;
    const kOf = d => 1 + (0.5 - d) * 2 * ds;          // far (d=0) pushed back, near (d=1) pulled forward
    const alongRay = (P, k) => C.clone().add(P.clone().sub(C).multiplyScalar(k));

    const depth = await readDepth(opts.depth);

    // the painted plate, pushed into depth; overscanned so its edges never show
    const OS = opts.mobile ? 1.45 : 1.25;
    const segX = opts.mobile ? 110 : 180, segY = Math.round(segX / aspect);
    const geo = new THREE.PlaneGeometry(Ww * OS, Hw * OS, segX, segY);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
        // stretch the outer band of the texture, so the overscan carries the painting's edge outwards
        const u0 = uv.getX(i), v0 = uv.getY(i);
        const u = (u0 - 0.5) * OS + 0.5, v = (v0 - 0.5) * OS + 0.5;
        uv.setXY(i, u, v);
        const d = depth.at(Math.min(1, Math.max(0, u)), 1 - Math.min(1, Math.max(0, v)));
        const P = new THREE.Vector3(p.getX(i), p.getY(i), 0);
        const Q = alongRay(P, kOf(d));
        p.setXYZ(i, Q.x, Q.y, Q.z);
    }
    geo.computeBoundingSphere();
    const plateTex = tex(opts.plate);
    // beyond the painting's edge: no mirrored copies, the edge colour melts into the scene's own dark
    const pmat = new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false });
    const edgeCol = new THREE.Color(opts.bg || 0x06201c);
    pmat.onBeforeCompile = sh => {
        sh.uniforms.uEdge = { value: edgeCol };
        sh.fragmentShader = 'uniform vec3 uEdge;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
            vec2 uvc = clamp(vMapUv, 0.0, 1.0);
            vec4 sampledDiffuseColor = texture2D(map, uvc);
            diffuseColor *= sampledDiffuseColor;
            vec2 o = max(abs(vMapUv - 0.5) - 0.5, 0.0) / ${(0.5 * (1.0)).toFixed(2)};
            float out_ = smoothstep(0.0, 0.03, max(o.x, o.y));
            diffuseColor.rgb = mix(diffuseColor.rgb, uEdge, out_);`);
    };
    const plate = new THREE.Mesh(geo, pmat);
    scene.add(plate);

    // the character on his own layer, standing where the painting put him
    let figure = null;
    if (opts.figure) {
        const [x0, y0, x1, y1] = opts.figBox;
        const [fx, fy] = opts.feet;
        const kf = opts.figK ?? (kOf(depth.at(fx / IW, fy / IH)) - 0.015);
        const A = alongRay(onPlane(x0, y1), kf), B = alongRay(onPlane(x1, y0), kf);
        // pivot at his feet, so a breath lifts the chest and not the boots
        const fgeo = new THREE.PlaneGeometry(B.x - A.x, B.y - A.y);
        fgeo.translate(0, (B.y - A.y) / 2, 0);
        const fmat = new THREE.MeshBasicMaterial({ map: tex(opts.figure), transparent: true, depthWrite: false, toneMapped: false });
        fmat.onBeforeCompile = sh => {
            sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
                vec4 tc = texture2D(map, vMapUv);
                tc.a = smoothstep(0.3, 0.95, tc.a);       // trim the cut-out's soft fringe
                // the rim of the scene's light is baked into the cut-out (scratch/bake_rim.py)
                // sit him in the same air: a touch of the scene's haze
                tc.rgb = mix(tc.rgb, vec3(0.08, 0.2, 0.19), 0.06);
                diffuseColor *= tc;`);
        };
        figure = new THREE.Mesh(fgeo, fmat);
        figure.position.set((A.x + B.x) / 2, A.y, A.z);
        figure.renderOrder = 2;
        scene.add(figure);
        // a soft contact shadow under his feet
        const sh = new THREE.Mesh(new THREE.PlaneGeometry((B.x - A.x) * 1.4, (B.x - A.x) * 0.35),
            new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(0,0,0,0.55)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
        const F = alongRay(onPlane(fx, fy), kf + 0.005);
        sh.position.copy(F); sh.renderOrder = 1;
        scene.add(sh);
    }

    // works orbiting him (Projects): one even ring; one work at a time turns to the front, in focus
    const orbit = { group: null, panels: [], focus: 0, front: opts.orbitFront ?? 0.55 };
    const gUText = { value: new THREE.Vector2(0, 0) };
    if (opts.works && figure) {
        const fh = figure.geometry.parameters.height, cx = figure.position.x, cy = figure.position.y + fh * 0.46, cz = figure.position.z;
        const n = opts.works.length, R = fh * (opts.orbitR ?? 0.5), w = fh * 0.17, h = w * 0.66;
        const g = new THREE.Group();
        g.position.set(cx, cy, cz);
        g.rotation.x = 0.16; g.rotation.z = -0.05;
        const geo = new THREE.PlaneGeometry(w, h);
        opts.works.forEach((wk, i) => {
            const t = tex(wk.image);
            const u = { map: { value: t }, uCover: { value: new THREE.Vector4(1, 1, 0, 0) }, uSize: { value: new THREE.Vector2(w, h) },
                uFocus: { value: 0 }, uFade: { value: 1 }, uText: gUText };
            t.onUpdate = () => {
                const ia = t.image.width / t.image.height, pa = w / h;
                u.uCover.value.set(ia > pa ? pa / ia : 1, ia > pa ? 1 : ia / pa, ia > pa ? (1 - pa / ia) / 2 : 0, ia > pa ? 0 : (1 - ia / pa) / 2);
            };
            const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
                uniforms: u, transparent: true, depthWrite: false,
                vertexShader: `uniform vec2 uText; varying vec2 vUv; varying float vClear; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                    vec2 ndc = gl_Position.xy / gl_Position.w;
                    vClear = (uText.x == 0.0 ? 1.0 : smoothstep(-0.02, 0.2, ndc.x * -uText.x + 0.22)) * (uText.y == 0.0 ? 1.0 : smoothstep(-0.6, -0.25, ndc.y)); }`,
                fragmentShader: `uniform sampler2D map; uniform vec4 uCover; uniform vec2 uSize; uniform float uFocus, uFade; varying vec2 vUv; varying float vClear;
                    float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
                    void main() {
                        vec2 p = (vUv - 0.5) * uSize;
                        float d = box(p, uSize * 0.5, uSize.y * 0.07);
                        float aa = fwidth(d);
                        float a = 1.0 - smoothstep(-aa, aa, d);
                        if (a <= 0.0) discard;
                        vec4 c = texture2D(map, vUv * uCover.xy + uCover.zw);
                        vec3 col = mix(vec3(0.035, 0.09, 0.085), c.rgb, c.a);          // any transparency sits on the night, never cream
                        float l = dot(col, vec3(0.299, 0.587, 0.114));
                        col = mix(vec3(l), col, 0.55 + 0.45 * uFocus);                    // the rest are calm: a little desaturated
                        col *= mix(0.55, 0.92, uFocus);                                   // and dimmer; nothing reaches the bloom
                        float edge = 1.0 - smoothstep(0.0, aa * 2.5, abs(d + aa * 1.5));
                        col += vec3(0.95, 0.85, 0.65) * edge * mix(0.12, 0.35, uFocus);  // a hairline of light, not a frame
                        gl_FragColor = vec4(col * uFade, a * vClear);
                        #include <colorspace_fragment>
                    }`
            }));
            m.renderOrder = 4;
            const holder = new THREE.Group(); holder.add(m);
            holder.userData = { a: i / n * Math.PI * 2, u, wk };
            g.add(holder); orbit.panels.push(holder);
        });
        orbit.group = g; orbit.R = R; orbit.n = n;
        scene.add(g);
    }

    // drifting mist between the layers
    const mistTex = radial([[0, 'rgba(255,255,255,0.5)'], [0.5, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']]);
    const mists = [];
    (opts.mist || [[0.5, 0.78, 0.85, 0.5, 0.22], [0.25, 0.72, 0.95, 0.4, 0.12], [0.78, 0.7, 0.9, 0.45, 0.14], [0.5, 0.9, 0.62, 0.7, 0.1]]).forEach(([u, v, k, w, o], i) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(Ww * w, Hw * w * 0.35),
            new THREE.MeshBasicMaterial({ map: mistTex, color: opts.mistColor || 0x8fcfcf, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        m.position.copy(alongRay(onPlane(u * IW, v * IH), k));
        m.userData = { x: m.position.x, o, ph: i * 1.9 };
        m.renderOrder = 3;
        scene.add(m); mists.push(m);
    });

    // glints and spores at every depth, lit like the painting
    const N = opts.mobile ? 900 : 2200;
    const gp = new Float32Array(N * 3), gc = new Float32Array(N * 3), gs = new Float32Array(N), gph = new Float32Array(N);
    const warm = new THREE.Color(1.0, 0.82, 0.5), cool = new THREE.Color(0.7, 0.95, 0.9);
    for (let i = 0; i < N; i++) {
        const u = Math.random() * 1.3 - 0.15, v = Math.random() * 1.2 - 0.1, k = 0.45 + Math.random() * 1.0;
        const Q = alongRay(onPlane(u * IW, v * IH), k);
        gp.set([Q.x, Q.y, Q.z], i * 3);
        const c = Math.random() < (opts.warmth ?? 0.45) ? warm : cool;
        const b = 0.5 + Math.random() * 0.8;
        gc.set([c.r * b, c.g * b, c.b * b], i * 3);
        gs[i] = 0.006 + Math.pow(Math.random(), 4) * 0.03; gph[i] = Math.random() * 6.28;
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
    gg.setAttribute('color', new THREE.BufferAttribute(gc, 3));
    gg.setAttribute('size', new THREE.BufferAttribute(gs, 1));
    gg.setAttribute('phase', new THREE.BufferAttribute(gph, 1));
    const gU = { uTime: { value: 0 }, uScale: { value: 1 }, uFocus: { value: BASE_D }, uText: { value: new THREE.Vector2(0, 0) } };
    const glints = new THREE.Points(gg, new THREE.ShaderMaterial({
        uniforms: gU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec3 color; attribute float size; attribute float phase;
            uniform float uTime, uScale, uFocus; uniform vec2 uText; varying vec3 vC; varying float vA, vSharp;
            void main() {
                vec3 p = position;
                p.y += mod(uTime * 0.05 + phase, 3.0) * 0.3 - 0.45;
                p.x += sin(uTime * 0.3 + phase * 3.0) * 0.08;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                float dep = -mv.z, blur = clamp(abs(dep - uFocus) / (uFocus * 0.6), 0.0, 1.5);
                gl_PointSize = clamp(size * (1.0 + blur * 0.8) * uScale / dep, 1.5, 9.0);
                // a slow breathe with the odd sparkle
                float tw = 0.5 + 0.5 * sin(uTime * (0.8 + fract(phase) * 1.6) + phase * 7.0);
                tw = 0.35 + 0.65 * tw * tw + 0.6 * pow(max(0.0, sin(uTime * 0.37 + phase * 13.0)), 40.0);
                vA = tw / (1.0 + blur * 2.0);
                vSharp = 1.0 - blur / 1.5;
                gl_Position = projectionMatrix * mv;
                // stay clear of the words: fade over the copy's side (x) or, on phones, the bottom (y)
                vec2 ndc = gl_Position.xy / gl_Position.w;
                float clearX = uText.x == 0.0 ? 1.0 : smoothstep(-0.02, 0.25, ndc.x * -uText.x + 0.3);
                float clearY = uText.y == 0.0 ? 1.0 : uText.y > 0.0 ? smoothstep(-0.55, -0.15, ndc.y) : 0.35 + 0.65 * smoothstep(0.05, -0.2, ndc.y);
                vA *= mix(0.08, 1.0, clearX * clearY);
                vC = color;
            }`,
        fragmentShader: `varying vec3 vC; varying float vA, vSharp;
            void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
                float core = exp(-r * mix(5.0, 12.0, vSharp)), halo = exp(-r * 2.5) * 0.25;
                gl_FragColor = vec4(vC * vA * (core + halo) * (1.0 - r), 1.0); }`
    }));
    glints.frustumCulled = false;
    scene.add(glints);

    // on tall phone screens the camera slides over to keep him in view
    const focusX = figure ? Math.max(-Ww / 2 + 1.8, Math.min(Ww / 2 - 1.8, figure.position.x)) : 0;
    return {
        focusX, noPhoneFrame: !!opts.noPhoneFrame, shiftX: opts.shiftX || 0,
        scene, plate, figure, mists, glints, gU, C, Hw, Ww, aspect, orbit, gUText,
        // fov that covers the screen with the painting from the rest pose
        fovFor(screenAspect) {
            const v = screenAspect > aspect ? 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * aspect / screenAspect) : THREE.MathUtils.degToRad(BASE_FOV);
            return THREE.MathUtils.radToDeg(v) * 0.94;   // a little zoom, so camera moves never reveal an edge
        },
        update(t) {
            gU.uTime.value = t;
            mists.forEach(m => { m.position.x = m.userData.x + Math.sin(t * 0.06 + m.userData.ph) * 0.9; m.material.opacity = m.userData.o * (0.75 + 0.25 * Math.sin(t * 0.25 + m.userData.ph)); });
            if (figure) figure.scale.y = 1 + Math.sin(t * 1.1) * 0.0025;   // a breath
            if (orbit.group) {
                // p (0..1) walks the ring so each work comes forward in turn; the front slot sits to his right
                const n = orbit.n, step = Math.PI * 2 / n;
                const p = Math.max(0, Math.min(1, orbit.progress ?? 0));
                const rot = -p * (n - 1) * step + Math.sin(t * 0.18) * 0.03;
                const slot = orbit.front;
                let best = 0, bestD = 9;
                orbit.panels.forEach((h, i) => {
                    let a = h.userData.a + rot;
                    const da = Math.atan2(Math.sin(a), Math.cos(a));
                    const f = Math.max(0, 1 - Math.abs(da) / (step * 0.75));
                    const fs = f * f * (3 - 2 * f);
                    if (Math.abs(da) < bestD) { bestD = Math.abs(da); best = i; }
                    const ang = da + slot;
                    const front = Math.cos(ang);
                    h.position.set(Math.sin(ang) * orbit.R * (1 + fs * 0.25), Math.sin(t * 0.5 + i * 1.7) * 0.03 + fs * 0.08, front * orbit.R * 0.6 + fs * orbit.R * 0.5);
                    h.rotation.y = -Math.sin(ang) * 0.5 * (1 - fs);
                    h.scale.setScalar(0.8 + fs * 0.6);
                    h.userData.u.uFocus.value = fs;
                    h.userData.u.uFade.value = 0.45 + 0.55 * (front * 0.5 + 0.5);
                    // the back half of the ring passes behind him
                    h.renderOrder = front < -0.05 ? 1 : 4 + Math.round(fs * 10);
                    h.children[0].renderOrder = h.renderOrder;
                });
                orbit.focus = best;
            }
        }
    };
}
