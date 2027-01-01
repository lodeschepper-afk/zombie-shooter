// Ted: the dog of the family. A chocolate brown doodle with golden tips, a white blaze and a long moustache.
// The body is one smooth skin (blended ellipsoids turned into a mesh), covered with a few thousand curved locks of hair.
// Everything is made here in code: no files. Nose points to -z, the origin is on the ground between his paws, units are metres.
import * as THREE from 'three';

const { PI, sin, cos, sqrt, abs, max, min, exp, atan2, acos, hypot, floor } = Math, TAU = PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TIERS = {
  low: { cell: 0.027, locks: 1120, segs: 3, wide: 1.72, long: 1.1, ball: 10, tex: 256 },
  medium: { cell: 0.022, locks: 2550, segs: 3, wide: 1.25, long: 1.03, ball: 14, tex: 512 },
  high: { cell: 0.021, locks: 4500, segs: 4, wide: 1, long: 1, ball: 18, tex: 512 },
};

// ---------------------------------------------------------------- skeleton (rest pose: standing)
const BONES = [
  ['body', null, 0, 0.33, 0], ['chest', 'body', 0, 0.33, -0.06], ['pelvis', 'body', 0, 0.33, 0.08],
  ['neck', 'chest', 0, 0.365, -0.19], ['head', 'neck', 0, 0.475, -0.285], ['jaw', 'head', 0, 0.458, -0.352], ['lids', 'head', 0, 0.508, -0.401],
  ['earL', 'head', -0.082, 0.548, -0.312], ['earL2', 'earL', -0.106, 0.487, -0.312], ['earR', 'head', 0.082, 0.548, -0.312], ['earR2', 'earR', 0.106, 0.487, -0.312],
  ['tail1', 'pelvis', 0, 0.375, 0.255], ['tail2', 'tail1', 0, 0.44, 0.315], ['tail3', 'tail2', 0, 0.515, 0.335], ['tail4', 'tail3', 0, 0.585, 0.31],
  ...[['L', -1], ['R', 1]].flatMap(([s, x]) => [
    ['armF' + s, 'chest', x * 0.07, 0.33, -0.14], ['foreF' + s, 'armF' + s, x * 0.07, 0.205, -0.075], ['pawF' + s, 'foreF' + s, x * 0.07, 0.06, -0.15],
    ['armB' + s, 'pelvis', x * 0.072, 0.33, 0.165], ['foreB' + s, 'armB' + s, x * 0.072, 0.215, 0.105], ['pawB' + s, 'foreB' + s, x * 0.072, 0.11, 0.23]]),
];
const BI = {}; BONES.forEach((b, i) => { BI[b[0]] = i; });
const EYE = [0.0395, 0.508, -0.401], EYE_R = 0.0142, NOSE = [0, 0.4665, -0.474];

// ---------------------------------------------------------------- shape: [tag, bones, k, kind, ...numbers]
// e = ellipsoid (centre, radii, tilt about x), c = cone with round ends (from, to, two radii)
const PRIMS = [];
{
  const e = (tag, bones, k, c, r, tilt = 0) => PRIMS.push({ tag, bones, k, c, r, ct: cos(tilt), st: sin(tilt), R: max(...r) });
  const c = (tag, bones, k, a, b, ra, rb) => PRIMS.push({ tag, bones, k, a, b, ra, rb, l2: (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2 });
  e('torso', { chest: 1 }, 0.04, [0, 0.302, -0.125], [0.1, 0.112, 0.135]);
  e('torso', { chest: 0.5, pelvis: 0.5 }, 0.05, [0, 0.312, 0.03], [0.099, 0.094, 0.15]);
  e('torso', { pelvis: 1 }, 0.05, [0, 0.316, 0.165], [0.1, 0.1, 0.11]);
  e('chest', { chest: 1 }, 0.04, [0, 0.3, -0.205], [0.072, 0.09, 0.065]);
  c('neck', { neck: 0.6, chest: 0.4 }, 0.04, [0, 0.36, -0.185], [0, 0.44, -0.262], 0.078, 0.07);
  e('head', { head: 1 }, 0.035, [0, 0.519, -0.325], [0.09, 0.075, 0.084]);
  e('head', { head: 1 }, 0.03, [0, 0.482, -0.335], [0.08, 0.05, 0.068]);
  c('muz', { head: 1 }, 0.022, [0, 0.478, -0.38], [0, 0.469, -0.447], 0.042, 0.031);
  for (const s of [-1, 1]) {
    const S = s < 0 ? 'L' : 'R', x = s * 0.07;
    e('leg', { ['armF' + S]: 0.6, chest: 0.4 }, 0.035, [x, 0.275, -0.14], [0.052, 0.085, 0.068]);
    c('leg', { ['armF' + S]: 0.35, ['foreF' + S]: 0.65 }, 0.03, [x, 0.21, -0.138], [x, 0.15, -0.142], 0.048, 0.044);
    c('leg', { ['foreF' + S]: 1 }, 0.02, [x, 0.15, -0.142], [x, 0.075, -0.15], 0.043, 0.042);
    e('paw', { ['pawF' + S]: 1 }, 0.02, [x, 0.036, -0.17], [0.043, 0.034, 0.056]);
    e('leg', { ['armB' + S]: 0.85, pelvis: 0.15 }, 0.04, [x * 1.02, 0.26, 0.155], [0.053, 0.1, 0.082], -0.2);
    c('leg', { ['foreB' + S]: 1 }, 0.03, [x, 0.195, 0.155], [x, 0.125, 0.21], 0.05, 0.043);
    c('leg', { ['pawB' + S]: 1 }, 0.02, [x, 0.11, 0.222], [x, 0.055, 0.21], 0.04, 0.041);
    e('paw', { ['pawB' + S]: 1 }, 0.02, [x, 0.036, 0.182], [0.042, 0.034, 0.055]);
  }
  c('tail', { tail1: 1 }, 0.02, [0, 0.365, 0.25], [0, 0.44, 0.315], 0.03, 0.021);
  c('tail', { tail2: 1 }, 0.01, [0, 0.44, 0.315], [0, 0.515, 0.335], 0.021, 0.019);
  c('tail', { tail3: 1 }, 0.01, [0, 0.515, 0.335], [0, 0.585, 0.31], 0.019, 0.016);
  c('tail', { tail4: 1 }, 0.01, [0, 0.585, 0.31], [0, 0.622, 0.262], 0.016, 0.009);
}
function dist(q, x, y, z) {
  if (q.r) { x -= q.c[0]; y -= q.c[1]; z -= q.c[2]; const Y = y * q.ct + z * q.st, Z = z * q.ct - y * q.st, r = q.r, a = x / r[0], b = Y / r[1], c = Z / r[2], k0 = sqrt(a * a + b * b + c * c); if (k0 < 1e-5) return -min(r[0], r[1], r[2]);
    const d = a / r[0], e = b / r[1], f = c / r[2]; return k0 * (k0 - 1) / sqrt(d * d + e * e + f * f); }
  const a = q.a, b = q.b, bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2]; x -= a[0]; y -= a[1]; z -= a[2]; const t = clamp((x * bx + y * by + z * bz) / q.l2, 0, 1);
  return hypot(x - bx * t, y - by * t, z - bz * t) - mix(q.ra, q.rb, t);
}

