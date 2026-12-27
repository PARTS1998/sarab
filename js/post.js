// Final image: rebuilding a full-size picture from several smaller frames, glow, sun shafts, motion blur, lens effects, film tone curve and sharpening.
import { THREE, G, Q, renderer, target, pass, runPass, clamp } from './core.js';
import { Air, AIR_UP } from './air.js';
import { Film } from './film.js';

const DOWN = `uniform sampler2D t; uniform vec2 px; uniform float first; float l(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
void main(){ vec3 a=texture(t,vUv+px*vec2(-1.,-1.)).rgb,b=texture(t,vUv+px*vec2(1.,-1.)).rgb,c=texture(t,vUv+px*vec2(-1.,1.)).rgb,d=texture(t,vUv+px*vec2(1.,1.)).rgb,e=texture(t,vUv).rgb;
 if(first>0.){ a=min(a*first,vec3(24.)); b=min(b*first,vec3(24.)); c=min(c*first,vec3(24.)); d=min(d*first,vec3(24.)); e=min(e*first,vec3(24.)); float wa=1./(1.+l(a)),wb=1./(1.+l(b)),wc=1./(1.+l(c)),wd=1./(1.+l(d)),we=1./(1.+l(e)); vec3 s=(a*wa+b*wb+c*wc+d*wd+e*we*2.)/(wa+wb+wc+wd+we*2.); float k=l(s); s*=smoothstep(.75,2.4,k)*.92+.035; o=vec4(s,1.); }
 else o=vec4((a+b+c+d)*.2+e*.2,1.); }`;
