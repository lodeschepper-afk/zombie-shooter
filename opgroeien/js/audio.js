// Most sounds are synthesised once into buffers, then played as cheap one-shot voices. Footsteps, and the start, tyres and
// crashes of the cars are recordings (assets/sound, see CREDITS.txt there); until those are in, synthesised steps stand in.
import { STAGE } from './stage.js';
import { fetchJson } from './bin.js';
const MAX_VOICES = 34;

// ---- small offline DSP kit -------------------------------------------------
const rnd = () => Math.random() * 2 - 1;
const make = (sr, sec, f) => { const n = Math.ceil(sr * sec), a = new Float32Array(n); f(a, n); return a; };
function noise(a, sr, { at = 0, amp = 1, decay, attack = 0.0003, lp0 = 18000, lp1 = lp0, sweep = decay, hp = 0 }) {
  let l1 = 0, l2 = 0, h = 0; const s0 = (at * sr) | 0, hk = 1 - Math.exp(-2 * Math.PI * hp / sr);
  const end = Math.min(a.length, s0 + ((attack + decay * 8) * sr | 0));
  for (let i = s0; i < end; i++) {
    const t = (i - s0) / sr, k = 1 - Math.exp(-2 * Math.PI * (lp1 + (lp0 - lp1) * Math.exp(-t / sweep)) / sr);
    l1 += (rnd() - l1) * k; l2 += (l1 - l2) * k; h += (l2 - h) * hk;
    a[i] += (l2 - (hp ? h : 0)) * amp * Math.min(1, t / attack) * Math.exp(-t / decay);
  }
}
function tone(a, sr, { at = 0, amp = 1, f0, f1 = f0, sweep = 0.05, decay, attack = 0.0005, shape = 0 }) {
  let ph = Math.random() * 0.3; const s0 = (at * sr) | 0, end = Math.min(a.length, s0 + ((attack + decay * 8) * sr | 0));
  for (let i = s0; i < end; i++) {
    const t = (i - s0) / sr; ph += (f1 + (f0 - f1) * Math.exp(-t / sweep)) / sr;
    let v = Math.sin(ph * 2 * Math.PI); if (shape) v = Math.tanh(v * shape);
    a[i] += v * amp * Math.min(1, t / attack) * Math.exp(-t / decay);
  }
}
const metal = (a, sr, at, base, amp, decay) => [1, 1.52, 2.31, 3.17, 4.43].forEach((r, i) =>
  tone(a, sr, { at, f0: base * r * (1 + rnd() * 0.015), amp: amp / (1 + i * 0.7), decay: decay / (1 + i * 0.5) }));
function finish(a, sr, peak = 0.9, drive = 0) {
  let m = 0; const n = a.length, fade = Math.min(n, sr * 0.02 | 0);
  if (drive) for (let i = 0; i < n; i++) a[i] = Math.tanh(a[i] * drive);
  let dc = 0; for (let i = 0; i < n; i++) { dc += (a[i] - dc) * 0.002; a[i] -= dc; m = Math.max(m, Math.abs(a[i])); }
  for (let i = 0; i < n; i++) a[i] *= peak / (m || 1) * Math.min(1, (n - i) / fade);
  return a;
}

// Voice: a rough glottal pulse and breath through three moving formants. All curves are functions of 0..1.
function voice(a, sr, { at = 0, dur, f0, F, amp = 1, breath = 0.25, growl = 0.3, env }) {
  const s0 = at * sr | 0, n = Math.min(a.length - s0, dur * sr | 0), y = new Float64Array(6), B = [90, 130, 210], G = [1, 0.7, 0.35];
  const c = new Float64Array(9); let ph = 0, jit = 1, sub = 0, br = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    if (i % 64 === 0) {
      const f = F(u);
      for (let k = 0; k < 3; k++) {
        const R = Math.exp(-Math.PI * B[k] / sr), th = 2 * Math.PI * f[k] / sr;
        c[k * 3] = 2 * R * Math.cos(th); c[k * 3 + 1] = -R * R; c[k * 3 + 2] = (1 - R) * Math.sqrt(1 - 2 * R * Math.cos(2 * th) + R * R);
      }
      br += (Math.random() - br) * 0.2;
    }
    ph += f0(u) * jit / sr;
    if (ph >= 1) { ph -= 1; jit = 1 + rnd() * 0.05; sub ^= 1; } // irregular pulses sound dry and hoarse
    const p = ph < 0.6 ? Math.sin(Math.PI * ph / 0.6) ** 2 - 0.5 : -0.5 - (ph < 0.68 ? 1.2 * (1 - (ph - 0.6) / 0.08) : 0);
    const x = p * (sub ? 1 : 1 - growl) + rnd() * breath * (0.6 + br);
    let o = 0;
    for (let k = 0; k < 3; k++) { const v = x * c[k * 3 + 2] + c[k * 3] * y[k * 2] + c[k * 3 + 1] * y[k * 2 + 1]; y[k * 2 + 1] = y[k * 2]; y[k * 2] = v; o += v * G[k]; }
    a[s0 + i] += o * amp * env(u);
  }
}
const mix = (p, q) => u => p.map((v, i) => v + (q[i] - v) * u);
const swell = (up, down) => u => Math.min(1, u / up) * Math.min(1, (1 - u) / down) ** 1.3;
const between = (a, b) => a + Math.random() * (b - a);

/** One second of a running engine: `cycles` whole working cycles, `cyl` uneven bangs in each, ringing in the exhaust. */
function engine(sr, cycles, cyl, force, uneven, ring, drive, air = 0.12) {
  const n = sr | 0, a = new Float32Array(n), off = force.map(() => rnd() * uneven); let l = 0;
  for (let c = 0; c < cycles; c++) for (let k = 0; k < cyl; k++) {
    const at = (c + (k + off[k]) / cyl) / cycles * n, amp = force[k] * (1 + rnd() * 0.07), len = n / cycles * 0.7;
    for (let i = 0; i < len; i++) { const t = i / sr, e = Math.min(1, t / 0.0012) * Math.exp(-t * (cyl > 4 ? 95 : 70)); a[((at + i + n) | 0) % n] += amp * e * (Math.sin(6.2832 * ring * t) + 0.55 * Math.sin(6.2832 * ring * 2.13 * t + 0.6) + 0.3 * Math.sin(6.2832 * ring * 4.4 * t) + rnd() * air * 1.6); }
  }
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { l += (a[i] - l) * (0.22 + 0.4 * air); if (r) a[i] = l; } // twice round, so that the ends meet
  let m = 0, q = 0; for (const v of a) { m = Math.max(m, Math.abs(v)); q += v / n; } for (let i = 0; i < n; i++) a[i] = Math.tanh((a[i] - q) / m * drive * 1.6) / Math.tanh(drive * 1.6) * 0.8;
  return a;
}

/** A scream from a throat that is torn: the pitch jumps up, breaks and falls apart into rattling. */
/** One bark: the voice jumps up and falls, through a throat that opens and closes. */
function woof(a, sr, at, dur, v, amp) {
  const n = dur * 1.6 * sr | 0, s0 = at * sr | 0; let p = 0, j = 1, b1 = 0, b2 = 0, c1 = 0, c2 = 0;
  for (let i = 0; i < n && s0 + i < a.length; i++) {
    const t = i / sr, u = t / dur, f = v * (230 + 260 * Math.exp(-(((u - 0.28) / 0.3) ** 2))), e = Math.min(1, t / 0.012) * (u < 0.45 ? 1 : Math.exp(-(u - 0.45) * 6.5)); if ((p % 1) + f / sr >= 1) j = 1 + rnd() * 0.06; p += f * j / sr;
    const x = (((p % 1) - 0.5) * 1.5 + rnd() * 0.6) * e, k1 = 2 * Math.sin(Math.PI * v * (620 + 520 * Math.exp(-(((u - 0.3) / 0.28) ** 2))) / sr), k2 = 2 * Math.sin(Math.PI * v * 1900 / sr);
    b1 += k1 * b2; b2 += k1 * (x - b1 - 0.5 * b2); c1 += k2 * c2; c2 += k2 * (x - c1 - 0.5 * c2); a[s0 + i] += (b2 + 0.9 * c2 + 0.15 * x) * amp;
  }
}
function scream(a, sr, at, dur, amp, pitch = 1) {
  const n = dur * sr | 0, s0 = at * sr | 0; let p = 0, q = 0, w = 0, l = 0, h = 0, jit = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0;
  for (let i = 0; i < n && s0 + i < a.length; i++) {
    const u = i / n, t = i / sr; if (i % 220 === 0) jit = rnd(); const f = pitch * (430 + 620 * Math.min(1, u / 0.12) - 330 * Math.max(0, u - 0.55) + 95 * Math.sin(t * 44) + 130 * jit * (0.25 + u)); p += f / sr; q += f * 0.503 / sr; w += (f * 1.93 + 210 * rnd()) / sr;
    let x = ((p % 1) - 0.5) + 0.7 * ((q % 1) - 0.5) + 0.35 * ((w % 1) - 0.5) + rnd() * (0.45 + 0.4 * u); x *= 0.72 + 0.28 * Math.sign(Math.sin(t * 6.283 * (58 + 20 * Math.sin(t * 9))));
    // two hollow resonances of a mouth that is far too wide
    const k1 = 2 * Math.sin(Math.PI * (1150 - 250 * u) / sr), k2 = 2 * Math.sin(Math.PI * 2900 / sr); b1 += k1 * b2; b2 += k1 * (x - b1 - 0.22 * b2); c1 += k2 * c2; c2 += k2 * (x - c1 - 0.25 * c2); l += (x - l) * 0.5; h += (l - h) * 0.03;
    a[s0 + i] += (b2 * 0.6 + c2 * 0.5 + (l - h) * 0.5) * amp * Math.min(1, u / 0.012) * Math.min(1, (1 - u) / 0.45) ** 1.3;
  }
}

