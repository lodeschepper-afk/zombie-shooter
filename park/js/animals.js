// Realistic animals. Pigeon, crow and rabbit bring their own movement; goose and duck are scans that get a small skeleton here.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { clamp, smooth } from './kit.js';
import { gag } from './gag.js';
import { MID } from './models.js';
const V3 = THREE.Vector3, LIB = {}, heartPants = (z0, z1, y1, x1 = '1.') => `if(q.z>${z0}&&q.z<${z1}&&q.y<${y1}&&abs(q.x-.5)<${x1}){c=mix(vec3(.88),vec3(.72,.02,.06),heart(vB.zy/uSz.z*11.));}`;
const KIND = {
  duif: { file: 'duif', tall: 0.36, stand: [0, 0.05], fly: [0.66, 2.2], root: /^Bip01_/, legs: [/LThigh/, /RThigh/], head: /Neck_/, pants: heartPants('.28', '.5', '9.', '.2'), alpha: 1 },
  kraai: { file: 'kraai', tall: 0.4, stand: [0.05, 6.7], fly: [7.5, 10.2], root: /^CROW__01/, legs: [/L_Thigh/, /R_Thigh/], head: /Neck_/, pants: heartPants('.3', '.62', '9.', '.1'), alpha: 1 },
  konijn: { file: 'konijn', tall: 0.46, stand: [0, 0.001], fly: [0, 0.4], root: /^Root_M/, head: /Head_M/, pants: heartPants('.08', '.42', '.62') },
  gans: { file: 'gans', tall: 1.02, scan: { tail: [0.2, -0.26], head: [-0.13, 0.21], cut: 0.1, foot: [0.018, 0.025, 0.075], belly: 0.33, neck: 0.66, front: 0.56, top: 0.86 }, pants: heartPants('.08', '.55', '.72') },
  eend: { file: 'eend', tall: 0.46, scan: { tail: [0.12, -0.09], head: [-0.12, 0.13], cut: 0.115, belly: 0.17, neck: 0.5, front: 0.58, top: 0.68 }, pants: heartPants('.1', '.52', '.52') },
};
const TINT = { // colour patterns over the photo texture: [name, shader]
  grijs: 'float nk=smoothstep(.52,.72,q.z);float l0=dot(diffuseColor.rgb,vec3(.33));vec3 g0=mix(vec3(.30,.33,.38),vec3(.07,.10,.11)+vec3(.0,.06,.03)*sin(q.y*40.),nk);g0*=1.-.72*smoothstep(.02,.0,abs(abs(q.x-.5)-.28)-.02)*step(q.z,.5);if(l0>.35)diffuseColor.rgb=g0*(.35+l0*.9);', bruin: 'float l0=dot(diffuseColor.rgb,vec3(.33));if(l0>.35)diffuseColor.rgb=mix(vec3(.36,.24,.17),vec3(.16,.10,.08),smoothstep(.5,.7,q.z))*(.35+l0*.9);', wit: '',
  vaal: 'float l0=dot(diffuseColor.rgb,vec3(.33));diffuseColor.rgb=mix(vec3(l0)*vec3(.95,.82,.68),diffuseColor.rgb,.25)*.62;', donker: 'float l0=dot(diffuseColor.rgb,vec3(.33));diffuseColor.rgb=vec3(l0)*vec3(.42,.36,.32);', vrouw: 'float l0=dot(diffuseColor.rgb,vec3(.33));diffuseColor.rgb=mix(vec3(.16,.10,.06),vec3(.55,.40,.26),smoothstep(.02,.5,l0))*(.75+.35*fract(sin(dot(floor(q.xz*46.),vec2(12.9,78.2)))*43758.5));',
};
export const COATS = { bird: [['duif', 'grijs'], ['kraai', ''], ['duif', 'grijs'], ['duif', 'wit'], ['duif', 'bruin'], ['kraai', '']], duck: [['eend', ''], ['eend', 'vrouw']], rabbit: [['konijn', 'vaal'], ['konijn', ''], ['konijn', 'donker']], goose: [['gans', '']] };
export const coat = (kind, v) => COATS[kind][v % COATS[kind].length];
/** Turns a museum scan into an animal: takes it off its foot, points it along +z and gives it bones. */
function rigScan(geo, c, tall) {
  const h = c.scan, P = geo.attributes.position, box = new THREE.Box3().setFromBufferAttribute(P), H = box.max.y - box.min.y, cut = box.min.y + h.cut * H, a = Math.atan2(h.head[0] - h.tail[0], h.head[1] - h.tail[1]), cx = (h.head[0] + h.tail[0]) / 2, cz = (h.head[1] + h.tail[1]) / 2, s = tall / (H * (1 - h.cut));
  const ix = geo.index.array, keep = []; const loose = (v) => h.foot && P.getY(v) < cut + 0.09 * H && Math.hypot(P.getX(v) - h.foot[0], P.getZ(v) - h.foot[1]) > h.foot[2]; for (let i = 0; i < ix.length; i += 3) if (!loose(ix[i]) && !loose(ix[i + 1]) && !loose(ix[i + 2]) && P.getY(ix[i]) > cut && P.getY(ix[i + 1]) > cut && P.getY(ix[i + 2]) > cut) keep.push(ix[i], ix[i + 1], ix[i + 2]); geo.setIndex(keep);
  const g = geo.toNonIndexed(); g.applyMatrix4(new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeRotationY(-a)).multiply(new THREE.Matrix4().makeTranslation(-cx, -cut, -cz))); const p = g.attributes.position; g.computeBoundingBox(); const b = g.boundingBox, L = b.max.z - b.min.z, n = p.count, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4), F = (z) => (z - b.min.z) / L;
  let lx = 0, ln = 0, lz = 0, ny = 0, nz = 0, nn = 0, tz = 0, tn = 0; for (let i = 0; i < n; i++) { const y = p.getY(i) / tall; if (y < h.belly * 0.8) { lx += p.getX(i); lz += p.getZ(i); ln++; } if (F(p.getZ(i)) > h.front && Math.abs(y - h.neck) < 0.06) { nz += p.getZ(i); nn++; } if (y > h.top) { tz += p.getZ(i); tn++; } } lx /= ln; lz /= ln; nz /= nn || 1; tz /= tn || 1;
  const J = [new V3(0, h.belly * 1.5 * tall, 0), new V3(0, h.neck * tall, nz), new V3(0, h.top * tall, tz), new V3(lx + 0.04, h.belly * tall, lz), new V3(lx - 0.04, h.belly * tall, lz)];
  for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i) / tall, z = F(p.getZ(i)); let j = [0, 0], w = [1, 0]; if (z > h.front - 0.08 && y > h.neck - 0.12) { const k = smooth(h.neck - 0.1, h.neck + 0.1, y) * smooth(h.front - 0.08, h.front + 0.06, z), t = smooth(h.top - 0.08, h.top + 0.04, y); j = [0, 1]; w = [1 - k, k]; if (t > 0) { j = [1, 2]; w = [1 - t, t]; } } else if (y < h.belly) { const k = smooth(h.belly, h.belly * 0.75, y); j = [0, x > lx ? 3 : 4]; w = [1 - k, k]; } si.set([j[0], j[1], 0, 0], i * 4); sw.set([w[0], w[1], 0, 0], i * 4); }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return { g, J };
}
export async function loadAnimals(tick) {
  await Promise.all(Object.entries(KIND).map(async ([k, c]) => { const f = await new GLTFLoader().loadAsync(`./assets/animals/${c.file}.glb`); let m; f.scene.updateMatrixWorld(true); f.scene.traverse((o) => { if (o.isMesh) m = o; }); const o = LIB[k] = { ...c, scene: f.scene, clip: f.animations[0], mat: m.material };
    if (c.scan) { const g = m.geometry.clone().applyMatrix4(m.matrixWorld); for (const n of Object.keys(g.attributes)) if (g.attributes[n].isInterleavedBufferAttribute || g.attributes[n].array.constructor !== Float32Array) { const q = g.attributes[n], a = new Float32Array(q.count * q.itemSize); for (let i = 0; i < q.count; i++) for (let d = 0; d < q.itemSize; d++) a[i * q.itemSize + d] = q.getComponent(i, d); g.setAttribute(n, new THREE.BufferAttribute(a, q.itemSize)); } Object.assign(o, rigScan(g, c, c.tall)); o.box = o.g.boundingBox; } else { m.geometry.computeBoundingBox(); o.box = m.geometry.boundingBox; } tick?.(); }));
}
const X = new V3(1, 0, 0), Z = new V3(0, 0, 1), q = new THREE.Quaternion(), box = new THREE.Box3(), wq = new THREE.Quaternion();
export function buildCritter(kind, v) {
  const [model, tint] = coat(kind, v), L = LIB[model], root = new THREE.Group(), tilt = new THREE.Group(), body = new THREE.Group(); root.add(tilt); tilt.position.y = MID[kind]; tilt.add(body); body.position.y = -MID[kind]; body.rotation.y = Math.PI / 2;
  const mat = L.mat.clone(); mat.userData = { pants: L.pants }; if (L.alpha) { mat.transparent = false; mat.alphaTest = 0.4; mat.side = THREE.DoubleSide; } mat.metalness = 0; mat.roughness = Math.max(0.55, mat.roughness); const u = gag(mat, 'animal', L.box, TINT[tint] || ''); mat.customProgramCacheKey = () => model + tint;
  let mix, act, bone = {}, size = L.tall, rest = null, mesh; const find = (o, re) => { let r = null; o.traverse((b) => { if (!r && b.isBone && re.test(b.name)) r = b; }); return r; };
  if (L.scan) { mesh = new THREE.SkinnedMesh(L.g, mat); const B = L.J.map(() => new THREE.Bone()); B.forEach((b, i) => { b.position.copy(L.J[i]); if (i) { const p = i === 2 ? 1 : 0; b.position.sub(L.J[p]); B[p].add(b); } }); mesh.add(B[0]); mesh.bind(new THREE.Skeleton(B, L.J.map((j) => new THREE.Matrix4().makeTranslation(-j.x, -j.y, -j.z))), new THREE.Matrix4()); body.add(mesh); bone = { neck: B[1], head: B[2], l: B[3], r: B[4] }; }
  else { const o = clone(L.scene); body.add(o); o.traverse((m) => { if (m.isMesh) { mesh = m; m.material = mat; } }); mix = new THREE.AnimationMixer(o); act = mix.clipAction(L.clip); act.play(); act.time = L.stand[0]; mix.update(0); o.updateMatrixWorld(true); mesh.computeBoundingBox(); box.copy(mesh.boundingBox).applyMatrix4(mesh.matrixWorld); if (!L.fit) L.fit = { s: L.tall / (box.max.y - box.min.y), y: box.min.y, z: (box.min.z + box.max.z) / 2 }; o.scale.multiplyScalar(L.fit.s); o.position.set(0, -L.fit.y * L.fit.s, -L.fit.z * L.fit.s); bone.root = find(o, L.root); bone.head = find(o, L.head); if (L.legs) { bone.l = find(o, L.legs[0]); bone.r = find(o, L.legs[1]); } rest = bone.root.position.clone(); }
  mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(new V3(), 9999); mesh.frustumCulled = false; const S = 0.92 + ((v * 7) % 5) * 0.04; body.scale.setScalar(S); let ph = v * 1.7, tm = v * 0.9, big = 1;
  const nudge = (b, ax, a) => { if (!b || !a) return; b.parent.getWorldQuaternion(wq); body.getWorldQuaternion(q); const axis = ax.clone().applyQuaternion(q).applyQuaternion(wq.invert()); undo.push([b, b.quaternion.clone()]); b.quaternion.premultiply(q.setFromAxisAngle(axis, a)); }, undo = [];
  return { root, mat, tilt, pose(dt, c, t) {
    const fly = c.st === 2, tum = c.st === 3, dizzy = c.st === 4, swim = c.st === 7, angry = c.f & 4 && !dizzy, wings = L.clip && kind === 'bird' && (fly || tum || (angry && c.air) || c.air); u.uBare.value = c.f & 1 ? 1 : 0; u.uSoot.value = c.f & 2 ? 1 : 0; ph += dt * (3 + c.sp * (kind === 'goose' ? 3.4 : 7)); const want = c.f & 16 ? 3 : 1; big += (want - big) * Math.min(1, dt * 1.5); root.scale.setScalar(big);
    const step = Math.sin(ph) * clamp(c.sp * 0.6, 0, 0.75);
    if (mix) {
      const [a, b] = wings || (kind === 'rabbit' && (c.sp > 0.4 || tum)) ? L.fly : L.stand; tm += dt * (wings ? (tum ? 2.2 : 1.15) : kind === 'rabbit' ? clamp(c.sp * 0.32, 0.5, 1.7) : 1); while (undo.length) { const [b0, q0] = undo.pop(); b0.quaternion.copy(q0); } act.time = a + (tm % Math.max(0.001, b - a)); mix.update(0); if (rest) { const y = bone.root.position.y; bone.root.position.copy(rest); if (kind === 'rabbit') bone.root.position.y = y; }
      if (kind === 'bird' && !wings) { nudge(bone.l, X, -step); nudge(bone.r, X, step); if (model === 'duif') nudge(bone.head, X, c.st === 9 ? 0.9 + Math.sin(t * 13) * 0.5 : Math.sin(ph * 2) * clamp(c.sp * 0.3, 0, 0.2)); }
      if (kind === 'rabbit' && c.sp < 0.4) nudge(bone.head, X, c.st === 9 ? 0.5 + Math.sin(t * 16) * 0.12 : Math.sin(t * 1.1 + v) * 0.1);
      body.position.y = -MID[kind] + (wings ? 0.05 : 0);
    } else { const look = Math.sin(t * 0.7 + v) * 0.35, reach = c.st === 9 ? (kind === 'goose' ? 0.85 : 1) + Math.sin(t * 12) * 0.2 : angry ? 0.75 + Math.sin(t * 9) * 0.08 : swim ? 0 : Math.sin(ph) * clamp(c.sp * 0.08, 0, 0.1); bone.neck.rotation.set(reach, look * (angry ? 0.1 : 0.4), 0); bone.head.rotation.set(-reach * 0.75, look * (angry ? 0.1 : 0.7), 0); bone.l.rotation.x = -step; bone.r.rotation.x = step; bone.l.visible = true; }
    if (tum) { tilt.rotation.z -= dt * 13; tilt.rotation.x += dt * 6; } else if (dizzy) tilt.rotation.set(Math.sin(t * 6) * 0.25, 0, Math.cos(t * 6) * 0.25); else { tilt.rotation.x = kind === 'duck' || kind === 'goose' ? Math.sin(ph) * clamp(c.sp * 0.08, 0, 0.1) : 0; tilt.rotation.z = fly ? 0.1 : 0; }
    tilt.position.y = MID[kind] - (swim ? (kind === 'goose' ? 0.36 : 0.13) - Math.sin(t * 1.6 + v) * 0.012 : 0);
  } };
}
