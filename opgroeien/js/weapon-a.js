// Bayonet rifle and battle axe (second sketch): numbers, view poses and animations. The runtime is weapon.js, the models are built offline.
// Attack fields: damage/headDamage, range (m), arc (radians, full width), maxTargets, duration and hitDelay (s), shake (camera, radians).

const mix = (P, k, x, y, z, rx, ry, rz) => { P.x += (x - P.x) * k; P.y += (y - P.y) * k; P.z += (z - P.z) * k; P.rx += (rx - P.rx) * k; P.ry += (ry - P.ry) * k; P.rz += (rz - P.rz) * k; };

const bayonet = {
  def: { id: 'bayonet', name: 'Bayonet rifle', damage: { body: 70, head: 220, limb: 45 }, pellets: 1, interval: 0.24, auto: false, holdRate: 1.5, magSize: 12, reserveMax: 96, reserveStart: 48, range: 320, falloff: [110, 260, 0.75], reloadTime: 2.3, sound: 'bayonet', adsFov: 0.33,
    melee: false, ammoless: false, penetrate: 0, moveFactor: 1, spread: [0.024, 0.026, 0.0004, 0.0022, 0.022, 0.003], bloom: 0.4, kick: [3.4, 7.5, 3.0, 9], cam: [0.021, 0, 0.009], flash: 1.1,
    attacks: { stab: { kind: 'stab', damage: 120, headDamage: 120, range: 2.4, arc: 0.5, maxTargets: 1, duration: 0.55, hitDelay: 0.17, shake: 0.006 } } },
  view: { hip: [0.170, -0.180, -0.290], rot: [0.045, 0.190, -0.15], eye: 0.17, aimSpeed: 13 },
  parts: ['trigger', 'bolt', 'mag'], handL: 'handL', magAt: 0.62, scope: 'cross', cases: 12,
  world: { muzzle: [0.001, 0.610], foregrip: [-0.045, 0.372] },
  setup(v, { THREE }) { // light, coated lens ends as in the sketch
    const m = new THREE.MeshPhysicalMaterial({ color: 0xb4d2de, roughness: 0.03, metalness: 0.9, envMapIntensity: 1.3, clearcoat: 1, emissive: 0x33505c, emissiveIntensity: 0.2 });
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.0262, 48), m); d.position.set(0, v.sight.y, -v.sight.a - 0.0055); v.root.add(d);
  },
  anim(v, { t, busy, empty, emptyReload, cyc, melee, mt, P, L, ease, pulse }) {
    let my = 0, mz = 0, mx = 0, mr = 0, bolt = 0;
    if (busy) { // the magazine sits in the grip: roll the rifle in, pull it down, seat a new one, work the bolt
      const k = ease(0, 0.12, t) * (1 - ease(0.88, 1, t));
      P.rx += k * 0.30; P.rz -= k * 0.42; P.ry += k * 0.22; P.y += k * 0.075; P.x -= k * 0.035; P.z -= k * 0.09;
      const go = ease(0.05, 0.20, t) * (1 - ease(0.70, 0.86, t)), out = ease(0.22, 0.36, t) * (1 - ease(0.44, 0.60, t)), slap = pulse(0.59, 0.66, t);
      my = -out * 0.30; mz = out * 0.09; mx = -out * 0.05; mr = out * 0.35;
      L.z = go * 0.270 + mz; L.y = go * -0.150 + my; L.x = go * 0.012 + mx; L.rx = go * 0.10 + out * 0.2; L.rz = out * 0.12;
      P.y += slap * 0.012; P.rx += slap * 0.03 - pulse(0.20, 0.27, t) * 0.03;
      if (emptyReload) { bolt = 1 - ease(0.76, 0.80, t); P.rz += pulse(0.74, 0.86, t) * 0.08; }
    } else if (empty) bolt = 1;
    if (melee) { // stab: draw back, drive the blade forward and slightly up, recover
      const back = ease(0, 0.16, mt) * (1 - ease(0.18, 0.32, mt)), out = ease(0.16, 0.32, mt) * (1 - ease(0.46, 1, mt));
      P.z += back * 0.09 - out * 0.19; P.x += back * 0.015 - out * 0.045; P.y += back * -0.02 + out * 0.020; P.rx += back * -0.05 + out * 0.05; P.ry += back * 0.05 + out * 0.02; P.rz += back * 0.10 - out * 0.32;
    }
    v.bolt.position.z = Math.max(cyc, bolt) * 0.048;
    v.mag.position.set(mx, my, mz); v.mag.rotation.x = mr;
  },
};

