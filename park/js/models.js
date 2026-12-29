// Animals, people and the things they hold, all built from simple shapes.
import * as THREE from 'three';
import { bake, clamp, lerp, mesh, paint } from './kit.js';
const eyes = (x, y, z, r = 0.06) => [-1, 1].flatMap((s) => [['ball', [r, 10], '#ffffff', [x, y, z * s]], ['ball', [r * 0.55, 8], '#1b1a1a', [x + r * 0.62, y + r * 0.1, z * s * 1.06]]]);
const cache = new Map(), once = (k, f) => { if (!cache.has(k)) cache.set(k, bake(f())); return cache.get(k); };
// ---- animals look along +x
export const KINDS = ['bird', 'duck', 'rabbit', 'goose', 'npc'];
export const SIZE = { bird: 0.34, duck: 0.42, rabbit: 0.4, goose: 0.55, npc: 0.6 }, MID = { bird: 0.2, duck: 0.28, rabbit: 0.25, goose: 0.45, npc: 0.95 };
const COL = [['#4f8fd6', '#f2d9a8', '#3a6fb0'], ['#d9573f', '#f6e3c5', '#8c4a38'], ['#f0bf3a', '#fff0b8', '#c8912a'], ['#8d97a6', '#d8dde4', '#646e7d'], ['#56a85c', '#e4efb5', '#3c7f46']];
const SKIN = '#f3b9a4', heart = (x, y, z) => ['ball', [0.028, 6], '#e5274c', [x, y, z]];
function shape(kind, v) {
  const [a, b, c] = COL[v % COL.length];
  if (kind === 'bird') return {
    body: [['ball', [0.19], a, [0, 0.2, 0], [0, 0, 0.35], [1.2, 0.95, 0.95]], ['ball', [0.15], b, [0.06, 0.16, 0], [0, 0, 0.35], [1.05, 0.95, 0.95]], ['box', [0.24, 0.03, 0.12], c, [-0.27, 0.17, 0], [0, 0, -0.25]]],
    bare: [['ball', [0.165], SKIN, [0, 0.2, 0], [0, 0, 0.35], [1.15, 0.9, 0.9]], ['ball', [0.168], '#ffffff', [-0.045, 0.165, 0], [0, 0, 0.35], [0.95, 0.72, 0.98]], ...[[-0.05, 0.2, 0.165], [0.05, 0.13, 0.15], [-0.05, 0.2, -0.165], [0.05, 0.13, -0.15], [-0.19, 0.17, 0.05]].map((p) => heart(...p))],
    head: [['ball', [0.135], a], ['cone', [0.05, 0.14, 8], '#f29a2e', [0.17, -0.01, 0], [0, 0, -Math.PI / 2]], ['cone', [0.04, 0.12, 6], c, [-0.04, 0.15, 0], [0, 0, 0.5]], ...eyes(0.075, 0.04, 0.08, 0.048)], headAt: [0.15, 0.4, 0],
    wing: [['ball', [0.16, 10], c, [-0.05, 0, 0.15], [0, 0.3, 0], [0.75, 0.13, 1.15]], ['ball', [0.12, 8], a, [-0.09, 0, 0.27], [0, 0.5, 0], [0.7, 0.12, 1]]], wingAt: [0, 0.25, 0.13], legs: [0.05, 0.1, 0.06, '#e58a2b', 0.1],
  };
  if (kind === 'duck' || kind === 'goose') {
    const g = kind === 'goose', w = g ? '#f7f6f1' : v % 2 ? '#8a6748' : '#d9d2c4', k = g ? 1.35 : 1, hd = g ? '#f7f6f1' : v % 2 ? '#7a5a3e' : '#1f7a4d', L = g ? 0.42 : 0.14;
    return {
      body: [['ball', [0.24 * k], w, [0, 0.27 * k, 0], [0, 0, 0.12], [1.35, 0.85, 0.95]], ['cone', [0.12 * k, 0.26 * k, 8], g ? '#e9e6dc' : '#5b4634', [-0.35 * k, 0.36 * k, 0], [0, 0, 1.1]], ...(g ? [] : [['ball', [0.17], '#8f5a3c', [0.16, 0.27, 0]]])],
      bare: [['ball', [0.21 * k], SKIN, [0, 0.27 * k, 0], [0, 0, 0.12], [1.3, 0.8, 0.9]], ['ball', [0.215 * k], '#8fd0ff', [-0.07 * k, 0.24 * k, 0], [0, 0, 0.12], [1.02, 0.72, 0.95]], ...[-1, 1].flatMap((s) => [heart(-0.08 * k, 0.28 * k, 0.2 * k * s), heart(0.06 * k, 0.22 * k, 0.185 * k * s)])],
      head: [['tube', [0.055 * k, 0.075 * k, L + 0.1, 9], hd, [-0.03, -L / 2, 0], [0, 0, 0.12]], ...(g ? [] : [['ring', [0.065, 0.018], '#ffffff', [-0.03, -0.12, 0], [Math.PI / 2, 0, 0]]]), ['ball', [0.12 * k], hd, [0, 0.04, 0]], ['box', [0.17 * k, 0.035, 0.11 * k], '#f0922b', [0.16 * k, 0.015, 0]], ['box', [0.14 * k, 0.025, 0.1 * k], '#d97b1c', [0.15 * k, -0.025, 0]], ...eyes(0.07 * k, 0.085 * k, 0.075 * k, 0.04 * k), ...(g ? [-1, 1].map((s) => ['box', [0.09, 0.022, 0.03], '#3a3a3a', [0.1, 0.18, 0.08 * s], [0.5 * s, 0, -0.45]]) : [])], headAt: [0.24 * k, 0.5 * k + (g ? 0.42 : 0.1), 0],
      wing: [['ball', [0.2 * k, 10], g ? '#e6e3d9' : '#6d5239', [-0.06, -0.03, 0.05], [0.3, 0, 0], [1.15, 0.65, 0.28]]], wingAt: [0, 0.33 * k, 0.19 * k], legs: [0.02, 0.16 * k, 0.09 * k, '#f0922b', 0.13],
    };
  }
  const f = ['#b08a63', '#efe9df', '#8f8a86', '#c9a074'][v % 4];
  return {
    body: [['ball', [0.2], f, [-0.03, 0.22, 0], [0, 0, 0.2], [1.25, 1, 0.95]], ['ball', [0.085], '#ffffff', [-0.28, 0.25, 0]], ['ball', [0.13], '#f7efe2', [0.1, 0.17, 0]]],
    bare: [['ball', [0.17], SKIN, [-0.03, 0.22, 0], [0, 0, 0.2], [1.2, 0.95, 0.9]], ['ball', [0.176], '#ffe25e', [-0.09, 0.19, 0], [0, 0, 0.2], [0.95, 0.75, 0.95]], heart(-0.08, 0.24, 0.165), heart(-0.08, 0.24, -0.165)],
    head: [['ball', [0.145], f], ['ball', [0.07], '#f7efe2', [0.1, -0.045, 0]], ['ball', [0.022, 6], '#e8778c', [0.165, -0.02, 0]], ['box', [0.02, 0.05, 0.05], '#ffffff', [0.155, -0.09, 0]], ...[-1, 1].flatMap((s) => [['pill', [0.042, 0.22, 8], f, [-0.05, 0.24, 0.065 * s], [0.18 * s, 0, 0.2]], ['pill', [0.022, 0.18, 6], '#f0a9b0', [-0.022, 0.245, 0.068 * s], [0.18 * s, 0, 0.2]]]), ...eyes(0.085, 0.045, 0.085, 0.042)], headAt: [0.2, 0.4, 0],
    wing: [['pill', [0.045, 0.1, 6], f, [0.02, -0.04, 0], [0, 0, 0.5]]], wingAt: [0.12, 0.14, 0.09], legs: [-0.1, 0.08, 0.1, f, 0.16],
  };
}
export function buildCritter(kind, v) {
  const s = shape(kind, v), k = kind + (v % 20), mat = paint(), root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt); tilt.position.y = MID[kind];
  const at = (n, p) => { const g = new THREE.Group(); g.position.set(p[0], p[1] - MID[kind], p[2]); g.add(mesh(n, mat)); tilt.add(g); return g; };
  const body = at(once(k + 'b', () => s.body), [0, 0, 0]), bare = at(once(kind + 'n', () => s.bare), [0, 0, 0]), head = at(once(k + 'h', () => s.head), s.headAt), wL = at(once(k + 'w', () => s.wing), s.wingAt), wR = at(once(k + 'w', () => s.wing), [s.wingAt[0], s.wingAt[1], -s.wingAt[2]]); wR.scale.z = -1;
  const [lx, ly, lz, lc, lf] = s.legs, leg = once(k + 'l', () => [['tube', [0.016, 0.016, ly, 5], lc, [0, -ly / 2, 0]], ['box', [lf, 0.02, 0.06], lc, [lf * 0.3, -ly + 0.01, 0]]]), l1 = at(leg, [lx, ly, lz]), l2 = at(leg, [lx, ly, -lz]);
  bare.visible = false; if (kind === 'bird') root.scale.setScalar(1.15);
  let ph = Math.random() * 9;
  return { root, mat, tilt, pose(dt, c, t) { // c: { st, y, gy, sp, f }
    const fly = c.st === 2, tum = c.st === 3, air = c.air; ph += dt * (fly || (air && kind !== 'rabbit') ? 24 : 5 + c.sp * 5);
    body.visible = !(c.f & 1); bare.visible = !!(c.f & 1); mat.color.set(c.f & 2 ? '#2b2624' : '#ffffff');
    const step = Math.sin(ph) * clamp(c.sp * 0.6, 0, 0.9), swim = c.st === 7;
    l1.rotation.z = fly ? 1.2 : step; l2.rotation.z = fly ? 1.2 : -step; l1.visible = l2.visible = !swim;
    if (kind === 'bird') { const fold = fly || tum || (c.f & 4 && c.st !== 4); wL.rotation.x = fold ? -Math.sin(ph) * 1.1 - 0.1 : 1.15; wR.rotation.x = -wL.rotation.x; } else if (kind !== 'rabbit') { const o = tum || fly || c.f & 4 ? -1 - Math.sin(ph * 3) * 0.7 : 0; wL.rotation.x = o; wR.rotation.x = -o; }
    if (tum) { tilt.rotation.z -= dt * 13; tilt.rotation.x += dt * 6; } else if (c.st === 4) { tilt.rotation.set(Math.sin(t * 6) * 0.25, 0, Math.cos(t * 6) * 0.25); head.rotation.set(Math.sin(t * 9) * 0.4, t * 5 % 6.28 > 3 ? 0.4 : -0.4, 0); }
    else { tilt.rotation.x = kind === 'duck' || kind === 'goose' ? Math.sin(ph) * clamp(c.sp * 0.1, 0, 0.16) : 0; tilt.rotation.z = fly ? 0.15 : 0; head.rotation.set(0, Math.sin(t * 0.9 + v) * 0.4, c.st === 9 ? -0.8 + Math.sin(t * 14) * 0.3 : c.f & 4 && kind === 'goose' ? -0.5 : 0); }
    tilt.position.y = MID[kind] + (kind === 'rabbit' && !tum ? Math.abs(Math.sin(ph * 0.7)) * clamp(c.sp * 0.12, 0, 0.35) : 0) - (swim ? 0.16 : 0);
  } };
}

