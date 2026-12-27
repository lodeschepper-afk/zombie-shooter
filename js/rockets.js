// Rockets of the RPG in flight. Every client flies every rocket itself, from the same start and direction; only the
// player who fired one works out what the blast does.
import * as THREE from 'three';

const LIFE = 5, STEP = 0.55; // seconds before one gives up, metres between two puffs of the trail

export function createRockets({ scene, world, bodies, effects, model, onExplode }) {
  const list = [], hit = { point: new THREE.Vector3(), normal: new THREE.Vector3() };
  const to = new THREE.Vector3(), at = new THREE.Vector3();
  const flameGeo = new THREE.ConeGeometry(0.05, 0.7, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.55);
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 2.1, 0.6), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

  function make() {
    const o = new THREE.Group(), m = model('rocket'), f = new THREE.Mesh(flameGeo, flameMat);
    m.scale.setScalar(1.5); o.add(m, f); o.visible = false; scene.add(o);
    const r = { on: false, o, f, pos: new THREE.Vector3(), dir: new THREE.Vector3(), off: new THREE.Vector3(), def: null, owner: null, mine: false, t: 0, gone: 0, puff: 0 };
    list.push(r); return r;
  }
  make();

  function end(r, p, normal, body) {
    r.on = false; r.o.visible = false;
    at.copy(p).addScaledVector(normal || r.dir, normal ? 0.25 : -0.25);
    onExplode(at, r.def, r.mine, body);
  }

  return {
    list,
    /** owner: id of the player who fired it, null for the own rocket. Flies from `from` along `dir`; the picture starts at `muzzle` and joins that line within a few metres. */
    launch(from, dir, muzzle, def, owner = null) {
      let r = list.find((q) => !q.on); if (!r) { if (list.length > 7) return; r = make(); }
      r.on = true; r.def = def; r.owner = owner; r.mine = owner === null; r.t = r.gone = r.puff = 0; r.pos.copy(from); r.dir.copy(dir).normalize(); r.off.subVectors(muzzle, from);
      r.off.addScaledVector(r.dir, -r.off.dot(r.dir)); // only the sideways part
      r.o.visible = true; r.o.position.copy(muzzle);
    },
    update(dt) {
      for (const r of list) {
        if (!r.on) continue;
        r.t += dt; const speed = r.def.blast.speed * Math.min(1, 0.45 + r.t * 2.2), d = speed * dt;
        const e = bodies(r.pos, r.dir, d + 0.3, r.owner), w = world.raycast(r.pos, r.dir, d + 0.3, hit);
        if (e && (!w || e.distance < w.distance)) { end(r, e.point, null, e); continue; }
        if (w) { end(r, w.point, w.normal, null); continue; }
        r.pos.addScaledVector(r.dir, d); r.gone += d; r.puff += d;
        if (r.t > LIFE || r.gone > r.def.range) { end(r, r.pos, null, null); continue; }
        const k = Math.exp(-r.gone / 5); r.o.position.copy(r.pos).addScaledVector(r.off, k);
        r.o.quaternion.setFromUnitVectors(to.set(0, 0, -1), r.dir); r.o.rotateZ(r.t * 9);
        r.f.scale.set(1, 1, 0.75 + Math.random() * 0.5); r.o.visible = r.gone > 0.4;
        while (r.puff > STEP) { r.puff -= STEP; if (r.gone > 1.6) effects.trail(at.copy(r.o.position).addScaledVector(r.dir, -0.7 - r.puff), r.dir); }
      }
    },
    reset() { for (const r of list) { r.on = false; r.o.visible = false; } },
  };
}
