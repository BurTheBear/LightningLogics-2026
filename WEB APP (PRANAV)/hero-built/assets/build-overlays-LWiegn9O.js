import{R as jn}from"./app-data-XS5NiF2c.js";import{G as Zo,a5 as Go,M as Fn,p as bo,r as it,C as Xo,S as wa,c as An,s as ys,v as Ss,t as As,u as ws,D as ls,e as Wa,F as Sn,n as c,V as wo,a6 as Cs,a7 as Ha,g as Es,w as _s,a8 as bs}from"./three-core-C9FGKQpY.js";const To=" ",$o='"Archivo", "Archivo Fallback", system-ui, -apple-system, sans-serif',Mn=-.144,qo=.298,Ts=.26,bn=.348,wn=(Mn+qo)*.5,io=Ts*.5,j=.003,le=.0036,jt=.0325,Ga=jt,Fs=.072,Rs=.13,Ns=Rs+.0025,Ca=64,Xa=.032,na=.008,Pn=.005,Ve=.0046,Ya=.011,Aa=bn+.032,Ua=.495,cs=.006,Os=.0045,un=.0065,Ea=.018,aa=.345,za=.0032,Ps=.006,xs=.215,Va=.056,Ds=384,Is=512,fs="#F3F4F6",Ls="#FFFFFF",us="#9AA3AE",Wo=.04,zt=.3,xn=.14,_a=.18,ks=.24,Bs=.28,Ws=.17,Hs=.08,sa=.19,Dn=.28,st=.34,ia=.19,jo=.25,ra=.13,la=.21,$a=.15,nn=.25,Lo=.56,dn=.44,mn=.86,Co=.002,ja=.002,pn=.048,ca=.018,ba=48,fa=.013,Ta=32,Ka=.01,Fa=64,ua=-.14600000000000002,Xn=-.005,da=-.078,hn=.0032,ds=.106,Vt=Ns-ds,Gs=.082,Xs=.024,Ys=-.74,ms=cs+Os,Us=cs/ms,zs=[[-.062,.095],[.062,.095],[-.066,-.005],[.066,-.005],[-.058,-.106],[.058,-.106]],Vs=.064,$s=.0973,js=.131,Yn=[{side:1,frontSign:1,motorBaseX:.066,wheelBaseX:.106,baseZ:.072,slideX:.082},{side:-1,frontSign:1,motorBaseX:-.066,wheelBaseX:-.106,baseZ:.072,slideX:.082},{side:1,frontSign:-1,motorBaseX:.066,wheelBaseX:.106,baseZ:-.074,slideX:.098},{side:-1,frontSign:-1,motorBaseX:-.066,wheelBaseX:-.106,baseZ:-.074,slideX:.098}];function ro(e,o,n){return c.clamp((e-o)/Math.max(n-o,.001),0,1)}function Ra(e,o,n){const l=Math.max(o,Wo),w=Math.max(n,l+.045);return ro(e,l,w)}let ma=null;function pa(){if(ma)return ma;const e=zs.map(([C,S])=>{const K=Math.hypot(C,S);return{x:C,z:S,splayX:K>1e-4?C/K*.01:0,splayZ:K>1e-4?S/K*.01:0}}),o=new Set(["upper-deck","brass-standoffs","lower-deck","tt-motors","rubber-wheels"]),n=new Map(jn.map(C=>[C.id,C])),l=(C,S,K,he)=>{const He=n.get(C);return He?{staggerStart:He.stagger[0],staggerEnd:He.stagger[1],explodeLiftY:He.explodeOffset[1]}:{staggerStart:S,staggerEnd:K,explodeLiftY:he}},w={upperDeck:l("upper-deck",.38,.72,.09),brassStandoffs:l("brass-standoffs",.5,.8,.02),lowerDeck:l("lower-deck",.76,1,-.06),ttMotors:l("tt-motors",.72,.96,-.115),rubberWheels:l("rubber-wheels",.62,.88,-.115)},s=jn.filter(C=>!o.has(C.id)).map(C=>({id:C.id,ax:C.anchorLocal[0],ay:C.anchorLocal[1],az:C.anchorLocal[2],ox:C.explodeOffset[0],oy:C.explodeOffset[1],oz:C.explodeOffset[2],staggerStart:C.stagger[0],staggerEnd:C.stagger[1]})),v=new Map(s.map(C=>[C.id,C])),N=new Map(jn.map(C=>[C.name,C.id])),E=new Map([["fire-blanket",0],["blanket-arm",0],["arduino-uno-q",1],["ai-camera",1],["ultrasonic-head",1],["manual-stop",1],["upper-deck",2],["freenove-shield",2],["brass-standoffs",2],["battery-pack",2],["lower-deck",2],["tt-motors",3],["rubber-wheels",3],["led-and-ir",3]]),y=(C,S,K,he,He,pt)=>{let nt=Number.POSITIVE_INFINITY,Ge=Number.NEGATIVE_INFINITY;for(let G=0;G<he.length;G++){const Q=n.get(he[G]);Q&&(Q.stagger[0]<nt&&(nt=Q.stagger[0]),Q.stagger[1]>Ge&&(Ge=Q.stagger[1]))}const Dt=Number.isFinite(nt)?nt:He,Kt=Number.isFinite(Ge)?Ge:pt,Ce=Math.max(Wo,Dt),me=c.clamp((Kt-Dt)*.48,.05,.16);return{cellIndex:C,baseY:S,explodeLift:K,staggerStart:Dt,staggerEnd:Kt,fadeStart:Ce,fadeEnd:Math.min(1,Ce+me)}},B=[y(4,.348,.115,["fire-blanket","blanket-arm"],.08,.46),y(5,.15,n.get("arduino-uno-q")?.explodeOffset[1]??.165,["arduino-uno-q"],.2,.54),y(6,.131,w.upperDeck.explodeLiftY,["upper-deck"],.38,.72),y(7,.064,w.lowerDeck.explodeLiftY,["rubber-wheels","tt-motors","led-and-ir"],.62,.96)],U=[...jn].sort((C,S)=>C.stagger[0]-S.stagger[0]||C.stagger[1]-S.stagger[1]).map(C=>({id:C.id,staggerStart:C.stagger[0],staggerEnd:C.stagger[1]})),oe=U.length>0?U[0].staggerStart:.08;return ma={studioPrimaryInk:new Xo(fs),studioAccentInk:new Xo(Ls),studioMutedInk:new Xo(us),boltColumns:e,offAxisProjectionSpecs:s,offAxisSpecById:v,componentIdByName:N,componentTierIndex:E,disassemblyStepOrder:U,coreSpecs:w,tierSpecs:B,firstStaggerStart:oe},ma}const Kn=1024,qn=512,Zn=128,ps=Ds,hs=512,vs=Is,an=()=>{},Ko=.002,Ks=.24,qs=.2,Zs=.22,Qs=.18,Js=14,ei=11.5,qa=1/60,Za=0,$e=1,sn=2,Eo=3,ti=4,$t=8,Cn=9,In=10,xt=11,oi=`
attribute vec4 aStyle;

uniform vec4 uStateOpacity;
uniform vec4 uTierOpacity;
uniform vec4 uAlignOpacity;
uniform vec4 uTierY;
uniform vec4 uTierExtend;

varying float vAlpha;
varying float vToneMix;
varying float vDashCoord;
varying float vIsActive;
varying vec3 vLocalPos;
varying float vRelDepth;

void main() {
  vec3 pos = position;
  float ch = aStyle.w;
  float chOpacity = uStateOpacity.x;
  float isActive = 0.0;
  float tierExt = 1.0;
  float isTier = 0.0;

  if (ch > 10.5) {
    chOpacity = uAlignOpacity.w;
    isActive = 1.0;
  } else if (ch > 9.5) {
    chOpacity = uAlignOpacity.z;
  } else if (ch > 8.5) {
    chOpacity = uAlignOpacity.y;
  } else if (ch > 7.5) {
    chOpacity = uAlignOpacity.x;
  } else if (ch > 6.5) {
    chOpacity = uTierOpacity.w;
    pos.y += uTierY.w;
    tierExt = uTierExtend.w;
    isTier = 1.0;
  } else if (ch > 5.5) {
    chOpacity = uTierOpacity.z;
    pos.y += uTierY.z;
    tierExt = uTierExtend.z;
    isTier = 1.0;
  } else if (ch > 4.5) {
    chOpacity = uTierOpacity.y;
    pos.y += uTierY.y;
    tierExt = uTierExtend.y;
    isTier = 1.0;
  } else if (ch > 3.5) {
    chOpacity = uTierOpacity.x;
    pos.y += uTierY.x;
    tierExt = uTierExtend.x;
    isTier = 1.0;
  } else if (ch > 2.5) {
    chOpacity = uStateOpacity.w;
  } else if (ch > 1.5) {
    chOpacity = uStateOpacity.z;
  } else if (ch > 0.5) {
    chOpacity = uStateOpacity.y;
  }

  // Subtle architectural leader-tick extension along +X as each tier crossfades in/out (locked to 1.0 under reduced motion)
  if (isTier > 0.5 && pos.x > 0.016) {
    pos.x = mix(0.018, pos.x, mix(0.84, 1.0, tierExt));
  }

  vAlpha = aStyle.x * chOpacity;
  vToneMix = aStyle.y;
  vDashCoord = aStyle.z;
  vIsActive = isActive;
  vLocalPos = pos;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.16, 0.0, 1.0);
  vRelDepth = (-mvPos.z) - (-mvCenter.z);
  gl_Position = projectionMatrix * mvPos;
}
`,ni=`
uniform vec3 uPrimaryColor;
uniform vec3 uMutedColor;
uniform float uDashPeriod;
uniform float uDashDuty;
uniform float uAxisCrownY;

varying float vAlpha;
varying float vToneMix;
varying float vDashCoord;
varying float vIsActive;
varying vec3 vLocalPos;
varying float vRelDepth;

void main() {
  // Unconditional top-level fwidth preserves uniform control flow (0 ANGLE HLSL X3595 warnings)
  float dashFw = max(fwidth(vDashCoord), 0.0004);
  float isDashed = step(0.0, vDashCoord);
  // Centered symmetric dash pulse so every dashed rail anchors cleanly on its start datum without clipped leading pixels
  float centered = abs(fract(max(vDashCoord, 0.0) / uDashPeriod + 0.5) - 0.5);
  float edgeFw = clamp(dashFw / uDashPeriod, 0.010, 0.14);
  float halfDuty = uDashDuty * 0.5;
  float dashOn = 1.0 - smoothstep(halfDuty - edgeFw, halfDuty + edgeFw, centered);
  float dashMask = mix(1.0, dashOn, isDashed);

  // Subtle architectural radial, vertical crown, and camera-depth attenuation:
  // keeps core vernier & active component axis crisp while perimeter hairlines recede cleanly behind the 14 parts
  float radialR = length(vLocalPos.xz);
  float radialFade = mix(1.0, mix(0.70, 0.90, vIsActive), smoothstep(0.11, 0.42, radialR));
  float crownSpan = max(uAxisCrownY - 0.004, 0.18);
  float normY = clamp((vLocalPos.y - 0.004) / crownSpan, 0.0, 1.0);
  float isElevated = smoothstep(0.008, 0.022, vLocalPos.y);
  float verticalFade = 1.0 - mix(0.24, 0.08, vIsActive) * isElevated * smoothstep(0.66, 1.0, normY);
  float depthFade = mix(1.0, mix(0.60, 0.84, vIsActive), smoothstep(-0.04, 0.30, vRelDepth));

  float alpha = clamp(vAlpha * dashMask * radialFade * verticalFade * depthFade, 0.0, 1.0);
  if (alpha <= 0.002) discard;

  vec3 color = mix(uMutedColor, uPrimaryColor, vToneMix);
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}
`,ai=`
attribute vec3 aCenter;
attribute float aChannel;

uniform vec2 uBaseOpacity;
uniform vec2 uBadgeScale;
uniform vec4 uTierOpacity;
uniform vec4 uTierY;
uniform vec4 uTierExtend;

varying vec2 vUv;
varying float vOpacity;

void main() {
  vUv = uv;
  vec3 center = aCenter;
  float op = uBaseOpacity.x;
  float scaleT = uBadgeScale.x;
  float isTier = 0.0;

  if (aChannel > 4.5) {
    op = uTierOpacity.w;
    center.y += uTierY.w;
    scaleT = uTierExtend.w;
    isTier = 1.0;
  } else if (aChannel > 3.5) {
    op = uTierOpacity.z;
    center.y += uTierY.z;
    scaleT = uTierExtend.z;
    isTier = 1.0;
  } else if (aChannel > 2.5) {
    op = uTierOpacity.y;
    center.y += uTierY.y;
    scaleT = uTierExtend.y;
    isTier = 1.0;
  } else if (aChannel > 1.5) {
    op = uTierOpacity.x;
    center.y += uTierY.x;
    scaleT = uTierExtend.x;
    isTier = 1.0;
  } else if (aChannel > 0.5) {
    op = uBaseOpacity.y;
    scaleT = uBadgeScale.y;
  }

  if (isTier > 0.5) {
    center.x = mix(0.018, center.x, mix(0.84, 1.0, scaleT));
  }

  vOpacity = op;
  float chipScale = mix(0.92, 1.0, clamp(scaleT, 0.0, 1.0));
  vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
  mvCenter.xy += position.xy * chipScale;
  gl_Position = projectionMatrix * mvCenter;
}
`,si=`
uniform sampler2D uMap;
uniform float uMaxOpacity;

varying vec2 vUv;
varying float vOpacity;

void main() {
  // Uniform-only early exit preserves uniform control flow prior to texture2D (0 ANGLE HLSL X3595 warnings)
  if (uMaxOpacity <= 0.002) discard;
  vec4 texel = texture2D(uMap, vUv);
  float alpha = texel.a * vOpacity;
  if (alpha <= 0.002) discard;
  gl_FragColor = vec4(texel.rgb, alpha);
  #include <colorspace_fragment>
}
`,ha=`+348${To}mm`,Ia=[{id:"env-length",col:0,row:0,spec:{variant:"envelope",metric:`442${To}mm`}},{id:"env-width",col:0,row:1,spec:{variant:"envelope",metric:`260${To}mm`}},{id:"env-height",col:0,row:2,spec:{variant:"envelope",metric:`348${To}mm`}},{id:"wheel-dia",col:0,row:3,spec:{variant:"envelope",metric:`Ø65${To}mm`,align:"left"}},{id:"tier-0",col:1,row:0,spec:{variant:"tier",metric:`+348${To}mm`,label:"Suppression",referenceMetric:ha}},{id:"tier-1",col:1,row:1,spec:{variant:"tier",metric:`+150${To}mm`,label:"UNO Q compute",referenceMetric:ha}},{id:"tier-2",col:1,row:2,spec:{variant:"tier",metric:`+131${To}mm`,label:"Acrylic decks",referenceMetric:ha}},{id:"tier-3",col:1,row:3,spec:{variant:"tier",metric:`+64${To}mm`,label:"4WD drive",referenceMetric:ha}}];let Tn=null;function rn(e){const o=c.clamp(e,0,1);return o<.5?4*o*o*o:1-Math.pow(-2*o+2,3)/2}function ii(){return typeof performance<"u"&&typeof performance.now=="function"?performance.now()*.001:Date.now()*.001}function Qa(e,o,n,l,w){return e===o?o:o>e?Math.min(o,e+n/Math.max(l,.001)):Math.max(o,e-n/Math.max(w,.001))}function X(e,o,n,l,w,s,v,N,E,y,B,U=!1){if(e.push(n,l,w,s,v,N),U){const oe=Math.hypot(s-n,v-l,N-w);o.push(E,y,0,B,E,y,oe,B)}else o.push(E,y,-1,B,E,y,-1,B)}function D(e,o,n,l,w,s,v,N,E,y,B,U,oe=!1){const C=n*6;e[C]=l,e[C+1]=w,e[C+2]=s,e[C+3]=v,e[C+4]=N,e[C+5]=E;const S=n*8,K=oe?Math.hypot(v-l,N-w,E-s):-1,he=oe?0:-1;o[S]=y,o[S+1]=B,o[S+2]=he,o[S+3]=U,o[S+4]=y,o[S+5]=B,o[S+6]=K,o[S+7]=U}function Un(e,o){const n=new bo;return n.setAttribute("position",new Sn(e,3)),n.setAttribute("aStyle",new Sn(o,4)),n}function va(e,o,n,l,w,s){const v=Math.min(s,l*.5,w*.5);e.beginPath(),e.moveTo(o+v,n),e.lineTo(o+l-v,n),e.quadraticCurveTo(o+l,n,o+l,n+v),e.lineTo(o+l,n+w-v),e.quadraticCurveTo(o+l,n+w,o+l-v,n+w),e.lineTo(o+v,n+w),e.quadraticCurveTo(o,n+w,o,n+w-v),e.lineTo(o,n+v),e.quadraticCurveTo(o,n,o+v,n),e.closePath()}function gs(e){const o=e.charCodeAt(0);return o>=48&&o<=57}function Ja(e){let o=0;for(let n=0;n<=9;n++){const l=e.measureText(String(n)).width;l>o&&(o=l)}return o}function En(e,o,n,l){const w=Array.from(o);let s=0;for(let v=0;v<w.length;v++){const N=w[v];s+=gs(N)?l:e.measureText(N).width,v<w.length-1&&(s+=n)}return s}function zn(e,o,n,l,w,s){const v=Array.from(o);let N=n;for(let E=0;E<v.length;E++){const y=v[E],B=gs(y)?s:e.measureText(y).width;e.fillText(y,N+B*.5,l),N+=B+(E<v.length-1?w:0)}return N}function ri(e,o,n,l,w,s){e.save(),e.translate(o,n);const v=s.variant==="tier",N=v?62:64,E=16,y=Math.round((w-N)*.5),B=y+N*.5+1,U="#F3F4F6",oe="#C5CDD8",C="#9AA3AE";if(e.textAlign="center",e.textBaseline="middle",!v){const Se=s.metric.lastIndexOf(To),_t=Se>=0?s.metric.slice(0,Se):s.metric,bt=Se>=0?s.metric.slice(Se):"";let lt=31,je=26;const oo=.45,Xe=.7,Ke=26,lo=l-Ke*2-28,qt=(Ee,ie)=>{e.font=`600 ${Ee}px ${$o}`;const _e=Ja(e),be=En(e,_t,oo,_e);e.font=`500 ${ie}px ${$o}`;const ke=bt?En(e,bt,Xe,_e):0;return{nW:be,uW:ke,totalW:be+ke,digitAdv:_e}};let Pe=qt(lt,je);if(Pe.totalW>lo){const Ee=lo/Pe.totalW;lt=Math.max(22,Math.floor(lt*Ee)),je=Math.max(18,Math.floor(je*Ee)),Pe=qt(lt,je)}const ne=Math.min(l-28,Math.ceil(Pe.totalW+Ke*2)),Tt=Math.round(s.align==="left"?14:(l-ne)*.5);va(e,Tt,y,ne,N,E),e.fillStyle="rgba(13, 16, 21, 0.92)",e.fill(),va(e,Tt,y,ne,N,E),e.lineWidth=2,e.strokeStyle="rgba(255, 255, 255, 0.10)",e.stroke(),e.beginPath(),e.moveTo(Tt+E,y+2.5),e.lineTo(Tt+ne-E,y+2.5),e.lineWidth=1,e.strokeStyle="rgba(255, 255, 255, 0.06)",e.stroke();const Ae=Tt+(ne-Pe.totalW)*.5;e.font=`600 ${lt}px ${$o}`,e.fillStyle=U;const ee=zn(e,_t,Ae,B,oo,Pe.digitAdv);bt&&(e.font=`500 ${je}px ${$o}`,e.fillStyle=oe,zn(e,bt,ee,B+1,Xe,Pe.digitAdv)),e.restore();return}const S=s.metric,K=S.lastIndexOf(To),he=K>=0?S.slice(0,K):S,He=K>=0?S.slice(K):"",pt=s.label??"",nt=s.referenceMetric??S,Ge=nt.lastIndexOf(To),Dt=Ge>=0?nt.slice(0,Ge):nt,Kt=Ge>=0?nt.slice(Ge):"";let Ce=27,me=23,G=25;const Q=.35,It=.55,ho=.2,Je=22,et=24,ht=15,rt=l-28-Je-et,Ne=(Se,_t,bt)=>{e.font=`600 ${Se}px ${$o}`;const lt=Ja(e),je=En(e,Dt,Q,lt),oo=En(e,he,Q,lt);e.font=`500 ${_t}px ${$o}`;const Xe=Kt?En(e,Kt,It,lt):0,Ke=He?En(e,He,It,lt):0,lo=je+Xe,qt=oo+Ke,Pe=Math.max(lo,qt);e.font=`500 ${bt}px ${$o}`;const ne=pt?En(e,pt,ho,lt):0,Tt=pt?ht*2+2:0;return{digitAdv:lt,colW:Pe,actualMetricW:qt,lW:ne,divSpan:Tt,totalW:Pe+Tt+ne}};let Ue=Ne(Ce,me,G);if(Ue.totalW>rt){const Se=rt/Ue.totalW;Ce=Math.max(20,Math.floor(Ce*Se)),me=Math.max(17,Math.floor(me*Se)),G=Math.max(19,Math.floor(G*Se)),Ue=Ne(Ce,me,G)}const vt=14,Et=Math.min(l-28,Math.ceil(Ue.totalW+Je+et));va(e,vt,y,Et,N,E),e.fillStyle="rgba(13, 16, 21, 0.92)",e.fill(),va(e,vt,y,Et,N,E),e.lineWidth=2,e.strokeStyle="rgba(255, 255, 255, 0.10)",e.stroke(),e.beginPath(),e.moveTo(vt+E,y+2.5),e.lineTo(vt+Et-E,y+2.5),e.lineWidth=1,e.strokeStyle="rgba(255, 255, 255, 0.06)",e.stroke();const Oe=vt+Je,wt=Oe+(Ue.colW-Ue.actualMetricW);e.font=`600 ${Ce}px ${$o}`,e.fillStyle=U;const gt=zn(e,he,wt,B,Q,Ue.digitAdv);if(He&&(e.font=`500 ${me}px ${$o}`,e.fillStyle=oe,zn(e,He,gt,B+1,It,Ue.digitAdv)),pt){const Se=Math.round(Oe+Ue.colW+ht);e.beginPath(),e.moveTo(Se,y+16),e.lineTo(Se,y+N-16),e.lineWidth=2,e.strokeStyle="rgba(255, 255, 255, 0.12)",e.stroke(),e.font=`500 ${G}px ${$o}`,e.fillStyle=C,zn(e,pt,Se+ht+1,B,ho,Ue.digitAdv)}e.restore()}function es(e){const o=e.canvas.getContext("2d");if(o){o.clearRect(0,0,Kn,qn);for(let n=0;n<Ia.length;n++){const l=Ia[n],w=l.col===0?0:hs,s=l.col===0?ps:vs,v=l.row*Zn;ri(o,w,v,s,Zn,l.spec)}e.texture.needsUpdate=!0}}function li(){if(typeof document>"u")return null;if(Tn)return Tn.refCount++,Tn;const e=document.createElement("canvas");e.width=Kn,e.height=qn;const o=new ys(e);o.colorSpace=Ss,o.minFilter=As,o.magFilter=ws,o.generateMipmaps=!0,o.anisotropy=4;const n={canvas:e,texture:o,refCount:1,fontRedrawScheduled:!1};if(es(n),Tn=n,"fonts"in document&&document.fonts){const l=document.fonts;if(!(typeof l.check=="function"&&l.check('600 28px "Archivo"')&&l.check('500 25px "Archivo"'))){n.fontRedrawScheduled=!0;const s=[l.ready];typeof l.load=="function"&&s.push(l.load('600 28px "Archivo"').catch(()=>{}),l.load('500 25px "Archivo"').catch(()=>{})),Promise.all(s).then(()=>{Tn===n&&n.refCount>0&&es(n)}).catch(()=>{})}}return n}function ci(e){e&&(e.refCount=Math.max(0,e.refCount-1),e.refCount===0&&(e.texture.dispose(),e.canvas.width=0,e.canvas.height=0,Tn===e&&(Tn=null)))}function Na(e){const o=e.length,n=new Float32Array(o*4*3),l=new Float32Array(o*4*3),w=new Float32Array(o*4*2),s=new Float32Array(o*4),v=[],N=.5/Kn,E=.5/qn;for(let B=0;B<o;B++){const U=e[B],oe=Ia[U.cellIndex],C=oe.col===0?0:hs,S=oe.col===0?ps:vs,K=U.scaleW*(Zn/S),he=-U.anchorX*U.scaleW,He=(1-U.anchorX)*U.scaleW,pt=-.5*K,nt=.5*K,Ge=C/Kn+N,Dt=(C+S)/Kn-N,Kt=1-oe.row*Zn/qn-E,Ce=1-(oe.row+1)*Zn/qn+E,me=B*4,G=me*3;n[G]=he,n[G+1]=pt,n[G+2]=0,n[G+3]=He,n[G+4]=pt,n[G+5]=0,n[G+6]=He,n[G+7]=nt,n[G+8]=0,n[G+9]=he,n[G+10]=nt,n[G+11]=0;for(let It=0;It<4;It++){const ho=(me+It)*3;l[ho]=U.x,l[ho+1]=U.y,l[ho+2]=U.z,s[me+It]=U.channel}const Q=me*2;w[Q]=Ge,w[Q+1]=Ce,w[Q+2]=Dt,w[Q+3]=Ce,w[Q+4]=Dt,w[Q+5]=Kt,w[Q+6]=Ge,w[Q+7]=Kt,v.push(me,me+1,me+2,me,me+2,me+3)}const y=new bo;return y.setAttribute("position",new it(n,3)),y.setAttribute("aCenter",new it(l,3)),y.setAttribute("uv",new it(w,2)),y.setAttribute("aChannel",new it(s,1)),y.setIndex(v),y}function fi(){const e=new wa({uniforms:{uPrimaryColor:{value:new Xo(fs)},uMutedColor:{value:new Xo(us)},uStateOpacity:{value:new An(0,0,0,0)},uTierOpacity:{value:new An(0,0,0,0)},uAlignOpacity:{value:new An(0,0,0,0)},uTierY:{value:new An(.348,.15,.131,.064)},uTierExtend:{value:new An(1,1,1,1)},uDashPeriod:{value:ms},uDashDuty:{value:Us},uAxisCrownY:{value:le+Aa}},vertexShader:oi,fragmentShader:ni,transparent:!0,depthWrite:!1,toneMapped:!1,fog:!1});return e.customProgramCacheKey=()=>"pyrobot-cad-hairline-v8",e}function ui(e){const o=new wa({uniforms:{uMap:{value:e},uBaseOpacity:{value:new Wa(0,0)},uBadgeScale:{value:new Wa(1,1)},uTierOpacity:{value:new An(0,0,0,0)},uTierY:{value:new An(.348,.15,.131,.064)},uTierExtend:{value:new An(1,1,1,1)},uMaxOpacity:{value:0}},vertexShader:ai,fragmentShader:si,transparent:!0,depthWrite:!1,depthTest:!1,side:ls,toneMapped:!1,fog:!1});return o.customProgramCacheKey=()=>"pyrobot-cad-badge-atlas-v5",o}function di(e){const o=[],n=[],l=M=>(o.push(M),M),w=M=>(n.push(M),M),s=new Zo;s.name="ExplodedArchitecturalGuides",s.visible=!1,s.matrixWorldAutoUpdate=!1;let v=null,N=null,E=!1,y=!1,B=!1,U=null,oe=0,C=0,S=0,K=0,he=0,He=Number.NaN,pt=Number.NaN,nt=Number.NaN,Ge=null,Dt=!1,Kt=!1,Ce=null,me=null,G=null,Q=0,It=!1,ho=0,Je=0,et=0,ht=0,rt=0,Ne=Number.NaN,Ue=!0,vt=!1,Et=null,Oe=null,wt=null,gt=null,Se=null,_t=null,bt=null,lt=null,je=null,oo=!1,Xe=!0;const Ke=M=>{vt=!!M.matches,Xe=!0,Ne=Number.NaN,vt&&Et===null&&(Je=E?1:0,et=Pe()?0:1,(!E||Pe())&&Yo())},lo=()=>{if(!(oo||B)&&(oo=!0,typeof window<"u"&&typeof window.matchMedia=="function"))try{Oe=window.matchMedia("(prefers-reduced-motion: reduce)"),vt=!!Oe.matches,typeof Oe.addEventListener=="function"?Oe.addEventListener("change",Ke):typeof Oe.addListener=="function"&&Oe.addListener(Ke)}catch{Oe=null}},qt=()=>typeof document>"u"?null:((!wt||!wt.isConnected)&&(wt=document.getElementById("stage-sticky")),wt),Pe=()=>{let M=Ce;return M===null&&(M=qt()?.dataset?.chapter??null),M==="meet-pyro"||M==="in-action"||M==="why-pyro"},ne={id:null,isDirectHover:!1},Tt=(M,pe)=>{if(pe===null)return ne.id=null,ne.isDirectHover=!1,ne;const Te=pa(),ue=pe!==void 0?pe:me;if(ue!==null)return ne.id=Te.componentTierIndex.has(ue)?ue:null,ne.isDirectHover=!0,ne;const xe=s.parent;if(xe){if(je||(je=jn.map(z=>({id:z.id,pivot:null}))),xe!==lt){lt=xe;for(let z=0;z<je.length;z++){const De=je[z];De.pivot=xe.getObjectByName(`Pivot_${De.id}`)??null}}let P=null,i=1.004;for(let z=0;z<je.length;z++){const De=je[z],ae=De.pivot;ae&&ae.scale.x>i&&(i=ae.scale.x,P=De.id)}if(P!==null)return ne.id=P,ne.isDirectHover=!0,ne}if(typeof document<"u"){if((!gt||!gt.isConnected)&&(gt=document.getElementById("component-callout"),Se=document.getElementById("callout-name")),gt&&!gt.hidden&&gt.classList.contains("is-active")&&Se){const P=Se.textContent,i=P?Te.componentIdByName.get(P)??null:null;if(i)return ne.id=i,ne.isDirectHover=!0,ne}if((!_t||!_t.isConnected)&&(_t=document.querySelector("[data-sequential-part-label]"),bt=_t?.querySelector("[data-part-name]")??null),_t&&!_t.hidden&&_t.classList.contains("is-visible")&&bt){const P=bt.textContent,i=P?Te.componentIdByName.get(P)??null:null;if(i)return ne.id=i,ne.isDirectHover=!1,ne}}const a=qt()?.dataset?.buildStage??null;if(M>Te.firstStaggerStart&&M<.995&&a!=="data-flow"){let P=null,i=null;const z=Te.disassemblyStepOrder;for(let ae=0;ae<z.length;ae++){const re=z[ae],ut=Math.max(re.staggerEnd-re.staggerStart,.001);M>=re.staggerStart+ut*.015&&(i=re.id,M<=re.staggerEnd&&(P=re.id))}const De=P??i;if(De!==null)return ne.id=De,ne.isDirectHover=!1,ne}return ne.id=null,ne.isDirectHover=!1,ne};let Ae=null,ee=null,Ee=null,ie=null,_e=null,be=null,ke=null,at=null,Mt=null,ve=null,Lt=null,ct=null,kt=null,Bt=null,ft=null;const cn=Fa+Math.floor(Fa/10)+1,Fo=19,vo=48;let q=0,Qo=null,go=null,Jo=null,Mo=null,co=null;const qe=new Float32Array(4),Ct=new Float32Array(4),fo=new Float32Array(4),Ro=M=>{s.visible=M,Ue=!M,s.matrixWorldAutoUpdate!==M&&(s.matrixWorldAutoUpdate=M,M&&s.updateMatrixWorld(!0))},Yo=()=>{Ae&&(Ae.uniforms.uStateOpacity.value.set(0,0,0,0),Ae.uniforms.uTierOpacity.value.set(0,0,0,0),Ae.uniforms.uAlignOpacity.value.set(0,0,0,0)),ee&&(ee.uniforms.uBaseOpacity.value.set(0,0),ee.uniforms.uTierOpacity.value.set(0,0,0,0),ee.uniforms.uMaxOpacity.value=0),co&&co.setDrawRange(0,0),He=Number.NaN,pt=Number.NaN,nt=Number.NaN,Ge=null,Ee&&(Ee.visible=!1),_e&&(_e.visible=!1),be&&(be.visible=!1),ie&&(ie.visible=!1),at&&(at.visible=!1),Mt&&(Mt.visible=!1),ke&&(ke.visible=!1),Lt&&(Lt.visible=!1),kt&&(kt.visible=!1),ct&&(ct.visible=!1),Bt&&(Bt.visible=!1),ft&&(ft.visible=!1),ve&&(ve.visible=!1),Ro(!1)},Uo=(M,pe,Te,ue,xe)=>{if(!Qo||!go||!co||!Jo||!Mo)return;const f=Qo,a=go,P=le+Te;let i=0;D(f,a,i++,0,le,0,0,P,0,ks,0,Eo,!0);const z=.0018;D(f,a,i++,-un,P,0,un,P,0,st,1,Eo,!1),D(f,a,i++,0,P,-un,0,P,un,st,1,Eo,!1),D(f,a,i++,-un,P-z,0,-un,P+z,0,st*.85,1,Eo,!1),D(f,a,i++,un,P-z,0,un,P+z,0,st*.85,1,Eo,!1);const De=pa(),{upperDeck:ae,brassStandoffs:re,lowerDeck:ut,ttMotors:Ft,rubberWheels:Oo}=De.coreSpecs,de=ro(M,ae.staggerStart,ae.staggerEnd),tt=ro(M,re.staggerStart,re.staggerEnd),Rt=ro(M,ut.staggerStart,ut.staggerEnd),Wt=rn(de),Nt=rn(tt),on=rn(Rt),Ie=c.smoothstep(de,.01,.36),Fe=c.smoothstep(tt,.01,.36),Ze=c.smoothstep(Rt,.01,.36),yt=Math.max(Ie,Fe,Ze),Be=Math.max(le+.002,Vs+ut.explodeLiftY*on+pe),Re=Math.min(P-.012,js+ae.explodeLiftY*Wt+pe),dt=Math.max(le+.004,Math.min(P-.014,$s+re.explodeLiftY*Nt+pe)),Zt=De.boltColumns,Po=De.offAxisProjectionSpecs,zo=.0024,Ht=.003;if(yt>.002){for(let h=0;h<Zt.length;h++){const p=Zt[h],g=p.x,r=p.z;D(f,a,i++,g,Be,r,g,Re,r,ia*yt,0,$t,!0),D(f,a,i++,g-zo,le,r,g+zo,le,r,ia*.95*yt,0,$t,!1),D(f,a,i++,g,le,r-zo,g,le,r+zo,ia*.95*yt,0,$t,!1),Ie>.002&&(D(f,a,i++,g-Ht,Re,r,g+Ht,Re,r,jo*.92*Ie,1,$t,!1),D(f,a,i++,g,Re,r-Ht,g,Re,r+Ht,jo*.92*Ie,1,$t,!1)),Ze>.002&&(D(f,a,i++,g-Ht,Be,r,g+Ht,Be,r,jo*.92*Ze,1,$t,!1),D(f,a,i++,g,Be,r-Ht,g,Be,r+Ht,jo*.92*Ze,1,$t,!1)),Fe>.002&&D(f,a,i++,g,dt,r,g+p.splayX*Nt,dt,r+p.splayZ*Nt,ia*.95*Fe,1,$t,!1)}if(Re-Be>.025){const h=ua,p=Xn,g=h-.005;Ie>.002&&(D(f,a,i++,da,Re,p,g,Re,p,ra*Ie,0,$t,!1),D(f,a,i++,h-hn,Re+hn,p,h+hn,Re-hn,p,jo*1.12*Ie,1,$t,!1)),Ze>.002&&(D(f,a,i++,da,Be,p,g,Be,p,ra*Ze,0,$t,!1),D(f,a,i++,h-hn,Be+hn,p,h+hn,Be-hn,p,jo*1.12*Ze,1,$t,!1)),D(f,a,i++,h,Be,p,h,Re,p,jo*yt,1,$t,!1),Fe>.002&&(D(f,a,i++,da,dt,p,h-.003,dt,p,ra*.85*Fe,0,$t,!0),D(f,a,i++,h-.0034,dt,p,h+.0034,dt,p,jo*.95*Fe,1,$t,!1));const r=Re-Be;if(r>.045){const O=Math.min(12,Math.floor((r-.016)/.02));for(let u=1;u<=O;u++){const Z=Be+u*.02;if(Z>=Re-.01)break;const Y=c.smoothstep(Z,Be+.006,Be+.02)*(1-c.smoothstep(Z,Re-.02,Re-.006)),L=u%5===0,_=L?.0026:.0014;D(f,a,i++,h-_,Z,p,h+_,Z,p,(L?jo*.78:ra*.82)*Y*yt,L?1:0,$t,!1)}}}}const Gt=ro(M,Oo.staggerStart,Oo.staggerEnd),t=ro(M,Ft.staggerStart,Ft.staggerEnd),T=rn(Gt),I=rn(t),d=c.smoothstep(Gt,.01,.36),A=c.smoothstep(t,.01,.36),b=Math.max(d,A),x=Math.max(le+.008,Ga+Oo.explodeLiftY*T+pe),H=Math.max(le+.008,.036+Ft.explodeLiftY*I+pe),W=.0034,fe=.0024,m=.0028;if(b>.002){const h=xe?1:c.smoothstep(Gt,.04,.38),p=c.smoothstep(Gt,.14,.44);for(let g=0;g<Yn.length;g++){const r=Yn[g],O=r.motorBaseX+r.side*.028*I,u=r.wheelBaseX+r.side*r.slideX*T,Z=r.baseZ+r.frontSign*.014*I,Y=r.baseZ+r.frontSign*.024*T;if(D(f,a,i++,O,H,Z,u,x,Y,la*b,0,Cn,!0),A>.002&&D(f,a,i++,O,H-fe,Z,O,H+fe,Z,la*.85*A,0,Cn,!1),d>.002){if(D(f,a,i++,u,x-W,Y,u,x+W,Y,la*1.18*d,1,Cn,!1),D(f,a,i++,u,x,Y-W*.85,u,x,Y+W*.85,la*1.05*d,1,Cn,!1),x>le+.014&&h>.01){const L=x-.006,_=c.lerp(L,le,h);L-_>.002&&D(f,a,i++,u,_,Y,u,L,Y,$a*.9*d,0,Cn,!0)}p>.002&&(D(f,a,i++,u-m,le,Y,u+m,le,Y,nn*.88*p,1,Cn,!1),D(f,a,i++,u,le,Y-m,u,le,Y+m,nn*.88*p,1,Cn,!1))}}}const J=.0028,te=.0032,we=.0024;for(let h=0;h<Po.length;h++){const p=Po[h],g=ro(M,p.staggerStart,p.staggerEnd),r=Ra(M,p.staggerStart,p.staggerEnd);if(r<=.004)continue;const O=rn(g),u=c.smoothstep(r,.01,.3),Z=c.smoothstep(r,.05,.42),Y=xe?1:c.smoothstep(r,.05,.38),L=c.smoothstep(r,.14,.46),_=p.ax+p.ox*O,k=Math.max(le+.008,p.ay+p.oy*O+pe),V=p.az+p.oz*O,Le=Math.max(le+.002,k-.005);if(Z>.002&&Y>.01){const R=c.lerp(Le,le,Y);Le-R>.002&&D(f,a,i++,_,R,V,_,Le,V,$a*Z,0,In,!0)}L>.002&&(D(f,a,i++,_-J,le,V,_+J,le,V,nn*L,1,In,!1),D(f,a,i++,_,le,V-J,_,le,V+J,nn*L,1,In,!1)),u>.002&&(D(f,a,i++,_-te,k,V,_+te,k,V,nn*.92*u,1,In,!1),D(f,a,i++,_,k,V-te,_,k,V+te,nn*.92*u,1,In,!1),D(f,a,i++,_,k-we,V,_,k+we,V,nn*.78*u,1,In,!1))}const St=q-vo,ge=Math.min(Fa,Math.max(0,Math.floor((Te-.008)/Ka)));for(let h=1;h<=ge&&i<St;h++){const p=le+h*Ka,g=1-c.smoothstep(p,P-.024,P-.008);if(g<=.02)continue;const r=h%10===0,O=!r&&h%5===0,u=r?.005:O?.0033:.0015,Z=(r?Bs:O?Ws:Hs)*g,Y=r?1:O?.45:0;D(f,a,i++,-u,p,0,u,p,0,Z,Y,Eo,!1),r&&i<St&&D(f,a,i++,0,p,-.003,0,p,.003,Z*.85,1,Eo,!1)}if(ue&&i<q){const h=De.offAxisSpecById.get(ue);if(h){const p=ro(M,h.staggerStart,h.staggerEnd),g=Ra(M,h.staggerStart,h.staggerEnd),r=rn(p);if(g>.01){const O=c.smoothstep(g,.01,.28),u=h.ax,Z=Math.max(le+.006,h.ay+pe),Y=h.az,L=h.ax+h.ox*r,_=Math.max(le+.008,h.ay+h.oy*r+pe),k=h.az+h.oz*r,V=L-u,Le=_-Z,R=k-Y,At=Math.hypot(V,Le,R);if(At>.012&&i+6<q){D(f,a,i++,u,Z,Y,L,_,k,Lo*O,1,xt,!0);const no=.0034;D(f,a,i++,u-no,Z,Y,u+no,Z,Y,dn*O,1,xt,!1),D(f,a,i++,u,Z,Y-no,u,Z,Y+no,dn*O,1,xt,!1);const Xt=.0044;D(f,a,i++,L-Xt,_,k,L+Xt,_,k,Lo*1.05*O,1,xt,!1),D(f,a,i++,L,_-Xt,k,L,_+Xt,k,Lo*1.05*O,1,xt,!1),D(f,a,i++,L,_,k-Xt,L,_,k+Xt,Lo*1.05*O,1,xt,!1);const Qt=1/At,uo=V*Qt,Vo=Le*Qt,ao=R*Qt;let Yt=-ao,Ot=0,Pt=uo,so=Math.hypot(Yt,Ot,Pt);if(so<.08&&(Yt=0,Ot=ao,Pt=-Vo,so=Math.hypot(Yt,Ot,Pt)),so>1e-4){Yt/=so,Ot/=so,Pt/=so;const Jt=.02,Do=Math.min(18,Math.floor((At-.012)/Jt));for(let F=1;F<=Do&&i<q-1;F++){const $=F*Jt,ce=c.smoothstep($,.008,.022)*(1-c.smoothstep($,At-.022,At-.008));if(ce<=.04)continue;const ze=F%5===0,mt=ze?.0036:.002,se=u+uo*$,Qe=Z+Vo*$,ot=Y+ao*$;D(f,a,i++,se-Yt*mt,Qe-Ot*mt,ot-Pt*mt,se+Yt*mt,Qe+Ot*mt,ot+Pt*mt,(ze?dn:dn*.68)*O*ce,ze?1:.55,xt,!1)}}const xo=Math.max(le+.002,_-.006);i<q&&xo>le+.01&&D(f,a,i++,L,le,k,L,xo,k,dn*.72*O,.7,xt,!0)}}}else if(ue==="upper-deck"||ue==="brass-standoffs"||ue==="lower-deck"){const p=ue==="upper-deck"?Re:ue==="brass-standoffs"?dt:Be,g=ue==="upper-deck"?c.smoothstep(de,.01,.28):ue==="brass-standoffs"?c.smoothstep(tt,.01,.28):c.smoothstep(Rt,.01,.28);if(g>.004){for(let O=0;O<Zt.length&&i+3<q;O++){const u=Zt[O];D(f,a,i++,u.x,Be,u.z,u.x,Re,u.z,dn*.75*g,.85,xt,!0),D(f,a,i++,u.x-.0042,p,u.z,u.x+.0042,p,u.z,Lo*g,1,xt,!1),D(f,a,i++,u.x,p,u.z-.0042,u.x,p,u.z+.0042,Lo*g,1,xt,!1),ue==="brass-standoffs"&&i<q&&D(f,a,i++,u.x,dt,u.z,u.x+u.splayX*Nt,dt,u.z+u.splayZ*Nt,Lo*g,1,xt,!1)}Re-Be>.025&&i+1<q&&(D(f,a,i++,da,p,Xn,ua-.006,p,Xn,Lo*.9*g,1,xt,!1),D(f,a,i++,ua,Be,Xn,ua,Re,Xn,dn*.85*g,1,xt,!1))}}else if(ue==="tt-motors"||ue==="rubber-wheels"){const p=ue==="rubber-wheels",g=c.smoothstep(p?Gt:t,.01,.28),r=p?x:H;if(g>.004)for(let O=0;O<Yn.length&&i+5<q;O++){const u=Yn[O],Z=p?u.wheelBaseX:u.motorBaseX,Y=p?u.wheelBaseX+u.side*u.slideX*T:u.motorBaseX+u.side*.028*I,L=p?u.baseZ+u.frontSign*.024*T:u.baseZ+u.frontSign*.014*I,_=Math.abs(Y-Z);if(_>.006){D(f,a,i++,Z,r,L,Y,r,L,Lo*g,1,xt,!0);const k=.0044;D(f,a,i++,Y,r-k,L,Y,r+k,L,Lo*1.05*g,1,xt,!1);const V=Math.min(4,Math.floor((_-.008)/.02));for(let Le=1;Le<=V&&i<q;Le++){const R=Z+u.side*Le*.02;D(f,a,i++,R,r-.0024,L,R,r+.0024,L,dn*.85*g,.8,xt,!1)}}}}}co.setDrawRange(0,i*2),Jo.needsUpdate=!0,Mo.needsUpdate=!0},yo=()=>{if(y||B)return;y=!0,lo();const M=pa();v||(v=M.studioPrimaryInk.clone(),N=M.studioMutedInk.clone()),q=5+M.boltColumns.length*8+Fo+Yn.length*7+M.offAxisProjectionSpecs.length*6+cn+vo,Xe=!0,He=Number.NaN,pt=Number.NaN,nt=Number.NaN,Ge=null,Dt=!1,Ae=w(fi()),U=li(),U&&(ee=w(ui(U.texture)));const pe=[],Te=[],ue=[[-1,-1],[1,-1],[1,1],[-1,1]];for(const[d,A]of ue){const b=d*io,x=A<0?Mn:qo;X(pe,Te,b,j,x,b-d*Ya,j,x,_a,0,Za),X(pe,Te,b,j,x,b,j,x-A*Ya,_a,0,Za)}const xe=l(Un(pe,Te));Ee=new Go(xe,Ae),Ee.name="FootprintCornerMarks",Ee.visible=!1,Ee.renderOrder=7,Ee.raycast=an,s.add(Ee),ie=new Zo,ie.name="EnvelopeDimensionBrackets",ie.visible=!1,s.add(ie);const f=[],a=[],P=io+Xa,i=.036;X(f,a,io+na,j,Mn,P+Pn,j,Mn,xn,0,$e),X(f,a,io+na,j,qo,P+Pn,j,qo,xn,0,$e),X(f,a,P,j,Mn,P,j,wn-i,zt,1,$e),X(f,a,P,j,wn+i,P,j,qo,zt,1,$e),X(f,a,P-Ve,j,Mn-Ve,P+Ve,j,Mn+Ve,st,1,$e),X(f,a,P-Ve,j,qo-Ve,P+Ve,j,qo+Ve,st,1,$e),X(f,a,P-Co,j,wn-i,P+Co,j,wn-i,st*.85,1,$e),X(f,a,P-Co,j,wn+i,P+Co,j,wn+i,st*.85,1,$e);const z=qo+Xa,De=.036;X(f,a,-io,j,qo+na,-io,j,z+Pn,xn,0,$e),X(f,a,io,j,qo+na,io,j,z+Pn,xn,0,$e),X(f,a,-io,j,z,-De,j,z,zt,1,$e),X(f,a,De,j,z,io,j,z,zt,1,$e),X(f,a,-io-Ve,j,z-Ve,-io+Ve,j,z+Ve,st,1,$e),X(f,a,io-Ve,j,z-Ve,io+Ve,j,z+Ve,st,1,$e),X(f,a,-De,j,z-Co,-De,j,z+Co,st*.85,1,$e),X(f,a,De,j,z-Co,De,j,z+Co,st*.85,1,$e);const ae=-.162,re=Mn,ut=bn*.5,Ft=.022;X(f,a,-.138,j,re,ae-Pn,j,re,xn,0,$e),X(f,a,-.138,bn,re,ae-Pn,bn,re,xn,0,$e),X(f,a,ae,j,re,ae,ut-Ft,re,zt,1,$e),X(f,a,ae,ut+Ft,re,ae,bn,re,zt,1,$e),X(f,a,ae-Ve,j+Ve,re,ae+Ve,j-Ve,re,st,1,$e),X(f,a,ae-Ve,bn+Ve,re,ae+Ve,bn-Ve,re,st,1,$e),X(f,a,ae-Co,ut-Ft,re,ae+Co,ut-Ft,re,st*.85,1,$e),X(f,a,ae-Co,ut+Ft,re,ae+Co,ut+Ft,re,st*.85,1,$e);const Oo=l(Un(f,a));if(_e=new Go(Oo,Ae),_e.name="DimensionBracketLines",_e.visible=!1,_e.renderOrder=8,_e.raycast=an,ie.add(_e),ee){const d=l(Na([{cellIndex:0,x:P,y:j+.011,z:wn,scaleW:.106,anchorX:.5,channel:0},{cellIndex:1,x:0,y:j+.011,z,scaleW:.106,anchorX:.5,channel:0},{cellIndex:2,x:ae,y:ut,z:re,scaleW:.106,anchorX:.5,channel:0}]));be=new Fn(d,ee),be.name="DimensionBadges_Envelope",be.visible=!1,be.frustumCulled=!1,be.renderOrder=10,be.raycast=an,ie.add(be)}ke=new Zo,ke.name="WheelDiameterCallout",ke.visible=!1,s.add(ke);const de=[],tt=[];for(let d=0;d<Ca;d++){const A=d/Ca*Math.PI*2,b=(d+1)/Ca*Math.PI*2;X(de,tt,Vt,Math.sin(A)*jt,Math.cos(A)*jt,Vt,Math.sin(b)*jt,Math.cos(b)*jt,zt,1,sn)}const Rt=.004;X(de,tt,Vt,-Rt,0,Vt,Rt,0,zt*.85,1,sn),X(de,tt,Vt,0,-Rt,Vt,0,Rt,zt*.85,1,sn);const Wt=.0026;X(de,tt,Vt,jt-Wt,0,Vt,jt+Wt,0,zt,1,sn),X(de,tt,Vt,-jt-Wt,0,Vt,-jt+Wt,0,zt,1,sn),X(de,tt,Vt,0,jt-Wt,Vt,0,jt+Wt,zt,1,sn),X(de,tt,Vt,0,-jt-Wt,Vt,0,-jt+Wt,zt,1,sn);const Nt=Math.PI*.28,on=Math.sin(Nt)*jt,Ie=Math.cos(Nt)*jt,Fe=Vt+.026,Ze=on+.022,yt=Ie+.012,Be=Fe+.016;X(de,tt,Vt,on,Ie,Fe,Ze,yt,zt,1,sn),X(de,tt,Fe,Ze,yt,Be,Ze,yt,zt,1,sn);const Re=l(Un(de,tt));if(at=new Go(Re,Ae),at.name="WheelDiameterLines",at.visible=!1,at.renderOrder=8,at.raycast=an,ke.add(at),ee){const d=l(Na([{cellIndex:3,x:Be+.004,y:Ze+.002,z:yt,scaleW:.098,anchorX:0,channel:1}]));Mt=new Fn(d,ee),Mt.name="DimensionBadge_Wheel",Mt.visible=!1,Mt.frustumCulled=!1,Mt.renderOrder=10,Mt.raycast=an,ke.add(Mt)}ve=new Zo,ve.name="ExplodedVerticalAxisGuide",ve.visible=!1,s.add(ve),Qo=new Float32Array(q*2*3),go=new Float32Array(q*2*4),co=l(new bo),Jo=new it(Qo,3),Mo=new it(go,4),co.setAttribute("position",Jo),co.setAttribute("aStyle",Mo),Uo(0,0,Aa,null,!1),Lt=new Go(co,Ae),Lt.name="ExplodedCenterAxis",Lt.visible=!1,Lt.frustumCulled=!1,Lt.renderOrder=7,Lt.raycast=an,ve.add(Lt),ct=new Zo,ct.name="ExplodedFloorDatumRing",ct.visible=!1,ct.position.y=le,ve.add(ct);const dt=[],Zt=[];for(let d=0;d<ba;d++){const A=d/ba*Math.PI*2,b=(d+1)/ba*Math.PI*2;X(dt,Zt,Math.cos(A)*pn,0,Math.sin(A)*pn,Math.cos(b)*pn,0,Math.sin(b)*pn,sa,0,Eo),X(dt,Zt,Math.cos(A)*ca,0,Math.sin(A)*ca,Math.cos(b)*ca,0,Math.sin(b)*ca,sa*.82,0,Eo)}for(let d=0;d<4;d++){const A=d/4*Math.PI*2,b=Math.cos(A),x=Math.sin(A);X(dt,Zt,b*(pn-.0055),0,x*(pn-.0055),b*(pn+.0055),0,x*(pn+.0055),sa*1.15,1,Eo)}const Po=.011;X(dt,Zt,-Po,0,0,Po,0,0,Dn,1,Eo),X(dt,Zt,0,0,-Po,0,0,Po,Dn,1,Eo);const zo=l(Un(dt,Zt));kt=new Go(zo,Ae),kt.name="ExplodedFloorDatumCircles",kt.visible=!1,kt.renderOrder=7,kt.raycast=an,ct.add(kt);const Ht=M.tierSpecs,Gt=[],t=[],T=.0075;for(let d=0;d<Ht.length;d++){const A=ti+d;for(let b=0;b<Ta;b++){const x=b/Ta*Math.PI*2,H=(b+1)/Ta*Math.PI*2;X(Gt,t,Math.cos(x)*fa,0,Math.sin(x)*fa,Math.cos(H)*fa,0,Math.sin(H)*fa,sa,0,A)}X(Gt,t,-T,0,0,T,0,0,Dn,1,A),X(Gt,t,0,0,-T,0,0,T,Dn,1,A),X(Gt,t,Ea,-ja,0,Ea,ja,0,st*.88,1,A),X(Gt,t,Ea,0,0,aa,0,0,Dn,1,A),X(Gt,t,aa,-za,0,aa,za,0,st,1,A)}const I=l(Un(Gt,t));if(Bt=new Go(I,Ae),Bt.name="ExplodedTierMarkers",Bt.visible=!1,Bt.frustumCulled=!1,Bt.renderOrder=8,Bt.raycast=an,ve.add(Bt),ee){const d=Ht.map((b,x)=>({cellIndex:b.cellIndex,x:aa+Ps,y:0,z:0,scaleW:xs,anchorX:0,channel:2+x})),A=l(Na(d));ft=new Fn(A,ee),ft.name="DimensionBadges_Tiers",ft.visible=!1,ft.frustumCulled=!1,ft.renderOrder=10,ft.raycast=an,ve.add(ft)}};e?.deferBuild===!1&&yo();const No=(M,pe,Te=0,ue=0,xe=0,f)=>{const a=Number.isFinite(M)?c.clamp(M,0,1):0,P=Number.isFinite(pe)?c.clamp(pe,0,1):0;if(B)return;if(!s.visible&&!Ue){oe=a,C=P,S=Te,K=ue,he=xe,Xe=!0;return}if(!E&&Je<=0){oe=a,C=P,S=Te,K=ue,he=xe,Ne=Number.NaN,s.visible&&Yo();return}lo();const i=Et!==null?Et:vt,z=Pe(),De=ii();let ae=qa;if(Number.isFinite(Ne)){const se=De-Ne;ae=se<=5e-4?qa:c.clamp(se,.001,.05)}Ne=De;const re=E?1:0,ut=z?0:1;i?(Je=re,et=ut):(!E&&(a<Wo||et<=0)?Je=0:Je=Qa(Je,re,ae,Ks,qs),z&&(!y||a<Wo)?et=0:et=Qa(et,ut,ae,Zs,Qs));const Ft=c.smoothstep(Je,0,1),Oo=c.smoothstep(et,0,1),de=Ft*Oo,tt=a<Wo||de<=Ko;let Rt=null,Wt=!1;if(!tt){const se=Tt(a,f);Rt=se.id,Wt=se.isDirectHover}Rt!==null&&(G=Rt,It=Wt);const Nt=Rt===null?0:Wt?1:.68;if(i||tt)Q=Nt,Rt===null&&(G=null,It=!1);else{const se=Nt>Q?Js:ei,Qe=1-Math.exp(-se*ae);Q+=(Nt-Q)*Qe,Math.abs(Nt-Q)<.004&&(Q=Nt,Rt===null&&(G=null,It=!1))}const on=Je!==re||et!==ut||Math.abs(Q-Nt)>1e-4;if(!Xe&&!on&&!(tt&&s.visible)&&y&&z===Kt&&G===Ge&&Math.abs(Je-ht)<=1e-5&&Math.abs(et-rt)<=1e-5&&Math.abs(Q-ho)<=1e-4&&Math.abs(a-oe)<=1e-5&&Math.abs(P-C)<=1e-5&&Math.abs(Te-S)<=1e-5&&Math.abs(ue-K)<=1e-5&&Math.abs(xe-he)<=1e-5)return;if(oe=a,C=P,S=Te,K=ue,he=xe,Kt=z,ht=Je,rt=et,ho=Q,Xe=!1,tt){y?Yo():Ro(!1);return}if(y||yo(),!Ae||!Ee||!ie||!_e||!ke||!at||!ve||!Lt||!ct||!kt||!Bt)return;s.position.set(0,0,Te),s.rotation.y=ue;const Ie=pa();v||(v=Ie.studioPrimaryInk.clone(),N=Ie.studioMutedInk.clone()),v.copy(Ie.studioPrimaryInk).lerp(Ie.studioAccentInk,P*.45),N.copy(Ie.studioMutedInk).lerp(Ie.studioPrimaryInk,P*.28);const Fe=(1+P*.12)*de,Ze=c.smoothstep(a,Wo,.16),yt=c.smoothstep(a,Wo,.22),Be=Ze*c.lerp(.86,.44,c.smoothstep(a,.26,.62)),Re=c.smoothstep(a,Wo,Wo+.04),{upperDeck:dt,brassStandoffs:Zt,lowerDeck:Po,ttMotors:zo,rubberWheels:Ht}=Ie.coreSpecs,Gt=c.smoothstep(ro(a,dt.staggerStart,dt.staggerEnd),.01,.36),t=c.smoothstep(ro(a,Zt.staggerStart,Zt.staggerEnd),.01,.36),T=c.smoothstep(ro(a,Po.staggerStart,Po.staggerEnd),.01,.36),I=Math.max(Gt,t,T),d=ro(a,Ht.staggerStart,Ht.staggerEnd),A=rn(d),b=c.smoothstep(d,.01,.36),x=c.smoothstep(ro(a,zo.staggerStart,zo.staggerEnd),.01,.36),H=Math.max(b,x);let W=0;const fe=Ie.offAxisProjectionSpecs;for(let se=0;se<fe.length;se++){const Qe=fe[se],ot=c.smoothstep(Ra(a,Qe.staggerStart,Qe.staggerEnd),.01,.3);ot>W&&(W=ot)}const m=b*Re,J=It?Q:0,te=c.lerp(1,.68,J),we=G!==null?Ie.componentTierIndex.get(G)??-1:-1,St=G==="rubber-wheels",ge=G==="upper-deck"||G==="brass-standoffs"||G==="lower-deck",h=G==="tt-motors"||G==="rubber-wheels",p=.68*Ze*Fe*te,g=Be*Fe*te,r=m*Fe*(St?c.lerp(1,1.24,Q):te),O=yt*Fe,u=Re*Fe*(ge?c.lerp(1,1.15,Q):te),Z=Re*Fe*(h?c.lerp(1,1.15,Q):te),Y=Re*Fe*te,L=Re*Fe*Q;Ae.uniforms.uPrimaryColor.value.copy(v),Ae.uniforms.uMutedColor.value.copy(N),Ae.uniforms.uStateOpacity.value.set(p,g,r,O),Ae.uniforms.uAlignOpacity.value.set(u,Z,Y,L);const _=i?1:c.clamp(Ze*de,0,1),k=i?1:c.clamp(yt*de,0,1),V=i?1:c.clamp(m*de,0,1),R=p*_a>Ko;if(Ee.visible=R,R){const se=c.lerp(1.032,1,_);Ee.scale.set(se,1,se)}const At=g*st,no=mn*Be*de*te,Xt=At>Ko,Qt=!!be&&no>Ko,uo=Xt||Qt;if(_e.visible=Xt,be&&(be.visible=Qt),ie.visible=uo,uo){const se=c.lerp(1.032,1,_),Qe=c.lerp(.975,1,_);ie.scale.set(se,Qe,se)}const Vo=r*zt,ao=mn*m*de*(St?1:te),Yt=Vo>Ko,Ot=!!Mt&&ao>Ko,Pt=Yt||Ot;if(at.visible=Yt,Mt&&(Mt.visible=Ot),ke.visible=Pt,Pt){const se=Math.max(le+jt,Ga+Ht.explodeLiftY*A+xe);ke.position.set(ds+Gs*A,se,Fs+Xs*A),ke.rotation.y=Ys*A;const Qe=c.lerp(1.045,1,V);ke.scale.setScalar(Qe)}const so=Math.max(O*st,u*I*jo*1.12,Z*H*nn,Y*W*nn,L*Lo),xo=O*Dn,Jt=so>Ko,Do=xo>Ko;let F=0,$=!1,ce=!1;if(Jt||Do){if(ct.visible=Do,kt.visible=Do,Do){const Me=c.lerp(.86,1,k);ct.scale.set(Me,1,Me)}const se=Ua+xe,Qe=Ie.tierSpecs,ot=Qe.length;for(let Me=0;Me<ot;Me++){const eo=Qe[Me],ea=rn(ro(a,eo.staggerStart,eo.staggerEnd)),ta=eo.baseY+eo.explodeLift*ea+xe;qe[Me]=c.clamp(ta,le+.028,se-.018);const Gn=c.smoothstep(a,eo.fadeStart,eo.fadeEnd),oa=we<0?1:Me===we?c.lerp(1,1.18,Q):c.lerp(1,.72,J),On=Math.min(1,Gn*oa);Ct[Me]=On,fo[Me]=i?1:c.clamp(Gn*de,0,1),On>F&&(F=On)}for(let Me=ot-2;Me>=0;Me--){const eo=qe[Me+1]+Va;qe[Me]<eo&&(qe[Me]=Math.min(se-.018,eo))}for(let Me=1;Me<ot;Me++){const eo=qe[Me-1]-Va;qe[Me]>eo&&(qe[Me]=Math.max(le+.028,eo))}let Ao=Aa;for(let Me=0;Me<ot;Me++)qe[Me]>Ao&&(Ao=qe[Me]);const mo=Math.min(se,Math.max(Ao+.02,c.lerp(Aa,Ua,a)+xe));Ae.uniforms.uTierY.value.set(qe[0],qe[1],qe[2],qe[3]),Ae.uniforms.uTierOpacity.value.set(Ct[0]*Fe,Ct[1]*Fe,Ct[2]*Fe,Ct[3]*Fe),Ae.uniforms.uTierExtend.value.set(fo[0],fo[1],fo[2],fo[3]),Ae.uniforms.uAxisCrownY.value=le+mo;const Io=F*Fe*st,Jn=mn*F*de;$=Io>Ko,ce=!!ft&&Jn>Ko;const Nn=Q>.004?G:null;Jt&&(!Number.isFinite(He)||Math.abs(mo-He)>6e-4||Math.abs(a-pt)>3e-4||Math.abs(xe-nt)>4e-4||Nn!==Ge||i!==Dt)&&(He=mo,pt=a,nt=xe,Ge=Nn,Dt=i,Uo(a,xe,mo,Nn,i))}else ct.visible=!1,kt.visible=!1,Ae.uniforms.uTierOpacity.value.set(0,0,0,0);Lt.visible=Jt,Bt.visible=$,ft&&(ft.visible=ce);const ze=Jt||Do||$||ce;ve.visible=ze,ee&&(ee.uniforms.uBaseOpacity.value.set(no,ao),ee.uniforms.uBadgeScale.value.set(_,V),ce?(ee.uniforms.uTierY.value.set(qe[0],qe[1],qe[2],qe[3]),ee.uniforms.uTierOpacity.value.set(mn*Ct[0]*de,mn*Ct[1]*de,mn*Ct[2]*de,mn*Ct[3]*de),ee.uniforms.uTierExtend.value.set(fo[0],fo[1],fo[2],fo[3])):ee.uniforms.uTierOpacity.value.set(0,0,0,0),ee.uniforms.uMaxOpacity.value=Math.max(no,ao,mn*F*de)),Ro(R||uo||Pt||ze)};return{group:s,setEnabled:M=>{if(B)return;const pe=!!M;if(pe===E&&y){Xe=!0;return}E=pe,Xe=!0,Ne=Number.NaN,E&&lo();const Te=Et!==null?Et:vt;E?(yo(),Te?(Je=1,et=Pe()?0:1):!Pe()&&et<=0&&(et=1),No(oe,C,S,K,he)):(Te||!y||Je<=.001||oe<Wo||Pe())&&(Je=0,Yo())},setChapter:M=>{Ce=M,Xe=!0,Ne=Number.NaN;const pe=Et!==null?Et:vt;Pe()&&(pe||oe<Wo)&&(et=0,Yo())},setActiveComponent:M=>{me=M,Xe=!0},setReducedMotion:M=>{Et=!!M,Xe=!0,Ne=Number.NaN,Et&&(Je=E?1:0,et=Pe()?0:1,(!E||Pe())&&Yo())},ensureBuilt:yo,isBuilt:()=>y&&!B,update:(M,pe,Te=0,ue=0,xe=0,f)=>{No(M,pe,Te,ue,xe,f)},dispose:()=>{if(!B){if(B=!0,E=!1,y=!1,Je=0,et=0,ht=0,rt=0,Ne=Number.NaN,Ue=!0,Ce=null,me=null,G=null,Ge=null,Q=0,wt=null,gt=null,Se=null,_t=null,bt=null,lt=null,je){for(let M=0;M<je.length;M++)je[M].pivot=null;je=null}s.visible=!1,Oe&&(typeof Oe.removeEventListener=="function"?Oe.removeEventListener("change",Ke):typeof Oe.removeListener=="function"&&Oe.removeListener(Ke),Oe=null),Ee&&(Ee.visible=!1,Ee=null),_e=null,be=null,ie&&(ie.clear(),ie=null),at=null,Mt=null,ke&&(ke.clear(),ke=null),kt=null,ct&&(ct.clear(),ct=null),Lt=null,Bt=null,ft=null,ve&&(ve.clear(),ve=null),s.removeFromParent(),s.clear(),ee&&(ee.uniforms.uMap.value=null);for(const M of o)M.dispose();o.length=0;for(const M of n)M.dispose();n.length=0,Ae=null,ee=null,co=null,Qo=null,go=null,Jo=null,Mo=null,ci(U),U=null}}}}const Ji=Object.freeze(Object.defineProperty({__proto__:null,createExplodedGuides:di},Symbol.toStringTag,{value:"Module"})),ts=0,mi=.102,Oa=.136,pi=0,hi=.08,vi=.142,os=pi,Pa=hi,yn=vi+.014,Bn=.46,ga=.289,Ho=.215,ko=.088,Ye=.42,La=Bn-Ho,ns=Bn-yn,gi=(.315-Ho)/La,Mi=(.435-Ho)/La,to=.35,We=.6,Vn=7.5*Math.PI/180,vn=18*Math.PI/180,_n=.1775,yi=9/16,Si=.018,Ai=.34,po=.002,wi=.24,Ci=.2,Ei=.22,_i=.18,as=1/60,bi=.1,Ti=.06,ss=6,Wn=48;let xa=null;function Fi(){if(!xa){const e=new Float32Array(Wn+1),o=new Float32Array(Wn+1);for(let n=0;n<=Wn;n++){const l=n/Wn*Math.PI*2;e[n]=Math.cos(l),o[n]=Math.sin(l)}xa={cos:e,sin:o}}return xa}const is=[.28,.58,.88];function rs(e,o,n,l,w){return e===o?o:o>e?Math.min(o,e+n/Math.max(l,.001)):Math.max(o,e-n/Math.max(w,.001))}const Ri=.0066,Ni=.03,Oi=.145,Pi="#10141B",xi="#9AA3AE",Di="#F3F4F6",Ii="#A8C9CE",Li="#A2C5B8",ki="#FF6A1A",Bo=()=>{},Bi=0,Ln=1,_o=2,ln=0,Wi=1,Da=2,kn=0,gn=1,Hi=2,Gi=3,Xi=4;function ye(e,o,n,l,w,s,v,N){return e[o]=n,e[o+1]=l,e[o+2]=w,e[o+3]=s,e[o+4]=v,e[o+5]=N,o+6}function Ma(e,o,n,l,w){const s=o*8;e[s]=n,e[s+1]=l,e[s+2]=-1,e[s+3]=w,e[s+4]=n,e[s+5]=l,e[s+6]=-1,e[s+7]=w}function ya(e,o,n,l,w,s,v,N,E,y,B,U,oe,C,S){return e[n]=l,e[n+1]=w,e[n+2]=s,e[n+3]=v,e[n+4]=N,e[n+5]=E,e[n+6]=y,e[n+7]=B,e[n+8]=U,oe.set(v-l,N-w,E-s),C.set(y-l,B-w,U-s),S.crossVectors(oe,C),S.lengthSq()>1e-10?S.normalize():S.set(0,1,0),o[n]=S.x,o[n+1]=S.y,o[n+2]=S.z,o[n+3]=S.x,o[n+4]=S.y,o[n+5]=S.z,o[n+6]=S.x,o[n+7]=S.y,o[n+8]=S.z,n+9}function Yi(e,o,n,l,w){n[0]=0,l[2]=0;let s=0;for(let v=1;v<o;v++){const N=(v-1)*3,E=v*3,y=e[E]-e[N],B=e[E+1]-e[N+1],U=e[E+2]-e[N+2];s+=Math.hypot(y,B,U),n[v]=s,l[v*4+2]=s}w.needsUpdate=!0}function $n(e,o,n,l,w){const s=o[n];if(s<=1e-6){w.set(e[0],e[1],e[2]);return}const v=c.clamp(l,0,1)*s;let N=0,E=n;for(;N+1<E;){const S=N+E>>1;o[S]<=v?N=S:E=S}const y=o[N],B=o[E]-y,U=B>1e-6?(v-y)/B:0,oe=N*3,C=E*3;w.set(e[oe]+(e[C]-e[oe])*U,e[oe+1]+(e[C+1]-e[oe+1])*U,e[oe+2]+(e[C+2]-e[oe+2])*U)}const Ui=`
attribute vec4 aFieldData;

varying vec4 vFieldData;
varying vec3 vLocalPos;
varying vec3 vViewPos;
varying vec3 vViewNormal;
varying vec3 vNormX;
varying vec3 vNormY;
varying vec3 vNormZ;

void main() {
  vFieldData = aFieldData;
  vLocalPos = position;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mvPos.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  vNormX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
  vNormY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));
  vNormZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
  gl_Position = projectionMatrix * mvPos;
}
`,zi=`
uniform float uTime;
uniform float uPulsePhase;
uniform float uStandoffM;
uniform float uMinStandoffM;
uniform float uSafeStandoffM;
uniform float uMaxStandoffM;
uniform float uConeSlope;
uniform float uHalfSectorRad;
uniform float uBeamHalfRad;
uniform float uCamRangeM;
uniform float uSafePlaneT;
uniform float uStandoffPlaneT;
uniform float uReducedMotion;
uniform float uFireActive;
uniform vec3 uModeOpacity;
uniform vec3 uDeepColor;
uniform vec3 uMidColor;
uniform vec3 uInkColor;
uniform vec3 uSonicColor;
uniform vec3 uOpticColor;
uniform vec3 uFlameColor;

varying vec4 vFieldData;
varying vec3 vLocalPos;
varying vec3 vViewPos;
varying vec3 vViewNormal;
varying vec3 vNormX;
varying vec3 vNormY;
varying vec3 vNormZ;

void main() {
  // Compute ALL screen-space derivatives unconditionally at top-level uniform control flow (0 HLSL X3595 warnings)
  float coneZ = clamp(vLocalPos.z, 0.0, 1.0);
  float coneZFw = max(fwidth(coneZ), 0.0028);
  vec2 radial = vLocalPos.xy;
  float rLen = length(radial);
  vec2 radialDir = rLen > 1e-5 ? (radial / rLen) : vec2(0.0, 1.0);
  float rxFw = max(fwidth(radialDir.x), 0.014);
  float ryFw = max(fwidth(radialDir.y), 0.014);

  float floorDistM = length(vLocalPos.xz);
  float floorAngle = vFieldData.y;
  float floorRFw = max(fwidth(floorDistM), 0.0014);
  float floorAFw = max(fwidth(floorAngle), 0.0022);

  float frT = clamp(vFieldData.y, 0.0, 1.0);
  float frEdgeU = vFieldData.z;
  float frLateralRaw = frEdgeU / max(frT, 0.02);
  float frTFw = max(fwidth(frT), 0.0035);
  float frSFw = max(fwidth(frLateralRaw), 0.005);

  float vLen = length(vViewPos);
  vec3 viewDir = vLen > 1e-5 ? (vViewPos / vLen) : vec3(0.0, 0.0, 1.0);
  float motionActive = 1.0 - clamp(uReducedMotion, 0.0, 1.0);
  float fireLock = clamp(uFireActive, 0.0, 1.0);
  float standoffNorm = clamp(
    (uStandoffM - uMinStandoffM) / max(uMaxStandoffM - uMinStandoffM, 0.001),
    0.0,
    1.0
  );
  // Calibrated fixed 10 cm acoustic wave packet pitch so live standoff shifts (35–60 cm) reveal/recede wave rings cleanly without stretching
  float ringPitch = 0.10;
  float mode = vFieldData.x;

  vec3 finalCol = uInkColor;
  float alpha = 0.0;

  if (mode < 0.5) {
    // -------------------------------------------------------------------------
    // Mode 0: HC-SR04 15° Ultrasonic Cone (ultra-clean Fresnel edge falloff, zero dark-studio haze)
    // -------------------------------------------------------------------------
    float distM = coneZ * uStandoffM;
    float distFw = max(coneZFw * uStandoffM, 0.0020);

    vec3 localNormal = normalize(vec3(radialDir, -uConeSlope));
    vec3 coneViewNorm = normalize(vNormX * localNormal.x + vNormY * localNormal.y + vNormZ * localNormal.z);
    float ndotv = abs(dot(coneViewNorm, viewDir));

    // Crisp grazing-softened optical Fresnel falloff (positive floor avoids log2(0) NaN & X3571)
    float fresnel = pow(max(1.0 - ndotv, 0.0001), 3.15);
    float grazingSoft = smoothstep(0.0, 0.14, ndotv);
    float rimSoft = fresnel * grazingSoft;

    float fadeNear = smoothstep(0.04, 0.18, coneZ);
    float fadeFar = 1.0 - smoothstep(0.84, 1.0, coneZ) * 0.44;
    float acousticAtten = 1.0 / (1.0 + distM * distM * 4.2);
    float axialEnvelope = fadeNear * fadeFar * (0.36 + 0.64 * acousticAtten);

    // Standoff-responsive 40 kHz outgoing range-ring pulse & returning echo crest (sharp narrow sigma, zero fog)
    float outPhase = fract(distM / ringPitch - uPulsePhase) - 0.5;
    float primaryPulse = exp(-(outPhase * outPhase) / (2.0 * 0.048 * 0.048)) * motionActive;

    float echoPhase = fract((uStandoffM - distM) / (ringPitch * 1.18) - uPulsePhase * 0.72) - 0.5;
    float echoProximity = mix(1.0, 0.42, standoffNorm);
    float echoPulse = exp(-(echoPhase * echoPhase) / (2.0 * 0.062 * 0.062))
      * smoothstep(0.28, 0.92, coneZ)
      * (0.16 * echoProximity)
      * motionActive;

    // Quiet 10 cm metric range-ring grid + 35 cm min / 42 cm nominal standoff contours
    float decimeterDist = abs(fract(distM * 10.0 + 0.5) - 0.5) * 0.1;
    float metricContour = (1.0 - smoothstep(distFw * 0.42, distFw * 1.45, decimeterDist))
      * smoothstep(0.07, 0.11, distM)
      * (1.0 - smoothstep(uStandoffM - 0.014, uStandoffM, distM));

    float proximity = 1.0 - smoothstep(uMinStandoffM, uSafeStandoffM + 0.02, uStandoffM);
    float minRingMask = step(uMinStandoffM - 0.004, uStandoffM);
    float minContour = (1.0 - smoothstep(distFw * 0.46, distFw * 1.65, abs(distM - uMinStandoffM)))
      * minRingMask
      * (0.55 + 0.45 * proximity);

    float safeRingMask = step(uSafeStandoffM - 0.004, uStandoffM);
    float safeContour = (1.0 - smoothstep(distFw * 0.50, distFw * 1.75, abs(distM - uSafeStandoffM)))
      * safeRingMask;

    float mouthContour = (1.0 - smoothstep(coneZFw * 0.45, coneZFw * 1.55, abs(coneZ - 0.992)))
      * (0.80 + 0.20 * proximity);

    // 4 branch-cut-free cardinal optical meridians
    float meridianX = 1.0 - smoothstep(rxFw * 0.38, rxFw * 1.40, abs(radialDir.x));
    float meridianY = 1.0 - smoothstep(ryFw * 0.38, ryFw * 1.40, abs(radialDir.y));
    float meridianGrid = max(meridianX, meridianY) * smoothstep(0.14, 0.28, coneZ) * 0.34;

    float facingWeight = gl_FrontFacing ? 1.0 : 0.18;
    float contourMix = clamp(
      metricContour * 0.34 + minContour * 0.52 + safeContour * 0.76 + mouthContour * 0.52 + meridianGrid * 0.22 + primaryPulse * 0.38,
      0.0,
      1.0
    );
    float baseMix = clamp(0.10 + rimSoft * 0.62 + primaryPulse * 0.24, 0.0, 1.0);
    vec3 sonicMid = mix(uMidColor, uSonicColor, 0.42);
    vec3 sonicInk = mix(uInkColor, uSonicColor, 0.24);
    vec3 monoCol = mix(mix(uDeepColor, sonicMid, baseMix), sonicInk, contourMix);
    // Subtle --flame accent strictly on terminal mouth & echo lock when active fire target is inside range
    float flameMask = clamp((mouthContour * 0.78 + echoPulse * 1.6) * fireLock, 0.0, 0.72);
    finalCol = mix(monoCol, uFlameColor, flameMask);

    // Near-zero flat interior veil (0.008) keeps dark studio crystal clean; static Fresnel balance preserves calm legibility under reduced motion
    float staticRimLift = (1.0 - motionActive) * rimSoft * 0.024;
    float fieldDensity = (0.008 + rimSoft * 0.205 + staticRimLift) * axialEnvelope;
    float waveContribution = (primaryPulse * 0.110 + echoPulse * 0.052) * (0.28 + 0.72 * rimSoft) * axialEnvelope;
    float contourContribution = (
      metricContour * 0.092 +
      minContour * 0.135 +
      safeContour * 0.190 +
      mouthContour * (0.105 + 0.055 * max(proximity, fireLock)) +
      meridianGrid * 0.048
    ) * (0.42 + 0.58 * rimSoft) * fadeNear;

    alpha = clamp((fieldDensity + waveContribution + contourContribution) * facingWeight * uModeOpacity.x, 0.0, 0.34);
  } else if (mode < 1.5) {
    // -------------------------------------------------------------------------
    // Mode 1: Calibrated 35-60 cm Floor Range Protractor (monochrome + phase-locked standoff sweep)
    // -------------------------------------------------------------------------
    float absAngle = abs(floorAngle);

    float inActiveRange = smoothstep(0.08, 0.14, floorDistM)
      * (1.0 - smoothstep(uStandoffM - floorRFw, uStandoffM + floorRFw, floorDistM));
    float inCorridor = smoothstep(uMinStandoffM - floorRFw, uMinStandoffM + floorRFw, floorDistM)
      * (1.0 - smoothstep(uMaxStandoffM - floorRFw, uMaxStandoffM + floorRFw, floorDistM));
    float inActiveCorridor = smoothstep(uMinStandoffM - floorRFw, uMinStandoffM + floorRFw, floorDistM)
      * (1.0 - smoothstep(uStandoffM - floorRFw, uStandoffM + floorRFw, floorDistM));

    // Depth-softened radial & ±18° angular edge feathering into #000000 obsidian
    float edgeFeather = 1.0 - smoothstep(uHalfSectorRad * 0.86, uHalfSectorRad, absAngle);
    float outerFeather = 1.0 - smoothstep(uMaxStandoffM - 0.025, uMaxStandoffM, floorDistM) * 0.25;

    float decimeterDist = abs(fract(floorDistM * 10.0 + 0.5) - 0.5) * 0.1;
    float decimeterRing = (1.0 - smoothstep(floorRFw * 0.45, floorRFw * 1.55, decimeterDist))
      * smoothstep(0.16, 0.19, floorDistM)
      * (1.0 - smoothstep(uMaxStandoffM - 0.02, uMaxStandoffM, floorDistM));

    float minArc = 1.0 - smoothstep(floorRFw * 0.48, floorRFw * 1.65, abs(floorDistM - uMinStandoffM));
    float safeArc = 1.0 - smoothstep(floorRFw * 0.50, floorRFw * 1.75, abs(floorDistM - uSafeStandoffM));
    float maxArc = 1.0 - smoothstep(floorRFw * 0.45, floorRFw * 1.55, abs(floorDistM - uMaxStandoffM));
    float proximity = 1.0 - smoothstep(uMinStandoffM, uSafeStandoffM + 0.02, uStandoffM);
    float liveArc = 1.0 - smoothstep(floorRFw * 0.55, floorRFw * 1.90, abs(floorDistM - uStandoffM));

    float beamLine = (1.0 - smoothstep(floorAFw * 0.45, floorAFw * 1.55, abs(absAngle - uBeamHalfRad)))
      * smoothstep(0.10, 0.16, floorDistM);
    float boresightLine = (1.0 - smoothstep(floorAFw * 0.40, floorAFw * 1.40, absAngle))
      * smoothstep(0.10, 0.16, floorDistM)
      * 0.58;

    // Phase-locked with ultrasonic cone range-ring pulse wave (sharp narrow ring, zero floor haze)
    float sweepPhase = fract(floorDistM / ringPitch - uPulsePhase) - 0.5;
    float sweepPulse = exp(-(sweepPhase * sweepPhase) / (2.0 * 0.052 * 0.052))
      * inActiveRange
      * motionActive
      * (0.42 + 0.58 * (1.0 - smoothstep(uBeamHalfRad, uHalfSectorRad, absAngle)));

    float baseFill = (inCorridor * 0.016 + inActiveCorridor * 0.032 + inActiveRange * 0.010)
      * edgeFeather
      * outerFeather;
    float gridContribution = (
      decimeterRing * 0.072 +
      minArc * (0.14 + 0.05 * proximity) +
      safeArc * 0.155 +
      maxArc * 0.095 +
      beamLine * 0.082 +
      boresightLine * 0.068
    ) * (0.35 + 0.65 * edgeFeather);
    float liveContribution = liveArc * (0.30 + 0.09 * max(proximity, fireLock));
    float waveContribution = sweepPulse * 0.075 * edgeFeather;

    float contourMix = clamp(liveArc * 0.88 + safeArc * 0.50 + minArc * 0.42 + decimeterRing * 0.24 + sweepPulse * 0.30, 0.0, 1.0);
    vec3 floorMid = mix(uMidColor, uSonicColor, 0.36);
    vec3 floorInk = mix(uInkColor, uSonicColor, 0.20);
    vec3 monoCol = mix(
      mix(uDeepColor, floorMid, clamp(0.20 + inActiveCorridor * 0.34 + sweepPulse * 0.42, 0.0, 1.0)),
      floorInk,
      contourMix
    );
    // Subtle --flame accent strictly on the live standoff cursor arc when an active fire target is inside range
    float flameMask = clamp(liveArc * 0.72 * fireLock, 0.0, 0.72);
    finalCol = mix(monoCol, uFlameColor, flameMask);

    alpha = clamp((baseFill + gridContribution + liveContribution + waveContribution) * uModeOpacity.y, 0.0, 0.38);
  } else {
    // -------------------------------------------------------------------------
    // Mode 2: AI Camera Wide-Angle 16:9 Optical Frustum (ultra-clean Fresnel glass, zero dark haze)
    // -------------------------------------------------------------------------
    float depthM = frT * uCamRangeM;
    float depthFw = max(frTFw * uCamRangeM, 0.0022);
    float lateralS = clamp(frEdgeU / max(frT, 0.002), 0.0, 1.0);

    float nLen = length(vViewNormal);
    vec3 viewNorm = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float ndotv = abs(dot(viewNorm, viewDir));
    float fresnel = pow(max(1.0 - ndotv, 0.0001), 2.85) * smoothstep(0.0, 0.16, ndotv);

    // Smooth analytical edge-to-center optical falloff so flat frustum panes stay crystal clear in the center
    float edgeDist = min(lateralS, 1.0 - lateralS);
    float edgeFalloff = pow(max(1.0 - clamp(edgeDist * 2.0, 0.0, 1.0), 0.0001), 3.10) * smoothstep(0.04, 0.18, frT);
    float cornerCrease = (1.0 - smoothstep(0.0, 0.056, edgeDist)) * smoothstep(0.04, 0.18, frT);

    // Coplanar 10 cm metric depth rings + live standoff-responsive 35 cm minimum clearance plane + focal border
    float decimeterDist = abs(fract(depthM * 10.0 + 0.5) - 0.5) * 0.1;
    float depthContour = (1.0 - smoothstep(depthFw * 0.45, depthFw * 1.50, decimeterDist))
      * smoothstep(0.075, 0.115, depthM)
      * (1.0 - smoothstep(uCamRangeM - 0.018, uCamRangeM, depthM));

    float safePlaneContour = (1.0 - smoothstep(frTFw * 0.50, frTFw * 1.75, abs(frT - uSafePlaneT)))
      * smoothstep(0.16, 0.26, frT);
    float standoffPlaneContour = (1.0 - smoothstep(frTFw * 0.48, frTFw * 1.65, abs(frT - uStandoffPlaneT)))
      * smoothstep(0.20, 0.32, frT)
      * (1.0 - smoothstep(0.95, 0.995, uStandoffPlaneT));
    float focalBorderContour = (1.0 - smoothstep(frTFw * 0.48, frTFw * 1.65, abs(frT - 0.992))) * 0.72;

    // Restrained Leica viewfinder rule-of-thirds hairlines cleanly masked away from apex
    float thirdDist = min(abs(lateralS - 0.333333), abs(lateralS - 0.666667));
    float thirdsGrid = (1.0 - smoothstep(frSFw * 0.42, frSFw * 1.50, thirdDist))
      * smoothstep(0.22, 0.38, frT)
      * (1.0 - smoothstep(0.92, 1.0, frT))
      * 0.28;

    // Standoff-synchronized optical range pulse traveling along frustum ribs (narrow sharp crest, Fresnel-weighted)
    float scanPhase = fract(depthM / (ringPitch * 1.35) - uPulsePhase * 0.65) - 0.5;
    float scanBand = exp(-(scanPhase * scanPhase) / (2.0 * 0.045 * 0.045))
      * motionActive
      * (0.32 + 0.68 * max(fresnel, edgeFalloff))
      * smoothstep(0.08, 0.22, frT)
      * (1.0 - smoothstep(0.86, 1.0, frT));

    float fadeNear = smoothstep(0.03, 0.20, frT);
    float fadeFar = 1.0 - smoothstep(0.76, 1.0, frT) * 0.34;
    float facingWeight = gl_FrontFacing ? 1.0 : 0.20;

    float staticFrustumLift = (1.0 - motionActive) * fresnel * 0.014;
    float contourEnergy = depthContour * 0.078 + safePlaneContour * 0.145 + standoffPlaneContour * 0.135 + focalBorderContour * 0.105 + thirdsGrid * 0.052;
    float bodyEnergy = (0.005 + fresnel * 0.090 + staticFrustumLift + edgeFalloff * 0.044 + cornerCrease * 0.048 + scanBand * 0.040) * fadeNear * fadeFar;

    vec3 opticMid = mix(uMidColor, uOpticColor, 0.44);
    vec3 opticInk = mix(uInkColor, uOpticColor, 0.26);
    vec3 monoCol = mix(
      mix(uDeepColor, opticMid, clamp(0.18 + fresnel * 0.56 + edgeFalloff * 0.30 + cornerCrease * 0.22, 0.0, 1.0)),
      opticInk,
      clamp(depthContour * 0.38 + safePlaneContour * 0.72 + standoffPlaneContour * 0.76 + focalBorderContour * 0.60 + thirdsGrid * 0.28 + scanBand * 0.45, 0.0, 1.0)
    );
    // Subtle --flame focal-plane lock accent strictly when an active fire target is inside range
    float flameMask = clamp((safePlaneContour * 0.46 + standoffPlaneContour * 0.56 + focalBorderContour * 0.68) * fireLock, 0.0, 0.68);
    finalCol = mix(monoCol, uFlameColor, flameMask);

    alpha = clamp((bodyEnergy + contourEnergy * (0.42 + 0.58 * max(fresnel, edgeFalloff))) * facingWeight * uModeOpacity.z, 0.0, 0.20);
  }

  if (alpha <= 0.002) discard;
  gl_FragColor = vec4(finalCol, alpha);
  #include <colorspace_fragment>
}
`,Vi=`
attribute vec4 aLineStyle;

uniform vec3 uChannelOpacity;

varying float vAlpha;
varying float vDashCoord;
varying float vProfile;
varying float vChannel;

void main() {
  float ch = aLineStyle.y;
  float chOp = uChannelOpacity.x;
  if (ch > 1.5) {
    chOp = uChannelOpacity.z;
  } else if (ch > 0.5) {
    chOp = uChannelOpacity.y;
  }

  vAlpha = aLineStyle.x * chOp;
  vDashCoord = aLineStyle.z;
  vProfile = aLineStyle.w;
  vChannel = ch;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,$i=`
