/* This file is part of WebCharge. Tests of the engine against exact results, and of its parts against each other.

     engine_tests [--loud] [group ...] */

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <functional>
#include <stdexcept>
#include <string>

#include "coulomb.hpp"
#include "ions.hpp"
#include "plane.hpp"
#include "radial.hpp"

using namespace webcharge;

namespace
{
  constexpr double WATER = 0.715, SIGMA = 0.936, LAMBDA = 1 / 0.17;       // Bjerrum length, and the charge of DNA for each nm^2 and nm

  int passed = 0, failed = 0;
  bool loud = false;
  void ok(bool good, const std::string& what)
  {
    if (good) passed++;
    else
    {
      failed++;
      std::printf("  FAILED %s\n", what.c_str());
    }
  }
  std::string text(double x) { char s[40];  std::snprintf(s, sizeof s, "%.7g", x);  return s; }
  void near(double a, double b, double within, const std::string& what)
  {
    if (loud) std::printf("    %-84s %14.7g  expected %14.7g  allowed %.2g\n", what.c_str(), a, b, within);
    ok(std::fabs(a - b) <= within, what + ": " + text(a) + " instead of " + text(b));
  }
  /** Close enough for the errors that were measured, and these are not too large */
  void agree(const Average& a, double b, double most, const std::string& what)
  {
    if (loud) std::printf("    %-84s %10.5f +- %8.5f  expected %10.5f\n", what.c_str(), a.mean(), a.error(), b);
    ok(a.error() < most, what + ": the error " + text(a.error()) + " is too large");
    ok(std::fabs(a.mean() - b) <= 4 * a.error() + 1e-12, what + ": " + text(a.mean()) + " +- " + text(a.error()) + " instead of " + text(b));
  }
  template <typename F> std::string refused(F f) { try { f(); } catch (const std::invalid_argument& e) { return e.what(); }  return ""; }

  // ------------------------------------------------------------------------------------------------------------ some systems

  Setup plates(int z, int n, double d, double l = WATER, double sigma = SIGMA)
  {
    Setup s;
    s.shape = Shape::plates;
    s.bjerrum = l;
    s.charge = -sigma;
    s.cell = d;
    s.length = std::sqrt(n * z / (2 * sigma));
    s.ions = {{z, n}};
    return s;
  }
  Setup wall(int z, int n, double cell, double l = WATER, double sigma = SIGMA)
  {
    Setup s = plates(z, n, cell, l, sigma);
    s.shape = Shape::wall;
    s.length = std::sqrt(n * z / sigma);
    return s;
  }
  Setup rod(int z, int n, double cell, double lambda = LAMBDA)
  {
    Setup s;
    s.shape = Shape::rod;
    s.bjerrum = WATER;
    s.charge = -lambda;
    s.radius = 1;
    s.cell = cell;
    s.length = n * z / lambda;
    s.ions = {{z, n}};
    return s;
  }
  Setup rods(int z, int n, double gap, double cell, double lambda = LAMBDA)
  {
    Setup s = rod(z, n, cell, lambda);
    s.shape = Shape::rods;
    s.gap = gap;
    s.length = n * z / (2 * lambda);
    return s;
  }
  Setup sphere(int z, int charge, int salt)
  {
    Setup s;
    s.shape = Shape::sphere;
    s.bjerrum = WATER;
    s.charge = -charge;
    s.radius = 2;
    s.cell = 6;
    s.size = 0.4;
    s.ions = {{z, charge / z + salt}, {-1, z * salt}};
    return s;
  }
  Setup salt(int z, int n, double molar, double size, double l = 0.7146)
  {
    Setup s;
    s.bjerrum = l;
    s.size = size;
    s.length = std::cbrt(n / (0.602214 * molar));
    s.ions = {{z, n}, {-z, n}};
    return s;
  }
  Setup chain(int z, int beads)
  {
    Setup s;
    s.shape = Shape::chain;
    s.bjerrum = WATER;
    s.size = 0.3;
    s.beads = beads;
    s.bond = 0.32;
    s.spring = 1000;
    s.charge = z ? -1 : 0;
    s.cell = 6;
    if (z) s.ions = {{z, beads / z}};
    return s;
  }
  std::vector<Stroke> pair_of_discs(double gap, double value) { return {{{-0.5 * gap, 0}, 1, value}, {{0.5 * gap, 0}, 1, value}}; }

  // ----------------------------------------------------------------------------------------------------------- numbers, sums

  void random()
  {
    Random r(7);
    const int n = 400000;
    double sum = 0, squares = 0, next = 0, last = 0;
    std::vector<int> bins(16, 0);
    for (int i = 0; i < n; i++)
    {
      const double x = r.uniform();
      sum += x - 0.5;
      squares += (x - 0.5) * (x - 0.5);
      next += (x - 0.5) * last;
      last = x - 0.5;
      bins[std::min(15, static_cast<int>(16 * x))]++;
    }
    near(sum / n, 0, 4 * std::sqrt(1 / 12.0 / n), "even numbers: mean");
    near(squares / n, 1 / 12.0, 4 * std::sqrt(1 / 180.0 / n), "even numbers: variance");
    near(next / n, 0, 4 / 12.0 / std::sqrt(n), "even numbers: neighbours do not know each other");
    double chi = 0;
    for (const int b : bins) chi += (b - n / 16.0) * (b - n / 16.0) / (n / 16.0);
    ok(chi < 40, "even numbers: 16 bins, chi^2 = " + text(chi));
    Random a(3), b(3), c(4);
    bool same = true, other = false;
    for (int i = 0; i < 100; i++) { const double x = a.uniform();  same = same && x == b.uniform();  other = other || x != c.uniform(); }
    ok(same && other, "the same seed gives the same numbers, and another seed others");
  }

  /** Copies along a line, added up one by one. What is missing far away is known. */
  double line_direct(double rho, double z)
  {
    const int m = 20000;
    double sum = 0;
    for (int k = -m; k <= m; k++) sum += 1 / std::sqrt(rho * rho + (z + k) * (z + k));
    return sum - 2 * std::log(2.0 * m + 1);
  }
  /** Copies on a square, minus an even charge. The rest goes like 1/m and is removed with a second sum. */
  double sheet_direct(double x, double y, double z)
  {
    const auto sum = [&](int m) { double s = 0;  for (int a = -m; a <= m; a++) for (int b = -m; b <= m; b++) s += 1 / std::sqrt((x + a) * (x + a) + (y + b) * (y + b) + z * z);  return s - 8 * (m + 0.5) * std::asinh(1.0); };
    return (801.0 * sum(400) - 401.0 * sum(200)) / 400;
  }

