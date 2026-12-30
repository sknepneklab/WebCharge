// The graphs of the page and the record of values behind them.
//
// In all of them, blue lines are the cloud of Poisson and Boltzmann, orange points are the ions, and dashed green lines are other theory.

import { balance, chargeAround, chargeInCloud, nearOf, sizeOf, surfaceAt } from '../readouts.js';
import { graphsOf, numbersOf, sigmaOf, temperatureOf } from '../scene.js';
import { PER_MOLAR, bjerrumLength, costOfFreedom, manning, megapascal, platesPressure, strongPressure, waterPermittivity } from '../theory.js';
import { h } from './dom.js';
import { LineGraph } from './graph.js';

const MOST = 1200;                 // samples kept; beyond that every second one is dropped
const CLOUD = 0, IONS = 1, THEORY = 2, PLUS = 3, MINUS = 4;           // colours

/** Values against time, thinned out as a run gets long. */
export class History {
  constructor() { this.clear(); }

  clear() {
    this.every = 1;
    this.count = 0;
    this.rows = [];
  }

  /** row: { sweeps, ... } */
  add(row) {
    const last = this.rows.at(-1);
    if (last && row.sweeps < last.sweeps) this.clear();   // it starts again
    else if (last && row.sweeps === last.sweeps) {        // paused
      this.rows[this.rows.length - 1] = row;
      return;
    }
    if (this.count++ % this.every) return;
    this.rows.push(row);
    if (this.rows.length < MOST) return;
    this.rows = this.rows.filter((_, i) => i % 2 === 0);
    this.every *= 2;
  }

  column(name) { return { x: this.rows.map((row) => row.sweeps), y: this.rows.map((row) => row[name]) }; }
}

/** The names of the lines, for a graph that has several. */
export function graphKey(spec) {
  return spec.key && h('div', { class: 'graph__key' }, ...spec.key.map(([name, look]) => h('span', {}, h('i', { class: `is-${look}` }), name)));
}

const steps = (low, high, n, log = false) => Array.from({ length: n }, (_, i) => (log ? low * (high / low) ** (i / (n - 1)) : low + ((high - low) * i) / (n - 1)));
const BOTH = [['Poisson–Boltzmann', 'cloud'], ['ions', 'ions']];
const ofKind = (list, k, n) => list.subarray(k * n, (k + 1) * n);
/** Points of a curve from the background: { x, y, error } */
const measured = (results, scale = 1) => { const some = results.filter((r) => Number.isFinite(r.mean) && Number.isFinite(r.error));  return { x: some.map((r) => r.x), y: some.map((r) => scale * r.mean), error: some.map((r) => scale * r.error), dots: true, tone: IONS }; };
const smooth = (results, scale = 1) => { const some = results.filter((r) => Number.isFinite(r.cloud));  return { x: some.map((r) => r.x), y: some.map((r) => scale * r.cloud), tone: CLOUD }; };

