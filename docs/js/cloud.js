// The smooth cloud of Poisson and Boltzmann as many small dots. Where there are twice as many ions, there are twice as many dots.
//
// The random numbers of a dot stay the same. So if the cloud changes a little, every dot moves a little.

export const DOTS = 5000;

const numbers = new Map();
/** The same random numbers every time: four for each dot */
function luck(n) {
  if (!numbers.has(n)) {
    let state = 20260731;
    const next = () => { state = (state + 0x6d2b79f5) | 0;  let t = Math.imul(state ^ (state >>> 15), 1 | state);  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;  return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    numbers.set(n, Float64Array.from({ length: 4 * n }, next));
  }
  return numbers.get(n);
}

/** The place in a list that grows, where a value would be */
function find(list, value, from, to) {
  let low = from, high = to;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (list[middle] <= value) low = middle;
    else high = middle;
  }
  return low;
}

/** Dots for a cloud: { at: x, y, z of each, kind: which ions, n, each: how many dots stand for one ion }
 *  length: of the box where it is periodic. within: for a cloud that has no end, the radius of the part that is seen */
export function dotsOf(cloud, { length = 1, within = 0 }, count = DOTS) {
  const kinds = cloud.valences.length, at = new Float32Array(3 * count), kind = new Uint8Array(count), random = luck(count);
  let totals;
  if (cloud.type === 'line') {
    const { x, inside, area, shape } = cloud, n = x.length, last = within ? find(x, within, 0, n - 1) + 1 : n - 1;
    totals = Array.from({ length: kinds }, (_, k) => area * inside[k * n + last]);
    const all = totals.reduce((a, b) => a + b, 0);
    let i = 0;
    for (let k = 0, until = 0; k < kinds; k++) {
      until += totals[k] / all;
      const end = k === kinds - 1 ? count : Math.round(until * count), most = inside[k * n + last];
      for (; i < end; i++) {
        const u = random[4 * i], v = random[4 * i + 1], w = random[4 * i + 2];
        const j = find(inside, u * most, k * n, k * n + last) - k * n, a = inside[k * n + j], b = inside[k * n + j + 1], r = x[j] + (b > a ? (u * most - a) / (b - a) : 0) * (x[j + 1] - x[j]);
        let p;
        if (shape === 0) p = [(v - 0.5) * length, (w - 0.5) * length, r];
        else if (shape === 1) p = [r * Math.cos(2 * Math.PI * v), r * Math.sin(2 * Math.PI * v), (w - 0.5) * length];
        else { const h = 2 * w - 1, s = Math.sqrt(1 - h * h);  p = [r * s * Math.cos(2 * Math.PI * v), r * s * Math.sin(2 * Math.PI * v), r * h]; }
        at.set(p, 3 * i);
        kind[i] = k;
      }
    }
    return { at, kind, n: i, each: count / all };
  }
  const { n: side, density, side: wide } = cloud, h = wide / side, sums = density.map((list) => { const out = new Float64Array(list.length + 1);  for (let i = 0; i < list.length; i++) out[i + 1] = out[i] + list[i];  return out; });
  totals = sums.map((s) => s.at(-1) * h * h * length);
  const all = totals.reduce((a, b) => a + b, 0);
  let i = 0;
  for (let k = 0, until = 0; k < kinds; k++) {
    until += totals[k] / all;
    const end = k === kinds - 1 ? count : Math.round(until * count), most = sums[k].at(-1);
    for (; i < end; i++) {
      const q = 4 * i, j = find(sums[k], random[q] * most, 0, side * side);
      at.set([((j % side) + random[q + 1]) * h - 0.5 * wide, (Math.floor(j / side) + random[q + 2]) * h - 0.5 * wide, (random[q + 3] - 0.5) * length], 3 * i);
      kind[i] = k;
    }
  }
  return { at, kind, n: count, each: count / all };
}

/** The last places of the ions, as many as there are dots in the cloud */
export class Trail {
  constructor(count = DOTS) {
    this.count = count;
    this.at = new Float32Array(3 * count);
    this.kind = new Uint8Array(count);
    this.clear();
  }

  clear() { this.n = this.next = 0; }

  /** places: x, y, z of each. Those with a kind below 0 are left out, and so are the one in the middle and those farther away than `most`. */
  add(places, kinds, most = Infinity) {
    for (let i = 0; i < kinds.length; i++) {
      if (kinds[i] < 0) continue;
      if (most < Infinity) { const r = places[3 * i] ** 2 + places[3 * i + 1] ** 2 + places[3 * i + 2] ** 2;  if (r > most * most || r < 1e-9) continue; }
      this.at.set(places.subarray(3 * i, 3 * i + 3), 3 * this.next);
      this.kind[this.next] = kinds[i];
      this.next = (this.next + 1) % this.count;
      this.n = Math.min(this.count, this.n + 1);
    }
  }
}
