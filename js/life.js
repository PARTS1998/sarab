// What makes the streets busy besides walkers and drivers: people at café tables, on benches and at bus stops, sellers beside their crates,
// pigeons and gulls, and the sound of all of it.
import { THREE, G, Q, TAU, clamp, lerp, damp, smooth, rng } from './core.js';
import { mat, depthMat } from './glsl.js';
import { Street } from './street.js';
import { Crowd } from './crowd.js';
import { Traffic } from './traffic.js';
import { CITY, Roads, inCity } from './roads.js';
import { Audio } from './audio.js';
import { Bus } from './bus.js';
import { Scenes } from './scenes.js';
import { Far } from './far.js';

const { sin, cos, hypot, min, max, floor, abs, PI } = Math, R = rng(771), LOW = Q.name === 'low', lot = (a, b, c, d) => ({ low: a, medium: b, high: c, ultra: d })[Q.name] ?? c, hash = n => { const s = sin(n * 127.1 + 311.7) * 43758.5453; return s - floor(s); };

// ---------------------------------------------------------------- people at their places
const KIN = ['sheikh', 'thobe', 'shirt', 'blue', 'suit', 'jacket', 'sport'];
export const Seats = {
  L: null, on: new Map(), n: 0, now: 0,
  // every chair in the streets: where, which way it looks, what kind of place
  list() {
    const L = [], add = (a, lx, lz, dx, dz, h, kind, pair) => { const [x, y, z, r] = a, c = cos(r), s = sin(r), wx = dx * c + dz * s, wz = -dx * s + dz * c; L.push({ x: x + lx * c + lz * s, y, z: z - lx * s + lz * c, yaw: Math.atan2(wx, -wz), h, kind, id: L.length + 1, pair }); }, A = Street.at || {};
    (A.cafe || []).forEach((a, i) => { for (const s of [-1, 1]) add(a, s * .74, 0, -s, 0, .465, 'cafe', i); }); (A.bench || []).forEach((a, i) => { for (const x of [-.48, .42]) add(a, x, .02, 0, 1, .465, 'bench', i); }); (A.bus || []).forEach((a, i) => { for (const x of [-1.05, -.30, .45]) add(a, x, -.30, 0, 1, .48, 'stop', i); add(a, .9, .95, 0, 1, 0, 'wait', i); }); (A.crates || []).forEach((a, i) => add(a, 1.25, .35, 0, 1, 0, 'sell', i)); (this.sea || []).forEach((q, i) => { for (const o of [-.46, .46]) L.push({ x: q.x, y: q.y, z: q.z + o, yaw: q.yaw, h: .455, kind: 'sea', id: L.length + 1, pair: i }); }); const near = new Map(), key = (x, z) => floor(x / 2) + ',' + floor(z / 2); for (const s of L) { let c = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const o of near.get(key(s.x + a * 2, s.z + b * 2)) || []) if (o.pair !== s.pair && hypot(o.x - s.x, o.z - s.z) < .95) c = 1; if (c) { s.no = 1; continue; } const k = key(s.x, s.z); if (!near.has(k)) near.set(k, []); near.get(k).push(s); } return L;
  },
  // how many of these places are taken at this hour
  share(k) { if (G.uRain.value > .45 || G.uDust.value.w > .5) return k === 'cafe' ? .22 : k === 'stop' || k === 'wait' ? .30 : k === 'sell' ? .15 : 0; const h = G.hour ?? 17, eve = smooth(15, 18, h) * smooth(24.5, 23, h) + smooth(2, .5, h), day = smooth(6.5, 9, h); return k === 'cafe' ? max(eve * .78, day * .42) : k === 'sea' ? .18 + .62 * eve + .12 * day : k === 'bench' ? .16 + .30 * max(eve, day * .8) : k === 'stop' || k === 'wait' ? .20 + .32 * day : day * .8 * (1 - smooth(22, 23.5, h)) + eve * .3; },
  tick(p, fresh) {
    if (!Crowd.C || !Crowd.sets.thobe && !Crowd.sets.sheikh) return; if (!this.L) { this.sea = Life.c.sea?.(); this.L = this.list(); } const cap = lot(5, 10, 20, 28), slot = floor((G.hour ?? 17) / 3), near = [];
    for (const [s, q] of this.on) if (!Crowd.peds.includes(q) || q.job?.seat !== s) this.on.delete(s); else if (hypot(s.x - p.x, s.z - p.z) > 82) { Crowd.peds.splice(Crowd.peds.indexOf(q), 1); this.on.delete(s); }
    if (!inCity(p.x, p.z, 90) || this.on.size >= cap) return; for (const s of this.L) { const dx = s.x - p.x, dz = s.z - p.z; if (dx > 66 || dx < -66 || dz > 66 || dz < -66 || this.on.has(s)) continue; const d = hypot(dx, dz); if (d > 66 || d < 1.6 || (!fresh && d < 27) || hash(s.id * 1.7 + slot * 31.3) > this.share(s.kind) || s.no || s.till > this.now) continue; near.push([d + hash(s.id) * 14, s]); }
    near.sort((a, b) => a[0] - b[0]); for (const [, s] of near.slice(0, min(cap - this.on.size, fresh ? 99 : 3))) this.put(s);
  },
  put(s) {
    const r = hash(s.id * 3.1 + 7), names = Object.keys(Crowd.sets), k = s.kind === 'sell' ? 'thobe' : KIN[floor(r * 7)], q = Crowd.add(Crowd.sets[k] ? k : names[floor(r * names.length)], s.x, s.z, s.yaw, 'idle'); if (!q) return; Object.assign(q, { an: s.h ? 'sit' : null, at: 0, ar: 1, old: -1, y: s.y + s.h - (s.h ? .465 : 0), yaw: s.yaw, ph: hash(s.id * 5.3), h: .95 + hash(s.id * 9.7) * .08, sp: 0, job: { seat: s, yaw: s.yaw, auto: s.h ? this.sit : this.stand } }); this.on.set(s, q); return q;
  },
  // a chair the player may take: nobody sits on it
  free(p, r = 1.15) { let b = null, bd = r; for (const s of this.L || []) { if (!s.h) continue; const dx = s.x - p.x, dz = s.z - p.z; if (dx > r || dx < -r || dz > r || dz < -r) continue; const d = hypot(dx, dz); if (d < bd && !this.on.has(s) && abs(s.y - p.y) < .6) { bd = d; b = s; } } return b && { x: b.x, z: b.z, y: b.y, yaw: b.yaw, h: b.h - .02 }; },
  // now talking, now looking about, now at the phone
  sit(q, dt, p, d) { if ((q.nx = (q.nx ?? 0) - dt) < 0) { q.nx = 5 + R() * 9; const two = [...Seats.on.keys()].some(o => o !== q.job.seat && o.pair === q.job.seat.pair && o.kind === q.job.seat.kind), r = R(); q.an = two ? r < .55 ? 'sittalk' : r < .8 ? 'sitlook' : 'sit' : r < .40 ? 'sitphone' : r < .75 ? 'sitlook' : 'sit'; q.at = 0; q.ar = 1; } },
  stand(q, dt, p, d) { const near = d < 4.5 && q.job.seat.kind === 'sell', ty = near ? Math.atan2(p.x - q.x, q.z - p.z) : q.job.yaw; let w = ty - q.yaw; w -= Math.round(w / TAU) * TAU; q.yaw += w * (1 - Math.exp(-dt * 3)); if ((q.nx = (q.nx ?? 0) - dt) < 0) { q.nx = 4 + R() * 8; q.st = near ? 'talk' : R() < .35 ? 'phone' : R() < .4 ? 'talk' : 'idle'; } },
};

