// Curves that need many systems: the pressure at many distances, the size of a chain for many concentrations. What to calculate is written
// here. scan.js does the work in the background.

import { sigmaOf, withSettings } from './scene.js';
import { nearby, surfaceAt } from './readouts.js';

const mean = (name) => (system) => system.sim.averages()[name] ?? [NaN, NaN, 0];
const within = (system, which) => { const p = system.profile();  return nearby(p, surfaceAt(system.scene), 1, which) / p.numbers[0]; };
const root = ([r2, error, n]) => [Math.sqrt(r2), error / (2 * Math.sqrt(r2)), n];

// points: [{ x, set, group }], where to measure and with which settings. read: [mean, error] from the ions. cloud: the same from the
// equation. enough: the error at which one can stop
export const SCANS = {
  pressure: {
    points: () => [0.1, 0.13, 0.17, 0.22, 0.28, 0.36, 0.47, 0.6, 0.8, 1.05, 1.4, 1.9, 2.6, 3.6, 5].map((x) => ({ x, set: { 'system.distance': x, 'system.free': false, 'system.amount': 120 } })),
    read: mean('pressure'), cloud: (system) => system.cloud.pressure, enough: 0.012,
  },
  force: {
    points: ({ system: { radius, cell } }) => [0.1, 0.15, 0.22, 0.32, 0.45, 0.65, 0.9, 1.25, 1.7, 2.3, 3.2, 4.5].map((x) => 2 * radius + x).filter((d) => d <= 0.9 * cell)
      .map((x) => ({ x, set: { 'system.distance': x, 'system.free': false, 'system.amount': 96 } })),
    read: mean('force'), cloud: (system) => system.cloud.across, enough: 0.06,
  },
  // A plane, a rod and a sphere with the same charge for each nm², in larger and larger cells
  stay: {
    points: (scene) => {
      const { system: { kind, radius } } = scene, a = kind === 'wall' ? 1 : radius, sigma = sigmaOf(scene), rooms = [1.3, 2, 3, 5, 9, 16, 30, 60, 120, 250];
      const common = { 'ions.salt': 0, 'ions.alone': false, 'system.amount': 60, 'view.graph': 'none', 'view.near': 'none' };
      return [
        ...rooms.map((x) => ({ x, group: 0, set: { ...common, 'system.kind': 'wall', 'system.sigma': sigma, 'system.cell': x } })),
        ...rooms.map((x) => ({ x, group: 1, set: { ...common, 'system.kind': 'rod', 'system.radius': a, 'system.spacing': 1 / (2 * Math.PI * a * sigma), 'system.cell': x + a } })),
        ...rooms.map((x) => ({ x, group: 2, set: { ...common, 'system.kind': 'sphere', 'system.radius': a, 'system.charge': Math.max(6, 6 * Math.round((4 * Math.PI * a * a * sigma) / 6)), 'system.cell': x + a } })),
      ];
    },
    // Every ion counts once, so the error comes from the number of samples. The factor allows for samples that are not independent.
    read: (system) => { const f = within(system, 'counts'), n = system.sim.samples();  return [f, 5 * Math.sqrt(Math.max(1e-4, f * (1 - f)) / Math.max(1, n * system.plan.ions[0][1])), n]; },
    cloud: (system) => within(system, 'cloud'), enough: 0.008,
  },
  sizes: {
    points: () => [0.001, 0.003, 0.01, 0.03, 0.1, 0.3].map((x) => ({ x, set: { 'ions.salt': x } })),
    read: (system) => root(mean('gyration2')(system)), also: (system) => root(system.chain.averages().gyration2 ?? [NaN, NaN, 0]), enough: 0.03,
  },
};

/** The scene for one point of a curve */
export const pointOf = (scene, { set }) => withSettings({ ...scene, saved: null }, set);

/** Settings on which a curve depends. With the same key, the curve stays. */
export function keyOf(scene, name) {
  const { system, medium, ions } = pointOf(scene, SCANS[name].points(scene)[2]), { seed, hold, partner, ...rest } = system;
  return JSON.stringify([name, rest, medium, name === 'stay' ? ions.valence : ions]);
}
