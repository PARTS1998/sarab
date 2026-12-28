// Ground: height field, quadtree level of detail, layered rock/soil/sand/grass material, and exact height queries for physics.
import { THREE, G, Q, renderer, target, pass, runPass, HALF_T, HALF, HN, HD, WORLD, clamp, tex, texArray, loadPNG, loadBitmap } from './core.js';
import { mat } from './glsl.js';

const SP = 1536; // samples of the ground cover map
export const LAYERS = ['cliff', 'rocks', 'sand', 'grass', 'asphalt', 'concrete'];
export const Tunnel = { a: new THREE.Vector4(), pts: [] }; // filled by roads.js: the ground opens where the tunnel mouths are

const VS = /* glsl */`
in vec3 position; in vec4 iNode; out vec3 vP; out float vSea;
uniform sampler2D tHeight; uniform vec4 uLod;
ivec2 mir(ivec2 p){ const int N=${HN}; p=p%(2*N); p+=ivec2(lessThan(p,ivec2(0)))*2*N; return min(p,ivec2(2*N-1)-p); }
float ht(vec2 w){ vec2 g=(w+${HALF.toFixed(1)})/${HD.toFixed(1)}; ivec2 i=ivec2(floor(g)); vec2 f=g-floor(g); float a=texelFetch(tHeight,mir(i),0).r; if(f.x+f.y<1e-4) return a; float b=texelFetch(tHeight,mir(i+ivec2(1,0)),0).r,c=texelFetch(tHeight,mir(i+ivec2(0,1)),0).r,d=texelFetch(tHeight,mir(i+ivec2(1,1)),0).r; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
void main(){
  vec2 g=position.xy; float n=uLod.y; vec2 w=iNode.xy+g*iNode.z; float d=length(vec3(w.x-uCam.x,(iNode.w-uCam.y)*.7,w.y-uCam.z)); float k=clamp((d/(iNode.z*uLod.x)-.66)/.28,0.,1.);
  g-=fract(g*n*.5)*2./n*k; w=iNode.xy+g*iNode.z; float h=ht(w); h-=max(0.,iNode.z-200.)*.0022+position.z*(1.2+iNode.z*.035); vP=vec3(w.x,h,w.y); vSea=h; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;
const FS = /* glsl */`
in vec3 vP; uniform sampler2D tNormal,tMacro,tSplat; uniform sampler2DArray tDet,tDetN; uniform vec4 uTun[2]; uniform vec4 uTunH;
vec3 dn(vec4 t){ vec2 n=t.xy*2.-1.; return vec3(n,sqrt(max(0.,1.-dot(n,n)))); }
void main(){
  
  for(int i=0;i<2;i++){ vec2 a=uTun[i].xy,b=uTun[i].zw,e=b-a; float t=dot(vP.xz-a,e)/dot(e,e); if(t>0.&&t<1.){ float x=length(vP.xz-a-e*t); float y=vP.y-(i==0?mix(uTunH.x,uTunH.y,t):mix(uTunH.z,uTunH.w,t)); if(x<10.6&&y>-1.2&&y<8.6-max(0.,x-6.)*.9) discard; } }
  vec2 uv=vP.xz/${WORLD.toFixed(1)}+.5; vec3 V=uCam-vP; float dist=length(V); V/=dist; if(dist>14000.) discard;
  vec2 nx=texture(tNormal,uv).xy; vec3 N=normalize(vec3(-nx.x,1.,-nx.y)); vec4 sp=texture(tSplat,uv); vec3 macro=texture(tMacro,uv).rgb; macro*=macro*.96+.04;
  float salt=smoothstep(.66,.76,lum(macro))*smoothstep(.06,.02,length(nx));
  float ao=mix(sp.a,sqrt(sp.a),.65); vec3 alb=macro; float rough=.93; float cav=1.;
  float near=smoothstep(520.,60.,dist), vnear=smoothstep(70.,12.,dist);
  float n1=vn(vP.xz*.021)*.6+vn(vP.xz*.0067)*.4;
  if(dist<2600.){
    float gr=sp.g, sd=sp.b, rk=max(sp.r,smoothstep(.55,.95,length(nx))*(1.-sd)); vec2 g1=dFdx(vP.xz),g2=dFdy(vP.xz);
    // cliff rock is projected from the sides so it never stretches
    vec3 bw=pow(abs(N),vec3(4.)); bw/=bw.x+bw.y+bw.z; vec3 q=vP/11.; vec3 dx=dFdx(q),dy=dFdy(q);
    vec3 det=vec3(0),dN=vec3(0); float w=0., far=smoothstep(60.,420.,dist);
    if(rk>.02){ vec3 c=vec3(0); vec3 nn=vec3(0); float rr=0.,close=1.-smoothstep(170.,430.,dist);
      if(close>.01){
      if(bw.x>.08){ vec4 t=textureGrad(tDetN,vec3(q.zy,0.),dx.zy,dy.zy); c+=textureGrad(tDet,vec3(q.zy,0.),dx.zy,dy.zy).rgb*bw.x; vec3 m=dn(t); nn+=vec3(0.,m.y,m.x)*bw.x; rr+=t.b*bw.x; }
      if(bw.z>.08){ vec4 t=textureGrad(tDetN,vec3(q.xy,0.),dx.xy,dy.xy); c+=textureGrad(tDet,vec3(q.xy,0.),dx.xy,dy.xy).rgb*bw.z; vec3 m=dn(t); nn+=vec3(m.x,m.y,0.)*bw.z; rr+=t.b*bw.z; }
      if(bw.y>.08){ vec2 p=vP.xz/7.; vec4 t=textureGrad(tDetN,vec3(p,1.),g1/7.,g2/7.); c+=textureGrad(tDet,vec3(p,1.),g1/7.,g2/7.).rgb*vec3(1.95,2.12,2.55)*bw.y; vec3 m=dn(t); nn+=vec3(m.x,0.,m.y)*bw.y; rr+=t.b*bw.y; }
      }
      c=mix(vec3(.27),c,close); nn*=close; rr=mix(.82,rr,close);
      // the same rock at larger sizes keeps cracks and blocks visible far away
      #if TIER>0
      { vec2 sw=bw.xz/(bw.x+bw.z+1e-3); float mid=smoothstep(12.,120.,dist),up=1.-bw.y*.55; for(int k=0;k<2;k++){ float S=k==0?41.:149.; float z=11./S; vec3 q2=vP/S+vec3(.37,.13,.71)*float(k); if(k==0) q2.xz=mat2(.96,.28,-.28,.96)*q2.xz;
        vec4 a1=vec4(0),b4=vec4(0); vec3 cc=vec3(0); vec2 na=vec2(0),nb=vec2(0); if(sw.x>.06){ cc+=textureGrad(tDet,vec3(q2.zy,0.),dx.zy*z,dy.zy*z).rgb*sw.x; na=(textureGrad(tDetN,vec3(q2.zy,0.),dx.zy*z,dy.zy*z).xy*2.-1.)*sw.x; } else cc+=vec3(.27)*sw.x; if(sw.y>.06){ cc+=textureGrad(tDet,vec3(q2.xy,0.),dx.xy*z,dy.xy*z).rgb*sw.y; nb=(textureGrad(tDetN,vec3(q2.xy,0.),dx.xy*z,dy.xy*z).xy*2.-1.)*sw.y; } else cc+=vec3(.27)*sw.y;
        float w2=(k==0?.40+.50*mid:.22+.55*mid)*up; vec3 rt=cc/.27; c*=mix(vec3(1.),rt*rt,w2*.62); nn+=vec3(nb.x,na.y+nb.y,na.x)*w2*(k==0?1.15:1.0); } }
      #endif
      // bedding planes: thin layers that stand out or weather back
      float yb=vP.y+n1*9.+vn(vP.xz*.045)*2.6+vn(vP.xz*.19)*.8; vec2 ly=vec2(yb/3.3+.34*sin(yb*.61)+.27*sin(yb*.23+1.),yb/.78+.35*sin(yb*1.9)),fw=fwidth(ly),ff=fract(ly); vec2 am=sat3(vec3(1.25-fw*1.7,0.)).xy*(1.-bw.y); float s1=h11(floor(ly.x)),s2=h11(floor(ly.y)+71.),br=smoothstep(.30,.62,vn(vP.xz*.23+vec2(vP.y*.31,0.)));
      c*=mix(1.,(.80+.36*s1)*mix(1.-.36*br*step(.35,s1),1.,smoothstep(0.,.05+.16*s2,ff.x)),am.x)*mix(1.,.88+.24*s2,am.y); nn.y+=am.x*br*((ff.x>.74?.8:0.)-(ff.x<.14?.6:0.))+am.y*(ff.y-.5)*.40;
      det+=c/.27*rk; dN+=nn*1.35*rk; rough=mix(rough,rr,rk*.6); w+=rk; }
    float rest=1.-rk;
    if(rest>.02){
      float gg=gr*smoothstep(.25,.75,gr*.75+n1*.55)*rest, ss=rest-gg;
      vec2 p=vP.xz/3.4, p2=vP.xz/2.6;
      vec4 t=textureGrad(tDetN,vec3(p,2.),g1/3.4,g2/3.4); vec3 c=textureGrad(tDet,vec3(p,2.),g1/3.4,g2/3.4).rgb/vec3(.146,.125,.096); vec3 m=dn(t); float dune=sd;
      // stony patches on firm ground
      #if TIER>0
      float st=(1.-smoothstep(.05,.35,sd))*smoothstep(.40,.66,vn(vP.xz*.052+9.)*.6+vn(vP.xz*.21)*.4); if(st>.02){ vec2 p3=mat2(.6,.8,-.8,.6)*vP.xz/4.3; mat2 r3=mat2(.6,.8,-.8,.6); vec4 t4=textureGrad(tDetN,vec3(p3,1.),r3*g1/4.3,r3*g2/4.3); vec3 c4=textureGrad(tDet,vec3(p3,1.),r3*g1/4.3,r3*g2/4.3).rgb/vec3(.138,.127,.107); st=sat(st*2.2+lum(c4)*.7-.95); vec3 m4=dn(t4); m4.xy=m4.xy*r3; c=mix(c,c4*vec3(.92,.90,.88),st*.9); m=mix(m,m4*1.4,st); }
      #endif
      // wind ripples on clean sand
      vec2 wd=normalize(vec2(.91,.41)); float rp=0.; vec2 rn=vec2(0.); if(dune>.15&&dist<190.){ float ph=dot(vP.xz,wd)*9.+vn(vP.xz*.35)*9.+vn(vP.xz*1.7)*2.2; float am=dune*smoothstep(190.,25.,dist)*smoothstep(.12,.5,vn(vP.xz*.045+3.))*smoothstep(.62,.28,length(nx)); rp=sin(ph); rn=wd*(cos(ph)*.5+.22*cos(ph*2.+.6))*am*.42; c*=1.+rp*.045*am; }
      c=mix(c,vec3(1.),dune*.55); det+=c*ss; dN+=(vec3(m.x,0.,m.y)*mix(.9,.28,dune)-vec3(rn.x,0.,rn.y))*ss; w+=ss;
      if(gg>.02){ vec4 t2=textureGrad(tDetN,vec3(p2,3.),g1/2.6,g2/2.6); vec3 c2=textureGrad(tDet,vec3(p2,3.),g1/2.6,g2/2.6).rgb/vec3(.231,.219,.118); vec3 m2=dn(t2); det+=c2*gg; dN+=vec3(m2.x,0.,m2.y)*gg; w+=gg; }
    }
    det/=max(w,.01); float fade=smoothstep(2600.,900.,dist)*(1.-salt*.86);
    // the same textures again at larger sizes: hides repetition and gives relief in the middle distance
    mat2 M1=mat2(.8,.6,-.6,.8); vec2 rp1=M1*vP.xz; float md=smoothstep(14.,90.,dist); vec3 b1=texture(tDet,vec3(rp1/23.,2.)).rgb/vec3(.146,.125,.096),b2=texture(tDet,vec3(rp1.yx/71.,1.)).rgb/vec3(.138,.127,.107); float flat_=1.-rk*(1.-bw.y); det*=mix(vec3(1.),b1,(.34+.36*md)*(1.-.75*sd)*flat_)*mix(vec3(1.),b2,.26*(1.-sd)*(1.-rk*.6)*flat_);
    if(sd<.9){ vec2 mm=(texture(tDetN,vec3(rp1/23.,2.)).xy*2.-1.)*M1; dN+=vec3(mm.x,0.,mm.y)*.75*(1.-sd)*(1.-rk*.5)*flat_;  }
    alb=macro*mix(vec3(1.),clamp(det,0.22,2.3),.88*fade); N=normalize(N+dN*mix(.85,.6,far)*fade); cav=mix(1.,clamp(lum(det)*.5+.5,.55,1.1),fade*.6);
    // glitter of quartz grains against a low sun
    if(sd>.4&&dist<16.){ vec2 c=floor(vP.xz*210.); float h=h21(c); vec3 r=normalize(vec3(h21(c+3.1)-.5,.9,h21(c+7.7)-.5)); float s=pow(sat(dot(reflect(-V,r),uSunDir)),220.)*step(.965,h); alb+=s*1.2*sd*smoothstep(16.,4.,dist); }
  }
  if(salt>.01&&dist<420.){ // plates of salt with raised edges
    vec2 p=vP.xz/2.7+vec2(vn(vP.xz*.21),vn(vP.xz*.19+7.))*.8,ip=floor(p),fp=p-ip; float a1=9.,a2=9.; vec2 g=vec2(0); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 o=vec2(i,j),r=o+vec2(h21(ip+o),h21(ip+o+31.7))-fp; float d=dot(r,r); if(d<a1){ a2=a1; a1=d; g=r; } else a2=min(a2,d); } float e=sqrt(a2)-sqrt(a1),k=salt*smoothstep(420.,60.,dist),aa=fwidth(p.x)*1.5; float rg=smoothstep(.16+aa,.02,e)*k; alb=mix(alb,alb*(.80+.18*vn(vP.xz*1.7)),k*.8); alb=mix(alb,vec3(.93,.92,.90),rg*.75); N=normalize(N+vec3(g.x,0.,g.y)*rg*.35); rough=mix(rough,.62,k); }
  float wetShore=smoothstep(1.5,.15,vP.y)*(1.-smoothstep(0.,1.,step(vP.y,-3.)));
  float wet=max(uWet*.75,wetShore); alb*=mix(1.,.48,wet); rough=mix(rough,.42,wet*.8);
  float sun=sunVis(vP,N); ao*=cav*carAO(vP);
  vec3 c=lit(vP,N,V,alb,rough,0.,ao,sun,mix(.6,1.,wet));
  // sun light carried through dune crests and bounced between slopes
  c+=alb/PI*uSunCol*sun*.05*(1.-N.y);
  if(vP.y<0.){ float dep=-vP.y; c*=exp(-dep*vec3(.34,.085,.07)*1.6); }
  o_=vec4(applyFog(c,vP),1.);
}`;

export const Terrain = {
  async load() {
    const s = Q.detail === 1024 ? 0 : Q.detail; const im = n => loadBitmap(n, s);
    const [h, macro, splat, ao, hz, wear, ...d] = await Promise.all([loadPNG('height.png'), loadBitmap('macro.webp'), loadBitmap('splat.webp'), loadBitmap('ao.webp'), loadBitmap('horizon.webp'), loadBitmap('wear.webp', Q.detail === 1024 ? 0 : 512), ...LAYERS.map(n => im('d_' + n + '.webp')), ...LAYERS.map(n => im('n_' + n + '.webp'))]);
    Object.assign(this, { raw: h, macro, splat, ao, hz, wear, det: d.slice(0, LAYERS.length), detN: d.slice(LAYERS.length) });
  },
  init() {
    const n = HN * HN, H = this.h = new Float32Array(n), b = this.raw.data; for (let i = 0; i < n; i++) H[i] = ((b[i * 2] << 8) | b[i * 2 + 1]) / 32 - 64; this.raw = null;
    const ht = this.tex = new THREE.DataTexture(H, HN, HN, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.NearestFilter; ht.needsUpdate = true; G.tHeight.value = ht;
    // slopes for shading are computed once on the graphics card
    const hs = Q.name === 'low' ? 2 : 1, nt = target(HN / hs, HN / hs, { format: THREE.RGFormat, type: HALF_T, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    runPass(pass(`uniform sampler2D tH; float h(ivec2 p){ return texelFetch(tH,clamp(p,ivec2(0),ivec2(${HN - 1})),0).r; } void main(){ ivec2 p=ivec2(gl_FragCoord.xy)*${hs}; float a=h(p+ivec2(-1,-1)),b=h(p+ivec2(0,-1)),c=h(p+ivec2(1,-1)),d=h(p+ivec2(-1,0)),f=h(p+ivec2(1,0)),g=h(p+ivec2(-1,1)),i=h(p+ivec2(0,1)),j=h(p+ivec2(1,1)); o=vec4((c+2.*f+j-a-2.*d-g)/${(8 * HD).toFixed(1)},(g+2.*i+j-a-2.*b-c)/${(8 * HD).toFixed(1)},0.,1.); }`, { tH: { value: ht } }), nt); G.tNormal.value = nt.texture;
    const mr = { wrap: THREE.MirroredRepeatWrapping, aniso: 4 }; G.tMacro.value = tex(this.macro, { ...mr, keep: true }); G.tHorizon.value = tex(this.hz, mr); G.tWear.value = tex(this.wear, { aniso: 4 });
    const cv = document.createElement('canvas'); cv.width = cv.height = SP; const cx = cv.getContext('2d', { willReadFrequently: true }); const rd = im => { cx.drawImage(im, 0, 0, SP, SP); return cx.getImageData(0, 0, SP, SP).data; }; const A = rd(this.splat), B = rd(this.ao), C = new Uint8Array(A); for (let i = 0; i < C.length; i += 4) C[i + 3] = B[i]; this.sp = C; this.splat.close(); this.ao.close(); this.splat = this.ao = null;
    const st = new THREE.DataTexture(C, SP, SP, THREE.RGBAFormat); st.wrapS = st.wrapT = THREE.MirroredRepeatWrapping; st.minFilter = THREE.LinearMipmapLinearFilter; st.magFilter = THREE.LinearFilter; st.generateMipmaps = true; st.needsUpdate = true; G.tSplat.value = st;
    G.tDet.value = texArray(this.det, true, Q.name === 'ultra' ? 6 : 4); G.tDetN.value = texArray(this.detN, false, Q.name === 'ultra' ? 4 : 2); this.det = this.detN = null;
    // height range of every 96 m tile, then of every parent
    const L = this.L = []; let c = WORLD / 96, mn = new Float32Array(c * c), mx = new Float32Array(c * c); for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { let a = 1e9, z = -1e9; for (let y = j * 32; y <= Math.min(HN - 1, j * 32 + 32); y += 2) for (let x = i * 32; x <= Math.min(HN - 1, i * 32 + 32); x += 2) { const v = H[y * HN + x]; if (v < a) a = v; if (v > z) z = v; } mn[j * c + i] = a - 2; mx[j * c + i] = z + 2; }
    L.push({ c, mn, mx }); while (c > 3) { const p = L[L.length - 1], d = c / 2, a = new Float32Array(d * d), z = new Float32Array(d * d); for (let j = 0; j < d; j++) for (let i = 0; i < d; i++) { const o = [j * 2 * c + i * 2, j * 2 * c + i * 2 + 1, (j * 2 + 1) * c + i * 2, (j * 2 + 1) * c + i * 2 + 1]; a[j * d + i] = Math.min(...o.map(k => p.mn[k])); z[j * d + i] = Math.max(...o.map(k => p.mx[k])); } L.push({ c: d, mn: a, mx: z }); c = d; }
    const g = Q.grid, P = [], I = []; for (let j = 0; j <= g; j++) for (let i = 0; i <= g; i++) P.push(i / g, j / g, 0); for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) { const a = j * (g + 1) + i, b = a + 1, c = a + g + 1, d = c + 1; I.push(a, c, b, b, c, d); }
    { let o = P.length / 3; const at = (i, j) => j * (g + 1) + i, edge = f => { for (let k = 0; k <= g; k++) { const [i, j] = f(k); P.push(i / g, j / g, 1); if (k) { const [i0, j0] = f(k - 1), a = at(i0, j0), b = at(i, j), c = o + k - 1, d = o + k; I.push(a, b, c, b, d, c); } } o += g + 1; }; edge(k => [k, 0]); edge(k => [g, k]); edge(k => [g - k, g]); edge(k => [0, g - k]); }
    const geo = this.geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); geo.setIndex(I); this.inst = new THREE.InstancedBufferAttribute(new Float32Array(4 * 700), 4); this.inst.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iNode', this.inst); geo.instanceCount = 0; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.lod = { value: new THREE.Vector4(Q.lod, g, 0, 0) }; this.uTun = { value: [new THREE.Vector4(1e6, 0, 1e6 + 1, 0), new THREE.Vector4(1e6, 0, 1e6 + 1, 0)] }; this.uTunH = { value: new THREE.Vector4() };
    this.mesh = new THREE.Mesh(geo, mat({ name: 'terrain', vs: VS, fs: FS, uniforms: { uLod: this.lod, uTun: this.uTun, uTunH: this.uTunH } })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 30; this.mesh.layers.enable(2); this.mesh.layers.enable(3);
    this.fr = new THREE.Frustum(); this.m = new THREE.Matrix4(); this.box = new THREE.Box3(); return this.mesh;
  },
  // choose tiles for one camera; lodK below 1 gives a cheaper version for reflections
  select(cam, lodK = 1) {
    this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.m); const A = this.inst.array, p = cam.position, K = Q.lod * lodK, L = this.L; let n = 0; this.lod.value.x = K; const box = this.box;
    const rec = (l, x, z, s) => {
      const e = L[l]; let i = Math.floor((x + HALF) / s), j = Math.floor((z + HALF) / s); const c = e.c, inside = i >= 0 && j >= 0 && i < c && j < c; let lo = -60, hi = 760; if (inside) { lo = e.mn[j * c + i]; hi = e.mx[j * c + i]; }
      box.min.set(x, lo, z); box.max.set(x + s, hi, z + s); if (!this.fr.intersectsBox(box)) return;
      const dx = Math.max(x - p.x, 0, p.x - x - s), dz = Math.max(z - p.z, 0, p.z - z - s), my = (lo + hi) / 2, dy = Math.max(lo - p.y, 0, p.y - hi) * .7; const d = Math.hypot(dx, dy, dz);
      if (l > 0 && d < s * .5 * K) { const h = s / 2; rec(l - 1, x, z, h); rec(l - 1, x + h, z, h); rec(l - 1, x, z + h, h); rec(l - 1, x + h, z + h, h); return; }
      if (n < 700) { A[n * 4] = x; A[n * 4 + 1] = z; A[n * 4 + 2] = s; A[n * 4 + 3] = my; n++; }
    };
    const top = L.length - 1, s = WORLD / L[top].c; for (let j = -4; j < 6; j++) for (let i = -4; i < 6; i++) rec(top, -HALF + i * s, -HALF + j * s, s);
    this.geo.instanceCount = n; this.inst.clearUpdateRanges(); this.inst.addUpdateRange(0, n * 4); this.inst.needsUpdate = true; this.count = n;
  },
  height(x, z) { const gx = clamp((x + HALF) / HD, 0, HN - 1.001), gz = clamp((z + HALF) / HD, 0, HN - 1.001), i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, o = j * HN + i, H = this.h; return (H[o] * (1 - fx) + H[o + 1] * fx) * (1 - fz) + (H[o + HN] * (1 - fx) + H[o + HN + 1] * fx) * fz; },
  splatAt(x, z, ch) { const i = clamp(Math.floor((x + HALF) / WORLD * SP), 0, SP - 1), j = clamp(Math.floor((z + HALF) / WORLD * SP), 0, SP - 1); return this.sp[(j * SP + i) * 4 + ch] / 255; },
};
