// Building blocks for everything that can be climbed: decks, railings, ladders, stairs. What you see is what you collide with.
import * as THREE from 'three';
import { box, between, mtx } from './world-kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;

export function createClimbKit(B, low) {
  const H = B.h, seg = low ? 5 : 7;
  const rod = (mat, a, b, r, o = {}) => B.add(new THREE.CylinderGeometry(r, r, 1, seg, 1, true), mat, between(a, b), o);

  /** Upright cylinder as a row of slim boxes. */
  function disc(x, z, r, y0, y1, surface, thin = false) {
    const n = Math.max(3, Math.round(r * 2 / 0.42)), w = r * 2 / n;
    for (let i = 0; i < n; i++) { const c = -r + (i + 0.5) * w, h = Math.sqrt(Math.max(0, r * r - c * c)); B.aabb(x + c - w / 2, x + c + w / 2, z - h, z + h, y0, y1, surface, thin); }
  }
  /** Straight railing from a to b on a deck of height y. Rays pass through, bodies do not. Leave the opening out by drawing two pieces. */
  function rail(x0, z0, x1, z1, y, mat = 'rust') {
    const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.15) return; const n = Math.max(1, Math.round(l / 1.5));
    for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; rod(mat, V(x, y, z), V(x, y + 1.02, z), 0.022); }
    for (const h of [0.52, 1.02]) rod(mat, V(x0, y + h, z0), V(x1, y + h, z1), 0.02);
    B.add(box(0.012, 0.1, l, 0.003), mat, mtx((x0 + x1) / 2, y + 0.06, (z0 + z1) / 2, 0, Math.atan2(x1 - x0, z1 - z0)), {});
    B.aabb(Math.min(x0, x1) - 0.03, Math.max(x0, x1) + 0.03, Math.min(z0, z1) - 0.03, Math.max(z0, z1) + 0.03, y, y + 1.02, 'metal', true);
  }
  /** Round railing with one opening around angle `gap` (x = cos, z = sin), `half` metres to either side. */
  function ring(x, z, r, y, n, gap, half) {
    const g = half / r, span = 2 * PI - 2 * g, at = (i) => { const a = gap + g + span * i / n; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; };
    for (let i = 0; i <= n; i++) { const [a, b] = at(i); if (i % 2 === 0 || i === n) rod('rust', V(a, y, b), V(a, y + 1.02, b), 0.022);
      if (i < n) { const [c, d] = at(i + 1); for (const h of [0.52, 1.02]) rod('rust', V(a, y + h, b), V(c, y + h, d), 0.02); B.aabb(Math.min(a, c) - 0.02, Math.max(a, c) + 0.02, Math.min(b, d) - 0.02, Math.max(b, d) + 0.02, y, y + 1.02, 'metal', true); } }
  }
  /** x, z: centre line of the rungs. (nx, nz): axis aligned, towards the side where people hang. y1 is the height of the deck behind it. */
  function ladder(x, z, nx, nz, y0, y1, { w = 0.28, inset = 0.62, id } = {}) {
    const tx = nz !== 0 ? 1 : 0, tz = nx !== 0 ? 1 : 0, over = 0.95;
    for (const s of [-w, w]) { const a = V(x + tx * s, y0 - 0.15, z + tz * s), b = V(x + tx * s, y1 + over, z + tz * s); rod('rust', a, b, 0.024, { tint: 1.15 });
      rod('rust', b, V(b.x - nx * 0.35, y1 + over, b.z - nz * 0.35), 0.024, { tint: 1.15 }); rod('rust', V(b.x - nx * 0.35, y1 + over, b.z - nz * 0.35), V(b.x - nx * 0.35, y1, b.z - nz * 0.35), 0.02, { tint: 1.15 }); // handholds
      for (let y = y0 + 1; y < y1 - 0.2; y += 2.2) rod('rust', V(x + tx * s, y, z + tz * s), V(x + tx * s - nx * 0.16, y, z + tz * s - nz * 0.16), 0.014); }
    for (let y = y0 + 0.3; y < y1 + 0.05; y += 0.3) rod('rust', V(x - tx * w, y, z - tz * w), V(x + tx * w, y, z + tz * w), 0.015, { tint: 1.25 });
    B.aabb(x - (tx ? w : 0.03), x + (tx ? w : 0.03), z - (tz ? w : 0.03), z + (tz ? w : 0.03), y0, y1, 'metal', true);
    const l = { x, z, y0, y1, nx, nz, w, top: V(x - nx * inset, y1, z - nz * inset), bottom: V(x + nx * 0.7, H(x + nx * 0.7, z + nz * 0.7), z + nz * 0.7) };
    if (id) l.id = id; if (y0 > l.bottom.y + 0.5) l.bottom.y = y0; B.ladders.push(l); return l;
  }
  return { disc, rail, ring, ladder, rod };
}
