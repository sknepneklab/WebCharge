// Triangles for what is charged: walls, rods, and shapes drawn by hand. In the format of gl.js.

export class Mesh {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colours = [];
    this.triangles = [];
  }

  #corner(p, n, colour) {
    this.positions.push(...p);
    this.normals.push(...n);
    this.colours.push(colour);
    return this.colours.length - 1;
  }

  /** A flat piece with four corners, one after the other around it */
  quad(corners, normal, colour) {
    const [a, b, c, d] = corners.map((p) => this.#corner(p, normal, colour));
    this.triangles.push(a, b, c, a, c, d);
  }

  /** A box between two corners */
  box([x0, y0, z0], [x1, y1, z1], colour) {
    this.quad([[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [0, 0, -1], colour);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], colour);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], colour);
    this.quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], colour);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], colour);
    this.quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], colour);
  }

  /** A rod along z with round caps cut off flat */
  rod(x, y, radius, z0, z1, colour, n = 48) {
    const ring = Array.from({ length: n + 1 }, (_, i) => [Math.cos((2 * Math.PI * i) / n), Math.sin((2 * Math.PI * i) / n)]);
    const side = ring.map(([c, s]) => [z0, z1].map((z) => this.#corner([x + radius * c, y + radius * s, z], [c, s, 0], colour)));
    for (let i = 0; i < n; i++) this.triangles.push(side[i][0], side[i + 1][0], side[i + 1][1], side[i][0], side[i + 1][1], side[i][1]);
    for (const [z, up] of [[z0, -1], [z1, 1]]) {
      const middle = this.#corner([x, y, z], [0, 0, up], colour), rim = ring.map(([c, s]) => this.#corner([x + radius * c, y + radius * s, z], [0, 0, up], colour));
      for (let i = 0; i < n; i++) this.triangles.push(middle, ...(up > 0 ? [rim[i], rim[i + 1]] : [rim[i + 1], rim[i]]));
    }
  }

  /** The trace of a round brush, the same for every z */
  stroke({ points }, radius, z0, z1, colour) {
    const n = points.length / 2, at = (i) => [points[2 * i], points[2 * i + 1]];
    for (let i = 0; i < n; i++) this.rod(...at(i), radius, z0, z1, colour, 28);
    for (let i = 0; i + 1 < n; i++) {
      const [ax, ay] = at(i), [bx, by] = at(i + 1), l = Math.hypot(bx - ax, by - ay);
      if (l < 1e-9) continue;
      const nx = (-(by - ay) / l) * radius, ny = ((bx - ax) / l) * radius;
      for (const [z, up] of [[z0, -1], [z1, 1]]) this.quad([[ax + nx, ay + ny, z], [ax - nx, ay - ny, z], [bx - nx, by - ny, z], [bx + nx, by + ny, z]], [0, 0, up], colour);
      for (const s of [1, -1]) this.quad([[ax + s * nx, ay + s * ny, z0], [bx + s * nx, by + s * ny, z0], [bx + s * nx, by + s * ny, z1], [ax + s * nx, ay + s * ny, z1]], [(s * nx) / radius, (s * ny) / radius, 0], colour);
    }
  }

  get arrays() { return { positions: new Float32Array(this.positions), normals: new Float32Array(this.normals), colours: new Uint32Array(this.colours), triangles: new Uint32Array(this.triangles) }; }
}

/** Many lines with their colours, for Painter.drawLines */
export class Lines {
  constructor() { this.list = [];  this.tones = []; }
  add(a, b, colour) { this.list.push(...a, ...b);  this.tones.push(colour);  return this; }
  /** A circle around a point, in the plane of two directions */
  circle([x, y, z], radius, colour, u = [1, 0, 0], v = [0, 1, 0], n = 72) {
    const at = (i) => { const c = radius * Math.cos((2 * Math.PI * i) / n), s = radius * Math.sin((2 * Math.PI * i) / n);  return [x + c * u[0] + s * v[0], y + c * u[1] + s * v[1], z + c * u[2] + s * v[2]]; };
    for (let i = 0; i < n; i++) this.add(at(i), at(i + 1), colour);
    return this;
  }
  /** The edges of a box between two corners */
  frame([x0, y0, z0], [x1, y1, z1], colour) {
    for (const z of [z0, z1]) this.add([x0, y0, z], [x1, y0, z], colour).add([x1, y0, z], [x1, y1, z], colour).add([x1, y1, z], [x0, y1, z], colour).add([x0, y1, z], [x0, y0, z], colour);
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) this.add([x, y, z0], [x, y, z1], colour);
    return this;
  }
  get arrays() {
    const n = this.tones.length, a = new Float32Array(3 * n), b = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { a[3 * i + k] = this.list[6 * i + k];  b[3 * i + k] = this.list[6 * i + 3 + k]; }
    return { a, b, colour: new Uint32Array(this.tones), n };
  }
}
