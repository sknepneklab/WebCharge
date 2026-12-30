/* This file is part of WebCharge. */

#include "ions.hpp"

#include <algorithm>
#include <cmath>
#include <numeric>
#include <stdexcept>

namespace webcharge
{
  namespace
  {
    constexpr int BINS = 90;
    constexpr double REACH = 0.7;                                  // nm: an ion that is closer than this to a bead or a rod moves with it

    Space space_of(Shape shape)
    {
      switch (shape)
      {
        case Shape::wall: case Shape::plates: return Space::sheet;
        case Shape::rod: case Shape::rods: case Shape::drawn: return Space::line;
        case Shape::salt: return Space::cube;
        default: return Space::open;
      }
    }
    bool is_plane(Shape s) { return s == Shape::wall || s == Shape::plates; }
    bool is_round(Shape s) { return s == Shape::rod || s == Shape::rods; }

    const Setup& checked(const Setup& s)
    {
      const auto need = [](bool good, const char* what) { if (!good) throw std::invalid_argument(what); };
      const Space space = space_of(s.shape);
      need(s.bjerrum > 0 && s.bjerrum < 1e4, "The Bjerrum length has to be larger than 0.");
      need(s.size >= 0 && s.kappa >= 0, "The size of the ions cannot be negative.");
      need(space == Space::open || s.length > 0, "The box needs a length.");
      need(s.shape == Shape::salt || s.shape == Shape::drawn || s.cell > 0, "The cell needs a size.");
      if (s.shape == Shape::rod || s.shape == Shape::sphere) need(s.radius > 0 && s.cell > s.radius, "The cell has to be larger than what is in it.");
      if (s.shape == Shape::rods) need(s.radius > 0 && s.gap >= 2 * s.radius && s.cell > s.radius + 0.5 * s.gap, "The two rods do not fit into the cell.");
      if (s.shape == Shape::chain) need(s.beads >= 3 && s.bond > 0 && s.spring > 0, "A chain needs three beads or more, and springs.");
      if (s.shape == Shape::drawn) need(s.grid > 1 && s.side > 0 && static_cast<int>(s.potential.size()) == s.grid * s.grid && s.open.size() == s.potential.size(), "The drawn shapes are not complete.");
      bool plus = false, minus = false;
      int n = 0;
      for (const Species& i : s.ions) { need(i.count >= 0 && i.valence != 0, "Ions need a charge.");  if (i.count) (i.valence > 0 ? plus : minus) = true;  n += i.count; }
      if (s.shape == Shape::chain && n) (s.charge > 0 ? plus : minus) = true;
      need(!(plus && minus) || s.size > 0 || s.alone, "Point charges of opposite signs would fall into each other. Ions need a size here.");
      need(n + s.beads > 0 && n + s.beads <= 4000, "The number of ions has to be between 1 and 4000.");
      return s;
    }
  }

  // ------------------------------------------------------------------------------------------------------------- mean values

  void Average::add(double x)
  {
    _n++;
    _all += x;
    _sum += x;
    if (++_in < _length) return;
    _blocks.push_back(_sum / _length);
    _sum = 0;
    _in = 0;
    if (_blocks.size() < 64) return;
    for (std::size_t i = 0; i < 32; i++) _blocks[i] = 0.5 * (_blocks[2 * i] + _blocks[2 * i + 1]);
    _blocks.resize(32);
    _length *= 2;
  }

  double Average::mean() const { return _n ? _all / _n : std::nan(""); }

  double Average::error() const
  {
    const std::size_t n = _blocks.size();
    if (n < 8) return std::nan("");
    // Neighbouring blocks can depend on each other. Join them until there are about ten, and take the largest error on the way.
    std::vector<double> b = _blocks;
    double most = 0;
    while (b.size() >= 8)
    {
      const double mean = std::accumulate(b.begin(), b.end(), 0.0) / b.size();
      double sum = 0;
      for (const double x : b) sum += (x - mean) * (x - mean);
      most = std::max(most, std::sqrt(sum / (b.size() * (b.size() - 1.0))));
      const std::size_t half = b.size() / 2;
      for (std::size_t i = 0; i < half; i++) b[i] = 0.5 * (b[2 * i] + b[2 * i + 1]);
      b.resize(half);
    }
    return most;
  }

  // ------------------------------------------------------------------------------------------------------------------- start

  Ions::Ions(const Setup& setup) : _s(checked(setup)), _pairs(space_of(setup.shape), setup.length, setup.alone ? 0 : setup.size, setup.kappa), _random(setup.seed)
  {
    if (_s.shape == Shape::chain) _beads = _s.beads;
    int kind = 0, plus = 0, minus = 0;
    _q.assign(_beads, static_cast<float>(_s.charge));
    _kind.assign(_beads, -1);
    for (const Species& i : _s.ions)
    {
      _q.insert(_q.end(), i.count, static_cast<float>(i.valence));
      _kind.insert(_kind.end(), i.count, kind++);
      if (i.count) (i.valence > 0 ? plus : minus)++;
    }
    _both = plus && minus && !_s.alone;
    _mixed = (plus > 1 || minus > 1) && !_s.alone;
    _x.assign(_q.size(), 0);
    _y = _z = _x;
    _step.assign(2 * (kind + 1), 0.3);
    for (int k = 0; k < kind; k++) if (_s.charge != 0 && _s.shape != Shape::chain && _s.shape != Shape::drawn) _step[2 * k] = width(std::abs(_s.ions[k].valence));
    _step[2 * kind] = _step[2 * kind + 1] = 0.1 * _s.bond;
    _tries.assign(_step.size(), 0);
    _hits = _tries;
    fill();
    make_edges();
    _energy = total();
    settle(300);
  }

