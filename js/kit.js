// A small workshop for hand-made objects: walls, furniture, tools, signs. One builder, one material, and light for rooms.
import { THREE, G, Q, TAU, clamp, lerp, rng } from './core.js';
import { mat, depthMat } from './glsl.js';

export const K = { plain: 0, plaster: 1, concrete: 2, wood: 3, tile: 4, marble: 5, cloth: 6, art: 7, steel: 9, stone: 10, lamp: 11, tar: 8, leaf: 12, ribs: 13, mirror: 14, epoxy: 15 };
const enc = c => clamp(Math.sqrt(Math.max(c, 0))) * 255;
export class Kit {
  constructor() { this.P = []; this.N = []; this.C = []; this.M = []; this.U = []; this.I = []; this.n = 0; this.t = null; this.set(K.plain, [.5, .5, .5]); }
  // what the next surfaces are made of: kind, colour, roughness, metal, glow
  set(k, c, r = .8, m = 0, e = 0, ao = 1) { this.k = [k, clamp(r) * 255, clamp(m) * 255, clamp(e / 8) * 255]; this.c = [enc(c[0]), enc(c[1]), enc(c[2]), clamp(ao) * 255]; return this; }
  // everything after this is moved and turned: position, yaw
  move(x = 0, y = 0, z = 0, yaw = 0, s = 1) { this.t = [x, y, z, Math.cos(yaw), Math.sin(yaw), s]; return this; }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) { const t = this.t; if (t) { const [X, Y, Z, c, s, q] = t; [x, z] = [X + (x * c - z * s) * q, Z + (x * s + z * c) * q]; y = Y + y * q; [nx, nz] = [nx * c - nz * s, nx * s + nz * c]; } this.P.push(x, y, z); this.N.push(nx * 127, ny * 127, nz * 127, 0); this.C.push(...this.c); this.M.push(...this.k); this.U.push(u, w); return this.n++; }
  quad(a, b, c, d, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l); const i = [a, b, c, d].map((p, k) => this.v(...p, ...n, ...uv[k])); this.I.push(i[0], i[1], i[2], i[0], i[2], i[3]); return this; }
  // box from centre and full size; skip: letters of faces left out (x X y Y z Z = low/high side); uv in metres
  box(cx, cy, cz, w, h, d, o = {}) {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2, b = Math.min(o.b ?? 0, w * .49, h * .49, d * .49), s = o.skip || '', yw = o.yaw || 0, c = Math.cos(yw), q = Math.sin(yw), R = yw ? p => [cx + (p[0] - cx) * c - (p[2] - cz) * q, p[1], cz + (p[0] - cx) * q + (p[2] - cz) * c] : p => p;
    const f = (a, b2, c2, d2, u, v, k) => { if (s.includes(k)) return; this.quad(R(a), R(b2), R(c2), R(d2), o.uv || [[0, 0], [u, 0], [u, v], [0, v]]); };
    if (b <= 0) { f([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], w, h, 'Z'); f([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], w, h, 'z'); f([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], d, h, 'X'); f([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], d, h, 'x'); f([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], w, d, 'Y'); f([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], w, d, 'y'); return this; }
    // bevelled: six faces, twelve edges, eight corners sharing smooth normals along the bevel
    const S = [-1, 1], hx = w / 2 - b, hy = h / 2 - b, hz = d / 2 - b, k = .7071, pt = (i, j, l, a) => R([cx + i * (hx + (a === 0 ? b : 0)), cy + j * (hy + (a === 1 ? b : 0)), cz + l * (hz + (a === 2 ? b : 0))]); const nr = (x, y, z) => yw ? [x * c - z * q, y, x * q + z * c] : [x, y, z];
    const ids = {}; for (const i of S) for (const j of S) for (const l of S) for (let a = 0; a < 3; a++) { const p = pt(i, j, l, a), e = .28, m = [a === 0 ? i : i * e, a === 1 ? j : j * e, a === 2 ? l : l * e], L = Math.hypot(...m), n = nr(m[0] / L, m[1] / L, m[2] / L); ids[[i, j, l, a]] = this.v(...p, ...n, a === 0 ? l * hz + hz : i * hx + hx, a === 1 ? l * hz + hz : j * hy + hy); }
    const F = (A, B2, C, D) => { this.I.push(ids[A], ids[B2], ids[C], ids[A], ids[C], ids[D]); }; const g = (a, s2) => { const [p, q2] = [[1, 2], [2, 0], [0, 1]][a], at = (u, v) => { const r = [0, 0, 0]; r[a] = s2; r[p] = u; r[q2] = v; return [...r, a]; }; const A = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]; s2 > 0 ? F(...A) : F(A[0], A[3], A[2], A[1]); }; for (let a = 0; a < 3; a++) for (const s2 of S) g(a, s2);
    for (let a = 0; a < 3; a++) { const [p, q2] = [(a + 1) % 3, (a + 2) % 3]; for (const u of S) for (const v of S) { const at = (t, ax) => { const r = [0, 0, 0]; r[a] = t; r[p] = u; r[q2] = v; return [...r, ax]; }; const A = [at(-1, p), at(1, p), at(1, q2), at(-1, q2)]; u * v > 0 ? F(...A) : F(A[0], A[3], A[2], A[1]); } } for (const i of S) for (const j of S) for (const l of S) { const A = [[i, j, l, 0], [i, j, l, 1], [i, j, l, 2]]; const o3 = i * j * l > 0 ? [0, 1, 2] : [0, 2, 1]; this.I.push(ids[A[o3[0]]], ids[A[o3[1]]], ids[A[o3[2]]]); }
    return this;
  }
  // round bar from a to b; r2 for a cone; caps closed
  rod(a, b, r, seg = 10, r2 = r, cap = true) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1, t = d.map(q => q / L); let n = Math.abs(t[1]) > .9 ? [1, 0, 0] : [t[2], 0, -t[0]]; const l = Math.hypot(...n); n = n.map(q => q / l); const m = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]]; const ring = (p, R2, v) => Array.from({ length: seg + 1 }, (_, i) => { const w = i / seg * TAU, c = Math.cos(w), s = Math.sin(w), q = [0, 1, 2].map(k => n[k] * c + m[k] * s); return this.v(p[0] + q[0] * R2, p[1] + q[1] * R2, p[2] + q[2] * R2, ...q, i / seg * TAU * R2, v); }); const A = ring(a, r, 0), B2 = ring(b, r2, L); for (let i = 0; i < seg; i++) this.I.push(A[i], A[i + 1], B2[i + 1], A[i], B2[i + 1], B2[i]); if (cap) for (const [p, R2, s] of [[a, r, -1], [b, r2, 1]]) { const c0 = this.v(...p, t[0] * s, t[1] * s, t[2] * s), id = Array.from({ length: seg }, (_, i) => { const w = i / seg * TAU, c = Math.cos(w), q = Math.sin(w); return this.v(...[0, 1, 2].map(k => p[k] + (n[k] * c + m[k] * q) * R2), t[0] * s, t[1] * s, t[2] * s); }); for (let i = 0; i < seg; i++) s > 0 ? this.I.push(c0, id[i], id[(i + 1) % seg]) : this.I.push(c0, id[(i + 1) % seg], id[i]); } return this; }
  // turned shape around an upright axis: list of [radius, height]
  lathe(cx, cy, cz, prof, seg = 16) { let prev = null; for (let k = 0; k < prof.length; k++) { const p = prof[Math.max(0, k - 1)], q = prof[Math.min(prof.length - 1, k + 1)], dr = q[0] - p[0], dh = q[1] - p[1], l = Math.hypot(dr, dh) || 1, ring = Array.from({ length: seg + 1 }, (_, i) => { const a = i / seg * TAU, c = Math.cos(a), s = Math.sin(a); return this.v(cx + c * prof[k][0], cy + prof[k][1], cz + s * prof[k][0], c * dh / l, -dr / l, s * dh / l, a * .5, prof[k][1]); }); if (prev) for (let i = 0; i < seg; i++) this.I.push(prev[i], ring[i], ring[i + 1], prev[i], ring[i + 1], prev[i + 1]); prev = ring; } return this; }
  // smooth body through a row of rounded cross-sections: {c: centre, a: half width, b: half depth, u: width direction, v: depth direction}; e: 1 round .. .3 boxy
  loft(S, o = {}) { const n = o.seg || 14, e = o.e ?? .55, pw = v => Math.sign(v) * Math.pow(Math.abs(v), e), P = S.map(s => Array.from({ length: n }, (_, j) => { const t = (j + .5) / n * TAU, a = pw(Math.cos(t)) * s.a, b = pw(Math.sin(t)) * s.b, u = s.u || [1, 0, 0], v = s.v || [0, 0, 1]; return [0, 1, 2].map(k => s.c[k] + u[k] * a + v[k] * b); })), sb = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], ids = []; let flip = 0; let L = 0;
    P.forEach((R, i) => { L += i ? Math.hypot(...sb(S[i].c, S[i - 1].c)) : 0; ids.push(R.map((p, j) => { const T = sb(R[(j + 1) % n], R[(j + n - 1) % n]), D = sb(P[Math.min(i + 1, P.length - 1)][j], P[Math.max(i - 1, 0)][j]); let m = cr(T, D); const l = Math.hypot(...m) || 1; m = m.map(q => q / l); const out = m[0] * (p[0] - S[i].c[0]) + m[1] * (p[1] - S[i].c[1]) + m[2] * (p[2] - S[i].c[2]); if (out < 0) { m = m.map(q => -q); flip = 1; } return this.v(...p, ...m, j / n * (S[i].a + S[i].b) * 3, L); })); });
    for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < n; j++) { const a = ids[i][j], b = ids[i][(j + 1) % n], c = ids[i + 1][(j + 1) % n], d = ids[i + 1][j]; flip ? this.I.push(a, d, c, a, c, b) : this.I.push(a, b, c, a, c, d); }
    if (o.cap !== false) for (const [i, s] of [[0, -1], [P.length - 1, 1]]) { const q = i ? sb(S[i].c, S[i - 1].c) : sb(S[1].c, S[0].c), l = Math.hypot(...q) || 1, m = q.map(v => v / l * s), c = this.v(...S[i].c, ...m), r = P[i].map(p => this.v(...p, ...m)); for (let j = 0; j < n; j++) (s > 0) !== !!flip ? this.I.push(c, r[j], r[(j + 1) % n]) : this.I.push(c, r[(j + 1) % n], r[j]); } return this; }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.N), 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(new Uint8Array(this.C), 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(new Uint8Array(this.M), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.U), 2)); g.setIndex(this.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.I), 1) : new THREE.BufferAttribute(new Uint16Array(this.I), 1)); g.computeBoundingSphere(); return g; }
}

