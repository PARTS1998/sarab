// Shared state: renderer, quality levels, global uniforms, loaders and small maths helpers.
import * as THREE from '../lib/three.module.min.js';
export { THREE };

export const WORLD = 9216, HALF = WORLD / 2, HN = 3072, HD = 3; // size, height samples and their spacing
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;
export function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
export function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// whole-number dice: gives the same answer here and in the shaders
export const hi2 = (a, b) => { let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) & 1023) / 1024; };
export function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v); }

// ---------------------------------------------------------------- quality levels
// px: size of the finished picture in pixels; rs: share of it that is really drawn each frame, the rest is rebuilt from earlier frames
export const TIERS = {
  low:    { name: 'low',    px: 1.10e6, rs: .60, msaa: 0, shadow: 1024, casc: 2, pcf: 0, dome: [1024, 256], tiles: 64, steps: 72, cube: 0,   planar: 0,   detail: 512,  lod: 1.7, grid: 24, trees: 0.55, treeLod: 0.6, grass: 0,    bloom: 5, rays: 0, mblur: 0, traffic: 10, parts: 220, air: 0, interior: 0 },
  medium: { name: 'medium', px: 1.80e6, rs: .62, msaa: 0, shadow: 1024, casc: 3, pcf: 1, dome: [2048, 512], tiles: 168, steps: 96, cube: 96,  planar: 0,   detail: 512,  lod: 2.0, grid: 32, trees: 0.8,  treeLod: 0.8, grass: 0.5,  bloom: 6, rays: 0, mblur: 0, traffic: 16, parts: 320, air: 0.34, interior: 1 },
  high:   { name: 'high',   px: 2.90e6, rs: .67, msaa: 0, shadow: 1536, casc: 3, pcf: 1, dome: [3072, 768], tiles: 240, steps: 136, cube: 224, planar: 0.4, detail: 1024, lod: 2.4, grid: 32, trees: 1,    treeLod: 1,   grass: 0.8,  bloom: 6, rays: 1, mblur: 7, traffic: 22, parts: 480, air: 0.5, interior: 1 },
  ultra:  { name: 'ultra',  px: 4.60e6, rs: .77, msaa: 0, shadow: 2048, casc: 3, pcf: 2, dome: [4096, 1024], tiles: 320, steps: 160, cube: 256, planar: 0.5, detail: 1024, lod: 3.0, grid: 32, trees: 1,    treeLod: 1.5, grass: 1,    bloom: 7, rays: 1, mblur: 11, traffic: 28, parts: 640, air: 0.5, interior: 1 },
};
export let Q = TIERS.medium;
export function setTier(n) { Q = TIERS[n] || TIERS.medium; }

// ---------------------------------------------------------------- uniforms shared by every material (same objects everywhere)
const u = v => ({ value: v });
export const G = {
  uTime: u(0), uCam: u(new THREE.Vector3()), uSunDir: u(new THREE.Vector3(-.6, .4, .3).normalize()), uSunCol: u(new THREE.Vector3(10, 9, 8)),
  uSH: u(Array.from({ length: 9 }, () => new THREE.Vector3())), uFog: u(new THREE.Vector4(1.0e-4, 420, 0, 0)), uDust: u(new THREE.Vector4(0, 0, 0, 0)),
  uJit: u(new THREE.Vector2()), uBias: u(0), uDamp: u(0), uWet: u(0), uRain: u(0), uNight: u(0), uLamp: u(0), uCloud: u(new THREE.Vector4(.45, 0, 0, 0)), uWind: u(new THREE.Vector2(1, 0.35)), uShadow: u(new THREE.Vector4(1, 1, 0, 0)),
  uShM: u([new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()]), uShT: u(new THREE.Vector4()), tShadow: u(null),
  uFire: u(new THREE.Vector4()), uRoomN: u(0), uRoomA: u([0, 1, 2, 3].map(() => new THREE.Vector4())), uRoomB: u([0, 1, 2, 3].map(() => new THREE.Vector4())), uRoomC: u([0, 1, 2, 3].map(() => new THREE.Vector4())),
  uHeadP: u([new THREE.Vector4(), new THREE.Vector4()]), uHeadD: u([new THREE.Vector4(), new THREE.Vector4()]), uHeadC: u(new THREE.Vector3(1, .97, .90)),
  tSky: u(null), tDomeA: u(null), tDomeB: u(null), uDome: u(new THREE.Vector4()), uDomeT: u(new THREE.Vector4()), tEnv: u(null), uEnvLod: u(5), tHorizon: u(null), tWeather: u(null), tLampMap: u(null), uLM: u(new THREE.Vector4(1, 0, 0, 0)),
  tDet: u(null), tDetN: u(null), tHeight: u(null), tNormal: u(null), tMacro: u(null), tSplat: u(null), tWear: u(null), tRefl: u(null), uRefl: u(new THREE.Vector4(0, 0, 0, 0)), uReflM: u(new THREE.Matrix4()), uClip: u(new THREE.Vector4(0, 1, 0, 1e5)), uRes: u(new THREE.Vector2(1, 1)), uCityCar: u(new THREE.Vector4()),
};