const RECIPES = {
  shotBayonet: [3, sr => finish(make(sr, 1.4, a => { // full-power marksman rifle: hard crack, deep body, long roll
    const v = 1 + rnd() * 0.04;
    noise(a, sr, { amp: 3.8, decay: 0.0045, hp: 1800 }); noise(a, sr, { amp: 3.6, decay: 0.044 * v, lp0: 10500, lp1: 550, sweep: 0.024 });
    tone(a, sr, { amp: 1.9, f0: 175 * v, f1: 43, sweep: 0.028, decay: 0.105 }); noise(a, sr, { at: 0.016, amp: 1.6, decay: 0.2, lp0: 2300, lp1: 190, sweep: 0.14 });
    noise(a, sr, { at: 0.21, attack: 0.015, amp: 0.55, decay: 0.15, lp0: 1300, lp1: 230 });
    metal(a, sr, 0.05, 1850 * v, 0.15, 0.018); metal(a, sr, 0.095, 1450 * v, 0.14, 0.02);
  }), sr, 0.96, 1.6)],
  shotShotgun: [4, sr => finish(make(sr, 1.5, a => { // a short, fat bang that rolls away
    const v = 1 + rnd() * 0.05;
    noise(a, sr, { amp: 3, decay: 0.005, hp: 1200 }); noise(a, sr, { amp: 4.2, decay: 0.058 * v, lp0: 8200, lp1: 420, sweep: 0.035 });
    tone(a, sr, { amp: 2.8, f0: 135 * v, f1: 34, sweep: 0.034, decay: 0.15 }); noise(a, sr, { at: 0.02, amp: 1.7, decay: 0.24, lp0: 1700, lp1: 150, sweep: 0.16 });
    noise(a, sr, { at: 0.23, attack: 0.02, amp: 0.5, decay: 0.17, lp0: 1000, lp1: 200 });
  }), sr, 0.97, 1.9)],
  shotLightning: [4, sr => finish(make(sr, 0.95, a => { // a whip of a spark, a hoarse buzz of the current, a few late crackles
    const v = 1 + rnd() * 0.06, n = a.length; let h = 0, l = 0;
    noise(a, sr, { amp: 3.4, decay: 0.004, hp: 2600 }); noise(a, sr, { amp: 2.6, decay: 0.030 * v, lp0: 11000, lp1: 1400, sweep: 0.03 }); tone(a, sr, { amp: 1.7, f0: 190 * v, f1: 46, sweep: 0.03, decay: 0.10 });
    for (let i = 0; i < n; i++) { const t = i / sr, e = Math.min(1, t / 0.004) * Math.exp(-t / 0.13), ph = t * 118 * v % 1; if (i % 90 === 0) h = 0.35 + Math.random() * 0.65; const x = (ph < 0.16 ? 1 - ph / 0.08 : 0) + rnd() * 0.55 * (ph < 0.3 ? 1 : 0.15); l += (x - l) * 0.55; a[i] += (l + (x - l) * 0.9) * e * h * 1.6; }
    for (let i = 0; i < 16; i++) { const t = 0.03 + Math.random() ** 1.6 * 0.62; noise(a, sr, { at: t, amp: 1.5 * (1 - t), decay: 0.0016 + Math.random() * 0.003, hp: 1800 }); }
    noise(a, sr, { at: 0.02, amp: 0.8, decay: 0.26, lp0: 1500, lp1: 180, sweep: 0.18 });
  }), sr, 0.94, 1.5)],
  pump: [3, sr => finish(make(sr, 0.6, a => { // back, clack; forward, clack
    const v = 1 + rnd() * 0.04, slide = t => { noise(a, sr, { at: t, attack: 0.03, amp: 0.55, decay: 0.035, lp0: 3600, hp: 500 }); }, clack = (t, f, g) => { metal(a, sr, t, f * v, 0.34 * g, 0.022); tone(a, sr, { at: t, amp: 1.1 * g, f0: 300, f1: 120, sweep: 0.012, decay: 0.026 }); noise(a, sr, { at: t, amp: 1.7 * g, decay: 0.010, lp0: 5600, hp: 350 }); };
    slide(0.0); clack(0.105, 1050, 0.9); slide(0.20); clack(0.315, 820, 1.15); metal(a, sr, 0.335, 2300, 0.08, 0.02);
  }), sr, 0.9, 1.3)],
  shell: [3, sr => finish(make(sr, 0.3, a => { const v = 1 + rnd() * 0.06; noise(a, sr, { attack: 0.03, amp: 0.5, decay: 0.03, lp0: 3000, hp: 400 }); tone(a, sr, { at: 0.07, amp: 0.9, f0: 330 * v, f1: 170, decay: 0.018 }); metal(a, sr, 0.075, 1500 * v, 0.2, 0.014); noise(a, sr, { at: 0.07, amp: 1.2, decay: 0.007, lp0: 6000, hp: 500 }); metal(a, sr, 0.12, 2100 * v, 0.16, 0.01); }), sr, 0.8)],
  shotDrum: [5, sr => finish(make(sr, 0.45, a => { // short and dry, with the drum rattling along
    const v = 1 + rnd() * 0.08;
    noise(a, sr, { amp: 2.4, decay: 0.0028, hp: 2300 }); noise(a, sr, { amp: 2.8, decay: 0.015 * v, lp0: 8800, lp1: 1500, sweep: 0.012 });
    tone(a, sr, { amp: 1.1, f0: 285 * v, f1: 98, sweep: 0.012, decay: 0.032 }); noise(a, sr, { at: 0.004, amp: 0.6, decay: 0.045, lp0: 3000, lp1: 600, sweep: 0.04 });
    metal(a, sr, 0.022, 2700 * v, 0.2, 0.009);
    for (let i = 0; i < 5; i++) { const t = 0.028 + Math.random() * 0.075; metal(a, sr, t, 820 + Math.random() * 900, 0.13, 0.011); noise(a, sr, { at: t, amp: 0.3, decay: 0.004, lp0: 5200, hp: 900 }); }
  }), sr, 0.9, 1.4)],
  shotHeavy: [4, sr => finish(make(sr, 0.7, a => { // suppressed: a thick cough, then the working parts
    const v = 1 + rnd() * 0.05;
    noise(a, sr, { attack: 0.002, amp: 2.6, decay: 0.03 * v, lp0: 2600, lp1: 380, sweep: 0.03 }); noise(a, sr, { attack: 0.006, amp: 0.55, decay: 0.06, lp0: 5200, lp1: 1400, hp: 700 });
    tone(a, sr, { amp: 2.3, f0: 125 * v, f1: 44, sweep: 0.03, decay: 0.085, attack: 0.002 }); noise(a, sr, { at: 0.02, amp: 0.7, decay: 0.11, lp0: 900, lp1: 160, sweep: 0.08 });
    metal(a, sr, 0.034, 980 * v, 0.34, 0.02); noise(a, sr, { at: 0.034, amp: 0.7, decay: 0.007, lp0: 5500, hp: 500 }); metal(a, sr, 0.082, 760 * v, 0.36, 0.024); noise(a, sr, { at: 0.082, amp: 0.8, decay: 0.009, lp0: 4200, hp: 400 });
  }), sr, 0.92, 1.2)],
  shotMinigun: [5, sr => finish(make(sr, 0.3, a => { // one round out of many: short, so that the row stays a row
    const v = 1 + rnd() * 0.06;
    noise(a, sr, { amp: 2.2, decay: 0.0026, hp: 2100 }); noise(a, sr, { amp: 3, decay: 0.017 * v, lp0: 9200, lp1: 900, sweep: 0.014 });
    tone(a, sr, { amp: 1.7, f0: 215 * v, f1: 62, sweep: 0.015, decay: 0.046 }); noise(a, sr, { at: 0.006, amp: 0.75, decay: 0.06, lp0: 2200, lp1: 320, sweep: 0.05 }); metal(a, sr, 0.018, 1900 * v, 0.12, 0.01);
  }), sr, 0.92, 1.5)],
  spin: [1, sr => { // loop: the electric motor and the turning barrels; play speed follows the turning speed
    const n = sr * 1 | 0, a = new Float32Array(n); let l = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, w = 6.283185 * t; l += (rnd() - l) * 0.25; const beat = 0.7 + 0.3 * Math.sin(w * 53); a[i] = (0.5 * Math.sin(w * 424 + 0.5 * Math.sin(w * 53)) + 0.32 * Math.sin(w * 848) + 0.18 * Math.sin(w * 1272) + 0.35 * Math.sin(w * 106) + l * 0.5) * beat; }
    return a.map(v => v * 0.4);
  }],
  shotRpg: [2, sr => finish(make(sr, 1.6, a => { const v = 1 + rnd() * 0.05; // a thump, then the motor of the rocket leaving
    tone(a, sr, { amp: 2.2, f0: 120 * v, f1: 38, sweep: 0.04, decay: 0.13, attack: 0.001 }); noise(a, sr, { amp: 2.8, decay: 0.05, lp0: 6500, lp1: 500, sweep: 0.05 });
    noise(a, sr, { at: 0.03, attack: 0.05, amp: 1.7, decay: 0.32, lp0: 5200, lp1: 700, sweep: 0.5, hp: 180 }); noise(a, sr, { at: 0.05, attack: 0.08, amp: 0.7, decay: 0.24, lp0: 9000, hp: 2400 });
  }), sr, 0.96, 1.6)],
  explosion: [3, sr => finish(make(sr, 2.6, a => { const v = 1 + rnd() * 0.08;
    noise(a, sr, { amp: 3.4, decay: 0.012, hp: 900 }); noise(a, sr, { amp: 3.8, decay: 0.13 * v, lp0: 7500, lp1: 260, sweep: 0.09 }); tone(a, sr, { amp: 3, f0: 88 * v, f1: 25, sweep: 0.09, decay: 0.34, attack: 0.001 });
    noise(a, sr, { at: 0.05, attack: 0.05, amp: 1.5, decay: 0.55, lp0: 850, lp1: 90, sweep: 0.5 }); for (let i = 0; i < 26; i++) noise(a, sr, { at: 0.25 + Math.random() * 1.5, amp: 0.2 * Math.random(), decay: 0.01, lp0: 4200, hp: 700 }); // falling bits
  }), sr, 0.97, 2)],
  swing: [4, sr => finish(make(sr, 0.42, a => { const v = 1 + rnd() * 0.1; // air over two blades
    noise(a, sr, { at: 0.02, attack: 0.1 * v, amp: 1.5, decay: 0.05, lp0: 700, lp1: 3400, sweep: 0.09, hp: 260 }); noise(a, sr, { at: 0.05, attack: 0.08 * v, amp: 0.7, decay: 0.035, lp0: 6500, hp: 1700 });
  }), sr, 0.85)],
  swingHeavy: [3, sr => finish(make(sr, 0.8, a => {
    noise(a, sr, { attack: 0.12, amp: 0.4, decay: 0.06, lp0: 1400, hp: 250 }); // cloth while lifting
    noise(a, sr, { at: 0.2, attack: 0.17, amp: 1.9, decay: 0.06, lp0: 420, lp1: 2300, sweep: 0.12, hp: 130 }); noise(a, sr, { at: 0.26, attack: 0.12, amp: 0.7, decay: 0.045, lp0: 5200, hp: 1300 });
  }), sr, 0.9)],
  bladeHit: [4, sr => finish(make(sr, 0.5, a => { const v = 1 + rnd() * 0.08; // thud of the weight, short ring of the steel
    tone(a, sr, { amp: 1.8, f0: 150 * v, f1: 54, sweep: 0.025, decay: 0.075, attack: 0.001 }); noise(a, sr, { amp: 1.9, decay: 0.022, lp0: 3300, lp1: 600 }); noise(a, sr, { at: 0.012, amp: 0.8, decay: 0.03, lp0: 1500, hp: 200 });
    metal(a, sr, 0.004, 1240 * v, 0.24, 0.075);
  }), sr, 0.94, 1.3)],
  stab: [3, sr => finish(make(sr, 0.35, a => { // lunge: sleeve and a thin blade
    noise(a, sr, { attack: 0.06, amp: 0.9, decay: 0.035, lp0: 3000, hp: 420 }); noise(a, sr, { at: 0.05, attack: 0.035, amp: 0.7, decay: 0.03, lp0: 9000, hp: 2600 }); metal(a, sr, 0.03, 2850, 0.07, 0.05);
  }), sr, 0.8)],
  stabHit: [3, sr => finish(make(sr, 0.35, a => { const v = 1 + rnd() * 0.08;
    tone(a, sr, { amp: 1.3, f0: 190 * v, f1: 72, sweep: 0.018, decay: 0.045, attack: 0.001 }); noise(a, sr, { amp: 1.5, decay: 0.014, lp0: 4200, lp1: 900 }); metal(a, sr, 0.003, 2350 * v, 0.16, 0.04);
  }), sr, 0.9, 1.2)],
  groan: [5, sr => { const d = between(1.3, 2.1), f = between(62, 105); return finish(make(sr, d, a => {
    const o = [[440, 980, 2300], [320, 760, 2100], [560, 1050, 2450]], p = o[Math.random() * 3 | 0], q = o[Math.random() * 3 | 0], w = between(2, 5), k = between(-0.25, 0.2);
    voice(a, sr, { dur: d, f0: u => f * (1 + k * u + 0.07 * Math.sin(u * w * 6.28)), F: mix(p, q), breath: 0.35, growl: 0.55, env: u => swell(0.2, 0.45)(u) * (0.8 + 0.2 * Math.sin(u * w * 9)) });
  }), sr, 0.85, 1.5); }],
  attack: [4, sr => { const d = between(0.5, 0.75), f = between(110, 165); return finish(make(sr, d, a => {
    voice(a, sr, { dur: d, f0: u => f * (1.25 - 0.55 * u), F: mix([700, 1250, 2600], [430, 950, 2300]), breath: 0.7, growl: 0.75, env: swell(0.07, 0.6) });
    noise(a, sr, { attack: 0.03, amp: 0.05, decay: 0.09, lp0: 5000, hp: 900 });
  }), sr, 0.9, 2.2); }],
  scream: [3, sr => { const d = between(1.2, 1.6), f = between(430, 560); return finish(make(sr, d, a => {
    const e = swell(0.06, 0.4), g = u => f * (0.7 + 0.75 * Math.min(1, u * 5) - 0.35 * u + 0.03 * Math.sin(u * 60));
    voice(a, sr, { dur: d, f0: g, F: mix([900, 1650, 2900], [760, 1350, 2700]), breath: 0.55, growl: 0.35, env: e });
    voice(a, sr, { dur: d, f0: u => g(u) * 0.253, F: mix([800, 1500, 2700], [600, 1200, 2500]), amp: 0.6, breath: 0.5, growl: 0.8, env: e });
  }), sr, 0.9, 1.9); }],
  help: [3, sr => { const f = between(185, 250); return finish(make(sr, 1.15, a => { // a wordless call for attention that slides just off pitch
    voice(a, sr, { dur: 0.34, f0: u => f * (1 + 0.28 * Math.sin(u * 2.6)), F: mix([560, 1800, 2550], [480, 1500, 2500]), breath: 0.12, growl: 0.05, env: swell(0.12, 0.25) });
    voice(a, sr, { at: 0.4, dur: 0.72, f0: u => f * (1.32 - 0.42 * u - 0.05 * Math.sin(u * 38) * u), F: mix([610, 1750, 2600], [400, 900, 2350]), breath: 0.2, growl: 0.12, env: swell(0.08, 0.55) });
  }), sr, 0.8, 1.1); }],
  doorOpen: [2, sr => finish(make(sr, 1.3, a => {
    metal(a, sr, 0, 520 * (1 + rnd() * 0.06), 0.45, 0.05); noise(a, sr, { amp: 1, decay: 0.012, lp0: 3500 });
    noise(a, sr, { at: 0.08, attack: 0.15, amp: 1.6, decay: 0.28, lp0: 950, lp1: 420, hp: 110 });
    for (let i = 0; i < 13; i++) { const t = 0.12 + i * 0.07 + rnd() * 0.01; tone(a, sr, { at: t, amp: 0.16, f0: 150 + rnd() * 30, decay: 0.02 }); noise(a, sr, { at: t, amp: 0.25, decay: 0.006, lp0: 3000, hp: 400 }); }
  }), sr, 0.85)],
  doorClose: [2, sr => finish(make(sr, 1.2, a => {
    noise(a, sr, { attack: 0.12, amp: 1.2, decay: 0.16, lp0: 900, lp1: 500, hp: 110 });
    tone(a, sr, { at: 0.42, amp: 1.7, f0: 120, f1: 55, sweep: 0.04, decay: 0.12 }); noise(a, sr, { at: 0.42, amp: 1.8, decay: 0.03, lp0: 3800, lp1: 700 }); metal(a, sr, 0.42, 330, 0.5, 0.11); metal(a, sr, 0.62, 1250, 0.3, 0.02);
  }), sr, 0.9)],
  doorHit: [4, sr => finish(make(sr, 0.8, a => {
    const v = 1 + rnd() * 0.12; tone(a, sr, { amp: 1.7, f0: 125 * v, f1: 62, sweep: 0.03, decay: 0.12, attack: 0.002 }); metal(a, sr, 0, 210 * v, 0.55, 0.12); noise(a, sr, { amp: 1.3, decay: 0.022, lp0: 2400 });
    for (let i = 0; i < 6; i++) metal(a, sr, 0.05 + Math.random() * 0.2, 900 + Math.random() * 700, 0.05, 0.012);
  }), sr, 0.9, 1.3)],
  doorBreak: [1, sr => finish(make(sr, 2, a => {
    tone(a, sr, { amp: 2.4, f0: 95, f1: 36, sweep: 0.06, decay: 0.25 }); noise(a, sr, { amp: 2.6, decay: 0.11, lp0: 5000, lp1: 500, sweep: 0.08 }); metal(a, sr, 0, 175, 0.8, 0.28); metal(a, sr, 0.31, 260, 0.7, 0.22);
    noise(a, sr, { at: 0.31, amp: 1.6, decay: 0.05, lp0: 3200 }); for (let i = 0; i < 26; i++) metal(a, sr, 0.1 + Math.random() ** 1.5 * 1.2, 500 + Math.random() * 1700, 0.09, 0.025);
  }), sr, 0.94, 1.4)],
  life: [1, sr => finish(make(sr, 1.4, a => { [[0, 262], [0.12, 330], [0.24, 392], [0.36, 523]].forEach(([t, f]) => { tone(a, sr, { at: t, amp: 0.7, f0: f, decay: 0.24, attack: 0.012 }); tone(a, sr, { at: t, amp: 0.2, f0: f * 2.003, decay: 0.12, attack: 0.012 }); }); }), sr, 0.8)],
  ammo: [2, sr => finish(make(sr, 0.5, a => { noise(a, sr, { attack: 0.01, amp: 0.8, decay: 0.03, lp0: 3000, hp: 300 }); for (let i = 0; i < 9; i++) metal(a, sr, 0.04 + Math.random() * 0.22, 2600 + Math.random() * 1500, 0.18, 0.014); tone(a, sr, { at: 0.02, amp: 0.7, f0: 180, f1: 110, decay: 0.03 }); }), sr)],
  gunUp: [1, sr => finish(make(sr, 0.6, a => { metal(a, sr, 0.02, 1100, 0.4, 0.02); noise(a, sr, { at: 0.02, amp: 1, decay: 0.014, lp0: 5000, hp: 300 }); metal(a, sr, 0.25, 1500, 0.5, 0.022); noise(a, sr, { at: 0.24, attack: 0.02, amp: 0.7, decay: 0.03, hp: 900 }); tone(a, sr, { at: 0.25, amp: 0.8, f0: 230, f1: 120, decay: 0.03 }); }), sr)],
  swap: [2, sr => finish(make(sr, 0.45, a => { noise(a, sr, { attack: 0.07, amp: 0.8, decay: 0.06, lp0: 3200, hp: 350 }); noise(a, sr, { at: 0.24, attack: 0.02, amp: 0.7, decay: 0.03, lp0: 4200, hp: 500 }); metal(a, sr, 0.27, 1700 + rnd() * 150, 0.22, 0.014); }), sr)],
  heart: [1, sr => finish(make(sr, 0.5, a => { tone(a, sr, { amp: 1, f0: 68, f1: 42, decay: 0.05, attack: 0.012 }); tone(a, sr, { at: 0.2, amp: 0.7, f0: 60, f1: 40, decay: 0.05, attack: 0.012 }); }), sr, 0.9)],
  shot: [4, sr => finish(make(sr, 0.85, a => {
    const v = 1 + rnd() * 0.05;
    noise(a, sr, { amp: 2.6, decay: 0.0035, hp: 1800 });                               // supersonic crack
    noise(a, sr, { amp: 3.4, decay: 0.034 * v, lp0: 9000, lp1: 700, sweep: 0.02 });     // muzzle blast
    tone(a, sr, { amp: 1.5, f0: 190 * v, f1: 52, sweep: 0.022, decay: 0.075 });         // chest thump
    noise(a, sr, { at: 0.004, amp: 1.5, decay: 0.12, lp0: 2600, lp1: 300, sweep: 0.08 });// tail
    metal(a, sr, 0.03, 2350 * v, 0.13, 0.012); metal(a, sr, 0.058, 1750 * v, 0.16, 0.016); // bolt
  }), sr, 0.95, 1.5)],
  enemy: [3, sr => finish(make(sr, 1.1, a => {
    const v = 1 + rnd() * 0.08;
    noise(a, sr, { amp: 1.7, decay: 0.005, hp: 900 });
    noise(a, sr, { amp: 3, decay: 0.045, lp0: 5200, lp1: 500, sweep: 0.03 });
    tone(a, sr, { amp: 1.2, f0: 150 * v, f1: 60, sweep: 0.03, decay: 0.09 });
    noise(a, sr, { at: 0.02, amp: 1.7, decay: 0.2, lp0: 1500, lp1: 220, sweep: 0.13 });
    noise(a, sr, { at: 0.19 + Math.random() * 0.05, attack: 0.01, amp: 0.8, decay: 0.12, lp0: 1100, lp1: 250 }); // slap off the buildings
  }), sr, 0.92, 1.3)],
  whizz: [3, sr => finish(make(sr, 0.3, a => {
    noise(a, sr, { at: 0.05, amp: 1.6, decay: 0.003, hp: 2500 });
    noise(a, sr, { attack: 0.05, amp: 1.4, decay: 0.05, lp0: 7000, lp1: 1500, sweep: 0.08, hp: 900 });
  }), sr)],
  reload: [1, sr => finish(make(sr, 2.1, a => {
    const click = (t, f, g) => { metal(a, sr, t, f, g, 0.018); noise(a, sr, { at: t, amp: g * 1.6, decay: 0.008, hp: 700, lp0: 7000 }); tone(a, sr, { at: t, amp: g, f0: 260, f1: 140, decay: 0.02 }); };
    click(0.18, 1500, 0.5); noise(a, sr, { at: 0.22, attack: 0.05, amp: 0.45, decay: 0.05, lp0: 3500, hp: 600 });
    noise(a, sr, { at: 0.75, attack: 0.09, amp: 0.25, decay: 0.07, lp0: 1800, hp: 200 });
    noise(a, sr, { at: 1.02, attack: 0.04, amp: 0.4, decay: 0.04, lp0: 3500, hp: 600 }); click(1.14, 1150, 0.9);
    click(1.56, 1900, 0.55); noise(a, sr, { at: 1.58, attack: 0.03, amp: 0.4, decay: 0.03, hp: 1000 }); click(1.72, 1400, 1);
  }), sr)],
  dry: [1, sr => finish(make(sr, 0.12, a => { metal(a, sr, 0, 2100, 0.6, 0.01); noise(a, sr, { amp: 0.8, decay: 0.004, hp: 1200 }); }), sr)],
  dirt: [3, sr => finish(make(sr, 0.35, a => {
    tone(a, sr, { amp: 0.9, f0: 170, f1: 70, sweep: 0.015, decay: 0.03 }); noise(a, sr, { amp: 1.8, decay: 0.03, lp0: 3000, lp1: 500 });
    for (let i = 0; i < 9; i++) noise(a, sr, { at: 0.05 + Math.random() * 0.2, amp: 0.25, decay: 0.006, lp0: 4500, hp: 700 });
  }), sr)],
  concrete: [3, sr => finish(make(sr, 0.45, a => {
    noise(a, sr, { amp: 2, decay: 0.006, hp: 1200 }); noise(a, sr, { amp: 1.5, decay: 0.035, lp0: 6500, lp1: 1200 });
    tone(a, sr, { amp: 0.6, f0: 420, f1: 190, sweep: 0.01, decay: 0.025 });
    for (let i = 0; i < 14; i++) noise(a, sr, { at: 0.05 + Math.random() ** 1.5 * 0.35, amp: 0.35 * Math.random(), decay: 0.004, hp: 1800 });
  }), sr)],
  metal: [3, sr => finish(make(sr, 0.75, a => {
    noise(a, sr, { amp: 1.4, decay: 0.004, hp: 1000 }); metal(a, sr, 0, 620 + Math.random() * 500, 0.6, 0.11 + Math.random() * 0.06);
    tone(a, sr, { amp: 0.6, f0: 240, f1: 150, decay: 0.05 });
  }), sr)],
  wood: [3, sr => finish(make(sr, 0.3, a => {
    tone(a, sr, { amp: 1, f0: 480 + rnd() * 60, f1: 260, sweep: 0.01, decay: 0.028 }); tone(a, sr, { amp: 0.5, f0: 910, decay: 0.014 });
    noise(a, sr, { amp: 1.4, decay: 0.012, lp0: 5000, hp: 400 });
  }), sr)],
  // ---- traps
  trapSet: [2, sr => finish(make(sr, 0.5, a => { noise(a, sr, { amp: 1.2, decay: 0.02, lp0: 1800 }); metal(a, sr, 0.01, 410, 0.4, 0.05); metal(a, sr, 0.17, 880, 0.5, 0.03); noise(a, sr, { at: 0.17, amp: 0.8, decay: 0.006, lp0: 6000, hp: 500 }); }), sr)],
  trapSnap: [3, sr => finish(make(sr, 0.9, a => { // the spring lets go, steel on steel, something breaks
    noise(a, sr, { amp: 3, decay: 0.004, hp: 1200 }); metal(a, sr, 0.004, 720 + rnd() * 60, 1.3, 0.13); metal(a, sr, 0.012, 1490 + rnd() * 90, 0.8, 0.08); tone(a, sr, { amp: 1.8, f0: 210, f1: 70, sweep: 0.02, decay: 0.05 });
    for (let i = 0; i < 9; i++) noise(a, sr, { at: 0.012 + Math.random() * 0.05, amp: 1.3 * Math.random(), decay: 0.004, lp0: 3500, hp: 500 }); metal(a, sr, 0.11, 640, 0.3, 0.09); }), sr, 0.95, 1.5)],
  trapSpike: [3, sr => finish(make(sr, 0.5, a => { noise(a, sr, { amp: 1.6, decay: 0.01, lp0: 5000, hp: 900 }); metal(a, sr, 0, 1250 + rnd() * 120, 0.5, 0.06); noise(a, sr, { at: 0.012, amp: 2, decay: 0.035, lp0: 1100, lp1: 250 }); tone(a, sr, { at: 0.01, amp: 1, f0: 150, f1: 60, decay: 0.04 }); }), sr, 0.9, 1.3)],
  // ---- Ted
  bark: [4, sr => finish(make(sr, 0.42, a => { const v = 1 + rnd() * 0.1; woof(a, sr, 0, 0.2, v, 1); }), sr, 0.95, 2)],
  barkTwo: [3, sr => finish(make(sr, 0.85, a => { const v = 1 + rnd() * 0.08; woof(a, sr, 0, 0.17, v, 0.8); woof(a, sr, 0.3 + rnd() * 0.03, 0.22, v * 1.05, 1); }), sr, 0.95, 2)],
  snap: [3, sr => finish(make(sr, 0.42, (a, n) => { let p = 0, l = 0; for (let i = 0; i < n; i++) { const t = i / sr, e = Math.min(1, t / 0.03) * Math.exp(-Math.max(0, t - 0.2) / 0.05); p += (170 + 60 * Math.sin(t * 9)) / sr; const x = ((p % 1) - 0.5 + 0.6 * rnd()) * (0.6 + 0.4 * Math.sin(t * 6.283 * 31)); l += (x - l) * 0.35; a[i] = l * e; } noise(a, sr, { at: 0.12, amp: 1.1, decay: 0.006, lp0: 5000, hp: 700 }); }), sr, 0.85, 1.5)],
  whine: [3, sr => finish(make(sr, 0.5, (a, n) => { let p = 0; const v = 1 + rnd() * 0.12; for (let i = 0; i < n; i++) { const t = i / sr, u = i / n, f = v * (820 + 420 * Math.sin(Math.PI * u) + 30 * Math.sin(t * 60) + 18 * Math.sin(t * 97)); p += f / sr; a[i] = (Math.sin(p * 6.283) + 0.3 * Math.sin(p * 12.566) + 0.15 * Math.sin(p * 18.85) + 0.25 * rnd()) * Math.sin(Math.PI * u) ** 1.4; } }), sr, 0.6)],
  // ---- the silent one
  breath: [4, sr => finish(make(sr, 1.7, (a, n) => { // in, a wet click, and out again with a voice that is hardly there
    let l = 0, h = 0, p = 0; const v = 1 + rnd() * 0.12; for (let i = 0; i < n; i++) { const t = i / sr, x = t < 0.62 ? Math.sin(Math.PI * t / 0.62) ** 1.5 * 0.55 : t > 0.74 ? Math.sin(Math.PI * Math.min(1, (t - 0.74) / 0.9)) ** 0.8 : 0, f = (t < 0.7 ? 0.30 : 0.17) * v; l += (rnd() - l) * f; h += (l - h) * 0.05; p += (62 + 9 * Math.sin(t * 31)) / sr; a[i] = (l - h) * x * (1 + (t > 0.74 ? 1.2 * (p % 1 < 0.2 ? 1 : 0) : 0)); }
    for (let i = 0; i < 6; i++) noise(a, sr, { at: 0.62 + Math.random() * 0.13, amp: 0.5 * Math.random(), decay: 0.0025, lp0: 4000, hp: 700 }); }), sr, 0.8)],
  hiss: [3, sr => finish(make(sr, 0.7, (a, n) => { let l = 0, h = 0, p = 0; for (let i = 0; i < n; i++) { const u = i / n, e = Math.min(1, u / 0.08) * (1 - u) ** 1.4; l += (rnd() - l) * (0.55 - 0.3 * u); h += (l - h) * 0.12; p += (150 + 90 * u + 40 * rnd()) / sr; a[i] = ((l - h) * 1.1 + ((p % 1) - 0.5) * 0.5) * e; } }), sr, 0.9, 1.8)],
  shriek: [2, sr => finish(make(sr, 1.9, a => scream(a, sr, 0, 1.75, 1)), sr, 0.95, 2.2)],
  scare: [1, sr => finish(make(sr, 2.6, (a, n) => { // everything at once: a blow in the stomach, strings that slide apart, and the scream in your face
    tone(a, sr, { amp: 3.2, f0: 74, f1: 27, sweep: 0.12, decay: 0.42, attack: 0.001 }); noise(a, sr, { amp: 3, decay: 0.03, lp0: 9000, lp1: 700 }); noise(a, sr, { at: 0.01, attack: 0.01, amp: 1.4, decay: 0.35, lp0: 1200, lp1: 120 });
    const F = [1244, 1318, 1397, 1480, 1865, 1976, 2093, 2637], P = F.map(() => Math.random()); for (let i = 0; i < n; i++) { const t = i / sr, e = Math.min(1, t / 0.006) * (t < 0.85 ? 1 : Math.exp(-(t - 0.85) / 0.35)); let v = 0; for (let k = 0; k < F.length; k++) { P[k] += F[k] * (1 + (k - 3.5) * 0.045 * t + 0.012 * Math.sin(t * (37 + k * 5))) / sr; v += (P[k] % 1) - 0.5; } a[i] += v * 0.42 * e; }
    scream(a, sr, 0.03, 1.35, 1.9); scream(a, sr, 0.05, 1.1, 1.3, 1.52); }), sr, 0.99, 2.4)],
  stepDirt: [4, sr => finish(make(sr, 0.26, a => {
    tone(a, sr, { amp: 0.5, f0: 110, f1: 60, decay: 0.03, attack: 0.004 });
    for (let i = 0; i < 16; i++) noise(a, sr, { at: Math.random() ** 1.6 * 0.13, attack: 0.002, amp: 0.4 + Math.random() * 0.5, decay: 0.009, lp0: 3800, hp: 500 });
  }), sr)],
  stepHard: [4, sr => finish(make(sr, 0.2, a => {
    tone(a, sr, { amp: 0.7, f0: 170 + rnd() * 20, f1: 80, sweep: 0.012, decay: 0.025, attack: 0.002 });
    noise(a, sr, { amp: 0.9, decay: 0.012, lp0: 2800, hp: 200 }); noise(a, sr, { at: 0.05, attack: 0.01, amp: 0.5, decay: 0.018, lp0: 4200, hp: 900 });
  }), sr)],
  stepMetal: [3, sr => finish(make(sr, 0.4, a => {
    metal(a, sr, 0, 310 + rnd() * 30, 0.4, 0.05); tone(a, sr, { amp: 0.8, f0: 130, f1: 80, decay: 0.05 }); noise(a, sr, { amp: 0.7, decay: 0.01, lp0: 4000 });
  }), sr)],
  // engines: loops of whole cycles, one low and calm, one under load; the play speed follows the revs
  single: [1, sr => engine(sr, 40, 1, [1], 0.05, 125, 1.7, 0.3)], singleLoad: [1, sr => engine(sr, 40, 1, [1], 0.05, 185, 3, 0.65)], // the moped
  v8: [1, sr => engine(sr, 20, 8, [1, 0.72, 0.95, 0.6, 1.06, 0.8, 0.88, 0.66], 0.05, 82, 0.9)], v8Load: [1, sr => engine(sr, 20, 8, [1, 0.75, 1, 0.68, 1.05, 0.85, 0.94, 0.7], 0.05, 130, 3.2, 0.5)],
  four: [1, sr => engine(sr, 20, 4, [1, 0.8, 0.94, 0.86], 0.09, 105, 1.1, 0.22)], fourLoad: [1, sr => engine(sr, 20, 4, [1, 0.84, 0.97, 0.88], 0.08, 160, 2.6, 0.6)],
  hit: [2, sr => finish(make(sr, 0.12, a => { tone(a, sr, { amp: 1, f0: 900, f1: 520, sweep: 0.01, decay: 0.016 }); noise(a, sr, { amp: 1.2, decay: 0.006, lp0: 6000, hp: 800 }); }), sr)],
  head: [1, sr => finish(make(sr, 0.3, a => { metal(a, sr, 0, 1650, 0.8, 0.045); noise(a, sr, { amp: 1.2, decay: 0.005, hp: 1500 }); }), sr)],
  kill: [1, sr => finish(make(sr, 0.4, a => { tone(a, sr, { amp: 1, f0: 330, f1: 250, decay: 0.05 }); tone(a, sr, { at: 0.075, amp: 1, f0: 180, f1: 120, decay: 0.07 }); noise(a, sr, { amp: 0.8, decay: 0.01, lp0: 4000 }); }), sr)],
  hurt: [2, sr => finish(make(sr, 0.45, a => { tone(a, sr, { amp: 1.4, f0: 130, f1: 48, sweep: 0.03, decay: 0.08 }); noise(a, sr, { amp: 1.5, decay: 0.03, lp0: 1500, lp1: 300 }); }), sr, 0.9, 1.3)],
  heal: [1, sr => finish(make(sr, 0.8, a => {
    noise(a, sr, { attack: 0.05, amp: 0.9, decay: 0.05, lp0: 5200, hp: 900 }); metal(a, sr, 0.2, 1300, 0.25, 0.02);
    noise(a, sr, { at: 0.26, attack: 0.08, amp: 0.7, decay: 0.09, lp0: 3500, hp: 600 });
  }), sr)],
  wave: [1, sr => finish(make(sr, 3, (a, n) => { // distant siren-like horn
    let p = 0, q = 0, l = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, f = 98 * (1 - 0.12 * Math.exp(-t * 5)); p += f / sr; q += f * 1.503 / sr;
      const v = (p % 1 - 0.5) + 0.6 * (q % 1 - 0.5), e = Math.min(1, t / 0.25) * Math.min(1, Math.max(0, (2.7 - t) / 1.3));
      l += (v - l) * (0.03 + 0.07 * e); a[i] = l * e;
    }
  }), sr, 0.8)],
  over: [1, sr => finish(make(sr, 3.2, a => {
    tone(a, sr, { amp: 1, f0: 110, f1: 41, sweep: 0.7, decay: 0.8, attack: 0.02, shape: 2 }); noise(a, sr, { amp: 1.6, decay: 0.5, attack: 0.01, lp0: 700, lp1: 90 });
  }), sr, 0.85)],
  bossRoar: [1, sr => { const f = 62; return finish(make(sr, 2.1, (a, n) => {
    let p = 0, q = 0, l = 0, r = 0; for (let i = 0; i < n; i++) { const t = i / sr, e = Math.min(1, t / 0.16) * Math.pow(Math.max(0, 1 - t / 2.1), 0.7), g = f * (1 + 0.5 * Math.sin(Math.min(1, t / 0.7) * 3.1)) * (1 + 0.05 * rnd()); p += g / sr; q += g * 1.49 / sr;
      const v = ((p % 1) - 0.5) * 1.3 + ((q % 1) - 0.5) * 0.8 + rnd() * 0.55 * (0.6 + 0.4 * Math.sin(t * 160)); l += (v - l) * (0.05 + 0.16 * e); r += (l - r) * 0.012; a[i] = (l - r) * e; } }), sr, 0.95, 2.2); }],
  slam: [1, sr => finish(make(sr, 1.5, a => {
    tone(a, sr, { amp: 2.4, f0: 92, f1: 30, sweep: 0.06, decay: 0.24, attack: 0.002 }); noise(a, sr, { amp: 2.2, decay: 0.09, lp0: 2200, lp1: 260, sweep: 0.08 });
    noise(a, sr, { at: 0.06, attack: 0.05, amp: 0.9, decay: 0.4, lp0: 700, lp1: 120 }); for (let i = 0; i < 22; i++) noise(a, sr, { at: 0.1 + Math.random() * 0.7, amp: 0.28 * Math.random(), decay: 0.012, lp0: 3200, hp: 500 });
  }), sr, 0.96, 1.6)],
  rock: [1, sr => finish(make(sr, 0.9, a => { noise(a, sr, { amp: 2.2, decay: 0.05, lp0: 4200, lp1: 400 }); tone(a, sr, { amp: 1.7, f0: 130, f1: 48, decay: 0.1 }); for (let i = 0; i < 20; i++) noise(a, sr, { at: 0.05 + Math.random() ** 1.5 * 0.7, amp: 0.5 * Math.random(), decay: 0.008, lp0: 6000, hp: 900 }); }), sr, 0.95, 1.3)],
  party: [1, sr => finish(make(sr, 1.6, a => { [[0, 523], [0.13, 659], [0.26, 784], [0.42, 1047]].forEach(([at, f], i) => { for (const [k, g] of [[1, 0.5], [2, 0.22], [3, 0.12]]) tone(a, sr, { at, amp: g, f0: f * k, f1: f * k, decay: i === 3 ? 0.4 : 0.12, attack: 0.01 }); }); for (let i = 0; i < 26; i++) noise(a, sr, { at: 0.42 + Math.random() * 0.5, amp: 0.25 * Math.random(), decay: 0.01, lp0: 7000, hp: 1500 }); }), sr, 0.8, 1.2)],
  bell: [1, sr => finish(make(sr, 2.6, (a) => { // one tooth of a music box that has seen better days
    tone(a, sr, { amp: 0.9, f0: 523, decay: 0.55 }); tone(a, sr, { amp: 0.5, f0: 527.5, decay: 0.5 }); tone(a, sr, { amp: 0.32, f0: 1572, decay: 0.22 }); tone(a, sr, { amp: 0.2, f0: 2840, decay: 0.09 }); tone(a, sr, { amp: 0.1, f0: 5200, decay: 0.03 });
  }), sr, 0.8)],
  plane: [1, sr => finish(make(sr, 11, (a, n) => { // four propellers coming over
    let p = 0, q = 0, l = 0, w = 0; for (let i = 0; i < n; i++) { const t = i / sr, x = (t - 5) / 2.6, e = Math.exp(-x * x * 0.55), f = 74 - 7 * Math.tanh((t - 5) * 0.8); p += f / sr; q += (f * 1.017) / sr; const v = ((p % 1) - 0.5) + ((q % 1) - 0.5) + ((p * 2.01) % 1 - 0.5) * 0.5; w += (rnd() - w) * 0.09; l += (v * 0.6 + w * 1.5 - l) * (0.03 + 0.1 * e); a[i] = l * e; } }), sr, 0.85)],
  outdoor: [1, sr => { // loops: the end is cross-faded into the start
    const n = sr * 9 | 0, x = sr * 1.5 | 0, src = new Float32Array(n + x); let l = 0, m = 0, r = 0;
    for (let i = 0; i < n + x; i++) {
      const t = i / sr, g = 0.55 + 0.25 * Math.sin(t * 0.9) + 0.2 * Math.sin(t * 2.3 + 1), w = rnd();
      l += (w - l) * (0.02 + 0.035 * g); m += (l - m) * 0.08; r += (w - r) * 0.004; src[i] = m * g + r * 2.2;
    }
    const a = src.slice(0, n);
    for (let i = 0; i < x; i++) { const k = i / x; a[i] = src[i] * Math.sqrt(k) + src[n + i] * Math.sqrt(1 - k); }
    let p = 0; for (const v of a) p = Math.max(p, Math.abs(v));
    return a.map(v => v * 0.8 / p);
  }],
  rumble: [1, sr => finish(make(sr, 7.6, (a, n) => { // a ceiling that gives way: groaning beams, trickling plaster, then everything at 6 s
    let w = 0, p = 0; for (let i = 0; i < n; i++) { const t = i / sr, e = t < 6 ? 0.1 + 0.5 * (t / 6) ** 2 : Math.max(0, 1 - (t - 6) / 1.4); w += (rnd() - w) * 0.012; p += (46 + 9 * Math.sin(t * 1.7) + 5 * Math.sin(t * 4.1)) / sr; a[i] += (w * 5 + ((p % 1) - 0.5) * 0.25 * (0.4 + 0.6 * Math.sin(t * 2.3) ** 2)) * e; }
    for (let i = 0; i < 60; i++) noise(a, sr, { at: 5.9 * Math.sqrt(Math.random()), amp: 0.16 * Math.random(), decay: 0.01, lp0: 5000, hp: 900 });
    noise(a, sr, { at: 6, amp: 1.6, decay: 0.3, lp0: 3600, lp1: 220, sweep: 0.2 }); tone(a, sr, { at: 6, amp: 1.2, f0: 80, f1: 32, decay: 0.3 }); for (let i = 0; i < 40; i++) noise(a, sr, { at: 6.2 + Math.random() * 0.9, amp: 0.4 * Math.random(), decay: 0.014, lp0: 5200, hp: 600 }); }), sr, 0.92, 1.4)],
  wind: [1, sr => { // the building: old ventilation and buzzing tubes. Loops: the end is cross-faded into the start
    const n = sr * 9 | 0, x = sr * 1.5 | 0, src = new Float32Array(n + x); let l = 0, m = 0, r = 0;
    for (let i = 0; i < n + x; i++) {
      const t = i / sr, g = 0.55 + 0.25 * Math.sin(t * 0.9) + 0.2 * Math.sin(t * 2.3 + 1), w = rnd();
      l += (w - l) * (0.02 + 0.035 * g); m += (l - m) * 0.08; r += (w - r) * 0.004; const u = Math.sin(t * 628.3) * 0.5 + Math.sin(t * 1256.6 + 1) * 0.35 + Math.sin(t * 1885) * 0.12; src[i] = m * g * 0.55 + r * 1.6 + u * 0.03 * (0.8 + 0.2 * Math.sin(t * 7));
    }
    const a = src.slice(0, n);
    for (let i = 0; i < x; i++) { const k = i / x; a[i] = src[i] * Math.sqrt(k) + src[n + i] * Math.sqrt(1 - k); }
    let p = 0; for (const v of a) p = Math.max(p, Math.abs(v));
    return a.map(v => v * 0.8 / p);
  }]
};