// ---- things to hold: the grip is at the origin, the thing points along -z
export const ITEMS = {
  fist: { name: 'Vuisten', cd: 0.34, reach: 2.4 }, bat: { name: 'Knuppel', cd: 0.72, reach: 3.1 }, gun: { name: 'Pistool', cd: 0.28, mag: 8 }, flame: { name: 'Vlammenwerper', mag: 100 },
  chick: { name: 'Rubberen kip', cd: 0.42, reach: 2.8 }, bread: { name: 'Brood', cd: 0.6 }, gold: { name: 'Gouden kip', cd: 0.42, reach: 3.2 },
};
export const ORDER = ['fist', 'bat', 'gun', 'flame', 'chick', 'bread', 'gold'], LOOT = ['', 'bat', 'gun', 'flame', 'chick', 'bread'];
const kip = (a, b, c) => [['ball', [0.075], a, [0, 0, -0.42], [0, 0, 0], [0.9, 0.9, 1.7]], ['tube', [0.03, 0.045, 0.24, 8], a, [0, 0, -0.2], [Math.PI / 2, 0, 0]], ['ball', [0.052], a, [0, 0, -0.06]], ['cone', [0.022, 0.07, 6], b, [0, -0.06, -0.05], [Math.PI, 0, 0]], ['ball', [0.022, 6], c, [0, 0.05, -0.06]], ['ball', [0.02, 6], c, [0, 0.045, -0.095]], ...[-1, 1].flatMap((s) => [['ball', [0.012, 6], '#111111', [0.045 * s, -0.012, -0.06]], ['tube', [0.013, 0.013, 0.17, 5], b, [0.035 * s, 0, -0.6], [Math.PI / 2, 0, 0]], ['ball', [0.05, 8], a, [0.075 * s, 0, -0.42], [0, 0, 0], [0.3, 0.7, 1.5]]])];
const TOOLS = {
  bat: () => [['tube', [0.024, 0.021, 0.3, 10], '#2f2a28', [0, 0, -0.03], [Math.PI / 2, 0, 0]], ['ball', [0.032, 8], '#c98f4e', [0, 0, 0.13]], ['tube', [0.024, 0.052, 0.4, 12], '#d29a58', [0, 0, -0.37], [Math.PI / 2, 0, 0]], ['tube', [0.052, 0.058, 0.32, 12], '#c98f4e', [0, 0, -0.73], [Math.PI / 2, 0, 0]], ['ball', [0.058], '#c98f4e', [0, 0, -0.89], [0, 0, 0], [1, 1, 0.6]], ['tube', [0.0545, 0.0565, 0.03, 12], '#c0392b', [0, 0, -0.62], [Math.PI / 2, 0, 0]]],
  gun: () => [['box', [0.034, 0.045, 0.21], '#30343a', [0, 0.075, -0.07]], ['box', [0.03, 0.03, 0.17], '#1f2226', [0, 0.04, -0.06]], ['box', [0.03, 0.12, 0.05], '#6b4530', [0, -0.01, 0.01], [-0.2, 0, 0]], ['tube', [0.011, 0.011, 0.03, 8], '#0c0d0f', [0, 0.078, -0.185], [Math.PI / 2, 0, 0]], ['ring', [0.022, 0.005], '#1f2226', [0, 0.012, -0.05], [0, Math.PI / 2, 0]], ['box', [0.006, 0.012, 0.012], '#ff6a2b', [0, 0.103, -0.165]], ...[0, 1, 2, 3].map((i) => ['box', [0.036, 0.03, 0.005], '#1a1c1f', [0, 0.08, 0 + i * 0.01]])],
  flame: () => [['tube', [0.02, 0.02, 0.62, 10], '#59626b', [0, 0.05, -0.32], [Math.PI / 2, 0, 0]], ['tube', [0.05, 0.03, 0.1, 12], '#2c3035', [0, 0.05, -0.66], [Math.PI / 2, 0, 0]], ['pill', [0.075, 0.26, 12], '#d5432e', [0, -0.05, -0.2], [Math.PI / 2, 0, 0]], ['tube', [0.077, 0.077, 0.05, 14], '#f1c232', [0, -0.05, -0.2], [Math.PI / 2, 0, 0]], ['box', [0.03, 0.12, 0.045], '#23272b', [0, -0.03, 0.02], [-0.2, 0, 0]], ['ring', [0.045, 0.01], '#c7a34a', [0, 0.02, -0.45], [0, Math.PI / 2, 0]], ['ball', [0.018, 6], '#59c7ff', [0, 0.012, -0.7]]],
  chick: () => kip('#f7d13d', '#f08a24', '#e0362c'), gold: () => [['ball', [0.001, 4], '#ffffff'], ...kip('#ffcf3a', '#ff9d1c', '#ff5a3c')],
  bread: () => [['pill', [0.055, 0.2, 10], '#c98a45', [0, 0.02, -0.14], [Math.PI / 2, 0, 0], [1, 1, 0.85]], ...[0, 1, 2].map((i) => ['box', [0.08, 0.012, 0.018], '#f2d9a2', [0, 0.068, -0.07 - i * 0.07], [0, 0.4, 0]])],
};
const toolMat = paint({ roughness: 0.5 }), goldMat = paint({ roughness: 0.22, metalness: 0.75 });
export const tool = (id) => { if (!TOOLS[id]) return new THREE.Group(); const m = mesh(once('t' + id, TOOLS[id]), id === 'gold' ? goldMat : toolMat); return m; };

