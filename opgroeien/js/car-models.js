// The vehicles from the airdrop: loads what scratch/build.mjs made of the source models (see assets/cars/CREDITS.txt) and gives
// them their materials. Metres, nose towards -z, standing on y = 0.
import * as THREE from 'three';
import { fetchBinary } from './bin.js';

const DIR = './assets/cars/', M = THREE.MeshStandardMaterial, P = THREE.MeshPhysicalMaterial;

/** Carbon weave from the position on the car, so that the parts need no texture coordinates. */
function carbon(weave) {
  const m = new P({ color: 0x121315, roughness: 0.55, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.22, envMapIntensity: 0.55 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vCP, vCN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCP = position; vCN = normal;');
    s.fragmentShader = 'varying vec3 vCP, vCN;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 cn = abs(vCN); vec2 cq = (cn.y > cn.x && cn.y > cn.z ? vCP.xz : cn.x > cn.z ? vCP.zy : vCP.xy) * 95.;
      vec2 ci = floor(cq); float tw = mod(ci.x + ci.y, 4.) < 2. ? fract(cq.x) : fract(cq.y), fade = clamp(1.4 - fwidth(cq.x) - fwidth(cq.y), 0., 1.);
      diffuseColor.rgb *= mix(1., mod(ci.x + ci.y, 4.) < 2. ? .45 + .5 * tw : 1.2 + .6 * tw, fade);`);
  };
  return m;
}

/** The red paint of the moped in another colour, `tint` in linear light. */
function painted(m, tint) {
  const t = { value: new THREE.Color(tint) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTint = t; s.fragmentShader = 'uniform vec3 uTint;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float rd = diffuseColor.r; diffuseColor.rgb = mix(diffuseColor.rgb, uTint * (rd * 1.6 + .12), smoothstep(.45, .85, (rd - max(diffuseColor.g, diffuseColor.b)) / max(rd, .02)));`);
  };
  m.customProgramCacheKey = () => 'moped'; return m;
}
/** Cables between the bars and the frame: the upper end turns along with the fork, the lower end stays. */
function cables(m, turn) {
  const more = m.onBeforeCompile; m.onBeforeCompile = (s) => {
    more(s); s.uniforms.uTurn = turn; s.vertexShader = 'uniform float uTurn;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 ax = vec3(${RAKE.toArray().map((v) => v.toFixed(4)).join()}), hp = vec3(${HEAD.toArray().map((v) => v.toFixed(4)).join()}), v = transformed - hp; float an = uTurn * smoothstep(.55, 1.05, transformed.y), c = cos(an); transformed = hp + v * c + cross(ax, v) * sin(an) + ax * dot(ax, v) * (1. - c); }`);
  };
  m.customProgramCacheKey = () => 'moped cable'; return m;
}

/** The face of the Plofkraker RS, our own design in front of the honeycomb of the model: a bar in body colour with the burst on it, a slot above and upright teeth below; the same burst and the name on the tail. */
function ownFace(body, mats) {
  const half = (y) => (y < 0.46 ? 0.43 + (y - 0.3) * 0.62 : y < 0.6 ? 0.53 + (y - 0.46) * 0.2 : 0.558 - (y - 0.6) * 0.85), front = (x, y) => -2.448 + (y - 0.3) * 0.2 + x * x * 0.3; // half the width of the opening, and how far forward its surface lies
  const add = (g, m) => { g.computeVertexNormals(); const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; body.add(o); return o; };
  /** A slab that follows the nose, from x = a to b (1 is the edge of the opening) between two heights. */
  const slab = (a, b, y0, y1, out, thick, m, n = 14, wide = half) => { const g = new THREE.BoxGeometry(1, 1, 1, n, 2, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = y0 + (p.getY(i) + 0.5) * (y1 - y0), x = (a + (p.getX(i) + 0.5) * (b - a)) * wide(y); p.setXYZ(i, x, y, front(x, y) - out + (p.getZ(i) + 0.5) * thick); } return add(g, m); };
  const flat = () => 1; slab(-0.99, 0.99, 0.3, 0.705, 0.012, 0.01, mats.black);
  slab(-1.01, 1.01, 0.525, 0.612, 0.046, 0.05, mats.paint, 24); slab(-0.42, 0.42, 0.655, 0.667, 0.03, 0.02, mats.carbon, 14, flat);
  for (const s of [-1, 1]) { slab(s < 0 ? -1.01 : 0.76, s < 0 ? -0.76 : 1.01, 0.3, 0.53, 0.04, 0.045, mats.paint, 6); for (let i = 0; i < 5; i++) { const x = s * (0.04 + i * 0.076); slab(x - 0.011, x + 0.011, 0.305, 0.527, 0.032, 0.025, mats.chrome, 1, flat); } }
  const star = (r, n) => { const h = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, q = i % 2 ? r * 0.6 : r * (i % 4 ? 0.86 : 1); h[i ? 'lineTo' : 'moveTo'](Math.sin(a) * q, Math.cos(a) * q); } h.closePath(); return new THREE.ExtrudeGeometry(h, { depth: 0.008, bevelEnabled: false }); };
  const hot = new M({ color: 0xe0620c, roughness: 0.35, metalness: 0.2 }), sun = new M({ color: 0xffc53a, roughness: 0.35, metalness: 0.2 });
  for (const [z, y, k, ry] of [[-2.452, 0.568, 1, Math.PI], [2.386, 0.955, 0.8, 0]]) for (const [r, n, m, d] of [[0.066, 10, mats.gloss, 0], [0.054, 10, hot, 0.004], [0.03, 8, sun, 0.008]]) { const o = add(star(r * k, n), m); o.rotation.y = ry; o.position.set(0, y, z + (ry ? -d : d)); }
  const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x = c.getContext('2d'); x.font = 'italic 700 54px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; x.textBaseline = 'middle'; x.fillStyle = '#101113'; x.fillText('PLOFKRAKER', 6, 34, 380); x.fillStyle = '#c8210f'; x.fillText('RS', 412, 34, 90);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const name = add(new THREE.PlaneGeometry(0.4, 0.05), new M({ map: t, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); name.castShadow = false; name.position.set(-0.42, 0.737, 2.362); name.rotation.y = -0.17;
}

