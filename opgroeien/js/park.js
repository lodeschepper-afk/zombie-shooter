// The park for 6 to 14: playground, pond, maze, skate court, carousel and treehouse on the outdoor engine of the grown-ups' map.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { asset } from './bin.js';
import { installFog, loadAssets, createSky, createMaterials, sunDir, weather, SUN_AZ } from './world-mat.js';
import { Builder, rnd, rr, setSeed, setPlain, aside, between, mtx } from './world-kit.js';
import { createGrass, createDust } from './world-terrain.js';
import { buildShelters } from './world-shelter.js';
import { createClimbKit } from './world-climb.js';
import { createSolid } from './solid.js';
import { createHeights, createParkGround, createPond, slabAt } from './park-ground.js';
import { plantMaterials, plantTrees, plantHedges, fallingLeaves } from './park-trees.js';
import * as P from './park-map.js';

const { BX, BZ, POND, PLAY, PLAZA, SKATE, CAROUSEL, TREEHOUSE, MAZE } = P, V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;
const NOCAST = new Set(['fern', 'bush']), WET = new Set(['dock', 'boat']), SURF = { arch: 'metal', swing: 'metal', tower: 'metal', slide: 'metal', truck: 'metal', cart: 'metal', kiosk: 'metal', ramp: 'metal', dixi: 'metal', croc: 'metal', fountain: 'concrete', sandbox: 'wood', hedge: 'dirt' };

