// Drum pistol and heavy rifle from the second drawing: tables, poses and animation (geometry in assets/weapon/{drum,heavy}.json).
// Structure: see SPEC consumer in weapon.js. a = forward from the receiver rear, y up; gun space is z = -a.
const D_Y = -0.2360, D_A = 0.092, BIPOD_Y = -0.048, BIPOD_A = 0.445;

const drum = {
  def: { id: 'drum', name: 'Trommelpistool', damage: { body: 26, head: 70, limb: 18 }, pellets: 1, interval: 0.07, auto: true, magSize: 75, reserveMax: 450, reserveStart: 150, range: 110, falloff: [18, 55, 0.45], reloadTime: 2.6, sound: 'drum', adsFov: 0.75,
    melee: false, ammoless: false, penetrate: 0, moveFactor: 1,
    spread: [0.026, 0.018, 0.0075, 0.006, 0.030, 0.014], bloom: 0.13, kick: [1.25, 4.6, 3.4, 9], cam: [0.0072, 0.0005, 0.0090], flash: 0.85 },
  view: { hip: [0.105, -0.032, -0.345], rot: [0.060, 0.150, -0.340], eye: 0.38, aimSpeed: 17, sprint: { p: [-0.015, -0.020, 0.07], r: [0.40, 0.32, 0.12] } },
  parts: ['trigger', 'slide', 'mag', 'key'], handL: 'handL', magAt: 0.62, scope: null, cases: 18,
  world: { muzzle: [-0.0125, 0.369], foregrip: [-0.075, 0.100] },
  setup(v, { THREE }) { // glowing post on the sight line
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.00125, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.30, 0.03), fog: false }));
    m.position.set(0, 0.0205, -0.3432); v.root.add(m); v.wind = 0; v.windTo = 0; v.lastCyc = 0;
  },
  anim(v, c) {
    const { t, P, L, ease, pulse, lerp } = c; let my = 0, mz = 0, mx = 0, mr = 0, back = 0; v.mag.visible = true;
    if (c.busy) {
      const tilt = ease(0, 0.10, t) * (1 - ease(0.86, 1, t)), slap = pulse(0.59, 0.68, t);
      P.rx += tilt * 0.26; P.rz -= tilt * 0.34; P.ry += tilt * 0.16; P.y += tilt * 0.085; P.x -= tilt * 0.030; P.z -= tilt * 0.050;
      // the left hand takes the drum from below, drops it, and brings up a full one
      const go = ease(0.02, 0.14, t) * (1 - ease(0.70, 0.86, t)), out = ease(0.17, 0.33, t) * (1 - ease(0.42, 0.60, t));
      my = -out * 0.36; mx = -out * 0.10; mz = out * 0.07; mr = out * 0.30;
      L.x = go * -0.026 + mx; L.y = go * -0.155 + my; L.z = go * 0.030 + mz; L.rx = go * 0.20 + out * 0.15; L.rz = out * 0.12;
      P.y += slap * 0.014; P.rx += slap * 0.045 - pulse(0.16, 0.23, t) * 0.03;
      if (c.emptyReload) { back = 1 - ease(0.80, 0.83, t); P.rx += pulse(0.80, 0.90, t) * 0.05; }
    } else if (c.empty) back = 1;
    v.slide.position.z = Math.max(c.cyc, back * 0.92) * 0.034;
    v.mag.position.set(mx, my, mz); v.mag.rotation.x = mr;
    // the square hub on the drum winds on with every shot
    if (c.cyc > 0 && v.lastCyc === 0) v.windTo += 0.30; v.lastCyc = c.cyc;
    v.wind = lerp(v.wind, v.windTo, 1 - Math.exp(-22 * c.dt)); if (v.wind > 6.283185) { v.wind -= 6.283185; v.windTo -= 6.283185; }
    const a = v.wind + mr, cs = Math.cos(a), sn = Math.sin(a), mcs = Math.cos(mr), msn = Math.sin(mr); // hub centre follows the drum
    const cy = D_Y * mcs + D_A * msn, cz = D_Y * msn - D_A * mcs;
    v.key.rotation.x = a; v.key.position.set(mx, my + cy - (D_Y * cs + D_A * sn), mz + cz - (D_Y * sn - D_A * cs));
  },
};

