// Reads the data files (heights, cars, people, engine sounds) away from the main thread, so the picture never waits for them.
// The same code runs inside the page itself where a browser does not allow helpers.
const text = new TextDecoder(), head = d => { const n = new DataView(d.buffer, d.byteOffset).getUint32(0, true); return [JSON.parse(text.decode(d.subarray(4, 4 + n))), 4 + n]; };
const oct = (x, y) => { const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; return [x, y, z]; };

// PNG reader: the canvas is never involved, so values stay exact
async function png(buf) {
  const dv = new DataView(buf.buffer); let p = 8, w = 0, h = 0, bits = 8; const parts = [];
  while (p < buf.length) { const len = dv.getUint32(p), t = String.fromCharCode(buf[p + 4], buf[p + 5], buf[p + 6], buf[p + 7]); if (t === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); bits = buf[p + 16]; } else if (t === 'IDAT') parts.push(buf.subarray(p + 8, p + 8 + len)); p += 12 + len; }
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const bpp = bits / 8, row = w * bpp, out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], s = y * (row + 1) + 1, d = y * row, up = d - row;
    if (f === 0) out.set(raw.subarray(s, s + row), d);
    else if (f === 1) { for (let x = 0; x < bpp; x++) out[d + x] = raw[s + x]; for (let x = bpp; x < row; x++) out[d + x] = raw[s + x] + out[d + x - bpp]; }
    else if (f === 2) { if (y) for (let x = 0; x < row; x++) out[d + x] = raw[s + x] + out[up + x]; else out.set(raw.subarray(s, s + row), d); }
    else for (let x = 0; x < row; x++) { const a = x >= bpp ? out[d + x - bpp] : 0, b = y ? out[up + x] : 0; if (f === 3) { out[d + x] = raw[s + x] + (a + b >> 1); continue; } const c = x >= bpp && y ? out[up + x - bpp] : 0, q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); out[d + x] = raw[s + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
  }
  return { w, h, bits, data: out };
}
// car files: small integers stored as differences, split into byte planes, inside the same picture container
function car({ data }) {
  const [H, at] = head(data), B = data.subarray(at), geo = {};
  const plane = (o, c) => { const a = new Uint16Array(c); let p = 0; for (let i = 0; i < c; i++) { const z = B[o + i] | B[o + c + i] << 8; p = (p + (z & 1 ? -((z + 1) >> 1) : z >> 1)) & 65535; a[i] = p; } return a; };
  for (const [k, m] of Object.entries(H.meshes)) {
    const { nv, ni } = m, P = m.p.map(o => plane(o, nv)), O = m.n.map(o => plane(o, nv)), pos = new Float32Array(nv * 3), nor = new Int16Array(nv * 4), uv = new Float32Array(nv * 2), C = new Uint8Array(nv * 4), M = new Uint8Array(nv * 4), T = H.matsBy?.[m.mt] || H.mats, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < nv; i++) { for (let q = 0; q < 3; q++) { const v = pos[i * 3 + q] = m.lo[q] + P[q][i] * m.sc; if (v < lo[q]) lo[q] = v; if (v > hi[q]) hi[q] = v; } let x = O[0][i] / 1023 * 2 - 1, y = O[1][i] / 1023 * 2 - 1; const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = 32767 / Math.sqrt(x * x + y * y + z * z); nor[i * 4] = x * l; nor[i * 4 + 1] = y * l; nor[i * 4 + 2] = z * l; }
    let a = 0; for (let i = 0; i < nv; i++) { a = (a + B[m.a + i]) & 255; C[i * 4 + 3] = a; }
    let v = 0, u = 0; const U = m.nu ? m.u.map(o => plane(o, m.nu)) : null; for (const [id, c] of m.runs) { const t = T[id], tx = U && (t.t < 30 || t.k === 8 || t.k === 9 || t.k === 16 || t.k === 19 || t.k === 20); for (let i = 0; i < c; i++, v++) { const L = k === 'lod1' && t.k === 16 ? pos[v * 3 + 2] > 0 ? [4, 114, 16, 18] : [5, 200, 118, 28] : null; C[v * 4] = Math.min(t.c[0], 255); C[v * 4 + 1] = Math.min(t.c[1], 255); C[v * 4 + 2] = Math.min(t.c[2], 255); M[v * 4] = t.k | (t.w ? 128 : 0); if (L) { M[v * 4] = L[0]; C[v * 4] = L[1]; C[v * 4 + 1] = L[2]; C[v * 4 + 2] = L[3]; } M[v * 4 + 1] = t.r * 255; M[v * 4 + 2] = t.m * 255; M[v * 4 + 3] = t.a !== undefined ? t.a * 255 : t.t; if (tx) { uv[v * 2] = m.ul[0] + U[0][u] * m.us[0]; uv[v * 2 + 1] = m.ul[1] + U[1][u] * m.us[1]; u++; } } }
    const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let top = 0; for (let i = 0; i < ni; i++) { const w = top - (B[m.i + i] | B[m.i + ni + i] << 8 | B[m.i + ni * 2 + i] << 16); if (w === top) top++; I[i] = w; }
    const c = [0, 1, 2].map(q => (lo[q] + hi[q]) / 2); let r = 0; for (let i = 0; i < nv; i++) { const x = pos[i * 3] - c[0], y = pos[i * 3 + 1] - c[1], z = pos[i * 3 + 2] - c[2]; r = Math.max(r, x * x + y * y + z * z); } geo[k] = { pos, nor, uv, C, M, I, s: [...c, Math.sqrt(r)], parts: m.parts };
  }
  const b = geo.body, own = b && H.info?.hub ? { pan: panels(H.info, b), dec: places(H.info, b, geo.glass) } : {}; return { info: H.info, mats: H.mats, geo, ...own };
}
// panels that can be another colour: on cars built of separate panels the vertices are marked, on the others an outline is given
const PANEL = { saloon: { h: [.715, .765, -2.045, -1.005, .20], r: [.592, -.145, 1.145, 1.25] }, classic: { h: [.64, .70, -1.97, -.80, .10], r: [.52, -.10, .62, 1.16] }, pickup: { h: [.545, .60, -2.30, -1.38, .08], r: [.555, -.58, .72, 1.50] }, coupe: { h: [.70, .90, -2.215, -.70, .08], r: [.62, .02, 1.17, 1.14] }, rear: { h: [.4625, .6825, -1.868, -.62, 0], r: [.525, -.04, .64, 1.10] } };
export function panels(I, { pos: P, nor: N, M, I: T }) {
  if (I.pan) return I.pan; if (PANEL[I.id]) return PANEL[I.id]; const n = P.length / 3, map = new Map(), w = new Int32Array(n), par = new Int32Array(n); for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] * 5000) * 73856093 ^ Math.round(P[i * 3 + 1] * 5000) * 19349663 ^ Math.round(P[i * 3 + 2] * 5000) * 83492791; const v = map.get(k); if (v === undefined) map.set(k, i); w[i] = v ?? i; par[i] = i; } const find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; const own = i => (M[i * 4] & 127) === 1 || (M[i * 4] & 127) === 2; for (let t = 0; t < T.length; t += 3) { if (!own(T[t])) continue; const a = find(w[T[t]]); par[find(w[T[t + 1]])] = a; par[find(w[T[t + 2]])] = a; }
  const C = new Map(); for (let i = 0; i < n; i++) { if (!own(i)) continue; const r = find(w[i]); let c = C.get(r); if (!c) C.set(r, c = { n: 0, y: 0, z: 0, up: 0, x: 0, x0: 9 }); c.n++; c.x0 = Math.min(c.x0, P[i * 3]); c.y += P[i * 3 + 1]; c.z += P[i * 3 + 2]; c.up += N[i * 4 + 1] / 32767; c.x = Math.max(c.x, Math.abs(P[i * 3])); } let hood = null, roof = null; for (const [r, c] of C) { if (c.up / c.n < .66 || c.n < 90 || c.x0 > -.35) continue; if (c.z / c.n < I.hub[0][2] + .75 && c.x > .35 && (!hood || c.n > hood[1].n)) hood = [r, c]; if (c.y / c.n > I.hood + .22 && c.x < .82 && (!roof || c.y / c.n > roof[1].y / roof[1].n)) roof = [r, c]; } for (let i = 0; i < n; i++) { if (!own(i)) continue; const r = find(w[i]); if (hood && r === hood[0]) M[i * 4 + 3] = 254; else if (roof && r === roof[0]) M[i * 4 + 3] = 253; } return { h: hood ? null : 0, r: roof ? null : 0 };
}
// where lettering fits on this body, measured once from its own shape
export function places(I, { pos: P, nor: N, M }, glass) {
  const lerp = (a, b, t) => a + (b - a) * t, n = P.length / 3, zf = I.hub[0][2] + I.R + .12, zr = I.hub[2][2] - (I.R2 || I.R) - .12; const side = [], rear = []; let roofY = 0, roofZ = 0, roofN = 0, w = 0; for (let i = 0; i < n; i++) { const k = M[i * 4] & 127; if (k !== 1 && k !== 2) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = Math.abs(N[i * 4]) / 32767, ny = N[i * 4 + 1] / 32767, nz = N[i * 4 + 2] / 32767; w = Math.max(w, Math.abs(x)); if (nx > .6 && z > zf && z < zr) side.push(y); if (ny > .85 && y > roofY) roofY = y; if (nz > .45 && z > I.hub[2][2] + .2 && y > .45) rear.push([y, z]); } for (let i = 0; i < n; i++) { const k = M[i * 4] & 127; if ((k === 1 || k === 2) && N[i * 4 + 1] > 26000 && P[i * 3 + 1] > roofY - .10) { roofZ += P[i * 3 + 2]; roofN++; } } side.sort((a, b) => a - b); const q = (a, t) => a[Math.floor((a.length - 1) * t)] ?? .6, lo = q(side, .04), hi = q(side, .92), yc = lerp(lo, hi, .54), zs = []; for (let i = 0; i < n; i++) { const k = M[i * 4] & 127, z = P[i * 3 + 2]; if ((k === 1 || k === 2) && Math.abs(N[i * 4]) > 19600 && z > zf && z < zr && Math.abs(P[i * 3 + 1] - yc) < (hi - lo) * .22) zs.push(z); } zs.sort((a, b) => a - b); const z0 = q(zs, .02), z1 = q(zs, .98), hl = Math.min((z1 - z0) / 2 * .93, (hi - lo) * 1.9), D = {}; D.side = [(z0 + z1) / 2, yc, hl, hl / 4]; const hw = Math.min(.60, w * .66); D.hood = [I.hub[0][2] + .10, hw, hw / 4 * 1.15, 0]; D.roof = [roofN ? roofZ / roofN : 0, Math.min(.52, w * .56), Math.min(.52, w * .56) / 4, roofY - .22];
    rear.sort((a, b) => a[0] - b[0]); const ry = rear.length ? rear[Math.floor(rear.length * .72)][0] : .8; D.tail = [ry, .46, .115, I.hub[2][2] + .25]; let gx = 0; const G2 = []; if (glass) { const p = glass.pos, m = glass.nor, km = glass.M; for (let i = 0; i < p.length / 3; i++) { if ((km[i * 4] & 127) === 12 || p[i * 3 + 1] < .6 || m[i * 4 + 2] / 32767 < .12 || Math.abs(m[i * 4]) / 32767 > .5 || p[i * 3 + 2] < .3) continue; G2.push([p[i * 3 + 1], p[i * 3 + 2]]); gx = Math.max(gx, Math.abs(p[i * 3])); } } if (G2.length > 3) { G2.sort((a, b) => a[0] - b[0]); const m = Math.max(1, Math.floor(G2.length * .08)), av = (l, i) => l.reduce((a, b) => a + b[i], 0) / l.length, lo2 = G2.slice(0, m), hi2 = G2.slice(-m), y0 = av(lo2, 0), y1 = av(hi2, 0), a0 = av(lo2, 1), a1 = av(hi2, 1), L = Math.hypot(y0 - y1, a0 - a1) || 1, gw = Math.min(gx * .80, L * .40 * 4); D.glass = [(y0 + y1) / 2, gw, gw / 4, (a0 + a1) / 2]; D.fall = [(y0 - y1) / L, (a0 - a1) / L]; } else { D.glass = [0, 0, 0, 0]; D.fall = [-1, 0]; } return D;
}
// engine loops: samples stored as differences
function voice({ data }) {
  const [H, at] = head(data), L = []; let p = at; for (const [l, r, n, k, s] of H.a) { const f = new Float32Array(n); let x = 0, y = 0, z = 0; for (let i = 0; i < n; i++) { const d = data[p + i] << 24 >> 24, v = k === 3 ? d + 3 * (x - y) + z : d + 2 * x - y; z = y; y = x; x = v; f[i] = v * s; } p += n; L.push([l, r, f]); } return { H, L };
}
// the player and the people: movements, then bodies with their clothes
const cut = d => { const [H, o0] = head(d); return [H, (T, o, c) => new T(d.buffer.slice(d.byteOffset + o0 + o, d.byteOffset + o0 + o + c * T.BYTES_PER_ELEMENT))]; };
function clips({ data }) {
  const [H, at] = cut(data), NB = 53, o = {}; for (const [k, c] of Object.entries(H.clips)) { const n = c.n * NB * 4, b = at(Uint8Array, c.q, n * 2), q = new Float32Array(n); for (let j = 0; j < NB * 4; j++) { let a = 0; for (let f = 0; f < c.n; f++) { const i = j * c.n + f, z = b[i] | b[n + i] << 8; a += z & 1 ? -((z + 1) >> 1) : z >> 1; a = a << 16 >> 16; q[f * NB * 4 + j] = a / 32767; } } o[k] = { n: c.n, T: c.T, loop: c.loop, v: c.v[2], q, r: at(Float32Array, c.r, c.n * 3) }; } return o;
}
function body({ data }) {
  const [H, at] = cut(data), nv = H.nv, col = (T, o, k) => { const a = at(T, o, nv * k), r = new T(nv * k); for (let q = 0; q < k; q++) for (let i = 0; i < nv; i++) r[i * k + q] = a[q * nv + i]; return r; };
  const p = col(Int16Array, H.p, 3), P = new Float32Array(nv * 3), o = col(Int8Array, H.n, 2), N = new Int8Array(nv * 4); for (let i = 0; i < nv * 3; i++) P[i] = p[i] / 16000; for (let i = 0; i < nv; i++) { const [x, y, z] = oct(o[i * 2] / 127, o[i * 2 + 1] / 127), l = 127 / Math.hypot(x, y, z); N[i * 4] = x * l; N[i * 4 + 1] = y * l; N[i * 4 + 2] = z * l; }
  return { H, P, N, U: col(Uint16Array, H.u, 2), J: col(Uint8Array, H.j, 4), W: col(Uint8Array, H.w, 4), M: at(Uint8Array, H.m, nv), I: H.lods.map(([o, c]) => at(Uint16Array, o, c)), inv: at(Float32Array, H.inv, 53 * 12) };
}
const KIND = { png: d => d, car, voice, clips, body };
export const unpack = async (kind, buf) => KIND[kind](await png(buf));
async function get(url) { for (let i = 0; ; i++) { try { const r = await fetch(url); if (!r.ok) throw new Error(url.split('/').pop() + ' ' + r.status); return new Uint8Array(await r.arrayBuffer()); } catch (e) { if (i > 2) throw e; await new Promise(r => setTimeout(r, 500 * (i + 1))); } } }

