// Matières du sol et de la route : une seule texture calculée, dosée selon l'endroit (terre, sable, herbe, roche, sel, goudron).
import * as T from 'three';
import { hash2, lerp, clamp } from '/shared/rng.js';
import { eclairer, U, NB_PHARES } from './eclairage.js';

/** Dosage par région, dans l'ordre sable, herbe, roche, sel ; le reste est de la terre. */
const DOSES = { dunes: [1, 0, 0, 0], piste: [0.45, 0, 0.1, 0], rocaille: [0.1, 0, 0.5, 0], montagne: [0, 0.75, 0.12, 0], oued: [0.25, 0, 0.15, 0], chott: [0.05, 0, 0, 0.9], savane: [0, 0.6, 0, 0], foret: [0, 0.9, 0, 0], plaine: [0, 1, 0, 0] };
export function dose(id, id2, t, pente, neige) { const a = DOSES[id], b = DOSES[id2], m = a.map((x, k) => lerp(x, b[k], t)), p = pente * 0.85; m[0] *= 1 - p * 0.5; m[1] *= 1 - p; m[2] = lerp(m[2], 1, p * (1 - m[0])); return m.map((x) => x * (1 - neige)); }
/** Gravillons par surface de route (sable, piste, cailloux, terre, sel, goudron). */
export const GRAVIER = [0.12, 0.6, 1, 0.42, 0.25, 0];

