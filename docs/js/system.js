// One system in two ways: the ions themselves, and the equation of Poisson and Boltzmann. The worker has one, the background has many, and
// so do the tests.

import { changes, plan } from './build.js';
import { reachOf } from './scene.js';
import { platesPressure } from './theory.js';

export const check = (problem) => { if (problem) throw new Error(problem); };
const DISTANCES = 12;                                  // of two rods, at which the equation is solved before they are let go

/** Integral of a list of values over x, from the first place to each */
function sums(x, y) {
  const out = [0];
  for (let i = 1; i < x.length; i++) out.push(out[i - 1] + 0.5 * (y[i] + y[i - 1]) * (x[i] - x[i - 1]));
  return out;
}
export function between(x, y, at) {
  let k = 0;
  while (k + 2 < x.length && x[k + 1] < at) k++;
  const f = (at - x[k]) / (x[k + 1] - x[k]);
  return (1 - f) * y[k] + f * y[k + 1];
}

export class System {
  /** engine: the WebAssembly module. only: 'ions' or 'cloud', if only one of both is needed */
  constructor(engine, scene, only = 'both') {
    this.engine = engine;
    this.scene = scene;
    this.only = only;
    this.version = 0;                                  // of the cloud. The page gets it only if it is new
    this.sim = this.chain = this.grid = null;
    try {
      this.plan = plan(scene);
      this.#solve();
      if (only !== 'cloud') this.#fill(scene.saved);
      this.release(scene.system.free);
    } catch (error) {
      this.delete();
      throw error;
    }
  }

  delete() {
    for (const part of [this.sim, this.chain, this.grid]) part?.delete();
    this.sim = this.chain = this.grid = null;
  }

  // ------------------------------------------------------------------------------------------------------------- the ions

