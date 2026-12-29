// The hospital as the rest of the game sees it: picture, light, collision, rays and the places where things happen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as MAP from './map.js';
import { packCharts } from './charts.js';
import { asset } from './bin.js';
import { installLight, loadHospital, hospitalMaterials, makeNoise, flick, lightAt } from './hospital-mat.js';
import { buildPanes, buildBeams, buildSigns, createDust } from './hospital-fx.js';

const { BOUNDS, ROOMS, OPEN, SUN } = MAP;
export async function createWorld({ scene, renderer, quality, onProgress }) {
  const tex = await loadHospital(quality, (p) => onProgress?.(p * 0.45)); tex.noise = makeNoise(); installLight(tex);
  const pause = () => new Promise((r) => setTimeout(r, 0)), sunDir = new THREE.Vector3(...SUN), heightAt = () => 0;
  scene.background = new THREE.Color(0.02, 0.022, 0.024); scene.fog = new THREE.FogExp2(0x2a2d2c, 0.006);
  const M = hospitalMaterials(tex, quality, MAP.lamps, ROOMS); M.paint = new THREE.MeshStandardMaterial({ normalMap: tex.paint_n, roughnessMap: tex.paint_arm });

  // ---- one mesh per room and kind of surface; rooms out of sight are not drawn
  const rooms = ROOMS.map((r) => { const g = new THREE.Group(); g.name = 'room ' + r.name; g.matrixAutoUpdate = false; scene.add(g); return { ...r, g, on: true, doors: [] }; });
  const roomIx = (x, z) => { for (let i = 0; i < rooms.length; i++) { const r = rooms[i]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return i; } return -1; };
  { const { charts, W, H } = packCharts(MAP.quads), bins = new Map(), n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    MAP.quads.forEach((q, i) => { u.set(...q.u); v.set(...q.v); n.crossVectors(u, v).normalize(); const room = Math.max(0, roomIx(q.o[0] + (q.u[0] + q.v[0]) / 2 + n.x * 0.16, q.o[2] + (q.u[2] + q.v[2]) / 2 + n.z * 0.16)), k = room + (q.style < 5 && n.y > 0.9 ? 'f' : 'w'); let b = bins.get(k); if (!b) bins.set(k, b = { room, floor: k.endsWith('f'), p: [], n: [], l: [], s: [], t: [], i: [] });
      const [cx, cy, cw, ch] = charts[i], o = b.p.length / 3; for (const [a, e] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { b.p.push(q.o[0] + q.u[0] * a + q.v[0] * e, q.o[1] + q.u[1] * a + q.v[1] * e, q.o[2] + q.u[2] * a + q.v[2] * e); b.n.push(n.x, n.y, n.z); b.l.push((cx + 0.5 + a * (cw - 1)) / W, (cy + 0.5 + e * (ch - 1)) / H); b.s.push(q.style); b.t.push(...q.col); } b.i.push(o, o + 1, o + 2, o, o + 2, o + 3); });
    for (const b of bins.values()) { const g = new THREE.BufferGeometry(), A = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); A('position', b.p, 3); A('normal', b.n, 3); A('lm', b.l, 2); A('sty', b.s, 1); A('tint', b.t, 3); g.setIndex(b.i); const m = new THREE.Mesh(g, b.floor ? M.floor : M.wall); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'static'; rooms[b.room].g.add(m); } }
  onProgress?.(0.5); await pause();

  // ---- props: one instanced mesh per part of a model, filled with what stands in the visible rooms
  const kinds = new Map(); for (const p of MAP.props) { if (!kinds.has(p.k)) kinds.set(p.k, []); const o = new THREE.Object3D(); o.position.set(p.x, p.y, p.z); o.rotation.set(p.rx, p.ry, p.rz, 'YXZ'); o.scale.setScalar(p.s); o.updateMatrix(); kinds.get(p.k).push({ room: Math.max(0, roomIx(p.x, p.z)), m: o.matrix.clone() }); }
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), loader = new GLTFLoader(), sets = []; let done = 0;
  await Promise.all([...kinds].map(async ([k, list]) => { const g = (await loader.loadAsync(asset(`./assets/hospital/props/${k}.glb`))).scene; g.updateMatrixWorld(true); const parts = [];
    g.traverse((q) => { if (!q.isMesh) return; const m = q.material; for (const t of ['map', 'normalMap', 'roughnessMap']) if (m[t]) m[t].anisotropy = quality.anisotropy; if (m.transparent) m.depthWrite = false; m.envMapIntensity = 0.9; if (k === 'exit' || k === 'xray') m.emissiveIntensity = k === 'exit' ? 3 : 1.6;
      const im = new THREE.InstancedMesh(q.geometry, m, list.length); im.frustumCulled = false; im.receiveShadow = true; im.name = 'prop ' + k; im.renderOrder = 60; im.raycast = () => {}; im.matrixAutoUpdate = false; scene.add(im); parts.push({ im, base: q.matrixWorld.clone() }); }); const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).length(); for (const p of list) { p.x = p.m.elements[12]; p.z = p.m.elements[14]; p.r = size * p.m.getMaxScaleOnAxis() * 0.6 + 0.3; } sets.push({ list, parts }); onProgress?.(0.5 + 0.35 * ++done / kinds.size); }));
  const mm = new THREE.Matrix4(); /** Only what stands in a visible room, about in view and large enough to notice. */
  function fillProps(x = 0, z = 0, mid = 0, half = 9) { for (const s of sets) { let n = 0; for (const p of s.list) { if (!rooms[p.room].on) continue; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (half < 3 && d > p.r + 1.5 && (d > p.r * 42 || Math.abs(wrap(Math.atan2(dx, dz) - mid)) > half + 0.12 + p.r / d)) continue; for (const q of s.parts) q.im.setMatrixAt(n, mm.multiplyMatrices(p.m, q.base)); n++; } for (const q of s.parts) { q.im.count = n; q.im.visible = n > 0; q.im.instanceMatrix.needsUpdate = true; } } }

  const inRoom = (x, z) => rooms[Math.max(0, roomIx(x, z))].g; buildPanes(MAP.panes, inRoom, tex); const beams = quality.tier === 'low' ? null : buildBeams(MAP, inRoom, tex); buildSigns(MAP.signs, inRoom); const dust = createDust(scene, quality);

  // ---- which rooms can be seen: from room to room through the openings, inside the angle that is left
  for (const o of OPEN) { if (o.kind === 'win') continue; const c = (o.p + o.q) / 2, [a, b] = o.axis === 'x' ? [roomIx(o.at - 0.5, c), roomIx(o.at + 0.5, c)] : [roomIx(c, o.at - 0.5), roomIx(c, o.at + 0.5)]; if (a < 0 || b < 0) continue; const seg = o.axis === 'x' ? [o.at, o.p, o.at, o.q] : [o.p, o.at, o.q, o.at]; rooms[a].doors.push({ to: b, seg }); rooms[b].doors.push({ to: a, seg }); }
  let key = '', last = 0, hops = new Uint8Array(rooms.length); const vis = new Uint8Array(rooms.length), cf = new THREE.Vector3();
  function look(camera) {
    const x = camera.position.x, z = camera.position.z; let r0 = roomIx(x, z); if (r0 < 0) r0 = last; last = r0; vis.fill(0); hops.fill(99); vis[r0] = 1; hops[r0] = 0; camera.getWorldDirection(cf); const steep = Math.hypot(cf.x, cf.z) < 0.75, mid = Math.atan2(cf.x, cf.z), half = steep ? Math.PI : Math.min(Math.PI, Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.max(1, camera.aspect)) + 0.35 + Math.abs(cf.y));
    const go = (r, lo, hi, from, deep) => { for (const d of rooms[r].doors) { if (d.to === from) continue; const [ax, az, bx, bz] = d.seg, cx = Math.max(Math.min(ax, bx), Math.min(Math.max(ax, bx), x)), cz = Math.max(Math.min(az, bz), Math.min(Math.max(az, bz), z)); let l = lo, h = hi;
      if (Math.hypot(cx - x, cz - z) > 0.8) { const a = wrap(Math.atan2(ax - x, az - z) - mid), b = a + wrap(Math.atan2(bx - x, bz - z) - mid - a); let s = Math.min(a, b) - 0.02, e = Math.max(a, b) + 0.02; l = Math.max(lo, s); h = Math.min(hi, e); if (l >= h) { s += s < 0 ? Math.PI * 2 : -Math.PI * 2; e = s + Math.abs(b - a) + 0.04; l = Math.max(lo, s); h = Math.min(hi, e); if (l >= h) continue; } }
      vis[d.to] = 1; hops[d.to] = Math.min(hops[d.to], deep + 1); if (deep < 14) go(d.to, l, h, r, deep + 1); } }; go(r0, -half, half, -1, 0);
    const k = vis.join('') + '|' + Math.round(mid * 12) + '|' + Math.round(x / 0.7) + '|' + Math.round(z / 0.7) + '|' + half.toFixed(1); if (k === key) return; key = k;
    // near rooms first, so that what is hidden behind them costs nothing
    rooms.forEach((r, i) => { r.on = r.g.visible = !!vis[i]; if (vis[i]) for (const m of r.g.children) if (m.name === 'static') m.renderOrder = 1 + hops[i]; }); fillProps(x, z, mid, half);
  }
  fillProps(); onProgress?.(0.9); await pause();

  // ---- what shiny things mirror: the corridor, photographed once
  { const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(0.05, 60, cube); cc.position.set(-35, 1.7, 19.5); cc.updateMatrixWorld(true); const q = scene.environment; const black = new THREE.PMREMGenerator(renderer), e0 = black.fromScene(new THREE.Scene()).texture; scene.environment = e0; cc.update(renderer, scene); const env = black.fromCubemap(cube.texture).texture; black.dispose(); cube.dispose(); scene.environment = env; flick.w = Math.max(0.4, lightAt(tex, -35, 1.7, 19.5)); }

  // ---- shadows under everything that moves: a light from above that only takes away
  const sun = new THREE.DirectionalLight(0xffffff, 1e-4), ext = quality.tier === 'high' ? 16 : 12; sun.castShadow = true; sun.shadow.mapSize.set(quality.shadowSize / 2, quality.shadowSize / 2); const sc = sun.shadow.camera; sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 0.1; sc.far = 12; sun.shadow.bias = -0.002; sun.shadow.normalBias = 0.05; sun.shadow.radius = 5; scene.add(sun, sun.target);
  const torch = new THREE.SpotLight(0xfff0d8, 0, 24, 0.72, 1, 1.3); torch.castShadow = false; scene.add(torch, torch.target);

  const C = MAP.colliders;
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
  let api = { ownCar: null }; const movers = [], near = (m, x, z, r) => m.on && (m.x - x) ** 2 + (m.z - z) ** 2 < (3.2 + r) ** 2;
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
    if (!(Math.abs(pos.x) < 1e4 && Math.abs(pos.z) < 1e4)) pos.set(playerStartRef.pos.x, playerStartRef.pos.y, playerStartRef.pos.z);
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
    pos.x = Math.max(BOUNDS.x0 + 0.3, Math.min(BOUNDS.x1 - 0.3, pos.x)); pos.z = Math.max(BOUNDS.z0 + 0.3, Math.min(BOUNDS.z1 - 0.3, pos.z));
    let fy = floorAt(fine[fi(pos.z) * FN + fi(pos.x)], pos, radius * 0.7); if (movers.length) fy = moverFloor(pos, radius * 0.7, fy, skip); if (!res.surface) res.surface = 'concrete';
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
  const terrainRay = (o, d, max) => { if (d.y > -1e-6) return -1; const t = -o.y / d.y; return t >= 0 && t < max ? t : -1; };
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
    if (g >= 0) { out.distance = g; out.point.copy(o).addScaledVector(d, g); out.normal.set(0, 1, 0); out.surface = 'concrete'; }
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

  // ---- gameplay points ----
  const free = (x, z, r, y = 0) => { if (roomIx(x, z) < 0) return false; for (const c of C) if (c.maxY > y + 0.4 && c.minY < y + 1.8 && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false; return true; };
  const P = (x, z) => new THREE.Vector3(x, 0, z), playerStart = { pos: P(MAP.START.x, MAP.START.z), yaw: MAP.START.yaw };
  const enemySpawns = MAP.ENEMIES.filter(([x, z]) => free(x, z, 0.45)).map(([x, z]) => P(x, z)), coverPoints = [];
  for (const c of C) { const h = c.maxY, w = c.maxX - c.minX, d = c.maxZ - c.minZ; if (c.thin || h < 0.65 || h > 3.2 || c.minY > 0.8 || Math.max(w, d) < 0.8) continue; const mx = (c.minX + c.maxX) / 2, mz = (c.minZ + c.maxZ) / 2; for (const [x, z] of [[c.minX - 0.6, mz], [c.maxX + 0.6, mz], [mx, c.minZ - 0.6], [mx, c.maxZ + 0.6]]) if (free(x, z, 0.4) && !coverPoints.some((p) => Math.hypot(p.x - x, p.z - z) < 1.3)) coverPoints.push(P(x, z)); }
  const pickups = [P(-44, -43), P(59, 43)], ladders = MAP.ladders.map((l) => ({ ...l, top: new THREE.Vector3(...l.top), bottom: new THREE.Vector3(...l.bottom) }));
  /** Height of the ceiling, or of the glass above a skylight. */
  const roofAt = (x, z) => rooms[Math.max(0, roomIx(x, z))].h;

  let ta = 0, tb = 0, va = 1, vb = 1, glow = 0; const fwd = new THREE.Vector3();
  /** The eye gets used to the dark: how much more or less light the picture needs where the camera looks. */
  let eyeT = 0, eyeWant = 1, eyeNow = 0;
  function adapt(dt, camera) {
    if ((eyeT -= dt) < 0) { eyeT = 0.12; const c = camera.position, yaw = Math.atan2(fwd.x, fwd.z), r = rooms[Math.max(0, roomIx(c.x, c.z))]; let s = 0, n = 0; for (const a of [-0.6, -0.3, 0, 0.3, 0.6]) for (const d of [0.5, 2, 4, 7, 11]) { const x = c.x + Math.sin(yaw + a) * d, z = c.z + Math.cos(yaw + a) * d; if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue; s += Math.log(lightAt(tex, x, 1.4, z) + 0.05); n++; } if (n) eyeWant = Math.max(0.5, Math.min(3, 1.25 * Math.pow(0.5 / Math.exp(s / n), 0.5))); }
    eyeNow = eyeNow ? eyeNow + (eyeWant - eyeNow) * (1 - Math.exp(-(eyeWant < eyeNow ? 3.5 : 1.6) * dt)) : eyeWant; api.exposure = eyeNow;
  }
  function update(dt, t, camera) {
    // lamps that are about to give up: long stretches of light, then a stutter
    if ((ta -= dt) < 0) { va = va > 0.5 ? (Math.random() < 0.5 ? 0.08 : 0.4) : 1; ta = va > 0.9 ? (Math.random() < 0.4 ? 0.08 : 0.6 + Math.random() * 4.5) : 0.03 + Math.random() * 0.12; } if ((tb -= dt) < 0) { vb = vb > 0.5 ? 0.05 : 1; tb = vb > 0.5 ? (Math.random() < 0.5 ? 0.06 : 1 + Math.random() * 6) : 0.04 + Math.random() * (Math.random() < 0.15 ? 1.6 : 0.12); }
    flick.x = va; flick.y = vb; const al = api.alarm ? 0.5 + 0.5 * Math.sin(t * 3.4) : 0; flick.z = al * al;
    look(camera); if (dust) dust.update(t, renderer.domElement.height, lightAt(tex, camera.position.x, camera.position.y, camera.position.z)); if (beams) beams.value = t;
    // a torch comes on by itself where it is dark
    const want = Math.max(0, Math.min(1, 1.25 - lightAt(tex, camera.position.x, camera.position.y, camera.position.z) * 0.9)); glow += (want - glow) * (1 - Math.exp(-3 * dt)); camera.getWorldDirection(fwd); torch.intensity = 15 * glow * (api.torch ?? 1); torch.position.copy(camera.position); torch.position.y -= 0.12; torch.target.position.copy(camera.position).addScaledVector(fwd, 5); torch.target.updateMatrixWorld(); adapt(dt, camera);
    const tx = 2 * ext / sun.shadow.mapSize.x, x = Math.round((camera.position.x + fwd.x * ext * 0.6) / tx) * tx, z = Math.round((camera.position.z + fwd.z * ext * 0.6) / tx) * tx; sun.target.position.set(x, 0, z); sun.position.set(x + 0.7, 7.8, z + 0.5); sun.target.updateMatrixWorld();
  }
  onProgress?.(1); playerStartRef = playerStart;
  return api = { ownCar: null, alarm: false, exposure: 1, heightAt, roofAt, colliders: C, movers, ladders, collide, ceiling, raycast, lineOfSight, enemySpawns, coverPoints, playerStart, pickups, sun, sunDir: null, envMap: scene.environment, materials: M, noise: tex.noise, update, rooms, lightAt: (x, y, z) => lightAt(tex, x, y, z) };
}
let playerStartRef;
