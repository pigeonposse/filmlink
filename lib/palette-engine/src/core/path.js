/** path.js — rutas por el suelo que rodean muebles y personas (A* sobre una rejilla de 15 cm). */
const CELL = 0.15;

/** Puntos [[x,z]…] de `from` a `to` por zonas libres (`free(x,z)`). Si no hay camino, la recta. */
export function route(from, to, free) {
  const straight = (a, b) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.08);
    for (let i = 1; i < n; i++) if (!free(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) return false;
    return true;
  };
  if (straight(from, to)) return [from, to];
  const key = (i, j) => `${i},${j}`, at = (i, j) => [from[0] + i * CELL, from[1] + j * CELL];
  const goal = [Math.round((to[0] - from[0]) / CELL), Math.round((to[1] - from[1]) / CELL)], limit = Math.max(Math.abs(goal[0]), Math.abs(goal[1])) + 22;
  const h = (i, j) => Math.hypot(goal[0] - i, goal[1] - j);
  const open = [{ i: 0, j: 0, g: 0, f: h(0, 0), back: null }], seen = new Map([[key(0, 0), 0]]);
  let end = null;
  for (let steps = 0; open.length && steps < 9000; steps++) {
    let best = 0;
    for (let k = 1; k < open.length; k++) if (open[k].f < open[best].f) best = k;
    const n = open.splice(best, 1)[0];
    if (h(n.i, n.j) < 1.5) { end = n; break; }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const i = n.i + di, j = n.j + dj, g = n.g + Math.hypot(di, dj);
      if (Math.abs(i) > limit || Math.abs(j) > limit || (seen.get(key(i, j)) ?? Infinity) <= g || !free(...at(i, j))) continue;
      seen.set(key(i, j), g); open.push({ i, j, g, f: g + h(i, j), back: n });
    }
  }
  if (!end) return [from, to];
  const points = [to];
  for (let n = end; n.back; n = n.back) points.unshift(at(n.i, n.j));
  points.unshift(from);
  // se quitan los quiebros que sobran
  const out = [points[0]];
  for (let i = 0; i < points.length - 1;) { let k = points.length - 1; while (k > i + 1 && !straight(points[i], points[k])) k--; out.push(points[k]); i = k; }
  return out.map((p) => p.map((v) => Math.round(v * 100) / 100));
}

export const lengthOf = (path) => path.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
/** Posición y rumbo a una distancia `d` del comienzo. */
export function along(path, d) {
  let left = d;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i], len = Math.hypot(bx - ax, bz - az);
    if (left <= len || i === path.length - 1) { const k = len ? Math.min(1, left / len) : 1; return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, heading: Math.atan2(bx - ax, bz - az) }; }
    left -= len;
  }
  return { x: path[0][0], z: path[0][1], heading: 0 };
}
