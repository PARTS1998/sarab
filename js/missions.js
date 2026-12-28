// Things to do: timed runs with gates, drift stretches, speed cameras, and places to discover.
import { THREE, G, Q, clamp, smooth } from './core.js';
import { mat } from './glsl.js';
import { CITY, Roads, Mesh } from './roads.js';
import { Traffic } from './traffic.js';

const fmt = t => { const m = Math.floor(t / 60), s = t % 60; return (m ? m + ':' : '') + (m && s < 10 ? '0' : '') + s.toFixed(1); };
export { fmt };
const X = i => CITY.ox + i * 120, Z = j => CITY.oz + j * 120;
export const Missions = {
  best: {}, found: {}, list: [], cur: null, points: 0,
  init(scene) {
    const H = Roads.list[0], P = Roads.list[1], T = Roads.list[2], SR = Roads.list.find(r => r.id === 'sth'), CN = Roads.list.find(r => r.id === 'can'); const along = (r, a, b, st, w) => { const o = []; for (let s = a; a < b ? s <= b : s >= b; s += a < b ? st : -st) { const c = Roads.at(r, s), d = a < b ? 1 : -1; o.push({ x: c.x, y: c.y, z: c.z, dx: c.tx * d, dz: c.tz * d, w }); } return o; };
    const grid = L => L.slice(1).map((p, k) => { const a = L[k], dx = Math.sign(p[0] - a[0]), dz = Math.sign(p[1] - a[1]); return { x: X(p[0]), y: CITY.y, z: Z(p[1]), dx, dz, w: 8 }; }); const city = [[3, 1], [3, 3], [6, 3], [6, 5], [2, 5], [2, 8], [7, 8], [7, 6], [9, 6]];
    this.list = [
      { id: 'coast', type: 'race', n: 'طريق الساحل', d: 'من الجسر المعلّق لحد النفق. مستقيم طويل فوق البحر.', gates: along(H, 90, 2670, 430, 9), gold: 48, silver: 60, bronze: 80 },
      { id: 'climb', type: 'race', n: 'طلعة الجبل', d: 'منعطفات ضيقة لفوق، لحد المطل.', gates: along(P, 420, 4420, 400, 4.6), gold: 112, silver: 138, bronze: 180 },
      { id: 'streets', type: 'race', n: 'شوارع المدينة', d: 'لفّات حادة بين الأبراج.', gates: [{ x: X(3), y: 5, z: Z(1) - 0, dx: 0, dz: 1, w: 8 }, ...grid(city)], gold: 96, silver: 110, bronze: 140 },
      { id: 'dunes', type: 'race', n: 'مسار الكثبان', d: 'ترابي وسريع وفيه قفزات. الجيب أحسن خيار.', gates: along(T, 60, 2800, 340, 4), gold: 88, silver: 102, bronze: 135 },
      { id: 'desert', type: 'race', n: 'صحرا بلا حدود', d: 'أطول مستقيم باللعبة. اضغط بنزين.', gates: along(H, 6900, 12300, 900, 9), gold: 78, silver: 94, bronze: 125 },
      { id: 'south', type: 'race', n: 'طريق الجنوب', d: 'من طرف المدينة لحد السبخة، سريع ومفتوح.', gates: along(SR, 500, 6000, 550, 9), gold: 76, silver: 90, bronze: 120 },
      { id: 'canyon', type: 'race', n: 'وادي الصخور', d: 'ترابي بين حيطان الصخر، خفف قبل اللفات.', gates: along(CN, 60, 2980, 292, 4), gold: 100, silver: 116, bronze: 150 },
      { id: 'salt', type: 'race', n: 'سباق السبخة', d: 'أرض ملح مستوية، ما في شي بيوقفك.', gates: [0, 1, 2, 3, 4, 5].map(i => ({ x: 2010 + i * 276, y: 13, z: 3250 + (i % 2) * 32, dx: 1, dz: 0, w: 11 })), gold: 27, silver: 32, bronze: 42 },
      { id: 'drift1', type: 'drift', n: 'انجراف المنعطفات', d: 'اجمع أعلى نقاط انجراف قبل آخر المنعطفات.', a: 1450, b: 3150, r: 1, gold: 2600, silver: 1400, bronze: 600 },
      { id: 'drift2', type: 'drift', n: 'نزلة الوادي', d: 'انجراف نازل من المطل للوادي.', a: 4650, b: 6050, r: 1, gold: 2200, silver: 1200, bronze: 500 },
      ...[[H, 1250, 'رادار الساحل', 260, 220, 180], [H, 3150, 'رادار النفق', 270, 230, 190], [H, 8200, 'رادار الصحرا', 300, 260, 210], [P, 900, 'رادار السفح', 190, 160, 130], [SR, 3900, 'رادار الجنوب', 300, 260, 210]].map(([r, s, n, g, sv, b], k) => ({ id: 'cam' + k, type: 'cam', n, d: 'مرّ من تحت الرادار بأعلى سرعة عندك.', r, s, gold: g, silver: sv, bronze: b })),
    ];
    this.places = [['bridge', 'الجسر المعلّق', -1800, -110, 130], ['view', 'مطل الجبل', Roads.view[0], Roads.view[2], 60], ['oasis', 'الواحة', Roads.oasis[0], Roads.oasis[2], 130], ['light', 'المنارة', -2470, -505, 190], ['tower', 'برج سراب', X(4) + 60, Z(4) + 60, 95], ['mosque', 'الجامع الكبير', X(7) + 60, Z(2) + 60, 95], ['wheel', 'دولاب الكورنيش', -2214, 700, 70], ['tunnel', 'نفق الجبل', -1040, -2370, 240], ['dunes', 'بحر الرمال', 2120, 900, 200], ['dera', 'الديرة القديمة', 420, 3560, 170], ['salt', 'السبخة', 2700, 3270, 330], ['rocks', 'وادي الصخور', 3900, -60, 260]];
    for (const m of this.list) { const c = m.gates ? m.gates[0] : m.type === 'drift' ? Roads.at(Roads.list[m.r], m.a) : Roads.at(m.r, m.s); m.x = c.x; m.y = c.y; m.z = c.z; m.dx = c.dx ?? c.tx; m.dz = c.dz ?? c.tz; }
    // floating rings mark starts and the next gate
    const ring = new Mesh(), n = 40; for (const [r0, r1] of [[1, .955]]) { let p = null; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = [ring.v(c * r0, s * r0, 0, 0, 0, 1, 0, 0, 0, 0), ring.v(c * r1, s * r1, 0, 0, 0, 1, 1, 0, 0, 0)]; if (p) ring.q(p[0], q[0], q[1], p[1]); p = q; } } const g = ring.geo(); this.mk = (hot) => { const u = { uC: { value: new THREE.Vector3(...(hot ? [1, .35, .15] : [.75, .85, 1])) } }; const o = new THREE.Mesh(g, mat({ name: 'gate', transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: u, vs: 'in vec3 position; in vec4 uv; out float e; out vec3 vP; void main(){ e=uv.x; vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }', fs: 'in float e; in vec3 vP; uniform vec3 uC; void main(){ float L=max(lum(ambient(vec3(0,1,0)))+lum(uSunCol)*.4,.03); float d=distance(vP,uCam); o_=vec4(uC*L*(.42+.10*sin(uTime*3.))*smoothstep(2.,9.,d)*smoothstep(900.,300.,d),0.); }' })); o.frustumCulled = false; o.renderOrder = 87; scene.add(o); return o; }; this.gA = this.mk(1); this.gB = this.mk(0); this.gA.visible = this.gB.visible = false; this.marks = this.list.map(() => { const o = this.mk(0); o.scale.setScalar(3.2); return o; }); this.list.forEach((m, i) => { const o = this.marks[i]; o.position.set(m.x, m.y + 3.2, m.z); o.rotation.y = Math.atan2(m.dx, m.dz); });
  },
  // the rings have faded away at 900 m, so the far ones are not drawn at all
  show(on, p) { const all = on && !this.cur; for (const o of this.marks) o.visible = all && Math.abs(o.position.x - p.x) < 900 && Math.abs(o.position.z - p.z) < 900; if (on === this.shown) return; this.shown = on; if (!on) this.gA.visible = this.gB.visible = false; },
  place(o, g) { o.visible = true; const r = Math.max(5, g.w * .72); o.position.set(g.x, g.y + r * .72, g.z); o.scale.setScalar(r); o.rotation.y = Math.atan2(g.dx, g.dz); },
  medal(m, v) { const up = m.type !== 'race'; const ok = k => up ? v >= m[k] : v <= m[k]; return ok('gold') ? 'ذهبية' : ok('silver') ? 'فضية' : ok('bronze') ? 'برونزية' : ''; },
  start(m, ui, snd) { this.cur = { m, t: -3, i: 1, score: 0, last: 4 }; this.marks.forEach(o => o.visible = false); if (m.gates) { this.place(this.gA, m.gates[1]); if (m.gates[2]) this.place(this.gB, m.gates[2]); else this.gB.visible = false; } ui.task(m.n, ''); },
  stop(ui) { this.cur = null; Traffic.limit = 1; this.gA.visible = this.gB.visible = false; this.marks.forEach(o => o.visible = true); ui.task(null); ui.count(''); },
  save(m, v, ui, snd) { const up = m.type !== 'race', old = this.best[m.id], md = this.medal(m, v), rec = old === undefined || (up ? v > old : v < old); if (rec) this.best[m.id] = v; const pts = md === 'ذهبية' ? 3000 : md === 'فضية' ? 1800 : md ? 900 : 200; this.points += pts; ui.toast((md ? 'ميدالية ' + md + '!' : 'خلصت') + (rec && old !== undefined ? ' رقم جديد' : ''), 3.4); snd.ui(md ? 'win' : 'check'); this.onSave?.(); return md; },
  update(dt, car, ui, snd, st) { // returns true while the car must wait for the start signal
    const p = car.p, C = this.cur; if (!C) {
      let near = null; for (const m of this.list) { const d = Math.hypot(p.x - m.x, p.z - m.z); if (m.type === 'cam') { const w = m.r.w, a = (p.x - m.x) * m.dx + (p.z - m.z) * m.dz, lat = Math.abs(-(p.x - m.x) * m.dz + (p.z - m.z) * m.dx); if (m.pa !== undefined && m.pa * a <= 0 && Math.abs(a) < 12 && lat < w + 2 && car.kmh > 60) { ui.flash(); this.save(m, Math.round(car.kmh), ui, snd); ui.toast(Math.round(car.kmh) + ' كم/س' + (this.medal(m, car.kmh) ? '، ' + this.medal(m, car.kmh) : ''), 2.6); } m.pa = d < 60 ? a : undefined; } else if (d < 9) near = m; }
      if (near && car.kmh < 26) { if (this.near !== near) { this.near = near; ui.offer(near); } } else if (this.near) { this.near = null; ui.offer(null); }
      for (const [id, n, x, z, r] of this.places) if (!this.found[id] && Math.hypot(p.x - x, p.z - z) < r) { this.found[id] = 1; this.points += 500; const k = Object.keys(this.found).length; ui.toast(`اكتشفت ${n} (${k} من ${this.places.length})`, 3.4); snd.ui('find'); this.onSave?.(); } return false; }
    const m = C.m; C.t += dt; if (C.t < 0) { const k = Math.ceil(-C.t); if (k !== C.last) { C.last = k; ui.count(k); snd.ui('count'); } return true; } if (C.last) { C.last = 0; ui.count('انطلق'); snd.ui('go'); setTimeout(() => ui.count(''), 700); }
    if (m.type === 'race') { const g = m.gates[C.i], a = (p.x - g.x) * g.dx + (p.z - g.z) * g.dz, lat = Math.abs(-(p.x - g.x) * g.dz + (p.z - g.z) * g.dx); if (a > -1.5 && a < 16 && lat < g.w + 5) { C.i++; if (C.i >= m.gates.length) { const t = C.t; this.save(m, +t.toFixed(1), ui, snd); this.stop(ui); ui.toast(ui.last + '، ' + fmt(t), 4.5); return false; } snd.ui('check'); this.place(this.gA, m.gates[C.i]); if (m.gates[C.i + 1]) this.place(this.gB, m.gates[C.i + 1]); else this.gB.visible = false; } ui.task(m.n, `${fmt(C.t)}  ·  ${C.i} من ${m.gates.length - 1}`); }
    else { C.score += st.gain; const r = Roads.list[m.r], q = Roads.on(m.r, p.x, p.z), s = q ? r.s[q.i] : null; ui.task(m.n, Math.round(C.score) + ' نقطة'); if (s !== null && s > m.b) { this.save(m, Math.round(C.score), ui, snd); this.stop(ui); ui.toast(ui.last + '، ' + Math.round(C.score) + ' نقطة', 4.5); } else if (Math.hypot(p.x - m.x, p.z - m.z) > 1700) this.stop(ui); }
    return false; },
  target() { const C = this.cur; return C?.m.gates ? C.m.gates[C.i] : null; },
};
