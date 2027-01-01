// The numbers behind the EKF loop: the robot's true path, rays cast into the real basement map, and a real extended Kalman filter.
import { atan2, clamp, cos, ease, floor, hash, hypot, lerp, max, min, PI, range, round, sin, sqrt, TAU } from './kit';
export interface Grid { w: number; h: number; runs: [number, number, number][] }
export type Pose = [number, number, number];

export const LOOP = 12, GO = 3.1, STOP = 9.3, CELL = 0.016, WHEEL = 0.055, TRACK = 0.113, SPIN = 2; // seconds, metres, lidar turns per second
const MID = [190, 286], RATE = 60, BEAMS = 180, FAR = 130; // where the loop sits on the map, filter rate, beams per turn, range in cells
const FIX = range(5, (k) => 4.3 + 1.2 * k); // times of the lidar corrections

/** camera yaw in the middle of the loop. The robot starts with its back left corner towards it. */
export const VIEW = 1.96; const START = VIEW - 2.44, AXES = [0.17, 0.12];
/** true pose at time t: one smooth lap, standing still before and after */
export function truth(t: number): Pose {
  const x = clamp((t - GO) / (STOP - GO)), r = 0.14, v = 1 / (1 - r), k = x < r ? (v * x * x) / (2 * r) : x > 1 - r ? 1 - (v * (1 - x) ** 2) / (2 * r) : v * (x - r / 2); // speed up, cruise, slow down
  const a = PI / 2 + TAU * k, p = AXES[0] * cos(a) + 0.02 * cos(2 * a) + 0.02, q = AXES[1] * sin(a), h = atan2(AXES[1] * cos(a), -AXES[0] * sin(a) - 0.04 * sin(2 * a)) - a - PI / 2; // h: how far the path's direction is ahead of the angle
  const c = -cos(START), s = -sin(START); return [p * c - q * s, p * s + q * c, START + TAU * k + h - TAU * round(h / TAU)];
}

