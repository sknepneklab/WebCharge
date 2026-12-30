/* This file is part of WebCharge. The engine as classes of a WebAssembly module. Functions that can fail return what went wrong, or an
   empty text. */

#include <emscripten/bind.h>

#include "ions.hpp"
#include "plane.hpp"
#include "radial.hpp"

#include <memory>
#include <stdexcept>
#include <string>

using namespace emscripten;
using namespace webcharge;

namespace
{
  /** A copy, because the memory of the module can move when it grows */
  template <typename T> val copied(const char* type, const std::vector<T>& data) { return val::global(type).new_(val(typed_memory_view(data.size(), data.data()))); }

  template <typename F> std::string attempt(F f)
  {
    try { f();  return ""; }
    catch (const std::exception& e) { std::string what = e.what();  return what.empty() ? "Something went wrong." : what; }
  }

  bool has(const val& o, const char* key) { return !o[key].isUndefined() && !o[key].isNull(); }
  template <typename T> void take(const val& o, const char* key, T& to) { if (has(o, key)) to = o[key].as<T>(); }

  Shape shape_of(const std::string& name)
  {
    const std::pair<const char*, Shape> all[] = {{"wall", Shape::wall}, {"plates", Shape::plates}, {"rod", Shape::rod}, {"rods", Shape::rods}, {"sphere", Shape::sphere}, {"salt", Shape::salt}, {"chain", Shape::chain}, {"drawn", Shape::drawn}};
    for (const auto& [text, shape] : all) if (name == text) return shape;
    throw std::invalid_argument("There is no system " + name + ".");
  }

  std::vector<Cloud> clouds(const val& list)
  {
    std::vector<Cloud> out;
    for (int i = 0, n = list["length"].as<int>(); i < n; i++) out.push_back({list[i][0].as<int>(), list[i][1].as<double>()});
    return out;
  }

  /** The ions themselves */
  class Simulation
  {
  public:
    /** o: the setup, with the names of ions.hpp. ions is a list of [valence, count]. */
    std::string make(const val& o)
    {
      return attempt([&]
      {
        Setup s;
        s.shape = shape_of(o["shape"].as<std::string>());
        take(o, "bjerrum", s.bjerrum);  take(o, "size", s.size);  take(o, "alone", s.alone);  take(o, "charge", s.charge);
        take(o, "radius", s.radius);  take(o, "cell", s.cell);  take(o, "length", s.length);  take(o, "gap", s.gap);
        take(o, "beads", s.beads);  take(o, "bond", s.bond);  take(o, "spring", s.spring);  take(o, "kappa", s.kappa);
        take(o, "grid", s.grid);  take(o, "side", s.side);
        if (has(o, "potential")) s.potential = convertJSArrayToNumberVector<float>(o["potential"]);
        if (has(o, "open")) s.open = convertJSArrayToNumberVector<float>(o["open"]);
        if (has(o, "away")) s.away = convertJSArrayToNumberVector<float>(o["away"]);
        if (has(o, "seed")) s.seed = o["seed"].as<unsigned>();
        if (has(o, "ions")) for (int i = 0, n = o["ions"]["length"].as<int>(); i < n; i++) s.ions.push_back({o["ions"][i][0].as<int>(), o["ions"][i][1].as<int>()});
        _ions = std::make_unique<Ions>(s);
      });
    }

    void run(int sweeps) { _ions->run(sweeps); }
    std::string bjerrum(double l) { return attempt([&] { _ions->bjerrum(l); }); }
    std::string stretch(double d) { return attempt([&] { _ions->stretch(d); }); }
    std::string release(bool free, double low, double high) { return attempt([&] { _ions->release(free, low, high); }); }
    std::string place(const val& places) { return attempt([&] { _ions->place(convertJSArrayToNumberVector<double>(places)); }); }
    void settle(int sweeps) { _ions->settle(sweeps); }

    /** x, y, z of each ion. Beads come first. */
    val places() const
    {
      std::vector<float> out;
      out.reserve(3 * _ions->size());
      for (int i = 0; i < _ions->size(); i++) out.insert(out.end(), {_ions->x()[i], _ions->y()[i], _ions->z()[i]});
      return copied("Float32Array", out);
    }
    val kinds() const { return copied("Int32Array", _ions->kind()); }
    val edges() const { return copied("Float64Array", _ions->edges()); }
    val counts() const { return copied("Float64Array", _ions->counts()); }
    val taken() const { return copied("Float64Array", _ions->taken()); }
    /** Each mean value as [mean, error, how many] */
    val averages() const
    {
      val o = val::object();
      for (const auto& [name, a] : _ions->averages())
      {
        val one = val::array();
        one.call<void>("push", a.mean(), a.error(), static_cast<double>(a.count()));
        o.set(name, one);
      }
      return o;
    }
    double energy() const { return _ions->energy(); }
    double total() const { return _ions->total(); }
    double net_charge() const { return _ions->net_charge(); }
    double distance() const { return _ions->distance(); }
    double sweeps() const { return static_cast<double>(_ions->sweeps()); }
    int settling() const { return _ions->settling(); }
    double samples() const { return static_cast<double>(_ions->samples()); }
    bool released() const { return _ions->released(); }

