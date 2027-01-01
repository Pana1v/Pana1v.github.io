import { at, atan2, clamp, cos, ease, floor, fract, hash, hypot, lerp, max, min, mul, PI, range, Robot, sin, T, TAU, THREE, type Scene3D, type V3 } from '../kit';
import { BINS, check, correlate, FINE, fft, NX, NY, PITCH, profile, RANGE, ROBOT, ROWS, scan, stems, WINDOW, YAWS } from './fft-math';
// Global localization by FFT, one machine from left to right: a LiDAR scan tries 24 yaws; its profile across the crop rows goes through a real FFT
// (phasor ring, butterflies, helix bank); phase correlation against the map is rumble until the yaw is right, then one peak gives the pose.
const SCAN: V3 = [-4.2, 0.1, 0.52], RS = 0.78 / RANGE; // turntable centre, metres per cell on it
const RING: V3 = [-2.55, 0.05, 1.08], RR = 0.62, BIN = WINDOW / PITCH; // the ring works on the bin of the row spacing
const BX = -1.6, BL = 2.1, BANK = range(12, (i) => i + 1), HEL = (k: number): [number, number] => [-0.22 + (k - 1) * 0.165, 0.45 + (k - 1) * 0.113]; // helix axes: y, z
const CELL = 3.8 / NX, mx = (i: number) => 1.05 + i * CELL, my = (j: number) => -0.55 + j * CELL, TOP = 1.25, TALL = 0.95; // map and surface
const STEP = 3, FIRST = ROBOT.y % STEP; // ridgelines drawn: every third map row, the robot's among them
const TRIES = 20, LOCK = 0.6, HITS = 2; // wrong yaws before the right one, when it locks, and how often the signal runs through the bank per loop
/** yaws tried so far: a tick for each, a slow last one, a hold, then on into the next round */
const tries = (v: number) => { const tick = (x: number) => floor(x) + ease(0.25, 1, fract(x)); return v < 0.52 ? tick((v / 0.52) * (TRIES - 1)) : v < 0.88 ? TRIES - 1 + ease(0.52, LOCK, v) : TRIES + tick(((v - 0.88) / 0.12) * (YAWS - TRIES)); };

