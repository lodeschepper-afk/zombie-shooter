// Safehouse gameplay parts: sliding steel doors with damage, lamp light, signs, weapon locker and first aid station.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, vnoise } from './world-kit.js';
import { SHELTERS, DIM } from './world-shelter.js';
import { createKit, merge, place, decalGeo } from './item-models.js';

const AWAY = -1000, MAX_HP = 600, PW = 1.7, PH = 2.28, SLIDE = 1.68;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LAMP = { open: new THREE.Color(1.6, 0.75, 0.12), closed: new THREE.Color(0.15, 1.5, 0.4), broken: new THREE.Color(1.8, 0.1, 0.05) };

// One door leaf: ribbed plate, bolts, rollers. `morph` holds the battered shape, blended in as hp drops.
function leafGeometry() {
  const G = 0x59625a, R = 0x4a3a2c, D = 0x31332f, parts = [];
  for (const s of [1, -1]) { const p = new THREE.PlaneGeometry(PW, PH, 20, 26); if (s < 0) p.rotateY(Math.PI); parts.push([place(p, 0, 0, s * 0.03), G]); }
  const edge = [[PW, 0.05, 0, PH / 2], [PW, 0.05, 0, -PH / 2], [0.05, PH, PW / 2, 0], [0.05, PH, -PW / 2, 0]];
  for (const [w, h, x, y] of edge) parts.push([place(box(w + 0.03, h + 0.03, 0.1, 0.01), x, y, 0), R]);
  for (const y of [-0.62, 0.05, 0.72]) for (const s of [1, -1]) parts.push([place(new THREE.BoxGeometry(PW - 0.06, 0.1, 0.035, 18, 1, 1), 0, y, s * 0.045), R]);
  for (const x of [-0.72, 0.72]) for (const y of [-0.62, 0.05, 0.72]) for (const s of [1, -1]) parts.push([place(new THREE.CylinderGeometry(0.02, 0.024, 0.018, 6), x, y, s * 0.068, Math.PI / 2), D]);
  for (const s of [1, -1]) parts.push([place(box(0.03, 0.34, 0.03, 0.006), 0.66, -0.25, s * 0.12), D], [place(box(0.03, 0.03, 0.09, 0.005), 0.66, -0.1, s * 0.075), D], [place(box(0.03, 0.03, 0.09, 0.005), 0.66, -0.4, s * 0.075), D]);
  for (const x of [-0.6, 0.6]) parts.push([place(box(0.07, 0.22, 0.02, 0.005), x, PH / 2 + 0.09, 0.03), D], [place(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 16), x, PH / 2 + 0.17, 0, Math.PI / 2), D]);
  const g = merge(parts), p = g.attributes.position, n = g.attributes.normal, dp = new Float32Array(p.count * 3), dn = new Float32Array(p.count * 3);
  const dents = [[-0.35, 0.3, 0.42, 0.17], [0.3, 0.45, 0.36, 0.13], [0.05, -0.3, 0.5, 0.15], [-0.5, -0.7, 0.3, 0.09], [0.5, -0.75, 0.34, 0.1], [0.45, 0.95, 0.3, 0.08], [-0.55, 0.95, 0.28, 0.06]];
  const dz = (x, y) => { let d = 0; for (const [a, b, r, k] of dents) d -= k * Math.exp(-((x - a) ** 2 + (y - b) ** 2) / (r * r) * 2.2); return d + (vnoise(x * 5 + 9, y * 5 + 9) - 0.5) * 0.025; };
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), hold = y > PH / 2 + 0.04 ? 0 : 1, e = 0.02;
    dp[i * 3 + 2] = dz(x, y) * hold; dp[i * 3] = hold * 0.03 * Math.sin(y * 3); const s = Math.sign(n.getZ(i));
    dn[i * 3] = -(dz(x + e, y) - dz(x - e, y)) / (2 * e) * s * hold; dn[i * 3 + 1] = -(dz(x, y + e) - dz(x, y - e)) / (2 * e) * s * hold; }
  g.morphAttributes.position = [new THREE.BufferAttribute(dp, 3)]; g.morphAttributes.normal = [new THREE.BufferAttribute(dn, 3)]; g.morphTargetsRelative = true;
  return g;
}

