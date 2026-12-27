// Pickups in the yard and in the safehouses, plus the "what can I use here" query.
import * as THREE from 'three';
import { createKit, itemGeometry } from './item-models.js';

const NAMES = { rifle: 'geweer', bayonet: 'bajonetgeweer', axe: 'strijdbijl', drum: 'trommelpistool', heavy: 'zwaar geweer', minigun: 'minigun', rpg: 'RPG' };
const LABEL = { medkit: 'Medkit pakken', life: 'Extra leven pakken', ammo: 'Munitie pakken' };
// [kind, x, z, yaw, weapon, up]. Things lie on the highest support that is less than 1.6 m above the ground, or below `up` when given.
const SPOTS = [
  // around the start and the house
  ['weapon', 3.6, 35.4, 0.5, 'drum'], ['medkit', 0.55, -20, 0.3], ['ammo', -1, 11, 0.4], ['ammo', -16, 8, 2.2], ['ammo', 5, -17.5, 0.2], ['ammo', 23, 5, 0.8], ['ammo', -20, 26, 1.7], ['ammo', 19.5, -19.5, 1.1],
  ['medkit', -23, -7.5, 0.5], ['medkit', 9.6, 2.9, 1.5], ['medkit', 7.6, 11.6, 0.3], ['medkit', 21.4, 21, 2.4], ['medkit', -27.5, 21, 0.9],
  ['weapon', 23.6, -23.1, 0.15, 'heavy'], ['weapon', -9.6, 8.6, 1.0, 'rifle'], ['weapon', 1.2, -23.8, 0.4, 'bayonet'], ['weapon', -18.4, 24.8, 0.9, 'axe'],
  // in the house: kitchen table, worktop, side table, bed, crate in the store room, roof
  ['weapon', 17.9, 35.4, 1.2, 'drum'], ['medkit', 18.4, 33.05, 0.1], ['ammo', 14.8, 38.86, 0.2], ['medkit', 13.35, 41.6, 1.4], ['ammo', 16.5, 41, 0.4], ['ammo', 10.2, 35, 1.5], ['life', 12, 41, 0.4, null, 5],
  // the zones further out, on the ground or on something low
  ['ammo', 52, -20, 0.4], ['medkit', 58, 8, 1.2], ['weapon', 55.3, -11, 0.7, 'drum'], ['ammo', 57, 44, 0.2], ['medkit', 51, 40, 1.1], ['ammo', -52, 48, 0.6], ['medkit', -60, 46, 0.2], ['weapon', -58, 19.5, 0.4, 'drum'],
  ['ammo', 15, 66, 0.9], ['medkit', 22, 66, 0.4], ['ammo', 36, -62, 0.4], ['medkit', 26, -56, 1.4], ['ammo', -30, -66, 0.8], ['medkit', -34, -58, 0.3], ['ammo', -52, -20, 1.9], ['medkit', -44, 14, 0.7], ['ammo', 2, 60, 0.3], ['ammo', 40, 34, 0.7],
  // the two big ones need a ladder: on the roof of the house, on the high platform in the east, and one more of each further out
  ['weapon', 15, 37.2, 0.5, 'minigun', 5], ['weapon', 38.3, 25.3, 1.3, 'rpg', 7], ['weapon', 17.5, 62.5, 0.8, 'rpg', 6], ['weapon', 58, -16.65, 1.5, 'minigun', 16],
  // rewards for climbing
  ['life', 3.5, -47, 0.3, null, 20], ['weapon', 10.2, -48.9, 0.6, 'heavy', 20], ['life', 55, -16.6, 0.2, null, 16], ['life', 59, 46, 0.6, null, 12], ['weapon', 52, 42, 0.3, 'rifle', 12], ['life', -55, 50, 0.5, null, 9], ['ammo', 15, 61.5, 0.2, null, 6],
  ['life', -24, 74, 0.4, null, 8], ['medkit', -46, -26, 0.1, null, 8], ['ammo', 38.5, 26, 0.8, null, 7], ['medkit', -8, -66, 0.8, null, 8], ['life', 27.2, -54.2, 0.2, null, 9.4], ['life', -57, -73.5, 0.7, null, 9], ['ammo', -48.5, 5, 0.1, null, 6], ['medkit', 21, -68, 0.2, null, 5],
];
// inside the safehouses, in local (u, v): on the crate next to the cot
const HOUSE = [['medkit', 0.97, 2.22, 0.2], ['ammo', 2.05, 2.2, 0.1]];

