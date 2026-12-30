// The two pictures: the cloud of Poisson and Boltzmann, and the ions themselves. Both have the same camera and the same scale.
//
// WebGL draws everything that has a shape, both pictures on one canvas. A 2D canvas above it holds words, arrows and what the current tool
// wants to show. The pointer and the window are handled as in WebDefects.

import { DOTS, Trail, dotsOf } from '../cloud.js';
import { nearOf } from '../readouts.js';
import { numbersOf } from '../scene.js';
import { Camera, VIEWS } from './camera.js';
import { IONS, pack, potentialColours, text } from './colour.js';
import { Painter } from './gl.js';
import { Lines, Mesh } from './shapes.js';
import { spell } from '../ui/graph.js';

const TOOLBAR = 46;                 // pixels at the right that the tools cover
const TITLE = 58;                   // pixels at the top of each picture for its name
const GAP = 10;
const HOME = { pair: 'slanted', salt: 'slanted', wall: 'level', plates: 'level', rod: 'high', rods: 'high', sphere: 'slanted', chain: 'slanted', drawn: 'top' };
/** Radius of an ion in the picture, in nm. Points are drawn as balls as well, or nobody could see them. */
export const radiusOf = (valence, size) => (size > 0 ? 0.5 * size : 0.1 + 0.03 * Math.abs(valence));

export class Viewer {
  constructor(stage, app) {
    this.stage = stage;
    this.app = app;
    this.base = stage.querySelector('#surfaceCanvas');
    this.over = stage.querySelector('#overlayCanvas');
    this.ink = this.over.getContext('2d');
    this.painter = new Painter(this.base);
    this.camera = new Camera();
    this.trail = new Trail();
    this.pointer = null;
    this.frame = this.cloud = this.dots = null;
    this.covered = 0;
    this.fps = NaN;
    this.width = this.height = 1;
    this.painter.onrestore = () => { this.key = '';  this.invalidate(); };
    this.readTheme();
    new ResizeObserver(() => this.#resize()).observe(stage);
    this.#resize();                                // at once: in a tab in the background, the observer does not call
    this.#listen();
  }

  // ------------------------------------------------------------ appearance

  readTheme() {
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), css = getComputedStyle(document.documentElement);
    const read = (name) => {
      probe.fillStyle = '#000';
      probe.fillStyle = css.getPropertyValue(name).trim();
      probe.fillRect(0, 0, 1, 1);
      return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const { background } = this.app.scene.view;
    let [paper, ink] = ['--paper', '--fg-1'].map(read);
    const ember = read('--ember');
    if (background !== 'paper') [paper, ink] = background === 'white' ? [[255, 255, 255], [26, 31, 46]] : [[0, 0, 0], [238, 238, 232]];
    this.dark = paper[0] + paper[1] + paper[2] < 380;
    const mix = (a, b, f) => a.map((v, k) => Math.round(v + f * (b[k] - v))), { plus, minus, far } = IONS, bright = (rgb) => (this.dark ? mix(rgb, [255, 255, 255], 0.22) : rgb);
    this.theme = {
      paperParts: paper.map((v) => v / 255), edge: pack(...mix(paper, ink, 0.3)), mark: pack(...ember),
      negative: pack(...mix([120, 150, 196], paper, this.dark ? 0.35 : 0.12)), positive: pack(...mix([214, 140, 130], paper, this.dark ? 0.35 : 0.12)), chosen: pack(...ember),
      plus: pack(...bright(plus)), minus: pack(...bright(minus)), far: pack(...far), bead: pack(...bright(minus)), bond: pack(...mix(minus, ink, 0.3)),
      words: { plus: text(bright(plus)), minus: text(bright(minus)), far: text(far) }, ink: (a) => text(ink, a), paper: (a) => text(paper, a), ember: (a) => text(ember, a),
    };
    this.themeFor = background;
    this.stage.dataset.ground = background;
    this.key = '';
    this.invalidate();
  }

  #setSize() {
    for (const canvas of [this.base, this.over]) {
      canvas.width = Math.max(1, Math.round(this.width * this.ratio));
      canvas.height = Math.max(1, Math.round(this.height * this.ratio));
    }
  }