// ---------------------------------------------------------------- the material of all these things
const VS = 'in vec3 position; in vec4 normal,aC,aM; in vec2 uv; out vec3 vP,vN; out vec2 vU; out vec4 vC; flat out vec4 vM; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; vN=mat3(modelMatrix)*normal.xyz; vU=uv; vC=aC; vM=aM; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }';
const FS = /* glsl */`
in vec3 vP,vN; in vec2 vU; in vec4 vC; flat in vec4 vM; uniform sampler2DArray tDet,tDetN; uniform sampler2D tArt,tWear; uniform float uId; uniform vec4 uGlow;
void main(){
  if(dot(vec4(vP,1.),uClip)<0.) discard; int k=int(vM.x*255.+.5); vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 N0=N; vec3 alb=vC.rgb*vC.rgb; float r=vM.y,mt=vM.z,gl=vM.w*8.,sp=1.,ao=vC.a; vec3 em=alb*gl; vec3 an=abs(N); vec2 q=an.y>.6?vP.xz:an.x>an.z?vP.zy:vP.xy;
  float near=smoothstep(40.,8.,dist);
  if(k==1){ vec4 w=texture(tWear,q/3.1); vec2 n=texture(tDetN,vec3(q/1.9,5.)).xy-.5; alb*=mix(.93,1.05,w.g); N=normalize(N+(an.y>.6?vec3(n.x,0,n.y):an.x>an.z?vec3(0,n.y,n.x):vec3(n.x,n.y,0))*.35*near); sp=.6; }
  else if(k==2){ vec3 c=texture(tDet,vec3(q/2.6,5.)).rgb; alb*=c*3.0; vec2 n=texture(tDetN,vec3(q/2.6,5.)).xy-.5; N=normalize(N+(an.y>.6?vec3(n.x,0,n.y):an.x>an.z?vec3(0,n.y,n.x):vec3(n.x,n.y,0))*.6*near); }
  else if(k==3){ vec2 u=vU*vec2(1.,1.); float id=floor(u.y/.14); float g=vn(vec2(u.x*1.6+id*7.3,u.y*46.))*.6+vn(vec2(u.x*5.+id*3.1,u.y*150.))*.4; alb*=mix(.62,1.12,g)*mix(.88,1.08,h11(id+3.)); float s=abs(fract(u.y/.14)-.5); alb*=1.-.55*smoothstep(.47,.497,s)*near; r=mix(r,r+.15,g); }
  else if(k==4){ vec2 u=q/.60; vec2 f=abs(fract(u)-.5); float g=smoothstep(.4935,.485,max(f.x,f.y)); float h=h21(floor(u)); alb=mix(alb*.55,alb*mix(.94,1.04,h)*mix(.95,1.04,fbm2(q*2.3)),g); r=mix(.7,r,g); N=normalize(N+vec3(h-.5,0.,h21(floor(u)+9.)-.5)*.012); }
  else if(k==5){ float v=fbm2(q*1.1+fbm2(q*.9)*1.8); float l=pow(1.-abs(v*2.-1.),14.); alb=mix(alb,alb*.55,l*.7)*mix(.93,1.05,fbm2(q*4.)); }
  else if(k==6){ float w=sin(vU.x*900.)*sin(vU.y*900.); alb*=mix(1.,.90+.16*w,near*smoothstep(3.,1.,dist)); alb*=mix(.93,1.05,vn(vU*14.)); sp=.4; }
  else if(k==7){ vec4 t=texture(tArt,vU); alb*=t.rgb*t.rgb*1.05; em=alb*gl; }
  else if(k==8){ vec3 c=texture(tDet,vec3(q/1.7,4.)).rgb; vec4 w=texture(tWear,q/32.),w2=texture(tWear,q/187.+.37); alb*=c*mix(.80,1.25,w2.g)*mix(.86,1.16,w.g); vec2 n=texture(tDetN,vec3(q/1.7,4.)).xy-.5; N=normalize(N+vec3(n.x,0,n.y)*.8*near); }
  else if(k==9){ float b=vn(vec2(vU.x*4.,vU.y*260.)); r=clamp(r+(b-.5)*.12*near,.08,1.); alb*=mix(.92,1.05,b); }
  else if(k==10){ vec2 u=q/vec2(.62,.30); u.x+=.5*mod(floor(u.y),2.); vec2 id=floor(u),f=fract(u); float h=h21(id); vec2 e=min(f,1.-f)*vec2(.62,.30); float g=smoothstep(.004,.012,min(e.x,e.y)); vec3 c=texture(tDet,vec3(q/1.7+h,0.)).rgb; alb*=mix(.55,1.,g)*mix(.80,1.12,h)*(.65+2.0*c.g); vec2 n=texture(tDetN,vec3(q/1.7+h,0.)).xy-.5; N=normalize(N+(an.x>an.z?vec3(0,n.y,n.x):vec3(n.x,n.y,0))*1.1*near); }
  else if(k==11){ em=alb*max(gl,.05); }
  else if(k==12){ alb*=mix(.6,1.2,vn(vU*7.)); sp=.5; }
  else if(k==13){ float a=vU.y*38.; float s=sin(a); N=normalize(N+vec3(0.,s*.55*near,0.)); alb*=.85+.15*s; }
  else if(k==14){ vec3 R=reflect(-V,N); vec3 c=textureLod(tEnv,R,0.).rgb*.8*roomDim(vP); o_=vec4(applyFog(c+roomLight(vP,R)*.12,vP),uId); return; }
  else if(k==15){ float f=fbm2(q*.7); alb*=mix(.85,1.1,f); r=mix(r,r+.18,f); }
  float s=sunVis(vP+N0*.02,N0); float dim=roomDim(vP); vec3 c=lit(vP,N,V,alb,r,mt,ao*dim,s,sp); vec3 rl=roomLight(vP,N); vec3 F0=mix(vec3(.04),alb,mt); c+=(alb*(1.-mt)+F0*.5)*rl*ao;
  if(r<.35&&dim<.99) c+=roomShine(vP,reflect(-V,N),r)*(F0+(1.-F0)*pow(1.-sat(dot(N,V)),5.)*.5);
  c+=em*uGlow.x; o_=vec4(applyFog(c,vP),uId);
}`;
const u = v => ({ value: v });
export const blankArt = () => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return u(t); };
export const thingMat = (o = {}) => mat({ name: 'thing', vs: VS, fs: FS, side: THREE.DoubleSide, uniforms: { tArt: o.art || blankArt(), uId: u(o.id ?? 1), uGlow: o.glow || u(new THREE.Vector4(1, 0, 0, 0)) } });
export const thingDepth = () => depthMat('in vec3 position; void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }');
// clear panes: shop windows, showcases
export const paneMat = () => mat({ name: 'pane', transparent: true, premult: true, side: THREE.DoubleSide, vs: VS, fs: 'in vec3 vP,vN; in vec2 vU; in vec4 vC; flat in vec4 vM; void main(){ if(dot(vec4(vP,1.),uClip)<0.) discard; vec3 V=normalize(uCam-vP),N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 R=reflect(-V,N); float f=.05+.95*pow(1.-sat(dot(N,V)),5.); vec3 H=normalize(V+uSunDir); vec3 c=(R.y>0.?skyAt(R):skyLow(R))*f*roomDim(vP+N*.4)+uSunCol*sunVis(vP,N)*min(pow(sat(dot(N,H)),3000.)*60.,60.)*f; float a=mix(vC.a*.18,1.,f*.6); o_=vec4(applyFog(c,vP)*1.,a); }' });