  double Ions::width(double q) const
  {
    double sigma = std::fabs(_s.charge), most = _s.cell;
    if (is_round(_s.shape)) sigma /= 2 * PI * _s.radius;
    if (_s.shape == Shape::sphere) sigma /= 4 * PI * _s.radius * _s.radius;
    if (_s.shape == Shape::rod || _s.shape == Shape::sphere) most -= _s.radius;
    return sigma > 0 ? std::min(0.5 * most, 1 / (2 * PI * _s.bjerrum * sigma * q)) : 0.5 * most;
  }

  void Ions::fill()
  {
    const int n = size(), middle = _beads / 2;
    // The chain starts nearly straight.
    for (int side : {1, -1})
    {
      double dir[3] = {0, 0, static_cast<double>(side)};
      for (int i = middle + side; i >= 0 && i < _beads; i += side)
        for (int tries = 0;; tries++)
        {
          double d[3], l = 0;
          for (int k = 0; k < 3; k++) { d[k] = dir[k] + even(-0.35, 0.35);  l += d[k] * d[k]; }
          l = std::sqrt(l);
          _x[i] = static_cast<float>(_x[i - side] + _s.bond * 1.02 * d[0] / l);
          _y[i] = static_cast<float>(_y[i - side] + _s.bond * 1.02 * d[1] / l);
          _z[i] = static_cast<float>(_z[i - side] + _s.bond * 1.02 * d[2] / l);
          bool hit = !inside(_x[i], _y[i], _z[i]);
          for (int j = 0; j < _beads; j++)
            if ((side > 0 ? j < i && j >= middle : j > i) && std::hypot(_x[i] - _x[j], _y[i] - _y[j], _z[i] - _z[j]) < _s.size) hit = true;
          if (!hit) { for (int k = 0; k < 3; k++) dir[k] = 0.8 * d[k] / l;  dir[2] += 0.2 * side;  break; }
          if (tries > 1000) throw std::invalid_argument("The chain does not fit into the cell.");
        }
    }
    for (int i = _beads; i < n; i++)
      for (int tries = 0;; tries++)
      {
        if (tries > 20000) throw std::invalid_argument("There is no room for so many ions. Take fewer of them, or smaller ones.");
        float p[3];
        const double r = _s.shape == Shape::rod || is_round(_s.shape) || _s.shape == Shape::sphere || _s.shape == Shape::chain ? _s.cell : 0.5 * (_s.shape == Shape::drawn ? _s.side : _s.length);
        p[0] = static_cast<float>(even(-r, r));
        p[1] = static_cast<float>(even(-r, r));
        p[2] = static_cast<float>(is_plane(_s.shape) ? even(0, _s.cell) : space_of(_s.shape) == Space::open ? even(-r, r) : even(-0.5 * _s.length, 0.5 * _s.length));
        if (!inside(p[0], p[1], p[2])) continue;
        bool hit = false;
        if (!_s.alone && _s.size > 0) _pairs.sum(_x.data(), _y.data(), _z.data(), _q.data(), i, p[0], p[1], p[2], hit);
        if (hit) continue;
        _x[i] = p[0];
        _y[i] = p[1];
        _z[i] = p[2];
        break;
      }
  }

  void Ions::place(const std::vector<double>& places)
  {
    const std::size_t n = _x.size();
    if (places.size() != 3 * n) throw std::invalid_argument("There should be three numbers for each ion.");
    for (const double v : places) if (!std::isfinite(v)) throw std::invalid_argument("A place of an ion is not a number.");
    const auto old = std::make_tuple(_x, _y, _z);
    for (std::size_t i = 0; i < n; i++)
    {
      _x[i] = static_cast<float>(places[3 * i]);
      _y[i] = static_cast<float>(places[3 * i + 1]);
      _z[i] = static_cast<float>(places[3 * i + 2]);
      fold(_x[i], _y[i], _z[i]);
    }
    const double e = total();
    if (!(e < 1e20)) { std::tie(_x, _y, _z) = old;  throw std::invalid_argument("The ions do not fit into this system."); }
    _energy = e;
    forget();
  }

  // --------------------------------------------------------------------------------------------------------------- the space

  bool Ions::inside(float x, float y, float z) const
  {
    const double a = _s.radius, c = _s.cell;
    switch (_s.shape)
    {
      case Shape::wall: case Shape::plates: return z >= 0 && z <= c;
      case Shape::rod: { const double r2 = double(x) * x + double(y) * y;  return r2 >= a * a && r2 <= c * c; }
      case Shape::rods:
      {
        const double h = 0.5 * _s.gap, y2 = double(y) * y;
        return double(x) * x + y2 <= c * c && (x - h) * (x - h) + y2 >= a * a && (x + h) * (x + h) + y2 >= a * a;
      }
      case Shape::sphere: { const double r2 = double(x) * x + double(y) * y + double(z) * z;  return r2 >= a * a && r2 <= c * c; }
      case Shape::chain: return double(x) * x + double(y) * y + double(z) * z <= c * c;
      case Shape::drawn:
      {
        const int n = _s.grid, i = static_cast<int>(std::floor((x / _s.side + 0.5) * n)), j = static_cast<int>(std::floor((y / _s.side + 0.5) * n));
        return i >= 0 && j >= 0 && i < n && j < n && _s.open[j * n + i] > 0.5f;
      }
      default: return true;
    }
  }

  void Ions::fold(float& x, float& y, float& z) const
  {
    const float l = static_cast<float>(_s.length);
    const auto into = [l](float& v) { v -= l * std::rint(v / l); };
    if (_pairs.space() == Space::sheet || _pairs.space() == Space::cube) { into(x);  into(y); }
    if (_pairs.space() == Space::line || _pairs.space() == Space::cube) into(z);
  }

