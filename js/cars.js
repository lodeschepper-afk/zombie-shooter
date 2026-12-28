// The cars: how they drive, collide, look and sound. Who sits where, the condition of a car and when one is dropped live in
// session.js. The record of a car: { n number, kind, x, y, z, yaw, v speed, steer, t seconds since the call, hp, seats [ids], used }.
// Whoever sits behind the wheel simulates the car; the others follow what that player reports.
import * as THREE from 'three';
import { DROP, createAirdrop } from './airdrop.js';
import { loadCar } from './car-models.js';

export const KINDS = ['bike', 'pickup', 'rs6'];
/** seats: driver first, the others stand (in the bed, or through the open roof) and can shoot. Local: x to the right, z backwards.
 *  open: nothing around the riders, so they are seen and hit; two: a bike, which leans; mass: how hard it hits, compared with a car. */
export const CARS = {
  bike: { name: 'dirtbike', title: 'Dirtbike', wave: 5, top: 23, reverse: 2.5, power: 11.5, brake: 17, grip: 7.5, lateral: 11, base: 1.38, half: [0.36, 1.0], ride: 0, seats: [[0, -0.08, 0.2], [0, 0.2, 0.62]], open: true, two: true, mass: 0.55,
    boxes: [{ x: 0, z: 0, hx: 0.2, hz: 0.95, y0: 0.1, y1: 0.95 }], eye: [4.5, 1.9], sound: 'bike', words: ['Opstappen: Dirtbike', 'Achterop de dirtbike', 'Afstappen', 'Naar voren schuiven'] },
  pickup: { name: 'pick-up', title: 'Pick-up', wave: 10, top: 17, reverse: 7, power: 6.5, brake: 15, grip: 6, lateral: 9, base: 2.88, half: [0.9, 2.42], ride: 0.034, seats: [[-0.38, -0.4, -0.35], [-0.38, 0.66, 0.95], [0.38, 0.66, 0.95], [0, 0.66, 1.75]],
    boxes: [{ x: 0, z: 0, hx: 0.88, hz: 2.4, y0: 0.35, y1: 1.12 }, { x: 0, z: -0.25, hx: 0.74, hz: 0.85, y0: 1, y1: 1.72 }], eye: [6.6, 2.5], sound: 'pickup' },
  rs6: { name: 'Audi RS6', title: 'Audi RS6', wave: 15, top: 29, reverse: 9, power: 12.5, brake: 24, grip: 8, lateral: 15, base: 2.93, half: [0.98, 2.5], ride: 0.02, seats: [[-0.38, -0.55, -0.1], [0.34, 0.36, 0.02], [-0.34, 0.36, 0.62], [0.34, 0.36, 0.72]],
    boxes: [{ x: 0, z: 0, hx: 0.95, hz: 2.45, y0: 0.2, y1: 1.0 }, { x: 0, z: 0.45, hx: 0.68, hz: 1.35, y0: 0.9, y1: 1.44 }], eye: [6.4, 2.05], sound: 'rs6' },
};
export const landed = (c) => c.t >= DROP.land;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (k, dt) => 1 - Math.exp(-k * dt);
/** Point in the frame of a car to the world. */
export const place = (c, l, out) => { const k = Math.cos(c.yaw), s = Math.sin(c.yaw); return out.set(c.x + l[0] * k + l[2] * s, c.y + l[1], c.z - l[0] * s + l[2] * k); };
/** Is this point within `more` metres of the bodywork? */
export function touches(c, x, z, more) { const h = CARS[c.kind].half, k = Math.cos(c.yaw), s = Math.sin(c.yaw), dx = x - c.x, dz = z - c.z; return Math.abs(dx * k - dz * s) < h[0] + more && Math.abs(dx * s + dz * k) < h[1] + more; }

