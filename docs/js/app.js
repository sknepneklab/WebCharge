// The state of the page and everything that can be done to it. The way it is organised is copied from WebDefects.
//
// The scene holds all settings, and the worker holds the ions and the cloud. A change of a setting goes through change(), which updates the
// scene and tells whoever needs to know. Parts of the page listen with on().

import { numbersForPython } from './python.js';
import { EXAMPLES } from '../examples/index.js';
import { EngineClient } from './engine-client.js';
import { ScanClient } from './scan-client.js';
import { FORMAT, KINDS, SOLVENTS, VERSION, clone, defaultScene, numbersOf, readScene, temperatureOf, tidy, withSettings } from './scene.js';
import { makeTools } from './tools/index.js';
import { $, download, format, h } from './ui/dom.js';
import { History, graphsFor, recordOf } from './ui/graphs.js';
import { icon } from './ui/icons.js';
import { drawLegends } from './ui/legend.js';
import { annotate, updateTitles } from './view/marks.js';
import { Viewer } from './view/viewer.js';

const SETTINGS = ['system', 'medium', 'ions', 'method', 'shapes'];       // what the engine has to know
const VALUES = ['energy', 'pressure', 'contact', 'middle', 'far', 'force', 'distance', 'end2', 'gyration2'];

export class App {
  constructor() {
    this.listeners = new Map();
    this.scene = defaultScene();
    this.frame = null;
    this.running = false;
    this.chosen = 0;                        // the ion in the middle of a salt
    this.history = new History();
    this.before = [];                       // shapes before the last changes by hand
    this.live = new Set();                  // functions that refresh numbers in the panels
    this.shownGraphs = new Set();           // graphs in the panel: { element, refresh, spec }
    this.card = null;                       // the graph on the picture
    this.tools = makeTools(this);
    this.tool = this.tools[0];
    this.viewer = new Viewer($('stage'), this);
    this.scan = new ScanClient(() => this.#refresh());
    this.engine = new EngineClient({
      onFrame: (frame) => this.#receive(frame),
      onCrash: (message) => this.notice(message, true),
    });
    this.on('drawn', () => {
      this.engine.drawn();
      this.#refresh();
    });
  }

  on(event, listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(listener);
  }

  emit(event, detail) {
    for (const listener of this.listeners.get(event) ?? []) listener(detail);
  }

  /** Whether the last frame is of the kind of system in the scene. While another one is loaded, the old one is still there. */
  get current() { return !!this.frame && this.frame.plan.kind === this.scene.system.kind && !!this.frame.plan.held === (this.scene.system.hold === 'potential'); }

  // ----------------------------------------------------------------- frames

  #receive(frame) {
    const fresh = frame.system !== this.frame?.system, { sweeps } = frame.status;
    this.frame = frame;
    if (fresh) {
      this.history.clear();
      this.pace = null;
      if (this.chosen >= (frame.plan.ions[0]?.[1] ?? 0)) this.chosen = 0;
    }
    this.viewer.show(frame);
    this.history.add(recordOf(frame));
    this.#measurePace(sweeps);
    if (fresh) this.emit('system');
    this.emit('frame', frame);
  }

