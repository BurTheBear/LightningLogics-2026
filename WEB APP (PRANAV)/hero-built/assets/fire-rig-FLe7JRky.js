import{R as rs}from"./three-addons-BgFiUogd.js";import{p as eo,r as Le,G as Do,R as Co,d as Ht,C as de,M as ue,e as ee,h as _o,w as Hi,k as ds,S as yt,x as Wo,A as vn,N as Ho,g as pr,T as Ui,D as Uo,y as Qa,z as Za,J as $a,K as ja,Q as vr,X as yr,V as mo,Y as Sr,Z as gr,_ as Hs,$ as vt,c as zo,a0 as Sn,a1 as gn,a2 as bn,v as po,a3 as Ro,u as Ut,t as br,a4 as Ba,n as q,s as On,L as Qs,F as xr,l as Mr,m as wr,f as Fs}from"./three-core-C9FGKQpY.js";function Wi(i,a=!1){const n=i[0].index!==null,e=new Set(Object.keys(i[0].attributes)),o=new Set(Object.keys(i[0].morphAttributes)),t={},f={},c=i[0].morphTargetsRelative,r=new eo;let s=0;for(let u=0;u<i.length;++u){const v=i[u];let h=0;if(n!==(v.index!==null))return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+". All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them."),null;for(const l in v.attributes){if(!e.has(l))return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+'. All geometries must have compatible attributes; make sure "'+l+'" attribute exists among all geometries, or in none of them.'),null;t[l]===void 0&&(t[l]=[]),t[l].push(v.attributes[l]),h++}if(h!==e.size)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+". Make sure all geometries have the same number of attributes."),null;if(c!==v.morphTargetsRelative)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+". .morphTargetsRelative must be consistent throughout all geometries."),null;for(const l in v.morphAttributes){if(!o.has(l))return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+".  .morphAttributes must be consistent throughout all geometries."),null;f[l]===void 0&&(f[l]=[]),f[l].push(v.morphAttributes[l])}if(a){let l;if(n)l=v.index.count;else if(v.attributes.position!==void 0)l=v.attributes.position.count;else return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+u+". The geometry must have either an index or a position attribute"),null;r.addGroup(s,l,u),s+=l}}if(n){let u=0;const v=[];for(let h=0;h<i.length;++h){const l=i[h].index;for(let d=0;d<l.count;++d)v.push(l.getX(d)+u);u+=i[h].attributes.position.count}r.setIndex(v)}for(const u in t){const v=Ja(t[u]);if(!v)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the "+u+" attribute."),null;r.setAttribute(u,v)}for(const u in f){const v=f[u][0].length;if(v===0)break;r.morphAttributes=r.morphAttributes||{},r.morphAttributes[u]=[];for(let h=0;h<v;++h){const l=[];for(let y=0;y<f[u].length;++y)l.push(f[u][y][h]);const d=Ja(l);if(!d)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the "+u+" morphAttribute."),null;r.morphAttributes[u].push(d)}}return r}function Ja(i){let a,n,e,o=-1,t=0;for(let s=0;s<i.length;++s){const u=i[s];if(a===void 0&&(a=u.array.constructor),a!==u.array.constructor)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes."),null;if(n===void 0&&(n=u.itemSize),n!==u.itemSize)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes."),null;if(e===void 0&&(e=u.normalized),e!==u.normalized)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes."),null;if(o===-1&&(o=u.gpuType),o!==u.gpuType)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes."),null;t+=u.count*n}const f=new a(t),c=new Le(f,n,e);let r=0;for(let s=0;s<i.length;++s){const u=i[s];if(u.isInterleavedBufferAttribute){const v=r/n;for(let h=0,l=u.count;h<l;h++)for(let d=0;d<n;d++){const y=u.getComponent(h,d);c.setComponent(h+v,d,y)}}else f.set(u.array,r);r+=u.count*n}return o!==void 0&&(c.gpuType=o),c}const ei=.0038,Ni=.203,Vi=.183,ho=.0068,cs=.006,zn=.001,Ar=Ni-cs,_r=Vi-cs,ti=ho-zn,Tr=zn*zn,Yi=.118,qi=.0748,yn=.0732,Cr=.1145,Ea=Yi+75e-5,za=qi+.00175,Rr=.0064,Pr=Cr+18e-5,Er=.08*.08,Xi=-2.48,Oo=Math.cos(Xi),Go=-Math.sin(Xi),us=.112,Us=.242,Fr=1/(Us-us),Oa=.015,Ir=1/Oa,Ki=us-Oa,kr=Us+Oa,Qi=.0604,Zi=.034,Lr=.0021,ns=.0058,Br=.0204,zr=.003,Or=.0078,Gr=.0065,$i=-.042,ji=.018,Os=.235,Sa=-.0012,ga=.0016,Ji=Math.PI/4,oi=Math.cos(Ji),ni=Math.sin(Ji),dn=1/150,Dr=-9.81,el=Dr*dn*dn,si=.05,ai=5,Is=6,kn=.985,Hr=.938,Ur=.952,ii=.805,li=.34,Wr=.006,Nr=.008,ri=.012,ci=.84,Vr=.1,ui=.52,Yr=.015,qr=.03,fi=16e-11,Xr=4e-9,Kr=9e-10,Qr=49e-9,Zr=1225e-12,$r=6,mi=54,ss=60,jr=26,tl=(Ea+.018)*(Ea+.018),Jr=1/tl,Ws=za+.088,e0=1/(Ws-yn),t0=10.6,o0=23.2,di=.35,n0=.044,ol=.052,nl=.014,s0=1/(ol-nl),hi=za+.054,a0=1/.054,pi=.995,ks=.5,vi=.35,i0=.25,l0=.115,r0=.21,c0=.108,yi=.984*.984,u0=.85,f0=.7,m0=.6,d0=1.04,h0=1.11,p0=1.14,v0=.036,y0=.036,S0=.0015,g0=.266,as=24,is=.22,Ls=.045,b0=.056,Si=.0034,x0=.05*.05,sl=0,al=1,il=2,ll=3,rl=4,cl=5,Zs=6,ul=7,M0=8,fl=9,ml=10,$s=11,Ga=12,dl=13,hl=14,pl=15,Da=16,vl=17,Ha=18,Ua=19,yl=20,Sl=21,gl=22,bl=23,xl=24,Ml=25,wl=26,Al=27,w0=28,ba=0,xa=1,Bs=2,_l=3,Tl=4,Cl=5,Rl=6,Pl=7,El=8,Fl=9,Il=10,kl=11,Ll=12,gi=13,A0=14;function _0(i,a,n,e,o,t,f,c,r){for(let s=0;s<r;s++){const u=e[s],v=o[s],h=i[u],l=a[u],d=n[u],y=i[v],g=a[v],p=n[v],m=y-h,S=g-l,I=p-d,R=m*m+S*S+I*I,T=t[s],b=(R-T)/(R+T),F=b*f[s],A=b*c[s];i[u]=h+m*F,a[u]=l+S*F,n[u]=d+I*F,i[v]=y-m*A,a[v]=g-S*A,n[v]=p-I*A}}function T0(i,a,n,e,o,t,f,c,r){for(let s=r-1;s>=0;s--){const u=e[s],v=o[s],h=i[u],l=a[u],d=n[u],y=i[v],g=a[v],p=n[v],m=y-h,S=g-l,I=p-d,R=m*m+S*S+I*I,T=t[s],b=(R-T)/(R+T),F=b*f[s],A=b*c[s];i[u]=h+m*F,a[u]=l+S*F,n[u]=d+I*F,i[v]=y-m*A,a[v]=g-S*A,n[v]=p-I*A}}function C0(i,a,n,e,o,t,f,c,r,s){const u=s?r-1:0,v=s?-1:r,h=s?-1:1;for(let l=u;l!==v;l+=h){const d=o[l],y=t[l],g=e[d],p=e[y],m=g+p;if(m<=0)continue;const S=i[d],I=a[d],R=n[d],T=i[y],b=a[y],F=n[y],A=T-S,_=b-I,M=F-R,x=A*A+_*_+M*M,w=f[l],k=(x-w)/(x+w)*(c[l]/m),B=A*k,H=_*k,z=M*k;g>0&&(i[d]=S+B*g,a[d]=I+H*g,n[d]=R+z*g),p>0&&(i[y]=T-B*p,a[y]=b-H*p,n[y]=F-z*p)}}function R0(i,a,n,e,o,t,f,c,r,s,u,v,h,l,d){const y=l[Il],g=l[kl],p=d[Zs],m=d[$s],S=g*23,I=g*38.5,R=Math.sin(S),T=Math.cos(S),b=Math.sin(I),F=Math.cos(I),A=-el*y;for(let _=0;_<v;_++){if(h!==0&&e[_]===0)continue;const M=a[_];if(M>=Ws)continue;const x=i[_],w=n[_],k=x*x+w*w;if(k>=tl)continue;const B=1-k*Jr,H=M<=p?1:(Ws-M)*e0,z=.58*(R*c[_]+T*r[_])+.42*(b*s[_]+F*u[_]),D=o[_],L=A*H,N=k<m?2.15*B*B*(.38+.62*z):0;a[_]=M+L*(N+.1*D*z);const E=L*.085*D*z;i[_]=x+t[_]*E,n[_]=w+f[_]*E}}function P0(i,a,n,e,o,t,f,c,r,s,u,v,h,l,d){const y=l[Cl],g=l[Rl],p=l[Pl],m=d[Zs],S=d[Ha],I=d[Ua],R=d[Al],T=d[Ml],b=d[wl];let F=1/0,A=-1/0;const _=m+nl,M=m+ol,x=ho+.006;for(let w=0;w<h;w++){v[w]=0;const k=i[w],B=a[w],H=n[w];let z=(k-e[w])*y,D=(B-o[w])*g,L=(H-t[w])*y;if(D<0&&B>x){const U=f[w];let C=-D*(t0+o0*U);if(B<hi&&B>yn&&(C+=-D*14*U*((hi-B)*a0)),D*=1-(C>di?di:C),B>_){const V=B>=M?1:(B-_)*s0,Q=-D*n0*V;z+=c[w]*Q,L+=r[w]*Q}}if(p>0&&B<R&&B>ho+.004){const U=k*k+H*H;if(U>b){const C=u[w];if(C>0){let V=(B-ho)*I;V<0?V=0:V>1&&(V=1);const Q=T+S*V;if(U>Q*Q){const oe=Math.sqrt(U),se=oe-Q,le=se>.022?.022:se,$=p*C*le/(.012*oe);z-=k*$,L-=H*$}}}}e[w]=k,o[w]=B,t[w]=H;const N=k+z,E=B+D+s[w],O=H+L;i[w]=N,a[w]=E,n[w]=O,E<F&&(F=E),O>A&&(A=O)}l[_l]=F,l[Tl]=A}function Ma(i,a,n,e,o,t,f,c){const r=c[sl],s=c[al],u=c[il],v=c[ll],h=c[rl],l=c[cl],d=c[Zs],y=c[ul],g=c[fl],p=c[ml],m=c[$s],S=c[Ga],I=c[dl],R=c[hl],T=c[pl],b=c[Da],F=c[vl],A=c[Ha],_=c[Ua];for(let M=0;M<t;M++){if(f!==0&&e[M]===0)continue;let x=a[M],w=n[M];if(x>=r&&w<=Os)continue;let k=i[M],B=0;if(k<$i&&w>ji&&x<s){const H=k*Oo+w*Go;if(H>Ki&&H<kr){const z=-k*Go+w*Oo,D=z<0?-z:z;if(D<u){const L=H<us?us:H>Us?Us:H,N=H-L,E=(L-us)*Fr,O=u-zr*E;if(D<O){const U=Qi+Zi*E+Lr*E*(1-E),C=x-U,V=C>=0?h:l,Q=D>ns?D-ns:0,oe=O-ns,se=Q/oe,le=C*V,$=N*Ir,Me=se*se+le*le+$*$;if(Me<1){if(Me>1e-10){const Ee=1/Math.sqrt(Me),Xe=L+N*Ee,Be=Q>0?z<0?-(ns+Q*Ee):ns+Q*Ee:z;x=U+C*Ee,k=Xe*Oo-Be*Go,w=Xe*Go+Be*Oo}else x=U+v;B|=3}}}}}if(x<y){const H=k*k+w*w;if(H<g)if(x>=I)if(H<=m){const z=H*S,D=yn+b*z*(2-z);x<D&&(x=D,B|=1)}else{const z=Math.sqrt(H),D=z-p,L=x-I,N=D*D+L*L;if(N<T){if(N>1e-10){const E=R/Math.sqrt(N),O=p+D*E;x=I+L*E;const U=O/z;k*=U,w*=U}else x=d;B|=3}}else if(H>x0){let z=(x-ho)*_;z<0?z=0:z>1&&(z=1);const D=F+A*z;if(H<D*D){const L=D/Math.sqrt(H);k*=L,w*=L,B|=2}}else{const z=H*S,D=yn+b*z*(2-z);x<D&&(x=D,B|=1)}}if(x<ho){const H=k<0?-k:k,z=w<0?-w:w;if(H<Ni&&z<Vi){const D=k<0?-1:1,L=w<0?-1:1,N=H-Ar,E=z-_r;let O,U,C;if(N>0&&E>0){const V=Math.sqrt(N*N+E*E);O=V-cs;const Q=V>1e-7?1/V:0;U=D*N*Q,C=L*E*Q}else N>E?(O=N-cs,U=D,C=0):(O=E-cs,U=0,C=L);if(O<0)if(O<=-zn)x=ho,B|=1;else if(x>ti){const V=O+zn,Q=x-ti,oe=V*V+Q*Q;if(oe<Tr){if(oe>1e-10){const se=Math.sqrt(oe),le=(zn-se)/se,$=V*le;k+=U*$,w+=C*$,x+=Q*le}else x=ho;B|=3}}else k-=U*O,w-=C*O,B|=2}}w>Os&&(w=Os,B|=2),x<ei&&(x=ei,B|=1),B!==0&&(i[M]=k,a[M]=x,n[M]=w,o[M]|=B)}}function E0(i,a,n,e,o,t,f,c,r,s,u,v){const h=(s&1)!==0,l=(s&2)!==0,d=(s&4)!==0,y=u[El],g=u[Fl],p=v[$s],m=v[Ga],S=v[Da],I=(li+(Wr-li)*y)*(1-g*.85),R=(ci+(Vr-ci)*y)*(1-g*.72),T=(ui+(Yr-ui)*y)*(1-g*.85),b=fi+(Xr-fi)*g,F=l?0:.35*y+.65*g;let A=0;for(let _=0;_<r;_++){if(h&&f[_]===0)continue;let M=i[_];const x=a[_];let w=n[_];const k=e[_],B=o[_],H=t[_];let z=M-k;const D=x-B;let L=w-H;const N=c[_];if(N===1&&F>0&&z*z+L*L<Qr){const C=k*k+H*H<=p&&x>=yn-1e-5;if(C||x<=ho+.001){const V=1-F;if(M=k+z*V,w=H+L*V,i[_]=M,n[_]=w,C){const Q=M*M+w*w,oe=Q<p?Q*m:1,se=yn+S*oe*(2-oe);a[_]<se&&(a[_]=se)}z=M-k,L=w-H}}const E=z*z+D*D+L*L;E>A&&(A=E),N!==0?!l&&E<b?(e[_]=M,o[_]=x,t[_]=w):N===1?(e[_]=M-z*I,o[_]=x-D*Nr,t[_]=w-L*I):N===2?(e[_]=M-z*ri,o[_]=x-D*R,t[_]=w-L*ri):(e[_]=M-z*T,o[_]=x-D*qr,t[_]=w-L*T):d&&E<Kr&&(e[_]=M,o[_]=x,t[_]=w)}u[Ll]=A}function zs(i,a,n,e,o,t,f,c,r){const s=i[t]-i[o]+(i[c]-i[f]),u=a[t]-a[o]+(a[c]-a[f]),v=n[t]-n[o]+(n[c]-n[f]),h=i[f]-i[o]+(i[c]-i[t]),l=a[f]-a[o]+(a[c]-a[t]),d=n[f]-n[o]+(n[c]-n[t]),y=(l*v-d*u)*r,g=(d*s-h*v)*r,p=(h*u-l*s)*r,m=y*y+g*g+p*p,S=o*3;if(m>1e-14){const I=1/Math.sqrt(m);e[S]=y*I,e[S+1]=g*I,e[S+2]=p*I}}function F0(i,a,n,e,o,t,f,c,r,s,u){const v=u[yl],h=u[Sl],l=u[gl],d=u[bl],y=u[xl];for(let m=0;m<c;m++){const S=m*r,I=(m>0?m-1:0)*r,R=(m<s?m+1:s)*r,T=m===0?2*r:m===s?(s-2)*r:S,b=m===0||m===s;for(let F=0;F<r;F++){const A=S+F;let _,M,x;if(F===0){const E=S+1,O=S+2;_=.88*(i[E]-i[A])+.12*(i[O]-i[E]),M=.88*(a[E]-a[A])+.12*(a[O]-a[E]),x=.88*(n[E]-n[A])+.12*(n[O]-n[E])}else if(F===s){const E=S+s-1,O=S+s-2;_=.88*(i[A]-i[E])+.12*(i[E]-i[O]),M=.88*(a[A]-a[E])+.12*(a[E]-a[O]),x=.88*(n[A]-n[E])+.12*(n[E]-n[O])}else{const E=S+F-1,O=S+F+1;_=i[O]-i[E],M=a[O]-a[E],x=n[O]-n[E]}let w,k,B;if(b)if(m===0){const E=r+F,O=T+F;w=.88*(i[E]-i[A])+.12*(i[O]-i[E]),k=.88*(a[E]-a[A])+.12*(a[O]-a[E]),B=.88*(n[E]-n[A])+.12*(n[O]-n[E])}else{const E=(s-1)*r+F,O=T+F;w=.88*(i[A]-i[E])+.12*(i[E]-i[O]),k=.88*(a[A]-a[E])+.12*(a[E]-a[O]),B=.88*(n[A]-n[E])+.12*(n[E]-n[O])}else{const E=I+F,O=R+F;w=i[O]-i[E],k=a[O]-a[E],B=n[O]-n[E]}const H=k*x-B*M,z=B*_-w*x,D=w*M-k*_,L=H*H+z*z+D*D,N=A*3;if(L>1e-14){const E=1/Math.sqrt(L);e[N]=H*E,e[N+1]=z*E,e[N+2]=D*E}else e[N]=0,e[N+1]=1,e[N+2]=0}}zs(i,a,n,e,0,1,r,r+1,1),zs(i,a,n,e,s,s-1,r+s,r+s-1,-1),zs(i,a,n,e,s*r,s*r+1,(s-1)*r,(s-1)*r+1,-1),zs(i,a,n,e,s*r+s,s*r+s-1,(s-1)*r+s,(s-1)*r+s-1,1);const g=r*3;let p=0;for(let m=0;m<c;m++){const S=m*r,I=m>0&&m<s;for(let R=0;R<r;R++){const T=S+R,b=T*3,F=e[b],A=e[b+1],_=e[b+2];if(I&&R>0&&R<s){const M=b-3,x=b+3,w=b-g,k=b+g,B=w-3,H=w+3,z=k-3,D=k+3,L=(e[M]+e[x]+e[w]+e[k])*.185185185+(e[B]+e[H]+e[z]+e[D])*.064814815,N=(e[M+1]+e[x+1]+e[w+1]+e[k+1])*.185185185+(e[B+1]+e[H+1]+e[z+1]+e[D+1])*.064814815,E=(e[M+2]+e[x+2]+e[w+2]+e[k+2])*.185185185+(e[B+2]+e[H+2]+e[z+2]+e[D+2])*.064814815,O=1-(F*L+A*N+_*E);let U=0;const C=a[T];if(C>l&&A>.02){const Ke=i[T],Wt=n[T],He=Ke*Ke+Wt*Wt,rt=(C-l)*y,vo=rt>=1?1:rt*rt*(3-2*rt),ct=(A-.02)*5,yo=ct>=1?1:ct*ct*(3-2*ct);if(He>v&&He<h){const ut=(He-v)*d,ft=ut>=1?1:ut*ut*(3-2*ut),Ft=(h-He)*d,be=Ft>=1?1:Ft*Ft*(3-2*Ft);U=ft*be*vo*yo}if(Ke<$i&&Wt>ji){const ut=Ke*Oo+Wt*Go;if(ut>Ki&&ut<.165){const ft=-Ke*Go+Wt*Oo,Ft=ft<0?-ft:ft;if(Ft<.042){const be=1-Ft/.042,St=be*be*(3-2*be)*vo*yo*.92;St>U&&(U=St)}}}U>.005&&(t[p]=T,f[p]=U,p++)}const V=.09+O*.22,Q=V>.22?.22:V,oe=.36+O*1.15,se=oe>.66?.66:oe,le=Q+(se-Q)*U,$=1-le,Me=F*$+L*le,Ee=A*$+N*le,Xe=_*$+E*le,Be=Me*Me+Ee*Ee+Xe*Xe;if(Be>1e-14){const Ke=1/Math.sqrt(Be);o[b]=Me*Ke,o[b+1]=Ee*Ke,o[b+2]=Xe*Ke}else o[b]=F,o[b+1]=A,o[b+2]=_}else{const M=R>0?R-1:0,x=R<s?R+1:s,w=m>0?m-1:0,k=m<s?m+1:s,B=m===0?1:m===s?s-1:m,H=R===0?1:R===s?s-1:R,z=(B*r+H)*3;let D,L;m===0||m===s?(D=(S+M)*3,L=(S+x)*3):(D=(w*r+R)*3,L=(k*r+R)*3);const N=F*.46+(e[D]+e[L])*.15+e[z]*.24,E=A*.46+(e[D+1]+e[L+1])*.15+e[z+1]*.24,O=_*.46+(e[D+2]+e[L+2])*.15+e[z+2]*.24,U=N*N+E*E+O*O;if(U>1e-14){const C=1/Math.sqrt(U);o[b]=N*C,o[b+1]=E*C,o[b+2]=O*C}else o[b]=F,o[b+1]=A,o[b+2]=_}}}if(e.set(o),p>0){for(let m=0;m<p;m++){const S=t[m]*3,I=f[m],R=S-3,T=S+3,b=S-g,F=S+g,A=.115*I,_=1-4*A,M=e[S]*_+(e[R]+e[T]+e[b]+e[F])*A,x=e[S+1]*_+(e[R+1]+e[T+1]+e[b+1]+e[F+1])*A,w=e[S+2]*_+(e[R+2]+e[T+2]+e[b+2]+e[F+2])*A,k=M*M+x*x+w*w;if(k>1e-14){const B=1/Math.sqrt(k);o[S]=M*B,o[S+1]=x*B,o[S+2]=w*B}}for(let m=0;m<p;m++){const S=t[m]*3;e[S]=o[S],e[S+1]=o[S+1],e[S+2]=o[S+2]}for(let m=0;m<p;m++){const S=t[m]*3,I=f[m],R=S-3,T=S+3,b=S-g,F=S+g,A=.085*I,_=1-4*A,M=e[S]*_+(e[R]+e[T]+e[b]+e[F])*A,x=e[S+1]*_+(e[R+1]+e[T+1]+e[b+1]+e[F+1])*A,w=e[S+2]*_+(e[R+2]+e[T+2]+e[b+2]+e[F+2])*A,k=M*M+x*x+w*w;if(k>1e-14){const B=1/Math.sqrt(k);o[S]=M*B,o[S+1]=x*B,o[S+2]=w*B}}}for(let m=0;m<r;m++){const S=m>0?m-1:0,I=m<s?m+1:s;for(let R=0;R<2;R++){const T=R===0?0:s,b=R===0?1:s-1,F=T*r,A=(F+m)*3,_=(F+S)*3,M=(F+I)*3,x=(b*r+m)*3,w=e[A]*.62+(e[_]+e[M])*.12+e[x]*.14,k=e[A+1]*.5+(e[_+1]+e[M+1])*.14+e[x+1]*.22,B=e[A+2]*.62+(e[_+2]+e[M+2])*.12+e[x+2]*.14,H=w*w+k*k+B*B;if(H>1e-14){const z=1/Math.sqrt(H);o[A]=w*z,o[A+1]=k*z,o[A+2]=B*z}}if(m>0&&m<s)for(let R=0;R<2;R++){const T=R===0?0:s,b=R===0?1:s-1,F=(m*r+T)*3,A=(S*r+T)*3,_=(I*r+T)*3,M=(m*r+b)*3,x=e[F]*.62+(e[A]+e[_])*.12+e[M]*.14,w=e[F+1]*.5+(e[A+1]+e[_+1])*.14+e[M+1]*.22,k=e[F+2]*.62+(e[A+2]+e[_+2])*.12+e[M+2]*.14,B=x*x+w*w+k*k;if(B>1e-14){const H=1/Math.sqrt(B);o[F]=x*H,o[F+1]=w*H,o[F+2]=k*H}}}}function I0(i=g0,a=as){const n=Math.max(2,Math.min(64,Math.floor(a))),e=n+1,o=n+1,t=e*o,f=i/n,c=i*.5,r=1/c,s=f*f/(8*Yi),u=f>.0062?f-.0062:0,v=f>.0115?(f-.0115)*.38:0,h=Math.min(.0052,u*.25+v),l=Ea+s*2.2+h*.78,d=l*l,y=za+h*1.28,g=y+.001,p=Rr,m=p*p,S=l-p,I=S*S,R=1/I,T=y-p,b=y-yn,F=Pr+s,A=l-F,_=1/(T-ho),M=Br+h*.68,x=Or+h*.68,w=1/x,k=1/Gr,B=Qi+Zi+x+.003,H=B>y+.002?B:y+.002,z=(S-.028)*(S-.028),D=(l+.018)*(l+.018),L=T-.028,N=D-z,E=N>1e-9?1/(N*.24):0,O=T>L?1/(T-L):0,U=F+.0042,C=new Float64Array(w0);C[sl]=H,C[al]=B,C[il]=M,C[ll]=x,C[rl]=w,C[cl]=k,C[Zs]=y,C[ul]=g,C[M0]=l,C[fl]=d,C[ml]=S,C[$s]=I,C[Ga]=R,C[dl]=T,C[hl]=p,C[pl]=m,C[Da]=b,C[vl]=F,C[Ha]=A,C[Ua]=_,C[yl]=z,C[Sl]=D,C[gl]=L,C[bl]=E,C[xl]=O,C[Ml]=U,C[wl]=U*U,C[Al]=T+.003;const V=new Float64Array(t),Q=new Float64Array(t),oe=new Float64Array(t),se=new Float64Array(t),le=new Float64Array(t),$=new Float64Array(t),Me=new Float64Array(t),Ee=new Float64Array(t),Xe=new Float64Array(t),Be=new Float64Array(t),Ke=new Float64Array(t),Wt=new Float64Array(t),He=new Float32Array(t*3),rt=new Float32Array(t*3),vo=new Uint16Array(t),ct=new Float32Array(t),yo=new Float64Array(t),ut=new Float64Array(t),ft=new Float64Array(t),Ft=new Float64Array(t),be=new Float64Array(t),St=new Float64Array(t),Ss=new Float64Array(t),Ue=new Float64Array(t),It=new Float64Array(t),We=new Uint8Array(t),mt=2.2,Qe=1/mt,Vo=1/.45,Ne=58e-5,to=42e-5,js=n<as?(as-n)*.00115:0,So=.0144,Gn=0,Yo=1/.72,Xt=.0039,Dn=1/(c*Math.SQRT2*Math.pow(.5,Qe));for(let W=0;W<o;W++){const K=-c+W*f,ne=K*r,Y=Math.abs(ne),Z=Math.pow(Y,mt),te=Math.pow(1-.5*Z,Qe),xe=W*e,Ce=W<n-W?W:n-W,Ve=Ce===0;for(let Ye=0;Ye<e;Ye++){const j=xe+Ye,Oe=-c+Ye*f,Re=Oe*r,Pe=Math.abs(Re),bo=Math.pow(Pe,mt),ot=Math.pow(1-.5*bo,Qe);let nt=Oe*te,_t=K*ot;const xt=Pe>Y?Pe:Y,Ko=Math.hypot(nt,_t);let Qo=0;if(Ko>1e-6){let Ct=0;if(xt>.55){const pt=xt>=1?1:(xt-.55)*Vo,P=pt*pt*(3-2*pt),G=Math.atan2(_t,nt),ae=Re<-.5&&Y<.44,ie=ae?.16:1,re=-Math.cos(G*4),J=Math.cos(G*8);Ct+=js*P+(re*Ne+J*to)*P*ie,Qo=(re*.0014+J*5e-4)*P*(ae?.15:1)}if(Re<0){const pt=Re<=-1?1:-Re,P=pt*pt*(3-2*pt),G=(ne-Gn)*Yo;Ct+=So*P*Math.exp(-G*G)}if(Y>.55&&Re<-.15){const pt=Y>=1?1:(Y-.55)/.45,P=pt*pt*(3-2*pt),G=(Re+.72)/.34,ae=ne>0?1.5:.18;Ct+=Xt*ae*P*Math.exp(-G*G)}if(Ct!==0){const pt=(Ko+Ct)/Ko;nt*=pt,_t*=pt}}const io=nt*oi-_t*ni,xo=nt*ni+_t*oi,wn=Sa+io,An=ga+xo;Me[j]=wn,Ee[j]=An;const Vn=wn*Oo+An*Go,Mo=Math.abs(-wn*Go+An*Oo);let ko=1;if(Vn>.072&&Mo<.062){const Ct=Mo<=.022?0:(Mo-.022)/.04;ko=Ct*Ct*(3-2*Ct)}const Zo=Re<-.45&&Y<.65?1.22:1;Wt[j]=ko*Zo;const wo=Math.hypot(io,xo),Tt=Math.min(1,wo*Dn),$o=Math.max(0,1-Tt*Tt),Lo=$o*Math.sqrt($o);yo[j]=Lo;const Yn=Math.min(1,3.2*Tt*(1-.42*Tt));if(ut[j]=Yn,wo>1e-6){const Ct=Yn*(1-Lo)/wo;ft[j]=io*Ct,Ft[j]=xo*Ct}It[j]=Lo*.0052+Math.cos(io*r*1.15)*.0018+Math.sin(xo*r*1.35+io*4.2)*.001+Qo;const xs=io*28.5+xo*19+Tt*4.2,Ms=io*20.5-xo*31.5-Tt*3.1;be[j]=Math.cos(xs),St[j]=Math.sin(xs),Ss[j]=Math.cos(Ms),Ue[j]=Math.sin(Ms);const _n=Ye<n-Ye?Ye:n-Ye,qn=_n===0,ws=_n<Ce?_n:Ce,As=_n<=1&&Ce<=1&&(qn||Ve),_s=As?m0:qn||Ve?f0:ws===1?u0:1;Xe[j]=_s,Be[j]=_s;const Js=As?p0:qn||Ve?h0:ws===1?d0:1,Xn=Tt>.5?(Tt-.5)*2:0,Ts=Xn*Xn*(3-2*Xn),Kn=Pe*Y,ea=Kn*Kn,ta=Js+v0*Ts+y0*ea;Ke[j]=el*ta}}const Hn=2*(n+1)*n,kt=2*n*n,Po=n>=2?2*(n+1)*(n-1):0;let gt=0;if(n>=3){for(let W=0;W<o;W++)(W<2||W>n-2)&&(gt+=n-2);for(let W=0;W<e;W++)(W<2||W>n-2)&&(gt+=n-2)}const Kt=Hn+kt+Po+gt,Eo=new Uint16Array(Kt),xn=new Uint16Array(Kt),Fo=new Float64Array(Kt),go=new Float64Array(Kt),qo=new Float64Array(Kt),dt=new Float64Array(Kt);let bt=0;const Lt=(W,K,ne,Y=1)=>{Eo[bt]=W,xn[bt]=K;const Z=Me[K]-Me[W],te=Ee[K]-Ee[W];Fo[bt]=(Z*Z+te*te)*Y,go[bt]=ne;const xe=Xe[W],Ce=Xe[K],Ve=ne/(xe+Ce);qo[bt]=Ve*xe,dt[bt]=Ve*Ce,bt++};for(let W=0;W<o;W++){const K=W*e;for(let ne=0;ne<e;ne++){const Y=K+ne;ne<n&&Lt(Y,Y+1,pi),W<n&&Lt(Y,Y+e,pi)}}const Un=bt,gs=S-.008,De=.028,Io=(W,K)=>{const ne=.5*(Me[W]+Me[K])-Sa,Y=.5*(Ee[W]+Ee[K])-ga,Z=Math.hypot(ne,Y);if(Z<=gs)return 0;const te=(Z-gs)/De,xe=te>=1?1:te;return xe*xe*(3-2*xe)};for(let W=0;W<n;W++){const K=W*e;for(let ne=0;ne<n;ne++){const Y=K+ne,Z=Io(Y,Y+e+1),te=Io(Y+1,Y+e);Lt(Y,Y+e+1,ks+(vi-ks)*Z),Lt(Y+1,Y+e,ks+(vi-ks)*te)}}const Ze=Math.min(1,n/as*(n/as)),Xo=i0*(.75+.25*Ze),X=l0*Ze,oo=r0*Ze;for(let W=0;W<o;W++){const K=W*e,ne=W<n-W?W:n-W;for(let Y=0;Y<e;Y++){const Z=K+Y,te=Y<n-Y?Y:n-Y;if(Y+2<e){const xe=Io(Z,Z+2),Ce=Y+1<n-(Y+1)?Y+1:n-(Y+1),Ve=ne<=Ce?oo:X;Lt(Z,Z+2,Xo+(Ve-Xo)*xe)}if(W+2<o){const xe=Io(Z,Z+e*2),Ce=W+1<n-(W+1)?W+1:n-(W+1),Ve=te<=Ce?oo:X;Lt(Z,Z+e*2,Xo+(Ve-Xo)*xe)}}}if(n>=3){const W=c0*Ze;for(let K=0;K<o;K++){if(K>=2&&K<=n-2)continue;const ne=K*e,Z=W*(K===0||K===n?1:.72);for(let te=0;te+3<e;te++)Lt(ne+te,ne+te+3,Z,yi)}for(let K=0;K<e;K++){if(K>=2&&K<=n-2)continue;const Y=W*(K===0||K===n?1:.72);for(let Z=0;Z+3<o;Z++)Lt(Z*e+K,(Z+3)*e+K,Y,yi)}}const ce=new Float64Array(A0);ce[xa]=is,ce[Bs]=is;let no=!1,so=!1,ao=0,Ae=0,ht=!1,$e=0,Fe=!0,je=!0;const ze=(W=is)=>{const K=Number.isFinite(W)?W:is,ne=Math.max(qi+.02,K);ce.fill(0),ce[xa]=ne,ce[Bs]=ne,no=!1,so=!1,ao=0,Ae=0,ht=!1,$e=0,Fe=!0,je=!0;for(let Y=0;Y<t;Y++){const Z=Me[Y],te=Ee[Y],xe=ne+It[Y];V[Y]=Z,Q[Y]=xe,oe[Y]=te,se[Y]=Z,le[Y]=xe,$[Y]=te,Be[Y]=Xe[Y],We[Y]=0}},Qt=(o>>1)*e;let _e=Qt+(e>>1),Te=_e;for(let W=0;W<e;W++){const K=Qt+W;Math.hypot(Me[K]-Sa,Ee[K]-ga)<=b0&&(K<_e&&(_e=K),K>Te&&(Te=K))}const Mn=()=>{const W=ce[gi];ao++;const K=W<Ls;let ne=kn,Y=kn,Z=0,te=0;if(so){Ae++;const j=Ae>=mi?1:Ae/mi;if(Z=j*j*(3-2*j),ne=kn+(Hr-kn)*Z,Y=kn+(Ur-kn)*Z,Ae>ss){const Oe=(Ae-ss)/jr,Re=Oe>=1?1:Oe;te=Re*Re*(3-2*Re),ne+=(ii-ne)*te,Y+=(ii-Y)*te}}if(!K&&no){for(let j=_e;j<=Te;j++)Be[j]=Xe[j];no=!1}ce[Cl]=ne,ce[Rl]=Y,ce[El]=Z,ce[Fl]=te,ce[Pl]=so&&!K&&Z<1?S0*(1-Z):0,P0(V,Q,oe,se,le,$,yo,ft,Ft,Ke,Wt,We,t,ce,C);let xe=ce[_l],Ce=ce[Tl];if(K){no=!0;const j=W/Ls,Oe=j*j*.015,Re=ce[xa];for(let Pe=_e;Pe<=Te;Pe++){const bo=Me[Pe],ot=Re+It[Pe]-Oe,nt=Ee[Pe],_t=le[Pe]-ot,xt=_t<=0?0:_t>Si?Si:_t;Be[Pe]=0,V[Pe]=bo,Q[Pe]=ot,oe[Pe]=nt,se[Pe]=bo,le[Pe]=ot+xt,$[Pe]=nt,ot<xe&&(xe=ot),nt>Ce&&(Ce=nt)}}let Ve=!1;if(xe<Ws&&Ae<ss){let j;if(!so)j=.4;else{const Oe=Ae/ss,Re=1-Oe,Pe=Re*Re*(3-2*Re);j=(.4+.6*(Ae<12?Ae/12:1))*Pe*Math.exp(-Oe*1.55)}j>1e-4&&(Ve=!0,ce[Il]=j,ce[kl]=ao*dn,R0(V,Q,oe,Be,ut,ft,Ft,be,St,Ss,Ue,t,K?1:0,ce,C))}const Ye=xe<H||Ce>Os;if(Ye&&(so=!0),K)for(let j=0;j<Is;j++){const Oe=j===0||j===3?Kt:Un,Re=(j&1)===1;C0(V,Q,oe,Be,Eo,xn,Fo,go,Oe,Re),Ye&&(Re||j===Is-1)&&Ma(V,Q,oe,Be,We,t,1,C)}else for(let j=0;j<Is;j++){const Oe=j===0||j===3?Kt:Un;(j&1)===0?(_0(V,Q,oe,Eo,xn,Fo,qo,dt,Oe),Ye&&j===Is-1&&Ma(V,Q,oe,Be,We,t,0,C)):(T0(V,Q,oe,Eo,xn,Fo,qo,dt,Oe),Ye&&Ma(V,Q,oe,Be,We,t,0,C))}if(Ye){const j=!Ve&&Ae>=ss,Oe=(K?1:0)|(Ve?2:0)|(j?4:0);E0(V,Q,oe,se,le,$,Be,We,t,Oe,ce,C),!K&&j&&te>=1&&ce[Ll]<Zr?($e++,$e>=$r&&(se.set(V),le.set(Q),$.set(oe),ce[ba]=0,ht=!0)):$e=0}Fe=!0,je=!0},At=(W,K)=>{if(!Number.isFinite(W)||W<=0||!Number.isFinite(K)||K<=1e-4)return;const ne=K>1?1:K;if(ht){if(ne>=Ls)return;ht=!1,$e=0}const Y=W>si?si:W;let Z=ce[ba]+Y;ce[gi]=ne;let te=0;for(;Z+1e-9>=dn&&te<ai;){if(ht&&ne>=Ls){Z=0;break}Mn(),Z-=dn,Z<1e-9&&(Z=0),te++}te===ai&&Z>dn&&(Z=dn),ce[ba]=Z},bs=(o>>1)*e+(e>>1),Wn=()=>{if(!je)return ce[Bs];let W=1/0;for(let ne=0;ne<t;ne++){const Y=V[ne],Z=oe[ne];if(Y*Y+Z*Z<Er){const te=Q[ne];te<W&&(W=te)}}const K=W===1/0?Q[bs]:W;return ce[Bs]=K,je=!1,K},Nn=W=>{const K=W.attributes.position;if(!K)return;const ne=K.array,Y=t<K.count?t:K.count;for(let te=0;te<Y;te++){const xe=te*3;ne[xe]=V[te],ne[xe+1]=Q[te],ne[xe+2]=oe[te]}K.needsUpdate=!0;const Z=W.attributes.normal;if(Z&&Z.count>=t){Fe&&(F0(V,Q,oe,He,rt,vo,ct,o,e,n,C),Fe=!1);const te=Z.array;if(Z.count===t)te.set(rt);else{const xe=t*3;for(let Ce=0;Ce<xe;Ce++)te[Ce]=rt[Ce]}Z.needsUpdate=!0}else W.computeVertexNormals()};return ze(is),{resetOverhead:ze,step:At,writeToGeometry:Nn,getCenterHeight:Wn}}const Bl=.46,Gs=.4,Ds=.36,bi=.0015,Wa=.0025,xi=.0046,Ns=Gs-Wa*2,fs=Ds-Wa*2,Mi=.0044,Fa=.12,Bn=.005,Jt=Bn,k0=.1115,L0=.118,lt=Jt+.068,To=Jt+.018,hn=To-.0015,pn=.155,wa=.086,Vs=-2.48,Ys=5,Na=4,zl=14,Ol=24,Va=zl*Ol*6,B0=.92,wi=.58,hs=2.399963229728653,ps=.6180339887498949,ls=36,Gl=14,cn=20,Dl=10,un=17,Hl=10,fn=21,Ul=10,mn=18,Wl=10,fo=2.65,Ge=4.5,Ln=.266,Ai=.0018,z0=.22,_i=1/150,rn=200,uo=45,Aa=6.5,_a=4,Ta=9.5,O0=10,G0=4,qt=16,D0=.024,H0=.002,U0=.04,Ti=.0025,wt=.02,Ca=.55,W0=1.06,N0=.66,V0=.052,ms=.16,Ia=1-ms,Ya=.86;function Ra(i){const a=q.clamp(i,0,1);if(a<=wt)return 0;const n=(a-wt)/(1-wt);return ms*n+Ia*n*n}function Y0(i){const a=q.clamp(i,0,1);if(a<=0)return 0;const n=(-ms+Math.sqrt(ms*ms+4*Ia*a))/(2*Ia);return wt+n*(1-wt)}const q0=`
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
  float t = uTime * ${Ya.toFixed(2)} * motionScale;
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
  float naturalTop = ${(pn*1.14).toFixed(4)} * heightScale;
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
`,X0=`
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
  float t = uTime * ${Ya.toFixed(2)} * motionScale;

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
`,K0=`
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
`,Q0=`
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
`,Nl=`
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
`,Vl=`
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
`,qs=`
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
`,Xs=`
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
`,vs=`
uniform float uNormalLift;

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  vUv = uv;
  vLocalPos = position;
  vec3 lifted = uNormalLift > 0.0 ? (position + normal * uNormalLift) : position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(lifted, 1.0);
}
`,ys=`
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
`,ka=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,La=`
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

  float t = uTime * ${Ya.toFixed(2)} * mix(1.0, 0.18, uReducedMotion);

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
`;function No(i){let a=i>>>0;return()=>(a=a*1664525+1013904223>>>0,a/4294967296)}let Ks=null;function Z0(i,a){const n=new Float32Array(i*i);for(let e=0;e<i;e++)for(let o=0;o<i;o++){let t=o*374761393+e*668265263+a*1442695041|0;t=Math.imul(t^t>>>13,1274126177),n[e*i+o]=((t^t>>>16)>>>0)/4294967295}return n}function Ie(i,a,n,e,o,t){const f=Z0(n,e),c=new Int32Array(a),r=new Int32Array(a),s=new Float32Array(a),u=n/a;for(let v=0;v<a;v++){const h=v*u,l=Math.floor(h),d=h-l;c[v]=l%n,r[v]=(l+1)%n,s[v]=d*d*d*(d*(d*6-15)+10)}for(let v=0;v<a;v++){const h=c[v]*n,l=r[v]*n,d=s[v],y=v*a;for(let g=0;g<a;g++){const p=c[g],m=r[g],S=s[g],I=f[h+p],R=f[h+m],T=f[l+p],b=f[l+m],F=I+(R-I)*S,A=T+(b-T)*S;let _=F+(A-F)*d;t&&(_=1-Math.abs(_*2-1)),i[y+g]+=_*o}}}function Yl(i,a){const n=new Sn(i,a,a,gn,bn);return n.wrapS=Co,n.wrapT=Co,n.magFilter=Ut,n.minFilter=Ut,n.generateMipmaps=!1,n.colorSpace=Ba,n.needsUpdate=!0,n}function $0(){let a=Ks;if(!a){a=new Uint8Array(16384*4);const n=16384,e=new Float32Array(n),o=new Float32Array(n),t=new Float32Array(n),f=new Float32Array(n);Ie(e,128,4,11,.56,!1),Ie(e,128,8,30,.29,!1),Ie(e,128,16,54,.15,!1),Ie(o,128,3,97,.56,!1),Ie(o,128,6,116,.29,!1),Ie(o,128,12,140,.15,!1),Ie(t,128,8,211,.56,!1),Ie(t,128,16,230,.29,!1),Ie(t,128,32,254,.15,!1),Ie(f,128,6,331,.54,!0),Ie(f,128,12,419,.3,!0),Ie(f,128,24,547,.16,!0);for(let c=0;c<n;c++){const r=c*4;a[r]=Math.min(255,Math.max(0,Math.round(e[c]*255))),a[r+1]=Math.min(255,Math.max(0,Math.round(o[c]*255))),a[r+2]=Math.min(255,Math.max(0,Math.round(t[c]*255))),a[r+3]=Math.min(255,Math.max(0,Math.round(f[c]*255)))}Ks=a}return Yl(a,128)}async function j0(i){let n=Ks;if(!n){n=new Uint8Array(16384*4);const e=16384,o=new Float32Array(e),t=new Float32Array(e),f=new Float32Array(e),c=new Float32Array(e);Ie(o,128,4,11,.56,!1),Ie(o,128,8,30,.29,!1),Ie(o,128,16,54,.15,!1),await i(),Ie(t,128,3,97,.56,!1),Ie(t,128,6,116,.29,!1),Ie(t,128,12,140,.15,!1),await i(),Ie(f,128,8,211,.56,!1),Ie(f,128,16,230,.29,!1),Ie(f,128,32,254,.15,!1),await i(),Ie(c,128,6,331,.54,!0),Ie(c,128,12,419,.3,!0),Ie(c,128,24,547,.16,!0),await i();for(let r=0;r<e;r++){const s=r*4;n[s]=Math.min(255,Math.max(0,Math.round(o[r]*255))),n[s+1]=Math.min(255,Math.max(0,Math.round(t[r]*255))),n[s+2]=Math.min(255,Math.max(0,Math.round(f[r]*255))),n[s+3]=Math.min(255,Math.max(0,Math.round(c[r]*255)))}Ks=n}return Yl(n,128)}function J0(i){const a=Math.max(Na,Math.min(Ys,i)),n=zl,e=Ol,o=.168,t=pn,f=(n+1)*(e+1),c=Va,r=new Float32Array(a*f*3),s=new Float32Array(a*f*3),u=new Float32Array(a*f*2),v=new Float32Array(a*f),h=new Uint32Array(a*c),l=[.06,.85,1.63,2.42,.45,1.24,2.03],d=[1.4,14.3,29.2,44.5,7.9,21.7,36.8],y=[1.04,.98,.96,.93,.92,.88,.85],g=[1.06,1.01,.97,.94,.9,.86,.83],p=[[.002,-.002],[-.008,.006],[.007,.008],[-.006,-.008],[.009,-.006],[.008,.004],[-.005,.009]],m=[.016,.015,.017,.015,-.018,-.016,-.014],S=[.014,.015,.016,.012,-.017,-.013,-.014],I=[.42,.36,.5,.45,-.48,-.44,-.38],R=[.014,.015,.011,.013,-.012,-.013,-.015];for(let b=0;b<a;b++){const F=l[b],A=b*f,_=b*c,M=o*y[b],x=t*g[b],[w,k]=p[b],B=m[b],H=S[b],z=I[b],D=R[b];for(let N=0;N<=e;N++){const E=N/e,O=1-.24*E*E,U=Math.pow(E,1.75)*H,C=F+E*z,V=Math.cos(C),Q=Math.sin(C);for(let oe=0;oe<=n;oe++){const se=oe/n,le=se-.5,$=A+N*(n+1)+oe,Me=le*M*O+U*(b%2===0?.65:-.55),Ee=E*x,Be=(.25-le*le)*4*D*(.45+.55*Math.sin(E*Math.PI))+Math.sin(E*Math.PI*1.15+b*.64)*Math.cos(le*Math.PI)*B+U,Ke=Me*V+Be*Q+w,Wt=-Me*Q+Be*V+k;r[$*3]=Ke,r[$*3+1]=Ee,r[$*3+2]=Wt;const He=-le*(D*6.5)/Math.max(M,.04),rt=Math.hypot(He,1)||1,vo=-He/rt,ct=1/rt;s[$*3]=vo*V+ct*Q,s[$*3+1]=0,s[$*3+2]=-vo*Q+ct*V,u[$*2]=se,u[$*2+1]=E,v[$]=d[b]}}let L=_;for(let N=0;N<e;N++)for(let E=0;E<n;E++){const O=A+N*(n+1)+E,U=O+1,C=O+(n+1),V=C+1;h[L++]=O,h[L++]=U,h[L++]=V,h[L++]=O,h[L++]=V,h[L++]=C}}const T=new eo;return T.setAttribute("position",new Le(r,3)),T.setAttribute("normal",new Le(s,3)),T.setAttribute("uv",new Le(u,2)),T.setAttribute("aSeed",new Le(v,1)),T.setIndex(new Le(h,1)),T}function ec(){const i=[new ee(.001,0),new ee(.086,0),new ee(.091,.0022),new ee(.0955,.008),new ee(.1,.0185),new ee(.104,.0335),new ee(.1076,.0495),new ee(.1098,.0618),new ee(.1116,.0656),new ee(.1122,.0672),new ee(.1112,.068),new ee(.1098,.0674),new ee(.1086,.0654),new ee(.1074,.0595)];return new Qs(i,64)}function tc(){const i=[new ee(.1074,.0595),new ee(.1038,.045),new ee(.0982,.0285),new ee(.092,.017),new ee(.086,.0135),new ee(.001,.0135)];return new Qs(i,64)}function oc(){const e=[-1,-.92,-.72,-.4,0,.4,.72,.92,1,.88,.55,0,-.55,-.88],o=[.15,.62,.52,-.1,-.26,-.1,.52,.62,.15,-.55,-.88,-1,-.88,-.55],t=19,f=15,c=new Float32Array(t*f*3),r=new Float32Array(t*f*2),s=[];for(let v=0;v<=18;v++){const h=v/18,l=h*.126,d=.0094+.0018*Math.sin(h*Math.PI*.92)+(1-h)*(1-h)*.0022,y=.0038+(1-h)*.0011,g=Math.sin(h*Math.PI*.55)*.0022;for(let p=0;p<=14;p++){const m=p%14,S=v*f+p;c[S*3]=l,c[S*3+1]=o[m]*y+g,c[S*3+2]=e[m]*d,r[S*2]=h*2,r[S*2+1]=p/14}}for(let v=0;v<18;v++)for(let h=0;h<14;h++){const l=v*f+h,d=(v+1)*f+h,y=(v+1)*f+(h+1),g=v*f+(h+1);s.push(l,g,d,d,g,y)}const u=new eo;return u.setAttribute("position",new Le(c,3)),u.setAttribute("uv",new Le(r,2)),u.setIndex(s),u.computeVertexNormals(),u}function nc(){const i=[],f=d=>.1076+(d-.0495)/.0123*.0022,c=[],r=[];for(let d=0;d<2;d++)for(let y=0;y<=4;y++){const g=y/4,p=.0475+g*(.0565-.0475),m=f(p)+4e-4;for(let S=0;S<=14;S++){const I=S/14,R=-.145+I*.145*2,T=Math.sin(I*Math.PI)*Math.sin(g*Math.PI),b=d===0?0:.0011+.0017*Math.pow(Math.max(0,T),.55),F=m+b;c.push(Math.cos(R)*F,p,Math.sin(R)*F)}}for(let d=0;d<4;d++)for(let y=0;y<14;y++){const g=75+d*15+y,p=g+1,m=g+15,S=m+1;r.push(g,m,p,p,m,S);const I=d*15+y,R=I+1,T=I+15,b=T+1;r.push(I,R,T,R,b,T)}const v=new eo;v.setAttribute("position",new xr(c,3)),v.setIndex(r),v.computeVertexNormals(),i.push(v);for(const d of[-1,1]){const y=new Mr([new mo(.1086,.0518,d*.0118),new mo(.1126,.0532,d*.0094),new mo(.1174,.0548,d*.0048),new mo(.122,.0564,d*.0022)]),g=new wr(y,12,.0034,10,!1),p=g.attributes.position;for(let m=0;m<p.count;m++){const S=p.getY(m),I=p.getX(m),R=.0518+Math.min(1,Math.max(0,(I-.1086)/.0134))*.0036;p.setY(m,R+(S-R)*.72)}p.needsUpdate=!0,g.computeVertexNormals(),i.push(g)}const h=i.map(d=>{const y=d.index?d.toNonIndexed():d;return y.attributes.uv&&y.deleteAttribute("uv"),y.attributes.normal||y.computeVertexNormals(),y!==d&&d.dispose(),y}),l=Wi(h,!1);for(const d of h)d.dispose();return l??new eo}function sc(){const i=[new ee(.001,.0016),new ee(.037,.0016),new ee(.039,0),new ee(.042,0),new ee(.044,.0022),new ee(.056,.0058),new ee(.0665,.0112),new ee(.0685,.0132),new ee(.0672,.0146),new ee(.0642,.014),new ee(.053,.0082),new ee(.042,.0046),new ee(.035,.0038),new ee(.001,.0036)];return new Qs(i,48)}let Ci=null,Ri=null,Pi=null,Ei=null,Fi=null,Ii=null,ki=null,Li=null,Bi=null,zi=null,Oi=null,Gi=null;function ql(){let a=Fi;if(!a){a=new Uint8Array(4096*4);for(let e=0;e<64;e++){const o=((e+.5)/64-.5)*2;for(let t=0;t<64;t++){const f=((t+.5)/64-.5)*2,c=Math.hypot(f,o);let r=0;if(c<=1){const u=(1-q.smoothstep(c,.68,.86))*.62,v=(c-.76)/.082,h=Math.max(0,c-.74)/.18,l=Math.exp(-v*v)*.78,d=Math.exp(-h*h)*.34,y=1-q.smoothstep(c,.84,1);r=q.clamp((u+l+d)*y,0,.86)}const s=(e*64+t)*4;a[s]=1,a[s+1]=2,a[s+2]=3,a[s+3]=Math.round(r*255)}}Fi=a}const n=new Sn(a,64,64,gn,bn);return n.colorSpace=po,n.magFilter=Ut,n.minFilter=Ut,n.generateMipmaps=!1,n.needsUpdate=!0,n}function Xl(){let a=Ii;if(!a){a=new Uint8Array(4096*4);for(let e=0;e<64;e++){const o=((e+.5)/64-.5)*2;for(let t=0;t<64;t++){const f=((t+.5)/64-.5)*2,c=Math.hypot(f,o);let r=0;if(c<=1){const u=Math.exp(-c*c*6.8)*.72,v=Math.exp(-c*c*2.6)*.42,h=1-q.smoothstep(c,.62,1);r=q.clamp((u+v)*h*.34,0,1)}const s=(e*64+t)*4;a[s]=10,a[s+1]=25,a[s+2]=47,a[s+3]=Math.round(r*255)}}Ii=a}const n=new Sn(a,64,64,gn,bn);return n.colorSpace=po,n.magFilter=Ut,n.minFilter=Ut,n.generateMipmaps=!1,n.needsUpdate=!0,n}function ac(){const i=[new ee(.1045,.015),new ee(.1088,.025),new ee(.114,.034),new ee(.1205,.041),new ee(.1275,.046)];return new Qs(i,48)}function ic(){const c=new Float32Array(693),r=new Float32Array(693),s=new Float32Array(462),u=new Uint16Array(3*360),v=[.24,.24+Math.PI/3,.24+2*Math.PI/3];for(let l=0;l<3;l++){const d=Math.cos(v[l]),y=Math.sin(v[l]),g=l*77;for(let m=0;m<=10;m++){const S=m/10,I=1+.22*S;for(let R=0;R<=6;R++){const T=R/6,b=T-.5,F=b*.172*I,A=S*.21,_=(.25-b*b)*.034,M=g+m*7+R;c[M*3]=F*d+_*y,c[M*3+1]=A,c[M*3+2]=-F*y+_*d,r[M*3]=y,r[M*3+1]=0,r[M*3+2]=d,s[M*2]=T,s[M*2+1]=S}}let p=l*360;for(let m=0;m<10;m++)for(let S=0;S<6;S++){const I=g+m*7+S,R=I+1,T=I+7,b=T+1;u[p++]=I,u[p++]=R,u[p++]=b,u[p++]=I,u[p++]=b,u[p++]=T}}const h=new eo;return h.setAttribute("position",new Le(c,3)),h.setAttribute("normal",new Le(r,3)),h.setAttribute("uv",new Le(s,2)),h.setIndex(new Le(u,1)),h}function lc(){const c=new Float32Array(525),r=new Float32Array(525),s=new Float32Array(350),u=new Uint16Array(864);for(let l=0;l<=6;l++){const d=l/6,y=.126+(.156-.126)*Math.pow(d,.85),g=d*.155;for(let p=0;p<=24;p++){const m=p/24,S=m*Math.PI*2,I=Math.cos(S),R=Math.sin(S),T=y+Math.cos(S*4+Math.PI*.25)*.0065*(1-d*.72),b=l*25+p;c[b*3]=I*T,c[b*3+1]=g,c[b*3+2]=R*T,r[b*3]=I,r[b*3+1]=0,r[b*3+2]=R,s[b*2]=m,s[b*2+1]=d}}let v=0;for(let l=0;l<6;l++)for(let d=0;d<24;d++){const y=l*25+d,g=y+1,p=y+25,m=p+1;u[v++]=y,u[v++]=p,u[v++]=g,u[v++]=g,u[v++]=p,u[v++]=m}const h=new eo;return h.setAttribute("position",new Le(c,3)),h.setAttribute("normal",new Le(r,3)),h.setAttribute("uv",new Le(s,2)),h.setIndex(new Le(u,1)),h}function Kl(){if(typeof document>"u")return null;let i=Ci;if(!i){i=document.createElement("canvas"),i.width=128,i.height=128;const e=i.getContext("2d");if(!e)return null;e.fillStyle="#dce3ec",e.fillRect(0,0,128,128);const o=No(733199);for(let t=0;t<128;t++){const f=208+Math.floor(o()*24);e.fillStyle=`rgb(${f}, ${f+5}, ${f+11})`,e.fillRect(0,t,128,1)}for(let t=0;t<160;t++){const f=o()*128,c=o()*128,r=12+o()*52,s=o()>.45;e.fillStyle=s?"rgba(255, 255, 255, 0.20)":"rgba(148, 160, 176, 0.16)",e.fillRect(c,f,r,1)}Ci=i}const a=new On(i);return a.colorSpace=po,a.wrapS=Co,a.wrapT=Co,a.repeat.set(3,2),a.needsUpdate=!0,a}function Ql(i){const e=new Uint8Array(512);for(let o=0;o<64;o++){const t=o/63;let f=i[0],c=i[i.length-1];for(let l=0;l<i.length-1;l++)if(t>=i[l][0]&&t<=i[l+1][0]){f=i[l],c=i[l+1];break}const r=Math.max(1e-5,c[0]-f[0]),s=(t-f[0])/r,u=Math.round(f[1]+(c[1]-f[1])*s),v=Math.round(f[2]+(c[2]-f[2])*s),h=Math.round(f[3]+(c[3]-f[3])*s);for(let l=0;l<2;l++){const d=(o*2+l)*4;e[d]=u,e[d+1]=v,e[d+2]=h,e[d+3]=255}}return e}function Zl(){let n=Ri;n||(n=Ql([[0,96,42,8],[.14,18,8,2],[.32,24,10,2],[.54,112,50,10],[.78,236,134,28],[1,255,194,76]]),Ri=n);const e=new Sn(n,2,64,gn,bn);return e.colorSpace=po,e.wrapS=Ro,e.wrapT=Ro,e.magFilter=Ut,e.minFilter=Ut,e.generateMipmaps=!1,e.needsUpdate=!0,e}function $l(){let n=Pi;n||(n=Ql([[0,0,0,0],[.5,0,0,0],[.6,44,18,3],[.72,136,56,12],[.84,212,92,20],[.94,248,126,30],[1,168,72,16]]),Pi=n);const e=new Sn(n,2,64,gn,bn);return e.colorSpace=po,e.wrapS=Ro,e.wrapT=Ro,e.magFilter=Ut,e.minFilter=Ut,e.generateMipmaps=!1,e.needsUpdate=!0,e}function jl(){if(typeof document>"u")return null;let i=zi;if(!i){i=document.createElement("canvas"),i.width=128,i.height=128;const e=i.getContext("2d");if(!e)return null;const o=e.createLinearGradient(0,128,0,0);o.addColorStop(0,"#d8cbb8"),o.addColorStop(.22,"#d8cbb8"),o.addColorStop(.26,"#d94e0a"),o.addColorStop(.54,"#ea580c"),o.addColorStop(.64,"#f97316"),o.addColorStop(.76,"#e8540b"),o.addColorStop(1,"#dc4c08"),e.fillStyle=o,e.fillRect(0,0,128,128);const t=No(842107);for(let f=0;f<90;f++){const c=t()*128*.72;e.fillStyle=t()>.5?"rgba(255, 190, 128, 0.08)":"rgba(124, 32, 4, 0.08)",e.fillRect(0,c,128,1.2)}zi=i}const a=new On(i);return a.colorSpace=po,a.wrapS=Co,a.wrapT=Ro,a.needsUpdate=!0,a}function Jl(){let a=Ei;if(!a){a=new Uint8Array(16384*4);const e=No(551923),o=new Float32Array(128);for(let t=0;t<128;t++)o[t]=(e()-.5)*.75+Math.sin(t*1.15)*.25;for(let t=0;t<128;t++){const f=(t-1+128)%128,c=(t+1)%128,r=(o[c]-o[f])*.55;for(let s=0;s<128;s++){const v=Math.sin(s*.42+t*1.37)*.06,h=r,l=Math.sqrt(Math.max(.01,1-v*v-h*h)),d=(t*128+s)*4;a[d]=Math.round((v*.5+.5)*255),a[d+1]=Math.round((h*.5+.5)*255),a[d+2]=Math.round((l*.5+.5)*255),a[d+3]=255}}Ei=a}const n=new Sn(a,128,128,gn,bn);return n.wrapS=Co,n.wrapT=Co,n.repeat.set(4,2),n.generateMipmaps=!0,n.magFilter=Ut,n.minFilter=br,n.anisotropy=8,n.colorSpace=Ba,n.needsUpdate=!0,n}function er(){if(typeof document>"u")return null;let i=ki;if(!i){i=document.createElement("canvas"),i.width=512,i.height=512;const e=i.getContext("2d");if(!e)return null;e.clearRect(0,0,512,512);const o=512*.5,t=512*.5,f=512/Ns,c=512/fs,r=Fa*f,s=Fa*c;e.strokeStyle="rgba(236, 242, 250, 0.74)",e.lineWidth=2.2;const u=.072;for(let p=0;p<4;p++){const m=p*Math.PI/2+u,S=(p+1)*Math.PI/2-u;e.beginPath(),e.ellipse(o,t,r,s,0,m,S),e.stroke()}e.save(),e.strokeStyle="rgba(220, 230, 244, 0.42)",e.lineWidth=1.4,e.setLineDash([6,8]),e.beginPath(),e.ellipse(o,t,r*.72,s*.72,0,0,Math.PI*2),e.stroke(),e.restore(),e.strokeStyle="rgba(242, 247, 254, 0.84)",e.lineWidth=2.1;const v=.88,h=1.09;e.beginPath(),e.moveTo(o-r*h,t),e.lineTo(o-r*v,t),e.moveTo(o+r*v,t),e.lineTo(o+r*h,t),e.moveTo(o,t-s*h),e.lineTo(o,t-s*v),e.moveTo(o,t+s*v),e.lineTo(o,t+s*h),e.moveTo(o-10,t),e.lineTo(o+10,t),e.moveTo(o,t-10),e.lineTo(o,t+10),e.stroke(),e.strokeStyle="rgba(212, 222, 236, 0.30)",e.lineWidth=1.4;const l=26,d=26,y=14,g=[[l,d,1,1],[512-l,d,-1,1],[l,512-d-32,1,-1],[512-l,512-d-32,-1,-1]];for(const[p,m,S,I]of g)e.beginPath(),e.moveTo(p+S*y,m),e.lineTo(p,m),e.lineTo(p,m+I*y),e.stroke();ki=i}const a=new On(i);return a.colorSpace=po,a.anisotropy=8,a.needsUpdate=!0,a}function tr(){if(typeof document>"u")return null;let i=Li;if(!i){i=document.createElement("canvas"),i.width=512,i.height=256;const t=i.getContext("2d");if(!t)return null;t.clearRect(0,0,512,256);const f=(c,r)=>{t.strokeStyle="rgba(220, 230, 242, 0.28)",t.lineWidth=1.8,t.beginPath(),t.moveTo(28,c+16),t.lineTo(484,c+16),t.stroke();const s=c+72,u=r?"rgba(226, 232, 240, 0.72)":"#ffffff",v=r?"rgba(226, 232, 240, 0.16)":"rgba(255, 255, 255, 0.24)",h=I=>{t.save(),t.lineCap="round",t.strokeStyle=v,t.lineWidth=8,I(),t.stroke(),t.strokeStyle=u,t.lineWidth=4.6,I(),t.stroke(),t.restore()},l=88;h(()=>{t.beginPath(),t.arc(l,s+2,17,-Math.PI*.28,Math.PI*1.28),t.moveTo(l,s-18),t.lineTo(l,s-1)}),t.strokeStyle="rgba(226, 232, 240, 0.34)",t.lineWidth=1.8,t.beginPath(),t.moveTo(152,s-16),t.lineTo(152,s+18),t.stroke();const d=212;h(()=>{t.beginPath(),t.moveTo(d-14,s+1),t.lineTo(d+14,s+1)});const y=306,g=r?"H":"9",p=r?"#ff9e1a":"#ff2614",m=r?"rgba(255, 158, 26, 0.30)":"rgba(255, 38, 20, 0.32)";t.save(),t.font='800 64px "Consolas", "SF Mono", "Inter", monospace',t.textAlign="center",t.textBaseline="middle",t.lineWidth=8,t.strokeStyle=m,t.strokeText(g,y,s+2),t.fillStyle=p,t.fillText(g,y,s+2),t.fillStyle=m,t.fillRect(y-19,s+32,38,8),t.fillStyle=p,t.fillRect(y-17,s+34,34,4),t.restore();const S=402;h(()=>{t.beginPath(),t.moveTo(S-14,s+1),t.lineTo(S+14,s+1),t.moveTo(S,s-13),t.lineTo(S,s+15)})};f(0,!1),f(128,!0),Li=i}const a=new On(i);return a.colorSpace=po,a.wrapS=Ro,a.wrapT=Ro,a.repeat.set(1,.5),a.offset.set(0,.5),a.anisotropy=8,a.needsUpdate=!0,a}function or(){if(typeof document>"u")return null;let i=Bi;if(!i){i=document.createElement("canvas"),i.width=128,i.height=128;const o=i.getContext("2d");if(!o)return null;o.clearRect(0,0,128,128);const t=o.createRadialGradient(64,64,0,64,64,64);t.addColorStop(0,"rgba(255, 210, 110, 0.44)"),t.addColorStop(.24,"rgba(255, 138, 32, 0.28)"),t.addColorStop(.54,"rgba(236, 76, 12, 0.11)"),t.addColorStop(.8,"rgba(186, 40, 4, 0.025)"),t.addColorStop(1,"rgba(160, 28, 0, 0.0)"),o.fillStyle=t,o.fillRect(0,0,128,128),o.globalCompositeOperation="lighter";const f=o.createRadialGradient(64,64*1.04,0,64,64*1.04,64*.62);f.addColorStop(0,"rgba(255, 238, 178, 0.58)"),f.addColorStop(.32,"rgba(255, 166, 48, 0.30)"),f.addColorStop(.68,"rgba(255, 92, 14, 0.07)"),f.addColorStop(1,"rgba(255, 60, 8, 0.0)"),o.fillStyle=f,o.fillRect(0,0,128,128);const c=o.createRadialGradient(64,64*1.08,0,64,64*1.08,64*.3);c.addColorStop(0,"rgba(255, 250, 224, 0.68)"),c.addColorStop(.45,"rgba(255, 206, 92, 0.24)"),c.addColorStop(1,"rgba(255, 140, 24, 0.0)"),o.fillStyle=c,o.fillRect(0,0,128,128),Bi=i}const a=new On(i);return a.colorSpace=po,a.needsUpdate=!0,a}function nr(){if(typeof document>"u")return null;let i=Oi;if(!i){i=document.createElement("canvas"),i.width=128,i.height=64;const o=i.getContext("2d");if(!o)return null;o.fillStyle="#c41b1e",o.fillRect(0,0,128,64);const t=3;for(let u=0;u<128;u+=t)o.fillStyle="rgba(86, 8, 12, 0.44)",o.fillRect(u,0,1.2,64),o.fillStyle="rgba(248, 86, 82, 0.24)",o.fillRect(u+1.2,0,1.1,64);o.fillStyle="rgba(74, 8, 10, 0.14)";for(let u=4;u<60;u+=3)o.fillRect(0,u,128,.8);o.fillStyle="rgba(88, 10, 12, 0.56)",o.fillRect(0,0,128,4),o.fillRect(0,60,128,4),o.fillStyle="rgba(255, 198, 198, 0.18)",o.fillRect(0,4,128,1),o.fillRect(0,59,128,1);const f=6,c=9,r=23,s=46;o.save(),o.strokeStyle="rgba(92, 10, 14, 0.65)",o.lineWidth=1.6,o.setLineDash([2.5,2]),o.strokeRect(f+.5,c+.5,r,s),o.strokeStyle="rgba(255, 224, 226, 0.34)",o.lineWidth=1.1,o.strokeRect(f,c,r,s),o.beginPath(),o.moveTo(f+2,c+2),o.lineTo(f+r-2,c+s-2),o.moveTo(f+r-2,c+2),o.lineTo(f+2,c+s-2),o.stroke(),o.restore(),o.save(),o.strokeStyle="rgba(86, 10, 12, 0.50)",o.lineWidth=1.4,o.setLineDash([3,2]),o.beginPath(),o.moveTo(121,6),o.lineTo(121,58),o.stroke(),o.restore(),Oi=i}const a=new On(i);return a.colorSpace=po,a.anisotropy=8,a.needsUpdate=!0,a}function sr(){let n=Gi;if(!n){n=new Uint8Array(4096*4);const o=3;for(let t=0;t<32;t++){const f=Math.cos(t/3*Math.PI*2)*.14;for(let c=0;c<128;c++){const r=c%o/o*Math.PI*2,s=-Math.cos(r)*.72,u=f,v=Math.sqrt(Math.max(.08,1-s*s-u*u)),h=(t*128+c)*4;n[h]=Math.round((s*.5+.5)*255),n[h+1]=Math.round((u*.5+.5)*255),n[h+2]=Math.round((v*.5+.5)*255),n[h+3]=255}}Gi=n}const e=new Sn(n,128,32,gn,bn);return e.wrapS=Ro,e.wrapT=Ro,e.magFilter=Ut,e.minFilter=Ut,e.colorSpace=Ba,e.needsUpdate=!0,e}function rc(i){const a=i+1,n=a*8+4,e=new Float32Array(n*3),o=new Float32Array(n*2),t=[];for(let r=0;r<a;r++){const s=r/i;o[r*2]=s,o[r*2+1]=1,o[(a+r)*2]=s,o[(a+r)*2+1]=0,o[(2*a+r)*2]=s,o[(2*a+r)*2+1]=1,o[(3*a+r)*2]=s,o[(3*a+r)*2+1]=0,o[(4*a+r)*2]=s,o[(4*a+r)*2+1]=.04,o[(5*a+r)*2]=s,o[(5*a+r)*2+1]=0,o[(6*a+r)*2]=s,o[(6*a+r)*2+1]=.96,o[(7*a+r)*2]=s,o[(7*a+r)*2+1]=1}const f=a*8;o[f*2]=1,o[f*2+1]=1,o[(f+1)*2]=1,o[(f+1)*2+1]=0,o[(f+2)*2]=1,o[(f+2)*2+1]=0,o[(f+3)*2]=1,o[(f+3)*2+1]=1;for(let r=0;r<i;r++){const s=r,u=a+r;t.push(s,u,s+1,u,u+1,s+1);const v=2*a+r,h=3*a+r;t.push(v,v+1,h,h,v+1,h+1);const l=4*a+r,d=5*a+r;t.push(l,l+1,d,d,l+1,d+1);const y=6*a+r,g=7*a+r;t.push(y,g,y+1,g,g+1,y+1)}t.push(f,f+1,f+2,f,f+2,f+3);const c=new eo;return c.setAttribute("position",new Le(e,3)),c.setAttribute("uv",new Le(o,2)),c.setIndex(t),c}function cc(i,a){const n=i+1,e=n*n,o=n*2,t=e*2+o*4,f=new Float32Array(t*3),c=new Float32Array(t*3),r=new Float32Array(t*2);for(let l=0;l<e;l++){const d=a.getX(l),y=a.getY(l);r[l*2]=d,r[l*2+1]=y;const g=e+l;r[g*2]=d,r[g*2+1]=y}const s=new Uint16Array(4*n);for(let l=0;l<n;l++)s[l]=i-l,s[n+l]=l*n,s[2*n+l]=i*n+l,s[3*n+l]=(i-l)*n+i;const u=e*2;for(let l=0;l<4;l++){const d=u+l*o;for(let y=0;y<n;y++){const g=s[l*n+y],p=a.getX(g),m=a.getY(g),S=d+y,I=d+n+y;r[S*2]=p,r[S*2+1]=m,r[I*2]=p,r[I*2+1]=m}}const v=[];for(let l=0;l<i;l++){const d=l*n;for(let y=0;y<i;y++){const g=d+y,p=g+1,m=g+n,S=m+1;v.push(g,m,p,p,m,S)}}for(let l=0;l<i;l++){const d=e+l*n;for(let y=0;y<i;y++){const g=d+y,p=g+1,m=g+n,S=m+1;v.push(g,p,m,p,S,m)}}for(let l=0;l<4;l++){const d=u+l*o;for(let y=0;y<i;y++){const g=d+y,p=g+1,m=d+n+y,S=m+1;v.push(g,m,p,m,S,p)}}const h=new eo;return h.setAttribute("position",new Le(f,3)),h.setAttribute("normal",new Le(c,3)),h.setAttribute("uv",new Le(r,2)),h.setIndex(v),{geo:h,rimGridIndices:s}}function Di(i,a,n,e,o){const t=e+1,f=t*t,c=t*2,r=f*2,s=i.attributes.position.array,u=i.attributes.normal.array,v=a.attributes.position,h=a.attributes.normal,l=v.array,d=h.array;for(let y=0;y<f;y++){const g=y*3,p=(f+y)*3,m=s[g],S=s[g+1],I=s[g+2],R=u[g],T=u[g+1],b=u[g+2],F=R*o,A=T*o,_=b*o;l[g]=m+F,l[g+1]=S+A,l[g+2]=I+_,d[g]=R,d[g+1]=T,d[g+2]=b,l[p]=m-F,l[p+1]=S-A,l[p+2]=I-_,d[p]=-R,d[p+1]=-T,d[p+2]=-b}for(let y=0;y<4;y++){const g=y*t,p=r+y*c;for(let m=0;m<t;m++){const S=n[g+m],I=n[g+(m>0?m-1:0)],R=n[g+(m<e?m+1:e)],T=S*3,b=(f+S)*3,F=I*3,A=R*3,_=s[A]-s[F],M=s[A+1]-s[F+1],x=s[A+2]-s[F+2],w=u[T],k=u[T+1],B=u[T+2];let H=M*B-x*k,z=x*w-_*B,D=_*k-M*w;const L=Math.hypot(H,z,D);if(L>1e-6){const $=1/L;H*=$,z*=$,D*=$}else H=0,z=1,D=0;let N=H*.925+w*.38,E=z*.925+k*.38,O=D*.925+B*.38;const U=1/(Math.hypot(N,E,O)||1);N*=U,E*=U,O*=U;let C=H*.925-w*.38,V=z*.925-k*.38,Q=D*.925-B*.38;const oe=1/(Math.hypot(C,V,Q)||1);C*=oe,V*=oe,Q*=oe;const se=(p+m)*3,le=(p+t+m)*3;l[se]=l[T],l[se+1]=l[T+1],l[se+2]=l[T+2],d[se]=N,d[se+1]=E,d[se+2]=O,l[le]=l[b],l[le+1]=l[b+1],l[le+2]=l[b+2],d[le]=C,d[le+1]=V,d[le+2]=Q}}v.needsUpdate=!0,h.needsUpdate=!0}const uc=()=>{const i=globalThis.scheduler;return i&&typeof i.yield=="function"?i.yield():new Promise(a=>{setTimeout(a,0)})},Pa=()=>typeof performance<"u"?performance.now():Date.now();function fc(i,a=3.8){let n=Pa();return async(e=!1)=>{(e||Pa()-n>=a)&&(await i(),n=Pa())}}function ar(){const i=typeof window<"u"&&window.innerWidth<=960,a=i?20:24,n=[],e=[],o=[];return{isMobileViewport:i,blanketSegments:a,ownedGeometries:n,ownedMaterials:e,ownedTextures:o,trackGeo:s=>(n.push(s),s),trackMat:s=>(e.push(s),s),trackTex:s=>(o.push(s),s),disposeAll:()=>{for(const s of new Set(n))s.dispose();for(const s of new Set(e))s.dispose();for(const s of new Set(o))s.dispose();n.length=0,e.length=0,o.length=0}}}function mc(i){const{trackTex:a}=i,n=a($0()),e=a(Zl()),o=a($l()),t=a(Jl()),f=a(ql()),c=a(Xl()),r=Kl();r&&a(r);const s=er();s&&a(s);const u=tr();u&&a(u);const v=or();v&&a(v);const h=jl();h&&a(h);const l=nr();l&&a(l);const d=a(sr());return{flameNoiseTex:n,lowerBowlBounceTex:e,skilletRimBounceTex:o,skilletBrushedNormal:t,skilletAoTex:f,plateAoTex:c,radialBrushedTex:r,crosshairTex:s,touchControlAtlasTex:u,fireBloomTex:v,decoyPlateGlazeTex:h,pullTabTex:l,pullTabNormalTex:d}}async function dc(i,a){const{trackTex:n}=i,e=n(await j0(()=>a(!0)));await a();const o=n(Zl()),t=n($l()),f=n(ql()),c=n(Xl());await a();const r=n(Jl());await a();const s=Kl();s&&n(s),await a();const u=er();u&&n(u),await a();const v=tr();v&&n(v),await a();const h=or();h&&n(h),await a();const l=jl();l&&n(l),await a();const d=nr();d&&n(d);const y=n(sr());return await a(!0),{flameNoiseTex:e,lowerBowlBounceTex:o,skilletRimBounceTex:t,skilletBrushedNormal:r,skilletAoTex:f,plateAoTex:c,radialBrushedTex:s,crosshairTex:u,touchControlAtlasTex:v,fireBloomTex:h,decoyPlateGlazeTex:l,pullTabTex:d,pullTabNormalTex:y}}function ir(i,a,n,e){const{trackGeo:o,trackMat:t,trackTex:f}=a,{flameNoiseTex:c,skilletAoTex:r,crosshairTex:s,touchControlAtlasTex:u}=n;let v=null;e.normalMap&&(v=f(e.normalMap.clone()),v.wrapS=Co,v.wrapT=Co,v.repeat.set(3,3),v.needsUpdate=!0);const h=t(new Ht({color:new de("#111418"),metalness:.02,roughness:.9,envMapIntensity:.35})),l=.0034,d=o(new rs(Gs+bi*2,l,Ds+bi*2,2,8e-4)),y=new ue(d,h);y.name="Induction_Cooktop_SiliconeGasket",y.position.y=l*.5+2e-4,y.castShadow=!1,y.receiveShadow=!0,i.add(y);const g=t(new Ht({color:new de("#aeb8c4"),metalness:.9,roughness:.26,normalMap:v,normalScale:new ee(.16,.16),envMapIntensity:1.02})),p=o(new rs(Gs,xi,Ds,2,.0014)),m=new ue(p,g);m.name="Induction_Cooktop_HairlineBezel",m.position.y=xi*.5,m.castShadow=!1,m.receiveShadow=!0,i.add(m);const S=t(new Ht({color:new de("#05070a"),metalness:.08,roughness:.08,envMapIntensity:.44})),I=o(new rs(Ns,Mi,fs,2,8e-4)),R=new ue(I,S);R.name="Induction_Ceramic_Glass",R.position.y=Bn-Mi*.5,R.receiveShadow=!0,i.add(R);const T=t(new Ht({color:new de("#ffffff"),map:s??null,emissive:new de("#dce6f4"),emissiveMap:s??null,emissiveIntensity:.26,metalness:.28,roughness:.3,transparent:!0,opacity:.98,depthWrite:!1,polygonOffset:!0,polygonOffsetFactor:-1,polygonOffsetUnits:-1})),b=o(new _o(Ns,fs)),F=new ue(b,T);F.name="Induction_Glass_Crosshairs",F.rotation.set(-Math.PI/2,0,Math.PI),F.position.y=Bn+14e-5,i.add(F);const A=t(new Ht({color:new de("#000000"),map:u??null,emissive:new de("#ffffff"),emissiveMap:u??null,emissiveIntensity:1,metalness:0,roughness:.55,envMapIntensity:0,transparent:!0,depthWrite:!1,toneMapped:!1,polygonOffset:!0,polygonOffsetFactor:-2,polygonOffsetUnits:-2})),_=o(new _o(.19,.052)),M=new ue(_,A);M.name="Induction_Touch_Icons",M.rotation.set(-Math.PI/2,0,Math.PI),M.position.set(0,Bn+5e-4,-fs*.5+.029),M.renderOrder=4,i.add(M);const x=t(new Hi({map:r,transparent:!0,depthWrite:!1,toneMapped:!1,polygonOffset:!0,polygonOffsetFactor:-1,polygonOffsetUnits:-1})),w=o(new ds(.116,48)),k=new ue(w,x);k.name="Skillet_Base_ContactAO",k.rotation.x=-Math.PI/2,k.position.set(0,Bn+24e-5,0),k.renderOrder=3,i.add(k);const B={uNoiseTex:{value:c},uTime:{value:0},uIntensity:{value:0},uCoolProgress:{value:0},uReducedMotion:{value:0},uNormalLift:{value:0}},H=t(new yt({uniforms:{...B,uGlowMode:{value:0}},vertexShader:vs,fragmentShader:ys,transparent:!0,premultipliedAlpha:!1,blending:vn,depthWrite:!1,side:Wo,toneMapped:!1})),z=t(new yt({uniforms:{...B,uGlowMode:{value:1}},vertexShader:vs,fragmentShader:ys,transparent:!0,premultipliedAlpha:!1,blending:Ho,depthWrite:!1,side:Wo,toneMapped:!1})),D=o(new ds(.38,64)),L=new ue(D,z);L.name="Fire_Warm_FloorCaustic",L.rotation.x=-Math.PI/2,L.position.set(0,.0012,0),L.visible=!1,L.renderOrder=2,i.add(L);const N=o(new _o(Gs+.012,Ds+.012)),E=new ue(N,H);return E.name="Fire_Warm_GlassCaustic",E.rotation.x=-Math.PI/2,E.position.set(0,.00535,0),E.visible=!1,E.renderOrder=2,i.add(E),{flushFrameMat:g,crosshairMat:T,touchControlMat:A,skilletAoMat:x,floorCausticUniforms:B,floorCausticMesh:L,glassCausticMesh:E}}function lr(i,a,n){const{trackGeo:e,trackMat:o}=a,{flameNoiseTex:t,skilletBrushedNormal:f,radialBrushedTex:c,lowerBowlBounceTex:r,skilletRimBounceTex:s}=n,u=new Do;u.name="Stainless_Skillet_Pan",u.position.y=Jt,i.add(u);const v=o(new Ht({color:new de("#8d99a8"),emissive:new de("#ff7820"),emissiveMap:s,emissiveIntensity:0,metalness:.96,roughness:.15,normalMap:f,normalScale:new ee(.14,.14),envMapIntensity:1.18})),h=o(new Ht({color:new de("#96a3b3"),metalness:.95,roughness:.2,normalMap:f,normalScale:new ee(.07,.07),envMapIntensity:1.08})),l=e(ec()),d=new ue(l,v);d.castShadow=!0,d.receiveShadow=!0,u.add(d);const y=o(new Ht({color:new de("#ccd4de"),map:c??null,emissive:new de("#ff8424"),emissiveMap:r,emissiveIntensity:0,metalness:.94,roughness:.24,normalMap:f,normalScale:new ee(.07,.07),envMapIntensity:1.18})),g=e(tc()),p=new ue(g,y);p.receiveShadow=!0,u.add(p);const m=o(new Ht({color:new de("#2b1305"),emissive:new de("#8a2b04"),emissiveIntensity:.22,metalness:.14,roughness:.06,envMapIntensity:1.55})),S=e(new ds(.089,48)),I=new ue(S,m);I.rotation.x=-Math.PI/2,I.position.y=To-Jt,I.receiveShadow=!0,u.add(I);const R={uNoiseTex:{value:t},uTime:{value:0},uIntensity:{value:0},uReducedMotion:{value:0},uBlanketSeal:{value:0},uSurfaceMode:{value:0}},T=o(new yt({uniforms:R,vertexShader:ka,fragmentShader:La,transparent:!0,premultipliedAlpha:!1,blending:Ho,depthWrite:!1,side:Wo,toneMapped:!1})),b=new ue(S,T);b.name="Skillet_HotOil_Caustics",b.rotation.x=-Math.PI/2,b.position.y=To-Jt+45e-5,b.renderOrder=2,u.add(b);const F={uNoiseTex:{value:t},uTime:{value:0},uIntensity:{value:1},uReducedMotion:{value:0},uBlanketSeal:{value:0},uSurfaceMode:{value:2}},A=o(new yt({uniforms:F,vertexShader:ka,fragmentShader:La,transparent:!0,premultipliedAlpha:!1,blending:Ho,depthWrite:!1,side:Wo,toneMapped:!1})),_=new ue(S,A);_.name="Boiling_Water_Surface",_.rotation.x=-Math.PI/2,_.position.y=To-Jt+.0012,_.visible=!1,_.renderOrder=2,u.add(_);const M=new Do;M.rotation.y=Vs,u.add(M);const x=e(nc()),w=new ue(x,h);w.name="Skillet_YForked_AllClad_Tang",w.castShadow=!0,w.receiveShadow=!0,M.add(w);const k=e(new pr(.003,14,10));for(const N of[-.0118,.0118]){const E=new ue(k,h);E.scale.set(.45,1,1),E.position.set(.1112,.0518,N),M.add(E);const O=new ue(k,h);O.scale.set(.36,1,1),O.position.set(.105,.0516,N),M.add(O)}const B=new Do;B.position.set(.117,.0552,0),B.rotation.z=.26,M.add(B);const H=e(oc()),z=new ue(H,h);z.castShadow=!0,z.receiveShadow=!0,B.add(z);const D=e(new Ui(.008,.0023,10,22)),L=new ue(D,h);return L.rotation.x=Math.PI/2,L.scale.set(1.18,.92,1),L.position.set(.13,.0018,0),L.castShadow=!0,B.add(L),{skilletExteriorMat:v,skilletHandleMat:h,panInteriorMat:y,oilMat:m,oilMesh:I,oilCausticsUniforms:R,oilCausticsMesh:b,simmerWaterUniforms:F,simmerWaterMesh:_}}function rr(i,a,n,e,o){const{trackGeo:t,trackMat:f}=a,{decoyPlateGlazeTex:c,plateAoTex:r}=n,s=f(new Ht({color:new de(c?"#ffffff":"#ea580c"),map:c??null,metalness:.03,roughness:.11,envMapIntensity:1.38})),u=f(new Ht({color:new de("#fb923c"),metalness:.04,roughness:.13,envMapIntensity:1.28})),v=t(sc()),h=new ue(v,s);h.name="Decoy_Orange_Ceramic_Plate",h.position.set(-.282,0,.06),h.castShadow=!0,h.receiveShadow=!0,h.visible=!1,i.add(h);const l=t(new Ui(.055,.0012,8,48)),d=new ue(l,u);d.rotation.x=Math.PI/2,d.position.y=.0094,h.add(d);const y=f(new Hi({map:r,transparent:!0,depthWrite:!1,toneMapped:!1})),g=t(new _o(.18,.18)),p=new ue(g,y);p.name="Decoy_Plate_GaussianAO",p.rotation.x=-Math.PI/2,p.position.set(0,.001,0),p.renderOrder=1,h.add(p);const m=new Do;m.name="Stainless_Fryer_Basket_Prop",m.position.set(0,lt-.031+.003,0),m.rotation.y=Vs,m.visible=!1,i.add(m);let S=!1;return{decoyPlateMat:s,plateAoMat:y,decoyPlateMesh:h,fryerBasketGroup:m,ensureFryerBasketBuilt:()=>{if(S||o())return;S=!0;const R=.0016,T=.116,b=.088,F=.031,A=new Fs(R,R,T,6);A.rotateZ(Math.PI/2);const _=new Fs(R,R,b,6);_.rotateX(Math.PI/2);const M=new Fs(R,R,F,6),x=[],w=(O,U,C,V)=>{const Q=O.clone();Q.translate(U,C,V),x.push(Q)};for(const O of[.002,F*.52,F]){for(const U of[-b*.5,b*.5])w(A,0,O,U);for(const U of[-T*.5,T*.5])w(_,U,O,0)}for(const O of[-T*.5,-T*.25,0,T*.25,T*.5])for(const U of[-b*.5,b*.5])w(M,O,F*.5,U);for(const O of[-b*.25,0,b*.25]){for(const U of[-T*.5,T*.5])w(M,U,F*.5,O);w(A,0,.002,O)}for(const O of[-T*.3,-T*.1,T*.1,T*.3])w(_,O,.002,0);const k=Wi(x,!1);A.dispose(),_.dispose(),M.dispose();for(const O of x)O.dispose();if(k){t(k);const O=new ue(k,e);O.name="Fryer_Basket_Merged_Wires",O.castShadow=!1,O.receiveShadow=!0,m.add(O)}const B=t(new rs(.014,.012,.024,2,.002)),H=new ue(B,e);H.position.set(-T*.5-.006,F-.004,0),m.add(H);const z=f(new Ht({color:new de("#1d4ed8"),metalness:.06,roughness:.32,envMapIntensity:.95})),D=t(new Fs(.0019,.0019,.105,6));D.rotateZ(Math.PI/2);const L=new Do;L.position.set(T*.5,F-.003,0),L.rotation.z=.22,m.add(L);for(const O of[-.011,.011]){const U=new ue(D,e);U.position.set(.052,0,O),U.castShadow=!1,L.add(U)}const N=t(new rs(.068,.0095,.025,2,.003)),E=new ue(N,z);E.position.set(.088,0,0),E.castShadow=!0,L.add(E)}}}function cr(i,a,n,e){const{isMobileViewport:o,trackGeo:t,trackMat:f}=a,{flameNoiseTex:c,fireBloomTex:r}=n,s={uNoiseTex:{value:c},uTime:{value:0},uIntensity:{value:1},uReducedMotion:{value:0},uCeilingY:{value:1},uRibbonGain:{value:o?1.24:1},uBlanketSeal:{value:0}},u=f(new yt({uniforms:s,vertexShader:q0,fragmentShader:X0,transparent:!0,premultipliedAlpha:!1,blending:ja,blendEquation:$a,blendSrc:Za,blendDst:Qa,depthWrite:!1,side:Uo,toneMapped:!1})),v=t(J0(Ys));v.setDrawRange(0,(o?Na:Ys)*Va);const h=new ue(v,u);h.name="Volumetric_GLSL_Flame",h.position.y=hn,h.renderOrder=4,i.add(h);const l=f(new yt({uniforms:{uNoiseTex:s.uNoiseTex,uTime:s.uTime,uIntensity:s.uIntensity,uReducedMotion:s.uReducedMotion,uBlanketSeal:s.uBlanketSeal,uSurfaceMode:{value:1}},vertexShader:ka,fragmentShader:La,transparent:!0,premultipliedAlpha:!1,blending:ja,blendEquation:$a,blendSrc:Za,blendDst:Qa,depthWrite:!1,side:Wo,toneMapped:!1})),d=t(new ds(.084,36)),y=d.attributes.position;for(let M=0;M<y.count;M++){const x=y.getX(M),w=y.getY(M),k=Math.min(1,Math.hypot(x,w)/.084);y.setZ(M,(1-k*k)*.011)}y.needsUpdate=!0;const g=new ue(d,l);g.rotation.x=-Math.PI/2,g.position.y=To+.0024,g.renderOrder=3,i.add(g);const p=f(new vr({map:r??null,color:new de("#ffb85c"),transparent:!0,opacity:0,blending:vn,depthWrite:!1,depthTest:!0,toneMapped:!1})),m=new yr(p);m.name="Fire_Optical_BloomHalo",m.position.set(0,hn+pn*.44,0),m.scale.set(.25,.28,1),m.visible=!1,m.renderOrder=5,i.add(m);const S=!!e,I=new mo(0,lt+.085,-.012),R=new mo,T=new de("#ff6a1a"),b=new de("#ff8428"),F=new de("#a82006"),A=e??new Sr("#ff6a1a",0,1.05,2);A.color.copy(T),A.intensity=0,A.distance=1.05,A.decay=2;const _=(M,x,w)=>{if(!S){A.position.set(M,x,w);return}i.parent?(i.updateMatrixWorld(),R.set(M,x,w),i.localToWorld(R),A.parent&&A.parent!==i.parent&&(A.parent.updateMatrixWorld(),A.parent.worldToLocal(R)),A.position.copy(R)):A.position.set(i.position.x+M,i.position.y+x,i.position.z+w)};return S?_(I.x,I.y,I.z):(A.name="Fire_Dynamic_BounceLight",A.position.copy(I),i.add(A)),{flameUniforms:s,flameGeo:v,flameMesh:h,poolMesh:g,fireBloomMat:p,fireBloomSprite:m,usesExternalFlameLight:S,flameLight:A,flameLightBasePos:I,flameLightBaseColor:T,flameLightHotColor:b,flameLightEmberColor:F,syncFlameLightPosition:_}}function ur(i,a,n){const{isMobileViewport:e,trackGeo:o,trackMat:t}=a,{flameNoiseTex:f}=n,c=No(20261128),r=new Float32Array(ls*3),s=new Float32Array(ls*4);for(let x=0;x<ls;x++){const w=x*hs+(c()-.5)*.35,k=Math.sqrt(c())*.058;r[x*3]=Math.cos(w)*k,r[x*3+1]=To+.02+c()*.03,r[x*3+2]=Math.sin(w)*k,s[x*4]=(x*ps+c()*.12)%1,s[x*4+1]=.36+c()*.44,s[x*4+2]=.012+c()*.024,s[x*4+3]=5.4+c()*4.8}const u=o(new eo);u.setAttribute("position",new Le(r,3)),u.setAttribute("aSeed",new Le(s,4)),u.setDrawRange(0,e?Gl:ls);const v={uTime:{value:0},uIntensity:{value:1},uPixelRatio:{value:Math.min(typeof window<"u"&&window.devicePixelRatio||1,2)},uReducedMotion:{value:0},uCeilingY:{value:1},uBlanketSeal:{value:0},uEmberQuench:{value:1}},h=t(new yt({uniforms:v,vertexShader:K0,fragmentShader:Q0,transparent:!0,premultipliedAlpha:!1,blending:vn,depthWrite:!1,toneMapped:!1})),l=new gr(u,h);l.name="Rising_Ember_Sparks",l.frustumCulled=!1,l.renderOrder=5,i.add(l);const d=No(31415927),y=new _o(1,1),g=o(new Hs);g.index=y.index,g.setAttribute("position",y.attributes.position),g.setAttribute("uv",y.attributes.uv),g.instanceCount=e?Dl:cn,y.dispose();const p=new Float32Array(cn*3),m=new Float32Array(cn*3),S=new Float32Array(cn*4),I=new Float32Array(cn*3);for(let x=0;x<cn;x++){const w=x*hs+(d()-.5)*.35,k=.008+Math.sqrt(d())*.036;p[x*3]=Math.cos(w)*k,p[x*3+1]=lt+.045+d()*.032,p[x*3+2]=Math.sin(w)*k,m[x*3]=(d()-.5)*.022,m[x*3+1]=.12+d()*.075,m[x*3+2]=(d()-.5)*.022,S[x*4]=(x*ps+d()*.06)%1,S[x*4+1]=.34+d()*.18,S[x*4+2]=.026+d()*.015,S[x*4+3]=.078+d()*.038,I[x*3]=(d()-.5)*.7,I[x*3+1]=(d()-.5)*.65,I[x*3+2]=d()}g.setAttribute("aOrigin",new vt(p,3)),g.setAttribute("aVelocity",new vt(m,3)),g.setAttribute("aParams",new vt(S,4)),g.setAttribute("aSpin",new vt(I,3));const R={uNoiseTex:{value:f},uTime:{value:0},uSteamAge:{value:0},uStrength:{value:0},uReducedMotion:{value:0},uBurstMode:{value:0},uPeakAlpha:{value:e?.15:.12},uAspect:{value:new ee(.56,1.65)},uMotionParams:{value:new zo(0,.02,5.8,1.8)},uClipRange:{value:new zo(lt+.048,lt+.092,1,1)},uCurlRange:{value:new ee(.24,.82)},uWarmTint:{value:.92},uBaseColor:{value:new de(.24,.26,.3)},uBrightColor:{value:new de(.54,.57,.62)},uWarmColor:{value:new de(1.22,.52,.14)},uFilamentMix:{value:.28}},T=t(new yt({uniforms:R,vertexShader:qs,fragmentShader:Xs,transparent:!0,premultipliedAlpha:!1,blending:Ho,depthWrite:!1,side:Uo,toneMapped:!1})),b=new ue(g,T);b.name="Active_Grease_Smoke_Tendrils",b.frustumCulled=!1,b.visible=!1,b.renderOrder=5,i.add(b);const F={uNoiseTex:{value:f},uTime:{value:0},uIntensity:{value:0},uReducedMotion:{value:0},uCeilingY:{value:1},uCoolMode:{value:0}},A=t(new yt({uniforms:F,vertexShader:Nl,fragmentShader:Vl,transparent:!0,premultipliedAlpha:!1,blending:vn,depthWrite:!1,side:Uo,toneMapped:!1})),_=o(ic()),M=new ue(_,A);return M.name="Fire_Heat_Shimmer",M.position.set(0,lt+.052,0),M.visible=!1,M.renderOrder=5,i.add(M),{emberGeo:u,emberUniforms:v,emberPoints:l,greaseSmokeGeo:g,greaseSmokeUniforms:R,greaseSmokeMesh:b,heatShimmerUniforms:F,heatShimmerMesh:M}}function fr(i,a,n){const{isMobileViewport:e,trackGeo:o,trackMat:t}=a,{flameNoiseTex:f}=n,c=No(98765431),r=new _o(1,1),s=o(new Hs);s.index=r.index,s.setAttribute("position",r.attributes.position),s.setAttribute("uv",r.attributes.uv),s.instanceCount=e?Hl:un,r.dispose();const u=new Float32Array(un*3),v=new Float32Array(un*3),h=new Float32Array(un*4),l=new Float32Array(un*3);for(let C=0;C<un;C++){const V=C*hs+(c()-.5)*.24,Q=.098+c()*.028,oe=Math.cos(V),se=Math.sin(V);u[C*3]=oe*Q,u[C*3+1]=.04+c()*.024,u[C*3+2]=se*Q;const le=.022+c()*.02;v[C*3]=oe*le+(c()-.5)*.012,v[C*3+1]=.13+c()*.08,v[C*3+2]=se*le+(c()-.5)*.012;const $=c()*.34,Me=Math.min(fo-$,1.85+c()*.55);h[C*4]=$,h[C*4+1]=Me,h[C*4+2]=.032+c()*.016,h[C*4+3]=.098+c()*.04,l[C*3]=(c()-.5)*.6,l[C*3+1]=(c()-.5)*.7,l[C*3+2]=c()}s.setAttribute("aOrigin",new vt(u,3)),s.setAttribute("aVelocity",new vt(v,3)),s.setAttribute("aParams",new vt(h,4)),s.setAttribute("aSpin",new vt(l,3));const d={uNoiseTex:{value:f},uTime:{value:0},uSteamAge:{value:fo+1},uStrength:{value:1},uReducedMotion:{value:0},uBurstMode:{value:1},uPeakAlpha:{value:e?.31:.27},uAspect:{value:new ee(.68,1.72)},uMotionParams:{value:new zo(2.15,.016,5.2,1)},uClipRange:{value:new zo(0,0,1,0)},uCurlRange:{value:new ee(.24,.78)},uWarmTint:{value:0},uBaseColor:{value:new de(.76,.81,.86)},uBrightColor:{value:new de(.93,.96,.99)},uWarmColor:{value:new de(.84,.88,.93)},uFilamentMix:{value:.82}},y=t(new yt({uniforms:d,vertexShader:qs,fragmentShader:Xs,transparent:!0,premultipliedAlpha:!1,blending:Ho,depthWrite:!1,side:Uo,toneMapped:!1})),g=new ue(s,y);g.name="Smother_Steam_Puffs",g.frustumCulled=!1,g.visible=!1,g.renderOrder=6,i.add(g);const p=No(77335511),m=new _o(1,1),S=o(new Hs);S.index=m.index,S.setAttribute("position",m.attributes.position),S.setAttribute("uv",m.attributes.uv),S.instanceCount=e?Ul:fn,m.dispose();const I=new Float32Array(fn*3),R=new Float32Array(fn*3),T=new Float32Array(fn*4),b=new Float32Array(fn*3),F=Math.atan2(-Math.sin(Vs),Math.cos(Vs));for(let C=0;C<fn;C++){const V=C%4===1,Q=!V&&C%5===0,oe=C*ps%1,se=Q?F+(oe-.5)*.96+(p()-.5)*.14:C*hs+(p()-.5)*.22,le=Math.cos(se*4+Math.PI*.25)*.0065,$=V?.028+Math.sqrt(p())*.056:.104+le+p()*.021,Me=Math.cos(se),Ee=Math.sin(se);I[C*3]=Me*$,I[C*3+1]=V?.074+p()*.01:.044+p()*.018,I[C*3+2]=Ee*$;const Xe=V?.009+p()*.012:.024+p()*.018;R[C*3]=Me*Xe+.009+(p()-.5)*.014,R[C*3+1]=(V?.118:.14)+p()*.068,R[C*3+2]=Ee*Xe+.007+(p()-.5)*.014,T[C*4]=(C*ps+p()*.05)%1,T[C*4+1]=.17+p()*.08,T[C*4+2]=.026+p()*.014,T[C*4+3]=.088+p()*.034,b[C*3]=(p()-.5)*.42,b[C*3+1]=(p()-.5)*.3,b[C*3+2]=p()}S.setAttribute("aOrigin",new vt(I,3)),S.setAttribute("aVelocity",new vt(R,3)),S.setAttribute("aParams",new vt(T,4)),S.setAttribute("aSpin",new vt(b,3));const A={uNoiseTex:{value:f},uTime:{value:0},uSteamAge:{value:0},uStrength:{value:0},uReducedMotion:{value:0},uBurstMode:{value:0},uPeakAlpha:{value:e?.3:.26},uAspect:{value:new ee(.64,1.8)},uMotionParams:{value:new zo(2.15,.028,5.4,1.35)},uClipRange:{value:new zo(0,0,1,0)},uCurlRange:{value:new ee(.24,.78)},uWarmTint:{value:0},uBaseColor:{value:new de(.8,.85,.9)},uBrightColor:{value:new de(.95,.97,1)},uWarmColor:{value:new de(.86,.9,.94)},uFilamentMix:{value:.84}},_=t(new yt({uniforms:A,vertexShader:qs,fragmentShader:Xs,transparent:!0,premultipliedAlpha:!1,blending:Ho,depthWrite:!1,side:Uo,toneMapped:!1})),M=new ue(S,_);M.name="PostSmother_Continuous_VaporWisp",M.frustumCulled=!1,M.visible=!1,M.renderOrder=6,i.add(M);const x={uNoiseTex:{value:f},uTime:{value:0},uIntensity:{value:0},uReducedMotion:{value:0},uCeilingY:{value:1},uCoolMode:{value:1}},w=t(new yt({uniforms:x,vertexShader:Nl,fragmentShader:Vl,transparent:!0,premultipliedAlpha:!1,blending:Ho,depthWrite:!1,side:Uo,toneMapped:!1})),k=o(lc()),B=new ue(k,w);B.name="PostSmother_Perimeter_HeatShimmer",B.position.set(0,.042,0),B.visible=!1,B.renderOrder=6,i.add(B);const H={uNoiseTex:{value:f},uIntensity:{value:0},uCoolProgress:{value:1},uTime:{value:0},uReducedMotion:{value:0},uNormalLift:{value:0},uGlowMode:{value:2}},z=t(new yt({uniforms:H,vertexShader:vs,fragmentShader:ys,transparent:!0,premultipliedAlpha:!1,blending:vn,depthWrite:!1,side:Wo,toneMapped:!1})),D=o(new ds(Fa+.012,64)),L=new ue(D,z);L.name="PostSmother_Cooling_EmberRing",L.rotation.x=-Math.PI/2,L.position.y=Bn+45e-5,L.visible=!1,L.renderOrder=4,i.add(L);const N={uNoiseTex:{value:f},uIntensity:{value:0},uCoolProgress:{value:1},uTime:{value:0},uReducedMotion:{value:0},uNormalLift:{value:0},uGlowMode:{value:3}},E=t(new yt({uniforms:N,vertexShader:vs,fragmentShader:ys,transparent:!0,premultipliedAlpha:!1,blending:vn,depthWrite:!1,side:Wo,toneMapped:!1})),O=o(ac()),U=new ue(O,E);return U.name="PostSmother_PanOil_PerimeterEmber",U.visible=!1,U.renderOrder=5,i.add(U),{steamGeo:s,steamUniforms:d,steamMesh:g,postSmotherWispGeo:S,postSmotherWispUniforms:A,postSmotherWispMesh:M,postSmotherShimmerUniforms:x,postSmotherShimmerMesh:B,coolEmberUniforms:H,coolEmberMesh:L,panPerimeterEmberUniforms:N,panPerimeterEmberMesh:U}}function mr(i,a,n){const{isMobileViewport:e,trackGeo:o,trackMat:t}=a,{flameNoiseTex:f}=n,c=No(44556677),r=new _o(1,1),s=o(new Hs);s.index=r.index,s.setAttribute("position",r.attributes.position),s.setAttribute("uv",r.attributes.uv),s.instanceCount=e?Wl:mn,r.dispose();const u=new Float32Array(mn*3),v=new Float32Array(mn*3),h=new Float32Array(mn*4),l=new Float32Array(mn*3);for(let p=0;p<mn;p++){const m=p*hs+(c()-.5)*.35,S=Math.sqrt(c())*.056;u[p*3]=Math.cos(m)*S,u[p*3+1]=To+.006+c()*.01,u[p*3+2]=Math.sin(m)*S,v[p*3]=(c()-.5)*.03,v[p*3+1]=.175+c()*.095,v[p*3+2]=(c()-.5)*.03,h[p*4]=(p*ps+c()*.06)%1,h[p*4+1]=.34+c()*.16,h[p*4+2]=.034+c()*.018,h[p*4+3]=.122+c()*.052,l[p*3]=c()*Math.PI*2,l[p*3+1]=(c()-.5)*.65,l[p*3+2]=c()}s.setAttribute("aOrigin",new vt(u,3)),s.setAttribute("aVelocity",new vt(v,3)),s.setAttribute("aParams",new vt(h,4)),s.setAttribute("aSpin",new vt(l,3));const d={uNoiseTex:{value:f},uTime:{value:0},uSteamAge:{value:0},uStrength:{value:0},uReducedMotion:{value:0},uBurstMode:{value:0},uPeakAlpha:{value:e?.36:.31},uAspect:{value:new ee(.76,1.62)},uMotionParams:{value:new zo(2.2,.017,4.8,1.35)},uClipRange:{value:new zo(0,0,1,0)},uCurlRange:{value:new ee(.2,.8)},uWarmTint:{value:0},uBaseColor:{value:new de(.72,.8,.89)},uBrightColor:{value:new de(.9,.95,.99)},uWarmColor:{value:new de(.84,.9,.96)},uFilamentMix:{value:.66}},y=t(new yt({uniforms:d,vertexShader:qs,fragmentShader:Xs,transparent:!0,premultipliedAlpha:!1,blending:Ho,depthWrite:!1,side:Uo,toneMapped:!1})),g=new ue(s,y);return g.name="Boiling_Water_Steam_Plume",g.frustumCulled=!1,g.visible=!1,g.renderOrder=6,i.add(g),{boilSteamGeo:s,boilingSteamUniforms:d,boilingSteamMesh:g}}function dr(i,a,n,e,o){const{blanketSegments:t,trackGeo:f,trackMat:c}=a,{pullTabTex:r,pullTabNormalTex:s}=n,u=f(new _o(Ln,Ln,t,t));u.rotateX(-Math.PI/2);const v=u.attributes.position,h=u.attributes.uv,l=v.count,d=Ln*.5;for(let z=0;z<l;z++){const D=v.getX(z),N=(v.getZ(z)+d)/Ln,E=(D+d)/Ln;h.setXY(z,N,E)}h.needsUpdate=!0;const{geo:y,rimGridIndices:g}=cc(t,h);f(y);const p=I0(Ln,t);p.resetOverhead(z0),p.writeToGeometry(u),Di(u,y,g,t,Ai);const m=y.attributes.position,S=y.attributes.normal,I=()=>{p.writeToGeometry(u),Di(u,y,g,t,Ai)},R=new Do;R.name="Deployed_FireBlanket_Group",R.visible=!1,i.add(R);const T=new ue(y,e);T.name="Deployed_FireBlanket_Cloth",T.castShadow=!0,T.receiveShadow=!0,R.add(T);const b=c(new yt({uniforms:{uNoiseTex:o.uNoiseTex,uIntensity:{value:1},uCoolProgress:o.uCoolProgress,uTime:o.uTime,uReducedMotion:o.uReducedMotion,uNormalLift:{value:9e-4},uGlowMode:{value:4}},vertexShader:vs,fragmentShader:ys,transparent:!0,premultipliedAlpha:!1,blending:vn,depthWrite:!1,side:Wo,toneMapped:!1,polygonOffset:!0,polygonOffsetFactor:-3,polygonOffsetUnits:-3})),F=f(new eo);F.setAttribute("position",y.attributes.position),F.setAttribute("normal",y.attributes.normal),F.setAttribute("uv",y.attributes.uv),F.setIndex(y.getIndex()),F.setDrawRange(0,t*t*6);const A=new ue(F,b);A.name="PostSmother_Blanket_ThermalHeatSoak",A.frustumCulled=!1,A.visible=!1,A.renderOrder=5,R.add(A);const _=c(new Ht({color:new de(r?"#ffffff":"#c41b1e"),map:r??null,normalMap:s,normalScale:new ee(.85,.85),metalness:.02,roughness:.78,side:Uo,polygonOffset:!0,polygonOffsetFactor:-2,polygonOffsetUnits:-2})),M=t+1,x=Math.atan2(-.63,-.78),w=52*Math.PI/180,k=z=>{let D=0,L=0,N=1/0;for(let C=0;C<=t;C++)for(let V=0;V<=t;V++){if(V!==0&&V!==t&&C!==0&&C!==t)continue;const Q=C*M+V,oe=m.getX(Q),se=m.getZ(Q),le=Math.atan2(se,oe),$=Math.abs(Math.atan2(Math.sin(le-z),Math.cos(le-z)));$<N&&(N=$,D=V,L=C)}const E=L*M+D,O=D===0?Math.min(t,2):D===t?Math.max(0,t-2):D,U=L===0?Math.min(t,2):L===t?Math.max(0,t-2):L;return{anchorIdx:E,innerIdx:U*M+O,hemIdx:E}},B=[{name:"Blanket_PullTab_Left",corner:"frontLeft",targetAzimuth:x+w},{name:"Blanket_PullTab_Right",corner:"frontRight",targetAzimuth:x-w}],H=[];for(const z of B){const D=f(rc(qt)),L=new ue(D,_);L.name=z.name,L.castShadow=!0,L.receiveShadow=!0,L.frustumCulled=!1,R.add(L);const{anchorIdx:N,innerIdx:E,hemIdx:O}=k(z.targetAzimuth);H.push({mesh:L,geo:D,posAttr:D.attributes.position,corner:z.corner,targetAzimuth:z.targetAzimuth,anchorVertexIndex:N,anchorInnerIndex:E,hemVertexIndex:O})}return{clothMidGeo:u,blanketGeo:y,rimGridIndices:g,clothSim:p,blanketPos:m,blanketNorm:S,writeClothToShell:I,blanketGroup:R,thermalHeatSoakMat:b,thermalHeatSoakMesh:A,pullTabMat:_,pullTabs:H,findHemAnchorByAzimuth:k}}function hr(i,a,n,e,o,t,f,c,r,s,u,v,h){let l=a.isMobileViewport;const{ownedGeometries:d,ownedMaterials:y,ownedTextures:g}=a,{touchControlAtlasTex:p}=n,{flushFrameMat:m,crosshairMat:S,touchControlMat:I,skilletAoMat:R,floorCausticUniforms:T,floorCausticMesh:b,glassCausticMesh:F}=e,{skilletExteriorMat:A,skilletHandleMat:_,panInteriorMat:M,oilMat:x,oilMesh:w,oilCausticsUniforms:k,oilCausticsMesh:B,simmerWaterUniforms:H,simmerWaterMesh:z}=o,{decoyPlateMat:D,plateAoMat:L,decoyPlateMesh:N,fryerBasketGroup:E,ensureFryerBasketBuilt:O}=t,{flameUniforms:U,flameGeo:C,flameMesh:V,poolMesh:Q,fireBloomMat:oe,fireBloomSprite:se,usesExternalFlameLight:le,flameLight:$,flameLightBasePos:Me,flameLightBaseColor:Ee,flameLightHotColor:Xe,flameLightEmberColor:Be,syncFlameLightPosition:Ke}=f,{emberGeo:Wt,emberUniforms:He,emberPoints:rt,greaseSmokeGeo:vo,greaseSmokeUniforms:ct,greaseSmokeMesh:yo,heatShimmerUniforms:ut,heatShimmerMesh:ft}=c,{steamGeo:Ft,steamUniforms:be,steamMesh:St,postSmotherWispGeo:Ss,postSmotherWispUniforms:Ue,postSmotherWispMesh:It,postSmotherShimmerUniforms:We,postSmotherShimmerMesh:mt,coolEmberUniforms:Qe,coolEmberMesh:Vo,panPerimeterEmberUniforms:Ne,panPerimeterEmberMesh:to}=r,{boilSteamGeo:js,boilingSteamUniforms:So,boilingSteamMesh:Gn}=s,{clothSim:Yo,blanketPos:Xt,blanketNorm:Dn,writeClothToShell:Hn,blanketGroup:kt,thermalHeatSoakMat:Po,thermalHeatSoakMesh:gt,pullTabMat:Kt,pullTabs:Eo,findHemAnchorByAzimuth:xn}=u,Fo=new Int32Array(uo);for(let P=0;P<uo;P++)Fo[P]=Math.round(P/(uo-1)*rn);const go=new Array(uo).fill(null),qo=P=>{go[P]||(go[P]={pos:new Float32Array(Xt.array),normal:new Float32Array(Dn.array),centerHeight:Yo.getCenterHeight()})};qo(0);let dt=0,bt=Yo.getCenterHeight();const Lt=P=>{const G=P*(uo-1),ae=Math.min(dt,Math.floor(G)),ie=Math.min(dt,Math.ceil(G)),re=go[ae],J=go[ie];if(!re)return;const ye=Xt.array,we=Dn.array;if(!J||ae===ie)ye.set(re.pos),we.set(re.normal),bt=re.centerHeight;else{const fe=G-ae,Se=1-fe,ke=re.pos,he=J.pos,Je=re.normal,Rt=J.normal,Nt=ye.length;for(let pe=0;pe<Nt;pe+=3){ye[pe]=ke[pe]*Se+he[pe]*fe,ye[pe+1]=ke[pe+1]*Se+he[pe+1]*fe,ye[pe+2]=ke[pe+2]*Se+he[pe+2]*fe;const et=Je[pe]*Se+Rt[pe]*fe,Bt=Je[pe+1]*Se+Rt[pe+1]*fe,st=Je[pe+2]*Se+Rt[pe+2]*fe,at=Math.hypot(et,Bt,st);if(at>1e-6){const Vt=1/at;we[pe]=et*Vt,we[pe+1]=Bt*Vt,we[pe+2]=st*Vt}else we[pe]=0,we[pe+1]=1,we[pe+2]=0}bt=re.centerHeight*Se+J.centerHeight*fe}Xt.needsUpdate=!0,Dn.needsUpdate=!0};let Un=!1;const gs=()=>{for(const P of Eo){const{anchorIdx:G,innerIdx:ae,hemIdx:ie}=xn(P.targetAzimuth);P.anchorVertexIndex=G,P.anchorInnerIndex=ae,P.hemVertexIndex=ie}Un=!0};let De=v(),Io=!1,Ze="fire",Xo="cooktop",X=0,oo=null,ce=0,no=0,so=0,ao=0,Ae=fo+1,ht=!1,$e=Ge+1,Fe=!1,je=!1,ze=0,Qt=0,_e=0,Te=0,Mn=.85,At=.72,bs=!0,Wn=Math.min(typeof window<"u"&&window.devicePixelRatio||1,2),Nn=1,W=!1;const K=new de("#94a3b8"),ne=new de("#ffb472"),Y=new de("#ff8438"),Z=()=>typeof performance<"u"?performance.now():Date.now(),te=P=>{const G=Math.max(0,P);return Math.exp(-G*.65)},xe=()=>{const P=Math.max(0,ze),G=te(P),ae=Math.pow(G,.52),ie=1-q.smoothstep(P,5.8,9.6);return q.clamp(ae*ie,0,1)},Ce=()=>{const P=Math.max(0,ze),G=te(P),ae=Math.pow(G,.62),ie=1-q.smoothstep(P,4.8,8.2);return q.clamp(ae*ie,0,1)},Ve=P=>q.smoothstep(P,.52,.84),Ye=P=>q.smoothstep(P,.55,.9),j=P=>q.smoothstep(P,.46,.64)*q.lerp(1,.42,q.smoothstep(P,.66,1)),Oe=P=>q.smoothstep(P,.5,.76),Re=P=>q.smoothstep(P,.18,.58),Pe=P=>{const G=q.clamp(P,0,1);G<.55?S.emissive.copy(K).lerp(ne,G/.55):S.emissive.copy(ne).lerp(Y,(G-.55)/.45),S.emissiveIntensity=q.lerp(.1,.42,G)},bo=()=>{const P=X>.85;P!==W&&(W=P,p&&(p.offset.y=W?0:.5))};let ot=null,nt=!1;const _t=()=>{if(ot===null||typeof window>"u"){ot=null,nt=!1;return}const P=window;nt&&typeof P.cancelIdleCallback=="function"?P.cancelIdleCallback(ot):window.clearTimeout(ot),ot=null,nt=!1},xt=()=>dt>=uo-1&&ce>=rn,Ko=P=>{if(De||xt())return _t(),!0;const G=l?_a:Aa,ae=typeof P=="number"&&Number.isFinite(P)?P:G,ie=Math.min(Math.max(ae,1),Ta),re=l?G0:O0,J=Z();let ye=0;for(;ce<rn&&ye<re;){if(ye>0){const we=Z()-J,fe=we/ye;if(we>=ie||we+fe>Ta)break}for(ce++,ye++,Yo.step(_i,ce/rn);dt+1<uo&&ce>=Fo[dt+1];)Hn(),dt++,qo(dt);if(Z()-J>=ie)break}return xt()?(_t(),Lt(Ra(X)),ko(X),kt.visible&&($o(X),Lo()),!0):!1},Qo=(P=0)=>{if(De||xt()||ot!==null||typeof window>"u"||typeof document<"u"&&document.hidden)return;const G=window,ae=ie=>{ot=null,nt=!1,!(De||xt())&&(typeof document<"u"&&document.hidden||(kt.visible||Ko(ie),!De&&!xt()&&!(typeof document<"u"&&document.hidden)&&Qo(0)))};P<=0&&typeof G.requestIdleCallback=="function"?(nt=!0,ot=G.requestIdleCallback(ie=>{const re=Math.max(0,ie.timeRemaining()-2),J=l?_a:Aa;ae(Math.min(Math.max(re,1.5),J))},{timeout:140})):(nt=!1,ot=window.setTimeout(()=>{ae(l?_a:Aa)},P>0?P:32))},io=()=>{De||xt()||(typeof document<"u"&&document.hidden?_t():Qo(32))};typeof document<"u"&&document.addEventListener("visibilitychange",io);const xo=new mo,wn=new mo,An=new mo,Vn=new mo,Mo={flameCenter:null,decoyCenter:null,steamCenter:null,panCenter:Vn,flameRadius:wa,flameHeight:pn,panRadius:k0,panHeight:lt-Jt},ko=P=>{const G=q.clamp(P,0,1),ae=q.clamp((G-wt)/(Ca-wt),0,1);if(G<=wt||ae>=1){no=0,so=0,ao=0,kt.position.set(0,0,0),kt.rotation.set(0,0,0);return}const ie=Math.pow(1-ae,1.55),re=W0*ie;so=-.34*(1-Math.cos(re)),no=V0*Math.sin(re),ao=-re*N0;const J=bt,ye=J+no,we=Math.cos(ao),fe=Math.sin(ao);kt.rotation.set(ao,0,0),kt.position.set(0,ye-J*we,so-J*fe)},Zo=new Float32Array(qt+1),wo=new Float32Array(qt+1),Tt=new Float32Array(qt+1),$o=P=>{const G=q.clamp(P,0,1);!Un&&G>=.92&&gs();const ae=Math.sin(G*Math.PI),ie=Math.max(0,1-q.clamp((G-wt)/(Ca-wt),0,1)),re=.0044,J=.0064,ye=.0056,we=Ns*.5,fe=fs*.5,Se=we-.012,ke=fe-.012,he=-.128,Je=Wa,Rt=Je+.004,Nt=lt+.006,pe=me=>{const lo=q.clamp((me-Jt)/(lt-Jt),0,1);return q.lerp(.103,L0+.001,lo)},et=(me,lo)=>{const Bo=Math.max(0,Math.abs(me)-we),zt=Math.max(0,Math.abs(lo)-fe),Zt=Math.hypot(Bo,zt);if(Zt<=0)return J;if(Zt>=Rt)return re;if(Zt<=Je){const ro=Zt/Je;return q.lerp(J,ye,ro*ro*(3-2*ro))}const $t=(Zt-Je)/(Rt-Je);return q.lerp(ye,re,$t*$t*(3-2*$t))},Bt=D0*.5,st=H0*.5,at=qt+1,Vt=at*8;for(const me of Eo){const lo=Xt.getX(me.anchorVertexIndex),Bo=Xt.getY(me.anchorVertexIndex),zt=Xt.getZ(me.anchorVertexIndex),Zt=Xt.getX(me.anchorInnerIndex),$t=Xt.getY(me.anchorInnerIndex),ro=Xt.getZ(me.anchorInnerIndex);let Tn=lo-Zt,Cn=Bo-$t,jo=zt-ro;const Jo=Math.hypot(Tn,Cn,jo);Jo>1e-5?(Tn/=Jo,Cn/=Jo,jo/=Jo):(Tn=0,Cn=-.85,jo=0);const Rn=Math.hypot(lo,zt),ve=Rn>1e-4?lo/Rn:-.707,Ot=Rn>1e-4?zt/Rn:-.707,en=(ge,it)=>{const Gt=Math.hypot(ge,it);let co=Gt>1e-4?ge/Gt*.72+ve*.28:ve,Yt=Gt>1e-4?it/Gt*.72+Ot*.28:Ot;const jt=q.smoothstep(Math.abs(ge),Se-.024,Se);jt>.001&&(co*=1-jt*.85);const Dt=q.smoothstep(Math.abs(it),ke-.024,ke);Dt>.001&&(Yt*=1-Dt*.85);const Mt=Math.hypot(co,Yt);return Mt>1e-5?[co/Mt,Yt/Mt]:[ve,Ot]};let qe=lo+ve*.0012,Pt=Math.max(et(qe,zt)+st,Bo-.0018),tt=Math.max(he,zt+Ot*.0012);if(Pt<Nt){const ge=pe(Pt),it=Math.hypot(qe,tt);if(it<ge&&it>1e-5){const Gt=ge/it;qe*=Gt,tt=Math.max(he,tt*Gt)}}qe=q.clamp(qe,-Se,Se),tt=q.clamp(tt,he,ke);const na=Math.max(0,Pt-(J+st))*1.03+Ti,qa=Math.max(.012,Math.min(U0,(Bo-J)*1.12,na))/qt;Zo[0]=qe,wo[0]=Pt,Tt[0]=tt;let Xa=Pt<=et(qe,tt)+st+5e-4,Ka=0;for(let ge=1;ge<=qt;ge++){const it=ge/qt,[Gt,co]=en(qe,tt);let Yt,jt,Dt,Mt=qa;if(Xa){const Et=Math.max(0,Ti-Ka);Mt=Math.min(qa,Et),Ka+=Mt,Yt=Gt,jt=0,Dt=co}else{const Et=q.smoothstep(it,0,.12),on=ae*.035*Math.sin(it*Math.PI),nn=-ie*.24*Math.sin(it*Math.PI*.85);Yt=q.lerp(Tn*.08,-ve*.17-on,Et),jt=q.lerp(Math.min(Cn,-.92),-.985,Et),Dt=q.lerp(jo*.08,-Ot*.17+nn,Et)}const Ao=Math.hypot(Yt,jt,Dt)||1;if(qe+=Yt/Ao*Mt,Pt+=jt/Ao*Mt,tt+=Dt/Ao*Mt,Pt<Nt){const Et=Math.hypot(qe,tt),on=pe(Pt);if(Et<on&&Et>1e-5){const nn=on/Et;qe*=nn,tt*=nn}}qe=q.clamp(qe,-Se,Se),tt=q.clamp(tt,he,ke);const tn=et(qe,tt)+st;Pt<=tn+4e-4&&(Pt=tn+Math.pow(it,2.4)*4e-4,Xa=!0),Zo[ge]=qe,wo[ge]=Pt,Tt[ge]=tt}for(let ge=0;ge<=qt;ge++){const it=Zo[ge],Gt=wo[ge],co=Tt[ge],Yt=ge>0?ge-1:0,jt=ge<qt?ge+1:qt;let Dt=Zo[jt]-Zo[Yt],Mt=wo[jt]-wo[Yt],Ao=Tt[jt]-Tt[Yt];const tn=Math.hypot(Dt,Mt,Ao);tn>1e-6?(Dt/=tn,Mt/=tn,Ao/=tn):(Dt=0,Mt=-1,Ao=0);const Et=Math.hypot(it,co),on=Et>1e-5?it/Et:ve,nn=Et>1e-5?co/Et:Ot,sa=1-q.smoothstep(Gt,J+st+6e-4,J+st+.008);let Qn=on*(1-sa),Zn=sa,$n=nn*(1-sa);const aa=Math.hypot(Qn,Zn,$n)||1;Qn/=aa,Zn/=aa,$n/=aa;let jn=Zn*Ao-$n*Mt,Jn=$n*Dt-Qn*Ao,es=Qn*Mt-Zn*Dt;const Cs=Math.hypot(jn,Jn,es);Cs>1e-5?(jn/=Cs,Jn/=Cs,es/=Cs):(jn=-nn,Jn=0,es=on);let Pn=it-jn*Bt,En=Gt-Jn*Bt,sn=Math.max(he,co-es*Bt),Fn=it+jn*Bt,In=Gt+Jn*Bt,an=Math.max(he,co+es*Bt);if(En<Nt){const ts=pe(En),ln=Math.hypot(Pn,sn);if(ln<ts&&ln>1e-5){const os=ts/ln;Pn*=os,sn=Math.max(he,sn*os)}}if(In<Nt){const ts=pe(In),ln=Math.hypot(Fn,an);if(ln<ts&&ln>1e-5){const os=ts/ln;Fn*=os,an=Math.max(he,an*os)}}En=Math.max(et(Pn,sn)+st,En),In=Math.max(et(Fn,an)+st,In);const Rs=Qn*st,Ps=Zn*st,Es=$n*st,ia=Fn+Rs,la=In+Ps,ra=Math.max(he,an+Es),ca=Pn+Rs,ua=En+Ps,fa=Math.max(he,sn+Es),ma=Fn-Rs,da=Math.max(et(Fn,an),In-Ps),ha=Math.max(he,an-Es),pa=Pn-Rs,va=Math.max(et(Pn,sn),En-Ps),ya=Math.max(he,sn-Es);me.posAttr.setXYZ(ge,ia,la,ra),me.posAttr.setXYZ(at+ge,ca,ua,fa),me.posAttr.setXYZ(2*at+ge,ma,da,ha),me.posAttr.setXYZ(3*at+ge,pa,va,ya),me.posAttr.setXYZ(4*at+ge,ia,la,ra),me.posAttr.setXYZ(5*at+ge,ma,da,ha),me.posAttr.setXYZ(6*at+ge,ca,ua,fa),me.posAttr.setXYZ(7*at+ge,pa,va,ya),ge===qt&&(me.posAttr.setXYZ(Vt,ia,la,ra),me.posAttr.setXYZ(Vt+1,ca,ua,fa),me.posAttr.setXYZ(Vt+2,pa,va,ya),me.posAttr.setXYZ(Vt+3,ma,da,ha))}me.posAttr.needsUpdate=!0,me.geo.computeVertexNormals()}},Lo=()=>{const P=bt+no,G=Math.sin(Math.abs(ao))*Math.max(0,Math.min(wa,wa+so)),ae=q.smoothstep(X,.3,.88)*.034,ie=Math.max(To+.008,P-G-.012-ae),re=q.smoothstep(X,wt,.24),J=X>wt?q.lerp(1,ie,re):1,ye=X>wt?q.smoothstep(X,.06,Ca)*.38:0,we=q.smoothstep(X,.48,.88)*.52,fe=X>wt?(1-q.smoothstep(P,lt+.004,lt+.105))*q.smoothstep(X,.34,.78)*.08:0,Se=q.smoothstep(X,.82,.9)*.12,ke=q.clamp(ye+we+fe+Se,0,1),he=1-q.smoothstep(X,.24,.62);U.uCeilingY.value=J,U.uBlanketSeal.value=ke,He.uCeilingY.value=J,He.uBlanketSeal.value=ke,He.uEmberQuench.value=he,ct.uClipRange.value.z=J,ut.uCeilingY.value=J},Yn=()=>{const P=Ze==="decoy_plate",G=Ze==="steam_plume",ae=Xo.toLowerCase();N.visible=P,z.visible=G,w.visible=!G,B.visible=!G&&!P;const ie=ae.includes("fryer");ie&&O(),E.visible=ie},xs=P=>{l=!!P;const G=l?Na:Ys;C.setDrawRange(0,G*Va),U.uRibbonGain.value=l?1.24:1,Wt.setDrawRange(0,l?Gl:ls),vo.instanceCount=l?Dl:cn,ct.uPeakAlpha.value=l?.15:.12,Ft.instanceCount=l?Hl:un,be.uPeakAlpha.value=l?.31:.27,Ss.instanceCount=l?Ul:fn,Ue.uPeakAlpha.value=l?.3:.26,js.instanceCount=l?Wl:mn,So.uPeakAlpha.value=l?.36:.31,l&&($.intensity=Math.min($.intensity,wi),b.visible=!1,ft.visible=!1,mt.visible=!1)},Ms=P=>{De||(Io=P,i.visible=P,P||($.intensity=0,ft.visible=!1,mt.visible=!1))},_n=P=>{if(!De&&(Ze=P,Yn(),P!=="steam_plume"?(Qt=0,So.uStrength.value=0,Gn.visible=!1):(Qt=Math.max(Qt,.42),So.uStrength.value=Qt,Gn.visible=!0),P!=="fire")){V.visible=!1,Q.visible=!1,se.visible=!1,rt.visible=!1,yo.visible=!1,ft.visible=!1,b.visible=!1,F.visible=!1,ht=!1,Ae=fo+1,be.uSteamAge.value=Ae,be.uWarmTint.value=0,St.visible=!1,It.visible=!1,_e=0,mt.visible=!1,Te=0,We.uIntensity.value=0,ze=0,Fe=!1,$e=Ge+1;const G=P==="steam_plume"?.24:0;At=G,Qe.uIntensity.value=G,Qe.uCoolProgress.value=P==="steam_plume"?.55:1,Vo.visible=G>.008,Ne.uIntensity.value=0,Ne.uCoolProgress.value=1,to.visible=!1,Pe(G),gt.visible=!1,A.emissiveIntensity=0,M.emissiveIntensity=0,x.emissiveIntensity=0,k.uIntensity.value=0,B.visible=!1,Mn=P==="steam_plume"?.45:0,$.intensity=0}},qn=P=>{De||(Xo=P||"cooktop",Yn())},ws=P=>{De||(Wn=Math.min(Math.max(P||1,.15),2),He.uPixelRatio.value=Wn*Nn)},As=P=>{De||xs(P)},_s=P=>{De||(bs=P,P||(rt.visible=!1))},Js=P=>{De||(Nn=Math.min(Math.max(Number.isFinite(P)?P:1,0),2),He.uPixelRatio.value=Wn*Nn)},Xn=P=>{const G=P??Ze;i.updateMatrixWorld();let ae=null,ie=null,re=null;if(G==="fire"){const J=pn*.5,ye=bt+no,we=X>.05?Math.min(hn+J,Math.max(lt,Math.min(ye,U.uCeilingY.value))):hn+J;i.localToWorld(xo.set(0,we,0)),ae=xo}else G==="decoy_plate"?(i.localToWorld(wn.set(N.position.x,N.position.y+.008,N.position.z)),ie=wn):G==="steam_plume"&&(i.localToWorld(An.set(0,lt+.075,0)),re=An);return i.localToWorld(Vn.set(0,Jt+(lt-Jt)*.5,0)),Mo.flameCenter=ae,Mo.decoyCenter=ie,Mo.steamCenter=re,Mo.panCenter=Vn,Mo},Ts=P=>{if(De)return;const G=q.clamp(P,0,1);if(G<=wt){oo=null,(X>0||kt.visible||ht||St.visible||Fe||It.visible||mt.visible||to.visible||gt.visible||ze>0)&&(X=0,je=!1,Lt(0),ko(0),kt.visible=!1,ht=!1,Ae=fo+1,be.uSteamAge.value=Ae,be.uStrength.value=0,be.uWarmTint.value=0,St.visible=!1,Fe=!1,$e=Ge+1,Po.uniforms.uIntensity.value=0,gt.visible=!1,Ne.uIntensity.value=0,Ne.uCoolProgress.value=1,to.visible=!1,_e=0,Ue.uStrength.value=0,It.visible=!1,Te=0,We.uIntensity.value=0,mt.visible=!1,ze=0,bo(),Lo(),xt()||Qo(32));return}const ae=!kt.visible;kt.visible=!0;const ie=X,re=Ra(G),J=Math.max(1,Math.round(re*rn)),ye=re*(uo-1),we=Math.min(uo-1,Math.ceil(ye));if(we<=dt&&go[we])oo=null,X=G,(ae||Math.abs(G-ie)>1e-4)&&(Lt(re),ko(X),$o(X));else{const ke=J-ce,he=typeof window<"u"&&ke>8,Je=he?Z():0,Rt=l?6:8.5;let Nt=!1,pe=0;for(;ce<J;){if(he&&pe>0){const et=Z()-Je,Bt=et/pe;if(et>=Rt||et+Bt>Ta)break}for(ce++,pe++,Yo.step(_i,ce/rn),Nt=!0;dt+1<uo&&ce>=Fo[dt+1];)Hn(),dt++,qo(dt)}ce<J?(oo=G,X=q.clamp(Y0(ce/rn),0,G)):(oo=null,X=G),Nt?(Hn(),bt=Yo.getCenterHeight(),ko(X),$o(X)):(ae||Math.abs(X-ie)>2e-4)&&(Lt(Ra(X)),ko(X),$o(X))}bo(),Lo();const fe=X<ie-1e-4,Se=Re(X);if(ht&&(be.uStrength.value=Se,fe&&!je&&X<=.18?(ht=!1,Ae=fo+1,be.uSteamAge.value=Ae,be.uStrength.value=0,St.visible=!1):St.visible=Ze==="fire"&&Ae<fo&&Se>.002),fe&&!je&&X<=.5&&(ze=0,Fe=!1,$e=Ge+1,Po.uniforms.uIntensity.value=0,gt.visible=!1),(X>=.88||U.uBlanketSeal.value>=.96)&&($.intensity=0,V.visible=!1,Q.visible=!1,se.visible=!1,rt.visible=!1,yo.visible=!1,ft.visible=!1),Ze==="fire"){const ke=Ve(X)*xe(),he=Ye(X)*Ce(),Je=Oe(X);if(Po.uniforms.uIntensity.value=Je,je){_e=ke,Ue.uStrength.value=_e,Ue.uWarmTint.value=0,It.visible=_e>.006,Te=he,We.uIntensity.value=Te,mt.visible=!l&&Te>.008;const Rt=j(X)*te(ze)*(1-q.smoothstep(ze,Ge*.92,Ge*1.5));Ne.uIntensity.value=Rt,to.visible=Rt>.006,gt.visible=Fe&&Je>.004&&Qe.uCoolProgress.value<.998}else fe&&(_e=Math.min(_e,ke),Ue.uStrength.value=_e,It.visible=_e>.006,Te=Math.min(Te,he),We.uIntensity.value=Te,mt.visible=!l&&Te>.008,Je<=.004&&(gt.visible=!1))}},Kn=P=>{if(De)return;if(!Number.isFinite(P)||P<0){Ae=fo+1,ht=!1,je=!1,ze=0,be.uSteamAge.value=Ae,be.uStrength.value=0,be.uWarmTint.value=0,St.visible=!1,$e=Ge+1,Fe=!1,Qe.uCoolProgress.value=1,Qe.uIntensity.value=0,Vo.visible=!1,Ne.uCoolProgress.value=1,Ne.uIntensity.value=0,to.visible=!1,_e=0,Ue.uStrength.value=0,It.visible=!1,Te=0,We.uIntensity.value=0,mt.visible=!1,Po.uniforms.uIntensity.value=0,gt.visible=!1;return}je=!0,ze=Math.max(0,P),Ae=P;const G=Re(X);if(ht=Ze==="fire"&&P<fo,be.uSteamAge.value=P,be.uStrength.value=G,St.visible=ht&&G>.002,Ze==="fire"){$e=P,Fe=P<Ge;const ae=q.clamp(P/Ge,0,1),ie=te(P);be.uWarmTint.value=0,Ue.uWarmTint.value=0;const re=1-q.smoothstep(P,Ge*.95,Ge*1.55);At=.88*ie*re,Qe.uCoolProgress.value=ae,Qe.uIntensity.value=At,Vo.visible=At>.008;const J=j(X)*ie*(1-q.smoothstep(P,Ge*.92,Ge*1.5));Ne.uCoolProgress.value=ae,Ne.uIntensity.value=J,Ne.uTime.value=Math.max(0,P),to.visible=J>.006,Pe(At);const ye=Oe(X);Po.uniforms.uIntensity.value=ye,gt.visible=Fe&&ye>.004&&ae<.998,_e=Ve(X)*xe(),Ue.uTime.value=Math.max(0,P),Ue.uStrength.value=_e,It.visible=_e>.006,Te=Ye(X)*Ce(),We.uTime.value=Math.max(0,P),We.uIntensity.value=Te,mt.visible=!l&&Te>.008}else{$e=Ge+1,Fe=!1;const ae=Ze==="steam_plume"?.24:0;At=ae,Qe.uCoolProgress.value=Ze==="steam_plume"?.55:1,Qe.uIntensity.value=ae,Vo.visible=ae>.008,Ne.uCoolProgress.value=1,Ne.uIntensity.value=0,to.visible=!1,Pe(ae),gt.visible=!1,_e=0,Ue.uStrength.value=0,Ue.uWarmTint.value=0,be.uWarmTint.value=0,It.visible=!1,Te=0,We.uIntensity.value=0,mt.visible=!1}},ea=()=>{De||(Kn(0),je=!1)},ta=(P,G,ae,ie)=>{if(De)return;const re=Math.min(Math.max(P,0),.1),J=Ze==="fire",ye=Ze==="steam_plume",we=Ze==="decoy_plate",fe=J?q.clamp(ae,0,1.35):0,Se=ie?1:0;if(oo!==null?Ts(oo):!kt.visible&&!xt()&&Ko(l?3.5:5.5),!Io){$.intensity=0,se.visible=!1,ft.visible=!1,mt.visible=!1;return}U.uTime.value=G,U.uIntensity.value=fe,U.uReducedMotion.value=Se,Lo();const ke=X>=.88||U.uBlanketSeal.value>=.96,he=J&&fe>.003&&!ke;V.visible=he,Q.visible=he,He.uTime.value=G,He.uIntensity.value=fe,He.uReducedMotion.value=Se,rt.visible=he&&bs&&He.uEmberQuench.value>.004;const Je=he?fe*(1-q.smoothstep(X,.24,.58)):0;ct.uTime.value=G,ct.uStrength.value=Je,ct.uReducedMotion.value=Se,yo.visible=Je>.004;const Rt=he?Math.min(fe,1.15)*(1-q.smoothstep(X,.2,.54)):0;ut.uTime.value=G,ut.uIntensity.value=Rt,ut.uReducedMotion.value=Se,ft.visible=!l&&Rt>.015,bo();const Nt=Fe?Math.max($e,ze):ze,pe=q.clamp(Nt/Ge,0,1),et=te(Nt),Bt=he?.45+.55*Math.min(fe,1):ye?.45:we?0:.16*et;if(Mn+=(Bt-Mn)*(1-Math.exp(-3.4*re)),W){const ve=q.lerp(1,.62,pe);I.emissiveIntensity=(ie?.88:.78+.2*Math.sin(G*2.2))*ve}else{const ve=1-X*.38;I.emissiveIntensity=(he?1.08:ye?.86:.38)*ve}x.emissiveIntensity=he?.1+.3*Math.min(fe,1)*(1-U.uBlanketSeal.value*.75):we||ye?0:.04*et;const st=he?Math.min(fe,1.2)*1.16*(1-q.smoothstep(X,.32,.85)):we||ye||ke?0:Mn*.2;k.uTime.value=G,k.uIntensity.value=st,k.uReducedMotion.value=Se,B.visible=!ye&&!we&&!ke&&st>.005;let at=0;const Vt=q.clamp(U.uBlanketSeal.value,0,1),me=ke?0:(1-q.smoothstep(X,.3,.86))*(1-q.smoothstep(Vt,.45,.95)),lo=l?wi:B0;if(he&&!ke){const ve=ie?1:.905+.052*Math.sin(G*10.6)+.032*Math.sin(G*17.8+1.4)+.014*Math.cos(G*26.4+2.6),Ot=Math.min(fe,1)*me;$.color.copy(Ee).lerp(Xe,q.clamp((ve-.86)*2.2,0,.65)*(1-Vt)).lerp(Be,q.smoothstep(Vt,.12,.82)*.85),$.distance=q.lerp(.84,1.12,Ot),$.intensity=lo*Ot*ve,at=Math.min(fe,1.2)*(.92+.08*ve)*me,M.emissiveIntensity=Math.min(.72,(.12+.56*Math.min(fe,1.15))*ve*me),A.emissiveIntensity=Math.min(.52,(.08+.38*Math.min(fe,1.15))*ve*me);const en=Math.min(Me.y,Math.max(To+.014,U.uCeilingY.value-.016));ie?Ke(Me.x,en,Me.z):Ke(Me.x+Math.sin(G*8)*.008*me,en+Math.sin(G*12+.8)*.006*me,Me.z+Math.cos(G*9.2)*.007*me);const qe=Math.max(.02,U.uCeilingY.value-hn),Pt=Math.min(1,qe/(pn*1.06)),tt=(.76+.3*Math.min(fe,1.15))*(.94+.06*ve),oa=l?.23:.21,na=1-q.smoothstep(X,.28,.68);se.position.set(ie?0:Math.sin(G*6.5)*.004,hn+pn*.42*Pt,ie?0:Math.cos(G*7)*.004),se.scale.set(.25*tt,.29*tt*Math.max(.32,Pt),1),oe.opacity=Math.min(oa,oa*Math.min(fe,1.15)*ve*me*na),se.visible=oe.opacity>.01}else if(Fe&&J&&!ke){const ve=te($e);$.color.copy(Be),$.distance=.72,$.intensity=(l?.06:.11)*ve*me,Ke(0,.045,0),at=.06*ve*me,M.emissiveIntensity=.1*ve*me,A.emissiveIntensity=.07*ve*me,se.visible=!1}else{$.intensity=0,at=0;const ve=J&&(Fe||X>.5)?.08*et*q.smoothstep(X,.5,.68):0;M.emissiveIntensity=ve,A.emissiveIntensity=ve*.5,se.visible=!1}T.uTime.value=G,T.uIntensity.value=at,T.uReducedMotion.value=Se;const Bo=at>.003;if(b.visible=Bo&&!l,F.visible=Bo,ht){je||(Ae+=re);const ve=Re(X);be.uSteamAge.value=Ae,be.uStrength.value=ve,be.uWarmTint.value=0,be.uReducedMotion.value=Se,Ae>=fo||!J?(ht=!1,be.uStrength.value=0,St.visible=!1):St.visible=ve>.002}if(Fe&&!je&&($e+=re,$e>=Ge&&(Fe=!1,gt.visible=!1)),je)_e=J?Ve(X)*xe():0,Te=J?Ye(X)*Ce():0;else{J&&(Fe||X>=.8)?ze=Math.max(ze+re,Fe?$e:0):(!J||X<=.5)&&(ze=0);const ve=J?Ve(X)*xe():0,Ot=ve<_e?12:4.6;_e+=(ve-_e)*(1-Math.exp(-Ot*re));const en=J?Ye(X)*Ce():0,qe=en<Te?11:3.6;Te+=(en-Te)*(1-Math.exp(-qe*re))}Ue.uWarmTint.value=0,Ue.uTime.value=je?Math.max(0,Ae):G,Ue.uStrength.value=_e,Ue.uReducedMotion.value=Se,It.visible=_e>.006,We.uTime.value=je?Math.max(0,Ae):G,We.uIntensity.value=Te,We.uReducedMotion.value=Se,mt.visible=!l&&Te>.008;const zt=Fe?Math.max($e,ze):X>.5?ze:0,Zt=q.clamp(zt/Ge,0,1);let $t=0,ro=0;if(J){if(he&&X<=.52)$t=.58+.42*Math.min(fe,1),ro=0;else if(X>.52||Fe){const ve=te(zt),Ot=1-q.smoothstep(zt,Ge*.95,Ge*1.55);$t=.88*ve*Ot,ro=Zt}}else ye&&($t=.24*Math.max(0,1-X*.85),ro=.55);je?At=$t:At+=($t-At)*(1-Math.exp(-3.6*re)),Qe.uIntensity.value=At,Qe.uCoolProgress.value=ro,Qe.uTime.value=G,Qe.uReducedMotion.value=Se,Vo.visible=At>.008,Pe(At);const Tn=te(zt),Cn=1-q.smoothstep(zt,Ge*.92,Ge*1.5),jo=J&&X>.46?j(X)*Tn*Cn:0;Ne.uIntensity.value=jo,Ne.uCoolProgress.value=Zt,Ne.uTime.value=G,Ne.uReducedMotion.value=Se,to.visible=jo>.006;const Jo=Oe(X);Po.uniforms.uIntensity.value=Jo,gt.visible=J&&Fe&&Jo>.004&&Zt<.998;const Rn=ye?Math.max(0,1-X*1.4):0;Qt+=(Rn-Qt)*(1-Math.exp(-5*re)),So.uTime.value=G,So.uStrength.value=Qt,So.uReducedMotion.value=Se,Gn.visible=Qt>.005,ye&&(H.uTime.value=G,H.uReducedMotion.value=Se)},Ct=()=>{if(!De){De=!0,h(),typeof document<"u"&&document.removeEventListener("visibilitychange",io),_t(),oo=null,Io=!1,i.visible=!1,$.intensity=0,le||$.dispose(),m.normalMap=null,S.map=null,S.emissiveMap=null,I.map=null,I.emissiveMap=null,A.normalMap=null,A.emissiveMap=null,_.normalMap=null,M.map=null,M.emissiveMap=null,M.normalMap=null,D.map=null,R.map=null,L.map=null,oe.map=null,Kt.map=null,Kt.normalMap=null,U.uNoiseTex.value=null,T.uNoiseTex.value=null,k.uNoiseTex.value=null,H.uNoiseTex.value=null,ct.uNoiseTex.value=null,ut.uNoiseTex.value=null,be.uNoiseTex.value=null,Ue.uNoiseTex.value=null,We.uNoiseTex.value=null,Qe.uNoiseTex.value=null,Ne.uNoiseTex.value=null,So.uNoiseTex.value=null;for(const P of new Set(d))P.dispose();for(const P of new Set(y))P.dispose();for(const P of new Set(g))P.dispose();i.clear(),d.length=0,y.length=0,g.length=0,Eo.length=0,go.length=0}},pt=()=>ze;return Qo(64),{group:i,setVisible:Ms,setBlanketDrape:Ts,triggerSteamPuff:ea,setSmotherAge:Kn,getPostSmotherAge:pt,setScenario:_n,setZoneStation:qn,setPixelRatio:ws,setViewportMobile:As,setEmberVisible:_s,setEmberScale:Js,stepClothPrewarm:Ko,isClothPrewarmed:xt,getWorldFeatureAnchors:Xn,update:ta,dispose:Ct}}function yc(i,a,n,e){const o=ar();let t=!1;const f=new Do;f.name="Kitchen_FireCooktop_Rig",f.position.set(0,0,Bl),f.visible=!1;const c=mc(o),r=ir(f,o,c,a),s=lr(f,o,c),u=rr(f,o,c,a,()=>t),v=cr(f,o,c,e),h=ur(f,o,c),l=fr(f,o,c),d=mr(f,o,c),y=dr(f,o,c,i,l.coolEmberUniforms);return hr(f,o,c,r,s,u,v,h,l,d,y,()=>t,()=>{t=!0})}async function Sc(i,a,n,e,o){const f=fc(typeof o=="function"?o:uc,2.5),c=ar();let r=!1;const s=new Do;s.name="Kitchen_FireCooktop_Rig",s.position.set(0,0,Bl),s.visible=!1;try{const u=await dc(c,f),v=ir(s,c,u,a);await f(!0);const h=lr(s,c,u);await f(!0);const l=rr(s,c,u,a,()=>r);await f();const d=cr(s,c,u,e);await f(!0);const y=ur(s,c,u);await f();const g=fr(s,c,u);await f();const p=mr(s,c,u);await f(!0);const m=dr(s,c,u,i,g.coolEmberUniforms);return await f(!0),hr(s,c,u,v,h,l,d,y,g,p,m,()=>r,()=>{r=!0})}catch(u){throw r=!0,c.disposeAll(),s.clear(),u}}export{yc as createFireCooktopRig,Sc as createFireCooktopRigAsync};
