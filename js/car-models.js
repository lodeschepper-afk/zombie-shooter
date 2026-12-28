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

/** The stickers of the dirt bike: left and right side next to each other in the lower half, the number plate in the upper one. */
function decal() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'), GREEN = '#35b51e', BLACK = '#101112';
  x.fillStyle = '#eceeed'; x.fillRect(0, 0, 1024, 512);
  const at = (side, z, y) => { const u = (z + 0.95) / 1.9 * 512; return [side ? 1024 - u : u, 512 - (y - 0.4) / 0.7 * 256]; };
  const shape = (color, pts) => { for (const s of [0, 1]) { x.fillStyle = color; x.beginPath(); for (const [z, y] of pts) x.lineTo(...at(s, z, y)); x.fill(); } };
  shape(GREEN, [[-0.45, 1.05], [0.24, 1.05], [0.24, 0.93], [-0.1, 0.78], [-0.45, 0.86]]); shape(BLACK, [[-0.45, 0.86], [-0.1, 0.78], [0.24, 0.93], [0.24, 0.89], [-0.1, 0.745], [-0.45, 0.825]]);
  shape(BLACK, [[-0.36, 0.95], [-0.05, 0.9], [-0.02, 0.92], [-0.34, 0.975]]); shape(GREEN, [[-0.4, 0.78], [-0.12, 0.7], [-0.1, 0.62], [-0.4, 0.62]]);
  shape(GREEN, [[0.2, 0.5], [0.36, 0.5], [0.3, 0.95], [0.2, 0.95]]); shape(BLACK, [[0.36, 0.5], [0.385, 0.5], [0.325, 0.95], [0.3, 0.95]]);
  x.fillStyle = BLACK; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'italic 700 78px "Barlow Condensed", "Arial Narrow", sans-serif'; for (const s of [0, 1]) x.fillText('5', ...at(s, 0.5, 0.765));
  x.fillStyle = GREEN; x.fillRect(300, 0, 424, 62); x.fillStyle = BLACK; x.fillRect(300, 62, 424, 6); x.font = '700 150px "Barlow Condensed", "Arial Narrow", sans-serif'; x.fillText('5', 512, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function materials(kind, tex) {
  if (kind === 'bike') return {
    white: new P({ color: 0xe4e6e5, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.2, side: THREE.DoubleSide }), green: new P({ color: 0x1f9a10, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.2, side: THREE.DoubleSide }),
    decal: new P({ map: decal(), roughness: 0.36, clearcoat: 0.7, clearcoatRoughness: 0.12, side: THREE.DoubleSide }), metal: new M({ color: 0x85888a, roughness: 0.42, metalness: 0.9 }), rim: new M({ color: 0xb9bcbe, roughness: 0.3, metalness: 0.9 }),
    dark: new M({ color: 0x141516, roughness: 0.5, metalness: 0.35 }), copper: new M({ color: 0x8a5a2c, roughness: 0.42, metalness: 0.85 }), rubber: new M({ color: 0x15140f, roughness: 0.93 }), seat: new M({ color: 0x121212, roughness: 0.8 }),
  };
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

const HEAD = new THREE.Vector3(0, 1.13, -0.225), RAKE = new THREE.Vector3(0, Math.cos(0.5), Math.sin(0.5)); // where the fork of the bike turns
/** The dirt bike: one set of parts, a fork that turns with the wheel in it, and two wheels of different size. */
function bike(h, group, body, wheels) {
  const pivot = new THREE.Group(), fork = new THREE.Group(); pivot.position.copy(HEAD); fork.position.copy(HEAD).negate(); pivot.add(fork); body.add(pivot);
  const wheel = (to, [z, y], R) => { const spin = new THREE.Group(); spin.position.set(0, y, z); to.add(spin); wheels.push({ spin, x: 1, front: false, k: h.axle.R / R }); return spin; };
  const to = { body, steer: fork, wf: wheel(fork, h.axle.f, h.axle.R), wr: wheel(body, h.axle.r, h.axle.Rr) };
  return { to, turn: (a) => pivot.quaternion.setFromAxisAngle(RAKE, -a) };
}

/** { group, body, wheels: [front left, front right, rear left, rear right] each { turn, spin }, size, axle, red }: `body` is what leans, `red` the material of the brake lights. The bike has two wheels and `turn(angle)` for its fork. */
export async function loadCar(kind, low, anisotropy = 4) {
  const loader = new THREE.TextureLoader(), wait = [], tex = (n, srgb) => { let done; wait.push(new Promise((r) => { done = r; })); const t = loader.load(DIR + n + '.webp', done, undefined, done); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; return t; };
  const buf = await fetchBinary(`${DIR}${kind}_${low && kind !== 'bike' ? 1 : 0}.json`), L = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, L))), at = 4 + L;
  const mats = materials(kind, tex), group = new THREE.Group(), body = new THREE.Group(), wheels = []; group.name = kind; group.add(body);
  const two = kind === 'bike' ? bike(h, group, body, wheels) : null; if (!two) for (const [x, z] of [[-1, 'f'], [1, 'f'], [-1, 'r'], [1, 'r']]) { const turn = new THREE.Group(), side = new THREE.Group(), spin = new THREE.Group(); turn.position.set(x * h.axle.x, h.axle[z][1], h.axle[z][0]); if (x < 0) side.rotation.y = Math.PI; turn.add(side); side.add(spin); group.add(turn); wheels.push({ turn, spin, side, x, front: z === 'f' }); }
  for (const q of h.lods.flat()) {
    const g = unpack(geometry(buf, at, q), q), m = mats[q.mat], add = (to) => { const o = new THREE.Mesh(g, m); o.castShadow = !m.transparent; o.receiveShadow = true; if (m.transparent) o.renderOrder = 2; to.add(o); };
    if (two) add(two.to[q.group]); else if (q.group === 'body') add(body); else for (const w of wheels) add(q.group === 'hub' ? w.side : w.spin);
  }
  await Promise.all(wait);
  return { kind, group, body, wheels, size: h.size, axle: h.axle, red: mats.red || null, mats, turn: two?.turn, fork: two?.to.steer };
}
