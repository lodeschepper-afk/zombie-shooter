// The park as data: where one grows up from 6 to 14. x to the right (east), z towards the gate (south).
export const BX = 56, BZ = 60;
export const SHELTERS = [
  { id: 'zuid', name: "Ranger's cabin", x: -17, z: 49, dir: 1, wall: 'wood', lining: 'wood' },
  { id: 'oost', name: 'Tea house', x: 47, z: 17, dir: -1, wall: 'plaster', lining: 'wood' },
  { id: 'noord', name: 'Garden house', x: -46, z: -50, dir: 1, wall: 'brick', lining: 'wood' },
];
export const DOORS = [];
export const inHut = (x, z, m = 0) => SHELTERS.some((s) => Math.abs(x - s.x) < 3.5 + m && Math.abs(z - s.z) < 2.8 + m);

// ---- ground
export const PLAY = { x: 0, z: 0, rx: 18, rz: 15 }, POND = { x: -36, z: -22, rx: 14, rz: 11.5, depth: 0.75, level: -0.22 }, PLAZA = { x: 35, z: -5, r: 9.5 }, SKATE = { x: 38, z: -39, w: 13, d: 11 }, CAROUSEL = { x: 6, z: -43, r: 5.2 }, HILL = { x: -15, z: -31, r: 9, h: 0 }, TREEHOUSE = { x: 19, z: -29, y: 4.4, half: 2.6 };
/** Paths of fine gravel: half width, then the points they pass. */
export const PATHS = [
  [1.9, [0, 62], [0.5, 40], [0, 21]], // from the gate
  [1.5, ...Array.from({ length: 25 }, (_, i) => { const a = i / 24 * Math.PI * 2; return [Math.cos(a) * 21.5, Math.sin(a) * 18.5]; })], // around the playground
  [1.5, [21, -4], [27, -5]], [1.5, [4, -18], [8, -28], [6, -36]], [1.4, [6, -43], [20, -45], [27, -40]], [1.4, [35, -14], [37, -28]], [1.5, [-20, 7], [-30, 9], [-36, 13]], [1.5, [-18, -10], [-24, -18]],
  [1.4, [6, -43], [-12, -47], [-30, -46], [-41, -50]], [1.4, [1, 40], [-6, 46], [-12, 49]], [1.4, [18, 10], [28, 20], [34, 31]], [1.4, [28, 20], [38, 17], [43, 17]], [1.4, [35, 4], [38, 17]], [1.3, [1, 40], [18, 42], [34, 35]], [1.3, [-1, 38], [-14, 35], [-21, 32]],
];
const seg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
/** Distance to the edge of the nearest path, negative on it. */
export const pathAt = (x, z) => { let m = 99; for (const [w, ...p] of PATHS) for (let i = 1; i < p.length; i++) m = Math.min(m, seg(x, z, p[i - 1], p[i]) - w); return m; };
export const oval = (o, x, z) => Math.hypot((x - o.x) / o.rx, (z - o.z) / o.rz); // 1 on the edge

