// Atmosphere (Rayleigh, dust, ozone, multiple scattering), ray-marched clouds, stars, sun and moon, ambient light and sky reflections.
import { THREE, G, Q, renderer, target, pass, runPass, HALF_T, clamp, lerp, smooth, TAU, tex, loadBitmap } from './core.js';
import { COMMON, FRAG, mat } from './glsl.js';

const R0 = 6360, R1 = 6460, HH = Math.sqrt(R1 * R1 - R0 * R0), HAZE = 2.1;
const RAY = [5.802e-3, 13.558e-3, 33.1e-3], MS = 3.996e-3 * HAZE, ME = 8.396e-3 * HAZE, OZ = [.65e-3, 1.881e-3, .085e-3], TW = 128, TH = 48, MN = 32;
const T = new Float32Array(TW * TH * 4), M = new Float32Array(MN * MN * 4), SUN_E = 12;
const dR = h => Math.exp(-h / 8), dM = h => Math.exp(-h / 1.2), dO = h => Math.max(0, 1 - Math.abs(h - 25) / 15);
const top = (r, mu) => Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + R1 * R1)));
const gnd = (r, mu) => { const d = r * r * (mu * mu - 1) + R0 * R0; return mu < 0 && d >= 0 ? -r * mu - Math.sqrt(d) : -1; };
function bakeT() {
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
    const rho = HH * j / (TH - 1), r = Math.sqrt(rho * rho + R0 * R0), dn = R1 - r, dx = rho + HH, d = dn + i / (TW - 1) * (dx - dn), mu = d < 1e-6 ? 1 : clamp((HH * HH - rho * rho - d * d) / (2 * r * d), -1, 1);
    let a = 0, b = 0, c = 0; const n = 40, dt = d / n; for (let k = 0; k < n; k++) { const t = (k + .5) * dt, h = Math.sqrt(r * r + t * t + 2 * r * mu * t) - R0; a += dR(h); b += dM(h); c += dO(h); }
    const o = (j * TW + i) * 4; for (let q = 0; q < 3; q++) T[o + q] = Math.exp(-(RAY[q] * a + ME * b + OZ[q] * c) * dt); T[o + 3] = 1;
  }
}
const bil = (A, w, h, x, y, out) => { x = clamp(x) * (w - 1); y = clamp(y) * (h - 1); const xi = Math.min(w - 2, x | 0), yi = Math.min(h - 2, y | 0), fx = x - xi, fy = y - yi, o = (yi * w + xi) * 4; for (let q = 0; q < 3; q++) out[q] = (A[o + q] * (1 - fx) + A[o + 4 + q] * fx) * (1 - fy) + (A[o + w * 4 + q] * (1 - fx) + A[o + w * 4 + 4 + q] * fx) * fy; return out; };
export function trans(r, mu, out) { const rho = Math.sqrt(Math.max(0, r * r - R0 * R0)), hm = -Math.sqrt(Math.max(0, 1 - (R0 / r) ** 2)), d = top(r, mu), dn = R1 - r, dx = rho + HH; bil(T, TW, TH, (d - dn) / (dx - dn), rho / HH, out); const s = smooth(hm - .006, hm + .006, mu); out[0] *= s; out[1] *= s; out[2] *= s; return out; }
function bakeM() {
  const a = [0, 0, 0], ts = [0, 0, 0], dirs = []; for (let i = 0; i < 48; i++) { const y = 1 - 2 * (i + .5) / 48, p = i * 2.399963, s = Math.sqrt(1 - y * y); dirs.push([Math.cos(p) * s, y, Math.sin(p) * s]); }
  for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
    const mus = -1 + 2 * i / (MN - 1), r = R0 + .01 + (R1 - R0 - .02) * j / (MN - 1), sx = Math.sqrt(1 - mus * mus), L = [0, 0, 0], F = [0, 0, 0];
    for (const d of dirs) {
      const g = gnd(r, d[1]), tm = g > 0 ? g : top(r, d[1]), n = 14, dt = tm / n; let tv = [1, 1, 1];
      for (let k = 0; k < n; k++) { const t = (k + .5) * dt, rr = Math.sqrt(r * r + t * t + 2 * r * d[1] * t), h = rr - R0, ms = (r * mus + t * (d[0] * sx + d[1] * mus)) / rr; trans(rr, ms, ts); const er = dR(h), em = dM(h), eo = dO(h);
        for (let q = 0; q < 3; q++) { const sc = RAY[q] * er + MS * em, ex = RAY[q] * er + ME * em + OZ[q] * eo, st = Math.exp(-ex * dt), it = (1 - st) / Math.max(ex, 1e-9); L[q] += tv[q] * sc * ts[q] * it / (4 * Math.PI); F[q] += tv[q] * sc * it; tv[q] *= st; } }
      if (g > 0) { const ms = (r * mus + g * (d[0] * sx + d[1] * mus)) / R0; trans(R0 + .01, ms, ts); for (let q = 0; q < 3; q++) L[q] += tv[q] * ts[q] * Math.max(ms, 0) * .28 / Math.PI; }
    }
    const o = (j * MN + i) * 4; for (let q = 0; q < 3; q++) M[o + q] = L[q] / dirs.length / (1 - F[q] / dirs.length); M[o + 3] = 1;
  }
}
const phR = m => .0596831 * (1 + m * m), phM = m => { const g = .8, g2 = g * g; return .1193662 * (1 - g2) / (2 + g2) * (1 + m * m) / Math.pow(1 + g2 - 2 * g * m, 1.5); };
const _a = [0, 0, 0], _b = [0, 0, 0];
export function radiance(dx, dy, dz, S, n, out) { // unit sun, camera 200 m up
  const r = R0 + .2, tm = gnd(r, dy) > 0 ? gnd(r, dy) : top(r, dy), m = dx * S.x + dy * S.y + dz * S.z, pr = phR(m), pm = phM(m); let v0 = 1, v1 = 1, v2 = 1, p = 0; out[0] = out[1] = out[2] = 0;
  for (let k = 0; k < n; k++) { const u = (k + 1) / n, t1 = tm * u * u, dt = t1 - p, t = p + dt * .5; p = t1; const rr = Math.sqrt(r * r + t * t + 2 * r * dy * t), h = rr - R0, ms = (r * S.y + t * m) / rr; trans(rr, ms, _a); bil(M, MN, MN, ms * .5 + .5, h / (R1 - R0), _b); const er = dR(h), em = dM(h), eo = dO(h);
    for (let q = 0; q < 3; q++) { const sr = RAY[q] * er, sm = MS * em, ex = sr + ME * em + OZ[q] * eo, st = Math.exp(-ex * dt), it = (1 - st) / Math.max(ex, 1e-9), v = q === 0 ? v0 : q === 1 ? v1 : v2; out[q] += v * (_a[q] * (sr * pr + sm * pm) + _b[q] * (sr + sm)) * it; if (q === 0) v0 *= st; else if (q === 1) v1 *= st; else v2 *= st; } }
  return out;
}