export default { seconds: 10, limits: { solids: 2600, lines: 30000, dots: 9000 }, async build(w) {
  const jackal = await Robot.load(w, 'jackal', 2), wheel = await Robot.load(w, 'jackal', 8), surface = correlate(), found = check(surface), first = (found.yaw - TRIES + YAWS) % YAWS;
  const spectrum = (yaw: number) => { const re = profile(yaw), im = new Float64Array(BINS), x = re.slice(), stages: number[][] = []; fft(re, im, BINS, 0, 1, false, () => stages.push(Array.from(re, (v, i) => hypot(v, im[i])))); return { x, re, im, stages }; };
  const loud = (() => { const s = spectrum(ROBOT.yaw); return hypot(s.re[BIN], s.im[BIN]); })(), tallest = max(...spectrum(ROBOT.yaw).x);
  // the strip is shown small (about 1080 px wide), so every line is drawn 1.5 times heavier
  const line = (a: V3, b: V3, width = 1, alpha = 1, alphaB = alpha) => w.lines.add(a, b, width * 1.5, alpha, alphaB), path = (pts: V3[], width = 1, alpha: number | ((t: number) => number) = 1, closed = false) => w.lines.path(pts, width * 1.5, alpha, closed);
  const leaf = w.solid(new THREE.SphereGeometry(1, 7, 5), 2200), circle = (c: V3, r: number, a: V3, b: V3, width: number, alpha: number, n = 16) => path(range(n, (i) => { const q = (i / n) * TAU, x = r * cos(q), y = r * sin(q); return [c[0] + a[0] * x + b[0] * y, c[1] + a[1] * x + b[1] * y, c[2] + a[2] * x + b[2] * y]; }), width, alpha, true);
  const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];
  const robot = (m: THREE.Matrix4, turn: number) => {
    jackal.part(0, m); for (const x of [-0.131, 0.131]) for (const s of [-1, 1]) wheel.part(1, mul(m, T(x, s * 0.188, 0.0345)));
    w.cyl.add(mul(m, T(-0.05, 0, 0.21, 0, 0, 0, 0.03, 0.03, 0.05)), 0.4); w.cyl.add(mul(m, T(-0.05, 0, 0.262, 0, 0, 0, 0.052, 0.052, 0.055)), 0.12); w.cyl.add(mul(m, T(-0.05, 0, 0.3, 0, 0, 0, 0.056, 0.056, 0.02)), 0.9); w.box.add(mul(m, T(-0.05 + 0.053 * cos(turn), 0.053 * sin(turn), 0.262, 0, 0, turn, 0.004, 0.02, 0.045)), 1.7);
  };
  const leaves = stems.filter((s) => !s.post).flatMap((s, i) => range(4, (k) => { const a = k * 2.4 + hash(i, 1) * 6, r = 0.02 + 0.012 * hash(i, k + 2), z = 0.155 + k * 0.038; return { m: T(mx(s.x) + r * cos(a), my(s.y) + r * sin(a), z, 0, 0.5, a, 0.032, 0.016, 0.007), tone: 0.34 + 0.3 * hash(i, k + 12) }; }));
  const truss = range(4, (b) => b * 32), frames = range(7, (k) => 2 + k * 10), arch = (b: number, t: number): [number, number] => [mx(b + 32 * t), 0.44 + 0.27 * sin(PI * t) ** 0.8];

  const floorAndHouse = () => {
    w.box.add(T(-0.05, 0.45, -0.06, 0, 0, 0, 10.5, 2.9, 0.12), 0.05); w.box.add(T(-0.05, -1.01, -0.07, 0, 0, 0, 10.5, 0.03, 0.05), 0.3);
    range(42, (i) => { const x = -5.17 + i * 0.25; w.cyl.add(T(x, -0.93, 0.004, 0, 0, 0, 0.012, 0.012, 0.012), 0.6); line([x, -0.88, 0.003], [x, 1.85, 0.003], 1, 0.05); }); for (const y of [-0.88, -0.84, 1.85]) line([-5.2, y, 0.003], [5.1, y, 0.003], 1, 0.22);
    // crop rows: gutters on legs, split by the cross aisle, with plants on strings
    range(ROWS, (r) => { const x = mx(PITCH * (r + 0.5)); for (const [a, b] of [[0, 39.4], [44.6, 63.5]]) { w.box.add(T(x, my((a + b) / 2), 0.115, 0, 0, 0, 0.05, (b - a) * CELL, 0.022), 0.5); w.box.add(T(x, my((a + b) / 2), 0.13, 0, 0, 0, 0.034, (b - a) * CELL, 0.014), 0.12); range(a ? 3 : 5, (i) => w.cyl.add(T(x, my(a + 1.5 + (i * (b - a - 3)) / (a ? 2 : 4)), 0.052, 0, 0, 0, 0.006, 0.006, 0.104), 0.45)); line([x, my(a), 0.4], [x, my(b), 0.4], 1, 0.2); }
      if (r) for (const s of [-0.022, 0.022]) line([mx(PITCH * r) + s, my(0), 0.01], [mx(PITCH * r) + s, my(63.5), 0.01], 1, 0.22); }); // heating-pipe rails in every aisle
    for (const l of leaves) leaf.add(l.m, l.tone); stems.forEach((s, i) => { if (!s.post) { const x = mx(s.x), y = my(s.y); line([x, y, 0.13], [x, y, 0.3], 1.4, 0.5); line([x, y, 0.3], [x, y, 0.4], 0.8, 0.15); if (hash(i, 30) > 0.35) w.ball.add(T(x + 0.016, y - 0.014, 0.16 + 0.05 * hash(i, 31), 0, 0, 0, 0.011), 1); } });
    for (const k of frames) { for (const b of [...truss, 128]) w.cyl.add(T(mx(b), my(k), 0.22, 0, 0, 0, 0.006, 0.006, 0.44), 0.5); for (const b of truss) { path(range(17, (i) => { const [x, z] = arch(b, i / 16); return [x, my(k), z]; }), 1.3, 0.34); line([mx(b), my(k), 0.44], [mx(b + 32), my(k), 0.44], 1, 0.16); for (const t of [0.25, 0.5, 0.75]) { const [x, z] = arch(b, t); line([x, my(k), z], [x, my(k), 0.44], 1, 0.12); } } }
    for (const b of truss) for (const t of range(9, (i) => i / 8)) { const [x, z] = arch(b, t); line([x, my(2), z], [x, my(62), z], 1, t === 0.5 || t === 0 ? 0.34 : 0.12); }
  };

  return (phase) => {
    const u = fract(phase), v = fract(u + 0.76), n = tries(v), yaw = ((first + n) / YAWS) * TAU, { x: bins, re, im, stages } = spectrum(yaw), run = TAU * HITS * u, lock = ease(LOCK - 0.02, LOCK + 0.01, v) * (1 - ease(0.88, 0.92, v));
    w.fog = [14, 19]; w.ink = 0.55; w.orbit([0.28, 0.35, 0.83], 11.5, -PI / 2 + 0.24 + 0.05 * sin(TAU * u), 0.38 + 0.02 * cos(TAU * u), 16); floorAndHouse();

    // ---- scan on its turntable -----------------------------------------------------------------------
    const [cx, cy, cz] = SCAN, c = cos(yaw), s = sin(yaw), R = 0.84, spin = TAU * 10 * u;
    w.cyl.add(T(cx, cy, cz - 0.04, 0, 0, 0, R, R, 0.05), 0.12); w.cyl.add(T(cx, cy, cz - 0.09, 0, 0, 0, R * 0.55, R * 0.55, 0.05), 0.3); w.cyl.add(T(cx, cy, 0.22, 0, 0, 0, 0.09, 0.09, 0.42), 0.45); w.cyl.add(T(cx, cy, 0.03, 0, 0, 0, 0.3, 0.3, 0.05), 0.35); w.cyl.add(T(cx, cy, 0.3, 0, 0, 0, 0.13, 0.13, 0.05), 0.6);
    range(8, (i) => { const a = (i * TAU) / 8; w.cyl.add(T(cx + 0.25 * cos(a), cy + 0.25 * sin(a), 0.06, 0, 0, 0, 0.018, 0.018, 0.02), 0.8); w.box.add(T(cx + 0.14 * cos(a), cy + 0.14 * sin(a), 0.12, 0, 0, a, 0.14, 0.012, 0.14), 0.3); });
    range(48, (i) => { const a = (i / 48) * TAU + yaw, q = i % 4 ? 0.975 : 0.94; line([cx + R * cos(a), cy + R * sin(a), cz - 0.012], [cx + R * q * cos(a), cy + R * q * sin(a), cz - 0.012], 1, 0.5); line([cx + R * 1.002 * cos(a), cy + R * 1.002 * sin(a), cz - 0.02], [cx + R * 1.002 * cos(a), cy + R * 1.002 * sin(a), cz - 0.06], 1, 0.3); });
    for (const r of [0.25, 0.5, 0.75]) circle([cx, cy, cz - 0.012], R * r, X, Y, 1, 0.16, 48); robot(T(cx, cy, cz + 0.01, 0, 0, yaw, 0.44), spin);
    scan.forEach(([x, y, d], i) => { const a = cx + (x * c - y * s) * RS, b = cy + (x * s + y * c) * RS, sweep = fract(atan2(y, x) / TAU - spin / TAU), fresh = sweep > 0.9 ? (sweep - 0.9) * 10 : 0; if (i % 2 === 0) for (const el of [-0.05, 0.16]) { const z = 0.13 + d * RS * el; if (z > 0 && z < 0.27) w.dots.add(a, b, cz + z, 0.011, 0.55 + 0.45 * fresh); } if (sweep > 0.965 && i % 2 === 0) line([cx, cy, cz + 0.13], [a, b, cz + 0.13], 1, 0.1, 0.6); if (i % 18 === 0) line([a, b, cz + 0.13], [a, cy + 1, cz + 0.13], 1, 0.16, 0.03); });
    // 24 candidate yaws: an open ring each, with a needle as long as its best correlation once it has been tried
    range(YAWS, (k) => { const order = (k - first + YAWS) % YAWS, a = (k / YAWS) * TAU, e: V3 = [cos(a), sin(a), 0], here = max(0, 1 - Math.abs(((order - n + YAWS * 1.5) % YAWS) - YAWS / 2)), done = ease(order - 0.5, order - 0.02, n) * ease(0, 0.02, v) * (1 - ease(0.9, 0.98, v)), q = (r: number): V3 => [cx + r * e[0], cy + r * e[1], cz - 0.03];
      circle(q(R + 0.07), 0.026 + 0.012 * here, X, Y, 1.4 + here, 0.4 + 0.6 * here); line(q(R + 0.1), q(R + 0.1 + 0.26 * surface.score[k] * done), 2.4, done * (0.35 + 0.65 * surface.score[k])); });
    w.topLines.add([cx, cy, cz + 0.005], [cx + (R + 0.04) * c, cy + (R + 0.04) * s, cz - 0.01], 2, 0.9);
    // profile across the rows, cast on the wall behind
    const px = (b: number): V3 => [cx + ((b + 0.5) / BINS - 0.5) * WINDOW * RS, cy + 1, cz + 0.55], pv = (b: number): V3 => { const q = px(b); return [q[0], q[1], q[2] + (0.55 * bins[b]) / tallest]; }; line(px(-0.5), px(BINS - 0.5), 1, 0.35);
    range(BINS, (b) => { line(px(b), pv(b), 2.6, 0.55); circle(pv(b), 0.02, X, Z, 1.2, 0.9, 10); }); path(range(BINS, pv), 1.2, 0.35);

    // ---- phasor ring: 32 samples, each needle is sample times twiddle factor; the middle needle is their sum --------
    const turn = -run * BIN, O = (x: number, z: number, y = 0): V3 => [RING[0] + x, RING[1] + y, RING[2] + z];
    circle(O(0, 0), RR, X, Z, 1.2, 0.35, 96); circle(O(0, 0, 0.03), RR + 0.075, X, Z, 1.2, 0.3, 96); circle(O(0, 0, 0.03), RR - 0.075, X, Z, 1, 0.18, 96); range(64, (i) => { const a = (i / 64) * TAU, q = i % 4 ? 0.088 : 0.1; line(O((RR + 0.075) * cos(a), (RR + 0.075) * sin(a), 0.03), O((RR + q) * cos(a), (RR + q) * sin(a), 0.03), 1, 0.3); });
    for (const x of [-0.3, 0.3]) { w.cyl.add(T(RING[0] + x, RING[1] + 0.06, 0.22, 0, 0, 0, 0.014, 0.014, 0.44), 0.45); w.box.add(T(RING[0] + x, RING[1] + 0.06, 0.02, 0, 0, 0, 0.1, 0.16, 0.03), 0.3); w.ball.add(T(RING[0] + x, RING[1] + 0.06, 0.45, 0, 0, 0, 0.024), 0.7); }
    range(BINS, (i) => { const a = (i / BINS) * TAU, x = RR * cos(a), z = RR * sin(a), q = -(TAU * BIN * i) / BINS - turn, l = 0.07 + (0.19 * bins[i]) / tallest; circle(O(x, z), 0.03, X, Z, 1.8, 0.95, 14); line(O(x, z), O(x + l * cos(q), z + l * sin(q)), 2.2, 1); line(O(x * 0.1, z * 0.1), O(x * 0.86, z * 0.86), 1, 0.07); });
    const A = hypot(re[BIN], im[BIN]) / loud, sum = atan2(im[BIN], re[BIN]) - turn; line(O(0, 0, -0.01), O(0.5 * A * cos(sum), 0.5 * A * sin(sum), -0.01), 4.5, 1); w.ball.add(T(...O(0, 0), 0, 0, 0, 0.022), 1.4); circle(O(0, 0), 0.5 * A, X, Z, 1, 0.3, 48);
    // the basis wave of that bin runs through the ring; dots slide on it, and its phasor turns in step
    const wave = (x: number): V3 => O(x, 0.36 * sin((TAU * x) / 0.84 + turn), -0.02), dial: V3 = O(0.36 * cos(turn), 0.36 * sin(turn), -0.02); path(range(121, (i) => wave(-0.98 + i * 0.0158)), 2.6, (t) => 0.95 * min(1, t * 8, (1 - t) * 8));
    line(O(0, 0, -0.02), dial, 1.6, 0.8); line(dial, wave(0), 1, 0.45); circle(O(0, 0, -0.02), 0.36, X, Z, 1, 0.22, 64); circle(wave(0), 0.026, X, Z, 1.8, 1); for (const k of [0, 0.5]) { const t = fract(u * 4 + k); w.dots.add(...wave(lerp(-0.96, 0.9, t)), 0.03, min(1, t * 10, (1 - t) * 10)); }

    // ---- butterflies on the deck: brightness is the real value after each stage ------------------------------
    const lane = (i: number) => -0.72 + i * 0.078, col = (k: number) => -3.3 + k * 0.28, peak = stages.map((g) => max(...g.slice(1), 1));
    range(BINS, (i) => { line([col(0) - 0.16, lane(i), 0.01], [col(0), lane(i), 0.01], 1, 0, 0.3); for (let k = 0; k < 6; k++) { const g = clamp(stages[k][i] / peak[k]); w.dots.add(col(k), lane(i), 0.012, 0.011, 0.25 + 0.75 * g); if (k < 5) { const faint = (x: number) => 0.04 + 0.75 * ease(0.15, 0.7, x), j = i ^ (1 << k), to = clamp(stages[k + 1][i] / peak[k + 1]); line([col(k), lane(i), 0.01], [col(k + 1), lane(i), 0.01], 1.2, faint(g), faint(to)); line([col(k), lane(j), 0.01], [col(k + 1), lane(i), 0.01], 1.2, faint(clamp(stages[k][j] / peak[k])), faint(to)); } } });

    // ---- helix bank: one complex exponential per bin, radius and start angle from the FFT ------------------------
    const cut = BX + BL * (0.5 - 0.5 * cos(TAU * 2 * u)), base = 0.13, GAIN = 0.34, parts = BANK.map((k) => ({ k, a: (GAIN * hypot(re[k], im[k])) / loud, f: atan2(im[k], re[k]), y: HEL(k)[0], z: HEL(k)[1] })), ang = (q: { k: number; f: number }, x: number) => q.k * ((TAU * (x - BX)) / BL - run) + q.f, total = (x: number) => parts.reduce((t, q) => t + q.a * cos(ang(q, x)), 0), sy = -0.72, sz = (h: number) => base + 0.14 + 0.52 * h;
    for (const q of parts) {
      const m = 40 + q.k * 16, strong = clamp((q.a / GAIN) * 1.6), P = (x: number): V3 => { const a = ang(q, x); return [x, q.y + q.a * sin(a), q.z + q.a * cos(a)]; }; line([BX, q.y, q.z], [BX + BL, q.y, q.z], 1, 0.16);
      let a = P(BX); for (let i = 1; i <= m; i++) { const x = BX + (BL * i) / m, b = P(x), near = 0.5 - 0.5 * sin(ang(q, x)); line(a, b, 1.3 + 1.6 * strong, (0.35 + 0.65 * strong) * (0.35 + 0.65 * near)); a = b; }
      for (const x of [BX, cut]) { const tip = P(x); circle([x, q.y, q.z], q.a, Y, Z, 1, 0.45, 24); line([x, q.y, q.z], tip, 1.8, 0.9); w.dots.add(...tip, 0.014, 1); } line(P(cut), [cut, sy, sz(total(cut))], 1, 0.16, 0.05);
      const from: V3 = [col(5), lane(q.k), 0.01]; path(range(17, (i) => { const t = i / 16, e = ease(0, 1, t); return [lerp(from[0], BX, t), lerp(from[1], q.y, e), lerp(from[2], q.z, e)]; }), 1.3, 0.2 + 0.6 * strong);
      // on into the ridgelines of the correlation surface
      for (const r of range(2, (i) => ((q.k - 1) * 2 + i) * STEP + FIRST).filter((j) => j < NY)) { const B = (t: number): V3 => { const e = ease(0, 1, t); return [lerp(BX + BL, mx(0), t), lerp(q.y, my(r), e), lerp(q.z, TOP, e)]; }; path(range(13, (i) => B(i / 12)), 1, 0.12 + 0.35 * strong); const t = fract(u * 6 + hash(r, 3)); w.dots.add(...B(t), 0.009, 0.8 * sin(PI * t)); }
    }
    path(range(221, (i) => { const x = BX + (BL * i) / 220; return [x, sy, sz(total(x))]; }), 3, 1); line([BX, sy, sz(0)], [BX + BL, sy, sz(0)], 1, 0.25); w.dots.add(cut, sy, sz(total(cut)), 0.028, 1); const mean = bins.reduce((a, b) => a + b, 0) / BINS;
    range(BINS, (i) => { const t = fract(i / BINS + HITS * u), x = BX + BL * t, h = (GAIN * (BINS / 2) * (bins[i] - mean)) / loud, f = min(1, t * 14, (1 - t) * 14); circle([x, sy, sz(h)], 0.022, X, Z, 1.3, 0.85 * f, 10); line([x, sy, sz(0)], [x, sy, sz(h)], 1, 0.35 * f); }); // the samples themselves: the sum must pass through them

    // ---- phase correlation over the map --------------------------------------------------------------------
    const k0 = floor(n), mix = n - k0, F = surface.fields[(first + k0) % YAWS], G = surface.fields[(first + k0 + 1) % YAWS], W = NX * FINE, val = (i: number, j: number) => { const o = j * W + i; return F[o] + (G[o] - F[o]) * mix; }, beat = mx(NX) + 0.3 - fract(u * 8) * 4.4;
    for (let j = FIRST; j < NY; j += STEP) { const y = my(j); let h0 = val(0, j); for (let i = 1; i < W; i++) { const h1 = val(i, j), x = mx(i / FINE), lit = (h: number) => 0.13 + 1.1 * clamp(h) + 0.22 * max(0, 1 - Math.abs(x - beat) / 0.25); line([mx((i - 1) / FINE), y, TOP + TALL * h0], [x, y, TOP + TALL * h1], 1.1 + 1.6 * clamp(h1), min(1, lit(h0)), min(1, lit(h1))); h0 = h1; } }
    for (let i = 0; i < W; i += 16) path(range(NY / 2, (j) => [mx(i / FINE), my(j * 2), TOP + TALL * val(i, j * 2)]), 1, 0.09);
    const corners: V3[] = [[mx(0), my(0), TOP], [mx(NX), my(0), TOP], [mx(NX), my(NY - 1), TOP], [mx(0), my(NY - 1), TOP]]; path(corners.map((q) => [q[0], q[1], TOP - 0.1]), 1.2, 0.3, true); for (const q of corners) { line([q[0], q[1], 0], [q[0], q[1], TOP], 1.2, 0.3); w.box.add(T(q[0], q[1], 0.015, 0, 0, 0, 0.07, 0.07, 0.03), 0.4); }

    // ---- the peak names the pose: beam, robot, and the scan laid over the plants it saw ----------------------------
    const qx = mx(found.px), qy = my(found.py), tip = TOP + TALL * val(found.px * FINE, found.py), fall = ease(0.6, 0.635, v), gone = 1 - ease(0.89, 0.93, v), drop = lerp(tip, 0.02, fall);
    if (lock > 0 && fall > 0) { w.topLines.add([qx, qy, tip], [qx, qy, drop], 2.6, lock, lock * 0.8); w.topLines.add([qx, qy, tip], [qx, qy, drop], 11, 0.13 * lock); w.topDots.add(qx, qy, drop, 0.03, lock * (1 - ease(0.64, 0.68, v))); range(5, (i) => { const t = fract(u * 10 + i / 5); w.topDots.add(qx, qy, lerp(tip, drop, t), 0.012, lock * sin(PI * t)); }); }
    const land = ease(0.63, 0.655, v) * gone; if (land > 0) {
      robot(T(qx, qy, 0.025 + 0.12 * (1 - land), 0, 0, ROBOT.yaw, 0.33 * land), spin);
      const ring = (r: number, a: number, width = 1.6) => { if (a > 0.01) w.topLines.path(range(40, (i) => [qx + r * cos((i / 40) * TAU), qy + r * sin((i / 40) * TAU), 0.012]), width, a, true); };
      ring(0.13, 0.95 * land, 2.4); for (const k of [0, 0.5]) { const t = fract(u * 5 + k); ring(0.13 + 0.55 * t, 0.5 * land * (1 - t) * min(1, t * 8)); } w.topLines.add([qx, qy + 0.13, 0.012], [qx, qy + 0.24, 0.012], 2.6, land);
      const reach = RANGE * ease(0.645, 0.72, v); scan.forEach(([x, y, d], i) => { if (d > reach) return; const a = mx(ROBOT.x - y), b = my(ROBOT.y + x); w.topDots.add(a, b, 0.13 + 0.09 * (i % 3), 0.008, gone * (0.45 + 0.55 * max(0, 1 - (reach - d) / 5))); if (i % 14 === 0) w.topLines.add([qx, qy, 0.1], [a, b, 0.14], 1, 0.05 * gone, 0.4 * gone); });
    }
  };
} } satisfies Scene3D;