// ---------------------------------------------------------------- light inside rooms: the four nearest rooms are known to every material
export const Rooms = {
  list: [], // {x,y,z,hx,hy,hz, open:[dx,dz] towards the street, col:[r,g,b], on}
  add(r) { r.hy ??= 1.6; this.list.push(r); return r; },
  update(p, x = 1) { const L = this.list; for (const r of L) r.d = Math.max(Math.abs(p.x - r.x) - r.hx, Math.abs(p.z - r.z) - r.hz, 0); const n = L.filter(r => r.d < 70).sort((a, b) => a.d - b.d).slice(0, 4), A = G.uRoomA.value, B2 = G.uRoomB.value, C = G.uRoomC.value; G.uRoomN.value = n.length; n.forEach((r, i) => { A[i].set(r.x, r.y, r.z, r.open?.[0] ?? 0); B2[i].set(r.hx, r.hy, r.hz, r.open?.[1] ?? 0); const s = r.out ? x * G.uNight.value : x; C[i].set(r.col[0] * s, r.col[1] * s, r.col[2] * s, r.out || 0); }); for (let i = n.length; i < 4; i++) C[i].w = 0; },
  inside(p) { return this.list.find(r => Math.abs(p.x - r.x) < r.hx && Math.abs(p.z - r.z) < r.hz && Math.abs(p.y - r.y) < r.hy + 1); },
};
