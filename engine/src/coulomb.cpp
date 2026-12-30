/* This file is part of WebCharge. */

#include "coulomb.hpp"

#include <algorithm>
#include <cmath>
#include <stdexcept>

namespace webcharge
{
  // --------------------------------------------------------------------------------------------------------------- the sums

  /** Copies along a line. The nearest ones are added up, and the others are an integral (Euler and Maclaurin). */
  double line_rest(double rho, double z)
  {
    constexpr int M = 12;
    const double r2 = rho * rho;
    double sum = 0;
    for (int n = 1; n <= M; n++) sum += 1 / std::sqrt(r2 + (z + n) * (z + n)) + 1 / std::sqrt(r2 + (z - n) * (z - n));
    for (const double a : {M + 0.5 + z, M + 0.5 - z})
    {
      const double s = std::sqrt(a * a + r2);
      sum += -std::log(a + s) - a / (24 * s * s * s);
    }
    return sum;
  }

  /** erfc(a r)/r, or -erf(a r)/r for the charge itself */
  static double near(double a, double r, bool own)
  {
    if (!own) return std::erfc(a * r) / r;
    return r < 1e-6 ? -2 * a / std::sqrt(PI) : -std::erf(a * r) / r;
  }

  /** Copies in a plane, split as by Ewald (Parry 1975; de Leeuw and Perram 1979) */
  double sheet_rest(double x, double y, double z)
  {
    constexpr double a = 2.4;
    double sum = 0;
    for (int i = -3; i <= 3; i++)
      for (int j = -3; j <= 3; j++) sum += near(a, std::sqrt((x + i) * (x + i) + (y + j) * (y + j) + z * z), i == 0 && j == 0);
    for (int i = 0; i <= 4; i++)
      for (int j = 0; j <= 4; j++)
      {
        if ((i == 0 && j == 0) || i * i + j * j > 17) continue;
        const double k = 2 * PI * std::sqrt(i * i + j * j), many = (i ? 2 : 1) * (j ? 2 : 1);
        const double up = std::exp(k * z) * std::erfc(0.5 * k / a + a * z), down = std::exp(-k * z) * std::erfc(0.5 * k / a - a * z);
        sum += PI * many * std::cos(2 * PI * i * x) * std::cos(2 * PI * j * y) / k * ((std::isfinite(up) ? up : 0) + (std::isfinite(down) ? down : 0));
      }
    return sum - 2 * PI * (z * std::erf(a * z) + std::exp(-a * a * z * z) / (a * std::sqrt(PI)));
  }

  /** Copies in all three directions (Ewald 1921) */
  double cube_rest(double x, double y, double z)
  {
    constexpr double a = 2.4;
    double sum = -PI / (a * a);
    for (int i = -3; i <= 3; i++)
      for (int j = -3; j <= 3; j++)
        for (int k = -3; k <= 3; k++) sum += near(a, std::sqrt((x + i) * (x + i) + (y + j) * (y + j) + (z + k) * (z + k)), i == 0 && j == 0 && k == 0);
    for (int i = 0; i <= 4; i++)
      for (int j = 0; j <= 4; j++)
        for (int k = 0; k <= 4; k++)
        {
          const int n = i * i + j * j + k * k;
          if (n == 0 || n > 17) continue;
          sum += (i ? 2 : 1) * (j ? 2 : 1) * (k ? 2 : 1) * std::cos(2 * PI * i * x) * std::cos(2 * PI * j * y) * std::cos(2 * PI * k * z) * std::exp(-PI * PI * n / (a * a)) / (PI * n);
        }
    return sum;
  }

  // ------------------------------------------------------------------------------------------------------------- the tables

  namespace
  {
    // Points for each unit of length, and how far the tables go. There is one more point than needed at each end.
    constexpr int LINE = 128, LINE_FAR = 2, LINE_Z = LINE / 2 + 2, SHEET = 64, SHEET_N = SHEET / 2 + 2, SHEET_Z = SHEET * 3 / 2 + 2, CUBE = 64, CUBE_N = CUBE / 2 + 2;

    const std::vector<float>& line_table()
    {
      static const std::vector<float> table = []
      {
        std::vector<float> t((LINE_FAR * LINE + 2) * LINE_Z);
        for (int i = 0; i < LINE_FAR * LINE + 2; i++)
          for (int k = 0; k < LINE_Z; k++) t[i * LINE_Z + k] = static_cast<float>(line_rest(double(i) / LINE, double(k) / LINE));
        return t;
      }();
      return table;
    }

