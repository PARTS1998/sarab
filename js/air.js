// Light that can be seen in the air: cones under the street lamps, car beams, colour around lit signs, and sun shafts between buildings and palms.
import { THREE, G, Q, HALF, target, pass, runPass, smooth } from './core.js';
import { mat } from './glsl.js';
import { Lights } from './lights.js';
import { Street } from './street.js';

const FS = /* glsl */`
in vec2 vUv; uniform sampler2D tD; uniform mat4 uInv; uniform vec4 uA[NL],uB[NL],uC[NL]; uniform int uN; uniform vec4 uAir;
float b2(vec2 a){ a=floor(a); return fract(a.x*.5+a.y*a.y*.75); }
float shOne(vec3 P){ for(int i=0;i<CASC;i++){ vec3 q=(uShM[i]*vec4(P,1.)).xyz; vec2 e=abs(q.xy-.5); if(max(e.x,e.y)<.488&&q.z<1.) return shTap(vec2((q.x+float(i))/float(CASC),q.y),q.z-.0002); } return 1.; }
void main(){
  float z=texture(tD,vUv).r; vec4 h=uInv*vec4(vUv*2.-1.,min(z,.999999)*2.-1.,1.); vec3 p=h.xyz/h.w; float D=length(p); vec3 V=p/D; D=z>=.99999?900.:min(D,900.); float T=min(D,uAir.z),j=fract(b2(gl_FragCoord.xy*.5)*.25+b2(gl_FragCoord.xy)+uJit.x*.38197); vec3 c=vec3(0);
  // each light: how much of its cone the line of sight passes through, with the samples placed where the light is strongest
  for(int i=0;i<uN;i++){ vec3 L=uA[i].xyz; float R=uA[i].w,tc=dot(L,V),h2=dot(L,L)-tc*tc; if(h2>R*R) continue; float hh=sqrt(max(h2,.06)),e=sqrt(R*R-h2),t0=max(tc-e,0.),t1=min(tc+e,T); if(t1<=t0) continue;
    float a0=atan((t0-tc)/hh),a1=atan((t1-tc)/hh),s=0.; for(int k=0;k<STEPS;k++){ float t=tc+hh*tan(mix(a0,a1,(float(k)+fract(j+float(i)*.618))/float(STEPS))); vec3 d=V*t-L; float l=length(d),w=smoothstep(uB[i].w,uC[i].w,dot(d,uC[i].xyz)/max(l,.01))*smoothstep(R,R*.2,l); if(w>.003){ vec3 P=uCam+V*t; w*=.62+.76*vn(P.xz*.42+vec2(P.y*.55-uTime*.13,uTime*.09)); } s+=w; }
    c+=uB[i].rgb*s*(a1-a0)/(hh*float(STEPS)); }
  // the player's own beams
  if(uHeadD[0].w>0.&&uAir.w>0.){ vec3 P0=uHeadP[0].xyz-uCam,H=uHeadD[0].xyz; float dz=dot(V,H),z0=-dot(P0,H),ta=0.,tb=T; if(abs(dz)>1e-4){ float u=(.25-z0)/dz,v=(30.-z0)/dz; ta=max(ta,min(u,v)); tb=min(tb,max(u,v)); } else if(z0<.25||z0>30.) tb=0.;
    if(tb>ta){ vec3 rt=normalize(vec3(-H.z,0.,H.x)),up=cross(rt,H); float s=0.; for(int k=0;k<BEAM;k++){ vec3 q=V*mix(ta,tb,(float(k)+j)/float(BEAM))-P0; float f=dot(q,H); vec2 a=vec2(dot(q,rt),dot(q,up)),o=vec2(uHeadP[0].w,0.); s+=(beamShape((a-o)/f)+beamShape((a+o)/f))/(1.+f*f*.022)*smoothstep(30.,18.,f); } c+=uHeadC*vec3(1.,.98,.955)*uHeadD[0].w*s*(tb-ta)/float(BEAM)*uAir.w; } }
  #if SHAFT>0
  if(uAir.y>0.){ float g=.74,m=dot(V,uSunDir),ph=(1.-g*g)/(12.566*pow(1.+g*g-2.*g*m,1.5)),S=min(D,230.),s=0.; for(int k=0;k<SHAFT;k++){ float x=(float(k)+j)/float(SHAFT),t=S*x*x; s+=(shOne(uCam+V*t)-.42)*2.*x*exp(-t*.0045); } c+=uSunCol*ph*max(s,0.)*S/float(SHAFT)*uAir.y*cloudVis(uCam+V*60.)*hillVis(uCam); }
  #endif
  o_=vec4(min(c,vec3(60.)),D);
}`;
// laying the small air picture over the large one without crossing the edges of things
export const AIR_UP = 'uniform sampler2D tAir; uniform vec2 uAirR; vec3 airUp(vec2 uv,float d){ vec2 p=uv*uAirR-.5,b=floor(p),f=p-b; vec3 s=vec3(0); float w=0.; for(int i=0;i<4;i++){ ivec2 o=ivec2(i&1,i>>1); vec4 a=texelFetch(tAir,clamp(ivec2(b)+o,ivec2(0),ivec2(uAirR)-1),0); float k=((o.x==0?1.-f.x:f.x)*(o.y==0?1.-f.y:f.y)+.03)/(.05+abs(a.a-d)/max(d,1.)); s+=a.rgb*k; w+=k; } return s/w; }\n';

