// Sleeping: the player lies in his own bed for a few seconds under the blanket, the light changes, he sits up on the edge and stands.
import { THREE, TAU, clamp, lerp, damp, smooth } from './core.js';
import { sample, BONE as B } from './people.js';
import { Kit, K, thingMat } from './kit.js';
import { Hero } from './hero.js';
import { Input } from './input.js';
import { Board } from './board.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q4 = () => new THREE.Quaternion(), $ = id => document.getElementById(id), about = (ax, a) => Q4().setFromAxisAngle(ax, a), AX = V(1, 0, 0), UP = V(0, 1, 0), hill = k => Math.sin(Math.PI * clamp(k));
const D = 12.6, FL = .10, BED = .64, AT = [2.46, D - 1.43], NX = 30, NZ = 36; // the bed stands at the same place in every house
export const Rest = {
  on: false, st: null, t: 0, u: 0,
  // o: {time: what the clock jumps to, faint: woke up after a knock-out}
  begin(play, place, o = {}) { this.play = play; Board.play = play; this.p = place; this.o = o; this.on = true; this.st = 'dark'; this.t = 0; this.done = 0; play.busy = 1; Input.clear(); $('fade').classList.add('on'); if (Hero.armed) play.holster(true); },
  setup() {
    const H = Hero, p = this.p, [x, z] = p.P(3.55, D - 1.75); H.act = null; H.ko = 0; H.hp = 100; H.guardT = 0; H.guard = 0; H.place(x, z, p.way(Math.PI / 2)); H.show(true); this.eye ||= (() => { const d = document.createElement('div'); d.id = 'night'; $('fade').before(d); return d; })(); $('stage').classList.add('scene'); this.cover(); H.over = dt => this.draw(dt); this.o.start?.(); $('fade').classList.remove('on');
  },
  step(dt) {
    this.t += dt; const H = Hero, t = this.t, L = Input.look; L.x = L.y = 0;
    if (this.st === 'dark') { if (t > .62) { this.setup(); this.st = 'lie'; this.t = 0; } return; }
    if (this.st === 'lie') { const T = this.o.faint ? 2.3 : 3.7, d = T - 1.15; this.dark(.52 + .48 * smooth(d - .35, d - .03, t) - smooth(d + .10, d + .85, t)); if (!this.done && t > d) { this.done = 1; this.o.wake?.(); } if (t > T) { this.st = 'wake'; this.t = 0; } return; }
    if (this.st === 'wake') { this.dark(0); if (t > 1.5) { H.over = null; this.st = 'stand'; this.t = 0; Board.glide(1.1); H.cy = this.p.way(Math.PI + .52); H.cp = .16; H.snap = true; } return; }
    if (t > .16 && !H.up) H.rise(); H.step(dt, { x: 0, y: 0, look: { x: 0, y: 0 } }); if (!H.seat) this.end();
  },
  end() { Hero.shut = 0; this.on = false; this.st = null; this.play.busy = 0; $('stage').classList.remove('scene'); this.dark(0); Input.clear(); this.o.end?.(); },
  dark(v) { if (this.eye) this.eye.style.opacity = clamp(v).toFixed(3); },

  // ---- the body: on his back, head on the pillow, one hand on his chest
  lie(b) {
    const H = Hero, C = H.C, p = this.p; this.b = (this.b || 0) + 1; const br = Math.sin(this.clock * 1.55); sample(C.idle, 1.2, b.q, b.r); b.solve(); b.turn(B.Spine1, about(AX, .10 + br * .012)); b.turn(B.Spine2, about(AX, .10 - br * .010)); b.turn(B.Neck, about(AX, .16)); b.turn(B.Head, about(UP, -.38)); const P = b.at(B.Pelvis), ch = b.at(B.Spine2);
    b.reach(B.R_UpperArm, B.R_Forearm, B.R_Hand, V(.03, lerp(P.y, ch.y, .62), P.z + .165 + br * .006), V(-1, -.6, .25)); { const x = V(.95, .25, -.12).normalize(), y = V(0, 0, -1); y.addScaledVector(x, -y.dot(x)).normalize(); b.face(B.R_Hand, Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y)))); } b.reach(B.L_UpperArm, B.L_Forearm, B.L_Hand, V(.36, P.y - .02, P.z + .03), V(1, .1, -.5)); for (const [T, F, sd] of [[B.L_Thigh, B.L_Foot, 1], [B.R_Thigh, B.R_Foot, -1]]) { b.turn(T, about(V(0, 0, 1), sd * .05)); b.turn(F, about(UP, sd * .42)); b.turn(F, about(AX, .35)); }
    const [fx, fz] = [Math.sin(p.way(Math.PI)), -Math.cos(p.way(Math.PI))], Y = V(fx, 0, fz), Z = V(0, 1, 0), m = new THREE.Matrix4().makeBasis(V().crossVectors(Y, Z), Y, Z), [x, z] = p.P(...AT); m.premultiply(new THREE.Matrix4().makeRotationAxis(V().crossVectors(Y, Z), -.055)); const R = Q4().setFromRotationMatrix(m), o = b.at(B.Pelvis).applyQuaternion(R); m.setPosition(x - o.x, p.y + FL + BED + .085 - o.y - FL, z - o.z); return m;
  },
  draw(dt) {
    const H = Hero, b = H.body, p = this.p; this.clock = (this.clock || 0) + dt; H.shut = this.st === 'lie' ? 1 : this.st === 'wake' ? smooth(.45, .05, this.t) : 0; let m = this.lie(b); const A = b.grab(m); this.u = this.st === 'wake' ? clamp(this.t / 1.45) : 0; if (this.u > 0) {
      if (!H.seat) { const [x, z] = p.P(2.96, D - 1.62), [x0, z0] = p.P(3.55, D - 1.75); H.p.set(x0, p.y + FL, z0); H.yaw = p.way(Math.PI / 2); H.sitOn({ x, z, y: p.y + FL, yaw: p.way(Math.PI / 2), h: BED - FL - .01 }); H.seat.t = 1; }
      H.sitStep(0, { x: 0, y: 0, look: { x: 0, y: 0 } }); const ov = H.over; H.over = null; H.pose(0); H.over = ov; const S = b.grab(H.m), u = this.u, q = A.p.clone().lerp(S.p, smooth(.26, .94, u)); q.y += .045 * hill(u); const LEG = this.legs ||= new Map([[0, 0], ...[B.L_Thigh, B.R_Thigh].map(i => [i, 1]), ...[B.L_Calf, B.R_Calf, B.L_Foot, B.R_Foot, B.L_Toe0, B.R_Toe0].filter(i => i !== undefined).map(i => [i, 2])]), kk = [smooth(.10, .78, u), smooth(.28, .94, u), smooth(.36, 1, u)], kt = smooth(0, .66, u); b.blend(A, S, q, i => LEG.has(i) ? kk[LEG.get(i)] : kt); m = b.origin; }
    b.commit(m); H.m.copy(m); this.drape(b, m); H.hands(); for (const n in H.props) H.props[n].visible = false;
  },

  // ---- the blanket: a sheet that lies on whatever is under it
  cover() { const c = (this.p.o?.c1 || [.25, .10, .08]).map(v => v * .8); if (this.sheet) this.sheet.removeFromParent(); const k = new Kit(); for (let j = 0; j <= NZ; j++) { j > NZ - 4 ? k.set(K.cloth, [.74, .73, .70], .95) : k.set(K.cloth, c, .95); for (let i = 0; i <= NX; i++) k.v(0, 0, 0, 0, 1, 0, i / NX * 2, j / NZ * 1.6); } for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; k.I.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2); } const g = k.geo(); this.mat ||= thingMat({ id: 62 }); this.mat.side = THREE.DoubleSide; const o = this.sheet = new THREE.Mesh(g, this.mat); o.frustumCulled = false; const [x, z] = this.p.P(0, 0); o.position.set(x, this.p.y + FL, z); o.matrixAutoUpdate = true; Hero.scene.add(o); this.hgt = new Float32Array((NX + 1) * (NZ + 1)); this.tmp = new Float32Array(this.hgt.length); },
  drape(b, m) {
    const p = this.p, H = this.hgt, T = this.tmp, N = NX + 1, off = smooth(.02, .55, this.u), pts = []; const add = (i, r, j, t = 0) => { const v = b.at(i); if (j !== undefined) v.lerp(b.at(j), t); v.applyMatrix4(m); const dx = v.x - p.x, dz = v.z - p.z; pts.push([dx * p.c + dz * p.s, v.y - p.y - FL, -dx * p.s + dz * p.c, r]); }; // back into the house's own directions
    for (const [i, r, j, t] of [[B.Pelvis, .20], [B.Spine1, .18], [B.Spine2, .17], [B.L_Thigh, .17, B.L_Calf, .5], [B.R_Thigh, .17, B.R_Calf, .5], [B.L_Calf, .155], [B.R_Calf, .155], [B.L_Calf, .14, B.L_Foot, .5], [B.R_Calf, .14, B.R_Foot, .5], [B.L_Calf, .14, B.L_Foot, .8], [B.R_Calf, .14, B.R_Foot, .8], [B.L_Foot, .20], [B.R_Foot, .20], [B.L_Forearm, .07], [B.R_Forearm, .09], [B.R_Hand, .09], [B.L_Hand, .06]]) add(i, r, j, t);
    const a0 = .98, a1 = 3.05, b0 = D - 2.56, b1 = D - .98, W = (i, j) => { const a = lerp(a0, a1, i / NX), c = lerp(b0, b1, j / NZ); return [lerp(a, 1.02 + (a - a0) * .30, off) + (off ? Math.sin(j * .7) * .03 * off : 0), c - off * .12 * Math.sin(i / NX * 3)]; }; for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const [a, c] = W(i, j); let h = BED - FL + .010 + (Math.sin(i * .9 + j * .35) + Math.sin(j * 1.1 - i * .3)) * .0035 + off * (.05 + .045 * Math.abs(Math.sin(i * 1.15 + j * .12))); for (const q of pts) { const dx = a - q[0], dz = c - q[2], d2 = dx * dx + dz * dz; if (d2 < q[3] * q[3] * 7) h = Math.max(h, (q[1] + q[3] * 1.12 + .035 - d2 / (q[3] * 2.1)) * (1 - off) + h * off); } H[j * N + i] = h; }
    for (let s = 0; s < 3; s++) { for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const l = i ? i - 1 : i, r = i < NX ? i + 1 : i, u = j ? j - 1 : j, d = j < NZ ? j + 1 : j; T[j * N + i] = Math.max(s < 1 ? 0 : H[j * N + i] - .012, (H[j * N + i] * 2 + H[j * N + l] + H[j * N + r] + H[u * N + i] + H[d * N + i]) / 6); } H.set(T); }
    const g = this.sheet.geometry, P = g.attributes.position.array, Nr = g.attributes.normal.array; for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const k = j * N + i, [a, c] = W(i, j), y = H[k]; P[k * 3] = a * p.c - c * p.s; P[k * 3 + 1] = i === 0 || (i === NX && off < .02) ? y - .07 : j === 0 ? y - .05 : y; P[k * 3 + 2] = a * p.s + c * p.c; const ex = (H[j * N + Math.min(NX, i + 1)] - H[j * N + Math.max(0, i - 1)]) / ((a1 - a0) / NX * 2 * lerp(1, .3, off)), ez = (H[Math.min(NZ, j + 1) * N + i] - H[Math.max(0, j - 1) * N + i]) / ((b1 - b0) / NZ * 2), l = 127 / Math.hypot(ex, 1, ez), nx = -ex * l, nz = -ez * l; Nr[k * 4] = nx * p.c - nz * p.s; Nr[k * 4 + 1] = l; Nr[k * 4 + 2] = nx * p.s + nz * p.c; } g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  },
  // the bed is made again once nobody looks
  tidy(x, z) { if (this.sheet && !this.on && Math.hypot(this.sheet.position.x - x, this.sheet.position.z - z) > 26) { this.sheet.removeFromParent(); this.sheet.geometry.dispose(); this.sheet = null; } },

  // ---- the view from the corner of the room
  view(dt, cam) { if (!this.on || this.st === 'dark' || this.st === 'stand') return; const p = this.p, k = (this.vt = this.st === 'lie' && this.t < .05 ? 0 : (this.vt || 0) + dt) / 5, w = smooth(0, 1, this.st === 'wake' ? this.t / 1.45 : 0), nar = cam.aspect < 1 ? 1 : 0; const [x, z] = p.P(lerp(4.35, 3.95, k) + w * .35 + nar * .25, D - 3.55 - nar * .45 + k * .25), [tx, tz] = p.P(lerp(2.35, 2.75, w), D - 1.25); cam.up.set(0, 1, 0); cam.position.set(x, p.y + 1.95 - w * .15, z); cam.lookAt(tx, p.y + .72 + w * .25, tz); const f = 46 + nar * 14; if (cam.fov !== f || cam.near !== .1) { cam.fov = f; cam.near = .1; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); Hero.fov = f; Hero.body.show(true); },
};
