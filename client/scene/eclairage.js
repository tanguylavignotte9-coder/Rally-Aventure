// Lumière commune à tous les matériaux : phares des voitures proches, feuillages éclairés à contre-jour.
// Les phares ne sont pas des lampes de Three.js : une lampe rasante laisse la route noire, et le grain du sol y brûle.
import * as T from 'three';

export const NB_PHARES = 4;
/** Valeurs partagées par tous les matériaux, mises à jour une fois par image. */
export const U = { phN: { value: 0 }, phP: { value: Array.from({ length: NB_PHARES }, () => new T.Vector3()) }, phD: { value: Array.from({ length: NB_PHARES }, () => new T.Vector3(1, 0, 0)) }, phC: { value: new T.Color('#fff0d2') }, solC: { value: new T.Color() }, hum: { value: 0 }, eau: { value: 0 }, tps: { value: 0 }, cielH: { value: new T.Color() }, cielB: { value: new T.Color() }, nuaF: { value: 0 }, nuaD: { value: new T.Vector2() } };
/** Taille d'une case de nuage en mètres, et nombre de cases avant répétition. */
const NUAGE = 340, CYCLE = 64;
/** Ombres des nuages : force (0 à 1), origine du monde affiché et dérive. */
export function ombrer(force, ox, oz, vx, vz) { const m = (x) => ((x / NUAGE) % CYCLE + CYCLE) % CYCLE; U.nuaF.value = force; U.nuaD.value.set(m(ox - vx), m(oz - vz)); }

/** Phares vus dans l'air (poussière, pluie) : même faisceau, sans notion de surface. Position dans le repère de la caméra. */
export const FAISCEAU = `uniform int phN;uniform vec3 phP[${NB_PHARES}],phD[${NB_PHARES}],phC;
vec3 faisceau(vec3 p){float s=0.;for(int i=0;i<${NB_PHARES};i++){if(i>=phN)break;vec3 r=p-phP[i];float d=length(r);r/=max(d,.01);float c=dot(r,phD[i]);s+=(.3*smoothstep(.6,.95,c)+.7*smoothstep(.92,.995,c))*exp(-d*.028)*smoothstep(0.,2.5,d)*(1.+.8*pow(max(dot(r,-normalize(p)),0.),4.));}return phC*s;}`;
const DECL = `#include <common>\nuniform int phN;uniform vec3 phP[${NB_PHARES}],phD[${NB_PHARES}],phC,solC;uniform float nuaF;uniform vec2 nuaD;
float nh(vec2 p){p=mod(p,${CYCLE}.);return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float nn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(nh(i),nh(i+vec2(1,0)),f.x),mix(nh(i+vec2(0,1)),nh(i+vec2(1,1)),f.x),f.y);}
float nuage(vec3 pv){if(nuaF<.01)return 1.;vec2 w=((vec4(pv,0.)*viewMatrix).xyz+cameraPosition).xz/${NUAGE}.+nuaD;return 1.-nuaF*smoothstep(.5,.68,.68*nn(w)+.32*nn(w*3.));}
vec3 phares(vec3 p,vec3 n){float s=0.;for(int i=0;i<${NB_PHARES};i++){if(i>=phN)break;vec3 r=p-phP[i];float d=length(r);if(d>140.)continue;r/=max(d,.01);float c=dot(r,phD[i]);if(c<.6)continue;
s+=(.45*smoothstep(.66,.95,c)+.95*smoothstep(.94,.995,c))*exp(-d*.021)*smoothstep(140.,90.,d)*smoothstep(0.,5.,d)*(.38+.62*max(dot(n,-r),0.));}return phC*s;}`;

/** Ajoute l'éclairage commun à un matériau. À appeler après ses propres réglages de shader. */
export function eclairer(m, { feuille = 0, herbe = false } = {}) {
  const avant = m.onBeforeCompile, cle = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    avant?.call(m, s, r); Object.assign(s.uniforms, U);
    let f = s.fragmentShader.replace('#include <common>', DECL).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nfloat ombN=nuage(-vViewPosition);reflectedLight.directDiffuse*=ombN;reflectedLight.directSpecular*=ombN;reflectedLight.directDiffuse+=diffuseColor.rgb*(phares(-vViewPosition,nonPerturbedNormal)${feuille ? `+solC*ombN*${feuille.toFixed(2)}` : ''});`);
    // Un brin d'herbe est éclairé pareil des deux côtés : sans cela, une moitié des brins est noire
    if (herbe) f = f.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;');
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `${cle}|ec${feuille}${herbe}`; return m;
}
const v = new T.Vector3();
/** Phares des voitures les plus proches de la caméra. liste : groupes 3D des voitures. */
export function allumer(liste, cam, nuit, nb) {
  U.phC.value.set('#fff0d2').multiplyScalar(1.5 * nuit); let n = 0; if (nuit > 0.05) {
    const L = liste.map((g) => [g.position.distanceTo(cam.position), g]).filter((x) => x[0] < 380).sort((a, b) => a[0] - b[0]);
    for (const [, g] of L.slice(0, Math.min(nb, NB_PHARES))) { g.updateMatrixWorld(); U.phP.value[n].copy(v.set(1.6, 1.15, 0).applyMatrix4(g.matrixWorld)).applyMatrix4(cam.matrixWorldInverse); U.phD.value[n].copy(v.set(1, -0.045, 0).transformDirection(g.matrixWorld)).transformDirection(cam.matrixWorldInverse); n++; }
  } U.phN.value = n;
}
