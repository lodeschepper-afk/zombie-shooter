// Feathers, smoke, flames, stars and comic-book words. One draw call for all loose bits.
import * as THREE from 'three';
import { clamp, pick, rnd } from './kit.js';
const MAX = 1400; // shapes: 0 soft puff, 1 feather, 2 star, 3 heart, 4 confetti
export function createFx(scene, ground) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const mk = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }, aP = mk('iP', 4), aC = mk('iC', 4), aS = mk('iS', 3);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'attribute vec4 iP;attribute vec4 iC;attribute vec3 iS;varying vec2 u;varying vec4 c;varying vec2 s;void main(){u=position.xy;c=iC;s=iS.yz;float a=iS.x;vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy;vec4 p=viewMatrix*vec4(iP.xyz,1.);p.xy+=q*iP.w;gl_Position=projectionMatrix*p;}',
    fragmentShader: `varying vec2 u;varying vec4 c;varying vec2 s;void main(){float a=0.;vec3 k=c.rgb;float r=length(u);if(s.x<.5)a=smoothstep(1.,.1,r);else if(s.x<1.5){float w=.34*sqrt(max(0.,1.-u.y*u.y))*(1.-.35*u.y);a=smoothstep(w,w-.08,abs(u.x));k*=1.-.28*smoothstep(.06,.0,abs(u.x))-.1*step(.5,fract(u.y*6.+abs(u.x)*3.));}else if(s.x<2.5){float t=atan(u.x,u.y);float q=.55+.3*cos(t*5.);a=smoothstep(q,q-.1,r);}else if(s.x<3.5){vec2 p=u*1.2;p.y-=.15;float h=p.x*p.x+pow(p.y-.6*sqrt(abs(p.x)),2.);a=smoothstep(.75,.6,h);}else a=step(abs(u.x),.75)*step(abs(u.y),.5);a*=c.a;gl_FragColor=vec4(k*a,a*(1.-s.y));
    #include <colorspace_fragment>
    }` })); m.frustumCulled = false; m.renderOrder = 4; scene.add(m);
  const P = [], C = new THREE.Color();
  function add(o) { if (P.length >= MAX) P.shift(); C.set(o.c || '#ffffff'); P.push({ vx: 0, vy: 0, vz: 0, g: 0, drag: 1, a: 1, r: rnd(6), vr: 0, s: 0.1, gs: 0, l: 1, k: 0, add: 0, ...o, t: 0, R: C.r, G: C.g, B: C.b }); }
  const burst = (p, n, f) => { for (let i = 0; i < n; i++) add({ x: p.x + rnd(-0.12, 0.12), y: p.y + rnd(-0.12, 0.12), z: p.z + rnd(-0.12, 0.12), ...f(i) }); };
  // ---- words
  const words = [], pool = [];
  function word(text, p, { c = '#ffe14a', size = 0.55, life = 1.1, bubble = false, follow = null } = {}) {
    let w = pool.pop(); if (!w) { const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.renderOrder = 6; w = { cv, t, s }; }
    const x = w.cv.getContext('2d'); x.clearRect(0, 0, 512, 128); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    if (bubble) { x.font = '800 38px Nunito, sans-serif'; const W = Math.min(496, x.measureText(text).width + 44); x.fillStyle = '#ffffff'; x.beginPath(); x.roundRect(256 - W / 2, 18, W, 72, 26); x.fill(); x.beginPath(); x.moveTo(238, 88); x.lineTo(274, 88); x.lineTo(250, 116); x.fill(); x.fillStyle = '#22302a'; x.fillText(text, 256, 56, W - 24); }
    else { x.font = '84px "Lilita One", Impact, sans-serif'; x.lineWidth = 18; x.strokeStyle = '#2a1a12'; x.strokeText(text, 256, 64, 480); x.fillStyle = c; x.fillText(text, 256, 64, 480); }
    w.t.needsUpdate = true; Object.assign(w, { x: p.x, y: p.y, z: p.z, life, age: 0, size, bubble, follow, rot: bubble ? 0 : rnd(-0.25, 0.25) }); w.s.material.rotation = w.rot; scene.add(w.s); words.push(w); if (words.length > 24) words[0].age = 99;
  }
  const v = { add, burst, word,
    feathers(p, n, cols) { burst(p, n, () => { const s = rnd(1, 4.5), a = rnd(6.28); return { vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rnd(1, 5), g: 3.2, drag: 2.4, c: pick(cols), s: rnd(0.07, 0.15), k: 1, vr: rnd(-6, 6), l: rnd(2, 4.2), sway: 1 }; }); },
    puff(p, n = 8, c = '#efece4', s = 0.22) { burst(p, n, () => ({ vx: rnd(-1.6, 1.6), vy: rnd(0, 1.6), vz: rnd(-1.6, 1.6), drag: 3, c, s: rnd(s * 0.6, s), gs: 0.5, l: rnd(0.5, 1), a: 0.75 })); },
    stars(p, n = 5) { burst(p, n, () => ({ vx: rnd(-3, 3), vy: rnd(1, 4), vz: rnd(-3, 3), g: 6, c: pick(['#ffe14a', '#ffffff', '#ffb52e']), s: rnd(0.08, 0.16), k: 2, vr: rnd(-8, 8), l: 0.8 })); },
    hearts(p, n = 4) { burst(p, n, () => ({ vx: rnd(-0.5, 0.5), vy: rnd(0.6, 1.3), vz: rnd(-0.5, 0.5), c: '#ff4d6d', s: rnd(0.07, 0.13), k: 3, r: rnd(-0.3, 0.3), l: 1.5 })); },
    splash(p, n = 22) { burst({ x: p.x, y: p.y, z: p.z }, n, () => { const a = rnd(6.28), s = rnd(0.5, 3); return { vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rnd(2, 6), g: 13, c: pick(['#e6f7ff', '#bfe6f2']), s: rnd(0.04, 0.12), l: 0.8, a: 0.85 }; }); },
    flame(p, d, sp = 11) { for (let i = 0; i < 3; i++) add({ x: p.x, y: p.y, z: p.z, vx: d.x * sp + rnd(-1, 1), vy: d.y * sp + rnd(-0.7, 0.7), vz: d.z * sp + rnd(-1, 1), drag: 1.7, g: -0.7, c: pick(['#ff7a18', '#ffb52e', '#ff4d12', '#ffe08a']), s: rnd(0.05, 0.1), gs: 1, l: rnd(0.45, 0.75), a: 0.5, add: 0.7 }); if (Math.random() < 0.25) add({ x: p.x + d.x * 5, y: p.y + d.y * 5 + 0.3, z: p.z + d.z * 5, vy: 1.2, vx: d.x, vz: d.z, c: '#3a3634', s: 0.25, gs: 0.5, l: 1.1, a: 0.35 }); },
    smoke(p) { add({ x: p.x + rnd(-0.1, 0.1), y: p.y, z: p.z + rnd(-0.1, 0.1), vy: rnd(0.6, 1.2), vx: rnd(-0.2, 0.2), c: pick(['#4b4643', '#6e6863']), s: 0.07, gs: 0.22, l: 1, a: 0.5 }); },
    tracer(a, d, len) { for (let i = 1; i < 6; i++) { const k = len * (i / 6) * rnd(0.8, 1.1); add({ x: a.x + d.x * k, y: a.y + d.y * k, z: a.z + d.z * k, vx: d.x * 60, vy: d.y * 60, vz: d.z * 60, c: '#ffe6a8', s: 0.018, l: 0.07, add: 0.9 }); } },
    bolt(a, b) { const n = Math.max(6, Math.round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 5)); let ox = 0, oy = 0, oz = 0; for (let i = 0; i <= n; i++) { const k = i / n, e = Math.sin(k * 3.14); if (i % 3 === 0) { ox = rnd(-0.35, 0.35); oy = rnd(-0.35, 0.35); oz = rnd(-0.35, 0.35); } const o = { x: a.x + (b.x - a.x) * k + ox * e, y: a.y + (b.y - a.y) * k + oy * e, z: a.z + (b.z - a.z) * k + oz * e, l: rnd(0.12, 0.24), add: 1 }; add({ ...o, c: '#eaf4ff', s: 0.05 }); add({ ...o, c: '#5aa4ff', s: 0.17, a: 0.45 }); } },
    boom(p) { burst(p, 26, () => { const a = rnd(6.28), s = rnd(1, 8); return { vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rnd(0, 7), drag: 3.4, c: pick(['#ffb52e', '#ff7a18', '#ffe08a']), s: rnd(0.3, 0.6), gs: 2, l: rnd(0.25, 0.5), a: 0.8, add: 0.7 }; }); burst(p, 26, () => { const a = rnd(6.28), s = rnd(0.5, 5); return { vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rnd(0.5, 5), drag: 2.4, c: pick(['#5b5650', '#8b847b', '#3b3733']), s: rnd(0.4, 0.7), gs: 1.1, l: rnd(1, 2.2), a: 0.6 }; }); burst(p, 30, () => { const a = rnd(6.28), s = rnd(3, 9); return { vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: rnd(3, 10), g: 14, drag: 0.4, c: pick(['#5a4128', '#3f5a22', '#6e5636']), s: rnd(0.03, 0.09), k: 4, vr: rnd(-9, 9), l: 2 }; }); },
    rocket(x, z) { const y = rnd(13, 20), c = pick(['#ff5470', '#ffd23f', '#5affc0', '#6aa8ff', '#ff9df5']); burst({ x, y, z }, 60, (i) => { const a = i * 2.399, h = 1 - 2 * ((i + 0.5) / 60), q = Math.sqrt(1 - h * h), s = rnd(7, 8.5); return { vx: Math.cos(a) * q * s, vz: Math.sin(a) * q * s, vy: h * s, g: 1.6, drag: 1.5, c: i % 5 ? c : '#ffffff', s: 0.13, l: rnd(1.2, 1.9), add: 0.95 }; }); },
    steam(p) { burst(p, 16, () => ({ vx: rnd(-0.8, 0.8), vz: rnd(-0.8, 0.8), vy: rnd(1, 2.6), c: '#ffffff', s: 0.14, gs: 0.6, l: 1.3, a: 0.6 })); },
    confetti(p, n = 70) { burst(p, n, () => ({ vx: rnd(-4, 4), vy: rnd(3, 8), vz: rnd(-4, 4), g: 5, drag: 1.4, c: pick(['#ff5470', '#ffd23f', '#3bceac', '#4d8dff', '#ffffff']), s: 0.07, k: 4, vr: rnd(-9, 9), l: 3 })); },
    update(dt) {
      let n = 0;
      for (let i = 0; i < P.length; i++) { const q = P[i]; q.t += dt; if (q.t >= q.l) continue; const d = Math.exp(-q.drag * dt); q.vx *= d; q.vz *= d; q.vy = q.vy * d - q.g * dt; if (q.sway) { q.vx += Math.sin(q.t * 4 + q.r) * dt * 3; } q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.r += q.vr * dt; if (q.g > 0) { const h = ground(q.x, q.z, q.y) + 0.03; if (q.y < h) { q.y = h; q.vx = q.vy = q.vz = q.vr = 0; } }
        const k = q.t / q.l, s = q.s + q.gs * q.t; aP.array.set([q.x, q.y, q.z, s], n * 4); aC.array.set([q.R, q.G, q.B, q.a * clamp((1 - k) * (q.k ? 4 : 1.4), 0, 1)], n * 4); aS.array.set([q.r, q.k, q.add], n * 3); P[n++] = q; }
      P.length = n; g.instanceCount = n; aP.needsUpdate = aC.needsUpdate = aS.needsUpdate = true;
      for (let i = words.length - 1; i >= 0; i--) { const w = words[i]; w.age += dt; if (w.age > w.life) { w.s.removeFromParent(); pool.push(w); words.splice(i, 1); continue; } const k = w.age / w.life, pop = w.bubble ? Math.min(1, w.age * 7) : Math.min(1, w.age * 9) * (1 + 0.35 * Math.max(0, 1 - w.age * 5)); if (w.follow) { const f = w.follow(); if (f) { w.x = f.x; w.y = f.y; w.z = f.z; } } w.s.position.set(w.x, w.y + (w.bubble ? 0 : k * 0.7), w.z); w.s.scale.set(4 * w.size * pop, w.size * pop, 1); w.s.material.opacity = clamp((1 - k) * 4, 0, 1); }
    } };
  return v;
}
