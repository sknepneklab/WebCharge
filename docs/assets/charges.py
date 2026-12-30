"""Ions around something charged, with NumPy only. Reads the numbers that Charge Explorer saves for Python.

    python charges.py numbers.json [sweeps] [table.csv]

It adds up the energy of the ions once more, solves the Poisson-Boltzmann equation, moves the ions for this number of sweeps with the
rule of Metropolis, and compares all of it with the page. With a third argument it also writes a table: the mean number of ions in
each bin, from this script and from the page, and from both solutions of the equation.

Everything is written down here once more, in another way than in the engine of the page:

- Copies of a periodic box are added up one by one, as they are, and the far ones are replaced by a smooth line or plane of charge
  (formula of Euler and Maclaurin). The engine uses sums that converge quickly. For a cube, this script uses the sum of Ewald as the
  engine does, but with another split.
- The Poisson-Boltzmann equation is solved with polynomials (Chebyshev) and not on a grid of small steps. This is for a wall, two
  plates, a rod and a sphere. It is not for two rods and for drawn shapes.
- The ions move only one at a time, or a chain turns around one of its beads. There are no moves of groups. So this is slow if
  charges hold each other strongly.

So this is also a check, and a place to start from for a model of your own. Lengths are in nm, charges in units of e, energies in kT.
The Bjerrum length l is the only place where temperature and solvent come in.
"""

import json
import math
import sys

import numpy as np

PI = np.pi
PLANES, RODS = ("wall", "plates"), ("rod", "rods", "drawn")
erfc = np.vectorize(math.erfc, otypes=[float])


# ---------------------------------------------------------------------------- the energy of two charges 1, with all their copies

def open_space(dx, dy, dz, length=None):
    return 1 / np.sqrt(dx * dx + dy * dy + dz * dz)


def line(dx, dy, dz, length, copies=12, own=True):
    """Copies along z. Far away this is -2 ln(rho / length) / length. own=False leaves out 1/r of the nearest one."""
    rho2, z = np.asarray((dx * dx + dy * dy) / length**2)[..., None], np.asarray(dz / length - np.round(dz / length))[..., None]
    n = np.arange(-copies, copies + 1)
    if not own:
        n = n[n != 0]
    end = copies + 0.5
    total = (1 / np.sqrt(rho2 + (z + n) ** 2)).sum(-1)
    for far in (end + z[..., 0], end - z[..., 0]):                          # beyond the last copy: a smooth line, and its first correction
        r = np.sqrt(rho2[..., 0] + far**2)
        total = total - np.log(far + r) - far / r**3 / 24
    return total / length


def square(x, y, z, a):
    """Potential of a square with the charge 1 for each area and corners at +-a, and the flow of its field through the four sides"""
    potential = flow = 0
    for sx in (-1, 1):
        for sy in (-1, 1):
            u, v = a - sx * x, a - sy * y
            r = np.sqrt(u * u + v * v + z * z)
            potential = potential + u * np.log(v + r) + v * np.log(u + r) - z * np.arctan2(u * v, z * r)
            potential = potential - 0.5 * u * np.log(u * u + z * z) - 0.5 * v * np.log(v * v + z * z)
            flow = flow + u * v / ((u * u + z * z) * r) + u * v / ((v * v + z * z) * r)
    return potential, flow


def sheet(dx, dy, dz, length, copies=8, own=True):
    """Copies along x and y. Far away this is -2 pi |z| / length^2."""
    x, y, z = np.asarray(dx / length - np.round(dx / length)), np.asarray(dy / length - np.round(dy / length)), np.abs(dz / length)
    n = np.arange(-copies, copies + 1)
    nx, ny = [k.ravel() for k in np.meshgrid(n, n)]
    if not own:
        nx, ny = nx[(nx != 0) | (ny != 0)], ny[(nx != 0) | (ny != 0)]
    total = (1 / np.sqrt((x[..., None] + nx) ** 2 + (y[..., None] + ny) ** 2 + np.asarray(z)[..., None] ** 2)).sum(-1)
    near, flow = square(x, y, z, copies + 0.5)
    return (total - near - 2 * PI * z - flow / 24) / length


