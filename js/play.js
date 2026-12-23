// What the player can do outside: solid ground and walls, bullets, getting in and out of cars, taking other people's cars.
import { THREE, G, HALF, TAU, clamp, lerp, damp, smooth } from './core.js';
import { Roads, inCity } from './roads.js';
import { Terrain } from './terrain.js';
import { Nature } from './nature.js';
import { Traffic } from './traffic.js';
import { Hero } from './hero.js';
import { Crowd } from './crowd.js';
import { Fx } from './fx.js';
import { Audio } from './audio.js';
import { Input } from './input.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), $ = id => document.getElementById(id);
export const Ground = { // everything feet and cameras can touch
  floors: [], W: null,
  floor(x, z, y) { let g = Roads.ground(x, z); for (const f of this.floors) if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) { const h = f.dy ? f.y + f.dy * clamp(f.dx ? (x - f.x0) / (f.x1 - f.x0) : (z - f.z0) / (f.z1 - f.z0)) : f.y; if ((y === undefined || h <= y + .75) && h > g) g = h; } return g; },
  near(x, z, r) { const o = this.W.at(x, z, r), a = Math.floor((x + HALF) / 16), b = Math.floor((z + HALF) / 16); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const l = Nature.trunks.get(a + i + (b + j) * 1024); if (l) for (const t of l) o.push(t); } Traffic.boxes(x, z, r, o); return o; },
  slide(x, z, r, y, ox, oz) {
    const L = this.near(x, z, r + 1.2); for (let n = 0; n < 2; n++) for (const C of L) {
      if (C.top !== undefined && C.top < y + .36) continue; if (C.low !== undefined && C.low > y + 1.75) continue; if (C.r !== undefined) { const dx = x - C.x, dz = z - C.z, d = Math.hypot(dx, dz), m = C.r + r; if (d < m) { const k = d > 1e-4 ? (m - d) / d : 0; x += dx * k; z += dz * k; } }
      else if (C.x2 !== undefined) { if (C.y !== undefined && (y > C.y + 1.05 || y < C.y - 2.2)) continue; const ex = C.x2 - C.x, ez = C.z2 - C.z, l2 = ex * ex + ez * ez, t = clamp(((x - C.x) * ex + (z - C.z) * ez) / l2), dx = x - C.x - ex * t, dz = z - C.z - ez * t, d = Math.hypot(dx, dz), m = r + .08; if (d < m && d > 1e-4) { x += dx * (m - d) / d; z += dz * (m - d) / d; } }
      else { const c = Math.cos(C.yaw || 0), s = Math.sin(C.yaw || 0), dx = x - C.x, dz = z - C.z, a = dx * c - dz * s, b = dx * s + dz * c, qa = clamp(a, -C.hx, C.hx), qb = clamp(b, -C.hz, C.hz); let ex = a - qa, ez = b - qb, d = Math.hypot(ex, ez); if (d >= r) continue; let na = a, nb = b; if (d > 1e-4) { na = qa + ex / d * r; nb = qb + ez / d * r; } else { const pa = C.hx - Math.abs(a), pb = C.hz - Math.abs(b); if (pa < pb) na = Math.sign(a || 1) * (C.hx + r); else nb = Math.sign(b || 1) * (C.hz + r); } x = C.x + na * c + nb * s; z = C.z - na * s + nb * c; }
    }
    const w = Terrain.height(x, z); if (w < -.55 && Roads.ground(x, z) < -.5 && y < 2) return [ox, oz]; return [clamp(x, -HALF + 40, HALF - 40), clamp(z, -HALF + 40, HALF - 40)];
  },
  // share of the way from a to b that is free, for the camera
  clear(a, b) { const n = 10, L = this.near(a.x, a.z, 4.5); for (let i = 1; i <= n; i++) { const t = i / n, x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), z = lerp(a.z, b.z, t); for (const C of L) { if (C.top !== undefined && y > C.top + .1) continue; if (C.low !== undefined && y < C.low - .12) continue; if (C.x2 !== undefined) continue; if (C.r !== undefined) { if (t > .55 && Math.hypot(x - C.x, z - C.z) < C.r + .22) return Math.max(.12, (i - 1.05) / n); continue; } const c = Math.cos(C.yaw || 0), s = Math.sin(C.yaw || 0), dx = x - C.x, dz = z - C.z; if (Math.abs(dx * c - dz * s) < C.hx + .16 && Math.abs(dx * s + dz * c) < C.hz + .16) return Math.max(.12, (i - 1.05) / n); } if (this.roof) { const r = this.roof(x, z); if (r !== undefined && y > r - .12 && a.y < r) return Math.max(.12, (i - 1.05) / n); } } return 1; },
  // first thing a bullet meets
  ray(o, d, max = 220) {
    let best = { t: max, kind: null }; for (let t = 1; t < max; t += t < 40 ? 1.2 : 3) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < this.floor(x, z, y + 1)) { let a = Math.max(0, t - 3), b = t; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (o.y + d.y * m < this.floor(o.x + d.x * m, o.z + d.z * m, o.y + d.y * m + 1)) b = m; else a = m; } best = { t: b, kind: 'ground', n: V(0, 1, 0) }; break; } }
    const box = (C, y0, y1, kind, obj) => { const c = Math.cos(C.yaw || 0), s = Math.sin(C.yaw || 0), dx = o.x - C.x, dz = o.z - C.z, p = [dx * c - dz * s, o.y, dx * s + dz * c], q = [d.x * c - d.z * s, d.y, d.x * s + d.z * c], lo = [-C.hx, y0, -C.hz], hi = [C.hx, y1, C.hz]; let t0 = .05, t1 = best.t, ax = -1, sg = 0; for (let i = 0; i < 3; i++) { if (Math.abs(q[i]) < 1e-7) { if (p[i] < lo[i] || p[i] > hi[i]) return; continue; } let a = (lo[i] - p[i]) / q[i], b = (hi[i] - p[i]) / q[i], g = -1; if (a > b) { [a, b] = [b, a]; g = 1; } if (a > t0) { t0 = a; ax = i; sg = g; } t1 = Math.min(t1, b); if (t0 > t1) return; } if (ax < 0) return; const n = [0, 0, 0]; n[ax] = sg; best = { t: t0, kind, obj, n: V(n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c) }; };
    const seen = new Set(); for (let t = 0; t < Math.min(best.t, max); t += 14) { const x = o.x + d.x * t, z = o.z + d.z * t; for (const C of this.W.at(x, z, 9)) { if (seen.has(C)) continue; seen.add(C); if (C.hx) box(C, C.low ?? -99, C.top, 'wall', C); else if (C.r && C.r < 1) box({ x: C.x, z: C.z, hx: C.r, hz: C.r }, C.y !== undefined ? C.y - 1 : -99, (C.y ?? 0) + 6, 'pole', C); } }
    const car = c => box({ x: c.x, z: c.z, hx: c.T.W / 2, hz: c.T.L / 2 * .97, yaw: -c.yaw }, c.y + .25, c.y + (c.T.top || 1.42), 'car', c); Traffic.cars.forEach(c => (c.d ?? 0) < 260 && car(c)); Traffic.still.forEach(car); if (Traffic.lot(o.x, o.z, 60)) Traffic.parked.forEach(c => Math.abs(c.x - o.x) < 150 && Math.abs(c.z - o.z) < 150 && car(c)); for (const q of Crowd.peds) if (q.st !== 'down' && q.d < 170) box({ x: q.x, z: q.z, hx: .27, hz: .22, yaw: -q.yaw }, q.y, q.y + 1.82, 'person', q); for (const g of this.targets || []) if (g.up) box({ x: g.x, z: g.z, hx: g.hx, hz: g.hz, yaw: g.yaw }, g.y0, g.y1, 'target', g); return best;
  },
};

