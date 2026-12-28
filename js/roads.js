// Highway, mountain pass and desert track: smooth ribbons with painted markings, rails, bridge, tunnel, lamps and signs.
import { THREE, G, Q, TAU, HALF, clamp, lerp, smooth, rng, loadJSON, toGeo, fuse } from './core.js';
import { mat, depthMat } from './glsl.js';
import { Terrain } from './terrain.js';

export const CITY = { x0: -2192, x1: -952, z0: 232, z1: 1448, y: 5, ox: -2160, oz: 240, p: 120, n: 10, half: 8 };
export const inCity = (x, z, m = 0) => x > CITY.x0 - m && x < CITY.x1 + m && z > CITY.z0 - m && z < CITY.z1 + m;
const KIND = { hwy: 0, pass: 1, trk: 2, sth: 0, can: 2 };

const pack4 = n => { const o = new Int8Array(n.length / 3 * 4); for (let i = 0, j = 0; i < n.length; i += 3, j += 4) { o[j] = Math.round(clamp(n[i], -1, 1) * 127); o[j + 1] = Math.round(clamp(n[i + 1], -1, 1) * 127); o[j + 2] = Math.round(clamp(n[i + 2], -1, 1) * 127); } return o; };
// growing buffers for merged static meshes
export class Mesh {
  constructor(extra = {}) { this.p = []; this.n = []; this.u = []; this.i = []; this.c = []; this.k = 0; Object.assign(this, extra); }
  v(x, y, z, nx, ny, nz, a = 0, b = 0, c = 0, d = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(a, b, c, d); return this.k++; }
  q(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // box from centre, half sizes and yaw; faces: which sides to keep
  box(x, y, z, hx, hy, hz, yaw = 0, m = 0, o = {}) { const c = Math.cos(yaw), s = Math.sin(yaw), F = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]; for (let f = 0; f < 6; f++) { if (o.noBottom && f === 5) continue; const [a, b, d] = F[f], nx = a * c + d * s, nz = -a * s + d * c, t = Math.abs(b) ? [1, 0, 0] : [d, 0, -a], w = Math.abs(b) ? [0, 0, -b] : [0, 1, 0], id = []; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { let lx = (a + t[0] * i + w[0] * j) * hx, ly = (b + t[1] * i + w[1] * j) * hy, lz = (d + t[2] * i + w[2] * j) * hz; if (o.taper && ly > 0) { lx *= o.taper; lz *= o.taper; } id.push(this.v(x + lx * c + lz * s, y + ly, z - lx * s + lz * c, nx, b, nz, (i * .5 + .5) * 2 * (Math.abs(a) ? hz : hx), (j * .5 + .5) * 2 * (Math.abs(b) ? hz : hy), m, o.d || 0)); } this.q(...id); } }
  // tube along a list of points
  tube(P, r, seg = 6, m = 0, d = 0) { let prev = null, L = 0; for (let i = 0; i < P.length; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...t) || 1; t = t.map(v => v / l); let n = Math.abs(t[1]) > .95 ? [1, 0, 0] : [t[2], 0, -t[0]]; const nl = Math.hypot(...n); n = n.map(v => v / nl); const bt = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]], R = Array.isArray(r) ? r[i] : r, ring = []; if (i) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]); for (let k = 0; k <= seg; k++) { const an = k / seg * TAU, c = Math.cos(an), s = Math.sin(an), x = n[0] * c + bt[0] * s, y = n[1] * c + bt[1] * s, z = n[2] * c + bt[2] * s; ring.push(this.v(P[i][0] + x * R, P[i][1] + y * R, P[i][2] + z * R, x, y, z, k / seg * TAU * R, L, m, d)); } if (prev) for (let k = 0; k < seg; k++) this.q(prev[k], ring[k], ring[k + 1], prev[k + 1]); prev = ring; } }
  geo() { const g = toGeo({ position: [new Float32Array(this.p), 3], normal: [pack4(this.n), 4, true], uv: [new Float32Array(this.u), 4] }, this.k > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i)); g.computeBoundingSphere(); this.p = this.n = this.u = this.i = null; return g; }
}