const PAINTS = [0xb0160c, 0x1c4f8c, 0xc9820e]; // red, blue and orange-yellow, so that three mopeds are told apart
function materials(kind, tex, slot) {
  if (kind === 'rs6') return {
    paint: new P({ color: 0x3f4447, roughness: 0.42, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.035 }), // solid grey
    carbon: carbon(), gloss: new P({ color: 0x08090a, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }), black: new M({ color: 0x0f1011, roughness: 0.62 }),
    glass: new P({ color: 0x040608, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02 }), lens: new P({ color: 0xffffff, roughness: 0.03, transparent: true, opacity: 0.13, depthWrite: false }),
    chrome: new M({ color: 0xb9bdc2, roughness: 0.16, metalness: 1 }), mirror: new M({ color: 0xdfe6ea, roughness: 0.03, metalness: 1 }), inner: new M({ color: 0x5a0c0a, roughness: 0.3 }),
    rim: new P({ color: 0x191b1d, roughness: 0.3, metalness: 0.75, clearcoat: 1, clearcoatRoughness: 0.08 }), tyre: new M({ color: 0x111111, roughness: 0.88 }), disc: new M({ color: 0x6d6f72, roughness: 0.38, metalness: 0.9 }),
    caliper: new P({ color: 0xb00d0b, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 }), amber: new M({ color: 0xc86a14, roughness: 0.3 }),
    red: new M({ color: 0x7a0705, roughness: 0.3, emissive: 0xff1408, emissiveIntensity: 1.1 }), drl: new M({ color: 0xffffff, roughness: 0.3, emissive: 0xe6f1ff, emissiveIntensity: 3.2 }),
  };
  const t = (n, srgb) => tex(n, srgb), full = (n, o) => new M({ map: t(n + '_d', true), roughnessMap: t(n + '_arm'), metalnessMap: t(n + '_arm'), normalMap: t(n + '_n'), roughness: 1, metalness: 1, ...o });
  if (kind === 'tomos') { const turn = { value: 0 }, paint = PAINTS[slot % PAINTS.length]; return { main: painted(full('tomos_main'), paint), motor: painted(full('tomos_motor'), paint), wheel: full('tomos_wheel'), cable: cables(painted(full('tomos_main'), paint), turn), turn }; }
  return {
    paint: new P({ color: 0x3f1410, roughness: 0.45, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.16 }), // dark red, a little dull from the desert
    parts: full('parts'), wheel: full('wheel'), inside: full('inside'), glass: new P({ color: 0x0a1012, roughness: 0.04, transparent: true, opacity: 0.62, depthWrite: false }),
    lamps: new M({ map: t('lamps_d', true), emissiveMap: t('lamps_d', true), emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.86 }),
    badge: new M({ map: t('badge_d', true), roughness: 0.2, metalness: 0.5 }), plate: new M({ map: t('plate_d', true), roughness: 0.35 }),
  };
}