  #resize() {
    const { width, height } = this.stage.getBoundingClientRect(), zoom = this.camera.scale / this.camera.fitted;
    this.ratio = Math.min(3, window.devicePixelRatio || 1);
    this.width = width;
    this.height = height;
    this.#setSize();
    this.#arrange();
    if (this.plan && (this.camera.following || !(zoom > 0))) this.fit();
    this.#draw();                                  // at once: changing the size has emptied the canvases
  }

  /** Where both pictures are: side by side, or one above the other if there is little room */
  #arrange() {
    const width = Math.max(80, this.width - TOOLBAR), height = Math.max(80, this.height - this.covered), wide = width > 0.95 * height;
    this.panes = wide
      ? [0, 1].map((k) => ({ x: (k * (width + GAP)) / 2, y: 0, width: (width - GAP) / 2, height }))
      : [0, 1].map((k) => ({ x: 0, y: (k * (height + GAP)) / 2, width, height: (height - GAP) / 2 }));
    this.camera.resize(this.panes[0].width, this.panes[0].height);
    for (const [k, id] of ['titleCloud', 'titleIons'].entries()) {
      const { style } = document.getElementById(id), pane = this.panes[k];
      style.left = `${pane.x + 10}px`;
      style.top = `${pane.y + 8}px`;
      style.maxWidth = `${pane.width - 18}px`;
    }
    this.stage.style.setProperty('--covered', `${this.covered}px`);
  }

  /** bottom: pixels there that are covered by a graph */
  cover(bottom) {
    this.covered = bottom;
    this.#arrange();
    if (this.camera.following) this.fit();
    this.invalidate();
  }

  // --------------------------------------------------------------- places

  /** Corners of what has to be seen */
  #corners() {
    const { kind, length, cell, gap } = this.plan, out = [], corner = (x, y, z) => out.push(x, y, z), box = (x, y, z0, z1) => { for (const a of [-x, x]) for (const b of [-y, y]) for (const c of [z0, z1]) corner(a, b, c); };
    if (kind === 'wall' || kind === 'plates') box(length / 2, length / 2, -0.4, cell + 0.4);
    else if (kind === 'drawn') box(cell / 2, cell / 2, 0, 0);
    else if (kind === 'rod' || kind === 'rods') for (let i = 0; i < 24; i++) for (const z of [-length / 2, length / 2]) corner(cell * Math.cos((i * Math.PI) / 12), cell * Math.sin((i * Math.PI) / 12), z);
    else {
      // A ball looks the same from everywhere, so a circle is enough, whatever the direction.
      const a = this.camera.axes, r = kind === 'salt' ? this.around : kind === 'chain' ? 0.8 * cell : cell;
      for (let i = 0; i < 24; i++) { const c = r * Math.cos((i * Math.PI) / 12), s = r * Math.sin((i * Math.PI) / 12);  corner(c * a[0] + s * a[3], c * a[1] + s * a[4], c * a[2] + s * a[5]); }
    }
    return { points: out, middle: kind === 'wall' || kind === 'plates' ? [0, 0, cell / 2] : [0, 0, 0], size: kind === 'salt' ? this.around : Math.max(length ?? 0, cell ?? 0, gap ?? 0) };
  }

  /** Show everything. */
  fit() {
    if (!this.plan) return;
    const { points, middle, size } = this.#corners(), low = Math.min(TITLE, 0.2 * this.camera.height);
    this.middle = middle;
    this.reach = 2 * size + 2;
    this.camera.fit(points, 0.035, { bottom: low }, middle);
    // The title is at the top, so everything goes down by half its height, not up.
    this.camera.target = this.camera.target.map((t, k) => t + ((low) / this.camera.scale) * this.camera.axes[3 + k]);
    this.invalidate();
    this.app.emit('view');
  }

  /** Where one looks from at the beginning */
  home() {
    this.camera.perspective = this.plan.kind !== 'drawn';
    this.camera.axes = [...VIEWS[this.plan.kind === 'rod' && this.plan.length > 1.6 * this.plan.cell ? 'level' : HOME[this.plan.kind]]];
    this.camera.following = true;
  }

  /** Look from one of the usual sides: top, front, side, slanted, level, high */
  lookFrom(view) {
    this.camera.axes = [...VIEWS[view]];
    this.fit();
    this.invalidate();
  }

  invalidate() {
    if (this.waiting) return;
    this.waiting = true;
    requestAnimationFrame((now) => {
      this.waiting = false;
      const { app } = this;
      if (app.scene.view.spin && this.plan && this.plan.kind !== 'drawn') {
        this.camera.spin(-0.3 * Math.min(0.1, (now - (this.spunAt ?? now)) / 1000));
        this.spunAt = now;
      } else this.spunAt = undefined;
      this.#draw();
      if (this.fresh) {
        this.fresh = false;
        if (this.drawnAt) this.fps = 1000 / (0.9 * (1000 / (this.fps || 60)) + 0.1 * Math.min(1000, now - this.drawnAt));
        this.drawnAt = now;
        app.emit('drawn');
      }
      if (this.spunAt !== undefined) this.invalidate();
    });
  }

  // ------------------------------------------------------- what the frame has

  /** A new frame. cloud: only if it is a new one */
  show(frame) {
    const before = this.plan, fresh = frame.system !== this.frame?.system;
    this.frame = frame;
    this.fresh = true;
    this.plan = frame.plan;
    // Of a salt, only what is close to one ion is shown.
    if (frame.plan.kind === 'salt') this.around = Math.min(0.5 * frame.plan.length, 2.6 / numbersOf(this.app.scene).kappa);
    if (frame.cloud !== undefined) this.cloud = frame.cloud;
    if (fresh) this.trail = new Trail(frame.plan.kind === 'salt' ? 4 * DOTS : DOTS);
    else if (frame.status.distance !== this.distance) this.trail.clear();
    this.distance = frame.status.distance;
    if (frame.places && frame.kinds) {
      this.places = this.#centred(frame);
      if (!frame.status.settling) this.#remember(frame);
    } else this.places = null;
    if (frame.cloud !== undefined || !this.dots) this.dots = this.cloud ? dotsOf(this.cloud, { length: frame.plan.length ?? 1, within: frame.plan.kind === 'salt' ? this.around : 0 }, frame.plan.kind === 'salt' ? 4 * DOTS : DOTS) : null;
    if (!before || before.kind !== this.plan.kind) {
      this.home();
      this.fit();
    } else if (this.camera.following && (before.cell !== this.plan.cell || before.length !== this.plan.length)) this.fit();
    this.invalidate();
  }

  /** In a salt, one ion is in the middle, and all others are where they are closest to it. */
  #centred({ places, kinds, plan: { kind, length } }, chosen = this.app.chosen ?? 0) {
    if (kind !== 'salt') return places;
    const c = Math.min(chosen, kinds.length - 1), out = new Float32Array(places.length);
    for (let i = 0; i < places.length; i++) { const d = places[i] - places[3 * c + (i % 3)];  out[i] = d - length * Math.round(d / length); }
    return out;
  }

  /** Keep the places of this moment. In a salt, look from many of the positive ions, one after the other. */
  #remember(frame) {
    if (frame.plan.kind !== 'salt') return this.trail.add(this.places, frame.kinds);
    const [[, n]] = frame.plan.ions, many = Math.min(n, 12);
    for (let k = 0; k < many; k++) this.trail.add(this.#centred(frame, Math.floor((k * n) / many)), frame.kinds, this.around);
  }

  // -------------------------------------------------------- walls, rods, frames

  /** Make what does not move. It is made again only if something about it has changed. The two pictures can have different distances. */
  #still(pane, distance) {
    const { plan, theme, app: { scene } } = this, { kind, length = 0, cell, radius } = plan, half = 0.5 * (length ?? 0), ion = radiusOf(plan.z, plan.kind === 'pair' ? 0.3 : scene.ions.salt > 0 || plan.kind === 'chain' ? scene.ions.size : 0);
    // From above, the upper plate is only a frame, so that one sees how the ions between the plates are placed.
    const open = kind === 'plates' && this.camera.axes[8] > 0.6, key = [open, kind, length, cell, radius, distance, plan.l, plan.kappa, plan.z, this.dark, this.themeFor, scene.view.marks, scene.view.near, JSON.stringify(scene.shapes), scene.system.hold, this.frame.system].join('|');
    this.kept ??= [{}, {}];
    if (this.kept[pane].key === key && this.key) return this.kept[pane];
    const mesh = new Mesh(), glass = new Mesh(), lines = new Lines(), balls = [], thick = Math.max(0.25, 0.04 * length);
    if (kind === 'wall' || kind === 'plates') {
      const height = kind === 'plates' ? distance : cell;
      mesh.box([-half, -half, -thick - ion], [half, half, -ion], theme.negative);
      if (open) lines.frame([-half, -half, height + ion], [half, half, height + ion + thick], theme.edge);
      else if (kind === 'plates') mesh.box([-half, -half, height + ion], [half, half, height + ion + thick], theme.negative);
      else lines.frame([-half, -half, 0], [half, half, height], theme.edge);
      if (kind === 'wall' && scene.view.near !== 'none' && cell > 1.2) lines.frame([-half, -half, 1], [half, half, 1], theme.mark);
    } else if (kind === 'rod' || kind === 'rods') {
      for (const x of kind === 'rod' ? [0] : [-0.5 * distance, 0.5 * distance]) mesh.rod(x, 0, Math.max(0.3 * radius, radius - ion), -half, half, theme.negative);
      for (const z of [-half, half]) lines.circle([0, 0, z], cell, theme.edge);
      if (cell < 4 * length) for (const [x, y] of [[cell, 0], [-cell, 0], [0, cell], [0, -cell]]) lines.add([x, y, -half], [x, y, half], theme.edge);
      const near = kind === 'rod' && scene.view.near ? nearOf(plan, scene) : 0;
      if (near && near < 0.98 * cell) for (const z of [-half, half]) lines.circle([0, 0, z], near, theme.mark);
    } else if (kind === 'sphere') balls.push([0, 0, 0, Math.max(0.3 * radius, radius - ion), theme.negative]);
    else if (kind === 'pair') balls.push([0, 0, 0, 0.5 * radius, plan.sign > 0 ? theme.plus : theme.minus]);
    else if (kind === 'salt') {
      if (pane === 0) balls.push([0, 0, 0, 0.5 * scene.ions.size, theme.plus]);
    } else if (kind === 'drawn') {
      const c = 0.5 * cell;
      for (const s of scene.shapes) mesh.stroke(s, Math.max(0.3 * s.radius, s.radius - ion), -half, half, s.value > 0 ? theme.positive : theme.negative);
      if (!plan.held) for (const [a, b] of [[[-c, -c], [c, -c]], [[c, -c], [c, c]], [[c, c], [-c, c]], [[-c, c], [-c, -c]]]) lines.add([...a, 0], [...b, 0], theme.edge);
    }
    const out = { key, name: `still${pane}`, lines: lines.arrays, balls: this.#pack(balls), some: mesh.triangles.length > 0 };
    if (out.some) this.painter.setMesh(out.name, mesh.arrays);
    this.kept[pane] = out;
    return out;
  }

  #pack(list) {
    const ball = new Float32Array(4 * list.length), colour = new Uint32Array(list.length);
    list.forEach(([x, y, z, r, c], i) => { ball.set([x, y, z, r], 4 * i);  colour[i] = c; });
    return { ball, colour, n: list.length };
  }

  /** How far an ion is from what is charged, for the colour of those that are near */
  #isNear() {
    const { plan, app: { scene } } = this;
    if (scene.view.near === 'none') return null;
    const near = nearOf(plan, scene), { kind } = plan;
    if (kind === 'wall') return (x, y, z) => z < near;
    if (kind === 'rod') return (x, y) => x * x + y * y < near * near;
    if (kind === 'sphere') return (x, y, z) => x * x + y * y + z * z < near * near;
    return null;
  }

  /** Points as small balls: { ball, colour, n } */
  #balls(at, kind, n, valences, radius, name) {
    const { theme } = this, isNear = this.#isNear();
    this.lists ??= {};
    const kept = (this.lists[name] ??= { ball: new Float32Array(0), colour: new Uint32Array(0) });
    if (kept.colour.length < n) Object.assign(kept, { ball: new Float32Array(4 * n), colour: new Uint32Array(n) });
    // Of a salt, dots are shown only in a slice through the middle, or nobody could see what is close to the ion there.
    const { ball, colour } = kept, salt = this.plan.kind === 'salt', most = salt ? this.around ** 2 : Infinity, slice = salt && name !== 'ions' ? this.around / 7 : Infinity, back = this.camera.axes;
    let m = 0;
    for (let i = 0; i < n; i++) {
      if (kind[i] > 127 || kind[i] < 0) continue;
      const x = at[3 * i], y = at[3 * i + 1], z = at[3 * i + 2], v = valences[kind[i]];
      if (x * x + y * y + z * z > most || Math.abs(x * back[6] + y * back[7] + z * back[8]) > slice) continue;
      ball[4 * m] = x;
      ball[4 * m + 1] = y;
      ball[4 * m + 2] = z;
      ball[4 * m + 3] = radius(v);
      colour[m++] = v < 0 ? theme.minus : isNear && !isNear(x, y, z) ? theme.far : theme.plus;
    }
    kept.n = m;
    return kept;
  }

  /** A chain: beads and what joins them */
  #chain(places, count, size) {
    const list = Array.from({ length: count }, (_, i) => [places[3 * i], places[3 * i + 1], places[3 * i + 2], 0.5 * size, this.theme.bead]), lines = new Lines();
    for (let i = 0; i + 1 < count; i++) lines.add(list[i].slice(0, 3), list[i + 1].slice(0, 3), this.theme.bond);
    return { balls: this.#pack(list), lines: lines.arrays };
  }

  /** The potential in the middle plane, as colours */
  #field() {
    const { cloud, painter, plan } = this;
    if (cloud?.type !== 'plane') return false;
    const { n, side, potential } = cloud, colours = potentialColours(this.dark);
    if (this.fieldFor === cloud && this.fieldDark === this.dark) return true;
    let most = 1e-9;
    for (let i = 0; i < potential.length; i++) most = Math.max(most, Math.abs(potential[i] - (plan.held ? 0 : cloud.edge ??= potential[0])));
    this.most = most = Math.min(most, 8);
    const zero = plan.held ? 0 : cloud.edge, at = new Float32Array(3 * n * n), tone = new Uint32Array(n * n), normals = new Float32Array(3 * n * n), triangles = [], h = side / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      at.set([(i + 0.5) * h - 0.5 * side, (j + 0.5) * h - 0.5 * side, -0.5 * (plan.length ?? 1) - 0.05], 3 * k);
      normals[3 * k + 2] = 1;
      tone[k] = colours[Math.max(0, Math.min(255, Math.round(127.5 + (127.5 * (potential[k] - zero)) / most)))];
      const inside = plan.kind === 'rods' ? Math.hypot(at[3 * k], at[3 * k + 1]) < cloud.cell : Math.max(Math.abs(at[3 * k]), Math.abs(at[3 * k + 1])) < 0.5 * cloud.cell + 0.51 * h;
      if (inside && i + 1 < n && j + 1 < n) triangles.push(k, k + 1, k + n + 1, k, k + n + 1, k + n);
    }
    painter.setMesh('field', { positions: at, normals, colours: tone, triangles: new Uint32Array(triangles) });
    this.fieldFor = cloud;
    this.fieldDark = this.dark;
    return true;
  }

  // --------------------------------------------------------------- drawing

  #draw() {
    const { ink, camera, painter, plan, frame, theme, app } = this;
    if (!this.ratio) return;
    ink.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ink.clearRect(0, 0, this.width, this.height);
    painter.clear(theme.paperParts);
    if (!plan || !frame) return;
    if (this.themeFor !== app.scene.view.background) this.readTheme();
    const { view, ions: { size } } = app.scene, line = (w) => w * this.ratio, least = 1 / camera.scale, own = plan.kind === 'pair' ? 0.3 : plan.kind === 'salt' || plan.kind === 'chain' || (app.scene.ions.salt > 0 && plan.kind !== 'plates' && plan.kind !== 'rods') ? size : 0;
    const ball = (v) => Math.max(radiusOf(v, own), 2.3 * least), dot = () => (plan.kind === 'salt' ? 1.7 : 1.25) * least, valences = plan.ions.map(([z]) => z);
    this.panes.forEach((pane, k) => {
      const place = { x: pane.x * this.ratio, y: pane.y * this.ratio, width: pane.width * this.ratio, height: pane.height * this.ratio };
      painter.begin({ camera, paper: theme.paperParts, fog: [plan.kind === 'drawn' ? 0 : 0.35, this.reach], reach: 3 * this.reach + Math.hypot(...camera.target.map((t, i) => t - this.middle[i])) + 10, pane: place });
      const distance = k === 0 ? this.cloud?.distance ?? plan.gap : frame.status.distance, still = this.#still(k, distance);
      if (k === 0 && view.field && this.#field()) painter.drawMesh('field', { plain: true });
      if (still.some) painter.drawMesh(still.name);
      painter.drawBalls(still.balls);
      painter.drawLines(still.lines, { width: line(1.4) });
      if (k === 0) {
        if (this.dots) painter.drawBalls(this.#balls(this.dots.at, this.dots.kind, this.dots.n, this.cloud.valences, dot, 'dots'));
        if (frame.other) { const c = this.#chain(frame.other, plan.beads, size);  painter.drawLines(c.lines, { width: line(4) });  painter.drawBalls(c.balls); }
        return;
      }
      if (!this.places) return;
      if (plan.beads) { const c = this.#chain(this.places, plan.beads, size);  painter.drawLines(c.lines, { width: line(4) });  painter.drawBalls(c.balls); }
      if (view.right === 'average' && plan.kind === 'salt') painter.drawBalls(this.kept[0].balls);
      if (view.right === 'average') painter.drawBalls(this.#balls(this.trail.at, this.trail.kind, this.trail.n, valences, dot, 'trail'));
      else painter.drawBalls(this.#balls(this.places, frame.kinds, frame.kinds.length, valences, ball, 'ions'));
    });
    this.key = 'kept';
    this.app.annotate(ink, this);
    this.app.paint(ink, this);
    this.app.emit('coloured');
  }

  /** A point of the system on screen, in one of both pictures: [x, y, pixels for each nm] */
  onScreen(pane, x, y, z) {
    const [sx, sy, , s] = this.camera.toScreen(x, y, z), p = this.panes[pane];
    return [sx + p.x, sy + p.y, s];
  }

  /** Draw only within one of both pictures. */
  within(pane, draw) {
    const { ink } = this, p = this.panes[pane];
    ink.save();
    ink.beginPath();
    ink.rect(p.x, p.y, p.width, p.height);
    ink.clip();
    draw();
    ink.restore();
  }

  font(size, weight = '') { return `${weight} ${size}px ${getComputedStyle(document.documentElement).getPropertyValue('--font-sans')}`; }

  /** Words with a rim in the colour of the paper. A letter after _ is set lower. */
  write(words, x, y, { colour = this.theme.ink(1), size = 12.5, weight = '600', align = 'center' } = {}) {
    const { ink } = this;
    ink.font = this.font(size, weight);
    ink.textBaseline = 'middle';
    ink.lineJoin = 'round';
    ink.strokeStyle = this.theme.paper(0.9);
    ink.fillStyle = colour;
    ink.lineWidth = 5;
    spell(ink, words, x, y, align, size, true);
  }

  /** An arrow on screen */
  arrow(x0, y0, x1, y1, colour, width = 4) {
    const { ink } = this, l = Math.hypot(x1 - x0, y1 - y0);
    if (l < 2) return;
    const u = (x1 - x0) / l, v = (y1 - y0) / l, head = Math.min(3 * width, 0.7 * l), bx = x1 - head * u, by = y1 - head * v;
    for (const [style, more] of [[this.theme.paper(0.9), 3], [colour, 0]]) {
      ink.strokeStyle = ink.fillStyle = style;
      ink.lineWidth = width + more;
      ink.lineJoin = 'round';
      ink.lineCap = 'butt';
      ink.beginPath();
      ink.moveTo(x0, y0);
      ink.lineTo(bx + u, by + v);
      ink.stroke();
      ink.beginPath();
      ink.moveTo(x1, y1);
      ink.lineTo(bx - 0.55 * head * v, by + 0.55 * head * u);
      ink.lineTo(bx + 0.55 * head * v, by - 0.55 * head * u);
      ink.closePath();
      if (more) { ink.lineWidth = more;  ink.stroke(); }
      ink.fill();
    }
  }

  // --------------------------------------------------------------- pointer

  /** What is under a point on the screen: { sx, sy, pane, at, ion }. at: the place in the plane through the middle, for drawn shapes */
  look(sx, sy) {
    const pane = this.panes.findIndex((p) => sx >= p.x && sy >= p.y && sx < p.x + p.width && sy < p.y + p.height), out = { sx, sy, pane, at: null };
    if (pane < 0 || !this.plan) return out;
    const p = this.panes[pane], x = sx - p.x, y = sy - p.y;
    if (this.plan.kind === 'drawn') {
      const at = this.camera.toPlane(x, y);
      if (Math.max(Math.abs(at[0]), Math.abs(at[1])) < 0.5 * this.plan.cell) out.at = at.slice(0, 2);
    }
    if (pane === 1 && this.places && this.app.scene.view.right === 'ions') {
      let best = -Infinity;
      const { kinds } = this.frame, { size } = this.app.scene.ions;
      for (let i = 0; i < kinds.length; i++) {
        const [a, b, near, s] = this.camera.toScreen(this.places[3 * i], this.places[3 * i + 1], this.places[3 * i + 2]);
        if (s > 0 && Math.hypot(a - x, b - y) < Math.max(5, 0.5 * size * s) && near > best) { best = near;  out.ion = i; }
      }
    }
    return out;
  }

  /** Move by hand: 'turn' or 'move' */
  steer(how, dx, dy) {
    if (how === 'turn' && this.plan?.kind !== 'drawn') this.camera.rotate(dx, dy);
    else this.camera.pan(dx, dy);
    this.app.emit('view');
    this.invalidate();
  }

  zoom(factor, sx = this.panes[0].x + this.panes[0].width / 2, sy = this.panes[0].y + this.panes[0].height / 2) {
    const p = this.panes[Math.max(0, this.look(sx, sy).pane)];
    this.camera.zoomAt(sx - p.x, sy - p.y, factor);
    this.app.emit('view');
    this.invalidate();
  }

  #listen() {
    const canvas = this.over;
    const at = (event) => {
      const rect = canvas.getBoundingClientRect(), { shiftKey: shift, altKey: alt } = event;
      return Object.assign(this.look(event.clientX - rect.left, event.clientY - rect.top), { shift, alt, touch: event.pointerType === 'touch' });
    };
    const touches = new Map();
    let down = null;

    canvas.addEventListener('blur', () => canvas.classList.remove('by-pointer'));
    canvas.addEventListener('pointerdown', (event) => {
      canvas.classList.add('by-pointer');            // the frame that marks the focus is for the keyboard
      canvas.setPointerCapture(event.pointerId);
      if (document.activeElement !== canvas) document.activeElement?.blur();      // so that shortcuts do not end up in a control
      const p = at(event);
      if (event.pointerType === 'touch') touches.set(event.pointerId, p);
      if (touches.size === 2) {                    // two fingers: move and zoom
        if (down?.tool) this.app.tool.cancel?.();
        down = null;
        return;
      }
      down = { p, moved: false, tool: !p.shift && event.button === 0 && this.app.tool.start?.(p) === true, how: p.shift || event.button !== 0 ? 'move' : 'turn' };
      if (down.tool) this.invalidate();
    });

    canvas.addEventListener('pointermove', (event) => {
      const p = at(event);
      if (touches.has(event.pointerId) && touches.size === 2) {
        const [a, b] = [...touches.values()], other = a === touches.get(event.pointerId) ? b : a, last = touches.get(event.pointerId);
        const d0 = Math.hypot(last.sx - other.sx, last.sy - other.sy), d1 = Math.hypot(p.sx - other.sx, p.sy - other.sy);
        this.camera.pan((p.sx - last.sx) / 2, (p.sy - last.sy) / 2);
        touches.set(event.pointerId, p);
        this.zoom(d1 / Math.max(1, d0), (p.sx + other.sx) / 2, (p.sy + other.sy) / 2);
        return;
      }
      if (touches.has(event.pointerId)) touches.set(event.pointerId, p);
      this.pointer = p;
      if (down) {
        if (!down.moved && Math.hypot(p.sx - down.p.sx, p.sy - down.p.sy) < 3) return;
        const last = down.last ?? down.p;
        if (down.tool) this.app.tool.drag(p);
        else {
          this.steer(down.how, p.sx - last.sx, p.sy - last.sy);
          canvas.classList.add('is-dragging');
        }
        down.moved = true;
        down.last = p;
        this.invalidate();
      }
      this.app.emit('hover', down ? null : p);
      if (this.app.tool.paint) this.invalidate();
    });

    const up = (event) => {
      const p = at(event), was = down;
      touches.delete(event.pointerId);
      down = null;
      canvas.classList.remove('is-dragging');
      if (!was) return;
      if (event.type === 'pointercancel') this.app.tool.cancel?.();
      else if (was.tool && was.moved) this.app.tool.end(p);
      else if (!was.moved) {
        this.app.tool.cancel?.();
        this.app.tool.click?.(p);
      }
      if (event.pointerType === 'touch') this.pointer = null;
      this.invalidate();
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.app.emit('hover', null);
      this.invalidate();
    });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect(), lines = event.deltaMode === 1 ? 16 : 1;
      this.zoom(Math.exp(-event.deltaY * lines * (event.ctrlKey ? 0.01 : 0.0016)), event.clientX - rect.left, event.clientY - rect.top);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('keydown', (event) => {
      const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!way) return;
      event.preventDefault();
      this.steer(event.shiftKey ? 'move' : 'turn', 24 * way[0], 24 * way[1]);
    });
  }

  /** Both pictures as one canvas, for export. factor: how many times more pixels than on screen in each direction. */
  compose(factor = 1) {
    const { ratio, painter: { gl } } = this, most = Math.min(8192, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    this.ratio = Math.min(ratio * factor, most / Math.max(this.width, this.height));
    this.#setSize();
    this.#draw();
    const out = document.createElement('canvas'), drawn = this.ratio;
    out.width = this.base.width;
    out.height = Math.max(1, Math.round((this.height - this.covered) * this.ratio));               // without the graph
    const ink = out.getContext('2d');
    ink.drawImage(this.base, 0, 0);
    ink.drawImage(this.over, 0, 0);
    this.ratio = ratio;
    this.#setSize();
    this.#draw();
    return { picture: out, ratio: drawn };
  }
}