// the samples are scattered in small squares of 4 x 4 points; averaging one square takes the grain out
const BLUR = 'uniform sampler2D t; uniform vec2 r; void main(){ ivec2 b=ivec2(gl_FragCoord.xy),m=ivec2(r)-1; vec4 c=texelFetch(t,b,0); vec3 s=vec3(0); float w=0.; for(int y=-2;y<2;y++) for(int x=-2;x<2;x++){ vec4 a=texelFetch(t,clamp(b+ivec2(x,y),ivec2(0),m),0); float k=1./(.03+abs(a.a-c.a)/max(c.a,1.)); s+=a.rgb*k; w+=k; } o=vec4(s/w,c.a); }';
const NL = 28, u = v => ({ value: v });
export const Air = {
  init() {
    if (!Q.air) return; const V = () => Array.from({ length: NL }, () => new THREE.Vector4()), hi = Q.air >= .5; this.A = V(); this.B = V(); this.C = V();
    this.m = mat({ name: 'air', vs: 'in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fs: FS, depthTest: false, depthWrite: false, defines: { NL, STEPS: hi ? 3 : 2, BEAM: hi ? 9 : 6, SHAFT: hi ? 14 : 8 }, uniforms: { tD: u(null), uInv: u(new THREE.Matrix4()), uA: u(this.A), uB: u(this.B), uC: u(this.C), uN: u(0), uAir: u(new THREE.Vector4()) } });
    this.b = pass(BLUR, { t: u(null), r: u(new THREE.Vector2()) });
    // lit signs by map cell
    this.map = new Map(); for (const s of Street.haze) { const k = Math.floor((s[0] + HALF) / 48) + Math.floor((s[2] + HALF) / 48) * 256; let l = this.map.get(k); if (!l) this.map.set(k, l = []); l.push(s); }
  },
  size(w, h) { if (!Q.air) return; const a = Math.max(16, Math.round(w * Q.air)), b = Math.max(16, Math.round(h * Q.air)); if (this.rt?.width === a && this.rt.height === b) return; this.rt?.dispose(); this.r0?.dispose(); const mk = () => target(a, b, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.rt = mk(); this.r0 = mk(); this.b.uniforms.t.value = this.r0.texture; this.b.uniforms.r.value.set(a, b); },
  // o: {depth, cars, sun: strength of the shafts, out: 1 in the open, 0 inside a room}
  render(cam, o) {
    if (!this.rt) return; const U = this.m.uniforms, p = cam.position, e = cam.matrixWorld.elements, fx = -e[8], fz = -e[10], fl = Math.hypot(fx, fz) || 1, dx = fx / fl, dz = fz / fl, rain = G.uRain.value, thick = 1 + .9 * rain + 3 * G.uDust.value.w, thin = (1 + .25 * rain) / thick, L = [], lamp = G.uLamp.value * o.out; let n = 0;
    if (lamp > .01) {
      const at = (x, y, z, r, col, k, ax, ay, az, c0, c1, far) => { const X = x - p.x, Y = y - p.y, Z = z - p.z, d = Math.hypot(X, Y, Z), a = X * dx + Z * dz; if (d > far || a < -r) return; L.push([d - (a > 0 ? 0 : 30), X, Y, Z, r, col, k * smooth(far, far * .72, d), ax, ay, az, c0, c1]); };
      const ca = Math.floor((p.x + HALF + dx * 34) / 48), cb = Math.floor((p.z + HALF + dz * 34) / 48); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const k = ca + i + (cb + j) * 256; for (const q of Lights.map.get(k) || []) { const h = Lights.heads[q]; at(h.x, h.y, h.z, 11.5, h.w ? WARM : COOL, .023 * lamp, 0, -1, 0, .30, .95, 108); } for (const s of this.map.get(k) || []) at(s[0], s[1], s[2], s[3], s[4], .0058 * lamp * thin, 0, 0, 0, -3, -2, 60); }
      for (const c of o.cars || []) { if (c.hit || c.lit === 0) continue; const s = Math.sin(c.yaw), k = -Math.cos(c.yaw), l = c.T.L / 2; at(c.x + s * l, c.y + .72, c.z + k * l, 15, HEAD, .020 * lamp, s * .998, -.055, k * .998, .90, .988, 85); }
      L.sort((a, b) => a[0] - b[0]); n = Math.min(L.length, Q.air >= .5 ? NL : 14); for (let i = 0; i < n; i++) { const [, X, Y, Z, r, c, k, ax, ay, az, c0, c1] = L[i]; this.A[i].set(X, Y, Z, r); this.B[i].set(c[0] * k * thick, c[1] * k * thick, c[2] * k * thick, c0); this.C[i].set(ax, ay, az, c1); }
    }
    U.uN.value = n; U.uAir.value.set(thick, o.sun * thick * o.out, 170, .0011 * thick * o.out); U.tD.value = o.depth; U.uInv.value.copy(cam.matrixWorld).setPosition(0, 0, 0).multiply(cam.projectionMatrixInverse); runPass(this.m, this.r0); runPass(this.b, this.rt); this.n = n;
  },
};
const WARM = [1, .66, .36], COOL = [.86, .90, 1], HEAD = [1, .93, .80];
