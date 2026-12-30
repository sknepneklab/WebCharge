// What theory says: lengths, numbers without units, and exact solutions to compare with.
//
// Lengths are in nm, charges in units of e, energies in kT. The potential psi is in units of kT/e.

export const PER_MOLAR = 0.602214076;                 // ions for each nm³ at 1 mol/l
const COULOMB = 16710.095;                            // e² / (4 π ε₀ k_B), in nm K
const { PI, sqrt, log, exp, tan, atan, asinh, tanh, atanh, max } = Math;

/** Relative permittivity of water at a temperature in °C (Malmberg and Maryott, 1956) */
export const waterPermittivity = (t) => 87.740 - 0.40008 * t + 9.398e-4 * t ** 2 - 1.410e-6 * t ** 3;

/** The distance at which two charges e have the energy kT. t in °C */
export const bjerrumLength = (permittivity, t) => COULOMB / (permittivity * (t + 273.15));

/** Pressure of 1 kT/nm³ in MPa */
export const megapascal = (t) => 1.380649e-2 * (t + 273.15);
/** Potential of 1 kT/e in mV */
export const millivolt = (t) => 0.08617333 * (t + 273.15);

/** Screening constant. ions: [[valence, number for each nm³], ...] */
export const screening = (l, ions) => sqrt(4 * PI * l * ions.reduce((sum, [z, n]) => sum + z * z * n, 0));

/** Gouy–Chapman length, and the coupling of Moreira and Netz */
export const gouyChapman = (l, sigma, z) => 1 / (2 * PI * z * l * sigma);
export const coupling = (l, sigma, z) => 2 * PI * z ** 3 * l * l * sigma;

/** Where f changes its sign between low and high */
export function root(low, high, f) {
  const up = f(low) < 0;
  for (let i = 0; i < 100; i++) {
    const middle = 0.5 * (low + high);
    if ((f(middle) < 0) === up) low = middle;
    else high = middle;
  }
  return 0.5 * (low + high);
}

/** One wall with counterions only, no cell: ions for each nm³ at a distance x */
export const wallDensity = (l, sigma, z, x) => 1 / (2 * PI * z * z * l * (x + gouyChapman(l, sigma, z)) ** 2);

/** One wall with salt 1:1 of c ions of each kind for each nm³: the potential at a distance x */
export function wallPotential(l, sigma, c, x) {
  const kappa = sqrt(8 * PI * l * c), start = 2 * asinh((2 * PI * l * sigma) / kappa);
  return -4 * atanh(tanh(start / 4) * exp(-kappa * x));
}

/** Two equal plates with counterions only, by Poisson and Boltzmann: pressure in kT/nm³ */
export function platesPressure(l, sigma, z, d) {
  const mu = gouyChapman(l, sigma, z), k = root(1e-9 / d, (PI / d) * (1 - 1e-12), (q) => q * tan(0.5 * q * d) - 1 / mu);
  return (k * k) / (2 * PI * z * z * l);
}
/** The same at strong coupling: each ion alone between the plates */
export const strongPressure = (l, sigma, z, d) => 2 * PI * l * sigma * sigma * (-1 + (2 * gouyChapman(l, sigma, z)) / d);

/** A rod in the middle of a cell, with counterions only (Fuoss, Katchalsky and Lifson; Alfrey, Berg and Morawetz).
 *  xi = z l_B / b, ratio = radius of the cell / radius of the rod. For xi > 1. far: the Manning radius, in units of the radius of the rod.
 *  inside(r): part of the ions between the rod and r, in the same units */
export function rodInCell(xi, ratio) {
  const span = log(ratio), first = (b) => 1 + b / tan(b * span);
  const beta = root(1e-9, (PI / span) * (1 - 1e-12), (b) => (first(b) <= 0 || (1 + b * b) / first(b) > xi ? 1 : -1)), far = exp(atan((xi - 1) / beta) / beta);
  return { beta, far, inside: (r) => 1 - 1 / xi + (beta / xi) * tan(beta * log(r / far)) };
}
/** Part of the ions within a distance r (in units of the radius of the rod), if the cell is infinitely large */
export const rodAlone = (xi, r) => (xi <= 1 ? 0 : max(0, 1 - 1 / xi - 1 / (xi * (log(r) + 1 / (xi - 1)))));
/** Manning: the part of the charge of a rod that is neutralised, infinitely diluted */
export const manning = (xi) => max(0, 1 - 1 / xi);

/** Debye–Hückel: potential around an ion of valence z, if others come no closer than a */
export const hueckel = (l, z, kappa, a, r) => (z * l * exp(-kappa * (r - a))) / (r * (1 + kappa * a));

/** What it costs one ion to go from the surface to a distance where everything is `ratio` times as large: energy minus entropy, in kT.
 *  plane: u is a / μ. rod: u is xi. sphere: u is z l_B Q / a */
export const costOfFreedom = {
  plane: (u, ratio) => u * (ratio - 1) - log(ratio),
  rod: (u, ratio) => (2 * u - 2) * log(ratio),
  sphere: (u, ratio) => u * (1 - 1 / ratio) - 3 * log(ratio),
};

// The lowest energies that are known for N charges on a sphere of radius 1 (Thomson's problem), from WebThomson, which has them from the
// Cambridge Cluster Database (Wales and Ulker, 2006)
export const THOMSON = {
  2: 0.5, 3: 1.7321, 4: 3.6742, 5: 6.4747, 6: 9.9853, 7: 14.453, 8: 19.6753, 9: 25.76, 10: 32.7169, 11: 40.5965, 12: 49.1653,
  13: 58.8532, 14: 69.3064, 15: 80.6702, 16: 92.9117, 17: 106.0504, 18: 120.0845, 19: 135.0895, 20: 150.8816, 21: 167.6416,
  22: 185.2875, 23: 203.9302, 24: 223.3471, 25: 243.8128, 26: 265.1333, 27: 287.3026, 28: 310.4915, 29: 334.6344, 30: 359.6039,
  31: 385.5308, 32: 412.2613, 33: 440.2041, 34: 468.9049, 35: 498.5699, 36: 529.1224, 37: 560.6189, 38: 593.0385, 39: 626.389,
  40: 660.6753, 41: 695.9167, 42: 732.0781, 43: 769.1908, 44: 807.1743, 45: 846.1884, 46: 886.1671, 47: 927.0593, 48: 968.7135,
  49: 1011.5572, 50: 1055.1823, 51: 1099.8193, 52: 1145.419, 53: 1191.9223, 54: 1239.3615, 55: 1287.7727, 56: 1337.0949,
  57: 1387.3832, 58: 1438.6183, 59: 1490.7733, 60: 1543.8304,
};
