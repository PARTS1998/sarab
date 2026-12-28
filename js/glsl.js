// GLSL shared by every surface: sky-based fog, sun shadows, ambient light, street lamps, headlights and the lighting model.
import { THREE, G, Q } from './core.js';

export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler2DShadow; precision highp samplerCube;
#define PI 3.14159265359
uniform mat4 projectionMatrix, viewMatrix, modelMatrix;
uniform vec2 uJit; uniform float uBias, uDamp, uTime, uWet, uRain, uNight, uLamp, uEnvLod;
uniform vec3 uCam, uSunDir, uSunCol, uSH[9];
uniform vec4 uFog, uDust, uCloud, uShadow, uShT, uDome, uDomeT, uCityCar;
uniform vec2 uWind;
uniform mat4 uShM[3];
uniform vec4 uHeadP[2], uHeadD[2]; uniform vec3 uHeadC;
float sat(float x){ return clamp(x,0.,1.); }
vec3 sat3(vec3 x){ return clamp(x,0.,1.); }
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hi2(int a,int b){ uint h=uint(a)*374761393u+uint(b)*668265263u; h=(h^(h>>13u))*1274126177u; return float((h^(h>>16u))&1023u)/1024.; }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm2(vec2 p){ return vn(p)*.55+vn(p*2.03+7.1)*.28+vn(p*4.1+3.7)*.17; }
`;

export const FRAG = /* glsl */`
uniform sampler2D tSky, tDomeA, tDomeB, tHorizon, tWeather, tLampMap;
uniform sampler2DShadow tShadow;
uniform samplerCube tEnv; uniform vec4 uLM;
uniform sampler2D tRefl; uniform vec4 uRefl; uniform vec2 uRes; uniform mat4 uReflM;
// where a point of the mirroring ground is found in the mirror picture, which may be a frame old
vec2 reflUV(vec3 P,vec2 o){ vec4 q=uReflM*vec4(P.x,2.*uRefl.y-P.y,P.z,1.); return clamp(q.xy/q.w*.5+.5+o,vec2(.002),vec2(.998)); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p+uJit,vec2(.06711056,.00583715)))); }
vec2 skyUV(vec3 d){ float e=asin(clamp(d.y,-1.,1.)); return vec2(atan(d.z,d.x)*.15915494+.5,.5+.5*sign(e)*sqrt(abs(e)*.63661977)); }
vec3 skyLow(vec3 d){ return texture(tSky,skyUV(d)).rgb; }
vec3 drift(vec3 d,vec2 w){ float H=1700.; vec2 p=d.xz/(d.y+.08)-w/H; float r2=dot(p,p); float y=(-.08*r2+sqrt(max(0.,.0064*r2*r2-(r2+1.)*(.0064*r2-1.))))/(r2+1.); vec2 q=p*(y+.08); return vec3(q.x,y,q.y); }
vec4 domeTap(sampler2D t,vec3 d){ return texture(t,vec2(atan(d.z,d.x)*.15915494+.5,sqrt(max(asin(clamp(d.y,0.,1.)),0.)*.63661977))); }
vec4 dome(vec3 d){ if(d.y<=.002) return vec4(0,0,0,1); vec4 a=domeTap(tDomeA,drift(d,uDomeT.xy)),b=domeTap(tDomeB,drift(d,uDomeT.zw)); vec4 c=mix(a,b,uDome.z); return mix(vec4(0,0,0,1),c,smoothstep(.002,.03,d.y)); }
vec3 skyAt(vec3 d){ vec3 c=skyLow(d); vec4 k=dome(d); return c*k.a+k.rgb; }

// ambient light from the sky as spherical harmonics
vec3 ambient(vec3 n){ return max(uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*(n.x*n.y)+uSH[5]*(n.y*n.z)+uSH[6]*(3.*n.z*n.z-1.)+uSH[7]*(n.x*n.z)+uSH[8]*(n.x*n.x-n.y*n.y),vec3(0)); }

