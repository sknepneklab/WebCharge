// Systems for the tests, made from scenes in the same way as on the page. Mostly copied from WebDefects.

import { setImmediate } from 'node:timers';
import createWebCharge from '../docs/engine/webcharge.mjs';
import { FORMAT, KINDS, VERSION, readScene, withSettings } from '../docs/js/scene.js';
import { System } from '../docs/js/system.js';

export const engine = await createWebCharge();

/** A scene from a few settings: { 'system.kind': 'rod', ... } on top of another scene, in the same way as the buttons of a guide. The kind
 *  brings its usual settings. */
export function sceneOf(set = {}, base = null) {
  const start = readScene({ format: FORMAT, version: VERSION, ...(base ?? {}) }), kind = set['system.kind'], some = (group, values = {}) => Object.fromEntries(Object.entries(values).map(([k, v]) => [`${group}.${k}`, v]));
  return withSettings(start, { ...(kind && !base ? { ...some('system', KINDS[kind].usual), ...some('ions', KINDS[kind].ions) } : {}), ...set });
}

/** only: 'ions' leaves out the equation of Poisson and Boltzmann */
export const systemOf = (set, base, only) => new System(engine, sceneOf(set, base), only);
/** A system that has run. The first tenth is not counted, but at least 300 sweeps. */
export function ranOf(set, sweeps, base) {
  const system = systemOf(set, base);
  system.run(Math.max(300, Math.round(sweeps / 10)));
  system.forget();
  system.run(sweeps);
  return system;
}

/** The page's worker, without a page. send() answers like the page's engine client. Every frame counts as drawn. */
export async function startWorker(file) {
  const pending = new Map();
  let next = 1, frame = null, frames = 0, ready, listener = () => {};
  const started = new Promise((resolve) => { ready = resolve; });
  globalThis.postMessage = (data) => {
    if (data.type === 'ready') ready();
    else if (data.type === 'frame') {
      frame = data;
      frames++;
      listener(data);
      setImmediate(() => onmessage({ data: { type: 'drawn' } }));
    } else {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(new Error(data.error));
      else resolve(data.value);
    }
  };
  globalThis.onmessage = null;
  await import(`../docs/js/${file}`);
  await started;
  const send = (type, payload) => new Promise((resolve, reject) => {
    pending.set(next, { resolve, reject });
    onmessage({ data: { type, id: next++, payload: structuredClone(payload) } });
  });
  const until = async (condition, seconds = 30) => {
    for (const start = performance.now(); !condition(frame); await new Promise((r) => { setTimeout(r, 1); })) if (performance.now() - start > 1000 * seconds) throw new Error('this took too long');
    return frame;
  };
  return { send, until, listen(f) { listener = f; }, get frame() { return frame; }, get frames() { return frames; } };
}

let failed = 0, passed = 0;
export function ok(condition, what) {
  if (condition) passed++;
  else {
    failed++;
    console.log(`  FAILED ${what}`);
  }
}
export const near = (a, b, within, what) => ok(Math.abs(a - b) <= within, `${what}: ${a} instead of ${b}`);

/** groups: { name: function }. Runs those named on the command line, or all. */
export async function runGroups(groups) {
  const wanted = process.argv.slice(2);
  for (const name of wanted) ok(groups[name], `there is a group ${name}`);
  for (const [name, run] of Object.entries(groups)) {
    if (wanted.length && !wanted.includes(name)) continue;
    const before = failed;
    try { await run(); } catch (error) { ok(false, `${name}: ${error.stack || error}`); }
    console.log(`${failed === before ? 'ok     ' : 'FAILED '} ${name}`);
  }
  console.log(`${passed} checks passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
