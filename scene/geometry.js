import * as THREE from "../vendor/three.module.min.js";

const CREASE = Math.cos(0.7);

export function makeProfile(points) {
  const steps = points.slice(1).map(([o, y], i) => {
    const [fromO, fromY] = points[i];
    const length = Math.hypot(o - fromO, y - fromY);
    return { length, nx: (fromY - y) / length, ny: (o - fromO) / length };
  });
  const rows = [];
  let along = 0;
  points.forEach(([o, y], i) => {
    const before = steps[i - 1] ?? steps[i];
    const after = steps[i] ?? steps[i - 1];
    if (i > 0) along += before.length;
    const row = (nx, ny) => {
      const size = Math.hypot(nx, ny);
      rows.push({ o, y, along, nx: nx / size, ny: ny / size });
    };
    if (before.nx * after.nx + before.ny * after.ny < CREASE) {
      row(before.nx, before.ny);
      row(after.nx, after.ny);
    } else {
      row(before.nx + after.nx, before.ny + after.ny);
    }
  });
  return rows;
}

export function skin(rows, cap) {
  const width = rows[0].length;
  const position = [];
  const normal = [];
  const uv = [];
  const index = [];
  for (const row of rows) {
    for (const v of row) {
      position.push(v.x, v.y, v.z);
      normal.push(v.nx, v.ny, v.nz);
      uv.push(v.u, v.v);
    }
  }
  const at = (i, target) => target.fromArray(position, i * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const triangle = (i, j, k) => {
    at(i, a);
    b.copy(at(j, b)).sub(a);
    c.copy(at(k, c)).sub(a);
    b.cross(c);
    if (b.lengthSq() < 1e-16) return;
    n.fromArray(normal, i * 3).add(c.fromArray(normal, k * 3));
    if (b.dot(n) >= 0) index.push(i, j, k);
    else index.push(i, k, j);
  };
  for (let r = 0; r < rows.length - 1; r++) {
    for (let i = 0; i < width; i++) {
      const next = (i + 1) % width;
      const p = r * width + i;
      const q = r * width + next;
      triangle(p, q, p + width);
      triangle(q, q + width, p + width);
    }
  }
  for (const [rowIndex, ny] of cap) {
    const row = rows[rowIndex];
    const middle = position.length / 3;
    const mean = (key) => row.reduce((sum, v) => sum + v[key], 0) / width;
    position.push(mean("x"), mean("y"), mean("z"));
    normal.push(0, ny, 0);
    uv.push(mean("u"), mean("v"));
    for (let i = 0; i < width; i++) {
      triangle(
        middle,
        rowIndex * width + i,
        rowIndex * width + ((i + 1) % width),
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(position, 3),
  );
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

export function sweepSquare({
  half,
  radius,
  profile,
  span,
  x = 0,
  z = 0,
  filled = false,
  unroll = 0,
}) {
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  const inner = half - radius;
  const rows = profile.map((row) =>
    corners.flatMap(([sx, sz], k) =>
      Array.from({ length: 9 }, (_, i) => {
        const angle = ((k + i / 8) * Math.PI) / 2;
        const dx = Math.cos(angle);
        const dz = Math.sin(angle);
        const out = radius + row.o;
        const flat = radius + (unroll ? row.along - unroll : row.o);
        return {
          x: x + sx * inner + dx * out,
          y: row.y,
          z: z + sz * inner + dz * out,
          nx: dx * row.nx,
          ny: row.ny,
          nz: dz * row.nx,
          u: (x + sx * inner + dx * flat) / span + 0.5,
          v: (z + sz * inner + dz * flat) / span + 0.5,
        };
      }),
    ),
  );
  return skin(rows, filled ? [[0, 1]] : []);
}

export function merge(geometries) {
  const merged = new THREE.BufferGeometry();
  for (const [name, size] of [
    ["position", 3],
    ["normal", 3],
    ["uv", 2],
  ]) {
    merged.setAttribute(
      name,
      new THREE.Float32BufferAttribute(
        geometries.flatMap((g) => Array.from(g.getAttribute(name).array)),
        size,
      ),
    );
  }
  let start = 0;
  merged.setIndex(
    geometries.flatMap((g) => {
      const count = g.getAttribute("position").count;
      const from = start;
      start += count;
      return g.index
        ? Array.from(g.index.array, (i) => i + from)
        : Array.from({ length: count }, (_, i) => i + from);
    }),
  );
  geometries.forEach((g) => g.dispose());
  return merged;
}