  private:
    std::unique_ptr<Ions> _ions;
  };

  /** The equation with one coordinate. ions is a list of [valence, amount]. The answer has an error, or the solution. */
  val radial(int shape, double from, double to, double bjerrum, double inner, double outer, const val& ions, bool reservoir, bool alone, int points)
  {
    val o = val::object();
    const std::string error = attempt([&]
    {
      Radial r(shape, from, to, bjerrum, inner, outer, clouds(ions), reservoir, points, alone);
      o.set("x", copied("Float64Array", r.x()));
      o.set("potential", copied("Float64Array", r.potential()));
      o.set("density", copied("Float64Array", r.density()));
      o.set("inside", copied("Float64Array", r.inside()));
      o.set("pressure", r.pressure());
      o.set("rest", r.error());
      o.set("steps", r.steps());
    });
    if (!error.empty()) o.set("error", error);
    return o;
  }

  /** The equation in the plane */
  class Grid
  {
  public:
    std::string make(int n, double side, double bjerrum, bool round, double cell) { return attempt([&] { _plane = std::make_unique<Plane>(n, side, bjerrum, round, cell); }); }
    void bjerrum(double l) { _plane->bjerrum(l); }
    /** Each stroke is {points: [x, y, ...], radius, value}. */
    std::string shapes(const val& list, bool held)
    {
      return attempt([&]
      {
        std::vector<Stroke> strokes;
        for (int i = 0, n = list["length"].as<int>(); i < n; i++) strokes.push_back({convertJSArrayToNumberVector<double>(list[i]["points"]), list[i]["radius"].as<double>(), list[i]["value"].as<double>()});
        _plane->shapes(std::move(strokes), held);
      });
    }
    std::string ions(const val& list, bool reservoir) { return attempt([&] { _plane->ions(clouds(list), reservoir); }); }
    std::string solve() { return attempt([&] { _plane->solve(); }); }
    std::string alone() { return attempt([&] { _plane->alone(); }); }

    val potential() const { return copied("Float64Array", _plane->potential()); }
    val density(int kind) const { return copied("Float64Array", _plane->density(kind)); }
    val open() const { return copied("Float64Array", _plane->open()); }
    val away() const { return copied("Float64Array", _plane->away()); }
    val bare() const { return copied("Float64Array", _plane->bare()); }
    val owner() const { return copied("Int32Array", _plane->owner()); }
    double charge(int k) const { return _plane->charge(k); }
    double edge(int k) const { return _plane->edge(k); }
    val force(int k) const { const auto f = _plane->force(k);  val a = val::array();  a.call<void>("push", f[0], f[1]);  return a; }
    double across() const { return _plane->across(); }
    double room() const { return _plane->room(); }
    double rest() const { return _plane->error(); }
    int steps() const { return _plane->steps(); }

  private:
    std::unique_ptr<Plane> _plane;
  };
}

EMSCRIPTEN_BINDINGS(webcharge)
{
  function("radial", &radial);
  class_<Simulation>("Simulation")
    .constructor<>()
    .function("make", &Simulation::make).function("run", &Simulation::run).function("bjerrum", &Simulation::bjerrum).function("stretch", &Simulation::stretch)
    .function("release", &Simulation::release).function("place", &Simulation::place).function("settle", &Simulation::settle)
    .function("places", &Simulation::places).function("kinds", &Simulation::kinds).function("edges", &Simulation::edges).function("counts", &Simulation::counts)
    .function("taken", &Simulation::taken).function("averages", &Simulation::averages).function("energy", &Simulation::energy).function("total", &Simulation::total)
    .function("net_charge", &Simulation::net_charge).function("distance", &Simulation::distance).function("sweeps", &Simulation::sweeps)
    .function("settling", &Simulation::settling).function("samples", &Simulation::samples).function("released", &Simulation::released);
  class_<Grid>("Grid")
    .constructor<>()
    .function("make", &Grid::make).function("bjerrum", &Grid::bjerrum).function("shapes", &Grid::shapes).function("ions", &Grid::ions).function("solve", &Grid::solve)
    .function("alone", &Grid::alone).function("potential", &Grid::potential).function("density", &Grid::density).function("open", &Grid::open).function("away", &Grid::away)
    .function("bare", &Grid::bare).function("owner", &Grid::owner).function("charge", &Grid::charge).function("edge", &Grid::edge).function("force", &Grid::force)
    .function("across", &Grid::across).function("room", &Grid::room).function("rest", &Grid::rest).function("steps", &Grid::steps);
}