const VS = 'in vec3 position,normal; in vec4 uv; out vec3 vP,vN; out vec4 vU; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; vN=normal; vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }';
export const TUNNEL_LIGHT = /* glsl */`
vec3 tunnelLight(float u,float h,float v,vec3 n){ vec3 e=vec3(.030,.022,.014); for(int k=0;k<2;k++){ float x=k==0?-4.6:4.6; for(int j=-1;j<=1;j++){ vec3 L=vec3(x-u,6.7-h,(floor(v/11.+.5)+float(j))*11.-v); float d2=dot(L,L); L/=sqrt(d2); e+=vec3(1.,.70,.40)*max(dot(n,L),0.)*max(L.y+.25,.15)*30./(d2+5.); } } return e*.30; }`;
const ROAD_FS = /* glsl */`
in vec3 vP,vN; in vec4 vU; uniform highp sampler2D tHeight; uniform sampler2D tMacro,tSplat,tWear; uniform sampler2DArray tDet,tDetN; uniform float uHeat;
${TUNNEL_LIGHT}
vec3 dn(vec4 t){ vec2 n=t.xy*2.-1.; return vec3(n,sqrt(max(0.,1.-dot(n,n)))); }
float ln(float x,float w,float aa){ return smoothstep(w*.5+aa,w*.5-aa,abs(x))*min(1.,w/(aa*1.6)+.12); }
float dash(float v,float on,float per,float aa){ float f=abs(fract(v/per)-.5)*per; return smoothstep(on*.5+aa,on*.5-aa,f); }
void main(){
  
  float u=vU.x,v=vU.y,kind=floor(vU.z+.01),curve=fract(vU.z+.01)*2.,ins=vU.w; vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN);
  float w=kind<.5?9.:kind<1.5?4.6:3.6; float au=abs(u); vec2 uv=vP.xz/9216.+.5;
  vec4 w1=texture(tWear,vP.xz/32.),w2=texture(tWear,vP.xz/187.+.37); vec4 sp=texture(tSplat,uv); vec3 mac=texture(tMacro,uv).rgb; mac*=mac; float brg=smoothstep(1.2,3.5,vP.y-texelFetch(tHeight,clamp(ivec2((vP.xz+4608.)/3.),0,3071),0).r),desert=sp.b*(1.-brg);
  float aax=fwidth(u)*.8+.003,aav=fwidth(v)*.8+.004;
  vec3 g=texture(tDet,vec3(vP.xz/2.7,2.)).rgb/vec3(.146,.125,.096); vec4 gn=texture(tDetN,vec3(vP.xz/2.7,2.)); vec3 sandC=mac*mix(g,vec3(1.),desert*.4)*1.03; vec3 gv=texture(tDet,vec3(vP.xz/3.1,1.)).rgb/vec3(.138,.127,.107); vec3 grav=mix(mac,vec3(.16,.135,.11),.45)*gv;
  vec3 alb; float rough; vec3 n=dn(gn)*vec3(.7,.7,1.); float e=au-w+(w1.b-.5)*.34+(w2.b-.5)*.26; float mark=0.;
  if(kind<1.5){
    // asphalt: stones, patched areas, sealed cracks, polished wheel tracks, oil line
    vec3 as=texture(tDet,vec3(vP.xz/1.7,4.)).rgb; vec4 an=texture(tDetN,vec3(vP.xz/1.7,4.)); float age=kind<.5?.35:.75; float lane=kind<.5?abs(abs(au-3.9)-1.85):abs(au-1.95);
    float tone=mix(.80,1.32,w2.g)*mix(.86,1.16,w1.g)*mix(.86,1.28,age);
    float cell=floor(v/43.+h11(floor(u/3.7+9.)*7.3)*5.); float pat=step(.80,h11(cell*13.7+floor(u/3.7+9.)*3.1))*step(ins,.5); tone*=mix(1.,.72,pat);
    float track=exp(-pow((lane-.82)/.30,2.)); tone*=1.-.17*track; float oil=exp(-lane*lane/.10); tone*=1.-.13*oil*w1.g*1.4;
    alb=as*tone*.86; rough=mix(.86,.70,track*.8+pat*.2)-.1*oil; n=dn(an)*vec3(.44,.44,1.); float cr=smoothstep(.25,.8,w1.r*smoothstep(.35,.7,w2.g+age*.3))*(1.-pat); alb*=1.-.62*cr; n.xy*=1.-cr*.7;
    // paint
    float wearP=smoothstep(.10,.50,w1.g*.7+w1.b*.55-age*.10); vec3 pc=vec3(.74,.73,.68); float m=0.;
    if(kind<.5){ m=ln(au-7.6,.16,aax); m=max(m,ln(au-3.95,.14,aax)*dash(v,4.,12.,aav)); float y=ln(au-.15,.12,aax); if(y>m){ pc=vec3(.72,.46,.07); m=y; } }
    else { m=ln(au-3.95,.13,aax); float so=smoothstep(.25,.4,curve); float y=max(ln(u,.13,aax)*dash(v,3.,9.,aav)*(1.-so),ln(au-.14,.11,aax)*so); if(y>m){ pc=vec3(.72,.46,.07); m=y; } }
    mark=m*wearP*.92; alb=mix(alb,pc*mix(.72,1.,w1.g),mark); rough=mix(rough,.52,mark); n.xy*=1.-.6*mark;
    float sh=smoothstep(-.05,.10,mix(e,au-w-.12,brg)); if(brg>.01) grav=mix(grav,texture(tDet,vec3(vP.xz/3.,5.)).rgb*.95,brg); alb=mix(alb,grav,sh); n=mix(n,mix(dn(gn),vec3(0.,0.,1.),brg),sh); rough=mix(rough,.95,sh);
    float drift=smoothstep(-1.9,.55,e+(w2.b-.5)*3.4+(w1.b-.5)*1.5)*smoothstep(.15,.6,desert)*(1.-ins); float dust=smoothstep(-6.,.6,e)*.20*desert; alb=mix(alb,sandC,sat(drift*.96+dust)); rough=mix(rough,.95,drift); n=mix(n,dn(gn)*vec3(.6,.6,1.),drift); mark*=1.-drift;
    // sand snakes blown over the road
    if(desert>.2&&ins<.5){ vec2 q=vec2(dot(vP.xz,uWind),dot(vP.xz,vec2(-uWind.y,uWind.x))); float s1=vn(vec2(q.x*.05-uTime*1.15,q.y*.62+vn(q*.09-uTime*.3)*2.4)); float s2=vn(vec2(q.x*.10-uTime*1.9,q.y*1.3+3.)); float sn=smoothstep(.56,.95,s1*.7+s2*.42)*desert*.55*(1.-uWet); alb=mix(alb,sandC*1.1,sn); }
    // glass studs between lanes answer the headlights
  } else {
    float rut=exp(-pow((au-.92)/.36,2.)); float mid=exp(-u*u/.10); vec3 dirt=mix(mac*1.12,vec3(.30,.225,.15),.35)*mix(g,gv,.35); alb=dirt*(1.-.20*rut)*(.9+.2*w1.g); alb=mix(alb,mac*gv*.95,mid*.35); float ed=smoothstep(-.7,.9,e+(w2.b-.5)*1.6); alb=mix(alb,mac*g,ed); rough=.95; n=dn(gn)*vec3(1.-.55*rut,1.-.55*rut,1.); }
  vec3 Nn=normalize(N+vec3(n.x,0.,n.y)*1.0*smoothstep(260.,20.,dist)+vec3(n.x,0.,n.y)*.12);
  // water: film everywhere, puddles in the low spots
  float pud=0.; if(uWet>.01&&kind<1.5){ float lo=smoothstep(.52,.74,w2.b*.6+w1.g*.5+(.5-abs(fract(au/3.7)-.5))*.12); pud=lo*smoothstep(.25,.9,uWet)*(1.-ins)*smoothstep(w+.4,w-.6,au); float wt=uWet*(1.-ins); alb*=mix(1.,.44,wt*(1.-mark*.5)); rough=mix(rough,.26,wt*.85); rough=mix(rough,.045,pud); vec3 rp=uRain>.02&&dist<45.?ripples(vP.xz,.5*uRain*smoothstep(45.,10.,dist)):vec3(0,1,0); Nn=normalize(mix(Nn,normalize(N+vec3(rp.x,0,rp.z)),mix(wt*.55,1.,pud))); }
  float sun=ins>.98?0.:sunVis(vP+vec3(0,.02,0),N)*(1.-ins); float ao=carAO(vP);
  vec3 c=lit(vP,Nn,V,alb,rough,0.,ao*(1.-ins*.97),sun,1.+pud*.3);
  if(mark>.02&&uHeadD[0].w>0.){ vec3 q=vP-uHeadP[0].xyz; float z=dot(q,uHeadD[0].xyz); if(z>1.) c+=pcHead(q,z)*mark*vec3(1.,.97,.9); }
  if(ins>.01){ vec3 te=tunnelLight(u,0.,v,Nn); float a2=ao*mix(ao,1.,.35); c+=alb/PI*te*ins*a2+te*(.02+.25*pow(1.-sat(dot(V,N)),5.))*ins*.5*a2; }
  if(uRefl.x>.5&&uWet>.02&&ins<.5){ vec2 sc=reflUV(vP,Nn.xz*vec2(.06,.10)); float fr=.03+.97*pow(1.-sat(dot(V,normalize(mix(Nn,N,.6)))),5.); float wt=uWet*smoothstep(1.6,.4,abs(vP.y-uRefl.y)); vec3 rf=textureLod(tRefl,sc,mix(3.4,.4,pud)).rgb; c=mix(c,rf,fr*wt*mix(.62,.96,pud)); }
  float mir=smoothstep(.0135,.0045,V.y)*smoothstep(90.,210.,dist)*uHeat*(1.-uWet)*(1.-ins); if(mir>.0){ vec3 r=vec3(-V.x,abs(V.y)+.004+.004*sin(uTime*5.+u*2.+v*.13),-V.z); c=mix(c,skyLow(normalize(r)),mir*.85); }
  o_=vec4(applyFog(c,vP),1.);
}`.replace('vec3 dn(vec4', 'vec3 pcHead(vec3 q,float z){ vec3 D=uHeadD[0].xyz; vec3 rt=normalize(vec3(-D.z,0.,D.x)),up=cross(rt,D); vec2 a=vec2(dot(q,rt),dot(q,up))/z; return vec3(beamShape(a)*uHeadD[0].w*.10/(1.+z*z*.0010)); }\nvec3 dn(vec4');

