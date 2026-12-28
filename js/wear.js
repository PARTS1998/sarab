// What driving does to a car: petrol, dents, scratches, cracked glass, smoke from the bonnet. Everything is kept in the car's own record.
import { THREE, G, clamp, lerp, damp, smooth } from './core.js';
import { Fx } from './fx.js';
import { Audio } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), $ = id => document.getElementById(id), R = Math.random, MAX = 6, M4 = new THREE.Matrix4();
export const LITRES = 62, PRICE95 = 2.33;
export const Wear = {
  c: null, warned: 0, t: 0, fill: null,
  init(c) { this.c = c; },
  of(rec) { rec.fuel ??= .62 + R() * .3; rec.hp ??= 1; rec.dents ||= []; rec.crk ||= [0, 0, 0, 0]; return rec; },
  get worst() { return this.c.ride()?.rec; },
  // hand the damage to the graphics chip
  look(r) { const rec = this.of(r.rec), U = r.model.u; if (!U.uDent || r.info?.bike || r.info?.boat || r.info?.beast) return; U.uDents.value = rec.dents.length; rec.dents.forEach((d, i) => { U.uDent.value[i].set(d[0], d[1], d[2], d[3]); U.uDentN.value[i].set(d[4], d[5], d[6], d[7]); }); U.uCrack.value.set(...rec.crk); },
  // a blow at world point P towards direction n (into the body); k 0..1 how hard; r reach in metres
  dent(r, P, n, k, rad = .34, dep = .05) {
    const rec = this.of(r.rec), I = r.model.I; M4.copy(r.model.root.matrix).invert(); const p = P.clone().applyMatrix4(M4), d = n.clone().transformDirection(M4), hw = I.half[0] - .02, hl = I.half[1] - .04; p.x = clamp(p.x, -hw, hw); p.z = clamp(p.z, -hl, hl); p.y = clamp(p.y, .32, (I.roof?.[1] ?? I.roof ?? 1.4) - .05); d.y *= .4; d.normalize();
    // glass near the blow cracks
    if (k > .30) { const s = Math.abs(d.z) > Math.abs(d.x) ? d.z > 0 ? 0 : 1 : d.x > 0 ? 2 : 3, up = p.y > .62 ? 1 : .55; this.crack(r, s, (k - .22) * up, P); }
    let b = null, bd = .42; for (const q of rec.dents) { const e = Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z); if (e < bd) { bd = e; b = q; } } if (b) { b[7] = Math.min(.26, b[7] + dep * (.35 + k)); b[3] = Math.min(.95, b[3] + .05 + k * .08); } else { const q = [p.x, p.y, p.z, rad + k * .36, d.x, d.y, d.z, dep + k * .12].map(v => +v.toFixed(3)); if (rec.dents.length < MAX) rec.dents.push(q); else { let w = 0; rec.dents.forEach((e, i) => { if (e[7] < rec.dents[w][7]) w = i; }); if (rec.dents[w][7] < q[7]) rec.dents[w] = q; } } this.look(r);
  },
  hurt(r, n) { const rec = this.of(r.rec), was = rec.hp; rec.hp = Math.max(0, rec.hp - n); if (r === this.c.ride()) { if (was > .35 && rec.hp <= .35) this.c.ui.toast('الكبوت بيدخّن، صلّح السيارة بالورشة', 3); if (was > 0 && rec.hp <= 0) this.c.ui.toast('السيارة تعطّلت. اطلب السطحة', 3.4); } },
  // a crash told by the physics: h.p place, h.n away from the obstacle, h.k strength
  crash(r, h) { if (h.k < .10 || r.info.bike || r.info.boat || r.info.beast) return; const k = clamp(h.k); if (this.t - (this.ht || -9) < .4 && k < (this.hk || 0) * 1.3 + .04) return; this.ht = this.t; this.hk = k; const low = h.t === 'ground'; this.hurt(r, (low ? .05 : .13) * (k - .06)); if (low && k < .55) return; const n = h.n ? V(h.n.x, 0, h.n.z) : V(0, 1, 0); this.dent(r, h.p, n, k); if (k > .45) Audio.glass?.(k); },
  // shots, sticks and bombs
  blow(r, P, d, n, how) {
    if (r.info.bike || r.info.boat || r.info.beast) return;
    const k = clamp(n / 60, .02, 1); if (how === 'boom') { this.hurt(r, .22 + k * .4); this.dent(r, P, d, .4 + k * .6, .5, .10); for (let s = 0; s < 4; s++) this.crack(r, s, .9, P); this.look(r); return; }
    M4.copy(r.model.root.matrix).invert(); const p = P.clone().applyMatrix4(M4), e = d.clone().transformDirection(M4), I = r.model.I, pane = p.y > (I.door?.y?.[1] ?? .92) - .02, s = Math.abs(p.x) > I.half[0] * .62 && Math.abs(e.x) > .3 ? p.x < 0 ? 2 : 3 : e.z > 0 ? 0 : 1; this.hurt(r, how === 'stick' ? .012 : .010 + k * .03);
    if (pane) { this.crack(r, s, how === 'stick' ? .42 : .22, P); this.look(r); } else if (how === 'stick') { this.dent(r, P, d, .28, .18, .035); Audio.wood?.(); }
  },
  // panes: 0 front, 1 rear, 2 left, 3 right; above .8 the side and rear ones are gone
  crack(r, s, n, P) { const c = r.rec.crk, was = c[s]; c[s] = clamp(was + n); if (this.quiet) return; if (was <= .02 || (s && was <= .8 && c[s] > .8)) Audio.glass?.(s && c[s] > .8 ? 1 : .4); if (s && was <= .8 && c[s] > .8) Fx.shards?.(P, 26); },
  cost(rec) { this.of(rec); const f = Math.pow(clamp((this.c.price(rec.k)) / 45000, .5, 7), .7); return Math.round(((1 - rec.hp) * 2600 + rec.dents.length * 160 + rec.crk.reduce((a, b) => a + (b > .05 ? 220 : 0), 0)) * f / 10) * 10; },
  fix(r) { const rec = this.of(r.rec); rec.hp = 1; rec.dents = []; rec.crk = [0, 0, 0, 0]; this.look(r); this.warned = 0; },
  // every frame at the wheel: what the engine may still do. Changes the pedals in me.in
  drive(dt, me, r) {
    if (r.info.pedal || r.info.boat) return; const rec = this.of(r.rec), ev = !!me.s.ev, I = me.in, use = (.00010 + .00062 * I.gas * (.35 + .65 * clamp(me.rpm / me.s.redline))) * (r.kind === 'city' ? .7 : r.kind === 'super' || r.kind === 'limo' || r.kind === 'jeep' || r.kind === 'patrol' ? 1.25 : 1); if (!this.fill) rec.fuel = Math.max(0, rec.fuel - use * dt);
    if (rec.fuel < .13 && this.warned < 1) { this.warned = 1; this.c.ui.toast(ev ? 'البطارية قرّبت تخلص. أقرب محطة على الخريطة' : 'البنزين قرّب يخلص. أقرب محطة على الخريطة', 3.4); this.c.near?.(); } if (rec.fuel > .2) this.warned = 0; if (rec.fuel <= 0) { if (this.warned < 2) { this.warned = 2; this.c.ui.toast(ev ? 'خلصت البطارية' : 'خلص البنزين', 2.6); } I.gas = 0; if (me.gear < 0) I.brake = 0; }
    if (rec.hp < .35) { const k = lerp(.30, 1, rec.hp / .35); I.gas *= k; I.steer = clamp(I.steer + Math.sin(this.t * 1.7) * .05 * (1 - rec.hp / .35) * smooth(3, 14, Math.abs(me.speed)), -1, 1); if (me.gear < 0) I.brake *= Math.max(k, .6); }
  },
  // smoke from the bonnet, for every car nearby
  smoke(dt, r, m, sp = 0) { const hp = r.rec.hp ?? 1; if (hp > .45) return; const k = 1 - hp / .45; if (R() > dt * (7 + 24 * k)) return; const h = r.model.hood, e = m.elements, x = (R() - .5) * .7, y = h[1] - .10, z = h[2] + .1 + R() * .3, d = lerp(.72, .06, smooth(.25, .95, k)); Fx.puff(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14], (R() - .5) * 1.1 + G.uWind.value.x * .5, .7 + R() * 1.1, (R() - .5) * 1.1 + G.uWind.value.y * .5, .16 + R() * .12, .7 + k * .8 + R() * .5, 1.1 + R() * 1.5 + k, d, d, d * 1.01, .10 + .26 * k + R() * .08, .9, .35); if (hp <= 0 && R() < .25) Fx.flame(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14], 0, 1.2, 0, .22, .35, .4, 2); },
  tick(dt) { // once a frame: little displays, smoke, filling up
    this.t += dt; const r = this.c.ride(), rec = r && this.of(r.rec); for (const q of this.c.rides()) if (q.rec.hp < .45 && !q.c.far) this.smoke(dt, q, q.model.root.matrix); if (!rec) return; const f = this.fill; if (f) { const me = this.c.me(), left = 1 - rec.fuel, add = Math.min(left, dt * .30), cost = add * LITRES * f.price; if (me.v.length() > 1.2 || left <= .001 || (f.due += cost) > this.c.money()) { this.done(); } else rec.fuel += add; if (this.fill && (f.tick += dt) > .16) { f.tick = 0; Audio.pump?.(); } }
    if ((this.n = (this.n || 0) + 1) % 8 === 0) { const e = $('tank'); if (e) { const [a, b] = e.querySelectorAll('u'); a.style.width = rec.fuel * 100 + '%'; b.style.width = rec.hp * 100 + '%'; e.classList.toggle('low', rec.fuel < .13); e.classList.toggle('bad', rec.hp < .35); e.classList.toggle('hurt', rec.hp < .97); } }
  },
  start(ev) { if (this.fill) return; this.fill = { due: 0, tick: 0, price: ev ? .9 : PRICE95, from: this.worst.fuel }; this.c.ui.toast(ev ? 'عم تنشحن…' : 'عم يعبّي…', 1.6); Audio.click?.('draw'); this.c.hose(true); },
  done() { const f = this.fill; this.fill = null; this.c.hose(false); const n = Math.max(1, Math.round(f.due)); this.c.earn(-n, 'بنزين'); Audio.cash(); this.c.ui.toast(this.worst.fuel > .995 ? `تعبّى الخزان بـ ${n} ريال` : `عبّيت بـ ${n} ريال`, 2.4); this.warned = 0; this.c.save(); },
  // the button shown while sitting in the car
  offer(pump, me) { const rec = this.of(this.c.ride().rec), ev = !!me.s.ev; if (this.c.ride().info.pedal || this.c.ride().info.boat) return null; if (this.fill) return { t: 'وقّف التعبئة', go: () => this.done() }; if (pump && me.v.length() < 1.5 && rec.fuel < .985) return { t: ev ? 'اشحن السيارة' : 'عبّي بنزين', go: () => this.start(ev) }; if (me.v.length() < 1.5) { if (rec.hp <= 0) return { t: 'اطلب سطحة (150 ريال)', go: () => this.c.tow() }; if (rec.fuel <= 0) return { t: ev ? 'اطلب شحن طوارئ (60 ريال)' : 'اطلب بنزين (60 ريال)', go: () => { this.c.earn(-Math.min(60, this.c.money()), 'بنزين على الطريق'); rec.fuel = .3; this.warned = 0; Audio.cash(); this.c.ui.toast('وصلك البنزين، يكفيك لأقرب محطة', 2.6); this.c.save(); } }; } return null; },
};