/** Canaux : R grain, G cailloux, B rides de sable, A craquelures. Tout se répète sans raccord. */
export function textureMatieres(N) {
  const D = new Uint8Array(N * N * 4), mod = (q, n) => ((q % n) + n) % n;
  const bruit = (x, y, n, s) => { const a = (x / N) * n, b = (y / N) * n, i = Math.floor(a), j = Math.floor(b); let u = a - i, v = b - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return lerp(lerp(hash2(mod(i, n), mod(j, n), s), hash2(mod(i + 1, n), mod(j, n), s), u), lerp(hash2(mod(i, n), mod(j + 1, n), s), hash2(mod(i + 1, n), mod(j + 1, n), s), u), v); };
  const cases = (n, s) => Array.from({ length: n * n }, (_, k) => [hash2(k, 1, s), hash2(k, 2, s), hash2(k, 3, s)]), nC = 44, nF = 13, C = cases(nC, 61), F = cases(nF, 62);
  for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
    const b1 = bruit(x, y, 8, 1), b2 = bruit(x, y, 24, 2), b3 = bruit(x, y, 70, 3), b4 = bruit(x, y, Math.min(170, N >> 1), 4);
    let a = (x / N) * nC, b = (y / N) * nC, i = Math.floor(a), j = Math.floor(b), c = 0; for (let q = -1; q <= 1; q++) for (let r = -1; r <= 1; r++) { const e = C[mod(j + r, nC) * nC + mod(i + q, nC)]; if (e[2] < 0.42) continue; const R = 0.18 + 0.42 * (e[2] - 0.42) / 0.58, d = Math.hypot(a - i - q - e[0], (b - j - r - e[1]) * (0.8 + 0.5 * e[0])) / R + (b3 - 0.5) * 0.35; if (d < 1) c = Math.max(c, Math.sqrt(1 - d * d) * (0.55 + 0.45 * e[0])); }
    const wx = x + (b2 - 0.5) * 26, wy = y + (b1 - 0.5) * 30; a = (wx / N) * nF; b = (wy / N) * nF; i = Math.floor(a); j = Math.floor(b); let f1 = 9, f2 = 9; for (let q = -1; q <= 1; q++) for (let r = -1; r <= 1; r++) { const e = F[mod(j + r, nF) * nF + mod(i + q, nF)], d = Math.hypot(a - i - q - e[0], b - j - r - e[1]); if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; }
    const ride = 0.5 + 0.5 * Math.sin(6.28318 * ((y / N) * 26 + (x / N) * 5 + 1.5 * b1 + 0.55 * b2)), O = [0.32 * b1 + 0.28 * b2 + 0.22 * b3 + 0.18 * b4, c, ride ** 1.4 * (0.45 + 0.55 * bruit(x, y, 5, 7)), clamp((f2 - f1) * 3.2, 0, 1)];
    for (let k = 0; k < 4; k++) D[o + k] = Math.round(clamp(O[k], 0, 1) * 255);
  }
  const t = new T.DataTexture(D, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// Échelles .2 et 3.6 : entières sur une tuile (40 répétitions) comme sur une tranche de route (25), donc sans couture
const SOL = `
uniform sampler2D tM;uniform float hum,eau,tps;uniform vec3 cielH,cielB;
vec4 tex(vec2 p){return texture2D(tM,p);}
float hSol(vec2 p,vec4 w){vec4 a=tex(p),c=tex(p*3.6);float te=max(0.,1.-w.x-w.y-w.z-w.w);return te*(.025*a.r+.05*a.g+.008*c.r)+w.x*(.045*a.b+.012*c.r)+w.y*(.05*a.r+.035*c.r)+w.z*(.06*smoothstep(0.,.35,a.a)+.05*a.r+.01*c.g)+w.w*(.012*c.r+.012*a.r);}
vec3 cSol(vec3 k,vec2 p,vec4 w){vec4 a=tex(p),b=tex(p.yx*.2+.37),c=tex(p*3.6);float te=max(0.,1.-w.x-w.y-w.z-w.w),g=a.r-.5,G=b.r-.5;
vec3 o=te*k*(1.+.7*g+.75*G)*mix(1.,.86+.5*c.r,smoothstep(.15,.5,a.g));
o+=w.x*k*(.97+.16*(a.b-.35)+.28*G+.22*(c.r-.5));
float br=smoothstep(.36,.64,.55*c.r+.45*a.r);vec3 v=k*mix(vec3(.62,.66,.6),vec3(1.14,1.13,1.1),br)*(1.+.7*G);v=mix(v,k*vec3(1.3,1.08,.8),smoothstep(.03,.2,G)*.28);o+=w.y*v;
o+=w.z*k*(1.02+.9*G+.6*g)*mix(.66,1.,smoothstep(.0,.26,a.a))*mix(1.,1.18,smoothstep(.2,.6,c.g));
o+=w.w*k*(1.+.25*G+.18*g)*mix(1.12,1.,smoothstep(.0,.16,b.a))*mix(.93,1.,smoothstep(.0,.06,b.a));return o;}
vec3 bosseler(vec3 n,float h,float hx,float hy,float f){vec3 p=-vViewPosition,sx=dFdx(p),sy=dFdy(p),r1=cross(sy,n),r2=cross(n,sx);float det=dot(sx,r1);vec3 g=sign(det)*((hx-h)*r1+(hy-h)*r2);return normalize(abs(det)*n-g*f);}`;

/** Sol mouillé : il renvoie le ciel et, la nuit, les phares d'en face. La pluie qui tombe ride les flaques. */
const REFLET = `if(mouille>.01){vec3 vv=normalize(vViewPosition),nr=normalize(mix(normal,nonPerturbedNormal,mouille));
if(eau>.05&&fq>.05){vec2 g=vP*28.,c=floor(g);float k=fract(sin(dot(mod(c,280.),vec2(12.9898,78.233)))*43758.5453),t=fract(tps*1.3+k);vec2 e=fract(g)-.5;float r=length(e);nr=normalize(nr+vec3(e.x,0.,e.y)/max(r,.05)*sin((r-t*.5)*45.)*smoothstep(.16,.0,abs(r-t*.45))*(1.-t)*.16*eau*smoothstep(40.,8.,length(vViewPosition)));}
vec3 rr=reflect(-vv,nr),rw=(vec4(rr,0.)*viewMatrix).xyz;float fr=.03+.97*pow(1.-clamp(dot(nr,vv),0.,1.),5.);vec3 ci=mix(cielB,cielH,1.-exp(-max(rw.y,0.)*4.2));
for(int i=0;i<${NB_PHARES};i++){if(i>=phN)break;vec3 l=phP[i]+vViewPosition;float d=length(l);l/=max(d,.01);float f=max(dot(-l,phD[i]),0.);ci+=phC*pow(max(dot(rr,l),0.),${'mix(60.,300.,fq)'})*smoothstep(.4,.95,f)*4.*exp(-d*.012);}
reflectedLight.directDiffuse*=1.-.6*fq*fr;reflectedLight.indirectDiffuse*=1.-.6*fq*fr;reflectedLight.indirectSpecular+=ci*fr*mouille;}`;
export class Matieres {
  constructor(leger) {
    this.tex = textureMatieres(leger ? 256 : 512); this.leger = leger; const u = { tM: { value: this.tex }, hum: U.hum, eau: U.eau, tps: U.tps, cielH: U.cielH, cielB: U.cielB };
    const std = (o) => new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...o });
    this.sol = this.brancher(std(), u, 'sol', 'attribute vec4 doses;attribute vec2 uvSol;varying vec4 vD;varying vec2 vS;', 'vD=doses;vS=uvSol;', 'varying vec4 vD;varying vec2 vS;', 'diffuseColor.rgb=cSol(diffuseColor.rgb,vS,vD);', 'float fp=smoothstep(110.,15.,length(vViewPosition));if(fp>0.){float h0=hSol(vS,vD);normal=bosseler(normal,h0,hSol(vS+dFdx(vS),vD),hSol(vS+dFdy(vS),vD),fp);}');
    const decl = 'varying vec4 vD,vR;varying vec2 vS,vP;varying vec3 vT;', flaque = (g) => `
// Flaques : dans les creux et les traces, plus nombreuses quand le sol est plus mouillé ; le sable les boit
float flaque(vec2 p){float s=smoothstep(.35,.85,hum);return s*(1.-.85*vD.x)*smoothstep(.0,.07,tex(p.yx*.2+.37).r+${g ? '0.' : '.07*orn()'}+.12*(tex(p).r-.5)-(${g ? '.7' : '.68'}-.1*s));}`;
    // vR : écart à la trajectoire (m), position en travers (-1 à 1), gravier, éloignement du bord (0 chaussée, 1 terrain)
    this.route = [false, true].map((g) => this.brancher(std({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: g ? 0.88 : 1 }), u, g ? 'goudron' : 'chemin', 'attribute vec4 doses,piste;attribute vec2 uvSol;attribute vec3 terrain;' + decl, 'vD=doses;vR=piste;vS=uvSol;vP=uv;vT=terrain;', decl + (g ? `
float raie(float x,float l){float f=fwidth(x);return smoothstep(l+f,l,abs(x));}
float hRoute(vec2 p){return .006*tex(p*3.6).r+.004*tex(p).r;}
vec3 cRoute(vec3 k){vec4 a=tex(vP),b=tex(vP.yx*.2+.37),c=tex(vP*3.6);float use=exp(-pow((abs(vR.x)-.85)/.45,2.));
vec3 o=k*(.86+.5*(c.r-.5)+.4*(b.r-.5))*(1.-.12*use);o*=mix(.95,1.,smoothstep(.44,.47,b.r+.1*(a.r-.5)));o*=1.-.55*smoothstep(.05,.0,a.a)*smoothstep(.5,.62,b.r);
float m=vP.x*10.,pl=max(raie(abs(vR.y)-.9,.011),raie(m,.075)*step(fract(vP.y*1.),.42));return mix(o,vec3(.74,.73,.69),pl*smoothstep(.3,.5,a.r+.35*c.r)*.92);}${flaque(true)}` : `
float orn(){return exp(-pow((abs(vR.x)-.85)/.36,2.));}
float cail(vec2 p,out float t){vec4 a=tex(p*2.2),c=tex(p*5.6);float dens=vR.z*(.42+.85*smoothstep(.5,.95,abs(vR.y))+.3*smoothstep(1.8,3.4,abs(vR.x)))*(1.-.9*orn());t=fract(a.r*7.+c.r*3.);return max(smoothstep(1.02-dens*.8,1.2-dens*.8,a.g+.25)*a.g,.45*smoothstep(1.05-dens*.75,1.3-dens*.75,c.g+.2)*c.g);}
float hRoute(vec2 p){float t;return .019*cail(p,t)+.022*tex(p).r+.008*tex(p*3.6).r;}
vec3 cRoute(vec3 k){vec4 a=tex(vP),b=tex(vP.yx*.2+.37),c=tex(vP*3.6);float t,q=cail(vP,t),r=orn();vec3 o=k*(1.02+.55*(a.r-.5)+.6*(b.r-.5)+.35*(c.r-.5));o*=1.-.13*r;o*=1.+.13*exp(-vR.x*vR.x*5.);
o=mix(o,mix(k,vec3(dot(k,vec3(.33))),.45)*(.78+.55*t),smoothstep(.05,.4,q)*.6);return o;}${flaque(false)}`),
      `float bo=vR.w<=0.?0.:smoothstep(${g ? '.1,.32' : '.2,.8'},vR.w+(tex(vS.yx*.2+.37).r-.5)*${g ? '.35' : '1.5'}+(tex(vS).r-.5)*${g ? '.2' : '1.'});if(vR.w>=1.)bo=1.;vec3 te=cSol(vT,vS,vD);diffuseColor.rgb=mix(cRoute(diffuseColor.rgb),te,bo);
float fq=flaque(vP)*(1.-bo),mouille=max(fq,smoothstep(.12,.7,hum)*(1.-bo)*${g ? '.6' : '.2'});diffuseColor.rgb*=1.-.45*fq;`,
      `float fp=smoothstep(90.,12.,length(vViewPosition));if(fp>0.){float h0=mix(hRoute(vP),hSol(vS,vD),bo),hx=mix(hRoute(vP+dFdx(vP)),hSol(vS+dFdx(vS),vD),bo),hy=mix(hRoute(vP+dFdy(vP)),hSol(vS+dFdy(vS),vD),bo);normal=bosseler(normal,h0,hx,hy,fp*(1.-.9*mouille));}`, REFLET));
    this.obstacle = this.brancher(std({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), u, 'obstacle', 'varying vec2 vP;', 'vP=uv;', 'varying vec2 vP;', 'vec4 ao=tex(vP);diffuseColor.rgb*=.98+.6*(ao.r-.5)+.35*(tex(vP*3.6).r-.5)+.2*ao.g;', '');
    this.liste = [this.sol, ...this.route, this.obstacle];
  }
  brancher(m, u, cle, dv, cv, df, couleur, relief, reflet = '') {
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${dv}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${cv}`);
      s.fragmentShader = s.fragmentShader.replace('varying vec3 vViewPosition;', '').replace('#include <common>', `#include <common>\nvarying vec3 vViewPosition;${SOL}${df}`).replace('#include <color_fragment>', `#include <color_fragment>\n${couleur}`).replace('#include <normal_fragment_maps>', this.leger ? '' : relief).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${reflet}`); };
    m.customProgramCacheKey = () => `mat-${cle}${this.leger}`; return eclairer(m);
  }
  liberer() { this.tex.dispose(); }
}
