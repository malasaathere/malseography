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
        // the overscan mirrors the painting's edge outwards instead of smearing it
        const u = (u0 - 0.5) * OS + 0.5, v = (v0 - 0.5) * OS + 0.5;
        uv.setXY(i, u, v);
        const d = depth.at(Math.min(1, Math.max(0, u)), 1 - Math.min(1, Math.max(0, v)));
        const P = new THREE.Vector3(p.getX(i), p.getY(i), 0);
        const Q = alongRay(P, kOf(d));
        p.setXYZ(i, Q.x, Q.y, Q.z);
    }
    geo.computeBoundingSphere();
    const plateTex = tex(opts.plate);
    plateTex.wrapS = plateTex.wrapT = THREE.MirroredRepeatWrapping;
    const plate = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false }));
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
        const rim = opts.rim || [1.0, 0.84, 0.55];
        fmat.onBeforeCompile = sh => {
            sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
                vec4 tc = texture2D(map, vMapUv);
                tc.a = smoothstep(0.3, 0.95, tc.a);       // trim the cut-out's soft fringe
                // a thin rim of the scene's light along the edge that faces it
                float side = texture2D(map, vMapUv + vec2(${opts.rimDir?.[0] ?? -0.012}, ${opts.rimDir?.[1] ?? -0.008})).a;
                float rimA = clamp(tc.a - smoothstep(0.3, 0.95, side), 0.0, 1.0);
                tc.rgb += vec3(${rim.join(',')}) * rimA * 0.35;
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

    // works floating around him: rounded, gold-edged panels on two slow rings (Projects)
    const rings = [];
    if (opts.works && figure) {
        const fh = figure.geometry.parameters.height, cx = figure.position.x, cy = figure.position.y + fh * 0.5, cz = figure.position.z;
        const round = (() => {
            const cv = document.createElement('canvas'); cv.width = 160; cv.height = 100;
            const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(2, 2, 156, 96, 10); g.fill();
            return new THREE.CanvasTexture(cv);
        })();
        const edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.62, 0.4), alphaMap: round, alphaTest: 0.5, toneMapped: false });
        [[0.36, 7, 0.02, 0.1], [0.52, 9, -0.12, -0.07]].forEach(([rr, n, yOff, speed], ri) => {
            const g = new THREE.Group();
            g.position.set(cx, cy + yOff * fh, cz);
            g.rotation.x = 0.22; g.userData.speed = speed;
            const w = fh * (ri ? 0.15 : 0.12), h = w * 0.62;
            for (let i = 0; i < n; i++) {
                const src = opts.works[(i * 3 + ri * 5) % opts.works.length];
                const t = tex(src);
                const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.8, 0.84, 0.82), alphaMap: round, alphaTest: 0.5, toneMapped: false }));
                t.onUpdate = () => {
                    const ia = t.image.width / t.image.height, pa = w / h;
                    if (ia > pa) { t.repeat.set(pa / ia, 1); t.offset.set((1 - pa / ia) / 2, 0); } else { t.repeat.set(1, ia / pa); t.offset.set(0, (1 - ia / pa) / 2); }
                };
                const edge = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.035, h * 1.055), edgeMat);
                edge.position.z = -0.02 * fh / 7;
                m.renderOrder = 4; edge.renderOrder = 3;
                const holder = new THREE.Group(); holder.add(edge, m);
                const a = i / n * Math.PI * 2;
                holder.userData.a = a;
                holder.position.set(Math.sin(a) * rr * fh, 0, Math.cos(a) * rr * fh * 0.45);
                g.add(holder);
            }
            scene.add(g); rings.push(g);
        });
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
        gs[i] = 0.012 + Math.pow(Math.random(), 3) * 0.05; gph[i] = Math.random() * 6.28;
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
    gg.setAttribute('color', new THREE.BufferAttribute(gc, 3));
    gg.setAttribute('size', new THREE.BufferAttribute(gs, 1));
    gg.setAttribute('phase', new THREE.BufferAttribute(gph, 1));
    const gU = { uTime: { value: 0 }, uScale: { value: 1 }, uFocus: { value: BASE_D } };
    const glints = new THREE.Points(gg, new THREE.ShaderMaterial({
        uniforms: gU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec3 color; attribute float size; attribute float phase;
            uniform float uTime, uScale, uFocus; varying vec3 vC; varying float vA;
            void main() {
                vec3 p = position;
                p.y += mod(uTime * 0.08 + phase, 3.0) * 0.4 - 0.6;
                p.x += sin(uTime * 0.4 + phase * 3.0) * 0.12;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                float dep = -mv.z, blur = clamp(abs(dep - uFocus) / (uFocus * 0.5), 0.0, 2.0);
                gl_PointSize = min(size * (1.0 + blur * 2.0) * uScale / dep, 40.0);
                vA = (0.55 + 0.45 * sin(uTime * 1.7 + phase * 7.0)) / (1.0 + blur * 2.5);
                vC = color;
                gl_Position = projectionMatrix * mv;
            }`,
        fragmentShader: `varying vec3 vC; varying float vA;
            void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
                gl_FragColor = vec4(vC * vA * smoothstep(1.0, 0.1, r), 1.0); }`
    }));
    glints.frustumCulled = false;
    scene.add(glints);

    // on tall phone screens the camera slides over to keep him in view
    const focusX = figure ? Math.max(-Ww / 2 + 1.8, Math.min(Ww / 2 - 1.8, figure.position.x)) : 0;
    return {
        focusX, noPhoneFrame: !!opts.noPhoneFrame,
        scene, plate, figure, mists, glints, gU, C, Hw, Ww, aspect,
        // fov that covers the screen with the painting from the rest pose
        fovFor(screenAspect) {
            const v = screenAspect > aspect ? 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2)) * aspect / screenAspect) : THREE.MathUtils.degToRad(BASE_FOV);
            return THREE.MathUtils.radToDeg(v) * 0.94;   // a little zoom, so camera moves never reveal an edge
        },
        update(t) {
            gU.uTime.value = t;
            mists.forEach(m => { m.position.x = m.userData.x + Math.sin(t * 0.06 + m.userData.ph) * 0.9; m.material.opacity = m.userData.o * (0.75 + 0.25 * Math.sin(t * 0.25 + m.userData.ph)); });
            if (figure) figure.scale.y = 1 + Math.sin(t * 1.1) * 0.0025;   // a breath
            rings.forEach(g => {
                g.rotation.y = t * g.userData.speed;
                // keep each work turned mostly to the viewer, so it reads all the way round
                g.children.forEach(h => {
                    const w = Math.atan2(Math.sin(g.rotation.y + h.userData.a), Math.cos(g.rotation.y + h.userData.a));
                    h.rotation.y = w * 0.2 - g.rotation.y;
                    h.position.y = Math.sin(t * 0.5 + h.userData.a * 3) * 0.04;
                });
            });
        }
    };
}
