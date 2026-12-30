// Lightning gun from the fourth drawing: table, pose and animation (geometry in assets/weapon/lightning.json).
// Structure: see SPEC consumer in weapon.js. a = forward from the receiver rear, y up; gun space is z = -a.
const mixer = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return [t * t * (3 - 2 * t), t * t * t * (t * (t * 6 - 15) + 10)]; };
/** The left (side -1) or right (1) skin of the body, the same shape as in the model builder; a between 0.21 and 0.55. */
function skin(a, y, side) {
  const T = 0.148 - 0.077 * mixer(0.40, 0.552, a)[1], B = -0.034 + 0.070 * mixer(0.21, 0.552, a)[0] ** 0.9, W = 0.058 - 0.0405 * mixer(0.38, 0.552, a)[1];
  const h = (T - B) / 2, k = Math.min(1, Math.abs((y - (T + B) / 2) / h)); return side * W * (1 - k ** 2.35) ** (1 / 2.35);
}
const BOLT = [[1, 0], [0.64, 0.02], [0.15, 0.40], [0.53, 0.63], [0, 1], [0.83, 0.73], [0.48, 0.37]]; // as drawn, x forward, y down
function boltTexture(THREE) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 384; const x = c.getContext('2d'), path = () => { x.beginPath(); BOLT.forEach(([u, v], i) => x[i ? 'lineTo' : 'moveTo'](28 + u * 200, 28 + v * 328)); x.closePath(); };
  x.lineJoin = 'round'; path(); x.shadowColor = '#2a7bff'; x.shadowBlur = 26; x.strokeStyle = '#0a2a80'; x.lineWidth = 16; x.stroke(); x.shadowBlur = 0; x.fillStyle = '#5cb8ff'; x.fill(); x.save(); path(); x.clip(); x.filter = 'blur(7px)'; x.strokeStyle = '#1c63e8'; x.lineWidth = 14; path(); x.stroke(); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const lightning = {
  // arc: the shock takes the zombie nearest to the line of fire within `cone` radians and jumps on to `jumps` others within `radius` metres; every jump keeps `keep` of the force
  def: { id: 'lightning', name: 'Lightning gun', damage: { body: 210, head: 320, limb: 210 }, pellets: 1, interval: 0.46, auto: true, magSize: 14, reserveMax: 70, reserveStart: 28, range: 48, falloff: [26, 48, 0.6], reloadTime: 2.7, sound: 'lightning', adsFov: 0.75,
    melee: false, ammoless: false, penetrate: 0, moveFactor: 0.92, arc: { cone: 0.075, jumps: 4, radius: 6.5, keep: 0.8 },
    spread: [0.020, 0.010, 0.006, 0.004, 0.012, 0.006], bloom: 0.3, kick: [2.2, 4.2, 4.0, 9], cam: [0.013, 0, 0.014], flash: 1.1, cool: true },
  view: { hip: [0.190, -0.238, -0.310], rot: [0.035, 0.110, -0.070], eye: 0.30, aimSpeed: 11, swap: 1.2 },
  parts: ['trigger', 'mag'], handL: 'handL', magAt: 0.62, scope: null, cases: 0,
  world: { muzzle: [0.0535, 0.632], foregrip: [-0.072, 0.335] },
  setup(v, { THREE }) {
    const map = boltTexture(THREE), a0 = 0.237, a1 = 0.353, y0 = 0.140, y1 = -0.018, N = 14; v.glow = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false });
    for (const side of [-1, 1]) {
      const g = new THREE.PlaneGeometry(1, 1, N, N), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, d = 0.5 - p.getY(i), a = a0 + (a1 - a0) * (side < 0 ? 1 - u : u), y = y0 + (y1 - y0) * d; p.setXYZ(i, skin(a, y, side) + side * 0.0009, y, -a); }
      const uv = g.attributes.uv; if (side < 0) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      if (side > 0) g.index.array.reverse(); v.glow.side = THREE.DoubleSide; const m = new THREE.Mesh(g, v.glow); m.renderOrder = 2; m.frustumCulled = false; v.root.add(m);
    }
    v.tip = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })); v.tip.position.set(0, 0.0535, -0.622); v.root.add(v.tip);
    v.charge = 1;
  },
  anim(v, c) {
    const { t, P, L, ease, pulse } = c; let mx = 0, my = 0, mz = 0, mr = 0, full = c.empty ? 0 : 1;
    if (c.busy) { // the spent striped cell is pulled down out of its cradle, a full one is pressed in
      const tilt = ease(0, 0.12, t) * (1 - ease(0.88, 1, t)), out = ease(0.16, 0.32, t) * (1 - ease(0.42, 0.60, t)), slap = pulse(0.58, 0.67, t);
      P.rx += tilt * 0.20; P.rz -= tilt * 0.42; P.ry += tilt * 0.10; P.y += tilt * 0.085; P.x -= tilt * 0.025; P.z -= tilt * 0.05;
      my = -out * 0.34; mz = out * 0.10; mx = -out * 0.10; mr = out * 0.45; L.x = mx; L.y = my; L.z = mz; L.rx = out * 0.30;
      P.y += slap * 0.012; P.rx += slap * 0.025; full = t < 0.62 ? 0 : 1;
    }
    v.mag.position.set(mx, my, mz); v.mag.rotation.x = mr * 0.4; v.mag.visible = !c.busy || t < 0.34 || t > 0.40;
    v.charge += ((c.sinceShot < 0.10 ? 0.15 : full) - v.charge) * Math.min(1, c.dt * (c.sinceShot < 0.10 ? 40 : 7));
    const flick = 0.92 + 0.08 * Math.sin(c.time * 47) * Math.sin(c.time * 31), k = (0.16 + 1.5 * v.charge) * flick; v.glow.color.setRGB(k, k * 1.05, k * 1.25);
    v.tip.material.color.setRGB(0.3 + 1.2 * v.charge * flick, 0.5 + 2.2 * v.charge * flick, 0.8 + 5 * v.charge * flick);
  },
};
export const WEAPONS_E = { lightning };