export async function createWorld({ scene, renderer, quality, onProgress }) {
  setSeed(612); installFog(); const pause = () => new Promise((r) => setTimeout(r, 0)), step = (p) => onProgress?.(p);
  const kinds = new Map(); const want = (k, m) => { if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(m); return m; };
  const [tex, plant, kit] = await Promise.all([loadAssets(quality, (p) => step(p * 0.4), false), plantMaterials(quality), fetch(asset('./assets/park/kit.json')).then((r) => r.json())]);
  const envMap = createSky(scene, renderer, tex), heightAt = createHeights(), M = createMaterials(tex, quality); await pause();
  M.hedge = weather(new THREE.MeshStandardMaterial({ map: plant.hedge, normalMap: plant.hedgeN, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.9, vertexColors: true }), tex, { dust: 0, streak: 0 });
  M.canvas = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.75, vertexColors: true }); M.pad = new THREE.MeshStandardMaterial({ color: 0x2b5f9a, roughness: 0.6, vertexColors: true });
  const B = new Builder(heightAt); B.occl = []; const low = quality.tier === 'low'; setPlain(low); const { disc, rail, ladder } = createClimbKit(B, low);

  // ---- things with a model
  const slides = [];
  /** Railings, ladder and gliding path of a slide; turned along with the model. */
  function climbable(W, x, y, z, ry, k) {
    const c = Math.round(Math.cos(ry)), s = Math.round(Math.sin(ry)), X = (a, d) => x + a * c + d * s, Z = (a, d) => z - a * s + d * c;
    for (const [L, thin] of [[W.thin, true], [W.under, false]]) for (const [a, b, y0, y1, d, e] of L) B.aabb(Math.min(X(a, d), X(b, e)), Math.max(X(a, d), X(b, e)), Math.min(Z(a, d), Z(b, e)), Math.max(Z(a, d), Z(b, e)), y + y0, y + y1, SURF[k], thin);
    const pts = W.slide.pts.map(([d, h]) => V(X(W.slide.x, d), y + h, Z(W.slide.x, d))), len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const a = pts[0], b = pts[pts.length - 1], l = Math.hypot(b.x - a.x, b.z - a.z); slides.push({ pts, len, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l });
    if (W.ladder) { const q = W.ladder, nx = s, nz = c, lx = X(q.x, q.z), lz = Z(q.x, q.z), bx = lx + nx * 0.7, bz = lz + nz * 0.7; B.ladders.push({ x: lx, z: lz, y0: y, y1: y + q.y, nx, nz, w: 0.28, top: V(lx - nx * 0.75, y + q.y, lz - nz * 0.75), bottom: V(bx, heightAt(bx, bz), bz) }); }
  }
  const q0 = new THREE.Quaternion(), e0 = new THREE.Euler(), one = V(1, 1, 1);
  for (const [k, x, z, r = 0, dy = 0, free] of P.PROPS) {
    const ry = free ?? r * PI / 2, y = WET.has(k) ? dy : heightAt(x, z) + dy; want(k, new THREE.Matrix4().compose(V(x, y, z), q0.setFromEuler(e0.set(0, ry, 0)), one)); const K = kit[k]; if (!K) continue;
    const W = P.CLIMB[k]; if (W) climbable(W, x, y, z, ry, k);
    const c = free === undefined ? Math.round(Math.cos(ry)) : 1, s = free === undefined ? Math.round(Math.sin(ry)) : 0; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [a, b, y0, y1, d, e] of W ? W.c : K.c) { const X = [a * c + d * s, b * c + e * s], Z = [-a * s + d * c, -b * s + e * c], u0 = x + Math.min(...X), u1 = x + Math.max(...X), v0 = z + Math.min(...Z), v1 = z + Math.max(...Z); B.aabb(u0, u1, v0, v1, y + y0 - (y0 < 0.05 ? 0.3 : 0), y + y1, SURF[k] || 'wood'); if (y0 < 0.3) { x0 = Math.min(x0, u0); x1 = Math.max(x1, u1); z0 = Math.min(z0, v0); z1 = Math.max(z1, v1); } }
    if (x1 > x0 && !['ramp', 'boat', 'gazebo', 'arch', 'swing'].includes(k)) B.occl.push([x0 + 0.1, x1 - 0.1, z0 + 0.1, z1 - 0.1, 0.5]);
    if (k === 'lamp') B.aabb(x - 0.09, x + 0.09, z - 0.09, z + 0.09, y, y + 4.3, 'metal'); if (k === 'hoop') B.aabb(x - 0.12, x + 0.12, z - 0.12 + (r ? 0.6 : -0.6), z + 0.12 + (r ? 0.6 : -0.6), y, y + 3.4, 'metal');
  }
  { const [, x, z] = P.PROPS.find((p) => p[0] === 'dock'); B.aabb(x - 4.45, x + 4.45, z - 2.05, z + 2.05, -1.2, 0.29, 'wood'); }
  for (const [x, z, r] of P.BUSHES) want('bush', new THREE.Matrix4().compose(V(x, heightAt(x, z) - 0.05, z), q0.setFromEuler(e0.set(0, r * PI / 2 + 0.3, 0)), one));

  // ---- built by hand: huts, treehouse, platform of the carousel, trampolines
  const bags = (x, z, l, n, ry) => { const c = Math.cos(ry), s = Math.sin(ry), y = heightAt(x, z); for (let r = 0; r < 3; r++) for (let i = 0; i < n - (r & 1); i++) { const a = -l / 2 + (i + 0.5 + (r & 1) * 0.5) * l / n; B.add(new THREE.CapsuleGeometry(0.09, l / n - 0.2, 3, 8).rotateZ(PI / 2).scale(1, 0.85, 1.4), 'wood', mtx(x + a * c, y + 0.08 + r * 0.15, z - a * s, 0, ry), { tint: rr(0.6, 0.9) }); } B.solid(x, z, l, 0.34, y - 0.2, y + 0.46, ry, 'wood'); };
  buildShelters(B, bags, P.SHELTERS);
  treehouse(B, heightAt, { rail, ladder }); clubhouse(B, heightAt, { rail }); watchtower(B, heightAt, { ladder });
  { const { x, z, r } = CAROUSEL, y = heightAt(x, z); B.add(new THREE.CylinderGeometry(r, r + 0.12, 0.34, 40), 'wood', mtx(x, y + 0.13, z), { tint: 0.75 }); B.add(new THREE.CylinderGeometry(r + 0.03, r + 0.03, 0.09, 40, 1, true), 'paintR', mtx(x, y + 0.26, z), {}); disc(x, z, r, y - 0.2, y + 0.3, 'wood'); disc(x, z, 0.75, y, y + 4.2, 'wood'); B.occl.push([x - 3.6, x + 3.6, z - 3.6, z + 3.6, 0.3]); }
  const jump = []; for (const [x, z] of P.TRAMPS) { const y = heightAt(x, z), R = 1.75, H = 0.62; jump.push([x, z, R - 0.1, y + H]); B.add(new THREE.CylinderGeometry(R - 0.22, R - 0.22, 0.02, 28), 'canvas', mtx(x, y + H - 0.02, z), { uv: 'keep', tint: 1 }); B.add(new THREE.TorusGeometry(R - 0.12, 0.15, 6, 28).rotateX(PI / 2).scale(1, 0.32, 1), 'pad', mtx(x, y + H, z), { uv: 'keep', tint: rr(0.8, 1.2) }); for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * PI + 0.3; B.add(new THREE.CylinderGeometry(0.028, 0.028, 1, 6), 'rust', between(V(x + Math.cos(a) * (R - 0.06), y - 0.05, z + Math.sin(a) * (R - 0.06)), V(x + Math.cos(a) * (R - 0.1), y + H, z + Math.sin(a) * (R - 0.1))), { tint: 1.2 }); } disc(x, z, R - 0.05, y + 0.25, y + H, 'dirt'); B.aabb(x - 0.9, x + 0.9, z - 0.9, z + 0.9, y, y + 0.3, 'dirt', true); B.occl.push([x - 1.2, x + 1.2, z - 1.2, z + 1.2, 0.25]); }
  // the gate: closed for good
  { const y = heightAt(0, BZ); for (const x of [-3.4, 3.4]) { B.box('brick', x, y - 0.3, BZ - 0.6, 0.8, 3.3, 0.8, { solid: 'concrete' }); B.box('conc', x, y + 3, BZ - 0.6, 1, 0.22, 1, {}); } for (let i = -10; i <= 10; i++) if (i) B.add(new THREE.CylinderGeometry(0.02, 0.02, 1, 5), 'rust', between(V(i * 0.285, y + 0.1, BZ - 0.6), V(i * 0.285, y + 2.5 + 0.35 * Math.cos(i / 10 * 1.4), BZ - 0.6)), {}); for (const h of [0.25, 1.3, 2.3]) B.box('rust', 0, y + h, BZ - 0.6, 6.1, 0.06, 0.05, {}); B.aabb(-3.1, 3.1, BZ - 0.7, BZ - 0.5, y, y + 2.7, 'metal'); }
  step(0.5); await pause();

  // ---- green: hedges, trees
  plantHedges(scene, plant, quality, heightAt, B, [{ segs: P.HEDGES, t: MAZE.t, h: MAZE.h, tint: 0 }, { segs: [[-BX - 0.6, -BZ - 0.6, BX + 0.6, -BZ - 0.6], [-BX - 0.6, -BZ - 0.6, -BX - 0.6, BZ + 0.6], [BX + 0.6, -BZ - 0.6, BX + 0.6, BZ + 0.6], [-BX - 0.6, BZ + 0.6, -3.9, BZ + 0.6], [3.9, BZ + 0.6, BX + 0.6, BZ + 0.6]], t: 1.1, h: 2.3, tint: 1, dens: 0.7 }]); await pause();
  for (const [a, b, c, d] of P.HEDGES) B.occl.push([Math.min(a, c) - 0.3, Math.max(a, c) + 0.3, Math.min(b, d) - 0.3, Math.max(b, d) + 0.3, 0.45]);
  const trees = [], hit = (x, z, r) => { if (P.pathAt(x, z) < r + 0.5 || P.oval(PLAY, x, z) < 1.12 || P.oval(POND, x, z) < 1.2 || Math.hypot(x - PLAZA.x, z - PLAZA.z) < 12 || Math.max(Math.abs(x - SKATE.x) - SKATE.w, Math.abs(z - SKATE.z) - SKATE.d) < 1.5 || Math.hypot(x - CAROUSEL.x, z - CAROUSEL.z) < 9 || P.inHut(x, z, 2.5) || Math.hypot(x - TREEHOUSE.x, z - TREEHOUSE.z) < 8 || Math.hypot(x - P.CLUB.x, z - P.CLUB.z) < 8 || Math.hypot(x - P.WATCH.x, z - P.WATCH.z) < 6 || (z < P.WATCH.z && z > 14 && Math.abs(x - P.WATCH.x * (z / P.WATCH.z)) < 3.4)) return true; if (x > MAZE.x0 - 2 && x < MAZE.x0 + 30 && z > MAZE.z0 - 2 && z < MAZE.z0 + 30) return true; for (const c of B.colliders) if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return true; return P.spots.some((s) => Math.hypot(s[1] - x, s[2] - z) < 1.6) || P.SPAWNS.some((s) => Math.hypot(s[0] - x, s[1] - z) < 2); };
  const sunny = (x, z) => { const l = Math.hypot(x, z) || 1; return (x * Math.sin(SUN_AZ) - z * Math.cos(SUN_AZ)) / l; }; // 1 = straight towards the low sun
  for (let i = 0, tries = 0; i < 46 && tries < 3000; tries++) { const x = rr(-BX + 2.5, BX - 2.5), z = rr(-BZ + 2.5, BZ - 2.5), h = rr(7, 12.5); if (hit(x, z, 0.7) || trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 6.5) || (sunny(x, z) > 0.8 && Math.hypot(x, z) > 24 && rnd() < 0.75)) continue; trees.push([x, z, h, i, Math.floor(rnd() * 7), 0]); i++; }
  const inside = trees.length; for (const [x, z, h] of trees) { const y = heightAt(x, z), r = h * 0.03; disc(x, z, r, y - 0.3, y + h * 0.5, 'wood'); }
  for (let i = 0, tries = 0; i < 150 && tries < 5000; tries++) { const x = rr(-88, 88), z = rr(-92, 92), d = Math.max(Math.abs(x) - BX, Math.abs(z) - BZ); if (d < 2.5 || d > 30 || trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 5)) continue; const s = sunny(x, z); if (s > 0.86 && rnd() < 0.8) continue; trees.push([x, z, rr(9, 15) * (s > 0.7 ? 0.62 : 1), i, Math.floor(rnd() * 7), d > 9 ? 1 : 0]); i++; }
  trees.push([TREEHOUSE.x, TREEHOUSE.z, 14.5, 2, 2, 2]); { const y = heightAt(TREEHOUSE.x, TREEHOUSE.z); disc(TREEHOUSE.x, TREEHOUSE.z, 0.46, y - 0.3, y + 7, 'wood'); }
  plantTrees(scene, plant, quality, heightAt, trees); step(0.6); await pause();
  for (let i = 0; i < 90; i++) { const a = rnd() * 2 * PI, k = rr(1.02, 1.16), x = POND.x + Math.cos(a) * POND.rx * k, z = POND.z + Math.sin(a) * POND.rz * k; if (P.pathAt(x, z) < 1 || (Math.abs(z + 24) < 2 && x > POND.x)) continue; want('fern', new THREE.Matrix4().compose(V(x, heightAt(x, z) - 0.04, z), q0.setFromEuler(e0.set(0, rnd() * 6.3, 0)), V(1, 1, 1).multiplyScalar(rr(0.6, 1.2)))); }
  for (const t of trees.slice(0, inside)) for (let i = 0; i < 2; i++) { const a = rnd() * 6.3, x = t[0] + Math.cos(a) * rr(0.7, 1.8), z = t[1] + Math.sin(a) * rr(0.7, 1.8); if (P.pathAt(x, z) > 0.6) want('fern', new THREE.Matrix4().compose(V(x, heightAt(x, z) - 0.04, z), q0.setFromEuler(e0.set(0, a, 0)), V(1, 1, 1).multiplyScalar(rr(0.5, 1)))); }

  // ---- models
  const loader = new GLTFLoader(), turn = [], rows = [], FAR = { fern: 30, bush: 48, bench: 50, kidbike: 42, tire: 46, stump: 42, picnic: 52, dixi: 60, cart: 60, pony: 45, dog: 45, bug: 45, seesaw: 55, board: 50 }; let done = 0, live = [['spinner', ...P.SPINNER, 0, 0.55], ['carousel', CAROUSEL.x, CAROUSEL.z, 0.3, 0.16]];
  const tidy = (m) => { for (const t of ['map', 'normalMap', 'roughnessMap']) if (m[t]) m[t].anisotropy = quality.anisotropy || 4; m.envMapIntensity = 0.95; if (m.transparent && m.map) { m.transparent = false; m.alphaTest = 0.3; } return m; };
  // the horses of the carousel are long gone: spring riders from the playground took their places
  const bob = []; async function riders(o) { const G = await Promise.all(['pony', 'dog', 'bug'].map(async (k) => { const g = (await loader.loadAsync(asset(`./assets/park/props/${k}.glb`))).scene; g.traverse((q) => { if (q.isMesh) { tidy(q.material); q.castShadow = q.receiveShadow = true; q.raycast = () => {}; } }); return g; })), pole = new THREE.CylinderGeometry(0.022, 0.022, 2.6, 8), brass = new THREE.MeshStandardMaterial({ color: 0xc79a4a, metalness: 0.8, roughness: 0.35 });
    for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI, h = new THREE.Group(), m = G[i % 3].clone(), p = new THREE.Mesh(pole, brass); m.rotation.y = i % 3 ? 0 : -PI / 2; m.scale.setScalar(1.1); h.add(m); p.position.y = 1.32; p.castShadow = true; const s = new THREE.Group(); s.position.set(Math.cos(a) * 2.95, 0, Math.sin(a) * 2.95); s.rotation.y = -a + PI; s.add(p, h); o.add(s); bob.push(h); } }
  const load = async (k) => { const g = (await loader.loadAsync(asset(`./assets/park/props/${k}.glb`))).scene; g.updateMatrixWorld(true); step(0.6 + 0.25 * ++done / (kinds.size + live.length)); return g; }, mm = new THREE.Matrix4();
  await Promise.all([...[...kinds].map(async ([k, L]) => { const g = await load(k); g.traverse((q) => { if (!q.isMesh) return; const im = new THREE.InstancedMesh(q.geometry, tidy(q.material), L.length); L.forEach((m, i) => im.setMatrixAt(i, mm.multiplyMatrices(m, q.matrixWorld))); im.castShadow = !NOCAST.has(k); im.receiveShadow = true; im.matrixAutoUpdate = false; im.raycast = () => {}; im.name = 'prop ' + k; im.computeBoundingSphere(); scene.add(im); if (FAR[k] && L.length > 1) { const all = im.instanceMatrix.array.slice(); im.frustumCulled = false; rows.push({ im, all, n: L.length, far: FAR[k] * (quality.tier === 'high' ? 1.5 : 1) }); } }); }),
    ...live.map(async ([k, x, z, dy, w]) => { const g = await load(k), o = new THREE.Group(); o.add(g); o.position.set(x, heightAt(x, z) + dy, z); o.name = 'turning ' + k; g.traverse((q) => { if (q.isMesh) { tidy(q.material); if (k === 'carousel') { const m = q.material; q.material = new THREE.MeshStandardMaterial({ map: m.map, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.05 }); } q.castShadow = q.receiveShadow = true; q.raycast = () => {}; } }); scene.add(o); if (k === 'carousel') await riders(o); turn.push({ k, o, w, v: w, x, z, r: k === 'spinner' ? 1.45 : CAROUSEL.r, y: o.position.y }); })]);
  { const [x, z] = P.SPINNER, y = heightAt(x, z); disc(x, z, 1.35, y - 0.2, y + 0.38, 'metal'); B.occl.push([x - 1, x + 1, z - 1, z + 1, 0.3]); }

  B.build(scene, M); setPlain(false); step(0.88); await pause();
  const dens = await createParkGround(scene, tex, quality, heightAt, trees.map(([x, z, h]) => [x, z, h * 0.34]), B.occl); step(0.94); await pause();
  const wind = createGrass(scene, tex, quality, heightAt, dens, [], [0.62, 1.12, 0.5], quality.tier === 'high' ? 0.5 : 0.36, quality.tier === 'high' ? 16 : 24, (x, z) => Math.abs(x - P.CLUB.x) < P.CLUB.w / 2 + 0.4 && Math.abs(z - P.CLUB.z) < P.CLUB.d / 2 + 0.4, quality.tier !== 'high'), pond = createPond(scene, tex, quality), dust = createDust(scene, tex, quality), leaves = fallingLeaves(scene, plant, quality);

  // ---- sun
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.72, 0.45), 7.5), ext = quality.tier === 'high' ? 42 : quality.tier === 'medium' ? 32 : 25; sun.castShadow = true; sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 1; sc.far = 190; sun.shadow.bias = -0.0004; sun.shadow.normalBias = quality.tier === 'high' ? 0.035 : 0.06; sun.shadow.radius = 1.6; scene.add(sun, sun.target);

  const api = { ownCar: null }, C = B.colliders, solid = createSolid({ api, C, heightAt, slabAt, BX, BZ }), { raycast } = solid;
  // ---- gameplay points
  const free = (x, z, r, y = heightAt(x, z)) => { if (Math.abs(x) > BX - 1.5 || Math.abs(z) > BZ - 1.5) return false; for (const c of C) if (c.maxY > y + 0.4 && c.minY < y + 1.8 && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false; return true; };
  const at = (x, z) => V(x, heightAt(x, z), z), playerStart = { pos: at(0.4, 25), yaw: 0 }, enemySpawns = P.SPAWNS.filter(([x, z]) => free(x, z, 0.6)).map(([x, z]) => at(x, z)), coverPoints = [];
  for (const c of C) { const h = c.maxY - heightAt((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2), w = c.maxX - c.minX, d = c.maxZ - c.minZ; if (c.thin || h < 0.65 || h > 3.2 || Math.max(w, d) < 0.8 || Math.max(w, d) > 20) continue; const mx = (c.minX + c.maxX) / 2, mz = (c.minZ + c.maxZ) / 2; for (const [x, z] of [[c.minX - 0.6, mz], [c.maxX + 0.6, mz], [mx, c.minZ - 0.6], [mx, c.maxZ + 0.6]]) if (free(x, z, 0.4) && !P.inHut(x, z) && !coverPoints.some((p) => Math.hypot(p.x - x, p.z - z) < 1.6)) coverPoints.push(at(x, z)); }
  const pickups = [[-BX + 3, -BZ + 3], [BX - 3, BZ - 3], [-BX + 3, BZ - 3], [BX - 3, -BZ + 3], [2, 27], [24, 12]].filter(([x, z]) => free(x, z, 0.3)).map(([x, z]) => at(x, z));

  /** Small things far away are left out: nobody sees them there. */
  function thin(c) { for (const { im, all, n, far } of rows) { let k = 0; const out = im.instanceMatrix.array; for (let i = 0; i < n; i++) { const o = i * 16, dx = all[o + 12] - c.x, dz = all[o + 14] - c.z; if (dx * dx + dz * dz > far * far) continue; for (let j = 0; j < 16; j++) out[k * 16 + j] = all[o + j]; k++; } im.count = k; im.visible = k > 0; im.instanceMatrix.needsUpdate = true; } }
  let sift = 0; const fwd = V(), ctr = V(), right = V().crossVectors(V(0, 1, 0), sunDir).normalize(), up = V().crossVectors(sunDir, right), texel = 2 * ext / quality.shadowSize; let last = 0;
  function update(dt, t, camera) {
    plant.time.value = pond.value = t; if (leaves) leaves.value = t; if (wind) { wind.value = t; if (wind.meshes) for (const m of wind.meshes) m.visible = camera.position.distanceToSquared(m.boundingSphere.center) < (m.userData.far + m.boundingSphere.radius) ** 2; }
    if ((sift -= dt) < 0) { sift = 0.35; thin(camera.position); }
    if (dust) { dust.uT.value = t; dust.px.value = renderer.domElement.height * 0.9; } for (const q of turn) q.o.rotation.y = t * q.v; bob.forEach((h, i) => { h.position.y = 0.2 + 0.16 * Math.sin(t * 1.1 + i * 2.1); });
    camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() > 1e-6) fwd.normalize(); ctr.copy(camera.position).addScaledVector(fwd, ext * 0.62);
    const a = Math.round(ctr.dot(right) / texel) * texel, b = Math.round(ctr.dot(up) / texel) * texel, c = ctr.dot(sunDir); ctr.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(sunDir, c); sun.target.position.copy(ctr); sun.position.copy(ctr).addScaledVector(sunDir, 110); sun.target.updateMatrixWorld();
  }
  /** Whoever stands on the roundabout or the carousel turns along. Returns how far to turn the view. */
  function carry(pos, dt) { for (const q of turn) { const dx = pos.x - q.x, dz = pos.z - q.z; if (dx * dx + dz * dz > q.r * q.r || Math.abs(pos.y - q.y) > 0.6) continue; const a = q.v * dt, c = Math.cos(a), s = Math.sin(a); pos.x = q.x + dx * c + dz * s; pos.z = q.z - dx * s + dz * c; return a; } return 0; }
  /** Upward speed for feet that land here, 0 where nothing springs. */
  const spring = (pos, fall) => (jump.some(([x, z, r, y]) => Math.abs(pos.y - y) < 0.12 && Math.hypot(pos.x - x, pos.z - z) < r) ? Math.min(12.5, Math.max(6.5, -fall * 0.6 + 6)) : 0);
  step(1); const _o = V(), _u = V(0, 1, 0);
  return Object.assign(api, { heightAt, colliders: C, ladders: B.ladders, ...solid, exposure: 1, alarm: false, roofAt: (x, z) => (raycast(_o.set(x, heightAt(x, z) + 1, z), _u, 14) ? 0 : 46), enemySpawns, coverPoints, playerStart, pickups, sun, sunDir, envMap, materials: M, noise: tex.noise, update, carry, spring, slides, tune: CAROUSEL });
}

