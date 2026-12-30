// Numbers that are read from both pictures in the same way: how much charge is near a surface, how large a chain is, the force between
// two plates. The titles of the pictures, the graphs and the tests use them.

import { rodInCell } from './theory.js';

/** Where the profile of a system begins: at the surface */
export const surfaceAt = ({ system: { kind, radius } }) => (['rod', 'sphere', 'pair'].includes(kind) ? radius : 0);

/** How many ions of the first kind are within `reach` nm from `from`. which: 'counts' (the ions) or 'cloud' */
export function nearby({ edges, ...lists }, from, reach, which) {
  let sum = 0;
  for (let b = 0; b + 1 < edges.length && edges[b] < from + reach; b++) sum += Math.min(1, (from + reach - edges[b]) / (edges[b + 1] - edges[b])) * lists[which][b];
  return sum;
}

/** The part of the fixed charge that is balanced by ions within a distance, for the end of each bin */
export function balance({ edges, valences, numbers, ...lists }, which) {
  const bins = edges.length - 1, all = valences.reduce((sum, z, k) => sum + z * numbers[k], 0), out = new Float64Array(bins + 1);
  for (let b = 0; b < bins; b++) out[b + 1] = out[b] + valences.reduce((sum, z, k) => sum + z * lists[which][k * bins + b], 0) / all;
  return { x: edges, y: out };
}
export function valueAt({ x, y }, at) {
  let k = 0;
  while (k + 2 < x.length && x[k + 1] < at) k++;
  const f = Math.max(0, Math.min(1, (at - x[k]) / (x[k + 1] - x[k])));
  return (1 - f) * y[k] + f * y[k + 1];
}

/** Up to where ions are shown as near: distance from the plane, the axis or the centre. 0 if none are */
export function nearOf({ kind, l, z, radius, cell }, { system: { spacing }, view: { near } }) {
  if (near === 'none') return 0;
  if (near === 'nanometre') return kind === 'wall' ? 1 : radius + 1;
  const xi = (z * l) / spacing;
  return xi > 1.0001 ? radius * rodInCell(xi, cell / radius).far : radius;
}

/** The charge around an ion of a salt, together with its own, in units of its own. From the ions: { x, y } */
export function chargeAround({ edges, counts, valences: [p, q], numbers: [n] }) {
  const bins = edges.length - 1, y = new Float64Array(bins + 1);
  y[0] = 1;
  // counts: pairs of the kinds (0, 0), (0, 1) and (1, 1)
  for (let b = 0; b < bins; b++) y[b + 1] = y[b] + ((2 * counts[b]) / n) + ((counts[bins + b] / n) * q) / p;
  return { x: edges, y };
}
/** The same from the cloud around one ion */
export const chargeInCloud = ({ x, inside, valences: [p, q] }) => ({ x, y: x.map((_, i) => 1 + inside[i] + (inside[x.length + i] * q) / p) });
/** The distance at which only half of the charge is left */
export function halfway({ x, y }) {
  for (let i = 1; i < x.length; i++) if (y[i] < 0.5) return x[i - 1] + ((y[i - 1] - 0.5) / (y[i - 1] - y[i])) * (x[i] - x[i - 1]);
  return NaN;
}

/** The size of a chain: the mean distance of its beads from their middle (root of the mean square) */
export function sizeOf(places, beads) {
  const middle = [0, 0, 0];
  for (let i = 0; i < 3 * beads; i++) middle[i % 3] += places[i] / beads;
  let sum = 0;
  for (let i = 0; i < 3 * beads; i++) sum += (places[i] - middle[i % 3]) ** 2;
  return Math.sqrt(sum / beads);
}

const PICONEWTON = 0.01380649;                        // 1 kT/nm at 1 K
/** kT/nm in pN */
export const piconewton = (t) => PICONEWTON * (t + 273.15);
/** Which way two plates or rods are pushed, in words */
export const wayOf = (force, error) => (!Number.isFinite(force) ? '' : Math.abs(force) < 2 * (error || 0) ? 'hardly any force' : force > 0 ? 'push apart' : 'pull together');
