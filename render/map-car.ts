// The KITTI car for scenes/map.ts: a VW Passat estate lofted from cross-sections, with the published sensor layout on its roof.
// Car frame: metres, x forward, y left, z up, origin on the ground midway along the body. Front axle x 1.40, rear axle x -1.31.
import { abs, between, clamp, cos, crease, lerp, max, min, mul, PI, range, sin, sqrt, T, TAU, THREE, type Solid, type V3, type World } from './kit';

/** smooth curve through (x, value) points sorted by x */
const curve = (p: [number, number][]) => {
  const slope = p.map((_, i) => (i && i < p.length - 1 ? (p[i + 1][1] - p[i - 1][1]) / (p[i + 1][0] - p[i - 1][0]) : 0));
  return (x: number) => { let i = 0; while (i < p.length - 2 && x > p[i + 1][0]) i++; const d = p[i + 1][0] - p[i][0], t = clamp((x - p[i][0]) / d), a = t * t * (3 - 2 * t); return p[i][1] * (1 - a) + p[i + 1][1] * a + d * t * (1 - t) * ((1 - t) * slope[i] - t * slope[i + 1]); };
};
const sill = curve([[-2.42, 0.38], [-2.2, 0.27], [-1.7, 0.21], [1.8, 0.2], [2.2, 0.22], [2.36, 0.3]]);
const belt = curve([[-2.42, 0.66], [-2.36, 0.86], [-2.25, 0.98], [-1.5, 1.0], [0, 0.96], [1, 0.93], [1.7, 0.83], [2.1, 0.73], [2.28, 0.64], [2.36, 0.54]]);
const roof = curve([[-2.42, 0.72], [-2.36, 0.93], [-2.27, 1.08], [-2.04, 1.39], [-1.8, 1.44], [-1.2, 1.48], [-0.5, 1.5], [0, 1.47], [0.28, 1.41], [0.98, 1.03], [1.25, 0.98], [1.7, 0.91], [2.1, 0.8], [2.28, 0.7], [2.36, 0.6]]);
const wide = curve([[-2.42, 0.68], [-2.36, 0.77], [-2.1, 0.86], [-1.5, 0.905], [0, 0.91], [1.5, 0.9], [2, 0.84], [2.25, 0.72], [2.36, 0.58]]);
const top = curve([[-2.42, 0.58], [-2.27, 0.64], [-2.04, 0.57], [-1.2, 0.61], [0, 0.61], [0.28, 0.6], [0.98, 0.76], [1.25, 0.76], [2, 0.66], [2.36, 0.46]]);
const AXLES = [1.4, -1.31], TYRE = 0.325, ARCH = 0.385;
export const LIDAR: V3 = [-0.55, 0, 1.73];

/** half of the cross-section at x, from the middle of the floor up over the side to the middle of the roof */
function section(x: number): [number, number][] {
  let zs = sill(x); for (const a of AXLES) if (abs(x - a) < ARCH) zs = max(zs, TYRE + sqrt(ARCH * ARCH - (x - a) ** 2));
  const zb = belt(x), w = wide(x), zr = roof(x), wr = top(x), cabin = clamp((zr - zb - 0.1) / 0.3), ze = lerp(zr - 0.025, zr - 0.07, cabin), up = (t: number) => lerp(zs, zb, t), g = (t: number): [number, number] => [lerp(w * 0.965, wr, t) + 0.025 * cabin * sin(PI * t), lerp(zb, ze, t)];
  return [[0, zs], [w * 0.8, zs], [w * 0.965, zs], [w * 0.99, up(0.25)], [w, up(0.55)], [w * 0.998, up(0.82)], [w * 0.965, zb], g(0.33), g(0.67), [wr, ze], [wr * 0.9, zr - 0.03 * cabin - 0.008], [wr * 0.55, zr - 0.006], [0, zr]];
}
/** is a point inside the car? used to cast lidar rays against the parked ones */
const GRID = range(98, (i) => { const x = -2.42 + i * 0.05; return [sill(x), belt(x), wide(x), roof(x), top(x)]; });
export function inside(x: number, y: number, z: number) {
  if (x < -2.42 || x > 2.38) return false; const [s, b, w, r, t] = GRID[min(97, Math.round((x + 2.42) / 0.05))], a = abs(y);
  if (z < s) return z > 0 && a > 0.66 && a < 0.89 && AXLES.some((c) => (x - c) ** 2 + (z - TYRE) ** 2 < TYRE * TYRE);
  return z < b ? a < w : z < r && a < lerp(w * 0.965, t, (z - b) / (r - b));
}