def cube(dx, dy, dz, length, own=True, split=6.5, waves=11):
    """Copies in all three directions, with a mean potential of 0 (Ewald)"""
    d = np.stack([np.asarray(v / length - np.round(v / length)) for v in (dx, dy, dz)], -1)
    total = np.full(d.shape[:-1], -PI / split**2)
    for n in np.stack(np.meshgrid(*[[-1, 0, 1]] * 3), -1).reshape(-1, 3):
        r = np.sqrt(((d + n) ** 2).sum(-1))
        if own or n.any():
            total = total + erfc(split * r) / r
        else:                                                                # what is left of erfc(s r) / r without 1 / r
            small = np.maximum(r, 1e-6)
            total = total + (erfc(split * small) - 1) / small
    k = np.stack(np.meshgrid(*[np.arange(-waves, waves + 1)] * 3), -1).reshape(-1, 3)
    k = k[(k**2).sum(1) > 0]
    k = k[(k[:, 0] > 0) | ((k[:, 0] == 0) & ((k[:, 1] > 0) | ((k[:, 1] == 0) & (k[:, 2] > 0))))]            # one of k and -k
    k2 = (k**2).sum(1)
    k, k2 = k[PI**2 * k2 / split**2 < 32], k2[PI**2 * k2 / split**2 < 32]
    return (total + np.cos(2 * PI * d @ k.T) @ (2 * np.exp(-PI**2 * k2 / split**2) / (PI * k2))) / length


# --------------------------------------------------------------------------------------------------------------- the system