  #simulation(setup) {
    const sim = new this.engine.Simulation(), problem = sim.make(setup);
    if (!problem) return sim;
    sim.delete();
    throw new Error(problem);
  }

  #fill(saved) {
    const { setup } = this.plan;
    if (setup) this.sim = this.#simulation(setup);
    if (this.plan.equation.type === 'chain') this.chain = this.#simulation(this.plan.equation.setup);
    if (!saved || !this.sim) return;
    if (saved.distance && Math.abs(saved.distance - this.sim.distance()) > 1e-9) check(this.sim.stretch(saved.distance));
    check(this.sim.place(saved.places));
  }

  /** Make as many sweeps. */
  run(sweeps) {
    this.sim?.run(sweeps);
    this.chain?.run(sweeps);
    if (this.free) this.#wander(2 * sweeps);
  }

  forget(sweeps = 0) {
    this.sim?.settle(sweeps);
    this.chain?.settle(sweeps);
  }

  // --------------------------------------------------------------------------------------------------------- the equation

  /** Solve the equation for the present plan. */
  #solve(distance = null) {
    const e = this.plan.equation;
    if (this.only === 'ions' && this.plan.kind !== 'drawn') return;
    this.version++;
    if (e.type === 'chain') return;
    if (e.type === 'line') {
      const r = this.engine.radial(e.shape, e.from, distance ?? e.to, e.l, e.inner, e.outer, e.ions, e.reservoir, e.alone, 800);
      check(r.error);
      this.cloud = { type: 'line', shape: e.shape, x: r.x, potential: r.potential, density: r.density, inside: r.inside, pressure: r.pressure, area: e.area, valences: e.ions.map(([z]) => z), distance: distance ?? e.to };
      return;
    }
    const n = this.free && e.coarse ? e.coarse : e.n;
    if (this.grid?.squares !== n) {
      this.grid?.delete();
      this.grid = new this.engine.Grid();
      this.grid.squares = n;
      check(this.grid.make(n, e.side, e.l, e.round, e.cell));
    }
    const { grid } = this;
    grid.bjerrum(e.l);
    if (e.reservoir) check(grid.ions(e.ions, true));
    check(grid.shapes(distance === null ? e.strokes : e.strokes.map((s) => ({ ...s, points: [Math.sign(s.points[0]) * 0.5 * distance, 0] })), e.held));
    if (this.plan.finish) this.#count();
    const { equation } = this.plan;
    if (!e.reservoir) check(grid.ions(equation.ions, false));
    check(this.plan.alone ? grid.alone() : grid.solve());
    this.cloud = {
      type: 'plane', n, side: e.side, cell: e.cell, round: e.round, potential: Float32Array.from(grid.potential()), density: equation.ions.map((_, k) => Float32Array.from(grid.density(k))), owner: grid.owner(), away: grid.away(), open: grid.open(),
      valences: equation.ions.map(([z]) => z), forces: e.alone ? [] : e.strokes.map((_, k) => grid.force(k)), charges: e.strokes.map((_, k) => grid.charge(k)), across: this.plan.kind === 'rods' ? grid.across() : null, distance: distance ?? this.plan.gap,
    };
  }

  /** How many ions drawn shapes need, and the field of the shapes for the ions */
  #count() {
    const { grid, plan: { equation: e, finish, setup } } = this, lines = e.strokes.map((_, k) => grid.charge(k)), sum = lines.reduce((a, b) => a + b, 0), all = lines.reduce((a, b) => a + Math.abs(b), 0);
    check(grid.ions([[1, 0]], false));                 // so that the grid knows the cell
    if (!(all > 0)) throw new Error('These shapes have no charge.');
    const next = finish(Math.abs(sum) < 1e-9 * all ? 0 : sum, all, grid.room());
    next.setup = { ...setup, ...next.setup, potential: grid.bare(), open: grid.open(), away: grid.away() };
    this.plan = { ...next, finish };
  }

  /** The number of ions of the cloud in the bins of the simulation, one kind after the other */
  #inBins(edges) {
    const { cloud, plan: { length } } = this, bins = edges.length - 1, kinds = cloud.valences.length, out = new Float64Array(kinds * bins), room = new Float64Array(bins);
    if (cloud.type === 'line') {
      const { x, inside, area, shape } = cloud, n = x.length, ball = (r) => (shape === 0 ? area * r : shape === 1 ? area * Math.PI * r * r : (4 / 3) * Math.PI * r ** 3);
      for (let k = 0; k < kinds; k++) {
        const list = inside.subarray(k * n, (k + 1) * n);
        let i = 0, last = 0;
        for (let b = 0; b < bins; b++) {
          const at = Math.min(edges[b + 1], x[n - 1]);
          while (i + 2 < n && x[i + 1] < at) i++;
          const f = Math.max(0, Math.min(1, (at - x[i]) / (x[i + 1] - x[i]))), now = area * ((1 - f) * list[i] + f * list[i + 1]);
          out[k * bins + b] = now - last;
          last = now;
          room[b] = ball(edges[b + 1]) - ball(edges[b]);
        }
      }
      return { cloud: out, room };
    }
    const { n, side, away, open, density } = cloud, h2 = (side / n) ** 2 * length, step = edges[bins] / bins, even = Math.abs(edges[1] - edges[0] - step) < 1e-9 * step;
    for (let i = 0; i < away.length; i++) {
      if (!(open[i] > 0)) continue;
      const r = Math.max(0, away[i]);
      let b = even ? Math.floor(r / step) : 0;
      if (!even) { let low = 0, high = bins;  while (high - low > 1) { const m = (low + high) >> 1;  if (edges[m] <= r) low = m;  else high = m; }  b = low; }
      if (b >= bins) b = bins - 1;
      room[b] += open[i] * h2;
      for (let k = 0; k < kinds; k++) out[k * bins + b] += density[k][i] * h2;
    }
    return { cloud: out, room };
  }

  /** Where the ions are, counted in bins, for both pictures: { edges, counts, cloud, room, valences, samples } */
  profile() {
    const { sim, plan: { kind, ions } } = this;
    if (!sim) return null;
    const edges = sim.edges();
    if (!edges.length) return null;
    if (this.bins?.version !== this.version || this.bins.edges[1] !== edges[1] || this.bins.edges.at(-1) !== edges.at(-1)) this.bins = { version: this.version, edges, ...(kind === 'salt' || kind === 'chain' || !this.cloud ? {} : this.#inBins(edges)) };
    return { edges, counts: sim.counts(), cloud: this.bins.cloud, room: this.bins.room, valences: ions.map(([z]) => z), numbers: ions.map(([, n]) => n), samples: sim.samples() };
  }

  // -------------------------------------------------------------------------------------------- things that move by themselves

  /** Let two plates or rods go, or hold them. In both pictures the same rule moves them. */
  release(free) {
    const moving = free && !!this.sim;
    if (this.sim && (moving || this.free)) check(this.sim.release(moving, ...reachOf(this.scene)));
    this.free = moving && !this.plan.alone;
    this.apart = this.free ? this.apart : null;
    if (!this.free) return;
    // What the cloud does to plates or rods at each distance, and the energy that belongs to it (free energy: it knows the entropy)
    const [low, high] = reachOf(this.scene), { kind, length, l, z } = this.plan, now = this.sim.distance();
    if (this.apart?.key !== `${kind} ${l} ${z}`) {
      const count = kind === 'plates' ? 80 : DISTANCES, x = Array.from({ length: count }, (_, i) => (kind === 'plates' ? low * (high / low) ** (i / (count - 1)) : low + (high - low) * (i / (count - 1)) ** 1.7));
      const force = kind === 'plates' ? x.map((d) => platesPressure(l, this.scene.system.sigma, z, d) * length * length) : x.map((d) => { this.#solve(d);  return this.cloud.across * length; });
      // The force of rods falls quickly, so it is the logarithm that changes evenly.
      const fine = Array.from({ length: 400 }, (_, i) => low + ((high - low) * i) / 399), smooth = fine.map((d) => Math.exp(between(x, force.map((f) => Math.log(Math.max(1e-9, f))), d)));
      this.apart = { key: `${kind} ${l} ${z}`, x: fine, energy: sums(fine, smooth).map((e) => -e), slide: kind === 'plates' ? 0.1 : 0.25 };
    }
    this.apart.distance = Math.min(high, Math.max(low, now));
    this.apart.random = 12345;
    this.#solve(this.apart.distance);
  }

  #even() {
    this.apart.random = (Math.imul(this.apart.random, 1664525) + 1013904223) >>> 0;
    return this.apart.random / 4294967296;
  }

  /** The rule of Metropolis for the plates or rods in the cloud */
  #wander(tries) {
    const { apart, plan: { kind } } = this, [low, high] = reachOf(this.scene), from = apart.distance;
    for (let k = 0; k < tries; k++) {
      const old = apart.distance, step = apart.slide * (2 * this.#even() - 1), now = kind === 'plates' ? old * Math.exp(step) : old + step;
      if (now < low || now > high) continue;
      const cost = between(apart.x, apart.energy, now) - between(apart.x, apart.energy, old) - (kind === 'plates' ? Math.log(now / old) : 0);
      if (cost <= 0 || this.#even() < Math.exp(-cost)) apart.distance = now;
    }
    if (Math.abs(apart.distance - from) > 1e-9) this.stale = true;
  }

  /** Bring the cloud up to date, if its plates or rods have moved. */
  refresh() {
    if (!this.stale || !this.apart) return;
    this.stale = false;
    this.#solve(this.apart.distance);
  }

  // ----------------------------------------------------------------------------------------------------------- new settings

  /** Go over to other settings. Returns false if this needs a new start. */
  adapt(scene) {
    const what = this.plan.kind === 'drawn' ? null : changes(this.scene, scene);
    if (!what) return false;
    const next = plan(scene), before = this.sim.distance();
    if (what.medium) {
      check(this.sim.bjerrum(next.l));
      if (this.chain) return false;                    // the screening is different as well
    }
    const size = next.gap ?? next.cell, caught = this.free && !scene.system.free;
    if (caught) {                                      // from now on they are held, at the distance that the scene says
      check(this.sim.release(false, ...reachOf(scene)));
      this.free = this.stale = false;
    }
    if ((what.size || caught) && !this.free && Math.abs(size - before) > 1e-12) check(this.sim.stretch(size));
    this.scene = scene;
    this.plan = next;
    if (what.medium || what.size || caught) {
      this.grid?.delete();
      this.grid = null;
      this.apart = null;
      if (!scene.system.free) this.#solve();
      this.forget(200);
    }
    if (scene.system.free !== this.free || (this.free && !this.apart)) this.release(scene.system.free);
    return true;
  }

  // --------------------------------------------------------------------------------------------------------- what can be seen

  get status() {
    const { sim, chain } = this;
    return {
      sweeps: sim?.sweeps() ?? 0, settling: sim?.settling() ?? 0, energy: sim?.energy() ?? NaN, distance: sim?.distance() ?? NaN, taken: sim ? [...sim.taken()] : [], averages: sim?.averages() ?? {},
      other: this.apart ? { distance: this.apart.distance } : chain ? { averages: chain.averages(), energy: chain.energy() } : {},
    };
  }
}
