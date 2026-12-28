// Pickups in the yard and in the safehouses, plus the "what can I use here" query.
import * as THREE from 'three';
import { createKit, itemGeometry } from './item-models.js';
import { RANKING, tierOf, weaponsForWave } from './rarity.js';

const NAMES = { rifle: 'geweer', bayonet: 'bajonetgeweer', axe: 'strijdbijl', knife: 'mes', drum: 'trommelpistool', heavy: 'zwaar geweer', minigun: 'minigun', rpg: 'RPG', shotgun: 'pompgeweer', lightning: 'bliksemgeweer' };
const LABEL = { medkit: 'Medkit pakken', life: 'Extra leven pakken', ammo: 'Munitie pakken' };
// [kind, x, z, yaw, -, up]. Things lie on the highest support that is less than 1.6 m above the ground, or below `up` when given.
const SPOTS = [
  // around the start and the house
  ['medkit', 0.55, -20, 0.3], ['ammo', -1, 11, 0.4], ['ammo', -16, 8, 2.2], ['ammo', 5, -17.5, 0.2], ['ammo', 23, 5, 0.8], ['ammo', -20, 26, 1.7], ['ammo', 19.5, -19.5, 1.1],
  ['medkit', -23, -7.5, 0.5], ['medkit', 9.6, 2.9, 1.5], ['medkit', 7.6, 11.6, 0.3], ['medkit', 21.4, 21, 2.4], ['medkit', -27.5, 21, 0.9],
  // in the house: kitchen table, worktop, side table, bed, crate in the store room, roof
  ['medkit', 18.4, 33.05, 0.1], ['ammo', 14.8, 38.86, 0.2], ['medkit', 13.35, 41.6, 1.4], ['ammo', 16.5, 41, 0.4], ['ammo', 10.2, 35, 1.5], ['life', 12, 41, 0.4, null, 5],
  // the zones further out, on the ground or on something low
  ['ammo', 52, -20, 0.4], ['medkit', 58, 8, 1.2], ['ammo', 57, 44, 0.2], ['medkit', 51, 40, 1.1], ['ammo', -52, 48, 0.6], ['medkit', -60, 46, 0.2],
  ['ammo', 15, 66, 0.9], ['medkit', 22, 66, 0.4], ['ammo', 36, -62, 0.4], ['medkit', 26, -56, 1.4], ['ammo', -30, -66, 0.8], ['medkit', -34, -58, 0.3], ['ammo', -52, -20, 1.9], ['medkit', -44, 14, 0.7], ['ammo', 2, 60, 0.3], ['ammo', 40, 34, 0.7],
  // rewards for climbing
  ['life', 3.5, -47, 0.3, null, 20], ['life', 55, -16.6, 0.2, null, 16], ['life', 59, 46, 0.6, null, 12], ['life', -55, 50, 0.5, null, 9], ['ammo', 15, 61.5, 0.2, null, 6],
  ['life', -24, 74, 0.4, null, 8], ['medkit', -46, -26, 0.1, null, 8], ['ammo', 38.5, 26, 0.8, null, 7], ['medkit', -8, -66, 0.8, null, 8], ['life', 27.2, -54.2, 0.2, null, 9.4], ['life', -57, -73.5, 0.7, null, 9], ['ammo', -48.5, 5, 0.1, null, 6], ['medkit', 21, -68, 0.2, null, 5],
];
// Places worth a look or a climb: [x, z, up]. A gun lies on one of these or anywhere on the ground, next to something, and somewhere else every wave.
const PLACES = [[3.6, 35.4], [23.6, -23.1], [-3.4, 34.6], [24.5, 8.5], [-26, -10.5], [47, 38], [-9.6, 8.6], [1.2, -23.8], [-18.4, 24.8], [17.9, 35.4], [55.3, -11], [-58, 19.5], [15, 37.2, 5], [38.3, 25.3, 7], [17.5, 62.5, 6], [58, -16.65, 16], [10.2, -48.9, 20], [52, 42, 12], [13.4, 41.4]];
const GUNS = 36, CODE = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_'; // most guns lying around at once; alphabet of the network state
// inside the safehouses, in local (u, v): on the crate next to the cot
const HOUSE = [['medkit', 0.97, 2.22, 0.2], ['ammo', 2.05, 2.2, 0.1]];

