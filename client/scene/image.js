// Image finale : rendu en grande plage de lumière, halo des sources vives, puis développement (contraste, couleurs).
import * as T from 'three';

const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const passe = (uniforms, fs) => new T.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: `varying vec2 u;${fs}`, depthTest: false, depthWrite: false, toneMapped: false });
const cible = (w, h, o = {}) => new T.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: T.HalfFloatType, depthBuffer: false, ...o });

export class Image3D {
  /** halo : nombre de réductions du halo lumineux (0 : aucun) ; lissage : échantillons par pixel. */
  constructor(r, { halo, lissage }) {
    this.r = r; this.halo = halo; this.lissage = lissage; this.ok = r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'); r.toneMapping = this.ok ? T.NoToneMapping : T.NeutralToneMapping;
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new T.Mesh(new T.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.sc = new T.Scene(); this.sc.add(this.quad); this.c = []; this.expo = 1;
    this.mBas = passe({ t: { value: null }, px: { value: new T.Vector2() }, seuil: { value: 0 } }, `uniform sampler2D t;uniform vec2 px;uniform float seuil;vec3 g(vec2 o){vec3 c=min(texture2D(t,u+o*px).rgb,vec3(24.));if(seuil>0.){float l=max(c.r,max(c.g,c.b));c*=smoothstep(seuil,seuil*2.2,l);}return c;}void main(){gl_FragColor=vec4((g(vec2(0.))*4.+g(vec2(-1.))+g(vec2(1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.)))/8.,1.);}`);
    this.mHaut = passe({ t: { value: null }, px: { value: new T.Vector2() } }, 'uniform sampler2D t;uniform vec2 px;vec3 g(float x,float y){return texture2D(t,u+vec2(x,y)*px).rgb;}void main(){gl_FragColor=vec4((g(-2.,0.)+g(2.,0.)+g(0.,2.)+g(0.,-2.)+2.*(g(-1.,1.)+g(1.,1.)+g(1.,-1.)+g(-1.,-1.)))/12.,1.);}'); this.mHaut.blending = T.AdditiveBlending; this.mHaut.transparent = true;
    // Développement : courbe douce qui garde les couleurs vives, ombres un peu plus denses, bords légèrement assombris
    this.mFin = passe({ t: { value: null }, b: { value: null }, halo: { value: 0 }, expo: { value: 1 }, sat: { value: 1.08 }, rap: { value: 1 }, temps: { value: 0 }, gout: { value: 0 }, flou: { value: 0 }, nez: { value: 0 } }, `uniform sampler2D t,b;uniform float halo,expo,sat,rap,temps,gout,flou,nez;
      float al(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
      // Gouttes sur l'objectif : elles se posent, grossissent et filent vers le haut ; petites et espacées, la route reste lisible
      vec2 goutte(vec2 q,float n,float s){vec2 g=q*n;float c=floor(g.x),v=.05+.1*al(vec2(c,s));g.y-=temps*v*n*.25;vec2 i=floor(g),f=fract(g)-.5;float h=al(i+s),t=fract(temps*.22+h*7.);if(h>.42*gout)return vec2(0.);vec2 o=f-(vec2(al(i+3.+s),al(i+9.+s))-.5)*.5;float r=.07+.13*al(i+5.+s),k=length(o*vec2(1.,.8))/r;return k<1.?-o*(1.-k*k)*smoothstep(0.,.08,t)*smoothstep(1.,.75,t)*.9*(1./n)*3.:vec2(0.);}
      vec3 courbe(vec3 c){float x=min(c.r,min(c.g,c.b)),o=x<.08?x-6.25*x*x:.04;c-=o;float p=max(c.r,max(c.g,c.b));if(p<.72)return c;float d=.28,n=1.-d*d/(p+d-.72);c*=n/p;return mix(c,vec3(n),1.-1./(.15*(p-n)+1.));}
      void main(){vec2 w=u;if(gout>.01){vec2 q=u*vec2(rap,1.);vec2 d=goutte(q,9.,1.)+goutte(q,17.,5.);w=clamp(u+d/vec2(rap,1.),.001,.999);}vec3 c=texture2D(t,w).rgb;
      // Vitesse : seuls les bords de l'image filent, le centre (la route devant) reste net
      if(flou>.01){vec2 e=w-.5;float m=flou*.022*smoothstep(.26,.66,length(e*vec2(1.,.85)))*mix(1.,smoothstep(.12,.34,w.y),nez);for(int i=1;i<7;i++)c+=min(texture2D(t,w-e*m*float(i)/3.).rgb,vec3(6.));c/=7.;}if(halo>0.)c+=texture2D(b,u).rgb*halo;vec2 q=(u-.5)*vec2(min(rap,1.5),1.);c*=expo*(1.-.24*smoothstep(.35,1.1,length(q)));c=courbe(max(c,0.));
      float l=dot(c,vec3(.2126,.7152,.0722));c=max(mix(vec3(l),c,sat),0.);c=mix(c,c*c*(3.-2.*c),.22);c=mix(c*12.92,1.055*pow(c,vec3(.41667))-.055,step(.0031308,c));
      c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;gl_FragColor=vec4(c,1.);}`);
  }
  taille(w, h) {
    if (!this.ok || (this.w === w && this.h === h)) return; this.w = w; this.h = h; this.liberer(); this.rt = cible(w, h, { depthBuffer: true, samples: this.lissage });
    for (let k = 0, a = w, b = h; k < this.halo; k++) { a = Math.ceil(a / 2); b = Math.ceil(b / 2); this.c.push(cible(a, b)); }
  }
  liberer() { this.rt?.dispose(); for (const x of this.c) x.dispose(); this.c = []; }
  passer(m, vers) { this.quad.material = m; this.r.setRenderTarget(vers); this.r.render(this.sc, this.cam); }
  rendre(scene, cam) {
    const r = this.r; if (!this.ok) { r.toneMappingExposure = this.expo; r.render(scene, cam); return; }
    r.setRenderTarget(this.rt); r.render(scene, cam); const M = this.mFin.uniforms, C = this.c, auto = r.autoClear; r.autoClear = false;
    if (C.length) {
      let s = this.rt; for (const [k, x] of C.entries()) { const m = this.mBas.uniforms; m.t.value = s.texture; m.px.value.set(1 / s.width, 1 / s.height); m.seuil.value = k ? 0 : 1.05; this.passer(this.mBas, x); s = x; }
      for (let k = C.length - 1; k > 0; k--) { const m = this.mHaut.uniforms; m.t.value = C[k].texture; m.px.value.set(1 / C[k].width, 1 / C[k].height); this.passer(this.mHaut, C[k - 1]); } M.b.value = C[0].texture;
    }
    M.t.value = this.rt.texture; M.halo.value = C.length ? 0.16 : 0; M.expo.value = this.expo; M.rap.value = this.w / this.h; this.passer(this.mFin, null); r.autoClear = auto;
  }
}
