// Car visuals: clear-coated metallic paint, tinted glass over a full cabin, working lamps, textured trim and tyres, and live reflections of the surroundings.
import { THREE, G, Q, renderer, HALF_T, clamp, lerp, TAU, tex, texArray, loadBitmap } from './core.js';
import { mat, depthMat } from './glsl.js';
import { TUNNEL_LIGHT } from './roads.js';
import { wheelGeo, calGeo, bodyParts, bareBody, tails, partKey, CAL } from './tune.js';

// aC: colour (square-root encoded) and baked shading; aM: kind of material (+128 on wheels), roughness, metalness, texture layer or glass opacity
const VS = `in vec3 position; in vec4 normal,aC,aM; in vec2 uv; uniform vec4 uDent[6],uDentN[6]; uniform float uDents; uniform mat4 modelViewMatrix; out vec3 vP,vN,vL,vLn; out vec2 vU; out vec4 vC; out float vD; flat out vec4 vM; void main(){ vL=position; vLn=normal.xyz; vU=uv; vC=aC; vM=aM; vD=0.; vec3 p=position;
  if(uDents>.5&&aM.x<.501){ float j=abs(aM.x*255.-8.)<.5?.42:.78+.44*fract(sin(dot(floor(position*31.),vec3(12.9898,78.233,37.719)))*43758.5453); for(int i=0;i<6;i++){ if(float(i)>=uDents) break; vec3 d=position-uDent[i].xyz; float q=dot(d,d)/(uDent[i].w*uDent[i].w); if(q<1.){ float f=(1.-q)*(1.-q); p+=uDentN[i].xyz*uDentN[i].w*f*j; vD+=f*min(uDentN[i].w*8.,1.); } } }
  vP=(modelMatrix*vec4(p,1.)).xyz; vN=mat3(modelMatrix)*normal.xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const INST_VS = 'in vec3 position; in vec4 normal,aC,aM; in vec2 uv; in vec4 iA,iB,iC,iD; out vec3 vP,vN,vL,vLn,vPaint; out vec2 vU; out vec4 vC; flat out vec4 vM; flat out float vS; uniform vec4 uAx; void main(){ vec3 p=position,n=normal.xyz; vL=p; if(aM.x>.501){ float z=abs(p.z-uAx.x)<abs(p.z-uAx.y)?uAx.x:uAx.y; if(abs(p.z-uAx.z)<abs(p.z-z)) z=uAx.z; float a=fract(iD.a)*6.28318,c=cos(a),s=sin(a); vec2 q=p.yz-vec2(uAx.w,z); vL=vec3(p.x,q); q=vec2(q.x*c+q.y*s,-q.x*s+q.y*c); p.yz=q+vec2(uAx.w,z); n.yz=vec2(n.y*c+n.z*s,-n.y*s+n.z*c); } vLn=n; vU=uv; vC=aC; vM=aM; vPaint=iD.rgb; vS=floor(iD.a); mat4 m=transpose(mat4(iA,iB,iC,vec4(0,0,0,1))); vP=(m*vec4(p,1.)).xyz; vN=mat3(m)*n; mat3 vr=mat3(viewMatrix); gl_Position=projectionMatrix*vec4(vr*(mat3(m)*p)+(vr*m[3].xyz+viewMatrix[3].xyz),1.); }';
const HEAD = /* glsl */`
in vec3 vP,vN,vL,vLn; in vec2 vU; in vec4 vC; flat in vec4 vM; uniform vec4 uTun,uLampP[4],uLt,uLt2; uniform samplerCube tCar; uniform float uCarLod;
float gDim=1.;
vec3 envAt(vec3 R,float r){
  #if CUBE
  return textureLod(tCar,R,r*uCarLod).rgb*mix(1.,gDim,.7);
  #else
  return textureLod(tEnv,R,r*uEnvLod).rgb*mix(1.,.12,uTun.x)*gDim;
  #endif
}`;
const FS = HEAD + /* glsl */`
#ifdef INST
in vec3 vPaint; flat in float vS;
#define HLC vec3(1.,.96,.90)
#define TSM 0.
#else
in float vD;
#define HLC uHLc
#define TSM uTS
#endif
uniform vec4 uShift,uZone,uStp,uSeat,uHoodP,uRoofP; uniform vec3 uStpC,uHLc; uniform float uTS; uniform vec3 uPaint; uniform vec4 uPT,uDecC,uDecS,uDecH,uDecR,uDecT,uRim; uniform sampler2D tDec; uniform float uMatte,uDirt,uSpin,uIn,uScr,uId; uniform sampler2DArray tCarT; uniform sampler2D tPlate,tDash,tMir,tLamp; uniform vec4 uMirN[3],uMirC[3]; uniform mat3 uMirB; uniform vec2 uMirT;
${TUNNEL_LIGHT}
float flakeN(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
void main(){
  if(dot(vec4(vP,1.),uClip)<0.) discard;
  float mark=uId;
  #ifdef INST
  mark=floor(vS/16.); mark=mark<.5?1.:2.+mark;
  #endif
  float kw=floor(vM.x*255.+.5); bool wheel=kw>127.5; int k=int(kw)&127; vec3 V=uCam-vP; float dist=length(V); V/=dist; vec3 Ng=normalize(vN); if(!gl_FrontFacing) Ng=-Ng; vec3 N=Ng; float ao=clamp(vC.a,0.,1.),cab=0.; vec3 paint=uPaint; vec4 lt=uLt;
  #ifdef INST
  paint=vPaint; lt=vec4(mod(vS,2.),uLt.y,mod(floor(vS*.5),2.),mod(floor(vS*.25),2.));
  #endif
  vec3 alb=vC.rgb*vC.rgb,em=vec3(0); float r=vM.y,mt=vM.z,cc=0.,sp=1.;
  #ifndef INST
  float ly=vM.w*255.; if(uSeat.w>.5&&(ly>1.5&&ly<3.5)&&k==0&&vL.y>.25) alb=uSeat.rgb*(ly>2.5?.55:1.); if(ly<30.&&dist<16.){ // fine grain: leather, tread, carbon weave
    vec4 t=texture(tCarT,vec3(vU,floor(ly+.5))); float f=smoothstep(16.,7.,dist); alb*=mix(1.,t.b*2.,f); if(k==10) alb=mix(vec3(.0015),alb,t.a); else { vec3 dx=dFdx(vP),dy=dFdy(vP); vec2 ux=dFdx(vU),uy=dFdy(vU); vec3 a=cross(dy,N),b=cross(N,dx); vec3 T=a*ux.x+b*uy.x,B=a*ux.y+b*uy.y; float iv=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20)); vec2 n=(t.xy*255.-128.)/127.*f*(k==14?1.5:1.); N=normalize(N+(T*n.x-B*n.y)*iv*(gl_FrontFacing?1.:-1.)); } }
  #endif
  #ifndef INST
  if(k<3&&uIn>.5&&(!gl_FrontFacing||(dist<1.2&&abs(vL.x)<.84))){ k=0; alb=vec3(.016); r=.85; mt=0.; } // the inside of the body shell
  #endif
  #ifndef INST
  if(vD>.02&&!wheel){ vec3 fn=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(fn,Ng)<0.) fn=-fn; Ng=normalize(mix(Ng,fn,sat(vD*1.5))); N=Ng; } // crumpled metal shows its folds
  #endif
  if(k==1||k==2){ // paint: coloured base with flakes under a hard clear coat
    float met=uPT.x; if(k==1) alb=paint; mt=met*.92; r=mix(.52,uPT.y,met); cc=1.;
    #ifndef INST
    float fl=smoothstep(7.,1.,dist)*uPT.z; if(fl>.01){ vec3 c=floor(vL*820.); vec3 h=vec3(flakeN(c),flakeN(c+11.),flakeN(c+23.))-.5; N=normalize(N+h*.12*fl); alb*=1.+h.x*.25*fl; }
    #endif
    float fr=1.-sat(dot(Ng,V)); alb=mix(alb,alb*uPT.w+alb.brg*.10*met,fr*fr*.45);
    #ifndef INST
    if(k==1&&uShift.w>0.) alb=mix(alb,uShift.rgb,uShift.w*smoothstep(.12,.78,fr));
    if(k==1||k==2){ float zn=vM.w*255.,up=vLn.y,hd=0.;
      if(uZone.x>.5&&(zn>253.5&&zn<254.5||k==1&&uHoodP.w>uHoodP.z&&up>.30&&vL.z>uHoodP.z+vL.x*vL.x*uZone.z&&vL.z<uHoodP.w&&abs(vL.x)<mix(uHoodP.x,uHoodP.y,(vL.z-uHoodP.z)/(uHoodP.w-uHoodP.z)))) hd=uZone.x; if(uZone.y>.5&&(zn>252.5&&zn<253.5||k==1&&uRoofP.w>uRoofP.z&&up>.25&&vL.y>uZone.w&&vL.z>uRoofP.z&&vL.z<uRoofP.w&&abs(vL.x)<uRoofP.x)) hd=uZone.y;
      if(hd>.5){ mt=0.; alb=vec3(.0065); r=.3; if(hd>1.5){ vec4 t=texture(tCarT,vec3(vL.xz*6.5+vL.yy*2.,5.)); float f=smoothstep(14.,4.,dist); alb=vec3(.020,.021,.022)*mix(1.,t.b*2.1,f); N=normalize(N+vec3(t.x-.5,0.,t.y-.5)*.55*f); r=.34; mt=.25; } }
      if(uStp.x>.5&&uStp.x<4.5){ float x=abs(vL.x),st=uStp.x<1.5||uStp.x>2.5&&uStp.x<3.5?smoothstep(.060,.063,x)*smoothstep(.245,.242,x)+smoothstep(.268,.270,x)*smoothstep(.280,.278,x):uStp.x>3.5?smoothstep(.332,.329,abs(vL.x-.30))*step(0.,vL.x):0.; st*=step(abs(vLn.x),.72); float sd=uStp.x>1.5&&uStp.x<3.5?step(.55,abs(vLn.x))*(smoothstep(uStp.z,uStp.z-.003,abs(vL.y-uStp.y))+smoothstep(.006,.004,abs(vL.y-uStp.y-uStp.z-.020))):0.; st=sat(max(st,sd)); alb=mix(alb,uStpC,st); mt*=1.-st*.7; r=mix(r,.30,st); } }
    if(uMatte>0.){ cc*=1.-uMatte; r=mix(r,.66,uMatte); mt*=1.-uMatte*.55; }
    if(uDecC.w>.5){ vec2 u=vec2(9.); vec3 an=abs(vLn); // lettering laid over the paint: doors, bonnet, roof, tail
      if(an.x>.5&&uDecS.z>0.) u=vec2((uDecS.x-vL.z)*sign(vL.x),uDecS.y-vL.y)/uDecS.zw; else if(vLn.y>.45&&vL.z<uDecH.x+uDecH.z&&uDecH.y>0.) u=vec2(-vL.x/uDecH.y,(uDecH.x-vL.z)/uDecH.z); else if(vLn.y>.7&&uDecR.y>0.) u=vec2(vL.x/uDecR.y,(vL.z-uDecR.x)/uDecR.z)+(vL.y<uDecR.w?9.:0.); else if(vLn.z>.35&&uDecT.y>0.&&vL.z>uDecT.w) u=vec2(vL.x/uDecT.y,(uDecT.x-vL.y)/uDecT.z);
      vec2 b=abs(u); if(max(b.x,b.y)<1.){ float d=texture(tDec,u*.5+.5).r; alb=mix(alb,uDecC.rgb,d); r=mix(r,.42,d); mt*=1.-d; } }
    #endif
    }
  #ifndef INST
  else if(wheel&&uRim.w>0.&&mt>.4&&k!=7&&k!=17){ alb=mix(alb,uRim.rgb,uRim.w); }
  #endif
  else if(k==3){ alb=vec3(.7); r=.12; cc=1.; em=HLC*HLC*(lt.y*30.+uLt2.x*2.6); }
  else if(k==4){ alb=max(alb*.35,vec3(.10,.002,.002))*(1.-.86*TSM); r=.16; cc=1.; em=vec3(1.,.016,.008)*(lt.x*17.+lt.y*3.0+uLt2.x*.05)*(1.-.62*TSM); }
  else if(k==5){ r=.18; cc=1.; em=vec3(1.,.34,.02)*step(.5,fract(uTime*1.45))*(vL.x<0.?lt.z:lt.w)*15.; }
  else if(k==6){ alb=vec3(.75); r=.15; cc=1.; em=vec3(1.,.97,.93)*uLt2.z*9.; }
  else if(k==7){ float rr=length(vL.yz),gr=rr*2600.; vec3 e=vec3(0.,vL.yz/max(rr,1e-3)); N=normalize(N+mat3(modelMatrix)*e*.09*sin(gr)*(1.-smoothstep(.5,1.6,fwidth(gr)))); em=vec3(1.,.13,.01)*uLt2.y*smoothstep(.09,.15,rr)*1.6; }
  else if(k==8){ alb=texture(tPlate,vU).rgb; alb*=alb; r=.42; }
  else if(k==9){ alb=vec3(.004); r=.10; cc=1.; em=texture(tDash,vU).rgb; em*=em*uScr; }
  else if(k==13){ cc=1.; alb=vec3(.006,.008,.010); r=.05; sp=1.; }
  else if(k==16&&uIn>.5&&vL.y<1.3){ alb=vec3(.004); r=.9; }
  else if(k==16){ // lamps of the older cars: ribbed glass seen in a photograph
    vec3 t=texture(tLamp,vU).rgb; alb=t*t*.85; r=.10; cc=1.; float red=step(t.g*1.7+.06,t.r),amb=step(t.b*1.9+.08,t.g)*(1.-red),l2=max(t.r,max(t.g,t.b)); l2*=l2; vec3 blink=vec3(1.,.34,.02)*step(.5,fract(uTime*1.45))*(vL.x<0.?lt.z:lt.w)*15.; if(max(vU.x*.3,vU.y)<.1){ alb=t*t; r=.2; em=alb*uLamp*1.5; } else if(vL.z<0.) em=amb>.5?blink:red>.5?vec3(0):HLC*vec3(1.,.97,.89)*lt.y*24.*l2; else { em=red>.5?vec3(1.,.016,.008)*(lt.x*20.+lt.y*4.)*l2*1.8:amb>.5?blink:vec3(1.,.97,.93)*uLt2.z*9.*l2; alb*=1.-.85*TSM; em*=1.-.60*TSM; } }
  else if(k==18){ em=alb*vec3(1.,.95,.86)*uLt2.w*(1.+mt*22.); mt=0.; }
  else if(k==14){ sp=.55; }
  else if(k==15){ // live rear view for the driver; from outside the surroundings are enough
    int q=vL.x<-.6?0:vL.x>.6?2:1; vec3 Rm=reflect(-V,N); vec3 m;
    #ifndef INST
    if(uIn>.5){ Rm=reflect(-V,normalize(uMirN[q].xyz+mat3(modelMatrix)*(vL-uMirC[q].xyz)*uMirC[q].w)); vec3 w=uMirB*Rm; vec2 u=w.xy/max(w.z,.05)*uMirT; float e=smoothstep(.92,1.,max(abs(u.x),abs(u.y))); m=envAt(Rm,.03); if(w.z>.05&&e<1.) m=mix(textureLod(tMir,u*.5+.5,0.).rgb,m,e); } else
    #endif
    m=envAt(Rm,.03);
    o_=vec4(m*vec3(.80,.86,.88),mark); return; }
  #ifndef INST
  if(uIn>.5&&!wheel){ cab=(1.-smoothstep(.45,.80,ao))*step(length(vL.xz-uMirC[1].xz-vec2(0.,.45)),1.7); if(mt<.3&&cc<.5) alb+=vec3(.034,.033,.032)*cab; ao=mix(ao,.20+.80*sqrt(ao),cab); }
  #endif
  #ifndef INST
  if(vD>.02&&k<3){ float n1=vn(vL.zy*vec2(17.,23.)+vL.x*19.),n2=vn(vL.zy*vec2(61.,74.)+vL.x*55.),fine=1.-smoothstep(.0016,.006,fwidth(vL.y)+fwidth(vL.x)),st=mix(.5,vn(vec2(vL.z*5.+vL.x*4.,vL.y*210.+vL.x*30.)),fine); float sc=smoothstep(.70,.86,vD*.66+n1*.34+n2*.13),sh=smoothstep(.62,.74,vD*.5+n1*.22+st*.36)*(1.-sc); vec3 bare=mix(vec3(.155,.15,.145),vec3(.30,.30,.31),n2); alb=mix(alb,bare,sc*.9); alb=mix(alb,alb*.5+vec3(.11),sh*.55); r=mix(r,.58,max(sc,sh*.6)); cc*=1.-max(sc*.92,sh*.5); mt=mix(mt,.45,sc); } // scraped to the bare metal
  #endif
  // road dust low on the body and on the wheels
  float low=smoothstep(.85,.12,vL.y+(wheel?.45:0.)); float dirt=uDirt*low*(.55+.45*vn(vL.xz*9.+vL.yy*7.))*(vC.a*.6+.4); if(k<3||wheel){ alb=mix(alb,vec3(.30,.23,.16),dirt*.75); r=mix(r,.88,dirt*.8); cc*=1.-dirt*.8; mt*=1.-dirt*.8; }
  gDim=roomDim(vP);
  float ins=uTun.x; vec3 tq=vec3(uTun.y,vP.y-uTun.w,uTun.z);
  #ifdef INST
  ins=mod(floor(vS*.125),2.); tq=vec3(0.,vL.y,vP.x);
  #endif
  float sun=ins>.98?0.:sunVis(vP+Ng*.03,Ng)*(1.-ins); sun*=smoothstep(.0,.35,ao);
  vec3 dnx=dFdx(Ng),dny=dFdy(Ng); float va=min(.30*(dot(dnx,dnx)+dot(dny,dny)),.16); float nv=abs(dot(N,V))+1e-4,a=max(sqrt(r*r*r*r+va*2.),.004); vec3 F0=mix(vec3(.04*sp),alb,mt),dif=alb*(1.-mt),c=vec3(0);
  float nl=dot(N,uSunDir); if(nl>0.&&sun>0.){ vec3 H=normalize(V+uSunDir); float nh=sat(dot(N,H)),vh=sat(dot(V,H)); float a2=a*a,d=(nh*a2-nh)*nh+1.; float D=a2/(PI*d*d),Vs=.5/(nl*(nv*(1.-a)+a)+nv*(nl*(1.-a)+a)); vec3 F=F0+(1.-F0)*pow(1.-vh,5.); c+=(dif/PI+min(D*Vs,40.)*F)*uSunCol*nl*sun; if(cc>0.){ float n2=sat(dot(Ng,H)); float ac=.0007+va,dc=(n2*ac-n2)*n2+1.; c+=min(ac/(PI*dc*dc)*.25,320.)*(.04+.96*pow(1.-vh,5.))*uSunCol*nl*sun*cc*(1.-.72*smoothstep(.012,.10,va)); } }
  c+=dif/PI*ambient(N)*ao*gDim*(1.-ins*.96)*(1.+cab*2.2); if(gDim<.995||roomOut()){ c+=(dif+F0*.35)*roomLight(vP,N)*ao; vec3 rs=roomShine(vP,reflect(-V,Ng),.05); c+=rs*(cc*(.05+.95*pow(1.-abs(dot(Ng,V)),5.))+F0*.4)*sat(ao*1.25); } vec2 ab=envAB(r,nv); vec3 R=reflect(-V,N); float so=sat(pow(nv+ao,exp2(-16.*r-1.))-1.+ao); c+=envAt(R,k<3?min(1.,r*1.4):r)*(F0*ab.x+ab.y*sp)*so*mix(1.,.35,uDirt*low);
  if(cc>0.){ vec3 w=vec3(vn(vL.xz*34.+vL.y*21.),vn(vL.zy*31.),vn(vL.xy*33.+vL.z*19.))-.5; vec3 Rc=reflect(-V,normalize(Ng+w*.006)); float f=.04+.96*pow(1.-abs(dot(Ng,V)),5.); f*=cc*(1.-.72*smoothstep(.012,.10,va)); c*=1.-f; c+=envAt(Rc,min(sqrt(va)*1.2,.5))*f*sat(ao*1.25); }
  // street lamps slide over the bodywork as sharp highlights
  c+=(dif/PI+F0*.12)*lampAt(vP,N)*ao*.55; if(uLamp>.01) for(int i=0;i<4;i++){ vec3 L=uLampP[i].xyz-vP; float d2=dot(L,L); if(uLampP[i].w<=0.||d2>900.) continue; L/=sqrt(d2); vec3 Rr=reflect(-V,Ng); float s=sat(dot(Rr,L)); c+=vec3(1.,.80,.55)*(cc*pow(s,900.)*.6+F0*pow(s,60.)*.35*sat(dot(N,L)))*uLampP[i].w*uLamp*60./(d2+20.)*ao; }
  if(ins>.01){ vec3 te=tunnelLight(tq.x,tq.y,tq.z,N); c+=(dif/PI+F0*.25)*te*ins*ao; }
  float wt=uWet*(1.-ins); if(wt>.01&&cc>0.&&dist<9.){ vec2 q=vL.xz*70.; vec2 id=floor(q); float h=h21(id); float dr=smoothstep(.42,.30,length(fract(q)-.5))*step(.72,h)*sat(vLn.y*2.); c+=dr*(envAt(reflect(-V,normalize(Ng+vec3(fract(q).x-.5,0,fract(q).y-.5)*1.4)),.1)*.22-c*.10)*wt; }
  #ifndef INST
  if(cab>.01){ vec3 q=vec3(0.,uMirC[1].y-.36,uMirC[1].z-.12)-vL; float d2=dot(q,q); c+=dif*vec3(.75,.85,1.)*(.030*uNight+.02*ins)*(.4+.6*sat(dot(vLn,q)/sqrt(d2)))/(d2+.12)*cab; }
  #endif
  c+=em; o_=vec4(applyFog(c,vP),mark);
}`;
const GLASS_FS = HEAD + /* glsl */`
uniform vec4 uDecC,uDecG,uDecF,uCrack; uniform sampler2D tDec; uniform float uTint;
void main(){ if(dot(vec4(vP,1.),uClip)<0.) discard; int k=int(vM.x*255.+.5)&127; vec3 tint=vC.rgb*vC.rgb; vec3 V=normalize(uCam-vP),N=normalize(vN); if(!gl_FrontFacing) N=-N; gDim=roomDim(vP); float nv=abs(dot(N,V)); float f=.045+.955*pow(1.-nv,5.); vec3 R=reflect(-V,N); if(!gl_FrontFacing) f*=.35;
  vec3 e=envAt(R,0.); vec3 c=e*f; float sun=sunVis(vP+N*.05,N)*(1.-uTun.x); vec3 H=normalize(V+uSunDir); float nh=sat(dot(N,H)); c+=uSunCol*sun*min(pow(nh,6000.)*220.,220.)*.05*sat(dot(N,uSunDir)*4.);
  if(uLamp>.01) for(int i=0;i<4;i++){ vec3 L=uLampP[i].xyz-vP; float d2=dot(L,L); if(uLampP[i].w<=0.) continue; c+=vec3(1.,.80,.55)*pow(sat(dot(R,normalize(L))),1400.)*1.2*uLampP[i].w*uLamp*60./(d2+20.)*f*8.; }
  if(uWet>.01&&k==11){ vec2 q=vec2(vL.x,vL.y+vL.z)*46.; q.y+=uTime*.6*step(.8,h11(floor(q.x))); float h=h21(floor(q)); float d=smoothstep(.40,.22,length(fract(q)-.5))*step(.62,h); c+=e*d*.16*uWet; f=max(f,d*.22*uWet); }
  bool win=k!=12&&vL.y>.55; float a=mix(win?mix(vM.w,.975,uTint):vM.w,1.,f); if(win) tint*=1.-uTint*.8; float cr=win?(vLn.z<-.35?uCrack.x:vLn.z>.35?uCrack.y:vLn.x<0.?uCrack.z:uCrack.w):0.; if(cr>.02){ // a star of thin cracks round the blow; side and rear panes fall out when it was hard
    bool fr=vLn.z<-.35,re=vLn.z>.35; vec2 q=fr||re?vec2(vL.x*sign(vLn.z)+(fr?.24:-.18),vL.y-1.15):vec2(vL.z<.22?vL.z+.22:vL.z-.62,vL.y-1.08); float rr=length(q),th=atan(q.y,q.x),px=max(fwidth(vL.x)+fwidth(vL.y)+fwidth(vL.z),.0012)*.62;
    if(!fr&&cr>.80){ float e=vn(q*vec2(8.,10.)+3.)*.42+vn(q*26.)*.16+rr*1.15; if(e<.74) discard; }
    float wob=.34*vn(vec2(rr*9.,floor(th*2.07+.5)*3.7))+.10*vn(vec2(rr*41.,th)),n1=vn(vec2(floor(th*2.07+wob)*5.3,1.7)),ln=abs(fract(th*2.07+wob)-.5)*rr*.48,l2=abs(fract(th*5.3+wob*2.+.3)-.5)*rr*.19,rg=abs(fract(rr*9.5+vn(vec2(th*3.,2.))*.8)-.5)/9.5,reach=(.16+cr*1.25)*(.45+.85*n1);
    float g=sat(1.-ln/px)*step(rr,reach)+sat(1.-l2/px)*step(rr,reach*.42)*step(.35,n1)*.8+sat(1.-rg/px)*step(.52,vn(vec2(th*4.,floor(rr*9.5)*3.)))*step(rr,reach*.5)*.8; g=sat(g)*min(1.,.0034/px); g=max(g,(1.-smoothstep(.010,.034,rr+vn(q*140.)*.018))*.75);
    c+=(ambient(N)*.20+uSunCol*sun*.045)*g; a=max(a,g*.55); }
  if(uDecC.w>.5&&uDecG.y>0.&&win&&vLn.z>.08&&abs(vLn.x)<.6){ vec2 u=vec2(vL.x/uDecG.y,dot(vL.yz-uDecG.xw,uDecF.xy)/uDecG.z); if(max(abs(u.x),abs(u.y))<1.){ float d=texture(tDec,u*.5+.5).r; vec3 w=uDecC.rgb*(ambient(N)/3.14159+uSunCol*sun*sat(dot(N,uSunDir))/3.14159+lampAt(vP,N)*.3+roomLight(vP,N)); if(!gl_FrontFacing) w*=.35; c=mix(c,w,d); a=mix(a,1.,d); tint*=1.-d; } } c+=tint*(ambient(N)*.16+uSunCol*sun*.05); if(k==12&&tint.r>tint.g*3.) c+=vec3(1.,.012,.006)*(uLt.x*1.5+uLt.y*.35); vec4 fg=fogAmount(vP); c=c*fg.rgb+fogColor(-V)*(1.-fg.rgb)*a; o_=vec4(c,a); }`;

const REAR = [.92, .23]; // half width and half height of the rear view, as tangents
const blackCube = () => new THREE.WebGLCubeRenderTarget(1, { type: HALF_T });
export const PAINTS = [ // name, base colour, metallic, roughness, flake, edge tint
  { n: 'أحمر ياقوتي', c: [.55, .010, .014], m: .45, r: .36, f: 1, e: .55 }, { n: 'أزرق ليلي', c: [.016, .065, .27], m: .55, r: .34, f: 1, e: 1.5 }, { n: 'رمادي معدني', c: [.17, .18, .195], m: .85, r: .32, f: 1, e: 1.1 }, { n: 'فضي', c: [.50, .515, .53], m: .92, r: .30, f: 1, e: 1.05 },
  { n: 'أبيض لؤلؤي', c: [.74, .73, .70], m: .22, r: .35, f: .5, e: 1.05 }, { n: 'أسود لامع', c: [.009, .009, .011], m: .3, r: .25, f: .4, e: 1 }, { n: 'برتقالي الغروب', c: [.70, .12, .008], m: .38, r: .34, f: 1, e: .6 },
  { n: 'أخضر غامق', c: [.010, .075, .038], m: .55, r: .34, f: 1, e: 1.5 }, { n: 'رملي', c: [.40, .315, .205], m: .10, r: .40, f: .2, e: 1 }, { n: 'أصفر', c: [.78, .42, .006], m: .15, r: .36, f: .4, e: .9 }, { n: 'كحلي غامق', c: [.0055, .017, .078], m: .50, r: .33, f: 1, e: 1.6 },
];

export const CarEnv = { // six small views of the surroundings, one refreshed each frame
  init(scene, terrain) { if (!Q.cube) return; this.scene = scene; this.terrain = terrain; this.back = new THREE.WebGLRenderTarget(Q.name === 'medium' ? 640 : 1024, Q.name === 'medium' ? 160 : 256, { type: HALF_T, depthBuffer: true }); const rc = this.rc = new THREE.PerspectiveCamera(2 * Math.atan(REAR[1]) * 180 / Math.PI, REAR[0] / REAR[1], .5, 2500); rc.matrixAutoUpdate = false; rc.layers.set(2); rc.layers.enable(3); rc.layers.enable(4); rc.updateProjectionMatrix(); this.rt = new THREE.WebGLCubeRenderTarget(Q.cube, { type: HALF_T, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true }); this.f = 0;
    const F = [[[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]]];
    this.cams = F.map(([x, y, z]) => { const c = new THREE.PerspectiveCamera(90, 1, .6, 1500); c.matrixAutoUpdate = false; c.userData.m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z).negate()); c.layers.set(2); c.updateProjectionMatrix(); return c; }); },
  face(f, p) { const c = this.cams[f]; c.matrix.copy(c.userData.m).setPosition(p); c.position.copy(p); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); c.matrixWorldAutoUpdate = false; const old = G.uCam.value.clone(); G.uCam.value.copy(p); this.terrain.select(c, .42); renderer.setRenderTarget(this.rt, f); renderer.setClearColor(0, 1); renderer.clear(true, true, false); renderer.render(this.scene, c); G.uCam.value.copy(old); },
  // what the driver sees in the mirrors: the road behind, drawn without our own car
  rear(car, U) {
    if (!this.back) return; const e = car.m.elements, c = this.rc, X = new THREE.Vector3(e[0], e[1], e[2]), Y = new THREE.Vector3(e[4], e[5], e[6]), B = new THREE.Vector3(e[8], e[9], e[10]); const p = new THREE.Vector3(e[12], e[13], e[14]).addScaledVector(Y, 1.15).addScaledVector(B, 1.5);
    c.matrix.makeBasis(X.clone().negate(), Y, B.clone().negate()).setPosition(p); c.position.copy(p); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); c.matrixWorldAutoUpdate = false; const old = G.uCam.value.clone(); G.uCam.value.copy(p); this.terrain.select(c, .5); renderer.setRenderTarget(this.back); renderer.setClearColor(0, 1); renderer.clear(true, true, false); renderer.render(this.scene, c); G.uCam.value.copy(old);
    U.uMirB.value.set(-X.x, -X.y, -X.z, Y.x, Y.y, Y.z, B.x, B.y, B.z);
  },
  aim(car, U, eye, mir) { // tilt each mirror toward the driver
    const e = car.m.elements, W = (x, y, z, w) => new THREE.Vector3(e[0] * x + e[4] * y + e[8] * z + e[12] * w, e[1] * x + e[5] * y + e[9] * z + e[13] * w, e[2] * x + e[6] * y + e[10] * z + e[14] * w); mir.forEach((m, i) => { if (!m) return; const V = eye.clone().sub(W(...m, 1)).normalize(), b = W([-.17, 0, .17][i], [-.045, -.02, -.045][i], 1, 0).normalize(), n = V.add(b).normalize(); U.uMirN.value[i].set(n.x, n.y, n.z, 0); U.uMirC.value[i].set(...m, [.62, .30, .62][i]); }); },
  update(p) { if (!this.rt) return; this.face(this.f, p); this.f = (this.f + 1) % 6; }, full(p) { if (this.rt) for (let i = 0; i < 6; i++) this.face(i, p); },
};

// number plate and dashboard pictures shared by every car
export const CarArt = {
  drawPlate(x, o) { const st = [['#f4f4f0', '#141416'], ['#f2c21c', '#141416'], ['#16171a', '#f2f2ee'], ['#1d5fae', '#ffffff']][o.s || 0]; x.save(); x.fillStyle = st[0]; x.fillRect(0, 0, 512, 128); x.strokeStyle = st[1]; x.lineWidth = 7; x.strokeRect(5, 5, 502, 118); x.lineWidth = 4; x.beginPath(); x.moveTo(256, 8); x.lineTo(256, 120); x.stroke(); x.fillStyle = st[1]; x.textAlign = 'center'; x.textBaseline = 'middle'; const fit = (t, cx, y, W, px) => { x.font = `700 ${px}px Alexandria,Tahoma`; const w = x.measureText(t).width; if (w > W) x.font = `700 ${Math.floor(px * W / w)}px Alexandria,Tahoma`; x.fillText(t, cx, y); }; fit(String(o.n || '').replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]), 132, 66, 226, 70); x.direction = 'rtl'; fit([...(o.l || '')].join(' '), 382, 60, 226, 66); x.restore(); },
  async load() { this.lampB = await loadBitmap('lamps.webp'); this.strip = await loadBitmap('cardet.webp'); const n = 14, s = this.strip.width; this.layers = await Promise.all(Array.from({ length: n }, (_, i) => createImageBitmap(this.strip, 0, i * s, s, s, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))); },
  init() {
    this.lamp = { value: tex(this.lampB, { aniso: 4 }) }; this.t = { value: texArray(this.layers, false, 8) }; this.layers = this.strip = null; const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#1a1a1c'; x.lineWidth = 7; x.strokeRect(5, 5, 502, 118); this.drawPlate(x, { l: 'سرب', n: '2027', s: 0 }); this.plate = { value: tex(c, { aniso: 8, wrap: THREE.ClampToEdgeWrapping }) };
    const d = this.dash = document.createElement('canvas'); d.width = 1024; d.height = 320; this.dx = d.getContext('2d'); const t = this.dashT = tex(d, { mips: false, wrap: THREE.ClampToEdgeWrapping }); this.dashU = { value: t }; this.draw(0, 0, 'N', null, 0);
  },
  // left half: gauges behind the steering wheel; right half: the live map in the middle of the dashboard
  draw(kmh, rpm, gear, map, yaw) {
    const x = this.dx, F = '"Alexandria",Tahoma,sans-serif'; x.fillStyle = '#05070a'; x.fillRect(0, 0, 1024, 320); const dial = (cx, cy, r, v, n, lab, red) => { x.lineWidth = 3; x.strokeStyle = '#5a6470'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); x.font = `600 17px ${F}`; x.textAlign = 'center'; x.textBaseline = 'middle'; for (let i = 0; i <= n; i++) { const a = Math.PI * (.80 + 1.4 * i / n), c = Math.cos(a), s = Math.sin(a); x.strokeStyle = i / n >= red ? '#ff4a32' : '#e8edf2'; x.lineWidth = 4; x.beginPath(); x.moveTo(cx + c * (r - 4), cy + s * (r - 4)); x.lineTo(cx + c * (r - 16), cy + s * (r - 16)); x.stroke(); x.fillStyle = '#dfe6ec'; x.fillText(lab(i), cx + c * (r - 33), cy + s * (r - 33)); } const a = Math.PI * (.80 + 1.4 * clamp(v)); x.strokeStyle = '#ff5a36'; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx - Math.cos(a) * 14, cy - Math.sin(a) * 14); x.lineTo(cx + Math.cos(a) * (r - 22), cy + Math.sin(a) * (r - 22)); x.stroke(); x.fillStyle = '#1a2028'; x.beginPath(); x.arc(cx, cy, 13, 0, 7); x.fill(); };
    dial(122, 168, 112, kmh / 320, 8, i => i * 40, 2); dial(390, 168, 112, rpm / 9000, 9, i => i, .86); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `700 50px ${F}`; x.fillText(Math.round(kmh), 256, 128); x.font = `500 17px ${F}`; x.fillStyle = '#9fb0bf'; x.fillText('كم/س', 256, 168); x.font = `700 38px ${F}`; x.fillStyle = '#58c4ff'; x.fillText(gear, 256, 222);
    if (map) { x.save(); x.beginPath(); x.rect(516, 4, 504, 312); x.clip(); x.translate(768, 190); x.rotate(-yaw); x.scale(1.5, 1.5); x.drawImage(map[0], -map[1], -map[2]); x.restore(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(768, 172); x.lineTo(780, 204); x.lineTo(768, 196); x.lineTo(756, 204); x.closePath(); x.fill(); } this.dashT.needsUpdate = true;
  },
};
export function carUniforms(o = {}) {
  const u = v => ({ value: v }), env = CarEnv.rt; return { uPaint: u(new THREE.Vector3(.4, .01, .01)), uPT: u(new THREE.Vector4(.85, .3, 1, 1)), uLt: u(new THREE.Vector4()), uLt2: u(new THREE.Vector4(1, 0, 0, 0)), uTun: u(new THREE.Vector4()), uLampP: u([0, 1, 2, 3].map(() => new THREE.Vector4())), tCar: u((env || blackCube()).texture), uCarLod: u(Math.log2(Q.cube || 2) - 1), uDirt: u(0), uSpin: u(0), uIn: u(0), uScr: u(1), uId: u(1), tMir: u(CarEnv.back?.texture || null), uMirN: u([0, 1, 2].map(() => new THREE.Vector4())), uMirC: u([0, 1, 2].map(() => new THREE.Vector4())), uMirB: u(new THREE.Matrix3()), uMirT: u(new THREE.Vector2(1 / REAR[0], 1 / REAR[1])), uDecC: u(new THREE.Vector4()), uDecS: u(new THREE.Vector4()), uDecH: u(new THREE.Vector4()), uDecR: u(new THREE.Vector4()), uDecT: u(new THREE.Vector4()), uDecG: u(new THREE.Vector4()), uDecF: u(new THREE.Vector4()), tDec: u(null), uCrack: u(new THREE.Vector4()), uDents: u(0), uDent: u(Array.from({ length: 6 }, () => new THREE.Vector4())), uDentN: u(Array.from({ length: 6 }, () => new THREE.Vector4())), uRim: u(new THREE.Vector4()), uShift: u(new THREE.Vector4()), uZone: u(new THREE.Vector4()), uStp: u(new THREE.Vector4()), uStpC: u(new THREE.Vector3(1, 1, 1)), uSeat: u(new THREE.Vector4()), uHoodP: u(new THREE.Vector4()), uRoofP: u(new THREE.Vector4()), uHLc: u(new THREE.Vector3(1, .96, .90)), uTS: u(0), uTint: u(0), uMatte: u(0), tCarT: CarArt.t, tPlate: u(CarArt.plate.value), tDash: CarArt.dashU, tLamp: CarArt.lamp, ...o };
}
export const carMat = (U, inst) => mat({ name: 'car', vs: inst ? INST_VS : VS, fs: FS, uniforms: U, side: THREE.DoubleSide, defines: { CUBE: Q.cube ? 1 : 0, ...(inst ? { INST: 1 } : {}) } });
export const glassMat = U => mat({ name: 'glass', vs: VS, fs: GLASS_FS, uniforms: U, side: THREE.DoubleSide, transparent: true, premult: true, defines: { CUBE: Q.cube ? 1 : 0 } });
export const carDepth = () => depthMat('in vec3 position; in vec4 normal; void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position-normal.xyz*.030,1.); }');
export const instDepth = () => depthMat('in vec3 position; in vec4 iA,iB,iC; void main(){ mat4 m=transpose(mat4(iA,iB,iC,vec4(0,0,0,1))); gl_Position=projectionMatrix*viewMatrix*m*vec4(position,1.); }');

// how high it stands and how the wheels lean
export const HGT = [[0, 'الأصلي'], [.028, 'نازلة شوي'], [.052, 'نازلة'], [.078, 'عالأرض'], [-.045, 'مرفوعة'], [-.095, 'مرفوعة كثير']], CAM = [[0, 'مستقيمة'], [.045, 'ميلان خفيف'], [.085, 'ميلان'], [.135, 'ميلان كبير']];
// panels that can be another colour: on cars built of separate panels the vertices are marked, on the others an outline is given
const PANEL = { saloon: { h: [.715, .765, -2.045, -1.005, .20], r: [.592, -.145, 1.145, 1.25] }, classic: { h: [.64, .70, -1.97, -.80, .10], r: [.52, -.10, .62, 1.16] }, pickup: { h: [.545, .60, -2.30, -1.38, .08], r: [.555, -.58, .72, 1.50] }, coupe: { h: [.70, .90, -2.215, -.70, .08], r: [.62, .02, 1.17, 1.14] }, rear: { h: [.4625, .6825, -1.868, -.62, 0], r: [.525, -.04, .64, 1.10] } };
function panels(pack) {
  if (pack.pan) return pack.pan; const I = pack.info, g = pack.geo.body, P = g.attributes.position.array, N = g.attributes.normal.array, M = g.attributes.aM.array, T = g.index.array, n = P.length / 3; if (PANEL[I.id]) return pack.pan = PANEL[I.id]; const map = new Map(), w = new Int32Array(n), par = new Int32Array(n); for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] * 5000) * 73856093 ^ Math.round(P[i * 3 + 1] * 5000) * 19349663 ^ Math.round(P[i * 3 + 2] * 5000) * 83492791; const v = map.get(k); if (v === undefined) map.set(k, i); w[i] = v ?? i; par[i] = i; } const find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; const own = i => (M[i * 4] & 127) === 1 || (M[i * 4] & 127) === 2; for (let t = 0; t < T.length; t += 3) { if (!own(T[t])) continue; const a = find(w[T[t]]); par[find(w[T[t + 1]])] = a; par[find(w[T[t + 2]])] = a; }
  const C = new Map(); for (let i = 0; i < n; i++) { if (!own(i)) continue; const r = find(w[i]); let c = C.get(r); if (!c) C.set(r, c = { n: 0, y: 0, z: 0, up: 0, x: 0, x0: 9 }); c.n++; c.x0 = Math.min(c.x0, P[i * 3]); c.y += P[i * 3 + 1]; c.z += P[i * 3 + 2]; c.up += N[i * 4 + 1] / 32767; c.x = Math.max(c.x, Math.abs(P[i * 3])); } let hood = null, roof = null; for (const [r, c] of C) { if (c.up / c.n < .66 || c.n < 90 || c.x0 > -.35) continue; if (c.z / c.n < I.hub[0][2] + .75 && c.x > .35 && (!hood || c.n > hood[1].n)) hood = [r, c]; if (c.y / c.n > I.hood + .22 && c.x < .82 && (!roof || c.y / c.n > roof[1].y / roof[1].n)) roof = [r, c]; } for (let i = 0; i < n; i++) { if (!own(i)) continue; const r = find(w[i]); if (hood && r === hood[0]) M[i * 4 + 3] = 254; else if (roof && r === roof[0]) M[i * 4 + 3] = 253; } g.attributes.aM.needsUpdate = true; return pack.pan = { h: hood ? null : 0, r: roof ? null : 0 };
}
export class CarModel {
  static panels = panels;
  constructor(pack, shadows) {
    const { info: I, geo } = pack; this.info = this.I = I; this.hw = I.half; this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; this.body = new THREE.Group(); this.root.add(this.body); const U = this.u = carUniforms(); this.m = carMat(U); const gm = glassMat(U);
    const add = (g, p = this.body, m = this.m, ord = 1) => { const o = new THREE.Mesh(g, m); o.renderOrder = ord; o.layers.enable(3); p.add(o); return o; };
    this.add = add; this.gm = gm; this.geo = geo; this.shadows = shadows; this.shell = add(geo.body); if (geo.sign && pack.sign) add(geo.sign); if (geo.glass) this.glass = add(geo.glass, this.body, gm, 80); this.open = [0, 0];
    this.wheels = I.hub.map((w, i) => { const g = new THREE.Group(), sp = new THREE.Group(), L = w[0] < 0; g.position.set(...w); const o = add(i > 1 && geo.wheel2 ? geo.wheel2 : geo.wheel, sp); if (!L) o.rotation.y = Math.PI; let c = null; if (geo.caliper) { c = add(geo.caliper, g); if (!L) c.rotation.y = Math.PI; } g.add(sp); this.root.add(g); return { g, sp, base: w, o, c, L, w2: i > 1 && geo.wheel2 ? 'wheel2' : 'wheel' }; });
    if (geo.steer) { const p = new THREE.Group(); p.position.set(...I.steer); p.rotation.x = I.tilt; const t = new THREE.Group(); p.add(t); add(geo.steer, t); this.body.add(p); this.steer = t; }
    if (shadows) { this.sh = new THREE.Mesh(geo.lod1, carDepth()); this.sh.matrixAutoUpdate = false; this.sh.userData.moves = 1; shadows.add(this.sh, [0, 1]); if (geo.glass) { this.shG = new THREE.Mesh(geo.glass, this.sh.material); this.shG.matrixAutoUpdate = false; this.shG.userData.moves = 1; shadows.add(this.shG, [0, 1]); } this.shW = this.wheels.map((w, i) => { const r = (i > 1 && I.R2 || I.R) * .97, c = new THREE.CylinderGeometry(r, r, .22, 18).rotateZ(Math.PI / 2); c.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 4), 4)); const o = new THREE.Mesh(c, this.sh.material); o.matrixAutoUpdate = false; o.userData.moves = 1; shadows.add(o, [0, 1]); return o; }); }
    this.spin = [0, 0, 0, 0]; this.drop = 0; this.camber = 0; this.track = 0; this.pk = '0,0,0,0,0,0,0';
  }
  // what the workshop bolted on: r is the car's record
  fit(r, pack) {
    const o = { rs: r.rs, sz: r.sz, wd: r.wd }; for (const [i, w] of this.wheels.entries()) { w.o.geometry = wheelGeo(pack, w.w2, o); const col = CAL[r.cal || 0][0]; if (col) { const g = calGeo(pack, i > 1 && w.w2 === 'wheel2' ? 'wheel2' : 'wheel', col); if (w.c) w.c.geometry = g; else { w.c = this.add(g, w.g); if (!w.L) w.c.rotation.y = Math.PI; } w.c.visible = true; } else if (w.c) { if (this.geo.caliper) w.c.geometry = this.geo.caliper; else w.c.visible = false; } }
    this.drop = HGT[r.hgt || 0][0]; this.camber = CAM[r.cam || 0][0]; this.track = [0, .012, .026][r.wd || 0] + (r.arc ? .022 : 0); const k = partKey(r); if (k !== this.pk) { this.pk = k; const q = bodyParts(pack, r), bd = r.wg ? bareBody(pack) : this.geo.body; if (this.shell.geometry !== bd) { this.shell.geometry = bd; if (this.cutB) this.cutB.geometry = this.cutPart(bd); } if (this.ex) this.ex.visible = false; if (q) { if (this.ex) { this.ex.geometry.dispose(); this.ex.geometry = q.geo; this.ex.visible = true; } else this.ex = this.add(q.geo); if (this.shadows) { if (!this.shX) { this.shX = new THREE.Mesh(q.geo, this.sh.material); this.shX.matrixAutoUpdate = false; this.shX.userData.moves = 1; this.shadows.add(this.shX, [0, 1]); this.shX.visible = this.root.visible; } else this.shX.geometry = q.geo; } } this.hasX = !!q; if (this.shX) this.shX.visible = !!q && this.root.visible; this.px = q?.pipes || null; } this.pk0 = pack;
  }
  exits() { return this.px ||= this.pk0 ? tails(this.pk0).map(q => [q.x, q.y, q.z + .02]) : []; } // where the exhaust comes out
  // front doors: side 0 left, 1 right; a in radians. The body in one piece is swapped for the cut pieces only while a door is open
  door(side, a) {
    const g = this.geo, D = this.I.door; if (!D || !g.doorL) return; this.open[side] = a; const on = this.open[0] > .002 || this.open[1] > .002; if (on && !this.cut) { const part = this.cutPart; const G2 = this.cut = new THREE.Group(); this.body.add(G2); this.cutB = this.add(part(this.shell.geometry), G2); this.add(g.bodyX, G2); if (g.glass) this.add(part(g.glass), G2, this.gm, 80); if (g.glassX) this.add(g.glassX, G2, this.gm, 80);
      this.hingeG = [[1, g.doorL, g.dglassL], [-1, g.doorR, g.dglassR]].map(([s, d, w]) => { const p = new THREE.Group(), q = new THREE.Group(), x = D.hinge[0] * s, z = D.hinge[1]; p.position.set(x, 0, z); q.position.set(-x, 0, -z); p.add(q); this.add(d, q); if (w) this.add(w, q, this.gm, 80); G2.add(p); let sh = null; if (this.shadows) { sh = new THREE.Mesh(d, this.sh.material); sh.matrixAutoUpdate = false; sh.userData.moves = 1; sh.visible = false; this.shadows.add(sh, [0, 1]); } return { p, q, s, sh }; }); }
    if (this.cut) { this.cut.visible = on; this.hingeG.forEach((h, i) => { h.p.rotation.y = -h.s * this.open[i]; if (h.sh) { h.sh.visible = on && this.root.visible && this.open[i] > .02; } }); } this.shell.visible = !on; if (this.glass) this.glass.visible = !on;
  }
  cutPart(q) { const o = new THREE.BufferGeometry(); for (const k in q.attributes) o.setAttribute(k, q.attributes[k]); o.setIndex(q.index); o.setDrawRange(0, q.userData.parts[0]); o.boundingSphere = q.boundingSphere; return o; }
  doorShade() { if (this.cut?.visible) for (const h of this.hingeG) if (h.sh?.visible) { h.sh.matrix.copy(h.q.matrixWorld); h.sh.matrixWorld.copy(h.q.matrixWorld); } }
  // where lettering fits on this body, measured once from its own shape
  static places(pack) {
    if (pack.dec) return pack.dec; const I = pack.info, g = pack.geo.body, P = g.attributes.position.array, N = g.attributes.normal.array, M = g.attributes.aM.array, n = P.length / 3, zf = I.hub[0][2] + I.R + .12, zr = I.hub[2][2] - (I.R2 || I.R) - .12; const side = [], rear = []; let roofY = 0, roofZ = 0, roofN = 0, w = 0; for (let i = 0; i < n; i++) { const k = M[i * 4] & 127; if (k !== 1 && k !== 2) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = Math.abs(N[i * 4]) / 32767, ny = N[i * 4 + 1] / 32767, nz = N[i * 4 + 2] / 32767; w = Math.max(w, Math.abs(x)); if (nx > .6 && z > zf && z < zr) side.push(y); if (ny > .85 && y > roofY) roofY = y; if (nz > .45 && z > I.hub[2][2] + .2 && y > .45) rear.push([y, z]); } for (let i = 0; i < n; i++) { const k = M[i * 4] & 127; if ((k === 1 || k === 2) && N[i * 4 + 1] > 26000 && P[i * 3 + 1] > roofY - .10) { roofZ += P[i * 3 + 2]; roofN++; } } side.sort((a, b) => a - b); const q = (a, t) => a[Math.floor((a.length - 1) * t)] ?? .6, lo = q(side, .04), hi = q(side, .92), yc = lerp(lo, hi, .54), zs = []; for (let i = 0; i < n; i++) { const k = M[i * 4] & 127, z = P[i * 3 + 2]; if ((k === 1 || k === 2) && Math.abs(N[i * 4]) > 19600 && z > zf && z < zr && Math.abs(P[i * 3 + 1] - yc) < (hi - lo) * .22) zs.push(z); } zs.sort((a, b) => a - b); const z0 = q(zs, .02), z1 = q(zs, .98), hl = Math.min((z1 - z0) / 2 * .93, (hi - lo) * 1.9), D = {}; D.side = [(z0 + z1) / 2, yc, hl, hl / 4]; const hw = Math.min(.60, w * .66); D.hood = [I.hub[0][2] + .10, hw, hw / 4 * 1.15, 0]; D.roof = [roofN ? roofZ / roofN : 0, Math.min(.52, w * .56), Math.min(.52, w * .56) / 4, roofY - .22];
    rear.sort((a, b) => a[0] - b[0]); const ry = rear.length ? rear[Math.floor(rear.length * .72)][0] : .8; D.tail = [ry, .46, .115, I.hub[2][2] + .25]; let gx = 0; const G2 = []; if (pack.geo.glass) { const p = pack.geo.glass.attributes.position.array, m = pack.geo.glass.attributes.normal.array, km = pack.geo.glass.attributes.aM.array; for (let i = 0; i < p.length / 3; i++) { if ((km[i * 4] & 127) === 12 || p[i * 3 + 1] < .6 || m[i * 4 + 2] / 32767 < .12 || Math.abs(m[i * 4]) / 32767 > .5 || p[i * 3 + 2] < .3) continue; G2.push([p[i * 3 + 1], p[i * 3 + 2]]); gx = Math.max(gx, Math.abs(p[i * 3])); } } if (G2.length > 3) { G2.sort((a, b) => a[0] - b[0]); const m = Math.max(1, Math.floor(G2.length * .08)), av = (l, i) => l.reduce((a, b) => a + b[i], 0) / l.length, lo2 = G2.slice(0, m), hi2 = G2.slice(-m), y0 = av(lo2, 0), y1 = av(hi2, 0), a0 = av(lo2, 1), a1 = av(hi2, 1), L = Math.hypot(y0 - y1, a0 - a1) || 1, gw = Math.min(gx * .80, L * .40 * 4); D.glass = [(y0 + y1) / 2, gw, gw / 4, (a0 + a1) / 2]; D.fall = [(y0 - y1) / L, (a0 - a1) / L]; } else { D.glass = [0, 0, 0, 0]; D.fall = [-1, 0]; } return pack.dec = D;
  }
  // the owner's lettering: {t text, f font, c colour, s size, p places}
  letter(o, pack) {
    const U = this.u; if (!o?.t) { U.uDecC.value.w = 0; return; } const c = this.dc ||= document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 256); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; let px = 190; const F = s => `${o.w || 700} ${s}px ${o.f || 'Alexandria'}, Alexandria, Tahoma`; x.font = F(px); const m = x.measureText(o.t), hgt = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || px, k = Math.min(980 / Math.max(m.width, 1), 236 / hgt); px *= Math.min(k, 1.15); x.font = F(px); const m2 = x.measureText(o.t); x.fillText(o.t, 512, 128 + (m2.actualBoundingBoxAscent - m2.actualBoundingBoxDescent) / 2);
    if (!this.dt) this.dt = tex(c, { aniso: 8, wrap: THREE.ClampToEdgeWrapping }); this.dt.needsUpdate = true; U.tDec.value = this.dt; U.uDecC.value.set(...o.c, 1); const D = CarModel.places(pack), s = o.s || 1, put = (u, d, on) => u.value.set(d[0], on ? d[1] * s : 0, on ? d[2] * s : 0, d[3]); const sd = D.side; U.uDecS.value.set(sd[0], sd[1], o.p.side ? sd[2] * s : 0, sd[3] * s); put(U.uDecH, D.hood, o.p.hood); put(U.uDecR, D.roof, o.p.roof); put(U.uDecT, D.tail, o.p.tail || (o.p.glass && !D.glass[1])); put(U.uDecG, D.glass, o.p.glass); U.uDecF.value.set(...D.fall, 0, 0);
  }
  // number plate with the owner's letters and digits
  plate(o) { if (!o) { this.u.tPlate.value = CarArt.plate.value; return; } const c = this.pc ||= document.createElement('canvas'); c.width = 512; c.height = 128; CarArt.drawPlate(c.getContext('2d'), o); if (!this.pt) this.pt = tex(c, { aniso: 8, wrap: THREE.ClampToEdgeWrapping }); this.pt.needsUpdate = true; this.u.tPlate.value = this.pt; }
  // light under the car
  neon(col) { if (!this.nm) { if (!col) return; const h = this.hw, g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); this.nu = { uCol: { value: new THREE.Vector3() }, uH: { value: new THREE.Vector4(h[0], h[1], 0, 0) } }; const m = this.nm = new THREE.Mesh(g, mat({ name: 'neon', transparent: true, blending: THREE.AdditiveBlending, uniforms: this.nu, offset: -6, vs: 'in vec3 position; uniform vec4 uH; out vec2 v; out vec3 vP; void main(){ v=position.xz*(uH.xy+vec2(1.1)); vP=(modelMatrix*vec4(v.x,.045,v.y,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }', fs: 'in vec2 v; in vec3 vP; uniform vec3 uCol; uniform vec4 uH; void main(){ vec2 q=abs(v)-uH.xy+vec2(.28,.34); float d=length(max(q,0.))+min(max(q.x,q.y),0.); float g=exp(-abs(d)*(d>0.?3.1:1.6))*smoothstep(1.25,.4,d); o_=vec4(uCol*g*uH.z,1.); }' })); m.renderOrder = 45; m.frustumCulled = false; this.root.add(m); } this.nm.visible = !!col; if (col) this.nu.uCol.value.set(...col); }
  paint(i) { const p = PAINTS[i % PAINTS.length], U = this.u; U.uPaint.value.set(...p.c); U.uPT.value.set(p.m, p.r, p.f, p.e); this.paintI = i; }
  // pose: matrix of the body plus wheel heights, steering and spin from physics
  pose(m, wheelY, steer, spinRate, dt) {
    this.root.matrix.copy(m); this.root.matrixWorldNeedsUpdate = true; this.wheels.forEach((w, i) => { w.g.position.set(w.base[0] + (w.L ? -this.track : this.track), wheelY[i], w.base[2]); w.g.rotation.set(0, i < 2 ? -steer[i] : 0, (w.L ? -1 : 1) * this.camber * (i > 1 ? 1 : .8), 'YXZ'); const r = clamp(spinRate[i] * dt, -.42, .42); this.spin[i] = (this.spin[i] + r) % TAU; w.sp.rotation.x = -this.spin[i]; }); if (this.steer) this.steer.rotation.z = -steer[0] * 5.5;
    this.u.uSpin.value = Math.abs(spinRate[2]) / 60; this.root.updateMatrixWorld(true); if (this.sh) { this.sh.matrix.copy(this.body.matrixWorld); this.sh.matrixWorld.copy(this.sh.matrix); if (this.shG) { this.shG.matrix.copy(this.sh.matrix); this.shG.matrixWorld.copy(this.sh.matrix); } if (this.shX && this.hasX) { this.shX.matrix.copy(this.sh.matrix); this.shX.matrixWorld.copy(this.sh.matrix); } this.wheels.forEach((w, i) => { this.shW[i].matrix.copy(w.g.matrixWorld); this.shW[i].matrixWorld.copy(w.g.matrixWorld); }); this.doorShade(); }
  }
  free() { this.ex?.geometry.dispose(); for (const o of [this.sh, this.shG, this.shX, ...(this.shW || []), ...(this.hingeG || []).map(h => h.sh)]) if (o) { o.parent?.remove(o); } this.m.dispose(); this.glass?.material.dispose(); }
  show(v) { this.root.visible = v; if (this.sh) { this.sh.visible = v; if (this.shG) this.shG.visible = v && !this.inside; if (this.shX) this.shX.visible = v && this.hasX; this.shW.forEach(o => o.visible = v); if (!v && this.hingeG) for (const h of this.hingeG) if (h.sh) h.sh.visible = false; } }
}
