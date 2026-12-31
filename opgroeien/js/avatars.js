// Remote team mates: the soldier rig from enemies.js as a puppet, driven by interpolated network states.
import * as THREE from 'three';
import { createEnemies } from './enemies.js';
import { MAX_PLAYERS } from './net.js';
import { grow } from './grow.js';
import { FFA, HILL } from './stage.js';
import { buildKid, loadKids, youngOf } from './kid.js';

const V3 = THREE.Vector3, PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, a, b, d = 0) => (Number.isFinite(v) ? clamp(v, a, b) : d);
const wrap = (a) => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; };
const MAX = MAX_PLAYERS, DELAY = 0.1; // seconds behind the newest state, so there is nearly always a next state to move towards

// How each weapon is held, relative to its grip: shoulder point and support hand.
const HOLD = {
  rifle: { butt: new V3(0, 0.05, 0.3), gripL: new V3(0, 0.04, -0.33) },
  bayonet: { butt: new V3(0, 0.05, 0.3), gripL: new V3(0, 0.035, -0.32) },
  heavy: { butt: new V3(0, 0.05, 0.3), gripL: new V3(0, 0.03, -0.36) },
  shotgun: { butt: new V3(0, 0.05, 0.3), gripL: new V3(0, 0.035, -0.325) },
  drum: { butt: new V3(0.035, 0.03, 0.5), gripL: new V3(-0.028, -0.05, 0.0) },
  minigun: { butt: new V3(0.02, 0.44, 0.2), gripL: new V3(0, 0.215, -0.14) }, // low at the hip, the other hand on the carrying handle
  rpg: { butt: new V3(0.02, 0.085, 0.14), gripL: new V3(0, 0.08, -0.175) }, // the tube rests on the shoulder
  lightning: { butt: new V3(0, 0.10, 0.26), gripL: new V3(0, -0.012, -0.245) }, // held a little lower, the other hand under the striped cell
  axe: { butt: new V3(), gripL: new V3(0, 0, 0.2), axe: true },
  knife: { butt: new V3(), gripL: new V3(-0.24, -0.05, 0.02), axe: true }, // the other hand stays free
};
// The axe in both hands and the bayonet lunge: [time, yaw, pitch, roll of the shaft, right, up, forward, turn of the body].
const REST = [0, 0.75, 0.95, 0.3, 0.0, -0.3, 0.3, 0], MOVES = {
  light: [REST, [0.17, -1.0, 0.75, 0.1, 0.08, -0.1, 0.18, -0.45], [0.27, 0.15, 0.1, 0, -0.08, -0.16, 0.45, 0.05], [0.36, 1.25, -0.1, 0, -0.25, -0.24, 0.36, 0.45], [0.62, ...REST.slice(1)]],
  heavy: [REST, [0.4, 0.1, 2.35, 1.5, -0.08, 0.28, 0.12, 0.1], [0.55, 0.05, 0.35, 1.57, -0.12, -0.05, 0.5, 0], [0.68, 0.05, -0.45, 1.57, -0.12, -0.3, 0.46, 0], [1.1, ...REST.slice(1)]],
  stab: [[0, 0, 0, 0, 0, 0, 0, 0], [0.09, 0, 0, 0, 0, -0.02, -0.1, -0.1], [0.19, 0, 0, 0, -0.04, 0, 0.32, 0.12], [0.5, 0, 0, 0, 0, 0, 0, 0]],
};
const pose = new Float32Array(7), euler = new THREE.Euler(0, 0, 0, 'YXZ');
function moveAt(keys, t) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1]; let k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); k = k * k * (3 - 2 * k);
  for (let j = 0; j < 7; j++) pose[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * k;
}

