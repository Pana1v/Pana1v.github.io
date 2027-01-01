// Three robots from Panav's jobs, for the opening scene: a greenhouse picker, a drywall finisher and a warehouse shelf carrier.
// Metres, z up, ground at 0, footprint 4 x 2.5 around the origin, made to be seen from the -y side. One loop is 12 s; u = 1 equals u = 0.
// They are about 350 px wide in the film, so nothing that matters is smaller than 2 cm.
import { arc, bake, type Build, disc, gear, hose, type P2, rect, slab, upright } from './bot-build';
import { at, atan2, clamp, cos, ease, exp, floor, fract, hash, hypot, lerp, max, min, mul, PI, range, Robot, round, sample, sin, T, TAU, THREE, type V3, type World } from './kit';

export type Draw = (m: THREE.Matrix4, u: number) => void;
type M4 = THREE.Matrix4;
const S = [-1, 1], FLIP = (x = 0, y = 0, z = 0) => mul(T(x, y, z), upright(0, 0, 0)), SIDE = (x: number, y: number, z: number) => T(x, y, z, PI / 2, 0, PI / 2); // plates standing along x, and across it
/** eased key frames [u, ...values], flat outside */
function keys(u: number, rows: number[][]): number[] {
  for (let i = 1; i < rows.length; i++) if (u < rows[i][0]) { const k = ease(rows[i - 1][0], rows[i][0], u); return rows[i].slice(1).map((v, j) => lerp(rows[i - 1][j + 1], v, k)); }
  return rows[rows.length - 1].slice(1);
}
/** value of a table that closes on itself */
const look = (a: ArrayLike<number>, u: number) => { const f = fract(u) * a.length, i = floor(f) % a.length; return lerp(a[i], a[(i + 1) % a.length], f - floor(f)); };

// ---- arm: joint angles for a list of tool poses, each solved from the one before -------------------
/** tool pose with its z axis along d and its x axis as near to `side` as it can be */
const pose = (p: V3, d: V3, side: V3) => { const z = new THREE.Vector3(...d).normalize(), y = new THREE.Vector3().crossVectors(z, new THREE.Vector3(...side)).normalize(); return new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).setPosition(...p); };
/** solve a x = b */
function gauss(a: number[][], b: number[]) {
  const n = b.length; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r; [a[i], a[p]] = [a[p], a[i]]; [b[i], b[p]] = [b[p], b[i]]; for (let r = i + 1; r < n; r++) { const k = a[r][i] / a[i][i]; for (let c = i; c < n; c++) a[r][c] -= k * a[i][c]; b[r] -= k * b[i]; } }
  for (let i = n - 1; i >= 0; i--) { for (let c = i + 1; c < n; c++) b[i] -= a[i][c] * b[c]; b[i] /= a[i][i]; } return b;
}
/** for checks: how far each solve ended from its target, and the largest joint step of each path */
export const misses: number[] = [], steps: number[] = [];
function reach(arm: Robot, start: number[], goals: M4[]) {
  let q = [...start]; const tip = (v: number[]) => arm.tool(arm.draw(T(), v)).elements;
  const err = (a: number[], g: number[]) => { const r = [0, 0, 0]; for (const k of [0, 4, 8]) { r[0] += a[k + 1] * g[k + 2] - a[k + 2] * g[k + 1]; r[1] += a[k + 2] * g[k] - a[k] * g[k + 2]; r[2] += a[k] * g[k + 1] - a[k + 1] * g[k]; } return [g[12] - a[12], g[13] - a[13], g[14] - a[14], ...r.map((v) => v * 0.15)]; };
  const solve = (g: number[], most: number) => { for (let n = 0; n < most; n++) {
    const e = err(tip(q), g); if (hypot(...e) < 1e-5) break; const J = q.map((_, j) => { const v = [...q]; v[j] += 1e-4; return err(tip(v), g).map((x, i) => (e[i] - x) / 1e-4); });
    const A = range(6, (r) => range(6, (c) => J.reduce((s, col) => s + col[r] * col[c], r === c ? 1e-5 : 0))), y = gauss(A, [...e]); q = q.map((v, j) => v + clamp(J[j].reduce((s, x, i) => s + x * y[i], 0), -0.25, 0.25));
  } const a = tip(q); return hypot(...err(a, g)) + +[0, 8].some((k) => a[k] * g[k] + a[k + 1] * g[k + 1] + a[k + 2] * g[k + 2] < 0); }; // turned right round also looks like no error
  // try several starts; keep the joint path with the smallest step between frames, counting the step from the end back to the beginning
  const first = [...goals[0].elements], step = (a: number[], b: number[]) => max(...a.map((v, j) => Math.abs(v - b[j]))); let best = { worst: 99, path: [q], miss: [9] };
  for (let k = 0, good = 0; k < 60 && good < 12 && best.worst > 0.2; k++) {
    q = start.map((v, j) => v + (k ? 3 * (hash(k, j) - 0.5) : 0)); if (solve(first, 120) > 1e-4) continue; good++; const miss: number[] = [], path = goals.map((g) => { miss.push(solve([...g.elements], 25)); return q; });
    const worst = max(...path.map((v, i) => step(v, path[(i + 1) % path.length]))) + 50 * max(...miss); if (worst < best.worst) best = { worst, path, miss };
  }
  misses.push(...best.miss); steps.push(best.worst); return best.path;
}

// ---- shared parts --------------------------------------------------------------------------------
const puck = (b: Build, x: number, y: number, z: number, r = 0.055) => { b.post(x, y, z, r, 0.024, 0.75, 24); b.post(x, y, z + 0.024, r * 0.96, 0.036, 0.1, 24); b.post(x, y, z + 0.06, r, 0.02, 0.85, 24); }; // spinning LiDAR
const stop = (b: Build, x: number, y: number, z: number) => { b.post(x, y, z, 0.03, 0.02, 0.3, 16); b.post(x, y, z + 0.02, 0.028, 0.022, 0.95, 16, 0.85); };
const hubs = (r: number, hole: number) => range(5, (k): P2[] => disc(hole, r * cos(k * TAU / 5), r * sin(k * TAU / 5)));
/** rubber wheel on a five-hole hub, its axle along y */
const tyre = (r: number, w: number, lugs: number) => (b: Build) => { b.add(slab(disc(r, 0, 0, 36), w, [disc(r * 0.66, 0, 0, 24)]), 0.16, FLIP(0, w / 2)); b.add(slab(disc(r * 0.69, 0, 0, 24), w * 0.7, hubs(r * 0.42, r * 0.15)), 0.85, FLIP(0, w * 0.35)); for (const a of range(lugs, (i) => i * TAU / lugs)) b.at(T(0, 0, 0, 0, a), () => b.box(r - 0.001, 0, 0, 0.005, w + 0.002, r * 0.12, 0.4)); };

