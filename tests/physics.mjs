// What the guides say, measured. Each number is read from the text of the guide, so text and test cannot drift apart. The last groups
// compare with numbers from papers.
//
//   node tests/physics.mjs [group ...]

import { EXAMPLES } from '../docs/examples/index.js';
import { balance, chargeAround, chargeInCloud, halfway, nearOf, nearby, piconewton, surfaceAt, valueAt } from '../docs/js/readouts.js';
import { bjerrumOf, numbersOf } from '../docs/js/scene.js';
import { THOMSON, costOfFreedom, megapascal, platesPressure, rodAlone, rodInCell, strongPressure, wallDensity, waterPermittivity } from '../docs/js/theory.js';
import { near, ok, ranOf, runGroups, sceneOf, systemOf } from './common.mjs';

const { PI, sqrt, abs, log, max, min } = Math, loud = !!process.env.LOUD;
const exampleOf = (id) => EXAMPLES.find((e) => e.id === id);
/** All text of a guide, without marks. Subscripts are not set apart: λD, ℓB. */
const textOf = (id) => { const { guide } = exampleOf(id), list = (x) => (x === undefined ? [] : [x].flat());  return [guide.intro, ...guide.sections.flatMap((s) => [s.title, s.body, s.equation, s.more, s.list, s.after].flatMap(list))].join(' ').replace(/<[^>]+>/g, '').replace(/−/g, '-').replace(/\s+/g, ' '); };
/** The numbers in a sentence of a guide. '#' stands for a number. */
function said(id, sentence) {
  const pattern = sentence.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/#/g, '([-+]?\\d+(?:\\.\\d+)?)'), found = new RegExp(pattern).exec(textOf(id));
  ok(found, `the guide of ${id} says "${sentence}"`);
  return found ? found.slice(1).map(Number) : sentence.match(/#/g).map(() => NaN);
}
const same = (value, wanted, within, what) => { if (loud) console.log(`    ${what}: ${Number(value.toPrecision(5))}, guide ${wanted}, within ${Number(within.toPrecision(2))}`);  near(value, wanted, within, what); };
/** Settings of a button of a guide, one after the other from the start of the example */
function button(id, label) {
  const e = exampleOf(id), t = e.guide.sections.flatMap((s) => s.tries ?? []).find((x) => x.label === label);
  ok(t, `the guide of ${id} has the button "${label}"`);
  return sceneOf(t?.set ?? {}, sceneOf({}, e.scene));
}
/** The example as it is after a button, after so many sweeps */
const pressed = (id, label, sweeps, more = {}) => ranOf(more, sweeps, label ? button(id, label) : sceneOf({}, exampleOf(id).scene));
/** Seen from above: how many ions have a neighbour that is closer than half the side of a square for one ion? Mean over some moments */
function crowded(s, moments = 60) {
  const { length, ions: [[, n]] } = s.plan;
  let close = 0;
  for (let m = 0; m < moments; m++) {
    s.run(25);
    const places = s.sim.places(), apart = (i, j) => Math.hypot(...[0, 1].map((k) => { const t = places[3 * i + k] - places[3 * j + k];  return t - length * Math.round(t / length); }));
    for (let i = 0; i < n; i++) if (Array.from({ length: n }, (_, j) => (i === j ? length : apart(i, j))).some((d) => d < (0.5 * length) / sqrt(n))) close++;
  }
  return close / (n * moments);
}
/** Part of the ions within a distance from the surface: [cloud, ions] */
const within = (system, reach) => { const p = system.profile();  return ['cloud', 'counts'].map((which) => valueAt(balance(p, which), surfaceAt(system.scene) + reach)); };
const kind = (name, set = {}) => ({ 'system.kind': name, ...set });
const average = (system, name) => system.status.averages[name];

await runGroups({
  /** What the guides say about their own settings */
  settings() {
    const equal = (id, sentence, values) => said(id, sentence).forEach((x, i) => near(x, values[i], 1e-9, `${id}: "${sentence}"`)), at = (id) => { const system = systemOf({}, sceneOf({}, exampleOf(id).scene)), { scene, plan } = system;  return { ...scene.system, ...plan, size: scene.ions.size, sigma: scene.system.sigma }; };
    const pair = at('pair'), salt = at('salt'), plates = at('plates'), chain = at('chain'), rods = at('rods'), sphere = at('sphere'), wall = at('wall');
    equal('pair', 'in the middle of a ball with a radius of # nm. The red ones are # possible partners', [pair.cell, pair.ions[0][1]]);
    equal('salt', 'the ions are balls with a diameter of # nm', [salt.size]);
    equal('plates', 'Each plate has # negative charges for each nm². The plates are # nm apart', [plates.sigma, plates.distance]);
    equal('plates', 'they start # nm apart', [button('plates', 'z = 3, let go').system.distance]);
    equal('chain', 'A flexible chain of # beads', [chain.beads]);
    equal('chain', 'the chain # ions with charge +3 in place of # with +1', [chain.beads / 3, chain.beads]);
    equal('chain', 'balls with a diameter of # nm', [chain.size]);
    equal('chain', 'the ball around it has a radius of # nm', [chain.cell]);
    equal('rods', 'The rods have a radius of # nm and their axes are # nm apart. So there is a gap of # nm', [rods.radius, rods.distance, rods.distance - 2 * rods.radius]);
    equal('rods', 'Both pairs start at # nm', [button('rods', 'z = 3, let go').system.distance]);
    equal('sphere', 'exactly # ions with charge +#', systemOf({}, button('sphere', 'Twelve ions, in water')).plan.ions[0].toReversed());
    ok(wall.cell === 5 && sphere.charge === 60, 'the wall and the sphere');
  },

  pair() {
    same(bjerrumOf(sceneOf()), said('pair', 'It crosses 1 at # nm. This is for water at 25 °C')[0], 0.0005, 'ℓB of water');
    const words = said('pair', 'In water only #% of the partners are inside the ring'), [ethanol] = said('pair', 'In ethanol the ring is larger, # nm, and half of the partners'), [oil] = said('pair', 'In oil ℓB is # nm, larger than the whole ball');
    const [a, b, c] = said('pair', 'at 0.3 nm, their energy is # kT in water, # kT in ethanol and # kT in oil');
    for (const [label, part, length, touch] of [['Water', words[0] / 100, null, a], ['Ethanol', 0.5, ethanol, b], ['Oil', 1, oil, c]]) {
      const system = pressed('pair', label, 12000), { l } = system.plan, p = system.profile();
      if (length) same(l, length, 0.05 * 10 ** (length > 10 ? 1 : -1), `ℓB, ${label}`);
      same(l / 0.3, touch, touch > 50 ? 0.5 : 0.05, `energy at 0.3 nm, ${label}`);
      for (const which of ['cloud', 'counts']) same(valueAt(balance(p, which), l), part, 0.005, `${label}, part within ℓB, ${which}`);
    }
    said('pair', 'Even in water, half of the partners are now inside the ring');
    const two = pressed('pair', 'Charge 2, in water', 12000);
    for (const which of ['cloud', 'counts']) same(valueAt(balance(two.profile(), which), two.plan.l), 0.5, 0.03, `charges 2 in water, ${which}`);
    const [cold, hot] = said('pair', 'from # nm at 0 °C to # nm at 100 °C'), [e0, e1] = said('pair', 'From 0 °C to 100 °C, ε falls from # to #');
    same(bjerrumOf(button('pair', 'Water at 0 °C')), cold, 0.0006, 'ℓB at 0 °C');
    same(bjerrumOf(button('pair', 'Water at 100 °C')), hot, 0.0006, 'ℓB at 100 °C');
    same(waterPermittivity(0), e0, 0.5, 'ε at 0 °C');
    same(waterPermittivity(100), e1, 0.5, 'ε at 100 °C');
    // From the table of Malmberg and Maryott
    for (const [t, e] of [[0, 87.740], [10, 83.832], [25, 78.304], [40, 73.151], [80, 61.027], [100, 55.720]]) near(waterPermittivity(t), e, 0.02, `permittivity of water at ${t} °C, from the paper`);
  },

  async salt() {
    const [debye] = said('salt', 'For 0.1 mol/l it is # nm'), [half] = said('salt', 'Half of the charge is hidden at about # nm'), [thin, thick] = said('salt', '# nm for 0.01 mol/l, and # nm for 1 mol/l');
    for (const [label, want, by] of [['0.1 mol/l', debye, 0.005], ['0.01 mol/l', thin, 0.05], ['1 mol/l', thick, 0.005]]) same(1 / numbersOf(button('salt', label)).kappa, want, by, `λD, ${label}`);
    const both = (label, sweeps) => { const s = pressed('salt', label, sweeps);  return { s, cloud: halfway(chargeInCloud(s.cloud)), ions: halfway(chargeAround(s.profile())) }; };
    const one = both('0.1 mol/l', 7000);
    same(one.cloud, half, 0.05, 'half of the charge, cloud');
    same(one.ions, half, 0.08, 'half of the charge, ions');
    // Very close to the ion, negative ions are more frequent than on average, and positive ones are rare
    const { edges, counts, numbers } = one.s.profile(), bins = edges.length - 1, volume = one.s.plan.length ** 3, often = (which, pairs) => { let sum = 0, by = 0;  for (let b = 0; b < bins; b++) if (edges[b] >= 0.4 && edges[b + 1] <= 0.6) { sum += counts[which * bins + b];  by += (pairs * (4 / 3) * PI * (edges[b + 1] ** 3 - edges[b] ** 3)) / volume; }  return sum / by; };
    const other = often(1, numbers[0] * numbers[1]), alike = often(0, (numbers[0] * (numbers[0] - 1)) / 2);
    if (loud) console.log('    next to an ion, compared with the mean: negative', other, 'positive', alike);
    ok(other > 1.8 && alike < 0.6, `next to an ion: ${other} times the mean for negative ions, ${alike} for positive ones`);
    // The points follow the theory: the charge within r
    const p = chargeAround(one.s.profile()), q = chargeInCloud(one.s.cloud);
    for (const r of [0.6, 1, 1.5, 2]) same(valueAt(p, r), valueAt(q, r), 0.06, `0.1 mol/l, charge within ${r} nm: ions and theory`);
  },

  salt_strong() {
    const [touch] = said('salt', 'their energy is # kT. That is not small'), [ions, cloud] = said('salt', 'half of it at # nm. The smooth cloud says # nm'), [ions2, cloud2] = said('salt', 'Half is hidden at # nm, and the cloud says # nm');
    const s = pressed('salt', 'Charges 2 and 2', 7000);
    same(-numbersOf(s.scene).contact, touch, 0.05, 'energy of two that touch');
    same(halfway(chargeAround(s.profile())), ions, 0.012, '2:2, ions');
    same(halfway(chargeInCloud(s.cloud)), cloud, 0.006, '2:2, cloud');
    const t = pressed('salt', 'Charges 1 and 1, 1 mol/l', 5000);
    same(halfway(chargeAround(t.profile())), ions2, 0.012, '1 mol/l, ions');
    same(halfway(chargeInCloud(t.cloud)), cloud2, 0.006, '1 mol/l, cloud');
  },

  wall() {
    const [sigma] = said('wall', 'The wall has # charges for each nm²'), [mu] = said('wall', 'With z = 1, μ is # nm'), xis = said('wall', 'Here Ξ is #, # and # for z = 1, 2 and 3'), [cloud, ions] = said('wall', '#% in the cloud, #% for the ions themselves');
    said('wall', 'half of all ions are closer to the wall than μ');
    const one = pressed('wall', 'z = 1', 12000), n = numbersOf(one.scene);
    same(1 / (2 * PI * 0.17), sigma, 0.005, 'surface charge of DNA');
    same(n.sigma, sigma, 1e-9, 'σ');
    same(n.mu, mu, 0.005, 'μ');
    same(within(one, n.mu)[0], 0.5, 0.01, 'cloud within μ');
    const [a, b] = within(one, 1);
    same(a, cloud / 100, 0.006, 'z = 1, within 1 nm, cloud');
    same(b, ions / 100, 0.01, 'z = 1, within 1 nm, ions');
    const [tail] = said('wall', 'The cloud still has a long tail, and #% of the ions are farther away than 1 nm');
    said('wall', 'fewer than 1 in 100 is');
    const three = pressed('wall', 'z = 3', 12000), [c, d] = within(three, 1);
    same(1 - c, tail / 100, 0.005, 'z = 3, farther than 1 nm, cloud');
    ok(1 - d < 0.01, `z = 3, farther than 1 nm, ions: ${1 - d}`);
    for (const z of [1, 2, 3]) same(numbersOf(button('wall', `z = ${z}`)).Xi, xis[z - 1], 0.51, `Ξ for z = ${z}`);
    // The points go to the green line: the part within x is between the cloud and 1 - exp(-x / μ), closer to the last
    const m = numbersOf(three.scene).mu;
    for (const x of [m, 2 * m, 4 * m]) { const [u, v] = within(three, x), alone = 1 - Math.exp(-x / m);  if (loud) console.log(`    within ${x / m} μ: cloud ${u}, ions ${v}, alone ${alone}`);  ok(abs(v - alone) < 0.35 * abs(u - alone), `z = 3, within ${x / m} μ: ions ${v}, alone ${alone}, cloud ${u}`); }
    // They keep apart. By chance 54% would have a close neighbour.
    const some = [one, three].map((x) => crowded(x));
    if (loud) console.log(`    with a close neighbour: ${some}`);
    ok(some[0] > 0.3 && some[1] < 0.08, `the ions keep apart: ${some}`);
  },

  wall_exact() {
    const [height] = said('wall', 'begin at the same height, # mol/l');
    for (const z of [1, 2, 3]) {
      const s = pressed('wall', `z = ${z}`, 9000), { l, sigma, mu } = numbersOf(s.scene), exact = (2 * PI * l * sigma * sigma) / 0.602214, [touch, error] = average(s, 'contact');               // the average is without the pull of the wall
      same(exact, height, 0.05, 'the exact height');
      same(touch / 0.602214 + exact, height, max(0.15, (4 * error) / 0.602214), `z = ${z}: ions at the wall`);
      same(s.cloud.density[0] / 0.602214, height, 0.1, `z = ${z}: cloud at the wall`);
      near(wallDensity(l, sigma, z, 0) / 0.602214, exact, 1e-9, 'Gouy and Chapman at the wall');
      near(1 / (2 * PI * z * l * sigma), mu, 1e-12, 'μ');
    }
    const [debye] = said('wall', 'about one Debye length, # nm for 0.1 mol/l'), s = pressed('wall', '0.1 mol/l of salt', 6000);
    same(1 / numbersOf(s.scene).kappa, debye, 0.005, 'λD');
    // Far from the wall both ions have the same concentration. It is more than 0.1 mol/l, because the salt in a closed cell avoids the wall.
    const { edges, counts, cloud, valences } = s.profile(), k = edges.length - 1, mean = (list, which) => { let sum = 0, room = 0;  for (let b = 0; b < k; b++) if (edges[b] > 3.2 && edges[b + 1] < 4.7) { sum += list[which * k + b];  room += edges[b + 1] - edges[b]; }  return sum / room / (s.plan.length ** 2 * 0.602214); };
    ok(valences.join() === '1,-1', 'both signs');
    for (const [name, list] of [['cloud', cloud], ['ions', counts]]) { const [a, b] = [0, 1].map((which) => mean(list, which));  if (loud) console.log(`    far from the wall, ${name}: ${a} and ${b} mol/l`);  ok(abs(a / b - 1) < 0.1 && a > 0.1 && a < 0.16, `${name}: the same concentration far from the wall, ${a} and ${b}`); }
  },

  shapes_alone() {
    const strong = said('shapes', 'The strong rod has ξ = #: #% are close, in both cells'), weak = said('shapes', 'The weak rod has ξ = #: #% are close in the small cell and #% in the large one'), ball = said('shapes', 'The sphere: #%, and then #%');
    said('shapes', 'The plane: nearly all, in both');
    const at = (label) => { const s = pressed('shapes', label, 25000), [c, i] = within(s, 1);  return [c, i, numbersOf(s.scene).xi]; };
    for (const [label, part, by, xi] of [['Strong rod, 9 nm', strong[1], 0.006, strong[0]], ['Strong rod, 30 nm', strong[1], 0.006, strong[0]], ['Weak rod, 9 nm', weak[1], 0.01, weak[0]], ['Weak rod, 30 nm', weak[2], 0.006, weak[0]], ['Sphere, 9 nm', ball[0], 0.02], ['Sphere, 30 nm', ball[1], 0.015]]) {
      const [c, i, x] = at(label);
      if (xi) same(x, xi, 0.051, `${label}: ξ`);
      same(c, part / 100, 0.006, `${label}: cloud`);
      same(i, part / 100, by, `${label}: ions`);
    }
    for (const label of ['Plane, 9 nm', 'Plane, 30 nm']) { const [c, i] = at(label);  ok(c > 0.97 && i > 0.97, `${label}: ${c}, ${i}`); }
    // The three lines of the count: up and steeper, up and then down, straight
    const line = (f, u) => [1, 2, 4, 8, 16, 32].map((r) => f(u, r)), steps = (y) => y.slice(1).map((v, k) => v - y[k]);
    const plane = steps(line(costOfFreedom.plane, 4.2)), round = steps(line(costOfFreedom.sphere, 8.6)), up = steps(line(costOfFreedom.rod, 4.2)), down = steps(line(costOfFreedom.rod, 0.48));
    ok(plane.every((s, k) => s > 0 && (!k || s > plane[k - 1])), 'the plane goes up more and more steeply');
    ok(round[0] > 0 && round.at(-1) < 0, 'the sphere goes up, turns around and falls');
    ok(up.every((s) => abs(s - up[0]) < 1e-9 && s > 0) && down.every((s) => abs(s - down[0]) < 1e-9 && s < 0), 'the rod is a straight line, up or down');
  },

  shapes_together() {
    const [flat] = said('shapes', 'The plane becomes flat at #%'), [far] = said('shapes', 'The graph shows cells of up to # nm');
    const at = (label, cell, sweeps) => within(pressed('shapes', label, sweeps, { 'system.cell': cell + (label === 'Plane' ? 0 : 1), 'system.amount': 60 }), 1);
    const plane = [at('Plane', 60, 12000), at('Plane', far, 12000)], rod = [at('Rod', 9, 9000), at('Rod', 60, 15000), at('Rod', far, 20000)], ball = [at('Sphere', 9, 20000), at('Sphere', 60, 30000), at('Sphere', far, 30000)];
    if (loud) console.log('    plane, rod, sphere', plane, rod, ball);
    for (const [c, i] of plane) { same(c, flat / 100, 0.006, 'plane, cloud');  same(i, flat / 100 + 0.02, 0.025, 'plane, ions'); }
    for (const which of [0, 1]) {
      ok(ball[2][which] < 0.01 && ball[0][which] > 0.1, `the sphere goes to 0: ${ball.map((b) => b[which])}`);
      ok(rod[0][which] > rod[1][which] - 0.02 && rod[1][which] > rod[2][which] - 0.03 && rod[2][which] > 0.5, `the rod goes down slowly, and not to 0: ${rod.map((b) => b[which])}`);
    }
  },

  manning() {
    const [b] = said('manning', 'For DNA b = # nm'), [xi] = said('manning', 'so ξ = # already for ions with one charge'), limits = said('manning', 'it gives #% with z = 1, #% with z = 2 and #% with z = 3'), counts = said('manning', '#% are inside the same border with z = 1, #% with z = 2 and #% with z = 3');
    const [charges, length] = [2, said('manning', 'two charges for each # nm')[0]];
    near(length / charges, b, 1e-9, 'length for each charge of DNA');
    for (const z of [1, 2, 3]) {
      const s = pressed('manning', `z = ${z}`, 10000), { xi: x } = numbersOf(s.scene), border = nearOf(s.plan, s.scene), [c, i] = within(s, border - 1);
      if (z === 1) same(x, xi, 0.05, 'ξ');
      same(1 - 1 / x, limits[z - 1] / 100, 0.005, `1 - 1/ξ, z = ${z}`);
      same(c, 1 - 1 / x, 0.002, `z = ${z}: cloud inside the border`);
      same(i, counts[z - 1] / 100, 0.012, `z = ${z}: ions inside the border`);
      // The border is where the curve is flattest
      const { far, inside } = rodInCell(x, 10), slope = (r) => (inside(r * 1.001) - inside(r / 1.001));
      ok(slope(far) < slope(far * 1.1) && slope(far) < slope(far / 1.1), 'the border is where the curve is flattest');
    }
    const weak = pressed('manning', 'Weak rod', 6000);
    same(numbersOf(weak.scene).xi, said('manning', 'Now ξ is #')[0], 0.005, 'ξ of the weak rod');
    same(weak.scene.system.spacing, said('manning', 'one for each # nm. Now')[0], 1e-9, 'length for each charge of the weak rod');
    ok(nearOf(weak.plan, weak.scene) === 1 && within(weak, 1).every((x) => x < 0.12), `the ions of the weak rod are far: ${within(weak, 1)}`);
  },

  manning_large() {
    const borders = said('manning', 'it is at # nm for a cell of 10 nm, and at # nm for a cell of 1000 nm'), parts = said('manning', 'There are #% in the cell of 10 nm, #% in the cell of 1000 nm, and #% in the limit');
    [[10, 6000], [1000, 60000]].forEach(([cell, sweeps], k) => {
      const s = pressed('manning', 'z = 1', sweeps, { 'system.cell': cell }), [c, i] = within(s, 1);
      same(nearOf(s.plan, s.scene), borders[k], k ? 0.5 : 0.05, `border in a cell of ${cell} nm`);
      same(c, parts[k] / 100, 0.006, `cell of ${cell} nm: cloud within 1 nm`);
      ok(i > c - 0.01 && i < c + 0.05, `cell of ${cell} nm: ions within 1 nm, ${i} and ${c}`);
    });
    const { xi } = numbersOf(button('manning', 'z = 1'));
    same(rodAlone(xi, 2), parts[2] / 100, 0.006, 'within 1 nm in the limit');
    near(rodInCell(xi, 1e60).inside(2), rodAlone(xi, 2), 0.001, 'the limit is that of a cell of 10^60 radii');
  },

  plates() {
    const [cloud, ions] = said('plates', '# MPa in the cloud, # MPa for the ions'), [two, cloud2] = said('plates', 'together: # MPa, where the cloud says #'), [three] = said('plates', 'With z = 3 the pull is # MPa'), [xi, pull] = said('plates', 'z = 1 gives Ξ = #. And indeed: the ions pull the plates together, with # MPa');
    const unit = megapascal(25);
    for (const [label, a, b, x] of [['z = 1', cloud, ions], ['z = 2', cloud2, two], ['z = 3', null, three], ['Ethanol, z = 1', null, pull, xi]]) {
      const s = pressed('plates', label, 7000), [p, error] = average(s, 'pressure').map((v) => v * unit), c = s.cloud.pressure * unit, { l, sigma, z, Xi } = numbersOf(s.scene);
      if (loud) console.log(`    ${label}: cloud ${c}, ions ${p} ± ${error}`);
      if (a) same(c, a, 0.5 * 10 ** (a > 10 ? 0 : -1), `${label}: cloud`);
      else ok(c > 1, `${label}: the cloud pushes, ${c}`);
      same(p, b, max(0.12, 4 * error), `${label}: ions`);
      near(c / unit / platesPressure(l, sigma, z, 0.5), 1, 2e-4, `${label}: the exact pressure of the equation`);
      if (x) same(Xi, x, 0.5, `${label}: Ξ`);
      // kT times the concentration in the middle
      near(average(s, 'middle')[0] * unit, p, 6 * Math.hypot(error, average(s, 'middle')[1] * unit), `${label}: the ions, from the middle`);
    }
    same(0.101325, said('plates', '(The pressure of the air is # MPa.)')[0], 0.002, 'the pressure of the air');
    said('plates', 'For our plates it is 3, 24 and 82 for z = 1, 2 and 3');
  },

  plates_free() {
    const [end] = said('plates', 'up to the limit of # nm that the page sets'), [close] = said('plates', 'It stays at a distance of about # nm'), [touch] = said('plates', 'at d = 2μ, which is # nm for z = 3');
    const at = (label) => { const s = pressed('plates', label, 9000);  return [average(s, 'distance')[0], s.status.other.distance]; };
    const one = at('z = 1, let go'), three = at('z = 3, let go');
    if (loud) console.log('    let go', one, three);
    ok(one[0] > 0.8 * end && one[0] <= end && one[1] > 0.6 * end, `z = 1: both move apart, ${one}`);
    same(three[0], close, 0.02, 'z = 3: the ions close the gap');
    ok(three[1] > 3, `z = 3: the cloud moves apart, ${three[1]}`);
    const n = numbersOf(button('plates', 'z = 3'));
    same(2 * n.mu, touch, 0.005, '2μ for z = 3');
    near(strongPressure(n.l, n.sigma, 3, 2 * n.mu), 0, 1e-12, 'no pressure at 2μ');
  },

  plates_reason() {                                          // seen from above: ions of charge 3 keep apart
    const [chance, one, three] = said('plates', 'By chance it would be #%. With z = 1 it is #%, and with z = 3 only #%');
    same(1 - Math.exp(-PI / 4), chance / 100, 0.006, 'a close neighbour, by chance');
    same(crowded(pressed('plates', 'z = 1 from above', 1000), 100), one / 100, 0.02, 'a close neighbour, z = 1');
    same(crowded(pressed('plates', 'z = 3 from above', 1000), 100), three / 100, 0.01, 'a close neighbour, z = 3');
    // The pull begins at about Ξ = 12
    const [begin] = said('plates', 'The pull begins at about Ξ = #');
    const least = (xi) => { const { l } = numbersOf(sceneOf()), sigma = xi / (2 * PI * 27 * l * l), mu = 1 / (6 * PI * l * sigma);  return [3, 3.5, 4.2].map((d) => { const [p, e] = average(ranOf(kind('plates', { 'system.sigma': sigma, 'system.distance': d * mu, 'ions.valence': 3, 'system.amount': 144 }), 7000), 'pressure');  return [p, e].map((x) => x / (2 * PI * l * sigma * sigma)); }); };
    const low = least(begin - 4), high = least(begin + 4);
    if (loud) console.log('    pressure at', begin - 4, low, 'and', begin + 4, high);
    ok(low.every(([p, e]) => p > 2 * e), `no pull at Ξ = ${begin - 4}: ${low}`);
    ok(high.some(([p, e]) => p < -3 * e), `a pull at Ξ = ${begin + 4}: ${high}`);
  },

  sphere() {
    const [n] = said('sphere', 'A sphere with # negative charges'), [most, where] = said('sphere', 'to about #, only # nm from the surface'), [percent] = said('sphere', 'the sphere has collected #% of what it needs');
    said('sphere', 'Twenty of them would make it neutral');
    const top = (s) => { const p = s.profile(), end = 0.6 * s.scene.system.cell, best = (which) => { const { x, y } = balance(p, which);  let k = 0;  for (let i = 0; x[i] < end; i++) if (y[i] > y[k]) k = i;  return [y[k], x[k] - s.scene.system.radius]; };  return [best('cloud'), best('counts')]; };
    const three = pressed('sphere', 'Ions +3', 14000), [cloud, ions] = top(three);
    if (loud) console.log('    +3', cloud, ions);
    ok(three.scene.system.charge === n && n / 3 === 20, 'the charge of the sphere');
    same(ions[0], most, 0.02, '+3: the most');
    same(ions[0], percent / 100, 0.02, '+3: the most, in %');
    same(ions[1], where, 0.12, '+3: where');
    ok(cloud[0] < 1.0001, `the cloud never goes over 1: ${cloud}`);
    said('sphere', '(The small rise at the right end comes from the outer wall of the cell.)');
    const far = balance(three.profile(), 'counts'), [low, rise, end] = [5, 6.5, 7].map((r) => valueAt(far, r));
    ok(rise > low + 0.02 && rise < ions[0] - 0.03 && abs(end - 1) < 1e-9, `the small rise at the outer wall: ${low}, ${rise}, ${end}`);
    const [, one] = top(pressed('sphere', 'Ions +1', 5000)), [, two] = top(pressed('sphere', 'Ions +2', 8000)), [more] = said('sphere', 'about #% at 0.1 mol/l'), [, salty] = top(pressed('sphere', '+3, more salt', 9000));
    if (loud) console.log('    +1', one, '+2', two, '+3 with more salt', salty);
    ok(one[0] < 0.99, `+1: ${one}`);
    ok(two[0] > 0.98 && two[0] < 1.03 && two[1] <= 2.3, `+2: ${two}`);
    same(salty[0], more / 100, 0.02, '+3 with more salt');
  },

  sphere_twelve() {
    const [mean, chance, best] = said('sphere', 'the nearest neighbour is at an angle of about #°. By chance it would be #°, and for the icosahedron it is #°'), [stronger] = said('sphere', 'In oil the forces are # times stronger');
    said('sphere', 'Now each ion has its five neighbours, all the time');
    const water = pressed('sphere', 'Twelve ions, in water', 15000), oil = pressed('sphere', 'Twelve ions, in oil', 15000);
    same(oil.plan.l / water.plan.l, stronger, 0.5, 'oil and water');
    same((Math.acos(1 / sqrt(5)) * 180) / PI, best, 0.5, 'angle in the icosahedron');
    // By chance: the nearest of 11 is farther than t with the probability ((1 + cos t) / 2)^11
    let sum = 0;
    for (let k = 0; k < 2000; k++) sum += (((1 + Math.cos(((k + 0.5) * PI) / 2000)) / 2) ** 11 * 180) / 2000;
    same(sum, chance, 0.5, 'nearest neighbour by chance');
    const look = (s) => {
      let first = 0, five = 0;
      for (let m = 0; m < 1000; m++) {
        s.run(10);
        const p = s.sim.places(), at = (i) => p.subarray(3 * i, 3 * i + 3), angle = (a, b) => (Math.acos(max(-1, min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b)))) * 180) / PI;
        for (let i = 0; i < 12; i++) { const all = Array.from({ length: 12 }, (_, j) => (i === j ? 999 : angle(at(i), at(j))));  first += min(...all) / 12000;  if (all.filter((t) => t < 90).length === 5) five++; }
      }
      return [first, five / 12000];
    };
    const [a, b] = look(water), [c, d] = look(oil);
    if (loud) console.log(`    nearest neighbour and part with five: water ${a}, ${b}, oil ${c}, ${d}`);
    same(a, mean, 1, 'nearest neighbour, water');
    ok(c > 57 && d > 0.99, `oil: ${c}, ${d}`);
    // Heat: around the best places every ion has two directions on the sphere, without three turns of the whole, each with 1/2 kT, and
    // 1 kT for its height
    const [e, error] = average(oil, 'energy'), low = oil.plan.l * (9 * THOMSON[12] - 3 * 36 * 12);
    same(e - low, 10.5 + 12, 4 * error + 1.5, 'oil: energy over that of the best places');
  },

  chain() {
    const [ions, bare] = said('chain', 'Its mean size is # nm, and # nm without ions'), [salty, bare2] = said('chain', 'The sizes are # and # nm'), size = (s) => [average(s, 'gyration2'), s.status.other.averages.gyration2].map(([r, e]) => [sqrt(r), e / (2 * sqrt(r))]);
    said('chain', 'The right chain is always smaller than the left one');
    for (const [label, a, b, sweeps] of [['No salt', ions, bare, 50000], ['0.1 mol/l', salty, bare2, 22000]]) {
      const [x, y] = size(pressed('chain', label, sweeps));
      if (loud) console.log(`    ${label}: ions ${x}, screened ${y}`);
      same(x[0], a, max(0.07, 3 * x[1]), `${label}: with ions`);
      same(y[0], b, max(0.07, 3 * y[1]), `${label}: screened forces`);
      ok(x[0] < y[0] - 3 * Math.hypot(x[1], y[1]), `${label}: the one with ions is smaller`);
    }
    same(numbersOf(button('chain', '0.1 mol/l')).kappa ** -1, said('chain', 'charges that are more than about # nm apart hardly feel each other')[0], 0.1, 'λD');
  },

  chain_collapse() {
    const [three] = said('chain', 'The chain collapses, to # nm'), [two] = said('chain', 'With +2 the size is # nm'), [bare] = said('chain', 'It keeps the chain stretched, at # nm'), [touch] = said('chain', 'When a bead and an ion with +3 touch, their energy is # kT');
    for (const [label, want] of [['z = 2', two], ['z = 3', three]]) {
      const s = pressed('chain', label, 50000), [r2, e] = average(s, 'gyration2'), [b2] = s.status.other.averages.gyration2;
      if (loud) console.log(`    ${label}: ions ${sqrt(r2)} ± ${e / 2 / sqrt(r2)}, screened ${sqrt(b2)}`);
      same(sqrt(r2), want, max(0.06, (3 * e) / (2 * sqrt(r2))), `${label}: with ions`);
      if (label === 'z = 3') { same(sqrt(b2), bare, 0.07, 'z = 3: screened forces');  same(-numbersOf(s.scene).contact, touch, 0.05, 'energy of a bead and an ion that touch');  ok(s.plan.ions[0].join() === '3,12' && s.scene.system.beads === 36, 'twelve ions for 36 beads'); }
      // It does not depend on where one starts: the same from another first chain
      const other = pressed('chain', label, 50000, { 'system.seed': 7 }), [q2, f] = average(other, 'gyration2');
      same(sqrt(q2), sqrt(r2), 0.03 + (2 * Math.hypot(e, f)) / sqrt(r2), `${label}: from another start`);
    }
  },

  rods() {
    const [cloud, ions] = said('rods', '# pN/nm in the cloud, # pN/nm for the ions'), [cloud3] = said('rods', 'the cloud still says # pN/nm'), [ions3] = said('rods', 'The ions say # pN/nm'), [far] = said('rods', 'At 3 nm it is already weaker, # pN/nm'), unit = piconewton(25);
    said('rods', 'Our rods already pull a little with +2');
    for (const [label, a, b] of [['z = 1', cloud, ions], ['z = 2', null, null], ['z = 3', cloud3, ions3], ['At 3 nm', null, far]]) {
      const s = pressed('rods', label, 12000), [f, e] = average(s, 'force').map((x) => x * unit), c = s.cloud.across * unit;
      if (loud) console.log(`    ${label}: cloud ${c}, ions ${f} ± ${e}`);
      if (a !== null) same(c, a, 0.6, `${label}: cloud`);
      else ok(c > 0, `${label}: the cloud pushes`);
      if (b !== null) same(f, b, max(0.5, 4 * e), `${label}: ions`);
      else ok(f < -4 * e, `${label}: the ions pull a little, ${f}`);
    }
  },

  rods_free() {
    const [end] = said('rods', 'as far as the page lets them, # nm'), [close] = said('rods', 'comes together and stays, at about # nm'), [least] = said('rods', 'The page does not let them come closer than # nm');
    const go = (label) => { const s = systemOf({}, button('rods', label)), all = [];  for (let k = 0; k < 100; k++) { s.run(150);  all.push(s.status.distance); }  return { s, all: all.slice(20), other: s.status.other.distance }; };
    const one = go('z = 1, let go'), three = go('z = 3, let go'), mean = ({ all }) => all.reduce((a, b) => a + b, 0) / all.length;
    if (loud) console.log(`    let go: ${[one, three].map((x) => `${mean(x).toFixed(3)} from ${min(...x.all).toFixed(2)} to ${max(...x.all).toFixed(2)}, cloud ${x.other.toFixed(2)}`).join('; ')}`);
    ok(mean(one) > 0.85 * end && max(...one.all) <= end && one.other > 0.7 * end, `z = 1: both move apart, ${mean(one)} and ${one.other}`);
    same(mean(three), close, 0.03, 'z = 3: where the rods stay');
    ok(min(...three.all) >= least && max(...three.all) < least + 0.4, 'z = 3: they stay together');
    ok(three.other > 3.2, `z = 3: the cloud moves apart, ${three.other}`);
  },

  rods_two() {
    said('rods', 'With z = 2 the pull is weak. The rods come together, and sometimes they get away again');
    const s = systemOf({}, button('rods', 'z = 2, let go')), all = [];
    for (let k = 0; k < 300; k++) { s.run(150);  all.push(s.status.distance); }
    const close = all.filter((d) => d < 2.6).length / 300, far = all.filter((d) => d > 2.8).length / 300;
    if (loud) console.log(`    z = 2: closer than 2.6 nm ${close}, farther than 2.8 nm ${far}`);
    ok(close > 0.6 && far > 0.02 && far < 0.35, `z = 2: together ${close}, and apart ${far}`);
  },

  free() {
    const towards = (label, more = {}) => { const { cloud, scene } = systemOf(more, button('free', label), 'cloud');  return { cloud, scene, pull: cloud.forces[0][0] }; };
    const equal = towards('Two shapes'), opposite = towards('Opposite charges'), salt = towards('With salt'), metals = towards('Two metals');
    if (loud) console.log('    ', Object.keys(equal.cloud), equal.pull, opposite.pull, salt.pull, metals.pull);
    ok(equal.pull < 0 && salt.pull < 0, 'equal shapes push apart');
    ok(opposite.pull > 0 && metals.pull > 0, 'opposite ones pull');
    ok(abs(salt.pull) < 0.7 * abs(equal.pull), 'salt makes the force weaker');
  },

  // ------------------------------------------------------------------------------------------------------ numbers from papers

  /** Energy of a salt of hard balls: Gutierrez-Valladares and others, Condens. Matter Phys. 14, 33003 (2011), tables 1 and 5, with sums of Ewald.
   *  A box with N ions has no wave longer than itself, and this makes the energy of each ion lower by 1 / (2 N). */
  paper_salt_1() { energies('1:1', [[0.1, 0.2685, 12000]], 0.003); },
  paper_salt_2() { energies('1:1', [[0.5, 0.4519, 9000], [1, 0.5475, 5000]], 0.003); },
  paper_salt_3() { energies('2:2', [[0.1, 2.051, 12000]], 0.015); },
  paper_salt_4() { energies('2:2', [[0.5, 2.727, 9000]], 0.015); },

  /** Pressure between plates: Moreira and Netz, Europhys. Lett. 52, 705 (2000) and Phys. Rev. Lett. 87, 078301 (2001), read from the figure */
  paper_plates_20() { pressures(20, 3, [[1.5, 0.455], [3, -0.063], [4, -0.119], [6, -0.075]]); },
  paper_plates_100() { pressures(100, 3, [[1.5, 0.383], [3, -0.239], [4, -0.365], [6, -0.431]]); },
  paper_plates_weak() { pressures(0.5, 1, [[2, 0.670], [5, 0.187]]); },

  /** Ions around a rod in a cell of 123.8 radii: Deserno, Holm and May, Macromolecules 33, 199 (2000), read from the figure. Their ions have a
   *  soft core, and ours are points. */
  paper_rod() {
    for (const [xi, size, list] of [[1.92, 2, [[1.5, 0.192], [2, 0.273], [5, 0.416], [20, 0.563]]], [2.88, 3, [[1.5, 0.380], [2, 0.479], [5, 0.602], [20, 0.702]]]]) {
      const l = 2.4, a = l / size, s = ranOf(kind('rod', { ...liquid(l), 'system.radius': a, 'system.spacing': l / xi, 'system.cell': 123.8 * a, 'system.amount': 72 }), 60000), p = s.profile();
      for (const [r, want] of list) same(valueAt(balance(p, 'counts'), a * r), want, 0.015, `ξ = ${xi}: part of the ions within ${r} radii`);
    }
  },

  /** Two walls that have nothing in common but Ξ */
  one_number() {
    said('wall', 'two walls with the same Ξ look the same');
    const make = (l, z, xi) => { const sigma = xi / (2 * PI * z ** 3 * l * l), mu = 1 / (2 * PI * z * l * sigma);  return { mu, p: ranOf(kind('wall', { ...liquid(l), 'ions.valence': z, 'system.sigma': sigma, 'system.cell': 15 * mu, 'system.amount': 72 * z }), 12000).profile() }; };
    for (const xi of [3, 30]) {
      const a = make(1.8, 1, xi), b = make(0.75, 3, xi);
      for (const x of [0.5, 1, 2, 4]) { const [u, v] = [a, b].map(({ mu, p }) => valueAt(balance(p, 'counts'), x * mu));  if (loud) console.log(`    Ξ = ${xi}, within ${x} μ: ${u} and ${v}`);  near(u, v, 0.012, `Ξ = ${xi}: part of the ions within ${x} μ`); }
    }
  },
});

