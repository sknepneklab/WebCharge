# How it works

The page has two pictures of one system. On the left the ions are a smooth cloud (Poisson–Boltzmann). On the right each ion is there by itself (Monte Carlo). Both have the same charges, the same liquid, the same cell and, with a few exceptions named below, the same number of ions.

## Units and numbers

- Lengths are in nm, charges in units of e, energies in *kT*. What the engine calls the potential is e*V*/*kT*.
- The page shows pressure in MPa (1 *kT*/nm³ = 4.116 MPa at 25 °C), force in pN and potential in mV.
- The **Bjerrum length** ℓ_B is the only place where temperature and liquid come in. Two charges have the energy ℓ_B *q*₁*q*₂/*r*. With the permittivity *ε* and the temperature *T* in kelvin, ℓ_B = 16710.1 nm / (*εT*).
- The permittivity of water is the formula of Malmberg and Maryott (1956) for 0 to 100 °C. ℓ_B is 0.697 nm at 0 °C, 0.716 at 25 °C and 0.804 at 100 °C. It grows because *ε* falls faster than *T* rises. The formula in the text of the paper has a misprint (0.4008). The number in its abstract, 0.40008, gives the table of the paper.
- Ethanol has *ε* = 24.3 and oil *ε* = 2, at 25 °C.

| | | DNA in water, *z* = 1, 2, 3 |
|---|---|---|
| Gouy–Chapman length | *μ* = 1/(2π*z*ℓ_Bσ) | 0.24, 0.12, 0.079 nm |
| Coupling | Ξ = 2π*z*³ℓ_B²σ = *z*²ℓ_B/*μ* | 3.0, 24, 82 |
| Manning parameter | *ξ* = *z*ℓ_B/*b* | 4.2, 8.4, 12.6 |
| Condensed part, infinite dilution | 1 − 1/*ξ* | 76%, 88%, 92% |

DNA is a smooth rod with a radius of 1 nm and one charge for each *b* = 0.17 nm. This is σ = 0.94 charges for each nm².

## The same number of ions in both pictures

Two rules are possible for the ions, and they give different answers in a small cell:

- **closed**: the number of ions is fixed (canonical);
- **reservoir**: the concentration far away is fixed, and ions come and go (grand canonical).

**Both pictures use the closed cell**, so like is compared with like. Salt in a closed cell is counted as concentration times volume. The counterions are added to it. So far from a wall there is not exactly the concentration that was asked for. In the example with a wall in 0.1 mol/l, it is 0.14 mol/l, in both pictures. The guide says so.

There are two exceptions, both at the left. The cloud around one ion of a salt has a reservoir, because it stands for a small part of a large solution. Shapes with a fixed potential need a reservoir, and have no picture of the ions at all: the charges in the shapes would have to move, and this needs image charges.

## The cloud

The equation is ∇²*ψ* = −4πℓ_B (*ρ* + Σ *z_i c_i* e^(−*z_i ψ*)), where *ρ* are the fixed charges. It says that a convex function of *ψ* has its minimum. So there is exactly one solution, and Newton's method finds it from any start.

- **One coordinate** (wall, plates, rod, sphere): 800 points, dense at the charged surface. In a closed cell the constants *c_i* follow from the numbers of ions in each step.
- **Two coordinates** (two rods, drawn shapes): a grid of squares, 256² for rods and 160² for shapes. A shape covers a part of each square. The linear equations of each step are solved with conjugate gradients, helped by a multigrid cycle.
- **The edge of the grid.** Outside a closed cell there is nothing, and the field goes on for ever. The potential at the edge comes from the multipoles of all charges. It is found together with the solution. If one simply puts in the last value again and again, it can swing back and forth for ever. Aitken's method stops this.
- **Forces** come from what goes through a line around a shape (the stress of the field and the pressure of the ions). If two shapes are too close for a line, the force is added up from what acts on the charges and the edge. This is less exact.
- The dots on the left are drawn by chance from the density. They are a picture of the cloud, not ions.

## The ions

A few hundred ions in three dimensions, with a true 1/*r* between every two of them.

### All copies count

Where the box is periodic, an ion feels all copies of all others, not only the nearest ones. Nearest copies alone would be wrong, because 1/*r* falls too slowly.

| | Copies | Sum |
|---|---|---|
| Sphere, chain, two charges | none, a closed round cell | |
| Rod, two rods, drawn shapes | along one line | the nearest 25 as they are, the rest as an integral (Euler and Maclaurin) |
| Wall, plates | along two directions | split as by Ewald, for a sheet (Parry 1975; de Leeuw and Perram 1979) |
| Salt | along three directions | Ewald 1921 |

What is left after 1/*r* is taken away is smooth. It is kept in a table, and values between its points are interpolated. The largest error is 5 · 10⁻⁴, for a box and charges of size 1. For DNA with 0.1 mol/l of salt this is less than 10⁻⁴ *kT* for two ions.

A cube with *N* ions has no wave that is longer than itself. This makes the energy of each ion lower by about *kT*/(2*N*). The tests add it when they compare with published numbers.

### The moves

One sweep is one try for each ion. A move is accepted with the rule of Metropolis. Different moves are needed, because at strong coupling an ion hardly ever leaves the surface.

