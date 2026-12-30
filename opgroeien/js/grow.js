// Growing up: a wave is a year of life. Everybody in a game has the same age, so one shared state is enough.
const SIZE = [[1, 0.43], [2, 0.49], [3, 0.54], [4, 0.585], [5, 0.625], [6, 0.66], [8, 0.72], [10, 0.78], [12, 0.84], [15, 0.93], [18, 1]];
/** Size next to a grown-up of 1.80 m. */
export function sizeAt(age) { if (age <= 1) return SIZE[0][1]; for (let i = 1; i < SIZE.length; i++) if (age <= SIZE[i][0]) { const [a, x] = SIZE[i - 1], [b, y] = SIZE[i]; return x + (y - x) * (age - a) / (b - a); } return 1; }
export const kindAt = (age) => (age <= 2 ? 'baby' : age <= 5 ? 'kleuter' : age <= 11 ? 'kind' : age <= 17 ? 't' + age : 'man'); // every teenager has an outfit of its own
export const ADULT = 18;
/** s: size right now (glides after a birthday), kind: which model the others see. */
export const grow = { age: 1, s: SIZE[0][1], kind: 'baby', young: true };
export function setAge(age, now = false) { age = Math.max(1, age | 0); const was = grow.age; grow.age = age; grow.kind = kindAt(age); grow.young = age < ADULT; if (now) grow.s = sizeAt(age); return age !== was; }
export function stepGrow(dt) { const t = sizeAt(grow.age); grow.s += (t - grow.s) * (1 - Math.exp(-1.6 * dt)); if (Math.abs(t - grow.s) < 5e-4) grow.s = t; }
/** What the birthday says. */
export const NEW = {
  2: 'You can almost walk', 3: 'You can ride the Knetter, no training wheels', 4: 'You no longer fit in your crib', 5: 'You can tie your own shoes', 6: 'Off to first grade', 7: 'You lost a baby tooth', 8: 'You finally get to sit up front', 9: 'You get to stay up late', 10: 'Double digits at last',
  11: 'Last year of elementary school', 12: 'Off to middle school', 13: 'You are officially a teenager', 14: 'Your room is a mess', 15: 'You got your first job', 16: 'Now you may legally ride that moped', 17: 'Almost an adult', 18: 'All grown up. From now on you can hurt each other', 19: 'You moved out', 20: 'Welcome to your twenties', 21: 'Ready for a real job', 22: 'Your first gray hair', 25: 'Your temples are going gray', 30: 'Getting pretty gray', 35: 'Completely gray, and still standing',
};
/** Small settings of this browser; private mode simply forgets them. */
export const store0 = { get(k) { try { return localStorage.getItem('groei.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('groei.' + k, v); } catch { /* not kept */ } } };
