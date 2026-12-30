// What the upgrade packages bolt on: a rocket bottle on each moped, a machine gun in the bed of the pick-up, and a concrete ram with
// a rocket launcher for the Audi. Shapes only; when and for whom they appear is decided in session.js, who fires them in main.js.
import * as THREE from 'three';

/** Guns on vehicles, written like the weapons in weapon-*.js. heat: share of the limit per shot, cool: per second. */
export const MOUNTS = {
  turret: { id: 'turret', name: 'Turret', damage: { body: 44, head: 92, limb: 32 }, pellets: 1, interval: 0.085, range: 170, falloff: [50, 130, 0.55], penetrate: 1, spread: 0.009, heat: 0.03, cool: 0.2, sound: 'heavy', attacks: null },
  launcher: { id: 'launcher', name: 'Rocket launcher', damage: { body: 450, head: 450, limb: 450 }, pellets: 1, interval: 2.2, range: 220, falloff: [200, 220, 1], penetrate: 0, spread: 0.003, blast: { radius: 6.5, damage: 520, speed: 52, targets: 24 }, sound: 'rpg', attacks: null },
};

const M = THREE.MeshStandardMaterial;
let mats = null;
function materials() {
  if (mats) return mats; const load = (n, srgb) => { const t = new THREE.TextureLoader().load('./assets/world/' + n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  mats = {
    steel: new M({ color: 0x2a2c2d, roughness: 0.42, metalness: 0.85 }), dark: new M({ color: 0x121314, roughness: 0.55, metalness: 0.6 }), olive: new M({ color: 0x3d4229, roughness: 0.68, metalness: 0.25 }), brass: new M({ color: 0xa8803a, roughness: 0.35, metalness: 0.9 }),
    spike: new M({ color: 0x8f9294, roughness: 0.3, metalness: 0.95 }), rust: new M({ color: 0x5a3a26, roughness: 0.85, metalness: 0.45 }), red: new M({ color: 0x9c1a10, roughness: 0.45, metalness: 0.3 }), warhead: new M({ color: 0x4d5631, roughness: 0.6, metalness: 0.2 }),
    concrete: new M({ color: 0xffffff, map: load('conc_d.webp', true), normalMap: load('conc_n.webp'), roughness: 0.92, flatShading: true }),
    flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.2, 0.55), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    core: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 4.5, 9), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  };
  return mats;
}
function add(to, g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = !m.transparent; o.receiveShadow = !m.transparent; to.add(o); return o; }
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), tube = (r0, r1, l, n = 18, open = false) => new THREE.CylinderGeometry(r0, r1, l, n, 1, open).rotateX(-Math.PI / 2); // r0 at the front (-z)

function moped(g, m) {
  for (const s of [-1, 1]) { // a rocket bottle on each side of the rear wheel
    const b = new THREE.Group(); b.position.set(s * 0.19, 0.6, 0.72); b.rotation.x = -0.06; g.add(b);
    add(b, tube(0.062, 0.062, 0.36), m.red); add(b, new THREE.SphereGeometry(0.062, 16, 8), m.red, 0, 0, -0.18).scale.z = 0.9; add(b, tube(0.05, 0.04, 0.05), m.steel, 0, 0, 0.2); add(b, tube(0.034, 0.062, 0.1, 18, true), m.dark, 0, 0, 0.27);
    for (const z of [-0.1, 0.09]) { add(b, tube(0.066, 0.066, 0.022), m.steel, 0, 0, z); add(b, box(0.1, 0.018, 0.022), m.steel, -s * 0.06, 0.055, z, 0, 0, s * 0.5); }
    add(b, new THREE.TorusGeometry(0.05, 0.006, 6, 14, 3.4), m.brass, -s * 0.03, 0.06, -0.2, 0, 1.57, 0);
  }
  const flames = []; for (const s of [-1, 1]) for (const [mat, r, l] of [[m.flame, 0.075, 0.85], [m.core, 0.036, 0.4]]) { const f = add(g, new THREE.ConeGeometry(r, l, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, l / 2), mat, s * 0.19, 0.585, 1.02); f.visible = false; f.renderOrder = 3; flames.push(f); }
  return { flames };
}

