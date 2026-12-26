// Live butterflies, one kind for the whole site: a slim body, fine antennae and four wings that glow like the
// painted ones. They fly the way real ones do: bursts of quick, uneven wingbeats with short glides between, the
// body bobbing against each beat, a wandering path with sudden small turns, banking into the turns. Now and then
// one lands on a flower, his shoulder or a work's edge, slowly opens and closes its wings, and takes off again.
// They scatter from the cursor and keep clear of the words, his face and the work in focus.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

// a wing, painted once: a warm glowing membrane, darker veins, a brighter rim and a few pale spots
function wingTexture(hind) {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    const shape = () => {
        g.beginPath();
        if (!hind) {                       // forewing: a broad triangle, root along the body, apex forward and out
            g.moveTo(3, 40);
            g.bezierCurveTo(30, 18, 80, 4, 118, 6);
            g.bezierCurveTo(127, 8, 126, 22, 122, 34);
            g.bezierCurveTo(116, 62, 104, 92, 84, 108);
            g.bezierCurveTo(60, 120, 24, 116, 3, 100);
        } else {                           // hindwing: a rounded lobe tucked under the forewing's rear edge
            g.moveTo(3, 8);
            g.bezierCurveTo(40, 2, 86, 14, 104, 40);
            g.bezierCurveTo(122, 66, 112, 104, 84, 120);
            g.bezierCurveTo(60, 128, 30, 118, 14, 96);
            g.bezierCurveTo(6, 80, 3, 50, 3, 8);
        }
        g.closePath();
    };
    g.save(); shape(); g.clip();
    const gr = g.createRadialGradient(4, hind ? 30 : 70, 2, 4, hind ? 30 : 70, 125);
    gr.addColorStop(0, 'rgba(255,244,214,1)'); gr.addColorStop(0.35, 'rgba(255,222,160,0.9)');
    gr.addColorStop(0.8, 'rgba(240,176,90,0.6)'); gr.addColorStop(1, 'rgba(230,160,70,0.5)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    // veins
    g.strokeStyle = 'rgba(60,30,8,0.5)'; g.lineWidth = 1.3;
    const ry = hind ? 30 : 70;
    const veins = hind ? [[104, 44], [112, 76], [96, 106], [66, 122], [34, 112]] : [[118, 8], [124, 28], [118, 54], [104, 84], [80, 108], [44, 116]];
    veins.forEach(([x, y]) => { g.beginPath(); g.moveTo(4, ry); g.quadraticCurveTo((4 + x) / 2, ry * 0.5 + y * 0.5, x, y); g.stroke(); });
    // the outer margin: a brighter rim with pale spots, as in the paintings
    g.lineWidth = 6; g.strokeStyle = 'rgba(255,246,220,0.55)'; shape(); g.stroke();
    g.fillStyle = 'rgba(255,255,245,0.85)';
    (hind ? [[100, 90], [86, 110], [62, 118]] : [[116, 18], [118, 40], [108, 70]]).forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 2.4, 0, TAU); g.fill(); });
    g.restore();
    // soften the cut edge a touch
    const c2 = document.createElement('canvas'); c2.width = c2.height = S;
    const g2 = c2.getContext('2d'); g2.filter = 'blur(0.7px)'; g2.drawImage(c, 0, 0);
    const t = new THREE.CanvasTexture(c2); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function glowTexture() {
    const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), d = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const r2 = ((x - 31.5) ** 2 + (y - 31.5) ** 2) / (32 * 32), v = Math.exp(-r2 * 5) * (1 - Math.min(1, r2));   // gaussian, no edge
        const i = (y * S + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = Math.round(v * 255);
    }
    g.putImageData(d, 0, 0); return new THREE.CanvasTexture(c);
}
let TEX = null;