- **Along the surface and away from it**, with steps of their own. The steps are set while the system settles, and then they stay.
- **Jumps** to any place. All distances from the surface are tried equally often on a logarithmic scale, with the right weight. So ions can go from a rod to the end of a cell of 1000 nm.
- **Groups.** An ion moves together with all ions of the other sign that touch it. The move is only allowed if it could go back in the same way.
- **Exchange** of two ions with the same sign and different charges.
- **The chain** turns around one of its beads, or a piece of it turns around the line between two beads. Ions close to it turn as well. Without them, hardly any such move would be accepted with ions of charge +3.
- **Plates and rods that move by themselves.** The distance changes by a small step. Between plates all ions are stretched with it. Ions close to a rod go with their rod.

**This is not how ions really move.** Monte Carlo gives the right averages, but the way there has no meaning, and a sweep is not a time. The page says so in every guide.

### Averages and their errors

- The first 300 sweeps are not counted, and 200 after each change of the settings.
- The ± is one standard error. It comes from blocks of the run that are joined until they do not depend on each other.
- **The pressure between plates** is measured in three ways: from the change of the energy when everything is stretched, from the ions that touch the plates (minus the pull 2πℓ_Bσ²), and from the force through the middle. The page shows all three in the Analysis tab. They have to agree.
- **The force between rods** is what goes through the plane in the middle.

### The size of the ions

- **Without salt, ions are points.** All charges that move have the same sign, so nothing can fall into each other. Then the comparison with the cloud has no other difference than the correlations of the ions, and everything depends on Ξ alone.
- **With salt, and with a chain, ions are hard balls** of 0.4 nm (0.3 nm for the chain; both can be changed). Points of opposite charge would fall into each other.
- The cloud on the left always has points. The size changes the comparison in two ways. Balls cannot crowd as much, and this makes the cloud too dense at strongly charged surfaces. And two opposite ions that touch have a finite energy, which decides how strongly they form pairs. At 0.1 mol/l of a 1:1 salt both effects are small.
- Walls, rods and spheres act on the centres of the ions. The radius of a rod is the smallest distance of a centre from the axis.

### The chain

36 beads with one charge each, joined by stiff springs. The left picture is **not** Poisson–Boltzmann here, because there is no equation for a chain that changes its shape. It is the same chain without ions, whose beads push each other with a screened force e^(−*κr*)/*r*. The screening *κ* counts the counterions and the salt. The titles of the pictures say so.

## Where it gets stuck, and what the page does about it

- **Opposite ions that hold each other too strongly.** If the energy at contact is more than 12 *kT*, they do not part again, and the averages would be wrong. The page refuses this and says why. This excludes salt in oil, a chain in ethanol with ions of charge +2 or +3, and a chain with +3 in a 2:2 salt.
- **More than 900 ions** are refused, because the pictures would not move smoothly.
- **Without salt there is no such limit**, also not in oil: the ions only repel each other. They then sit almost still in their best places, and the jumps find no free one. This is what the example with twelve ions shows.
- **Rods that touch.** With point ions, the force between two rods has no limit when they touch. The page stops them 0.1 nm before. At this distance the force of the cloud on its grid has an error of 1%, and from 0.2 nm on less than 0.6%.
- **Two rods with ions of charge +2 that are free to move** come together, and sometimes they get away again. It takes thousands of sweeps until this has happened several times, so the mean distance is slow to settle.
- **The chain with ions of charge +3** collapses to the same size from a stretched and from a folded start.

## Plane, rod, sphere, and the rod's threshold

The guides use one count for all three. An ion goes away to a distance *ρ* (in units of the radius). It pays energy against the field, and wins entropy, because there is more room:

| | Energy − *T* × entropy, in *kT* |
|---|---|
| Plane | *u*(*ρ* − 1) − ln *ρ*. The energy wins, always |
| Rod | (2*ξ* − 2) ln *ρ*. Both are logarithms, so *ξ* = 1 decides |
| Sphere | *u*(1 − 1/*ρ*) − 3 ln *ρ*. The entropy wins, always |

This is for one ion alone. In a real cloud the ions hide the charge from each other, and this is what makes the condensed part of a rod 1 − 1/*ξ*.

**How condensed ions are counted.** There is no gap between condensed and free ions. The page uses the curve "charge within *r*" against ln *r*. It has a turning point, and for the exact solution in a cell exactly the part 1 − 1/*ξ* is inside, **for every size of the cell**. For DNA with *z* = 1 this border is at 4.1 nm from the axis in a cell of 10 nm, and at 44 nm in a cell of 1000 nm. So "condensed" does not mean "at the surface". Within 1 nm of the surface there are 59% in a cell of 10 nm, and 53% in the limit of an endless cell. The approach goes with the logarithm of the size.

The count is that of Kosterlitz and Thouless for a pair of vortices. [WebDefects](https://github.com/sknepneklab/WebDefects) shows it.

## The page

- The engine runs in a worker. A frame has the ions and the cloud together, so both pictures always show the same moment.
- `docs/js/scene.js` is the format of all settings, for examples, saved files and the page itself. `docs/js/build.js` turns a scene into numbers for the engine, the same for both pictures.
- Curves with many points (pressure against distance, force against distance, size against salt) are measured by a second worker in the background. They have a few hundred to some thousand sweeps for each point, and get better while one watches.
- Two rods that move need a new solution of the equation for each picture, which takes about 45 ms on a coarser grid of 128². The worker spends at most a third of its time on this.
- Opening an example starts it.
- The page sends nothing to a server. It loads its fonts from Google Fonts.
