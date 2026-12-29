// A birthday: paper and streamers from the ceiling, for everybody to see, over in a few seconds.
import * as THREE from 'three';
export function createParty({ scene, world }) {
  const N = 170, m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.035, 0.05), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }), N), c = new THREE.Color(), O = new THREE.Object3D(), P = []; m.frustumCulled = false; m.visible = false; m.name = 'confetti'; scene.add(m);
  for (let i = 0; i < N; i++) { m.setColorAt(i, c.set(['#e8483f', '#f2b632', '#3f9fd8', '#58b368', '#e77fb3', '#f4efe2'][i % 6])); P.push({ a: Math.random() * 6.283, r: Math.random(), w: Math.random() * 0.7, v: 0.55 + Math.random() * 0.5, s: 3 + Math.random() * 7, f: Math.random() * 6 }); }
  let t = 99; const at = new THREE.Vector3(); let h = 3;
  return {
    start(p) { t = 0; at.copy(p); h = Math.min(4.5, world.roofAt(p.x, p.z) - 0.15); m.visible = true; },
    update(dt) { if (t > 14) return; t += dt; if (t > 14) { m.visible = false; return; }
      for (let i = 0; i < N; i++) { const q = P[i], k = Math.max(0, t - q.w), y = Math.max(0.012 + i * 1e-5, h - k * q.v), on = y > 0.02, r = 0.3 + q.r * 2.8; O.position.set(at.x + Math.cos(q.a) * r + (on ? Math.sin(k * 2.2 + q.f) * 0.12 : 0), at.y + y, at.z + Math.sin(q.a) * r); O.rotation.set(on ? k * q.s : Math.PI / 2, q.f, on ? k * q.s * 0.7 : q.f); O.scale.setScalar(t > 12 ? Math.max(0.01, (14 - t) / 2) : 1); O.updateMatrix(); m.setMatrixAt(i, O.matrix); } m.instanceMatrix.needsUpdate = true; },
    prewarm(on, p) { if (on) { this.start(p); this.update(1.5); } else { t = 99; m.visible = false; } },
  };
}
