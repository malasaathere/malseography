// Live touches for a category's scene, on top of its painting and its works:
// butterflies drawn loosely along the works' own path (butterflies.js), thin gold links between the works,
// and flowers that glow softly as a work passes by.
import * as THREE from 'three';
import { createButterflies } from './butterflies.js';

function dotTex() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

// o: { butterflies: count, links: true, glows: [Vector3 + color] }, size: his height in world units
export function sceneExtras(scene, orbit, size, o = {}) {
    const ups = [];
    const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
    if (o.butterflies && orbit) {
        const ring = new THREE.Vector3();
        const route = orbit.curve ? (u, out) => orbit.curve.getPointAt(u, out).add(ring.set(0, size * 0.04, 0))
            : (u, out) => orbit.ringAt(u * Math.PI * 2, out).add(ring.set(0, size * 0.05, 0));
        // perches: the flowers and his shoulder or camera from the scene, and the top edges of the works out on the ring
        const perches = [...(o.perches || []), ...Array.from({ length: Math.min(orbit.n, 4) }, (_, k) => {
            const v = new THREE.Vector3(), i = Math.round(k * orbit.n / 4);
            return () => orbit.edgeOf(i, v, 0.3 - 0.15 * (k % 2));
        })];
        const fc = new THREE.Vector3(), fe = new THREE.Vector3();
        let cam = null;
        const fly = createButterflies(scene, { size, count: o.butterflies, scale: o.flyScale, palette: o.palette, route, perches, mobile: o.mobile, reduce: o.reduce,
            near: o.near, far: o.far,
            avoid: () => {
                const z = [];
                // the words: their side of the screen, up to where they end
                if (orbit.uText.value.x < 0) z.push([-1.2, -1.2, orbit.uEdge.value + 0.03, 1.2]);
                else if (orbit.uText.value.x > 0) z.push([-orbit.uEdge.value - 0.03, -1.2, 1.2, 1.2]);
                else if (orbit.uText.value.y > 0) z.push([-1.2, -1.2, 1.2, -0.25]);
                // the work in focus and its caption
                const c = orbit.uCap.value; if (c.x < 2) z.push([c.x, c.y, c.z, c.w]);
                // his face
                if (o.face && cam) {
                    fc.copy(o.face).project(cam); fe.copy(o.face).add(new THREE.Vector3(size * 0.1, 0, 0)).project(cam);
                    const r = Math.abs(fe.x - fc.x), ry = r * cam.aspect;
                    z.push([fc.x - r, fc.y - ry * 1.2, fc.x + r, fc.y + ry * 1.2]);
                }
                return z;
            } });
        ups.push((t, camera, dt, mouse) => { cam = camera; fly.update(t, dt, camera, mouse); });
    }
    if (o.links && orbit) {
        const n = orbit.n, pos = new Float32Array(n * 2 * 3), al = new Float32Array(n * 2);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('al', new THREE.BufferAttribute(al, 1));
        const lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
            vertexShader: `attribute float al; varying float vA; void main() { vA = al; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
            fragmentShader: `varying float vA; void main() { gl_FragColor = vec4(vec3(1.0, 0.8, 0.45) * vA, 1.0); }`
        }));
        lines.frustumCulled = false; lines.renderOrder = 3; scene.add(lines);
        ups.push(t => {
            for (let i = 0; i < n; i++) {
                const a = orbit.panels[i], b = orbit.panels[(i + 1) % n];
                pos.set([a.g.position.x, a.g.position.y, a.g.position.z, b.g.position.x, b.g.position.y, b.g.position.z], i * 6);
                // a link fades as either end leaves the ring for the focus, and breathes a little
                const v = (1 - a.f) * (1 - b.f) * (0.28 + 0.08 * Math.sin(t * 1.3 + i));
                al[i * 2] = al[i * 2 + 1] = v;
            }
            g.attributes.position.needsUpdate = true; g.attributes.al.needsUpdate = true;
        });
    }
    if (o.glows?.length && orbit) {
        const tex = dotTex();
        const gl = o.glows.map(([p, col]) => {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.13, size * 0.13), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(...col), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false }));
            m.position.copy(p); m.renderOrder = 5; m.userData.v = 0; scene.add(m); return m;
        });
        ups.push((t, camera, dt) => gl.forEach((m, k) => {
            // brightest when a work on the path is near
            let near = 0;
            orbit.panels.forEach(p => { if (p.f < 0.5) { tmp2.copy(p.g.position).sub(m.position); near = Math.max(near, Math.exp(-tmp2.lengthSq() / (size * size * 0.06))); } });
            m.userData.v += (near - m.userData.v) * Math.min(1, dt * 2.5);
            m.quaternion.copy(camera.quaternion);
            m.material.opacity = 0.12 + 0.1 * Math.sin(t * 1.1 + k * 1.7) * 0.5 + 0.55 * m.userData.v;
        }));
    }
    return { update: (t, camera, dt, mouse) => ups.forEach(f => f(t, camera, dt, mouse)) };
}