function turret(g, m) {
  // pedestal, bolted to the bed
  add(g, box(0.62, 0.03, 0.62), m.steel, 0, 0.66, 0); add(g, new THREE.CylinderGeometry(0.055, 0.075, 1.26, 16), m.olive, 0, 1.29, 0); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; add(g, box(0.035, 0.5, 0.05), m.olive, Math.sin(a) * 0.17, 0.86, Math.cos(a) * 0.17, 0, a, 0).rotateX(0.62); add(g, new THREE.CylinderGeometry(0.018, 0.018, 0.02, 6), m.dark, Math.sin(a) * 0.36, 0.685, Math.cos(a) * 0.36); }
  const head = new THREE.Group(), gun = new THREE.Group(); head.position.set(0, 2.06, 0); g.add(head); head.add(gun);
  add(head, new THREE.CylinderGeometry(0.09, 0.09, 0.06, 18), m.steel, 0, -0.14, 0); for (const s of [-1, 1]) add(head, box(0.025, 0.2, 0.12), m.steel, s * 0.085, -0.03, 0);
  add(gun, box(0.12, 0.15, 0.52), m.dark, 0, 0.02, 0.06); add(gun, box(0.125, 0.03, 0.4), m.steel, 0, 0.105, 0.04); add(gun, tube(0.026, 0.026, 0.86), m.steel, 0, 0.03, -0.6); add(gun, tube(0.047, 0.047, 0.46, 18), m.dark, 0, 0.03, -0.42);
  for (let i = 0; i < 6; i++) add(gun, tube(0.052, 0.052, 0.012, 18), m.steel, 0, 0.03, -0.25 - i * 0.068); add(gun, tube(0.03, 0.044, 0.12, 14), m.dark, 0, 0.03, -1.06);
  add(gun, box(0.2, 0.17, 0.26), m.olive, -0.19, -0.01, 0.02); add(gun, box(0.205, 0.015, 0.265), m.steel, -0.19, 0.08, 0.02); for (let i = 0; i < 7; i++) add(gun, tube(0.0075, 0.009, 0.07, 8), m.brass, -0.075 - i * 0.012, 0.085 + Math.sin(i / 6 * 3.1) * 0.03, -0.01);
  for (const s of [-1, 1]) { add(gun, box(0.02, 0.02, 0.13), m.steel, s * 0.062, 0.02, 0.37); add(gun, new THREE.CylinderGeometry(0.018, 0.018, 0.13, 12), m.dark, s * 0.075, 0.02, 0.43); } // spade grips
  add(gun, box(0.012, 0.05, 0.012), m.steel, 0, 0.135, -0.12); add(gun, new THREE.TorusGeometry(0.02, 0.004, 6, 16), m.steel, 0, 0.145, 0.22);
  for (const s of [-1, 1]) { add(gun, box(0.3, 0.4, 0.014), m.olive, s * 0.235, -0.11, -0.2, 0, -s * 0.22, 0); add(gun, box(0.04, 0.03, 0.2), m.steel, s * 0.1, -0.02, -0.1); } add(gun, box(0.18, 0.13, 0.014), m.olive, 0, -0.19, -0.2);
  return { head, gun, barrel: gun };
}

