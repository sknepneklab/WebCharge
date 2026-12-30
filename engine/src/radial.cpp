/* This file is part of WebCharge. */

#include "radial.hpp"

#include <algorithm>
#include <cmath>
#include <stdexcept>

#include "coulomb.hpp"

namespace webcharge
{
  namespace
  {
    /** Solve a small set of equations. */
    std::vector<double> small(std::vector<std::vector<double>> a, std::vector<double> b)
    {
      const std::size_t n = b.size();
      for (std::size_t k = 0; k < n; k++)
      {
        std::size_t best = k;
        for (std::size_t i = k + 1; i < n; i++) if (std::fabs(a[i][k]) > std::fabs(a[best][k])) best = i;
        std::swap(a[k], a[best]);
        std::swap(b[k], b[best]);
        for (std::size_t i = k + 1; i < n; i++)
        {
          const double f = a[i][k] / a[k][k];
          for (std::size_t j = k; j < n; j++) a[i][j] -= f * a[k][j];
          b[i] -= f * b[k];
        }
      }
      for (std::size_t k = n; k-- > 0;)
      {
        for (std::size_t j = k + 1; j < n; j++) b[k] -= a[k][j] * b[j];
        b[k] /= a[k][k];
      }
      return b;
    }
  }

  double Radial::area(double x) const { return _shape == 0 ? 1 : _shape == 1 ? 2 * PI * x : 4 * PI * x * x; }

  Radial::Radial(int shape, double from, double to, double bjerrum, double inner, double outer, std::vector<Cloud> ions, bool reservoir, int points, bool alone)
    : _shape(shape), _bjerrum(bjerrum), _ends{inner, outer}, _ions(std::move(ions)), _reservoir(reservoir)
  {
    if (shape < 0 || shape > 2 || !(to > from) || (shape > 0 && !(from > 0)) || !(bjerrum > 0) || points < 20 || _ions.empty()) throw std::invalid_argument("This is not a cell for ions.");
    double net = inner + outer, all = std::fabs(inner) + std::fabs(outer), most = 1;
    for (const Cloud& i : _ions) { if (!(i.amount >= 0) || i.valence == 0) throw std::invalid_argument("Ions need a charge and an amount.");  net += i.valence * i.amount;  all += std::fabs(i.valence * i.amount);  most = std::max(most, std::fabs(double(i.valence))); }
    if (!reservoir && !alone && std::fabs(net) > 1e-6 * all) throw std::invalid_argument("The charges in the cell do not add up to 0.");

    // Points: close to each other at a charged end, and farther apart away from it
    const double size = to - from;
    const auto width = [&](double charge, double at) { const double sigma = std::fabs(charge) / area(at);  return sigma > 0 ? std::min(size, 1 / (2 * PI * bjerrum * sigma * most)) : size; };
    const double w0 = width(inner, from), w1 = width(outer, to);
    const auto graded = [](double length, double w, int n) { std::vector<double> s(n + 1);  for (int k = 0; k <= n; k++) s[k] = w * (std::pow((length + w) / w, double(k) / n) - 1);  s[n] = length;  return s; };
    if (outer != 0 && shape == 0)
    {
      const std::vector<double> a = graded(0.5 * size, w0, points / 2), b = graded(0.5 * size, w1, points / 2);
      for (const double s : a) _x.push_back(from + s);
      for (int k = points / 2 - 1; k >= 0; k--) _x.push_back(to - b[k]);
    }
    else for (const double s : graded(size, w0, points)) _x.push_back(from + s);

    const std::size_t n = _x.size();
    const auto primitive = [&](double r) { return shape == 0 ? r : shape == 1 ? PI * r * r : 4 * PI / 3 * r * r * r; };
    _volume.resize(n);
    _flow.resize(n - 1);
    double last = primitive(from);
    for (std::size_t k = 0; k < n; k++)
    {
      const double next = primitive(k + 1 < n ? 0.5 * (_x[k] + _x[k + 1]) : to);
      _volume[k] = next - last;
      last = next;
    }
    // The flow is exact for a potential that solves the equation without ions.
    for (std::size_t k = 0; k + 1 < n; k++)
    {
      const double a = _x[k], b = _x[k + 1];
      _flow[k] = shape == 0 ? 1 / (b - a) : shape == 1 ? 2 * PI / std::log(b / a) : 4 * PI / (1 / a - 1 / b);
    }
    _psi.assign(n, 0);
    if (alone) each_alone();
    else solve();
  }