  void sums()
  {
    for (const auto& [rho, z] : std::vector<std::pair<double, double>>{{0.1, 0}, {0.1, 0.3}, {0.5, 0.5}, {0.9, 0.2}, {2, 0.4}})
      near(1 / std::hypot(rho, z) + line_rest(rho, z), line_direct(rho, z), 2e-6, "copies along a line, rho = " + text(rho) + ", z = " + text(z));
    near(1 / 3.0 + line_rest(3, 0), -2 * std::log(3.0), 1e-6, "copies along a line look like an even line far away");
    for (const auto& p : std::vector<std::array<double, 3>>{{0.5, 0.5, 0}, {0.2, 0.1, 0.05}, {0.3, 0, 0.4}, {0.5, 0.1, 0.9}})
      near(1 / std::hypot(p[0], p[1], p[2]) + sheet_rest(p[0], p[1], p[2]), sheet_direct(p[0], p[1], p[2]), 4e-5, "copies on a square, z = " + text(p[2]));
    near(1 / 1.5 + sheet_rest(0, 0, 1.5), -2 * PI * 1.5, 2e-3, "copies on a square look like an even plane far away");

    // Two crystals: the known constants of Madelung for rock salt and caesium chloride
    double rock = 0;
    for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++) for (int k = 0; k < 2; k++)
    {
      const double sign = (i + j + k) % 2 ? -1 : 1, x = 0.5 * i, y = 0.5 * j, z = 0.5 * k;
      rock += i + j + k == 0 ? cube_rest(0, 0, 0) : sign * (1 / std::hypot(x, y, z) + cube_rest(x, y, z));
    }
    near(-0.5 * rock, 1.747564594633, 1e-6, "rock salt: constant of Madelung");
    near(-(cube_rest(0, 0, 0) - 2 / std::sqrt(3.0) - cube_rest(0.5, 0.5, 0.5)) * 0.5 * std::sqrt(3.0), 1.762674773071, 1e-6, "caesium chloride: constant of Madelung");