export function plan(g: Grid) {
  const wall = new Uint8Array(g.w * g.h); for (const [x, n, y] of g.runs) wall.fill(1, y * g.w + x, y * g.w + x + n);
  const solid = (c: number, r: number) => c < 0 || r < 0 || c >= g.w || r >= g.h ? 0 : wall[r * g.w + c];
  /** map cell to world; the picture's rows run downwards */
  const place = (c: number, r: number): [number, number] => [(c + 0.5 - MID[0]) * CELL, (MID[1] - r - 0.5) * CELL];
  /** walk the grid cell by cell from the lidar until a wall stops the beam */
  const cast = (x: number, y: number, a: number) => {
    const ox = x / CELL + MID[0], oy = MID[1] - y / CELL, dx = cos(a), dy = -sin(a); let c = floor(ox), r = floor(oy);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ix = 1 / max(1e-9, Math.abs(dx)), iy = 1 / max(1e-9, Math.abs(dy)); let tx = (dx > 0 ? c + 1 - ox : ox - c) * ix, ty = (dy > 0 ? r + 1 - oy : oy - r) * iy, d = 0;
    while (d < FAR) { if (tx < ty) { d = tx; tx += ix; c += sx; } else { d = ty; ty += iy; r += sy; } if (solid(c, r)) return { d: d * CELL, cell: r * g.w + c }; }
    return { d: FAR * CELL, cell: -1 };
  };
  // lidar head angle: spins up, runs, spins down, in whole turns over the loop
  const head = (t: number) => { const up = (a: number, b: number) => { const s = clamp((t - a) / (b - a)); return s * s * s * (1 - s / 2) * (b - a) + max(0, t - b); }; return TAU * SPIN * (up(2.3, 3.3) - up(9.2, 10.2)); };
  const turns = round(head(LOOP) / TAU), spin = (t: number) => (head(t) * turns * TAU) / head(LOOP);

  // every beam of the lap, in order: which wall cell it finds, and when each cell is first seen
  const seen = new Map<number, number>(), beams: { t: number; x: number; y: number; a: number; d: number; cell: number }[] = [];
  const dt = 1 / (SPIN * BEAMS); for (let t = 2.9; t < 9.35; t += dt) { const [x, y, h] = truth(t), a = h + spin(t), hit = cast(x - 0.01 * cos(h), y - 0.01 * sin(h), a); beams.push({ t, x: x - 0.01 * cos(h), y: y - 0.01 * sin(h), a, ...hit }); if (hit.cell >= 0 && !seen.has(hit.cell)) seen.set(hit.cell, t); }
  const cells = [...seen].map(([k, t]) => ({ p: place(k % g.w, floor(k / g.w)), t, tone: 0.5 + 0.25 * hash(k, 5) }));

  // the filter: predict from wheel odometry and gyro (both a little wrong), correct with the lidar's match to the map
  const n = round((STOP + 0.3 - GO) * RATE), log: { est: Pose; raw: Pose; P: number[][] }[] = []; let est = truth(GO), P = [[1e-4, 0, 0], [0, 1e-4, 0], [0, 0, 4e-4]], raw = truth(GO);
  const mul = (A: number[][], B: number[][]) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0))), flip = (A: number[][]) => A[0].map((_, j) => A.map((r) => r[j]));
  for (let i = 0; i <= n; i++) {
    log.push({ est: [...est], raw: [...raw], P: P.map((r) => [...r]) }); const t = GO + i / RATE, a = truth(t), b = truth(t + 1 / RATE), go = hypot(b[0] - a[0], b[1] - a[1]), turn = b[2] - a[2];
    const d = go * (1.3 + 0.5 * (hash(i, 1) - 0.5)), w = turn * (0.7 + 0.5 * (hash(i, 2) - 0.5)); // what the sensors say
    const F = [[1, 0, -d * sin(est[2])], [0, 1, d * cos(est[2])], [0, 0, 1]], c = cos(est[2] + w / 2), s = sin(est[2] + w / 2), q = 0.055 * go, qt = 0.0025 * go; // noise grows with distance driven
    const next = ([x, y, h]: Pose): Pose => [x + d * cos(h + w / 2), y + d * sin(h + w / 2), h + w];
    P = mul(mul(F, P), flip(F)).map((r, j) => r.map((v, k) => v + (j < 2 && k < 2 ? q * (j === k ? (j ? s * s : c * c) + 0.3 * (j ? c * c : s * s) : 0.7 * s * c) : j === 2 && k === 2 ? 30 * qt : 0))); est = next(est); raw = next(raw);
    if (FIX.some((f) => round((f - GO) * RATE) === i)) { // P = (I - K)P with the pose measured directly
      const R = [9e-4, 9e-4, 1e-3], S = P.map((r, j) => r.map((v, k) => v + (j === k ? R[j] : 0))), K = mul(P, inverse(S)), e = b.map((v, j) => v + 0.004 * (hash(i, 7 + j) - 0.5) - est[j]);
      est = est.map((v, j) => v + K[j].reduce((m, k, l) => m + k * e[l], 0)) as Pose; P = P.map((r, j) => r.map((v, k) => v - K[j].reduce((m, x, l) => m + x * P[l][k], 0))); raw = [...est];
    }
  }
  /** estimate and 95% ellipse [half length, half width, angle] at time t; a correction is shown over a few frames */
  const belief = (t: number) => {
    const at = (s: number) => { const i = clamp((s - GO) * RATE, 0, n), a = log[floor(i)], b = log[min(n, floor(i) + 1)], f = i - floor(i); return { est: a.est.map((v, k) => lerp(v, b.est[k], f)) as Pose, P: a.P.map((r, j) => r.map((v, k) => lerp(v, b.P[j][k], f))) }; };
    const f = max(-9, ...FIX.filter((x) => x <= t)), k = ease(0, 0.16, t - f), now = at(t); let { est, P } = now;
    if (k < 1) { const was = at(f), t0 = truth(f), t1 = truth(t); est = est.map((v, j) => lerp(was.est[j] + t1[j] - t0[j], v, k)) as Pose; P = P.map((r, i) => r.map((v, j) => lerp(was.P[i][j], v, k))); }
    const [a, b, c] = [P[0][0], P[0][1], P[1][1]], m = (a + c) / 2, d = sqrt(((a - c) / 2) ** 2 + b * b); return { est, ellipse: [2.45 * sqrt(m + d), 2.45 * sqrt(max(0, m - d)), atan2(2 * b, a - c) / 2], flash: f > 0 ? Math.exp(-4 * (t - f)) : 0 };
  };
  // wheels: how far each side has rolled, trimmed so a lap is a whole number of spokes
  const steps = range(LOOP * RATE + 1, () => [0, 0]); for (let i = 1; i < steps.length; i++) { const a = truth((i - 1) / RATE), b = truth(i / RATE), d = hypot(b[0] - a[0], b[1] - a[1]), w = (b[2] - a[2]) * TRACK; steps[i] = [steps[i - 1][0] + d - w, steps[i - 1][1] + d + w]; }
  const end = steps[steps.length - 1].map((s) => s / WHEEL), trim = end.map((e) => (round(e / (TAU / 5)) * TAU) / 5 / e), roll = (t: number) => { const i = clamp(t, 0, LOOP) * RATE, a = floor(i), b = min(a + 1, steps.length - 1); return [0, 1].map((s) => (lerp(steps[a][s], steps[b][s], i - a) / WHEEL) * trim[s]); };
  return { beams, cells, spin, belief, roll, trim, turns, solid, place, clear: (x: number, y: number) => min(...range(72, (k) => cast(x, y, k * TAU / 72).d)) };
}
function inverse(m: number[][]) { const [[a, b, c], [d, e, f], [g, h, i]] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; return [[A, c * h - b * i, b * f - c * e], [B, a * i - c * g, c * d - a * f], [C, b * g - a * h, a * e - b * d]].map((r) => r.map((v) => v / D)); }

