// The page's side of js/scan.js. It calculates only while a graph with the results can be seen. Curves that are finished are kept.

import { keyOf } from './scans.js';
import { clone } from './scene.js';

const KEPT = 12;

export class ScanClient {
  constructor(onResults) {
    this.kept = new Map();
    this.key = '';
    this.running = false;
    this.onResults = onResults;
  }

  /** The points of a curve, as far as they are known: [{ x, mean, error, cloud }] */
  results(scene, name) { return this.kept.get(keyOf(scene, name))?.results ?? []; }

  want(scene, name) {
    const key = keyOf(scene, name);
    if (this.kept.get(key)?.finished) return this.stop();
    if (this.running && key === this.key) return;
    this.key = key;
    this.running = true;
    this.worker ??= this.#start();
    this.worker.postMessage({ key, name, scene: clone({ ...scene, saved: null }) });
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this.worker.postMessage({ stop: true });
  }

  #start() {
    const worker = new Worker(new URL('./scan.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      this.kept.delete(data.key);
      this.kept.set(data.key, data);
      if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value);
      if (data.key !== this.key) return;
      if (data.finished) this.running = false;
      this.onResults();
    };
    return worker;
  }
}