// ---------------------------------------------------------------- birds: one small shape, many times
const BN = lot(12, 30, 56, 72);
function birdGeo() {
  const P = [], N = [], W = [], I = [], C = []; const v = (x, y, z, nx, ny, nz, w, c) => { P.push(x, y, z); N.push(nx, ny, nz); W.push(w); C.push(c); return P.length / 3 - 1; };
  // body: five rings from beak to tail, head raised. Looks to -z; c: 0 back, .5 neck, 1 wing bar, 2 beak and eye
  const S = [[-.175, .075, .004, 2], [-.150, .078, .017, .5], [-.120, .080, .027, .5], [-.085, .066, .028, .5], [-.045, .030, .040, .3], [.02, .008, .052, 0], [.085, .008, .042, 0], [.14, .020, .020, 0], [.225, .030, .004, 1]], n = 7, rows = S.map(([z, y, r, c], k) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, w = k > 6 ? 1.9 : 1; return v(cos(a) * r * w, y + sin(a) * r * (k > 6 ? .45 : 1), z, cos(a), sin(a), 0, 0, c); })); for (let k = 0; k + 1 < S.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(rows[k][i], rows[k + 1][i], rows[k + 1][j], rows[k][i], rows[k + 1][j], rows[k][j]); }
  for (const s of [-1, 1]) { const T = [[.035, -.055, .070], [.16, -.075, .055], [.31, -.015, .040]], A = T.map(([x, z0, z1], k) => [v(s * x, .040, z0, 0, 1, 0, s * (k * .5 + .001), 0), v(s * x, .036, z1 - k * .012, 0, 1, 0, s * (k * .5 + .001), 1)]); for (let k = 0; k < 2; k++) I.push(A[k][0], A[k][1], A[k + 1][1], A[k][0], A[k + 1][1], A[k + 1][0]); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 1)); g.setAttribute('aT', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.instanceCount = 0; return g;
}
// iA: place and heading, iB: wing angle, folded, pitch, roll, iC: colour of back, size
const BIRD = 'in vec3 position,normal; in float aW,aT; in vec4 iA,iB,iC; void pose(out vec3 P,out vec3 M){ vec3 p=position,n=normal; float w=abs(aW),s=sign(aW); if(w>0.){ float k=1.-iB.y; float x=abs(p.x)-.035; float a=iB.x*(.55+.9*w); float t=x/.275; vec3 f=vec3(s*(.048-.030*t*t-.016*aT),mix(.014+.014*t,.056-.020*t,aT),-.050+x*.78); p=mix(f,vec3(s*(.035+x*cos(a)),p.y+x*sin(a),p.z),k); n=normalize(mix(vec3(s,.45,0.),vec3(-s*sin(a),1.,0.),k)); } if(aT>.25&&aT<.75&&iB.z>0.){ float q=smoothstep(-.03,-.15,p.z)*iB.z; p.y-=q*.085; p.z-=q*.012; } float cr=cos(iB.w),sr=sin(iB.w); p.xy=vec2(p.x*cr-p.y*sr,p.x*sr+p.y*cr); n.xy=vec2(n.x*cr-n.y*sr,n.x*sr+n.y*cr); float pt=min(iB.z,0.),cp=cos(pt),sp=sin(pt); p.yz=vec2(p.y*cp-p.z*sp,p.y*sp+p.z*cp); p*=iC.w; float c=cos(iA.w),q=sin(iA.w); P=vec3(p.x*c-p.z*q,p.y,p.x*q+p.z*c)+iA.xyz; M=vec3(n.x*c-n.z*q,n.y,n.x*q+n.z*c); } ';
export const Birds = {
  F: [], t: 0,
  init(scene, shadows) {
    const g = this.g = birdGeo(), b = this.b = new THREE.InstancedInterleavedBuffer(new Float32Array(BN * 12), 12); b.setUsage(THREE.DynamicDrawUsage); ['iA', 'iB', 'iC'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));
    const m = new THREE.Mesh(g, mat({ name: 'bird', side: THREE.DoubleSide, vs: BIRD + 'out vec3 vP,vN,vC; void main(){ pose(vP,vN); vec3 c=iC.rgb; vC=aT>1.5?vec3(.20,.09,.035):aT>.75?c*.30:aT>.45?mix(c*.55,vec3(.030,.055,.060),step(iC.r,.5)*.7):c; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }', fs: 'in vec3 vP,vN,vC; void main(){ if(dot(vec4(vP,1.),uClip)<0.) discard; vec3 N=normalize(vN),V=normalize(uCam-vP); if(dot(N,V)<0.) N=-N; o_=vec4(applyFog(lit(vP,N,V,vC,.7,0.,1.,sunVis(vP,N),1.),vP),1.); }' })); m.frustumCulled = false; m.renderOrder = 6; this.m = m; scene.add(m); if (!LOW) { const s = new THREE.Mesh(g, depthMat(BIRD + 'void main(){ vec3 p,n; pose(p,n); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }')); s.frustumCulled = false; shadows.add(s, [0]); }
  },
  // where they like to be: open pavement near seats, the parks, the shore
  spot(p, gull, v) {
    const sp = v ? hypot(v.x, v.z) : 0, h = sp > 1 ? Math.atan2(v.z, v.x) : 0; for (let n = 0; n < 18; n++) { const a = sp > 1 ? h + (R() - .5) * 1.9 : R() * TAU, d = (sp > 9 ? 48 : 26) + R() * 34, x = p.x + cos(a) * d, z = p.z + sin(a) * d; if (gull) { if (x < -2190 && x > -2600) return { x, z, y: 0, gull: 1 }; continue; } if (!inCity(x, z, -6)) continue; const u = ((x - CITY.ox) % 120 + 120) % 120, w = ((z - CITY.oz) % 120 + 120) % 120, m = min(u, w, 120 - u, 120 - w), park = Traffic.lot && Math.abs(x + 1500) < 128 && z > 960 && z < 1080; if (!park && (m < 10.9 || m > 13.2)) continue; if (Crowd.blocked?.(x, z)) continue; return { x, z, y: Crowd.ground(x, z) }; } return null;
  },
  flock(s, sky) { const n = s.gull ? 4 + floor(R() * 4) : 6 + floor(R() * 8), f = { ...s, B: [], st: sky || s.gull ? 'fly' : 'down', t: 0, T: 12 + R() * 8, r: s.gull ? 24 + R() * 16 : 13 + R() * 7, dir: R() < .5 ? 1 : -1, h: s.gull ? 11 + R() * 10 : 9 + R() * 5 }; for (let i = 0; i < n; i++) { const a = R() * TAU, d = Math.sqrt(R()) * 2.6, k = R(); f.B.push({ x: s.x + cos(a) * d, z: s.z + sin(a) * d, y: s.y, yaw: R() * TAU, ox: cos(a) * d, oz: sin(a) * d, ph: R() * TAU, w: 0, f: f.st === 'fly' ? 0 : 1, p: 0, r: 0, go: 0, wait: R() * 3, s: s.gull ? 1.75 + R() * .3 : .92 + R() * .16, c: s.gull ? [.66, .67, .68] : k < .5 ? [.135, .15, .175] : k < .75 ? [.055, .06, .07] : k < .9 ? [.19, .13, .09] : [.56, .55, .52], ang: i / n * TAU + R() * .5, dh: (R() - .5) * 4, dr: (R() - .5) * 7, v: s.gull ? 7.5 : 10 }); } if (f.st === 'fly') for (const b of f.B) { const a = b.ang; b.x = f.x + cos(a) * (f.r + b.dr); b.z = f.z + sin(a) * (f.r + b.dr); b.y = f.y + f.h + b.dh; } this.F.push(f); return f; },
  fright(f, x, z, loud) { if (f.st !== 'down') return; f.st = 'fly'; f.t = 0; f.T = 11 + R() * 9; for (const b of f.B) { b.wait = R() * (loud ? .25 : .55); b.go = 0; b.vx = b.x - x; b.vz = b.z - z; const l = hypot(b.vx, b.vz) || 1; b.vx /= l; b.vz /= l; } const d = hypot(f.x - this.p.x, f.z - this.p.z); if (d < 45) Audio.wings?.(clamp(1.1 - d / 45)); },
  bang(x, z, r) { for (const f of this.F) if (hypot(f.x - x, f.z - z) < r) this.fright(f, x, z, 1); },
  tick(dt, p, v, foot) {
    this.p = p; this.t += dt; const day = 1 - smooth(.75, 1, G.uNight.value), sea = p.x < -2090 && p.x > -2700, want = G.uRain.value > .3 || G.uDust.value.w > .3 ? 0 : sea ? 2 : inCity(p.x, p.z, 0) && day > .3 ? lot(1, 2, 3, 4) : 0, sp = hypot(v.x, v.z);
    for (let i = this.F.length - 1; i >= 0; i--) { const f = this.F[i], d = hypot(f.x - p.x, f.z - p.z); if (d > 120 || (want === 0 && d > 60)) this.F.splice(i, 1); } if (this.F.length < want && (this.nx = (this.nx || 0) - dt) < 0) { this.nx = .8; const gull = sea && this.F.filter(f => f.gull).length < 2, s = this.spot(p, gull, v); if (s && this.F.every(f => hypot(f.x - s.x, f.z - s.z) > 16) && this.F.reduce((a, f) => a + f.B.length, 0) < BN - 13) this.flock(s); }
    for (const f of this.F) {
      f.t += dt; if (f.st === 'down') { const d = hypot(f.x - p.x, f.z - p.z); if (d < (foot ? 4.2 + sp * .7 : 5 + sp * .75)) this.fright(f, p.x, p.z); else if (!(this.k = (this.k || 0) + 1 & 7)) { for (const c of Traffic.cars) if (c.v > 5 && Math.abs(c.x - f.x) < 4.2 && Math.abs(c.z - f.z) < 4.2) { this.fright(f, c.x, c.z); break; } } }
      if (f.st === 'fly' && !f.gull && f.t > f.T && hypot(f.x - p.x, f.z - p.z) > 9 + sp) { const s = R() < .5 ? this.spot(p) : null; if (s) Object.assign(f, s); f.st = 'land'; f.t = 0; f.dir = -f.dir; }
      let low = 0; for (const b of f.B) {
        if (f.st === 'down') { b.wait -= dt; b.w = damp(b.w, 0, 9, dt); b.f = damp(b.f, 1, 9, dt); b.r = damp(b.r, 0, 9, dt); if (b.wait < 0) { b.wait = .5 + R() * 2.6; b.act = R(); b.tw = b.yaw + (R() - .5) * 2.4; } if (b.act < .45) b.p = damp(b.p, .5 + .5 * sin(this.t * 9 + b.ph), 14, dt); else { b.p = damp(b.p, 0, 9, dt); if (b.act < .75) { let w = b.tw - b.yaw; w -= Math.round(w / TAU) * TAU; b.yaw += w * min(1, dt * 4); const x = b.x + sin(b.yaw) * .28 * dt, z = b.z - cos(b.yaw) * .28 * dt; if (hypot(x - f.x, z - f.z) < 2.75) { b.x = x; b.z = z; } else b.tw = Math.atan2(f.x - b.x, b.z - f.z); } } continue; }
        if (f.st === 'fly' && b.wait > 0) { b.wait -= dt; if (b.wait > 0) continue; } b.go = min(1, (b.go || 0) + dt * .55); b.ang += f.dir * b.v / (f.r + b.dr) * dt; let tx, ty, tz; if (f.st === 'land') { const k = clamp(f.t / 6.5), a = b.ang, rr = (f.r + b.dr) * (1 - k); tx = f.x + cos(a) * rr + b.ox * k; tz = f.z + sin(a) * rr + b.oz * k; ty = lerp(f.y + f.h + b.dh, f.y + .02, smooth(0, 1, k)); if (f.t > 7.6) low++; } else { const a = b.ang; tx = f.x + cos(a) * (f.r + b.dr); tz = f.z + sin(a) * (f.r + b.dr); ty = f.y + f.h + b.dh + sin(this.t * .6 + b.ph) * 1.2; }
        const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, l = hypot(dx, dy, dz) || 1e-3, near = f.st === 'land' ? clamp(l / 3) : 1, V = min(l / dt, lerp(3.4, b.v * 1.12, b.go) * max(.25, near)); let vx = dx / l, vy = dy / l, vz = dz / l; if (b.vx !== undefined && b.go < .8 && f.st === 'fly') { const k = 1 - b.go / .8; vx = lerp(vx, b.vx, k * .8); vz = lerp(vz, b.vz, k * .8); vy = max(vy, .75 * k); } b.x += vx * V * dt; b.y = max(b.y + vy * V * dt, f.gull ? 1.2 : f.y); b.z += vz * V * dt; const ty2 = Math.atan2(vx, -vz); let w = ty2 - b.yaw; w -= Math.round(w / TAU) * TAU; const tn = w * min(1, dt * (f.st === 'land' && near < .5 ? 2 : 6)); b.yaw += tn; b.r = damp(b.r, clamp(tn / max(dt, .004) * .45, -.8, .8), 6, dt); b.f = damp(b.f, f.st === 'land' && l < .25 && f.t > 6 ? 1 : 0, 12, dt); b.p = damp(b.p, -clamp(vy, -.5, .6) * .8, 6, dt); const glide = f.gull ? smooth(-.2, .5, sin(this.t * .5 + b.ph * 3)) : vy < -.15 ? .5 : 0; b.w = sin(this.t * (f.gull ? 15 : 34) * (1 - glide * .3) + b.ph) * (f.gull ? .55 : .95) * (1 - glide) + glide * .16;
      }
      if (f.st === 'land' && (low >= f.B.length || f.t > 9.5)) { f.st = 'down'; f.t = 0; for (const b of f.B) { b.y = f.y; b.go = 0; b.vx = undefined; b.wait = R() * 2; b.act = R(); } }
      if (f.gull && (f.cry = (f.cry ?? R() * 6) - dt) < 0) { f.cry = 4 + R() * 9; Audio.gull?.(clamp(1 - hypot(f.x - p.x, f.z - p.z) / 90) * .8); }
    }
  },
  draw() { const A = this.b.array; let n = 0; for (const f of this.F) for (const b of f.B) { if (n >= BN) break; const o = n++ * 12; A[o] = b.x; A[o + 1] = b.y; A[o + 2] = b.z; A[o + 3] = b.yaw; A[o + 4] = b.w; A[o + 5] = b.f; A[o + 6] = b.p; A[o + 7] = b.r; A[o + 8] = b.c[0]; A[o + 9] = b.c[1]; A[o + 10] = b.c[2]; A[o + 11] = b.s; } this.g.instanceCount = n; this.m.visible = n > 0; if (n) { this.b.clearUpdateRanges(); this.b.addUpdateRange(0, n * 12); this.b.needsUpdate = true; } },
};