const WINDOWS = [[-1.98, -1.24], [-1.1, -0.24], [-0.1, 0.7]];
function shell() {
  const keys = [-2.27, -2.04, 0.28, 0.98, 2.36, ...WINDOWS.flat(), ...AXLES.flatMap((a) => range(17, (i) => a - ARCH * cos((i / 16) * PI)))];
  const xs = [...keys, ...range(61, (i) => -2.42 + i * 0.0797).filter((x) => keys.every((k) => abs(k - x) > 0.025))].sort((a, b) => a - b);
  const loop = (x: number): V3[] => { const h = section(x); return [...h.map(([y, z]): V3 => [x, -y, z]), ...h.slice(1, -1).reverse().map(([y, z]): V3 => [x, y, z])]; };
  const pos: number[] = [], look: number[] = [], tri = (l: number, ...p: V3[]) => { pos.push(...p.flat()); look.push(l, l, l); }, rows = xs.map(loop), n = rows[0].length;
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j < n; j++) {
    const k = (j + 1) % n, s = j < 12 ? j : 23 - j, x = (xs[i] + xs[i + 1]) / 2, a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][k], d = rows[i][k];
    const glass = s >= 6 && s <= 8 ? WINDOWS.some(([p, q]) => x > p && x < q) : s >= 9 && ((x > 0.28 && x < 0.98) || (x > -2.27 && x < -2.04));
    const l = s < 2 ? 0.08 : glass ? 0.07 : s >= 6 && s <= 8 && x > -1.98 && x < 0.7 ? 0.14 : 1; // floor, glass, black pillars, paint
    tri(l, a, b, c); tri(l, a, c, d);
  }
  for (const [row, flip] of [[rows[0], 0], [rows.at(-1)!, 1]] as [V3[], number][]) { const z = row.reduce((v, p) => v + p[2], 0) / n, m: V3 = [row[0][0], 0, z]; for (let j = 0; j < n; j++) { const a = row[j], b = row[(j + 1) % n]; flip ? tri(0.9, m, a, b) : tri(0.9, m, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(look), 1)); return crease(g, 0.55);
}

