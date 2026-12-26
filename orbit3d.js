// Real 3D work rings around the floating character (Three.js).
// Works come from PORTFOLIO_DATA.showcase.carousel in data.js: add an { "image", "label" } entry there to add a work.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

(function () {
    const stage = document.getElementById('vortex-stage');
    if (!stage || typeof PORTFOLIO_DATA === 'undefined') return;
    const works = (PORTFOLIO_DATA.showcase?.carousel || []).filter(w => w.image);
    if (!works.length) return;

    const probe = document.createElement('canvas');
    if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return;   // keep the flat fallback

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mobile = window.innerWidth < 700;
    const IMG_W = 1536, IMG_H = 864;            // the floating scene artwork
    const FIG = { x: 0.495, y: 0.56 };           // rings circle his waist
    const FACE_Y = 0.28;

    const renderer = new THREE.WebGLRenderer({ antialias: !mobile, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'orbit-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    stage.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x16302a, 22, 48);   // only a light mist on the far side
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 0, 16);
    const loader = new THREE.TextureLoader();

    // the character as a plane at z = 0, aligned exactly with the background artwork
    const figTex = loader.load(stage.querySelector('.orbit-figure').getAttribute('src'), () => render());
    figTex.colorSpace = THREE.SRGBColorSpace;
    const figure = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: figTex, transparent: true, depthWrite: false, fog: false }));
    figure.renderOrder = 1;
    scene.add(figure);

    // shared light uniforms: time for the moving sheen, the screen size for the god-ray light
    const uTime = { value: 0 }, uRes = { value: new THREE.Vector2(1, 1) };
    const BEAM_X = 0.55;                         // where the sun rays fall in the painting

    // a panel bent along its ring, with rounded corners, lit by the scene
    function panelMaterial(tex, aspect) {
        const crop = { value: new THREE.Vector4(0, 0, 1, 1) };
        const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
        mat.onBeforeCompile = sh => {
            sh.uniforms.uCrop = crop;
            sh.uniforms.uAspect = { value: aspect };
            sh.uniforms.uTime = uTime;
            sh.uniforms.uRes = uRes;
            sh.uniforms.uSeed = { value: Math.random() * 10 };
            sh.vertexShader = 'varying vec3 vWN;\nvarying vec3 vWP;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
                vWN = normalize(mat3(modelMatrix) * normal);
                vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
            sh.fragmentShader = 'uniform vec4 uCrop;\nuniform float uAspect;\nuniform float uTime;\nuniform float uSeed;\nuniform vec2 uRes;\nvarying vec3 vWN;\nvarying vec3 vWP;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
                vec2 raw = (vMapUv - uCrop.xy) / uCrop.zw;
                vec2 q = (raw - 0.5) * vec2(uAspect, 1.0);
                vec2 bx = vec2(uAspect, 1.0) * 0.5 - 0.07;
                float d = length(max(abs(q) - bx, 0.0)) - 0.07;
                if (d > 0.0) discard;
                vec4 sampledDiffuseColor = texture2D(map, raw * uCrop.zw + uCrop.xy);
                // cut-out photos sit on a deep forest backdrop instead of showing through
                diffuseColor.rgb *= mix(vec3(0.06, 0.13, 0.11), sampledDiffuseColor.rgb, sampledDiffuseColor.a);
                // match the painting: slightly softer contrast, teal-lifted shadows, warm highlights
                vec3 c = diffuseColor.rgb;
                float lum = dot(c, vec3(0.299, 0.587, 0.114));
                c = mix(vec3(lum), c, 0.9);
                c = c * 0.9 + vec3(0.02, 0.045, 0.04);
                // light from the real god rays: brighter inside the beams, in shade away from them
                vec2 sp = gl_FragCoord.xy / uRes;
                float beam = exp(-pow((sp.x - ${BEAM_X.toFixed(3)} + (1.0 - sp.y) * 0.08) / 0.2, 2.0)) * smoothstep(0.05, 0.85, sp.y);
                float shade = mix(0.78, 1.0, smoothstep(0.0, 1.0, raw.y));
                c *= shade * (0.86 + 0.32 * beam) * mix(vec3(0.9, 1.0, 0.98), vec3(1.06, 1.0, 0.9), beam);
                // glass: a soft moving reflection and a fresnel sheen at grazing angles
                vec3 V = normalize(cameraPosition - vWP);
                float fres = pow(1.0 - abs(dot(normalize(vWN), V)), 3.0);
                float sweep = smoothstep(0.12, 0.0, abs(fract((raw.x + raw.y * 0.6) * 0.5 - uTime * 0.04 + uSeed) - 0.5) - 0.05);
                c += vec3(1.0, 0.95, 0.85) * (sweep * 0.06 + fres * 0.25 + 0.05 * (1.0 - raw.y) * raw.x * 0.0);
                // polished edge: a thin bright bevel, warm where the rays hit, teal underneath
                float bevel = smoothstep(-0.03, -0.004, d);
                vec3 edge = mix(vec3(0.55, 0.85, 0.78), vec3(1.0, 0.86, 0.6), clamp(raw.y * 0.6 + beam, 0.0, 1.0));
                c = mix(c, edge, bevel * 0.7);
                diffuseColor.rgb = c;`);
        };
        mat.userData.crop = crop;
        return mat;
    }
    function bentPlane(w, h, r) {
        const g = new THREE.PlaneGeometry(w, h, 24, 1);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const phi = p.getX(i) / r;
            p.setX(i, r * Math.sin(phi));
            p.setZ(i, r * Math.cos(phi) - r);
        }
        g.computeVertexNormals();
        g.computeBoundingSphere();
        return g;
    }

    const texCache = new Map();
    function textureFor(src, aspect, mat) {
        const apply = t => {
            const ia = t.image.width / t.image.height;
            const c = mat.userData.crop.value;
            if (ia > aspect) { c.z = aspect / ia; c.w = 1; c.x = (1 - c.z) / 2; c.y = 0; }
            else { c.z = 1; c.w = ia / aspect; c.x = 0; c.y = (1 - c.w) / 2; }
            t.repeat.set(c.z, c.w); t.offset.set(c.x, c.y);
            render();
        };
        if (!texCache.has(src)) {
            const t = loader.load(src, () => texCache.get(src).waiting.forEach(f => f(t)));
            t.colorSpace = THREE.SRGBColorSpace;
            t.anisotropy = 4;
            texCache.set(src, { t, waiting: [] });
        }
        const entry = texCache.get(src);
        const t = entry.t.clone();
        if (entry.t.image && entry.t.image.width) { t.image = entry.t.image; t.needsUpdate = true; apply(t); }
        else entry.waiting.push(base => { t.image = base.image; t.needsUpdate = true; apply(t); });
        return t;
    }

    // rings: radius, panel count, panel width/height, spin speed (rad/s)
    const RINGS = mobile ? [
        { r: 3.9, n: 6, w: 2.3, speed: 0.10 },
        { r: 5.9, n: 7, w: 2.7, speed: -0.07 }
    ] : [
        { r: 5.4, n: 6, w: 2.0, speed: 0.10 },
        { r: 7.8, n: 7, w: 2.5, speed: -0.07 }
    ];
    const slabMat = new THREE.MeshBasicMaterial({ color: 0x5f8f82, transparent: true, opacity: 0.85 });
    slabMat.onBeforeCompile = sh => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
            vec2 q = (vUv - 0.5) * vec2(1.6, 1.0);
            float d = length(max(abs(q) - (vec2(1.6, 1.0) * 0.5 - 0.07), 0.0)) - 0.07;
            if (d > 0.0) discard;`).replace('void main() {', 'varying vec2 vUv;\nvoid main() {');
        sh.vertexShader = 'varying vec2 vUv;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvUv = uv;');
    };
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 64;
    const gc = glowCanvas.getContext('2d');
    const grad = gc.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,230,180,0.55)');
    grad.addColorStop(0.5, 'rgba(160,230,205,0.18)');
    grad.addColorStop(1, 'rgba(160,230,205,0)');
    gc.fillStyle = grad; gc.fillRect(0, 0, 64, 64);
    const glowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCanvas), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 });
    const glowGeo = new THREE.PlaneGeometry(1, 1);

    const tilt = new THREE.Group();
    tilt.rotation.x = 0.2;
    scene.add(tilt);
    const spinners = [], panels = [];
    let k = 0;
    RINGS.forEach((ring, ri) => {
        const spin = new THREE.Group();
        spin.rotation.y = ri * 0.4;
        tilt.add(spin);
        spinners.push(spin);
        // moderate panels with open space between them, each bent along its ring
        ring.h = ring.w * 0.62;
        const geo = bentPlane(ring.w, ring.h, ring.r);
        for (let i = 0; i < ring.n; i++) {
            const work = works[(k += 3) % works.length];      // step through works so neighbours differ
            const mat = panelMaterial(null, ring.w / ring.h);
            mat.map = textureFor(work.image, ring.w / ring.h, mat);
            const mesh = new THREE.Mesh(geo, mat);
            // real thickness: a tinted glass slab just behind the picture
            const slab = new THREE.Mesh(geo, slabMat);
            slab.position.z = -0.07 * ring.w / 2.5;
            slab.scale.set(1.012, 1.02, 1);
            mesh.add(slab);
            // a faint glow the picture casts into the mist
            const glow = new THREE.Mesh(glowGeo, glowMat);
            glow.scale.set(ring.w * 1.7, ring.h * 1.9, 1);
            glow.position.z = -0.12;
            glow.renderOrder = 0;
            mesh.add(glow);
            mesh.userData.phase = Math.random() * Math.PI * 2;
            mesh.userData.baseY = ri ? 0.1 : 0.6;
            const a = (i / ring.n) * Math.PI * 2;
            mesh.position.set(Math.sin(a) * ring.r, ri ? 0.1 : 0.6, Math.cos(a) * ring.r);
            mesh.rotation.order = 'YXZ';
            mesh.rotation.y = a;
            mesh.userData.a = a;
            mesh.userData.label = work.label || '';
            spin.add(mesh);
            panels.push(mesh);
        }
    });

    // keep the background, the character plane and the rings in register
    let W = 0, H = 0;
    function layout() {
        const r = stage.getBoundingClientRect();
        W = r.width; H = r.height;
        renderer.setSize(W, H, false);
        renderer.getDrawingBufferSize(uRes.value);
        camera.aspect = W / H;
        camera.updateProjectionMatrix();
        const worldH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const px = worldH / H;
        const sc = Math.max(W / IMG_W, H / IMG_H);
        const iw = IMG_W * sc * px, ih = IMG_H * sc * px;
        figure.scale.set(iw, ih, 1);
        tilt.position.set((FIG.x - 0.5) * iw, (0.5 - FIG.y) * ih, 0);
        // keep the face clear: the front arc of the inner ring passes below his chest
        const faceY = (0.5 - FACE_Y) * ih;
        tilt.userData.faceY = faceY;
        const s = mobile ? Math.min(1, W / H * 1.5) : Math.min(1.15, Math.max(0.8, (W / H) / 1.78));
        tilt.scale.setScalar(s);
    }

    let spinT = 0, drag = 0, dragVel = 0, scrollSpin = 0, hoverSlow = 1, last = 0, running = false;
    let tx = 0, ty = 0, px = 0, py = 0;
    function render() {
        spinners.forEach((s, i) => {
            s.rotation.y = i * 0.4 + (spinT + scrollSpin + drag) * RINGS[i].speed * 10;
            // turn each panel mostly toward the viewer, so the works stay readable all round the ring
            s.children.forEach(m => {
                const w = Math.atan2(Math.sin(s.rotation.y + m.userData.a), Math.cos(s.rotation.y + m.userData.a));
                m.rotation.y = w * 0.22 - s.rotation.y;
                // a slow, uneven bob and sway, as if each panel has weight
                const ph = m.userData.phase, t = uTime.value;
                m.position.y = m.userData.baseY + Math.sin(t * 0.55 + ph) * 0.12 + Math.sin(t * 0.23 + ph * 2.1) * 0.08;
                m.rotation.z = Math.sin(t * 0.4 + ph * 1.7) * 0.035;
                m.rotation.x = Math.sin(t * 0.31 + ph) * 0.04;
            });
        });
        tilt.rotation.x = 0.2 + py * 0.05;
        tilt.rotation.z = -px * 0.04;
        renderer.render(scene, camera);
    }
    function frame(now) {
        if (!running) return;
        const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
        last = now;
        spinT += dt * 0.1 * hoverSlow;
        uTime.value += dt;
        drag += dragVel * dt; dragVel *= Math.pow(0.04, dt);
        px += (tx - px) * Math.min(1, dt * 3); py += (ty - py) * Math.min(1, dt * 3);
        render();
        requestAnimationFrame(frame);
    }

    layout();
    stage.classList.add('has-3d');
    render();
    window.addEventListener('resize', () => { layout(); render(); }, { passive: true });

    // labels on hover, click to the project list
    const tip = document.createElement('span');
    tip.className = 'orbit-tip';
    stage.appendChild(tip);
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    function pick(e) {
        const r = stage.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hit = ray.intersectObjects(panels, false)[0];
        return { hit, x: e.clientX - r.left, y: e.clientY - r.top };
    }

    if (reduce) return;   // a still, readable arrangement for people who turn motion off

    let down = null;
    stage.addEventListener('pointermove', e => {
        const r = stage.getBoundingClientRect();
        tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5;
        if (down) { const dx = e.clientX - down.x; dragVel = dx * 0.35; down.x = e.clientX; down.moved += Math.abs(dx); return; }
        if (e.pointerType !== 'mouse') return;
        const { hit, x, y } = pick(e);
        hoverSlow = hit ? 0.25 : 1;
        stage.style.cursor = hit ? 'pointer' : '';
        tip.textContent = hit ? hit.object.userData.label : '';
        tip.style.transform = 'translate(' + (x + 14) + 'px,' + (y + 14) + 'px)';
        tip.classList.toggle('is-on', !!hit && !!hit.object.userData.label);
    });
    stage.addEventListener('pointerleave', () => { tx = ty = 0; hoverSlow = 1; tip.classList.remove('is-on'); });
    stage.addEventListener('pointerdown', e => { down = { x: e.clientX, moved: 0 }; });
    window.addEventListener('pointerup', e => {
        if (down && down.moved < 6 && e.target === renderer.domElement) {
            const { hit } = pick(e);
            if (hit) document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
        }
        down = null;
    });
    window.addEventListener('scroll', () => {
        const r = stage.getBoundingClientRect();
        scrollSpin = (window.innerHeight - r.top) / (window.innerHeight + r.height) * 2.2;
    }, { passive: true });

    new IntersectionObserver(([e]) => {
        if (e.isIntersecting && !running) { running = true; last = 0; requestAnimationFrame(frame); }
        else if (!e.isIntersecting) running = false;
    }).observe(stage);
})();
