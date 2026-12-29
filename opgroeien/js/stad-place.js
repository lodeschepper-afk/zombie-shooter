// The grown-ups' map: supplies, safehouses and doors of the existing zombie map.
export { SHELTERS, DIM } from './world-shelter.js';
export { HOUSE, HOUSE_DOORS as DOORS, HOUSE_LAMPS } from './world-house.js';
export const spots = [
  // around the start and the house
  ['medkit', 0.55, -20, 0.3], ['ammo', -1, 11, 0.4], ['ammo', -16, 8, 2.2], ['ammo', 5, -17.5, 0.2], ['ammo', 23, 5, 0.8], ['ammo', -20, 26, 1.7], ['ammo', 19.5, -19.5, 1.1],
  ['medkit', -23, -7.5, 0.5], ['medkit', 9.6, 2.9, 1.5], ['medkit', 7.6, 11.6, 0.3], ['medkit', 21.4, 21, 2.4], ['medkit', -27.5, 21, 0.9],
  // in the house: kitchen table, worktop, side table, bed, crate in the store room, roof
  ['medkit', 18.4, 33.05, 0.1], ['ammo', 14.8, 38.86, 0.2], ['medkit', 13.35, 41.6, 1.4], ['ammo', 16.5, 41, 0.4], ['ammo', 10.2, 35, 1.5], ['life', 12, 41, 0.4, null, 5],
  // the zones further out, on the ground or on something low
  ['ammo', 52, -20, 0.4], ['medkit', 58, 8, 1.2], ['ammo', 57, 44, 0.2], ['medkit', 51, 40, 1.1], ['ammo', -52, 48, 0.6], ['medkit', -60, 46, 0.2],
  ['ammo', 15, 66, 0.9], ['medkit', 22, 66, 0.4], ['ammo', 36, -62, 0.4], ['medkit', 26, -56, 1.4], ['ammo', -30, -66, 0.8], ['medkit', -34, -58, 0.3], ['ammo', -52, -20, 1.9], ['medkit', -44, 14, 0.7], ['ammo', 2, 60, 0.3], ['ammo', 40, 34, 0.7],
  // rewards for climbing
  ['life', 3.5, -47, 0.3, null, 20], ['life', 55, -16.6, 0.2, null, 16], ['life', 59, 46, 0.6, null, 12], ['life', -55, 50, 0.5, null, 9], ['ammo', 15, 61.5, 0.2, null, 6],
  ['life', -24, 74, 0.4, null, 8], ['medkit', -46, -26, 0.1, null, 8], ['ammo', 38.5, 26, 0.8, null, 7], ['medkit', -8, -66, 0.8, null, 8], ['life', 27.2, -54.2, 0.2, null, 9.4], ['life', -57, -73.5, 0.7, null, 9], ['ammo', -48.5, 5, 0.1, null, 6], ['medkit', 21, -68, 0.2, null, 5],
];
// Places worth a look or a climb: [x, z, up]. A gun lies on one of these or anywhere on the ground, next to something, and somewhere else every wave.
export const PLACES = [[3.6, 35.4], [23.6, -23.1], [-3.4, 34.6], [24.5, 8.5], [-26, -10.5], [47, 38], [-9.6, 8.6], [1.2, -23.8], [-18.4, 24.8], [17.9, 35.4], [55.3, -11], [-58, 19.5], [15, 37.2, 5], [38.3, 25.3, 7], [17.5, 62.5, 6], [58, -16.65, 16], [10.2, -48.9, 20], [52, 42, 12], [13.4, 41.4]];