    // The tables, at random places
    Random r(5);
    const auto even = [&](double a, double b) { return a + (b - a) * r.uniform(); };
    const std::pair<Space, const char*> kinds[] = {{Space::line, "a line"}, {Space::sheet, "a square"}, {Space::cube, "a cube"}};
    for (const auto& [space, name] : kinds)
    {
      const double length = 7;
      const Pairs p(space, length, 0);
      double worst = 0, slope = 0;
      for (int i = 0; i < 300; i++)
      {
        const double x = even(-0.5, 0.5), y = even(-0.5, 0.5), z = space == Space::sheet ? even(-1.2, 1.2) : even(-0.5, 0.5), d = std::hypot(x, y, z);
        const double exact = 1 / d + (space == Space::line ? line_rest(std::hypot(x, y), z) : space == Space::sheet ? sheet_rest(x, y, z) : cube_rest(x, y, z));
        worst = std::max(worst, std::fabs(length * p.pair(length * x, length * y, length * z) - exact));
        const float X = 0, Q = 1;
        bool hit = false;
        worst = std::max(worst, std::fabs(length * p.sum(&X, &X, &X, &Q, 1, static_cast<float>(length * x), static_cast<float>(length * y), static_cast<float>(length * z), hit) - exact));
        const double h = 0.02;
        if (space == Space::sheet && std::fabs(z) > 0.05 && d > 0.15) slope = std::max(slope, std::fabs(length * length * p.slope_z(length * x, length * y, length * z) - (1 / std::hypot(x, y, z + h) + sheet_rest(x, y, z + h) - 1 / std::hypot(x, y, z - h) - sheet_rest(x, y, z - h)) / (2 * h)) * d * d);
        if (space == Space::line && d > 0.15) slope = std::max(slope, std::fabs(length * length * p.slope_x(length * x, length * y, length * z) - (1 / std::hypot(x + h, y, z) + line_rest(std::hypot(x + h, y), z) - 1 / std::hypot(x - h, y, z) - line_rest(std::hypot(x - h, y), z)) / (2 * h)) * d * d);
      }
      near(worst, 0, 8e-4, std::string("table for copies on ") + name + ": largest error, for a box of length 1");
      if (space != Space::cube) near(slope, 0, 0.04, std::string("table for copies on ") + name + ": largest relative error of the slope");
    }
  }

  // -------------------------------------------------------------------------------------------------- Poisson and Boltzmann

  double at(const std::vector<double>& x, const std::vector<double>& y, double where, std::size_t offset = 0)
  {
    std::size_t k = 0;
    while (k + 2 < x.size() && x[k + 1] < where) k++;
    const double f = (where - x[k]) / (x[k + 1] - x[k]);
    return (1 - f) * y[offset + k] + f * y[offset + k + 1];
  }
  double root(double low, double high, const std::function<double(double)>& f)
  {
    const bool up = f(low) < 0;
    for (int i = 0; i < 200; i++) { const double m = 0.5 * (low + high);  ((f(m) < 0) == up ? low : high) = m; }
    return 0.5 * (low + high);
  }
  /** Pressure between two plates with only counterions: k tan(k d / 2) = 1 / mu, and the ions in the middle are k^2 / (2 pi z^2 l) */
  double gouy(int z, double d, double l, double sigma)
  {
    const double mu = 1 / (2 * PI * z * l * sigma), k = root(1e-9, PI / d * (1 - 1e-12), [&](double q) { return q * std::tan(0.5 * q * d) - 1 / mu; });
    return k * k / (2 * PI * z * z * l);
  }

  void one_dimension()
  {
    for (int z : {1, 2, 3}) for (double d : {0.2, 1.0, 5.0})
    {
      const Radial r(0, 0, d, WATER, -SIGMA, -SIGMA, {{z, 2 * SIGMA / z}}, false);
      const double exact = gouy(z, d, WATER, SIGMA);
      near(r.pressure() / exact, 1, 2e-4, "two plates, z = " + std::to_string(z) + ", d = " + text(d) + ": pressure");
      ok(r.error() < 1e-9 && r.steps() < 20, "two plates: " + std::to_string(r.steps()) + " steps");
    }
    // Twice as many points: a quarter of the error
    const auto wrong = [&](int points) { return std::fabs(Radial(0, 0, 2, WATER, -SIGMA, -SIGMA, {{1, 2 * SIGMA}}, false, points).pressure() / gouy(1, 2, WATER, SIGMA) - 1); };
    near(wrong(200) / wrong(400), 4, 0.4, "two plates: how the error falls with the grid");

    // One plate with counterions only: n = 1 / (2 pi z^2 l (x + mu)^2) if the cell is large
    {
      const double mu = 1 / (2 * PI * WATER * SIGMA);
      const Radial r(0, 0, 400, WATER, -SIGMA, 0, {{1, SIGMA}}, false, 1600);
      const auto n = r.density(), in = r.inside();
      for (double x : {0.0, 0.1, 0.5, 2.0}) near(at(r.x(), n, x) * 2 * PI * WATER * (x + mu) * (x + mu), 1, 0.012, "one plate without salt: density at x = " + text(x));
      near(at(r.x(), in, mu) / SIGMA, 0.5, 0.005, "one plate without salt: half of the ions are within one Gouy-Chapman length");
    }
    // One plate with salt: tanh(psi / 4) falls like exp(-kappa x)
    {
      const double c = 0.0602214, kappa = std::sqrt(8 * PI * WATER * c), mu = 1 / (2 * PI * WATER * SIGMA);
      const Radial r(0, 0, 12, WATER, -SIGMA, 0, {{1, c}, {-1, c}}, true);
      const double start = -2 * std::asinh(1 / (kappa * mu)), g = std::tanh(start / 4);
      near(r.potential().front(), start, 2e-3, "one plate with salt: potential at the plate (Grahame)");
      for (double x : {0.2, 1.0, 3.0}) near(at(r.x(), r.potential(), x), 4 * std::atanh(g * std::exp(-kappa * x)), 2e-3, "one plate with salt: potential at x = " + text(x));
    }
    // Weak charges: the linear theory of Debye and Hueckel
    {
      const double c = 0.0602214, kappa = std::sqrt(8 * PI * WATER * c);
      const Radial ball(2, 1, 15, WATER, 0.05, 0, {{1, c}, {-1, c}}, true), rod(1, 1, 15, WATER, 0.02, 0, {{1, c}, {-1, c}}, true);
      near(at(ball.x(), ball.potential(), 2) / (WATER * 0.05 * std::exp(-kappa) / (2 * (1 + kappa))), 1, 2e-3, "weak charge on a sphere: screened potential");
      const auto k0 = [](double x) { double s = 0;  for (int i = 0; i < 4000; i++) { const double t = (i + 0.5) * 0.0025;  s += std::exp(-x * std::cosh(t)) * 0.0025; }  return s; };
      const auto k1 = [](double x) { double s = 0;  for (int i = 0; i < 4000; i++) { const double t = (i + 0.5) * 0.0025;  s += std::exp(-x * std::cosh(t)) * std::cosh(t) * 0.0025; }  return s; };
      near(at(rod.x(), rod.potential(), 2) / (2 * WATER * 0.02 * k0(2 * kappa) / (kappa * k1(kappa))), 1, 3e-3, "weak charge on a rod: screened potential");
    }
    // Contact theorem: at a charged end there is 2 pi l sigma^2 more pressure of ions than where the field is 0
    {
      const Radial r(0, 0, 3, WATER, -SIGMA, 0, {{2, SIGMA / 2 + 0.1}, {-1, 0.2}}, false);
      const auto n = r.density();
      const std::size_t m = r.x().size();
      near(n[0] + n[m] - n[m - 1] - n[2 * m - 1], 2 * PI * WATER * SIGMA * SIGMA, 2e-3, "contact theorem of the equation, two kinds of ions");
      const auto in = r.inside();
      near(2 * in[m - 1] - in[2 * m - 1], SIGMA, 1e-4, "closed cell: the ions add up to the charge of the plate");
    }
    // All ions alone: a rod keeps them below or above a threshold
    {
      const double xi = 2, a = 1, R = 50;
      const Radial r(1, a, R, WATER, -xi / WATER, 0, {{1, 1}}, false, 800, true);
      const auto in = r.inside();
      const double p = 2 - 2 * xi;
      near(at(r.x(), in, 3) / in.back(), (std::pow(3, p) - 1) / (std::pow(R, p) - 1), 1e-3, "each ion alone at a rod: part within 3 nm");
    }
    ok(!refused([] { Radial(0, 0, 1, WATER, -1, 0, {{1, 0.5}}, false); }).empty(), "charges that do not add up are refused");
  }

  /** The exact solution of Fuoss, Katchalsky and Lifson for a rod in a cell */
  struct Fuoss
  {
    double xi, beta, far;
    Fuoss(double x, double ratio) : xi(x)
    {
      const double l = std::log(ratio);
      beta = root(1e-9, PI / l * (1 - 1e-12), [&](double b) { return (1 + b * b) / (1 + b / std::tan(b * l)) - x > 0 && 1 + b / std::tan(b * l) > 0 ? 1.0 : 1 + b / std::tan(b * l) <= 0 ? 1.0 : -1.0; });
      far = std::exp(std::atan((xi - 1) / beta) / beta);
    }
    /** Part of the ions between the rod and a distance r (in units of its radius) */
    double inside(double r) const { return 1 - 1 / xi + beta / xi * std::tan(beta * std::log(r / far)); }
  };

  void rod_in_cell()
  {
    for (int z : {1, 2, 3}) for (double cell : {4.0, 20.0, 1000.0})
    {
      const double xi = z * WATER * LAMBDA;
      const Radial r(1, 1, cell, WATER, -LAMBDA, 0, {{z, LAMBDA / z}}, false);
      const Fuoss f(xi, cell);
      const auto in = r.inside();
      const std::string what = "rod, z = " + std::to_string(z) + ", cell " + text(cell) + ": ";
      for (double x : {1.1, 1.5, 3.0}) near(at(r.x(), in, x) * z / LAMBDA, f.inside(x), 6e-4, what + "ions within " + text(x) + " nm");
      near(f.inside(cell), 1, 1e-6, what + "all ions are in the cell");
      near(f.inside(f.far), 1 - 1 / xi, 1e-9, what + "at the turning point of the curve there are 1 - 1/xi");
    }
  }

  void plane_grid()
  {
    // One rod in a round cell, against the solution with one coordinate
    for (int z : {1, 3})
    {
      Plane p(192, 13, WATER, true, 6);
      p.shapes({{{0, 0}, 1, -LAMBDA / (2 * PI)}}, false);
      p.ions({{z, LAMBDA / z}}, false);
      p.solve();
      const Radial r(1, 1, 6, WATER, -LAMBDA, 0, {{z, LAMBDA / z}}, false);
      const auto n = p.density(0), away = p.away();
      double sum = 0, all = 0;
      const double h2 = 13.0 * 13.0 / (192.0 * 192.0);
      for (std::size_t k = 0; k < n.size(); k++) { all += n[k] * h2;  if (away[k] < 1) sum += n[k] * h2; }
      near(all, LAMBDA / z, 1e-6, "one rod on a grid: number of ions");
      near(sum / at(r.x(), r.inside(), 2), 1, 0.01, "one rod on a grid, z = " + std::to_string(z) + ": ions within 1 nm");
      const auto f = p.force(0);
      near(std::hypot(f[0], f[1]), 0, 1e-6, "one rod on a grid: no force");
      near(p.room(), PI * 35, 0.1, "one rod on a grid: room for ions");
      near(p.charge(0), -LAMBDA, 1e-9, "one rod on a grid: its charge");
    }
    // Two rods, two ways, and always apart
    for (int z : {1, 2, 3}) for (double gap : {2.6, 4.0})
    {
      Plane p(256, 12.5, WATER, true, 6);
      p.shapes(pair_of_discs(gap, -LAMBDA / (2 * PI)), false);
      p.ions({{z, 2 * LAMBDA / z}}, false);
      p.solve();
      const auto left = p.force(0), right = p.force(1);
      const std::string what = "two rods, z = " + std::to_string(z) + ", " + text(gap) + " nm: ";
      near(left[0] + right[0], 0, 1e-3 * right[0], what + "forces are opposite");
      near(right[1] / right[0], 0, 1e-3, what + "along the line between them");
      near(p.across() / right[0], 1, 0.04, what + "through the middle, and around one rod");
      ok(right[0] > 0, what + "they push each other away");
    }
    // Salt in a closed cell: around one rod like the solution on a line, and for other shapes from very little to very much salt
    for (double c : {0.02, 0.1, 0.5})
    {
      const double salt = 0.602214 * c;
      Plane p(256, 11, WATER, true, 5);
      p.shapes({{{0, 0}, 1, -LAMBDA / (2 * PI)}}, false);
      p.ions({{1, LAMBDA + salt * PI * 24}, {-1, salt * PI * 24}}, false);
      p.solve();
      const Radial r(1, 1, 5, WATER, -LAMBDA, 0, {{1, LAMBDA + salt * PI * 24}, {-1, salt * PI * 24}}, false);
      const std::string what = "one rod on a grid with " + text(c) + " M of salt: ";
      ok(p.error() < 1e-6, what + "solved, what is left is " + text(p.error()));
      const auto density = p.density(1);
      double sum = 0;
      for (int j = 0; j < 256; j++) for (int i = 0; i < 256; i++) if (std::hypot(i - 127.5, j - 127.5) * 11 / 256 < 3) sum += density[j * 256 + i] * 121 / 65536;
      const std::vector<double> in(r.inside().begin() + r.x().size(), r.inside().end());
      near(sum / at(r.x(), in, 3), 1, 0.02, what + "negative ions within 2 nm");
    }
    for (double c : {0.0, 0.001, 0.03, 0.1, 0.3, 1.0})
    {
      Plane p(160, 12.5, WATER, false, 10);
      p.shapes({{{-2, 0}, 1, -0.5}, {{2, -1, 2, 1}, 0.6, -0.5}}, false);
      const double salt = 0.602214 * c * p.room(), q = p.charge(0) + p.charge(1);
      p.ions({{1, salt - q}, {-1, salt}}, false);
      ok(refused([&] { p.solve(); }).empty() && p.error() < 1e-6, "two shapes in a closed cell with " + text(c) + " M of salt: what is left is " + text(p.error()));
      // With much salt they hardly feel each other, and the wall of the cell is closer
      if (c <= 0.1) ok(p.force(0)[0] < 0 && p.force(1)[0] > 0, "two shapes with " + text(c) + " M of salt push each other away");
    }
    // Rods that move: each solution starts from the last one, and must not depend on it
    for (int z : {1, 3})
    {
      Plane p(128, 12.5, WATER, true, 6);
      p.ions({{z, 2 * LAMBDA / z}}, false);
      double worst = 0;
      for (double gap : {2.1, 4.9, 2.2, 5.3, 3.0, 2.1, 5.4, 2.4})
      {
        p.shapes(pair_of_discs(gap, -LAMBDA / (2 * PI)), false);
        p.solve();
        worst = std::max(worst, p.error());
        Plane fresh(128, 12.5, WATER, true, 6);
        fresh.ions({{z, 2 * LAMBDA / z}}, false);
        fresh.shapes(pair_of_discs(gap, -LAMBDA / (2 * PI)), false);
        fresh.solve();
        near(p.across() / fresh.across(), 1, 1e-4, "rods that jump to " + text(gap) + " nm, z = " + std::to_string(z) + ": force as from a new start");
      }
      ok(worst < 1e-6, "rods that jump, z = " + std::to_string(z) + ": what is left is " + text(worst));
    }
    // Weak charges in salt: two thin rods have the energy 2 l lambda^2 K0(kappa r)
    {
      const double c = 0.0602214, kappa = std::sqrt(8 * PI * WATER * c), lambda = 0.02, a = 0.3, D = 2.5;
      Plane p(256, 14, WATER, true, 7);
      p.ions({{1, c}, {-1, c}}, true);
      p.shapes({{{-0.5 * D, 0}, a, lambda / (2 * PI * a)}, {{0.5 * D, 0}, a, lambda / (2 * PI * a)}}, false);
      p.solve();
      const auto k1 = [](double x) { double s = 0;  for (int i = 0; i < 4000; i++) { const double t = (i + 0.5) * 0.0025;  s += std::exp(-x * std::cosh(t)) * std::cosh(t) * 0.0025; }  return s; };
      const double thick = 1 / (kappa * a * k1(kappa * a));
      near(p.force(1)[0] / (2 * WATER * lambda * lambda * kappa * k1(kappa * D) * thick * thick), 1, 0.02, "two weakly charged rods in salt: force");
      // Given potentials
      p.shapes({{{-1.5, 0}, 0.6, -2}, {{1.5, 0}, 0.6, -2}}, true);
      p.solve();
      const double same = p.force(1)[0], charge = p.charge(1);
      p.shapes({{{-1.5, 0}, 0.6, -2}, {{1.5, 0}, 0.6, 2}}, true);
      p.solve();
      ok(same > 0 && p.force(1)[0] < 0, "given potentials: equal ones push, opposite ones pull");
      ok(charge < 0 && p.charge(1) > 0, "given potentials: the sign of the charge");
      near(p.charge(0) + p.charge(1), 0, 1e-3 * p.charge(1), "opposite potentials have opposite charges");
      Plane q(256, 14, WATER, true, 7);
      q.ions({{1, c}, {-1, c}}, true);
      q.shapes({{{0, 0}, 1, -2}}, true);
      q.solve();
      const double given = q.charge(0);
      const Radial r(1, 1, 7, WATER, given, 0, {{1, c}, {-1, c}}, true);
      near(r.potential().front(), -2, 0.1, "a rod with a given potential has the right charge");
    }
    ok(!refused([] { Plane p(64, 10, WATER, true, 4);  p.shapes({{{0, 0}, 1, 1}}, true);  p.ions({{1, 1}}, false); }).empty(), "given potentials need a reservoir");
    ok(!refused([] { Plane p(64, 10, WATER, true, 4);  p.shapes({{{0, 0}, 1, 1}}, false);  p.ions({{1, 1}}, false);  p.solve(); }).empty(), "charges that do not add up are refused in the plane");
  }

  // --------------------------------------------------------------------------------------------------------- moves of the ions

  std::vector<std::pair<std::string, Setup>> zoo()
  {
    Plane p(64, 13, WATER, true, 6);
    p.shapes({{{-2, 0, 0, 2, 2, 0}, 0.6, -0.5}, {{0, -2.5}, 0.8, -0.5}}, false);
    double q = p.charge(0) + p.charge(1);
    Setup drawn;
    drawn.shape = Shape::drawn;
    drawn.bjerrum = WATER;
    drawn.ions = {{2, 40}};
    drawn.length = -80 / q;
    drawn.grid = 64;
    drawn.side = 13;
    p.ions({{2, -q / 2}}, false);
    for (const double v : p.bare()) drawn.potential.push_back(static_cast<float>(v));
    for (const double v : p.open()) drawn.open.push_back(static_cast<float>(v));
    for (const double v : p.away()) drawn.away.push_back(static_cast<float>(v));
    Setup mixed = plates(1, 60, 1);
    mixed.ions = {{1, 40}, {3, 7}, {-1, 1}};
    mixed.size = 0.2;
    mixed.length = std::sqrt((40 + 21 - 1) / (2 * SIGMA));
    Setup salted = wall(1, 60, 3);
    salted.ions = {{1, 80}, {-1, 20}};
    salted.size = 0.3;
    return {{"wall", wall(1, 60, 2)}, {"wall with salt", salted}, {"plates", plates(3, 60, 0.5)}, {"plates with two kinds of ions", mixed}, {"rod", rod(2, 60, 5)}, {"rods", rods(2, 60, 2.6, 5)},
            {"sphere", sphere(3, 30, 10)}, {"salt 1:1", salt(1, 40, 0.5, 0.4)}, {"salt 2:2", salt(2, 40, 0.1, 0.4)}, {"chain", chain(2, 30)}, {"drawn shapes", drawn}};
  }

  /** The energy that is carried along is the one that is added up from the start, and all ions stay where they may be. */
  void energies()
  {
    for (const auto& [name, setup] : zoo())
    {
      Ions s(setup);
      near(s.net_charge(), 0, name == "drawn shapes" ? 1e9 : 1e-4, name + ": the charges add up to 0");
      s.run(777);                                                  // not a multiple of 1000, where the energy is added up again
      near(s.energy(), s.total(), 2e-3 + 1e-5 * std::fabs(s.total()), name + ": energy after 777 sweeps");
      ok(s.total() < 1e20, name + ": no ion is where it must not be");
      ok(s.averages().at("energy").count() == 477, name + ": 300 sweeps to settle, and the rest is counted");
      const std::vector<double> t = s.taken();
      ok(t[0] > 0.15 && t[0] < 0.9, name + ": part of the moves that are taken " + text(t[0]));
      // The same places give the same energy.
      std::vector<double> places;
      for (int i = 0; i < s.size(); i++) places.insert(places.end(), {s.x()[i], s.y()[i], s.z()[i]});
      const double e = s.total();
      Ions again(setup);
      again.place(places);
      near(again.energy(), e, 1e-3 + 1e-6 * std::fabs(e), name + ": the same places in a new system");
    }
    for (int z : {1, 3})
    {
      Ions p(plates(z, 50, 1)), r(rods(z, 48, 3, 6));
      p.run(400);
      r.run(400);
      p.release(true, 0.05, 4);
      r.release(true, 2, 8);
      p.run(333);
      r.run(333);
      near(p.energy(), p.total(), 0.02, "plates that move: energy");
      near(r.energy(), r.total(), 0.02, "rods that move: energy");
      p.release(false, 0, 0);
      p.stretch(1.5);
      near(p.energy(), p.total(), 1e-9, "plates that were moved: energy");
      p.bjerrum(1.2);
      p.run(100);
      near(p.energy(), p.total(), 0.01, "another Bjerrum length: energy");
      r.release(false, 0, 0);
      r.stretch(4);
      ok(r.total() < 1e20, "rods that were moved: all ions are outside");
    }
  }

  /** Ions that do not feel each other follow the Boltzmann factor exactly. */
  void each_alone()
  {
    const auto compare = [](Setup s, const std::string& name, const std::function<double(double)>& inside)
    {
      s.alone = true;
      Ions a(s);
      a.run(6000);
      const auto edges = a.edges(), counts = a.counts();
      double sum = 0, worst = 0;
      const double n = s.ions[0].count;
      for (std::size_t k = 0; k + 1 < edges.size(); k++) { sum += counts[k] / n;  worst = std::max(worst, std::fabs(sum - inside(edges[k + 1]))); }
      near(worst, 0, 0.012, name + ", each ion alone: largest difference of the part inside");
    };
    const double mu = 1 / (2 * PI * WATER * SIGMA * 2);
    compare(wall(2, 50, 2), "wall", [&](double x) { return (1 - std::exp(-x / mu)) / (1 - std::exp(-2 / mu)); });
    compare(plates(2, 50, 1), "plates", [](double x) { return x; });
    const double lambda = 1.5 / WATER;
    compare(rod(1, 50, 8, lambda), "rod", [](double r) { return (1 - 1 / r) / (1 - 1 / 8.0); });
    Setup ball = sphere(1, 40, 0);
    ball.ions = {{1, 50}};
    ball.charge = -10;
    const auto weight = [&](double r) { double s = 0;  for (int i = 0; i < 2000; i++) { const double x = 2 + (i + 0.5) / 2000 * (r - 2);  s += x * x * std::exp(10 * WATER / x) * (r - 2) / 2000; }  return s; };
    compare(ball, "sphere", [&](double r) { return weight(r) / weight(6); });
    // Two rods and drawn shapes, against the same in the plane
    {
      Plane p(256, 12.5, WATER, true, 6);
      p.shapes(pair_of_discs(3, -0.7 / WATER / (2 * PI)), false);
      p.ions({{1, 1.4 / WATER}}, false);
      p.alone();
      const auto n = p.density(0), away = p.away();
      const double h2 = 12.5 * 12.5 / (256.0 * 256.0) / (1.4 / WATER);
      const auto part = [&](double r) { double s = 0;  for (std::size_t k = 0; k < n.size(); k++) if (away[k] < r) s += n[k] * h2;  return s; };
      Setup s = rods(1, 50, 3, 6, 0.7 / WATER);
      compare(s, "two rods", [&](double r) { return part(r); });
      s.shape = Shape::drawn;
      s.grid = 256;
      s.side = 12.5;
      for (const double v : p.bare()) s.potential.push_back(static_cast<float>(v));
      for (const double v : p.open()) s.open.push_back(static_cast<float>(v));
      for (const double v : away) s.away.push_back(static_cast<float>(v));
      compare(s, "drawn shapes", [&](double r) { return part(r); });
    }
    // Plates that move, with ions that do not see each other: the distance has the mean (n + 1) / (pull area)
    {
      Setup s = plates(1, 30, 0.3);
      s.alone = true;
      Ions a(s);
      a.release(true, 1e-3, 50);
      a.run(8000);
      const double pull = 2 * PI * WATER * SIGMA * SIGMA * s.length * s.length;
      agree(a.averages().at("distance"), 31 / pull, 0.01 * 31 / pull, "plates that move, each ion alone: mean distance");
    }
  }

  /** Two ions, and chains without charge: everything is known. */
  void small_systems()
  {
    for (int z : {1, 2})
    {
      // Two charges in a ball. Between two points in it the distances have a known distribution.
      Setup s;
      s.shape = Shape::sphere;
      s.bjerrum = WATER;
      s.radius = 1e-3;
      s.cell = 1.5;
      s.size = 0.4;
      s.ions = {{z, 1}, {-z, 1}};
      double sum = 0, all = 0;
      const int n = 40000;
      for (int i = 0; i < n; i++)
      {
        const double r = 0.4 + (i + 0.5) / n * 2.6, u = r / 1.5, e = -z * z * WATER / r, w = r * r * (1 - 0.75 * u + u * u * u / 16) * std::exp(-e);
        sum += e * w;
        all += w;
      }
      for (bool plain : {true, false})
      {
        s.plain = plain;
        Ions a(s);
        a.run(300000);
        agree(a.averages().at("energy"), sum / all, 0.03, std::string("two ions in a ball, ") + (plain ? "single moves" : "all moves") + ", z = " + std::to_string(z) + ": energy");
      }
    }
    // A chain on springs that does not know itself: a random walk
    for (int beads : {5, 20})
    {
      Setup s = chain(0, beads);
      s.size = 0;
      s.cell = 50;
      double l2 = 0, all = 0;
      for (int i = 0; i < 4000; i++) { const double l = (i + 0.5) / 4000 * 0.64, w = l * l * std::exp(-0.5 * s.spring * (l - s.bond) * (l - s.bond));  l2 += l * l * w;  all += w; }
      l2 /= all;
      Ions a(s);
      a.run(20000);
      const double n = beads - 1;
      agree(a.averages().at("end2"), n * l2, 0.05 * n * l2, "random walk of " + std::to_string(beads) + " beads: distance of the ends");
      agree(a.averages().at("gyration2"), l2 * n * (n + 2) / (6 * (n + 1)), 0.05 * l2 * n, "random walk of " + std::to_string(beads) + " beads: size");
    }
  }

  /** Moves of groups change how fast a system settles, but not where. */
  void groups_of_ions()
  {
    std::vector<std::tuple<std::string, Setup, int, std::string>> all;
    all.emplace_back("salt 2:2", salt(2, 24, 0.1, 0.4), 8000, "energy");
    all.emplace_back("sphere with 3:1 salt", sphere(3, 30, 6), 5000, "energy");
    all.emplace_back("chain with divalent ions", chain(2, 12), 16000, "gyration2");
    Setup mixed = plates(1, 60, 1);
    mixed.ions = {{1, 24}, {2, 12}};
    mixed.length = std::sqrt(48 / (2 * SIGMA));
    all.emplace_back("plates with two kinds of ions", mixed, 5000, "energy");
    for (auto& [name, setup, sweeps, what] : all)
    {
      setup.plain = false;
      Ions a(setup);
      setup.plain = true;
      setup.seed = 2;
      Ions b(setup);
      a.run(sweeps);
      b.run(2 * sweeps);
      const Average &x = a.averages().at(what), &y = b.averages().at(what);
      const double error = std::hypot(x.error(), y.error());
      if (loud) std::printf("    %-60s %10.4f +- %.4f  and %10.4f +- %.4f   taken %.2f %.2f\n", name.c_str(), x.mean(), x.error(), y.mean(), y.error(), a.taken()[2], a.taken()[3]);
      ok(std::fabs(x.mean() - y.mean()) < 4 * error, name + ": with moves of groups " + text(x.mean()) + ", without " + text(y.mean()) + ", error " + text(error));
      const double part = setup.shape == Shape::chain ? a.taken()[3] : a.taken()[2];
      ok(part > 0.03, name + ": moves of groups are taken, " + text(part));
    }
  }

  // ------------------------------------------------------------------------------------------------ physics that is known exactly

  void pressure_of_plates()
  {
    const auto three = [](const Ions& s, double unit, const std::string& what)
    {
      const auto& a = s.averages();
      for (const char* other : {"contact", "middle"})
      {
        const double error = std::hypot(a.at("pressure").error(), a.at(other).error());
        if (loud) std::printf("    %-60s %9.4f +- %.4f   %s %9.4f +- %.4f\n", what.c_str(), a.at("pressure").mean() / unit, a.at("pressure").error() / unit, other, a.at(other).mean() / unit, a.at(other).error() / unit);
        ok(std::fabs(a.at("pressure").mean() - a.at(other).mean()) < 4 * error, what + ": pressure from the whole and from the " + other);
      }
    };
    const double unit = 2 * PI * WATER * SIGMA * SIGMA;
    for (int z : {1, 3}) for (double d : {0.25, 0.8})
    {
      Ions s(plates(z, 80, d));
      s.run(3000);
      three(s, unit, "plates, z = " + std::to_string(z) + ", d = " + text(d));
    }
    // Weak coupling: the ions follow Poisson and Boltzmann
    {
      const double sigma = 0.05, xi = 2 * PI * WATER * WATER * sigma, mu = 1 / (2 * PI * WATER * sigma), one = 2 * PI * WATER * sigma * sigma;
      for (double d : {1.0, 3.0})
      {
        Ions s(plates(1, 120, d * mu, WATER, sigma));
        s.run(2500);
        const Average& p = s.averages().at("pressure");
        near(p.mean() / gouy(1, d * mu, WATER, sigma), 1, 0.06, "Xi = " + text(xi) + ", d = " + text(d) + " mu: pressure over that of the equation");
        three(s, one, "weakly charged plates");
      }
    }
    // Strong coupling and close plates: P = -1 + 2 mu / d in units of 2 pi l sigma^2
    for (double d : {0.5, 1.0, 2.0})
    {
      const double mu = 1 / (2 * PI * 3 * WATER * 6), one = 2 * PI * WATER * 36;
      Ions s(plates(3, 80, d * mu, WATER, 6));
      s.run(2500);
      const double xi = 2 * PI * 27 * WATER * WATER * 6;
      near(s.averages().at("pressure").mean() / one, -1 + 2 / d, 0.04, "Xi = " + text(xi) + ", d = " + text(d) + " mu: pressure at strong coupling");
    }
  }

  void one_wall()
  {
    const double pull = 2 * PI * WATER * SIGMA * SIGMA;
    for (int z : {1, 2, 3})
    {
      Ions s(wall(z, 80, 4));
      s.run(4000);
      const Average &touch = s.averages().at("contact"), &far = s.averages().at("far"), &virial = s.averages().at("pressure");
      const double error = std::hypot(touch.error(), far.error());
      if (loud) std::printf("    z = %d: contact - 2 pi l sigma^2 = %.3f +- %.3f, far %.4f, virial %.4f\n", z, touch.mean(), touch.error(), far.mean(), virial.mean());
      near((touch.mean() - far.mean()) / pull, 0, std::min(0.1, 4 * error / pull), "contact theorem at one wall, z = " + std::to_string(z));
      near((virial.mean() - far.mean()) / pull, 0, 4 * std::hypot(virial.error(), far.error()) / pull, "pressure on the other side, z = " + std::to_string(z));
    }
    // Strong coupling: every ion alone, exp(-x / mu)
    {
      const double sigma = 6, mu = 1 / (2 * PI * 3 * WATER * sigma);
      Ions s(wall(3, 80, 40 * mu, WATER, sigma));
      s.run(2500);
      const auto e = s.edges(), c = s.counts();
      double sum = 0, worst = 0;
      for (std::size_t k = 0; k + 1 < e.size() && e[k + 1] < 4 * mu; k++) { sum += c[k] / 80;  worst = std::max(worst, std::fabs(sum - (1 - std::exp(-e[k + 1] / mu)))); }
      near(worst, 0, 0.03, "strong coupling at one wall: part of the ions within x");
    }
    // Weak coupling: like the equation
    {
      const double sigma = 0.05, mu = 1 / (2 * PI * WATER * sigma);
      Ions s(wall(1, 120, 6 * mu, WATER, sigma));
      s.run(2500);
      const Radial r(0, 0, 6 * mu, WATER, -sigma, 0, {{1, sigma}}, false);
      const auto e = s.edges(), c = s.counts(), in = r.inside();
      double sum = 0, worst = 0;
      for (std::size_t k = 0; k + 1 < e.size(); k++) { sum += c[k] / 120;  worst = std::max(worst, std::fabs(sum - at(r.x(), in, e[k + 1]) / sigma)); }
      near(worst, 0, 0.012, "weak coupling at one wall: part of the ions within x");
    }
  }

  /** With only counterions, everything depends on Xi alone. Two systems that have nothing else in common give the same curves. */
  void one_number()
  {
    const auto scaled = [](int z, double l, double xi, double d)
    {
      const double sigma = xi / (2 * PI * z * z * z * l * l), mu = 1 / (2 * PI * z * l * sigma);
      Ions s(plates(z, 80, d * mu, l, sigma));
      s.run(4000);
      const Average& p = s.averages().at("pressure");
      return std::make_pair(p.mean() / (2 * PI * l * sigma * sigma), p.error() / (2 * PI * l * sigma * sigma));
    };
    for (const auto& [xi, d] : std::vector<std::pair<double, double>>{{3, 1.5}, {30, 4}})
    {
      const auto a = scaled(1, 2.3, xi, d), b = scaled(3, 0.7, xi, d);
      if (loud) std::printf("    Xi = %g, d = %g mu: %.4f +- %.4f and %.4f +- %.4f\n", xi, d, a.first, a.second, b.first, b.second);
      ok(std::fabs(a.first - b.first) < 4 * std::hypot(a.second, b.second) && a.second < 0.02, "the same Xi = " + text(xi) + ": pressure " + text(a.first) + " and " + text(b.first));
    }
  }

  void rods_and_plates_together()
  {
    // PB always pushes. Trivalent ions pull, and monovalent ones do not.
    for (int z : {1, 3})
    {
      Ions r(rods(z, 48, 2.6, 6));
      r.run(6000);
      const Average& f = r.averages().at("force");
      if (loud) std::printf("    rods z = %d: %.3f +- %.3f\n", z, f.mean(), f.error());
      ok(z == 1 ? f.mean() > 6 * f.error() : f.mean() < -6 * f.error(), "two rods, z = " + std::to_string(z) + ": force " + text(f.mean()));
      Ions s(rods(z, 48, 4, 6)), p(plates(z, 60, 1));
      s.run(400);
      p.run(400);
      s.release(true, 2, 8);
      p.release(true, 0.05, 5);
      s.run(3000);
      p.run(1500);
      s.forget();
      p.forget();
      s.run(3000);
      p.run(1500);
      const double a = s.averages().at("distance").mean(), b = p.averages().at("distance").mean();
      if (loud) std::printf("    let go, z = %d: rods %.3f, plates %.3f\n", z, a, b);
      ok(z == 1 ? a > 4 : a < 2.4, "rods that were let go, z = " + std::to_string(z) + ": distance " + text(a));
      ok(z == 1 ? b > 3.5 : b < 0.3, "plates that were let go, z = " + std::to_string(z) + ": distance " + text(b));
    }
    // Weak coupling: the force of the equation
    {
      const double lambda = 0.5 / WATER;
      Ions r(rods(1, 60, 3, 6, lambda));
      r.run(8000);
      Plane p(192, 12.5, WATER, true, 6);
      p.shapes(pair_of_discs(3, -lambda / (2 * PI)), false);
      p.ions({{1, 2 * lambda}}, false);
      p.solve();
      const Average& f = r.averages().at("force");
      if (loud) std::printf("    weak rods: %.4f +- %.4f, equation %.4f\n", f.mean(), f.error(), p.across());
      near(f.mean() / p.across(), 1, 0.15, "two weakly charged rods: force over that of the equation");
      ok(f.error() / f.mean() < 0.05, "two weakly charged rods: error of the force");
    }
  }

  void bulk()
  {
    // Weakly coupled salt follows Debye and Hueckel: -l kappa / (2 (1 + kappa a)) for each ion. A periodic box with N ions has no wave that
    // is longer than itself, and this makes the energy of each ion lower by 1 / (2 N).
    const auto energy = [](const Setup& s, int sweeps) { Ions a(s);  a.run(sweeps);  const Average& e = a.averages().at("energy");  const double n = a.size();  return std::make_pair(e.mean() / n + 0.5 / n, e.error() / n); };
    const auto small = energy(salt(1, 40, 0.5, 0.4), 6000), large = energy(salt(1, 120, 0.5, 0.4), 1500);
    if (loud) std::printf("    1:1, 0.5 M: %.4f +- %.4f and %.4f +- %.4f\n", small.first, small.second, large.first, large.second);
    ok(std::fabs(small.first - large.first) < 0.005, "salt: the energy for each ion does not depend on the box, " + text(small.first) + " and " + text(large.first));
    const double c = 0.602214 * 0.03, kappa = std::sqrt(8 * PI * 0.25 * c);
    const auto dilute = energy(salt(1, 100, 0.03, 0.4, 0.25), 6000);
    near(dilute.first / (-0.5 * 0.25 * kappa / (1 + 0.4 * kappa)), 1, 0.03, "weakly coupled salt: energy over that of Debye and Hueckel");
    // Around an ion there is as much of the other charge as it needs
    Ions s(salt(1, 60, 0.3, 0.4));
    s.run(2500);
    const auto k = s.counts(), e = s.edges();
    const std::size_t bins = e.size() - 1;
    double sum = 0, most = 0;
    for (std::size_t b = 0; b < bins; b++) { sum += (2 * k[bins + b] / 2 - (k[b] + k[2 * bins + b])) / 60;  if (e[b + 1] < 2.5) most = sum; }
    near(most, 1, 0.12, "salt: the cloud around an ion has the opposite charge");
  }

  void refusals()
  {
    Setup s = salt(1, 20, 0.5, 0.4);
    s.size = 0;
    ok(!refused([&] { Ions x(s); }).empty(), "points of both signs are refused");
    s = rods(1, 40, 1.5, 6);
    ok(!refused([&] { Ions x(s); }).empty(), "rods inside each other are refused");
    s = salt(1, 300, 30, 0.6);
    ok(!refused([&] { Ions x(s); }).empty(), "too many large ions are refused");
    Ions x(wall(1, 20, 2));
    ok(!refused([&] { x.release(true, 0.1, 1); }).empty(), "one wall cannot be let go");
    ok(!refused([&] { x.place({1, 2, 3}); }).empty(), "places need three numbers for each ion");
    ok(!refused([&] { x.place(std::vector<double>(60, 5.0)); }).empty(), "places outside are refused");
    ok(!refused([&] { x.bjerrum(-1); }).empty(), "a negative Bjerrum length is refused");
    x.run(10);
    ok(x.total() < 1e20, "after refusals the system still runs");
  }
}