// ---- what stands where: [kind, x, z, quarter turns, y, free angle]
export const PROPS = [
  // playground
  ['tower', -7, -5, 0], ['slide', 9, -7, 1], ['arch', 0.5, 6.5, 0], ['swing', -13, 3.5, 0], ['swing', -10.6, 8.6, 1], ['croc', 1.5, -11.6, 0], ['sandbox', 11.5, 3.2, 0], ['seesaw', -3.2, -0.6, 1], ['seesaw', 6.6, -1.2, 0],
  ['dog', -14, -3, 0, 0, 0.6], ['pony', -12.8, -5, 0, 0, 1.2], ['bug', -14.4, -1, 0, 0, 0.2], ['tire', 7.4, 10.2, 0], ['tire', -5.6, 11.4, 1], ['kidbike', 4.6, 2.2, 0, 0, 1.1], ['kidbike', 16.4, 5.4, 0, 0, 2.6],
  ['board', 4, 23.4, 0], ['bench', -8, 16.9, 0], ['bench', 9, 17, 0], ['bench', -20.4, -13.6, 1], ['bench', 24.2, 6, 1],
  // fountain and food
  ['fountain', 35, -5, 0], ['truck', 45.5, -9, 0], ['cart', 40.5, 2.5, 0], ['kiosk', 30, 6.4, 0], ['bench', 28.6, -11.4, 1], ['bench', 41.4, -13.4, 0], ['bench', 27.4, 0.6, 1], ['picnic', 48, 1.6, 1],
  // skating
  ['ramp', 29.5, -39, 1], ['ramp', 46.8, -39, 3], ['hoop', 38, -29.6, 0], ['hoop', 38, -48.6, 2], ['tire', 33, -47.8, 0], ['tire', 43.6, -30.4, 1], ['bench', 32, -28.6, 0], ['dixi', 50.6, -27.4, 0], ['dixi', 52.4, -27.4, 0],
  // carousel, pond
  ['bench', -3, -40, 1], ['bench', 14.4, -47, 1], ['shelter', -8, -52, 0], ['dock', -25.8, -24, 1, -2.86], ['boat', -39, -17, 0, -0.42, 0.5], ['bench', -25, -13.6, 0], ['bench', -46, -9.4, 0], ['stump', -22.6, -31, 0], ['stump', -49.6, -33, 0],
  // picnic field
  ['gazebo', 37, 38, 0], ['picnic', 26, 31, 0], ['picnic', 28, 44, 1], ['picnic', 46, 32, 1], ['stump', 21, 50, 0], ['cart', 44.6, 47, 1], ['dixi', 9, 50, 0], ['dixi', 10.8, 50, 0],
  // gate, lamps, the way to the maze
  ['hedge', -19.4, 31, 0], ['shelter', 7.4, 45.4, 3],
  ...[[2.9, 52], [-2.4, 41], [3, 30], [-23.4, 2], [23.6, -9.4], [-17.8, 14.6], [17.4, 15.2], [5.6, -24], [30.4, 14.4], [42.6, 21.4], [-8, -45], [26, -46.8], [30, 39], [27, -4.4 + 9.4], [-30, 6.6]].map(([x, z], i) => ['lamp', x, z, i & 3]),
];
/** Own collision for what can be climbed, instead of the coarse boxes of the model: [x0, x1, y0, y1, z0, z1]. slide: where one glides, at x, as [z, y]. */
export const CLIMB = {
  slide: {
    c: [...Array.from({ length: 10 }, (_, i) => [1.95 - (i + 1) * 0.275, 1.95 - i * 0.275, 0, 0.275 * (i + 1), -3, -1.95]), [-1.98, -0.78, 2.55, 2.84, -3.1, -1.75], ...[[-1.88, -3.12], [-0.88, -3.12], [-1.88, -1.88], [-0.88, -1.88]].map(([x, z]) => [x - 0.08, x + 0.08, 0, 3.7, z - 0.08, z + 0.08])],
    thin: [[-1.98, -1.92, 2.84, 3.7, -3.1, -1.8], [-1.98, -0.8, 2.84, 3.7, -3.14, -3.08], ...Array.from({ length: 5 }, (_, i) => { const x = 1.95 - i * 0.55, y = 0.55 * (i + 1) - 0.2; return [[x - 0.55, x, y, y + 1, -3.12, -3.06], [x - 0.55, x, y, y + 1, -1.92, -1.86]]; }).flat()],
    under: [[-1.75, -1.05, 0, 2, -1.6, -0.4], [-1.75, -1.05, 0, 1.2, -0.4, 1]],
    slide: { x: -1.4, pts: [[-1.85, 2.84], [-1.4, 2.74], [-1.1, 2.63], [-0.8, 2.43], [-0.5, 2.13], [-0.2, 1.88], [0.1, 1.76], [0.4, 1.69], [0.7, 1.61], [1, 1.44], [1.3, 1.13], [1.6, 0.86], [1.9, 0.71], [2.2, 0.64], [2.5, 0.59], [2.8, 0.48], [3.15, 0.35]] },
  },
  tower: {
    c: [[-1.02, 1.02, 1.7, 1.87, 0, 2.15], [-1.02, 1.02, 0, 0.25, 0, 0.14], [-1.02, 1.02, 0, 0.25, 2.02, 2.15], [-1.02, -0.88, 0, 0.25, 0, 2.15], [0.88, 1.02, 0, 0.25, 0, 2.15], ...[[-0.92, 0.1], [0.92, 0.1], [-0.92, 2.05], [0.92, 2.05]].map(([x, z]) => [x - 0.1, x + 0.1, 0, 3.9, z - 0.1, z + 0.1]), [-1.3, 1.3, 4, 4.7, -0.25, 2.4]],
    thin: [[-1, -0.94, 1.87, 2.9, 0.1, 2.05], [0.94, 1, 1.87, 2.9, 0.1, 2.05], [0.45, 0.95, 1.87, 2.9, 0.02, 0.08], [-0.95, -0.45, 1.87, 2.9, 0.02, 0.08], [0.4, 0.95, 1.87, 2.9, 2.07, 2.13], [-0.95, -0.4, 1.87, 2.9, 2.07, 2.13]],
    under: [[-0.4, 0.4, 0, 1.2, -1.5, -0.3]],
    slide: { x: 0, pts: [[0.05, 1.87], [-0.2, 1.87], [-0.5, 1.84], [-0.8, 1.63], [-1.1, 1.42], [-1.4, 1.35], [-1.7, 1.19], [-2, 0.77], [-2.3, 0.58], [-2.6, 0.56], [-2.9, 0.47], [-3.2, 0.35]] },
    ladder: { x: 0, z: 2.32, y: 1.87 },
  },
};
/** Built by hand: a clubhouse with a roof to stand on and a watchtower. */
export const CLUB = { x: -32.5, z: 0, w: 8.4, d: 6 }, WATCH = { x: 20.5, z: 46, y: 4.7, half: 1.9 };
export const TRAMPS = [[12.6, 9.4], [-7.4, 3.4], [-17.2, 22]], SPINNER = [2.6, 1.2], BUSHES = [[-26, 22, 0], [22, -20, 1], [16, 26, 0], [-9, 26, 1], [50, -46, 0], [-50, 8, 1], [26, 54, 0], [-34, -38, 1], [52, 48, 0], [-6, -29, 1]];

