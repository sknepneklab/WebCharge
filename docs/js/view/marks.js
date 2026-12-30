// Words, arrows and circles on both pictures, and the titles above them.

import { balance, chargeAround, chargeInCloud, halfway, nearOf, piconewton, sizeOf, surfaceAt, valueAt, wayOf } from '../readouts.js';
import { numbersOf, temperatureOf } from '../scene.js';
import { megapascal } from '../theory.js';
import { $, format, measured, h } from '../ui/dom.js';

const percent = (x) => (Number.isFinite(x) ? `${(100 * x).toFixed(0)}%` : '—');
/** A number with its error, if that is known */
const about = (value, error, digits = 2) => (error > 0 ? measured(value, error) : format(value, digits));

/** The force between two plates (kT/nm³) or rods (kT/nm for each nm), in both pictures: [cloud, [ions, error]] */
export function forces(app) {
  const { frame: { status: { averages } }, viewer: { cloud } } = app, plates = app.scene.system.kind === 'plates';
  const [mean = NaN, error = NaN, n = 0] = averages[plates ? 'pressure' : 'force'] ?? [];
  return [plates ? cloud?.pressure ?? NaN : cloud?.across ?? NaN, n > 3 ? [mean, error] : [NaN, NaN]];
}

/** What the two pictures say, in a few words: [cloud, ions] */
export function headlines(app) {
  const { scene, frame, viewer: { cloud } } = app, { kind } = frame.plan, { profile, status, plan } = frame, some = profile?.samples > 20, wait = 'measuring …';
  if (status.settling && kind !== 'chain' && !plan.held) return ['', 'settling …'];
  if (kind === 'pair') {
    const l = plan.l, part = (which) => nearbyPart(profile, l, which);
    return l > plan.cell ? ['', ''] : [`within ℓ_B: ${percent(part('cloud'))}`, some ? `within ℓ_B: ${percent(part('counts'))}` : wait];
  }
  if (kind === 'salt') return [`half screened at ${format(halfway(chargeInCloud(cloud)))} nm`, some ? `half screened at ${format(halfway(chargeAround(profile)))} nm` : wait];
  if (kind === 'chain') return [`size ${format(sizeOf(frame.other, plan.beads), 2)} nm`, `size ${format(sizeOf(frame.places, plan.beads), 2)} nm`];
  if (kind === 'plates' || kind === 'rods') {
    if (scene.system.free) return [`distance ${format(status.other.distance)} nm`, `distance ${format(status.distance)} nm`];
    const [left, [right, error]] = forces(app), t = temperatureOf(scene), unit = kind === 'plates' ? megapascal(t) : piconewton(t), name = kind === 'plates' ? 'MPa' : 'pN/nm', say = (f, e) => `${about(f * unit, e * unit)} ${name}: they ${wayOf(f, e)}`.replace('they hardly', 'hardly');
    return [say(left), Number.isFinite(right) ? say(right, error) : wait];
  }
  if (plan.held) return ['', 'A fixed potential needs charges that move in the shapes, and image charges. This page does not have them.'];
  if (!profile) return ['', ''];
  if (kind === 'sphere' && scene.ions.salt > 0) {
    // Not in the outer half of the cell, where its wall pushes the ions about
    const from = surfaceAt(scene), most = (which) => { const { x, y } = balance(profile, which);  return y.reduce((a, b, i) => (x[i] - from < 0.5 * (plan.cell - from) ? Math.max(a, b) : a), 0); }, say = (v) => (v > 1.005 ? `it collects ${percent(v)} of what it needs` : 'it never collects more than it needs');
    return [say(most('cloud')), some ? say(most('counts')) : wait];
  }
  const manning = scene.view.near === 'manning', reach = manning ? nearOf(plan, scene) : surfaceAt(scene) + 1, say = (which) => {
    const part = reach > surfaceAt(scene) ? valueAt(balance(profile, which), reach) : 0;
    return manning ? `condensed: ${percent(part)}` : `within 1 nm: ${percent(part)}`;
  };
  return kind === 'drawn' && plan.ions.length > 1 ? ['', ''] : [say('cloud'), some ? say('counts') : wait];
}
function nearbyPart(profile, at, which) {
  if (!profile) return NaN;
  return valueAt(balance(profile, which), at);
}

const NAMES = {
  pair: ['The rule of Boltzmann', 'Partners, each on its own'], chain: ['No ions, screened forces', 'With all its ions'],
};
export function titles(app) {
  const { kind, held, alone } = app.frame.plan;
  if (kind === 'salt') return ['Poisson–Boltzmann: a slice of the cloud', app.scene.view.right === 'average' ? 'The ions: a slice of many moments' : 'The ions around one of them'];
  if (held) return ['Poisson–Boltzmann: a cloud', 'No picture of the ions'];
  return NAMES[kind] ?? (alone ? ['A cloud without repulsion', 'Ions without repulsion'] : ['Poisson–Boltzmann: a cloud', 'The ions themselves']);
}

let written = '';
/** The titles, a few times per second */
export function updateTitles(app) {
  if (!app.frame) return;
  const names = titles(app), lines = headlines(app), key = JSON.stringify([names, lines]);
  if (key === written) return;
  written = key;
  ['titleCloud', 'titleIons'].forEach((id, k) => {
    const [name, line] = $(id).children;
    name.textContent = names[k];
    line.replaceChildren(...lines[k].split(/_(\w)/).map((text, i) => (i % 2 ? h('sub', {}, text) : text)));
  });
}

