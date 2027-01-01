import { Hand, mix, OPEN, RELAXED } from '../hand';
import { cast, circle, cuttable, join, lathe, slice, spread, thing, type Kind } from '../surface';
import { at, between, clamp, cos, ease, floor, fract, hash, hypot, lerp, max, min, mul, PI, pulse, range, round, sin, sqrt, T, TAU, THREE, type Scene3D, type Solid, type V3 } from '../kit';
// Egocentric data pipeline: head-worn stereo camera -> SLAM track, stereo depth, hand keypoints, and action segments along the film.

/** eased keyframes: rows of [time, ...values] */
const keys = (rows: number[][], u: number) => { let i = 0; while (i < rows.length - 2 && u > rows[i + 1][0]) i++; const a = rows[i], b = rows[i + 1], t = ease(a[0], b[0], u); return a.slice(1).map((v, k) => lerp(v, b[k + 1], t)); };

// --- the task: reach, grasp, twist, lift the lid, pour, put back, close, withdraw
const CUTS = [0, 0.1, 0.18, 0.36, 0.47, 0.66, 0.76, 0.9, 1], TALL = [0.018, 0.038, 0.054, 0.028, 0.047, 0.023, 0.06, 0.013];
const HOME: V3 = [0.3, 0.05, 0], BOWL: V3 = [0.31, -0.15, 0.003], TRAY: V3 = [0.12, -0.17, 0.0138], RIM = 0.106, K = (4 * PI) / 36; // K: four of the lid's 36 ridges... half of it is one stroke
const jar = (u: number) => { const [y, z, a] = keys([[0, 0.05, 0.055, 0], [0.47, 0.05, 0.055, 0], [0.52, -0.06, 0.18, 0.35], [0.55, -0.075, 0.17, 1.75], [0.61, -0.075, 0.17, 1.78], [0.65, -0.05, 0.18, 0.3], [0.755, 0.05, 0.055, 0], [1, 0.05, 0.055, 0]], u); return mul(T(HOME[0], y, z, a), T(0, 0, -0.055)); };
const onJar: V3 = [HOME[0], HOME[1], RIM];
const reach = (u: number) => { // the right hand, as the place and turn of the lid it would hold, and how closed it is
  const [x, y, z, yaw] = keys([[0, 0.14, -0.13, 0.1, 0], [0.1, ...onJar.slice(0, 2), RIM + 0.045, -K], [0.15, ...onJar, -K], [0.18, ...onJar, -K], [0.25, ...onJar, K], [0.262, ...onJar, K], [0.29, ...onJar, -K], [0.3, ...onJar, -K], [0.36, ...onJar, K], [0.4, 0.24, -0.03, RIM + 0.075, K / 2], [0.45, ...TRAY, 0], [0.47, ...TRAY, 0], [0.56, TRAY[0] - 0.01, TRAY[1], 0.06, 0], [0.66, TRAY[0] - 0.01, TRAY[1], 0.055, 0], [0.75, ...TRAY, 0], [0.775, ...TRAY, 0], [0.81, 0.22, -0.05, RIM + 0.075, K / 2], [0.84, ...onJar, K], [0.89, ...onJar, -K], [0.905, ...onJar, -K], [0.93, 0.26, 0.02, RIM + 0.06, -K / 2], [1, 0.14, -0.13, 0.1, 0]], u);
  const shut = pulse(0.175, 0.25, 0.022, u) + pulse(0.3, 0.45, 0.01, u) + pulse(0.77, 0.89, 0.014, u); return { m: T(x, y, z, 0, 0, yaw), yaw, shut: min(1, shut) };
};
const lid = (u: number, hand = reach(u)) => { // rides with the hand while held, else waits on the jar or the tray
  if (u < 0.18) return mul(jar(u), T(0, 0, RIM, 0, 0, -K)); if (u < 0.25) return hand.m; if (u < 0.3) return T(...onJar, 0, 0, K); if (u < 0.455) return mul(hand.m, T(0, 0, 0, 0, 0, 2 * K)); if (u < 0.77) return T(...TRAY, 0, 0, 2 * K); if (u < 0.89) return mul(hand.m, T(0, 0, 0, 0, 0, 2 * K)); return T(...onJar, 0, 0, K);
};

