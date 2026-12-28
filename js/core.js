// Shared state: renderer, quality levels, global uniforms, loaders and small maths helpers.
import * as THREE from '../lib/three.module.min.js';
import { fetchData } from './unpack.js';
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
  medium: { name: 'medium', px: 1.40e6, rs: .62, msaa: 0, shadow: 1024, casc: 3, pcf: 1, dome: [2048, 512], tiles: 256, steps: 96, cube: 96,  planar: 0,   detail: 512,  lod: 1.8, grid: 32, trees: 0.8,  treeLod: 0.8, grass: 0.5,  bloom: 6, rays: 0, mblur: 0, traffic: 16, parts: 320, air: 0.34, interior: 1 },
  high:   { name: 'high',   px: 1.95e6, rs: .67, msaa: 0, shadow: 1536, casc: 3, pcf: 1, dome: [3072, 768], tiles: 384, steps: 136, cube: 224, planar: 0.4, detail: 1024, lod: 2.05, grid: 32, trees: 1,    treeLod: 1,   grass: 0.8,  bloom: 6, rays: 1, mblur: 7, traffic: 22, parts: 480, air: 0.5, interior: 1 },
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
  tDet: u(null), tDetN: u(null), tHeight: u(null), tNormal: u(null), tMacro: u(null), tSplat: u(null), tWear: u(null), tRefl: u(null), uRefl: u(new THREE.Vector4(0, 0, 0, 0)), uReflM: u(new THREE.Matrix4()), uRes: u(new THREE.Vector2(1, 1)), uCityCar: u(new THREE.Vector4()),
};

