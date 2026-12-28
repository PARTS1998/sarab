// Sea and oasis: wind waves, sky and landscape reflections, clear shallows, surf along the shore. Also the mirror view used on wet roads.
import { THREE, G, Q, HALF, HN, HD, tex, loadBitmap, target, renderer, gl } from './core.js';
import { mat } from './glsl.js';

const VS = 'in vec3 position; out vec3 vP; uniform vec4 uAt; void main(){ vP=vec3(position.x*uAt.w+(uAt.x>1e5?uCam.x:uAt.x),uAt.y,position.z*uAt.w+(uAt.x>1e5?uCam.z:uAt.z)); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }';
const FS = /* glsl */`
in vec3 vP; uniform sampler2D tW,tHeight; uniform vec4 uAt; uniform float uCalm;
ivec2 mir(ivec2 p){ const int N=${HN}; p=p%(2*N); p+=ivec2(lessThan(p,ivec2(0)))*2*N; return min(p,ivec2(2*N-1)-p); }
float ht(vec2 w){ vec2 g=(w+${HALF.toFixed(1)})/${HD.toFixed(1)}; ivec2 i=ivec2(floor(g)); vec2 f=g-floor(g); float a=texelFetch(tHeight,mir(i),0).r,b=texelFetch(tHeight,mir(i+ivec2(1,0)),0).r,c=texelFetch(tHeight,mir(i+ivec2(0,1)),0).r,d=texelFetch(tHeight,mir(i+ivec2(1,1)),0).r; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
vec3 wv(vec2 p,float s,vec2 v){ return texture(tW,p/s+v*uTime/s).rgb; }
void main(){
  float dep=vP.y-ht(vP.xz); if(dep<-.12) discard; vec3 V=uCam-vP; float dist=length(V); if(dist>15000.) discard; V/=dist;
  float t=uTime; vec2 p=vP.xz; vec3 a=wv(p,61.,vec2(1.6,.9)),b=wv(p.yx*vec2(1.,-1.),23.,vec2(-.7,.8)),c=wv(p,8.3,vec2(.5,-.6)),e=wv(p*mat2(.8,.6,-.6,.8),310.,vec2(4.,1.)); float near=smoothstep(260.,20.,dist),mid=smoothstep(2500.,250.,dist);
  vec2 s=((a.xy-.5)*1.1*mid+(b.xy-.5)*.85*mix(.35,1.,near)*mid+(c.xy-.5)*.55*near+(e.xy-.5)*.9)*7.*.055*uCalm*(1.+uRain*.5); float shal=smoothstep(0.,2.5,dep); s*=mix(.45,1.,shal);
  if(uRain>.02&&dist<60.){ vec3 r=ripples(p,.5*uRain); s-=r.xz*.4; }
  vec3 N=normalize(vec3(-s.x,1.,-s.y)); float nv=max(dot(N,V),.0); float rg=mix(.055,.22,smoothstep(30.,1800.,dist))*mix(.6,1.,uCalm); float F=.02+.98*pow(1.-max(nv,.02+rg*.35),5.)/(1.+rg*6.);
  vec3 R=reflect(-V,N); R.y=abs(R.y)+.004; vec3 rf=skyAt(normalize(R));
  float hv=1.; // hills block the reflected sky when there is no mirror view
  if(uRefl.x>.5&&abs(uRefl.y-vP.y)<.5){ vec3 m=textureLod(tRefl,reflUV(vP,-N.xz*vec2(.5,.35)*mix(.5,.10,smoothstep(20.,900.,dist))),1.2).rgb; rf=mix(rf,m,.96); }
  else { vec3 q=vP; float st=60.; for(int i=0;i<5;i++){ q+=R*st; st*=2.1; float h=ht(q.xz); if(h>q.y+4.){ hv=.25; break; } } rf=mix(ambient(vec3(0,1,0))*.10*vec3(.9,.8,.7),rf,hv); }
  float vis=hillVis(vP)*cloudVis(vP); if(dist<300.) vis*=shadowMap(vP,vec3(0,1,0)); vec3 H=normalize(V+uSunDir); float nh=sat(dot(N,H)),al=rg*rg,a2=al*al,dn=(nh*a2-nh)*nh+1.; float D=a2/(PI*dn*dn); vec3 sp=uSunCol*min(D*.25/(.05+nv),120.)*(.02+.98*pow(1.-sat(dot(V,H)),5.))*sat(uSunDir.y*8.)*vis;
  vec3 E=ambient(vec3(0,1,0))+uSunCol*max(uSunDir.y,0.)*vis; vec3 deep=vec3(.0035,.020,.028)*1.35,lag=vec3(.010,.120,.115); vec3 sc=mix(lag,deep,1.-exp(-dep*.13))*E*.36; float glow=pow(sat(dot(-V,uSunDir)),4.)*sat(a.z*1.5-.5)*near; sc+=vec3(.01,.10,.08)*uSunCol*glow*.06*vis;
  float T=exp(-dep*.42); vec3 col=sc*(1.-T)*(1.-F)+rf*F+sp; float al2=1.-T*(1.-F);
  // surf: thin lines that run up the beach and dissolve
  float nz=texture(tW,p/19.+vec2(t*.012,0.)).b*.6+texture(tW,p/5.3-vec2(0.,t*.02)).b*.6; float ph=dep*2.4+nz*2.2+t*.55; float ln=smoothstep(.72,.98,sin(ph)*.5+.5)*smoothstep(2.6,.3,dep); float edge=smoothstep(.32,.02,dep-.10*sin(t*.55+nz*5.)); float fo=sat((ln+edge*.9)*smoothstep(.35,.75,nz))*step(.5,uCalm); fo+=smoothstep(.80,.95,a.z*.6+b.z*.45)*.35*uCalm*near*uRain; fo*=smoothstep(900.,150.,dist);
  vec3 fc=vec3(.80,.84,.85)/PI*E; col=mix(col,fc,fo); al2=mix(al2,1.,fo); al2*=smoothstep(-.10,.06,dep); col*=smoothstep(-.10,.06,dep);
  col+=vec3(.75)/PI*lampAt(vP,vec3(0,1,0))*.10; vec4 fg=fogAmount(vP); col=col*fg.rgb+fogColor(-V)*(1.-fg.rgb)*al2; o_=vec4(col,al2);
}`;
export const Water = {
  // was any of it (0 sea, 1 oasis) in the picture during the last half second
  seen(i) { const e = this.eyes[i]; return e.left > 0; },
  look() { for (const e of this.eyes) { if (e.left > 0) e.left--; if (e.busy && gl.getQueryParameter(e.q, gl.QUERY_RESULT_AVAILABLE)) { if (gl.getQueryParameter(e.q, gl.QUERY_RESULT)) e.left = 30; e.busy = 0; } } },
  async load() { this.img = await loadBitmap('waves.webp'); },
  init(lake) {
    const w = { value: tex(this.img, { aniso: 8 }) }, grp = new THREE.Group(); const mk = (at, calm, geo, ord) => { const m = mat({ name: 'water', vs: VS, fs: FS, transparent: true, premult: true, side: THREE.DoubleSide, uniforms: { tW: w, uAt: { value: at }, uCalm: { value: calm } } }); const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = ord; grp.add(o); return o; };
    const g = new THREE.BufferGeometry(), P = [], I = [], n = 24; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const f = q => { const t = q / n * 2 - 1; return Math.sign(t) * Math.pow(Math.abs(t), 3); }; P.push(f(i), 0, f(j)); } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    this.sea = mk(new THREE.Vector4(1e6, 0, 0, 14000), 1, g, 60); this.lake = mk(new THREE.Vector4(lake[0], lake[1], lake[2], 74), .28, new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), 61); this.lakeY = lake[1]; this.lakeP = lake; this.eyes = [this.sea, this.lake].map(o => { const e = { q: null, busy: 0, open: 0, left: 90 }; o.onBeforeRender = () => { if (e.busy) return; e.q ||= gl.createQuery(); gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, e.q); e.open = 1; }; o.onAfterRender = () => { if (!e.open) return; gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); e.open = 0; e.busy = 1; }; return e; }); return grp;
  },
};

