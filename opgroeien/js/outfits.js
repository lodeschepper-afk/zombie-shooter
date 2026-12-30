// What the zombies wear, per place: patients and doctors in the hospital, park people in the park. The bodies stay the same; the shader
// dresses them anew in their resting pose, and a few get something on the head. The grown-ups' map keeps the ordinary clothes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STAGE } from './stage.js';

// pat: 1 pyjama stripes, 2 dotted gown, 3 bands that light up, 4 flowers, 5 checks, 6 wide candy stripes, 7 white coat, 8 running shirt, 9 apron
const MINT = '#9fd3c4', TEAL = '#4f9a98', WHITE = '#e9ebe6', NAVY = '#33475f';
const PLACES = {
  ziekenhuis: {
    shirt: [{ top: '#b9cfe0', ink: '#5f86ad', pat: 1 }, { top: '#d9c9d6', ink: '#a06a8c', pat: 1 }, { top: '#cfdcc0', ink: '#6d9460', pat: 1 }],
    tee: [{ top: TEAL, pants: TEAL, cap: TEAL, mask: '#cfe3e6' }, { top: '#5a7fae', pants: '#5a7fae', cap: '#5a7fae' }, { top: '#8fbf9f', pants: '#8fbf9f', mask: '#e4ece6' }],
    suit: [{ top: WHITE, ink: '#41536b', pants: '#5b7f8a', pat: 7, coat: 0.33 }, { top: WHITE, ink: '#41536b', pants: '#555a61', pat: 7, coat: 0.33, mask: '#a9d2dc' }, { top: WHITE, ink: '#41536b', pants: TEAL, pat: 7, coat: 0.33, cap: TEAL }],
    runner: [{ top: '#dfe8ea', ink: '#6f9bb8', pants: '#dfe8ea', pat: 2, bare: 0.62 }, { top: '#e2e6d6', ink: '#8fa86a', pants: '#e2e6d6', pat: 2, bare: 0.62 }, { top: '#e9dfe2', ink: '#b57f90', pants: '#e9dfe2', pat: 2, bare: 0.62 }],
    brute: [{ top: WHITE, ink: '#6fae9f', pants: '#7fb9ad', shirt: '#7fb9ad', pat: 9, cap: MINT }, { top: WHITE, ink: '#6d8fb4', pants: '#7d9cc0', shirt: '#7d9cc0', pat: 9, mask: '#dfe9ec' }, { top: WHITE, ink: '#6fae9f', pants: '#7fb9ad', shirt: '#7fb9ad', pat: 9 }],
    jacket: [{ top: WHITE, ink: '#4f9a98', pants: WHITE, pat: 7 }, { top: MINT, ink: '#e9ebe6', pants: MINT, pat: 7 }, { top: '#b7c9e2', ink: '#e9ebe6', pants: '#b7c9e2', pat: 7 }],
    boss: [{ top: WHITE, ink: '#41536b', pants: TEAL, shirt: WHITE, long: 1, coat: 0.3, cap: TEAL, mask: '#9ccfd2' }], names: ['The Head Surgeon'], hats: { boss0: 'mirror' },
  },
  park: {
    shirt: [{ top: '#e8842c', ink: '#f4f1d8', pants: '#3f5a3a', pat: 3 }, { top: '#c9d63c', ink: '#f4f1d8', pants: '#3f5a3a', pat: 3 }, { top: '#c65f4f', ink: '#f0dfc4', pants: '#a08a62', pat: 5, bare: 0.52 }],
    tee: [{ top: '#d8574a', ink: '#f6e6a8', pants: '#b59d6d', pat: 4, bare: 0.52 }, { top: '#3f8fb0', ink: '#f3f0e2', pants: '#8d8264', pat: 4, bare: 0.52 }, { top: '#e0b23c', ink: '#c1452f', pants: '#5d7a8f', pat: 4, bare: 0.52 }],
    suit: [{ top: '#8a7448', ink: '#5a4425', pants: '#5b4c36', pat: 5 }, { top: '#6d7a55', ink: '#c0a868', pants: '#4b4a38', pat: 5 }, { top: '#7c4f45', ink: '#d9b98a', pants: '#54483c', pat: 5 }],
    runner: [{ top: '#d9e021', ink: '#1f2430', pants: '#20242e', pat: 8, bare: 0.60, band: '#e23d6d' }, { top: '#ff5f8a', ink: '#f7f2ee', pants: '#2b2f45', pat: 8, bare: 0.60, band: '#f7f2ee' }, { top: '#37b7e8', ink: '#f7f2ee', pants: '#20242e', pat: 8, bare: 0.60, band: '#ffd23c' }],
    brute: [{ top: '#3f6b3a', pants: '#3f6b3a', shirt: '#b8402f', check: 1 }, { top: '#6b5a34', pants: '#6b5a34', shirt: '#d9d2bd' }, { top: '#3d5f7c', pants: '#3d5f7c', shirt: '#c98a35', check: 1 }],
    jacket: [{ top: '#d9a8c8', pants: '#8fb7d8' }, { top: '#e8d27a', pants: '#7a9ac0' }, { top: '#a7d3a0', pants: '#d7c39c' }],
    boss: [{ top: '#f6f1ea', ink: '#f08fb0', pants: '#f6f1ea', shirt: '#fbf8f2', pat: 6 }], names: ['The Ice Cream Man'], hats: { boss0: 'icecream', brute: 'straw' }, rock: 'scoop',
  },
};
export const LOOK = PLACES[STAGE.id] || null;
/** The name of a boss in this place. */
export const bossTitle = (kind, usual) => LOOK?.names[kind] || usual;

