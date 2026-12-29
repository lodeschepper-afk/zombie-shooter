// The slapstick look of a realistic model: heart underwear, soot and a shirt in the player's colour. Works on any standard material.
import * as THREE from 'three';
export const HEARTS = `float heart(vec2 p){p=(fract(p)-.5)*2.6;p.y-=.25;return smoothstep(.95,.75,p.x*p.x+pow(p.y-.6*sqrt(abs(p.x)),2.));}`;
/** mode 'person' or 'animal'; box: smallest and largest corner of the resting shape. */
export function gag(mat, mode, box, extra = '') {
  const u = { uBare: { value: 0 }, uSoot: { value: 0 }, uTint: { value: new THREE.Color('#ffffff') }, uSkin: { value: new THREE.Color('#e0a488') }, uLo: { value: box.min }, uSz: { value: box.getSize(new THREE.Vector3()) } };
  mat.customProgramCacheKey = () => mode + extra;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); const P = mode === 'person';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vB;${P ? 'attribute vec2 aK;varying vec2 vK;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvB=position;${P ? 'vK=aK;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vB;${P ? 'varying vec2 vK;' : ''}uniform float uBare,uSoot;uniform vec3 uTint,uSkin,uLo,uSz;${HEARTS}`)
      .replace('#include <map_fragment>', P ? `vec4 tx=texture2D(map,vMapUv);float K=floor(vK.x+.5);diffuseColor=vec4(tx.rgb,1.);
        if(K==3.&&tx.a<.17)discard;
        if(K==1.){if(tx.a>.75)diffuseColor.rgb*=uTint;else if(uBare>.5&&vB.y<1.2){float l=dot(tx.rgb,vec3(.33));if(vB.y>.74&&vB.y<1.06){float h=heart(vec2(atan(vB.x,vB.z)*2.2,vB.y*13.+.2));diffuseColor.rgb=mix(vec3(.86),vec3(.72,.02,.06),h);}else if(vB.y<=.74)diffuseColor.rgb=uSkin*(.8+.4*smoothstep(0.,.4,l));}}
        diffuseColor.rgb*=mix(1.,K==4.?.8:.09,uSoot);`
        : `#include <map_fragment>\nvec3 q=(vB-uLo)/uSz;${extra}
        if(uBare>.5){float l=dot(diffuseColor.rgb,vec3(.33));vec3 c=vec3(.80,.47,.38)*(.82+.3*smoothstep(0.,.5,l));PANTS diffuseColor.rgb=c;}
        diffuseColor.rgb*=mix(1.,.07,uSoot);`)
      .replace('#include <roughnessmap_fragment>', P ? 'float roughnessFactor=mix(vK.y,1.,uSoot);' : '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,1.,uSoot);');
    s.fragmentShader = s.fragmentShader.replace('PANTS', mat.userData.pants || '');
  };
  return u;
}