function makeButterfly(span, col) {
    if (!TEX) TEX = { fore: wingTexture(false), hind: wingTexture(true), glow: glowTexture() };
    const root = new THREE.Group();       // position + heading (+z forward, +y up)
    const body = new THREE.Group(); root.add(body);
    const w = span / 2;
    const mat = (map) => new THREE.MeshBasicMaterial({ map, color: col.clone().multiplyScalar(1.05), transparent: true, depthWrite: false,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
    // a wing lies flat in x (span) and z (forward); its root sits on the body's axis
    const wing = (map, fwd, side) => {
        const geo = new THREE.PlaneGeometry(w, w); geo.rotateX(Math.PI / 2);      // canvas top = leading edge = forward
        geo.translate(w / 2, 0, fwd);
        const m = new THREE.Mesh(geo, mat(map)); const piv = new THREE.Group(); piv.add(m);
        if (side < 0) piv.scale.x = -1;
        body.add(piv); return piv;
    };
    // texture v runs root(top of canvas = forward); map so the leading edge faces forward
    const LF = wing(TEX.fore, w * 0.2, 1), RF = wing(TEX.fore, w * 0.2, -1);
    const LH = wing(TEX.hind, -w * 0.32, 1), RH = wing(TEX.hind, -w * 0.32, -1);
    // slim body and fine antennae
    const bodyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 0.3, 0.16), toneMapped: false });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(span * 0.022, span * 0.36, 3, 6), bodyMat);
    torso.rotation.x = Math.PI / 2; torso.position.z = -span * 0.04; body.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(span * 0.03, 6, 5), bodyMat); head.position.z = span * 0.17; body.add(head);
    const ant = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0.01, 0.01, 0.18), new THREE.Vector3(0.04, 0.05, 0.27), new THREE.Vector3(0.04, 0.05, 0.27), new THREE.Vector3(0.06, 0.06, 0.31),
        new THREE.Vector3(-0.01, 0.01, 0.18), new THREE.Vector3(-0.04, 0.05, 0.27), new THREE.Vector3(-0.04, 0.05, 0.27), new THREE.Vector3(-0.06, 0.06, 0.31)
    ].map(v => v.multiplyScalar(span)));
    body.add(new THREE.LineSegments(ant, new THREE.LineBasicMaterial({ color: col.clone().multiplyScalar(0.7), transparent: true, opacity: 0.45, toneMapped: false })));
    // a soft falloff of its own light, no disc: it lights the air it passes through
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, color: col.clone().multiplyScalar(0.5), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.08 }));
    glow.scale.setScalar(span * 2.6); root.add(glow);
    root.traverse(o => { o.renderOrder = 6; });
    root.userData = { LF, RF, LH, RH, body, glow, mats: [LF, RF, LH, RH].map(p => p.children[0].material) };
    return root;
}