const SKY_FS = /* glsl */`
uniform sampler2D tT,tM; uniform vec3 uS,uMn,uSE,uME; uniform vec4 uGlow;
const float R0=6360.,R1=6460.; const vec3 RAY=vec3(${RAY.join(',')}),OZ=vec3(${OZ.join(',')}); const float MS=${MS.toFixed(7)},ME=${ME.toFixed(7)};
vec2 fit(vec2 u,vec2 s){ return (clamp(u,0.,1.)*(s-1.)+.5)/s; }
vec3 Tr(float r,float mu){ float H=sqrt(R1*R1-R0*R0),rho=sqrt(max(r*r-R0*R0,0.)),hm=-sqrt(max(0.,1.-(R0/r)*(R0/r))); float d=max(0.,-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+R1*R1))),dn=R1-r; return texture(tT,fit(vec2((d-dn)/(rho+H-dn),rho/H),vec2(${TW}.,${TH}.))).rgb*smoothstep(hm-.006,hm+.006,mu); }
vec3 Ms(float mu,float h){ return texture(tM,fit(vec2(mu*.5+.5,h/(R1-R0)),vec2(${MN}.))).rgb; }
float pR(float m){ return .0596831*(1.+m*m); } float pM(float m){ const float g=.8,g2=.64; return .1193662*(1.-g2)/(2.+g2)*(1.+m*m)/pow(1.+g2-2.*g*m,1.5); }
void main(){
  float az=(vUv.x-.5)*6.2831853, s=(vUv.y-.5)*2., e=sign(s)*s*s*1.5707963; vec3 d=vec3(cos(az)*cos(e),sin(e),sin(az)*cos(e));
  float r=R0+.2, mu=d.y, disc=r*r*(mu*mu-1.)+R0*R0; bool g=mu<0.&&disc>=0.; float tm=g?-r*mu-sqrt(disc):-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+R1*R1));
  float m1=dot(d,uS),m2=dot(d,uMn); vec3 L=vec3(0),V=vec3(1); float p=0.; const int N=32;
  for(int i=0;i<N;i++){ float u=float(i+1)/float(N),t1=tm*u*u,dt=t1-p,t=p+dt*.5; p=t1; float rr=sqrt(r*r+t*t+2.*r*mu*t),h=rr-R0; float er=exp(-h/8.),em=exp(-h/1.2),eo=max(0.,1.-abs(h-25.)/15.); vec3 sr=RAY*er; float sm=MS*em; vec3 ex=sr+ME*em+OZ*eo,st=exp(-ex*dt),it=(1.-st)/ex;
    float a=(r*uS.y+t*m1)/rr,b=(r*uMn.y+t*m2)/rr; L+=V*it*(uSE*(Tr(rr,a)*(sr*pR(m1)+sm*pM(m1))+Ms(a,h)*(sr+sm))+uME*(Tr(rr,b)*(sr*pR(m2)+sm*pM(m2)*.5)+Ms(b,h)*(sr+sm))); V*=st; }
  if(g){ vec3 al=vec3(.34,.28,.20); L+=V*al/3.14159*(uSE*(Tr(R0+.1,uS.y)*max(uS.y,0.)+Ms(uS.y,.1)*3.)+uME*(Tr(R0+.1,uMn.y)*max(uMn.y,0.)+Ms(uMn.y,.1)*3.)); }
  float w=exp(-max(d.y,0.)*7.)*uGlow.w; L+=w*(.35+.65*pow(max(dot(normalize(d.xz+1e-5),uGlow.xz),0.),3.))*vec3(1.,.66,.36)*.020; L+=vec3(.00016,.00024,.00045)*uGlow.w;
  o=vec4(L,1.);
}`;

