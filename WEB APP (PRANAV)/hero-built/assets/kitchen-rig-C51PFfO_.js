import{R as Y}from"./three-addons-BgFiUogd.js";import{G as $,d as Se,e as b,C as P,D as Xc,M as w,f as pe,g as Rs,V as de,h as le,S as Pe,A as Rt,B as Q,O as qc,I as he,c as Va,i as Ls,E as Es,j as Ds,L as fo,k as Zc,T as Fr,l as Hs,m as Ur,n as F,o as Vc,p as ha,q as Lr,F as ct,r as Kc,s as $c,t as Jc,u as Qc,v as jc,R as Er}from"./three-core-C9FGKQpY.js";const Jt=14,Ln=.048,Gt=1.18,Qt=.13,An=Qt-Gt*.5,el=Qt+Gt*.5,Bs=-Ln*.5,Gs=.4,Un=.36,uo=.46,tl=uo-Un*.5,Jr=-Ln,Bt=-.72,zs=.085,Dr=Bt+zs,Ns=.014,Hr=Jr-Ns,Ae=14.5,ee=el,$e=.08,$t=2.25,On=.76,As=Jt,zr=.175,Os=.016,la=6.95,Ka=-3.15,Ws=-5.6,ol=2.22,it=.9,Wn=.3,Fs={grill:{base:new P("#fb923c"),emissive:new P("#ea580c"),wash:new P("#f97316")},fryers:{base:new P("#facc15"),emissive:new P("#d97706"),wash:new P("#eab308")},prep:{base:new P("#38bdf8"),emissive:new P("#0284c7"),wash:new P("#0ea5e9")},pass:{base:new P("#34d399"),emissive:new P("#059669"),wash:new P("#10b981")},dish:{base:new P("#818cf8"),emissive:new P("#4f46e5"),wash:new P("#6366f1")}},Ie=()=>{};function al(e){const t=e.trim().toLowerCase();return t.includes("fryer")?"fryers":t.includes("prep")?"prep":t.includes("pass")||t.includes("expo")?"pass":t.includes("dish")||t.includes("wash")||t.includes("sink")?"dish":"grill"}function Je(e){let t=e>>>0;return()=>(t=t*1664525+1013904223>>>0,t/4294967296)}function Oe(e,t){if(typeof document>"u")return null;const o=document.createElement("canvas");o.width=e,o.height=t;const n=o.getContext("2d");return n?{canvas:o,ctx:n}:null}const z=new Map;let da=0;function nl(){for(const e of z.values())e.width=0,e.height=0;z.clear()}function zn(e,t,o,n){const r=z.get(e);if(r&&r.width===t&&r.height===o)return r;const i=Oe(t,o);return i?(n(i.ctx,i.canvas),z.set(e,i.canvas),i.canvas):null}const fa=16,Qr=16,jr=4,e0=12,t0=4;function po(e,t=fa){const o=Number.isFinite(t)&&t>=1?Math.floor(t):fa,n=Number.isFinite(e)&&e>=1?Math.floor(e):1;return Math.max(1,Math.min(n,o))}function te(e,t={}){const o=new $c(e);return o.generateMipmaps=!0,o.minFilter=Jc,o.magFilter=Qc,t.isColor&&(o.colorSpace=jc),t.wrap&&(o.wrapS=Er,o.wrapT=Er),t.repeatX!==void 0&&t.repeatY!==void 0&&o.repeat.set(t.repeatX,t.repeatY),t.anisotropy!==void 0&&(o.anisotropy=po(t.anisotropy,t.maxAnisotropy)),o.needsUpdate=!0,o}function pa(e,t,o,n,r){for(let i=0;i<r.length;i++){const l=r[i];e.fillStyle=l.fillStyle;const f=l.count,m=l.minSize,s=l.sizeJitter,u=l.fixedHeight;if(s===0){const p=u??m;for(let h=0;h<f;h++)e.fillRect(t()*o,t()*n,m,p)}else if(u!==void 0)for(let p=0;p<f;p++)e.fillRect(t()*o,t()*n,m+t()*s,u);else for(let p=0;p<f;p++){const h=m+t()*s;e.fillRect(t()*o,t()*n,h,h)}}}function Ys(e,t,o,n,r,i,l,f,m,s,u){const p=t-1,h=o-1,y=s!==void 0&&u!==void 0;for(let c=n;c<r;c++){const x=c-1+o&h,S=c+1&h,T=c*t,G=x*t,U=S*t;for(let C=0;C<t;C++){const O=C-1+t&p,I=C+1&p,A=T+C;let L=(i[T+I]-i[T+O])*l,R=(i[U+C]-i[G+C])*f;y&&(L+=s[A],R+=u[A]);const k=1/Math.sqrt(L*L+R*R+1),D=A*4;e[D]=Math.round((-L*k*.5+.5)*255),e[D+1]=Math.round((-R*k*.5+.5)*255),e[D+2]=Math.round((k*.5+.5)*255),e[D+3]=255}}}function o0(e,t,o,n,r,i,l,f,m){const s=e.createImageData(t,o);Ys(s.data,t,o,0,o,n,r,i,l,f,m),e.putImageData(s,0,0)}const a0=3.2;function ua(){return typeof performance<"u"&&typeof performance.now=="function"?performance.now():Date.now()}function Nr(){const e=globalThis;return typeof e.scheduler?.yield=="function"?e.scheduler.yield():new Promise(t=>setTimeout(t,0))}function sl(e,t=a0){let o=ua();return async()=>{if(e){const n=ua();await e();const r=ua();if(r-n>=.5){o=r;return}r-o>=t&&(await Nr(),o=ua());return}ua()-o>=t&&(await Nr(),o=ua())}}function n0(e){const t=e?128:256,o=e?"m":"d",n=z.get(`steel-albedo-${o}`)??null,r=z.get(`steel-rough-${o}`)??null,i=z.get(`steel-normal-${o}`)??null;return n&&r&&i&&n.width===t&&r.width===t&&i.width===t?{albedoCanvas:n,roughCanvas:r,normalCanvas:i}:null}function s0(e){const t=e?128:256,o=e?"m":"d",n=`steel-albedo-${o}`,r=`steel-rough-${o}`,i=`steel-normal-${o}`,l=t/1024,f=Oe(t,t),m=Oe(t,t),s=Oe(t,t);if(!f||!m||!s)return null;const u=Je(876761683),p=h=>{const y=new Float32Array(h*h);for(let c=0;c<y.length;c++)y[c]=u();return y};return{S:t,isMobile:e,resScale:l,scratchCount:e?550:1800,wipeCount:e?20:60,rand:u,albedoKey:n,roughKey:r,normalKey:i,albedoTarget:f,roughTarget:m,normalTarget:s,mottleCoarse:p(8),mottleMed:p(24),wearCoarse:p(6),wearMed:p(16),height:new Float32Array(t*t),albedoDelta:new Float32Array(t*t),roughDelta:new Float32Array(t*t)}}function r0(e,t,o){const{S:n,rand:r,height:i,albedoDelta:l,roughDelta:f}=e;for(let m=t;m<o;m++){const s=m*n,u=(r()-.5)*.034,p=(r()-.5)*.016,h=(r()-.5)*.016;for(let y=0;y<n;y++)i[s+y]=u+(r()-.5)*.105,l[s+y]=p+(r()-.5)*.013,f[s+y]=h+(r()-.5)*.012}}function i0(e,t){const{S:o,resScale:n,rand:r,height:i,albedoDelta:l,roughDelta:f}=e,m=o-1;for(let s=0;s<t;s++){const u=Math.floor(r()*o),p=Math.floor(r()*o),h=Math.max(4,Math.round((12+Math.floor(r()*130))*n)),y=r()<.5?-1:1,c=(.16+r()*.64)*y,x=c*.04,S=-c*.05,T=u*o,G=(u+(r()<.5?1:o-1)&m)*o,U=r()<.28;for(let C=0;C<h;C++){const O=(C+.5)/h,I=4*O*(1-O),A=p+C&m,L=T+A;if(i[L]+=c*I,l[L]+=x*I,f[L]+=S*I,U){const R=G+A;i[R]+=c*I*.22,l[R]+=x*I*.18}}}}function c0(e){const{S:t,resScale:o,wipeCount:n,rand:r,height:i,roughDelta:l}=e,f=t-1;for(let m=0;m<n;m++){const s=Math.floor(r()*t),u=Math.floor(r()*t),p=Math.max(6,Math.round((32+Math.floor(r()*96))*o)),h=(r()-.5)*.07,y=(r()<.5?-1:1)*(.06+r()*.12);for(let c=0;c<p;c++){const x=(c+.5)/p,S=4*x*(1-x),T=s+c&f,U=(Math.round(u+c*h)+t&f)*t+T;i[U]+=y*S,l[U]+=Math.abs(y)*S*.018}}}function rl(e){const t=s0(e);return t?(r0(t,0,t.S),i0(t,t.scratchCount),c0(t),t):null}function l0(e){const{S:t,albedoTarget:o,roughTarget:n}=e,r=f=>{const m=new Uint8Array(t),s=new Uint8Array(t),u=new Float32Array(t);for(let p=0;p<t;p++){const h=p/t*f,y=Math.floor(h)%f,c=h-Math.floor(h);m[p]=y,s[p]=(y+1)%f,u[p]=c*c*(3-2*c)}return{i0:m,i1:s,s:u}},i=new Float32Array(t),l=new Float32Array(t);for(let f=0;f<t;f++){const m=f/t,s=Math.min(Math.abs(m-.5),1-Math.abs(m-.5));i[f]=Math.exp(-(s*s*9))*.028,l[f]=Math.exp(-(s*s*11))}return{aImg:o.ctx.createImageData(t,t),rImg:n.ctx.createImageData(t,t),lut8:r(8),lut24:r(24),lut6:r(6),lut16:r(16),haloExpX:i,haloExpY:l}}function d0(e,t,o,n){const{S:r,isMobile:i,mottleCoarse:l,mottleMed:f,wearCoarse:m,wearMed:s,albedoDelta:u,roughDelta:p}=e,{aImg:h,rImg:y,lut8:c,lut24:x,lut6:S,lut16:T,haloExpX:G,haloExpY:U}=t,C=h.data,O=y.data,I=i?.37:.33,A=i?.55:.52,L=i?.435:.392,R=i?.088:.095;for(let k=o;k<n;k++){const D=U[k],X=k*r,q=c.i0[k]*8,re=c.i1[k]*8,W=c.s[k],oe=x.i0[k]*24,ie=x.i1[k]*24,xe=x.s[k],be=S.i0[k]*6,J=S.i1[k]*6,Ee=S.s[k],ce=T.i0[k]*16,De=T.i1[k]*16,Qe=T.s[k];for(let H=0;H<r;H++){const He=X+H,ue=He*4,je=c.i0[H],mo=c.i1[H],vo=c.s[H],jt=l[q+je]+(l[q+mo]-l[q+je])*vo,we=l[re+je]+(l[re+mo]-l[re+je])*vo,At=jt+(we-jt)*W,ke=x.i0[H],ze=x.i1[H],Ne=x.s[H],Re=f[oe+ke]+(f[oe+ze]-f[oe+ke])*Ne,Ot=f[ie+ke]+(f[ie+ze]-f[ie+ke])*Ne,ae=Re+(Ot-Re)*xe,We=.66+(At*.65+ae*.35)*.098,Me=F.clamp(We+u[He],.64,.78);C[ue]=Math.round(Me*204),C[ue+1]=Math.round(Me*211),C[ue+2]=Math.round(Me*222),C[ue+3]=255;const j=S.i0[H],yt=S.i1[H],et=S.s[H],Wt=m[be+j]+(m[be+yt]-m[be+j])*et,wo=m[J+j]+(m[J+yt]-m[J+j])*et,ma=Wt+(wo-Wt)*Ee,me=T.i0[H],Ft=T.i1[H],lt=T.s[H],eo=s[ce+me]+(s[ce+Ft]-s[ce+me])*lt,va=s[De+me]+(s[De+Ft]-s[De+me])*lt,dt=eo+(va-eo)*Qe,go=G[H]*D,ja=F.clamp(L+(ma*.62+dt*.38)*R+go+p[He],I,A),yo=Math.round(ja*255);O[ue]=yo,O[ue+1]=yo,O[ue+2]=yo,O[ue+3]=255}}}function il(e,t){e.albedoTarget.ctx.putImageData(t.aImg,0,0),e.roughTarget.ctx.putImageData(t.rImg,0,0)}function cl(e){const t=l0(e);d0(e,t,0,e.S),il(e,t)}function u0(e){const t=e.albedoTarget.canvas,o=e.roughTarget.canvas,n=e.normalTarget.canvas;return z.set(e.albedoKey,t),z.set(e.roughKey,o),z.set(e.normalKey,n),{albedoCanvas:t,roughCanvas:o,normalCanvas:n}}function ll(e){return o0(e.normalTarget.ctx,e.S,e.S,e.height,.18,.5,!0),u0(e)}function En(e,t,o,n,r=fa){const i=3.65*(Jt/4.2),l=3.8*(Gt/.96),f=po(n?t0:e0,r),m={wrap:!0,repeatX:i,repeatY:l,anisotropy:f,maxAnisotropy:r};return{albedoMap:te(e,{...m,isColor:!0}),roughnessMap:te(t,m),normalMap:te(o,m)}}function dl(e){const t=n0(e);if(t)return En(t.albedoCanvas,t.roughCanvas,t.normalCanvas,e);const o=rl(e);if(!o)return null;cl(o);const n=ll(o);return En(n.albedoCanvas,n.roughCanvas,n.normalCanvas,e)}async function ul(e,t){const o=n0(e);if(o)return En(o.albedoCanvas,o.roughCanvas,o.normalCanvas,e);const n=s0(e);if(!n)return null;await t();const r=e?64:32;for(let p=0;p<n.S;p+=r)r0(n,p,Math.min(n.S,p+r)),await t();const i=e?275:300;for(let p=0;p<n.scratchCount;p+=i)i0(n,Math.min(i,n.scratchCount-p)),await t();c0(n),await t();const l=l0(n);await t();const f=e?32:16;for(let p=0;p<n.S;p+=f){const h=Math.min(n.S,p+f);d0(n,l,p,h),await t()}n.albedoTarget.ctx.putImageData(l.aImg,0,0),await t(),n.roughTarget.ctx.putImageData(l.rImg,0,0),await t();const m=n.normalTarget.ctx.createImageData(n.S,n.S),s=e?64:32;for(let p=0;p<n.S;p+=s){const h=Math.min(n.S,p+s);Ys(m.data,n.S,n.S,p,h,n.height,.18,.46),await t()}n.normalTarget.ctx.putImageData(m,0,0);const u=u0(n);return En(u.albedoCanvas,u.roughCanvas,u.normalCanvas,e)}function f0(e){const t=e?128:256,o=e?64:128,n=e?"m":"d",r=z.get(`subway-albedo-${n}`)??null,i=z.get(`subway-normal-${n}`)??null,l=z.get(`subway-rough-${n}`)??null;return r&&i&&l&&r.width===t&&r.height===o?{albedoCanvas:r,normalCanvas:i,roughCanvas:l}:null}function p0(e){const t=e?128:256,o=e?64:128,n=e?"m":"d",r=`subway-albedo-${n}`,i=`subway-normal-${n}`,l=`subway-rough-${n}`,f=t/1024,m=Oe(t,o),s=Oe(t,o),u=Oe(t,o);if(!m||!s||!u)return null;const p=8,h=8,y=t/p,c=o/h,x=e?1:2,S=Je(1263096899),T=m.ctx,G=u.ctx;return T.fillStyle="#05070b",T.fillRect(0,0,t,o),G.fillStyle="rgb(246, 246, 246)",G.fillRect(0,0,t,o),{W:t,H:o,cols:p,rows:h,tileW:y,tileH:c,grout:x,resScale:f,glazeBarH:Math.max(1.5,Math.round(3.5*f)),bevel:Math.max(2.2,8.6*f),albedoKey:r,normalKey:i,roughKey:l,albedoTarget:m,normalTarget:s,roughTarget:u,rand:S,heightField:new Float32Array(t*o),tileTiltX:new Float32Array(t*o),tileTiltY:new Float32Array(t*o)}}function h0(e,t){const{W:o,H:n,resScale:r,albedoTarget:i,roughTarget:l,rand:f,heightField:m}=e,s=i.ctx,u=l.ctx,p=t?90:240,h=Math.max(1,1.2*r);pa(s,f,o,n,[{fillStyle:"rgba(3, 5, 8, 0.44)",count:p,minSize:h,sizeJitter:0},{fillStyle:"rgba(28, 36, 48, 0.22)",count:p,minSize:h,sizeJitter:0}]);const y=t?60:140;pa(u,f,o,n,[{fillStyle:"rgb(234, 234, 234)",count:y,minSize:h,sizeJitter:0},{fillStyle:"rgb(248, 248, 248)",count:y,minSize:h,sizeJitter:0}]);for(let c=0;c<m.length;c++)m[c]=f()*.024}function fl(e){const t=p0(e);return t?(h0(t,e),t):null}function m0(e,t,o){const{W:n,H:r,cols:i,tileW:l,tileH:f,grout:m,resScale:s,glazeBarH:u,bevel:p,albedoTarget:h,roughTarget:y,rand:c,heightField:x,tileTiltX:S,tileTiltY:T}=e,G=h.ctx,U=y.ctx;for(let C=t;C<o;C++){const O=C%2===1?l*.5:0;for(let I=-1;I<=i;I++){const A=Math.round(I*l+O),L=Math.round(C*f),R=A+Math.floor(m*.5),k=L+Math.floor(m*.5),D=Math.round(l-m),X=Math.round(f-m);G.strokeStyle="rgba(2, 4, 7, 0.82)",G.lineWidth=Math.max(1,2.2*s),G.strokeRect(R-.5,k-.5,D+1,X+1);const q=c(),re=Math.round(25+q*8+(c()-.5)*2),W=Math.round(31+q*9+(c()-.5)*2),oe=Math.round(42+q*11+(c()-.5)*2),ie=G.createLinearGradient(R,k,R,k+X);ie.addColorStop(0,`rgb(${re+8}, ${W+9}, ${oe+12})`),ie.addColorStop(.22,`rgb(${re+2}, ${W+3}, ${oe+4})`),ie.addColorStop(.55,`rgb(${re}, ${W}, ${oe})`),ie.addColorStop(1,`rgb(${Math.max(11,re-6)}, ${Math.max(14,W-7)}, ${Math.max(20,oe-8)})`),G.fillStyle=ie,G.fillRect(R,k,D,X);const xe=G.createLinearGradient(R,k+.5,R,k+.5+u*1.75);xe.addColorStop(0,"rgba(154, 176, 206, 0.20)"),xe.addColorStop(1,"rgba(154, 176, 206, 0.0)"),G.fillStyle=xe,G.fillRect(R+1,k+1,Math.max(0,D-2),u*1.75),G.fillStyle="rgba(3, 5, 9, 0.48)",G.fillRect(R+1,k+X-u-.5,Math.max(0,D-2),u);const be=Math.floor(30+c()*14);U.fillStyle=`rgb(${be}, ${be}, ${be})`,U.fillRect(R+1,k+1,Math.max(0,D-2),Math.max(0,X-2));const J=Math.max(2,Math.round(p*.45));if(D>J*2+2&&X>J*2+2){const ae=Math.max(24,be-5);U.fillStyle=`rgb(${ae}, ${ae}, ${ae})`,U.fillRect(R+J,k+J,D-J*2,X-J*2)}const Ee=(1.5+c()*1.6)*Math.PI,ce=(1.1+c()*1.3)*Math.PI,De=c()*Math.PI*2,Qe=c()*Math.PI*2,H=.032+c()*.02,He=(c()-.5)*.044,ue=(c()-.5)*.044,je=Math.max(0,R),mo=Math.min(n,R+D),vo=Math.max(0,k),jt=Math.min(r,k+X),we=Math.max(0,mo-je),At=1/Math.max(1,D),ke=1/Math.max(1,X),ze=new Float32Array(we),Ne=new Float32Array(we),Re=new Float32Array(we),Ot=new Float32Array(we);for(let ae=0;ae<we;ae++){const We=je+ae,Me=Math.min(We-R,R+D-1-We);ze[ae]=Math.min(1,Me/p);const j=(We-R)*At;Ne[ae]=Math.sin(j*Ee+De);const yt=j*2.1*Math.PI+Qe;Re[ae]=Math.sin(yt),Ot[ae]=Math.cos(yt)}for(let ae=vo;ae<jt;ae++){const We=Math.min(ae-k,k+X-1-ae),Me=Math.min(1,We/p),j=(ae-k)*ke,yt=Math.cos(j*ce+Qe),et=j*1.7*Math.PI,Wt=Math.cos(et),wo=Math.sin(et),ma=ae*n;for(let me=0;me<we;me++){const Ft=Math.min(ze[me],Me),lt=Ft*Ft*(3-2*Ft),eo=Re[me]*Wt-Ot[me]*wo,va=(Ne[me]*yt+.45*eo)*H*lt,dt=ma+je+me;x[dt]=.14+.82*lt+va,S[dt]=He*lt,T[dt]=ue*lt}}}}}function v0(e){const t=e.albedoTarget.canvas,o=e.normalTarget.canvas,n=e.roughTarget.canvas;return z.set(e.albedoKey,t),z.set(e.normalKey,o),z.set(e.roughKey,n),{albedoCanvas:t,normalCanvas:o,roughCanvas:n}}function pl(e){return o0(e.normalTarget.ctx,e.W,e.H,e.heightField,2.85,2.85,!0,e.tileTiltX,e.tileTiltY),v0(e)}function Dn(e,t,o,n,r=fa){const i=4.6*(Ae/4.2),l=1.75*(($t-$e)/.8),f=po(n?jr:Qr,r),m={wrap:!0,repeatX:i,repeatY:l,anisotropy:f,maxAnisotropy:r};return{map:te(e,{...m,isColor:!0}),normalMap:te(t,m),roughnessMap:te(o,m)}}function hl(e){const t=f0(e);if(t)return Dn(t.albedoCanvas,t.normalCanvas,t.roughCanvas,e);const o=fl(e);if(!o)return null;m0(o,0,o.rows);const n=pl(o);return Dn(n.albedoCanvas,n.normalCanvas,n.roughCanvas,e)}async function ml(e,t){const o=f0(e);if(o)return Dn(o.albedoCanvas,o.normalCanvas,o.roughCanvas,e);const n=p0(e);if(!n)return null;await t(),h0(n,e),await t();for(let f=0;f<n.rows;f++)m0(n,f,f+1),await t();const r=n.normalTarget.ctx.createImageData(n.W,n.H),i=32;for(let f=0;f<n.H;f+=i)Ys(r.data,n.W,n.H,f,Math.min(n.H,f+i),n.heightField,2.55,2.55,!0,n.tileTiltX,n.tileTiltY),await t();n.normalTarget.ctx.putImageData(r,0,0);const l=v0(n);return Dn(l.albedoCanvas,l.normalCanvas,l.roughCanvas,e)}function w0(e){const t=e?128:256,n=`walnut-albedo-${e?"m":"d"}`,r=Oe(t,t);if(!r)return null;const i=Je(1463897166),l=6,f=t/l,m=[[60,36,22],[72,44,26],[66,40,24],[80,49,30],[58,35,21],[76,46,28]],s=Array.from({length:l},(u,p)=>{const h=i()*Math.PI*2,y=i()*Math.PI*2,c=(4.5+i()*5)*(t/512),x=new Float32Array(t),S=new Float32Array(t);for(let T=0;T<t;T++){const G=T/t*Math.PI*2;x[T]=Math.sin(G+h)*c+Math.sin(G*2+y)*(c*.42),S[T]=Math.sin(G*3+h)*1.4}return{base:m[p%m.length],freqY:(.24+i()*.14)*(512/t),warpX:x,fiberX:S}});return{S:t,key:n,target:r,aImg:r.ctx.createImageData(t,t),rand:i,staveCount:l,staveH:f,staveParams:s}}function g0(e,t,o){const{S:n,aImg:r,rand:i,staveCount:l,staveH:f,staveParams:m}=e,s=r.data;for(let u=t;u<o;u++){const p=Math.min(l-1,Math.floor(u/f)),h=u-p*f,c=Math.min(h,f-1-h)<1?.84:1,x=m[p],S=u*n;for(let T=0;T<n;T++){const G=(h+x.warpX[T])*x.freqY,U=.5+.5*Math.sin(G),C=.5+.5*Math.sin(G*3.7+x.fiberX[T]),O=i()<.032?-.18:(i()-.5)*.05,I=(U*.68+C*.32-.5)*24+O*36,A=F.clamp(Math.round((x.base[0]+I)*c),54,94),L=F.clamp(Math.round((x.base[1]+I*.66)*c),32,58),R=F.clamp(Math.round((x.base[2]+I*.42)*c),19,35),k=(S+T)*4;s[k]=A,s[k+1]=L,s[k+2]=R,s[k+3]=255}}}function Hn(e,t){return te(e,{isColor:!0,wrap:!0,anisotropy:t?2:4})}function vl(e){const t=e?128:256,o=`walnut-albedo-${e?"m":"d"}`,n=z.get(o);if(n&&n.width===t&&n.height===t)return Hn(n,e);const r=w0(e);return r?(g0(r,0,r.S),r.target.ctx.putImageData(r.aImg,0,0),z.set(r.key,r.target.canvas),Hn(r.target.canvas,e)):null}async function wl(e,t){const o=e?128:256,n=`walnut-albedo-${e?"m":"d"}`,r=z.get(n);if(r&&r.width===o&&r.height===o)return Hn(r,e);const i=w0(e);if(!i)return null;await t();const l=e?32:16;for(let f=0;f<i.S;f+=l)g0(i,f,Math.min(i.S,f+l)),await t();return i.target.ctx.putImageData(i.aImg,0,0),z.set(i.key,i.target.canvas),Hn(i.target.canvas,e)}function y0(e,t,o,n,r){for(let i=n;i<r;i++){const l=1-i/(t-1),f=i*t,m=Math.sin(Math.pow(F.clamp(l,0,1),.72)*Math.PI),s=l>.08&&l<.94?1+.055*Math.sin(l*Math.PI*13)*Math.sin(l*Math.PI):1,u=.455*m*s,p=Math.sin(l*Math.PI),h=.022*(1-l*.72)+.004;for(let y=0;y<t;y++){const c=y/(t-1),x=Math.abs(c-.5),S=u-x;if(S<-.022)continue;const T=(f+y)*4,G=F.smoothstep(S,-.014,.016),U=Math.exp(-Math.pow(x/h,2));let C=0;const O=u>.01?x/u:1,I=Math.pow(O,1.35),L=1/Math.max(.004,.012*(1-O*.55)),R=1-O*.35;for(let xe=0;xe<6;xe++){const be=.12+xe*.135+I*(.24-xe*.018),J=(l-be)*L,Ee=Math.exp(-(J*J))*R;Ee>C&&(C=Ee)}const k=Math.min(1,U*.95+C*.72),D=(1-k)*(.5+.5*Math.sin(l*38+O*5)*Math.cos(x*28))*Math.min(1,Math.max(0,S)*10),X=F.clamp(.28+.58*(1-O*.75)*p+D*.22,0,1),q=(o()-.5)*6;let re=F.lerp(31,49,X)+q,W=F.lerp(90,124,X)+q,oe=F.lerp(34,44,X)+q*.5;re=F.lerp(re,86,k*.68),W=F.lerp(W,146,k*.68),oe=F.lerp(oe,64,k*.68);const ie=F.lerp(.84,1,F.smoothstep(S,0,.045));e[T]=F.clamp(Math.round(re*ie),0,255),e[T+1]=F.clamp(Math.round(W*ie),0,255),e[T+2]=F.clamp(Math.round(oe*ie),0,255),e[T+3]=Math.round(G*255)}}}function Yr(){const t=z.get("basil-albedo");if(t&&t.width===128&&t.height===128)return te(t,{isColor:!0,anisotropy:4});const o=Oe(128,128);if(!o)return null;const n=Je(1195724367),r=o.ctx.createImageData(128,128);return y0(r.data,128,n,0,128),o.ctx.putImageData(r,0,0),z.set("basil-albedo",o.canvas),te(o.canvas,{isColor:!0,anisotropy:4})}async function gl(e){const o=z.get("basil-albedo");if(o&&o.width===128&&o.height===128)return te(o,{isColor:!0,anisotropy:4});const n=Oe(128,128);if(!n)return null;const r=Je(1195724367),i=n.ctx.createImageData(128,128),l=16;for(let f=0;f<128;f+=l)y0(i.data,128,r,f,Math.min(128,f+l)),await e();return n.ctx.putImageData(i,0,0),z.set("basil-albedo",n.canvas),te(n.canvas,{isColor:!0,anisotropy:4})}function S0(e,t,o){const n=Je(1163284303);e.fillStyle="#f4efe4",e.fillRect(0,0,t,o),pa(e,n,t,o,[{fillStyle:"rgba(196, 184, 162, 0.22)",count:160,minSize:1,sizeJitter:2.5,fixedHeight:1},{fillStyle:"rgba(255, 253, 248, 0.28)",count:160,minSize:1,sizeJitter:2.5,fixedHeight:1}]),e.fillStyle="#b99a5b",e.fillRect(0,6,t,1.5),e.fillRect(0,o-7.5,t,1.5),e.fillStyle="rgba(185, 154, 91, 0.45)",e.fillRect(0,10,t,1),e.fillRect(0,o-11,t,1);const r=t*.5;e.strokeStyle="rgba(155, 130, 82, 0.55)",e.lineWidth=1,e.strokeRect(r-54,18,108,o-36)}function x0(e,t){const o=t*.5;e.save(),e.translate(o,33),e.strokeStyle="#4d5e38",e.lineWidth=1.1,e.beginPath(),e.moveTo(-11,2),e.quadraticCurveTo(0,-2.5,11,2),e.stroke(),e.fillStyle="#566b3c";for(const n of[-6,0,6])e.beginPath(),e.ellipse(n,-1,2.8,1.3,n*.04,0,Math.PI*2),e.fill();e.restore(),e.textAlign="center",e.fillStyle="#2b2a26",e.font="700 9px sans-serif",e.fillText("EXTRA VIRGIN",o,57),e.fillStyle="#4d4739",e.font="700 13.5px sans-serif",e.fillText("OLIVE OIL",o,74),e.fillStyle="#8a7a5c",e.font="400 5.5px sans-serif",e.fillText("COLD PRESSED · TUSCANY · 500ML",o,91)}function Xr(){const o=zn("oil-label",256,128,n=>{S0(n,256,128),x0(n,256)});return o?te(o,{isColor:!0,anisotropy:4}):null}async function yl(e){const n=z.get("oil-label");if(n&&n.width===256&&n.height===128)return te(n,{isColor:!0,anisotropy:4});const r=Oe(256,128);return r?(S0(r.ctx,256,128),await e(),x0(r.ctx,256),z.set("oil-label",r.canvas),te(r.canvas,{isColor:!0,anisotropy:4})):null}function M0(e,t,o){const n=e.createLinearGradient(0,0,0,t);n.addColorStop(0,"#35312e"),n.addColorStop(.55,"#2a2725"),n.addColorStop(.79,"#24211f"),n.addColorStop(.84,"#4b3e33"),n.addColorStop(1,"#43362c"),e.fillStyle=n,e.fillRect(0,0,t,t);const r=o?3:4;e.fillStyle="rgba(18, 16, 15, 0.16)";for(let i=0;i<t;i+=r)e.fillRect(0,i,t,1);e.fillStyle="rgba(104, 96, 88, 0.09)";for(let i=2;i<t;i+=r)e.fillRect(0,i,t,1)}function C0(e,t,o){const n=Je(1397575499);pa(e,n,t,t,[{fillStyle:"rgba(14, 12, 11, 0.42)",count:o?55:100,minSize:.8,sizeJitter:1.4},{fillStyle:"rgba(116, 102, 88, 0.24)",count:o?32:60,minSize:.8,sizeJitter:1.2}])}function Sl(e){const t=e?64:128,n=zn(`stoneware-albedo-${e?"m":"d"}`,t,t,r=>{M0(r,t,e),C0(r,t,e)});return n?te(n,{isColor:!0}):null}async function xl(e,t){const o=e?64:128,n=`stoneware-albedo-${e?"m":"d"}`,r=z.get(n);if(r&&r.width===o&&r.height===o)return te(r,{isColor:!0});const i=Oe(o,o);return i?(M0(i.ctx,o,e),await t(),C0(i.ctx,o,e),z.set(n,i.canvas),te(i.canvas,{isColor:!0})):null}function b0(e,t){const o=t/256;e.fillStyle="#dcd7cc",e.fillRect(0,0,t,t);const n=(r,i,l)=>{e.fillStyle=l,e.fillRect(r-i*.5,0,i,t)};n(t*.5,19*o,"#102341"),n(t*.5-21*o,8*o,"#102341"),n(t*.5+21*o,8*o,"#102341"),n(t*.5-32*o,Math.max(1,2*o),"#183158"),n(t*.5+32*o,Math.max(1,2*o),"#183158")}function T0(e,t,o){const n=Je(1279872581),r=t/256;e.fillStyle="rgba(255, 252, 245, 0.16)";for(let i=0;i<t;i+=4)e.fillRect(i,0,1,t),e.fillRect(0,i,t,1);e.fillStyle="rgba(130, 125, 114, 0.13)";for(let i=2;i<t;i+=4)e.fillRect(i,0,1,t),e.fillRect(0,i,t,1);pa(e,n,t,t,[{fillStyle:"rgba(162, 156, 144, 0.15)",count:o?70:140,minSize:6*r,sizeJitter:12*r,fixedHeight:1}])}function Ml(e){const t=e?128:256,n=zn(`towel-albedo-${e?"m":"d"}`,t,t,r=>{b0(r,t),T0(r,t,e)});return n?te(n,{isColor:!0,wrap:!0,anisotropy:e?2:4}):null}async function Cl(e,t){const o=e?128:256,n=`towel-albedo-${e?"m":"d"}`,r=z.get(n);if(r&&r.width===o&&r.height===o)return te(r,{isColor:!0,wrap:!0,anisotropy:e?2:4});const i=Oe(o,o);return i?(b0(i.ctx,o),await t(),T0(i.ctx,o,e),z.set(n,i.canvas),te(i.canvas,{isColor:!0,wrap:!0,anisotropy:e?2:4})):null}const ho=[{seed:1414087499,header:"#104 · GRILL PAN #2",accentColor:"#942327",lines:[{text:"2× RIBEYE",bold:!0},{text:"   MED-RARE · CHAR",bold:!1},{text:"1× SEAR DUCK",bold:!0},{text:"1× CHAR OCTOPUS",bold:!0},{text:"   NO ALLIUM",bold:!1},{text:"2× POMMES PUREE",bold:!0}],footer:"FIRE ON PASS",paperTop:"#dfd4bc",paperMid:"#d7c8aa",paperBottom:"#c4b28e"},{seed:1414087500,header:"#105 · FRY VAT #1",accentColor:"#9f4d0e",lines:[{text:"3× TRUFFLE FRITES",bold:!0},{text:"   EXTRA CRISPY",bold:!1},{text:"2× TEMPURA COD",bold:!0},{text:"1× CRISPY SHALLOT",bold:!0},{text:"   ALLERGY: NUT",bold:!1},{text:"2× BEIGNETS",bold:!0}],footer:"DROP · 3 MIN",paperTop:"#e3d8c1",paperMid:"#daccaf",paperBottom:"#c8b693"},{seed:1414087501,header:"#106 · EXPO PASS",accentColor:"#1d4a4b",lines:[{text:"TABLE 12 · VIP",bold:!0},{text:"   COURSE 2 READY",bold:!1},{text:"2× DRY-AGE STRIP",bold:!0},{text:"1× HALIBUT CRUDO",bold:!0},{text:"   SAUCE ON SIDE",bold:!1},{text:"4× WARM PLATES",bold:!0}],footer:"PICK UP NOW",paperTop:"#ded2b9",paperMid:"#d4c5a5",paperBottom:"#c1ae88"}];function _0(e,t,o,n,r){const i=ho.length,l=o/i,f=256,m=384,s=l/f,u=n/m,p=ho[t],h=Je(p.seed);e.save(),e.beginPath(),e.rect(t*l,0,l,n),e.clip(),e.translate(t*l,0),e.scale(s,u);const y=e.createLinearGradient(0,0,0,m);y.addColorStop(0,p.paperTop),y.addColorStop(.58,p.paperMid),y.addColorStop(1,p.paperBottom),e.fillStyle=y,e.fillRect(0,0,f,m),pa(e,h,f,m,[{fillStyle:"rgba(116, 96, 68, 0.13)",count:r?35:70,minSize:1.5,sizeJitter:2.5,fixedHeight:1.5},{fillStyle:"rgba(248, 240, 222, 0.13)",count:r?35:70,minSize:1.5,sizeJitter:2.5,fixedHeight:1.5}]);const c=e.createLinearGradient(0,0,0,34);c.addColorStop(0,"rgba(18, 15, 12, 0.42)"),c.addColorStop(.55,"rgba(18, 15, 12, 0.14)"),c.addColorStop(1,"rgba(18, 15, 12, 0.0)"),e.fillStyle=c,e.fillRect(0,0,f,34),e.strokeStyle="rgba(92, 74, 52, 0.46)",e.lineWidth=4,e.strokeRect(2,2,f-4,m-4),e.restore()}function P0(e,t,o,n){const r=ho.length,i=o/r,l=256,f=384,m=i/l,s=n/f,u=ho[t];e.save(),e.beginPath(),e.rect(t*i,0,i,n),e.clip(),e.translate(t*i,0),e.scale(m,s);const p=22;e.fillStyle=u.accentColor,e.fillRect(12,14+p,l-24,8),e.fillStyle="#111216",e.font="700 29px sans-serif",e.fillText(u.header,11,53+p,l-22),e.fillStyle="#111216",e.fillRect(12,61+p,l-24,4),e.fillStyle=u.accentColor,e.fillRect(12,67+p,l-24,2.5);for(let h=0;h<u.lines.length;h++){const y=u.lines[h];e.fillStyle=y.bold?"#111216":"#24252a",e.font=y.bold?"700 20px sans-serif":"400 18px sans-serif",e.fillText(y.text,11,94+p+h*33,l-22)}e.fillStyle="#111216",e.fillRect(12,286+p,l-24,4),e.fillStyle=u.accentColor,e.fillRect(12,297+p,l-24,44),e.fillStyle="#ede3cc",e.font="700 21px sans-serif",e.textAlign="center",e.fillText(u.footer,l*.5,326+p,l-36),e.textAlign="left",e.restore()}function bl(e){const t=e?128:256,o=e?64:128,r=zn(`ticket-atlas-${e?"m":"d"}`,t,o,i=>{for(let l=0;l<ho.length;l++)_0(i,l,t,o,e),P0(i,l,t,o)});return r?te(r,{isColor:!0,anisotropy:e?2:8}):null}async function Tl(e,t){const o=e?128:256,n=e?64:128,r=`ticket-atlas-${e?"m":"d"}`,i=z.get(r);if(i&&i.width===o&&i.height===n)return te(i,{isColor:!0,anisotropy:e?2:8});const l=Oe(o,n);if(!l)return null;for(let f=0;f<ho.length;f++)_0(l.ctx,f,o,n,e),await t(),P0(l.ctx,f,o,n),await t();return z.set(r,l.canvas),te(l.canvas,{isColor:!0,anisotropy:e?2:8})}function _l(e,t,o=.0092,n=0,r=1,i=.0018){const l=new le(e,t,6,12),f=l.attributes.position,m=l.attributes.uv,s=Math.max(e*.5,.001);for(let u=0;u<f.count;u++){const p=f.getX(u),h=F.clamp(p/s,-1,1),y=f.getY(u)-t*.5,c=Math.min(1,Math.max(0,-y/t)),x=-75e-5*Math.exp(-h*h*5.2)*Math.sin(Math.min(1,c/.18)*Math.PI),S=Math.pow(c,1.55)*o*.28,T=Math.pow(F.smoothstep(c,.34,1),1.85)*o*.72,G=(.35+.65*h*h)*Math.pow(c,2.35)*o*.16,U=h*Math.pow(c,2.1)*i,C=Math.pow(F.smoothstep(c,.52,1),2)*o*.16;f.setY(u,y+C),f.setZ(u,x+S+T+G+U),m&&m.setX(u,F.lerp(n,r,m.getX(u)))}return l.computeVertexNormals(),l}const gt=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,$a=`
varying vec3 vWorldPos;
varying vec2 vLocalUv;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vLocalUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`,Ja=`
uniform vec3 uColor;
uniform float uOpacity;
uniform float uMode;
uniform vec4 uParams;

varying vec2 vUv;

void main() {
  if (uOpacity <= 0.002) discard;

  float a = 0.0;
  if (uMode < 1.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    float inner = uParams.x;
    float dist;
    float edgeMask;
    if (uMode < 0.5) {
      float r = length(p);
      dist = r - inner;
      edgeMask = smoothstep(1.0, 0.62, r);
    } else {
      vec2 halfBox = vec2(inner, inner * 0.94);
      vec2 q = abs(p) - halfBox;
      dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      edgeMask = smoothstep(1.0, 0.68, max(abs(p.x), abs(p.y)));
    }
    float core = 1.0 - smoothstep(-0.05, 0.14, dist);
    float penumbra = exp(-max(dist, 0.0) * max(dist, 0.0) * 16.0) * 0.58;
    a = clamp((core * 0.85 + penumbra * 0.42) * edgeMask * uOpacity, 0.0, 1.0);
  } else if (uMode < 2.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    vec2 halfBox = vec2(0.72, 0.62);
    vec2 q = abs(p) - halfBox;
    float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float core = 1.0 - smoothstep(-0.04, 0.18, dist);
    float penumbra = exp(-max(dist, 0.0) * max(dist, 0.0) * 8.5) * 0.55;
    float edgeMask = smoothstep(1.0, 0.55, max(abs(p.x), abs(p.y)));
    a = clamp((core * 0.72 + penumbra * 0.48) * edgeMask * uOpacity, 0.0, 1.0);
  } else if (uMode < 3.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    float curlT = 1.0 - vUv.y;
    float softness = mix(0.14, 0.24, curlT);
    vec2 halfBox = vec2(0.76, 0.80);
    vec2 q = abs(p) - halfBox;
    float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float core = 1.0 - smoothstep(-0.04, softness, dist);
    float penumbra = exp(-max(dist, 0.0) * max(dist, 0.0) * mix(22.0, 11.0, curlT)) * 0.55;
    float edgeMask = smoothstep(1.0, 0.72, max(abs(p.x), abs(p.y)));
    float verticalWeight = mix(0.72, 1.0, curlT);
    a = clamp((core * 0.78 + penumbra * 0.42) * edgeMask * verticalWeight * uOpacity, 0.0, 1.0);
  } else {
    float d = 1.0 - vUv.y;
    float topTight = smoothstep(0.0, uParams.x, d) * exp(-d * uParams.y);
    float bottomFade = 1.0 - smoothstep(uParams.z, 1.0, d);
    float xMask = smoothstep(0.0, uParams.w, vUv.x) * smoothstep(0.0, uParams.w, 1.0 - vUv.x);
    a = clamp(topTight * bottomFade * xMask * uOpacity, 0.0, 1.0);
  }

  if (a <= 0.002) discard;
  gl_FragColor = vec4(uColor, a);
}
`,Fn=`
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uOpacity;
uniform float uMode;

varying vec2 vUv;

float sq(float x) {
  return x * x;
}

void main() {
  if (uOpacity <= 0.002) discard;

  vec3 col = uColor;
  float a = 0.0;

  if (uMode < 0.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    float xFall = exp(-p.x * p.x * 2.5) * (1.0 - smoothstep(0.64, 1.0, abs(p.x)));
    float fwd = vUv.y;
    float zFall = smoothstep(0.0, 0.16, fwd) * exp(-fwd * 3.6) * (1.0 - smoothstep(0.75, 1.0, fwd));
    a = clamp(xFall * zFall * uOpacity, 0.0, 1.0);
  } else if (uMode < 1.5) {
    float d = 1.0 - vUv.y;
    float vFall = smoothstep(0.0, 0.04, d) * exp(-d * 4.2) * (1.0 - smoothstep(0.82, 1.0, d));
    float xEdge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(0.0, 0.12, 1.0 - vUv.x);
    col = mix(uColor, uCoreColor, exp(-d * 6.0) * 0.45);
    a = clamp(vFall * xEdge * uOpacity, 0.0, 1.0);
  } else if (uMode < 2.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    float coneL = exp(-(sq((p.x + 0.36) * 1.95) + sq((p.y - 0.08) * 1.85)));
    float coneR = exp(-(sq((p.x - 0.36) * 1.95) + sq((p.y - 0.08) * 1.85)));
    float bridge = exp(-(sq(p.x * 1.35) + sq((p.y - 0.06) * 1.95))) * 0.36;
    float edgeMask = smoothstep(1.0, 0.62, max(abs(p.x), abs(p.y)));
    // Gently suppress +X (screen-left) half so left brushed stainless never clips toward white (SPEC §3.8)
    float leftSuppress = mix(1.0, 0.36, smoothstep(0.10, 0.85, p.x));
    float energy = (coneL + coneR + bridge) * edgeMask * leftSuppress;
    col = mix(uColor, uCoreColor, clamp(energy * 0.52, 0.0, 1.0));
    a = clamp(energy * uOpacity, 0.0, 0.15);
  } else {
    float d = max(1.0 - vUv.y, 0.0);
    float vFall = smoothstep(0.0, 0.055, d) * exp(-d * 1.98) * (1.0 - smoothstep(0.86, 1.0, d));
    float coneRadius = mix(0.082, 0.270, pow(max(d, 1e-4), 0.82));
    float dl = (vUv.x - 0.255) / coneRadius;
    float dr = (vUv.x - 0.745) / coneRadius;
    float coneL = exp(-dl * dl * 2.00);
    float coneR = exp(-dr * dr * 2.00);
    float dualCones = clamp(coneL + coneR, 0.0, 1.06);
    float hotScallop = (exp(-dl * dl * 4.8) + exp(-dr * dr * 4.8)) * exp(-d * 4.2);
    float ambientFill = 0.20 * exp(-d * 2.3);
    float edgeMask = smoothstep(0.0, 0.11, vUv.x) * smoothstep(0.0, 0.11, 1.0 - vUv.x);
    col = mix(uColor, uCoreColor, clamp(hotScallop * 0.66 + dualCones * 0.30, 0.0, 1.0));
    a = clamp((vFall * (ambientFill + 0.76 * dualCones) + hotScallop * 0.26) * edgeMask * uOpacity, 0.0, 0.40);
  }

  if (a <= 0.002) discard;
  gl_FragColor = vec4(col, a);
}
`,Us=`
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uOpacity;
uniform float uTime;
uniform float uCoolProgress;
uniform float uBounceMode;
uniform vec2 uTilePitch;
uniform float uTileOriginX;
uniform float uCoveHeight;

varying vec3 vWorldPos;
varying vec2 vLocalUv;

float sq(float x) {
  return x * x;
}

void main() {
  // Compute continuous world-space tile derivative widths in strictly uniform control flow
  // before any conditional branch or discard (prevents ANGLE HLSL X3595 & row-stagger spikes)
  float fwX = min((fwidth(vWorldPos.x) / max(uTilePitch.x, 0.001)) * 1.15, 0.24);
  float fwY = min((fwidth(vWorldPos.y) / max(uTilePitch.y, 0.001)) * 1.15, 0.24);

  float cool = clamp(uCoolProgress, 0.0, 1.0);
  float thermalShutoff = 1.0 - smoothstep(0.84, 0.995, cool);
  float effOpacity = uOpacity * thermalShutoff;
  if (effOpacity <= 0.002) discard;

  float shimmerDamp = mix(1.0, 0.18, cool);

  if (uBounceMode < 0.5) {
    // Dynamic flickering flame sway + rising warm heat shimmer across dark glazed subway tiles & splash lip
    float sway = (sin(uTime * 5.6 + vLocalUv.y * 4.8) * 0.022 + sin(uTime * 11.4 - vLocalUv.y * 7.2) * 0.008) * shimmerDamp;
    float spreadScale = mix(1.0, 1.24, cool);
    vec2 delta = vec2((vLocalUv.x - 0.5 + sway) * 1.62 * spreadScale, (vLocalUv.y - 0.38) * 1.44 * spreadScale);
    float r2 = dot(delta, delta);
    float core = exp(-r2 * 4.0);
    float midGlow = exp(-r2 * 1.48) * 0.64;
    float wideWash = exp(-r2 * 0.66) * 0.30;

    float lickSpeed = mix(1.0, 0.35, cool);
    float lick = 1.0 - 0.13 * shimmerDamp
      + 0.13 * shimmerDamp * sin(uTime * 9.8 * lickSpeed + vLocalUv.x * 14.0 - vLocalUv.y * 9.5)
      * cos(uTime * 6.3 * lickSpeed - vLocalUv.x * 7.5 + vLocalUv.y * 5.0);

    // Beveled dark subway tile running-bond grazing firelight glints (above hygienic stainless cove)
    float aboveCove = smoothstep(uCoveHeight - 0.003, uCoveHeight + 0.005, vWorldPos.y);
    float tileY = max(0.0, (vWorldPos.y - uCoveHeight) / max(uTilePitch.y, 0.001));
    float tileRow = floor(tileY);
    float tileV = fract(tileY);
    float rowStagger = (1.0 - mod(tileRow, 2.0)) * 0.5;
    float tileX = ((-vWorldPos.x + uTileOriginX) / max(uTilePitch.x, 0.001)) + rowStagger;
    float tileCol = floor(tileX);
    float tileU = fract(tileX);

    // Keep dark matte mortar grout lines quiet & derivative-antialiased so firelight gleams crisply
    // on glazed ceramic faces near center while smoothly calming steep grazing / far-left bevel shimmer
    vec3 viewVec = normalize(cameraPosition - vWorldPos);
    float wallNdotV = clamp(abs(viewVec.z), 0.0, 1.0);
    float grazingAA = 1.0 - smoothstep(0.24, 0.62, wallNdotV);
    float obliqueLeftAA = smoothstep(0.55, 1.55, vWorldPos.x);
    float bevelAtten = 1.0 - clamp(grazingAA * 0.84 + obliqueLeftAA * 0.52, 0.0, 0.94);

    float groutX = smoothstep(0.014, 0.054 + fwX, tileU) * smoothstep(0.014, 0.054 + fwX, 1.0 - tileU);
    float groutY = smoothstep(0.025, 0.090 + fwY, tileV) * smoothstep(0.025, 0.090 + fwY, 1.0 - tileV);
    float groutMask = mix(groutX * groutY, 0.72, (1.0 - bevelAtten) * 0.55);

    float bottomBevel = exp(-sq((tileV - 0.095) / 0.070));
    float topBevel = exp(-sq((tileV - 0.905) / 0.068)) * 0.30;
    float fireFacingSide = vWorldPos.x >= 0.0 ? (1.0 - tileU) : tileU;
    float sideBevel = exp(-sq((fireFacingSide - 0.065) / 0.048)) * smoothstep(0.04, 0.40, abs(vWorldPos.x));

    float tileHash = fract(sin(tileRow * 127.1 + tileCol * 311.7) * 43758.5453);
    float tileTiltVar = mix(1.0, 0.82 + 0.38 * tileHash, bevelAtten);
    float glazeBelly = 0.90 + 0.14 * sin(tileU * 3.14159265) * sin(tileV * 3.14159265);
    float bevelGrazing = (bottomBevel * 0.94 + topBevel + sideBevel * 0.66) * groutMask * tileTiltVar * bevelAtten;
    float rawTileMod = mix(0.03, 0.92 * tileTiltVar * glazeBelly + bevelGrazing, groutMask);
    float tileSurfaceMod = mix(0.56, rawTileMod, bevelAtten);

    float xFireProx = exp(-sq((vWorldPos.x + sway * 1.4) / 0.56));
    float xWideProx = exp(-sq((vWorldPos.x + sway * 1.4) / 0.92));
    float splashLipRibbon = exp(-sq((vWorldPos.y - uCoveHeight) / 0.0075)) * xFireProx * 0.64;
    float coveRiseBand = (1.0 - aboveCove) * smoothstep(0.0, 0.016, vWorldPos.y)
      * (0.42 + 0.58 * exp(-sq((vWorldPos.y - 0.022) / 0.026))) * xWideProx * 0.44;
    float coveBrushGrain = 0.88 + 0.12 * sin(vWorldPos.y * 560.0 + vWorldPos.x * 11.0);
    float stainlessSplashCatch = (splashLipRibbon + coveRiseBand) * coveBrushGrain;

    float edgeX = smoothstep(0.0, 0.18, vLocalUv.x) * smoothstep(0.0, 0.18, 1.0 - vLocalUv.x);
    float edgeY = smoothstep(0.0, 0.05, vLocalUv.y) * smoothstep(0.0, 0.24, 1.0 - vLocalUv.y);

    float tileEnergy = (core * 0.70 + midGlow * 0.50 + wideWash * 0.30) * tileSurfaceMod * aboveCove;
    float totalEnergy = (tileEnergy + stainlessSplashCatch) * edgeX * edgeY * lick;

    vec3 activeCol = mix(
      uColor,
      uCoreColor,
      clamp(core * 0.52 + bevelGrazing * 0.40 + splashLipRibbon * 0.68, 0.0, 1.0)
    );
    vec3 cooledCol = mix(vec3(0.40, 0.08, 0.018), vec3(0.58, 0.14, 0.032), clamp(core * 0.55 + splashLipRibbon * 0.35, 0.0, 1.0));
    vec3 col = mix(activeCol, cooledCol, smoothstep(0.0, 1.0, cool));

    float a = clamp(totalEnergy * effOpacity, 0.0, 0.52);
    if (a <= 0.002) discard;
    gl_FragColor = vec4(col, a);
    return;
  }

  if (uBounceMode > 1.5) {
    // Overhead commercial exhaust hood front stainless capture-lip firelight catchline
    float sway = (sin(uTime * 6.4) * 0.045 + cos(uTime * 11.2) * 0.018) * shimmerDamp;
    float xDist = vWorldPos.x + sway;
    float centerBand = exp(-sq(xDist / 0.35));
    float wideBand = exp(-sq(xDist / 0.64)) * 0.36;
    float lipRibbon = exp(-sq((vLocalUv.y - 0.46) / 0.24));
    float brushGrain = 0.87 + 0.09 * sin(vWorldPos.x * 420.0) + 0.04 * cos(vWorldPos.x * 890.0 + vLocalUv.y * 12.0);
    float flicker = 1.0 - 0.14 * shimmerDamp
      + 0.14 * shimmerDamp * sin(uTime * 10.2 + vWorldPos.x * 8.5) * cos(uTime * 7.1 - vWorldPos.x * 5.2);
    float edgeX = smoothstep(0.0, 0.14, vLocalUv.x) * smoothstep(0.0, 0.14, 1.0 - vLocalUv.x);
    float edgeY = smoothstep(0.0, 0.18, vLocalUv.y) * smoothstep(0.0, 0.22, 1.0 - vLocalUv.y);

    float energy = (centerBand + wideBand) * lipRibbon * brushGrain * edgeX * edgeY * flicker;
    vec3 activeCol = mix(uColor, uCoreColor, clamp(centerBand * 0.66 + lipRibbon * 0.24, 0.0, 1.0));
    vec3 cooledCol = mix(vec3(0.36, 0.075, 0.015), vec3(0.54, 0.125, 0.028), clamp(centerBand * 0.55, 0.0, 1.0));
    vec3 col = mix(activeCol, cooledCol, smoothstep(0.0, 1.0, cool));

    float a = clamp(energy * effOpacity, 0.0, 0.44);
    if (a <= 0.002) discard;
    gl_FragColor = vec4(col, a);
    return;
  }

  float pullIn = mix(1.0, 1.42, cool);
  float swayX = sin(uTime * 6.1) * 0.018 * shimmerDamp;
  float swayY = cos(uTime * 7.7) * 0.014 * shimmerDamp;
  vec2 p = vec2((vLocalUv.x - 0.5 + swayX) * 2.25 * pullIn, (vLocalUv.y - 0.44 + swayY) * 2.05 * pullIn);
  float r2 = dot(p, p);

  float brushGrain = 0.84
    + 0.095 * sin(vWorldPos.z * 360.0 + sin(vWorldPos.x * 15.5) * 1.3)
    + 0.045 * sin(vWorldPos.z * 820.0 - vWorldPos.x * 9.0)
    + 0.020 * cos(vWorldPos.z * 1440.0 + vWorldPos.x * 6.0);
  float leftAtten = mix(1.0, 0.22, smoothstep(0.16, 0.82, vWorldPos.x));

  float anisoStreak = exp(-(p.x * p.x * 2.25 + p.y * p.y * 7.8)) * 0.28;
  float corePool = exp(-r2 * 3.6) * 0.50;
  float outerBloom = exp(-r2 * 1.60) * 0.16;

  float flicker = 1.0 - 0.10 * shimmerDamp
    + 0.10 * shimmerDamp * sin(uTime * 11.2 + vLocalUv.x * 10.0) * cos(uTime * 8.4 + vLocalUv.y * 8.0);
  float edgeX = smoothstep(0.0, 0.20, vLocalUv.x) * smoothstep(0.0, 0.20, 1.0 - vLocalUv.x);
  float edgeY = smoothstep(0.0, 0.20, vLocalUv.y) * smoothstep(0.0, 0.20, 1.0 - vLocalUv.y);

  vec3 activeCol = mix(uColor, uCoreColor, clamp(corePool * 0.62 + anisoStreak * 0.34, 0.0, 1.0));
  vec3 cooledCol = mix(vec3(0.42, 0.085, 0.018), vec3(0.62, 0.15, 0.032), clamp(corePool * 0.55, 0.0, 1.0));
  vec3 col = mix(activeCol, cooledCol, smoothstep(0.0, 1.0, cool));
  float a = clamp((corePool + anisoStreak + outerBloom) * brushGrain * leftAtten * edgeX * edgeY * flicker * effOpacity, 0.0, 0.185);
  if (a <= 0.002) discard;

  gl_FragColor = vec4(col, a);
}
`,Pl=`
uniform float uTime;
uniform float uOpacity;
uniform float uActiveHeat;
uniform float uCoolProgress;
uniform float uResidualEmber;

varying vec2 vUv;

float sq(float x) {
  return x * x;
}

void main() {
  if (uOpacity <= 0.002) discard;

  float cool = clamp(uCoolProgress, 0.0, 1.0);
  // Strict 68 C smothered ceramic shutoff: guarantees zero lingering orange ring wash at cool = 1.0
  float coolGate = 1.0 - smoothstep(0.84, 0.995, cool);
  if (coolGate <= 0.001) discard;

  float activeGate = 1.0 - smoothstep(0.0, 0.66, cool);
  float activeHeat = clamp(uActiveHeat, 0.0, 1.2) * activeGate;
  float residualEmber = clamp(uResidualEmber, 0.0, 1.0) * coolGate;
  if (activeHeat <= 0.002 && residualEmber <= 0.002) discard;

  // Metric coordinates over the recessed 0.388 x 0.348 m Schott Ceran ceramic glass
  // (Ø 0.24 m active induction coil zone = 0.12 m radius around skillet base)
  vec2 localM = (vUv - 0.5) * vec2(0.388, 0.348);
  float rM = length(localM);
  float ang = atan(localM.y, localM.x);

  // Outer Schott Ceran glass cools faster than the insulated skillet-contact coil ring (482°C -> 68°C dark ceramic)
  float coreSigma = mix(0.0108, 0.0068, cool);
  float haloSigma = mix(0.025, 0.0125, cool);
  float ringCore = exp(-sq((rM - 0.112) / coreSigma));
  float innerContact = exp(-sq((rM - 0.097) / mix(0.0075, 0.0052, cool))) * mix(0.36, 0.18, cool);
  float ringHalo = exp(-sq((rM - 0.109) / haloSigma)) * mix(0.46, 0.20, cool);
  float innerCut = smoothstep(0.079, 0.094, rM);
  float outerCut = 1.0 - smoothstep(mix(0.137, 0.123, cool), mix(0.159, 0.138, cool), rM);
  float touchClear = 1.0 - smoothstep(0.76, 0.87, vUv.y);
  float geomMask = innerCut * outerCut * touchClear;
  if (geomMask <= 0.002) discard;

  // Realistic commercial induction coil thermal pulse while active (482°C) + convective shimmer calming cleanly to 68°C
  float pulseFade = 1.0 - smoothstep(0.0, 0.72, cool);
  float activePulse = 1.0 + (0.075 * sin(uTime * 2.70) + 0.032 * sin(uTime * 6.05 + 0.85)) * pulseFade;
  float shimmerSpeed = mix(6.0, 1.15, cool);
  float shimmerWave = sin(ang * 5.0 + uTime * shimmerSpeed - rM * 62.0)
    * cos(ang * 3.0 - uTime * (shimmerSpeed * 0.72) + rM * 44.0);
  float shimmerMod = 1.0 + shimmerWave * mix(0.18, 0.025, cool);
  float shimmerBand = exp(-sq((rM - 0.117) / 0.017)) * (0.5 + 0.5 * shimmerWave);

  // Physical blackbody cool-down tint: incandescent flame-orange (482°C) -> cherry-red -> dull ember -> dark Schott Ceran
  vec3 hotCoreCol = mix(vec3(0.95, 0.22, 0.032), vec3(1.0, 0.45, 0.105), clamp(ringCore * 0.74 + innerContact * 0.22, 0.0, 1.0));
  vec3 midCoolCol = mix(vec3(0.70, 0.105, 0.018), vec3(0.86, 0.21, 0.040), ringCore * 0.56);
  vec3 activeCol = mix(hotCoreCol, midCoolCol, smoothstep(0.0, 0.62, cool));

  vec3 warmEmberCol = mix(vec3(0.52, 0.080, 0.015), vec3(0.74, 0.155, 0.032), ringCore * 0.48);
  vec3 darkEmberCol = mix(vec3(0.20, 0.024, 0.005), vec3(0.34, 0.048, 0.010), ringCore * 0.38);
  vec3 emberCol = mix(warmEmberCol, darkEmberCol, smoothstep(0.16, 0.92, cool));

  float emberBreath = 0.94 + 0.06 * sin(uTime * mix(2.0, 0.95, cool));

  vec3 activeRgb = activeCol * (ringCore * 0.80 + innerContact * 0.32 + ringHalo * 0.42 + shimmerBand * 0.16)
    * activePulse * shimmerMod * activeHeat * 0.43;
  vec3 emberRgb = emberCol * (ringCore * 0.54 + innerContact * 0.18 + ringHalo * 0.24 + shimmerBand * 0.04)
    * emberBreath * residualEmber * 0.23;

  vec3 finalCol = (activeRgb + emberRgb) * geomMask;
  float peak = max(finalCol.r, max(finalCol.g, finalCol.b));
  if (peak * uOpacity <= 0.002) discard;

  gl_FragColor = vec4(finalCol, uOpacity);
}
`,qr=`
uniform float uSurfaceMode;
uniform float uOpacity;
uniform float uTime;
uniform float uRobotZ;
uniform float uFireIntensity;
uniform float uCoolProgress;
uniform float uBezelHeat;
uniform vec3 uFireDirection;
uniform vec3 uFireOrigin;
uniform vec2 uInductionCenter;
uniform vec2 uInductionHalfSize;
uniform vec3 uSteelTint;
uniform vec3 uHoodCoolTint;
uniform vec3 uFireColor;
uniform vec3 uFireCoreColor;

varying vec3 vWorldPos;
varying vec2 vLocalUv;

float sq(float x) {
  return x * x;
}

void main() {
  if (uOpacity <= 0.002) discard;

  float cool = clamp(uCoolProgress, 0.0, 1.0);
  float thermalShutoff = 1.0 - smoothstep(0.84, 0.995, cool);
  float shimmerDamp = mix(1.0, 0.20, cool);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(V.y, 0.0, 1.0);

  if (uSurfaceMode < 0.5) {
    // Schott Ceran black ceramic-glass Fresnel sheen + cool-neutral 4200K overhead under-hood reflection
    float fresnel = mix(0.055, 0.25, pow(max(1.0 - ndv, 0.0), 2.30));

    float hoodSpecL = exp(-(sq((vLocalUv.x - 0.24) * 3.7) + sq((vLocalUv.y - 0.68) * 3.1)));
    float hoodSpecR = exp(-(sq((vLocalUv.x - 0.76) * 3.7) + sq((vLocalUv.y - 0.68) * 3.1)));
    float diagonalGlint = exp(-sq(((vLocalUv.x - 0.5) * 0.9 + (vLocalUv.y - 0.5) * 0.65 - 0.06) * 4.8)) * 0.14;

    float sway = sin(uTime * mix(6.8, 2.2, cool) + vLocalUv.y * 5.0) * 0.025 * shimmerDamp;
    vec2 fireP = vec2((vLocalUv.x - 0.5 + sway) * 2.25, (vLocalUv.y - 0.50) * 2.15);
    float fireR2 = dot(fireP, fireP);
    float fireCore = exp(-fireR2 * 5.0);
    float fireHalo = exp(-fireR2 * 1.80) * 0.54;
    float fireFlicker = 1.0 - 0.12 * shimmerDamp
      + 0.12 * shimmerDamp * sin(uTime * 10.6 + vLocalUv.x * 13.0) * cos(uTime * 7.9 - vLocalUv.y * 9.0);
    float fireAmt = clamp(uFireIntensity, 0.0, 1.35) * fireFlicker * thermalShutoff;

    float edgeDist = min(min(vLocalUv.x, 1.0 - vLocalUv.x), min(vLocalUv.y, 1.0 - vLocalUv.y));
    float bezelRim = exp(-sq((edgeDist - 0.024) / 0.012)) * smoothstep(0.003, 0.014, edgeDist);
    float bezelHalo = exp(-sq((edgeDist - 0.042) / 0.036)) * smoothstep(0.004, 0.022, edgeDist);
    float bezelCenterBias = 0.56 + 0.44 * exp(-sq((vLocalUv.x - 0.5) * 2.0));
    float bezelThermal = clamp(uBezelHeat, 0.0, 1.25) * fireFlicker * thermalShutoff;

    // Quiet, dark Schott Ceran ceramic gloss persists cleanly at 68°C with warm overhead under-hood sheen
    vec3 glassColor = uSteelTint * (fresnel * 0.36 + diagonalGlint * 0.38)
      + uHoodCoolTint * ((hoodSpecL + hoodSpecR) * (0.108 + 0.125 * fresnel) + bezelRim * 0.048);
    vec3 activeFireCol = mix(uFireColor, uFireCoreColor, clamp(fireCore * 0.72, 0.0, 1.0));
    vec3 cooledFireCol = mix(vec3(0.42, 0.09, 0.018), vec3(0.60, 0.14, 0.032), clamp(fireCore * 0.55, 0.0, 1.0));
    vec3 fireTint = mix(activeFireCol, cooledFireCol, cool);
    vec3 bezelHotCol = mix(uFireColor, uFireCoreColor, clamp(bezelRim * 0.65, 0.0, 1.0));
    vec3 bezelCoolCol = vec3(0.46, 0.095, 0.018);
    vec3 bezelGlowCol = mix(bezelHotCol, bezelCoolCol, smoothstep(0.0, 0.90, cool));
    vec3 fireBounce = fireTint * (fireCore * 0.75 + fireHalo * 0.42) * 0.58 * fireAmt
      + bezelGlowCol * (bezelRim * 0.24 + bezelHalo * 0.13) * bezelCenterBias * bezelThermal;

    float edgeX = smoothstep(0.0, 0.025, vLocalUv.x) * smoothstep(0.0, 0.025, 1.0 - vLocalUv.x);
    float edgeY = smoothstep(0.0, 0.025, vLocalUv.y) * smoothstep(0.0, 0.025, 1.0 - vLocalUv.y);
    float mask = edgeX * edgeY * uOpacity;

    vec3 finalCol = glassColor + fireBounce;
    if (max(finalCol.r, max(finalCol.g, finalCol.b)) * mask <= 0.002) discard;

    gl_FragColor = vec4(finalCol, mask);
    return;
  }

  // Mask out Schott Ceran black ceramic glass zone (handled at y = 0.00520 by Induction_Glass_Sheen_Overlay)
  vec2 indQ = abs(vWorldPos.xz - uInductionCenter) - uInductionHalfSize;
  float indDist = length(max(indQ, 0.0)) + min(max(indQ.x, indQ.y), 0.0);
  float steelZone = smoothstep(-0.002, 0.008, indDist);
  if (steelZone <= 0.002) discard;

  float edgeX = smoothstep(0.0, 0.18, vLocalUv.x) * smoothstep(0.0, 0.18, 1.0 - vLocalUv.x);
  float edgeY = smoothstep(0.0, 0.12, vLocalUv.y) * smoothstep(0.0, 0.14, 1.0 - vLocalUv.y);
  float planeMask = steelZone * edgeX * edgeY;

  // Softly occlude reflection directly beneath PyroBot's chassis so tires stay grounded
  vec2 roverQ = abs(vWorldPos.xz - vec2(0.0, uRobotZ)) - vec2(0.135, 0.115);
  float roverDist = length(max(roverQ, 0.0)) + min(max(roverQ.x, roverQ.y), 0.0);
  float roverOcc = smoothstep(-0.02, 0.075, roverDist);

  // Strict screen-left (+X) foreground glare suppression so left stainless counter NEVER blows out (SPEC §3.8)
  float leftSheenAtten = mix(1.0, 0.10, smoothstep(0.12, 0.82, vWorldPos.x));
  float leftFireAtten = mix(1.0, 0.22, smoothstep(0.16, 0.90, vWorldPos.x));

  float fresnel = mix(0.038, 0.168, pow(max(1.0 - ndv, 1e-4), 2.45));
  float satGrazing = exp(-sq(V.x * 1.65)) * pow(max(1.0 - ndv, 1e-4), 2.10) * 0.055;

  // Fine 3-harmonic #4 directional X-axis 304 brushed stainless micro-grain modulation
  float brushGrain = 0.82
    + 0.10 * sin(vWorldPos.z * 360.0 + sin(vWorldPos.x * 16.0) * 1.35)
    + 0.055 * sin(vWorldPos.z * 840.0 - vWorldPos.x * 9.5)
    + 0.025 * cos(vWorldPos.z * 1480.0 + vWorldPos.x * 6.0);

  // Live pan-fire anisotropic brushed-stainless specular streak driven by uFireIntensity & uFireDirection
  vec3 dirNorm = normalize(uFireDirection + vec3(0.0, 0.0001, 0.0));
  vec3 shiftedFirePos = uFireOrigin + vec3(dirNorm.x * 0.065, 0.0, dirNorm.z * 0.050);

  vec3 L = normalize(shiftedFirePos - vWorldPos);
  vec3 H = normalize(L + V);
  float hDotN = max(H.y, 0.001);

  float invAx = 1.0 / 0.18;
  float invAz = 1.0 / 0.46;
  float anisoExp = -((H.x * invAx) * (H.x * invAx) + (H.z * invAz) * (H.z * invAz)) / (hDotN * hDotN);
  float fireAnisoSpec = exp(max(anisoExp, -18.0)) * clamp(L.y * 2.2, 0.0, 1.0);

  float fireProx = exp(-max(indDist, 0.0) * 3.35);
  vec2 fromPan = vWorldPos.xz - uInductionCenter;
  float leanBias = 0.88 + 0.18 * clamp(dot(normalize(fromPan + vec2(0.0001)), dirNorm.xz), -1.0, 1.0);
  float flicker = 1.0 - 0.11 * shimmerDamp
    + 0.11 * shimmerDamp * sin(uTime * 9.6 + vWorldPos.x * 14.0) * cos(uTime * 7.1 - vWorldPos.z * 11.0);

  float fireAmt = clamp(uFireIntensity, 0.0, 1.35) * flicker * thermalShutoff;
  vec3 activeFireCol = mix(uFireColor, uFireCoreColor, clamp(fireAnisoSpec * 0.72, 0.0, 1.0));
  vec3 cooledFireCol = mix(vec3(0.40, 0.085, 0.018), vec3(0.58, 0.14, 0.032), clamp(fireAnisoSpec * 0.55, 0.0, 1.0));
  vec3 fireSpecCol = mix(activeFireCol, cooledFireCol, cool)
    * (fireAnisoSpec * 0.66 + fireProx * 0.16) * fireProx * leanBias * fireAmt;

  // Warm overhead under-hood reflection ribbon & satin steel sheen framing the cooktop, pan handle,
  // walnut board (-X), rear olive-oil zone (+X rear), and rover silhouette even post-smother
  float hoodWorkBand = exp(-sq((vWorldPos.x + 0.08) * 1.30)) * exp(-sq((vWorldPos.z - 0.25) * 2.02));
  float rearStripCatch = exp(-sq((vWorldPos.z - 0.56) * 4.4)) * exp(-sq((vWorldPos.x - 0.25) * 0.62)) * 0.38;
  vec3 steelSheen = (uSteelTint * (fresnel * 0.34 + satGrazing)
    + uHoodCoolTint * (hoodWorkBand * (0.064 + 0.068 * fresnel) + rearStripCatch * 0.040))
    * brushGrain * leftSheenAtten;

  vec3 col = (steelSheen + fireSpecCol * brushGrain * leftFireAtten) * planeMask * roverOcc * uOpacity;

  // Hard luminance ceiling well below specular white clip so the pan fire remains the brightest pixel in frame
  float peak = max(col.r, max(col.g, col.b));
  if (peak <= 0.002) discard;
  if (peak > 0.40) {
    col *= 0.40 / peak;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;function Il(e,t,o=12){const n=e*.5,r=[],i=[],l=[],f=[];for(let s=0;s<=o;s++){const u=s/o,p=u*(Math.PI*.5),h=t*(1-Math.cos(p)),y=t*Math.sin(p),c=Math.cos(p),x=-Math.sin(p);if(r.push(-n,h,y,n,h,y),i.push(0,c,x,0,c,x),l.push(0,u,1,u),s<o){const S=s*2,T=S+1,G=S+2,U=S+3;f.push(S,G,T,T,G,U)}}const m=new ha;return m.setAttribute("position",new ct(r,3)),m.setAttribute("normal",new ct(i,3)),m.setAttribute("uv",new ct(l,2)),m.setIndex(f),m}function kl(){const r=[],i=[],l=[];for(let s=0;s<=10;s++){const u=s/10,p=Math.sin(u*Math.PI)*.0052-u*u*.0062,h=u*.048,y=.4+.6*Math.sin(Math.pow(Math.max(.02,u),.65)*Math.PI);for(let c=0;c<=6;c++){const x=c/6,S=(x-.5)*2,T=S*.02,G=(-.0024*(1-Math.abs(S))+.0034*S*S)*y*Math.sin(u*Math.PI);r.push(T,p+G,h),i.push(x,u)}}const f=7;for(let s=0;s<10;s++)for(let u=0;u<6;u++){const p=s*f+u,h=p+1,y=p+f,c=y+1;l.push(p,y,h,h,y,c)}const m=new ha;return m.setAttribute("position",new ct(r,3)),m.setAttribute("uv",new ct(i,2)),m.setIndex(l),m.computeVertexNormals(),m}function Rl(){const l=[],f=[],m=[];for(let h=0;h<2;h++){const y=h===1;for(let c=0;c<=12;c++){const x=c/12,S=Math.sin(Math.pow(x,.78)*Math.PI),T=.0215*S,G=x*.064,U=Math.sin(x*Math.PI)*.0045;for(let C=0;C<=10;C++){const O=C/10,I=(O-.5)*2,A=I*T,L=Math.min(1,I*I),R=(1-L)*S*Math.sin(x*Math.PI),k=Math.sin(x*Math.PI)*(1-.72*L),D=y?U-.0095*R-.0032*(.28+.72*k):U-.0095*R;l.push(A,G,D),f.push(O,x)}}}for(let h=0;h<12;h++)for(let y=0;y<10;y++){const c=h*11+y,x=c+1,S=c+11,T=S+1;m.push(c,x,S,x,T,S);const G=c+143,U=x+143,C=S+143,O=T+143;m.push(G,C,U,U,C,O)}for(let h=0;h<12;h++){const y=h*11,c=(h+1)*11;m.push(y,c,y+143,c,c+143,y+143);const x=h*11+10,S=(h+1)*11+10;m.push(x,x+143,S,S,x+143,S+143)}const p=new ha;return p.setAttribute("position",new ct(l,3)),p.setAttribute("uv",new ct(f,2)),p.setIndex(m),p.computeVertexNormals(),p}function Bl(e=.031){const t=new Ls;t.absarc(0,0,e,0,Math.PI*2,!1);const o=new Ds;o.absarc(0,0,e*.16,0,Math.PI*2,!0),t.holes.push(o);const n=6,r=e*.56;for(let l=0;l<n;l++){const f=l/n*Math.PI*2,m=new Ds;m.absarc(Math.cos(f)*r,Math.sin(f)*r,e*.14,0,Math.PI*2,!0),t.holes.push(m)}const i=new Es(t,{depth:.002,bevelEnabled:!1,curveSegments:8});return i.center(),i}function Zr(e,t,o,n){const l=Je(n),f=l()*Math.PI*2,m=l()*Math.PI*2,s=l()*Math.PI*2,u=[],p=[],h=[];u.push(0,t+(l()-.35)*o,0),p.push(.5,.5);for(let c=1;c<=11;c++){const x=c/11,S=x*e,T=t*Math.cos(x*Math.PI*.5),G=1-x*x;for(let U=0;U<28;U++){const C=U/28*Math.PI*2,O=Math.cos(C)*S,I=Math.sin(C)*S,A=.5*Math.sin(C*3+x*5.2+f)+.32*Math.cos(C*5-x*6.8+m)+.18*Math.sin(C*7+x*9+s),L=(l()-.45)*.9,R=Math.max(0,T+(A*.55+L*.45)*o*G);u.push(O,R,I),p.push(.5+O/(e*2),.5+I/(e*2))}}for(let c=0;c<28;c++){const x=(c+1)%28;h.push(0,1+x,1+c)}for(let c=0;c<10;c++){const x=1+c*28,S=1+(c+1)*28;for(let T=0;T<28;T++){const G=(T+1)%28,U=x+T,C=x+G,O=S+T,I=S+G;h.push(U,C,I,U,I,O)}}const y=new ha;return y.setAttribute("position",new ct(u,3)),y.setAttribute("uv",new ct(p,2)),y.setIndex(h),y.computeVertexNormals(),y}function Qa(e,t,o,n,r=2.6){e.attributes.normal||e.computeVertexNormals();const i=e.attributes.position,l=e.attributes.normal,f=new Float32Array(i.count*2);for(let m=0;m<i.count;m++){const s=i.getX(m)+t,u=i.getY(m)+o,p=i.getZ(m)+n,h=Math.abs(l.getX(m)),y=Math.abs(l.getY(m)),c=Math.abs(l.getZ(m));let x,S;y>=h&&y>=c?(x=s*r,S=p*r):h>=y&&h>=c?(x=p*r,S=u*r):(x=s*r,S=u*r),f[m*2]=x,f[m*2+1]=S}return e.setAttribute("uv",new Kc(f,2)),e}function Gl(e,t,o){const n=t*.5,r=-.003,i=new Hs([new de(0,e+.0014,n-.026),new de(0,e+.0022,.015),new de(0,e+.0016,-n+.034),new de(0,e+.0012,-n+.002),new de(0,e-.0062,-n-.0085),new de(0,e*.36,-n-.0124),new de(0,r+.004,-n-.022),new de(0,r+.0014,-n-.042)]),l=18,f=28,m=.088,s=.0062,u=l+1,p=(f+1)*u,h=[],y=[],c=[],x=new de,S=new de,T=new de,G=new de(1,0,0);for(let C=0;C<2;C++){const O=C===1;for(let I=0;I<=f;I++){const A=I/f;i.getPoint(A,x),i.getTangent(A,S).normalize(),T.crossVectors(G,S).normalize();const L=F.smoothstep(A,.54,.86),R=F.smoothstep(A,.78,1),k=m*(1+.08*L+.06*R),D=Math.pow(Math.sin(F.clamp(A,.002,.998)*Math.PI),.22);for(let X=0;X<=l;X++){const q=X/l,re=(q-.5)*2,W=re*k*.5,oe=Math.pow(Math.sin(F.clamp(q,.002,.998)*Math.PI),.28),ie=s*(.48+.52*oe*D),xe=(1-L)*(.0011*Math.sin(q*Math.PI)+6e-4*Math.sin(q*Math.PI*1.8+A*3.6)),be=L*(.0016*Math.sin(q*Math.PI*2+.35)+7e-4*Math.cos(q*Math.PI*3.2-.5)),J=xe+be,Ee=O?Math.max(0,J*.32):ie+J;let ce=W+Math.sin(A*Math.PI*1.4)*.004*L,De=x.y+T.y*Ee,Qe=x.z+T.z*Ee;De<r+8e-4&&(De=r+8e-4),ce+=re*R*.004*Math.sin(q*Math.PI),h.push(ce,De,Qe),y.push(q,A*1.45)}}}for(let C=0;C<f;C++)for(let O=0;O<l;O++){const I=C*u+O,A=I+1,L=I+u,R=L+1;c.push(I,A,L,A,R,L);const k=I+p,D=A+p,X=L+p,q=R+p;c.push(k,X,D,D,X,q)}for(let C=0;C<f;C++){const O=C*u,I=(C+1)*u;c.push(O,I,O+p,I,I+p,O+p);const A=C*u+l,L=(C+1)*u+l;c.push(A,A+p,L,L,A+p,L+p)}for(let C=0;C<l;C++){const O=C,I=C+1;c.push(O,O+p,I,I,O+p,I+p);const A=f*u+C,L=A+1;c.push(A,L,A+p,L,L+p,A+p)}const U=new ha;return U.setAttribute("position",new ct(h,3)),U.setAttribute("uv",new ct(y,2)),U.setIndex(c),U.computeVertexNormals(),U}function Vr(e,t){const o=[new b(0,.0022),new b(e*.54,.0022),new b(e*.57,0),new b(e*.61,0),new b(e*.64,.003),new b(e*.84,t*.52),new b(e*.985,t*.92),new b(e,t),new b(e*.975,t*1.03),new b(e*.8,t*.62),new b(e*.58,.0056),new b(0,.0052)];return new fo(o,32)}function Al(e,t){const o=[new b(0,.003),new b(e*.5,.003),new b(e*.54,0),new b(e*.59,0),new b(e*.78,t*.34),new b(e*.95,t*.78),new b(e,t),new b(e*.94,t*1.01),new b(e*.87,t*.76),new b(e*.68,t*.34),new b(e*.44,.0068),new b(0,.0064)];return new fo(o,28)}const Kr={x:-.368,z:.572},$r={x:-.485,z:.578};async function Ol(e,t){const o=[],n=r=>(r&&o.push(r),r);try{const r=await ul(e,t);r&&(n(r.albedoMap),n(r.roughnessMap),n(r.normalMap)),await t();const i=await ml(e,t);i&&(n(i.map),n(i.normalMap),n(i.roughnessMap)),await t();const l=n(await wl(e,t));await t();const f=n(await xl(e,t));await t();const m=n(await Cl(e,t));await t();const s=n(await Tl(e,t));let u=!1,p=null,h=null;return e||(u=!0,p=n(await gl(t)),await t(),h=n(await yl(t)),await t()),{isMobile:e,steelMaps:r,subwayMaps:i,sharedWoodTex:l,smokedStonewareTex:f,chefTowelTex:m,kitchenTicketAtlasTex:s,leftClusterTexturesReady:u,basilLeafTex:p,oilLabelTex:h}}catch(r){for(const i of o)i.dispose();throw r}}function*I0(e,t){da++;const o=new $;o.name="Commercial_Kitchen_Counter";const n=[],r=[],i=[],l=[];let f=!1,m=!1;const s=c=>(n.push(c),c),u=(c,x=!0,S=!1)=>{if(r.push(c),x){const T=c instanceof Se?c:null;l.push({material:c,baseOpacity:c.opacity,baseTransparent:c.transparent,baseDepthWrite:c.depthWrite,baseColor:T?T.color.clone():null,baseRoughness:T?T.roughness:.5,baseEmissiveIntensity:T?T.emissiveIntensity:0,baseEnvMapIntensity:T?T.envMapIntensity:1,dynamicEmissive:S})}return c},p=c=>(i.push(c),c);let h=t!==null?t.isMobile:typeof window<"u"&&window.innerWidth<=960,y=0;try{const c=t?t.steelMaps:dl(h),x=c?c.normalMap:e;c&&(p(c.albedoMap),p(c.roughnessMap),p(c.normalMap));const S=t?t.subwayMaps:hl(h);S&&(p(S.map),p(S.normalMap),p(S.roughnessMap));const T=t?t.sharedWoodTex:vl(h);T&&p(T);const G=t?t.smokedStonewareTex:Sl(h);G&&p(G);const U=t?t.chefTowelTex:Ml(h);U&&p(U);const C=t?t.kitchenTicketAtlasTex:bl(h);C&&p(C);let O=t?t.leftClusterTexturesReady:!1,I=t?t.basilLeafTex:null,A=t?t.oilLabelTex:null;t?(I&&p(I),A&&p(A)):h||(O=!0,I=Yr(),I&&p(I),A=Xr(),A&&p(A));const L=h?.022:.036,R=u(new Se({color:new P("#525e70"),map:c?.albedoMap??null,roughnessMap:c?.roughnessMap??null,normalMap:x,normalScale:new b(L,L),metalness:.85,roughness:c?h?1.04:.99:h?.48:.44,envMapIntensity:h?.38:.46})),k=R.clone();k.color.set("#465262"),k.metalness=.82,k.roughness=c?1.02:.47,k.envMapIntensity=h?.31:.38;const D=u(k),X=R.clone();X.color.set("#4d5868"),X.metalness=.8,X.roughness=c?1.03:.48,X.envMapIntensity=.44;const q=u(X),re=R.clone();re.color.set("#728094"),re.metalness=.84,re.roughness=c?.84:.38,re.envMapIntensity=.56;const W=u(re),oe=R.clone();oe.color.set("#2a3342"),oe.emissive.set("#6b310e"),oe.emissiveIntensity=0,oe.metalness=.84,oe.roughness=c?.7:.32,oe.envMapIntensity=.92;const ie=u(oe,!0,!0),xe=u(new Se({color:new P("#ffffff"),map:S?.map??null,normalMap:S?.normalMap??null,normalScale:new b(.62,.62),roughnessMap:S?.roughnessMap??null,roughness:.94,metalness:.11,envMapIntensity:1.06}));xe.customProgramCacheKey=()=>"subway-tile-grazing-aa-v4",xe.onBeforeCompile=a=>{a.vertexShader=a.vertexShader.replace("#include <common>",`#include <common>