const heavy = {
  def: { id: 'heavy', name: 'Zwaar geweer', damage: { body: 95, head: 260, limb: 60 }, pellets: 1, interval: 0.16, auto: true, magSize: 20, reserveMax: 120, reserveStart: 40, range: 320, falloff: [120, 300, 0.75], reloadTime: 3.2, sound: 'heavy', adsFov: 0.28,
    melee: false, ammoless: false, penetrate: 2, moveFactor: 0.82, crouchRecoil: 0.45,
    spread: [0.036, 0.030, 0.0006, 0.0050, 0.026, 0.0045], bloom: 0.26, kick: [3.2, 6.2, 3.2, 9], cam: [0.0175, 0.0007, 0.0085], flash: 0.28 },
  view: { hip: [0.150, -0.172, -0.255], rot: [0.030, 0.085, -0.085], eye: 0.09, aimSpeed: 9, swap: 1.6, sprint: { p: [-0.02, -0.045, 0.03], r: [0.16, 0.62, 0.26] } },
  parts: ['trigger', 'bolt', 'mag', 'bipod'], handL: 'handL', magAt: 0.56, scope: 'mil', cases: 8,
  world: { muzzle: [0.002, 0.862], foregrip: [-0.030, 0.345] },
  setup(v, { lens }) { lens(0.0179, 0.0265, 0.084, false); lens(0.0187, 0.3020, 0.084, true); v.legs = 0; },
  anim(v, c) {
    const { t, P, L, ease, pulse, lerp } = c; let my = 0, mz = 0, mx = 0, mr = 0, rack = 0;
    if (c.busy) {
      const tilt = ease(0, 0.10, t) * (1 - ease(0.88, 1, t));
      P.rx += tilt * 0.16; P.rz -= tilt * 0.46; P.ry += tilt * 0.10; P.y += tilt * 0.115; P.z -= tilt * 0.07; P.x -= tilt * 0.01;
      const go = ease(0.03, 0.15, t) * (1 - ease(0.66, 0.80, t)), out = ease(0.17, 0.30, t) * (1 - ease(0.38, 0.53, t)), slap = pulse(0.52, 0.60, t);
      my = -out * 0.36; mz = out * 0.05; mx = -out * 0.05; mr = out * 0.18;
      L.x = go * -0.004 + mx; L.y = go * -0.120 + my; L.z = go * 0.115 + mz; L.rx = go * 0.10 + out * 0.15;
      P.y += slap * 0.013; P.rx += slap * 0.032 - pulse(0.16, 0.22, t) * 0.02;
      if (c.emptyReload) { rack = 1 - ease(0.82, 0.85, t); P.rz += pulse(0.80, 0.92, t) * 0.09; P.z += pulse(0.82, 0.90, t) * 0.012; }
    } else if (c.empty) rack = 1;
    v.bolt.position.z = Math.max(c.cyc, rack) * 0.062;
    v.mag.position.set(mx, my, mz); v.mag.rotation.x = mr;
    // the legs swing a little with the kick
    v.legs = lerp(v.legs, c.cyc > 0 ? 0.10 : 0, 1 - Math.exp(-14 * c.dt));
    const r = v.legs, cs = Math.cos(r), sn = Math.sin(r); v.bipod.rotation.x = r;
    v.bipod.position.set(0, BIPOD_Y - (BIPOD_Y * cs + BIPOD_A * sn), -BIPOD_A - (BIPOD_Y * sn - BIPOD_A * cs));
  },
};

export const WEAPONS_B = { drum, heavy };