const CLOUD_FS = /* glsl */`
precision highp sampler2D;
uniform sampler3D tVol; uniform sampler2D tWeather,tSky; uniform vec4 uC,uLite; uniform vec3 uSunC,uAmbT,uAmbB,uL; uniform vec2 uOff; uniform float uSeed;
const float RE=6360.,B=1.35,H=2.0;
vec2 skyUV(vec3 d){ float e=asin(clamp(d.y,-1.,1.)); return vec2(atan(d.z,d.x)*.15915494+.5,.5+.5*sign(e)*sqrt(abs(e)*.63661977)); }
float alt(vec3 p){ return p.y+dot(p.xz,p.xz)*.5/RE; }
float dens(vec3 p,bool hi){ float h=(alt(p)-B)/H; if(h<0.||h>1.) return 0.; vec2 q=(p.xz*1000.-uOff)/9000.; vec3 w=textureLod(tWeather,q,0.).rgb; float cov=smoothstep(1.-uC.x,1.25-uC.x,w.r); if(cov<=.01) return 0.;
  float tp=mix(.32,1.,w.g*w.g*.8+uC.z*.5); float pr=smoothstep(0.,.06,h)*smoothstep(tp,tp*.45,h); vec3 s=p-vec3(uOff.x,0.,uOff.y)*.001; float n=textureLod(tVol,s/4.4,0.).r; float g=max(cov*.86,.05), k=(n*pr-1.+cov*.86)/g; if(k<=0.) return 0.;
  if(hi){ float e=textureLod(tVol,s/1.27,0.).g*.60+textureLod(tVol,s/.41,0.).g*.40; e=mix(e,1.-e,sat01(h*6.))*.50; k=(k-e)/(1.-e); if(k<=0.) return 0.; }
  return sat01(k*(hi?3.4:1.5))*uC.y; }
float hg(float m,float g){ float g2=g*g; return .0795775*(1.-g2)/pow(1.+g2-2.*g*m,1.5); }
void main(){
  float az=(vUv.x-.5)*6.2831853,e=vUv.y*vUv.y*1.5707963; vec3 d=vec3(cos(az)*cos(e),sin(e),sin(az)*cos(e));
  float mu=d.y,r=RE+.2; float t0=-r*mu+sqrt(r*r*(mu*mu-1.)+(RE+B)*(RE+B)),t1=-r*mu+sqrt(r*r*(mu*mu-1.)+(RE+B+H)*(RE+B+H)); vec3 col=vec3(0); float T=1.; vec3 org=vec3(0,.2,0);
  vec3 hz=textureLod(tSky,skyUV(normalize(vec3(d.x,max(d.y,.015),d.z))),0.).rgb; float m=dot(d,uL);
  // high thin ice clouds
  { float tc=-r*mu+sqrt(r*r*(mu*mu-1.)+(RE+8.5)*(RE+8.5)); vec2 q=(d.xz*tc*1000.-uOff*2.2)/52000.; float c=textureLod(tWeather,q,0.).b*.70+textureLod(tWeather,q.yx*vec2(2.3,-2.3)+.3,0.).b*.22+textureLod(tWeather,q*5.1+.7,0.).b*.16; c=smoothstep(.10,1.05,c)*uC.w*smoothstep(.02,.16,d.y); vec3 li=uSunC*(hg(m,.62)*1.1+.05)+uAmbT*.30; float a=c*.55; vec3 cc=mix(hz,li,exp(-tc/90.)); col=cc*a; T=1.-a; }
  vec3 cl=vec3(0); float Tc=1.,first=-1.;
  if(t0<75.){ t1=min(t1,t0+24.); float dc=(t1-t0)/float(STEPS)*1.9,df=dc*.40; float jt=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uSeed); float t=t0+dc*jt; bool fine=false; int zero=0;
    float p0=mix(hg(m,.82),hg(m,-.22),.30), p1=mix(hg(m,.45),hg(m,-.12),.35), p2=hg(m,.18), p3=.0796;
    for(int i=0;i<STEPS;i++){ if(t>t1) break; vec3 p=org+d*t;
      if(!fine){ if(dens(p,false)>0.){ fine=true; zero=0; t-=dc*.68; } else t+=dc; continue; }
      float k=dens(p,true); if(k<=.002){ if(++zero>5){ fine=false; t+=dc*.5; } else t+=df; continue; }
      zero=0; if(first<0.) first=t; float ex=k*42.; float tau=0.,ls=.050; vec3 lp=p; float lj=fract(jt+float(i)*.618); for(int j=0;j<7;j++){ tau+=dens(lp+uL*ls*lj,j<3)*ls*42.; lp+=uL*ls; ls*=1.62; }
      float h=sat01((alt(p)-B)/H); float en=exp(-tau)*p0+.66*exp(-tau*.36)*p1+.44*exp(-tau*.13)*p2+.30*exp(-tau*.047)*p3; en*=mix(1.,1.-exp(-ex*.9*(df+.02)*8.-tau*.8),.35*sat01(1.-m*1.4));
      vec3 S=uSunC*en*2.75+mix(uAmbB*.55+uAmbT*.45,uAmbT,sat01(h*1.6))*(.42+.58*sat01(h*1.4))*.30; float st=exp(-ex*df); cl+=Tc*S*(1.-st); Tc*=st; if(Tc<.012){ Tc=0.; break; } t+=df; }
    if(first>0.){ float f=exp(-first/34.); f*=smoothstep(75.,48.,first); float A=1.-Tc; cl=mix(hz*A,cl,f); Tc=1.-A*mix(.0,1.,smoothstep(75.,40.,first)); cl*=(1.-Tc)/max(A,1e-3); } }
  o=vec4(cl+col*Tc,Tc*T);
}`;