// ---- people look along -z, feet at the origin
const LOOKS = {
  player: (c) => ({ shirt: c, pants: '#3a5273', hair: '#5a3a22', skin: '#f0c19c', cap: c }),
  oma: () => ({ shirt: '#9a6bb5', pants: '#7b5296', hair: '#d9d9de', skin: '#f2cdb4', bun: 1, skirt: 1, bag: '#7a2f3c' }), jogger: () => ({ shirt: '#ff7d3b', pants: '#262b36', hair: '#2b1b12', skin: '#a86c48', band: '#ffffff' }), wachter: () => ({ shirt: '#4e6b3c', pants: '#4a4032', hair: '#7a4c28', skin: '#efbf9b', hat: '#54452f', snor: 1 }),
};
export const NPCS = [['oma', 'Oma Truus'], ['jogger', 'Jogger Kees'], ['wachter', 'Boswachter Bas']];
export function buildPerson(look, color) {
  const o = LOOKS[look](color), mat = paint(), root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt); tilt.position.y = 0.92;
  const grp = (parent, parts, p) => { const g = new THREE.Group(); g.position.set(...p); if (parts) g.add(mesh(parts, mat)); parent.add(g); return g; };
  const torso = grp(tilt, [['pill', [0.2, 0.3, 14], o.shirt, [0, 0.27, 0], [0, 0, 0], [1.05, 1, 0.78]], ['tube', [0.07, 0.08, 0.12, 10], o.skin, [0, 0.62, 0]], ...(o.skirt ? [['cone', [0.36, 0.62, 16], o.pants, [0, -0.1, 0]]] : [])], [0, 0, 0]);
  const hipP = [['ball', [0.2, 12], o.pants, [0, 0.02, 0], [0, 0, 0], [1.02, 0.75, 0.8]]], hipB = [['ball', [0.205, 12], '#ffffff', [0, 0.01, 0], [0, 0, 0], [1.03, 0.78, 0.82]], ...[[-0.1, 0.03, -0.155], [0.08, -0.03, -0.165], [0.1, 0.05, 0.15], [-0.07, 0, 0.17], [0.19, 0, 0], [-0.2, 0.01, 0]].map(([x, y, z]) => ['ball', [0.032, 6], '#e5274c', [x, y, z]])];
  const hip1 = grp(tilt, hipP, [0, 0, 0]), hip2 = grp(tilt, hipB, [0, 0, 0]);
  const head = grp(torso, [['ball', [0.185, 18], o.skin, [0, 0.1, 0], [0, 0, 0], [0.95, 1.08, 0.98]], ['ball', [0.193, 16], o.hair, [0, 0.145, 0.035], [0, 0, 0], [0.97, 0.98, 0.95]], ['ball', [0.036, 8], o.skin, [0, 0.07, -0.19]], ...[-1, 1].flatMap((s) => [['ball', [0.038, 10], '#ffffff', [0.068 * s, 0.12, -0.155]], ['ball', [0.021, 8], '#22201f', [0.068 * s, 0.122, -0.183]], ['box', [0.06, 0.014, 0.02], o.hair, [0.068 * s, 0.182, -0.172], [0, 0, 0.12 * s]], ['ball', [0.035, 8], o.skin, [0.18 * s, 0.09, 0]]]), ['box', [0.08, 0.014, 0.012], '#8a3b35', [0, 0.005, -0.172]],
    ...(o.cap ? [['ball', [0.2, 16], o.cap, [0, 0.2, 0.01], [0, 0, 0], [1.02, 0.82, 1.04]], ['box', [0.24, 0.02, 0.17], o.cap, [0, 0.21, -0.23], [0.12, 0, 0]]] : []), ...(o.bun ? [['ball', [0.09, 10], o.hair, [0, 0.33, 0.05]], ...[-1, 1].map((s) => ['ring', [0.05, 0.007], '#333333', [0.068 * s, 0.115, -0.19]])] : []), ...(o.band ? [['ring', [0.183, 0.022], o.band, [0, 0.2, 0], [1.5, 0, 0]]] : []), ...(o.snor ? [['pill', [0.022, 0.1, 6], o.hair, [0, 0.032, -0.185], [0, 0, 1.57]]] : []), ...(o.hat ? [['tube', [0.32, 0.32, 0.025, 20], o.hat, [0, 0.24, 0]], ['tube', [0.14, 0.19, 0.17, 14], o.hat, [0, 0.33, 0]]] : [])], [0, 0.68, 0]);
  const limb = (p, u, lo, x, y) => { const a = grp(p, u, [x, y, 0]), b = grp(a, lo, [0, -u.len, 0]); return [a, b]; };
  const arm = (s) => { const u = [['ball', [0.085, 10], o.shirt], ['tube', [0.075, 0.06, 0.27, 10], o.shirt, [0, -0.14, 0]]]; u.len = 0.28; return limb(torso, u, [['tube', [0.05, 0.042, 0.24, 9], o.skin, [0, -0.12, 0]], ['ball', [0.068, 10], o.skin, [0, -0.27, 0]]], 0.265 * s, 0.47); };
  const legs = (c, sk) => [-1, 1].map((s) => { const u = [['tube', [0.1, 0.08, 0.42, 10], c, [0, -0.2, 0]], ['ball', [0.08, 8], c, [0, -0.41, 0]]]; u.len = 0.42; return limb(tilt, u, [['tube', [0.078, 0.062, 0.38, 10], c, [0, -0.19, 0]], ['ball', [0.09, 10], sk || '#e9e6e0', [0, -0.42, -0.05], [0, 0, 0], [0.8, 0.6, 1.5]], ...(sk ? [['ring', [0.08, 0.035], o.pants, [0, -0.33, 0], [1.57, 0, 0]]] : [])], 0.105 * s, -0.03); });
  const [[aL, fL], [aR, fR]] = [arm(-1), arm(1)], A = legs(o.pants), B = legs(o.skin, '#e9e6e0');
  const hand = new THREE.Group(); hand.position.set(0, -0.27, 0); hand.rotation.x = -Math.PI / 2; fR.add(hand); let held = null, heldId = ''; if (o.bag) hand.add(mesh([['box', [0.1, 0.24, 0.3], o.bag, [0, 0, -0.3]], ['ring', [0.09, 0.014], o.bag, [0, 0, -0.12], [0, 1.57, 0]], ['box', [0.11, 0.03, 0.06], '#e2b23a', [0, 0, -0.17]]], mat));
  let ph = 0, sw = 9;
  return { root, mat, head, hand, tilt, hold(id) { if (id === heldId) return; heldId = id; if (held) hand.remove(held); held = tool(id); hand.add(held); }, swing() { sw = 0; }, dispose() { root.removeFromParent(); mat.dispose(); },
    pose(dt, s, t) { // s: { st: 0 normal 1 tumble 2 swim 3 dance 4 dizzy, sp, f, pitch, w, fire }
      ph += dt * (2 + s.sp * 1.75); sw += dt; mat.color.set(s.f & 2 ? '#3a3230' : '#ffffff'); const nak = !!(s.f & 1); hip1.visible = !nak; hip2.visible = nak; for (const [u] of A) u.visible = !nak; for (const [u] of B) u.visible = nak;
      const a = clamp(s.sp * 0.17, 0, 0.95), S = Math.sin(ph), L = nak ? B : A; let l = [S * a, -S * a], k = [Math.max(0, -Math.cos(ph)) * a * 1.4, Math.max(0, Math.cos(ph)) * a * 1.4], al = [-S * a * 0.9, 0.12, 0.25 + a * 0.6], ar = [S * a * 0.9, -0.12, 0.25 + a * 0.6]; tilt.position.y = 0.92 - (s.sp > 0.3 ? Math.abs(S) * 0.03 : 0); let tz = 0, tx = -clamp(s.sp * 0.02, 0, 0.14), ty = 0;
      const w = s.w || 'fist'; if (w === 'gun' || w === 'flame') { ar = [1.5 + (s.pitch || 0), 0, 0.02]; if (w === 'flame') al = [1.15 + (s.pitch || 0), 0.55, 0.35]; } else if (w !== 'fist') ar = [0.75 + S * a * 0.3, -0.05, 0.75];
      if (sw < 0.4) { const q = Math.sin(clamp(sw / 0.4, 0, 1) * Math.PI); if (w === 'fist') { ar = [1.55 * q, -0.1 * q, 1.4 * (1 - q)]; ty = 0.35 * q; } else { const c = clamp(sw / 0.3, 0, 1); ar = [lerp(2.7, 0.5, c * c), lerp(0.7, -0.6, c), 0.15]; ty = lerp(-0.7, 0.7, c); } }
      if (s.st === 1) { tilt.rotation.x -= dt * 11; tilt.rotation.z += dt * 3; al = [Math.sin(t * 23) * 1.5, 1.6, 0.3]; ar = [Math.cos(t * 21) * 1.5, -1.6, 0.3]; l = [Math.sin(t * 19), Math.cos(t * 17)]; k = [0.8, 0.5]; }
      else { if (s.st === 2) { tx = -1.15; tilt.position.y = 0.95; al = [2.2 + Math.sin(t * 5), 0.5, 0.2]; ar = [2.2 - Math.sin(t * 5), -0.5, 0.2]; l = [Math.sin(t * 9) * 0.4, -Math.sin(t * 9) * 0.4]; }
        if (s.st === 3) { const b = t * 9; tilt.position.y = 0.92 - Math.abs(Math.sin(b)) * 0.1; tz = Math.sin(b) * 0.2; ty = Math.sin(b / 2) * 0.7; al = [Math.sin(b) > 0 ? 2.8 : 0.5, 0.5, 0.3]; ar = [Math.sin(b) > 0 ? 0.5 : 2.8, -0.5, 0.3]; l = [Math.max(0, Math.sin(b)) * 0.7, Math.max(0, -Math.sin(b)) * 0.7]; k = [l[0] * 1.6, l[1] * 1.6]; }
        if (s.st === 4) { tx = Math.sin(t * 7) * 0.16; tz = Math.cos(t * 7) * 0.16; al = [0.3, 0.6, 0.5]; ar = [0.3, -0.6, 0.5]; }
        tilt.rotation.set(tx, 0, tz); }
      torso.rotation.y = ty; head.rotation.x = clamp(s.pitch || 0, -0.7, 0.7) + (s.st === 2 ? 0.9 : 0);
      aL.rotation.set(al[0], 0, -al[1]); aR.rotation.set(ar[0], 0, -ar[1]); fL.rotation.x = al[2]; fR.rotation.x = ar[2]; L.forEach(([u, lo], i) => { u.rotation.x = l[i]; lo.rotation.x = -k[i]; });
    } };
}