export function createCars({ scene, world, quality, effects, audio, compile, onCrash, onPlane }) {
  const list = new Map(), p = new THREE.Vector3(), q = new THREE.Vector3(), models = {}, low = quality.tier === 'low' || quality.isTouch;
  const model = (kind) => (models[kind] ||= loadCar(kind, low, quality.anisotropy).then(async (m) => { m.group.visible = false; scene.add(m.group); if (kind === 'rs6') m.body.add(sunroof()); await compile(m.group); return m; }).catch((e) => { console.warn('car', e); delete models[kind]; return null; }));

  function sunroof() { // the hole the passengers stand in
    const g = new THREE.Group(), hole = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.012, 1.15), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 })), frame = new THREE.MeshStandardMaterial({ color: 0x0c0d0e, roughness: 0.35 });
    g.add(hole); for (const [w, d, x, z] of [[1.06, 0.05, 0, -0.6], [1.06, 0.05, 0, 0.6], [0.05, 1.2, -0.51, 0], [0.05, 1.2, 0.51, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), frame); b.position.set(x, 0.004, z); g.add(b); }
    g.position.set(0, 1.462, 0.36); g.rotation.x = 0.035; g.name = 'sunroof'; g.visible = false; return g;
  }

  /** What belongs to the record c on this machine: the picture, the obstacle, the parachute. */
  function local(c) {
    let o = list.get(c.n); if (o) return o; const K = CARS[c.kind];
    o = { c, K, m: null, mover: { on: false, x: c.x, y: 0, z: c.z, yaw: c.yaw, boxes: K.boxes }, vx: 0, vz: 0, spin: 0, turn: 0, pitch: 0, roll: 0, px: 0, pz: 0, py: 0, lean: 0, dive: 0, was: 0, dust: 0, fume: 0, skid: 0, hit: 0, still: 0, down: false,
      drop: createAirdrop({ scene, world, cargo: true, smoke: (x, y, z) => effects.beacon(x, y, z), onPlane: () => onPlane?.(c), onLand: (at) => { effects.burst(at, 2); audio.thud(at); audio.crash(at, 0.2); } }) };
    world.movers.push(o.mover); list.set(c.n, o); model(c.kind).then((m) => { o.m = m; }); return o;
  }
  function forget(n) { const o = list.get(n); if (!o) return; list.delete(n); o.drop.reset(); o.drop.dispose(); const i = world.movers.indexOf(o.mover); if (i >= 0) world.movers.splice(i, 1); if (o.m) o.m.group.visible = false; audio.engine(n, null); }

  const floor = (o, x, z, y) => { p.set(x, y + 0.12, z); const f = world.collide(p, 0.12, 0.4, o.mover).floorY; return f; };
  function settle(o, dt) { // height and slope from the ground below the four wheels
    const c = o.c, K = o.K, k = Math.cos(c.yaw), s = Math.sin(c.yaw), h = [], w = K.two ? 0 : 0.75; for (const [lx, lz] of [[-w, -K.base / 2], [w, -K.base / 2], [-w, K.base / 2], [w, K.base / 2]]) h.push(floor(o, c.x + lx * k + lz * s, c.z - lx * s + lz * k, c.y));
    const y = (h[0] + h[1] + h[2] + h[3]) / 4, a = ease(14, dt); if (!Number.isFinite(y)) return;
    c.y += (y - c.y) * a; o.pitch += (Math.atan2((h[0] + h[1] - h[2] - h[3]) / 2, K.base) - o.pitch) * a; o.roll += (Math.atan2((h[1] + h[3] - h[0] - h[2]) / 2, 1.5) - o.roll) * a;
  }
  /** One step behind the wheel. gas and wheel: -1..1, wheel to the right is positive. */
  function drive(c, dt, gas, wheel, hand) {
    const o = local(c), K = o.K; if (!landed(c)) return; const dead = c.hp <= 0;
    // speed along and across the car
    let fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), f = o.vx * fx + o.vz * fz, r = o.vx * -fz + o.vz * fx;
    const want = dead ? 0 : gas; if (want > 0.05) f += (f < -0.3 ? K.brake : K.power * Math.max(0, 1 - (f / K.top) ** 2) * (f < 4 ? 1.2 : 1)) * want * dt; else if (want < -0.05) f += (f > 0.3 ? -K.brake : f > -K.reverse ? -K.power * 0.8 : 0) * -want * dt; else f -= Math.sign(f) * Math.min(Math.abs(f), (dead ? 5 : 2.2) * dt);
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
    const R = o.K.half[0], L = o.K.half[1] - R; let worst = 0;
    for (let it = 0; it < 2; it++) for (const l of [-L, 0, L]) {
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
      o.drop.update(dt, time, c.t < DROP.land + 3 || !c.used ? { n: c.n, x: c.sx, z: c.sz, t: c.t } : null, c.used);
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
        if (m.red) m.red.emissiveIntensity = acc < -4 || (c.seats[0] && Math.abs(c.v) < 0.3) ? 5 : 1.1; const roof = m.body.getObjectByName('sunroof'); if (roof) roof.visible = !!(c.seats[1] || c.seats[2] || c.seats[3]);
      }
      if (quiet || !down) { audio.engine(c.n, null); continue; }
      // dust, smoke, tyres
      const sp = Math.abs(c.v); if (sp > 3 && (o.dust -= dt * sp) < 0) { o.dust = low ? 2.4 : 1.2; for (const x of K.two ? [0] : [-0.78, 0.78]) { place(c, [x, 0.12, K.base / 2 + 0.2], p); effects.dust(p, -Math.sin(c.yaw) * c.v, -Math.cos(c.yaw) * c.v, Math.min(1, sp / 16) * (1 + Math.min(1, o.skid * 0.3))); } }
      if (c.hp < 35 && (o.fume -= dt) < 0) { o.fume = c.hp <= 0 ? 0.09 : 0.22; place(c, [0, 1.0, -K.half[1] + 0.7], p); effects.fume(p, c.hp <= 0); }
      if (o.skid > 2.4 && sp > 5) audio.skid(p.set(c.x, c.y, c.z)); if (o.skid) o.skid *= Math.exp(-4 * dt);
      audio.engine(c.n, c.seats[0] && c.hp > 0 ? { kind: K.sound, speed: sp / K.top, load: clamp((acc(o, c, dt)) / K.power, 0, 1), x: c.x, y: c.y + 0.5, z: c.z, inside: mine === c.n } : null, dt);
    }
  }
  const acc = (o, c, dt) => { const a = (Math.abs(c.v) - (o.sp || 0)) / Math.max(dt, 1e-3); o.sp = Math.abs(c.v); return o.pull = (o.pull || 0) + (a - (o.pull || 0)) * 0.12; };

  return {
    list, drive, slow, follow, update, local,
    /** Where the body of a rider goes: { q turn of the bike, hips, hands [left, right], feet [left, right], driver }, in the world. null without a picture or on something else than a bike. */
    rider(c, i, out) {
      const o = list.get(c.n), m = o?.m; if (!m || !o.K.two || !landed(c)) return null; const g = m.group; g.updateMatrixWorld(true);
      out.q ||= new THREE.Quaternion(); out.hips ||= new THREE.Vector3(); out.hands ||= [new THREE.Vector3(), new THREE.Vector3()]; out.feet ||= [new THREE.Vector3(), new THREE.Vector3()]; out.driver = i === 0; out.yaw = c.yaw; out.q.copy(g.quaternion);
      out.hips.set(0, i ? 1.02 : 0.985, i ? 0.6 : 0.2).applyMatrix4(g.matrixWorld); const fork = m.fork.matrixWorld;
      for (const k of [0, 1]) { const s = k ? 1 : -1; out.hands[k].set(s * 0.33, 1.175, -0.135).applyMatrix4(fork); out.feet[k].set(s * (i ? 0.17 : 0.17), i ? 0.5 : 0.49, i ? 0.42 : 0.22).applyMatrix4(g.matrixWorld); }
      return out;
    },
    /** Fetches the models in the background, so that they are ready long before they are dropped. */
    preload(kinds = KINDS) { for (const k of kinds) model(k); }, ready: () => Promise.all(KINDS.map(model)),
    /** A free place to stand next to the car. */
    exit(c, out) {
      const o = local(c), h = o.K.half; let best = null, bd = 1e9;
      for (const [x, z] of [[-h[0] - 0.5, -0.2], [h[0] + 0.5, -0.2], [-h[0] - 0.5, 1.4], [h[0] + 0.5, 1.4], [0, h[1] + 0.6], [0, -h[1] - 0.6]]) { place(c, [x, 0.15, z], p); const ax = p.x, az = p.z; world.collide(p, 0.34, 1.7); const d = Math.hypot(p.x - ax, p.z - az) + Math.abs(p.y - c.y); if (d < bd - 0.05) { bd = d; best = p.clone(); } }
      return out.copy(best);
    },
    reset() { for (const n of [...list.keys()]) forget(n); },
  };
}