export function createItems({ scene, world, safehouses, quality, weaponModel }) {
  const kit = createKit(world), group = new THREE.Group(); group.name = 'items'; scene.add(group);
  const mats = { medkit: kit.make(0.9, 0.05, { emissive: 0x1f5a38 }), life: kit.make(0.85, 0.05, { emissive: 0xb65a20 }), ammo: kit.make(0.8, 0.35, { emissive: 0x9a8a3c }) };
  for (const m of Object.values(mats)) m.emissiveIntensity = 0.05;
  const geo = { medkit: itemGeometry('medkit'), life: itemGeometry('life'), ammo: itemGeometry('ammo') };
  const list = [], spots = [], eye = new THREE.Vector3(), d = new THREE.Vector3();

  let eyeAge = 9, tick = 0;
  const support = (x, z, r, up) => { let y = world.heightAt(x, z); const top = up ?? y + 1.6;
    for (const c of world.colliders) if (!c.thin && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ && c.maxY > y && c.maxY < top) y = c.maxY; return y; };

  function add(kind, pos, yaw, label) {
    const id = list.length, obj = new THREE.Group(); obj.position.copy(pos); obj.rotation.y = yaw; obj.visible = false; group.add(obj);
    const it = { id, kind, weapon: null, pos: pos.clone().setY(pos.y + 0.12), active: false, object: obj, label }; list.push(it); return it;
  }
  const shade = (o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = m.material !== kit.decal; m.receiveShadow = true; } });
  function addSpot(kind, x, z, yaw, _, up) {
    const it = add(kind, new THREE.Vector3(x, support(x, z, 0.1, up), z), yaw, LABEL[kind]), g = geo[kind];
    it.object.add(new THREE.Mesh(g.body, mats[kind])); if (g.decal) it.object.add(new THREE.Mesh(g.decal, kit.decal)); shade(it.object); spots.push(it.pos);
  }
  for (const q of SPOTS) addSpot(...q);
  for (const h of safehouses?.list || []) for (const [k, u, v, r] of HOUSE) { const s = h.door.normal.x; addSpot(k, h.center.x + s * u, h.center.z + s * v, r); }

  // guns: a fixed number of entries, each of which can be any weapon at any place
  const guns = Array.from({ length: GUNS }, () => Object.assign(add('weapon', new THREE.Vector3(), 0, ''), { models: new Map(), code: '' }));
  function lie(id) { // the model on its side, the middle at the origin
    const h = new THREE.Group(), m = weaponModel?.(id); if (m) { h.add(m); h.rotation.z = Math.PI / 2 - 0.06; const b = new THREE.Box3().setFromObject(h); h.position.set(-(b.min.x + b.max.x) / 2, -b.min.y + 0.004, -(b.min.z + b.max.z) / 2); shade(h); } return h;
  }
  const two = (v) => CODE[v >> 6] + CODE[v & 63], from2 = (s, i) => CODE.indexOf(s[i]) * 64 + CODE.indexOf(s[i + 1]);
  const encode = (weapon, x, y, z) => CODE[RANKING.indexOf(weapon)] + [(x + 120) / 240, (y + 5) / 40, (z + 120) / 240].map((v) => two(Math.max(0, Math.min(4095, Math.round(v * 4095))))).join('');
  /** Makes entry i the gun and the place that the code says; every machine works from the same rounded numbers. */
  function put(i, code) {
    if (i.code === code) return; i.code = code; const weapon = RANKING[CODE.indexOf(code[0])], x = from2(code, 1) / 4095 * 240 - 120, y = from2(code, 3) / 4095 * 40 - 5, z = from2(code, 5) / 4095 * 240 - 120;
    if (i.weapon !== weapon) { if (i.weapon) i.models.get(i.weapon).visible = false; let m = i.models.get(weapon); if (!m) { i.models.set(weapon, m = lie(weapon)); i.object.add(m); } m.visible = true; i.weapon = weapon; i.tier = tierOf(weapon); i.label = `${NAMES[weapon][0].toUpperCase() + NAMES[weapon].slice(1)} pakken`; }
    i.object.position.set(x, y, z); i.object.rotation.y = (x * 7.3 + z * 3.1) % (Math.PI * 2); i.pos.set(x, y + 0.12, z);
  }

  const setActive = (id, b) => { const i = list[id]; if (!i || (b && i.kind === 'weapon' && !i.weapon)) return false; i.active = !!b; i.object.visible = i.active; return true; };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const hit = { type: 'item', ref: null, label: '' };

  /** A place on the ground that people can walk to, preferably beside something, or now and then one of the special places. */
  function place(nav, taken, before, players, near, special) {
    const fits = (x, z, gap) => before.every((q) => Math.hypot(q.x - x, q.z - z) > 3) && taken.every((q) => Math.hypot(q.x - x, q.z - z) > gap) && players.every((p) => Math.hypot(p.pos.x - x, p.pos.z - z) > 6);
    if (!near && Math.random() < special) for (const [x, z, up] of shuffle([...PLACES])) if (fits(x, z, 5)) return { x, y: support(x, z, 0.1, up), z };
    let best = null, bs = -1;
    for (let n = 0, found = 0; n < 900 && found < 7; n++) {
      let x, z; if (near) { const a = Math.random() * 6.283, r = 7 + Math.random() * (near.far || 20); x = near.x + Math.cos(a) * r; z = near.z + Math.sin(a) * r; } else { const k = Math.random() * nav.n | 0; if (!nav.free[k]) continue; x = nav.cx(k); z = nav.cz(k); }
      if (!nav.open(x, z) || !fits(x, z, near ? 5 : 9)) continue; found++;
      let c = Math.random() * 3; for (let i = 0; i < 8; i++) if (!nav.open(x + Math.cos(i * 0.785) * 1.4, z + Math.sin(i * 0.785) * 1.4)) c++;
      if (c > bs) { bs = c; best = { x, y: support(x, z, 0.1), z }; }
    }
    return best;
  }

  const api = {
    list, spots, setActive,
    /** Lays this weapon at x, z (for tests); returns the entry. */
    lay(weapon, x, z, up) { const i = guns.find((g) => !g.active) || guns[GUNS - 1]; put(i, encode(weapon, x, support(x, z, 0.1, up), z)); setActive(i.id, true); return i; },
    /** Host only, before every wave: everything nobody took disappears and comes back somewhere else, except what lies right beside a player. */
    hostRefill(wave = 1, { nav, players = [], team = 1 } = {}) {
      const seen = (i) => players.some((p) => p.alive && Math.hypot(p.pos.x - i.pos.x, p.pos.z - i.pos.z) < 9);
      const fill = (kind, want) => { const all = list.filter((i) => i.kind === kind), old = all.filter((i) => i.active && !seen(i)); for (const i of old) setActive(i.id, false); let n = want - all.filter((i) => i.active).length; const free = shuffle(all.filter((q) => !q.active)); for (const i of free) { if (n-- <= 0) break; setActive(i.id, true); } };
      fill('ammo', 16); fill('medkit', 9); if (wave % 2 === 0 || wave === 1) fill('life', 3);
      if (!nav) return;
      const want = weaponsForWave(team), taken = [], before = guns.filter((g) => g.weapon).map((g) => ({ x: g.pos.x, z: g.pos.z }));
      for (const g of guns) if (g.active) { if (!seen(g)) { setActive(g.id, false); continue; } taken.push(g.pos); const k = want.findIndex((id, n) => n > 0 && tierOf(id) === g.tier); if (k > 0) want.splice(k, 1); }
      // everybody starts with a knife, so the first plain guns are not far from the start
      let close = wave === 1 ? Math.min(9, team + 3) : 0; const start = world.playerStart.pos, there = players.filter((p) => p.alive);
      let turn = 0; // later on, every other gun lies within a short walk of one of the players
      for (const id of want) {
        const g = guns.find((q) => !q.active); if (!g) break; const plain = tierOf(id) === tierOf('drum') && id !== 'axe';
        const by = !plain || close <= 0 ? (turn++ & 1) && there.length ? there[(turn >> 1) % there.length].pos : null : start, at = place(nav, taken, before, players, by && { x: by.x, z: by.z, far: by === start ? 20 : 34 }, plain ? 0.15 : 0.3) || place(nav, taken, before, [], null, 1); if (!at) continue; if (plain && close > 0) close--;
        put(g, encode(id, at.x, at.y, at.z)); setActive(g.id, true); taken.push(g.pos);
      }
    },
    /** One character per four items (hex bit mask), then seven for every gun that lies somewhere. */
    state() { let s = ''; for (let i = 0; i < list.length; i += 4) { let v = 0; for (let k = 0; k < 4; k++) if (list[i + k]?.active) v |= 1 << k; s += v.toString(16); } for (const g of guns) if (g.active) s += g.code; return s; },
    applyState(s) {
      const n = Math.ceil(list.length / 4); if (typeof s !== 'string' || !/^[0-9a-f]+$/.test(s.slice(0, n)) || !/^([0-9][\w-]{6})*$/.test(s.slice(n))) return false;
      const on = (i) => !!(parseInt(s[i >> 2], 16) >> (i & 3) & 1); let at = n;
      for (let i = 0; i < list.length; i++) { const it = list[i], b = on(i); if (b && it.kind === 'weapon') { const code = s.slice(at, at += 7); if (code.length < 7) return false; put(it, code); } if (b !== it.active) setActive(i, b); }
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
    update(dt, time) { const k = 0.05 + 0.13 * (0.5 + 0.5 * Math.sin(time * 2.2)) ** 3; mats.medkit.emissiveIntensity = k; mats.life.emissiveIntensity = k; mats.ammo.emissiveIntensity = k;
      // small things far away are not drawn
      eyeAge += dt; if (++tick % 20 === 0) for (const i of list) if (i.active) { const near = eyeAge > 1 || i.pos.distanceToSquared(eye) < 80 * 80; i.object.visible = near; } },
    reset() { for (const i of list) setActive(i.id, false); },
  };
  return api;
}
