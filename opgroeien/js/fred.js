// Fred, the rabbit. He hops about in the playground, nibbles some grass, sits up to look around, and stays clear of zombies, who do not
// care about him. Whoever pets him gets an extra life, once a round (main.js). The host decides where he goes (createFredRules);
// everybody draws the hops in between themselves (createFredView). His body is in fred-model.js.
import * as THREE from 'three';
import { createFred } from './fred-model.js';

const HOME = { x: 0, z: 0, rx: 19, rz: 16 }, STROLL = 1.9, FLEE = 4.6, REACH = 1.9, SIZE = 1.25; // m; m/s; m; a little larger than life, so that he can be found
const isNum = (v) => typeof v === 'number' && Number.isFinite(v), num = (v, lo, hi) => (isNum(v) ? Math.max(lo, Math.min(hi, v)) : 0), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const away = (x, z) => Math.hypot((x - HOME.x) / HOME.rx, (z - HOME.z) / HOME.rz);

export function createFredRules({ nav, zombies, world, players }) {
  const T = { on: false, x: 0, z: 0, mood: 0, pets: 0, jumps: 0, begin, stop, update, touch, near, pack, read }; // mood: 0 sits, 1 nibbles, 2 stands up
  let gx = 0, gz = 0, going = false, v = STROLL, wait = 0, shy = 0, calm = 0, look = 0, lost = 0;
  function begin() { let b = null, bd = 9; for (let i = 0; i < 400; i++) { const x = HOME.x + (Math.random() * 2 - 1) * 12, z = HOME.z + (Math.random() * 2 - 1) * 12; if (!nav.open(x, z) || nav.cost[nav.cell(x, z)]) continue; const c = Math.abs(away(x, z) - 0.6) + Math.random() * 0.3; if (c < bd) { bd = c; b = [x, z]; } } T.on = !!b; if (b) [T.x, T.z] = b; T.jumps = (T.jumps + 1) % 1000; T.mood = 0; going = false; wait = 1; shy = calm = lost = 0; }
  function stop() { T.on = false; }
  function near(q, r) { return T.on && Math.hypot(q.x - T.x, q.z - T.z) < r && Math.abs(q.y - world.heightAt(T.x, T.z)) < 2.2; }
  function touch() { if (!T.on) return; T.pets = (T.pets + 1) % 1000; going = false; wait = 2.6; shy = 5; calm = 0; T.mood = 0; }
  /** A place to hop to in a straight line, near home; with a zombie behind him: away from it. */
  function choose(from) {
    let b = -1e9, ok = false; for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, r = from ? 4 + Math.random() * 5 : 1.5 + Math.random() * 6, x = T.x + Math.cos(a) * r, z = T.z + Math.sin(a) * r; if (!nav.open(x, z) || nav.cost[nav.cell(x, z)] || !nav.clear(T.x, T.z, x, z)) continue;
      const c = Math.random() - Math.max(0, away(x, z) - 1) * (from ? 2 : 9) + (from ? 0.5 * (Math.hypot(x - from.x, z - from.z) - Math.hypot(T.x - from.x, T.z - from.z)) : 0); if (c > b) { b = c; gx = x; gz = z; ok = true; } }
    return ok;
  }
  function update(dt) {
    if (!T.on) { begin(); return; } wait -= dt; shy -= dt;
    if ((look -= dt) < 0) { look = 0.3; let f = null, fd = 3.4; for (const z of zombies.list) if (z.alive) { const d = Math.hypot(z.pos.x - T.x, z.pos.z - T.z); if (d < fd) { fd = d; f = z.pos; } }
      if (f && (!going || v < FLEE)) { if (choose(f)) { going = true; v = FLEE; T.mood = 0; wait = 0; } }
      else if (!f && shy < 0) { let p = false; for (const q of players) if (q.alive && !q.ride && Math.hypot(q.pos.x - T.x, q.pos.z - T.z) < 4) p = true; if (p && calm < 14) { calm += 0.3; if (going) { going = false; } wait = 0.7; T.mood = 0; } else if (!p) calm = Math.max(0, calm - 0.15); } } // somebody comes to pet him: he waits, though not forever
    if (going) { const dx = gx - T.x, dz = gz - T.z, d = Math.hypot(dx, dz), m = v * dt; if (d <= m) { T.x = gx; T.z = gz; going = false; wait = v === FLEE ? 0.4 : 1.2 + Math.random() * 3.6; const r = Math.random(); T.mood = v === FLEE || r < 0.3 ? 0 : r < 0.75 ? 1 : 2; } else { T.x += dx / d * m; T.z += dz / d * m; } return; }
    if (wait < 0) { if (choose(null)) { going = true; v = STROLL; T.mood = 0; lost = 0; } else { wait = 0.4; const k = ++lost > 2 ? nav.nearest(T.x, T.z, 6) : -1; if (lost > 12) begin(); else if (k >= 0) { gx = nav.cx(k); gz = nav.cz(k); going = true; v = STROLL; } } }
  }
  function pack() { return T.on ? [Math.round(T.x * 100), Math.round(T.z * 100), T.mood, T.pets, T.jumps] : 0; }
  function read(a) { if (!Array.isArray(a) || a.length < 5 || !a.every(isNum)) { T.on = false; return; } T.on = true; T.x = num(a[0], -2e4, 2e4) / 100; T.z = num(a[1], -2e4, 2e4) / 100; T.mood = num(a[2], 0, 2) | 0; T.pets = num(a[3], 0, 1e3) | 0; T.jumps = num(a[4], 0, 1e3) | 0; }
  return T;
}

function heartSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#ff5d73'; x.strokeStyle = '#ffffff'; x.lineWidth = 4; x.beginPath(); x.moveTo(32, 56); x.bezierCurveTo(2, 34, 6, 8, 22, 8); x.bezierCurveTo(29, 8, 32, 15, 32, 18); x.bezierCurveTo(32, 15, 35, 8, 42, 8); x.bezierCurveTo(58, 8, 62, 34, 32, 56); x.fill(); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.visible = false; return s;
}

/** Draws him: the host only tells where he is, every hop is made here. */
export async function createFredView({ scene, world, quality, audio }) {
  const fred = await createFred({ quality }), g = fred.group, heart = heartSprite(); g.name = 'fred'; g.rotation.order = 'YXZ'; g.scale.setScalar(SIZE); g.visible = false; scene.add(g, heart);
  const pos = new THREE.Vector3(), p = new THREE.Vector3(), st = { hop: -1, speed: 0, pet: false, eat: false, up: false, look: 0, lookUp: 0 };
  let on = false, jumps = 0, pets = 0, yaw = 0, to = 0, t = -1, dur = 0.3, high = 0.1, x0 = 0, y0 = 0, z0 = 0, x1 = 0, y1 = 0, z1 = 0, rest = 0, love = 9, spin = 0, joy = -1;
  const floor = (x, z) => { const h = world.heightAt(x, z); p.set(x, h + 0.3, z); const f = world.collide(p, 0.1, 0.4).floorY; return Number.isFinite(f) && Math.abs(f - h) < 0.5 ? f : h; };
  function leap(x, z, h, d) { x0 = pos.x; y0 = pos.y; z0 = pos.z; x1 = x; z1 = z; y1 = floor(x, z); high = h; dur = d; t = 0; }
  return {
    pos, fred, near: (q, r = REACH) => on && Math.hypot(q.x - pos.x, q.z - pos.z) < r && Math.abs(q.y - pos.y) < 1.6,
    update(dt, T, eye, quiet) {
      if (!T || !T.on) { g.visible = heart.visible = on = false; return; } const far = Math.hypot(T.x - pos.x, T.z - pos.z);
      if (!on || jumps !== T.jumps || far > 7) { if (!on) pets = T.pets; on = true; jumps = T.jumps; pos.set(T.x, floor(T.x, T.z), T.z); t = -1; yaw = to = Math.random() * 6.28; }
      st.pet = pets !== T.pets; pets = T.pets; if (st.pet) { love = 0; joy = 2.3; } love += dt; rest -= dt; const ex = eye.x - pos.x, ez = eye.z - pos.z, ed = Math.hypot(ex, ez), by = ed < 5;
      if (t < 0 && rest < 0) {
        if (joy > 0 && love > joy) { joy = -1; spin = Math.random() < 0.5 ? -1 : 1; leap(pos.x, pos.z, 0.42, 0.46); } // jumps for joy, with a twist
        else if (far > 0.42 && love > 2.3) { const k = Math.min(1, (far > 1.3 ? 1.5 : 0.72) / far); to = Math.atan2(pos.x - T.x, pos.z - T.z); leap(pos.x + (T.x - pos.x) * k, pos.z + (T.z - pos.z) * k, far > 1.3 ? 0.2 : 0.11, far > 1.3 ? 0.27 : 0.25); }
        else if (by && !T.mood && Math.abs(wrap(Math.atan2(-ex, -ez) - yaw)) > 1.1 && ed > 0.3) { to = Math.atan2(-ex, -ez); leap(pos.x, pos.z, 0.04, 0.2); } // turns to whoever is coming
      }
      if (t >= 0) { t = Math.min(1, t + dt / dur); pos.set(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 4 * high * t * (1 - t), z0 + (z1 - z0) * t); st.hop = t; if (t >= 1) { t = -1; st.hop = -1; spin = 0; rest = 0.07; if (!quiet && ed < 14) audio.dog('step', pos); } } else st.hop = -1;
      yaw = wrap(yaw + wrap(to - yaw) * (1 - Math.exp(-16 * dt))); const tw = spin && t >= 0 ? Math.sin(Math.PI * t) : 0; g.position.copy(pos); const fx = -Math.sin(yaw) * 0.18, fz = -Math.cos(yaw) * 0.18, slope = t < 0 ? Math.atan2(world.heightAt(pos.x + fx, pos.z + fz) - world.heightAt(pos.x - fx, pos.z - fz), 0.36) : 0; g.rotation.set(g.rotation.x + (Math.max(-0.5, Math.min(0.5, slope)) - g.rotation.x) * (1 - Math.exp(-12 * dt)), yaw + spin * tw * 0.9, spin * tw * 0.55);
      const a = by ? wrap(Math.atan2(-ex, -ez) - yaw) : 0; st.look = Math.abs(a) < 2 ? a * 0.7 : 0; st.lookUp = by ? Math.atan2(eye.y - pos.y - 0.3, Math.max(0.6, ed)) * 0.7 : 0; st.eat = T.mood === 1 && far < 0.5; st.up = T.mood === 2 && far < 0.5; st.speed = t >= 0 ? far : 0;
      g.visible = ed < 70; if (g.visible) fred.update(dt, st); heart.visible = love < 1.5; if (heart.visible) { const k = love / 1.5; heart.position.set(pos.x + Math.sin(k * 7) * 0.05, pos.y + 0.55 + k * 0.5, pos.z); heart.scale.setScalar(0.22 * Math.min(1, k * 6)); heart.material.opacity = Math.min(1, (1 - k) * 2.5); }
    },
  };
}
