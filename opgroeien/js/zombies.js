// Zombies: MakeHuman (CC0) bodies on a 23 bone rig that is posed completely by hand written code (gait, leg and arm IK,
// attacks, crawling, ragdolls), flow field navigation, capsule hitboxes and compact network snapshots.
import { grow } from './grow.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fetchBinary, asset } from './bin.js';
import { LOOK, uniformsOf, hatOf, thrown, GLSL_VERTEX, GLSL_HEAD, GLSL_BODY } from './outfits.js';

const DIR = './assets/zombies/';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = (a) => { a = (a + PI) % TAU; return a < 0 ? a + PI : a - PI; };
const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const frac = (x) => x - Math.floor(x);
const hash = (n) => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);
// smooth pseudo random wobble in -1..1
const wob = (t, s) => Math.sin(t * 1.31 + s * 7.1) * 0.5 + Math.sin(t * 2.17 + s * 3.3) * 0.3 + Math.sin(t * 3.7 + s * 11.9) * 0.2;

const BONES = ['hips', 'spine', 'spine2', 'chest', 'neck', 'head', 'jaw',
  'clav.L', 'uparm.L', 'foarm.L', 'hand.L', 'fingers.L', 'thigh.L', 'shin.L', 'foot.L',
  'clav.R', 'uparm.R', 'foarm.R', 'hand.R', 'fingers.R', 'thigh.R', 'shin.R', 'foot.R'];
const PARENT = [-1, 0, 1, 2, 3, 4, 5, 3, 7, 8, 9, 10, 0, 12, 13, 3, 15, 16, 17, 18, 0, 20, 21];
const NB = BONES.length;
const HIPS = 0, SP1 = 1, SP2 = 2, CHEST = 3, NECK = 4, HEAD = 5, JAW = 6;
const CLAV = [7, 15], UPARM = [8, 16], FOARM = [9, 17], HAND = [10, 18], FING = [11, 19], THIGH = [12, 20], SHIN = [13, 21], FOOT = [14, 22];

export const TYPES = {
  walker: { hp: 100, points: 100, name: 'Zombie', speed: [0.95, 1.55], dmg: 13, door: 8, reach: 1.3, atk: 1.15, models: ['shirt', 'tee', 'suit'] },
  runner: { hp: 75, points: 150, name: 'Renner', speed: [4.6, 5.5], dmg: 10, door: 9, reach: 1.3, atk: 0.8, models: ['runner'] },
  brute: { hp: 480, points: 400, name: 'Bruut', speed: [1.5, 2.1], dmg: 30, door: 42, reach: 1.75, atk: 1.5, models: ['brute'] },
  deceiver: { hp: 160, points: 300, name: 'Bedrieger', speed: [8, 8.4], dmg: 20, door: 12, reach: 1.35, atk: 0.75, models: ['jacket'] },
  shooter: { hp: 90, points: 200, name: 'Schutter', speed: [1.35, 1.9], dmg: 11, door: 8, reach: 1.3, atk: 1.15, models: ['shirt', 'tee', 'suit'], shot: [7, 10] },
  stalker: { hp: 170, points: 500, name: 'De Stille', speed: [7.2, 7.8], dmg: 24, door: 12, reach: 1.7, atk: 0.62, models: ['stalker'] },
  boss: { hp: 5200, points: 2500, name: 'Baas', speed: [2.1, 2.3], dmg: 26, door: 95, reach: 2.5, atk: 1.35, models: ['brute'] },
};
TYPES.bomber = { hp: 95, points: 200, name: 'Knalzombie', speed: [4.7, 5.5], dmg: 46, door: 20, reach: 2.1, atk: 1.5, models: ['bomber'] };
const TYPE_LIST = ['walker', 'runner', 'brute', 'deceiver', 'shooter', 'boss', 'stalker', 'bomber'];
/** The bosses, by kind: 0 throws concrete, 1 sprays with a minigun, 2 fires rockets, 3 is the Boss Baby. */
const KINDS = [{ model: 'brute', scale: 1.62, girth: 1.9, speed: 1 }, { model: 'brute', scale: 1.55, girth: 1.8, speed: 1.15, gun: 'minigun', big: 1.45 }, { model: 'brute', scale: 1.58, girth: 1.8, speed: 1.05, gun: 'rpg', big: 1.35 }, { model: 'baby', scale: 2.05, girth: 1.8, speed: 1.75, gun: 'rpg', big: 1.45 }];
const SPRAY = { at: 1.1, stop: 3.9, end: 4.5, turn: 0.25, every: 0.09 }, SHELL = { at: 1.25, next: 0.75, end: 0.6, speed: 19, reach: 3.7 }, POP = { reach: 4.6 };
const MODELS = ['shirt', 'tee', 'suit', 'runner', 'brute', 'jacket'];
const SCALE = { shirt: 1.02, tee: 1.05, suit: 1, runner: 1.05, brute: 1.17, jacket: 1.04, stalker: 1.13, bomber: 1.06, baby: 1 };
const TINTS = { // multiplies the colour of the upper garment
  shirt: [[1, 1, 1], [0.72, 0.8, 0.95], [1.05, 0.8, 0.62]], tee: [[1, 1, 1], [0.62, 0.8, 0.78], [1.15, 0.72, 0.6]], suit: [[1, 1, 1], [1.25, 1.12, 0.95], [0.85, 0.95, 1.2]],
  runner: [[1, 1, 1], [0.52, 0.6, 0.7], [0.85, 0.55, 0.42]], brute: [[1, 1, 1], [0.8, 0.62, 0.5], [0.7, 0.8, 0.95]], jacket: [[1, 1, 1], [0.7, 0.85, 1.1], [1.1, 0.75, 0.6]],
};
// states (order is part of the network format)
const S_CHASE = 0, S_ATTACK = 1, S_DOOR = 2, S_ACT = 3, S_WAVE = 4, S_REVEAL = 5, S_DEAD = 6, S_DEADHEAD = 7, S_AIM = 8, S_LADDER = 9;
const S_SLAM = 10, S_CHARGE = 11, S_THROW = 12, S_STAGGER = 13, S_CALL = 14; // only the boss
export const SLAM = { at: 0.95, end: 1.9, reach: 8.5, speed: 8 }; // seconds, metres and m/s of the shock ring
const CHARGE = { wind: 0.85, run: 1.35, speed: 10 }, THROW = { at: 1.15, end: 1.7 }, STAGGER = 2.3, CALL = { at: 0.6, end: 1.6 }, ROCK_G = 14, LAG = 0.22; // what other players do reaches the host a little later
const GUNS = ['drum', 'rifle'], RAISE = 0.85; // seconds from lifting the gun to the first shot

// capsules: bone a, bone b (or -1 for an end point), radius, part
const CAPS = [[HEAD, 'head', 0.1, 'head'], [NECK, HEAD, 0.075, 'head'], [HIPS, CHEST, 0.155, 'body'], [CHEST, NECK, 0.15, 'body'], [UPARM[0], UPARM[1], 0.1, 'body']];
for (const s of [0, 1]) CAPS.push([UPARM[s], FOARM[s], 0.06, 'limb'], [FOARM[s], HAND[s], 0.05, 'limb'], [HAND[s], s ? 'tipR' : 'tipL', 0.045, 'limb'], [THIGH[s], SHIN[s], 0.09, 'limb'], [SHIN[s], FOOT[s], 0.065, 'limb'], [FOOT[s], s ? 'toeR' : 'toeL', 0.055, 'limb']);

// ragdoll particles
const RP = [HIPS, CHEST, HEAD, UPARM[0], UPARM[1], FOARM[0], FOARM[1], HAND[0], HAND[1], THIGH[0], THIGH[1], SHIN[0], SHIN[1], FOOT[0], FOOT[1]];
const RR = [0.13, 0.14, 0.11, 0.09, 0.09, 0.055, 0.055, 0.045, 0.045, 0.11, 0.11, 0.07, 0.07, 0.065, 0.065];
const RM = [0.5, 0.5, 1, 0.8, 0.8, 1.6, 1.6, 2, 2, 0.8, 0.8, 1, 1, 1.4, 1.4]; // inverse mass
const LINKS = [];
{ const t = [0, 1, 3, 4, 9, 10]; for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) LINKS.push([t[i], t[j]]); }
LINKS.push([1, 2], [3, 5], [5, 7], [4, 6], [6, 8], [9, 11], [11, 13], [10, 12], [12, 14]);
const MINS = [[2, 3, 0.2], [2, 4, 0.2], [2, 0, 0.5], [3, 7, 0.24], [4, 8, 0.24], [9, 13, 0.42], [10, 14, 0.42], [11, 12, 0.17], [13, 14, 0.18], [7, 0, 0.24], [8, 0, 0.24], [7, 1, 0.24], [8, 1, 0.24], [5, 0, 0.24], [6, 0, 0.24], [5, 1, 0.2], [6, 1, 0.2], [11, 1, 0.42], [12, 1, 0.42], [7, 8, 0.12]];