// ---- hedge maze: cells of 3 m, the same for everybody
export const MAZE = { x0: -47.5, z0: 17, n: 9, m: 9, s: 3.1, t: 0.7, h: 2.15 };
export const HEDGES = (() => {
  const { x0, z0, n, m, s } = MAZE; let q = 4711; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
  const V = Array.from({ length: n + 1 }, () => new Uint8Array(m).fill(1)), H = Array.from({ length: m + 1 }, () => new Uint8Array(n).fill(1)), seen = new Set(['0,0']), st = [[0, 0]]; // V[i][j]: wall left of column i
  const open = (i, j, a, b) => { if (a) V[Math.max(i, i + a)][j] = 0; else H[Math.max(j, j + b)][i] = 0; };
  while (st.length) { const [i, j] = st[st.length - 1], o = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => i + a >= 0 && i + a < n && j + b >= 0 && j + b < m && !seen.has((i + a) + ',' + (j + b))); if (!o.length) { st.pop(); continue; } const [a, b] = o[Math.floor(rnd() * o.length)]; open(i, j, a, b); seen.add((i + a) + ',' + (j + b)); st.push([i + a, j + b]); }
  for (let k = 0; k < 16; k++) { const i = 1 + Math.floor(rnd() * (n - 2)), j = 1 + Math.floor(rnd() * (m - 2)); if (rnd() < 0.5) V[i][j] = 0; else H[j][i] = 0; } // loops: nobody gets caught in a dead end too often
  const c = n >> 1; V[c][c] = V[c + 1][c] = H[c][c] = H[c + 1][c] = 0; V[c][c - 1] = V[c + 1][c + 1] = 0; // the clearing in the middle
  V[n][4] = 0; H[0][3] = 0; H[m][6] = 0; V[0][2] = 0; // four ways in
  const out = []; for (let i = 0; i <= n; i++) for (let j = 0; j < m; j++) if (V[i][j]) { let e = j; while (e + 1 < m && V[i][e + 1]) e++; out.push([x0 + i * s, z0 + j * s, x0 + i * s, z0 + (e + 1) * s]); j = e; }
  for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) if (H[j][i]) { let e = i; while (e + 1 < n && H[j][e + 1]) e++; out.push([x0 + i * s, z0 + j * s, x0 + (e + 1) * s, z0 + j * s]); i = e; }
  return out;
})();
export const MAZE_MID = [MAZE.x0 + MAZE.s * 4.5, MAZE.z0 + MAZE.s * 4.5];