/** Where a ray meets a standing or crouching player with the feet at p; writes into out { part, distance, point }. */
const cO = new V3();
export function rayPlayer(o, d, p, crouch, max, out) {
  const g = grow.s, wide = 0.35 + 0.65 * g, top = (crouch ? 1.12 : 1.68) * g, dx = p.x - o.x, dz = p.z - o.z, dy = p.y + 0.9 * g - o.y, t = dx * d.x + dy * d.y + dz * d.z;
  if (t < -2 || t - 2 > max || dx * dx + dy * dy + dz * dz - t * t > 2) return false;
  let best = max, part = '';
  const ball = (y, r, name) => { cO.set(p.x, p.y + y, p.z).sub(o); const b = cO.dot(d), q = b * b - cO.lengthSq() + r * r; if (q < 0) return; const h = b - Math.sqrt(q); if (h > 0 && h < best) { best = h; part = name; } };
  ball(top, 0.17 * wide, 'head');
  // the body: an upright cylinder from the ankles to the neck
  const A = d.x * d.x + d.z * d.z;
  if (A > 1e-6) { const R = 0.27 * wide, B = dx * d.x + dz * d.z, q = B * B - A * (dx * dx + dz * dz - R * R); if (q > 0) { const h = (B - Math.sqrt(q)) / A, y = o.y + d.y * h - p.y; if (h > 0 && h < best && y > 0.05 && y < top - 0.16 * g) { best = h; part = y < top * 0.45 ? 'limb' : 'body'; } } }
  if (!part) ball(top - 0.4 * g, 0.27 * wide, 'body');
  if (!part) return false;
  out.part = part; out.distance = best; out.point.copy(d).multiplyScalar(best).add(o); return true;
}

