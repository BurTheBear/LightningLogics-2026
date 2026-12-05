import{G as tt,V as n,b as ft,l as Vo,B as Ba,m as Ja,M as _t,w as Rs,D as Es,r as ia,a9 as ja,e as oe,L as ya,T as Lo,g as sa,C as pt,f as na,n as _,aa as ra,$ as xo,ab as Ma,ac as Dt,I as Aa,S as la,x as ca,N as da,p as es,c as Qa,ad as Ts,ae as Is}from"./three-core-C9FGKQpY.js";const pe={power:"#f59e0b",csi:"#22d3ee",ultrasonic:"#34d399",pwm:"#60a5fa",estop:"#e11d48",wifi:"#0284c7"},It=["power","csi","ultrasonic","pwm","estop","wifi"],Ya={power:0,csi:1,ultrasonic:2,pwm:3,estop:4,wifi:5},Ie={power:"#b45309",csi:"#0891b2",ultrasonic:"#059669",pwm:"#1d4ed8",estop:"#9f1239",wifi:"#0369a1"},Be=Math.PI*2,ts=.42;function Ot(i){return i-ts/Be*Math.sin(Be*i)}function $t(i){return 1-ts*Math.cos(Be*i)}function yo(i){return _.smoothstep(i,0,.055)*(1-_.smoothstep(i,.935,1))}function Bt(i){const u=i<=0?0:i>=1?1:i;return u*u*(3-2*u)}const os={power:{speedScale:.8,headSharpness:14.5,tailDecay:8.4,striationFreq:9,striationSpeed:1.5},csi:{speedScale:1.44,headSharpness:32,tailDecay:20.5,striationFreq:21,striationSpeed:3.1},ultrasonic:{speedScale:1.14,headSharpness:34,tailDecay:22,striationFreq:13,striationSpeed:2},pwm:{speedScale:1.02,headSharpness:26.5,tailDecay:16.5,striationFreq:17,striationSpeed:2.4},estop:{speedScale:.86,headSharpness:25,tailDecay:14,striationFreq:11,striationSpeed:1.45},wifi:{speedScale:1,headSharpness:22,tailDecay:13.5,striationFreq:14,striationSpeed:2}};function Bs(i,u,v,p,h,s){const m=os[i];if(s.headSharpness=m.headSharpness,s.tailDecay=m.tailDecay,s.striationFreq=m.striationFreq,s.striationSpeed=m.striationSpeed,h){s.u0=.34,s.u1=.72,s.g0=.92,s.g1=.85,s.v0=1,s.v1=1;return}const T=v*m.speedScale,x=((u*T+p)%1+1)%1;if(i==="csi"){const ne=x,I=(x+.22)%1;s.u0=Ot(ne),s.u1=Ot(I),s.g0=1*yo(s.u0),s.g1=.84*yo(s.u1),s.v0=1.08*$t(ne),s.v1=1.04*$t(I);return}if(i==="ultrasonic"){if(x<.52){const C=x/.52,X=1-C;s.u0=1-X*X*(1-.18*C),s.g0=_.smoothstep(C,0,.06)*(1-_.smoothstep(C,.9,1)),s.v0=1.24-.32*C}else s.u0=.999,s.g0=0,s.v0=1;const I=.13,xe=.61;if(x>=I&&x<xe){const C=(x-I)/(xe-I),X=1-C;s.u1=1-X*X*(1-.14*C),s.g1=.7*_.smoothstep(C,0,.08)*(1-_.smoothstep(C,.88,1)),s.v1=1.15-.26*C}else s.u1=.999,s.g1=0,s.v1=1;return}if(i==="estop"){if(x<.44){const C=x/.44;s.u0=Ot(C),s.g0=1.08*_.smoothstep(C,0,.06)*(1-_.smoothstep(C,.92,1)),s.v0=$t(C)}else s.u0=.999,s.g0=0,s.v0=1;const I=.16,xe=.6;if(x>=I&&x<xe){const C=(x-I)/(xe-I);s.u1=Ot(C),s.g1=.82*_.smoothstep(C,0,.07)*(1-_.smoothstep(C,.9,1)),s.v1=$t(C)}else s.u1=.999,s.g1=0,s.v1=1;return}if(i==="pwm"){const ne=x,I=(x+.5)%1;s.u0=ne-.34/Be*Math.sin(Be*ne),s.u1=I-.34/Be*Math.sin(Be*I),s.g0=1*yo(s.u0),s.g1=.92*yo(s.u1),s.v0=1-.34*Math.cos(Be*ne),s.v1=1-.34*Math.cos(Be*I);return}const S=x,H=(x+.5)%1;s.u0=Ot(S),s.u1=Ot(H),s.g0=.94*yo(s.u0),s.g1=.94*yo(s.u1),s.v0=$t(S),s.v1=$t(H)}const Za={power:[.068,.088,-.048],csi:[-.042,.128,.072],ultrasonic:[.068,.118,.088],wifi:[-.018,.21,-.03],pwm:[.024,.172,.064],estop:[-.076,.122,-.086]},as=16,Go=18,ss=6;function No(i,u,v,p,h=as){const s=new Vo(i,!1,"catmullrom",.5),m=new Ja(s,h,u,ss,!1),T=new _t(m,v);return T.name=p,T.castShadow=!0,T.receiveShadow=!0,T}function dt(i,u,v,p,h,s){const m=new _t(s??new Ba(...i),v);return m.name=p,m.position.set(...u),h&&m.rotation.set(...h),m.castShadow=!0,m.receiveShadow=!0,m}function Ka(i,u,v,p,h=Go){const s=i.computeFrenetFrames(h,!1),m=i.getPoints(h),T=[];for(let x=0;x<=h;x++){const S=x/h,H=Math.sin(Math.min(1,S*5)*(Math.PI/2))*Math.sin(Math.min(1,(1-S)*5)*(Math.PI/2)),ne=u*(.35+.65*H),I=S*Math.PI*2*v+p,xe=s.normals[x],C=s.binormals[x],X=new n().addScaledVector(xe,Math.cos(I)*ne).addScaledVector(C,Math.sin(I)*ne);T.push(m[x].clone().add(X))}return T}const ot=32,xt=8,_s=.00215,_a=16,Mo=6,Ca=.011;let Pa=null,Ra=null,Ea=null,Ta=null,Ia=null;function Uo(){return Ia||(Ia=new ft().makeScale(0,0,0)),Ia}function Os(){if(!Pa){const i=xt+1,u=new Float32Array(i),v=new Float32Array(i);for(let p=0;p<i;p++){const h=p/xt*Be;u[p]=Math.cos(h),v[p]=Math.sin(h)}Pa={ringVerts:i,cos:u,sin:v}}return Pa}function Ds(){if(!Ra){const i=Mo+1,u=new Float32Array(i),v=new Float32Array(i);for(let p=0;p<i;p++){const h=p/Mo*Be;u[p]=Math.cos(h),v[p]=Math.sin(h)}Ra={ringVerts:i,cos:u,sin:v}}return Ra}function Fs(){if(!Ea){const i=ot+1,u=xt+1,v=i*u,p=new Float32Array(v*2),h=new Uint16Array(ot*xt*6);let s=0;for(let T=0;T<i;T++){const x=T/ot;for(let S=0;S<u;S++)p[s++]=x,p[s++]=S/xt}let m=0;for(let T=0;T<ot;T++){const x=T*u,S=(T+1)*u;for(let H=0;H<xt;H++){const ne=x+H,I=S+H,xe=S+H+1,C=x+H+1;h[m++]=ne,h[m++]=I,h[m++]=C,h[m++]=I,h[m++]=xe,h[m++]=C}}Ea={uvs:p,indices:h}}return Ea}function ks(){if(!Ta){const i=Mo+1,u=new Uint16Array(_a*Mo*6);let v=0;for(let p=0;p<_a;p++){const h=p*i,s=(p+1)*i;for(let m=0;m<Mo;m++){const T=h+m,x=s+m,S=s+m+1,H=h+m+1;u[v++]=T,u[v++]=x,u[v++]=H,u[v++]=x,u[v++]=S,u[v++]=H}}Ta=u}return Ta}const ns=`
  uniform float uRadiusExpand;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec3 displacedPosition = position + normal * uRadiusExpand;
    vec4 mvPosition = modelViewMatrix * vec4(displacedPosition, 1.0);
    vec3 transformedNormal = normalMatrix * normal;
    float normalLen = length(transformedNormal);
    vViewNormal = normalLen > 1e-5 ? (transformedNormal / normalLen) : vec3(0.0, 0.0, 1.0);
    float viewLen = length(mvPosition.xyz);
    vViewDir = viewLen > 1e-5 ? (-mvPosition.xyz / viewLen) : vec3(0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`,Ls=`
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uPhase;
  uniform float uOpacity;
  uniform float uBoost;
  uniform float uRevealProgress;
  uniform float uHighlight;
  uniform float uReducedMotion;
  uniform vec4 uPulseA;
  uniform vec4 uPulseB;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float reveal = clamp(uRevealProgress, 0.0, 1.0);
    // Uniform-only early exit keeps control flow uniform (zero loops, zero derivatives, zero ANGLE HLSL X3595 warnings)
    if (reveal <= 0.001 || uOpacity <= 0.001) {
      discard;
    }

    float nLen = length(vViewNormal);
    vec3 n = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float vLen = length(vViewDir);
    vec3 v = vLen > 1e-5 ? (vViewDir / vLen) : vec3(0.0, 0.0, 1.0);

    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(max(1e-4, 1.0 - ndotv), 1.72);
    float innerCore = pow(max(1e-4, ndotv), 1.52);

    // Subtle studio overhead glass capillary specular ridge (quiet industrial instrument finish)
    vec3 studioKeyDir = vec3(0.28, 0.88, 0.38);
    vec3 halfRaw = studioKeyDir + v;
    float halfLen = length(halfRaw);
    vec3 halfVec = halfLen > 1e-5 ? (halfRaw / halfLen) : vec3(0.0, 0.0, 1.0);
    float glassSpec = pow(max(1e-4, abs(dot(n, halfVec))), 26.0);

    float motionActive = 1.0 - clamp(uReducedMotion, 0.0, 1.0);
    float animTime = uTime * motionActive;

    // Smoothly interpolated C1 isolation state: -1.0 = dimmed wireframe, 0.0 = neutral, +1.0 = isolated/step-active
    float spotRaw = clamp(uHighlight, 0.0, 1.0);
    float dimRaw = clamp(-uHighlight, 0.0, 1.0);
    float spotlight = spotRaw * spotRaw * (3.0 - 2.0 * spotRaw);
    float dimAmount = dimRaw * dimRaw * (3.0 - 2.0 * dimRaw);

    // True progressive strokeDashoffset-style reveal (vUv.x = 0 source -> 1 destination)
    // Seam-free optical capillary front masked strictly at reveal so leading meniscus never bleeds past drawRange;
    // dimmed non-selected conduits draw quietly without bright meniscus flashes.
    float revealMask = 1.0;
    float revealTip = 0.0;
    if (reveal < 0.999) {
      float strokeHead = reveal * 1.008;
      float distFromTip = vUv.x - strokeHead;
      float strokeCutoff = 1.0 - smoothstep(-0.004, 0.003, distFromTip);
      revealMask = strokeCutoff * smoothstep(0.0, 0.045, reveal);
      float tipWindow =
        smoothstep(0.015, 0.085, reveal) *
        (1.0 - smoothstep(0.88, 0.995, reveal));
      float headOffset = (distFromTip + 0.005) * 48.0;
      float headSpec = exp(-(headOffset * headOffset)) * (0.62 + 0.38 * innerCore);
      float behindTip = max(0.0, -distFromTip);
      float trailingTrace = exp(-behindTip * 24.0) * smoothstep(0.16, 0.0, behindTip);
      revealTip =
        (headSpec + trailingTrace * 0.38) *
        strokeCutoff *
        tipWindow *
        motionActive *
        (1.0 - 0.78 * dimAmount);
    }

    // Per-bus precision fiber-optic carrier striations (subtle instrument graticule, zero neon noise)
    float striationFreq = uPulseB.z;
    float striationSpeed = uPulseB.w;
    float dashCoord = fract(vUv.x * striationFreq - animTime * uSpeed * striationSpeed - uPhase * 4.0);
    float dash = smoothstep(0.18, 0.32, dashCoord) * (1.0 - smoothstep(0.52, 0.72, dashCoord));

    // Non-wrapping directional oscilloscope pulses: steep leading edge + calibrated exponential tail.
    // Smoothly emerge once the stroke-reveal draws past 58% (and fade out first when reversing) so draw-head and live packets never collide.
    float packetRevealGate = smoothstep(0.58, 0.96, reveal);
    float headSharpness = uPulseA.z * (1.0 + 0.18 * spotlight);
    float tailDecay = uPulseA.w * (1.0 + 0.08 * spotlight);

    float u1 = uPulseA.x;
    float g1 = uPulseA.y * packetRevealGate;
    float delta1 = u1 - vUv.x;
    float leadScale1 = delta1 < 0.0 ? (1.92 + 0.22 * spotlight) : 1.0;
    float h1 = delta1 * headSharpness * leadScale1;
    float head1 = exp(-(h1 * h1)) * g1;
    float behind1 = max(0.0, delta1);
    float tailMask1 = smoothstep(-0.004, 0.009, delta1) * smoothstep(0.32, 0.0, behind1);
    float tail1 = exp(-behind1 * tailDecay) * tailMask1 * g1;

    float u2 = uPulseB.x;
    float g2 = uPulseB.y * packetRevealGate;
    float delta2 = u2 - vUv.x;
    float leadScale2 = delta2 < 0.0 ? (1.92 + 0.22 * spotlight) : 1.0;
    float h2 = delta2 * headSharpness * leadScale2;
    float head2 = exp(-(h2 * h2)) * g2;
    float behind2 = max(0.0, delta2);
    float tailMask2 = smoothstep(-0.004, 0.009, delta2) * smoothstep(0.32, 0.0, behind2);
    float tail2 = exp(-behind2 * tailDecay) * tailMask2 * g2;

    // Accentuated harmonic data pulses along the focused bus:
    // 1) Phase-locked harmonic ripple trailing inside each traveling packet's wake
    // 2) Calibrated traveling carrier overtone keeping intermittent buses (NC E-Stop / HC-SR04) visibly live during dwell
    float harmFreq = striationFreq * 3.14159265;
    float harmPhase = animTime * uSpeed * striationSpeed * 3.14159265 + uPhase * 6.2831853;
    float harmWake1 = 0.5 + 0.5 * cos(behind1 * harmFreq - harmPhase);
    float harmWake2 = 0.5 + 0.5 * cos(behind2 * harmFreq - harmPhase);
    float harmonicTail =
      (tail1 * harmWake1 + tail2 * harmWake2) *
      spotlight *
      motionActive *
      0.42;

    float carrierPhase =
      vUv.x * striationFreq * 6.2831853 -
      animTime * uSpeed * striationSpeed * 6.2831853 -
      uPhase * 12.5663706;
    float carrierHarmonic =
      (0.5 + 0.5 * cos(carrierPhase)) *
      (0.65 + 0.35 * cos(carrierPhase * 0.5 + 1.5707963)) *
      spotlight *
      packetRevealGate *
      motionActive;

    float pulseHeadSum = clamp(head1 + head2, 0.0, 1.0);
    float pulseRaw = clamp(
      pulseHeadSum * (1.10 + 0.16 * spotlight) +
        (tail1 + tail2) * (0.44 + 0.08 * spotlight) +
        harmonicTail +
        carrierHarmonic * 0.22,
      0.0,
      1.0
    );

    // Calm static directional trace under prefers-reduced-motion:
    // Gentle source->destination optical ramp plus subtle asymmetric directional wakes anchored behind static darts (u1=0.34, u2=0.72)
    float staticWake1 =
      exp(-behind1 * 11.5) *
      smoothstep(-0.008, 0.012, delta1) *
      smoothstep(0.24, 0.0, behind1) *
      packetRevealGate;
    float staticWake2 =
      exp(-behind2 * 11.5) *
      smoothstep(-0.008, 0.012, delta2) *
      smoothstep(0.24, 0.0, behind2) *
      packetRevealGate;
    float staticDirectionalTrace = clamp(
      (0.14 + 0.15 * vUv.x) +
        (staticWake1 + staticWake2) * (0.28 + 0.16 * spotlight) +
        pulseHeadSum * (0.22 + 0.14 * spotlight) +
        dash * 0.04 * packetRevealGate,
      0.0,
      0.78
    );
    float pulse = mix(staticDirectionalTrace, pulseRaw, motionActive);

    // Smooth optical coupling into machined metallic port collars
    float endEnv = smoothstep(0.0, 0.032, vUv.x) * smoothstep(1.0, 0.968, vUv.x);
    float endWeight = 0.82 + 0.18 * endEnv;

    // Linear-space quiet industrial instrument shading calibrated for #000000 backdrop + sRGB output:
    // Boosted glass sheath luminance & crisp harmonic packet edge on isolated/step-active buses; zero neon blowout
    vec3 jewelTint = mix(uColor, vec3(0.94, 0.96, 1.0), 0.16 + 0.16 * spotlight);
    vec3 tipTint = mix(uColor, vec3(0.96, 0.98, 1.0), 0.38);

    vec3 glassBody = mix(uCoreColor * (0.50 + 0.18 * spotlight), uColor * (0.82 + 0.26 * spotlight), innerCore * (0.68 + 0.16 * spotlight));
    vec3 jewelRim = mix(uColor * (0.96 + 0.18 * spotlight), jewelTint * (1.12 + 0.20 * spotlight), 0.26 + 0.26 * spotlight);
    vec3 pulseColor = mix(uColor * (1.08 + 0.16 * spotlight), jewelTint * (1.24 + 0.18 * spotlight), 0.30 + 0.24 * spotlight + 0.20 * pulseHeadSum * spotlight);

    vec3 col = mix(glassBody, jewelRim, fresnel * (0.74 + 0.18 * spotlight));
    col += mix(uColor, vec3(0.90, 0.94, 1.0), 0.52) * glassSpec * (0.15 + 0.14 * spotlight) * (1.0 - 0.84 * dimAmount);
    float energyMix = clamp(
      dash * (0.055 * motionActive * packetRevealGate * (1.0 - 0.86 * dimAmount)) +
      pulse * (0.64 + 0.26 * spotlight) * uBoost * (1.0 - 0.82 * dimAmount),
      0.0,
      0.94
    );
    col = mix(col, pulseColor, energyMix);
    col = mix(col, tipTint * 1.16, clamp(revealTip * 0.86, 0.0, 0.90));

    // Quiet subtle wireframe chroma for non-selected buses: clean architectural contour without neon distraction
    vec3 wireframeCol = mix(uCoreColor * 0.42, uColor * 0.68, fresnel * 0.82);
    col = mix(col, wireframeCol, dimAmount * 0.90);

    // Linear-space soft-shoulder highlight compression prevents toneMapped:false white neon clipping
    vec3 excess = max(col - vec3(0.84), vec3(0.0));
    col = col - excess + excess / (vec3(1.0) + excess * 1.55);
    col = clamp(col, 0.0, 1.0);

    // Active glass sheath vs. quiet ~15% translucent wireframe silhouette when dimmed
    float activeRestingAlpha = clamp(
      0.40 + 0.28 * fresnel + 0.16 * spotlight + 0.03 * dash * motionActive * packetRevealGate + 0.07 * glassSpec,
      0.38,
      0.88
    );
    float wireframeRestingAlpha = mix(0.36, 0.74, pow(max(1e-4, fresnel), 0.88));
    float restingAlpha = mix(activeRestingAlpha, wireframeRestingAlpha, dimAmount);
    float pulseEnv = clamp(pulse * uBoost * (1.0 - 0.88 * dimAmount), 0.0, 1.0);
    float baseAlpha = mix(restingAlpha, mix(0.90, 0.98, spotlight), pulseEnv);
    float alpha = clamp((baseAlpha * endWeight * revealMask + revealTip * 0.34) * uOpacity, 0.0, 0.97);
    if (alpha <= 0.002) {
      discard;
    }

    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`,Ns=`
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uOpacity;
  uniform float uRevealProgress;
  uniform float uHighlight;
  uniform float uReducedMotion;
  uniform float uPulsePhase;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float reveal = clamp(uRevealProgress, 0.0, 1.0);
    // Uniform-only early exit keeps control flow uniform (zero ANGLE HLSL X3595 warnings)
    if (reveal <= 0.001 || uOpacity <= 0.001) {
      discard;
    }

    float nLen = length(vViewNormal);
    vec3 n = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float vLen = length(vViewDir);
    vec3 v = vLen > 1e-5 ? (vViewDir / vLen) : vec3(0.0, 0.0, 1.0);
    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(max(1e-4, 1.0 - ndotv), 1.48);
    float innerCore = pow(max(1e-4, ndotv), 1.45);
    float centerFilament = pow(max(1e-4, ndotv), 3.6);

    float spotRaw = clamp(uHighlight, 0.0, 1.0);
    float dimRaw = clamp(-uHighlight, 0.0, 1.0);
    float spotlight = spotRaw * spotRaw * (3.0 - 2.0 * spotRaw);
    float dimAmount = dimRaw * dimRaw * (3.0 - 2.0 * dimRaw);

    float motionActive = 1.0 - clamp(uReducedMotion, 0.0, 1.0);
    float revealMask = 1.0;
    float revealTip = 0.0;
    if (reveal < 0.999) {
      float strokeHead = reveal * 1.010;
      float distFromTip = vUv.x - strokeHead;
      float strokeCutoff = 1.0 - smoothstep(-0.005, 0.004, distFromTip);
      revealMask = strokeCutoff * smoothstep(0.0, 0.045, reveal);
      float tipWindow =
        smoothstep(0.015, 0.085, reveal) *
        (1.0 - smoothstep(0.88, 0.995, reveal));
      float headOffset = (distFromTip + 0.006) * 42.0;
      float behindTip = max(0.0, -distFromTip);
      float trailingTrace = exp(-behindTip * 20.0) * smoothstep(0.16, 0.0, behindTip);
      revealTip =
        (exp(-(headOffset * headOffset)) * (0.62 + 0.38 * innerCore) + trailingTrace * 0.32) *
        strokeCutoff *
        tipWindow *
        motionActive *
        (1.0 - 0.78 * dimAmount);
    }

    // Crisp #0284c7 -> #38bdf8 -> #7dd3fc concentric RF wave-arc shading calibrated for #000000 backdrop
    vec3 skyCyanLinear = vec3(0.045, 0.535, 0.955);
    vec3 iceFilamentLinear = vec3(0.280, 0.740, 0.990);
    vec3 brightCore = mix(uColor * 1.24, skyCyanLinear, 0.42 + 0.26 * spotlight);
    vec3 body = mix(uCoreColor * 0.86, uColor * 1.18, 0.35 + 0.65 * fresnel);
    vec3 col = mix(body, brightCore, innerCore * (0.64 + 0.24 * spotlight));
    col = mix(col, iceFilamentLinear, centerFilament * (0.28 + 0.28 * spotlight) * (1.0 - 0.82 * dimAmount));

    // Crisp concentric Wi-Fi wave-arc modulation: fundamental dual-lobe + focused 4th-harmonic RF overtone
    float phaseRad = uPulsePhase * 6.2831853 * motionActive;
    float lobeFundamental = 0.5 + 0.5 * cos(vUv.x * 12.5663706 - phaseRad);
    float lobeHarmonic = 0.5 + 0.5 * cos(vUv.x * 25.1327412 + phaseRad * 2.0);
    float rfPattern = mix(lobeFundamental, lobeFundamental * 0.64 + lobeHarmonic * 0.36, spotlight);
    float arcEnvelope = mix(0.80, 1.0, rfPattern);
    float outwardCrest = 1.0 - clamp(uPulsePhase, 0.0, 1.0);
    float launchCrest =
      outwardCrest * (0.32 + 0.14 * spotlight) +
      (0.10 + 0.14 * spotlight) * rfPattern * (0.45 + 0.55 * motionActive);
    float nearBoost = launchCrest * (0.62 + 0.38 * motionActive) * (1.0 - 0.88 * dimAmount);
    col = mix(col, mix(brightCore, iceFilamentLinear, 0.35) * 1.16, clamp(nearBoost, 0.0, 0.50));
    col = mix(col, mix(uColor, iceFilamentLinear, 0.58), clamp(revealTip * 0.86, 0.0, 0.90));

    // Quiet ~15% subtle cerulean wireframe when another bus is isolated
    vec3 deepDim = mix(uCoreColor * 0.46, uColor * 0.72, fresnel * 0.80);
    col = mix(col, deepDim, dimAmount * 0.90);

    vec3 excess = max(col - vec3(0.86), vec3(0.0));
    col = col - excess + excess / (vec3(1.0) + excess * 1.50);
    col = clamp(col, 0.0, 1.0);

    float activeRingAlpha = (0.74 + 0.24 * max(innerCore, fresnel)) * mix(1.0, arcEnvelope, 0.55);
    float wireframeRingAlpha = mix(0.40, 0.76, pow(max(1e-4, fresnel), 0.88));
    float ringProfile = mix(activeRingAlpha, wireframeRingAlpha, dimAmount);
    float alpha = clamp(
      ringProfile * revealMask * uOpacity +
      revealTip * 0.34 * uOpacity,
      0.0,
      0.96
    );
    if (alpha <= 0.002) {
      discard;
    }
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`,rs=`
  attribute vec3 aInstanceColor;
  attribute vec4 aInstanceState;

  varying vec3 vColor;
  varying vec4 vState;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vColor = aInstanceColor;
    vState = aInstanceState;
    vec4 localPos = instanceMatrix * vec4(position, 1.0);
    vec3 localNormal = mat3(instanceMatrix) * normal;

    vec4 mvPosition = modelViewMatrix * localPos;
    vec3 transformedNormal = normalMatrix * localNormal;
    float normalLen = length(transformedNormal);
    vViewNormal = normalLen > 1e-5 ? (transformedNormal / normalLen) : vec3(0.0, 0.0, 1.0);
    float viewLen = length(mvPosition.xyz);
    vViewDir = viewLen > 1e-5 ? (-mvPosition.xyz / viewLen) : vec3(0.0, 0.0, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`,Us=`
  varying vec3 vColor;
  varying vec4 vState;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float alpha = clamp(vState.x, 0.0, 1.0);
    if (alpha <= 0.002) {
      discard;
    }

    float nLen = length(vViewNormal);
    vec3 n = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float vLen = length(vViewDir);
    vec3 v = vLen > 1e-5 ? (vViewDir / vLen) : vec3(0.0, 0.0, 1.0);

    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(max(1e-4, 1.0 - ndotv), 2.1);

    // Lightweight machined-metal studio key + cool rim specular in linear space (zero X3595 warnings)
    vec3 keyDir = vec3(0.4490, 0.7782, 0.4390);
    vec3 fillDir = vec3(-0.6231, 0.3417, 0.7035);
    vec3 khRaw = keyDir + v;
    float khLen = length(khRaw);
    vec3 keyHalf = khLen > 1e-5 ? (khRaw / khLen) : vec3(0.0, 0.0, 1.0);
    vec3 fhRaw = fillDir + v;
    float fhLen = length(fhRaw);
    vec3 fillHalf = fhLen > 1e-5 ? (fhRaw / fhLen) : vec3(0.0, 0.0, 1.0);

    float keyDiff = clamp(dot(n, keyDir) * 0.5 + 0.5, 0.0, 1.0);
    float keySpec = pow(max(1e-4, dot(n, keyHalf)), 28.0);
    float fillSpec = pow(max(1e-4, dot(n, fillHalf)), 14.0);

    float boost = max(0.0, vState.y);
    float highlight = clamp(vState.z, -1.0, 1.0);
    float metalSheen = clamp(vState.w, 0.0, 1.0);
    float spotRaw = clamp(highlight, 0.0, 1.0);
    float dimRaw = clamp(-highlight, 0.0, 1.0);
    float spotlight = spotRaw * spotRaw * (3.0 - 2.0 * spotRaw);
    float dimAmount = dimRaw * dimRaw * (3.0 - 2.0 * dimRaw);

    vec3 baseCol = vColor * (0.24 + 0.68 * keyDiff + 0.24 * boost);
    vec3 specTint = mix(vColor, vec3(0.94, 0.96, 1.0), 0.50 + 0.26 * metalSheen);
    vec3 col =
      baseCol +
      specTint * (keySpec * (0.54 + 0.34 * metalSheen) + fillSpec * 0.18) * (1.0 - 0.66 * dimAmount) +
      mix(vColor, vec3(0.72, 0.80, 0.92), 0.38) * fresnel * (0.26 + 0.18 * spotlight) * (1.0 - 0.58 * dimAmount);

    vec3 excess = max(col - vec3(0.88), vec3(0.0));
    col = col - excess + excess / (vec3(1.0) + excess * 1.40);
    col = clamp(col, 0.0, 1.0);

    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`,Vs=`
  varying vec3 vColor;
  varying vec4 vState;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float alpha = clamp(vState.x, 0.0, 1.0);
    if (alpha <= 0.002) {
      discard;
    }

    float nLen = length(vViewNormal);
    vec3 n = nLen > 1e-5 ? (vViewNormal / nLen) : vec3(0.0, 0.0, 1.0);
    float vLen = length(vViewDir);
    vec3 v = vLen > 1e-5 ? (vViewDir / vLen) : vec3(0.0, 0.0, 1.0);

    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(max(1e-4, 1.0 - ndotv), 1.55);
    float innerCore = pow(max(1e-4, ndotv), 1.42);

    float emissiveBoost = max(0.0, vState.y);
    float highlight = clamp(vState.z, -1.0, 1.0);
    // rimMode: 0.0 = faceted optical core/LED, 0.22 = micro-ferrule contact ring, 0.5 = hot leading tip, 1.0 = translucent soft wake
    float rimMode = clamp(vState.w, 0.0, 1.0);
    float spotRaw = clamp(highlight, 0.0, 1.0);
    float dimRaw = clamp(-highlight, 0.0, 1.0);
    float spotlight = spotRaw * spotRaw * (3.0 - 2.0 * spotRaw);
    float dimAmount = dimRaw * dimRaw * (3.0 - 2.0 * dimRaw);

    vec3 keyDir = vec3(0.3806, 0.8013, 0.4607);
    float facetShade = 0.66 + 0.34 * clamp(dot(n, keyDir) * 0.5 + 0.5, 0.0, 1.0);

    vec3 hotTint = mix(vColor, vec3(0.95, 0.97, 1.0), 0.24 + 0.16 * spotlight + 0.24 * (1.0 - abs(rimMode - 0.5) * 2.0));
    vec3 jewelBody = vColor * (0.60 + 0.42 * innerCore) * facetShade;
    vec3 col = mix(jewelBody, hotTint, clamp(fresnel * 0.50 + (0.28 + 0.20 * spotlight) * emissiveBoost * 0.46, 0.0, 0.92));

    // Preserve pure bus chroma when dimmed without muddy grey wash
    col = mix(col, vColor * (0.46 + 0.28 * fresnel), dimAmount * 0.86);

    vec3 excess = max(col - vec3(0.86), vec3(0.0));
    col = col - excess + excess / (vec3(1.0) + excess * 1.50);
    col = clamp(col, 0.0, 1.0);

    // Tapered optical wake softens gracefully at grazing angles
    float wakeSoftness = mix(1.0, 0.32 + 0.68 * innerCore, smoothstep(0.65, 1.0, rimMode));
    float finalAlpha = clamp(alpha * wakeSoftness, 0.0, 0.97);
    if (finalAlpha <= 0.002) {
      discard;
    }

    gl_FragColor = vec4(col, finalAlpha);
    #include <colorspace_fragment>
  }
`;function Gs(i,u,v,p,h){const s=os[h],m={uColor:{value:new pt(i)},uCoreColor:{value:new pt(u)},uTime:{value:0},uSpeed:{value:v},uPhase:{value:p},uOpacity:{value:0},uBoost:{value:1},uRevealProgress:{value:1},uHighlight:{value:0},uReducedMotion:{value:0},uRadiusExpand:{value:0},uPulseA:{value:new Qa(.34,1,s.headSharpness,s.tailDecay)},uPulseB:{value:new Qa(.72,1,s.striationFreq,s.striationSpeed)}},T=new la({uniforms:m,vertexShader:ns,fragmentShader:Ls,transparent:!0,depthWrite:!1,blending:da,side:ca,toneMapped:!1});return T.customProgramCacheKey=()=>"pyrobot-optical-waveguide-v8",{material:T,uniforms:m}}function Hs(){const i={uColor:{value:new pt(pe.wifi)},uCoreColor:{value:new pt(Ie.wifi)},uOpacity:{value:0},uRevealProgress:{value:1},uHighlight:{value:0},uReducedMotion:{value:0},uPulsePhase:{value:0},uRadiusExpand:{value:0}},u=new la({uniforms:i,vertexShader:ns,fragmentShader:Ns,transparent:!0,depthWrite:!1,blending:da,side:ca,toneMapped:!1});return u.customProgramCacheKey=()=>"pyrobot-wifi-ring-v7",{material:u,uniforms:i}}function Ws(){const i=new la({vertexShader:rs,fragmentShader:Us,transparent:!0,depthWrite:!1,blending:da,side:ca,toneMapped:!1});return i.customProgramCacheKey=()=>"pyrobot-instanced-metal-v5",i}function $a(){const i=new la({vertexShader:rs,fragmentShader:Vs,transparent:!0,depthWrite:!1,blending:da,side:ca,toneMapped:!1});return i.customProgramCacheKey=()=>"pyrobot-instanced-optical-v5",i}function zs(i,u){const v=ot+1,p=xt+1,h=v*p,s=new Float32Array(h*3),m=new Float32Array(h*3);for(let H=0;H<h;H++)m[H*3+1]=1;const T=new es,x=new ia(s,3);x.setUsage(Dt);const S=new ia(m,3);return S.setUsage(Dt),T.setAttribute("position",x),T.setAttribute("normal",S),T.setAttribute("uv",i),T.setIndex(u),{geometry:T,positions:s,normals:m,posAttr:x,normAttr:S}}function qs(i){const u=_a+1,v=Mo+1,p=u*v,h=new Float32Array(p*3),s=new es,m=new ia(h,3);return m.setUsage(Dt),s.setAttribute("position",m),s.setIndex(i),s.boundingBox=new Ts,s.boundingSphere=new Is,{geometry:s,positions:h,posAttr:m}}function Qs(i,u){const v=u?.targetGroup??new tt;v.name="WiringHarness_Group";const p=u?.targetExplodedSignalGroup??new tt;p.name="ExplodedSignalFlow_Group",p.visible=!1;const h=u?.targetSignalHitProxies??[],s=i.icChipBlack,m=new Set,T=new Set,x=new Set,S=new Set,H=new Set,ne=new Set;let I=!1,xe=!1,C=!1,X=1;const he=typeof window<"u"&&typeof window.matchMedia=="function"?window.matchMedia("(prefers-reduced-motion: reduce)"):null;let mt=typeof u?.reducedMotion=="boolean"?u.reducedMotion:null,U=mt!==null?mt:!!he?.matches;const Ho=t=>{mt===null&&(U=t.matches)};he&&(typeof he.addEventListener=="function"?he.addEventListener("change",Ho):typeof he.addListener=="function"&&he.addListener(Ho));let Jt=null,ve=null,Wo=!1,eo=[],Ft=null;const fa=()=>{if(xe||I)return;xe=!0;const t=new tt;t.name="PowerLeads_Harness";const o=new Vo([new n(.036,.076,-.072),new n(.047,.08,-.054),new n(.048,.097,-.036),new n(.038,.092,-.02),new n(.038,.086,-.011)],!1,"catmullrom",.5),r=[{name:"PowerLead_Red_Pos",xOffset:.003,mat:i.wireRed},{name:"PowerLead_Black_Gnd",xOffset:-.003,mat:i.wireBlack}];for(const ie of r){const te=[new n(.036+ie.xOffset,.076,-.072),new n(.047+ie.xOffset*.6,.08,-.054),new n(.048+ie.xOffset*.5,.097,-.036),new n(.038+ie.xOffset,.092,-.02),new n(.038+ie.xOffset,.086,-.011)];t.add(No(te,.0017,ie.mat,ie.name))}t.add(dt([.0095,.0046,.006],[.048,.097,-.036],s,"PowerLead_CableTie",[.2,.25,0])),t.add(dt([.011,.0075,.0075],[.038,.089,-.016],s,"PowerLead_ShieldPlug")),v.add(t);const c=new tt;c.name="DupontBus_Harness";const y=[{label:"Navy",mat:i.wireNavy},{label:"Yellow",mat:i.wireYellow},{label:"Red",mat:i.wireRed},{label:"Black",mat:i.wireBlack}],P=.0023;y.forEach((ie,te)=>{const Q=(te-1.5)*P,vt=[new n(.022+Q,.095,.04),new n(.02+Q,.108,.014),new n(.018+Q,.125,-.014),new n(.023+Q,.152,-.022),new n(.026+Q,.156,-.026),new n(.026+Q,.145,-.028)];c.add(No(vt,.00105,ie.mat,`DupontRibbon_${ie.label}`))});const M=new Ba(.0108,.009,.0032);m.add(M),c.add(dt([.0108,.009,.0032],[.022,.091,.04],s,"DupontConnector_FreenoveEnd",void 0,M)),c.add(dt([.0108,.009,.0032],[.026,.146,-.028],s,"DupontConnector_UnoQEnd",void 0,M)),v.add(c);const g=new tt;g.name="CsiCameraFlex_Harness";const O=new Vo([new n(0,.08,.142),new n(0,.083,.12),new n(0,.104,.082),new n(0,.13,.032),new n(0,.1432,-.0045)],!1,"catmullrom",.5),b=new Ja(O,as,55e-5,ss,!1);b.scale(11,1,1),b.computeVertexNormals();const R=new _t(b,i.ribbonSilver);R.name="CsiFlexRibbon_Silver",R.castShadow=!0,R.receiveShadow=!0,g.add(R);const a=new Ba(.0124,.00135,.0042);m.add(a),g.add(dt([.0145,.0032,.0042],[0,.08,.142],s,"CsiZifLatch_Camera")),g.add(dt([.0124,.00135,.0042],[0,.0808,.1375],i.hcsr04BluePcb,"CsiStiffener_Camera",[-.14,0,0],a)),g.add(dt([.0124,.00135,.0042],[0,.1432,-.0015],i.hcsr04BluePcb,"CsiStiffener_UnoQ",void 0,a)),v.add(g);const f=new tt;f.name="EStopInterlock_Harness";const ae=new Vo([new n(-.008,.133,-.105),new n(-.026,.116,-.101),new n(-.049,.104,-.07),new n(-.049,.097,-.028),new n(-.04,.088,.007)],!1,"catmullrom",.5),w=Ka(ae,.00145,2.5,0,Go),Xe=Ka(ae,.00145,2.5,Math.PI,Go);f.add(No(w,.0012,i.wireRed,"EStopInterlock_Red",Go)),f.add(No(Xe,.0012,i.wireBlack,"EStopInterlock_Black",Go)),f.add(dt([.007,.006,.007],[-.008,.129,-.105],s,"EStop_StrainRelief")),f.add(dt([.0065,.0055,.0075],[-.04,.089,.007],s,"EStop_CutoffTerminalBoot")),v.add(f);const st=new tt;st.name="DrivePwmTrunk_Harness";const we=[[.008,.0865,.048],[.006,.076,.036],[.002,.068,.022],[-.004,.064,.008],[-.01,.062,-.008]],je=new Vo(we.map(([ie,te,Q])=>new n(ie,te,Q)),!1,"catmullrom",.5),lo=[{label:"LeftPwm",mat:i.wireYellow},{label:"RightPwm",mat:i.wireRed},{label:"Gnd",mat:i.wireBlack}],Po=.0019;lo.forEach((ie,te)=>{const Q=(te-1)*Po,vt=we.map(([wt,D,nt])=>new n(wt+Q,D,nt));st.add(No(vt,95e-5,ie.mat,`DrivePwm_${ie.label}`))}),st.add(dt([.0078,.0075,.0032],[.008,.0865,.048],s,"DrivePwm_ShieldHeaderPlug")),v.add(st),Ft={power:o,csi:O,servo:je,estop:ae},Oa()},Oa=()=>{if(Wo||I||!Ft)return;Wo=!0;const t=new tt;t.name="SignalPowerFlow_Group",t.visible=!1,Jt=t;const o=new sa(.0024,12,10);m.add(o);const r=[{curve:Ft.power,color:pe.power,speed:.72,phase:0,reverse:!1},{curve:Ft.csi,color:pe.csi,speed:.94,phase:.25,reverse:!1},{curve:Ft.servo,color:pe.pwm,speed:.68,phase:.5,reverse:!0},{curve:Ft.estop,color:pe.estop,speed:.82,phase:.75,reverse:!0}],c=r.length,y=new Float32Array(c*3),P=new Float32Array(c*4),M=new pt;for(let f=0;f<c;f++)M.set(r[f].color),y[f*3]=M.r,y[f*3+1]=M.g,y[f*3+2]=M.b,P[f*4]=.92,P[f*4+1]=1.25,P[f*4+2]=0,P[f*4+3]=0;const g=new xo(y,3);g.setUsage(Ma);const O=new xo(P,4);O.setUsage(Dt),o.setAttribute("aInstanceColor",g),o.setAttribute("aInstanceState",O);const b=$a();T.add(b);const R=new Aa(o,b,c);R.name="SignalPowerFlow_PulseBeads",R.castShadow=!1,R.receiveShadow=!1,R.frustumCulled=!1,R.renderOrder=3,R.userData.noShadow=!0,R.instanceMatrix.setUsage(Dt);const a=Uo();for(let f=0;f<c;f++)R.setMatrixAt(f,a);R.instanceMatrix.needsUpdate=!0,x.add(R),t.add(R),ve={mesh:R,stateArray:P,stateAttr:O},eo=r.map((f,ae)=>({slot:ae,curve:f.curve,speed:f.speed,phase:f.phase,reverse:f.reverse})),v.add(t)};u?.deferStaticHarness!==!0&&fa();const Da=new n,is=new ra,Fa=new n,ka=new ft;let zo=!0;const ls=()=>{if(Jt&&(Jt.visible=!1),!ve||zo)return;const t=Uo();for(let o=0;o<eo.length;o++)ve.mesh.setMatrixAt(eo[o].slot,t);ve.stateArray.fill(0),ve.mesh.instanceMatrix.needsUpdate=!0,ve.stateAttr.needsUpdate=!0,zo=!0},cs=(t,o,r)=>{if(I)return;const c=r===void 0?1:1-_.smoothstep(r,.14,.26);if(!(o&&c>.002)){ls();return}if(xe||fa(),Wo||Oa(),!Jt||!ve)return;Jt.visible=!0,zo=!1;const P=mt!==null?mt:he?he.matches:U;U=P;const M=.92*c,g=.35+.65*c;for(let O=0;O<eo.length;O++){const b=eo[O];let R;if(P)R=.5;else{const w=((t*b.speed+b.phase)%1+1)%1;R=Ot(w)}const a=b.reverse?1-R:R;b.curve.getPointAt(a,Da);const f=(P?.92:.84+.26*Math.sin(R*Math.PI))*g;Fa.set(f,f,f),ka.compose(Da,is,Fa),ve.mesh.setMatrixAt(b.slot,ka);const ae=b.slot*4;ve.stateArray[ae]=M,ve.stateArray[ae+1]=P?1.05:1.28,ve.stateArray[ae+2]=0,ve.stateArray[ae+3]=0}ve.mesh.instanceMatrix.needsUpdate=!0,ve.stateAttr.needsUpdate=!0};let yt=[],Ve=null,ye=null,me=null,j=null,Ge=null,re=null,_e=[];const La=.045,ds=[.18,.48,.78],fs=ot*xt*6,Na=t=>t*t*t*(t*(t*6-15)+10),pa=(t,o)=>{if(o>=.999)return 1;if(o<=t.revealStart)return 0;const r=_.clamp((o-t.revealStart)/Math.max(t.revealEnd-t.revealStart,.001),0,1);return Na(r)},to=(t,o,r)=>{if(t>=.999)return 1;if(t<=o)return 0;const c=_.clamp((t-o)/Math.max(r-o,.001),0,1);return Na(c)},qo=(t,o)=>{if(t.uniforms.uRevealProgress.value=o,o<=.001)t.tubeGeometry.setDrawRange(0,0);else if(o>=.999)t.tubeGeometry.setDrawRange(0,t.totalIndices);else{const r=Math.min(ot,Math.max(1,Math.ceil((o+.04)*ot)));t.tubeGeometry.setDrawRange(0,r*xt*6)}},kt=(t,o,r,c,y,P,M)=>{const g=r.length,O=new Float32Array(g*3),b=new Float32Array(g*4);for(let w=0;w<g;w++){const Xe=c(r[w]);O[w*3]=Xe.r,O[w*3+1]=Xe.g,O[w*3+2]=Xe.b,b[w*4]=0,b[w*4+1]=1,b[w*4+2]=0,b[w*4+3]=y}const R=new xo(O,3);R.setUsage(Ma);const a=new xo(b,4);a.setUsage(Dt),t.setAttribute("aInstanceColor",R),t.setAttribute("aInstanceState",a);const f=new Aa(t,o,g);f.name=P,f.castShadow=!1,f.receiveShadow=!1,f.frustumCulled=!1,f.renderOrder=M,f.userData.noShadow=!0,f.instanceMatrix.setUsage(Dt);const ae=Uo();for(let w=0;w<g;w++)f.setMatrixAt(w,ae);return f.instanceMatrix.needsUpdate=!0,ne.add(f),p.add(f),{mesh:f,stateArray:b,stateAttr:a,busBySlot:r,count:g}},Ao=()=>{if(C||I)return;C=!0;const t=new Rs({visible:!1,side:Es});H.add(t);const o=Fs(),r=new ia(o.uvs,2),c=new ja(o.indices,1),y=new ja(ks(),1),P=[new oe(0,-.004),new oe(.002,-.0056),new oe(.0041,-.008),new oe(.0052,-.01),new oe(.0054,-.0088),new oe(.0048,-.0044),new oe(.0035,.0018),new oe(.0018,.0082),new oe(0,.014)],M=new ya(P,8),g=M.toNonIndexed();M.dispose(),g.computeVertexNormals();const O=[new oe(0,.0048),new oe(.0025,.0066),new oe(.0018,.0098),new oe(8e-4,.0132),new oe(0,.0154)],b=new ya(O,8);b.computeVertexNormals();const R=[new oe(0,-.022),new oe(.0013,-.0176),new oe(.003,-.013),new oe(.0044,-.009),new oe(.0038,-.0052),new oe(0,-.004)],a=new ya(R,8);a.computeVertexNormals();const f=new Lo(.0062,.00145,12,24),ae=new Lo(.0042,72e-5,10,24),w=new Lo(.008,95e-5,10,28),Xe=new sa(.003,14,12);Xe.scale(1,1,.72),S.add(g),S.add(b),S.add(a),S.add(f),S.add(ae),S.add(w),S.add(Xe);const st=[{name:"ExplodedArc_Power74V_BatteryToShield",bus:"power",isPrimaryTelemetryArc:!0,baseOpacityScale:1,revealStart:.5,revealEnd:.74,fromId:"battery-pack",toId:"freenove-shield",fromExactAnchorId:"battery-power-exit",toExactAnchorId:"shield-power-term",fromOffset:[.022,-.006,.022],toOffset:[.036,-.002,-.028],arcColor:pe.power,coreColor:Ie.power,c1Offset:[-.018,.046,.112],c2Offset:[.008,.002,.105],speed:.56,phase:0},{name:"ExplodedArc_CsiVideo_CamToUnoQ",bus:"csi",isPrimaryTelemetryArc:!0,baseOpacityScale:1,revealStart:0,revealEnd:.27,fromId:"ai-camera",toId:"arduino-uno-q",fromExactAnchorId:"cam-csi-zif",toExactAnchorId:"unoq-csi-zif",fromOffset:[0,0,-.008],toOffset:[-.014,.002,.024],arcColor:pe.csi,coreColor:Ie.csi,c1Offset:[-.105,.044,.186],c2Offset:[-.01,.056,.194],speed:.76,phase:.125},{name:"ExplodedArc_SpiPwm_UnoQToShield",bus:"pwm",baseOpacityScale:.96,revealStart:.22,revealEnd:.46,fromId:"arduino-uno-q",toId:"freenove-shield",fromOffset:[.03,.002,-.022],toOffset:[.028,.004,-.022],arcColor:pe.pwm,coreColor:Ie.pwm,c1Offset:[.048,.018,-.036],c2Offset:[.056,.01,-.028],speed:.68,phase:.25},{name:"ExplodedArc_Ultrasonic_HeadToShield",bus:"ultrasonic",isPrimaryTelemetryArc:!0,baseOpacityScale:1,revealStart:.04,revealEnd:.3,fromId:"ultrasonic-head",toId:"freenove-shield",fromOffset:[0,-.011,-.002],toOffset:[.028,.004,.028],arcColor:pe.ultrasonic,coreColor:Ie.ultrasonic,c1Offset:[.098,-.018,.026],c2Offset:[.098,-.016,.014],speed:.72,phase:.375},{name:"ExplodedArc_NcInterlock_EStopToShield",bus:"estop",isPrimaryTelemetryArc:!0,baseOpacityScale:1,revealStart:.54,revealEnd:.78,fromId:"manual-stop",toId:"freenove-shield",fromExactAnchorId:"estop-nc-exit",toExactAnchorId:"shield-estop-nc",fromOffset:[0,-.027,0],toOffset:[-.038,.002,-.022],arcColor:pe.estop,coreColor:Ie.estop,c1Offset:[-.032,-.008,-.172],c2Offset:[.048,.034,-.178],speed:.62,phase:.625},{name:"ExplodedArc_PwmDrive_ShieldToMotorHub",bus:"pwm",isPrimaryTelemetryArc:!0,endpointMode:"motor-trunk",hideEndNode:!0,baseOpacityScale:.94,revealStart:.56,revealEnd:.73,fromId:"freenove-shield",toId:"tt-motors",fromOffset:[-.016,-.014,0],toOffset:[0,0,0],arcColor:pe.pwm,coreColor:Ie.pwm,c1Offset:[.008,-.042,-.046],c2Offset:[.014,-.066,-.016],speed:.64,phase:.72},{name:"ExplodedArc_PwmDrive_HubToMotorFL",bus:"pwm",endpointMode:"motor-branch",motorAnchorId:"tt-motor-fl",motorSide:-1,motorFront:1,hideStartNode:!0,dartScale:.84,baseOpacityScale:.84,revealStart:.76,revealEnd:.94,fromId:"tt-motors",toId:"tt-motor-fl",fromOffset:[0,0,0],toOffset:[0,0,0],arcColor:pe.pwm,coreColor:Ie.pwm,c1Offset:[-.03,.026,.034],c2Offset:[-.022,.02,.026],speed:.64,phase:.75},{name:"ExplodedArc_PwmDrive_HubToMotorFR",bus:"pwm",endpointMode:"motor-branch",motorAnchorId:"tt-motor-fr",motorSide:1,motorFront:1,hideStartNode:!0,dartScale:.84,baseOpacityScale:.84,revealStart:.76,revealEnd:.94,fromId:"tt-motors",toId:"tt-motor-fr",fromOffset:[0,0,0],toOffset:[0,0,0],arcColor:pe.pwm,coreColor:Ie.pwm,c1Offset:[.03,.026,.034],c2Offset:[.022,.02,.026],speed:.64,phase:.75},{name:"ExplodedArc_PwmDrive_HubToMotorRL",bus:"pwm",endpointMode:"motor-branch",motorAnchorId:"tt-motor-rl",motorSide:-1,motorFront:-1,hideStartNode:!0,dartScale:.84,baseOpacityScale:.84,revealStart:.8,revealEnd:.99,fromId:"tt-motors",toId:"tt-motor-rl",fromOffset:[0,0,0],toOffset:[0,0,0],arcColor:pe.pwm,coreColor:Ie.pwm,c1Offset:[-.03,-.026,-.034],c2Offset:[-.022,-.02,-.026],speed:.64,phase:.25},{name:"ExplodedArc_PwmDrive_HubToMotorRR",bus:"pwm",endpointMode:"motor-branch",motorAnchorId:"tt-motor-rr",motorSide:1,motorFront:-1,hideStartNode:!0,dartScale:.84,baseOpacityScale:.84,revealStart:.8,revealEnd:.99,fromId:"tt-motors",toId:"tt-motor-rr",fromOffset:[0,0,0],toOffset:[0,0,0],arcColor:pe.pwm,coreColor:Ie.pwm,c1Offset:[.03,-.026,-.034],c2Offset:[.022,-.02,-.026],speed:.64,phase:.25},{name:"ExplodedArc_PwmLedIr_ShieldToLedIr",bus:"pwm",baseOpacityScale:.9,revealStart:.58,revealEnd:.82,fromId:"freenove-shield",toId:"led-and-ir",fromExactAnchorId:"shield-led-ir-port",toExactAnchorId:"ledir-data-port",fromOffset:[0,-.004,.034],toOffset:[0,.006,-.008],arcColor:pe.pwm,coreColor:Ie.pwm,c1Offset:[-.012,-.01,.068],c2Offset:[-.032,-.004,.018],speed:.66,phase:.875}],we=[],je=[],lo=[];for(let l=0;l<st.length;l++){const W=st[l],G=W.hideStartNode?-1:we.length;W.hideStartNode||we.push(W.bus);const Z=W.hideEndNode?-1:we.length;W.hideEndNode||we.push(W.bus);const de=je.length;je.push(W.bus,W.bus),lo.push({startPortSlot:G,endPortSlot:Z,dartSlotBase:de})}const Po=we.length;we.push("wifi");const ie=je.length;je.push("wifi","wifi");const te=Ws(),Q=$a();H.add(te),H.add(Q);const vt=new pt("#5d6c82"),wt=new pt("#f0c050"),D={},nt={},co={},Ct={};for(let l=0;l<It.length;l++){const W=It[l],G=new pt(pe[W]),Z=new pt(Ie[W]);D[W]=W==="wifi"?G.clone():Z.clone().lerp(G,.76),nt[W]=G.clone(),co[W]=new pt("#ffffff").lerp(G,.4),Ct[W]=G.clone()}Ve={portFerrules:kt(f,te,we,()=>vt,.54,"ExplodedSignals_PortFerrules",2),portBrass:kt(ae,te,we,()=>wt,.94,"ExplodedSignals_PortBrassChamfers",2),portContactRings:kt(w,Q,we,l=>nt[l],.22,"ExplodedSignals_PortContactRings",3),portLeds:kt(Xe,Q,we,l=>D[l],0,"ExplodedSignals_PortJewelLeds",3),dartWakes:kt(a,Q,je,l=>Ct[l],1,"ExplodedSignals_PhotonDartWakes",2),dartCores:kt(g,Q,je,l=>D[l],0,"ExplodedSignals_PhotonDartCores",3),dartTips:kt(b,Q,je,l=>co[l],.5,"ExplodedSignals_PhotonDartTips",4),wifiPortSlot:Po,wifiDartSlotBase:ie},yt=st.map((l,W)=>{const G=new tt;G.name=l.name;const{geometry:Z,positions:de,normals:St,posAttr:z,normAttr:F}=zs(r,c);S.add(Z);const{material:fe,uniforms:it}=Gs(l.arcColor,l.coreColor,l.speed,l.phase,l.bus);H.add(fe);const Le=new _t(Z,fe);Le.name=`${l.name}_WaveguideTube`,Le.castShadow=!1,Le.receiveShadow=!1,Le.frustumCulled=!1,Le.renderOrder=1,Le.userData.noShadow=!0,G.add(Le);const{geometry:lt,positions:Se,posAttr:$}=qs(y);S.add(lt);const d=new _t(lt,t);d.name=`${l.name}_HitProxy`,d.visible=!1,d.castShadow=!1,d.receiveShadow=!1,d.frustumCulled=!1,d.userData.noShadow=!0,d.userData.isHitProxy=!0,d.userData.signalBus=l.bus,G.add(d),h.push(d),p.add(G);const e=lo[W],E={bus:l.bus,isPrimaryTelemetryArc:l.isPrimaryTelemetryArc,endpointMode:l.endpointMode??"standard",motorAnchorId:l.motorAnchorId,motorSide:l.motorSide,motorFront:l.motorFront,hideStartNode:l.hideStartNode,hideEndNode:l.hideEndNode,endNodeScale:l.endNodeScale??1,dartScale:l.dartScale??1,baseOpacityScale:l.baseOpacityScale,revealStart:l.revealStart,revealEnd:l.revealEnd,fromId:l.fromId,toId:l.toId,fromExactAnchorId:l.fromExactAnchorId,toExactAnchorId:l.toExactAnchorId,fromOffset:new n(...l.fromOffset),toOffset:new n(...l.toOffset),c1Offset:new n(...l.c1Offset),c2Offset:new n(...l.c2Offset),speed:l.speed,phase:l.phase,group:G,tubeGeometry:Z,totalIndices:fs,tubePositions:de,tubeNormals:St,tubePosAttr:z,tubeNormAttr:F,hitMesh:d,hitGeometry:lt,hitPositions:Se,hitPosAttr:$,waveguideMat:fe,uniforms:it,dartSlotBase:e.dartSlotBase,startPortSlot:e.startPortSlot,endPortSlot:e.endPortSlot,cachedP0:new n(NaN,NaN,NaN),cachedP3:new n(NaN,NaN,NaN),cachedMidpoint:new n,cachedArchScale:NaN,tubeCacheValid:!1};return qo(E,pa(E,X)),E}),ye=new tt,ye.name="ExplodedMotorManifold_4WayOctagonalBlock",ye.visible=!1;const qt=new na(.014,.014,.0072,8),fo=new na(.0108,.012,.0016,8),ke=new na(.012,.0112,.0012,8),Ro=new sa(.0054,14,10);Ro.scale(1,.62,1);const Xt=new Lo(.0154,95e-5,10,28);Xt.rotateX(Math.PI/2),S.add(qt),S.add(fo),S.add(ke),S.add(Ro),S.add(Xt);const jt=(l,W,G,Z,de,St,z)=>{const F=Z.length,fe=new Float32Array(F*3),it=new Float32Array(F*4);for(let $=0;$<F;$++)fe[$*3]=G.r,fe[$*3+1]=G.g,fe[$*3+2]=G.b,it[$*4]=.96,it[$*4+1]=1,it[$*4+2]=0,it[$*4+3]=de;const Le=new xo(fe,3);Le.setUsage(Ma);const lt=new xo(it,4);lt.setUsage(Dt),l.setAttribute("aInstanceColor",Le),l.setAttribute("aInstanceState",lt);const Se=new Aa(l,W,F);Se.name=St,Se.castShadow=!1,Se.receiveShadow=!1,Se.frustumCulled=!1,Se.renderOrder=z,Se.userData.noShadow=!0;for(let $=0;$<F;$++)Se.setMatrixAt($,Z[$]);return Se.instanceMatrix.needsUpdate=!0,ne.add(Se),{mesh:Se,stateArray:it,stateAttr:lt}},po=new ft().makeRotationY(Math.PI/8),mo=new ft().makeTranslation(0,.0044,0).multiply(po),Eo=new ft().makeTranslation(0,-.0042,0).multiply(po),Ko=new ft().makeTranslation(0,.0054,0),ba=new ft().makeTranslation(0,-.0048,0).scale(new n(.82,.82,.82)),xa=new ft,$o=jt(qt,te,vt,[po],.54,"ExplodedMotorManifold_OctagonalGunmetalBody",2),Jo=jt(fo,te,wt,[mo],.94,"ExplodedMotorManifold_BrassTopCap",2),ea=jt(ke,te,wt,[Eo],.94,"ExplodedMotorManifold_BrassBottomTrim",2),uo=jt(Ro,Q,D.pwm,[Ko,ba],0,"ExplodedMotorManifold_CobaltJewelCores",3),To=jt(Xt,Q,nt.pwm,[xa],.22,"ExplodedMotorManifold_CobaltContactRing",3);j={body:$o,brassCap:Jo,brassBase:ea,jewelCores:uo,contactRing:To};const Pt=new sa(.026,10,8);S.add(Pt),me=new _t(Pt,t),me.name="ExplodedMotorManifold_HitProxy",me.visible=!1,me.castShadow=!1,me.receiveShadow=!1,me.frustumCulled=!1,me.userData.noShadow=!0,me.userData.isHitProxy=!0,me.userData.signalBus="pwm",ye.add($o.mesh,Jo.mesh,ea.mesh,uo.mesh,To.mesh,me),h.push(me),p.add(ye),Ge=new tt,Ge.name="ExplodedWifiBeacon_UnoQRfCan",Ge.visible=!1;const ho=new Lo(La,.00225,14,56);ho.rotateX(Math.PI/2),S.add(ho),_e=[];for(let l=0;l<3;l++){const{material:W,uniforms:G}=Hs();H.add(W);const Z=new _t(ho,W);Z.name=`ExplodedWifiBeacon_PulseRing_${l}`,Z.castShadow=!1,Z.receiveShadow=!1,Z.frustumCulled=!1,Z.renderOrder=2,Z.userData.noShadow=!0,Ge.add(Z);const de=.4+l*.06,St=.58+l*.06;G.uRevealProgress.value=to(X,de,St),_e.push({mesh:Z,mat:W,uniforms:G,phaseOffset:l/3,revealStart:de,revealEnd:St})}const rt=new na(.046,.022,.064,12,1,!1);rt.computeBoundingBox(),rt.computeBoundingSphere(),S.add(rt),re=new _t(rt,t),re.name="ExplodedWifiBeacon_HitProxy",re.visible=!1,re.castShadow=!1,re.receiveShadow=!1,re.frustumCulled=!1,re.userData.noShadow=!0,re.userData.isHitProxy=!0,re.userData.signalBus="wifi",Ge.add(re),h.push(re),p.add(Ge)};u?.deferExplodedSignals===!1&&Ao();const He={power:{localPos:new n,valid:!1},csi:{localPos:new n,valid:!1},ultrasonic:{localPos:new n,valid:!1},pwm:{localPos:new n,valid:!1},estop:{localPos:new n,valid:!1},wifi:{localPos:new n,valid:!1}},ps={power:[0,.018,.018],csi:[-.014,.022,.012],ultrasonic:[.016,.02,.008],pwm:[.01,.022,.014],estop:[-.01,.02,-.016],wifi:[0,.018,0]},ma=()=>{He.power.valid=!1,He.csi.valid=!1,He.ultrasonic.valid=!1,He.pwm.valid=!1,He.estop.valid=!1,He.wifi.valid=!1},Ua=new n(0,1,0),ua=new n(0,.968,.25).normalize(),ha=new n(0,0,1),ms=new n(-.01,.006,-.022),us=new n(-.01,.056,-.022),hs=new n(0,.05,0),ee=new n,Lt=new n,Nt=new n,Y=new n,We=new n,Ut=new n,Vt=new n,Gt=new n,ut=new n,ht=new n,va=new n,Pe=new n,Co=new ra,Mt=new n,At=new n,Re=new n,Ht=new n,oo=new n,wa=new n,Xo=new n,Sa=new n,ao=new n,ga=new ra,Oe=new ra,at=new ft,so=new ft,ue=new n,ze={power:0,csi:0,ultrasonic:0,pwm:0,estop:0,wifi:0},qe={power:0,csi:0,ultrasonic:0,pwm:0,estop:0,wifi:0},no={power:0,csi:0,ultrasonic:0,pwm:0,estop:0,wifi:0};let ro=0,jo=0,Qo=0,io=Number.NaN;const Wt=(t,o,r,c,y,P)=>{if(o<0)return;const M=o*4;t.stateArray[M]=r,t.stateArray[M+1]=c,t.stateArray[M+2]=y,t.stateArray[M+3]=P},Ee=(t,o,r,c=r)=>{o<0||(t.portFerrules.mesh.setMatrixAt(o,r),t.portBrass.mesh.setMatrixAt(o,r),t.portContactRings.mesh.setMatrixAt(o,c),t.portLeds.mesh.setMatrixAt(o,r))},De=(t,o,r)=>{o<0||(t.dartCores.mesh.setMatrixAt(o,r),t.dartTips.mesh.setMatrixAt(o,r),t.dartWakes.mesh.setMatrixAt(o,r))},Te=(t,o,r,c,y,P,M,g,O,b)=>{o<0||(Wt(t.portFerrules,o,r,c,b,.54),Wt(t.portBrass,o,r,y,b,.94),Wt(t.portContactRings,o,g,O,b,.22),Wt(t.portLeds,o,P,M,b,0))},Fe=(t,o,r,c,y,P,M,g)=>{o<0||(Wt(t.dartCores,o,r,c,g,0),Wt(t.dartTips,o,y,P,g,.5),Wt(t.dartWakes,o,M,c*.7,g,1))},V={u0:.34,u1:.72,g0:1,g1:1,v0:1,v1:1,headSharpness:20,tailDecay:12,striationFreq:16,striationSpeed:2.5},Va=(t,o,r,c,y,P)=>{const M=1-y,g=M*M,O=y*y,b=g*M,R=3*g*y,a=3*M*O,f=O*y;P.set(b*t.x+R*o.x+a*r.x+f*c.x,b*t.y+R*o.y+a*r.y+f*c.y,b*t.z+R*o.z+a*r.z+f*c.z)},Yo=(t,o,r,c,y,P)=>{const M=1-y,g=3*M*M,O=6*M*y,b=3*y*y;P.set(g*(o.x-t.x)+O*(r.x-o.x)+b*(c.x-r.x),g*(o.y-t.y)+O*(r.y-o.y)+b*(c.y-r.y),g*(o.z-t.z)+O*(r.z-o.z)+b*(c.z-r.z)),P.lengthSq()<1e-10?P.set(0,1,0):P.normalize()};let Zo=!0;const zt=(t,o)=>{for(let r=0;r<t.count;r++)t.mesh.setMatrixAt(r,o);t.stateArray.fill(0),t.mesh.instanceMatrix.needsUpdate=!0,t.stateAttr.needsUpdate=!0},Ga=()=>{ye&&(ye.visible=!1,ye.scale.setScalar(0)),me&&(me.visible=!1),j&&(j.body.stateArray.fill(0),j.body.stateAttr.needsUpdate=!0,j.brassCap.stateArray.fill(0),j.brassCap.stateAttr.needsUpdate=!0,j.brassBase.stateArray.fill(0),j.brassBase.stateAttr.needsUpdate=!0,j.jewelCores.stateArray.fill(0),j.jewelCores.stateAttr.needsUpdate=!0,j.contactRing.stateArray.fill(0),j.contactRing.stateAttr.needsUpdate=!0)},Ha=()=>{p.visible=!1;for(let t=0;t<h.length;t++)h[t].visible=!1;if(!(!C||Zo)){for(let t=0;t<yt.length;t++){const o=yt[t];o.group.visible=!1,o.hitMesh.visible=!1,o.uniforms.uOpacity.value=0,o.uniforms.uRadiusExpand.value=0,qo(o,0),o.tubeCacheValid=!1}Ga(),Ge&&(Ge.visible=!1),re&&(re.visible=!1);for(let t=0;t<_e.length;t++){const o=_e[t];o.mesh.visible=!1,o.uniforms.uOpacity.value=0,o.uniforms.uRevealProgress.value=0,o.uniforms.uRadiusExpand.value=0}if(Ve){const t=Uo();zt(Ve.portFerrules,t),zt(Ve.portBrass,t),zt(Ve.portContactRings,t),zt(Ve.portLeds,t),zt(Ve.dartCores,t),zt(Ve.dartTips,t),zt(Ve.dartWakes,t)}Zo=!0}},vs=t=>{if(X=Number.isFinite(t)?_.clamp(t,0,1):1,!(!C||I)){if(X<=.002){Ha();return}for(let r=0;r<yt.length;r++){const c=yt[r],y=pa(c,X);qo(c,y)}for(let r=0;r<_e.length;r++){const c=_e[r];c.uniforms.uRevealProgress.value=to(X,c.revealStart,c.revealEnd)}}},ws=()=>X,Ss=t=>{mt=!!t,U=mt},gs=()=>U,bs=(t,o,r,c,y,P,M,g)=>{if(I){p.visible=!1,ma(),io=Number.NaN;return}const O=typeof M=="number"&&Number.isFinite(M),b=typeof g=="number"&&Number.isFinite(g);O&&b?X=Math.min(_.clamp(M,0,1),_.clamp(g,0,1)):O?X=_.clamp(M,0,1):b&&(X=_.clamp(g,0,1));const R=o&&r>.14&&X>.002;if(ma(),!R){io=Number.NaN,Qo=0;for(let d=0;d<It.length;d++){const e=It[d];ze[e]=0,qe[e]=0}Ha();return}C||Ao();const a=Ve;if(!a)return;p.visible=!0,Zo=!1;const f=Os(),ae=Ds(),w=Uo(),Xe=f.ringVerts,st=f.cos,we=f.sin,je=ae.ringVerts,lo=ae.cos,Po=ae.sin;U=mt!==null?mt:he?he.matches:U;const te=_.smoothstep(r,.14,.36),Q=te*(.35+.65*te),vt=_.smoothstep(r,.14,.65),wt=_.smoothstep(r,.14,.54),D=_.smoothstep(r,.22,.44);let nt=0,co=!1;if(Array.isArray(y)){const d=y;for(let e=0;e<d.length;e++){const E=Ya[d[e]];E!==void 0&&(nt|=1<<E,co=!0)}}else if(typeof y=="string"){const d=Ya[y];d!==void 0&&(nt=1<<d,co=!0)}const Ct=!Number.isFinite(io),qt=Ct?0:t-io,fo=!Ct&&qt<-1e-4,ke=Ct||fo||qt<=0?0:qt>.6?.016:Math.min(qt,.05);io=t;const Ro=(nt&32)!==0,Xt=!!P||Ro,jt=co||Xt,po=nt|(Xt?32:0);for(let d=0;d<It.length;d++){const e=It[d],E=1<<d,K=(po&E)!==0,k=(Qo&E)!==0,se=jt?K?1:-1:0;if(Ct)ze[e]=se,qe[e]=0,no[e]=Math.max(0,t);else{if(K&&!k&&!U)qe[e]=1;else if(U)qe[e]=0;else if(ke>0&&qe[e]>0){const A=qe[e]*Math.exp(-5.8*ke);qe[e]=A<.002?0:A}if(ke>0){const A=ze[e],Me=U?24:se>A?12.5:9.2,L=A+(se-A)*(1-Math.exp(-Me*ke));ze[e]=Math.abs(se-L)<.002?se:L}else U&&(ze[e]=se);if(fo)no[e]=Math.max(0,t);else if(ke>0&&!U){const A=ze[e],Me=Bt(A>0?A:0),L=Bt(A<0?-A:0),B=1+.16*Me-.18*L;no[e]+=ke*B}}}Qo=po;const mo=ze.wifi,Eo=Bt(mo>0?mo:0),Ko=Bt(mo<0?-mo:0),ba=.56+.2*Eo-.1*Ko;if(Ct||fo){const d=Math.max(0,t);ro=d*.56,jo=d*3.6}else ke>0&&!U&&(ro+=ke*ba,jo+=ke*(3.6+1.2*Eo));const xa=c("tt-motor-fl",We),$o=c("tt-motor-fr",Ut),Jo=c("tt-motor-rl",Vt),ea=c("tt-motor-rr",Gt),uo=xa&&$o&&Jo&&ea,To=!uo&&c("tt-motors",We),Pt=uo||To,ho=.01+.032*wt;if(uo){const d=.25*(We.x+Ut.x+Vt.x+Gt.x),e=.25*(We.z+Ut.z+Vt.z+Gt.z),E=.25*(We.y+Ut.y+Vt.y+Gt.y)-ho;ut.set(d,E,e)}else if(To){const d=_.clamp((r-.72)/.24,0,1),e=d<.5?4*d*d*d:1-Math.pow(-2*d+2,3)/2,E=.132+.056*e,K=.146+.028*e,k=We.x,se=We.y,A=We.z;We.set(k+.0032,se+.0025,A-.063),Ut.set(k+E-.0032,se+.0025,A-.063),Vt.set(k+.0032,se+.0025,A-K+.063),Gt.set(k+E-.0032,se+.0025,A-K+.063);const Me=k+E*.5,L=A-K*.5,B=.25*(We.y+Ut.y+Vt.y+Gt.y)-ho;ut.set(Me,B,L)}let rt=0;for(let d=0;d<yt.length;d++){const e=yt[d];let E=!1,K=!1;if(e.endpointMode==="standard"?(E=e.fromExactAnchorId&&c(e.fromExactAnchorId,ee)||c(e.fromId,ee,e.fromOffset),K=e.toExactAnchorId&&c(e.toExactAnchorId,Y)||c(e.toId,Y,e.toOffset)):e.endpointMode==="motor-trunk"?(E=c(e.fromId,ee,e.fromOffset),K=Pt,K&&Y.set(ut.x+.012,ut.y+.001,ut.z)):(E=Pt,K=Pt,Pt&&(ee.set(ut.x+(e.motorSide??0)*.0098,ut.y,ut.z+(e.motorFront??0)*.0098),e.motorAnchorId==="tt-motor-fr"?Y.copy(Ut):e.motorAnchorId==="tt-motor-rl"?Y.copy(Vt):e.motorAnchorId==="tt-motor-rr"?Y.copy(Gt):Y.copy(We))),!E||!K){e.group.visible=!1,e.hitMesh.visible=!1,Ee(a,e.startPortSlot,w),Ee(a,e.endPortSlot,w),Te(a,e.startPortSlot,0,0,0,0,0,0,0,0),Te(a,e.endPortSlot,0,0,0,0,0,0,0,0),De(a,e.dartSlotBase,w),De(a,e.dartSlotBase+1,w),Fe(a,e.dartSlotBase,0,0,0,0,0,0),Fe(a,e.dartSlotBase+1,0,0,0,0,0,0);continue}const k=pa(e,X);qo(e,k);const se=ee.distanceTo(Y);if(se<1e-4||k<=.002){e.group.visible=!1,e.hitMesh.visible=!1,Ee(a,e.startPortSlot,w),Ee(a,e.endPortSlot,w),Te(a,e.startPortSlot,0,0,0,0,0,0,0,0),Te(a,e.endPortSlot,0,0,0,0,0,0,0,0),De(a,e.dartSlotBase,w),De(a,e.dartSlotBase+1,w),Fe(a,e.dartSlotBase,0,0,0,0,0,0),Fe(a,e.dartSlotBase+1,0,0,0,0,0,0);continue}e.group.visible=!0,e.hitMesh.visible=k>.15;const A=ze[e.bus],Me=qe[e.bus],L=Bt(A>0?A:0),B=Bt(A<0?-A:0),ge=4*Me*(1-Me)*L,gt=1+.22*L-.74*B,Rt=1+.44*L+.18*ge-.8*B,vo=Math.min(1,Q*e.baseOpacityScale*gt);if(vo<=.003){e.group.visible=!1,e.hitMesh.visible=!1,e.uniforms.uOpacity.value=0,e.uniforms.uRadiusExpand.value=0,Ee(a,e.startPortSlot,w),Ee(a,e.endPortSlot,w),Te(a,e.startPortSlot,0,0,0,0,0,0,0,A),Te(a,e.endPortSlot,0,0,0,0,0,0,0,A),De(a,e.dartSlotBase,w),De(a,e.dartSlotBase+1,w),Fe(a,e.dartSlotBase,0,0,0,0,0,A),Fe(a,e.dartSlotBase+1,0,0,0,0,0,A);continue}const Ne=e.endpointMode==="motor-branch"?wt*(.45+.55*vt):Math.min(1,se/.32)*wt*(.28+.72*vt);if(Lt.copy(ee).lerp(Y,1/3).addScaledVector(e.c1Offset,Ne),Nt.copy(ee).lerp(Y,2/3).addScaledVector(e.c2Offset,Ne),!e.tubeCacheValid||Math.abs(ee.x-e.cachedP0.x)>=1e-5||Math.abs(ee.y-e.cachedP0.y)>=1e-5||Math.abs(ee.z-e.cachedP0.z)>=1e-5||Math.abs(Y.x-e.cachedP3.x)>=1e-5||Math.abs(Y.y-e.cachedP3.y)>=1e-5||Math.abs(Y.z-e.cachedP3.z)>=1e-5||Math.abs(Ne-e.cachedArchScale)>=1e-5){const N=e.tubePositions,le=e.tubeNormals,ce=e.hitPositions;let Ye=0,_o=0,aa=0,Oo=1/0,Do=1/0,Fo=1/0,Zt=-1/0,ko=-1/0,Kt=-1/0;for(let bt=0;bt<=ot;bt++){const go=bt/ot;if(Va(ee,Lt,Nt,Y,go,Mt),Yo(ee,Lt,Nt,Y,go,At),bt===0)Math.abs(At.y)<.9?oo.set(0,1,0):oo.set(1,0,0),Re.crossVectors(At,oo).normalize();else{const be=wa.dot(At);Re.copy(wa).addScaledVector(At,-be),Re.lengthSq()<1e-8?(Math.abs(At.y)<.9?oo.set(0,1,0):oo.set(1,0,0),Re.crossVectors(At,oo).normalize()):Re.normalize()}wa.copy(Re),Ht.crossVectors(At,Re);const bo=_s*(.86+.14*Math.sin(go*Math.PI));for(let be=0;be<Xe;be++){const Ze=st[be],Ke=we[be],$e=Re.x*Ze+Ht.x*Ke,Je=Re.y*Ze+Ht.y*Ke,et=Re.z*Ze+Ht.z*Ke;N[Ye++]=Mt.x+$e*bo,N[Ye++]=Mt.y+Je*bo,N[Ye++]=Mt.z+et*bo,le[_o++]=$e,le[_o++]=Je,le[_o++]=et}if((bt&1)===0)for(let be=0;be<je;be++){const Ze=lo[be],Ke=Po[be],$e=Mt.x+(Re.x*Ze+Ht.x*Ke)*Ca,Je=Mt.y+(Re.y*Ze+Ht.y*Ke)*Ca,et=Mt.z+(Re.z*Ze+Ht.z*Ke)*Ca;ce[aa++]=$e,ce[aa++]=Je,ce[aa++]=et,$e<Oo&&(Oo=$e),Je<Do&&(Do=Je),et<Fo&&(Fo=et),$e>Zt&&(Zt=$e),Je>ko&&(ko=Je),et>Kt&&(Kt=et)}bt===ot>>1&&e.cachedMidpoint.copy(Mt)}if(e.tubePosAttr.needsUpdate=!0,e.tubeNormAttr.needsUpdate=!0,e.hitPosAttr.needsUpdate=!0,e.hitGeometry.boundingBox&&e.hitGeometry.boundingSphere){const bt=Oo-1e-5,go=Do-1e-5,bo=Fo-1e-5,be=Zt+1e-5,Ze=ko+1e-5,Ke=Kt+1e-5;e.hitGeometry.boundingBox.min.set(bt,go,bo),e.hitGeometry.boundingBox.max.set(be,Ze,Ke);const $e=.5*(bt+be),Je=.5*(go+Ze),et=.5*(bo+Ke),za=be-$e,qa=Ze-Je,Xa=Ke-et;e.hitGeometry.boundingSphere.center.set($e,Je,et),e.hitGeometry.boundingSphere.radius=Math.sqrt(za*za+qa*qa+Xa*Xa)}e.cachedP0.copy(ee),e.cachedP3.copy(Y),e.cachedArchScale=Ne,e.tubeCacheValid=!0}if(e.isPrimaryTelemetryArc&&k>.45){const N=He[e.bus];N.localPos.copy(e.cachedMidpoint),N.valid=!0}const ct=no[e.bus];Bs(e.bus,ct,e.speed,e.phase,U,V),e.uniforms.uTime.value=U?0:ct,e.uniforms.uOpacity.value=vo,e.uniforms.uBoost.value=Rt,e.uniforms.uHighlight.value=A,e.uniforms.uReducedMotion.value=U?1:0,e.uniforms.uRadiusExpand.value=(86e-5*L+26e-5*ge-4e-4*B)*te,e.uniforms.uPulseA.value.set(V.u0,V.g0*D,V.headSharpness,V.tailDecay),e.uniforms.uPulseB.value.set(V.u1,V.g1*D,V.striationFreq,V.striationSpeed);const Ae=_.smoothstep(k,.58,.96)*D,Qe=U?0:Math.min(1,(V.u0<.14?(1-V.u0/.14)*V.g0:0)+(V.u1<.14?(1-V.u1/.14)*V.g1:0))*Ae*(1-.82*B),Yt=U?0:Math.min(1,(V.u0>.86?(V.u0-.86)/.14*V.g0:0)+(V.u1>.86?(V.u1-.86)/.14*V.g1:0))*Ae*(1-.82*B);e.endpointMode==="motor-trunk"&&(rt=Yt);const J=Math.min(.98,Q*(.96-.78*B)),q=.26+.28*L+.12*ge-.2*B,Ue=.32+.3*L+.12*ge-.22*B,Ce=Math.min(.98,D*(.96-.8*B)),Et=1.12+.56*L+.22*ge-.78*B,Io=Math.min(.96,D*(.76+.2*L+.08*ge-.62*B)),Bo=1.05+.6*L+.26*ge-.75*B,wo=.25+.75*te,So=(1+.16*L-.1*B)*wo*(U?.98:.96+.04*Math.sin(ct*3.6+e.phase*Be));if(e.startPortSlot>=0){const N=_.smoothstep(k,0,.12);if(N>.01&&J*N>.004){Yo(ee,Lt,Nt,Y,0,ao),ao.z<-.9999?Oe.set(1,0,0,0):Oe.setFromUnitVectors(ha,ao);const le=So*N;ue.set(le,le,le),at.compose(ee,Oe,ue);const ce=le*(1+.08*Qe);ue.set(ce,ce,ce),so.compose(ee,Oe,ue),Ee(a,e.startPortSlot,at,so),Te(a,e.startPortSlot,J*N,q,Ue,Ce*N,Et+.28*Qe,Math.min(.97,(Io+.16*Qe)*N),Bo+.52*Qe,A)}else Ee(a,e.startPortSlot,w),Te(a,e.startPortSlot,0,0,0,0,0,0,0,A)}if(e.endPortSlot>=0){const N=_.smoothstep(k,.86,.99);if(N>.01&&J*N>.004){Yo(ee,Lt,Nt,Y,1,ao),ao.z<-.9999?Oe.set(1,0,0,0):Oe.setFromUnitVectors(ha,ao);const le=k<.999?Math.sin(N*Math.PI)*.45*(1-.75*B)*D:0,ce=So*(e.endNodeScale??1)*N;ue.set(ce,ce,ce),at.compose(Y,Oe,ue);const Ye=ce*(1+.08*Yt+.06*le);ue.set(Ye,Ye,Ye),so.compose(Y,Oe,ue),Ee(a,e.endPortSlot,at,so),Te(a,e.endPortSlot,J*N,q,Ue,Ce*N,Et+.28*Yt+.3*le,Math.min(.97,(Io+.16*Yt+.18*le)*N),Bo+.52*Yt+.42*le,A)}else Ee(a,e.endPortSlot,w),Te(a,e.endPortSlot,0,0,0,0,0,0,0,A)}const Tt=(1+.2*L-.3*B)*e.dartScale*(.35+.65*D),ta=Math.min(.98,D*(.95+.04*L-.82*B)),oa=1+.56*L+.16*ge-.66*B,As=Math.min(.98,D*(.94+.05*L-.84*B)),Cs=1.22+.54*L+.16*ge-.88*B,Ps=Math.max(0,D*(.32+.26*L-.29*B));for(let N=0;N<2;N++){const le=e.dartSlotBase+N,ce=N===0?V.u0:V.u1,Ye=(N===0?V.g0:V.g1)*Ae,_o=N===0?V.v0:V.v1;if(!(D>.005&&ta>.004&&Ye>.035&&k>.58&&ce<=k-.008)){De(a,le,w),Fe(a,le,0,0,0,0,0,A);continue}Va(ee,Lt,Nt,Y,ce,Xo),Yo(ee,Lt,Nt,Y,ce,Sa),Sa.y<-.9999?ga.set(1,0,0,0):ga.setFromUnitVectors(Ua,Sa);const Oo=Math.sin(ce*Math.PI),Do=_.smoothstep(k-ce,0,.12),Fo=.72+.28*Math.min(1,Ye),Zt=(.76+.3*Oo)*Tt*Do*Fo,ko=U?1:.9+.16*_o;ue.set(Zt,Zt*ko,Zt),at.compose(Xo,ga,ue),De(a,le,at);const Kt=Math.min(1,Ye);Fe(a,le,ta*Kt,oa,As*Kt,Cs,Ps*Kt,A)}}const l=to(X,.7,.8),W=Pt&&l>.01&&Q>.005;if(ye&&me)if(W){ye.visible=!0,me.visible=l>.4;const d=ze.pwm,e=qe.pwm,E=Bt(d>0?d:0),K=Bt(d<0?-d:0),k=4*e*(1-e)*E,se=U?1:.97+.03*Math.sin(no.pwm*4+.72*Be)+.04*rt,A=(1+.14*E+.04*k-.1*K)*se*(.08+.92*l)*(.22+.78*te);if(ye.position.copy(ut),ye.quaternion.identity(),ye.scale.setScalar(A),j){const Me=Math.min(.98,Q*l*(.98-.8*K)),L=.26+.28*E+.12*k-.2*K,B=.32+.3*E+.12*k-.22*K,ge=Math.min(.98,D*l*(.96-.8*K)),gt=1.12+.56*E+.22*k+.36*rt-.78*K,Rt=Math.min(.98,D*l*(.86+.12*E+.12*rt-.7*K)),vo=1.1+.6*E+.26*k+.48*rt-.76*K,Ne=j.body.stateArray;Ne[0]=Me,Ne[1]=L,Ne[2]=d,Ne[3]=.54,j.body.stateAttr.needsUpdate=!0;const Qt=j.brassCap.stateArray;Qt[0]=Me,Qt[1]=B,Qt[2]=d,Qt[3]=.94,j.brassCap.stateAttr.needsUpdate=!0;const ct=j.brassBase.stateArray;ct[0]=Me,ct[1]=B,ct[2]=d,ct[3]=.94,j.brassBase.stateAttr.needsUpdate=!0;const Ae=j.jewelCores.stateArray;Ae[0]=ge,Ae[1]=gt,Ae[2]=d,Ae[3]=0,Ae[4]=ge,Ae[5]=gt,Ae[6]=d,Ae[7]=0,j.jewelCores.stateAttr.needsUpdate=!0;const Qe=j.contactRing.stateArray;Qe[0]=Rt,Qe[1]=vo,Qe[2]=d,Qe[3]=.22,j.contactRing.stateAttr.needsUpdate=!0}}else Ga();const G=to(X,.34,.72),Z=to(X,.34,.46),de=ze.wifi,St=qe.wifi,z=Eo,F=Ko,fe=4*St*(1-St)*z,it=r>.22,Le=D>.005&&G>.01&&(Xt||z>.003||it),lt=c("unoq-wifi-can",ht),Se=lt||c("arduino-uno-q",ht,ms),$=Le&&Se;if(Se&&((lt?c("unoq-wifi-can",va,hs):c("arduino-uno-q",va,us))?(Pe.subVectors(va,ht),Pe.lengthSq()>1e-8?Pe.normalize().lerp(ua,.72).normalize():Pe.copy(ua)):Pe.copy(ua),$&&G>.42&&(He.wifi.localPos.copy(ht).addScaledVector(Pe,.058),He.wifi.valid=!0)),Ge&&re)if(Ge.visible=$,re.visible=$&&G>.35,$){Pe.z<-.9999?Oe.set(1,0,0,0):Oe.setFromUnitVectors(ha,Pe),Pe.y<-.9999?Co.set(1,0,0,0):Co.setFromUnitVectors(Ua,Pe),re.position.copy(ht).addScaledVector(Pe,.032),re.quaternion.copy(Co);const d=_.smoothstep(r,.22,.42),e=.94*d,E=e+(1-e)*z-(e-.3*d)*F,K=.05+.014*z,k=.016,se=.048+.014*z,A=U?0:Math.sin(jo),Me=(ro*3%1+1)%1,L=U?0:Math.pow(1-Me,2.6),B=.35*(.5+.5*A)+.65*L,ge=.35+.65*D,gt=(.98+.16*z-.1*F+(.05+.07*z)*A)*(.15+.85*Z)*ge,Rt=Math.min(.98,D*Z*(E*1.12+.1*z));if(Z>.01&&Rt>.004){ue.set(gt,gt,gt),at.compose(ht,Oe,ue);const J=gt*(1+.09*B*(1-F));ue.set(J,J,J),so.compose(ht,Oe,ue),Ee(a,a.wifiPortSlot,at,so),Te(a,a.wifiPortSlot,Rt*(1-.8*F),.26+.28*z+.14*fe-.2*F,.32+.3*z+.14*fe-.22*F,Rt*(1-.8*F),1.24+.58*z+.24*fe-.84*F+(.14+.14*z)*(1-F)*B,Math.min(.97,Rt*(.86+.14*z+.08*fe+.1*L*(1-F)-.7*F)),1.2+.62*z+.28*fe-.8*F+.38*B*(1-F),de)}else Ee(a,a.wifiPortSlot,w),Te(a,a.wifiPortSlot,0,0,0,0,0,0,0,de);const vo=.78*(1+.2*z-.3*F)*ge,Ne=Math.min(.98,D*E*(.95+.05*z-.84*F)),Qt=1.14+.58*z+.18*fe-.74*F,ct=Math.min(.97,D*E*(.94+.05*z-.86*F)),Ae=1.3+.54*z+.18*fe-.9*F,Qe=Math.max(0,D*E*(.34+.26*z-.3*F));for(let J=0;J<2;J++){const q=a.wifiDartSlotBase+J;let Ue,Ce=1;const Et=J===0?1:.86;if(U)Ue=J===0?.34:.7;else{const oa=((ro+J/3)%1+1)%1;Ue=Ot(oa),Ce=$t(oa)}if(!(Ne>.004&&G>.26&&Ue<=G)){De(a,q,w),Fe(a,q,0,0,0,0,0,de);continue}const Bo=.01+Ue*se;Xo.copy(ht).addScaledVector(Pe,Bo);const wo=Math.sin(Ue*Math.PI),So=_.smoothstep(G-Ue,0,.14),Tt=(.76+.28*wo)*vo*So*(J===0?1:.88),ta=U?1:.9+.14*Ce;ue.set(Tt,Tt*ta,Tt),at.compose(Xo,Co,ue),De(a,q,at),Fe(a,q,Ne*Et,Qt,ct*Et,Ae,Qe*Et,de)}const Yt=(82e-5*z+24e-5*fe-38e-5*F)*D;for(let J=0;J<_e.length;J++){const q=_e[J],Ue=to(X,q.revealStart,q.revealEnd);if(Ue<=.002){q.mesh.visible=!1,q.uniforms.uOpacity.value=0,q.uniforms.uRevealProgress.value=0;continue}let Ce;U?Ce=ds[J]??.5:Ce=((ro+q.phaseOffset)%1+1)%1;const Et=1-Math.pow(1-Ce,2.15),Io=.009+Ce*se,wo=(k+Et*(K-k))/La,So=.76+.3*(1-Ce),Tt=Math.min(1,_.smoothstep(Ce,0,.08)*Math.pow(1-Ce,.92)*D*(E+.14*z));if(Tt<=.003){q.mesh.visible=!1,q.uniforms.uOpacity.value=0;continue}q.mesh.visible=!0,q.mesh.position.copy(ht).addScaledVector(Pe,Io),q.mesh.quaternion.copy(Co),q.mesh.scale.set(wo,So,wo),q.uniforms.uOpacity.value=Tt,q.uniforms.uRevealProgress.value=Ue,q.uniforms.uHighlight.value=de,q.uniforms.uReducedMotion.value=U?1:0,q.uniforms.uPulsePhase.value=Ce,q.uniforms.uRadiusExpand.value=Yt}}else{for(let d=0;d<_e.length;d++)_e[d].mesh.visible=!1,_e[d].uniforms.uOpacity.value=0;Ee(a,a.wifiPortSlot,w),Te(a,a.wifiPortSlot,0,0,0,0,0,0,0,de),De(a,a.wifiDartSlotBase,w),De(a,a.wifiDartSlotBase+1,w),Fe(a,a.wifiDartSlotBase,0,0,0,0,0,de),Fe(a,a.wifiDartSlotBase+1,0,0,0,0,0,de)}a.portFerrules.mesh.instanceMatrix.needsUpdate=!0,a.portFerrules.stateAttr.needsUpdate=!0,a.portBrass.mesh.instanceMatrix.needsUpdate=!0,a.portBrass.stateAttr.needsUpdate=!0,a.portContactRings.mesh.instanceMatrix.needsUpdate=!0,a.portContactRings.stateAttr.needsUpdate=!0,a.portLeds.mesh.instanceMatrix.needsUpdate=!0,a.portLeds.stateAttr.needsUpdate=!0,a.dartCores.mesh.instanceMatrix.needsUpdate=!0,a.dartCores.stateAttr.needsUpdate=!0,a.dartTips.mesh.instanceMatrix.needsUpdate=!0,a.dartTips.stateAttr.needsUpdate=!0,a.dartWakes.mesh.instanceMatrix.needsUpdate=!0,a.dartWakes.stateAttr.needsUpdate=!0},xs=(t,o)=>{if(I||!(t in He))return!1;if(C&&p.visible){const c=He[t];if(c.valid){const P=ps[t];return o.set(c.localPos.x+P[0],c.localPos.y+P[1],c.localPos.z+P[2]),p.updateWorldMatrix(!0,!1),p.localToWorld(o),!0}if(X<.99)return!1;const y=Za[t];return o.set(y[0],y[1],y[2]),p.updateWorldMatrix(!0,!1),p.localToWorld(o),!0}const r=Za[t];return o.set(r[0],r[1],r[2]),v.updateWorldMatrix(!0,!1),v.localToWorld(o),!0},ys=()=>C&&!I,Ms=()=>{I||(fa(),Ao())},Wa=()=>{if(C){C=!1,Zo=!0,io=Number.NaN,Qo=0,ro=0,jo=0;for(let t=0;t<It.length;t++){const o=It[t];ze[o]=0,qe[o]=0,no[o]=0}p.visible=!1,p.traverse(t=>{const o=t;o.isMesh&&o.geometry&&S.add(o.geometry)}),p.clear(),h.length=0,ma();for(const t of ne)t.dispose();for(const t of S)t.dispose();for(const t of H)t.dispose();ne.clear(),S.clear(),H.clear(),yt=[],Ve=null,ye=null,me=null,j=null,Ge=null,re=null,_e=[]}};return{group:v,explodedSignalGroup:p,signalHitProxies:h,setDataFlowReveal:vs,getDataFlowReveal:ws,setReducedMotion:Ss,isReducedMotion:gs,ensureBuilt:Ms,ensureExplodedBuilt:Ao,ensureExplodedSignals:Ao,isExplodedSignalsBuilt:ys,disposeExplodedSignals:Wa,updateSignalFlow:cs,updateExplodedSignalFlow:bs,getBusTelemetryAnchor:xs,dispose:()=>{if(!I){I=!0,he&&(typeof he.removeEventListener=="function"?he.removeEventListener("change",Ho):typeof he.removeListener=="function"&&he.removeListener(Ho)),Wa(),v.traverse(t=>{if(t.isMesh){const o=t;o.geometry&&m.add(o.geometry)}});for(const t of x)t.dispose();for(const t of m)t.dispose();for(const t of T)t.dispose();x.clear(),m.clear(),T.clear(),xe=!1,Wo=!1,zo=!0,ve=null,Ft=null,eo=[],Jt=null,v.visible=!1,v.clear()}}}}export{pe as SIGNAL_BUS_COLORS,Qs as buildWiringHarness};
