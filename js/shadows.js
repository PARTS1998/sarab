// Sun shadows: up to three nested maps around the car, drawn side by side in one depth texture.
import { THREE, G, Q, renderer, thin } from './core.js';

const SPAN = [15, 62, 270], EVERY = [1, 2, 6];
export const Shadows = {
  scene: new THREE.Scene(), cells: [], many: [], fixed: new THREE.Group(),
  init() {
    const n = Q.casc, S = Q.shadow; this.n = n; this.S = S; const d = new THREE.DepthTexture(S * n, S, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; d.format = THREE.DepthFormat;
    this.rt = new THREE.WebGLRenderTarget(S * n, S, { depthTexture: d, depthBuffer: true, format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); G.tShadow.value = d; G.uShT.value.w = 1 / S;
    this.cams = SPAN.slice(0, n).map(r => new THREE.OrthographicCamera(-r, r, r, -r, 1, 1400)); if (n === 2) { this.span = [18, 110]; this.cams.forEach((c, i) => { const r = this.span[i]; c.left = -r; c.right = r; c.top = r; c.bottom = -r; }); } else this.span = SPAN; this.cams.forEach((c, i) => { c.updateProjectionMatrix(); c.layers.set(i); c.layers.enable(5); G.uShT.value.setComponent(i, this.span[i] * 2 / S * 1.15); });
    this.fr = 0; this.bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1); this.last = new THREE.Vector3(); renderer.setRenderTarget(this.rt); renderer.clearDepth();
  },
  // levels: which cascades an object is drawn into (0 near, 1 middle, 2 far)
  add(m, levels = [0, 1, 2]) { m.layers.disableAll(); for (const l of levels) m.layers.enable(l); m.matrixAutoUpdate = m.matrixAutoUpdate && !!m.userData.moves; m.updateMatrix(); this.scene.add(m); if (m.geometry.isInstancedBufferGeometry) this.many.push(m); return m; },
  // fixed things: cut into squares of the map, so each map only draws the squares its strip of light really touches
  still(m, levels = [0, 1, 2], size = 60) {
    const g = m.geometry, P = g.attributes.position.array, I = g.index.array, M = new Map(), one = I.length < 4500; for (let t = 0; t < I.length; t += 3) { const v = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], k = one ? 0 : Math.floor((P[v[0]] + P[v[1]] + P[v[2]]) / 3 / size) * 8192 + Math.floor((P[v[0] + 2] + P[v[1] + 2] + P[v[2] + 2]) / 3 / size); let o = M.get(k); if (!o) M.set(k, o = { i: [], a: [1e9, 1e9, 1e9], b: [-1e9, -1e9, -1e9] }); o.i.push(I[t], I[t + 1], I[t + 2]); for (const q of v) for (let j = 0; j < 3; j++) { const x = P[q + j]; if (x < o.a[j]) o.a[j] = x; if (x > o.b[j]) o.b[j] = x; } }
    for (const o of M.values()) { const h = new THREE.BufferGeometry(); h.setAttribute('position', g.attributes.position); h.setIndex(M.size === 1 ? g.index : new THREE.BufferAttribute(new I.constructor(o.i), 1)); const e = new THREE.Mesh(h, m.material); e.layers.disableAll(); for (const l of levels) e.layers.enable(l); e.frustumCulled = false; e.matrixAutoUpdate = false; if (!this.fixed.parent) { this.scene.add(this.fixed); this.fixed.updateMatrixWorld = () => { }; } this.fixed.add(e); thin(h); this.cells.push([e, ...[0, 1, 2].map(j => (o.a[j] + o.b[j]) / 2), ...[0, 1, 2].map(j => (o.b[j] - o.a[j]) / 2), levels]); } return this;
  },
  render(focus, dir, force) {
    const L = G.uSunDir.value, on = Math.max(G.uSunCol.value.x, G.uSunCol.value.y) > .002; G.uShadow.value.x = on ? 1 : 0; if (!on) return; const moved = L.distanceTo(this.last) > .02; if (moved) this.last.copy(L);
    const up = new THREE.Vector3(0, 1, 0); if (Math.abs(L.y) > .98) up.set(1, 0, 0); const off = this.many.filter(m => m.visible && !m.geometry.instanceCount); for (const m of off) m.visible = false; // nothing of this kind is near
    for (let i = 0; i < this.n; i++) {
      if (!force && !moved && (this.fr + i) % EVERY[i]) continue; const c = this.cams[i], r = this.span[i], t = new THREE.Vector3().copy(focus).addScaledVector(dir, r * (i ? .72 : .30));
      c.position.copy(t).addScaledVector(L, 700); c.up.copy(up); c.lookAt(t); c.updateMatrixWorld(); // snap to whole texels so edges do not crawl
      const e = c.matrixWorldInverse.clone().invert(); const v = t.clone().applyMatrix4(c.matrixWorldInverse), s = r * 2 / this.S; const dx = Math.round((focusLocal(c, i)[0]) / s) * s, dy = Math.round((focusLocal(c, i)[1]) / s) * s; const f = focusLocal(c, i); c.position.addScaledVector(new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), dx - f[0]).addScaledVector(new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1), dy - f[1]); c.updateMatrixWorld();
      { const m = c.matrixWorldInverse.elements; for (const q of this.cells) { if (!q[7].includes(i)) continue; const [e, x, y, z, a, b, d] = q; e.visible = Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) < r + Math.abs(m[0]) * a + Math.abs(m[4]) * b + Math.abs(m[8]) * d && Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) < r + Math.abs(m[1]) * a + Math.abs(m[5]) * b + Math.abs(m[9]) * d; } } this.rt.viewport.set(i * this.S, 0, this.S, this.S); this.rt.scissor.set(i * this.S, 0, this.S, this.S); this.rt.scissorTest = true; renderer.setRenderTarget(this.rt); renderer.clear(true, true, false); renderer.render(this.scene, c);
      G.uShM.value[i].multiplyMatrices(this.bias, new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    }
    for (const m of off) m.visible = true; this.fr++;
  },
};
// light-space coordinates of the camera position relative to the world origin
function focusLocal(c) { const m = c.matrixWorld.elements, p = c.position; return [p.x * m[0] + p.y * m[1] + p.z * m[2], p.x * m[4] + p.y * m[5] + p.z * m[6]]; }
