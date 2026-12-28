// People: skinned bodies with real clothes, blended movements, reaching arms, and a crowd drawn from one table of poses.
import { THREE, G, Q, TAU, clamp, lerp, loadPNG, loadBitmap, texArray, renderer } from './core.js';
import { mat, depthMat } from './glsl.js';

const NB = 53, B = {}; // bone numbers by name
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// ---------------------------------------------------------------- files
async function open(n) { const { data } = await loadPNG(n), hl = new DataView(data.buffer).getUint32(0, true); return { H: JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + hl))), at: (T, o, c) => new T(data.buffer.slice(4 + hl + o, 4 + hl + o + c * T.BYTES_PER_ELEMENT)) }; }
let clips = null; const packs = {};
export async function loadClips() {
  if (clips) return clips; const { H, at } = await open('anims.png'); clips = {};
  for (const [k, c] of Object.entries(H.clips)) { const n = c.n * NB * 4, b = at(Uint8Array, c.q, n * 2), q = new Float32Array(n); for (let j = 0; j < NB * 4; j++) { let a = 0; for (let f = 0; f < c.n; f++) { const i = j * c.n + f, z = b[i] | b[n + i] << 8; a += z & 1 ? -((z + 1) >> 1) : z >> 1; a = a << 16 >> 16; q[f * NB * 4 + j] = a / 32767; } } clips[k] = { n: c.n, T: c.T, loop: c.loop, v: c.v[2], q, r: at(Float32Array, c.r, c.n * 3) }; } return clips;
}
export function loadOutfit(n, me = 0) { // me: the player's own head on the same clothes
  const id = me ? n + '*' : n; return packs[id] ||= (async () => {
    const [{ H, at }, img, nrm, hc, hn] = await Promise.all([open((me ? 'me_' : 'p_') + n + '.png'), loadBitmap('t_' + n + '.webp'), loadBitmap('t_' + n + '_n.webp'), me ? loadBitmap('me.webp') : 0, me ? loadBitmap('me_n.webp') : 0]); const nv = H.nv, col = (T, o, k) => { const a = at(T, o, nv * k), r = new T(nv * k); for (let i = 0; i < nv; i++) for (let q = 0; q < k; q++) r[i * k + q] = a[q * nv + i]; return r; };
    const p = col(Int16Array, H.p, 3), P = new Float32Array(nv * 3), o = col(Int8Array, H.n, 2), N = new Int8Array(nv * 4); for (let i = 0; i < nv * 3; i++) P[i] = p[i] / 16000; for (let i = 0; i < nv; i++) { let x = o[i * 2] / 127, y = o[i * 2 + 1] / 127; const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = 127 / Math.hypot(x, y, z); N[i * 4] = x * l; N[i * 4 + 1] = y * l; N[i * 4 + 2] = z * l; }
    const attr = { position: new THREE.BufferAttribute(P, 3), normal: new THREE.BufferAttribute(N, 4, true), uv: new THREE.BufferAttribute(col(Uint16Array, H.u, 2), 2, true), sI: new THREE.BufferAttribute(col(Uint8Array, H.j, 4), 4), sW: new THREE.BufferAttribute(col(Uint8Array, H.w, 4), 4, true), mid: new THREE.BufferAttribute(at(Uint8Array, H.m, nv), 1) }, idx = H.lods.map(([o, c]) => new THREE.BufferAttribute(at(Uint16Array, o, c), 1));
    H.bones.forEach((b, i) => { B[b] = i; }); const cut = async b => { const s = b.width, k = Math.round(b.height / s), l = await Promise.all([0, 1, 2].map(i => createImageBitmap(b, 0, Math.min(i, k - 1) * s, s, s, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))); return l; };
    const [c3, n3] = await Promise.all([cut(img), cut(nrm)]); if (me) { if (n === 'jacket') { c3[2] = c3[1]; n3[2] = n3[1]; } c3[1] = hc; n3[1] = hn; } return { n, me, attr, idx, par: H.par, pos: new Float32Array(H.pos.flat()), bq: new Float32Array(H.bq.flat()), inv: at(Float32Array, H.inv, NB * 12), tex: { value: texArray(c3, false, 4) }, nrm: { value: texArray(n3, false, 2) } };
  })().catch(e => { delete packs[id]; throw e; });
}