// takes the grain of the ray steps out of a finished dome while keeping cloud edges crisp
const SMOOTH_FS = /* glsl */`
uniform sampler2D tRaw; uniform vec2 uPx;
void main(){ vec4 c=textureLod(tRaw,vUv,0.),s=c; float ws=1.,l=dot(c.rgb,vec3(.33)),k=5./(l+.02*max(l,1.)+1e-4); for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ if(x==0&&y==0) continue; vec2 v=vec2(x,y); vec4 q=textureLod(tRaw,vec2(vUv.x+v.x*uPx.x,clamp(vUv.y+v.y*uPx.y,uPx.y*.5,1.-uPx.y*.5)),0.); float a=(q.a-c.a)*4.5,b=(dot(q.rgb,vec3(.33))-l)*k; float w=max(abs(x),abs(y))<2?exp(-dot(v,v)*.16):exp(-dot(v,v)*.20-a*a-b*b); s+=q*w; ws+=w; } o=s/ws;
  // shreds that float alone look wrong: where little cloud fills the 110 m around, let them melt into the thin sky next to them
  float e=vUv.y*vUv.y*1.5707963,rho=min(.0815*sin(e)+.002,.07); vec2 rr=vec2(rho/(6.2831853*max(cos(e),.15)),rho/(3.14159*max(vUv.y,.05))); vec4 q[24],g=vec4(0); float A=1.-o.a,mw=A,mx=A,mn=A,gw=0.; for(int i=0;i<24;i++){ float a=float(i)*(i<12?.5235988:1.0471976)+.26,h=i<12?1.:i<18?.5:.2; q[i]=textureLod(tRaw,vec2(vUv.x+cos(a)*rr.x*h,clamp(vUv.y+sin(a)*rr.y*h,uPx.y*.5,1.-uPx.y*.5)),0.); float t=1.-q[i].a; mx=max(mx,t); mn=min(mn,t); if(i<18) mw+=t; }
  float fd=(1.-smoothstep(.17,.46,mw/19.-mn*(1.-smoothstep(.25,.45,mn))))*smoothstep(.22,.50,mx); if(fd>.003){ for(int i=0;i<24;i++){ float w=exp((q[i].a+mn-1.)*16.); g+=q[i]*w; gw+=w; } g/=gw; o=mix(o,g,fd*smoothstep(.0,.05,A-1.+g.a)); } }`;

