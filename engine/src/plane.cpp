/* This file is part of WebCharge. */

#include "plane.hpp"

#include <algorithm>
#include <cmath>
#include <stdexcept>

#include "coulomb.hpp"

namespace webcharge
{
  namespace
  {
    constexpr int POLES = 20;

    /** Distance of a point from the line of a stroke */
    double distance(const Stroke& s, double x, double y)
    {
      double least = 1e300;
      const std::size_t n = s.points.size() / 2;
      if (n == 1) return std::hypot(x - s.points[0], y - s.points[1]);
      for (std::size_t i = 0; i + 1 < n; i++)
      {
        const double ax = s.points[2 * i], ay = s.points[2 * i + 1], dx = s.points[2 * i + 2] - ax, dy = s.points[2 * i + 3] - ay, l2 = dx * dx + dy * dy;
        const double t = l2 > 0 ? std::clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0.0, 1.0) : 0;
        least = std::min(least, std::hypot(x - ax - t * dx, y - ay - t * dy));
      }
      return least;
    }
    double sum_of(const std::vector<double>& a, const std::vector<double>& b)
    {
      double s = 0;
      for (std::size_t i = 0; i < a.size(); i++) s += a[i] * b[i];
      return s;
    }
  }

  Plane::Plane(int n, double side, double bjerrum, bool round, double cell) : _n(n), _side(side), _h(side / n), _l(bjerrum), _round(round), _cell(cell)
  {
    if (n < 16 || n > 512 || n % 2 || !(side > 0) || !(bjerrum > 0) || !(cell > 0) || (round ? 2 * cell : cell) > side) throw std::invalid_argument("This is not a grid for the plane.");
    const std::size_t all = static_cast<std::size_t>(n) * n;
    _psi.assign(all, 0);
    _all.assign(all, 0);
    _hold.assign(all, 0);
    _rim.assign(4 * n, 0);
    for (int m = n;; m /= 2)
    {
      const std::size_t size = static_cast<std::size_t>(m) * m;
      _levels.push_back({m, std::vector<double>(size), std::vector<double>(size), std::vector<double>(size), std::vector<double>(size)});
      if (m % 2 || m <= 4) break;
    }
    make_open();
  }

  /** The part of each square that is in the cell and not in a shape */
  void Plane::make_open()
  {
    const int n = _n;
    _open.assign(_psi.size(), 0);
    for (int j = 0; j < n; j++)
      for (int i = 0; i < n; i++)
      {
        const double x = (i + 0.5) * _h - 0.5 * _side, y = (j + 0.5) * _h - 0.5 * _side;
        double m = 1;
        if (!_reservoir) m = _round ? std::clamp(0.5 + (_cell - std::hypot(x, y)) / _h, 0.0, 1.0) : std::clamp(0.5 + (0.5 * _cell - std::max(std::fabs(x), std::fabs(y))) / _h, 0.0, 1.0);
        for (const auto& c : _cover) m = std::min(m, 1 - c[j * n + i]);
        _open[j * n + i] = m;
      }
  }

  void Plane::shapes(std::vector<Stroke> strokes, bool held)
  {
    const int n = _n;
    const std::size_t all = _psi.size();
    for (const Stroke& s : strokes) if (s.points.size() < 2 || s.points.size() % 2 || !(s.radius > 0) || !std::isfinite(s.value)) throw std::invalid_argument("This is not a shape.");
    _strokes = std::move(strokes);
    _held = held;
    _cover.clear();
    _fixed.clear();
    _edge.clear();
    _all.assign(all, 0);
    _hold.assign(all, 0);
    for (const Stroke& s : _strokes)
    {
      std::vector<double> cover(all), fixed(all, 0);
      const bool disc = s.points.size() == 2;
      for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
        cover[j * n + i] = std::clamp(0.5 + (s.radius - distance(s, (i + 0.5) * _h - 0.5 * _side, (j + 0.5) * _h - 0.5 * _side)) / _h, 0.0, 1.0);
      double edge = 0, sum = 0;
      for (int j = 1; j + 1 < n; j++) for (int i = 1; i + 1 < n; i++)
      {
        const int k = j * n + i;
        const double gx = cover[k + 1] - cover[k - 1], gy = cover[k + n] - cover[k - n], g = 0.5 * std::hypot(gx, gy);
        edge += g * _h;
        // The field outside a disc is the same for any round distribution of the charge in it, so take a smooth one.
        const double r = disc ? std::hypot((i + 0.5) * _h - 0.5 * _side - s.points[0], (j + 0.5) * _h - 0.5 * _side - s.points[1]) / (0.9 * s.radius) : 0;
        fixed[k] = disc ? std::pow(std::max(0.0, 1 - r * r), 2) : g;
        sum += fixed[k];
      }
      if (disc) edge = 2 * PI * s.radius;
      for (double& f : fixed) f *= held || sum == 0 ? 0 : s.value * edge / sum;
      if (held) for (std::size_t k = 0; k < all; k++) if (cover[k] > 0.5) { _hold[k] = 1;  _psi[k] = s.value; }
      for (std::size_t k = 0; k < all; k++) _all[k] += fixed[k];
      _cover.push_back(std::move(cover));
      _fixed.push_back(std::move(fixed));
      _edge.push_back(edge);
    }
    make_open();
  }

  void Plane::ions(std::vector<Cloud> ions, bool reservoir)
  {
    double sum = 0;
    for (const Cloud& i : ions) { if (!(i.amount >= 0) || i.valence == 0) throw std::invalid_argument("Ions need a charge and an amount.");  sum += i.valence * i.amount; }
    if (_held && !reservoir) throw std::invalid_argument("Shapes with a given potential need a reservoir of salt.");
    if (reservoir && std::fabs(sum) > 1e-9) throw std::invalid_argument("The salt in the reservoir has to be neutral.");
    _ions = std::move(ions);
    _reservoir = reservoir;
    make_open();
  }

  std::vector<double> Plane::concentrations(const std::vector<double>& psi) const
  {
    std::vector<double> c;
    for (const Cloud& i : _ions)
    {
      if (_reservoir) { c.push_back(i.amount);  continue; }
      double sum = 0;
      for (std::size_t k = 0; k < psi.size(); k++) if (_open[k] > 0) sum += _open[k] * std::exp(-i.valence * psi[k]);
      c.push_back(sum > 0 ? i.amount / (sum * _h * _h) : 0);
    }
    return c;
  }

  std::vector<double> Plane::charges(const std::vector<double>& psi) const
  {
    std::vector<double> q(psi.size(), 0);
    const std::vector<double> c = concentrations(psi);
    for (std::size_t i = 0; i < _ions.size(); i++)
      for (std::size_t k = 0; k < psi.size(); k++) if (_open[k] > 0) q[k] += _ions[i].valence * c[i] * _h * _h * _open[k] * std::exp(-_ions[i].valence * psi[k]);
    return q;
  }

  /** From the multipoles around the middle. The squares just outside: below, above, left, right. */
  std::vector<double> Plane::rim(const std::vector<double>& charge) const
  {
    const int n = _n;
    std::vector<double> out(4 * n, 0);
    if (_reservoir) return out;
    double a[POLES + 1] = {}, b[POLES + 1] = {};
    const double unit = 0.5 * _side;
    for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
    {
      const double q = charge[j * n + i];
      if (q == 0) continue;
      const double x = ((i + 0.5) * _h) / unit - 1, y = ((j + 0.5) * _h) / unit - 1;
      double c = 1, s = 0;
      for (int l = 0; l <= POLES; l++) { a[l] += q * c;  b[l] += q * s;  const double next = c * x - s * y;  s = c * y + s * x;  c = next; }
    }
    for (int side = 0; side < 4; side++) for (int i = 0; i < n; i++)
    {
      const double along = ((i + 0.5) * _h) / unit - 1, off = (side % 2 ? 1 : -1) * (1 + 0.5 * _h / unit), x = side < 2 ? along : off, y = side < 2 ? off : along;
      const double r2 = x * x + y * y, u = x / r2, v = y / r2;
      double c = 1, s = 0, sum = -a[0] * std::log(r2) - 2 * a[0] * std::log(unit);
      for (int l = 1; l <= POLES; l++) { const double next = c * u - s * v;  s = c * v + s * u;  c = next;  sum += 2 * (a[l] * c + b[l] * s) / l; }
      out[side * n + i] = sum;
    }
    return out;
  }

  double Plane::function(const std::vector<double>& psi, const std::vector<double>& rim) const
  {
    const int n = _n;
    double f = 0;
    for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
    {
      const int k = j * n + i;
      const double p = psi[k], right = i + 1 < n ? psi[k + 1] : rim[3 * n + j], up = j + 1 < n ? psi[k + n] : rim[n + i];
      f += (right - p) * (right - p) + (up - p) * (up - p);
      if (i == 0) f += (p - rim[2 * n + j]) * (p - rim[2 * n + j]);
      if (j == 0) f += (p - rim[i]) * (p - rim[i]);
    }
    f *= 0.5 / (4 * PI * _l);
    f -= sum_of(_all, psi);
    for (const Cloud& i : _ions)
    {
      if (i.amount == 0) continue;
      double sum = 0;
      for (std::size_t k = 0; k < psi.size(); k++) if (_open[k] > 0) sum += _open[k] * std::exp(-i.valence * psi[k]);
      f += _reservoir ? i.amount * _h * _h * sum : i.amount * std::log(sum);
    }
    return f;
  }

  /** One multigrid cycle for 4 x - neighbours + d x = b, from x = 0 */
  void Plane::cycle(std::size_t level) const
  {
    Level& a = _levels[level];
    const int n = a.n;
    double *x = a.x.data(), *b = a.b.data(), *d = a.d.data(), *r = a.r.data();
    std::fill(a.x.begin(), a.x.end(), 0.0);
    const auto smooth = [&](int colour)
    {
      for (int j = 0; j < n; j++)
        for (int i = (j + colour) % 2; i < n; i += 2)
        {
          const int k = j * n + i;
          x[k] = (b[k] + (i ? x[k - 1] : 0) + (i + 1 < n ? x[k + 1] : 0) + (j ? x[k - n] : 0) + (j + 1 < n ? x[k + n] : 0)) / (4 + d[k]);
        }
    };
    if (level + 1 == _levels.size())
    {
      for (int s = 0; s < 12; s++) { smooth(0);  smooth(1); }
      for (int s = 0; s < 12; s++) { smooth(1);  smooth(0); }
      return;
    }
    for (int s = 0; s < 2; s++) { smooth(0);  smooth(1); }
    Level& c = _levels[level + 1];
    const int m = c.n;
    for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
    {
      const int k = j * n + i;
      r[k] = b[k] - (4 + d[k]) * x[k] + (i ? x[k - 1] : 0) + (i + 1 < n ? x[k + 1] : 0) + (j ? x[k - n] : 0) + (j + 1 < n ? x[k + n] : 0);
    }
    // To the coarser grid, and back with the same weights: 9, 3, 3 and 1 of 16
    std::fill(c.b.begin(), c.b.end(), 0.0);
    const auto four = [&](int j, int i, auto f)
    {
      const int J = j / 2, I = i / 2, J2 = J + (j % 2 ? 1 : -1), I2 = I + (i % 2 ? 1 : -1);
      f(J * m + I, 0.5625);
      if (I2 >= 0 && I2 < m) f(J * m + I2, 0.1875);
      if (J2 >= 0 && J2 < m) f(J2 * m + I, 0.1875);
      if (I2 >= 0 && I2 < m && J2 >= 0 && J2 < m) f(J2 * m + I2, 0.0625);
    };
    for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) four(j, i, [&](int k, double w) { c.b[k] += w * r[j * n + i]; });
    cycle(level + 1);
    for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { double add = 0;  four(j, i, [&](int k, double w) { add += w * c.x[k]; });  x[j * n + i] += add; }
    for (int s = 0; s < 2; s++) { smooth(1);  smooth(0); }
  }

  std::vector<double> Plane::linear(const std::vector<double>& d, const std::vector<std::vector<double>>& u, const std::vector<double>& b, double tolerance) const
  {
    const int n = _n;
    const std::size_t all = b.size();
    _levels[0].d = d;
    for (std::size_t l = 1; l < _levels.size(); l++)
    {
      const Level& fine = _levels[l - 1];
      Level& c = _levels[l];
      for (int j = 0; j < c.n; j++) for (int i = 0; i < c.n; i++)
      {
        const int k = 2 * j * fine.n + 2 * i;
        c.d[j * c.n + i] = std::min(1e8, fine.d[k] + fine.d[k + 1] + fine.d[k + fine.n] + fine.d[k + fine.n + 1]);
      }
    }
    std::vector<double> x(all, 0), r = b, p, q(all), z(all);
    const double goal = tolerance * std::sqrt(sum_of(b, b));
    double old = 0;
    for (int step = 0; step < 200; step++)
    {
      if (std::sqrt(sum_of(r, r)) <= goal) break;
      _levels[0].b = r;
      cycle(0);
      z = _levels[0].x;
      const double now = sum_of(r, z);
      if (step == 0) p = z;
      else for (std::size_t k = 0; k < all; k++) p[k] = z[k] + now / old * p[k];
      old = now;
      for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
      {
        const int k = j * n + i;
        q[k] = (4 + d[k]) * p[k] - (i ? p[k - 1] : 0) - (i + 1 < n ? p[k + 1] : 0) - (j ? p[k - n] : 0) - (j + 1 < n ? p[k + n] : 0);
      }
      for (const auto& one : u) { const double f = sum_of(one, p);  for (std::size_t k = 0; k < all; k++) q[k] -= f * one[k]; }
      const double part = now / sum_of(p, q);
      for (std::size_t k = 0; k < all; k++) { x[k] += part * p[k];  r[k] -= part * q[k]; }
    }
    return x;
  }

  void Plane::solve()
  {
    if (_ions.empty()) throw std::invalid_argument("There are no ions.");
    const int n = _n;
    const std::size_t all = _psi.size();
    const double g = 4 * PI * _l;
    double scale = 1e-6, net = 0;
    for (const double q : _all) { scale += std::fabs(q);  net += q; }
    for (const Cloud& i : _ions) if (!_reservoir) { scale += std::fabs(i.valence * i.amount);  net += i.valence * i.amount; }
    if (!_reservoir && std::fabs(net) > 1e-6 * scale) throw std::invalid_argument("The charges in the cell do not add up to 0.");
    if (_held) for (std::size_t k = 0; k < all; k++) if (_hold[k]) scale += 0.01 * std::fabs(_psi[k]);

    // Start from the last solution. After the shapes have moved it can be a bad start, so then begin again from nothing.
    for (int again = 0; again < 2; again++)
    {
      if (again) for (std::size_t k = 0; k < all; k++) if (!_hold[k]) _psi[k] = 0;
      double last = 1e300, share = 0.6;
      std::vector<double> before;
      for (_steps = 0; _steps < (again ? 100 : 30); _steps++)
      {
        const std::vector<double> c = concentrations(_psi);
        std::vector<double> rest(all, 0), d(all, 0), total = _all;
        std::vector<std::vector<double>> u;
        for (std::size_t i = 0; i < _ions.size(); i++)
        {
          const double z = _ions[i].valence;
          if (_ions[i].amount == 0) continue;
          std::vector<double> v(all, 0);
          for (std::size_t k = 0; k < all; k++)
          {
            if (_open[k] <= 0) continue;
            const double m = c[i] * _h * _h * _open[k] * std::exp(-z * _psi[k]);
            total[k] += z * m;
            d[k] += g * z * z * m;
            v[k] = z * m * std::sqrt(g / _ions[i].amount);
          }
          if (!_reservoir) u.push_back(std::move(v));
        }
        std::vector<double> edge = rim(total);
        for (double& v : edge) v *= _l;
        double sum = 0;
        for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
        {
          const int k = j * n + i;
          if (_hold[k]) { d[k] = 1e8;  continue; }
          rest[k] = g * total[k] - 4 * _psi[k] + (i ? _psi[k - 1] : edge[2 * n + j]) + (i + 1 < n ? _psi[k + 1] : edge[3 * n + j]) + (j ? _psi[k - n] : edge[i]) + (j + 1 < n ? _psi[k + n] : edge[n + i]);
          sum += std::fabs(rest[k]);
        }
        _error = sum / (g * scale);
        if (_error < 1e-9 || (_error < 1e-6 && _error > 0.5 * last)) break;
        last = _error;
        // The values around the grid depend on the charge inside, and the charge on them. With salt this answer is strong, and taking them as
        // they are makes them swing back and forth. So take a part of the change, found from the last two changes (Aitken).
        if (_steps == 0) _rim = edge;
        else
        {
          std::vector<double> change(edge);
          for (std::size_t k = 0; k < edge.size(); k++) change[k] -= _rim[k];
          if (!before.empty())
          {
            double up = 0, down = 0;
            for (std::size_t k = 0; k < edge.size(); k++) { const double t = change[k] - before[k];  up += before[k] * t;  down += t * t; }
            if (down > 0) share = std::clamp(-share * up / down, 0.1, 1.5);
          }
          for (std::size_t k = 0; k < edge.size(); k++) _rim[k] += share * change[k];
          before = change;
          for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
          {
            const int k = j * n + i;
            if (_hold[k] || (i > 0 && j > 0 && i + 1 < n && j + 1 < n)) continue;
            if (i == 0) rest[k] += _rim[2 * n + j] - edge[2 * n + j];
            if (i + 1 == n) rest[k] += _rim[3 * n + j] - edge[3 * n + j];
            if (j == 0) rest[k] += _rim[i] - edge[i];
            if (j + 1 == n) rest[k] += _rim[n + i] - edge[n + i];
          }
        }
        if (_held) for (auto& v : u) for (std::size_t k = 0; k < all; k++) if (_hold[k]) v[k] = 0;
        const std::vector<double> step = linear(d, u, rest, _error > 1e-3 ? 1e-2 : 1e-4);
        double most = 0;
        for (const double s : step) most = std::max(most, std::fabs(s));
        double part = std::min(1.0, 3 / std::max(1e-300, most));
        const double f = function(_psi, _rim);
        std::vector<double> next(all);
        for (int tries = 0; tries < 25; tries++, part *= 0.5)
        {
          for (std::size_t k = 0; k < all; k++) next[k] = _psi[k] + (_hold[k] ? 0 : part * step[k]);
          const double now = function(next, _rim);
          if (std::isfinite(now) && now <= f + 1e-9 * (1 + std::fabs(f))) break;
        }
        _psi = next;
      }
      if (_error < 1e-6) break;
    }
    if (!(_error < 1e-4)) throw std::runtime_error("The equation of Poisson and Boltzmann could not be solved for these shapes.");
    _c = concentrations(_psi);
  }

  std::vector<double> Plane::bare() const
  {
    const int n = _n;
    const std::vector<double> edge = _reservoir ? std::vector<double>(4 * n, 0) : rim(_all);
    std::vector<double> b(_psi.size());
    for (int j = 0; j < n; j++) for (int i = 0; i < n; i++)
    {
      const int k = j * n + i;
      b[k] = 4 * PI * _all[k] + (i ? 0 : edge[2 * n + j]) + (i + 1 < n ? 0 : edge[3 * n + j]) + (j ? 0 : edge[i]) + (j + 1 < n ? 0 : edge[n + i]);
    }
    return linear(std::vector<double>(_psi.size(), 0), {}, b, 1e-9);
  }

  void Plane::alone()
  {
    if (_held || _reservoir) throw std::invalid_argument("Ions that are alone need given charges and a closed cell.");
    _psi = bare();
    for (double& p : _psi) p *= _l;
    const double sign = _ions.front().valence > 0 ? 1 : -1;
    double least = 1e300;
    for (std::size_t k = 0; k < _psi.size(); k++) if (_open[k] > 0) least = std::min(least, sign * _psi[k]);
    for (double& p : _psi) p -= sign * least;
    _c = concentrations(_psi);
    _error = 0;
  }

  std::vector<double> Plane::density(int kind) const
  {
    std::vector<double> out(_psi.size(), 0);
    if (kind < 0 || kind >= static_cast<int>(_ions.size()) || _c.size() != _ions.size()) throw std::invalid_argument("There is no such kind of ion.");
    for (std::size_t k = 0; k < out.size(); k++) if (_open[k] > 0) out[k] = _open[k] * _c[kind] * std::exp(-_ions[kind].valence * _psi[k]);
    return out;
  }

  std::vector<int> Plane::owner() const
  {
    std::vector<int> out(_psi.size(), 0);
    for (std::size_t s = 0; s < _cover.size(); s++) for (std::size_t k = 0; k < out.size(); k++) if (_cover[s][k] > 0.5) out[k] = static_cast<int>(s) + 1;
    return out;
  }

  std::vector<double> Plane::away() const
  {
    std::vector<double> out(_psi.size(), 1e9);
    for (const Stroke& s : _strokes) for (int j = 0; j < _n; j++) for (int i = 0; i < _n; i++)
      out[j * _n + i] = std::min(out[j * _n + i], distance(s, (i + 0.5) * _h - 0.5 * _side, (j + 0.5) * _h - 0.5 * _side) - s.radius);
    return out;
  }

  double Plane::room() const
  {
    double sum = 0;
    for (const double m : _open) sum += m;
    return sum * _h * _h;
  }

  /** The given charge, or for a given potential what the field around it says (Gauss) */
  double Plane::charge(int s) const
  {
    const int n = _n;
    double sum = 0;
    if (!_held) { for (const double q : _fixed[s]) sum += q;  return sum; }
    const std::vector<double> ions = charges(_psi);
    for (int j = 1; j + 1 < n; j++) for (int i = 1; i + 1 < n; i++)
    {
      const int k = j * n + i;
      if (_cover[s][k] > 0.5) sum += (4 * _psi[k] - _psi[k - 1] - _psi[k + 1] - _psi[k - n] - _psi[k + n]) / (4 * PI * _l) - ions[k];
    }
    return sum;
  }

  std::array<double, 2> Plane::force(int s, bool direct) const
  {
    const int n = _n;
    double fx = 0, fy = 0;
    // Through a closed line in the solvent, about two squares away from the shape: pressure of the ions and stress of the field
    std::vector<char> in(_psi.size(), 0);
    bool free = !direct;
    for (int j = 3; free && j + 3 < n; j++) for (int i = 3; i + 3 < n; i++)
      for (int b = -2; b <= 2 && !in[j * n + i]; b++) for (int a = -2; a <= 2; a++) if (a * a + b * b < 6 && _cover[s][(j + b) * n + i + a] > 0.5) { in[j * n + i] = 1;  break; }
    for (int j = 3; free && j + 3 < n; j++) for (int i = 3; i + 3 < n; i++)
    {
      const int k = j * n + i;
      for (const int o : {k - 1, k + 1, k - n, k + n}) if (in[k] && !in[o] && (_open[k] < 1 || _open[o] < 1)) free = false;
    }
    if (free || _held)
    {
      const double e = 1 / (8 * PI * _l);
      const auto ions = [&](double p) { double sum = 0;  for (std::size_t i = 0; i < _ions.size(); i++) sum += _c[i] * std::exp(-_ions[i].valence * p);  return sum; };
      for (int j = 2; j + 2 < n; j++) for (int i = 2; i + 2 < n; i++)
      {
        const int k = j * n + i;
        for (const auto& [step, side] : {std::pair<int, int>{1, n}, std::pair<int, int>{n, 1}})
        {
          const int o = k + step;
          if (in[k] == in[o]) continue;
          const double sign = in[k] ? 1 : -1, normal = (_psi[o] - _psi[k]) / _h, along = 0.25 * (_psi[k + side] - _psi[k - side] + _psi[o + side] - _psi[o - side]) / _h;
          const double push = -ions(0.5 * (_psi[k] + _psi[o])) + e * (normal * normal - along * along), shear = 2 * e * normal * along;
          (step == 1 ? fx : fy) += sign * _h * push;
          (step == 1 ? fy : fx) += sign * _h * shear;
        }
      }
      return {fx, fy};
    }
    for (int j = 1; j + 1 < n; j++) for (int i = 1; i + 1 < n; i++)
    {
      const int k = j * n + i;
      const double q = _fixed[s][k], gx = _cover[s][k + 1] - _cover[s][k - 1], gy = _cover[s][k + n] - _cover[s][k - n];
      fx -= q * (_psi[k + 1] - _psi[k - 1]) / (2 * _h);
      fy -= q * (_psi[k + n] - _psi[k - n]) / (2 * _h);
      if (gx == 0 && gy == 0) continue;
      // Ions push against the edge
      double sum = 0;
      for (std::size_t i2 = 0; i2 < _ions.size(); i2++) sum += _c[i2] * std::exp(-_ions[i2].valence * _psi[k]);
      fx += sum * 0.5 * gx * _h;
      fy += sum * 0.5 * gy * _h;
    }
    return {fx, fy};
  }

  double Plane::across() const
  {
    const int n = _n;
    const double e = 1 / (8 * PI * _l);
    const auto ions = [&](double p) { double sum = 0;  for (std::size_t i = 0; i < _ions.size(); i++) sum += _c[i] * std::exp(-_ions[i].valence * p);  return sum; };
    double force = 0;
    for (int j = 1; j + 1 < n; j++)
    {
      const int k = j * n + n / 2, o = k - 1;
      const double normal = (_psi[k] - _psi[o]) / _h, along = 0.25 * (_psi[k + n] - _psi[k - n] + _psi[o + n] - _psi[o - n]) / _h, open = 0.5 * (_open[k] + _open[o]);
      force += _h * (open * ions(0.5 * (_psi[k] + _psi[o])) + e * (along * along - normal * normal));
    }
    // What the ions of the right half do to the wall of the cell is not a force on the rod.
    for (int j = 0; j < n; j++) for (int i = n / 2; i < n; i++)
    {
      const double x = (i + 0.5) * _h - 0.5 * _side, y = (j + 0.5) * _h - 0.5 * _side, r = std::hypot(x, y);
      if (std::fabs(r - _cell) < _h) force -= ions(_psi[j * n + i]) * x / r * _h * std::max(0.0, 1 - std::fabs(r - _cell) / _h);
    }
    return force;
  }
}
