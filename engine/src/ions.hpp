/* This file is part of WebCharge. The ions themselves: point charges or hard balls in three dimensions, around something that is
   charged, moved by the rule of Metropolis.

   Lengths are in nm, charges in units of e, and energies in units of kT. A charge q has the energy q V, and V is what the page calls
   the potential. Two charges have the energy l_B q1 q2 / r, where l_B is the Bjerrum length.

   What is charged, and the cell around it:

     wall     z = 0 is charged, z = cell is not. Periodic along x and y
     plates   z = 0 and z = cell are charged in the same way
     rod      along z, periodic. The ions stay between radius and cell
     rods     two of them, at x = -gap/2 and gap/2, in one round cell
     sphere   in the middle of a round cell
     salt     nothing but ions, in a periodic cube
     chain    beads on springs, in a round cell. The bead in the middle is held
     drawn    any shapes in the plane of x and y, the same for every z. Periodic along z */

#pragma once

#include <map>
#include <string>
#include <vector>

#include "coulomb.hpp"
#include "random.hpp"

namespace webcharge
{
  enum class Shape { wall, plates, rod, rods, sphere, salt, chain, drawn };

  struct Species
  {
    int valence;
    int count;
  };

  struct Setup
  {
    Shape shape = Shape::salt;
    double bjerrum = 0.7;
    double size = 0;                 // diameter of an ion. 0 is for points, and then no two ions may have opposite signs
    bool alone = false;              // the ions feel what is charged, but not each other
    std::vector<Species> ions;
    double charge = 0;               // with its sign: for each nm^2 of a plane, for each nm of a rod, of a whole sphere, of each bead
    double radius = 0;               // how close the centre of an ion can come to the middle of a rod or a sphere
    double cell = 0;
    double length = 0;               // of the box where it is periodic
    double gap = 0;
    int beads = 0;
    double bond = 0, spring = 0;     // length, and energy k (l - bond)^2 / 2
    double kappa = 0;                // for a chain without ions: the force between beads is screened
    int grid = 0;                    // for drawn shapes: points on a side
    double side = 0;                 // and the length of a side
    std::vector<float> potential;    // of what is charged, at the centres of the squares
    std::vector<float> open;         // 1 where ions can be, 0 where not
    std::vector<float> away;         // distance from the nearest shape
    bool plain = false;              // for tests: only moves of single ions
    unsigned seed = 1;
  };

  /** A mean value and its error, from at most 64 blocks that get longer and longer */
  class Average
  {
  public:
    void add(double x);
    void clear() { *this = Average(); }
    double mean() const;
    /** The error of the mean. NaN while there are too few blocks. */
    double error() const;
    long count() const { return _n; }

  private:
    std::vector<double> _blocks;
    double _sum = 0, _all = 0;
    long _length = 1, _in = 0, _n = 0;
  };

  class Ions
  {
  public:
    explicit Ions(const Setup& setup);

    /** One sweep is one try for each ion, and some moves of whole groups. */
    void run(int sweeps);

    const Setup& setup() const { return _s; }
    int size() const { return static_cast<int>(_x.size()); }
    const std::vector<float>& x() const { return _x; }
    const std::vector<float>& y() const { return _y; }
    const std::vector<float>& z() const { return _z; }
    const std::vector<float>& charge() const { return _q; }
    /** The kind of ion, from 0. Beads come first in all lists and have the kind -1. */
    const std::vector<int>& kind() const { return _kind; }
    long sweeps() const { return _sweeps; }
    /** Sweeps until values are counted */
    int settling() const { return _settling; }

    /** Put all ions and beads at given places: x, y, z of each. */
    void place(const std::vector<double>& places);

    /** Another temperature or solvent. The ions stay where they are. */
    void bjerrum(double l);
    /** Another distance of two plates or two rods, or another size of the cell. Everything between them is stretched. */
    void stretch(double distance);
    /** Let two plates or two rods move by themselves, between these limits. */
    void release(bool free, double low, double high);
    bool released() const { return _free; }
    /** The distance of two plates or two rods */
    double distance() const { return _s.shape == Shape::rods ? _s.gap : _s.cell; }

    /** The energy, kept up to date by all moves */
    double energy() const { return _energy; }
    /** The same, added up from the start */
    double total() const;
    /** The largest charge difference of any kind: 0 for a neutral system */
    double net_charge() const;

    // ---------------------------------------------------------------------------------------- mean values

    void forget();                                                 // begin all averages again
    void settle(int sweeps) { _settling = sweeps;  forget(); }
    const std::map<std::string, Average>& averages() const { return _averages; }

    /** The limits of the bins: distance from the plane, from the axis or centre, from the nearest rod, shape or bead, or between two
        ions of a salt */
    const std::vector<double>& edges() const { return _edges; }
    /** The mean number of ions in each bin, one kind after the other. For salt: neighbours of an ion, for each pair of kinds. */
    std::vector<double> counts() const;
    long samples() const { return _samples; }

    /** Part of all moves that were taken: single ions, jumps, groups, and moves of the chain or the distance */
    std::vector<double> taken() const;

  private:
    struct Place { float x, y, z;  double weight;  bool good; };

    Setup _s;
    Pairs _pairs;
    Random _random;
    std::vector<float> _x, _y, _z, _q;
    std::vector<int> _kind;
    int _beads = 0;
    bool _both = false, _mixed = false, _free = false;             // both signs; two kinds of ions with the same sign
    double _low = 0, _high = 0;
    double _energy = 0;
    long _sweeps = 0;
    int _settling = 0;

    std::vector<double> _step;                                      // two for each kind and two for beads: away from the surface, and along it
    double _turn = 1, _slide = 0.05;
    double _tried[4] = {}, _taken[4] = {};
    std::vector<double> _tries, _hits;

    std::vector<double> _edges, _counts;
    long _samples = 0;
    std::map<std::string, Average> _averages;

    double even(double from, double to) { return from + (to - from) * _random.uniform(); }
    int one_of(int n) { return std::min(n - 1, static_cast<int>(n * _random.uniform())); }
    bool accept(double cost) { return cost <= 0 || _random.uniform() < std::exp(-cost); }

    void fill();
    void make_edges();
    bool inside(float x, float y, float z) const;
    void fold(float& x, float& y, float& z) const;
    double outside(float x, float y, float z) const;               // the potential of what is fixed
    double from_others(int i, float x, float y, float z, bool& hit) const;
    double object() const;                                         // the energy of the plates or rods with each other
    double bonds(int i, float x, float y, float z) const;
    double width(double q) const;                                  // how thick the layer at a plane is

    Place away(int i, double step);
    Place along(int i, double step);
    Place anywhere(int i);
    void single(int i);
    void exchange();
    void cluster();
    bool move_group(const std::vector<int>& group, const std::vector<Place>& to, double cost);
    void pivot(bool crank);
    void change_distance();
    std::vector<char> dressed(const std::vector<char>& arm) const;
    void adapt();
    void measure();
    void count_profile();
    void measure_plates();
    void measure_rods();
    void measure_chain();
  };
}