  double Ions::outside(float x, float y, float z) const
  {
    const double l = _s.bjerrum, h = 0.5 * _s.gap;
    switch (_s.shape)
    {
      case Shape::wall: return -2 * PI * l * _s.charge * z;
      case Shape::plates: return -2 * PI * l * _s.charge * _s.cell;                  // the same everywhere between them
      case Shape::rod: return -l * _s.charge * std::log(double(x) * x + double(y) * y);
      case Shape::rods: return -l * _s.charge * (std::log((x - h) * (x - h) + double(y) * y) + std::log((x + h) * (x + h) + double(y) * y));
      case Shape::sphere: return l * _s.charge / std::sqrt(double(x) * x + double(y) * y + double(z) * z);
      case Shape::drawn:
      {
        const int n = _s.grid;
        const float u = std::clamp(static_cast<float>((x / _s.side + 0.5) * n - 0.5), 0.0f, n - 1.001f), v = std::clamp(static_cast<float>((y / _s.side + 0.5) * n - 0.5), 0.0f, n - 1.001f);
        const int i = static_cast<int>(u), j = static_cast<int>(v);
        const float f = u - i, g = v - j, *p = &_s.potential[j * n + i];
        return l * ((1 - g) * ((1 - f) * p[0] + f * p[1]) + g * ((1 - f) * p[n] + f * p[n + 1]));
      }
      default: return 0;
    }
  }

  double Ions::object() const
  {
    if (_s.shape == Shape::plates) return -2 * PI * _s.bjerrum * _s.charge * _s.charge * _s.length * _s.length * _s.cell;
    if (_s.shape == Shape::rods) return -2 * _s.bjerrum * _s.charge * _s.charge * _s.length * std::log(_s.gap);
    return 0;
  }

  double Ions::from_others(int i, float x, float y, float z, bool& hit) const
  {
    if (_s.alone && i >= _beads) return 0;
    const int n = size();
    const float *X = _x.data(), *Y = _y.data(), *Z = _z.data(), *Q = _q.data();
    const double e = _pairs.sum(X, Y, Z, Q, i, x, y, z, hit);
    return hit ? 0 : e + _pairs.sum(X + i + 1, Y + i + 1, Z + i + 1, Q + i + 1, n - i - 1, x, y, z, hit);
  }

  double Ions::bonds(int i, float x, float y, float z) const
  {
    double e = 0;
    for (int j : {i - 1, i + 1})
    {
      if (i >= _beads || j < 0 || j >= _beads) continue;
      const double d = std::hypot(x - _x[j], y - _y[j], z - _z[j]) - _s.bond;
      e += 0.5 * _s.spring * d * d;
    }
    return e;
  }

  double Ions::total() const
  {
    const int n = size();
    double pairs = 0, rest = object();
    bool hit = false;
    for (int i = 0; i < n; i++)
    {
      if (!inside(_x[i], _y[i], _z[i])) return 1e30;
      if (!_s.alone) pairs += _q[i] * _pairs.sum(_x.data(), _y.data(), _z.data(), _q.data(), i, _x[i], _y[i], _z[i], hit);
      if (hit) return 1e30;
      rest += _q[i] * outside(_x[i], _y[i], _z[i]) + 0.5 * bonds(i, _x[i], _y[i], _z[i]);
      if (_s.shape == Shape::salt) rest += 0.5 * _s.bjerrum * _q[i] * _q[i] * _pairs.self();
    }
    return rest + _s.bjerrum * pairs;
  }

  double Ions::net_charge() const
  {
    double sum = 0;
    for (const float q : _q) sum += q;
    if (_s.shape == Shape::wall) sum += _s.charge * _s.length * _s.length;
    if (_s.shape == Shape::plates) sum += 2 * _s.charge * _s.length * _s.length;
    if (_s.shape == Shape::rod) sum += _s.charge * _s.length;
    if (_s.shape == Shape::rods) sum += 2 * _s.charge * _s.length;
    if (_s.shape == Shape::sphere) sum += _s.charge;
    return sum;
  }

  // --------------------------------------------------------------------------------------------------------- moves of one ion

  /** Change the distance from the surface, and nothing else. weight: the logarithm of how much more room there is */
  Ions::Place Ions::away(int i, double step)
  {
    const float x = _x[i], y = _y[i], z = _z[i];
    const double d = even(-step, step);
    if (is_plane(_s.shape)) return {x, y, static_cast<float>(z + d), 0, true};
    const float cx = _s.shape == Shape::rods ? static_cast<float>(_random.uniform() < 0.5 ? -0.5 * _s.gap : 0.5 * _s.gap) : 0;
    const bool ball = _s.shape == Shape::sphere;
    const double r = ball ? std::hypot(x, y, z) : std::hypot(x - cx, y), f = (r + d) / r;
    if (!(f > 0)) return {x, y, z, 0, false};
    const float g = static_cast<float>(f);
    return {cx + g * (x - cx), g * y, ball ? g * z : z, (ball ? 2 : 1) * std::log(f), true};
  }