function treehouse(B, h, { rail, ladder }) {
  const { x, z, y, half: H } = TREEHOUSE, y0 = h(x, z), Y = y0 + y, wood = (a, b, c, w, hh, d, o = {}) => B.box('wood', x + a, Y + b, z + c, w, hh, d, { tint: rr(0.7, 1.05), ...o });
  // deck around the trunk: boards on beams, held by struts
  for (let i = 0; i < 13; i++) { const c = -H + (i + 0.5) * 2 * H / 13; if (Math.abs(c) < 0.45) { wood(-H / 2 - 0.25, -0.06, c, H - 0.5, 0.06, 0.37); wood(H / 2 + 0.25, -0.06, c, H - 0.5, 0.06, 0.37); } else wood(0, -0.06, c, 2 * H, 0.06, 0.37); }
  B.aabb(x - H, x + H, z - H, z + H, Y - 0.24, Y, 'wood'); for (const a of [-1.7, -0.62, 0.62, 1.7]) wood(a, -0.24, 0, 0.12, 0.18, 2 * H); for (const [a, c] of [[1.9, 1.9], [-1.9, 1.9], [1.9, -1.9], [-1.9, -1.9]]) B.add(new THREE.CylinderGeometry(0.07, 0.08, 1, 7), 'wood', between(V(x + a * 0.18, Y - 2.3, z + c * 0.18), V(x + a, Y - 0.2, z + c)), { tint: 0.8 });
  // hut on the north half, open to the south
  const t = 0.07, W = 2.2; wood(0, 0, -H + 0.12, 2 * W, 1.95, t, { solid: 'wood' }); for (const s of [-1, 1]) { wood(s * W, 0, -1.5, t, 0.8, 2, { solid: 'wood' }); wood(s * W, 1.4, -1.5, t, 0.5, 2, { solid: 'wood' }); wood(s * W, 0, -0.52, 0.1, 2.1, 0.1); }
  for (const s of [-1, 1]) { B.add(new THREE.BoxGeometry(2.75, 0.07, 2.8), 'roof', mtx(x + s * 1.24, Y + 2.38, z - 1.45, 0, 0, -s * 0.38), { tint: 0.8 }); } B.aabb(x - 2.5, x + 2.5, z - 2.85, z - 0.1, Y + 2.05, Y + 2.6, 'metal');
  for (const s of [-1, 1]) { rail(x + s * H, z - 0.4, x + s * H, z + H, Y, 'wood'); } rail(x - H, z + H, x - 0.5, z + H, Y, 'wood'); rail(x + 0.5, z + H, x + H, z + H, Y, 'wood'); ladder(x, z + H + 0.06, 0, 1, y0, Y);
  B.occl.push([x - 0.5, x + 0.5, z - 0.5, z + 0.5, 0.4]);
}

