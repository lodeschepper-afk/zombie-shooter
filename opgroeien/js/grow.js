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
  2: 'Je kunt al een beetje lopen', 3: 'Je mag op de Tomos, zonder zijwieltjes', 4: 'Je past niet meer in je wiegje', 5: 'Je kunt je eigen veters strikken', 6: 'Je mag naar groep 3', 7: 'Je hebt een tand gewisseld', 8: 'Je mag eindelijk voorin zitten', 9: 'Je mag laat opblijven', 10: 'Eindelijk dubbele cijfers',
  11: 'Laatste jaar basisschool', 12: 'Naar de brugklas', 13: 'Je bent een puber', 14: 'Je kamer is een puinhoop', 15: 'Je hebt een bijbaantje', 16: 'Je mag officieel op de scooter', 17: 'Bijna volwassen', 18: 'Volwassen. Vanaf nu kunnen jullie elkaar raken', 19: 'Op kamers', 20: 'Een twintiger', 21: 'Klaar om te gaan werken', 22: 'Je eerste grijze haar', 25: 'Je slapen worden grijs', 30: 'Al aardig grijs', 35: 'Helemaal grijs, en nog steeds hier',
};
/** Small settings of this browser; private mode simply forgets them. */
export const store0 = { get(k) { try { return localStorage.getItem('groei.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('groei.' + k, v); } catch { /* not kept */ } } };