/** The distance to the skin on a grid, and the skin itself as a smooth mesh (surface nets). */
function skinOf(h, prims = PRIMS, O = [-0.18, -0.03, -0.55], size = [0.36, 0.72, 0.96]) {
  const nx = floor(size[0] / h) + 2, ny = floor(size[1] / h) + 2, nz = floor(size[2] / h) + 2, F = new Float32Array(nx * ny * nz).fill(0.09), id = (i, j, k) => (k * ny + j) * nx + i;
  for (const q of prims) {
    const lo = [0, 0, 0], hi = [0, 0, 0], N = [nx, ny, nz]; for (let a = 0; a < 3; a++) { const A = q.r ? q.c[a] - q.R : min(q.a[a], q.b[a]) - max(q.ra, q.rb), B = q.r ? q.c[a] + q.R : max(q.a[a], q.b[a]) + max(q.ra, q.rb); lo[a] = max(0, floor((A - 0.075 - O[a]) / h)); hi[a] = min(N[a] - 1, floor((B + 0.075 - O[a]) / h) + 1); }
    for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) { const n = id(i, j, k), d = dist(q, O[0] + i * h, O[1] + j * h, O[2] + k * h), f = F[n], t = max(q.k - abs(f - d), 0) / q.k; F[n] = min(f, d) - t * t * q.k * 0.25; }
  }
  const at = (x, y, z) => { x = clamp((x - O[0]) / h, 0, nx - 1.001); y = clamp((y - O[1]) / h, 0, ny - 1.001); z = clamp((z - O[2]) / h, 0, nz - 1.001); const i = x | 0, j = y | 0, k = z | 0; x -= i; y -= j; z -= k; const n = id(i, j, k), u = n + nx, v = n + nx * ny, w = v + nx;
    return mix(mix(mix(F[n], F[n + 1], x), mix(F[u], F[u + 1], x), y), mix(mix(F[v], F[v + 1], x), mix(F[w], F[w + 1], x), y), z); };
  const grad = (x, y, z, o) => { const e = h * 0.75; o[0] = at(x + e, y, z) - at(x - e, y, z); o[1] = at(x, y + e, z) - at(x, y - e, z); o[2] = at(x, y, z + e) - at(x, y, z - e); const l = hypot(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; return o; };
  const V = new Int32Array(F.length).fill(-1), P = [], N = [], I = [], g = [0, 0, 0];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0; const n = id(i, j, k);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) { // the 12 edges of this cell
      const u = b & 1, v = b >> 1, p = a === 0 ? [0, u, v] : a === 1 ? [u, 0, v] : [u, v, 0], m = n + (p[2] * ny + p[1]) * nx + p[0], d = a === 0 ? 1 : a === 1 ? nx : nx * ny, f0 = F[m], f1 = F[m + d]; if ((f0 < 0) === (f1 < 0)) continue; const t = f0 / (f0 - f1); sx += p[0] + (a === 0 ? t : 0); sy += p[1] + (a === 1 ? t : 0); sz += p[2] + (a === 2 ? t : 0); c++; }
    if (!c) continue; V[n] = P.length / 3; const x = O[0] + (i + sx / c) * h, y = O[1] + (j + sy / c) * h, z = O[2] + (k + sz / c) * h; P.push(x, y, z); grad(x, y, z, g); N.push(g[0], g[1], g[2]);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? I.push(a, c, b, b, c, d) : I.push(a, b, c, b, d, c); }, A = nx, B = nx * ny;
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const n = id(i, j, k), s = F[n] < 0; if (s !== F[n + 1] < 0) quad(V[n - A - B], V[n - B], V[n - A], V[n], !s); if (s !== F[n + A] < 0) quad(V[n - 1 - B], V[n - B], V[n - 1], V[n], s); if (s !== F[n + B] < 0) quad(V[n - 1 - A], V[n - A], V[n - 1], V[n], !s); }
  return { P, N, I, at, grad };
}

// ---------------------------------------------------------------- which bones a point follows
const wB = new Float32Array(BONES.length), wOut = [0, 0, 0, 0, 0, 0, 0, 0];
function weights(x, y, z) { // four bones and four weights, and the kind of coat of the nearest shape
  let best = 9, tag = 'torso'; const D = weights.d ||= new Float32Array(PRIMS.length); for (let i = 0; i < PRIMS.length; i++) { const d = D[i] = dist(PRIMS[i], x, y, z); if (d < best) { best = d; tag = PRIMS[i].tag; } }
  wB.fill(0); for (let i = 0; i < PRIMS.length; i++) { const w = exp((best - D[i]) / 0.013); if (w > 0.02) for (const b in PRIMS[i].bones) wB[BI[b]] += w * PRIMS[i].bones[b]; }
  let s = 0; for (let n = 0; n < 4; n++) { let m = 0; for (let i = 1; i < wB.length; i++) if (wB[i] > wB[m]) m = i; wOut[n] = m; wOut[n + 4] = wB[m]; s += wB[m]; wB[m] = 0; } for (let n = 4; n < 8; n++) wOut[n] /= s; return tag;
}
const only = (a, b, t) => { wOut[0] = BI[a]; wOut[1] = BI[b || a]; wOut[2] = wOut[3] = 0; wOut[4] = 1 - (t || 0); wOut[5] = t || 0; wOut[6] = wOut[7] = 0; };

/** Collects vertices for one draw call. */
class Build {
  constructor(n) { this.n = 0; this.p = new Float32Array(n * 3); this.no = new Float32Array(n * 3); this.c = new Float32Array(n * 3); this.uv = new Float32Array(n * 2); this.t = new Float32Array(n); this.si = new Uint8Array(n * 4); this.sw = new Float32Array(n * 4); this.I = []; }
  v(x, y, z, nx, ny, nz, r, g, b, u = 0, v = 0, t = 0) { const i = this.n++, j = i * 3; this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.no[j] = nx; this.no[j + 1] = ny; this.no[j + 2] = nz; this.c[j] = r; this.c[j + 1] = g; this.c[j + 2] = b; this.uv[i * 2] = u; this.uv[i * 2 + 1] = v; this.t[i] = t; for (let k = 0; k < 4; k++) { this.si[i * 4 + k] = wOut[k]; this.sw[i * 4 + k] = wOut[k + 4]; } return i; }
  /** Adds a three.js shape; col(x, y, z, nx, ny, nz) gives the colour at each vertex, bone(x, y, z) sets the bones. */
  add(g, m, col, bone) { const P = g.attributes.position, N = g.attributes.normal, o = this.n, v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const c = col(v.x, v.y, v.z); v.applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); bone(v.x, v.y, v.z); this.v(v.x, v.y, v.z, n.x, n.y, n.z, c[0], c[1], c[2]); } if (g.index) for (let i = 0; i < g.index.count; i++) this.I.push(o + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.I.push(o + i); g.dispose(); }
  done(hair) { const g = new THREE.BufferGeometry(), n = this.n, a = (k, arr, s) => g.setAttribute(k, new THREE.BufferAttribute(arr.slice(0, n * s), s)); a('position', this.p, 3); a('normal', this.no, 3); a('color', this.c, 3); a('skinIndex', this.si, 4); a('skinWeight', this.sw, 4); if (hair) { a('uv', this.uv, 2); a('aTip', this.t, 1); } g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.I), 1) : new THREE.BufferAttribute(new Uint16Array(this.I), 1)); return g; }
}

// ---------------------------------------------------------------- colours, as in his photographs
const rgb = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, blend = (a, b, t, o) => { o[0] = mix(a[0], b[0], t); o[1] = mix(a[1], b[1], t); o[2] = mix(a[2], b[2], t); return o; };
const K = { root: rgb('#553c30'), brown: rgb('#946d55'), gold: rgb('#d3aa82'), dark: rgb('#2c1d19'), dark2: rgb('#553b31'), white: rgb('#e0d2be'), cream: rgb('#dccab0'), straw: rgb('#d3a670'), ginger: rgb('#9d7050'), gingerTip: rgb('#c99a6d'), skin: rgb('#a87a6c'), lip: rgb('#6f463e') };

