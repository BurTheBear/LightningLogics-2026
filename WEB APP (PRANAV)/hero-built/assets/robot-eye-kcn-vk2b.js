import{P as Vn,W as Sa,a2 as Ca,a1 as Ta,u as zt,al as mn,ak as qn,ar as zn,h as Kn,S as fa,e as ae,as as ma,c as jn,V as Ue,M as Qn,a0 as Zn,a3 as hn,a4 as Jn,at as Oa}from"./three-core-C9FGKQpY.js";const Ga=482,ze=384,ke=216,dn=512,pn=288,vn=256,xn=144,Mn=960,$n=80,yn=308,rt=308,eo=50,to=48,ao=46,gn=ke-24,bn=.35,no=1500,wn=.85,Ia=68,oo=.1115,lo=.068,Rn=Math.PI*.97,so=.032,ro=.245,je=[[0,22],[24,24],[64,27],[76,54],[105,64],[118,74],[125,90],[136,96],[160,180],[192,448],[212,465],[255,Ga]];function Pn(f){const a=Math.min(255,Math.max(0,f));for(let t=0;t<je.length-1;t++){const[s,p]=je[t],[m,F]=je[t+1];if(a>=s&&a<=m){const S=m>s?(a-s)/(m-s):0;return p+(F-p)*S}}return je[je.length-1][1]}function Va(f){const a=je[0],t=je[je.length-1];if(f<=a[1])return a[0];if(f>=t[1])return t[0];for(let s=0;s<je.length-1;s++){const[p,m]=je[s],[F,S]=je[s+1];if(f>=m&&f<=S){const N=S>m?(f-m)/(S-m):0;return p+(F-p)*N}}return t[0]}function Xa(f){const a=Math.max(0,Number.isFinite(f)?f:0);if(a>=wn)return Ga;if(a<=0)return Ia;const t=a/wn;return Ia+(Ga-Ia)*Math.pow(t,.75)}const qa=95,io=Va(qa),Sn=27,Cn=26.6;function za(f){const a=new Uint8Array(768),t=f.length;if(t===0)return a;if(t===1){for(let m=0;m<256;m++){const F=m*3;a[F]=f[0][1],a[F+1]=f[0][2],a[F+2]=f[0][3]}return a}const s=new Float64Array(t-1);for(let m=0;m<t-1;m++)s[m]=Math.max(1e-6,f[m+1][0]-f[m][0]);const p=[new Float64Array(t),new Float64Array(t),new Float64Array(t)];for(let m=0;m<3;m++){const F=m+1,S=new Float64Array(t-1);for(let h=0;h<t-1;h++)S[h]=(f[h+1][F]-f[h][F])/s[h];const N=p[m];N[0]=S[0],N[t-1]=S[t-2];for(let h=1;h<t-1;h++){const L=S[h-1],G=S[h];if(L*G<=0)N[h]=0;else{const Fe=2*s[h]+s[h-1],T=s[h]+2*s[h-1];N[h]=(Fe+T)/(Fe/L+T/G)}}if(t>=3){const h=S[0],L=S[1];if(h===0)N[0]=0;else{let T=((2*s[0]+s[1])*h-s[0]*L)/(s[0]+s[1]);Math.sign(T)!==Math.sign(h)?T=0:Math.abs(T)>3*Math.abs(h)&&(T=3*h),N[0]=T}const G=S[t-2],Fe=S[t-3];if(G===0)N[t-1]=0;else{let T=((2*s[t-2]+s[t-3])*G-s[t-2]*Fe)/(s[t-2]+s[t-3]);Math.sign(T)!==Math.sign(G)?T=0:Math.abs(T)>3*Math.abs(G)&&(T=3*G),N[t-1]=T}}}for(let m=0;m<256;m++){const F=m/255;let S=t-2;for(let B=0;B<t-1;B++)if(F<=f[B+1][0]){S=B;break}const N=s[S],h=Math.min(1,Math.max(0,(F-f[S][0])/N)),L=h*h,G=L*h,Fe=2*G-3*L+1,T=G-2*L+h,xe=-2*G+3*L,re=G-L,Le=m*3;for(let B=0;B<3;B++){const Oe=B+1,Me=f[S][Oe],ie=f[S+1][Oe],be=Fe*Me+T*N*p[B][S]+xe*ie+re*N*p[B][S+1];a[Le+B]=Math.min(255,Math.max(0,Math.round(be)))}}return a}const Ka=za([[0,2,3,14],[.13,12,8,56],[.25,36,10,104],[.43,106,17,136],[.53,184,30,112],[.63,232,66,38],[.72,248,116,18],[.83,255,196,46],[.93,255,240,150],[1,255,254,248]]),ja=za([[0,0,0,0],[.14,18,20,25],[.25,44,48,55],[.43,102,106,113],[.53,138,142,148],[.63,174,177,182],[.72,200,202,206],[.83,228,230,233],[.94,246,247,249],[1,255,255,255]]),Qa=za([[0,3,8,26],[.14,8,30,84],[.25,14,64,134],[.43,28,152,212],[.53,78,208,242],[.625,218,246,255],[.72,254,232,142],[.83,255,176,42],[.92,248,88,26],[1,228,24,48]]),qt={color:new Ue(1,.985,.92),outlineColor:new Ue(.18,.02,.04),weights:new ae(.66,.44),thresholdColor:new Ue(1,.84,.58),thresholdWeights:new ae(.52,.3)},co={color:new Ue(1,.416,.102),outlineColor:new Ue(.14,.04,.01),weights:new ae(.86,.36),thresholdColor:new Ue(1,.66,.36),thresholdWeights:new ae(.56,.28)},uo={color:new Ue(1,.99,.97),outlineColor:new Ue(.06,.08,.22),weights:new ae(.76,.5),thresholdColor:new Ue(1,.85,.46),thresholdWeights:new ae(.56,.36)};function kn(f){return f==="white_hot"?co:f==="arctic"?uo:qt}function Ke(f,a,t){const s=Math.min(1,Math.max(0,(t-f)/(a-f)));return s*s*(3-2*s)}function Tn(f,a,t,s,p){const m=kn(p),F=m.color.x*255,S=m.color.y*255,N=m.color.z*255,h=m.outlineColor.x*255,L=m.outlineColor.y*255,G=m.outlineColor.z*255,Fe=m.weights.x,T=m.weights.y,xe=m.thresholdColor.x*255,re=m.thresholdColor.y*255,Le=m.thresholdColor.z*255,B=m.thresholdWeights.x,Oe=m.thresholdWeights.y,Me=1/255,ie=t-1,be=s-1;for(let he=0;he<s;he++){const we=he>0?he-1:0,ce=he<be?he+1:be,de=he*t,O=we*t,fe=ce*t;for(let Y=0;Y<t;Y++){const Rt=de+Y,Re=a[Rt];if(Re<154)continue;const Z=Re*Me,_e=Y>0?Y-1:0,_=Y<ie?Y+1:ie,Ae=a[de+_e]*Me,Tt=a[de+_]*Me,Qe=a[O+Y]*Me,Kt=a[fe+Y]*Me,Xe=a[O+_e]*Me,it=a[O+_]*Me,jt=a[fe+_e]*Me,da=a[fe+_]*Me,ka=it+2*Tt+da-(Xe+2*Ae+jt),Ha=jt+2*Kt+da-(Xe+2*Qe+it),Qt=Math.hypot(ka,Ha)*.125,Zt=Ke(.0035,.014,Qt)*Ke(.606,.62,Z),It=Ke(.004,.016,Qt)*Ke(.66,.71,Z);if(Zt<=.001&&It<=.001)continue;const ue=1/Math.max(Qt,.008),Ee=Math.abs(Z-.6275)*ue,ct=Math.abs(Z-.721)*ue,Jt=Math.abs(Z-.831)*ue,Yt=Math.abs(Z-.956)*ue,Bt=Math.min(ct,Jt,Yt);if(Ee>=1.36&&Bt>=1.48)continue;const Pt=1-Ke(.18,.78,Ee),pe=(1-Ke(.62,1.36,Ee))*(1-Pt)*Zt*Oe,ne=Pt*Zt*B,Ze=1-Ke(.22,.85,ct),Ot=1-Ke(.24,.9,Jt),We=1-Ke(.2,.82,Yt),Je=Math.min(1,Math.max(Ze*.74,Ot*.94,We*.88)),$e=(1-Ke(.68,1.48,Bt))*(1-Je)*It*T,et=Je*It*Fe;if(pe<=.001&&ne<=.001&&$e<=.001&&et<=.001)continue;const Ne=f[Rt];let Q=He?Ne&255:Ne>>>24&255,q=He?Ne>>>8&255:Ne>>>16&255,J=He?Ne>>>16&255:Ne>>>8&255;pe>.001&&(Q=Q+(h-Q)*pe,q=q+(L-q)*pe,J=J+(G-J)*pe),ne>.001&&(Q=Q+(xe-Q)*ne,q=q+(re-q)*ne,J=J+(Le-J)*ne),$e>.001&&(Q=Q+(h-Q)*$e,q=q+(L-q)*$e,J=J+(G-J)*$e),et>.001&&(Q=Q+(F-Q)*et,q=q+(S-q)*et,J=J+(N-J)*et);const $t=Q<0?0:Q>255?255:Q+.5|0,ea=q<0?0:q>255?255:q+.5|0,kt=J<0?0:J>255?255:J+.5|0;f[Rt]=He?(255<<24|kt<<16|ea<<8|$t)>>>0:($t<<24|ea<<16|kt<<8|255)>>>0}}}const He=(()=>{const f=new ArrayBuffer(4);return new Uint32Array(f)[0]=168496141,new Uint8Array(f)[0]===13})();function Za(f){const a=new Uint32Array(256);for(let t=0;t<256;t++){const s=t*3,p=f[s],m=f[s+1],F=f[s+2];a[t]=He?(255<<24|F<<16|m<<8|p)>>>0:(p<<24|m<<16|F<<8|255)>>>0}return a}const fo=Za(Ka),mo=Za(ja),ho=Za(Qa);function In(f,a,t,s,p){const m=po(p),F=Hn(p),S=2/t,N=2/s,h=1/255;for(let L=0;L<s;L++){const G=(L+.5)*N-1,Fe=G*G,T=L*t;for(let xe=0;xe<t;xe++){const re=T+xe,Le=a[re],B=Le<=0?0:Le>=255?255:Le+.5|0;if(B>=159){f[re]=m[B];continue}const Oe=(xe+.5)*S-1,ie=1/(1+.042*(Oe*Oe+Fe)),he=1-(1-ie*ie)*(1-Ke(.26,.62,B*h));if(he>=.996)f[re]=m[B];else{const we=B*3,ce=F[we]*he+.5|0,de=F[we+1]*he+.5|0,O=F[we+2]*he+.5|0;f[re]=He?(255<<24|O<<16|de<<8|ce)>>>0:(ce<<24|de<<16|O<<8|255)>>>0}}}}function Hn(f){return f==="white_hot"?ja:f==="arctic"?Qa:Ka}function po(f){return f==="white_hot"?mo:f==="arctic"?ho:fo}function Na(f){const a=new Uint8Array(1024);for(let s=0;s<256;s++){const p=s*3,m=s*4;a[m]=f[p],a[m+1]=f[p+1],a[m+2]=f[p+2],a[m+3]=255}const t=new Zn(a,256,1,Ta,Ca);return t.minFilter=zt,t.magFilter=zt,t.wrapS=hn,t.wrapT=hn,t.generateMipmaps=!1,t.colorSpace=Jn,t.needsUpdate=!0,t}const ha=`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`,vo=`
  precision highp float;

  uniform sampler2D uSceneTex;
  uniform vec2 uResolution;
  uniform vec2 uInvResolution;
  uniform int uMode; // 0 = ambient, 1 = fire, 2 = steam, 3 = extinguished
  uniform float uFireGain;
  uniform vec2 uFireCenter;
  uniform vec2 uFireInvRadius;
  uniform vec2 uPanWallCenter;
  uniform float uPanWallInvRx;
  uniform float uPanWallInvRyUp;
  uniform float uPanWallInvRyDown;
  uniform float uPanWallMinY;
  uniform float uPanWallMaxY;
  uniform vec2 uSteamCenter;
  uniform vec2 uSteamInvRadius;
  uniform float uSteamPhase;
  uniform vec2 uExtCenter;
  uniform vec2 uExtInvRadius;
  uniform float uExtBaseHeat;
  uniform float uExtHeatSpan;

  varying vec2 vUv;

  float hermite(float t) {
    float c = clamp(t, 0.0, 1.0);
    return c * c * (3.0 - 2.0 * c);
  }

  void main() {
    vec2 pixPos = vUv * uResolution;
    vec2 sceneUv = vec2(vUv.x, 1.0 - vUv.y);
    // Accurate <0.5% error polynomial-sqrt sRGB transfer (zero pow() ops for fast FXC linking)
    vec3 sq = sqrt(clamp(textureLod(uSceneTex, sceneUv, 0.0).rgb * 1.06, 0.0, 1.0));
    vec3 srgb = clamp(sq * (1.138 - 0.138 * sq), 0.0, 1.0);
    float luma01 = dot(srgb, vec3(0.299, 0.587, 0.114));

    // Cap ambient surfaces to cool deep FLIR baseline (24..63.2 = 24-27 C).
    // Pure luminance micro-contrast keeps orange ceramic decoys strictly cool ambient.
    float ambCurve = mix(luma01, sqrt(max(luma01, 0.0)), 0.16);
    float ambientHeat = 24.0 + ambCurve * 39.2;
    float heat = ambientHeat;
    float isHotFlame = 0.0;
    float rawFireCoreHeat = 0.0;

    if (uMode == 1) {
      vec2 fd = (pixPos - uFireCenter) * uFireInvRadius;
      float r2 = dot(fd, fd);

      // Radiometric IR bloom corona around the 482 C skillet fire core
      vec2 bloomVec = vec2(fd.x * 0.94, (fd.y + 0.08) * mix(1.08, 0.86, step(fd.y, 0.0)));
      float bloomR2 = min(dot(bloomVec, bloomVec), 2.0);
      float bloomEnv =
        (1.0 / (1.0 + 3.2 * bloomR2 + 3.8 * bloomR2 * bloomR2)) *
        (1.0 - hermite((bloomR2 - 0.62) * 1.22)) *
        (0.95 + 0.05 * sin(fd.x * 4.5 + fd.y * 3.8 + uSteamPhase * 1.45));
      float coronaTarget = 112.0 + 78.0 / (1.0 + 1.85 * bloomR2);
      heat = max(heat, ambientHeat + (coronaTarget - ambientHeat) * bloomEnv * uFireGain);

      // Direct flame chroma heat (division-free normalized ramps)
      float rb = srgb.r - srgb.b;
      float w =
        hermite((rb - 0.094) * 7.09) *
        clamp((rb - 0.18 * srgb.r) * 7.5, 0.0, 1.0) *
        clamp((srgb.r - 0.82 * srgb.g) * 9.0, 0.0, 1.0) *
        step(r2, 1.0);
      float fireRamp = clamp(
        max(
          clamp((rb - 0.094) * 1.38, 0.0, 1.0) * 0.42 +
            clamp((luma01 - 0.176) * 1.34, 0.0, 1.0) * 0.68,
          max(0.0, (luma01 - 0.627) * 3.64)
        ),
        0.0,
        1.0
      );
      float flameFactor = w * (1.0 - hermite((r2 - 0.58) * 2.38)) * uFireGain;
      float flameHeat = ambientHeat + (120.0 + fireRamp * 135.0 - ambientHeat) * flameFactor;
      heat = max(heat, flameHeat);
      rawFireCoreHeat = flameHeat * step(0.002, w);
      // C1-smooth hot-flame preservation mask whose 0.5 contour matches (flameFactor >= 0.22 && luma01 >= 0.333)
      // identically for BBOX segmentation while preventing 1px stair-stepping in diffused thermal isotherms.
      isHotFlame = min(
        hermite((flameFactor - 0.14) * 6.25),
        hermite((luma01 - 0.25) * 6.0)
      );

      // Branchless clipped-white flame core continuity via opposite diagonal halo probes
      vec2 probeOff = vec2(3.0 * uInvResolution.x, 2.0 * uInvResolution.y);
      vec3 sA = sqrt(clamp(textureLod(uSceneTex, clamp(sceneUv - probeOff, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0));
      vec3 sB = sqrt(clamp(textureLod(uSceneTex, clamp(sceneUv + probeOff, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0));
      float haloChroma =
        clamp(((sA.r - sA.b) - 0.094) * 7.08, 0.0, 1.0) * clamp((sA.r - 0.82 * sA.g) * 9.0, 0.0, 1.0) +
        clamp(((sB.r - sB.b) - 0.094) * 7.08, 0.0, 1.0) * clamp((sB.r - 0.82 * sB.g) * 9.0, 0.0, 1.0);
      float coreConf =
        hermite((luma01 - 0.725) * 9.1) *
        (1.0 - hermite((r2 - 0.48) * 2.94)) *
        step(srgb.b - 0.008, srgb.r) *
        max(
          hermite((haloChroma - 0.14) * 1.6),
          hermite((luma01 - 0.86) * 20.0) *
            hermite((srgb.r - 0.89) * 20.0) *
            hermite((srgb.g - 0.84) * 20.0) *
            (1.0 - hermite((r2 - 0.44) * 8.33))
        );
      float coreHeat =
        ambientHeat +
        (236.0 + clamp((luma01 - 0.725) * 3.64, 0.0, 1.0) * 19.0 - ambientHeat) *
          coreConf *
          uFireGain;
      heat = max(heat, coreHeat);
      rawFireCoreHeat = max(rawFireCoreHeat, coreHeat * step(0.001, coreConf));
      isHotFlame = max(isHotFlame, hermite((coreConf * uFireGain - 0.12) * 6.25));

      // Stainless skillet-wall thermal conduction (C1-smooth radial gradient + grate spill halo)
      float inPanY = step(uPanWallMinY, pixPos.y) * step(pixPos.y, uPanWallMaxY);
      float pdy =
        (pixPos.y - uPanWallCenter.y) *
        mix(uPanWallInvRyDown, uPanWallInvRyUp, step(pixPos.y, uPanWallCenter.y));
      float pdy2 = pdy * pdy;
      float clampedPdy2 = min(1.0, pdy2);
      float taperScale = mix(1.0, 1.0 / max(0.72, 1.0 - 0.18 * clampedPdy2), step(0.0, pdy));
      float pdx = (pixPos.x - uPanWallCenter.x) * uPanWallInvRx * taperScale;
      float pr2 = pdx * pdx + pdy2;
      float inPan = inPanY * step(pdy2, 1.24) * step(pr2, 1.24);
      float r1 = max(0.0, 1.0 - pr2);
      float radialCore = mix(r1, sqrt(r1), 0.56);
      float outerFade = 1.0 - hermite((pr2 - 0.04) * 1.0417);
      float gainScale = 0.35 + 0.65 * uFireGain;
      float targetWallHeat =
        108.0 +
        72.0 * (0.44 * radialCore + 0.56 / (1.0 + 2.4 * clampedPdy2)) * (0.80 + 0.20 * luma01);
      float blendedWall = ambientHeat + (targetWallHeat - ambientHeat) * outerFade * gainScale;
      float spillEnv = (1.0 - hermite((pr2 - 0.72) * 1.923)) * (1.0 - outerFade * 0.5);
      float spillHeat = ambientHeat + (104.0 - ambientHeat) * spillEnv * 0.55 * gainScale;
      heat = max(heat, mix(heat, max(blendedWall, spillHeat), inPan));
    } else if (uMode == 2) {
      // 95 C billowing steam plume (rising convective lobes + boiling pot mouth warmth)
      vec2 sd = (pixPos - uSteamCenter) * uSteamInvRadius;
      float riseT = clamp(0.5 - sd.y * 0.5, 0.0, 1.0);
      vec2 warpedSd = vec2(
        (sd.x - 0.16 * riseT * sin(sd.y * 4.6 + uSteamPhase * 1.2)) / mix(0.84, 1.18, riseT),
        sd.y
      );
      float sr2 = dot(warpedSd, warpedSd);
      float plumeEnv = (1.0 - hermite(sr2 - 0.06)) * step(sr2, 1.06);
      float wisp =
        0.90 +
        0.10 *
          sin(warpedSd.x * 5.4 + warpedSd.y * 4.8 + uSteamPhase * 1.25) *
          cos(warpedSd.y * 5.8 - warpedSd.x * 2.8 + uSteamPhase * 0.95);
      float steamStrength = min(
        1.0,
        plumeEnv *
          (0.76 + 0.24 * clamp((luma01 - 0.176) * 1.31, 0.0, 1.0)) *
          wisp *
          clamp(0.82 + sd.y * 0.24, 0.52, 1.04) *
          1.44
      );
      float steamBlend = min(1.0, plumeEnv * 1.55) * step(0.02, steamStrength);
      heat = max(heat, ambientHeat + (92.0 + 44.0 * steamStrength - ambientHeat) * steamBlend);

      // Boiling-cookware rim warmth anchored beneath the rising 95 C steam column
      float inPanY = step(uPanWallMinY, pixPos.y) * step(pixPos.y, uPanWallMaxY);
      float pdy =
        (pixPos.y - uPanWallCenter.y) *
        mix(uPanWallInvRyDown, uPanWallInvRyUp, step(pixPos.y, uPanWallCenter.y));
      float pdy2 = pdy * pdy;
      float pdx = (pixPos.x - uPanWallCenter.x) * uPanWallInvRx;
      float pr2 = pdx * pdx + pdy2;
      float potFade =
        (1.0 - hermite(pr2 - 0.08)) * inPanY * step(pdy2, 1.08) * step(pr2, 1.08);
      float rimHeat = 96.0 + 26.0 / (1.0 + 2.6 * min(1.0, pdy2));
      heat = max(heat, ambientHeat + (rimHeat - ambientHeat) * potFade * 0.85);
    } else if (uMode == 3) {
      // Post-smother cooling heat-soak footprint beneath the 14x14" fiberglass blanket (~156 C -> 68 C)
      vec2 ed = (pixPos - uExtCenter) * uExtInvRadius;
      float er2 = dot(ed, ed);
      float blanketEnv = (1.0 - hermite((er2 - 0.05) * 1.0526)) * step(er2, 1.0);
      float coreR2 = ed.x * ed.x * 1.9 + ed.y * ed.y * 1.72;
      float rimDelta = sqrt(max(0.0001, coreR2)) - 0.68;
      float residualLevel = min(
        1.0,
        (0.28 + 0.72 * (1.0 - hermite(coreR2)) + 0.16 / (1.0 + 11.0 * rimDelta * rimDelta)) *
          (0.94 + 0.06 * cos(ed.x * 4.2 + ed.y * 1.9)) *
          (0.94 + 0.06 * luma01)
      );
      float targetResidualHeat = uExtBaseHeat + uExtHeatSpan * residualLevel;
      heat = max(heat, ambientHeat + (targetResidualHeat - ambientHeat) * blanketEnv);
    }

    gl_FragColor = vec4(
      clamp(heat * (1.0 / 255.0), 0.0, 1.0),
      isHotFlame,
      clamp(rawFireCoreHeat * (1.0 / 255.0), 0.0, 1.0),
      1.0
    );
  }
`,xo=`
  precision highp float;

  uniform sampler2D uSource;
  uniform vec2 uStep;
  uniform vec4 uBlurBounds; // (minU, minV, maxU, maxV)
  uniform float uCorePreserve;

  varying vec2 vUv;

  void main() {
    vec4 center = textureLod(uSource, vUv, 0.0);
    if (
      vUv.x < uBlurBounds.x ||
      vUv.x > uBlurBounds.z ||
      vUv.y < uBlurBounds.y ||
      vUv.y > uBlurBounds.w
    ) {
      gl_FragColor = center;
      return;
    }

    vec2 tapOffset = uStep * 1.2;
    float tNeg = textureLod(uSource, clamp(vUv - tapOffset, vec2(0.0), vec2(1.0)), 0.0).r;
    float tPos = textureLod(uSource, clamp(vUv + tapOffset, vec2(0.0), vec2(1.0)), 0.0).r;

    float diffused = center.r * 0.375 + (tNeg + tPos) * 0.3125;
    float preserved = mix(diffused, max(diffused, center.b), uCorePreserve * center.g);
    gl_FragColor = vec4(preserved, center.g, center.b, 1.0);
  }
`,Mo=`
  precision highp float;

  uniform sampler2D uSceneTex;
  uniform sampler2D uHeatMap;
  uniform vec2 uInvResolution;

  varying vec2 vUv;

  vec3 linearToSrgb(vec3 c) {
    vec3 lin = clamp(c * 1.06, 0.0, 1.0);
    vec3 s1 = sqrt(lin);
    vec3 s2 = sqrt(s1);
    vec3 s3 = sqrt(s2);
    vec3 high = clamp(0.585122381 * s1 + 0.783140355 * s2 - 0.368262736 * s3, 0.0, 1.0);
    return clamp(mix(high, 12.92 * lin, step(lin, vec3(0.0031308))), 0.0, 1.0);
  }

  float sampleOpticalLuma(vec2 uv) {
    vec3 c = clamp(textureLod(uSceneTex, clamp(uv, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0);
    return sqrt(dot(c, vec3(0.299, 0.587, 0.114)));
  }

  void main() {
    vec2 sceneUv = vec2(vUv.x, 1.0 - vUv.y);
    vec2 n = vUv * 2.0 - 1.0;
    float r2 = dot(n, n);

    // Optical-axis-preserving wide-angle M12 micro lateral dispersion (strictly 0 at center, <= 0.45 px at corners)
    vec2 caShift = vec2(n.x, -n.y) * (0.0014 * r2);
    vec3 centerLin = textureLod(uSceneTex, sceneUv, 0.0).rgb;
    float rCh = textureLod(uSceneTex, clamp(sceneUv + caShift, vec2(0.0), vec2(1.0)), 0.0).r;
    float bCh = textureLod(uSceneTex, clamp(sceneUv - caShift, vec2(0.0), vec2(1.0)), 0.0).b;
    vec3 srgb = linearToSrgb(vec3(rCh, centerLin.g, bCh));

    // Crisp 4-tap optical micro-clarity on brushed steel, skillet rim, and fiberglass weave
    float cL = dot(srgb, vec3(0.299, 0.587, 0.114));
    float avgL = 0.25 * (
      sampleOpticalLuma(sceneUv + vec2(-uInvResolution.x, 0.0)) +
      sampleOpticalLuma(sceneUv + vec2( uInvResolution.x, 0.0)) +
      sampleOpticalLuma(sceneUv + vec2(0.0, -uInvResolution.y)) +
      sampleOpticalLuma(sceneUv + vec2(0.0,  uInvResolution.y))
    );
    float microSharp = clamp((cL - avgL) * 0.12, -0.032, 0.032);
    srgb = clamp(srgb + vec3(microSharp), 0.0, 1.0);

    // Smooth physical wide-angle M12 cos^4 natural light falloff micro-vignette (zero clamp kink)
    float cos2 = 1.0 / (1.0 + 0.062 * r2);
    float vig = cos2 * cos2;
    float heat = textureLod(uHeatMap, vUv, 0.0).r;
    gl_FragColor = vec4(srgb * vig, heat);
  }
`,yo=`
  precision highp float;

  uniform sampler2D uSceneTex;
  uniform sampler2D uHeatMap;
  uniform sampler2D uPaletteLut;
  uniform vec2 uInvResolution;
  uniform vec3 uIsothermColor;
  uniform vec3 uIsothermOutlineColor;
  uniform vec2 uIsothermWeights;
  uniform vec3 uThresholdColor;
  uniform vec2 uThresholdWeights;
  uniform float uNoisePhase;

  varying vec2 vUv;

  float sampleSceneLuma(vec2 uv) {
    vec3 s = sqrt(clamp(textureLod(uSceneTex, clamp(uv, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0));
    return dot(s, vec3(0.299, 0.587, 0.114));
  }

  void main() {
    float heat = textureLod(uHeatMap, vUv, 0.0).r;

    // Subtle FLIR MSX structural edge contrast on ambient counter, decoy plate, skillet rim & blanket weave.
    // Smoothly attenuated below the 180 C isotherm zone (>= 0.60) so 180 C / 482 C radiometry & contours stay pure.
    vec2 sceneUv = vec2(vUv.x, 1.0 - vUv.y);
    float cL = sampleSceneLuma(sceneUv);
    float avgL = 0.25 * (
      sampleSceneLuma(sceneUv + vec2(-uInvResolution.x, 0.0)) +
      sampleSceneLuma(sceneUv + vec2( uInvResolution.x, 0.0)) +
      sampleSceneLuma(sceneUv + vec2(0.0, -uInvResolution.y)) +
      sampleSceneLuma(sceneUv + vec2(0.0,  uInvResolution.y))
    );
    float msxMask = 1.0 - smoothstep(0.46, 0.60, heat);
    float msxRelief = clamp((cL - avgL) * 0.16, -0.028, 0.028) * msxMask;

    // Ultra-smooth LWIR VOx micro-bolometer thermal noise floor (~50 mK NETD) + sub-LSB IGN dither:
    // removes 8-bit quantization banding and adds whisper-fine Lepton/Boson readout texture in cool
    // regions while preserving bit-exact cold floor (0), 482 C peak (1), smooth isotherm zone, and pure alpha radiometry.
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    float temporalIgn = fract(
      52.9829189 *
        fract(
          dot(
            gl_FragCoord.xy + vec2(uNoisePhase * 17.0, uNoisePhase * 31.0),
            vec2(0.06711056, 0.00583715)
          )
        )
    ) - 0.5;
    float colFpn = fract(52.9829189 * fract(gl_FragCoord.x * 0.06711056 + 0.137)) - 0.5;
    float edgeGuard = smoothstep(0.0, 0.02, heat) * (1.0 - smoothstep(0.98, 1.0, heat));
    float coolMask = 1.0 - smoothstep(0.30, 0.65, heat);
    float noiseFloor = (ign * 0.42 + (temporalIgn * 0.36 + colFpn * 0.14) * coolMask) * (1.0 / 255.0) * edgeGuard;
    float ditheredHeat = clamp(heat + noiseFloor, 0.0, 1.0);
    float lutU = (ditheredHeat * 255.0 + 0.5) * (1.0 / 256.0);
    vec3 color = textureLod(uPaletteLut, vec2(lutU, 0.5), 0.0).rgb;
    color = clamp(color + vec3(msxRelief), 0.0, 1.0);

    // Isotropic 3x3 Sobel gradient-normalized radiometric isotherm contours:
    // - 180 C thermal alert threshold band (0.6275 = 160/255), gated at 0.606..0.620 so
    //   decoy (27 C = 0.25), post-smother cooling blanket (68..156 C = 0.43..0.60), and
    //   boiling steam (95 C = 0.53) remain 100% pure with zero false contour rings.
    // - High-temp peak bands around 482 C: 380 C flashpoint (0.721), 465 C core (0.831), 478 C apex (0.956).
    // Uses explicit LOD-0 textureLod fetches exclusively (zero HLSL X3595 warnings).
    vec2 uvL = vec2(max(0.0, vUv.x - uInvResolution.x), vUv.y);
    vec2 uvR = vec2(min(1.0, vUv.x + uInvResolution.x), vUv.y);
    vec2 uvD = vec2(vUv.x, max(0.0, vUv.y - uInvResolution.y));
    vec2 uvU = vec2(vUv.x, min(1.0, vUv.y + uInvResolution.y));
    float hL  = textureLod(uHeatMap, uvL, 0.0).r;
    float hR  = textureLod(uHeatMap, uvR, 0.0).r;
    float hD  = textureLod(uHeatMap, uvD, 0.0).r;
    float hU  = textureLod(uHeatMap, uvU, 0.0).r;
    float hTL = textureLod(uHeatMap, vec2(uvL.x, uvU.y), 0.0).r;
    float hTR = textureLod(uHeatMap, vec2(uvR.x, uvU.y), 0.0).r;
    float hBL = textureLod(uHeatMap, vec2(uvL.x, uvD.y), 0.0).r;
    float hBR = textureLod(uHeatMap, vec2(uvR.x, uvD.y), 0.0).r;
    float gx = (hTR + 2.0 * hR + hBR) - (hTL + 2.0 * hL + hBL);
    float gy = (hBL + 2.0 * hD + hBR) - (hTL + 2.0 * hU + hTR);
    float gradMag = length(vec2(gx, gy)) * 0.125;
    float invGrad = 1.0 / max(gradMag, 0.008);

    // 180 C calibrated alert threshold contour band
    float threshGate = smoothstep(0.0035, 0.014, gradMag) * smoothstep(0.606, 0.620, heat);
    float d180 = abs(heat - 0.6275) * invGrad;
    float s180 = 1.0 - smoothstep(0.18, 0.78, d180);
    float c180 = (1.0 - smoothstep(0.62, 1.36, d180)) * (1.0 - s180);
    color = mix(color, uIsothermOutlineColor, c180 * threshGate * uThresholdWeights.y);
    color = mix(color, uThresholdColor, s180 * threshGate * uThresholdWeights.x);

    // High-temp peak contour bands framing the 482 C fire core
    float peakGate = smoothstep(0.004, 0.016, gradMag) * smoothstep(0.66, 0.71, heat);
    float d380 = abs(heat - 0.721) * invGrad;
    float d465 = abs(heat - 0.831) * invGrad;
    float d482 = abs(heat - 0.956) * invGrad;
    float s380 = 1.0 - smoothstep(0.22, 0.85, d380);
    float s465 = 1.0 - smoothstep(0.24, 0.90, d465);
    float s482 = 1.0 - smoothstep(0.20, 0.82, d482);
    float coreStroke = clamp(max(s380 * 0.74, max(s465 * 0.94, s482 * 0.88)), 0.0, 1.0);
    float dPeakMin = min(d380, min(d465, d482));
    float collarMask = (1.0 - smoothstep(0.68, 1.48, dPeakMin)) * (1.0 - coreStroke);

    color = mix(color, uIsothermOutlineColor, collarMask * peakGate * uIsothermWeights.y);
    color = mix(color, uIsothermColor, coreStroke * peakGate * uIsothermWeights.x);

    // Smooth wide-angle LWIR germanium-lens cos^4 micro-vignette on cool ambient periphery only
    // (100% transparent above 180 C alert band so calibrated fire & isotherm signatures never dim)
    vec2 n = vUv * 2.0 - 1.0;
    float r2 = dot(n, n);
    float lwirCos2 = 1.0 / (1.0 + 0.042 * r2);
    float lwirFalloff = 1.0 - lwirCos2 * lwirCos2;
    float ambientVig = 1.0 - lwirFalloff * (1.0 - smoothstep(0.26, 0.62, heat));
    gl_FragColor = vec4(color * ambientVig, heat);
  }
`,go=`
  precision highp float;

  uniform sampler2D uSceneTex;
  uniform sampler2D uHeatMap;
  uniform vec2 uResolution;
  uniform vec2 uInvResolution;
  uniform float uIsFireActive;
  uniform float uUseSharedHotMask;

  varying vec2 vUv;

  float sampleLuma255(vec2 uv) {
    vec3 c = clamp(textureLod(uSceneTex, clamp(uv, vec2(0.0), vec2(1.0)), 0.0).rgb * 1.06, 0.0, 1.0);
    return sqrt(dot(c, vec3(0.299, 0.587, 0.114))) * 255.0;
  }

  void main() {
    vec4 heatSample = textureLod(uHeatMap, vUv, 0.0);
    float heat = heatSample.r;
    vec2 pix = floor(vUv * uResolution);
    float isBorder = min(
      1.0,
      step(pix.x, 0.5) +
        step(uResolution.x - 1.5, pix.x) +
        step(pix.y, 0.5) +
        step(uResolution.y - 1.5, pix.y)
    );

    vec2 sceneUv = vec2(vUv.x, 1.0 - vUv.y);
    float dx = uInvResolution.x;
    float dy = uInvResolution.y;

    // Top row in canvas space corresponds to sceneUv.y + dy
    float tl = sampleLuma255(sceneUv + vec2(-dx, dy));
    float tc = sampleLuma255(sceneUv + vec2(0.0, dy));
    float tr = sampleLuma255(sceneUv + vec2(dx, dy));
    float ml = sampleLuma255(sceneUv + vec2(-dx, 0.0));
    vec3 centerSrgb = sqrt(clamp(textureLod(uSceneTex, sceneUv, 0.0).rgb * 1.06, 0.0, 1.0));
    float mc = dot(centerSrgb, vec3(76.7, 149.4, 28.9));
    float mr = sampleLuma255(sceneUv + vec2(dx, 0.0));
    float bl = sampleLuma255(sceneUv + vec2(-dx, -dy));
    float bc = sampleLuma255(sceneUv + vec2(0.0, -dy));
    float br = sampleLuma255(sceneUv + vec2(dx, -dy));

    float gx = -tl + tr - 2.0 * ml + 2.0 * mr - bl + br;
    float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    float mag = min(255.0, (abs(gx) + abs(gy)) * 0.75);

    float base = mc * 0.125;
    float fallbackHot =
      step(0.5, uIsFireActive) *
      step(180.0, centerSrgb.r * 255.0) *
      step(68.0, (centerSrgb.r - centerSrgb.b) * 255.0) *
      step(100.0, mc);
    // Smooth anti-aliased segmentation centered identically at 0.5 eliminates 1px stair-stepping
    float hotMask = mix(fallbackHot, smoothstep(0.36, 0.64, heatSample.g), step(0.5, uUseSharedHotMask));

    // Calibrated 180 C thermal-fusion perimeter rim when active fire is detected
    float hL = textureLod(uHeatMap, vec2(max(0.0, vUv.x - dx), vUv.y), 0.0).r;
    float hR = textureLod(uHeatMap, vec2(min(1.0, vUv.x + dx), vUv.y), 0.0).r;
    float hD = textureLod(uHeatMap, vec2(vUv.x, max(0.0, vUv.y - dy)), 0.0).r;
    float hU = textureLod(uHeatMap, vec2(vUv.x, min(1.0, vUv.y + dy)), 0.0).r;
    float hGrad = length(vec2(hR - hL, hU - hD)) * 0.5;
    float d180 = abs(heat - 0.6275) / max(hGrad, 0.008);
    float rim180 =
      step(0.5, uIsFireActive) *
      smoothstep(0.004, 0.015, hGrad) *
      smoothstep(0.606, 0.620, heat) *
      (1.0 - smoothstep(0.20, 0.85, d180)) *
      0.52;

    float hotEdge = mag * step(18.0, mag);
    vec3 hotRgb = vec3(
      min(255.0, 98.0 + hotEdge * 0.52 + base),
      min(255.0, 32.0 + hotEdge * 0.48),
      14.0 + hotEdge * 0.125
    );
    vec3 edgeRgb = vec3(
      min(255.0, base + mag * 0.25),
      min(255.0, 16.0 + mag * 0.91796875),
      min(255.0, 24.0 + mag)
    );
    vec3 coolRgb = vec3(6.0 + base * 0.5, 12.0 + base, 18.0 + base);
    vec3 nonHotRgb = mix(coolRgb, edgeRgb, step(22.0, mag));
    vec3 fusedRgb = mix(nonHotRgb, hotRgb, hotMask);
    // Quiet-industrial #FF6A1A calibrated 180 C thermal-fusion hairline
    fusedRgb = mix(fusedRgb, vec3(255.0, 106.0, 26.0), rim180);

    // Smooth wide-angle M12 cos^4 micro-vignette cohesive across all 3 Rover POV modes
    vec2 n = vUv * 2.0 - 1.0;
    float r2 = dot(n, n);
    float edgeCos2 = 1.0 / (1.0 + 0.048 * r2);
    float edgeFalloff = 1.0 - edgeCos2 * edgeCos2;
    float vig = 1.0 - edgeFalloff * (1.0 - hotMask * 0.88);
    vec3 outRgb = mix(fusedRgb * vig, vec3(6.0, 12.0, 18.0), isBorder);

    gl_FragColor = vec4(outRgb * (1.0 / 255.0), heat);
  }
`;function wo(){let f=typeof window<"u"&&window.innerWidth<=Mn,a=f?vn:dn,t=f?xn:pn,s=a/ze,p=t/ke,m=ze/a,F=ke/t,S=a*t,N=S*4;const h=new Vn(68,a/t,.012,25);h.name="RobotEye_PerspectiveCamera",h.userData.isRobotEye=!0,h.position.set(0,.018,.03),h.rotation.set(.01,Math.PI,0),h.updateProjectionMatrix();const L=new Sa(a,t,{minFilter:zt,magFilter:zt,format:Ta,type:Ca,depthBuffer:!0,stencilBuffer:!1,generateMipmaps:!1}),G={minFilter:zt,magFilter:zt,format:Ta,type:Ca,depthBuffer:!1,stencilBuffer:!1,generateMipmaps:!1},Fe={minFilter:mn,magFilter:mn,format:Ta,type:Ca,depthBuffer:!1,stencilBuffer:!1,generateMipmaps:!1},T=new Sa(a,t,G),xe=new Sa(a,t,G),re=new Sa(a,t,Fe),Le=Na(Ka),B=Na(ja),Oe=Na(Qa);function Me(e){return e==="white_hot"?B:e==="arctic"?Oe:Le}const ie=new qn,be=new zn(-1,1,1,-1,0,1),he=new Kn(2,2),we=new fa({vertexShader:ha,fragmentShader:vo,depthTest:!1,depthWrite:!1,toneMapped:!1,fog:!1,blending:ma,uniforms:{uSceneTex:{value:L.texture},uResolution:{value:new ae(a,t)},uInvResolution:{value:new ae(1/a,1/t)},uMode:{value:0},uFireGain:{value:0},uFireCenter:{value:new ae(0,0)},uFireInvRadius:{value:new ae(1,1)},uPanWallCenter:{value:new ae(0,0)},uPanWallInvRx:{value:1},uPanWallInvRyUp:{value:1},uPanWallInvRyDown:{value:1},uPanWallMinY:{value:0},uPanWallMaxY:{value:-1},uSteamCenter:{value:new ae(0,0)},uSteamInvRadius:{value:new ae(1,1)},uSteamPhase:{value:0},uExtCenter:{value:new ae(0,0)},uExtInvRadius:{value:new ae(1,1)},uExtBaseHeat:{value:72},uExtHeatSpan:{value:0}}}),ce=new fa({vertexShader:ha,fragmentShader:xo,depthTest:!1,depthWrite:!1,toneMapped:!1,fog:!1,blending:ma,uniforms:{uSource:{value:T.texture},uStep:{value:new ae(1/a,0)},uBlurBounds:{value:new jn(0,0,1,1)},uCorePreserve:{value:0}}}),de=new fa({vertexShader:ha,fragmentShader:Mo,depthTest:!1,depthWrite:!1,toneMapped:!1,fog:!1,blending:ma,uniforms:{uSceneTex:{value:L.texture},uHeatMap:{value:T.texture},uInvResolution:{value:new ae(1/a,1/t)}}}),O=new fa({vertexShader:ha,fragmentShader:yo,depthTest:!1,depthWrite:!1,toneMapped:!1,fog:!1,blending:ma,uniforms:{uSceneTex:{value:L.texture},uHeatMap:{value:T.texture},uPaletteLut:{value:Le},uInvResolution:{value:new ae(1/a,1/t)},uIsothermColor:{value:qt.color.clone()},uIsothermOutlineColor:{value:qt.outlineColor.clone()},uIsothermWeights:{value:qt.weights.clone()},uThresholdColor:{value:qt.thresholdColor.clone()},uThresholdWeights:{value:qt.thresholdWeights.clone()},uNoisePhase:{value:0}}}),fe=new fa({vertexShader:ha,fragmentShader:go,depthTest:!1,depthWrite:!1,toneMapped:!1,fog:!1,blending:ma,uniforms:{uSceneTex:{value:L.texture},uHeatMap:{value:T.texture},uResolution:{value:new ae(a,t)},uInvResolution:{value:new ae(1/a,1/t)},uIsFireActive:{value:0},uUseSharedHotMask:{value:0}}}),Y=new Qn(he,de);Y.frustumCulled=!1,ie.add(Y);let Rt=null,Re=null,Z=null,_e=null;const _=typeof document<"u"?(()=>{const e=document.createElement("canvas");e.width=a,e.height=t;const o=e.getContext("2d",{alpha:!1,willReadFrequently:!0})??e.getContext("2d",{willReadFrequently:!0});return o&&(o.fillStyle="#0b0e14",o.fillRect(0,0,a,t),Rt=e,Re=o),e})():null;let Ae=new Uint8Array(N),Tt=new Uint32Array(Ae.buffer,Ae.byteOffset,S),Qe=new Float32Array(S);function Kt(){Ae=new Uint8Array(N),Tt=new Uint32Array(Ae.buffer,Ae.byteOffset,S)}const Xe=new Ue,it=new Ue,jt=new Ue,da={x:0,y:0,w:0,h:0},ka={x:0,y:0,w:0,h:0},Ha={x:0,y:0,w:0,h:0},Qt={x:0,y:0,w:0,h:0},Zt={x:0,y:0},It={x:0,y:0},ue={x:0,y:0},Ee={x:0,y:0},ct={x:0,y:0},Jt=new Ue,Yt={tempC:0,heat:0};let Bt=null,Pt=null,V=!1,pe=!0,ne="ironbow",Ze="ironbow",Ot="rgb",We=-1/0,Je=null,St=null,$e=null,et=null,Ne=-1,Q=-1,q=null,J=-1,$t=null,ea=-1,kt=null,ta=!1,aa=null,na=-1,z=null,oa=0,Ht=!1,ut=24,Ut=!1,la=-1,pa=-1,ft=!1,Ct=!1,va=!1,De=!1,Ft=0,Xt=0,mt=0,tt=!1;const Ge={renderer:null,targetCanvas:null,filter:"rgb",sceneDirty:!1};let sa=0,at=!1,nt=!1;const W={isFireActive:!1,useSharedHotMask:!1,hasHotspot:!1,hasFire:!1,hasSteam:!1,hasExtinguished:!1,hasDecoy:!1,fireIntensity:0,extinguishedTargetHeat:0,thermalStateKey:-1,peakMinX:0,peakMaxX:0,peakMinY:0,peakMaxY:0,normMinX:0,normMaxX:0,normMinY:0,normMaxY:0,fallbackX:0,fallbackY:0,peakBand:2};let xa=!1,Nt=null,Ye=null;function Ja(){return{fireBox:{x:0,y:0,w:0,h:0},decoyBox:{x:0,y:0,w:0,h:0},steamBox:{x:0,y:0,w:0,h:0},panPoint:{x:0,y:0},peakPoint:{x:0,y:0},frame:{canvas:_,fireBox:null,decoyBox:null,steamBox:null,panPoint:null,peakPoint:null,peakTempC:24,thermalPalette:"ironbow",ready:!1,hasPixels:!1,frameVersion:0,kitchenState:null,deployProgress:0,armAngleDeg:0,fireIntensity:0,isFireActive:!1,isExtinguished:!1,sampleTempAt:Wa}}}const $a=[Ja(),Ja()];let Ua=0;const en=4;let Fa=0;const Lt=[];for(let e=0;e<en;e++){const o={gl:null,meta:{token:0,generation:0,width:a,height:t,buffer:Ae,buffer32:Tt,targetCanvas:_,filter:"rgb",palette:"ironbow",hasHotspot:!1,hasFire:!1,hasSteam:!1,hasExtinguished:!1,hasDecoy:!1,fireIntensity:0,extinguishedTargetHeat:0,thermalStateKey:-1,peakMinX:0,peakMaxX:0,peakMinY:0,peakMaxY:0,normMinX:0,normMaxX:0,normMinY:0,normMaxY:0,fallbackX:0,fallbackY:0,peakBand:2},onResolve:()=>{sn(o,!0)},onReject:()=>{sn(o,!1)}};Lt.push(o)}function _t(){sa!==0&&(typeof window<"u"&&typeof window.cancelAnimationFrame=="function"&&window.cancelAnimationFrame(sa),sa=0)}function La(e){const o=kn(e);O.uniforms.uPaletteLut.value=Me(e),O.uniforms.uIsothermColor.value.copy(o.color),O.uniforms.uIsothermOutlineColor.value.copy(o.outlineColor),O.uniforms.uIsothermWeights.value.copy(o.weights),O.uniforms.uThresholdColor.value.copy(o.thresholdColor),O.uniforms.uThresholdWeights.value.copy(o.thresholdWeights)}function Ve(){return typeof document<"u"&&(document.hidden||document.visibilityState==="hidden")}function _a(){if(V||typeof window>"u")return;const e=window.innerWidth<=Mn;e!==f&&(f=e,mt++,tt=!1,_t(),at=!1,nt=!1,ta=!1,aa=null,na=-1,a=e?vn:dn,t=e?xn:pn,s=a/ze,p=t/ke,m=ze/a,F=ke/t,S=a*t,N=S*4,h.aspect=a/t,h.updateProjectionMatrix(),L.setSize(a,t),T.setSize(a,t),xe.setSize(a,t),re.setSize(a,t),we.uniforms.uResolution.value.set(a,t),we.uniforms.uInvResolution.value.set(1/a,1/t),de.uniforms.uInvResolution.value.set(1/a,1/t),O.uniforms.uInvResolution.value.set(1/a,1/t),fe.uniforms.uResolution.value.set(a,t),fe.uniforms.uInvResolution.value.set(1/a,1/t),_&&(_.width=a,_.height=t),Kt(),Qe=new Float32Array(S),Z=null,_e=null,We=-1/0,St=null,Ne=-1,Q=-1,J=-1,ft=!1,Ct=!1)}const tn=()=>{_a()};typeof window<"u"&&window.addEventListener("resize",tn,{passive:!0});const an=()=>{V||(Ve()?(tt=!1,_t(),De&&mt++):We=-1/0)};typeof document<"u"&&document.addEventListener("visibilitychange",an,{passive:!0});function Ma(e,o,l,i,n,d=ze-2){if(!e||(it.copy(e).applyMatrix4(h.matrixWorldInverse),it.z>-h.near))return null;let v=1/0,g=1/0,c=-1/0,u=-1/0,A=0;for(let w=-1;w<=1;w+=2)for(let P=-1;P<=1;P+=2)for(let y=-1;y<=1;y+=2){if(Xe.set(e.x+w*o,e.y+P*l,e.z+y*i),it.copy(Xe).applyMatrix4(h.matrixWorldInverse),it.z>=-h.near)continue;Xe.project(h);const I=(Xe.x*.5+.5)*ze,C=(-Xe.y*.5+.5)*ke;!Number.isFinite(I)||!Number.isFinite(C)||(I<v&&(v=I),I>c&&(c=I),C<g&&(g=C),C>u&&(u=C),A++)}const E=Math.min(ze-2,d);if(A===0||c<2||v>E-2||u<2||g>ke-2)return null;const x=Math.max(2,Math.min(E-12,v)),se=Math.max(2,Math.min(ke-14,g)),r=Math.max(x+12,Math.min(E,c)),R=Math.max(se+12,Math.min(ke-2,u));return n.x=x,n.y=se,n.w=r-x,n.h=R-se,n}function Aa(e,o,l,i){if(!e)return null;const n=Math.max(2,Math.min(i-12,e.x)),d=Math.max(n+12,Math.min(i,e.x+e.w)),v=Math.max(o,Math.min(gn-l,e.y)),g=Math.max(v+l,Math.min(gn,e.y+e.h));return e.x=n,e.y=v,e.w=d-n,e.h=g-v,e}function Un(e,o){if(!e||(it.copy(e).applyMatrix4(h.matrixWorldInverse),it.z>=-h.near))return null;Xe.copy(e).project(h);const l=(Xe.x*.5+.5)*ze,i=(-Xe.y*.5+.5)*ke;return!Number.isFinite(l)||!Number.isFinite(i)||l<4||l>ze-4||i<4||i>ke-4?null:(o.x=l,o.y=i,o)}function Ea(e){if((e.width!==a||e.height!==t)&&(e.width=a,e.height=t),e!==Rt||!Re){const o=e.getContext("2d",{alpha:!1,willReadFrequently:!0})??e.getContext("2d",{willReadFrequently:!0});if(!o)return!1;Rt=e,Re=o}return(!Z||!_e||Z.width!==a||Z.height!==t)&&(Z=Re.createImageData(a,t),_e=new Uint32Array(Z.data.buffer,Z.data.byteOffset,a*t)),!0}function nn(e,o){if(!ft||!Ea(e)||!Re||!Z||!_e)return;const l=_e,i=Qe;In(l,i,a,t,o),Tn(l,i,a,t,o),Re.putImageData(Z,0,0),e===_&&(Ze=o,oa+=1,z&&(z.thermalPalette=Ze,z.frameVersion=oa))}function Fn(e){if(V||!pe||Ve()||e.generation!==mt||e.thermalStateKey!==pa||e.width!==a||e.height!==t||!Ea(e.targetCanvas)||!Re||!Z||!_e)return;const o=_e,l=e.buffer32,i=Qe,n=e.width,d=n*e.height,v=e.targetCanvas===_?Ot:e.filter,g=v==="thermal"&&e.filter!=="thermal",c=v!=="thermal"&&e.filter!==v,u=v==="thermal"?ne:e.palette,A=e.filter==="thermal"&&v==="thermal"&&e.palette!==ne;if(c){if(He)for(let r=0;r<d;r++)i[r]=l[r]>>>24;else for(let r=0;r<d;r++)i[r]=l[r]&255;ft=!0;return}const E=A||g;if(E)if(He)for(let r=0;r<d;r++)i[r]=l[r]>>>24;else for(let r=0;r<d;r++)i[r]=l[r]&255;else if(He)for(let r=0;r<d;r++){const R=l[r];i[r]=R>>>24,o[r]=(R|4278190080)>>>0}else for(let r=0;r<d;r++){const R=l[r];i[r]=R&255,o[r]=(R|255)>>>0}ft=!0,Ct=!0;let x=24,se=!1;if(e.hasHotspot){const r=e.peakMinX,R=e.peakMaxX,w=e.peakMinY,P=e.peakMaxY;x=0;for(let H=w;H<=P;H++){const U=H*n;for(let k=r;k<=R;k++){const K=i[U+k];K>x&&(x=K)}}let y=!1,I=64,C=x;if(e.hasFire){const H=Xa(e.fireIntensity);C=Va(H),x>72&&Math.abs(x-C)>.05?(I=x>152&&C>152?144:64,y=!0):x=C}else e.hasSteam?(C=io,x>72&&Math.abs(x-C)>.15?y=!0:x<=72&&(x=C)):e.hasExtinguished&&(C=e.extinguishedTargetHeat,x>64&&Math.abs(x-C)>.15?y=!0:x<=64&&(x=C));const $=v==="thermal";if($&&e.thermalStateKey!==la&&(Ut=!1,la=e.thermalStateKey),y){const H=Math.max(0,C-I)/Math.max(1,x-I);x=C;const U=e.normMinX,k=e.normMaxX,K=e.normMinY,b=e.normMaxY;if($){const M=Hn(u),X=!E,ee=x-e.peakBand;let oe=0,Pe=0,Se=0;for(let ht=K;ht<=b;ht++){const Da=ht*n,ra=ht>=w&&ht<=P;for(let dt=U;dt<=k;dt++){const ot=Da+dt,pt=i[ot];let ve=pt;if(pt>I&&(ve=I+(pt-I)*H,ve>C?ve=C:ve<I&&(ve=I),i[ot]=ve,X)){const lt=pt<=0?0:pt>=255?255:pt+.5|0,vt=ve<=0?0:ve>=255?255:ve+.5|0;if(vt!==lt){const Ce=o[ot],Be=lt*3,qe=vt*3,xt=He?Ce&255:Ce>>>24&255,Mt=He?Ce>>>8&255:Ce>>>16&255,yt=He?Ce>>>16&255:Ce>>>8&255;let Te=xt+M[qe]-M[Be],Ie=Mt+M[qe+1]-M[Be+1],ye=yt+M[qe+2]-M[Be+2];Te=Te<0?0:Te>255?255:Te,Ie=Ie<0?0:Ie>255?255:Ie,ye=ye<0?0:ye>255?255:ye,o[ot]=He?(255<<24|ye<<16|Ie<<8|Te)>>>0:(Te<<24|Ie<<16|ye<<8|255)>>>0}}if(ra&&dt>=r&&dt<=R&&ve>=ee){const lt=ve-ee+.05;oe+=dt*lt,Pe+=ht*lt,Se+=lt}}}Se>0?(ue.x=(oe/Se+.5)*m,ue.y=(Pe/Se+.5)*F):(ue.x=e.fallbackX,ue.y=e.fallbackY),se=!0}else for(let M=K;M<=b;M++){const X=M*n;for(let ee=U;ee<=k;ee++){const oe=X+ee,Pe=i[oe];if(Pe>I){let Se=I+(Pe-I)*H;Se>C?Se=C:Se<I&&(Se=I),i[oe]=Se}}}}else if($){const H=x-e.peakBand;let U=0,k=0,K=0;for(let b=w;b<=P;b++){const M=b*n;for(let X=r;X<=R;X++){const ee=i[M+X];if(ee>=H){const oe=ee-H+.05;U+=X*oe,k+=b*oe,K+=oe}}}K>0?(ue.x=(U/K+.5)*m,ue.y=(k/K+.5)*F):(ue.x=e.fallbackX,ue.y=e.fallbackY),se=!0}}else{const r=Math.floor(e.height*.15),R=Math.ceil(e.height*.85),w=Math.floor(n*.15),P=Math.ceil(n*.85);for(let y=r;y<R;y+=2){const I=y*n;for(let C=w;C<P;C+=2){const $=i[I+C];$>x&&(x=$)}}e.hasDecoy?x=Math.min(64,Math.max(62.8,x)):x=Math.min(63.2,Math.max(53.5,x))}if(E&&(In(o,i,n,e.height,u),Tn(o,i,n,e.height,u)),Re.putImageData(Z,0,0),v==="thermal"?se?(Ut?(Ee.x+=(ue.x-Ee.x)*bn,Ee.y+=(ue.y-Ee.y)*bn):(Ee.x=ue.x,Ee.y=ue.y,Ut=!0),ct.x=Ee.x,ct.y=Ee.y,Ht=!0):(Ut=!1,Ht=!1):(Ht=!1,Ut=!1,la=-1),ut=Pn(x),e.targetCanvas===_&&(Ze=u,oa+=1,z)){const r=$a[Ua];Ht?(r.peakPoint.x=ct.x,r.peakPoint.y=ct.y,z.peakPoint=r.peakPoint):z.peakPoint=null,z.peakTempC=ut,z.thermalPalette=Ze,z.ready=!0,z.hasPixels=!0,z.frameVersion=oa}}function on(e,o,l,i,n,d=0,v=null,g=null,c=null,u=null,A=!1,E=1,x=0,se=!1,r=null,R=null,w=0){if(va=!1,V||!pe||Ve()||!l)return!1;_a();const P=e.getContext();if(!P||P.isContextLost())return xa=!1,tt=!1,_t(),at=!1,nt=!1,ta=!1,aa=null,na=-1,De&&(Xt++,mt++,De=!1,Ft=0,Kt()),!1;if(typeof e.readRenderTargetPixelsAsync!="function")return!1;const y=performance.now(),I=l===_&&i!==Ot;l===_&&(Ot=i,I&&(We=-1/0));const C=n?Math.min(1.35,Math.max(0,Number.isFinite(E)?E:1)):0,$=Math.min(1,C);let H=c;!H&&u&&(It.x=u.x+u.w*.5,It.y=u.y+u.h*.5,H=It);const U=n&&v!==null&&$>.01,k=!U&&g!==null,K=!U&&!k&&A&&H!==null,b=!U&&!k&&!K&&r!==null,M=U?1:k?2:K?3:0,X=b?4:M,ee=Math.max(0,Number.isFinite(x)?x:0),oe=Math.exp(-ee*.65),Pe=Ia+88*oe,Se=Va(Pe),ht=52+34*oe,Da=Math.max(0,Se-ht),ra=X!==pa;ra?(pa=X,ft=!1,at=!1,nt=!1,Ut=!1,Ht=!1,la=-1,ut=U?Xa(C):k?qa:K||A&&!U&&!k?Pe:b?Sn:Cn,z&&l===_&&(z.peakPoint=null,z.peakTempC=ut),We=-1/0):Ct?((K||A&&!U&&!k)&&(ut=Pe,z&&l===_&&(z.peakTempC=ut)),i==="thermal"&&(I||Je!=="thermal")&&ft&&l===_&&nn(l,ne)):ut=U?Xa(C):k?qa:K||A&&!U&&!k?Pe:b?Sn:Cn;const dt=se&&(x<Q-.02||Math.abs(x-Q)>.22),ot=o?.environment??null,pt=ot&&typeof ot.version=="number"?ot.version:-1,ve=ta&&(ot!==aa||pt!==na),lt=R!==$t||w!==ea;if((ve||lt)&&(at=!1,nt=!1),De)if(y-Ft>no)Xt++,mt++,De=!1,Ft=0,Kt();else{const j=ra||ve||lt||dt||n!==$e||A!==et;if(j||(I||i!==Je||ne!==St)){const me=tt?Ge.sceneDirty:!1;Ge.renderer=e,Ge.targetCanvas=l,Ge.filter=i,Ge.sceneDirty=me||j,tt=!0}return!0}if(tt=!1,_t(),!ra&&!ve&&!lt&&!I&&!dt&&i===Je&&ne===St&&n===$e&&A===et&&d===J&&Math.abs(E-Ne)<=.04&&l===kt&&y-We<$n)return!0;if(!Ea(l)||!Re||!Z)return!1;const vt=Math.max(6,Math.ceil(6*s)),Ce=Math.max(6,Math.ceil(6*p));let Be=!1,qe=a,xt=-1,Mt=t,yt=-1,Te=0,Ie=a-1,ye=0,At=t-1,ga=ze*.5,ba=ke*.5,wa=2;const D=we.uniforms;if(D.uMode.value=M,D.uFireGain.value=$,D.uSteamPhase.value=y*.0022,D.uExtBaseHeat.value=ht,D.uExtHeatSpan.value=Da,U){const j=v.x*s,le=v.y*p,me=v.w*s,te=v.h*p,ge=j+me*.5,gt=le+te*.52,bt=Math.max(18*s,me*.58),wt=Math.max(22*p,te*.56),Gt=Math.max(0,Math.floor(ge-bt*1.24)-2),Vt=Math.min(a-1,Math.ceil(ge+bt*1.24)+2),st=Math.max(0,Math.floor(gt-wt*1.28)-2),ia=Math.min(t-1,Math.ceil(gt+wt*1.22)+2),Et=c?c.x*s:u?(u.x+u.w*.5)*s:ge,Wt=c?c.y*p:u?(u.y+u.h*.5)*p:le+te*.86,Dt=u?Math.max(24*s,u.w*.5*s):Math.max(28*s,me*.72),ca=u?Math.max(10*p,u.h*.44*p):Math.max(11*p,te*.16),ua=u?Math.max(16*p,u.h*.56*p):Math.max(24*p,te*.36),un=Math.max(0,Math.floor(Wt-ca*1.12)),fn=Math.min(t-1,Math.ceil(Wt+ua*1.12));D.uFireCenter.value.set(ge,gt),D.uFireInvRadius.value.set(1/bt,1/wt),D.uPanWallCenter.value.set(Et,Wt),D.uPanWallInvRx.value=1/Dt,D.uPanWallInvRyUp.value=1/ca,D.uPanWallInvRyDown.value=1/ua,D.uPanWallMinY.value=un,D.uPanWallMaxY.value=fn,Te=Math.max(0,Math.floor(j)),Ie=Math.min(a-1,Math.floor(rt*s),Math.ceil(j+me)),ye=Math.max(0,Math.floor(le)),At=Math.min(t-1,Math.ceil(le+te*.88)),ga=Math.min(rt-4,v.x+v.w*.5),ba=v.y+v.h*.48,wa=2.5,Be=!0,qe=Math.max(0,Math.min(Gt,Math.floor(Et-Dt*1.12),Te)-vt),xt=Math.min(a-1,Math.max(Vt,Math.ceil(Et+Dt*1.12),Ie)+vt),Mt=Math.max(0,Math.min(st,un,ye)-Ce),yt=Math.min(t-1,Math.max(ia,fn,At)+Ce)}else if(k){const j=g.x*s,le=g.y*p,me=g.w*s,te=g.h*p,ge=j+me*.5,gt=le+te*.56,bt=Math.max(18*s,me*.54),wt=Math.max(21*p,te*.56);D.uSteamCenter.value.set(ge,gt),D.uSteamInvRadius.value.set(1/bt,1/wt);let Gt=a,Vt=-1,st=t,ia=-1;if(c||u){const Et=c?c.x*s:(u.x+u.w*.5)*s,Wt=c?c.y*p:(u.y+u.h*.5)*p,Dt=u?Math.max(22*s,u.w*.48*s):Math.max(26*s,me*.55),ca=u?Math.max(9*p,u.h*.4*p):Math.max(10*p,te*.16),ua=u?Math.max(14*p,u.h*.52*p):Math.max(18*p,te*.28);st=Math.max(0,Math.floor(Wt-ca*1.06)),ia=Math.min(t-1,Math.ceil(Wt+ua*1.06)),Gt=Math.max(0,Math.floor(Et-Dt*1.06)),Vt=Math.min(a-1,Math.ceil(Et+Dt*1.06)),D.uPanWallCenter.value.set(Et,Wt),D.uPanWallInvRx.value=1/Dt,D.uPanWallInvRyUp.value=1/ca,D.uPanWallInvRyDown.value=1/ua,D.uPanWallMinY.value=st,D.uPanWallMaxY.value=ia}else D.uPanWallMinY.value=0,D.uPanWallMaxY.value=-1;Te=Math.max(0,Math.floor(j)),Ie=Math.min(a-1,Math.floor(rt*s),Math.ceil(j+me)),ye=Math.max(0,Math.floor(le)),At=Math.min(t-1,Math.ceil(le+te)),ga=Math.min(rt-4,g.x+g.w*.5),ba=g.y+g.h*.54,wa=2,Be=!0,qe=Math.max(0,Math.min(Math.floor(ge-bt*1.24),Te,Gt)-vt),xt=Math.min(a-1,Math.max(Math.ceil(ge+bt*1.24),Ie,Vt)+vt),Mt=Math.max(0,Math.min(Math.floor(gt-wt*1.12),ye,st)-Ce),yt=Math.min(t-1,Math.max(Math.ceil(gt+wt*1.12),At,ia)+Ce)}else if(K&&H){const j=H.x*s,le=H.y*p,me=.84+.16*oe,te=(u?Math.max(46*s,u.w*.72*s):64*s)*me,ge=(u?Math.max(28*p,u.h*.78*p):36*p)*me;D.uExtCenter.value.set(j,le),D.uExtInvRadius.value.set(1/te,1/ge),Te=Math.max(0,Math.floor(j-te)),Ie=Math.min(a-1,Math.floor(rt*s),Math.ceil(j+te)),ye=Math.max(0,Math.floor(le-ge)),At=Math.min(t-1,Math.ceil(le+ge)),ga=Math.min(rt-4,H.x),ba=H.y,wa=2,Be=!0,qe=Math.max(0,Math.floor(j-te)-vt),xt=Math.min(a-1,Math.ceil(j+te)+vt),Mt=Math.max(0,ye-Ce),yt=Math.min(t-1,At+Ce)}h.parent?.updateWorldMatrix(!0,!1),h.updateMatrixWorld(!0);const _n=e.getRenderTarget(),An=e.getActiveCubeFace(),En=e.getActiveMipmapLevel(),Wn=e.xr.enabled,Dn=e.autoClear,Yn=e.shadowMap.autoUpdate,Bn=e.toneMapping;try{if(e.xr.enabled=!1,e.shadowMap.autoUpdate=!1,e.setRenderTarget(L),e.clear(!0,!0,!1),e.render(o,h),e.autoClear=!1,e.toneMapping=Oa,Y.material=we,e.setRenderTarget(T),e.render(ie,be),Be&&qe<=xt&&Mt<=yt){const j=1/a,le=1/t,me=Math.max(0,qe-2)*j,te=Math.min(a,xt+3)*j,ge=Math.max(0,Mt-2)*le,gt=Math.min(t,yt+3)*le,bt=qe*j,wt=(xt+1)*j,Gt=Mt*le,Vt=(yt+1)*le;Y.material=ce;for(let st=0;st<2;st++)st===0?ce.uniforms.uBlurBounds.value.set(me,ge,te,gt):ce.uniforms.uBlurBounds.value.set(bt,Gt,wt,Vt),ce.uniforms.uSource.value=T.texture,ce.uniforms.uStep.value.set(j,0),ce.uniforms.uCorePreserve.value=0,e.setRenderTarget(xe),e.render(ie,be),ce.uniforms.uSource.value=xe.texture,ce.uniforms.uStep.value.set(0,le),ce.uniforms.uCorePreserve.value=st===1&&U?.88:0,e.setRenderTarget(T),e.render(ie,be)}i==="thermal"?(La(ne),O.uniforms.uNoisePhase.value=Math.floor(y/120)%64*.125,Y.material=O):i==="bbox"?(fe.uniforms.uIsFireActive.value=n?1:0,fe.uniforms.uUseSharedHotMask.value=v!==null?1:0,Y.material=fe):Y.material=de,e.setRenderTarget(re),e.render(ie,be)}finally{e.toneMapping=Bn,e.setRenderTarget(_n,An,En),e.xr.enabled=Wn,e.autoClear=Dn,e.shadowMap.autoUpdate=Yn}const Ra=Math.max(0,Math.min(a-1,Te)),Ya=Math.max(Ra,Math.min(a-1,Ie)),Pa=Math.max(0,Math.min(t-1,ye)),Ba=Math.max(Pa,Math.min(t-1,At)),On=Be?Math.max(0,Math.min(qe,Ra)):Ra,Xn=Be?Math.min(a-1,Math.max(xt,Ya)):Ya,Nn=Be?Math.max(0,Math.min(Mt,Pa)):Pa,Gn=Be?Math.min(t-1,Math.max(yt,Ba)):Ba;at=!0,nt=!0,W.isFireActive=n,W.useSharedHotMask=v!==null,W.hasHotspot=U||k||K,W.hasFire=U,W.hasSteam=k,W.hasExtinguished=K,W.hasDecoy=b,W.fireIntensity=C,W.extinguishedTargetHeat=Se,W.thermalStateKey=X,W.peakMinX=Ra,W.peakMaxX=Ya,W.peakMinY=Pa,W.peakMaxY=Ba,W.normMinX=On,W.normMaxX=Xn,W.normMinY=Nn,W.normMaxY=Gn,W.fallbackX=ga,W.fallbackY=ba,W.peakBand=wa,We=y,Je=i,St=ne,$e=n,et=A,Ne=E,Q=x,J=d,$t=R,ea=w,kt=l,ta=!0,aa=ot,na=pt;const cn=rn(e,P,l,i,y,W);return va=cn,cn}function ln(){if(sa=0,V||!pe||Ve()||De||!at||!nt)return;const e=Ge.renderer,o=Ge.targetCanvas,l=Ge.filter;if(!e||!o)return;const i=e.getContext();if(!i||i.isContextLost()||typeof e.readRenderTargetPixelsAsync!="function")return;const n=performance.now(),d=e.getRenderTarget(),v=e.getActiveCubeFace(),g=e.getActiveMipmapLevel(),c=e.xr.enabled,u=e.autoClear,A=e.shadowMap.autoUpdate,E=e.toneMapping;try{e.xr.enabled=!1,e.shadowMap.autoUpdate=!1,e.autoClear=!1,e.toneMapping=Oa,l==="thermal"?(La(ne),O.uniforms.uNoisePhase.value=Math.floor(n/120)%64*.125,Y.material=O):l==="bbox"?(fe.uniforms.uIsFireActive.value=W.isFireActive?1:0,fe.uniforms.uUseSharedHotMask.value=W.useSharedHotMask?1:0,Y.material=fe):Y.material=de,e.setRenderTarget(re),e.render(ie,be)}finally{e.toneMapping=E,e.setRenderTarget(d,v,g),e.xr.enabled=c,e.autoClear=u,e.shadowMap.autoUpdate=A}We=n,Je=l,St=ne,kt=o,rn(e,i,o,l,n,W)}function Ln(){if(!(V||!pe||Ve()||De||!tt)){if(tt=!1,Ge.sceneDirty||!at||!nt){We=-1/0;return}_t(),typeof window<"u"&&typeof window.requestAnimationFrame=="function"?sa=window.requestAnimationFrame(ln):ln()}}function sn(e,o){const l=e.gl;e.gl=null,l&&typeof WebGL2RenderingContext<"u"&&l instanceof WebGL2RenderingContext&&!l.isContextLost()&&l.bindBuffer(l.PIXEL_PACK_BUFFER,null),e.meta.token===Xt&&(De=!1,Ft=0),o&&e.meta.generation===mt&&Fn(e.meta),e.meta.buffer!==Ae&&(e.meta.buffer=Ae,e.meta.buffer32=Tt),Ln()}function rn(e,o,l,i,n,d){const v=++Xt,g=Lt[Fa];Fa=Fa+1&en-1,g.gl=o;const c=g.meta;c.token=v,c.generation=mt,c.width=a,c.height=t,c.buffer=Ae,c.buffer32=Tt,c.targetCanvas=l,c.filter=i,c.palette=ne,c.hasHotspot=d.hasHotspot,c.hasFire=d.hasFire,c.hasSteam=d.hasSteam,c.hasExtinguished=d.hasExtinguished,c.hasDecoy=d.hasDecoy,c.fireIntensity=d.fireIntensity,c.extinguishedTargetHeat=d.extinguishedTargetHeat,c.thermalStateKey=d.thermalStateKey,c.peakMinX=d.peakMinX,c.peakMaxX=d.peakMaxX,c.peakMinY=d.peakMinY,c.peakMaxY=d.peakMaxY,c.normMinX=d.normMinX,c.normMaxX=d.normMaxX,c.normMinY=d.normMinY,c.normMaxY=d.normMaxY,c.fallbackX=d.fallbackX,c.fallbackY=d.fallbackY,c.peakBand=d.peakBand,De=!0,Ft=n;try{const u=e.readRenderTargetPixelsAsync(re,0,0,c.width,c.height,c.buffer);typeof WebGL2RenderingContext<"u"&&o instanceof WebGL2RenderingContext&&o.bindBuffer(o.PIXEL_PACK_BUFFER,null),u.then(g.onResolve,g.onReject)}catch{return g.gl=null,c.token===Xt&&(De=!1,Ft=0),!1}return!0}function Wa(e,o){if(V||!ft||!Number.isFinite(e)||!Number.isFinite(o)||e<0||e>ze||o<0||o>ke)return null;const l=Math.min(a-1,Math.max(0,e*s-.5)),i=Math.min(t-1,Math.max(0,o*p-.5)),n=Math.floor(l),d=Math.floor(i),v=n+1<a?n+1:a-1,g=d+1<t?d+1:t-1,c=l-n,u=i-d,A=d*a,E=g*a,x=Qe[A+n],se=Qe[A+v],r=Qe[E+n],R=Qe[E+v],w=x+(se-x)*c,P=r+(R-r)*c,y=w+(P-w)*u;return Yt.tempC=Pn(y),Yt.heat=y,Yt}const ya={camera:h,get active(){return pe},set active(e){const o=e!==!1;o!==pe&&(pe=o,pe?(We=-1/0,at=!1,nt=!1):(tt=!1,_t(),at=!1,nt=!1,De&&mt++))},getCanvas(){return _},setThermalPalette(e){if(V)return;const o=e==="white_hot"||e==="arctic"?e:"ironbow",l=o!==ne;ne=o,La(o),ft&&(Ot==="thermal"||Je==="thermal")&&_?Ze!==o&&nn(_,o):Ct||(Ze=o,z&&(z.thermalPalette=o)),(l||Ze!==o)&&(We=-1/0,St=null)},sampleTempAt:Wa,async prewarmShadersAsync(e,o){if(V||xa)return;if(Nt)return Nt;const l=e.getContext();if(!l||l.isContextLost())return;const i=typeof l.getExtension=="function"?l.getExtension("KHR_parallel_shader_compile"):null,n=i?.COMPLETION_STATUS_KHR??37297;let d=-1/0;const v=()=>{d=performance.now()},g=typeof window<"u";g&&(window.addEventListener("wheel",v,{passive:!0}),window.addEventListener("pointerdown",v,{passive:!0}),window.addEventListener("pointermove",v,{passive:!0}),window.addEventListener("touchstart",v,{passive:!0}),window.addEventListener("scroll",v,{passive:!0}));const c=()=>ya.active===!0,u=()=>V?Promise.resolve():!g||Ve()||typeof window.requestAnimationFrame!="function"?new Promise(r=>{let R=!1;const w=()=>{R||(R=!0,clearTimeout(P),Ye===w&&(Ye=null),r())};Ye=w;const P=setTimeout(w,0)}):new Promise(r=>{let R=!1,w=0;const P=()=>{R||(R=!0,clearTimeout(y),w&&typeof window.cancelAnimationFrame=="function"&&(window.cancelAnimationFrame(w),w=0),Ye===P&&(Ye=null),r())};Ye=P;const y=setTimeout(P,50);w=window.requestAnimationFrame(()=>{w=0,P()})}),A=async()=>{if(await u(),V||!g||c()||Ve())return;const r=performance.now();for(;!V&&!c()&&!Ve()&&performance.now()-d<100&&performance.now()-r<160;)await u()},E=async()=>{if(await u(),V||!g||c()||Ve())return;const r=window;typeof r.requestIdleCallback=="function"&&await new Promise(R=>{let w=!1,P=0;const y=()=>{w||(w=!0,P&&typeof r.cancelIdleCallback=="function"&&(r.cancelIdleCallback(P),P=0),Ye===y&&(Ye=null),R())};Ye=y,P=r.requestIdleCallback(()=>{P=0,y()},{timeout:48})})},x=async r=>{if(!i||r.length===0||typeof l.getProgramParameter!="function")return;const R=performance.now(),w=2e3;for(;!V&&!l.isContextLost();){let P=!0;for(let y=0;y<r.length;y++)if(l.getProgramParameter(r[y],n)===!1){P=!1;break}if(P||performance.now()-R>=w)return;await u()}},se=(async()=>{try{typeof e.initTexture=="function"&&(e.initTexture(Le),e.initTexture(B),e.initTexture(Oe));const r=[[re,de],[re,O],[xe,ce],[re,fe],[T,we]];let R=!0;for(const[w,P]of r){if(V||l.isContextLost()){R=!1;return}if(await A(),V||l.isContextLost()){R=!1;return}const y=e.getRenderTarget(),I=e.getActiveCubeFace(),C=e.getActiveMipmapLevel(),$=e.xr.enabled,H=e.autoClear,U=e.shadowMap.autoUpdate,k=e.toneMapping,K=Y.material,b=e.info?.programs?.length??0;let M=null;const X=[];try{e.xr.enabled=!1,e.autoClear=!1,e.shadowMap.autoUpdate=!1,e.toneMapping=Oa,e.setRenderTarget(w),Y.material=P,typeof e.compileAsync=="function"?M=e.compileAsync(ie,be):e.compile(ie,be);const ee=e.info?.programs;if(Array.isArray(ee)&&ee.length>b)for(let oe=b;oe<ee.length;oe++){const Pe=ee[oe]?.program;Pe&&X.push(Pe)}}catch{R=!1}finally{Y.material=K,e.toneMapping=k,e.setRenderTarget(y,I,C),e.xr.enabled=$,e.autoClear=H,e.shadowMap.autoUpdate=U}if(X.length>0&&await x(X),M)try{await M}catch{R=!1}await E()}R&&!V&&!l.isContextLost()&&(xa=!0)}finally{g&&(window.removeEventListener("wheel",v),window.removeEventListener("pointerdown",v),window.removeEventListener("pointermove",v),window.removeEventListener("touchstart",v),window.removeEventListener("scroll",v))}})();Nt=se;try{await se}finally{Nt===se&&(Nt=null)}},renderOffscreen(e,o,l,i=!0,n,d=!1,v,g){if(V||ya.active===!1||Ve()||!_)return null;_a();const c=(i&&n?.flameCenter?1:0)|(n?.decoyCenter?2:0)|(n?.steamCenter?4:0)|(n?.panCenter?8:0)|(d?16:0);h.parent?.updateWorldMatrix(!0,!1),h.updateMatrixWorld(!0);let u=null;if(i&&n?.flameCenter){const X=Math.min(n.flameRadius??.048,.048),ee=Math.min((n.flameHeight??.144)*.46,.068);jt.set(n.flameCenter.x,n.flameCenter.y+.006,n.flameCenter.z);const oe=Ma(jt,X,ee,X,da,rt);u=Aa(oe,eo,24,rt)}const A=Aa(n?.decoyCenter?Ma(n.decoyCenter,n.decoyRadius??.072,.018,n.decoyRadius??.072,ka,yn):null,ao,14,yn),E=Aa(n?.steamCenter?Ma(n.steamCenter,n.steamRadius??.082,n.steamHeight?n.steamHeight*.5:.082,n.steamRadius??.082,Ha,rt):null,to,20,rt),x=Un(n?.panCenter,Zt),se=typeof n?.panRadius=="number"&&Number.isFinite(n.panRadius)&&n.panRadius>0?n.panRadius:oo,r=typeof n?.panHeight=="number"&&Number.isFinite(n.panHeight)&&n.panHeight>0?n.panHeight:lo,R=n?.panCenter?Ma(n.panCenter,se,r*.5,se,Qt):null,w=v??n?.fireIntensity??(i?1:0);o!==Bt&&(Bt=o,Pt=o?.getObjectByName("BlanketArm_Shoulder")??null);const P=typeof n?.armAngleRad=="number"&&Number.isFinite(n.armAngleRad)?n.armAngleRad:Pt&&Number.isFinite(Pt.rotation.x)?Pt.rotation.x:typeof n?.deployProgress=="number"&&Number.isFinite(n.deployProgress)?Math.max(0,Math.min(1,n.deployProgress))*Rn:0,y=typeof n?.deployProgress=="number"&&Number.isFinite(n.deployProgress)?Math.max(0,Math.min(1,n.deployProgress)):P>.04?Math.max(0,Math.min(1,P/Rn)):d&&!i?1:0,I=Math.round(y*180),C=Math.round(y*20);let $=null;if(n?.kitchenState)$=n.kitchenState;else if(n?.decoyCenter||n?.steamCenter)$=null;else if(d&&!i)$="fire_smothered";else if(y>=.04&&!d)$="arm_deploying";else{let X=!1;if(n?.panCenter){h.getWorldPosition(Jt);const ee=n.panCenter.z-Jt.z;(n.panCenter.y<so||ee>ro)&&(X=!0)}i&&w>.01?$=X||w<.55?"approach":"fire_alert":!d&&X&&($="approach")}const H=typeof g=="number"&&Number.isFinite(g)?Math.max(0,g):typeof n?.postSmotherAgeSec=="number"&&Number.isFinite(n.postSmotherAgeSec)?Math.max(0,n.postSmotherAgeSec):null,U=performance.now();let k=0;if(d&&!i?H!==null?(k=H,q=U-H*1e3):(q===null&&(q=U),k=Math.max(0,(U-q)*.001)):(q=null,k=0),!on(e,o,_,l,i,c,u,E,x,R,d,w,k,H!==null,A,$,C))return null;(va||z===null)&&(Ua^=1);const b=$a[Ua],M=b.frame;return M.canvas=_,u?(b.fireBox.x=u.x,b.fireBox.y=u.y,b.fireBox.w=u.w,b.fireBox.h=u.h,M.fireBox=b.fireBox):M.fireBox=null,A?(b.decoyBox.x=A.x,b.decoyBox.y=A.y,b.decoyBox.w=A.w,b.decoyBox.h=A.h,M.decoyBox=b.decoyBox):M.decoyBox=null,E?(b.steamBox.x=E.x,b.steamBox.y=E.y,b.steamBox.w=E.w,b.steamBox.h=E.h,M.steamBox=b.steamBox):M.steamBox=null,x?(b.panPoint.x=x.x,b.panPoint.y=x.y,M.panPoint=b.panPoint):M.panPoint=null,Ht?(b.peakPoint.x=ct.x,b.peakPoint.y=ct.y,M.peakPoint=b.peakPoint):M.peakPoint=null,M.peakTempC=ut,M.thermalPalette=Ct?Ze:ne,M.ready=Ct,M.hasPixels=Ct,M.frameVersion=oa,M.kitchenState=$,M.deployProgress=y,M.armAngleDeg=I,M.fireIntensity=w,M.isFireActive=i,M.isExtinguished=d,M.sampleTempAt=Wa,z=M,z},renderToCanvas(e,o,l,i,n=!0,d=!0){V||n===!1||ya.active===!1||Ve()||on(e,o,l,i,d)},dispose(){if(V)return;if(V=!0,pe=!1,xa=!1,Nt=null,tt=!1,Ge.renderer=null,Ge.targetCanvas=null,_t(),at=!1,nt=!1,Ye){const l=Ye;Ye=null,l()}Xt++,mt++,De=!1,Ft=0,typeof window<"u"&&window.removeEventListener("resize",tn),typeof document<"u"&&document.removeEventListener("visibilitychange",an),h.removeFromParent(),ie.remove(Y),L.dispose(),T.dispose(),xe.dispose(),re.dispose(),Le.dispose(),B.dispose(),Oe.dispose(),he.dispose(),we.uniforms.uSceneTex.value=null,ce.uniforms.uSource.value=null,de.uniforms.uSceneTex.value=null,de.uniforms.uHeatMap.value=null,O.uniforms.uSceneTex.value=null,O.uniforms.uHeatMap.value=null,O.uniforms.uPaletteLut.value=null,fe.uniforms.uSceneTex.value=null,fe.uniforms.uHeatMap.value=null,we.dispose(),ce.dispose(),de.dispose(),O.dispose(),fe.dispose(),_&&(_.width=0,_.height=0);const e=new Uint8Array(0),o=new Uint32Array(0);Ae=e,Tt=o,Qe=new Float32Array(0);for(let l=0;l<Lt.length;l++)Lt[l].gl=null,Lt[l].meta.buffer=e,Lt[l].meta.buffer32=o,Lt[l].meta.targetCanvas=null;Rt=null,Re=null,Z=null,_e=null,Bt=null,Pt=null,kt=null,ta=!1,aa=null,na=-1,z=null,Ht=!1,ut=24,Ut=!1,la=-1,pa=-1,Je=null,St=null,$e=null,et=null,Ne=-1,Q=-1,q=null,J=-1,ft=!1,Ct=!1,va=!1}};return ya}export{Ga as ACTIVE_FIRE_TEMP_C,Qa as ARCTIC_LUT,Ka as IRONBOW_LUT,ja as WHITE_HOT_LUT,wo as createRobotEyeRig,Pn as heatToTempC};