// o: { size (his height, world units), count, palette:[[r,g,b]], route(u, out) (optional), region:{ c, r } (wander box),
//      perches: [Vector3 | () => Vector3|null], avoid: () => [[x0,y0,x1,y1] ndc], mobile, reduce, scale }
export function createButterflies(scene, o) {
    o.near ??= 8; o.far ??= 24;
    const size = o.size, n = Math.max(1, Math.round((o.count || 5) * (o.mobile ? 0.6 : 1)));
    const pal = (o.palette || [[1, 0.82, 0.5]]).map(c => new THREE.Color(...c));
    const flies = [];
    const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4();
    const perchAt = (i, out) => { const p = o.perches?.[i]; if (!p) return null; const v = typeof p === 'function' ? p() : p; return v ? out.copy(v) : null; };
    const taken = new Set();
    const home = (u, out) => {
        if (o.route) return o.route(((u % 1) + 1) % 1, out);
        const c = o.region.c, r = o.region.r;
        return out.set(c.x + Math.sin(u * TAU) * r.x, c.y + Math.sin(u * TAU * 2 + 1.3) * r.y, c.z + Math.cos(u * TAU) * r.z);
    };
    for (let i = 0; i < n; i++) {
        const span = size * 0.07 * (o.scale || 1) * rnd(0.72, 1.3);
        const b = makeButterfly(span, pal[i % pal.length]);
        const d = b.userData;
        Object.assign(d, {
            span, u: i / n + rnd(0, 0.08), uSp: rnd(0.008, 0.016) * (Math.random() < 0.5 ? 1 : 0.8),
            p: new THREE.Vector3(), v: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), wob: [rnd(0, 9), rnd(0, 9), rnd(0, 9)],
            mode: 'fly', burst: rnd(0.3, 1), glide: 0, phase: rnd(0, TAU), freq: rnd(8, 11.5), roll: 0, landIn: rnd(4, 14),
            perch: -1, rest: 0, open: 0, kick: rnd(0.2, 0.8), speed: rnd(0.75, 1.15), pairT: 0
        });
        home(d.u, d.p); d.p.x += rnd(-1, 1) * size * 0.05;
        scene.add(b); flies.push(b);
    }
    // reduced motion: each one rests on a perch (or on its path), wings half open
    if (o.reduce) flies.forEach((b, i) => {
        const d = b.userData;
        if (!perchAt(i, d.p)) home(d.u, d.p);
        d.mode = 'still';
    });
    let pairA = -1, pairB = -1, pairT = 0, pairIn = rnd(8, 16);
    let lastMouse = new THREE.Vector2(9, 9), mouseLive = 0;
    const right = new THREE.Vector3(), up = new THREE.Vector3(), ndc = new THREE.Vector3();

    function setWings(d, fore, hind, t) {
        d.LF.rotation.z = fore; d.RF.rotation.z = -fore;
        d.LH.rotation.z = hind; d.RH.rotation.z = -hind;
    }
    function update(t, dt, camera, mouse) {
        dt = Math.min(dt, 0.05);
        right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
        if (mouse) { if (mouse.distanceTo(lastMouse) > 0.002) mouseLive = 1.5; lastMouse.copy(mouse); }
        mouseLive = Math.max(0, mouseLive - dt);
        const zones = o.avoid ? o.avoid() : [];
        // now and then two meet and circle each other
        pairIn -= dt;
        if (pairIn < 0 && pairT <= 0 && n > 1 && !o.reduce) {
            pairA = Math.floor(Math.random() * n); pairB = (pairA + 1 + Math.floor(Math.random() * (n - 1))) % n;
            if (flies[pairA].userData.mode === 'fly' && flies[pairB].userData.mode === 'fly') pairT = rnd(1.8, 2.8);
            pairIn = rnd(10, 18);
        }
        pairT = Math.max(0, pairT - dt);
        flies.forEach((b, i) => {
            const d = b.userData;
            let fore, hind;
            if (d.mode === 'still') {
                fore = 0.9; hind = 0.8;
                b.position.copy(d.p);
                b.rotation.set(0, i * 1.7, 0);
                setWings(d, fore, hind); fadeFor(b, d, camera, zones);
                return;
            }
            // ---- where it wants to be ----
            const want = tmp;
            if (d.mode === 'land' || d.mode === 'rest') {
                if (!perchAt(d.perch, want)) { d.mode = 'fly'; taken.delete(d.perch); d.perch = -1; home(d.u, want); }
            } else if (pairT > 0 && (i === pairA || i === pairB)) {
                const A = flies[pairA].userData.p, B = flies[pairB].userData.p;
                want.copy(A).add(B).multiplyScalar(0.5);
                const a = t * 5.5 + (i === pairA ? 0 : Math.PI), r = size * 0.035;
                want.x += Math.cos(a) * r; want.z += Math.sin(a) * r; want.y += Math.sin(a * 0.5) * r * 0.5;
            } else {
                d.u += d.uSp * dt * d.speed;
                home(d.u, want);
                // loosely drawn to the path: a slow, wide wander around it
                const W = size * 0.07;
                want.x += Math.sin(t * 0.37 + d.wob[0]) * W + Math.sin(t * 0.91 + d.wob[1]) * W * 0.4;
                want.y += Math.sin(t * 0.53 + d.wob[1]) * W * 0.7;
                want.z += Math.sin(t * 0.29 + d.wob[2]) * W * 0.8;
            }
            // ---- resting on a perch: wings slowly open and close ----
            if (d.mode === 'rest') {
                d.p.copy(want);
                d.rest -= dt;
                d.open = 0.5 + 0.5 * Math.sin(t * 0.9 + d.wob[0]);
                fore = 1.35 - d.open * 1.15; hind = fore - 0.06;
                b.position.copy(d.p);
                e.set(0, Math.atan2(d.dir.x, d.dir.z), 0); b.quaternion.setFromEuler(e);
                d.body.position.y = 0;
                setWings(d, fore, hind);
                const near = scatter(d, camera, zones, dt);
                if (d.rest <= 0 || near) { d.mode = 'fly'; taken.delete(d.perch); d.perch = -1; d.v.copy(up).multiplyScalar(size * 0.35).addScaledVector(d.dir, size * 0.15); d.burst = rnd(0.6, 1.1); d.glide = 0; d.landIn = rnd(7, 16); }
                fadeFor(b, d, camera, zones);
                return;
            }
            // ---- choosing to land ----
            d.landIn -= dt;
            if (d.mode === 'fly' && d.landIn < 0 && o.perches?.length && pairT <= 0) {
                const free = o.perches.map((_, k) => k).filter(k => !taken.has(k) && perchAt(k, tmp2) && tmp2.distanceTo(d.p) < size * 0.8);
                if (free.length) { d.perch = free[Math.floor(Math.random() * free.length)]; taken.add(d.perch); d.mode = 'land'; }
                else d.landIn = rnd(3, 6);
            }
            // ---- steering: toward the goal, with sudden small turns ----
            const maxS = size * (d.mode === 'land' ? 0.22 : 0.32) * d.speed;
            tmp2.copy(want).sub(d.p);
            const dist = tmp2.length();
            if (d.mode === 'land' && dist < size * 0.01) {
                d.mode = 'rest'; d.rest = rnd(2.5, 6); d.v.set(0, 0, 0); d.p.copy(want);
                fadeFor(b, d, camera, zones); return;
            }
            tmp2.multiplyScalar(Math.min(1, dist / (size * 0.12)) * maxS / Math.max(1e-4, dist));
            d.v.lerp(tmp2, Math.min(1, dt * (d.mode === 'land' ? 2.6 : 1.6)));
            d.kick -= dt;
            if (d.kick < 0 && d.mode === 'fly') {
                d.kick = rnd(0.25, 0.9);
                d.v.x += rnd(-1, 1) * size * 0.16; d.v.y += rnd(-0.6, 1) * size * 0.1; d.v.z += rnd(-1, 1) * size * 0.12;
            }
            scatter(d, camera, zones, dt);
            // keep well apart from the others (unless the two are circling each other)
            if (!(pairT > 0 && (i === pairA || i === pairB))) flies.forEach((ob, j) => {
                if (j === i) return; tmp2.copy(d.p).sub(ob.userData.p); const r = tmp2.length(), R = size * 0.3;
                if (r < R && r > 1e-4) d.v.addScaledVector(tmp2, (1 - r / R) * size * 1.5 * dt / r);
            });
            // ---- wingbeats: bursts, then a short glide ----
            const flapping = d.glide <= 0;
            if (flapping) {
                d.burst -= dt;
                const f = d.freq * (d.mode === 'land' ? 0.8 : 1) * (1 + 0.12 * Math.sin(t * 3.1 + d.wob[2]));
                d.phase += f * TAU * dt;
                // each downstroke lifts the body
                d.v.y += Math.max(0, Math.sin(d.phase)) * size * 0.55 * dt;
                if (d.burst < 0 && d.mode === 'fly') { d.glide = rnd(0.25, 0.75); }
            } else {
                d.glide -= dt;
                d.v.y -= size * 0.12 * dt;                         // a glide sinks a little
                if (d.glide <= 0) d.burst = rnd(0.35, 1.2);
            }
            d.p.addScaledVector(d.v, dt);
            // ---- pose: face the way it flies, bank into turns, bob against each beat ----
            const sp = d.v.length();
            if (sp > size * 0.01) {
                tmp2.copy(d.v).multiplyScalar(1 / sp);
                const turn = d.dir.clone().cross(tmp2).y / Math.max(dt, 1e-3);
                d.roll += (THREE.MathUtils.clamp(-turn * 0.35, -0.7, 0.7) - d.roll) * Math.min(1, dt * 5);
                d.dir.lerp(tmp2, Math.min(1, dt * 7)).normalize();
            }
            const yaw = Math.atan2(d.dir.x, d.dir.z), pitch = -Math.asin(THREE.MathUtils.clamp(d.dir.y, -0.7, 0.7)) * 0.6 - 0.25;
            e.set(pitch, yaw, d.roll, 'YXZ'); b.quaternion.setFromEuler(e);
            b.position.copy(d.p);
            if (flapping) {
                const s = Math.sin(d.phase);
                fore = 0.35 + 0.95 * s; hind = 0.35 + 0.85 * Math.sin(d.phase - 0.35);
                d.body.position.y = -s * d.span * 0.07;
            } else {
                fore = 0.3 + 0.05 * Math.sin(t * 7); hind = fore - 0.05; d.body.position.y *= 0.9;
            }
            setWings(d, fore, hind);
            fadeFor(b, d, camera, zones);
        });
    }
    // flee the cursor, and keep out of the words, his face and the work in focus
    function scatter(d, camera, zones, dt) {
        ndc.copy(d.p).project(camera);
        let fled = false;
        if (mouseLive > 0 && lastMouse.x < 2) {
            const dx = (ndc.x - lastMouse.x) * camera.aspect, dy = ndc.y - lastMouse.y, r = Math.hypot(dx, dy);
            if (r < 0.22) {
                const k = (1 - r / 0.22) * size * 5 * dt;
                d.v.addScaledVector(right, dx / (r + 1e-3) * k).addScaledVector(up, (dy / (r + 1e-3) + 0.4) * k);
                fled = true;
            }
        }
        for (const z of zones) {
            const m = 0.06;
            if (ndc.x > z[0] - m && ndc.x < z[2] + m && ndc.y > z[1] - m && ndc.y < z[3] + m) {
                const cx = (z[0] + z[2]) / 2, cy = (z[1] + z[3]) / 2;
                const ex = (ndc.x - cx) / ((z[2] - z[0]) / 2 + m), ey = (ndc.y - cy) / ((z[3] - z[1]) / 2 + m);
                // out through the nearest side
                if (Math.abs(ex) > Math.abs(ey)) d.v.addScaledVector(right, Math.sign(ex) * size * 3 * dt);
                else d.v.addScaledVector(up, Math.sign(ey) * size * 3 * dt);
                if (d.mode === 'rest') fled = true;
            }
        }
        return fled;
    }
    // fade with distance into the mist, and fully out of the zones it must never cover
    function fadeFor(b, d, camera, zones) {
        ndc.copy(d.p).project(camera);
        let inside = 0;
        for (const z of zones) {
            const ox = Math.min(ndc.x - z[0], z[2] - ndc.x), oy = Math.min(ndc.y - z[1], z[3] - ndc.y);
            inside = Math.max(inside, THREE.MathUtils.clamp(Math.min(ox, oy) / 0.04 + 0.5, 0, 1));
        }
        const dist = camera.position.distanceTo(d.p);
        const far = THREE.MathUtils.clamp((dist - o.near) / (o.far - o.near), 0, 1);
        const a = (1 - inside) * (1 - far * 0.6);
        tmp.copy(camera.position).sub(d.p).normalize();
        [d.LF, d.RF, d.LH, d.RH].forEach((w, k) => {
            w.getWorldQuaternion(q); tmp2.set(0, 1, 0).applyQuaternion(q);
            d.mats[k].opacity = a * (0.25 + 0.75 * Math.min(1, Math.abs(tmp2.dot(tmp)) * 2.2));
        });
        d.glow.material.opacity = 0.08 * a * (1 - far * 0.5);
        b.visible = a > 0.01;
    }
    return { flies, update };
}