/** Clubhouse next to the playground: brick, two ways in, windows to shoot from and stairs to a roof with a wall around it. */
function clubhouse(B, h, { rail }) {
  const { x, z, w, d } = P.CLUB, y0 = h(x, z), F = y0 + 0.14, H = 2.65, T = 0.26, hx = w / 2, hz = d / 2, top = F + H + 0.24;
  const put = (mat, x0, x1, a, b, z0, z1, o = {}) => { if (x1 - x0 < 0.01 || b - a < 0.01 || z1 - z0 < 0.01) return; B.box(mat, (x0 + x1) / 2, a, (z0 + z1) / 2, x1 - x0, b - a, z1 - z0, { tint: rr(0.86, 1), ...o }); };
  put('conc', x - hx - 0.3, x + hx + 0.3, y0 - 0.5, F, z - hz - 0.3, z + hz + 0.3, { solid: 'concrete' });
  // a wall with holes: [from, to, sill, head]; sill 0 is a doorway
  const wall = (alongX, c, from, to, holes) => { const seg = (p, q, a, b) => { if (alongX) { put('brick', p, q, F + a, F + b, c - T / 2, c + T / 2, { solid: 'concrete', bevel: 0.004 }); } else put('brick', c - T / 2, c + T / 2, F + a, F + b, p, q, { solid: 'concrete', bevel: 0.004 }); }; let p = from;
    for (const [q, r, a, b] of holes) { seg(p, q, 0, H); seg(q, r, 0, a); seg(q, r, b, H); p = r; const f = 0.07, o = { tint: 0.9 }; if (alongX) { put('wood', q, r, F + b - f, F + b, c - T / 2 - 0.03, c + T / 2 + 0.03, o); if (a) put('wood', q - 0.05, r + 0.05, F + a - 0.02, F + a + 0.05, c - T / 2 - 0.08, c + T / 2 + 0.08, o); for (const e of [q, r - f]) put('wood', e, e + f, F + a, F + b, c - T / 2 - 0.03, c + T / 2 + 0.03, o); } else { put('wood', c - T / 2 - 0.03, c + T / 2 + 0.03, F + b - f, F + b, q, r, o); if (a) put('wood', c - T / 2 - 0.08, c + T / 2 + 0.08, F + a - 0.02, F + a + 0.05, q - 0.05, r + 0.05, o); for (const e of [q, r - f]) put('wood', c - T / 2 - 0.03, c + T / 2 + 0.03, F + a, F + b, e, e + f, o); } } seg(p, to, 0, H); };
  wall(true, z + hz - T / 2, x - hx, x + hx, [[x - 3.2, x - 1.8, 0.8, 1.9], [x - 0.6, x + 0.9, 0, 2.15], [x + 1.9, x + 3.3, 0.8, 1.9]]);
  wall(true, z - hz + T / 2, x - hx, x + hx, [[x - 2.9, x - 1.5, 0.8, 1.9]]);
  wall(false, x + hx - T / 2, z - hz + T, z + hz - T, [[z - 1.9, z - 0.4, 0, 2.15], [z + 0.6, z + 1.9, 0.8, 1.9]]);
  wall(false, x - hx + T / 2, z - hz + T, z + hz - T, [[z - 0.7, z + 0.7, 0.8, 1.9]]);
  // roof with a wall to duck behind; gaps to look through
  put('conc', x - hx - 0.18, x + hx + 0.18, F + H, top, z - hz - 0.18, z + hz + 0.18, { solid: 'concrete', occDown: 0.4 });
  const par = (x0, x1, z0, z1) => { put('brick', x0, x1, top, top + 0.62, z0, z1, { solid: 'concrete', bevel: 0.004 }); put('conc', x0 - 0.04, x1 + 0.04, top + 0.62, top + 0.7, z0 - 0.04, z1 + 0.04, { solid: 'concrete' }); };
  par(x - hx, x + hx, z + hz - 0.2, z + hz); par(x - hx, x - hx + 0.2, z - hz, z + hz - 0.2); par(x + hx - 0.2, x + hx, z - hz, z + hz - 0.2); par(x - hx + 0.2, x - 1.5, z - hz, z - hz + 0.2); par(x - 0.1, x + hx - 0.2, z - hz, z - hz + 0.2);
  // stairs along the back
  const n = 12, up = top - y0, run = 0.32, zs = z - hz - 0.95, a0 = x + 3.8; for (let i = 0; i < n; i++) { const q = a0 - (i + 1) * run, b = y0 + up * (i + 1) / n; put('conc', q, q + run + 0.03, b - 0.12, b, zs - 0.6, zs + 0.6, { tint: rr(0.85, 1) }); B.aabb(q, q + run, zs - 0.6, zs + 0.6, y0 - 0.2, b, 'concrete'); }
  const e = a0 - n * run; put('conc', e - 1.5, e + 0.02, top - 0.14, top, zs - 0.6, z - hz, { solid: 'concrete' }); for (const s of [-0.6, 0.5]) put('brick', a0 - n * run, a0 - 0.35, y0 - 0.2, y0 + 0.02, zs + s, zs + s + 0.1); for (const s of [-1.35, -0.12]) put('brick', e + s, e + s + 0.12, y0 - 0.2, top - 0.14, zs - 0.55, zs - 0.43, { solid: 'concrete' });
  for (const s of [-0.56, 0.56]) B.add(new THREE.CylinderGeometry(0.09, 0.09, 1, 4), 'wood', between(V(a0 - 0.1, y0 + 0.02, zs + s), V(e, top - 0.2, zs + s)), { tint: 0.8 });
  rail(e - 1.5, zs - 0.58, e, zs - 0.58, top); rail(e - 1.48, zs - 0.58, e - 1.48, z - hz - 0.2, top);
  for (let i = 0; i < 4; i++) { const p = a0 - (i * 3 + 1.5) * run, b = y0 + up * (i * 3 + 1.5) / n; B.add(new THREE.CylinderGeometry(0.022, 0.022, 0.95, 6), 'rust', mtx(p, b + 0.45, zs - 0.58), {}); } B.add(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), 'rust', between(V(a0 - 0.4, y0 + 1.1, zs - 0.58), V(e, top + 1.02, zs - 0.58)), {});
  // colours of the playground, long faded
  const C = ['paintR', 'paintB', 'paint']; for (let i = 0; i < 14; i++) { const p = x - hx + 0.3 + i * 0.6; put(C[i % 3], p, p + 0.56, F + 2.28, F + 2.5, z + hz - 0.02, z + hz + 0.03, { tint: 1.2 }); }
  // inside: benches, a cupboard, a table on its side as cover
  for (const [a, b, c, e2] of [[-3.8, -1.6, -2.62, -2.22], [1, 3.8, -2.62, -2.22]]) { put('wood', x + a, x + b, F + 0.4, F + 0.46, z + c, z + e2, { solid: 'wood', occ: 0.6 }); for (const q of [a + 0.1, b - 0.18]) put('wood', x + q, x + q + 0.08, F, F + 0.4, z + c + 0.04, z + e2 - 0.04, { occ: 0.5 }); }
  put('paintB', x - 3.9, x - 3.42, F, F + 1.75, z + 1.3, z + 2.55, { solid: 'metal', occ: 0.6 }); put('wood', x + 0.9, x + 1, F, F + 0.85, z - 0.7, z + 0.9, { solid: 'wood', occ: 0.7 }); for (const q of [-0.55, 0.7]) put('wood', x + 1, x + 1.65, F + 0.05, F + 0.12, z + q, z + q + 0.07, { occ: 0.6 });
  B.occl.push([x - hx, x + hx, z - hz, z + hz, 0.2]);
}