// --- the camera on the head: x right, y down, z forward
const aim = (o: V3, to: V3) => { const z = new THREE.Vector3(...to).sub(new THREE.Vector3(...o)).normalize(), x = z.clone().cross(new THREE.Vector3(0, 0, 1)).normalize(); return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(...o); };
const rig = (u: number) => aim([0.03 + 0.06 * sin(TAU * (u + 0.1)), 0.02 + 0.13 * sin(TAU * u), 0.465 + 0.022 * sin(TAU * 2 * u + 1)], [0.3 + 0.02 * sin(TAU * u), -0.03 + 0.03 * sin(TAU * (u + 0.2)), 0.02]);
const FOV = [0.62, 0.47], see = (inv: THREE.Matrix4, p: V3) => { const q = at(inv, ...p); return [q[0] / q[2] / FOV[0], q[1] / q[2] / FOV[1], q[2]]; };

// --- the film: wraps over a sprocket at each end
const N = 16, PITCH = 0.09, LONG = N * PITCH, TOOTH = PITCH / 7, FLAT = 0.335, R = (TOOTH * 15) / TAU, MID: V3 = [0.36, -0.375, -0.062], TILT = 0.5, WIDE = 0.092;
const UP: V3 = [0, sin(TILT), cos(TILT)], OUT: V3 = [0, -cos(TILT), sin(TILT)];
const film = (s: number) => { const k = s < 0 ? -1 : 1, a = max(0, Math.abs(s) - FLAT) / R, x = k * (min(Math.abs(s), FLAT) + R * sin(a)), n = R * cos(a) - R; return { o: [MID[0] + x, MID[1] + OUT[1] * n, MID[2] + OUT[2] * n] as V3, t: [cos(a), -k * sin(a)], a }; };
const onFilm = (s: number, v: number, up = 0): V3 => { const f = film(s), [c, d] = f.t, nx = -d, nn = c; return [f.o[0] + nx * up, f.o[1] + UP[1] * v + OUT[1] * nn * up, f.o[2] + UP[2] * v + OUT[2] * nn * up]; };
const wrap = (x: number) => x - floor(x + 0.5);