// ---------------------------------------------------------------- renderer
export let renderer = null, gl = null;
export function makeRenderer(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  gl = renderer.getContext(); renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; renderer.info.autoReset = false; renderer.sortObjects = true;
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
  return renderer;
}
export const HALF_T = THREE.HalfFloatType;
export function target(w, h, o = {}) { return new THREE.WebGLRenderTarget(w, h, { type: HALF_T, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o }); }

// ---------------------------------------------------------------- one-triangle pass used by sky, clouds and post effects
const fsTri = new THREE.BufferGeometry(); fsTri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsScene = new THREE.Scene(), fsMesh = new THREE.Mesh(fsTri); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
export function pass(frag, uniforms, defines = {}) {
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, defines, depthTest: false, depthWrite: false,
    vertexShader: 'in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: 'precision highp float; precision highp sampler3D; in vec2 vUv; layout(location=0) out vec4 o;\n' + frag });
}
export function runPass(mat, rt, clear = false, layer = 0) { fsMesh.material = mat; renderer.setRenderTarget(rt, layer); if (clear) renderer.clear(true, false, false); renderer.render(fsScene, fsCam); }

// ---------------------------------------------------------------- loading
export const load = { done: 0, total: 0, note: null };
const step = p => { load.total++; return p.then(v => { load.done++; load.note && load.note(); return v; }); };
const base = new URL('../assets/', import.meta.url).href;
async function get(name) { for (let i = 0; ; i++) { try { const r = await fetch(base + name); if (!r.ok) throw new Error(name + ' ' + r.status); return r; } catch (e) { if (i > 2) throw e; await new Promise(r => setTimeout(r, 500 * (i + 1))); } } }
export const loadJSON = n => step(get(n).then(r => r.json()));
export const loadBitmap = (n, size) => step(get(n).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' } : {}) })));
// PNG reader for data files (heights, meshes, cloud volume): the canvas is never involved, so values stay exact
export const loadPNG = n => step((async () => {
  const buf = new Uint8Array(await (await get(n)).arrayBuffer()), dv = new DataView(buf.buffer); let p = 8, w = 0, h = 0, bits = 8; const parts = [];
  while (p < buf.length) { const len = dv.getUint32(p), t = String.fromCharCode(buf[p + 4], buf[p + 5], buf[p + 6], buf[p + 7]); if (t === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); bits = buf[p + 16]; } else if (t === 'IDAT') parts.push(buf.subarray(p + 8, p + 8 + len)); p += 12 + len; }
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const bpp = bits / 8, row = w * bpp, out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], s = y * (row + 1) + 1, d = y * row, up = d - row;
    if (f === 0) { out.set(raw.subarray(s, s + row), d); continue; }
    for (let x = 0; x < row; x++) { const a = x >= bpp ? out[d + x - bpp] : 0, b = y ? out[up + x] : 0, c = x >= bpp && y ? out[up + x - bpp] : 0, q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); out[d + x] = raw[s + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
  }
  return { w, h, bits, data: out };
})());
// mesh packs written by the bake scripts: JSON header, then quantised arrays
export async function loadPack(n) {
  const { data } = await loadPNG(n), dv = new DataView(data.buffer), hl = dv.getUint32(0, true), head = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + hl))), o0 = 4 + hl, geo = {};
  const arr = (T, o, c) => new T(data.buffer.slice(o0 + o, o0 + o + c * T.BYTES_PER_ELEMENT));
  for (const [k, m] of Object.entries(head.meshes)) {
    const g = new THREE.BufferGeometry(), P = arr(Uint16Array, m.p, m.nv * 4), f = new Float32Array(m.nv * 3); for (let i = 0; i < m.nv; i++) for (let j = 0; j < 3; j++) f[i * 3 + j] = m.lo[j] + P[i * 4 + j] * m.sc;
    const N = arr(Int8Array, m.n, m.nv * 4), n3 = new Int8Array(m.nv * 4), id = new Uint8Array(m.nv); for (let i = 0; i < m.nv; i++) { n3[i * 4] = N[i * 4]; n3[i * 4 + 1] = N[i * 4 + 1]; n3[i * 4 + 2] = N[i * 4 + 2]; id[i] = N[i * 4 + 3]; }
    g.setAttribute('position', new THREE.BufferAttribute(f, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n3, 4, true)); g.setAttribute('mid', new THREE.BufferAttribute(id, 1, false));
    if (m.u !== undefined) g.setAttribute('uv', new THREE.BufferAttribute(arr(Uint16Array, m.u, m.nv * 2), 2, true));
    g.setIndex(new THREE.BufferAttribute(arr(m.i16 ? Uint16Array : Uint32Array, m.i, m.ni), 1)); g.computeBoundingSphere(); g.userData = m; geo[k] = g;
  }
  return { head, geo };
}
// car files: small integers stored as differences, split into byte planes, inside the same picture container
export async function loadCar(n) {
  const { data } = await loadPNG(n), hl = new DataView(data.buffer).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + hl))), B = data.subarray(4 + hl), geo = {};
  const plane = (o, c) => { const a = new Uint16Array(c); let p = 0; for (let i = 0; i < c; i++) { const z = B[o + i] | B[o + c + i] << 8; p = (p + (z & 1 ? -((z + 1) >> 1) : z >> 1)) & 65535; a[i] = p; } return a; };
  for (const [k, m] of Object.entries(H.meshes)) {
    const { nv, ni } = m, P = m.p.map(o => plane(o, nv)), O = m.n.map(o => plane(o, nv)), pos = new Float32Array(nv * 3), nor = new Int16Array(nv * 4), uv = new Float32Array(nv * 2), C = new Uint8Array(nv * 4), M = new Uint8Array(nv * 4), T = H.matsBy?.[m.mt] || H.mats;
    for (let i = 0; i < nv; i++) { for (let q = 0; q < 3; q++) pos[i * 3 + q] = m.lo[q] + P[q][i] * m.sc; let x = O[0][i] / 1023 * 2 - 1, y = O[1][i] / 1023 * 2 - 1; const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = 32767 / Math.hypot(x, y, z); nor[i * 4] = x * l; nor[i * 4 + 1] = y * l; nor[i * 4 + 2] = z * l; }
    let a = 0; for (let i = 0; i < nv; i++) { a = (a + B[m.a + i]) & 255; C[i * 4 + 3] = a; }
    let v = 0, u = 0; const U = m.nu ? m.u.map(o => plane(o, m.nu)) : null; for (const [id, c] of m.runs) { const t = T[id], tx = U && (t.t < 255 || t.k === 8 || t.k === 9 || t.k === 16); for (let i = 0; i < c; i++, v++) { C[v * 4] = t.c[0]; C[v * 4 + 1] = t.c[1]; C[v * 4 + 2] = t.c[2]; M[v * 4] = t.k | (t.w ? 128 : 0); M[v * 4 + 1] = t.r * 255; M[v * 4 + 2] = t.m * 255; M[v * 4 + 3] = t.a !== undefined ? t.a * 255 : t.t; if (tx) { uv[v * 2] = m.ul[0] + U[0][u] * m.us[0]; uv[v * 2 + 1] = m.ul[1] + U[1][u] * m.us[1]; u++; } } }
    const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let hi = 0; for (let i = 0; i < ni; i++) { const w = hi - (B[m.i + i] | B[m.i + ni + i] << 8 | B[m.i + ni * 2 + i] << 16); if (w === hi) hi++; I[i] = w; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(M, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.userData.parts = m.parts; geo[k] = g;
  }
  return { info: H.info, mats: H.mats, geo };
}
export function tex(img, o = {}) { const t = new THREE.Texture(img); t.flipY = false; t.generateMipmaps = o.mips !== false; t.minFilter = o.mips === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = o.wrap || THREE.RepeatWrapping; t.anisotropy = o.aniso || 1; t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t; }
// texture array built straight from bitmaps (hardware sRGB for colour)
export function texArray(bitmaps, srgb, aniso = 4) {
  const S = bitmaps[0].width, t = gl.createTexture(), lv = Math.floor(Math.log2(S)) + 1; renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, S, S, bitmaps.length); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  bitmaps.forEach((b, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  const P = gl.TEXTURE_2D_ARRAY; gl.texParameteri(P, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(P, gl.TEXTURE_WRAP_T, gl.REPEAT); gl.texParameteri(P, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(P, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const ax = gl.getExtension('EXT_texture_filter_anisotropic'); if (ax) gl.texParameterf(P, ax.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.getParameter(ax.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  const w = new THREE.DataArrayTexture(null, S, S, bitmaps.length); w.version = 0; const pr = renderer.properties.get(w); pr.__webglTexture = t; pr.__webglInit = true; pr.__version = 0; return w;
}
export const toGeo = (attrs, index) => { const g = new THREE.BufferGeometry(); for (const [k, [a, n, norm]] of Object.entries(attrs)) g.setAttribute(k, new THREE.BufferAttribute(a, n, !!norm)); if (index) g.setIndex(new THREE.BufferAttribute(index, 1)); return g; };
export const frame = () => new Promise(r => setTimeout(r, 0));
