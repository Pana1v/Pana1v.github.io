// Geometry for cloud.ts: the warehouse as boxes and cylinders, its solids and surface lines, and exact ray casting against both.
import { cos, hash, hypot, max, min, range, sin, sqrt, TAU, type V3 } from '../kit';

/** box: half sizes and yaw. cylinder (upright): r > 0, hz is half the height */
export interface Prim { x: number; y: number; z: number; hx: number; hy: number; hz: number; c: number; s: number; r: number }
export type Seg = [V3, V3, number]; // ends, alpha
/** a primitive to draw: its grey, and whether it is a cylinder lying along y (wheels) */
export interface Part { p: Prim; tone: number; lying?: boolean }

/** distance along a unit ray to the primitive, or Infinity. Rays that start inside go through. */
export function hit(p: Prim, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
  const x = ox - p.x, y = oy - p.y, z = oz - p.z;
  if (p.r) {
    const a = dx * dx + dy * dy, b = x * dx + y * dy, q = x * x + y * y - p.r * p.r, disc = b * b - a * q; if (disc < 0 || a < 1e-9) return Infinity;
    let t = (-b - sqrt(disc)) / a; if (t > 1e-4 && Math.abs(z + t * dz) <= p.hz) return t;
    if (q > 0 && dz !== 0) { t = ((dz < 0 ? p.hz : -p.hz) - z) / dz; if (t > 1e-4 && hypot(x + t * dx, y + t * dy) <= p.r) return t; } // end caps
    return Infinity;
  }
  const lx = x * p.c + y * p.s, ly = -x * p.s + y * p.c, ex = dx * p.c + dy * p.s, ey = -dx * p.s + dy * p.c; let a = -Infinity, b = Infinity;
  for (const [o, d, h] of [[lx, ex, p.hx], [ly, ey, p.hy], [z, dz, p.hz]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return Infinity; continue; }
    const t0 = (-h - o) / d, t1 = (h - o) / d; a = max(a, min(t0, t1)); b = min(b, max(t0, t1));
  }
  return a > 1e-4 && a <= b ? a : Infinity;
}

export const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0): Prim => ({ x, y, z, hx: sx / 2, hy: sy / 2, hz: sz / 2, c: cos(yaw), s: sin(yaw), r: 0 });
export const drum = (x: number, y: number, z: number, r: number, h: number): Prim => ({ x, y, z, hx: r, hy: r, hz: h / 2, c: 1, s: 0, r });