function ram(g, m) {
  // a wedge of concrete in front of the nose: back edge at the bumper, point ahead
  const W = 0.99, B = -2.3, T = -3.12, lo = 0.17, hi = 0.68, top = 0.12, s = new THREE.Shape(); s.moveTo(-W, 0); s.lineTo(-W, 0.24); s.lineTo(0, B - T); s.lineTo(W, 0.24); s.lineTo(W, 0); s.lineTo(-W, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: hi - lo, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 1 }), p = geo.attributes.position, uv = geo.attributes.uv;
  geo.rotateX(-Math.PI / 2); for (let i = 0; i < p.count; i++) { const k = (p.getY(i)) / (hi - lo); if (k > 0.5) p.setZ(i, p.getZ(i) * (1 - top)); } geo.computeVertexNormals(); for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i) * 0.5) * 0.9, (p.getY(i) + p.getZ(i) * 0.6) * 0.9);
  add(g, geo, m.concrete, 0, lo, B);
  const a = Math.atan2(B - T - 0.24, W); // slope of the two faces, seen from above
  for (const q of [-1, 1]) {
    for (let i = 0; i < 4; i++) for (const y of i % 2 ? [0.42] : [0.3, 0.55]) { const k = 0.12 + i * 0.235, x = q * W * (1 - k), z = B - 0.24 - (B - T - 0.24) * k; const h = new THREE.Group(); h.position.set(x, y, z); h.rotation.y = -q * (Math.PI / 2 - a) ; g.add(h); add(h, tube(0.006, 0.042, 0.26, 10), m.spike, 0, 0, -0.13); add(h, tube(0.062, 0.066, 0.03, 12), m.rust, 0, 0, -0.012); }
    add(g, box(0.09, 0.1, 0.5), m.steel, q * 0.55, 0.36, B + 0.22); add(g, box(0.05, 0.42, 0.03), m.steel, q * 0.985, 0.42, B - 0.1, 0, Math.PI / 2, 0); // brackets
  }
  add(g, tube(0.007, 0.05, 0.36, 10), m.spike, 0, 0.42, T - 0.16); add(g, tube(0.075, 0.08, 0.05, 12), m.rust, 0, 0.42, T - 0.005);
}

function launcher(g, m) {
  const y = 1.44, z = 1.28; add(g, box(0.9, 0.035, 0.1), m.dark, 0, y + 0.03, z - 0.18); add(g, box(0.9, 0.035, 0.1), m.dark, 0, y + 0.03, z + 0.18); add(g, new THREE.CylinderGeometry(0.17, 0.2, 0.1, 24), m.steel, 0, y + 0.08, z);
  const head = new THREE.Group(), gun = new THREE.Group(); head.position.set(0, y + 0.36, z); g.add(head); head.add(gun); add(head, new THREE.CylinderGeometry(0.07, 0.09, 0.18, 16), m.steel, 0, -0.18, 0); for (const s of [-1, 1]) add(head, box(0.03, 0.26, 0.16), m.steel, s * 0.235, -0.03, 0); add(head, box(0.5, 0.03, 0.16), m.steel, 0, -0.155, 0);
  const tips = []; for (const [x, h] of [[-0.1, 0.1], [0.1, 0.1], [-0.1, -0.1], [0.1, -0.1]]) {
    add(gun, tube(0.083, 0.083, 1.15, 22, true), m.olive, x, h, -0.05); add(gun, tube(0.074, 0.074, 1.1, 22, true), m.dark, x, h, -0.04); add(gun, tube(0.088, 0.088, 0.05, 22, true), m.steel, x, h, -0.6); add(gun, tube(0.088, 0.1, 0.09, 22, true), m.steel, x, h, 0.55);
    const t = new THREE.Group(); t.position.set(x, h, -0.55); add(t, tube(0.012, 0.062, 0.2, 18), m.warhead, 0, 0, -0.06); add(t, tube(0.062, 0.062, 0.1, 18), m.warhead, 0, 0, 0.09); add(t, tube(0.02, 0.024, 0.03, 10), m.brass, 0, 0, -0.16); gun.add(t); tips.push(t);
    add(gun, new THREE.CircleGeometry(0.074, 18), m.dark, x, h, -0.3, 0, Math.PI, 0);
  }
  add(gun, box(0.44, 0.03, 0.5), m.steel, 0, 0, -0.02); add(gun, box(0.03, 0.42, 0.5), m.steel, 0, 0, -0.02); add(gun, box(0.07, 0.07, 0.16), m.dark, 0.0, 0.225, -0.2); add(gun, new THREE.CircleGeometry(0.024, 14), m.red, 0, 0.225, -0.282, 0, Math.PI, 0);
  return { head, gun, tips };
}

/** The parts for one vehicle: { group, head and gun (turn and tilt), flames, tips }. They belong on the body, which leans. */
export function buildUpgrade(kind) {
  const g = new THREE.Group(), m = materials(); g.name = 'upgrade'; let o = {};
  if (kind === 'tomos') o = moped(g, m); else if (kind === 'pickup') { const t = new THREE.Group(); t.position.z = 1.45; g.add(t); o = turret(t, m); } else { ram(g, m); o = launcher(g, m); }
  return { group: g, ...o };
}
