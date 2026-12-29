// The face a player puts together: a short code that travels along with the name, so that everybody sees it. No photographs: only shapes, hair and colours.
import { store0 } from './grow.js';
export const SKINS = ['#ffffff', '#f3dfd4', '#dfc3b0', '#c4a18c', '#a17e6a', '#7c5c4b', '#5a4236', '#402d26'];
export const HAIRS = ['#1c1512', '#3b2517', '#5e3a20', '#8a5a2e', '#c08d4a', '#e2c27e', '#a8431c', '#c96a33', '#3f6fb5', '#b8488c'];
export const EYES = ['#5a88b4', '#4c7a52', '#6b4526', '#3a2618', '#7a7f86', '#8a6a34'];
export const STYLES = ['Kort', 'Lok opzij', 'Gemillimeterd', 'Bob', 'Lang', 'Staart', 'Vlecht', 'Afro'], FACES = 8;
export const SLIDERS = ['Hoofd', 'Neus', 'Ogen', 'Mond', 'Kin', 'Oren'], STEPS = 8;
const N = 36, LIM = [FACES, SKINS.length, STYLES.length, HAIRS.length, EYES.length, ...SLIDERS.map(() => STEPS + 1)];
/** Reads a code, also one that comes from somebody else: whatever is wrong becomes something ordinary. */
export function readFace(code) { const s = typeof code === 'string' ? code.slice(0, LIM.length) : '', a = LIM.map((m, i) => { const v = parseInt(s[i], N); return v >= 0 && v < m ? v : i > 4 ? STEPS / 2 : [0, 0, 0, 1, 0][i]; }); return { type: a[0], skin: a[1], style: a[2], hair: a[3], eyes: a[4], s: a.slice(5) }; }
export const writeFace = (f) => [f.type, f.skin, f.style, f.hair, f.eyes, ...f.s].map((v) => v.toString(N)).join('');
export const cleanFace = (code) => writeFace(readFace(code));
/** A face by chance that still looks like somebody. */
export function randomFace() {
  const r = (n) => Math.floor(Math.random() * n), type = r(FACES), kin = type >> 1, girl = type & 1, skin = kin === 1 ? 4 + r(4) : kin === 2 ? 1 + r(3) : kin === 3 ? 2 + r(4) : r(3);
  const style = girl ? [3, 4, 5, 6, 7, 4, 5][r(7)] : [0, 1, 2, 0, 1, 7][r(6)], hair = skin > 3 ? r(3) : Math.random() < 0.06 ? 8 + r(2) : r(8), eyes = skin > 3 ? 2 + r(2) : r(EYES.length);
  return { type, skin, style, hair, eyes, s: SLIDERS.map(() => Math.max(0, Math.min(STEPS, Math.round(STEPS / 2 + (Math.random() + Math.random() + Math.random() - 1.5) * STEPS * 0.6)))) };
}
/** How strong each of the nine shapes in the model is: girl, two origins, six sliders. */
export function weights(f) { const k = f.type >> 1; return [f.type & 1, k === 1 ? 0.85 : k === 3 ? 0.45 : 0, k === 2 ? 0.9 : k === 3 ? 0.45 : 0, ...f.s.map((v) => (v / STEPS * 2 - 1) * 1.15)]; }
/** From 18 on the hair turns grey, a little more every birthday. */
export const greyAt = (age) => Math.max(0, Math.min(1, (age - 18) * 0.06));
export const myFace = { code: store0.get('gezicht') };
if (!myFace.code) { myFace.code = writeFace(randomFace()); store0.set('gezicht', myFace.code); } else myFace.code = cleanFace(myFace.code);
export function setMyFace(f) { myFace.code = writeFace(f); store0.set('gezicht', myFace.code); }
