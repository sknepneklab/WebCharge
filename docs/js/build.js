// From a scene to numbers for the engine: how large the box is, how many ions are in it, and the equation that belongs to it.
//
// Both pictures get the same system. If the numbers of ions are given for the ions themselves, they are given for the equation as well.

import { SALTS, bjerrumOf, isMixed } from './scene.js';
import { PER_MOLAR, screening } from './theory.js';

export const MOST_IONS = 900;
export const STUCK = 12;                              // kT: ions of opposite charge that hold each other more strongly than this do not part again
export const COPIES = 36;                             // of the second charge, for two charges
export const SPRING = 1000;                           // kT/nm², for a chain
export const bondOf = ({ ions: { size } }) => Number((1.07 * size).toFixed(4));       // nm: neighbours in a chain nearly touch each other
const GRID = { drawn: 160, rods: 256, moving: 128 };             // moving: rods that were let go need a new solution all the time
const { PI, sqrt, cbrt, round, max, min } = Math;

/** Join ions of the same valence. list: [[valence, number], ...] */
function together(list) {
  const out = [];
  for (const [z, n] of list) {
    if (!(n > 0)) continue;
    const same = out.find((i) => i[0] === z);
    if (same) same[1] += n;
    else out.push([z, n]);
  }
  return out;
}

/** The ions of a volume of salt */
function saltIn(scene, volume) {
  const [p, a, m, b] = SALTS[scene.ions.kind], n = round((scene.ions.salt * PER_MOLAR * volume));
  return n > 0 ? [[p, a * n], [m, b * n]] : [];
}

/** What the engine should do. setup: for the ions. equation: for Poisson and Boltzmann. ions: [[valence, count], ...] in the box. length: of the
    box where it is periodic */