// scan: the curve from js/scans.js that is needed
export const GRAPHS = {
  law: {
    label: 'Energy of two charges', key: [['this liquid', 'cloud'], ['others', 'past'], ['1 kT', 'theory']],
    make: () => new LineGraph('Energy of two charges e against their distance, in units of kT', { xLabel: 'distance, nm', xName: 'nm', yLabel: 'energy / kT', yName: 'kT', logX: true, logY: true }),
    fill: (graph, app) => {
      const x = steps(0.2, 100, 60, true), now = app.frame.plan.l, others = [['water', bjerrumLength(waterPermittivity(25), 25)], ['ethanol', bjerrumLength(24.3, 25)], ['oil', bjerrumLength(2, 25)]].filter(([, l]) => Math.abs(l / now - 1) > 0.02);
      graph.set([...others.map(([name, l]) => ({ x, y: x.map((r) => l / r), past: true, name })), { x: [0.2, 100], y: [1, 1], tone: THEORY, dashed: true }, { x, y: x.map((r) => now / r), tone: CLOUD }], { marks: [{ x: now, name: 'ℓ_B' }] });
    },
  },
  water: {
    label: 'Bjerrum length of water', key: [['water', 'cloud'], ['if ε stayed the same', 'theory']],
    make: () => new LineGraph('Bjerrum length of water against temperature', { xLabel: 'temperature, °C', xName: '°C', yLabel: 'ℓ_B, nm', yName: 'nm' }),
    fill: (graph, app) => {
      const x = steps(0, 100, 51), fixed = waterPermittivity(0);
      graph.set([{ x, y: x.map((t) => bjerrumLength(fixed, t)), tone: THEORY, dashed: true }, { x, y: x.map((t) => bjerrumLength(waterPermittivity(t), t)), tone: CLOUD }], { marks: [{ x: temperatureOf(app.scene), name: 'now' }] });
    },
  },
  neighbours: {
    label: 'Ions around a positive ion', key: [['negative, Poisson–Boltzmann', 'minus'], ['positive', 'plus'], ['points: the ions', 'dots']],
    make: () => new LineGraph('How many ions there are at a distance from a positive ion, compared with the mean', { xLabel: 'distance, nm', xName: 'nm', yLabel: 'compared with the mean', yName: 'times the mean', wait: 'Press Run to measure' }),
    fill: (graph, app) => {
      const { frame: { profile, plan }, viewer: { cloud } } = app;
      if (!cloud) return graph.set([]);
      const n = cloud.x.length, end = Math.min(0.5 * plan.length, cloud.x.at(-1)), to = cloud.x.findIndex((r) => r >= end), x = Array.from(cloud.x.subarray(0, to)), lines = [0, 1].map((k) => ({ x, y: Array.from(ofKind(cloud.density, k, n).subarray(0, to), (v) => v / cloud.density[(k + 1) * n - 1]), tone: k ? MINUS : PLUS }));
      const { edges, counts, numbers } = profile, bins = edges.length - 1, volume = plan.length ** 3, middle = Array.from({ length: bins }, (_, b) => 0.5 * (edges[b] + edges[b + 1])), shell = (b) => (4 / 3) * Math.PI * (edges[b + 1] ** 3 - edges[b] ** 3) / volume;
      const dots = profile.samples > 20 ? [0, 1].map((k) => ({ x: middle, y: middle.map((_, b) => (k ? counts[bins + b] / (numbers[0] * numbers[1]) : counts[b] / (0.5 * numbers[0] * (numbers[0] - 1))) / shell(b)), dots: true, tone: k ? MINUS : PLUS })) : [];
      graph.set([...dots, ...lines], { reference: { value: 1, name: '' } });
    },
  },
  cloud: {
    label: 'Charge that can still be felt', key: [...BOTH, ['Debye–Hückel', 'theory']],
    make: () => new LineGraph('Charge within a distance of one ion, together with its own', { xLabel: 'distance, nm', xName: 'nm', yLabel: 'charge inside / own charge', yName: 'of its charge' }),
    fill: (graph, app) => {
      const { frame: { profile, plan }, scene, viewer: { cloud } } = app;
      if (!cloud) return graph.set([]);
      const { kappa } = numbersOf(scene), a = scene.ions.size, around = chargeInCloud(cloud), end = Math.min(0.5 * plan.length, cloud.x.at(-1)), to = cloud.x.findIndex((r) => r >= end), x = Array.from(cloud.x.subarray(0, to)), ions = profile.samples > 20 ? chargeAround(profile) : null;
      graph.set([{ x, y: x.map((r) => ((1 + kappa * r) / (1 + kappa * a)) * Math.exp(-kappa * (r - a))), tone: THEORY, dashed: true }, { x, y: Array.from(around.y.subarray(0, to)), tone: CLOUD }, ...(ions ? [{ x: Array.from(ions.x), y: Array.from(ions.y), dots: true, tone: IONS }] : [])], { reference: { value: 0, name: '' }, marks: [{ x: 1 / kappa, name: 'λ_D' }] });
    },
  },
  profile: {
    label: 'Concentration near the surface', key: [...BOTH, ['strong coupling', 'theory']],
    make: () => new LineGraph('Concentration of the ions against the distance from the surface', { xLabel: 'distance from the surface, nm', xName: 'nm', yLabel: 'mol/l', yName: 'mol/l', logY: true }),
    fill: (graph, app) => {
      const { frame: { profile, plan }, scene, viewer: { cloud } } = app;
      if (cloud?.type !== 'line' || !profile) return graph.set([]);
      const from = surfaceAt(scene), n = cloud.x.length, some = profile.samples > 20, { edges, counts, room } = profile, bins = edges.length - 1, series = [], { mu, sigma, l } = numbersOf(scene), most = Math.max(...cloud.density) / PER_MOLAR, least = Math.max(1e-6 * most, 0.3 * Math.min(...ofKind(cloud.density, 0, n)) / PER_MOLAR);
      const x = Array.from(cloud.x, (r) => r - from), show = (v) => (v > least ? v : NaN);
      if (plan.kind === 'wall' && scene.ions.salt === 0) series.push({ x, y: x.map((r) => show((2 * Math.PI * l * sigma * sigma * Math.exp(-r / mu)) / PER_MOLAR)), tone: THEORY, dashed: true });
      cloud.valences.forEach((z, k) => {
        const only = cloud.valences.length === 1;
        series.push({ x, y: Array.from(ofKind(cloud.density, k, n), (v) => show(v / PER_MOLAR)), tone: only ? CLOUD : z > 0 ? PLUS : MINUS });
        if (some) series.push({ x: Array.from({ length: bins }, (_, b) => 0.5 * (edges[b] + edges[b + 1]) - from), y: Array.from({ length: bins }, (_, b) => show(counts[k * bins + b] / room[b] / PER_MOLAR)), dots: true, tone: only ? IONS : z > 0 ? PLUS : MINUS });
      });
      graph.set(series);
    },
  },
  inside: {
    label: 'Charge balanced within a distance', key: BOTH,
    make: () => new LineGraph('Part of the fixed charge that is balanced by ions within a distance', { yLabel: 'part of the charge', yName: 'of the charge' }),
    fill: (graph, app) => {
      const { frame: { profile, plan }, scene } = app;
      if (!profile) return graph.set([]);
      const from = surfaceAt(scene), rod = plan.kind === 'rod', shift = rod ? 0 : from, line = (which) => { const { x, y } = balance(profile, which);  return { x: Array.from(x, (r) => r - shift), y: Array.from(y) }; };
      const near = nearOf(plan, scene), { xi } = numbersOf(scene), condensed = rod && scene.view.near === 'manning' && xi > 1, salted = plan.ions.length > 1;
      graph.set([...(profile.cloud ? [{ ...line('cloud'), tone: CLOUD }] : []), ...(profile.samples > 20 ? [{ ...line('counts'), dots: true, tone: IONS }] : [])], {
        logX: rod, xLabel: rod ? 'distance from the axis, nm' : plan.kind === 'pair' ? 'distance, nm' : 'distance from the surface, nm', xName: 'nm', least: 0.1,
        marks: plan.kind === 'pair' ? [{ x: plan.l - from, name: 'ℓ_B' }] : condensed ? [{ x: near, name: 'border' }] : near ? [{ x: near - shift, name: '1 nm' }] : [],
        reference: condensed ? { value: manning(xi), name: '1 − 1/ξ' } : salted ? { value: 1, name: 'neutral' } : undefined,
      });
    },
  },
  cost: {
    label: 'What it costs one ion to leave', key: [['plane', 'cloud'], ['rod', 'ions'], ['sphere', 'theory']],
    make: () => new LineGraph('Energy minus entropy of one ion against its distance from the surface', { xLabel: 'distance from the surface, nm', xName: 'nm', yLabel: 'cost, kT', yName: 'kT', logX: true, window: [-16, 40], reference: { value: 0, name: '' } }),
    fill: (graph, app) => {
      const { l, z } = numbersOf(app.scene), a = app.scene.system.kind === 'wall' ? 1 : app.scene.system.radius, sigma = sigmaOf(app.scene), u = 2 * Math.PI * l * sigma * z * a, x = steps(0.1, 1000, 90, true), ratio = (r) => 1 + r / a;
      // The mean of three densities of states would hide the point, so each shape has its own line.
      const line = (shape, strength) => x.map((r) => costOfFreedom[shape](strength, ratio(r)));
      graph.set([{ x, y: line('plane', u), tone: CLOUD }, { x, y: line('rod', u), tone: IONS }, { x, y: line('sphere', 2 * u), tone: THEORY, dashed: true }], { notes: [{ x: 1.3, y: 33, text: 'held back', align: 'right' }, { x: 300, y: -11, text: 'gets away', align: 'right' }] });
    },
  },
  freedom: {
    label: 'Larger and larger cells', scan: 'stay', key: [['plane', 'cloud'], ['rod', 'ions'], ['sphere', 'theory'], ['points: the ions', 'dots']],
    make: () => new LineGraph('Part of the ions within 1 nm of the surface against the size of the cell, for a plane, a rod and a sphere', { xLabel: 'from the surface to the end of the cell, nm', xName: 'nm', yLabel: 'part within 1 nm', yName: 'within 1 nm', logX: true, window: [0, 1], wait: 'Measuring …' }),
    fill: (graph, app) => {
      const results = app.scan.results(app.scene, 'stay'), { system: { kind, cell, radius } } = app.scene, room = kind === 'wall' ? cell : cell - radius;
      graph.set([0, 1, 2].flatMap((g) => { const some = results.filter((r) => r.group === g);  return some.length ? [{ ...smooth(some), tone: g, dashed: g === 2 }, { ...measured(some), tone: g }] : []; }), { marks: [{ x: room, name: 'now' }] });
    },
  },
  pressure: {
    label: 'Pressure and distance', scan: 'pressure', key: [...BOTH, ['strong coupling', 'theory']],
    make: () => new LineGraph('Pressure between two plates against their distance', { xLabel: 'distance, nm', xName: 'nm', yLabel: 'pressure, MPa', yName: 'MPa', logX: true, wait: 'Measuring …', reference: { value: 0, name: '' } }),
    fill: (graph, app) => {
      const { scene } = app, results = app.scan.results(scene, 'pressure'), { l, sigma, z } = numbersOf(scene), unit = megapascal(temperatureOf(scene)), top = 2 * Math.PI * l * sigma * sigma * unit, x = steps(0.1, 5, 60, true);
      graph.set(results.length ? [{ x, y: x.map((d) => unit * strongPressure(l, sigma, z, d)), tone: THEORY, dashed: true }, { x, y: x.map((d) => unit * platesPressure(l, sigma, z, d)), tone: CLOUD }, measured(results, unit)] : [], {
        window: [-1.15 * top, 1.6 * top], marks: [{ x: scene.system.free ? app.frame.status.distance : scene.system.distance, name: 'now' }], notes: [{ x: 3.6, y: 1.25 * top, text: 'push apart', align: 'right' }, { x: 3.6, y: -0.9 * top, text: 'pull together', align: 'right' }],
      });
    },
  },
  force: {
    label: 'Force and distance', scan: 'force', key: BOTH,
    make: () => new LineGraph('Force between two rods, for each nm of length, against the distance of their axes', { xLabel: 'distance of the axes, nm', xName: 'nm', yLabel: 'pN for each nm', yName: 'pN/nm', wait: 'Measuring …', reference: { value: 0, name: '' } }),
    fill: (graph, app) => {
      const { scene } = app, results = app.scan.results(scene, 'force'), unit = 0.01380649 * (temperatureOf(scene) + 273.15);
      graph.set(results.length ? [smooth(results, unit), measured(results, unit)] : [], { window: [-20, 40], marks: [{ x: scene.system.free ? app.frame.status.distance : scene.system.distance, name: 'now' }], notes: [{ x: 4.6, y: 32, text: 'push apart', align: 'right' }, { x: 4.6, y: -15, text: 'pull together', align: 'right' }] });
    },
  },
  apart: {
    label: 'How far apart they are', key: BOTH,
    make: () => new LineGraph('Distance of the two plates or rods against the number of sweeps', { xLabel: 'sweeps', xName: 'sweeps', yLabel: 'distance, nm', yName: 'nm', wait: 'Press Run to record' }),
    fill: (graph, app) => graph.set([{ ...app.history.column('cloud'), tone: CLOUD }, { ...app.history.column('ions'), tone: IONS }], { window: [0, 1.05 * Math.max(1, ...app.history.rows.flatMap((r) => [r.cloud || 0, r.ions || 0]))] }),
  },
  size: {
    label: 'Size of the chain', key: [['screened forces', 'cloud'], ['with ions', 'ions']],
    make: () => new LineGraph('Size of the chain against the number of sweeps', { xLabel: 'sweeps', xName: 'sweeps', yLabel: 'size, nm', yName: 'nm' }),
    fill: (graph, app) => graph.set([{ ...app.history.column('cloud'), tone: CLOUD }, { ...app.history.column('ions'), tone: IONS }], { window: [0, 1.1 * Math.max(1, ...app.history.rows.flatMap((r) => [r.cloud || 0, r.ions || 0]))] }),
  },
  sizes: {
    label: 'Size and salt', scan: 'sizes', key: [['screened forces', 'cloud'], ['with ions', 'ions']],
    make: () => new LineGraph('Mean size of the chain against the concentration of salt', { xLabel: 'salt, mol/l', xName: 'mol/l', yLabel: 'size, nm', yName: 'nm', logX: true, wait: 'Measuring …' }),
    fill: (graph, app) => {
      const results = app.scan.results(app.scene, 'sizes'), some = results.filter((r) => Number.isFinite(r.other));
      graph.set(some.length > 1 ? [{ x: some.map((r) => r.x), y: some.map((r) => r.other), tone: CLOUD }, measured(results)] : [], { window: [0, 1.15 * Math.max(1, ...some.map((r) => r.other))], marks: [{ x: app.scene.ions.salt, name: 'now' }] });
    },
  },
};
export const recordOf = (frame) => {
  const { status: s, plan } = frame, row = { sweeps: s.sweeps, energy: s.energy };
  if (plan.kind === 'chain') Object.assign(row, { cloud: sizeOf(frame.other, plan.beads), ions: sizeOf(frame.places, plan.beads) });
  else if (Number.isFinite(s.other.distance)) Object.assign(row, { cloud: s.other.distance, ions: s.distance });
  else Object.assign(row, { cloud: NaN, ions: NaN });
  return row;
};

/** Fills a graph, if there is data for it */
export const fillGraph = (spec, graph, app) => (app.current ? spec.fill(graph, app) : graph.set([]));
/** Drawn shapes cannot show all graphs if there are no ions. */
export const graphsFor = (scene) => (scene.system.hold === 'potential' ? [] : graphsOf(scene).map((key) => [key, GRAPHS[key]]));
