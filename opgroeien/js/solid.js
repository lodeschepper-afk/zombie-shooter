// Standing, bumping and shooting in an outdoor map: the same collider grid and rays as the grown-ups' map (stad.js), for any ground.
import * as THREE from 'three';

/** api: the object of the world, for the car this player drives. slabAt: 0..1, paved ground. */
export function createSolid({ api, C, heightAt, slabAt, BX, BZ }) {
  // ---- collider grid ----
  // Fine cells hold everything that can touch a body standing in them, coarse cells serve the rays. Lists keep the order of C.
  const FC = 2, FN = 120, RC = 4, RN = 60, PAD = 1, fine = Array.from({ length: FN * FN }, () => []), coarse = Array.from({ length: RN * RN }, () => []); let known = 0;
  const fi = (v) => { const i = Math.floor(v / FC) + FN / 2; return i < 0 ? 0 : i >= FN ? FN - 1 : i; }, ri = (v) => { const i = Math.floor(v / RC) + RN / 2; return i < 0 ? 0 : i >= RN ? RN - 1 : i; };
  function sync() {
    for (; known < C.length; known++) { const c = C[known];
      for (let j = fi(c.minZ - PAD), j1 = fi(c.maxZ + PAD); j <= j1; j++) for (let i = fi(c.minX - PAD), i1 = fi(c.maxX + PAD); i <= i1; i++) fine[j * FN + i].push(c);
      if (!c.thin) for (let j = ri(c.minZ - 0.01), j1 = ri(c.maxZ + 0.01); j <= j1; j++) for (let i = ri(c.minX - 0.01), i1 = ri(c.maxX + 0.01); i <= i1; i++) coarse[j * RN + i].push(known); }
  }
  // ---- collision ----
  const res = { grounded: false, floorY: 0, surface: 'dirt', ceil: false }, EDGE = 0.4;
  function floorAt(L, pos, r2) {
    let fy = heightAt(pos.x, pos.z); res.surface = '';
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (c.maxY > fy && c.maxY <= pos.y + EDGE && pos.x + r2 > c.minX && pos.x - r2 < c.maxX && pos.z + r2 > c.minZ && pos.z - r2 < c.maxZ) { fy = c.maxY; res.surface = c.surface; } }
    return fy;
  }
  // ---- things that move: cars. { on, x, y, z, yaw, boxes: [{ x, z, hx, hz, y0, y1 }] }, boxes in the frame of the car
  const movers = [], near = (m, x, z, r) => m.on && (m.x - x) ** 2 + (m.z - z) ** 2 < (3.2 + r) ** 2;
  function pushOut(pos, radius, height, skip) {
    let hit = false;
    for (const m of movers) {
      if (m === skip || !near(m, pos.x, pos.z, radius)) continue; const c = Math.cos(m.yaw), s = Math.sin(m.yaw);
      for (const b of m.boxes) {
        if (m.y + b.y1 <= pos.y + EDGE || m.y + b.y0 >= pos.y + height) continue;
        const dx = pos.x - m.x, dz = pos.z - m.z, lx = dx * c - dz * s - b.x, lz = dx * s + dz * c - b.z, ax = Math.abs(lx) - b.hx, az = Math.abs(lz) - b.hz; if (ax >= radius || az >= radius) continue;
        let px = 0, pz = 0;
        if (ax > 0 && az > 0) { const d = Math.hypot(ax, az); if (d >= radius) continue; px = Math.sign(lx) * ax / d * (radius - d); pz = Math.sign(lz) * az / d * (radius - d); }
        else if (ax > az) px = (Math.sign(lx) || 1) * (radius - ax); else pz = (Math.sign(lz) || 1) * (radius - az);
        pos.x += px * c + pz * s; pos.z += -px * s + pz * c; hit = true;
      }
    }
    return hit;
  }
  function moverFloor(pos, r2, fy, skip) {
    for (const m of movers) { if (m === skip || !near(m, pos.x, pos.z, 0)) continue; const c = Math.cos(m.yaw), s = Math.sin(m.yaw), dx = pos.x - m.x, dz = pos.z - m.z;
      for (const b of m.boxes) { const top = m.y + b.y1; if (top > fy && top <= pos.y + EDGE && Math.abs(dx * c - dz * s - b.x) < b.hx + r2 && Math.abs(dx * s + dz * c - b.z) < b.hz + r2) { fy = top; res.surface = 'metal'; } } }
    return fy;
  }
  const lo = new THREE.Vector3(), ld = new THREE.Vector3(), inBox = (b, m) => Math.abs(lo.x - b.x) < b.hx + 0.1 && Math.abs(lo.z - b.z) < b.hz + 0.1 && lo.y > b.y0 - 0.4 && lo.y < b.y1 + 0.1;
  /** Nearest car along a ray, as { t, nx, ny, nz } in mh, or -1. A ray that starts or ends inside a car goes through that car. */
  const mh = { nx: 0, ny: 0, nz: 0 };
  function rayMovers(ox, oy, oz, dx, dy, dz, max, ends) {
    let best = -1;
    for (const m of movers) {
      if (!m.on || m === api.ownCar) continue; const ex = m.x - ox, ez = m.z - oz, along = ex * dx + ez * dz, f = dx * dx + dz * dz, t = f > 1e-9 ? Math.max(0, Math.min(max, along / f)) : 0; if ((ex - dx * t) ** 2 + (ez - dz * t) ** 2 > 10.3) continue;
      const c = Math.cos(m.yaw), s = Math.sin(m.yaw), loc = (v, x, y, z) => v.set(x * c - z * s, y, x * s + z * c);
      if (ends) { loc(lo, ox + dx * max - m.x, oy + dy * max - m.y, oz + dz * max - m.z); if (m.boxes.some(inBox)) continue; }
      loc(lo, ox - m.x, oy - m.y, oz - m.z); if (m.boxes.some(inBox)) continue; loc(ld, dx, dy, dz);
      for (const b of m.boxes) {
        bx.minX = b.x - b.hx; bx.maxX = b.x + b.hx; bx.minZ = b.z - b.hz; bx.maxZ = b.z + b.hz; bx.minY = b.y0; bx.maxY = b.y1;
        const q = rayBox(bx, lo.x, lo.y, lo.z, inv(ld.x), inv(ld.y), inv(ld.z), best < 0 ? max : best); if (q < 0) continue; best = q;
        const nx = hitAxis === 0 ? hitSign : 0, nz = hitAxis === 2 ? hitSign : 0; mh.nx = nx * c + nz * s; mh.ny = hitAxis === 1 ? hitSign : 0; mh.nz = -nx * s + nz * c;
      }
    }
    return best;
  }
  const bx = {};

  /** Moves a body out of walls. Body radius up to PAD. res.ceil: the head touched something above and pos.y was lowered. skip: a car that does not count. */
  function collide(pos, radius, height, skip) {
    if (C.length !== known) sync(); res.ceil = false;
    if (!(Math.abs(pos.x) < 1e4 && Math.abs(pos.z) < 1e4)) pos.set(0, 20, 0);
    for (let it = 0; it < 4; it++) { let hit = false; const L = fine[fi(pos.z) * FN + fi(pos.x)];
      for (let i = 0; i < L.length; i++) { const c = L[i];
        if (c.maxY <= pos.y + EDGE || c.minY >= pos.y + height) continue;
        if (pos.x + radius <= c.minX || pos.x - radius >= c.maxX || pos.z + radius <= c.minZ || pos.z - radius >= c.maxZ) continue;
        const qx = Math.max(c.minX, Math.min(pos.x, c.maxX)), qz = Math.max(c.minZ, Math.min(pos.z, c.maxZ)), dx = pos.x - qx, dz = pos.z - qz, d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        // a jump against a ceiling stops the jump instead of shoving the body aside
        if (c.minY > pos.y + height * 0.55 && c.minY - height >= floorAt(L, pos, radius * 0.7) - 0.02) { pos.y = c.minY - height; res.ceil = true; continue; }
        if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (radius - d) / d; pos.x += dx * k; pos.z += dz * k; }
        else { const l = pos.x - c.minX, r = c.maxX - pos.x, n = pos.z - c.minZ, f = c.maxZ - pos.z, m = Math.min(l, r, n, f); if (m === l) pos.x = c.minX - radius; else if (m === r) pos.x = c.maxX + radius; else if (m === n) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius; }
        hit = true; }
      if (movers.length && pushOut(pos, radius, height, skip)) hit = true;
      if (!hit) break; }
    // rounded-rectangle bounds
    const R = 8, ax = Math.abs(pos.x) - (BX - R), az = Math.abs(pos.z) - (BZ - R);
    if (ax > 0 && az > 0) { const l = Math.hypot(ax, az); if (l > R) { pos.x = Math.sign(pos.x) * (BX - R + ax / l * R); pos.z = Math.sign(pos.z) * (BZ - R + az / l * R); } }
    else { if (ax > R) pos.x = Math.sign(pos.x) * BX; if (az > R) pos.z = Math.sign(pos.z) * BZ; }
    let fy = floorAt(fine[fi(pos.z) * FN + fi(pos.x)], pos, radius * 0.7); if (movers.length) fy = moverFloor(pos, radius * 0.7, fy, skip); if (!res.surface) res.surface = slabAt(pos.x, pos.z) > 0.6 ? 'concrete' : 'dirt';
    res.floorY = fy; if (pos.y < fy) pos.y = fy; res.grounded = pos.y <= fy + 0.03; return res;
  }

  /** Underside of the lowest box above height `from` over this footprint, or Infinity. */
  function ceiling(pos, radius, from) {
    if (C.length !== known) sync(); let y = Infinity; const r = radius * 0.95, L = fine[fi(pos.z) * FN + fi(pos.x)];
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (c.minY >= from && c.minY < y && pos.x + r > c.minX && pos.x - r < c.maxX && pos.z + r > c.minZ && pos.z - r < c.maxZ) y = c.minY; }
    return y;
  }

  // ---- rays ----
  let hitAxis = 0, hitSign = 0;
  function rayBox(c, ox, oy, oz, ix, iy, iz, max) { // slab test, returns distance or -1
    let a = (c.minX - ox) * ix, b = (c.maxX - ox) * ix, t0 = Math.min(a, b), t1 = Math.max(a, b), ax = 0;
    a = (c.minY - oy) * iy; b = (c.maxY - oy) * iy; let lo = Math.min(a, b), hi = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 1; } if (hi < t1) t1 = hi;
    a = (c.minZ - oz) * iz; b = (c.maxZ - oz) * iz; lo = Math.min(a, b); hi = Math.max(a, b); if (lo > t0) { t0 = lo; ax = 2; } if (hi < t1) t1 = hi;
    if (t1 < t0 || t0 < 0 || t0 > max) return -1; hitAxis = ax; hitSign = -Math.sign(ax === 0 ? ix : ax === 1 ? iy : iz); return t0;
  }
  const inv = (v) => 1 / (Math.abs(v) < 1e-8 ? (v < 0 ? -1e-8 : 1e-8) : v);
  function terrainRay(o, d, max) {
    let t = 0, prev = 0;
    for (let i = 0; i < 400 && t < max; i++) {
      const h = o.y + d.y * t - heightAt(o.x + d.x * t, o.z + d.z * t);
      if (h < 0) { let a = prev, b = t; for (let k = 0; k < 9; k++) { const m = (a + b) / 2; (o.y + d.y * m < heightAt(o.x + d.x * m, o.z + d.z * m)) ? b = m : a = m; } return b; }
      if (h > 14 && d.y >= 0) return -1;
      prev = t; t += Math.max(0.35, Math.min(h * 0.7, 6));
    }
    return -1;
  }
  const seen = new Uint32Array(1 << 15); let turn = 0;
  let bi = -1, axis = 0, sg = 0;
  /** Nearest solid collider along the ray, or any one when `any` is set. Walks the coarse cells in order. */
  function walk(ox, oy, oz, dx, dy, dz, max, any) {
    if (C.length !== known) sync(); if (++turn > 4e9) { seen.fill(0); turn = 1; }
    const ix = inv(dx), iy = inv(dy), iz = inv(dz); let best = max; bi = -1;
    let i = ri(ox), j = ri(oz); const LIM = RC * RN / 2, sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, tdx = Math.abs(ix) * RC, tdz = Math.abs(iz) * RC;
    let tx = ((i - RN / 2 + (sx > 0 ? 1 : 0)) * RC - ox) * ix, tz = ((j - RN / 2 + (sz > 0 ? 1 : 0)) * RC - oz) * iz, t = 0; if (Math.abs(dx) < 1e-7) tx = Infinity; if (Math.abs(dz) < 1e-7) tz = Infinity;
    if (Math.abs(ox) >= LIM || Math.abs(oz) >= LIM) { // from outside the grid: test everything
      for (let k = 0; k < C.length; k++) { if (C[k].thin) continue; const q = rayBox(C[k], ox, oy, oz, ix, iy, iz, best); if (q >= 0) { best = q; bi = k; axis = hitAxis; sg = hitSign; if (any) return best; } } return bi < 0 ? -1 : best; }
    while (t <= best) {
      const L = coarse[j * RN + i];
      for (let q = 0; q < L.length; q++) { const k = L[q]; if (seen[k] === turn) continue; seen[k] = turn; const c = rayBox(C[k], ox, oy, oz, ix, iy, iz, best); if (c >= 0 && (c < best || k > bi)) { best = c; bi = k; axis = hitAxis; sg = hitSign; if (any) return best; } }
      if (tx < tz) { t = tx; tx += tdx; i += sx; if (i < 0 || i >= RN) break; } else { t = tz; tz += tdz; if (t === Infinity) break; j += sz; if (j < 0 || j >= RN) break; }
    }
    return bi < 0 ? -1 : best;
  }
  function raycast(o, d, max = 200, out) {
    const first = walk(o.x, o.y, o.z, d.x, d.y, d.z, max, false), car = movers.length ? rayMovers(o.x, o.y, o.z, d.x, d.y, d.z, first < 0 ? max : first, false) : -1, best = car >= 0 ? car : first < 0 ? max : first;
    const g = terrainRay(o, d, best); if (g < 0 && bi < 0 && car < 0) return null;
    out = out || {}; out.point = out.point || new THREE.Vector3(); out.normal = out.normal || new THREE.Vector3();
    if (g >= 0) { out.distance = g; out.point.copy(o).addScaledVector(d, g); const { x, z } = out.point; out.normal.set(heightAt(x - 0.3, z) - heightAt(x + 0.3, z), 0.6, heightAt(x, z - 0.3) - heightAt(x, z + 0.3)).normalize(); out.surface = slabAt(x, z) > 0.6 ? 'concrete' : 'dirt'; }
    else if (car >= 0) { out.distance = car; out.point.copy(o).addScaledVector(d, car); out.normal.set(mh.nx, mh.ny, mh.nz); out.surface = 'metal'; }
    else { out.distance = best; out.point.copy(o).addScaledVector(d, best); out.normal.set(axis === 0 ? sg : 0, axis === 1 ? sg : 0, axis === 2 ? sg : 0); out.surface = C[bi].surface; }
    return out;
  }
  const dv = new THREE.Vector3();
  function lineOfSight(a, b) {
    dv.subVectors(b, a); const L = dv.length(); if (L < 1e-4) return true; dv.multiplyScalar(1 / L);
    if (walk(a.x, a.y, a.z, dv.x, dv.y, dv.z, L, true) >= 0) return false;
    if (movers.length && rayMovers(a.x, a.y, a.z, dv.x, dv.y, dv.z, L, true) >= 0) return false;
    return terrainRay(a, dv, L - 0.05) < 0;
  }

  return { collide, ceiling, raycast, lineOfSight, movers };
}
