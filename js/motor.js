// The voice of every car. The loops are made by bake/sound from a model of that very engine (its cylinders, firing order, pipes and silencers);
// here they turn in step with each other, so the ear hears one engine whatever the revs and the foot do.
import { loadPNG, clamp, lerp, smooth, damp } from './core.js';

const cache = new Map(), LOUD = 2.6;
function voice(c, id) {
  if (cache.has(id)) { const v = cache.get(id); cache.delete(id); cache.set(id, v); return v; }
  const job = (async () => {
    const { data } = await loadPNG('e_' + id + '.png'), hl = new DataView(data.buffer).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + hl))), o = { ...H, L: [[], []], pops: [] }; let p = 4 + hl;
    for (const [l, r, n, k, s] of H.a) { const b = c.createBuffer(1, n, H.sr), f = b.getChannelData(0); let x = 0, y = 0, z = 0; for (let i = 0; i < n; i++) { const d = data[p + i] << 24 >> 24, v = k === 3 ? d + 3 * (x - y) + z : d + 2 * x - y; z = y; y = x; x = v; f[i] = v * s; } p += n; if (l < 2) o.L[l].push({ b, r }); else if (l === 2) o.start = b; else o.pops.push(b); } return o; })();
  cache.set(id, job); job.catch(() => cache.delete(id)); while (cache.size > 4) cache.delete(cache.keys().next().value); return job;
}
export const Motor = {
  id: null, now: null, ld: 0, rv: 0, open: 0, on: false, want: null,
  init(c, out, noise) {
    this.c = c; this.noise = noise; const f = (t, hz, q = .7, g = 0) => { const n = c.createBiquadFilter(); n.type = t; n.frequency.value = hz; n.Q.value = q; n.gain.value = g; return n; }, g = v => { const n = c.createGain(); n.gain.value = v; return n; };
    this.bus = g(1); this.lp = f('lowpass', 6000, .5); this.body = f('peaking', 105, .8, 0); this.air = f('highshelf', 1700, .7, 0); this.bus.connect(this.body); this.body.connect(this.air); this.air.connect(this.lp); this.lp.connect(out);
    // a little width: the road and the walls give the sound back, not the same left and right
    const n = Math.round(c.sampleRate * .07), ib = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ib.getChannelData(k); let s = 7 + k * 31, l = 0; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; l += (s / 1073741824 - 1 - l) * .22; d[i] = i < c.sampleRate * .004 ? 0 : l * Math.exp(-i / c.sampleRate * 52); } } const cv = c.createConvolver(); cv.normalize = true; cv.buffer = ib; const cg = g(.5); this.lp.connect(cv); cv.connect(cg); cg.connect(out);
    const nz = (hz, q) => { const s = c.createBufferSource(), b = f('bandpass', hz, q), v = g(0); s.buffer = noise; s.loop = true; s.connect(b); b.connect(v); v.connect(this.lp); s.start(); return { f: b.frequency, g: v.gain }; }; this.hiss = nz(1500, .9); this.spool = nz(3200, 9); this.jet = nz(620, .45); this.jet2 = nz(5200, .5); this.on = true; if (this.want) { const w = this.want; this.want = null; this.set(...w); }
  },
  async set(id, o = {}) {
    this.o = o; if (!this.on) { this.want = [id, o]; return; } if (this.id === id && this.now) return; this.id = id; if (!id) { this.stop(); return; } let v; try { v = await voice(this.c, id); } catch { return; } if (this.id !== id) return; this.stop(); const c = this.c, t0 = c.currentTime + .05, R = this.rv = v.idle; this.ld = 0;
    const mk = ({ b, r }, i) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; s.playbackRate.value = R / r; g.gain.value = 0; s.connect(g); g.connect(this.bus); s.start(t0); return { s, g, r, i }; }; this.now = { v, L: v.L.map(l => l.map(mk)) }; this.ig = null; this.fresh = 1;
  },
  async fx(c) { const { data } = await loadPNG('e_fx.png'), hl = new DataView(data.buffer).getUint32(0, true), [, , n, k, s] = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + hl))).a[0], b = c.createBuffer(1, n, 24000), f = b.getChannelData(0); let x = 0, y = 0, z = 0; for (let i = 0; i < n; i++) { const d = data[4 + hl + i] << 24 >> 24, v = k === 3 ? d + 3 * (x - y) + z : d + 2 * x - y; z = y; y = x; x = v; f[i] = v * s; } return b; },
  stop() { if (!this.now) return; const t = this.c.currentTime; for (const l of this.now.L) for (const e of l) { e.g.gain.cancelScheduledValues(t); e.g.gain.setTargetAtTime(0, t, .04); e.s.stop(t + .3); } if (this.ig) { this.ig.g.gain.setTargetAtTime(0, t, .05); this.ig = null; } this.now = null; },
  // key, starter, first beats
  ignite() { const v = this.now.v, c = this.c, t = c.currentTime, s = c.createBufferSource(), g = c.createGain(); if (!v.start) return; s.buffer = v.start; g.gain.value = this.o.ev ? .8 : 1; s.connect(g); g.connect(this.bus); s.start(t + .02); this.ig = { t, g, cr: v.cr }; },
  spit(k = 1, at = 0) { const v = this.now?.v; if (!v?.pops.length) return; const c = this.c, s = c.createBufferSource(), g = c.createGain(); s.buffer = v.pops[Math.floor(Math.random() * v.pops.length)]; s.playbackRate.value = .9 + Math.random() * .22; if (this.bang.length < 9) this.bang.push(c.currentTime + at); g.gain.value = k; s.connect(g); g.connect(this.bus); s.start(c.currentTime + at); },
  bang: [], due() { const t = this.c?.currentTime ?? 0; let n = 0; this.bang = this.bang.filter(q => q > t || (t - q < .3 && n++, false)); return n; }, // cracks from the pipes that are heard now
  // s: rpm, load 0..1, off, paused, cabin, boost, vol, nos
  update(dt, s) {
    const N = this.now; if (!N) return; const c = this.c, t = c.currentTime, set = (p, v, k = .05) => { if (Number.isFinite(v)) p.setTargetAtTime(v, t, k); }, v = N.v, ev = !!this.o.ev, live = !s.off && !s.paused;
    if (this.fresh ? live : live && this.was) { this.ignite(); this.fresh = 0; } if (!s.paused) this.was = s.off; const go = clamp(s.load);
    const rev = clamp(ev ? 900 + s.rpm * .356 : s.rpm, v.idle * .82, v.red * 1.04); this.rv = damp(this.rv, rev, 26, dt); const l0 = this.ld; this.ld = damp(this.ld, go, go > this.ld ? 13 : 9, dt); const ld = this.ld, x = Math.log(this.rv / v.idle) / Math.log(v.red / v.idle);
    let wake = 1; if (this.ig) { const q = t - this.ig.t, a = smooth(this.ig.cr + .35, this.ig.cr + 1.25, q + (go > .2 ? Math.max(0, q - this.ig.cr) * 1.2 : 0)); wake = a; set(this.ig.g.gain, (1 - a) * (this.o.ev ? .8 : 1), .04); if (a >= 1) this.ig = null; }
    // the ear gets used to a steady note: it steps back a little until something happens again
    const stir = Math.abs(go - l0) * 6 + Math.abs(rev - this.rv) / v.red * 9; this.calm = damp(this.calm ?? 0, clamp(1 - stir), stir > .5 ? 5 : .32, dt); const vol = live ? s.vol * LOUD * (this.o.gain || 1) * wake * (1 - .30 * this.calm * smooth(.25, .8, x)) * (1 + this.open * .07) : 0;
    for (let l = 0; l < 2; l++) { const E = N.L[l]; let i = 0; while (i < E.length - 2 && this.rv > E[i + 1].r) i++; const f = clamp(Math.log(this.rv / E[i].r) / Math.log(E[i + 1].r / E[i].r)), w = l ? ld : 1 - ld; for (const e of E) { const m = e.i === i ? 1 - f : e.i === i + 1 ? f : 0; set(e.g.gain, m * w * vol, .035); e.s.playbackRate.setTargetAtTime(this.rv / e.r, t, .02); } }
    set(this.lp.frequency, s.cabin ? 620 + 900 * ld + 500 * x : 4200 + 5200 * ld, .08); set(this.body.gain, s.cabin ? 5 : 0, .1); set(this.air.gain, this.open * 1.6 + ld * 1.5 - 1.5, .1);
    const b = live ? clamp(s.boost || 0) : 0; set(this.hiss.g, b * b * ld * .016 * s.vol, .06); set(this.hiss.f, 1100 + 1500 * b); set(this.spool.g, b * b * .010 * s.vol, .08); set(this.spool.f, 2100 + 2300 * b, .08); const nj = live ? clamp(s.nos || 0) : 0; set(this.jet.g, nj * .085 * s.vol, .05); set(this.jet.f, 480 + 420 * nj, .15); set(this.jet2.g, nj * .022 * s.vol, .05); if (b > .55 && l0 > .45 && go < .15 && t > (this.bt || 0)) { this.bt = t + 1; this.puff(b * s.vol); }
    if (live && v.pops.length && l0 > .5 && go < .2 && t > (this.pt || 0) && x > .52) { this.pt = t + 1.4; const n = 1 + Math.floor(Math.random() * (2 + this.open + x * 2)); for (let i = 0; i < n; i++) this.spit((.35 + Math.random() * .5) * s.vol * LOUD * .13 * (1 - i / (n + 2)), .10 + i * (.10 + Math.random() * .16)); }
  },
  puff(k) { const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = .8; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(1200, t + .26); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05 * k, t + .02); g.gain.exponentialRampToValueAtTime(.0005, t + .30); s.connect(f); f.connect(g); g.connect(this.lp); s.start(t, Math.random() * 2, .34); },
};