const HALF = new Set(['shriek', 'hiss', 'breath', 'groan', 'attack', 'scream', 'help', 'wave', 'over', 'wind', 'outdoor', 'plane', 'rumble', 'bossRoar']); // little above 10 kHz: half the rate halves the start-up work
const SHOT = { rifle: 'shot', bayonet: 'shotBayonet', drum: 'shotDrum', heavy: 'shotHeavy', minigun: 'shotMinigun', rpg: 'shotRpg', shotgun: 'shotShotgun', lightning: 'shotLightning', turret: 'shotHeavy', launcher: 'shotRpg' }, SHOT_GAIN = { turret: 0.62, launcher: 0.9, rifle: 0.8, bayonet: 0.9, drum: 0.62, heavy: 0.66, minigun: 0.6, rpg: 0.95, shotgun: 0.95, lightning: 0.8 };
const SWING = { light: 'swing', heavy: 'swingHeavy', stab: 'stab' };
const DOOR = { open: 'doorOpen', close: 'doorClose', hit: 'doorHit', break: 'doorBreak' };
const PICKUP = { medkit: 'heal', life: 'life', ammo: 'ammo', weapon: 'gunUp' };
// gap = shortest time between two sounds of a kind, so that a crowd stays readable
const ZOMBIE = {
  groan: { buf: 'groan', gain: 0.75, ref: 7, send: 0.2, pri: 0, gap: 0.35, lo: 0.82, span: 0.4 },
  attack: { buf: 'attack', gain: 0.9, ref: 7, send: 0.15, pri: 1, gap: 0.12, lo: 0.85, span: 0.35 },
  scream: { buf: 'scream', gain: 0.95, ref: 16, send: 0.45, pri: 2, gap: 0.5, lo: 0.92, span: 0.16 },
  aim: { buf: 'attack', gain: 0.95, ref: 14, send: 0.25, pri: 1, gap: 0.2, lo: 0.62, span: 0.1 }, // low growl, together with the click of the gun
  help: { buf: 'help', gain: 0.8, ref: 15, send: 0.4, pri: 1, gap: 1, lo: 0.94, span: 0.12 },
  shriek: { buf: 'shriek', gain: 1, ref: 26, send: 0.55, pri: 2, gap: 0.5, lo: 0.92, span: 0.14 },
  hiss: { buf: 'hiss', gain: 0.95, ref: 7, send: 0.15, pri: 1, gap: 0.2, lo: 0.85, span: 0.3 },
  bossRoar: { buf: 'bossRoar', gain: 1, ref: 30, send: 0.5, pri: 2, gap: 0.6, lo: 0.95, span: 0.1 },
  bossHurt: { buf: 'bossRoar', gain: 0.9, ref: 26, send: 0.4, pri: 2, gap: 0.6, lo: 0.72, span: 0.06 },
  bossSwing: { buf: 'attack', gain: 1, ref: 18, send: 0.25, pri: 2, gap: 0.25, lo: 0.46, span: 0.08 },
  bossGroan: { buf: 'groan', gain: 0.9, ref: 16, send: 0.25, pri: 1, gap: 0.8, lo: 0.5, span: 0.08 },
  step: { buf: 'stepDirt', gain: 0.32, ref: 5, send: 0.04, pri: 0, gap: 0.06, lo: 0.75, span: 0.25 }
};

