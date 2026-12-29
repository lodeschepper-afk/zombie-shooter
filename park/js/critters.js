// What the animals and visitors do. Only the host runs this; everybody else gets the outcome.
// States: 0 rest, 1 walk, 2 fly, 3 tumble, 4 dizzy, 5 chase, 7 swim, 9 eat. Flags: 1 plucked, 2 sooty, 4 angry, 8 friend.
import { collide, FIRE, ground, perches, pondAt, POND, TRAMP, WATER } from './world.js';
import { pick, rnd, turn } from './kit.js';
import { packInts, unpackInts } from './net.js';
export const CAST = [...Array(16).fill('bird'), ...Array(5).fill('duck'), ...Array(5).fill('rabbit'), 'goose', 'npc', 'npc', 'npc'];
const SPEED = { bird: 1.2, duck: 1.1, rabbit: 1.6, goose: 1.3, npc: 1.5 }, FAST = { bird: 6.5, duck: 4.6, rabbit: 5.6, goose: 5.9, npc: 5.1 };
export const POWER = { fist: [6, 4], bat: [15, 8.5], chick: [9, 6.5], gold: [23, 13], knife: [6, 4.5], axe: [17, 9.5], drum: [4, 4.5], shotgun: [16, 9], rifle: [8, 6], bayonet: [9, 6], heavy: [14, 8.5], minigun: [5, 4], lightning: [3, 9], rpg: [17, 13] }; // push, and how high
export const BARE = new Set(['knife', 'axe', 'drum', 'shotgun', 'rifle', 'bayonet', 'heavy', 'minigun']), SOOT = new Set(['flame', 'lightning', 'rpg']); // what it does to fur, feathers and trousers
const W = [3, 3, 2, 1, 1, 1], TAU = Math.PI * 2;
export function createCritters(api) { // api: players() -> [{id,x,y,z,sp}], emit(type, data), to(id, type, data), breads
  const wet = (c) => pondAt(c.x, c.z) < 0.97 && ground(c.x, c.z, c.y) < WATER;
  const L = CAST.map((kind, i) => { const c = { i, kind, v: i, x: 0, y: 0, z: 0, yaw: rnd(6), st: 0, f: 0, t: rnd(1, 8), vx: 0, vy: 0, vz: 0, tx: 0, tz: 0, way: [], by: '', ang: 0, pl: 0, so: 0, fol: 0, cool: 0, hitAt: 0, ox: 0, oz: 0, sp: 0, stuck: 0 };
    if (kind === 'bird') { const p = perches[(i * 7 + 1) % perches.length]; [c.x, c.y, c.z] = p; } else if (kind === 'duck' || kind === 'goose') { c.x = POND.x + rnd(-6, 6); c.z = POND.z + rnd(-6, 6); c.y = WATER; } else { const a = rnd(TAU), r = kind === 'npc' ? 22 : rnd(24, 50); c.x = POND.x + Math.cos(a) * r; c.z = POND.z + Math.sin(a) * r; collide(c, 0.4, 0); c.y = ground(c.x, c.z, 1); }
    c.tx = c.x; c.tz = c.z; return c; });
  const who = (id) => api.players().find((p) => p.id === id), near = (c, r) => { let b = null, m = r; for (const p of api.players()) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < m) { m = d; b = p; } } return b; };
  const goal = (c) => { const water = (c.kind === 'duck' || c.kind === 'goose') && Math.random() < 0.72; if (api.party?.()) { const a = rnd(TAU), r = rnd(3, 7); c.tx = FIRE.x + Math.cos(a) * r; c.tz = FIRE.z + Math.sin(a) * r; return; } for (let n = 0; n < 20; n++) { const a = rnd(TAU), r = water ? rnd(0, 11) : c.kind === 'npc' ? rnd(18, 42) : c.kind === 'rabbit' ? rnd(4, 12) : rnd(15, 21), o = c.kind === 'rabbit' ? c : POND, x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r; if (Math.hypot(x, z) < 68 && (water || pondAt(x, z) > 1.25)) { c.tx = x; c.tz = z; return; } } };
  function takeOff(c, tx, ty, tz) { c.st = 2; c.way = [[tx, ty, tz]]; const p = near(c, 45), mx = (c.x + tx) / 2, mz = (c.z + tz) / 2; if (p && Math.random() < 0.6 && !(c.f & 4)) c.way.unshift([p.x + rnd(-1.6, 1.6), p.y + rnd(1.9, 2.7), p.z + rnd(-1.6, 1.6)]); else c.way.unshift([mx + rnd(-6, 6), Math.max(c.y, ty) + rnd(1, 4), mz + rnd(-6, 6)]); }
  const flyOff = (c) => { if (Math.random() < 0.35) { for (let n = 0; n < 9; n++) { const a = rnd(TAU), r = rnd(16, 40), x = Math.cos(a) * r, z = Math.sin(a) * r; if (pondAt(x, z) > 1.2) return takeOff(c, x, ground(x, z, 1), z); } } const p = pick(perches); takeOff(c, p[0], p[1], p[2]); };
  function walk(c, dt, sp, x = c.tx, z = c.tz) {
    let dx = x - c.x, dz = z - c.z; const d = Math.hypot(dx, dz) || 1e-3; dx /= d; dz /= d;
    if (c.kind === 'npc' || c.kind === 'rabbit') { const p = pondAt(c.x, c.z); if (p < 1.35 && !(c.f & 2) && c.st !== 7) { const ax = c.x - POND.x, az = c.z - POND.z, l = Math.hypot(ax, az), k = (1.35 - p) * 7; dx += (ax / l) * k + (-az / l) * k * 0.6; dz += (az / l) * k + (ax / l) * k * 0.6; } }
    const q = Math.hypot(dx, dz) || 1; c.yaw = turn(c.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 7)); const ox = c.x, oz = c.z, s = Math.min(sp, d / dt); c.x += (dx / q) * s * dt; c.z += (dz / q) * s * dt; collide(c, 0.3, c.y, c.y + 1);
    if (Math.hypot(c.x - ox, c.z - oz) < s * dt * 0.3) c.stuck += dt; else c.stuck = 0; if (c.stuck > 0.6) { c.stuck = 0; const a = rnd(TAU); c.tx = c.x + Math.cos(a) * 6; c.tz = c.z + Math.sin(a) * 6; }
    const w = wet(c); c.y = w ? WATER : ground(c.x, c.z, c.y); return d;
  }
  function calm(c) { c.f &= ~4; c.ang = 0; c.cool = rnd(9, 18); c.st = 0; c.t = 1; }
  function step(dt) {
    const T = performance.now() / 1000;
    for (const c of L) {
      const ox = c.x, oz = c.z; c.cool -= dt; c.t -= dt;
      if (c.f & 1 && (c.pl -= dt) < 0) { c.f &= ~1; api.emit('pop', c.i); }
      if (c.fol > 0 && (c.fol -= dt) <= 0) c.f &= ~8;
      const bird = c.kind === 'bird';
      if (c.st === 3) {
        c.vy -= 16 * dt; const d = Math.exp(-0.25 * dt); c.vx *= d; c.vz *= d; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; collide(c, 0.35, c.y, c.y + 0.8);
        const g = ground(c.x, c.z, c.y - c.vy * dt), tr = Math.hypot(c.x - TRAMP.x, c.z - TRAMP.z) < TRAMP.r && c.y < TRAMP.y && c.vy < 0;
        if (tr && c.t > -8) { c.y = TRAMP.y; c.vy = 9; c.vx *= 0.8; c.vz *= 0.8; api.emit('boing', [Math.round(c.x), Math.round(c.z)]); }
        else if (wet(c) && c.y < WATER) { api.emit('plons', [Math.round(c.x * 10), Math.round(c.z * 10), c.f & 2 ? 1 : 0]); c.y = WATER; land(c); c.f &= ~2; c.st = 7; c.t = 1.5; }
        else if (c.y < g) { c.y = g; if (c.vy < -3) { c.vy *= -0.42; c.vx *= 0.68; c.vz *= 0.68; api.emit('bots', [c.i]); } else { c.vy = 0; c.vx *= Math.exp(-5 * dt); c.vz *= Math.exp(-5 * dt); if (Math.hypot(c.vx, c.vz) < 1) { land(c); c.st = 4; c.t = c.kind === 'npc' ? 1.4 : 2; } } }
      } else if (c.st === 4) { if (c.t < 0) { c.st = 0; c.t = 0.2; if (c.by && !(c.f & 2) && who(c.by)) { c.f |= 4; c.f &= ~8; c.fol = 0; c.ang = 12; api.emit('boos', [c.i]); } } }
      else if (c.f & 2) { // sooty: off to the pond to wash
        c.so += dt; c.tx = POND.x; c.tz = POND.z; if (c.st !== 7) c.st = 5; walk(c, dt, FAST[c.kind] * 0.9);
        if (wet(c)) { c.f &= ~2; c.so = 0; c.st = 7; c.t = 2.5; api.emit('plons', [Math.round(c.x * 10), Math.round(c.z * 10), 1]); if (who(c.by)) { c.f |= 4; c.ang = 12; } } else if (c.so > 25) { c.f &= ~2; c.so = 0; c.st = 0; }
      } else if (c.f & 4) {
        const p = who(c.by); c.ang -= dt; if (!p || c.ang < 0) { calm(c); continue; } const d = Math.hypot(p.x - c.x, p.z - c.z);
        if (bird && !(c.f & 1)) { c.st = 2; const k = Math.min(1, dt * 3), s = 8.5; c.vx += (((p.x - c.x) / (d + 0.1)) * Math.min(s, d * 3) - c.vx) * k; c.vz += (((p.z - c.z) / (d + 0.1)) * Math.min(s, d * 3) - c.vz) * k; c.x += c.vx * dt; c.z += c.vz * dt; c.y += (p.y + 3.6 - c.y) * Math.min(1, dt * 2.2); c.yaw = turn(c.yaw, Math.atan2(-(p.x - c.x), -(p.z - c.z)), dt * 6); if (d < 0.8 && Math.abs(c.y - p.y - 3.6) < 1) { api.to(p.id, 'poep', c.i); calm(c); flyOff(c); } }
        else { c.st = 5; walk(c, dt, FAST[c.kind] * (c.st === 7 ? 0.6 : 1), p.x, p.z); if (d < (c.f & 16 ? 2 : 1.15) && Math.abs(p.y - c.y) < (c.f & 16 ? 3 : 1.6)) { api.to(p.id, 'bonk', [c.kind, Math.round(((p.x - c.x) / (d + 0.01)) * 100), Math.round(((p.z - c.z) / (d + 0.01)) * 100), c.i, c.f & 16 ? 1 : 0]); calm(c); } }
      } else if (c.st === 2) {
        const w = c.way[0]; if (!w) { c.st = 0; c.t = rnd(3, 9); continue; } const dx = w[0] - c.x, dy = w[1] - c.y, dz = w[2] - c.z, d = Math.hypot(dx, dy, dz) || 1e-3, last = c.way.length === 1, s = last ? Math.min(7, 1.5 + d * 1.6) : 7, k = Math.min(1, dt * (last && d < 4 ? 7 : 2.6));
        c.vx += ((dx / d) * s - c.vx) * k; c.vy += ((dy / d) * s - c.vy) * k; c.vz += ((dz / d) * s - c.vz) * k; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.y = Math.max(c.y, ground(c.x, c.z, 0) + 0.05); c.yaw = turn(c.yaw, Math.atan2(-c.vx, -c.vz), Math.min(1, dt * 8));
        if (d < (last ? 0.25 : 1.4)) { c.way.shift(); if (last) { [c.x, c.y, c.z] = w; c.st = 0; c.t = rnd(4, 14); } }
      } else {
        let b = null, m = bird ? 14 : 24; for (const q of api.breads) { const d = Math.hypot(q.x - c.x, q.z - c.z); if (d < m) { m = d; b = q; } }
        const low = !bird || c.y - ground(c.x, c.z, 0) < 0.4;
        if (c.st === 9) { if (c.t < 0) { c.f |= 8; c.fol = 25; c.st = 0; c.t = 0.5; } }
        else if (b && c.kind !== 'npc') { if (!low) takeOff(c, b.x + rnd(-1, 1), ground(b.x, b.z, 1), b.z + rnd(-1, 1)), c.way.splice(0, c.way.length - 1); else { c.st = 1; walk(c, dt, FAST[c.kind] * 0.55, b.x, b.z); if (m < 0.75) { c.st = 9; c.t = 1.6; c.by = b.by; b.n--; api.emit('hap', [c.i]); if (c.by) api.to(c.by, 'gevoerd', c.i); } } }
        else if (c.f & 8 && low) { const p = who(c.by); if (p && Math.hypot(p.x - c.x, p.z - c.z) > 2.2) { c.st = 1; walk(c, dt, bird ? 3 : FAST[c.kind] * 0.8, p.x, p.z); } else c.st = wet(c) ? 7 : 0; }
        else {
          const p = near(c, 4);
          if (bird) { if (p && low && p.sp > 5) flyOff(c); else if (c.t < 0) { if (low && Math.random() < 0.6) { const a = rnd(TAU); c.tx = c.x + Math.cos(a) * 1.5; c.tz = c.z + Math.sin(a) * 1.5; c.t = rnd(1.2, 3); c.st = 1; } else flyOff(c); } else if (c.st === 1 && walk(c, dt, SPEED.bird) < 0.15) c.st = 0; }
          else {
            if (c.kind === 'goose' && p && c.cool < 0 && !(c.f & 16) && !api.party?.()) { c.cool = 14; if (Math.random() < 0.7) { c.by = p.id; c.f |= 4; c.ang = 9; api.emit('boos', [c.i]); } }
            const run = (c.kind === 'rabbit' && p && p.sp > 5) || (p && api.thief?.(c.i)); if (run && c.st !== 1) { c.tx = c.x * 2 - p.x; c.tz = c.z * 2 - p.z; c.st = 1; c.t = 2; }
            if (c.st === 0 || c.st === 7) { if (c.st === 7 || wet(c)) { c.st = 7; const d = walk(c, dt, SPEED[c.kind] * 0.8); if (d < 0.6 || c.t < -6) { goal(c); c.t = rnd(3); } } else if (c.t < 0) { goal(c); c.st = 1; c.t = 26; } }
            else { const d = walk(c, dt, run ? FAST[c.kind] : c.i === CAST.length - 2 ? 3.1 : SPEED[c.kind]); if (d < 0.5 || c.t < 0) { c.st = 0; c.t = rnd(1.5, 5); } }
            if (wet(c)) c.st = 7; else if (c.st === 7) c.st = 1;
          }
        }
      }
      if (c.st === 5 && wet(c)) c.y = WATER; c.sp += (Math.hypot(c.x - ox, c.z - oz) / dt - c.sp) * Math.min(1, dt * 10);
    }
  }
  function land(c) { if (c.ox === null) return; const d = Math.round(Math.hypot(c.x - c.ox, c.z - c.oz)); c.ox = null; if (c.by) api.to(c.by, 'ver', [c.i, d]); }
  function hit(i, k, dx, dz, by) {
    const c = L[i]; if (!c) return; const T = performance.now(); if (T - c.hitAt < (k === 'flame' ? 700 : 180)) return; c.hitAt = T; const fly = c.st === 2 || c.y > ground(c.x, c.z, 0) + 1.2 ? 1 : 0; c.by = by; c.f &= ~12; c.fol = 0; c.ang = 0;
    if (k === 'flame') { if (!(c.f & 16)) { if (c.f & 2) return; c.f |= 2; c.so = 0; c.st = 5; } }
    else { const p = POWER[k]; if (!p) return; if (c.f & 16) { if (p[1] > 6 && c.st !== 3) { c.vx = dx * p[0] * 0.4; c.vz = dz * p[0] * 0.4; c.vy = 5; c.st = 3; c.t = 0; c.ox = null; } } else { if (c.st !== 3) { c.ox = c.x; c.oz = c.z; } const s = c.kind === 'npc' ? 0.85 : 1; c.vx = dx * p[0] * s; c.vz = dz * p[0] * s; c.vy = p[1] * s; c.y += 0.1; c.st = 3; c.t = 0; if (BARE.has(k)) { c.f |= 1; c.pl = c.kind === 'npc' ? 14 : 20; } if (SOOT.has(k)) { c.f |= 2; c.so = 0; } } }
    api.hit?.(i, k);
    api.emit('raak', [i, k, by, fly]);
  }
  return { list: L, step, hit,
    pack: () => packInts(L.flatMap((c) => [c.x * 100 + 10000, c.z * 100 + 10000, c.y * 50 + 200, Math.floor((((c.yaw % TAU) + TAU) % TAU) / TAU * 64) % 64, c.st, c.f]), W),
    unpack(s) { const a = unpackInts(s, W); if (!a || a.length !== L.length * 6) return; L.forEach((c, i) => { const q = a.slice(i * 6, i * 6 + 6); c.nx = q[0] / 100 - 100; c.nz = q[1] / 100 - 100; c.ny = q[2] / 50 - 4; c.nyaw = (q[3] / 64) * TAU; c.st = q[4]; c.f = q[5]; if (Math.hypot(c.nx - c.x, c.nz - c.z) > 12) { c.x = c.nx; c.y = c.ny; c.z = c.nz; } }); },
    follow(dt) { const k = 1 - Math.exp(-11 * dt); for (const c of L) { if (c.nx === undefined) continue; const ox = c.x, oz = c.z; c.x += (c.nx - c.x) * k; c.y += (c.ny - c.y) * k; c.z += (c.nz - c.z) * k; c.yaw = turn(c.yaw, c.nyaw, k); c.sp += (Math.hypot(c.x - ox, c.z - oz) / dt - c.sp) * Math.min(1, dt * 8); } },
  };
}