/** Watchtower on the picnic field: a ladder up, boards to duck behind, a roof against the sun. */
function watchtower(B, h, { ladder }) {
  const { x, z, y, half: H } = P.WATCH, y0 = h(x, z), Y = y0 + y, wood = (a, b, c, w, hh, d, o = {}) => B.box('wood', x + a, Y + b, z + c, w, hh, d, { tint: rr(0.7, 1.05), ...o });
  for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const X = x + a * (H - 0.12), Z = z + c * (H - 0.12); B.box('wood', X, y0 - 0.4, Z, 0.2, y + 2.7, 0.2, { tint: 0.85, solid: 'wood' }); }
  for (const s of [-1, 1]) { const e = H - 0.12; for (const [a, b] of [[0.3, 2.3], [2.4, 4.3]]) { B.add(new THREE.BoxGeometry(0.06, 1, 0.12), 'wood', between(V(x - e, y0 + a, z + s * e), V(x + e, y0 + b, z + s * e)), { tint: 0.8 }); B.add(new THREE.BoxGeometry(0.06, 1, 0.12), 'wood', between(V(x + s * e, y0 + b, z - e), V(x + s * e, y0 + a, z + e)), { tint: 0.8 }); } }
  for (let i = 0; i < 11; i++) wood(0, -0.06, -H + (i + 0.5) * 2 * H / 11, 2 * H, 0.06, 2 * H / 11 - 0.015); for (const a of [-1.4, 0, 1.4]) wood(a, -0.24, 0, 0.12, 0.18, 2 * H); B.aabb(x - H, x + H, z - H, z + H, Y - 0.24, Y, 'wood');
  // boards all around, with the way in on the south side
  const side = (ax, c, p, q) => { for (let i = 0; i < 3; i++) { const m = (p + q) / 2, l = q - p, b = 0.04 + i * 0.23; ax ? wood(m, b, c, l, 0.2, 0.05) : wood(c, b, m, 0.05, 0.2, l); } ax ? wood((p + q) / 2, 0.76, c, q - p, 0.06, 0.14) : wood(c, 0.76, (p + q) / 2, 0.14, 0.06, q - p); ax ? B.aabb(x + p, x + q, z + c - 0.05, z + c + 0.05, Y, Y + 0.8, 'wood') : B.aabb(x + c - 0.05, x + c + 0.05, z + p, z + q, Y, Y + 0.8, 'wood'); };
  side(true, -H + 0.03, -H, H); side(false, -H + 0.03, -H, H); side(false, H - 0.03, -H, H); side(true, H - 0.03, -H, -0.5); side(true, H - 0.03, 0.5, H); ladder(x, z + H + 0.06, 0, 1, y0, Y);
  for (const s of [-1, 1]) B.add(new THREE.BoxGeometry(2.5, 0.07, 2 * H + 0.7), 'roof', mtx(x + s * 1.12, Y + 2.62, z, 0, 0, -s * 0.36), { tint: 0.85 }); B.aabb(x - 2.2, x + 2.2, z - 2.2, z + 2.2, Y + 2.25, Y + 2.9, 'metal');
  B.occl.push([x - 1.7, x + 1.7, z - 1.7, z + 1.7, 0.45]);
}
