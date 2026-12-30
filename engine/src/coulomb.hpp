/* This file is part of WebCharge. The Coulomb energy of two charges, alone or together with all their periodic copies.

   Every copy counts, not only the nearest one. All sums here are for a box of length 1 and charges of size 1. They have the form

       phi(r) = 1/r + a smooth rest,

   and the rest is kept in a table. The sums themselves are written down in coulomb.cpp:

     line    copies along z             goes to -2 ln(rho) far away
     sheet   copies along x and y       goes to -2 pi |z| far away
     cube    copies along x, y and z    has the mean 0 (Ewald)

   With these conventions the energy of a neutral system is right without any further term, except for the energy of a charge with
   its own copies, which does not change when it moves. */

#pragma once

#include <vector>

namespace webcharge
{
  constexpr double PI = 3.14159265358979323846;

  enum class Space { open, line, sheet, cube };

  /** phi(r) - 1/r, summed up to about 1e-6. These are slow. */
  double line_rest(double rho, double z);
  double sheet_rest(double x, double y, double z);
  double cube_rest(double x, double y, double z);

  /** Sums of q/r over many charges, for one point */
  class Pairs
  {
  public:
    /** size: closer than this is not allowed. kappa: if it is not 0, exp(-kappa r)/r instead of 1/r, in open space only */
    Pairs(Space space, double length, double size, double kappa = 0);

    /** The sum over n charges, seen from (x, y, z). hit becomes true if one of them is too close. */
    double sum(const float* X, const float* Y, const float* Z, const float* Q, int n, float x, float y, float z, bool& hit) const;

    /** The energy of two charges 1 */
    double pair(double dx, double dy, double dz) const;
    /** Its slope along the way from one to the other: d phi / d(dx), and the same for z */
    double slope_x(double dx, double dy, double dz) const;
    double slope_z(double dx, double dy, double dz) const;
    /** The energy of a charge 1 with its own copies, twice */
    double self() const;

    Space space() const { return _space; }
    double length() const { return _length; }

  private:
    Space _space;
    float _length, _size2, _kappa;
    const float* _table = nullptr;

    float line(float rho, float z) const;                       // phi - 1/r, in a box of length 1
    float sheet(float x, float y, float z) const;
    float cube(float x, float y, float z) const;
    template <int KIND> double add(const float* X, const float* Y, const float* Z, const float* Q, int n, float x, float y, float z, bool& hit) const;
  };
}