  std::vector<double> Radial::concentrations(const std::vector<double>& psi) const
  {
    std::vector<double> c;
    for (const Cloud& i : _ions)
    {
      if (_reservoir) { c.push_back(i.amount);  continue; }
      double sum = 0;
      for (std::size_t k = 0; k < psi.size(); k++) sum += _volume[k] * std::exp(-i.valence * psi[k]);
      c.push_back(i.amount / sum);
    }
    return c;
  }

  /** The convex function that has its minimum at the solution */
  double Radial::function(const std::vector<double>& psi) const
  {
    const std::size_t n = psi.size();
    double f = 0;
    for (std::size_t k = 0; k + 1 < n; k++) f += 0.5 * _flow[k] * (psi[k + 1] - psi[k]) * (psi[k + 1] - psi[k]) / (4 * PI * _bjerrum);
    f -= _ends[0] * psi.front() + _ends[1] * psi.back();
    for (const Cloud& i : _ions)
    {
      double sum = 0;
      for (std::size_t k = 0; k < n; k++) sum += _volume[k] * std::exp(-i.valence * psi[k]);
      f += _reservoir ? i.amount * sum : i.amount > 0 ? i.amount * std::log(sum) : 0;
    }
    return f;
  }

  void Radial::solve()
  {
    const std::size_t n = _x.size(), kinds = _ions.size();
    const double e = 1 / (4 * PI * _bjerrum);
    double scale = std::fabs(_ends[0]) + std::fabs(_ends[1]);
    if (!_reservoir) for (const Cloud& i : _ions) scale += std::fabs(i.valence * i.amount);
    if (scale == 0) scale = 1;
    double f = function(_psi);
    for (_steps = 0; _steps < 200; _steps++)
    {
      const std::vector<double> c = concentrations(_psi);
      // rest: the charge that is not balanced at each point. The matrix has three diagonals, and one more term for each kind of ion.
      std::vector<double> rest(n, 0), main(n, 0), side(n, 0);
      std::vector<std::vector<double>> u(_reservoir ? 0 : kinds, std::vector<double>(n));
      rest.front() += _ends[0];
      rest.back() += _ends[1];
      for (std::size_t k = 0; k + 1 < n; k++)
      {
        const double g = e * _flow[k], d = g * (_psi[k + 1] - _psi[k]);
        rest[k] += d;
        rest[k + 1] -= d;
        main[k] += g;
        main[k + 1] += g;
        side[k] = -g;
      }
      for (std::size_t i = 0; i < kinds; i++)
        for (std::size_t k = 0; k < n; k++)
        {
          const double z = _ions[i].valence, m = _volume[k] * c[i] * std::exp(-z * _psi[k]);
          rest[k] += z * m;
          main[k] += z * z * m;
          if (!_reservoir) u[i][k] = _ions[i].amount > 0 ? z * m / std::sqrt(_ions[i].amount) : 0;
        }
      double sum = 0;
      for (const double r : rest) sum += std::fabs(r);
      _error = sum / scale;
      if (_error < 1e-11) break;
      // Three diagonals
      std::vector<double> factor(n), diagonal(n);
      diagonal[0] = main[0];
      for (std::size_t k = 1; k < n; k++) { factor[k] = side[k - 1] / diagonal[k - 1];  diagonal[k] = main[k] - factor[k] * side[k - 1]; }
      const auto back = [&](std::vector<double> b)
      {
        for (std::size_t k = 1; k < n; k++) b[k] -= factor[k] * b[k - 1];
        b[n - 1] /= diagonal[n - 1];
        for (std::size_t k = n - 1; k-- > 0;) b[k] = (b[k] - side[k] * b[k + 1]) / diagonal[k];
        return b;
      };
      std::vector<double> step = back(rest);
      if (!_reservoir)
      {
        // The numbers of ions are fixed, so all points know of each other. A shift of the whole potential changes nothing, so it is held.
        std::vector<std::vector<double>> v = u;
        std::vector<double> sign(kinds, -1);
        std::vector<double> hold = _volume;
        double all = 0;
        for (const double x : hold) all += x;
        for (double& x : hold) x *= std::sqrt(e * _flow[0]) / all;
        v.push_back(hold);
        sign.push_back(1);
        std::vector<std::vector<double>> w;
        for (const auto& one : v) w.push_back(back(one));
        const std::size_t m = v.size();
        std::vector<std::vector<double>> a(m, std::vector<double>(m, 0));
        std::vector<double> b(m, 0);
        for (std::size_t i = 0; i < m; i++)
        {
          for (std::size_t j = 0; j < m; j++) for (std::size_t k = 0; k < n; k++) a[i][j] += v[i][k] * w[j][k];
          a[i][i] += sign[i];
          for (std::size_t k = 0; k < n; k++) b[i] += v[i][k] * step[k];
        }
        const std::vector<double> y = small(a, b);
        for (std::size_t i = 0; i < m; i++) for (std::size_t k = 0; k < n; k++) step[k] -= y[i] * w[i][k];
        const double middle = step[n - 1];
        for (double& s : step) s -= middle;
      }
      double most = 0;
      for (const double s : step) most = std::max(most, std::fabs(s));
      double part = std::min(1.0, 3 / most);
      std::vector<double> next(n);
      for (int tries = 0; tries < 30; tries++, part *= 0.5)
      {
        for (std::size_t k = 0; k < n; k++) next[k] = _psi[k] + part * step[k];
        const double g = function(next);
        if (std::isfinite(g) && g <= f + 1e-10 * (1 + std::fabs(f))) { f = g;  break; }
      }
      _psi = next;
      if (most < 1e-12) break;
    }
    if (!(_error < 1e-6)) throw std::runtime_error("The equation of Poisson and Boltzmann could not be solved here.");
    _c = concentrations(_psi);
  }