export const Play = {
  foot: false, use: null, ctx: null, holes: [], hint: 0,
  init(ctx) { this.ctx = ctx; Ground.W = ctx.W; const w = { floor: (x, z, y) => Ground.floor(x, z, y), slide: (...a) => Ground.slide(...a), clear: (a, b) => Ground.clear(a, b) }; Crowd.ground = (x, z) => Ground.floor(x, z); Crowd.slide = (...a) => Ground.slide(...a); Crowd.blocked = (x, z) => this.ctx.W.at(x, z, .5).some(C => C.hx ? Math.abs(x - C.x) < C.hx + .4 && Math.abs(z - C.z) < C.hz + .4 : C.r ? Math.hypot(x - C.x, z - C.z) < C.r + .4 : false); Hero.onAmmo = () => this.ammo(); Hero.onReload = () => Audio.click?.('mag'); Crowd.onHit = (q, v) => { Audio.crash(clamp(v / 30, .1, .5)); }; return w; },
  // ---- cars nearby
  door(c, side = -1) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), W = c.T ? c.T.W / 2 : c.half[0]; return [c.x + k * side * (W + .42) + s * .25, c.z + s * side * (W + .42) - k * .25]; },
  nearest() { const p = Hero.p; let b = null, bd = 3.1; const see = (c, kind) => { const dx = p.x - c.x, dz = p.z - c.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw), a = Math.abs(dx * k + dz * s), f = Math.abs(dx * s - dz * k), d = Math.hypot(Math.max(0, a - c.T.W / 2), Math.max(0, f - c.T.L / 2)); if (d < bd - (kind === 'mine' ? -.8 : 0) && Math.abs(c.y - p.y) < 2) { bd = d; b = { c, kind }; } }; for (const c of Traffic.still) if (c.ride) see(c, 'mine'); for (const c of Traffic.cars) see(c, 'traffic'); if (Traffic.lot(p.x, p.z, 5)) for (const c of Traffic.parked) if (Math.abs(c.x - p.x) < 9 && Math.abs(c.z - p.z) < 9) see(c, 'parked'); return b; },
  exit() {
    const x = this.ctx, me = x.me(); if (me.v.length() > 2.4) { this.leaving = 4; return; } this.leaving = 0; if (x.mission()) x.stopMission(); const c = x.asCar(); let spot = null; for (const sd of [-1, 1]) { const [a, b] = this.door(c, sd), [q, r] = Ground.slide(a, b, .3, me.p.y, a, b); if (Math.hypot(q - a, r - b) < .30) { spot = [a, b]; break; } } spot ||= this.door(c); this.foot = true; x.park(); Hero.show(true); Hero.body.u.uId.value = 60; Hero.body.u.uHide.value = 0; Hero.place(spot[0], spot[1], me.yaw); Hero.cy = me.yaw; Audio.door?.(0); x.mode();
  },
  enter(t) { // walk to the door, slip in, and drive
    const x = this.ctx, c = t.c, side = -1; if (this.busy) return; this.busy = 1; Input.clear(); const [a, b] = this.door(c, side), far = Math.hypot(Hero.p.x - a, Hero.p.z - b); const go = () => { Audio.door?.(1); const kind = t.kind, name = x.kindOf(c); const seat = () => { this.foot = false; this.busy = 0; Hero.armed && this.holster(true); Hero.show(true); x.mode(); };
      if (kind === 'mine') { x.board(c.ride); seat(); return; } if (kind === 'traffic') { const [dx, dz] = this.door(c, -1); Crowd.add(null, dx - Math.cos(c.yaw) * .9, dz - Math.sin(c.yaw) * .9, c.yaw - Math.PI / 2, 'flee', [c.x, c.z]); Crowd.scare(c.x, c.z, 14); x.ui.toast('السيارة صارت معك. وصّلها للجراج لتصير إلك', 3); } else { Audio.alarm?.(); x.ui.toast('اشتغل الإنذار! وصّل السيارة للجراج لتصير إلك', 3); } const v = c.v || 0; Traffic.remove(c); x.steal(name, c.col, c.x, c.z, c.yaw, Math.min(v, 3)).then(seat, () => { this.busy = 0; x.ui.toast('ما زبطت، جرّب سيارة ثانية', 1.8); }); };
    if (far > .5) { Hero.act = { clip: 'walk', t: 0, T: Math.min(.55, far / 3.4), from: 0, rate: 1, stop: 1, end: go }; this.slip = { x: a, z: b, yaw: c.yaw + Math.PI / 2, T: Hero.act.T, t: 0, x0: Hero.p.x, z0: Hero.p.z }; } else go();
  },
  // ---- pistol
  holster(q) { if (Hero.armed) { Hero.armed = null; Hero.wantAim = 0; } else if (!q) { const g = this.ctx.S.gun; if (!g) { this.ctx.ui.toast('ما معك مسدس. اشتريه من محل السلاح', 2.2); return; } Hero.armed = g; Hero.phone = 0; Audio.click?.('draw'); } this.ammo(); this.ctx.mode(); },
  ammo() { const e = $('ammo'); if (e) e.textContent = Hero.armed ? Hero.mag + ' / ' + Hero.ammo : ''; this.ctx.S.ammo = Hero.ammo; this.ctx.S.mag = Hero.mag; },
  shoot() {
    const r = Hero.fire(); if (!r) return; if (r < 0) { if (Hero.ammo <= 0) { Audio.click?.('empty'); this.ctx.ui.toast('خلصت الذخيرة', 1.2); Hero.cool = .4; } return; } const cam = this.ctx.cam(), d = Hero.dir, o = cam.position.clone(); // small help for thumbs: pull towards a target close to the cross
    let best = null, ba = .045; for (const g of [...Traffic.cars.filter(c => c.d < 90).map(c => [c.x, c.y + .8, c.z]), ...(Ground.targets || []).filter(g => g.up).map(g => [g.x, (g.y0 + g.y1) / 2, g.z])]) { const v = V(g[0] - o.x, g[1] - o.y, g[2] - o.z), l = v.length(), a = Math.acos(clamp(v.dot(d) / l, -1, 1)); if (a < ba && l > 3) { ba = a; best = v.normalize(); } } if (best && Input.touch) d.lerp(best, .8).normalize(); const start = Hero.p.distanceTo(o) * .8; const oo = o.addScaledVector(d, Math.min(start, 2.6)); const h = Ground.ray(oo, d, 200), P = oo.clone().addScaledVector(d, h.t); const m = Hero.muzzle || oo; Audio.shot?.(); Fx.muzzle?.(m, d); Fx.tracer?.(m, P); Crowd.scare(Hero.p.x, Hero.p.z, 55); this.ctx.shake(.22);
    if (h.kind === 'car') { for (let i = 0; i < 7; i++) Fx.spark(P.x, P.y, P.z, h.n.x * 3 + (Math.random() - .5) * 5, 1 + Math.random() * 3, h.n.z * 3 + (Math.random() - .5) * 5); Audio.crash(.10); const c = h.obj; if (c.P) { c.shots = (c.shots || 0) + 1; c.panic = 12; if (c.shots > 5 && !c.dead) { c.dead = 1; c.hit = 1; c.hitT = 0; c.vx = Math.sin(c.yaw) * c.v; c.vz = -Math.cos(c.yaw) * c.v; c.w = (Math.random() - .5) * 1.5; } } }
    else if (h.kind === 'person') { Crowd.hurt(h.obj, d.x * 2.2, d.z * 2.2, 1.2); Audio.thud?.(); } else if (h.kind === 'target') { h.obj.hit?.(P, h.obj); }
    else if (h.kind) { const soft = h.kind === 'ground' && Roads.surface(P.x, P.z).kind !== 'asphalt', c = soft ? [.42, .34, .24] : [.40, .38, .35]; for (let i = 0; i < 4; i++) Fx.puff(P.x, P.y, P.z, h.n.x * 1.4 + (Math.random() - .5), h.n.y * 1.6 + Math.random() * .8, h.n.z * 1.4 + (Math.random() - .5), .10, .9, .55 + Math.random() * .4, ...c, .5); if (!soft) for (let i = 0; i < 4; i++) Fx.spark(P.x, P.y, P.z, h.n.x * 3 + (Math.random() - .5) * 4, h.n.y * 3 + Math.random() * 2, h.n.z * 3 + (Math.random() - .5) * 4); Fx.hole?.(P, h.n); }
  },
  // ---- every frame on foot
  step(dt) {
    const x = this.ctx, I = Input, D = I.down, L = I.look, s = I.stick || { x: 0, y: 0 }; let mx = s.x + D.right - D.left, my = s.y + D.gas - D.brake; const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; } const ctl = { x: this.busy ? 0 : mx, y: this.busy ? 0 : my, run: D.run || this.runLock, jump: D.hand || D.jump, aim: D.aim || this.aimLock || D.fire, look: { x: L.x, y: L.y } }; L.x = L.y = 0; Hero.phone = damp(Hero.phone, this.calling ? 1 : 0, 9, dt);
    if (this.slip) { const q = this.slip; q.t += dt; const k = smooth(0, 1, clamp(q.t / q.T)); Hero.p.x = lerp(q.x0, q.x, k); Hero.p.z = lerp(q.z0, q.z, k); Hero.yaw += Math.atan2(Math.sin(q.yaw - Hero.yaw), Math.cos(q.yaw - Hero.yaw)) * Math.min(1, dt * 14); Hero.sp = 2.2; if (q.t >= q.T) this.slip = null; Hero.act && (Hero.act.t += dt); if (Hero.act && Hero.act.t >= Hero.act.T) { const f = Hero.act.end; Hero.act = null; f?.(); } }
    else Hero.step(dt, ctl); if (Hero.p.y < -.9 && Terrain.height(Hero.p.x, Hero.p.z) < -.9) { const c = x.asCar(); Hero.place(...this.door(c), c.yaw); } if (D.fire && Hero.aim > .55) this.shoot();
    // what is within reach
    let u = null; if (!this.busy && !this.calling) { u = x.reach?.(Hero.p) || null; if (!u) { const n = this.nearest(); if (n) { const own = n.kind === 'mine', v = n.c.v || 0; u = v > 5.5 ? null : { t: own ? 'اركب' : 'اسرق السيارة', go: () => this.enter(n) }; if (!own && !u?.w) x.warm(x.kindOf(n.c)); } } } this.offer(u);
  },
  offer(u) { const b = $('use'), t = u?.t || ''; this.use = u; if (b.dataset.t !== t) { b.dataset.t = t; b.hidden = !t; b.querySelector('span').textContent = t; } },
};