// ---- 1. greenhouse picker --------------------------------------------------------------------------
const RAIL = { y: -0.12, half: 0.21, z: 0.075, r: 0.0255 }, ROW = 0.78, GUTTER = 0.58, TRUSS: V3 = [0.72, 0.52, 1.0], LA: V3 = [0.42, 0, 0.74], LB: V3 = [-0.47, 0, 1.13], ROOT: V3 = [0.22, 0, 0.72], BOX: V3 = [-0.24, 0, 0.385];
/** one leaflet: a folded blade along x */
const blade = (() => { const g = new THREE.BufferGeometry(), p = [[0, 0, 0], [0.35, 0.26, 0.07], [0.72, 0.19, 0.03], [1, 0, -0.1], [0.72, -0.19, 0.03], [0.35, -0.26, 0.07], [0.5, 0, 0]]; g.setAttribute('position', new THREE.Float32BufferAttribute([[0, 6, 1], [1, 6, 2], [2, 6, 3], [3, 6, 4], [4, 6, 5], [5, 6, 0]].flatMap((t) => t.flatMap((i) => p[i])), 3)); g.computeVertexNormals(); return g; })();
/** a drooping stalk with leaflets on both sides */
function leaf(b: Build, m: M4, size: number, tone: number, pairs = 2) {
  const on = (s: number): V3 => [size * s * (1 - 0.18 * s), 0, size * (0.22 * s - 0.62 * s * s)]; b.at(m, () => {
    b.tube([on(0), on(0.35), on(0.7), on(1)], 0.004, tone * 0.8, 6); for (let i = 0; i < pairs; i++) { const s = 0.34 + (0.56 * i) / pairs, p = on(s), k = size * (0.46 + 0.08 * sin(i * 2.5)); for (const q of S) b.add(blade, tone * (0.9 + 0.2 * hash(i, q + 3)), T(p[0], 0, p[2], q * 0.3, 0.5 * s, q * 1.05, k)); } const e = on(0.9); b.add(blade, tone, T(e[0], 0, e[2], 0, 0.95, 0, size * 0.55));
  });
}
function truss(b: Build) { // six tomatoes, hanging from the origin
  b.tube([[0, 0, 0], [0.004, 0, -0.05], [-0.003, 0, -0.11], [0.004, 0, -0.17]], 0.004, 0.45, 12);
  range(6, (i) => { const s = i % 2 ? 1 : -1, z = -0.05 - 0.025 * i, r = 0.036 - 0.0016 * i, x = s * (r + 0.001), y = 0.012 * sin(i * 2.1); b.ball(x, y, z, r, 0.95, r * 0.88); for (const a of range(4, (k) => k * TAU / 4)) b.add(blade, 0.25, T(x, y, z + r * 0.86, 0, 0.35, a + i, 0.034)); });
}
async function eternal(w: World, arm: Robot): Promise<Draw> {
  const spots = range(10, (i) => -1.8 + 0.4 * i), plants = range(3, (kind) => bake(w, (b) => {
    const sway = (z: number): V3 => [0.03 * sin(z * 4 + kind), 0.03 * sin(z * 3 + 2 * kind), z]; b.tube(range(9, (i) => sway(i * 0.175)), 0.01, 0.5, 30); b.rod([0, 0, 1.3], [0, 0, 1.56], 0.003, 0.7, 6);
    for (let i = 0; i < 13; i++) { const z = 0.52 + 0.073 * i, [x, y] = sway(z); leaf(b, T(x, y, z, 0, 0, i * 2.4 + kind * 1.3), 0.32 - 0.01 * i, 0.36 + 0.22 * hash(i, kind)); }
    for (const z of [0.3, 0.44]) { const a = -1.57 + 0.7 * sin(z * 20 + kind * 2), [x, y] = sway(z); b.tube([[x, y, z], [x + 0.05 * cos(a), y + 0.05 * sin(a), z + 0.012], [x + 0.09 * cos(a), y + 0.09 * sin(a), z - 0.01]], 0.005, 0.45, 8); b.at(T(x + 0.09 * cos(a), y + 0.09 * sin(a), z - 0.01, 0, 0, a), () => truss(b)); }
  }, 4)), bunch = bake(w, truss, 2);
  const house = bake(w, (b) => {
    for (const [y, z, h] of [[ROW, GUTTER - 0.1, 0.09], [-1.05, 0.13, 0.07]]) { // gutters, growing slabs, drip line
      b.add(slab([[-0.13, 0], [0.13, 0], [0.15, h], [0.138, h], [0.12, 0.012], [-0.12, 0.012], [-0.138, h], [-0.15, h]], 3.96), 0.62, SIDE(-1.98, y, z)); for (const k of range(4, (i) => -1.5 + i)) b.box(k, y, z + 0.045, 0.94, 0.19, 0.07, 0.85); b.rod([-1.95, y - 0.1, z + h + 0.03], [1.95, y - 0.1, z + h + 0.03], 0.008, 0.2, 8);
      for (const k of range(4, (i) => -1.75 + i * 1.166)) if (z > 0.3) { for (const s of S) b.rod([k, y + s * 0.09, 0], [k, y + s * 0.09, z], 0.013, 0.5, 10); b.box(k, y, z - 0.012, 0.03, 0.26, 0.02, 0.5); } else b.box(k, y, 0.065, 0.05, 0.2, 0.13, 0.4);
    }
    for (const x of spots) { b.box(x, ROW, GUTTER + 0.03, 0.1, 0.1, 0.07, 0.6); b.rod([x, ROW - 0.02, 2.16], [x, ROW + 0.02, 2.16], 0.024, 0.6, 14); }
    b.rod([-1.97, ROW, 2.19], [1.97, ROW, 2.19], 0.008, 0.9, 8); for (const x of [-1.94, 1.94]) { b.bar([x, ROW + 0.26, 0], [x, ROW + 0.26, 2.3], 0.05, 0.4); b.bar([x, ROW + 0.26, 2.22], [x, ROW - 0.1, 2.22], 0.03, 0.4); }
    range(13, (i) => { const x = -1.86 + 0.31 * i; range(5, (k) => leaf(b, T(x, -1.05, 0.2 + 0.03 * k, 0, -0.3, k * 2.4 + i), 0.16 - 0.012 * k, 0.4 + 0.14 * hash(i, k))); b.box(x, -1.05, 0.215, 0.06, 0.06, 0.05, 0.55); }); // young plants in front
    const { y, half, z, r } = RAIL; for (const s of S) { b.rod([-1.8, y + s * half, z], [1.95, y + s * half, z], r, 0.8, 18); for (const x of range(6, (i) => -1.42 + 0.66 * i)) b.rod([x, y + s * half, z], [x + 0.02, y + s * half, z], r * 1.2, 0.45, 18); } // pipe rails, also the heating loop
    b.tube([[-1.8, y - half, z], [-1.89, y - half * 0.96, z], [-1.95, y - half * 0.6, z], [-1.97, y, z], [-1.95, y + half * 0.6, z], [-1.89, y + half * 0.96, z], [-1.8, y + half, z]], r, 0.8, 30);
    for (const x of range(6, (i) => -1.6 + 0.66 * i)) { b.box(x, y, 0.008, 0.07, 0.56, 0.012, 0.45); for (const s of S) b.add(slab([[-0.04, 0], [0.04, 0], [0.026, 0.055], [-0.026, 0.055]], 0.02), 0.55, SIDE(x - 0.01, y + s * half, 0.01)); }
  });
  const wheel = bake(w, (b) => { b.add(slab(disc(0.05, 0, 0, 30), 0.05, hubs(0.03, 0.0085)), 0.6, FLIP(0, 0.025)); for (const s of S) b.add(slab(disc(0.066, 0, 0, 34), 0.008, hubs(0.034, 0.011)), 0.85, FLIP(0, s * 0.031 + 0.004)); }, 4); // flanged, rides on the pipe
  const body = bake(w, (b) => { // origin under the middle of the chassis
    b.add(slab(rect(1.02, 0.5, 0.06), 0.11), 0.88, T(0, 0, 0.245)); b.add(slab(rect(1.06, 0.53, 0.07), 0.018), 0.3, T(0, 0, 0.228)); b.add(slab(rect(0.98, 0.46, 0.05), 0.02), 0.4, T(0, 0, 0.355)); b.box(0, 0, 0.2, 0.9, 0.3, 0.06, 0.2); b.rod([0.34, -0.12, 0.15], [0.34, 0.1, 0.15], 0.035, 0.55, 22);
    for (const s of S) { b.box(0.05, s * 0.251, 0.3, 0.5, 0.004, 0.05, 0.2); for (const k of range(6, (i) => i - 2.5)) b.box(0.05 + k * 0.08, s * 0.253, 0.3, 0.018, 0.004, 0.045, 0.7); b.box(s * 0.511, 0, 0.3, 0.004, 0.3, 0.028, 1.15); b.box(s * 0.535, 0, 0.19, 0.02, 0.5, 0.04, 0.15); stop(b, s * 0.45, -0.19, 0.375);
      for (const q of S) { b.box(q * 0.34, s * 0.15, 0.17, 0.12, 0.03, 0.09, 0.45); b.rod([q * 0.34, s * 0.13, 0.15], [q * 0.34, s * 0.25, 0.15], 0.01, 0.8, 12); } }
    b.at(T(ROOT[0], 0, 0.37), () => { b.add(slab(rect(0.26, 0.26, 0.03), 0.016), 0.5); b.add(slab(rect(0.16, 0.16, 0.03), 0.31), 0.75); for (const s of S) { b.add(slab([[0, 0], [0.05, 0], [0, 0.12]], 0.01), 0.6, mul(T(s * 0.08, 0, 0.016, 0, 0, s > 0 ? 0 : PI), FLIP(0, 0.005))); b.box(0, s * 0.0805, 0.17, 0.1, 0.002, 0.2, 0.25); } b.add(slab(rect(0.19, 0.19, 0.03), 0.018), 0.45, T(0, 0, 0.325)); }); // arm pedestal
    for (const [x, , z] of [LA, LB]) { b.bar([x, 0, 0.37], [x, 0, z], 0.035); b.add(slab(rect(0.12, 0.12, 0.02), 0.012), 0.6, T(x, 0, z - 0.005)); puck(b, x, 0, z + 0.007); } b.rod([LB[0], 0, 1.21], [LB[0], 0, 1.3], 0.014, 0.3, 12); b.rod([LB[0], 0, 1.245], [LB[0], 0, 1.29], 0.0165, 1.15, 14);
    b.box(LB[0] + 0.02, 0.1, 0.43, 0.1, 0.1, 0.11, 0.3); for (const k of [-1, 0, 1]) b.box(LB[0] + 0.02 + k * 0.032, 0.1, 0.5, 0.012, 0.1, 0.03, 0.55); b.tube([[LB[0], 0.03, 1.1], [LB[0] - 0.03, 0.04, 0.9], [LB[0] + 0.02, 0.03, 0.65], [LB[0] + 0.02, 0.09, 0.5]], 0.008, 0.2, 20); // computer
    b.at(T(...BOX), () => { const l = 0.4, d = 0.38, h = 0.17; b.box(0, 0, 0.006, l, d, 0.012, 0.3); for (const s of S) { b.box(0, s * (d / 2 - 0.005), h / 2, l, 0.01, h, 0.6); b.box(s * (l / 2 - 0.005), 0, h / 2, 0.01, d, h, 0.6); b.box(0, s * (d / 2 + 0.004), h - 0.012, l + 0.02, 0.018, 0.024, 0.75); b.box(s * (l / 2 + 0.004), 0, h - 0.012, 0.018, d + 0.02, 0.024, 0.75); b.box(0, s * (d / 2 + 0.0005), h * 0.6, 0.12, 0.002, 0.03, 0.06); for (const k of [-0.33, 0.33]) b.box(k * l, s * (d / 2 + 0.003), h * 0.42, 0.02, 0.01, h * 0.8, 0.66); }
      range(14, (i) => b.ball(-0.16 + 0.062 * (i % 4) + 0.02 * hash(i, 1), -0.14 + 0.07 * floor(i / 4) + 0.02 * hash(i, 2), 0.045 + 0.012 * hash(i, 3), 0.034, 0.9, 0.03)); });
  });
  const tool = bake(w, (b) => { // stereo camera and cutter; the fingers meet at the origin
    b.post(0, 0, -0.17, 0.036, 0.02, 0.35, 24); b.post(0, 0, -0.15, 0.028, 0.05, 0.75, 22); b.box(0, 0, -0.095, 0.05, 0.08, 0.03, 0.4); b.box(0.06, 0, -0.14, 0.034, 0.14, 0.036, 0.25); for (const y of [-0.045, 0.045]) b.post(0.06, y, -0.122, 0.014, 0.006, 0.9, 18); b.box(0.03, 0, -0.14, 0.03, 0.03, 0.02, 0.5); b.add(slab([[-0.02, 0], [0.02, 0], [0.006, 0.07], [-0.006, 0.07]], 0.004), 0.95, SIDE(0.02, 0, -0.07));
  });
  const finger = bake(w, (b) => { b.box(0, 0.008, -0.05, 0.024, 0.014, 0.07, 0.7); b.box(0, 0.004, -0.006, 0.028, 0.008, 0.03, 0.15); }, 2);

  const go = (u: number) => keys(u, [[0.02, -0.72], [0.34, 0.42], [0.75, 0.42], [0.985, -0.72]])[0];
  // tool path in the arm's own frame: [u, place, direction]
  const near: V3 = [TRUSS[0] - 0.42 - ROOT[0], TRUSS[1] - RAIL.y, TRUSS[2] - ROOT[2]], drop: V3 = [BOX[0] - ROOT[0] + 0.1, 0.06, BOX[2] + 0.2 - ROOT[2]], rest: V3 = [0.02, 0.36, 0.34], FREE = 0.705;
  const path = [[0.33, ...rest, 0.1, 1, 0.1], [0.43, near[0], near[1] - 0.14, near[2], 0, 1, 0], [0.49, ...near, 0, 1, 0], [0.53, ...near, 0, 1, 0], [0.575, near[0], near[1] - 0.16, near[2] + 0.02, 0, 1, 0.05], [0.66, drop[0], drop[1] + 0.04, drop[2] + 0.13, -0.35, 0.45, -1], [0.69, ...drop, -0.35, 0.25, -1], [0.72, ...drop, -0.35, 0.25, -1], [0.75, drop[0], drop[1] + 0.05, drop[2] + 0.16, -0.3, 0.6, -0.7], [0.83, ...rest, 0.1, 1, 0.1]];
  const N = 160, q = reach(arm, [1.2, -1.6, 2.0, -0.4, 1.57, 0], range(N, (i) => { const [x, y, z, a, b, c] = keys(i / N, path), l = hypot(a, b, c), d: V3 = [a / l, b / l, c / l]; return pose([x - 0.17 * d[0], y - 0.17 * d[1], z - 0.17 * d[2]], d, [0, 0.9 * max(0, -d[2]), 1]); }));
  // scan points sit among the real leaves, stems and fruit of the back row
  const spot = range(760, (i): V3 => { const k = floor(hash(i, 1) * 10), z = 0.28 + 1.05 * hash(i, 3), a = -PI * hash(i, 2), r = z > 0.5 ? 0.1 + 0.17 * hash(i, 4) : 0.05 + 0.06 * hash(i, 4); return [spots[k] + r * cos(a), ROW + r * sin(a) * 0.95, GUTTER + z + (z > 0.5 ? 0.02 - 2 * r * r : 0)]; });

  return (m, u) => {
    const x = go(u), B = mul(m, T(x, RAIL.y)); house(m); spots.forEach((s, i) => plants[i % 3](mul(m, T(s, ROW, GUTTER, 0, 0, (i % 2) * 0.4))));
    body(B); for (const a of S) for (const s of S) wheel(mul(B, T(a * 0.34, s * RAIL.half, RAIL.z + RAIL.r + 0.05, 0, x / 0.05)));
    const E = mul(arm.tool(arm.draw(mul(B, T(...ROOT)), sample(q, u))), T(0, 0, 0.17)), shut = ease(0.49, 0.515, u) * (1 - ease(0.695, 0.715, u)); tool(E); for (const s of S) finger(mul(E, T(0, s * lerp(0.024, 0.003, shut), 0, 0, 0, s > 0 ? 0 : PI)));
    // the picked truss: on the plant, in the fingers, in the crate; then a new one grows
    if (u < 0.52) bunch(mul(m, T(...TRUSS))); else if (u < FREE) bunch(mul(T(...at(E)), T(0, 0, 0, 0.12 * sin((u - 0.52) * 90) * exp((0.52 - u) * 14)))); else if (u < 0.97) bunch(mul(B, T(ROOT[0] + drop[0], drop[1], ROOT[2] + drop[2] - 0.03 * ease(FREE, FREE + 0.012, u) - 0.25 * ease(0.9, 0.97, u))));
    if (u > 0.88) bunch(mul(m, T(...TRUSS, 0, 0, 0, max(0.001, ease(0.88, 0.985, u)))));
    // two LiDARs: the second cloud starts out of place and slides into register, while the map builds up along the row
    const on = ease(0, 0.06, u) * (1 - ease(0.86, 0.97, u)), front = u < 0.5 ? x + 0.55 : 3, off = 1 - ease(0.1, 0.3, u) + ease(0.95, 1, u), lidar = [LA, LB].map((p) => at(B, p[0], 0, p[2] + 0.05));
    spot.forEach(([px, py, pz], i) => {
      const k = on * ease(px - 0.15, px + 0.1, front); if (k < 0.02) return; const second = i % 2, e = second ? off : 0, p = at(m, px + 0.1 * e + 0.12 * e * (pz - 1.1), py - 0.03 * e, pz + 0.07 * e - 0.1 * e * (px - x)); w.dots.add(...p, 0.009, k * (second ? 0.95 : 0.6));
      if (i % 9 < 3) { const d = px - x - (second ? LB : LA)[0] - 0.42 * sin(TAU * 4 * u + second * 2), f = exp(-((d / 0.09) ** 2)); if (f > 0.02) w.lines.add(lidar[second], p, 1, 0.08 * f * k, 0.6 * f * k); }
    });
    const link = (k: number) => lidar[0].map((v, j) => lerp(v, lidar[1][j], k)) as V3; range(7, (i) => w.lines.add(link((i + 0.2) / 7), link((i + 0.75) / 7), 1.3, 0.35 + 0.4 * (1 - off) * on)); // the transform between them
    for (const [p, r] of [[LA, 0], [LB, off]] as [V3, number][]) { const o = mul(B, T(p[0], 0, p[2] + 0.05, 0, 0.5 * r, 0.4 * r)); w.lines.add(at(o), at(o, 0.17), 1.8, 1); w.lines.add(at(o), at(o, 0, 0.17), 1.8, 0.6); w.lines.add(at(o), at(o, 0, 0, 0.17), 1.8, 0.8); }
  };
}