// tiling cloud noise, one slice of the volume per draw: R billowy shape, G wispy erosion
const VOL_FS = /* glsl */`
uniform float uZ; precision highp int;
uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h3(ivec3 c,int f,uint s){ c=((c%f)+f)%f; return vec3(pcg(uvec3(c)+s*uvec3(7u,131u,1009u)))/4294967295.; }
float wo(vec3 p,int f,uint s){ p*=float(f); ivec3 i=ivec3(floor(p)); vec3 u=fract(p); float d=1.; for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){ ivec3 k=ivec3(x,y,z); vec3 q=vec3(k)+h3(i+k,f,s)-u; d=min(d,dot(q,q)); } return 1.-sqrt(d); }
float pe(vec3 p,int f,uint s){ p*=float(f); ivec3 i=ivec3(floor(p)); vec3 u=fract(p),w=u*u*u*(u*(u*6.-15.)+10.); float r=0.; for(int k=0;k<8;k++){ ivec3 c=ivec3(k&1,(k>>1)&1,k>>2); vec3 g=normalize(h3(i+c,f,s)*2.-1.+1e-4),a=mix(1.-w,w,vec3(c)); r+=a.x*a.y*a.z*dot(g,u-vec3(c)); } return r; }
void main(){ vec3 p=vec3(vUv,uZ); float P=pe(p,3,1u)+.5*pe(p,6,2u)+.25*pe(p,12,3u); float W=wo(p,4,5u)*.55+wo(p,9,6u)*.28+wo(p,19,7u)*.17; float R=(W+P*.62-.11)/.80; float E=(wo(p,6,8u)*.50+wo(p,13,9u)*.30+wo(p,27,10u)*.20-.14)/.62; o=vec4(clamp(R,0.,1.),clamp(E,0.,1.),0.,1.); }`;

const DOME_VS = 'in vec3 position; out vec3 vD; uniform mat4 uInv; void main(){ vec4 a=uInv*vec4(position.xy,1.,1.); vD=a.xyz/a.w-uCam; gl_Position=vec4(position.xy,.9999999,1.); }';
const DOME_FS = /* glsl */`
in vec3 vD; uniform vec3 uS,uMn,uDisc,uMdisc; uniform float uStars;
void main(){
  vec3 d=normalize(vD); vec3 c=skyLow(d.y<.0?normalize(vec3(d.x,max(d.y,-.02),d.z)):d); if(d.y>.0){ vec2 q=d.xz/(d.y+.10); vec3 nz=texture(tWeather,q*.61+uDomeT.xy*2e-5).rgb-.5; vec3 n2=texture(tWeather,q*2.3+.4).rgb-.5; d=normalize(d+vec3(nz.x*.010+n2.x*.006,(nz.y*.6+n2.z*.5)*.008*sqrt(d.y),nz.z*.010+n2.y*.006)*smoothstep(.0,.12,d.y)); } vec4 k=dome(d);
  if(uStars>.01&&d.y>-.02){ float ext=smoothstep(.0,.35,d.y); vec3 q=d*170.; vec3 i=floor(q); float h=h21(i.xy+i.z*37.7); if(h>.972){ vec3 o=vec3(h11(h*91.7),h11(h*47.3),h11(h*13.9))-.5; float r=length(fract(q)-.5-o*.6); float b=pow(h11(h*777.1),7.)*5.+.22; float tw=.75+.25*sin(uTime*(3.+h*9000.-floor(h*9000.))*2.+h*6000.); c+=mix(vec3(1.,.82,.62),vec3(.72,.84,1.),h11(h*331.))*exp(-r*r*150.)*b*tw*uStars*ext*.06*k.a; }
    float bd=dot(d,normalize(vec3(.42,.38,.82))); float n=fbm2(d.xz*5.+d.y*3.); float mw=exp(-bd*bd*22.)*(.35+n)*(1.-.75*smoothstep(.45,.75,fbm2(d.zx*8.+4.))*exp(-bd*bd*150.)); c+=vec3(.75,.82,1.)*mw*uStars*ext*.0021*k.a; }
  float s=dot(d,uS); if(s>.9998){ float r=acos(min(s,1.))/.0068; float l=smoothstep(1.,.86,r)*(1.-.55*(1.-sqrt(max(0.,1.-r*r)))); c+=uDisc*l*smoothstep(.0,.35,k.a); }
  float m=dot(d,uMn); if(m>.9997){ vec3 x=normalize(cross(uMn,vec3(0,1,0))),y=cross(x,uMn); vec2 q=vec2(dot(d,x),dot(d,y))/.0105; float r2=dot(q,q); if(r2<1.){ vec3 n=vec3(q,sqrt(1.-r2)); float cr=fbm2(q*2.6+3.)*.6+fbm2(q*7.)*.4; c=mix(c,uMdisc*(.45+.75*cr)*sat(n.z*1.3),smoothstep(1.,.93,r2)); } }
  c=c*mix(1.,k.a,step(.0,d.y))+k.rgb; c=mix(c,uDust.rgb*(1.+.5*pow(sat(dot(d,uS)),6.)),uDust.a*mix(exp(-max(d.y,0.)*2.6),1.,uDust.a*.90));
  o_=vec4(c,1.);
}`;

