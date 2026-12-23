// Keeps the game smooth: times the graphics chip when the browser allows it, otherwise the gap between frames,
// and decides how much of each frame is really drawn. The finished picture always keeps its full size.
import { gl, clamp } from './core.js';

const STEPS = [.50, .56, .62, .67, .72, .78, .85, .92, 1];
export const Pace = {
  i: 3, mode: 'auto', gpu: 0, md: 0, lite: 0, hold: 0, calm: 0, before: 0, down: false,
  init(rs) { this.i = 0; STEPS.forEach((s, k) => { if (Math.abs(s - rs) < Math.abs(STEPS[this.i] - rs)) this.i = k; }); this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.free = []; this.wait = []; this.ms = []; this.gap = []; this.n = 0; },
  get rs() { return this.mode === 'max' ? 1 : this.mode === 'fast' ? .5 : STEPS[this.i]; },
  begin() { if (!this.ext || this.wait.length > 4 || this.n++ % 2) return; const q = this.free.pop() || gl.createQuery(); gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.open = q; },
  end() {
    if (this.open) { gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.wait.push(this.open); this.open = null; }
    while (this.wait.length && gl.getQueryParameter(this.wait[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.wait.shift(); if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) { const t = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; if (t > .2 && t < 200) this.ms.push(t); } this.free.push(q); }
  },
  // one frame has passed; returns true when the drawing size should change
  tick(gap, now, idle) {
    this.gap.push(gap); if (this.gap.length < 45) return false; const s = this.gap.sort((a, b) => a - b), md = this.md = s[22], hi = s[38]; this.gap = []; const g = this.ms.length > 7 ? this.ms.sort((a, b) => a - b)[this.ms.length >> 1] : 0; this.ms = []; if (g) this.gpu = g; if (idle || this.mode !== 'auto') return false; const i0 = this.i, cost = k => .22 + .78 * (STEPS[k] / STEPS[i0]) ** 2;
    if (g) { // the chip's own time is known
      if (g > 13.4 || (md > 20 && g > 11.5)) { let k = i0; while (k > 0 && g * cost(k) > 11.6) k--; this.i = k; this.calm = 0; } else if (g < 9.6 && md < 21 && ++this.calm > 1 && i0 < STEPS.length - 1 && g * cost(i0 + 1) < 11.4) { this.i++; this.calm = 0; }
    } else if (now > this.hold) { // only the frame rhythm is known: try a smaller size, and go back if it did not help
      if (this.down && md > this.before * .94) { this.i = Math.min(STEPS.length - 1, this.from); this.hold = now + 25000; this.down = false; } else if (md > 21.5 || hi > 31) { this.calm = 0; if (i0 > 0) { this.from = this.down ? this.from : i0; this.before = md; this.down = true; this.i = Math.max(0, i0 - (md > 30 ? 2 : 1)); } } else { this.down = false; if (md < 17.8 && hi < 21) { if (++this.calm > 5 && i0 < STEPS.length - 1) { this.i++; this.calm = 0; } } }
    }
    return this.i !== i0;
  },
};