// generic painted / concrete / metal surface for rails, bridge, tunnel and street furniture; uv.z picks the material
export const PROP_FS = /* glsl */`
in vec3 vP,vN; in vec4 vU; uniform sampler2DArray tDet,tDetN; uniform sampler2D tWear;
${TUNNEL_LIGHT}
void main(){
  
  vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; float m=vU.z; float ins=0.; vec3 alb=vec3(.4); float r=.6,mt=0.; vec3 em=vec3(0); vec3 an=abs(N); vec2 q=an.y>.6?vP.xz:an.x>an.z?vP.zy:vP.xy; vec4 w1=texture(tWear,q/9.);
  if(m<.5){ vec3 c=texture(tDet,vec3(q/3.6,5.)).rgb; alb=c*1.25*mix(.8,1.08,w1.g); r=.78; float st=smoothstep(.45,.9,w1.b)*smoothstep(.2,.9,1.-an.y); alb*=1.-.22*st; vec2 n=texture(tDetN,vec3(q/3.6,5.)).xy-.5; N=normalize(N+(an.y>.6?vec3(n.x,0,n.y):an.x>an.z?vec3(0,n.y,n.x):vec3(n.x,n.y,0))*.7); } // concrete
  else if(m<1.5){ alb=vec3(.52,.53,.54)*mix(.78,1.06,w1.g); r=mix(.34,.55,w1.b); mt=.85; } // galvanised steel
  else if(m<2.5){ alb=vec3(.66,.67,.68); r=.42; } // painted light grey
  else if(m<3.5){ alb=vec3(.045,.047,.05); r=.5; } // dark metal
  else if(m<4.5){ float s=step(.5,fract((vU.x+vU.y)*.9)); alb=mix(vec3(.7,.05,.03),vec3(.75),s); r=.5; em=alb*.0; } // red and white
  else if(m<5.5){ alb=vec3(.72,.73,.74); r=.35; float k=.5+.5*sin(vU.y*.05-uTime*.7+vP.x*.01); em=mix(vec3(.05,.35,1.),vec3(.0,.9,.75),k)*uNight*.34; } // bridge cables with lights
  else if(m<6.5){ ins=vU.w; float h=vU.y; vec3 c=texture(tDet,vec3(q/4.,5.)).rgb*1.15; float jn=abs(fract(vU.x/5.5)-.5)*5.5; alb=c*mix(.86,1.04,w1.g)*mix(.45,1.,smoothstep(.02,.05,jn))*mix(.80,1.,smoothstep(.0,1.2,h-3.1)); r=.7; if(h<3.1){ vec2 tl=vec2(vU.x/1.2,h/.62); vec2 f=abs(fract(tl)-.5); float gr=smoothstep(.485,.47,max(f.x,f.y)); alb=mix(vec3(.25),vec3(.66,.65,.60)*(.93+.07*h21(floor(tl))),gr); r=mix(.7,.16,gr); } if(h>3.02&&h<3.2) alb=vec3(.70,.42,.05);
    float x=dot(vP-vec3(0.),vec3(0)); vec3 te=tunnelLight(vN.y<-.2?0.:(h>4.5?3.:8.6),h,vU.x,vec3(-.35,.35,0.)); c=alb/PI*te*1.5; float ly=abs(fract(vU.x/11.+.5)-.5)*11.; vec3 R=reflect(-V,N); c+=te*(.03+.5*pow(1.-sat(dot(V,N)),5.))*(1.-r)*1.2; vec3 o=lit(vP,N,V,alb,r,0.,.12,sunVis(vP,N),1.); o_=vec4(applyFog(mix(o,c,ins),vP),1.); return; } // tunnel lining
  else if(m<7.5){ alb=vec3(.9); em=vec3(1.,.80,.55)*mix(.35,1.,vU.w)*2.6; } // tunnel lamp
  else if(m<8.5){ alb=vec3(.85); em=vec3(1.,.83,.60)*uLamp*5.5; } // street lamp glass
  else if(m<9.5){ alb=vec3(.5,.02,.02); em=vec3(1.,.02,.01)*uNight*(.5+.5*step(.0,sin(uTime*2.2)))*7.; } // aviation light
  else if(m<10.5){ alb=vec3(.80,.79,.75); r=.55; } // white paint / plaster
  else { alb=vec3(.10,.25,.08); r=.8; }
  float wt=uWet*sat(N.y+.3); alb*=mix(1.,.7,wt); r=mix(r,.2,wt*.6);
  float s=sunVis(vP,N); vec3 c=lit(vP,N,V,alb,r,mt,mix(.75,1.,sat(N.y*.5+.5)),s,1.)+em; o_=vec4(applyFog(c,vP),1.);
}`;
// stay cables: far away they are thinner than a pixel, so keep about one pixel of width and fade them instead of letting them break into dots
const WIRE_VS = 'in vec3 position,normal; in vec4 uv; out vec3 vP,vN; out vec4 vU; out vec2 vA; uniform vec2 uRes; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; vec4 q=viewMatrix*vec4(vP,1.); float px=max(-q.z,.1)*2./(projectionMatrix[1][1]*uRes.y),w=max(.085,px); vA=vec2(.085/w,clamp((.085/px-1.5)/3.,0.,1.)); vP+=normal*(w-.085); vN=normal; vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }';
// one shade across the whole width while the wire is only a pixel or two wide
const WIRE_FS = PROP_FS.replace('in vec4 vU;', 'in vec4 vU; in vec2 vA;').replace('vec3 N=normalize(vN);', 'vec3 N=normalize(mix(normalize(V+uSunDir*.6),normalize(vN),vA.y));').replace('o_=vec4(applyFog(c,vP),1.);\n}', 'o_=vec4(applyFog(c,vP),sat(vA.x*1.2));\n}');
let wireMat; const getWireMat = () => wireMat || (wireMat = mat({ name: 'wires', vs: WIRE_VS, fs: WIRE_FS, side: THREE.FrontSide, transparent: true }));
export const PROP_VS = VS;
let propMat, propDepth; export const getPropMat = () => propMat || (propMat = mat({ name: 'props', vs: VS, fs: PROP_FS, side: THREE.DoubleSide }));
export const getPropDepth = () => propDepth || (propDepth = depthMat('in vec3 position; void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }'));