float shTap(vec2 p,float z){ return texture(tShadow,vec3(p,z)); }
float shadowMap(vec3 P,vec3 N){
  float nl=dot(N,uSunDir);
  for(int i=0;i<CASC;i++){
    float tx=uShT[i]; vec3 q=(uShM[i]*vec4(P+N*tx*(1.6-nl),1.)).xyz; vec2 e=abs(q.xy-.5); float m=max(e.x,e.y);
    if(m<.488&&q.z<1.){
      vec2 px=vec2(1./float(CASC),1.)*uShT.w; vec2 c=vec2((q.x+float(i))/float(CASC),q.y); float z=q.z-.00012; float s=0.;
      #if PCF==0
      vec2 o=px*.62; s=.25*(shTap(c+o,z)+shTap(c-o,z)+shTap(c+vec2(o.x,-o.y),z)+shTap(c+vec2(-o.x,o.y),z));
      #else
      float a=ign(gl_FragCoord.xy)*6.2831; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); float k=i==0?1.7:1.25;
      const vec2 D[8]=vec2[8](vec2(.36,.0),vec2(-.32,.42),vec2(.05,-.66),vec2(.46,.62),vec2(-.86,-.12),vec2(.80,-.48),vec2(-.14,.98),vec2(-.62,-.76));
      #if PCF==1
      for(int j=0;j<5;j++) s+=shTap(c+R*D[j]*px*k,z); s*=.2;
      #else
      for(int j=0;j<8;j++) s+=shTap(c+R*D[j]*px*k,z); s*=.125;
      #endif
      #endif
      if(i==CASC-1) s=mix(s,1.,smoothstep(.40,.488,m));
      return s;
    }
  }
  return 1.;
}
float hillVis(vec3 P){ vec3 h=texture(tHorizon,P.xz/9216.+.5).rgb*1.0472; vec2 s=normalize(uSunDir.xz+vec2(1e-5)); vec3 w=vec3(max(s.x,0.),max(s.y,0.),max(-s.x,0.)); w*=w; float a=dot(w,h)/max(w.x+w.y+w.z,1e-3); return smoothstep(-.050,.055,asin(clamp(uSunDir.y,0.,1.))-a); }
float cloudVis(vec3 P){ vec2 q=(P.xz+uSunDir.xz/max(uSunDir.y,.14)*1700.-uCloud.zw)/9000.; float c=texture(tWeather,q).r; return 1.-smoothstep(1.-uCloud.x,1.25-uCloud.x,c)*uCloud.y; }
float sunVis(vec3 P,vec3 N){ float v=hillVis(P)*cloudVis(P); if(v<.004||dot(N,uSunDir)<-.25) return 0.; return v*mix(1.,shadowMap(P,N),uShadow.x); }
// tunnel and similar interiors fade the open sky out: uShadow.y is 0 deep inside
float openSky(vec3 P){ return 1.; }

// the picture of all lamp light: the whole world on its left side, the city much finer on its right
vec3 lampMap(vec2 p){ vec2 c=(p-vec2(-2232.,192.))/vec2(1320.,1296.); if(c.x>0.&&c.y>0.&&c.x<1.&&c.y<1.) return texture(tLampMap,vec2(uLM.x+clamp(c.x,.0005,.9995)*uLM.y,clamp(c.y,.0005,.9995)*uLM.z)).rgb; vec2 q=p/9216.+.5; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) return vec3(0); return texture(tLampMap,vec2(min(q.x,.9995)*uLM.x,q.y)).rgb; }
float gHi=1.; // surfaces far above the street set this below one
uniform vec4 uFire;
vec3 lampAt(vec3 P,vec3 N){ vec3 f=vec3(0); if(uFire.w>0.){ vec3 L=uFire.xyz-P; float d2=dot(L,L); if(d2<900.) f=vec3(1.,.40,.12)*uFire.w*(.22+.78*sat(dot(N,L)/sqrt(d2)))/(d2+1.2)*smoothstep(900.,300.,d2); } if(uLamp<=.001) return f; vec3 e=lampMap(P.xz); return f+e*e*uLamp*.62*(.45+.55*sat(N.y))*gHi; }

