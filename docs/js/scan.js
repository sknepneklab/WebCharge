// Works on one curve in the background: many small systems, one after the other. Each round makes all averages better.

import createWebCharge from '../engine/webcharge.mjs';
import { SCANS, pointOf } from './scans.js';
import { System } from './system.js';

export class Scan {
  constructor(engine, scene, name) {
    this.engine = engine;
    this.scene = scene;
    this.spec = SCANS[name];
    this.both = name === 'stay';                       // the bins of the ions are needed to count the cloud
    this.points = this.spec.points(scene).map((p) => ({ ...p, system: null, sweeps: 0, mean: NaN, error: Infinity, cloud: NaN }));
  }

  /** One more point of the equation. Returns false when all are done. */
  equation() {
    const point = this.spec.cloud && this.points.find((p) => Number.isNaN(p.cloud));
    if (!point) return false;
    if (this.both) {
      this.#make(point);
      point.cloud = this.spec.cloud(point.system);
      return true;
    }
    const system = new System(this.engine, pointOf(this.scene, point), 'cloud');
    point.cloud = this.spec.cloud(system);
    system.delete();
    return true;
  }

  #make(point) { point.system ??= new System(this.engine, pointOf(this.scene, point), this.both ? 'both' : 'ions'); }

  /** Go on with the point that needs it most, for about so many ms. */
  step(ms) {
    const point = this.points.reduce((a, b) => (b.sweeps < 600 && b.sweeps < a.sweeps ? b : a.sweeps < 600 ? a : b.error > a.error ? b : a));
    this.#make(point);
    const start = performance.now();
    do {
      point.system.run(50);
      point.sweeps += 50;
    } while (performance.now() - start < ms);
    const [mean, error] = this.spec.read(point.system);
    Object.assign(point, { mean, error: Number.isFinite(error) ? error : Infinity });
    if (this.spec.also) [point.other, point.otherError] = this.spec.also(point.system);
  }

  get finished() { return this.points.every((p) => p.error < this.spec.enough || p.sweeps > 40000); }
  get results() { return this.points.map(({ x, group = 0, mean, error, cloud, other, otherError, sweeps }) => ({ x, group, mean, error, cloud, other, otherError, sweeps })); }

  delete() { for (const p of this.points) p.system?.delete(); }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let engine = null, scan = null, key = '', timer = 0, wish = null;
  const work = () => {
    try {
      const before = performance.now();
      while (performance.now() - before < 50 && scan.equation());
      if (performance.now() - before < 50 && !scan.finished) scan.step(40);
      postMessage({ key, results: scan.results, finished: scan.finished });
      if (!scan.finished) timer = setTimeout(work, 20);
    } catch (error) {
      postMessage({ key, results: [], finished: true, problem: error.message });
    }
  };
  const obey = () => {
    clearTimeout(timer);
    if (!engine || !wish || wish.stop) return;
    if (wish.key !== key) {
      scan?.delete();
      scan = new Scan(engine, wish.scene, wish.name);
      key = wish.key;
    }
    work();
  };
  // The first message can come before the engine is there, so listen first.
  onmessage = ({ data }) => {
    wish = data;
    obey();
  };
  engine = await createWebCharge();
  obey();
}