const nice = (length) => { const p = 10 ** Math.floor(Math.log10(length));  return [5, 2, 1].map((m) => m * p).find((l) => l <= length * 1.0001) ?? p; };

/** Draws on the canvas above both pictures. */
export function annotate(ink, viewer, app) {
  const { plan, cloud, theme, panes, camera } = viewer, { scene, frame } = app, { kind, length, cell } = plan, { view } = scene;
  // One scale for both pictures
  const bar = nice((kind === 'drawn' || camera.width > 260 ? 90 : 60) / camera.scale), [pane] = panes, x0 = pane.x + 16, y0 = pane.y + pane.height - 18, wide = bar * camera.scale;
  viewer.write(`${Number(bar.toPrecision(2))} nm`, x0 + wide / 2, y0 - 11, { size: 11.5 });
  ink.strokeStyle = theme.ink(0.9);
  ink.lineWidth = 2;
  ink.beginPath();
  ink.moveTo(x0, y0 - 4);
  ink.lineTo(x0, y0);
  ink.lineTo(x0 + wide, y0);
  ink.lineTo(x0 + wide, y0 - 4);
  ink.stroke();
  if (!view.marks) return;

  const ring = (radius, words) => panes.forEach((p, k) => viewer.within(k, () => {
    const [sx, sy, s] = viewer.onScreen(k, 0, 0, 0), r = radius * s;
    if (r > 0.75 * Math.hypot(p.width, p.height)) return;
    ink.setLineDash([6, 5]);
    ink.beginPath();
    ink.arc(sx, sy, r, 0, 2 * Math.PI);
    ink.strokeStyle = theme.ember(0.95);
    ink.lineWidth = 1.8;
    ink.stroke();
    ink.setLineDash([]);
    const up = sy - r - 10 > p.y + 56;
    viewer.write(words, sx, up ? sy - r - 10 : Math.min(sy + r + 12, p.y + p.height - 34), { size: 13 });
  }));
  if (kind === 'pair') ring(plan.l, `ℓ_B = ${format(plan.l)} nm`);
  if (kind === 'salt') { const { kappa } = numbersOf(scene);  ring(1 / kappa, `λ_D = ${format(1 / kappa)} nm`); }
  if (kind === 'sphere' && view.near !== 'none') ring(nearOf(plan, scene), '1 nm from the surface');

  // From above, the force between plates would point at the eye.
  if (((kind === 'plates' && camera.axes[8] < 0.6) || kind === 'rods') && !scene.system.free) {
    const [left, [right, error]] = forces(app), { l, sigma } = numbersOf(scene), unit = kind === 'plates' ? 2 * Math.PI * l * sigma * sigma : (2 * l) / scene.system.spacing ** 2 / 14;
    [[left, 0], [right, error]].forEach(([force, wrong], k) => {
      if (!Number.isFinite(force) || Math.abs(force) < 2 * (wrong || 0)) return;
      const long = Math.min(74, Math.max(24, 0.16 * viewer.panes[k].height)), size = Math.min(1, 0.2 + 0.7 * Math.sqrt(Math.abs(force) / unit)) * long * (force > 0 ? 1 : -1), colour = theme.ember(1), d = k ? frame.status.distance : cloud?.distance ?? plan.gap ?? cell;
      viewer.within(k, () => {
        for (const side of [-1, 1]) {
          const at = kind === 'plates' ? [0, 0, side > 0 ? d + 0.3 : -0.3] : [side * (0.5 * d + scene.system.radius), 0, 0.5 * length], next = kind === 'plates' ? [0, 0, at[2] + side] : [at[0] + side, 0, at[2]];
          const [ax, ay] = viewer.onScreen(k, ...at), [bx, by] = viewer.onScreen(k, ...next), n = Math.hypot(bx - ax, by - ay) || 1, u = (bx - ax) / n, v = (by - ay) / n, start = size > 0 ? 6 : 6 - size;
          viewer.arrow(ax + start * u, ay + start * v, ax + (start + size) * u, ay + (start + size) * v, colour, 5);
        }
      });
    });
  }
  if (kind === 'drawn' && cloud?.forces?.length) {
    const t = temperatureOf(scene), sizes = cloud.forces.map(([x, y]) => Math.hypot(x, y)), most = Math.max(...sizes);
    viewer.within(0, () => scene.shapes.forEach(({ points }, k) => {
      const n = points.length / 2;
      let x = 0, y = 0;
      for (let i = 0; i < n; i++) { x += points[2 * i] / n;  y += points[2 * i + 1] / n; }
      if (!cloud.forces[k] || sizes[k] * piconewton(t) < 0.05) return;
      const [sx, sy] = viewer.onScreen(0, x, y, 0), s = (18 + 44 * Math.sqrt(sizes[k] / most)) / sizes[k], [fx, fy] = cloud.forces[k];
      viewer.arrow(sx, sy, sx + s * fx, sy - s * fy, theme.ember(1), 4);
      viewer.write(`${format(sizes[k] * piconewton(t), 2)} pN/nm`, sx, sy + (fy > 0 ? 14 : -14), { size: 11.5 });
    }));
  }
}