const UP = `uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 s=texture(t,vUv).rgb*4.; s+=(texture(t,vUv+px*vec2(1,0)).rgb+texture(t,vUv-px*vec2(1,0)).rgb+texture(t,vUv+px*vec2(0,1)).rgb+texture(t,vUv-px*vec2(0,1)).rgb)*2.; s+=texture(t,vUv+px).rgb+texture(t,vUv-px).rgb+texture(t,vUv+px*vec2(1,-1)).rgb+texture(t,vUv+px*vec2(-1,1)).rgb; o=vec4(s/16.*k,1.); }`;
const RAYS = `uniform sampler2D tD; uniform vec2 uSun; uniform float uAsp; void main(){ vec2 d=(uSun-vUv)/18.; vec2 p=vUv+d*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); float s=0.,w=1.; for(int i=0;i<18;i++){ vec2 q=clamp(p,0.,1.); float v=step(.99998,texture(tD,q).r); vec2 e=(q-uSun)*vec2(uAsp,1.); s+=v*w*exp(-dot(e,e)*9.); w*=.955; p+=d; } o=vec4(s/18.); }`;
// Each frame is drawn small and slightly shifted. Here it is laid over the full-size picture kept from earlier frames:
// the old picture is moved to where things are now (still world, own car, other cars, people), checked against the new frame, and the two are mixed.
const TAA = /* glsl */`
uniform sampler2D tC,tD,tH; uniform vec2 uR,uO,uJ; uniform mat4 uInv,uPrev,uM[3]; uniform vec4 uV[44]; uniform float uExp,uKeep;
vec3 tm(vec3 c){ c=max(c,vec3(0.))*uExp; return c/(1.+max(c.r,max(c.g,c.b))); }
vec3 itm(vec3 c){ return c/(max(1.-max(c.r,max(c.g,c.b)),2e-3)*uExp); }
vec3 yc(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); }
vec3 rgb(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
#if AIR
${AIR_UP}#endif
vec4 old(vec2 uv){ // sharp bicubic read in five steps
  vec2 p=uv*uO,c=floor(p-.5)+.5,f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f); vec2 w12=w1+w2,q=(c+w2/w12)/uO,a=(c-1.)/uO,b=(c+2.)/uO;
  vec4 m=textureLod(tH,q,0.); float s=w12.x*w12.y; vec3 r=tm(m.rgb)*s; float k=w12.x*w0.y; r+=tm(textureLod(tH,vec2(q.x,a.y),0.).rgb)*k; s+=k; k=w0.x*w12.y; r+=tm(textureLod(tH,vec2(a.x,q.y),0.).rgb)*k; s+=k; k=w3.x*w12.y; r+=tm(textureLod(tH,vec2(b.x,q.y),0.).rgb)*k; s+=k; k=w12.x*w3.y; r+=tm(textureLod(tH,vec2(q.x,b.y),0.).rgb)*k; s+=k; return vec4(max(r/s,vec3(0.)),m.a); }
void main(){
  vec2 p=vUv*uR-uJ,b=floor(p),f=p-b-.5; ivec2 ib=ivec2(b),mx=ivec2(uR)-1; float rs=uR.x/uO.x,K=2.0/(rs*rs);
  vec3 sum=vec3(0),m1=vec3(0),m2=vec3(0),lo=vec3(9.),hi=vec3(-9.),air=vec3(0);
  #if AIR
  { float z=texelFetch(tD,clamp(ib,ivec2(0),mx),0).r; vec4 h=uInv*vec4((b+.5+uJ)/uR*2.-1.,z*2.-1.,1.); air=airUp((b+.5)/uR,z>=.99999?900.:min(length(h.xyz/h.w),900.)); }
  #endif
  float ws=0.,wt=0.,near=2.; vec3 soft=vec3(0); ivec2 nq=ib;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 q=clamp(ib+ivec2(x,y),ivec2(0),mx); vec3 c=yc(tm(texelFetch(tC,q,0).rgb+air)); vec2 d=vec2(x,y)-f; float dd=dot(d,d),w=exp(-dd*K)+1e-4,w2=exp(-dd*1.15); sum+=c*w; ws+=w; soft+=c*w2; wt+=w2; m1+=c; m2+=c*c; lo=min(lo,c); hi=max(hi,c); float z=texelFetch(tD,q,0).r; if(z<near){ near=z; nq=q; } }
  vec3 cur=sum/ws; float conf=clamp(exp(-dot(f,f)*K)*1.05,0.,1.);
  vec2 u=(vec2(nq)+.5+uJ)/uR; vec4 h4=uInv*vec4(u*2.-1.,near*2.-1.,1.); vec3 wp=h4.xyz/h4.w; int id=int(texelFetch(tC,nq,0).a+.5);
  if(id==2) wp=(uM[0]*vec4(wp,1.)).xyz; else if(id==60) wp=(uM[1]*vec4(wp,1.)).xyz; else if(id>=3&&id<47) wp-=uV[id-3].xyz;
  vec4 pc=uPrev*vec4(wp,1.); vec2 vel=u-(pc.xy/pc.w*.5+.5),hu=vUv-vel; float mv=length(vel*uO);
  vec3 mean=m1/9.,sd=sqrt(max(m2/9.-mean*mean,vec3(0.)));
  float n=0.; vec3 r=cur; soft/=wt;
  if(uKeep>.5&&pc.w>0.&&hu.x>0.&&hu.y>0.&&hu.x<1.&&hu.y<1.){
    vec4 o4=old(hu); vec3 h=yc(o4.rgb); n=o4.a; float g=mix(1.75,1.15,smoothstep(.0,3.,mv)); vec3 a=max(mean-sd*g,lo),c=min(mean+sd*g,hi); a=min(a,cur); c=max(c,cur);
    vec3 ce=(a+c)*.5,ex=(c-a)*.5+1e-4,dv=h-ce; vec3 t=abs(dv/ex); float k=max(t.x,max(t.y,t.z)); if(k>1.){ h=ce+dv/k; n*=mix(.92,.35,smoothstep(1.,4.,k)); }
    float al=clamp(conf/(n+conf),.045*conf+.004,1.); r=mix(h,mix(soft,cur,smoothstep(2.5,7.5,n)),al); } else r=soft;
  o=vec4(itm(clamp(rgb(r),vec3(0.),vec3(.998))),min(n+conf,mix(14.,8.,smoothstep(0.,6.,mv)))); }`;
