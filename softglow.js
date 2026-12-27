// Real-looking light for every glow on the site. A canvas radial gradient blends its stops in straight lines and,
// in 8 bits, steps into visible rings and a cut edge (blown up by bloom into circles and squares). This draws the
// same stops with smooth blending, a tiny dither against banding, and a falloff that reaches zero gently well
// inside the square, so a glow never shows a shape: only light fading out.
import * as THREE from 'three';

const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); const v = m[1].split(',').map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; };
const smooth = t => t * t * (3 - 2 * t);

export function softTex(stops, N = 128) {
    const S = stops.map(([o, c]) => [o, parse(c)]);
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), im = g.createImageData(N, N), d = im.data;
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const r = Math.hypot(i + 0.5 - N / 2, j + 0.5 - N / 2) / (N / 2), o = (j * N + i) * 4;
        if (r >= 1) { d[o + 3] = 0; continue; }
        let k = 0; while (k < S.length - 2 && r > S[k + 1][0]) k++;
        const [o0, c0] = S[k], [o1, c1] = S[Math.min(k + 1, S.length - 1)];
        const t = o1 > o0 ? smooth(Math.min(1, Math.max(0, (r - o0) / (o1 - o0)))) : 0;
        const win = Math.pow(1 - r * r, 1.6);                     // no edge: the light thins out to nothing
        const a = ((c0[3] + (c1[3] - c0[3]) * t) * win) * 255 + (rnd() - 0.5) * 1.2;
        // colour from the brighter stop, so the fade never greys out towards black
        const cc = c0[3] >= c1[3] || c1[3] === 0 ? c0 : c1, cm = c1[3] === 0 ? c0 : null;
        const col = cm || [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
        d[o] = col[0] ?? cc[0]; d[o + 1] = col[1] ?? cc[1]; d[o + 2] = col[2] ?? cc[2]; d[o + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
    g.putImageData(im, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