export default { seconds: 12, limits: { solids: 1100, lines: 9000, dots: 16000 }, async build(w) {
  const left = await Hand.load(w, 'left'), right = await Hand.load(w, 'right');
  // everything on the bench can turn into points, so it uses its own solids, cut by the two sides of the depth sweep
  const cut: Record<Kind, Solid> = { box: w.solid(w.box.mesh.geometry, 400), cyl: w.solid(w.cyl.mesh.geometry, 300), ball: w.solid(w.ball.mesh.geometry, 200) };
  const jarShape = w.solid(lathe([[0, 0], [0.037, 0], [0.041, 0.003], [0.042, 0.008], [0.042, 0.09], [0.0405, 0.0965], [0.036, 0.101], [0.0345, 0.104], [0.0345, 0.108], [0.036, 0.1095], [0.0345, 0.111], [0.0345, 0.114], [0.036, 0.1155], [0.0345, 0.117], [0.0345, 0.122], [0.0315, 0.122], [0.0315, 0.104], [0.037, 0.092], [0.037, 0.006], [0, 0.006]], 48), 1);
  const label = w.solid(lathe([[0.042, 0.028], [0.0428, 0.0285], [0.0428, 0.0795], [0.042, 0.08]], 48), 1);
  const lidShape = w.solid(join(lathe([[0, 0.0195], [0.03, 0.0195], [0.032, 0.022], [0.0375, 0.022], [0.039, 0.0205], [0.039, 0.002], [0.0375, 0], [0.036, 0], [0.036, 0.017], [0, 0.017]], 72), ...range(36, (i) => new THREE.BoxGeometry(0.0022, 0.0028, 0.016).translate(0.0393, 0, 0.0105).rotateZ((i / 36) * TAU))), 1);
  const bowl = w.solid(lathe([[0, 0], [0.032, 0], [0.034, 0.004], [0.03, 0.007], [0.05, 0.016], [0.064, 0.032], [0.07, 0.05], [0.0685, 0.0515], [0.066, 0.05], [0.06, 0.033], [0.047, 0.02], [0.02, 0.0115], [0, 0.011]], 56), 1);
  const band = cuttable([cut.box, cut.cyl, cut.ball, jarShape, label, lidShape, bowl], 2, true);
  const unit: Record<Kind, THREE.BufferGeometry> = { box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), cyl: w.cyl.mesh.geometry, ball: new THREE.SphereGeometry(1, 12, 8).toNonIndexed() };

  // grips: real contact with the jar and the lid
  const holdJar = mul(T(0, 0, 0.056, 0, 0, -0.3), T(-0.096, 0.066, 0, -PI / 2)), jarFar = ([x, y, z]: V3) => { const q = hypot(x, y) - 0.0428, h = max(-z, z - 0.1); return min(max(q, h), 0) + hypot(max(q, 0), max(h, 0)); };
  const holdLid = mul(T(0, 0, 0, 0, 0, 0.5), T(0, 0, 0, 0, 0.6), T(-0.115, 0, 0.082)), lidFar = ([x, y, z]: V3) => { const q = hypot(x, y) - (z < 0 ? 0.043 : 0.0405), h = z - 0.022; return min(max(q, h), 0) + hypot(max(q, 0), max(h, 0)); };
  const gripJar = left.fit(holdJar, jarFar, OPEN), gripLid = right.fit(holdLid, lidFar, OPEN, true);
  const hands = (u: number) => {
    const [dx, dy, away] = keys([[0, -0.11, 0.085, 1], [0.095, 0.03, 0.08, 0], [0.145, 0, 0, 0], [0.925, 0, 0, 0], [0.96, 0.03, 0.08, 0], [1, -0.11, 0.085, 1]], u), shut = pulse(0.175, 0.9, 0.035, u), r = reach(u), ready = mix(OPEN, RELAXED, 0.35), flat = OPEN.map((a, i) => (i < 6 ? [1, 0, 0.5, -0.1, 0, 0][i] : i % 4 === 2 ? a : 0.06));
    return { l: { m: mul(T(dx, dy, 0), jar(u), holdJar), p: mix(mix(flat, RELAXED, away * 0.7), gripJar, shut) }, r: { m: mul(r.m, holdLid), p: mix(mix(ready, RELAXED, ease(0.47, 0.56, u) * (1 - ease(0.66, 0.74, u))), gripLid, r.shut) } };
  };

  // the bench, once: kind, transform, tone
  const set: [Kind, THREE.Matrix4, number][] = [], put = (k: Kind, m: THREE.Matrix4, tone: number) => set.push([k, m, tone]);
  range(5, (i) => put('box', T(0.29, -0.235 + i * 0.134, -0.016, 0, 0, 0, 0.74, 0.13, 0.032), 0.24 + 0.07 * hash(i, 3))); // planks
  for (const x of [-0.098, 0.678]) { put('box', T(x, 0.033, -0.017, 0, 0, 0, 0.032, 0.672, 0.038), 0.34); range(5, (i) => put('cyl', T(x, -0.235 + i * 0.134, 0.003, 0, 0, 0, 0.006, 0.006, 0.004), 0.7)); }
  put('box', T(0.29, -0.27, -0.06, 0, 0, 0, 0.7, 0.024, 0.055), 0.2); range(7, (i) => put('cyl', T(0.005 + i * 0.095, -0.2825, -0.06, PI / 2, 0, 0, 0.006, 0.006, 0.004), 0.6));
  range(6, (i) => put('cyl', T(-0.05 + i * 0.136, -0.272, 0.0005, 0, 0, 0, 0.0075, 0.0075, 0.002), 0.02)); // dog holes
  put('cyl', T(HOME[0], HOME[1], -0.0005, 0, 0, 0, 0.066, 0.066, 0.001), 0.5); put('cyl', T(HOME[0], HOME[1], 0, 0, 0, 0, 0.062, 0.062, 0.0012), 0.12); // mat
  put('cyl', T(TRAY[0], TRAY[1], 0.006, 0, 0, 0, 0.056, 0.056, 0.012), 0.55); put('cyl', T(TRAY[0], TRAY[1], 0.0068, 0, 0, 0, 0.051, 0.051, 0.0135), 0.16);
  [[0.05, 0.325, 0.036, 0.12], [0.145, 0.32, 0.044, 0.085], [0.245, 0.325, 0.034, 0.15], [0.34, 0.315, 0.042, 0.1], [0.435, 0.32, 0.036, 0.13]].forEach(([x, y, r, h], i) => { // canisters behind
    put('cyl', T(x, y, h / 2, 0, 0, 0, r, r, h), 0.34 + 0.16 * (i % 2)); put('cyl', T(x, y, h * 0.5, 0, 0, 0, r * 1.02, r * 1.02, h * 0.4), 0.6 - 0.2 * (i % 2)); put('cyl', T(x, y, h + 0.008, 0, 0, 0, r * 1.06, r * 1.06, 0.016), 0.24); put('cyl', T(x, y, h + 0.02, 0, 0, 0, 0.008, 0.008, 0.01), 0.6); put('ball', T(x, y, h + 0.029, 0, 0, 0, 0.011), 0.6);
  });
  put('box', T(0.57, 0.2, 0.075, 0, 0, 0.3, 0.085, 0.06, 0.15), 0.62); put('box', T(0.57, 0.2, 0.165, 0, 0, 0.3, 0.085, 0.008, 0.034), 0.5); for (const k of [-1, 1]) put('box', mul(T(0.57, 0.2, 0.161, 0, 0, 0.3), T(0, k * 0.0145, 0, k * 0.86, 0, 0, 0.083, 0.004, 0.036)), 0.55); // milk carton
  put('box', mul(T(0.57, 0.2, 0.07, 0, 0, 0.3), T(0, -0.0305, 0, 0, 0, 0, 0.06, 0.002, 0.08)), 0.2);
  put('cyl', T(0.5, 0.06, 0.045, 0, 0, 0, 0.033, 0.033, 0.09), 0.5); range(5, (i) => put('cyl', T(0.5, 0.06, 0.018 + i * 0.0135, 0, 0, 0, 0.0342, 0.0342, 0.005), 0.5)); for (const z of [0.002, 0.089]) put('cyl', T(0.5, 0.06, z, 0, 0, 0, 0.035, 0.035, 0.004), 0.75); // ribbed tin
  put('cyl', between([0.45, -0.035, 0.006], [0.6, 0.0, 0.01], 0.0055), 0.55); put('ball', T(0.625, 0.006, 0.01, 0, 0, 0.23, 0.032, 0.021, 0.009), 0.55); // spoon
  const tag = T(0.545, -0.175, 0.003, 0, 0, 0.25); put('box', mul(tag, T(0, 0, 0, 0, 0, 0, 0.118, 0.118, 0.006)), 0.9); put('box', mul(tag, T(0, 0, 0.0034, 0, 0, 0, 0.096, 0.096, 0.001)), 0.03); // calibration marker
  range(36, (i) => { const x = i % 6, y = floor(i / 6); if (x % 5 && y % 5 && hash(i, 9) > 0.45) put('box', mul(tag, T((x - 2.5) * 0.016, (y - 2.5) * 0.016, 0.0044, 0, 0, 0, 0.0158, 0.0158, 0.001)), 0.9); });
  const fixed = set.map(([k, m]) => thing(k, m)), bodies: [Kind, THREE.Matrix4][] = set.map(([k, m]) => [k, m]), bowlParts: [Kind, THREE.Matrix4][] = range(4, (i) => ['cyl', T(BOWL[0], BOWL[1], 0.008 + i * 0.012, 0, 0, 0, [0.036, 0.053, 0.063, 0.069][i], [0.036, 0.053, 0.063, 0.069][i], 0.0125)]);
  const beads = spread(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, PI / 2).rotateX(PI / 2), 190);

  // landmarks: surface points the head camera really sees at some time in the loop
  const marks: V3[] = []; range(260, (i) => { const c = rig(hash(i, 4)), o = at(c), q = at(c, (hash(i, 5) * 2 - 1) * FOV[0], (hash(i, 6) * 2 - 1) * FOV[1], 1), d = q.map((v, k) => v - o[k]), l = hypot(...d), h = cast(fixed, o, d.map((v) => v / l) as V3); if (h && marks.length < 130) marks.push(o.map((v, k) => v + (d[k] / l) * h.t) as V3); });

  // the stereo cloud: one ray per pixel from the left lens, with depth in half-pixel disparity steps. Taken once, so the points hold still; jar and lid carry their own.
  const solidBowl = bowlParts.map(([k, m]) => thing(k, m)), depth: V3[] = [], jarSkin = spread(join(lathe([[0, 0], [0.042, 0.004], [0.042, 0.09], [0.035, 0.101], [0.035, 0.12]]), new THREE.CircleGeometry(0.035, 24).translate(0, 0, 0.12)), 900), lidSkin = spread(lathe([[0.0395, 0], [0.0395, 0.022], [0, 0.022]]), 420);
  { const c = rig(0.25), o = at(c, -0.1, -0.01, 0.02), W = 128, H = 98, seen = [...fixed, ...solidBowl]; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = at(c, (((i + 0.5) / W) * 2 - 1) * FOV[0] * 1.15, (((j + 0.5) / H) * 2 - 1) * FOV[1] * 1.15, 1.02), d = q.map((a, k2) => a - o[k2]), l = hypot(...d), n = d.map((a) => a / l) as V3, hit = cast(seen, o, n); if (!hit) continue; const t = ((0.2 * 420) / (round(((0.2 * 420 * l) / hit.t) * 2) / 2)) * l; depth.push(o.map((a, k2) => a + n[k2] * t) as V3); } }

  // what the head camera films: hands, jar, bowl and lid, projected for each frame of the strip
  const shots = range(N, (k) => {
    const u = k / N, inv = rig(u).clone().invert(), h = hands(u), out: [number[], number[], number][] = [], line = (pts: V3[], a: number, closed = false) => range(pts.length - (closed ? 0 : 1), (i) => { const p = see(inv, pts[i]), q = see(inv, pts[(i + 1) % pts.length]); if (max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(q[0]), Math.abs(q[1])) < 0.96) out.push([p, q, a]); });
    for (const s of [h.l, h.r]) { const q = (s === h.l ? left : right).keypoints(s.m, s.p); range(5, (f) => line([q[0], ...q.slice(1 + f * 4, 5 + f * 4)], 1)); line([q[5], q[9], q[13], q[17], q[0]], 0.8); }
    const J = jar(u), C = lid(u); for (const z of [0, 0.1]) line(circle(0.042, z, 14).map((p) => at(J, ...p)), 0.55, true); range(4, (i) => line([[0, 0], [0, 0.1]].map(([, z]) => at(J, 0.042 * cos(i * PI / 2 + 0.7), 0.042 * sin(i * PI / 2 + 0.7), z)), 0.4));
    line(circle(0.04, 0.02, 14).map((p) => at(C, ...p)), 0.75, true); line(circle(0.07, 0.053, 18).map((p) => [p[0] + BOWL[0], p[1] + BOWL[1], p[2]]), 0.4, true); range(8, (i) => line([[i * 0.09 - 0.05, -0.302, 0], [i * 0.09 + 0.04, -0.302, 0]], 0.3)); return out;
  });

  const glasses = (m: THREE.Matrix4) => { // stereo glasses, 1.5 times life size
    const k = 1.5, g = mul(m, T(0, 0, 0, 0, 0, 0, k)), b = (s: Solid, x: number, y: number, z: number, sx: number, sy: number, sz: number, tone: number, roll = 0, pitch = 0, yaw = 0) => s.add(mul(g, T(x, y, z, roll, pitch, yaw, sx, sy, sz)), tone);
    for (const s of [-1, 1]) {
      range(22, (i) => { const a = (i / 22) * TAU, e = ((i + 1) / 22) * TAU, q = (t: number): V3 => { const c = cos(t), d = sin(t), f = (c ** 4 + d ** 4) ** -0.25; return at(g, s * 0.034 + 0.026 * c * f, 0.004 + 0.019 * d * f, 0); }; w.cyl.add(between(q(a), q(e), 0.0032 * k), 0.75); });
      b(w.box, s * 0.034, 0.004, 0.0005, 0.049, 0.035, 0.0015, 0.1); b(w.box, s * 0.0665, -0.006, -0.004, 0.014, 0.018, 0.016, 0.6); // lens, hinge block
      b(w.cyl, s * 0.066, -0.007, 0.008, 0.0062, 0.0062, 0.012, 0.35); b(w.cyl, s * 0.066, -0.007, 0.0145, 0.0068, 0.0068, 0.002, 0.85); b(w.cyl, s * 0.066, -0.007, 0.0158, 0.0042, 0.0042, 0.001, 0.03); b(w.ball, s * 0.0645, -0.0085, 0.0162, 0.0012, 0.0012, 0.0008, 1.6);
      b(w.box, s * 0.0715, -0.005, -0.052, 0.0045, 0.011, 0.09, 0.55); b(w.box, s * 0.0725, -0.005, -0.04, 0.005, 0.014, 0.038, 0.4); range(5, (i) => b(w.box, s * 0.0752, -0.005, -0.028 - i * 0.006, 0.0012, 0.009, 0.0025, 0.15)); // temple, battery with vents
      b(w.box, s * 0.07, 0.004, -0.108, 0.0045, 0.01, 0.034, 0.45, 0.6); b(w.cyl, s * 0.0665, -0.006, -0.0125, 0.0025, 0.0025, 0.021, 0.8, PI / 2); b(w.ball, s * 0.009, 0.011, -0.006, 0.0035, 0.006, 0.0025, 0.3);
    }
    b(w.box, 0, -0.005, 0, 0.018, 0.006, 0.006, 0.75); b(w.box, 0, -0.0165, 0.001, 0.05, 0.007, 0.007, 0.5); b(w.cyl, 0, -0.0165, 0.005, 0.0028, 0.0028, 0.004, 0.05); for (const s of [-1, 1]) b(w.cyl, s * 0.014, -0.0165, 0.005, 0.0016, 0.0016, 0.003, 1.5);
    w.lines.path(range(16, (i) => { const t = i / 15; return at(g, 0.07 + 0.006 * sin(t * 5), 0.006 + 0.05 * t * t, -0.118 - 0.05 * t); }), 2, (t) => 0.7 * (1 - t));
  };

  return (u) => {
    const v = fract(u), act = max(0, CUTS.findIndex((c, i) => v >= c && v < CUTS[i + 1])), cam = rig(v), inv = cam.clone().invert(), h = hands(v), J = jar(v), C = lid(v);
    w.camera.near = 0.5; w.fog = [1.8, 3.2]; w.orbit([0.285, -0.05, 0.002], 1.98, -1.2 + 0.05 * sin(TAU * u), 0.43 + 0.015 * cos(TAU * u), 32);

    // --- the sweep: between its two sides the bench is only what stereo can measure
    const e = clamp((v - 0.2) / 0.56), hi = lerp(-0.17, 1.14, e), lo = hi - 0.43, live = pulse(0.205, 0.755, 0.01, v); band[0].set(-1, 0, 0, lo); band[1].set(1, 0, 0, -hi);
    set.forEach(([k, m, tone]) => cut[k].add(m, tone)); jarShape.add(J, 0.6); label.add(J, 0.95); lidShape.add(C, 0.7); bowl.add(T(...BOWL), 0.8);
    const heap = ease(0.56, 0.62, v) * (1 - ease(0.8, 0.97, v)); if (heap > 0.01) beads.forEach(({ p }) => cut.ball.add(T(BOWL[0] + p[0] * 0.056 * sqrt(heap), BOWL[1] + p[1] * 0.056 * sqrt(heap), BOWL[2] + 0.012 + 0.026 * heap * (0.55 + 0.45 * p[2]), 0, 0, 0, 0.0052), 0.9));
    const flow = pulse(0.553, 0.607, 0.008, v), lip = at(J, 0, -0.033, 0.122); if (flow > 0) range(110, (i) => { const t = fract(i / 110 + v * 36), a = hash(i, 1) * TAU, r = 0.011 * sqrt(hash(i, 2)); w.ball.add(T(lip[0] + r * cos(a), lip[1] - 0.016 * t + r * sin(a) * 0.6, lerp(lip[2] + 0.004, 0.034, t * t), 0, 0, 0, 0.0042 * flow), 1); });
    if (live > 0) {
      const now: [Kind, THREE.Matrix4][] = [...bodies, ...bowlParts, ['cyl', mul(J, T(0, 0, 0.048, 0, 0, 0, 0.0425, 0.0425, 0.096))], ['cyl', mul(J, T(0, 0, 0.11, 0, 0, 0, 0.035, 0.035, 0.024))], ['cyl', mul(C, T(0, 0, 0.011, 0, 0, 0, 0.0395, 0.0395, 0.022))]];
      const dot = (x: number, y: number, z: number, k: number, a = 1) => { if (x < lo || x > hi) return; const edge = max(0, 1 - min(x - lo, hi - x) * 22); w.dots.add(x, y, z, 0.0015 + 0.001 * edge, a * (0.5 + 0.35 * hash(k, 1) + 0.3 * edge)); };
      depth.forEach((p, k) => dot(...p, k)); const eye = at(cam);
      for (const [m, skin] of [[J, jarSkin], [C, lidSkin]] as const) skin.forEach(({ p, n }, k) => { const q = at(m, ...p), t = at(m, p[0] + n[0], p[1] + n[1], p[2] + n[2]), d = eye.map((e, i) => e - q[i]), f = ((t[0] - q[0]) * d[0] + (t[1] - q[1]) * d[1] + (t[2] - q[2]) * d[2]) / hypot(...d); if (f > 0) dot(...q, k, ease(0, 0.2, f)); });
      for (const x of [lo, hi]) { // light along the cut
        if (x < -0.13 || x > 0.71) continue;
        for (const [k, m] of now) { const g = m.elements; for (const [a, b] of slice(unit[k], [g[0], g[4], g[8]], x - g[12])) w.lines.add(at(m, ...a), at(m, ...b), 1.7, live); }
        const c: V3[] = [[x, -0.3, 0.19], [x, -0.3, 0], [x, 0.37, 0], [x, 0.37, 0.19]]; w.lines.path(c, 0.8, 0.28 * live, true); const s = at(cam, 0, 0, 0.02); w.lines.add(s, c[1], 0.7, 0.3 * live, 0.1 * live); w.lines.add(s, c[2], 0.7, 0.3 * live, 0.1 * live);
      }
    }

    // --- hands and their 21 keypoints
    left.skeleton(left.draw(h.l.m, h.l.p, 0.85, [-0.5, 0.42, 0.14])); right.skeleton(right.draw(h.r.m, h.r.p, 0.85, [-0.45, -0.42, 0.24]));

    // --- head camera, its track, and the landmarks it follows
    glasses(cam); w.frustum(mul(cam, T(0, 0, 0.02)), FOV[0] * 0.13, FOV[1] * 0.13, 0.13, 0.9, 1.4);
    { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const o = at(cam), q = at(cam, x * FOV[0], y * FOV[1], 1), t = o[2] / (o[2] - q[2]); return o.map((a, k) => a + (q[k] - a) * t) as V3; }); c.forEach((p, i) => { w.lines.add(at(cam), p, 0.8, 0.32, 0.1); w.lines.add(p, c[(i + 1) % 4], 0.8, 0.22); }); } // where its view meets the bench
    w.lines.path(range(50, (i) => at(rig(v - i * 0.0092))), 1.6, (t) => 0.9 * (1 - t));
    const now = floor(v * 28); range(13, (k) => { // 28 keyframes a loop, each stays where it was taken and fades with age
      const a = (now - k) / 28, age = ((v - a) * 28) / 13, fade = (1 - age) * ease(0, 0.04, age), m = rig(a), back = m.clone().invert(); w.frustum(m, 0.022, 0.0165, 0.03, 0.75 * fade, 1); w.dots.add(...at(m), 0.0028, fade);
      let n = 0; for (let i = 0; i < marks.length && n < 3; i++) { const p = marks[(i * 7 + ((now - k + 28) % 28) * 11) % marks.length], s = see(back, p); if (Math.abs(s[0]) < 0.9 && Math.abs(s[1]) < 0.9) { n++; w.lines.add(at(m), p, 0.6, 0.16 * fade, 0.05 * fade); } }
    });
    marks.forEach((p, i) => {
      const s = see(inv, p), edge = clamp((1 - max(Math.abs(s[0]), Math.abs(s[1]))) * 8), on = edge * pulse(0.08, 0.3, 0.04, fract(v + hash(i, 7))); w.dots.add(...p, 0.0022 + 0.0016 * on, 0.35 + 0.65 * on);
      if (on > 0) { w.lines.add(at(cam, (i % 2 ? 1 : -1) * 0.1, -0.01, 0.02), p, 0.7, 0.34 * on, 0.12 * on); const c = 0.0065; if (on > 0.3) w.topLines.path([[-c, -c], [c, -c], [c, c], [-c, c]].map(([x, y]) => p.map((a, k) => a + x * cam.elements[k] + y * cam.elements[k + 4])), 1, on * 0.6, true); }
    });

    // --- film strip
    const run = v * LONG; for (let i = -33; i <= 33; i++) { // slats carry the perforations
      const s = (i - fract(run / TOOTH) + 0.5) * TOOTH; const f = film(s); if (f.a > 2.7) continue;
      const X = new THREE.Vector3(f.t[0], OUT[1] * f.t[1], OUT[2] * f.t[1]), Y = new THREE.Vector3(...UP), b = new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y)).setPosition(...f.o); w.box.add(mul(b, T(0, 0, 0, 0, 0, 0, TOOTH * 1.01, WIDE, 0.0016)), 0.13);
      for (const k of [-1, 1]) w.box.add(mul(b, T(0, k * (WIDE / 2 - 0.0075), 0.0009, 0, 0, 0, 0.0062, 0.0062, 0.0008)), 1.1);
    }
    shots.forEach((lines, k) => {
      const s = wrap(k / N - v + 0.5 / N) * LONG; if (Math.abs(s) > FLAT + 0.12) return; const near = ease(0.09, 0.02, Math.abs(s)), a = 0.5 + 0.5 * near, X = PITCH * 0.44, Y = 0.0305;
      w.lines.path([...range(7, (i) => onFilm(s - X + (i / 6) * 2 * X, Y, 0.0016)), ...range(7, (i) => onFilm(s + X - (i / 6) * 2 * X, -Y, 0.0016))], 0.9 + near, 0.35 + 0.65 * near, true);
      lines.forEach(([p, q, b]) => w.lines.add(onFilm(s + p[0] * X, -p[1] * Y, 0.0016), onFilm(s + q[0] * X, -q[1] * Y, 0.0016), 1 + 0.4 * near, a * b));
    });
    for (const k of [-1, 1]) { const c: V3 = [MID[0] + k * FLAT, MID[1] - OUT[1] * R, MID[2] - OUT[2] * R], g = (z: number, yaw = 0) => mul(T(...c, -TILT), T(0, 0, z, 0, 0, yaw)); w.cyl.add(mul(g(0), T(0, 0, 0, 0, 0, 0, R * 0.95, R * 0.95, WIDE * 0.98)), 0.3);
      for (const z of [-1, 1]) { w.cyl.add(mul(g(z * (WIDE / 2 + 0.006)), T(0, 0, 0, 0, 0, 0, R * 1.14, R * 1.14, 0.006)), 0.55); w.cyl.add(mul(g(z * (WIDE / 2 + 0.014)), T(0, 0, 0, 0, 0, 0, 0.011, 0.011, 0.012)), 0.8); range(15, (i) => w.cyl.add(mul(g(z * (WIDE / 2 + 0.0095), (-run / R) + (i / 15) * TAU), T(R * 0.78, 0, 0, 0, 0, 0, 0.0035, 0.0035, 0.002)), 0.08)); range(15, (i) => w.box.add(mul(g(z * (WIDE / 2 - 0.0075), -run / R + ((i + 0.5) / 15) * TAU), T(R * 1.02, 0, 0, 0, 0, 0, 0.007, 0.004, 0.004)), 0.8)); } }

    // --- temporal action segmentation, on the same time axis as the film
    const Y = -0.43, Z = -0.165, END = 0.365; w.box.add(T(MID[0], Y, Z - 0.006, 0, 0, 0, END * 2 + 0.03, 0.058, 0.012), 0.16);
    CUTS.slice(0, -1).forEach((c, i) => { for (const turn of [-1, 0, 1]) {
      const a = max(-END, (c + turn - v) * LONG + 0.0022), b = min(END, (CUTS[i + 1] + turn - v) * LONG - 0.0022); if (b - a < 0.001) continue; const on = i === act && !turn, t = TALL[i] * (on ? 1.06 : 1), x = MID[0] + (a + b) / 2;
      w.box.add(T(x, Y, Z + t / 2, 0, 0, 0, b - a, 0.042, t), on ? 1.45 : 0.3 + 0.05 * (i % 3)); if (!on) w.box.add(T(x, Y - 0.0212, Z + t - 0.004, 0, 0, 0, b - a, 0.001, 0.003), 0.7);
    } });
    range(33, (i) => { const s = (i - 16 - fract(run / (PITCH / 4))) * (PITCH / 4); if (Math.abs(s) < END) { const big = (((floor(run / (PITCH / 4)) + i - 16) % 4) + 4) % 4 === 0; w.lines.add([MID[0] + s, Y - 0.0295, Z - 0.001], [MID[0] + s, Y - 0.0295, Z - (big ? 0.011 : 0.006)], 1, big ? 0.9 : 0.5); } });
    const sure = (t: number) => { const f = fract(t); let d = 1; for (const c of CUTS) d = min(d, Math.abs(f - c)); return 0.25 + 0.72 * (1 - Math.exp(-d * 75)) - 0.05 * sin(f * TAU * 23) ** 2; }; // confidence dips at every change of action
    w.lines.path(range(141, (i) => { const s = lerp(-END, END, i / 140); return [MID[0] + s, Y - 0.03, Z - 0.037 + 0.027 * sure(v + s / LONG)]; }), 1.4, (t) => 0.75 * pulse(0.06, 0.94, 0.06, t)); w.lines.add([MID[0] - END, Y - 0.03, Z - 0.037], [MID[0] + END, Y - 0.03, Z - 0.037], 0.8, 0.3);
    w.dots.add(MID[0], Y - 0.031, Z - 0.037 + 0.027 * sure(v), 0.0045, 1);

    // --- playhead through film and segments
    const top = onFilm(0, WIDE / 2 + 0.012, 0.006), low = onFilm(0, -WIDE / 2 - 0.004, 0.006); w.box.add(between(top, low, 0.0026), 1.7); w.box.add(between(low, [MID[0], Y - 0.026, Z + 0.068], 0.0026), 1.7); w.box.add(between([MID[0], Y - 0.026, Z + 0.068], [MID[0], Y - 0.032, Z - 0.041], 0.0026), 1.7); w.cone.add(mul(T(...top, -TILT), T(0, 0, 0.004, PI, 0, 0, 0.009, 0.005, 0.014)), 1.7);
  };
} } satisfies Scene3D;
