// First-person player: movement, stance, camera motion and health.
import * as THREE from 'three';
import { grow } from './grow.js';

const STAND = 1.68, CROUCH = 1.12, RADIUS = 0.34;
const REGEN_TO = 40; // Medkits do the rest.
const GRAVITY = 18, JUMP = 6.1;
const LADDER = { speed: 2.6, fast: 3.8, off: 0.44, turn: 0.34 }; // off: distance from the rungs, turn: cosine of the widest angle to grab them
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export function createPlayer({ camera, world, onStep, onLand, onLadder, onSlide }) {
  camera.rotation.order = 'YXZ';
  const wish = new THREE.Vector3();
  const p = {
    pos: new THREE.Vector3(), velocity: new THREE.Vector3(), eye: new THREE.Vector3(),
    yaw: 0, pitch: 0, health: 100, alive: true, grounded: true, crouch: 0, sprint: false, speed01: 0,
    surface: 'dirt', sinceHit: 99, hurt: 0, ladder: null, // the ladder this player hangs on
    reset, respawn, update, applyCamera, takeDamage, push, heal, sit,
  };
  let eyeH = STAND, smoothY = 0, dip = 0, dipV = 0, bob = 0, bobAmp = 0, stepAcc = 0, roll = 0, shake = 0, deathT = 0, coyote = 0;
  let rung = 0, ladderWait = 0, ladderSign = 1, latched = false, moveT = -1, moveFor = 0.3, moveTo = null; // climbing
  let ride = null, rideS = 0, rideV = 0, rideWait = 0; // going down a slide
  const from = new THREE.Vector3(), to = new THREE.Vector3();

  function reset() { respawn(world.playerStart.pos, world.playerStart.yaw); }

  function respawn(at, yaw = 0) {
    p.pos.copy(at);
    p.pos.y = Math.max(at.y, world.heightAt(at.x, at.z));
    p.velocity.set(0, 0, 0); flung = 0;
    p.yaw = yaw; p.pitch = 0;
    p.health = 100; p.alive = true; p.grounded = true; p.crouch = 0; p.sinceHit = 99; p.hurt = 0; p.speed01 = 0; p.sprint = false;
    p.ladder = null; ride = null; moveT = -1; moveTo = null; ladderWait = 0;
    eyeH = STAND * grow.s; smoothY = p.pos.y; dip = dipV = bob = bobAmp = stepAcc = roll = shake = deathT = coyote = 0;
    applyCamera(0);
  }

  /** Knocked away: flies in a bow and slides on for a moment. dx, dz: which way (any length), speed and lift in metres a second. */
  let flung = 0;
  function push(dx, dz, speed, lift) {
    if (!p.alive) return; if (p.ladder) release(0.5); ride = null; moveT = -1; const l = Math.hypot(dx, dz) || 1, v = p.velocity; v.x += dx / l * speed; v.z += dz / l * speed; const h = Math.hypot(v.x, v.z); if (h > 17) { v.x *= 17 / h; v.z *= 17 / h; }
    if (lift > 0) { v.y = Math.min(p.grounded ? 8 : 5, Math.max(v.y, 0) * 0.5 + lift); p.grounded = false; coyote = 0; } flung = Math.max(flung, Math.min(0.9, speed * 0.09)); shake = Math.min(1, shake + speed / 14);
  }

  function takeDamage(amount) {
    if (!p.alive) return false;
    p.health = Math.max(0, p.health - amount);
    p.sinceHit = 0; shake = Math.min(1, shake + amount / 25);
    if (p.health <= 0) { p.alive = false; if (!(flung > 0)) p.velocity.set(0, 0, 0); return true; }
    return false;
  }

  /** Instead of update() for whoever sits or stands in a car: at = where the feet are. */
  function sit(dt, at) {
    p.pos.copy(at); p.ladder = null; ride = null; moveT = -1; p.grounded = true; p.sprint = false; p.speed01 = 0; p.crouch = damp(p.crouch, 0, 12, dt); bobAmp = damp(bobAmp, 0, 8, dt); roll = damp(roll, 0, 7, dt);
    vitals(dt); smoothY = p.pos.y; applyCamera(dt);
  }

  function heal(n) { p.health = Math.min(100, p.health + n); }

  function vitals(dt) {
    p.sinceHit += dt;
    if (p.alive && p.sinceHit > 5 && p.health < REGEN_TO) p.health = Math.min(REGEN_TO, p.health + 8 * dt);
    p.hurt = damp(p.hurt, p.alive ? Math.max(0, 1 - p.health / 55) * 0.8 + Math.max(0, 0.35 - p.sinceHit) : 1, 6, dt);
    shake = Math.max(0, shake - dt * 3);
  }

  function update(dt, cmd) {
    vitals(dt);

    if (!p.alive) {
      deathT += dt; p.ladder = null; ride = null; moveT = -1;
      const f = world.collide(from.copy(p.pos), RADIUS, 1.2).floorY; // whoever falls on a ladder drops to the ground
      if (flung > 0) { const v = p.velocity, n = Math.max(1, Math.ceil(Math.hypot(v.x, v.z) * dt / 0.2)); for (let i = 0; i < n; i++) { p.pos.x += v.x * dt / n; p.pos.z += v.z * dt / n; world.collide(p.pos, RADIUS, 1.2); } p.pos.y += v.y * dt; v.y -= GRAVITY * dt; const g = world.collide(from.copy(p.pos), RADIUS, 1.2).floorY; if (p.pos.y < g) { p.pos.y = g; v.y = 0; } if (p.pos.y < g + 0.02) { flung -= dt; v.x *= Math.exp(-4 * dt); v.z *= Math.exp(-4 * dt); } if (flung <= 0) v.set(0, 0, 0); } // the last blow throws as well
      else if (p.pos.y > f + 0.01) { p.velocity.y -= GRAVITY * dt; p.pos.y = Math.max(f, p.pos.y + p.velocity.y * dt); }
      applyCamera(dt); return;
    }
    ladderWait -= dt; rideWait -= dt;
    if (ride) { slideDown(dt, cmd); return; }
    if (p.ladder) { climb(dt, cmd); return; }

    const low = cmd.crouch || (p.crouch > 0.5 && !!world.ceiling && world.ceiling(p.pos, RADIUS, p.pos.y + 0.9 * grow.s) < p.pos.y + 1.8 * grow.s); // no room to stand up
    p.crouch = damp(p.crouch, low ? 1 : 0, 12, dt);
    const len = Math.min(1, Math.hypot(cmd.x, cmd.y));
    p.sprint = cmd.sprint && cmd.y > 0.4 && len > 0.5 && !cmd.ads && !low;
    const max = (p.sprint ? 6.6 : low ? 1.9 : cmd.ads ? 2.4 : 4.2) * (cmd.factor || 1) * (0.8 + 0.2 * grow.s); // heavy guns slow you down
    const n = len > 1e-3 ? len / Math.hypot(cmd.x, cmd.y) : 0;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), mx = cmd.x * n, my = cmd.y * n;
    wish.set(mx * c - my * s, 0, -mx * s - my * c).multiplyScalar(max);
    if (len > 0.3 && ladderWait <= 0 && world.ladders && grab(max * len)) { climb(dt, cmd); return; }
    if (world.slides && rideWait <= 0 && p.grounded && len > 0.3) for (const r of world.slides) { // walking onto the top of a slide
      const a = r.pts[0], dx = p.pos.x - a.x, dz = p.pos.z - a.z, f = dx * r.dx + dz * r.dz; if (Math.abs(p.pos.y - a.y) > 0.5 || f < -0.35 || f > 0.8 || Math.abs(dx * r.dz - dz * r.dx) > 0.5 || (wish.x * r.dx + wish.z * r.dz) < 0.4 * max * len) continue;
      ride = r; rideS = Math.max(0, f); rideV = 1.2; onSlide?.(true); slideDown(dt, cmd); return;
    }
    if (p.grounded) flung -= dt; const k = flung > 0 ? (p.grounded ? 3.2 : 0.35) : p.grounded ? (len > 0.01 ? 11 : 14) : 2.2;
    p.velocity.x = damp(p.velocity.x, wish.x, k, dt);
    p.velocity.z = damp(p.velocity.z, wish.z, k, dt);

    coyote = p.grounded ? 0.1 : coyote - dt;
    if (cmd.jump && coyote > 0) { p.velocity.y = JUMP; p.grounded = false; coyote = 0; }
    if (!p.grounded) p.velocity.y -= GRAVITY * dt;

    const wasGrounded = p.grounded, fall = p.velocity.y;
    if (p.velocity.y > 0 && world.ceiling) { // the head stops at a roof, instead of being pushed out sideways
      const h = (p.crouch > 0.5 ? 1.25 : 1.8) * grow.s, room = world.ceiling(p.pos, RADIUS, p.pos.y + Math.max(0.3, h - 0.1)) - h - p.pos.y;
      if (p.velocity.y * dt > room) p.velocity.y = Math.min(0, room / dt);
    }
    if (p.grounded && world.carry) p.yaw += world.carry(p.pos, dt); // roundabout
    const px = p.pos.x, pz = p.pos.z;
    { const go = Math.hypot(p.velocity.x, p.velocity.z) * dt, n = Math.ceil(go / 0.2), tall = (p.crouch > 0.5 ? 1.25 : 1.8) * grow.s, t = dt / Math.max(1, n); for (let i = 1; i < n && flung > 0; i++) { p.pos.x += p.velocity.x * t; p.pos.z += p.velocity.z * t; world.collide(p.pos, RADIUS, tall); } // in small steps, so that nobody flies through a wall
      const last = flung > 0 ? t : dt; p.pos.x += p.velocity.x * last; p.pos.z += p.velocity.z * last; p.pos.y += p.velocity.y * dt; }
    const hit = world.collide(p.pos, RADIUS, (p.crouch > 0.5 ? 1.25 : 1.8) * grow.s);
    p.surface = hit.surface || 'dirt';
    const gap = p.pos.y - hit.floorY;
    const up = !wasGrounded && gap <= 0.001 && world.spring ? world.spring(p.pos, fall) : 0; // a trampoline
    if (up) { p.velocity.y = cmd.crouch ? 0 : up; p.pos.y = hit.floorY + 0.002; dipV -= 1.2; onLand?.('dirt'); }
    else if (gap <= 0.001 || (wasGrounded && p.velocity.y <= 0 && gap < 0.42)) {
      p.pos.y = hit.floorY; p.velocity.y = 0; p.grounded = true;
      if (!wasGrounded) { dipV -= Math.min(2.4, -fall * 0.28); if (fall < -3) onLand?.(p.surface); }
    } else p.grounded = false;

    // Drop the velocity a wall absorbed, so the player does not stick or build up speed against it.
    if (dt > 0) {
      const ax = (p.pos.x - px) / dt, az = (p.pos.z - pz) / dt;
      if (Math.abs(ax) < Math.abs(p.velocity.x)) p.velocity.x = ax;
      if (Math.abs(az) < Math.abs(p.velocity.z)) p.velocity.z = az;
    }

    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    p.speed01 = Math.min(1, speed / 6.6);
    if (p.grounded && speed > 0.6) {
      stepAcc += speed * dt;
      const full = p.sprint ? 2.5 : cmd.crouch ? 1.35 : 1.9; const stride = full * (0.35 + 0.65 * grow.s);
      bob += speed * dt / stride * Math.PI;
      if (stepAcc > stride) { stepAcc = 0; onStep?.(p.surface, p.sprint); }
    }
    bobAmp = damp(bobAmp, p.grounded ? Math.min(1, speed / 5) * (cmd.ads ? 0.25 : 1) : 0, 8, dt);
    roll = damp(roll, -mx * 0.012 * Math.min(1, speed / 4), 7, dt);
    dipV += (-dip * 160 - dipV * 18) * dt; dip += dipV * dt;
    applyCamera(dt);
  }

  // ---- slides: world.slides = [{ pts, len, dx, dz }], pts from the top to the bottom, (dx, dz) the way down
  function slideDown(dt, cmd) {
    const r = ride; let i = 1, s = rideS; while (i < r.pts.length - 1 && s > r.len[i]) i++;
    const a = r.pts[i - 1], b = r.pts[i], l = r.len[i] - r.len[i - 1], k = Math.min(1, (s - r.len[i - 1]) / l), drop = (a.y - b.y) / l;
    rideV = Math.min(8, Math.max(1.1, rideV + (GRAVITY * drop * 0.62 - rideV * 0.18) * dt)); rideS += rideV * dt;
    to.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k); const g = 1 - Math.exp(-14 * dt); p.pos.x += (to.x - p.pos.x) * g + r.dx * rideV * dt * (1 - g); p.pos.z += (to.z - p.pos.z) * g + r.dz * rideV * dt * (1 - g); p.pos.y += (to.y - p.pos.y) * (1 - Math.exp(-22 * dt));
    p.crouch = damp(p.crouch, 1, 10, dt); p.sprint = false; p.speed01 = 0; p.grounded = false; bobAmp = damp(bobAmp, 0, 8, dt); roll = damp(roll, Math.sin(rideS * 1.7) * 0.03, 7, dt);
    const hop = cmd.jump && rideS > 0.5; if (rideS >= r.len[r.len.length - 1] || hop) { p.velocity.set(r.dx * rideV, hop ? JUMP * 0.8 : 1.2, r.dz * rideV); ride = null; rideWait = 0.8; onSlide?.(false); }
    dipV += (-dip * 160 - dipV * 18) * dt; dip += dipV * dt; applyCamera(dt);
  }

  // ---- ladders: world.ladders = [{ x, z, y0, y1, nx, nz, w, top, bottom }], the climber hangs on the side of (nx, nz)
  function grab(speed) {
    const lookX = -Math.sin(p.yaw), lookZ = -Math.cos(p.yaw), wx = wish.x / speed, wz = wish.z / speed;
    for (const l of world.ladders) {
      const dx = p.pos.x - l.x, dz = p.pos.z - l.z, n = dx * l.nx + dz * l.nz; if (n > 1 || n < -1.3) continue;
      const side = Math.abs(dx * l.nz - dz * l.nx), into = -(wx * l.nx + wz * l.nz), y = p.pos.y;
      if (side > l.w + 0.22) continue;
      if (n > 0.05 && n < 0.85 && y > l.y0 - 0.7 && y < l.y1 - 0.35) { // from below, or caught in mid air
        if (into < 0.4 || -(lookX * l.nx + lookZ * l.nz) < LADDER.turn) continue;
        start(l, 1, false); place(l, Math.max(y, l.y0)); glide(0.12); return true;
      }
      if (n > -0.62 && n < 0.3 && Math.abs(y - l.y1) < 0.3 && into < -0.5) { // walking off the deck
        start(l, -1, true); place(l, l.y1 - 0.55); glide(0.38); return true;
      }
    }
    return false;
  }
  function start(l, sign, hold) {
    p.ladder = l; ladderSign = sign; latched = hold; rung = 0; moveTo = null;
    p.velocity.set(0, 0, 0); p.grounded = true; p.sprint = false; p.surface = 'metal';
    onLadder?.(l);
  }
  const place = (l, y) => to.set(l.x + l.nx * LADDER.off, y, l.z + l.nz * LADDER.off);
  function glide(sec, end = null) { from.copy(p.pos); moveT = 0; moveFor = sec; moveTo = end; }
  function release(wait) { p.ladder = null; moveT = -1; moveTo = null; ladderWait = wait; }
  function climb(dt, cmd) {
    const l = p.ladder; let vy = 0;
    p.crouch = damp(p.crouch, 0, 12, dt); p.speed01 = 0; p.sprint = false; bobAmp = damp(bobAmp, 0, 8, dt); roll = damp(roll, 0, 7, dt);
    if (cmd.jump && moveTo !== 'top') { // let go and push off
      release(0.5); p.velocity.set(l.nx * 3.4, 3, l.nz * 3.4); p.grounded = false; coyote = 0; onStep?.('metal', true); applyCamera(dt); return;
    }
    if (moveT >= 0) { // onto the rungs, or over the edge at the top: up first, then forward
      moveT = Math.min(1, moveT + dt / moveFor);
      const up = to.y > from.y, a = moveT * moveT * (3 - 2 * moveT), early = Math.min(1, a * 1.7), late = Math.max(0, (a - 0.3) / 0.7);
      const h = moveTo === 'top' || !up ? (up ? late : early) : a, v = moveTo === 'top' || !up ? (up ? early : late) : a;
      p.pos.set(from.x + (to.x - from.x) * h, from.y + (to.y - from.y) * v, from.z + (to.z - from.z) * h);
      if (moveT >= 1) { moveT = -1; if (moveTo) { moveTo = null; finish(l); } }
      applyCamera(dt); return;
    }
    const push = Math.abs(cmd.y) > 0.25 ? cmd.y : 0;
    if (!push) latched = false; else if (!latched) ladderSign = p.pitch < -0.85 ? -1 : p.pitch > -0.6 ? 1 : ladderSign; // looking steeply down: forward goes down
    vy = push * ladderSign * (cmd.sprint ? LADDER.fast : LADDER.speed) * (cmd.ads ? 0.6 : 1);
    if (vy) {
      p.pos.y += vy * dt; rung += Math.abs(vy) * dt;
      if (rung > 0.62) { rung = 0; onStep?.('metal', false); }
      place(l, p.pos.y); const k = 1 - Math.exp(-14 * dt); p.pos.x += (to.x - p.pos.x) * k; p.pos.z += (to.z - p.pos.z) * k;
      if (vy > 0 && p.pos.y > l.y1 - 0.5) { to.copy(l.top); glide(0.42, 'top'); }
      else if (vy < 0) {
        const f = world.collide(from.copy(p.pos), RADIUS * 0.9, 1.6).floorY;
        if (p.pos.y <= Math.max(l.y0, f) + 0.04) { p.pos.y = f; release(0.45); p.grounded = true; }
      }
    }
    dipV += (-dip * 160 - dipV * 18) * dt; dip += dipV * dt;
    applyCamera(dt);
  }
  function finish(l) { p.pos.copy(l.top); release(0.35); p.grounded = true; p.velocity.set(0, 0, 0); smoothY = p.pos.y; onStep?.('metal', true); }

  function applyCamera(dt) {
    smoothY = Math.abs(p.pos.y - smoothY) > 0.6 || !p.grounded || p.ladder ? p.pos.y : damp(smoothY, p.pos.y, 18, dt);
    eyeH = (STAND + (CROUCH - STAND) * p.crouch) * grow.s;
    const fallT = p.alive ? 0 : 1 - Math.pow(1 - Math.min(1, deathT / 0.9), 3);
    const by = -Math.abs(Math.sin(bob)) * 0.045 * bobAmp + 0.02 * bobAmp;
    const bx = Math.sin(bob) * 0.028 * bobAmp;
    p.eye.set(p.pos.x + Math.cos(p.yaw) * bx, smoothY + THREE.MathUtils.lerp(eyeH + by + dip, 0.32 * (0.5 + 0.5 * grow.s), fallT), p.pos.z - Math.sin(p.yaw) * bx);
    camera.position.copy(p.eye);
    const sh = shake * shake * 0.03;
    camera.rotation.set(p.pitch + (Math.random() - 0.5) * sh - fallT * 0.1, p.yaw + (Math.random() - 0.5) * sh, roll + Math.sin(bob) * 0.0022 * bobAmp + fallT * 1.15);
    camera.updateMatrixWorld(true);
  }

  return p;
}