class System:
    def __init__(self, data):
        self.__dict__.update({name: data[name] for name in ("kind", "ion_size", "alone", "ions", "charge", "radius", "cell", "length", "gap", "beads", "bond", "spring", "shapes", "box")})
        self.l = data["bjerrum_length"]
        self.places = np.array(data["places"], float).reshape(-1, 3)
        self.q = np.array([self.charge] * self.beads + [z for z, n in self.ions for _ in range(n)], float)
        self.sort = np.array([-1] * self.beads + [k for k, (_, n) in enumerate(self.ions) for _ in range(n)])
        self.pair = sheet if self.kind in PLANES else line if self.kind in RODS else cube if self.kind == "salt" else open_space
        self.sizes = {"copies": 3} if self.pair in (line, sheet) else {}
        if self.kind == "drawn":
            self.smear()
        self.random = np.random.default_rng(1)
        self.edges = np.array((data.get("profile") or {}).get("edges", []), float)
        self.clear()

    def clear(self):
        self.counts, self.samples, self.energies = np.zeros((len(self.ions), max(0, len(self.edges) - 1))), 0, []

    # ------------------------------------------------------------------------------------------------- what is charged

    def outline(self, x, y):
        """How far a place is from the lines of the drawn shapes, without their thickness: one row for each shape"""
        rows = []
        for shape in self.shapes:
            p = np.array(shape["points"], float).reshape(-1, 2)
            a, b = (p[:-1], p[1:]) if len(p) > 1 else (p, p)
            way = b - a
            t = np.clip(((x[..., None] - a[:, 0]) * way[:, 0] + (y[..., None] - a[:, 1]) * way[:, 1]) / np.maximum(1e-30, (way**2).sum(1)), 0, 1)
            rows.append(np.hypot(x[..., None] - a[:, 0] - t * way[:, 0], y[..., None] - a[:, 1] - t * way[:, 1]).min(-1))
        return np.array(rows)

    def smear(self, n=700):
        """Put the charge of drawn shapes on their edges, as many small lines of charge."""
        c = (np.arange(n) + 0.5) / n * self.box - self.box / 2
        x, y = np.meshgrid(c, c)
        h, spots = self.box / n, []
        for shape, away in zip(self.shapes, self.outline(x, y)):
            edge = np.clip(1 - np.abs(away - shape["radius"]) / h, 0, None) / h                              # its integral over the plane is the length of the edge
            some = edge > 0
            spots.append(np.stack([x[some], y[some], edge[some] * h * h * shape["value"]]))
        self.spots = np.concatenate(spots, 1)

    def outside(self, x, y, z):
        """The potential of what is charged, for a charge 1, in kT"""
        l, c, h = self.l, self.charge, self.gap / 2
        if self.kind == "wall":
            return -2 * PI * l * c * z
        if self.kind == "plates":
            return np.full(np.shape(x), -2 * PI * l * c * self.cell)
        if self.kind == "rod":
            return -2 * l * c * np.log(np.hypot(x, y))
        if self.kind == "rods":
            return -2 * l * c * (np.log(np.hypot(x - h, y)) + np.log(np.hypot(x + h, y)))
        if self.kind in ("sphere", "pair"):
            return l * c / np.sqrt(x * x + y * y + z * z)
        if self.kind == "drawn":
            sx, sy, line_charge = self.spots
            return -l * (line_charge * np.log((np.asarray(x)[..., None] - sx) ** 2 + (np.asarray(y)[..., None] - sy) ** 2)).sum(-1)
        return np.zeros(np.shape(x))

    def inside(self, x, y, z):
        a, c, h = self.radius, self.cell, self.gap / 2
        if self.kind in PLANES:
            return (z >= 0) & (z <= c)
        if self.kind in ("rod", "rods"):
            r = np.hypot(x, y) if self.kind == "rod" else np.minimum(np.hypot(x - h, y), np.hypot(x + h, y))
            return (r >= a) & (np.hypot(x, y) <= c)
        if self.kind == "salt":
            return np.full(np.shape(x), True)
        if self.kind == "drawn":
            free = (self.outline(np.asarray(x), np.asarray(y)) >= np.array([s["radius"] for s in self.shapes]).reshape(-1, *[1] * np.ndim(x))).all(0)
            return free & (np.maximum(np.abs(x), np.abs(y)) <= self.box / 2)
        r = np.sqrt(x * x + y * y + z * z)
        return (r >= a) & (r <= c)

    # -------------------------------------------------------------------------------------------------------- the energy

    def energy(self):
        """All pairs, with all copies, and what is charged. Constants as on the page"""
        p, q, l = self.places, self.q, self.l
        i, j = np.triu_indices(len(q), 1)
        total = (q * self.outside(*p.T)).sum()
        if not self.alone and len(i):
            more = {"copies": 24} if self.pair is line else {"copies": 14} if self.pair is sheet else {}
            for part in np.array_split(np.arange(len(i)), max(1, len(i) // 2000)):
                total += l * (q[i[part]] * q[j[part]] * self.pair(*(p[i[part]] - p[j[part]]).T, self.length, **more)).sum()
        if self.kind == "salt":
            total += 0.5 * l * (q**2).sum() * float(cube(*np.zeros((3, 1)), self.length, own=False)[0])
        if self.kind == "plates":
            total -= 2 * PI * l * self.charge**2 * self.length**2 * self.cell
        if self.kind == "rods":
            total -= 2 * l * self.charge**2 * self.length * np.log(self.gap)
        if self.beads:
            total += 0.5 * self.spring * ((np.linalg.norm(np.diff(p[:self.beads], axis=0), axis=1) - self.bond) ** 2).sum()
        return total

    # ------------------------------------------------------------------------------------------------------- Monte Carlo

    def seen(self, where, others):
        """The sum of q / r over other charges, seen from each of these places. Infinite if a ball is in the way"""
        d = where[:, None] - self.places[others]
        if self.pair is cube:
            d = d - self.length * np.round(d / self.length)
        elif self.pair is line:
            d[..., 2] -= self.length * np.round(d[..., 2] / self.length)
        elif self.pair is sheet:
            d[..., :2] -= self.length * np.round(d[..., :2] / self.length)
        if self.ion_size and ((d**2).sum(-1) < self.ion_size**2).any():
            return np.inf
        if self.pair is cube:
            u = np.abs(d) / self.length * 2 * (len(self.table) - 1)                                          # the smooth rest from a table
            i = np.minimum(u.astype(int), len(self.table) - 2)
            f = u - i
            phi = 1 / np.sqrt((d**2).sum(-1))
            for corner in np.ndindex(2, 2, 2):
                phi = phi + np.prod(np.where(corner, f, 1 - f), -1) * self.table[tuple(np.moveaxis(i + corner, -1, 0))]
        else:
            phi = self.pair(d[..., 0], d[..., 1], d[..., 2], self.length, **self.sizes)
        return (phi * self.q[others]).sum(1)

    def run(self, sweeps, measure=True):
        n, beads, middle = len(self.q), self.beads, self.beads // 2
        if self.pair is cube and not hasattr(self, "table"):
            c = np.linspace(0, 0.5, 21) * self.length
            self.table = np.stack([cube(*np.meshgrid([x], c, c, indexing="ij"), self.length, own=False)[0] for x in c])
        most = 0.5 * self.length if self.kind == "salt" else self.box or self.cell
        least = 0.03 * min(1.0, most)
        every, energy = np.arange(n), self.energy()
        for _ in range(sweeps):
            for i in self.random.integers(n, size=n):
                if beads and i == middle:
                    continue
                old, group = self.places[i].copy(), np.array([i])
                if i < beads and self.random.random() < 0.3:                 # turn the end of the chain around a bead
                    group = np.arange(i + 1, beads) if i > middle else np.arange(0, i)
                    if not len(group):
                        continue
                    axis, angle = self.random.normal(size=3), self.random.uniform(-PI, PI) * self.random.random() ** 2
                    axis /= np.linalg.norm(axis)
                    d = self.places[group] - old
                    new = old + d * np.cos(angle) + np.cross(axis, d) * np.sin(angle) + np.outer(d @ axis, axis) * (1 - np.cos(angle))
                else:                                                        # steps of any size, from very small to the whole cell
                    step = 0.1 * self.bond if i < beads else most * (least / most) ** self.random.random()
                    new = old[None] + self.random.uniform(-step, step, 3)
                    if self.kind in ("wall", "plates") and new[0, 2] < 0:
                        new[0, 2] *= -1
                if not self.inside(*new.T).all():
                    continue
                others = np.delete(every, group)
                cost = (self.q[group] * (self.outside(*new.T) - self.outside(*self.places[group].T))).sum()
                if not self.alone and len(others):
                    after = self.seen(new, others)
                    if np.isinf(after).any():
                        continue
                    cost += self.l * (self.q[group] * (after - self.seen(self.places[group], others))).sum()
                before = self.places[group].copy()
                if i < beads:
                    springs = lambda: 0.5 * self.spring * ((np.linalg.norm(np.diff(self.places[:beads], axis=0), axis=1) - self.bond) ** 2).sum()
                    cost -= springs()
                    self.places[group] = new
                    cost += springs()
                if cost <= 0 or self.random.random() < np.exp(-cost):
                    self.places[group] = new
                    energy += cost
                else:
                    self.places[group] = before
            if measure:
                self.measure(energy)
        return energy

    def measure(self, energy):
        self.energies.append(energy)
        self.samples += 1
        if self.kind in ("salt", "chain", "drawn") or not len(self.edges):
            return
        x, y, z = self.places.T
        r = z if self.kind in PLANES else np.hypot(x, y) if self.kind == "rod" else np.sqrt(x * x + y * y + z * z)
        if self.kind == "rods":
            r = np.minimum(np.hypot(x - self.gap / 2, y), np.hypot(x + self.gap / 2, y)) - self.radius
        for k in range(len(self.ions)):
            self.counts[k] += np.histogram(np.clip(r[self.sort == k], self.edges[0], self.edges[-1]), self.edges)[0]


# ------------------------------------------------------------------------------------------- the Poisson-Boltzmann equation

class Cloud:
    """A smooth cloud with a given number of ions, around a wall, a rod or a sphere or between two plates.

    The potential is a polynomial in t, and the distance is r = a + w (e^(s t) - 1), so that there are many points at the surface."""

    def __init__(self, system, degree=90):
        s, l = system, system.l
        self.shape = shape = {"wall": 0, "plates": 0, "rod": 1}.get(s.kind, 2)
        a, b = (0.0, s.cell) if shape == 0 else (s.radius, s.cell)
        area = s.length**2 if shape == 0 else 2 * PI * s.length if shape == 1 else 4 * PI                     # times r^shape
        field = [4 * PI, 2 / a if a else 0, 1 / a**2 if a else 0][shape] * l * -s.charge                      # slope of the potential at a
        if s.alone and shape == 0:
            field /= 2                                                       # the other half comes from the ions, which are all on one side
        z, amount = np.array(s.ions, float).T
        width = min(0.5 * (b - a), 2 / max(1e-9, abs(field) * np.abs(z).max()))
        both = s.kind == "plates"
        x = np.cos(PI * np.arange(degree + 1) / degree)[::-1]
        c = np.where((np.arange(degree + 1) % degree) == 0, 2.0, 1.0) * (-1.0) ** np.arange(degree + 1)
        gaps = x[:, None] - x + np.eye(degree + 1)
        slope = np.outer(c, 1 / c) / gaps                                                                     # derivative at the points
        slope -= np.diag(slope.sum(1))
        self.weight = (-1.0) ** np.arange(degree + 1) * np.where((np.arange(degree + 1) % degree) == 0, 0.5, 1.0)
        if both:                                                                                              # points at both plates
            r = b / 2 * (1 + x)
            stretch = np.full(degree + 1, b / 2)
        else:
            grow = np.log(1 + (b - a) / width)
            r, stretch = a + width * (np.exp(grow * (x + 1) / 2) - 1), width * grow / 2 * np.exp(grow * (x + 1) / 2)
        self.x, self.r = x, r
        self.to_x = (lambda v: 2 * v / b - 1) if both else (lambda v: 2 * np.log(1 + (v - a) / width) / grow - 1)
        d = slope / stretch[:, None]
        room = area * r**shape
        self.sums = np.zeros((degree + 1, degree + 1))                                                        # integral from a to each point
        self.sums[1:, 1:] = np.linalg.inv(slope[1:, 1:])
        self.sums[1:, 0] = -self.sums[1:, 1:] @ slope[1:, 0] * 0                                              # the first point has nearly no weight
        part = self.sums * (stretch * room)
        whole = part[-1]
        laplace = (d @ (room[:, None] * d)) / room[:, None]
        # Unknown: the potential at the points, and the logarithm of a concentration for each kind of ion
        n, kinds, psi, logs = degree + 1, len(z), np.zeros(degree + 1), np.log(amount / whole.sum())
        push = 0 if s.alone else 4 * PI * l
        for self.steps in range(400):
            ions = np.exp(logs[:, None] - z[:, None] * psi)
            rest = np.concatenate([laplace @ psi + push * z @ ions, ions @ whole / amount - 1])
            m = np.zeros((n + kinds, n + kinds))
            m[:n, :n] = laplace - np.diag(push * z**2 @ ions)
            m[:n, n:] = push * (z[:, None] * ions).T
            m[n:, :n] = -z[:, None] * ions * whole / amount[:, None]
            m[n:, n:] = np.diag(ions @ whole / amount)
            m[0], rest[0] = np.concatenate([d[0], np.zeros(kinds)]), d[0] @ psi - field
            m[n - 1], rest[n - 1] = 0, psi[-1]                                                                # the potential is 0 at the end
            m[n - 1, n - 1] = 1
            move = np.linalg.solve(m, -rest)
            size = np.abs(move).max()
            psi, logs = psi + min(1, 1.5 / size) * move[:n], logs + min(1, 1.5 / size) * move[n:]
            if size < 1e-9:
                break
        self.potential, self.density = psi, np.exp(logs[:, None] - z[:, None] * psi)
        self.inside = self.density @ part.T
        self.pressure = self.density[:, -1].sum() - (2 * PI * l * s.charge**2 if both else 0)

    def at(self, values, r):
        """The polynomial through these values, at any distance"""
        gap = np.subtract.outer(self.to_x(np.asarray(r, float)), self.x)
        gap[np.abs(gap) < 1e-14] = 1e-14
        f = self.weight / gap
        return f @ values / f.sum(-1)

    def counts(self, edges):
        return np.array([np.diff(self.at(row, edges)) for row in self.inside])


def load(source):
    if isinstance(source, str):
        with open(source) as file:
            source = json.load(file)
    if source.get("format") != "webcharge-python":
        raise SystemExit("This is not a file that Charge Explorer has saved for Python.")
    return System(source)


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    with open(sys.argv[1]) as file:
        data = json.load(file)
    system, sweeps = load(data), max(20, int(sys.argv[2])) if len(sys.argv) > 2 else 1000
    print(f"{system.kind}: {len(system.q)} charges, Bjerrum length {system.l:.4f} nm")
    print(f"energy of the ions: {system.energy():.4f} kT here, {data['energy']:.4f} kT on the page")
    columns = {}
    if system.kind in ("wall", "plates", "rod", "sphere", "pair"):
        cloud = Cloud(system)
        print(f"Poisson-Boltzmann, {'pressure' if system.shape_is_flat else 'concentration at the end of the cell'}: {cloud.pressure:.6g} per nm^3")
        columns["pb_here"] = cloud.counts(system.edges)
    system.run(sweeps // 4, measure=False)
    system.run(sweeps)
    e, error = np.array(system.energies), 0
    for parts in (5, 10, 20):                                                # neighbouring values depend on each other, so take long parts
        blocks = e[: len(e) // parts * parts].reshape(parts, -1).mean(1) if len(e) >= parts else e
        error = max(error, blocks.std(ddof=1) / np.sqrt(len(blocks)))
    print(f"mean energy after {sweeps} sweeps: {e.mean():.3f} +- {error:.3f} kT here" + (f", {data['averages']['energy'][0]:.3f} kT on the page" if "energy" in data["averages"] else ""))
    if sweeps < 1000:
        print("(With few sweeps the ions still remember where they started, and the error looks too small. 2000 sweeps are better.)")
    profile = data.get("profile") or {}
    if len(sys.argv) > 3 and profile and system.counts.any():
        shape = system.counts.shape
        columns["ions_here"], columns["ions_page"] = system.counts / system.samples, np.reshape(profile["ions"], shape)
        if profile["pb"]:
            columns["pb_page"] = np.reshape(profile["pb"], shape)
        names = [f"{name}_z{z}" for name in columns for z, _ in system.ions]
        table = np.column_stack([system.edges[:-1], system.edges[1:], *[row for values in columns.values() for row in values]])
        np.savetxt(sys.argv[3], table, fmt="%.7g", delimiter=",", header=",".join(["from_nm", "to_nm", *names]), comments="")
        print(f"wrote {sys.argv[3]}")


System.shape_is_flat = property(lambda self: self.kind in PLANES)

if __name__ == "__main__":
    main()