// The axe swings through large angles, so its sleeves are separate: the gloves turn around the shaft and the forearms keep pointing at the shoulders.
const GRIP_Z = -0.087, PIVOT_Z = -0.08;
function aimArm(k, P, off, arm, side) {
  const { q, qi, s, d, r, base, wrist } = k;
  s.set(0, k.y, GRIP_Z - PIVOT_Z).applyQuaternion(q); d.set(side * 0.36 - P.x - s.x, -0.56 - P.y - s.y, 0.30 - P.z - PIVOT_Z - s.z).applyQuaternion(qi); // hand to shoulder, axe space
  const flat = Math.hypot(d.x, d.z), len = d.length(); let turn = Math.atan2(d.x, d.z) - Math.atan2(wrist.x, wrist.z - GRIP_Z);
  turn = Math.atan2(Math.sin(turn), Math.cos(turn)); turn = Math.max(-1.3, Math.min(1.3, turn)) * Math.min(1, flat / len * 1.6);
  off.ry = turn; off.x = -Math.sin(turn) * GRIP_Z; off.z = GRIP_Z - Math.cos(turn) * GRIP_Z;
  r.copy(wrist); r.z -= GRIP_Z; r.applyAxisAngle(k.up, turn); r.z += GRIP_Z; // wrist after the turn
  d.y += k.y; d.z += GRIP_Z; d.sub(r).normalize(); arm.quaternion.setFromUnitVectors(base, d);
  s.copy(wrist).applyQuaternion(arm.quaternion); arm.position.copy(r).sub(s);
}

const HIP = [0.335, -0.345, -0.500];
const axe = {
  def: { id: 'axe', name: 'Battle axe', damage: { body: 150, head: 300, limb: 150 }, pellets: 0, interval: 0.62, auto: true, magSize: 0, reserveMax: 0, reserveStart: 0, range: 2.6, falloff: [1, 2, 1], reloadTime: 1, sound: 'rifle', adsFov: 1,
    melee: true, ammoless: true, penetrate: 0, moveFactor: 1, spread: [0.01, 0, 0.01, 0, 0, 0], bloom: 0, kick: [0, 0, 0, 0], cam: [0, 0, 0], flash: 0,
    attacks: {
      light: { kind: 'light', damage: 150, headDamage: 300, range: 2.6, arc: 1.22, maxTargets: 3, duration: 0.62, hitDelay: 0.25, shake: 0.004 },
      heavy: { kind: 'heavy', damage: 300, headDamage: 300, range: 2.7, arc: 0.6, maxTargets: 1, duration: 1.1, hitDelay: 0.53, shake: 0.016 },
    } },
  view: { hip: HIP, rot: [-0.30, 0.16, 0.24], sprint: { p: [0.03, -0.03, 0.04], r: [0.30, 0.10, -0.42] }, swap: 1.1 },
  parts: ['armR', 'armL'], handL: 'handL', magAt: 1, scope: null, cases: 0,
  world: { muzzle: [0.40, 0.087], foregrip: [-0.192, 0.087] },
  setup(v, { THREE }) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0), q = new THREE.Quaternion(), qi = new THREE.Quaternion();
    const arm = (y, wrist, elbow) => ({ y, up, q, qi, s: V(0, 0, 0), d: V(0, 0, 0), r: V(0, 0, 0), wrist, base: elbow.sub(wrist).normalize() });
    v.e = new THREE.Euler(0, 0, 0, 'YXZ'); v.kR = arm(-0.076, V(0.056, -0.092, -0.011), V(0.250, -0.420, 0.42)); v.kL = arm(-0.192, V(-0.056, -0.208, -0.011), V(-0.250, -0.536, 0.42));
  },
  anim(v, c) {
    if (c.melee) axe.swing(c);
    const P = c.P; v.e.set(P.rx, P.ry, P.rz); v.kR.q.setFromEuler(v.e); v.kR.qi.copy(v.kR.q).invert();
    aimArm(v.kR, P, c.H, v.armR, 1); aimArm(v.kL, P, c.L, v.armL, -1);
  },
  swing({ melee, mt, side, P, ease }) {
    if (melee.kind === 'heavy') { // over the shoulder, then straight down
      const up = ease(0, 0.34, mt), hit = ease(0.40, 0.50, mt), back = ease(0.66, 1, mt), sink = ease(0.50, 0.58, mt) * (1 - back);
      mix(P, up * (1 - hit), 0.13, -0.10, -0.40, 0.62, 0.05, 0.10);
      mix(P, hit * (1 - back), 0.055, -0.215 - sink * 0.045, -0.60, -1.22 - sink * 0.14, 0.05, 0.04);
      return;
    }
    // alternating: wind up on one side, sweep the head through the middle of the view to the other side
    const s = side, wind = ease(0, 0.24, mt), go = ease(0.24, 0.60, mt), back = ease(0.62, 1, mt), w = wind * (1 - back), arc = -0.85 + go * 1.85;
    mix(P, w, 0.02 + s * (0.17 - go * 0.30), -0.185 - Math.abs(arc) * 0.04, -0.50, -0.55 - Math.sin(go * Math.PI) * 0.62 - go * 0.25, arc * s, s * (-0.30 + go * 0.55));
  },
};