export function warehouse() {
  const prims: Prim[] = [], segs: Seg[] = [], parts: Part[] = [];
  const line = (a: V3, b: V3, alpha = 0.2) => segs.push([a, b, alpha]);
  const show = (p: Prim, tone: number) => { parts.push({ p, tone }); return (i: number, j: number, k: number): V3 => [p.x + i * p.hx * p.c - j * p.hy * p.s, p.y + i * p.hx * p.s + j * p.hy * p.c, p.z + k * p.hz]; };
  const solid = (p: Prim, tone = 0.2) => { prims.push(p); return show(p, tone); };
  const circle = (x: number, y: number, z: number, r: number, alpha: number, upright = false) => range(20, (i) => {
    const q = (k: number): V3 => upright ? [x + r * cos((k / 20) * TAU), y, z + r * sin((k / 20) * TAU)] : [x + r * cos((k / 20) * TAU), y + r * sin((k / 20) * TAU), z]; line(q(i), q(i + 1), alpha);
  });
  const barrel = (x: number, y: number, r: number, h: number, ribs: number[], alpha = 0.22) => {
    solid(drum(x, y, h / 2, r, h), alpha); for (const z of ribs) show(drum(x, y, z * h, r + 0.006, 0.02), alpha + 0.06);
  };
  /** cardboard box with its tape and label */
  const carton = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0) => {
    const P = solid(box(x, y, z + sz / 2, sx, sy, sz, yaw), 0.24); line(P(-1, 0, 1), P(1, 0, 1), 0.14); line(P(1, 0, 1), P(1, 0, 0.4), 0.14); line(P(-1, 0, 1), P(-1, 0, 0.4), 0.14);
    const l: V3[] = [P(0.35, -1, 0.1), P(0.8, -1, 0.1), P(0.8, -1, -0.5), P(0.35, -1, -0.5)]; l.forEach((a, i) => line(a, l[(i + 1) % 4], 0.14));
  };
  const pallet = (x: number, y: number, z: number, yaw = 0) => {
    prims.push(box(x, y, z + 0.05, 0.72, 0.56, 0.1, yaw)); const c = cos(yaw), s = sin(yaw), at = (a: number, b: number) => [x + a * c - b * s, y + a * s + b * c] as const;
    for (const v of range(7, (i) => -0.33 + i * 0.11)) show(box(...at(v, 0), z + 0.09, 0.08, 0.56, 0.018, yaw), 0.16);
    for (const v of [-0.24, 0, 0.24]) show(box(...at(0, v), z + 0.04, 0.72, 0.07, 0.075, yaw), 0.16);
  };

  // pallet rack along the back: uprights with braces, step beams, wire decks, cartons on three levels
  const X = [-2.4, -0.8, 0.8, 2.4], F = 1.78, B = 2.34, levels = [0.08, 0.66, 1.2];
  for (const x of X) {
    for (const y of [F, B]) { solid(box(x, y, 0.86, 0.06, 0.05, 1.72), 0.26); show(box(x, y, 0.008, 0.13, 0.11, 0.016), 0.2); for (const z of range(16, (i) => 0.1 + i * 0.1)) line([x - 0.012, y - 0.026, z], [x + 0.012, y - 0.026, z], 0.22); }
    range(5, (i) => { const z = 0.1 + i * 0.32; line([x, F, z], [x, B, z + (i % 2 ? 0 : 0.32)], 0.2); line([x, F, z], [x, B, z], 0.14); });
  }
  range(3, (bay) => levels.forEach((z, l) => {
    const a = X[bay], m = a + 0.8; for (const y of [F, B]) solid(box(m, y, z - 0.035, 1.54, 0.04, 0.07), 0.24);
    range(15, (i) => line([a + 0.1 + i * 0.1, F, z], [a + 0.1 + i * 0.1, B, z], 0.07)); range(4, (i) => line([a + 0.03, F + 0.1 + i * 0.12, z], [a + 1.57, F + 0.1 + i * 0.12, z], 0.06));
    let x = a + 0.07; for (let k = 0; x < a + 1.3; k++) {
      const id = bay * 50 + l * 10 + k, sx = 0.22 + 0.24 * hash(id, 1), sz = 0.2 + 0.2 * hash(id, 2); if (x + sx > a + 1.53) break;
      if (hash(id, 3) > 0.14) { carton(x + sx / 2, F + 0.24 + 0.05 * hash(id, 4), z, sx, 0.42, sz); if (sz < 0.28 && hash(id, 5) > 0.5) carton(x + sx / 2, F + 0.22, z + sz, sx * 0.7, 0.3, 0.14); }
      x += sx + 0.05;
    }
  }));
  // left wall with two piers and a ribbed dock door: big flat faces show the skew best
  solid(box(-2.66, 0.02, 0.78, 0.08, 3.3, 1.56), 0.24); for (const y of [-0.95, 0.95]) solid(box(-2.56, y, 0.78, 0.16, 0.16, 1.56), 0.22);
  range(13, (i) => line([-2.615, -0.86, 0.1 + i * 0.1], [-2.615, 0.86, 0.1 + i * 0.1], 0.13)); range(4, (i) => line([-2.615, -0.86 + i * 0.573, 1.3], [-2.615, -0.86 + i * 0.573, 0.02], 0.1));
  // pillars, drums, loaded pallets, a stack of empty pallets
  barrel(-2.24, 1.36, 0.12, 1.7, [0.1, 0.2, 0.3, 0.96]); barrel(0.02, -0.24, 0.17, 0.52, [0.33, 0.66], 0.26); barrel(-1.98, -1.62, 0.15, 0.5, [0.33, 0.66]); barrel(-2.3, -1.45, 0.15, 0.5, [0.33, 0.66]);
  pallet(-0.95, -2.02, 0, 0.12); carton(-1.12, -2.06, 0.1, 0.3, 0.44, 0.24, 0.12); carton(-0.8, -2, 0.1, 0.28, 0.4, 0.18, 0.12);
  range(4, (i) => pallet(1.72, -1.98, i * 0.1, -0.2 + 0.05 * hash(i, 9)));
  // forklift facing the aisle: counterweight, cab, overhead guard, two-stage mast, carriage, forks
  const fx = 2.72, fy = 0.62, L = (x: number, y: number, z: number, a: number, b: number, c: number, alpha = 0.24) => solid(box(fx - x, fy - y, z, a, b, c), alpha);
  L(0, 0, 0.27, 0.66, 0.46, 0.26); L(-0.36, 0, 0.36, 0.2, 0.48, 0.5); L(-0.14, 0, 0.47, 0.26, 0.3, 0.14); L(-0.25, 0, 0.66, 0.05, 0.28, 0.3); L(0.22, 0, 0.5, 0.06, 0.4, 0.22);
  for (const y of [-0.21, 0.21]) { L(-0.3, y, 0.86, 0.03, 0.03, 0.64); L(0.2, y, 0.86, 0.03, 0.03, 0.64); L(0.4, y * 0.8, 0.74, 0.05, 0.05, 1.4, 0.3); L(0.43, y * 0.6, 0.66, 0.03, 0.035, 1.1); L(0.72, y * 0.55, 0.07, 0.5, 0.075, 0.025, 0.32); L(0.47, y * 0.55, 0.18, 0.025, 0.075, 0.24, 0.32); }
  range(6, (i) => L(-0.3 + i * 0.1, 0, 1.18, 0.03, 0.46, 0.025)); L(0.46, 0, 0.2, 0.025, 0.4, 0.05); L(0.46, 0, 0.34, 0.025, 0.4, 0.05); for (const z of [0.5, 0.95, 1.42]) L(0.4, 0, z, 0.04, 0.3, 0.04);
  for (const x of [-0.24, 0.24]) for (const y of [-0.24, 0.24]) { prims.push(box(fx - x, fy - y, 0.12, 0.2, 0.08, 0.2)); parts.push({ p: drum(fx - x, fy - y, 0.12, 0.12, 0.08), tone: 0.08, lying: true }, { p: drum(fx - x, fy - y * 1.06, 0.12, 0.06, 0.08), tone: 0.35, lying: true }); }
  for (const s of [-0.1, 0.1]) line([fx - 0.12, fy + s, 0.62], [fx - 0.2, fy + s, 0.72], 0.2); circle(fx - 0.15, fy, 0.68, 0.075, 0.24, true);
  // floor: slab joints and lane tape
  for (const v of range(7, (i) => -3.6 + i * 1.2)) { line([v, -3.4, 0.002], [v, 3, 0.002], 0.1); line([-3.6, v, 0.002], [3.6, v, 0.002], 0.1); }
  for (const s of [0, 0.05]) { line([-2.3, 1.52 + s, 0.003], [2.5, 1.52 + s, 0.003], 0.22); line([-2.3 - s, 1.52, 0.003], [-2.3 - s, -1.2, 0.003], 0.22); }
  return { prims, segs, parts };
}