float beamShape(vec2 a){ float cut=smoothstep(.022,-.022,a.y-max(a.x,0.)*.05+.004); return cut*(exp(-pow(abs(a.x)/.46,2.6))*exp(-pow(max(-a.y,0.)/.30,1.3))*.55+1.9*exp(-(a.x*a.x/.034+(a.y+.03)*(a.y+.03)/.0016))); }
vec3 headLights(vec3 P,vec3 N,vec3 V,vec3 dif,vec3 F0,float a){
  vec3 r=vec3(0);
  for(int i=0;i<2;i++){ float I=uHeadD[i].w; if(I<=0.) continue;
    vec3 D=uHeadD[i].xyz, q=P-uHeadP[i].xyz; float z=dot(q,D); if(z<.15||z>190.) continue;
    vec3 rt=normalize(vec3(-D.z,0.,D.x)), up=cross(rt,D); float x=dot(q,rt),y=dot(q,up); float s=uHeadP[i].w;
    float b=beamShape(vec2(x-s,y)/z)+beamShape(vec2(x+s,y)/z); float d2=dot(q,q); vec3 L=-q/sqrt(d2); float nl=dot(N,L); if(nl<=0.) continue; nl=pow(nl,.60);
    vec3 H=normalize(L+V); float nh=sat(dot(N,H)); float a2=a*a,dn=(nh*a2-nh)*nh+1.; float sp=a2/(PI*dn*dn)*.25/(.1+a*.5);
    r+=(dif/PI+F0*min(sp,40.))*nl*b*I/(1.+d2*.0045)*uHeadC*smoothstep(190.,120.,z); }
  return r;
}
// rooms: sky light fades away from the open side, four ceiling lamps take over
uniform int uRoomN; uniform vec4 uRoomA[4],uRoomB[4],uRoomC[4];
float roomIn(int i,vec3 P){ vec3 q=abs(P-uRoomA[i].xyz)-uRoomB[i].xyz; float s=uRoomC[i].w; return s>0.?smoothstep(s,-s*.4,max(max(q.x,q.z),q.y*4.)):smoothstep(.12,-.05,max(q.x,max(q.y,q.z))); }
bool roomOut(){ return uRoomC[0].w+uRoomC[1].w+uRoomC[2].w+uRoomC[3].w>0.; } // an open roof with lamps under it: light, but no walls
float roomDim(vec3 P){ float d=1.; for(int i=0;i<uRoomN;i++){ if(uRoomC[i].w>0.) continue; float k=roomIn(i,P); if(k<=0.) continue; vec2 o=vec2(uRoomA[i].w,uRoomB[i].w); float ol=dot(abs(o),vec2(1.)); float dp=ol>.5?dot(o*uRoomB[i].xz-(P.xz-uRoomA[i].xz)*abs(o),o):9.; d=min(d,mix(1.,.10+.62*exp(-max(dp,0.)*.42)*step(.5,ol),k)); } return d; }
vec3 roomLight(vec3 P,vec3 N){ vec3 c=vec3(0); for(int i=0;i<uRoomN;i++){ float k=roomIn(i,P); if(k<=0.) continue; vec3 h=uRoomB[i].xyz; for(int j=0;j<4;j++){ vec3 L=uRoomA[i].xyz+vec3(j<2?-h.x*.5:h.x*.5,h.y*.92,(j&1)==0?-h.z*.5:h.z*.5)-P; float d2=dot(L,L); c+=uRoomC[i].rgb*k*(.25+.75*sat(dot(N,L)/sqrt(d2)))/(d2+1.6); } c+=uRoomC[i].rgb*k*.055; } return c; }
vec3 roomShine(vec3 P,vec3 R,float r){ vec3 c=vec3(0); for(int i=0;i<uRoomN;i++){ float k=roomIn(i,P); if(k<=0.) continue; vec3 h=uRoomB[i].xyz; float t=(uRoomA[i].y+h.y*.92-P.y)/max(R.y,.02); if(R.y<.02) continue; vec2 q=P.xz+R.xz*t-uRoomA[i].xz; vec2 e=abs(abs(q)-h.xz*.5); float w=.18+r*2.5; c+=uRoomC[i].rgb*k*smoothstep(.75+w,.75-w,e.x)*smoothstep(.10+w,.10-w,e.y)*2.2/(1.+r*20.); } return c; }
// soft contact shadow under the player's car
float carAO(vec3 P){ vec2 d=P.xz-uCityCar.xy; if(dot(d,d)>25.) return 1.; float s=sin(uCityCar.z),c=cos(uCityCar.z); vec2 q=abs(vec2(d.x*c+d.y*s,-d.x*s+d.y*c)); vec2 e=q-vec2(.72,1.95); float k=length(max(e,0.))+min(max(e.x,e.y),0.); return mix(1.,smoothstep(-.55,.75,k)*.88+.12,uCityCar.w); }