/** A liquid in which the Bjerrum length has a given value, at 25 °C */
function liquid(l) { return { 'medium.solvent': 'other', 'medium.temperature': 25, 'medium.permittivity': 16710.095 / 298.15 / l }; }
function energies(salt, list, within) {
  for (const [c, want, sweeps] of list) {
    const s = ranOf(kind('salt', { ...liquid(0.714), 'ions.kind': salt, 'ions.salt': c, 'ions.size': 0.425, 'system.amount': 192 }), sweeps), [e, error] = average(s, 'energy').map((x) => x / 192);
    same(-(e + 1 / 384), want, within + 3 * error, `${salt}, ${c} mol/l: energy for each ion`);
  }
}
function pressures(xi, z, list) {
  const { l } = numbersOf(sceneOf()), sigma = xi / (2 * PI * z ** 3 * l * l), mu = 1 / (2 * PI * z * l * sigma);
  for (const [d, want] of list) {
    const s = ranOf(kind('plates', { 'ions.valence': z, 'system.sigma': sigma, 'system.distance': d * mu, 'system.amount': 120 * (z === 1 ? 1 : 2) }), 6000), [p, error] = average(s, 'pressure').map((x) => x / (2 * PI * l * sigma * sigma));
    same(p, want, 0.01 + 3 * error, `Ξ = ${xi}, ${d} μ: pressure`);
  }
}
