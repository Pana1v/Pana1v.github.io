// openpi-DoRA: a Franka runs the LIBERO "mug in the basket" task. Its flow-matching policy turns noise into the next action chunk,
// while behind it the weight columns are fine-tuned: a rank 8 update turns their direction, then their length is rescaled on its own.
import { at, atan2, cos, ease, floor, fract, hash, hypot, lerp, mul, PI, pulse, range, Robot, sample, sin, sqrt, T, TAU, THREE, between, clamp, type Scene3D, type V3 } from '../kit';
import { aim, around, bolts, box, cyl, fuse, lathe, rbox, ring, tube, type Part } from '../graph-parts';

const SHUT = 0.0305, PICK = 29 / 160, DROP = 96 / 160, RESET = 0.9, NEW = 0.84; // finger gap on the mug, and the mug's timetable
const BUNDLE = 26, CHUNK = 32, LEAD = 14, NFE = 10; // trajectories, steps per action chunk, frames it is shown early, Euler steps
const ROWS = 9, COLS = 20, RANK = 8, OUT_DIM = 24, GAP = 0.078, colY = (c: number) => (c - (COLS - 1) / 2) * GAP - 0.42; // set aside so the arm does not hide the field
const gauss = (i: number, k: number) => sqrt(-2 * Math.log(hash(i, k) * 0.998 + 0.001)) * cos(TAU * hash(i, k + 0.37));

