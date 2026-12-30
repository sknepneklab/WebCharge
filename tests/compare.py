"""Compares the engine of the page with the script for NumPy that the page offers.

    python tests/compare.py file.json          (written by tests/compare.mjs)
"""

import json
import pathlib
import sys

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "docs" / "assets"))
from charges import Cloud, load  # noqa: E402

with open(sys.argv[1]) as file:
    data = json.load(file)
bad = []


def same(what, here, page, most):
    print(f"{what}: {here:.8g} here, {page:.8g} on the page, may differ by {most:.2g}")
    if not abs(here - page) <= most:
        bad.append(what)


system, n = load(data), sum(count for _, count in data["ions"])
kind, shape = system.kind, (len(system.ions), -1)
# The energy at one moment. The engine has the copies of a charge in a table, with errors up to 5e-4 for a box and charges of size 1. They
# have either sign, so they add up as the root of the number of pairs. For drawn shapes the page has their field on a grid, and the script
# has not.
table = 5e-4 * system.l * max(z * z for z, _ in system.ions) / system.length * np.sqrt(n * (n - 1) / 2) if system.length else 0
same("energy", system.energy(), data["energy"], 0.02 * n if kind == "drawn" else 1e-3 + table)

if kind in ("pair", "wall", "plates", "rod", "sphere"):
    cloud = Cloud(system)
    here, page = cloud.counts(system.edges), np.reshape(data["profile"]["pb"], shape)
    same("largest difference in a bin, Poisson-Boltzmann, part of all ions", np.abs(here - page).max() / n, 0, 1e-4)
    same("pressure, Poisson-Boltzmann", cloud.pressure, data["pb_pressure"], 1e-3 * abs(data["pb_pressure"]) + 1e-8)

blocks, each = 10, max(1, data["script_sweeps"] // 10)
system.run(2 * each, measure=False)
means, inside = [], []
for _ in range(blocks):
    system.clear()
    system.run(each)
    means.append(np.mean(system.energies))
    inside.append(np.cumsum(system.counts, 1) / system.samples)
mean, error, (page, page_error, _) = np.mean(means), np.std(means, ddof=1) / np.sqrt(blocks), data["averages"]["energy"]
same("mean energy", mean, page, 4.5 * np.hypot(error, page_error))
same("error of the mean energy, for each ion", np.hypot(error, page_error) / n, 0, 0.06)
if system.counts.any():
    inside = np.array(inside)
    page = np.cumsum(np.reshape(data["profile"]["ions"], shape), 1)
    here, error = inside.mean(0), np.maximum(inside.std(0, ddof=1) / np.sqrt(blocks), 1e-3 * n)
    # Ions within each distance from the surface. Not one of them may be far off.
    same("largest difference of the ions inside a distance, in errors", (np.abs(here - page) / error).max(), 0, 6)
    same("largest difference of the ions inside a distance, part of all", np.abs(here - page).max() / n, 0, 0.03)
print("FAILED: " + ", ".join(bad) if bad else "ok")
sys.exit(bool(bad))
