// City buses on their lines: they stop at the shelters, people get on and off, and the player can ride along and look out.
import { THREE, G, Q, TAU, clamp, lerp, damp, smooth, rng, tex } from './core.js';
import { busPack, SEATS, DRIVER, DIM } from './busbody.js';
import { CarModel } from './car.js';
import { LINES, legs } from './lines.js';
import { CITY, Roads } from './roads.js';
import { Street } from './street.js';
import { Traffic } from './traffic.js';
import { Crowd } from './crowd.js';
import { Hero } from './hero.js';
import { Input } from './input.js';
import { Lights } from './lights.js';
import { Estate } from './estate.js';
import { Rig } from './camera.js';
import { Audio } from './audio.js';

const { sin, cos, hypot, min, max, floor, abs, atan2 } = Math, $ = id => document.getElementById(id), R = rng(5150), wrap = a => a - Math.round(a / TAU) * TAU, V = (x, y, z) => new THREE.Vector3(x, y, z);
const lot = (a, b, c, d) => ({ low: a, medium: b, high: c, ultra: d })[Q.name] ?? c, CAP = lot(3, 6, 10, 14), DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]], FARE = 4, PULL = .74, KIN = ['thobe', 'shirt', 'sheikh', 'jacket', 'blue', 'sport', 'suit'];
const NAMES = ['شارع النخيل', 'شارع الياسمين', 'دوّار الفنار', 'شارع اللؤلؤ', 'حي الورود', 'شارع الصقر', 'شارع البحر', 'حي الريحان', 'شارع القمر', 'دوّار الشراع', 'شارع السدر', 'حي المرجان', 'شارع الغيم', 'شارع الهيل', 'حي السنبلة', 'شارع الواحة', 'دوّار النافورة', 'شارع العود', 'حي البساتين', 'شارع الشمس', 'شارع الزعفران', 'حي الندى', 'شارع الرمل', 'شارع المسك', 'حي الصفا', 'شارع الفجر', 'حي النسيم', 'شارع الريم', 'شارع الغزال', 'حي الربيع', 'شارع الخزامى', 'شارع السحاب', 'حي الزهور', 'شارع المرسى', 'شارع الكادي', 'حي الأمل'];
const NEAR = { home: 'حي بيتك', parts: 'محل القطع', dealer: 'سراب موتورز', used: 'معرض المستعمل', down: 'وسط المدينة', east: 'سوق الحي الشرقي', arena: 'ساحة التفحيط', sea: 'موج والقهوة', villa: 'فيلا الكورنيش', palace: 'قصر الشمال', gas: 'وقود سراب', gas2: 'وقود الشرق' };

