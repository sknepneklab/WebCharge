// What the colours mean, on the picture and in an exported one. The way it is drawn is copied from WebDefects.

import { nearOf } from '../readouts.js';
import { temperatureOf } from '../scene.js';
import { millivolt } from '../theory.js';
import { potentialColours, unpack } from '../view/colour.js';
import { $, format, h } from './dom.js';

/** Scales in use: [{ title, swatches: [[colour, name]] } or { title, table, ends }] */
function active(app) {
  const { viewer: { theme, cloud, most, dark, plan }, scene } = app, list = [];
  if (!plan) return list;
  const { words } = theme, valences = [...new Set((cloud?.valences ?? plan.ions.map(([z]) => z)))].sort((a, b) => b - a), sign = (z) => (z > 0 ? `+${z}` : `−${-z}`);
  if (plan.kind === 'pair') list.push({ title: 'Charges', swatches: [[words.plus, 'positive'], [words.minus, 'negative']] });
  else if (scene.view.near !== 'none' && nearOf(plan, scene) > 0) list.push({ title: 'Ions', swatches: [[words.plus, scene.view.near === 'manning' ? 'condensed' : 'within 1 nm'], [words.far, 'others'], ...(valences.some((z) => z < 0) ? [[words.minus, 'negative']] : [])] });
  else if (valences.length) list.push({ title: 'Ions', swatches: valences.map((z) => [z > 0 ? words.plus : words.minus, sign(z)]) });
  if (scene.view.field && cloud?.type === 'plane' && Number.isFinite(most)) { const top = most * millivolt(temperatureOf(scene));  list.push({ title: 'Potential, mV', table: potentialColours(dark), ends: [-top, 0, top].map((v) => format(v, 2)) }); }
  return list;
}

const gradient = (colours) => `linear-gradient(to right, ${Array.from({ length: 33 }, (_, i) => unpack(colours[Math.min(255, i * 8)])).join(', ')})`;

/** One box for everything, so that little of the picture is covered */
export function updateLegends(app) {
  const parts = active(app).flatMap(({ title, swatches, table, ends }) => (swatches
    ? [h('div', { class: 'legend__marks' }, h('strong', {}, title), ...swatches.map(([colour, name]) => h('span', {}, h('i', { style: `background:${colour}` }), name)))]
    : [h('div', { class: 'legend__title' }, title), h('div', { class: 'legend__bar', style: `background:${gradient(table)}` }), h('div', { class: 'legend__labels' }, ...ends.map((text) => h('span', {}, text)))]));
  $('legends').replaceChildren(...(parts.length ? [h('div', { class: 'legend' }, ...parts)] : []));
}

/** Draw the titles, the legends and a line of text with the main settings into an exported picture. */
export function drawLegends(ink, app, canvas, ratio) {
  const css = getComputedStyle(document.documentElement), font = css.getPropertyValue('--font-sans').trim(), { theme, panes } = app.viewer;
  ink.save();
  ink.scale(ratio, ratio);
  const width = canvas.width / ratio, height = canvas.height / ratio;
  const box = (x, top, w, tall) => {
    ink.fillStyle = theme.paper(0.88);
    ink.beginPath();
    ink.roundRect(x, top, w, tall, 6);
    ink.fill();
    ink.fillStyle = theme.ink(1);
  };
  ink.textBaseline = 'top';
  ink.textAlign = 'left';
  ['titleCloud', 'titleIons'].forEach((id, k) => {
    const [name, line] = [...$(id).children].map((e) => e.textContent), { x, y } = panes[k];
    ink.fillStyle = theme.ink(1);
    ink.font = `600 14px ${font}`;
    ink.fillText(name, x + 12, y + 10);
    ink.font = `12.5px ${font}`;
    ink.fillText(line, x + 12, y + 29);
  });
  active(app).forEach(({ title, swatches, table, ends }, row) => {
    const top = height - 74 - 60 * row, left = width - 214;
    box(left, top, 202, 52);
    ink.font = `600 12px ${font}`;
    ink.textAlign = 'left';
    ink.fillText(title, left + 10, top + 7);
    const bars = swatches ? swatches.map(([colour]) => colour) : Array.from({ length: 180 }, (_, i) => unpack(table[Math.min(255, Math.floor((i * 256) / 180))]));
    bars.forEach((colour, i) => {
      ink.fillStyle = colour;
      ink.fillRect(left + 10 + (i * 180) / bars.length, top + 24, 180 / bars.length + 0.5, 9);
    });
    ink.fillStyle = theme.ink(1);
    ink.font = `11px ${font}`;
    const marks = swatches ? swatches.map(([, name]) => name) : ends;
    marks.forEach((mark, i) => {
      ink.textAlign = swatches ? 'center' : i === 0 ? 'left' : i === marks.length - 1 ? 'right' : 'center';
      ink.fillText(mark, left + 10 + (swatches ? (180 * (i + 0.5)) / marks.length : (180 * i) / (marks.length - 1)), top + 37);
    });
  });
  const line = app.describe();
  ink.font = `11px ${font}`;
  ink.textAlign = 'left';
  const w = ink.measureText(line).width;
  box(width - w - 28, height - 16, w + 16, 22);
  ink.fillText(line, width - w - 20, height - 15);
  ink.restore();
}
