// Pickups in the yard and in the safehouses, plus the "what can I use here" query.
import * as THREE from 'three';
import { createKit, itemGeometry } from './item-models.js';

const NAMES = { rifle: 'geweer', bayonet: 'bajonetgeweer', axe: 'strijdbijl', drum: 'trommelpistool', heavy: 'zwaar geweer' };
const LABEL = { medkit: 'Medkit pakken', life: 'Extra leven pakken', ammo: 'Munitie pakken' };
// [kind, x, z, yaw, height above the ground or null = highest support, weapon]
const SPOTS = [
  ['ammo', -1, 11, 0.4], ['ammo', 19.5, -19.5, 1.1], ['ammo', -16, 8, 2.2], ['ammo', 5, -17.5, 0.2], ['ammo', 23, 5, 0.8], ['ammo', -20, 26, 1.7],
  ['medkit', -23, -7.5, 0.5], ['medkit', 9.6, 2.9, 1.5], ['medkit', 1.2, -21.8, 0.3], ['medkit', 21.4, 21, 2.4], ['medkit', -27.5, 21, 0.9],
  ['life', -3.8, -31, 1.3], ['life', 24.6, -21, 0.6], ['life', -22, -12.5, 0.4],
  ['weapon', 7.6, 11.6, 0.35, 'drum'], ['weapon', 23.6, -23.1, 0.15, 'heavy'], ['weapon', -9.6, 8.6, 1.0, 'rifle'], ['weapon', 1.2, -23.8, 0.4, 'bayonet'], ['weapon', -18.4, 24.8, 0.9, 'axe'],
];
// inside the safehouses, in local (u, v): on the crate next to the cot
const HOUSE = [['medkit', 0.97, 2.22, 0.2], ['ammo', 2.05, 2.2, 0.1]];

export function createItems({ scene, world, safehouses, quality, weaponModel }) {
  const kit = createKit(world), group = new THREE.Group(); group.name = 'items'; scene.add(group);
  const mats = { medkit: kit.make(0.9, 0.05, { emissive: 0x1f5a38 }), life: kit.make(0.85, 0.05, { emissive: 0xb65a20 }), ammo: kit.make(0.8, 0.35, { emissive: 0x9a8a3c }) };
  for (const m of Object.values(mats)) m.emissiveIntensity = 0.05;
  const geo = { medkit: itemGeometry('medkit'), life: itemGeometry('life'), ammo: itemGeometry('ammo') };
  const list = [], spots = [], eye = new THREE.Vector3(), d = new THREE.Vector3();

  const support = (x, z, r) => { let y = world.heightAt(x, z); const top = y + 1.6;
    for (const c of world.colliders) if (!c.thin && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ && c.maxY > y && c.maxY < top) y = c.maxY; return y; };

  function addSpot(kind, x, z, yaw, weapon) {
    const id = list.length, pos = new THREE.Vector3(x, support(x, z, 0.1), z), obj = new THREE.Group();
    if (kind === 'weapon') { // lying on its side
      const m = weaponModel?.(weapon);
      if (m) { const h = new THREE.Group(); h.add(m); h.rotation.z = Math.PI / 2 - 0.06; const b = new THREE.Box3().setFromObject(h); h.position.set(-(b.min.x + b.max.x) / 2, -b.min.y + 0.004, -(b.min.z + b.max.z) / 2); obj.add(h); }
    } else { const g = geo[kind], m = new THREE.Mesh(g.body, mats[kind]); obj.add(m); if (g.decal) obj.add(new THREE.Mesh(g.decal, kit.decal)); }
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = o.material !== kit.decal; o.receiveShadow = true; } });
    obj.position.copy(pos); obj.rotation.y = yaw; obj.visible = false; group.add(obj);
    const it = { id, kind, weapon: weapon || null, pos: pos.clone().setY(pos.y + 0.12), active: false, object: obj, label: kind === 'weapon' ? `${NAMES[weapon] ? NAMES[weapon][0].toUpperCase() + NAMES[weapon].slice(1) : 'Wapen'} pakken` : LABEL[kind] };
    list.push(it); spots.push(it.pos);
  }
  for (const [k, x, z, r, w] of SPOTS) addSpot(k, x, z, r, w);
  for (const h of safehouses?.list || []) for (const [k, u, v, r] of HOUSE) { const s = h.door.normal.x; addSpot(k, h.center.x + s * u, h.center.z + s * v, r); }

  const setActive = (id, b) => { const i = list[id]; if (!i) return false; i.active = !!b; i.object.visible = i.active; return true; };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const hit = { type: 'item', ref: null, label: '' };

  const api = {
    list, spots, setActive,
    /** Host only, at the start of a wave: tops up what lies around. Items nobody took stay. */
    hostRefill(wave = 1) {
      const fill = (kind, want) => { const all = list.filter((i) => i.kind === kind); let n = want - all.filter((i) => i.active).length; for (const i of shuffle(all.filter((q) => !q.active))) { if (n-- <= 0) break; setActive(i.id, true); } };
      fill('ammo', 6); fill('medkit', 4); if (wave % 2 === 0 || wave === 1) fill('life', 1);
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
      let best = 1e9; hit.ref = null; eye.copy(eyePos);
      const look = (p, reach, cone, type, ref, label, bias = 0) => {
        d.subVectors(p, eye); const l = d.length(); if (l > reach) return; const c = l > 0.01 ? d.dot(dir) / l : 1; if (c < cone) return;
        const k = l + (1 - c) * 3 + bias; if (k < best) { best = k; hit.type = type; hit.ref = ref; hit.label = label; }
      };
      for (const i of list) if (i.active) look(i.pos, 2.5, 0.72, 'item', i, i.label);
      for (const h of safehouses?.list || []) {
        const o = h.door; look(o.pos, 2.7, 0.55, 'door', o, o.broken ? 'Deur is kapot' : o.open ? 'Deur sluiten' : 'Deur openen', 0.4);
        look(h.lockerPos, 2.2, 0.6, 'locker', h, 'Wapenkast openen'); look(h.station, 2.0, 0.7, 'station', h, 'Verbandkast gebruiken');
      }
      return hit.ref ? hit : null;
    },
    update(dt, time) { const k = 0.05 + 0.13 * (0.5 + 0.5 * Math.sin(time * 2.2)) ** 3; mats.medkit.emissiveIntensity = k; mats.life.emissiveIntensity = k; mats.ammo.emissiveIntensity = k; },
    reset() { for (const i of list) setActive(i.id, false); },
  };
  return api;
}
