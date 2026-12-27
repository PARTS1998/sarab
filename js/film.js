// The colours of the finished picture. Each look is one small cube that says which colour every colour turns into, like the prints made for the cinema.
import { THREE, clamp, lerp, smooth } from './core.js';

const N = 32, lum = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
const S = (x, k) => lerp(x, x * x * (3 - 2 * x), k); // more contrast in the middle, soft at both ends
const hue = c => { const M = Math.max(...c), m = Math.min(...c), d = M - m; if (d < 1e-5) return 0; const h = M === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : M === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4; return h * 60; };
const near = (h, a, w) => { let d = Math.abs(h - a); if (d > 180) d = 360 - d; return smooth(w, w * .25, d); };
const sat = (c, k) => { const l = lum(c); return c.map(v => l + (v - l) * k); };
// shadows and highlights each lean towards their own colour
const split = (c, a, b, ks, kh) => { const l = lum(c), s = Math.pow(1 - l, 2.4) * ks, h = Math.pow(l, 1.7) * kh; return c.map((v, i) => v + a[i] * s + b[i] * h); };

export const LOOKS_ = {
  // cool shadows, warm light, deep blacks that never go fully dead
  cine: c => { const h = hue(c), g = near(h, 112, 58), b = near(h, 225, 50), w = near(h, 28, 34); c = c.map(v => S(v, .40)); c = sat(c, 1.10 - g * .24 + w * .05 - b * .04); c = [c[0] + g * .020 * lum(c), c[1] - g * .012, c[2] - g * .010 + b * .004]; c = split(c, [-.017, .003, .021], [.028, .008, -.030], 1, 1); return c.map((v, i) => lerp([.014, .016, .021][i], .985, v)); },
  // an old print: faded blacks, cream whites, quiet blues and greens
  film: c => { const h = hue(c), g = near(h, 115, 60), b = near(h, 222, 56), r = near(h, 12, 34); c = c.map(v => S(v, .30)); c = sat(c, .90 - g * .22 - b * .20 + r * .12); c = [c[0] + g * .03 * lum(c), c[1] + b * .012, c[2] - g * .015]; c = split(c, [.010, .012, -.004], [.030, .012, -.050], 1.1, 1.1); return c.map((v, i) => lerp([.050, .046, .044][i], [.985, .965, .905][i], v)); },
  // the city after midnight: violet shadows, sharp pinks and blues
  neon: c => { const h = hue(c), p = near(h, 318, 56), q = near(h, 196, 46), y = near(h, 48, 40); c = c.map(v => S(v, .52)); c = sat(c, 1.20 + p * .16 + q * .16 - y * .22); c = split(c, [.018, -.022, .058], [.020, -.006, .020], 1, .8); return c.map((v, i) => lerp([.012, .008, .026][i], .99, v)); },
  raw: c => c,
};
export const Film = {
  name: '', tex: null,
  init() { const t = this.tex = new THREE.Data3DTexture(new Uint8Array(N * N * N * 4), N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 4; t.generateMipmaps = false; this.set(this.name || 'cine'); return t; },
  set(n) { if (!LOOKS_[n]) n = 'cine'; this.name = n; const t = this.tex; if (!t) return; const f = LOOKS_[n], d = t.image.data; let o = 0; for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) { const c = f([r / (N - 1), g / (N - 1), b / (N - 1)]); for (let i = 0; i < 3; i++) d[o++] = Math.round(clamp(c[i]) * 255); d[o++] = 255; } t.needsUpdate = true; },
};
