// Getting into a car and out of it: walk round to the door, open it by the handle, step in, sit down, pull it shut. All of it is worked out in the car's own space, so it fits every car.
import { THREE, TAU, clamp, lerp, damp, smooth } from './core.js';
import { Body, sample, mixPose, loadOutfit, BONE as B } from './people.js';
import { Hero } from './hero.js';
import { Input } from './input.js';
import { Traffic } from './traffic.js';
import { Crowd } from './crowd.js';
import { Audio } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q4 = () => new THREE.Quaternion(), M4 = () => new THREE.Matrix4(), UP = V(0, 1, 0), wrap = a => a - Math.round(a / TAU) * TAU, hill = k => Math.sin(Math.PI * clamp(k));
const about = (ax, a) => Q4().setFromAxisAngle(ax, a), AX = V(1, 0, 0), AZ = V(0, 0, 1);
// a hand: fingers along x, palm towards y
const hand = (x, y) => { x = x.clone().normalize(); y = y.clone().addScaledVector(x, -y.dot(x)).normalize(); return Q4().setFromRotationMatrix(M4().makeBasis(x, y, V().crossVectors(x, y))); };
const LEFT = () => [B.L_Thigh, B.L_Calf, B.L_Foot, B.L_UpperArm, B.L_Forearm, B.L_Hand], RIGHT = () => [B.R_Thigh, B.R_Calf, B.R_Foot, B.R_UpperArm, B.R_Forearm, B.R_Hand];
const AJAR = .60; // how far the door stands open while someone inside holds it