vec2 envAB(float r,float nv){ vec4 c=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a=min(c.x*c.x,exp2(-9.28*nv))*c.x+c.y; return vec2(-1.04,1.04)*a+c.zw; }
vec3 lit(vec3 P,vec3 N,vec3 V,vec3 alb,float rough,float metal,float ao,float sun,float spec){
  float a=max(rough*rough,.0016), nv=abs(dot(N,V))+1e-4; vec3 F0=mix(vec3(.04*spec),alb,metal), dif=alb*(1.-metal); vec3 c=vec3(0);
  float nl=dot(N,uSunDir);
  if(nl>0.&&sun>0.){ vec3 H=normalize(V+uSunDir); float nh=sat(dot(N,H)),vh=sat(dot(V,H)); float a2=a*a,d=(nh*a2-nh)*nh+1.; float D=a2/(PI*d*d), Vs=.5/(nl*(nv*(1.-a)+a)+nv*(nl*(1.-a)+a)); vec3 F=F0+(vec3(sat(F0.g*50.))-F0)*pow(1.-vh,5.); c+=(dif/PI*(1.-F)+min(D*Vs,60.)*F)*uSunCol*nl*sun; }
  c+=dif/PI*ambient(N)*ao;
  vec2 ab=envAB(rough,nv); vec3 R=reflect(-V,N); float so=sat(pow(nv+ao,exp2(-16.*rough-1.))-1.+ao); c+=textureLod(tEnv,R,rough*uEnvLod).rgb*(F0*ab.x+ab.y*spec)*so;
  vec3 lp=lampAt(P,N); c+=(dif/PI+F0*.12)*lp*ao;
  if(uHeadD[0].w>0.) c+=headLights(P,N,V,dif,F0,a);
  return c;
}
vec3 fogColor(vec3 dir){ vec3 f=skyLow(normalize(vec3(dir.x,max(dir.y,.012),dir.z))); return mix(f,uDust.rgb,uDust.a); }
vec4 fogAmount(vec3 P){ vec3 v=P-uCam; float d=length(v); float b=1./uFog.y,t=v.y*b; float k=uFog.x*exp(-max(uCam.y,0.)*b)*d; k*=abs(t)>1e-3?(1.-exp(-t))/t:1.-.5*t; return vec4(exp(-k*mix(vec3(.80,1.,1.36),vec3(1.),uDust.a)),d); }
vec3 applyFog(vec3 c,vec3 P){ vec4 f=fogAmount(P); return c*f.rgb+fogColor((P-uCam)/max(f.w,1e-3))*(1.-f.rgb); }
// rain: darker, smoother ground; ripple normals on standing water
vec3 ripples(vec2 p,float k){ vec2 n=vec2(0); for(int i=0;i<2;i++){ vec2 q=p*(i==0?3.1:4.7)+float(i)*17.3; vec2 c=floor(q); vec2 f=fract(q)-.5; vec2 h=h22(c); float t=fract(uTime*(.9+h.x*.5)+h.y); vec2 o=f-(h-.5)*.5; float r=length(o); float w=sin((r-t*.45)*48.)*smoothstep(.10,.0,abs(r-t*.45))*(1.-t); n+=o/max(r,.01)*w; } return normalize(vec3(n.x*k,1.,n.y*k)); }
`;

// the picture is drawn smaller than it is shown, so detail textures are read a little sharper to match the final size
const SHARPER = /^(tDet|tDetN|tWear|tMacro|tFol|tCarT|tPlate|tDash|tW|tCol|tNrm|tSkin|tText|tLiv|tArt|tSign|tSigns|tPa|tPn|tLit)$/;
function sharpen(src) {
  let out = '', i = 0; for (;;) { const k = src.indexOf('texture(', i); if (k < 0) return out + src.slice(i); out += src.slice(i, k); let d = 0, e = k + 7, commas = 0, first = ''; for (; e < src.length; e++) { const c = src[e]; if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') { if (--d === 0) break; } else if (c === ',' && d === 1) { if (!commas) first = src.slice(k + 8, e).trim(); commas++; } }
    const inner = sharpen(src.slice(k + 8, e)); out += 'texture(' + inner + (commas === 1 && SHARPER.test(first) ? ',uBias)' : ')'); i = e + 1; } }
// Every opaque material leaves a number in the alpha channel that says what moved: 1 for the still world, others for cars and people.
// Transparent materials must not touch it, so their blending keeps the alpha that is already there.
export const mat = (o) => {
  const defines = { CASC: Q.casc, PCF: Q.pcf, TIER: ['low', 'medium', 'high', 'ultra'].indexOf(Q.name), ...(o.defines || {}) };
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...G, ...(o.uniforms || {}) }, defines,
    vertexShader: COMMON + o.vs, fragmentShader: COMMON + FRAG + 'layout(location=0) out vec4 o_;\n' + sharpen(o.fs),
    side: o.side ?? THREE.FrontSide, transparent: !!o.transparent, depthWrite: o.depthWrite ?? !o.transparent, depthTest: o.depthTest ?? true, blending: THREE.NoBlending, polygonOffset: !!o.offset, polygonOffsetFactor: o.offset || 0, polygonOffsetUnits: o.offset || 0 });
  m.name = o.name || ''; if (o.transparent) { const add = o.blending === THREE.AdditiveBlending; m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = add || o.premult ? THREE.OneFactor : THREE.SrcAlphaFactor; m.blendDst = add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
  return m;
};
// depth-only version for the shadow maps
export const depthMat = (vs, fs = 'void main(){}', o = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...G, ...(o.uniforms || {}) }, vertexShader: COMMON + vs, fragmentShader: 'precision highp float; precision highp sampler2DArray;\n' + fs, side: o.side ?? THREE.DoubleSide, colorWrite: false, defines: o.defines || {} });
