// Keeps the game smooth. It watches the gap between frames, the time the game's own code takes and, when the browser tells it, the
// time of the graphics chip. Too slow: fewer pixels are really drawn; when pixels are not the reason, fewer people, cars and mirror
// pictures (lite). The finished picture always keeps its full size, and a choice that turned out too heavy is left alone for a while.
import { gl, clamp } from './core.js';

const STEPS = [.50, .56, .62, .67, .72, .78, .85, .92, 1], mid = a => a.sort((x, y) => x - y)[a.length >> 1] || 0;
export const Pace = {
  i: 3, mode: 'auto', gpu: 0, js: 0, md: 0, lite: 0, cap: 8, good: 9, bad: 0, calm: 0, rest: 2,
  // old: where the last game on this phone had settled; cap: phones stop at .78, beyond that they only get hot
  init(rs, old, phone) {
    this.i = 0; STEPS.forEach((s, k) => { if (Math.abs(s - rs) < Math.abs(STEPS[this.i] - rs)) this.i = k; }); this.cap = phone ? 5 : 8; if (old) { this.i = clamp(old.i | 0, 0, this.cap); this.lite = clamp(old.l | 0, 0, 3); }
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.free = []; this.wait = []; this.ms = []; this.gap = []; this.code = []; this.n = 0; this.was = null; this.top = this.cap; this.until = this.pix = this.more = 0; this.back = 4e4; this.long = 6e4;
  },
  get rs() { return this.mode === 'max' ? 1 : this.mode === 'fast' ? .5 : STEPS[this.i]; },
  // share of the usual crowd and traffic
  get few() { return [1, .75, .55, .4][this.lite]; },
  // every sixth frame is timed. Only answers that are already here are read: asking for anything else would make the page wait for the chip
  begin() {
    this.t = performance.now(); if (!this.ext) return; while (this.wait.length && gl.getQueryParameter(this.wait[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.wait.shift(), t = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; if (t > .2 && t < 120) this.ms.push(t); this.free.push(q); }
    if (this.wait.length > 2 || this.n++ % 6) return; const q = this.free.pop() || gl.createQuery(); gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.open = q;
  },
  end() { if (this.open) { gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.wait.push(this.open); this.open = null; } this.code.push(performance.now() - this.t); },
  // one frame has passed; returns true when the drawing size should change
  tick(gap, now, idle) {
    this.gap.push(gap); if (this.gap.length < 60) return false; const s = this.gap.sort((a, b) => a - b), md = this.md = s[30], hi = s[50], g = this.ms.length > 5 ? mid(this.ms) : 0, js = this.js = mid(this.code); this.gap = []; this.ms = []; this.code = []; if (g) this.gpu = g;
    if (idle || this.mode !== 'auto') { this.was = null; this.calm = 0; return false; } if (this.rest > 0) { this.rest--; return false; }
    const i0 = this.i, cost = k => .25 + .75 * (STEPS[k] / STEPS[i0]) ** 2, slow = md > 19 || hi > 27, own = js > 12.5, w = this.was; this.was = null;
    if (w && (slow ? md > w.md * .95 && !(g && g < w.g * .92) : g > w.g * .92)) { this.i = w.i; this.pix = now + 6e4; if (slow) { this.lite = Math.min(3, this.lite + 1); this.more = now + this.long; } } // the last step down did not help: pixels were not the reason
    else if (now > this.pix && i0 > 0 && (g > 12.6 || (slow && !own && (!g || g > 10)))) { let k = i0 - 1; if (g) while (k > 0 && g * cost(k) > 9.8) k--; else if (this.good < i0) k = this.good; else if (md > 28) k = 0; if (this.good >= i0) this.good = 9; this.was = { i: i0, md, g }; this.i = k; this.top = i0 - 1; this.until = now + this.back; this.back = Math.min(this.back * 1.8, 9e5); this.calm = 0; }
    else if (slow) { this.calm = 0; if (++this.bad > 1 && this.lite < 3) { this.lite++; this.bad = 0; this.more = now + this.long; this.long = Math.min(this.long * 1.8, 9e5); } }
    else { this.bad = 0; if (g ? g > 8.6 : md > 17.8 || hi > 21) this.calm = 0; else if (++this.calm > 7) { this.calm = 0; this.good = i0; this.keep?.(i0, this.lite); if (this.lite) { if (now > this.more) { this.lite--; this.more = now + this.long; } } else if (i0 < (now > this.until ? this.cap : this.top) && (!g || g * cost(i0 + 1) < 8.8)) this.i++; } }
    if (this.i === i0) return false; this.rest = 1; return true;
  },
};