export const Board = {
  st: null, t: 0, a: 0, w: 0, r: null, s: 1, view: null, driver: null,
  bk: null, bt: null, bc: null, get on() { return !!this.bk?.on || !!this.bt?.on || !!this.bc?.busy || !!this.st && this.st !== 'shut' && this.st !== 'unlatch' && this.st !== 'swing'; }, // the player is outside and his body is led by this
  get hold() { return this.st === 'shut' || this.st === 'unlatch' || !!this.bc?.hold; }, // sitting inside, the car stays where it is

  // ---- the car's own space: a to the right, b towards the back
  loc(c, p) { const dx = p.x - c.x, dz = p.z - c.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return [dx * k + dz * s, -dx * s + dz * k]; },
  out(c, a, b) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw); return [c.x + k * a - s * b, c.z + s * a + k * b]; },
  spot(I, s) { return [-s * (I.half[0] + .33), I.door.z[1] + .15]; },
  // a point or a direction that swings with the door
  swing(I, s, p, a, dir) { const D = I.door, hx = dir ? 0 : D.hinge[0] * s, hz = dir ? 0 : D.hinge[1], x = p.x - hx, z = p.z - hz, c = Math.cos(a), n = Math.sin(a) * s; return V(hx + x * c - z * n, p.y, hz + x * n + z * c); },
  free(c, a, b, y) { const [x, z] = this.out(c, a, b), [q, r] = this.play.ground.slide(x, z, .28, y, x, z); return Math.hypot(q - x, r - z) < .12 && Math.abs(this.play.ground.floor(x, z, y + .8) - y) < .55; },
  // which door, and how far it can open before it meets a wall
  pick(r) { const c = r.c, I = r.info; for (const s of [1, -1]) { const [a, b] = this.spot(I, s); if (!this.free(c, a, b, c.y)) continue; for (const A of [1.10, .96, .82, .70]) { const e = this.swing(I, s, V(I.door.hinge[0] * s, 0, I.door.z[1]), A), [x, z] = this.out(c, e.x, e.z); if (!this.play.ctx.W.at(x, z, .1).some(q => q.hx ? Math.abs((x - q.x) * Math.cos(q.yaw || 0) - (z - q.z) * Math.sin(q.yaw || 0)) < q.hx && Math.abs((x - q.x) * Math.sin(q.yaw || 0) + (z - q.z) * Math.cos(q.yaw || 0)) < q.hz && (q.top ?? 9) > c.y + .3 : q.r ? Math.hypot(x - q.x, z - q.z) < q.r : false)) { this.s = s; this.A = A; return true; } } } return false; },

  // ---- one body between standing by the door (w 0) and sitting in the seat (w 1)
  path(b, M, I, s, w, o) {
    const C = Hero.C, D = I.door, W = I.half[0], G0 = (x, z, y) => this.play.ground.floor(x, z, y), [T1, C1, F1, U1, A1, H1] = s > 0 ? RIGHT() : LEFT(), [T2, C2, F2, U2, A2, H2] = s > 0 ? LEFT() : RIGHT(); // 1 = the side next to the car
    // sitting, exactly as behind the wheel
    const T = Hero.seatIn(b, I, s, o.t), inCar = i => b.at(i).applyMatrix4(T), P2 = inCar(B.Pelvis), f1 = inCar(F1), f2 = inCar(F2), q1 = b.wq[F1].clone(), q2 = b.wq[F2].clone();
    // standing
    sample(C.idle, o.t, b.q, b.r); b.solve(); const hp = b.at(B.Pelvis), stood = hp.y, p1 = b.at(F1).sub(hp), p2 = b.at(F2).sub(hp), s1 = b.wq[F1].clone(), s2 = b.wq[F2].clone(), sole = (b.at(F1).y + b.at(F2).y) / 2; const sit = smooth(.32, .82, w); sample(C.sit, o.t, b.q2, b.r2); mixPose(b.q, b.r, b.q2, b.r2, sit); b.solve(); for (const [n, a] of Hero.LEAN) b.turn(B[n], about(AX, a * sit));
    // where the hips are: beside the rear edge of the door, then in the opening, then on the seat
    const [ax, az] = this.spot(I, s), back = (o.back || 0), k1 = smooth(0, .36, w), k2 = smooth(.35, .88, w), ky = smooth(.29, .78, w), S0 = V(ax - s * back * .25, 0, az + back), S1 = V(-s * (W + .15), 0, P2.z - .05), X = lerp(lerp(S0.x, S1.x, k1), P2.x, k2), Z = lerp(lerp(S0.z, S1.z, k1), P2.z, k2), t0 = (o.turn ?? .95) * s, th = lerp(lerp(t0, .26 * s, k1), 0, k2);
    const cq = Q4().setFromRotationMatrix(M), e = M.elements, yaw = Math.atan2(-e[8], e[10]), uq = about(UP, -yaw), head = a => about(UP, Math.PI - a), base = uq.clone().slerp(cq, ky).multiply(head(th)); const lowP = V(X, 0, Z).applyMatrix4(M), hiP = V(X, P2.y, Z).applyMatrix4(M), g = G0(lowP.x, lowP.z, e[13] + .5), P = V(lerp(lowP.x, hiP.x, ky), lerp(g + stood, hiP.y, ky), lerp(lowP.z, hiP.z, ky));
    // the chest leans forward and towards the seat, and further where the roof is low
    const lean = hill((w - .30) / .62), end = 1 - smooth(.80, 1, w); const bend = (f, r) => { for (const i of [B.Spine, B.Spine1, B.Spine2]) b.turn(i, about(AZ, r * s / 3).multiply(about(AX, f / 3))); b.turn(B.Neck, about(AX, -f * .45)); }; const rk = o.kH || 0; bend(.30 * lean + .22 * rk, .14 * lean); if (rk) b.turn(B.Spine2, about(UP, -.30 * rk * s)); const root = M4().compose(P.clone().sub(b.at(B.Pelvis).applyQuaternion(base)), base, V(1, 1, 1)), inv = M4().copy(M).invert(); let q = 0; while (q++ < 7) { const H = b.at(B.Head).add(V(0, .20, .03)).applyMatrix4(root).applyMatrix4(inv), x = Math.abs(H.x), lim = D.y[2] - .035 + .09 * smooth(W * .62, W * .40, x) + .8 * smooth(W * .80, W * 1.02, x), ov = (H.y - lim) * end; if (ov < .004) break; bend(Math.min(.30, ov * 1.5), .05); }
    if (o.look) b.turn(B.Head, about(UP, o.look));
    // feet: the outer one steps up to the door, the inner one goes over the sill, then the outer one follows
    const iv = root.clone().invert(), iq = base.clone().invert(), print = (S, a, p, q) => { const d = p.clone().setY(0).applyQuaternion(head(a)), v = V(S.x + d.x, 0, S.z + d.z).applyMatrix4(M); v.y = G0(v.x, v.z, e[13] + .5) + sole; return [v, uq.clone().multiply(head(a)).multiply(q)]; }, seat = (f, q) => [f.clone().applyMatrix4(M), cq.clone().multiply(head(0)).multiply(q)];
    const step = (a, b2, k, up) => { const v = a[0].clone().lerp(b2[0], k); v.y += up * hill(k); return [v, a[1].clone().slerp(b2[1], k)]; }, put = (T_, C_, F_, [v, qw], sd) => { b.reach(T_, C_, F_, v.applyMatrix4(iv), V(sd * .22, .30, 1)); b.face(F_, iq.clone().multiply(qw)); };
    const sill = D.y[0] - .10, a1 = print(S0, t0, p1, s1), a2 = print(S0, t0, p2, s2), b2 = print(S1, .12 * s, V(p2.x * 1.3, 0, p2.z + .10), s2), sd1 = s > 0 ? -1 : 1; const kA = smooth(.03, .30, w), kB = smooth(.60, .94, w), kI = smooth(.24, .62, w); put(T1, C1, F1, step(a1, seat(f1, q1), kI, .20 + sill), sd1); put(T2, C2, F2, kB > 0 ? step(b2, seat(f2, q2), kB, .20 + sill) : step(a2, b2, kA, .09), -sd1);
    // the outer hand: handle, then the top of the door, then the pull inside
    const loc = v => v.applyMatrix4(M).applyMatrix4(iv), dq = q => iq.clone().multiply(cq).multiply(q), a = o.a, H0 = V(D.h[0] * s, D.h[1] - .035, D.h[2]), outN = V(-s, 0, 0), tk = smooth(.04, .20, w), pk = smooth(.50, .72, w), kArm = Math.max(o.kH || 0, smooth(.02, .12, w) * (o.kT ?? 1));
    if (kArm > .01) { const sw = (p, d) => this.swing(I, s, p, a, d), hx = sw(V(0, 0, -1), 1), hy = sw(V(s, 0, 0), 1), hq = hand(hx.clone().addScaledVector(hy, .35), hy), hv = sw(H0.clone().addScaledVector(outN, .045), 0).addScaledVector(hx, -.085); const tx = sw(V(-s * .75, -.1, -.65), 1), tv = sw(V(D.hinge[0] * s + s * .02, D.y[1] + .055, D.z[1] - .20), 0).addScaledVector(tx, -.075), tq = hand(tx, V(0, -1, 0)); const pt = this.pull(I, s, a); const v = hv.lerp(tv, tk).lerp(pt.v, pk), qh = hq.slerp(tq, tk).slerp(pt.q, pk), goal = loc(v), sh = b.at(U2), len = sh.distanceTo(b.at(A2)) + b.at(A2).distanceTo(b.at(H2)), kk = kArm * smooth(1.62, 1.20, sh.distanceTo(goal) / len); b.reach(U2, A2, H2, goal, V(-sd1 * .7, -1, -.25), kk); b.face(H2, b.wq[H2].clone().slerp(dq(qh), kk)); Hero.grip(b, kk * .75, s > 0); }
    // the inner hand looks for the wheel
    const kW = smooth(.44, .72, w) * (s > 0 ? 1 : 0); if (kW > .01 && I.steer) { const goal = V(...I.steer).add(V(.155, .075, .06)); b.reach(U1, A1, H1, loc(goal), V(sd1 * .55, -1, -.1), kW); const xh = V(.45, .55, .75), yh = V(.3, -.55, .6); b.face(H1, b.wq[H1].clone().slerp(hand(xh, yh), kW)); Hero.grip(b, kW * .9, s < 0); }
    if (o.grab) { const k = o.grab[1], goal = o.grab[0].clone().applyMatrix4(iv); b.reach(U1, A1, H1, goal, V(sd1 * .6, -1, -.2), k); Hero.grip(b, k * .7, s < 0); }
    b.commit(root); return { root, x: P.x, z: P.z, y: lerp(g, hiP.y - .45, ky), yaw: yaw + th };
  },
  // where the hand pulls the door from inside
  pull(I, s, a) { const D = I.door, x = this.swing(I, s, V(-s * .25, -.30, -.92), a, 1), p = this.swing(I, s, V((D.hinge[0] + .10) * s, D.y[1] - .13, lerp(D.hinge[1], D.z[1], .60)), a); return { v: p.addScaledVector(x, -.07), q: hand(x, this.swing(I, s, V(-s * .55, -.80, 0), a, 1)) }; },

  // ---- getting in
  enter(play, t) {
    if (t.kind === 'mine' && t.c.ride.info.boat) { this.bt.hop(play, t.c.ride); return; } if (t.kind === 'mine' && t.c.ride.info.beast) { this.bc.hop(play, t.c.ride); return; } if (t.kind === 'mine' && t.c.ride.info.bike) { this.bk.mount(play, t.c.ride); return; }
    const x = play.ctx, c = t.c; this.play = play; this.t = 0; this.tc = null; this.driver = null; play.busy = 1; Input.clear(); this.push = 0; if (Hero.armed) play.holster(true); if (Hero.seat) Hero.rise(); Hero.act = null; Hero.guardT = 0;
    if (t.kind === 'mine') { this.take(c.ride); return; } // someone else's: it has to stop first
    this.tc = c; this.kind = t.kind; c.halt = 1; this.st = 'chase'; this.got = 0; x.load(x.kindOf(c)).then(() => { this.got = 1; }, () => { this.quit('ما زبطت، جرّب سيارة ثانية'); });
  },
  quit(msg) { if (this.tc) this.tc.halt = 0; if (this.r && this.a > .02) this.st = 'swing'; else this.st = null; this.play.busy = 0; Hero.over = null; this.dropDriver(); if (msg) this.play.ctx.ui.toast(msg, 1.8); },
  take(r) { // the car is known: which side, and how to walk there
    this.r = r; this.I = r.info; this.m = r.model; if (!r.info.door || !this.pick(r)) { this.st = null; this.play.jump(r); return; }
    this.way = this.round(r.c, r.info, this.s, Hero.p); this.st = 'go'; this.t = 0; this.still = 0;
  },
  // the points to walk through from P to the door on side s, round the shorter free end of the car
  round(c, I, s, P) {
    const W = I.half[0], L = I.half[1], [p, q] = this.loc(c, P), S = this.spot(I, s), m = W + .52; let way = [S];
    if (-p * s < W + .05) { const B1 = k => { const e = k * (L + .48), l = []; if (p * s > W - .1 && Math.abs(q) < L + .2) l.push([s * m, e]); if (Math.abs(q) < L + .2 || p * s > W) l.push([0, e]); l.push([-s * m, e], S); return l; }, len = l => { let d = 0, a = p, b = q; for (const [x, z] of l) { d += Math.hypot(x - a, z - b); a = x; b = z; } return d; }, F = B1(-1), R = B1(1), ok = l => l.every(([x, z]) => this.free(c, x, z, c.y)); const lf = len(F) + (ok(F) ? 0 : 30), lr = len(R) + (ok(R) ? 0 : 30); way = lf < lr ? F : R; }
    return way;
  },
  // lead the player to a point, the way his own legs would go
  lead(dt, [x, z], slow, run) { const H = Hero, dx = x - H.p.x, dz = z - H.p.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, -dz) - H.cy, m = slow && d < .75 ? .5 : .8, I = Input.look, ox = H.p.x, oz = H.p.z; H.step(dt, { x: Math.sin(a) * m, y: Math.cos(a) * m, run: run && d > 1.5, look: { x: I.x, y: I.y } }); I.x = I.y = 0; if (Math.hypot(H.p.x - ox, H.p.z - oz) < dt * .35) this.still += dt; else this.still = Math.max(0, this.still - dt); return d; },
  wants() { const s = Input.stick, D = Input.down; return (s ? Math.hypot(s.x, s.y) : 0) > .5 || D.right || D.left || D.gas || D.brake; },
  step(dt) { // once a frame while he is outside
    if (this.bk?.on) { this.bk.step(dt); return; } if (this.bt?.on) { this.bt.step(dt); return; } if (this.bc?.busy) { this.bc.step(dt); return; }
    const H = Hero, x = this.play.ctx, D = Input; this.t += dt; const st = this.st; if (this.driver) this.seatDriver(dt);
    if (st === 'chase' || st === 'go') { if (this.wants()) { this.push += dt; if (this.push > .28) { this.quit(); return; } } else this.push = 0; }
    if (st === 'chase') { const c = this.tc, near = this.lead(dt, this.play.door(c), 1, 1); if (this.t > 7 || (!Traffic.cars.includes(c) && !Traffic.parked.includes(c))) { this.quit(); return; } if (this.got && (c.v || 0) < .25 && near < 2.6) { const col = c.col, r = x.convert(c); this.tc = null; if (this.kind === 'traffic') this.addDriver(r, col); this.take(r); } return; }
    if (st === 'go') { const c = this.r.c, n = this.way.length, [a, b] = this.way[0]; const d = this.lead(dt, this.out(c, a, b), n === 1, n > 2); if (d < (n > 1 ? .5 : .14) || (n === 1 && d < .5 && this.still > .25)) { this.way.shift(); this.still = 0; } if (!this.way.length || this.still > .9 || this.t > 9) { this.st = 'turn'; this.t = 0; this.from = [H.p.x, H.p.z, H.yaw]; } return; }
    const L = D.look; H.cy = wrap(H.cy + L.x); H.cp = clamp(H.cp + L.y, -.95, 1.05); L.x = L.y = 0; H.t += dt; H.v.set(0, 0, 0);
    if (st === 'turn') { const T = .26, k = smooth(0, 1, this.t / T), [a, b] = this.spot(this.I, this.s), [x1, z1] = this.out(this.r.c, a, b), y1 = this.r.c.yaw + .95 * this.s; H.p.x = lerp(this.from[0], x1, k); H.p.z = lerp(this.from[1], z1, k); H.p.y = this.play.ground.floor(H.p.x, H.p.z, H.p.y); H.yaw = wrap(this.from[2] + wrap(y1 - this.from[2]) * k); H.face(); H.sp = damp(H.sp, 0, 9, dt); if (this.t >= T) { this.to('reach'); this.w = 0; this.kH = 0; H.over = d => this.draw(d); } return; }
    if (st === 'reach') { this.kH = smooth(0, 1, this.t / .24); if (this.t > .27) { this.to('open'); Audio.door(0); if (this.kind === 'parked' && this.r.rec.temp && !this.r.rec.rung) { this.r.rec.rung = 1; Audio.alarm?.(); x.ui.toast('اشتغل الإنذار! وصّل السيارة للجراج لتصير إلك', 3); } } }
    else if (st === 'open') { const T = .52, k = this.t / T; this.a = this.A * smooth(.08, 1, k); this.back = .16 * smooth(0, .5, k); this.kH = smooth(.98, .62, this.a / this.A); if (k >= 1) this.to(this.driver ? 'drag' : 'in'); }
    else if (st === 'drag') { const T = 1.05; this.kH = damp(this.kH, 0, 10, dt); this.back = .16 + .60 * smooth(0, .35, this.t / T); this.dw = 1 - clamp((this.t - .12) / (T - .12)); if (this.t >= T) { this.freeDriver(); this.to('in'); } }
    else if (st === 'in') { const T = 1.22; this.w = clamp(this.t / T); this.kH = damp(this.kH, 0, 10, dt); if (this.back) this.back = damp(this.back, 0, 9, dt); this.a = lerp(this.A, Math.min(this.A, AJAR), smooth(.62, 1, this.w)); if (this.w >= 1) { this.sat(); return; } }
    else if (st === 'out') { const T = 1.12; this.kH = 0; this.w = 1 - clamp(this.t / T); this.back = .16 * smooth(.5, 0, this.w); this.a = lerp(this.A, Math.min(this.A, AJAR), smooth(.55, .92, this.w)); if (this.w <= 0) { this.to('close'); this.push = 0; } }
    else if (st === 'close') { const T = .40, k = this.t / T; this.a = this.A * (1 - k * k); this.back = .16 * (1 - k); this.kH = smooth(.95, .55, this.a / this.A) * smooth(1, .8, k); this.push += this.wants() ? dt : 0; if (k >= 1 || this.push > .12) { const [a, b] = this.spot(this.I, this.s), [x1, z1] = this.out(this.r.c, a, b); H.over = null; const cy = H.cy, cp = H.cp; H.place(x1, z1, this.r.c.yaw + .95 * this.s, this.r.c.y + .3); H.cy = cy; H.cp = cp; H.snap = false; H.p.y = this.play.ground.floor(x1, z1, this.r.c.y + .8); this.play.busy = 0; if (k >= 1) { this.a = 0; Audio.door(1); this.st = null; } else this.st = 'swing'; } }
    this.m.door(this.s > 0 ? 0 : 1, this.a);
  },
  to(s) { this.st = s; this.t = 0; },
  // the body while it is led
  draw(dt) { const H = Hero, b = H.body, o = { t: H.idle = (H.idle || 0) + dt, a: this.a, kH: this.kH || 0, kT: 1, back: this.back || 0 }; if (this.st === 'drag' && this.driver?.b) { const k = hill(clamp(this.t / .8)), g = this.driver.b; o.grab = [V().setFromMatrixPosition(g.W[this.s > 0 ? B.L_UpperArm : B.R_UpperArm]).applyMatrix4(g.root.matrix), k]; } const P = this.path(b, this.m.root.matrix, this.I, this.s, this.w, o); H.m.copy(P.root); H.p.set(P.x, P.y, P.z); H.yaw = P.yaw; H.face(); H.low = 0; H.hands(); for (const n in H.props) H.props[n].visible = false; },
  sat() { const x = this.play.ctx, r = this.r; Hero.over = null; this.glide(.8); x.board(r); this.play.foot = false; this.play.busy = 0; Hero.show(true); x.mode(); if (r.rec.temp && !r.rec.told) { r.rec.told = 1; if (this.kind !== 'parked') x.ui.toast('السيارة صارت معك. وصّلها للجراج لتصير إلك', 3); } this.st = 'shut'; this.t = 0; this.kH = 1; this.slide = this.s < 0 ? 1 : 0; this.back = 0; },
  // ---- inside: the hand on the door, before and after driving
  inside(dt) {
    if (!this.st) return; this.t += dt; const st = this.st, A = Math.min(this.A, AJAR);
    if (st === 'swing') { this.a = Math.max(0, this.a - dt * (1.2 + 5 * (1 - this.a / 1.1))); this.m.door(this.s > 0 ? 0 : 1, this.a); if (!this.a) { Audio.door(1); this.st = null; } return; }
    if (st === 'shut') { const T = .40, k = this.t / T; this.a = A * (1 - clamp(k) ** 2); this.kH = smooth(T + .26, T, this.t); if (k >= 1 && !this.bang) { this.bang = 1; Audio.door(1); } if (this.slide) this.slide = 1 - smooth(T, T + .45, this.t); if (this.t > T + (this.s < 0 ? .5 : .28)) { this.bang = 0; this.st = null; this.kH = 0; this.slide = 0; } }
    else if (st === 'unlatch') { const T = this.s < 0 ? .75 : .42, k = clamp((this.t - (T - .30)) / .30); this.slide = this.s < 0 ? smooth(0, .42, this.t) : 0; this.kH = smooth(T - .42, T - .20, this.t); if (k > 0 && !this.bang) { this.bang = 1; Audio.door(0); } this.a = A * smooth(0, 1, k); if (this.t >= T) { this.bang = 0; this.m.door(this.s > 0 ? 0 : 1, this.a); this.stepOut(); return; } }
    this.m.door(this.s > 0 ? 0 : 1, this.a);
  },
  // what the seated body needs: which hand reaches for the door, how far he leans, how far he has slid across
  hand() { if (this.st !== 'shut' && this.st !== 'unlatch') return null; const p = this.pull(this.I, this.s, this.a), k = this.kH * (this.slide && this.s < 0 ? smooth(.6, 1, this.slide) : 1); return { k, v: p.v, q: p.q, s: this.s, lean: k * smooth(.05, AJAR, this.a) * .42, dx: this.s < 0 ? -2 * this.I.eye[0] * this.slide : 0 }; },
  // ---- getting out
  leave(play) { const x = play.ctx, c = x.asCar(), r = c.ride; if (r.info.boat) return this.bt.leave(play); if (r.info.beast) return this.bc.leave(play); if (r.info.bike) return this.bk.leave(play); if (this.st === 'swing') { this.a = 0; this.m.door(this.s > 0 ? 0 : 1, 0); } this.play = play; this.r = r; this.I = r.info; this.m = r.model; if (!r.info.door || !this.pick(r)) return false; this.st = 'unlatch'; this.t = 0; this.kH = 0; this.bang = 0; this.driver = null; this.back = 0; return true; },
  stepOut() { const p = this.play, x = p.ctx, me = x.me(); this.glide(.9); p.foot = true; p.busy = 1; x.park(); Hero.show(true); Hero.body.u.uId.value = 60; Hero.body.u.uHide.value = 0; Hero.place(me.p.x, me.p.z, me.yaw, me.p.y); Hero.cy = me.yaw + .55 * this.s; Hero.cp = .12; Hero.over = d => this.draw(d); this.w = 1; this.to('out'); x.mode(); },

  // ---- the man who was driving
  addDriver(r, col) { const L = Crowd.use || ['thobe'], n = L[Math.floor(Math.random() * Math.min(L.length, 6))]; const d = this.driver = { n, b: null, col: Crowd.tint?.(n) || [0, 0, 0, 0] }; this.dw = 1; loadOutfit(n).then(pk => { if (this.driver !== d) return; d.b = this.actor ||= new Body(Crowd.shadows); d.b.wear(pk); if (!d.b.root.parent) Crowd.scene.add(d.b.root); d.b.u.uTB.value.set(...d.col); d.b.u.uId.value = 61; d.b.show(true); }).catch(() => { this.driver = null; }); },
  seatDriver(dt) { const d = this.driver; if (!d.b) return; d.t = (d.t || 0) + dt; const P = this.path(d.b, this.m.root.matrix, this.I, this.s, this.dw, { t: d.t, a: this.a, kT: 0, turn: -.9 }); d.at = P; },
  freeDriver() { const d = this.driver, c = this.r.c; if (d?.at) { const q = Crowd.add(d.n, d.at.x, d.at.z, d.at.yaw, 'flee', [c.x, c.z]); if (q) { q.col = d.col; q.t = 0; q.wait = 9; } Crowd.scare(c.x, c.z, 14); } this.dropDriver(); },
  dropDriver() { this.driver = null; this.actor?.show(false); },

  // ---- the picture glides from one view to the next instead of jumping
  glide(T) { const c = this.play.ctx.cam(); this.view = { p: c.position.clone(), q: c.quaternion.clone(), f: c.fov, t: 0, T }; },
  camera(dt, cam, cut) { const v = this.view; if (!v) return; v.t += dt; if (cut || v.t >= v.T) { this.view = null; return; } const k = smooth(0, 1, v.t / v.T); cam.position.lerpVectors(v.p, cam.position, k); cam.quaternion.slerpQuaternions(v.q, cam.quaternion, k); cam.fov = lerp(v.f, cam.fov, k); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); },
};
