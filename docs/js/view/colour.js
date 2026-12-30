// Colours. A packed colour is one number of a Uint32Array: red, green, blue and opacity. Mostly copied from WebDefects and WebFields.

const hex = (text) => [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16));
export const pack = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
export const unpack = (c) => `rgb(${c & 255}, ${(c >> 8) & 255}, ${(c >> 16) & 255})`;

// Blue is a negative potential, and red a positive one.
const DIVERGING = ['#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f2', '#fddbc7', '#f4a582', '#d6604d', '#b2182b'];
const DIVERGING_DARK = ['#7db8ea', '#5a93c8', '#47709a', '#3f5270', '#2c303a', '#6b4a4c', '#9c5550', '#cf6558', '#f2806e'];

function table(stops) {
  const rgb = stops.map(hex), out = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const u = (i / 255) * (rgb.length - 1), k = Math.min(rgb.length - 2, Math.floor(u)), f = u - k;
    out[i] = pack(...rgb[k].map((v, c) => Math.round(v + f * (rgb[k + 1][c] - v))));
  }
  return out;
}
const tables = [table(DIVERGING), table(DIVERGING_DARK)];

/** Colours for a potential between -most and most */
export const potentialColours = (dark) => tables[dark ? 1 : 0];

// Ions. near: those that count as bound, far: all others
export const IONS = { plus: [201, 42, 42], minus: [28, 98, 200], far: [226, 150, 62] };
export const text = (rgb, a = 1) => `rgba(${rgb.join(', ')}, ${a})`;
