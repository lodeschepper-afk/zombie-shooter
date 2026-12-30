// The traps players put down: a bear trap that bites shut round a leg and holds on, and a mat of steel spikes. What they do to
// zombies is decided in session.js; this file has the record on the network, the models and the movement of the parts.
// A trap: { n number, k 0 bear trap | 1 spikes, x, y, z, yaw, by whose it is, m bear: 1 shut, spikes: how often they struck }.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TRAPS = [
  { id: 'bear', name: 'Bear trap', reach: 0.46, damage: 30, hold: 18 },
  { id: 'spike', name: 'Spike trap', reach: 0.72, damage: 75, uses: 16 },
];
const CODE = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_', SIZE = 11;
const two = (v) => { v = Math.max(0, Math.min(4095, Math.round(v))); return CODE[v >> 6] + CODE[v & 63]; }, un = (s, i) => CODE.indexOf(s[i]) * 64 + CODE.indexOf(s[i + 1]);
/** Eleven characters for every trap. seat: turns the owner into the number of a seat, 63 for nobody. */
export const packTraps = (list, seat) => list.map((t) => two(t.n) + CODE[(t.k << 5) | Math.min(31, t.m)] + CODE[Math.round(((t.yaw / (Math.PI * 2)) % 1 + 1) * 64) & 63] + two((t.x + 120) / 240 * 4095) + two((t.y + 5) / 40 * 4095) + two((t.z + 120) / 240 * 4095) + CODE[seat(t.by)]).join('');
export function unpackTraps(s, most) {
  const out = []; if (typeof s !== 'string' || s.length % SIZE || !/^[\w-]*$/.test(s)) return out;
  for (let i = 0; i < s.length && out.length < most; i += SIZE) { const a = CODE.indexOf(s[i + 2]); out.push({ n: un(s, i), k: a >> 5, m: a & 31, yaw: CODE.indexOf(s[i + 3]) / 64 * Math.PI * 2, x: un(s, i + 4) / 4095 * 240 - 120, y: un(s, i + 6) / 4095 * 40 - 5, z: un(s, i + 8) / 4095 * 240 - 120, seat: CODE.indexOf(s[i + 10]) }); }
  return out;
}

const box = (w, h, d, x = 0, y = 0, z = 0, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); if (ry) g.rotateY(ry); return g.translate(x, y, z); };
const flat = (g) => { const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); return q; };
/** Rust and bare steel, from the position on the part. */
function steel(color, rust, rough) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.85 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uRust = { value: rust }; s.vertexShader = 'varying vec3 vTP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTP=position;');
    s.fragmentShader = `varying vec3 vTP;uniform float uRust;
      float th(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float tn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(th(i),th(i+vec3(1,0,0)),f.x),mix(th(i+vec3(0,1,0)),th(i+vec3(1,1,0)),f.x),f.y),mix(mix(th(i+vec3(0,0,1)),th(i+vec3(1,0,1)),f.x),mix(th(i+vec3(0,1,1)),th(i+vec3(1,1,1)),f.x),f.y),f.z);}\n`
      + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat ru=smoothstep(.62-uRust*.5,.8-uRust*.3,tn(vTP*23.)*.6+tn(vTP*71.)*.4);diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.17,.065,.025),vec3(.30,.13,.05),tn(vTP*150.)),ru);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.95,ru);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(metalness,.15,ru);');
  };
  m.customProgramCacheKey = () => 'trapsteel'; return m;
}