  /** Sweeps for each second */
  #measurePace(sweeps) {
    const now = performance.now(), from = this.pace;
    if (!from || sweeps < from.sweeps || !this.running) this.pace = { sweeps, now, value: NaN };
    else if (now - from.now > 500) this.pace = { sweeps, now, value: (1000 * (sweeps - from.sweeps)) / (now - from.now) };
  }

  /** Numbers and graphs are for reading, so a few times per second is enough. */
  #refresh(now = performance.now()) {
    if (this.running && now - (this.refreshed ?? 0) < 160) return;
    this.refreshed = now;
    updateTitles(this);
    for (const refresh of this.live) if (!refresh()) this.live.delete(refresh);
    for (const graph of this.shownGraphs) {
      if (graph.element.isConnected) {
        graph.used = true;
        graph.refresh();
      } else if (graph.used) this.shownGraphs.delete(graph);
    }
    // Some graphs need many systems, which are only calculated while they can be seen.
    const seen = [this.card?.spec, ...[...this.shownGraphs].filter((g) => g.element.isConnected).map((g) => g.spec)].filter((spec) => spec?.scan);
    if (seen.length && this.current) this.scan.want(this.scene, seen[0].scan);
    else this.scan.stop();
    this.emit('refresh');
  }

  // ---------------------------------------------------------------- running

  setRunning(running) {
    this.running = running;
    this.pace = null;
    this.emit('running');
  }

  async run() {
    if (this.running) return;
    if (this.scene.system.hold === 'potential') return this.notice('With fixed potentials there are no ions to move. The left picture is complete.');
    this.notice(null);
    this.setRunning(true);
    await this.engine.send('run');
  }

  async pause() {
    if (!this.running) return;
    this.setRunning(false);
    await this.engine.send('pause');
  }

  toggle() { return this.running ? this.pause() : this.run(); }

  async step() {
    this.setRunning(false);
    await this.try(() => this.engine.send('step', { sweeps: this.scene.method.speed }));
  }

  /** Do something that can be refused, and show the reason if it is. Returns true on success. */
  async try(action) {
    try {
      this.notice(null);
      await action();
      return true;
    } catch (error) {
      this.notice(error.message, true);
      return false;
    }
  }

  // --------------------------------------------------------------- settings

  /** Change one setting. The panel is drawn again if other controls depend on it. */
  change(group, key, value) {
    if (this.scene[group][key] === value) return;
    const { kind } = this.scene.system;
    this.scene[group][key] = value;
    if (key === 'kind' && group === 'system') {
      this.scene = withSettings(this.scene, { ...Object.fromEntries(Object.entries(KINDS[value].usual).map(([k, v]) => [`system.${k}`, v])), 'ions.salt': 0, ...Object.fromEntries(Object.entries(KINDS[value].ions ?? {}).map(([k, v]) => [`ions.${k}`, v])), 'view.graph': 'none', 'view.near': 'none', 'view.right': 'ions' });
      this.scene.id = 'free';
      this.useTool(this.tools[0]);
    }
    // Two plates that are caught stay where they are, and the other picture goes to the same distance.
    if (key === 'free' && !value && this.current) this.scene.system.distance = Number(this.frame.status.distance.toPrecision(4));
    if (key === 'hold') this.scene.shapes = this.scene.shapes.map((s) => ({ ...s, value: value === 'potential' ? Math.sign(s.value) * 2 : Math.sign(s.value) * 0.5 }));
    tidy(this.scene);
    if (group === 'view') {
      if (key === 'background') this.viewer.readTheme();
      if (key === 'graph') this.emit('graph');
      this.viewer.invalidate();
    } else if (SETTINGS.includes(group)) {
      this.emit('scene');
      this.#sendSettings();
    } else this.showCaption();
    if (kind !== this.scene.system.kind || typeof value !== 'number' || key === 'valence') this.sidebar.renderPanel();
  }

  /** Sliders can fire faster than the worker answers, so only the latest settings are sent. */
  async #sendSettings() {
    this.unsent = true;
    if (this.sending) return this.sending;
    this.sending = (async () => {
      let ok = true;
      while (this.unsent) {
        this.unsent = false;
        const scene = this.#settings();
        ok = await this.try(() => this.engine.send('settings', { scene }));
        if (ok) this.good = scene;
        else if (this.good && !this.unsent) this.#backToGood();
      }
      this.sending = null;
      if (this.scene.system.hold === 'potential' && this.running) this.setRunning(false);
      return ok;
    })();
    return this.sending;
  }

  /** What was asked for is refused, so the settings are again those of what is on screen. */
  #backToGood() {
    this.scene = { ...clone(this.good), view: this.scene.view, hand: this.scene.hand };
    tidy(this.scene);
    this.emit('scene');
    this.emit('graph');
    this.sidebar.renderPanel();
  }

  /** The scene without saved places */
  #settings() { return clone({ ...this.scene, saved: null }); }

  // ---------------------------------------------------------------- shapes

  get handValue() { return this.scene.system.hold === 'potential' ? this.scene.hand.potential : this.scene.hand.charge; }
  get handWords() { const v = format(this.handValue);  return this.scene.system.hold === 'potential' ? `potential ${v} kT/e` : `charge ${v} e for each nm² of its surface`; }

  async setShapes(shapes) {
    const old = this.scene.shapes;
    this.before.push(old);
    if (this.before.length > 60) this.before.shift();
    this.scene.shapes = shapes;
    this.emit('scene');
    if (!(await this.#sendSettings()) && this.before.at(-1) === old) this.before.pop();
    this.sidebar.renderPanel();
  }

  async undo() {
    if (!this.before.length) return;
    this.scene.shapes = this.before.pop();
    this.emit('scene');
    await this.#sendSettings();
    this.sidebar.renderPanel();
  }

  /** Put another ion of a salt in the middle. */
  choose(ion) {
    if (this.frame.kinds[ion] !== 0) return this.notice('This one is negative. The left picture shows what is around a positive ion, so choose a red one.', true);
    this.notice(null);
    this.chosen = ion;
    this.viewer.trail.clear();
    this.viewer.show({ ...this.frame, cloud: undefined });
  }

  // --------------------------------------------------------------- building

  /** Make what is described by the scene. If that is refused, the old settings come back. */
  async build() {
    this.setRunning(false);
    const scene = clone(this.scene);
    try {
      await this.engine.send('create', { scene });
      this.good = { ...scene, saved: null };
      this.notice(null);
      return true;
    } catch (error) {
      if (this.good) this.#backToGood();
      this.notice(error.message, true);
      return false;
    }
  }

  /** Start again in the same way, running if it was running. */
  async reset() {
    const { running } = this;
    if (!(await this.build())) return;
    if (running) await this.run();
  }

  async openExample(id) {
    const example = EXAMPLES.find((e) => e.id === id) ?? EXAMPLES[0];
    await this.loadScene({ format: FORMAT, version: VERSION, ...example.scene, id: example.id, label: example.label });
    const url = new URL(location.href);
    if (example.id === EXAMPLES[0].id) url.searchParams.delete('example');
    else url.searchParams.set('example', example.id);
    history.replaceState(null, '', url);
  }

  async loadScene(source) {
    this.scene = readScene(source);
    this.good = null;
    this.before = [];
    this.chosen = 0;
    this.viewer.plan = null;                           // look from where one usually looks
    this.viewer.readTheme();
    this.useTool(this.tools[0]);
    this.emit('scene');
    this.emit('graph');
    if (await this.build()) await this.run();
    this.sidebar.renderPanel();
  }

  /** One of the buttons in the guide. set changes settings, run does anything else. */
  async attempt({ set = {}, run, start = true }) {
    await this.try(async () => {
      const groups = new Set(Object.keys(set).map((path) => path.split('.')[0])), { kind } = this.scene.system;
      this.scene = withSettings(this.scene, set);
      if (this.scene.system.kind !== kind) this.viewer.plan = null;
      this.emit('scene');
      this.emit('graph');
      if (SETTINGS.some((group) => groups.has(group)) && !(await this.#sendSettings())) return;
      this.viewer.invalidate();
      await run?.(this);
      if (start) { if (this.scene.system.hold !== 'potential') await this.run(); } else if (start === false) await this.pause();
    });
    this.sidebar.renderPanel();
  }

  // ------------------------------------------------------------------ tools

  useTool(tool) {
    this.tool.cancel?.();
    this.tool = tool;
    this.viewer.invalidate();
    this.emit('tool');
    this.showCaption();
  }

  annotate(ink, viewer) {
    ink.save();
    annotate(ink, viewer, this);
    ink.restore();
  }

  paint(ink, viewer) {
    if (!this.tool.paint) return;
    ink.save();
    this.tool.paint(ink, viewer);
    ink.restore();
  }

  // --------------------------------------------------------------- messages

  /** A message over the picture; null takes it away. */
  notice(text, problem = false) {
    const box = $('notice');
    box.hidden = !text;
    box.classList.toggle('is-problem', problem);
    if (text) box.replaceChildren(h('span', {}, text), h('button', { type: 'button', class: 'notice__close', 'aria-label': 'Close message', onclick: () => this.notice(null) }, '×'));
  }

  showCaption() {
    const box = $('caption'), { label, help } = this.tool;
    box.hidden = !help;
    if (help) box.replaceChildren(h('strong', {}, label), h('span', {}, help));
  }

  // ----------------------------------------------------------------- export

  fileName(what, extension) { return `webcharge-${this.scene.system.kind}-${what}.${extension}`; }

  /** factor: how many times more pixels than on screen */
  savePicture(factor = 1) {
    const { picture, ratio } = this.viewer.compose(factor);
    drawLegends(picture.getContext('2d'), this, picture, ratio);
    picture.toBlob((blob) => download(this.fileName('picture', 'png'), blob), 'image/png');
  }

  #saveTable(what, names, rows) { download(this.fileName(what, 'csv'), `${[names, ...rows].map((row) => row.join(',')).join('\n')}\n`, 'text/csv'); }

  /** The course of the run: energy, and the distance or the size in both pictures */
  saveHistory() {
    const { rows } = this.history, names = ['sweeps', 'energy', 'cloud', 'ions'].filter((name) => rows.some((row) => Number.isFinite(row[name])));
    this.#saveTable('run', names, rows.map((row) => names.map((name) => row[name])));
  }

  /** Mean number of ions in each bin of the distance, in both pictures */
  saveProfile() {
    const { profile, plan } = this.frame;
    if (!profile) throw new Error('There is no profile for this system.');
    const { edges, counts, cloud } = profile, bins = edges.length - 1, lists = counts.length / bins, salt = plan.kind === 'salt';
    const names = ['from_nm', 'to_nm', ...Array.from({ length: lists }, (_, k) => (salt ? `pairs_${['++', '+-', '--'][k]}` : `ions_z${profile.valences[k]}`)), ...(cloud ? profile.valences.map((z) => `pb_z${z}`) : [])];
    this.#saveTable('profile', names, Array.from({ length: bins }, (_, b) => [edges[b], edges[b + 1], ...Array.from({ length: lists }, (__, k) => counts[k * bins + b]), ...(cloud ? profile.valences.map((_, k) => cloud[k * bins + b]) : [])]));
  }

  /** The curve that was calculated in the background */
  saveCurve() {
    const spec = [this.card?.spec, ...graphsFor(this.scene).map(([, s]) => s)].find((s) => s?.scan), results = spec ? this.scan.results(this.scene, spec.scan) : [];
    if (!results.length) throw new Error('Open the graph with a curve from many systems first, on the Analysis tab.');
    this.#saveTable(spec.scan, ['x', 'group', 'ions', 'error', 'pb'], results.map((r) => [r.x, r.group, r.mean, r.error, r.cloud ?? r.other]));
  }

  /** Mean values and their errors */
  get averages() { const { averages } = this.frame.status;  return Object.fromEntries(VALUES.filter((name) => name in averages).map((name) => [name, averages[name]])); }

  /** The system as plain numbers that do not depend on how this page calculates */
  async forPython() {
    const { setup, places } = await this.engine.send('state'), { frame: { plan, profile, status }, scene } = this;
    return numbersForPython({ plan, setup, scene, status, averages: this.averages, profile, places, cloud: this.viewer.cloud });
  }

  /** The scene with the ions as they are now */
  async present() {
    const { places, distance } = await this.engine.send('state'), scene = this.#settings();
    if (places.length) scene.saved = { places, distance };
    return { ...scene, id: 'free' };
  }

  /** The main settings in one line, for a picture */
  describe() {
    const { scene } = this, { system, ions } = scene, { l, Xi, xi } = numbersOf(scene);
    return ['Charge Explorer', KINDS[system.kind].label, `${SOLVENTS[scene.medium.solvent].label.split(',')[0]}, ${format(temperatureOf(scene))} °C`, `ℓ_B = ${format(l)} nm`, ...(system.kind === 'salt' || system.kind === 'pair' ? [] : [`z = ${ions.valence}`]),
      ...(Number.isFinite(Xi) ? [`Ξ = ${format(Xi)}`] : []), ...(Number.isFinite(xi) ? [`ξ = ${format(xi)}`] : []), ...(ions.salt ? [`${format(ions.salt)} mol/l ${ions.kind}`] : [])].join(' · ');
  }

  setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('chargeExplorer.theme', theme); } catch { /* storage can be switched off */ }
    $('themeToggleBtn').innerHTML = icon(theme === 'dark' ? 'theme-light' : 'theme-dark', 18);
    this.viewer.readTheme();
    this.#refresh();
  }
}