    const std::vector<float>& sheet_table()
    {
      static const std::vector<float> table = []
      {
        std::vector<float> t(SHEET_N * SHEET_N * SHEET_Z);
        for (int i = 0; i < SHEET_N; i++)
          for (int j = 0; j <= i; j++)
            for (int k = 0; k < SHEET_Z; k++)
              t[(i * SHEET_N + j) * SHEET_Z + k] = t[(j * SHEET_N + i) * SHEET_Z + k] = static_cast<float>(sheet_rest(double(i) / SHEET, double(j) / SHEET, double(k) / SHEET));
        return t;
      }();
      return table;
    }

    const std::vector<float>& cube_table()
    {
      static const std::vector<float> table = []
      {
        std::vector<float> t(CUBE_N * CUBE_N * CUBE_N);
        const auto at = [&](int i, int j, int k) -> float& { return t[(i * CUBE_N + j) * CUBE_N + k]; };
        for (int i = 0; i < CUBE_N; i++)
          for (int j = 0; j <= i; j++)
            for (int k = 0; k <= j; k++)
              at(i, j, k) = at(i, k, j) = at(j, i, k) = at(j, k, i) = at(k, i, j) = at(k, j, i) = static_cast<float>(cube_rest(double(i) / CUBE, double(j) / CUBE, double(k) / CUBE));
        return t;
      }();
      return table;
    }

    inline float mix(float a, float b, float f) { return a + f * (b - a); }
    /** Into the middle box */
    inline float fold(float d, float length, float inverse) { return d - length * __builtin_rintf(d * inverse); }
  }

  float Pairs::line(float rho, float z) const
  {
    const float u = rho * LINE, w = z * LINE;
    const int i = static_cast<int>(u), k = static_cast<int>(w);
    const float *a = _table + i * LINE_Z + k, *b = a + LINE_Z, f = w - k;
    return mix(mix(a[0], a[1], f), mix(b[0], b[1], f), u - i);
  }

  float Pairs::sheet(float x, float y, float z) const
  {
    const float u = x * SHEET, v = y * SHEET, w = z * SHEET;
    const int i = static_cast<int>(u), j = static_cast<int>(v), k = static_cast<int>(w);
    const float *a = _table + (i * SHEET_N + j) * SHEET_Z + k, *b = a + SHEET_Z, *c = a + SHEET_N * SHEET_Z, *d = c + SHEET_Z, f = w - k, g = v - j;
    return mix(mix(mix(a[0], a[1], f), mix(b[0], b[1], f), g), mix(mix(c[0], c[1], f), mix(d[0], d[1], f), g), u - i);
  }

  float Pairs::cube(float x, float y, float z) const
  {
    const float u = x * CUBE, v = y * CUBE, w = z * CUBE;
    const int i = static_cast<int>(u), j = static_cast<int>(v), k = static_cast<int>(w);
    const float *a = _table + (i * CUBE_N + j) * CUBE_N + k, *b = a + CUBE_N, *c = a + CUBE_N * CUBE_N, *d = c + CUBE_N, f = w - k, g = v - j;
    return mix(mix(mix(a[0], a[1], f), mix(b[0], b[1], f), g), mix(mix(c[0], c[1], f), mix(d[0], d[1], f), g), u - i);
  }

  // ------------------------------------------------------------------------------------------------------------ many charges

  Pairs::Pairs(Space space, double length, double size, double kappa)
    : _space(space), _length(static_cast<float>(length)), _size2(static_cast<float>(size * size)), _kappa(static_cast<float>(kappa))
  {
    if (space != Space::open && !(length > 0)) throw std::invalid_argument("The box needs a length.");
    if (kappa != 0 && space != Space::open) throw std::invalid_argument("A screened force is only possible in open space.");
    if (space == Space::line) _table = line_table().data();
    if (space == Space::sheet) _table = sheet_table().data();
    if (space == Space::cube) _table = cube_table().data();
  }

  template <int KIND> double Pairs::add(const float* X, const float* Y, const float* Z, const float* Q, int n, float x, float y, float z, bool& hit) const
  {
    const float inverse = 1 / _length;
    double sum = 0;
    for (int j = 0; j < n; j++)
    {
      float dx = x - X[j], dy = y - Y[j], dz = z - Z[j];
      if constexpr (KIND != 0) { dx = fold(dx, _length, inverse);  dy = fold(dy, _length, inverse); }
      if constexpr (KIND != 1) dz = fold(dz, _length, inverse);
      const float rho2 = dx * dx + dy * dy, r2 = rho2 + dz * dz;
      if (r2 < _size2) { hit = true;  return 0; }
      const float one = 1 / __builtin_sqrtf(r2);
      if constexpr (KIND == 0)
      {
        const float rho = __builtin_sqrtf(rho2) * inverse;
        sum += Q[j] * (rho < LINE_FAR ? one + inverse * line(rho, std::fabs(dz) * inverse) : -2 * inverse * std::log(rho));
      }
      else if constexpr (KIND == 1)
      {
        const float h = std::fabs(dz) * inverse;
        sum += Q[j] * (h < 1.5f ? one + inverse * sheet(std::fabs(dx) * inverse, std::fabs(dy) * inverse, h) : -2 * static_cast<float>(PI) * inverse * h);
      }
      else sum += Q[j] * (one + inverse * cube(std::fabs(dx) * inverse, std::fabs(dy) * inverse, std::fabs(dz) * inverse));
    }
    return sum;
  }

