import{R as as}from"./three-addons-BgFiUogd.js";import{p as Jt,r as Le,G as Oo,R as To,d as Dt,C as he,M as ue,e as ee,h as Ao,w as Di,k as us,S as vt,x as Ho,A as pn,N as Go,g as dr,T as Hi,D as Do,y as Ka,z as Qa,J as Za,K as $a,Q as pr,X as vr,V as fo,Y as yr,Z as Sr,_ as Ds,$ as pt,c as Lo,a0 as yn,a1 as Sn,a2 as gn,v as ho,a3 as Co,u as Ht,t as gr,a4 as La,n as q,s as Gn,L as Ks,F as br,l as xr,m as Mr,f as Es}from"./three-core-C9FGKQpY.js";function Ui(i,a=!1){const n=i[0].index!==null,e=new Set(Object.keys(i[0].attributes)),o=new Set(Object.keys(i[0].morphAttributes)),t={},f={},c=i[0].morphTargetsRelative,r=new Jt;let s=0;for(let u=0;u<i.length;++u){const v=i[u];let d=0;if(n!==(v.index!==null))return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+". All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them."),null;for(const l in v.attributes){if(!e.has(l))return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+'. All geometries must have compatible attributes; make sure "'+l+'" attribute exists among all geometries, or in none of them.'),null;t[l]===void 0&&(t[l]=[]),t[l].push(v.attributes[l]),d++}if(d!==e.size)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+". Make sure all geometries have the same number of attributes."),null;if(c!==v.morphTargetsRelative)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+". .morphTargetsRelative must be consistent throughout all geometries."),null;for(const l in v.morphAttributes){if(!o.has(l))return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+".  .morphAttributes must be consistent throughout all geometries."),null;f[l]===void 0&&(f[l]=[]),f[l].push(v.morphAttributes[l])}if(a){let l;if(n)l=v.index.count;else if(v.attributes.position!==void 0)l=v.attributes.position.count;else return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+". The geometry must have either an index or a position attribute"),null;r.addGroup(s,l,u),s+=l}}if(n){let u=0;const v=[];for(let d=0;d<i.length;++d){const l=i[d].index;for(let h=0;h<l.count;++h)v.push(l.getX(h)+u);u+=i[d].attributes.position.count}r.setIndex(v)}for(const u in t){const v=ja(t[u]);if(!v)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the "+u+" attribute."),null;r.setAttribute(u,v)}for(const u in f){const v=f[u][0].length;if(v===0)break;r.morphAttributes=r.morphAttributes||{},r.morphAttributes[u]=[];for(let d=0;d<v;++d){const l=[];for(let y=0;y<f[u].length;++y)l.push(f[u][y][d]);const h=ja(l);if(!h)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the "+u+" morphAttribute."),null;r.morphAttributes[u].push(h)}}return r}function ja(i){let a,n,e,o=-1,t=0;for(let s=0;s<i.length;++s){const u=i[s];if(a===void 0&&(a=u.array.constructor),a!==u.array.constructor)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes."),null;if(n===void 0&&(n=u.itemSize),n!==u.itemSize)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes."),null;if(e===void 0&&(e=u.normalized),e!==u.normalized)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes."),null;if(o===-1&&(o=u.gpuType),o!==u.gpuType)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes."),null;t+=u.count*n}const f=new a(t),c=new Le(f,n,e);let r=0;for(let s=0;s<i.length;++s){const u=i[s];if(u.isInterleavedBufferAttribute){const v=r/n;for(let d=0,l=u.count;d<l;d++)for(let h=0;h<n;h++){const y=u.getComponent(d,h);c.setComponent(d+v,h,y)}}else f.set(u.array,r);r+=u.count*n}return o!==void 0&&(c.gpuType=o),c}const Ja=.0038,Wi=.203,Ni=.183,mo=.0068,is=.006,On=.001,wr=Wi-is,Ar=Ni-is,ei=mo-On,_r=On*On,Vi=.118,Yi=.0748,vn=.0732,Tr=.1145,Pa=Vi+75e-5,Ba=Yi+.00175,Cr=.0064,Rr=Tr+18e-5,Pr=.08*.08,qi=-2.48,Bo=Math.cos(qi),zo=-Math.sin(qi),ls=.112,Hs=.242,Er=1/(Hs-ls),za=.015,Fr=1/za,Xi=ls-za,Ir=Hs+za,Ki=.0604,Qi=.034,kr=.0021,es=.0058,Lr=.0204,Br=.003,zr=.0078,Or=.0065,Zi=-.042,$i=.018,zs=.235,ya=-.0012,Sa=.0016,ji=Math.PI/4,ti=Math.cos(ji),oi=Math.sin(ji),mn=1/150,Gr=-9.81,Ji=Gr*mn*mn,ni=.05,si=5,Fs=6,Ln=.985,Dr=.938,Hr=.952,ai=.805,ii=.34,Ur=.006,Wr=.008,li=.012,ri=.84,Nr=.1,ci=.52,Vr=.015,Yr=.03,ui=16e-11,qr=4e-9,Xr=9e-10,Kr=49e-9,Qr=1225e-12,Zr=6,fi=54,ts=60,$r=26,el=(Pa+.018)*(Pa+.018),jr=1/el,Us=Ba+.088,Jr=1/(Us-vn),e0=10.6,t0=23.2,mi=.35,o0=.044,tl=.052,ol=.014,n0=1/(tl-ol),hi=Ba+.054,s0=1/.054,di=.995,Is=.5,pi=.35,a0=.25,i0=.115,l0=.21,r0=.108,vi=.984*.984,c0=.85,u0=.7,f0=.6,m0=1.04,h0=1.11,d0=1.14,p0=.036,v0=.036,y0=.0015,S0=.266,os=24,ns=.22,ks=.045,g0=.056,yi=.0034,b0=.05*.05,nl=0,sl=1,al=2,il=3,ll=4,rl=5,Qs=6,cl=7,x0=8,ul=9,fl=10,Zs=11,Oa=12,ml=13,hl=14,dl=15,Ga=16,pl=17,Da=18,Ha=19,vl=20,yl=21,Sl=22,gl=23,bl=24,xl=25,Ml=26,wl=27,M0=28,ga=0,ba=1,Ls=2,Al=3,_l=4,Tl=5,Cl=6,Rl=7,Pl=8,El=9,Fl=10,Il=11,kl=12,Si=13,w0=14;function A0(i,a,n,e,o,t,f,c,r){for(let s=0;s<r;s++){const u=e[s],v=o[s],d=i[u],l=a[u],h=n[u],y=i[v],g=a[v],p=n[v],m=y-d,S=g-l,I=p-h,P=m*m+S*S+I*I,C=t[s],b=(P-C)/(P+C),F=b*f[s],A=b*c[s];i[u]=d+m*F,a[u]=l+S*F,n[u]=h+I*F,i[v]=y-m*A,a[v]=g-S*A,n[v]=p-I*A}}function _0(i,a,n,e,o,t,f,c,r){for(let s=r-1;s>=0;s--){const u=e[s],v=o[s],d=i[u],l=a[u],h=n[u],y=i[v],g=a[v],p=n[v],m=y-d,S=g-l,I=p-h,P=m*m+S*S+I*I,C=t[s],b=(P-C)/(P+C),F=b*f[s],A=b*c[s];i[u]=d+m*F,a[u]=l+S*F,n[u]=h+I*F,i[v]=y-m*A,a[v]=g-S*A,n[v]=p-I*A}}function T0(i,a,n,e,o,t,f,c,r,s){const u=s?r-1:0,v=s?-1:r,d=s?-1:1;for(let l=u;l!==v;l+=d){const h=o[l],y=t[l],g=e[h],p=e[y],m=g+p;if(m<=0)continue;const S=i[h],I=a[h],P=n[h],C=i[y],b=a[y],F=n[y],A=C-S,_=b-I,M=F-P,x=A*A+_*_+M*M,w=f[l],k=(x-w)/(x+w)*(c[l]/m),B=A*k,H=_*k,z=M*k;g>0&&(i[h]=S+B*g,a[h]=I+H*g,n[h]=P+z*g),p>0&&(i[y]=C-B*p,a[y]=b-H*p,n[y]=F-z*p)}}function C0(i,a,n,e,o,t,f,c,r,s,u,v,d,l,h){const y=l[Fl],g=l[Il],p=h[Qs],m=h[Zs],S=g*23,I=g*38.5,P=Math.sin(S),C=Math.cos(S),b=Math.sin(I),F=Math.cos(I),A=-Ji*y;for(let _=0;_<v;_++){if(d!==0&&e[_]===0)continue;const M=a[_];if(M>=Us)continue;const x=i[_],w=n[_],k=x*x+w*w;if(k>=el)continue;const B=1-k*jr,H=M<=p?1:(Us-M)*Jr,z=.58*(P*c[_]+C*r[_])+.42*(b*s[_]+F*u[_]),G=o[_],L=A*H,N=k<m?2.15*B*B*(.38+.62*z):0;a[_]=M+L*(N+.1*G*z);const E=L*.085*G*z;i[_]=x+t[_]*E,n[_]=w+f[_]*E}}function R0(i,a,n,e,o,t,f,c,r,s,u,v,d,l,h){const y=l[Tl],g=l[Cl],p=l[Rl],m=h[Qs],S=h[Da],I=h[Ha],P=h[wl],C=h[xl],b=h[Ml];let F=1/0,A=-1/0;const _=m+ol,M=m+tl,x=mo+.006;for(let w=0;w<d;w++){v[w]=0;const k=i[w],B=a[w],H=n[w];let z=(k-e[w])*y,G=(B-o[w])*g,L=(H-t[w])*y;if(G<0&&B>x){const U=f[w];let R=-G*(e0+t0*U);if(B<hi&&B>vn&&(R+=-G*14*U*((hi-B)*s0)),G*=1-(R>mi?mi:R),B>_){const V=B>=M?1:(B-_)*n0,Q=-G*o0*V;z+=c[w]*Q,L+=r[w]*Q}}if(p>0&&B<P&&B>mo+.004){const U=k*k+H*H;if(U>b){const R=u[w];if(R>0){let V=(B-mo)*I;V<0?V=0:V>1&&(V=1);const Q=C+S*V;if(U>Q*Q){const oe=Math.sqrt(U),ae=oe-Q,le=ae>.022?.022:ae,$=p*R*le/(.012*oe);z-=k*$,L-=H*$}}}}e[w]=k,o[w]=B,t[w]=H;const N=k+z,E=B+G+s[w],O=H+L;i[w]=N,a[w]=E,n[w]=O,E<F&&(F=E),O>A&&(A=O)}l[Al]=F,l[_l]=A}function xa(i,a,n,e,o,t,f,c){const r=c[nl],s=c[sl],u=c[al],v=c[il],d=c[ll],l=c[rl],h=c[Qs],y=c[cl],g=c[ul],p=c[fl],m=c[Zs],S=c[Oa],I=c[ml],P=c[hl],C=c[dl],b=c[Ga],F=c[pl],A=c[Da],_=c[Ha];for(let M=0;M<t;M++){if(f!==0&&e[M]===0)continue;let x=a[M],w=n[M];if(x>=r&&w<=zs)continue;let k=i[M],B=0;if(k<Zi&&w>$i&&x<s){const H=k*Bo+w*zo;if(H>Xi&&H<Ir){const z=-k*zo+w*Bo,G=z<0?-z:z;if(G<u){const L=H<ls?ls:H>Hs?Hs:H,N=H-L,E=(L-ls)*Er,O=u-Br*E;if(G<O){const U=Ki+Qi*E+kr*E*(1-E),R=x-U,V=R>=0?d:l,Q=G>es?G-es:0,oe=O-es,ae=Q/oe,le=R*V,$=N*Fr,Me=ae*ae+le*le+$*$;if(Me<1){if(Me>1e-10){const Ee=1/Math.sqrt(Me),Xe=L+N*Ee,Be=Q>0?z<0?-(es+Q*Ee):es+Q*Ee:z;x=U+R*Ee,k=Xe*Bo-Be*zo,w=Xe*zo+Be*Bo}else x=U+v;B|=3}}}}}if(x<y){const H=k*k+w*w;if(H<g)if(x>=I)if(H<=m){const z=H*S,G=vn+b*z*(2-z);x<G&&(x=G,B|=1)}else{const z=Math.sqrt(H),G=z-p,L=x-I,N=G*G+L*L;if(N<C){if(N>1e-10){const E=P/Math.sqrt(N),O=p+G*E;x=I+L*E;const U=O/z;k*=U,w*=U}else x=h;B|=3}}else if(H>b0){let z=(x-mo)*_;z<0?z=0:z>1&&(z=1);const G=F+A*z;if(H<G*G){const L=G/Math.sqrt(H);k*=L,w*=L,B|=2}}else{const z=H*S,G=vn+b*z*(2-z);x<G&&(x=G,B|=1)}}if(x<mo){const H=k<0?-k:k,z=w<0?-w:w;if(H<Wi&&z<Ni){const G=k<0?-1:1,L=w<0?-1:1,N=H-wr,E=z-Ar;let O,U,R;if(N>0&&E>0){const V=Math.sqrt(N*N+E*E);O=V-is;const Q=V>1e-7?1/V:0;U=G*N*Q,R=L*E*Q}else N>E?(O=N-is,U=G,R=0):(O=E-is,U=0,R=L);if(O<0)if(O<=-On)x=mo,B|=1;else if(x>ei){const V=O+On,Q=x-ei,oe=V*V+Q*Q;if(oe<_r){if(oe>1e-10){const ae=Math.sqrt(oe),le=(On-ae)/ae,$=V*le;k+=U*$,w+=R*$,x+=Q*le}else x=mo;B|=3}}else k-=U*O,w-=R*O,B|=2}}w>zs&&(w=zs,B|=2),x<Ja&&(x=Ja,B|=1),B!==0&&(i[M]=k,a[M]=x,n[M]=w,o[M]|=B)}}function P0(i,a,n,e,o,t,f,c,r,s,u,v){const d=(s&1)!==0,l=(s&2)!==0,h=(s&4)!==0,y=u[Pl],g=u[El],p=v[Zs],m=v[Oa],S=v[Ga],I=(ii+(Ur-ii)*y)*(1-g*.85),P=(ri+(Nr-ri)*y)*(1-g*.72),C=(ci+(Vr-ci)*y)*(1-g*.85),b=ui+(qr-ui)*g,F=l?0:.35*y+.65*g;let A=0;for(let _=0;_<r;_++){if(d&&f[_]===0)continue;let M=i[_];const x=a[_];let w=n[_];const k=e[_],B=o[_],H=t[_];let z=M-k;const G=x-B;let L=w-H;const N=c[_];if(N===1&&F>0&&z*z+L*L<Kr){const R=k*k+H*H<=p&&x>=vn-1e-5;if(R||x<=mo+.001){const V=1-F;if(M=k+z*V,w=H+L*V,i[_]=M,n[_]=w,R){const Q=M*M+w*w,oe=Q<p?Q*m:1,ae=vn+S*oe*(2-oe);a[_]<ae&&(a[_]=ae)}z=M-k,L=w-H}}const E=z*z+G*G+L*L;E>A&&(A=E),N!==0?!l&&E<b?(e[_]=M,o[_]=x,t[_]=w):N===1?(e[_]=M-z*I,o[_]=x-G*Wr,t[_]=w-L*I):N===2?(e[_]=M-z*li,o[_]=x-G*P,t[_]=w-L*li):(e[_]=M-z*C,o[_]=x-G*Yr,t[_]=w-L*C):h&&E<Xr&&(e[_]=M,o[_]=x,t[_]=w)}u[kl]=A}function Bs(i,a,n,e,o,t,f,c,r){const s=i[t]-i[o]+(i[c]-i[f]),u=a[t]-a[o]+(a[c]-a[f]),v=n[t]-n[o]+(n[c]-n[f]),d=i[f]-i[o]+(i[c]-i[t]),l=a[f]-a[o]+(a[c]-a[t]),h=n[f]-n[o]+(n[c]-n[t]),y=(l*v-h*u)*r,g=(h*s-d*v)*r,p=(d*u-l*s)*r,m=y*y+g*g+p*p,S=o*3;if(m>1e-14){const I=1/Math.sqrt(m);e[S]=y*I,e[S+1]=g*I,e[S+2]=p*I}}function E0(i,a,n,e,o,t,f,c,r,s,u){const v=u[vl],d=u[yl],l=u[Sl],h=u[gl],y=u[bl];for(let m=0;m<c;m++){const S=m*r,I=(m>0?m-1:0)*r,P=(m<s?m+1:s)*r,C=m===0?2*r:m===s?(s-2)*r:S,b=m===0||m===s;for(let F=0;F<r;F++){const A=S+F;let _,M,x;if(F===0){const E=S+1,O=S+2;_=.88*(i[E]-i[A])+.12*(i[O]-i[E]),M=.88*(a[E]-a[A])+.12*(a[O]-a[E]),x=.88*(n[E]-n[A])+.12*(n[O]-n[E])}else if(F===s){const E=S+s-1,O=S+s-2;_=.88*(i[A]-i[E])+.12*(i[E]-i[O]),M=.88*(a[A]-a[E])+.12*(a[E]-a[O]),x=.88*(n[A]-n[E])+.12*(n[E]-n[O])}else{const E=S+F-1,O=S+F+1;_=i[O]-i[E],M=a[O]-a[E],x=n[O]-n[E]}let w,k,B;if(b)if(m===0){const E=r+F,O=C+F;w=.88*(i[E]-i[A])+.12*(i[O]-i[E]),k=.88*(a[E]-a[A])+.12*(a[O]-a[E]),B=.88*(n[E]-n[A])+.12*(n[O]-n[E])}else{const E=(s-1)*r+F,O=C+F;w=.88*(i[A]-i[E])+.12*(i[E]-i[O]),k=.88*(a[A]-a[E])+.12*(a[E]-a[O]),B=.88*(n[A]-n[E])+.12*(n[E]-n[O])}else{const E=I+F,O=P+F;w=i[O]-i[E],k=a[O]-a[E],B=n[O]-n[E]}const H=k*x-B*M,z=B*_-w*x,G=w*M-k*_,L=H*H+z*z+G*G,N=A*3;if(L>1e-14){const E=1/Math.sqrt(L);e[N]=H*E,e[N+1]=z*E,e[N+2]=G*E}else e[N]=0,e[N+1]=1,e[N+2]=0}}Bs(i,a,n,e,0,1,r,r+1,1),Bs(i,a,n,e,s,s-1,r+s,r+s-1,-1),Bs(i,a,n,e,s*r,s*r+1,(s-1)*r,(s-1)*r+1,-1),Bs(i,a,n,e,s*r+s,s*r+s-1,(s-1)*r+s,(s-1)*r+s-1,1);const g=r*3;let p=0;for(let m=0;m<c;m++){const S=m*r,I=m>0&&m<s;for(let P=0;P<r;P++){const C=S+P,b=C*3,F=e[b],A=e[b+1],_=e[b+2];if(I&&P>0&&P<s){const M=b-3,x=b+3,w=b-g,k=b+g,B=w-3,H=w+3,z=k-3,G=k+3,L=(e[M]+e[x]+e[w]+e[k])*.185185185+(e[B]+e[H]+e[z]+e[G])*.064814815,N=(e[M+1]+e[x+1]+e[w+1]+e[k+1])*.185185185+(e[B+1]+e[H+1]+e[z+1]+e[G+1])*.064814815,E=(e[M+2]+e[x+2]+e[w+2]+e[k+2])*.185185185+(e[B+2]+e[H+2]+e[z+2]+e[G+2])*.064814815,O=1-(F*L+A*N+_*E);let U=0;const R=a[C];if(R>l&&A>.02){const Ke=i[C],Ut=n[C],De=Ke*Ke+Ut*Ut,rt=(R-l)*y,po=rt>=1?1:rt*rt*(3-2*rt),ct=(A-.02)*5,vo=ct>=1?1:ct*ct*(3-2*ct);if(De>v&&De<d){const ut=(De-v)*h,ft=ut>=1?1:ut*ut*(3-2*ut),Rt=(d-De)*h,be=Rt>=1?1:Rt*Rt*(3-2*Rt);U=ft*be*po*vo}if(Ke<Zi&&Ut>$i){const ut=Ke*Bo+Ut*zo;if(ut>Xi&&ut<.165){const ft=-Ke*zo+Ut*Bo,Rt=ft<0?-ft:ft;if(Rt<.042){const be=1-Rt/.042,yt=be*be*(3-2*be)*po*vo*.92;yt>U&&(U=yt)}}}U>.005&&(t[p]=C,f[p]=U,p++)}const V=.09+O*.22,Q=V>.22?.22:V,oe=.36+O*1.15,ae=oe>.66?.66:oe,le=Q+(ae-Q)*U,$=1-le,Me=F*$+L*le,Ee=A*$+N*le,Xe=_*$+E*le,Be=Me*Me+Ee*Ee+Xe*Xe;if(Be>1e-14){const Ke=1/Math.sqrt(Be);o[b]=Me*Ke,o[b+1]=Ee*Ke,o[b+2]=Xe*Ke}else o[b]=F,o[b+1]=A,o[b+2]=_}else{const M=P>0?P-1:0,x=P<s?P+1:s,w=m>0?m-1:0,k=m<s?m+1:s,B=m===0?1:m===s?s-1:m,H=P===0?1:P===s?s-1:P,z=(B*r+H)*3;let G,L;m===0||m===s?(G=(S+M)*3,L=(S+x)*3):(G=(w*r+P)*3,L=(k*r+P)*3);const N=F*.46+(e[G]+e[L])*.15+e[z]*.24,E=A*.46+(e[G+1]+e[L+1])*.15+e[z+1]*.24,O=_*.46+(e[G+2]+e[L+2])*.15+e[z+2]*.24,U=N*N+E*E+O*O;if(U>1e-14){const R=1/Math.sqrt(U);o[b]=N*R,o[b+1]=E*R,o[b+2]=O*R}else o[b]=F,o[b+1]=A,o[b+2]=_}}}if(e.set(o),p>0){for(let m=0;m<p;m++){const S=t[m]*3,I=f[m],P=S-3,C=S+3,b=S-g,F=S+g,A=.115*I,_=1-4*A,M=e[S]*_+(e[P]+e[C]+e[b]+e[F])*A,x=e[S+1]*_+(e[P+1]+e[C+1]+e[b+1]+e[F+1])*A,w=e[S+2]*_+(e[P+2]+e[C+2]+e[b+2]+e[F+2])*A,k=M*M+x*x+w*w;if(k>1e-14){const B=1/Math.sqrt(k);o[S]=M*B,o[S+1]=x*B,o[S+2]=w*B}}for(let m=0;m<p;m++){const S=t[m]*3;e[S]=o[S],e[S+1]=o[S+1],e[S+2]=o[S+2]}for(let m=0;m<p;m++){const S=t[m]*3,I=f[m],P=S-3,C=S+3,b=S-g,F=S+g,A=.085*I,_=1-4*A,M=e[S]*_+(e[P]+e[C]+e[b]+e[F])*A,x=e[S+1]*_+(e[P+1]+e[C+1]+e[b+1]+e[F+1])*A,w=e[S+2]*_+(e[P+2]+e[C+2]+e[b+2]+e[F+2])*A,k=M*M+x*x+w*w;if(k>1e-14){const B=1/Math.sqrt(k);o[S]=M*B,o[S+1]=x*B,o[S+2]=w*B}}}for(let m=0;m<r;m++){const S=m>0?m-1:0,I=m<s?m+1:s;for(let P=0;P<2;P++){const C=P===0?0:s,b=P===0?1:s-1,F=C*r,A=(F+m)*3,_=(F+S)*3,M=(F+I)*3,x=(b*r+m)*3,w=e[A]*.62+(e[_]+e[M])*.12+e[x]*.14,k=e[A+1]*.5+(e[_+1]+e[M+1])*.14+e[x+1]*.22,B=e[A+2]*.62+(e[_+2]+e[M+2])*.12+e[x+2]*.14,H=w*w+k*k+B*B;if(H>1e-14){const z=1/Math.sqrt(H);o[A]=w*z,o[A+1]=k*z,o[A+2]=B*z}}if(m>0&&m<s)for(let P=0;P<2;P++){const C=P===0?0:s,b=P===0?1:s-1,F=(m*r+C)*3,A=(S*r+C)*3,_=(I*r+C)*3,M=(m*r+b)*3,x=e[F]*.62+(e[A]+e[_])*.12+e[M]*.14,w=e[F+1]*.5+(e[A+1]+e[_+1])*.14+e[M+1]*.22,k=e[F+2]*.62+(e[A+2]+e[_+2])*.12+e[M+2]*.14,B=x*x+w*w+k*k;if(B>1e-14){const H=1/Math.sqrt(B);o[F]=x*H,o[F+1]=w*H,o[F+2]=k*H}}}}function F0(i=S0,a=os){const n=Math.max(2,Math.min(64,Math.floor(a))),e=n+1,o=n+1,t=e*o,f=i/n,c=i*.5,r=1/c,s=f*f/(8*Vi),u=f>.0062?f-.0062:0,v=f>.0115?(f-.0115)*.38:0,d=Math.min(.0052,u*.25+v),l=Pa+s*2.2+d*.78,h=l*l,y=Ba+d*1.28,g=y+.001,p=Cr,m=p*p,S=l-p,I=S*S,P=1/I,C=y-p,b=y-vn,F=Rr+s,A=l-F,_=1/(C-mo),M=Lr+d*.68,x=zr+d*.68,w=1/x,k=1/Or,B=Ki+Qi+x+.003,H=B>y+.002?B:y+.002,z=(S-.028)*(S-.028),G=(l+.018)*(l+.018),L=C-.028,N=G-z,E=N>1e-9?1/(N*.24):0,O=C>L?1/(C-L):0,U=F+.0042,R=new Float64Array(M0);R[nl]=H,R[sl]=B,R[al]=M,R[il]=x,R[ll]=w,R[rl]=k,R[Qs]=y,R[cl]=g,R[x0]=l,R[ul]=h,R[fl]=S,R[Zs]=I,R[Oa]=P,R[ml]=C,R[hl]=p,R[dl]=m,R[Ga]=b,R[pl]=F,R[Da]=A,R[Ha]=_,R[vl]=z,R[yl]=G,R[Sl]=L,R[gl]=E,R[bl]=O,R[xl]=U,R[Ml]=U*U,R[wl]=C+.003;const V=new Float64Array(t),Q=new Float64Array(t),oe=new Float64Array(t),ae=new Float64Array(t),le=new Float64Array(t),$=new Float64Array(t),Me=new Float64Array(t),Ee=new Float64Array(t),Xe=new Float64Array(t),Be=new Float64Array(t),Ke=new Float64Array(t),Ut=new Float64Array(t),De=new Float32Array(t*3),rt=new Float32Array(t*3),po=new Uint16Array(t),ct=new Float32Array(t),vo=new Float64Array(t),ut=new Float64Array(t),ft=new Float64Array(t),Rt=new Float64Array(t),be=new Float64Array(t),yt=new Float64Array(t),ps=new Float64Array(t),He=new Float64Array(t),Pt=new Float64Array(t),Ue=new Uint8Array(t),mt=2.2,Qe=1/mt,Wo=1/.45,We=58e-5,eo=42e-5,$s=n<os?(os-n)*.00115:0,yo=.0144,Dn=0,No=1/.72,qt=.0039,Hn=1/(c*Math.SQRT2*Math.pow(.5,Qe));for(let W=0;W<o;W++){const K=-c+W*f,ne=K*r,Y=Math.abs(ne),Z=Math.pow(Y,mt),te=Math.pow(1-.5*Z,Qe),xe=W*e,Ce=W<n-W?W:n-W,Ve=Ce===0;for(let Ye=0;Ye<e;Ye++){const j=xe+Ye,Oe=-c+Ye*f,Re=Oe*r,Pe=Math.abs(Re),go=Math.pow(Pe,mt),ot=Math.pow(1-.5*go,Qe);let nt=Oe*te,It=K*ot;const wt=Pe>Y?Pe:Y,qo=Math.hypot(nt,It);let Mn=0;if(qo>1e-6){let At=0;if(wt>.55){const T=wt>=1?1:(wt-.55)*Wo,D=T*T*(3-2*T),se=Math.atan2(It,nt),ie=Re<-.5&&Y<.44,re=ie?.16:1,J=-Math.cos(se*4),de=Math.cos(se*8);At+=$s*D+(J*We+de*eo)*D*re,Mn=(J*.0014+de*5e-4)*D*(ie?.15:1)}if(Re<0){const T=Re<=-1?1:-Re,D=T*T*(3-2*T),se=(ne-Dn)*No;At+=yo*D*Math.exp(-se*se)}if(Y>.55&&Re<-.15){const T=Y>=1?1:(Y-.55)/.45,D=T*T*(3-2*T),se=(Re+.72)/.34,ie=ne>0?1.5:.18;At+=qt*ie*D*Math.exp(-se*se)}if(At!==0){const T=(qo+At)/qo;nt*=T,It*=T}}const ao=nt*ti-It*oi,bo=nt*oi+It*ti,wn=ya+ao,Xo=Sa+bo;Me[j]=wn,Ee[j]=Xo;const Ko=wn*Bo+Xo*zo,xo=Math.abs(-wn*zo+Xo*Bo);let Io=1;if(Ko>.072&&xo<.062){const At=xo<=.022?0:(xo-.022)/.04;Io=At*At*(3-2*At)}const Qo=Re<-.45&&Y<.65?1.22:1;Ut[j]=Io*Qo;const Mo=Math.hypot(ao,bo),kt=Math.min(1,Mo*Hn),Zo=Math.max(0,1-kt*kt),An=Zo*Math.sqrt(Zo);vo[j]=An;const Ss=Math.min(1,3.2*kt*(1-.42*kt));if(ut[j]=Ss,Mo>1e-6){const At=Ss*(1-An)/Mo;ft[j]=ao*At,Rt[j]=bo*At}Pt[j]=An*.0052+Math.cos(ao*r*1.15)*.0018+Math.sin(bo*r*1.35+ao*4.2)*.001+Mn;const gs=ao*28.5+bo*19+kt*4.2,bs=ao*20.5-bo*31.5-kt*3.1;be[j]=Math.cos(gs),yt[j]=Math.sin(gs),ps[j]=Math.cos(bs),He[j]=Math.sin(bs);const _n=Ye<n-Ye?Ye:n-Ye,Yn=_n===0,xs=_n<Ce?_n:Ce,Ms=_n<=1&&Ce<=1&&(Yn||Ve),ws=Ms?f0:Yn||Ve?u0:xs===1?c0:1;Xe[j]=ws,Be[j]=ws;const js=Ms?d0:Yn||Ve?h0:xs===1?m0:1,Tn=kt>.5?(kt-.5)*2:0,As=Tn*Tn*(3-2*Tn),_s=Pe*Y,Js=_s*_s,ea=js+p0*As+v0*Js;Ke[j]=Ji*ea}}const Un=2*(n+1)*n,Et=2*n*n,Ro=n>=2?2*(n+1)*(n-1):0;let St=0;if(n>=3){for(let W=0;W<o;W++)(W<2||W>n-2)&&(St+=n-2);for(let W=0;W<e;W++)(W<2||W>n-2)&&(St+=n-2)}const Xt=Un+Et+Ro+St,Po=new Uint16Array(Xt),bn=new Uint16Array(Xt),Eo=new Float64Array(Xt),So=new Float64Array(Xt),Vo=new Float64Array(Xt),ht=new Float64Array(Xt);let gt=0;const Ft=(W,K,ne,Y=1)=>{Po[gt]=W,bn[gt]=K;const Z=Me[K]-Me[W],te=Ee[K]-Ee[W];Eo[gt]=(Z*Z+te*te)*Y,So[gt]=ne;const xe=Xe[W],Ce=Xe[K],Ve=ne/(xe+Ce);Vo[gt]=Ve*xe,ht[gt]=Ve*Ce,gt++};for(let W=0;W<o;W++){const K=W*e;for(let ne=0;ne<e;ne++){const Y=K+ne;ne<n&&Ft(Y,Y+1,di),W<n&&Ft(Y,Y+e,di)}}const Wn=gt,vs=S-.008,Ne=.028,Fo=(W,K)=>{const ne=.5*(Me[W]+Me[K])-ya,Y=.5*(Ee[W]+Ee[K])-Sa,Z=Math.hypot(ne,Y);if(Z<=vs)return 0;const te=(Z-vs)/Ne,xe=te>=1?1:te;return xe*xe*(3-2*xe)};for(let W=0;W<n;W++){const K=W*e;for(let ne=0;ne<n;ne++){const Y=K+ne,Z=Fo(Y,Y+e+1),te=Fo(Y+1,Y+e);Ft(Y,Y+e+1,Is+(pi-Is)*Z),Ft(Y+1,Y+e,Is+(pi-Is)*te)}}const Ze=Math.min(1,n/os*(n/os)),Yo=a0*(.75+.25*Ze),X=i0*Ze,to=l0*Ze;for(let W=0;W<o;W++){const K=W*e,ne=W<n-W?W:n-W;for(let Y=0;Y<e;Y++){const Z=K+Y,te=Y<n-Y?Y:n-Y;if(Y+2<e){const xe=Fo(Z,Z+2),Ce=Y+1<n-(Y+1)?Y+1:n-(Y+1),Ve=ne<=Ce?to:X;Ft(Z,Z+2,Yo+(Ve-Yo)*xe)}if(W+2<o){const xe=Fo(Z,Z+e*2),Ce=W+1<n-(W+1)?W+1:n-(W+1),Ve=te<=Ce?to:X;Ft(Z,Z+e*2,Yo+(Ve-Yo)*xe)}}}if(n>=3){const W=r0*Ze;for(let K=0;K<o;K++){if(K>=2&&K<=n-2)continue;const ne=K*e,Z=W*(K===0||K===n?1:.72);for(let te=0;te+3<e;te++)Ft(ne+te,ne+te+3,Z,vi)}for(let K=0;K<e;K++){if(K>=2&&K<=n-2)continue;const Y=W*(K===0||K===n?1:.72);for(let Z=0;Z+3<o;Z++)Ft(Z*e+K,(Z+3)*e+K,Y,vi)}}const ce=new Float64Array(w0);ce[ba]=ns,ce[Ls]=ns;let oo=!1,no=!1,so=0,Ae=0,dt=!1,$e=0,Fe=!0,je=!0;const ze=(W=ns)=>{const K=Number.isFinite(W)?W:ns,ne=Math.max(Yi+.02,K);ce.fill(0),ce[ba]=ne,ce[Ls]=ne,oo=!1,no=!1,so=0,Ae=0,dt=!1,$e=0,Fe=!0,je=!0;for(let Y=0;Y<t;Y++){const Z=Me[Y],te=Ee[Y],xe=ne+Pt[Y];V[Y]=Z,Q[Y]=xe,oe[Y]=te,ae[Y]=Z,le[Y]=xe,$[Y]=te,Be[Y]=Xe[Y],Ue[Y]=0}},Kt=(o>>1)*e;let _e=Kt+(e>>1),Te=_e;for(let W=0;W<e;W++){const K=Kt+W;Math.hypot(Me[K]-ya,Ee[K]-Sa)<=g0&&(K<_e&&(_e=K),K>Te&&(Te=K))}const xn=()=>{const W=ce[Si];so++;const K=W<ks;let ne=Ln,Y=Ln,Z=0,te=0;if(no){Ae++;const j=Ae>=fi?1:Ae/fi;if(Z=j*j*(3-2*j),ne=Ln+(Dr-Ln)*Z,Y=Ln+(Hr-Ln)*Z,Ae>ts){const Oe=(Ae-ts)/$r,Re=Oe>=1?1:Oe;te=Re*Re*(3-2*Re),ne+=(ai-ne)*te,Y+=(ai-Y)*te}}if(!K&&oo){for(let j=_e;j<=Te;j++)Be[j]=Xe[j];oo=!1}ce[Tl]=ne,ce[Cl]=Y,ce[Pl]=Z,ce[El]=te,ce[Rl]=no&&!K&&Z<1?y0*(1-Z):0,R0(V,Q,oe,ae,le,$,vo,ft,Rt,Ke,Ut,Ue,t,ce,R);let xe=ce[Al],Ce=ce[_l];if(K){oo=!0;const j=W/ks,Oe=j*j*.015,Re=ce[ba];for(let Pe=_e;Pe<=Te;Pe++){const go=Me[Pe],ot=Re+Pt[Pe]-Oe,nt=Ee[Pe],It=le[Pe]-ot,wt=It<=0?0:It>yi?yi:It;Be[Pe]=0,V[Pe]=go,Q[Pe]=ot,oe[Pe]=nt,ae[Pe]=go,le[Pe]=ot+wt,$[Pe]=nt,ot<xe&&(xe=ot),nt>Ce&&(Ce=nt)}}let Ve=!1;if(xe<Us&&Ae<ts){let j;if(!no)j=.4;else{const Oe=Ae/ts,Re=1-Oe,Pe=Re*Re*(3-2*Re);j=(.4+.6*(Ae<12?Ae/12:1))*Pe*Math.exp(-Oe*1.55)}j>1e-4&&(Ve=!0,ce[Fl]=j,ce[Il]=so*mn,C0(V,Q,oe,Be,ut,ft,Rt,be,yt,ps,He,t,K?1:0,ce,R))}const Ye=xe<H||Ce>zs;if(Ye&&(no=!0),K)for(let j=0;j<Fs;j++){const Oe=j===0||j===3?Xt:Wn,Re=(j&1)===1;T0(V,Q,oe,Be,Po,bn,Eo,So,Oe,Re),Ye&&(Re||j===Fs-1)&&xa(V,Q,oe,Be,Ue,t,1,R)}else for(let j=0;j<Fs;j++){const Oe=j===0||j===3?Xt:Wn;(j&1)===0?(A0(V,Q,oe,Po,bn,Eo,Vo,ht,Oe),Ye&&j===Fs-1&&xa(V,Q,oe,Be,Ue,t,0,R)):(_0(V,Q,oe,Po,bn,Eo,Vo,ht,Oe),Ye&&xa(V,Q,oe,Be,Ue,t,0,R))}if(Ye){const j=!Ve&&Ae>=ts,Oe=(K?1:0)|(Ve?2:0)|(j?4:0);P0(V,Q,oe,ae,le,$,Be,Ue,t,Oe,ce,R),!K&&j&&te>=1&&ce[kl]<Qr?($e++,$e>=Zr&&(ae.set(V),le.set(Q),$.set(oe),ce[ga]=0,dt=!0)):$e=0}Fe=!0,je=!0},Mt=(W,K)=>{if(!Number.isFinite(W)||W<=0||!Number.isFinite(K)||K<=1e-4)return;const ne=K>1?1:K;if(dt){if(ne>=ks)return;dt=!1,$e=0}const Y=W>ni?ni:W;let Z=ce[ga]+Y;ce[Si]=ne;let te=0;for(;Z+1e-9>=mn&&te<si;){if(dt&&ne>=ks){Z=0;break}xn(),Z-=mn,Z<1e-9&&(Z=0),te++}te===si&&Z>mn&&(Z=mn),ce[ga]=Z},ys=(o>>1)*e+(e>>1),Nn=()=>{if(!je)return ce[Ls];let W=1/0;for(let ne=0;ne<t;ne++){const Y=V[ne],Z=oe[ne];if(Y*Y+Z*Z<Pr){const te=Q[ne];te<W&&(W=te)}}const K=W===1/0?Q[ys]:W;return ce[Ls]=K,je=!1,K},Vn=W=>{const K=W.attributes.position;if(!K)return;const ne=K.array,Y=t<K.count?t:K.count;for(let te=0;te<Y;te++){const xe=te*3;ne[xe]=V[te],ne[xe+1]=Q[te],ne[xe+2]=oe[te]}K.needsUpdate=!0;const Z=W.attributes.normal;if(Z&&Z.count>=t){Fe&&(E0(V,Q,oe,De,rt,po,ct,o,e,n,R),Fe=!1);const te=Z.array;if(Z.count===t)te.set(rt);else{const xe=t*3;for(let Ce=0;Ce<xe;Ce++)te[Ce]=rt[Ce]}Z.needsUpdate=!0}else W.computeVertexNormals()};return ze(ns),{resetOverhead:ze,step:Mt,writeToGeometry:Vn,getCenterHeight:Nn}}const Ll=.46,Os=.4,Gs=.36,gi=.0015,Ua=.0025,bi=.0046,Ws=Os-Ua*2,rs=Gs-Ua*2,xi=.0044,Ea=.12,zn=.005,jt=zn,I0=.1115,k0=.118,lt=jt+.068,_o=jt+.018,hn=_o-.0015,dn=.155,Ma=.086,Ns=-2.48,Vs=7,Wa=4,Bl=14,zl=24,Na=Bl*zl*6,L0=.92,Mi=.58,fs=2.399963229728653,ms=.6180339887498949,ss=52,Ol=14,rn=28,Gl=10,cn=24,Dl=10,un=30,Hl=10,fn=26,Ul=10,uo=2.65,Ge=4.5,Bn=.266,wi=.0018,B0=.22,Ai=1/150,ln=200,co=45,wa=6.5,Aa=4,_a=9.5,z0=10,O0=4,Yt=16,G0=.024,D0=.002,H0=.04,_i=.0025,xt=.02,Ta=.55,U0=1.06,W0=.66,N0=.052,cs=.16,Fa=1-cs,Va=.86;function Ca(i){const a=q.clamp(i,0,1);if(a<=xt)return 0;const n=(a-xt)/(1-xt);return cs*n+Fa*n*n}function V0(i){const a=q.clamp(i,0,1);if(a<=0)return 0;const n=(-cs+Math.sqrt(cs*cs+4*Fa*a))/(2*Fa);return xt+n*(1-xt)}const Y0=`
attribute float aSeed;

uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uCeilingY;
uniform float uBlanketSeal;

varying vec2 vUv;
varying float vSeed;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vRigY;
varying float vCompress;
varying float vHorizR;
varying float vHelixTwist;

void main() {
  vUv = uv;
  vSeed = aSeed;

  float motionScale = mix(1.0, 0.14, uReducedMotion);
  float t = uTime * ${Va.toFixed(2)} * motionScale;
  float h = clamp(uv.y, 0.0, 1.0);
  float hSqrt = sqrt(h);
  float intensity = clamp(uIntensity, 0.0, 1.25);
  float seal = clamp(uBlanketSeal, 0.0, 1.0);
  float sealIn = smoothstep(0.04, 0.88, seal);
  float domeCurveMask = smoothstep(0.01, 0.44, seal);
  float buoyancyAccel = h * mix(1.0, hSqrt, 0.64);
  float swayWeight = h * h * intensity;

  vec3 pos = position;
  // Scale vertical reach smoothly with fire intensity while compressing cleanly beneath the sealing blanket
  float intensityCurve = mix(intensity, sqrt(intensity), 0.56);
  float heightScale = mix(0.24, 1.12, intensityCurve) * mix(1.0, 0.28, sealIn);
  const float FLAME_BASE_Y = ${hn.toFixed(4)};
  float naturalTop = ${(dn*1.14).toFixed(4)} * heightScale;
  float baseHorizR = length(pos.xz);
  // Curved quadratic + quartic radial dome ceiling follows the descending 14x14" blanket over
  // the skillet rim so outer flame vertices pull inward & downward with zero shoulder protrusion
  float baseR2 = baseHorizR * baseHorizR;
  float domeDrop = (baseR2 * 3.85 + baseR2 * baseR2 * 42.0) * domeCurveMask;
  float maxLocalH = max(0.0, uCeilingY - domeDrop - FLAME_BASE_Y);
  float compressRatio = min(1.0, maxLocalH / max(naturalTop, 0.001));
  vCompress = compressRatio;

  // Smooth C1 soft-roll vertical compression under the descending 14x14" blanket (zero flat cutoff seam)
  float compressSoft = mix(compressRatio, sqrt(compressRatio), 0.22);
  float targetY = pos.y * heightScale * mix(compressRatio, compressSoft, 0.34);
  float headroom = max(maxLocalH, 0.001);
  float normH = targetY / headroom;
  if (normH > 0.74) {
    float over = (normH - 0.74) * 3.846;
    pos.y = headroom * (0.74 + 0.26 * (over / (1.0 + over)));
  } else {
    pos.y = targetY;
  }
  pos.y = min(pos.y, maxLocalH);

  // Coupled Rayleigh-Taylor buoyant necking + organic convective pulse + inward collapse under blanket seal
  float squash = 1.0 - compressRatio;
  float buoyantNeck = 1.0 - 0.15 * sin(h * 3.14159) * (1.0 - squash * 0.75);
  float breathPulse = 1.0
    + (0.056 * sin(t * 7.4 - h * 5.4 + aSeed * 1.9)
      + 0.028 * cos(t * 12.2 - h * 8.4 + aSeed * 3.3)
      + 0.016 * sin(t * 15.8 - h * 11.2 + aSeed * 5.1) * smoothstep(0.22, 0.84, h))
      * smoothstep(0.05, 0.78, h);
  float blanketDrawIn = mix(1.0 + squash * 0.08 * smoothstep(0.08, 0.68, h), 0.42, sealIn);
  float radialScale = buoyantNeck * breathPulse * blanketDrawIn;
  pos.x *= radialScale;
  pos.z *= radialScale;

  // Two-stage counter-braiding helical buoyancy vorticity & sinuous rising tongue separation
  float swayCompress = mix(0.10, 1.0, compressRatio) * (1.0 - smoothstep(0.06, 0.86, seal) * 0.88);
  float vortexSign = sin(aSeed * 1.73) >= 0.0 ? 1.0 : -1.0;
  float primaryHelix = sin(t * 3.4 - h * 3.6 + aSeed * 1.37) + 0.44 * cos(t * 6.1 - h * 5.4 + aSeed * 2.41);
  float vortexAngle = buoyancyAccel * 0.62 * vortexSign * primaryHelix * swayCompress;
  vHelixTwist = vortexAngle;
  float vc = cos(vortexAngle);
  float vs = sin(vortexAngle);
  vec2 spunXZ = vec2(pos.x * vc - pos.z * vs, pos.x * vs + pos.z * vc);
  pos.x = spunXZ.x;
  pos.z = spunXZ.y;

  // Per-ribbon helical S-braid offset separates adjacent mid-plume tongues in 3D volume
  float helixRibbonOffset = smoothstep(0.16, 0.78, h) * 0.0085 * swayCompress * clamp(intensity, 0.0, 1.15);
  pos.x += cos(h * 5.4 * vortexSign - t * 4.4 + aSeed * 2.1) * helixRibbonOffset;
  pos.z += sin(h * 5.4 * vortexSign - t * 4.4 + aSeed * 2.1) * helixRibbonOffset;

  float swayX = sin(t * 5.1 - h * 6.4 + aSeed * 1.7) * 0.0115
              + cos(t * 8.9 - h * 10.4 + aSeed * 3.1) * 0.0052;
  float swayZ = cos(t * 4.7 - h * 6.8 + aSeed * 2.3) * 0.0115
              + sin(t * 8.2 - h * 9.6 + aSeed * 1.1) * 0.0052;
  float curlTip = smoothstep(0.30, 1.0, h) * 0.0112 * swayCompress * clamp(intensity, 0.0, 1.15);
  pos.x += swayX * swayWeight * swayCompress + cos(t * 6.8 + aSeed * 2.9 - h * 5.4) * curlTip;
  pos.z += swayZ * swayWeight * swayCompress + sin(t * 6.2 + aSeed * 1.8 - h * 5.6) * curlTip;

  // Keep active flame inside the Ø 0.223 m skillet interior and draw inward as the blanket drapes over the rim
  float maxSkilletInnerR = mix(0.088, 0.038, sealIn);
  float horizR = length(pos.xz);
  if (horizR > maxSkilletInnerR) {
    pos.xz *= maxSkilletInnerR / horizR;
    horizR = maxSkilletInnerR;
  }

  // Final post-sway curved dome clamp using exact displaced horizR guarantees zero cloth protrusion
  float finalR2 = horizR * horizR;
  float finalDomeDrop = (finalR2 * 3.85 + finalR2 * finalR2 * 42.0) * domeCurveMask;
  float finalMaxLocalH = max(0.0, uCeilingY - finalDomeDrop - FLAME_BASE_Y);
  pos.y = min(pos.y, finalMaxLocalH);

  vHorizR = horizR;
  vRigY = FLAME_BASE_Y + pos.y;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);

  gl_Position = projectionMatrix * mvPosition;
}
`,q0=`
uniform sampler2D uNoiseTex;
uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uCeilingY;
uniform float uRibbonGain;
uniform float uBlanketSeal;

varying vec2 vUv;
varying float vSeed;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vRigY;
varying float vCompress;
varying float vHorizR;
varying float vHelixTwist;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.35);
  float seal = clamp(uBlanketSeal, 0.0, 1.0);
  // Uniform-only early discard before texture2D taps (zero ANGLE HLSL X3595 gradient warnings)
  if (intensity <= 0.002 || seal >= 0.96) discard;

  float motionScale = mix(1.0, 0.16, uReducedMotion);
  float t = uTime * ${Va.toFixed(2)} * motionScale;

  float x = (vUv.x - 0.5) * 2.0;
  float y = clamp(vUv.y, 0.0, 1.0);
  float ySqrt = sqrt(y);

  // Per-ribbon asymmetric helical buoyancy shear & counter-rotating convective curl
  float ribbonHand = sin(vSeed * 1.73) >= 0.0 ? 1.0 : -1.0;
  float yBuoy = y * (0.94 - 0.14 * y);
  float curlWave = sin(y * 6.4 - t * 4.8 + vSeed * 2.13) * 0.22 * (y * mix(1.0, y, 0.18)) * ribbonHand
                 + cos(y * 10.8 - t * 7.8 + vSeed * 3.47) * 0.092 * y * y
                 + vHelixTwist * 0.18;
  float upwardShear = curlWave * mix(0.24, 1.0, vCompress) * (1.0 - seal * 0.52);

  // 3 cohesive fluid-advected domain-warped octaves strictly in uniform control flow
  vec2 uv1 = vec2(vUv.x * 1.08 + upwardShear + vSeed * 0.137, yBuoy * 0.78 - t * 0.90);
  vec4 n1 = texture2D(uNoiseTex, uv1);
  vec2 warp1 = (n1.rg - 0.5) * vec2(0.52, 0.28) * (0.14 + 1.15 * y);

  vec2 uv2 = vec2(vUv.x * 2.05 + warp1.x + upwardShear * 0.76 + vSeed * 0.271, yBuoy * 1.68 - t * 1.78 + warp1.y);
  vec4 n2 = texture2D(uNoiseTex, uv2);
  vec2 warp2 = (n2.gb - 0.5) * vec2(0.29, 0.18) * smoothstep(0.10, 0.94, y);

  vec2 uv3 = vec2(vUv.x * 3.16 + warp2.x - warp1.x * 0.42 + vSeed * 0.419, yBuoy * 2.60 - t * 2.66 + warp2.y);
  vec4 n3 = texture2D(uNoiseTex, uv3);

  // Exact curved quadratic + quartic radial dome ceiling matching descending blanket sag over skillet rim
  float r2 = vHorizR * vHorizR;
  float domeDrop = (r2 * 3.85 + r2 * r2 * 42.0) * smoothstep(0.01, 0.44, seal);
  float localCeilingY = uCeilingY - domeDrop;
  if (vRigY >= localCeilingY) discard;

  // Fluid cohesive convective turbulence (silky licking grease-fire tongues, zero dusty high-freq speckling)
  float turb = (n1.r - 0.5) * 0.92 + (n2.r - 0.5) * 1.14 + (n3.b - 0.5) * 0.42;
  float ridge = clamp(n2.a * 0.62 + n3.a * 0.38, 0.0, 1.0);
  float ridgeSharp = ridge * sqrt(ridge);
  float fineFilament = clamp(n2.a * 0.52 + n3.a * 0.48, 0.0, 1.0);
  fineFilament *= fineFilament;

  // Sculpted organic pan-fire envelope: broad luminous oil root -> fluid helical tongues -> wispy tapered tips
  float lateralDrift = (n1.g - 0.5) * 0.42 * y + (n2.g - 0.5) * 0.28 * y * y + upwardShear * 0.92;
  float widthProfile = mix(0.96, 0.13, mix(ySqrt, y, 0.38)) * (0.86 + 0.14 * smoothstep(0.0, 0.08, y));
  widthProfile *= 0.84 + 0.32 * n1.r;
  float radial = abs(x + lateralDrift) / max(widthProfile, 0.062);
  float baseEnvelope = 1.0 - radial * radial;

  // Cohesive helical flame-tongue separation (broad sculptural rising tongues, zero cross-hatch striping)
  float helixPhase1 = x * 2.8 + y * 2.1 * ribbonHand - t * 4.2 + vSeed * 2.15 + (n1.r - 0.5) * 2.6 + upwardShear * 2.0;
  float helixPrimary = 0.5 + 0.5 * cos(helixPhase1);
  float helixPhase2 = x * 3.8 + y * 1.4 * ribbonHand - t * 5.8 + vSeed * 3.70 + n2.b * 2.2;
  float helixFork = 0.5 + 0.5 * sin(helixPhase2);
  float midSeparationMask = smoothstep(0.16, 0.44, y);
  float tongueCrest = smoothstep(0.28, 0.84, helixPrimary * 0.72 + helixFork * 0.28);
  float troughCut = smoothstep(0.34, 0.04, helixPrimary) * smoothstep(0.26, 0.64, y) * (1.0 - smoothstep(0.82, 1.0, y));
  float lobeCarve = mix(
    0.0,
    (helixPrimary - 0.48) * 0.94 + (ridgeSharp - 0.44) * 0.58 + (helixFork - 0.50) * 0.24 * y - troughCut * 0.18,
    midSeparationMask
  );

  float tongueField = baseEnvelope + lobeCarve + turb * (0.34 + 0.72 * y) - y * 0.36;
  // Soft contoured oil-meniscus root fade melts curved ribbon bases seamlessly into the burning oil pool
  float baseFade = smoothstep(0.0, 0.090, y) * smoothstep(0.0, 0.135, y + (1.0 - abs(x)) * 0.10);
  float tipFade = 1.0 - smoothstep(0.66, 1.0, y);
  // Generous side feather eliminates planar ribbon borders on both desktop (7 planes) & mobile (4 planes)
  float sideFade = 1.0 - smoothstep(0.64, 0.98, abs(x));

  // Crisp luminous tongue silhouettes through mid-body, silky fluid feathering at curling tips
  float edgeLo = mix(0.16, 0.36, y);
  float edgeHi = mix(0.32, 0.64, y);
  float bodyDensity = smoothstep(edgeLo, edgeHi, tongueField) * baseFade * tipFade * sideFade;

  // Delicate detached glowing amber flame licks pinching off above the plume (snuffed first as blanket seals)
  float tipZone = smoothstep(0.48, 0.68, y) * (1.0 - smoothstep(0.86, 1.0, y));
  float tipRadial = 1.0 - smoothstep(0.10, 0.70, abs(x + lateralDrift * 1.10));
  float pinchNoise = n1.r * 0.46 + n2.a * 0.54 + (n2.b - 0.46) * 0.28;
  float tipCompressMask = smoothstep(0.32, 0.80, vCompress) * (1.0 - smoothstep(0.05, 0.46, seal));
  float detachedTips = smoothstep(0.48, 0.78, pinchNoise) * tipZone * tipRadial * sideFade * 0.72 * tipCompressMask;

  float density = clamp(max(bodyDensity, detachedTips), 0.0, 1.0);
  // Soft physical contact feather under descending curved blanket dome (zero harsh clip line)
  float ceilingFeather = mix(0.018, 0.036, 1.0 - vCompress);
  float ceilingFade = 1.0 - smoothstep(localCeilingY - ceilingFeather, localCeilingY, vRigY);
  density *= ceilingFade;

  // Soften grazing ribbon angles so curved/twisted radial ribbons read as seamless 3D volume
  float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
  float viewSoft = mix(0.14, 1.0, smoothstep(0.08, 0.52, ndv));
  density *= viewSoft;

  if (density <= 0.004) discard;

  // Smooth physical oxygen-deprivation cooling & quench across blanket drape (0.05..0.88 -> 0 at >= 0.96)
  float starve = smoothstep(0.05, 0.88, seal);
  float smotherCool = clamp((1.0 - vCompress) * 0.34 + starve * 0.96, 0.0, 1.0);
  float smotherSputter = mix(1.0, 0.72 + 0.28 * smoothstep(0.18, 0.82, n2.b * 0.65 + n1.r * 0.35), starve);
  float smotherDim = (1.0 - smoothstep(0.42, 0.955, seal)) * mix(0.42, 1.0, vCompress) * smotherSputter;

  // Volumetric 3-zone blackbody grease-fire layering:
  // 1) Sculpted incandescent warm-white heart (peak 255 brightest point in frame, y = 0.05..0.52)
  // 2) Helically separated --flame #FF6A1A warm core tongues with living golden-to-orange internal eddies
  // 3) Deep vermilion-amber outer curls & oxygen-starved cherry ember tail under descending blanket
  float xCore = abs(x + lateralDrift * 0.36);
  float shellDepth = 0.82 + 0.18 * (0.5 + 0.5 * sin(vSeed * 0.77));
  float coreReachNoise = (n1.r - 0.48) * 0.24 + (n2.a - 0.48) * 0.16;
  float oilLineBase = smoothstep(0.24, 0.02, y) * (1.0 - smoothstep(0.0, 0.46, xCore));
  // Richer sculpted incandescent amber-gold heart transitioning cleanly into vivid #FF6A1A convective tongues
  float coreHeightMask = smoothstep(0.56 + coreReachNoise, 0.04, y);
  float coreRadialMask = 1.0 - smoothstep(0.0, mix(0.32, 0.15, y), xCore);
  float coreTurbulence = 0.70 + 0.30 * mix(ridge, fineFilament, 0.36);
  float ignitionCore = coreHeightMask * coreRadialMask * coreTurbulence * shellDepth;
  float orangeTongueSpine =
    smoothstep(0.14, 0.68, y) * (1.0 - smoothstep(0.70, 0.97, y)) *
    (1.0 - smoothstep(0.03, 0.68, xCore)) * (fineFilament * 0.26 + tongueCrest * 0.30) * (1.0 - smotherCool * 0.82);
  float tipCoolBias = smoothstep(0.54, 0.96, y) * 0.40 + detachedTips * 0.20;

  float temp = clamp(
    density * 0.24 + ignitionCore * 0.90 + oilLineBase * 0.16 + turb * 0.14 + orangeTongueSpine - y * mix(1.0, ySqrt, 0.42) * 0.29 - tipCoolBias,
    0.0,
    1.0
  );
  // Oxygen starvation shifts blackbody curve smoothly down: amber-gold -> #FF6A1A -> vermilion -> deep amber-cherry
  temp *= mix(1.0, 0.20, smotherCool);

  vec3 colStarvedCherry = vec3(0.460, 0.048, 0.008) * 1.05; // deep oxygen-starved amber-cherry under blanket
  vec3 colAmberEdge     = vec3(0.760, 0.165, 0.022) * 1.24; // warm burnt-amber outer contour
  vec3 colDetachedTip   = vec3(1.000, 0.392, 0.088) * 1.54; // luminous translucent #FF6A1A upper flame tips
  vec3 colFlameOrange   = vec3(1.000, 0.416, 0.102) * 1.72; // --flame #FF6A1A rich mid-plume warm core tongues
  vec3 colSolarGold     = vec3(1.000, 0.735, 0.215) * 2.18; // rich incandescent amber-gold inner mantle
  vec3 colWhiteGold     = vec3(1.000, 0.945, 0.760) * 2.75; // sculpted warm incandescent amber-white-gold heart

  vec3 color = mix(colStarvedCherry, colAmberEdge, smoothstep(0.02, 0.14, temp));
  color = mix(color, colDetachedTip, smoothstep(0.11, 0.27, temp));
  color = mix(color, colFlameOrange, smoothstep(0.24, 0.50, temp));
  color = mix(color, colSolarGold, smoothstep(0.50, 0.76, temp));
  color = mix(color, colWhiteGold, smoothstep(0.79, 0.95, temp));

  // Rich --flame #FF6A1A helical tongue core belt giving volumetric ridge contrast around the amber-gold heart
  float midTongueBelt = smoothstep(0.14, 0.40, y) * (1.0 - smoothstep(0.66, 0.94, y));
  float tongueRimMask = smoothstep(0.12, 0.44, xCore) * (1.0 - smoothstep(0.58, 0.95, xCore));
  float helicalCoreBoost = midTongueBelt * (tongueRimMask * 0.48 + tongueCrest * 0.28) * (1.0 - smotherCool * 0.70);
  color = mix(color, colFlameOrange * (1.08 + 0.16 * tongueCrest), clamp(helicalCoreBoost, 0.0, 0.64));

  // Clean luminous #FF6A1A transition on curling upper & detached tips
  float upperTipMask = clamp(smoothstep(0.62, 0.95, y) + detachedTips * 0.68, 0.0, 1.0);
  vec3 tipFlameCol = mix(colFlameOrange * 1.06, colDetachedTip * 1.06, smoothstep(0.76, 0.98, y));
  color = mix(color, tipFlameCol, upperTipMask * 0.56 * (1.0 - smotherCool * 0.58));

  // Deep oxygen-starvation cherry shift as blanket seals off draft (drapeProgress 0.35..0.88)
  color = mix(color, colStarvedCherry * (0.92 + 0.38 * n2.r), smoothstep(0.45, 0.94, starve) * 0.78);

  // Physically grounded blue-white / amber CH*/C2* hydrocarbon oil-meniscus combustion root
  // Organic convective wave reach lets the lower blue-white/amber reaction zone dance along the oil line
  // and starves out first as oxygen supply drops under descending blanket (seal 0.04..0.36)
  float blueOxygen = 1.0 - smoothstep(0.04, 0.36, seal);
  float meniscusWave = 0.062 * (n2.a - 0.30) + 0.036 * (n1.r - 0.40);
  float baseMeniscus = smoothstep(0.28 + meniscusWave, 0.02, y);
  float amberMeniscusBand = smoothstep(0.06, 0.17, y) * (1.0 - smoothstep(0.17, 0.34 + meniscusWave, y))
                          * smoothstep(0.14, 0.78, xCore);
  float baseInnerBand = smoothstep(0.14 + meniscusWave * 0.5, 0.0, y) * (1.0 - smoothstep(0.0, 0.42, xCore));
  float baseOuterShear = baseMeniscus * smoothstep(0.18, 0.74, xCore);
  float blueFlicker = 0.76 + 0.24 * smoothstep(0.18, 0.84, n2.r * 0.64 + n3.b * 0.36);

  vec3 colMeniscusWhiteBlue = vec3(0.52, 0.84, 1.00) * 2.15; // electric blue-white CH* inner ignition line
  vec3 colHydroBlue         = vec3(0.14, 0.54, 1.00) * 1.92; // sapphire hydrocarbon entrainment root
  vec3 colHydroViolet       = vec3(0.30, 0.30, 1.00) * 1.62; // outer radical shear fringe
  vec3 colAmberVaporBelt    = vec3(1.00, 0.58, 0.15) * 1.88; // warm amber vapor-to-soot transition above meniscus

  vec3 combustionBaseCol = mix(colMeniscusWhiteBlue, colHydroBlue, smoothstep(0.16, 0.52, xCore));
  combustionBaseCol = mix(combustionBaseCol, colHydroViolet, smoothstep(0.52, 0.86, xCore));
  color = mix(color, colAmberVaporBelt, clamp(amberMeniscusBand * 0.52 * blueOxygen, 0.0, 0.52));
  float blueBlend = clamp((baseInnerBand * 0.34 + baseOuterShear * 0.86) * blueFlicker * blueOxygen, 0.0, 0.84);
  color = mix(color, combustionBaseCol, blueBlend);

  float flickerAmp = mix(0.056, 0.010, uReducedMotion);
  float flicker = (1.0 - flickerAmp)
                + flickerAmp * (0.72 * sin(t * 11.4 + vSeed * 4.3 + y * 6.4)
                              + 0.28 * cos(t * 16.2 + vSeed * 2.7 - y * 4.8));
  float vis = smoothstep(0.0, 0.20, intensity) * smotherDim;
  float alpha = clamp(density * mix(0.60, 0.38, y) * vis * uRibbonGain, 0.0, 0.76);
  if (alpha <= 0.003) discard;

  // Emissive premultiplied output (One, OneMinusSrcAlpha): luminous incandescent emission with ultra-low
  // darkening alpha in outer tongues so overlapping helical ribbons blend cleanly with zero dark streaks
  float coreGlowBoost = mix(1.04, 1.98, smoothstep(0.58, 0.94, temp));
  float glowGain = mix(coreGlowBoost, 0.86, starve * 0.82);
  vec3 outRgb = color * alpha * glowGain * flicker * mix(0.84, 1.20, clamp(intensity, 0.0, 1.2));
  float outAlpha = alpha * mix(0.09, 0.02, smoothstep(0.22, 0.88, temp)) * smoothstep(0.08, 0.42, density);

  gl_FragColor = vec4(outRgb, outAlpha);
}
`,X0=`
attribute vec4 aSeed; // x: phase, y: speed, z: spiralRadius, w: pointSize

uniform float uTime;
uniform float uIntensity;
uniform float uPixelRatio;
uniform float uReducedMotion;
uniform float uCeilingY;
uniform float uBlanketSeal;
uniform float uEmberQuench;

varying float vLife;
varying float vTwinkle;
varying float vSparkFlash;
varying float vCeilingFade;
varying float vQuench;
varying float vStreakStretch;
varying vec2 vStreakDir;

void main() {
  float motionScale = mix(1.0, 0.12, uReducedMotion);
  float t = uTime * motionScale;
  float life = fract(t * aSeed.y + aSeed.x);
  vLife = life;

  float intensity = clamp(uIntensity, 0.0, 1.25);
  float seal = clamp(uBlanketSeal, 0.0, 1.0);
  // Smoothly choke ember buoyancy & luminosity as blanket drape descends and seals
  float quench = clamp(uEmberQuench, 0.0, 1.0) * (1.0 - smoothstep(0.03, 0.38, seal));
  vQuench = quench;

  // Two organic grease-fire spark archetypes derived from phase seed (zero extra attributes):
  //   0 (68%): delicate buoyant thermal micro-embers meandering high into the warm updraft
  //   1 (32%): snappy oil-pop sparks launching briskly with crisp velocity-aligned comet tails
  float isPopSpark = step(0.68, fract(aSeed.x * 7.91));
  float riseRand = fract(aSeed.x * 13.37);
  float maxRise = mix(0.21 + 0.17 * riseRand, 0.17 + 0.13 * riseRand, isPopSpark)
                * mix(0.42, 1.12, intensity) * mix(0.24, 1.0, quench);
  float sqrtLife = sqrt(max(life, 0.0001));
  float riseCurve = mix(mix(life, sqrtLife, 0.42), pow(max(life, 0.0001), 0.62), isPopSpark);
  float rise = riseCurve * maxRise;

  float swirlPhase = life * mix(7.6, 5.2, isPopSpark) + aSeed.x * 31.4159 + t * 1.45;
  float swirlAmp = aSeed.z * mix(0.32 + 1.18 * life, 0.24 + 0.85 * sqrtLife, isPopSpark) * mix(0.34, 1.0, quench);
  float eddyX = sin(life * 13.2 + aSeed.x * 43.7) * 0.0085 * life * quench;
  float eddyZ = cos(life * 11.4 + aSeed.x * 29.3) * 0.0085 * life * quench;

  vec3 pos = position;
  pos.x += cos(swirlPhase) * swirlAmp + eddyX;
  pos.z += sin(swirlPhase * 1.12) * swirlAmp + eddyZ;
  pos.y += rise;

  // Analytic instantaneous local velocity (motion-invariant direction under reducedMotion)
  float dRiseFactor = mix(
    mix(1.0, 0.5 / max(sqrtLife, 0.14), 0.42),
    0.62 * pow(max(life, 0.04), -0.38),
    isPopSpark
  );
  float dRise = maxRise * dRiseFactor * aSeed.y;
  float dSwirl = mix(7.6, 5.2, isPopSpark) * aSeed.y + 1.45 * motionScale;
  float dAmp = aSeed.z * mix(1.18, 0.425 / max(sqrtLife, 0.14), isPopSpark) * aSeed.y * quench;
  vec3 velLocal = vec3(
    -sin(swirlPhase) * swirlAmp * dSwirl + cos(swirlPhase) * dAmp,
    dRise,
    cos(swirlPhase * 1.12) * swirlAmp * dSwirl * 1.12 + sin(swirlPhase * 1.12) * dAmp
  );
  vec3 velView = (modelViewMatrix * vec4(velLocal, 0.0)).xyz;
  vec2 vel2d = vec2(velView.x, -velView.y);
  float v2Len = length(vel2d);
  vStreakDir = v2Len > 1e-4 ? (vel2d / v2Len) : vec2(0.0, -1.0);
  // Fast early launch draws slender crisp comet streaks; slow high embers settle to delicate pinpoints
  vStreakStretch = clamp(v2Len * 2.2 + isPopSpark * 0.35 * (1.0 - life), 0.25, 1.0);

  // Strictly contain every buoyant micro-ember inside the Ø 0.223 m (r = 0.1115 m) stainless skillet column
  float aboveRim = smoothstep(${(lt-.008).toFixed(4)}, ${(lt+.052).toFixed(4)}, pos.y);
  float maxEmberR = mix(0.084, 0.104, aboveRim);
  float emberR = length(pos.xz);
  if (emberR > maxEmberR) {
    pos.xz *= maxEmberR / emberR;
    emberR = maxEmberR;
  }

  float emberR2 = emberR * emberR;
  float domeDrop = (emberR2 * 3.85 + emberR2 * emberR2 * 42.0) * smoothstep(0.02, 0.55, seal);
  float localCeilingY = uCeilingY - domeDrop;
  vCeilingFade = 1.0 - smoothstep(localCeilingY - 0.024, localCeilingY, pos.y);
  float twinkleAmp = mix(0.26, 0.05, uReducedMotion);
  vTwinkle = (1.0 - twinkleAmp) + twinkleAmp * sin(t * 18.5 + aSeed.x * 62.83);
  float rawFlash = clamp(0.5 + 0.5 * sin(t * 16.5 + aSeed.x * 91.7) * cos(t * 10.8 + aSeed.x * 47.3), 0.0, 1.0);
  vSparkFlash = rawFlash * rawFlash * rawFlash * mix(1.0, 0.14, uReducedMotion) * quench * (0.78 + 0.45 * isPopSpark);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  float sizeLife = sin(clamp(life, 0.0, 1.0) * 3.14159265);
  float rawSize = aSeed.w * uPixelRatio * (0.46 + 0.54 * sizeLife + 0.28 * vSparkFlash) * (0.76 / max(-mvPosition.z, 0.15));
  float pointScale = clamp(intensity, 0.0, 1.08) * vCeilingFade * quench;
  gl_PointSize = clamp(rawSize * pointScale, 0.0, 14.5);
  gl_Position = (vCeilingFade <= 0.002 || quench <= 0.003 || intensity <= 0.003)
    ? vec4(2.0, 2.0, 2.0, 1.0)
    : projectionMatrix * mvPosition;
}
`,K0=`
uniform float uIntensity;

varying float vLife;
varying float vTwinkle;
varying float vSparkFlash;
varying float vCeilingFade;
varying float vQuench;
varying float vStreakStretch;
varying vec2 vStreakDir;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.25);
  if (intensity <= 0.003 || vQuench <= 0.003 || vCeilingFade <= 0.002) discard;

  vec2 d = gl_PointCoord - vec2(0.5);
  // Rotate point coordinates into instantaneous velocity frame: +along = hot leading head, -along = tapered wake
  vec2 perpDir = vec2(-vStreakDir.y, vStreakDir.x);
  float along = dot(d, vStreakDir);
  float across = dot(d, perpDir);

  // Leading pinpoint head sits slightly forward (+0.12) along trajectory; tail tapers smoothly behind it
  float headOffset = 0.12 * vStreakStretch;
  float alongHead = along - headOffset;
  float isTail = step(alongHead, 0.0);
  float tailT = clamp(-alongHead / max(0.36 + 0.20 * vStreakStretch, 0.12), 0.0, 1.0);
  float widthScale = mix(1.72, 1.72 + 1.18 * tailT, isTail);
  float alongScale = mix(1.58, mix(0.96, 0.58, vStreakStretch), isTail);
  vec2 shaped = vec2(across * widthScale, alongHead * alongScale);
  float dist = length(shaped) * 2.0;
  if (dist > 1.0) discard;

  float headDist = length(vec2(across * 1.85, alongHead * 1.80)) * 2.0;
  float headCore = exp(-headDist * headDist * 8.5);
  float tailWake = (1.0 - smoothstep(0.0, 1.0, dist)) * exp(-abs(across) * (5.6 + 4.8 * tailT)) * (1.0 - tailT * 0.68) * isTail;
  float glintCross = (exp(-abs(across) * 22.0) * exp(-abs(alongHead) * 8.0) + exp(-abs(alongHead) * 20.0) * exp(-abs(across) * 11.0)) * (0.20 + 0.80 * vSparkFlash);
  float haloBase = 1.0 - smoothstep(0.08, 1.0, dist);
  float halo = haloBase * haloBase;

  float fadeIn = smoothstep(0.0, 0.08, vLife);
  float fadeOutBase = 1.0 - smoothstep(0.38, 0.98, vLife);
  float fadeOut = fadeOutBase * sqrt(fadeOutBase);
  float alpha = clamp((headCore * 1.28 + tailWake * 0.72 + glintCross * 0.56 + halo * 0.36) * fadeIn * fadeOut * vTwinkle * vCeilingFade * vQuench * clamp(intensity, 0.0, 1.0), 0.0, 1.0);
  if (alpha <= 0.003) discard;

  // Blackbody micro-ember ramp: crisp white-gold leading pinpoint -> vivid --flame #FF6A1A wake -> cooling ruby tip
  vec3 whiteHot  = vec3(2.40, 2.18, 1.70);
  vec3 solarGold = vec3(1.88, 1.22, 0.30);
  vec3 flameOrg  = vec3(1.64, 0.68, 0.16); // --flame #FF6A1A scaled luminous
  vec3 coolRuby  = vec3(0.84, 0.16, 0.028);

  float effectiveCool = clamp(vLife + tailT * 0.42 + (1.0 - vQuench) * 0.78, 0.0, 1.0);
  vec3 lifeCol = mix(solarGold, flameOrg, smoothstep(0.12, 0.48, effectiveCool));
  lifeCol = mix(lifeCol, coolRuby, smoothstep(0.48, 0.90, effectiveCool));
  float hotCoreMix = smoothstep(0.55, 0.0, headDist) * (0.86 + 0.14 * (1.0 - vLife)) + glintCross * 0.44 * vQuench;
  vec3 col = mix(lifeCol, whiteHot, clamp(hotCoreMix, 0.0, 1.0));

  gl_FragColor = vec4(col, alpha);
}
`,Wl=`
uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uCoolMode;

varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vRigY;

void main() {
  vUv = uv;
  float t = uTime * mix(1.0, 0.14, uReducedMotion);
  float h = clamp(uv.y, 0.0, 1.0);
  vec3 pos = position;
  float swayScale = uCoolMode > 0.5 ? 0.0042 : 0.0060;
  float waveSpeed = uCoolMode > 0.5 ? 4.2 : 7.2;
  float sway = mix(1.0, 0.12, uReducedMotion) * clamp(uIntensity, 0.0, 1.1) * h;
  pos.x += sin(t * waveSpeed - h * 7.4 + position.z * 24.0) * swayScale * sway;
  pos.z += cos(t * (waveSpeed * 0.91) - h * 6.8 + position.x * 24.0) * swayScale * sway;
  vRigY = (uCoolMode > 0.5 ? 0.042 : ${(lt+.052).toFixed(4)}) + pos.y;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`,Nl=`
uniform sampler2D uNoiseTex;
uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uCeilingY;
uniform float uCoolMode;

varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewDir;
varying float vRigY;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.2);
  if (intensity <= 0.008) discard;

  float t = uTime * mix(1.0, 0.12, uReducedMotion);
  float x = (vUv.x - 0.5) * 2.0;
  float y = vUv.y;

  // Compute UVs in uniform mode control flow before all 3 texture2D taps (zero ANGLE X3595 warnings)
  vec2 baseUv1;
  vec2 uv2Scale;
  float uv2Speed;
  if (uCoolMode > 0.5) {
    baseUv1 = vec2(vUv.x * 3.0, y * 1.15 - t * 0.62);
    uv2Scale = vec2(6.0, 2.25);
    uv2Speed = 1.08;
  } else {
    baseUv1 = vec2(vUv.x * 2.1, y * 1.45 - t * 1.75);
    uv2Scale = vec2(4.4, 2.65);
    uv2Speed = 2.85;
  }

  vec4 n1 = texture2D(uNoiseTex, baseUv1);
  vec2 baseUv2 = vec2(vUv.x * uv2Scale.x + (n1.r - 0.5) * 0.34, y * uv2Scale.y - t * uv2Speed);
  vec4 n2 = texture2D(uNoiseTex, baseUv2);
  vec4 n2Shift = texture2D(uNoiseTex, baseUv2 + vec2(0.032, 0.018));

  if (uCoolMode < 0.5 && vRigY >= uCeilingY) discard;

  // Crisp thermal density-gradient filaments (schlieren-like upward-rippling refraction waves)
  float schlierenGrad = abs(n2.r - n2Shift.r) * 4.0 + abs(n2.g - n2Shift.b) * 1.4;
  float rippleWave = uCoolMode > 0.5
    ? (0.82 + 0.18 * sin(y * 9.5 - t * 3.0 + n1.r * 4.2))
    : (0.76 + 0.24 * sin(y * 15.0 - t * 8.4 + n1.g * 5.4));
  float waveRibbon = smoothstep(0.30, 0.78, schlierenGrad) * (0.62 + 0.38 * n2.a) * rippleWave;
  float softConvection = smoothstep(0.46, 0.88, abs(n1.g - n2.b) * 1.7 + n2.a * 0.32) * 0.24;
  float shimmerField = clamp(waveRibbon + softConvection, 0.0, 1.0);

  float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
  float calmScale = mix(1.0, 0.20, uReducedMotion);

  if (uCoolMode > 0.5) {
    // Delicate low-alpha cool neutral-silver perimeter-seam heat-shimmer during 482 C -> 68 C cooldown
    // Zero warm orange/yellow pixels (guarantees residualBrightFirePixels === 0)
    float seamVertFade = smoothstep(0.0, 0.22, y) * (1.0 - smoothstep(0.46, 1.0, y));
    // Soft Fresnel envelope fades both harsh cylindrical silhouettes and dead-on center seam
    float ringViewFade = smoothstep(0.14, 0.58, ndv);
    float alpha = clamp(shimmerField * seamVertFade * ringViewFade * 0.050 * intensity * calmScale, 0.0, 0.052);
    if (alpha <= 0.002) discard;

    vec3 coolSilverLow = vec3(0.70, 0.75, 0.81);
    vec3 coolSilverHi  = vec3(0.84, 0.88, 0.92);
    vec3 coolCol = mix(coolSilverLow, coolSilverHi, clamp(smoothstep(0.08, 0.72, y) * 0.65 + waveRibbon * 0.35, 0.0, 1.0));
    gl_FragColor = vec4(coolCol, alpha);
    return;
  }

  float horizFade = 1.0 - smoothstep(0.18, 0.88, abs(x));
  float vertFade = smoothstep(0.0, 0.24, y) * (1.0 - smoothstep(0.50, 1.0, y));
  float ceilingFade = 1.0 - smoothstep(uCeilingY - 0.028, uCeilingY, vRigY);
  float viewFade = smoothstep(0.16, 0.60, ndv);

  // Subtle, crisp translucent hot-air refraction sheen (capped <= 0.082; calm 0.20x in reducedMotion)
  float alpha = clamp(shimmerField * horizFade * vertFade * ceilingFade * viewFade * 0.080 * intensity * calmScale, 0.0, 0.082);
  if (alpha <= 0.002) discard;

  vec3 warmAirLow = vec3(1.00, 0.56, 0.22);
  vec3 crispAirHi = vec3(1.00, 0.94, 0.84);
  vec3 shimmerCol = mix(warmAirLow, crispAirHi, clamp(smoothstep(0.10, 0.72, y) * 0.70 + waveRibbon * 0.38, 0.0, 1.0));
  gl_FragColor = vec4(shimmerCol, alpha);
}
`,Ys=`
attribute vec3 aOrigin;
attribute vec3 aVelocity;
attribute vec4 aParams; // burst: (delay, lifetime, startSize, endSize); cyclic: (phase, cycleRate, startSize, endSize)
attribute vec3 aSpin;   // (initAngle, spinRate, noiseSeed)

uniform float uTime;
uniform float uSteamAge;
uniform float uStrength;
uniform float uReducedMotion;
uniform float uBurstMode;
uniform float uPeakAlpha;
uniform vec2 uAspect;
uniform vec4 uMotionParams; // x: radialPower, y: driftAmp, z: curlFreq, w: spinTimeScale
uniform vec4 uClipRange;    // x: lowerLo, y: lowerHi, z: ceilingY, w: clipEnable (0 or 1)

varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying float vLife;

void main() {
  vUv = uv;
  vSeed = aSpin.z;

  float strength = clamp(uStrength, 0.0, 1.25);
  if (strength <= 0.002) {
    vAlpha = 0.0;
    vLife = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float life = 0.0;
  float spinElapsed = 0.0;
  float motionScale = 1.0;

  if (uBurstMode > 0.5) {
    float localTime = uSteamAge - aParams.x;
    life = clamp(localTime / max(aParams.y, 0.01), 0.0, 1.0);
    if (localTime <= 0.0 || life >= 1.0) {
      vAlpha = 0.0;
      vLife = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    motionScale = mix(1.0, 0.42, uReducedMotion);
    spinElapsed = localTime * 0.35;
  } else {
    motionScale = mix(1.0, 0.22, uReducedMotion);
    life = fract(uTime * aParams.y * motionScale + aParams.x);
    spinElapsed = life * uMotionParams.w + uTime * 0.16;
  }
  vLife = life;

  float radialEase = uMotionParams.x > 0.5
    ? (1.0 - pow(1.0 - life, uMotionParams.x))
    : pow(life, 0.90);
  float riseEase = pow(life, uMotionParams.x > 0.5 ? 0.98 : 0.90);
  float curlPhase = life * uMotionParams.z + aSpin.z * 6.2831 + uTime * (uBurstMode > 0.5 ? 0.0 : 0.52 * motionScale);

  vec3 center = aOrigin + vec3(
    aVelocity.x * radialEase,
    aVelocity.y * riseEase,
    aVelocity.z * radialEase
  );
  center.x += sin(curlPhase) * uMotionParams.y * life * motionScale;
  center.z += cos(curlPhase * 0.88) * uMotionParams.y * life * motionScale;

  float clipMask = 1.0;
  if (uClipRange.w > 0.5) {
    float lowerClip = smoothstep(uClipRange.x, uClipRange.y, center.y);
    float ceilingMask = 1.0 - smoothstep(uClipRange.z - 0.028, uClipRange.z, center.y);
    clipMask = lowerClip * ceilingMask;
    if (clipMask <= 0.002) {
      vAlpha = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
  }

  float size = mix(aParams.z, aParams.w, pow(life, 0.70));
  float angle = aSpin.x * 0.24 + aSpin.y * spinElapsed * motionScale;
  float c = cos(angle);
  float s = sin(angle);

  vec2 stretched = vec2(position.x * uAspect.x, position.y * uAspect.y);
  vec2 corner = vec2(
    stretched.x * c - stretched.y * s,
    stretched.x * s + stretched.y * c
  ) * size;

  vec4 mvCenter = modelViewMatrix * vec4(center, 1.0);
  mvCenter.xy += corner;

  float fadeIn = smoothstep(0.0, 0.22, life);
  float fadeOut = pow(1.0 - smoothstep(0.36, 1.0, life), 1.55);
  vAlpha = fadeIn * fadeOut * uPeakAlpha * clamp(strength, 0.0, 1.0) * clipMask;

  gl_Position = projectionMatrix * mvCenter;
}
`,qs=`
uniform sampler2D uNoiseTex;
uniform float uStrength;
uniform vec2 uCurlRange;
uniform float uWarmTint;
uniform vec3 uBaseColor;
uniform vec3 uBrightColor;
uniform vec3 uWarmColor;
uniform float uFilamentMix;

varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying float vLife;

void main() {
  // Uniform early exit + texture2D taps strictly in uniform control flow (zero ANGLE HLSL X3595 warnings)
  if (uStrength <= 0.002) discard;

  vec2 uvA = vec2(vUv.x * 1.12 + vSeed * 0.71, vUv.y * 0.92 - vLife * 0.68 + vSeed * 0.31);
  vec4 nA = texture2D(uNoiseTex, uvA);
  vec2 warp = (nA.rg - 0.5) * 0.32;
  vec4 nB = texture2D(uNoiseTex, uvA * 1.48 + warp + vec2(0.0, -vLife * 0.38));

  if (vAlpha <= 0.002) discard;

  vec2 centered = (vUv - 0.5) * 2.0;
  float r = length(centered);
  if (r > 1.0) discard;

  // Smooth velvety turbulence + height-evolving sinuous curls + strict border vignette (zero billboard edges)
  float curlGrow = mix(0.22, 0.34, clamp(vUv.y * 0.62 + vLife * 0.38, 0.0, 1.0));
  float sWavePrimary = sin(vUv.y * 5.4 + vSeed * 6.2831 - vLife * 3.8) * curlGrow;
  float sWaveCounter = cos(vUv.y * 8.0 - vSeed * 4.7124 - vLife * 2.9) * (curlGrow * 0.56);
  float dx1 = centered.x + sWavePrimary + (nA.g - 0.5) * 0.38;
  float dx2 = centered.x - sWaveCounter + (nB.r - 0.5) * 0.30;
  float filament = max(exp(-dx1 * dx1 * 3.5), exp(-dx2 * dx2 * 4.6) * 0.78);
  float softPuff = exp(-r * r * 2.30);
  float vertMask = smoothstep(-1.0, -0.32, centered.y) * (1.0 - smoothstep(0.12, 1.0, centered.y));
  float boxFeather = (1.0 - smoothstep(0.54, 0.98, abs(centered.x))) * (1.0 - smoothstep(0.52, 0.98, abs(centered.y)));
  float silkyFbm = nA.r * 0.46 + nB.g * 0.28 + nB.r * 0.14 + nB.a * 0.12;

  float curl = silkyFbm;
  float shapeMask = mix(softPuff, filament * 0.64 + softPuff * 0.36, uFilamentMix);
  float radial = shapeMask * vertMask * boxFeather * (1.0 - smoothstep(0.36, 0.98, r));
  float wisp = radial * smoothstep(uCurlRange.x, uCurlRange.y, curl + 0.28 * mix(1.0 - r, filament, uFilamentMix));

  float alpha = wisp * vAlpha;
  if (alpha <= 0.003) discard;

  float rimSheen = smoothstep(0.18, 0.68, r) * (1.0 - smoothstep(0.68, 0.96, r)) * curl * 0.26;
  float highlight = clamp(curl * 0.48 + (0.34 - centered.y * 0.20) * uFilamentMix + filament * 0.28 * uFilamentMix + rimSheen, 0.0, 0.90);
  vec3 color = mix(uBaseColor, uBrightColor, highlight);

  // Subtle warm amber under-kiss right above hot skillet rim/oil (strictly zeroed for post-smother silver wisps)
  float lowerWarmMask = clamp(uWarmTint, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.64, vLife)) * smoothstep(0.42, -0.82, centered.y);
  color = mix(color, uWarmColor, clamp(lowerWarmMask * (0.48 + 0.32 * curl), 0.0, 0.72));
  // Hard cool-white upper cap prevents chalky clipped white pixels even across overlapping wisps
  color = min(color, vec3(0.94, 0.96, 0.98));

  gl_FragColor = vec4(color, alpha);
}
`,hs=`
uniform float uNormalLift;

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  vUv = uv;
  vLocalPos = position;
  vec3 lifted = uNormalLift > 0.0 ? (position + normal * uNormalLift) : position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(lifted, 1.0);
}
`,ds=`
uniform sampler2D uNoiseTex;
uniform float uTime;
uniform float uIntensity;
uniform float uCoolProgress;
uniform float uReducedMotion;
uniform float uGlowMode; // 0: glass caustic, 1: counter perimeter caustic, 2: induction ring, 3: pan-oil perimeter ember, 4: blanket weave heat soak

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.35);
  if (intensity <= 0.002) discard;

  float t = uTime * mix(1.0, 0.16, uReducedMotion);

  // Compute noise UV coordinates in uniform mode control flow before texture2D taps (zero ANGLE X3595 warnings)
  vec2 uv1;
  vec2 uv2;
  if (uGlowMode < 0.5) {
    uv1 = vUv * 2.0 + vec2(t * 0.16, -t * 0.14);
    uv2 = vUv * 3.5 + vec2(-t * 0.21, t * 0.18);
  } else if (uGlowMode < 1.5) {
    uv1 = vUv * 2.2 + vec2(t * 0.12, -t * 0.10);
    uv2 = vUv * 3.6 + vec2(-t * 0.15, t * 0.13);
  } else if (uGlowMode < 2.5) {
    uv1 = vUv * 2.4 + vec2(t * 0.07, -t * 0.05);
    uv2 = vUv * 4.6 + vec2(-t * 0.09, t * 0.08);
  } else if (uGlowMode < 3.5) {
    uv1 = vec2(vUv.x * 3.0 + t * 0.05, vUv.y * 1.4 - t * 0.04);
    uv2 = vec2(vUv.x * 6.0 - t * 0.07, vUv.y * 2.2 + t * 0.05);
  } else {
    uv1 = vLocalPos.xz * 3.8 + vec2(t * 0.06, -t * 0.05);
    uv2 = vLocalPos.xz * 7.2 + vec2(-t * 0.05, t * 0.06);
  }

  vec4 s1 = texture2D(uNoiseTex, uv1);
  vec4 s2 = texture2D(uNoiseTex, uv2);

  if (uGlowMode < 0.5) {
    // Mode 0: Warm firelight bounce onto black Schott Ceran glass & stainless skillet rim
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float touchFade = 1.0 - smoothstep(0.72, 0.94, vUv.y) * 0.55;
    float ripple = 0.80 + 0.20 * mix(s1.r, s2.b, 0.48);
    float flicker = 0.90 + 0.07 * sin(t * 13.4 + r * 4.5) + 0.03 * cos(t * 21.8 + s1.r * 3.2);

    float radialGlow = exp(-r * r * 2.65) * (1.0 - smoothstep(0.62, 1.0, r));
    float dBounce = (r - 0.54) / 0.24;
    float rimBounce = exp(-dBounce * dBounce) * 0.44 * (0.72 + 0.28 * s1.r);
    float boxFeather = (1.0 - smoothstep(0.84, 1.0, abs(p.x))) * (1.0 - smoothstep(0.84, 1.0, abs(p.y)));
    float mask = clamp((radialGlow + rimBounce) * ripple * flicker * boxFeather * touchFade, 0.0, 1.0);

    vec3 colFireOrange = vec3(1.000, 0.416, 0.102);
    vec3 colWarmAmber  = vec3(1.000, 0.640, 0.220);
    vec3 color = mix(colFireOrange, colWarmAmber, smoothstep(0.78, 0.18, r));

    float alpha = clamp(mask * 0.40 * smoothstep(0.0, 0.32, intensity), 0.0, 0.42);
    if (alpha <= 0.002) discard;
    gl_FragColor = vec4(color, alpha);
    return;
  }

  if (uGlowMode < 1.5) {
    // Mode 1: Warm perimeter firelight bounce ring outside cooktop bezel on stainless counter
    vec2 localXZ = vec2((vUv.x - 0.5) * 2.0 * 0.38, -(vUv.y - 0.5) * 2.0 * 0.38);
    float r = length(localXZ) / 0.38;
    if (r > 1.0) discard;

    vec2 q = abs(localXZ) - vec2(0.194, 0.174);
    float bezelDist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.008;
    if (bezelDist <= 0.0) discard;

    float backFade = 1.0 - smoothstep(0.192, 0.236, localXZ.y);
    if (backFade <= 0.002) discard;

    float ripple = 0.85 + 0.15 * mix(s1.r, s2.b, 0.45);
    float flicker = 0.92 + 0.08 * sin(t * 11.4 + r * 4.0);
    float innerFeather = smoothstep(0.0, 0.016, bezelDist);
    float outerFalloff = exp(-bezelDist * 13.5) * (1.0 - smoothstep(0.70, 1.0, r));
    float mask = clamp(innerFeather * outerFalloff * ripple * flicker * backFade, 0.0, 1.0);

    vec3 color = mix(vec3(1.00, 0.68, 0.24), vec3(0.98, 0.44, 0.09), smoothstep(0.01, 0.14, bezelDist));
    float alpha = clamp(mask * 0.12 * smoothstep(0.0, 0.35, intensity), 0.0, 0.12);
    if (alpha <= 0.002) discard;
    gl_FragColor = vec4(color, alpha);
    return;
  }

  if (uGlowMode < 2.5) {
    // Mode 2: SCHOTT CERAN induction thermal ring cooling monotonically (482 C -> 68 C)
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || r < 0.44) discard;

    float coolP = clamp(uCoolProgress, 0.0, 1.0);
    float thermalVar = mix(s1.r, s2.b, 0.42);
    float ringRadius = mix(0.80, 0.77, coolP);
    float ringWidth = mix(0.112, 0.078, coolP);
    float dRing = (r - ringRadius) / ringWidth;
    float dInner = (r - 0.64) / 0.13;
    float dOuter = (r - 0.84) / mix(0.17, 0.10, coolP);
    float ringCore = exp(-dRing * dRing);
    float innerBleed = exp(-dInner * dInner) * 0.34 * (1.0 - coolP * 0.45);
    float outerHalo = exp(-dOuter * dOuter) * 0.38 * (1.0 - coolP * 0.55);
    float outerFeather = 1.0 - smoothstep(0.85, 1.0, r);
    float innerFeather = smoothstep(0.46, 0.64, r);

    float pulseAmp = mix(0.08, 0.025, coolP);
    float pulse = (1.0 - pulseAmp) + pulseAmp * sin(t * 3.8 + thermalVar * 6.2831);
    float heat = clamp((ringCore + innerBleed + outerHalo) * (0.72 + 0.32 * thermalVar) * innerFeather * outerFeather * intensity * pulse, 0.0, 1.0);
    if (heat <= 0.003) discard;

    vec3 colCharCoal = vec3(0.28, 0.024, 0.004);
    vec3 colCherry   = vec3(0.72, 0.082, 0.014);
    vec3 colVermil   = vec3(1.16, 0.280, 0.042);
    vec3 colHotFlame = vec3(1.48, 0.500, 0.095);
    float temp = clamp(intensity * 0.86 + ringCore * 0.30 * (1.0 - coolP * 0.72) + thermalVar * 0.12 * intensity, 0.0, 1.0);
    vec3 col = mix(colCharCoal, colCherry, smoothstep(0.06, 0.34, temp));
    col = mix(col, colVermil, smoothstep(0.34, 0.66, temp));
    col = mix(col, colHotFlame, smoothstep(0.66, 0.94, temp));

    float alpha = clamp(heat * 0.48, 0.0, 0.48);
    gl_FragColor = vec4(col * alpha, alpha);
    return;
  }

  if (uGlowMode < 3.5) {
    // Mode 3: Under-hem pan-oil ember glow peeking softly beneath the scalloped fiberglass blanket hem
    float coolP = clamp(uCoolProgress, 0.0, 1.0);
    float bandPos = (vUv.y - 0.64) / 0.24;
    float verticalBand = exp(-bandPos * bandPos) * smoothstep(0.04, 0.30, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
    float emberNoise = mix(s1.r, s2.g, 0.42);
    // Subtle 4-fold azimuthal scallop modulation echoing the 45°-rotated 14x14" fiberglass corner folds
    float hemScallop = 0.84 + 0.16 * cos(vUv.x * 25.1327 + 0.7854);
    float pocket = smoothstep(0.14, 0.86, emberNoise + 0.24 * (1.0 - coolP));
    float breathe = mix(0.91, 0.98, coolP) + mix(0.09, 0.02, coolP) * sin(t * 3.4 + s1.g * 6.2831);

    float heat = clamp(verticalBand * hemScallop * (0.68 + 0.48 * pocket) * intensity * breathe, 0.0, 1.0);
    if (heat <= 0.004) discard;

    // Monotonic blackbody ember cooling under fiberglass hem (482 C -> 68 C): warm amber -> --flame #FF6A1A -> deep cherry -> charcoal
    vec3 colChar   = vec3(0.28, 0.024, 0.004);
    vec3 colCherry = vec3(0.72, 0.092, 0.014);
    vec3 colVermil = vec3(1.12, 0.280, 0.040);
    vec3 colFlame  = vec3(1.42, 0.560, 0.125);
    float temp = clamp(heat * (0.94 - coolP * 0.60) + (1.0 - coolP) * 0.32 * pocket, 0.0, 1.0);
    vec3 col = mix(colChar, colCherry, smoothstep(0.05, 0.30, temp));
    col = mix(col, colVermil, smoothstep(0.30, 0.64, temp));
    col = mix(col, colFlame, smoothstep(0.64, 0.94, temp));

    float alpha = clamp(heat * 0.54, 0.0, 0.54);
    gl_FragColor = vec4(col * alpha, alpha);
    return;
  }

  // Mode 4: Post-smother silky thermal conduction heat soak on top blanket surface (zero Nyquist grid moire)
  float progress = clamp(uCoolProgress, 0.0, 1.0);
  if (progress >= 0.998) discard;

  float r = length(vLocalPos.xz) / 0.136;
  if (r >= 1.0) discard;
  float radialGlow = exp(-r * r * 2.55) * (1.0 - smoothstep(0.62, 1.0, r));
  float rimLeak = exp(-pow((r - 0.80) / 0.13, 2.0)) * 0.38 * (1.0 - progress * 0.55);

  // Smooth organic FBM conduction variance (replaces screen-aliasing high-freq sine weave)
  float organicVar = 0.76 + 0.24 * mix(s1.r, s2.g, 0.38);

  float spatial = clamp((radialGlow + rimLeak) * organicVar, 0.0, 1.0);
  float soakIn = smoothstep(0.0, 0.045, progress);
  float rem = max(0.0, 1.0 - progress);
  float coolDecay = rem * sqrt(rem);
  float pulse = 0.92 + 0.08 * sin(t * 3.6 + s1.r * 3.14);
  float heat = spatial * soakIn * coolDecay * pulse * intensity;
  if (heat <= 0.004) discard;

  vec3 colDeepEmber = vec3(0.54, 0.088, 0.012);
  vec3 colWarmAmber = vec3(0.98, 0.335, 0.044);
  vec3 colSoftCore  = vec3(1.18, 0.510, 0.088);
  float temp = clamp(heat * (1.12 - progress * 0.56) + radialGlow * 0.20 * (1.0 - progress), 0.0, 1.0);

  vec3 col = mix(colDeepEmber, colWarmAmber, smoothstep(0.08, 0.52, temp));
  col = mix(col, colSoftCore, smoothstep(0.52, 0.94, temp));

  float alpha = clamp(heat * 0.22, 0.0, 0.22);
  gl_FragColor = vec4(col * alpha, alpha);
}
`,Ia=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,ka=`
uniform sampler2D uNoiseTex;
uniform float uTime;
uniform float uIntensity;
uniform float uReducedMotion;
uniform float uBlanketSeal;
uniform float uSurfaceMode; // 0: heated oil caustics, 1: burning flame-root pool, 2: simmering boiling water

varying vec2 vUv;

void main() {
  float intensity = clamp(uIntensity, 0.0, 1.3);
  float seal = clamp(uBlanketSeal, 0.0, 1.0);
  if (uSurfaceMode < 1.5 && intensity <= 0.003) discard;
  if (uSurfaceMode > 0.5 && uSurfaceMode < 1.5 && seal >= 0.96) discard;

  float t = uTime * ${Va.toFixed(2)} * mix(1.0, 0.18, uReducedMotion);

  // Sample 3 texture2D taps strictly in uniform control flow before varying radial discard (zero ANGLE X3595 warnings)
  vec4 nA = texture2D(uNoiseTex, vUv * 2.4 + vec2(t * 0.17, -t * 0.22));
  vec4 nB = texture2D(uNoiseTex, vUv * 4.5 + vec2(-t * 0.24, t * 0.19));
  vec4 nC = texture2D(uNoiseTex, vUv * 12.2 + vec2(t * 0.32, -t * 0.34));

  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  if (uSurfaceMode < 0.5) {
    // Mode 0: Heated dark-amber oil shimmer & sizzling micro-bubble speculars
    float causticBase = clamp(1.0 - abs(nA.r - nB.b) * 2.55, 0.0, 1.0);
    float causticWeb = causticBase * causticBase;
    float oilSheen = smoothstep(0.52, 0.88, nA.g * 0.50 + nB.r * 0.50);

    float popPhase1 = 0.5 + 0.5 * sin(t * 12.0 + nC.r * 21.0 + nB.g * 8.0);
    float popPhase2 = 0.5 + 0.5 * cos(t * 16.5 + nC.b * 24.0 - nA.g * 10.0);
    float bubbleRing = smoothstep(0.58, 0.80, nC.a) * (1.0 - smoothstep(0.80, 0.96, nC.a)) * (0.42 + 0.58 * popPhase1);
    float popSpecRaw = smoothstep(0.75, 0.96, nC.a * 0.62 + nC.b * 0.38);
    float microPopSpec = popSpecRaw * popSpecRaw * smoothstep(0.48, 0.98, popPhase2);

    float searRing = smoothstep(0.56, 0.94, r) * smoothstep(0.32, 0.78, nA.g * 0.62 + nB.r * 0.38);
    float rimMeniscus = smoothstep(0.68, 0.96, r) * (1.0 - smoothstep(0.95, 1.0, r));
    float centerCore = 1.0 - smoothstep(0.0, 0.76, r);
    float flicker = 0.90 + 0.10 * sin(t * 15.8 + nA.r * 4.6 + nC.r * 2.6);

    vec3 searChar     = vec3(0.13, 0.036, 0.005);
    vec3 darkAmber    = vec3(0.34, 0.112, 0.016);
    vec3 flameReflect = vec3(1.28, 0.520, 0.115);
    vec3 goldShimmer  = vec3(1.88, 1.320, 0.460);
    vec3 popSpec      = vec3(2.30, 2.120, 1.620);

    vec3 col = mix(darkAmber, flameReflect, clamp(centerCore * 0.66 + causticWeb * 0.78, 0.0, 1.0));
    col = mix(col, searChar, searRing * 0.38);
    col = mix(col, goldShimmer, clamp(causticWeb * 0.62 + oilSheen * 0.44 + bubbleRing * 0.68, 0.0, 1.0) * (0.38 + 0.68 * intensity));
    col += popSpec * microPopSpec * (0.28 + 1.05 * intensity);
    col += vec3(0.94, 0.40, 0.09) * rimMeniscus * (0.42 + 0.88 * intensity);

    float edgeSoft = 1.0 - smoothstep(0.91, 1.0, r);
    float heatVis = smoothstep(0.0, 0.25, intensity);
    float alpha = clamp((0.38 + causticWeb * 0.48 + oilSheen * 0.24 + bubbleRing * 0.30 + microPopSpec * 0.38 + rimMeniscus * 0.26) * heatVis * (0.44 + 0.62 * intensity) * flicker * edgeSoft, 0.0, 0.95);
    if (alpha <= 0.003) discard;

    gl_FragColor = vec4(col, alpha);
    return;
  }

  if (uSurfaceMode < 1.5) {
    // Mode 1: Burning oil surface flame-root pool (premultiplied One, OneMinusSrcAlpha)
    float starve = smoothstep(0.05, 0.88, seal);
    float n = (nA.r + nB.b) - 1.0;
    float ringMask = 1.0 - smoothstep(0.30, 0.98, r + n * 0.18);
    float hotCore = (1.0 - smoothstep(0.0, 0.46, r - n * 0.14)) * mix(1.0, 0.20, starve);

    vec3 col = mix(vec3(0.460, 0.052, 0.008) * 1.08, vec3(1.000, 0.416, 0.102) * 1.70, smoothstep(0.06, 0.38, hotCore + n * 0.18));
    col = mix(col, vec3(1.000, 0.735, 0.215) * 2.04, smoothstep(0.38, 0.72, hotCore + n * 0.16));
    col = mix(col, vec3(1.000, 0.945, 0.760) * 2.45, smoothstep(0.72, 0.95, hotCore));

    float amberBelt = smoothstep(0.22, 0.56, r + n * 0.09) * (1.0 - smoothstep(0.58, 0.86, r));
    col = mix(col, vec3(1.000, 0.416, 0.102) * 1.72, amberBelt * 0.56 * (1.0 - starve * 0.72));
    col = mix(col, vec3(0.420, 0.044, 0.007), smoothstep(0.48, 0.92, starve) * 0.78);

    float blueMeniscus = smoothstep(0.48, 0.78, r + n * 0.09) * (1.0 - smoothstep(0.84, 0.99, r));
    float blueOxygen = 1.0 - smoothstep(0.04, 0.36, seal);
    vec3 poolBlueWhite = mix(vec3(0.46, 0.78, 1.00), vec3(0.14, 0.50, 1.00), smoothstep(0.50, 0.76, r)) * 1.76;
    vec3 poolBlueViolet = mix(poolBlueWhite, vec3(0.32, 0.26, 0.98) * 1.50, smoothstep(0.74, 0.94, r));
    col = mix(col, poolBlueViolet, blueMeniscus * 0.70 * blueOxygen);

    float smotherDim = 1.0 - smoothstep(0.34, 0.955, seal);
    float alpha = clamp(ringMask * 0.64 * smoothstep(0.0, 0.22, intensity) * smotherDim, 0.0, 0.72);
    if (alpha <= 0.003) discard;
    float poolGain = mix(1.36, 0.86, starve * 0.82);
    gl_FragColor = vec4(col * alpha * poolGain, alpha * mix(0.84, 0.36, hotCore));
    return;
  }

  // Mode 2: Clear simmering boiling water surface (steam_plume 95 C false-alarm scenario)
  // Organic concentric capillary ripples + convective simmer boil cells (zero grid artifacts, zero warm tint)
  float capillary = sin(r * 26.0 - t * 5.2 + nA.r * 2.4 + nB.g * 1.1) * 0.5 + 0.5;
  float swell = sin(r * 13.5 - t * 3.1 - nB.r * 2.0) * 0.5 + 0.5;
  float ripple = mix(capillary, swell, 0.42);

  float boilPulse1 = 0.5 + 0.5 * sin(t * 7.4 + nB.r * 16.0 + nA.g * 7.0);
  float boilPulse2 = 0.5 + 0.5 * cos(t * 9.8 - nC.g * 19.0 + nA.r * 9.0);
  float simmerRing = smoothstep(0.54, 0.78, nC.a) * (1.0 - smoothstep(0.78, 0.96, nC.a)) * (0.45 + 0.55 * boilPulse1);
  float microBubble = smoothstep(0.74, 0.95, nC.b * 0.55 + nB.a * 0.45) * smoothstep(0.38, 0.96, boilPulse2);
  float centerConvect = (1.0 - smoothstep(0.10, 0.86, r)) * smoothstep(0.45, 0.88, nA.r * 0.6 + nB.b * 0.4);
  float rimMeniscus = smoothstep(0.76, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r));

  vec3 deepWater  = vec3(0.32, 0.46, 0.58);
  vec3 sheenWater = vec3(0.68, 0.80, 0.90);
  vec3 foamWhite  = vec3(0.90, 0.95, 0.99);

  vec3 col = mix(deepWater, sheenWater, clamp(0.32 + 0.44 * ripple * (1.0 - r * 0.28) + centerConvect * 0.24, 0.0, 1.0));
  col = mix(col, foamWhite, clamp(simmerRing * 0.52 + microBubble * 0.48 + rimMeniscus * 0.36, 0.0, 0.86));

  float edgeSoft = 1.0 - smoothstep(0.92, 1.0, r);
  gl_FragColor = vec4(col, 0.92 * edgeSoft);
}
`;function Uo(i){let a=i>>>0;return()=>(a=a*1664525+1013904223>>>0,a/4294967296)}let Xs=null;function Q0(i,a){const n=new Float32Array(i*i);for(let e=0;e<i;e++)for(let o=0;o<i;o++){let t=o*374761393+e*668265263+a*1442695041|0;t=Math.imul(t^t>>>13,1274126177),n[e*i+o]=((t^t>>>16)>>>0)/4294967295}return n}function Ie(i,a,n,e,o,t){const f=Q0(n,e),c=new Int32Array(a),r=new Int32Array(a),s=new Float32Array(a),u=n/a;for(let v=0;v<a;v++){const d=v*u,l=Math.floor(d),h=d-l;c[v]=l%n,r[v]=(l+1)%n,s[v]=h*h*h*(h*(h*6-15)+10)}for(let v=0;v<a;v++){const d=c[v]*n,l=r[v]*n,h=s[v],y=v*a;for(let g=0;g<a;g++){const p=c[g],m=r[g],S=s[g],I=f[d+p],P=f[d+m],C=f[l+p],b=f[l+m],F=I+(P-I)*S,A=C+(b-C)*S;let _=F+(A-F)*h;t&&(_=1-Math.abs(_*2-1)),i[y+g]+=_*o}}}function Vl(i,a){const n=new yn(i,a,a,Sn,gn);return n.wrapS=To,n.wrapT=To,n.magFilter=Ht,n.minFilter=Ht,n.generateMipmaps=!1,n.colorSpace=La,n.needsUpdate=!0,n}function Z0(){let a=Xs;if(!a){a=new Uint8Array(16384*4);const n=16384,e=new Float32Array(n),o=new Float32Array(n),t=new Float32Array(n),f=new Float32Array(n);Ie(e,128,4,11,.56,!1),Ie(e,128,8,30,.29,!1),Ie(e,128,16,54,.15,!1),Ie(o,128,3,97,.56,!1),Ie(o,128,6,116,.29,!1),Ie(o,128,12,140,.15,!1),Ie(t,128,8,211,.56,!1),Ie(t,128,16,230,.29,!1),Ie(t,128,32,254,.15,!1),Ie(f,128,6,331,.54,!0),Ie(f,128,12,419,.3,!0),Ie(f,128,24,547,.16,!0);for(let c=0;c<n;c++){const r=c*4;a[r]=Math.min(255,Math.max(0,Math.round(e[c]*255))),a[r+1]=Math.min(255,Math.max(0,Math.round(o[c]*255))),a[r+2]=Math.min(255,Math.max(0,Math.round(t[c]*255))),a[r+3]=Math.min(255,Math.max(0,Math.round(f[c]*255)))}Xs=a}return Vl(a,128)}async function $0(i){let n=Xs;if(!n){n=new Uint8Array(16384*4);const e=16384,o=new Float32Array(e),t=new Float32Array(e),f=new Float32Array(e),c=new Float32Array(e);Ie(o,128,4,11,.56,!1),Ie(o,128,8,30,.29,!1),Ie(o,128,16,54,.15,!1),await i(),Ie(t,128,3,97,.56,!1),Ie(t,128,6,116,.29,!1),Ie(t,128,12,140,.15,!1),await i(),Ie(f,128,8,211,.56,!1),Ie(f,128,16,230,.29,!1),Ie(f,128,32,254,.15,!1),await i(),Ie(c,128,6,331,.54,!0),Ie(c,128,12,419,.3,!0),Ie(c,128,24,547,.16,!0),await i();for(let r=0;r<e;r++){const s=r*4;n[s]=Math.min(255,Math.max(0,Math.round(o[r]*255))),n[s+1]=Math.min(255,Math.max(0,Math.round(t[r]*255))),n[s+2]=Math.min(255,Math.max(0,Math.round(f[r]*255))),n[s+3]=Math.min(255,Math.max(0,Math.round(c[r]*255)))}Xs=n}return Vl(n,128)}function j0(i){const a=Math.max(Wa,Math.min(Vs,i)),n=Bl,e=zl,o=.168,t=dn,f=(n+1)*(e+1),c=Na,r=new Float32Array(a*f*3),s=new Float32Array(a*f*3),u=new Float32Array(a*f*2),v=new Float32Array(a*f),d=new Uint32Array(a*c),l=[.06,.85,1.63,2.42,.45,1.24,2.03],h=[1.4,14.3,29.2,44.5,7.9,21.7,36.8],y=[1.04,.98,.96,.93,.92,.88,.85],g=[1.06,1.01,.97,.94,.9,.86,.83],p=[[.002,-.002],[-.008,.006],[.007,.008],[-.006,-.008],[.009,-.006],[.008,.004],[-.005,.009]],m=[.016,.015,.017,.015,-.018,-.016,-.014],S=[.014,.015,.016,.012,-.017,-.013,-.014],I=[.42,.36,.5,.45,-.48,-.44,-.38],P=[.014,.015,.011,.013,-.012,-.013,-.015];for(let b=0;b<a;b++){const F=l[b],A=b*f,_=b*c,M=o*y[b],x=t*g[b],[w,k]=p[b],B=m[b],H=S[b],z=I[b],G=P[b];for(let N=0;N<=e;N++){const E=N/e,O=1-.24*E*E,U=Math.pow(E,1.75)*H,R=F+E*z,V=Math.cos(R),Q=Math.sin(R);for(let oe=0;oe<=n;oe++){const ae=oe/n,le=ae-.5,$=A+N*(n+1)+oe,Me=le*M*O+U*(b%2===0?.65:-.55),Ee=E*x,Be=(.25-le*le)*4*G*(.45+.55*Math.sin(E*Math.PI))+Math.sin(E*Math.PI*1.15+b*.64)*Math.cos(le*Math.PI)*B+U,Ke=Me*V+Be*Q+w,Ut=-Me*Q+Be*V+k;r[$*3]=Ke,r[$*3+1]=Ee,r[$*3+2]=Ut;const De=-le*(G*6.5)/Math.max(M,.04),rt=Math.hypot(De,1)||1,po=-De/rt,ct=1/rt;s[$*3]=po*V+ct*Q,s[$*3+1]=0,s[$*3+2]=-po*Q+ct*V,u[$*2]=ae,u[$*2+1]=E,v[$]=h[b]}}let L=_;for(let N=0;N<e;N++)for(let E=0;E<n;E++){const O=A+N*(n+1)+E,U=O+1,R=O+(n+1),V=R+1;d[L++]=O,d[L++]=U,d[L++]=V,d[L++]=O,d[L++]=V,d[L++]=R}}const C=new Jt;return C.setAttribute("position",new Le(r,3)),C.setAttribute("normal",new Le(s,3)),C.setAttribute("uv",new Le(u,2)),C.setAttribute("aSeed",new Le(v,1)),C.setIndex(new Le(d,1)),C}function J0(){const i=[new ee(.001,0),new ee(.086,0),new ee(.091,.0022),new ee(.0955,.008),new ee(.1,.0185),new ee(.104,.0335),new ee(.1076,.0495),new ee(.1098,.0618),new ee(.1116,.0656),new ee(.1122,.0672),new ee(.1112,.068),new ee(.1098,.0674),new ee(.1086,.0654),new ee(.1074,.0595)];return new Ks(i,64)}function ec(){const i=[new ee(.1074,.0595),new ee(.1038,.045),new ee(.0982,.0285),new ee(.092,.017),new ee(.086,.0135),new ee(.001,.0135)];return new Ks(i,64)}function tc(){const e=[-1,-.92,-.72,-.4,0,.4,.72,.92,1,.88,.55,0,-.55,-.88],o=[.15,.62,.52,-.1,-.26,-.1,.52,.62,.15,-.55,-.88,-1,-.88,-.55],t=19,f=15,c=new Float32Array(t*f*3),r=new Float32Array(t*f*2),s=[];for(let v=0;v<=18;v++){const d=v/18,l=d*.126,h=.0094+.0018*Math.sin(d*Math.PI*.92)+(1-d)*(1-d)*.0022,y=.0038+(1-d)*.0011,g=Math.sin(d*Math.PI*.55)*.0022;for(let p=0;p<=14;p++){const m=p%14,S=v*f+p;c[S*3]=l,c[S*3+1]=o[m]*y+g,c[S*3+2]=e[m]*h,r[S*2]=d*2,r[S*2+1]=p/14}}for(let v=0;v<18;v++)for(let d=0;d<14;d++){const l=v*f+d,h=(v+1)*f+d,y=(v+1)*f+(d+1),g=v*f+(d+1);s.push(l,g,h,h,g,y)}const u=new Jt;return u.setAttribute("position",new Le(c,3)),u.setAttribute("uv",new Le(r,2)),u.setIndex(s),u.computeVertexNormals(),u}function oc(){const i=[],f=h=>.1076+(h-.0495)/.0123*.0022,c=[],r=[];for(let h=0;h<2;h++)for(let y=0;y<=4;y++){const g=y/4,p=.0475+g*(.0565-.0475),m=f(p)+4e-4;for(let S=0;S<=14;S++){const I=S/14,P=-.145+I*.145*2,C=Math.sin(I*Math.PI)*Math.sin(g*Math.PI),b=h===0?0:.0011+.0017*Math.pow(Math.max(0,C),.55),F=m+b;c.push(Math.cos(P)*F,p,Math.sin(P)*F)}}for(let h=0;h<4;h++)for(let y=0;y<14;y++){const g=75+h*15+y,p=g+1,m=g+15,S=m+1;r.push(g,m,p,p,m,S);const I=h*15+y,P=I+1,C=I+15,b=C+1;r.push(I,P,C,P,b,C)}const v=new Jt;v.setAttribute("position",new br(c,3)),v.setIndex(r),v.computeVertexNormals(),i.push(v);for(const h of[-1,1]){const y=new xr([new fo(.1086,.0518,h*.0118),new fo(.1126,.0532,h*.0094),new fo(.1174,.0548,h*.0048),new fo(.122,.0564,h*.0022)]),g=new Mr(y,12,.0034,10,!1),p=g.attributes.position;for(let m=0;m<p.count;m++){const S=p.getY(m),I=p.getX(m),P=.0518+Math.min(1,Math.max(0,(I-.1086)/.0134))*.0036;p.setY(m,P+(S-P)*.72)}p.needsUpdate=!0,g.computeVertexNormals(),i.push(g)}const d=i.map(h=>{const y=h.index?h.toNonIndexed():h;return y.attributes.uv&&y.deleteAttribute("uv"),y.attributes.normal||y.computeVertexNormals(),y!==h&&h.dispose(),y}),l=Ui(d,!1);for(const h of d)h.dispose();return l??new Jt}function nc(){const i=[new ee(.001,.0016),new ee(.037,.0016),new ee(.039,0),new ee(.042,0),new ee(.044,.0022),new ee(.056,.0058),new ee(.0665,.0112),new ee(.0685,.0132),new ee(.0672,.0146),new ee(.0642,.014),new ee(.053,.0082),new ee(.042,.0046),new ee(.035,.0038),new ee(.001,.0036)];return new Ks(i,48)}let Ti=null,Ci=null,Ri=null,Pi=null,Ei=null,Fi=null,Ii=null,ki=null,Li=null,Bi=null,zi=null,Oi=null;function Yl(){let a=Ei;if(!a){a=new Uint8Array(4096*4);for(let e=0;e<64;e++){const o=((e+.5)/64-.5)*2;for(let t=0;t<64;t++){const f=((t+.5)/64-.5)*2,c=Math.hypot(f,o);let r=0;if(c<=1){const u=(1-q.smoothstep(c,.68,.86))*.62,v=(c-.76)/.082,d=Math.max(0,c-.74)/.18,l=Math.exp(-v*v)*.78,h=Math.exp(-d*d)*.34,y=1-q.smoothstep(c,.84,1);r=q.clamp((u+l+h)*y,0,.86)}const s=(e*64+t)*4;a[s]=1,a[s+1]=2,a[s+2]=3,a[s+3]=Math.round(r*255)}}Ei=a}const n=new yn(a,64,64,Sn,gn);return n.colorSpace=ho,n.magFilter=Ht,n.minFilter=Ht,n.generateMipmaps=!1,n.needsUpdate=!0,n}function ql(){let a=Fi;if(!a){a=new Uint8Array(4096*4);for(let e=0;e<64;e++){const o=((e+.5)/64-.5)*2;for(let t=0;t<64;t++){const f=((t+.5)/64-.5)*2,c=Math.hypot(f,o);let r=0;if(c<=1){const u=Math.exp(-c*c*6.8)*.72,v=Math.exp(-c*c*2.6)*.42,d=1-q.smoothstep(c,.62,1);r=q.clamp((u+v)*d*.34,0,1)}const s=(e*64+t)*4;a[s]=10,a[s+1]=25,a[s+2]=47,a[s+3]=Math.round(r*255)}}Fi=a}const n=new yn(a,64,64,Sn,gn);return n.colorSpace=ho,n.magFilter=Ht,n.minFilter=Ht,n.generateMipmaps=!1,n.needsUpdate=!0,n}function sc(){const i=[new ee(.1045,.015),new ee(.1088,.025),new ee(.114,.034),new ee(.1205,.041),new ee(.1275,.046)];return new Ks(i,48)}function ac(){const c=new Float32Array(693),r=new Float32Array(693),s=new Float32Array(462),u=new Uint16Array(3*360),v=[.24,.24+Math.PI/3,.24+2*Math.PI/3];for(let l=0;l<3;l++){const h=Math.cos(v[l]),y=Math.sin(v[l]),g=l*77;for(let m=0;m<=10;m++){const S=m/10,I=1+.22*S;for(let P=0;P<=6;P++){const C=P/6,b=C-.5,F=b*.172*I,A=S*.21,_=(.25-b*b)*.034,M=g+m*7+P;c[M*3]=F*h+_*y,c[M*3+1]=A,c[M*3+2]=-F*y+_*h,r[M*3]=y,r[M*3+1]=0,r[M*3+2]=h,s[M*2]=C,s[M*2+1]=S}}let p=l*360;for(let m=0;m<10;m++)for(let S=0;S<6;S++){const I=g+m*7+S,P=I+1,C=I+7,b=C+1;u[p++]=I,u[p++]=P,u[p++]=b,u[p++]=I,u[p++]=b,u[p++]=C}}const d=new Jt;return d.setAttribute("position",new Le(c,3)),d.setAttribute("normal",new Le(r,3)),d.setAttribute("uv",new Le(s,2)),d.setIndex(new Le(u,1)),d}function ic(){const c=new Float32Array(525),r=new Float32Array(525),s=new Float32Array(350),u=new Uint16Array(864);for(let l=0;l<=6;l++){const h=l/6,y=.126+(.156-.126)*Math.pow(h,.85),g=h*.155;for(let p=0;p<=24;p++){const m=p/24,S=m*Math.PI*2,I=Math.cos(S),P=Math.sin(S),C=y+Math.cos(S*4+Math.PI*.25)*.0065*(1-h*.72),b=l*25+p;c[b*3]=I*C,c[b*3+1]=g,c[b*3+2]=P*C,r[b*3]=I,r[b*3+1]=0,r[b*3+2]=P,s[b*2]=m,s[b*2+1]=h}}let v=0;for(let l=0;l<6;l++)for(let h=0;h<24;h++){const y=l*25+h,g=y+1,p=y+25,m=p+1;u[v++]=y,u[v++]=p,u[v++]=g,u[v++]=g,u[v++]=p,u[v++]=m}const d=new Jt;return d.setAttribute("position",new Le(c,3)),d.setAttribute("normal",new Le(r,3)),d.setAttribute("uv",new Le(s,2)),d.setIndex(new Le(u,1)),d}function Xl(){if(typeof document>"u")return null;let i=Ti;if(!i){i=document.createElement("canvas"),i.width=128,i.height=128;const e=i.getContext("2d");if(!e)return null;e.fillStyle="#dce3ec",e.fillRect(0,0,128,128);const o=Uo(733199);for(let t=0;t<128;t++){const f=208+Math.floor(o()*24);e.fillStyle=`rgb(${f}, ${f+5}, ${f+11})`,e.fillRect(0,t,128,1)}for(let t=0;t<160;t++){const f=o()*128,c=o()*128,r=12+o()*52,s=o()>.45;e.fillStyle=s?"rgba(255, 255, 255, 0.20)":"rgba(148, 160, 176, 0.16)",e.fillRect(c,f,r,1)}Ti=i}const a=new Gn(i);return a.colorSpace=ho,a.wrapS=To,a.wrapT=To,a.repeat.set(3,2),a.needsUpdate=!0,a}function Kl(i){const e=new Uint8Array(512);for(let o=0;o<64;o++){const t=o/63;let f=i[0],c=i[i.length-1];for(let l=0;l<i.length-1;l++)if(t>=i[l][0]&&t<=i[l+1][0]){f=i[l],c=i[l+1];break}const r=Math.max(1e-5,c[0]-f[0]),s=(t-f[0])/r,u=Math.round(f[1]+(c[1]-f[1])*s),v=Math.round(f[2]+(c[2]-f[2])*s),d=Math.round(f[3]+(c[3]-f[3])*s);for(let l=0;l<2;l++){const h=(o*2+l)*4;e[h]=u,e[h+1]=v,e[h+2]=d,e[h+3]=255}}return e}function Ql(){let n=Ci;n||(n=Kl([[0,96,42,8],[.14,18,8,2],[.32,24,10,2],[.54,112,50,10],[.78,236,134,28],[1,255,194,76]]),Ci=n);const e=new yn(n,2,64,Sn,gn);return e.colorSpace=ho,e.wrapS=Co,e.wrapT=Co,e.magFilter=Ht,e.minFilter=Ht,e.generateMipmaps=!1,e.needsUpdate=!0,e}function Zl(){let n=Ri;n||(n=Kl([[0,0,0,0],[.5,0,0,0],[.6,44,18,3],[.72,136,56,12],[.84,212,92,20],[.94,248,126,30],[1,168,72,16]]),Ri=n);const e=new yn(n,2,64,Sn,gn);return e.colorSpace=ho,e.wrapS=Co,e.wrapT=Co,e.magFilter=Ht,e.minFilter=Ht,e.generateMipmaps=!1,e.needsUpdate=!0,e}function $l(){if(typeof document>"u")return null;let i=Bi;if(!i){i=document.createElement("canvas"),i.width=128,i.height=128;const e=i.getContext("2d");if(!e)return null;const o=e.createLinearGradient(0,128,0,0);o.addColorStop(0,"#d8cbb8"),o.addColorStop(.22,"#d8cbb8"),o.addColorStop(.26,"#d94e0a"),o.addColorStop(.54,"#ea580c"),o.addColorStop(.64,"#f97316"),o.addColorStop(.76,"#e8540b"),o.addColorStop(1,"#dc4c08"),e.fillStyle=o,e.fillRect(0,0,128,128);const t=Uo(842107);for(let f=0;f<90;f++){const c=t()*128*.72;e.fillStyle=t()>.5?"rgba(255, 190, 128, 0.08)":"rgba(124, 32, 4, 0.08)",e.fillRect(0,c,128,1.2)}Bi=i}const a=new Gn(i);return a.colorSpace=ho,a.wrapS=To,a.wrapT=Co,a.needsUpdate=!0,a}function jl(){let a=Pi;if(!a){a=new Uint8Array(16384*4);const e=Uo(551923),o=new Float32Array(128);for(let t=0;t<128;t++)o[t]=(e()-.5)*.75+Math.sin(t*1.15)*.25;for(let t=0;t<128;t++){const f=(t-1+128)%128,c=(t+1)%128,r=(o[c]-o[f])*.55;for(let s=0;s<128;s++){const v=Math.sin(s*.42+t*1.37)*.06,d=r,l=Math.sqrt(Math.max(.01,1-v*v-d*d)),h=(t*128+s)*4;a[h]=Math.round((v*.5+.5)*255),a[h+1]=Math.round((d*.5+.5)*255),a[h+2]=Math.round((l*.5+.5)*255),a[h+3]=255}}Pi=a}const n=new yn(a,128,128,Sn,gn);return n.wrapS=To,n.wrapT=To,n.repeat.set(4,2),n.generateMipmaps=!0,n.magFilter=Ht,n.minFilter=gr,n.anisotropy=8,n.colorSpace=La,n.needsUpdate=!0,n}function Jl(){if(typeof document>"u")return null;let i=Ii;if(!i){i=document.createElement("canvas"),i.width=512,i.height=512;const e=i.getContext("2d");if(!e)return null;e.clearRect(0,0,512,512);const o=512*.5,t=512*.5,f=512/Ws,c=512/rs,r=Ea*f,s=Ea*c;e.strokeStyle="rgba(236, 242, 250, 0.74)",e.lineWidth=2.2;const u=.072;for(let p=0;p<4;p++){const m=p*Math.PI/2+u,S=(p+1)*Math.PI/2-u;e.beginPath(),e.ellipse(o,t,r,s,0,m,S),e.stroke()}e.save(),e.strokeStyle="rgba(220, 230, 244, 0.42)",e.lineWidth=1.4,e.setLineDash([6,8]),e.beginPath(),e.ellipse(o,t,r*.72,s*.72,0,0,Math.PI*2),e.stroke(),e.restore(),e.strokeStyle="rgba(242, 247, 254, 0.84)",e.lineWidth=2.1;const v=.88,d=1.09;e.beginPath(),e.moveTo(o-r*d,t),e.lineTo(o-r*v,t),e.moveTo(o+r*v,t),e.lineTo(o+r*d,t),e.moveTo(o,t-s*d),e.lineTo(o,t-s*v),e.moveTo(o,t+s*v),e.lineTo(o,t+s*d),e.moveTo(o-10,t),e.lineTo(o+10,t),e.moveTo(o,t-10),e.lineTo(o,t+10),e.stroke(),e.strokeStyle="rgba(212, 222, 236, 0.30)",e.lineWidth=1.4;const l=26,h=26,y=14,g=[[l,h,1,1],[512-l,h,-1,1],[l,512-h-32,1,-1],[512-l,512-h-32,-1,-1]];for(const[p,m,S,I]of g)e.beginPath(),e.moveTo(p+S*y,m),e.lineTo(p,m),e.lineTo(p,m+I*y),e.stroke();Ii=i}const a=new Gn(i);return a.colorSpace=ho,a.anisotropy=8,a.needsUpdate=!0,a}function er(){if(typeof document>"u")return null;let i=ki;if(!i){i=document.createElement("canvas"),i.width=512,i.height=256;const t=i.getContext("2d");if(!t)return null;t.clearRect(0,0,512,256);const f=(c,r)=>{t.strokeStyle="rgba(220, 230, 242, 0.28)",t.lineWidth=1.8,t.beginPath(),t.moveTo(28,c+16),t.lineTo(484,c+16),t.stroke();const s=c+72,u=r?"rgba(226, 232, 240, 0.72)":"#ffffff",v=r?"rgba(226, 232, 240, 0.16)":"rgba(255, 255, 255, 0.24)",d=I=>{t.save(),t.lineCap="round",t.strokeStyle=v,t.lineWidth=8,I(),t.stroke(),t.strokeStyle=u,t.lineWidth=4.6,I(),t.stroke(),t.restore()},l=88;d(()=>{t.beginPath(),t.arc(l,s+2,17,-Math.PI*.28,Math.PI*1.28),t.moveTo(l,s-18),t.lineTo(l,s-1)}),t.strokeStyle="rgba(226, 232, 240, 0.34)",t.lineWidth=1.8,t.beginPath(),t.moveTo(152,s-16),t.lineTo(152,s+18),t.stroke();const h=212;d(()=>{t.beginPath(),t.moveTo(h-14,s+1),t.lineTo(h+14,s+1)});const y=306,g=r?"H":"9",p=r?"#ff9e1a":"#ff2614",m=r?"rgba(255, 158, 26, 0.30)":"rgba(255, 38, 20, 0.32)";t.save(),t.font='800 64px "Consolas", "SF Mono", "Inter", monospace',t.textAlign="center",t.textBaseline="middle",t.lineWidth=8,t.strokeStyle=m,t.strokeText(g,y,s+2),t.fillStyle=p,t.fillText(g,y,s+2),t.fillStyle=m,t.fillRect(y-19,s+32,38,8),t.fillStyle=p,t.fillRect(y-17,s+34,34,4),t.restore();const S=402;d(()=>{t.beginPath(),t.moveTo(S-14,s+1),t.lineTo(S+14,s+1),t.moveTo(S,s-13),t.lineTo(S,s+15)})};f(0,!1),f(128,!0),ki=i}const a=new Gn(i);return a.colorSpace=ho,a.wrapS=Co,a.wrapT=Co,a.repeat.set(1,.5),a.offset.set(0,.5),a.anisotropy=8,a.needsUpdate=!0,a}function tr(){if(typeof document>"u")return null;let i=Li;if(!i){i=document.createElement("canvas"),i.width=128,i.height=128;const o=i.getContext("2d");if(!o)return null;o.clearRect(0,0,128,128);const t=o.createRadialGradient(64,64,0,64,64,64);t.addColorStop(0,"rgba(255, 210, 110, 0.44)"),t.addColorStop(.24,"rgba(255, 138, 32, 0.28)"),t.addColorStop(.54,"rgba(236, 76, 12, 0.11)"),t.addColorStop(.8,"rgba(186, 40, 4, 0.025)"),t.addColorStop(1,"rgba(160, 28, 0, 0.0)"),o.fillStyle=t,o.fillRect(0,0,128,128),o.globalCompositeOperation="lighter";const f=o.createRadialGradient(64,64*1.04,0,64,64*1.04,64*.62);f.addColorStop(0,"rgba(255, 238, 178, 0.58)"),f.addColorStop(.32,"rgba(255, 166, 48, 0.30)"),f.addColorStop(.68,"rgba(255, 92, 14, 0.07)"),f.addColorStop(1,"rgba(255, 60, 8, 0.0)"),o.fillStyle=f,o.fillRect(0,0,128,128);const c=o.createRadialGradient(64,64*1.08,0,64,64*1.08,64*.3);c.addColorStop(0,"rgba(255, 250, 224, 0.68)"),c.addColorStop(.45,"rgba(255, 206, 92, 0.24)"),c.addColorStop(1,"rgba(255, 140, 24, 0.0)"),o.fillStyle=c,o.fillRect(0,0,128,128),Li=i}const a=new Gn(i);return a.colorSpace=ho,a.needsUpdate=!0,a}function or(){if(typeof document>"u")return null;let i=zi;if(!i){i=document.createElement("canvas"),i.width=128,i.height=64;const o=i.getContext("2d");if(!o)return null;o.fillStyle="#c41b1e",o.fillRect(0,0,128,64);const t=3;for(let u=0;u<128;u+=t)o.fillStyle="rgba(86, 8, 12, 0.44)",o.fillRect(u,0,1.2,64),o.fillStyle="rgba(248, 86, 82, 0.24)",o.fillRect(u+1.2,0,1.1,64);o.fillStyle="rgba(74, 8, 10, 0.14)";for(let u=4;u<60;u+=3)o.fillRect(0,u,128,.8);o.fillStyle="rgba(88, 10, 12, 0.56)",o.fillRect(0,0,128,4),o.fillRect(0,60,128,4),o.fillStyle="rgba(255, 198, 198, 0.18)",o.fillRect(0,4,128,1),o.fillRect(0,59,128,1);const f=6,c=9,r=23,s=46;o.save(),o.strokeStyle="rgba(92, 10, 14, 0.65)",o.lineWidth=1.6,o.setLineDash([2.5,2]),o.strokeRect(f+.5,c+.5,r,s),o.strokeStyle="rgba(255, 224, 226, 0.34)",o.lineWidth=1.1,o.strokeRect(f,c,r,s),o.beginPath(),o.moveTo(f+2,c+2),o.lineTo(f+r-2,c+s-2),o.moveTo(f+r-2,c+2),o.lineTo(f+2,c+s-2),o.stroke(),o.restore(),o.save(),o.strokeStyle="rgba(86, 10, 12, 0.50)",o.lineWidth=1.4,o.setLineDash([3,2]),o.beginPath(),o.moveTo(121,6),o.lineTo(121,58),o.stroke(),o.restore(),zi=i}const a=new Gn(i);return a.colorSpace=ho,a.anisotropy=8,a.needsUpdate=!0,a}function nr(){let n=Oi;if(!n){n=new Uint8Array(4096*4);const o=3;for(let t=0;t<32;t++){const f=Math.cos(t/3*Math.PI*2)*.14;for(let c=0;c<128;c++){const r=c%o/o*Math.PI*2,s=-Math.cos(r)*.72,u=f,v=Math.sqrt(Math.max(.08,1-s*s-u*u)),d=(t*128+c)*4;n[d]=Math.round((s*.5+.5)*255),n[d+1]=Math.round((u*.5+.5)*255),n[d+2]=Math.round((v*.5+.5)*255),n[d+3]=255}}Oi=n}const e=new yn(n,128,32,Sn,gn);return e.wrapS=Co,e.wrapT=Co,e.magFilter=Ht,e.minFilter=Ht,e.colorSpace=La,e.needsUpdate=!0,e}function lc(i){const a=i+1,n=a*8+4,e=new Float32Array(n*3),o=new Float32Array(n*2),t=[];for(let r=0;r<a;r++){const s=r/i;o[r*2]=s,o[r*2+1]=1,o[(a+r)*2]=s,o[(a+r)*2+1]=0,o[(2*a+r)*2]=s,o[(2*a+r)*2+1]=1,o[(3*a+r)*2]=s,o[(3*a+r)*2+1]=0,o[(4*a+r)*2]=s,o[(4*a+r)*2+1]=.04,o[(5*a+r)*2]=s,o[(5*a+r)*2+1]=0,o[(6*a+r)*2]=s,o[(6*a+r)*2+1]=.96,o[(7*a+r)*2]=s,o[(7*a+r)*2+1]=1}const f=a*8;o[f*2]=1,o[f*2+1]=1,o[(f+1)*2]=1,o[(f+1)*2+1]=0,o[(f+2)*2]=1,o[(f+2)*2+1]=0,o[(f+3)*2]=1,o[(f+3)*2+1]=1;for(let r=0;r<i;r++){const s=r,u=a+r;t.push(s,u,s+1,u,u+1,s+1);const v=2*a+r,d=3*a+r;t.push(v,v+1,d,d,v+1,d+1);const l=4*a+r,h=5*a+r;t.push(l,l+1,h,h,l+1,h+1);const y=6*a+r,g=7*a+r;t.push(y,g,y+1,g,g+1,y+1)}t.push(f,f+1,f+2,f,f+2,f+3);const c=new Jt;return c.setAttribute("position",new Le(e,3)),c.setAttribute("uv",new Le(o,2)),c.setIndex(t),c}function rc(i,a){const n=i+1,e=n*n,o=n*2,t=e*2+o*4,f=new Float32Array(t*3),c=new Float32Array(t*3),r=new Float32Array(t*2);for(let l=0;l<e;l++){const h=a.getX(l),y=a.getY(l);r[l*2]=h,r[l*2+1]=y;const g=e+l;r[g*2]=h,r[g*2+1]=y}const s=new Uint16Array(4*n);for(let l=0;l<n;l++)s[l]=i-l,s[n+l]=l*n,s[2*n+l]=i*n+l,s[3*n+l]=(i-l)*n+i;const u=e*2;for(let l=0;l<4;l++){const h=u+l*o;for(let y=0;y<n;y++){const g=s[l*n+y],p=a.getX(g),m=a.getY(g),S=h+y,I=h+n+y;r[S*2]=p,r[S*2+1]=m,r[I*2]=p,r[I*2+1]=m}}const v=[];for(let l=0;l<i;l++){const h=l*n;for(let y=0;y<i;y++){const g=h+y,p=g+1,m=g+n,S=m+1;v.push(g,m,p,p,m,S)}}for(let l=0;l<i;l++){const h=e+l*n;for(let y=0;y<i;y++){const g=h+y,p=g+1,m=g+n,S=m+1;v.push(g,p,m,p,S,m)}}for(let l=0;l<4;l++){const h=u+l*o;for(let y=0;y<i;y++){const g=h+y,p=g+1,m=h+n+y,S=m+1;v.push(g,m,p,m,S,p)}}const d=new Jt;return d.setAttribute("position",new Le(f,3)),d.setAttribute("normal",new Le(c,3)),d.setAttribute("uv",new Le(r,2)),d.setIndex(v),{geo:d,rimGridIndices:s}}function Gi(i,a,n,e,o){const t=e+1,f=t*t,c=t*2,r=f*2,s=i.attributes.position.array,u=i.attributes.normal.array,v=a.attributes.position,d=a.attributes.normal,l=v.array,h=d.array;for(let y=0;y<f;y++){const g=y*3,p=(f+y)*3,m=s[g],S=s[g+1],I=s[g+2],P=u[g],C=u[g+1],b=u[g+2],F=P*o,A=C*o,_=b*o;l[g]=m+F,l[g+1]=S+A,l[g+2]=I+_,h[g]=P,h[g+1]=C,h[g+2]=b,l[p]=m-F,l[p+1]=S-A,l[p+2]=I-_,h[p]=-P,h[p+1]=-C,h[p+2]=-b}for(let y=0;y<4;y++){const g=y*t,p=r+y*c;for(let m=0;m<t;m++){const S=n[g+m],I=n[g+(m>0?m-1:0)],P=n[g+(m<e?m+1:e)],C=S*3,b=(f+S)*3,F=I*3,A=P*3,_=s[A]-s[F],M=s[A+1]-s[F+1],x=s[A+2]-s[F+2],w=u[C],k=u[C+1],B=u[C+2];let H=M*B-x*k,z=x*w-_*B,G=_*k-M*w;const L=Math.hypot(H,z,G);if(L>1e-6){const $=1/L;H*=$,z*=$,G*=$}else H=0,z=1,G=0;let N=H*.925+w*.38,E=z*.925+k*.38,O=G*.925+B*.38;const U=1/(Math.hypot(N,E,O)||1);N*=U,E*=U,O*=U;let R=H*.925-w*.38,V=z*.925-k*.38,Q=G*.925-B*.38;const oe=1/(Math.hypot(R,V,Q)||1);R*=oe,V*=oe,Q*=oe;const ae=(p+m)*3,le=(p+t+m)*3;l[ae]=l[C],l[ae+1]=l[C+1],l[ae+2]=l[C+2],h[ae]=N,h[ae+1]=E,h[ae+2]=O,l[le]=l[b],l[le+1]=l[b+1],l[le+2]=l[b+2],h[le]=R,h[le+1]=V,h[le+2]=Q}}v.needsUpdate=!0,d.needsUpdate=!0}const cc=()=>{const i=globalThis.scheduler;return i&&typeof i.yield=="function"?i.yield():new Promise(a=>{setTimeout(a,0)})},Ra=()=>typeof performance<"u"?performance.now():Date.now();function uc(i,a=3.8){let n=Ra();return async(e=!1)=>{(e||Ra()-n>=a)&&(await i(),n=Ra())}}function sr(){const i=typeof window<"u"&&window.innerWidth<=960,a=i?20:24,n=[],e=[],o=[];return{isMobileViewport:i,blanketSegments:a,ownedGeometries:n,ownedMaterials:e,ownedTextures:o,trackGeo:s=>(n.push(s),s),trackMat:s=>(e.push(s),s),trackTex:s=>(o.push(s),s),disposeAll:()=>{for(const s of new Set(n))s.dispose();for(const s of new Set(e))s.dispose();for(const s of new Set(o))s.dispose();n.length=0,e.length=0,o.length=0}}}function fc(i){const{trackTex:a}=i,n=a(Z0()),e=a(Ql()),o=a(Zl()),t=a(jl()),f=a(Yl()),c=a(ql()),r=Xl();r&&a(r);const s=Jl();s&&a(s);const u=er();u&&a(u);const v=tr();v&&a(v);const d=$l();d&&a(d);const l=or();l&&a(l);const h=a(nr());return{flameNoiseTex:n,lowerBowlBounceTex:e,skilletRimBounceTex:o,skilletBrushedNormal:t,skilletAoTex:f,plateAoTex:c,radialBrushedTex:r,crosshairTex:s,touchControlAtlasTex:u,fireBloomTex:v,decoyPlateGlazeTex:d,pullTabTex:l,pullTabNormalTex:h}}async function mc(i,a){const{trackTex:n}=i,e=n(await $0(()=>a(!0)));await a();const o=n(Ql()),t=n(Zl()),f=n(Yl()),c=n(ql());await a();const r=n(jl());await a();const s=Xl();s&&n(s),await a();const u=Jl();u&&n(u),await a();const v=er();v&&n(v),await a();const d=tr();d&&n(d),await a();const l=$l();l&&n(l),await a();const h=or();h&&n(h);const y=n(nr());return await a(!0),{flameNoiseTex:e,lowerBowlBounceTex:o,skilletRimBounceTex:t,skilletBrushedNormal:r,skilletAoTex:f,plateAoTex:c,radialBrushedTex:s,crosshairTex:u,touchControlAtlasTex:v,fireBloomTex:d,decoyPlateGlazeTex:l,pullTabTex:h,pullTabNormalTex:y}}function ar(i,a,n,e){const{trackGeo:o,trackMat:t,trackTex:f}=a,{flameNoiseTex:c,skilletAoTex:r,crosshairTex:s,touchControlAtlasTex:u}=n;let v=null;e.normalMap&&(v=f(e.normalMap.clone()),v.wrapS=To,v.wrapT=To,v.repeat.set(3,3),v.needsUpdate=!0);const d=t(new Dt({color:new he("#111418"),metalness:.02,roughness:.9,envMapIntensity:.35})),l=.0034,h=o(new as(Os+gi*2,l,Gs+gi*2,2,8e-4)),y=new ue(h,d);y.name="Induction_Cooktop_SiliconeGasket",y.position.y=l*.5+2e-4,y.castShadow=!1,y.receiveShadow=!0,i.add(y);const g=t(new Dt({color:new he("#aeb8c4"),metalness:.9,roughness:.26,normalMap:v,normalScale:new ee(.16,.16),envMapIntensity:1.02})),p=o(new as(Os,bi,Gs,2,.0014)),m=new ue(p,g);m.name="Induction_Cooktop_HairlineBezel",m.position.y=bi*.5,m.castShadow=!1,m.receiveShadow=!0,i.add(m);const S=t(new Dt({color:new he("#05070a"),metalness:.08,roughness:.08,envMapIntensity:.44})),I=o(new as(Ws,xi,rs,2,8e-4)),P=new ue(I,S);P.name="Induction_Ceramic_Glass",P.position.y=zn-xi*.5,P.receiveShadow=!0,i.add(P);const C=t(new Dt({color:new he("#ffffff"),map:s??null,emissive:new he("#dce6f4"),emissiveMap:s??null,emissiveIntensity:.26,metalness:.28,roughness:.3,transparent:!0,opacity:.98,depthWrite:!1,polygonOffset:!0,polygonOffsetFactor:-1,polygonOffsetUnits:-1})),b=o(new Ao(Ws,rs)),F=new ue(b,C);F.name="Induction_Glass_Crosshairs",F.rotation.set(-Math.PI/2,0,Math.PI),F.position.y=zn+14e-5,i.add(F);const A=t(new Dt({color:new he("#000000"),map:u??null,emissive:new he("#ffffff"),emissiveMap:u??null,emissiveIntensity:1,metalness:0,roughness:.55,envMapIntensity:0,transparent:!0,depthWrite:!1,toneMapped:!1,polygonOffset:!0,polygonOffsetFactor:-2,polygonOffsetUnits:-2})),_=o(new Ao(.19,.052)),M=new ue(_,A);M.name="Induction_Touch_Icons",M.rotation.set(-Math.PI/2,0,Math.PI),M.position.set(0,zn+5e-4,-rs*.5+.029),M.renderOrder=4,i.add(M);const x=t(new Di({map:r,transparent:!0,depthWrite:!1,toneMapped:!1,polygonOffset:!0,polygonOffsetFactor:-1,polygonOffsetUnits:-1})),w=o(new us(.116,48)),k=new ue(w,x);k.name="Skillet_Base_ContactAO",k.rotation.x=-Math.PI/2,k.position.set(0,zn+24e-5,0),k.renderOrder=3,i.add(k);const B={uNoiseTex:{value:c},uTime:{value:0},uIntensity:{value:0},uCoolProgress:{value:0},uReducedMotion:{value:0},uNormalLift:{value:0}},H=t(new vt({uniforms:{...B,uGlowMode:{value:0}},vertexShader:hs,fragmentShader:ds,transparent:!0,premultipliedAlpha:!1,blending:pn,depthWrite:!1,side:Ho,toneMapped:!1})),z=t(new vt({uniforms:{...B,uGlowMode:{value:1}},vertexShader:hs,fragmentShader:ds,transparent:!0,premultipliedAlpha:!1,blending:Go,depthWrite:!1,side:Ho,toneMapped:!1})),G=o(new us(.38,64)),L=new ue(G,z);L.name="Fire_Warm_FloorCaustic",L.rotation.x=-Math.PI/2,L.position.set(0,.0012,0),L.visible=!1,L.renderOrder=2,i.add(L);const N=o(new Ao(Os+.012,Gs+.012)),E=new ue(N,H);return E.name="Fire_Warm_GlassCaustic",E.rotation.x=-Math.PI/2,E.position.set(0,.00535,0),E.visible=!1,E.renderOrder=2,i.add(E),{flushFrameMat:g,crosshairMat:C,touchControlMat:A,skilletAoMat:x,floorCausticUniforms:B,floorCausticMesh:L,glassCausticMesh:E}}function ir(i,a,n){const{trackGeo:e,trackMat:o}=a,{flameNoiseTex:t,skilletBrushedNormal:f,radialBrushedTex:c,lowerBowlBounceTex:r,skilletRimBounceTex:s}=n,u=new Oo;u.name="Stainless_Skillet_Pan",u.position.y=jt,i.add(u);const v=o(new Dt({color:new he("#8d99a8"),emissive:new he("#ff7820"),emissiveMap:s,emissiveIntensity:0,metalness:.96,roughness:.15,normalMap:f,normalScale:new ee(.14,.14),envMapIntensity:1.18})),d=o(new Dt({color:new he("#96a3b3"),metalness:.95,roughness:.2,normalMap:f,normalScale:new ee(.07,.07),envMapIntensity:1.08})),l=e(J0()),h=new ue(l,v);h.castShadow=!0,h.receiveShadow=!0,u.add(h);const y=o(new Dt({color:new he("#ccd4de"),map:c??null,emissive:new he("#ff8424"),emissiveMap:r,emissiveIntensity:0,metalness:.94,roughness:.24,normalMap:f,normalScale:new ee(.07,.07),envMapIntensity:1.18})),g=e(ec()),p=new ue(g,y);p.receiveShadow=!0,u.add(p);const m=o(new Dt({color:new he("#2b1305"),emissive:new he("#8a2b04"),emissiveIntensity:.22,metalness:.14,roughness:.06,envMapIntensity:1.55})),S=e(new us(.089,48)),I=new ue(S,m);I.rotation.x=-Math.PI/2,I.position.y=_o-jt,I.receiveShadow=!0,u.add(I);const P={uNoiseTex:{value:t},uTime:{value:0},uIntensity:{value:0},uReducedMotion:{value:0},uBlanketSeal:{value:0},uSurfaceMode:{value:0}},C=o(new vt({uniforms:P,vertexShader:Ia,fragmentShader:ka,transparent:!0,premultipliedAlpha:!1,blending:Go,depthWrite:!1,side:Ho,toneMapped:!1})),b=new ue(S,C);b.name="Skillet_HotOil_Caustics",b.rotation.x=-Math.PI/2,b.position.y=_o-jt+45e-5,b.renderOrder=2,u.add(b);const F={uNoiseTex:{value:t},uTime:{value:0},uIntensity:{value:1},uReducedMotion:{value:0},uBlanketSeal:{value:0},uSurfaceMode:{value:2}},A=o(new vt({uniforms:F,vertexShader:Ia,fragmentShader:ka,transparent:!0,premultipliedAlpha:!1,blending:Go,depthWrite:!1,side:Ho,toneMapped:!1})),_=new ue(S,A);_.name="Boiling_Water_Surface",_.rotation.x=-Math.PI/2,_.position.y=_o-jt+.0012,_.visible=!1,_.renderOrder=2,u.add(_);const M=new Oo;M.rotation.y=Ns,u.add(M);const x=e(oc()),w=new ue(x,d);w.name="Skillet_YForked_AllClad_Tang",w.castShadow=!0,w.receiveShadow=!0,M.add(w);const k=e(new dr(.003,14,10));for(const N of[-.0118,.0118]){const E=new ue(k,d);E.scale.set(.45,1,1),E.position.set(.1112,.0518,N),M.add(E);const O=new ue(k,d);O.scale.set(.36,1,1),O.position.set(.105,.0516,N),M.add(O)}const B=new Oo;B.position.set(.117,.0552,0),B.rotation.z=.26,M.add(B);const H=e(tc()),z=new ue(H,d);z.castShadow=!0,z.receiveShadow=!0,B.add(z);const G=e(new Hi(.008,.0023,10,22)),L=new ue(G,d);return L.rotation.x=Math.PI/2,L.scale.set(1.18,.92,1),L.position.set(.13,.0018,0),L.castShadow=!0,B.add(L),{skilletExteriorMat:v,skilletHandleMat:d,panInteriorMat:y,oilMat:m,oilMesh:I,oilCausticsUniforms:P,oilCausticsMesh:b,simmerWaterUniforms:F,simmerWaterMesh:_}}function lr(i,a,n,e,o){const{trackGeo:t,trackMat:f}=a,{decoyPlateGlazeTex:c,plateAoTex:r}=n,s=f(new Dt({color:new he(c?"#ffffff":"#ea580c"),map:c??null,metalness:.03,roughness:.11,envMapIntensity:1.38})),u=f(new Dt({color:new he("#fb923c"),metalness:.04,roughness:.13,envMapIntensity:1.28})),v=t(nc()),d=new ue(v,s);d.name="Decoy_Orange_Ceramic_Plate",d.position.set(-.282,0,.06),d.castShadow=!0,d.receiveShadow=!0,d.visible=!1,i.add(d);const l=t(new Hi(.055,.0012,8,48)),h=new ue(l,u);h.rotation.x=Math.PI/2,h.position.y=.0094,d.add(h);const y=f(new Di({map:r,transparent:!0,depthWrite:!1,toneMapped:!1})),g=t(new Ao(.18,.18)),p=new ue(g,y);p.name="Decoy_Plate_GaussianAO",p.rotation.x=-Math.PI/2,p.position.set(0,.001,0),p.renderOrder=1,d.add(p);const m=new Oo;m.name="Stainless_Fryer_Basket_Prop",m.position.set(0,lt-.031+.003,0),m.rotation.y=Ns,m.visible=!1,i.add(m);let S=!1;return{decoyPlateMat:s,plateAoMat:y,decoyPlateMesh:d,fryerBasketGroup:m,ensureFryerBasketBuilt:()=>{if(S||o())return;S=!0;const P=.0016,C=.116,b=.088,F=.031,A=new Es(P,P,C,6);A.rotateZ(Math.PI/2);const _=new Es(P,P,b,6);_.rotateX(Math.PI/2);const M=new Es(P,P,F,6),x=[],w=(O,U,R,V)=>{const Q=O.clone();Q.translate(U,R,V),x.push(Q)};for(const O of[.002,F*.52,F]){for(const U of[-b*.5,b*.5])w(A,0,O,U);for(const U of[-C*.5,C*.5])w(_,U,O,0)}for(const O of[-C*.5,-C*.25,0,C*.25,C*.5])for(const U of[-b*.5,b*.5])w(M,O,F*.5,U);for(const O of[-b*.25,0,b*.25]){for(const U of[-C*.5,C*.5])w(M,U,F*.5,O);w(A,0,.002,O)}for(const O of[-C*.3,-C*.1,C*.1,C*.3])w(_,O,.002,0);const k=Ui(x,!1);A.dispose(),_.dispose(),M.dispose();for(const O of x)O.dispose();if(k){t(k);const O=new ue(k,e);O.name="Fryer_Basket_Merged_Wires",O.castShadow=!1,O.receiveShadow=!0,m.add(O)}const B=t(new as(.014,.012,.024,2,.002)),H=new ue(B,e);H.position.set(-C*.5-.006,F-.004,0),m.add(H);const z=f(new Dt({color:new he("#1d4ed8"),metalness:.06,roughness:.32,envMapIntensity:.95})),G=t(new Es(.0019,.0019,.105,6));G.rotateZ(Math.PI/2);const L=new Oo;L.position.set(C*.5,F-.003,0),L.rotation.z=.22,m.add(L);for(const O of[-.011,.011]){const U=new ue(G,e);U.position.set(.052,0,O),U.castShadow=!1,L.add(U)}const N=t(new as(.068,.0095,.025,2,.003)),E=new ue(N,z);E.position.set(.088,0,0),E.castShadow=!0,L.add(E)}}}function rr(i,a,n,e){const{isMobileViewport:o,trackGeo:t,trackMat:f}=a,{flameNoiseTex:c,fireBloomTex:r}=n,s={uNoiseTex:{value:c},uTime:{value:0},uIntensity:{value:1},uReducedMotion:{value:0},uCeilingY:{value:1},uRibbonGain:{value:o?1.24:1},uBlanketSeal:{value:0}},u=f(new vt({uniforms:s,vertexShader:Y0,fragmentShader:q0,transparent:!0,premultipliedAlpha:!1,blending:$a,blendEquation:Za,blendSrc:Qa,blendDst:Ka,depthWrite:!1,side:Do,toneMapped:!1})),v=t(j0(Vs));v.setDrawRange(0,(o?Wa:Vs)*Na);const d=new ue(v,u);d.name="Volumetric_GLSL_Flame",d.position.y=hn,d.renderOrder=4,i.add(d);const l=f(new vt({uniforms:{uNoiseTex:s.uNoiseTex,uTime:s.uTime,uIntensity:s.uIntensity,uReducedMotion:s.uReducedMotion,uBlanketSeal:s.uBlanketSeal,uSurfaceMode:{value:1}},vertexShader:Ia,fragmentShader:ka,transparent:!0,premultipliedAlpha:!1,blending:$a,blendEquation:Za,blendSrc:Qa,blendDst:Ka,depthWrite:!1,side:Ho,toneMapped:!1})),h=t(new us(.084,36)),y=h.attributes.position;for(let M=0;M<y.count;M++){const x=y.getX(M),w=y.getY(M),k=Math.min(1,Math.hypot(x,w)/.084);y.setZ(M,(1-k*k)*.011)}y.needsUpdate=!0;const g=new ue(h,l);g.rotation.x=-Math.PI/2,g.position.y=_o+.0024,g.renderOrder=3,i.add(g);const p=f(new pr({map:r??null,color:new he("#ffb85c"),transparent:!0,opacity:0,blending:pn,depthWrite:!1,depthTest:!0,toneMapped:!1})),m=new vr(p);m.name="Fire_Optical_BloomHalo",m.position.set(0,hn+dn*.44,0),m.scale.set(.25,.28,1),m.visible=!1,m.renderOrder=5,i.add(m);const S=!!e,I=new fo(0,lt+.085,-.012),P=new fo,C=new he("#ff6a1a"),b=new he("#ff8428"),F=new he("#a82006"),A=e??new yr("#ff6a1a",0,1.05,2);A.color.copy(C),A.intensity=0,A.distance=1.05,A.decay=2;const _=(M,x,w)=>{if(!S){A.position.set(M,x,w);return}i.parent?(i.updateMatrixWorld(),P.set(M,x,w),i.localToWorld(P),A.parent&&A.parent!==i.parent&&(A.parent.updateMatrixWorld(),A.parent.worldToLocal(P)),A.position.copy(P)):A.position.set(i.position.x+M,i.position.y+x,i.position.z+w)};return S?_(I.x,I.y,I.z):(A.name="Fire_Dynamic_BounceLight",A.position.copy(I),i.add(A)),{flameUniforms:s,flameGeo:v,flameMesh:d,poolMesh:g,fireBloomMat:p,fireBloomSprite:m,usesExternalFlameLight:S,flameLight:A,flameLightBasePos:I,flameLightBaseColor:C,flameLightHotColor:b,flameLightEmberColor:F,syncFlameLightPosition:_}}function cr(i,a,n){const{isMobileViewport:e,trackGeo:o,trackMat:t}=a,{flameNoiseTex:f}=n,c=Uo(20261128),r=new Float32Array(ss*3),s=new Float32Array(ss*4);for(let x=0;x<ss;x++){const w=x*fs+(c()-.5)*.35,k=Math.sqrt(c())*.058;r[x*3]=Math.cos(w)*k,r[x*3+1]=_o+.02+c()*.03,r[x*3+2]=Math.sin(w)*k,s[x*4]=(x*ms+c()*.12)%1,s[x*4+1]=.36+c()*.44,s[x*4+2]=.012+c()*.024,s[x*4+3]=5.4+c()*4.8}const u=o(new Jt);u.setAttribute("position",new Le(r,3)),u.setAttribute("aSeed",new Le(s,4)),u.setDrawRange(0,e?Ol:ss);const v={uTime:{value:0},uIntensity:{value:1},uPixelRatio:{value:Math.min(typeof window<"u"&&window.devicePixelRatio||1,2)},uReducedMotion:{value:0},uCeilingY:{value:1},uBlanketSeal:{value:0},uEmberQuench:{value:1}},d=t(new vt({uniforms:v,vertexShader:X0,fragmentShader:K0,transparent:!0,premultipliedAlpha:!1,blending:pn,depthWrite:!1,toneMapped:!1})),l=new Sr(u,d);l.name="Rising_Ember_Sparks",l.frustumCulled=!1,l.renderOrder=5,i.add(l);const h=Uo(31415927),y=new Ao(1,1),g=o(new Ds);g.index=y.index,g.setAttribute("position",y.attributes.position),g.setAttribute("uv",y.attributes.uv),g.instanceCount=e?Gl:rn,y.dispose();const p=new Float32Array(rn*3),m=new Float32Array(rn*3),S=new Float32Array(rn*4),I=new Float32Array(rn*3);for(let x=0;x<rn;x++){const w=x*fs+(h()-.5)*.35,k=.008+Math.sqrt(h())*.036;p[x*3]=Math.cos(w)*k,p[x*3+1]=lt+.045+h()*.032,p[x*3+2]=Math.sin(w)*k,m[x*3]=(h()-.5)*.022,m[x*3+1]=.12+h()*.075,m[x*3+2]=(h()-.5)*.022,S[x*4]=(x*ms+h()*.06)%1,S[x*4+1]=.34+h()*.18,S[x*4+2]=.026+h()*.015,S[x*4+3]=.078+h()*.038,I[x*3]=(h()-.5)*.7,I[x*3+1]=(h()-.5)*.65,I[x*3+2]=h()}g.setAttribute("aOrigin",new pt(p,3)),g.setAttribute("aVelocity",new pt(m,3)),g.setAttribute("aParams",new pt(S,4)),g.setAttribute("aSpin",new pt(I,3));const P={uNoiseTex:{value:f},uTime:{value:0},uSteamAge:{value:0},uStrength:{value:0},uReducedMotion:{value:0},uBurstMode:{value:0},uPeakAlpha:{value:e?.15:.12},uAspect:{value:new ee(.56,1.65)},uMotionParams:{value:new Lo(0,.02,5.8,1.8)},uClipRange:{value:new Lo(lt+.048,lt+.092,1,1)},uCurlRange:{value:new ee(.24,.82)},uWarmTint:{value:.92},uBaseColor:{value:new he(.24,.26,.3)},uBrightColor:{value:new he(.54,.57,.62)},uWarmColor:{value:new he(1.22,.52,.14)},uFilamentMix:{value:.28}},C=t(new vt({uniforms:P,vertexShader:Ys,fragmentShader:qs,transparent:!0,premultipliedAlpha:!1,blending:Go,depthWrite:!1,side:Do,toneMapped:!1})),b=new ue(g,C);b.name="Active_Grease_Smoke_Tendrils",b.frustumCulled=!1,b.visible=!1,b.renderOrder=5,i.add(b);const F={uNoiseTex:{value:f},uTime:{value:0},uIntensity:{value:0},uReducedMotion:{value:0},uCeilingY:{value:1},uCoolMode:{value:0}},A=t(new vt({uniforms:F,vertexShader:Wl,fragmentShader:Nl,transparent:!0,premultipliedAlpha:!1,blending:pn,depthWrite:!1,side:Do,toneMapped:!1})),_=o(ac()),M=new ue(_,A);return M.name="Fire_Heat_Shimmer",M.position.set(0,lt+.052,0),M.visible=!1,M.renderOrder=5,i.add(M),{emberGeo:u,emberUniforms:v,emberPoints:l,greaseSmokeGeo:g,greaseSmokeUniforms:P,greaseSmokeMesh:b,heatShimmerUniforms:F,heatShimmerMesh:M}}function ur(i,a,n){const{isMobileViewport:e,trackGeo:o,trackMat:t}=a,{flameNoiseTex:f}=n,c=Uo(98765431),r=new Ao(1,1),s=o(new Ds);s.index=r.index,s.setAttribute("position",r.attributes.position),s.setAttribute("uv",r.attributes.uv),s.instanceCount=e?Dl:cn,r.dispose();const u=new Float32Array(cn*3),v=new Float32Array(cn*3),d=new Float32Array(cn*4),l=new Float32Array(cn*3);for(let R=0;R<cn;R++){const V=R*fs+(c()-.5)*.24,Q=.098+c()*.028,oe=Math.cos(V),ae=Math.sin(V);u[R*3]=oe*Q,u[R*3+1]=.04+c()*.024,u[R*3+2]=ae*Q;const le=.022+c()*.02;v[R*3]=oe*le+(c()-.5)*.012,v[R*3+1]=.13+c()*.08,v[R*3+2]=ae*le+(c()-.5)*.012;const $=c()*.34,Me=Math.min(uo-$,1.85+c()*.55);d[R*4]=$,d[R*4+1]=Me,d[R*4+2]=.032+c()*.016,d[R*4+3]=.098+c()*.04,l[R*3]=(c()-.5)*.6,l[R*3+1]=(c()-.5)*.7,l[R*3+2]=c()}s.setAttribute("aOrigin",new pt(u,3)),s.setAttribute("aVelocity",new pt(v,3)),s.setAttribute("aParams",new pt(d,4)),s.setAttribute("aSpin",new pt(l,3));const h={uNoiseTex:{value:f},uTime:{value:0},uSteamAge:{value:uo+1},uStrength:{value:1},uReducedMotion:{value:0},uBurstMode:{value:1},uPeakAlpha:{value:e?.31:.27},uAspect:{value:new ee(.68,1.72)},uMotionParams:{value:new Lo(2.15,.016,5.2,1)},uClipRange:{value:new Lo(0,0,1,0)},uCurlRange:{value:new ee(.24,.78)},uWarmTint:{value:0},uBaseColor:{value:new he(.76,.81,.86)},uBrightColor:{value:new he(.93,.96,.99)},uWarmColor:{value:new he(.84,.88,.93)},uFilamentMix:{value:.82}},y=t(new vt({uniforms:h,vertexShader:Ys,fragmentShader:qs,transparent:!0,premultipliedAlpha:!1,blending:Go,depthWrite:!1,side:Do,toneMapped:!1})),g=new ue(s,y);g.name="Smother_Steam_Puffs",g.frustumCulled=!1,g.visible=!1,g.renderOrder=6,i.add(g);const p=Uo(77335511),m=new Ao(1,1),S=o(new Ds);S.index=m.index,S.setAttribute("position",m.attributes.position),S.setAttribute("uv",m.attributes.uv),S.instanceCount=e?Hl:un,m.dispose();const I=new Float32Array(un*3),P=new Float32Array(un*3),C=new Float32Array(un*4),b=new Float32Array(un*3),F=Math.atan2(-Math.sin(Ns),Math.cos(Ns));for(let R=0;R<un;R++){const V=R%4===1,Q=!V&&R%5===0,oe=R*ms%1,ae=Q?F+(oe-.5)*.96+(p()-.5)*.14:R*fs+(p()-.5)*.22,le=Math.cos(ae*4+Math.PI*.25)*.0065,$=V?.028+Math.sqrt(p())*.056:.104+le+p()*.021,Me=Math.cos(ae),Ee=Math.sin(ae);I[R*3]=Me*$,I[R*3+1]=V?.074+p()*.01:.044+p()*.018,I[R*3+2]=Ee*$;const Xe=V?.009+p()*.012:.024+p()*.018;P[R*3]=Me*Xe+.009+(p()-.5)*.014,P[R*3+1]=(V?.118:.14)+p()*.068,P[R*3+2]=Ee*Xe+.007+(p()-.5)*.014,C[R*4]=(R*ms+p()*.05)%1,C[R*4+1]=.17+p()*.08,C[R*4+2]=.026+p()*.014,C[R*4+3]=.088+p()*.034,b[R*3]=(p()-.5)*.42,b[R*3+1]=(p()-.5)*.3,b[R*3+2]=p()}S.setAttribute("aOrigin",new pt(I,3)),S.setAttribute("aVelocity",new pt(P,3)),S.setAttribute("aParams",new pt(C,4)),S.setAttribute("aSpin",new pt(b,3));const A={uNoiseTex:{value:f},uTime:{value:0},uSteamAge:{value:0},uStrength:{value:0},uReducedMotion:{value:0},uBurstMode:{value:0},uPeakAlpha:{value:e?.3:.26},uAspect:{value:new ee(.64,1.8)},uMotionParams:{value:new Lo(2.15,.028,5.4,1.35)},uClipRange:{value:new Lo(0,0,1,0)},uCurlRange:{value:new ee(.24,.78)},uWarmTint:{value:0},uBaseColor:{value:new he(.8,.85,.9)},uBrightColor:{value:new he(.95,.97,1)},uWarmColor:{value:new he(.86,.9,.94)},uFilamentMix:{value:.84}},_=t(new vt({uniforms:A,vertexShader:Ys,fragmentShader:qs,transparent:!0,premultipliedAlpha:!1,blending:Go,depthWrite:!1,side:Do,toneMapped:!1})),M=new ue(S,_);M.name="PostSmother_Continuous_VaporWisp",M.frustumCulled=!1,M.visible=!1,M.renderOrder=6,i.add(M);const x={uNoiseTex:{value:f},uTime:{value:0},uIntensity:{value:0},uReducedMotion:{value:0},uCeilingY:{value:1},uCoolMode:{value:1}},w=t(new vt({uniforms:x,vertexShader:Wl,fragmentShader:Nl,transparent:!0,premultipliedAlpha:!1,blending:Go,depthWrite:!1,side:Do,toneMapped:!1})),k=o(ic()),B=new ue(k,w);B.name="PostSmother_Perimeter_HeatShimmer",B.position.set(0,.042,0),B.visible=!1,B.renderOrder=6,i.add(B);const H={uNoiseTex:{value:f},uIntensity:{value:0},uCoolProgress:{value:1},uTime:{value:0},uReducedMotion:{value:0},uNormalLift:{value:0},uGlowMode:{value:2}},z=t(new vt({uniforms:H,vertexShader:hs,fragmentShader:ds,transparent:!0,premultipliedAlpha:!1,blending:pn,depthWrite:!1,side:Ho,toneMapped:!1})),G=o(new us(Ea+.012,64)),L=new ue(G,z);L.name="PostSmother_Cooling_EmberRing",L.rotation.x=-Math.PI/2,L.position.y=zn+45e-5,L.visible=!1,L.renderOrder=4,i.add(L);const N={uNoiseTex:{value:f},uIntensity:{value:0},uCoolProgress:{value:1},uTime:{value:0},uReducedMotion:{value:0},uNormalLift:{value:0},uGlowMode:{value:3}},E=t(new vt({uniforms:N,vertexShader:hs,fragmentShader:ds,transparent:!0,premultipliedAlpha:!1,blending:pn,depthWrite:!1,side:Ho,toneMapped:!1})),O=o(sc()),U=new ue(O,E);return U.name="PostSmother_PanOil_PerimeterEmber",U.visible=!1,U.renderOrder=5,i.add(U),{steamGeo:s,steamUniforms:h,steamMesh:g,postSmotherWispGeo:S,postSmotherWispUniforms:A,postSmotherWispMesh:M,postSmotherShimmerUniforms:x,postSmotherShimmerMesh:B,coolEmberUniforms:H,coolEmberMesh:L,panPerimeterEmberUniforms:N,panPerimeterEmberMesh:U}}function fr(i,a,n){const{isMobileViewport:e,trackGeo:o,trackMat:t}=a,{flameNoiseTex:f}=n,c=Uo(44556677),r=new Ao(1,1),s=o(new Ds);s.index=r.index,s.setAttribute("position",r.attributes.position),s.setAttribute("uv",r.attributes.uv),s.instanceCount=e?Ul:fn,r.dispose();const u=new Float32Array(fn*3),v=new Float32Array(fn*3),d=new Float32Array(fn*4),l=new Float32Array(fn*3);for(let p=0;p<fn;p++){const m=p*fs+(c()-.5)*.35,S=Math.sqrt(c())*.056;u[p*3]=Math.cos(m)*S,u[p*3+1]=_o+.006+c()*.01,u[p*3+2]=Math.sin(m)*S,v[p*3]=(c()-.5)*.03,v[p*3+1]=.175+c()*.095,v[p*3+2]=(c()-.5)*.03,d[p*4]=(p*ms+c()*.06)%1,d[p*4+1]=.34+c()*.16,d[p*4+2]=.034+c()*.018,d[p*4+3]=.122+c()*.052,l[p*3]=c()*Math.PI*2,l[p*3+1]=(c()-.5)*.65,l[p*3+2]=c()}s.setAttribute("aOrigin",new pt(u,3)),s.setAttribute("aVelocity",new pt(v,3)),s.setAttribute("aParams",new pt(d,4)),s.setAttribute("aSpin",new pt(l,3));const h={uNoiseTex:{value:f},uTime:{value:0},uSteamAge:{value:0},uStrength:{value:0},uReducedMotion:{value:0},uBurstMode:{value:0},uPeakAlpha:{value:e?.36:.31},uAspect:{value:new ee(.76,1.62)},uMotionParams:{value:new Lo(2.2,.017,4.8,1.35)},uClipRange:{value:new Lo(0,0,1,0)},uCurlRange:{value:new ee(.2,.8)},uWarmTint:{value:0},uBaseColor:{value:new he(.72,.8,.89)},uBrightColor:{value:new he(.9,.95,.99)},uWarmColor:{value:new he(.84,.9,.96)},uFilamentMix:{value:.66}},y=t(new vt({uniforms:h,vertexShader:Ys,fragmentShader:qs,transparent:!0,premultipliedAlpha:!1,blending:Go,depthWrite:!1,side:Do,toneMapped:!1})),g=new ue(s,y);return g.name="Boiling_Water_Steam_Plume",g.frustumCulled=!1,g.visible=!1,g.renderOrder=6,i.add(g),{boilSteamGeo:s,boilingSteamUniforms:h,boilingSteamMesh:g}}function mr(i,a,n,e,o){const{blanketSegments:t,trackGeo:f,trackMat:c}=a,{pullTabTex:r,pullTabNormalTex:s}=n,u=f(new Ao(Bn,Bn,t,t));u.rotateX(-Math.PI/2);const v=u.attributes.position,d=u.attributes.uv,l=v.count,h=Bn*.5;for(let z=0;z<l;z++){const G=v.getX(z),N=(v.getZ(z)+h)/Bn,E=(G+h)/Bn;d.setXY(z,N,E)}d.needsUpdate=!0;const{geo:y,rimGridIndices:g}=rc(t,d);f(y);const p=F0(Bn,t);p.resetOverhead(B0),p.writeToGeometry(u),Gi(u,y,g,t,wi);const m=y.attributes.position,S=y.attributes.normal,I=()=>{p.writeToGeometry(u),Gi(u,y,g,t,wi)},P=new Oo;P.name="Deployed_FireBlanket_Group",P.visible=!1,i.add(P);const C=new ue(y,e);C.name="Deployed_FireBlanket_Cloth",C.castShadow=!0,C.receiveShadow=!0,P.add(C);const b=c(new vt({uniforms:{uNoiseTex:o.uNoiseTex,uIntensity:{value:1},uCoolProgress:o.uCoolProgress,uTime:o.uTime,uReducedMotion:o.uReducedMotion,uNormalLift:{value:9e-4},uGlowMode:{value:4}},vertexShader:hs,fragmentShader:ds,transparent:!0,premultipliedAlpha:!1,blending:pn,depthWrite:!1,side:Ho,toneMapped:!1,polygonOffset:!0,polygonOffsetFactor:-3,polygonOffsetUnits:-3})),F=f(new Jt);F.setAttribute("position",y.attributes.position),F.setAttribute("normal",y.attributes.normal),F.setAttribute("uv",y.attributes.uv),F.setIndex(y.getIndex()),F.setDrawRange(0,t*t*6);const A=new ue(F,b);A.name="PostSmother_Blanket_ThermalHeatSoak",A.frustumCulled=!1,A.visible=!1,A.renderOrder=5,P.add(A);const _=c(new Dt({color:new he(r?"#ffffff":"#c41b1e"),map:r??null,normalMap:s,normalScale:new ee(.85,.85),metalness:.02,roughness:.78,side:Do,polygonOffset:!0,polygonOffsetFactor:-2,polygonOffsetUnits:-2})),M=t+1,x=Math.atan2(-.63,-.78),w=52*Math.PI/180,k=z=>{let G=0,L=0,N=1/0;for(let R=0;R<=t;R++)for(let V=0;V<=t;V++){if(V!==0&&V!==t&&R!==0&&R!==t)continue;const Q=R*M+V,oe=m.getX(Q),ae=m.getZ(Q),le=Math.atan2(ae,oe),$=Math.abs(Math.atan2(Math.sin(le-z),Math.cos(le-z)));$<N&&(N=$,G=V,L=R)}const E=L*M+G,O=G===0?Math.min(t,2):G===t?Math.max(0,t-2):G,U=L===0?Math.min(t,2):L===t?Math.max(0,t-2):L;return{anchorIdx:E,innerIdx:U*M+O,hemIdx:E}},B=[{name:"Blanket_PullTab_Left",corner:"frontLeft",targetAzimuth:x+w},{name:"Blanket_PullTab_Right",corner:"frontRight",targetAzimuth:x-w}],H=[];for(const z of B){const G=f(lc(Yt)),L=new ue(G,_);L.name=z.name,L.castShadow=!0,L.receiveShadow=!0,L.frustumCulled=!1,P.add(L);const{anchorIdx:N,innerIdx:E,hemIdx:O}=k(z.targetAzimuth);H.push({mesh:L,geo:G,posAttr:G.attributes.position,corner:z.corner,targetAzimuth:z.targetAzimuth,anchorVertexIndex:N,anchorInnerIndex:E,hemVertexIndex:O})}return{clothMidGeo:u,blanketGeo:y,rimGridIndices:g,clothSim:p,blanketPos:m,blanketNorm:S,writeClothToShell:I,blanketGroup:P,thermalHeatSoakMat:b,thermalHeatSoakMesh:A,pullTabMat:_,pullTabs:H,findHemAnchorByAzimuth:k}}function hr(i,a,n,e,o,t,f,c,r,s,u,v,d){let l=a.isMobileViewport;const{ownedGeometries:h,ownedMaterials:y,ownedTextures:g}=a,{touchControlAtlasTex:p}=n,{flushFrameMat:m,crosshairMat:S,touchControlMat:I,skilletAoMat:P,floorCausticUniforms:C,floorCausticMesh:b,glassCausticMesh:F}=e,{skilletExteriorMat:A,skilletHandleMat:_,panInteriorMat:M,oilMat:x,oilMesh:w,oilCausticsUniforms:k,oilCausticsMesh:B,simmerWaterUniforms:H,simmerWaterMesh:z}=o,{decoyPlateMat:G,plateAoMat:L,decoyPlateMesh:N,fryerBasketGroup:E,ensureFryerBasketBuilt:O}=t,{flameUniforms:U,flameGeo:R,flameMesh:V,poolMesh:Q,fireBloomMat:oe,fireBloomSprite:ae,usesExternalFlameLight:le,flameLight:$,flameLightBasePos:Me,flameLightBaseColor:Ee,flameLightHotColor:Xe,flameLightEmberColor:Be,syncFlameLightPosition:Ke}=f,{emberGeo:Ut,emberUniforms:De,emberPoints:rt,greaseSmokeGeo:po,greaseSmokeUniforms:ct,greaseSmokeMesh:vo,heatShimmerUniforms:ut,heatShimmerMesh:ft}=c,{steamGeo:Rt,steamUniforms:be,steamMesh:yt,postSmotherWispGeo:ps,postSmotherWispUniforms:He,postSmotherWispMesh:Pt,postSmotherShimmerUniforms:Ue,postSmotherShimmerMesh:mt,coolEmberUniforms:Qe,coolEmberMesh:Wo,panPerimeterEmberUniforms:We,panPerimeterEmberMesh:eo}=r,{boilSteamGeo:$s,boilingSteamUniforms:yo,boilingSteamMesh:Dn}=s,{clothSim:No,blanketPos:qt,blanketNorm:Hn,writeClothToShell:Un,blanketGroup:Et,thermalHeatSoakMat:Ro,thermalHeatSoakMesh:St,pullTabMat:Xt,pullTabs:Po,findHemAnchorByAzimuth:bn}=u,Eo=new Int32Array(co);for(let T=0;T<co;T++)Eo[T]=Math.round(T/(co-1)*ln);const So=new Array(co).fill(null),Vo=T=>{So[T]||(So[T]={pos:new Float32Array(qt.array),normal:new Float32Array(Hn.array),centerHeight:No.getCenterHeight()})};Vo(0);let ht=0,gt=No.getCenterHeight();const Ft=T=>{const D=T*(co-1),se=Math.min(ht,Math.floor(D)),ie=Math.min(ht,Math.ceil(D)),re=So[se],J=So[ie];if(!re)return;const de=qt.array,we=Hn.array;if(!J||se===ie)de.set(re.pos),we.set(re.normal),gt=re.centerHeight;else{const fe=D-se,Se=1-fe,ke=re.pos,pe=J.pos,Je=re.normal,_t=J.normal,Wt=de.length;for(let ve=0;ve<Wt;ve+=3){de[ve]=ke[ve]*Se+pe[ve]*fe,de[ve+1]=ke[ve+1]*Se+pe[ve+1]*fe,de[ve+2]=ke[ve+2]*Se+pe[ve+2]*fe;const et=Je[ve]*Se+_t[ve]*fe,Lt=Je[ve+1]*Se+_t[ve+1]*fe,st=Je[ve+2]*Se+_t[ve+2]*fe,at=Math.hypot(et,Lt,st);if(at>1e-6){const Nt=1/at;we[ve]=et*Nt,we[ve+1]=Lt*Nt,we[ve+2]=st*Nt}else we[ve]=0,we[ve+1]=1,we[ve+2]=0}gt=re.centerHeight*Se+J.centerHeight*fe}qt.needsUpdate=!0,Hn.needsUpdate=!0};let Wn=!1;const vs=()=>{for(const T of Po){const{anchorIdx:D,innerIdx:se,hemIdx:ie}=bn(T.targetAzimuth);T.anchorVertexIndex=D,T.anchorInnerIndex=se,T.hemVertexIndex=ie}Wn=!0};let Ne=v(),Fo=!1,Ze="fire",Yo="cooktop",X=0,to=null,ce=0,oo=0,no=0,so=0,Ae=uo+1,dt=!1,$e=Ge+1,Fe=!1,je=!1,ze=0,Kt=0,_e=0,Te=0,xn=.85,Mt=.72,ys=!0,Nn=Math.min(typeof window<"u"&&window.devicePixelRatio||1,2),Vn=1,W=!1;const K=new he("#94a3b8"),ne=new he("#ffb472"),Y=new he("#ff8438"),Z=()=>typeof performance<"u"?performance.now():Date.now(),te=T=>{const D=Math.max(0,T);return Math.exp(-D*.65)},xe=()=>{const T=Math.max(0,ze),D=te(T),se=Math.pow(D,.52),ie=1-q.smoothstep(T,5.8,9.6);return q.clamp(se*ie,0,1)},Ce=()=>{const T=Math.max(0,ze),D=te(T),se=Math.pow(D,.62),ie=1-q.smoothstep(T,4.8,8.2);return q.clamp(se*ie,0,1)},Ve=T=>q.smoothstep(T,.52,.84),Ye=T=>q.smoothstep(T,.55,.9),j=T=>q.smoothstep(T,.46,.64)*q.lerp(1,.42,q.smoothstep(T,.66,1)),Oe=T=>q.smoothstep(T,.5,.76),Re=T=>q.smoothstep(T,.18,.58),Pe=T=>{const D=q.clamp(T,0,1);D<.55?S.emissive.copy(K).lerp(ne,D/.55):S.emissive.copy(ne).lerp(Y,(D-.55)/.45),S.emissiveIntensity=q.lerp(.1,.42,D)},go=()=>{const T=X>.85;T!==W&&(W=T,p&&(p.offset.y=W?0:.5))};let ot=null,nt=!1;const It=()=>{if(ot===null||typeof window>"u"){ot=null,nt=!1;return}const T=window;nt&&typeof T.cancelIdleCallback=="function"?T.cancelIdleCallback(ot):window.clearTimeout(ot),ot=null,nt=!1},wt=()=>ht>=co-1&&ce>=ln,qo=T=>{if(Ne||wt())return It(),!0;const D=l?Aa:wa,se=typeof T=="number"&&Number.isFinite(T)?T:D,ie=Math.min(Math.max(se,1),_a),re=l?O0:z0,J=Z();let de=0;for(;ce<ln&&de<re;){if(de>0){const we=Z()-J,fe=we/de;if(we>=ie||we+fe>_a)break}for(ce++,de++,No.step(Ai,ce/ln);ht+1<co&&ce>=Eo[ht+1];)Un(),ht++,Vo(ht);if(Z()-J>=ie)break}return wt()?(It(),Ft(Ca(X)),xo(X),Et.visible&&(kt(X),Zo()),!0):!1},Mn=(T=0)=>{if(Ne||wt()||ot!==null||typeof window>"u")return;const D=window,se=ie=>{ot=null,nt=!1,!(Ne||wt())&&(Et.visible||qo(ie),!Ne&&!wt()&&Mn(0))};T<=0&&typeof D.requestIdleCallback=="function"?(nt=!0,ot=D.requestIdleCallback(ie=>{const re=Math.max(0,ie.timeRemaining()-2),J=l?Aa:wa;se(Math.min(Math.max(re,1.5),J))},{timeout:140})):(nt=!1,ot=window.setTimeout(()=>{se(l?Aa:wa)},T>0?T:32))},ao=new fo,bo=new fo,wn=new fo,Xo=new fo,Ko={flameCenter:null,decoyCenter:null,steamCenter:null,panCenter:Xo,flameRadius:Ma,flameHeight:dn,panRadius:I0,panHeight:lt-jt},xo=T=>{const D=q.clamp(T,0,1),se=q.clamp((D-xt)/(Ta-xt),0,1);if(D<=xt||se>=1){oo=0,no=0,so=0,Et.position.set(0,0,0),Et.rotation.set(0,0,0);return}const ie=Math.pow(1-se,1.55),re=U0*ie;no=-.34*(1-Math.cos(re)),oo=N0*Math.sin(re),so=-re*W0;const J=gt,de=J+oo,we=Math.cos(so),fe=Math.sin(so);Et.rotation.set(so,0,0),Et.position.set(0,de-J*we,no-J*fe)},Io=new Float32Array(Yt+1),Qo=new Float32Array(Yt+1),Mo=new Float32Array(Yt+1),kt=T=>{const D=q.clamp(T,0,1);!Wn&&D>=.92&&vs();const se=Math.sin(D*Math.PI),ie=Math.max(0,1-q.clamp((D-xt)/(Ta-xt),0,1)),re=.0044,J=.0064,de=.0056,we=Ws*.5,fe=rs*.5,Se=we-.012,ke=fe-.012,pe=-.128,Je=Ua,_t=Je+.004,Wt=lt+.006,ve=me=>{const io=q.clamp((me-jt)/(lt-jt),0,1);return q.lerp(.103,k0+.001,io)},et=(me,io)=>{const ko=Math.max(0,Math.abs(me)-we),Bt=Math.max(0,Math.abs(io)-fe),Qt=Math.hypot(ko,Bt);if(Qt<=0)return J;if(Qt>=_t)return re;if(Qt<=Je){const lo=Qt/Je;return q.lerp(J,de,lo*lo*(3-2*lo))}const Zt=(Qt-Je)/(_t-Je);return q.lerp(de,re,Zt*Zt*(3-2*Zt))},Lt=G0*.5,st=D0*.5,at=Yt+1,Nt=at*8;for(const me of Po){const io=qt.getX(me.anchorVertexIndex),ko=qt.getY(me.anchorVertexIndex),Bt=qt.getZ(me.anchorVertexIndex),Qt=qt.getX(me.anchorInnerIndex),Zt=qt.getY(me.anchorInnerIndex),lo=qt.getZ(me.anchorInnerIndex);let Cn=io-Qt,Rn=ko-Zt,$o=Bt-lo;const jo=Math.hypot(Cn,Rn,$o);jo>1e-5?(Cn/=jo,Rn/=jo,$o/=jo):(Cn=0,Rn=-.85,$o=0);const Pn=Math.hypot(io,Bt),ye=Pn>1e-4?io/Pn:-.707,zt=Pn>1e-4?Bt/Pn:-.707,Jo=(ge,it)=>{const Ot=Math.hypot(ge,it);let ro=Ot>1e-4?ge/Ot*.72+ye*.28:ye,Vt=Ot>1e-4?it/Ot*.72+zt*.28:zt;const $t=q.smoothstep(Math.abs(ge),Se-.024,Se);$t>.001&&(ro*=1-$t*.85);const Gt=q.smoothstep(Math.abs(it),ke-.024,ke);Gt>.001&&(Vt*=1-Gt*.85);const bt=Math.hypot(ro,Vt);return bt>1e-5?[ro/bt,Vt/bt]:[ye,zt]};let qe=io+ye*.0012,Tt=Math.max(et(qe,Bt)+st,ko-.0018),tt=Math.max(pe,Bt+zt*.0012);if(Tt<Wt){const ge=ve(Tt),it=Math.hypot(qe,tt);if(it<ge&&it>1e-5){const Ot=ge/it;qe*=Ot,tt=Math.max(pe,tt*Ot)}}qe=q.clamp(qe,-Se,Se),tt=q.clamp(tt,pe,ke);const oa=Math.max(0,Tt-(J+st))*1.03+_i,Ya=Math.max(.012,Math.min(H0,(ko-J)*1.12,oa))/Yt;Io[0]=qe,Qo[0]=Tt,Mo[0]=tt;let qa=Tt<=et(qe,tt)+st+5e-4,Xa=0;for(let ge=1;ge<=Yt;ge++){const it=ge/Yt,[Ot,ro]=Jo(qe,tt);let Vt,$t,Gt,bt=Ya;if(qa){const Ct=Math.max(0,_i-Xa);bt=Math.min(Ya,Ct),Xa+=bt,Vt=Ot,$t=0,Gt=ro}else{const Ct=q.smoothstep(it,0,.12),tn=se*.035*Math.sin(it*Math.PI),on=-ie*.24*Math.sin(it*Math.PI*.85);Vt=q.lerp(Cn*.08,-ye*.17-tn,Ct),$t=q.lerp(Math.min(Rn,-.92),-.985,Ct),Gt=q.lerp($o*.08,-zt*.17+on,Ct)}const wo=Math.hypot(Vt,$t,Gt)||1;if(qe+=Vt/wo*bt,Tt+=$t/wo*bt,tt+=Gt/wo*bt,Tt<Wt){const Ct=Math.hypot(qe,tt),tn=ve(Tt);if(Ct<tn&&Ct>1e-5){const on=tn/Ct;qe*=on,tt*=on}}qe=q.clamp(qe,-Se,Se),tt=q.clamp(tt,pe,ke);const en=et(qe,tt)+st;Tt<=en+4e-4&&(Tt=en+Math.pow(it,2.4)*4e-4,qa=!0),Io[ge]=qe,Qo[ge]=Tt,Mo[ge]=tt}for(let ge=0;ge<=Yt;ge++){const it=Io[ge],Ot=Qo[ge],ro=Mo[ge],Vt=ge>0?ge-1:0,$t=ge<Yt?ge+1:Yt;let Gt=Io[$t]-Io[Vt],bt=Qo[$t]-Qo[Vt],wo=Mo[$t]-Mo[Vt];const en=Math.hypot(Gt,bt,wo);en>1e-6?(Gt/=en,bt/=en,wo/=en):(Gt=0,bt=-1,wo=0);const Ct=Math.hypot(it,ro),tn=Ct>1e-5?it/Ct:ye,on=Ct>1e-5?ro/Ct:zt,na=1-q.smoothstep(Ot,J+st+6e-4,J+st+.008);let qn=tn*(1-na),Xn=na,Kn=on*(1-na);const sa=Math.hypot(qn,Xn,Kn)||1;qn/=sa,Xn/=sa,Kn/=sa;let Qn=Xn*wo-Kn*bt,Zn=Kn*Gt-qn*wo,$n=qn*bt-Xn*Gt;const Ts=Math.hypot(Qn,Zn,$n);Ts>1e-5?(Qn/=Ts,Zn/=Ts,$n/=Ts):(Qn=-on,Zn=0,$n=tn);let En=it-Qn*Lt,Fn=Ot-Zn*Lt,nn=Math.max(pe,ro-$n*Lt),In=it+Qn*Lt,kn=Ot+Zn*Lt,sn=Math.max(pe,ro+$n*Lt);if(Fn<Wt){const jn=ve(Fn),an=Math.hypot(En,nn);if(an<jn&&an>1e-5){const Jn=jn/an;En*=Jn,nn=Math.max(pe,nn*Jn)}}if(kn<Wt){const jn=ve(kn),an=Math.hypot(In,sn);if(an<jn&&an>1e-5){const Jn=jn/an;In*=Jn,sn=Math.max(pe,sn*Jn)}}Fn=Math.max(et(En,nn)+st,Fn),kn=Math.max(et(In,sn)+st,kn);const Cs=qn*st,Rs=Xn*st,Ps=Kn*st,aa=In+Cs,ia=kn+Rs,la=Math.max(pe,sn+Ps),ra=En+Cs,ca=Fn+Rs,ua=Math.max(pe,nn+Ps),fa=In-Cs,ma=Math.max(et(In,sn),kn-Rs),ha=Math.max(pe,sn-Ps),da=En-Cs,pa=Math.max(et(En,nn),Fn-Rs),va=Math.max(pe,nn-Ps);me.posAttr.setXYZ(ge,aa,ia,la),me.posAttr.setXYZ(at+ge,ra,ca,ua),me.posAttr.setXYZ(2*at+ge,fa,ma,ha),me.posAttr.setXYZ(3*at+ge,da,pa,va),me.posAttr.setXYZ(4*at+ge,aa,ia,la),me.posAttr.setXYZ(5*at+ge,fa,ma,ha),me.posAttr.setXYZ(6*at+ge,ra,ca,ua),me.posAttr.setXYZ(7*at+ge,da,pa,va),ge===Yt&&(me.posAttr.setXYZ(Nt,aa,ia,la),me.posAttr.setXYZ(Nt+1,ra,ca,ua),me.posAttr.setXYZ(Nt+2,da,pa,va),me.posAttr.setXYZ(Nt+3,fa,ma,ha))}me.posAttr.needsUpdate=!0,me.geo.computeVertexNormals()}},Zo=()=>{const T=gt+oo,D=Math.sin(Math.abs(so))*Math.max(0,Math.min(Ma,Ma+no)),se=q.smoothstep(X,.3,.88)*.034,ie=Math.max(_o+.008,T-D-.012-se),re=q.smoothstep(X,xt,.24),J=X>xt?q.lerp(1,ie,re):1,de=X>xt?q.smoothstep(X,.06,Ta)*.38:0,we=q.smoothstep(X,.48,.88)*.52,fe=X>xt?(1-q.smoothstep(T,lt+.004,lt+.105))*q.smoothstep(X,.34,.78)*.08:0,Se=q.smoothstep(X,.82,.9)*.12,ke=q.clamp(de+we+fe+Se,0,1),pe=1-q.smoothstep(X,.24,.62);U.uCeilingY.value=J,U.uBlanketSeal.value=ke,De.uCeilingY.value=J,De.uBlanketSeal.value=ke,De.uEmberQuench.value=pe,ct.uClipRange.value.z=J,ut.uCeilingY.value=J},An=()=>{const T=Ze==="decoy_plate",D=Ze==="steam_plume",se=Yo.toLowerCase();N.visible=T,z.visible=D,w.visible=!D,B.visible=!D&&!T;const ie=se.includes("fryer");ie&&O(),E.visible=ie},Ss=T=>{l=!!T;const D=l?Wa:Vs;R.setDrawRange(0,D*Na),U.uRibbonGain.value=l?1.24:1,Ut.setDrawRange(0,l?Ol:ss),po.instanceCount=l?Gl:rn,ct.uPeakAlpha.value=l?.15:.12,Rt.instanceCount=l?Dl:cn,be.uPeakAlpha.value=l?.31:.27,ps.instanceCount=l?Hl:un,He.uPeakAlpha.value=l?.3:.26,$s.instanceCount=l?Ul:fn,yo.uPeakAlpha.value=l?.36:.31,l&&($.intensity=Math.min($.intensity,Mi),b.visible=!1,ft.visible=!1,mt.visible=!1)},gs=T=>{Ne||(Fo=T,i.visible=T,T||($.intensity=0,ft.visible=!1,mt.visible=!1))},bs=T=>{if(!Ne&&(Ze=T,An(),T!=="steam_plume"?(Kt=0,yo.uStrength.value=0,Dn.visible=!1):(Kt=Math.max(Kt,.42),yo.uStrength.value=Kt,Dn.visible=!0),T!=="fire")){V.visible=!1,Q.visible=!1,ae.visible=!1,rt.visible=!1,vo.visible=!1,ft.visible=!1,b.visible=!1,F.visible=!1,dt=!1,Ae=uo+1,be.uSteamAge.value=Ae,be.uWarmTint.value=0,yt.visible=!1,Pt.visible=!1,_e=0,mt.visible=!1,Te=0,Ue.uIntensity.value=0,ze=0,Fe=!1,$e=Ge+1;const D=T==="steam_plume"?.24:0;Mt=D,Qe.uIntensity.value=D,Qe.uCoolProgress.value=T==="steam_plume"?.55:1,Wo.visible=D>.008,We.uIntensity.value=0,We.uCoolProgress.value=1,eo.visible=!1,Pe(D),St.visible=!1,A.emissiveIntensity=0,M.emissiveIntensity=0,x.emissiveIntensity=0,k.uIntensity.value=0,B.visible=!1,xn=T==="steam_plume"?.45:0,$.intensity=0}},_n=T=>{Ne||(Yo=T||"cooktop",An())},Yn=T=>{Ne||(Nn=Math.min(Math.max(T||1,.15),2),De.uPixelRatio.value=Nn*Vn)},xs=T=>{Ne||Ss(T)},Ms=T=>{Ne||(ys=T,T||(rt.visible=!1))},ws=T=>{Ne||(Vn=Math.min(Math.max(Number.isFinite(T)?T:1,0),2),De.uPixelRatio.value=Nn*Vn)},js=T=>{const D=T??Ze;i.updateMatrixWorld();let se=null,ie=null,re=null;if(D==="fire"){const J=dn*.5,de=gt+oo,we=X>.05?Math.min(hn+J,Math.max(lt,Math.min(de,U.uCeilingY.value))):hn+J;i.localToWorld(ao.set(0,we,0)),se=ao}else D==="decoy_plate"?(i.localToWorld(bo.set(N.position.x,N.position.y+.008,N.position.z)),ie=bo):D==="steam_plume"&&(i.localToWorld(wn.set(0,lt+.075,0)),re=wn);return i.localToWorld(Xo.set(0,jt+(lt-jt)*.5,0)),Ko.flameCenter=se,Ko.decoyCenter=ie,Ko.steamCenter=re,Ko.panCenter=Xo,Ko},Tn=T=>{if(Ne)return;const D=q.clamp(T,0,1);if(D<=xt){to=null,(X>0||Et.visible||dt||yt.visible||Fe||Pt.visible||mt.visible||eo.visible||St.visible||ze>0)&&(X=0,je=!1,Ft(0),xo(0),Et.visible=!1,dt=!1,Ae=uo+1,be.uSteamAge.value=Ae,be.uStrength.value=0,be.uWarmTint.value=0,yt.visible=!1,Fe=!1,$e=Ge+1,Ro.uniforms.uIntensity.value=0,St.visible=!1,We.uIntensity.value=0,We.uCoolProgress.value=1,eo.visible=!1,_e=0,He.uStrength.value=0,Pt.visible=!1,Te=0,Ue.uIntensity.value=0,mt.visible=!1,ze=0,go(),Zo(),wt()||Mn(32));return}const se=!Et.visible;Et.visible=!0;const ie=X,re=Ca(D),J=Math.max(1,Math.round(re*ln)),de=re*(co-1),we=Math.min(co-1,Math.ceil(de));if(we<=ht&&So[we])to=null,X=D,(se||Math.abs(D-ie)>1e-4)&&(Ft(re),xo(X),kt(X));else{const ke=J-ce,pe=typeof window<"u"&&ke>8,Je=pe?Z():0,_t=l?6:8.5;let Wt=!1,ve=0;for(;ce<J;){if(pe&&ve>0){const et=Z()-Je,Lt=et/ve;if(et>=_t||et+Lt>_a)break}for(ce++,ve++,No.step(Ai,ce/ln),Wt=!0;ht+1<co&&ce>=Eo[ht+1];)Un(),ht++,Vo(ht)}ce<J?(to=D,X=q.clamp(V0(ce/ln),0,D)):(to=null,X=D),Wt?(Un(),gt=No.getCenterHeight(),xo(X),kt(X)):(se||Math.abs(X-ie)>2e-4)&&(Ft(Ca(X)),xo(X),kt(X))}go(),Zo();const fe=X<ie-1e-4,Se=Re(X);if(dt&&(be.uStrength.value=Se,fe&&!je&&X<=.18?(dt=!1,Ae=uo+1,be.uSteamAge.value=Ae,be.uStrength.value=0,yt.visible=!1):yt.visible=Ze==="fire"&&Ae<uo&&Se>.002),fe&&!je&&X<=.5&&(ze=0,Fe=!1,$e=Ge+1,Ro.uniforms.uIntensity.value=0,St.visible=!1),(X>=.88||U.uBlanketSeal.value>=.96)&&($.intensity=0,V.visible=!1,Q.visible=!1,ae.visible=!1,rt.visible=!1,vo.visible=!1,ft.visible=!1),Ze==="fire"){const ke=Ve(X)*xe(),pe=Ye(X)*Ce(),Je=Oe(X);if(Ro.uniforms.uIntensity.value=Je,je){_e=ke,He.uStrength.value=_e,He.uWarmTint.value=0,Pt.visible=_e>.006,Te=pe,Ue.uIntensity.value=Te,mt.visible=!l&&Te>.008;const _t=j(X)*te(ze)*(1-q.smoothstep(ze,Ge*.92,Ge*1.5));We.uIntensity.value=_t,eo.visible=_t>.006,St.visible=Fe&&Je>.004&&Qe.uCoolProgress.value<.998}else fe&&(_e=Math.min(_e,ke),He.uStrength.value=_e,Pt.visible=_e>.006,Te=Math.min(Te,pe),Ue.uIntensity.value=Te,mt.visible=!l&&Te>.008,Je<=.004&&(St.visible=!1))}},As=T=>{if(Ne)return;if(!Number.isFinite(T)||T<0){Ae=uo+1,dt=!1,je=!1,ze=0,be.uSteamAge.value=Ae,be.uStrength.value=0,be.uWarmTint.value=0,yt.visible=!1,$e=Ge+1,Fe=!1,Qe.uCoolProgress.value=1,Qe.uIntensity.value=0,Wo.visible=!1,We.uCoolProgress.value=1,We.uIntensity.value=0,eo.visible=!1,_e=0,He.uStrength.value=0,Pt.visible=!1,Te=0,Ue.uIntensity.value=0,mt.visible=!1,Ro.uniforms.uIntensity.value=0,St.visible=!1;return}je=!0,ze=Math.max(0,T),Ae=T;const D=Re(X);if(dt=Ze==="fire"&&T<uo,be.uSteamAge.value=T,be.uStrength.value=D,yt.visible=dt&&D>.002,Ze==="fire"){$e=T,Fe=T<Ge;const se=q.clamp(T/Ge,0,1),ie=te(T);be.uWarmTint.value=0,He.uWarmTint.value=0;const re=1-q.smoothstep(T,Ge*.95,Ge*1.55);Mt=.88*ie*re,Qe.uCoolProgress.value=se,Qe.uIntensity.value=Mt,Wo.visible=Mt>.008;const J=j(X)*ie*(1-q.smoothstep(T,Ge*.92,Ge*1.5));We.uCoolProgress.value=se,We.uIntensity.value=J,We.uTime.value=Math.max(0,T),eo.visible=J>.006,Pe(Mt);const de=Oe(X);Ro.uniforms.uIntensity.value=de,St.visible=Fe&&de>.004&&se<.998,_e=Ve(X)*xe(),He.uTime.value=Math.max(0,T),He.uStrength.value=_e,Pt.visible=_e>.006,Te=Ye(X)*Ce(),Ue.uTime.value=Math.max(0,T),Ue.uIntensity.value=Te,mt.visible=!l&&Te>.008}else{$e=Ge+1,Fe=!1;const se=Ze==="steam_plume"?.24:0;Mt=se,Qe.uCoolProgress.value=Ze==="steam_plume"?.55:1,Qe.uIntensity.value=se,Wo.visible=se>.008,We.uCoolProgress.value=1,We.uIntensity.value=0,eo.visible=!1,Pe(se),St.visible=!1,_e=0,He.uStrength.value=0,He.uWarmTint.value=0,be.uWarmTint.value=0,Pt.visible=!1,Te=0,Ue.uIntensity.value=0,mt.visible=!1}},_s=()=>{Ne||(As(0),je=!1)},Js=(T,D,se,ie)=>{if(Ne)return;const re=Math.min(Math.max(T,0),.1),J=Ze==="fire",de=Ze==="steam_plume",we=Ze==="decoy_plate",fe=J?q.clamp(se,0,1.35):0,Se=ie?1:0;if(to!==null?Tn(to):!Et.visible&&!wt()&&qo(l?3.5:5.5),!Fo){$.intensity=0,ae.visible=!1,ft.visible=!1,mt.visible=!1;return}U.uTime.value=D,U.uIntensity.value=fe,U.uReducedMotion.value=Se,Zo();const ke=X>=.88||U.uBlanketSeal.value>=.96,pe=J&&fe>.003&&!ke;V.visible=pe,Q.visible=pe,De.uTime.value=D,De.uIntensity.value=fe,De.uReducedMotion.value=Se,rt.visible=pe&&ys&&De.uEmberQuench.value>.004;const Je=pe?fe*(1-q.smoothstep(X,.24,.58)):0;ct.uTime.value=D,ct.uStrength.value=Je,ct.uReducedMotion.value=Se,vo.visible=Je>.004;const _t=pe?Math.min(fe,1.15)*(1-q.smoothstep(X,.2,.54)):0;ut.uTime.value=D,ut.uIntensity.value=_t,ut.uReducedMotion.value=Se,ft.visible=!l&&_t>.015,go();const Wt=Fe?Math.max($e,ze):ze,ve=q.clamp(Wt/Ge,0,1),et=te(Wt),Lt=pe?.45+.55*Math.min(fe,1):de?.45:we?0:.16*et;if(xn+=(Lt-xn)*(1-Math.exp(-3.4*re)),W){const ye=q.lerp(1,.62,ve);I.emissiveIntensity=(ie?.88:.78+.2*Math.sin(D*2.2))*ye}else{const ye=1-X*.38;I.emissiveIntensity=(pe?1.08:de?.86:.38)*ye}x.emissiveIntensity=pe?.1+.3*Math.min(fe,1)*(1-U.uBlanketSeal.value*.75):we||de?0:.04*et;const st=pe?Math.min(fe,1.2)*1.16*(1-q.smoothstep(X,.32,.85)):we||de||ke?0:xn*.2;k.uTime.value=D,k.uIntensity.value=st,k.uReducedMotion.value=Se,B.visible=!de&&!we&&!ke&&st>.005;let at=0;const Nt=q.clamp(U.uBlanketSeal.value,0,1),me=ke?0:(1-q.smoothstep(X,.3,.86))*(1-q.smoothstep(Nt,.45,.95)),io=l?Mi:L0;if(pe&&!ke){const ye=ie?1:.905+.052*Math.sin(D*10.6)+.032*Math.sin(D*17.8+1.4)+.014*Math.cos(D*26.4+2.6),zt=Math.min(fe,1)*me;$.color.copy(Ee).lerp(Xe,q.clamp((ye-.86)*2.2,0,.65)*(1-Nt)).lerp(Be,q.smoothstep(Nt,.12,.82)*.85),$.distance=q.lerp(.84,1.12,zt),$.intensity=io*zt*ye,at=Math.min(fe,1.2)*(.92+.08*ye)*me,M.emissiveIntensity=Math.min(.72,(.12+.56*Math.min(fe,1.15))*ye*me),A.emissiveIntensity=Math.min(.52,(.08+.38*Math.min(fe,1.15))*ye*me);const Jo=Math.min(Me.y,Math.max(_o+.014,U.uCeilingY.value-.016));ie?Ke(Me.x,Jo,Me.z):Ke(Me.x+Math.sin(D*8)*.008*me,Jo+Math.sin(D*12+.8)*.006*me,Me.z+Math.cos(D*9.2)*.007*me);const qe=Math.max(.02,U.uCeilingY.value-hn),Tt=Math.min(1,qe/(dn*1.06)),tt=(.76+.3*Math.min(fe,1.15))*(.94+.06*ye),ta=l?.23:.21,oa=1-q.smoothstep(X,.28,.68);ae.position.set(ie?0:Math.sin(D*6.5)*.004,hn+dn*.42*Tt,ie?0:Math.cos(D*7)*.004),ae.scale.set(.25*tt,.29*tt*Math.max(.32,Tt),1),oe.opacity=Math.min(ta,ta*Math.min(fe,1.15)*ye*me*oa),ae.visible=oe.opacity>.01}else if(Fe&&J&&!ke){const ye=te($e);$.color.copy(Be),$.distance=.72,$.intensity=(l?.06:.11)*ye*me,Ke(0,.045,0),at=.06*ye*me,M.emissiveIntensity=.1*ye*me,A.emissiveIntensity=.07*ye*me,ae.visible=!1}else{$.intensity=0,at=0;const ye=J&&(Fe||X>.5)?.08*et*q.smoothstep(X,.5,.68):0;M.emissiveIntensity=ye,A.emissiveIntensity=ye*.5,ae.visible=!1}C.uTime.value=D,C.uIntensity.value=at,C.uReducedMotion.value=Se;const ko=at>.003;if(b.visible=ko&&!l,F.visible=ko,dt){je||(Ae+=re);const ye=Re(X);be.uSteamAge.value=Ae,be.uStrength.value=ye,be.uWarmTint.value=0,be.uReducedMotion.value=Se,Ae>=uo||!J?(dt=!1,be.uStrength.value=0,yt.visible=!1):yt.visible=ye>.002}if(Fe&&!je&&($e+=re,$e>=Ge&&(Fe=!1,St.visible=!1)),je)_e=J?Ve(X)*xe():0,Te=J?Ye(X)*Ce():0;else{J&&(Fe||X>=.8)?ze=Math.max(ze+re,Fe?$e:0):(!J||X<=.5)&&(ze=0);const ye=J?Ve(X)*xe():0,zt=ye<_e?12:4.6;_e+=(ye-_e)*(1-Math.exp(-zt*re));const Jo=J?Ye(X)*Ce():0,qe=Jo<Te?11:3.6;Te+=(Jo-Te)*(1-Math.exp(-qe*re))}He.uWarmTint.value=0,He.uTime.value=je?Math.max(0,Ae):D,He.uStrength.value=_e,He.uReducedMotion.value=Se,Pt.visible=_e>.006,Ue.uTime.value=je?Math.max(0,Ae):D,Ue.uIntensity.value=Te,Ue.uReducedMotion.value=Se,mt.visible=!l&&Te>.008;const Bt=Fe?Math.max($e,ze):X>.5?ze:0,Qt=q.clamp(Bt/Ge,0,1);let Zt=0,lo=0;if(J){if(pe&&X<=.52)Zt=.58+.42*Math.min(fe,1),lo=0;else if(X>.52||Fe){const ye=te(Bt),zt=1-q.smoothstep(Bt,Ge*.95,Ge*1.55);Zt=.88*ye*zt,lo=Qt}}else de&&(Zt=.24*Math.max(0,1-X*.85),lo=.55);je?Mt=Zt:Mt+=(Zt-Mt)*(1-Math.exp(-3.6*re)),Qe.uIntensity.value=Mt,Qe.uCoolProgress.value=lo,Qe.uTime.value=D,Qe.uReducedMotion.value=Se,Wo.visible=Mt>.008,Pe(Mt);const Cn=te(Bt),Rn=1-q.smoothstep(Bt,Ge*.92,Ge*1.5),$o=J&&X>.46?j(X)*Cn*Rn:0;We.uIntensity.value=$o,We.uCoolProgress.value=Qt,We.uTime.value=D,We.uReducedMotion.value=Se,eo.visible=$o>.006;const jo=Oe(X);Ro.uniforms.uIntensity.value=jo,St.visible=J&&Fe&&jo>.004&&Qt<.998;const Pn=de?Math.max(0,1-X*1.4):0;Kt+=(Pn-Kt)*(1-Math.exp(-5*re)),yo.uTime.value=D,yo.uStrength.value=Kt,yo.uReducedMotion.value=Se,Dn.visible=Kt>.005,de&&(H.uTime.value=D,H.uReducedMotion.value=Se)},ea=()=>{if(!Ne){Ne=!0,d(),It(),to=null,Fo=!1,i.visible=!1,$.intensity=0,le||$.dispose(),m.normalMap=null,S.map=null,S.emissiveMap=null,I.map=null,I.emissiveMap=null,A.normalMap=null,A.emissiveMap=null,_.normalMap=null,M.map=null,M.emissiveMap=null,M.normalMap=null,G.map=null,P.map=null,L.map=null,oe.map=null,Xt.map=null,Xt.normalMap=null,U.uNoiseTex.value=null,C.uNoiseTex.value=null,k.uNoiseTex.value=null,H.uNoiseTex.value=null,ct.uNoiseTex.value=null,ut.uNoiseTex.value=null,be.uNoiseTex.value=null,He.uNoiseTex.value=null,Ue.uNoiseTex.value=null,Qe.uNoiseTex.value=null,We.uNoiseTex.value=null,yo.uNoiseTex.value=null;for(const T of new Set(h))T.dispose();for(const T of new Set(y))T.dispose();for(const T of new Set(g))T.dispose();i.clear(),h.length=0,y.length=0,g.length=0,Po.length=0,So.length=0}},At=()=>ze;return Mn(64),{group:i,setVisible:gs,setBlanketDrape:Tn,triggerSteamPuff:_s,setSmotherAge:As,getPostSmotherAge:At,setScenario:bs,setZoneStation:_n,setPixelRatio:Yn,setViewportMobile:xs,setEmberVisible:Ms,setEmberScale:ws,stepClothPrewarm:qo,isClothPrewarmed:wt,getWorldFeatureAnchors:js,update:Js,dispose:ea}}function vc(i,a,n,e){const o=sr();let t=!1;const f=new Oo;f.name="Kitchen_FireCooktop_Rig",f.position.set(0,0,Ll),f.visible=!1;const c=fc(o),r=ar(f,o,c,a),s=ir(f,o,c),u=lr(f,o,c,a,()=>t),v=rr(f,o,c,e),d=cr(f,o,c),l=ur(f,o,c),h=fr(f,o,c),y=mr(f,o,c,i,l.coolEmberUniforms);return hr(f,o,c,r,s,u,v,d,l,h,y,()=>t,()=>{t=!0})}async function yc(i,a,n,e,o){const f=uc(typeof o=="function"?o:cc,2.5),c=sr();let r=!1;const s=new Oo;s.name="Kitchen_FireCooktop_Rig",s.position.set(0,0,Ll),s.visible=!1;try{const u=await mc(c,f),v=ar(s,c,u,a);await f(!0);const d=ir(s,c,u);await f(!0);const l=lr(s,c,u,a,()=>r);await f();const h=rr(s,c,u,e);await f(!0);const y=cr(s,c,u);await f();const g=ur(s,c,u);await f();const p=fr(s,c,u);await f(!0);const m=mr(s,c,u,i,g.coolEmberUniforms);return await f(!0),hr(s,c,u,v,d,l,h,y,g,p,m,()=>r,()=>{r=!0})}catch(u){throw r=!0,c.disposeAll(),s.clear(),u}}export{vc as createFireCooktopRig,yc as createFireCooktopRigAsync};