uniform vec3 uInkColor;
uniform vec3 uMutedColor;
uniform vec3 uSonicColor;
uniform vec3 uOpticColor;
uniform vec3 uFlameColor;
uniform float uFireActive;

varying float vAlpha;
varying float vDashCoord;
varying float vProfile;
varying float vChannel;

void main() {
  // Unconditional top-level fwidth preserves uniform control flow (0 ANGLE HLSL X3595 warnings)
  float dashFw = max(fwidth(vDashCoord), 0.0005);
  float isDashed = step(0.0, vDashCoord);
  float isOpticSolid = step(3.5, vProfile);
  float isSecondaryDash = step(2.5, vProfile) * (1.0 - isOpticSolid);
  float period = mix(0.027, 0.025, isSecondaryDash);
  float duty = mix(0.59, 0.40, isSecondaryDash);

  float cycle = fract(max(vDashCoord, 0.0) / period);
  float edgeFw = clamp(dashFw / period, 0.015, 0.18);
  float dashOn = smoothstep(0.0, edgeFw, cycle)
    * (1.0 - smoothstep(duty - edgeFw, duty + edgeFw, cycle));
  float dashMask = mix(1.0, dashOn, isDashed);

  float alpha = clamp(vAlpha * dashMask, 0.0, 1.0);
  if (alpha <= 0.002) discard;

  float fireLock = clamp(uFireActive, 0.0, 1.0);
  float isTrajectoryCh = step(1.5, vChannel);
  vec3 sonicBase = mix(uInkColor, uSonicColor, 0.34);
  vec3 opticBase = mix(uInkColor, uOpticColor, 0.38);
  vec3 trajBase = mix(uInkColor, uMutedColor, isSecondaryDash * 0.65);
  vec3 sensorBase = mix(sonicBase, opticBase, isOpticSolid);
  vec3 quietBase = mix(sensorBase, trajBase, isTrajectoryCh);

  // Restrained monochrome/cyan-emerald at rest; subtle --flame accent strictly on target reticle & trajectory when fire is in range
  float fireEligible = step(0.5, vProfile) * (1.0 - isOpticSolid);
  float accentWeight = fireEligible * mix(0.82, 0.56, isSecondaryDash);
  vec3 finalCol = mix(quietBase, uFlameColor, fireLock * accentWeight);

  gl_FragColor = vec4(finalCol, alpha);
  #include <colorspace_fragment>
}
`;function Sa(e){const o=c.clamp(e,0,1);return o<=.5?Math.cbrt(o*.25):1-Math.cbrt((1-o)*.25)}function ji(e){const o=[],n=[],l=t=>(o.push(t),t),w=t=>(n.push(t),t),s=new Zo;s.name="SensorKinematicOverlay",s.visible=!1,s.matrixWorldAutoUpdate=!1;const v=new Zo;v.name="UltrasonicConePivot",v.position.set(ts,mi,Oa),s.add(v);const N=new Zo;N.name="UltrasonicFloorRangeArc",N.position.set(ts,Ri,Oa),s.add(N);const E=new Zo;E.name="AICameraOpticalFrustum",s.add(E);const y=new Zo;y.name="BlanketArmReachTrajectory",s.add(y);const B=56,U=44,oe=.0075,C=.021;let S=!1,K=!1,he=!1,He=!0,pt=Number.NaN,nt=Number.NaN,Ge=Number.NaN,Dt=!1,Kt=null,Ce=0,me=0,G=Number.NaN,Q=Number.NaN,It=Number.NaN,ho=Number.NaN,Je=Number.NaN,et=Number.NaN,ht=!1,rt=0,Ne=0,Ue=Number.NaN,vt=!1,Et=!0,Oe=!1,wt=!1,gt=!1,Se=!1,_t=null,bt=null;const lt=()=>{let t=_t;return t===null&&typeof document<"u"&&((!bt||!bt.isConnected)&&(bt=document.getElementById("stage-sticky")),t=bt?.dataset?.chapter??null),t==="meet-pyro"||t==="what-is-pyro"||t==="why-pyro"},je=(t,T,I,d)=>{Object.defineProperty(t,"visible",{configurable:!0,enumerable:!0,get(){return K||!s.visible?!1:T()},set(A){if(K){I(!1);return}s.visible&&(A&&!T()||!A&&d&&vt||I(!!A))}})};je(v,()=>Oe,t=>{Oe=t},!0),je(E,()=>wt,t=>{wt=t},!0),je(N,()=>gt,t=>{gt=t},!1),je(y,()=>Se,t=>{Se=t},!1);let oo=!1,Xe=null,Ke=null,lo=null,qt=null,Pe=null,ne=null,Tt=null,Ae=null,ee=null,Ee=null,ie,_e,be,ke,at,Mt,ve,Lt,ct,kt,Bt=0,ft,cn,Fo,vo,q,Qo,go,Jo,Mo,co,qe,Ct,fo,Ro,Yo,Uo,yo,No,Qn,fn,Rn,So;const en=[],Hn=new wo,tn=new wo,M=new wo,pe=new wo,Te=new wo,ue=new wo;let xe=null,f=null,a=null;const P=Math.tan(Vn);let i=Number.NaN,z=Number.NaN,De=!1;const ae=(t,T,I)=>{if(!S||K)return;const d=I?0:(T%1+1)%1;if(I===De&&Math.abs(t-i)<=1e-4&&(I||Math.abs(d-z)<=1e-4))return;i=t,z=d,De=I;const A=Ti,b=Math.max(.08,t-A),x=Wn,{cos:H,sin:W}=Fi();let fe=0;if(I)for(let m=0;m<is.length;m++){const J=is[m],te=A+b*J,we=te*P,St=(.52+.34*J)*(.56+m*.14),ge=J>.72?gn:kn;for(let h=0;h<x;h++){const p=H[h],g=W[h],r=H[h+1],O=W[h+1],u=fe*6;ve[u]=p*we,ve[u+1]=g*we,ve[u+2]=te,ve[u+3]=r*we,ve[u+4]=O*we,ve[u+5]=te,Ma(ct,fe,St,ln,ge),fe++}}else for(let m=0;m<ss;m++){const J=(m+.5+d)*bi;if(J<=A+5e-4||J>=t-.003)continue;const te=c.clamp((J-A)/b,0,1),we=c.smoothstep(J,A,A+.055),St=1-c.smoothstep(J,t-.055,t-.003),ge=we*St;if(ge<=.01)continue;const h=J*P,p=(.52+.36*te)*ge,g=te>.72?gn:kn;for(let r=0;r<x;r++){const O=H[r],u=W[r],Z=H[r+1],Y=W[r+1],L=fe*6;ve[L]=O*h,ve[L+1]=u*h,ve[L+2]=J,ve[L+3]=Z*h,ve[L+4]=Y*h,ve[L+5]=J,Ma(ct,fe,p,ln,g),fe++}}Bt=fe,Mt.setDrawRange(0,fe*2),Lt.needsUpdate=!0,kt.needsUpdate=!0},re=()=>{if(!S||K)return;const t=Xe!==null?Xe:oo;if(ie.uniforms.uReducedMotion.value=t?1:0,ht=!1,t){ie.uniforms.uTime.value=0,ie.uniforms.uPulsePhase.value=0;const T=Number.isFinite(Ge)?Ge:Ye;ae(T,0,!0),$n(Ct,Uo,B,.5,tn),So.position.copy(tn)}};let ut=!1;const Ft=t=>{oo=!!t.matches,re()},Oo=()=>{if(!(ut||K)&&(ut=!0,typeof window<"u"&&typeof window.matchMedia=="function"))try{Ke=window.matchMedia("(prefers-reduced-motion: reduce)"),oo=!!Ke.matches,typeof Ke.addEventListener=="function"?Ke.addEventListener("change",Ft):typeof Ke.addListener=="function"&&Ke.addListener(Ft)}catch{Ke=null}},de=t=>new bs(new wo(t,ga,Ho),new wo(t,.365,.315),new wo(t,.255,.435),new wo(t,ko,Bn)),tt=(t,T,I,d,A,b,x)=>{for(let H=0;H<=T;H++){t.getPoint(H/T,Hn);const W=H*3;I[W]=Hn.x,I[W+1]=Hn.y,I[W+2]=Hn.z}d.needsUpdate=!0,Yi(I,T+1,A,b,x)},Rt=(t,T,I)=>{const A=s.parent?.parent??null;if(!A)return 0;if(A!==Ae&&(Ae=A,ee=null,Ee=null),!ee||ee.parent!==A){ee=null,Ee=null;const W=A.children;for(let fe=0;fe<W.length;fe++)if(W[fe].name==="Kitchen_FireCooktop_Rig"){ee=W[fe];const m=ee.getObjectByName("Volumetric_GLSL_Flame");Ee=m&&m.isMesh?m:null;break}}if(!ee||!ee.visible||!Ee||!Ee.visible)return 0;const b=ee.position.z-(I+Oa);if(b<.06||b>t+.18||Math.abs(T)>vn+.14)return 0;const H=Ee.material?.uniforms?.uIntensity?.value;return typeof H=="number"&&Number.isFinite(H)?c.clamp(H,0,1):1},Wt=t=>{const T=s.parent;if(!T)return 0;T!==lo&&(lo=T,qt=T.getObjectByName("Comp_fire-blanket")??null,Pe=T.getObjectByName("Comp_ultrasonic-head")??null,ne=T.getObjectByName("Comp_led-and-ir")??null,Tt=T.getObjectByName("Comp_lower-deck")??null);let I=0;if(qt&&qt.position.z>1e-6){const d=Sa(qt.position.z/.13);I=Math.max(I,.08+d*.38)}if(Pe&&Pe.position.z>1e-6){const d=Sa(Pe.position.z/.15);I=Math.max(I,.32+d*.34)}if(ne&&ne.position.z>1e-6){const d=Sa(ne.position.z/.22);I=Math.max(I,.68+d*.24)}if(Tt&&Tt.position.y<-1e-6){const d=Sa(-Tt.position.y/.06);I=Math.max(I,.76+d*.24)}return I<.08&&Math.abs(t)<.002&&Math.abs(T.position.y)<4e-4&&T.rotation.y>5e-4&&T.rotation.y<=.015&&(I=Math.max(I,c.clamp(T.rotation.y/.12,0,.08))),c.clamp(I,0,1)},Nt=(t,T,I)=>{const d=Number.isFinite(nt)&&Math.abs(T-nt)>1e-5,A=Number.isFinite(Ge)&&Math.abs(t-Ge)>1e-4,b=!!(ee&&ee.visible);if(b||Math.abs(T)>5e-4||d?Dt=!0:(A||Math.abs(T)<=5e-4)&&(Dt=!1),nt=T,Ge=t,Dt&&(b||Math.abs(T)>5e-4))return Bn-T;const x=Bn+(t-Ye);if(!b&&I>.08){const H=Math.min(x,yn+Ai),W=c.smoothstep(I,.1,.36);return c.lerp(x,H,W)}return x},on=t=>{if(!S||K||Math.abs(t-pt)<=4e-4)return;pt=t;const I=Math.max(.12,t-yn)/ns,d=c.clamp(.148*I,.122,.192),A=d*yi,b=Math.max(Pa+.026*c.clamp(I,.72,1.35),Si+A),x=b+A,H=b-A,W=Math.min(.022,A*.3),fe=.0065;let m=0;const J=os,te=Pa,we=yn;m=ye(q,m,J,te,we,-d,x,t),m=ye(q,m,J,te,we,d,x,t),m=ye(q,m,J,te,we,d,H,t),m=ye(q,m,J,te,we,-d,H,t),m=ye(q,m,-d,x,t,d,x,t),m=ye(q,m,d,x,t,d,H,t),m=ye(q,m,d,H,t,-d,H,t),m=ye(q,m,-d,H,t,-d,x,t);const St=.008,ge=Math.max(.02,d-St),h=x-St,p=H+St;m=ye(q,m,-ge,h,t,-ge+W,h,t),m=ye(q,m,-ge,h,t,-ge,h-W,t),m=ye(q,m,ge,h,t,ge-W,h,t),m=ye(q,m,ge,h,t,ge,h-W,t),m=ye(q,m,ge,p,t,ge-W,p,t),m=ye(q,m,ge,p,t,ge,p+W,t),m=ye(q,m,-ge,p,t,-ge+W,p,t),m=ye(q,m,-ge,p,t,-ge,p+W,t),m=ye(q,m,0,x,t,0,x-fe,t),m=ye(q,m,0,H,t,0,H+fe,t),m=ye(q,m,-d,b,t,-d+fe,b,t),m=ye(q,m,d,b,t,d-fe,b,t),m=ye(q,m,-C,b,t,-oe,b,t),m=ye(q,m,oe,b,t,C,b,t),m=ye(q,m,0,b-C,t,0,b-oe,t),ye(q,m,0,b+oe,t,0,b+C,t),Qo.needsUpdate=!0;let g=0;g=ya(go,Mo,g,J,te,we,d,x,t,-d,x,t,pe,Te,ue),g=ya(go,Mo,g,J,te,we,d,H,t,d,x,t,pe,Te,ue),g=ya(go,Mo,g,J,te,we,-d,H,t,d,H,t,pe,Te,ue),ya(go,Mo,g,J,te,we,-d,x,t,-d,H,t,pe,Te,ue),Jo.needsUpdate=!0,co.needsUpdate=!0;const r=Math.max(Ho+.06,t),O=r-Ho,u=O/La,Z=c.clamp(u-1,-.4,.8),Y=Ho+O*gi,L=Ho+O*Mi,_=c.clamp(.365-Z*.032,.335,.388),k=c.clamp(.255+Z*.024,.232,.282);qe.v1.set(0,_,Y),qe.v2.set(0,k,L),qe.v3.set(0,ko,r),tt(qe,B,Ct,fo,Uo,Ro,Yo);for(let Le=0;Le<en.length;Le++){const R=en[Le],At=R.curve.v0.x;R.curve.v1.set(At,_,Y),R.curve.v2.set(At,k,L),R.curve.v3.set(At,ko,r),tt(R.curve,U,R.positions,R.posAttr,R.distances,R.styles,R.styleAttr)}$n(Ct,Uo,B,.5,M);let V=0;V=ye(No,V,-_n,ko,r,_n,ko,r),V=ye(No,V,-_n,ko,r-.014,-_n,ko,r+.014),V=ye(No,V,_n,ko,r-.014,_n,ko,r+.014),V=ye(No,V,0,ko,r-.011,0,ko,r+.011),V=ye(No,V,-.024,ga,Ho,.024,ga,Ho),ye(No,V,-.014,M.y,M.z,.014,M.y,M.z),Qn.needsUpdate=!0},Ie=()=>{if(S||K)return;S=!0,Oo(),pt=Number.NaN;const t=Math.tan(Vn),T=Xe!==null?Xe:oo,I=new Xo(Pi),d=new Xo(xi),A=new Xo(Di),b=new Xo(Ii),x=new Xo(Li),H=new Xo(ki);xe=A,f=H,a=A.clone(),ie=w(new wa({uniforms:{uTime:{value:0},uPulsePhase:{value:0},uStandoffM:{value:Ye},uMinStandoffM:{value:to},uSafeStandoffM:{value:Ye},uMaxStandoffM:{value:We},uConeSlope:{value:t},uHalfSectorRad:{value:vn},uBeamHalfRad:{value:Vn},uCamRangeM:{value:ns},uSafePlaneT:{value:.64},uStandoffPlaneT:{value:.87},uReducedMotion:{value:T?1:0},uFireActive:{value:0},uModeOpacity:{value:new wo(.62,1,.64)},uDeepColor:{value:I.clone()},uMidColor:{value:d.clone()},uInkColor:{value:A.clone()},uSonicColor:{value:b.clone()},uOpticColor:{value:x.clone()},uFlameColor:{value:H.clone()}},vertexShader:Ui,fragmentShader:zi,transparent:!0,depthWrite:!1,polygonOffset:!0,polygonOffsetFactor:-1,polygonOffsetUnits:-1,side:ls,toneMapped:!1,fog:!1})),ie.customProgramCacheKey=()=>"pyrobot-sensor-optical-field-v8",_e=w(new wa({uniforms:{uInkColor:{value:A.clone()},uMutedColor:{value:d.clone()},uSonicColor:{value:b.clone()},uOpticColor:{value:x.clone()},uFlameColor:{value:H.clone()},uFireActive:{value:0},uChannelOpacity:{value:new wo(.24,.22,.68)}},vertexShader:Vi,fragmentShader:$i,transparent:!0,depthWrite:!1,toneMapped:!1,fog:!1})),_e.customProgramCacheKey=()=>"pyrobot-sensor-hairlines-v6";const W=l(new Cs(t,1,64,16,!0));W.rotateX(-Math.PI/2),W.translate(0,0,.5);const fe=W.attributes.position.count,m=new Float32Array(fe*4);for(let F=0;F<fe;F++)m[F*4]=Bi;W.setAttribute("aFieldData",new it(m,4)),be=new Fn(W,ie),be.scale.setScalar(Ye),be.renderOrder=12,be.raycast=Bo,v.add(be);const J=[],te=[],we=64;for(let F=0;F<we;F++){const $=F/we*Math.PI*2,ce=(F+1)/we*Math.PI*2;J.push(Math.cos($)*t,Math.sin($)*t,1,Math.cos(ce)*t,Math.sin(ce)*t,1),te.push(.92,ln,-1,gn,.92,ln,-1,gn)}const St=.06,ge=t*1.12;for(let F=0;F<4;F++){const $=F/4*Math.PI*2,ce=Math.cos($),ze=Math.sin($);J.push(ce*t*St,ze*t*St,St,ce*t,ze*t,1),te.push(.7,ln,-1,kn,.7,ln,-1,kn),J.push(ce*t,ze*t,1,ce*ge,ze*ge,1),te.push(1,ln,-1,gn,1,ln,-1,gn)}const h=l(new bo);h.setAttribute("position",new Sn(J,3)),h.setAttribute("aLineStyle",new Sn(te,4)),ke=new Go(h,_e),ke.renderOrder=13,ke.raycast=Bo,be.add(ke);const p=ss*Wn;ve=new Float32Array(p*2*3),ct=new Float32Array(p*2*4),Lt=new it(ve,3),kt=new it(ct,4),Mt=l(new bo),Mt.setAttribute("position",Lt),Mt.setAttribute("aLineStyle",kt),at=new Go(Mt,_e),at.name="UltrasonicWaveRings",at.frustumCulled=!1,at.renderOrder=13,at.raycast=Bo,v.add(at),i=Number.NaN,z=Number.NaN,ae(Ye,0,T);const g=48,r=.08,O=We,u=[],Z=[],Y=[];for(let F=0;F<g;F++){const $=c.lerp(-vn,vn,F/g),ce=c.lerp(-vn,vn,(F+1)/g),ze=Math.sin($),mt=Math.cos($),se=Math.sin(ce),Qe=Math.cos(ce);u.push(ze*r,0,mt*r,ze*O,0,mt*O,se*O,0,Qe*O,ze*r,0,mt*r,se*O,0,Qe*O,se*r,0,Qe*r);for(let ot=0;ot<6;ot++)Z.push(0,1,0);Y.push(Ln,$,0,0,Ln,$,0,0,Ln,ce,0,0,Ln,$,0,0,Ln,ce,0,0,Ln,ce,0,0)}const L=l(new bo);L.setAttribute("position",new Sn(u,3)),L.setAttribute("normal",new Sn(Z,3)),L.setAttribute("aFieldData",new Sn(Y,4)),ft=new Fn(L,ie),ft.renderOrder=11,ft.raycast=Bo,N.scale.set(1,1,1),N.add(ft);const _=Math.sin(vn),k=Math.cos(vn),V=Math.sin(Vn),Le=Math.cos(Vn),R=3e-4,At=[-_*r,R,k*r,-_*O,R,k*O,_*r,R,k*r,_*O,R,k*O,-_*(to-.009),R,k*(to-.009),-_*(to+.009),R,k*(to+.009),_*(to-.009),R,k*(to-.009),_*(to+.009),R,k*(to+.009),-_*(Ye-.009),R,k*(Ye-.009),-_*(Ye+.009),R,k*(Ye+.009),_*(Ye-.009),R,k*(Ye-.009),_*(Ye+.009),R,k*(Ye+.009),-_*(We-.012),R,k*(We-.012),-_*(We+.01),R,k*(We+.01),_*(We-.012),R,k*(We-.012),_*(We+.01),R,k*(We+.01),-V*(Ye-.012),R,Le*(Ye-.012),-V*(Ye+.012),R,Le*(Ye+.012),V*(Ye-.012),R,Le*(Ye-.012),V*(Ye+.012),R,Le*(Ye+.012),-V*(We-.014),R,Le*(We-.014),-V*(We+.008),R,Le*(We+.008),V*(We-.014),R,Le*(We-.014),V*(We+.008),R,Le*(We+.008),0,R,to-.01,0,R,to+.01,0,R,Ye-.014,0,R,Ye+.014,0,R,We-.018,0,R,We+.014],no=[-15,-10,-5,5,10,15];for(let F=0;F<no.length;F++){const $=c.degToRad(no[F]),ce=Math.sin($),ze=Math.cos($);At.push(ce*(We-.012),R,ze*(We-.012),ce*(We+.005),R,ze*(We+.005))}const Xt=At.length/3,Qt=new Float32Array(Xt*4);for(let F=0;F<Xt;F++){const $=F*4;Qt[$]=1,Qt[$+1]=Wi,Qt[$+2]=-1,Qt[$+3]=kn}const uo=l(new bo);uo.setAttribute("position",new Sn(At,3)),uo.setAttribute("aLineStyle",new it(Qt,4)),cn=new Go(uo,_e),cn.renderOrder=13,cn.raycast=Bo,N.add(cn);const Vo=24;q=new Float32Array(Vo*2*3);const ao=new Float32Array(Vo*2*4);for(let F=0;F<Vo;F++){const $=F<4?.72:F<8?.88:F<16?1:F<20?.78:1,ce=F>=20?gn:Xi;Ma(ao,F,$,ln,ce)}const Yt=l(new bo);Qo=new it(q,3),Yt.setAttribute("position",Qo),Yt.setAttribute("aLineStyle",new it(ao,4)),Fo=new Go(Yt,_e),Fo.frustumCulled=!1,Fo.renderOrder=13,Fo.raycast=Bo,E.add(Fo),go=new Float32Array(36),Mo=new Float32Array(36);const Ot=l(new bo);Jo=new it(go,3),co=new it(Mo,3),Ot.setAttribute("position",Jo),Ot.setAttribute("normal",co),Ot.setAttribute("aFieldData",new it(new Float32Array([_o,0,0,0,_o,1,0,0,_o,1,1,0,_o,0,0,0,_o,1,0,0,_o,1,1,0,_o,0,0,0,_o,1,0,0,_o,1,1,0,_o,0,0,0,_o,1,0,0,_o,1,1,0]),4)),vo=new Fn(Ot,ie),vo.frustumCulled=!1,vo.renderOrder=11,vo.raycast=Bo,E.add(vo),qe=de(0),Ct=new Float32Array((B+1)*3),fo=new it(Ct,3),Ro=new Float32Array((B+1)*4);for(let F=0;F<=B;F++){const $=F*4;Ro[$]=.88,Ro[$+1]=Da,Ro[$+2]=0,Ro[$+3]=Hi}Yo=new it(Ro,4),Uo=new Float32Array(B+1);const Pt=l(new bo);Pt.setAttribute("position",fo),Pt.setAttribute("aLineStyle",Yo),yo=new Ha(Pt,_e),yo.frustumCulled=!1,yo.renderOrder=14,yo.raycast=Bo,y.add(yo);for(const F of[-1,1]){const $=de(F*_n),ce=new Float32Array((U+1)*3),ze=new it(ce,3),mt=new Float32Array((U+1)*4);for(let mo=0;mo<=U;mo++){const Io=mo*4;mt[Io]=.34,mt[Io+1]=Da,mt[Io+2]=0,mt[Io+3]=Gi}const se=new it(mt,4),Qe=new Float32Array(U+1),ot=l(new bo);ot.setAttribute("position",ze),ot.setAttribute("aLineStyle",se);const Ao=new Ha(ot,_e);Ao.frustumCulled=!1,Ao.renderOrder=13,Ao.raycast=Bo,y.add(Ao),en.push({curve:$,positions:ce,posAttr:ze,styles:mt,styleAttr:se,distances:Qe,line:Ao})}const so=6;No=new Float32Array(so*2*3);const xo=new Float32Array(so*2*4);for(let F=0;F<so;F++){const $=F===0?.78:F<4?.68:.42,ce=F<4?gn:kn;Ma(xo,F,$,Da,ce)}Qn=new it(No,3);const Jt=l(new bo);Jt.setAttribute("position",Qn),Jt.setAttribute("aLineStyle",new it(xo,4)),fn=new Go(Jt,_e),fn.frustumCulled=!1,fn.renderOrder=14,fn.raycast=Bo,y.add(fn),on(Bn);const Do=l(new Es(.0042,16,12));Rn=w(new _s({color:A.clone(),transparent:!0,opacity:.74,depthWrite:!1,toneMapped:!1})),So=new Fn(Do,Rn),$n(Ct,Uo,B,T?.5:0,tn),So.position.copy(tn),So.renderOrder=15,So.raycast=Bo,y.add(So)};e?.deferMeshes===!1&&Ie();const Fe=t=>{s.visible=t,Et=!t,s.matrixWorldAutoUpdate!==t&&(s.matrixWorldAutoUpdate=t,t&&s.updateMatrixWorld(!0))},Ze=()=>{if(vt=!1,Oe=!1,wt=!1,gt=!1,Se=!1,S&&!K){be.visible=!1,ke.visible=!1,at.visible=!1,Fo.visible=!1,vo.visible=!1,ft.visible=!1,cn.visible=!1,yo.visible=!1;for(let t=0;t<en.length;t++)en[t].line.visible=!1;fn.visible=!1,So.visible=!1,ie.uniforms.uModeOpacity.value.set(0,0,0),_e.uniforms.uChannelOpacity.value.set(0,0,0),Rn.opacity=0}Fe(!1)},yt=()=>{if(K){Ze();return}const t=Xe!==null?Xe:oo,T=lt();if(!He){rt=he?rt:0,Ze();return}if(he&&!T){vt=!1,t?(rt=1,Ne=1,S||Ie(),Fe(!0),Oe=!0,wt=!0,gt=!0,Se=!0):Ne<=0&&(Ne=1);return}if(t||!S||rt<=.001||Ne<=.001){he||(rt=0),T&&(Ne=0),Ze();return}vt=!he||T};return{group:s,setEnabled:t=>{if(K)return;he=!!t,he&&(Oo(),!S&&!lt()&&Ie()),ht=!1,Ue=Number.NaN,yt()},setReducedMotion:t=>{Xe=!!t,Ue=Number.NaN,re(),yt()},setFireTargetInRange:t=>{Kt=typeof t=="boolean"?t?1:0:c.clamp(t,0,1)},setChapter:t=>{_t=t,ht=!1,Ue=Number.NaN,yt()},ensureBuilt:Ie,isBuilt:()=>S&&!K,attachToRobot:(t,T,I)=>{K||(lo=null,qt=null,Pe=null,ne=null,Tt=null,Ae=null,ee=null,Ee=null,t.add(s),T&&(v.position.set(0,0,.01),v.rotation.set(0,0,0),T.add(v)),I&&(E.position.set(0,-.08,-.142),E.rotation.set(0,0,0),I.add(E)),yt())},update:(t,T,I,d,A=0,b,x,H)=>{if(K)return;if(He=!!d,!He||!s.visible&&!Et){!He&&(s.visible||Oe||wt)&&Ze(),G=Number.NaN,Ue=Number.NaN,ht=!1;return}const W=Number.isFinite(t)?t:0,fe=lt();if(!he&&rt<=0||fe&&Ne<=0){he||(rt=0),fe&&(Ne=0),(s.visible||Oe||wt||gt||Se)&&Ze(),G=Number.NaN,Ue=Number.NaN,ht=!1;return}Oo();const m=x!==void 0?!!x:Xe!==null?Xe:oo;let J=as;if(Number.isFinite(Ue)){const Ut=W-Ue;J=Ut<=5e-4?as:c.clamp(Ut,.001,.05)}Ue=W;const te=he?1:0,we=fe?0:1;m?(rt=te,Ne=we):(rt=rs(rt,te,J,wi,Ci),!S&&fe?Ne=0:Ne=rs(Ne,we,J,Ei,_i));const St=c.smoothstep(rt,0,1),ge=c.smoothstep(Ne,0,1),h=St*ge;if(vt=!m&&(!he||fe)&&h>po,h<=po){(s.visible||Oe||wt||gt||Se)&&Ze(),G=Number.NaN,ht=!1;return}S||(Ie(),ht=!1);const p=Number.isFinite(I)?I:0,g=Number.isFinite(A)?A:0,r=c.clamp(Number.isFinite(T)?T:Ye,to,We),O=m?1:0,u=b!==void 0&&Number.isFinite(b)?c.clamp(b,0,1):Wt(g),Z=1-c.smoothstep(u,Ni,Oi),Y=c.lerp(1,.78,c.smoothstep(u,.16,.58)),L=h*Y,_=h*Z,k=H!==void 0?typeof H=="boolean"?H?1:0:c.clamp(H,0,1):Kt!==null?Kt:Rt(r,p,g),V=rt===te&&Ne===we&&Math.abs(k-Ce)<=1e-4;if(m&&ht&&V&&s.visible&&Math.abs(r-Q)<=1e-5&&Math.abs(p-It)<=1e-5&&Math.abs(g-ho)<=1e-5&&Math.abs(u-Je)<=1e-5&&Math.abs(k-et)<=1e-5)return;Ce=m?k:Ce+(k-Ce)*(1-Math.exp(-11*J)),Math.abs(k-Ce)<.002&&(Ce=k);const Le=Nt(r,g,u);on(Le);const R=m?1:h,At=m?1:_,no=c.lerp(.92,1,R),Xt=c.lerp(.94,1,R),Qt=c.lerp(.92,1,At),uo=c.lerp(.95,1,At),Vo=c.lerp(.55,1,At);v.rotation.y=v.parent===s?p:0,be.scale.setScalar(r*no),at.scale.setScalar(no);const ao=1-Xt,Yt=os*ao,Ot=Pa*ao,Pt=yn*ao;vo.position.set(Yt,Ot,Pt),vo.scale.setScalar(Xt),Fo.position.set(Yt,Ot,Pt),Fo.scale.setScalar(Xt);const so=(r-to)/(We-to),xo=c.lerp(.62,.38,so);if(m)me=0,G=W;else if(!Number.isFinite(G))me=W*xo%1e3,G=W;else{const Ut=W-G;G=W,Ut>0?me=(me+Math.min(Ut,2)*xo)%1e3:Ut<-.5&&(me=W*xo%1e3)}ae(r,me,m);const Jt=Math.max(.12,Le-yn),Do=c.clamp((to-yn)/Jt,.24,.9),F=c.clamp((r-yn)/Jt,.28,.94),$=.62*L,ce=_,ze=.64*L,mt=m?0:W;ie.uniforms.uTime.value=mt,ie.uniforms.uPulsePhase.value=m?0:me,ie.uniforms.uStandoffM.value=r,ie.uniforms.uCamRangeM.value=Jt,ie.uniforms.uSafePlaneT.value=Do,ie.uniforms.uStandoffPlaneT.value=F,ie.uniforms.uReducedMotion.value=O,ie.uniforms.uFireActive.value=Ce,ie.uniforms.uModeOpacity.value.set($,ce,ze),N.rotation.y=p,N.scale.set(Qt,1,Qt);const se=1-uo;y.position.set(0,ga*se,Ho*se),y.scale.setScalar(uo);const Qe=m?.5:.5+.5*Math.sin(W*1.65),ot=(.21+Qe*.04)*L,Ao=(.19+Qe*.03)*_,mo=(.58+Ce*.16)*_;_e.uniforms.uFireActive.value=Ce,_e.uniforms.uChannelOpacity.value.set(ot,Ao,mo),a.copy(xe).lerp(f,Ce*.88),Rn.color.copy(a);let Io=0;if(m)$n(Ct,Uo,B,.5,tn),So.position.copy(tn),Io=(.54+Ce*.16)*_,Q=r,It=p,ho=g,Je=u,et=k,ht=!0;else{ht=!1;const Ut=(W*.3%1+1)%1,Ms=Ut<.5?2*Ut*Ut:1-Math.pow(-2*Ut+2,2)/2;$n(Ct,Uo,B,Ms,tn),So.position.copy(tn),Io=(.18+Math.sin(Ut*Math.PI)*(.48+Ce*.16))*_}Rn.opacity=Io,So.scale.setScalar(Vo);const Jn=$>po,Nn=ot>po,Me=ot>po&&Bt>0,eo=ze>po,ea=ot>po,ta=ce>po,Gn=Ao>po,oa=mo>po,On=mo*.34>po,ka=mo>po,Ba=Io>po;be.visible=Jn,ke.visible=Nn,at.visible=Me,vo.visible=eo,Fo.visible=ea,ft.visible=ta,cn.visible=Gn,yo.visible=oa;for(let Ut=0;Ut<en.length;Ut++)en[Ut].line.visible=On;fn.visible=ka,So.visible=Ba,Oe=Jn||Nn||Me,wt=eo||ea,gt=ta||Gn,Se=oa||On||ka||Ba,Fe(Oe||wt||gt||Se)},dispose:()=>{if(!K){K=!0,S=!1,he=!1,rt=0,Ne=0,vt=!1,Et=!0,Oe=!1,wt=!1,gt=!1,Se=!1,Bt=0,me=0,G=Number.NaN,Ue=Number.NaN,i=Number.NaN,z=Number.NaN,De=!1,ht=!1,s.visible=!1,Ke&&(typeof Ke.removeEventListener=="function"?Ke.removeEventListener("change",Ft):typeof Ke.removeListener=="function"&&Ke.removeListener(Ft),Ke=null),xe=null,f=null,a=null,lo=null,qt=null,Pe=null,ne=null,Tt=null,Ae=null,ee=null,Ee=null,_t=null,bt=null,be&&be.clear(),v.removeFromParent(),N.removeFromParent(),E.removeFromParent(),y.removeFromParent(),s.removeFromParent(),v.clear(),N.clear(),E.clear(),y.clear(),s.clear();for(const t of o)t.dispose();for(const t of n)t.dispose();o.length=0,n.length=0,en.length=0}}}}const er=Object.freeze(Object.defineProperty({__proto__:null,createSensorOverlay:ji},Symbol.toStringTag,{value:"Module"}));export{Ji as e,er as s};