// ---- 2. drywall finisher ---------------------------------------------------------------------------
const FACE = 1.03, PASS = range(5, (i) => -0.56 + 0.28 * i), LOW = 0.72, HIGH = 2.06, HEAD = 0.14, STROKE = 0.095; // wall face y, strip centres, lowest and highest head, its radius, time per strip
const begin = (i: number) => 0.05 + 0.13 * i;
/** base pose: side steps along the wall, then a wide swing back */
function drive(u: number): V3 {
  const s = ease(0.695, 0.955, u); if (s <= 0) return [keys(u, PASS.flatMap((p, i) => [[begin(i), p], [begin(i) + STROKE, p]]))[0], 0.25, 0];
  const k = 1 - s, c = 3 * k * k * s, d = 3 * k * s * s; return [0.56 * k ** 3 + 0.8 * c - 0.8 * d - 0.56 * s ** 3, 0.25 - 0.72 * (c + d), 0.75 * sin(TAU * s) * sin(PI * s)];
}
/** height of the sanding head: up, down, up, down, up, then back to the start */
const height = (u: number) => keys(u, [...PASS.flatMap((_, i) => [[begin(i), i % 2 ? HIGH : LOW], [begin(i) + STROKE, i % 2 ? LOW : HIGH]]), [0.72, HIGH], [0.96, LOW]])[0];
async function origin(w: World, arm: Robot): Promise<Draw> {
  const studs = range(10, (i) => -1.86 + 0.4133 * i), wall = bake(w, (b) => {
    for (const x of studs) { b.box(x, FACE + 0.06, 1.22, 0.006, 0.09, 2.4, 0.6); for (const s of S) b.box(x + 0.02, FACE + 0.06 + s * 0.043, 1.22, 0.04, 0.005, 2.4, 0.6); for (const z of [0.5, 1.15, 1.8]) b.box(x + 0.0035, FACE + 0.06, z, 0.002, 0.035, 0.09, 0.08); } // steel studs with service holes
    for (const z of [0.003, 2.447]) { b.box(0, FACE + 0.06, z, 3.8, 0.1, 0.006, 0.65); for (const s of S) b.box(0, FACE + 0.06 + s * 0.049, z < 1 ? 0.025 : 2.425, 3.8, 0.004, 0.05, 0.65); } b.rod([-1.86, FACE + 0.06, 1.15], [1.86, FACE + 0.06, 1.15], 0.014, 0.35, 10);
    for (const [x0, z0, x1, z1] of [[-1.45, 0.02, -0.2, 1.2], [-0.2, 0.02, 1.03, 1.2], [-1.45, 1.21, 0.42, 2.4], [0.42, 1.21, 1.03, 2.4]]) b.box((x0 + x1) / 2, FACE + 0.007, (z0 + z1) / 2, x1 - x0 - 0.004, 0.0126, z1 - z0 - 0.004, 0.36); // boards
    const mud = (x: number, z: number, l: number, h: number) => { for (const [k, t, y] of [[1, 0.44, 0.0006], [0.72, 0.56, 0.0014], [0.35, 0.46, 0.0022]]) b.box(x, FACE - y, z, l > h ? l : l * k, 0.0016, l > h ? h * k : h, t); }; mud(-0.21, 1.205, 2.46, 0.22); mud(-0.2, 0.55, 0.22, 1.06); mud(0.42, 1.86, 0.22, 1.06); // taped joints, feathered
    for (const x of studs) if (x > -1.42 && x < 1) for (const z of [0.15, 0.55, 0.95, 1.5, 1.85, 2.2]) { b.rod([x + 0.02, FACE - 0.0012, z], [x + 0.02, FACE + 0.001, z], 0.035, 0.54, 16); b.rod([x + 0.02, FACE - 0.002, z], [x + 0.02, FACE, z], 0.011, 0.2, 10); } // filled screw heads
    b.box(1.42, FACE - 0.02, 0.62, 0.62, 0.013, 1.18, 0.4); b.box(1.42, FACE - 0.05, 0.03, 0.66, 0.06, 0.05, 0.45); for (const [k, r] of [[1.2, 0.14], [1.56, 0.12]]) { b.post(k, 0.62, 0, r, 0.3, 0.75, 30, 1.08); b.post(k, 0.62, 0.285, r * 1.1, 0.02, 0.9, 30); b.post(k, 0.62, 0.303, r * 0.98, 0.003, 0.5, 30); } // spare board, compound buckets
  });
  const base = bake(w, (b) => {
    b.add(slab(rect(0.8, 0.7, 0.1), 0.2), 0.88, T(0, 0, 0.2)); b.add(slab(rect(0.83, 0.73, 0.11), 0.03), 0.2, T(0, 0, 0.185)); b.add(slab(rect(0.74, 0.64, 0.09), 0.02), 0.45, T(0, 0, 0.4)); b.add(slab(rect(0.806, 0.706, 0.1), 0.014), 1.1, T(0, 0, 0.345));
    for (const s of S) { b.box(0, s * 0.3505, 0.28, 0.42, 0.004, 0.08, 0.2); for (const k of range(6, (i) => i - 2.5)) b.box(k * 0.066, s * 0.353, 0.28, 0.02, 0.004, 0.07, 0.65); b.box(s * 0.4005, 0, 0.28, 0.004, 0.36, 0.06, 0.2); stop(b, s * 0.31, -0.27, 0.42); b.post(s * 0.33, -0.02, 0.42, 0.04, 0.02, 0.5, 20); puck(b, s * 0.33, -0.02, 0.44);
      b.bar([s * 0.13, 0.02, 0.42], [s * 0.13, 0.02, 1.95], 0.05, 0.6); b.box(s * 0.13, 0.049, 1.18, 0.02, 0.01, 1.5, 0.95); b.add(slab([[0, 0], [0.1, 0], [0, 0.16]], 0.012), 0.7, mul(T(s * 0.155, 0.02, 0.42, 0, 0, s > 0 ? 0 : PI), FLIP(0, 0.006))); b.box(s * 0.2, 0.05, 1.93, 0.13, 0.04, 0.06, 0.3); b.box(s * 0.2, 0.0715, 1.93, 0.11, 0.003, 0.044, 1.25); } // LiDARs, mast, work lights
    b.box(0, 0.02, 1.96, 0.36, 0.1, 0.03, 0.7); b.rod([0, 0.04, 0.42], [0, 0.04, 1.95], 0.013, 0.95, 14); b.box(0, 0.02, 2.01, 0.09, 0.09, 0.07, 0.35); b.rod([0, 0.02, 2.04], [0, 0.02, 2.1], 0.032, 0.55, 20); // ball screw and motor
    b.post(0.17, -0.2, 0.42, 0.105, 0.3, 0.7, 30); b.post(0.17, -0.2, 0.72, 0.11, 0.035, 0.25, 30); b.post(0.17, -0.2, 0.755, 0.1, 0.05, 0.85, 30, 0.6); for (const z of [0.5, 0.62]) b.post(0.17, -0.2, z, 0.1065, 0.02, 0.25, 30); b.post(0.17, -0.2, 0.8, 0.028, 0.04, 0.4, 16); // dust extractor
    b.box(-0.17, -0.2, 0.5, 0.26, 0.2, 0.16, 0.5); for (const k of range(5, (i) => i - 2)) b.box(-0.17 + k * 0.046, -0.301, 0.5, 0.02, 0.004, 0.11, 0.15); b.box(-0.17, -0.2, 0.585, 0.2, 0.14, 0.01, 0.3); // arm controller
  });
  const lift = bake(w, (b) => { b.box(0, 0.085, -0.05, 0.36, 0.03, 0.26, 0.75); for (const s of S) for (const z of [-0.14, 0.04]) b.box(s * 0.13, 0.062, z, 0.06, 0.03, 0.05, 0.3); b.box(0, 0.2, -0.014, 0.2, 0.21, 0.026, 0.6); for (const s of S) b.add(slab([[0, 0], [0.19, 0], [0, -0.14]], 0.012), 0.6, mul(T(s * 0.08, 0.1, -0.027, 0, 0, PI / 2), FLIP(0, 0.006))); });
  const module = bake(w, (b) => { // steering unit: turns about its own z, and looks the same after half a turn
    b.add(slab(gear(0.075, 24, 0.008), 0.018), 0.7, T(0, 0, 0.184)); b.post(0, 0, 0.165, 0.062, 0.022, 0.45, 26); for (const s of S) { b.add(slab([[-0.05, 0.17], [0.05, 0.17], [0.024, 0.05], [-0.024, 0.05]], 0.012), 0.8, FLIP(0, s * 0.043 + 0.006)); b.rod([0, s * 0.048, 0.075], [0, s * 0.066, 0.075], 0.026, 0.55, 18); }
  }, 4);
  const wheel = bake(w, tyre(0.075, 0.056, 20), 4);
  const head = bake(w, (b) => { // sanding disc with a dust skirt; its face is at the origin
    b.post(0, 0, -0.012, HEAD, 0.012, 0.9, 44); b.post(0, 0, -0.034, HEAD + 0.008, 0.024, 0.16, 44); b.post(0, 0, -0.064, HEAD - 0.005, 0.03, 0.75, 44, 0.55); b.post(0, 0, -0.12, 0.045, 0.065, 0.4, 24); b.post(0, 0, -0.16, 0.036, 0.04, 0.8, 24); for (const a of range(6, (i) => i * TAU / 6)) b.at(T(0, 0, 0, 0, 0, a), () => b.add(slab([[0.045, -0.095], [0.06, -0.095], [0.12, -0.034], [0.045, -0.034]], 0.01), 0.6, FLIP(0, 0.005))); b.rod([-0.07, 0, -0.05], [-0.1, 0, -0.1], 0.024, 0.3, 16);
  });
  const skim = w.solid(new THREE.BoxGeometry(1, 1, 1), PASS.length);

  // joint path: the lift does most of the travel, the arm the rest
  const mast = (z: number) => lerp(0.6, 1.5, (z - LOW) / (HIGH - LOW)), press = (u: number) => keys(u, [[0.02, 0.08], [0.045, 0], [0.668, 0], [0.7, 0.2], [0.94, 0.2], [0.999, 0.08]])[0], ARM = 0.2, N = 200;
  const q = reach(arm, [0, -1.9, 2.2, -0.3, -1.57, 0], range(N, (i) => { const u = i / N, z = height(u); return pose([FACE - 0.25 - ARM - 0.164 - press(u), 0, z - mast(z)], [1, 0, 0], [0, 0, 1]); }));
  // swerve: each module points along its own ground speed; standing still, it turns towards the next move
  const K = 720, v = range(K, (i) => { const a = drive(i / K), b = drive((i + 1) / K); return [b[0] - a[0], b[1] - a[1], b[2] - a[2], (a[2] + b[2]) / 2]; });
  const wheels = S.flatMap((a) => S.map((s) => {
    const px = a * 0.28, py = s * 0.24, ang: number[] = Array(K), go = v.map(([dx, dy, dw, h]) => { const c = cos(h), d = sin(h); return [dx * c + dy * d - dw * py, -dx * d + dy * c + dw * px]; }), moving: number[] = []; let last = 0;
    go.forEach(([x, y], i) => { if (hypot(x, y) < 1.2e-4) return; const t = atan2(y, x); last = t + PI * round((last - t) / PI); ang[i] = last; moving.push(i); });
    moving.forEach((i, k) => { const end = k + 1 === moving.length, j = end ? moving[0] + K : moving[k + 1], e = ang[j % K]; for (let n = i + 1; n < j; n++) ang[n % K] = lerp(ang[i], e, ease(i, j, n)); }); // the last turn, at rest, comes back to the first angle
    const far = [0], roll = [0]; go.forEach(([x, y], i) => { far.push(far[i] + hypot(x, y)); roll.push(roll[i] + (x * cos(ang[i]) + y * sin(ang[i])) / 0.075); }); const trim = round(roll[K] / TAU) * TAU - roll[K]; // whole turns per loop, spread over the distance driven
    return { px, py, ang: [...ang, ang[0]], roll: roll.map((v, i) => v + (trim * far[i]) / far[K]), speed: go.map(([x, y]) => (hypot(x, y) * K) / 12) };
  }));
  const open = (a: number[], u: number) => { const f = clamp(u) * (a.length - 1), i = min(floor(f), a.length - 2); return lerp(a[i], a[i + 1], f - i); };
  const scan = range(118, (i): V3 => { const x = -1.9 + i * 0.0325; return [x, x > -1.45 && x < 1.03 ? FACE - 0.005 : x > 1.1 && x < 1.73 ? FACE - 0.03 : FACE + 0.1, 0.48]; });

  return (m, u) => {
    const [x, y, h] = drive(u), B = mul(m, T(x, y, 0, 0, 0, h)), z = height(u), lz = mast(z); wall(m); base(B); lift(mul(B, T(0, 0, lz)));
    for (const o of wheels) { const P = mul(B, T(o.px, o.py, 0, 0, 0, open(o.ang, u))); module(P); wheel(mul(P, T(0, 0, 0.075, 0, open(o.roll, u)))); const s = look(o.speed, u); if (s > 0.02) for (const d of S) w.lines.add(at(P, 0, 0, 0.012), at(P, d * s * 0.5, 0, 0.012), 2, min(0.9, s * 3), 0.1); }
    const E = mul(arm.tool(arm.draw(mul(B, T(0, ARM, lz, 0, 0, PI / 2)), sample(q, u))), T(0, 0, 0.16)); head(E);
    hose(w, [at(B, 0.17, -0.2, 0.84), at(B, 0.25, -0.24, 1.05 + 0.2 * (lz - 0.6)), at(B, 0.3, 0, lz + 0.15), at(B, 0.3, 0.3, lerp(lz, z, 0.6) + 0.1), at(E, -0.16, 0, -0.17), at(E, -0.1, 0, -0.1)], 0.019, 0.3, 30);
    // the finished wall grows behind the head; once the robot has left, it is wiped from the top down
    const wipe = lerp(HIGH + HEAD, LOW - HEAD, ease(0.76, 0.95, u)); PASS.forEach((p, i) => {
      const a = begin(i), z1 = a + STROKE; if (u < a) return; const now = height(min(u, z1)), e = HEAD * ease(a, a + 0.02, u), f = HEAD * ease(z1 - 0.01, z1 + 0.015, u), lo = i % 2 ? now - f : LOW - e, hi = min(wipe, i % 2 ? HIGH + e : now + f); if (hi - lo > 0.002) skim.add(mul(m, T(p, FACE - 0.004, (lo + hi) / 2, 0, 0, 0, 0.281, 0.002, hi - lo)), 0.92);
    });
    // MPPI: sampled velocity plans rolled out through the swerve model, bright where the cost is low
    const ahead = range(10, (k) => drive(min(u + k * 0.014, 1))), far = ahead.reduce((s, p, k) => s + (k ? hypot(p[0] - ahead[k - 1][0], p[1] - ahead[k - 1][1]) : 0), 0), live = ease(0.02, 0.35, far); if (live > 0.01) {
      range(20, (k) => { const a = (hash(k, 1) - 0.5) * 1.5, b = (hash(k, 2) - 0.5) * 1.5, c = (hash(k, 3) - 0.5) * 0.7; let worst = 0; const pts = ahead.map(([px, py], j): V3 => { const t = j / 9, e = live * t * t, f = live * c * sin(PI * t) * t; worst = max(worst, py + b * e + f - 0.5); return at(m, px + a * e - f, py + b * e + f, 0.01); }); w.lines.path(pts, 1, (t) => live * (0.1 + 0.6 * exp((a * a + b * b) * -2.5 - 48 * worst * worst)) * (1 - 0.55 * t)); });
      w.lines.path(ahead.map((p) => at(m, p[0], p[1], 0.013)), 3, (t) => live * (1 - 0.5 * t));
    }
    for (const p of scan) { const d = hypot(p[0] - x, (p[1] - y) * 0.6); w.dots.add(...at(m, ...p), 0.01, 0.9 * exp(-d * d * 1.1)); } // localization: the scan line it holds on to along the wall
  };
}

