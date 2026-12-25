// The drift arena: a minute and a quarter of sliding, and a crowd that gets louder the longer a slide lasts.
import { THREE, Q, clamp, damp } from './core.js';
import { Kit, K, thingMat } from './kit.js';
import { Estate, pic, F } from './estate.js';
import { Town } from './town.js';
import { Crowd } from './crowd.js';
import { Audio } from './audio.js';

const num = n => Math.round(n).toLocaleString('en-US'), LEN = 75, R = Math.random;
export const MEDALS = [[14000, 'ذهب', 1500], [7000, 'فضة', 700], [3000, 'برونز', 300]];
export const Arena = {
  on: 0, t: 0, pts: 0, mul: 1, chain: 0, idle: 0, spin: 0, mood: 0, fans: null, c: null, n: 0, was: '',
  init(c) {
    this.c = c; const p = this.p = Town.by('arena'), k = new Kit(), s = new Kit(), z = 92, y = 10.5; for (const q of [k, s]) q.move(p.x, p.y, p.z, p.yaw); k.set(K.plain, [.035, .038, .045], .45).box(0, y, z + .12, 10.6, 3.9, .3, { b: .04 }); k.set(K.steel, [.6, .6, .61], .4, .8); for (const a of [-4.2, 4.2]) k.rod([a, 6.6, z + .4], [a, 12, z + .4], .09, 8).rod([a, 11.4, z + .4], [a, 6.4, z + 3.4], .06, 7); k.set(K.lamp, [1, .52, .20], .5, 0, 1.5).box(0, y - 1.93, z - .06, 10.4, .05, .05); pic(s, 0, y, z - .045, 10.1, 3.55, 'z-', [0, 0, 1, 1], 1.1);
    const cv = this.cv = document.createElement('canvas'); cv.width = 512; cv.height = 180; const t = this.tx = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; for (const [g, m, o] of [[k, Estate.mat, 5], [s, thingMat({ art: { value: t }, glow: Estate.glow }), 6]]) { const e = new THREE.Mesh(g.geo(), m); e.matrixAutoUpdate = false; e.renderOrder = o; e.layers.enable(3); Estate.scene.add(e); } this.board();
  },
  inside(q) { const b = this.p?.box; return !!b && q.x > b[0] && q.x < b[1] && q.z > b[2] && q.z < b[3]; },
  get best() { return this.c.best().arena || 0; },
  board() { // what the big screen shows
    const s = this.on ? [num(this.pts), this.mul, Math.ceil(this.t)].join() : 'b' + this.best; if (s === this.was) return; this.was = s; const g = this.cv.getContext('2d'), W = 512, H = 180; g.fillStyle = '#05070b'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle'; g.direction = 'rtl';
    if (this.on) { g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `800 92px ${F}`; g.fillText(num(this.pts), W / 2 + 34, 76); g.textAlign = 'left'; g.fillStyle = this.mul > 1 ? '#ff7a45' : '#5b6270'; g.font = `800 58px ${F}`; g.direction = 'ltr'; g.fillText('x' + this.mul, 18, 80); g.fillStyle = '#1b2029'; g.fillRect(18, 146, W - 36, 16); g.fillStyle = this.t < 12 ? '#ff4b38' : '#38d67a'; g.fillRect(18, 146, (W - 36) * this.t / LEN, 16); }
    else { g.textAlign = 'center'; g.fillStyle = '#ff8a55'; g.font = `700 40px ${F}`; g.fillText(this.best ? 'أعلى رقم' : 'الساحة مفتوحة', W / 2, 46); g.fillStyle = '#fff'; g.font = `800 ${this.best ? 84 : 58}px ${F}`; g.fillText(this.best ? num(this.best) : 'ادخل وفحّط', W / 2, 118); } this.tx.needsUpdate = true;
  },
  start() { Object.assign(this, { on: 1, t: LEN, pts: 0, mul: 1, chain: 0, idle: 0, spin: 0, mood: .5 }); this.c.ui.toast('يلا! فرامل اليد وبنزين', 2.2); Audio.ui('go'); this.board(); },
  stop(quit) {
    if (!this.on) return; this.on = 0; this.c.ui.task(null); const p = Math.round(this.pts); if (quit) { this.mood = 0; this.board(); return; } const B = this.c.best(), rec = p > (B.arena || 0), m = MEDALS.find(q => p >= q[0]), cash = Math.round(Math.min(p * .08, 2000) + (m && rec ? m[2] : 0)); if (rec) B.arena = p; if (cash > 5) this.c.earn(cash, 'ساحة التفحيط'); this.mood = m ? 1.3 : .5; this.cool = 6; Audio.ui(m ? 'win' : 'check'); this.c.ui.toast(`${rec ? 'رقم جديد! ' : ''}${num(p)} نقطة${m ? '، ' + m[1] : ''}، وربحت ${num(cash)} ريال`, 4.2); this.c.save(); this.board();
  },
  // every step at the wheel; slip: angle between where the car points and where it goes
  drive(dt, me, slip, sp) {
    if (!this.on) return; if (!this.inside(me.p) && (this.out = (this.out || 0) + dt) > 4) { this.c.ui.toast('طلعت من الساحة', 2); this.stop(1); return; } if (this.inside(me.p)) this.out = 0; this.t -= dt; if (this.t <= 0) { this.t = 0; this.stop(); return; }
    const on = slip > .20 && slip < 1.9 && sp > 5 && me.onGround > 2; if (on) { this.idle = 0; this.chain += dt; const m = Math.min(6, 1 + Math.floor(this.chain / 2.4)); if (m > this.mul) { this.mul = m; Audio.ui('check'); this.c.ui.toast('×' + m, .8); } this.pts += slip * sp * dt * 9 * this.mul; this.spin += me.o.y * dt; if (Math.abs(this.spin) > 6.283) { this.spin = 0; const b = 250 * this.mul; this.pts += b; this.c.ui.toast('لفّة كاملة +' + b, 1.1); this.mood = Math.min(1.3, this.mood + .25); } this.mood = Math.min(1.2, this.mood + dt * (.10 + .05 * this.mul)); }
    else { this.idle += dt; if (this.idle > 1.3 && this.chain) { this.chain = 0; this.mul = 1; this.spin = 0; } this.mood = Math.max(.16, this.mood - dt * .16); }
    for (const h of me.hits) if (h.k > .16 && h.t !== 'ground' && this.chain) { this.chain = 0; this.mul = 1; this.spin = 0; this.mood *= .4; this.c.ui.toast('ضربت، راح المضاعف', 1.2); }
    if (++this.n % 6 === 0) this.c.ui.task('ساحة التفحيط', `${num(this.pts)}  ×${this.mul}  ·  ${Math.ceil(this.t)} ث`);
  },
  offer(me) { return !this.on && !me.s.bike && !me.s.boat && !me.s.beast && this.inside(me.p) && me.kmh < 25 ? { t: 'ابدأ التفحيط', go: () => this.start() } : null; },
  // once a frame: people on the stands, their noise, the screen
  tick(dt, who) {
    if (!this.p) return; const d = Math.hypot(this.p.mid[0] - who.p.x, this.p.mid[1] - who.p.z); if (!this.on) { this.cool = Math.max(0, (this.cool || 0) - dt); this.mood = damp(this.mood, this.cool > 0 ? this.mood : this.inside(who.p) ? .22 : .10, .8, dt); }
    if (d < 150 && !this.fans && Crowd.C) { const n = { low: 18, medium: 44, high: 84, ultra: 130 }[Q.name], L = [...this.p.crowd].sort(() => R() - .5).slice(0, n), names = Object.keys(Crowd.sets); this.fans = L.map(([a, b, y, f]) => { const [x, z] = this.p.P(a, b), q = Crowd.add(names[Math.floor(R() * names.length)], x, z, f, 'watch'); if (q) Object.assign(q, { y: this.p.y + y, yaw: this.p.way(f), ph: R(), h: .95 + R() * .08, watch: 'idle2', job: { fan: 1, yaw: f, auto: fan } }); return q; }).filter(Boolean); } else if (d > 210 && this.fans) { Crowd.peds = Crowd.peds.filter(q => !this.fans.includes(q)); this.fans = null; }
    if (d < 190) Audio.crowd(clamp(this.mood, 0, 1.2) * clamp(1.25 - d / 150) * (this.fans ? 1 : 0)); else if (this.loud) Audio.crowd(0); this.loud = d < 190; if (this.n2 = ((this.n2 || 0) + 1) % 14, !this.n2 && d < 140) this.board();
  },
};
// one of the crowd: claps at a good slide, jumps at a great one
const fan = q => { const m = Arena.mood; q.st = 'watch'; q.watch = m > .60 + q.ph * .35 ? 'cheer2' : m > .24 + q.ph * .35 ? 'clap' : q.ph < .5 ? 'sit' : 'idle2'; };