const FINAL = /* glsl */`
uniform sampler2D tC,tB,tR,tD; uniform vec4 uP,uSunS,uGr; uniform vec3 uSunC; uniform vec2 uPx; uniform mat4 uPrev; uniform float uExp,uMB,uOwn,uTime,uSpeed,uFlash,uDrops,uDof; uniform vec4 uMask; uniform sampler3D tLut;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float l(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
vec3 curve(vec3 v){ v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
uniform float uCap,uSharp; vec3 tap(vec2 u){ return min(texture(tC,u).rgb,vec3(uCap)); }
void main(){
  vec2 uv=vUv,c0=uv-.5; vec2 wob=vec2(0);
  #if DROPS
  if(uDrops>.01){ for(int i=0;i<2;i++){ float sc=i==0?11.:23.; vec2 g=uv*vec2(sc*uP.x,sc); g.y+=uTime*(i==0?.10:.03); vec2 id=floor(g); vec2 f=fract(g)-.5; float r=h(id+float(i)*31.); float life=fract(uTime*(.12+r*.10)+r*7.); vec2 o=f-(vec2(h(id+7.),h(id+13.))-.5)*.62; float rad=(.05+.13*h(id+3.))*smoothstep(0.,.12,life)*smoothstep(1.,.55,life); float d=length(o*vec2(1.,.78)); if(r<uDrops*.40&&d<rad){ float q=d/rad; wob-=o/max(d,1e-4)*q*q*(1.-q*.35)*1.15/sc; } } uv+=wob; }
  #endif
  vec3 c; float still=0.;
  #if MBLUR
  float z=texture(tD,uv).r; vec4 q=uPrev*vec4(uv*2.-1.,z*2.-1.,1.); vec2 pv=q.xy/q.w*.5+.5; vec2 vel=(uv-pv)*uMB; float ml=length(vel); vel*=min(1.,.036/max(ml,1e-5)); vec2 m=(uv-uMask.xy)/uMask.zw; float car=smoothstep(1.25,.85,length(m*m)); car*=step(z,.99985); car=max(car,step(z,uOwn)); vel*=1.-car; still=smoothstep(1.,4.,length(vel/uPx)); if(still<.01) c=tap(uv); else { float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uTime*7.3)-.5; c=vec3(0); float w=0.; for(int i=0;i<MBLUR;i++){ vec2 u=uv+vel*((float(i)+j)/float(MBLUR-1)-.5); vec2 mm=(u-uMask.xy)/uMask.zw; float k=1.-.9*smoothstep(1.2,.8,length(mm*mm))*(1.-car); vec3 q=tap(u); k*=1./(1.+l(q)*uExp*.35); c+=q*k; w+=k; } c/=w; }
  #else
  c=tap(uv);
  #endif
  { // sharpen: more where the neighbourhood is flat, less near strong edges, none where the picture is blurred on purpose
    #define TM(q) ((q)*uExp/(1.+max((q).r,max((q).g,(q).b))*uExp))
    vec3 m=TM(c),a=TM(tap(uv+vec2(0.,-1.)*uPx)),b=TM(tap(uv+vec2(-1.,0.)*uPx)),d=TM(tap(uv+vec2(1.,0.)*uPx)),e=TM(tap(uv+vec2(0.,1.)*uPx)); vec3 mn=min(m,min(min(a,b),min(d,e))),mx=max(m,max(max(a,b),max(d,e))); vec3 w=sqrt(clamp(min(mn,1.-mx)/max(mx,vec3(1e-4)),0.,1.))*(-uSharp*(1.-still)); m=clamp((m+(a+b+d+e)*w)/(1.+4.*w),mn*.9,min(mx*1.08,vec3(.9985))); c=m/(max(1.-max(m.r,max(m.g,m.b)),1.2e-3)*uExp); }
  float edge=dot(c0,c0); if(uSpeed>.01&&texture(tD,uv).r>uOwn){ vec2 d=c0*edge*uSpeed*.05; c=mix(c,(tap(uv-d)+tap(uv-d*2.)+c)*.3333,.8); }
  #if MBLUR
  { vec2 ca=c0*edge*.0020; c.r=mix(c.r,tap(uv+ca).r,.7); c.b=mix(c.b,tap(uv-ca).b,.7); }
  #endif
  c*=uExp; vec3 b=texture(tB,uv).rgb; c+=b*uP.y*vec3(1.10,.98,.94); 
  #if RAYS_ON
  c+=texture(tR,uv).r*uSunC*uExp*uP.z;
  #endif
  if(uSunS.z>0.){ vec2 s=uSunS.xy-.5; vec2 a=vec2(uP.x,1.); for(int i=0;i<5;i++){ float k=i==0?-.45:i==1?-.9:i==2?.42:i==3?-1.35:-.2; float r=i==0?.055:i==1?.11:i==2?.03:i==3?.18:.02; vec2 p=(c0-s*k)*a; float d=length(p); float g=smoothstep(r,r*.72,d)*(.35+.65*smoothstep(r*.45,r,d)); c+=g*(i==1?vec3(.25,.5,1.):i==3?vec3(.45,.3,.9):i==2?vec3(1.,.6,.25):vec3(.5,1.,.7))*uSunS.z*.020; } vec2 p=(c0-s)*a; c+=vec3(1.,.82,.6)*uSunS.z*(.030/(abs(p.y)*70.+1.)*exp(-abs(p.x)*3.)+.028*exp(-dot(p,p)*26.)); }
  c*=1.-edge*.42; c=mix(c,vec3(l(c)),-uGr.x); c*=mix(vec3(1.),vec3(1.05,1.,.93),uGr.y); c=curve(c*uGr.z); c=pow(c,vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),uGr.w); c=texture(tLut,clamp(c,0.,1.)*(31./32.)+.5/32.).rgb; float gl=l(c); c+=(h(gl_FragCoord.xy+fract(uTime)*91.)+h(floor(gl_FragCoord.xy*.5)+fract(uTime)*57.)-1.)*(.006+.020*gl*(1.-gl)); c+=uFlash; o=vec4(c,1.);
}`;