/** Strands of hair in black and white: eight locks, the upper four woolly curls that end in a hook, the lower four long and soft. Roots at the bottom. full: thicker curls, for a coat with few locks. */
function hairTexture(size, rnd, full) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d', { willReadFrequently: true }); x.lineCap = 'round'; x.lineJoin = 'round';
  const N = 30, X = new Float32Array(N + 1), Y = new Float32Array(N + 1), NX = new Float32Array(N + 1), NY = new Float32Array(N + 1), H = new Float32Array(N + 1);
  /** One bundle of strands around a path; every strand keeps its place in the bundle, so a curl reads as one round, shiny form. */
  const bundle = (n, lum, round, loose, wide = 1) => {
    for (let k = 0; k <= N; k++) { const a = max(0, k - 1), b = min(N, k + 1), dx = X[b] - X[a], dy = Y[b] - Y[a], l = hypot(dx, dy) || 1; NX[k] = -dy / l; NY[k] = dx / l; }
    for (let i = 0; i < n; i++) {
      const edge = 1 - i / n, u = clamp((rnd() < 0.5 ? -1 : 1) * edge * (0.75 + rnd() * 0.4), -1, 1), side = 1 - round * u * u, l = lum * (0.66 + rnd() * 0.34) * side, end = floor(N * (1 - rnd() * loose)), f = rnd() * TAU, off = (rnd() - 0.5) * 4, stray = rnd() < 0.16 ? (rnd() - 0.5) * 22 : 0; // the outer strands first, the light middle on top
      for (let k = 0; k < end; k += 5) { const m = min(end, k + 5), g = floor(255 * clamp(l * (0.86 + 0.16 * sin(f + k * 0.5)) * (1 + 0.16 * NX[k] * round), 0, 1)); x.strokeStyle = `rgb(${g},${g},${g})`; x.lineWidth = wide * mix(1.75, 0.9, k / N); x.beginPath(); for (let q = k; q <= m; q++) { const h = u * H[q] + off * sin(f + q * 0.3) + stray * (q / N) ** 2, px = X[q] + NX[q] * h, py = Y[q] + NY[q] * h; q > k ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
    }
  };
  for (let q = 0; q < 8; q++) {
    const ox = (q % 4) * 128 + 64, oy = (q >> 2) * 256 + 254, curly = q < 4;
    x.save(); x.beginPath(); x.rect(ox - 63, oy - 253, 126, 255); x.clip();
    { for (let k = 0; k <= N; k++) { const t = k / N; X[k] = ox + sin(t * 3 + q) * 5 * t; Y[k] = oy - t * (curly ? 125 : 150); H[k] = mix(50, curly || full ? 34 : 26, t); } bundle(80, full ? 0.76 : 0.6, 0.1, full ? 0.5 : 0.8, 1.2); } // the wool underneath
    const nw = curly ? 3 : 5, tip = full ? 8 : curly ? 3.5 : 1.8;
    for (let j = 0; j < nw; j++) {
      const o = curly ? [0, 2, 1][j] : (j * 3 + 1) % 5, cx = ((o + 0.5) / nw * 2 - 1) * (curly ? 46 : 50), f0 = rnd() * TAU, lum = 0.84 + rnd() * 0.16;
      if (curly) { // a wave of one and a half turns, then round and back
        const A = 9 + rnd() * 3, W = 7 + rnd() * 2.5, top = 165 + rnd() * 42, r = 10 + rnd() * 5, hook = 0.7, s = cx > 0 ? -1 : 1; let ang0 = 0;
        for (let k = 0; k <= N; k++) { const t = k / N; H[k] = mix(full ? 19 : 14, tip, step(0.05, 0.9, t)) * (0.85 + 0.15 * sin(t * W * 2 + f0)); if (t <= hook) { const v = t / hook; X[k] = ox + cx * mix(0.8, 1, v) + (sin(f0 + v * W) - sin(f0)) * A * min(1, v * 2); Y[k] = oy - v * top; ang0 = k; } else { const a = (t - hook) / (1 - hook) * PI * 0.8, X0 = X[ang0], Y0 = Y[ang0]; X[k] = X0 + s * r * (1 - cos(a)); Y[k] = Y0 - r * 1.25 * sin(a); } }
        bundle(44, lum, 0.36, 0.3);
      } else { // soft long hair: slight waves, the ends come together
        const A = 4 + rnd() * 5, W = 3 + rnd() * 2.4, top = 185 + rnd() * 62, lean = (rnd() - 0.5) * 26;
        for (let k = 0; k <= N; k++) { const t = k / N; X[k] = ox + cx * mix(0.9, 0.95, t) + (sin(f0 + t * W) - sin(f0)) * A + lean * t * t; Y[k] = oy - t * top; H[k] = mix(13, full ? 4 : tip, step(0.05, 0.95, t)); }
        bundle(40, lum, 0.26, 0.4);
      }
    }
    x.restore();
  }
  let s = c; if (size < 512) { s = document.createElement('canvas'); s.width = s.height = size; s.getContext('2d').drawImage(c, 0, 0, size, size); }
  const d = s.getContext('2d').getImageData(0, 0, size, size), D = d.data, out = new Uint8Array(D.length), row = size * 4;
  for (let y = 0; y < size; y++) for (let i = 0; i < row; i += 4) { const a = y * row + i, b = (size - 1 - y) * row + i, al = D[a + 3], g = al < 60 ? mix(165, D[a], al / 60) : D[a]; out[b] = out[b + 1] = out[b + 2] = g; out[b + 3] = al; }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- the coat
const nap = () => new Promise((r) => setTimeout(r, 0));
async function make(tier) {
  let seed = 90210; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, ran = () => rnd() * 2 - 1;
  const T = TIERS[tier], tex = hairTexture(T.tex, rnd, tier === 'low'); await nap();
  const S = skinOf(T.cell), core = new Build(16000), fur = new Build(T.locks * (T.segs + 1) * 2 + 400), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), at = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const c0 = [0, 0, 0], c1 = [0, 0, 0];
  /** Colour of the coat at a point of the skin: c0 at the root, c1 at the tip. */
  const paint = (tag, x, y, z, nx, ny, nz) => {
    const v = clamp(0.5 + 0.3 * sin(x * 31 + z * 17 + 1) * sin(y * 27 - z * 23) + ran() * 0.3, 0, 1), ax = abs(x), under = step(0.1, -0.7, ny); blend(K.root, K.dark, under * 0.45, c0); blend(K.brown, K.gold, v * v * 0.75 + 0.1, c1);
    if (tag === 'torso' || tag === 'neck' || tag === 'chest') { blend(c1, K.dark2, under * 0.7, c1); if (z < -0.2 && y < 0.33 && ax < 0.03) { blend(c1, K.cream, 0.36, c1); blend(c0, K.brown, 0.3, c0); } }
    if (tag !== 'head' && tag !== 'muz' && tag !== 'jaw' && tag !== 'ear') blend(c0, c1, 0.26, c0);
    if (tag === 'leg' || tag === 'paw') { const k = step(0.24, 0.05, y); blend(c1, v > 0.5 ? K.gingerTip : K.ginger, k * 0.8, c1); blend(c0, K.ginger, k * 0.35, c0); }
    if (tag === 'tail') { blend(c1, K.gold, 0.3 * v, c1); }
    if (tag === 'ear') { const k = step(0.52, 0.42, y); blend(c1, K.dark2, k * 0.6 * (rnd() < 0.6 ? 1 : 0.2), c1); }
    if (tag === 'head' || tag === 'muz') {
      const eye = hypot(ax - EYE[0], (y - EYE[1]) * 1.1, z - EYE[2]), cheek = step(0.03, 0.045, ax) * step(0.52, 0.5, y) * step(0.44, 0.47, y) * step(-0.415, -0.395, z) * step(-0.33, -0.36, z);
      const dk = max(step(0.05, 0.028, eye), cheek); blend(c0, K.dark, dk, c0); blend(c1, K.dark2, dk * 0.85, c1);
      const bl = step(0.022, 0.012, ax) * step(0.545, 0.522, y) * step(-0.36, -0.385, z), mz = step(-0.4, -0.425, z); // blaze, muzzle
      const w = max(bl, mz) * (1 - 0.85 * step(0.033, 0.021, eye) * step(0.024, 0.03, ax)); if (w > 0) { blend(c0, K.white, w * 0.92, c0); const side = step(0.009, 0.026, ax) * mz; blend(c0, K.straw, side * 0.35, c0); blend(c1, K.white, w * (1 - side), c1); blend(c1, rnd() < 0.72 ? K.straw : K.cream, side, c1); if (rnd() < 0.3) blend(c1, K.gold, side * 0.85, c1); if (y > 0.49 && rnd() < 0.3) blend(c1, K.gingerTip, 0.45 * w, c1); }
    }
    if (tag === 'jaw') { blend(K.cream, K.skin, 0.25, c0); blend(K.white, K.cream, v * 0.7, c1); }
  };

  const [P, N] = [S.P, S.N];
  for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2], tag = weights(x, y, z); paint(tag, x, y, z, N[i], N[i + 1], N[i + 2]); let k = tag === 'muz' ? 0.5 : tier === 'low' ? 0.68 : 0.8; if (tier === 'low' && tag !== 'muz') blend(c0, c1, 0.3, c0); if (tag === 'muz' && N[i + 1] < -0.35) { blend(K.skin, K.dark, 0.55, c0); k = 0.8; } if (tag === 'paw' && N[i + 1] < -0.78) { blend(K.dark, K.dark2, 0.3, c0); k = 0.9; } core.v(x, y, z, N[i], N[i + 1], N[i + 2], c0[0] * k, c0[1] * k, c0[2] * k); }
  for (const i of S.I) core.I.push(i);
  // jaw and ears are loose shapes, so that they can move
  const earIn = blend(K.root, K.brown, 0.3, []), parts = [['skin', core.p, core.no, S.I, 0]], loose = (tag, geo, m, bone) => { const n0 = core.n, i0 = core.I.length; core.add(geo, m, (x, y) => (tag === 'ear' ? earIn : K.lip), bone); parts.push([tag, core.p, core.no, core.I.slice(i0), n0]); };
  loose('jaw', new THREE.SphereGeometry(1, 12, 8), at(0, 0.4425, -0.396, 0.025, 0.013, 0.043, -0.06), () => only('jaw'));
  for (const s of [-1, 1]) { const b = s < 0 ? 'earL' : 'earR'; loose('ear', new THREE.SphereGeometry(1, 10, 10), at(s * 0.1, 0.487, -0.31, 0.022, 0.069, 0.052, 0, 0, s * 0.2), (x, y) => only(b, b + '2', step(0.52, 0.46, y))); }
  await nap();

  // ---- locks: root, direction, length; the path bends, waves and stays outside the skin
  const g = [0, 0, 0], X = new Float32Array(24), Bx = new Float32Array(24), eyeIn = (x, y, z, w) => { const a = abs(x) - EYE[0], b = y - EYE[1], c = -(z - EYE[2]), r = hypot(a - c * 0.3, b - c * 0.12); return c > -0.004 && c < 0.12 && r < EYE_R * (b > 0 ? 0.62 : 0.95) + w * (b > 0 ? 0.25 : 0.4) + c * 0.12; }, noseIn = (x, y, z, w) => z < NOSE[2] + 0.014 && hypot(x, (y - NOSE[1]) * 1.15) < 0.0205 + w * 0.42;
  let left = T.locks;
  function lock(px, py, pz, nx, ny, nz, dx, dy, dz, fx, fy, fz, len, wid, curl, style, face, tuck) {
    if (left <= 0) return; const n = T.segs, ph = rnd() * TAU, wv = curl * (0.7 + rnd() * 0.6), twist = ran() * 0.5; let ok = false;
    for (let tries = 0; tries < 4 && !ok; tries++) {
      let x = px - nx * 0.005, y = py - ny * 0.005, z = pz - nz * 0.005, ux = dx, uy = dy, uz = dz, l = hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l; const st = len / n; ok = true;
      for (let k = 0; k <= n; k++) {
        const t = k / n; let bx = uy * nz - uz * ny, by = uz * nx - ux * nz, bz = ux * ny - uy * nx; l = hypot(bx, by, bz) || 1; bx = bx / l + nx * twist; by = by / l + ny * twist; bz = bz / l + nz * twist; l = hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l;
        X[k * 3] = x; X[k * 3 + 1] = y; X[k * 3 + 2] = z; Bx[k * 3] = bx; Bx[k * 3 + 1] = by; Bx[k * 3 + 2] = bz;
        if (face && k && (eyeIn(x, y, z, wid) || noseIn(x, y, z, wid) || (y < 0.532 && z < -0.38 && abs(px) > 0.02 && c1[2] < 0.3 && x * px < px * px * 0.8) || (y < 0.53 && z < -0.385 && abs(x) < 0.02 && c1[2] < 0.3))) { ok = false; break; }
        const s = sin(ph + t * 5.2) * wv, q = cos(ph * 1.7 + t * 4.6) * wv; const tk = q - tuck * t * t; ux += (fx * 0.75 + bx * s + nx * tk) / n * 2.2; uy += (fy * 0.75 + by * s + ny * tk - 0.12) / n * 2.2; uz += (fz * 0.75 + bz * s + nz * tk) / n * 2.2; l = hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
        x += ux * st; y += uy * st; z += uz * st; const need = 0.004 + 0.007 * t, d = S.at(x, y, z); if (d < need) { S.grad(x, y, z, g); x += g[0] * (need - d); y += g[1] * (need - d); z += g[2] * (need - d); } if (y < 0.004) y = 0.004 + rnd() * 0.004;
      }
      if (!ok) len *= 0.66;
    }
    if (!ok) return; left--;
    const cell = floor(rnd() * 4), u0 = cell * 0.25 + 0.004, u1 = u0 + 0.242, fl = rnd() < 0.5, v0 = style ? 0.002 : 0.502, shade = 0.93 + rnd() * 0.14, o = fur.n;
    for (let k = 0; k <= n; k++) {
      const t = k / n, w = wid * (0.72 + 0.28 * sin(min(1, t * 1.6) * PI / 2)) * 0.5, m = step(0.0, 0.85, t), i = k * 3, x = X[i], y = X[i + 1], z = X[i + 2], bx = Bx[i], by = Bx[i + 1], bz = Bx[i + 2], r = mix(c0[0], c1[0], m) * shade, gg = mix(c0[1], c1[1], m) * shade, b = mix(c0[2], c1[2], m) * shade;
      for (let s = -1; s <= 1; s += 2) { let ax = nx + bx * s * 0.2, ay = ny + by * s * 0.2 + 0.1, az = nz + bz * s * 0.2; const h = hypot(ax, ay, az); ax /= h; ay /= h; az /= h; fur.v(x + bx * w * s, max(0.003, y + by * w * s), z + bz * w * s, ax, ay, az, r, gg, b, (s < 0) === fl ? u0 : u1, v0 + t * 0.494, t * t * len); }
      if (k) { const a = o + k * 2; fur.I.push(a - 2, a - 1, a, a - 1, a + 1, a); }
    }
  }
  /** How the hair lies at a point: direction, length, width, waves. */
  const D = { x: 0, y: 0, z: 0, len: 0, wid: 0, lift: 0, curl: 0, style: 0, face: false, tuck: 0 };
  const comb = (tag, x, y, z, nx, ny, nz) => {
    const s = x < 0 ? -1 : 1, ax = abs(x); D.face = false; D.tuck = 1.5; D.style = 0; D.curl = 0.5; D.lift = 0.55; D.wid = 0.026;
    if (tag === 'torso' || tag === 'chest') { const front = step(-0.16, -0.23, z); D.x = nx * 0.2; D.y = mix(-0.55, -1, front) + max(0, ny) * 0.5; D.z = mix(0.85, 0, front); D.len = mix(0.058, 0.07, front); D.style = rnd() < 0.4 ? 1 : 0; D.lift = 0.55; D.curl = 0.95; D.wid = 0.033; }
    else if (tag === 'neck') { D.x = nx * 0.3; D.y = -0.9; D.z = 0.4; D.len = 0.052; D.wid = 0.03; }
    else if (tag === 'leg') { D.x = nx * 0.25; D.y = -1; D.z = nz * 0.25; D.len = 0.054; D.lift = 0.62; D.curl = 1.2; D.wid = 0.031; }
    else if (tag === 'paw') { D.x = nx * 0.8; D.y = -0.75; D.z = nz * 0.6 - 0.35; D.len = 0.042; D.lift = 0.6; D.curl = 0.5; D.wid = 0.024; }
    else if (tag === 'tail') { D.x = nx * 0.4 + ran() * 0.3; D.y = 0.25 + (z > 0.33 ? -0.5 : 0); D.z = nz * 0.4 + 0.35; D.len = 0.085; D.lift = 0.55; D.curl = 0.8; D.wid = 0.034; }
    else if (tag === 'ear') { D.x = s * 0.1; D.y = -1; D.z = nz * 0.25; D.len = 0.066; D.lift = 0.5; D.curl = 0.75; D.wid = 0.031; D.tuck = 1.1; D.style = rnd() < 0.45 ? 1 : 0; D.face = true; }
    else if (tag === 'jaw') { D.x = nx * 0.3; D.y = -0.9; D.z = 0.15; D.len = 0.03 + 0.014 * rnd(); D.lift = 0.3; D.curl = 0.2; D.wid = 0.02; D.style = 1; D.face = true; }
    else if (tag === 'muz' || (z < -0.405 && y < 0.51)) { // short and white on the bridge, a long golden moustache at the sides
      const side = step(0.35, 0.9, abs(nx)) * step(-0.36, -0.4, z), top = 1 - side; D.x = s * (0.45 + side * 0.05 + top * min(0.4, ax * 25)); D.y = -0.25 - side * 0.95; D.z = top * 0.6 + 0.05; D.len = mix(0.03, 0.08, side) * (0.85 + rnd() * 0.3); D.lift = mix(0.3, 0.62, side); D.curl = 0.22; D.style = 1; D.wid = mix(0.022, 0.027, side); D.face = true; if (z < -0.452) { D.len = mix(0.024, 0.05, step(0.012, 0.03, ax)); D.wid = 0.018; D.x = s * 0.8; if (ny < 0.2) D.y = -1.1; } }
    else { // head: everything falls away from the crown (forward on top, so no parting shows), forward over the brows and sideways over the ears
      const rx = x, ry = y - 0.585, rz = z + 0.335, l = hypot(rx, ry, rz) || 1, front = step(-0.35, -0.4, z), crown = step(0.75, 0.97, ny); const all = 1 - 0.85 * crown; D.x = rx / l * all; D.y = ry / l * 0.8 - 0.3; D.z = rz / l * all - front * 0.15 - crown * 0.9; D.x += crown * ran() * 0.8; D.len = 0.07 + 0.01 * step(0.4, 0.8, abs(nx)) - 0.012 * crown; D.lift = 0.78 - 0.4 * crown; D.curl = 1.15; D.tuck = 2.1 + crown * 1.2; if (rnd() < 0.25) D.style = 1; D.wid = 0.032; D.face = true;
      if (y < 0.5 || (hypot(ax - EYE[0], y - EYE[1], z - EYE[2]) < 0.032 && y < 0.522)) { D.len = 0.028; D.x = s * 0.5; D.y = -1; D.z = 0.4; D.lift = 0.25; D.curl = 0.25; D.wid = 0.02; D.style = 1; }
      if (ax < 0.018 && y < 0.542 && z < -0.38) { D.len = 0.024; D.x = s * 0.3; D.y = 0.7; D.z = 0.3; D.lift = 0.35; D.curl = 0.2; D.wid = 0.02; D.style = 1; }
    }
  };
  const flat = tier === 'low'; // few and wide locks: smoother hair reads better than big curls
  const dens = { torso: 1, chest: 1.3, neck: 1, head: 2.6, muz: 6, leg: tier === 'low' ? 1.5 : 1.25, paw: tier === 'low' ? 2.6 : 1.8, tail: 2, ear: 2.4, jaw: 4.5 };
  // spread the roots evenly over the skin, by area times density
  const list = []; let total = 0;
  for (const [tag, p, no, I, o] of parts) for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, x = (p[a] + p[b] + p[c]) / 3, y = (p[a + 1] + p[b + 1] + p[c + 1]) / 3, z = (p[a + 2] + p[b + 2] + p[c + 2]) / 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const k = tag === 'skin' ? weights(x, y, z) : tag, ny = no[a + 1]; let d = dens[k] * hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; if (k === 'muz') { if (ny < -0.45 && z < -0.4 && (ny < -0.85 || z > -0.44)) d = 0; else if (ny > 0.35 || z < -0.45) d *= 1.7; } if (k === 'jaw' && ny > 0.1) d = 0; if (k === 'paw' && ny < -0.6) d = 0; if (k === 'torso' && ny < -0.5) d *= 0.6; if (k === 'ear' && no[a] * x < 0) d *= 0.35; if (d > 0) { total += d; list.push([k, p, no, a, b, c, total]); } }
  let want = T.locks * 0.985, j = 0; const F = tier === 'low' ? 1.05 : 1;
  for (let i = 0; i < want; i++) {
    const s = (i + rnd()) / want * total; while (j < list.length - 1 && list[j][6] < s) j++; while (j > 0 && list[j - 1][6] > s) j--; const [tag, p, no, a, b, c] = list[j]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v, x = p[a] * w + p[b] * u + p[c] * v, y = p[a + 1] * w + p[b + 1] * u + p[c + 1] * v, z = p[a + 2] * w + p[b + 2] * u + p[c + 2] * v; let nx = no[a] * w + no[b] * u + no[c] * v, ny = no[a + 1] * w + no[b + 1] * u + no[c + 1] * v, nz = no[a + 2] * w + no[b + 2] * u + no[c + 2] * v; const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (tag === 'ear') { const e = x < 0 ? 'earL' : 'earR'; only(e, e + '2', step(0.52, 0.46, y)); } else if (tag === 'jaw') only('jaw'); else weights(x, y, z);
    paint(tag, x, y, z, nx, ny, nz); comb(tag, x, y, z, nx, ny, nz); if (flat && (tag === 'chest' || tag === 'torso' || (tag !== 'head' && i & 1))) D.style = 1; if (flat) { blend(c0, c1, 0.3, c0); blend(c1, c0, 0.15, c1); if (tag === 'leg' || tag === 'paw') D.wid *= 1.2; } const h = hypot(D.x, D.y, D.z) || 1, fx = D.x / h + ran() * 0.22, fy = D.y / h + ran() * 0.22, fz = D.z / h + ran() * 0.22, L = D.len * T.long * (0.78 + rnd() * 0.44);
    lock(x, y, z, nx, ny, nz, nx * D.lift + fx * (1 - D.lift), ny * D.lift + fy * (1 - D.lift), nz * D.lift + fz * (1 - D.lift), fx, fy, fz, L, D.wid * T.wide * F * (0.85 + rnd() * 0.35), D.curl, D.style, D.face, D.tuck);
  }
  await nap();

  // ---- eyes, nose, mouth, collar
  const wet = new Build(4000), b = T.ball, eyeC = (x, y, z) => { const r = hypot(x, y); return z > 0 ? K.dark : r < 0.5 ? [0.004, 0.003, 0.003] : r < 0.86 ? blend([0.03, 0.012, 0.006], [0.014, 0.006, 0.004], step(0.6, 0.86, r), []) : [0.012, 0.007, 0.006]; };
  for (const s of [-1, 1]) {
    wet.add(new THREE.SphereGeometry(1, b + 6, b).rotateX(-PI / 2), at(s * EYE[0], EYE[1], EYE[2], EYE_R, EYE_R, EYE_R, 0.05, -s * 0.28), eyeC, () => only('head'));
    core.add(new THREE.SphereGeometry(1, b, 5, 0, TAU, 0, PI * 0.42), at(s * EYE[0], EYE[1], EYE[2], EYE_R * 1.1, EYE_R * 1.1, EYE_R * 1.1, 0.25, 0, -s * 0.2), () => K.dark, () => only('lids'));
    core.add(new THREE.TorusGeometry(1, 0.17, 5, b), at(s * EYE[0], EYE[1], EYE[2], EYE_R * 1.0, EYE_R * 0.95, EYE_R, 0.05, -s * 0.28), () => K.dark, () => only('head'));
  }
  const noseG = new THREE.SphereGeometry(1, b + 6, b), np = noseG.attributes.position; for (let i = 0; i < np.count; i++) { let x = np.getX(i), y = np.getY(i), z = np.getZ(i); const wide = y > 0 ? 1 : 1 + y * 0.42, ho = exp(-(((abs(x) - 0.5) / 0.2) ** 2 + ((y + 0.12) / 0.26) ** 2)) * (z < 0 ? 1 : 0), cut = exp(-((x / 0.09) ** 2)) * (y < 0.1 && z < 0 ? 0.1 : 0); np.setXYZ(i, x * wide * (1 + 0.1 * ho), y > 0.6 ? 0.6 + (y - 0.6) * 0.6 : y, z * (1 - 0.32 * ho - cut)); } noseG.computeVertexNormals();
  wet.add(noseG, at(0, NOSE[1], NOSE[2] + 0.004, 0.0222, 0.0168, 0.017, 0.14), (x, y, z) => { const ho = exp(-(((abs(x) - 0.5) / 0.19) ** 2 + ((y + 0.12) / 0.24) ** 2)) * (z < 0 ? 1 : 0); return blend(rgb('#462823'), [0.02, 0.008, 0.008], ho, []); }, () => only('head'));
  wet.add(new THREE.SphereGeometry(1, 10, 6), at(0, 0.4535, -0.405, 0.0155, 0.004, 0.036, -0.06), () => rgb('#b3585c'), () => only('jaw'));
  for (const s of [-1, 1]) { wet.add(new THREE.ConeGeometry(0.0028, 0.011, 5), at(s * 0.0165, 0.4475, -0.443, 1, 1, 1, PI), () => K.white, () => only('head')); wet.add(new THREE.ConeGeometry(0.0024, 0.009, 5), at(s * 0.0115, 0.4515, -0.424, 1, 1, 1), () => K.white, () => only('jaw')); }
  const band = (x, y, z) => only('neck'); core.add(new THREE.CylinderGeometry(1, 1.06, 1, b + 8, 1, true), at(0, 0.404, -0.232, 0.0835, 0.017, 0.0835, -0.74), () => rgb('#1c1a1c'), band); core.add(new THREE.CylinderGeometry(1, 1, 1, b + 8, 1, true), at(0, 0.3985, -0.2365, 0.0875, 0.0022, 0.0875, -0.74), () => rgb('#1f4a47'), band);
  core.add(new THREE.BoxGeometry(0.02, 0.028, 0.003), at(0, 0.326, -0.309, 1, 1, 1, -0.12), () => rgb('#7a4526'), band); wet.add(new THREE.TorusGeometry(0.006, 0.0014, 5, 10), at(0, 0.343, -0.305, 1, 1, 1), () => rgb('#b9b4a8'), band);
  const out = { core: core.done(), fur: fur.done(true), wet: wet.done(), tex, users: 0 }; out.tris = (out.core.index.count + out.fur.index.count + out.wet.index.count) / 3; return out;
}

