// Builds the page around the App: top bar, tabs, status bar and what lies over the picture. Copied from WebDefects and adapted.

import { EXAMPLES } from '../examples/index.js';
import { App } from './app.js';
import { numbersOf, temperatureOf } from './scene.js';
import { PER_MOLAR, millivolt } from './theory.js';
import { live } from './ui/controls.js';
import { $, format, h } from './ui/dom.js';
import { GRAPHS, fillGraph, graphKey } from './ui/graphs.js';
import { icon } from './ui/icons.js';
import { updateLegends } from './ui/legend.js';
import { panels } from './ui/panels.js';
import { Sidebar } from './ui/sidebar.js';
import { shapeAt } from './tools/index.js';

function start() {
  const app = new App();
  window.charges = app;                          // for looking around in the console, and for tests
  app.sidebar = new Sidebar(panels(app));
  topBar(app);
  statusBar(app);
  toolbar(app);
  overPicture(app);
  keys(app);
  return app;
}

function topBar(app) {
  const labelled = (id, name, label, onclick) => {
    $(id).replaceChildren(h('span', { class: 'button__icon', html: icon(name, 18) }), h('span', { class: 'button__label' }, label));
    $(id).onclick = onclick;
  };
  $('exampleSelect').append(...EXAMPLES.map((e, i) => h('option', { value: e.id }, `${i + 1}. ${e.label}`)));
  $('exampleSelect').onchange = async (event) => {
    await app.openExample(event.target.value);
    app.sidebar.open('guide');
  };
  app.on('scene', () => { $('exampleSelect').value = app.scene.id; });
  const run = () => labelled('runPauseBtn', app.running ? 'pause' : 'run', app.running ? 'Pause' : 'Run', () => app.toggle());
  app.on('running', run);
  run();
  labelled('stepBtn', 'step', 'Step', () => app.step());
  labelled('resetBtn', 'reset', 'Reset', () => app.reset());
  $('snapshotBtn').innerHTML = icon('snapshot', 18);
  $('snapshotBtn').onclick = () => app.savePicture();
  $('recenterViewBtn').innerHTML = icon('recenter', 18);
  $('recenterViewBtn').onclick = () => { app.viewer.home();  app.viewer.fit(); };
  $('themeToggleBtn').onclick = () => app.setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  app.setTheme(document.documentElement.dataset.theme);
}

function statusBar(app) {
  const build = () => {
    const { kind } = app.scene.system, value = (read) => live(app, () => (app.current ? read(app.frame) : '—')), number = (name) => () => numbersOf(app.scene)[name];
    const nm = (read) => () => { const v = read();  return Number.isFinite(v) ? `${format(v)} nm` : '—'; };
    const { xi, Xi } = numbersOf(app.scene), second = kind === 'salt' || (kind === 'drawn' && app.scene.ions.salt) ? ['Debye length', nm(() => 1 / numbersOf(app.scene).kappa)] : Number.isFinite(Xi) ? ['Gouy–Chapman length', nm(number('mu'))] : ['Temperature', () => `${format(temperatureOf(app.scene))} °C`];
    const kT = (v) => `${format(v)} kT`, touch = () => kT(-numbersOf(app.scene).contact);
    const third = Number.isFinite(xi) ? ['Manning ξ', () => format(numbersOf(app.scene).xi)] : Number.isFinite(Xi) ? ['Coupling Ξ', () => format(numbersOf(app.scene).Xi)]
      : kind === 'pair' ? ['Energy where they touch', () => { const { l, z } = numbersOf(app.scene), { partner, radius } = app.scene.system;  return kT(((partner === 'equal' ? 1 : -1) * z * z * l) / radius); }] : kind === 'drawn' ? ['Shapes', () => String(app.scene.shapes.length)] : ['Where + and − touch', touch];
    $('statusbar').replaceChildren(...[
      ['Bjerrum length', nm(number('l'))], second, third,
      ['Ions', ({ plan }) => String(plan.ions.reduce((sum, [, n]) => sum + n, 0) || '—')],
      ['Sweeps', ({ status: { sweeps } }) => sweeps.toLocaleString('en')],
      ['Sweeps/s', () => (app.running && Number.isFinite(app.pace?.value) ? format(app.pace.value) : '—')],
      ['Frames/s', () => (app.running && Number.isFinite(app.viewer.fps) ? app.viewer.fps.toFixed(0) : '—')],
    ].map(([name, read]) => h('div', { class: 'statusbar__item' }, h('span', {}, name), h('strong', {}, value(read)))));
  };
  app.on('scene', build);
  build();
}