export const Life = {
  t: 9, last: null,
  init(scene, shadows, c) { this.c = c; Birds.init(scene, shadows); Far.init(scene); Bus.init({ ...c, scene, shadows, seats: Seats }); Scenes.init({ ...c, scene, ear: (x, z) => this.ear(x, z) }); },
  // how far a sound is and from which side it comes
  ear(x, z) { const e = this.cam?.matrixWorld.elements; if (!e) return { d: 999, pan: 0 }; const dx = x - e[12], dz = z - e[14], d = hypot(dx, dz) || 1; return { d, pan: clamp((dx * e[0] + dz * e[2]) / d * min(1, d / 5), -1, 1) * .85 }; },
  // the nearest cars that move, café talk, and a horn somewhere
  hear(dt, v, foot) {
    if (!Audio.on || (this.hn = (this.hn || 0) + 1) % 3) return; const L = []; for (const c of Traffic.cars) { if (c.d > 60 || (c.v < .6 && !c.bus) || c.hit) continue; const o = this.ear(c.x, c.z); if (o.d > 55) continue; const e = this.cam.matrixWorld.elements, ux = (c.x - e[12]) / o.d, uz = (c.z - e[14]) / o.d; L.push({ id: c, d: o.d, pan: o.pan, v: c.v, vr: (sin(c.yaw) * c.v - v.x) * ux + (-cos(c.yaw) * c.v - v.z) * uz, big: c.bus ? 1 : 0, ev: c.k === 2 ? 1 : 0, k: foot ? 1 : .42 }); } L.sort((a, b) => a.d - b.d); L.length = min(L.length, LOW ? 2 : 4); Audio.passers(L);
    let t = 0; for (const [s, q] of Seats.on) if (q.an === 'sittalk' || q.st === 'talk') { const d = q.d ?? 99; if (d < 26) t += (1 - d / 26) ** 2; } this.talk = damp(this.talk || 0, foot ? min(.34, t * .13) : 0, 2, .05); if (!this.far) this.far = 1; const A = this.c.arena?.(); if (!(A < 195)) Audio.crowd(this.talk);
    const p = this.last; if (p && inCity(p[0], p[1], 20) && (this.hk = (this.hk ?? 9) - dt * 3) < 0) { this.hk = 9 + R() * 26; const c = Traffic.cars.filter(c => c.d > 18 && c.d < 130 && !c.bus); if (c.length) { const q = c[floor(R() * c.length)], o = this.ear(q.x, q.z); Audio.horn2(clamp(1 - o.d / 140) ** 1.6 * .8, o.pan, R() < .6 ? 0 : 1); } }
  },
  // p: who the world is about, v: how he moves
  tick(dt, p, v, foot) { const far = !this.last || hypot(p.x - this.last[0], p.z - this.last[1]) > 45; this.last = [p.x, p.z]; this.t += dt; Seats.now += dt; Bus.tick(dt, p, foot); Scenes.tick(dt, p, foot); Far.tick(dt, p); this.hear(dt, v, foot); if (far || this.t > .4) { this.t = 0; Seats.tick(p, far); } Birds.tick(dt, p, v, foot); },
  draw(dt, cam, wx1) { this.cam = cam; Birds.draw(); Bus.draw(dt, cam, wx1); Scenes.draw(); Far.draw(cam, wx1); },
};