export const Bus = {
  L: [], stops: [], ride: null, inn: false, near: null,
  init(ctx) {
    this.c = ctx; const used = new Set(); Street.stops.forEach((s, n) => { const [i, j] = s.key.split(',').map(Number); let name = NEAR[Estate.blocks[i + ',' + j]]; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) name ||= NEAR[Estate.blocks[(i + a) + ',' + (j + b)]]; if (!name || used.has(name)) { let k = (i * 7 + j * 13 + n) % NAMES.length; while (used.has(NAMES[k])) k = (k + 1) % NAMES.length; name = NAMES[k]; } used.add(name); this.stops.push({ ...s, n, name }); });
    LINES.forEach((L, li) => { const P = this.path(L), len = P.reduce((a, p) => a + p.L, 0), row = P.filter(p => p.stop); L.row = row; for (let k = 0; k < L.buses; k++) { let at = len * (k + .37 * li) / L.buses % len, r = 0; while (at > P[r].L) { at -= P[r].L; r = (r + 1) % P.length; } if (P[r].t === 1) { r = (r + 1) % P.length; at = 2; } this.L.push(this.make(L, P, r, min(at, 84), k)); } });
  },
  // built while the player is still in the menu, so that the first bus does not make the picture stop
  warm() { this.pack ||= busPack(); for (const L of LINES) this.sign(L); },
  // the nearest main stop, and which lines call there
  close(p) { let b = null, bd = 1e9; for (const s of this.stops) { if (!s.main) continue; const d = hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; b = s; } } return b && { ...b, d: bd, lines: LINES.filter(L => L.row.some(q => q.stop.st.key === b.key)).map(L => L.n) }; },
  path(L) { // the whole round as pieces of lane, with the crossings between them
    const G_ = legs(L), o = [], u = 5.7; G_.forEach((g, n) => { const nx = G_[(n + 1) % G_.length], P = Traffic.street(g.i, g.j, g.d, 1), [dx, dz] = DIRS[g.d]; P.v = 11.8; const st = this.stops.find(s => s.key === g.b.join()); if (st) P.stop = { s: (st.x - P.ax) * dx + (st.z - P.az) * dz - 2.2, st }; o.push(P); if (nx.d === g.d) { const cx = CITY.ox + (g.i + dx) * 120 - dz * u, cz = CITY.oz + (g.j + dz) * 120 + dx * u; o.push({ t: 1, L: 20, a: [cx - dx * 10, cz - dz * 10], c: [cx, cz], b: [cx + dx * 10, cz + dz * 10], i: g.i + dx, j: g.j + dz, d: g.d, lane: 1, v: 11.8, turn: 0 }); } else { const b = Traffic.bend(P, nx.d, 1); b.v = 4.4; o.push(b); } }); return o;
  },
  make(L, path, r, s, k) {
    const b = { L, path, r, k, st: 0, t: 0, door: 0, occ: new Map(), flow: [], steer: 0, ind: 0, d: 1e9, kneel: 0, seed: L.i0 * 3 + k * 7.7 }, c = b.c = { bus: b, keep: 1, k: -1, T: { L: DIM.L, W: DIM.W, R: DIM.R, H: [.86, .69, -5.72], B: [1.02, 1.2, 5.76], top: 2.95, off: 0 }, P: path[r], s, v: 6, x: 0, y: CITY.y, z: 0, yaw: 0, pitch: 0, col: L.col, spin: 0, hit: 0, vx: 0, vz: 0, w: 0, br: 0, seed: R(), e: {}, m: 11500, pace: 1, lat: 0, lay: 0, ox: 0, oz: 0 };
    c.route = () => path[b.r = (b.r + 1) % path.length]; Traffic.eval(c.P, c.s, c.e); c.x = c.e.x; c.z = c.e.z; c.yaw = atan2(c.e.dx, -c.e.dz); const n = floor(CAP * (.35 + R() * .4)); for (let i = 0; i < n; i++) this.fill(b); return b;
  },
  fill(b) { const f = this.free(b); if (f.length) b.occ.set(f[floor(R() * f.length)], { kind: KIN[floor(R() * 7)] }); }, free(b) { return SEATS.map((_, i) => i).filter(i => !b.occ.has(i) && !(this.ride?.b === b && this.ride.i === i) && !b.flow.some(f => f.i === i)); },
  // ---- places: bus space to the world and back
  out(c, x, y, z) { const k = cos(c.yaw), s = sin(c.yaw); return [c.x + x * k - z * s, c.y + y, c.z + x * s + z * k]; },
  loc(c, x, z) { const k = cos(c.yaw), s = sin(c.yaw), dx = x - c.x, dz = z - c.z; return [dx * k + dz * s, -dx * s + dz * k]; },
  // ---- the model, built when the first bus comes near
  model(b) {
    const pk = this.pack ||= busPack(), m = new CarModel(pk, this.c.shadows), U = m.u; for (const n of ['uCrack', 'uRim', 'uShift', 'uZone', 'uStp', 'uSeat', 'uHoodP', 'uRoofP', 'uLt', 'uTun']) U[n].value.set(0, 0, 0, 0); U.uPaint.value.set(...b.L.col); U.uPT.value.set(.30, .32, .6, 1); U.uDirt.value = .12; U.uLt2.value.set(1, 0, 0, 0); if (!this.word) { m.letter({ t: 'حافلات سراب', c: [.62, .62, .60], p: { side: 1 } }, pk); this.word = m.dt; } else { U.tDec.value = this.word; U.uDecC.value.set(.62, .62, .60, 1); U.uDecS.value.set(...pk.dec.side); } m.m.uniforms.tDash = { value: this.sign(b.L) }; m.plate({ n: String(4100 + b.L.i0 * 37 + b.k * 11), l: 'حفل', s: 1 });
    m.leaves = pk.leaves.map(l => { const g = new THREE.Group(); g.position.set(l.x, 0, l.z); m.add(l.a, g); m.add(l.g, g, m.gm, 80); m.body.add(g); return g; }); m.farM = m.add(pk.geo.lod1, m.root); m.farM.visible = false; this.c.scene.add(m.root); return b.m = m;
  },
  sign(L) { if (L.tx) return L.tx; const c = document.createElement('canvas'); c.width = 1024; c.height = 320; const x = c.getContext('2d'), fit = (t, cx, cy, w, px) => { x.font = `700 ${px}px Alexandria,Tahoma`; const m = x.measureText(t).width; if (m > w) x.font = `700 ${floor(px * w / m)}px Alexandria,Tahoma`; x.fillText(t, cx, cy); }; x.fillStyle = '#050505'; x.fillRect(0, 0, 1024, 320); x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.fillStyle = '#ffb02a'; fit(L.n, 930, 72, 120, 112); fit(L.t, 430, 72, 800, 92); fit(L.n + '  ' + L.side, 380, 234, 700, 84); fit(L.n, 896, 234, 200, 104); x.fillStyle = 'rgba(0,0,0,.45)'; for (let i = 0; i < 1024; i += 6) x.fillRect(i, 0, 1.4, 320); for (let i = 0; i < 320; i += 6) x.fillRect(0, i, 1024, 1.4); return L.tx = tex(c, { aniso: 4, wrap: THREE.ClampToEdgeWrapping }); },
  // ---- every step
  tick(dt, p, foot) {
    this.near = null; const cars = Traffic.cars; if (this.c.clear?.()) { if (this.away) return; this.away = 1; if (this.ride) this.end(); for (let n = cars.length - 1; n >= 0; n--) if (cars[n].bus) cars.splice(n, 1); for (const b of this.L) { b.d = 1e9; this.people(b, 0, 1e9, p); if (b.m?.root.visible) { b.m.show(false); b.m.far = undefined; } } this.pill(); return; } this.away = 0; for (const b of this.L) {
      const c = b.c; if (!cars.includes(c)) cars.unshift(c); const d = b.d = hypot(c.x - p.x, c.z - p.z), P = c.P; if (!this.near || d < this.near.d) this.near = b; if (P !== b.P) { b.P = P; b.done = 0; c.stopAt = undefined; }
      const st = P.stop; if (st && !st.set && this.c.slide) this.spot(P); if (st && !b.done && c.stopAt === undefined && c.s < st.s - 3 && this.serves(b, st, p, foot)) c.stopAt = st.s; const lane = s => st && (c.stopAt !== undefined || b.done) ? PULL * smooth(st.s - 27, st.s - 8, s) * (1 - smooth(st.s + 4, st.s + 23, s)) : 0; c.lat = lane(c.s); c.lay = Math.atan((lane(c.s + .5) - lane(c.s - .5)));
      b.t += dt; if (!b.st) { if (c.stopAt !== undefined && c.v < .05 && abs(c.s - c.stopAt) < 1.6 && !c.hit) { c.hold = 1; b.st = 1; b.t = 0; b.asked = 0; if (d < 45) Audio.air?.(clamp(1.1 - d / 45)); } }
      else if (b.st === 1) { b.door = min(1, b.t / .95); if (b.t > .95) { b.st = 2; b.t = 0; this.change(b, st.st, d); } }
      else if (b.st === 2) { const busy = b.flow.length || this.ride?.b === b && this.ride.st !== 'sit' || (foot && !this.ride && d < 16 && b.t < 14 && this.byDoor(b, p)); if ((b.t > 5.5 && !busy) || b.t > 22) { b.st = 3; b.t = 0; if (d < 45) Audio.air?.(clamp(1.1 - d / 45), 1); } }
      else if (b.st === 3) { b.door = max(0, 1 - b.t / .95); if (b.t > 1.15) { b.st = 0; b.t = 0; c.hold = 0; c.stopAt = undefined; b.done = 1; } }
      b.ind = c.hit ? 3 : c.stopAt !== undefined && c.s > c.stopAt - 34 && b.st < 3 ? 2 : b.done && st && c.s < st.s + 16 ? 1 : c.turn > 0 ? 2 : c.turn < 0 ? 1 : 0; this.people(b, dt, d, p);
    } if (this.ride) this.riding(dt); this.pill();
  },
  // where exactly to stop: both doors free of lamp posts and trees
  spot(P) { const st = P.stop, s0 = st.s; st.set = 1; const free = (s, w) => { const x = P.ax + P.dx * s - P.dz * w, z = P.az + P.dz * s + P.dx * w, [a, b] = this.c.slide(x, z, .34, CITY.y + .16, x, z); return hypot(a - x, b - z) < .02; }, ok = s => free(s, 2.75) && free(s, 3.35); let best = s0, v = -1; for (const o of [0, -.8, .8, -1.6, 1.6, -2.4, 2.4]) { const q = (ok(s0 + o + 4.44) ? 2 : 0) + (ok(s0 + o) ? 1 : 0); if (q > v) { v = q; best = s0 + o; } if (v === 3) break; } st.s = best; },
  serves(b, st, p, foot) { if (st.st.main || (this.ride?.b === b && this.ride.want)) return true; if (foot && !this.ride && hypot(p.x - st.st.x, p.z - st.st.z) < 9) return true; for (const s of this.c.seats.on.keys()) if ((s.kind === 'stop' || s.kind === 'wait') && s.pair === st.st.n) return true; return false; },
  byDoor(b, p) { const [x, z] = this.loc(b.c, p.x, p.z); return x > 0 && x < 4.2 && min(abs(z + 4.44), abs(z)) < 2.6; },
  // ---- passengers
  lift(z) { return z > DIM.step ? DIM.podium : DIM.floor; },
  way(i, inn, from) { const s = SEATS[i], a = s.x < 0 ? -.02 : .02, w = inn ? [[1.72, .16, -4.44], [.80, DIM.floor, -4.44], [.10, DIM.floor, -3.45]] : [[s.x, s.y, s.z - .10]]; const aisle = (z0, z1) => { const o = [[a, this.lift(z0), z0]]; if ((z0 - DIM.step) * (z1 - DIM.step) < 0) { const d = z1 > z0 ? 1 : -1; o.push([a, this.lift(DIM.step - d * .16), DIM.step - d * .16], [a, this.lift(DIM.step + d * .16), DIM.step + d * .16]); } o.push([a, this.lift(z1), z1]); return o; }; if (inn) { w.push(...aisle(-2.9, s.z - .12), [s.x, s.y, s.z - .10]); if (from) w.unshift(from, [2.15, .16, from[2]]); } else { w.push(...aisle(s.z - .12, 0), [.80, DIM.floor, 0], [1.75, .16, 0], [2.7, .16, 1.2 + R() * 1.5]); } return w; },
  ped(b, o, i) { const c = b.c, s = i < 0 ? DRIVER : SEATS[i], [x, , z] = this.out(c, s.x, 0, s.z), q = Crowd.add(o.kind, x, z, c.yaw, 'idle'); if (!q) return null; Object.assign(q, { an: 'sit', at: 0, ar: 1, old: -1, ph: R(), h: 1, sp: 0, job: { bus: b, auto: () => { } } }); return o.q = q; },
  drop(o) { if (!o.q) return; const n = Crowd.peds.indexOf(o.q); if (n >= 0) Crowd.peds.splice(n, 1); o.q = null; },
  change(b, st, d) { // at the stop: some get off, those who wait get on
    if (d > 110) { if (b.occ.size > 2 && R() < .6) { const k = [...b.occ.keys()][floor(R() * b.occ.size)]; this.drop(b.occ.get(k)); b.occ.delete(k); } if (b.occ.size < CAP - 1 && R() < .7) this.fill(b); return; }
    const c = b.c, on = this.c.seats.on, W = [...on.entries()].filter(([s]) => (s.kind === 'stop' || s.kind === 'wait') && s.pair === st.n); let k = 0; for (const [s, q] of W) { const f = this.free(b); if (!f.length || b.occ.size + b.flow.length >= CAP + 1 || !Crowd.peds.includes(q)) break; on.delete(s); s.till = this.c.seats.now + 70 + R() * 60; const [x, z] = this.loc(c, q.x, q.z), i = f[floor(R() * f.length)]; Object.assign(q, { an: null, st: 'idle', clip: 'walk', y: Crowd.ground(q.x, q.z), job: { bus: b, auto: () => { } } }); b.flow.push({ q, i, W: this.way(i, 1, [x, q.y - c.y, z]), n: 1, k: -(k++) * .9, in: 1, x, y: q.y - c.y, z }); }
    const out = [...b.occ.entries()].filter(([, o]) => o.q).slice(0, floor(R() * 3)); for (const [i, o] of out) { b.occ.delete(i); const q = o.q; Object.assign(q, { an: null, st: 'idle', clip: 'walk' }); const s = SEATS[i]; b.flow.push({ q, i, W: this.way(i, 0), n: 0, k: -(k++) * .7, in: 0, x: s.x, y: s.y, z: s.z }); }
  },
  // one step along a way; true at the end
  go(f, dt, v = 1.28) { if ((f.k += dt) < 0) return false; let m = v * dt; f.sp = v; while (m > 0) { const t = f.W[f.n]; if (!t) return true; const dx = t[0] - f.x, dz = t[2] - f.z, l = hypot(dx, dz), y = t[1] - f.y; if (l > .02) f.yaw = atan2(dx, -dz); if (l <= m) { f.x = t[0]; f.y = t[1]; f.z = t[2]; f.n++; m -= max(l, .004); } else { f.x += dx / l * m; f.z += dz / l * m; f.y += y * m / l; m = 0; } } return !f.W[f.n]; },
  people(b, dt, d, p) {
    const c = b.c, id = c.id || 0, near = d < (b.occ.q ? 78 : 66) && Crowd.C && Object.keys(Crowd.sets).length > 0; b.occ.q = near; const put = (q, x, y, z, yaw) => { const [X, Y, Z] = this.out(c, x, y, z); q.x = X; q.y = Y; q.z = Z; q.yaw = c.yaw + yaw; q.mv = c.v > .1 || q.mv ? id : 0; q.d = hypot(X - p.x, Z - p.z); }; if (near) { const dr = b.driver ||= { kind: R() < .5 ? 'shirt' : 'blue' }; if (!dr.q || !Crowd.peds.includes(dr.q)) this.ped(b, dr, -1); if (dr.q) put(dr.q, DRIVER.x, DRIVER.y - .015, DRIVER.z, 0); for (const [i, o] of b.occ) { if (!o.q || !Crowd.peds.includes(o.q)) this.ped(b, o, i); if (o.q) put(o.q, SEATS[i].x, SEATS[i].y - .015, SEATS[i].z, 0); } } else { if (b.driver?.q) this.drop(b.driver); for (const o of b.occ.values()) this.drop(o); }
    for (let n = b.flow.length - 1; n >= 0; n--) { const f = b.flow[n], q = f.q; if (!Crowd.peds.includes(q)) { if (f.in) b.occ.set(f.i, { kind: q.kind }); b.flow.splice(n, 1); continue; } const end = this.go(f, dt); q.sp = f.k > 0 && !end ? 1.28 : 0; put(q, f.x, f.y, f.z, f.yaw ?? 0); if (!end) continue; b.flow.splice(n, 1); if (f.in) { q.an = 'sit'; q.at = 0; q.ar = 1; q.old = -1; q.sp = 0; b.occ.set(f.i, { kind: q.kind, q }); } else { q.mv = 0; Crowd.settle(q); } }
  },
  // ---- the player as a passenger
  reach(p) {
    const r = this.ride; if (r) { if (r.st !== 'sit') return { t: '', go: () => { } }; const b = r.b; if (b.st === 2 || (b.c.v < .2 && b.c.hit)) return { t: 'انزل', go: () => this.off() }; return r.want ? { t: 'بيوقف بالمحطة الجاية', go: () => Audio.ding?.() } : { t: 'انزل بالمحطة الجاية', go: () => { r.want = 1; Audio.ding?.(); } }; }
    const b = this.near; if (!b || b.d > 12 || b.st !== 2 || b.t > 20 || !this.byDoor(b, p) || !this.free(b).length) return null; return { t: this.c.S.money >= FARE ? `اركب الباص · ${FARE} ريال` : 'اركب الباص', go: () => this.on(b) };
  },
  on(b) { if (Hero.seat) { const a = Hero.cy; Hero.place(Hero.p.x, Hero.p.z, Hero.yaw, Hero.p.y); Hero.cy = a; } const f = this.free(b), W = f.filter(i => abs(SEATS[i].x) > .7 && SEATS[i].z < 2.2), L = W.length ? W : f, i = L.sort((a, q) => (SEATS[q].x - SEATS[a].x) * 3 + SEATS[a].z - SEATS[q].z)[0]; if (this.c.S.money >= FARE) this.c.earn(-FARE, 'تذكرة باص'); Audio.beep(); const [x, z] = this.loc(b.c, Hero.p.x, Hero.p.z), y = Hero.p.y - b.c.y; this.c.start(); const near4 = abs(z + 4.44) < abs(z); const w = this.way(i, 1, [x, y, z]); if (!near4) w.splice(1, 1, [2.2, .16, z], [2.2, .16, -4.44]); this.ride = { b, i, st: 'in', want: 0, f: { W: w, n: 1, k: 0, x, y, z }, y0: b.c.yaw }; this.inn = false; $('stage').classList.add('riding'); },
  off() { const r = this.ride, s = SEATS[r.i], a = Hero.cy; r.st = 'out'; Hero.place(Hero.p.x, Hero.p.z, Hero.yaw, Hero.p.y); Hero.cy = this.inn ? Hero.yaw : a; this.inn = false; r.v = Math.min(r.v ?? 1, .6); const w = this.way(r.i, 0); w[w.length - 1] = [2.5, .16, .2]; r.f = { W: w, n: 0, k: 0, x: s.x, y: s.y, z: s.z }; this.c.busy(1); },
  end() { if (!this.ride) return; this.ride = null; this.inn = false; Hero.near = false; $('stage').classList.remove('riding'); this.c.busy(0); this.c.mode(); },
  // whatever moved him elsewhere (a trip over the map, the menu) ends the ride
  riding(dt) {
    const r = this.ride, c = r.b.c, H = Hero; if (!this.c.foot()) { this.end(); return; } const set = (x, y, z, yaw) => { const [X, Y, Z] = this.out(c, x, y, z); H.p.set(X, Y, Z); H.yaw = wrap(c.yaw + yaw); H.face(); H.v.set(0, 0, 0); H.vy = 0; H.air = 0; }; const dy = wrap(c.yaw - r.y0); r.y0 = c.yaw; H.cy = wrap(H.cy + dy);
    if (r.st === 'sit') { const s = SEATS[r.i]; if (!H.seat) { this.end(); return; } const [X, Y, Z] = this.out(c, s.x, s.y, s.z); Object.assign(H.seat, { x: X, y: Y, z: Z, yaw: c.yaw, x0: X, y0: Y, z0: Z, a0: c.yaw }); set(s.x, s.y, s.z, 0); if (r.want && r.b.st === 2 && r.b.t > .3) this.off(); return; }
    this.c.busy(1); const end = this.go(r.f, dt, 1.45); set(r.f.x, r.f.y, r.f.z, r.f.yaw ?? 0); H.sp = end ? 0 : 1.45; H.speed = H.sp; if (!end) return; if (r.st === 'in') { r.st = 'sit'; const s = SEATS[r.i], [X, Y, Z] = this.out(c, s.x, s.y, s.z); H.sitOn({ x: X, y: Y, z: Z, yaw: c.yaw, h: .45, lock: 1 }); this.c.busy(0); this.c.told?.(); } else { const [X, , Z] = this.out(c, r.f.x, 0, r.f.z); const a = H.cy; this.end(); H.place(X, Z, H.yaw); H.cy = a; }
  },
  view(dt, cam, aspect) { // round the bus, or out of the window from his seat
    const r = this.ride, c = r.b.c, H = Hero, cp = H.cp, d = V(sin(H.cy) * cos(cp), -sin(cp), -cos(H.cy) * cos(cp)), tall = aspect < 1; cam.up.set(0, 1, 0); r.v = damp(r.v ?? 0, r.st === 'sit' ? 1 : 0, 2.2, dt); if (this.inn && r.st === 'sit') { const e = V(H.p.x, H.p.y + 1.17, H.p.z); cam.position.copy(e); cam.lookAt(e.x + d.x * 10, e.y + d.y * 10, e.z + d.z * 10); H.near = true; this.lens(cam, tall ? 78 : 66, .06); return; }
    const b = V(c.x, c.y + 1.75, c.z), h = V(H.p.x, H.p.y + 1.35, H.p.z), T = h.lerp(b, r.v), D = lerp(3.4, tall ? 15 : 10.8, r.v), want = T.clone().addScaledVector(d, -D); want.y += lerp(.25, 1.1, r.v); const k = Rig.clear(T, want); T.lerp(want, max(.25, k)); T.y = max(T.y, Roads.ground(T.x, T.z) + .5); cam.position.copy(T); const L = h.clone().set(H.p.x, H.p.y + 1.2, H.p.z).lerp(b, r.v); cam.lookAt(L.x + d.x * 3, L.y + d.y * 3, L.z + d.z * 3); H.near = false; this.lens(cam, 56 + (tall ? 14 : 0), .15); H.snap = true;
  },
  lens(cam, f, n) { if (abs(cam.fov - f) > .01 || cam.near !== n) { cam.fov = f; cam.near = n; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); },
  turn() { this.inn = !this.inn; const r = this.ride; if (this.inn) { Hero.cy = wrap(r.b.c.yaw + (SEATS[r.i].x > 0 ? .85 : -.85)); Hero.cp = .06; } else { Hero.cy = wrap(r.b.c.yaw - .55); Hero.cp = .10; } return this.inn ? 'من الشباك' : 'حول الباص'; },
  pill() { const e = $('busl'), r = this.ride, on = !!r && r.st === 'sit'; if (e.hidden === on) e.hidden = !on; if (!on) return; const b = r.b, c = b.c, a = b.path; let n = b.r, t = null; for (let k = 0; k < a.length && !t; k++, n = (n + 1) % a.length) { const q = a[n].stop; if (!q || !(q.st.main || r.want)) continue; if (a[n] === c.P && (b.done || (c.s > q.s + 1 && !b.st))) continue; t = q.st; } const s = (b.st ? 'وقفنا عند: ' : 'المحطة الجاية: ') + (t?.name || ''); if (e.dataset.t !== s) { e.dataset.t = s; e.querySelector('i').textContent = b.L.n; e.querySelector('i').style.background = b.L.hex; e.querySelector('b').textContent = s; } },
  // ---- drawing
  draw(dt, cam, wx1) {
    if (this.away) return;
    const cp = cam.position, lampOn = G.uLamp.value > .25 || G.uWet.value > .3 || G.uDust.value.w > .3 ? 1 : 0, dark = max(G.uNight.value, G.uLamp.value > .25 ? .6 : 0); for (const b of this.L) {
      const c = b.c, d = hypot(c.x - cp.x, c.z - cp.z), vis = d < 420; let m = b.m; if (!m) { if (d > 200 || this.built === 1) continue; this.built = 1; m = this.model(b); setTimeout(() => { this.built = 0; }, 400); } if (!vis) { if (m.root.visible) { m.show(false); m.far = undefined; } continue; } if (!m.root.visible) m.show(true); const far = d > lot(38, 60, 85, 110) && this.ride?.b !== b; if (m.far !== far) { m.far = far; m.farM.visible = far; m.shell.visible = m.glass.visible = !far; for (const w of m.wheels) w.g.visible = !far; for (const l of m.leaves) l.visible = !far; if (m.shG) m.shG.visible = false; for (const o of m.shW) o.visible = !far; } if (m.sh) { m.sh.visible = d < 130; if (m.shG) m.shG.visible = false; }
      const s = sin(c.yaw), k = cos(c.yaw), q = c.pitch || 0, f = V(s * cos(q), sin(q), -k * cos(q)), x = V(k, 0, s), y = V(0, 0, 0).crossVectors(x, f), M = (this.M ||= new THREE.Matrix4()).makeBasis(x, y, f.clone().negate()).setPosition(c.x, c.y, c.z); const v = c.v, w = wrap(c.yaw - (b.y0 ?? c.yaw)); b.y0 = c.yaw; if (dt > 0) b.steer = damp(b.steer, clamp(Math.atan(5.8 * w / max(v * dt, .02)), -.72, .72) * (v > .15 ? 1 : 0) + (v > .15 ? 0 : b.steer), 7, dt); b.kneel = damp(b.kneel, b.door, 3, dt); m.body.rotation.z = -.022 * b.kneel; m.body.position.y = -.028 * b.kneel + (v > .5 ? sin(G.uTime.value * 7.3 + b.seed) * .0016 : sin(G.uTime.value * 41 + b.seed) * .0007); const r = DIM.R - .006; m.pose(M, [r, r, r, r], [b.steer, b.steer], [v / DIM.R, v / DIM.R, v / DIM.R, v / DIM.R], dt); const op = smooth(0, 1, b.door); m.leaves.forEach((l, i) => { l.rotation.y = (i % 2 ? 1 : -1) * 1.5 * op; });
      const U = m.u; U.uId.value = c.id || 1; U.uLt.value.set(c.br || c.hold ? 1 : 0, lampOn, b.ind & 1, b.ind & 2 ? 1 : 0); U.uLt2.value.w = lerp(.10, 1, dark) * 1.25 * wx1; U.uScr.value = lerp(.9, 1.5, dark) * wx1; if ((b.fr = (b.fr || 0) + 1) % 12 === 1) Lights.near(c.x, c.z, U.uLampP.value);
    }
  },
};
