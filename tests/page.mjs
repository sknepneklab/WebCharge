// The parts of the page that work without a page: scenes, examples, files, formulas, and both workers with all their commands.
// The way it is organised is copied from WebDefects.
//
//   node tests/page.mjs [group ...]

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { EXAMPLES } from '../docs/examples/index.js';
import { balance, nearOf, valueAt } from '../docs/js/readouts.js';
import { REFERENCES } from '../docs/js/references.js';
import { Scan } from '../docs/js/scan.js';
import { SCANS, keyOf } from '../docs/js/scans.js';
import { GROUPS, KINDS, SALTS, clone, defaultScene, isMixed, numbersOf, readScene, reachOf, withSettings } from '../docs/js/scene.js';
import { costOfFreedom, hueckel, manning, platesPressure, rodInCell, strongPressure, wallDensity, wallPotential } from '../docs/js/theory.js';
import { GRAPHS, graphsFor } from '../docs/js/ui/graphs.js';
import { engine, near, ok, ranOf, runGroups, sceneOf, startWorker, systemOf } from './common.mjs';

const refusedBy = (promise) => promise.then(() => '', (error) => error.message);
const refused = (action) => { try { action(); } catch (error) { return error.message || String(error); } return ''; };
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
let shared = null;
/** The worker that owns the engine. Only one worker fits into one process. */
const owner = async () => (shared ??= await startWorker('worker.js'));
const triesOf = (e) => e.guide.sections.flatMap((s) => s.tries ?? []);
/** Scenes of an example: at the start, and after each button of its guide, one after the other as on the page */
function* scenesOf(e) {
  let scene = sceneOf({}, e.scene);
  yield ['the start', scene];
  for (const t of triesOf(e)) yield [t.label, scene = sceneOf(t.set ?? {}, scene)];
}
const all = (list) => [...list].every(Number.isFinite);

/** Every button of some guides makes a system with two pictures that agree about the number of ions. */
async function buttons(from, to) {
  const { send } = await owner(), worker = shared;
  let cloud = null;
  worker.listen((frame) => { if (frame.cloud !== undefined) cloud = frame.cloud; });
  for (const e of EXAMPLES.slice(from, to)) for (const [label, scene] of scenesOf(e)) {
    const name = `${e.id}, ${label}`, problem = await refusedBy((async () => { await send('create', { scene });  await send('step', { sweeps: 20 }); })()), { frame } = worker;
    ok(!problem, `${name}: ${problem}`);
    ok(frame.plan.kind === scene.system.kind, `${name}: the frame fits`);
    ok(scene.view.graph === 'none' || KINDS[scene.system.kind].graphs.includes(scene.view.graph), `${name}: the graph ${scene.view.graph} fits`);
    if (scene.system.hold === 'potential') { ok(!frame.places && cloud.forces.length === scene.shapes.length, `${name}: only the cloud`);  continue; }
    const { places, kinds, plan: { ions }, profile } = frame, many = ions.reduce((sum, [, n]) => sum + n, 0);
    ok(places.length === 3 * (many + (frame.plan.beads ?? 0)) && all(places) && kinds.length === places.length / 3, `${name}: ${places.length / 3} ions`);
    ok(Number.isFinite(frame.status.energy), `${name}: energy`);
    if (!profile?.cloud || scene.system.free) continue;                          // two plates that are free are not equally far apart in both pictures
    const bins = profile.edges.length - 1, sum = (list, k) => list.subarray(k * bins, (k + 1) * bins).reduce((a, b) => a + b, 0);
    ions.forEach(([z, n], k) => { near(sum(profile.cloud, k), n, 0.01 * n, `${name}: ions z = ${z} of the cloud`);  if (profile.samples) near(sum(profile.counts, k), n, 1e-6 * n, `${name}: ions z = ${z}`); });
  }
}

