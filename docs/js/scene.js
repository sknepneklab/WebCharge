// A scene is everything needed to set up the page: what is charged, the solvent, the ions, the picture.
// Examples, saved files and the page itself all use this one format.
//
// Lengths are in nm, charges in units of e, concentrations in mol/l and temperatures in °C.

import { PER_MOLAR, bjerrumLength, coupling, gouyChapman, screening, waterPermittivity } from './theory.js';

export const FORMAT = 'webcharge-scene';
export const VERSION = 1;

export function defaultScene() {
  return {
    format: FORMAT,
    version: VERSION,
    id: 'free',
    label: 'Free exploration',
    // saved: { places, distance }: where the ions were at one moment
    saved: null,
    // The drawn shapes: [{ points: [x, y, ...], radius, value }]. value: charge for each nm², or a potential
    shapes: [],
    system: {
      kind: 'drawn', seed: 1,
      sigma: 0.94, spacing: 0.17, charge: 60, partner: 'opposite',                     // charge: of a wall for each nm², one for each `spacing` on a rod, of a whole sphere
      radius: 1, distance: 3, cell: 10,                                                // distance: of two plates, or of the axes of two rods
      beads: 32, amount: 120,                                                          // amount: charges on the walls or rods in the box, or ions of a salt
      hold: 'charge',                                                                  // what is given for drawn shapes
      free: false,                                                                     // two plates or rods can move
    },
    medium: { solvent: 'water', temperature: 25, permittivity: 10 },
    ions: { valence: 1, size: 0.4, salt: 0, kind: '1:1', alone: false },
    method: { speed: 10 },
    hand: { radius: 0.6, charge: -0.5, potential: -2 },
    view: { right: 'ions', near: 'none', marks: true, field: false, spin: false, graph: 'none', background: 'paper' },
  };
}

// Limits of every number. The controls use them, and so does the check of a loaded file.
export const LIMITS = {
  system: { seed: [0, 1000000], sigma: [0.01, 5], spacing: [0.1, 10], charge: [1, 300], radius: [0.3, 5], distance: [0.05, 30], cell: [0.5, 5000], beads: [9, 80], amount: [12, 360] },
  medium: { temperature: [0, 100], permittivity: [1.5, 200] },
  ions: { valence: [1, 3], size: [0.2, 1], salt: [0, 3] },
  method: { speed: [1, 2000] },
  hand: { radius: [0.3, 3], charge: [-3, 3], potential: [-8, 8] },
};
const WHOLE = { system: ['seed', 'charge', 'beads', 'amount'], ions: ['valence'], method: ['speed'] };

export const SOLVENTS = {
  water: { label: 'Water' },
  ethanol: { label: 'Ethanol, at 25 °C', permittivity: 24.3 },
  oil: { label: 'Oil, at 25 °C', permittivity: 2 },
  other: { label: 'Another liquid' },
};

/** Salts: valence of the positive ion, and how many negative ones it has. The negative ones have the other number. */
export const SALTS = { '1:1': [1, 1, -1, 1], '2:1': [2, 1, -1, 2], '2:2': [2, 1, -2, 1], '3:1': [3, 1, -1, 3] };

// usual: settings that a kind of system starts with. salt: whether salt can be put in. moves: whether two things can come closer
export const KINDS = {
  pair: { label: 'Two charges', graphs: ['law', 'water', 'inside'], usual: { radius: 0.3, cell: 6 } },
  salt: { label: 'Salt solution', graphs: ['neighbours', 'cloud'], salt: true, usual: { amount: 192 }, ions: { salt: 0.1 } },
  wall: { label: 'One charged wall', graphs: ['profile', 'inside', 'cost', 'freedom'], salt: true, usual: { cell: 5, amount: 120 } },
  plates: { label: 'Two charged plates', graphs: ['pressure', 'apart', 'profile'], moves: true, usual: { distance: 1, amount: 180 } },
  rod: { label: 'One charged rod', graphs: ['inside', 'cost', 'freedom', 'profile'], salt: true, usual: { radius: 1, cell: 10, amount: 60 } },
  rods: { label: 'Two charged rods', graphs: ['force', 'apart', 'inside'], moves: true, usual: { radius: 1, distance: 3, cell: 6, amount: 144 } },
  sphere: { label: 'Charged sphere', graphs: ['inside', 'cost', 'freedom', 'profile'], salt: true, usual: { radius: 2, charge: 60, cell: 7 } },
  chain: { label: 'Charged chain', graphs: ['size', 'sizes', 'inside'], salt: true, usual: { beads: 36, cell: 7 }, ions: { size: 0.3 } },
  drawn: { label: 'Shapes drawn by hand', graphs: ['inside'], salt: true, usual: { cell: 10, amount: 120 } },
};