// ---------------------------------------------------------------- renderer
export let renderer = null, gl = null;
export function makeRenderer(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  gl = renderer.getContext(); renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; renderer.info.autoReset = false; renderer.sortObjects = true; renderer.debug.checkShaderErrors = !!globalThis.manual; // reading a shader's log makes the page wait for the graphics chip
  // three sends every array (sky light, lamps, rooms, shadow maps) again for each material; what this program already has is skipped here
  const old = (l, v) => { const c = l.was; if (!c || c.length !== v.length) { l.was = Array.from(v); return false; } let eq = true; for (let i = 0; i < c.length; i++) if (c[i] !== v[i]) { c[i] = v[i]; eq = false; } return eq; };
  for (const k of ['uniform3fv', 'uniform4fv']) { const f = gl[k]; gl[k] = function (l, v) { if (l && !old(l, v)) f.call(gl, l, v); }; } { const f = gl.uniformMatrix4fv; gl.uniformMatrix4fv = function (l, t, v) { if (l && !old(l, v)) f.call(gl, l, t, v); }; }
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
  return renderer;
}
// hands everything in a scene to the graphics chip without drawing it, so nothing has to be sent over in the middle of a drive
export function prime(sc, cam, rt) {
  const D = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'], no = () => { }, off = [], cull = [], L = cam.layers.mask; sc.traverse(o => { if (!o.visible) { off.push(o); o.visible = true; } if (o.frustumCulled) { cull.push(o); o.frustumCulled = false; } }); cam.layers.enableAll(); for (const n of D) gl[n] = no;
  try { renderer.setRenderTarget(rt); renderer.render(sc, cam); } finally { for (const n of D) delete gl[n]; cam.layers.mask = L; for (const o of off) o.visible = false; for (const o of cull) o.frustumCulled = true; }
}
// meshes that never change: their place is worked out once, and what the chip already holds is not kept a second time in the phone's memory
export function settle(o) { o.traverse(q => { if (q.matrixAutoUpdate) q.updateMatrix(); q.matrixAutoUpdate = false; thin(q.geometry); }); o.updateMatrixWorld(true); o.updateMatrixWorld = () => { }; return o; }
export function thin(g) { if (!g || g.isInstancedBufferGeometry) return; if (!g.boundingSphere) g.computeBoundingSphere(); for (const a of [...Object.values(g.attributes), g.index]) if (a?.isBufferAttribute) a.onUpload(() => { a.array = new a.array.constructor(0); }); }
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
// data files (heights, meshes, sounds) are read by helpers beside the page, see unpack.js
const data = (kind, n) => step(fetchData(kind, base + n)); export const loadPNG = n => data('png', n), loadVoice = n => data('voice', n), loadBody = n => data('body', n), loadMoves = n => data('clips', n);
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
export async function loadCar(n) {
  const D = await data('car', n), geo = {}; for (const [k, m] of Object.entries(D.geo)) { const g = geo[k] = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2)); g.setAttribute('aC', new THREE.BufferAttribute(m.C, 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(m.M, 4, true)); g.setIndex(new THREE.BufferAttribute(m.I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(m.s[0], m.s[1], m.s[2]), m.s[3]); g.userData.parts = m.parts; }
  return { info: D.info, mats: D.mats, geo, pan: D.pan, dec: D.dec, art: D.info.art && globalThis.createImageBitmap ? tex(await loadBitmap(D.info.art + '.webp'), { aniso: 4, wrap: THREE.ClampToEdgeWrapping }) : null };
}
// a fixed mesh that reaches over the whole map becomes one mesh per square, so only the squares in view are drawn
export function split(m, size = 600) {
  const g = m.geometry, P = g.attributes.position.array, I = g.index.array, M = new Map(); for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, k = Math.floor(P[a] / size) * 8192 + Math.floor(P[a + 2] / size); let o = M.get(k); if (!o) M.set(k, o = []); o.push(I[t], I[t + 1], I[t + 2]); } if (M.size < 2) return [m];
  return [...M.values()].map(L => { const h = new THREE.BufferGeometry(), a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(new THREE.BufferAttribute(new I.constructor(L), 1)); for (const i of L) for (let j = 0; j < 3; j++) { const x = P[i * 3 + j]; if (x < a[j]) a[j] = x; if (x > b[j]) b[j] = x; } h.boundingSphere = new THREE.Sphere(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2); const o = new THREE.Mesh(h, m.material); o.layers.mask = m.layers.mask; o.renderOrder = m.renderOrder; return o; });
}
// fixed meshes that share a material become a few big ones, one per square of the map: far fewer draw calls
export function fuse(list, cell = 1500) {
  const M = new Map(), out = []; for (const o of list) { const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const c = g.boundingSphere.center, k = Math.floor(c.x / cell) + ',' + Math.floor(c.z / cell) + ',' + o.layers.mask; if (!M.has(k)) M.set(k, []); M.get(k).push(o); }
  for (const L of M.values()) { const e = L[0]; out.push(e); if (L.length < 2) continue; const G0 = L.map(o => o.geometry), g = new THREE.BufferGeometry(); let n = 0, m = 0, p = 0, v = 0; for (const q of G0) { n += q.attributes.position.count; m += q.index.count; }
    for (const k in G0[0].attributes) { const a = G0[0].attributes[k], b = new a.array.constructor(n * a.itemSize); let q = 0; for (const h of G0) { b.set(h.attributes[k].array, q); q += h.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(b, a.itemSize, a.normalized)); }
    const I = n > 65535 ? new Uint32Array(m) : new Uint16Array(m); for (const h of G0) { const b = h.index.array; for (let i = 0; i < b.length; i++) I[p + i] = b[i] + v; p += b.length; v += h.attributes.position.count; } g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); for (const o of L.slice(1)) o.parent?.remove(o); e.geometry = g; }
  return out;
}
export function tex(img, o = {}) { const t = new THREE.Texture(img); t.flipY = false; t.generateMipmaps = o.mips !== false; t.minFilter = o.mips === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = o.wrap || THREE.RepeatWrapping; t.anisotropy = o.aniso || 1; t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; if (!o.keep && globalThis.ImageBitmap && img instanceof ImageBitmap) t.onUpdate = () => { t.onUpdate = null; img.close(); }; return t; }
// texture array built straight from bitmaps (hardware sRGB for colour)
export function texArray(bitmaps, srgb, aniso = 4) {
  const S = bitmaps[0].width, t = gl.createTexture(), lv = Math.floor(Math.log2(S)) + 1; renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, S, S, bitmaps.length); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  bitmaps.forEach((b, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, b)); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); for (const b of bitmaps) b.close?.();
  const P = gl.TEXTURE_2D_ARRAY; gl.texParameteri(P, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(P, gl.TEXTURE_WRAP_T, gl.REPEAT); gl.texParameteri(P, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(P, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const ax = gl.getExtension('EXT_texture_filter_anisotropic'); if (ax) gl.texParameterf(P, ax.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, renderer.capabilities.getMaxAnisotropy()));
  const w = new THREE.DataArrayTexture(null, S, S, bitmaps.length); w.version = 0; const pr = renderer.properties.get(w); pr.__webglTexture = t; pr.__webglInit = true; pr.__version = 0; return w;
}
export const toGeo = (attrs, index) => { const g = new THREE.BufferGeometry(); for (const [k, [a, n, norm]] of Object.entries(attrs)) g.setAttribute(k, new THREE.BufferAttribute(a, n, !!norm)); if (index) g.setIndex(new THREE.BufferAttribute(index, 1)); return g; };
export const frame = () => new Promise(r => setTimeout(r, 0));
