// Bus lines: loops through the city that only ever turn right, so the doors are always on the pavement side.
import { CITY } from './roads.js';
export const LINES = [
  { n: '١', t: 'السوق · وسط المدينة', side: 'السوق', i0: 3, i1: 8, j0: 1, j1: 6, col: [.010, .150, .078], hex: '#1f9d6b', buses: 3 },
  { n: '٢', t: 'الكورنيش · ساحة التفحيط', side: 'الكورنيش', i0: 1, i1: 5, j0: 3, j1: 9, col: [.012, .085, .300], hex: '#3b7be0', buses: 3 },
  { n: '٣', t: 'الحي الشرقي', side: 'الحي الشرقي', i0: 5, i1: 9, j0: 5, j1: 9, col: [.420, .085, .010], hex: '#e08a2f', buses: 2 },
];
// the streets of a line in driving order: crossing i, j, heading d, and the side of the block (i, j, k) the doors open to
export function legs(L) {
  const o = []; for (let i = L.i0; i < L.i1; i++) o.push({ i, j: L.j0, d: 1, b: [i, L.j0, 0], at: 60 }); for (let j = L.j0; j < L.j1; j++) o.push({ i: L.i1, j, d: 2, b: [L.i1 - 1, j, 3], at: 60 });
  for (let i = L.i1; i > L.i0; i--) o.push({ i, j: L.j1, d: 3, b: [i - 1, L.j1 - 1, 1], at: 40 }); for (let j = L.j1; j > L.j0; j--) o.push({ i: L.i0, j, d: 0, b: [L.i0, j - 1, 2], at: 40 }); return o;
}
// sides of blocks that get a shelter: every second one along a line is a main stop. ok(i, j, k): may anything stand there
let map = null; export function sides(ok) {
  if (map) return map; map = new Map(); for (const L of LINES) { let gap = 1; for (const g of legs(L)) { const k = g.b.join(); if (!ok(...g.b)) { gap++; continue; } const main = gap >= 1 && !map.get(k); if (main) { map.set(k, 1); gap = 0; } else { if (!map.has(k)) map.set(k, 0); gap++; } } } return map;
}