const CHOICES = {
  system: { kind: Object.keys(KINDS), partner: ['opposite', 'equal'], hold: ['charge', 'potential'] },
  medium: { solvent: Object.keys(SOLVENTS) },
  ions: { kind: Object.keys(SALTS) },
  view: { right: ['ions', 'average'], near: ['none', 'nanometre', 'manning'], background: ['paper', 'white', 'black'], graph: ['none', 'law', 'water', 'neighbours', 'cloud', 'profile', 'inside', 'cost', 'freedom', 'pressure', 'apart', 'force', 'size', 'sizes'] },
};

export const GROUPS = ['system', 'medium', 'ions', 'method', 'hand', 'view'];
export const clone = (value) => JSON.parse(JSON.stringify(value));

// ------------------------------------------------------------------------------------------------------ what a scene means

export const temperatureOf = ({ medium: { solvent, temperature } }) => (solvent === 'ethanol' || solvent === 'oil' ? 25 : temperature);
export function permittivityOf({ medium: { solvent, temperature, permittivity } }) {
  return solvent === 'water' ? waterPermittivity(temperature) : SOLVENTS[solvent].permittivity ?? permittivity;
}
export const bjerrumOf = (scene) => bjerrumLength(permittivityOf(scene), temperatureOf(scene));

/** Whether both signs are there, so that ions need a size. Without salt, ions are points. */
export const isMixed = ({ system, ions, shapes }) => system.kind === 'salt' || system.kind === 'chain' || (ions.salt > 0 && !!KINDS[system.kind].salt) || (system.kind === 'drawn' && shapes.some((s) => s.value > 0) && shapes.some((s) => s.value < 0));
/** The charge for each nm² of a wall, a rod or a sphere */
export function sigmaOf({ system: { kind, sigma, spacing, charge, radius } }) {
  if (kind === 'wall' || kind === 'plates') return sigma;
  if (kind === 'rod' || kind === 'rods') return 1 / (2 * Math.PI * radius * spacing);
  return kind === 'sphere' ? charge / (4 * Math.PI * radius * radius) : NaN;
}
/** The numbers without units, and the lengths behind them */
export function numbersOf(scene) {
  const l = bjerrumOf(scene), z = scene.ions.valence, sigma = sigmaOf(scene), { kind, spacing } = scene.system, [p, a, m, b] = SALTS[scene.ions.kind], salt = KINDS[kind].salt ? scene.ions.salt * PER_MOLAR : 0;
  return {
    l, sigma, z, mu: gouyChapman(l, sigma, z), Xi: coupling(l, sigma, z), xi: kind === 'rod' || kind === 'rods' ? (z * l) / spacing : NaN,
    kappa: screening(l, [[p, a * salt], [m, b * salt]]), contact: (Math.max(-p * m, z * (scene.system.kind === 'chain' ? 1 : 0)) * l) / scene.ions.size,
  };
}
/** Two plates or rods cannot come closer or go farther than this. The force between rods that touch has no limit for ions without size. Rods that are farther apart would feel the wall of the cell more than each other. */
export const reachOf = ({ system: { kind, radius, cell } }) => (kind === 'plates' ? [0.1, 6] : [2 * radius + 0.1, Math.max(2 * radius + 0.5, 0.9 * cell)]);
export const graphsOf = (scene) => KINDS[scene.system.kind].graphs;

/** Take back what makes no sense any more after something else was chosen. */
export function tidy(scene) {
  const { system, ions, view } = scene, kind = KINDS[system.kind];
  for (const [group, keys] of Object.entries(WHOLE)) for (const key of keys) scene[group][key] = Math.round(scene[group][key]);
  system.amount = 12 * Math.max(1, Math.round(system.amount / 12));                 // ions of any valence can share it
  if (!kind.moves) system.free = false;
  if (!kind.salt) ions.salt = 0;
  if (system.kind === 'salt' && !(ions.salt > 0)) ions.salt = 0.1;
  if (system.kind !== 'drawn') system.hold = 'charge';
  if (system.kind === 'drawn' && system.hold === 'potential' && !(ions.salt > 0)) ions.salt = 0.1;
  if (system.kind === 'rods') {
    system.cell = Math.max(system.cell, 0.5 * system.distance + system.radius + 0.5);
    system.distance = Math.max(system.distance, 2 * system.radius + 0.1);
  }
  if ((system.kind === 'rod' || system.kind === 'sphere' || system.kind === 'pair') && system.cell < 1.5 * system.radius) system.cell = 1.5 * system.radius;
  if (!['wall', 'rod', 'sphere', 'drawn'].includes(system.kind)) ions.alone = false;
  if (!['wall', 'rod', 'sphere'].includes(system.kind)) view.near = 'none';
  else if (view.near === 'manning' && (system.kind !== 'rod' || ions.salt > 0)) view.near = 'nanometre';
  if (view.graph !== 'none' && !kind.graphs.includes(view.graph)) [view.graph] = kind.graphs;
  return scene;
}