export const Sky = {
  time: 17.35, speed: 1, cover: .42, coverT: .42, dark: 0, darkT: 0, exposure: 1, sun: new THREE.Vector3(), moon: new THREE.Vector3(), wind: new THREE.Vector2(), clouds: true,
  async load() { this.weather = await loadBitmap('weather.png'); },
  init() {
    bakeT(); bakeM(); const hf = THREE.DataUtils.toHalfFloat, mk = (A, w, h) => { const t = new THREE.DataTexture(Uint16Array.from(A, hf), w, h, THREE.RGBAFormat, HALF_T); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    const Z = Q.name === 'low' ? 64 : 128, vt = new THREE.WebGL3DRenderTarget(Z, Z, Z, { format: THREE.RGFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }), v3 = vt.texture; v3.wrapS = v3.wrapT = v3.wrapR = THREE.RepeatWrapping; this.volT = vt; const vm = pass(VOL_FS, { uZ: { value: 0 } }); for (let z = 0; z < Z; z++) { vm.uniforms.uZ.value = (z + .5) / Z; runPass(vm, vt, false, z); }
    G.tWeather.value = tex(this.weather, {}); this.lut = target(256, 128, { wrapS: THREE.RepeatWrapping }); G.tSky.value = this.lut.texture; const u = v => ({ value: v }), V = () => new THREE.Vector3();
    this.lutM = pass(SKY_FS, { tT: u(mk(T, TW, TH)), tM: u(mk(M, MN, MN)), uS: u(this.sun), uMn: u(this.moon), uSE: u(V()), uME: u(V()), uGlow: u(new THREE.Vector4()) });
    const [dw, dh] = Q.dome; this.domes = [0, 1, 2].map(() => target(dw, dh, { wrapS: THREE.RepeatWrapping })); this.raw = target(dw, dh, { wrapS: THREE.RepeatWrapping }); this.smoothM = pass(SMOOTH_FS, { tRaw: u(this.raw.texture), uPx: u(new THREE.Vector2(1 / dw, 1 / dh)) }); this.ref = [0, 1, 2].map(() => new THREE.Vector2()); this.cur = 0; this.tile = 0;
    this.cloudM = pass(CLOUD_FS.replace('const float RE', 'float sat01(float x){return clamp(x,0.,1.);}\nconst float RE'), { tVol: u(v3), tWeather: G.tWeather, tSky: G.tSky, uC: u(new THREE.Vector4(.4, 1, .3, .6)), uLite: u(new THREE.Vector4()), uSunC: u(V()), uAmbT: u(V()), uAmbB: u(V()), uL: u(V()), uOff: u(new THREE.Vector2()), uSeed: u(0) }, { STEPS: Q.steps });
    this.env = new THREE.WebGLCubeRenderTarget(Q.name === 'low' ? 64 : 128, { type: HALF_T, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false }); G.tEnv.value = this.env.texture; G.uEnvLod.value = Q.name === 'low' ? 5 : 6;
    this.envM = pass(COMMON + FRAG + `uniform vec3 uX,uY,uZ,uGr; void main(){ vec2 p=vUv*2.-1.; vec3 d=normalize(uZ+uX*p.x+uY*p.y); vec3 c=skyAt(vec3(d.x,max(d.y,.004),d.z)); c=mix(c,uGr,smoothstep(.03,-.10,d.y)); c=mix(c,uDust.rgb,uDust.a*.8); o=vec4(min(c,vec3(60.)),1.); }`, { ...G, uX: u(V()), uY: u(V()), uZ: u(V()), uGr: u(V()) }, { CASC: Q.casc, PCF: 0, TIER: 0 });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), mat({ name: 'sky', vs: DOME_VS, fs: DOME_FS, depthWrite: false, uniforms: { uInv: u(new THREE.Matrix4()), uS: u(this.sun), uMn: u(this.moon), uDisc: u(V()), uMdisc: u(V()), uStars: u(0) } }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 50; this.mesh.layers.enableAll(); this.mesh.onBeforeRender = (r, s, c) => { const m = this.mesh.material; m.uniforms.uInv.value.multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse); m.uniformsNeedUpdate = true; };
    this.face = 0; this.shN = 0; this.irr = V(); this.sunC = V(); return this.mesh;
  },
  dirs() { const lat = .46, H = (this.time - 12) / 12 * Math.PI, d = .12, cd = Math.cos(d), sd = Math.sin(d); this.sun.set(-Math.sin(H) * cd, Math.cos(H) * Math.cos(lat) * cd + Math.sin(lat) * sd, Math.cos(H) * Math.sin(lat) * cd - Math.cos(lat) * sd).normalize(); const Hm = H + Math.PI + .5; this.moon.set(-Math.sin(Hm), Math.cos(Hm) * .82, Math.cos(Hm) * .57 + .1).normalize(); },
  light() { // direct light, exposure and ambient from the same model
    const s = this.sun, y = s.y, c = [0, 0, 0], day = smooth(-.10, -.02, y); trans(R0 + .25, y, c); const att = 1 - this.dark * .93, night = smooth(-.03, -.2, y), mo = this.moon.y > 0 ? smooth(0, .15, this.moon.y) * night : 0; this.night = night;
    if (y > -.035) { G.uSunDir.value.copy(s); if (y < .012) { G.uSunDir.value.y = .012; G.uSunDir.value.normalize(); } G.uSunCol.value.set(c[0] * SUN_E * 1.02, c[1] * SUN_E, c[2] * SUN_E * .96).multiplyScalar(att * smooth(-.035, .01, y)); }
    else { G.uSunDir.value.copy(this.moon); if (G.uSunDir.value.y < .05) G.uSunDir.value.y = .05; G.uSunDir.value.normalize(); G.uSunCol.value.set(.030, .040, .060).multiplyScalar(mo * att); }
    this.sunC.copy(G.uSunCol.value); G.uNight.value = smooth(.03, -.07, y); G.uLamp.value = smooth(.045, -.03, y) * 1.0;
  },
  ambient() {
    const n = 96, r = [0, 0, 0], L = [], E = [0, 0, 0], S = this.sun, cc = clamp(this.cover * 1.1 - .12) * (1 - .35 * (1 - this.dark)); const g = [0, 0, 0]; trans(R0 + 2, S.y, g); const cl = q => (g[q] * SUN_E * (.10 + .10 * Math.max(S.y, 0)) * lerp(1, .22, this.dark) + .0014 * [.7, .85, 1.2][q] * this.night);
    for (let i = 0; i < n; i++) { const y = (i + .5) / n, p = i * 2.399963, q = Math.sqrt(1 - y * y), dx = Math.cos(p) * q, dz = Math.sin(p) * q; radiance(dx, y, dz, S, 9, r); const l = [0, 1, 2].map(k => lerp(r[k] * SUN_E, cl(k), cc) + [.00080, .00108, .00175][k] * this.night + G.uLamp.value * .0016 * [1, .7, .45][k] * (1 - y)); if (G.uDust.value.w > 0) { const D = G.uDust.value; l[0] = lerp(l[0], D.x, D.w * .8); l[1] = lerp(l[1], D.y, D.w * .8); l[2] = lerp(l[2], D.z, D.w * .8); } L.push([dx, y, dz, l]); for (let k = 0; k < 3; k++) E[k] += l[k] * y * TAU / n; }
    const sc = G.uSunCol.value.toArray(), sy = Math.max(G.uSunDir.value.y, 0), alb = [.34, .29, .22], gr = E.map((e, k) => (e + sc[k] * sy * .8) * alb[k] / Math.PI); this.irr.set(E[0], E[1], E[2]); this.ground = gr;
    const co = Array.from({ length: 9 }, () => [0, 0, 0]), K = [.282095, .488603, .488603, .488603, 1.092548, 1.092548, .315392, 1.092548, .546274], A = [Math.PI, 2.094395, 2.094395, 2.094395, .785398, .785398, .785398, .785398, .785398], w = TAU / n;
    const add = (x, y, z, l) => { const b = [1, y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y]; for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) co[i][k] += l[k] * b[i] * w; };
    for (const [x, y, z, l] of L) { add(x, y, z, l); add(x, -y, z, gr); } co.forEach((c, i) => { const f = K[i] * K[i] * A[i] * lerp(1.58, 1.22, this.night); G.uSH.value[i].set(c[0] * f, c[1] * f, c[2] * f); });
    const lumE = .2126 * (E[0] + sc[0] * sy) + .7152 * (E[1] + sc[1] * sy) + .0722 * (E[2] + sc[2] * sy); this.lum = lumE; const L0 = Math.max(lumE * .20 / Math.PI, .0040); this.exposureT = .20 / Math.pow(L0, .86) * lerp(1, .92, this.night);
    this.horizonL = lumE;
  },
  cloudParams(i) { const u = this.cloudM.uniforms, c = [0, 0, 0]; const y = this.sun.y, sunny = y > -.09; trans(R0 + 2.4, sunny ? y : this.moon.y, c); const L = sunny ? this.sun : this.moon, k = sunny ? SUN_E : .022; u.uL.value.copy(L); u.uSunC.value.set(c[0] * k, c[1] * k, c[2] * k * (sunny ? 1 : 1.3)).multiplyScalar(lerp(1, .30, this.dark)); u.uC.value.set(clamp(this.cover), lerp(1, 1.7, this.dark), lerp(.25, .8, this.dark), clamp(.75 - this.dark)); const e = this.irr; u.uAmbT.value.set(e.x, e.y, e.z).multiplyScalar(.40 * lerp(1, .55, this.dark) * lerp(1, 2.6, smooth(.06, -.08, y))); u.uAmbB.value.set(this.ground[0], this.ground[1], this.ground[2]).multiplyScalar(1.7 * lerp(1, .5, this.dark)); const lp = G.uLamp.value * .0045; u.uAmbB.value.x += lp; u.uAmbB.value.y += lp * .68; u.uAmbB.value.z += lp * .4; if (i !== undefined) { u.uSeed.value = this.seed = ((this.seed || 0) + .618034) % 1; u.uOff.value.copy(this.wind); this.ref[i].copy(this.wind); } },
  tiles() { return Q.tiles; },
  drawTile(i, k, n) { // the cloud dome is refreshed a strip at a time
    const w = this.raw.width, h = this.raw.height; if (k >= n) { const d = this.domes[i]; d.scissorTest = true; d.scissor.set(0, (k - n) * h / 8, w, h / 8); d.viewport.set(0, 0, w, h); runPass(this.smoothM, d); d.scissorTest = false; return; }
    const rt = this.raw, tw = Math.ceil(w / (n / 4)), x = (k % (n / 4)) * tw, y = Math.floor(k / (n / 4)) * (h / 4); rt.scissorTest = true; rt.scissor.set(x, y, tw, h / 4); rt.viewport.set(0, 0, w, h); runPass(this.cloudM, rt); rt.scissorTest = false;
  },
  drawLUT() { const u = this.lutM.uniforms, d = lerp(1, .42, this.dark); u.uSE.value.setScalar(SUN_E * d); u.uME.value.set(.55, .72, 1).multiplyScalar(.034 * d * (this.moon.y > -.1 ? 1 : 0)); u.uGlow.value.set(this.glow?.x || -1, 0, this.glow?.y || 0, G.uLamp.value); runPass(this.lutM, this.lut); },
  drawEnv(f) { const F = [[[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]]][f], u = this.envM.uniforms; u.uX.value.fromArray(F[0]); u.uY.value.fromArray(F[1]); u.uZ.value.fromArray(F[2]); const g = this.ground; u.uGr.value.set(g[0], g[1], g[2]); runEnv(this.envM, this.env, f); },
  full() { // everything at once: first frame, or a jump in time or weather
    this.dirs(); this.light(); this.ambient(); this.exposure = this.exposureT; this.drawLUT(); const n = this.tiles(); for (const i of [0, 1]) { this.cloudParams(i); if (i === 0) for (let k = 0; k < n + 8; k++) this.drawTile(0, k, n); } this.cur = 0; this.tile = 0; this.setDomes(0, 0, 0); for (let f = 0; f < 6; f++) this.drawEnv(f); this.publish();
  },
  setDomes(a, b, t) { G.tDomeA.value = this.domes[a].texture; G.tDomeB.value = this.domes[b].texture; G.uDome.value.z = t; this.ab = [a, b]; },
  publish() { const [a, b] = this.ab, w = this.wind; G.uDomeT.value.set(w.x - this.ref[a].x, w.y - this.ref[a].y, w.x - this.ref[b].x, w.y - this.ref[b].y); G.uCloud.value.set(clamp(this.cover), lerp(.62, .25, this.dark) * smooth(.02, .16, G.uSunDir.value.y), w.x, w.y); const m = this.mesh.material.uniforms, s = this.sunC, k = smooth(-.03, .0, this.sun.y) * 260 * (1 - this.dark); m.uDisc.value.set(s.x * k, s.y * k, s.z * k); m.uMdisc.value.set(.30, .31, .33).multiplyScalar(lerp(1, .5, 1 - this.night)); m.uStars.value = this.night * (1 - this.dark * .9); },
  update(dt, fr) {
    this.time = (this.time + dt * this.speed / 60) % 24; this.cover = lerp(this.cover, this.coverT, 1 - Math.exp(-dt * .35)); this.dark = lerp(this.dark, this.darkT, 1 - Math.exp(-dt * .35)); const wv = 14 * (1 + this.dark); this.wind.x += G.uWind.value.x * wv * dt; this.wind.y += G.uWind.value.y * wv * dt;
    this.dirs(); this.light(); if (fr % 12 === 0) this.ambient(); if (fr % 3 === 0) this.drawLUT(); this.exposure = lerp(this.exposure, this.exposureT, 1 - Math.exp(-dt * 1.6));
    const n = this.tiles(), nx = [0, 1, 2].find(i => !this.ab.includes(i)); if (this.tile === 0) { this.next = nx; this.cloudParams(this.next); } this.drawTile(this.next, this.tile, n); this.tile++; G.uDome.value.z = Math.min(1, this.tile / (n + 8) * 1.02);
    if (this.tile >= n + 8) { const b = this.ab[1]; this.setDomes(b, this.next, 0); this.tile = 0; }
    if (fr % 4 === 0) { this.drawEnv(this.face); this.face = (this.face + 1) % 6; } this.publish();
  },
};
// cube faces need their own call because the shared pass helper only knows flat targets
const cs = new THREE.Scene(), cc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), cm = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); cm.frustumCulled = false; cs.add(cm);
function runEnv(m, rt, f) { cm.material = m; renderer.setRenderTarget(rt, f); renderer.render(cs, cc); }