export const GLSL_VERTEX = ['varying vec3 vRest;uniform float uCoat,uHip;\n', '\nvRest=position;if(uCoat>0.&&mat3v.y<.5&&mat3v.z<.5&&position.y>uCoat&&position.y<uHip+.06)transformed+=normal*.022*smoothstep(uCoat,uCoat+.02,position.y)*(1.-smoothstep(uHip-.02,uHip+.06,position.y));'];
export const GLSL_HEAD = `varying vec3 vRest;uniform vec3 uEye,uTop,uPants,uInk,uCap,uMask,uBand;uniform vec4 uOn;uniform vec3 uShirt;uniform vec2 uGrey,uBig;uniform float uCoat,uHip,uPat;
  float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float ln(float d,float w){return 1.-smoothstep(w,w+.0025,abs(d));}\n`;
export const GLSL_BODY = `
  { float gl=dot(diffuseColor.rgb,vec3(.333));vec3 r=vRest;float cloth=(1.-vMat.y)*(1.-vMat.z),neck=uEye.y-(uBig.x>0.?.105:.17),above=step(neck,r.y),torso=step(abs(r.x),.27);
    float top=topW*cloth*(1.-above),pan=cloth*(1.-topW)*step(r.y,mix(uHip+.16,neck,step(.001,uBig.x)))*step(.10,r.y),shadeT=.38+.62*clamp(gl/uGrey.x,0.,1.5),shadeP=.38+.62*clamp(gl/uGrey.y,0.,1.5);
    vec3 a=uTop,b=uPants;float dirt=smoothstep(.75,.2,r.y)*.35;
    if(uPat<1.5&&uPat>.5){float s=smoothstep(.35,.5,abs(fract(atan(r.x,r.z+.02)*7.)-.5));a=mix(uTop,uInk,s*.8);s=smoothstep(.35,.5,abs(fract(r.x*32.)-.5));b=mix(uTop,uInk,s*.8);}
    else if(uPat<2.5&&uPat>1.5){vec2 g=vec2(atan(r.x,r.z+.02)*9.,r.y*36.);g.x+=.5*mod(floor(g.y),2.);float s=1.-smoothstep(.16,.22,length(fract(g)-.5));a=b=mix(uTop,uInk,s*.8);}
    else if(uPat<3.5&&uPat>2.5){float s=max(ln(r.y-uHip-.17,.026),ln(r.y-uHip-.33,.026));s=max(s,ln(abs(r.x)-.105,.022)*step(uHip+.33,r.y)*torso);a=mix(a,uInk*1.25,s*torso);a=mix(a,uTop*.55,ln(r.x,.003)*step(0.,r.z));}
    else if(uPat<4.5&&uPat>3.5){vec2 g=vec2(atan(r.x,r.z+.02)*4.2,r.y*13.),c=floor(g),f=fract(g)-.5;f-=(vec2(h21(c),h21(c+7.))-.5)*.35;float an=atan(f.y,f.x)+h21(c+3.)*6.,ra=length(f),pe=.24+.10*cos(an*5.);a=mix(a,uInk,1.-smoothstep(pe-.03,pe+.02,ra));a=mix(a,vec3(.85,.45,.05),1.-smoothstep(.07,.10,ra));}
    else if(uPat<5.5&&uPat>4.5){float x=atan(r.x,r.z+.02)*7.,y=r.y*24.;a=mix(a,uInk,.35*step(.62,fract(x))+.35*step(.62,fract(y)));a=mix(a,uInk*.5,max(step(.95,fract(x)),step(.95,fract(y)))*.5);}
    else if(uPat<6.5&&uPat>5.5){float s=smoothstep(.46,.5,abs(fract(r.x*9.)-.5)*2.);a=b=mix(uTop,uInk,step(.5,fract(r.x*9.+.25)));}
    else if(uPat<7.5&&uPat>6.5){float fr=step(.02,r.z);a=mix(a,uTop*.45,ln(r.x-.006,.0016)*fr);a=mix(a,uTop*.6,fr*(max(ln(abs(abs(r.x)-.105)-.05,.0014)*step(abs(r.y-uHip-.02),.07),ln(r.y-uHip-.09,.0014)*step(abs(abs(r.x)-.105),.05))));
      vec2 q=vec2(r.x-.085,r.y-uHip-.33);float card=step(abs(q.x),.024)*step(abs(q.y),.034)*fr;a=mix(a,mix(vec3(.85),uInk,step(.018,q.y)+ln(q.y+.008,.0012)+ln(q.y+.018,.0012)),card);}
    else if(uPat<8.5&&uPat>7.5){a=mix(a,uInk,max(ln(abs(r.x)-.145,.018)*torso,ln(r.y-uHip-.27+abs(r.x)*.7,.016)*step(0.,r.z)));}
    else if(uPat>8.5){float ap=step(abs(r.x),.17)*step(0.,r.z);b=mix(uPants,uTop,ap*step(uHip-.28,r.y));a=mix(uInk,uTop,ap);a=mix(a,uTop*.55,ln(r.x,.10)*ln(abs(r.y-uHip-.10)-.05,.0015)*ap);}
    if(uBig.x>0.){float on=vMat.y*(1.-above)*step(uHip-.1,r.y)*(1.-smoothstep(uBig.x-.003,uBig.x+.003,abs(r.x)));float chk=uBig.y>.5?.35*step(.5,fract(atan(r.x,r.z)*6.))+.35*step(.5,fract(r.y*22.)):0.;
      vec3 c=mix(uShirt,uShirt*.25,chk)*(.55+.45*clamp(gl/.10,.2,1.4))*(1.-.45*ln(abs(r.x)-uBig.x+.012,.002));diffuseColor.rgb=mix(diffuseColor.rgb,c,on);if(uPat<.5&&uCoat<=0.)b=mix(b,mix(uShirt,uShirt*.25,chk),step(uHip+.12,r.y)*max(step(.165,abs(r.x)),step(uHip+.44,r.y)*step(.03,abs(abs(r.x)-.10))));if(uCoat>0.)b=mix(b,uTop,step(uHip,r.y)*step(.03+max(0.,r.y-uHip-.22)*.35,abs(r.x)+step(r.z,0.)));}
    vec3 sk=vec3(.40,.42,.32)*(.62+.2*clamp(gl/uGrey.y,0.,1.4));
    if(uCoat>0.){float open=step(0.,r.z)*step(abs(r.x),.012+(uHip+.06-r.y)*.16);b=mix(b,uTop,step(uCoat,r.y)*(1.-open));}
    if(uOn.w>0.)b=mix(sk,b,smoothstep(uOn.w-.004,uOn.w+.004,r.y+.006*sin(r.x*60.)));
    a*=shadeT;b*=shadeP;b=mix(b,b*vec3(.45,.38,.30),dirt);
    diffuseColor.rgb=mix(diffuseColor.rgb,b,pan);diffuseColor.rgb=mix(diffuseColor.rgb,a,top);
    float skin=1.-vMat.z;vec3 e=vec3(abs(r.x),r.y-uEye.y,r.z-uEye.z);
    if(uOn.x>.5){float k=step(.040+.25*max(0.,-e.z-.05)*step(-.16,e.z)-.10*step(e.z,-.16),e.y)*step(-.6,e.z);diffuseColor.rgb=mix(diffuseColor.rgb,uCap*(.75+.25*sin(r.x*90.+sin(r.y*70.)*2.))*(1.-.4*ln(e.y-.046,.003)),k*skin);}
    if(uOn.y>.5){float k=step(-.115,e.y)*(1.-smoothstep(-.030,-.027,e.y+e.x*.18))*step(-.085,e.z);k=max(k,ln(e.y+.035+max(0.,-e.z-.085)*.1,.003)*step(-.17,e.z)*step(e.z,-.085));diffuseColor.rgb=mix(diffuseColor.rgb,uMask*(.86+.14*sin(e.y*420.))*(.8+.2*smoothstep(-.10,-.05,e.y)),k*skin);}
    if(uOn.z>.5)diffuseColor.rgb=mix(diffuseColor.rgb,uBand,ln(e.y-.064,.015)*skin);
  }
  float lum0=`;