export default { seconds: 10, limits: { solids: 1100, lines: 9000 }, async build(w) {
  const arm = await Robot.load(w, 'panda'), { q, tip, a, b } = arm.move('pick'), S = q.length;
  const grip = (i: number) => 0.04 - (0.04 - SHUT) * ease(22.5, 27.5, i) * (1 - ease(94, 98, i));
  const joints = (u: number) => { const g = grip(fract(u) * S); const j = sample(q, u); j[6] += PI / 2; return [...j, g, g]; } /* wrist camera faces us, fingers open across the picture */, hand = (u: number) => arm.tool(arm.draw(T(), joints(u)));

  // ---- tabletop ----
  const mug = fuse(w, [lathe([[0, 0], [0.025, 0], [0.027, 0.002], [0.0295, 0.01], [0.0302, 0.084], [0.029, 0.0855], [0.0272, 0.084], [0.0265, 0.008], [0, 0.006]], 0.9), ring(0.022, 0.0296, 0.0306, 0.004, 0.25), ring(0.03, 0.0296, 0.0306, 0.0015, 0.25), tube([[0.028, 0, 0.07], [0.042, 0, 0.071], [0.0515, 0, 0.058], [0.0505, 0, 0.038], [0.041, 0, 0.024], [0.028, 0, 0.022]], 0.0036, 0.9)], 3);
  const stakes = 28, weave = range(10, (r): Part => { const z = 0.012 + r * 0.0105, R = 0.086 + 0.018 * (r / 9); return tube(range(stakes * 2, (k): V3 => { const t = (k / (stakes * 2)) * TAU, d = R + 0.0034 * cos((stakes / 2) * t + r * PI); return [d * cos(t), d * sin(t), z]; }), 0.0047, r % 3 === 1 ? 0.34 : 0.55, true, stakes * 4, 6); });
  const braid = (z: number, R: number, r: number) => [0, 1].map((s) => tube(range(72, (k): V3 => { const t = (k / 72) * TAU, e = 18 * t + s * PI; return [(R + r * cos(e)) * cos(t), (R + r * cos(e)) * sin(t), z + r * sin(e)]; }), r, 0.62, true, 200, 6));
  const basket = fuse(w, [cyl(0, 0, 0.005, 0.088, 0.008, 0.3), ...weave, ...braid(0.118, 0.1065, 0.0042), ...braid(0.006, 0.0885, 0.0036), ...around(stakes, 1).map(([x, y]): Part => [new THREE.CylinderGeometry(1, 1, 1, 6).rotateX(PI / 2), between([x * 0.086, y * 0.086, 0.004], [x * 0.1045, y * 0.1045, 0.118], 0.0026), 0.42]),
    ...[-1, 1].map((s) => tube(range(9, (k): V3 => { const t = (k / 8) * PI; return [s * (0.107 + 0.012 * sin(t)), 0.034 * cos(t), 0.116 + 0.036 * sin(t)]; }), 0.0052, 0.6))]);
  const bowl = (z: number, k: number, t: number) => lathe([[0, 0], [0.028, 0], [0.03, 0.004], [0.05, 0.02], [0.062, 0.044], [0.0605, 0.045], [0.048, 0.023], [0.026, 0.008], [0, 0.007]].map(([r, h]) => [r * k, z + h * k]), t, T(0.7, 0.03, 0));
  const things = fuse(w, [
    lathe([[0, 0.002], [0.05, 0.002], [0.055, 0.005], [0.088, 0.014], [0.088, 0.0165], [0.054, 0.0085], [0, 0.007]], 0.8, T(0.7, 0.03, 0)), ring(0.0162, 0.078, 0.08, 0.0012, 0.3, T(0.7, 0.03, -0.001)), bowl(0.008, 1, 0.13), // black bowl on a plate
    lathe([[0, 0], [0.032, 0], [0.033, 0.003], [0.0315, 0.006], [0.0315, 0.09], [0.033, 0.093], [0.032, 0.096], [0.0295, 0.096], [0.0295, 0.092], [0, 0.092]], 0.6, T(0.34, -0.42, 0)), ring(0.048, 0.0313, 0.0322, 0.062, 0.88, T(0.34, -0.42, 0)), ring(0.05, 0.032, 0.0326, 0.018, 0.25, T(0.34, -0.42, 0)), ...range(4, (k) => ring(0.0115 + k * 0.0032, 0.0312, 0.0324, 0.0014, 0.7, T(0.34, -0.42, 0))), tube([[0.34, -0.42, 0.093], [0.35, -0.42, 0.096], [0.358, -0.413, 0.095], [0.353, -0.406, 0.094]], 0.0012, 0.8), // tomato can
    rbox(0.72, -0.34, 0.019, 0.1, 0.055, 0.038, 0.003, 0.85), box(0.72, -0.34, 0.0195, 0.101, 0.03, 0.0385, 0.3), box(0.67, -0.34, 0.02, 0.0015, 0.05, 0.03, 0.6), // cream cheese
    lathe([[0, 0], [0.03, 0], [0.033, 0.004], [0.033, 0.11], [0.028, 0.13], [0.0125, 0.158], [0.0115, 0.19], [0.0135, 0.191], [0.0135, 0.198], [0.0115, 0.199], [0, 0.2]], 0.24, T(0.27, 0.43, 0)), ring(0.066, 0.0328, 0.0336, 0.06, 0.85, T(0.27, 0.43, 0)), ring(0.066, 0.0334, 0.034, 0.022, 0.35, T(0.27, 0.43, 0)), ring(0.185, 0.0112, 0.0125, 0.03, 0.55, T(0.27, 0.43, 0)), // bottle
    lathe([[0, 0], [0.04, 0], [0.041, 0.004], [0.031, 0.058], [0.032, 0.062], [0.032, 0.066], [0.03, 0.07], [0.038, 0.122], [0, 0.126]], 0.62, T(0.78, 0.38, 0), 8), lathe([[0, 0.126], [0.03, 0.128], [0.009, 0.138], [0.006, 0.141], [0.009, 0.148], [0.006, 0.155], [0, 0.156]], 0.25, T(0.78, 0.38, 0), 8), tube([[0.752, 0.404, 0.116], [0.73, 0.424, 0.118], [0.724, 0.43, 0.09], [0.732, 0.42, 0.072]], 0.0052, 0.14), // moka pot
    lathe([[0.02, 0], [0.056, 0], [0.056, 0.0018], [0.02, 0.0018]], 0.3, T(a[0], a[1], 0)), ring(0.002, 0.05, 0.0515, 0.0015, 0.6, T(a[0], a[1], 0))]);
  const table = fuse(w, [rbox(0.34, 0, -0.06, 1.22, 1.24, 0.12, 0.006, 0.13), ...range(7, (k) => box(0.34, -0.465 + k * 0.155, 0.0001, 1.21, 0.0014, 0.0008, 0.03)), ...range(14, (k) => box(-0.15 + hash(k, 4) * 0.98, -0.54 + (k % 8) * 0.155, 0.0001, 0.0014, 0.154, 0.0008, 0.03)),
    box(0.953, 0, -0.06, 0.006, 1.16, 0.075, 0.2), ...[-1, 1].flatMap((s): Part[] => [cyl(0.957, s * 0.3, -0.06, 0.009, 0.012, 0.6, 0, PI / 2), cyl(0.966, s * 0.3, -0.06, 0.013, 0.008, 0.7, 0, PI / 2), box(0.9565, s * 0.3, -0.06, 0.002, 0.52, 0.062, 0.14)]),
    cyl(0, 0, 0.004, 0.115, 0.008, 0.4), ...bolts(around(8, 0.103), 0.009, 0.0055, 0.005)]);

  // ---- cameras: agent view on a stand, wrist camera on the hand ----
  const eye: V3 = [0.74, -0.42, 0.47], agent = aim(eye, [0.5, 0, 0.04]), body: Part[] = [rbox(0, 0, -0.022, 0.05, 0.03, 0.03, 0.003, 0.7), cyl(0, 0, -0.003, 0.0125, 0.014, 0.18), ring(0.004, 0.0095, 0.0125, 0.004, 0.5), cyl(0, 0, 0.0035, 0.0062, 0.002, 1.15), box(0.018, 0, -0.0065, 0.006, 0.006, 0.002, 0.1), box(-0.018, 0, -0.0065, 0.006, 0.006, 0.002, 0.1)];
  const camera = fuse(w, body, 2), stand = fuse(w, [[new THREE.CylinderGeometry(1, 1, 1, 12).rotateX(PI / 2), between([eye[0] + 0.022, eye[1] - 0.03, 0], [eye[0] + 0.022, eye[1] - 0.03, 0.46], 0.0055), 0.45], [new THREE.CylinderGeometry(1, 1, 1, 12).rotateX(PI / 2), between([eye[0] + 0.022, eye[1] - 0.03, 0.46], at(agent, 0, 0.005, -0.03), 0.005), 0.45], cyl(eye[0] + 0.022, eye[1] - 0.03, 0.006, 0.038, 0.012, 0.28), cyl(eye[0] + 0.022, eye[1] - 0.03, 0.46, 0.011, 0.018, 0.6)]);
  const wrist = mul(T(0.062, 0, -0.072), T(0, 0, 0, 0, -0.42)), bracket = fuse(w, [box(0.046, 0, -0.096, 0.032, 0.03, 0.003, 0.5), box(0.03, 0, -0.1, 0.003, 0.04, 0.022, 0.5)]);
  const seen = (m: THREE.Matrix4, x: number, y: number, d: number, alpha: number, n: number, u: number) => { // the image plane, cut into the patches the vision encoder reads
    w.frustum(m, x, y, d, alpha, 1.1);
    for (let i = 1; i < n; i++) { const t = (2 * i) / n - 1; w.lines.add(at(m, x * t, -y, d), at(m, x * t, y, d), 0.7, alpha * 0.4); w.lines.add(at(m, -x, y * t, d), at(m, x, y * t, d), 0.7, alpha * 0.4); }
    for (let i = 0; i < n * n; i++) { const f = fract(u * 5 - i / (n * n)); w.dots.add(...at(m, x * ((2 * (i % n) + 1) / n - 1), y * ((2 * floor(i / n) + 1) / n - 1), d), x / n / 3, alpha * 1.3 * (1 - ease(0, 0.3, f)) * ease(0, 0.03, f)); }
  };

  // ---- mug poses, held by the real hand ----
  const H0 = hand(PICK), e = H0.elements, turn = atan2(e[1], e[0]) + (e[0] + e[1] < 0 ? PI : 0) - 0.75, from = T(a[0], a[1], 0.002, 0, 0, turn), held = mul(H0.clone().invert(), from), H1 = mul(hand(DROP), held), rest = mul(T(b[0], b[1], 0.012), T(0, 0, 0, 0.1, -0.08), new THREE.Matrix4().extractRotation(H1));
  const P = range(2, () => new THREE.Vector3()), Q = range(2, () => new THREE.Quaternion()), one = new THREE.Vector3(1, 1, 1);
  const mugAt = (t: number, h: THREE.Matrix4) => {
    if (t < PICK) return mul(T(0, 0, -0.1 * (1 - ease(NEW - 1, NEW - 0.96, t))), from);
    if (t < DROP) return mul(h, held);
    const s = clamp((t - DROP) / 0.013); H1.decompose(P[0], Q[0], new THREE.Vector3()); rest.decompose(P[1], Q[1], new THREE.Vector3());
    return new THREE.Matrix4().compose(new THREE.Vector3(lerp(P[0].x, P[1].x, s), lerp(P[0].y, P[1].y, s), lerp(P[0].z, P[1].z, s * s) - 0.11 * ease(RESET - 0.04, RESET, t)), Q[0].slerp(Q[1], s), one);
  };

  // ---- flow matching: the closed-form velocity for a narrow data cloud, integrated with ten Euler steps ----
  const SIG = 0.035, sd = (t: number) => sqrt((1 - t) ** 2 + (t * SIG) ** 2), slope = (t: number) => (-(1 - t) + t * SIG * SIG) / sd(t) ** 2, left = [1];
  for (let n = 0; n < NFE; n++) left.push(left[n] * (1 + slope(n / NFE) / NFE)); // how much of the starting noise is left after each step
  const chunks = range(S / CHUNK, (k) => { const goal = range(CHUNK + 1, (n) => tip[(k * CHUNK + n) % S]), mid = [0, 1, 2].map((c) => goal.reduce((s, p) => s + p[c], 0) / goal.length); return { goal, from: goal[0].map((v, c) => lerp(v, mid[c], 0.55)), start: k * CHUNK }; });
  const noise = range(BUNDLE, (j) => range(CHUNK + 1, (n) => [0, 1, 2].map((c) => gauss(j * 41 + n, c * 5 + 1) * [0.1, 0.11, 0.075][c])));

  // ---- DoRA: W' = m * (W + BA) / |W + BA|, each column projected to 3D by one fixed projection ----
  const proj = range(3, (c) => range(OUT_DIM, (o) => gauss(o, c + 60) / sqrt(OUT_DIM))), B = range(OUT_DIM, (o) => range(RANK, (r) => gauss(o * 9 + r, 70))), A = range(RANK, (r) => range(ROWS * COLS, (n) => gauss(n + r * 311, 80)));
  const columns = range(ROWS * COLS, (n) => {
    const row = floor(n / COLS), col = n % COLS, old = [0.34 * gauss(n, 90), 0.34 * gauss(n, 91), 1], d = [0, 1, 2].map((c) => proj[c].reduce((s, p, o) => s + p * range(RANK, (r) => B[o][r] * A[r][n]).reduce((x, y) => x + y), 0) * [0.17, 0.17, 0.05][c]);
    return { row, col, x: -0.42 - row * 0.085, y: colY(col), old, d, m0: 0.13 + 0.07 * hash(n, 92), m1: 0.07 + 0.2 * hash(n, 93) };
  });
  const sweep = (row: number) => 0.06 + 0.036 * row, scale = (row: number) => 0.46 + 0.024 * (ROWS - 1 - row);

  return (u) => {
    w.orbit([0.3, -0.04, 0.26], 2.4, 0.42 + 0.17 * sin(TAU * u), 0.33 + 0.03 * cos(TAU * u)); w.fog = [2.5, 4.3];
    const idx = u * S, h = hand(u); table.add(T(), 1); things.add(T(), 1); basket.add(T(b[0], b[1], 0), 1); stand.add(T(), 1); camera.add(agent, 1); bracket.add(h, 1); camera.add(mul(h, wrist), 1);
    for (const t of [u - 1, u]) if (t >= NEW - 1 && t <= RESET) mug.add(mugAt(t, h), 1);
    seen(agent, 0.125, 0.125, 0.27, 0.34, 7, u); seen(mul(h, wrist), 0.05, 0.05, 0.1, 0.42, 5, u + 0.1);

    // action chunks
    for (const { goal, from: c, start } of chunks) {
      const f = fract((idx - start + LEAD) / S) * S, step = clamp((f - 2) / (LEAD - 3)) * NFE, n = Math.min(NFE - 1, floor(step)), s = ease(0.1, 0.9, step - n), t = (n + s) / NFE, r = lerp(left[n], left[n + 1], s), done = f - LEAD;
      if (done > CHUNK) continue;
      const shown = ease(0, 2.5, f), near = ease(0.55, 1, t);
      for (let j = 0; j < BUNDLE; j++) {
        const pts = goal.map((g, k) => { const z = noise[j][k]; return [lerp(c[0], g[0], t) + r * z[0], lerp(c[1], g[1], t) + r * z[1], Math.max(0.006, lerp(c[2], g[2], t) + r * z[2])]; }), alpha = (k: number) => shown * lerp(0.1, 0.2, near) * (1 - ease(k - 0.5, k + 0.5, done)) * (1 - 0.5 * (k / CHUNK));
        for (let k = 0; k < CHUNK; k++) w.lines.add(pts[k], pts[k + 1], 0.8, alpha(k), alpha(k + 1));
        for (let k = j % 2; k <= CHUNK; k += 2) w.dots.add(pts[k][0], pts[k][1], pts[k][2], lerp(0.0032, 0.0022, near), alpha(k) * lerp(3.6, 1, near));
      }
      if (near > 0) for (let k = 0; k <= CHUNK; k++) { const v = near * (1 - ease(k - 0.5, k + 0.5, done)); w.dots.add(goal[k][0], goal[k][1], goal[k][2], 0.0052, v); if (k < CHUNK) w.lines.add(goal[k], goal[k + 1], 2, v * 0.8); }
    }

    // the weight field
    const back = 1 - ease(0.88, 0.97, u), live = pulse(0.05, 0.37, 0.025, u), row = clamp((u - 0.06) / 0.036, 0, ROWS - 1), at0 = -0.42 - row * 0.085;
    for (const { row: p, x, y, old, d, m0, m1 } of columns) {
      const s = ease(sweep(p) - 0.018, sweep(p) + 0.03, u) * back, g = ease(scale(p) - 0.015, scale(p) + 0.03, u) * back, v = old.map((o, c) => o + s * d[c]), len = hypot(...v), m = lerp(m0, m1, g), k = m / len, o: V3 = [x, y, 0], tipAt: V3 = [x + v[0] * k, y + v[1] * k, v[2] * k];
      const busy = Math.max(pulse(sweep(p), sweep(p) + 0.01, 0.025, u), pulse(scale(p), scale(p) + 0.01, 0.025, u)), tone = 0.5 + 0.7 * busy, neck: V3 = [lerp(o[0], tipAt[0], 1 - 0.028 / m), lerp(o[1], tipAt[1], 1 - 0.028 / m), lerp(0, tipAt[2], 1 - 0.028 / m)];
      w.cyl.add(between(o, neck, 0.0042), tone); w.cone.add(between(neck, tipAt, 0.0115), tone + 0.2); w.cyl.add(T(x, y, 0.002, 0, 0, 0, 0.012, 0.012, 0.004), 0.3);
      if (s > 0.01) { const l0 = hypot(...old), f = (c: number) => (old[c] / l0) * m0; w.lines.add(o, [x + f(0), y + f(1), f(2)], 0.9, 0.3 * s); } // where the column pointed before
      if (g > 0.01) w.lines.add([tipAt[0], tipAt[1], tipAt[2]], [x + (v[0] / len) * m0, y + (v[1] / len) * m0, (v[2] / len) * m0], 1.6, 0.6 * g * (0.4 + busy)); // magnitude, learned apart
    }
    // the two slim factors: A (8 by columns) rides over the row it is updating, B (outputs by 8) stands beside it
    if (live > 0.01) {
      const grow = live, p = Math.round(row);
      for (let r = 0; r < RANK; r++) {
        for (let c = 0; c < COLS; c++) { const v = Math.abs(A[r][p * COLS + c]); w.box.add(T(at0, colY(c), 0.34 + r * 0.019, 0, 0, 0, 0.006, 0.071 * grow, 0.015 * grow), 0.15 + 0.5 * v); }
        for (let o = 0; o < OUT_DIM; o++) w.box.add(T(at0, colY(-1.2) - r * 0.019, 0.02 + o * 0.0195, 0, 0, 0, 0.006, 0.015 * grow, 0.0155 * grow), 0.15 + 0.5 * Math.abs(B[o][r]));
      }
      for (let c = 0; c < COLS; c++) { const y = colY(c); w.lines.add([at0, y, 0.33], [at0, y, 0.2], 1, 0.6 * live, 0); }
    }
    for (let p = 0; p <= ROWS; p++) w.lines.add([-0.3775 - p * 0.085, colY(-0.5), 0], [-0.3775 - p * 0.085, colY(COLS - 0.5), 0], 0.7, 0.14);
    for (let c = 0; c <= COLS; c++) w.lines.add([-0.3775, colY(c - 0.5), 0], [-0.3775 - ROWS * 0.085, colY(c - 0.5), 0], 0.7, 0.14);
  };
} } satisfies Scene3D;
