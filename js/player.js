// First-person player: movement, stance, camera motion and health.
import * as THREE from 'three';

const STAND = 1.68, CROUCH = 1.12, RADIUS = 0.34;
const REGEN_TO = 40; // Medkits do the rest.
const GRAVITY = 18, JUMP = 6.1;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export function createPlayer({ camera, world, onStep, onLand }) {
  camera.rotation.order = 'YXZ';
  const wish = new THREE.Vector3();
  const p = {
    pos: new THREE.Vector3(), velocity: new THREE.Vector3(), eye: new THREE.Vector3(),
    yaw: 0, pitch: 0, health: 100, alive: true, grounded: true, crouch: 0, sprint: false, speed01: 0,
    surface: 'dirt', sinceHit: 99, hurt: 0,
    reset, respawn, update, applyCamera, takeDamage, heal,
  };
  let eyeH = STAND, smoothY = 0, dip = 0, dipV = 0, bob = 0, bobAmp = 0, stepAcc = 0, roll = 0, shake = 0, deathT = 0, coyote = 0;

  function reset() { respawn(world.playerStart.pos, world.playerStart.yaw); }

  function respawn(at, yaw = 0) {
    p.pos.copy(at);
    p.pos.y = Math.max(at.y, world.heightAt(at.x, at.z));
    p.velocity.set(0, 0, 0);
    p.yaw = yaw; p.pitch = 0;
    p.health = 100; p.alive = true; p.grounded = true; p.crouch = 0; p.sinceHit = 99; p.hurt = 0; p.speed01 = 0; p.sprint = false;
    eyeH = STAND; smoothY = p.pos.y; dip = dipV = bob = bobAmp = stepAcc = roll = shake = deathT = coyote = 0;
    applyCamera(0);
  }

  function takeDamage(amount) {
    if (!p.alive) return false;
    p.health = Math.max(0, p.health - amount);
    p.sinceHit = 0; shake = Math.min(1, shake + amount / 25);
    if (p.health <= 0) { p.alive = false; p.velocity.set(0, 0, 0); return true; }
    return false;
  }

  function heal(n) { p.health = Math.min(100, p.health + n); }

  function update(dt, cmd) {
    p.sinceHit += dt;
    if (p.alive && p.sinceHit > 5 && p.health < REGEN_TO) p.health = Math.min(REGEN_TO, p.health + 8 * dt);
    p.hurt = damp(p.hurt, p.alive ? Math.max(0, 1 - p.health / 55) * 0.8 + Math.max(0, 0.35 - p.sinceHit) : 1, 6, dt);
    shake = Math.max(0, shake - dt * 3);

    if (!p.alive) { deathT += dt; applyCamera(dt); return; }

    p.crouch = damp(p.crouch, cmd.crouch ? 1 : 0, 12, dt);
    const len = Math.min(1, Math.hypot(cmd.x, cmd.y));
    p.sprint = cmd.sprint && cmd.y > 0.4 && len > 0.5 && !cmd.ads && !cmd.crouch;
    const max = (p.sprint ? 6.6 : cmd.crouch ? 1.9 : cmd.ads ? 2.4 : 4.2) * (cmd.factor || 1); // heavy guns slow you down
    const n = len > 1e-3 ? len / Math.hypot(cmd.x, cmd.y) : 0;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), mx = cmd.x * n, my = cmd.y * n;
    wish.set(mx * c - my * s, 0, -mx * s - my * c).multiplyScalar(max);
    const k = p.grounded ? (len > 0.01 ? 11 : 14) : 2.2;
    p.velocity.x = damp(p.velocity.x, wish.x, k, dt);
    p.velocity.z = damp(p.velocity.z, wish.z, k, dt);

    coyote = p.grounded ? 0.1 : coyote - dt;
    if (cmd.jump && coyote > 0) { p.velocity.y = JUMP; p.grounded = false; coyote = 0; }
    if (!p.grounded) p.velocity.y -= GRAVITY * dt;

    const wasGrounded = p.grounded, fall = p.velocity.y;
    const px = p.pos.x, pz = p.pos.z;
    p.pos.x += p.velocity.x * dt; p.pos.z += p.velocity.z * dt; p.pos.y += p.velocity.y * dt;
    const hit = world.collide(p.pos, RADIUS, p.crouch > 0.5 ? 1.25 : 1.8);
    p.surface = hit.surface || 'dirt';
    const gap = p.pos.y - hit.floorY;
    if (gap <= 0.001 || (wasGrounded && p.velocity.y <= 0 && gap < 0.42)) {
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
      const stride = p.sprint ? 2.5 : cmd.crouch ? 1.35 : 1.9;
      bob += speed * dt / stride * Math.PI;
      if (stepAcc > stride) { stepAcc = 0; onStep?.(p.surface, p.sprint); }
    }
    bobAmp = damp(bobAmp, p.grounded ? Math.min(1, speed / 5) * (cmd.ads ? 0.25 : 1) : 0, 8, dt);
    roll = damp(roll, -mx * 0.012 * Math.min(1, speed / 4), 7, dt);
    dipV += (-dip * 160 - dipV * 18) * dt; dip += dipV * dt;
    applyCamera(dt);
  }

  function applyCamera(dt) {
    smoothY = Math.abs(p.pos.y - smoothY) > 0.6 || !p.grounded ? p.pos.y : damp(smoothY, p.pos.y, 18, dt);
    eyeH = STAND + (CROUCH - STAND) * p.crouch;
    const fallT = p.alive ? 0 : 1 - Math.pow(1 - Math.min(1, deathT / 0.9), 3);
    const by = -Math.abs(Math.sin(bob)) * 0.045 * bobAmp + 0.02 * bobAmp;
    const bx = Math.sin(bob) * 0.028 * bobAmp;
    p.eye.set(p.pos.x + Math.cos(p.yaw) * bx, smoothY + THREE.MathUtils.lerp(eyeH + by + dip, 0.32, fallT), p.pos.z - Math.sin(p.yaw) * bx);
    camera.position.copy(p.eye);
    const sh = shake * shake * 0.03;
    camera.rotation.set(p.pitch + (Math.random() - 0.5) * sh - fallT * 0.1, p.yaw + (Math.random() - 0.5) * sh, roll + Math.sin(bob) * 0.0022 * bobAmp + fallT * 1.15);
    camera.updateMatrixWorld(true);
  }

  return p;
}