int main(int argc, char** argv)
{
  const std::vector<std::pair<std::string, void (*)()>> groups = {
    {"random", random}, {"sums", sums}, {"one_dimension", one_dimension}, {"rod_in_cell", rod_in_cell}, {"plane", plane_grid}, {"energies", energies}, {"each_alone", each_alone},
    {"small_systems", small_systems}, {"groups", groups_of_ions}, {"plates", pressure_of_plates}, {"one_wall", one_wall}, {"one_number", one_number}, {"together", rods_and_plates_together},
    {"bulk", bulk}, {"refusals", refusals}};
  std::vector<std::string> only;
  for (int i = 1; i < argc; i++) if (std::string(argv[i]) == "--loud") loud = true; else only.push_back(argv[i]);
  for (const std::string& name : only)
    if (std::none_of(groups.begin(), groups.end(), [&](const auto& g) { return g.first == name; })) { std::printf("There is no group %s.\n", name.c_str());  return 1; }
  for (const auto& [name, run] : groups)
  {
    if (!only.empty() && std::find(only.begin(), only.end(), name) == only.end()) continue;
    const int before = failed;
    const auto start = std::chrono::steady_clock::now();
    run();
    std::printf("%s  %-16s %.1f s\n", failed == before ? "ok    " : "FAILED", name.c_str(), std::chrono::duration<double>(std::chrono::steady_clock::now() - start).count());
  }
  std::printf("%d checks passed, %d failed\n", passed, failed);
  return failed ? 1 : 0;
}