export async function createAvatars({ scene, world, quality, weaponModel, onProgress }) {
  const [rig] = await Promise.all([createEnemies({ scene, world, quality, onProgress, puppets: MAX }), loadKids(quality)]);
  const list = new Map(), empty = new THREE.BufferGeometry();
  empty.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const free = rig.pool.map((body) => ({ body, tag: makeTag(), models: new Map(), mats: null, turn: new THREE.Quaternion(), shift: new V3(), move: null, moveT: 0, axe: false }));

  function makeTag() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    s.renderOrder = 5; s.visible = false; s.center.set(0.5, 0); scene.add(s);
    return { s, c, t, text: '' };
  }
  function drawTag(a, name, color) {
    const key = name + color; if (a.tag.text === key) return; a.tag.text = key;
    const { c, t } = a.tag, x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height); x.font = '600 58px "Barlow Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineJoin = 'round'; x.lineWidth = 9; x.strokeStyle = 'rgba(12,10,8,.75)'; x.strokeText(name, 256, 42, 490); x.fillStyle = color; x.fillText(name, 256, 42, 490);
    x.beginPath(); x.moveTo(242, 78); x.lineTo(270, 78); x.lineTo(256, 92); x.closePath(); x.fill();
    t.needsUpdate = true;
  }
  function tint(a, color) { // own copy of the uniform material with a hint of the player's colour
    if (a.color === color) return; a.color = color;
    const e = a.body, src = e.mesh.userData.src || (e.mesh.userData.src = e.mesh.material);
    if (!a.mat) { a.mat = src.clone(); a.mat.onBeforeCompile = src.onBeforeCompile; a.mat.customProgramCacheKey = src.customProgramCacheKey; }
    a.mat.color.set('#ffffff').lerp(new THREE.Color(color), 0.4).multiplyScalar(1.25); e.mesh.material = a.mat;
  }
  function arm(a, id) {
    if (a.weapon === id) return; a.weapon = id;
    if (a.model) a.model.visible = false;
    let m = a.models.get(id);
    if (m === undefined) {
      m = null; try { m = weaponModel?.(id) || null; } catch { /* unknown weapon: keep the standard rifle */ }
      if (m) {
        m.position.set(0, 0, 0); m.rotation.set(id === 'axe' || id === 'knife' ? -PI / 2 : 0, 0, 0); // the axe stands upright, its shaft goes where a barrel points
        m.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(m), u = m.userData.muzzle;
        m.userData.tip = u && u.isVector3 ? u.clone() : new V3((b.min.x + b.max.x) / 2, Math.min(b.max.y, 0.08), b.min.z);
        m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        a.body.gun.add(m);
      }
      a.models.set(id, m);
    }
    a.model = m; const g = a.body.gun; g.userData.geo ||= g.geometry;
    if (m) { m.visible = true; g.geometry = empty; } else g.geometry = g.userData.geo;
    const h = (m && HOLD[id]) || HOLD.rifle; a.axe = !!h.axe; a.move = null; a.body.turn = a.axe ? a.turn : null; a.body.shift = a.axe ? a.shift : null;
    a.body.butt = h.butt; a.body.gripL = h.gripL;
  }

  /** The young model of this player, or null for a grown-up. */
  function kidOf(a) {
    const kind = youngOf(grow.kind); if (a.kid && a.kid.kind === kind) { a.kid.setFace(a.face || ''); return a.kid; } if (a.kid) { a.kid.root.visible = false; a.kid = null; } if (!kind) return null;
    const m = a.kids || (a.kids = new Map()); let k = m.get(kind); if (!k) { m.set(kind, k = buildKid(kind, a.tint, a.face || '')); scene.add(k.root); } k.paint(a.tint); k.setFace(a.face || ''); k.root.visible = true; return (a.kid = k);
  }
  const how = {}, at = new V3(), va = new V3();
  /** The ladder someone hangs on: close in front of the rungs, between bottom and top. */
  function ladderAt(p) {
    for (const l of world.ladders || []) {
      const dx = p.x - l.x, dz = p.z - l.z, n = dx * l.nx + dz * l.nz;
      if (n > 0.12 && n < 0.95 && Math.abs(dx * l.nz - dz * l.nx) < l.w + 0.4 && p.y > l.y0 - 0.9 && p.y < l.y1 + 0.3) return l;
    }
    return null;
  }
  function start(a, s) {
    const e = a.body; e.start(s.x, s.z, s.yaw, 0, 0, 0);
    e.pos.set(s.x, s.y, s.z); e.vel.set(0, 0, 0); e.legYaw = e.aimYaw = s.yaw; e.aimPitch = s.pitch; e.gun.scale.setScalar(1); e.climb = e.rider = null; if (a.hang) a.hang.w = 0;
    a.color = null; tint(a, a.tint); a.down = false; e.pose(0);
  }

  const struck = { player: '', part: '', distance: 0, point: new V3() };
  const api = {
    /** Feed the newest state; call it once per received state or every frame with the same one. */
    set(id, st) {
      if (!st || typeof st !== 'object') return;
      let a = list.get(id);
      if (!a) {
        if (!Number.isFinite(st.x) || !Number.isFinite(st.z)) return;
        a = free.pop(); if (!a) return; list.set(id, a);
        a.id = id; a.clock = 0; a.fireT = 9; a.weapon = null; a.buf = []; a.raw = null; a.fresh = true; a.swim = 0;
      }
      a.face = st.face || ''; a.tint = typeof st.color === 'string' && /^#[0-9a-f]{6}$/i.test(st.color) ? st.color : '#ffffff';
      drawTag(a, String(st.name || 'Player').slice(0, 14), a.tint);
      arm(a, typeof st.weapon === 'string' ? st.weapon : 'rifle');
      const p = a.raw || (a.raw = {}), x = num(st.x, -500, 500, p.x || 0), y = num(st.y, -50, 100, p.y ?? world.heightAt(x, 0)), z = num(st.z, -500, 500, p.z || 0), yaw = num(st.yaw, -1e4, 1e4), pitch = num(st.pitch, -1.5, 1.5);
      const gone = !!st.down || st.alive === false; a.crouch = st.crouch === true ? 1 : num(+st.crouch, 0, 1); a.ads = !!st.ads; a.wantDown = gone; a.climb = !!st.climb; a.seat = st.seat || null; a.rider = st.rider || null; a.self = !!st.self; a.hide = !!st.hide; a.mate = !!st.mate; a.bare = !!st.bare;
      const vx = num(st.vx, -12, 12), vz = num(st.vz, -12, 12);
      if (p.x === x && p.y === y && p.z === z && p.yaw === yaw && p.pitch === pitch && a.buf.length) return;
      const jump = !a.fresh && Math.hypot(x - p.x, z - p.z) > 5; p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.pitch = pitch;
      if (a.fresh || jump) { a.buf.length = 0; }
      const n = a.buf.length >= 12 ? a.buf.shift() : {}; n.t = a.clock; n.x = x; n.y = y; n.z = z; n.yaw = yaw; n.pitch = pitch; n.vx = vx; n.vz = vz; a.buf.push(n);
      if (a.fresh || jump) { a.fresh = false; start(a, p); if (a.wantDown) { a.body.vel.set(0, 0, 0); } }
    },
    /** kind: 'light' | 'heavy' (axe) or 'stab' (bayonet). */
    swing(id, kind) { const a = list.get(id); if (!a || a.axe === (kind === 'stab')) return; a.kid?.swing(); a.move = MOVES[kind] || MOVES.light; a.moveT = 0; a.side = kind === 'light' ? -(a.side || -1) : 1; },
    fire(id) { const a = list.get(id); if (a) { a.fireT = 0; a.body.kick = 1; a.kid?.fire(); } },
    muzzle(id, out) {
      const a = list.get(id); if (!a || a.down) return false; if (a.kid) return a.kid.muzzle(out);
      if (a.model) out.copy(a.model.userData.tip).applyQuaternion(a.body.gunQ).add(a.body.gunP); else a.body.muzzle(out);
      return true;
    },
    /** The nearest player this ray hits: { player id, part, distance, point } or null. `skip` is left out, such as whoever fired; `ok(id)` says who can be hit at all. */
    raycast(o, d, max, skip = null, ok = null) { // hide: behind the wheel, out of reach; mate: in the same car as the local player
      let best = null;
      for (const [id, a] of list) if (!a.down && !a.hide && !a.self && !(a.mate && skip === null) && id !== skip && a.buf.length && (!ok || ok(id)) && rayPlayer(o, d, a.body.pos, a.crouch > 0.5, best ? best.distance : max, struck)) { best = struck; struck.player = id; }
      return best;
    },
    has(id) { return list.has(id); },
    /** Where somebody is drawn right now: the feet. */
    spot(id, out) { const a = list.get(id); if (!a || !a.buf.length) return false; out.copy(a.body.pos); return true; },
    /** World position of the head, for name lists or spectating. */
    head(id, out) { const a = list.get(id); if (!a) return false; if (a.kid) { a.kid.head(out); return true; } out.copy(a.body.wp[5]); return true; },
    remove(id) {
      const a = list.get(id); if (!a) return; list.delete(id);
      a.body.release(); if (a.kid) { a.kid.root.visible = false; a.kid = null; } a.tag.s.visible = false; if (a.model) a.model.visible = false; a.weapon = null; a.model = null; free.push(a);
    },
    update(dt, camera) {
      dt = Math.min(dt, 0.05); if (dt <= 0) return;
      for (const a of list.values()) {
        const e = a.body; a.clock += dt; a.fireT += dt;
        if (!a.buf.length) continue;
        // two states around the render time, or a short extrapolation past the newest one
        const t = a.clock - DELAY, B = a.buf; let i = B.length - 1; while (i > 0 && B[i].t > t) i--;
        const s = B[i], n = B[i + 1]; let yaw, pitch;
        if (n && t >= s.t) { const k = clamp((t - s.t) / Math.max(n.t - s.t, 1e-3), 0, 1); at.set(s.x + (n.x - s.x) * k, s.y + (n.y - s.y) * k, s.z + (n.z - s.z) * k); yaw = s.yaw + wrap(n.yaw - s.yaw) * k; pitch = s.pitch + (n.pitch - s.pitch) * k; }
        else { const k = clamp(t - s.t, 0, 0.2); at.set(s.x + s.vx * k, s.y, s.z + s.vz * k); yaw = s.yaw; pitch = s.pitch; }

        e.root.visible = !a.hide || a.down; e.gun.visible = e.root.visible && !a.bare;
        const kid = kidOf(a); if (kid) { kid.root.visible = e.root.visible; e.root.visible = e.gun.visible = false; if (a.wantDown !== a.down) { a.down = a.wantDown; if (!a.down) start(a, a.raw); } }
        else if (a.wantDown && !a.down) { a.down = true; e.die(null, 'body'); }
        else if (!a.wantDown && a.down) { start(a, a.raw); }
        if (a.down && !kid) {
          if (e.deadT < 4.5) e.updateDead(dt);
          at.copy(e.rp[0]); tagAt(a, at.x, at.y + 0.55, at.z, camera); continue;
        }
        // smooth out what is left, measure the speed that is really shown so that the feet match the ground
        const f = 1 - Math.exp(-22 * dt); if (a.seat && !a.down) { e.pos.copy(at.copy(a.seat)); e.vel.set(0, 0, 0); } const px = e.pos.x, pz = e.pos.z;
        e.pos.lerp(at, f); va.set((e.pos.x - px) / dt, 0, (e.pos.z - pz) / dt);
        const g = 1 - Math.exp(-12 * dt); e.vel.x += (va.x - e.vel.x) * g; e.vel.z += (va.z - e.vel.z) * g;
        const sp = Math.hypot(e.vel.x, e.vel.z);
        e.aimYaw = wrap(e.aimYaw + wrap(yaw - e.aimYaw) * f); e.aimPitch += (pitch - e.aimPitch) * f;
        if (kid) {
          const lad = a.climb ? ladderAt(e.pos) : null; how.x = e.pos.x; how.y = e.pos.y; how.z = e.pos.z; how.yaw = lad ? Math.atan2(lad.nx, lad.nz) : e.aimYaw; how.pitch = e.aimPitch; how.sp = a.down ? 0 : sp; how.back = sp > 0.35 && Math.abs(wrap(Math.atan2(-e.vel.x, -e.vel.z) - e.aimYaw)) > 1.85; how.crouch = e.crouch += (a.crouch - e.crouch) * (1 - Math.exp(-9 * dt)); how.down = a.down; how.climb = !!lad; how.rider = a.seat ? a.rider : null; how.t = a.clock;
          kid.hold(a.bare ? 'none' : a.weapon, (w) => { try { return weaponModel?.(w); } catch { return null; } }); kid.pose(dt, how); if (HILL) tumble(a, kid.root, a.down || a.seat ? 0 : sp, dt); kid.head(va); tagAt(a, va.x, a.hide || a.rider?.cab ? e.pos.y + 2.35 : va.y + 0.2, va.z, camera); if (a.self || (a.mate && (a.hide || a.rider?.driver))) a.tag.s.visible = false; continue;
        }
        const want = a.axe || a.move || a.fireT < 1.2 || a.ads ? 1 : sp > 5.2 ? 0 : 0.85;
        e.aim += (want - e.aim) * (1 - Math.exp(-(want > e.aim ? 12 : 6) * dt)); e.crouch += (a.crouch - e.crouch) * (1 - Math.exp(-9 * dt)); e.kick *= Math.exp(-16 * dt);
        // legs follow the movement, backwards when that is closer; the torso twists to the aim
        let ly = e.legYaw; e.legDir = 1;
        const lad = a.climb ? ladderAt(e.pos) : null, c = a.hang || (a.hang = { w: 0, l: null, y: 0 });
        if (lad) c.l = lad; c.w = clamp(c.w + (lad ? 6 : -5) * dt, 0, 1); c.y = e.pos.y; e.climb = c.w > 0 ? c : null;
        if (lad) { ly = Math.atan2(lad.nx, lad.nz); e.vel.x = e.vel.z = 0; }
        else if (sp > 0.35) {
          const mv = Math.atan2(-e.vel.x, -e.vel.z), rel = Math.abs(wrap(mv - e.aimYaw)); e.back = rel > (e.back ? 1.4 : 1.85);
          if (e.back) { e.legDir = -1; ly = mv + PI; } else ly = mv;
          ly = e.aimYaw + clamp(wrap(ly - e.aimYaw), -1.25, 1.25);
        } else if (Math.abs(wrap(e.aimYaw - 0.3 - e.legYaw)) > 0.55 || e.turning) { ly = e.aimYaw - 0.3; e.turning = Math.abs(wrap(ly - e.legYaw)) > 0.08; }
        e.legYaw = wrap(e.legYaw + wrap(ly - e.legYaw) * (1 - Math.exp(-(lad ? 16 : 9) * dt)));
        e.rider = a.seat ? a.rider : null; if (e.rider) { e.legYaw = a.rider.yaw; if (a.rider.driver) { e.aimYaw = a.rider.yaw; e.aimPitch = 0.1; } }
        let twist = 0;
        if ((a.axe || a.move) && !lad) twist = swingPose(a, dt); else e.turn = e.shift = null;
        e.aimYaw += twist; e.pose(dt); e.aimYaw -= twist;
        tagAt(a, e.wp[5].x, a.hide ? e.pos.y + 2.35 : e.wp[5].y + 0.34, e.wp[5].z, camera); if (a.self || (a.mate && (a.hide || a.rider?.driver))) a.tag.s.visible = false;
      }
    },
    reset() { for (const id of [...list.keys()]) api.remove(id); },
    /** Shows everything once so that shaders can be compiled in advance. */
    prewarm(on) { rig.prewarm(on); if (on && grow.kind && youngOf(grow.kind)) { const k = kidOf(free[0]); k.root.position.set(0, 0, 0); } else if (free[0]?.kid) free[0].kid.root.visible = false; for (const a of free) a.tag.s.visible = on; },
  };
  function swingPose(a, dt) {
    const e = a.body, keys = a.move;
    if (keys) { a.moveT += dt; moveAt(keys, a.moveT); if (a.moveT >= keys[keys.length - 1][0]) a.move = null; } else moveAt(MOVES.light, 0);
    // every second swing comes from the other side, blending out of and back into the carrying pose
    if (keys === MOVES.light && a.side < 0) { const w = clamp(Math.min(a.moveT / 0.12, (0.62 - a.moveT) / 0.2), 0, 1); pose[0] += (-pose[0] - pose[0]) * w; pose[6] = -pose[6]; pose[3] += (-0.12 - 2 * pose[3]) * w; }
    a.turn.setFromEuler(euler.set(pose[1], pose[0], pose[2])); a.shift.set(pose[3], pose[4], pose[5]);
    e.turn = a.turn; e.shift = a.shift;
    return pose[6];
  }
  /** Whoever is knocked away rolls head over heels through the air, and always finishes the turn. */
  const spin = new THREE.Quaternion(), side = new THREE.Vector3(1, 0, 0);
  function tumble(a, root, sp, dt) {
    if (!a.flip && sp < 8.5) return; if (a.down) { a.flip = 0; return; } a.flip = (a.flip || 0) + dt * 11; if (a.flip > Math.PI * 2) { if (sp > 8.5) a.flip -= Math.PI * 2; else { a.flip = 0; return; } }
    spin.setFromAxisAngle(side, a.flip); root.quaternion.multiply(spin); va.set(0, -0.9, 0).applyQuaternion(root.quaternion); root.position.x += va.x; root.position.y += 0.9 + va.y; root.position.z += va.z; root.updateMatrixWorld(true);
  }
  function tagAt(a, x, y, z, camera) {
    const s = a.tag.s; s.visible = true; s.position.set(x, y, z);
    const d = camera ? camera.getWorldPosition(va).distanceTo(s.position) : 8, k = clamp(d * 0.075, 0.28, 3); // about the same size on screen
    s.scale.set(k * 2.4, k * 0.45, 1); s.material.opacity = d < 1.2 || (FFA && d > 26) ? 0 : 1; // hide and seek: no names in the distance
  }
  return api;
}