/** Another scene with some settings changed, as from a button of a guide: { 'system.cell': 20, shapes: [...], ... } */
export function withSettings(scene, set) {
  const next = clone({ ...scene, saved: null });
  for (const [path, value] of Object.entries(set)) {
    const [group, key] = path.split('.');
    if (key) next[group][key] = value;
    else next[group] = clone(value);
  }
  return readScene(tidy(next));
}

const numbers = (list) => Array.isArray(list) && list.length <= 200000 && list.every(Number.isFinite);

function readShapes(list) {
  if (!Array.isArray(list) || list.length > 40) throw new Error('A scene can have up to 40 shapes.');
  return list.map((shape) => {
    const { points, radius, value } = shape ?? {};
    if (!numbers(points) || points.length < 2 || points.length % 2 || points.length > 1000) throw new Error('A shape needs places, two numbers for each.');
    if (!(radius >= LIMITS.hand.radius[0] && radius <= LIMITS.hand.radius[1])) throw new Error('The radius of a shape is wrong.');
    if (!(Math.abs(value) <= 8)) throw new Error('A shape needs a charge or a potential between −8 and 8.');
    return { points: [...points], radius, value };
  });
}

/** Fill a partial scene up with defaults and check it. Throws with a reason the user can read. */
export function readScene(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('This file does not contain a scene.');
  if (source.format !== FORMAT) throw new Error(`This is not a ${FORMAT} file.`);
  if (source.version !== VERSION) throw new Error(`Version ${source.version} of the scene format is not supported.`);
  const scene = defaultScene();
  for (const key of ['id', 'label']) if (typeof source[key] === 'string') scene[key] = source[key].slice(0, 120);
  for (const group of GROUPS) {
    const given = source[group] ?? {};
    if (typeof given !== 'object') throw new Error(`"${group}" is not a group of settings.`);
    for (const [key, value] of Object.entries(given)) {
      if (!Object.hasOwn(scene[group], key)) throw new Error(`Unknown setting: ${group}.${key}`);
      const expected = typeof scene[group][key];
      if (typeof value !== expected) throw new Error(`${group}.${key} should be a ${expected}.`);
      const limits = LIMITS[group]?.[key], choices = CHOICES[group]?.[key];
      if (limits && !(value >= limits[0] && value <= limits[1])) throw new Error(`${group}.${key} must be between ${limits[0]} and ${limits[1]}.`);
      if (WHOLE[group]?.includes(key) && !Number.isInteger(value)) throw new Error(`${group}.${key} must be a whole number.`);
      if (choices && !choices.includes(value)) throw new Error(`${group}.${key} must be one of: ${choices.join(', ')}.`);
      scene[group][key] = value;
    }
  }
  if (source.shapes) scene.shapes = readShapes(source.shapes);
  if (source.saved) {
    const { places, distance } = source.saved;
    if (!numbers(places) || places.length % 3) throw new Error('The places of the ions in this file are not complete.');
    scene.saved = { places: [...places], distance: Number.isFinite(distance) ? distance : null };
  }
  const { system, view } = scene, kind = KINDS[system.kind];
  if (system.amount % 12) throw new Error('system.amount must be a multiple of 12, so that it can be shared by ions of any valence.');
  if (system.kind === 'salt' && !(scene.ions.salt > 0)) throw new Error('A salt solution needs some salt.');
  if (scene.ions.salt > 0 && !kind.salt) throw new Error('There can be no salt in this system.');
  if (system.free && !kind.moves) throw new Error('Only two plates or two rods can move.');
  if (view.graph !== 'none' && !kind.graphs.includes(view.graph)) throw new Error(`There is no graph “${view.graph}” for this system.`);
  return scene;
}