varying vec3 vSubwayWorldPos;`).replace("#include <project_vertex>",`#include <project_vertex>
vSubwayWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`),a.fragmentShader=a.fragmentShader.replace("#include <common>",`#include <common>
varying vec3 vSubwayWorldPos;`).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
vec3 pySubwayViewDir = normalize( vViewPosition );
vec3 pySubwayGeomN = normalize( vNormal );
float pySubwayNdotV = clamp( abs( dot( pySubwayGeomN, pySubwayViewDir ) ), 0.0, 1.0 );
float pySubwayGrazing = 1.0 - smoothstep( 0.24, 0.66, pySubwayNdotV );
float pySubwayFarLeft = smoothstep( 0.62, 2.25, vSubwayWorldPos.x );
float pySubwayUvFootprint = 0.0;
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec2 pyUvDx = dFdx( vNormalMapUv );
  vec2 pyUvDy = dFdy( vNormalMapUv );
  pySubwayUvFootprint = smoothstep( 0.010, 0.055, max( length( pyUvDx ), length( pyUvDy ) ) );
#endif
float pySubwayAA = clamp(
  max( pySubwayGrazing * 0.90, pySubwayUvFootprint * 0.95 ) + pySubwayFarLeft * 0.48,
  0.0,
  1.0
);
roughnessFactor = clamp(
  mix( roughnessFactor, max( roughnessFactor, 0.84 ), pySubwayAA * 0.90 ),
  0.11,
  0.97
);
float pyAlbedoCalm = clamp(
  pySubwayFarLeft * ( 0.32 + 0.56 * pySubwayGrazing ) + pySubwayUvFootprint * 0.42,
  0.0,
  0.80
);
vec3 pyCalmTileTone = vec3( 0.012, 0.017, 0.028 ) * diffuse;
diffuseColor.rgb = mix( diffuseColor.rgb, pyCalmTileTone, pyAlbedoCalm * 0.50 );`).replace("#include <normal_fragment_maps>",`#ifdef USE_NORMALMAP_OBJECTSPACE
  normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  #ifdef FLIP_SIDED
    normal = - normal;
  #endif
  #ifdef DOUBLE_SIDED
    normal = normal * faceDirection;
  #endif
  normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
  vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  float pyNormalAtten = mix( 1.0, 0.14, pySubwayAA );
  mapN.xy *= normalScale * pyNormalAtten;
  normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
  normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`)};const be=u(new Se({color:new P("#f2efe8"),metalness:.04,roughness:.16,envMapIntensity:.84})),J=u(be.clone());J.color.set("#f8fafc"),J.emissive.set("#1c2026"),J.emissiveIntensity=.08,J.metalness=.06,J.roughness=.22,J.envMapIntensity=1.12;const Ee=u(new Se({color:new P("#eef3f8"),metalness:.12,roughness:.05,transparent:!0,opacity:.3,envMapIntensity:1.45,depthWrite:!1})),ce=u(Ee.clone(),!0,!0);ce.color.set("#cfa01e"),ce.emissive.set("#b88414"),ce.emissiveIntensity=.26,ce.metalness=.06,ce.roughness=.08,ce.opacity=.92,ce.depthWrite=!0,ce.envMapIntensity=1.25,yield;const De=u(new Se({color:new P("#6b7584"),metalness:.8,roughness:.38,envMapIntensity:.64})),Qe=u(new Se({color:new P("#ece7df"),emissive:new P("#dce1ea"),emissiveIntensity:.72,metalness:0,roughness:.24,envMapIntensity:.35}),!0,!0),H=u(new Se({color:new P("#0e131b"),metalness:.32,roughness:.62,envMapIntensity:.48})),He=u(H.clone());He.color.set("#101620"),He.metalness=.38,He.roughness=.62,He.envMapIntensity=.46;const ue=u(H.clone());ue.color.set("#151c28"),ue.metalness=.22,ue.roughness=.72,ue.envMapIntensity=.44;const je=u(new Se({color:new P("#fff4e4"),emissive:new P("#ffd9a8"),emissiveIntensity:0,metalness:0,roughness:.16,envMapIntensity:.38}),!0,!0),mo=u(new Se({color:new P("#2b1d14"),metalness:0,roughness:.96,envMapIntensity:.32})),vo=u(new Se({color:new P("#2c682b"),metalness:0,roughness:.56,envMapIntensity:.6})),jt=u(new Se({color:new P("#1a1e26"),metalness:.04,roughness:.85})),we=u(new Se({color:new P("#ffffff"),map:T,metalness:.02,roughness:.36,envMapIntensity:1.04})),At=u(we.clone());At.color.set("#3b2314"),At.roughness=.6,At.envMapIntensity=.56;const ke=u(we.clone());ke.color.set("#e2b484"),ke.roughness=.48,ke.envMapIntensity=.76;const ze=u(we.clone());ze.color.set("#ffffff"),ze.map=G,ze.metalness=.04,ze.roughness=.44,ze.envMapIntensity=.96;const Ne=u(we.clone());Ne.color.set("#ffffff"),Ne.map=U,Ne.metalness=0,Ne.roughness=.88,Ne.envMapIntensity=.6;const Re=u(we.clone());Re.color.set("#ffffff"),Re.map=A,Re.metalness=.04,Re.roughness=.8,Re.envMapIntensity=.74;const Ot=u(new Se({color:new P("#ffffff"),map:I,alphaTest:.42,metalness:0,roughness:.36,side:Xc,envMapIntensity:.92})),ae=()=>{for(let a=0;a<l.length;a++){const d=l[a],v=d.material;d.baseOpacity=v.opacity,d.baseTransparent=v.transparent,d.baseDepthWrite=v.depthWrite,v instanceof Se&&(d.baseColor?d.baseColor.copy(v.color):d.baseColor=v.color.clone(),d.baseRoughness=v.roughness,d.baseEmissiveIntensity=v.emissiveIntensity,d.baseEnvMapIntensity=v.envMapIntensity)}},We=Fs.grill,Me=u(new Se({color:We.base.clone(),emissive:We.emissive.clone(),emissiveIntensity:0,metalness:.12,roughness:.24,envMapIntensity:.35}),!0,!0);yield;const j=new $;j.name="Stainless_Countertop_Assembly",o.add(j);const yt=s(new Y(Jt,Ln,Gt,3,.006)),et=new w(yt,R);et.name="Countertop_Stainless_Slab",et.position.set(0,Bs,Qt),et.castShadow=!0,et.receiveShadow=!0,j.add(et),yield;const Wt=Ln*.5,wo=Jt-.012,ma=s(new pe(Wt,Wt,wo,28)),me=new w(ma,R);me.name="Countertop_Rolled_Bullnose",me.rotation.z=Math.PI*.5,me.position.set(0,Bs,An),me.castShadow=!1,me.receiveShadow=!0,j.add(me);const Ft=s(new Rs(Wt,18,14));for(const a of[-1,1]){const d=new w(Ft,R);d.scale.set(.28,1,1),d.position.set(a*(wo*.5),Bs,An),d.receiveShadow=!0,j.add(d)}const lt=.0022,eo=.0085,va=s(new Y(eo,lt,Gt-.022,2,9e-4));for(const a of[-1,1]){const d=new w(va,W);d.position.set(a*(Jt*.5-eo*.5-.002),lt*.45,Qt),d.receiveShadow=!0,j.add(d)}yield;let dt=.04,go=0;const ja=new de(0,.16,uo),yo=new b(0,uo),Xs=new b(Gs*.5-.001,Un*.5-.001),tt={uSurfaceMode:{value:1},uOpacity:{value:0},uTime:{value:0},uRobotZ:{value:dt},uFireIntensity:{value:0},uCoolProgress:{value:0},uBezelHeat:{value:0},uFireDirection:{value:new de(0,1,-.18).normalize()},uFireOrigin:{value:ja},uInductionCenter:{value:yo},uInductionHalfSize:{value:Xs},uSteelTint:{value:new P("#63748a")},uHoodCoolTint:{value:new P("#e2be96")},uFireColor:{value:new P("#e8500e")},uFireCoreColor:{value:new P("#ff983c")}};let to=null,So=null,xo=null;const qs=()=>{if(to&&(to.removeFromParent(),to=null),So){So.dispose();const a=n.indexOf(So);a!==-1&&n.splice(a,1),So=null}if(xo){xo.dispose();const a=r.indexOf(xo);a!==-1&&r.splice(a,1),xo=null}tt.uOpacity.value=0},Zs=()=>{if(to||h||f)return;So=s(new le(3.4,Gt-.04)),xo=u(new Pe({uniforms:tt,vertexShader:$a,fragmentShader:qr,transparent:!0,depthWrite:!1,blending:Rt}),!1);const a=new w(So,xo);a.name="Countertop_Brushed_Reflector",a.rotation.x=-Math.PI*.5,a.position.set(.15,35e-5,Qt),a.renderOrder=1,a.raycast=Ie,a.visible=!1,j.add(a),to=a};Zs();const ut={uTime:{value:0},uOpacity:{value:0},uActiveHeat:{value:0},uCoolProgress:{value:0},uResidualEmber:{value:0}},k0=u(new Pe({uniforms:ut,vertexShader:gt,fragmentShader:Pl,transparent:!0,depthWrite:!1,blending:Rt}),!1),R0=s(new le(Gs-.012,Un-.012)),ft=new w(R0,k0);ft.name="Induction_Burner_Thermal_Ring",ft.rotation.x=-Math.PI*.5,ft.position.set(0,.00517,uo),ft.renderOrder=2,ft.raycast=Ie,ft.visible=!1,j.add(ft);const St={uSurfaceMode:{value:0},uOpacity:{value:0},uTime:{value:0},uRobotZ:{value:dt},uFireIntensity:{value:0},uCoolProgress:{value:0},uBezelHeat:{value:0},uFireDirection:{value:tt.uFireDirection.value},uFireOrigin:{value:ja},uInductionCenter:{value:yo},uInductionHalfSize:{value:Xs},uSteelTint:{value:new P("#7387a0")},uHoodCoolTint:{value:new P("#e8caa4")},uFireColor:{value:new P("#e84e0c")},uFireCoreColor:{value:new P("#ff9436")}},B0=u(new Pe({uniforms:St,vertexShader:$a,fragmentShader:qr,transparent:!0,depthWrite:!1,blending:Rt}),!1),G0=s(new le(Gs-.012,Un-.012)),oo=new w(G0,B0);oo.name="Induction_Glass_Sheen_Overlay",oo.rotation.x=-Math.PI*.5,oo.position.set(0,.0052,uo),oo.renderOrder=2,oo.raycast=Ie,j.add(oo);const Nn={uColor:{value:new P("#d8a978")},uCoreColor:{value:new P("#ffe2bc")},uOpacity:{value:0},uMode:{value:2}},A0=u(new Pe({uniforms:Nn,vertexShader:gt,fragmentShader:Fn,transparent:!0,depthWrite:!1,blending:Rt}),!1),O0=s(new le(1.36,.66)),Ut=new w(O0,A0);Ut.name="Hood_Countertop_Task_Pool",Ut.rotation.x=-Math.PI*.5,Ut.position.set(-.06,52e-5,uo-.06),Ut.renderOrder=2,Ut.raycast=Ie,Ut.visible=!h,j.add(Ut);const W0=4.2/(4.6*8),F0=.8/(1.75*8),Yn=new b(W0,F0),wa={uColor:{value:new P("#e44a0a")},uCoreColor:{value:new P("#ff7e22")},uOpacity:{value:0},uTime:{value:0},uCoolProgress:{value:0},uBounceMode:{value:1},uTilePitch:{value:Yn},uTileOriginX:{value:Ae*.5},uCoveHeight:{value:$e}},U0=u(new Pe({uniforms:wa,vertexShader:$a,fragmentShader:Us,transparent:!0,depthWrite:!1,blending:Rt}),!1),L0=s(new le(1.48,.86)),Lt=new w(L0,U0);Lt.name="Countertop_Firelight_Bounce",Lt.rotation.x=-Math.PI*.5,Lt.position.set(0,56e-5,uo-.08),Lt.renderOrder=2,Lt.raycast=Ie,j.add(Lt);const Mo={uColor:{value:We.wash.clone()},uCoreColor:{value:We.wash.clone()},uOpacity:{value:h?0:.09},uMode:{value:0}},E0=u(new Pe({uniforms:Mo,vertexShader:gt,fragmentShader:Fn,transparent:!0,depthWrite:!1}),!1),D0=s(new le(.32,.058)),ot=new w(D0,E0);ot.name="Induction_Zone_Surface_Wash",ot.rotation.x=-Math.PI*.5,ot.position.set(0,5e-4,tl-.032),ot.renderOrder=2,ot.raycast=Ie,ot.visible=!h,j.add(ot),yield;const xt=new $;xt.name="UnderCounter_Stainless_Cabinet",o.add(xt);const H0=Jt-.07,z0=Gt-.08,N0=s(new Q(H0,Ns+.004,z0)),en=new w(N0,H);en.name="Cabinet_Shadow_Reveal_Apron",en.position.set(0,Jr-Ns*.5,Qt+.02),en.receiveShadow=!0,xt.add(en);const tn=Jt-.038,Xn=Hr-Dr,qn=Gt-.072,ga=(Hr+Dr)*.5,Zn=Qt+.036,Vs=Zn-qn*.5,Y0=s(new Y(tn,Xn,qn,3,.004)),ya=new w(Y0,q);ya.name="Cabinet_Main_Carcass",ya.position.set(0,ga,Zn),ya.castShadow=!0,ya.receiveShadow=!0,xt.add(ya);const X0=s(new Q(tn-.016,Xn-.006,.008)),on=new w(X0,H);on.name="Cabinet_Door_Seam_Recess",on.position.set(0,ga,Vs-.002),on.receiveShadow=!0,xt.add(on),yield;const Ks=.008,pt=18,Vn=(tn-.024-Ks*(pt-1))/pt,Kn=Xn-.014,Co=.022,Sa=Vs-Co*.5-.003,q0=s(new Y(Vn,Kn,Co,3,.0032)),Z0=s(new Y(.186,.026,.004,2,.001)),V0=s(new pe(.0056,.0056,.166,14)),K0=s(new pe(.0042,.0046,.018,12)),$0=s(new Rs(.0056,10,8)),J0=s(new Q(Vn-.012,.0022,.0022)),M=new qc,bo=new he(q0,q,pt);bo.name="Cabinet_Doors_Instanced",bo.castShadow=!1,bo.receiveShadow=!0;const To=new he(J0,H,pt);To.name="Cabinet_TrimLines_Instanced",To.castShadow=!1,To.receiveShadow=!0;const _o=new he(Z0,H,pt);_o.name="Cabinet_HandlePockets_Instanced",_o.castShadow=!1,_o.receiveShadow=!0;const Po=new he(V0,W,pt);Po.name="Cabinet_HandleBars_Instanced",Po.castShadow=!1,Po.receiveShadow=!0;const Io=new he(K0,W,pt*2);Io.name="Cabinet_HandlePosts_Instanced",Io.castShadow=!1,Io.receiveShadow=!0;const ko=new he($0,W,pt*2);ko.name="Cabinet_HandleCaps_Instanced",ko.castShadow=!1,ko.receiveShadow=!0;const an=ga+Kn*.5-.052,Q0=ga+Kn*.5-.095,$s=Sa-Co*.5-.019;for(let a=0;a<pt;a++){const d=(a-(pt-1)*.5)*(Vn+Ks);M.position.set(d,ga,Sa),M.rotation.set(0,0,0),M.scale.set(1,1,1),M.updateMatrix(),bo.setMatrixAt(a,M.matrix),M.position.set(d,Q0,Sa-Co*.5-5e-4),M.updateMatrix(),To.setMatrixAt(a,M.matrix),M.position.set(d,an,Sa-Co*.5-8e-4),M.updateMatrix(),_o.setMatrixAt(a,M.matrix),M.position.set(d,an,$s),M.rotation.set(0,0,Math.PI*.5),M.updateMatrix(),Po.setMatrixAt(a,M.matrix);for(let v=0;v<2;v++){const g=v===0?-1:1,_=a*2+v;M.position.set(d+g*.068,an,Sa-Co*.5-.01),M.rotation.set(Math.PI*.5,0,0),M.updateMatrix(),Io.setMatrixAt(_,M.matrix),M.position.set(d+g*.083,an,$s),M.rotation.set(0,0,0),M.updateMatrix(),ko.setMatrixAt(_,M.matrix)}}bo.instanceMatrix.needsUpdate=!0,To.instanceMatrix.needsUpdate=!0,_o.instanceMatrix.needsUpdate=!0,Po.instanceMatrix.needsUpdate=!0,Io.instanceMatrix.needsUpdate=!0,ko.instanceMatrix.needsUpdate=!0,xt.add(bo,To,_o,Po,Io,ko),yield;const Js=tn-.072,$n=qn-.095,j0=Bt+zs*.5,Jn=Zn+.042,ei=s(new Y(Js,zs,$n,2,.003)),xa=new w(ei,He);xa.name="Cabinet_Recessed_ToeKick",xa.position.set(0,j0,Jn),xa.castShadow=!1,xa.receiveShadow=!0,xt.add(xa);const ti=s(new pe(.018,.022,.016,16)),oi=Js*.5-.055,ai=Jn-$n*.5+.055,ni=Jn+$n*.5-.055;for(const a of[-1,1])for(const d of[ai,ni]){const v=new w(ti,W);v.position.set(a*oi,Bt+.008,d),v.receiveShadow=!0,xt.add(v)}const Qs={uColor:{value:new P("#0c192d")},uOpacity:{value:.24},uMode:{value:2},uParams:{value:new Va(0,0,0,0)}},si=u(new Pe({uniforms:Qs,vertexShader:gt,fragmentShader:Ja,transparent:!0,depthWrite:!1}),!1),ri=s(new le(Jt+.34,Gt+.32)),Ro=new w(ri,si);Ro.name="Cabinet_ToeKick_ContactAO",Ro.rotation.x=-Math.PI*.5,Ro.position.set(0,Bt+.001,Qt+.02),Ro.renderOrder=1,Ro.raycast=Ie,xt.add(Ro),yield;const ge=new $;ge.name="Commercial_Backsplash_Wall",o.add(ge);const js=.018,ii=s(Il(Ae,js,12)),nn=new w(ii,D);nn.name="Backsplash_Hygienic_Cove_Fillet",nn.position.set(0,0,ee-js),nn.receiveShadow=!0,ge.add(nn);const er=$e,ci=s(new Y(Ae,er,.026,3,.002)),Ma=new w(ci,D);Ma.name="Backsplash_Stainless_Cove_Rise",Ma.position.set(0,er*.5,ee+.013),Ma.castShadow=!1,Ma.receiveShadow=!0,ge.add(Ma);const li=s(new Y(Ae+.004,.007,.016,3,.0025)),sn=new w(li,D);sn.name="Backsplash_Cove_Cap_Molding",sn.position.set(0,$e,ee+.004),sn.receiveShadow=!0,ge.add(sn),yield;const Qn=$t-$e,tr=$e+Qn*.5,Bo=.036,di=s(new Q(Ae,Qn,Bo)),Ca=new w(di,H);Ca.name="Backsplash_Wall_Backing",Ca.position.set(0,tr,ee+Bo*.5+.001),Ca.castShadow=!1,Ca.receiveShadow=!0,ge.add(Ca);const ui=s(new le(Ae,Qn)),ba=new w(ui,xe);ba.name="Backsplash_Subway_Tile_Face",ba.rotation.y=Math.PI,ba.position.set(0,tr,ee),ba.receiveShadow=!0,ge.add(ba);const fi=s(new Y(Ae+.014,.012,Bo+.012,3,.0028)),Ta=new w(fi,W);Ta.name="Backsplash_Top_Stainless_Trim",Ta.position.set(0,$t+.005,ee+Bo*.5),Ta.castShadow=!1,Ta.receiveShadow=!0,ge.add(Ta);const pi=s(new Y(.01,$t+.008,Bo+.01,3,.0025));for(const a of[-1,1]){const d=new w(pi,W);d.position.set(a*(Ae*.5+.004),$t*.5,ee+Bo*.5),d.receiveShadow=!0,ge.add(d)}const or=$t-it,ar=ee-Wn,hi=it+or*.5,mi=Wn+ar*.5,vi=s(new Q(Ae,or,ar)),_a=new w(vi,ue);_a.name="Upper_Exhaust_Bulkhead_Soffit",_a.position.set(0,hi,mi),_a.castShadow=!1,_a.receiveShadow=!0,ge.add(_a);const wi=s(new Q(Ae,.012,.01)),rn=new w(wi,H);rn.name="Bulkhead_Shadow_Reveal_Channel",rn.position.set(0,it+.016,Wn-.002),rn.receiveShadow=!0,ge.add(rn);const gi=s(new Q(Ae,.01,.014)),cn=new w(gi,D);cn.name="Bulkhead_Lower_Stainless_Trim",cn.position.set(0,it+.004,Wn+.003),cn.receiveShadow=!0,ge.add(cn);const nr=it-$e,yi=s(new Q(.068,nr,.022));for(const a of[3.6,5.45]){const d=new w(yi,D);d.name=`Backsplash_Stainless_Pilaster_${a>4?"Far":"Mid"}`,d.position.set(a,$e+nr*.5,ee-.01),d.castShadow=!1,d.receiveShadow=!0,ge.add(d)}const Be=new $;Be.name="Commercial_Kitchen_Enclosure",o.add(Be);const sr=la-Ka+.3,jn=(la+Ka)*.5,es=ee-Ws+.16,Go=(ee+Ws)*.5+.02,rr=$t-Bt+.12,ts=($t+Bt)*.5,ir=s(new le(es,rr)),Ao=new w(ir,ue);Ao.name="Kitchen_Left_Return_PassWall",Ao.rotation.y=-Math.PI*.5,Ao.position.set(la,ts,Go),Ao.castShadow=!1,Ao.receiveShadow=!0,Be.add(Ao);const Si=ee-An+.12,xi=(ee+An)*.5-.02,Mi=s(new Q(.014,-Bt,Si)),Pa=new w(Mi,q);Pa.name="Kitchen_Left_Return_Wainscot",Pa.position.set(la-.008,Bt*.5,xi),Pa.castShadow=!1,Pa.receiveShadow=!0,Be.add(Pa);const cr=s(new Q(.016,.014,es-.2));for(const a of[0,it]){const d=new w(cr,D);d.position.set(la-.008,a,Go),d.castShadow=!1,d.receiveShadow=!0,Be.add(d)}const os=.5,Ia=it,Ci=.92,lr=la-os*.5-.01,as=.05,bi=s(new Q(os,Ia,Ci)),ka=new w(bi,q);ka.name="FarLeft_Stainless_PassEquipment_Cabinet",ka.position.set(lr,Ia*.5,as),ka.castShadow=!1,ka.receiveShadow=!0,Be.add(ka);const dr=lr-os*.5,Ti=s(new Q(.006,Ia-.04,.012)),ns=new w(Ti,H);ns.position.set(dr-.002,Ia*.5,as),ns.receiveShadow=!0,Be.add(ns);const _i=s(new pe(.007,.007,.24,10));for(const a of[-.045,.045]){const d=new w(_i,W);d.position.set(dr-.02,Ia*.52,as+a),d.castShadow=!1,d.receiveShadow=!0,Be.add(d)}const Oo=new w(ir,ue);Oo.name="Kitchen_Right_Return_PassWall",Oo.rotation.y=Math.PI*.5,Oo.position.set(Ka,ts,Go),Oo.castShadow=!1,Oo.receiveShadow=!0,Be.add(Oo);const Pi=s(new Q(.022,it,.022)),Ra=new w(Pi,D);Ra.name="Kitchen_Right_Return_CornerTrim",Ra.position.set(Ka+.011,it*.5,ee-.011),Ra.castShadow=!1,Ra.receiveShadow=!0,Be.add(Ra);for(const a of[0,it]){const d=new w(cr,D);d.position.set(Ka+.008,a,Go),d.castShadow=!1,d.receiveShadow=!0,Be.add(d)}const ur=s(new le(sr,es)),Wo=new w(ur,ue);Wo.name="Kitchen_Overhead_Ceiling_Deck",Wo.rotation.x=Math.PI*.5,Wo.position.set(jn,ol,Go),Wo.castShadow=!1,Wo.receiveShadow=!1,Be.add(Wo);const Ii=s(new le(sr,rr)),Ba=new w(Ii,ue);Ba.name="Kitchen_Rear_Architectural_Wall",Ba.position.set(jn,ts,Ws),Ba.castShadow=!1,Ba.receiveShadow=!1,Be.add(Ba);const Fo=new w(ur,He);Fo.name="Kitchen_Commercial_Slate_Floor",Fo.rotation.x=-Math.PI*.5,Fo.position.set(jn,Bt-.002,Go),Fo.castShadow=!1,Fo.receiveShadow=!0,Be.add(Fo),yield;const Ye=new $;Ye.name="Utility_Shelf_Assembly",ge.add(Ye);const Et=ee-zr*.5,Dt=On-Os*.5,ki=s(new Y(As,Os,zr,4,.0032)),Ga=new w(ki,R);Ga.name="Utility_Shelf_Deck",Ga.position.set(0,On,Et),Ga.castShadow=!0,Ga.receiveShadow=!0,Ye.add(Ga);const Ri=s(new Y(As,.026,.006,2,.0015)),ss=new w(Ri,W);ss.position.set(0,On+.016,ee-.003),ss.receiveShadow=!0,Ye.add(ss);const ln=As-.14,rs=Et+.014,Bi=s(new Y(ln+.016,.0075,.022,2,.0012)),dn=new w(Bi,De);dn.name="UnderShelf_LED_Channel",dn.position.set(0,Dt-.0032,rs),dn.receiveShadow=!0,Ye.add(dn);const Gi=s(new Q(ln+.016,.0036,.0024));for(const a of[-1,1]){const d=new w(Gi,De);d.position.set(0,Dt-.0072,rs+a*.0095),d.receiveShadow=!0,Ye.add(d)}const Ai=s(new Q(ln,.0024,.0135)),un=new w(Ai,Qe);un.name="UnderShelf_LED_Diffuser_Strip",un.position.set(0,Dt-.0072,rs),un.receiveShadow=!0,Ye.add(un);const fn={uColor:{value:new P("#b2c0d0")},uCoreColor:{value:new P("#e0dbd0")},uOpacity:{value:0},uMode:{value:1}},Oi=u(new Pe({uniforms:fn,vertexShader:gt,fragmentShader:Fn,transparent:!0,depthWrite:!1,blending:Rt}),!1),fr=Math.max(.18,Dt-$e),Wi=s(new le(ln+.22,fr)),Uo=new w(Wi,Oi);Uo.name="UnderShelf_Baked_Backsplash_Glow",Uo.rotation.y=Math.PI,Uo.position.set(0,$e+fr*.5,ee-.0014),Uo.renderOrder=2,Uo.raycast=Ie,Ye.add(Uo),yield;const ao=1.15,pr=.465,pn=.18,Lo=.38,Ce=new $;Ce.name="Commercial_Range_Hood_Valence",Ce.position.set(0,pr,ee),Ce.visible=!h,ge.add(Ce);const hr={uColor:{value:new P("#06090f")},uOpacity:{value:0},uMode:{value:4},uParams:{value:new Va(.04,3.1,.68,.16)}},mr={uColor:{value:new P("#d9a672")},uCoreColor:{value:new P("#ffe4be")},uOpacity:{value:0},uMode:{value:3}},Eo={uColor:{value:new P("#e84b0a")},uCoreColor:{value:new P("#ff9a3e")},uOpacity:{value:0},uTime:{value:0},uCoolProgress:{value:0},uBounceMode:{value:2},uTilePitch:{value:Yn},uTileOriginX:{value:Ae*.5},uCoveHeight:{value:$e}};let Te=null,is=!1;function*vr(){if(is||f)return;is=!0;const a=new Ls;a.moveTo(0,pn),a.lineTo(0,0),a.lineTo(.022,0),a.lineTo(.042,.044),a.lineTo(.346,.044),a.lineTo(.354,.006),a.lineTo(Lo,.006),a.lineTo(Lo,.068),a.lineTo(.282,pn),a.closePath();const d=s(new Es(a,{depth:ao,bevelEnabled:!0,bevelThickness:.0026,bevelSize:.0022,bevelSegments:2}));d.translate(0,0,-ao*.5),d.rotateY(Math.PI*.5);const v=new w(d,R);v.name="Range_Hood_Stainless_Canopy",v.castShadow=!0,v.receiveShadow=!0,Ce.add(v);const g=it-(pr+pn)+.02,_=s(new Q(.68,g,.16)),B=new w(_,D);B.name="Range_Hood_Exhaust_Chimney_Riser",B.position.set(0,pn+g*.5-.005,-.082),B.castShadow=!1,B.receiveShadow=!0,Ce.add(B),yield;const E=s(new Y(ao+.006,.007,.009,2,.0018)),Z=new w(E,W);Z.name="Range_Hood_Front_Visor_Lip",Z.position.set(0,.0075,-Lo-.001),Z.receiveShadow=!0,Ce.add(Z);const K=s(new Y(.33,.0082,.0045,2,.0012)),fe=new w(K,H);fe.name="Range_Hood_Station_Rail_Bezel",fe.position.set(0,.036,-Lo-5e-4),fe.receiveShadow=!0,Ce.add(fe);const Ue=s(new Q(.305,.0032,.0022)),V=new w(Ue,Me);V.name="Range_Hood_Station_Indicator",V.position.set(0,.036,-Lo-.0024),V.receiveShadow=!0,Ce.add(V);const Zt=u(new Pe({uniforms:Eo,vertexShader:$a,fragmentShader:Us,transparent:!0,depthWrite:!1,blending:Rt}),!1),_e=s(new le(ao-.02,.018));Te=new w(_e,Zt),Te.name="Range_Hood_Lip_Firelight_Bounce",Te.rotation.set(.14,Math.PI,0),Te.position.set(0,.006,-Lo-.0072),Te.renderOrder=2,Te.raycast=Ie,Te.visible=!1,Ce.add(Te);const st=new $;st.name="Range_Hood_Baffle_Filter_Bank",st.position.set(0,.03,-.152),st.rotation.x=-.22,Ce.add(st);const ye=ao-.11,ht=.21,qe=s(new Q(ye,.006,ht)),rt=new w(qe,H);rt.position.set(0,.006,0),rt.receiveShadow=!0,st.add(rt);const Vt=s(new Q(ye+.008,.008,.009));for(const ve of[-1,1]){const ne=new w(Vt,W);ne.position.set(0,0,ve*(ht*.5-.004)),ne.receiveShadow=!0,st.add(ne)}const Le=20,ra=s(new Y(.028,.011,ht-.016,2,.0015)),Ze=new he(ra,ie,Le);Ze.name="Range_Hood_Baffle_Louvers_Instanced",Ze.castShadow=!1,Ze.receiveShadow=!0;const za=ye-.056;for(let ve=0;ve<Le;ve++){const vt=((Le>1?ve/(Le-1):.5)-.5)*za;M.position.set(vt,-.002,0),M.rotation.set(0,0,ve%2===0?.14:-.14),M.scale.set(1,1,1),M.updateMatrix(),Ze.setMatrixAt(ve,M.matrix)}Ze.instanceMatrix.needsUpdate=!0,st.add(Ze),yield;const Na=s(new Y(.16,.006,.036,2,.0015)),Tt=s(new Q(.142,.003,.024));for(const ve of[-.3,.3]){const ne=new w(Na,H);ne.position.set(ve,.041,-.305),ne.receiveShadow=!0,Ce.add(ne);const vt=new w(Tt,je);vt.name=ve<0?"Range_Hood_Task4200K_Lamp_Right":"Range_Hood_Task4200K_Lamp_Left",vt.position.set(ve,.0385,-.305),vt.receiveShadow=!0,Ce.add(vt)}const Ve=u(new Pe({uniforms:hr,vertexShader:gt,fragmentShader:Ja,transparent:!0,depthWrite:!1}),!1),ia=.28,Ya=s(new le(ao+.24,ia)),Ke=new w(Ya,Ve);Ke.name="Hood_Backsplash_Shadow_Wash",Ke.rotation.y=Math.PI,Ke.position.set(0,-ia*.5+.004,-.002),Ke.renderOrder=2,Ke.raycast=Ie,Ce.add(Ke);const Xa=u(new Pe({uniforms:mr,vertexShader:gt,fragmentShader:Fn,transparent:!0,depthWrite:!1,blending:Rt}),!1),ca=.44,lo=s(new le(ao+.08,ca)),mt=new w(lo,Xa);mt.name="Hood_Task4200K_Glow_Wash",mt.rotation.y=Math.PI,mt.position.set(0,-ca*.5+.002,-.0025),mt.renderOrder=2,mt.raycast=Ie,Ce.add(mt)}h||(yield*vr(),yield);const Do=new Ls;Do.moveTo(0,0),Do.lineTo(.145,0),Do.lineTo(0,-.105),Do.closePath();const Fi=[[.032,-.028,.0145],[.076,-.02,.0095],[.025,-.062,.0085]];for(const[a,d,v]of Fi){const g=new Ds;g.absarc(a,d,v,0,Math.PI*2,!0),Do.holes.push(g)}const wr=s(new Es(Do,{depth:.009,bevelEnabled:!0,bevelThickness:.0014,bevelSize:.0014,bevelSegments:1,curveSegments:12}));wr.rotateY(Math.PI*.5),yield;const Ui=s(new Y(.028,.122,.005,2,.001)),Li=s(new pe(.0038,.0038,.0036,6)),Ei=s(new pe(.0054,.0054,.0012,14)),cs=[-2.6,-1.75,1.95,2.85,4.15,5.45],Ho=new he(Ei,R,cs.length*4);Ho.name="ShelfBracket_Washers_Instanced",Ho.castShadow=!1,Ho.receiveShadow=!0;const zo=new he(Li,W,cs.length*4);zo.name="ShelfBracket_HexBolts_Instanced",zo.castShadow=!1,zo.receiveShadow=!0;let ls=0;for(const a of cs){const d=new w(wr,W);d.position.set(a-.0045,Dt,ee-.002),d.castShadow=!1,d.receiveShadow=!0,Ye.add(d);const v=new w(Ui,W);v.position.set(a,Dt-.058,ee-.0025),v.receiveShadow=!0,Ye.add(v);for(const g of[-.018,-.098])for(const _ of[-.0075,.0075])M.rotation.set(Math.PI*.5,0,0),M.scale.set(1,1,1),M.position.set(a+_,Dt+g,ee-.0056),M.updateMatrix(),Ho.setMatrixAt(ls,M.matrix),M.position.set(a+_,Dt+g,ee-.0078),M.updateMatrix(),zo.setMatrixAt(ls,M.matrix),ls++}Ho.instanceMatrix.needsUpdate=!0,zo.instanceMatrix.needsUpdate=!0,Ye.add(Ho,zo),yield;const Aa=new $;Aa.name="Shelf_Ceramic_Tableware_Group",Aa.visible=!h,Ye.add(Aa);const Di=On+Os*.5,Hi=s(Vr(.074,.0155)),zi=s(Vr(.061,.0135));yield;const Ni=s(Al(.048,.036)),ds=(a,d,v)=>{const g=v.reduce((E,Z)=>E+Z.count,0),_=new he(d,be,g);_.name=a,_.castShadow=!1,_.receiveShadow=!0;let B=0;for(const E of v)for(let Z=0;Z<E.count;Z++){const K=Math.sin(Z*2.4+E.x*11)*.001,fe=Math.cos(Z*1.9+E.x*7)*.001;M.position.set(E.x+K,Di+Z*E.stepY,E.z+fe),M.rotation.set(0,0,0),M.scale.set(1,1,1),M.updateMatrix(),_.setMatrixAt(B++,M.matrix)}return _.instanceMatrix.needsUpdate=!0,Aa.add(_),_};ds("Shelf_DinnerPlates_Instanced",Hi,[{x:.94,z:Et-.002,count:5,stepY:.0105},{x:.68,z:Et-.001,count:5,stepY:.0105},{x:-.48,z:Et-.002,count:5,stepY:.0105}]),ds("Shelf_SaladPlates_Instanced",zi,[{x:.44,z:Et+.004,count:4,stepY:.0095},{x:-.98,z:Et+.002,count:4,stepY:.0095}]),ds("Shelf_PrepBowls_Instanced",Ni,[{x:-.74,z:Et+.006,count:3,stepY:.0185}]),yield;const Oa={uColor:{value:new P("#e84b0a")},uCoreColor:{value:new P("#ff9234")},uOpacity:{value:0},uTime:{value:0},uCoolProgress:{value:0},uBounceMode:{value:0},uTilePitch:{value:Yn},uTileOriginX:{value:Ae*.5},uCoveHeight:{value:$e}},Yi=u(new Pe({uniforms:Oa,vertexShader:$a,fragmentShader:Us,transparent:!0,depthWrite:!1,blending:Rt}),!1),Xi=s(new le(1.84,.62)),Ht=new w(Xi,Yi);Ht.name="Backsplash_Firelight_Bounce",Ht.rotation.y=Math.PI,Ht.position.set(0,.312,ee-.0022),Ht.renderOrder=2,Ht.raycast=Ie,ge.add(Ht);const Fe=new $;Fe.name="Commercial_PassLine_Ticket_Rail",Fe.position.set(.12,.305,.708),ge.add(Fe);const no=.54,at=.03,zt=.016,qi=s(new Y(no,at,zt,3,.0022)),hn=new w(qi,W);hn.name="Ticket_Rail_Stainless_Bar",hn.castShadow=!1,hn.receiveShadow=!0,Fe.add(hn);const Zi=s(new Q(no-.018,.0036,.005)),us=new w(Zi,H);us.position.set(0,-at*.5+.001,-.001),us.receiveShadow=!0,Fe.add(us);const Vi=s(new Y(.008,at+.003,zt+.003,2,.0015));for(const a of[-1,1]){const d=new w(Vi,W);d.position.set(a*(no*.5+.002),0,0),d.receiveShadow=!0,Fe.add(d)}const Mt=[.228,.165,.008,-.155,-.228],gr=[!1,!0,!0,!0,!1],Ki=s(new Q(.024,.0125,.0048)),No=new he(Ki,H,Mt.length);No.name="Ticket_Rail_ClipRecesses_Instanced",No.castShadow=!1,No.receiveShadow=!0;const Nt=u(W.clone());Nt.color.set("#8f9caf"),Nt.metalness=.84,Nt.roughness=c?.68:.32,Nt.envMapIntensity=.74;const $i=s(new Y(.0175,.0145,.0058,2,.0014)),Yo=new he($i,Nt,Mt.length);Yo.name="Ticket_Rail_SpringClips_Instanced",Yo.castShadow=!1,Yo.receiveShadow=!0;const Ji=s(new Y(.0145,.0115,.0028,2,9e-4)),Xo=new he(Ji,Nt,Mt.length);Xo.name="Ticket_Rail_ClipJaws_Instanced",Xo.castShadow=!1,Xo.receiveShadow=!0;for(let a=0;a<Mt.length;a++){const d=Mt[a],v=gr[a];M.position.set(d,-at*.5+.007,-zt*.5+.0014),M.rotation.set(0,0,0),M.scale.set(1,1,1),M.updateMatrix(),No.setMatrixAt(a,M.matrix),M.position.set(d,-at*.5+.0044,-zt*.5-.0014),M.rotation.set(v?.14:.06,0,0),M.updateMatrix(),Yo.setMatrixAt(a,M.matrix),M.position.set(d,-at*.5-(v?.0038:.0016),v?-.0026:-.0044),M.rotation.set(v?-.14:-.04,0,0),M.scale.set(1,1,1),M.updateMatrix(),Xo.setMatrixAt(a,M.matrix)}No.instanceMatrix.needsUpdate=!0,Yo.instanceMatrix.needsUpdate=!0,Xo.instanceMatrix.needsUpdate=!0,Fe.add(No,Yo,Xo);const qo=new $;qo.name="Ticket_Rail_Desktop_Detail",qo.visible=!h,Fe.add(qo);const Qi=s(new pe(.0024,.0024,.014,8)),Zo=new he(Qi,W,Mt.length);Zo.name="Ticket_Rail_GripRollers_Instanced",Zo.castShadow=!1,Zo.receiveShadow=!0;const ji=s(new pe(.0018,.0018,.0022,8)),Vo=new he(ji,Nt,Mt.length);Vo.name="Ticket_Rail_ClipRivets_Instanced",Vo.castShadow=!1,Vo.receiveShadow=!0;for(let a=0;a<Mt.length;a++){const d=Mt[a],v=gr[a];M.position.set(d,-at*.5+.0032,-zt*.5+.0018),M.rotation.set(0,0,Math.PI*.5),M.scale.set(1,1,1),M.updateMatrix(),Zo.setMatrixAt(a,M.matrix),M.position.set(d,-at*.5-(v?.0026:8e-4),v?-.0042:-.0058),M.rotation.set(Math.PI*.5,0,0),M.updateMatrix(),Vo.setMatrixAt(a,M.matrix)}Zo.instanceMatrix.needsUpdate=!0,Vo.instanceMatrix.needsUpdate=!0,qo.add(Zo,Vo);const ec=s(new pe(.0026,.0026,.0022,6)),Ko=new he(ec,W,2);Ko.name="Ticket_Rail_MountScrews_Instanced",Ko.castShadow=!1,Ko.receiveShadow=!0;for(let a=0;a<2;a++){const d=a===0?-1:1;M.position.set(d*(no*.5-.016),.0055,-zt*.5-8e-4),M.rotation.set(Math.PI*.5,0,0),M.scale.set(1,1,1),M.updateMatrix(),Ko.setMatrixAt(a,M.matrix)}Ko.instanceMatrix.needsUpdate=!0,qo.add(Ko),yield;const tc=s(new Q(.022,.0062,.0026)),mn=new w(tc,H);mn.name="Ticket_Rail_Station_Bezel",mn.position.set(-no*.5+.044,.0055,-zt*.5-2e-4),mn.receiveShadow=!0,Fe.add(mn);const oc=s(new Q(.016,.0028,.002)),vn=new w(oc,Me);vn.name="Ticket_Rail_Station_Indicator",vn.position.set(-no*.5+.044,.0055,-zt*.5-.0012),vn.receiveShadow=!0,Fe.add(vn);const nt={uTicketFireWarm:{value:0},uTicketTime:{value:0},uTicketCool:{value:1},uTicketFade:{value:0}},fs=u(new Se({color:new P("#ffffff"),map:C,emissive:new P("#000000"),emissiveIntensity:0,metalness:0,roughness:.9,envMapIntensity:.36}),!0,!0);fs.customProgramCacheKey=()=>"kitchen-ticket-fire-bounce-v2",fs.onBeforeCompile=a=>{a.uniforms.uTicketFireWarm=nt.uTicketFireWarm,a.uniforms.uTicketTime=nt.uTicketTime,a.uniforms.uTicketCool=nt.uTicketCool,a.uniforms.uTicketFade=nt.uTicketFade,a.vertexShader=a.vertexShader.replace("#include <common>",`#include <common>
varying vec3 vTicketWorldPos;
varying vec2 vTicketPaperUv;`).replace("#include <project_vertex>",`#include <project_vertex>
vTicketWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vTicketPaperUv = uv;`),a.fragmentShader=a.fragmentShader.replace("#include <common>",`#include <common>
uniform float uTicketFireWarm;
uniform float uTicketTime;
uniform float uTicketCool;
uniform float uTicketFade;
varying vec3 vTicketWorldPos;
varying vec2 vTicketPaperUv;`).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
float pyRailShade = smoothstep( 0.0, 0.24, 1.0 - vTicketPaperUv.y );
float pyBottomCurlCatch = mix( 0.26, 1.0, pow( max( clamp( 1.0 - vTicketPaperUv.y, 0.0, 1.0 ), 1e-4 ), 1.25 ) );
float pySkilletDx = ( vTicketWorldPos.x - 0.03 ) / 0.34;
float pySkilletProx = exp( -( pySkilletDx * pySkilletDx ) );
float pyTicketCool = clamp( uTicketCool, 0.0, 1.0 );
float pyTicketShutoff = 1.0 - smoothstep( 0.84, 0.995, pyTicketCool );
float pyFlickerDamp = mix( 1.0, 0.14, pyTicketCool );
float pyTicketWave = 1.0 - 0.10 * pyFlickerDamp
  + 0.10 * pyFlickerDamp * sin( uTicketTime * 8.4 + vTicketWorldPos.x * 16.0 - vTicketPaperUv.y * 5.0 )
  * cos( uTicketTime * 5.9 - vTicketWorldPos.x * 9.5 );
float pyWarmField = clamp( uTicketFireWarm, 0.0, 1.0 ) * pyTicketShutoff
  * pyBottomCurlCatch * pyRailShade * ( 0.44 + 0.56 * pySkilletProx ) * pyTicketWave;
vec3 pyFireBounceTint = mix(
  vec3( 0.86, 0.28, 0.045 ),
  vec3( 1.00, 0.56, 0.18 ),
  clamp( pyBottomCurlCatch * pySkilletProx * 0.72, 0.0, 1.0 )
);
vec3 pyPaperAmbient = vec3( 0.022, 0.019, 0.015 ) * pyRailShade * clamp( uTicketFade, 0.0, 1.0 );
vec3 pyPaperBounce = ( pyPaperAmbient + pyFireBounceTint * pyWarmField * 0.42 ) * diffuseColor.rgb;
totalEmissiveRadiance = min( totalEmissiveRadiance * diffuseColor.rgb + pyPaperBounce, vec3( 0.46, 0.28, 0.12 ) );`)};const $o=[],yr=.036,Sr=s(new le(no+.036,yr));Sr.translate(0,-yr*.5,0);const xr={value:.48},ac=u(new Pe({uniforms:{uColor:{value:new P("#05080d")},uOpacity:xr,uMode:{value:4},uParams:{value:new Va(.08,4.2,.76,.07)}},vertexShader:gt,fragmentShader:Ja,transparent:!0,depthWrite:!1}),!1),Jo=new w(Sr,ac);Jo.name="Ticket_Rail_Drop_Shadow",Jo.position.set(0,-at*.5+.003,.009),Jo.rotation.y=Math.PI,Jo.renderOrder=2,Jo.raycast=Ie,Fe.add(Jo),$o.push({uniform:xr,baseOpacity:.48});const Mr={value:.46},nc=u(new Pe({uniforms:{uColor:{value:new P("#06090f")},uOpacity:Mr,uMode:{value:3},uParams:{value:new Va(0,0,0,0)}},vertexShader:gt,fragmentShader:Ja,transparent:!0,depthWrite:!1}),!1);$o.push({uniform:Mr,baseOpacity:.46});const Cr=[{x:.165,w:.066,h:.088,curl:.0088,rotZ:.022,cornerTwist:.0022},{x:.008,w:.068,h:.098,curl:.0108,rotZ:-.016,cornerTwist:-.0026},{x:-.155,w:.065,h:.084,curl:.0082,rotZ:.018,cornerTwist:.0019}];for(let a=0;a<Cr.length;a++){const d=Cr[a],v=d.w+.02,g=d.h+.018,_=s(new le(v,g));_.translate(0,-g*.5+.004,0);const B=new w(_,nc);B.name=`Kitchen_Order_Ticket_Shadow_${a+1}`,B.position.set(d.x-.0028,-at*.5+5e-4,.0084),B.rotation.set(0,Math.PI,d.rotZ),B.renderOrder=3,B.raycast=Ie,Fe.add(B);const E=ho.length,Z=a%E,K=(Z+.012)/E,fe=(Z+.988)/E,Ue=s(_l(d.w,d.h,d.curl,K,fe,d.cornerTwist)),V=new w(Ue,fs);V.name=`Kitchen_Order_Ticket_${a+1}`,V.position.set(d.x,-at*.5+.002,.001),V.rotation.set(0,Math.PI,d.rotZ),V.castShadow=!1,V.receiveShadow=!0,Fe.add(V)}yield;const Qo=new $;Qo.name="Kitchen_Counter_Props",o.add(Qo);const Wa=[],jo=(a,d,v,g,_,B,E,Z,K,fe,Ue=0)=>{const V={value:fe},Zt=u(new Pe({uniforms:{uColor:{value:new P("#0b1220")},uOpacity:V,uMode:{value:Z==="radial"?0:1},uParams:{value:new Va(K,0,0,0)}},vertexShader:gt,fragmentShader:Ja,transparent:!0,depthWrite:!1}),!1),_e=new w(s(new le(v,g)),Zt);_e.name=d,_e.rotation.x=-Math.PI*.5,_e.rotation.z=-Ue,_e.position.set(_,B,E),_e.renderOrder=2,_e.raycast=Ie,a.add(_e),Wa.push({uniform:V,baseOpacity:fe})},so=new $;so.name="ScreenLeft_Hero_Prop_Cluster",so.visible=!h,Qo.add(so);let ps=!1;function*br(){if(ps||f)return;ps=!0;const a=new $;a.name="Stainless_Utensil_Crock",a.position.set(1.68,0,.63),so.add(a),jo(a,"Crock_Contact_AO",.16,.16,0,6e-4,0,"radial",.6,.58);const d=[new b(0,.002),new b(.049,.002),new b(.052,.005),new b(.053,.14),new b(.0555,.145),new b(.052,.1475),new b(.049,.144),new b(.0485,.01),new b(0,.01)],v=s(new fo(d,32)),g=new w(v,W);g.castShadow=!1,g.receiveShadow=!0,a.add(g);const _=s(new Zc(.047,24)),B=new w(_,H);B.rotation.x=-Math.PI*.5,B.position.y=.014,B.receiveShadow=!0,a.add(B);const E=new $;E.name="Sculpted_Wooden_Spoon",E.position.set(-.014,.078,.008),E.rotation.set(.14,.32,.21);const Z=s(new pe(.0046,.0056,.118,16)),K=new w(Z,ke);K.scale.set(1,1,.72),K.castShadow=!1,K.receiveShadow=!0,E.add(K);const fe=s(Rl()),Ue=new w(fe,ke);Ue.position.set(0,.054,.001),Ue.rotation.x=.12,Ue.castShadow=!1,Ue.receiveShadow=!0,E.add(Ue),a.add(E),yield;const V=new $;V.name="Slotted_Stainless_Chef_Skimmer",V.position.set(.012,.08,-.008),V.rotation.set(-.1,-.24,-.18);const Zt=s(new pe(.0032,.0036,.116,14)),_e=new w(Zt,W);_e.castShadow=!1,_e.receiveShadow=!0,V.add(_e);const st=s(new Y(.011,.02,.003,2,.001)),ye=new w(st,W);ye.position.set(0,.06,.001),ye.receiveShadow=!0,V.add(ye);const ht=s(Bl(.031)),qe=new w(ht,W);qe.position.set(0,.092,.004),qe.rotation.x=-.18,qe.castShadow=!1,qe.receiveShadow=!0,V.add(qe);const rt=s(new Fr(.0312,.0016,10,24)),Vt=new w(rt,W);Vt.position.copy(qe.position),Vt.rotation.copy(qe.rotation),Vt.receiveShadow=!0,V.add(Vt),a.add(V),yield;const Le=new $;Le.name="Stainless_Kitchen_Tongs",Le.position.set(.002,.05,.016),Le.rotation.set(.18,.58,-.06);const ra=s(new Y(.0095,.118,.0032,2,.001)),Ze=s(new Y(.016,.036,.003,3,.0014)),za=s(new pe(.0034,.0034,.0032,10));for(const Ge of[-1,1]){const se=new $;se.position.set(0,0,0),se.rotation.z=Ge*.075,Le.add(se);const It=new w(ra,W);It.position.set(Ge*.0045,.059,0),It.castShadow=!1,It.receiveShadow=!0,se.add(It);const kt=new w(Ze,W);kt.position.set(Ge*.0055,.125,0),kt.rotation.z=-Ge*.14,kt.castShadow=!1,kt.receiveShadow=!0,se.add(kt);for(const Za of[-.009,0,.009]){const wt=new w(za,W);wt.rotation.z=Math.PI*.5,wt.position.set(Ge*.0015,.125+Za,0),wt.receiveShadow=!0,se.add(wt)}}const Na=s(new Fr(.011,.0018,10,20)),Tt=new w(Na,W);Tt.rotation.x=Math.PI*.5,Tt.position.set(0,.06,0),Tt.receiveShadow=!0,Le.add(Tt),a.add(Le),yield;const Ve=new $;Ve.name="Olive_Oil_Glass_Bottle",Ve.position.set(1.42,0,.56),so.add(Ve),jo(Ve,"OilBottle_Contact_AO",.104,.104,0,6e-4,0,"radial",.58,.56);const ia=[new b(0,.001),new b(.0285,.001),new b(.0315,.005),new b(.0315,.132),new b(.0295,.146),new b(.0165,.168),new b(.0122,.179),new b(.0122,.208),new b(.0142,.212),new b(.0112,.214),new b(.0098,.208)],Ya=s(new fo(ia,32)),Ke=new w(Ya,Ee);Ke.castShadow=!1,Ke.renderOrder=3,Ve.add(Ke);const Xa=[new b(0,.008),new b(.0272,.008),new b(.0284,.012),new b(.0284,.124),new b(.0268,.126),new b(.02,.1246),new b(0,.1242)],ca=s(new fo(Xa,28)),lo=new w(ca,ce);lo.castShadow=!1,Ve.add(lo);const mt=s(new pe(.03195,.03195,.064,32,1,!0)),ve=new w(mt,Re);ve.name="Olive_Oil_Embossed_Label",ve.position.y=.068,ve.rotation.y=1.14,ve.receiveShadow=!0,Ve.add(ve),yield;const ne=new $;ne.name="Stainless_Gravity_Pour_Spout",ne.position.y=.206,ne.rotation.y=Math.PI-.18,Ve.add(ne);const vt=s(new pe(.0128,.0114,.012,20)),qa=new w(vt,jt);qa.position.y=.006,qa.receiveShadow=!0,ne.add(qa);const _n=s(new pe(.0082,.0126,.019,22)),Pn=new w(_n,W);Pn.position.y=.02,Pn.castShadow=!1,Pn.receiveShadow=!0,ne.add(Pn);const _c=new Hs([new de(0,.028,0),new de(.003,.044,0),new de(.013,.056,0),new de(.023,.06,0)]),Pc=s(new Ur(_c,16,.0034,12,!1)),Ms=new w(Pc,W);Ms.castShadow=!1,Ms.receiveShadow=!0,ne.add(Ms);const Ic=s(new pe(.0044,.0046,.0045,14)),In=new w(Ic,W);In.position.set(.0245,.0605,0),In.rotation.z=-1.22,In.receiveShadow=!0,ne.add(In);const kc=s(new Y(.018,.0018,.0032,2,5e-4)),kn=new w(kc,W);kn.position.set(.015,.063,0),kn.rotation.z=-.32,kn.receiveShadow=!0,ne.add(kn);const Rc=s(new pe(.0014,.0014,.014,10)),Rn=new w(Rc,W);Rn.position.set(-.005,.032,0),Rn.rotation.z=.22,Rn.receiveShadow=!0,ne.add(Rn),yield;const _t=new $;_t.name="Stainless_Basil_Herb_Pot",_t.position.set(1.9,0,.61),_t.scale.setScalar(.78),so.add(_t),jo(_t,"BasilPot_Contact_AO",.144,.144,0,6e-4,0,"radial",.58,.58);const Bc=[new b(0,.001),new b(.041,.001),new b(.044,.005),new b(.0545,.092),new b(.0568,.099),new b(.054,.103),new b(.049,.101),new b(.047,.086),new b(0,.086)],Gc=s(new fo(Bc,32)),Cs=new w(Gc,R);Cs.castShadow=!1,Cs.receiveShadow=!0,_t.add(Cs);const Ac=s(Zr(.048,.011,.0044,1397705036)),Bn=new w(Ac,mo);Bn.name="Basil_Displaced_Soil_Mound",Bn.position.y=.087,Bn.receiveShadow=!0,_t.add(Bn),yield;const Oc=s(kl()),Kt=Je(1111577417),bs=[{baseX:0,baseZ:0,tipX:.004,tipY:.218,tipZ:-.005,tiers:[.38,.6,.82,1],counts:[2,2,1,3]},{baseX:-.011,baseZ:.008,tipX:-.026,tipY:.204,tipZ:.02,tiers:[.4,.62,.84,1],counts:[2,2,1,3]},{baseX:.012,baseZ:-.007,tipX:.028,tipY:.206,tipZ:-.018,tiers:[.4,.62,.84,1],counts:[2,2,1,3]},{baseX:-.02,baseZ:.012,tipX:-.056,tipY:.184,tipZ:.032,tiers:[.44,.72,1],counts:[2,2,2]},{baseX:.021,baseZ:.011,tipX:.058,tipY:.186,tipZ:.03,tiers:[.44,.72,1],counts:[2,2,2]},{baseX:-.017,baseZ:-.016,tipX:-.05,tipY:.178,tipZ:-.044,tiers:[.44,.72,1],counts:[2,2,2]},{baseX:.018,baseZ:-.015,tipX:.052,tipY:.18,tipZ:-.041,tiers:[.44,.72,1],counts:[2,2,2]},{baseX:.002,baseZ:.021,tipX:.006,tipY:.176,tipZ:.056,tiers:[.44,.72,1],counts:[2,2,2]},{baseX:-.003,baseZ:-.022,tipX:-.007,tipY:.174,tipZ:-.055,tiers:[.44,.72,1],counts:[2,2,2]}],Wc=bs.reduce((Ge,se)=>Ge+se.counts.reduce((It,kt)=>It+kt,0),0),Pt=new he(Oc,Ot,Wc);Pt.name="Genovese_Basil_Leaves_Instanced",Pt.castShadow=!1,Pt.receiveShadow=!0;const Fc=new P("#cbe8c2"),Or=new P("#e6f7df"),Uc=new P("#ffffff"),Ts=new P;let _s=0;for(let Ge=0;Ge<bs.length;Ge++){(Ge===3||Ge===6)&&(yield);const se=bs[Ge],It=new Hs([new de(se.baseX,.09,se.baseZ),new de((se.baseX+se.tipX)*.45,.09+(se.tipY-.09)*.52,(se.baseZ+se.tipZ)*.45),new de(se.tipX,se.tipY,se.tipZ)]),kt=s(new Ur(It,7,.002,6,!1)),Za=new w(kt,vo);Za.castShadow=!1,Za.receiveShadow=!0,_t.add(Za);for(let wt=0;wt<se.tiers.length;wt++){const Gn=se.tiers[wt],Lc=It.getPoint(Gn),Wr=se.counts[wt];for(let Ps=0;Ps<Wr;Ps++){const Ec=Ge*1.18+wt*(Math.PI*.5)+Ps*Math.PI*2/Wr+(Kt()-.5)*.48,Dc=-.28-(1-Gn)*.28+(Kt()-.5)*.22,Hc=(Kt()-.5)*.34,Is=(.74+(1-Math.abs(Gn-.7))*.44)*(.88+Kt()*.24),zc=Is*(.9+Kt()*.22),Nc=Is*(.82+Kt()*.38),Yc=Is*(.92+Kt()*.2);M.position.copy(Lc),M.rotation.set(Dc,Ec,Hc),M.scale.set(zc,Nc,Yc),M.updateMatrix(),Pt.setMatrixAt(_s,M.matrix);const ks=F.clamp(Gn*.68+Kt()*.32,0,1);ks<.5?Ts.copy(Fc).lerp(Or,ks*2):Ts.copy(Or).lerp(Uc,(ks-.5)*2),Pt.setColorAt(_s,Ts),_s++}}}Pt.instanceMatrix.needsUpdate=!0,Pt.instanceColor&&(Pt.instanceColor.needsUpdate=!0),_t.add(Pt)}h||(yield*br(),yield);const ea=new $;ea.name="ScreenRight_Prep_Cluster";const Tr=h?$r:Kr;ea.position.set(Tr.x,0,Tr.z),Qo.add(ea);const ro=.225,hs=.04,Ct=.23,Fa=.003,ms=.0052,Yt=.0135,sc=.0085,_r=.04;jo(ea,"ButcherBoard_Contact_AO",ro+.068,Ct+.064,0,6e-4,0,"rect",.72,.46,_r);const Xe=new $;Xe.name="EndGrain_Walnut_Butcher_Board",Xe.position.set(0,Fa,0),Xe.rotation.y=_r,ea.add(Xe);const rc=s(new pe(.011,.012,Fa,14));for(const a of[-1,1])for(const d of[-1,1]){const v=new w(rc,jt);v.position.set(a*(ro*.5-.032),-Fa*.5,d*(Ct*.5-.028)),v.receiveShadow=!0,Xe.add(v)}const ta=hs-ms,Ua=2.7,ic=s(Qa(new Y(ro,ta,Ct,4,.0036),0,ta*.5,0,Ua)),wn=new w(ic,we);wn.position.y=ta*.5,wn.castShadow=!0,wn.receiveShadow=!0,Xe.add(wn),yield;const vs=s(new le(ro-Yt*1.4,Ct-Yt*1.4));vs.rotateX(-Math.PI*.5),Qa(vs,0,ta+2e-4,0,Ua);const ws=new w(vs,At);ws.position.y=ta+2e-4,ws.receiveShadow=!0,Xe.add(ws);const gs=ms+4e-4,oa=ta+ms*.5;for(const a of[-1,1]){const d=a*(Ct*.5-Yt*.5),v=s(Qa(new Y(ro,gs,Yt,3,.0022),0,oa,d,Ua)),g=new w(v,we);g.position.set(0,oa,d),g.castShadow=!1,g.receiveShadow=!0,Xe.add(g)}for(const a of[-1,1]){const d=a*(ro*.5-Yt*.5),v=s(Qa(new Y(Yt,gs,Ct-Yt*2+.002,3,.0022),d,oa,0,Ua)),g=new w(v,we);g.position.set(d,oa,0),g.castShadow=!1,g.receiveShadow=!0,Xe.add(g)}yield;const Pr=(Yt+sc)*2,cc=s(Qa(new Y(ro-Pr,gs,Ct-Pr,3,.0024),0,oa,0,Ua)),gn=new w(cc,we);gn.position.y=oa,gn.castShadow=!1,gn.receiveShadow=!0,Xe.add(gn),yield;const aa=new $;aa.name="Draped_FrenchBistro_Chef_Towel",aa.position.set(-.06,0,0),aa.rotation.y=-.03,Xe.add(aa);const lc=s(Gl(hs,Ct,Fa)),ys=new w(lc,Ne);ys.castShadow=!1,ys.receiveShadow=!0,aa.add(ys),jo(aa,"ChefTowelTail_Contact_AO",.106,.06,.002,-Fa+6e-4,-Ct*.5-.028,"rect",.48,.34),yield;const bt=new $;bt.name="Smoked_Stoneware_Salt_Cellar",bt.position.set(.05,hs,-.014),bt.rotation.y=.24,Xe.add(bt),jo(bt,"SaltCellar_Contact_AO",.092,.092,0,4e-4,0,"radial",.58,.52);const dc=[new b(0,.001),new b(.0285,.001),new b(.0325,.005),new b(.0345,.032),new b(.0358,.0365),new b(.0328,.0385),new b(.0298,.0355),new b(.0292,.008),new b(0,.008)],uc=s(new fo(dc,32)),Ss=new w(uc,ze);Ss.castShadow=!1,Ss.receiveShadow=!0,bt.add(Ss);const fc=s(Zr(.029,.01,.0032,1396788308)),yn=new w(fc,J);yn.name="Coarse_Sea_Salt_Mound",yn.position.y=.024,yn.receiveShadow=!0,bt.add(yn);const pc=s(new Vc(.0022,0)),Ir=10,na=new he(pc,J,Ir);na.name="SeaSalt_Flakes_Instanced",na.castShadow=!1,na.receiveShadow=!0;const Xt=Je(1179402571);for(let a=0;a<Ir;a++){const d=Xt()*.02,v=Xt()*Math.PI*2;M.position.set(Math.cos(v)*d,.031+(1-d/.024)*.004,Math.sin(v)*d),M.rotation.set(Xt()*Math.PI,Xt()*Math.PI,Xt()*Math.PI),M.scale.set(.8+Xt()*.6,.45+Xt()*.4,.8+Xt()*.6),M.updateMatrix(),na.setMatrixAt(a,M.matrix)}na.instanceMatrix.needsUpdate=!0,bt.add(na);const sa=new $;sa.name="Horizontal_Olivewood_Salt_Scoop",sa.position.set(.004,.0398,-.004),sa.rotation.set(.03,.36,-.04);const hc=s(new pe(.0021,.0025,.056,12)),La=new w(hc,ke);La.rotation.z=Math.PI*.5,La.position.set(.011,0,0),La.castShadow=!1,La.receiveShadow=!0,sa.add(La);const mc=s(new Rs(.0076,14,10,0,Math.PI*2,Math.PI*.42,Math.PI*.58)),Ea=new w(mc,ke);Ea.scale.set(1.22,.56,.88),Ea.position.set(-.017,.0012,0),Ea.castShadow=!1,Ea.receiveShadow=!0,sa.add(Ea),bt.add(sa),yield;const qt=[];o.traverse(a=>{a instanceof w&&a.castShadow&&qt.push(a)});let Sn=null;const kr=a=>{if(Sn!==a){Sn=a;for(let d=0;d<qt.length;d++)qt[d].castShadow=a}};ae();let N=0,Rr="grill",Da=null,io=1,xn=!1,Ha=0,co=0;const Mn=We.wash.clone();let Cn=fa;const Br=()=>{if(c){const a=po(h?t0:e0,Cn);c.albedoMap.anisotropy!==a&&(c.albedoMap.anisotropy=a,c.roughnessMap.anisotropy=a,c.normalMap.anisotropy=a,c.albedoMap.needsUpdate=!0,c.roughnessMap.needsUpdate=!0,c.normalMap.needsUpdate=!0)}if(S){const a=po(h?jr:Qr,Cn);S.map.anisotropy!==a&&(S.map.anisotropy=a,S.normalMap.anisotropy=a,S.roughnessMap.anisotropy=a,S.map.needsUpdate=!0,S.normalMap.needsUpdate=!0,S.roughnessMap.needsUpdate=!0)}if(C){const a=po(h?2:8,Cn);C.anisotropy!==a&&(C.anisotropy=a,C.needsUpdate=!0)}},vc=()=>{O||f||(O=!0,I=Yr(),I&&(p(I),Ot.map=I,Ot.needsUpdate=!0),A=Xr(),A&&(p(A),Re.map=A,Re.needsUpdate=!0))},Gr=(a,d,v)=>{for(let g=0;g<l.length;g++){const _=l[g];if(_.material===a){_.baseEnvMapIntensity=d,v!==void 0&&(_.baseRoughness=v);break}}},xs=a=>{const d=a>=.995;kr(a>=.45);for(let v=0;v<l.length;v++){const g=l[v],_=g.material,B=_ instanceof Se?_:null;if(g.baseTransparent){_.opacity=d?g.baseOpacity:g.baseOpacity*a,_.depthWrite=d?g.baseDepthWrite:g.baseDepthWrite&&a>.35,B&&(B.envMapIntensity=d?g.baseEnvMapIntensity:g.baseEnvMapIntensity*a);continue}B&&(g.baseColor&&(d?B.color.copy(g.baseColor):B.color.copy(g.baseColor).multiplyScalar(a)),B.envMapIntensity=d?g.baseEnvMapIntensity:g.baseEnvMapIntensity*a,B.roughness=d?g.baseRoughness:F.lerp(1,g.baseRoughness,a),!g.dynamicEmissive&&g.baseEmissiveIntensity>0&&(B.emissiveIntensity=d?g.baseEmissiveIntensity:g.baseEmissiveIntensity*a))}},bn=(a,d)=>{const v=F.clamp(d,0,1.35),g=Da!==null?Da:io;v>.02&&g<=.02&&(Ha=F.clamp(v,0,1.15));const _=F.smoothstep(g,0,1),B=1-F.smoothstep(g,.84,.995),E=Math.pow(Math.max(0,1-_),1.45)*B,Z=.92+.08*Math.sin(a*F.lerp(2.1,1,_)),K=xn||Ha>.02||v>.02||Da!==null&&g>.005,fe=v>.02&&g<=.02?F.clamp(v,0,1.15):Ha>.02?Ha:K?Math.max(v,1):0,Ue=Math.pow(Math.max(0,1-F.clamp(g/.6,0,1)),2.15),V=K?fe*Ue:0,Zt=Math.exp(-3.6),_e=Math.max(0,(Math.exp(-3.6*g)-Zt)/(1-Zt)),st=Math.pow(_e,1.15)*B,ye=K?fe*(.48*st):0,ht=y>.25&&N>.02&&B>.001&&(V>.003||ye>.003);ft.visible=ht,ut.uTime.value=a,ut.uCoolProgress.value=g,ut.uActiveHeat.value=ht?V:0,ut.uResidualEmber.value=ht?ye:0,ut.uOpacity.value=ht?N:0;const qe=F.lerp(.14,.025,_),rt=1-qe+qe*Math.sin(a*7.8)*Math.cos(a*11.7),Vt=Math.min(.52,v*.4*rt)*E,Le=K?ye*.032*Z:0,ra=Math.max(Vt,Le)*N;Oa.uTime.value=a,Oa.uCoolProgress.value=g,Oa.uOpacity.value=ra,Ht.visible=ra>.002;const Ze=!h&&N>.02,za=Math.min(.45,v*.36*rt)*E,Na=K?ye*.028*Z:0,Tt=Ze?Math.max(za,Na)*N:0;Eo.uTime.value=a,Eo.uCoolProgress.value=g,Eo.uOpacity.value=Tt,Te&&(Te.visible=Tt>.002);const Ve=Ze?Math.max(F.clamp(v*.85*rt*E,0,1),K?ye*.08*Z:0):0;ie.emissiveIntensity=Ze?(.055+.24*Ve)*N:0;const ia=F.clamp(v*.92*rt*E,0,1),Ya=K?ye*.12*Z:0,Ke=Math.max(ia,Ya);nt.uTicketFireWarm.value=Ke*N,nt.uTicketTime.value=a,nt.uTicketCool.value=g,nt.uTicketFade.value=N;const Xa=Math.min(.19,v*.155*rt)*E,ca=K?ye*.03*Z:0,lo=Math.max(Xa,ca)*N;wa.uTime.value=a,wa.uCoolProgress.value=g,wa.uOpacity.value=lo,Lt.visible=lo>.002;const mt=Math.max(v*E,K?ye*.1:0),ve=Math.max(v*E,K?V*.65+ye*.42:0);St.uTime.value=a,St.uCoolProgress.value=g,St.uFireIntensity.value=mt,St.uBezelHeat.value=ve;const ne=F.lerp(1,.25,_);tt.uTime.value=a,tt.uCoolProgress.value=g,tt.uFireIntensity.value=Math.max(v*E,K?ye*.08:0),tt.uFireDirection.value.set((Math.sin(a*4.3)*.16+Math.cos(a*7.1)*.07)*ne,1,-.22+Math.cos(a*3.7)*.09*ne).normalize();const vt=.5+.5*Math.sin(a*1.65),qa=Math.pow(Math.max(0,1-_),1.6)*B,_n=!h&&y>.001&&N>.002?(.036+.014*vt+v*.032*E)*qa*N:0;ot.visible=_n>.0015,Mo.uOpacity.value=ot.visible?_n:0},Tn=a=>{if(f)return;Qs.uOpacity.value=.24*a;for(let B=0;B<Wa.length;B++)Wa[B].uniform.value=Wa[B].baseOpacity*a;for(let B=0;B<$o.length;B++)$o[B].uniform.value=$o[B].baseOpacity*a;const d=!h&&a>.002;hr.uOpacity.value=d?.42*a:0,mr.uOpacity.value=d?.29*a:0,Nn.uOpacity.value=d?.068*a:0,je.emissiveIntensity=d?1.08*a:0,Me.emissiveIntensity=a>.002?.68*a:0,d||(Eo.uOpacity.value=0,Te&&(Te.visible=!1),ie.emissiveIntensity=0);const v=!h&&y>.85&&a>.04,g=F.smoothstep(y,.85,.99);to&&(to.visible=v,tt.uOpacity.value=v?a*g:0);const _=y>.25&&a>.02;oo.visible=_,St.uOpacity.value=_?a:0,_||(ft.visible=!1,ut.uOpacity.value=0)},wc=()=>{if(qt.length=0,o.traverse(a=>{a instanceof w&&a.castShadow&&qt.push(a)}),Sn!==null)for(let a=0;a<qt.length;a++)qt[a].castShadow=Sn},gc=()=>{if(f)return;let a=!1;if(!is){for(const d of vr());a=!0}if(!ps){for(const d of br());a=!0}a&&(wc(),N>0&&xs(N))},yc=a=>{if(f)return;h=a,h?qs():(vc(),gc(),Zs()),so.visible=!h;const d=h?$r:Kr;ea.position.set(d.x,0,d.z),Ce.visible=!h,Aa.visible=!h,qo.visible=!h,ot.visible=!h,Ut.visible=!h,h&&(Mo.uOpacity.value=0);const v=a?.022:.036;R.normalScale.set(v,v),D.normalScale.set(v,v),q.normalScale.set(v,v),W.normalScale.set(v,v),Nt.normalScale.set(v,v),ie.normalScale.set(v,v),Br();const g=a?.38:.46,_=c?a?1.04:.99:a?.48:.44,B=a?.31:.38;R.envMapIntensity=g,R.roughness=_,D.envMapIntensity=B,Gr(R,g,_),Gr(D,B),N>0&&xs(N),Tn(N),bn(co,go)},Sc=a=>{f||(dt=Number.isFinite(a)?a:.04,tt.uRobotZ.value=dt)},xc=a=>{f||(Cn=po(a,fa),Br())},Mc=a=>{if(f)return;Da=Number.isFinite(a)?F.clamp(a,0,1):0,bn(co,go)},Ar=a=>{if(f)return;const d=F.clamp(a,0,1);if(y=d,d<=.001){N=0,io=1,xn=!1,Ha=0,kr(!1),o.visible=!1,Qe.emissiveIntensity=0,ce.emissiveIntensity=0,Me.emissiveIntensity=0,nt.uTicketFireWarm.value=0,nt.uTicketCool.value=1,nt.uTicketFade.value=0,fn.uOpacity.value=0,Oa.uOpacity.value=0,Ht.visible=!1,Eo.uOpacity.value=0,Te&&(Te.visible=!1),ie.emissiveIntensity=0,wa.uOpacity.value=0,Lt.visible=!1,tt.uOpacity.value=0,tt.uFireIntensity.value=0,St.uOpacity.value=0,St.uFireIntensity.value=0,St.uBezelHeat.value=0,ut.uOpacity.value=0,ut.uActiveHeat.value=0,ut.uResidualEmber.value=0,ft.visible=!1,Nn.uOpacity.value=0,Mo.uOpacity.value=0,ot.visible=!1,Tn(0);return}o.visible=!0;const v=1-Math.pow(1-d,3),g=1-v;o.position.y=-.26*g,ge.position.y=-.075*g,Qo.position.y=.028*g;const _=F.lerp(.94,1,v);Qo.scale.setScalar(_),N=F.smoothstep(d,.02,.82),xs(N),Qe.emissiveIntensity=.72*N,ce.emissiveIntensity=.26*N,fn.uOpacity.value=.14*N,Tn(N),bn(co,go)},Cc=a=>{if(f)return;const d=al(a),v=Fs[d];Rr=d,Me.color.copy(v.base),Me.emissive.copy(v.emissive);for(let g=0;g<l.length;g++)if(l[g].material===Me){l[g].baseColor?l[g].baseColor.copy(v.base):l[g].baseColor=v.base.clone();break}N>0&&N<.995&&Me.color.multiplyScalar(N),co<=0&&(Mn.copy(v.wash),Mo.uColor.value.copy(Mn))},bc=(a,d)=>{if(f||!o.visible)return;const v=co>0?F.clamp(a-co,0,.1):0;co=a;const g=F.clamp(d,0,1.35);go=g,g>.12&&(xn=!0),Da===null&&(g>.12?io+=(0-io)*(v>0?1-Math.exp(-6*v):1):xn?io=Math.min(1,io+(v>0?v/4.5:.02)):io=1);const _=Fs[Rr];Mn.lerp(_.wash,.12),Mo.uColor.value.copy(Mn),bn(a,g),Qe.emissiveIntensity=.72*N,ce.emissiveIntensity=.26*N,fn.uOpacity.value=.14*N,Tn(N),y>=.999&&(o.position.y=0)},Tc=a=>{if(f)return;f=!0,da=Math.max(0,da-1),qs(),Te=null;const d=new Set(n),v=new Set(r),g=new Set(i);o.traverse(_=>{if(_ instanceof he&&_.dispose(),_ instanceof w){_.geometry instanceof ha&&d.add(_.geometry);const B=Array.isArray(_.material)?_.material:[_.material];for(const E of B){if(!E)continue;v.add(E);const Z=E;for(const K of["map","normalMap","roughnessMap","metalnessMap","emissiveMap","alphaMap","aoMap"]){const fe=Z[K];fe instanceof Lr&&fe!==e&&g.add(fe)}}}}),o.removeFromParent(),o.clear();for(const _ of d)_.dispose();for(const _ of v){const B=_;for(const E of["map","normalMap","roughnessMap","metalnessMap","emissiveMap","alphaMap","aoMap"])B[E]instanceof Lr&&(B[E]=null);_.dispose()}for(const _ of g)_.dispose();I=null,A=null,n.length=0,r.length=0,i.length=0,l.length=0,qt.length=0,Wa.length=0,$o.length=0,da===0&&(a?.releaseCache||h)&&nl()};return Ar(0),m=!0,{group:o,setRevealProgress:Ar,setZone:Cc,setViewportMobile:yc,setRobotZ:Sc,setInductionCooling:Mc,setMaxAnisotropy:xc,update:bc,dispose:Tc}}finally{if(!m&&!f){f=!0,da=Math.max(0,da-1),o.traverse(c=>{c instanceof he&&c.dispose()}),o.removeFromParent(),o.clear();for(const c of new Set(n))c.dispose();for(const c of new Set(r))c.dispose();for(const c of new Set(i))c!==e&&c.dispose();n.length=0,r.length=0,i.length=0,l.length=0}}}function Ul(e){const t=I0(e,null);for(;;){const o=t.next();if(o.done)return o.value}}async function Ll(e,t){const o=sl(t,a0),n=typeof window<"u"&&window.innerWidth<=960,r=await Ol(n,o),i=I0(e,r);try{for(;;){const l=i.next();if(l.done)return l.value;await o()}}catch(l){throw i.return(void 0),l}}export{Ul as createKitchenCounter,Ll as createKitchenCounterAsync,nl as disposeKitchenCounterTextureCache};
