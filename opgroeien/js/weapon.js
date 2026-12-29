// First-person weapons, all modelled after hand-drawn sketches: loads baked geometry, shades it, animates it.
// Per-gun numbers, poses and animations live in weapon-a.js to weapon-e.js; the rifle's are below.
import { createHands } from './hands.js';
import * as THREE from 'three';
import { fetchBinary } from './bin.js';
import { WEAPONS_A } from './weapon-a.js';
import { WEAPONS_B } from './weapon-b.js';
import { WEAPONS_D } from './weapon-d.js';
import { WEAPONS_C } from './weapon-c.js';
import { WEAPONS_E } from './weapon-e.js';

const DIR = './assets/weapon/';
const SCALE = 0.5;              // view model is shrunk towards the eye: looks identical, does not clip walls
const { clamp, lerp, damp, smoothstep } = THREE.MathUtils;
const DEG = Math.PI / 180;

async function loadBin(url, onProgress) {
  let buf = await fetchBinary(url); onProgress(0.6);
  const sig = new Uint8Array(buf, 0, 2);
  if (sig[0] === 0x1f && sig[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); // gzipped by the builder
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const base = 4 + n, geo = {};
  for (const [name, r] of Object.entries(head.groups)) {
    const g = new THREE.BufferGeometry(), at = (T, off, len, size, norm) => new THREE.BufferAttribute(new T(buf, base + off, len), size, norm);
    g.setAttribute('position', at(Int16Array, r.pos, r.nv * 4, 4, true));
    g.setAttribute('normal', at(Int8Array, r.nor, r.nv * 4, 4, true));
    g.setAttribute('aCol', at(Uint8Array, r.col, r.nv * 4, 4, true));
    g.setAttribute('aPrm', at(Uint8Array, r.prm, r.nv * 4, 4, true));
    g.setIndex(at(r.wide ? Uint32Array : Uint16Array, r.idx, r.ni, 1, false));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    geo[name] = { g, center: new THREE.Vector3().fromArray(r.center), scale: r.scale };
  }
  return { head, geo };
}

// Triplanar detail (object space), baked AO, wear on bevels. One shader, two variants.
function makeMaterial({ mapA, mapB, hands, heat }) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, envMapIntensity: 1 });
  m.defines = { ...m.defines }; if (hands) m.defines.HANDS = '';
  m.customProgramCacheKey = () => 'weapon' + (hands ? 'H' : 'G');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tA: { value: mapA }, tB: { value: mapB }, uHeat: heat });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aCol, aPrm; varying vec4 vCol, vPrm; varying vec3 vP, vON; varying mat3 vO2V; uniform mat4 uRest;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vCol = aCol; vPrm = aPrm; vP = (uRest * vec4(position, 1.)).xyz; vON = normal; vO2V = normalMatrix;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tA, tB; uniform float uHeat; varying vec4 vCol, vPrm; varying vec3 vP, vON; varying mat3 vO2V;
      vec3 gN; vec4 gS; // detail normal (object space), masks
      vec3 tri(sampler2D t, vec3 p, vec3 w, vec3 n, float k, out vec3 bump) {
        vec3 a = texture2D(t, p.zy).xyz, b = texture2D(t, p.xz).xyz, c = texture2D(t, p.xy).xyz;
        vec3 da = a * 2. - 1., db = b * 2. - 1., dc = c * 2. - 1.;
        bump = (vec3(0., da.y, da.x) * w.x + vec3(db.x, 0., db.y) * w.y + vec3(dc.x, dc.y, 0.) * w.z) * k;
        return vec3(a.z * w.x + b.z * w.y + c.z * w.z);
      }`)
      .replace('#include <map_fragment>', `
      vec3 oN = normalize(vON); vec3 tw = pow(abs(oN), vec3(6.)); tw /= tw.x + tw.y + tw.z;
      vec3 col = vCol.rgb * vCol.rgb; float ao = vCol.a, metal = vPrm.x, rough = vPrm.y, wear = vPrm.z; vec3 b1, b2;
      #ifdef HANDS
        float kind = vPrm.w * 2.55;
        if (kind < .5) { float h = tri(tA, vP * 11., tw, oN, .75, b1).x; col *= .55 + .9 * h; rough += (h - .5) * -.35; }
        else if (kind < 1.5) { float h = tri(tB, vP * 13., tw, oN, .85, b1).x; col *= .5 + h; }
        else { float h = tri(tA, vP * 26., tw, oN, .22, b1).x; col *= .8 + .4 * h; }
        col *= mix(.45, 1., ao);
        gN = normalize(oN + b1);
      #else
        float poly = step(.3, vPrm.w);
        float m1 = tri(tA, vP * 3.1, tw, oN, .55, b1).x;
        float m2 = tri(tA, vP * 11. + .37, tw, oN, mix(.35, 1.1, poly), b2).x;
        float grime = smoothstep(.25, .75, m1 * .6 + m2 * .4);
        // paint chips along bevels, thin rubbed highlights elsewhere
        float chip = smoothstep(.70, .84, wear * .62 + m1 * .30 + m2 * .22);
        float rub = smoothstep(.62, .95, m2) * .25 * (1. - poly);
        if (poly < .5) {
          col = mix(col * (.75 + .5 * grime), vec3(.40, .385, .36), clamp(chip + rub * .35, 0., 1.) * step(metal, .97));
          metal = mix(metal, 1., chip); rough = mix(rough + (grime - .5) * .22, .30, chip * .8);
        } else {
          col *= .72 + .55 * grime; col = mix(col, col * 1.9 + .012, chip * .75); rough += (.5 - grime) * .18;
        }
        float dust = smoothstep(.35, 1., oN.y) * smoothstep(.35, .8, m1) * .16 + (1. - ao) * .10;
        col = mix(col, vec3(.21, .165, .115), dust); metal *= 1. - dust; rough = mix(rough, .95, dust);
        gN = normalize(oN + b1 + b2 * .6);
      #endif
      diffuseColor.rgb = col; gS = vec4(ao, clamp(metal, 0., 1.), clamp(rough, .08, 1.), 0.);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gS.z;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gS.y;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(vO2V * gN);')
      .replace('#include <emissivemap_fragment>', `
      #ifndef HANDS
        float hot = smoothstep(-.47, -.55, vP.z) * uHeat; totalEmissiveRadiance += vec3(1., .16, .02) * hot * hot * .7;
      #endif`)
      .replace('#include <aomap_fragment>', `
      float aoS = gS.x; reflectedLight.indirectDiffuse *= aoS; reflectedLight.directDiffuse *= mix(.35, 1., smoothstep(.1, .6, aoS));
      float dv = saturate(dot(geometryNormal, geometryViewDir));
      float so = saturate(pow(dv + aoS, exp2(-16. * gS.z - 1.)) - 1. + aoS);
      reflectedLight.indirectSpecular *= so; reflectedLight.directSpecular *= smoothstep(.05, .55, aoS);`);
    s.uniforms.uRest = m.userData.rest;
  };
  return m;
}