const WALTZ = [0, null, 7, null, 7, null, 3, null, 7, null, 7, null, 5, null, 8, 7, 5, null, 3, null, null, null, null, null, 2, null, 5, null, 5, null, -1, null, 5, null, 5, null, 3, null, 2, 0, -1, null, 0, null, null, null, 12, null, 11, null, 8, null, 7, 5, 3, null, 2, null, -1, null, 0, null, null, null, null, null], waltz = { t: 2, i: 0 };
export function createAudio({ context } = {}) {
  let ctx = null, master, dry, wet, windGain, buffers = null, muted = false, camera = null, wantWind = false, windSrc = null, hushed = 0, spinSrc = null, spinGain = null, real = false, foot = 1;
  const engines = new Map(), lastTake = {};
  const voices = [], lastAt = {};

  function build() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!context && !AC) return false;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older iOS */ }
    ctx = context || new AC({ latencyHint: 'interactive' });
    const sr = ctx.sampleRate;
    master = ctx.createGain(); master.gain.value = muted ? 0 : 1;
    const comp = ctx.createDynamicsCompressor(), lim = ctx.createDynamicsCompressor(), trim = ctx.createGain();
    comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 2.5; comp.attack.value = 0.004; comp.release.value = 0.14;
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.06;
    trim.gain.value = 0.85; // makes up for the compressors' automatic make-up gain
    // last safety: transparent below 0.7, never above 1
    const clip = ctx.createWaveShaper(), c = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, s = Math.abs(x); c[i] = Math.sign(x) * (s < 0.7 ? s : 0.7 + 0.27 * Math.tanh((s - 0.7) / 0.27)); }
    clip.curve = c;
    dry = ctx.createGain(); wet = ctx.createGain(); wet.gain.value = 0.5;
    const conv = ctx.createConvolver(); conv.normalize = true; conv.buffer = impulse(sr);
    dry.connect(comp); wet.connect(conv); conv.connect(comp); comp.connect(lim); lim.connect(trim); trim.connect(clip); clip.connect(master); master.connect(ctx.destination);
    windGain = ctx.createGain(); windGain.gain.value = 0; windGain.connect(master);
    buffers = {};
    for (const [k, [n, f]] of Object.entries(RECIPES)) buffers[k] = Array.from({ length: n }, () => { const q = HALF.has(k) && sr > 40000 ? sr / 2 : sr, d = f(q), b = ctx.createBuffer(1, d.length, q); b.copyToChannel(d, 0); return b; });
    recordings(); return true;
  }
  async function recordings() {
    try {
      const all = await fetchJson('./assets/sound/real.json'), out = {};
      for (const [k, list] of Object.entries(all)) out[k] = await Promise.all(list.map(b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Promise((yes, no) => { ctx.decodeAudioData(u.buffer, yes, no); }); }));
      for (const k in out) buffers['r_' + k] = out[k]; real = true;
    } catch (e) { console.warn('sound', e); }
  }
  function impulse(sr) { // open yard: a few slaps from walls, then a dark diffuse tail
    const n = sr * 1.7 | 0, b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let l = 0;
      for (let i = 0; i < n; i++) { const t = i / sr; l += (rnd() - l) * (0.04 + 0.4 * Math.exp(-t * 5)); d[i] = l * 0.55 * Math.min(1, t / 0.03) * Math.exp(-t * 3.6); }
      for (const [t, g] of [[0.031, 0.5], [0.067, 0.42], [0.118, 0.34], [0.21, 0.24], [0.34, 0.14]]) {
        const s = (t * (1 + (c ? 0.09 : -0.05)) * sr) | 0; let q = 0;
        for (let i = 0; i < sr * 0.012; i++) { q += (rnd() - q) * 0.35; d[s + i] += q * g * Math.exp(-i / sr / 0.004); }
      }
    }
    return b;
  }

  // priority 2 = own gun and alerts, 1 = normal, 0 = details that may be dropped
  function play(name, { gain = 1, rate = 1, send = 0.2, pos = null, ref = 10, pri = 1, delay = 0, side = 0 } = {}) {
    if (!ctx || muted || (!context && ctx.state !== 'running')) return;
    let pan = side, cut = 0;
    if (pos && camera) {
      const e = camera.matrixWorld.elements, x = pos.x - e[12], y = pos.y - e[13], z = pos.z - e[14], d = Math.hypot(x, y, z);
      gain *= ref / (ref + d); if (gain < 0.004) return;
      pan = d > 0.5 ? (x * e[0] + y * e[1] + z * e[2]) / d * 0.85 : 0;
      const behind = d > 0.5 && (x * e[8] + z * e[10]) / d > 0.3; // camera looks along -Z
      cut = Math.max(700, 16000 * Math.exp(-d / 45)) * (behind ? 0.6 : 1);
      send += Math.min(0.5, d / 90); delay += Math.min(0.22, d / 343);
    }
    if (voices.length >= MAX_VOICES) {
      let k = 0; for (let i = 1; i < voices.length; i++) if (voices[i].pri < voices[k].pri) k = i;
      if (voices[k].pri > pri) return;
      const v = voices.splice(k, 1)[0]; try { v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.008); v.s.stop(ctx.currentTime + 0.05); } catch { /* ended */ }
    }
    const set = buffers[name], s = ctx.createBufferSource(), g = ctx.createGain(), w = ctx.createGain(), t = ctx.currentTime + delay;
    let k = Math.random() * set.length | 0; if (set.length > 2 && k === lastTake[name]) k = (k + 1) % set.length; lastTake[name] = k; // never the same take twice in a row
    s.buffer = set[k]; s.playbackRate.value = rate * (1 + rnd() * 0.03); g.gain.value = gain; w.gain.value = send;
    let node = s;
    if (cut) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.min(cut, ctx.sampleRate * 0.45); f.Q.value = 0.3; node.connect(f); node = f; }
    node.connect(g); node = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); node = p; }
    node.connect(dry); node.connect(w); w.connect(wet);
    const v = { s, g, pri }; voices.push(v);
    s.onended = () => { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); node.disconnect(); w.disconnect(); g.disconnect(); };
    s.start(t);
  }
  const STEP = { stone: ['r_hard', 0.85], metal: ['r_metal', 0.8] }; // stone everywhere, except on metal
  /** One foot on the ground. force: 1 is a normal step. */
  function step(surface, force, o = {}) {
    if (!real) { play(surface === 'metal' ? 'stepMetal' : 'stepHard', { gain: 0.2 * force, send: 0.06, ...o }); return; }
    const [name, g] = STEP[surface] || STEP.stone; play(name, { gain: 0.95 * g * force, send: 0.1, rate: 0.94 + Math.random() * 0.12, ...o });
  }
  const every = (k, gap) => { const t = ctx ? ctx.currentTime : 0; if (t - (lastAt[k] ?? -9) < gap) return false; lastAt[k] = t; return true; };
  function wind() {
    if (!ctx) return;
    if (wantWind && !windSrc) { windSrc = ctx.createBufferSource(); windSrc.buffer = buffers[STAGE.out ? 'outdoor' : 'wind'][0]; windSrc.loop = true; windSrc.connect(windGain); windSrc.start(); }
    windGain.gain.setTargetAtTime(wantWind ? 0.16 * (1 - hushed) : 0, ctx.currentTime, 0.8);
  }
  const wake = () => { if (ctx && !context && ctx.state !== 'running' && document.visibilityState !== 'hidden') ctx.resume().catch(() => {}); };

  const api = {
    // call from a click or tap; safe to call often
    unlock() {
      if (!ctx) {
        if (!build()) return;
        const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); // iOS
        if (!context) { // iOS interrupts the context for calls and app switches
          for (const n of ['pointerup', 'touchend', 'keydown']) addEventListener(n, wake, { passive: true });
          document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') ctx.suspend().catch(() => {}); else wake(); });
        }
        wind();
      }
      wake();
    },
    setMuted(b) { muted = !!b; if (ctx) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02); },
    get muted() { return muted; },
    setListener(c) { camera = c; },
    shot(id) { play(SHOT[id] || 'shot', { gain: SHOT_GAIN[id] ?? 0.8, send: id === 'bayonet' ? 0.55 : id === 'heavy' ? 0.12 : 0.42, pri: 2 }); },
    pump() { play('pump', { gain: 0.55, send: 0.12, pri: 1 }); }, shell() { play('shell', { gain: 0.42, send: 0.06 }); },
    remoteShot(id, pos) { play(SHOT[id] || 'shot', { gain: id === 'heavy' ? 0.7 : 0.95, pos, ref: id === 'heavy' ? 6 : 14, send: id === 'heavy' ? 0.1 : 0.32 }); },
    /** kind: 'light' | 'heavy' | 'stab' */
    swing(kind) { play(SWING[kind] || 'swing', { gain: 0.5, send: 0.04, pri: 2 }); },
    meleeHit(kind) { play(kind === 'stab' ? 'stabHit' : 'bladeHit', { gain: kind === 'heavy' ? 0.85 : 0.68, send: 0.1, pri: 2, rate: kind === 'heavy' ? 0.86 : 1 }); },
    remoteSwing(kind, pos) { play(SWING[kind] || 'swing', { gain: 0.7, pos, ref: 4, send: 0.05, pri: 0 }); },
    zombie(kind, pos) {
      const z = ZOMBIE[kind]; if (!z || !every('z' + kind, z.gap)) return;
      if (kind === 'step' && real) { step('dirt', 0.75, { pos, ref: 4, pri: 0, send: 0.04, rate: 0.78 + Math.random() * 0.2 }); return; }
      play(z.buf, { gain: z.gain, pos, ref: z.ref, send: z.send, pri: z.pri, rate: z.lo + Math.random() * z.span });
      if (kind === 'aim') play('gunUp', { gain: 0.9, pos, ref: 12, send: 0.2, pri: 1, delay: 0.25 });
    },
    door(kind, pos) { const k = DOOR[kind]; if (k && every('door' + kind, 0.09)) play(k, { gain: kind === 'break' ? 1 : 0.75, pos, ref: 11, send: 0.25, pri: kind === 'break' ? 2 : 1 }); },
    pickup(kind) { play(PICKUP[kind] || 'gunUp', { gain: 0.42, send: 0.08, pri: 2 }); },
    swap() { play('swap', { gain: 0.32, send: 0.04, pri: 2 }); },
    // call every frame with 0..1; beats faster and louder as it rises, silent at 0
    heartbeat(level) { if (level > 0.02 && every('heart', 1.05 - 0.45 * Math.min(1, level))) play('heart', { gain: 0.25 + 0.4 * Math.min(1, level), send: 0, pri: 2 }); },
    enemyShot(pos) { play('enemy', { gain: 1.1, pos, ref: 16, send: 0.3 }); },
    trap(kind, pos) { play(kind === 'set' ? 'trapSet' : kind === 'snap' ? 'trapSnap' : 'trapSpike', { gain: kind === 'snap' ? 1 : 0.7, pos, ref: kind === 'snap' ? 12 : 8, send: 0.2, pri: 1 }); },
    /** Ted. 'call' carries far: that is how he is found. */
    dog(kind, pos) {
      if (kind === 'step') { step('dirt', 0.35, { pos, ref: 2.5, pri: 0, send: 0.03, rate: 1.7 }); return; }
      if (kind === 'call') play('barkTwo', { gain: 1.1, pos, ref: 13, send: 0.3, pri: 1 }); else if (kind === 'bark') play(Math.random() < 0.6 ? 'bark' : 'barkTwo', { gain: 0.6, pos, ref: 6, send: 0.12, pri: 1 });
      else if (kind === 'snap') { if (Math.random() < 0.6) play('snap', { gain: 0.7, pos, ref: 5, send: 0.08, pri: 1 }); } else { play('whine', { gain: 0.3, pos, ref: 4, send: 0.08, pri: 1 }); play('bark', { gain: 0.5, pos, ref: 5, send: 0.1, pri: 1, delay: 0.75, rate: 1.12 }); }
    },
    /** Right in the listener's face, above everything else. */
    scare() { play('scare', { gain: 1, send: 0.25, pri: 2 }); },
    breath(pos, k) { play('breath', { gain: 0.5 + 0.7 * k, pos, ref: 4, send: 0.08, pri: 2 }); },
    /** 0..1: how far the wind has dropped. */
    hush(k) { k = Math.round(k * 10) / 10; if (k !== hushed) { hushed = k; if (ctx) wind(); } },
    whizz() { if (every('whizz', 0.05)) play('whizz', { gain: 0.45, send: 0.05, rate: 0.9 + Math.random() * 0.3 }); },
    reload(seconds = 2.35) { play('reload', { gain: 0.42, send: 0.08, pri: 2, rate: Math.max(0.6, Math.min(1.8, 1.974 / seconds)) }); },
    dry() { if (every('dry', 0.12)) play('dry', { gain: 0.24, send: 0.04, pri: 2 }); },
    impact(surface, pos) { play(buffers?.[surface] ? surface : 'dirt', { gain: 0.6, pos, ref: 8, pri: 0, rate: 0.9 + Math.random() * 0.25 }); },
    /** The own feet, left and right in turn; force about 0.4 (sneaking) to 1.6 (landing). */
    footstep(surface, run, force = run ? 1.25 : 0.8) {
      foot = -foot; step(surface, force * (0.9 + Math.random() * 0.2), { side: foot * 0.16, pri: 1 });
      if (real && run && Math.random() < 0.8) play('r_cloth', { gain: 0.16, send: 0, pri: 0, delay: 0.05, side: -foot * 0.1 });
    },
    /** Both feet at once after a jump or a fall. */
    land(surface) { step(surface, 1.5, { side: -0.12, rate: 0.86 }); step(surface, 1.2, { side: 0.14, delay: 0.028, rate: 0.93 }); if (real) play('r_cloth', { gain: 0.3, send: 0, pri: 0 }); },
    remoteStep(surface, pos, run) { step(surface, run ? 1.3 : 0.85, { pos, ref: 5, pri: 0 }); },
    // ---- cars
    /** Call every frame for every car; e = null when its engine is off. e: { kind, speed 0..1, load 0..1, x, y, z, inside }. */
    engine(id, e, dt = 0.016) {
      let v = engines.get(id); if (!ctx || !buffers || (!e && !v)) return; const t = ctx.currentTime;
      if (!e) { engines.delete(id); for (const g of [v.a.g, v.b.g]) g.gain.setTargetAtTime(0, t, 0.12); for (const s of [v.a.s, v.b.s]) s.stop(t + 0.7); return; }
      if (!v) {
        const out = ctx.createGain(), f = ctx.createBiquadFilter(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null, w = ctx.createGain(); f.type = 'lowpass'; w.gain.value = 0.12; out.connect(f); let last = f; if (pan) { f.connect(pan); last = pan; } last.connect(dry); last.connect(w); w.connect(wet);
        const loop = name => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buffers[name][0]; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(out); s.start(t + 0.35); return { s, g }; };
        const n = e.kind === 'rs6' ? 'v8' : e.kind === 'tomos' ? 'single' : 'four'; v = { a: loop(n), b: loop(n + 'Load'), out, f, pan, gear: 0, rev: 0.25, load: 0, age: 0 }; engines.set(id, v); v.a.s.onended = () => { out.disconnect(); last.disconnect(); w.disconnect(); };
        if (real) play('r_start', { gain: 0.6, pos: e.inside ? null : e, ref: 8, rate: e.kind === 'rs6' ? 0.92 : e.kind === 'tomos' ? 1.35 : 1.08, pri: 2 });
      }
      v.age += dt; const gears = e.kind === 'rs6' ? 7 : e.kind === 'tomos' ? 2 : 4, top = i => ((i + 1) / gears) ** 1.25; if (e.speed > top(v.gear) && v.gear < gears - 1) v.gear++; else if (v.gear > 0 && e.speed < top(v.gear - 1) * 0.8) v.gear--;
      const want = Math.max(0.24, Math.min(1.08, e.speed / top(v.gear) * 0.95)) + e.load * 0.06 + (v.age < 0.9 ? 0.25 * Math.sin(Math.min(1, v.age / 0.9) * 3.14) : 0); v.rev += (want - v.rev) * (1 - Math.exp(-(want > v.rev ? 7 : 11) * dt)); v.load += (Math.min(1, e.load * 1.3) - v.load) * (1 - Math.exp(-6 * dt));
      let vol = e.inside ? 0.5 : 0.8, pan = 0, cut = e.inside ? 5200 : 9000;
      if (!e.inside && camera) { const m = camera.matrixWorld.elements, x = e.x - m[12], y = e.y - m[13], z = e.z - m[14], d = Math.hypot(x, y, z); vol *= 12 / (12 + d); cut = Math.max(500, 9000 * Math.exp(-d / 50)); pan = d > 1 ? (x * m[0] + y * m[1] + z * m[2]) / d * 0.8 : 0; }
      const rate = (e.kind === 'rs6' ? 2.35 : e.kind === 'tomos' ? 3.1 : 2.2) * v.rev; for (const q of [v.a, v.b]) q.s.playbackRate.setTargetAtTime(rate, t, 0.03);
      v.a.g.gain.setTargetAtTime((0.55 + 0.25 * v.rev) * (1 - 0.6 * v.load), t, 0.05); v.b.g.gain.setTargetAtTime(0.75 * v.load * (0.5 + 0.5 * v.rev), t, 0.05); v.out.gain.setTargetAtTime(muted ? 0 : vol, t, 0.05); v.f.frequency.setTargetAtTime(cut, t, 0.08); v.pan?.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
    },
    /** The rocket bottles of the moped. */
    jet() { play('shotRpg', { gain: 0.3, rate: 1.5 + Math.random() * 0.2, pri: 1, send: 0.1 }); },
    skid(pos) { if (real && every('skid', 0.55)) play('r_skid', { gain: 0.42, pos, ref: 9, pri: 1, rate: 0.92 + Math.random() * 0.16 }); },
    crash(pos, k) { if (every('crash', 0.2)) play(real ? 'r_crash' : 'metal', { gain: 0.5 + 0.6 * Math.min(1, k), pos, ref: 12, pri: 2, send: 0.25 }); },
    /** A body against the front of a car. */
    bump(pos, k) { if (every('bump', 0.06)) { play('slam', { gain: 0.35 + 0.4 * k, pos, ref: 9, rate: 1.9, pri: 1, send: 0.08 }); play('metal', { gain: 0.25, pos, ref: 8, rate: 0.55, pri: 0 }); } },
    hit(head) { play(head ? 'head' : 'hit', { gain: head ? 0.32 : 0.26, send: 0, pri: 2 }); },
    /** Call every frame with the speed of the minigun's barrels, 0..1. */
    spin(level) {
      if (!ctx || !buffers) return;
      if (level > 0.01 && !spinSrc) { spinSrc = ctx.createBufferSource(); spinSrc.buffer = buffers.spin[0]; spinSrc.loop = true; spinGain = ctx.createGain(); spinGain.gain.value = 0; spinSrc.connect(spinGain); spinGain.connect(dry); spinSrc.start(); }
      if (!spinSrc) return;
      if (level <= 0.01) { try { spinSrc.stop(); } catch { /* ended */ } spinSrc.disconnect(); spinGain.disconnect(); spinSrc = spinGain = null; return; }
      spinGain.gain.setTargetAtTime(0.16 * level, ctx.currentTime, 0.03); spinSrc.playbackRate.setTargetAtTime(0.35 + 0.85 * level, ctx.currentTime, 0.03);
    },
    explosion(pos) { play('explosion', { gain: 1.15, pos, ref: 30, send: 0.45, pri: 2 }); },
    kill() { if (every('kill', 0.05)) play('kill', { gain: 0.36, send: 0.05, pri: 2 }); },
    hurt() { if (every('hurt', 0.08)) play('hurt', { gain: 0.7, send: 0.05, pri: 2 }); },
    heal() { play('heal', { gain: 0.4, send: 0.05, pri: 2 }); },
    slam(pos) { play('slam', { gain: 1, pos, ref: 26, send: 0.35, pri: 2 }); },
    rock(pos) { play('rock', { gain: 0.9, pos, ref: 18, send: 0.3, pri: 2 }); },
    party() { play('party', { gain: 0.5, send: 0.3, pri: 2 }); },
    /** The carousel still plays its waltz, a little slower every round. */
    waltz(dt, pos) { if (!ctx) return; waltz.t -= dt; if (waltz.t > 0) return; const n = WALTZ[waltz.i % WALTZ.length], drag = 1 + 0.35 * (waltz.i % WALTZ.length) / WALTZ.length; waltz.t = 0.3 * drag; if (n !== null) play('bell', { gain: 0.5, rate: 2 ** (n / 12) * (1 - 0.018 * drag + 0.006 * Math.sin(waltz.i)), pos, ref: 5, send: 0.5, pri: 0 }); if (++waltz.i % WALTZ.length === 0) waltz.t = 7; },
    plane() { play('plane', { gain: 0.5, send: 0.2, pri: 2 }); },
    rumble() { play('rumble', { gain: 0.85, send: 0.35, pri: 2 }); },
    thud(pos) { play('slam', { gain: 0.6, pos, ref: 14, send: 0.25, pri: 2, rate: 1.35 }); },
    /** Two tones up and down: somebody grabbed a fake flag. */
    siren() { if (!ctx || muted || !every('siren', 1)) return; const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime; o.type = 'square'; f.type = 'lowpass'; f.frequency.value = 2600; for (let i = 0; i < 10; i++) o.frequency.setValueAtTime(i & 1 ? 660 : 930, t + i * 0.3); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.17, t + 0.03); g.gain.setValueAtTime(0.17, t + 2.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 3); o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + 3.05); },
    wave() { play('wave', { gain: 0.38, send: 0.7, pri: 2 }); },
    gameOver() { play('over', { gain: 0.7, send: 0.4, pri: 2 }); },
    ambience(on) { wantWind = !!on; wind(); }
  };
  return api;
}