const v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), v6 = new V3(), q1 = new Q4(), q2 = new Q4(), q3 = new Q4(), m4 = new THREE.Matrix4(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
const euler = (x, y, z, out) => out.setFromEuler(eu.set(x, y, z, 'YXZ'));
const bx = new V3(), by = new V3(), bz = new V3();
/** Orientation with x along the limb and z along the hinge. */
function limbQ(dir, hinge, out) {
  bx.copy(dir).normalize(); bz.copy(hinge).addScaledVector(bx, -hinge.dot(bx)); if (bz.lengthSq() < 1e-8) bz.set(bx.y, -bx.x, 0.01); bz.normalize(); by.crossVectors(bz, bx);
  return out.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
}
function rayCapsule(ro, rd, a, b, r) { // distance or -1
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z, ox = ro.x - a.x, oy = ro.y - a.y, oz = ro.z - a.z;
  const baba = bax * bax + bay * bay + baz * baz, bard = bax * rd.x + bay * rd.y + baz * rd.z, baoa = bax * ox + bay * oy + baz * oz;
  const rdoa = rd.x * ox + rd.y * oy + rd.z * oz, oaoa = ox * ox + oy * oy + oz * oz, A = baba - bard * bard;
  let B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba, h = B * B - A * C, y = 0;
  if (A > 1e-7) { if (h < 0) return -1; const t = (-B - Math.sqrt(h)) / A; y = baoa + t * bard; if (y > 0 && y < baba) return t; } else y = bard > 0 ? 0 : baba;
  const cx = y <= 0 ? ox : ro.x - b.x, cy = y <= 0 ? oy : ro.y - b.y, cz = y <= 0 ? oz : ro.z - b.z;
  B = rd.x * cx + rd.y * cy + rd.z * cz; C = cx * cx + cy * cy + cz * cz - r * r; h = B * B - C;
  return h > 0 ? -B - Math.sqrt(h) : -1;
}

// ---------- navigation: half metre grid with two flow fields per player ----------
// A near field (some 40 m of walking) follows the player closely; a field over the whole map is refreshed in the background.
const CS = 0.5, NBUCKET = 256, NEAR = 460, MAXH = 30, MAXDROP = 7;
class Nav {
  constructor(world) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    const inc = (p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); };
    world.enemySpawns.forEach(inc); world.coverPoints.forEach(inc); (world.pickups || []).forEach(inc); inc(world.playerStart.pos); (world.doors || []).forEach((d) => inc(d.pos));
    x0 = this.x0 = Math.max(Math.floor(x0) - 8, -110); z0 = this.z0 = Math.max(Math.floor(z0) - 8, -110);
    x1 = Math.min(Math.ceil(x1) + 8, 110); z1 = Math.min(Math.ceil(z1) + 8, 110);
    const w = this.w = Math.round((x1 - x0) / CS), h = this.h = Math.round((z1 - z0) / CS), n = this.n = w * h;
    const raw = new Uint8Array(n), base = new Float32Array(n), p = new V3();
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * CS, z = z0 + (j + 0.5) * CS, y = world.heightAt(x, z);
      p.set(x, y, z); const r = world.collide(p, 0.36, 1.75); base[j * w + i] = r.floorY;
      raw[j * w + i] = Math.hypot(p.x - x, p.z - z) < 0.07 && Math.abs(r.floorY - y) < 0.45 ? 1 : 0;
    }
    this.free = new Uint8Array(n); // connected to the player start
    let s = -1, bd = 1e9; const ps = world.playerStart.pos;
    for (let k = 0; k < n; k++) if (raw[k]) { const d = Math.hypot(this.cx(k) - ps.x, this.cz(k) - ps.z); if (d < bd) { bd = d; s = k; } }
    const st = [s]; if (s >= 0) this.free[s] = 1;
    while (st.length) {
      const k = st.pop(), i = k % w, j = (k / w) | 0;
      const go = (m) => { if (raw[m] && !this.free[m]) { this.free[m] = 1; st.push(m); } };
      if (i > 0) go(k - 1); if (i < w - 1) go(k + 1); if (j > 0) go(k - w); if (j < h - 1) go(k + w);
    }
    for (let k = 0; k < n; k++) if (k % w === 0 || k % w === w - 1 || k < w || k >= n - w) this.free[k] = 0; // border, so neighbours never need range checks
    this.cost = new Uint8Array(n);
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; let c = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (!this.free[k + b * w + a]) c = 3; this.cost[k] = c; }
    // cells in the doorways; a closed door is passable for the field, at a price
    this.door = new Uint8Array(n); this.closed = [0];
    (world.doors || []).forEach((d, q) => {
      this.closed[q + 1] = 0; const c = d.collider, ax = Math.abs(d.normal.x) > 0.5, ex = ax ? 0.3 : -0.1, ez = ax ? -0.1 : 0.3;
      for (let k = 0; k < n; k++) { const x = this.cx(k), z = this.cz(k); if (x > c.minX - ex && x < c.maxX + ex && z > c.minZ - ez && z < c.maxZ + ez) this.door[k] = q + 1; }
    });
    this.off = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1]; this.oc = [5, 5, 5, 5, 7, 7, 7, 7];
    this.levels(world, base);
    const N = this.total, lane = (limit, wait) => ({ limit, wait, fields: [], job: null, head: new Int32Array(NBUCKET), next: new Int32Array(N * 6), node: new Int32Array(N * 6), nn: 0, cur: 0, idle: 0 });
    this.near = lane(NEAR, 0.18); this.far = lane(1e9, 1.2); this.wide = null; this.newLane = () => Object.assign(lane(1e9, 0.5), { wide: true }); this.epoch = 0; this.rate = 4000; // rate: cells per ms, measured
  }
  /** Raised places a player can get onto (stairs, upper floors, crates) become extra nodes with explicit links to their neighbours. */
  levels(world, base) {
    const { n, w } = this, STEP = 0.39, CLIMB = 1.45, p = new V3(), at = this.exAt = new Map(), X = [], Z = [], Y = [], cellOf = [];
    for (const c of world.colliders) {
      if (c.maxY < -100 || c.maxX - c.minX > 60) continue;
      const i0 = Math.floor((c.minX - 0.1 - this.x0) / CS), i1 = Math.floor((c.maxX + 0.1 - this.x0) / CS), j0 = Math.floor((c.minZ - 0.1 - this.z0) / CS), j1 = Math.floor((c.maxZ + 0.1 - this.z0) / CS);
      for (let j = Math.max(1, j0); j <= Math.min(this.h - 2, j1); j++) for (let i = Math.max(1, i0); i <= Math.min(w - 2, i1); i++) {
        const k = j * w + i, x = this.x0 + (i + 0.5) * CS, z = this.z0 + (j + 0.5) * CS, y = c.maxY; if (y < world.heightAt(x, z) + 0.45 || y > world.heightAt(x, z) + MAXH) continue;
        const had = at.get(k); if (had && had.some((q) => Math.abs(Y[q - n] - y) < 0.12)) continue;
        p.set(x, y, z); const r = world.collide(p, 0.3, 1.6); if (Math.hypot(p.x - x, p.z - z) > 0.07 || Math.abs(r.floorY - y) > 0.12) continue;
        const id = n + X.length; X.push(x); Z.push(z); Y.push(y); cellOf.push(k); if (had) had.push(id); else at.set(k, [id]);
      }
    }
    // links[a] = [b, cost a to b, cost b to a, ...]; a cost of 0 means that way is impossible
    const links = this.links = new Map(), yOf = (k) => (k < n ? base[k] : Y[k - n]), cost = (up) => (up > CLIMB ? 0 : up > STEP ? 45 : up < -STEP ? 14 : 5), join = (a, b, c, d) => { let l = links.get(a); if (!l) links.set(a, l = []); l.push(b, c, d); };
    // a drop counts only where a body really falls to that level, so never through an upper floor
    const falls = (m, from, to) => { const x = this.x0 + (m % w + 0.5) * CS, z = this.z0 + (((m / w) | 0) + 0.5) * CS; p.set(x, from, z); const f = world.collide(p, 0.2, 1.6).floorY; return f < to + 0.3 && Math.hypot(p.x - x, p.z - z) < 0.15; };
    // railings and thin walls between two neighbouring nodes, looked at from the higher one
    const seen = new Map(), open = (a, m, y) => { const k = (a * 8192 + Math.round(y * 16)) * 8 + (m === a + 1 ? 0 : m === a - 1 ? 1 : m > a ? 2 : 3); let r = seen.get(k); if (r === undefined) {
      const ax = this.x0 + (a % w + 0.5) * CS, az = this.z0 + (((a / w) | 0) + 0.5) * CS, bx = this.x0 + (m % w + 0.5) * CS, bz = this.z0 + (((m / w) | 0) + 0.5) * CS; r = true;
      for (const t of [0.3, 0.7]) { const x = lerp(ax, bx, t), z = lerp(az, bz, t); p.set(x, y + 0.02, z); world.collide(p, 0.12, 1.5); if (Math.hypot(p.x - x, p.z - z) > 0.05) { r = false; break; } } seen.set(k, r); } return r; };
    for (let q = 0; q < X.length; q++) {
      const a = n + q, k = cellOf[q];
      for (const o of [0, 1, -1, w, -w]) {
        const m = k + o, near = o ? (at.get(m) || []) : at.get(k).filter((b) => b !== a);
        for (const b of near) { if (!o) continue; const up = yOf(b) - Y[q]; if (Math.abs(up) > MAXDROP) continue; const c = up < -STEP && !falls(m, Y[q], yOf(b)) ? 0 : cost(up), d = up > STEP && !falls(k, yOf(b), Y[q]) ? 0 : cost(-up); if ((c || d) && open(k, m, Math.max(Y[q], yOf(b)))) join(a, b, c, d); }
        if (o && this.free[m] && Math.abs(base[m] - Y[q]) <= MAXDROP) { const up = base[m] - Y[q], c = up < -STEP && !falls(m, Y[q], base[m]) ? 0 : cost(up), d = cost(-up); if ((c || d) && open(k, m, Math.max(Y[q], base[m]))) { join(a, m, c, d); join(m, a, d, c); } }
      }
    }
    // ladders: one dear link from the foot to the deck and back
    this.rungs = new Map(); const spotAt = (v) => { let b = -1, bd = 1.3; const c = this.cell(v.x, v.z); if (c < 0) return -1;
      for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) { const m = c + j * w + i, see = (k, y) => { const d = Math.hypot(this.x0 + (m % w + 0.5) * CS - v.x, this.z0 + (((m / w) | 0) + 0.5) * CS - v.z) + Math.abs(y - v.y) * 2; if (d < bd) { bd = d; b = k; } }; if (this.free[m]) see(m, base[m]); for (const k of at.get(m) || []) see(k, Y[k - n]); } return b; };
    for (const L of world.ladders || []) {
      const a = spotAt(L.bottom), b = spotAt(L.top); L.nav = a >= 0 && b >= 0 && a !== b; if (!L.nav) continue; const c = Math.round(clamp(40 + (L.y1 - L.y0) * 9, 40, 230));
      join(a, b, c, c - 15); join(b, a, c - 15, c); for (const [k, up] of [[a, true], [b, false]]) { if (!this.rungs.has(k)) this.rungs.set(k, []); this.rungs.get(k).push({ to: up ? b : a, L, up }); }
    }
    // keep what can be reached from the ground
    const ok = new Uint8Array(X.length), st = []; for (const [a, l] of links) if (a < n) for (let i = 0; i < l.length; i += 3) if (l[i] >= n && l[i + 1] && !ok[l[i] - n]) { ok[l[i] - n] = 1; st.push(l[i]); }
    while (st.length) { const l = links.get(st.pop()); for (let i = 0; l && i < l.length; i += 3) if (l[i] >= n && l[i + 1] && !ok[l[i] - n]) { ok[l[i] - n] = 1; st.push(l[i]); } }
    const N = this.total = n + X.length, grow = (a) => { const b = new Uint8Array(N); b.set(a); return b; };
    this.free = grow(this.free); this.cost = grow(this.cost); this.door = grow(this.door); for (let q = 0; q < ok.length; q++) this.free[n + q] = ok[q];
    this.X = Float32Array.from(X); this.Z = Float32Array.from(Z); this.Y = new Float32Array(N); this.Y.set(base); this.Y.set(Y, n);
  }
  /** Node for somebody standing at height y. */
  nodeAt(x, y, z, R = 30) {
    const w = this.w, c = this.cell(x, z); let b = -1, bd = 1.6; if (c < 0) return this.nearest(x, z, R);
    if (y > this.Y[c] + 0.4 || !this.free[c]) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const l = this.exAt.get(c + j * w + i); if (l) for (const k of l) if (this.free[k]) { const dy = Math.abs(this.Y[k] - y), d = Math.hypot(this.cx(k) - x, this.cz(k) - z) + dy * 2; if (d < bd) { bd = d; b = k; } } }
    return b >= 0 ? b : this.nearest(x, z, R);
  }
  cx(k) { if (k >= this.n) return this.X[k - this.n]; return this.x0 + (k % this.w + 0.5) * CS; }
  cz(k) { if (k >= this.n) return this.Z[k - this.n]; return this.z0 + (((k / this.w) | 0) + 0.5) * CS; }
  cell(x, z) { const i = Math.floor((x - this.x0) / CS), j = Math.floor((z - this.z0) / CS); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  nearest(x, z, R = 30) {
    const w = this.w, h = this.h, ci = clamp(Math.floor((x - this.x0) / CS), 0, w - 1), cj = clamp(Math.floor((z - this.z0) / CS), 0, h - 1);
    if (this.free[cj * w + ci]) return cj * w + ci;
    for (let r = 1; r < R; r++) {
      let best = -1, bd = 1e9;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const a = ci + i, b = cj + j;
        if (a < 0 || b < 0 || a >= w || b >= h || !this.free[b * w + a]) continue;
        const d = (this.cx(b * w + a) - x) ** 2 + (this.cz(b * w + a) - z) ** 2; if (d < bd) { bd = d; best = b * w + a; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
  open(x, z) { const k = this.cell(x, z); return k >= 0 && this.free[k] === 1 && !this.closed[this.door[k]]; }
  clear(ax, az, tx, tz, wide) {
    const dx = tx - ax, dz = tz - az, l = Math.hypot(dx, dz); if (l < 1e-3) return true;
    const n = Math.ceil(l / 0.25), W = wide ? 0.6 : 0.2, px = (-dz / l) * W, pz = (dx / l) * W;
    for (let i = 1; i <= n; i++) { const x = ax + (dx * i) / n, z = az + (dz * i) / n; if (!this.open(x + px, z + pz) || !this.open(x - px, z - pz) || (wide && this.door[this.cell(x, z)])) return false; }
    return true;
  }
  /** The field towards a player that knows the way from node k: the fresh one nearby, otherwise the one over the whole map. */
  flow(id, k) { let r = null; for (const L of [this.near, this.far]) for (const f of L.fields) if (f.id === id && f.ready) { if (k < 0 || f.dist[k] < 1e8) return f; r = f; } return r; }
  /** The way for a boss: no doorways and no narrow gaps. null when there is none (somebody inside, or on a deck). */
  wideFlow(id, k) { if (!this.wide || k < 0) return null; for (const f of this.wide.fields) if (f.id === id && f.ready) { if (f.dist[k] < 1e8) return f; for (const o of this.off) if (f.dist[k + o] < 1e8) return f; } return null; }
  /** Two fields per living player. Spends about `ms` milliseconds: first on the near ones, the rest on the far ones. */
  update(players, now, ms = 1.2, boss = false) {
    if (boss) this.wide ||= this.newLane();
    for (const p of players) if (p.alive) { const want = this.nodeAt(p.pos.x, p.feet ?? p.pos.y - 1.6 * grow.s, p.pos.z); for (const L of [this.near, this.far]) this.want(L, p.id, want, now); if (boss) this.want(this.wide, p.id, want, now); }
    const all = clamp(Math.round(this.rate * ms), 1500, 24000), t = performance.now(); let left = this.lane(this.near, now, Math.round(all * 0.7)); const a = Math.round(all * 0.7) - left; left = this.lane(this.far, now, boss ? (all - a) >> 1 : all - a); if (boss) left = this.lane(this.wide, now, left + ((all - a) >> 1));
    const used = all - left; if (used > 1200) { const d = performance.now() - t; if (d > 0.1) this.rate = clamp(lerp(this.rate, used / d, 0.1), 1000, 30000); }
    this.cost0 = used;
  }
  want(L, id, want, now) {
    let f = null; for (const g of L.fields) if (g.id === id) f = g;
    if (!f) {
      if (L.fields.length < 5) L.fields.push(f = { dist: new Int32Array(this.total), back: new Int32Array(this.total) }); else { f = L.fields[0]; for (const g of L.fields) if (g.seen < f.seen) f = g; if (L.job === f) L.job = null; }
      f.id = id; f.goal = -1; f.ready = false; f.at = -9; f.epoch = -1;
    }
    f.seen = now; f.want = want;
  }
  lane(L, now, left) {
    while (left > 0) {
      if (!L.job) {
        let pick = null;
        for (const f of L.fields) if (f.seen === now && f.want >= 0 && (f.want !== f.goal || f.epoch !== this.epoch) && (!f.ready || now - f.at > L.wait) && (!pick || f.at < pick.at)) pick = f;
        if (!pick) return left; this.start(L, pick, now); left -= 300;
      }
      left = this.expand(L, left);
    }
    return 0;
  }
  start(L, f, now) {
    L.job = f; f.at = now; f.goal = f.want; f.epoch = this.epoch; f.back.fill(1e9); L.head.fill(-1); L.nn = 0; L.cur = 0; L.idle = 0;
    f.back[f.goal] = 0; this.push(L, f.goal, 0);
  }
  push(L, k, d) { if (L.nn >= L.node.length) return; const b = d % NBUCKET; L.node[L.nn] = k; L.next[L.nn] = L.head[b]; L.head[b] = L.nn++; }
  expand(L, left) {
    const f = L.job, D = f.back, { n, links, free, cost, door, closed, off, oc } = this, { head, next, node, limit } = L;
    while (L.idle < NBUCKET && L.cur <= limit) {
      const b = L.cur % NBUCKET, q = head[b];
      if (q < 0) { L.cur++; L.idle++; continue; }
      L.idle = 0; head[b] = next[q]; const k = node[q], d = L.cur; if (D[k] !== d) continue;
      const l = L.wide && d > 60 ? null : links.get(k); if (l) for (let i = 0; i < l.length; i += 3) if (l[i + 2] && free[l[i]]) { const m = l[i], c = d + l[i + 2]; if (c < D[m]) { D[m] = c; this.push(L, m, c); } }
      if (k < n) for (let e = 0; e < 8; e++) {
        const o = off[e], m = k + o; if (!free[m] || (L.wide && (door[m] || (cost[m] && d > 60)))) continue;
        if (e > 3 && (!free[k + (e === 4 || e === 6 ? 1 : -1)] || !free[k + (e < 6 ? this.w : -this.w)])) continue;
        const c = d + oc[e] + cost[m] + (closed[door[m]] ? 40 : 0);
        if (c < D[m]) { D[m] = c; this.push(L, m, c); }
      }
      if (--left <= 0) return 0;
    }
    f.back = f.dist; f.dist = D; f.ready = true; L.job = null; return left;
  }
  forget() { for (const L of [this.near, this.far, this.wide]) if (L) { L.job = null; for (const f of L.fields) { f.ready = false; f.goal = -1; f.at = -9; } } }
  /** Takes the cells round a new obstacle out of the grid, or gives them back. */
  block(x, z, r, on) {
    const w = this.w, c = this.cell(x, z), R = Math.ceil(r / CS); if (c < 0) return;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const k = c + j * w + i; if (k < 0 || k >= this.n || Math.abs(this.cx(k) - x) > r || Math.abs(this.cz(k) - z) > r) continue; if (on && this.free[k] === 1) { this.free[k] = 0; (this.held ||= new Set()).add(k); } else if (!on && this.held?.delete(k)) this.free[k] = 1; }
    this.epoch++;
  }
}

// ---------- model loading ----------
/** Makes the silent one out of an ordinary body: long arms and fingers, a long neck, hardly any flesh. Works on the resting pose. */
function starve(pos, nor, jn, wt, J, E) {
  const O = J.map((j) => j.clone()), move = J.map(() => null), seg = (from, to, k, shift) => { const d = to.clone().sub(from), l = d.length(); return { o: from.clone(), d: d.divideScalar(l), k: k - 1, s: shift.clone() }; };
  for (const s of [0, 1]) {
    const tip = E[s ? 'tipR' : 'tipL'], A = O[UPARM[s]], B = O[FOARM[s]], C = O[HAND[s]], a = seg(A, B, 1.12, new V3()), b = seg(B, C, 1.32, B.clone().sub(A).multiplyScalar(0.12)), c = seg(C, tip, 1.55, b.s.clone().addScaledVector(C.clone().sub(B), 0.32));
    move[UPARM[s]] = a; move[FOARM[s]] = b; move[HAND[s]] = move[FING[s]] = c; const F = O[FING[s]].clone(), l = tip.clone().sub(C).length();
    J[FOARM[s]].add(b.s); J[HAND[s]].add(c.s); J[FING[s]].copy(F).add(c.s).addScaledVector(c.d, F.sub(C).dot(c.d) * 0.55); tip.add(c.s).addScaledVector(c.d, l * 0.55);
  }
  move[NECK] = seg(O[NECK], O[HEAD], 1.5, new V3()); const up = O[HEAD].clone().sub(O[NECK]).multiplyScalar(0.5); move[HEAD] = move[JAW] = { o: O[HEAD], d: new V3(0, 1, 0), k: 0, s: up }; J[HEAD].add(up); J[JAW].add(up); E.head.add(up);
  const p = new V3(), q = new V3(), r = new V3();
  for (let i = 0; i < pos.length / 3; i++) {
    p.fromArray(pos, i * 3); q.set(0, 0, 0); let head = 0; for (let c = 0; c < 4; c++) { const w = wt[i * 4 + c] / 255, m = move[jn[i * 4 + c]]; if (!w) continue; if (jn[i * 4 + c] === HEAD || jn[i * 4 + c] === JAW) head += w; if (!m) continue; q.addScaledVector(m.s, w); if (m.k) q.addScaledVector(m.d, w * m.k * Math.max(0, r.subVectors(p, m.o).dot(m.d))); }
    const thin = 0.011 * (1 - Math.min(1, head)); for (let c = 0; c < 3; c++) pos[i * 3 + c] = p.getComponent(c) + q.getComponent(c) - (nor[i * 4 + c] / 127) * thin;
  }
}
/** Gives a body other proportions: `size` holds the size of each bone, a number or [x, y, z], and what hangs on a bone moves along. The feet stay on the ground. */
function reshape(pos, jn, wt, J, E, size) {
  const O = J.map((j) => j.clone()), S = J.map((_, i) => { const s = size[i] ?? 1; return Array.isArray(s) ? new V3(...s) : new V3(s, s, s); }), p = new V3(), q = new V3(), at = (i, v, o) => o.copy(v).sub(O[i]).multiply(S[i]).add(J[i]);
  for (let i = 1; i < J.length; i++) at(PARENT[i], O[i], J[i]);
  for (const [k, i] of [['head', HEAD], ['tipL', HAND[0]], ['tipR', HAND[1]], ['toeL', FOOT[0]], ['toeR', FOOT[1]]]) if (E[k]) at(i, E[k].clone(), E[k]);
  let low = 9; for (let i = 0; i < pos.length / 3; i++) { p.fromArray(pos, i * 3); q.set(0, 0, 0); for (let c = 0; c < 4; c++) { const w = wt[i * 4 + c] / 255; if (w) q.addScaledVector(at(jn[i * 4 + c], p, v6), w); } q.toArray(pos, i * 3); low = Math.min(low, q.y); }
  for (let i = 1; i < pos.length; i += 3) pos[i] -= low; for (const j of J) j.y -= low; for (const k in E) E[k].y -= low;
}
const both = (o, [l, r], v) => { o[l] = o[r] = v; }, BABY = {}, SWOLLEN = {};
Object.assign(BABY, { [HIPS]: [1.05, 0.85, 1.05], [SP1]: [1.08, 0.62, 1.15], [SP2]: [1.02, 0.6, 1.08], [CHEST]: [0.86, 0.66, 0.9], [NECK]: [0.95, 0.4, 0.95], [HEAD]: 2.05, [JAW]: 2.05 });
both(BABY, CLAV, 0.72); both(BABY, UPARM, 0.62); both(BABY, FOARM, 0.6); both(BABY, HAND, 0.78); both(BABY, FING, 0.78); both(BABY, THIGH, [0.8, 0.5, 0.8]); both(BABY, SHIN, [0.78, 0.5, 0.78]); both(BABY, FOOT, 0.8);
Object.assign(SWOLLEN, { [HIPS]: [1.3, 1, 1.35], [SP1]: [1.62, 1, 1.85], [SP2]: [1.62, 1, 1.85], [CHEST]: [1.38, 1, 1.5], [NECK]: [1.35, 0.8, 1.35], [HEAD]: 1.04, [JAW]: 1.04 });
both(SWOLLEN, UPARM, [1.1, 1.1, 1.1]); both(SWOLLEN, THIGH, [1.22, 1, 1.22]);
async function loadModel(name, low, tex, from = null, size = null) {
  const [buf, d, n] = await Promise.all([fetchBinary(DIR + (from || name) + '.json'), from ? null : tex(name + '_d.webp', true, low), from ? null : tex(name + '_n.webp', false, low)]);
  const L = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, L))), at = 4 + L, nv = h.nv, g = (k, T) => new T(buf.slice(at + h.segs[k][0], at + h.segs[k][0] + h.segs[k][1] * T.BYTES_PER_ELEMENT));
  const P = g('pos', Uint16Array), N = g('nor', Int8Array), pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), ro = new Uint8Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    for (let c = 0; c < 3; c++) { pos[i * 3 + c] = h.lo[c] + (P[i * 4 + c] / 65535) * (h.hi[c] - h.lo[c]); nor[i * 4 + c] = N[i * 4 + c]; }
    ro[i * 4] = N[i * 4 + 3] * 2; ro[i * 4 + 1] = P[i * 4 + 3] === 0 ? 255 : 0; ro[i * 4 + 2] = P[i * 4 + 3] === 4 ? 255 : 0; // roughness, is skin, is eye
  }
  const attrs = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 4, true), uv: new THREE.BufferAttribute(g('uv', Uint16Array), 2, true), mat3v: new THREE.BufferAttribute(ro, 4, true), skinIndex: new THREE.BufferAttribute(g('jn', Uint8Array), 4), skinWeight: new THREE.BufferAttribute(g('wt', Uint8Array), 4, true) };
  const J = h.joints.map((j) => new V3(...j)), E = {}; for (const k in h.ends) E[k] = new V3(...h.ends[k]); if (size) reshape(pos, attrs.skinIndex.array, attrs.skinWeight.array, J, E, size); else if (from) starve(pos, nor, attrs.skinIndex.array, attrs.skinWeight.array, J, E);
  const lods = ['i0', 'i1'].map((k) => { const q = new THREE.BufferGeometry(); for (const a in attrs) q.setAttribute(a, attrs[a]); q.setIndex(new THREE.BufferAttribute(g(k, Uint16Array), 1)); q.boundingSphere = new THREE.Sphere(new V3(0, 0.9, 0), 1.9); return q; });
  const limb = (a, b, c, leg) => {
    const d1 = J[b].clone().sub(J[a]), d2 = J[c].clone().sub(J[b]), l1 = d1.length(), l2 = d2.length(), hinge = leg ? new V3(1, 0, 0) : d1.clone().cross(d2);
    return { l1, l2, i1: limbQ(d1, hinge, new Q4()).invert(), i2: limbQ(d2, hinge, new Q4()).invert() };
  };
  return {
    name, J, E, height: h.height, lods, maps: { d, n }, rel: J.map((j, i) => (i ? j.clone().sub(J[PARENT[i]]) : j.clone())),
    arm: [0, 1].map((s) => limb(UPARM[s], FOARM[s], HAND[s])), leg: [0, 1].map((s) => limb(THIGH[s], SHIN[s], FOOT[s], 1)),
    handDir: [0, 1].map((s) => E[s ? 'tipR' : 'tipL'].clone().sub(J[HAND[s]])), foreDir: [0, 1].map((s) => J[HAND[s]].clone().sub(J[FOARM[s]]).normalize()),
    palm: [0, 1].map((s) => J[FOARM[s]].clone().sub(J[UPARM[s]]).cross(J[HAND[s]].clone().sub(J[FOARM[s]])).normalize()), foot: Math.hypot(E.toeL.z - J[FOOT[0]].z, 0), mats: [],
  };
}
const GLSL_V = 'attribute vec4 mat3v;varying vec4 vMat;\n';
/** Between the eyes of a body in its resting pose. */
function eyesOf(M) { if (M.eye) return M.eye; const a = M.lods[0].attributes, e = new V3(); let n = 0; for (let i = 0; i < a.position.count; i++) if (a.mat3v.getZ(i) > 0.5) { e.x += Math.abs(a.position.getX(i)); e.y += a.position.getY(i); e.z = Math.max(e.z, a.position.getZ(i)); n++; } e.x /= n; e.y /= n; return (M.eye = e); }
function makeMaterial(M, tint, boss, ghost, look = '', wear = null) {
  const m = new THREE.MeshStandardMaterial({ map: M.maps.d, normalMap: M.maps.n, normalScale: new THREE.Vector2(1, -1), roughness: 1, metalness: 0, alphaTest: 0.24, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  const uT = { value: new THREE.Color(...tint) }, uB = { value: 1 }; if (boss || look) m.userData.fire = uB;
  m.onBeforeCompile = (s) => {
    s.uniforms.uTint = uT; if (boss) { s.uniforms.uFire = uB; s.uniforms.uCloth = { value: new THREE.Color(...(Array.isArray(boss) ? boss : [0.62, 0.44, 0.4])) }; }
    s.vertexShader = GLSL_V + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat=mat3v;');
    s.fragmentShader = 'varying vec4 vMat;uniform vec3 uTint;\n' + s.fragmentShader
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nfloat topW=smoothstep(.55,.95,diffuseColor.a);diffuseColor.rgb*=mix(vec3(1.),uTint,topW);diffuseColor.a=1.;')
      // wet patches where the skin is dark
      .replace('#include <roughnessmap_fragment>', 'float lum0=dot(diffuseColor.rgb,vec3(.333));float roughnessFactor=clamp(vMat.x+vMat.y*(lum0*.55-.1),.08,1.);')
      // light bleeding through thin skin softens the terminator
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        { float w=dot(normal,directionalLights[0].direction);
          reflectedLight.directDiffuse+=vMat.y*diffuseColor.rgb*vec3(.55,.32,.22)*directionalLights[0].color*RECIPROCAL_PI*max(0.,.32-abs(w+.02))*.55; }
        #endif
        reflectedLight.indirectSpecular*=smoothstep(.004,.05,lum0);reflectedLight.directSpecular*=smoothstep(.002,.03,lum0);`);
    // the boss: ashen skin and burning eyes
    if (boss) s.fragmentShader = 'uniform float uFire;uniform vec3 uCloth;\n' + s.fragmentShader.replace('float lum0=', 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.34)))*vec3(.62,.6,.66),vMat.y*.8)*mix(uCloth,vec3(1.),vMat.y);float lum0=')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vMat.z*vec3(9.,2.2,.35)*uFire;');
    if (ghost) { // bone white skin, black clothes, holes for eyes and a mouth torn open to the ears
      s.uniforms.uEye = { value: ghost.eye }; s.uniforms.uMouth = { value: ghost.mouth }; s.uniforms.uArch = { value: ghost.arch }; s.uniforms.uFace = m.userData.face = { value: 0 };
      s.vertexShader = 'varying vec3 vRest;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;');
      s.fragmentShader = 'varying vec3 vRest;uniform vec3 uEye,uMouth;uniform float uFace;uniform vec2 uArch;\n' + s.fragmentShader.replace('float lum0=', `if(vMat.y<.5&&vMat.z<.5&&vRest.y>uEye.y-.045)discard;vec3 rp=vec3(abs(vRest.x),vRest.yz);float gl=dot(diffuseColor.rgb,vec3(.333));
        float inner=gl_FrontFacing?smoothstep(.012,.05,diffuseColor.r-diffuseColor.g*1.7):1.;float socket=1.-smoothstep(.45,1.15,length((rp-uEye)*vec3(1./.030,1./.027,1./.05)));if(abs(rp.y-uMouth.y)<.034&&rp.x<.05&&rp.z<uArch.x-.011-rp.x*rp.x*uArch.y&&rp.z>uArch.x-.09)inner=1.;vec2 mp=vec2(rp.x,rp.y-uMouth.y-rp.x*rp.x*9.);float grin=(1.-smoothstep(.6,1.2,length(mp*vec2(1./.062,1./.0105))))*step(uMouth.z-.075,rp.z);
        float w1=sin(vRest.x*210.+sin(vRest.y*160.)*2.1+sin(vRest.z*130.)*1.7),w2=sin(vRest.y*190.+sin(vRest.x*175.+1.3)*2.3+vRest.z*90.);float vein=(1.-smoothstep(.0,.16,abs(w1+w2*.8)))*.75;
        float dx=rp.x-uEye.x+.004*sin(vRest.y*170.+sign(vRest.x)*2.),run=(1.-smoothstep(.0015,.0075,abs(dx)+max(0.,uEye.y-.085-rp.y)*.15))*step(rp.y,uEye.y-.005)*smoothstep(uEye.y-.16,uEye.y-.03,rp.y);
        vec3 skin=vec3(.50,.505,.47)*(.22+gl*1.75)*(1.-vein*.55);skin*=mix(vec3(1.),vec3(.35,.30,.34),1.-smoothstep(.9,1.9,length((rp-uEye)*vec3(1./.030,1./.030,1./.06))));skin=mix(skin,vec3(.006,.004,.005),max(run*.93,inner));skin=mix(skin,vec3(.004,.002,.002),clamp(socket*1.25,0.,1.));skin=mix(skin,vec3(.02,.002,.002),clamp(grin*1.3,0.,1.));
        diffuseColor.rgb=mix(vec3(gl*.085)*(1.-inner*.97),skin,vMat.y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.002),vMat.z);float lum0=`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sp=1.-smoothstep(.0020,.0036,length(rp.xy-uEye.xy+vec2(.001,.0)));totalEmissiveRadiance+=vMat.z*sp*vec3(5.,4.6,4.2);totalEmissiveRadiance+=diffuseColor.rgb*uFace*vec3(1.,.97,.92);`);
    }
    if (wear) { // other clothes, see outfits.js
      Object.assign(s.uniforms, uniformsOf(wear, M.name, eyesOf(M), M.J[THIGH[0]].y, Math.abs(M.J[FOARM[0]].x) - 0.02));
      s.vertexShader = GLSL_VERTEX[0] + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + GLSL_VERTEX[1]); s.fragmentShader = GLSL_HEAD + s.fragmentShader.replace('float lum0=', GLSL_BODY);
    }
    if (look) { // a baby in a romper with a nappy and bare legs, or a swollen body with something green glowing inside
      s.uniforms.uFire = uB; s.uniforms.uLeg = { value: M.J[THIGH[0]].y };
      s.vertexShader = 'varying vec3 vRest;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;');
      s.fragmentShader = 'varying vec3 vRest;uniform float uFire,uLeg;\n' + s.fragmentShader.replace('float lum0=', look === 'baby' ? `float gl=dot(diffuseColor.rgb,vec3(.333)),leg=1.-smoothstep(uLeg-.075,uLeg-.06,vRest.y),nap=smoothstep(uLeg-.075,uLeg-.06,vRest.y)*(1.-smoothstep(uLeg+.10,uLeg+.112,vRest.y))*step(abs(vRest.x),.24),sole=1.-smoothstep(.055,.06,vRest.y);
        vec3 bs=mix(vec3(.62,.47,.42),vec3(.42,.52,.40),.5)*(.26+gl*1.7),cl=mix(vec3(.16,.36,.62)*(.55+gl*2.6),vec3(.70,.68,.60)*(.5+gl*1.3),nap);cl=mix(cl,bs,leg);cl=mix(cl,vec3(.16,.36,.62)*(.5+gl*2.),sole);
        diffuseColor.rgb=mix(cl,bs,vMat.y*(1.-vMat.z));float lum0=` : `float gl=dot(diffuseColor.rgb,vec3(.333));diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.6,.72,.5),vec3(.34,.52,.16)*(.35+gl*2.2),vMat.y);float lum0=`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (look === 'baby' ? 'totalEmissiveRadiance+=vMat.z*vec3(9.,1.2,.25)*uFire;' : `float q1=sin(vRest.x*47.+sin(vRest.y*31.)*2.2+sin(vRest.z*37.)*1.6),q2=sin(vRest.y*41.+sin(vRest.x*39.+1.3)*2.1+vRest.z*29.);float vn=1.-smoothstep(0.,.34,abs(q1+q2*.8));float belly=smoothstep(.95,1.15,vRest.y)*(1.-smoothstep(1.4,1.5,vRest.y));
        totalEmissiveRadiance+=vec3(.22,1.,.05)*(vn*vn*(vMat.y*.22+belly*.95)+belly*.07)*uFire+vMat.z*vec3(1.5,6.,.4);`));
    }
  };
  m.customProgramCacheKey = () => (wear ? 'zombie1w' + (boss ? 'b' : '') : look ? 'zombie1' + look : ghost ? 'zombie1g' : boss ? 'zombie1b' : 'zombie1');
  return m;
}