const GREY = { shirt: [0.13, 0.055], tee: [0.10, 0.055], suit: [0.040, 0.040], runner: [0.20, 0.055], brute: [0.33, 0.085], jacket: [0.075, 0.13] };
const col = (c) => new THREE.Color(c || '#888888');
/** The uniforms of one outfit on a body; eye: where the eyes are in the resting pose. */
export function uniformsOf(o, name, eye, hip, reach) {
  return { uEye: { value: eye }, uHip: { value: hip }, uTop: { value: col(o.top) }, uPants: { value: col(o.pants) }, uInk: { value: col(o.ink || '#333333') }, uCap: { value: col(o.cap) }, uMask: { value: col(o.mask) }, uBand: { value: col(o.band) },
    uOn: { value: new THREE.Vector4(o.cap ? 1 : 0, o.mask ? 1 : 0, o.band ? 1 : 0, o.bare || 0) }, uGrey: { value: new THREE.Vector2(...GREY[name]) }, uCoat: { value: o.coat || 0 }, uShirt: { value: col(o.shirt) }, uBig: { value: new THREE.Vector2(name === 'brute' ? (o.long ? 0.62 : reach) : 0, o.check ? 1 : 0) }, uPat: { value: o.pat || 0 } };
}

// ---------- things on the head and in the hand ----------
const paint = (g, c, f) => { g = g.index ? g.toNonIndexed() : g; const k = col(c), n = g.attributes.position.count, a = new Float32Array(n * 3), p = g.attributes.position, t = new THREE.Color(); for (let i = 0; i < n; i++) { t.copy(k); if (f) f(t, p.getX(i), p.getY(i), p.getZ(i)); a.set([t.r, t.g, t.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const lumpy = (g, k, s) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = 1 + k * (Math.sin(x * s + 1) * Math.sin(y * s * 1.3 + 2) + 0.6 * Math.sin(z * s * 1.7 + x * s * 0.6)); p.setXYZ(i, x * q, y * q, z * q); } g.computeVertexNormals(); return g; };
let mat = null; const matter = () => (mat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
const cone = (r, h, y) => paint(new THREE.CylinderGeometry(r, r * 0.12, h, 28, 14, true).translate(0, y, 0), '#d79a4e', (t, x, yy, z) => { const a = Math.atan2(z, x) * 7, b = yy * 7 / r * 0.35; t.multiplyScalar(Math.abs(Math.sin(a * 0.5 + b)) < 0.22 || Math.abs(Math.sin(a * 0.5 - b)) < 0.22 ? 0.62 : 1); });
const scoop = (r, x, y, z, c, s = 1) => paint(lumpy(new THREE.SphereGeometry(r, 26, 18), 0.03, 26 / r * 0.12).translate(x, y, z), c, (t, a, b, d) => { if (s && Math.sin(a * 171 + b * 97) * Math.sin(d * 143 - b * 61) > 0.93) t.set('#5a3320'); });
const HATS = {
  // a paper boat hat with a whole ice cream on top
  icecream: () => mergeGeometries([paint(new THREE.CylinderGeometry(0.128, 0.108, 0.085, 32, 1, true).scale(0.82, 1, 1.12).translate(0, 0.035, 0), '#fbf7f0', (t, x, y, z) => { if (Math.sin(Math.atan2(z, x) * 14) > 0) t.set('#ee7fa6'); }), paint(new THREE.CylinderGeometry(0.105, 0.108, 0.02, 32).scale(0.82, 1, 1.12).translate(0, 0.02, 0), '#fbf7f0'),
    cone(0.075, 0.17, 0.115), scoop(0.088, 0, 0.235, 0, '#f3a6bf'), scoop(0.078, 0.012, 0.345, 0.004, '#f5ecd2'), scoop(0.066, -0.008, 0.435, 0, '#8fd0b0'), paint(new THREE.SphereGeometry(0.024, 14, 10).translate(-0.004, 0.512, 0), '#c81e2c'), paint(new THREE.CylinderGeometry(0.009, 0.009, 0.16, 8).rotateZ(-0.6).translate(0.09, 0.47, 0), '#7a4a26')]),
  straw: () => mergeGeometries([paint(lumpy(new THREE.CylinderGeometry(0.105, 0.125, 0.10, 28, 4).scale(0.85, 1, 1.1).translate(0, 0.055, -0.01), 0.012, 30), '#c9a55a', (t, x, y, z) => { t.multiplyScalar(0.82 + 0.18 * Math.sin(Math.atan2(z, x) * 60 + y * 300)); if (y < 0.035) t.set('#6d3b2a'); }), paint(lumpy(new THREE.RingGeometry(0.10, 0.235, 44, 6).rotateX(-Math.PI / 2).translate(0, 0.008, 0), 0.02, 21), '#c9a55a', (t, x, y, z) => { t.multiplyScalar(0.8 + 0.2 * Math.sin(Math.hypot(x, z) * 420)); })]),
  // the round mirror of a doctor from the old days
  mirror: () => mergeGeometries([paint(new THREE.TorusGeometry(0.106, 0.008, 6, 40).rotateX(Math.PI / 2).scale(0.80, 1.8, 1.08).translate(0, -0.026, -0.012), '#30353b'), paint(new THREE.CylinderGeometry(0.047, 0.047, 0.008, 32).rotateX(Math.PI / 2 - 0.25).translate(0, 0.002, 0.118), '#dfe9f0'), paint(new THREE.TorusGeometry(0.047, 0.006, 8, 32).rotateX(-0.25).translate(0, 0.002, 0.121), '#7d8790')]),
};
const made = {};
export const hatOf = (id) => { const m = new THREE.Mesh(made[id] ||= HATS[id](), matter()); m.castShadow = true; m.name = 'hat'; return m; };
/** What the big boss throws here, about 0.45 m in radius; null: concrete. */
export const thrown = LOOK?.rock === 'scoop' ? () => [mergeGeometries([scoop(0.40, 0, 0.12, 0, '#f3a6bf'), scoop(0.30, 0.10, 0.50, 0.02, '#f5ecd2'), cone(0.36, 0.72, -0.34)]), matter()] : null;