function markingTexture() { // small engraved receiver markings
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#d8d2c4'; x.textBaseline = 'top';
  x.font = '700 74px "Arial Narrow", Arial, sans-serif'; x.fillText('LS-7  SCHETS', 16, 14);
  x.font = '500 40px "Courier New", monospace'; x.fillText('CAL 6.5 mm   SER 271226-J', 18, 104);
  x.font = '500 34px "Courier New", monospace'; x.fillText('MADE FROM A DRAWING', 18, 158);
  x.lineWidth = 7; x.strokeStyle = '#d8d2c4'; x.beginPath(); x.arc(930, 74, 52, 0, 7); x.moveTo(930, 74); x.lineTo(930, 22); x.moveTo(930, 74); x.lineTo(885, 100); x.moveTo(930, 74); x.lineTo(975, 100); x.stroke();
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000';
  for (let i = 0; i < 900; i++) { x.globalAlpha = Math.random(); x.fillRect(Math.random() * 1024, Math.random() * 256, Math.random() * 9, 1 + Math.random() * 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const springStep = (s, k, d, dt) => { s.v += (-k * s.x - d * s.v) * dt; s.x += s.v * dt; };
const pulse = (a, b, t) => Math.sin(clamp((t - a) / (b - a), 0, 1) * Math.PI);
const ease = (a, b, t) => smoothstep(t, a, b);

/* Per-weapon specification, see also weapon-a.js.
   def.adsFov: at full aim the camera fov should be baseFov * adsFov (blend with api.aim). spread values are radians.
   auto:false weapons keep firing while the trigger is held, but slower (semi: interval * holdRate). */
const RIFLE = {
  def: { id: 'rifle', name: 'Geweer LS-7', damage: { body: 34, head: 100, limb: 22 }, pellets: 1, interval: 0.092, auto: true, magSize: 40, reserveMax: 320, reserveStart: 200, range: 260, falloff: [60, 160, 0.6], reloadTime: 2.35, sound: 'rifle', adsFov: 0.5,
    melee: false, ammoless: false, penetrate: 0, moveFactor: 1, spread: [0.017, 0.018, 0.0012, 0.003, 0.016, 0.004], bloom: 0.16, kick: [2.3, 5.2, 3.4, 9], cam: [0.0098, 0.0006, 0.0085], flash: 1 },
  view: { hip: [0.135, -0.158, -0.235], rot: [0.028, 0.085, -0.10] },
  file: 'weapon.json', parts: ['trigger', 'bolt', 'mag'], handL: 'handL', magAt: 0.68, scope: null, cases: 16,
  world: { muzzle: [-0.004, 0.556], foregrip: [-0.085, 0.343] },
  // tilt, strip the long magazine, fetch a new one, seat it, rack the bolt
  anim(v, { t, busy, empty, emptyReload, cyc, P, L, ease, pulse }) {
    let mx = 0, my = 0, mz = 0, mr = 0, boltP = 0;
    if (busy) {
      const tilt = ease(0, 0.12, t) * (1 - ease(0.88, 1, t));
      P.rx += tilt * 0.22; P.rz += tilt * -0.62; P.ry += tilt * 0.12; P.y += tilt * 0.115; P.x -= tilt * 0.02; P.z -= tilt * 0.10;
      const go = ease(0.06, 0.20, t) * (1 - ease(0.74, 0.90, t)), out = ease(0.22, 0.36, t) * (1 - ease(0.46, 0.63, t)), slap = pulse(0.62, 0.69, t);
      L.z = go * 0.315; L.y = go * -0.052; L.x = go * -0.002; L.rx = go * 0.04;
      my = -out * 0.33; mz = out * 0.06; mx = -out * 0.07; mr = out * 0.35; L.y += my; L.z += mz; L.x += mx; L.rx += out * 0.2; L.rz = out * 0.15;
      P.y += slap * 0.012; P.rx += slap * 0.03 - pulse(0.21, 0.27, t) * 0.03;
      if (emptyReload) { boltP = 1 - ease(0.80, 0.83, t); P.rz += pulse(0.78, 0.88, t) * 0.08; }
    } else if (empty) boltP = 1;
    v.bolt.position.z = Math.max(cyc, boltP) * 0.045;
    v.mag.position.set(mx, my, mz); v.mag.rotation.x = mr;
  },
};
const SPECS = { rifle: RIFLE, ...WEAPONS_A, ...WEAPONS_B, ...WEAPONS_C, ...WEAPONS_D, ...WEAPONS_E };
export const DEFS = Object.fromEntries(Object.entries(SPECS).map(([id, s]) => [id, s.def]));
const NONE = { id: null, name: 'Geen wapen', damage: { body: 0, head: 0, limb: 0 }, pellets: 0, interval: 1, auto: false, magSize: 0, reserveMax: 0, reserveStart: 0, range: 0, falloff: [1, 2, 1], reloadTime: 1, sound: 'rifle', adsFov: 0.8, melee: false, ammoless: true, penetrate: 0, moveFactor: 1, spread: [0.02, 0, 0.02, 0, 0, 0], bloom: 0, kick: [0, 0, 0, 0], cam: [0, 0, 0], flash: 1 };
const START = ['knife', null, null];
const SWAP_OUT = 0.2, SWAP_IN = 0.3;

const texCache = new Map();
function loadTex(f, aniso, repeat = true) {
  if (!texCache.has(f)) texCache.set(f, new THREE.TextureLoader().loadAsync(DIR + f).then((t) => { if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; }));
  return texCache.get(f);
}

/** Cheap models for pickups, lockers and team mates. Resolves to worldModel(id): Object3D, metres, grip at the origin, muzzle towards -Z.
    userData.muzzle and userData.foregrip are local points. Can be awaited before createWeapon; the files are loaded once. */
const GRIP_Y = -0.07, GRIP_A = 0.087; // pistol grip in gun space
let worldP = null;
export function loadWorldModels({ quality = {} } = {}) {
  return worldP || (worldP = (async () => {
    const aniso = quality.anisotropy || 4;
    const ids = [...Object.keys(SPECS), 'rocket'], [metal, weave, ...bins] = await Promise.all([loadTex('metal.jpg', aniso), loadTex('weave.jpg', aniso), ...ids.map((id) => loadBin(DIR + id + '_w.json', () => {}))]);
    const off = new THREE.Vector3(0, -GRIP_Y, GRIP_A), pt = ([y, a]) => new THREE.Vector3(0, y - GRIP_Y, GRIP_A - a), info = {}, protos = {};
    ids.forEach((id, i) => {
      const { g, center, scale } = bins[i].geo.world, mat = makeMaterial({ mapA: metal, mapB: weave, hands: false, heat: { value: 0 } }), mesh = new THREE.Mesh(g, mat);
      mat.userData.rest = { value: new THREE.Matrix4().compose(center, new THREE.Quaternion(), new THREE.Vector3(scale, scale, scale)) };
      mesh.position.copy(center); if (id !== 'rocket') mesh.position.add(off); // the rocket of the RPG turns around its own collar
      mesh.scale.setScalar(scale); mesh.castShadow = mesh.receiveShadow = true;
      protos[id] = mesh; const w = (SPECS[id] || SPECS.rpg).world; info[id] = [pt(w.muzzle), pt(w.foregrip)];
    });
    return (id) => {
      const o = new THREE.Group(), k = protos[id] ? id : 'rifle'; o.name = 'weapon-' + k; o.add(protos[k].clone());
      o.userData.muzzle = info[k][0].clone(); o.userData.foregrip = info[k][1].clone(); return o;
    };
  })());
}

export async function createWeapon({ scene, camera, renderer, quality = {}, onProgress = () => {} }) {
  const aniso = Math.min(quality.anisotropy || 4, renderer.capabilities.getMaxAnisotropy());
  const ids = Object.keys(SPECS), total = ids.length + 5;
  let done = 0; const tick = (p) => p.then((v) => { onProgress(Math.min(0.95, ++done / total)); return v; });
  const [metal, leather, weave, flashTex, worldModel, ...binList] = await Promise.all([tick(loadTex('metal.jpg', aniso)), tick(loadTex('leather.jpg', aniso)), tick(loadTex('weave.jpg', aniso)), tick(loadTex('flash.jpg', aniso, false)), tick(loadWorldModels({ quality })),
    ...ids.map((id) => tick(loadBin(DIR + (SPECS[id].file || id + '.json'), () => {})))]);
  const bins = Object.fromEntries(ids.map((id, i) => [id, binList[i]])), bRifle = bins.rifle;
  const heat = { value: 0 }, cold = { value: 0 };

  const rig = new THREE.Group(); rig.name = 'weapon'; rig.scale.setScalar(SCALE); camera.add(rig);
  const gun = new THREE.Group(); rig.add(gun);
  const matOf = new Map();
  function part(root, bin_, name, hands, z = 0) {
    const src = bin_.geo[name], { g, center, scale } = src; let mat = matOf.get(src);
    const mesh = new THREE.Mesh(g); mesh.position.copy(center); mesh.scale.setScalar(scale); mesh.updateMatrix();
    if (!mat) { mat = makeMaterial({ mapA: hands ? leather : metal, mapB: weave, hands, heat: bin_ === bRifle ? heat : cold }); mat.userData.rest = { value: mesh.matrix.clone() }; matOf.set(src, mat); }
    mesh.material = mat; mesh.position.z += z; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false;
    const holder = new THREE.Group(); holder.add(mesh); root.add(holder); return holder;
  }
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0714, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.1, clearcoat: 1, specularColor: new THREE.Color(0.7, 0.55, 1) });
  const views = {};
  for (const id of ids) {
    const b = bins[id], spec = SPECS[id], root = new THREE.Group(); root.name = id; root.visible = false; gun.add(root);
    const v = views[id] = { id, root, spec, head: b.head, muzzle: b.head.muzzle || { y: 0, a: 0.5 }, eject: b.head.eject, cfg: spec.view, sight: b.head.sight || b.head.scope || { y: 0, a: GRIP_A } };
    v.body = part(root, b, 'body', false); for (const p of spec.parts) v[p] = part(root, b, p, p.startsWith('arm')); // arm*: loose sleeve
    v.handR = part(root, b.geo.handR ? b : bRifle, 'handR', true); v.handL = spec.handL ? part(root, b, spec.handL, true) : new THREE.Group();
    const lens = (r, a, y, flip, x = 0) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), lensMat); m.position.set(x, y, -a); if (flip) m.rotation.y = Math.PI; root.add(m); return m; };
    if (spec.setup) spec.setup(v, { THREE, lens });
  }
  const R = views.rifle, hands = createHands(views, weave);

  // rifle markings
  const mk = new THREE.Mesh(new THREE.PlaneGeometry(0.078, 0.0195), new THREE.MeshStandardMaterial({ map: markingTexture(), transparent: true, opacity: 0.75, roughness: 0.5, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false }));
  mk.position.set(-0.02318, 0.0085, -0.205); mk.rotation.y = -Math.PI / 2; R.root.add(mk);

  // rifle scope: coated glass + illuminated centre dot
  const S = bRifle.head.scope;
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x05070a, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.07, envMapIntensity: 0.35, depthWrite: false, specularColor: new THREE.Color(0.6, 0.75, 1) });
  const glass = new THREE.Mesh(new THREE.CircleGeometry(S.r, 48), glassMat);
  glass.position.set(0, S.y, -S.a + 0.012); R.root.add(glass);
  const vig = new THREE.Mesh(new THREE.RingGeometry(S.r * 0.72, S.r * 1.005, 64, 6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying float r; void main(){ r = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying float r; void main(){ float k = smoothstep(${(S.r * 0.72).toFixed(5)}, ${S.r.toFixed(5)}, r); gl_FragColor = vec4(0., 0., 0., k * k * .55); }` }));
  vig.position.copy(glass.position); R.root.add(vig);
  const dotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.02, 0), fog: false });
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0011, 20), dotMat);
  dot.position.set(0, S.y, -S.a + 0.003); R.root.add(dot);

  // scope picture: full screen mask with reticle, drawn over the world while aiming (spec.scope)
  const scopeU = { uAspect: { value: 1.6 }, uK: { value: 0 }, uShift: { value: new THREE.Vector2() }, uPx: { value: 1 / 800 }, uMil: { value: 0 } };
  const scope = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: scopeU, transparent: true, depthTest: false, depthWrite: false, fog: false,
    vertexShader: 'varying vec2 p; uniform float uAspect; void main(){ p = position.xy * vec2(uAspect, 1.) / min(1., uAspect * 1.05); gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 p; uniform float uK, uPx, uMil; uniform vec2 uShift;
      float ln(float d, float w){ return 1. - smoothstep(w, w + uPx * 1.5, abs(d)); }
      void main(){
        const float R = .88; float r = length(p), m = 0.;
        float shade = smoothstep(R * .80, R, r) * .55;                       // lens fall-off
        shade = max(shade, smoothstep(R * .93, R * 1.10, length(p + uShift)));  // eye shadow drifts, the reticle never does
        shade = max(shade, smoothstep(R - uPx * 2., R + uPx, r));
        float rim = smoothstep(.035, 0., abs(r - R - .035)) * .035 * (.6 + .4 * p.y);
        vec2 a = abs(p); float w = .0011;
        float gap = step(.016, max(a.x, a.y));
        // fine cross with thick outer posts
        m = max(ln(p.x, w) * step(a.y, .40), ln(p.y, w) * step(a.x, .40)) * gap;
        m = max(m, ln(p.x, .0065) * step(.40, a.y) * step(p.y, uMil < .5 ? 2. : 0.)); m = max(m, ln(p.y, .0065) * step(.40, a.x)); m = max(m, ln(p.x, w) * step(.40, p.y));
        // hash marks on the 'mil' reticle, a thin ring on the other
        vec2 g = abs(fract(a / .08 + .5) - .5) * .08; float on = step(.04, max(a.x, a.y)) * step(max(a.x, a.y), .37);
        m = max(m, uMil * max(ln(g.x, w * .8) * step(a.y, .012) * on * step(.04, a.x), ln(g.y, w * .8) * step(a.x, .012) * on * step(.04, a.y)));
        m = max(m, (1. - uMil) * ln(r - .16, w) * step(.02, min(a.x, a.y)));
        float red = 1. - smoothstep(.0035, .0035 + uPx * 1.5, r);
        float al = max(max(shade, m * .94), red); vec3 c = mix(vec3(rim) * step(R, r), vec3(1.6, .04, .02), red);
        gl_FragColor = vec4(c, al * uK);
      }` }));
  scope.frustumCulled = false; scope.renderOrder = 999; scope.visible = false; rig.add(scope);

  // muzzle flash: jagged side plumes (as drawn) plus a star facing the eye
  const flashMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: flashTex }, cell: { value: new THREE.Vector2() }, power: { value: 0 }, cool: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D map; uniform vec2 cell; uniform float power, cool; varying vec2 vUv;
      void main(){ float i = texture2D(map, (vUv + cell) * vec2(.25, .5)).r; vec3 c = mix(vec3(1., .22, .03), vec3(1., .62, .22), smoothstep(.1, .55, i)); c = mix(c, vec3(1., .93, .78), smoothstep(.5, .95, i)); c = mix(c, c.bgr, cool);
      gl_FragColor = vec4(c * i * (1. + 5. * i) * power, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
  const starMat = flashMat.clone(); starMat.uniforms.map.value = flashTex;
  const flash = new THREE.Group(); flash.visible = false; gun.add(flash);
  const plumeG = new THREE.PlaneGeometry(1, 1); plumeG.translate(0.5, 0, 0); plumeG.rotateY(Math.PI / 2); // +x becomes -z
  const plumes = [0, 1, 2].map((i) => { const p = new THREE.Mesh(plumeG, flashMat); p.rotation.z = i * Math.PI / 3; p.frustumCulled = false; flash.add(p); return p; });
  const star = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), starMat); star.position.z = -0.02; star.frustumCulled = false; flash.add(star);
  const light = new THREE.PointLight(0xffa04a, 0, 14, 1.8); gun.add(light);

  // ejected cases, simulated in world space at view-model scale
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const id of ids) {
    const b = bins[id], n = SPECS[id].cases || 0; if (!n || !b.geo.casing) { views[id].cases = null; continue; }
    const mat = makeMaterial({ mapA: metal, mapB: weave, hands: false, heat: cold }); mat.userData.rest = { value: new THREE.Matrix4() };
    const mesh = new THREE.InstancedMesh(b.geo.casing.g, mat, n); mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(mesh);
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, ZERO);
    views[id].cases = { mesh, i: 0, scale: b.geo.casing.scale, live: 0, list: Array.from({ length: n }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), ax: new THREE.Vector3(), w: 0, life: 0 })) };
  }
  const viewList = Object.values(views);

  // scratch
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), cScale = new THREE.Vector3();
  // springs: positional kick, pitch, yaw, roll
  const kz = { x: 0, v: 0 }, kp = { x: 0, v: 0 }, ky = { x: 0, v: 0 }, kr = { x: 0, v: 0 }, springs = [kz, kp, ky, kr];
  let lagX = 0, lagY = 0, bobT = 0, sprintK = 0, crouchK = 0, moveK = 0, airK = 0, landK = 0, wasGrounded = true;
  let lastShot = -10, sinceShot = 10, heatV = 0, bloom = 0, flashT = 0, burst = 0, camP = 0, camY = 0, boltT = 1, triggerK = 0, time = 0;
  let spinK = 0;                                                                   // 0..1, how fast the barrels of the minigun turn
  let reloadT = -1, swapped = false, emptyReload = false, lastTry = -10;
  const shell = { phase: 0, t: 0, pump: false, racked: false }; let stopShells = false, pumped = 9; // one by one: 1 reaching, 2 a shell, 3 back; pumped counts the sounds of the stroke after a shot
  let hit = null, meleeT = 0, meleeSide = 1, meleeDone = false;                       // running melee attack
  let swapT = -1, shown = null;                                                    // weapon change: `shown` is the model on screen

  const slots = [null, null, null], ammo = {}; let cur = 0;
  for (const id in DEFS) ammo[id] = { mag: 0, reserve: 0 };
  const EMPTY = { mag: 0, reserve: 0 };
  const curId = () => slots[cur], state = () => ammo[slots[cur]] || EMPTY;
  const act = (kind) => { if (api.onAction) api.onAction(kind, curId()); };
  const int = (v, d, max) => (Number.isFinite(v) ? clamp(Math.floor(v), 0, max) : d);

  function show(id) {
    shown = id ? views[id] : null;
    for (const v of viewList) v.root.visible = v === shown;
    flash.visible = false; flashT = 0; light.intensity = 0;
    if (shown) { flash.position.set(0, shown.muzzle.y, -shown.muzzle.a); light.position.set(0, shown.muzzle.y + 0.054, -shown.muzzle.a - 0.12); }
  }
  function cancel() { api.reloading = false; reloadT = -1; hit = null; shell.phase = 0; stopShells = false; }
  const swapScale = () => (shown ? shown.cfg.swap || 1 : 1);
  function beginSwap(fast) { cancel(); bloom = 0; boltT = 1; pumped = 9; if (fast) { swapT = -1; show(curId()); return; } swapT = swapT >= 0 && swapT < SWAP_OUT ? swapT : 0; act('swap'); }
  function fill(id, mag, reserve) { const d = DEFS[id], a = ammo[id]; if (d.ammoless) { a.mag = a.reserve = null; return; } a.mag = int(mag, d.magSize, d.magSize); a.reserve = int(reserve, d.reserveStart, d.reserveMax); }

  const api = {
    defs: DEFS, slots, reloading: false, aim: 0, recoil: { pitch: 0, yaw: 0 }, object: rig, lastReplaced: null,
    /** Optional callback(kind, weaponId) for sounds: 'reload' | 'swap' | 'swing' | 'heavy' | 'stab' | 'shell' | 'pump'. */
    onAction: null,
    /** Optional callback(attack, weaponId), fired at the contact moment of a melee attack; attack is what tryMelee returned. */
    onMeleeHit: null,
    get attacking() { return !!hit; },
    get current() { return curId(); }, get def() { return DEFS[curId()] || NONE; }, get slotIndex() { return cur; },
    get mag() { return state().mag; }, set mag(v) { if (curId()) state().mag = v; },
    get reserve() { return state().reserve; }, set reserve(v) { if (curId()) state().reserve = v; },
    get magSize() { return api.def.magSize; }, get fireInterval() { return api.def.interval; }, get reloadTime() { return api.def.reloadTime; },
    get swapping() { return swapT >= 0; }, get spin() { return spinK; }, get scoped() { return scope.visible && scopeU.uK.value > 0.9; },
    ammoOf(id) { return ammo[id] && { mag: ammo[id].mag, reserve: ammo[id].reserve }; },
    muzzleWorld(t) { return flash.getWorldPosition(t); },
    spread() { const s = api.def.spread; return lerp(s[0] + moveK * s[1] + airK * 0.03, s[2] + moveK * s[3] + airK * 0.02, api.aim) * lerp(1, 0.75, crouchK) + bloom * lerp(s[4], s[5], api.aim); },
    /** kind: 'light' | 'heavy' for the axe, 'stab' for a gun with a bayonet. Returns the attack, or null when it cannot start now. */
    tryMelee(now, kind = 'light') {
      const d = api.def, at = d.attacks && Object.hasOwn(d.attacks, kind) ? d.attacks[kind] : null; if (!at || hit || swapT >= 0) return null;
      if (api.reloading) { if (swapped) return null; cancel(); }
      if (now - lastShot < 0.08) return null;
      hit = at; meleeT = 0; meleeDone = false; meleeSide = -meleeSide; act(kind === 'light' ? 'swing' : kind); return at;
    },
    tryFire(now) {
      const d = api.def, st = state(), held = now - lastTry < 0.06; lastTry = now;
      if (d.melee || !(st.mag > 0) || swapT >= 0 || hit || sprintK > 0.55) return false;
      if (api.reloading) { if (d.shells) stopShells = true; return false; } // a shell more or less: the shot comes first
      if (d.spinUp && spinK < 0.97) return false;
      if (now - lastShot < d.interval * (held && !d.auto ? d.holdRate || 1 : 1)) return false;
      lastShot = d.spinUp && now - lastShot < 2 * d.interval ? lastShot + d.interval : now; st.mag--; // keeps the pace of the minigun at any frame rate
      burst = sinceShot < 0.25 ? burst + 1 : 0; sinceShot = 0;
      const cr = lerp(1, d.crouchRecoil || 0.8, crouchK), a = lerp(1, 0.55, api.aim) * lerp(1, cr, 0.6), r = Math.random() - 0.5, k = d.kick, c = d.cam;
      kz.v += k[0] * a; kp.v += k[1] * a * (0.85 + Math.random() * 0.3); ky.v += r * k[2] * a; kr.v += (Math.random() - 0.5) * k[3] * a;
      camP += (c[0] + Math.min(burst, 8) * c[1]) * lerp(1, 0.72, api.aim) * cr;
      camY += (r * c[2] + (d.auto ? Math.sin(burst * 0.7) * 0.0026 : 0)) * lerp(1, 0.7, api.aim) * cr;
      bloom = Math.min(1, bloom + d.bloom); if (d.id === 'rifle') heatV = Math.min(1, heatV + 0.035); boltT = 0; triggerK = 1;
      flashT = 0.045; flash.visible = true; flashMat.uniforms.cool.value = starMat.uniforms.cool.value = d.cool ? 1 : 0; light.color.setHex(d.cool ? 0x6fa8ff : 0xffa04a); const sz = (0.8 + Math.random() * 0.45) * d.flash, ad = lerp(1, 0.62, api.aim);
      flashMat.uniforms.cell.value.set((Math.random() * 4) | 0, 0); starMat.uniforms.cell.value.set((Math.random() * 4) | 0, 1);
      const ro = Math.random() * 6.28; for (let i = 0; i < 3; i++) { plumes[i].rotation.z = ro + i * Math.PI / 3; plumes[i].scale.set(1, 0.30 * sz * ad, 0.36 * sz); }
      star.rotation.z = Math.random() * 6.28; star.scale.setScalar(0.30 * sz * ad);
      if (d.pump) pumped = 0; else ejectCase();
      return true;
    },
    reload() {
      const d = api.def, st = state(); if (d.ammoless || api.reloading || swapT >= 0 || hit || st.mag >= d.magSize || st.reserve <= 0) return false;
      api.reloading = true; reloadT = 0; emptyReload = st.mag === 0; swapped = false; stopShells = false; shell.phase = d.shells ? 1 : 0; shell.t = 0; shell.pump = shell.racked = false; act('reload'); return true;
    },
    /** Number: rounds for the current weapon. 'all': two magazines for every carried weapon. */
    addAmmo(n) {
      if (n === 'all') { for (const id of slots) if (id && !DEFS[id].ammoless) ammo[id].reserve = Math.min(DEFS[id].reserveMax, ammo[id].reserve + DEFS[id].magSize * 2); }
      else if (curId() && !api.def.ammoless && n > 0) state().reserve = Math.min(api.def.reserveMax, state().reserve + Math.floor(n));
    },
    has(id) { return slots.includes(id) && !!DEFS[id]; },
    select(which) {
      const i = typeof which === 'number' ? which : slots.indexOf(which);
      if (!(i >= 0 && i < 3) || !slots[i] || i === cur) return false;
      cur = i; beginSwap(); return true;
    },
    next(dir = 1) { for (let k = 1; k < 3; k++) { const i = (cur + (dir < 0 ? -k : k) + 6) % 3; if (slots[i]) return api.select(i); } return false; },
    /** Returns the id of the weapon that had to make room (its ammo is in api.lastReplaced), or null. A second copy only adds ammo. */
    give(id, { mag, reserve } = {}) {
      const d = DEFS[id]; api.lastReplaced = null; if (!d) return null;
      if (api.has(id)) { if (d.ammoless) return null; const a = ammo[id]; a.reserve = Math.min(d.reserveMax, a.reserve + int(mag, d.magSize, d.magSize) + int(reserve, d.reserveStart, d.reserveMax)); return null; }
      let i = slots.indexOf(null), old = null; if (i < 0) { i = cur; old = slots[i]; api.lastReplaced = { id: old, ...ammo[old] }; }
      slots[i] = id; fill(id, mag, reserve); cur = i; beginSwap(); return old;
    },
    /** Takes a weapon out of the inventory; returns {id,mag,reserve} or null. */
    remove(id) {
      const i = slots.indexOf(id); if (i < 0 || !DEFS[id]) return null;
      const out = { id, ...ammo[id] }; slots[i] = null;
      if (i === cur) { const n = slots.findIndex(Boolean); if (n >= 0) cur = n; beginSwap(); }
      return out;
    },
    inventory() { return { slots: slots.map((id) => (id ? { id, mag: ammo[id].mag, reserve: ammo[id].reserve } : null)), current: cur }; },
    setInventory(j) {
      const seen = new Set(), list = Array.isArray(j?.slots) ? j.slots : [];
      for (let i = 0; i < 3; i++) { const s = list[i], ok = s && Object.hasOwn(DEFS, s.id) && !seen.has(s.id); slots[i] = ok ? s.id : null; if (ok) { seen.add(s.id); fill(s.id, s.mag, s.reserve); } }
      cur = int(j?.current, 0, 2); if (!slots[cur]) cur = Math.max(0, slots.findIndex(Boolean)); beginSwap(true);
    },
    worldModel,
    reset() {
      START.forEach((id, i) => { slots[i] = id; if (id) fill(id); }); cur = 0; beginSwap(true);
      api.aim = spinK = sprintK = heatV = bloom = camP = camY = 0; lastShot = lastTry = -10; sinceShot = 10; for (const s of springs) s.x = s.v = 0; scope.visible = false; gun.visible = true;
      for (const v of viewList) { if (!v.cases) continue; for (const c of v.cases.list) c.life = 0; for (let i = 0; i < v.cases.list.length; i++) v.cases.mesh.setMatrixAt(i, ZERO); v.cases.mesh.instanceMatrix.needsUpdate = true; v.cases.live = 0; }
    },
    update,
    dispose() { camera.remove(rig); for (const v of viewList) if (v.cases) scene.remove(v.cases.mesh); },
  };

  function ejectCase() {
    if (!shown || !shown.cases || !shown.eject) return;
    const K = shown.cases, c = K.list[K.i]; K.i = (K.i + 1) % K.list.length; gun.updateWorldMatrix(true, false);
    c.p.set(shown.eject.x, shown.eject.y, -shown.eject.a).applyMatrix4(gun.matrixWorld); gun.getWorldQuaternion(q1);
    c.v.set(1.35 + Math.random() * 0.5, 0.75 + Math.random() * 0.45, 0.25 + Math.random() * 0.35).applyQuaternion(q1).multiplyScalar(SCALE * 1.5);
    c.q.copy(q1); c.ax.set(Math.random() - 0.5, 1, Math.random() - 0.5).normalize(); c.w = 18 + Math.random() * 16; c.life = 0.9; K.live = 1;
  }
  function takeMag() { const st = state(), need = Math.min(api.def.magSize - st.mag, st.reserve); st.mag += need; st.reserve -= need; }

  // pose accumulators, written by the per-weapon animations
  const P = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 }, L = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 }, H = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
  const C = { t: 0, busy: false, empty: false, emptyReload: false, cyc: 0, aim: 0, time: 0, dt: 0, spin: 0, sinceShot: 10, burst: 0, melee: null, mt: 0, side: 1, sprint: 0, P, L, H, ease, pulse, lerp, clamp, shell };

  /** Shells go in one at a time until the gun is full, the pockets are empty or the player wants to shoot. */
  function feed(dt) {
    const d = api.def, st = state(), [reach, each, home, homePump] = d.shells;
    shell.t += dt / (shell.phase === 1 ? reach : shell.phase === 2 ? each : shell.pump ? homePump : home); reloadT = 0.5;
    if (shell.phase === 2 && !swapped && shell.t > 0.72) { swapped = true; if (st.reserve > 0 && st.mag < d.magSize) { st.mag++; st.reserve--; act('shell'); } }
    if (shell.phase === 3 && shell.pump && !shell.racked && shell.t > 0.5) { shell.racked = true; act('pump'); }
    if (shell.t < 1) return;
    shell.t = 0; swapped = false;
    if (shell.phase === 3) { api.reloading = false; reloadT = -1; shell.phase = 0; stopShells = false; }
    else if (shell.phase === 1 || !(stopShells || st.mag >= d.magSize || st.reserve <= 0)) shell.phase = 2;
    else { shell.phase = 3; shell.pump = emptyReload; }
  }
  function updateReload(dt) {
    if (shell.phase) { feed(dt); return; }
    reloadT += dt / api.def.reloadTime;
    if (!swapped && reloadT > shown.spec.magAt) { swapped = true; takeMag(); }
    if (reloadT >= 1) { api.reloading = false; reloadT = -1; }
  }

  function update(dt, st) {
    dt = Math.min(dt, 0.05); time += dt; sinceShot += dt;
    const d = api.def, speed = st.speed01 || 0;
    if (swapT >= 0) {
      const was = swapT; swapT += dt / swapScale(); const target = curId();
      if (was < SWAP_OUT && (swapT >= SWAP_OUT || !shown)) { swapT = Math.max(swapT, SWAP_OUT); show(target); }
      if (swapT >= SWAP_OUT + SWAP_IN) swapT = -1;
    }
    if (api.reloading) updateReload(dt);
    hands.update(shown, api.color || '#7fb4d8');
    if (d.pump && pumped < 2) { if (!pumped && sinceShot > d.pump[0]) { pumped = 1; act('pump'); } if (pumped === 1 && sinceShot > (d.pump[0] + d.pump[1]) / 2 - 0.03) { pumped = 2; ejectCase(); } }
    if (hit) {
      meleeT += dt;
      if (!meleeDone && meleeT >= hit.hitDelay) { meleeDone = true; if (hit.shake) { camP += hit.shake; kp.v += 2; } if (api.onMeleeHit) api.onMeleeHit(hit, curId()); }
      if (meleeT >= hit.duration) hit = null;
    }
    const busy = api.reloading, swap = swapT < 0 ? 0 : swapT < SWAP_OUT ? ease(0, SWAP_OUT, swapT) : 1 - ease(SWAP_OUT, SWAP_OUT + SWAP_IN, swapT);
    const firing = sinceShot < 0.18, wantAds = st.ads && !busy && swapT < 0 && d.id && !d.melee && !hit ? 1 : 0, wantSprint = st.sprint && !wantAds && !firing && !busy && !hit && speed > 0.3 ? 1 : 0;
    api.aim = damp(api.aim, wantAds, shown && shown.cfg.aimSpeed || 15, dt); if (api.aim < 0.001) api.aim = 0; else if (api.aim > 0.999) api.aim = 1;
    sprintK = damp(sprintK, wantSprint, 10, dt); crouchK = damp(crouchK, st.crouch ? 1 : 0, 9, dt);
    moveK = damp(moveK, st.grounded === false ? 0.2 : speed, 9, dt); airK = damp(airK, st.grounded === false ? 1 : 0, 10, dt);
    if (st.grounded !== false && !wasGrounded) landK = 1; wasGrounded = st.grounded !== false; landK = damp(landK, 0, 9, dt);
    bloom = damp(bloom, 0, 5.5, dt); heatV = damp(heatV, 0, 0.35, dt); heat.value = clamp(heatV * 1.4 - 0.35, 0, 1); triggerK = damp(triggerK, 0, 22, dt);
    const turning = d.spinUp && (st.trigger || st.ads) && !busy && swapT < 0 && api.mag > 0; spinK = clamp(spinK + (turning ? dt / d.spinUp : -dt / 1.1), 0, 1); if (!d.spinUp) spinK = 0;
    lagX = damp(lagX, clamp((st.lookDX || 0) / Math.max(dt, 0.004) * 0.012, -0.07, 0.07), 11, dt); lagY = damp(lagY, clamp((st.lookDY || 0) / Math.max(dt, 0.004) * 0.012, -0.06, 0.06), 11, dt);
    for (let i = 0, h = dt / 3; i < 3; i++) { springStep(kz, 420, 30, h); springStep(kp, 330, 26, h); springStep(ky, 300, 24, h); springStep(kr, 320, 22, h); }
    // camera recoil: fast rise, partial recovery is left to the player
    const take = 1 - Math.exp(-28 * dt); api.recoil.pitch = camP * take; api.recoil.yaw = camY * take; camP -= api.recoil.pitch; camY -= api.recoil.yaw;
    updateCases(dt);
    boltT = Math.min(1, boltT + dt / 0.075);

    const a = api.aim * api.aim * (3 - 2 * api.aim), hip = 1 - a, asp = camera.aspect || 1.6, tan = Math.tan((camera.fov || 70) * DEG / 2) / (camera.zoom || 1);
    // the scope picture replaces the gun once the eye is behind the lens
    const sk = shown && shown.spec.scope ? ease(0.62, 0.86, api.aim) : 0; scope.visible = sk > 0; gun.visible = sk < 1 && !!shown;
    if (sk > 0) { scopeU.uK.value = sk; scopeU.uMil.value = shown.spec.scope === 'mil' ? 1 : 0; scopeU.uAspect.value = asp; scopeU.uPx.value = 2 / Math.max(300, (renderer.domElement.height || 800)); scopeU.uShift.value.set(-lagX * 1.6 + Math.sin(time * 0.9) * 0.006 + ky.x * 0.6 + (1 - a) * 0.5, lagY * 1.6 + Math.sin(time * 1.3) * 0.006 - kp.x * 1.2); }
    if (!shown) return;

    // --- pose
    const V = shown.cfg, G = shown.sight;
    bobT += dt * lerp(6.2, 11.2, sprintK) * clamp(speed * 1.4, 0, 1);
    const bobA = moveK * lerp(1, 0.13, a), bx = Math.sin(bobT) * bobA, by = Math.abs(Math.cos(bobT)) * bobA, br = Math.sin(time * 1.35), br2 = Math.sin(time * 0.83 + 1);
    const swayA = lerp(1, 0.22, a);
    // hip: origin (receiver rear) relative to eye; follow fov/aspect so the framing stays put
    const f = clamp(tan / 0.70, 0.5, 1.25), nar = clamp((1.5 - asp) * 0.09, 0, 0.09);
    const hx = V.hip[0] * f - nar, hy = V.hip[1] * f - crouchK * 0.006, hz = V.hip[2];
    const ex = V.eye || clamp(S.r * 1.153 / (0.46 * tan), 0.20, 0.42); // rifle: scope outer ring fills ~46% of screen height
    P.x = lerp(hx, 0, a); P.y = lerp(hy, -G.y, a); P.z = lerp(hz, G.a - ex, a);
    P.rx = lerp(V.rot[0], 0, a); P.ry = lerp(V.rot[1], 0, a); P.rz = lerp(V.rot[2], 0, a) - crouchK * 0.05 * hip;
    // sprint: muzzle swings up and across, unless the weapon has its own sprint pose
    const S_ = V.sprint;
    if (S_) { P.x += sprintK * S_.p[0]; P.y += sprintK * S_.p[1]; P.z += sprintK * S_.p[2]; P.rx += sprintK * S_.r[0]; P.ry += sprintK * S_.r[1]; P.rz += sprintK * S_.r[2]; }
    else { P.x += sprintK * -0.02; P.y += sprintK * -0.035; P.z += sprintK * 0.03; P.rx += sprintK * 0.20; P.ry += sprintK * 0.72; P.rz += sprintK * 0.30; }
    // weapon change: drop out of view and come back up
    if (swap > 0) { P.y -= swap * 0.24; P.z += swap * 0.04; P.rx -= swap * 0.55; P.rz += swap * 0.30; }
    // bob and breathing
    const sp = 1 + sprintK * 1.6; P.x += bx * 0.0085 * sp; P.y += (-by * 0.0085 + br * 0.0011 * swayA) * sp; P.rz += bx * 0.022 * sp; P.ry += bx * 0.012 * sp; P.rx += (by * 0.010 + br2 * 0.0022 * swayA);
    // look lag, strafe, air
    const lg = lerp(1, 0.10, a); P.ry += lagX * lg; P.rx += lagY * lg; P.x += lagX * 0.16 * lg; P.y -= lagY * 0.12 * lg; P.rz += lagX * 0.7 * lg;
    P.y += airK * 0.012 * hip - landK * 0.022 * lerp(1, 0.2, a); P.rx += airK * 0.03 * hip - landK * 0.03 * lerp(1, 0.1, a);
    // recoil
    P.z += clamp(kz.x, -0.02, 0.09); P.rx += kp.x * lerp(0.55, 0.10, a); P.ry += ky.x * lerp(0.5, 0.08, a); P.rz += kr.x * lerp(0.5, 0.3, a); P.y += kp.x * 0.05 * hip;

    // --- weapon specific movement
    L.x = L.y = L.z = L.rx = L.ry = L.rz = H.x = H.y = H.z = H.rx = H.ry = H.rz = 0;
    const mine = shown.id === d.id; // false while the previous weapon is being lowered
    C.t = mine ? clamp(reloadT, 0, 1) : 0; C.busy = busy && mine; C.empty = ammo[shown.id].mag === 0; C.emptyReload = emptyReload; C.cyc = boltT < 1 ? Math.sin(boltT * Math.PI) : 0;
    C.aim = a; C.time = time; C.dt = dt; C.sinceShot = sinceShot; C.burst = burst; C.sprint = sprintK; C.spin = spinK; C.melee = mine ? hit : null; C.mt = hit ? clamp(meleeT / hit.duration, 0, 1) : 0; C.side = meleeSide;
    shown.spec.anim(shown, C);
    if (shown.trigger) shown.trigger.position.z = triggerK * 0.004;
    shown.handL.position.set(L.x, L.y, L.z); shown.handL.rotation.set(L.rx, L.ry, L.rz);
    shown.handR.position.set(H.x, H.y, H.z); shown.handR.rotation.set(H.rx, H.ry, H.rz);

    // rotate around a pivot near the shoulder/grip so the sight axis stays stable while aiming
    gun.rotation.set(P.rx, P.ry, P.rz, 'YXZ'); v1.set(0, lerp(0, G.y, a), lerp(-0.08, -G.a, a)); v2.copy(v1).applyEuler(gun.rotation); gun.position.set(P.x + v1.x - v2.x, P.y + v1.y - v2.y, P.z + v1.z - v2.z);

    // flash fade
    if (flashT > 0) { flashT -= dt; const k = clamp(flashT / 0.045, 0, 1); flashMat.uniforms.power.value = 1.5 * (0.35 + k); starMat.uniforms.power.value = 1.7 * (0.35 + k) * lerp(1, 0.7, a); light.intensity = 5 * d.flash * (0.3 + k) * lerp(1, 0.45, a); if (flashT <= 0) flash.visible = false; }
    else if (light.intensity > 0.01) light.intensity *= Math.exp(-40 * dt); else light.intensity = 0;
  }

  function updateCases(dt) {
    for (const v of viewList) {
      const K = v.cases; if (!K || !K.live) continue; let any = 0; cScale.setScalar(K.scale * SCALE);
      for (let i = 0; i < K.list.length; i++) { const c = K.list[i]; if (c.life <= 0) continue; any = 1; c.life -= dt; c.v.y -= 9.8 * SCALE * dt; c.p.addScaledVector(c.v, dt); q1.setFromAxisAngle(c.ax, c.w * dt); c.q.multiply(q1); if (c.life <= 0) K.mesh.setMatrixAt(i, ZERO); else K.mesh.setMatrixAt(i, m1.compose(c.p, c.q, cScale)); }
      K.live = any; K.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  api.reset(); onProgress(1);
  return api;
}