/** Soft upright glow that marks a weapon from far away; it dies out close by so it never hides the thing itself. */
function createBeam() {
  const geo = new THREE.CylinderGeometry(0.16, 0.22, 5, 14, 1, true).translate(0, 2.5, 0);
  const mat = new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: { k: { value: 1 } },
    vertexShader: 'varying vec3 vN, vP; varying float vH; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalMatrix * normal; vH = position.y / 5.0; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform float k; varying vec3 vN, vP; varying float vH; void main() { vec3 n = normalize(vN), v = normalize(-vP); float e = abs(dot(normalize(n.xz), normalize(v.xz))); float a = pow(e, 3.0) * pow(1.0 - vH, 1.6) * smoothstep(2.5, 9.0, length(vP)) * k; gl_FragColor = vec4(vec3(1.0, 0.62, 0.22) * a, 1.0); }' });
  return { geo, mat };
}

export function createItems({ scene, world, safehouses, quality, weaponModel }) {
  const kit = createKit(world), group = new THREE.Group(); group.name = 'items'; scene.add(group);
  const mats = { medkit: kit.make(0.9, 0.05, { emissive: 0x1f5a38 }), life: kit.make(0.85, 0.05, { emissive: 0xb65a20 }), ammo: kit.make(0.8, 0.35, { emissive: 0x9a8a3c }) };
  for (const m of Object.values(mats)) m.emissiveIntensity = 0.05;
  const geo = { medkit: itemGeometry('medkit'), life: itemGeometry('life'), ammo: itemGeometry('ammo') };
  const list = [], spots = [], eye = new THREE.Vector3(), d = new THREE.Vector3();

  const beam = createBeam(); let eyeAge = 9, tick = 0;
  const support = (x, z, r, up) => { let y = world.heightAt(x, z); const top = up ?? y + 1.6;
    for (const c of world.colliders) if (!c.thin && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ && c.maxY > y && c.maxY < top) y = c.maxY; return y; };

  function addSpot(kind, x, z, yaw, weapon, up) {
    const id = list.length, pos = new THREE.Vector3(x, support(x, z, 0.1, up), z), obj = new THREE.Group();
    if (kind === 'weapon') { // lying on its side
      const m = weaponModel?.(weapon);
      if (m) { const h = new THREE.Group(); h.add(m); h.rotation.z = Math.PI / 2 - 0.06; const b = new THREE.Box3().setFromObject(h); h.position.set(-(b.min.x + b.max.x) / 2, -b.min.y + 0.004, -(b.min.z + b.max.z) / 2); obj.add(h); }
    } else { const g = geo[kind], m = new THREE.Mesh(g.body, mats[kind]); obj.add(m); if (g.decal) obj.add(new THREE.Mesh(g.decal, kit.decal)); }
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = o.material !== kit.decal; o.receiveShadow = true; } });
    if (kind === 'weapon') { const b = new THREE.Mesh(beam.geo, beam.mat); b.renderOrder = 3; b.name = 'beam'; obj.add(b); }
    obj.position.copy(pos); obj.rotation.y = yaw; obj.visible = false; group.add(obj);
    const it = { id, kind, weapon: weapon || null, pos: pos.clone().setY(pos.y + 0.12), active: false, object: obj, label: kind === 'weapon' ? `${NAMES[weapon] ? NAMES[weapon][0].toUpperCase() + NAMES[weapon].slice(1) : 'Wapen'} pakken` : LABEL[kind] };
    list.push(it); spots.push(it.pos);
  }
  for (const q of SPOTS) addSpot(...q);
  for (const h of safehouses?.list || []) for (const [k, u, v, r] of HOUSE) { const s = h.door.normal.x; addSpot(k, h.center.x + s * u, h.center.z + s * v, r); }

  const setActive = (id, b) => { const i = list[id]; if (!i) return false; i.active = !!b; i.object.visible = i.active; return true; };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const hit = { type: 'item', ref: null, label: '' };

  const api = {
    list, spots, setActive,
    /** Host only, at the start of a wave: tops up what lies around. Items nobody took stay. */
    hostRefill(wave = 1) {
      const fill = (kind, want) => { const all = list.filter((i) => i.kind === kind); let n = want - all.filter((i) => i.active).length; for (const i of shuffle(all.filter((q) => !q.active))) { if (n-- <= 0) break; setActive(i.id, true); } };
      fill('ammo', 12); fill('medkit', 9); if (wave % 2 === 0 || wave === 1) fill('life', 3);
      for (const i of list) if (i.kind === 'weapon' && (i.weapon !== 'heavy' || wave >= 2)) setActive(i.id, true);
    },
    /** One character per four items (hex bit mask). */
    state() { let s = ''; for (let i = 0; i < list.length; i += 4) { let v = 0; for (let k = 0; k < 4; k++) if (list[i + k]?.active) v |= 1 << k; s += v.toString(16); } return s; },
    applyState(s) {
      if (typeof s !== 'string' || s.length !== Math.ceil(list.length / 4) || !/^[0-9a-f]+$/.test(s)) return false;
      for (let i = 0; i < list.length; i++) { const b = !!(parseInt(s[i >> 2], 16) >> (i & 3) & 1); if (b !== list[i].active) setActive(i, b); }
      return true;
    },
    /** What the player is looking at within reach. The result object is reused. */
    nearest(eyePos, dir) {
      let best = 1e9; hit.ref = null; eye.copy(eyePos); eyeAge = 0;
      const look = (p, reach, cone, type, ref, label, bias = 0) => {
        d.subVectors(p, eye); const l = d.length(); if (l > reach) return; const c = l > 0.01 ? d.dot(dir) / l : 1; if (c < cone) return;
        const k = l + (1 - c) * 3 + bias; if (k < best && (type !== 'item' || l < 0.8 || world.lineOfSight(eye, p))) { best = k; hit.type = type; hit.ref = ref; hit.label = label; }
      };
      for (const i of list) if (i.active) look(i.pos, 2.5, 0.72, 'item', i, i.label);
      for (const o of safehouses?.doors || []) look(o.pos, 2.7, 0.55, 'door', o, o.broken ? 'Deur is kapot' : o.open ? 'Deur sluiten' : 'Deur openen', 0.4);
      for (const h of safehouses?.list || []) {
        look(h.lockerPos, 2.2, 0.6, 'locker', h, 'Wapenkast openen'); look(h.station, 2.0, 0.7, 'station', h, 'Verbandkast gebruiken');
      }
      return hit.ref ? hit : null;
    },
    update(dt, time) { const k = 0.05 + 0.13 * (0.5 + 0.5 * Math.sin(time * 2.2)) ** 3; mats.medkit.emissiveIntensity = k; mats.life.emissiveIntensity = k; mats.ammo.emissiveIntensity = k; beam.mat.uniforms.k.value = 0.6 + 0.2 * Math.sin(time * 1.7);
      // small things far away are not drawn; the glow of a weapon stays
      eyeAge += dt; if (++tick % 20 === 0) for (const i of list) if (i.active) { const near = eyeAge > 1 || i.pos.distanceToSquared(eye) < 55 * 55; if (i.kind !== 'weapon') i.object.visible = near; else for (const c of i.object.children) if (c.name !== 'beam') c.visible = near; } },
    reset() { for (const i of list) setActive(i.id, false); },
  };
  return api;
}
