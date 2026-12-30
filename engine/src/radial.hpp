/* This file is part of WebCharge. The equation of Poisson and Boltzmann where only one coordinate matters: between planes, around a
   rod, and around a sphere.

     (1/A) d/dx (A d psi/dx) = -4 pi l_B sum_i z_i n_i,     n_i = c_i exp(-z_i psi),     A = 1, x or x^2

   psi is the potential in units of kT/e. The equation says that a convex function of psi has its minimum, so there is exactly one
   solution, and Newton's method finds it. Two cases are different:

     closed      the number of each kind of ion between both ends is given (canonical)
     reservoir   the concentration far away is given, where psi = 0 (grand canonical) */

#pragma once

#include <vector>

namespace webcharge
{
  struct Cloud
  {
    int valence;
    double amount;                   // closed: ions for each nm^2, for each nm, or in total. Reservoir: ions for each nm^3
  };

  class Radial
  {
  public:
    /** shape: 0 for planes, 1 for a rod, 2 for a sphere. The space is from x = from to x = to.
        inner, outer: charges at both ends, for each nm^2, for each nm, or in total
        alone: every ion feels what is charged, but no other ion. Then no equation has to be solved, and nothing has to be neutral. */
    Radial(int shape, double from, double to, double bjerrum, double inner, double outer, std::vector<Cloud> ions, bool reservoir, int points = 800, bool alone = false);

    const std::vector<double>& x() const { return _x; }
    const std::vector<double>& potential() const { return _psi; }
    /** Ions for each nm^3 at each point, one kind after the other */
    std::vector<double> density() const;
    /** How many ions there are from the inner end to each point */
    std::vector<double> inside() const;
    /** Pressure on the outer end, in kT for each nm^3. For planes it is the same everywhere. */
    double pressure() const;
    /** What is left of the equation, relative to the charges */
    double error() const { return _error; }
    int steps() const { return _steps; }

  private:
    int _shape;
    double _bjerrum, _ends[2];
    std::vector<Cloud> _ions;
    bool _reservoir;
    std::vector<double> _x, _volume, _flow, _psi, _c;               // flow: area over distance, between two points
    double _error = 0;
    int _steps = 0;

    double area(double x) const;
    void solve();
    void each_alone();
    std::vector<double> concentrations(const std::vector<double>& psi) const;
    double function(const std::vector<double>& psi) const;
  };
}