await runGroups({
  texts() {
    ok(new Set(EXAMPLES.map((e) => e.id)).size === EXAMPLES.length, 'examples have different names');
    for (const e of EXAMPLES) {
      ok(!refused(() => [...scenesOf(e)]), `${e.id}: ${refused(() => [...scenesOf(e)])}`);
      ok(e.label && e.guide.intro && e.scene.system.kind === (e.id === 'shapes' || e.id === 'manning' ? 'rod' : e.id === 'free' ? 'drawn' : e.id), `${e.id}: a name and a first sentence`);
      for (const { title, body = [], list = [], tries = [] } of e.guide.sections) ok(title && body.length + list.length + tries.length > 0, `${e.id}: a section with content`);
      const marks = JSON.stringify(e.guide);
      for (const tag of ['b', 'i', 'sub', 'sup', 'a']) ok((marks.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length === (marks.match(new RegExp(`</${tag}>`, 'g')) ?? []).length, `${e.id}: <${tag}> is closed`);
    }
    // A guide only names what is on the page.
    const read = (path) => readFileSync(new URL(`../docs/js/${path}`, import.meta.url), 'utf8');
    const names = `${read('ui/panels.js')}${read('tools/index.js')}${Object.values(GRAPHS).map((g) => g.label ?? '').join()}`, guides = JSON.stringify(EXAMPLES);
    for (const [, name] of guides.matchAll(/(?:tool|graph|panel) <b>([^<]+)<\/b>/g)) ok(names.includes(name), `there is a "${name}"`);
    ok(/id: 'draw'.*key: 'd'/s.test(names) && /id: 'move'.*key: 'm'/s.test(names) && /'charge', 'charge', '[^']+', 'c'/.test(names) && /'erase', 'erase', '[^']+', 'e'/.test(names) && /id: 'pick'.*key: 'i'/s.test(names), 'the keys of the tools');
  },

  references() {
    const used = new Set(EXAMPLES.flatMap((e) => e.guide.references ?? [])), panels = readFileSync(new URL('../docs/js/ui/panels.js', import.meta.url), 'utf8');
    for (const key of used) ok(REFERENCES[key], `the reference ${key}`);
    for (const [key, [text, link]] of Object.entries(REFERENCES)) {
      ok(text.length > 40 && (link === undefined || link === null || /^10\.\d{4,}\/|^https:/.test(link)), `reference ${key}`);
      ok(used.has(key) || panels.includes(`'${key}'`) || /Object\.(keys|entries|values)\(REFERENCES\)/.test(panels), `${key} is named somewhere`);
    }
  },

  async buttons_1() { await buttons(0, 4); },
  async buttons_2() { await buttons(4, 7); },
  async buttons_3() { await buttons(7, 99); },

  order() {                                                  // what a button makes does not depend on what was pressed before
    for (const e of EXAMPLES) {
      const first = sceneOf({}, e.scene), pressed = triesOf(e).filter((t) => Object.keys(t.set ?? {}).length > 2), wrong = new Set();
      for (const b of pressed) for (const a of triesOf(e)) {
        const x = withSettings(first, b.set), y = withSettings(withSettings(first, a.set ?? {}), b.set), { kind } = x.system;
        // These do nothing, or are only a way of looking
        const idle = new Set(['view.right', 'view.near', ...(isMixed(x) ? [] : ['ions.kind', 'ions.size']), ...(kind === 'rod' ? ['system.charge'] : kind === 'sphere' ? ['system.spacing', 'system.amount'] : ['system.charge', 'system.spacing', 'system.radius']), ...(['wall', 'plates'].includes(kind) ? [] : ['system.sigma']), ...(x.medium.solvent === 'water' ? [] : ['medium.temperature']), ...(x.view.graph === 'none' ? [] : [])]);
        for (const g of GROUPS) for (const k of Object.keys(x[g])) if (!idle.has(`${g}.${k}`) && x[g][k] !== y[g][k]) wrong.add(`"${b.label}" after "${a.label}": ${g}.${k}`);
      }
      ok(!wrong.size, `${e.id}: ${[...wrong].slice(0, 3)}`);
    }
  },

  theory() {                                                 // the formulas that are drawn into the graphs
    const l = 0.7158, sigma = 0.94;
    for (const z of [1, 3]) {
      const mu = 1 / (2 * Math.PI * z * l * sigma);
      for (const d of [0.1, 0.5, 3]) { const p = platesPressure(l, sigma, z, d), k = Math.sqrt(2 * Math.PI * z * z * l * p);  near(k * Math.tan(0.5 * k * d) * mu, 1, 1e-6, `plates, z = ${z}, ${d} nm: k tan(k d / 2) = 1 / μ`); }
      near(strongPressure(l, sigma, z, 2 * mu), 0, 1e-12, 'strong coupling: balance at 2 μ');
      // All ions of a wall: the sum of the density up to x is σ/z x / (x + μ)
      let sum = 0;
      for (let i = 0; i < 4000; i++) sum += wallDensity(l, sigma, z, ((i + 0.5) * 2) / 4000) * (2 / 4000);
      near(sum, ((sigma / z) * 2) / (2 + mu), 2e-3, `one wall, z = ${z}: ions within 2 nm`);
    }
    // The potential of a wall with salt fulfils its equation, and has the right slope at the wall
    const c = 0.0602, step = 1e-3, psi = (x) => wallPotential(l, sigma, c, x);
    for (const x of [0.1, 0.5, 2]) near((psi(x + step) - 2 * psi(x) + psi(x - step)) / step ** 2 / (8 * Math.PI * l * c * Math.sinh(psi(x))), 1, 2e-3, `wall with salt, x = ${x}`);
    near((psi(1e-6) - psi(0)) / 1e-6 / (4 * Math.PI * l * sigma), 1, 1e-3, 'wall with salt: slope at the wall');
    for (const [xi, ratio] of [[4.2, 10], [1.05, 30], [12.6, 1000]]) {
      const { far, inside } = rodInCell(xi, ratio);
      near(inside(1), 0, 1e-6, `rod, ξ = ${xi}: nothing inside the rod`);
      near(inside(ratio), 1, 1e-6, `rod, ξ = ${xi}: everything inside the cell`);
      near(inside(far), manning(xi), 1e-9, `rod, ξ = ${xi}: 1 - 1/ξ inside the border`);
    }
    near(hueckel(l, 1, 1, 0.4, 0.4), l / 0.4 / 1.4, 1e-12, 'Debye and Hückel at contact');
    for (const f of Object.values(costOfFreedom)) ok(f(4, 1) === 0, 'at the surface it costs nothing');
  },

  /** Settings that are changed while the ions stay lead to the same cloud as a new start. */
  adapt() {
    const cases = [
      [{ 'system.kind': 'plates' }, { 'system.distance': 0.7 }], [{ 'system.kind': 'rods' }, { 'system.distance': 2.6 }], [{ 'system.kind': 'wall' }, { 'system.cell': 9 }], [{ 'system.kind': 'rod' }, { 'system.cell': 25 }],
      [{ 'system.kind': 'sphere' }, { 'medium.solvent': 'ethanol' }], [{ 'system.kind': 'wall' }, { 'medium.temperature': 80 }], [{ 'system.kind': 'pair' }, { 'medium.solvent': 'oil' }], [{ 'system.kind': 'salt' }, { 'medium.temperature': 60 }],
      [{ 'system.kind': 'wall' }, { 'ions.valence': 3 }], [{ 'system.kind': 'rod' }, { 'system.spacing': 0.5 }],
    ];
    let kept = 0;
    for (const [set, more] of cases) {
      const name = `${set['system.kind']}, ${Object.keys(more)}`, base = sceneOf(set), next = sceneOf(more, base), system = systemOf({}, base);
      system.run(50);
      if (system.adapt(next)) {
        kept++;
        const fresh = systemOf({}, next), p = system.profile(), q = fresh.profile();
        if (p?.cloud && q?.cloud) near(valueAt(balance(p, 'cloud'), 0.5 * p.edges.at(-1)), valueAt(balance(q, 'cloud'), 0.5 * p.edges.at(-1)), 2e-3, `${name}: the same cloud`);
        near(system.plan.l, fresh.plan.l, 1e-12, `${name}: the Bjerrum length`);
        near(system.sim.energy(), system.sim.total(), 1e-3 + 1e-6 * Math.abs(system.sim.total()), `${name}: the energy is that of the new system`);
        system.run(50);
        near(system.sim.energy(), system.sim.total(), 1e-3 + 1e-6 * Math.abs(system.sim.total()), `${name}: and it stays right`);
        fresh.delete();
      }
      system.delete();
    }
    ok(kept >= 6, `${kept} of ${cases.length} changes keep the ions`);
  },

  async running() {
    const { send, until } = await owner(), worker = shared, status = () => worker.frame.status;
    const scene = sceneOf({ 'system.kind': 'sphere', 'method.speed': 5 });
    await send('create', { scene });
    ok(!worker.frame.running && status().sweeps === 0, 'it waits at the start');
    await send('run');
    await until((f) => f.status.sweeps >= 50);
    await send('settings', { scene: sceneOf({ 'medium.temperature': 50 }, scene) });
    ok(worker.frame.running, 'new settings do not stop it');
    await send('settings', { scene: sceneOf({ 'ions.valence': 2 }, scene) });
    ok(worker.frame.running && worker.frame.plan.ions[0].join() === '2,30', 'nor does a new system');
    const { sweeps } = status();
    await until((f) => f.status.sweeps > sweeps + 20);
    await send('pause');
    const now = status().sweeps;
    await pause(60);
    ok(status().sweeps === now, 'pause');
    await send('step', { sweeps: 7 });
    ok(status().sweeps === now + 7 && !worker.frame.running, 'a few sweeps');
    // How fast it runs has no influence on where it gets to.
    const ends = [];
    for (const speed of [1, 40]) {
      await send('create', { scene: sceneOf({ 'method.speed': speed }, scene) });
      for (let k = 0; k < 200 / speed; k++) await send('step', { sweeps: speed });
      ends.push(status().energy);
    }
    ok(ends[0] === ends[1], 'the pace');
    // While plates move, the cloud follows them.
    await send('create', { scene: sceneOf({ 'system.kind': 'rods', 'system.free': true, 'method.speed': 50 }) });
    const { distance } = status().other;
    await send('step', { sweeps: 400 });
    ok(status().other.distance !== distance && status().distance !== distance, 'two rods move in both pictures');
    // Caught again: both pictures have the distance that the settings say, as after a new start
    for (const kind of ['rods', 'plates']) {
      const free = sceneOf({ 'system.kind': kind, 'system.free': true, 'system.amount': 48, 'method.speed': 50 }), held = sceneOf({ 'system.free': false }, free), key = kind === 'rods' ? 'across' : 'pressure';
      let cloud = null;
      worker.listen((frame) => { if (frame.cloud) cloud = frame.cloud; });
      await send('create', { scene: held });
      const want = cloud[key];
      await send('settings', { scene: free });
      await send('step', { sweeps: 300 });
      await send('settings', { scene: held });
      ok(status().distance === held.system.distance && status().other.distance === undefined, `${kind}: held at ${status().distance} nm`);
      near(cloud[key] / want, 1, 1e-3, `${kind}: the cloud is that of this distance`);
      await send('step', { sweeps: 600 });
      ok(status().distance === held.system.distance && status().averages[kind === 'rods' ? 'force' : 'pressure'][2] > 0, `${kind}: and the averages begin again`);
    }
    // With fixed potentials there is nothing to move, and the worker rests
    await send('create', { scene: sceneOf({ 'system.kind': 'drawn', shapes: [{ points: [0, 0], radius: 1, value: -0.5 }] }) });
    await send('run');
    await send('settings', { scene: sceneOf({ 'system.kind': 'drawn', 'system.hold': 'potential', shapes: [{ points: [0, 0], radius: 1, value: -2 }] }) });
    const { frames } = worker;
    await pause(80);
    ok(!worker.frame.running && worker.frames - frames <= 1, `it rests: ${worker.frames - frames} frames`);
  },

  scan() {                                                   // the curves that are calculated in the background
    const work = (name, set, rounds) => {
      const scene = sceneOf(set), scan = new Scan(engine, scene, name);
      while (scan.equation());
      for (let k = 0; k < rounds; k++) scan.step(60);
      const { results } = scan;
      scan.delete();
      ok(results.every((r) => name === 'sizes' || Number.isFinite(r.cloud)) && results.some((r) => Number.isFinite(r.mean)), `${name}: numbers`);
      return { results, scene };
    };
    const { results, scene } = work('pressure', { 'system.kind': 'plates', 'ions.valence': 3 }, 30), { l, sigma } = numbersOf(scene);
    for (const r of results) near(r.cloud / platesPressure(l, sigma, 3, r.x), 1, 1e-3, `pressure at ${r.x} nm: exact solution`);
    ok(results.filter((r) => r.x > 0.2 && r.x < 0.7).every((r) => r.mean < 0) && results[0].mean > 0, 'pressure of the ions: a push, and then a pull');
    const force = work('force', { 'system.kind': 'rods' }, 20);
    ok(force.results.every((r, k) => r.cloud > 0 && (!k || r.cloud < force.results[k - 1].cloud)), 'force of the cloud: always a push, and weaker at larger distances');
    const stay = work('stay', { 'system.kind': 'rod', 'system.cell': 10 }, 40).results, last = [0, 1, 2].map((g) => stay.filter((r) => r.group === g).at(-1).cloud);
    ok(last[0] > 0.8 && last[1] > 0.5 && last[1] < 0.6 && last[2] < 0.01, `ions that stay in the largest cell: ${last}`);
    const sizes = work('sizes', { 'system.kind': 'chain' }, 16).results;
    ok(sizes.some((r) => r.other > r.mean), 'sizes: the chain without ions is larger');
    ok(Object.keys(SCANS).every((name) => Object.values(GRAPHS).some((g) => g.scan === name)), 'every curve has a graph');
    ok(keyOf(sceneOf({ 'system.kind': 'plates' }), 'pressure') === keyOf(sceneOf({ 'system.kind': 'plates', 'system.distance': 2 }), 'pressure') && keyOf(sceneOf({ 'system.kind': 'plates' }), 'pressure') !== keyOf(sceneOf({ 'system.kind': 'plates', 'ions.valence': 2 }), 'pressure'), 'a curve stays while only its own axis changes');
    const source = readFileSync(new URL('../docs/js/scan.js', import.meta.url), 'utf8');
    ok(source.indexOf('onmessage =') < source.indexOf('engine = await createWebCharge()'), 'the worker listens before it loads the engine');
  },

  async refusals() {
    const { send } = await owner(), worker = shared;
    await send('create', { scene: sceneOf({ 'system.kind': 'wall' }) });
    const { energy } = worker.frame.status, problem = await refusedBy(send('create', { scene: { ...sceneOf({ 'system.kind': 'wall' }), saved: { places: [1, 2, 3], distance: null } } }));
    ok(problem && worker.frame.status.energy === energy, `places of another system, and the old ones stay: ${problem}`);
    ok(/ions/.test(await refusedBy(send('settings', { scene: sceneOf({ 'system.kind': 'sphere', 'system.cell': 30, 'ions.salt': 1 }) }))), 'too many ions');
    ok(/shape/.test(await refusedBy(send('create', { scene: sceneOf({ 'system.kind': 'drawn' }) }))), 'nothing drawn');
    const wide = [{ points: [-2, 0], radius: 1, value: -0.5 }, { points: [2, 0], radius: 1, value: 0.5 }];
    ok(!(await refusedBy(send('create', { scene: { ...sceneOf({ 'system.kind': 'drawn', 'ions.salt': 0.1 }), shapes: wide } }))), 'two shapes that balance each other');
    for (const value of [0.495, 0.4999, 0.500001]) { const text = await refusedBy(send('create', { scene: { ...sceneOf({ 'system.kind': 'drawn' }), shapes: [wide[0], { ...wide[1], value }] } }));  ok(!text || /nearly in balance/.test(text), `a rest that is too small for an ion, ${value}: ${text}`); }
    for (const [what, change] of Object.entries({
      format: (x) => { x.format = 'x'; }, version: (x) => { x.version = 9; }, number: (x) => { x.system.radius = -1; }, whole: (x) => { x.system.seed = 2.5; }, amount: (x) => { x.system.amount = 50; }, word: (x) => { x.system.kind = 'cube'; }, type: (x) => { x.view.marks = 'yes'; },
      unknown: (x) => { x.view.sound = true; }, group: (x) => { x.system = 7; }, 'salt solution': (x) => { x.system.kind = 'salt'; }, salt: (x) => { x.system.kind = 'plates';  x.ions.salt = 0.1; }, freedom: (x) => { x.system.kind = 'wall';  x.system.free = true; },
      graph: (x) => { x.system.kind = 'wall';  x.view.graph = 'force'; }, places: (x) => { x.saved = { places: [1, 2] }; }, 'list of places': (x) => { x.saved = { places: [1, 2, 'a'] }; }, shape: (x) => { x.shapes = [{ points: [1], radius: 1, value: 1 }]; }, 'charge of a shape': (x) => { x.shapes = [{ points: [1, 2], radius: 1, value: 99 }]; },
    })) {
      const bad = clone(defaultScene());
      change(bad);
      ok(refused(() => readScene(bad)), `a scene with a wrong ${what} is refused`);
    }
    // Settings that do not go together are put right.
    ok(sceneOf({ 'system.kind': 'plates' }, sceneOf({ 'system.kind': 'wall', 'ions.salt': 0.1 })).ions.salt === 0, 'no salt between two plates');
    ok(sceneOf({ 'system.kind': 'salt', 'ions.salt': 0 }).ions.salt > 0, 'a salt solution has salt');
    ok(sceneOf({ 'system.kind': 'rods', 'system.distance': 1 }).system.distance >= reachOf(sceneOf({ 'system.kind': 'rods' }))[0], 'rods do not overlap');
    ok(nearOf({ kind: 'rod', l: 0.7, z: 1, radius: 1, cell: 10 }, sceneOf({ 'system.kind': 'rod', 'system.spacing': 1.5, 'view.near': 'manning' })) === 1, 'a weak rod has no border');
  },

  async saving() {                                           // a file brings the same ions back, and the same run
    const { send } = await owner(), worker = shared;
    const shapes = [{ points: [-2, 0], radius: 1, value: -0.5 }, { points: [2, -1, 2, 1], radius: 0.6, value: -0.5 }];
    for (const set of [...Object.keys(KINDS).map((kind) => ({ 'system.kind': kind, ...(kind === 'drawn' ? { shapes } : {}) })), { 'system.kind': 'plates', 'system.free': true }, { 'system.kind': 'rods', 'system.free': true }]) {
      const scene = sceneOf(set), name = `${scene.system.kind}${scene.system.free ? ', let go' : ''}`;
      await send('create', { scene });
      await send('step', { sweeps: 40 });
      const { status } = worker.frame, { places, distance } = await send('state'), file = JSON.parse(JSON.stringify({ ...scene, saved: { places, distance } }));
      await send('create', { scene: readScene(file) });
      near(worker.frame.status.energy, status.energy, 1e-3 + 1e-5 * Math.abs(status.energy), `${name}: energy`);
      if (scene.system.free) near(worker.frame.status.distance, status.distance, 1e-6, `${name}: distance`);
      // and from the beginning
      const ends = [];
      for (let k = 0; k < 2; k++) { await send('create', { scene });  await send('step', { sweeps: 20 });  ends.push(worker.frame.status.energy); }
      ok(ends[0] === ends[1], `${name}: the same run once more`);
    }
  },

  /** Every kind of system with every salt and valence: neutral, solved, and with the right energy after some moves */
  kinds() {
    const shapes = [{ points: [-2, 0], radius: 1, value: -0.5 }, { points: [2, -1, 2, 1], radius: 0.6, value: -0.5 }];
    for (const [kind, { salt }] of Object.entries(KINDS)) for (const valence of [1, 2, 3]) for (const type of salt ? [null, ...Object.keys(SALTS)] : [null]) {
      if (kind === 'salt' && (!type || valence > 1)) continue;
      const set = { 'system.kind': kind, 'ions.valence': valence, 'system.amount': 48, ...(kind === 'sphere' ? { 'system.charge': 30, 'system.cell': 4 } : kind === 'chain' ? { 'system.beads': 24, 'system.cell': 4 } : kind === 'drawn' ? { shapes } : kind === 'rod' ? { 'system.cell': 5 } : {}), ...(type ? { 'ions.kind': type, 'ions.salt': 0.05 } : {}) }, name = `${kind}, z = ${valence}, ${type ?? 'no salt'}`;
      const problem = refused(() => {
        const system = ranOf(set, 60), { sim } = system;
        // The 36 partners in the first example do not feel each other, and the charge of drawn shapes is on the grid.
        if (kind !== 'pair') near(sim.net_charge() + (kind === 'drawn' ? system.plan.length * system.cloud.charges.reduce((a, b) => a + b, 0) : 0), 0, 1e-6, `${name}: neutral`);
        near(sim.energy(), sim.total(), 2e-3 + 1e-6 * Math.abs(sim.total()), `${name}: energy after moves`);
        ok(graphsFor(system.scene).length > 0, `${name}: has graphs`);
        system.delete();
      });
      ok(!problem || (kind === 'chain' && valence === 3 && /They would not part again/.test(problem)), `${name}: ${problem}`);
    }
  },

  files() {
    const root = new URL('../docs/', import.meta.url), html = readFileSync(new URL('index.html', root), 'utf8');
    for (const [, path] of html.matchAll(/(?:src|href)="(\.?\/?[^":#]+)"/g)) ok(existsSync(new URL(path, root)), path);
    ok(existsSync(new URL('assets/charges.py', root)) && existsSync(new URL('.nojekyll', root)), 'the script, and the file for GitHub Pages');
    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])), icons = readFileSync(new URL('js/ui/icons.js', root), 'utf8');
    for (const name of readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.js'))) {
      const at = new URL(name, root), text = readFileSync(at, 'utf8');
      for (const [, names, path] of text.matchAll(/^import (?:\{([^}]*)\}|\w+) from '(\..*)';$/gm)) {
        const file = new URL(path, at);
        ok(existsSync(file), `${name} needs ${path}`);
        if (!names || !path.endsWith('.js')) continue;
        const source = readFileSync(file, 'utf8');
        for (const one of names.split(',').map((s) => s.trim())) {
          ok(new RegExp(`export (?:async )?(?:const|let|function\\*?|class) ${one.replace('$', '\\$')}(?![\\w$])|export \\{[^}]*\\b${one}\\b`).test(source), `${name} needs ${one} from ${path}`);
          ok(text.split(one).length > 2, `${name} uses ${one}`);
        }
      }
      for (const [, icon] of text.matchAll(/\bicon(?:\(|: )'([a-z-]+)'/g)) ok(icons.includes(`'${icon}':`) || icons.includes(`${icon}:`), `${name} needs the icon ${icon}`);
      for (const [, id] of text.matchAll(/\$\('([^']+)'\)/g)) ok(ids.has(id), `${name} needs #${id}`);
      if (name.endsWith('references.js')) continue;           // titles of papers
      const own = text.replace(/^\s*(\/\/|\*).*$/gm, '').replace(/(Shell|SAMoS|Vertex Model|Field|Swimmer|Membrane|Defect|Thomson|Stochastic) Explorer|Web(DG|Fields|Shell|Swimmers|Membrane|Thomson|Defects|SAMoS|Stochastic|VM|ABP)/g, '');
      ok(!/tissue|Fokker|swimmers?\b|vesicle|\bdirector\b|vort(ex|ices)|nematic|strokeOf|useKind/i.test(own.replace(/pair of defects comes|energy of a defect is/g, '')), `${name} has nothing left from its siblings`);
    }
  },
});
process.exit();
