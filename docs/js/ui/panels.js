// The tabs of the side panel. The way they are built is copied from WebDefects.

import { EXAMPLES } from '../../examples/index.js';
import { REFERENCES } from '../references.js';
import { KINDS, SALTS, SOLVENTS, numbersOf, permittivityOf, temperatureOf } from '../scene.js';
import { megapascal, millivolt } from '../theory.js';
import { piconewton } from '../readouts.js';
import { controls, live, metrics } from './controls.js';
import { download, format, measured, h } from './dom.js';
import { fillGraph, graphKey, graphsFor } from './graphs.js';

const button = (label, onclick, properties = {}) => h('button', { type: 'button', class: 'button', onclick, ...properties }, label);
const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

export function panels(app) {
  const { slider, select, checkbox, choice, section } = controls(app);
  const help = (html) => h('p', { class: 'help-text', html });
  const equation = (html) => h('p', { class: 'equation', html });
  const rows = (...children) => h('div', { class: `action-row${children.length === 1 ? ' action-row--single' : ''}` }, ...children);

  const valence = () => choice('ions', 'valence', 'Charge of the counterions', [[1, '+1'], [2, '+2'], [3, '+3']]);
  const temperature = (hint) => slider('medium', 'temperature', 'Temperature, °C', { min: 0, max: 100, step: 1, hint });
  const solvent = () => select('medium', 'solvent', 'Liquid', Object.entries(SOLVENTS).map(([key, { label }]) => [key, label]));
  const cell = (hint) => {
    const { kind } = app.scene.system, far = ['wall', 'rod', 'sphere'].includes(kind) && app.scene.ions.salt === 0;
    const label = kind === 'wall' ? 'Height of the cell, nm' : kind === 'drawn' ? 'Side of the cell, nm' : 'Radius of the cell, nm';
    return slider('system', 'cell', label, far ? { min: 1.5, max: 3000, log: true, onRelease: false, hint } : { min: kind === 'drawn' ? 5 : 3, max: kind === 'drawn' ? 16 : 14, step: 0.1, onRelease: true, hint });
  };
  const distance = () => {
    const { system: s } = app.scene;
    return slider('system', 'distance', s.kind === 'plates' ? 'Distance <i>d</i> of the plates, nm' : 'Distance <i>D</i> of the axes, nm', s.kind === 'plates' ? { min: 0.1, max: 6, log: true, onRelease: false } : { min: 2 * s.radius + 0.1, max: 0.9 * s.cell, step: 0.05, onRelease: true });
  };
  /** Controls that a guide can ask for */
  const CONTROLS = {
    valence, temperature, solvent, cell, distance,
    salt: () => slider('ions', 'salt', 'Salt, mol/l', { min: 0.001, max: 1, log: true, onRelease: true, zero: app.scene.system.kind !== 'salt' }),
    free: () => checkbox('system', 'free', 'Let them move by themselves'),
    right: () => choice('view', 'right', 'Right picture', [['ions', 'Ions now'], ['average', 'Many moments']]),
  };

  /** What the engine makes of the settings, in one box */
  const status = () => h('section', { class: 'panel-section' }, h('div', { class: 'model-status' }, live(app, () => {
    if (!app.current) return '';
    const { plan } = app.frame, names = plan.ions.map(([z, n]) => `${n} with ${z > 0 ? '+' : '−'}${Math.abs(z)}`).join(', ');
    const box = { wall: `on ${format(plan.length)} × ${format(plan.length)} nm`, plates: `between two pieces of ${format(plan.length)} × ${format(plan.length)} nm`, rod: `on ${format(plan.length)} nm of the rod`, rods: `on ${format(plan.length)} nm of both rods`, sphere: 'in the whole cell', salt: `in a cube of ${format(plan.length)} nm`, chain: 'in the whole cell', drawn: `on ${format(plan.length)} nm of length`, pair: '' }[plan.kind];
    if (plan.held) return 'Salt from a reservoir, and no single ions.';
    return `${plan.kind === 'pair' ? 'Partners' : 'Ions'}: ${names} ${box}. In total the system is neutral${plan.kind === 'pair' ? ' only with one partner; the others are copies' : ''}.`;
  })));

  // ---------------------------------------------------------------- System
  function system(panel) {
    const { scene } = app, s = scene.system, once = { onRelease: true }, { kind } = s, salted = scene.ions.salt > 0;
    panel.append(...[
      section('What is charged',
        select('system', 'kind', 'System', Object.entries(KINDS).map(([key, { label }]) => [key, label])),
        kind === 'pair' && [choice('system', 'partner', 'The other charge', [['opposite', 'Opposite'], ['equal', 'Equal']]), slider('system', 'radius', 'Closest distance of both, nm', { min: 0.3, max: 1.5, step: 0.05, ...once }), cell()],
        (kind === 'wall' || kind === 'plates') && slider('system', 'sigma', 'Charges for each nm²', { min: 0.05, max: 2, step: 0.01, ...once, hint: 'DNA has 0.94. The charge is negative and smooth.' }),
        (kind === 'rod' || kind === 'rods') && [slider('system', 'spacing', 'Distance <i>b</i> from charge to charge along the rod, nm', { min: 0.1, max: 3, log: true, ...once, hint: 'DNA has 0.17. The charge is negative, and smeared out evenly.' }), slider('system', 'radius', 'Radius of the rod, nm', { min: 0.3, max: 2, step: 0.05, ...once })],
        kind === 'sphere' && [slider('system', 'charge', 'Charge of the sphere, −e', { min: 6, max: 180, step: 6, ...once }), slider('system', 'radius', 'Radius of the sphere, nm', { min: 0.5, max: 5, step: 0.1, ...once })],
        kind === 'chain' && slider('system', 'beads', 'Beads, each with the charge −1', { min: 12, max: 60, step: 6, ...once }),
        kind === 'plates' && distance(), kind === 'rods' && distance(),
        KINDS[kind].moves && [checkbox('system', 'free', 'Let them move by themselves'), scene.system.free && help('In both pictures the same rule moves them. No other force acts on them.')],
        ['wall', 'rod', 'rods', 'sphere', 'chain'].includes(kind) && cell(kind === 'chain' || (salted && kind !== 'wall') ? 'With salt, a large cell needs many ions.' : null)),
      kind === 'drawn' && section('Shapes',
        help('Every shape is infinitely long in the direction towards you. Draw with the tools at the right of the picture.'),
        choice('system', 'hold', 'What is given', [['charge', 'Charge'], ['potential', 'Potential']]),
        slider('hand', 'radius', 'Radius of the brush, nm', { min: 0.3, max: 2, step: 0.05 }),
        s.hold === 'charge' ? slider('hand', 'charge', 'Charge for each nm² of the next shape', { min: -1.5, max: 1.5, step: 0.05 }) : slider('hand', 'potential', 'Potential of the next shape, kT/e', { min: -6, max: 6, step: 0.25, hint: `1 kT/e is ${format(millivolt(temperatureOf(scene)))} mV.` }),
        cell(),
        rows(button('Take all away', () => app.setShapes([]), { disabled: !scene.shapes.length }), button('Undo', () => app.undo(), { title: 'Take back the last change (U)', disabled: !app.before.length }))),
      kind !== 'drawn' && !['pair', 'sphere', 'chain'].includes(kind) && section('Size of the sample',
        slider('system', 'amount', kind === 'salt' ? 'Ions in the box' : 'Fixed charges in the box', { min: 36, max: kind === 'salt' ? 360 : 240, step: 12, ...once, hint: 'More of them take more time, and the averages get better.' })),
      status(),
      section('Random numbers', slider('system', 'seed', 'Number that starts them', { min: 1, max: 100, step: 1, ...once })),
    ].filter(Boolean));
  }

  // ---------------------------------------------------------- Liquid and ions
  function medium(panel) {
    const { scene } = app, { medium: m, ions, system: s } = scene, kind = KINDS[s.kind], number = (name) => () => numbersOf(app.scene)[name];
    const mixed = ions.salt > 0 || s.kind === 'salt' || s.kind === 'chain';
    panel.append(...[
      section('Liquid',
        solvent(),
        m.solvent === 'water' && temperature('Hot water shields charges less. Its permittivity falls faster than the temperature rises.'),
        m.solvent === 'other' && [temperature(), slider('medium', 'permittivity', 'Relative permittivity <i>ε</i>', { min: 2, max: 100, step: 0.5 })]),
      section('Ions',
        s.kind !== 'salt' && valence(),
        s.kind === 'pair' && help('The charge in the middle has the same number.'),
        kind.salt && s.kind !== 'salt' && s.hold !== 'potential' && [
          h('label', { class: 'checkbox' }, (() => { const input = h('input', { type: 'checkbox', onchange: () => app.change('ions', 'salt', input.checked ? 0.05 : 0) });  input.checked = ions.salt > 0;  return input; })(), h('span', {}, 'With salt'))],
        (ions.salt > 0) && [slider('ions', 'salt', 'Salt, mol/l', { min: 0.001, max: 1, log: true, onRelease: true }), select('ions', 'kind', 'Kind of salt', Object.keys(SALTS).map((key) => [key, `${key}, such as ${{ '1:1': 'NaCl', '2:1': 'MgCl₂', '2:2': 'MgSO₄', '3:1': 'spermidine with Cl' }[key]}`]))],
        mixed && slider('ions', 'size', 'Diameter of the ions, nm', { min: 0.25, max: 0.8, step: 0.01, onRelease: true, hint: 'Points with opposite charges would fall into each other, so with salt every ion is a hard ball.' }),
        ['wall', 'rod', 'sphere', 'drawn'].includes(s.kind) && s.hold !== 'potential' && checkbox('ions', 'alone', 'Ions do not feel each other')),
      h('section', { class: 'panel-section' }, h('h2', {}, 'Lengths and numbers'), metrics(app, [
        ['Permittivity <i>ε</i>', () => permittivityOf(app.scene)],
        ['Bjerrum length <i>ℓ</i><sub>B</sub>, nm', number('l')],
        ...(ions.salt > 0 ? [['Debye length <i>λ</i><sub>D</sub> of the salt, nm', () => 1 / numbersOf(app.scene).kappa]] : []),
        ...(Number.isFinite(numbersOf(scene).sigma) ? [['Charge <i>σ</i>, e/nm²', number('sigma')], ['Gouy–Chapman length <i>μ</i>, nm', number('mu')], ['Coupling <i>Ξ</i> = 2π<i>z</i>³<i>ℓ</i><sub>B</sub>²<i>σ</i>', number('Xi')]] : []),
        ...(s.kind === 'rod' || s.kind === 'rods' ? [['Manning number <i>ξ</i> = <i>zℓ</i><sub>B</sub>/<i>b</i>', number('xi')]] : []),
        ...(mixed ? [['Two opposite ions that touch, kT', () => -numbersOf(app.scene).contact]] : []),
      ]), help('<i>ℓ</i><sub>B</sub>: distance at which two charges e have the energy kT. <i>μ</i>: distance from the wall at which one ion has gained kT. <i>Ξ</i>: how strongly ions near the wall push each other. For small <i>Ξ</i> a cloud is right, and for large <i>Ξ</i> it is not.')),
      section('Speed', slider('method', 'speed', 'Sweeps for each frame', { min: 1, max: 1000, log: true, hint: 'One sweep is one try for each ion. This is <b>not time</b>: ions in water do not move like this. Only the averages are right.' })),
    ].filter(Boolean));
  }

  // --------------------------------------------------------------- Display
  function display(panel) {
    const { scene } = app, { system: s, view } = scene;
    panel.append(...[
      section('Right picture', choice('view', 'right', 'Show', [['ions', 'Ions now'], ['average', 'Many moments']]),
        help(view.right === 'average' ? 'All places where ions have been lately, one dot for each. This is the picture to compare with the cloud at the left.' : 'One moment. Key A changes to the places of many moments.')),
      ['wall', 'rod', 'sphere'].includes(s.kind) && section('Ions near the surface', select('view', 'near', 'Show in red', [['none', 'All ions'], ['nanometre', 'Within 1 nm'], ...(s.kind === 'rod' && !scene.ions.salt ? [['manning', 'Condensed ones']] : [])])),
      section('On top of it',
        checkbox('view', 'marks', 'Forces and lengths'),
        (s.kind === 'drawn' || s.kind === 'rods') && checkbox('view', 'field', 'Potential, as colours')),
      section('View',
        s.kind !== 'drawn' && checkbox('view', 'spin', 'Turn slowly'),
        select('view', 'background', 'Background', [['paper', 'Paper'], ['white', 'White'], ['black', 'Black']])),
      graphsFor(scene).length > 0 && section('Graph below the pictures', select('view', 'graph', 'Show', [['none', 'None'], ...graphsFor(scene).map(([key, g]) => [key, g.label])])),
    ].filter(Boolean));
  }

  // -------------------------------------------------------------- Analysis
  function analysis(panel) {
    const { scene } = app, { kind } = scene.system, t = temperatureOf(scene);
    const mean = (name, unit = 1) => () => { const [m, e, n] = (app.current && app.frame.status.averages[name]) || [];  return n > 3 ? measured(unit * m, unit * e) : '…'; };
    const cloud = (read) => () => { const v = app.current && app.viewer.cloud ? read(app.viewer.cloud) : NaN;  return Number.isFinite(v) ? format(v, 4) : '—'; };
    const group = (title, list, text) => h('section', { class: 'panel-section' }, h('h2', {}, title), metrics(app, list), ...(text ? [help(text)] : []));
    const MPa = megapascal(t), pN = piconewton(t);
    if (kind === 'plates' && !scene.system.free) panel.append(group('Pressure, MPa', [['Poisson–Boltzmann', cloud((c) => c.pressure * MPa)], ['Ions: from the energy', mean('pressure', MPa)], ['Ions: at the plates', mean('contact', MPa)], ['Ions: in the middle', mean('middle', MPa)]], 'The same pressure in three ways. If they disagree by more than their errors, the averages are not good yet.'));
    else if (kind === 'wall' && !scene.ions.salt) panel.append(group('Pressure on the end of the cell, MPa', [['Poisson–Boltzmann', cloud((c) => c.pressure * MPa)], ['Ions: at the wall', mean('contact', MPa)], ['Ions: at the end of the cell', mean('far', MPa)]], 'The same pressure in two ways.'));
    else if (kind === 'rods' && !scene.system.free) panel.append(group('Force for each nm of length, pN', [['Poisson–Boltzmann', cloud((c) => c.across * pN)], ['Ions', mean('force', pN)]], 'Positive: they push each other away.'));
    else if (kind === 'chain') panel.append(group('Chain, nm²', [['Size², screened forces', () => { const a = app.current && app.frame.status.other.averages?.gyration2;  return a?.[2] > 3 ? measured(a[0], a[1]) : '…'; }], ['Size², with ions', mean('gyration2')], ['From end to end², with ions', mean('end2')]], 'Mean squares. Their roots are the lengths in the pictures.'));
    if (KINDS[kind].moves && scene.system.free) panel.append(group('Mean distance, nm', [['Ions', mean('distance')]]));
    if (scene.system.hold !== 'potential') panel.append(group('Run', [['Energy of all charges, kT', () => (app.current ? app.frame.status.energy : NaN)], ['Its mean', mean('energy')], ['Sweeps', () => (app.current ? app.frame.status.sweeps.toLocaleString('en') : '')], ['Tries that worked: single ions, jumps, groups, chain or distance', () => (app.current ? app.frame.status.taken.map((v) => (Number.isFinite(v) ? `${(100 * v).toFixed(0)}%` : '—')).join(', ') : '')]], 'The ± is one standard error, from blocks of the run that are so long that they do not depend on each other.'));
    panel.append(section('Averages', rows(button('Begin all averages again', () => app.try(() => app.engine.send('forget'))))));

    // Filled at once, because no new frame comes while the run is paused
    const notes = {
      law: 'Both axes are logarithmic, so 1/<i>r</i> is a straight line.',
      neighbours: 'Lines: Poisson–Boltzmann around one ion. Points: the ions, averaged over all of them.',
      cloud: 'At 0 the cloud has balanced the ion completely.',
      profile: 'The vertical axis is logarithmic.',
      cost: 'For one single ion at a surface with the charge density of this system. It goes up if the ion is held back, and down if it gets away.',
      freedom: 'All three surfaces have the same charge for each nm². This is calculated in the background, without salt.',
      pressure: 'Calculated in the background with 120 charges.', force: 'Calculated in the background with 96 charges. The round cell has a small effect at large distances.',
      sizes: 'Calculated in the background, with the salt that is chosen now.',
    };
    for (const [key, spec] of graphsFor(scene)) {
      const graph = spec.make(), refresh = () => fillGraph(spec, graph, app);
      panel.append(h('section', { class: 'panel-section' }, h('h2', {}, spec.label), graph.element, ...[graphKey(spec), notes[key] && help(notes[key])].filter(Boolean)));
      app.shownGraphs.add({ element: graph.element, refresh, spec });
      refresh();
    }
  }

  // ---------------------------------------------------------------- Export
  function exporting(panel) {
    const message = h('p', { class: 'help-text', role: 'status' });
    const attempt = async (action) => {
      message.textContent = '';
      try { await action(); } catch (error) { message.textContent = `Not done. ${error instanceof SyntaxError ? 'This file is not valid JSON.' : error.message}`; }
    };
    const input = h('input', {
      type: 'file', accept: 'application/json,.json', hidden: true,
      onchange: () => attempt(async () => {
        const file = input.files[0];
        input.value = '';
        if (file) await app.loadScene(JSON.parse(await file.text()));
      }),
    });
    const group = (title, about, ...children) => h('section', { class: 'panel-section' }, h('h2', {}, title), h('p', { class: 'panel-section__desc' }, about), rows(...children));
    panel.append(
      group('Picture', 'Both pictures as one PNG file. The large one has three times as many pixels in each direction, for print.', button('Save picture', () => app.savePicture()), button('Large picture', () => app.savePicture(3))),
      group('Tables', 'In CSV format: the course of the run, the mean number of ions at each distance in both pictures, and the curve that was calculated in the background.',
        button('Course of the run', () => app.saveHistory()), button('Ions and distance', () => attempt(() => app.saveProfile())), button('Curve', () => attempt(() => app.saveCurve()))),
      message, input,
      group('Everything', 'All settings and the ions as they are now, as a JSON file that this page can load again. Nothing is stored on a server.',
        button('Save everything', () => attempt(async () => download(app.fileName('scene', 'json'), JSON.stringify(await app.present()), 'application/json'))), button('Load', () => input.click())),
      group('For Python', 'The system as plain numbers, and a script for NumPy that reads them, adds up the energy again, solves the Poisson–Boltzmann equation in its own way and moves the ions itself. It was written separately from this page, so it is also a check.',
        button('Save the numbers', () => attempt(async () => download(app.fileName('python', 'json'), JSON.stringify(await app.forPython()), 'application/json'))),
        button('Save the script', () => attempt(async () => download('charges.py', await (await fetch('./assets/charges.py')).text(), 'text/x-python')))));
  }

  // ----------------------------------------------------------------- Guide
  const rich = (tag, html, properties = {}) => h(tag, { ...properties, html });

  function guide(panel) {
    const example = EXAMPLES.find((e) => e.id === app.scene.id);
    if (example) {
      const { intro, controls: wanted = [], sections, references = [] } = example.guide;
      panel.append(h('section', { class: 'panel-section guide' },
        h('h2', {}, example.label), ...[intro].flat().map((text) => rich('p', text)),
        ...wanted.map((name) => CONTROLS[name]()),
        ...sections.flatMap((s) => [
          h('h3', {}, s.title),
          ...(s.body ?? []).map((text) => rich('p', text)),
          s.equation && equation(s.equation),
          ...(s.equation ? s.more ?? [] : []).map((text) => rich('p', text)),
          s.tries && h('div', { class: 'tries' }, ...s.tries.map((t) => button(t.label, () => app.attempt(t)))),
          s.list && h('ul', {}, ...s.list.map((text) => rich('li', text))),
          ...(s.after ?? []).map((text) => rich('p', text)),
          ...(s.equation ? [] : s.more ?? []).map((text) => rich('p', text)),
        ].filter(Boolean))));
      if (references.length) panel.append(sources('Further reading', references));
    }
    panel.append(h('section', { class: 'panel-section guide' },
      h('h2', {}, 'The two pictures'),
      rich('p', 'Both show the <b>same system</b>, at the same scale. <b>Left</b>: every ion is smeared out into a smooth cloud, and the cloud is in balance with itself. This is the Poisson–Boltzmann equation. More dots mean more ions. <b>Right</b>: the ions themselves. Each one is a point or a ball, and each feels every other one with a true 1/<i>r</i>.'),
      rich('p', 'The right picture is moved by chance (<b>Monte Carlo</b>). An ion tries a new place, and a rule that looks at the energy says if it may go there. The averages are right, but the way is not: <b>real ions do not move like this</b>. Some of the moves are jumps.'),
      h('h2', { style: 'margin-top: 18px' }, 'With the mouse'),
      h('ul', {}, ...['<b>Drag</b> turns both pictures, <b>wheel</b> zooms, and the <b>right</b> button or <b>Shift + drag</b> moves them.', 'Keys: space runs or pauses, A changes the right picture between one moment and many, 0 shows everything.'].map((text) => rich('li', text)))));
    panel.append(sources('About electrostatics in soft matter', ['levin2002', 'naji2005', 'grosberg2002']));
  }

  function sources(title, keys) {
    return h('section', { class: 'panel-section' }, h('h2', {}, title), h('ul', { class: 'sources' },
      ...keys.map((key) => { const [text, doi] = REFERENCES[key];  return h('li', {}, `${text}. `, ...(doi ? [link(`https://doi.org/${doi}`, `doi:${doi}`)] : [])); })));
  }

  // --------------------------------------------------------------- Credits
  function credits(panel) {
    const part = (title, ...text) => h('section', { class: 'panel-section guide' }, h('h2', {}, title), ...text.map((html) => rich('p', html)));
    panel.append(
      part('This page', '<b>Rastko Sknepnek</b><br>University of Dundee', 'The code of this page was written by <b>Claude Opus 5.6</b>, an AI model made by Anthropic, at the request of Rastko Sknepnek. The file <b>README.md</b> says where each part comes from.', 'The page runs in your browser and sends nothing to a server. Its look is that of Active Matter Explorer by Rastko Sknepnek and Daniel Matoz Fernandez, and of the pages made after it, such as Defect Explorer and Field Explorer.'),
      part('How it is calculated',
        'The engine is written in C++ and compiled to WebAssembly. <b>The cloud</b>: the Poisson–Boltzmann equation is solved with Newton’s method, on a line for walls, rods and spheres, and on a grid for two rods and drawn shapes. <b>The ions</b>: every pair is counted with 1/<i>r</i>. Where the system is periodic, all copies are counted as well, not only the nearest ones.',
        'Both pictures have <b>the same number of ions in the same closed cell</b>. Only two pictures at the left take their ions from a reservoir: the cloud around one ion of a salt, and shapes with a fixed potential.',
        'Without salt, ions are points. With salt they are hard balls, because points with opposite charges would fall into each other. The cloud at the left always has points.',
        'The file <b>notes/validation.md</b> says what was compared with exact results and with published numbers, and what was not.'),
      part('What is not here', 'The liquid is only a number, the permittivity. There are no water molecules, no difference between kinds of ions with the same charge, no van der Waals forces, no flow, and no image charges: walls and rods have the permittivity of the liquid.', 'Real DNA has single charges, two grooves and water that is bound to it. Here it is a smooth rod.'),
      sources('Models and methods', ['gouy1910', 'chapman1913', 'debye1923', 'bjerrum1926', 'malmberg1956', 'metropolis1953', 'lal1969', 'gordon1995', 'wennerstrom1982', 'moreira2000', 'gutierrez2011']));
  }

  return [
    { id: 'guide', label: 'Guide', icon: 'notes', render: guide },
    { id: 'system', label: 'System', icon: 'system', render: system },
    { id: 'medium', label: 'Liquid and ions', icon: 'parameters', render: medium },
    { id: 'display', label: 'Display', icon: 'visualisation', render: display },
    { id: 'analysis', label: 'Analysis', icon: 'analysis', render: analysis },
    { id: 'export', label: 'Export', icon: 'export', render: exporting },
    { id: 'credits', label: 'Credits', icon: 'credits', render: credits },
  ];
}