// ---------------------------------------------------------------- drawing
const SKIN = 'vec4 r0=vec4(0),r1=vec4(0),r2=vec4(0); for(int i=0;i<WN;i++){ float w=sW[i]; if(w<.002) continue; int j=int(sI[i]+.5)*3; ';
// loose cloth: the scarf below the chin and the hem of the thobe trail behind and flutter. uSway: lag to the left, lag to the front, flutter, how far the hem may move
const CLOTH = `
#if ROBE==1
 { float k=mid>1.5?smoothstep(1.62,1.26,position.y)*(position.z>.0?.35:1.):0.; if(mid<.5){ float f=0.; for(int i=0;i<WN;i++){ int b=int(sI[i]+.5); if(b==FA||b==FB||b==FC||b==FD) f+=sW[i]; } k=smoothstep(.60,.10,position.y)*(1.-smoothstep(.0,.25,f))*uSway.w; }
   if(k>.001){ q.xz+=uSway.xy*k; q.y+=length(uSway.xy)*k*k*.35; q+=vec3(sin(uTime*7.3+position.y*11.+position.x*7.),.35*sin(uTime*9.1+position.x*13.),cos(uTime*6.1+position.y*9.+position.z*8.))*uSway.z*k; } }
#endif
`;
const VS = `in vec3 position; in vec4 normal,sI,sW; in vec2 uv; in float mid; uniform sampler2D tBone; uniform vec4 uSway; out vec3 vP,vN; out vec2 vU; flat out float vI; flat out vec4 vT; void main(){ ${SKIN} r0+=texelFetch(tBone,ivec2(j,0),0)*w; r1+=texelFetch(tBone,ivec2(j+1,0),0)*w; r2+=texelFetch(tBone,ivec2(j+2,0),0)*w; } vec4 p=vec4(position,1.); vec3 q=vec3(dot(r0,p),dot(r1,p),dot(r2,p)); ${CLOTH} vP=(modelMatrix*vec4(q,1.)).xyz; vN=mat3(modelMatrix)*vec3(dot(r0.xyz,normal.xyz),dot(r1.xyz,normal.xyz),dot(r2.xyz,normal.xyz)); vU=uv; vI=mid; vT=vec4(0); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const CROWD_POSE = `${SKIN} r0+=mix(texelFetch(tBone,ivec2(j,a),0),texelFetch(tBone,ivec2(j,b),0),k)*w; r1+=mix(texelFetch(tBone,ivec2(j+1,a),0),texelFetch(tBone,ivec2(j+1,b),0),k)*w; r2+=mix(texelFetch(tBone,ivec2(j+2,a),0),texelFetch(tBone,ivec2(j+2,b),0),k)*w; } float ws=0.; for(int i=0;i<WN;i++) ws+=sW[i]; r0/=ws; r1/=ws; r2/=ws;`;
const TURN = 'float s=sin(iA.w),c=cos(iA.w),ct=cos(iC.x),st=sin(iC.x);'; // iC.x: how far the body has tipped over
const PLACE = 'q=vec3(q.x,q.y*ct-q.z*st,q.y*st+q.z*ct); vP=vec3(-q.x*c+q.z*s,q.y,-q.x*s-q.z*c)+iA.xyz;';
const CVS = `in vec3 position; in vec4 normal,sI,sW,iA,iB,iC; in vec2 uv; in float mid; uniform sampler2D tBone; out vec3 vP,vN; out vec2 vU; flat out float vI; flat out vec4 vT; void main(){ int a=int(iB.x),b=int(iB.y); float k=iB.z; ${CROWD_POSE} vec4 p=vec4(position,1.); vec3 q=vec3(dot(r0,p),dot(r1,p),dot(r2,p)); ${TURN} ${PLACE} vec3 n=vec3(dot(r0.xyz,normal.xyz),dot(r1.xyz,normal.xyz),dot(r2.xyz,normal.xyz)); n=vec3(n.x,n.y*ct-n.z*st,n.y*st+n.z*ct); vN=vec3(-n.x*c+n.z*s,n.y,-n.x*s-n.z*c); vU=uv; vI=mid; vT=vec4(iC.yzw,iB.w); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const FS = /* glsl */`
in vec3 vP,vN; in vec2 vU; flat in float vI; flat in vec4 vT; uniform sampler2DArray tSkin,tSkinN; uniform vec4 uTB,uTK; uniform float uId,uHide,uIns,uShut;
void main(){
  if(dot(vec4(vP,1.),uClip)<0.) discard; int l=int(vI+.5); if(uHide>.5&&(l>0||(uHide>1.5&&distance(vP,uCam)<.47))) discard;
  vec4 t=texture(tSkin,vec3(vU,float(l))); float mk=clamp(t.a*2.-1.,0.,1.); vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
  if(l==2&&HAIR>0&&mk<mix(.12,.75,fract(ign(gl_FragCoord.xy)+.21))) discard;
  vec3 alb=t.rgb*t.rgb; float L=dot(alb,vec3(.3,.6,.1)),sk=clamp((alb.r-alb.b)*9.-.25,0.,1.); float r=.86,sp=.45;
  float mv=floor(vT.w*.5+.01); vec4 tb=vT.w-mv*2.>.5?vec4(vT.rgb,.62):uTB; if(l==0&&tb.w>0.){ alb=mix(alb,tb.rgb*(L/tb.w),mk); sk*=1.-mk; }
  if(l==2&&HAIR==0&&uTK.w>0.){ alb=mix(alb,uTK.rgb*(.55+.75*L),mk); }
  if(l==2) sk=0.; if(l==1){ sk=max(sk,.15); vec2 e=(vU-EYE)/vec2(.055,.05); if(dot(e,e)<1.){ float lid=mix(-.46,.56,uShut)-.30*e.x*e.x*uShut; if(uShut>.01&&e.y<lid){ vec3 c=texture(tSkin,vec3(.5,.24,1.)).rgb; alb=c*c*vec3(.46,.40,.38)*mix(.75,1.,smoothstep(-.45,.0,e.y))*mix(1.,.05,smoothstep(lid-.22,lid-.10,e.y)); sk=.6; } else { alb*=mix(.30,1.,smoothstep(-.50,-.10,e.y)); r=.08; sp=1.4; sk=0.; } }
    else if(dist<4.){ float nr=smoothstep(4.,1.2,dist); alb*=mix(1.,.93+.12*vn(vU*760.),nr*sk); alb*=mix(1.,.62+.72*vn(vec2(vU.x*1500.,vU.y*300.)),nr*smoothstep(.05,.012,L)); } }
  alb*=mix(1.,.80,sk);
  if(l!=1&&sk<.4){ alb*=mix(1.,l==0?.72:.84,smoothstep(.28,.72,L)); if(dist<2.6){ vec2 w=vU*4900.; float fd=smoothstep(2.2,.7,max(fwidth(w.x),fwidth(w.y))); alb*=1.-.16*fd*(.5+.5*sin(w.x)*sin(w.y)); } } r=mix(r,.50,sk); if(l==2&&HAIR>0) r=.55; if(l==0&&L<.02&&vU.y>.62&&mk<.1) r=.35;
  if(dist<26.){ vec3 q=texture(tSkinN,vec3(vU,float(l))).xyz*2.-1.; q.y=-q.y; vec3 dx=dFdx(vP),dy=dFdy(vP); vec2 ux=dFdx(vU),uy=dFdy(vU); vec3 a=cross(dy,N),b=cross(N,dx); vec3 T=a*ux.x+b*uy.x,Bt=a*ux.y+b*uy.y; float iv=inversesqrt(max(max(dot(T,T),dot(Bt,Bt)),1e-20)); N=normalize(N*max(q.z,.2)+(T*q.x+Bt*q.y)*iv*smoothstep(26.,16.,dist)*(l!=1&&sk<.4?1.75:1.15)); }
  float dim=roomDim(vP); float wt=uWet*dim*sat(vN.y+.4); alb*=mix(1.,.72,wt); r=mix(r,.45,wt*.6);
  float s=sunVis(vP+N*.02,N); vec3 c=lit(vP,N,V,alb,r,0.,dim*mix(1.,.45,uIns)*(.72+.28*N.y),s,sp); vec3 rl=roomLight(vP,N); c+=alb*rl;
  float nl=dot(N,uSunDir); c+=alb*vec3(1.,.32,.16)*uSunCol*s*sk*.10*smoothstep(-.35,.15,nl)*smoothstep(.55,.0,nl); // light passing through skin
  if(l!=1){ float f=pow(1.-sat(dot(N,V)),4.); c+=alb*(ambient(N)*dim+rl)*f*.28*(1.-sk); } // soft edge of woven cloth
  o_=vec4(applyFog(c,vP),mv>.5?mv:uId);
}`;
const uni = v => ({ value: v });
export const tints = () => ({ uTB: uni(new THREE.Vector4(0, 0, 0, 0)), uTK: uni(new THREE.Vector4(0, 0, 0, 0)), uId: uni(1), uHide: uni(0), uIns: uni(0), uShut: uni(0), uSway: uni(new THREE.Vector4(0, 0, 0, 1)) });
const skinMat = (pk, U, bones, crowd) => mat({ name: 'person', vs: crowd ? CVS : VS, fs: FS, side: THREE.DoubleSide, uniforms: { ...U, tSkin: pk.tex, tSkinN: pk.nrm, tBone: bones }, defines: { WN: crowd === 2 ? 2 : 4, HAIR: pk.n === 'blue' || pk.n === 'suit' ? 1 : 0, ROBE: !crowd && (pk.n === 'thobe' || pk.n === 'sheikh') ? 1 : 0, FA: B.L_Foot, FB: B.R_Foot, FC: B.L_Toe ?? B.L_Toe0 ?? 99, FD: B.R_Toe ?? B.R_Toe0 ?? 99, EYE: pk.n === 'jacket' && !pk.me ? 'vec2(.189,.717)' : 'vec2(.265,.925)' } });

// where the eyes are in the body at rest: the middle between them, for glasses
export function eyes(pk) { if (pk.eyes) return pk.eyes; const P = pk.attr.position.array, U = pk.attr.uv.array, M = pk.attr.mid.array, [u, v] = pk.n === 'jacket' && !pk.me ? [.189, .717] : [.265, .925], o = [0, 0, -9]; let n = 0; for (let i = 0; i < M.length; i++) if (M[i] === 1 && Math.hypot(U[i * 2] / 65535 - u, U[i * 2 + 1] / 65535 - v) < .05) { n++; o[0] += P[i * 3]; o[1] += P[i * 3 + 1]; o[2] = Math.max(o[2], P[i * 3 + 2]); } return pk.eyes = n ? [o[0] / n, o[1] / n, o[2]] : [0, 1.68, .10]; }
export const crowdMat = (pk, U, bones, k) => skinMat(pk, U, bones, k);
export const crowdDepth = bones => depthMat(`in vec3 position; in vec4 sI,sW,iA,iB,iC; uniform sampler2D tBone; void main(){ int a=int(iB.x),b=int(iB.y); float k=iB.z; ${CROWD_POSE} vec4 p=vec4(position,1.); vec3 vP,q=vec3(dot(r0,p),dot(r1,p),dot(r2,p)); ${TURN} ${PLACE} gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`, undefined, { uniforms: { tBone: bones }, defines: { WN: 2 } });

// ---------------------------------------------------------------- one body with its own skeleton
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), va = V3(), vb = V3(), vc = V3(), vd = V3();
export function sample(c, t, q, r) { // pose of a movement at time t
  let f = t / c.T * (c.loop ? c.n : c.n - 1); f = c.loop ? ((f % c.n) + c.n) % c.n : clamp(f, 0, c.n - 1.001); const i = Math.floor(f), j = c.loop ? (i + 1) % c.n : Math.min(i + 1, c.n - 1), k = f - i, a = i * NB * 4, b = j * NB * 4, A = c.q; for (let n = 0; n < NB * 4; n += 4) { let x = A[a + n], y = A[a + n + 1], z = A[a + n + 2], w = A[a + n + 3], X = A[b + n], Y = A[b + n + 1], Z = A[b + n + 2], W = A[b + n + 3]; const s = x * X + y * Y + z * Z + w * W < 0 ? -k : k; x += X * s - x * k; y += Y * s - y * k; z += Z * s - z * k; w += W * s - w * k; const l = 1 / Math.hypot(x, y, z, w); q[n] = x * l; q[n + 1] = y * l; q[n + 2] = z * l; q[n + 3] = w * l; } for (let n = 0; n < 3; n++) r[n] = lerp(c.r[i * 3 + n], c.r[j * 3 + n], k);
}
export function mixPose(q, r, q2, r2, k) { if (k <= 0) return; for (let n = 0; n < NB * 4; n += 4) { const s = q[n] * q2[n] + q[n + 1] * q2[n + 1] + q[n + 2] * q2[n + 2] + q[n + 3] * q2[n + 3] < 0 ? -1 : 1; let l = 0; for (let i = 0; i < 4; i++) { q[n + i] = lerp(q[n + i], q2[n + i] * s, k); l += q[n + i] ** 2; } l = 1 / Math.sqrt(l); for (let i = 0; i < 4; i++) q[n + i] *= l; } if (r2) for (let i = 0; i < 3; i++) r[i] = lerp(r[i], r2[i], k); }
// only the chest, arms and head
const UPPER = [3, 4, 5, 6, ...Array.from({ length: 19 }, (_, i) => 7 + i), ...Array.from({ length: 19 }, (_, i) => 30 + i)];
export function mixUpper(q, q2, k) { if (k <= 0) return; for (const b of UPPER) { const n = b * 4, s = q[n] * q2[n] + q[n + 1] * q2[n + 1] + q[n + 2] * q2[n + 2] + q[n + 3] * q2[n + 3] < 0 ? -1 : 1; let l = 0; for (let i = 0; i < 4; i++) { q[n + i] = lerp(q[n + i], q2[n + i] * s, k); l += q[n + i] ** 2; } l = 1 / Math.sqrt(l); for (let i = 0; i < 4; i++) q[n + i] *= l; } }
export const BONE = B;
export class Body {
  constructor(shadows) {
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; this.q = new Float32Array(NB * 4); this.r = new Float32Array(3); this.q2 = new Float32Array(NB * 4); this.r2 = new Float32Array(3); this.W = Array.from({ length: NB }, () => new THREE.Matrix4()); this.wq = Array.from({ length: NB }, () => new THREE.Quaternion());
    this.data = new Float32Array(NB * 3 * 4); const t = this.bt = new THREE.DataTexture(this.data, NB * 3, 1, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; this.bones = uni(t); this.u = tints(); this.shadows = shadows;
  }
  wear(pk) { // change clothes: swap mesh, textures and proportions
    this.pk = pk; const g = new THREE.BufferGeometry(); for (const k in pk.attr) g.setAttribute(k, pk.attr[k]); g.setIndex(pk.idx[0]); g.boundingSphere = new THREE.Sphere(V3(0, 1, 0), 1.6); if (this.mesh) { this.root.remove(this.mesh); this.mesh.material.dispose(); } const m = this.mesh = new THREE.Mesh(g, skinMat(pk, this.u, this.bones)); m.frustumCulled = false; m.renderOrder = 3; m.layers.enable(3); this.root.add(m);
    if (this.shadows) { if (!this.sh) { this.sh = new THREE.Mesh(g, depthMat(`in vec3 position; in vec4 sI,sW; uniform sampler2D tBone; void main(){ ${SKIN} r0+=texelFetch(tBone,ivec2(j,0),0)*w; r1+=texelFetch(tBone,ivec2(j+1,0),0)*w; r2+=texelFetch(tBone,ivec2(j+2,0),0)*w; } vec4 p=vec4(position,1.); gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(dot(r0,p),dot(r1,p),dot(r2,p),1.); }`, undefined, { uniforms: { tBone: this.bones }, defines: { WN: 4 } })); this.sh.frustumCulled = false; this.sh.matrixAutoUpdate = false; this.sh.userData.moves = 1; this.shadows.add(this.sh, [0, 1]); } this.sh.geometry = g; }
  }
  // local rotations -> bone matrices in the body's own space
  solve() { const { pos, par } = this.pk, q = this.q; for (let i = 0; i < NB; i++) { qa.set(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]); if (i) va.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); else va.set(this.r[0], this.r[1], this.r[2]); const p = par[i]; if (p >= 0) { this.wq[i].multiplyQuaternions(this.wq[p], qa); va.applyMatrix4(this.W[p]); } else this.wq[i].copy(qa); this.W[i].makeRotationFromQuaternion(this.wq[i]).setPosition(va); } }
  redo(from) { const { pos, par } = this.pk, q = this.q; const hit = new Uint8Array(NB); hit[from] = 1; for (let i = from + 1; i < NB; i++) { const p = par[i]; if (p < 0 || !hit[p]) continue; hit[i] = 1; qa.set(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]); this.wq[i].multiplyQuaternions(this.wq[p], qa); va.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(this.W[p]); this.W[i].makeRotationFromQuaternion(this.wq[i]).setPosition(va); } }
  at(i, o = V3()) { return o.setFromMatrixPosition(this.W[i]); }
  // turn bone i in body space, carrying everything that hangs from it
  turn(i, dq) { this.wq[i].premultiply(dq); this.at(i, vd); this.W[i].makeRotationFromQuaternion(this.wq[i]).setPosition(vd); this.redo(i); }
  face(i, wq) { this.at(i, vd); this.wq[i].copy(wq); this.W[i].makeRotationFromQuaternion(this.wq[i]).setPosition(vd); this.redo(i); }
  // two-bone reach: a upper, b middle, c end; pole: side on which the joint bends
  reach(a, b, c, goal, pole, k = 1) {
    if (k <= 0) return; const A = this.at(a, V3()), P = this.at(b, V3()), C = this.at(c, V3()), l1 = A.distanceTo(P), l2 = P.distanceTo(C); const T = C.clone().lerp(goal, k), d = clamp(A.distanceTo(T), Math.abs(l1 - l2) + .01, (l1 + l2) * .999), n = T.clone().sub(A).normalize(), w = pole.clone().addScaledVector(n, -pole.dot(n)).normalize(), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), J = A.clone().addScaledVector(n, x).addScaledVector(w, h), E = A.clone().addScaledVector(n, d);
    const cur = P.clone().sub(A).normalize(); if (k < 1) J.sub(A).normalize().lerp(cur, 1 - k).normalize(); else J.sub(A).normalize(); qc.setFromUnitVectors(cur, J); this.turn(a, qc); const P2 = this.at(b, V3()), C2 = this.at(c, V3()); qc.setFromUnitVectors(C2.sub(P2).normalize(), E.sub(P2).normalize()); this.turn(b, qc); }
  // a pose as it stands in the world, and a mixture of two of them that keeps every bone at its length
  grab(m) { const r = new THREE.Quaternion().setFromRotationMatrix(m); return { q: this.wq.map(q => r.clone().multiply(q)), p: this.at(0).applyMatrix4(m) }; }
  blend(A, C, p, k) { const { pos, par } = this.pk, o = this.origin = new THREE.Matrix4().makeTranslation(p.x, 0, p.z); for (let i = 0; i < NB; i++) { this.wq[i].slerpQuaternions(A.q[i], C.q[i], k(i)); const q = par[i]; if (q < 0) va.set(0, p.y, 0); else va.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(this.W[q]); this.W[i].makeRotationFromQuaternion(this.wq[i]).setPosition(va); } return o; }
  // hand the finished pose to the graphics chip and put the body in the world
  commit(m) { const I = this.pk.inv, D = this.data; for (let i = 0; i < NB; i++) { const e = this.W[i].elements, o = i * 12; for (let r = 0; r < 3; r++) { const a = e[r], b = e[4 + r], c = e[8 + r], d = e[12 + r]; for (let k = 0; k < 4; k++) D[o + r * 4 + k] = a * I[o + k] + b * I[o + 4 + k] + c * I[o + 8 + k] + (k === 3 ? d : 0); } } this.bt.needsUpdate = true; this.root.matrix.copy(m); this.root.matrixWorldNeedsUpdate = true; this.root.updateMatrixWorld(true); if (this.sh) { this.sh.matrix.copy(m); this.sh.matrixWorld.copy(m); } }
  show(v) { this.root.visible = v; if (this.sh) this.sh.visible = v; }
}
// place in the world: feet at p, looking along yaw (0 = north)
export const stand = (p, yaw, o = new THREE.Matrix4()) => o.makeRotationY(Math.PI - yaw).setPosition(p.x, p.y, p.z);