  /** Stay at the same distance from the surface. Without a surface: go anywhere nearby. */
  Ions::Place Ions::along(int i, double step)
  {
    const float x = _x[i], y = _y[i], z = _z[i];
    const float a = static_cast<float>(even(-step, step)), b = static_cast<float>(even(-step, step));
    if (is_plane(_s.shape)) return {x + a, y + b, z, 0, true};
    if (is_round(_s.shape))
    {
      const float cx = _s.shape == Shape::rods ? static_cast<float>(_random.uniform() < 0.5 ? -0.5 * _s.gap : 0.5 * _s.gap) : 0, dx = x - cx, r = std::hypot(dx, y), c = std::cos(a / r), s = std::sin(a / r);
      return {cx + c * dx - s * y, s * dx + c * y, z + b, 0, true};
    }
    if (_s.shape == Shape::sphere)
    {
      // Turn around an axis through the middle
      double u[3], l;
      do { for (double& v : u) v = even(-1, 1);  l = std::sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]); } while (l > 1 || l < 0.05);
      const double r = std::hypot(x, y, z), angle = std::min(PI, 1.5 * step / r) * even(-1, 1), c = std::cos(angle), s = std::sin(angle), k = (u[0] * x + u[1] * y + u[2] * z) / l * (1 - c);
      for (double& v : u) v /= l;
      const double p[3] = {c * x + s * (u[1] * z - u[2] * y) + k * u[0], c * y + s * (u[2] * x - u[0] * z) + k * u[1], c * z + s * (u[0] * y - u[1] * x) + k * u[2]};
      const double f = r / std::hypot(p[0], p[1], p[2]);
      return {static_cast<float>(f * p[0]), static_cast<float>(f * p[1]), static_cast<float>(f * p[2]), 0, true};
    }
    return {x + a, y + b, z + static_cast<float>(even(-step, step)), 0, true};
  }

  /** A jump. At a surface, all distances are tried equally often on a logarithmic scale. */
  Ions::Place Ions::anywhere(int i)
  {
    float x = _x[i], y = _y[i], z = _z[i];
    const bool keep = _random.uniform() < 0.5;                     // where it is along the surface
    const double half = 0.5 * _s.length, a = _s.radius, c = _s.cell;
    if (is_plane(_s.shape))
    {
      const double w = 0.5 * width(std::fabs(_q[i]));
      const bool upper = _random.uniform() < 0.5;
      const double old = upper ? c - z : z, now = w * std::pow((c + w) / w, _random.uniform()) - w;
      if (!keep) { x = static_cast<float>(even(-half, half));  y = static_cast<float>(even(-half, half)); }
      return {x, y, static_cast<float>(upper ? c - now : now), std::log((now + w) / (old + w)), true};
    }
    if (is_round(_s.shape))
    {
      const float cx = _s.shape == Shape::rods ? static_cast<float>(_random.uniform() < 0.5 ? -0.5 * _s.gap : 0.5 * _s.gap) : 0;
      const double r = std::hypot(x - cx, y), far = c + std::fabs(cx), now = a * std::pow(far / a, _random.uniform()), f = now / r;
      double dx = f * (x - cx), dy = f * y;
      if (!keep) { const double angle = even(-PI, PI);  dx = now * std::cos(angle);  dy = now * std::sin(angle);  z = static_cast<float>(even(-half, half)); }
      return {static_cast<float>(cx + dx), static_cast<float>(dy), z, 2 * std::log(f), true};
    }
    if (_s.shape == Shape::sphere)
    {
      const double r = std::hypot(x, y, z), now = a * std::pow(c / a, _random.uniform()), f = now / r;
      double p[3] = {f * x, f * y, f * z};
      if (!keep)
      {
        const double angle = even(-PI, PI), h = even(-1, 1), s = std::sqrt(1 - h * h);
        p[0] = now * s * std::cos(angle);  p[1] = now * s * std::sin(angle);  p[2] = now * h;
      }
      return {static_cast<float>(p[0]), static_cast<float>(p[1]), static_cast<float>(p[2]), 3 * std::log(f), true};
    }
    const double r = _s.shape == Shape::drawn ? 0.5 * _s.side : _s.shape == Shape::chain ? c : half;
    return {static_cast<float>(even(-r, r)), static_cast<float>(even(-r, r)), static_cast<float>(_s.shape == Shape::drawn ? even(-half, half) : even(-r, r)), 0, true};
  }

  void Ions::single(int i)
  {
    const int kind = _kind[i] < 0 ? static_cast<int>(_s.ions.size()) : _kind[i];
    const bool bead = i < _beads, surface = is_plane(_s.shape) || is_round(_s.shape) || _s.shape == Shape::sphere;
    const double u = _random.uniform();
    const bool jump = !bead && u < 0.12;
    const int which = 2 * kind + (surface && u < 0.56 ? 0 : 1);
    if (bead && i == _beads / 2) return;
    Place p = jump ? anywhere(i) : which % 2 == 0 ? away(i, _step[which]) : along(i, _step[which]);
    double& tries = jump ? _tried[1] : _tries[which];
    double& hits = jump ? _taken[1] : _hits[which];
    tries++;
    if (!jump) _tried[0]++;
    fold(p.x, p.y, p.z);
    if (!p.good || !inside(p.x, p.y, p.z)) return;
    bool hit = false;
    const double e = from_others(i, p.x, p.y, p.z, hit);
    if (hit) return;
    double cost = _q[i] * (outside(p.x, p.y, p.z) - outside(_x[i], _y[i], _z[i]) + _s.bjerrum * (e - from_others(i, _x[i], _y[i], _z[i], hit)));
    if (bead) cost += bonds(i, p.x, p.y, p.z) - bonds(i, _x[i], _y[i], _z[i]);
    if (!accept(cost - p.weight)) return;
    _energy += cost;
    _x[i] = p.x;
    _y[i] = p.y;
    _z[i] = p.z;
    hits++;
    if (!jump) _taken[0]++;
  }

  // ------------------------------------------------------------------------------------------------------------ moves of many

  /** Two ions with charges of the same sign and different size change places. */
  void Ions::exchange()
  {
    const int n = size() - _beads, i = _beads + one_of(n), j = _beads + one_of(n);
    if (_q[i] * _q[j] <= 0 || _q[i] == _q[j]) return;
    _tried[2]++;
    bool hit = false;
    const double both = _pairs.pair(_x[i] - _x[j], _y[i] - _y[j], _z[i] - _z[j]);
    const double at_i = from_others(i, _x[i], _y[i], _z[i], hit) - _q[j] * both, at_j = from_others(j, _x[j], _y[j], _z[j], hit) - _q[i] * both;
    const double cost = (_q[j] - _q[i]) * (_s.bjerrum * (at_i - at_j) + outside(_x[i], _y[i], _z[i]) - outside(_x[j], _y[j], _z[j]));
    if (!accept(cost)) return;
    _energy += cost;
    std::swap(_x[i], _x[j]);
    std::swap(_y[i], _y[j]);
    std::swap(_z[i], _z[j]);
    _taken[2]++;
  }

  /** Move a group. cost: of what is not a pair of charges, and not the potential of what is fixed */
  bool Ions::move_group(const std::vector<int>& group, const std::vector<Place>& to, double cost)
  {
    const int n = size();
    std::vector<char> in(n, 0);
    for (const int i : group) in[i] = 1;
    std::vector<float> X, Y, Z, Q;
    for (auto* v : {&X, &Y, &Z, &Q}) v->reserve(n);
    for (int j = 0; j < n; j++) if (!in[j]) { X.push_back(_x[j]);  Y.push_back(_y[j]);  Z.push_back(_z[j]);  Q.push_back(_q[j]); }
    const int m = static_cast<int>(X.size());
    double pairs = 0, fixed = 0;
    for (std::size_t g = 0; g < group.size(); g++) if (!inside(to[g].x, to[g].y, to[g].z)) return false;
    for (std::size_t g = 0; g < group.size(); g++)
    {
      const int i = group[g];
      bool hit = false;
      const double now = _pairs.sum(X.data(), Y.data(), Z.data(), Q.data(), m, to[g].x, to[g].y, to[g].z, hit);
      if (hit) return false;
      pairs += _q[i] * (now - _pairs.sum(X.data(), Y.data(), Z.data(), Q.data(), m, _x[i], _y[i], _z[i], hit));
      fixed += _q[i] * (outside(to[g].x, to[g].y, to[g].z) - outside(_x[i], _y[i], _z[i]));
    }
    cost += fixed + _s.bjerrum * pairs;
    if (!accept(cost)) return false;
    _energy += cost;
    for (std::size_t g = 0; g < group.size(); g++) { const int i = group[g];  _x[i] = to[g].x;  _y[i] = to[g].y;  _z[i] = to[g].z; }
    return true;
  }

  /** An ion goes together with all ions of the other sign that touch it. The move is only allowed if it could go back in the same way. */
  void Ions::cluster()
  {
    const int n = size(), i = _beads + one_of(n - _beads);
    const double reach = 1.4 * _s.size;
    const auto close = [&](float x, float y, float z, int j)
    {
      float dx = x - _x[j], dy = y - _y[j], dz = z - _z[j];
      fold(dx, dy, dz);
      return dx * dx + dy * dy + dz * dz < reach * reach;
    };
    std::vector<int> group{i};
    for (int j = _beads; j < n; j++) if (_q[i] * _q[j] < 0 && close(_x[i], _y[i], _z[i], j)) group.push_back(j);
    if (group.size() < 2) return;
    _tried[2]++;
    const bool jump = _random.uniform() < 0.3;
    const double step = _random.uniform() < 0.5 ? 0.15 : 0.6;
    const Place p = jump ? anywhere(i) : Place{static_cast<float>(_x[i] + even(-step, step)), static_cast<float>(_y[i] + even(-step, step)), static_cast<float>(_z[i] + even(-step, step)), 0, true};
    if (p.weight != 0) return;                                     // jumps with a weight are for single ions
    std::vector<Place> to;
    for (const int j : group)
    {
      to.push_back({p.x + _x[j] - _x[i], p.y + _y[j] - _y[i], p.z + _z[j] - _z[i], 0, true});
      fold(to.back().x, to.back().y, to.back().z);
    }
    for (int j = _beads; j < n; j++)
      if (_q[i] * _q[j] < 0 && std::find(group.begin(), group.end(), j) == group.end() && close(to[0].x, to[0].y, to[0].z, j)) return;
    if (move_group(group, to, 0)) _taken[2]++;
  }

  /** Ions that belong to an arm of the chain: their nearest bead is in it, and it is close. */
  std::vector<char> Ions::dressed(const std::vector<char>& arm) const
  {
    std::vector<char> in(size(), 0);
    for (int j = _beads; j < size(); j++)
    {
      float least = static_cast<float>(REACH * REACH);
      for (int b = 0; b < _beads; b++)
      {
        const float dx = _x[j] - _x[b], dy = _y[j] - _y[b], dz = _z[j] - _z[b], r2 = dx * dx + dy * dy + dz * dz;
        if (r2 < least) { least = r2;  in[j] = arm[b]; }
      }
    }
    return in;
  }

  /** Turn one end of the chain around a bead, or a piece around the line between two beads. Ions close to it turn as well. */
  void Ions::pivot(bool crank)
  {
    const int middle = _beads / 2;
    std::vector<char> arm(_beads, 0);
    double u[3], l;
    int hinge;
    if (crank)
    {
      hinge = one_of(_beads - 2);
      const int end = std::min(_beads - 1, hinge + 2 + one_of(std::max(1, _beads / 4)));
      if (hinge < middle && middle < end) return;
      for (int b = hinge + 1; b < end; b++) arm[b] = 1;
      u[0] = _x[end] - _x[hinge];  u[1] = _y[end] - _y[hinge];  u[2] = _z[end] - _z[hinge];
      l = std::sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]);
    }
    else
    {
      hinge = 1 + one_of(_beads - 2);
      if (hinge >= middle) for (int b = hinge + 1; b < _beads; b++) arm[b] = 1;
      else for (int b = 0; b < hinge; b++) arm[b] = 1;
      do { for (double& v : u) v = even(-1, 1);  l = std::sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]); } while (l > 1 || l < 0.05);
    }
    if (l < 1e-6) return;
    _tried[3]++;
    const double most = _random.uniform() < 0.5 ? PI : _turn, angle = even(-most, most), c = std::cos(angle), s = std::sin(angle);
    for (double& v : u) v /= l;
    const std::vector<char> with = dressed(arm);
    std::vector<int> group;
    std::vector<Place> to;
    for (int i = 0; i < size(); i++)
    {
      if (!(i < _beads ? arm[i] : with[i])) continue;
      const double x = _x[i] - _x[hinge], y = _y[i] - _y[hinge], z = _z[i] - _z[hinge], k = (u[0] * x + u[1] * y + u[2] * z) * (1 - c);
      group.push_back(i);
      to.push_back({static_cast<float>(_x[hinge] + c * x + s * (u[1] * z - u[2] * y) + k * u[0]), static_cast<float>(_y[hinge] + c * y + s * (u[2] * x - u[0] * z) + k * u[1]), static_cast<float>(_z[hinge] + c * z + s * (u[0] * y - u[1] * x) + k * u[2]), 0, true});
    }
    // Would the same ions go back with it? Those that turn, and those that stay.
    const auto old = std::make_tuple(_x, _y, _z);
    for (std::size_t g = 0; g < group.size(); g++) { const int i = group[g];  _x[i] = to[g].x;  _y[i] = to[g].y;  _z[i] = to[g].z; }
    const bool same = size() == _beads || dressed(arm) == with;
    std::tie(_x, _y, _z) = old;
    if (same && move_group(group, to, 0)) _taken[3]++;
  }

  /** Two plates or two rods come closer or go apart by a small step. */
  void Ions::change_distance()
  {
    const double old = distance(), step = _slide * (_s.shape == Shape::plates ? old : 1), now = _s.shape == Shape::plates ? old * std::exp(even(-_slide, _slide)) : old + even(-step, step);
    _tried[3]++;
    if (now < _low || now > _high) return;
    const auto before = std::make_tuple(_x, _y, _z);
    const double e = _energy;
    double weight = 0;
    const auto near_rod = [this](int i) { const double h = 0.5 * _s.gap, r0 = std::hypot(_x[i] + h, _y[i]), r1 = std::hypot(_x[i] - h, _y[i]);  return std::min(r0, r1) > _s.radius + REACH ? 0 : r0 < r1 ? -1 : 1; };
    if (_s.shape == Shape::plates)
    {
      const float f = static_cast<float>(now / old);
      for (float& z : _z) z = std::min(static_cast<float>(now), z * f);
      _s.cell = now;
      weight = (size() + 1) * std::log(now / old);                 // each ion has more room, and the step is even in ln(distance)
    }
    else
    {
      std::vector<int> with(size());
      for (int i = 0; i < size(); i++) with[i] = near_rod(i);
      for (int i = 0; i < size(); i++) _x[i] += static_cast<float>(0.5 * with[i] * (now - old));
      _s.gap = now;
      for (int i = 0; i < size(); i++) if (near_rod(i) != with[i]) weight = -1e30;
    }
    if (weight > -1e20)
    {
      const double fresh = total();
      if (fresh < 1e20 && accept(fresh - e - weight)) { _energy = fresh;  _taken[3]++;  return; }
    }
    std::tie(_x, _y, _z) = before;
    (_s.shape == Shape::plates ? _s.cell : _s.gap) = old;
  }

  // -------------------------------------------------------------------------------------------------------------------- a run

  void Ions::run(int sweeps)
  {
    const int n = size(), ions = n - _beads;
    for (int s = 0; s < sweeps; s++)
    {
      for (int k = 0; k < n; k++) single(one_of(n));
      if (_both && !_s.plain) for (int k = 0; k < ions / 8 + 1; k++) cluster();
      if (_mixed && !_s.plain) for (int k = 0; k < ions / 8 + 1; k++) exchange();
      if (_beads && !_s.plain) for (int k = 0; k < 12; k++) pivot(k % 3 != 0);
      if (_free) for (int k = 0; k < 2; k++) change_distance();
      _sweeps++;
      if (_sweeps % 1000 == 0) _energy = total();                  // rounding errors must not add up
      if (_settling > 0)
      {
        if (_settling % 10 == 0) adapt();
        if (--_settling == 0) forget();
      }
      else measure();
    }
  }

  /** While the system settles, the steps are changed until about two in five are taken. After that they stay. */
  void Ions::adapt()
  {
    const double most = _pairs.space() == Space::open ? _s.cell : 0.5 * _s.length;
    for (std::size_t k = 0; k < _step.size(); k++)
    {
      if (_tries[k] < 20) continue;
      _step[k] = std::clamp(_step[k] * std::clamp(_hits[k] / _tries[k] / 0.4, 0.6, 1.6), 1e-4, most);
      _tries[k] = _hits[k] = 0;
    }
    if (_tried[3] > 20)
    {
      const double f = std::clamp(_taken[3] / _tried[3] / 0.4, 0.7, 1.4);
      _turn = std::clamp(_turn * f, 0.02, PI);
      if (_free) _slide = std::clamp(_slide * f, 1e-3, 0.5);
      _tried[3] = _taken[3] = 0;
    }
  }

  std::vector<double> Ions::taken() const
  {
    std::vector<double> out;
    for (int k = 0; k < 4; k++) out.push_back(_tried[k] > 0 ? _taken[k] / _tried[k] : std::nan(""));
    return out;
  }

  void Ions::bjerrum(double l)
  {
    Setup s = _s;
    s.bjerrum = l;
    checked(s);
    _s = s;
    _energy = total();
    settle(200);
  }

  void Ions::release(bool free, double low, double high)
  {
    if (free && _s.shape != Shape::plates && _s.shape != Shape::rods) throw std::invalid_argument("Only two plates or two rods can move.");
    if (free && !(low > 0 && high > low)) throw std::invalid_argument("The limits for the distance are wrong.");
    if (free && _s.shape == Shape::rods && (low < 2 * _s.radius || high > 2 * (_s.cell - _s.radius))) throw std::invalid_argument("The two rods would leave the cell.");
    _free = free;
    _low = low;
    _high = high;
    settle(free ? 100 : 200);
  }

  void Ions::stretch(double distance)
  {
    Setup s = _s;
    (s.shape == Shape::rods ? s.gap : s.cell) = distance;
    checked(s);
    const double f = distance / this->distance(), g = (s.cell - s.radius) / (_s.cell - _s.radius);
    const auto old = std::make_tuple(_x, _y, _z);
    const Setup before = _s;
    for (int i = _beads; i < size(); i++)
    {
      if (is_plane(s.shape)) _z[i] = static_cast<float>(std::min(s.cell, f * _z[i]));
      else if (s.shape == Shape::rod || s.shape == Shape::sphere)
      {
        const double r = s.shape == Shape::rod ? std::hypot(_x[i], _y[i]) : std::hypot(_x[i], _y[i], _z[i]), h = (s.radius + 1e-6 + g * (r - s.radius) * (1 - 1e-6)) / r;
        _x[i] = static_cast<float>(h * _x[i]);
        _y[i] = static_cast<float>(h * _y[i]);
        if (s.shape == Shape::sphere) _z[i] = static_cast<float>(h * _z[i]);
      }
      else if (s.shape == Shape::rods && std::fabs(_x[i]) < 0.5 * _s.gap + _s.radius + REACH) _x[i] += static_cast<float>((_x[i] > 0 ? 0.5 : -0.5) * (distance - before.gap));
    }
    _s = s;
    if (!(total() < 1e20))
    {
      try { fill(); }
      catch (const std::exception&) { _s = before;  std::tie(_x, _y, _z) = old;  _energy = total();  throw; }
    }
    make_edges();
    _energy = total();
    settle(200);
  }

  // ----------------------------------------------------------------------------------------------------------------- measuring

  void Ions::make_edges()
  {
    _edges.clear();
    double q = 1;
    for (const Species& i : _s.ions) q = std::max(q, std::fabs(double(i.valence)));
    // Narrow bins at the surface, and wide ones far away
    const auto graded = [&](double from, double to, int n)
    {
      const double w = width(q);
      for (int k = 0; k <= n; k++) _edges.push_back(from + w * (std::pow((to - from + w) / w, double(k) / n) - 1));
    };
    if (_s.shape == Shape::wall) graded(0, _s.cell, BINS);
    else if (_s.shape == Shape::plates)
    {
      graded(0, 0.5 * _s.cell, BINS / 2);
      for (int k = BINS / 2 - 1; k >= 0; k--) _edges.push_back(_s.cell - _edges[k]);
    }
    else if (_s.shape == Shape::rod || _s.shape == Shape::sphere) graded(_s.radius, _s.cell, BINS);
    else if (_s.shape == Shape::salt) for (int k = 0; k <= BINS; k++) _edges.push_back(_s.size + k * (0.5 * _s.length - _s.size) / BINS);
    else if (_s.shape == Shape::rods) graded(0, _s.cell, BINS);
    else if (_s.shape == Shape::drawn && !_s.away.empty()) for (int k = 0; k <= BINS; k++) _edges.push_back(k * 0.5 * _s.side / BINS);
    else if (_s.shape == Shape::chain) for (int k = 0; k <= BINS; k++) _edges.push_back(k * 3.0 / BINS);              // from the nearest bead
    forget();
  }

  void Ions::forget()
  {
    const std::size_t kinds = _s.ions.size(), bins = _edges.empty() ? 0 : _edges.size() - 1;
    _counts.assign((_s.shape == Shape::salt ? kinds * (kinds + 1) / 2 : kinds) * bins, 0);
    _samples = 0;
    _averages.clear();
    if (_settling == 0) std::fill(_tried, _tried + 4, 0.0), std::fill(_taken, _taken + 4, 0.0);
  }

  std::vector<double> Ions::counts() const
  {
    std::vector<double> out = _counts;
    for (double& c : out) c /= std::max(1L, _samples);
    return out;
  }

  void Ions::measure()
  {
    _averages["energy"].add(_energy);
    if (_free) { _averages["distance"].add(distance());  return; }
    const bool slow = _sweeps % 4 == 0;                             // what needs all pairs is measured less often
    if (_s.shape == Shape::salt && !slow) return;
    count_profile();
    if (is_plane(_s.shape) && slow && _s.size == 0) measure_plates();
    if (_s.shape == Shape::rods && slow && _s.size == 0) measure_rods();
    if (_s.shape == Shape::chain) measure_chain();
  }

  void Ions::count_profile()
  {
    if (_edges.empty()) return;
    const int bins = static_cast<int>(_edges.size()) - 1, n = size(), kinds = static_cast<int>(_s.ions.size());
    _samples++;
    if (_s.shape == Shape::salt)
    {
      const float low = static_cast<float>(_edges.front()), f = static_cast<float>(bins / (_edges.back() - _edges.front())), l = static_cast<float>(_s.length);
      for (int i = 0; i < n; i++)
        for (int j = 0; j < i; j++)
        {
          float dx = _x[i] - _x[j], dy = _y[i] - _y[j], dz = _z[i] - _z[j];
          dx -= l * __builtin_rintf(dx / l);
          dy -= l * __builtin_rintf(dy / l);
          dz -= l * __builtin_rintf(dz / l);
          const int b = static_cast<int>((std::sqrt(dx * dx + dy * dy + dz * dz) - low) * f);
          if (b < 0 || b >= bins) continue;
          const int p = std::min(_kind[i], _kind[j]), q = std::max(_kind[i], _kind[j]);
          _counts[(p * kinds - p * (p - 1) / 2 + q - p) * bins + b]++;
        }
      return;
    }
    for (int i = _beads; i < n; i++)
    {
      double r;
      if (is_plane(_s.shape)) r = _z[i];
      else if (_s.shape == Shape::rod) r = std::hypot(_x[i], _y[i]);
      else if (_s.shape == Shape::sphere) r = std::hypot(_x[i], _y[i], _z[i]);
      else if (_s.shape == Shape::rods) r = std::min(std::hypot(_x[i] - 0.5 * _s.gap, _y[i]), std::hypot(_x[i] + 0.5 * _s.gap, _y[i])) - _s.radius;
      else if (_s.shape == Shape::drawn)
      {
        const int m = _s.grid, a = std::clamp(static_cast<int>((_x[i] / _s.side + 0.5) * m), 0, m - 1), b = std::clamp(static_cast<int>((_y[i] / _s.side + 0.5) * m), 0, m - 1);
        r = _s.away[b * m + a];
      }
      else
      {
        float least = 1e30f;
        for (int b = 0; b < _beads; b++) { const float dx = _x[i] - _x[b], dy = _y[i] - _y[b], dz = _z[i] - _z[b];  least = std::min(least, dx * dx + dy * dy + dz * dz); }
        r = std::sqrt(least);
        if (r >= _edges.back()) continue;
      }
      const int b = std::clamp(static_cast<int>(std::upper_bound(_edges.begin(), _edges.end(), r) - _edges.begin()) - 1, 0, bins - 1);
      _counts[_kind[i] * bins + b]++;
    }
  }

  /** The pressure in three ways, in kT for each nm^3. They have to agree. */
  void Ions::measure_plates()
  {
    const int n = size();
    const double d = _s.cell, area = _s.length * _s.length, l = _s.bjerrum, sigma = _s.charge, pull = 2 * PI * l * sigma * sigma;
    const bool two = _s.shape == Shape::plates;
    // 1. How the energy changes if everything is stretched
    double virial = 0, across = 0, upper = 0, lower = 0, moment = 0;
    int middle = 0;
    const double strip = 0.05 * d;
    for (int i = 0; i < n; i++)
    {
      (_z[i] > 0.5 * d ? upper : lower) += _q[i];
      moment += _q[i] * _z[i];
      if (std::fabs(_z[i] - 0.5 * d) < 0.5 * strip) middle++;
      if (_s.alone) continue;
      for (int j = 0; j < i; j++)
      {
        const double dz = _z[i] - _z[j], f = -l * _q[i] * _q[j] * _pairs.slope_z(_x[i] - _x[j], _y[i] - _y[j], dz);   // force on i along z
        virial += f * dz;
        if ((_z[i] > 0.5 * d) != (_z[j] > 0.5 * d)) across += _z[i] > 0.5 * d ? f : -f;
      }
    }
    _averages["pressure"].add(n / (d * area) + virial / (d * area) + (two ? -pull : 2 * PI * l * sigma * moment / (d * area)));
    // 2. How many ions touch a plate. Three thin layers, and from there to the plate itself
    double q = 1;
    for (const Species& i : _s.ions) q = std::max(q, std::fabs(double(i.valence)));
    const double w = std::min(0.2 * width(q), d / 12);
    double layer[2][3] = {};
    for (int i = 0; i < n; i++) for (int side = 0; side < 2; side++) { const int k = static_cast<int>((side ? d - _z[i] : _z[i]) / w);  if (k < 3) layer[side][k]++; }
    const auto touch = [&](const double* c) { return (11 * c[0] - 7 * c[1] + 2 * c[2]) / (6 * w * area); };
    if (two) _averages["contact"].add(0.5 * (touch(layer[0]) + touch(layer[1])) - pull);
    else { _averages["contact"].add(touch(layer[0]) - pull);  _averages["far"].add(touch(layer[1])); }
    if (!two) return;
    // 3. The force between both halves, through the plane in the middle
    const double fields = pull * area + 2 * PI * l * sigma * (upper + lower);
    _averages["middle"].add((middle / strip + fields + across) / area);
  }

  /** The force between two rods for each nm, from what goes through the plane in the middle. Positive if they push each other away. */
  void Ions::measure_rods()
  {
    const int n = size();
    const double l = _s.bjerrum, lambda = _s.charge, h = 0.5 * _s.gap, w = std::min(0.2, 0.4 * (_s.cell - h - _s.radius)), c = _s.cell;
    double force = 2 * l * lambda * lambda * _s.length / _s.gap, near = 0, wall[2] = {};
    for (int i = 0; i < n; i++)
    {
      const double x = _x[i], y = _y[i], r = std::hypot(x, y);
      if (std::fabs(x) < 0.5 * w) near++;
      const double other = x > 0 ? x + h : h - x;                   // from the rod on the other side
      force += 2 * l * lambda * _q[i] * other / (other * other + y * y);
      const int k = static_cast<int>((c - r) / w);
      if (k < 2) wall[k] += 0.5 * std::fabs(x) / r;                 // both sides count half
      if (_s.alone) continue;
      for (int j = 0; j < i; j++)
      {
        if ((_x[j] > 0) == (x > 0)) continue;
        const double f = -l * _q[i] * _q[j] * _pairs.slope_x(x - _x[j], y - _y[j], _z[i] - _z[j]);
        force += x > 0 ? f : -f;
      }
    }
    _averages["force"].add((force + near / w - (1.5 * wall[0] - 0.5 * wall[1]) / w) / _s.length);
  }

  void Ions::measure_chain()
  {
    const int m = _beads;
    double c[3] = {}, sum = 0;
    for (int b = 0; b < m; b++) { c[0] += _x[b] / m;  c[1] += _y[b] / m;  c[2] += _z[b] / m; }
    for (int b = 0; b < m; b++) sum += (_x[b] - c[0]) * (_x[b] - c[0]) + (_y[b] - c[1]) * (_y[b] - c[1]) + (_z[b] - c[2]) * (_z[b] - c[2]);
    const double dx = _x[m - 1] - _x[0], dy = _y[m - 1] - _y[0], dz = _z[m - 1] - _z[0];
    _averages["end2"].add(dx * dx + dy * dy + dz * dz);
    _averages["gyration2"].add(sum / m);
  }
}
