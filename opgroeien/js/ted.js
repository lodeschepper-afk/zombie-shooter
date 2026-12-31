// Ted, the dog. He hides somewhere in the place where a game starts; whoever finds him has a friend for the rest of the run. He walks along,
// snaps at zombies near his person (a little damage, never much) and cannot be hurt: zombies do not even look at him. The host moves him
// (createTedRules), everybody sees the same dog (createTedView, the body itself is in ted-model.js).
import * as THREE from 'three';
import { createTed } from './ted-model.js';

const RUN = 7.2, BITE = 12, GAP = 1.15, TURN = 9, SEE = 10, LEASH = 10.5, REACH = 1.7; // m/s; health per bite; s between bites; rad/s; m: how far he spots a zombie, and how far that may be from his person; m: how close one has to be to touch him
const isNum = (v) => typeof v === 'number' && Number.isFinite(v), num = (v, lo, hi) => (isNum(v) ? Math.max(lo, Math.min(hi, v)) : 0), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** players: list of the session; feet height is worked out here. bite(zombie, damage, dir, owner): the host's way to hurt a zombie. */
export function createTedRules({ nav, zombies, world, players, playing, tough, bite, onFound }) {
  const T = { on: false, found: false, owner: '', x: 0, y: 0, z: 0, yaw: 0, v: 0, sit: true, foe: 0, bites: 0, barks: 0, pets: 0, jumps: 0, ground: 0, gap: -1, age: 0, from: null, seen: null, update, begin, stop, join, touch, pack, read, near, lost: 0 };
  let cool = 0, bark = 4, foe = null, look = 0, stuck = 0, best = 1e9, idle = 0, rest = 0, wx = 0, wz = 0, think = 0, side = 1, hop = 0, peek = 0, apart = false, ax = 0, az = 0, gone = 0, born = 0; const leap = { t: 9, x: 0, y: 0, z: 0, x1: 0, y1: 0, z1: 0 }; const p = new THREE.Vector3(), dir = new THREE.Vector3();
  const floor = (x, y, z) => { p.set(x, y + 0.3, z); const f = world.collide(p, 0.1, 0.5).floorY; return Number.isFinite(f) ? f : world.heightAt(x, z); };
  function put(x, z, y = world.heightAt(x, z)) { T.x = x; T.z = z; T.y = T.ground = floor(x, y, z); T.v = 0; leap.t = 9; hop = 0; T.jumps = (T.jumps + 1) % 1000; stuck = 0; best = 1e9; foe = null; wx = x; wz = z; think = 0; }
  /** Somewhere on the ground, not next to the start and not at the other end of the world, preferably out of the way. */
  function hide() {
    const s = world.playerStart.pos; let at = null, top = -1e9;
    for (let i = 0, n = 0; i < 4000 && n < 24; i++) {
      const k = (Math.random() * nav.n) | 0; if (!nav.free[k]) continue; const x = nav.cx(k), z = nav.cz(k), d = Math.hypot(x - s.x, z - s.z); if (d < 13 || d > 32 || !nav.open(x, z) || nav.cost[k] || nav.door[k]) continue; n++;
      let c = Math.random() * 3; for (let a = 0; a < 8; a++) if (!nav.open(x + Math.cos(a * 0.785) * 1.6, z + Math.sin(a * 0.785) * 1.6)) c++; if (world.lineOfSight && !world.lineOfSight(p.set(s.x, world.heightAt(s.x, s.z) + 1, s.z), dir.set(x, world.heightAt(x, z) + 0.4, z))) c += 3; if (c > top) { top = c; at = [x, z]; }
    }
    if (!at) { const k = nav.nearest(s.x + 4, s.z + 2); at = k >= 0 ? [nav.cx(k), nav.cz(k)] : [s.x, s.z]; } put(at[0], at[1]); T.yaw = Math.random() * 6.28;
  }
  function begin() { T.on = true; T.found = false; T.owner = ''; T.sit = true; T.foe = 0; T.lost = 0; cool = 0; bark = 5; hide(); }
  function stop() { T.on = T.found = false; T.owner = ''; T.foe = 0; foe = null; }
  /** He came along from the place before, or from the last birthday. */
  function join(id) { if (!T.on) begin(); T.found = true; T.owner = id; T.lost = 9; } // lost: put him beside his person at the first step
  const who = (id) => players.find((q) => q.id === id), feetOf = (q) => (isNum(q.feet) ? q.feet : world.heightAt(q.pos.x, q.pos.z));
  function near(q, r = REACH) { return T.on && Math.hypot(q.x - T.x, q.z - T.z) < r && Math.abs(q.y - T.y) < 1.5; }
  /** Somebody bends down to him: found, or simply petted. From then on he follows that person. */
  function touch(id) { if (!T.on) return false; const first = !T.found; T.found = true; T.owner = id; T.pets = (T.pets + 1) % 1000; T.lost = 0; rest = 1.6; foe = null; T.v = 0; if (first) onFound(id); return true; }

  /** Next to somebody, behind their back when there is room. */
  function beside(q, up = false) {
    const y = feetOf(q), back = isNum(q.yaw) ? Math.atan2(Math.cos(q.yaw), Math.sin(q.yaw)) : 0;
    if (y - world.heightAt(q.pos.x, q.pos.z) < 0.5) for (const r of [2.2, 1.5, 1]) for (const a of [0.5, -0.5, 1.2, -1.2, 2, -2, 3]) { const x = q.pos.x + Math.cos(back + a) * r, z = q.pos.z + Math.sin(back + a) * r; if (nav.open(x, z) && nav.clear(q.pos.x, q.pos.z, x, z)) { put(x, z); return true; } }
    else { let b = -1, bd = 9; const c = nav.cell(q.pos.x, q.pos.z); for (let j = -4; j < 5; j++) for (let i = -4; i < 5; i++) for (const m of nav.exAt.get(c + j * nav.w + i) || []) { const mx = nav.cx(m) - q.pos.x, mz = nav.cz(m) - q.pos.z, l = Math.hypot(mx, mz); if (!nav.free[m] || Math.abs(nav.Y[m] - y) > 0.45 || l < 0.7) continue; const s = Math.abs(l - 1.5) + (isNum(q.yaw) ? (-Math.sin(q.yaw) * mx - Math.cos(q.yaw) * mz) / l : 0); if (s < bd && world.lineOfSight(p.set(q.pos.x, y + 0.6, q.pos.z), dir.set(nav.cx(m), nav.Y[m] + 0.4, nav.cz(m)))) { bd = s; b = m; } } if (b >= 0) { put(nav.cx(b), nav.cz(b), nav.Y[b]); return true; } }
    if (up) return false; const k = nav.nearest(q.pos.x, q.pos.z, 12); if (k < 0) return false; put(nav.cx(k), nav.cz(k)); return true;
  }
  /** The next point on the way to a person: straight on when nothing is in between, otherwise along the field the zombies use. */
  function way(q) {
    const y = feetOf(q); if (Math.abs(y - T.y) < 0.6 && T.y - world.heightAt(T.x, T.z) < 0.6 && nav.clear(T.x, T.z, q.pos.x, q.pos.z)) { wx = q.pos.x; wz = q.pos.z; hop = 0; return true; }
    hop = 0; let k = nav.nodeAt(T.x, T.y, T.z, 8); const f = nav.flow(q.id, k); if (!f || k < 0 || f.dist[k] >= 1e8) return false; const D = f.dist, w = nav.w; let ok = false;
    for (let n = 0; n < 14; n++) {
      let b = -1, bd = D[k]; const l = nav.links.get(k); if (l) for (let i = 0; i < l.length; i += 3) if (l[i + 1] && nav.free[l[i]] && D[l[i]] < bd && D[l[i]] + l[i + 1] <= D[k] + 1 && nav.Y[l[i]] - nav.Y[k] < 1.46 && !nav.rungs.get(k)?.some((r) => r.to === l[i])) { bd = D[l[i]]; b = l[i]; }
      if (k < nav.n) for (let e = 0; e < 8; e++) { const m = k + nav.off[e]; if (!nav.free[m] || D[m] >= bd || nav.closed[nav.door[m]]) continue; if (e > 3 && (!nav.free[k + (e === 4 || e === 6 ? 1 : -1)] || !nav.free[k + (e < 6 ? w : -w)])) continue; bd = D[m]; b = m; }
      if (b < 0) break; const cx = nav.cx(b), cz = nav.cz(b), raised = b >= nav.n || k >= nav.n; if (n > 0 && (raised || !nav.clear(T.x, T.z, cx, cz))) break; wx = cx; wz = cz; hop = raised ? nav.Y[b] : 0; k = b; ok = true; if (raised) break;
    }
    return ok;
  }
  function pick(q) {
    let b = null, bd = SEE; for (const z of zombies.list) {
      if (!z.alive || z.human > 0.5 || (z.ghost && !z.human && z.state === 3)) continue; // whoever still plays a person in need gets a growl at most
      const d = Math.hypot(z.pos.x - T.x, z.pos.z - T.z); if (d < bd && Math.abs(z.pos.y - T.y) < 1 && Math.hypot(z.pos.x - q.pos.x, z.pos.z - q.pos.z) < LEASH && nav.clear(T.x, T.z, z.pos.x, z.pos.z)) { bd = d; b = z; } }
    return b;
  }
  /** Walks towards wx, wz; whatever is in the way pushes him aside. */
  function go(dt, want, tx = wx, tz = wz) {
    const dx = tx - T.x, dz = tz - T.z, d = Math.hypot(dx, dz); if (d < 0.05) want = 0; else { const to = Math.atan2(-dx, -dz), a = wrap(to - T.yaw); T.yaw = wrap(T.yaw + Math.max(-TURN * dt, Math.min(TURN * dt, a))); if (Math.abs(a) > 0.9) want *= 0.25; }
    T.v += Math.max(-26 * dt, Math.min(13 * dt, want - T.v)); if (T.v < 0.02) T.v = 0; if (!T.v) { p.set(T.x, T.y, T.z); const f = world.collide(p, 0.3, 0.6).floorY; if (Number.isFinite(f)) T.ground = f; if (Math.hypot(p.x - T.x, p.z - T.z) > 0.01) { T.x = p.x; T.z = p.z; } fall(dt); return; }
    const m = Math.min(T.v * dt, d + 0.02); p.set(T.x + (d > 0.05 ? dx / d : -Math.sin(T.yaw)) * m, T.y, T.z + (d > 0.05 ? dz / d : -Math.cos(T.yaw)) * m); const f = world.collide(p, 0.3, 0.6).floorY; T.x = p.x; T.z = p.z; if (Number.isFinite(f)) T.ground = f; if (tx === wx && tz === wz && hop > T.y + 0.25 && d < 0.95) { leap.t = 0; leap.x = T.x; leap.y = T.y; leap.z = T.z; leap.x1 = wx; leap.y1 = hop; leap.z1 = wz; hop = 0; } fall(dt);
  }
  /** Onto a crate or a ledge: one jump, and he lands where he looked. */
  function jump(dt) {
    leap.t += dt / 0.38; const k = Math.min(1, leap.t); T.x = leap.x + (leap.x1 - leap.x) * k; T.z = leap.z + (leap.z1 - leap.z) * k; T.y = leap.y + (leap.y1 - leap.y) * k + Math.sin(Math.PI * k) * 0.3; T.sit = false; T.foe = 0; if (k < 1) return; leap.t = 9; T.y = T.ground = leap.y1; think = 0;
  }
  function fall(dt) { const f = T.ground ?? T.y; T.y += (f - T.y) * (1 - Math.exp(-(f > T.y ? 18 : 12) * dt)); }
  const face = (dt, x, z) => { const a = wrap(Math.atan2(T.x - x, T.z - z) - T.yaw); if (Math.abs(a) > 0.5 || !T.sit) T.yaw = wrap(T.yaw + Math.max(-5 * dt, Math.min(5 * dt, a))); };

  function update(dt) {
    if (!T.on) { const o = T.found && T.owner; begin(); if (o) join(o); } cool -= dt; bark -= dt; rest -= dt; T.foe = 0;
    if (!T.found) { T.sit = true; T.v = 0; if (playing()) T.lost += dt; if (bark < 0) { bark = (4.5 + Math.random() * 4) * Math.min(2.5, 1 + T.lost / 90); T.barks = (T.barks + 1) % 1000; } let b = null, bd = 14; for (const q of players) { const d = Math.hypot(q.pos.x - T.x, q.pos.z - T.z); if (q.alive && d < bd) { bd = d; b = q; } } if (b) face(dt, b.pos.x, b.pos.z); p.set(T.x, T.y, T.z); world.collide(p, 0.3, 0.6); if (Math.hypot(p.x - T.x, p.z - T.z) > 0.01) { T.x = p.x; T.z = p.z; T.y = T.ground = floor(T.x, T.y, T.z); } return; }
    if (leap.t < 1) { jump(dt); return; }
    let q = who(T.owner); if (q) gone = 0; else gone += dt; if (!q || !q.alive) { let bd = 1e9; const was = q; q = null; for (const o of players) if (o.alive && !o.wait) { const d = Math.hypot(o.pos.x - T.x, o.pos.z - T.z); if (d < bd) { bd = d; q = o; } } q ||= was; } // his person is down: he stays with the others meanwhile
    if (!q) { T.v = 0; T.sit = true; return; } if (gone > 4 && q.alive) { T.owner = q.id; gone = 0; } // whoever left does not come back under the same name
    if (T.lost >= 9) { T.lost = 0; if (beside(q)) T.sit = false; }
    if (rest > 0) { T.v = 0; T.sit = false; fall(dt); return; }
    const d = Math.hypot(q.pos.x - T.x, q.pos.z - T.z), v = Math.hypot(q.velocity.x, q.velocity.z);
    // zombies first
    if ((look -= dt) < 0) { look = 0.25; const was = foe; foe = q.alive && d < LEASH ? pick(q) : null; if (foe && !was && bark < 1.5) { bark = 3; T.barks = (T.barks + 1) % 1000; } }
    if (foe && (!foe.alive || d > LEASH + 3)) foe = null;
    if (foe) {
      T.sit = false; idle = 0; stuck = 0; best = 1e9; T.foe = foe.id; const r = 0.62 + 0.3 * (foe.girth || 1), fd = Math.hypot(foe.pos.x - T.x, foe.pos.z - T.z);
      if (cool > 0.55 && fd < 2.6) { side = foe.id & 1 ? 1 : -1; const a = Math.atan2(T.z - foe.pos.z, T.x - foe.pos.x) + side * 0.9, x = foe.pos.x + Math.cos(a) * 1.9, z = foe.pos.z + Math.sin(a) * 1.9; if (nav.open(x, z)) { go(dt, 2.6, x, z); return; } } // a step aside after every bite
      if (fd > r) go(dt, Math.min(RUN, 2.2 + fd * 2), foe.pos.x, foe.pos.z); else { go(dt, 0, T.x, T.z); T.v = 0; face(dt, foe.pos.x, foe.pos.z); }
      if (fd < r + 0.25 && cool <= 0) { cool = GAP; T.bites = (T.bites + 1) % 1000; dir.set(foe.pos.x - T.x, 0, foe.pos.z - T.z).normalize(); bite(foe, Math.min(19, BITE * tough()) * (foe.type === 'boss' ? 0.5 : 1), dir, q.id); }
      return;
    }
    // then his person
    if (d > 34 && !q.ride) { beside(q); return; }
    const dy = feetOf(q) - T.y, high = dy > 0.7, stay0 = high ? 1.2 : v > 0.6 ? 1.5 : 2; if ((peek -= dt) < 0) { peek = 0.4; apart = d < 4 && Math.abs(dy) < 0.7 && !!world.lineOfSight && !world.lineOfSight(p.set(T.x, T.y + 0.5, T.z), dir.set(q.pos.x, T.y + dy + 0.5, q.pos.z)); } const level = Math.abs(dy) > 0.7, stay = apart ? 0.3 : stay0;
    if (level || d > stay + (T.v > 0.1 ? 0 : 0.7)) {
      if (T.v > 0.1) { idle = 0; T.sit = false; } if ((think -= dt) < 0) { think = 0.12; if (!way(q)) { wx = T.x; wz = T.z; } } go(dt, Math.min(RUN, Math.max(1.2, v * 1.05 + (d - stay) * 1.3)));
      if (d < best - 0.3 || Math.hypot(T.x - ax, T.z - az) > 1.5) { best = Math.min(best, d); stuck = 0; ax = T.x; az = T.z; } else if ((stuck += dt) > (high ? 4 : 3) && !q.climb && !q.ride) { best = 1e9; stuck = 0; beside(q, high); } if (d > best + 4) best = d; // no way there, such as a door that just closed: he slips in after all
      if (high && Math.hypot(wx - T.x, wz - T.z) < 0.2) { T.v = 0; if ((idle += dt) > 1) T.sit = true; }
    } else {
      best = 1e9; stuck = 0; idle += dt;
      if (d < 0.65 && !high && T.y - world.heightAt(T.x, T.z) < 0.4) { const a = Math.atan2(T.z - q.pos.z, T.x - q.pos.x); const x = T.x + Math.cos(a), z = T.z + Math.sin(a); T.sit = false; idle = 0; if (nav.open(x, z)) go(dt, Math.max(1.6, v + 1.2), x, z); else go(dt, 0, T.x, T.z); } // out of the way of somebody's feet
      else { go(dt, 0, T.x, T.z); if (idle > 1.4) T.sit = true; if (idle > 0.4) face(dt, q.pos.x, q.pos.z); }
    }
  }

  const cm = (v) => Math.round(v * 100);
  function pack(tag) { return T.on ? [cm(T.x), cm(T.y), cm(T.z), Math.round(T.yaw * 1000), (T.found ? 1 : 0) | (T.sit ? 2 : 0) | (T.foe ? 4 : 0), T.owner ? tag(T.owner) : -1, T.bites, T.barks, T.pets, T.jumps] : 0; }
  /** For the guests: from where he glides to the newest place, and how long that takes. gap < 0: he was put somewhere else. */
  function heard(j) { const t = performance.now() / 1000, d = t - born; born = t; T.gap = !T.on || j !== T.jumps || d > 1.5 ? -1 : T.gap > 0 ? T.gap + (d - T.gap) * 0.15 : 0.1; T.age = 0; T.from ||= { x: 0, y: 0, z: 0, yaw: 0 }; if (T.gap > 0) { const s = T.seen || T; T.from.x = s.x; T.from.y = s.y; T.from.z = s.z; T.from.yaw = s.yaw; } }
  function read(a, untag) {
    if (!Array.isArray(a) || a.length < 10 || !a.every((v, i) => isNum(v) || i === 5)) { T.on = false; T.foe = 0; if (a !== undefined) { T.found = false; T.owner = ''; } return; }
    T.lost = 0; foe = null; leap.t = 9; heard(num(a[9], 0, 1e3) | 0); T.on = true; T.x = num(a[0], -2e4, 2e4) / 100; T.y = num(a[1], -2e3, 5e3) / 100; T.ground = T.y; T.z = num(a[2], -2e4, 2e4) / 100; T.yaw = num(a[3], -7000, 7000) / 1000; const was = T.found; T.found = !!(a[4] & 1); T.sit = !!(a[4] & 2); T.foe = a[4] & 4 ? 1 : 0; T.owner = untag(a[5]) || '';
    T.bites = num(a[6], 0, 1e3) | 0; T.barks = num(a[7], 0, 1e3) | 0; T.pets = num(a[8], 0, 1e3) | 0; T.jumps = num(a[9], 0, 1e3) | 0; if (T.found && !was && T.owner) onFound(T.owner); if (T.gap < 0 || Math.hypot(T.x - T.from.x, T.z - T.from.z) > 5) { T.seen = null; T.from.x = T.x; T.from.y = T.y; T.from.z = T.z; T.from.yaw = T.yaw; }
  }
  return T;
}