const LIB = new Map();
const share = (tier) => { if (!LIB.has(tier)) { const p = make(tier); LIB.set(tier, p); p.catch(() => LIB.delete(tier)); } return LIB.get(tier); };

/** The torch of a player hangs right in front of him and would bleach him: a strong spot is squeezed before it reaches the coat, the shading stays. Sun and lamps are left alone. */
const knee = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/getSpotLightInfo\([^;]*;/, '$&\n{ float tl = max(directLight.color.r, max(directLight.color.g, directLight.color.b)), over = max(tl - 1.3, 0.0); directLight.color *= (min(tl, 1.3) + over / (1.0 + over)) / max(tl, 1e-4); }')); };
/** Light that wanders around inside a brown coat comes out again, warm: without this he turns black and blue in the shade. */
const warm = (s) => { knee(s); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined( RE_IndirectDiffuse )\n iblIrradiance *= vec3(1.95, 1.8, 1.62); irradiance *= vec3(1.55, 1.4, 1.25);\n#endif\n#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )\n radiance *= vec3(0.34, 0.27, 0.2);\n#endif'); };
/** Hair is lit like the soft shape below it: a lock seen from behind keeps its normal, the edge of the wool catches light like the middle, and thin hair does not vanish far away. */
function furMaterial(tex, sway) {
  const m = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide, roughness: 0.78, metalness: 0, alphaTest: 0.4, alphaToCoverage: true, envMapIntensity: 0.9 });
  m.onBeforeCompile = (s) => { s.uniforms.uSway = sway; warm(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTip; uniform vec3 uSway;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += uSway * aTip;');
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', 'normal = normalize(normal + normalize(vViewPosition) * 0.32);')).replace('#include <alphatest_fragment>', 'diffuseColor.a = clamp((diffuseColor.a - 0.13) / 0.62, 0.0, 1.0); if (diffuseColor.a < 0.12) discard;'); };
  m.customProgramCacheKey = () => 'tedfur'; return m;
}

/** Eyes shine, the nose and the tongue are only a little moist. */
function wetMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0 });
  m.onBeforeCompile = (s) => { knee(s); s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.46, smoothstep(0.031, 0.05, vColor.r));').replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )\n radiance *= mix(vec3(0.75, 0.6, 0.5), vec3(0.4, 0.33, 0.28), smoothstep(0.031, 0.05, vColor.r));\n iblIrradiance *= vec3(1.8, 1.5, 1.3);\n#endif'); };
  m.customProgramCacheKey = () => 'tedwet'; return m;
}
/** The skin under the locks shows short streaks of hair, so a parting never looks bald. */
function skinMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { warm(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest;
float tedH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float tedN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tedH(i), tedH(i + vec2(1, 0)), f.x), mix(tedH(i + vec2(0, 1)), tedH(i + 1.0), f.x), f.y); }`).replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 q = vec2(vRest.x * 900.0 + sin(vRest.z * 160.0) * 1.2, (vRest.z + vRest.y) * 110.0); float a = tedN(q) * 0.6 + tedN(q * vec2(2.1, 1.3) + 7.0) * 0.4; diffuseColor.rgb *= mix(1.0, 0.5 + a, smoothstep(2.0, 0.6, fwidth(q.x))); }`); };
  m.customProgramCacheKey = () => 'tedskin'; return m;
}

