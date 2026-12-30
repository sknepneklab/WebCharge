// The whole page, run in Node with a stand-in for the browser: every example, tab, button, tool and file. The way it is organised is
// copied from WebDefects.
//
//   node tests/whole.mjs [group ...]

import { Element, close, drag, drawn, narrow, press, problems, saved } from './browser.mjs';
import { near, ok, runGroups } from './common.mjs';

await import('../docs/js/main.js');
const { EXAMPLES } = await import('../docs/examples/index.js'), { graphsFor } = await import('../docs/js/ui/graphs.js'), { KINDS } = await import('../docs/js/scene.js');
const app = window.charges, $ = (id) => document.getElementById(id), pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (condition, what, seconds = 30) => { for (const start = performance.now(); !condition(); await pause(2)) if (performance.now() - start > 1000 * seconds) throw new Error(`${what} took too long`); };
/** Nothing has gone wrong since the last look */
const fine = (what) => ok(!problems.length, `${what}: ${problems.splice(0).slice(0, 3).join(' | ')}`);
const tabs = ['guide', 'system', 'medium', 'display', 'analysis', 'export', 'credits'], panel = () => $('sidePanelBody');
const buttonNamed = (text, box = panel()) => box.querySelectorAll('button').find((b) => b.textContent === text);
const problem = () => ($('notice').hidden ? '' : $('notice').textContent), status = () => app.frame.status, wrong = /undefined|NaN|\[object/;
const picture = $('overlayCanvas'), at = (pane, x, y, z = 0) => app.viewer.onScreen(pane, x, y, z).slice(0, 2), titles = () => `${$('titleCloud').textContent} ${$('titleIons').textContent}`;
await until(() => app.current, 'the first example');

/** Each example, each tab, and each button of its guide */
async function examples(from, to) {
  for (const e of EXAMPLES.slice(from, to)) {
    await app.openExample(e.id);
    ok(app.scene.id === e.id && $('exampleSelect').value === e.id && !problem() && app.running, `${e.id} is open and runs ${problem()}`);
    for (const tab of tabs) {
      app.sidebar.open(tab);
      ok(panel().textContent.length > 60 && !wrong.test(panel().textContent), `${e.id}: ${tab} has something in it: ${/.{20}(undefined|NaN|\[object).{20}/.exec(panel().textContent)?.[0]}`);
    }
    app.sidebar.open('guide');
    for (const t of e.guide.sections.flatMap((s) => s.tries ?? [])) {
      const { running } = app;
      buttonNamed(t.label).click();
      await pause(0);
      await until(() => !app.sending && Object.entries(t.set ?? {}).every(([path, value]) => { const [group, key] = path.split('.');  return key ? app.scene[group][key] === value : JSON.stringify(app.scene[group]) === JSON.stringify(value); }), `${e.id}, ${t.label}`);
      await until(() => app.current && app.frame.running === app.running, `${e.id}, ${t.label}: the worker`);
      ok(!problem(), `${e.id}, ${t.label}: ${problem()}`);
      ok(app.running === (app.scene.system.hold === 'potential' ? false : t.start === null ? running : true), `${e.id}, ${t.label}: whether it runs`);
      if (app.running) { const { system, status: { sweeps } } = app.frame;  await until(() => app.frame.system !== system || app.frame.status.sweeps > sweeps, `${e.id}, ${t.label}: sweeps`); }
      await until(() => app.viewer.cloud || app.frame.other, `${e.id}, ${t.label}: the left picture`);
      ok(!wrong.test(`${$('statusbar').textContent}${$('legends').textContent}${titles()}`) && $('titleIons').textContent.length > 3, `${e.id}, ${t.label}: numbers in "${titles()}"`);
    }
    await app.pause();
    fine(e.id);
  }
}

await runGroups({
  async examples_1() { await examples(0, 3); },
  async examples_2() { await examples(3, 6); },
  async examples_3() { await examples(6, 8); },
  async examples_4() { await examples(8, 99); },

  async settings() {                                         // every kind of system, every control
    await app.openExample('free');
    for (const kind of Object.keys(KINDS)) {
      app.change('system', 'kind', kind);
      if (kind === 'drawn') await app.setShapes([{ points: [-2, 0], radius: 1, value: -0.5 }]);
      await until(() => app.current && !app.sending, kind);
      ok(!problem() && app.scene.system.kind === kind, `${kind}: ${problem()}`);
      for (const tab of ['system', 'medium', 'display']) {
        app.sidebar.open(tab);
        const count = panel().querySelectorAll('input').length;
        for (let k = 0; k < count; k++) {
          const input = panel().querySelectorAll('input')[k];
          if (!input) continue;
          if (input.type === 'range') { input.value = String(Math.max(Number(input.min), Math.min(Number(input.max), Number(input.value) + 3 * Number(input.step || 1))));  input.fire('input');  input.fire('change'); }
          else if (input.type === 'checkbox') { for (let twice = 0; twice < 2; twice++) { input.checked = !input.checked;  input.fire('change');  await pause(2); } }
          await until(() => !app.sending, `${kind}: a control on ${tab}`);
        }
        ok(!wrong.test(panel().textContent), `${kind}: ${tab}`);
      }
      if (kind === 'salt' || app.scene.shapes.length || kind !== 'drawn') { await app.step();  ok(Number.isFinite(status().energy), `${kind}: energy ${problem()}`); }
      for (const right of ['average', 'ions']) { app.change('view', 'right', right);  await app.step(); }
      fine(kind);
    }
    ok(drawn.triangles + drawn.marks > 0, 'something was drawn');
  },

  async tools() {
    await app.openExample('free');
    await app.setShapes([]);
    ok(/shape/i.test(problem()) && app.scene.shapes.length === 2, `an empty cell: ${problem()}`);
    app.notice(null);
    await app.openExample('free');
    await app.pause();
    await app.setShapes([{ points: [-2, 0], radius: 1, value: -0.5 }]);
    app.viewer.fit();
    const shapes = () => app.scene.shapes, done = (what, condition) => until(() => !app.sending && condition(), what);
    // Draw a line, and a disc
    press('d');
    ok(app.tool.id === 'draw' && !$('caption').hidden && /drag/.test($('caption').textContent), `its help: ${$('caption').textContent}`);
    drag(picture, [at(0, 2, -2), at(0, 2, -1), at(0, 2, 0), at(0, 2, 1)]);
    await done('a line', () => shapes().length === 2);
    ok(Math.hypot(shapes()[1].points[0] - 2, shapes()[1].points[1] + 2) < 0.1 && Math.abs(shapes()[1].points.at(-1) - 1) < 0.4, `where the mouse was: ${shapes()[1].points}`);
    drag(picture, [at(1, 0, 3), at(1, 0, 3)]);
    await done('a disc', () => shapes().length === 3);
    ok(shapes()[2].points.length === 2 && Math.hypot(shapes()[2].points[0], shapes()[2].points[1] - 3) < 0.1, `in the right picture as well: ${shapes()[2].points}`);
    await done('its force', () => app.viewer.cloud?.forces?.length === 3);
    // Move, charge, erase, undo
    press('m');
    drag(picture, [at(0, 0, 3), at(0, -1, 2.5), at(0, -2, 2.6)]);
    await done('moving', () => Math.abs(shapes()[2].points[0] + 2) < 0.1);
    press('c');
    app.scene.hand.charge = 0.7;
    drag(picture, [at(0, -2, 2.6), at(0, -2, 2.6)]);
    await done('charging', () => shapes()[2].value === 0.7);
    press('e');
    drag(picture, [at(0, -2, 2.6), at(0, -2, 2.6)]);
    await done('erasing', () => shapes().length === 2);
    press('u');
    await done('undo', () => shapes().length === 3 && shapes()[2].value === 0.7);
    for (let k = 0; k < 4; k++) press('u');
    await pause(30);
    await done('back to the start', () => shapes().length === 1);
    press('e');
    drag(picture, [at(0, 3.5, 3.5), at(0, 3.5, 3.5)]);
    await pause(20);
    ok(shapes().length === 1, 'nothing to erase here');
    press('Escape');
    ok(app.tool.id === 'look', 'Escape goes back');
    fine('tools for shapes');
    // Choose another ion of a salt
    await app.openExample('salt');
    await app.attempt({ set: { 'view.right': 'ions' }, start: false });
    press('i');
    ok(app.tool.id === 'pick', 'the tool for ions');
    const { places, kinds, plan: { length } } = app.frame;
    app.choose(7);
    ok(app.chosen === 7 && !problem(), 'another one');
    app.choose(kinds.indexOf(1));
    ok(app.chosen === 7 && /positive/.test(problem()), `not a negative one: ${problem()}`);
    ok(places.length / 3 === kinds.length && length > 0, 'places');
    press('v');
    // Turn, zoom, move
    await app.openExample('sphere');
    const axes = [...app.viewer.camera.axes].join();
    drag(picture, [[300, 350], [350, 360], [400, 380]]);
    ok([...app.viewer.camera.axes].join() !== axes, 'the sphere was turned');
    const { scale } = app.viewer.camera;
    picture.fire('wheel', { deltaY: -200, deltaMode: 0, clientX: 250, clientY: 300 });
    ok(app.viewer.camera.scale > 1.2 * scale && $('zoomLabel').textContent !== '100%', `zoom: ${$('zoomLabel').textContent}`);
    press('0');
    ok($('zoomLabel').textContent === '100%', 'everything again');
    press('a');
    ok(app.scene.view.right === 'average', 'key A');
    // What is under the pointer
    await app.pause();
    press('a');
    const [sx, sy] = at(1, ...app.frame.places.subarray(0, 3));
    picture.fire('pointermove', { clientX: sx, clientY: sy, pointerId: 1, pointerType: 'mouse', button: 0 });
    ok(!$('hoverCard').hidden && !wrong.test($('hoverCard').textContent), `under the pointer: ${$('hoverCard').textContent}`);
    picture.fire('pointerleave', { pointerId: 1, pointerType: 'mouse' });
    ok($('hoverCard').hidden, 'and gone');
    fine('tools for ions');
  },

  async changes() {
    // While a run goes on
    await app.openExample('plates');
    app.change('system', 'distance', 0.8);
    await until(() => !app.sending && app.frame.status.distance === 0.8 && app.running, 'it goes on');
    app.change('ions', 'valence', 3);
    await until(() => app.frame.plan.ions[0].join() === '3,40' && app.running, 'other ions');
    app.change('system', 'free', true);
    await until(() => app.frame.status.other.distance > 1.2, 'the left pair moves apart');
    const { distance } = app.frame.status;
    app.change('system', 'free', false);
    await until(() => !app.sending && app.frame.status.distance === app.scene.system.distance, 'held again');
    ok(Math.abs(app.scene.system.distance - distance) < 0.3 && !app.frame.status.other.distance, `caught where they were: ${app.scene.system.distance}, ${distance}`);
    // Something that is refused: the old settings come back, and it goes on
    await app.openExample('sphere');
    app.change('system', 'cell', 60);
    await until(() => problem(), 'a cell with too many ions');
    ok(/ions/.test(problem()) && app.scene.system.cell === 7 && app.current, `refused: ${problem()}`);
    // Many examples, one after the other without waiting: the last one stays
    for (const id of ['rod', 'salt', 'wall', 'chain', 'pair']) app.openExample(id);
    await until(() => app.frame.plan.kind === 'pair' && app.current, 'the last one');
    await pause(150);
    ok(app.scene.id === 'pair' && app.frame.plan.kind === 'pair' && !problem(), `it stays: ${app.scene.id} ${problem()}`);
    app.setTheme('dark');
    await pause(20);
    ok(document.documentElement.dataset.theme === 'dark', 'dark');
    app.setTheme('light');
    // A curve from the background gets into its graph
    await app.openExample('plates');
    await until(() => app.scan.results(app.scene, 'pressure').filter((r) => Number.isFinite(r.mean)).length > 5, 'the measurement in the background');
    await app.reset();
    ok(app.running && !problem(), 'reset');
    await app.pause();
    fine('changes');
  },

  async analysis() {                                         // graphs and numbers are there as soon as the tab is open, also while the run waits
    for (const { id } of EXAMPLES) {
      await app.openExample(id);
      for (let k = 0; k < 3; k++) await app.step();
      app.sidebar.open('guide');
      const before = app.shownGraphs.size;
      app.sidebar.open('analysis');
      const shown = [...app.shownGraphs].slice(-(app.shownGraphs.size - before)), specs = shown.map((g) => g.spec).filter(Boolean);
      ok(specs.length === graphsFor(app.scene).length && specs.length > 0, `${id}: all graphs are there: ${specs.length}`);
      ok(shown.every((g) => g.element.querySelector('canvas')), `${id}: with a picture`);
      ok(!wrong.test(panel().textContent), `${id}: numbers`);
      fine(id);
    }
  },

  async narrow() {                                           // on a small screen the panel is a drawer
    await app.openExample('pair');
    narrow(true);
    ok($('panelDrawer').hidden, 'the drawer is closed');
    app.sidebar.open('system');
    ok(!$('panelDrawer').hidden && /system/i.test($('drawerBody').textContent), 'open');
    press('Escape');
    ok($('panelDrawer').hidden, 'and closed with the keyboard');
    app.sidebar.open('guide');
    $('drawerCloseBtn').click();
    ok($('panelDrawer').hidden, 'or with its button');
    narrow(false);
    $('sidebarToggle').click();                              // the panel comes back when it is asked for
    app.sidebar.open('medium');
    ok($('panelDrawer').hidden && /Temperature/.test(panel().textContent), 'large again');
    fine('narrow');
  },

  async files() {
    for (const id of ['wall', 'rods', 'chain', 'free', 'salt']) {
      await app.openExample(id);
      const { kind } = app.scene.system;
      for (let k = 0; k < 3; k++) await app.step();
      app.sidebar.open('export');
      for (const name of ['Save picture', 'Large picture', 'Course of the run', 'Save everything', 'Save the numbers', ...(['chain'].includes(kind) ? [] : ['Ions and distance']), ...(id === 'rods' ? ['Curve'] : [])]) {
        if (name === 'Curve') await until(() => app.scan.results(app.scene, 'force').length, 'the curve');
        const { length } = saved;
        buttonNamed(name).click();
        await until(() => saved.length > length || /Not done/.test(panel().textContent), name);
        ok(saved.length === length + 1 && saved.at(-1).startsWith(`webcharge-${kind}-`), `${id}, ${name}: ${saved.at(-1)} ${/Not done.{80}/.exec(panel().textContent) ?? ''}`);
      }
      buttonNamed('Save the script').click();
      await until(() => saved.at(-1) === 'charges.py', 'the script');
      const file = JSON.parse(JSON.stringify(await app.present())), { energy } = status(), numbers = await app.forPython();
      ok(numbers.places.length === 3 * (numbers.beads + numbers.ions.reduce((a, [, n]) => a + n, 0)) && Math.abs(numbers.energy - energy) < 1e-9, `${id}: the numbers for Python`);
      await app.openExample('pair');
      // Load it with the button, as a file
      app.sidebar.open('export');
      const load = (text) => { const input = panel().querySelectorAll('input').find((i) => i.type === 'file');  input.files = [{ text: async () => text }];  input.fire('change'); };
      load(JSON.stringify(file));
      await until(() => app.current && app.scene.system.kind === kind && app.scene.saved, 'loading');
      await app.pause();
      await app.reset();
      near(status().energy, energy, 1e-3 + 1e-5 * Math.abs(energy), `${id}: the same ions`);
      // Files that are wrong
      app.sidebar.open('export');
      for (const [what, text, says] of [['no JSON', '{', /not valid JSON/], ['another file', '{"format":"x"}', /not a webcharge-scene/]]) {
        load(text);
        await until(() => says.test(panel().textContent), what);
      }
      ok(app.current && app.scene.system.kind === kind, 'and what was there stays');
      fine(`files, ${id}`);
    }
    for (const key of [' ', '.', '+', '-', 'v', 'a']) press(key);
    await pause(50);
    press(' ');
    await pause(30);
    ok(panel() instanceof Element && app.describe().length > 20, app.describe());
    fine('keys');
  },
});
await close();
process.exit();
