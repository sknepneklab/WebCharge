// The tools, in the order of the toolbar. The way they are made is that of WebDefects and WebFields.
//
// A tool is an object with
//   id, icon, label, key         how it appears in the toolbar, and its key on the keyboard
//   help                         what to do with it, shown while it is in use
//   for                          the kinds of systems in which it makes sense; without it, all
//   click(p)                     the pointer went down and up in one place
//   start(p), drag(p), end(p)    optional; start returns true if the tool takes the drag, otherwise the picture moves
//   cancel()                     optional; returns true if there was something to give up
//   paint(ink, viewer)           optional; draws on the picture
// p has the place on screen (sx, sy), which picture that is (pane), the place in a cut through drawn shapes (at, or null), and the ion there.

const look = () => ({ id: 'look', icon: 'look', label: 'Look around', key: 'v' });

const pick = (app) => ({
  id: 'pick', icon: 'pick', label: 'Choose an ion', key: 'i', for: ['salt'], help: 'Click a positive ion in the right picture. It goes to the middle, and all others are shown around it.',
  click(p) { if (p.ion !== undefined) app.choose(p.ion); },
  paint(ink, viewer) {
    const { pointer, theme, camera, places } = viewer;
    if (pointer?.ion === undefined || !places) return;
    const [sx, sy, s] = viewer.onScreen(1, ...places.subarray(3 * pointer.ion, 3 * pointer.ion + 3));
    ink.beginPath();
    ink.arc(sx, sy, Math.max(7, 0.7 * app.scene.ions.size * (s || camera.scale)), 0, 2 * Math.PI);
    ink.strokeStyle = theme.ember(1);
    ink.lineWidth = 2.4;
    ink.stroke();
  },
});

/** The trace of a round brush, in both pictures */
function trace(ink, viewer, points, radius, style) {
  viewer.panes.forEach((pane, k) => viewer.within(k, () => {
    ink.beginPath();
    let s = 1;
    for (let i = 0; i < points.length; i += 2) {
      const [x, y, scale] = viewer.onScreen(k, points[i], points[i + 1], 0);
      s = scale;
      ink[i ? 'lineTo' : 'moveTo'](x, y);
      if (points.length === 2) ink.lineTo(x + 0.01, y);
    }
    ink.strokeStyle = style;
    ink.lineWidth = 2 * radius * s;
    ink.lineCap = ink.lineJoin = 'round';
    ink.stroke();
  }));
}

/** The shape under a place, or -1 */
export function shapeAt(shapes, [x, y]) {
  for (let k = shapes.length - 1; k >= 0; k--) {
    const { points, radius } = shapes[k];
    for (let i = 0; i < points.length; i += 2) {
      const j = Math.min(i + 2, points.length - 2), ax = points[i], ay = points[i + 1], bx = points[j] - ax, by = points[j + 1] - ay, l = bx * bx + by * by, t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / l)) : 0;
      if (Math.hypot(x - ax - t * bx, y - ay - t * by) <= radius) return k;
    }
  }
  return -1;
}

/** Keep a place so far from the border of the cell that a shape fits. */
export function keepIn(at, radius, cell) {
  const most = Math.max(0, 0.5 * cell - radius - 0.25);
  return at.map((x) => Number(Math.max(-most, Math.min(most, x)).toFixed(3)));
}

function draw(app) {
  let points = null;
  const stop = () => { const busy = points !== null;  points = null;  return busy; };
  const here = (p) => keepIn(p.at, app.scene.hand.radius, app.scene.system.cell);
  const put = (list) => app.setShapes([...app.scene.shapes, { points: list, radius: app.scene.hand.radius, value: app.handValue }]);
  return {
    id: 'draw', icon: 'draw', label: 'Draw a charged shape', key: 'd', for: ['drawn'],
    get help() { return `Click for a rod, or drag for a longer shape. It gets the ${app.handWords}. Change it on the System tab.`; },
    click(p) { if (p.at) put(here(p)); },
    start(p) {
      if (!p.at) return false;
      points = here(p);
      return true;
    },
    drag(p) {
      if (!points || !p.at) return;
      const next = here(p);
      if (Math.hypot(next[0] - points.at(-2), next[1] - points.at(-1)) > 0.3 * app.scene.hand.radius) points.push(...next);
    },
    end() { const list = points;  stop();  if (list) put(list); },
    cancel: stop,
    paint(ink, viewer) {
      const at = points ?? (viewer.pointer?.at && here(viewer.pointer));
      if (at) trace(ink, viewer, at, app.scene.hand.radius, viewer.theme.ember(0.45));
    },
  };
}

function move(app) {
  let from = null, k = -1, way = [0, 0];
  const stop = () => { const busy = from !== null;  from = null;  k = -1;  way = [0, 0];  return busy; };
  const moved = () => {
    const { points, radius } = app.scene.shapes[k], most = Math.max(0, 0.5 * app.scene.system.cell - radius - 0.25), step = [0, 1].map((c) => { const list = points.filter((_, i) => i % 2 === c);  return Math.max(-most - Math.min(...list), Math.min(most - Math.max(...list), way[c])); });
    return points.map((x, i) => Number((x + step[i % 2]).toFixed(3)));
  };
  return {
    id: 'move', icon: 'move', label: 'Move a shape', key: 'm', for: ['drawn'], help: 'Drag a shape to another place.',
    start(p) {
      k = p.at ? shapeAt(app.scene.shapes, p.at) : -1;
      if (k < 0) return false;
      from = p.at;
      return true;
    },
    drag(p) { if (from && p.at) way = [p.at[0] - from[0], p.at[1] - from[1]]; },
    end() {
      if (!from) return;
      const points = moved(), which = k;
      stop();
      app.setShapes(app.scene.shapes.map((s, i) => (i === which ? { ...s, points } : s)));
    },
    cancel: stop,
    paint(ink, viewer) {
      const at = viewer.pointer?.at, over = from ? k : at ? shapeAt(app.scene.shapes, at) : -1;
      if (over >= 0) trace(ink, viewer, from ? moved() : app.scene.shapes[over].points, app.scene.shapes[over].radius, viewer.theme.ember(0.4));
    },
  };
}

const byClick = (id, icon, label, key, help, change) => (app) => ({
  id, icon, label, key, for: ['drawn'], help,
  click(p) {
    const k = p.at ? shapeAt(app.scene.shapes, p.at) : -1;
    if (k >= 0) change(app, k);
  },
  paint(ink, viewer) {
    const at = viewer.pointer?.at, k = at ? shapeAt(app.scene.shapes, at) : -1;
    if (k >= 0) trace(ink, viewer, app.scene.shapes[k].points, app.scene.shapes[k].radius, viewer.theme.ember(0.4));
  },
});

const TOOLS = [
  look, null, pick, draw, move,
  byClick('charge', 'charge', 'Give a shape another charge', 'c', 'Click a shape, and it gets the charge or the potential that is set on the System tab.', (app, k) => app.setShapes(app.scene.shapes.map((s, i) => (i === k ? { ...s, value: app.handValue } : s)))),
  byClick('erase', 'erase', 'Take a shape away', 'e', 'Click a shape, and it is gone. Key U brings it back.', (app, k) => app.setShapes(app.scene.shapes.filter((_, i) => i !== k))),
];
export const makeTools = (app) => TOOLS.map((make) => make && make(app));
