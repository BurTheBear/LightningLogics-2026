import{B as O,V as p,M as I,P as H,C as _,a as G,b as k,c as j,W as L,H as N,S as q,U as E}from"./three-core-C9FGKQpY.js";const S=new p;function x(F,v,s,i,m,a){const y=2*Math.PI*m/4,d=Math.max(a-2*m,0),e=Math.PI/4;S.copy(v),S[i]=0,S.normalize();const h=.5*y/(y+d),l=1-S.angleTo(F)/e;return Math.sign(S[s])===1?l*h:d/(y+d)+h+h*(1-l)}class K extends O{constructor(v=1,s=1,i=1,m=2,a=.1){if(m=m*2+1,a=Math.min(v/2,s/2,i/2,a),super(1,1,1,m,m,m),m===1)return;const y=this.toNonIndexed();this.index=null,this.attributes.position=y.attributes.position,this.attributes.normal=y.attributes.normal,this.attributes.uv=y.attributes.uv;const d=new p,e=new p,h=new p(v,s,i).divideScalar(2).subScalar(a),l=this.attributes.position.array,f=this.attributes.normal.array,n=this.attributes.uv.array,M=l.length/6,t=new p,g=.5/m;for(let o=0,r=0;o<l.length;o+=3,r+=2)switch(d.fromArray(l,o),e.copy(d),e.x-=Math.sign(e.x)*g,e.y-=Math.sign(e.y)*g,e.z-=Math.sign(e.z)*g,e.normalize(),l[o+0]=h.x*Math.sign(d.x)+e.x*a,l[o+1]=h.y*Math.sign(d.y)+e.y*a,l[o+2]=h.z*Math.sign(d.z)+e.z*a,f[o+0]=e.x,f[o+1]=e.y,f[o+2]=e.z,Math.floor(o/M)){case 0:t.set(1,0,0),n[r+0]=x(t,e,"z","y",a,i),n[r+1]=1-x(t,e,"y","z",a,s);break;case 1:t.set(-1,0,0),n[r+0]=1-x(t,e,"z","y",a,i),n[r+1]=1-x(t,e,"y","z",a,s);break;case 2:t.set(0,1,0),n[r+0]=1-x(t,e,"x","z",a,v),n[r+1]=x(t,e,"z","x",a,i);break;case 3:t.set(0,-1,0),n[r+0]=1-x(t,e,"x","z",a,v),n[r+1]=1-x(t,e,"z","x",a,i);break;case 4:t.set(0,0,1),n[r+0]=1-x(t,e,"x","y",a,v),n[r+1]=1-x(t,e,"y","x",a,s);break;case 5:t.set(0,0,-1),n[r+0]=x(t,e,"x","y",a,v),n[r+1]=1-x(t,e,"y","x",a,s);break}}}class A extends I{constructor(v,s={}){super(v),this.isReflector=!0,this.type="Reflector",this.forceUpdate=!1,this.camera=new H;const i=this,m=s.color!==void 0?new _(s.color):new _(8355711),a=s.textureWidth||512,y=s.textureHeight||512,d=s.clipBias||0,e=s.shader||A.ReflectorShader,h=s.multisample!==void 0?s.multisample:4,l=new G,f=new p,n=new p,M=new p,t=new k,g=new p(0,0,-1),o=new j,r=new p,w=new p,z=new j,R=new k,u=this.camera,P=new L(a,y,{samples:h,type:N}),W=new q({name:e.name!==void 0?e.name:"unspecified",uniforms:E.clone(e.uniforms),fragmentShader:e.fragmentShader,vertexShader:e.vertexShader});W.uniforms.tDiffuse.value=P.texture,W.uniforms.color.value=m,W.uniforms.textureMatrix.value=R,this.material=W,this.onBeforeRender=function(c,C,U){if(n.setFromMatrixPosition(i.matrixWorld),M.setFromMatrixPosition(U.matrixWorld),t.extractRotation(i.matrixWorld),f.set(0,0,1),f.applyMatrix4(t),r.subVectors(n,M),r.dot(f)>0===!0&&this.forceUpdate===!1)return;r.reflect(f).negate(),r.add(n),t.extractRotation(U.matrixWorld),g.set(0,0,-1),g.applyMatrix4(t),g.add(M),w.subVectors(n,g),w.reflect(f).negate(),w.add(n),u.position.copy(r),u.up.set(0,1,0),u.up.applyMatrix4(t),u.up.reflect(f),u.lookAt(w),u.far=U.far,u.updateMatrixWorld(),u.projectionMatrix.copy(U.projectionMatrix),R.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),R.multiply(u.projectionMatrix),R.multiply(u.matrixWorldInverse),R.multiply(i.matrixWorld),l.setFromNormalAndCoplanarPoint(f,n),l.applyMatrix4(u.matrixWorldInverse),o.set(l.normal.x,l.normal.y,l.normal.z,l.constant);const b=u.projectionMatrix;z.x=(Math.sign(o.x)+b.elements[8])/b.elements[0],z.y=(Math.sign(o.y)+b.elements[9])/b.elements[5],z.z=-1,z.w=(1+b.elements[10])/b.elements[14],o.multiplyScalar(2/o.dot(z)),b.elements[2]=o.x,b.elements[6]=o.y,b.elements[10]=o.z+1-d,b.elements[14]=o.w,i.visible=!1;const D=c.getRenderTarget(),V=c.xr.enabled,B=c.shadowMap.autoUpdate;c.xr.enabled=!1,c.shadowMap.autoUpdate=!1,c.setRenderTarget(P),c.state.buffers.depth.setMask(!0),c.autoClear===!1&&c.clear(),c.render(C,u),c.xr.enabled=V,c.shadowMap.autoUpdate=B,c.setRenderTarget(D);const T=U.viewport;T!==void 0&&c.state.viewport(T),i.visible=!0,this.forceUpdate=!1},this.getRenderTarget=function(){return P},this.dispose=function(){P.dispose(),i.material.dispose()}}}A.ReflectorShader={name:"ReflectorShader",uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null}},vertexShader:`
		uniform mat4 textureMatrix;
		varying vec4 vUv;

		#include <common>
		#include <logdepthbuf_pars_vertex>

		void main() {

			vUv = textureMatrix * vec4( position, 1.0 );

			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

			#include <logdepthbuf_vertex>

		}`,fragmentShader:`
		uniform vec3 color;
		uniform sampler2D tDiffuse;
		varying vec4 vUv;

		#include <logdepthbuf_pars_fragment>

		float blendOverlay( float base, float blend ) {

			return( base < 0.5 ? ( 2.0 * base * blend ) : ( 1.0 - 2.0 * ( 1.0 - base ) * ( 1.0 - blend ) ) );

		}

		vec3 blendOverlay( vec3 base, vec3 blend ) {

			return vec3( blendOverlay( base.r, blend.r ), blendOverlay( base.g, blend.g ), blendOverlay( base.b, blend.b ) );

		}

		void main() {

			#include <logdepthbuf_fragment>

			vec4 base = texture2DProj( tDiffuse, vUv );
			gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );

			#include <tonemapping_fragment>
			#include <colorspace_fragment>

		}`};export{K as R,A as a};
