// Everything people hold, and the loose things in the park.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadWorldModels } from './weapon.js';
import { mesh } from './kit.js';
export const KINDS = ['bird', 'duck', 'rabbit', 'goose', 'npc'];
export const SIZE = { bird: 0.34, duck: 0.42, rabbit: 0.4, goose: 0.55, npc: 0.6 }, MID = { bird: 0.2, duck: 0.28, rabbit: 0.25, goose: 0.45, npc: 0.95 };
export const NPCS = [['oma', 'Oma Truus'], ['jogger', 'Jogger Kim'], ['wachter', 'Boswachter Bas']];
/** What you can carry. gun: comes with its own hands and movement (weapon.js); cd in seconds; mag: shots before reloading. */
export const ITEMS = {
  fist: { name: 'Vuisten', cd: 0.34, reach: 2.4 }, bat: { name: 'Knuppel', cd: 0.72, reach: 3.1 }, chick: { name: 'Rubberen kip', cd: 0.42, reach: 2.8 }, bread: { name: 'Brood', cd: 0.6 }, flame: { name: 'Vlammenwerper' },
  knife: { name: 'Mes', gun: 1, reach: 2.5 }, axe: { name: 'Strijdbijl', gun: 1, reach: 3.2 }, drum: { name: 'Trommelpistool', gun: 1 }, shotgun: { name: 'Pompgeweer', gun: 1 }, rifle: { name: 'Geweer', gun: 1 }, bayonet: { name: 'Bajonetgeweer', gun: 1 }, heavy: { name: 'Zwaar geweer', gun: 1 }, lightning: { name: 'Bliksemgeweer', gun: 1 }, minigun: { name: 'Minigun', gun: 1 }, rpg: { name: 'RPG', gun: 1 },
  gold: { name: 'Gouden kip', cd: 0.42, reach: 3.2 },
};
export const ORDER = Object.keys(ITEMS), LOOT = ['', ...ORDER.slice(1, -1)]; // a loot spot holds one letter: the place in this list, base 36
/** How others see two-handed things: the grip from the right shoulder, and where the left hand goes. */
export const HOLD = { flame: { at: [0.02, -0.2, 0.3], left: [0, 0.03, -0.4] } };
for (const [k, g] of [['rifle', [0, 0.04, -0.33]], ['bayonet', [0, 0.035, -0.32]], ['heavy', [0, 0.03, -0.36]], ['shotgun', [0, 0.035, -0.325]], ['lightning', [0, -0.012, -0.245]]]) HOLD[k] = { at: [0.06, -0.09, 0.3], left: g };
HOLD.drum = { at: [0.1, -0.05, 0.46], left: [-0.028, -0.05, 0] }; HOLD.minigun = { at: [0.02, -0.46, 0.2], left: [0, 0.215, -0.14] }; HOLD.rpg = { at: [0.02, -0.05, 0.14], left: [0, 0.08, -0.175] };
/** The things that were stolen from the party. */
export const FEAST = [['taart', 'de taart'], ['ballon', 'de ballonhond'], ['radio', 'de radio'], ['cadeau', 'het cadeau'], ['broodjes', 'de broodjes']];
const LIB = {}, PROPS = { knuppel: ['z', 0.92], kip: ['x', 0.62], brood: ['x', 0.24], radio: ['x', 0.42], cadeau: ['y', 0.36], ballon: ['y', 0.5], taart: ['y', 0.42], tafel: ['z', 2.3], bank: ['x', 2.0] };
let gun = null; const metal = (c, r = 0.35, m = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
export async function loadProps(tick) {
  const gl = new GLTFLoader(); await Promise.all([loadWorldModels().then((f) => { gun = f; tick?.(); }), ...Object.entries(PROPS).map(async ([k, [ax, len]]) => { const o = (await gl.loadAsync(`./assets/props/${k}.glb`)).scene, b = new THREE.Box3(), g = new THREE.Group(), flat = []; o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; if (k !== 'ballon' && k !== 'taart') m.material.metalness *= 0.4; } }); o.updateMatrixWorld(true); o.traverse((m) => { if (m.isSkinnedMesh) flat.push(m); }); for (const m of flat) { m.skeleton.update(); const q = m.geometry.clone(), P = q.attributes.position, v = new THREE.Vector3(), a = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).toArray(a, i * 3); } for (const n of ['normal', 'tangent', 'skinIndex', 'skinWeight']) q.deleteAttribute(n); q.setAttribute('position', new THREE.BufferAttribute(a, 3)); q.computeVertexNormals(); const w = new THREE.Mesh(q, m.material); w.castShadow = true; m.removeFromParent(); o.clear(); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.setScalar(1); o.add(w); } o.updateMatrixWorld(true); b.setFromObject(o, true); const s = len / (b.max[ax] - b.min[ax]), c = b.getCenter(new THREE.Vector3()); o.scale.multiplyScalar(s); o.position.sub(c.multiplyScalar(s)); o.userData.h = (b.max.y - b.min.y) * s; g.add(o); LIB[k] = g; tick?.(); })]);
}
/** A thing from the park, standing on its foot. */
export const prop = (k) => { const g = LIB[k].clone(); g.children[0].position.y += g.children[0].userData.h / 2; return g; };
const upright = (m) => { const o = new THREE.Group(); m.rotation.x = -Math.PI / 2; o.add(m); return o; }; // these are modelled standing up
const goldMat = metal('#ffc83a', 0.2, 1);
const TOOLS = {
  bat: () => { const g = LIB.knuppel.clone(), o = new THREE.Group(); g.rotation.y = Math.PI; g.position.z = -0.34; o.add(g); return o; },
  chick: () => { const g = LIB.kip.clone(), o = new THREE.Group(); g.rotation.set(0, Math.PI / 2, 0); g.position.z = -0.25; o.add(g); return o; },
  gold: () => { const o = TOOLS.chick(); o.traverse((m) => { if (m.isMesh) m.material = goldMat; }); return o; },
  bread: () => { const g = LIB.brood.clone(), o = new THREE.Group(); g.rotation.y = Math.PI / 2; g.position.set(0, 0.03, -0.08); o.add(g); return o; },
  tas: () => { const m = new THREE.MeshStandardMaterial({ color: '#5a2530', roughness: 0.45 }), o = new THREE.Group(); o.add(mesh([['pill', [0.085, 0.16, 16], '#5a2530', [0, 0, -0.26], [0, 0, 0], [0.55, 0.9, 1.5]]], m), mesh([['ring', [0.09, 0.009], '#5a2530', [0, 0, -0.1], [0, 1.57, 0]]], m), mesh([['box', [0.1, 0.02, 0.05], '#caa24a', [0, 0, -0.15]]], metal('#d8b25a', 0.3))); return o; },
  flame: () => { const o = new THREE.Group(), a = metal('#4b5157', 0.42), b = metal('#1d1f22', 0.6, 0.6), r = metal('#8c2219', 0.45, 0.55), c = metal('#b98a3e', 0.3), H = Math.PI / 2, P = (m, ...l) => o.add(mesh(l, m));
    P(a, ['tube', [0.016, 0.016, 0.5, 20], '#fff', [0, 0.06, -0.36], [H, 0, 0]], ['tube', [0.03, 0.03, 0.16, 20], '#fff', [0, 0.06, -0.05], [H, 0, 0]], ['tube', [0.024, 0.024, 0.06, 20], '#fff', [0, 0.06, -0.24], [H, 0, 0]]); P(b, ['tube', [0.042, 0.03, 0.12, 24], '#fff', [0, 0.06, -0.66], [H, 0, 0]], ['tube', [0.044, 0.044, 0.012, 24], '#fff', [0, 0.06, -0.72], [H, 0, 0]], ['box', [0.034, 0.12, 0.045], '#fff', [0, -0.02, 0.01], [-0.25, 0, 0]], ['box', [0.03, 0.045, 0.16], '#fff', [0, 0.06, 0.1]], ['pill', [0.022, 0.09, 12], '#fff', [0, 0.02, -0.4], [H, 0, 0]]);
    P(r, ['pill', [0.062, 0.2, 24], '#fff', [0, -0.045, -0.2], [H, 0, 0]], ['pill', [0.045, 0.16, 20], '#fff', [0.07, 0.02, -0.16], [H, 0, 0]]); P(c, ['tube', [0.0635, 0.0635, 0.014, 24], '#fff', [0, -0.045, -0.12], [H, 0, 0]], ['tube', [0.0635, 0.0635, 0.014, 24], '#fff', [0, -0.045, -0.28], [H, 0, 0]], ['ring', [0.03, 0.005], '#fff', [0, 0.02, -0.32], [0, H, 0]], ['tube', [0.006, 0.006, 0.36, 8], '#fff', [0.026, 0.045, -0.5], [H, 0, 0]]); o.userData.muzzle = new THREE.Vector3(0, 0.06, -0.75); return o; },
};
/** Something to hold: the grip is at the origin, it points along -z. */
export const tool = (id) => (TOOLS[id] ? TOOLS[id]() : ITEMS[id]?.gun || id === 'rocket' ? (id === 'axe' || id === 'knife' ? upright(gun(id)) : gun(id)) : new THREE.Group());