// ---------------------------------------------------------------- movement
/** @param {{quality?: {tier?: string}}} o @returns {Promise<{group: THREE.Group, update: (dt: number, state: object) => void, headAt: (v: THREE.Vector3) => THREE.Vector3, dispose: () => void}>} */
export async function createTed({ quality } = {}) {
  const tier = TIERS[quality?.tier] ? quality.tier : 'high', L = await share(tier); L.users++;
  const group = new THREE.Group(), B = {}, bones = BONES.map(([n, p, x, y, z]) => { const b = new THREE.Bone(); b.name = n; B[n] = b; const q = p ? BONES[BI[p]] : null; b.position.set(x - (q ? q[2] : 0), y - (q ? q[3] : 0), z - (q ? q[4] : 0)); if (p) B[p].add(b); return b; }); group.name = 'Ted';
  group.add(B.body); group.updateMatrixWorld(true); const skel = new THREE.Skeleton(bones), sway = { value: new THREE.Vector3() };
  const mats = [skinMaterial(), furMaterial(L.tex, sway), wetMaterial()];
  const id4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(0, 0.32, 0), 0.85);
  [L.core, L.fur, L.wet].forEach((g, i) => { const m = new THREE.SkinnedMesh(g, mats[i]); m.bind(skel, id4); m.boundingSphere = ball; m.castShadow = i === 0; m.receiveShadow = true; m.raycast = () => {}; m.name = ['ted skin', 'ted coat', 'ted eyes'][i]; group.add(m); });

  // legs: [shoulder, elbow, paw bone], rest vectors and their angles in the side view
  const V = (n) => { const b = BONES[BI[n]]; return new THREE.Vector3(b[2], b[3], b[4]); }, ang = (y, z) => atan2(z, -y);
  const legs = [['B', 'L', -1], ['F', 'L', -1], ['B', 'R', 1], ['F', 'R', 1]].map(([f, s, x]) => { const a = V('arm' + f + s), k = V('fore' + f + s), h = V('paw' + f + s), front = f === 'F', paw = new THREE.Vector3(a.x, 0.03, front ? -0.17 : 0.19); return { front, x, up: B['arm' + f + s], lo: B['fore' + f + s], paw: B['paw' + f + s], base: B[front ? 'chest' : 'pelvis'], l1: k.distanceTo(a), l2: h.distanceTo(k), a1: ang(k.y - a.y, k.z - a.z), a2: ang(h.y - k.y, h.z - k.z), rest: paw, hock: h.clone().sub(paw), y0: B['arm' + f + s].position.y, z0: B['arm' + f + s].position.z, ph: 0 }; });
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), t = new THREE.Vector3(), a = new THREE.Vector3(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), m3 = new THREE.Matrix4();
  const AX = new THREE.Vector3(1, 0, 0), num = (x) => (Number.isFinite(x) ? x : 0), damp = (x, to, k, dt) => x + (to - x) * (1 - exp(-k * dt));
  let time = Math.random() * 9, ph = 0, v = 0, turn = 0, go = 0, run = 0, trot = 0, sit = 0, sitV = 0, happy = 0, wag = 0, look = 0, lookUp = 0, biteT = 9, barkT = 9, petT = 9, tiltT = 2, tilt = 0, tiltTo = 0, blinkT = 2, hyOld = 0, hvOld = 0, vOld = 0, earA = 0, earV = 0, earB = 0, earBV = 0, tailA = 0, lookOld = 0, side = 1;

  function update(dt, s) {
    dt = clamp(num(dt), 0, 0.1); s ||= update; time += dt; const sp = clamp(num(s.speed), 0, 9), tr = clamp(num(s.turn), -8, 8);
    if (s.bite) biteT = 0; if (s.bark) barkT = 0; if (s.pet && petT > 1.55) { petT = 0; side = Math.random() < 0.5 ? -1 : 1; }
    biteT += dt; barkT += dt; petT += dt; v = damp(v, sp, 14, dt); turn = damp(turn, tr, 10, dt); happy = damp(happy, clamp(num(s.happy), 0, 1), 5, dt);
    const move = max(v, abs(turn) * 0.13); go = damp(go, step(0.03, 0.35, move), 12, dt); trot = damp(trot, step(1.1, 1.9, v), 6, dt); run = damp(run, step(3.0, 4.6, v), 6, dt);
    { const to = s.sit && move < 0.25 ? 1 : 0; sitV += ((to - sit) * 90 - sitV * 17) * dt; sit = clamp(sit + sitV * dt, -0.05, 1.05); }
    // steps: cadence and the length of the ground contact give the share of the time a paw is down, so paws never slide
    const f = move < 0.05 ? 1.3 : 1.35 + 0.72 * min(move, 2.6) + 0.22 * max(0, move - 2.6), reach = mix(0.2, 0.33, step(0.3, 1.4, move)) + 0.05 * run, duty = clamp(reach * f / max(move, 0.05), 0.16, 0.66); ph = (ph + f * dt * (go > 0.01 ? 1 : 0)) % 1; const w = ph * TAU;
    // short actions
    const bi = biteT < 0.42 ? sin(PI * min(1, biteT / 0.42)) : 0, biOpen = biteT < 0.3 ? sin(PI * biteT / 0.3) : 0, ba = barkT < 0.34 ? sin(PI * barkT / 0.34) : 0, pt = petT < 1.55 ? petT / 1.55 : 1, roll = step(0, 0.24, pt) * (1 - step(0.74, 1, pt)), paddle = roll * sin(petT * 17);
    // tail and hips
    const hap = max(happy, roll); wag += dt * TAU * mix(1.3, 3.1, hap); const wg = sin(wag) * (0.1 + 0.62 * hap) * (1 - run * 0.7), breath = sin(time * 2.1 + ph) * 0.0022 * (1 + run), wig = sin(wag - 0.5) * 0.085 * hap * (1 - run) * (1 - 0.45 * sit);
    const bob = go * (mix(0.004, 0.011, trot) * (1 - run) * cos(2 * w) + run * 0.028 * sin(w - 0.6)), pit = go * run * 0.13 * sin(w + 1.0), low = go * mix(0.006, 0.014, run);
    const by = mix(0.33, 0.252, sit) + breath + bob - low + ba * 0.03 + bi * 0.006, S = clamp(sit, 0, 1), hump = sin(PI * S);
    B.body.position.set(0, mix(by, 0.15, roll) + sin(PI * clamp(roll, 0, 1)) * 0.03, -0.04 * S - bi * 0.085 - hump * 0.01); const pitch = 0.68 * sit + pit + ba * 0.09 - bi * 0.05;
    B.body.quaternion.setFromEuler(e.set(pitch * (1 - roll), paddle * 0.13, side * roll * (2.75 + paddle * 0.1) - turn * 0.02 * v * 0.35 * (1 - roll), 'ZXY'));
    B.pelvis.rotation.set(0.2 * sit - go * run * 0.2 * sin(w + 0.3), wig - turn * 0.035, wig * 0.5 + go * (1 - run) * 0.035 * sin(w)); B.chest.rotation.set(go * run * 0.13 * sin(w + 0.3), -wig * 0.45 + turn * 0.045, go * (1 - run) * -0.02 * sin(w));
    // head
    const lk = clamp(num(s.look), -1.25, 1.25), lu = clamp(num(s.lookUp) + 0.12, -0.7, 0.9); look = damp(look, lk, 9, dt); lookUp = damp(lookUp, lu, 9, dt);
    if ((tiltT -= dt) < 0) { const on = tiltTo === 0 && S > 0.6; tiltTo = on ? (Math.random() < 0.5 ? -1 : 1) * (0.26 + Math.random() * 0.14) : 0; tiltT = on ? 1.5 + Math.random() * 2 : 1.8 + Math.random() * 3.5; } if (S < 0.4) tiltTo = 0; tilt = damp(tilt, tiltTo, 7, dt);
    const nod = go * (1 - run) * 0.03 * sin(2 * w + 0.8), lv = -pitch - 0; B.neck.rotation.set(lv * 0.62 + lookUp * 0.35 + nod - run * go * 0.17 + bi * -0.32 + ba * 0.12 - roll * 1.15, look * 0.4 + paddle * 0.12, tilt * 0.25);
    B.head.rotation.set(lv * 0.38 + lookUp * 0.65 + run * go * 0.14 + bi * 0.3 + biOpen * 0.3 + ba * 0.2 + roll * 0.35 - nod * 0.6 + sin(time * 0.7) * 0.012, look * 0.6 + sin(time * 0.43) * 0.03 * (1 - go), tilt * 0.75 + paddle * 0.1, 'YXZ');
    B.neck.position.z = -0.13 - bi * 0.035; const pant = go * run * 0.12 + roll * 0.16; B.jaw.rotation.x = -(pant * (0.8 + 0.2 * sin(time * 17)) + max(biOpen * 0.8, ba * 0.6));
    if ((blinkT -= dt) < 0) blinkT = 2.2 + Math.random() * 3.6; B.lids.rotation.x = -1.35 * max(blinkT < 0.16 ? sin(PI * blinkT / 0.16) : 0, roll * 0.55);
    // ears hang on springs: they lag behind every movement of the head
    if (dt > 0) { const hy = by + pitch * 0.32 + ba * 0.04, hv = clamp((hy - hyOld) / dt, -2, 2), acc = clamp((hv - hvOld) / dt, -40, 40), fw = clamp((sp - vOld) / dt, -30, 30), lr = clamp((look - lookOld) / dt, -9, 9); hyOld = hy; hvOld = hv; vOld = sp; lookOld = look;
      earV += (-earA * 150 - earV * 11 - acc * 1.5 + v * 1.3) * dt; earA = clamp(earA + earV * dt, -0.18, 0.75); earBV += ((v * 0.05 + fw * 0.02 - earB) * 120 - earBV * 10) * dt; earB = clamp(earB + earBV * dt, -0.45, 0.6);
      for (let k = -1; k <= 1; k += 2) { const E1 = k < 0 ? B.earL : B.earR, E2 = k < 0 ? B.earL2 : B.earR2, sw = clamp(earA + k * lr * 0.03 - k * tilt * 0.55, -0.16, 0.95); E1.rotation.set(-earB, 0, k * sw); E2.rotation.set(-earB * 0.7, 0, k * sw * 0.6); }
      const u = sway.value; u.x = damp(u.x, clamp(-wig * 3 - lr * 0.04 + turn * 0.05, -0.5, 0.5) + sin(time * 1.7) * 0.03, 8, dt); u.y = damp(u.y, clamp(-hv * 0.45, -0.45, 0.45), 14, dt); u.z = damp(u.z, clamp(v * 0.07 + fw * 0.01, -0.3, 0.55), 7, dt); }
    tailA = damp(tailA, run * go * 0.55 - S * 0.15, 5, dt); B.tail1.rotation.set(roll * 1.45 + tailA * 0.9 + 0.05 * sin(2 * w) * go, wg * 0.55, -wg * 0.5); B.tail2.rotation.set(tailA * 0.4, 0, -sin(wag - 0.5) * abs(wg / (sin(wag) || 1)) * 0.45); B.tail3.rotation.set(-tailA * 0.2, 0, -sin(wag - 1.0) * (0.05 + 0.28 * hap)); B.tail4.rotation.set(-tailA * 0.3, 0, -sin(wag - 1.5) * (0.05 + 0.3 * hap));

    // legs: every paw has its place on the ground, the joints follow
    B.body.updateMatrix(); B.chest.updateMatrix(); B.pelvis.updateMatrix(); m1.multiplyMatrices(B.body.matrix, B.chest.matrix); m2.multiplyMatrices(B.body.matrix, B.pelvis.matrix);
    for (let i = 0; i < 4; i++) {
      const l = legs[i], off = i === 0 ? 0 : i === 1 ? mix(mix(0.25, 0.5, trot), 0.52, run) : i === 2 ? mix(0.5, 0.12, run) : mix(mix(0.75, 1, trot), 0.63, run); let c = (ph + 1 - off) % 1; if (c < 0) c += 1; const R = l.rest, gx = -turn * R.z, gz = v + turn * R.x, T = duty / f; let k, up = 0, flex = 0;
      if (c < duty) { k = c / duty - 0.5; flex = l.front ? 0 : -step(0.2, 0.5, k) * 0.35; } else { const u = (c - duty) / (1 - duty), r = duty / (1 - duty) ; k = 0.5 - (u * u * (3 - 2 * u)) + (u * (1 - u) * (1 - 2 * u)) / max(r, 0.3); up = sin(PI * u) ** 1.3 * mix(mix(0.045, 0.06, trot), 0.085, run); flex = -sin(PI * min(1, u * 1.25)) * mix(0.75, 1.15, run) - (l.front ? 0 : (1 - step(0, 0.3, u)) * 0.35); }
      const foreAft = l.front ? -0.03 * run * go : 0.02 * run * go; t.set(R.x + gx * T * k * go, R.y + up * go, R.z + gz * T * k * go + foreAft); flex *= go;
      if (!l.front) { t.z += -0.155 * S; t.x += l.x * 0.028 * S; t.y += hump * 0.012; flex += 1.02 * S; } else { t.z += -0.012 * S; if (ba > 0) t.y += ba * 0.028; if (biteT < 0.42) t.y += i === 1 ? bi * 0.03 : 0; }
      // the joint of the paw, seen from the shoulder
      const yaw = l.front ? 0 : -l.x * 0.22 * S; q1.setFromEuler(e.set(flex, yaw, 0, 'YXZ')); a.copy(l.hock).applyQuaternion(q1).add(t); const m = l.front ? m1 : m2; a.applyMatrix4(m3.copy(m).invert());
      l.up.position.z = l.z0 + (l.front ? clamp(k * go * 0.05, -0.03, 0.03) : 0);
      if (roll > 0) { const pd = 0.03 * sin(petT * 17 + i * 1.7) * roll; t.set(R.x * 1.15, l.front ? 0.1 : 0.12, l.front ? -0.2 : 0.12); t.y -= 0.33; t.z -= l.base.position.z; t.x += 0; t.y += 0.03 + pd; a.lerp(t, min(1, roll * 1.25)); }
      a.sub(l.up.position); const g = atan2(a.x, max(1e-4, -a.y)) , yy = -hypot(a.x, a.y), th = ang(yy, a.z); let d = clamp(hypot(yy, a.z), abs(l.l1 - l.l2) + 0.008, l.l1 + l.l2 - 0.0015); const bend = acos(clamp((l.l1 * l.l1 + d * d - l.l2 * l.l2) / (2 * l.l1 * d), -1, 1)), a1 = l.front ? th + bend : th - bend, ky = -cos(a1) * l.l1, kz = sin(a1) * l.l1, a2 = ang(-cos(th) * d - ky, sin(th) * d - kz), r1 = -(a1 - l.a1), r2 = -(a2 - l.a2) - r1;
      l.up.quaternion.setFromEuler(e.set(r1, 0, g, 'ZXY')); l.lo.quaternion.setFromAxisAngle(AX, r2);
      // the paw keeps its own angle to the ground (or hangs loose while he lies on his back)
      q2.copy(B.body.quaternion).multiply(l.base.quaternion).multiply(l.up.quaternion).multiply(l.lo.quaternion).invert().multiply(q1); if (roll > 0) { q1.setFromAxisAngle(AX, l.front ? -0.7 : -0.3); q2.slerp(q1, min(1, roll * 1.25)); } l.paw.quaternion.copy(q2);
    }
  }
  update(0, { speed: 0 }); update(0.016, { speed: 0 });
  let gone = false;
  return {
    group, update, tris: L.tris,
    headAt(o) { return B.head.getWorldPosition(o); },
    dispose() { if (gone) return; gone = true; group.removeFromParent(); skel.dispose(); mats.forEach((m) => m.dispose()); if (--L.users === 0) { LIB.delete(tier); L.core.dispose(); L.fur.dispose(); L.wet.dispose(); L.tex.dispose(); } },
  };
}

/** For the other animals, see fred-model.js. */
export const kit = { skinOf, dist, Build, wOut, hairTexture, furMaterial, skinMaterial, wetMaterial, clamp, mix, step, rgb, blend };