/** Self-check: npx tsx -e "import('./render/ekf-drive.ts').then((m) => console.log(m.check(JSON.parse(require('fs').readFileSync('render/models/basement.json')))))" */
export function check(g: Grid) {
  const p = plan(g); let jump = 0, near = 9, inside = 0, count = 0; const sizes: string[] = [];
  for (let t = 0; t <= LOOP; t += 0.01) {
    const a = truth(t), b = truth(t + 0.01); jump = max(jump, hypot(a[0] - b[0], a[1] - b[1]), Math.abs(a[2] - b[2]) / 5); for (let i = 0; i < 40; i++) { const f = -0.115 + 0.23 * (i >> 1) / 19, g = i % 2 ? 0.136 : -0.136, x = a[0] + f * cos(a[2]) - g * sin(a[2]), y = a[1] + f * sin(a[2]) + g * cos(a[2]); near = min(near, p.clear(x, y)); } // along both wheel faces
    if (t > GO && t < STOP) { const e = p.belief(t), dx = a[0] - e.est[0], dy = a[1] - e.est[1], c = cos(e.ellipse[2]), s = sin(e.ellipse[2]); count++; if (((dx * c + dy * s) / e.ellipse[0]) ** 2 + ((dy * c - dx * s) / e.ellipse[1]) ** 2 < 1) inside++; if (round(t * 100) % 25 === 0) sizes.push(`${t.toFixed(2)}: ${e.ellipse.slice(0, 2).map((v) => v.toFixed(3)).join(' x ')} off ${hypot(dx, dy).toFixed(3)}`); }
  }
  return { jump, near, truthInsideEllipse: inside / count, lap: truth(LOOP)[2] - truth(0)[2] - TAU, cells: p.cells.length, beams: p.beams.length, trim: p.trim, turns: p.turns, sizes };
}