// ---- 3. warehouse shelf carrier --------------------------------------------------------------------
const HOME = -1.1, FAR = 1.1, EYE = 0.16, POSTS = [-1.92, -0.64, 0.64, 1.92], LEGS: P2[] = S.flatMap((a) => S.map((s): P2 => [a * 0.5, s * 0.42])); type Rect = [number, number, number, number]; // x0, y0, x1, y1
const block = (x: number, y: number, l: number, d = l): Rect => [x - l / 2, y - d / 2, x + l / 2, y + d / 2];
const STILL: Rect[] = [...POSTS.flatMap((x) => [block(x, 0.76, 0.07), block(x, 1.18, 0.07)]), block(-1.28, 0.98, 1, 0.36), block(0.02, 0.98, 0.94, 0.36), block(1.28, 0.98, 1, 0.36), ...[-1.7, 0, 1.7].map((x) => block(x, -1.14, 0.1))];
/** how far along p to q the first box is hit; 1 if the way is clear */
const clear = (px: number, py: number, qx: number, qy: number, boxes: Rect[]) => { let best = 1; for (const [x0, y0, x1, y1] of boxes) { const dx = qx - px || 1e-9, dy = qy - py || 1e-9, a = (x0 - px) / dx, b = (x1 - px) / dx, c = (y0 - py) / dy, d = (y1 - py) / dy, near = max(min(a, b), min(c, d)); if (near < min(max(a, b), max(c, d)) && near > 0 && near < best) best = near; } return best; };
function addverb(w: World): Draw {
  const go = (u: number) => keys(u, [[0.02, 0.18], [0.15, HOME], [0.235, HOME], [0.44, FAR], [0.54, FAR], [0.75, HOME], [0.835, HOME], [0.98, 0.18]])[0], raise = (u: number) => ease(0.16, 0.225, u) * (1 - ease(0.76, 0.825, u)), pod = (u: number) => (u > 0.2 && u < 0.79 ? go(u) : HOME);
  const goods = (b: Build, x: number, y: number, z: number, l: number, d: number, seed: number) => { let p = x - l / 2; for (let i = 0; p < x + l / 2 - 0.1; i++) { const q = min(0.16 + 0.16 * hash(seed, i), x + l / 2 - p), h = 0.13 + 0.17 * hash(seed, i + 9), t = 0.36 + 0.4 * hash(seed, i + 20), e = d * (0.8 + 0.2 * hash(seed, i + 5)); b.box(p + q / 2, y, z + h / 2, q - 0.015, e, h, t); b.box(p + q / 2, y, z + h / 2, 0.035, e + 0.002, h + 0.002, t * 1.35); p += q; } }; // taped cartons
  const hall = bake(w, (b) => {
    for (const x of POSTS) { for (const y of [0.76, 1.18]) { b.box(x, y, 1.1, 0.07, 0.07, 2.2, 0.55); b.box(x, y - 0.0352, 1.1, 0.022, 0.001, 2.15, 0.12); b.box(x, y, 0.006, 0.13, 0.13, 0.012, 0.5); b.box(x, y, 0.2, 0.09, 0.09, 0.36, 0.85); for (const z of [0.1, 0.2, 0.3]) b.box(x, y, z, 0.0905, 0.0905, 0.04, 0.16); } range(5, (k) => b.rod([x, k % 2 ? 1.18 : 0.76, 0.4 + 0.34 * k], [x, k % 2 ? 0.76 : 1.18, 0.74 + 0.34 * k], 0.01, 0.5, 8)); }
    for (const z of [0.72, 1.4, 2.06]) { for (const y of [0.76, 1.18]) { b.box(0, y, z, 3.86, 0.035, 0.09, 0.7); b.box(0, y - 0.018, z, 3.86, 0.001, 0.03, 0.35); } for (const x of range(12, (i) => -1.76 + 0.32 * i)) b.box(x, 0.97, z + 0.03, 0.05, 0.4, 0.012, 0.45); for (const x of POSTS) b.box(x, 0.722, z, 0.1, 0.008, 0.12, 0.8); if (z < 2) for (const x of [-1.28, 0, 1.28]) goods(b, x, 0.97, z + 0.045, 1.12, 0.36, x + z * 7); }
    for (const x of [-1.28, 0.02, 1.28]) { for (const k of [-0.4, 0, 0.4]) b.box(x + k, 0.98, 0.05, 0.1, 0.36, 0.09, 0.4); for (const k of range(5, (n) => n - 2)) b.box(x, 0.98 + k * 0.082, 0.105, 0.98, 0.06, 0.018, 0.5); goods(b, x, 0.98, 0.115, 0.96, 0.34, x + 40); } // pallets
    for (const x of [-1.7, 0, 1.7]) { b.post(x, -1.14, 0, 0.05, 0.34, 0.75, 24); for (const z of [0.1, 0.22]) b.post(x, -1.14, z, 0.0505, 0.04, 0.16, 24); b.post(x, -1.14, 0, 0.08, 0.012, 0.5, 24); b.ball(x, -1.14, 0.34, 0.05, 0.75, 0.025); } b.rod([-1.7, -1.14, 0.28], [1.7, -1.14, 0.28], 0.016, 0.6, 12); // front guard
    for (const x of [HOME, 0.18, FAR]) { b.box(x, 0, 0.001, 0.22, 0.22, 0.002, 0.8); range(16, (i) => { if (hash(i, round(x * 10)) > 0.45) b.box(x + ((i % 4) - 1.5) * 0.045, (floor(i / 4) - 1.5) * 0.045, 0.0026, 0.045, 0.045, 0.001, 0.05); }); } // floor markers for docking
  });
  const shelf = bake(w, (b) => {
    for (const [x, y] of LEGS) { b.box(x, y, 0.86, 0.04, 0.04, 1.7, 0.75); b.post(x, y, 0, 0.035, 0.014, 0.25, 18); for (const k of range(9, (i) => 0.45 + 0.14 * i)) b.box(x, y - 0.0205, k, 0.016, 0.001, 0.05, 0.1); }
    [0.36, 0.8, 1.24, 1.68].forEach((z, n) => { b.box(0, 0, z, 1, 0.84, 0.02, 0.6); for (const s of S) { b.box(0, s * 0.42, z - 0.012, 0.98, 0.014, 0.05, 0.85); b.box(s * 0.5, 0, z - 0.012, 0.014, 0.82, 0.05, 0.85); if (n < 3) goods(b, 0, s * 0.2, z + 0.01, 0.92, 0.34, n * 3 + s + 80); } }); b.box(0, 0, 0.345, 0.5, 0.4, 0.012, 0.35);
    for (const [x, t] of [[-0.3, 0.7], [0.02, 0.5], [0.3, 0.8]]) b.box(x, 0, 1.69 + t * 0.12, 0.24, 0.5, t * 0.24, t * 0.8);
  });
  const amr = bake(w, (b) => { // low body with a slot all round for the LiDAR plane
    const L = 1.1, W = 0.68; b.add(slab(rect(L, W, 0.1), 0.085), 0.3, T(0, 0, 0.045)); b.add(slab(rect(L - 0.08, W - 0.08, 0.08), 0.045), 0.08, T(0, 0, 0.13)); b.add(slab(rect(L, W, 0.1), 0.07), 0.9, T(0, 0, 0.175)); b.add(slab(rect(L - 0.05, W - 0.05, 0.09), 0.012), 0.5, T(0, 0, 0.245)); b.add(slab(rect(L + 0.006, W + 0.006, 0.1), 0.014), 1.2, T(0, 0, 0.19));
    for (const s of S) { b.add(slab(rect(L + 0.03, 0.06, 0.02), 0.05), 0.15, T(0, s * (W / 2 - 0.02), 0.05)); b.box(s * (L / 2 + 0.004), 0, 0.085, 0.02, W - 0.16, 0.05, 0.14); stop(b, s * 0.49, s * 0.24, 0.25); for (const q of S) { b.box(s * (L / 2 + 0.002), q * 0.2, 0.225, 0.006, 0.09, 0.024, 1.25); b.post(s * 0.42, q * 0.22, 0, 0.032, 0.045, 0.2, 20); b.post(s * 0.5, q * 0.28, 0.1, 0.022, 0.08, 0.6, 16); } for (const k of range(4, (i) => i - 1.5)) b.box(k * 0.045 + s * 0.25, -W / 2 - 0.001, 0.222, 0.02, 0.003, 0.025, 0.2); }
    b.post(0, 0, 0.13, 0.05, 0.045, 0.5, 26); b.post(0, 0, 0.257, 0.27, 0.004, 0.2, 44);
  });
  const plate = bake(w, (b) => { b.add(slab(disc(0.25, 0, 0, 48), 0.014, [disc(0.05, 0, 0, 20), ...range(6, (k) => disc(0.022, 0.17 * cos(k * TAU / 6), 0.17 * sin(k * TAU / 6)))]), 0.8); b.add(slab(arc(0.19, 0.235, 0.2, TAU - 0.2, 48), 0.004), 0.25, T(0, 0, 0.014)); for (const a of range(3, (k) => k * TAU / 3)) b.post(0.13 * cos(a), 0.13 * sin(a), -0.07, 0.02, 0.07, 0.9, 16); });
  const wheel = bake(w, tyre(0.075, 0.05, 20), 2);

  // map points on every face at scan height, with how much the robot really sees of each over the loop (smoothed, so nothing blinks)
  const N = 120, spots: P2[] = STILL.flatMap(([x0, y0, x1, y1]) => { const nx = max(2, round((x1 - x0) / 0.04)), ny = max(2, round((y1 - y0) / 0.04)); return [...range(nx + 1, (i): P2 => [lerp(x0, x1, i / nx), y0 > 0 ? y0 : y1]), ...range(ny, (i): P2[] => [[x0, lerp(y0, y1, (i + 0.5) / ny)], [x1, lerp(y0, y1, (i + 0.5) / ny)]]).flat()]; });
  const raw = range(N, (k) => { const x = go(k / N), all = [...STILL, ...LEGS.map(([a, b]) => block(pod(k / N) + a, b, 0.05))]; return spots.map(([px, py]) => +(clear(x, 0, px, py, all) > 0.995)); });
  const sees = spots.map((_, i) => range(N, (k) => range(9, (d) => raw[(k + d - 4 + N) % N][i] * (5 - Math.abs(d - 4))).reduce((a, b) => a + b, 0) / 25)), some = range(spots.length, (i) => i).filter((i) => max(...sees[i]) > 0.05);
  const corners = POSTS.flatMap((x): P2[] => [[x - 0.035, 0.725], [x + 0.035, 0.725]]), gapTo = (i: number, [x, y]: P2) => hypot(spots[i][0] - x, spots[i][1] - y), match = corners.map((c) => some.reduce((b, i) => (gapTo(i, c) < gapTo(b, c) ? i : b), some[0]));
  return (m, u) => {
    const x = go(u), px = pod(u), up = raise(u) * 0.05, B = mul(m, T(x)), eye = at(B, 0, 0, EYE); hall(m); amr(B); plate(mul(B, T(0, 0, 0.265 + 0.05 * ease(0.152, 0.17, u) * (1 - ease(0.815, 0.833, u)) + up))); shelf(mul(m, T(px, 0, up))); for (const s of S) wheel(mul(B, T(0, s * 0.3, 0.075, 0, x / 0.075)));
    some.forEach((i, n) => { const k = look(sees[i], u); if (k < 0.01) return; const p = at(m, ...spots[i], EYE); w.dots.add(...p, 0.011, 0.2 + 0.75 * k); if (n % 4 === 0) w.lines.add(eye, p, 1, 0.1 * k, 0.34 * k); });
    const near = exp(-((px - x) ** 2) * 0.8); for (const [lx, ly] of LEGS) { const p = at(m, px + lx * 0.95, ly * 0.94, EYE); w.lines.add(eye, p, 1, 0.1 * near, 0.45 * near); w.dots.add(...p, 0.013, 0.9 * near); }
    // matching: corners in the scan (crosses) start off from the corners in the map (rings) and are pulled onto them, four times a loop
    const f = fract(u * 4), gap = 0.13 * ease(0, 0.45, f) * (1 - ease(0.72, 0.9, f)); corners.forEach(([cx, cy], i) => { if (i % 2) return;
      const k = look(sees[match[i]], u) * 0.9 + 0.1, c = at(m, cx, cy, EYE), q = at(m, cx + gap * 0.9, cy - gap * 0.4 + 0.25 * gap * (cx - x), EYE); w.lines.path(range(14, (n) => at(m, cx + 0.06 * cos(n * TAU / 14), cy - 0.004, EYE + 0.06 * sin(n * TAU / 14))), 1.8, 0.95 * k, true);
      for (const s of S) w.lines.add([q[0] - 0.035, q[1], q[2] - 0.035 * s], [q[0] + 0.035, q[1], q[2] + 0.035 * s], 1.8, 0.9 * k); w.lines.add(c, q, 1.2, 0.7 * k);
    });
  };
}

export async function rovers(w: World): Promise<{ eternal: Draw; origin: Draw; addverb: Draw }> {
  const arm = await Robot.load(w, 'ur5e', 2); return { eternal: await eternal(w, arm), origin: await origin(w, arm), addverb: addverb(w) };
}
