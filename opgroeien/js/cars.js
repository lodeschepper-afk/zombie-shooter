// The cars: how they drive, collide, look and sound. Who sits where, the condition of a car and when one is dropped live in
// session.js. The record of a car: { n number, kind, x, y, z, yaw, v speed, steer, t seconds since the call, hp, seats [ids], used, up upgraded }.
// Whoever sits behind the wheel simulates the car; the others follow what that player reports.
import * as THREE from 'three';
import { grow } from './grow.js';
import { DROP, createAirdrop, OUT } from './airdrop.js';
import { loadCar } from './car-models.js';
import { MOUNTS, buildUpgrade } from './car-up.js';

export { MOUNTS };

export const KINDS = ['tomos', 'pickup', 'rs6'];
/** seats: driver first, the others stand (in the bed, or through the open roof) and can shoot. Local: x to the right, z backwards.
 *  open: nothing around the riders, so they are seen and hit; two: a bike, which leans; mass: how hard it hits, compared with a car; count: how many are dropped.
 *  up: what the upgrade package brings, two waves later. boost: top speed with the rocket bottles; mount: the gun, turning round `at`, its muzzle `reach` metres away; nose: how far the ram sticks out. */
export const CARS = {
  tomos: { name: 'Knetter 50', title: 'Knetter 50', many: 'Three Knetters', wave: 3, count: 3, top: 15, reverse: 2.5, power: 8, brake: 14, grip: 7, lateral: 10, base: 1.24, half: [0.36, 0.95], ride: 0, seats: [[0, 0.02, 0.24], [0, 0.0, 0.66]], open: true, two: true, mass: 0.75,
    boxes: [{ x: 0, z: 0, hx: 0.2, hz: 0.88, y0: 0.1, y1: 0.95 }], eye: [4.4, 1.9], sound: 'tomos', words: ['Get on: Knetter 50', 'Ride on the back of the Knetter', 'Get off', 'Slide forward'],
    up: { wave: 4, title: 'Rocket bottles for the Knetter', boost: 27 } },
  pickup: { name: 'pickup', title: 'Pickup', wave: 5, top: 17, reverse: 7, power: 6.5, brake: 15, grip: 6, lateral: 9, base: 2.88, half: [0.9, 2.42], ride: 0.034, cab: [-0.38, 0.74, 0.02], seats: [[-0.38, -0.4, -0.35], [-0.38, 0.66, 0.95], [0.38, 0.66, 0.95], [0, 0.66, 1.75]],
    boxes: [{ x: 0, z: 0, hx: 0.88, hz: 2.4, y0: 0.35, y1: 1.12 }, { x: 0, z: -0.25, hx: 0.74, hz: 0.85, y0: 1, y1: 1.72 }], eye: [6.6, 2.5], sound: 'pickup',
    up: { wave: 6, title: 'Turret for the pickup', mount: 'turret', at: [0, 2.09, 1.45], reach: 1.15, back: 0.82, seats: { 2: [-0.58, 0.66, 0.95], 3: [0.58, 0.66, 0.95] } } },
  rs6: { name: 'Plofkraker RS', title: 'Plofkraker RS', wave: 7, top: 29, reverse: 9, power: 12.5, brake: 24, grip: 8, lateral: 15, base: 2.93, half: [0.98, 2.5], ride: 0.02, seats: [[-0.38, -0.55, -0.1], [0.34, 0.36, 0.02], [-0.34, 0.36, 0.62], [0.34, 0.36, 0.72]],
    boxes: [{ x: 0, z: 0, hx: 0.95, hz: 2.45, y0: 0.2, y1: 1.0 }, { x: 0, z: 0.45, hx: 0.68, hz: 1.35, y0: 0.9, y1: 1.44 }], eye: [6.4, 2.05], sound: 'rs6',
    up: { wave: 8, title: 'Spiked ram and rocket launcher for the Plofkraker RS', mount: 'launcher', at: [0, 1.8, 1.28], reach: 0.75, nose: 0.68 } },
};
export const landed = (c) => c.t >= DROP.land;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (k, dt) => 1 - Math.exp(-k * dt);
/** Point in the frame of a car to the world. */
export const place = (c, l, out) => { const k = Math.cos(c.yaw), s = Math.sin(c.yaw); return out.set(c.x + l[0] * k + l[2] * s, c.y + l[1], c.z - l[0] * s + l[2] * k); };
/** How much higher a small player stands in the back, so that everybody looks out over the edge: on a crate. */
export const liftOf = () => (1 - grow.s) * 1.62;
/** How far behind the turret its gunner stands; small arms need to be closer. */
const backOf = (U) => U.back - Math.min(1, (1 - grow.s) * 5) * 0.2;
/** The hips of whoever sits, in the frame of the car. */
const spot = [0, 0, 0];
function seatAt(c, i, o) {
  const S = grow.s, w = 1 - S, K = CARS[c.kind];
  if (K.two) { o[0] = 0; o[1] = i ? 1.0 + w * 0.6 : 1.15 + w * 0.05; o[2] = i ? 0.68 : 0.27 - w * 0.45; } else { const b = K.cab; o[0] = b[0]; o[1] = b[1] + w * 0.80; o[2] = b[2] - w * 0.35; } return o;
}
/** Where somebody in this seat stands or sits. The gunner walks round the turret; yaw: where they look. */
export function sitAt(c, i, out, yaw) {
  const K = CARS[c.kind], U = c.up && K.up, up = i || K.two ? liftOf() : 0; if (!U || !U.back || i !== 1) { place(c, U?.seats?.[i] || K.seats[i], out); out.y += up; return out; }
  place(c, [U.at[0], 0.72, U.at[2]], out); out.y += up; const b = backOf(U); out.x += Math.sin(yaw) * b; out.z += Math.cos(yaw) * b; return out;
}
/** The gun that whoever sits in this seat controls, or null: the turret belongs to the first one in the back, or to the driver while nobody stands there. */
export function mountOf(c, seat) { const U = c?.up && CARS[c.kind].up; if (!U?.mount) return null; return (U.back ? seat === 1 || (seat === 0 && !c.seats[1]) : seat === 0) ? MOUNTS[U.mount] : null; }
/** Who aims it now: a seat number, or -1. */
export const gunnerOf = (c) => { const U = c.up && CARS[c.kind].up; if (!U?.mount) return -1; return U.back && c.seats[1] ? 1 : c.seats[0] ? 0 : -1; };
/** Is this point within `more` metres of the bodywork? */
export function touches(c, x, z, more) { const h = CARS[c.kind].half, k = Math.cos(c.yaw), s = Math.sin(c.yaw), dx = x - c.x, dz = z - c.z, l = dx * s + dz * k; return Math.abs(dx * k - dz * s) < h[0] + more && l < h[1] + more && l > -h[1] - more - (c.up && CARS[c.kind].up.nose || 0); }

