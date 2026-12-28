// What comes out of the exhaust: cracks of fire when the foot lifts, the blue push of the bottle, and the ring that shows how full it is.
import { THREE, Q } from './core.js';
import { mat } from './glsl.js';
import { Fx } from './fx.js';
import { Motor } from './motor.js';

const R = Math.random, N = 4; let ring = -1, btn = null, st = null, m = null, k = 0, pop = 0;
// a flame that always shows its broad side: base at the pipe, along the car's own axis
function build(scene) {
  const g = new THREE.BufferGeometry(), p = [], I = []; for (let i = 0; i < N; i++) { for (const [u, v] of [[0, -1], [0, 1], [1, 1], [1, -1]]) p.push(u, v, i); I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(I); const u = { uP: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, uK: { value: 0 }, uX: { value: 1 } };
  m = new THREE.Mesh(g, mat({ name: 'nos', transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: u, vs: 'in vec3 position; uniform vec4 uP[4]; uniform float uK; out vec2 v; flat out float s; void main(){ int i=int(position.z+.5); vec4 q=uP[i]; vec3 b=(modelMatrix*vec4(q.xyz,1.)).xyz,ax=normalize(mat3(modelMatrix)*vec3(0.,0.,1.)),d=uCam-b,sd=normalize(cross(ax,d)); s=fract(q.x*7.3+3.); v=position.xy; float L=(.40+.14*sin(uTime*71.+s*40.)*sin(uTime*43.+s*11.))*(.35+.65*uK); vec3 p=b+ax*(position.x*L*1.15-.02)+sd*position.y*.085+normalize(d)*.03; gl_Position=q.w>.5&&uK>.02?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }', fs: 'in vec2 v; flat in float s; uniform float uK,uX; void main(){ float u=v.x,n=vn(vec2(u*7.-uTime*31.,s*19.+v.y*1.5)),w=mix(.52,.16,u)*(.85+.3*n); float a=exp(-pow(v.y/w,2.)*1.6)*smoothstep(1.,.25,u+(n-.5)*.35)*smoothstep(0.,.05,u); float d=.72+.5*(1.-u)*sin(u*42.-1.2); float c=pow(a,2.4)*d; vec3 e=vec3(.03,.13,1.)*a*1.5+vec3(.55,.80,1.)*c*2.1; o_=vec4(e*uK*uX,0.); }' })); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 86; m.visible = false; m.userData.u = u; scene.add(m);
}
export const Boost = {
  init(scene) { build(scene); },
  // me: the car's motion; model: what it looks like; rec.ex 0..2: how free the exhaust is
  tick(dt, me, model, rec, driving) {
    const nl = driving ? me.s.nos | 0 : 0, nb = driving ? me.nb || 0 : 0, bang = Motor.due(); btn ||= document.getElementById('nosb'); st ||= document.getElementById('stage').classList; if (st.contains('nosy') !== !!nl) st.toggle('nosy', !!nl); if (nl) { const v = Math.round((me.nq ?? 1) * 50); if (v !== ring) { ring = v; btn.style.setProperty('--q', v / 50); btn.classList.toggle('low', !!me.nlock); } }
    pop = Math.max(0, pop - dt); const on = nb > .03 && !!model.exits, P = driving && model.exits && (on || bang || pop) ? model.exits() : null; if (m) { m.visible = !!P?.length && on; if (m.visible) { k = nb * (.9 + R() * .15); m.matrix.copy(me.m); m.matrixWorld.copy(me.m); const u = m.userData.u; u.uK.value = k; u.uX.value = Fx.X || 1; for (let i = 0; i < N; i++) { const p = P[i]; if (p) u.uP.value[i].set(p[0], p[1], p[2], 1); else u.uP.value[i].w = 0; } } } if (!P?.length) return;
    const e = me.m.elements, bx = e[8], by = e[9], bz = e[10], T = p => [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]], v = me.v, open = Math.min(2, (rec.ex || 0) + ((rec.up?.t || 0) > 1 ? 1 : 0));
    if (on) for (const p of P) { const [x, y, z] = T(p); Fx.fires.push([x + bx * .06, y, z + bz * .06, .20, .10 * k, .26 * k, .95 * k]); }
    if (bang && open) for (const p of P) { if (P.length > 1 && R() < .25) continue; const [x, y, z] = T(p), n = (Q.name === 'low' ? 4 : 7) * (open > 1 ? 1.4 : 1), S = open > 1 ? 1 : .62; for (let i = 0; i < n; i++) { const s = 1 + R() * 6 * S; Fx.jet(x + bx * R() * .1, y, z + bz * R() * .1, v.x + bx * s + (R() - .5) * 1.2, v.y + by * s + (R() - .3), v.z + bz * s + (R() - .5) * 1.2, .05 * S + R() * .04, 1.3 * S, .06 + R() * .09 * S, 3.4, 0); } pop = .075; }
    if (pop && open) for (const p of P) { const [x, y, z] = T(p), q = pop / .075 * (open > 1 ? 1 : .6); Fx.fires.push([x + bx * .1, y, z + bz * .1, .36, 1.25 * q, .62 * q, .18 * q]); }
  },
};
