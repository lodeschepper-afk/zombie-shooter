// Pump shotgun: table, poses and animation (geometry in assets/weapon/shotgun.json).
// Structure: see SPEC consumer in weapon.js. a = forward from the receiver rear, y up; gun space is z = -a.
const shotgun = {
  // shells: loaded one at a time, [reaching for the first, each shell, back to the pump, the same with a pump stroke when it was empty] in seconds.
  // pump: the stroke after a shot, [start, end] in seconds.
  def: { id: 'shotgun', name: 'Pump shotgun', damage: { body: 17, head: 30, limb: 12 }, pellets: 10, interval: 0.86, auto: false, magSize: 5, reserveMax: 60, reserveStart: 25, range: 70, falloff: [7, 26, 0.2], reloadTime: 3.4, sound: 'shotgun', adsFov: 0.78,
    melee: false, ammoless: false, penetrate: 0, moveFactor: 1, shells: [0.30, 0.46, 0.26, 0.66], pump: [0.20, 0.66],
    spread: [0.044, 0.010, 0.036, 0.004, 0.012, 0.006], bloom: 0.5, kick: [5.6, 12, 5.0, 16], cam: [0.040, 0, 0.018], flash: 1.35 },
  view: { hip: [0.150, -0.162, -0.250], rot: [0.030, 0.090, -0.085], eye: 0.17, aimSpeed: 13 },
  parts: ['trigger', 'bolt', 'pump', 'shell'], handL: 'handL', magAt: 2, scope: null, cases: 6,
  world: { muzzle: [0.015, 0.610], foregrip: [-0.024, 0.412] },
  setup(v, { THREE }) { // glowing post at the front
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.0017, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.30, 0.03), fog: false })); m.position.set(0, 0.0508, -0.5175); v.root.add(m);
  },
  anim(v, c) {
    const { P, L, H, ease, pulse } = c, k = c.shell; let back = 0; v.shell.visible = false;
    if (c.busy) { // the gun tips over, the left hand feeds shells into the gate below
      const inn = k.phase === 1 ? ease(0, 1, k.t) : k.phase === 3 ? 1 - ease(0, k.pump ? 0.46 : 0.9, k.t) : 1;
      P.rx += inn * 0.34; P.rz -= inn * 0.62; P.ry += inn * 0.12; P.y += inn * 0.125; P.x -= inn * 0.040; P.z -= inn * 0.080;
      let hx = 0, hy = -0.125, hz = 0.200;
      if (k.phase === 2) {
        const up = ease(0.08, 0.50, k.t), push = ease(0.54, 0.76, k.t), away = ease(0.82, 1, k.t);
        hx = -0.030 * (1 - up); hy = -0.200 + up * 0.095 - away * 0.075; hz = 0.215 - push * 0.045 + away * 0.030;
        v.shell.visible = k.t < 0.78; v.shell.position.set(hx, hy + 0.098, hz - 0.206); v.shell.rotation.x = (1 - up) * 0.4; P.y += push * (1 - away) * 0.006; P.rx += push * (1 - away) * 0.020;
      }
      const go = k.phase === 3 ? 1 - ease(0.1, k.pump ? 0.46 : 1, k.t) : inn; L.x = hx * go; L.y = hy * go; L.z = hz * go; L.rx = go * 0.25;
      if (k.phase === 3 && k.pump) back = pulse(0.46, 0.95, k.t);
    } else if (c.sinceShot < 0.8) { const [a, b] = shotgun.def.pump, s = (c.sinceShot - a) / (b - a); back = s < 0.5 ? ease(0, 0.45, s) : 1 - ease(0.55, 1, s); }
    if (back > 0) { const h = 1 - c.aim * 0.65; P.rx += back * 0.060 * h; P.rz -= back * 0.10 * h; P.y -= back * 0.012 * h; P.z += back * 0.010; L.z += back * 0.078; }
    v.pump.position.z = back * 0.078; v.bolt.position.z = back * 0.062;
  },
};
export const WEAPONS_D = { shotgun };