// ---------------------------------------------------------------- in the page: hand the files to two helpers in turn
let team = null; const jobs = new Map(); let n = 0;
const here = async (kind, url) => unpack(kind, await get(url)), solo = () => { if (team === 0) return; for (const w of team || []) w.terminate(); team = 0; for (const [id, j] of jobs) { jobs.delete(id); here(j.kind, j.url).then(j.ok, j.bad); } };
function hire() { team = []; try { for (let i = 0; i < 2; i++) { const w = new Worker(new URL('./unpack.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data: d }) => { if (d.up) { w.up = 1; return; } const j = jobs.get(d.id); if (!j) return; jobs.delete(d.id); d.bad ? j.bad(new Error(d.bad)) : j.ok(d.o); }; w.onerror = solo; team.push(w); } setTimeout(() => { if (team && team.some(w => !w.up)) solo(); }, 6000); } catch { solo(); } }
export function fetchData(kind, url) { if (team === null && typeof Worker !== 'undefined') hire(); if (!team) return here(kind, url); return new Promise((ok, bad) => { const id = ++n; jobs.set(id, { kind, url, ok, bad }); team[id % 2].postMessage({ id, kind, url }); }); }
// ---------------------------------------------------------------- inside a helper
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const bufs = (o, s = new Set()) => { if (ArrayBuffer.isView(o)) s.add(o.buffer); else if (o && typeof o === 'object') for (const v of Object.values(o)) bufs(v, s); return s; };
  self.onmessage = async ({ data: { id, kind, url } }) => { try { const o = await here(kind, url); self.postMessage({ id, o }, [...bufs(o)]); } catch (e) { self.postMessage({ id, bad: String(e?.message || e) }); } }; self.postMessage({ up: 1 });
}