function geometry(buf, at, q) {
  const seg = (s, T) => new T(buf, at + s[0], s[1]), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(seg(q.pos, Uint16Array), 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(seg(q.nor, Int16Array), 4, true));
  if (q.uv) g.setAttribute('uv', new THREE.BufferAttribute(seg(q.uv, Float32Array), 2));
  g.setIndex(new THREE.BufferAttribute(seg(q.idx, q.big ? Uint32Array : Uint16Array), 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1, 1, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), 0.87); return g;
}
/** Positions are stored as 0..1 of the box of a part; the same matrix also squashes the normals, so those are baked back in the attribute. */
function unpack(g, q) {
  const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) a[i * 3 + k] = q.lo[k] + p.array[i * 4 + k] / 65535 * (q.hi[k] - q.lo[k]);
  g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}

const HEAD = new THREE.Vector3(0, 0.85, -0.392), RAKE = new THREE.Vector3(0, Math.cos(0.398), Math.sin(0.398)); // where the fork of the moped turns
/** The moped: a fork that turns with the wheel in it, and two wheels. */
function moped(h, group, body, wheels, mats) {
  const pivot = new THREE.Group(), fork = new THREE.Group(); pivot.position.copy(HEAD); fork.position.copy(HEAD).negate(); pivot.add(fork); body.add(pivot);
  const wheel = (to, [z, y]) => { const spin = new THREE.Group(); spin.position.set(0, y, z); to.add(spin); wheels.push({ spin, x: 1, front: false, k: 1 }); return spin; };
  const to = { body, cable: body, steer: fork, wf: wheel(fork, h.axle.f), wr: wheel(body, h.axle.r) };
  return { to, turn: (a) => { pivot.quaternion.setFromAxisAngle(RAKE, -a); mats.turn.value = -a; } };
}

const files = new Map(), pictures = new Map(); // shared by the mopeds
/** { group, body, wheels: [front left, front right, rear left, rear right] each { turn, spin }, size, axle, red }: `body` is what leans, `red` the material of the brake lights. slot: which of several of the same kind, for its colour. A moped has two wheels and `turn(angle)` for its fork. */
export async function loadCar(kind, low, anisotropy = 4, slot = 0) {
  const loader = new THREE.TextureLoader(), wait = [], tex = (n, srgb) => { const has = pictures.get(n); if (has) return has; let done; wait.push(new Promise((r) => { done = r; })); const t = loader.load(DIR + n + '.webp', done, undefined, done); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; pictures.set(n, t); return t; };
  const file = `${DIR}${kind}_${low ? 1 : 0}.json`; if (!files.has(file)) files.set(file, fetchBinary(file).then((buf) => ({ buf, geo: new Map() })).catch((e) => { files.delete(file); throw e; }));
  const { buf, geo } = await files.get(file), L = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, L))), at = 4 + L;
  const mats = materials(kind, tex, slot), group = new THREE.Group(), body = new THREE.Group(), wheels = []; group.name = kind; group.add(body);
  const two = kind === 'tomos' ? moped(h, group, body, wheels, mats) : null; if (!two) for (const [x, z] of [[-1, 'f'], [1, 'f'], [-1, 'r'], [1, 'r']]) { const turn = new THREE.Group(), side = new THREE.Group(), spin = new THREE.Group(); turn.position.set(x * h.axle.x, h.axle[z][1], h.axle[z][0]); if (x < 0) side.rotation.y = Math.PI; turn.add(side); side.add(spin); group.add(turn); wheels.push({ turn, spin, side, x, front: z === 'f' }); }
  for (const q of h.lods.flat()) {
    const g = geo.get(q.group + q.mat) || unpack(geometry(buf, at, q), q), m = q.group === 'cable' ? mats.cable : mats[q.mat], add = (to) => { const o = new THREE.Mesh(g, m); o.castShadow = !m.transparent; o.receiveShadow = true; if (m.transparent) o.renderOrder = 2; to.add(o); }; geo.set(q.group + q.mat, g);
    if (two) add(two.to[q.group]); else if (q.group === 'body') add(body); else for (const w of wheels) add(q.group === 'hub' ? w.side : w.spin);
  }
  if (kind === 'rs6') ownFace(body, mats);
  await Promise.all(wait);
  return { kind, group, body, wheels, size: h.size, axle: h.axle, red: mats.red || null, mats, turn: two?.turn, fork: two?.to.steer };
}