  void Radial::each_alone()
  {
    const double l = _bjerrum;
    for (std::size_t k = 0; k < _x.size(); k++)
    {
      const double x = _x[k];
      _psi[k] = _shape == 0 ? -2 * PI * l * (_ends[0] * (x - _x.front()) + _ends[1] * (_x.back() - x)) : _shape == 1 ? -2 * l * _ends[0] * std::log(x / _x.back()) : l * _ends[0] * (1 / x - 1 / _x.back());
    }
    // Only differences count. The smallest energy is 0, so that no number gets too large.
    const double sign = _ions.front().valence > 0 ? 1 : -1;
    double least = 1e300;
    for (const double p : _psi) least = std::min(least, sign * p);
    for (double& p : _psi) p -= sign * least;
    _reservoir = false;
    _c = concentrations(_psi);
  }

  std::vector<double> Radial::density() const
  {
    std::vector<double> out;
    for (std::size_t i = 0; i < _ions.size(); i++) for (const double p : _psi) out.push_back(_c[i] * std::exp(-_ions[i].valence * p));
    return out;
  }

  std::vector<double> Radial::inside() const
  {
    std::vector<double> out;
    const std::vector<double> rho = density();
    const std::size_t n = _x.size();
    for (std::size_t i = 0; i < _ions.size(); i++)
    {
      double sum = 0;
      out.push_back(0);
      for (std::size_t k = 0; k + 1 < n; k++)
      {
        // Simpson, with the geometric mean in the middle: between two points a density is close to an exponential.
        const double a = rho[i * n + k], b = rho[i * n + k + 1], middle = std::sqrt(a * b), h = _x[k + 1] - _x[k];
        sum += h / 6 * (area(_x[k]) * a + 4 * area(0.5 * (_x[k] + _x[k + 1])) * middle + area(_x[k + 1]) * b);
        out.push_back(sum);
      }
    }
    return out;
  }

  double Radial::pressure() const
  {
    const std::size_t n = _x.size();
    const auto ions = [&](std::size_t k) { double p = 0;  for (std::size_t i = 0; i < _ions.size(); i++) p += _c[i] * std::exp(-_ions[i].valence * _psi[k]);  return p; };
    const double sigma = _ends[1] / area(_x.back());
    double p = ions(n - 1) - 2 * PI * _bjerrum * sigma * sigma, least = std::fabs(4 * PI * _bjerrum * sigma);
    if (_shape > 0) return p;
    // Between planes the sum of both parts is the same everywhere, so take it where the field is weakest. There it is most exact.
    for (std::size_t k = 1; k + 1 < n; k++)
    {
      const double field = (_psi[k + 1] - _psi[k - 1]) / (_x[k + 1] - _x[k - 1]);
      if (std::fabs(field) >= least) continue;
      least = std::fabs(field);
      p = ions(k) - field * field / (8 * PI * _bjerrum);
    }
    return p;
  }
}