// ---------- compact numbers for snapshots ----------
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', DEC = new Int8Array(128).fill(-1);
for (let i = 0; i < 64; i++) DEC[ABC.charCodeAt(i)] = i;
const FIELDS = [10, 12, 12, 7, 6, 3, 4, 1, 3, 2, 4, 8]; // id x z yaw speed type state crawl attack flinch deathdir height = 72 bits (whole characters of 6)
const ZCHARS = 12, PERSTR = 84;

export async function createZombies({ scene, world, quality = {}, weaponModel = null, onProgress = () => {}, hooks = {} }) {
  const tier = quality.tier || 'high', cap = { high: 24, medium: 18, low: 12 }[tier] ?? 18, MAXDEAD = tier === 'low' ? 5 : tier === 'medium' ? 8 : 12, POOL = cap + MAXDEAD;
  const LOD_D = tier === 'low' ? 7 : tier === 'medium' ? 10 : 12;
  let done = 0; const step = () => onProgress(Math.min(1, ++done / 18));
  const tex = async (f, srgb, low) => {
    const r = await fetch(asset(DIR + f)); if (!r.ok) throw new Error(`${f} ${r.status}`); const blob = await r.blob();
    const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; if (low) { o.resizeWidth = o.resizeHeight = 512; o.resizeQuality = 'high'; }
    const t = new THREE.Texture(await createImageBitmap(blob, o)); t.flipY = false; t.premultiplyAlpha = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, quality.anisotropy || 4); t.needsUpdate = true; step(); return t;
  };
  const models = {};
  await Promise.all(MODELS.map(async (n) => { const M = models[n] = await loadModel(n, tier === 'low', tex); M.mats = LOOK ? LOOK[n].map((o) => makeMaterial(M, [1, 1, 1], false, null, '', o)) : TINTS[n].map((t) => makeMaterial(M, t)); if (n === 'brute') M.boss = LOOK ? makeMaterial(M, [1, 1, 1], [1, 1, 1], null, '', LOOK.boss[0]) : makeMaterial(M, [0.5, 0.2, 0.16], true); step(); }));
  { const M = models.stalker = await loadModel('stalker', tier === 'low', tex, 'suit'); M.maps = models.suit.maps;
    const a = M.lods[0].attributes, eye = new V3(), mouth = new V3(0, 0, -9); let n = 0; for (let i = 0; i < a.position.count; i++) if (a.mat3v.getZ(i) > 0.5) { eye.x += Math.abs(a.position.getX(i)); eye.y += a.position.getY(i); eye.z = Math.max(eye.z, a.position.getZ(i)); n++; } eye.x /= n; eye.y /= n;
    mouth.set(0, eye.y - 0.077, eye.z); const lip = (x) => { let z = 0; for (let i = 0; i < a.position.count; i++) if (a.mat3v.getY(i) > 0.5 && Math.abs(a.position.getY(i) - mouth.y) < 0.016 && Math.abs(a.position.getX(i) - x) < 0.009) z = Math.max(z, a.position.getZ(i)); return z; };
    M.face = { eye, mouth, lip, arch: new THREE.Vector2(lip(0), (lip(0) - lip(0.036)) / 0.036 ** 2) }; const m = makeMaterial(M, [1, 1, 1], false, M.face); M.mats = [m, m, m]; }
  models.brute.boss2 = [models.brute.boss, makeMaterial(models.brute, [0.24, 0.32, 0.17], [0.5, 0.72, 0.3]), makeMaterial(models.brute, [0.7, 0.33, 0.08], [1.5, 0.5, 0.17])];
  await Promise.all([['baby', 'brute', BABY], ['bomber', 'tee', SWOLLEN]].map(async ([n, from, size]) => { const M = models[n] = await loadModel(n, tier === 'low', tex, from, size); M.maps = models[from].maps; const m = makeMaterial(M, [1, 1, 1], false, null, n); M.mats = [m, m, m]; }));
  const nav = new Nav(world);

  const list = [], pool = [], api = {};
  const doors = () => world.doors || [];
  let maxAimers = 2, authority = true, now = 0, nextId = 1, lodEye = null, stepOffset = 0;
  const inHouse = (x, z, m = 0.6) => { for (const h of world.safehouses || []) { v6.set(x, h.center.y, z); if (h.contains(v6, m)) return true; } return false; };
  const eyeLos = (a, b) => world.lineOfSight(a, b);
  const rockGeo = new THREE.IcosahedronGeometry(0.42, 1); { const p = rockGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.78 + 0.4 * hash(Math.round(x * 40) + Math.round(y * 40) * 7 + Math.round(z * 40) * 13); p.setXYZ(i, x * k * 1.15, y * k * 0.85, z * k); } rockGeo.computeVertexNormals(); }
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8982, roughness: 0.95, flatShading: true }), rocks = [], [stoneGeo, stoneMat] = thrown ? thrown() : [rockGeo, rockMat];
  const flameGeo = new THREE.ConeGeometry(0.05, 0.7, 14, 1, true).rotateX(PI / 2).translate(0, 0, 0.55), flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 2.1, 0.6), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const footOf = (p) => p.pos.y - 1.66 * grow.s;

  // ================================================================ one zombie
  class Zombie {
    constructor() {
      const bones = Array.from({ length: NB }, () => new THREE.Bone());
      const sk = this.skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())); sk.computeBoneTexture();
      sk.update = function () { if (this.dirty) { this.dirty = false; this.boneTexture.needsUpdate = true; } };
      const mesh = this.mesh = new THREE.SkinnedMesh(models.shirt.lods[0], models.shirt.mats[0]);
      mesh.bindMode = 'detached'; mesh.bind(sk, new THREE.Matrix4()); mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false; mesh.name = 'zombie'; mesh.matrixAutoUpdate = false; mesh.boundingSphere = new THREE.Sphere(new V3(0, 0.9, 0), 1.9);
      scene.add(mesh);
      this.wq = Array.from({ length: NB }, () => new Q4()); this.wp = Array.from({ length: NB }, () => new V3()); // relative to pos, in model units
      this.pos = new V3(); this.vel = new V3(); this.head = new V3(); this.way = new V3();
      this.dq = this.wq.map(() => new Q4()); this.dp = this.wp.map(() => new V3());
      this.rp = RP.map(() => new V3()); this.ro = RP.map(() => new V3()); this.rest = new Float32Array(LINKS.length); this.near = [];
      this.B0 = new Q4(); this.R = new Q4(); this.hipOff = new V3(); this.guns = {}; this.gun = null; this.gunP = new V3(); this.gunQ = new Q4(); this.gunV = new V3(); this.aimP = new V3(); this.mz = new V3(); this.snaps = Array.from({ length: 4 }, () => ({ t: -1, x: 0, z: 0, yaw: 0, sp: 0 }));
      this.busy = false; this.alive = false;
    }
    init(id, type, x, z, yaw, kind = 0) {
      const T = TYPES[type], K = type === 'boss' ? KINDS[kind] || KINDS[0] : null; this.kind = K ? KINDS.indexOf(K) : 0; this.K = K; this.id = id; this.type = type; this.T = T; this.busy = this.alive = true;
      const h = (k) => hash(id * 3.7 + k * 17.3); this.h = h;
      const name = K ? K.model : T.models[Math.floor(h(1) * T.models.length)], M = this.M = models[name]; this.variant = Math.floor(h(2) * 3);
      this.scale = SCALE[name] * (0.96 + 0.08 * h(3)); this.lod = -1; this.setLod(0);
      this.mesh.material = M.mats[this.variant]; this.mesh.visible = true; this.mesh.castShadow = true;
      this.pos.set(x, world.heightAt(x, z), z); this.floor = this.pos.y; this.vel.set(0, 0, 0); this.yaw = yaw; this.speed = 0;
      // personal style
      const g = type === 'shooter', w = type === 'walker' || g, b = type === 'brute';
      this.bad = h(4) < 0.5 ? 0 : 1; this.limp = w ? 0.45 + 0.55 * h(5) : b ? 0.25 : type === 'runner' ? 0.15 : 0; this.lean = w ? 0.18 + 0.2 * h(6) : b ? 0.2 : 0.26; this.side = (h(7) - 0.5) * (w ? 0.24 : 0.1);
      this.tilt = (h(8) < 0.5 ? -1 : 1) * (w ? 0.16 + 0.3 * h(9) : b ? 0.1 : 0.14); this.reachL = w ? h(10) : 0.35; this.reachR = w ? h(11) : 0.35; if (w && this.reachL + this.reachR < 0.6) this.reachL = 0.8;
      this.seed = h(12) * 40; const boss = type === 'boss'; this.width = b || boss ? 1.25 : 1; this.girth = boss ? K.girth : type === 'bomber' ? 1.5 : this.width; if (type === 'bomber') this.width = 1.5; else if (this.kind === 3) this.width = 1.05;
      if (boss) { this.scale = K.scale; this.mesh.material = this.kind === 3 ? M.mats[0] : M.boss2[this.kind]; this.lean = 0.22; this.limp = 0.12; this.tilt *= 0.3; this.variant = 0; }
      this.on = this.lad = this.ring = null; this.ladHurt = 0; this.fallFrom = -1e9; this.fallBy = null; this.flank = h(18) * 2 - 1; this.diff = 0; this.barred = false; this.phase = 0; this.done = false; this.rush = 0; this.wL = this.pOv = this.pDn = this.pKn = this.pCh = 0; this.said = 0; this.farT = 0;
      this.cdSlam = 1.5; this.cdRush = 5; this.cdThrow = 3; this.cdCall = 9; this.salvo = 1; this.sprayT = 0; this.blown = false; if (this.dummy) this.dummy.visible = false; this.wearHat(LOOK?.hats[boss ? 'boss' + this.kind : type]);
      this.grip = null; this.maw = 0; this.watch = 0; this.watched = false; this.scared = false; this.ghost = type === 'stalker'; if (this.ghost) { this.limp = 0; this.lean = 0.1; this.side = 0; this.tilt = (h(8) < 0.5 ? -1 : 1) * 0.42; this.reachL = this.reachR = 0; }
      this.maxHp = this.hp = T.hp; this.human = type === 'deceiver' ? 1 : 0; this.state = type === 'deceiver' || this.ghost ? S_ACT : S_CHASE; this.stateT = 0; this.crawl = 0; this.wCrawl = 0; this.limbHurt = 0;
      this.ph = h(13); this.reach = 0; this.wWave = 0; this.wCall = 0; this.runW = 0; this.atk = -1; this.atkN = 0; this.atkDur = T.atk; this.hit = false; this.cool = rnd(0.2, 0.6); this.flinchN = 0;
      this.fx = this.fz = this.fy = this.vx = this.vz = this.vy = 0; this.slow = 0; this.jaw = 0; this.growl = 0; this.twitch = 0; this.twT = rnd(1, 3); this.lookY = 0; this.lookP = 0;
      this.groanT = rnd(1, 7); this.helpT = rnd(0.5, 2); this.stepL = 0; this.pace = T.speed[0] + (T.speed[1] - T.speed[0]) * h(14);
      this.target = null; this.think = rnd(0, 0.2); this.retarget = 0; this.doorIx = 0; this.climbT = -1; this.rise = 0; this.below = 0; this.fallV = 0; this.stuck = 0; this.ax = x; this.az = z; this.fails = 0; this.detour = 0; this.dist = 99; this.pathDist = 1e9; this.los = false; this.losT = 0; this.way.set(x, 0, z); this.revealAt = rnd(12, 15); this.actT = 0;
      this.deadT = 0; this.sink = 0; this.asleep = false; this.acc = 0; this.deathDir = 0; this.headshot = false; this.killer = null; this.ns = 0; this.lift = 0; this.gone = false; this.killAt = 0; this.skip = 0; this.born = now;
      this.wAim = 0; this.kick = 0; this.glint = false; this.shots = 0; this.nextShot = 0; this.sideT = 0; this.sideD = h(15) < 0.5 ? -1 : 1; this.hold = false; this.range = 12 + 9 * h(16); this.gunDown = false;
      if (this.gun) this.gun.visible = false; this.gun = null;
      if (g) { this.limp *= 0.6; this.cool = rnd(0.6, 1.8); this.gun = this.gunFor(GUNS[h(17) < 0.5 ? 0 : 1]); this.gun.visible = true; }
      if (K && K.gun) { this.gun = this.gunFor(K.gun); this.gun.visible = true; this.gun.scale.setScalar(K.big); } if (this.kind === 3) this.pacify(true);
      for (const s of this.snaps) s.t = -1;
      return this;
    }
    setLod(l) { if (l !== this.lod) { this.lod = l; this.mesh.geometry = this.M.lods[l]; } }
    gunFor(id) {
      let o = this.guns[id]; if (o) return o; o = weaponModel?.(id) || new THREE.Group(); o.userData.muzzle ||= new V3(0, 0.05, -0.5); o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
      o.matrixAutoUpdate = true; o.name = 'zombie-gun'; scene.add(o); return (this.guns[id] = o);
    }
    muzzle(out) { return out.copy(this.gun ? this.gun.userData.muzzle : v1.set(0, 0, 0)).multiplyScalar(this.K?.big || 1).applyQuaternion(this.gunQ).add(this.gunP); }
    free() { if (this.hat) this.hat.visible = false; if (this.dummy) this.dummy.visible = false; this.busy = this.alive = false; this.mesh.visible = false; if (this.rock) this.rock.visible = false; if (this.gun) this.gun.visible = false; const i = list.indexOf(this); if (i >= 0) list.splice(i, 1); }

    /** Something on the head, or nothing. */
    wearHat(id) { if (this.hat) this.hat.visible = false; this.hat = null; if (!id) return; const h = (this.hats ||= {})[id] ||= hatOf(id); if (!h.parent) scene.add(h); this.hat = h; h.visible = true; }
    placeHat() { const M = this.M, e = eyesOf(M), h = this.hat; h.position.set(0, e.y + 0.085, e.z - 0.085).sub(M.J[HEAD]).applyQuaternion(this.wq[HEAD]).add(this.wp[HEAD]).multiplyScalar(this.scale).add(this.pos); h.quaternion.copy(this.wq[HEAD]); h.scale.setScalar(this.scale); }
    /** The dummy in the baby's mouth. */
    pacify(on) {
      let d = this.dummy; if (!d) { if (!on) return; d = this.dummy = new THREE.Group(); d.name = 'dummy'; const a = new THREE.MeshStandardMaterial({ color: 0x2f7fd0, roughness: 0.35 }), b = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.4 }); const s = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 24).rotateX(PI / 2).scale(1.25, 0.85, 1), a), k = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), b), r = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.007, 10, 24), a); k.position.z = 0.012; r.position.set(0, -0.012, 0.03); r.rotation.x = 0.5; for (const m of [s, k, r]) { m.castShadow = true; d.add(m); } scene.add(d); }
      d.visible = on; if (!on) return; const M = this.M, m = M.lip0 ||= (() => { const a = M.lods[0].attributes, o = new V3(); let y = 0, n = 0; for (let i = 0; i < a.position.count; i++) if (a.mat3v.getZ(i) > 0.5) { y += a.position.getY(i); n++; } y = y / n - 0.077 * 2.05; let z0 = -9; for (let i = 0; i < a.position.count; i++) if (Math.abs(a.position.getX(i)) < 0.03 && Math.abs(a.position.getY(i) - y) < 0.03) z0 = Math.max(z0, a.position.getZ(i)); return o.set(0, y, z0 + 0.004); })();
      d.position.copy(m).sub(M.J[HEAD]).applyQuaternion(this.wq[HEAD]).add(this.wp[HEAD]).multiplyScalar(this.scale).add(this.pos); d.quaternion.copy(this.wq[HEAD]); d.scale.setScalar(this.scale);
    }
    // -------------------------------------------------------------- pose
    fk(i) { const p = PARENT[i]; this.wp[i].copy(this.M.rel[i]).applyQuaternion(this.wq[p]).add(this.wp[p]); }
    set(i, x, y, z) { const p = PARENT[i]; this.fk(i); this.wq[i].multiplyQuaternions(this.wq[p], euler(x, y, z, q1)); }
    /** Two bone IK; `pole` is the direction in which the middle joint bends. */
    ik(a, b, c, L, target, pole) {
      const A = this.wp[a]; v1.subVectors(target, A); const max = (L.l1 + L.l2) * 0.998, min = Math.abs(L.l1 - L.l2) + 0.08; let d = v1.length() || 1e-3; v1.multiplyScalar(1 / d); d = clamp(d, min, max);
      v2.copy(pole).addScaledVector(v1, -pole.dot(v1)); if (v2.lengthSq() < 1e-6) v2.set(0, 0, 1); v2.normalize();
      const x = (L.l1 * L.l1 - L.l2 * L.l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, L.l1 * L.l1 - x * x));
      v3.crossVectors(v2, v1); // hinge
      this.wp[b].copy(A).addScaledVector(v1, x).addScaledVector(v2, y); this.wp[c].copy(A).addScaledVector(v1, d);
      v4.subVectors(this.wp[b], A); limbQ(v4, v3, this.wq[a]).multiply(L.i1); v4.subVectors(this.wp[c], this.wp[b]); limbQ(v4, v3, this.wq[b]).multiply(L.i2);
    }
    animate(dt) {
      const M = this.M, t = now + this.seed, sc = this.scale, W = this.wq, P = this.wp, hu = this.human, sp = this.speed / sc, cr = this.wCrawl = damp(this.wCrawl, this.crawl, 5, dt);
      const run = this.runW = damp(this.runW, smooth((sp - 2.4) / 1.8), 8, dt), mv = smooth(sp / 0.4), limp = this.limp * (1 - run) * (1 - hu);
      // ---- gait phase
      const Lc = run > 0.5 ? 1.45 + 0.3 * sp : hu > 0.5 ? 0.9 + 0.42 * sp : 0.62 + 0.5 * sp, oldPh = this.ph; this.ph += (sp * dt) / Lc;
      if (Math.floor(this.ph * 2) !== Math.floor(oldPh * 2) && sp > 0.3) this.footfall();
      const ph = this.ph, c1 = Math.cos(TAU * ph), s1 = Math.sin(TAU * ph);
      // ---- attack envelope
      const a = this.atk >= 0 ? this.atk : 0, wu = this.atk >= 0 ? smooth(a / 0.28) * (1 - smooth((a - 0.28) / 0.14)) : 0, sk = this.atk >= 0 ? smooth((a - 0.28) / 0.13) * (1 - smooth((a - 0.58) / 0.42)) : 0, kind = this.state === S_DOOR ? 1 + (this.atkN & 1) : this.atkN % 3;
      const bs = this.state, bt = this.stateT; let rv = bs === S_REVEAL ? smooth(bt / 0.12) * (1 - smooth((bt - 0.42) / 0.2)) : bs === S_CALL ? smooth(bt / 0.35) * (1 - smooth((bt - 1.15) / 0.4)) : 0;
      const wL = this.wL = damp(this.wL, bs === S_LADDER ? 1 : 0, 9, dt); let ov = 0, dn = 0, kn = 0, ch = 0;
      if (this.type === 'boss') { // arms overhead, blow to the ground, kneeling, crouched for a charge
        const g = (a, b, c, d) => smooth((bt - a) / b) * (1 - smooth((bt - c) / d));
        ov = this.pOv = damp(this.pOv, bs === S_SLAM ? g(0, 0.55, SLAM.at - 0.12, 0.08) : bs === S_THROW && !this.gun ? g(0.35, 0.4, THROW.at - 0.08, 0.08) : 0, 26, dt); dn = this.pDn = damp(this.pDn, bs === S_SLAM ? g(SLAM.at - 0.12, 0.1, 1.35, 0.5) : bs === S_THROW && !this.gun ? Math.max(g(0, 0.2, 0.3, 0.15), 0.5 * g(THROW.at - 0.05, 0.08, THROW.at + 0.1, 0.3)) : 0, 26, dt);
        kn = this.pKn = damp(this.pKn, bs === S_STAGGER ? g(0, 0.25, STAGGER - 0.6, 0.5) : 0, 14, dt); ch = this.pCh = damp(this.pCh, bs === S_CHARGE ? 1 : 0, 9, dt);
      }
      // ---- hips
      const bump = Math.max(0, Math.cos(TAU * (ph + this.bad * 0.5 - 0.28))), crouch = lerp(0.045, 0.075, run) * (1 - hu * 0.6) + limp * 0.02 + sk * 0.05 + wu * 0.02 + rv * 0.07 + dn * 0.24 + kn * 0.36 + ch * 0.1;
      let hy = M.rel[0].y - crouch - mv * (lerp(0.012, 0.035, run) * Math.cos(2 * TAU * ph + 0.5) + limp * 0.05 * bump) + (1 - mv) * 0.006 * Math.sin(t * 1.7), hx = mv * Math.cos(TAU * (ph - 0.3)) * lerp(0.032 + 0.02 * limp, 0.015, run) + (1 - mv) * (1 - hu * 0.6) * 0.035 * wob(t * 0.55, 1), hz = M.rel[0].z + 0.14 * sk - 0.06 * wu + run * 0.04;
      hy = lerp(hy, 0.17, cr); const lean = lerp(this.lean, 0.44, run) * (1 - hu) * (1 - wL * 0.6) + sk * 0.3 - wu * 0.16 + rv * 0.3 + dn * 0.6 + kn * 0.5 + ch * 0.34 - ov * 0.24;
      euler(lerp(lean * 0.4, 1.38, cr), this.yaw - mv * c1 * lerp(0.09, 0.2, run) * (1 - cr) + cr * 0.12 * s1, lerp(-hx * 1.6 + this.side * 0.4 * (1 - hu), 0.1 * s1, cr), W[0]);
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), place = (o, x, y, z) => o.set(x * cy + z * sy, y, -x * sy + z * cy);
      place(P[0], hx, hy, hz);
      // ---- spine, with flinch springs
      const kS = 130, cS = 13; this.vx += (-kS * this.fx - cS * this.vx) * dt; this.vz += (-kS * this.fz - cS * this.vz) * dt; this.vy += (-kS * this.fy - cS * this.vy) * dt; this.fx = clamp(this.fx + this.vx * dt, -0.9, 0.9); this.fz = clamp(this.fz + this.vz * dt, -0.8, 0.8); this.fy = clamp(this.fy + this.vy * dt, -0.9, 0.9);
      const br = Math.sin(t * lerp(1.6, 4, run)) * 0.018, up = 1 - cr, tw = mv * c1 * lerp(0.1, 0.26, run) * up, sx = (lean * 0.75 + (1 - hu) * 0.05 * wob(t * 0.7, 2) - limp * mv * 0.05 * bump) * up - cr * 0.42 + this.fx, sz = (this.side + 0.045 * wob(t * 0.6, 3)) * (1 - hu) + limp * mv * 0.09 * bump * (this.bad ? -1 : 1) + this.fz, syw = tw * 1.6 + this.fy + (kind === 1 ? 0.35 : kind === 2 ? -0.35 : 0) * (wu - sk) * 1;
      this.set(SP1, sx * 0.3, syw * 0.3, sz * 0.3); this.set(SP2, sx * 0.33, syw * 0.35, sz * 0.35); this.set(CHEST, sx * 0.37 + br, syw * 0.35, sz * 0.35);
      // ---- head looks at the target, hangs to one side, and jerks now and then
      if ((this.twT -= dt) < 0) { this.twT = hu > 0.5 ? rnd(1.1, 3.4) : rnd(1.5, 6); this.twitch = rnd(0.5, 1) * (Math.random() < 0.5 ? -1 : 1); }
      this.twitch = damp(this.twitch, 0, 11, dt); const T = this.twitch * (hu > 0.5 ? 0.3 : 0.42);
      const lw = lerp(0.9, 1, hu), hyaw = this.yaw + this.lookY * lw + 0.12 * (1 - hu) * wob(t * 0.8, 4) + T * 0.6, hp = lerp(-this.lookP, -0.12, cr) + (1 - hu) * (0.1 * (1 - run) + 0.06 * wob(t * 0.9, 5)) - wu * 0.25 + sk * 0.12 - rv * 0.35 + this.fx * 1.3 + mv * 0.03 * Math.cos(2 * TAU * ph);
      euler(hp, hyaw, (this.tilt * (0.75 + 0.35 * wob(t * 0.5, 6))) * (1 - hu * 0.75) + T + this.fz * 1.2 + rv * 0.3 * Math.sin(this.stateT * 60), q3);
      this.fk(NECK); W[NECK].slerpQuaternions(W[CHEST], q3, 0.45); this.fk(HEAD); W[HEAD].copy(q3);
      this.growl = Math.max(0, this.growl - dt); const talk = this.wCall * Math.max(0, Math.sin(t * 9) * 0.6 + Math.sin(t * 5.3) * 0.4) * 0.2; this.jaw = damp(this.jaw, (1 - hu) * (0.05 + 0.04 * wob(t, 7)) + (this.growl > 0 ? 0.3 : 0) * (1 - hu) + talk + 0.36 * Math.max(sk, wu) + rv * 0.5 + (this.ghost ? 0.5 * Math.max(rv, sk, wu) : 0) + this.maw * 0.75, 14, dt); this.set(JAW, this.jaw, 0, 0);
      // ---- arms
      const rch = this.reach = damp(this.reach, this.wantReach || 0, 3, dt), wv = this.wWave = damp(this.wWave, this.state === S_WAVE ? 1 : 0, 5, dt), call = this.wCall = damp(this.wCall, this.state === S_WAVE && this.calling ? 1 : 0, 6, dt);
      for (let s = 0; s < 2; s++) {
        const e = s ? -1 : 1, L = M.arm[s], len = L.l1 + L.l2, base = s ? this.reachR : this.reachL, r = clamp(Math.max(rch, base * 0.85), 0, 1) * (1 - hu) * (1 - run) * up, sw = (s ? c1 : -c1), rr = run * (1 - hu) * up, lame = !hu && s === this.bad && this.limp > 0.4 ? 1 : 0;
        // hanging
        let o = 0.17 + 0.05 * hu + 0.03 * wob(t * 0.9, 8 + s), u = -0.94 + 0.03 * Math.abs(sw), f = lerp(0.13, 0.05, hu) + sw * mv * lerp(0.07, 0.2, hu) * (1 - lame * 0.6), px = 0.35, py = -0.1, pz = -1, twist = lerp(0.25, 0.1, hu), wr = 0.12;
        const mix = (k, O, U, F, X, Y, Z, w2, wrist) => { if (k <= 0) return; o = lerp(o, O, k); u = lerp(u, U, k); f = lerp(f, F, k); px = lerp(px, X, k); py = lerp(py, Y, k); pz = lerp(pz, Z, k); twist = lerp(twist, w2, k); wr = lerp(wr, wrist, k); };
        mix(r, 0.02 + 0.09 * wob(t * 1.1, 10 + s), -0.04 + 0.24 * (base - 0.5) + 0.09 * wob(t * 1.3, 12 + s) + 0.03 * mv * c1 * e, 0.84 + 0.07 * wob(t * 0.9, 14 + s), 0.75, -1, -0.15, 0.55, 0.35);
        mix(rr, 0.12 + 0.1 * wob(t * 2.4, 16 + s), -0.12 + 0.16 * sw + 0.1 * wob(t * 3, 18 + s), 0.6 + 0.27 * sw, 0.8, -0.9, -0.3, 0.5, 0.25);
        mix(run * hu, 0.15, -0.5 + 0.2 * sw, 0.3 + 0.35 * sw, 0.3, -0.5, -1, 0.1, 0);
        if (s === 1) mix(wv, 0.3 - 0.24 * Math.sin(t * 7.2) , 0.78 + 0.05 * Math.cos(t * 14.4), 0.16, 1, -0.5, 0.1, -1.25, 0.95); else mix(call, -0.22, 0.2, 0.42, 0.8, -1, 0, 0.9, 0);
        const m = kind === 0 ? 1 : kind === 1 + s ? 1 : 0.35;
        mix(wu * m, 0.2, 0.42, 0.42, 0.9, 0.1, -0.5, 0.3, -0.5); mix(sk * m, -0.1 * m, this.state === S_DOOR ? 0.12 : -0.1, 0.97, 0.7, -1, 0, 0.7, 0.45); mix(rv, 0.55, -0.35, 0.45, 0.8, 0.2, -0.6, 0.4, 0.5);
        if (s === 1 && this.gun) { // one hand on the gun: it hangs, or is lifted in a few jerks
          const free = 1 - Math.max(wu, sk); mix(free, 0.13 + 0.02 * wob(t, 31), -0.70 + 0.03 * Math.abs(sw) * mv, 0.40 + 0.05 * sw * mv, 0.5, -0.4, -1, 0.05, 0);
          const A = this.wAim, j = 0.045 * (1 - A) + 0.016; mix(A * free, -0.10 + j * wob(t * 5, 32), -0.10 + 0.06 * this.kick + j * wob(t * 6.3, 33), 0.70 - 0.10 * this.kick, 0.9, -0.75, -0.25, 0.0, 0);
        } else if (this.gun) mix(this.wAim, 0.16, -0.46, 0.5 + 0.05 * wob(t * 2, 34), 0.8, -0.7, -0.2, 0.6, 0.3); // the other arm gropes along
        if (this.type === 'boss') { mix(ch, 0.3, -0.6, -0.4, 0.9, 0.1, -0.6, 0.2, 0); mix(kn, 0.16, -0.86, 0.42, 0.9, 0, -0.6, 0.3, 0.2); mix(ov, 0.1, 0.93, 0.12, 0.9, 0.2, 0.3, 0.3, -0.4); mix(dn, 0.04, -0.52, 0.8, 0.9, -0.1, -0.5, 0.5, 0.2); }
        if (wL > 0.01) { const cyc = Math.cos(TAU * (ph + (s ? 0.5 : 0))); mix(wL, 0.02, 0.48 + 0.3 * cyc, 0.5, 0.8, -0.7, -0.4, 0.2, -0.5); }
        const raise = clamp((u + 0.6) * 0.5, 0, 1) * 0.3; this.set(CLAV[s], 0, 0, e * raise * up); this.fk(UPARM[s]); const A = P[UPARM[s]];
        place(v5, o * e * len, u * len, f * len).add(A);
        if (cr > 0.01) { const cyc = Math.cos(TAU * (ph + (s ? 0.5 : 0))), lift = Math.max(0, -Math.sin(TAU * (ph + (s ? 0.5 : 0)))); place(v6, e * 0.1 * len, 0, (0.62 + 0.3 * cyc) * len).add(A); v6.y = 0.06 + 0.1 * lift * mv; v5.lerp(v6, cr); px = lerp(px, 1, cr); py = lerp(py, 0.6, cr); pz = lerp(pz, -0.2, cr); twist = lerp(twist, 0.4, cr); wr = lerp(wr, 0.1, cr); }
        place(v6, px * e, py, pz); this.ik(UPARM[s], FOARM[s], HAND[s], L, v5, v6);
        // pronation: half in the forearm, the rest in the wrist
        W[FOARM[s]].multiply(q1.setFromAxisAngle(M.foreDir[s], twist * e * 0.5)); W[HAND[s]].copy(W[FOARM[s]]).multiply(q1.setFromAxisAngle(M.foreDir[s], twist * e * 0.5));
        v4.crossVectors(M.foreDir[s], M.palm[s]); W[HAND[s]].multiply(q1.setFromAxisAngle(v4, wr * 0.8 + 0.12 * (1 - hu) * wob(t * 1.7, 20 + s)));
        this.fk(FING[s]); W[FING[s]].copy(W[HAND[s]]).multiply(q1.setFromAxisAngle(v4, (s ? 0.7 * wv : 0) - 0.25 * Math.max(r, wu) + 0.1 * wob(t * 2.1, 22 + s) * (s && this.gun ? 0 : 1) + (s && this.gun ? 1.15 : 0)));
      }
      // ---- legs
      const ground = this.lod === 0 && Math.abs(this.floor - world.heightAt(this.pos.x, this.pos.z)) < 0.05;
      for (let s = 0; s < 2; s++) {
        const e = s ? -1 : 1, L = M.leg[s], drag = s === this.bad ? limp : 0, p = frac(ph + s * 0.5 + drag * 0.05), st = lerp(0.62 + (s === this.bad ? -0.1 : 0.08) * limp, 0.36, run), amp = Math.min(Lc * st * 0.5, 0.46);
        let z, y = 0, pit = 0;
        if (p < st) { const u = p / st; z = amp * (1 - 2 * u); pit = -0.3 * (1 - smooth(u / 0.18)) * (1 - drag) * (1 - run) + smooth((u - 0.62) / 0.38) * lerp(0.42, 0.75, run) * (1 - 0.3 * drag); } else {
          const u = (p - st) / (1 - st); z = amp * (-1 + 2 * smooth(u)); y = Math.sin(PI * Math.pow(u, 0.75)) * lerp(lerp(0.075, 0.012, drag), 0.25, run); pit = lerp(lerp(0.42, 0.75, run), -0.3 * (1 - run), smooth(u * 1.05)) * (1 - drag) + drag * 0.42 * (1 - 0.6 * u);
        }
        const toe = (0.12 + 0.55 * drag) * e, x0 = M.J[THIGH[s]].x * lerp(0.92, 0.7, run) + e * (0.045 * drag + 0.02 * this.width), idle = (s === this.bad ? -0.09 : 0.05) * (1 - hu);
        z = lerp(idle, z, mv); y *= mv; pit *= mv; if (s === this.bad && sk > 0) z -= 0.12 * sk; else if (sk > 0) z += 0.16 * sk * (1 - mv);
        const lift = pit > 0 ? Math.sin(pit) * M.foot * 0.8 : -Math.sin(pit) * 0.05;
        place(v5, x0 + hx * 0.15, M.J[FOOT[s]].y + y + lift, z + M.J[FOOT[s]].z - 0.02 + run * 0.06);
        if (wL > 0.01) { place(v4, e * 0.12, 0.34 - 0.17 * Math.cos(TAU * (ph + (s ? 0.5 : 0))), 0.27); v5.lerp(v4, wL); pit *= 1 - wL; }
        if (ground && cr < 0.5 && wL < 0.5) v5.y += clamp((world.heightAt(this.pos.x + v5.x * sc, this.pos.z + v5.z * sc) - this.floor) / sc, -0.16, 0.2);
        place(v6, 0.16 * e + 0.25 * drag * e, 0, 1);
        if (cr > 0.01) { place(v4, e * (0.13 + 0.03 * s1 * e), 0.07, -0.79 + 0.03 * c1 * e); v5.lerp(v4, cr); v6.lerp(v4.set(0, -1, 0), cr); }
        this.fk(THIGH[s]); this.ik(THIGH[s], SHIN[s], FOOT[s], L, v5, v6); euler(lerp(pit, 2.15, cr), this.yaw + toe * (1 - cr * 0.6), 0, W[FOOT[s]]);
      }
      this.head.copy(P[HEAD]).multiplyScalar(sc).add(this.pos); this.head.y += 0.09;
      if (this.gun) this.holdGun(dt, Math.max(wu, sk));
      if (this.type === 'boss' && !this.kind) this.holdRock(); if (this.kind === 3) this.pacify(true);
      this.flush();
    }
    /** The gun sits in the right palm. It points down ahead while carried and at the target while aimed; the hand follows it. */
    holdGun(dt, melee) {
      const H = HAND[1], M = this.M, G = this.gun, sc = this.scale, t = now + this.seed, A = this.wAim;
      this.gunP.copy(M.handDir[1]).multiplyScalar(0.5).applyQuaternion(this.wq[H]).add(this.wp[H]).multiplyScalar(sc).add(this.pos);
      const yaw = this.yaw + 0.12 * wob(t * 0.8, 35), p = -0.95 + 0.12 * wob(t * 0.9, 36); v1.set(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p));
      if (melee > 0.01) v1.lerp(v2.subVectors(this.wp[H], this.wp[FOARM[1]]).normalize(), melee * 0.7).normalize();
      if (A > 0.001) {
        const y2 = this.yaw + clamp(wrap(Math.atan2(this.aimP.x - this.gunP.x, this.aimP.z - this.gunP.z) - this.yaw), -0.6, 0.6), j = 0.05 * (1 - A) + 0.018, d = Math.hypot(this.aimP.x - this.gunP.x, this.aimP.z - this.gunP.z);
        const pt = clamp(Math.atan2(this.aimP.y - 0.35 - this.gunP.y, Math.max(1, d)), -0.9, 0.9) + 0.22 * this.kick + j * wob(t * 6, 37), yw = y2 + j * wob(t * 5, 38); v2.set(Math.sin(yw) * Math.cos(pt), Math.sin(pt), Math.cos(yw) * Math.cos(pt)); v1.lerp(v2, A).normalize();
      }
      const roll = this.K ? 0 : lerp(-0.25, 0.28 + 0.06 * wob(t * 3, 39), A); bz.copy(v1).negate(); bx.set(0, 1, 0).cross(bz); if (bx.lengthSq() < 1e-4) bx.set(1, 0, 0); bx.normalize(); by.crossVectors(bz, bx);
      this.gunQ.setFromRotationMatrix(m4.makeBasis(bx, by, bz)).multiply(q1.setFromAxisAngle(v2.set(0, 0, 1), roll)); G.position.copy(this.gunP); G.quaternion.copy(this.gunQ);
    }
    /** The chunk of concrete it lifts before a throw. */
    holdRock() {
      const show = this.alive && this.state === S_THROW && this.stateT > 0.3 && this.stateT < THROW.at; if (!show && !this.rock) return;
      const m = this.rock ||= new THREE.Mesh(stoneGeo, stoneMat); if (!m.parent) { m.castShadow = true; scene.add(m); } m.visible = show; if (!show) return;
      m.position.addVectors(this.wp[HAND[0]], this.wp[HAND[1]]).multiplyScalar(0.5 * this.scale).add(this.pos); m.position.y += 0.25; m.rotation.set(this.seed, this.yaw, 0.4);
    }
    dropGun(dt) { // falls beside the body and lies flat
      const G = this.gun; if (!G) return; if (this.sink > 0) { G.position.y -= dt * 0.2; return; } if (this.gunDown) return;
      const f = world.heightAt(this.gunP.x, this.gunP.z), fl = Math.max(f, this.gunFloor) + 0.035; this.gunV.y -= 9.8 * dt; this.gunP.addScaledVector(this.gunV, dt);
      q1.setFromAxisAngle(v1.set(0, 1, 0), this.gunYaw).multiply(q2.setFromAxisAngle(v1.set(0, 0, 1), PI / 2)); this.gunQ.slerp(q1, 1 - Math.exp(-9 * dt));
      if (this.gunP.y <= fl) { this.gunP.y = fl; this.gunV.set(this.gunV.x * 0.8, 0, this.gunV.z * 0.8); if (this.gunQ.angleTo(q1) < 0.02 && this.gunV.lengthSq() < 0.01) this.gunDown = true; }
      G.position.copy(this.gunP); G.quaternion.copy(this.gunQ);
    }
    flush() { // bone matrices: T(p) R T(-rest)
      if (this.hat) this.placeHat();
      const m = this.skeleton.boneMatrices, J = this.M.J;
      for (let i = 0, o = 0; i < NB; i++, o += 16) {
        const q = this.wq[i], p = this.wp[i], j = J[i], x2 = q.x + q.x, y2 = q.y + q.y, z2 = q.z + q.z, xx = q.x * x2, xy = q.x * y2, xz = q.x * z2, yy = q.y * y2, yz = q.y * z2, zz = q.z * z2, wx = q.w * x2, wy = q.w * y2, wz = q.w * z2;
        const a = 1 - yy - zz, b = xy + wz, c = xz - wy, d = xy - wz, e = 1 - xx - zz, f = yz + wx, g = xz + wy, h = yz - wx, k = 1 - xx - yy;
        m[o] = a; m[o + 1] = b; m[o + 2] = c; m[o + 4] = d; m[o + 5] = e; m[o + 6] = f; m[o + 8] = g; m[o + 9] = h; m[o + 10] = k;
        m[o + 12] = p.x - a * j.x - d * j.y - g * j.z; m[o + 13] = p.y - b * j.x - e * j.y - h * j.z; m[o + 14] = p.z - c * j.x - f * j.y - k * j.z;
      }
      this.skeleton.dirty = true; const e = this.mesh.matrix.elements, s = this.scale; e[0] = e[5] = e[10] = s; e[12] = this.pos.x; e[13] = this.pos.y - this.sink; e[14] = this.pos.z; this.mesh.matrixWorldNeedsUpdate = true;
    }
    footfall() { if (this.ghost && this.state === S_ACT) return; if (this.type !== 'walker' || (stepOffset++ & 1)) hooks.onSound?.('step', this.pos, this); }
    say(kind) { if (this.ghost) { if (kind === 'groan') return; if (kind === 'attack') kind = 'hiss'; else if (kind === 'scream') kind = 'shriek'; } this.growl = kind === 'scream' || kind === 'shriek' ? 0.9 : kind === 'attack' ? 0.4 : 0.8; hooks.onSound?.(kind, this.head, this); }
    flinchBy(dir, part, k) {
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), f = dir ? dir.x * sy + dir.z * cy : -1, r = dir ? dir.x * cy - dir.z * sy : 0; k *= this.type === 'boss' ? 0.14 : this.type === 'brute' ? 0.4 : 1;
      this.vx += f * 6.5 * k * (part === 'head' ? 1.3 : 1); this.vz -= r * 6 * k; this.vy += rnd(-6, 6) * k; this.slow = Math.max(this.slow, (this.type === 'boss' ? 0 : this.type === 'brute' ? 0.12 : part === 'limb' ? 0.4 : 0.28) * Math.min(1, k)); this.flinchN = (this.flinchN + 1) & 3;
    }
    startAttack(state) { this.state = state; this.atk = 0; this.hit = false; this.atkN = (this.atkN + 1) & 7; this.say(this.type === 'boss' ? 'bossSwing' : 'attack'); }
    /** A move of the boss begins, on the host and on every client. */
    enter(st) { this.state = st; this.stateT = 0; this.atk = -1; this.done = false; this.rush = 0; this.said = 0; this.say(st === S_CALL ? 'bossRoar' : st === S_STAGGER ? 'bossHurt' : 'bossSwing'); hooks.onBoss?.(this, st === S_SLAM ? 'wind' : st === S_CHARGE ? 'charge' : st === S_THROW ? 'lift' : st === S_CALL ? 'call' : 'stagger'); }
    cues() {
      this.mesh.material.userData.fire.value = this.state >= S_SLAM && this.state !== S_STAGGER ? 1.5 + 0.7 * Math.sin(this.stateT * 22) : this.state === S_STAGGER ? 0.25 : 1;
      if (this.state === S_SLAM && !this.said && this.stateT >= SLAM.at) {
        this.said = 1; const x = this.pos.x + Math.sin(this.yaw) * 1.7, z = this.pos.z + Math.cos(this.yaw) * 1.7; v6.set(x, Math.max(this.floor, world.heightAt(x, z)), z); hooks.onSlam?.(this, v6);
        if (authority) { const r = this.ring ||= { x: 0, y: 0, z: 0, t: 0, hit: new Set() }; r.x = v6.x; r.y = v6.y; r.z = v6.z; r.t = now; r.on = true; r.hit.clear(); }
      }
      if (this.kind === 1 && this.state === S_THROW) this.spray(); 
      if (this.state === S_CHARGE && !this.said && this.stateT >= CHARGE.wind) { this.said = 1; this.say('bossRoar'); }
    }

    /** Everything that host and clients share: attack clock, sounds, looking around, level of detail, pose. */
    present(dt, players) {
      if (this.kind === 1) { this.foes = players; let b = null, bd = 1.2; for (const p of players) if (p.alive) { const a = Math.abs(wrap(Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z) - this.yaw)); if (a < bd) { bd = a; b = p; } } this.foe = b; }
      this.stateT += dt; this.slow = Math.max(0, this.slow - dt);
      if (this.atk >= 0) { this.atk += dt / this.atkDur; if (this.atk >= 1) { this.atk = -1; if (this.state === S_ATTACK || this.state === S_DOOR) this.state = S_CHASE; } }
      if (this.type === 'boss') this.cues(); else if (this.type === 'bomber') { const f = this.state === S_ATTACK && this.atk >= 0; this.mesh.material.userData.fire.value = 0.75 + 0.45 * Math.sin(now * 7); if (f) this.mesh.material.userData.fire.value = 2.6 + 2.2 * Math.sin(now * 38); }
      if (this.gun) {
        const aim = this.state === S_AIM || (this.type === 'boss' && this.state === S_THROW); this.kick *= Math.exp(-9 * dt); if (!aim) this.glint = false; else if (!this.glint && this.stateT > 0.5) { this.glint = true; hooks.onGlint?.(this); }
        this.wAim = clamp(this.wAim + (aim ? 1.9 : -2.4) * dt, 0, 1); // about half a second to lift it
        if (aim && !authority && this.kind !== 1) { let b = null, bd = 0.7; for (const p of players) if (p.alive) { const a = Math.abs(wrap(Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z) - this.yaw)); if (a < bd) { bd = a; b = p; } } if (b) this.aimP.lerp(b.pos, 1 - Math.exp(-7 * dt)); }
      }
      this.human = damp(this.human, (this.state === S_ACT || this.state === S_WAVE) && !this.ghost ? 1 : 0, this.state === S_REVEAL ? 9 : 5, dt); if (this.human < 0.01) this.human = 0;
      let near = null, nd = 1e9; if (this.target && this.target.alive) near = this.target; else for (const p of players) if (p.alive) { const d = (p.pos.x - this.pos.x) ** 2 + (p.pos.z - this.pos.z) ** 2; if (d < nd) { nd = d; near = p; } }
      let ly = 0, lp = 0;
      if (near) { const dx = near.pos.x - this.pos.x, dz = near.pos.z - this.pos.z, d = Math.hypot(dx, dz); nd = d; if (d < 30 || this.human) { ly = clamp(wrap(Math.atan2(dx, dz) - this.yaw), -1.1, 1.1); lp = clamp(Math.atan2(near.pos.y - this.head.y, Math.max(0.6, d)), -0.7, 0.6); } } else nd = 99;
      this.lookY = damp(this.lookY, ly, 5, dt); this.lookP = damp(this.lookP, lp, 5, dt); this.wantReach = this.ghost && this.state === S_ACT ? 0 : this.climbT >= 0 ? 1 : this.state === S_DOOR ? 0.8 : nd < 7 ? 1 : nd < 12 ? 0.55 : 0;
      if (this.ghost && this.state === S_ACT) { if (this.speed < 0.1 && Math.random() < dt * 2.2) this.twitch = rnd(0.7, 1.5) * (Math.random() < 0.5 ? -1 : 1); } else if (this.state === S_WAVE || this.state === S_ACT) {
        if ((this.helpT -= dt) < 0) { this.helpT = rnd(3.6, 5.5); this.calling = true; hooks.onSound?.('help', this.head, this); } if (this.helpT < 2.4) this.calling = false;
      } else if ((this.groanT -= dt) < 0 && this.state !== S_AIM && this.state < S_SLAM) { this.groanT = this.type === 'runner' ? rnd(2.5, 6) : rnd(4, 11); this.say(this.type === 'boss' ? 'bossGroan' : 'groan'); }
      const L = lodEye ? Math.hypot(lodEye.x - this.pos.x, lodEye.z - this.pos.z) : 0;
      this.setLod(L > LOD_D + (this.lod ? -1 : 1) ? 1 : 0); this.mesh.castShadow = L < (tier === 'high' ? 45 : 28);
      this.skip += dt; if (L > 38 && ((this.id + tick) & 1)) return; // far away: half rate
      this.animate(Math.min(this.skip, 0.1)); this.skip = 0;
    }

    // -------------------------------------------------------------- AI (host only)
    raiseGun() { this.state = S_AIM; this.stateT = 0; this.shots = 1 + ((Math.random() * 3) | 0); this.nextShot = RAISE; this.aimP.copy(this.target.pos); this.say('aim'); }
    lower(wait) { if (this.state !== S_AIM) return; this.state = S_CHASE; this.stateT = 0; this.shots = 0; this.cool = wait; this.sideT = 0; }
    /** One poor shot. The aim trails behind somebody who keeps moving, so running sideways is a good answer. */
    fire(T, dist, diff) {
      const P = this.pos, a = v5.copy(P).setY(P.y + 1.38), lag = Math.hypot(this.aimP.x - T.pos.x, this.aimP.z - T.pos.z), low = T.pos.y - (T.feet ?? T.pos.y - 1.6 * grow.s) < 1.4 * grow.s ? 0.8 : 1;
      const chance = lerp(0.32, 0.17, clamp((dist - 6) / 18, 0, 1)) * (0.9 + 0.3 * diff) * clamp(1 - lag / 1.5, 0.2, 1) * low, on = Math.random() < chance;
      const dx = this.aimP.x - P.x, dz = this.aimP.z - P.z, l = Math.hypot(dx, dz) || 1, end = v6;
      if (on) end.set(T.pos.x, T.pos.y - 0.4, T.pos.z); else { const o = rnd(0.42, 0.75 + dist * 0.045) * (Math.random() < 0.5 ? -1 : 1); end.set(this.aimP.x + (dz / l) * o, this.aimP.y + rnd(-0.55, 0.6), this.aimP.z - (dx / l) * o); }
      const d = v4.subVectors(end, a), n = d.length() || 1; d.divideScalar(n); const max = on ? n : 70, w = world.raycast(a, d, max, shotHit); let hit = on;
      if (w && w.distance < max - 0.05) { hit = false; end.copy(w.point); } else end.copy(a).addScaledVector(d, max);
      this.kick = 1; this.shots--; hooks.onShot?.(this, end, hit ? T.id : null, Math.round(rnd(this.T.shot[0], this.T.shot[1])));
    }
    /** Keeps a distance, lifts the gun when it sees somebody, and shuffles about between the shots. Returns the wanted speed, or -1 for the usual walk. */
    gunner(dt, dist, players, diff) {
      const T = this.target, P = this.pos;
      if (this.state === S_AIM) {
        const k = 1 - Math.exp(-6 * dt); this.aimP.lerp(T.pos, k); this.hold = true;
        if (dist < 2.6) { this.lower(0.3); return -1; }
        if (this.shots <= 0) { if (this.stateT > this.nextShot) this.lower(rnd(2.6, 4.6) - 0.9 * diff); } else if (this.stateT >= this.nextShot) {
          const off = Math.abs(wrap(Math.atan2(this.aimP.x - P.x, this.aimP.z - P.z) - this.yaw));
          if (off < 0.35) { this.fire(T, dist, diff); this.nextShot = this.stateT + rnd(0.42, 0.7); } else if (this.stateT > this.nextShot + 1.5) this.lower(0.8);
        } else if (!this.los && this.stateT < 0.5) this.lower(0.5);
        return 0;
      }
      if (this.atk >= 0 || !this.los || dist > 24 || dist < 4.5) return -1;
      if (this.cool <= 0) { let n = 0; for (const z of list) if (z.alive && z.state === S_AIM) n++; if (n < maxAimers) { this.raiseGun(); this.hold = true; return 0; } this.cool = rnd(0.3, 0.8); }
      if (dist > this.range) return -1;
      if ((this.sideT -= dt) <= 0) { // pick a few steps to the side
        this.sideT = rnd(1, 2.2); const dx = (T.pos.x - P.x) / dist, dz = (T.pos.z - P.z) / dist, f = dist < 8 ? -0.7 : 0.3; if (Math.random() < 0.35) this.sideD *= -1; this.sideOk = false;
        for (let i = 0; i < 2 && !this.sideOk; i++) { const x = P.x + dz * this.sideD * 1.8 + dx * f * 1.6, z = P.z - dx * this.sideD * 1.8 + dz * f * 1.6; if (nav.clear(P.x, P.z, x, z)) { this.sideOk = true; this.sideX = x; this.sideZ = z; } else this.sideD *= -1; }
      }
      this.hold = true; return this.sideOk && Math.hypot(this.sideX - P.x, this.sideZ - P.z) > 0.25 ? this.pace * 0.75 : 0;
    }
    /** The silent one creeps up while nobody looks. Whoever turns round sees it standing there, dead still. */
    stalk(dt, players, dist) {
      this.actT += dt; let seen = false;
      for (const p of players) { if (!p.alive) continue; const dx = this.pos.x - p.pos.x, dz = this.pos.z - p.pos.z, d = Math.hypot(dx, dz); if (d < 75 && Math.abs(wrap(Math.atan2(-dx, -dz) - (p.yaw || 0))) < (this.watched ? 0.95 : 0.8) && eyeLos(p.pos, this.head)) seen = true; }
      if (seen && !this.watched) this.vel.set(0, 0, 0); this.watched = seen; this.watch = Math.max(0, this.watch + (seen ? dt : -dt * 0.35));
      if (seen) { this.hold = true; this.speed = 0; if (this.watch > 5.5 || (dist < 6.5 && this.watch > 0.45)) this.reveal(); return 0; }
      if (dist < this.T.reach + 0.5 && this.los && this.cool <= 0) { this.state = S_CHASE; this.stateT = 0; } else if (this.actT > 50) this.reveal();
      return dist > 16 ? 6.8 : dist > 5 ? 3.4 : 5.2;
    }
    choose(players) {
      let best = null, bs = 1e9; const k = nav.nodeAt(this.pos.x, this.pos.y, this.pos.z, 6);
      for (const p of players) {
        if (!p.alive) continue; const d = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z), f = nav.flow(p.id, k); let s = f && k >= 0 && f.dist[k] < 1e8 ? f.dist[k] * 0.1 : d * 1.6;
        if (p.safe) s = s * 1.25 + 6; if (this.target && p.id === this.target.id) s *= 0.8; if (s < bs) { bs = s; best = p; }
      }
      this.target = best; this.pathDist = bs;
    }
    steer() {
      const T = this.target, tx = T.pos.x, tz = T.pos.z, x = this.pos.x, z = this.pos.z; this.doorIx = 0; this.rise = 0; this.lad = null; this.barred = false; const boss = this.type === 'boss', foot = T.feet ?? T.pos.y - 1.6 * grow.s, up0 = foot - this.pos.y;
      let k = nav.nodeAt(x, this.pos.y, z, 8); const f = (boss && nav.wideFlow(T.id, k)) || nav.flow(T.id, k); const flat = k < nav.n && !(f && f.want >= nav.n);
      if (T.climb && !boss && this.type !== 'shooter' && up0 > 1.2) { // after somebody on a ladder
        let L = null, bd = 1.6; for (const l of world.ladders || []) { const d = Math.hypot(l.x + l.nx * 0.4 - tx, l.z + l.nz * 0.4 - tz); if (d < bd && foot > l.y0 - 1 && foot < l.y1 + 0.5) { bd = d; L = l; } }
        if (L && Math.abs(this.pos.y - L.bottom.y) < 1 && Math.hypot(L.bottom.x - x, L.bottom.z - z) < 7 && nav.clear(x, z, L.bottom.x, L.bottom.z)) { this.lad = { L, up: true }; this.way.set(L.bottom.x, 0, L.bottom.z); return; }
      }
      // somebody up high who cannot be reached this way: spread out below instead of standing in one spot; guns step back for a view
      if (up0 > 3 && (this.type === 'shooter' || boss || (f && f.want < nav.n)) && this.dist < 26) {
        const a = this.h(20) * TAU + now * 0.05 * (this.h(21) < 0.5 ? -1 : 1), r = this.type === 'shooter' ? 9 + 6 * this.h(22) : boss ? 13 : 2.2 + 5 * this.h(22), gx = tx + Math.cos(a) * r, gz = tz + Math.sin(a) * r;
        if (nav.clear(x, z, gx, gz)) { this.way.set(gx, 0, gz); return; } if (boss || this.dist < r + 2) { this.barred = true; this.way.set(x, 0, z); return; }
      }
      if (flat && this.detour <= 0 && this.dist < 18 && nav.clear(x, z, tx, tz, boss)) {
        this.way.set(tx, 0, tz); const o = this.flank * Math.min(1, this.diff * 1.5) * Math.min(5, (this.dist - 4) * 0.45); // come from different sides
        if (!boss && !this.crawl && this.dist > 5.5 && Math.abs(o) > 0.5) { const gx = tx - ((tz - z) / this.dist) * o, gz = tz + ((tx - x) / this.dist) * o; if (nav.clear(x, z, gx, gz) && nav.clear(gx, gz, tx, tz)) this.way.set(gx, 0, gz); }
        return;
      }
      if (!f || k < 0) { this.way.set(tx, 0, tz); return; }
      const D = f.dist, w = nav.w; let wx = nav.cx(k), wz = nav.cz(k), n = 0; const max = this.detour > 0 ? 3 : 16; let raised = k >= nav.n;
      for (; n < max; n++) {
        let b = -1, bd = D[k]; const l = nav.links.get(k); if (l) for (let i = 0; i < l.length; i += 3) if (l[i + 1] && nav.free[l[i]] && D[l[i]] < bd && D[l[i]] + l[i + 1] <= D[k] + 1) { bd = D[l[i]]; b = l[i]; }
        const rg = b >= 0 && l && nav.rungs.get(k)?.find((q) => q.to === b); if (rg && (b >= nav.n || bd + 45 <= D[k])) { if (boss) this.barred = true; else if (n <= 4) { const v = rg.up ? rg.L.bottom : rg.L.top; this.lad = rg; wx = v.x; wz = v.z; } break; }
        if (b >= nav.n) { if (boss && nav.Y[b] - nav.Y[k] > 0.5) { this.barred = true; break; } raised = true; } if (k < nav.n && !(b >= 0 && bd + 45 <= D[k])) for (let e = 0; e < 8; e++) { const m = k + nav.off[e]; if (!nav.free[m] || D[m] >= bd) continue; if (e > 3 && (!nav.free[k + (e === 4 || e === 6 ? 1 : -1)] || !nav.free[k + (e < 6 ? w : -w)])) continue; bd = D[m]; b = m; }
        if (b < 0) break; const q = nav.door[b];
        if (raised) { // stairs, crates, ledges: node by node
          const up = nav.Y[b] - nav.Y[k]; if (n > 0 && (n > 1 || Math.abs(up) > 0.39)) break;
          const px = nav.cx(k), pz = nav.cz(k); wx = nav.cx(b); wz = nav.cz(b); k = b; if (up > 0.39) { this.rise = nav.Y[b]; n++; break; } if (up < -0.5) { wx += (wx - px) * 0.9; wz += (wz - pz) * 0.9; n = 99; break; } continue; // over the edge: do not turn back halfway
        }
        if (q && nav.closed[q]) { // a closed door is in the way
          const d = doors()[q - 1], sd = Math.sign((x - d.pos.x) * d.normal.x + (z - d.pos.z) * d.normal.z) || 1, lx = -d.normal.z, lz = d.normal.x, side = clamp((x - d.pos.x) * lx + (z - d.pos.z) * lz, -0.55, 0.55);
          if (n < 5) { wx = d.pos.x + d.normal.x * sd * 0.72 + lx * side; wz = d.pos.z + d.normal.z * sd * 0.72 + lz * side; this.doorIx = q; } break;
        }
        if (boss && q) { this.barred = true; if (n < 9) { const d = doors()[q - 1], sd = Math.sign((x - d.pos.x) * d.normal.x + (z - d.pos.z) * d.normal.z) || 1; wx = d.pos.x + d.normal.x * sd * 1.9; wz = d.pos.z + d.normal.z * sd * 1.9; } break; } // too big for a doorway: it waits outside and throws
        const cx = nav.cx(b), cz = nav.cz(b); if (n > 0 && !nav.clear(x, z, cx, cz)) break; wx = cx; wz = cz; k = b;
      }
      if (!this.doorIx && !this.rise && !this.lad && !this.barred && D[k] === 0 && (n === 0 || raised)) { wx = tx; wz = tz; }
      this.way.set(wx, 0, wz);
    }
    ai(dt, players, diff) {
      const P = this.pos; if ((this.retarget -= dt) <= 0) { this.retarget = rnd(0.5, 0.9); this.choose(players); }
      if (this.target && !this.target.alive) { this.target = null; this.retarget = 0; }
      const T = this.target; let want = 0, wx = 0, wz = 0, face = null, own = -1; this.cool -= dt; this.detour -= dt; this.hold = false; this.diff = diff; if (this.type === 'boss') { this.shock(players); const r = dt * (this.hp < this.maxHp * 0.33 ? 1.55 : this.hp < this.maxHp * 0.66 ? 1.25 : 1) * (0.9 + 0.2 * diff); if (this.kind === 1 && this.state === S_THROW && this.stateT > SPRAY.at - 0.2) this.sweep(dt); this.cdSlam -= r; this.cdRush -= r; this.cdThrow -= r; this.cdCall -= r; }
      if (this.on) { this.rung(dt, T, diff); return; }
      if (this.grip && now > this.grip.until) this.grip = null; if (this.grip) { this.hold = true; this.rush = 0; if (this.state === S_ACT) this.reveal(); if ((this.grip.jerk -= dt) < 0) { this.grip.jerk = rnd(0.7, 1.6); this.flinchBy(null, 'limb', 0.55); } }
      if (T) {
        const dx = T.pos.x - P.x, dz = T.pos.z - P.z, dist = this.dist = Math.hypot(dx, dz), dy = (T.feet ?? T.pos.y - 1.6 * grow.s) - P.y;
        if ((this.losT -= dt) <= 0) { this.losT = this.dist < 4 ? 0.12 : 0.35; this.los = dist < 50 && eyeLos(v1.copy(P).setY(P.y + (this.crawl ? 0.5 : this.type === 'boss' ? 2.35 : 1.45)), T.pos); }
        if ((this.think -= dt) <= 0) { this.think = rnd(0.1, 0.18); this.steer(); }
        if (this.ghost && this.state === S_ACT) { want = this.stalk(dt, players, dist); if (!want) face = T.pos; } else if (this.state === S_ACT || this.state === S_WAVE) {
          this.actT += dt; if ((dist < this.revealAt && this.los) || dist < 6 || this.actT > 45) this.reveal();
          else if (this.state === S_WAVE) { face = T.pos; if (this.stateT > this.phase) { this.state = S_ACT; this.stateT = 0; this.phase = rnd(1.8, 3.6); } } else if (this.los && dist < 42 && this.stateT > (this.phase || 0.1)) { this.state = S_WAVE; this.stateT = 0; this.phase = rnd(2.6, 5); this.helpT = Math.min(this.helpT, 0.3); } else want = this.los ? 1.05 * (0.55 + 0.45 * Math.sin(now * 1.9 + this.seed)) : 1.5;
        } else if (this.state === S_REVEAL) { face = T.pos; if (this.stateT > 0.62) { this.state = S_CHASE; this.stateT = 0; } } else if (this.state >= S_SLAM) face = this.act(dt, players, dist, dy); else {
          const reach = (this.crawl ? 1.15 : this.T.reach) + (T.ride ? 0.9 : 0), busy = this.atk >= 0; want = this.crawl ? 0.75 : this.pace * (1 + (this.type === 'walker' ? 0.35 : 0.1) * diff);
          if (this.type === 'boss') { if (this.hp < this.maxHp * 0.33) want *= 1.2; if (this.barred || dist < 2) this.hold = true; if (this.barred && Math.hypot(this.way.x - P.x, this.way.z - P.z) < 0.4) want = 0; if (!busy && this.decide(dt, dist, dy)) { want = 0; face = T.pos; } }
          else if (this.type !== 'runner' && this.type !== 'deceiver' && !this.crawl) want *= 1 + (this.los ? 0.4 : 0.95) * clamp((dist - 15) / 14, 0, 1); // nobody waits a minute for a walker
          if (this.gun && !this.K) { own = this.gunner(dt, dist, players, diff); if (own >= 0) { want = own; if (own === 0) face = T.pos; } }
          if (this.type === 'walker' && dist < 5 && this.los && !this.crawl) want *= 1.35; // last metres
          const door = this.doorIx ? doors()[this.doorIx - 1] : null;
          if (own >= 0) { /* busy with the gun */ } else if (door && nav.closed[this.doorIx]) {
            const n = Math.abs((P.x - door.pos.x) * door.normal.x + (P.z - door.pos.z) * door.normal.z), l = Math.abs((P.z - door.pos.z) * door.normal.x - (P.x - door.pos.x) * door.normal.z);
            if (n < 1.25 && l < 1.05) { want = n > 0.95 ? 0.5 : 0; face = door.pos; if (!busy && this.cool <= 0) { this.startAttack(S_DOOR); this.cool = this.atkDur + rnd(0.05, 0.5); } }
          } else if (dist < reach + 0.15 && this.los && Math.abs(dy) < 1.9) { face = T.pos; if (dist < reach * 0.72) want = 0; if (!busy && this.cool <= 0) { this.startAttack(S_ATTACK); this.cool = this.atkDur + rnd(0.1, 0.45) + (this.type === 'boss' ? 0.5 : 0); } } else if (!busy && this.type === 'runner' && dist < 3 && dist > 2 && this.los && this.cool <= 0) { this.startAttack(S_ATTACK); this.cool = this.atkDur + rnd(0.2, 0.5); }
          if (busy) {
            if (this.state === S_DOOR) want = 0; else if (this.type !== 'runner' && this.type !== 'deceiver' && !this.ghost) want *= 0.55;  if (dist < reach * 0.62) want = 0;
            if (!this.hit && this.atk > 0.4) {
              this.hit = true; if (this.type === 'bomber' && this.state === S_ATTACK) { this.blown = true; kill(this, null, 'body'); hooks.onKill?.(this, false, null); return; }
              if (this.state === S_DOOR) { if (door && nav.closed[this.doorIx]) hooks.onDoorHit?.(this, door.id, Math.round(this.T.door * (0.85 + 0.4 * diff))); } else {
                const f = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / (dist || 1);
                if (dist < reach + 0.2 && f > 0.35 && Math.abs(dy) < 2 && eyeLos(v1.copy(P).setY(P.y + (this.crawl ? 0.5 : 1.45)), T.pos)) hooks.onAttack?.(this, T.id, Math.round(this.T.dmg * (0.85 + 0.45 * diff)));
              }
            }
          }
          if (this.wCrawl > 0.05 && this.wCrawl < 0.9) want = 0;
        }
        if (this.slow > 0) want *= 0.25;
        wx = this.way.x - P.x; wz = this.way.z - P.z; if (own > 0) { wx = this.sideX - P.x; wz = this.sideZ - P.z; } const wl = Math.hypot(wx, wz); if (wl > 0.05) { wx /= wl; wz /= wl; } else { wx = wz = 0; if (!face) want = 0; }
        if (this.detour > 0 && this.state === S_CHASE && own < 0) { const s = this.bad ? 0.7 : -0.7, ox = wx; wx = wx + wz * s; wz = wz - ox * s; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l; }
      } else { this.dist = 99; this.lower(1); if (this.state >= S_SLAM) { this.state = S_CHASE; this.rush = 0; } }
      if (this.climbT >= 0) { this.climb(dt); return; }
      if (this.grip) want = 0;
      if (T && !this.grip && this.state === S_CHASE && this.atk < 0 && this.wCrawl < 0.9 && own < 0) {
        const l = Math.hypot(this.way.x - P.x, this.way.z - P.z);
        if (this.lad) { // one at a time on a ladder, the others wait a little further back
          let busy = false; for (const o of list) if (o !== this && o.alive && o.on && o.on.L === this.lad.L) busy = true;
          if (busy) { if (l < 1.2 + 2.2 * this.h(22)) { want = 0; this.hold = true; } } else if (l < 0.7 && !this.fallV && Math.abs(P.y - (this.lad.up ? this.lad.L.bottom.y : this.lad.L.y1)) < 0.8) { this.mount(this.lad.L, this.lad.up); return; }
        }
        if (this.rise > P.y + 0.3 && l < 0.85) { this.startClimb(this.way.x, this.rise, this.way.z); return; }
        // the target stands on something the grid does not know: scramble up right below it
        const h = (T.feet ?? T.pos.y - 1.6 * grow.s) - P.y; if (this.dist < 1.9 && h > 1.1 && h < 3.2 && !T.climb && this.type !== 'boss') { if ((this.below += dt) > 2.2) { const q = 0.55 / (this.dist || 1); this.startClimb(T.pos.x + (P.x - T.pos.x) * Math.min(1, q), P.y + h, T.pos.z + (P.z - T.pos.z) * Math.min(1, q)); return; } } else this.below = 0;
      }
      // body turns towards the way it goes; it can only walk where it (almost) looks
      if (want > 0.05 || face) { const ty = face && want < 0.6 ? Math.atan2(face.x - P.x, face.z - P.z) : Math.atan2(wx, wz), d = wrap(ty - this.yaw), r = (this.type === 'walker' ? 2.6 : this.type === 'brute' || this.type === 'boss' ? 2.4 : this.type === 'shooter' ? 4 : 7) * dt; this.yaw = wrap(this.yaw + clamp(d * (1 - Math.exp(-6 * dt)), -r, r)); want *= clamp(Math.cos(d) * 1.2, 0.12, 1); }
      // staggering makes the walk uneven
      if (this.limp > 0.3 && !this.crawl && this.state === S_CHASE) want *= 0.82 + 0.36 * Math.max(0, Math.cos(TAU * (this.ph + this.bad * 0.5 + 0.2)));
      let mx = wx * want, mz = wz * want; if (this.rush > 0) { mx = Math.sin(this.yaw) * this.rush; mz = Math.cos(this.yaw) * this.rush; }
      for (const o of list) { // keep some distance
        if (o === this || !o.alive) continue; const dx = P.x - o.pos.x, dz = P.z - o.pos.z, R = 0.34 * (this.girth + o.girth) + 0.08, d2 = dx * dx + dz * dz; if (d2 > R * R) continue;
        const d = Math.sqrt(d2) || 0.01, k = (1 - d / R) * (this.type === 'boss' ? 0.4 : 3.2); mx += (dx / d) * k + (dz / d) * k * 0.3; mz += (dz / d) * k - (dx / d) * k * 0.3;
      }
      for (const p of players) { if (!p.alive) continue; const dx = P.x - p.pos.x, dz = P.z - p.pos.z, d = Math.hypot(dx, dz) || 0.01, R = 0.62 * this.girth; if (d < R && !this.rush && Math.abs(p.pos.y - 1.6 * grow.s - P.y) < 1.5) { mx += (dx / d) * (R - d) * 9; mz += (dz / d) * (R - d) * 9; } }
      if (this.grip) { mx = (this.grip.x - P.x) * 9; mz = (this.grip.z - P.z) * 9; }
      const ac = this.type === 'walker' ? 6 : 9; this.vel.x = damp(this.vel.x, mx, ac, dt); this.vel.z = damp(this.vel.z, mz, ac, dt);
      const ox = P.x, oz = P.z, oy = P.y; P.x += this.vel.x * dt; P.z += this.vel.z * dt; const c = world.collide(P, this.type === 'boss' ? 0.42 : 0.33 * (this.width > 1 ? 1.12 : 1), 1.7); let fy = c.floorY; if (!Number.isFinite(fy)) fy = world.heightAt(P.x, P.z); this.floor = fy;
      if (oy - fy > 0.45) { this.fallV += 15 * dt; P.y = Math.max(fy, oy - this.fallV * dt); } else { if (this.fallV > 0 && this.fallFrom - fy > 2.5) { const h = this.fallFrom - fy; this.fallFrom = -1e9; damage(this, (h - 1.5) * 16, { part: 'limb', by: this.fallBy }); if (!this.alive) return; this.slow = 1; } this.fallV = 0; P.y = damp(oy, fy, 14, dt); }
      const rx = (P.x - ox) / dt, rz = (P.z - oz) / dt, rs = Math.hypot(rx, rz); if (rs < Math.hypot(this.vel.x, this.vel.z) * 0.98) { this.vel.x = lerp(this.vel.x, rx, 0.4); this.vel.z = lerp(this.vel.z, rz, 0.4); }
      this.speed = damp(this.speed, Math.max(0, Math.min(rs, rx * Math.sin(this.yaw) + rz * Math.cos(this.yaw) + 0.1)), 10, dt); if (this.speed < 0.02) this.speed = 0;
      // not getting anywhere?
      const moving = T && (this.state === S_CHASE || this.state === S_ACT) && this.dist > 2 && !this.doorIx && !this.hold;
      if (!moving || Math.hypot(P.x - this.ax, P.z - this.az) > (this.crawl ? 0.35 : 0.6)) { if (moving && this.stuck < 0.8) this.fails = Math.max(0, this.fails - dt * 2); this.ax = P.x; this.az = P.z; this.stuck = 0; } else if ((this.stuck += dt) > 1.8) {
        this.stuck = 0; this.fails++; this.detour = rnd(0.6, 1.3); this.bad ^= 1; if (this.fails > 3) { this.fails = 0; this.unstick(players); }
      }
      if (this.crawl === 0 && P.y < world.heightAt(P.x, P.z) - 1) P.y = world.heightAt(P.x, P.z);
    }
    // ---- ladders
    mount(L, up) { this.on = { L, up }; this.edge = 0; this.state = S_LADDER; this.stateT = 0; this.atk = -1; this.ladHurt = 0; this.stuck = 0; this.vel.set(0, 0, 0); }
    rung(dt, T, diff) {
      const { L, up } = this.on, P = this.pos, hx = L.x + L.nx * 0.44, hz = L.z + L.nz * 0.44, v = this.type === 'runner' || this.type === 'deceiver' ? 1.9 : this.type === 'brute' ? 0.8 : 1.05 + 0.3 * diff, k = 1 - Math.exp(-7 * dt);
      P.x += (hx - P.x) * k; P.z += (hz - P.z) * k; this.yaw = wrap(this.yaw + wrap(Math.atan2(-L.nx, -L.nz) - this.yaw) * (1 - Math.exp(-9 * dt))); this.vel.set(0, 0, 0); this.floor = P.y;
      let go = Math.hypot(P.x - hx, P.z - hz) < 0.3 && !(this.slow > 0) ? v : 0;
      if (T && T.alive) { const d = Math.hypot(T.pos.x - P.x, T.pos.z - P.z), h = footOf(T) - P.y; if (up && d < 1.25 && h > -0.8 && h < 2) { if (T.climb) go = h > 1.5 ? go * 0.6 : 0; else if (h < 1.1 && (this.edge += dt) < 2) go = 0; if (this.cool <= 0) { this.cool = this.T.atk + 0.5; this.say('attack'); hooks.onAttack?.(this, T.id, Math.round(this.T.dmg * (0.7 + 0.3 * diff))); } } }
      this.speed = go; P.y += (up ? 1 : -1) * go * dt; if (this.stateT > 40) this.on.up = false;
      if (up && P.y >= L.y1 - 0.25) { this.on = null; this.state = S_CHASE; this.stateT = 0; 
        let x = L.top.x, z = L.top.z; if (T && T.alive && Math.hypot(T.pos.x - x, T.pos.z - z) < 0.75) for (const [a, b] of [[-L.nx, -L.nz], [L.nz, -L.nx], [-L.nz, L.nx]]) { v4.set(T.pos.x + a * 0.8, L.y1 + 0.02, T.pos.z + b * 0.8); const f = world.collide(v4, 0.3, 1.7).floorY; if (Math.abs(f - L.y1) < 0.2 && Math.hypot(v4.x - T.pos.x, v4.z - T.pos.z) > 0.6) { x = v4.x; z = v4.z; break; } } // somebody stands in the opening: over the edge beside them
        this.startClimb(x, L.y1, z); this.climbDur = 0.7; } else if (!up && P.y <= L.y0 + 0.08) this.off();
    }
    off() { this.on = null; this.state = S_CHASE; this.stateT = 0; this.think = 0; this.speed = 0; this.ax = this.pos.x; this.az = this.pos.z; this.stuck = 0; this.fallV = 0; }
    /** Shot off: it lets go and drops. */
    letGo(by) { const L = this.on.L; this.off(); this.fallFrom = this.pos.y; this.fallBy = by; this.pos.x += L.nx * 0.3; this.pos.z += L.nz * 0.3; this.vel.set(L.nx * 1.6, 0, L.nz * 1.6); this.say('groan'); }

    // ---- the boss
    /** Picks the next move. Every one of them is announced for about a second. */
    decide(dt, dist, dy) {
      const T = this.target;
      if (this.cool > 0) return false; const go = (st) => { this.enter(st); return true; }; if (this.grip) return false;
      const k = this.kind; if (this.cdCall <= 0 && dist < 45) { this.cdCall = k === 3 ? rnd(13, 17) : rnd(24, 30); return go(S_CALL); }
      if (this.los && dist < 5.5 && Math.abs(dy) < 1.3 && this.cdSlam <= 0) { this.cdSlam = rnd(4.5, 7); return go(S_SLAM); }
      if (k === 1) { if (this.cdThrow <= 0 && dist < 40 && this.los) { this.cdThrow = rnd(6.5, 8.5); this.aimAt(T); return go(S_THROW); } return false; }
      if (k > 1) { if (this.cdThrow <= 0 && dist < 48 && dist > 5 && this.los) { this.cdThrow = k === 3 ? rnd(5, 6.5) : rnd(5.5, 7.5); this.salvo = 1 + (this.phase > 0) + (this.phase > 1); this.aimAt(T); return go(S_THROW); } return false; }
      if (this.cdThrow <= 0 && dist < 42 && dist > (this.barred ? 2.5 : 4) && (dy > 1.5 || dist > 10 || this.barred) && (this.los || (dy > 1.5 && this.sky(T.pos)))) { this.cdThrow = this.barred || dy > 1.5 ? rnd(4, 5.5) : rnd(6, 9); return go(S_THROW); }
      if (this.cdRush <= 0 && this.los && dist > 6 && dist < 17 && Math.abs(dy) < 1.2 && nav.clear(this.pos.x, this.pos.z, T.pos.x, T.pos.z, true)) { this.cdRush = rnd(8, 12); return go(S_CHARGE); }
      return false;
    }
    aimAt(T) { this.aimP.copy(T.pos); }
    /** The minigun: the boss turns slowly after its target, so keep running or get behind something. Host only. */
    sweep(dt) { const T = this.target; if (!T || this.stateT > SPRAY.stop) return; const d = wrap(Math.atan2(T.pos.x - this.pos.x, T.pos.z - this.pos.z) - this.yaw), r = SPRAY.turn * (1 + 0.25 * this.phase) * dt; this.yaw = wrap(this.yaw + clamp(d, -r, r)); }
    /** What everybody sees and hears of the minigun, straight ahead of the boss. Only the host lets it hurt. */
    spray() {
      const t = this.stateT, near = this.foe; let d = 24, y = this.pos.y + 1.2; if (near) { d = Math.max(3, Math.hypot(near.pos.x - this.pos.x, near.pos.z - this.pos.z)); y = near.pos.y - 0.25; }
      this.aimP.set(this.pos.x + Math.sin(this.yaw) * d, y + 0.35, this.pos.z + Math.cos(this.yaw) * d); if (!this.said) { this.said = 1; hooks.onSpin?.(this); }
      if (t < SPRAY.at || t > SPRAY.stop) { this.sprayT = SPRAY.at; return; }
      let n = 0; while (this.sprayT < t && n++ < 3) {
        this.sprayT += SPRAY.every; this.muzzle(v1); const s = 0.028, dx = this.aimP.x - v1.x, dz = this.aimP.z - v1.z, l = Math.hypot(dx, dz) || 1, yaw = this.yaw + rnd(-s, s), pt = Math.atan2(y - v1.y, Math.max(1.5, l)) + rnd(-s, s) * 0.8; v2.set(Math.sin(yaw) * Math.cos(pt), Math.sin(pt), Math.cos(yaw) * Math.cos(pt));
        const w = world.raycast(v1, v2, 55), far = w ? w.distance : 55; hooks.onSpray?.(this, v1, v2, far, w);
        if (authority) for (const p of this.foes || []) { if (!p.alive) continue; const px = p.pos.x - v1.x, py = p.pos.y - 0.45 * grow.s - v1.y, pz = p.pos.z - v1.z, q = px * v2.x + py * v2.y + pz * v2.z; if (q < 0 || q > far) continue; const a = px - v2.x * q, b = py - v2.y * q, c = pz - v2.z * q; if (a * a + c * c < 0.16 && Math.abs(b) < 0.95) { const H = this.hurts ||= new Map(); H.set(p.id, (H.get(p.id) || 0) + lerp(3.4, 2, clamp(q / 40, 0, 1))); } }
      }
      if (authority && this.hurts?.size && now - (this.hurtAt || 0) > 0.3) { this.hurtAt = now; for (const [id, d] of this.hurts) hooks.onAttack?.(this, id, Math.round(d)); this.hurts.clear(); } // a few at a time
    }
    /** A rocket at the feet of its target, a little ahead of where it runs. */
    shell(T, dist) {
      this.muzzle(v1); const t = Math.max(0.3, dist / SHELL.speed), lead = 0.5, to = v2.set(T.pos.x + clamp(T.velocity?.x || 0, -6, 6) * t * lead + rnd(-0.6, 0.6), (T.feet ?? footOf(T)) + 0.25, T.pos.z + clamp(T.velocity?.z || 0, -6, 6) * t * lead + rnd(-0.6, 0.6)); this.kick = 1;
      const d = v3.subVectors(to, v1), l = d.length() || 1; d.divideScalar(l); const w = world.raycast(v1, d, l), e = w ? Math.max(0.05, (w.distance - 0.2) / SHELL.speed) : l / SHELL.speed, T1 = l / SHELL.speed;
      hooks.onThrow?.(this, [v1.x, v1.y, v1.z], [to.x, to.y, to.z], T1, Math.min(e, T1), 1);
    }
    sky(p) { return !world.raycast(v4.copy(p).setY(p.y + 0.4), v5.set(0, 1, 0), 12); }
    /** Runs the current move on the host. Returns what the boss faces. */
    act(dt, players, dist, dy) {
      const st = this.state, t = this.stateT, T = this.target, P = this.pos; this.hold = true; const end = () => { this.state = S_CHASE; this.stateT = 0; this.rush = 0; this.cool = rnd(0.5, 1.1); this.ax = P.x; this.az = P.z; this.stuck = 0; };
      if (st === S_SLAM) { if (t > SLAM.end) end(); return t < SLAM.at - 0.25 ? T.pos : null; }
      if (st === S_CALL) { if (!this.done && t > CALL.at) { this.done = true; hooks.onCall?.(this); } if (t > CALL.end) end(); return T.pos; }
      if (st === S_STAGGER) { if (t > STAGGER) { end(); this.cool = 0; this.cdCall = 0; } return null; }
      if (st === S_THROW && this.kind === 1) { if (t > SPRAY.end) end(); return t < SPRAY.at - 0.2 ? T.pos : null; }
      if (st === S_THROW && this.kind > 1) { this.aimAt(T); if (this.salvo > 0 && t >= SHELL.at + (this.fired || 0) * SHELL.next) { this.fired = (this.fired || 0) + 1; this.salvo--; this.shell(T, dist); } if (!this.salvo && t > SHELL.at + ((this.fired || 1) - 1) * SHELL.next + SHELL.end) { this.fired = 0; end(); } return T.pos; }
      if (st === S_THROW) { if (!this.done && t >= THROW.at) { this.done = true; this.hurl(T, dist); } if (t > THROW.end) end(); return t < THROW.at ? T.pos : null; }
      if (t < CHARGE.wind) return T.pos; // charge: straight on in the direction it looked in, so step aside
      if (!this.rush) { this.rush = CHARGE.speed; this.hits = new Set(); this.jam = 0; }
      for (const p of players) if (p.alive && !this.hits.has(p.id) && Math.hypot(p.pos.x - P.x, p.pos.z - P.z) < (p.remote ? 1.25 : 1.5) && Math.abs(footOf(p) - P.y) < 1.7) { this.hits.add(p.id); hooks.onAttack?.(this, p.id, Math.round(36 * (0.9 + 0.2 * this.diff))); }
      if (t > CHARGE.wind + 0.25 && this.speed < 4) this.jam += dt;
      if (this.jam > 0.06) { this.rush = 0; this.vel.set(0, 0, 0); this.enter(S_STAGGER); hooks.onCrash?.(this); return null; } // into a wall
      if (t > CHARGE.wind + CHARGE.run) end(); return null;
    }
    /** The shock ring runs along the ground; jumping, standing on something or a wall in between helps. */
    shock(players) {
      const r = this.ring; if (!r || !r.on) return; const t = now - r.t; if (t > SLAM.reach / SLAM.speed + LAG + 0.1) { r.on = false; return; }
      for (const p of players) {
        if (!p.alive || r.hit.has(p.id)) continue; const d = Math.hypot(p.pos.x - r.x, p.pos.z - r.z), at = (t - (p.remote ? LAG : 0)) * SLAM.speed; if (at < 0 || (d > 2.4 && at < d) || d > SLAM.reach) continue; r.hit.add(p.id);
        const h = footOf(p) - Math.max(world.heightAt(p.pos.x, p.pos.z), Math.min(r.y, footOf(p))); if (h > 0.4 && d > 1.2) continue;
        if (eyeLos(v4.set(r.x, r.y + 1.1, r.z), p.pos)) hooks.onAttack?.(this, p.id, Math.round((d < 2.4 ? 40 : lerp(27, 15, clamp((d - 2.4) / 6, 0, 1))) * (0.9 + 0.2 * this.diff)));
      }
    }
    hurl(T, dist) {
      const from = v1.addVectors(this.wp[HAND[0]], this.wp[HAND[1]]).multiplyScalar(0.5 * this.scale).add(this.pos), t = clamp(dist / 15, 0.75, 1.9) * (this.los ? 1 : 1.25), to = v2.set(T.pos.x + clamp(T.velocity?.x || 0, -5, 5) * t * 0.35 + rnd(-0.5, 0.5), 0, T.pos.z + clamp(T.velocity?.z || 0, -5, 5) * t * 0.35 + rnd(-0.5, 0.5)); from.y += 0.25; to.y = (T.feet ?? footOf(T)) + 0.15;
      let e = t; const a = v3.copy(from), b = v4, N = 14, o = { fx: from.x, fy: from.y, fz: from.z, tx: to.x, ty: to.y, tz: to.z, t }; for (let i = 1; i < N; i++) { arc(o, (t * i) / N, b); if (!world.lineOfSight(a, b)) { e = (t * (i - 0.5)) / N; break; } a.copy(b); }
      hooks.onThrow?.(this, [o.fx, o.fy, o.fz], [o.tx, o.ty, o.tz], t, e);
    }
    startClimb(x, y, z) { this.climbT = 0; this.below = 0; this.rise = 0; this.c0 = this.c0 || new V3(); this.c1 = this.c1 || new V3(); this.c0.copy(this.pos); this.c1.set(x, y, z); this.climbDur = 0.55 + Math.max(0, y - this.pos.y) * (this.type === 'walker' || this.type === 'brute' ? 0.75 : 0.4); }
    climb(dt) { // up first, then over the edge
      this.climbT += dt / this.climbDur; const t = Math.min(1, this.climbT), a = this.c0, b = this.c1, u = smooth(t / 0.75), f = smooth((t - 0.45) / 0.55), P = this.pos;
      P.set(lerp(a.x, b.x, f), lerp(a.y, b.y, u), lerp(a.z, b.z, f)); this.floor = P.y; this.vel.set(0, 0, 0); this.speed = 0.5; this.yaw = wrap(this.yaw + wrap(Math.atan2(b.x - a.x, b.z - a.z) - this.yaw) * (1 - Math.exp(-8 * dt)));
      if (t >= 1) { this.climbT = -1; this.think = 0; this.stuck = 0; this.ax = P.x; this.az = P.z; this.fallV = 0; }
    }
    unstick(players) { // out of sight: step to a nearby reachable cell
      const k = nav.nearest(this.pos.x + rnd(-1.5, 1.5), this.pos.z + rnd(-1.5, 1.5)); if (k < 0) return;
      for (const p of players) if (p.alive && Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) < 25 && eyeLos(p.pos, this.head)) return;
      this.pos.x = nav.cx(k); this.pos.z = nav.cz(k); this.pos.y = this.floor = world.heightAt(this.pos.x, this.pos.z);
    }
    reveal() { if (this.state === S_REVEAL) return; this.state = S_REVEAL; this.stateT = 0; this.say('scream'); this.cool = 0; }

    // -------------------------------------------------------------- death
    torsoQ(out) { const r = this.rp; v1.addVectors(r[3], r[4]).multiplyScalar(0.5).sub(v2.addVectors(r[9], r[10]).multiplyScalar(0.5)); v3.subVectors(r[3], r[4]); return limbQ(v1, v3, out); }
    die(dir, part) {
      this.on = null; if (this.ring) this.ring.on = false; this.rush = 0; this.fired = 0; if (this.dummy) this.dummy.visible = false; if (this.rock) this.rock.visible = false; this.alive = false; this.state = part === 'head' ? S_DEADHEAD : S_DEAD; this.deadT = 0; this.asleep = false; this.acc = 0; this.atk = -1; this.shots = 0;
      if (this.gun) { this.gunFloor = this.floor; this.gunYaw = rnd(0, TAU); this.gunDown = false; this.gunV.set((dir ? dir.x : 0) * 0.8 + rnd(-0.6, 0.6), 0.6, (dir ? dir.z : 0) * 0.8 + rnd(-0.6, 0.6)); }
      if (this.mesh.visible) this.setLod(this.lod);
      const s = this.scale, jx = dir ? dir.x : -Math.sin(this.yaw), jz = dir ? dir.z : -Math.cos(this.yaw), k = 1 / 60, fall = Math.random(); this.deathDir = Math.round((Math.atan2(jx, jz) / TAU) * 16) & 15;
      for (let i = 0; i < NB; i++) { this.dq[i].copy(this.wq[i]); this.dp[i].copy(this.wp[i]).multiplyScalar(s).add(this.pos); }
      for (let i = 0; i < RP.length; i++) {
        const p = this.rp[i].copy(this.dp[RP[i]]); if (i === 2) p.y += 0.07;
        const upper = i < 5 ? 1 : i < 9 ? 0.7 : 0.1, w = (i === 2 && part === 'head' ? 2 : upper) * (this.type === 'brute' ? 0.45 : 1) * (0.7 + fall * 0.6), im = 1.7 * w * (this.type === 'boss' ? 0.5 : 1);
        this.ro[i].set(p.x - (this.vel.x * 0.9 + jx * im + rnd(-0.3, 0.3)) * k, p.y - (0.2 * upper + rnd(-0.1, 0.1)) * k, p.z - (this.vel.z * 0.9 + jz * im + rnd(-0.3, 0.3)) * k);
      }
      { const b = Math.random() < 0.5 ? 11 : 12; this.ro[b].x += jx * 0.03; this.ro[b].z += jz * 0.03; }
      for (let i = 0; i < LINKS.length; i++) this.rest[i] = this.rp[LINKS[i][0]].distanceTo(this.rp[LINKS[i][1]]);
      this.torsoQ(this.B0).invert(); this.hipOff.subVectors(this.dp[HIPS], this.rp[0]); this.near.length = 0;
      for (const c of world.colliders) if (c.minX < this.pos.x + 3 && c.maxX > this.pos.x - 3 && c.minZ < this.pos.z + 3 && c.maxZ > this.pos.z - 3 && c.minY < this.pos.y + 4 && c.maxY > world.heightAt(this.pos.x, this.pos.z) - 1) this.near.push(c);
    }
    sep(a, b, d, min) {
      const p = this.rp[a], q = this.rp[b], dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4; if (min && l >= d) return;
      const k = (l - d) / l / (RM[a] + RM[b]), ka = k * RM[a], kb = k * RM[b]; p.x += dx * ka; p.y += dy * ka; p.z += dz * ka; q.x -= dx * kb; q.y -= dy * kb; q.z -= dz * kb;
    }
    ragStep() {
      const P = this.rp, O = this.ro, h = 1 / 60, drag = this.deadT < 1.4 ? 0.99 : 0.94, sc = this.scale * this.width;
      for (let i = 0; i < P.length; i++) { const p = P[i], o = O[i], x = clamp((p.x - o.x) * drag, -0.2, 0.2), y = clamp((p.y - o.y) * drag, -0.2, 0.2), z = clamp((p.z - o.z) * drag, -0.2, 0.2); o.copy(p); p.x += x; p.y += y - 9.81 * h * h; p.z += z; }
      for (let it = 0; it < 7; it++) {
        for (let i = 0; i < LINKS.length; i++) this.sep(LINKS[i][0], LINKS[i][1], this.rest[i], false);
        for (let i = 0; i < MINS.length; i++) this.sep(MINS[i][0], MINS[i][1], MINS[i][2] * this.scale, true);
        v1.subVectors(P[3], P[4]); v2.subVectors(P[1], P[0]); v3.crossVectors(v1, v2).normalize(); // torso forward: left x up
        for (let s = 0; s < 2; s++) {
          const H = P[9 + s], K = P[11 + s], F = P[13 + s], A = P[3 + s], E = P[5 + s], W = P[7 + s];
          let k = (K.x - (H.x + F.x) / 2) * v3.x + (K.y - (H.y + F.y) / 2) * v3.y + (K.z - (H.z + F.z) / 2) * v3.z; if (k < 0.02) { k = (0.02 - k) * 0.35; K.addScaledVector(v3, k); F.addScaledVector(v3, -k * 0.5); H.addScaledVector(v3, -k * 0.5); }
          k = (E.x - (A.x + W.x) / 2) * v3.x + (E.y - (A.y + W.y) / 2) * v3.y + (E.z - (A.z + W.z) / 2) * v3.z; if (k > 0) { E.addScaledVector(v3, -k * 0.3); W.addScaledVector(v3, k * 0.3); }
        }
        for (let i = 0; i < P.length; i++) this.contact(P[i], O[i], RR[i] * (i < 2 ? sc : this.scale));
      }
    }
    contact(p, o, r) {
      for (const c of this.near) {
        const x0 = c.minX - r, x1 = c.maxX + r, z0 = c.minZ - r, z1 = c.maxZ + r, y0 = c.minY - r, y1 = c.maxY + r; if (p.x <= x0 || p.x >= x1 || p.z <= z0 || p.z >= z1 || p.y <= y0 || p.y >= y1) continue;
        const a = p.x - x0, b = x1 - p.x, d = p.z - z0, e = z1 - p.z, u = y1 - p.y, m = Math.min(a, b, d, e, u);
        if (m === u) { p.y = y1; o.x += (p.x - o.x) * 0.35; o.z += (p.z - o.z) * 0.35; } else if (m === a) p.x = x0; else if (m === b) p.x = x1; else if (m === d) p.z = z0; else p.z = z1;
      }
      const f = world.heightAt(p.x, p.z) + r; if (p.y < f) { p.y = f; o.x += (p.x - o.x) * 0.3; o.z += (p.z - o.z) * 0.3; o.y = p.y; }
    }
    follow(i, a, c, child, R) { v1.subVectors(this.dp[child], this.dp[i]).applyQuaternion(R).normalize(); v2.subVectors(this.rp[c], this.rp[a]).normalize(); this.wq[i].setFromUnitVectors(v1, v2).multiply(R).multiply(this.dq[i]); }
    ragPose() {
      const R = this.torsoQ(this.R).multiply(this.B0), W = this.wq, s = this.scale; this.wp[0].copy(this.hipOff).applyQuaternion(R).add(this.rp[0]).sub(this.pos).multiplyScalar(1 / s);
      for (let i = 0; i <= CHEST; i++) W[i].multiplyQuaternions(R, this.dq[i]);
      v1.subVectors(this.dp[HEAD], this.dp[CHEST]); v1.y += 0.07; v1.applyQuaternion(R).normalize(); v2.subVectors(this.rp[2], this.rp[1]).normalize(); q3.setFromUnitVectors(v1, v2).multiply(R);
      for (const i of [NECK, HEAD, JAW]) W[i].multiplyQuaternions(q3, this.dq[i]);
      for (let e = 0; e < 2; e++) {
        W[CLAV[e]].multiplyQuaternions(R, this.dq[CLAV[e]]); this.follow(UPARM[e], 3 + e, 5 + e, FOARM[e], R); this.follow(FOARM[e], 5 + e, 7 + e, HAND[e], R); this.follow(THIGH[e], 9 + e, 11 + e, SHIN[e], R); this.follow(SHIN[e], 11 + e, 13 + e, FOOT[e], R);
        for (const [c, p] of [[HAND[e], FOARM[e]], [FING[e], HAND[e]], [FOOT[e], SHIN[e]]]) { q2.copy(this.dq[p]).invert().multiply(this.dq[c]); W[c].multiplyQuaternions(W[p], q2); }
      }
      for (let i = 1; i < NB; i++) this.fk(i);
      this.flush();
    }
    updateDead(dt) {
      this.deadT += dt; if (this.type === 'bomber') { if (this.deadT > 2.6) this.free(); return; } this.dropGun(dt);
      if (!this.asleep) { this.acc += dt; let n = 0; while (this.acc >= 1 / 60 && n++ < 3) { this.acc -= 1 / 60; this.ragStep(); } if (n > 3) this.acc = 0; this.ragPose(); if (this.deadT > 3.8) this.asleep = true; }
      if (this.deadT > this.life || this.sink > 0) { this.sink += dt * 0.2; this.mesh.castShadow = this.sink < 0.1; this.mesh.matrix.elements[13] = this.pos.y - this.sink; this.mesh.matrixWorldNeedsUpdate = true; if (this.sink > 0.55) this.free(); }
    }
  }
  for (let i = 0; i < POOL; i++) pool.push(new Zombie());
  let tick = 0;
  function take() {
    for (const z of pool) if (!z.busy) return z;
    let o = null; for (const z of list) if (!z.alive && (!o || z.deadT > o.deadT)) o = z; if (o) o.free(); return o;
  }
  const find = (id) => { for (const z of list) if (z.id === id) return z; return null; };
  const newId = () => { for (let i = 0; i < 1023; i++) { const id = nextId; nextId = (nextId % 1023) + 1; if (!find(id)) return id; } return 0; };
  const countAlive = () => { let n = 0; for (const z of list) if (z.alive) n++; return n; };
  function add(id, type, x, z, yaw, kind = 0) { const o = take(); if (!o) return null; o.init(id, type, x, z, yaw, kind); list.push(o); return o; }

  // ================================================================ host
  /** Somewhere on foot 22 to 55 m from the nearest player, out of sight, and not a long way round. */
  function spot(players, type) {
    let best = null, bs = -1e9; const dec = type === 'deceiver', boss = type === 'boss', quick = dec || type === 'runner', live = players.filter((p) => p.alive), S = world.enemySpawns.filter((s) => live.some((p) => Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < 58)), hi = quick ? 50 : boss ? 40 : 38;
    for (let i = 0; i < 28; i++) {
      let x, z; const p0 = live.length ? live[(Math.random() * live.length) | 0] : null;
      if (i < 9 && S.length) { const s = S[(Math.random() * S.length) | 0]; x = s.x + rnd(-2, 2); z = s.z + rnd(-2, 2); } else if (p0) { const a = Math.random() * TAU, r = rnd(23, hi); x = p0.pos.x + Math.cos(a) * r; z = p0.pos.z + Math.sin(a) * r; } else { x = nav.x0 + Math.random() * nav.w * CS; z = nav.z0 + Math.random() * nav.h * CS; }
      const k = nav.nearest(x, z, 5); if (k < 0) continue; x = nav.cx(k); z = nav.cz(k); if (inHouse(x, z, 1)) continue;
      if (boss && ([[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([a, b]) => !nav.open(x + a, z + b)) || world.roofAt(x, z) < 3.1)) continue;
      let md = 1e9, seen = 0, path = 1e9; v4.set(x, world.heightAt(x, z) + 1.5, z);
      for (const p of live) { const d = Math.hypot(p.pos.x - x, p.pos.z - z), f = nav.flow(p.id, k); if (f) path = Math.min(path, f.dist[k] * 0.1); md = Math.min(md, d); if (d < 75 && eyeLos(p.pos, v4)) seen += d < 35 ? 1.5 : 0.8; }
      if (md === 1e9) md = 30; if (path > 1e7) path = nav.far.fields.some((f) => f.ready) ? 200 : md * 1.3;
      const s = (md < 22 ? -400 + md * 8 : 0) - (dec ? Math.abs(md - 32) * 1.2 : seen * (boss ? 8 : 85) + Math.max(0, md - hi) * 1.5) - Math.max(0, path - (quick ? 75 : 50)) + Math.random() * 14; if (s > bs) { bs = s; best = [x, z]; }
    }
    return best;
  }
  /** Those left far behind come back into play somewhere closer, as long as nobody sees either place. */
  let farIx = 0;
  function gather(players) {
    if (!list.length) return; const z = list[farIx++ % list.length]; if (!z.alive || z.type === 'boss' || z.on || z.climbT >= 0 || z.state === S_WAVE) return;
    let md = 1e9, path = 1e9, any = false; const k = nav.nodeAt(z.pos.x, z.pos.y, z.pos.z, 6);
    for (const p of players) { if (!p.alive) continue; any = true; const d = Math.hypot(p.pos.x - z.pos.x, p.pos.z - z.pos.z), f = nav.flow(p.id, k); md = Math.min(md, d); if (f && k >= 0) path = Math.min(path, f.dist[k] * 0.1); }
    if (!any || (md < 58 && (path < 85 || md < 30) && !(md > 30 && now - z.born > 45))) { z.farT = 0; return; } if (++z.farT < 2) return;
    for (const p of players) if (p.alive && eyeLos(p.pos, z.head)) return; const c = spot(players, z.type); if (!c) return;
    z.farT = 0; z.born = now; z.pos.set(c[0], world.heightAt(c[0], c[1]), c[1]); z.floor = z.pos.y; z.vel.set(0, 0, 0); z.think = z.retarget = 0; z.stuck = z.fails = 0; z.ax = c[0]; z.az = c[1]; z.lad = null; z.fallV = 0;
  }
  function spawn(type, count = 1, { difficulty = 0, tough = 1, players = [] } = {}, hp = 0, kind = 0) {
    if (!TYPES[type] || !authority) return 0; const c = spot(players, type); if (!c) return 0; let n = 0;
    for (let i = 0; i < count && countAlive() < cap; i++) {
      let x = c[0], z = c[1];
      for (let q = 0; q < 12 && i; q++) { const a = Math.random() * TAU, r = 0.9 + i * 0.35 + q * 0.1, k = nav.nearest(c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, 4); if (k < 0) continue; x = nav.cx(k); z = nav.cz(k); let ok = !inHouse(x, z, 0.5); for (const o of list) if (o.alive && Math.hypot(o.pos.x - x, o.pos.z - z) < 0.7) ok = false; if (ok) break; }
      let yaw = Math.random() * TAU, bd = 1e9; for (const p of players) { const d = Math.hypot(p.pos.x - x, p.pos.z - z); if (p.alive && d < bd) { bd = d; yaw = Math.atan2(p.pos.x - x, p.pos.z - z) + rnd(-0.5, 0.5); } }
      const o = add(newId(), type, x, z, yaw, kind); if (!o) break; o.hp = o.maxHp = hp || Math.round(TYPES[type].hp * (1 + 0.5 * difficulty) * tough); if (type === 'boss') { o.pace *= o.K.speed; o.cdCall = 7; o.enter(S_CALL); o.done = true; } n++;
    }
    return n;
  }
  function damage(z, amount, { part = 'body', dir = null, by = null } = {}) {
    if (!z || !z.alive || !(amount > 0)) return { killed: false };
    if (z.state === S_ACT || z.state === S_WAVE) z.reveal();
    if (z.type === 'boss') amount *= (part === 'head' ? 0.55 : 1) * (z.state === S_STAGGER ? 1.35 : 1);
    z.hp -= amount; if (amount >= 20 && z.hp > 0) z.lower(rnd(0.9, 1.7)); z.flinchBy(dir, part, clamp(amount / 34, 0.35, 1.7));
    if (part === 'limb') { z.limbHurt += amount; if (z.type === 'walker' && !z.crawl && z.hp > 0 && z.limbHurt > z.maxHp * 0.42 && z.state !== S_DOOR) { z.crawl = 1; z.atk = -1; z.state = S_CHASE; } }
    if (z.hp > 0) {
      if (z.type === 'boss' && z.hp < z.maxHp * (z.phase ? 0.33 : 0.66) && z.phase < 2) { z.phase = z.hp < z.maxHp * 0.33 ? 2 : 1; z.enter(S_STAGGER); }
      if (z.on && (z.ladHurt += amount * (part === 'head' ? 1.7 : 1)) > (z.type === 'brute' ? 190 : 48)) z.letGo(by);
      return { killed: false };
    }
    z.killer = by; z.killAt = now; kill(z, dir, part); hooks.onKill?.(z, part === 'head', by); return { killed: true };
  }
  /** A trap shuts round its leg: it stays where the trap is for this long, but can still strike. */
  function grab(z, x, z2, seconds) { z.grip = { x, z: z2, until: now + seconds, jerk: 0.5 }; z.detour = 0; z.lad = null; z.rise = 0; z.climbT = -1; if (z.type === 'boss' && z.state !== S_STAGGER) z.enter(S_STAGGER); else if (z.state === S_AIM) z.lower(1.5); }
  /** A swollen one bursts, shot or not: it hurts whoever stands close, the other zombies too. */
  function pop(z) {
    v4.copy(z.pos); v4.y += 1; const p = v4.clone(); z.mesh.visible = false; hooks.onPop?.(p); if (!authority) return;
    for (const q of foes) if (q.alive) { const d = Math.hypot(q.pos.x - p.x, q.pos.y - 0.7 - p.y, q.pos.z - p.z); if (d < POP.reach && eyeLos(p, q.pos)) hooks.onAttack?.(z, q.id, Math.round(lerp(z.T.dmg, 10, clamp((d - 1.2) / (POP.reach - 1.2), 0, 1)))); }
    for (const o of [...list]) if (o.alive && o !== z) { const d = o.pos.distanceTo(z.pos); if (d < POP.reach) damage(o, lerp(170, 50, d / POP.reach), { by: z.killer, dir: v5.subVectors(o.pos, z.pos).setY(0).normalize().clone() }); }
  }
  let foes = [];
  function kill(z, dir, part) { if (z.type === 'bomber') { z.die(dir, part); pop(z); return; } z.headshot = part === 'head'; z.die(dir, part); let d = 0; for (const o of list) if (!o.alive) { d++; o.life = 9; } if (d > MAXDEAD) { let o = null; for (const q of list) if (!q.alive && !q.sink && (!o || q.deadT > o.deadT)) o = q; if (o) o.life = 0; } }

  const shotHit = { point: new V3(), normal: new V3() }, capA = new V3(), capB = new V3(), hitR = { enemy: null, part: '', point: new V3(), distance: 0 };
  function raycast(o, d, max = 200) {
    let best = max, hz = null, part = '';
    for (const z of list) {
      if (!z.alive) continue; const cx = z.pos.x - o.x, cy = z.pos.y + (z.type === 'boss' ? 1.55 : 0.95) - o.y, cz = z.pos.z - o.z, t = cx * d.x + cy * d.y + cz * d.z, r2 = cx * cx + cy * cy + cz * cz - t * t; if (r2 > 2.6 * (z.type === 'boss' ? 2.8 : 1) || t < -2.9 || t - 2.9 > best) continue;
      const s = z.scale, E = z.M.E, J = z.M.J;
      for (const c of CAPS) {
        const a = c[0], wide = c[3] === 'body' ? z.width * 1.02 : z.kind === 3 ? 1.9 : 1; capA.copy(z.wp[a]);
        if (typeof c[1] === 'number') capB.copy(z.wp[c[1]]); else if (c[1] === 'head') { v1.copy(E.head).sub(J[HEAD]).applyQuaternion(z.wq[HEAD]); capB.copy(capA).addScaledVector(v1, 0.62); capA.addScaledVector(v1, 0.3); } else { capB.copy(E[c[1]]).sub(J[a]).applyQuaternion(z.wq[a]).add(capA); }
        capA.multiplyScalar(s).add(z.pos); capB.multiplyScalar(s).add(z.pos); const h = rayCapsule(o, d, capA, capB, c[2] * s * wide);
        if (h >= 0 && h < best) { best = h; hz = z; part = c[3]; }
      }
    }
    if (!hz) return null; hitR.enemy = hz; hitR.part = part; hitR.distance = best; hitR.point.copy(d).multiplyScalar(best).add(o); return hitR;
  }

  // ================================================================ network
  const enc = []; let hostOff = null, lastSnap = 0, ival = 0.07; const net = { t: 0 };
  function pack(vals) { let bits = 0, nb = 0, s = ''; for (let i = 0; i < FIELDS.length; i++) { for (let b = FIELDS[i] - 1; b >= 0; b--) { bits = (bits << 1) | ((vals[i] >> b) & 1); if (++nb === 6) { s += ABC[bits]; bits = nb = 0; } } } return s; }
  const got = new Array(FIELDS.length);
  function unpack(str, at) { let i = at, nb = 0, cur = 0; for (let f = 0; f < FIELDS.length; f++) { let v = 0; for (let b = 0; b < FIELDS[f]; b++) { if (!nb) { cur = DEC[str.charCodeAt(i++) & 127]; if (cur < 0) return false; nb = 6; } v = (v << 1) | ((cur >> --nb) & 1); } got[f] = v; } return true; }
  /** Header: 4 characters of host time in ms, then 12 characters per zombie. */
  function snapshot() {
    const ms = Math.floor(now * 1000) % 16777216, W = nav.w * CS, H = nav.h * CS; const head = ABC[ms >> 18] + ABC[(ms >> 12) & 63] + ABC[(ms >> 6) & 63] + ABC[ms & 63]; let s = head, n = 0;
    for (const z of list) {
      if (!z.alive && z.deadT > 2.5) continue; if (++n > PERSTR) break;
      enc[0] = z.id; enc[1] = clamp(Math.round(((z.pos.x - nav.x0) / W) * 4095), 0, 4095); enc[2] = clamp(Math.round(((z.pos.z - nav.z0) / H) * 4095), 0, 4095); enc[3] = Math.round((wrap(z.yaw) / TAU) * 128) & 127; enc[4] = clamp(Math.round(z.speed * 6.8), 0, 63); enc[5] = TYPE_LIST.indexOf(z.type); enc[6] = z.state; enc[7] = z.crawl; enc[8] = z.atkN; enc[9] = z.flinchN; enc[10] = z.alive ? z.kind : z.deathDir; enc[11] = clamp(Math.round((z.pos.y - world.heightAt(z.pos.x, z.pos.z)) * 8) + 8, 0, 255); s += pack(enc);
    }
    return [s];
  }
  const byDir = (k, o) => o.set(Math.sin((k / 16) * TAU), 0, Math.cos((k / 16) * TAU)), dirV = new V3();
  function applySnapshot(strs) {
    if (authority || !Array.isArray(strs)) return; const s = strs[0];
    if (typeof s !== 'string' || s.length < 4) { if (!strs.length) clearLive(); return; } if ((s.length - 4) % ZCHARS || s.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(s)) return;
    let ms = 0; for (let i = 0; i < 4; i++) ms = ms * 64 + DEC[s.charCodeAt(i)]; const T = ms / 1000; if (T === net.t) return;
    const o = now - T; if (hostOff === null || Math.abs(o - hostOff) > 2) { hostOff = o; } else hostOff += (o - hostOff) * (o < hostOff ? 0.4 : 0.03);
    if (lastSnap && now - lastSnap < 1) ival = lerp(ival, now - lastSnap, 0.1); lastSnap = now; net.t = T;
    const W = nav.w * CS, H = nav.h * CS; for (const z of list) z.gone = true;
    for (let i = 4; i < s.length; i += ZCHARS) {
      if (!unpack(s, i)) return; const [id, qx, qz, qy, qs, ty, st, cr, an, fn, dd, qh] = got; let z = find(id); const x = nav.x0 + (qx / 4095) * W, y = nav.z0 + (qz / 4095) * H, yaw = (qy / 128) * TAU, dead = st === S_DEAD || st === S_DEADHEAD, type = TYPE_LIST[ty];
      if (!type || st > S_CALL || (st === S_AIM && type !== 'shooter') || (st >= S_SLAM && type !== 'boss') || (st === S_LADDER && type === 'boss')) { const q = find(id); if (q) q.gone = false; continue; }
      if (z && z.alive && (z.type !== type || (!dead && z.kind !== dd && type === 'boss'))) { z.free(); z = null; } if (z && !z.alive && !dead) { z.id = -1; z = null; } // the id was given to a new one
      if (!z) { if (dead) continue; z = add(id, type, x, y, yaw, type === 'boss' ? dd : 0); if (!z) continue; z.pos.y += (qh - 8) / 8; z.crawl = cr; z.wCrawl = cr; z.atkN = an; z.flinchN = fn; z.state = st; z.human = !z.ghost && (st === S_ACT || st === S_WAVE) ? 1 : 0; z.speed = qs / 6.8; if (st === S_ATTACK || st === S_DOOR) z.state = S_CHASE; }
      z.gone = false; if (!z.alive) continue;
      const b = z.snaps[z.ns++ & 3]; b.t = T; b.x = x; b.z = y; b.yaw = yaw; b.sp = qs / 6.8; z.lift = (qh - 8) / 8;
      if (dead) { byDir(dd, dirV); z.fatal = st === S_DEADHEAD ? 'head' : 'body'; z.vel.set(Math.sin(z.yaw) * z.speed, 0, Math.cos(z.yaw) * z.speed); kill(z, dirV, z.fatal); continue; }
      z.crawl = cr;
      if (fn !== z.flinchN) { v4.copy(dirV.set(-Math.sin(z.yaw), 0, -Math.cos(z.yaw))); z.flinchBy(v4, 'body', 0.9); z.flinchN = fn; }
      if (an !== z.atkN) { z.startAttack(st === S_DOOR ? S_DOOR : S_ATTACK); z.atkN = an; }
      if (st === S_REVEAL && z.state !== S_REVEAL && z.state !== S_CHASE) z.reveal(); else if (st === S_ACT || st === S_WAVE) { if (z.state !== st) { z.state = st; z.stateT = 0; } } else if (st === S_AIM) { if (z.state !== S_AIM) { z.state = S_AIM; z.stateT = 0; z.say('aim'); } } else if (st === S_LADDER) { if (z.state !== st) { z.state = st; z.stateT = 0; z.atk = -1; } } else if (st >= S_SLAM) { if (z.state !== st) z.enter(st); } else if (st === S_CHASE && z.atk < 0) z.state = S_CHASE; z.watched = z.ghost && st === S_ACT && qs === 0;
    }
    for (let i = list.length - 1; i >= 0; i--) { const z = list[i]; if (z.gone && z.alive) z.free(); }
  }
  function clearLive() { for (let i = list.length - 1; i >= 0; i--) if (list[i].alive) list[i].free(); }
  function interpolate(z, dt) {
    const T = now - hostOff - Math.max(0.12, ival * 1.7); let a = null, b = null, ta = -1e9, tb = 1e9;
    for (const s of z.snaps) { if (s.t < 0) continue; if (s.t <= T && s.t > ta) { a = s; ta = s.t; } if (s.t > T && s.t < tb) { b = s; tb = s.t; } }
    if (!a && !b) return; let x, y, yaw, sp;
    if (a && b) { const k = (T - ta) / (tb - ta); x = lerp(a.x, b.x, k); y = lerp(a.z, b.z, k); yaw = a.yaw + wrap(b.yaw - a.yaw) * k; sp = lerp(a.sp, b.sp, k); } else if (b) { x = b.x; y = b.z; yaw = b.yaw; sp = b.sp; } else { const k = Math.min(T - ta, 0.18); x = a.x + Math.sin(a.yaw) * a.sp * k; y = a.z + Math.cos(a.yaw) * a.sp * k; yaw = a.yaw; sp = a.sp; }
    const far = Math.abs(x - z.pos.x) + Math.abs(y - z.pos.z) > 3; z.pos.x = far ? x : damp(z.pos.x, x, 28, dt); z.pos.z = far ? y : damp(z.pos.z, y, 28, dt); z.yaw = wrap(z.yaw + wrap(yaw - z.yaw) * (1 - Math.exp(-16 * dt))); z.speed = damp(z.speed, sp, 14, dt);
    z.floor = world.heightAt(z.pos.x, z.pos.z) + z.lift; z.pos.y = far ? z.floor : damp(z.pos.y, z.floor, 12, dt);
  }

  // ================================================================ frame
  let closedKey = 0;
  const arc = (o, t, out) => o.k ? out.set(lerp(o.fx, o.tx, t / o.t), lerp(o.fy, o.ty, t / o.t), lerp(o.fz, o.tz, t / o.t)) : out.set(lerp(o.fx, o.tx, t / o.t), o.fy + ((o.ty - o.fy) / o.t + 0.5 * ROCK_G * o.t) * t - 0.5 * ROCK_G * t * t, lerp(o.fz, o.tz, t / o.t));
  /** A chunk in flight, the same on every machine; only the host lets it hurt. */
  function throwRock(f, p, t, e, z = null, k = 0) {
    let r = rocks.find((q) => !q.on && !!q.rocket === !!k); if (!r) { if (rocks.length > 11) return; r = { rocket: !!k, mesh: k ? weaponModel?.('rocket') || new THREE.Group() : new THREE.Mesh(stoneGeo, stoneMat) }; rocks.push(r); if (k) { r.mesh.scale.setScalar(2); r.mesh.add(new THREE.Mesh(flameGeo, flameMat)); } r.mesh.castShadow = true; scene.add(r.mesh); }
    if (k) { v5.set(p[0] - f[0], p[1] - f[1], p[2] - f[2]).normalize(); r.mesh.quaternion.setFromUnitVectors(v6.set(0, 0, -1), v5); r.way = (r.way || new V3()).copy(v5); r.puff = 0; hooks.onLaunch?.(v6.fromArray(f)); }
    Object.assign(r, { on: true, k, fx: f[0], fy: f[1], fz: f[2], tx: p[0], ty: p[1], tz: p[2], t, e, at: 0, z, hit: new Set(), down: false }); arc(r, 0, r.mesh.position); r.mesh.visible = true;
  }
  function flyRocks(dt, players) {
    for (const r of rocks) {
      if (!r.on) continue; r.at += dt; if (!r.down) { arc(r, Math.min(r.at, r.e), r.mesh.position); if (r.k) { r.mesh.rotateZ(dt * 9); if ((r.puff += dt) > 0.03) { r.puff = 0; hooks.onTrail?.(v6.copy(r.mesh.position).addScaledVector(r.way, -0.8), r.way); } } else { r.mesh.rotation.x += dt * 5; r.mesh.rotation.y += dt * 3; } }
      if (r.at >= r.e && !r.down) { r.down = true; r.mesh.visible = false; hooks.onImpact?.(r.mesh.position, r.k); }
      if (r.down && authority) for (const q of players) { if (!q.alive || r.hit.has(q.id) || r.at < r.e + (q.remote ? LAG : 0)) continue; r.hit.add(q.id); const m = r.mesh.position, d = Math.hypot(q.pos.x - m.x, q.pos.y - 0.7 - m.y, q.pos.z - m.z); const R = r.k ? SHELL.reach : 2.1; if (d < R && r.z && eyeLos(v4.copy(m).setY(m.y + 0.3), q.pos)) hooks.onAttack?.(r.z, q.id, Math.round(lerp(r.k ? 44 : 32, r.k ? 10 : 12, d / R) * (0.9 + 0.2 * r.z.diff))); }
      if (r.at > r.e + LAG + 0.05) r.on = false;
    }
  }
  /** Something heavy lands. */
  function crush(x, z, r) { if (!authority) return; for (const o of [...list]) if (o.alive && Math.hypot(o.pos.x - x, o.pos.z - z) < r + 0.3 * o.girth && o.pos.y < world.heightAt(x, z) + 1.5) damage(o, o.type === 'boss' ? 700 : 1e5, { by: null }); }
  function update(dt, { players = [], difficulty = 0, eye = null, aimers = 2 } = {}) {
    maxAimers = aimers; foes = players;
    if (!(dt > 0)) return; dt = Math.min(dt, 0.1); now += dt; tick++;
    lodEye = eye || api.eye || (players.length ? players[0].pos : null);
    let key = 0; const D = doors(); for (let i = 0; i < D.length; i++) { const c = !D[i].open && D[i].hp > 0 ? 1 : 0; nav.closed[i + 1] = c; key = (key * 31 + c + 1) | 0; } if (key !== closedKey) { closedKey = key; nav.epoch++; for (const z of list) z.think = 0; }
    if (authority) { for (const p of players) if (p.alive) { if (p.climb) { p.feet = p.pos.y - 1.66 * grow.s; continue; } if (p.ride) { p.feet = world.heightAt(p.pos.x, p.pos.z); continue; } v4.set(p.pos.x, p.pos.y - 1.05 * grow.s, p.pos.z); const y = world.collide(v4, 0.05, 0.5).floorY; p.feet = Number.isFinite(y) ? y : p.pos.y - 1.6 * grow.s; } nav.update(players, now, tier === 'low' ? 1.6 : 1.2, list.some((z) => z.alive && z.type === 'boss')); if (tick % 12 === 0) gather(players); }
    flyRocks(dt, players);
    for (let i = list.length - 1; i >= 0; i--) { const z = list[i]; if (!z) continue; if (!z.alive) { z.updateDead(dt); continue; } if (authority) z.ai(dt, players, difficulty); else if (hostOff !== null) interpolate(z, dt); z.present(dt, players); }
  }
  function setAuthority(b) {
    b = !!b; if (b === authority) return; authority = b; hostOff = null; lastSnap = 0; net.t = 0;
    if (b) for (const z of list) { nextId = Math.max(nextId, (z.id % 1023) + 1); if (z.alive) { z.done = true; z.rush = 0; z.on = null; if (z.state === S_LADDER) { let L = null, bd = 1.5; for (const l of world.ladders || []) { const d = Math.hypot(l.x - z.pos.x, l.z - z.pos.z); if (d < bd) { bd = d; L = l; } } if (L) z.on = { L, up: true }; else z.state = S_CHASE; } z.hp = z.maxHp * 0.8; z.vel.set(0, 0, 0); z.think = z.retarget = 0; z.cool = 0.5; z.climbT = -1; z.fallV = 0; z.target = null; z.ax = z.pos.x; z.az = z.pos.z; z.hit = true; z.shots = 0; z.nextShot = z.stateT + 0.4; } } else for (const z of list) z.target = null;
  }
  function reset() { for (const r of rocks) { r.on = false; r.mesh.visible = false; } for (let i = list.length - 1; i >= 0; i--) list[i].free(); hostOff = null; lastSnap = 0; net.t = 0; nav.forget(); }
  /** Shows one body per material close to the start, so that textures and shaders reach the GPU before play. */
  function prewarm(on) {
    if (!on) { reset(); for (const z of pool) z.mesh.frustumCulled = true; return; }
    const s = world.playerStart.pos; let i = 0; for (const n of MODELS) { const M = models[n], z = pool[i]; if (!z) break; z.init(1000 + i, 'walker', s.x + (i - 2.5) * 0.8, s.z - 4, 0); z.M = M; z.lod = -1; z.setLod(0); z.mesh.material = M.mats[0]; z.mesh.frustumCulled = false; z.animate(0.016); list.push(z); i++; }
    { const z = pool[i++]; if (z) { z.init(1000 + i, 'stalker', s.x - 3, s.z - 6, 0); z.mesh.frustumCulled = false; z.animate(0.016); list.push(z); } }
    for (let k = 0; k < 5; k++) { const z = pool[i++]; if (z) { z.init(1000 + i, k > 3 ? 'bomber' : 'boss', s.x + 1 + k * 1.6, s.z - 7, 0, k); z.mesh.frustumCulled = false; if (k < 4) z.state = S_THROW; z.stateT = 0.6; z.animate(0.016); list.push(z); } }
  }

    /** Health of a boss as the world state has it: for the bar, and for whoever becomes the host. */
  /** Puts the picture of this zombie right in front of the camera, face to face, for the player it got hold of. on = false: back to its own place. */
  const fa = new THREE.Matrix4(), fd = new V3(), fr = new V3(), fq = new Q4(), night = new THREE.Mesh(new THREE.SphereGeometry(1.7, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0.988, fog: false, depthWrite: false }));
  // needles for teeth, in the resting pose of the head; the lower row moves with the jaw
  const fangs = (() => { const M = models.stalker, my = M.face.mouth.y, lip = M.face.lip;
    const mat = new THREE.MeshStandardMaterial({ color: 0xa89a72, roughness: 0.28, metalness: 0, emissive: 0x4a4028, emissiveIntensity: 0.5 });
    return [1, -1].map((up) => { const L = []; for (let i = -9; i <= 9; i++) { const x = i * 0.0047, z = lip(x) - 0.007 - Math.abs(i) * 0.0008, h = 0.021 + 0.012 * hash(i * 3.1 + up) - Math.abs(i) * 0.0009, g = new THREE.ConeGeometry(0.0027, h, 6).translate(0, h / 2, 0); if (up > 0) g.rotateX(PI); g.rotateZ((hash(i + up * 7) - 0.5) * 0.3).rotateX(-0.12 * up).translate(x, my + (up > 0 ? 0.004 : 0.004) + x * x * 7, z + (up < 0 ? 0.004 : 0)); L.push(g); }
      const o = new THREE.Mesh(mergeGeometries(L), mat); o.matrixAutoUpdate = false; o.frustumCulled = false; o.visible = false; scene.add(o); return o; }); })();
  night.visible = false; night.frustumCulled = false; scene.add(night);
  function face(z, camera, on, dist = 0.5, roll = 0, bright = 0) {
    z.M.mats[0].userData.face.value = on ? bright : 0; z.maw = on ? 1 : 0; night.visible = fangs[0].visible = fangs[1].visible = on; const m = z.mesh.matrix; if (!on) { m.identity(); if (z.busy) z.flush(); return; }
    camera.getWorldDirection(fd); fr.setFromMatrixPosition(camera.matrixWorld); night.position.copy(fr); fr.addScaledVector(fd, dist);
    // turn the whole body so that the head looks straight into the camera, with the eyes a little above the middle
    bz.copy(fd).negate(); by.set(0, 1, 0).applyAxisAngle(fd, roll); bx.crossVectors(by, bz).normalize(); by.crossVectors(bz, bx); fq.setFromRotationMatrix(m4.makeBasis(bx, by, bz)).multiply(q1.copy(z.wq[HEAD]).invert());
    v1.set(0, z.M.face.eye.y - 0.028, z.M.face.eye.z).sub(z.M.J[HEAD]).applyQuaternion(z.wq[HEAD]).add(z.wp[HEAD]).negate();
    m.makeTranslation(fr.x, fr.y, fr.z).multiply(fa.makeRotationFromQuaternion(fq)).multiply(fa.makeScale(z.scale, z.scale, z.scale)).multiply(fa.makeTranslation(v1.x, v1.y, v1.z));
    for (const k of [0, 1]) { const b = k ? JAW : HEAD, J = z.M.J[b], w = z.wp[b]; fangs[k].matrix.copy(m).multiply(fa.makeRotationFromQuaternion(z.wq[b]).setPosition(w.x, w.y, w.z)).multiply(fa.makeTranslation(-J.x, -J.y, -J.z)); fangs[k].matrixWorldNeedsUpdate = true; }
    z.setLod(0); z.mesh.visible = true; z.mesh.castShadow = false; z.mesh.matrixWorldNeedsUpdate = true;
  }
  function setBoss(id, hp, max) { const z = find(id); if (z && z.alive && z.type === 'boss') { z.maxHp = max; z.hp = Math.min(hp, max); z.phase = hp < max * 0.33 ? 2 : hp < max * 0.66 ? 1 : 0; } }
  const pose = (id, type, x, z, yaw) => { const q = pool.find((o) => !o.busy); q.init(id, type, x, z, yaw); list.push(q); return q; }; // for pictures
  Object.assign(api, { pose, grab, face, throwRock, crush, setBoss, list, cap, types: TYPES, spawn, raycast, damage, find, setAuthority, update, snapshot, applySnapshot, reset, prewarm, nav, models, pool, S_AIM, eye: null, get now() { return now; }, debugAdd: add, tickNow: (dt) => { now += dt; } });
  Object.defineProperty(api, 'alive', { get: countAlive });
  onProgress(1);
  return api;
}