export const Post = {
  init() {
    const u = v => ({ value: v }), V4 = (...a) => new THREE.Vector4(...a); this.down = pass(DOWN, { t: u(null), px: u(new THREE.Vector2()), first: u(0) }); this.up = pass(UP, { t: u(null), px: u(new THREE.Vector2()), k: u(1) }); this.up.blending = THREE.AdditiveBlending; this.up.transparent = true; this.up.blending = THREE.CustomBlending; this.up.blendSrc = this.up.blendDst = THREE.OneFactor;
    this.add = pass('uniform sampler2D t,tD; uniform mat4 uInv;\n#if AIR\n' + AIR_UP + '#endif\nvoid main(){ vec3 c=texture(t,vUv).rgb;\n#if AIR\nfloat z=texture(tD,vUv).r; vec4 h=uInv*vec4(vUv*2.-1.,z*2.-1.,1.); c+=airUp(vUv,z>=.99999?900.:min(length(h.xyz/h.w),900.));\n#endif\no=vec4(min(c,vec3(480.)),1.); }', { t: u(null), tD: u(null), uInv: u(new THREE.Matrix4()), tAir: u(null), uAirR: u(new THREE.Vector2()) }, { AIR: Q.air ? 1 : 0 }); this.add.transparent = true; this.add.blending = THREE.CustomBlending; this.add.blendSrc = this.add.blendDst = THREE.OneFactor;
    this.rays = pass(RAYS, { tD: u(null), uSun: u(new THREE.Vector2()), uAsp: u(1) });
    this.fin = pass(FINAL, { tC: u(null), tB: u(null), tR: u(null), tD: u(null), uP: u(V4(1, .5, .5, 0)), uSunS: u(V4()), uGr: u(V4(.12, .45, 1.62, .07)), uSunC: u(new THREE.Vector3()), uPx: u(new THREE.Vector2()), uPrev: u(new THREE.Matrix4()), uExp: u(1), uCap: u(900), uMB: u(0), uOwn: u(0), uTime: G.uTime, uSpeed: u(0), uFlash: u(0), uDrops: u(0), uDof: u(0), uSharp: u(.16), uMask: u(V4(.5, .35, .2, .2)), tLut: u(Film.init()) }, { MBLUR: Q.mblur, RAYS_ON: Q.rays, DROPS: Q.name === 'low' ? 0 : 1 });
    this.taa = pass(TAA, { tC: u(null), tD: u(null), tH: u(null), uR: u(new THREE.Vector2()), uO: u(new THREE.Vector2()), uJ: u(new THREE.Vector2()), uInv: u(new THREE.Matrix4()), uPrev: u(new THREE.Matrix4()), uM: u([0, 1, 2].map(() => new THREE.Matrix4())), uV: u(Array.from({ length: 44 }, () => new THREE.Vector4())), uExp: u(1), uKeep: u(0), tAir: u(null), uAirR: u(new THREE.Vector2()) }, { AIR: Q.air ? 1 : 0 }); Air.init();
    this.pv = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.j = new THREE.Vector2(); this.jn = 0; this.moves = this.taa.uniforms.uV.value; this.mats = this.taa.uniforms.uM.value;
  },
  // w, h: finished picture; rs: share that is drawn (1 while taking photos)
  size(w, h, rs = 1) {
    w = Math.max(64, Math.round(w)); h = Math.max(64, Math.round(h)); const a0 = Math.max(48, Math.round(w * rs)), b0 = Math.max(48, Math.round(h * rs));
    if (this.w !== w || this.h !== h) { this.w = w; this.h = h; this.sum?.dispose(); this.sum = null; this.hist?.forEach(t => t.dispose()); this.hist = [target(w, h), target(w, h)]; this.hi = 0; this.had = false; this.mips?.forEach(m => m.dispose()); this.mips = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < Q.bloom && Math.min(a, b) > 3; i++) { this.mips.push(target(a, b)); a >>= 1; b >>= 1; } }
    if (this.rw !== a0 || this.rh !== b0) { this.rw = a0; this.rh = b0; this.hdr?.dispose(); this.ray?.dispose(); const depth = new THREE.DepthTexture(a0, b0, THREE.UnsignedIntType); depth.minFilter = depth.magFilter = THREE.NearestFilter; this.hdr = target(a0, b0, { depthBuffer: true, depthTexture: depth, minFilter: THREE.LinearFilter }); if (Q.rays) this.ray = target(a0 >> 1, b0 >> 1, { format: THREE.RedFormat }); Air.size(a0, b0); G.uRes.value.set(a0, b0); G.uBias.value = 0; this.bias = Math.log2(a0 / w) - .30; }
  },
  airTo(m) { if (!Air.rt) return; m.uniforms.tAir.value = Air.rt.texture; m.uniforms.uAirR.value.set(Air.rt.width, Air.rt.height); },
  // tell the picture how a rigid thing moved since the last frame: 0 own car, 1 person on foot
  moved(k, m, cam) { const L = (this.last ||= [])[k] ||= m.clone(), c = cam.position, e = L.elements, f = m.elements; const far = Math.hypot(e[12] - f[12], e[13] - f[13], e[14] - f[14]) > 12, T = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z); this.mats[k].copy(far ? new THREE.Matrix4() : T.multiply(L).multiply(m.clone().invert()).multiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z))); L.copy(m); },
  // shift the next frame by part of a pixel; returns a function that puts the camera back
  shift(cam) {
    const n = Math.max(8, Math.min(32, Math.round(8 * (this.w / this.rw) ** 2))), i = this.jn = (this.jn + 1) % n, hal = (k, b) => { let f = 1, r = 0; while (k > 0) { f /= b; r += f * (k % b); k = Math.floor(k / b); } return r; }; this.j.set(hal(i + 1, 2) - .5, hal(i + 1, 3) - .5); const P = cam.projectionMatrix.elements, a = P[8], b = P[9]; P[8] += this.j.x * 2 / this.rw; P[9] += this.j.y * 2 / this.rh; const keep = cam.projectionMatrixInverse.clone(); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); this.nn = ((this.nn || 0) + 1) % 64; G.uJit.value.set((this.nn * 5.588238) % 97, (this.nn * 3.117) % 89); G.uBias.value = this.bias;
    return () => { P[8] = a; P[9] = b; cam.projectionMatrixInverse.copy(keep); G.uJit.value.set(0, 0); G.uBias.value = 0; };
  },
  render(cam, o) {
    // a still picture: many slightly shifted frames are added up, which gives smooth edges, soft shadows and a real depth of field
    let src = this.hdr, n = 1; if (o.add !== undefined) { this.sum ||= target(this.w, this.h); this.add.uniforms.t.value = this.hdr.texture; this.airTo(this.add); this.add.uniforms.tD.value = this.hdr.depthTexture; this.add.uniforms.uInv.value.copy(cam.matrixWorld).setPosition(0, 0, 0).multiply(cam.projectionMatrixInverse); if (o.add === 0) { renderer.setRenderTarget(this.sum); renderer.setClearColor(0, 1); renderer.clear(true, false, false); } runPass(this.add, this.sum); src = this.sum; n = o.add + 1; }
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const inv = new THREE.Matrix4().multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
    // positions are counted from the camera, so large world coordinates do not cost precision
    if (o.add === undefined) { const c = cam.position, R0 = cam.matrixWorld.clone().setPosition(0, 0, 0).multiply(cam.projectionMatrixInverse); const t = this.taa.uniforms, a = this.hist[this.hi], b = this.hist[1 - this.hi]; t.tC.value = this.hdr.texture; t.tD.value = this.hdr.depthTexture; this.airTo(this.taa); t.tH.value = a.texture; t.uR.value.set(this.rw, this.rh); t.uO.value.set(this.w, this.h); t.uJ.value.copy(this.j); t.uInv.value.copy(R0); t.uPrev.value.copy(this.pv).multiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)); t.uExp.value = o.exposure; t.uKeep.value = this.had ? 1 : 0; runPass(this.taa, b); this.hi = 1 - this.hi; src = b; }
    const e = o.exposure / n, M = this.mips, d = this.down.uniforms, up = this.up.uniforms, f = this.fin.uniforms; for (let i = 0; i < M.length; i++) { const s = i ? M[i - 1] : src; d.t.value = s.texture; d.px.value.set(1 / s.width, 1 / s.height); d.first.value = i ? 0 : e; runPass(this.down, M[i]); }
    for (let i = M.length - 1; i > 0; i--) { up.t.value = M[i].texture; up.px.value.set(1 / M[i].width, 1 / M[i].height); up.k.value = i > 3 ? .85 : .72; runPass(this.up, M[i - 1]); }
    const s = this.v.copy(o.sun).multiplyScalar(1e4).add(cam.position).applyMatrix4(this.vp), front = o.sun.dot(cam.getWorldDirection(new THREE.Vector3())) > .05, on = front && Math.abs(s.x) < 1.5 && Math.abs(s.y) < 1.5; const sx = s.x * .5 + .5, sy = s.y * .5 + .5, vis = on ? clamp(1.5 - Math.max(Math.abs(s.x), Math.abs(s.y))) : 0;
    if (Q.rays) { const r = this.rays.uniforms; r.tD.value = this.hdr.depthTexture; r.uSun.value.set(sx, sy); r.uAsp.value = this.w / this.h; if (vis > 0) runPass(this.rays, this.ray); else { renderer.setRenderTarget(this.ray); renderer.setClearColor(0, 1); renderer.clear(true, false, false); } f.tR.value = this.ray.texture; }
    f.tC.value = src.texture; f.uCap.value = 900 * n; f.tB.value = M[0].texture; f.tD.value = this.hdr.depthTexture; f.uP.value.set(this.w / this.h, o.bloom ?? .085, o.rays * vis * n, 0); f.uSunS.value.set(sx, sy, o.flare * vis, 0); f.uSunC.value.copy(o.sunC); f.uPx.value.set(1 / this.w, 1 / this.h); f.uExp.value = e; f.uPrev.value.multiplyMatrices(this.pv, inv); f.uSharp.value = o.add === undefined ? .19 : .08; f.uMB.value = this.had ? o.mblur || 0 : 0; f.uSpeed.value = o.speed || 0; f.uOwn.value = o.own || 0; f.uFlash.value = o.flash || 0; f.uDrops.value = o.drops || 0; if (o.mask) f.uMask.value.copy(o.mask); if (o.grade) f.uGr.value.set(...o.grade);
    this.pv.copy(this.vp); this.had = true; runPass(this.fin, null);
  },
  again() { runPass(this.fin, null); }, // same picture once more, for saving
};
