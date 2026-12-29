// Minigun and RPG from the third drawing: tables, poses and animation (geometry in assets/weapon/{minigun,rpg}.json).
// Structure: see SPEC consumer in weapon.js. a = forward from the receiver rear, y up; gun space is z = -a.
const AXIS = 0.020; // height of the axis the barrels turn around

const minigun = {
  def: { id: 'minigun', name: 'Minigun', damage: { body: 25, head: 58, limb: 18 }, pellets: 1, interval: 0.05, auto: true, magSize: 200, reserveMax: 600, reserveStart: 200, range: 160, falloff: [30, 90, 0.5], reloadTime: 4.2, sound: 'minigun', adsFov: 0.82,
    melee: false, ammoless: false, penetrate: 1, moveFactor: 0.68, spinUp: 0.55, crouchRecoil: 0.5,
    spread: [0.034, 0.012, 0.018, 0.006, 0.020, 0.010], bloom: 0.07, kick: [0.85, 1.5, 1.7, 4.5], cam: [0.0030, 0.0001, 0.0060], flash: 1.05 },
  view: { hip: [0.190, -0.350, -0.520], rot: [0.120, 0.060, -0.050], eye: 0.44, aimSpeed: 8, swap: 1.7, sprint: { p: [-0.02, -0.03, 0.05], r: [-0.16, 0.38, 0.10] } },
  parts: ['trigger', 'barrels', 'mag'], handL: 'handL', magAt: 0.60, scope: null, cases: 24,
  world: { muzzle: [0.053, 0.846], foregrip: [0.138, 0.226] },
  setup(v) { v.turn = 0; },
  anim(v, c) {
    const { t, P, L, ease, pulse } = c; let mx = 0, my = 0, mr = 0;
    if (c.busy) { // the empty box drops off on the left, a full one is hooked on, the belt is slapped in
      const tilt = ease(0, 0.10, t) * (1 - ease(0.90, 1, t)), go = ease(0.03, 0.14, t) * (1 - ease(0.84, 0.95, t)), out = ease(0.18, 0.32, t) * (1 - ease(0.40, 0.57, t)), slap = pulse(0.56, 0.64, t), belt = pulse(0.68, 0.82, t);
      P.rx += tilt * 0.10; P.rz += tilt * 0.34; P.ry -= tilt * 0.10; P.y += tilt * 0.060; P.x += tilt * 0.030;
      mx = -out * 0.16; my = -out * 0.34; mr = out * 0.35;
      L.x = go * -0.135 + mx; L.y = go * -0.175 + my + belt * 0.12; L.z = go * 0.190; L.rz = go * 0.75;
      P.y += slap * 0.012 - belt * 0.004; P.rz += slap * 0.03;
    }
    v.mag.position.set(mx, my, 0); v.mag.rotation.z = mr; if (c.busy) v.mag.visible = t < 0.33 || t > 0.39; else v.mag.visible = true;
    v.turn = (v.turn + c.spin * c.spin * 42 * c.dt) % (Math.PI * 2);
    const cs = Math.cos(v.turn), sn = Math.sin(v.turn); v.barrels.rotation.z = v.turn; v.barrels.position.set(AXIS * sn, AXIS - AXIS * cs, 0);
    // the running motor trembles through the housing
    const k = c.spin * (c.sinceShot < 0.1 ? 1 : 0.35); P.x += Math.sin(c.time * 91) * 0.0011 * k; P.y += Math.sin(c.time * 113) * 0.0012 * k; P.rz += Math.sin(c.time * 74) * 0.004 * k;
  },
};

const rpg = {
  // damage = direct hit; everything within blast.radius gets blast.damage, less towards the edge
  def: { id: 'rpg', name: 'RPG', damage: { body: 450, head: 450, limb: 450 }, pellets: 1, interval: 0.9, auto: false, magSize: 1, reserveMax: 8, reserveStart: 4, range: 220, falloff: [200, 220, 1], reloadTime: 2.7, sound: 'rpg', adsFov: 0.62,
    melee: false, ammoless: false, penetrate: 0, moveFactor: 0.85, crouchRecoil: 0.6, blast: { radius: 6.5, damage: 520, speed: 48, targets: 24 },
    spread: [0.022, 0.018, 0.0015, 0.0060, 0.010, 0.004], bloom: 0.5, kick: [4.2, 7.5, 3.0, 10], cam: [0.030, 0, 0.014], flash: 0.9 },
  view: { hip: [0.200, -0.150, -0.345], rot: [0.040, 0.175, -0.080], eye: 0.34, aimSpeed: 10, swap: 1.4, sprint: { p: [-0.03, -0.03, 0.02], r: [0.34, 0.42, 0.20] } },
  parts: ['trigger', 'rocket'], handL: 'handL', magAt: 0.66, scope: null, cases: 0,
  world: { muzzle: [0.044, 0.440], foregrip: [0.020, 0.262] },
  setup() {},
  anim(v, c) {
    const { t, P, L, ease, pulse } = c; let show = !c.empty, x = 0, y = 0, z = 0, r = 0;
    if (c.busy) { // muzzle up and across, a new rocket comes from below and slides in with a click
      const tilt = ease(0, 0.14, t) * (1 - ease(0.84, 1, t)), away = ease(0.06, 0.24, t), back = ease(0.32, 0.50, t), push = ease(0.52, 0.66, t), home = ease(0.72, 0.88, t), click = pulse(0.64, 0.74, t);
      P.rx += tilt * 0.10; P.ry += tilt * 0.42; P.rz += tilt * 0.16; P.y -= tilt * 0.015; P.x -= tilt * 0.060; P.z += tilt * 0.10;
      x = (1 - back) * -0.16; y = (1 - back) * -0.36; z = -(1 - push) * 0.150; r = (1 - back) * -0.5; show = t > 0.30;
      // the hand leaves the tube, holds the rocket behind its head while it goes in, and returns
      const hold = away * (1 - home); L.x = hold * 0.004 + (away - back) * -0.16; L.y = (away - back) * -0.36 - hold * 0.006; L.z = hold * -0.165 - (back - push) * 0.150; L.rx = (away - back) * -0.25;
      P.z += click * 0.016; P.rx -= click * 0.02;
    }
    v.rocket.visible = show; v.rocket.position.set(x, y, z); v.rocket.rotation.x = r;
  },
};

export const WEAPONS_C = { minigun, rpg };