// ---- supplies
const [mx, mz] = MAZE_MID;
export const spots = [
  ['ammo', 2.6, 27, 0.4], ['ammo', -7, -9.6, 0.2], ['medkit', 11.5, 3.2, 0.4], ['ammo', 15, -9, 1.2], ['medkit', -12, 12.4, 0.8], ['ammo', 7, 13, 2.1], ['medkit', -16, -9, 0.3],
  ['medkit', 31, 9.6, 0.4], ['ammo', 41, -8.6, 1.1], ['medkit', 26.6, 31, 0.3], ['ammo', 37, 38, 0.6], ['medkit', 46, 33, 1.3], ['ammo', 24, 47, 0.2], ['ammo', 36, -39, 0.7], ['medkit', 40.4, -33, 1.8], ['ammo', 48, -48, 0.3],
  ['medkit', 0, -49.6, 0.4], ['ammo', 10, -36.4, 1.4], ['medkit', -22, -29.6, 0.6], ['ammo', -20.4, -40, 0.5], ['medkit', -47, -6, 0.9], ['ammo', -52, -16, 0.2], ['ammo', -28, 6, 1.9], ['medkit', -50, 12, 0.4], ['ammo', -20, 42, 0.7], ['medkit', 12, 36, 0.1],
  ['ammo', mx + 0.8, mz, 0.3], ['medkit', mx - 9.3, mz - 6.2, 0.3], ['ammo', mx + 6.2, mz + 9.3, 1.2], ['ammo', 52, 8, 0.6], ['medkit', 51, -20, 0.7], ['ammo', -36, -44, 0.6],
  ['medkit', CLUB.x - 3, CLUB.z - 1.8, 0.6], ['ammo', CLUB.x + 0.6, CLUB.z - 2.1, 0.2], ['ammo', CLUB.x - 2.6, CLUB.z + 1, 1.1, null, 4.5], ['ammo', WATCH.x + 1.1, WATCH.z + 1, 0.4, null, 6.4], ['medkit', WATCH.x - 1.1, WATCH.z + 1, 1.4, null, 6.4],
  // for whoever dares: the middle of the maze, the treehouse, the end of the dock, the carousel
  ['life', mx - 0.6, mz + 0.4, 0.3], ['life', TREEHOUSE.x - 1.5, TREEHOUSE.z + 1.4, 0.3, null, 6], ['ammo', TREEHOUSE.x + 1.6, TREEHOUSE.z - 1.6, 0.9, null, 6], ['life', -29.4, -24, 0.2, null, 1.6], ['life', CAROUSEL.x + 2.2, CAROUSEL.z + 2.6, 0.7], ['life', 53, 55, 0.7], ['life', -53, -36, 0.4],
];
export const PLACES = [[CLUB.x - 1.4, CLUB.z], [CLUB.x + 2, CLUB.z + 1.4, 4.5], [WATCH.x, WATCH.z - 1, 6.4], [-7, -9.4], [9.2, 0.2], [0.4, 11.2], [12, 6], [31.4, -1], [47, -4], [30, 10], [38, -39], [29, -35.4], [45, -44], [6, -37.4], [-3, -46], [mx, mz], [mx + 6.2, mz - 3.1], [TREEHOUSE.x + 1.4, TREEHOUSE.z + 1.4, 6], [-25, -24, 1.6], [-44, -35], [37, 34.4], [28, 40.6], [-22, 25], [-50, -42], [50, 26]];
export const SPAWNS = [[-6, -57], [18, -57], [30, -55], [50, -55], [54, -36], [54, -16], [54, 6], [54, 27], [53, 44], [40, 57], [20, 57], [-6, 57], [-30, 57], [-52, 53], [-54, 14], [-54, 2], [-54, -8], [-54, -30], [-52, -42], [-34, -57], [-20, -57], [24, -22], [-22, 16], [25, 24], [-24, -40], [48, 40], [14, 50], [-1, -56]];