function models() {
  const dark = steel(0x4a4b4c, 0.75, 0.5), bright = steel(0xaeb2b5, 0.3, 0.3), black = steel(0x202122, 0.45, 0.6);
  // ---- bear trap, 0.8 m long, jaws of 0.5 m
  const base = [box(0.86, 0.014, 0.05, 0, 0.012, 0), box(0.05, 0.014, 0.5, 0, 0.012, 0), new THREE.CylinderGeometry(0.115, 0.125, 0.014, 20).toNonIndexed().translate(0, 0.05, 0)];
  for (const s of [-1, 1]) { base.push(box(0.03, 0.075, 0.07, s * 0.29, 0.045, 0)); for (const a of [-0.24, 0.24]) base.push(box(0.17, 0.012, 0.036, s * 0.375, 0.03 + Math.abs(a) * 0.06, 0).rotateZ(s * a * 0.8).translate(0, 0.02, 0)); base.push(new THREE.TorusGeometry(0.034, 0.011, 6, 12).toNonIndexed().translate(s * 0.455, 0.04, 0)); }
  for (let i = 0; i < 9; i++) base.push(new THREE.TorusGeometry(0.02, 0.0055, 5, 10).toNonIndexed().rotateX(i & 1 ? Math.PI / 2 : 0.3).rotateY(i * 0.23).translate(0.5 + i * 0.03, 0.014, Math.sin(i * 0.6) * 0.03));
  const jaw = [new THREE.TorusGeometry(0.27, 0.0135, 7, 26, Math.PI).toNonIndexed()]; // stands up in the x-y plane; teeth point to the other jaw (+z)
  for (let i = 1; i < 12; i++) { const a = i / 12 * Math.PI, h = i & 1 ? 0.062 : 0.045; jaw.push(new THREE.ConeGeometry(0.0135, h, 5).toNonIndexed().translate(0, h / 2, 0).rotateX(Math.PI / 2 - 0.12).rotateZ(0).translate(Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.004)); }
  const J = flat(mergeGeometries(jaw)), B = flat(mergeGeometries(base));
  // ---- spikes: a frame of strips with 30 uneven points
  const mat = [box(1.24, 0.03, 0.07, 0, 0.016, -0.56), box(1.24, 0.03, 0.07, 0, 0.016, 0.56)], pins = []; for (let i = 0; i < 5; i++) mat.push(box(0.1, 0.022, 1.2, -0.52 + i * 0.26, 0.024, 0)); for (const z of [-0.28, 0, 0.28]) mat.push(box(1.2, 0.012, 0.05, 0, 0.034, z));
  for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) { const k = Math.sin(i * 12.9 + j * 78.2) * 0.5, h = 0.2 + k * 0.05, a = Math.sin(i * 5 + j * 3) * 0.13, b = Math.cos(i * 7 + j) * 0.13; pins.push(new THREE.ConeGeometry(0.017, h, 7).toNonIndexed().translate(0, h / 2, 0).rotateX(a).rotateZ(b).translate(-0.52 + i * 0.26, 0.03, -0.5 + j * 0.166)); }
  return { dark, bright, black, B, J, S: flat(mergeGeometries(mat)), P: flat(mergeGeometries(pins)) };
}

export function createTraps({ scene, world, effects, audio }) {
  const M = models(), live = new Map(), pool = [[], []], at = new THREE.Vector3();
  const mesh = (g, m, to) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
  function make(k) {
    const g = new THREE.Group(), o = { k, g, a: 0, v: 0, m: 0 }; g.name = 'trap'; g.visible = false;
    if (k) { mesh(M.S, M.black, g); o.pins = mesh(M.P, M.bright, g); } else { mesh(M.B, M.dark, g); o.jaws = [0, 1].map((s) => { const h = new THREE.Group(); h.position.y = 0.05; if (s) h.rotation.y = Math.PI; const j = mesh(M.J, M.bright, h); g.add(h); return j; }); }
    scene.add(g); return o;
  }
  for (const k of [0, 0, 1, 1]) pool[k].push(make(k));
  const pose = (o) => { if (o.k) { o.pins.scale.y = 1 + o.a * 0.9; o.pins.position.y = o.a * 0.05; } else for (const j of o.jaws) j.rotation.x = -(1 - o.a) * 1.42 - 0.03; }; // a: 0 open, 1 shut
  return {
    live,
    update(dt, list, quiet) {
      for (const [n, o] of live) if (!list.some((t) => t.n === n && t.k === o.k)) { live.delete(n); o.g.visible = false; pool[o.k].push(o); if (!quiet) effects.burst(at.copy(o.g.position), 0.25); }
      for (const t of list) {
        let o = live.get(t.n);
        if (!o) { o = pool[t.k].pop() || make(t.k); live.set(t.n, o); o.m = t.m; o.a = t.k ? 0 : t.m ? 1 : 0; o.v = 0; o.g.position.set(t.x, t.y, t.z); const e = 0.3, gx = world.heightAt(t.x + e, t.z) - world.heightAt(t.x - e, t.z), gz = world.heightAt(t.x, t.z + e) - world.heightAt(t.x, t.z - e), low = t.y - world.heightAt(t.x, t.z) < 0.08; o.g.rotation.set(low ? Math.atan2(gz, e * 2) : 0, t.yaw, low ? -Math.atan2(gx, e * 2) : 0, 'ZXY'); o.g.visible = true; if (!quiet) audio.trap('set', o.g.position); }
        if (t.m !== o.m) { o.m = t.m; at.copy(o.g.position); at.y += 0.3; if (!quiet) { audio.trap(t.k ? 'spike' : 'snap', at); effects.puff(at); } if (t.k) o.a = 1; else o.v = 16; }
        if (t.k) o.a *= Math.exp(-5 * dt); else if (o.m) { o.a += o.v * dt; if (o.a > 0.93) { o.a = 0.93 - (o.a - 0.93) * 0.3; o.v *= -0.25; if (Math.abs(o.v) < 0.8) { o.v = 0; o.a = 0.92; } } else if (o.v < 0) o.v += 60 * dt; } else o.a = 0;
        pose(o);
      }
    },
    /** One of each in view, so that nothing has to be compiled during the game. */
    prewarm(on, x, z) { [0, 1].forEach((k) => { const o = pool[k][0]; if (o) { o.g.visible = on; o.g.position.set(x + k, world.heightAt(x, z), z); pose(o); } }); },
  };
}