  double Pairs::sum(const float* X, const float* Y, const float* Z, const float* Q, int n, float x, float y, float z, bool& hit) const
  {
    if (_space == Space::line) return add<0>(X, Y, Z, Q, n, x, y, z, hit);
    if (_space == Space::sheet) return add<1>(X, Y, Z, Q, n, x, y, z, hit);
    if (_space == Space::cube) return add<2>(X, Y, Z, Q, n, x, y, z, hit);
    if (_kappa != 0)
    {
      double sum = 0;
      for (int j = 0; j < n; j++)
      {
        const float dx = x - X[j], dy = y - Y[j], dz = z - Z[j], r2 = dx * dx + dy * dy + dz * dz;
        if (r2 < _size2) { hit = true;  return 0; }
        const float r = std::sqrt(r2);
        sum += Q[j] * std::exp(-_kappa * r) / r;
      }
      return sum;
    }
    // Eight at a time, so that the compiler can use vector instructions
    constexpr int LANES = 8;
    float some[LANES] = {}, least = 1e30f;
    float low[LANES];
    std::fill(low, low + LANES, 1e30f);
    int j = 0;
    for (; j + LANES <= n; j += LANES)
      for (int k = 0; k < LANES; k++)
      {
        const float dx = x - X[j + k], dy = y - Y[j + k], dz = z - Z[j + k], r2 = dx * dx + dy * dy + dz * dz;
        low[k] = r2 < low[k] ? r2 : low[k];
        some[k] += Q[j + k] / __builtin_sqrtf(r2);
      }
    double sum = 0;
    for (; j < n; j++)
    {
      const float dx = x - X[j], dy = y - Y[j], dz = z - Z[j], r2 = dx * dx + dy * dy + dz * dz;
      least = std::min(least, r2);
      sum += Q[j] / __builtin_sqrtf(r2);
    }
    for (int k = 0; k < LANES; k++) { sum += some[k];  least = std::min(least, low[k]); }
    if (least < _size2) { hit = true;  return 0; }
    return sum;
  }

  // ------------------------------------------------------------------------------------------------------------ two charges

  double Pairs::pair(double dx, double dy, double dz) const
  {
    const float zero = 0, one = 1;
    bool hit = false;
    const double e = sum(&zero, &zero, &zero, &one, 1, static_cast<float>(dx), static_cast<float>(dy), static_cast<float>(dz), hit);
    return hit ? 1e30 : e;
  }

  double Pairs::slope_x(double dx, double dy, double dz) const
  {
    if (_space != Space::line) throw std::logic_error("slope_x is for copies along a line");
    dz -= _length * std::rint(dz / _length);
    const double rho = std::hypot(dx, dy), r = std::hypot(rho, dz), u = rho / _length, h = 1.0 / LINE;
    if (u >= LINE_FAR - h) return -2 * dx / (rho * rho) / _length;
    const float w = static_cast<float>(std::fabs(dz) / _length);
    const double low = std::max(0.0, u - h), high = u + h;
    const double rest = (line(static_cast<float>(high), w) - line(static_cast<float>(low), w)) / (high - low) / (_length * _length);
    return -dx / (r * r * r) + (rho > 0 ? rest * dx / rho : 0);
  }

  double Pairs::slope_z(double dx, double dy, double dz) const
  {
    if (_space != Space::sheet) throw std::logic_error("slope_z is for copies in a plane");
    dx -= _length * std::rint(dx / _length);
    dy -= _length * std::rint(dy / _length);
    const double r = std::sqrt(dx * dx + dy * dy + dz * dz), w = std::fabs(dz) / _length, h = 1.0 / SHEET, sign = dz < 0 ? -1 : 1;
    if (w >= 1.5 - h) return -2 * PI * sign / (_length * _length);
    const float u = static_cast<float>(std::fabs(dx) / _length), v = static_cast<float>(std::fabs(dy) / _length);
    // The rest is even in z, so its slope is 0 in the middle.
    const double rest = (sheet(u, v, static_cast<float>(w + h)) - sheet(u, v, static_cast<float>(std::fabs(w - h)))) / (2 * h) / (_length * _length);
    return -dz / (r * r * r) + sign * rest;
  }

  double Pairs::self() const
  {
    if (_space == Space::line) return line_rest(0, 0) / _length;
    if (_space == Space::sheet) return sheet_rest(0, 0, 0) / _length;
    if (_space == Space::cube) return cube_rest(0, 0, 0) / _length;
    return 0;
  }
}
