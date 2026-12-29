// Small shared helpers and models for safehouse fittings and pickups. All textures are drawn on one canvas atlas.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box } from './world-kit.js';
import { STAGE } from './stage.js';

export const place = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));

/** Merge parts into one geometry with vertex colours: [geometry, 0xcolour]. UVs are metre scaled so detail maps fit. */
export function merge(parts) {
  const c = new THREE.Color();
  return mergeGeometries(parts.map(([g, hex]) => {
    if (g.index) g = g.toNonIndexed();
    const n = g.attributes.position.count, p = g.attributes.position, N = g.attributes.normal, col = new Float32Array(n * 3), uv = new Float32Array(n * 2); c.set(hex);
    for (let i = 0; i < n; i++) {
      col.set([c.r, c.g, c.b], i * 3); const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i));
      uv[i * 2] = (ax > ay && ax > az ? p.getZ(i) : p.getX(i)) * 1.1; uv[i * 2 + 1] = (ay > ax && ay > az ? p.getZ(i) : p.getY(i)) * 1.1;
    }
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  }), false);
}

// ---- decal atlas: 4 x 4 cells of 256 px ----
const CELL = { cross: [0, 0], heart: [1, 0], ammo: [2, 0], warn: [3, 0], zuid: [0, 1, 4, 1], noord: [0, 2, 4, 1], rules: [0, 3], scr: [1, 3], hint: [2, 3, 2, 1], west: [0, 4, 4, 1], oost: [0, 4, 4, 1] };
function drawAtlas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1280; const x = c.getContext('2d');
  const cell = (k, f) => { const [i, j] = CELL[k]; x.save(); x.translate(i * 256, j * 256); x.beginPath(); x.rect(0, 0, (CELL[k][2] || 1) * 256, 256); x.clip(); f(); x.restore(); };
  const txt = (s, px, y, size, col, w) => { x.fillStyle = col; x.font = `700 ${size}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, px, y, w); };
  cell('cross', () => { x.fillStyle = '#e9e7df'; x.beginPath(); x.arc(128, 128, 116, 0, 7); x.fill(); x.fillStyle = '#1d7a45'; x.fillRect(100, 44, 56, 168); x.fillRect(44, 100, 168, 56); });
  cell('heart', () => { x.fillStyle = '#f2efe6'; x.beginPath(); x.moveTo(128, 222); x.bezierCurveTo(-20, 120, 40, 20, 128, 82); x.bezierCurveTo(216, 20, 276, 120, 128, 222); x.fill(); x.fillStyle = '#b3541e'; x.beginPath(); for (const [i, p] of [[140, 70], [92, 140], [124, 140], [110, 196], [166, 118], [132, 118]].entries()) i ? x.lineTo(...p) : x.moveTo(...p); x.fill(); });
  cell('ammo', () => { txt('MUNITIE', 128, 84, 72, '#d8cfa6', 240); txt('GEMENGD  480', 128, 150, 38, '#d8cfa6', 236); x.fillStyle = '#d8cfa6'; for (let i = 0; i < 5; i++) { x.fillRect(68 + i * 26, 200, 14, 30); x.beginPath(); x.arc(75 + i * 26, 200, 7, Math.PI, 0); x.fill(); } });
  cell('warn', () => { for (let i = -4; i < 12; i++) { x.fillStyle = i % 2 ? '#c99a1c' : '#1d1b18'; x.beginPath(); x.moveTo(i * 40, 256); x.lineTo(i * 40 + 40, 256); x.lineTo(i * 40 + 168, 0); x.lineTo(i * 40 + 128, 0); x.fill(); } });
  for (const [k, s] of [['zuid', 'ZUID'], ['noord', 'NOORD'], ['west', STAGE.id === 'park' ? 'OOST' : 'WEST']]) cell(k, () => { // sprayed stencil
    x.fillStyle = '#e4dcc4'; x.fillRect(24, 40, 14, 176); x.fillRect(986, 40, 14, 176); txt('SAFEHOUSE ' + s, 512, 134, 190, '#e4dcc4', 900);
    x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 9; i++) x.fillRect(90 + i * 101, 30, 7, 200);
    let q = 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 1500; i++) { x.globalAlpha = r() * 0.8; x.beginPath(); x.arc(r() * 1024, r() * 256, r() * r() * 9, 0, 7); x.fill(); } });
  cell('rules', () => { x.fillStyle = '#d9d2bd'; x.fillRect(20, 6, 216, 244); txt('HUISREGELS', 128, 40, 40, '#28231c', 200); ['Deur altijd dicht.', 'Wapens in de kast.', 'Neem 1 medkit mee.', 'Niemand is gewoon', 'aan het zwaaien.'].forEach((s, i) => txt(s, 128, 86 + i * 34, 27, '#28231c', 200)); });
  cell('scr', () => { let q = 99; const r = () => (q = (q * 16807) % 2147483647) / 2147483647; x.lineCap = 'round';
    for (let i = 0; i < 22; i++) { const a = r() * 200 + 10, b = r() * 170 + 10; for (let k = 0; k < 4; k++) { x.strokeStyle = `rgba(${150 + r() * 70 | 0},${140 + r() * 60 | 0},${125 + r() * 50 | 0},${0.35 + r() * 0.5})`; x.lineWidth = 1 + r() * 2; x.beginPath(); x.moveTo(a + k * 7, b + r() * 8); x.quadraticCurveTo(a + k * 7 + 8, b + 25, a + k * 7 + r() * 18 - 4, b + 40 + r() * 40); x.stroke(); } } });
  cell('hint', () => { x.fillStyle = '#2c4634'; x.fillRect(6, 60, 500, 136); txt('EHBO', 256, 130, 116, '#e9e7df', 460); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let atlas = null;
/** Flat quad facing +Z that shows an atlas cell. */
export function decalGeo(k, w, h) {
  const [i, j, a = 1, b = 1] = CELL[k], g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv;
  for (let n = 0; n < 4; n++) u.setXY(n, (i + u.getX(n) * a) / 4, 1 - (j + (1 - u.getY(n)) * b) / 5);
  return g;
}

export function createKit(world) {
  atlas ||= drawAtlas();
  const src = world.materials?.paint;
  const mk = (rough, metal, extra) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, normalMap: src?.normalMap || null, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: src?.roughnessMap || null, ...extra });
  return {
    body: mk(0.95, 0.05), metal: mk(0.8, 0.55),
    decal: new THREE.MeshStandardMaterial({ map: atlas, transparent: true, roughness: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    make: mk,
  };
}

// ---- models: y = 0 is the bottom, +Z is the front ----
const lathe = (pts, n = 12) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), n);
const cyl = (r, h, n = 10) => new THREE.CylinderGeometry(r, r, h, n);
export function itemGeometry(kind) {
  const P = [], D = [];
  if (kind === 'medkit') { // green field case
    const G = 0x2f5a3f, K = 0x24282a, M = 0x9a9a94;
    P.push([place(box(0.36, 0.13, 0.24, 0.022), 0, 0.066, 0), G], [place(box(0.36, 0.085, 0.24, 0.022), 0, 0.176, 0), G], [place(box(0.366, 0.012, 0.246, 0.003), 0, 0.133, 0), K]);
    for (const s of [-1, 1]) P.push([place(box(0.034, 0.055, 0.012, 0.003), s * 0.11, 0.14, 0.123), M], [place(box(0.022, 0.05, 0.02, 0.004), s * 0.055, 0.235, 0), K], [place(box(0.014, 0.19, 0.02, 0.004), s * 0.182, 0.11, 0.07), K], [place(box(0.014, 0.19, 0.02, 0.004), s * 0.182, 0.11, -0.07), K]);
    P.push([place(box(0.13, 0.018, 0.026, 0.006), 0, 0.262, 0), K]);
    D.push(place(decalGeo('cross', 0.11, 0.11), 0, 0.2195, 0.0, -Math.PI / 2), place(decalGeo('cross', 0.085, 0.085), 0, 0.068, 0.1212));
  } else if (kind === 'life') { // defibrillator
    const O = 0xb65a20, K = 0x202224, S = 0x5a6660;
    P.push([place(box(0.3, 0.1, 0.26, 0.03), 0, 0.052, 0), K], [place(box(0.29, 0.07, 0.25, 0.028), 0, 0.128, 0), O], [place(box(0.12, 0.012, 0.07, 0.004), -0.06, 0.167, -0.06), S], [place(cyl(0.018, 0.02, 14), 0.08, 0.168, -0.06), 0x2f8a4d]);
    for (const s of [-1, 1]) P.push([place(box(0.03, 0.06, 0.03, 0.006), s * 0.09, 0.1, -0.14), K]); P.push([place(box(0.21, 0.03, 0.035, 0.008), 0, 0.125, -0.158), K]);
    for (let i = 0; i < 6; i++) P.push([place(new THREE.TorusGeometry(0.03, 0.005, 5, 10), 0.15, 0.05 + i * 0.011, 0.03, Math.PI / 2), K]);
    D.push(place(decalGeo('heart', 0.12, 0.12), 0, 0.1645, 0.05, -Math.PI / 2), place(decalGeo('heart', 0.075, 0.075), 0, 0.066, 0.1312));
  } else if (kind === 'ammo') { // steel ammunition box with an open lid
    const G = 0x454a2e, K = 0x2c2f22, B = 0x9c7436, R = 0x7a4a2c;
    P.push([place(box(0.42, 0.2, 0.012, 0.003), 0, 0.1, 0.11), G], [place(box(0.42, 0.2, 0.012, 0.003), 0, 0.1, -0.11), G], [place(box(0.012, 0.2, 0.22, 0.003), 0.205, 0.1, 0), G], [place(box(0.012, 0.2, 0.22, 0.003), -0.205, 0.1, 0), G], [place(box(0.41, 0.012, 0.22, 0.002), 0, 0.007, 0), K]);
    P.push([place(box(0.43, 0.014, 0.235, 0.004), 0, 0.262, -0.187, 1.15), G], [place(box(0.43, 0.03, 0.01, 0.003), 0, 0.185, 0.121), K], [place(box(0.05, 0.075, 0.012, 0.003), 0, 0.16, 0.126), K]);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 13; i++) { const x = -0.18 + i * 0.03, z = -0.075 + r * 0.05; P.push([place(lathe([[0.0065, 0], [0.0065, 0.04], [0.0045, 0.047], [0.0045, 0.054], [0.0001, 0.054]], 7), x, 0.125, z), B], [place(lathe([[0.0042, 0], [0.0036, 0.012], [0.0001, 0.024]], 6), x, 0.179, z), R]); }
    P.push([place(box(0.4, 0.12, 0.2, 0.004), 0, 0.068, 0), 0x3a2f22]);
    D.push(place(decalGeo('ammo', 0.17, 0.17), -0.1, 0.095, 0.1166));
  }
  return { body: merge(P), decal: D.length ? mergeGeometries(D) : null };
}