export const Roads = {
  list: [], lamps: [], rails: [], signs: [], heat: { value: 0 },
  async load() { this.raw = await loadJSON('roads.json'); },
  init(shadow) {
    const D = this.raw, grp = new THREE.Group(); this.oasis = D.oasis; this.view = D.viewpoint;
    for (const r of D.roads) { // resample to an even 5 m (3 m on the tight pass)
      const P = r.pts, st = r.w > 6 ? 6 : 3.2, S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const n = Math.round(S[S.length - 1] / st), o = { id: r.id, kind: KIND[r.id], w: r.w, n: n + 1, L: S[S.length - 1], x: new Float32Array(n + 1), y: new Float32Array(n + 1), z: new Float32Array(n + 1), s: new Float32Array(n + 1), tx: new Float32Array(n + 1), tz: new Float32Array(n + 1), k: new Float32Array(n + 1), b: new Float32Array(n + 1), f: new Uint8Array(n + 1) }; let j = 0;
      const cr = (a, b, c, d, t) => .5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      for (let i = 0; i <= n; i++) { const s = i / n * o.L; while (j < P.length - 2 && S[j + 1] < s) j++; const t = (s - S[j]) / (S[j + 1] - S[j] || 1), A = P[Math.max(0, j - 1)], B = P[j], C = P[j + 1], E = P[Math.min(P.length - 1, j + 2)]; o.x[i] = cr(A[0], B[0], C[0], E[0], t); o.z[i] = cr(A[1], B[1], C[1], E[1], t); o.y[i] = cr(A[2], B[2], C[2], E[2], t); o.s[i] = s; o.f[i] = t < .5 ? B[3] : C[3]; }
      for (let i = 0; i <= n; i++) { const a = Math.max(0, i - 1), b = Math.min(n, i + 1), dx = o.x[b] - o.x[a], dz = o.z[b] - o.z[a], l = Math.hypot(dx, dz); o.tx[i] = dx / l; o.tz[i] = dz / l; }
      for (let i = 1; i < n; i++) o.k[i] = (o.tx[i - 1] * o.tz[i + 1] - o.tz[i - 1] * o.tx[i + 1]) / (o.s[i + 1] - o.s[i - 1]); for (let q = 0; q < 10; q++) for (let i = 1; i < n; i++) o.k[i] = (o.k[i - 1] + o.k[i] * 2 + o.k[i + 1]) / 4;
      for (let i = 0; i <= n; i++) o.b[i] = KIND[r.id] > 1 ? 0 : clamp(o.k[i] * (r.w > 6 ? 14 : 2.2), -.055, .055) * smooth(0, 60, Math.min(o.s[i], o.L - o.s[i])); this.list.push(o);
    }
    // lookup grid so any position finds its road quickly
    this.cs = 24; this.gn = Math.ceil(HALF * 2 / this.cs); this.grid = new Map(); this.list.forEach((r, ri) => { for (let i = 0; i < r.n - 1; i++) { const R = r.w + 4, x0 = Math.min(r.x[i], r.x[i + 1]) - R, x1 = Math.max(r.x[i], r.x[i + 1]) + R, z0 = Math.min(r.z[i], r.z[i + 1]) - R, z1 = Math.max(r.z[i], r.z[i + 1]) + R; for (let a = Math.floor((x0 + HALF) / this.cs); a <= Math.floor((x1 + HALF) / this.cs); a++) for (let b = Math.floor((z0 + HALF) / this.cs); b <= Math.floor((z1 + HALF) / this.cs); b++) { const k = b * this.gn + a; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(ri << 16 | i); } } });
    const [H, P, T] = this.list; this.roadMat = mat({ name: 'road', vs: VS, fs: ROAD_FS, uniforms: { uHeat: this.heat }, offset: -1 });
    for (const r of this.list) this.ribbon(r, grp); for (const o of fuse(grp.children.filter(q => q.material === this.roadMat))) { o.layers.disable(3); o.layers.enable(6); } this.bridge(H, grp, shadow); this.tunnel(H, grp); this.guards(grp, shadow); for (const o of fuse(this.railMeshes || [], 1200)) shadow?.still(new THREE.Mesh(o.geometry, getPropDepth()), [0, 1, 2], 150); this.lights(H); return grp;
  },
  ribbon(r, grp) {
    const w = r.w, off = r.kind > 1 ? [-w - 2.4, -w, -w / 2, 0, w / 2, w, w + 2.4] : [-w - 2.8, -w - 1.3, -w, -w * .5, 0, w * .5, w, w + 1.3, w + 2.8], step = r.w > 6 ? 36 : 44, me = this.list.indexOf(r); const skip = i => { for (let k = 0; k < me; k++) { const q = this.on(k, r.x[i], r.z[i]); if (q && Math.abs(q.u) < q.r.w - (q.r.w > 6 ? .6 : .4)) return true; } return false; };
    let a0 = 0, b0 = r.n - 1; if (me) { while (skip(a0)) a0++; while (skip(b0)) b0--; }
    for (let a = a0; a < b0; a += step) { const b = Math.min(b0, a + step), m = new Mesh(); let prev = null; for (let i = a; i <= b; i++) { const nx = -r.tz[i], nz = r.tx[i], g = i ? (r.y[i] - r.y[i - 1]) / (r.s[i] - r.s[i - 1]) : 0, ring = [], endFade = r.id === 'hwy' ? 0 : .03 * (1 - smooth(0, 14, Math.min(r.s[i] - r.s[a0], r.s[b0] - r.s[i])));
        for (const u of off) { const y = this.surf(r, i, 0, u) - endFade, br = r.f[i] === 1, x = r.x[i] + nx * u, z = r.z[i] + nz * u; const dy = r.b[i] - Math.sign(u) * .015, ln = Math.hypot(dy, 1, g); m.v(x, y - (br && Math.abs(u) > w + .1 ? .2 : 0), z, (-dy * nx - g * r.tx[i]) / ln, 1 / ln, (-dy * nz - g * r.tz[i]) / ln, u, r.s[i], r.kind + clamp(Math.abs(r.k[i]) * 45, 0, .98) * .5, this.inside(r, i)); ring.push(m.k - 1); }
        if (prev) for (let k = 0; k < off.length - 1; k++) m.q(prev[k], prev[k + 1], ring[k + 1], ring[k]); prev = ring; }
      const o = new THREE.Mesh(m.geo(), this.roadMat); o.renderOrder = 10; o.layers.enable(2); o.layers.enable(3); grp.add(o); }
  },
  inside(r, i) { if (!r.tun) { r.tun = [1e9, -1e9]; for (let k = 0; k < r.n; k++) if (r.f[k] === 2) { r.tun[0] = Math.min(r.tun[0], r.s[k]); r.tun[1] = Math.max(r.tun[1], r.s[k]); } } const s = r.s[i]; return smooth(r.tun[0] - 2, r.tun[0] + 34, s) * smooth(r.tun[1] + 2, r.tun[1] - 34, s); },
  // height of the paved surface at segment i, fraction t, lateral offset u
  surf(r, i, t, u) { const j = Math.min(r.n - 1, i + 1), y = r.y[i] + (r.y[j] - r.y[i]) * t, b = r.b[i] + (r.b[j] - r.b[i]) * t, a = Math.abs(u), w = r.w; let h = y + b * clamp(u, -w - 1.3, w + 1.3) - .015 * Math.min(a, w); if (a > w) h -= (Math.min(a, w + 1.3) - w) * .07; if (a > w + 1.3) h -= (a - w - 1.3) * .62; return h; },
  on(ri, x, z) { const l = this.grid.get(Math.floor((z + HALF) / this.cs) * this.gn + Math.floor((x + HALF) / this.cs)); if (!l) return null; let best = null, bd = 1e9; for (const e of l) { const q = e >> 16; if (ri >= 0 && q !== ri) continue; const r = this.list[q], i = e & 65535, ax = r.x[i], az = r.z[i], ex = r.x[i + 1] - ax, ez = r.z[i + 1] - az, L = ex * ex + ez * ez, t = clamp(((x - ax) * ex + (z - az) * ez) / L), dx = x - ax - ex * t, dz = z - az - ez * t, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = { r, ri: q, i, t, u: 0, d }; const l1 = Math.sqrt(L); best.u = (-ez * dx + ex * dz) / l1; if (Math.abs(best.u) < 1e-4 && d > .01) best.u = Math.sqrt(d); } } return best; },
  near(x, z) { let q = null; for (let k = 0; k < this.list.length; k++) { const a = this.on(k, x, z); if (a && Math.abs(a.u) < a.r.w + 2.8 && a.d < (a.r.w + 3) ** 2) { if (Math.abs(a.u) < a.r.w || !q) { q = a; if (Math.abs(a.u) < a.r.w) return a; } } } return q; },
  bridge(r, grp, shadow) {
    let a = 1e9, b = -1; for (let i = 0; i < r.n; i++) if (r.f[i] === 1) { a = Math.min(a, i); b = Math.max(b, i); } this.br = [r.s[a], r.s[b]]; const wr = new Mesh(), m = new Mesh(), at = s => { const i = clamp(Math.floor(s / (r.s[1] - r.s[0])), 0, r.n - 2), t = (s - r.s[i]) / (r.s[i + 1] - r.s[i]); return { x: lerp(r.x[i], r.x[i + 1], t), y: lerp(r.y[i], r.y[i + 1], t), z: lerp(r.z[i], r.z[i + 1], t), tx: r.tx[i], tz: r.tz[i] }; }; this.at = (q, s) => { const i = clamp(Math.floor(s / (q.s[1] - q.s[0])), 0, q.n - 2), t = clamp((s - q.s[i]) / (q.s[i + 1] - q.s[i])); return { x: lerp(q.x[i], q.x[i + 1], t), y: lerp(q.y[i], q.y[i + 1], t), z: lerp(q.z[i], q.z[i + 1], t), tx: q.tx[i], tz: q.tz[i], i, k: q.k[i] }; };
    const s0 = this.br[0] - 14, s1 = this.br[1] + 14, W = r.w + 1.5, prof = [[-W, .02], [-W - .9, .05], [-W - .9, -.5], [-W + 2.2, -2.3], [W - 2.2, -2.3], [W + .9, -.5], [W + .9, .05], [W, .02]]; let prev = null; for (let s = s0; s <= s1 + .1; s += 7) { const c = at(s), nx = -c.tz, nz = c.tx, ring = []; prof.forEach(([u, y], k) => { const q = prof[Math.min(prof.length - 1, k + 1)], p = prof[Math.max(0, k - 1)]; let n1 = -(q[1] - p[1]), n2 = q[0] - p[0]; const l = -Math.hypot(n1, n2) || 1; n1 /= l; n2 /= l; ring.push(m.v(c.x + nx * u, c.y - .1 + y, c.z + nz * u, nx * n1, n2, nz * n1, 0, 0, 0)); }); if (prev) for (let k = 0; k < prof.length - 1; k++) m.q(prev[k], ring[k], ring[k + 1], prev[k + 1]); prev = ring; }
    // railings
    for (const sd of [-1, 1]) for (const [h, rad] of [[.55, .035], [1.08, .06]]) { const L = []; for (let s = s0; s <= s1; s += 14) { const c = at(s); L.push([c.x - c.tz * sd * (W + .55), c.y + h, c.z + c.tx * sd * (W + .55)]); } m.tube(L, rad, 4, 1); } for (const sd of [-1, 1]) for (let s = s0; s <= s1; s += 3.5) { const c = at(s); m.box(c.x - c.tz * sd * (W + .55), c.y + .5, c.z + c.tx * sd * (W + .55), .045, .56, .045, 0, 1, { noBottom: 1 }); }
    // two pylons and their stay cables
    const mid = (s0 + s1) / 2, sp = 150; this.pylons = []; for (const ps of [mid - sp, mid + sp]) { const c = at(ps), yaw = Math.atan2(-c.tz, c.tx) + Math.PI / 2, base = -14, tip = c.y + 92, y1 = c.y - 3; const nx = -c.tz, nz = c.tx; for (const sd of [-1, 1]) { m.tube([[c.x + nx * sd * 9, base, c.z + nz * sd * 9], [c.x + nx * sd * 14.5, y1, c.z + nz * sd * 14.5], [c.x + nx * sd * 2.0, c.y + 58, c.z + nz * sd * 2.0], [c.x + nx * sd * 1.2, tip, c.z + nz * sd * 1.2]], [3.2, 2.6, 1.9, 1.3], 8, 0); } m.box(c.x, c.y - 3.6, c.z, 14.6, 1.3, 1.7, yaw + Math.PI / 2 * 0, 0); m.tube([[c.x, c.y + 56, c.z], [c.x, tip + 3, c.z]], [2.3, 1.5], 8, 0); m.box(c.x, tip + 4, c.z, .5, .6, .5, 0, 9); m.box(c.x, -4, c.z, 15, 5, 7, yaw, 0); this.pylons.push([c.x, c.z]);
      for (const dir of [-1, 1]) for (let k = 1; k <= 13; k++) { const e = at(clamp(ps + dir * k * 10.9, s0 + 3, s1 - 3)), top = c.y + 60 + k * 2.3; for (const sd of [-1, 1]) wr.tube([[c.x + c.tx * dir * 1.6, top, c.z + c.tz * dir * 1.6], [e.x - e.tz * sd * (W + .75), e.y + .1, e.z + e.tx * sd * (W + .75)]], .085, 4, 5); } }
    for (const s of [s0 + 40, s1 - 40]) { const c = at(s); for (const sd of [-1, 1]) m.tube([[c.x - c.tz * sd * 6, -12, c.z + c.tx * sd * 6], [c.x - c.tz * sd * 6, c.y - 2, c.z + c.tx * sd * 6]], 1.4, 8, 0); }
    const g = m.geo(), o = new THREE.Mesh(g, getPropMat()); o.layers.enable(2); o.layers.enable(3); grp.add(o); shadow?.still(new THREE.Mesh(g, getPropDepth())); { const wo = new THREE.Mesh(wr.geo(), getWireMat()); wo.renderOrder = 70; wo.layers.enable(2); grp.add(wo); } this.railSeg(r, s0, s1, W + .3);
  },
  railSeg(r, a, b, u) { for (const sd of [-1, 1]) { let p = null; for (let s = a; s <= b; s += 6) { const c = this.at(r, s), q = [c.x - c.tz * sd * u, c.z + c.tx * sd * u]; if (p) this.rails.push([p[0], p[1], q[0], q[1], c.y]); p = q; } } },
  tunnel(r, grp) {
    this.inside(r, 0); const [a, b] = r.tun, m = new Mesh(), W = r.w + 1.4, arc = [[-W, -1.4], [-W, 1.3], [-W, 3.1], [-W + .1, 4.2], [-W + 1.6, 6.1], [-W + 4.6, 7.4], [0, 7.9], [W - 4.6, 7.4], [W - 1.6, 6.1], [W - .1, 4.2], [W, 3.1], [W, 1.3], [W, -1.4]]; let prev = null;
    for (let s = a - 5; s <= b + 5.1; s += 6) { const c = this.at(r, s), nx = -c.tz, nz = c.tx, ring = [], ins = smooth(a - 6, a + 26, s) * smooth(b + 6, b - 26, s); arc.forEach(([u, y], k) => { const p = arc[Math.max(0, k - 1)], q = arc[Math.min(arc.length - 1, k + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n1 = (q[1] - p[1]) / l, n2 = -(q[0] - p[0]) / l; ring.push(m.v(c.x + nx * u, c.y + y, c.z + nz * u, nx * n1, n2, nz * n1, s, y, 6, ins)); }); if (prev) for (let k = 0; k < arc.length - 1; k++) m.q(prev[k], ring[k], ring[k + 1], prev[k + 1]); prev = ring; }
    for (let s = Math.ceil((a - 2) / 11) * 11; s < b + 3; s += 11) { const c = this.at(r, s), yaw = Math.atan2(-c.tz, c.tx); for (const u of [-4.6, 4.6]) m.box(c.x - c.tz * u, c.y + 7.02, c.z + c.tx * u, 1.35, .07, .22, yaw, 7, { d: 1 }); }
    // portals: a thick concrete frame that hides where the hill was cut
    for (const [s, dir] of [[a - 4, -1], [b + 4, 1]]) { const c = this.at(r, s), yaw = Math.atan2(-c.tz, c.tx) + Math.PI / 2, ox = c.tx * dir, oz = c.tz * dir; const fr = []; arc.forEach(([u, y]) => fr.push([u, y])); const out = fr.map(([u, y]) => [u * 1.42 + Math.sign(u) * .6, y < 0 ? -2 : y * 1.32 + 1.6]); let p0 = null; for (let k = 0; k < fr.length; k++) { const A = [], add = (u, y, d, nx, ny, nz) => m.v(c.x - c.tz * u + ox * d, c.y + y, c.z + c.tx * u + oz * d, nx, ny, nz, 0, 0, 0); A.push(add(...fr[k], 1.2, ox, 0, oz), add(...out[k], 1.2, ox, 0, oz), add(...out[k], 1.2, 0, 1, 0), add(...out[k], -9, 0, 1, 0), add(...fr[k], 1.2, 0, -1, 0), add(...fr[k], -1.5, 0, -1, 0)); if (p0) for (const e of [0, 2, 4]) m.q(p0[e], A[e], A[e + 1], p0[e + 1]); p0 = A; } }
    const o = new THREE.Mesh(m.geo(), getPropMat()); o.layers.enable(2); o.layers.enable(3); grp.add(o); this.railSeg(r, a - 6, b + 6, r.w + .75);
    const A = this.at(r, a - 5), B = this.at(r, a + 24), C = this.at(r, b - 24), E = this.at(r, b + 5); Terrain.uTun.value[0].set(A.x, A.z, B.x, B.z); Terrain.uTun.value[1].set(C.x, C.z, E.x, E.z); Terrain.uTunH.value.set(A.y, B.y, C.y, E.y); this.tunS = [a, b];
  },
  guards(grp, shadow) { // steel rails wherever the ground falls away beside the road
    for (const r of this.list.filter(r => r.kind < 2)) for (const sd of [-1, 1]) { const u = r.w + .85, need = new Uint8Array(r.n); for (let i = 0; i < r.n; i++) { const x = r.x[i] - r.tz[i] * sd * (r.w + 9), z = r.z[i] + r.tx[i] * sd * (r.w + 9), dr = r.y[i] - Terrain.height(x, z); if (r.f[i] === 0 && (dr > 2.1 || (r.id === 'pass' && Math.abs(r.k[i]) > .012 && dr > .5))) need[i] = 1; if (r.s[i] < 40 || r.s[i] > r.L - 60) need[i] = 0; for (let k = 0; k < this.list.length; k++) if (this.list[k] !== r) { const t = this.list[k].kind > 1, o = t ? this.on(k, r.x[i] - r.tz[i] * sd * u, r.z[i] + r.tx[i] * sd * u) : this.on(k, r.x[i], r.z[i]); if (o && Math.abs(o.u) < (t ? 9 : o.r.w + 9)) need[i] = 0; } if (Math.hypot(r.x[i] - this.view[0], r.z[i] - this.view[2]) < 38) need[i] = 0; }
      const w = r.w > 6 ? 5 : 9; const g = need.slice(); for (let i = 0; i < r.n; i++) if (need[i]) for (let k = -w; k <= w; k++) if (i + k >= 0 && i + k < r.n && r.f[i + k] === 0) g[i + k] = 1; const dead = i => need[i] === 0 && this.list.some((_, k) => { const o = this.on(k, r.x[i] - r.tz[i] * sd * u, r.z[i] + r.tx[i] * sd * u); return o && o.r !== r && Math.abs(o.u) < o.r.w + 5; });
      let i = 0; while (i < r.n) { if (!g[i] || dead(i)) { i++; continue; } let j = i; while (j + 1 < r.n && g[j + 1] && !dead(j + 1) && j - i < 60) j++; if (j - i > 3) this.rail(r, i, j, sd, u, grp, shadow); i = j > i ? j : i + 1; if (j - i < 1 && !(j + 1 < r.n && g[j + 1])) i = j + 1; } }
  },
  rail(r, a, b, sd, u, grp, shadow) { const m = new Mesh(), pr = [[0, .42], [.06, .50], [0, .58], [.0, .62], [.06, .70], [0, .78]]; let prev = null; const pt = i => [r.x[i] - r.tz[i] * sd * u, this.surf(r, Math.min(i, r.n - 2), 0, sd * u), r.z[i] + r.tx[i] * sd * u]; let q = null; for (let i = a; i <= b; i++) { const [x, y, z] = pt(i), ix = r.tz[i] * sd, iz = -r.tx[i] * sd, ring = [], end = i === a || i === b ? .35 : 0; pr.forEach(([o, h], k) => { const ny = k % 3 === 0 ? -.6 : k % 3 === 2 ? .6 : 0; ring.push(m.v(x + ix * o, y + h - end, z + iz * o, ix * .8, ny, iz * .8, r.s[i], h, 1)); }); if (prev) for (let k = 0; k < 5; k++) m.q(prev[k], ring[k], ring[k + 1], prev[k + 1]); prev = ring; if (q) this.rails.push([q[0], q[2], x, z, y]); q = [x, y, z]; if ((i - a) % (r.id === 'hwy' ? 1 : 1) === 0) m.box(x - ix * .09, y + .30, z - iz * .09, .05, .46, .07, Math.atan2(-r.tz[i], r.tx[i]), 1, { noBottom: 1 }); } const g = m.geo(), o = new THREE.Mesh(g, getPropMat()); grp.add(o); (this.railMeshes ||= []).push(o); },
  lights(H) { const P = this.list[1]; const put = (r, a, b, st, both) => { let k = 0; for (let s = a; s < b; s += st, k++) for (const sd of both ? [-1, 1] : [k % 2 ? 1 : -1]) { const c = this.at(r, s); if (c.i >= 0 && r.f[c.i] === 2) continue; const u = r.w + (r.f[c.i] === 1 ? 1.75 : 1.7); this.lamps.push({ x: c.x - c.tz * sd * u, y: r.f[c.i] === 1 ? c.y : c.y - .1, z: c.z + c.tx * sd * u, yaw: Math.atan2(-(c.tz * sd), -(-c.tx * sd)), dx: c.tz * sd, dz: -c.tx * sd, h: 10.5, arm: 3.0, warm: 1 }); } }; put(H, 40, 2720, 44, 1); put(H, H.L - 1500, H.L - 30, 44, 1); put(H, 3560, 3800, 44, 1); put(P, 30, 420, 40, 0); const S = this.list.find(r => r.id === 'sth'); if (S) { put(S, 40, 1000, 44, 1); let b = 0, bd = 1e9; for (let i = 0; i < S.n; i++) { const d = Math.hypot(S.x[i] - 420, S.z[i] - 3330); if (d < bd) { bd = d; b = S.s[i]; } } this.dera = b; put(S, b - 420, b + 460, 44, 1); } const v = this.view; for (const [a, b] of [[-14, 8], [10, 14]]) this.lamps.push({ x: v[0] + a, y: v[1] - .2, z: v[2] + b, yaw: 0, dx: 1, dz: 0, h: 5, arm: .6, warm: 1 }); },
  // ---- ground used by physics: road surface first, then city paving, then terrain
  ground(x, z) { if (inCity(x, z)) return this.cityH(x, z); if (inCity(x, z, 9)) { const q = this.near(x, z); if (!q || Math.abs(q.u) > q.r.w + 1) { const d = Math.max(CITY.x0 - x, x - CITY.x1, CITY.z0 - z, z - CITY.z1); return lerp(CITY.y, Terrain.height(x, z), smooth(0, 9, d)); } } const q = this.near(x, z); if (q) { const a = Math.abs(q.u); const h = this.surf(q.r, q.i, q.t, q.u); if (a <= q.r.w + 1.3 || q.r.f[q.i]) return h; return Math.max(h, Terrain.height(x, z)); } return Terrain.height(x, z); },
  cityH(x, z) { const p = CITY.p, fx = ((x - CITY.ox) % p + p) % p, fz = ((z - CITY.oz) % p + p) % p, h = CITY.half, dx = Math.min(fx, p - fx) - h, dz = Math.min(fz, p - fz) - h; const gi = Math.floor((x - CITY.ox) / p), gj = Math.floor((z - CITY.oz) / p); if (x < CITY.ox - h) return CITY.y + .16 * smooth(0, .16, CITY.ox - h - x); if (gi < 0 || gj < 0 || gi >= CITY.n || gj >= CITY.n) return CITY.y; let d = Math.min(dx, dz); if (dx > 0 && dz > 0 && dx < 7 && dz < 7) d = 7 - Math.hypot(7 - dx, 7 - dz); return CITY.y + .16 * smooth(-.02, .16, d); },
  surface(x, z) { if (inCity(x, z)) return { grip: 1, kind: 'asphalt', rough: .1 }; const q = this.near(x, z); if (q && Math.abs(q.u) < q.r.w + .2) return q.r.kind > 1 ? { grip: .72, kind: 'dirt', rough: 1, road: q } : { grip: 1, kind: 'asphalt', rough: q.r.id === 'pass' ? .22 : .08, road: q }; const s = Terrain.splatAt(x, z, 2), y = Terrain.height(x, z); if (y < .3) return { grip: .35, kind: 'water', rough: .3 }; if (Math.hypot((x - 2700) / 830, (z - 3270) / 550) < 1) return { grip: .93, kind: 'salt', rough: .16 }; return s > .45 ? { grip: .60, kind: 'sand', rough: .5 } : { grip: .70, kind: Terrain.splatAt(x, z, 1) > .5 ? 'grass' : 'dirt', rough: 1.1 }; },
};
