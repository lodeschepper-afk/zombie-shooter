// The screen in the menu where one puts together a face. The player stands next to it, at any age one likes.
import { SKINS, HAIRS, EYES, STYLES, FACES, SLIDERS, STEPS, readFace, randomFace, myFace, setMyFace } from './face.js';

export function createFaceMaker({ from, onChange }) {
  const $ = (id) => document.getElementById(id), box = $('face'), rows = $('faceRows'), api = { open: false, age: from, turn: 0 }; let f = readFace(myFace.code); const draw = [];
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt !== undefined) e.textContent = txt; return e; };
  const put = () => { setMyFace(f); for (const d of draw) d(); onChange?.(); };
  const row = (name) => { const r = el('div', 'fr'), l = el('span', '', name); r.append(l); rows.append(r); return r; };
  function step(name, key, n, label) { const r = row(name), a = el('button', 'st', '‹'), o = el('output'), b = el('button', 'st', '›'), w = el('div', 'sp'); a.type = b.type = 'button'; a.setAttribute('aria-label', name + ', vorige'); b.setAttribute('aria-label', name + ', volgende'); w.append(a, o, b); r.append(w); const go = (d) => { f[key] = (f[key] + d + n) % n; put(); }; a.onclick = () => go(-1); b.onclick = () => go(1); draw.push(() => { o.textContent = label(f[key]); }); }
  function colours(name, key, list, words) { const r = row(name), w = el('div', 'swt'); w.setAttribute('role', 'radiogroup'); w.setAttribute('aria-label', name); const bs = list.map((c, i) => { const b = el('button'); b.type = 'button'; b.style.background = c; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', words[i]); b.onclick = () => { f[key] = i; put(); }; w.append(b); return b; }); r.append(w); draw.push(() => bs.forEach((b, i) => b.setAttribute('aria-checked', String(i === f[key])))); }
  step('Gezicht', 'type', FACES, (v) => `${v & 1 ? 'Meisje' : 'Jongen'} ${(v >> 1) + 1}`); colours('Huid', 'skin', ['#e8b796', '#dcab88', '#cb9670', '#b07a55', '#8f5e3e', '#6c452d', '#4f3321', '#38231a'], ['Heel licht', 'Licht', 'Lichtbruin', 'Getint', 'Bruin', 'Middelbruin', 'Donkerbruin', 'Heel donker']);
  step('Kapsel', 'style', STYLES.length, (v) => STYLES[v]); colours('Haar', 'hair', HAIRS, ['Zwart', 'Donkerbruin', 'Bruin', 'Lichtbruin', 'Donkerblond', 'Blond', 'Rood', 'Rossig', 'Blauw', 'Roze']); colours('Oogkleur', 'eyes', EYES, ['Blauw', 'Groen', 'Bruin', 'Donkerbruin', 'Grijs', 'Amber']);
  SLIDERS.forEach((n, i) => { const r = row(n), s = el('input'); s.type = 'range'; s.min = 0; s.max = STEPS; s.step = 1; s.setAttribute('aria-label', n); s.oninput = () => { f.s[i] = +s.value; put(); }; r.append(s); draw.push(() => { s.value = f.s[i]; }); });
  const age = $('faceAge'), said = () => { api.age = +age.value; $('faceAgeO').textContent = `${api.age} jaar`; }; age.value = from; age.oninput = said; said();
  $('faceAny').onclick = () => { f = randomFace(); put(); }; const show = (on) => { api.open = on; box.hidden = !on; document.body.classList.toggle('facing', on); if (on) { f = readFace(myFace.code); for (const d of draw) d(); age.value = from; said(); $('faceAny').focus({ preventScroll: true }); } else $('faceGo').focus({ preventScroll: true }); };
  $('faceGo').onclick = () => show(true); $('faceOk').onclick = () => show(false); box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); show(false); } });
  // turning the player with a finger or the mouse
  const pad = $('faceTurn'); let x0 = null; pad.addEventListener('pointerdown', (e) => { x0 = e.clientX; pad.setPointerCapture(e.pointerId); }); pad.addEventListener('pointermove', (e) => { if (x0 === null) return; api.turn += (e.clientX - x0) * 0.01; x0 = e.clientX; }); pad.addEventListener('pointerup', () => { x0 = null; }); pad.addEventListener('pointercancel', () => { x0 = null; });
  for (const d of draw) d(); api.close = () => { if (api.open) show(false); }; return api;
}