/** Shows him: glides between the places the host names and moves his body to match. */
export async function createTedView({ scene, world, quality, audio }) {
  const dog = await createTed({ quality }), g = dog.group; g.rotation.order = 'YXZ'; g.name = 'ted'; g.visible = false; scene.add(g);
  const pos = new THREE.Vector3(), head = new THREE.Vector3(), st = { speed: 0, turn: 0, sit: true, happy: 0, bite: false, bark: false, pet: false, look: 0, lookUp: 0 }; let yaw = 0, on = false, bites = 0, barks = 0, pets = 0, jumps = 0, joy = 0, tilt = 0, step = 0, sleep = 0;
  const spot = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Where he is right now: the host knows, a guest draws a straight line between the last two reports. */
  function aim(dt, T, guest) {
    if (!guest || !(T.gap > 0) || !T.from) { spot.x = T.x; spot.y = T.y; spot.z = T.z; spot.yaw = T.yaw; } else { T.age += dt; const k = Math.min(1.25, T.age / (T.gap * 1.15)), f = T.from; spot.x = f.x + (T.x - f.x) * k; spot.y = f.y + (T.y - f.y) * Math.min(1, k); spot.z = f.z + (T.z - f.z) * k; spot.yaw = f.yaw + wrap(T.yaw - f.yaw) * Math.min(1, k); }
    T.seen = spot; return spot;
  }
  return {
    pos, dog,
    /** eye: where the camera is; quiet: no sounds (menu). */
    update(dt, T, eye, quiet, guest) {
      if (!T || !T.on) { g.visible = on = false; return; } const A = aim(dt, T, guest);
      if (!on || jumps !== T.jumps || Math.hypot(A.x - pos.x, A.z - pos.z) > 5) { if (!on) { bites = T.bites; barks = T.barks; pets = T.pets; } on = true; jumps = T.jumps; pos.set(A.x, A.y, A.z); yaw = A.yaw; st.speed = st.turn = 0; }
      const k = 1 - Math.exp(-14 * dt), ox = pos.x, oz = pos.z, turn = wrap(A.yaw - yaw) * k; pos.x += (A.x - pos.x) * k; pos.y += (A.y - pos.y) * k; pos.z += (A.z - pos.z) * k; yaw = wrap(yaw + turn);
      if (dt > 0) { st.speed += (Math.hypot(pos.x - ox, pos.z - oz) / dt - st.speed) * Math.min(1, dt * 18); st.turn = turn / dt; }
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), y0 = world.heightAt(pos.x, pos.z), low = Math.abs(y0 - pos.y) < 0.15, up = low ? Math.max(-0.5, Math.min(0.5, (world.heightAt(pos.x + fx * 0.25, pos.z + fz * 0.25) - world.heightAt(pos.x - fx * 0.25, pos.z - fz * 0.25)) / 0.5)) : 0; tilt += (Math.atan(up) - tilt) * (1 - Math.exp(-8 * dt)); // along with the slope
      g.position.copy(pos); g.rotation.set(tilt, yaw, 0);
      st.bite = bites !== T.bites; st.bark = barks !== T.barks; st.pet = pets !== T.pets; bites = T.bites; barks = T.barks; pets = T.pets; head.set(pos.x + fx * 0.3, pos.y + 0.5, pos.z + fz * 0.3);
      if (!quiet) { if (st.bark) audio.dog(T.found ? 'bark' : 'call', head); if (st.bite) { audio.dog('snap', head); } if (st.pet) audio.dog('happy', head); if (st.speed > 1.2 && (step -= dt * (1.6 + st.speed * 0.9)) < 0) { step = 1; audio.dog('step', pos); } }
      if (st.pet) joy = 3; joy = Math.max(0, joy - dt); const ex = eye.x - pos.x, ey = eye.y - (pos.y + 0.5), ez = eye.z - pos.z, ed = Math.hypot(ex, ez); g.visible = ed < 75;
      const by = ed < 7 && !T.foe; st.sit = T.sit; st.happy = joy > 0 ? 1 : T.foe ? 0.1 : T.found ? (by ? 0.65 : 0.3) : ed < 9 ? 0.9 : 0.25; const a = by ? wrap(Math.atan2(-ex, -ez) - yaw) : 0; st.look = Math.abs(a) < 2 ? Math.max(-1.1, Math.min(1.1, a)) : 0; st.lookUp = by ? Math.max(-0.3, Math.min(0.75, Math.atan2(ey, Math.max(0.6, ed)))) : 0;
      if (g.visible) dog.update(dt, st);
    },
  };
}