export function createCars({ scene, world, quality, effects, audio, compile, onCrash, onPlane, aimOf = () => null }) {
  const list = new Map(), p = new THREE.Vector3(), q = new THREE.Vector3(), models = {}, low = quality.tier === 'low' || quality.isTouch;
  const slotOf = (c) => c.n % (CARS[c.kind].count || 1); // one model for every car that can be there
  const model = (kind, slot = 0) => (models[kind + slot] ||= loadCar(kind, low, quality.anisotropy, slot).then(async (m) => { m.group.visible = false; scene.add(m.group); if (kind === 'rs6') m.body.add(sunroof()); m.up = buildUpgrade(kind); m.body.add(m.up.group); await compile(m.group); m.up.group.visible = false; return m; }).catch((e) => { console.warn('car', e); delete models[kind + slot]; return null; }));

  // ---- what small ones sit or stand on ----
  const wood = new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.8 }), dark = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.85 }), steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.9 }), pad = new THREE.MeshStandardMaterial({ color: 0xd8433a, roughness: 0.7 });
  const box = (g, m, w, h, d, x, y, z, r = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.x = r; b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  /** A child's seat; its origin is the middle of the cushion. The post reaches down to the frame. */
  function childSeat() {
    const g = new THREE.Group(); box(g, wood, 0.30, 0.025, 0.27, 0, -0.03, 0); box(g, pad, 0.26, 0.03, 0.23, 0, -0.005, 0); for (const x of [-0.1, 0, 0.1]) box(g, wood, 0.07, 0.24, 0.018, x, 0.13, 0.145, 0.12); box(g, dark, 0.30, 0.035, 0.024, 0, 0.22, 0.158, 0.12); box(g, dark, 0.30, 0.03, 0.024, 0, 0.06, 0.137, 0.12);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 12).translate(0, -0.5, 0), steel); post.position.y = -0.04; post.castShadow = true; g.add(post); g.userData.post = post; g.visible = false; return g;
  }
  /** A wooden crate of one unit high, its origin on the floor. */
  function crate() { const g = new THREE.Group(); box(g, dark, 0.44, 0.96, 0.44, 0, 0.48, 0); for (const y of [0.1, 0.37, 0.64, 0.9]) for (const s of [-1, 1]) { box(g, wood, 0.5, 0.2, 0.02, 0, y, s * 0.235); box(g, wood, 0.02, 0.2, 0.5, s * 0.235, y, 0); } box(g, wood, 0.5, 0.03, 0.5, 0, 0.985, 0); g.visible = false; return g; }
  const props = (m, i, make) => { const l = m.kidProps ||= []; if (!l[i]) { l[i] = make(); m.group.add(l[i]); } return l[i]; };
  function boost(c, K, m) {
    const S = grow.s; if (m.kidProps) for (const g of m.kidProps) if (g) g.visible = false; if (S > 0.9 || !landed(c)) return;
    if (K.two) { for (const i of [0, 1]) if (c.seats[i]) { const g = props(m, i, childSeat), a = seatAt(c, i, spot); g.visible = true; g.position.set(a[0], a[1] - 0.085 * S - 0.02, a[2] + 0.02); g.scale.setScalar(0.55 + 0.5 * S); g.userData.post.scale.y = Math.max(0.05, (g.position.y - (i ? 0.62 : 0.5)) / g.scale.y); } return; }
    if (c.kind !== 'pickup') return; const l = liftOf(); for (const i of [1, 2, 3]) if (c.seats[i] && !(c.up && i === 1)) { const a = c.up && K.up.seats[i] || K.seats[i], g = props(m, i, crate); g.visible = true; g.position.set(a[0], a[1], a[2]); g.scale.set(1, l, 1); }
    if (c.up && c.seats[1]) { const g = props(m, 1, crate), y = aimOf(c)?.yaw ?? c.yaw, r = y - c.yaw, U = K.up; g.visible = true; g.position.set(clamp(U.at[0] + Math.sin(r) * backOf(U), -0.5, 0.5), 0.70, Math.min(2.05, U.at[2] + Math.cos(r) * backOf(U))); g.scale.set(0.8, l, 0.8); }
  }

  function sunroof() { // the hole the passengers stand in
    const g = new THREE.Group(), hole = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.012, 1.15), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 })), frame = new THREE.MeshStandardMaterial({ color: 0x0c0d0e, roughness: 0.35 });
    g.add(hole); for (const [w, d, x, z] of [[1.06, 0.05, 0, -0.6], [1.06, 0.05, 0, 0.6], [0.05, 1.2, -0.51, 0], [0.05, 1.2, 0.51, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), frame); b.position.set(x, 0.004, z); g.add(b); }
    g.position.set(0, 1.462, 0.36); g.rotation.x = 0.035; g.name = 'sunroof'; g.visible = false; return g;
  }

  /** What belongs to the record c on this machine: the picture, the obstacle, the parachute. */
  function local(c) {
    let o = list.get(c.n); if (o) return o; const K = CARS[c.kind];
    o = { c, K, m: null, mover: { on: false, x: c.x, y: 0, z: c.z, yaw: c.yaw, boxes: K.boxes }, vx: 0, vz: 0, spin: 0, turn: 0, pitch: 0, roll: 0, px: 0, pz: 0, py: 0, lean: 0, dive: 0, was: 0, dust: 0, fume: 0, skid: 0, hit: 0, still: 0, down: false,
      drop: createAirdrop({ scene, world, cargo: true, smoke: (x, y, z) => effects.beacon(x, y, z), crumble: (x, y, z) => effects.impact(new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0), 'concrete'), onPlane: () => onPlane?.(c), onLand: (at) => { effects.burst(at, 2); audio.thud(at); audio.crash(at, 0.2); } }) };
    world.movers.push(o.mover); list.set(c.n, o); o.kick = 0; o.shots = 0; o.boost = 0; o.aim = { yaw: 0, pitch: 0 }; model(c.kind, slotOf(c)).then((m) => { o.m = m; }); return o;
  }
  function forget(n) { const o = list.get(n); if (!o) return; list.delete(n); o.drop.reset(); o.drop.dispose(); const i = world.movers.indexOf(o.mover); if (i >= 0) world.movers.splice(i, 1); if (o.m) o.m.group.visible = false; audio.engine(n, null); }

  const floor = (o, x, z, y) => { p.set(x, y + 0.12, z); const f = world.collide(p, 0.12, 0.4, o.mover).floorY; return f; };
  function settle(o, dt) { // height and slope from the ground below the four wheels
    const c = o.c, K = o.K, k = Math.cos(c.yaw), s = Math.sin(c.yaw), h = [], w = K.two ? 0 : 0.75; for (const [lx, lz] of [[-w, -K.base / 2], [w, -K.base / 2], [-w, K.base / 2], [w, K.base / 2]]) h.push(floor(o, c.x + lx * k + lz * s, c.z - lx * s + lz * k, c.y));
    const y = (h[0] + h[1] + h[2] + h[3]) / 4, a = ease(14, dt); if (!Number.isFinite(y)) return;
    c.y += (y - c.y) * a; o.pitch += (Math.atan2((h[0] + h[1] - h[2] - h[3]) / 2, K.base) - o.pitch) * a; o.roll += (Math.atan2((h[1] + h[3] - h[0] - h[2]) / 2, 1.5) - o.roll) * a;
  }
  /** One step behind the wheel. gas and wheel: -1..1, wheel to the right is positive. */
  function drive(c, dt, gas, wheel, hand, boost = false) {
    const o = local(c), K = o.K; o.boost = boost ? 0.12 : 0; if (boost) gas = 1; const top = boost ? K.up.boost : K.top, power = K.power * (boost ? 2.4 : 1); if (!landed(c)) return; const dead = c.hp <= 0;
    // speed along and across the car
    let fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), f = o.vx * fx + o.vz * fz, r = o.vx * -fz + o.vz * fx;
    const want = dead ? 0 : gas; if (want > 0.05) f += (f < -0.3 ? K.brake : power * Math.max(-1, 1 - (f / top) ** 2) * (f < 4 ? 1.2 : 1)) * want * dt; else if (want < -0.05) f += (f > 0.3 ? -K.brake : f > -K.reverse ? -K.power * 0.8 : 0) * -want * dt; else f -= Math.sign(f) * Math.min(Math.abs(f), (dead ? 5 : 2.2) * dt);
    if (hand) f -= Math.sign(f) * Math.min(Math.abs(f), 9 * dt); f -= f * Math.abs(f) * 0.0035 * dt;
    // steering: less lock at speed, as much as the tyres can take
    const max = Math.min(0.62, Math.atan(K.lateral * K.base / Math.max(1, f * f))) * (hand ? 1.35 : 1); c.steer += (clamp(wheel, -1, 1) * max - c.steer) * ease(Math.abs(wheel) > 0.05 ? 7 : 10, dt);
    const turn = f / K.base * Math.tan(c.steer); c.yaw = wrap(c.yaw - turn * dt);
    // the body turns first, the speed follows: that is the slide
    fx = -Math.sin(c.yaw); fz = -Math.cos(c.yaw); const vx = -Math.sin(c.yaw + turn * dt) * f + Math.cos(c.yaw + turn * dt) * r, vz = -Math.cos(c.yaw + turn * dt) * f - Math.sin(c.yaw + turn * dt) * r;
    f = vx * fx + vz * fz; r = (vx * -fz + vz * fx) * Math.exp(-(hand ? 1.6 : K.grip) * dt); o.vx = fx * f - fz * r; o.vz = fz * f + fx * r; o.skid = Math.abs(r) + (hand && Math.abs(f) > 4 ? 2 : 0);
    c.x += o.vx * dt; c.z += o.vz * dt; bump(o, c); f = o.vx * fx + o.vz * fz; c.v = f; settle(o, dt);
  }
  /** Keeps the car out of walls: three circles along its length. */
  function bump(o, c) {
    const R = o.K.half[0], L = o.K.half[1] - R, nose = c.up && o.K.up.nose || 0; let worst = 0;
    for (let it = 0; it < 2; it++) for (const l of [-L - nose, 0, L]) {
      const sx = l * Math.sin(c.yaw), sz = l * Math.cos(c.yaw); q.set(c.x + sx, c.y + 0.12, c.z + sz); world.collide(q, R, 1.35, o.mover);
      const dx = q.x - c.x - sx, dz = q.z - c.z - sz, d = Math.hypot(dx, dz); if (d < 1e-4) continue; const nx = dx / d, nz = dz / d, into = -(o.vx * nx + o.vz * nz);
      c.x += dx * (l ? 0.75 : 1); c.z += dz * (l ? 0.75 : 1); if (l) c.yaw = wrap(c.yaw + clamp((sz * dx - sx * dz) / (l * l) * 0.5, -0.05, 0.05));
      if (into > 0) { o.vx += nx * into * 1.15; o.vz += nz * into * 1.15; const rub = 1 - Math.min(0.12, into * 0.02); o.vx *= rub; o.vz *= rub; worst = Math.max(worst, into); }
    }
    if (worst > 3.5 && o.hit <= 0) { o.hit = 0.45; audio.crash(p.set(c.x, c.y + 0.6, c.z), worst / 14); effects.burst(q.set(c.x - Math.sin(c.yaw) * Math.sign(c.v || 1) * o.K.half[1], c.y + 0.4, c.z - Math.cos(c.yaw) * Math.sign(c.v || 1) * o.K.half[1]), 0.5); onCrash?.(c, worst); }
  }
  /** A bike balances by itself: it leans into the corner, lifts its nose under power and rests on its stand when nobody is on it. */
  function balance(o, c, acc, dt) {
    const K = o.K, side = Math.atan(c.v * c.v / K.base * Math.tan(c.steer) / 9.8), lean = c.seats[0] ? clamp(-side, -0.72, 0.72) : Math.abs(c.v) < 0.4 ? 0.16 : 0;
    o.lean += (lean - o.lean) * ease(7, dt); o.dive += (clamp(acc > 0 ? (acc - 5) * 0.03 : (acc + 9) * 0.006, -0.05, 0.2) - o.dive) * ease(acc > 0 ? 4 : 7, dt);
  }
  /** Something soft or heavy was hit: the car loses this part of its speed. */
  function slow(c, k) { const o = local(c); o.vx *= k; o.vz *= k; c.v *= k; }
  /** Follows the reports of the driver, or rolls to a stop. to: { x, z, yaw, v, steer } or null. */
  function follow(c, dt, to) {
    const o = local(c); if (!landed(c)) return;
    if (to) {
      to.age = (to.age || 0) + dt; const s = Math.min(to.age, 0.25), tx = to.x - Math.sin(to.yaw) * to.v * s, tz = to.z - Math.cos(to.yaw) * to.v * s, far = Math.hypot(tx - c.x, tz - c.z) > 6, a = far ? 1 : ease(13, dt);
      c.x += (tx - c.x) * a; c.z += (tz - c.z) * a; c.yaw = wrap(c.yaw + wrap(to.yaw - c.yaw) * a); c.v += (to.v - c.v) * ease(12, dt); c.steer += (to.steer - c.steer) * ease(12, dt);
    } else if (Math.abs(c.v) > 0.02) { c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 7 * dt); const px = c.x, pz = c.z; c.x -= Math.sin(c.yaw) * c.v * dt; c.z -= Math.cos(c.yaw) * c.v * dt; o.vx = (c.x - px) / dt; o.vz = (c.z - pz) / dt; bump(o, c); if (Math.hypot(c.x - px, c.z - pz) < Math.abs(c.v) * dt * 0.4) c.v = 0; } else { c.v = 0; }
    o.vx = -Math.sin(c.yaw) * c.v; o.vz = -Math.cos(c.yaw) * c.v; settle(o, dt);
  }

  /** Pictures and sounds. mine: number of the car the player sits in. */
  function update(dt, time, cars, mine, quiet) {
    for (const n of [...list.keys()]) if (!cars.some((c) => c.n === n && c.kind === list.get(n).c.kind)) forget(n);
    for (const c of cars) {
      const o = local(c), K = o.K, m = o.m, down = landed(c); o.c = c; o.hit -= dt;
      o.drop.update(dt, time, !OUT || c.t < DROP.land + 3 || !c.used ? { n: c.n, x: c.sx, z: c.sz, t: c.t } : null, c.used);
      if (!down) { c.x = c.sx; c.z = c.sz; c.y = world.heightAt(c.x, c.z); o.py = c.y; }
      if (down && !o.down) { o.down = true; o.dive = -0.6; settle(o, 1); }
      const v = o.mover; v.on = down; v.x = c.x; v.y = c.y; v.z = c.z; v.yaw = c.yaw;
      if (m) {
        const g = m.group; g.visible = down || c.t >= DROP.release; const fall = o.drop.fall;
        const acc = dt > 0 ? clamp((c.v - o.was) / dt, -25, 15) : 0; o.was = c.v; if (K.two) balance(o, c, acc, dt);
        if (down && K.two) { g.position.set(c.x, c.y + (o.dive > 0 ? Math.sin(o.dive) * K.base / 2 : 0), c.z); g.rotation.set(o.pitch + o.dive, c.yaw, o.lean, 'YXZ'); }
        else if (down) { g.position.set(c.x, c.y, c.z); g.rotation.set(o.pitch, c.yaw, o.roll, 'YXZ'); } else { g.position.copy(fall.position); g.rotation.set(fall.rotation.x, c.yaw, fall.rotation.z, 'YXZ'); }
        // weight shift: squat, dive and lean on the springs
        if (!K.two) {
          const lat = c.v * c.v / K.base * Math.tan(c.steer); o.lean += (clamp(lat * K.ride * 0.16, -0.07, 0.07) - o.lean) * ease(6, dt); o.dive += (clamp(acc * K.ride * 0.09, -0.05, 0.04) - o.dive) * ease(5, dt);
        m.body.rotation.set(o.dive, 0, o.lean); m.body.position.y = -Math.abs(o.dive) * 0.15 + (c.v && c.hp > 0 ? Math.sin(time * 31) * 0.0012 : 0); }
        o.spin = (o.spin - c.v * dt / m.axle.R) % (Math.PI * 20000); if (m.turn) m.turn(c.steer * 0.9); for (const w of m.wheels) { w.spin.rotation.x = w.x < 0 ? -o.spin : o.spin * (w.k || 1); if (w.front) w.turn.rotation.y = -c.steer; }
        boost(c, K, m);
        const up = m.up; if (up) {
          up.group.visible = !!c.up; o.kick *= Math.exp(-14 * dt);
          if (c.up && up.head) {
            const a = aimOf(c), w = mine === c.n ? 1 : ease(16, dt); if (a) { o.aim.yaw = wrap(o.aim.yaw + wrap(a.yaw - c.yaw - o.aim.yaw) * w); o.aim.pitch += (a.pitch - o.aim.pitch) * w; } else { o.aim.yaw *= 1 - ease(2, dt); o.aim.pitch *= 1 - ease(2, dt); }
            up.head.rotation.y = o.aim.yaw; up.gun.rotation.x = o.aim.pitch; up.gun.position.z = o.kick * (up.tips ? 0.05 : 0.035); if (up.tips) { o.tube = Math.min(1, (o.tube ?? 1) + dt / 2); up.tips.forEach((t, i) => { t.visible = i !== (o.shots + 3) % 4 || o.tube >= 1; }); }
          }
          if (up.flames) { o.boost -= dt; const on = c.up && down && (o.boost > 0 || c.v > K.top + 1.5); for (const f of up.flames) { f.visible = on; if (on) f.scale.set(1, 1, 0.7 + Math.random() * 0.6); } if (on && (o.jet = (o.jet || 0) - dt) < 0) { o.jet = 0.05; place(c, [Math.random() < 0.5 ? -0.19 : 0.19, 0.6, 1.7], p); effects.trail(p, q.set(-Math.sin(c.yaw) * -2, 0, -Math.cos(c.yaw) * -2)); } }
        }
        if (m.red) m.red.emissiveIntensity = acc < -4 || (c.seats[0] && Math.abs(c.v) < 0.3) ? 5 : 1.1; const roof = m.body.getObjectByName('sunroof'); if (roof) roof.visible = !!(c.seats[1] || c.seats[2] || c.seats[3]);
      }
      if (quiet || !down) { audio.engine(c.n, null); continue; }
      // dust, smoke, tyres
      const sp = Math.abs(c.v); if (sp > 3 && (o.dust -= dt * sp) < 0) { o.dust = low ? 2.4 : 1.2; for (const x of K.two ? [0] : [-0.78, 0.78]) { place(c, [x, 0.12, K.base / 2 + 0.2], p); effects.dust(p, -Math.sin(c.yaw) * c.v, -Math.cos(c.yaw) * c.v, Math.min(1, sp / 16) * (1 + Math.min(1, o.skid * 0.3))); } }
      if (c.hp < 35 && (o.fume -= dt) < 0) { o.fume = c.hp <= 0 ? 0.09 : 0.22; place(c, [0, 1.0, -K.half[1] + 0.7], p); effects.fume(p, c.hp <= 0); }
      if (o.skid > 2.4 && sp > 5) audio.skid(p.set(c.x, c.y, c.z)); if (o.skid) o.skid *= Math.exp(-4 * dt);
      audio.engine(c.n, c.seats[0] && c.hp > 0 ? { kind: K.sound, speed: Math.min(1.25, sp / K.top), load: clamp((acc(o, c, dt)) / K.power, 0, 1), x: c.x, y: c.y + 0.5, z: c.z, inside: mine === c.n } : null, dt);
    }
  }
  const acc = (o, c, dt) => { const a = (Math.abs(c.v) - (o.sp || 0)) / Math.max(dt, 1e-3); o.sp = Math.abs(c.v); return o.pull = (o.pull || 0) + (a - (o.pull || 0)) * 0.12; };

  return {
    list, drive, slow, follow, update, local,
    /** Pivot of the gun of an upgraded car, in the world. */
    pivot(c, out) { return place(c, CARS[c.kind].up.at, out); },
    /** The muzzle when it points along dir; for the launcher the tube whose turn it is. */
    muzzle(c, dir, out) {
      const U = CARS[c.kind].up, o = local(c); place(c, U.at, out).addScaledVector(dir, U.reach); if (U.mount !== 'launcher') return out;
      const i = o.shots % 4, s = (i & 1 ? 0.1 : -0.1), l = Math.hypot(dir.x, dir.z) || 1; out.x += -dir.z / l * s; out.z += dir.x / l * s; out.y += i < 2 ? 0.1 : -0.1; return out;
    },
    /** It fired: recoil, and an empty tube. */
    fired(c) { const o = local(c); o.kick = 1; o.shots++; o.tube = 0; },
    /** Where the body of a rider goes: { q turn of the car, hips, hands [left, right], lean, driver, cab }, in the world. Small ones get a seat of their own, high enough to look out and close enough to steer. null: no picture, or somebody who stands. */
    rider(c, i, out) {
      const o = list.get(c.n), m = o?.m, two = o?.K.two; if (!m || !landed(c) || (!two && (i || !o.K.cab))) return null; const g = two ? m.group : m.body; m.group.updateMatrixWorld(true); const S = grow.s, w = 1 - S;
      out.q ||= new THREE.Quaternion(); out.hips ||= new THREE.Vector3(); out.hands ||= [new THREE.Vector3(), new THREE.Vector3()]; out.driver = i === 0; out.cab = !two; out.yaw = c.yaw; g.getWorldQuaternion(out.q); out.lean = 0;
      const at = seatAt(c, i, spot); out.hips.set(...at).applyMatrix4(g.matrixWorld);
      if (two) { out.lean = i ? 0 : 0.1 + 0.2 * S; const h = clamp((S - 0.43) / 0.5, 0, 1); for (const k of [0, 1]) out.hands[k].set((k ? 1 : -1) * (0.21 + 0.19 * h), 1.285, -0.13 + 0.09 * h).applyMatrix4(m.fork.matrixWorld); }
      else for (const k of [0, 1]) out.hands[k].set(at[0] + (k ? 1 : -1) * (0.09 + 0.08 * S), at[1] + 0.33 * S, at[2] - 0.12 - 0.36 * S).applyMatrix4(g.matrixWorld);
      return out;
    },
    /** Fetches the models in the background, so that they are ready long before they are dropped. */
    preload(kinds = KINDS) { for (const k of kinds) for (let i = 0; i < (CARS[k].count || 1); i++) model(k, i); }, ready: () => Promise.all(KINDS.flatMap((k) => Array.from({ length: CARS[k].count || 1 }, (_, i) => model(k, i)))),
    /** A free place to stand next to the car. */
    exit(c, out) {
      const o = local(c), h = o.K.half; let best = null, bd = 1e9;
      for (const [x, z] of [[-h[0] - 0.5, -0.2], [h[0] + 0.5, -0.2], [-h[0] - 0.5, 1.4], [h[0] + 0.5, 1.4], [0, h[1] + 0.6], [0, -h[1] - 0.6]]) { place(c, [x, 0.15, z], p); const ax = p.x, az = p.z; world.collide(p, 0.34, 1.7); const d = Math.hypot(p.x - ax, p.z - az) + Math.abs(p.y - c.y); if (d < bd - 0.05) { bd = d; best = p.clone(); } }
      return out.copy(best);
    },
    reset() { for (const n of [...list.keys()]) forget(n); },
  };
}
