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
import { Fight } from './fight.js';
import { Board } from './board.js';
import { Rest } from './rest.js';
import { ARMS, armPic } from './arms.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), $ = id => document.getElementById(id);
export const Ground = { // everything feet and cameras can touch
  floors: [], W: null,
  floor(x, z, y) { let g = Roads.ground(x, z); for (const f of this.floors) if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) { const h = f.dy ? f.y + f.dy * clamp(f.dx ? (x - f.x0) / (f.x1 - f.x0) : (z - f.z0) / (f.z1 - f.z0)) : f.y; if ((y === undefined || h <= y + .75) && h > g) g = h; } return g; },
  near(x, z, r) { const o = this.W.at(x, z, r), a = Math.floor((x + HALF) / 16), b = Math.floor((z + HALF) / 16); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const l = Nature.trunks.get(a + i + (b + j) * 1024); if (l) for (const t of l) o.push(t); } Traffic.boxes(x, z, r, o); this.beasts?.(x, z, r, o); return o; },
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
  foot: false, use: null, ctx: null, ground: Ground, holes: [], hint: 0,
  init(ctx) { this.ctx = ctx; Ground.W = ctx.W; const w = { floor: (x, z, y) => Ground.floor(x, z, y), slide: (...a) => Ground.slide(...a), clear: (a, b) => Ground.clear(a, b) }; Crowd.ground = (x, z) => Ground.floor(x, z); Crowd.slide = (...a) => Ground.slide(...a); Crowd.blocked = (x, z) => this.ctx.W.at(x, z, .5).some(C => C.hx ? Math.abs(x - C.x) < C.hx + .4 && Math.abs(z - C.z) < C.hz + .4 : C.r ? Math.hypot(x - C.x, z - C.z) < C.r + .4 : false); Hero.S = ctx.S; Hero.onAmmo = () => this.ammo(); Hero.onReload = W => Audio.click(W.am === 's' || W.am === 'm' ? 'shell' : 'mag'); Crowd.onHit = (q, v) => { Audio.crash(clamp(v / 30, .1, .5)); }; return w; },
  // ---- cars nearby
  door(c, side = -1) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), W = c.T ? c.T.W / 2 : c.half[0]; return [c.x + k * side * (W + .42) + s * .25, c.z + s * side * (W + .42) - k * .25]; },
  nearest() { const p = Hero.p; let b = null, bd = 3.1; const see = (c, kind) => { const dx = p.x - c.x, dz = p.z - c.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw), a = Math.abs(dx * k + dz * s), f = Math.abs(dx * s - dz * k), d = Math.hypot(Math.max(0, a - c.T.W / 2), Math.max(0, f - c.T.L / 2)); if (d < bd - (kind === 'mine' ? -.8 : 0) && Math.abs(c.y - p.y) < 2) { bd = d; b = { c, kind }; } }; for (const c of Traffic.still) if (c.ride) see(c, 'mine'); for (const c of Traffic.cars) if (!c.bus) see(c, 'traffic'); if (Traffic.lot(p.x, p.z, 5)) for (const c of Traffic.parked) if (Math.abs(c.x - p.x) < 9 && Math.abs(c.z - p.z) < 9) see(c, 'parked'); return b; },
  exit() { // slow down first, then the door
    const x = this.ctx, me = x.me(); if (Board.hold) return; if (me.v.length() > 2.4) { this.leaving = 4; return; } this.leaving = 0; if (x.mission()) x.stopMission(); if (Board.leave(this)) return; const c = x.asCar(); let spot = null; for (const sd of [-1, 1]) { const [a, b] = this.door(c, sd), [q, r] = Ground.slide(a, b, .3, me.p.y, a, b); if (Math.hypot(q - a, r - b) < .30) { spot = [a, b]; break; } } spot ||= this.door(c); this.foot = true; x.park(); Hero.show(true); Hero.body.u.uId.value = 60; Hero.body.u.uHide.value = 0; Hero.place(spot[0], spot[1], me.yaw); Hero.cy = me.yaw; Audio.door?.(0); x.mode();
  },
  enter(t) { if (!this.busy) Board.enter(this, t); },
  // no room beside the car for a door: straight in
  jump(r) { const x = this.ctx; Hero.over = null; x.board(r); this.foot = false; this.busy = 0; Hero.show(true); Audio.door?.(1); x.mode(); },
  // ---- what is in the hand: null for bare hands
  take(id, q) { const S = this.ctx.S; if (id && !S.inv[id]) return; if (Hero.armed === id) return; Hero.armed = id; Hero.load = 0; Hero.heat = 0; Hero.wantAim = 0; if (id) { S.gun = id; Hero.phone = 0; if (ARMS[id].kind === 'gun') { S.mags[id] ??= ARMS[id].mag; Hero.cool = Math.max(Hero.cool, .25); } if (!q) Audio.click('draw'); } this.ammo(); this.ctx.mode(); },
  holster(q) { if (Hero.armed) this.take(null, q); else if (!q) { const S = this.ctx.S, g = S.inv[S.gun] ? S.gun : Object.keys(ARMS).find(k => S.inv[k]); if (!g) { this.ctx.ui.toast('ما معك سلاح. المحلات على الخريطة', 2.2); return; } this.take(g); } },
  // the next one in the bag, for a key or a wheel
  next(d = 1) { const L = [null, ...Object.keys(ARMS).filter(k => this.ctx.S.inv[k])]; this.take(L[(L.indexOf(Hero.armed) + d + L.length) % L.length]); },
  // nothing left of a bomb: back to empty hands
  out(id) { if ((this.ctx.S.amm[id] || 0) > 0) return; delete this.ctx.S.inv[id]; if (Hero.armed === id) this.take(null, 1); },
  ammo() { const e = $('ammo'), W = Hero.W, S = this.ctx.S; if (!e) return; const t = !W ? '' : W.kind === 'gun' ? Hero.mag + ' / ' + Hero.ammo : W.kind === 'throw' ? '×' + (S.amm[Hero.armed] || 0) : ''; e.textContent = t; e.hidden = !t; const i = $('armpic'), k = Hero.armed || 'fist'; if (i.dataset.k !== k) { i.dataset.k = k; i.src = armPic(k, 200, 88); } },
  // ---- every frame on foot
  step(dt) {
    if (Rest.on) { this.offer(null); Rest.step(dt); return; } if (this.fish?.on) { this.fish.step(dt, this); return; } if (Board.on) { this.offer(null); Hero.phone = damp(Hero.phone, 0, 9, dt); Board.step(dt); return; } const x = this.ctx, I = Input, D = I.down, L = I.look, s = I.stick || { x: 0, y: 0 }; let mx = s.x + D.right - D.left, my = s.y + D.gas - D.brake; const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; } const still = this.busy || Hero.ko || Hero.act?.tag === 'stun', ctl = { x: still ? 0 : mx, y: still ? 0 : my, run: D.run || this.runLock, jump: !this.busy && !Hero.ko && (D.hand || D.jump), aim: D.aim || this.aimLock || D.fire, look: { x: L.x, y: L.y } }; L.x = L.y = 0; Hero.phone = damp(Hero.phone, this.calling ? 1 : 0, 9, dt);
    Hero.step(dt, ctl); if (Hero.p.y < -.9 && Terrain.height(Hero.p.x, Hero.p.z) < -.9) { const c = x.asCar(); Hero.place(...this.door(c), c.yaw); } if (!this.busy && !this.calling && !this.bag && !Hero.seat) Fight.control(dt, !!D.fire); { const W = Hero.W; if (W?.kind === 'gun' && Hero.mag < W.mag && Hero.ammo > 0 && !D.fire && (this.idle = (this.idle || 0) + dt) > 2.2) { Hero.reload(); this.idle = 0; } else if (D.fire) this.idle = 0; }
    // what is within reach
    let u = null; if (!this.busy && !this.calling && !Hero.ko && Hero.act?.tag !== 'stun') { u = x.reach?.(Hero.p) || null; if (!u) { const n = this.nearest(); if (n) { const own = n.kind === 'mine', v = n.c.v || 0, sale = own && x.sale?.(n.c.ride); u = sale ? sale : v > 5.5 ? null : { t: own ? 'اركب' : 'اسرق السيارة', go: () => this.enter(n) }; if (!own && !u?.w) x.warm(x.kindOf(n.c)); } } } this.offer(u);
  },
  offer(u) { const b = $('use'), t = u?.t || ''; this.use = u; if (b.dataset.t !== t) { b.dataset.t = t; b.hidden = !t; b.querySelector('span').textContent = t; } },
};