// ---- small parts, merged into one mesh per moving piece
type Part = [THREE.BufferGeometry, THREE.Matrix4, number];
const BOX = new THREE.BoxGeometry(1, 1, 1), BALL = new THREE.SphereGeometry(1, 18, 12), CYL = new THREE.CylinderGeometry(1, 1, 1, 32).rotateX(PI / 2);
const box = (x: number, y: number, z: number, a: number, b: number, c: number, l: number, pitch = 0, yaw = 0): Part => [BOX, T(x, y, z, 0, pitch, yaw, a, b, c), l];
const ball = (x: number, y: number, z: number, a: number, b: number, c: number, l: number): Part => [BALL, T(x, y, z, 0, 0, 0, a, b, c), l];
const rod = (a: V3, b: V3, r: number, l: number): Part => [CYL, between(a, b, r), l];
function bake(parts: Part[]) {
  const pos: number[] = [], look: number[] = [], v = new THREE.Vector3();
  for (const [g, m, l] of parts) { const f = g.index ? g.toNonIndexed() : g, p = f.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); look.push(l); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(look), 1)); return crease(g, 0.6);
}
const both = <A>(f: (s: number) => A[]) => [1, -1].flatMap(f);
function trim(): Part[] {
  return [
    // face: grille bars, badge, intake, plate, lamps
    box(2.35, 0, 0.5, 0.05, 0.62, 0.13, 0.06), ...[0.455, 0.5, 0.545].map((z) => box(2.37, 0, z, 0.03, 0.6, 0.012, 0.9)), rod([2.36, 0, 0.505], [2.395, 0, 0.505], 0.062, 1), rod([2.37, 0, 0.505], [2.4, 0, 0.505], 0.046, 0.2),
    box(2.345, 0, 0.345, 0.06, 0.86, 0.075, 0.06), ...range(7, (i) => box(2.37, -0.36 + i * 0.12, 0.345, 0.02, 0.012, 0.075, 0.5)), box(2.385, 0, 0.425, 0.015, 0.46, 0.055, 1), box(2.3, 0, 0.245, 0.12, 1.1, 0.02, 0.15),
    ...both((s): Part[] => [ball(2.12, s * 0.66, 0.655, 0.19, 0.16, 0.075, 0.25), ball(2.2, s * 0.6, 0.65, 0.12, 0.065, 0.055, 1.75), ball(2.13, s * 0.73, 0.66, 0.11, 0.05, 0.05, 1.5), rod([2.29, s * 0.52, 0.35], [2.375, s * 0.52, 0.35], 0.045, 1.3)]),
    // tail: lamps, plate, handle, bumper strip, pipes, wiper, spoiler, fin
    ...both((s): Part[] => [ball(-2.3, s * 0.69, 0.84, 0.13, 0.13, 0.1, 1.3), ball(-2.37, s * 0.52, 0.83, 0.06, 0.1, 0.06, 1.2), rod([-2.46, s * 0.45, 0.3], [-2.3, s * 0.45, 0.3], 0.035, 0.5), box(-2.35, s * 0.4, 0.47, 0.16, 0.16, 0.025, 0.4)]),
    box(-2.425, 0, 0.66, 0.02, 0.52, 0.11, 1), box(-2.41, 0, 0.75, 0.04, 0.3, 0.02, 0.5), box(-2.4, 0, 0.5, 0.08, 1.3, 0.04, 0.3), rod([-2.3, 0, 1.06], [-2.17, 0.28, 1.25], 0.008, 0.1), box(-2.09, 0, 1.415, 0.14, 1.08, 0.022, 0.95, -0.12), box(-1.86, 0, 1.475, 0.12, 0.025, 0.06, 0.2, 0.3),
    // sides: mirrors, handles, sill strip, mud flaps; windscreen wipers
    ...both((s): Part[] => [ball(0.7, s * 1.02, 1.0, 0.075, 0.115, 0.075, 1), box(0.655, s * 1.02, 1.0, 0.03, 0.17, 0.1, 0.1), rod([0.72, s * 0.86, 0.95], [0.7, s * 0.96, 0.975], 0.022, 0.3), ...[-0.04, -0.98].flatMap((x) => [box(x, s * 0.915, 0.845, 0.17, 0.035, 0.028, 1), box(x, s * 0.905, 0.84, 0.2, 0.02, 0.06, 0.25)]), box(0.05, s * 0.9, 0.3, 1.75, 0.03, 0.035, 0.25), box(0.05, s * 0.915, 0.56, 1.7, 0.02, 0.03, 0.5)]),
    rod([1.0, 0.42, 1.035], [0.73, -0.1, 1.185], 0.008, 0.1), rod([1.0, -0.2, 1.035], [0.73, -0.55, 1.15], 0.008, 0.1),
    // roof rails, cross bars, sensor plate
    ...both((s): Part[] => [rod([0.12, s * 0.575, 1.5], [-1.82, s * 0.56, 1.5], 0.016, 0.5), ...[0.1, -0.55, -1.2, -1.8].map((x) => box(x, s * 0.57, 1.465, 0.07, 0.03, 0.06, 0.3))]),
    ...[-0.24, -0.8, -1.3].flatMap((x) => [box(x, 0, 1.54, 0.055, 1.3, 0.03, 0.75), ...[0.6, -0.6].map((y) => box(x, y, 1.53, 0.08, 0.06, 0.06, 0.2))]), box(-0.53, 0, 1.562, 0.66, 0.46, 0.014, 0.55), ...[[-0.25, 0.19], [-0.25, -0.19], [-0.81, 0.19], [-0.81, -0.19]].map(([x, y]) => rod([x, y, 1.565], [x, y, 1.58], 0.014, 0.9)),
    // four cameras on their own beam: two grey, two colour, 0.54 m apart
    box(-0.28, 0, 1.6, 0.05, 0.84, 0.03, 0.85), ...[0.36, -0.36].map((y) => box(-0.28, y, 1.575, 0.04, 0.03, 0.05, 0.4)), ...[0.3, 0.24, -0.24, -0.3].flatMap((y, i): Part[] => [box(-0.27, y, 1.65, 0.075, 0.046, 0.05, i % 3 ? 0.9 : 0.3), rod([-0.235, y, 1.65], [-0.17, y, 1.65], 0.02, 0.2), rod([-0.172, y, 1.65], [-0.166, y, 1.65], 0.016, 1.4)]),
    // Velodyne foot, GPS dome, cables to the boot
    rod([-0.55, 0, 1.568], [-0.55, 0, 1.605], 0.1, 0.3), rod([-0.55, 0, 1.6], [-0.55, 0, 1.622], 0.075, 0.6), rod([-1.3, 0.3, 1.55], [-1.3, 0.3, 1.58], 0.06, 0.6), ball(-1.3, 0.3, 1.58, 0.06, 0.06, 0.03, 1),
    ...[[[-0.64, 0.03, 1.58], [-0.95, 0.1, 1.535], [-1.5, 0.06, 1.5], [-2.05, 0.12, 1.42]], [[-0.3, 0.1, 1.59], [-0.75, 0.2, 1.575], [-1.4, 0.14, 1.505], [-2.05, 0.16, 1.42]]].flatMap((c) => c.slice(1).map((p, i) => rod(c[i] as V3, p as V3, 0.009, 0.12))),
  ];
}
function wheel(): Part[] { // axis along y, outside is +y
  const d = (y0: number, y1: number, r: number, l: number) => rod([0, y0, 0], [0, y1, 0], r, l), spin = (a: number, p: Part): Part => [p[0], mul(T(0, 0, 0, 0, a), p[1]), p[2]];
  return [d(-0.1, 0.1, TYRE, 0.16), d(-0.085, 0.108, TYRE - 0.022, 0.2), ...range(40, (i) => spin((i / 40) * TAU, box(0, 0, TYRE, 0.022, 0.19, 0.008, 0.24))), d(0, 0.111, 0.232, 0.95), d(0, 0.1125, 0.214, 0.1), d(0, 0.1135, 0.15, 0.4), d(0, 0.116, 0.06, 0.95), d(0, 0.126, 0.03, 0.5),
    ...range(5, (i) => i * (TAU / 5)).flatMap((a) => [spin(a - 0.13, box(0, 0.117, 0.135, 0.026, 0.02, 0.17, 1)), spin(a + 0.13, box(0, 0.117, 0.135, 0.026, 0.02, 0.17, 1)), spin(a + PI / 5, rod([0, 0.11, 0.045], [0, 0.122, 0.045], 0.008, 0.2))])];
}
function head(): Part[] { // HDL-64E: spins about z, laser and receiver lenses face +x
  return [rod([0, 0, -0.1], [0, 0, 0.1], 0.1115, 0.75), rod([0, 0, 0.1], [0, 0, 0.112], 0.1, 0.95), box(0.085, 0, 0, 0.06, 0.15, 0.17, 0.5), ...[0.045, -0.04].flatMap((z): Part[] => [box(0.113, 0, z, 0.01, 0.12, 0.062, 0.08), rod([0.11, 0.032, z], [0.122, 0.032, z], 0.022, 1.7), rod([0.11, -0.032, z], [0.122, -0.032, z], 0.022, 1.2)]), ...range(7, (i) => box(-0.1, 0, -0.075 + i * 0.025, 0.05, 0.12, 0.008, 0.3))];
}