export function plan(scene) {
  const { system, ions: { valence: z, alone, size }, shapes } = scene, { kind, sigma, spacing, charge, radius, distance, cell, amount, beads, seed } = system, l = bjerrumOf(scene), mixed = isMixed(scene);
  const base = { shape: kind, bjerrum: l, size: mixed ? size : 0, alone, seed: seed + 1 };
  const finish = (more, equation, ions, about = {}) => {
    const total = ions.reduce((sum, [, n]) => sum + n, 0) + (more.beads ?? 0);
    if (total > MOST_IONS) throw new Error(`These would be ${total} ions, and that is too slow. Take less salt, or a smaller cell.`);
    if (total < 1) throw new Error('There are no ions in this system.');
    if (mixed && !alone) {
      const plus = max(0, ...ions.map(([v]) => v)), minus = max(kind === 'chain' ? 1 : 0, ...ions.map(([v]) => -v)), hold = (plus * minus * l) / size;
      if (hold > STUCK) throw new Error(`Ions of opposite charge would hold each other with ${hold.toFixed(0)} kT where they touch. They would not part again, and all averages would be wrong. Take larger ions, a smaller valence or water.`);
    }
    return { kind, l, z, ions, mixed, alone, setup: more.shape === null ? null : { ...base, ions, ...more }, equation, ...about };
  };
  const line = (shape, from, to, inner, outer, area, ions) => ({ type: 'line', shape, from, to, l, inner, outer, ions: ions.map(([v, n]) => [v, n / area]), reservoir: false, alone, area });

  if (kind === 'pair') {
    const sign = system.partner === 'equal' ? 1 : -1, ions = [[z, COPIES]];
    return finish({ shape: 'sphere', charge: sign * z, radius, cell, alone: true }, { ...line(2, radius, cell, sign * z, 0, 1, ions), alone: true }, ions, { alone: true, sign, radius, cell });
  }
  if (kind === 'wall' || kind === 'plates') {
    const two = kind === 'plates', length = sqrt(amount / ((two ? 2 : 1) * sigma)), height = two ? distance : cell, ions = together([[z, amount / z], ...saltIn(scene, length * length * height)]);
    return finish({ charge: -sigma, cell: height, length }, line(0, 0, height, -sigma, two ? -sigma : 0, length * length, ions), ions, { length, cell: height });
  }
  if (kind === 'rod') {
    const length = amount * spacing, ions = together([[z, amount / z], ...saltIn(scene, PI * (cell * cell - radius * radius) * length)]);
    return finish({ charge: -1 / spacing, radius, cell, length }, line(1, radius, cell, -1 / spacing, 0, length, ions), ions, { length, radius, cell });
  }
  if (kind === 'sphere') {
    const n = round(charge / z), ions = together([[z, n], ...saltIn(scene, (4 / 3) * PI * (cell ** 3 - radius ** 3))]);
    return finish({ charge: -n * z, radius, cell }, line(2, radius, cell, -n * z, 0, 1, ions), ions, { charge: n * z, radius, cell });
  }
  if (kind === 'rods') {
    const length = (amount * spacing) / 2, ions = [[z, amount / z]], value = -1 / (spacing * 2 * PI * radius);
    return finish({ charge: -1 / spacing, radius, cell, length, gap: distance }, {
      type: 'plane', n: GRID.rods, coarse: GRID.moving, side: 2.04 * cell, round: true, cell, l, held: false, reservoir: false, alone, ions: ions.map(([v, n]) => [v, n / length]),
      strokes: [-1, 1].map((s) => ({ points: [0.5 * s * distance, 0], radius, value })),
    }, ions, { length, radius, cell, gap: distance });
  }
  if (kind === 'salt') {
    const [p, a, m, b] = SALTS[scene.ions.kind], n = round(amount / (a + b)), concentration = scene.ions.salt * PER_MOLAR, length = cbrt(n / concentration), ions = [[p, a * n], [m, b * n]];
    // Around one ion of the first kind, with salt all around it
    const equation = { type: 'line', shape: 2, from: size, to: max(size + 4, min(60, size + 14 / screening(l, [[p, a * concentration], [m, b * concentration]]))), l, inner: p, outer: 0, ions: [[p, a * concentration], [m, b * concentration]], reservoir: true, alone: false, area: 1 };
    return finish({ length }, equation, ions, { length });
  }
  if (kind === 'chain') {
    const n = beads - (beads % z), volume = (4 / 3) * PI * cell ** 3, ions = together([[z, n / z], ...saltIn(scene, volume)]);
    const chain = { charge: -1, beads: n, bond: bondOf(scene), spring: SPRING, cell };
    // The other picture is a chain without ions, whose beads push each other with a screened force
    const kappa = screening(l, ions.map(([v, count]) => [v, count / volume]));
    return finish(chain, { type: 'chain', setup: { ...base, ...chain, ions: [], kappa } }, ions, { cell, kappa, beads: n });
  }
  // Drawn shapes. In the third direction they are infinitely long.
  if (!shapes.length) throw new Error('Draw a shape first.');
  const held = system.hold === 'potential', side = cell, wide = 1.25 * cell;
  const equation = { type: 'plane', n: GRID.drawn, side: wide, round: false, cell: side, l, held, reservoir: held, alone, strokes: shapes, ions: null };
  if (held) {
    const [p, a, m, b] = SALTS[scene.ions.kind], c = scene.ions.salt * PER_MOLAR;
    equation.side = side;
    equation.ions = [[p, a * c], [m, b * c]];
    return { kind, l, z, ions: [], mixed: true, alone: false, setup: null, equation, held, length: 4, cell: side };
  }
  // How many ions there are depends on the charges of the shapes, which only the grid knows. See System in system.js.
  return { kind, l, z, ions: null, mixed, alone, setup: { ...base, side: wide, grid: GRID.drawn }, equation, length: null, cell: side, finish: (net, all, room) => {
    const sign = net > 0 ? -1 : 1, salted = scene.ions.salt * PER_MOLAR * room;
    let length = max(3, min(60, amount / max(1e-9, all + 2 * salted)));
    const counter = net === 0 ? 0 : max(1, round((Math.abs(net) * length) / z));
    if (counter > 0) length = (counter * z) / Math.abs(net);
    if (length > 200) throw new Error('The charges of these shapes are nearly in balance, but not quite, and the rest is too small for a whole ion. Change one of them a little.');
    const ions = together([[sign * z, counter], ...saltIn(scene, room * length)]);
    return { ...finish({ side: wide, grid: GRID.drawn, length }, { ...equation, ions: ions.map(([v, n]) => [v, n / length]) }, ions, { length, cell: side }) };
  } };
}

/** Whether a running system can be changed into another one without a new start: only the solvent, or the size or distance */
export function changes(before, after) {
  const strip = ({ system, ions, medium, shapes }) => JSON.stringify([{ ...system, cell: 0, distance: 0, free: false }, ions, shapes, medium.solvent === undefined]);
  if (strip(before) !== strip(after)) return null;
  const { kind } = after.system, salted = after.ions.salt > 0;
  if (before.system.cell !== after.system.cell && (salted || ['salt', 'rods', 'chain', 'drawn'].includes(kind))) return null;
  return { medium: bjerrumOf(before) !== bjerrumOf(after), size: before.system.cell !== after.system.cell || before.system.distance !== after.system.distance };
}
