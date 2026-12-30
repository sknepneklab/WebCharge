# How it was tested

`tools/test_all.sh` builds everything and runs all tests. On a laptop with ten cores this takes about a minute.

## In short

- The Poisson–Boltzmann equation agrees with exact solutions for plates, for a wall with salt, for a rod in a cell and for weak charges.
- The ions agree with exact results that hold at any coupling, with Poisson–Boltzmann where Ξ is small, and with strong-coupling theory where it is large.
- They agree with published simulations of salts, of plates at Ξ = 0.5, 20 and 100, and of a rod in a cell.
- A second program, written in another way with NumPy, gives the same.
- Every number in the guides is measured again by a test, with the engine that the page uses.
- Not everything could be compared. The [last section](#what-was-not-tested) says what is missing.

## The engine against exact results

`engine/tests/test_engine.cpp` makes 331 checks. They pass natively and as WebAssembly.

**The equation**

| | Largest error allowed by the test |
|---|---|
| Two plates, counterions only: pressure from *k* tan(*kd*/2) = 1/*μ*, *z* = 1 to 3 | 2 · 10⁻⁴ |
| The same with half and with twice as many points | the error falls by a factor of 4 |
| One wall without salt: density of Gouy and Chapman | 1.2%, half of the ions within one *μ* to 0.5% |
| One wall with salt: potential of Gouy and Chapman, with the equation of Grahame at the wall | 0.002 *kT*/e |
| Rod in a cell (Fuoss, Katchalsky and Lifson; Alfrey, Berg and Morawetz), *z* = 1 to 3 | 6 · 10⁻⁴ of the ions |
| Weak charges on a sphere and on a rod: Debye and Hückel | 0.2 to 0.3% |
| Concentration at a wall with two kinds of ions, against 2πℓ_Bσ² | 0.2% |
| One rod on the two-dimensional grid, against the exact one: ions within 1 nm | 1% |
| Two weakly charged rods in salt: force | 2% |
| Two rods: force through the middle, and around one of them | 4% |
| A rod with a fixed potential: the charge that belongs to it | about 4% |

**The energy of the ions**

| | Largest error |
|---|---|
| Sums over all copies, against a direct sum over very many of them | 2 · 10⁻⁶ on a line, 4 · 10⁻⁵ on a sheet |
| Constants of Madelung for rock salt and caesium chloride | 10⁻⁶ |
| The tables, for a box and charges of size 1 | 5 · 10⁻⁴ |
| Energy kept by the moves, against a fresh sum after 777 sweeps, for all kinds of systems | 0.002 *kT* + 10⁻⁵ of it |
| Charges of each system together | 0 |

**The moves.** Some small systems have averages that are known exactly. The moves give them within four standard errors:

- the energy of two opposite ions in a ball, with and without moves of groups;
- the size of a chain without charges, which is a random walk;
- ions that feel a wall, a rod or a sphere, but not each other: the part of them within any distance, to 1.2%;
- the mean distance of two plates that move by themselves, with such ions.

For salts and for a chain with ions, runs with and without moves of groups give the same.

**Exact at any coupling**

| | Exact | Found |
|---|---|---|
| One wall, counterions only: concentration at the wall / 2πℓ_Bσ², *z* = 1, 2, 3 | 1 | 0.93, 1.02, 0.97, each ± 0.04 |
| Plates: pressure from the energy, at the plates and through the middle | the same | the same, within four standard errors |
| Two systems with the same Ξ and nothing else in common | the same scaled profile | the parts of the ions within a distance agree to 0.003 |

The concentration at the wall is not the same as the profile near it. Between *z* = 1 and 3 the height at the wall stays at 6.6 mol/l, but the cloud gets thinner.

**The two limits**

- Ξ = 0.16: the pressure of the ions is 0.965 to 0.968 of the one from the equation. The parts of the ions within a distance agree to about 1%.
- Strong coupling: at one wall the ions follow e^(−*x*/*μ*) to 3% of all ions, and the pressure of close plates is 2πℓ_Bσ² (−1 + 2*μ*/*d*) within 0.04.

## Published numbers

**Salts of hard balls.** Gutiérrez-Valladares and others, *Condens. Matter Phys.* **14**, 33003 (2011), diameter 0.425 nm, ℓ_B = 0.714 nm. This is −energy/*kT* for each ion:

| | Their table | Here |
|---|---|---|
| 1:1, 0.1 mol/l | 0.2685 | 0.2681 |
| 1:1, 0.5 mol/l | 0.4519 | 0.4516 |
| 1:1, 1 mol/l | 0.5475 | 0.5478 |
| 2:2, 0.1 mol/l | 2.051 | 2.046 |
| 2:2, 0.5 mol/l | 2.727 | 2.724 |

**Plates.** Moreira and Netz, *Europhys. Lett.* **52**, 705 (2000) and *Phys. Rev. Lett.* **87**, 078301 (2001). Their numbers are read from a figure, with an error of about 0.005. Pressure / 2πℓ_Bσ²:

| *d*/*μ* | Ξ = 20: paper | here | Ξ = 100: paper | here |
|---|---|---|---|---|
| 1.5 | 0.455 | 0.457 | 0.383 | 0.381 |
| 3 | −0.063 | −0.061 | −0.239 | −0.233 |
| 4 | −0.119 | −0.115 | −0.365 | −0.361 |
| 6 | −0.075 | −0.070 | −0.431 | −0.430 |

At Ξ = 0.5 it is 0.670 and 0.187 in the paper for *d* = 2 and 5 *μ*, and 0.679 and 0.192 here.

**A rod in a cell.** Deserno, Holm and May, *Macromolecules* **33**, 199 (2000), cell 123.8 times as large as the rod, *z* = 1. Part of the ions within *r*, read from a figure:

| *r* / radius | *ξ* = 1.92: paper | here | *ξ* = 2.88: paper | here |
|---|---|---|---|---|
| 1.5 | 0.192 | 0.188 | 0.380 | 0.374 |
| 2 | 0.273 | 0.270 | 0.479 | 0.477 |
| 5 | 0.416 | 0.418 | 0.602 | 0.607 |
| 20 | 0.563 | 0.568 | 0.702 | 0.712 |

Their ions have a soft core and a size, and ours are points. So this is not exactly the same system.

**Twelve ions on a sphere.** In oil they fluctuate around the icosahedron, the best state of Thomson's problem. The mean energy is 22.45 *kT* above the best one. For small fluctuations in all directions along and away from the surface, one expects 22.5 *kT*.

## A second program

`docs/assets/charges.py` uses NumPy, and the page offers it for download. It adds up the copies one by one, solves the equation with polynomials instead of a grid, and has only moves of single ions and turns of the chain.

`tests/compare.py` compares both for 17 systems of all kinds, with and without salt, *z* = 1 to 3.

| | Difference |
|---|---|
| Energy of the same places, several hundred *kT* | 10⁻⁶ in open space, up to 0.005 *kT* with copies |
| The same for drawn shapes | 0.05 *kT*, because the page has the field of the shapes on a grid |
| Equation: ions in any bin | 5 · 10⁻⁶ of all ions |
| Equation: pressure | 3 · 10⁻⁶ of it |
| Mean energies and profiles | within their errors |

**The script has no second solution of the equation for two rods and drawn shapes.** There, the grid is only checked against the exact rod, against weak charges, and with sums that have to add up.

So the engine solves its equations correctly. This says nothing about whether they are the right ones for a real solution.

## What the guides say

`tests/physics.mjs` uses the settings of the 77 buttons, reads the numbers out of the texts of the guides, and measures them. Some results:

| | Cloud | Ions |
|---|---|---|
| Wall with the charge of DNA, *z* = 1: within 1 nm | 82% | 84% |
| Plane, rod, sphere in cells of 250 nm: within 1 nm | 81%, 54%, 0% | 83%, 57%, 0% |
| DNA, inside the border, *z* = 1, 2, 3, cell of 10 nm | 76%, 88%, 92% | 78%, 93%, 99% |
| Plates 0.5 nm apart in water, *z* = 1, 2, 3 | 11.3, 4.4, 2.4 MPa | 7.4, −2.6, −6.4 MPa |
| The same in ethanol, *z* = 1 | 6.8 MPa | −7.5 MPa |
| Plates that move by themselves, *z* = 3 | 5.3 nm | 0.18 nm |
| Sphere with ions of charge +3: most charge collected | 99% | 114% |
| Rods 2.4 nm apart, *z* = 1, 2, 3 | 18.8, 7.5, 4.1 pN/nm | 14.1, −2.9, −10.6 pN/nm |
| Rods that move by themselves, *z* = 3 | 5.2 nm | 2.13 nm |

| Size of the chain | Screened forces | With ions |
|---|---|---|
| No salt | 2.70 nm | 2.10 nm |
| 0.1 mol/l | 2.29 nm | 1.86 nm |
| *z* = 2 | 2.57 nm | 1.32 nm |
| *z* = 3 | 2.48 nm | 0.99 nm |

**For ions with more charges, more than 1 − 1/*ξ* are inside the border of the equation.** This does not contradict Manning. In the limit of an endless cell, simulations find 1 − 1/*ξ* at every coupling (Naji and Netz 2005). A cell of 10 nm is far from this limit. The guide says so.

Some first versions of the texts were wrong, and the tests found it. For example, ions with *z* = 1 between plates do not sit "nearly by chance", and twelve ions in water are not close to an icosahedron most of the time. The texts were changed, not the tests.

The tests, and looking at the page, also found faults that are repaired:

- Drawn shapes with salt had no solution, because the potential at the edge of the grid swung back and forth.
- Plates and rods that were caught again after moving by themselves stopped the page.
- The NumPy script counted the field of a wall twice if the ions do not feel each other.
- Shapes whose charges nearly cancel asked for a box without end.

## The page

`tests/page.mjs` and `tests/whole.mjs` run the page in Node with a stand-in for the browser: all examples, all tabs, all buttons and controls, all tools, all files that can be saved and loaded, wrong files, dark and light, and the small screen.

All examples were also looked at in a real browser: large, with the width of a tablet and of a phone, in light and dark, and with the mouse for drawing, moving, erasing and undoing. There were no errors in the console.

**Speed**, on the computer of the author with a screen of 120 pictures per second, 1440 × 900 points: both pictures are new 120 times per second in all examples. While two rods move by themselves it is about 84 times. Drawing takes 0.4 to 2 ms and the engine 0.2 to 8 ms for each picture.

## The literature

The page names 36 papers. All were looked up at Crossref, except Debye and Hückel (1923) and Bjerrum (1926), which have no DOI there. This confirms authors, journal, volume, page and DOI. It does not mean that all were read.

- **Text or abstract read**, and it says what the page uses it for: Malmberg and Maryott 1956; Manning 1969; Wennerström and others 1982; Guldbrand and others 1984; Stevens and Kremer 1995; Bloomfield 1997; Grønbech-Jensen and others 1997; Winkler and others 1998; Sader and Chan 1999; Trizac and Raimbault 1999; Deserno and others 2000 and 2003; Moreira and Netz 2000 and 2001; Messina and others 2001; Levin 2002; Naji and others 2005; Naji and Netz 2005; Jönsson and others 2005; Hsiao and Luijten 2006; Gutiérrez-Valladares and others 2011.
- According to PubMed, this is what the abstracts say of [Bloomfield 1997](https://doi.org/10.1002/(SICI)1097-0282(1997)44:3%3C269::AID-BIP6%3E3.0.CO;2-T), [Sader and Chan 1999](https://doi.org/10.1006/jcis.1999.6131), [Moreira and Netz 2001](https://doi.org/10.1103/PhysRevLett.87.078301), [Jönsson and others 2005](https://doi.org/10.1021/la051048z), and [Hsiao and Luijten 2006](https://doi.org/10.1103/PhysRevLett.97.148301). For the first two and for Jönsson and others, only the abstract was read. For the others there is a preprint.
- **Only looked up**: Gouy, Chapman, Debye and Hückel, Bjerrum, Fuoss and others, Alfrey and others, Metropolis and others, Lal, Kosterlitz and Thouless, Henderson and others 1979, Gordon and Valleau, Neu, Netz 2001, Grosberg and others, Wales and Ulker. The same holds for the papers on sums that the comments of the engine name: Ewald, Parry, and de Leeuw and Perram.

## What was not tested

- **Older tables.** Those of Card and Valleau (1970), Valleau and others (1980), Guldbrand and others (1984), and Stevens and Kremer (1995) are not free to read. They were not used.
- **The chain and the two rods** were not compared with published numbers. The papers use other models: soft balls, other springs, rods made of balls. Only the NumPy script confirms them, and for a chain of 12 beads.
- **The overcharged sphere** was not compared with published numbers at a finite temperature.
- **Forces of the ions on drawn shapes** are not measured, and the page does not show any.
- **Forces on shapes that nearly touch** are less exact. The page shows them without an error.
- **Other browsers.** Only the browser inside the Claude app was used. Firefox and Safari were not tried, and neither was a real phone.
- **Real solutions.** Nothing was compared with an experiment.