export function createSafehouses({ scene, world, quality, weaponModel }) {
  const kit = createKit(world), { U, V, T, H, F, doorW, doorH } = DIM;
  const leafG = leafGeometry(), scrG = mergeGeometries([place(decalGeo('scr', 1.5, 2), 0, 0, 0.034), place(decalGeo('scr', 1.5, 2), 0, 0, -0.034, 0, Math.PI)]);
  const list = [], doors = [], tmp = new THREE.Vector3();

  // One warm light serves both houses: it sits in the nearest one. Walls face away from it, so little leaks out.
  const light = new THREE.PointLight(0xffb469, 0, 6.2, 1.6); light.castShadow = false; light.name = 'safehouse lamp'; scene.add(light);

  for (const S of SHELTERS) {
    const root = new THREE.Group(); root.name = 'safehouse ' + S.id; root.position.set(S.x, S.y ?? world.heightAt(S.x, S.z) + F, S.z); root.rotation.y = S.dir > 0 ? 0 : Math.PI; scene.add(root);
    const y0 = root.position.y, W = (u, v, y = 0) => new THREE.Vector3(S.x + S.dir * u, y0 + y, S.z + S.dir * v);
    const add = (g, m, sh = true) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = sh; root.add(o); return o; };

    // lamp above the middle of the room
    add(merge([[place(new THREE.CylinderGeometry(0.006, 0.006, 0.5, 5), 0, H - 0.25, 0), 0x191817], [place(new THREE.CylinderGeometry(0.05, 0.19, 0.12, 18, 1, true), 0, H - 0.53, 0), 0x2f3a33], [place(new THREE.CylinderGeometry(0.035, 0.05, 0.05, 12), 0, H - 0.47, 0), 0x2f3a33]]), kit.make(0.7, 0.4, { side: THREE.DoubleSide }), false);
    const bulbM = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 4.4, 2.0) }); add(place(new THREE.SphereGeometry(0.045, 10, 8), 0, H - 0.57, 0), bulbM, false);

    // painted sign, hazard strips, house rules, station
    const decals = [place(decalGeo(S.id, 1.8, 0.45), U + 0.004, 2.06, -1.8, 0, Math.PI / 2), place(decalGeo('rules', 0.42, 0.42), -U + T + 0.006, 1.55, -0.15, 0, Math.PI / 2), place(decalGeo('hint', 0.5, 0.25), -U + T + 0.207, 1.97 - 0.27, 0.77, 0, Math.PI / 2), place(decalGeo('cross', 0.34, 0.34), -U + T + 0.207, 1.36, 0.77, 0, Math.PI / 2)];
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) decals.push(place(decalGeo('warn', 0.085, 0.5), U + 0.046, 0.28 + i * 0.5, s * (doorW / 2 + 0.045), 0, Math.PI / 2));
    add(mergeGeometries(decals), kit.decal, false);
    // station details: handle, two bandage rolls on top
    add(merge([[place(box(0.02, 0.14, 0.02, 0.004), -U + T + 0.22, 1.4, 1.06), 0x6d706c], [place(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 14), -U + T + 0.1, 1.9, 0.6), 0xd8d2c2], [place(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 14), -U + T + 0.1, 1.9, 0.71), 0xd8d2c2]]), kit.body);

    // ---- door ----
    const leaf = new THREE.Group(), doorM = kit.make(0.85, 0.45), panel = new THREE.Mesh(leafG, doorM); panel.castShadow = panel.receiveShadow = true; panel.morphTargetInfluences = [0];
    const scrM = kit.decal.clone(); scrM.opacity = 0; const scr = new THREE.Mesh(scrG, scrM); scr.visible = false;
    leaf.add(panel, scr); leaf.rotation.y = Math.PI / 2; root.add(leaf);
    const baseY = PH / 2 + 0.02, baseU = U + 0.11;
    add(merge([[place(box(0.06, 0.16, 0.12, 0.01), U + 0.03, doorH + 0.5 - 0.12 + 0.17, -doorW / 2 - 0.02), 0x2a2b28]]), kit.body);
    const lampM = new THREE.MeshBasicMaterial({ color: LAMP.open.clone() }); add(place(new THREE.SphereGeometry(0.035, 10, 8), U + 0.075, doorH + 0.55, -doorW / 2 - 0.02), lampM, false);
    const cx = S.x + S.dir * (U - 0.02), hw = doorW / 2 + 0.05;
    const box3 = { minX: cx - 0.16, maxX: cx + 0.16, minZ: S.z - hw, maxZ: S.z + hw, minY: AWAY, maxY: AWAY, surface: 'metal', thin: false, door: S.id };
    world.colliders.push(box3);
    let slide = 1, shake = 0, fall = 0, shownHp = -1, dent = 0, moving = true;
    const door = {
      id: S.id, pos: W(U, 0, 1.1), normal: new THREE.Vector3(S.dir, 0, 0), open: true, hp: MAX_HP, maxHp: MAX_HP, collider: box3,
      get broken() { return door.hp <= 0; },
      /** Returns the resulting state; a broken door cannot be closed. */
      setOpen(b) {
        b = !!b || door.hp <= 0; if (b === door.open) return b; door.open = b; moving = true;
        box3.minY = b ? AWAY : y0 - 0.1; box3.maxY = b ? AWAY : y0 + doorH + 0.1; return b;
      },
      setHp(n) {
        n = Number.isFinite(n) ? clamp(n, 0, MAX_HP) : door.hp; if (n < door.hp) shake = 1;
        door.hp = n; moving = true; if (n <= 0) door.setOpen(true);
      },
      update(dt) {
        if (!moving) return;
        const broken = door.hp <= 0, tgt = broken ? 0 : door.open ? 1 : 0;
        if (broken) slide = 0; else slide = Math.abs(tgt - slide) < 0.002 ? tgt : slide + Math.sign(tgt - slide) * Math.min(Math.abs(tgt - slide), dt * 1.9 * (0.25 + Math.min(1, 6 * Math.min(Math.abs(tgt - slide), 1 - Math.abs(tgt - slide) + 0.08))));
        shake = Math.max(0, shake - dt * 5);
        fall = broken ? Math.min(1, fall + dt * (0.6 + fall * 3)) : 0;
        const want = 1 - door.hp / MAX_HP; dent += (want - dent) * Math.min(1, dt * 14); if (Math.abs(want - dent) < 0.003) dent = want;
        panel.morphTargetInfluences[0] = dent; if (Math.abs(shownHp - dent) > 0.001) { shownHp = dent; scr.visible = dent > 0.02; scrM.opacity = Math.min(0.75, dent); scr.position.z = 0; }
        const a = fall * fall * 1.5, lift = Math.sin(shake * 14) * shake;
        // A broken leaf tips inwards around its lower edge and ends up flat on the floor.
        leaf.position.set(broken ? baseU - 0.42 * fall - Math.sin(a) * PH / 2 : baseU + lift * 0.02, broken ? Math.max(0.09, Math.cos(a) * PH / 2) + 0.03 : baseY, slide * SLIDE);
        leaf.rotation.set(0, Math.PI / 2, 0); leaf.rotateX(broken ? -a : lift * 0.012); leaf.rotateZ((1 - fall) * dent * (door.open ? 0.012 : 0.03));
        lampM.color.copy(broken ? LAMP.broken : door.open ? LAMP.open : LAMP.closed);
        moving = shake > 0 || (broken ? fall < 1 : slide !== tgt) || dent !== want;
      },
    };
    doors.push(door);

    // ---- locker ----
    const rack = new THREE.Group(); root.add(rack); let shown = '';
    const house = {
      id: S.id, name: S.name, center: W(0, 0, 1), spawn: W(0.6, 0, 0), door, station: W(-U + T + 0.3, 0.77, 1.4), lockerPos: W(-U + T + 0.4, -1.4, 1.2),
      yaw: S.dir > 0 ? -Math.PI / 2 : Math.PI / 2, // looking at the door
      contains: (p, m = 0) => Math.abs(p.x - S.x) < U - T + 0.05 + m && Math.abs(p.z - S.z) < V - T + 0.05 + m && p.y > y0 - 0.6 && p.y < y0 + H,
      /** Shows up to four stored weapons standing in the cabinet. */
      setStored(ids = []) {
        const key = ids.slice(0, 4).join(); if (key === shown) return; shown = key; rack.clear();
        ids.slice(0, 4).forEach((id, i) => {
          const m = weaponModel?.(id); if (!m) return; const b = new THREE.Box3().setFromObject(m), h = new THREE.Group(); m.position.y -= (b.min.y + b.max.y) / 2; m.position.z -= b.max.z; h.add(m);
          const long = b.max.z - b.min.z > 0.35;
          if (long) h.rotation.set(Math.PI / 2 - 0.1, 0, 0, 'YXZ'); // muzzle up, leaning on the bar
          const g = new THREE.Group(); g.add(h); g.rotation.y = -Math.PI / 2; g.position.set(-U + T + (long ? 0.33 : 0.2), long ? 0.47 : 0.95, -2.0 + i * 0.4); rack.add(g);
        });
        rack.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = false; } });
      },
    };
    list.push(house);
    door.update(0.001); moving = true;
  }
  world.doors = doors; world.safehouses = list;

  let wob = 0;
  return {
    list, doors, light,
    inside(p) { for (const h of list) if (h.contains(p)) return h; return null; },
    locker: (id) => list.find((h) => h.id === id)?.lockerPos ?? null,
    nearestTo(p) { let b = list[0]; for (const h of list) if (h.center.distanceToSquared(p) < b.center.distanceToSquared(p)) b = h; return b; },
    update(dt, camera) {
      for (const d of doors) d.update(dt);
      if (camera) {
        let b = list[0], bd = 1e9; for (const h of list) { const q = tmp.copy(h.center).distanceToSquared(camera.position); if (q < bd) { bd = q; b = h; } }
        const k = clamp(1 - (Math.sqrt(bd) - 22) / 10, 0, 1); wob += dt; const fl = 1 - 0.05 * Math.sin(wob * 13) * Math.sin(wob * 2.3) ;
        light.position.copy(b.center); light.position.y += H - 1 - 0.68; light.intensity = 13 * k * fl;
      }
    },
    /** Door state for the network: two characters per door (open flag, hp 0..60). */
    state: () => doors.map((d) => (d.open ? '1' : '0') + Math.ceil(d.hp / MAX_HP * 35).toString(36)).join(''),
    applyState(s) {
      if (typeof s !== 'string' || s.length !== doors.length * 2 || !/^([01][0-9a-z])+$/.test(s)) return false;
      doors.forEach((d, i) => { const q = parseInt(s[i * 2 + 1], 36), hp = Math.floor(q / 35 * MAX_HP); if (Math.ceil(d.hp / MAX_HP * 35) !== q) d.setHp(hp); d.setOpen(s[i * 2] === '1'); });
      return true;
    },
    reset() { for (const d of doors) { d.setHp(MAX_HP); d.setOpen(true); } },
  };
}
