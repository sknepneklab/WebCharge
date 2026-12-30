/* This file is part of WebCharge. The equation of Poisson and Boltzmann in the plane, around shapes that are the same for every z.

   The plane is a grid of squares. Each shape covers a part of each square, and ions can only be in the rest. There is no difference
   between the dielectric constants of the shapes and the solvent, so shapes do not make image charges. A shape has either a given
   charge or a given potential.

   Newton's method again, because the equation is the minimum of a convex function. The linear equations of each step are solved with
   conjugate gradients, helped by a multigrid cycle.

     closed      the ions stay in a cell: a disc or a square. Outside there is nothing, and the field goes on for ever. The potential
                 at the edge of the grid comes from the multipoles of all charges
     reservoir   the ions are everywhere, and psi = 0 at the edge of the grid */

#pragma once

#include <array>
#include <vector>

#include "radial.hpp"

namespace webcharge
{
  /** A line of points with round ends, as from a brush. One point is a disc. */
  struct Stroke
  {
    std::vector<double> points;      // x, y of each
    double radius;
    double value;                    // charge for each nm^2 of its surface, or its potential
  };

  class Plane
  {
  public:
    /** n squares on a side. round: the cell is a disc of radius cell, otherwise a square of side cell */
    Plane(int n, double side, double bjerrum, bool round, double cell);

    void bjerrum(double l) { _l = l; }
    /** held: values are potentials. This needs a reservoir. */
    void shapes(std::vector<Stroke> strokes, bool held);
    /** Amounts for each nm along z (closed), or for each nm^3 (reservoir) */
    void ions(std::vector<Cloud> ions, bool reservoir);
    /** Begins with the potential that is there. */
    void solve();
    /** Every ion alone, in the field of the shapes */
    void alone();

    int grid() const { return _n; }
    double side() const { return _side; }
    const std::vector<double>& potential() const { return _psi; }
    const std::vector<double>& open() const { return _open; }
    std::vector<double> density(int kind) const;
    /** The number of the shape in each square, from 1, or 0 */
    std::vector<int> owner() const;
    /** Distance of the middle of each square from the nearest shape. Negative inside. */
    std::vector<double> away() const;
    /** The potential of the shapes without any ions, for l_B = 1 */
    std::vector<double> bare() const;

    int count() const { return static_cast<int>(_strokes.size()); }
    /** Length of the edge, and the charge for each nm along z */
    double edge(int k) const { return _edge[k]; }
    double charge(int k) const;
    /** The force on a shape for each nm along z, in kT/nm^2, from what goes through a line around it. direct: from what acts on its
        charges and its edge instead. This is less exact, and used if something else is too close for the line. */
    std::array<double, 2> force(int k, bool direct = false) const;
    /** The force between both halves x < 0 and x > 0 of a round cell, from what goes through x = 0 */
    double across() const;
    /** Area where ions can be */
    double room() const;
    double error() const { return _error; }
    int steps() const { return _steps; }

  private:
    struct Level { int n;  std::vector<double> d, x, b, r; };

    int _n;
    double _side, _h, _l;
    bool _round, _held = false, _reservoir = false;
    double _cell;
    std::vector<Stroke> _strokes;
    std::vector<std::vector<double>> _cover, _fixed;                // for each shape: part of each square, and charge in it
    std::vector<double> _edge;
    std::vector<double> _open, _psi, _all, _c, _rim;
    std::vector<char> _hold;
    std::vector<Cloud> _ions;
    mutable std::vector<Level> _levels;
    double _error = 0;
    int _steps = 0;

    void make_open();
    std::vector<double> concentrations(const std::vector<double>& psi) const;
    std::vector<double> charges(const std::vector<double>& psi) const;                    // of ions, in each square
    std::vector<double> rim(const std::vector<double>& charge) const;                     // the potential just outside the grid, for l_B = 1
    double function(const std::vector<double>& psi, const std::vector<double>& rim) const;
    void cycle(std::size_t level) const;
    /** Solve (Laplace + d - sum u u^T) x = b */
    std::vector<double> linear(const std::vector<double>& d, const std::vector<std::vector<double>>& u, const std::vector<double>& b, double tolerance) const;
  };
}