/** the car as a few instanced meshes; call the result with its pose every frame */
export function makeCar(w: World) {
  const body: Solid = w.solid(shell(), 1), bits = w.solid(bake(trim()), 1), tyre = w.solid(bake(wheel()), 4), top3 = w.solid(bake(head()), 1);
  // panel gaps and window trim as fine lines on the surface
  const on = (x: number, j: number, s: number): V3 => { const h = section(x), i = Math.floor(j), a = h[i], b = h[min(12, i + 1)], f = j - i; return [x, s * (lerp(a[0], b[0], f) + 0.005), lerp(a[1], b[1], f) + (j > 8 ? 0.005 : 0)]; };
  const seams = both((s): V3[][] => [...[0.78, -0.17, -1.0].map((x) => range(9, (i) => on(x, 2 + i * 0.5, s))), range(40, (i) => on(2 - i * 0.107, 5, s)), ...WINDOWS.map(([a, b]) => [...range(9, (i) => on(lerp(a, b, i / 8), 6.03, s)), ...range(9, (i) => on(lerp(b, a, i / 8), 8.97, s)), on(a, 6.03, s)]), range(12, (i) => on(1.02 + i * 0.095, 10, s)), ...AXLES.map((a) => range(17, (i): V3 => { const x = a - ARCH * cos((i / 16) * PI); return [x, s * (wide(x) * 0.965 + 0.01), TYRE + ARCH * sin((i / 16) * PI)]; }))]);
  return (m: THREE.Matrix4, roll: number, steer: number, spin: number) => {
    body.add(m, 0.86); bits.add(m, 0.86); top3.add(mul(m, T(...LIDAR, 0, 0, spin)), 0.95);
    for (const [i, x] of AXLES.entries()) for (const s of [1, -1]) tyre.add(mul(m, T(x, s * 0.775, TYRE, 0, 0, (i ? 0 : steer) + (s > 0 ? 0 : PI)), T(0, 0, 0, 0, s * roll)), 1);
    for (const p of seams) w.lines.path(p.map(([x, y, z]) => { const v = new THREE.Vector3(x, y, z).applyMatrix4(m); return [v.x, v.y, v.z]; }), 1, 0.42);
  };
}