export const Mirror = { // the scene seen from below a flat plane; drawn at reduced size
  init(scene, terrain) { this.scene = scene; this.terrain = terrain; const b = new THREE.DataTexture(new Uint8Array(4), 1, 1); b.needsUpdate = true; this.blank = b; G.tRefl.value = b; if (!Q.planar) return; this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(3); },
  size(w, h) { if (!Q.planar) return; const a = Math.max(16, Math.round(w * Q.planar)), b = Math.max(16, Math.round(h * Q.planar)); if (this.rt && this.rt.width === a && this.rt.height === b) return; this.on = 0; this.rt?.dispose(); this.rt = target(a, b, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); },
  off() { G.uRefl.value.x = 0; this.on = 0; },
  render(cam, y, street) {
    if (!this.rt) return; const c = this.cam; if (street) c.layers.disable(6); else c.layers.enable(6); const p = cam.position; c.fov = cam.fov; c.aspect = cam.aspect; c.near = cam.near; c.far = cam.far; c.position.set(p.x, 2 * y - p.y, p.z); const f = cam.getWorldDirection(new THREE.Vector3()), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); f.y = -f.y; u.y = -u.y; c.up.copy(u); c.lookAt(c.position.clone().add(f)); c.updateProjectionMatrix(); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse); c.updateMatrixWorld();
    // the near plane is laid on the water, so nothing below it is drawn
    { const m = c.matrixWorldInverse.elements, h = y - .06, P = c.projectionMatrix.elements, nx = m[4], ny = m[5], nz = m[6], d = -(nx * (m[4] * h + m[12]) + ny * (m[5] * h + m[13]) + nz * (m[6] * h + m[14])), q = [(Math.sign(nx) + P[8]) / P[0], (Math.sign(ny) + P[9]) / P[5], -1, (1 + P[10]) / P[14]], k = 2 / (nx * q[0] + ny * q[1] + nz * q[2] + d * q[3]); P[2] = nx * k; P[6] = ny * k; P[10] = nz * k + 1; P[14] = d * k; } G.uReflM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const old = G.uCam.value.clone(); G.uCam.value.copy(c.position); G.uRefl.value.x = 0; G.tRefl.value = this.blank; this.terrain.select(c, street ? .35 : .5); renderer.setRenderTarget(this.rt); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(this.scene, c); G.uCam.value.copy(old); G.tRefl.value = this.rt.texture; G.uRefl.value.set(1, y, 0, 0); this.on = 1;
  },
};
