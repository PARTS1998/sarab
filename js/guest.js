// A passenger in the front seat: walks round to the door, opens it, sits down beside the player, and later gets out again.
import { THREE, TAU, clamp, lerp, smooth, damp } from './core.js';
import { Body, loadOutfit } from './people.js';
import { Board } from './board.js';
import { Crowd } from './crowd.js';
import { CITY, inCity } from './roads.js';
import { Audio } from './audio.js';

const wrap = a => a - Math.round(a / TAU) * TAU, S = -1, AJAR = .60;
export const Guest = {
  st: null, t: 0, w: 0, a: 0, k: 0, q: null, b: null, r: null, c: null,
  init(c) { this.c = c; },
  get hold() { return !!this.st && this.st !== 'walk' && this.st !== 'ride'; }, // the car waits
  get sits() { return this.st === 'ride'; },
  // a person standing by the road comes to the car the player sits in
  hail(q, done) { const c = this.c.car(), r = c.ride; this.q = q; this.r = r; this.I = r.info; this.m = r.model; this.done = done; this.st = 'walk'; this.t = 0; this.still = 0; this.ok = !!this.I.door; this.way = this.ok ? Board.round(c, this.I, S, q) : []; q.job = { auto: (o, dt) => this.walk(o, dt) }; loadOutfit(q.kind).catch(() => { }); },
  walk(q, dt) {
    const c = this.c.car(); this.t += dt; if (!this.way.length || this.t > 14 || this.still > 1.6) { this.sit(q); return; } const [a, b] = this.way[0], [x, z] = Board.out(c, a, b), dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), last = this.way.length === 1; q.sp = damp(q.sp, last && d < 1 ? .9 : 1.65, 6, dt); q.yaw = wrap(q.yaw + wrap(Math.atan2(dx, -dz) - q.yaw) * (1 - Math.exp(-dt * 7))); q.clip = 'walk'; q.st = 'walk'; const s = Math.min(d, q.sp * dt); let X = q.x + dx / (d || 1) * s, Z = q.z + dz / (d || 1) * s; [X, Z] = Crowd.slide(X, Z, .22, q.y, q.x, q.z); this.still = Math.hypot(X - q.x, Z - q.z) < s * .3 ? this.still + dt : 0; q.x = X; q.z = Z; q.y = Crowd.ground(X, Z); if (d < (last ? .10 : .4)) this.way.shift();
  },
  // from one of the crowd to a body that can bend and hold a handle
  sit(q) { const c = this.c.car(), kind = q.kind, col = q.col, yaw = q.yaw; this.kind = kind; this.col = col; Crowd.peds = Crowd.peds.filter(o => o !== q); this.q = null; const put = pk => { const b = this.b ||= new Body(Crowd.shadows); b.wear(pk); if (!b.root.parent) Crowd.scene.add(b.root); b.u.uTB.value.set(...col); b.u.uId.value = 62; b.show(true); this.st = this.ok && this.free(c) ? 'reach' : 'ride'; this.t = 0; this.a = 0; this.k = 0; this.back = 0; this.w = this.st === 'ride' ? 1 : 0; if (this.st === 'ride') this.done?.(); }; this.st = 'load'; loadOutfit(kind).then(put, () => { this.st = null; this.done?.(); }); void yaw; },
  free(c) { const [a, b] = Board.spot(this.I, S); return Board.free(c, a, b, c.y); },
  // once a frame, after the car has been placed
  step(dt) {
    const st = this.st; if (!st || st === 'walk' || st === 'load') return; this.t += dt; this.i = (this.i || 0) + dt; const A = 1.02, D = () => this.m.door(1, this.a); let look = 0;
    if (st === 'reach') { this.k = smooth(0, 1, this.t / .24); if (this.t > .28) { this.to('open'); Audio.door(0); } }
    else if (st === 'open') { const k = this.t / .52; this.a = A * smooth(.08, 1, k); this.back = .16 * smooth(0, .5, k); this.k = smooth(.98, .62, this.a / A); D(); if (k >= 1) this.to('in'); }
    else if (st === 'in') { this.w = clamp(this.t / 1.3); this.k = damp(this.k, 0, 10, dt); this.back = damp(this.back, 0, 9, dt); this.a = lerp(A, AJAR, smooth(.62, 1, this.w)); D(); if (this.w >= 1) this.to('shut'); }
    else if (st === 'shut') { const k = this.t / .42; this.a = AJAR * (1 - clamp(k) ** 2); D(); if (k >= 1 && !this.bang) { this.bang = 1; Audio.door(1); } if (this.t > .75) { this.bang = 0; this.to('ride'); this.done?.(); this.done = null; } }
    else if (st === 'ride') look = Math.sin(this.i * .43) * Math.sin(this.i * .17) * .7;
    else if (st === 'unlatch') { const k = clamp((this.t - .25) / .35); if (k > 0 && !this.bang) { this.bang = 1; Audio.door(0); } this.a = AJAR * smooth(0, 1, k); D(); if (this.t > .62) { this.bang = 0; this.to('out'); } }
    else if (st === 'out') { this.k = 0; this.w = 1 - clamp(this.t / 1.2); this.back = .16 * smooth(.5, 0, this.w); this.a = lerp(A, AJAR, smooth(.55, .92, this.w)); D(); if (this.w <= 0) this.to('close'); }
    else if (st === 'close') { const k = this.t / .42; this.a = A * (1 - k * k); this.back = .16 * (1 - k); this.k = smooth(.95, .55, this.a / A); if (k >= 1) { this.a = 0; D(); Audio.door(1); this.gone(); return; } D(); }
    const P = Board.path(this.b, this.m.root.matrix, this.I, S, this.w, { t: this.i, a: this.a, kH: this.k, kT: st === 'ride' ? 0 : st === 'shut' ? smooth(.75, .45, this.t) : st === 'unlatch' ? smooth(0, .22, this.t) : 1, back: this.back, look }); this.at = P;
  },
  to(s) { this.st = s; this.t = 0; },
  leave(done) { this.done = done; const c = this.c.car(); if (!this.ok || !this.free(c)) { const [x, z] = Board.out(c, this.I.half[0] + .6, .3); this.at = { x, z, yaw: c.yaw }; this.gone(); return; } this.to('unlatch'); this.bang = 0; this.k = 0; },
  // back into the crowd, and on his way
  gone() { const P = this.at, c = this.c.car(), q = Crowd.add(this.kind, P.x, P.z, P.yaw, 'walk'); this.st = null; this.b.show(false); if (q) { q.col = this.col; q.clip = 'walk'; q.pace = 1; if (inCity(q.x, q.z)) { q.free = 0; q.i = clamp(Math.floor((q.x - CITY.ox) / 120), 0, 9); q.j = clamp(Math.floor((q.z - CITY.oz) / 120), 0, 9); q.e = 4.4; let bd = 1e9; for (let s = 0; s < 400; s += 4) { const [x, z] = Crowd.ring(q.i, q.j, s, q.e), d = Math.hypot(x - q.x, z - q.z); if (d < bd) { bd = d; q.s = s; } } q.st = 'home'; q.t = 0; q.wait = 20; } else { const a = Math.atan2(q.x - c.x, -(q.z - c.z)); let T = 0; q.job = { auto: (o, dt) => { T += dt; o.sp = T < 7 ? 1.4 : 0; o.yaw = a; o.st = T < 7 ? 'walk' : 'phone'; if (T < 7) { [o.x, o.z] = Crowd.slide(o.x + Math.sin(a) * o.sp * dt, o.z - Math.cos(a) * o.sp * dt, .3, o.y, o.x, o.z); o.y = Crowd.ground(o.x, o.z); } else if (T > 30) { o.job = null; } } }; } } const d = this.done; this.done = null; d?.(); },
  // the ride is over for another reason: the car is gone or the shift has ended
  drop() { if (!this.st) return; if (this.q) { this.q.job = null; this.q = null; } if (this.b) this.b.show(false); if (this.m && this.a) this.m.door(1, 0); this.a = 0; this.st = null; this.done = null; },
  show(v) { if (this.b && this.st && this.st !== 'walk' && this.st !== 'load') this.b.show(v); },
};