function toolbar(app) {
  const bar = $('toolbar');
  let shown = [];
  const update = () => {
    $('overlayCanvas').classList.toggle('is-aiming', app.tool !== app.tools[0]);
    shown.forEach(([tool, button]) => button.setAttribute('aria-pressed', String(tool === app.tool)));
  };
  const build = () => {
    const usable = app.tools.filter((tool) => tool && (!tool.for || tool.for.includes(app.scene.system.kind)));
    if (!usable.includes(app.tool)) app.useTool(app.tools[0]);
    shown = usable.map((tool) => [tool, h('button', {
      type: 'button', class: 'toolbar__tool', title: `${tool.label} (${tool.key.toUpperCase()})`, 'aria-label': tool.label, 'aria-keyshortcuts': tool.key,
      html: icon(tool.icon, 20), onclick: () => app.useTool(tool),
    })]);
    bar.replaceChildren(...shown.flatMap(([, button], i) => (i === 1 ? [h('hr', {}), button] : [button])));
    bar.hidden = shown.length < 2;
    app.showCaption();
    update();
  };
  app.on('tool', update);
  app.on('scene', build);
  build();
}

function overPicture(app) {
  // What the colours mean, a few times per second. The last change always gets there.
  let lastLegend = 0, legendKey = '', later = 0;
  const legends = () => {
    clearTimeout(later);
    lastLegend = performance.now();
    updateLegends(app);
  };
  app.on('coloured', () => {
    const wait = 250 - (performance.now() - lastLegend), { view } = app.scene, key = [view.near, view.field, view.background, app.viewer.dark, app.frame?.system].join('|');
    clearTimeout(later);
    if (key !== legendKey || wait <= 0) legends();
    else later = setTimeout(legends, wait);
    legendKey = key;
  });

  const zoom = () => { $('zoomLabel').textContent = `${Math.round((100 * app.viewer.camera.scale) / app.viewer.camera.fitted)}%`; };
  app.on('view', zoom);
  zoom();

  // One graph can lie below the pictures
  const wide = matchMedia('(min-width: 1101px)');
  const cover = () => {
    const help = wide.matches || $('caption').hidden ? 0 : $('caption').offsetHeight + 8;             // on a small screen the help of a tool lies there as well
    app.viewer.cover((app.card ? $('graphCard').offsetHeight + (wide.matches ? 14 : 8) : 0) + help);
  };
  new ResizeObserver(cover).observe($('caption'));
  const showGraph = () => {
    const spec = GRAPHS[app.scene.view.graph], box = $('graphCard');
    if (app.card?.spec === spec) return;
    box.hidden = !spec;
    box.replaceChildren();
    app.card = null;
    if (spec) {
      const graph = spec.make();
      box.append(h('div', { class: 'graph-card__head' }, h('strong', {}, spec.label), ...[graphKey(spec)].filter(Boolean),
        h('button', { type: 'button', class: 'notice__close', 'aria-label': 'Close graph', onclick: () => app.change('view', 'graph', 'none') }, '×')), graph.element);
      app.card = { spec, graph, refresh: () => fillGraph(spec, graph, app) };
      app.card.refresh();
    }
    cover();
  };
  wide.addEventListener('change', cover);
  app.on('graph', showGraph);
  app.on('scene', showGraph);
  app.on('refresh', () => app.card?.refresh());

  // What is under the pointer
  const describe = (p) => {
    const box = $('hoverCard'), { frame, viewer } = app, rows = [], show = !!p && !!frame && app.current && !$('overlayCanvas').classList.contains('is-dragging');
    let title = '';
    if (show && p.ion !== undefined && viewer.places) {
      const kind = frame.kinds[p.ion], z = frame.plan.ions[kind]?.[0], at = viewer.places.subarray(3 * p.ion, 3 * p.ion + 3), { kind: what, radius } = frame.plan;
      title = kind < 0 || kind > 127 ? 'Bead with the charge −1' : `Ion with the charge ${z > 0 ? '+' : '−'}${Math.abs(z)}`;
      const far = { wall: [at[2], 'from the wall'], plates: [at[2], 'from the lower plate'], rod: [Math.hypot(at[0], at[1]) - radius, 'from the rod'], sphere: [Math.hypot(...at) - radius, 'from the sphere'], pair: [Math.hypot(...at), 'from the charge in the middle'], salt: [Math.hypot(...at), 'from the ion in the middle'] }[what];
      if (far && !(what === 'salt' && far[0] < 1e-6)) rows.push(h('div', {}, h('strong', {}, `${format(Math.max(0, far[0]), 2)} nm `), far[1]));
    } else if (show && p.at && viewer.cloud?.type === 'plane') {
      const { n, side, potential, density, valences, cell } = viewer.cloud, [i, j] = p.at.map((x) => Math.max(0, Math.min(n - 1, Math.floor((x / side + 0.5) * n)))), k = shapeAt(app.scene.shapes, p.at), t = millivolt(temperatureOf(app.scene)), zero = frame.plan.held ? 0 : potential[Math.floor((0.5 - (0.5 * cell) / side) * n + 1) * (n + 1)];
      title = k >= 0 ? (frame.plan.held ? 'Shape with a fixed potential' : `Shape with ${format(app.scene.shapes[k].value)} e for each nm²`) : `${format(p.at[0], 2)}, ${format(p.at[1], 2)} nm`;
      rows.push(h('div', {}, 'Potential ', h('strong', {}, `${format((potential[j * n + i] - zero) * t, 2)} mV`)));
      if (k < 0) valences.forEach((z, m) => rows.push(h('div', {}, `Ions ${z > 0 ? '+' : '−'}${Math.abs(z)}: `, h('strong', {}, `${format(density[m][j * n + i] / PER_MOLAR, 2)} mol/l`))));
    }
    box.hidden = !title;
    if (!title) return;
    box.replaceChildren(h('div', { class: 'hover-card__title' }, title), ...rows);
    const { width, height } = viewer;
    box.style.left = `${p.sx + 18 + box.offsetWidth > width ? p.sx - 14 - box.offsetWidth : p.sx + 18}px`;
    box.style.top = `${Math.min(height - box.offsetHeight - 8, p.sy + 18)}px`;
  };
  app.on('hover', describe);
  app.on('refresh', () => describe(app.viewer.pointer && app.viewer.look(app.viewer.pointer.sx, app.viewer.pointer.sy)));
}

