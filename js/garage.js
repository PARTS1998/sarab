// Which cars belong to the player, what a new one costs, the showroom that sells them, and the drive before buying.
import { THREE, Q, clamp } from './core.js';
import { SPECS } from './physics.js';
import { PAINTS } from './car.js';
import { Kit, K } from './kit.js';
import { CITY } from './roads.js';
import { Estate, Art, pic, fur, shop, man, TOP, F } from './estate.js';
import { Town } from './town.js';
import { Shop } from './shop.js';
import { Audio } from './audio.js';

const $ = id => document.getElementById(id), num = n => Math.round(n).toLocaleString('en-US'), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
// those that have a name of their own in the save; any second one of a kind gets a number
export const STD = ['saloon', 'e30', 'patrol', 'coupe', 'sport', 'super', 'muscle', 'rear', 'exec', 'jeep', 'ev', 'limo', 'city'];
export const NEW = { city: 22000, pickup: 38000, saloon: 45000, classic: 56000, e30: 65000, rear: 70000, muscle: 85000, jeep: 90000, sport: 95000, exec: 110000, ev: 120000, coupe: 150000, patrol: 160000, limo: 180000, super: 320000 };
const DRIVE = { awd: 'دفع رباعي', fwd: 'دفع أمامي', rwd: 'دفع خلفي' };
export const Garage = {
  c: null, trial: null,
  init(c) { this.c = c; },
  own(id) { const S = this.c.S, r = S.cars[id]; return !!S.mine[id] || (!!r && !r.temp && !r.sale && !STD.includes(id) && id !== 'taxi'); },
  kind(id) { return this.c.S.cars[id]?.k || id; },
  // his cars, the first one first; two wheels, boats and camels live elsewhere
  mine() { const S = this.c.S; return [...STD.filter(k => S.mine[k]), ...Object.keys(S.cars).filter(id => !STD.includes(id) && this.own(id) && NEW[S.cars[id].k])]; },
  has(k) { return this.mine().some(id => this.kind(id) === k); },
  // what the first menu turns through: his own, then what he could still buy, cheapest first
  list() { return [...this.mine(), ...Object.keys(NEW).filter(k => !this.has(k)).map(k => '~' + k)]; },
  line(k, s = SPECS[k]) { return `${num(s.power / 735.5)} حصان · ${num(s.top)} كم/س · ${s.split > .8 ? DRIVE.fwd : DRIVE[s.drive] || DRIVE.rwd}`; },
  // the papers: a new record under his name
  add(k, pi, col) { const S = this.c.S, id = STD.includes(k) && !S.mine[k] ? k : 'n' + Date.now().toString(36); S.cars[id] = { k, pi: pi ?? 0, ...(col ? { col } : {}), hp: 1, fuel: 1, dents: [], crk: [0, 0, 0, 0], paid: NEW[k] }; if (STD.includes(k)) S.mine[id] = 1; S.bought = (S.bought || 0) + 1; return id; },
  buy(k, pi, col) { if (!this.c.pay(NEW[k])) return null; const id = this.add(k, pi, col); this.c.save(); Audio.ui('go'); return id; },
  // two minutes on the road
  tick(dt) { const T = this.trial; if (!T) return; T.t -= dt; const s = Math.max(0, Math.ceil(T.t)); if (s !== T.s) { T.s = s; $('trialt').textContent = `تجربة ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; } if (T.t <= 0) this.c.endTrial(0); },
  pill(T) { $('trial').hidden = !T; if (T) $('trialb').textContent = 'اشتريها بـ ' + num(NEW[T.k]); },
};

// ---------------------------------------------------------------- the building: glass front, a turntable, two cars beside it
const west = -Math.PI / 2, W = 30, D = 18, SPOT = [[0, 8.6, .55], [-9.6, 7.6, .62], [9.4, 7.2, -.62]], SHOW = [null, 'super', 'coupe'];
function build(x, z) {
  const p = shop('dealer', x, z, west, W, D, { name: 'سراب موتورز', sub: 'سيارات جديدة، وتجربة قبل ما تشتري', sign: [[.016, .017, .020], '#08090b', '#ffffff', '#ff8a55'], wall: [.115, .120, .130], back: [.050, .053, .060], floor: [K.marble, [.72, .72, .71], .06], skin: [.13, .135, .145], trim: [.035, .035, .04], stone: [.085, .087, .095], light: [3.0, 2.95, 2.85], sw: 8.2 }), k = p.in, C = 3.45; p.mid = p.P(0, 8.6); p.lot = [];
  k.set(K.plaster, [.045, .047, .053], .9).box(0, C - .006, D / 2, W - .4, .02, D - .4, { skip: 'Y' }); // a dark ceiling, so the light panels read
  for (const [i, [a, b, y]] of SPOT.entries()) {
    const R = i ? 2.75 : 2.95, h = i ? .05 : .13; k.set(K.plain, i ? [.60, .60, .60] : [.020, .021, .024], i ? .25 : .10).lathe(a, .06, b, [[R, 0], [R, h - .02], [R - .03, h], [0, h]], 56); k.set(K.lamp, [1, .52, .20], .5, 0, i ? .9 : 1.8).lathe(a, .062, b, [[R + .035, 0], [R + .035, .022], [R, .022]], 56); p.floor(a, b, 4.3, 4.3, .06 + h); p.lot.push({ at: p.P(a, b), yaw: p.way(y), a, b });
    // a frame of light over the car
    const L = i ? 4.6 : 5.6, V = i ? 2.0 : 2.5; k.set(K.lamp, [1, .975, .94], .5, 0, 2.3); for (const s of [-1, 1]) { k.box(a, C - .05, b + s * V / 2, L, .05, .16, { b: .02 }); k.box(a + s * (L / 2 - .08), C - .05, b, .16, .05, V - .16, { b: .02 }); } k.set(K.plain, [.02, .02, .022], .5).box(a, C - .025, b, L + .1, .03, V + .1);
  }
  // back wall: the name in light, slim bars either side
  const big = Art.put('dealerwall', 640, 150, (c, w, h) => { c.fillStyle = '#0b0c0f'; c.fillRect(0, 0, w, h); c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl'; c.font = `800 104px ${F}`; c.shadowColor = '#ff7a3a'; c.shadowBlur = 26; c.fillStyle = '#ffd9c2'; c.fillText('سراب', w / 2, h / 2 + 2); c.shadowBlur = 9; c.fillText('سراب', w / 2, h / 2 + 2); }); pic(k, 0, 1.95, D - .185, 7.2, 1.69, 'z-', big, 1.5);
  k.set(K.lamp, [1, .56, .24], .5, 0, 1.4); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) k.box(s * (5.2 + i * 1.25), 1.7, D - .19, .035, 2.7 - i * .16, .02); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.set(K.lamp, [1, .975, .94], .5, 0, 1.1).box(s * (W / 2 - .19), 1.75, 2.6 + i * 4.2, .02, .03, 3.4);
  // desk, waiting corner, plants
  fur.counter(p, 10.6, 14.4, 3.8, .85, [.030, .031, .035], { top: [.10, .10, .105] }); k.set(K.lamp, [1, .56, .24], .5, 0, 1.2).box(10.6, .16, 13.96, 3.7, .03, .02); k.set(K.plain, [.012, .012, .014], .12).box(9.7, 1.30, 14.4, .56, .34, .025, { yaw: -.15 }).box(9.7, 1.08, 14.4, .18, .06, .14); man(p, 10.6, 15.6, 0, 'suit', [0, 0, 0, 0]); man(p, 3.6, 3.1, -.5, 'suit', [.16, .165, .18, .62]);
  fur.sofa(p, -11.2, 15.9, 3.2, 0, [.060, .058, .056]); fur.sofa(p, -8.0, 14.2, 2.0, Math.PI / 2, [.060, .058, .056]); fur.table(p, -11.0, 14.2, .55, .40); fur.dallah(k, -11.0, .40, 14.2); k.set(K.cloth, [.17, .165, .16], .98).box(-10.6, .066, 14.4, 5.4, .012, 3.4); for (const [a, b] of [[-14.2, 16.9], [14.2, 16.9], [-14.2, 1.1], [14.2, 1.1]]) fur.plant(k, a, b, 1.7);
  // price stands
  for (const [i, t] of [[1, 'super'], [2, 'coupe']]) { const [a, b] = SPOT[i], X = a + (i === 1 ? 3.3 : -3.3), Z = b - 2.6, art = Art.put('dl:' + t, 200, 250, (c, w, h) => { c.fillStyle = '#101216'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff8a55'; c.fillRect(0, 0, w, 6); c.textAlign = 'center'; c.direction = 'rtl'; c.fillStyle = '#fff'; c.font = `800 44px ${F}`; c.fillText(SPECS[t].n, w / 2, 76); c.font = `500 20px ${F}`; c.fillStyle = '#b9bcc4'; c.fillText(num(SPECS[t].power / 735.5) + ' حصان', w / 2, 116); c.fillText(num(SPECS[t].top) + ' كم/س', w / 2, 144); c.font = `800 34px ${F}`; c.fillStyle = '#ffb48a'; c.fillText(num(NEW[t]), w / 2, 200); c.font = `500 18px ${F}`; c.fillText('ريال', w / 2, 228); }); k.set(K.steel, [.05, .05, .055], .4, .6).rod([X, .06, Z], [X, 1.0, Z], .022, 10).lathe(X, .06, Z, [[.17, 0], [.17, .015], [0, .02]], 24); k.set(K.plain, [.02, .02, .022], .4).box(X, 1.22, Z + .012, .44, .55, .02); pic(k, X, 1.22, Z, .40, .50, 'z-', art, .55); p.solid(X, Z, .3, .3, 0, 1.4); }
  p.out.set(K.concrete, [.42, .42, .42], .95).box(0, 4.56, D / 2, W + .3, .22, D + .3); const go = () => Estate.open('new', p); p.spot(10.6, 13.2, 2.0, 'شوف السيارات الجديدة', go); p.spot(3.6, 4.4, 1.9, 'شوف السيارات الجديدة', go); return p;
}
Object.assign(Estate.blocks, { '4,1': 'dealer' });
Estate.plans.dealer = (City, C, x, z, y, Rn) => { City.over(C, x + 18.3, z + 52, 18, 30.2, y + 4.7, 4, 1, Rn); City.block(C, x + 25, z + 18, 36, 32, y, 26, Rn, true); City.block(C, x + 25, z + 86, 36, 32, y, 34, Rn, true); City.block(C, x + 77, z + 27, 40, 42, y, 40, Rn, true); City.block(C, x + 77, z + 77, 40, 42, y, 30, Rn, true); };
Estate.more.push(() => { build(CITY.ox + 4 * 120 + 17, CITY.oz + 120 + 60); });

// ---------------------------------------------------------------- the cars standing in it, and the salesman's list
const rec = (k, pi) => ({ k, pi, hp: 1, fuel: 1, dents: [], crk: [0, 0, 0, 0], sale: 1, fresh: 1 });
export const Dealer = {
  near: 0, busy: 0, rides: [], view: null, sel: 'sport', pi: null, tk: 0,
  get place() { return Town.by('dealer'); },
  tick(p) { const P = this.place, d = Math.hypot(P.mid[0] - p.x, P.mid[1] - p.z), c = Garage.c; if (d < 95 && !this.near) { this.near = 1; this.fill(); } else if (d > 170 && this.near && Shop.on !== 'new') { this.near = 0; for (const r of this.rides) if (r && c.alive(r)) c.drop(r); this.rides = []; } },
  async fill() { if (this.busy) return; this.busy = 1; const c = Garage.c, n = { low: 1, medium: 2 }[Q.name] || 3; try { for (let i = 0; i < n && this.near; i++) { const r = this.rides[i]; if (r && c.alive(r)) continue; await this.put(i, i ? SHOW[i] : this.sel); await new Promise(q => setTimeout(q, 60)); } } catch { } this.busy = 0; },
  async put(i, k, pi) { const c = Garage.c, t = i ? 0 : ++this.tk; await c.load(k); if ((!i && t !== this.tk) || !this.near) return null; const s = this.place.lot[i], o = this.rides[i]; if (o && c.alive(o)) c.drop(o); return this.rides[i] = c.show('new' + i, rec(k, pi ?? c.paint(k)), s.at[0], s.at[1], s.yaw); },
  look(i) { const s = this.place.lot[i]; this.view = { x: s.at[0], z: s.at[1], y: this.place.y + .1, yaw: s.yaw }; },
};
Object.assign(Shop, {
  ui_new() {
    const c = Garage.c, S = this.ctx.S, L = $('stlist'), y = L.scrollTop, D0 = Dealer; this.title('سراب موتورز'); D0.look(0); if (D0.want && NEW[D0.want]) { D0.sel = D0.want; D0.want = null; D0.put(0, D0.sel, D0.pi); } const k = D0.sel, pi = D0.pi ?? c.paint(k), g = v => Math.round(255 * Math.pow(clamp(v * 1.5 + .02), 1 / 2.2)), re = () => { if (Shop.on === 'new') this.ui_new(); };
    L.replaceChildren(this.chips('اللون', PAINTS.map((p, i) => [i, p.n, `rgb(${p.c.map(g)})`]), pi, v => { D0.pi = v; const r = D0.rides[0]; if (r) { r.rec.pi = v; c.dress(r); } re(); }), ...Object.keys(NEW).map(q => this.row({ n: SPECS[q].n + (Garage.has(q) ? ' · عندك' : ''), d: `${Garage.line(q)}. ${num(NEW[q])} ريال`, on: q === k, see: () => { if (D0.sel === q) return; D0.sel = q; D0.pi = null; Audio.ui('tap'); re(); D0.put(0, q).then(re, () => c.ui.toast('ما قدرنا نجيب السيارة، جرّب مرة ثانية', 2)); } }))); L.scrollTop = y;
    const b = el('button', 'main', 'اشتريها بـ ' + num(NEW[k])), t = el('button', 'ghost', 'جرّبها'); b.onclick = () => { const id = Garage.buy(k, pi); if (!id) return; this.close(); c.deliver(id); }; t.onclick = () => { this.close(); c.tryIt(k, pi, 'dealer'); }; $('stfoot').replaceChildren(b, t);
  },
});