// What everybody starts with. The fist turns with the knife, the sleeve keeps pointing at the shoulder, as with the axe.
const KNIFE = [0.185, -0.190, -0.380];
const knife = {
  def: { id: 'knife', name: 'Knife', damage: { body: 60, head: 120, limb: 60 }, pellets: 0, interval: 0.40, auto: true, magSize: 0, reserveMax: 0, reserveStart: 0, range: 2.1, falloff: [1, 2, 1], reloadTime: 1, sound: 'rifle', adsFov: 1,
    melee: true, ammoless: true, penetrate: 0, moveFactor: 1.05, spread: [0.01, 0, 0.01, 0, 0, 0], bloom: 0, kick: [0, 0, 0, 0], cam: [0, 0, 0], flash: 0,
    attacks: {
      light: { kind: 'light', damage: 60, headDamage: 120, range: 2.1, arc: 0.9, maxTargets: 1, duration: 0.40, hitDelay: 0.14, shake: 0.002 },
      heavy: { kind: 'heavy', damage: 150, headDamage: 300, range: 2.3, arc: 0.5, maxTargets: 1, duration: 0.80, hitDelay: 0.30, shake: 0.008 },
    } },
  view: { hip: KNIFE, rot: [-0.62, 0.30, 0.34], sprint: { p: [0.02, -0.04, 0.05], r: [0.35, 0.10, -0.30] }, swap: 0.7 },
  parts: ['armR'], handL: null, magAt: 1, scope: null, cases: 0,
  world: { muzzle: [0.18, 0.087], foregrip: [-0.06, 0.087] },
  setup(v, { THREE }) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), wrist = V(0.052, -0.078, -0.011);
    v.e = new THREE.Euler(0, 0, 0, 'YXZ'); v.kR = { y: -0.062, up: V(0, 1, 0), q: new THREE.Quaternion(), qi: new THREE.Quaternion(), s: V(0, 0, 0), d: V(0, 0, 0), r: V(0, 0, 0), wrist, base: V(0.250, -0.420, 0.42).sub(wrist).normalize() };
  },
  anim(v, c) {
    if (c.melee) knife.swing(c);
    const P = c.P; v.e.set(P.rx, P.ry, P.rz); v.kR.q.setFromEuler(v.e); v.kR.qi.copy(v.kR.q).invert(); aimArm(v.kR, P, c.H, v.armR, 1);
  },
  swing({ melee, mt, side, P, ease }) {
    if (melee.kind === 'heavy') { // draw back, then the point straight ahead
      const back = ease(0, 0.28, mt) * (1 - ease(0.30, 0.40, mt)), out = ease(0.30, 0.42, mt) * (1 - ease(0.55, 1, mt));
      mix(P, back, 0.23, -0.17, -0.27, -1.15, 0.20, 0.25); mix(P, out, 0.045, -0.130, -0.68, -1.42, 0.10, 0.10); return;
    }
    // slashes from the right and from the left in turn
    const s = side, wind = ease(0, 0.20, mt), go = ease(0.20, 0.58, mt), back = ease(0.60, 1, mt), w = wind * (1 - back), arc = -0.8 + go * 1.7;
    mix(P, w, 0.03 + s * (0.17 - go * 0.32), -0.150 - Math.abs(arc) * 0.03, -0.46 - Math.sin(go * Math.PI) * 0.08, -0.95, arc * s * 0.8, s * (-0.55 + go * 1.25));
  },
};

export const WEAPONS_A = { bayonet, axe, knife };