function keys(app) {
  addEventListener('keydown', (event) => {
    if (event.target.closest('input, select, textarea')) return;
    const command = event.metaKey || event.ctrlKey;
    if (command && event.key.toLowerCase() === 'z' && !event.shiftKey) {
      event.preventDefault();
      app.undo();
      return;
    }
    if (command || event.altKey) return;
    const actions = {
      ' ': () => app.toggle(),
      '.': () => app.step(),
      0: () => { app.viewer.home();  app.viewer.fit(); },
      '+': () => app.viewer.zoom(1.2),
      '=': () => app.viewer.zoom(1.2),
      '-': () => app.viewer.zoom(1 / 1.2),
      a: () => { app.change('view', 'right', app.scene.view.right === 'ions' ? 'average' : 'ions');  app.sidebar.renderPanel(); },
      u: () => app.undo(),
      // One thing at a time: what a tool has begun, an open drawer, the tool
      Escape: () => app.tool.cancel?.() || app.sidebar.closeDrawer() || app.useTool(app.tools[0]),
    };
    const tool = app.tools.find((t) => t?.key === event.key.toLowerCase() && (!t.for || t.for.includes(app.scene.system.kind)));
    const action = actions[event.key] ?? (tool && (() => app.useTool(tool)));
    if (!action || (event.key === ' ' && event.target.closest('button'))) return;
    event.preventDefault();
    action();
    app.viewer.invalidate();
  });
}

try {
  const app = start();
  await app.engine.ready;
  await app.openExample(new URL(location.href).searchParams.get('example'));
} catch (error) {
  console.error(error);
  const box = $('notice');
  box.hidden = false;
  box.classList.add('is-problem');
  box.textContent = `The page could not start. ${error.message}`;
}
