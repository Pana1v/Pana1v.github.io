// Intrinsic AI for Industry: find the right port among several network cards, line the two poses up, push the cable connector in by force.
import { at, atan2, between, clamp, cos, ease, exp, floor, fract, hash, lerp, mul, PI, pulse, range, Robot, sample, sin, T, TAU, THREE, type Scene3D, type V3 } from '../kit';
import { aim, around, bolts, box, circle, cyl, fuse, lathe, OUT, rbox, rect, ring, slab, tube, type Part } from '../graph-parts';

const LEN = 0.2, MOUTH = 0.145, PER = 74; // flange to plug tip; height of the port mouths (the baked path slides at 0.345 and seats at 0.295); frames per port
const TWIN = -0.04; // each card has a second cage beside the right one
// one port's schedule in frames, starting as the arm pulls out of the port before it
const LOOK = 0, SCORE = 16, HOVER = 32, TOUCH = 46, LINED = 54, SEATED = 66;

export default { seconds: 9, async build(w) {
  const arm = await Robot.load(w, 'ur5e'), { q, tip, ports } = arm.move('plug') as any as { q: number[][]; tip: number[][]; ports: number[][] }, S = q.length;
  // the last joint spins about the tool, so it can keep the connector square to the cards without moving the baked path
  let last = 0; const square = q.map((j, n) => { const e = mul(arm.tool(arm.draw(T(), j)), OUT).elements; let v = j[5] + atan2(e[1], e[0]); if (n) v -= TAU * Math.round((v - last) / TAU); last = v; return [...j.slice(0, 5), v]; });
  if (Math.abs(square[0][5] - last) > 0.3) console.error('plug: wrist does not close');

  // ---- task board ----
  const cage = (x: number): Part[] => [...[-1, 1].flatMap((s): Part[] => [box(x + s * 0.0139, 0, -0.027, 0.0012, 0.0182, 0.052, 0.72), box(x, s * 0.0089, -0.027, 0.029, 0.0012, 0.052, 0.72), ...range(3, (k) => box(x + s * 0.0128, -0.005 + k * 0.005, -0.0045, 0.001, 0.003, 0.009, 0.95))]), box(x, 0, -0.053, 0.029, 0.019, 0.0012, 0.04),
    ...range(15, (k) => cyl(x - 0.009 + (k % 5) * 0.0045, 0.0094, -0.019 - floor(k / 5) * 0.008, 0.0013, 0.0006, 0.04, PI / 2))];
  const card = fuse(w, [
    box(0.005, -0.0112, -0.0495, 0.17, 0.0024, 0.093, 0.2), ...cage(0), ...cage(TWIN), // board and cages
    slab(rect(0.178, 0.03), 0.0018, [[0, 0, 0.0128, 0.0078], [TWIN, 0, 0.0128, 0.0078], ...range(10, (k) => [0.034 + (k % 5) * 0.0095, k < 5 ? -0.0045 : 0.0045, 0.003])], 0.62, T(0, 0, -0.0016)), ...bolts([[-0.08, 0], [0.083, 0.0075]], 0.0008, 0.004, 0.002, 0.75), box(0.0895, 0, -0.009, 0.0018, 0.03, 0.018, 0.55), box(-0.0895, 0, -0.009, 0.0018, 0.03, 0.018, 0.55),
    box(0.052, -0.0075, -0.051, 0.05, 0.005, 0.05, 0.4), ...range(10, (k) => box(0.0295 + k * 0.005, 0.0025, -0.051, 0.0016, 0.016, 0.05, 0.62)), // heatsink over the controller
    ...range(4, (k) => box(-0.067 + k * 0.0165, -0.0088, -0.071, 0.0125, 0.0026, 0.0095, 0.08)), ...range(24, (k) => box(-0.0725 + (k % 12) * 0.0049 + floor(k / 12) * 0.0005, -0.0093, k < 12 ? -0.0645 : -0.0775, 0.0016, 0.0014, 0.003, 0.8)), // memory and its legs
    ...range(3, (k): Part => cyl(0.014, -0.0062, -0.063 - k * 0.0095, 0.0038, 0.0078, 0.75, PI / 2)), ...range(3, (k): Part => cyl(0.014, -0.0022, -0.063 - k * 0.0095, 0.0032, 0.0006, 0.3, PI / 2)), box(-0.072, -0.0075, -0.03, 0.012, 0.005, 0.012, 0.35), cyl(-0.072, -0.0048, -0.03, 0.0035, 0.001, 0.7, PI / 2),
    ...range(16, (k) => box(-0.068 + k * 0.0088, -0.0096, -0.0845 + (k % 2) * 0.0015, 0.0032, 0.0012, 0.0016, 0.7)), ...range(22, (k) => box(-0.055 + k * 0.0052, -0.0097, -0.0935, 0.0034, 0.0008, 0.007, 0.9)),
    ...range(9, (k) => box(-0.07 + k * 0.0172, -0.0098, -0.0835, 0.0006, 0.0005, 0.011, 0.5)), box(0.005, -0.0112, -0.0985, 0.14, 0.0105, 0.013, 0.1), box(0.085, -0.0112, -0.0955, 0.008, 0.013, 0.02, 0.55)], 3);
  const tag = (x: number, y: number, seed: number): Part[] => [box(x, y, 0.0412, 0.05, 0.05, 0.0012, 0.95), box(x, y, 0.0419, 0.04, 0.04, 0.0006, 0.02), ...range(16, (k) => k).filter((k) => hash(k, seed) > 0.5).map((k) => box(x - 0.01 + (k % 4) * 0.00667, y - 0.01 + floor(k / 4) * 0.00667, 0.0424, 0.0067, 0.0067, 0.0006, 0.95))];
  const bx = 0.545, corners = [[bx - 0.195, -0.195], [bx + 0.195, -0.195], [bx + 0.195, 0.195], [bx - 0.195, 0.195]], anchor: V3 = [0.6, -0.335, 0.045];
  const board = fuse(w, [
    rbox(0.42, 0, -0.03, 1.2, 1.3, 0.06, 0.004, 0.11), slab(rect(0.42, 0.42), 0.014, [[-0.175, 0, 0.007], [0.175, 0.09, 0.007], [0.175, -0.09, 0.007]], 0.26, T(bx, 0, 0.026)), ...corners.flatMap(([x, y]) => [cyl(x, y, 0.013, 0.008, 0.026, 0.55)]), ...bolts(corners, 0.042, 0.0062, 0.005),
    ...range(3, (k) => box(bx, 0.137 + k * 0.012, 0.0405, 0.24, 0.0025, 0.001, 0.05)), box(bx - 0.13, 0, 0.0435, 0.022, 0.25, 0.007, 0.5), ...bolts(range(5, (k) => [bx - 0.13, -0.1 + k * 0.05]), 0.048, 0.0035, 0.003), // mounting rail
    ...tag(bx - 0.165, 0.155, 21), ...tag(bx + 0.165, 0.155, 22), ...tag(bx - 0.165, -0.155, 23), ...tag(bx + 0.165, -0.155, 24),
    rbox(bx + 0.01, -0.158, 0.051, 0.13, 0.03, 0.022, 0.002, 0.3), ...range(5, (k) => box(bx - 0.042 + k * 0.026, -0.158, 0.0625, 0.018, 0.02, 0.003, 0.65)), ...range(5, (k) => box(bx - 0.042 + k * 0.026, -0.158, 0.0636, 0.0125, 0.0135, 0.0024, 0.03)), // spare port block
    box(anchor[0], anchor[1], 0.018, 0.045, 0.04, 0.036, 0.35), cyl(anchor[0], anchor[1], 0.04, 0.0105, 0.01, 0.6), cyl(anchor[0], anchor[1], 0.049, 0.0075, 0.01, 0.25), ...bolts([[anchor[0] - 0.016, anchor[1] - 0.013], [anchor[0] + 0.016, anchor[1] - 0.013]], 0.037, 0.0035, 0.003), // cable gland, then the spare coil
    tube([[anchor[0] - 0.02, anchor[1], 0.008], [0.53, -0.345, 0.0055], ...range(64, (k): V3 => { const t = (k / 64) * 4 * TAU, r = 0.052 + 0.0095 * (k / 64) * 3; return [0.45 + r * sin(t + 0.4), -0.4 + r * cos(t + 0.4), 0.0055 + 0.003 * (floor(k / 16) % 2)]; })], 0.0046, 0.2, false, 420, 8),
    cyl(0, 0, 0.006, 0.1, 0.012, 0.4), ...bolts(around(8, 0.089), 0.013, 0.005, 0.005)]);

  // ---- wrist: force sensor, gripper with jaws on x, wrist camera, connector ----
  const tool = fuse(w, [
    cyl(0, 0, 0.003, 0.0375, 0.006, 0.6), ring(0.0095, 0.02, 0.041, 0.007, 0.3), ring(0.018, 0.02, 0.0435, 0.01, 0.75), ring(0.0265, 0.02, 0.041, 0.007, 0.3), ...bolts(around(8, 0.034), -0.0005, 0.003, 0.003), ...around(12, 0.0437).map(([x, y], k) => box(x, y, 0.018, 0.0016, 0.006, 0.0055, 0.1, (k / 12) * TAU)), cyl(-0.048, 0, 0.018, 0.0055, 0.014, 0.4, 0, PI / 2), // six-axis sensor
    rbox(0, 0, 0.059, 0.084, 0.056, 0.056, 0.005, 0.72), box(0, 0.0282, 0.056, 0.05, 0.0012, 0.034, 0.16), box(0, -0.0282, 0.056, 0.05, 0.0012, 0.034, 0.16), ...range(4, (k) => box(-0.015 + k * 0.01, -0.029, 0.072, 0.0045, 0.001, 0.0028, k === 1 ? 1.5 : 0.4)), ...bolts([[-0.035, -0.021], [0.035, -0.021], [0.035, 0.021], [-0.035, 0.021]], 0.0305, 0.0034, 0.003), ...range(6, (k) => box(0.0425, -0.0125 + k * 0.005, 0.058, 0.0012, 0.002, 0.03, 0.08)),
    box(0, 0, 0.0895, 0.096, 0.03, 0.007, 0.25), ...[-1, 1].map((s) => cyl(0, s * 0.008, 0.0945, 0.0032, 0.094, 0.9, 0, PI / 2)), ...[-1, 1].flatMap((s): Part[] => [box(s * 0.029, 0, 0.0965, 0.022, 0.028, 0.012, 0.5), box(s * 0.0225, 0, 0.119, 0.0085, 0.019, 0.04, 0.62), box(s * 0.0165, 0, 0.1315, 0.005, 0.0165, 0.024, 0.12), ...range(6, (k) => box(s * 0.0142, 0, 0.1215 + k * 0.004, 0.0012, 0.0165, 0.0018, 0.3)), ...[-0.008, 0.008].map((y) => cyl(s * 0.0395, y, 0.0965, 0.0026, 0.003, 0.75, 0, PI / 2)), box(s * 0.0275, 0, 0.109, 0.003, 0.004, 0.022, 0.45)]),
    box(0.052, 0, 0.042, 0.026, 0.03, 0.004, 0.45), box(0.064, 0, 0.049, 0.004, 0.034, 0.018, 0.45)]);
  const lens = mul(T(0.084, 0, 0.066), T(0, 0, 0, 0, -0.5)), camera = fuse(w, [rbox(0, 0, -0.014, 0.024, 0.058, 0.024, 0.003, 0.68), ...[-0.018, 0.018].flatMap((y) => [cyl(0, y, -0.001, 0.0075, 0.004, 0.12), ring(0.0012, 0.0055, 0.0078, 0.002, 0.5), cyl(0, y, 0.0015, 0.0034, 0.001, 1.2)]), cyl(0, 0, -0.0005, 0.0042, 0.004, 0.1), ...range(5, (k) => box(0.0125, -0.02 + k * 0.01, -0.014, 0.0012, 0.005, 0.014, 0.25)), cyl(0, 0.032, -0.014, 0.0032, 0.01, 0.2, PI / 2)]);
  const plug = fuse(w, [ // z = 0 is the tip, the cable leaves towards +y of the flange
    box(0, 0, -0.026, 0.0235, 0.0005 + 0.0135, 0.048, 0.8), box(0, 0, -0.0012, 0.019, 0.0085, 0.003, 0.08), ...range(8, (k) => box(-0.0077 + k * 0.0022, 0, -0.0004, 0.0012, 0.006, 0.0016, 1)), ...[-1, 1].flatMap((s): Part[] => [box(s * 0.006, 0.0071, -0.024, 0.005, 0.0006, 0.03, 0.35), box(0, s * 0.0071, -0.044, 0.02, 0.0008, 0.0045, 0.3)]), box(0, -0.0076, -0.031, 0.008, 0.0022, 0.007, 0.95), box(0, -0.0074, -0.041, 0.012, 0.001, 0.014, 0.5),
    rbox(0, 0, -0.0655, 0.0265, 0.0175, 0.031, 0.0018, 0.38), ...range(5, (k) => box(0, -0.0089, -0.057 - k * 0.0042, 0.017, 0.0012, 0.0018, 0.6)), box(0, -0.0125, -0.073, 0.013, 0.0016, 0.036, 0.9), box(0, -0.0108, -0.0565, 0.013, 0.005, 0.0016, 0.9), // latch and its pull tab
    cyl(0, 0.0135, -0.068, 0.0078, 0.01, 0.25, PI / 2), ...range(6, (k) => cyl(0, 0.0205 + k * 0.0042, -0.068, 0.0074 - k * 0.0004, 0.0026, 0.3, PI / 2)), cyl(0, 0.031, -0.068, 0.0052, 0.028, 0.15, PI / 2)]);

  // ---- cable: always the same length, so it sags more when the plug comes closer ----
  const ROPE = 0.56, TUBE = 0.0045, top: V3 = [anchor[0], anchor[1], 0.053];
  const rope = (a: V3, d: V3) => {
    const curve = (s: number) => range(37, (k): V3 => { const t = k / 36, c = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]; return [0, 1, 2].map((i) => c[0] * a[i] + c[1] * (a[i] + d[i] * s) + c[2] * (top[i] + [0, -0.35, 0.94][i] * s * 0.8) + c[3] * top[i]) as V3; }), long = (p: V3[]) => p.slice(1).reduce((s, v, k) => s + Math.hypot(v[0] - p[k][0], v[1] - p[k][1], v[2] - p[k][2]), 0);
    let lo = 0.01, hi = 1.2; for (let n = 0; n < 24; n++) { const m = (lo + hi) / 2; if (long(curve(m)) < ROPE) lo = m; else hi = m; } return curve(lo);
  };

  const all = ports.flatMap(([x, y]) => [[x, y], [x + TWIN, y]]), tipPath = tip.map(([x, y, z]): V3 => [x, y, z - LEN]);
  const tipAt = (f: number): V3 => sample(tipPath, f / S) as V3;

  return (u) => {
    w.orbit([0.53, -0.03, 0.215], 1.3, 0.86 + 0.2 * sin(TAU * u), 0.44 + 0.04 * cos(TAU * u)); w.fog = [1.45, 2.45];
    const idx = u * S, f = mul(arm.tool(arm.draw(T(), sample(square, u))), OUT), nose = mul(f, T(0, 0, LEN)); board.add(T(), 1); tool.add(f, 1); camera.add(mul(f, lens), 1); plug.add(nose, 1); ports.forEach(([x, y]) => card.add(T(x, y, MOUTH), 1));
    const e = f.elements, line = rope(at(nose, 0, 0.043, -0.068), [e[4], e[5], e[6] + 0.45]);
    line.forEach((p, k) => { w.ball.add(T(...p, 0, 0, 0, TUBE), 0.26); if (k) w.cyl.add(between(line[k - 1], p, TUBE), 0.26); });
    w.frustum(mul(f, lens), 0.062, 0.05, 0.15, 0.38, 1.1); for (const s of [-0.5, 0, 0.5]) { const m = mul(f, lens); w.lines.add(at(m, 0.062 * s * 2, -0.05, 0.15), at(m, 0.062 * s * 2, 0.05, 0.15), 0.7, 0.14); w.lines.add(at(m, -0.062, 0.05 * s * 2, 0.15), at(m, 0.062, 0.05 * s * 2, 0.15), 0.7, 0.14); }

    // status lights on every bracket; the right one stays on while the plug is in
    ports.forEach(([x, y], p) => { const age = fract((idx - PER * p + HOVER) / S) * S, on = pulse(SEATED, SEATED + 11, 1.5, age); [0, 1, 2].forEach((k) => w.ball.add(T(x - 0.064 - (k % 2) * 0.008, y - 0.007 + k * 0.007, MOUTH + 0.0012, 0, 0, 0, 0.0021), k === 1 ? 0.35 + 1.4 * on : 0.5 + 0.9 * (0.5 + 0.5 * sin(TAU * ((4 + k + p) * 3 * u + hash(p, k)))))); });

    ports.forEach(([px, py], p) => {
      const age = fract((idx - PER * p + HOVER) / S) * S; if (age >= PER + 6) return;
      // blobs: one contour per candidate; then the heatmap, which settles on the right port
      const know = ease(SCORE, HOVER + 6, age), show = ease(LOOK, 7, age) * (1 - ease(TOUCH, LINED, age)), sig = lerp(0.016, 0.0072, know);
      all.forEach(([x, y], n) => { const good = n === p * 2, a = ease(2 + n, 6 + n, age) * (good ? 1 - ease(LINED, SEATED, age) : 1 - ease(SCORE + 2 + 2 * hash(n, p), SCORE + 12, age)); w.lines.path(range(30, (k): V3 => { const t = (k / 30) * TAU, r = 1 + (1 - know) * 0.1 * sin(3 * t + n * 2 + p) + (1 - know) * 0.05 * sin(7 * t + n); return [x + 0.0195 * r * cos(t), y + 0.0145 * r * sin(t), MOUTH + 0.0025]; }), good ? 1.3 + know : 1.2, a * (good ? 0.85 : 0.6), true); });
      if (show > 0.01) for (let x = 0.42; x < 0.66; x += 0.0052) for (let y = -0.135; y < 0.136; y += 0.0052) {
        const v = all.reduce((s, [cx, cy], n) => s + (n === p * 2 ? lerp(0.62, 1, know) : (0.45 + 0.5 * hash(n, p + 9)) * (1 - know) ** 1.5) * exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * sig * sig)), 0);
        if (v > 0.04) w.dots.add(x, y, MOUTH + 0.004 + 0.03 * Math.min(v, 1.2), 0.0017, Math.min(1, v) * 0.85 * show);
      }
      // pose estimates of port and connector shrink onto the truth, then the two frames meet
      const tri = pulse(SCORE + 6, SEATED + 2, 4, age), err = exp(-Math.max(0, age - SCORE - 4) / 8);
      if (tri > 0.01) {
        for (let n = 0; n < 5; n++) { const s = err * (n ? 1 : 0.35), g = (k: number) => (hash(n * 5 + p, k) - 0.5) * 2 * s; w.axes(mul(T(px + 0.05 * g(1), py + 0.05 * g(2), MOUTH + 0.03 * g(3) * 0.5 + 0.004, g(4) * 0.9, g(5) * 0.9, g(6) * 1.4)), n ? 0.03 : 0.045, tri * (n ? 0.5 * clamp(err * 6) : 1)); }
        const wob = err * 0.5; w.axes(mul(nose, T(0.03 * wob * hash(p, 31), 0.03 * wob * hash(p, 32), 0, PI + 0.5 * wob, 0.5 * wob, 0)), 0.045, tri * 0.9);
        const tipNow = at(nose); w.lines.add(tipNow, [px, py, MOUTH + 0.004], 1, 0.5 * tri * (1 - ease(TOUCH, LINED, age)));
      }
      // action chunks: overlapping predictions of the next motions, each newer one closer to the path
      const acts = pulse(SCORE + 4, SEATED - 6, 4, age); if (acts > 0.01) for (let c = 0; c < 4; c++) { const miss = 0.007 * (c + 1) / 4, pts = range(13, (k): V3 => { const ahead = k * 2, g = tipAt(Math.min(idx + ahead, idx - age + SEATED)), s = miss * (k / 12) * (age < TOUCH ? 1 : 0.3); return [g[0] + s * cos(c * 2.1 + p), g[1] + s * sin(c * 2.1 + p), g[2]]; }); w.lines.path(pts, 1, (t) => acts * 0.5 * (1 - t * 0.6)); pts.forEach((v, k) => w.dots.add(...v, 0.0013, acts * 0.8 * (1 - k / 16))); }
      // contact: a small ripple at first touch, a wider one when seated, and the force read by the sensor ring
      for (const [start, size] of [[TOUCH, 0.022], [SEATED - 1, 0.045]]) for (let k = 0; k < 2; k++) { const t = (age - start - k * 2.5) / 9; if (t > 0 && t < 1) w.lines.path(circle(px, py, MOUTH + 0.002, 0.016 + size * t, 40), 1.8, 0.9 * (1 - t) ** 1.5, true); }
      const force = 0.35 * pulse(TOUCH, LINED, 1.5, age) + 0.5 * pulse(LINED, SEATED, 1.5, age) + pulse(SEATED, SEATED + 2, 2, age);
      if (force > 0.01) range(24, (k) => { const t = (k / 24) * TAU, r = 0.047, l = 0.004 + 0.016 * Math.min(1.2, force) * (0.6 + 0.4 * cos(t - p * 2)); w.lines.add(at(f, r * cos(t), r * sin(t), 0.018), at(f, (r + l) * cos(t), (r + l) * sin(t), 0.018), 1.6, clamp(force * 1.5)); });
    });
  };
} } satisfies Scene3D;
