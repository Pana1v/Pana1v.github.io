import { abs, at, atan2, between, clamp, cos, ease, exp, floor, fract, hash, hypot, lerp, max, min, mul, PI, range, Robot, round, sin, T, TAU, THREE, type Scene3D, type V3 } from '../kit';
import { box, drum, hit, warehouse } from './cloud-world';
// Polka: three LiDARs on a moving Jackal become one cloud. Every ray of the loop is cast from the robot's true pose, which gives the points each sensor
// can see and when. Ahead of the shell a point sits where its driver puts it: fired some time ago (by its bearing in the sweep), placed with the newest
// pose, and for corner units without the TF offset. The shell deskews it, adds the offset, drops floor and self hits, and the rest becomes voxels.
// Points are fixed spots on the real surfaces, so they glide with the error instead of reshuffling: that is what lets the video compress.
const SECONDS = 8, SIZE = 1.5, WHEEL = 0.098 * SIZE, CELL = 0.08, HOLD = 1.25; // the Jackal is drawn 1.5 times life size; HOLD: seconds a voxel lives after its last hit
interface Sensor { x: number; y: number; z: number; sweeps: number; steps: number; rings: number; lo: number; hi: number; spin: number; turns: number; pitch: number }
// mounts in the Jackal's own frame; pitch is the spacing of the drawn points; turns is how often the visible beam goes round; sweeps per loop sets the sweep time (slow on purpose, so the skew can be seen)
const SENSORS: Sensor[] = [
  { x: -0.07, y: 0, z: 0.462, sweeps: 25, steps: 480, rings: 28, lo: -0.44, hi: 0.36, spin: 1, turns: 4, pitch: 0.09 },
  { x: 0.225, y: 0.16, z: 0.243, sweeps: 31, steps: 240, rings: 6, lo: -0.13, hi: 0.2, spin: -1, turns: 5, pitch: 0.12 },
  { x: -0.225, y: -0.16, z: 0.243, sweeps: 29, steps: 240, rings: 6, lo: -0.13, hi: 0.2, spin: 1, turns: 3, pitch: 0.12 },
];
const pose = (u: number) => {
  const a = TAU * u, x = 0.02 + 1.22 * cos(a), y = -0.26 + 0.84 * sin(a) + 0.07 * sin(2 * a), dx = -1.22 * sin(a), dy = 0.84 * cos(a) + 0.14 * cos(2 * a); return { x, y, yaw: atan2(dy, dx), v: hypot(dx, dy) * TAU };
};
const THING = 1, FLOOR = 2, SELF = 3, REACH = 5;
/** when something was seen: hit times over the loop, and when the run of hits each one belongs to began */
const seenAt = (all: number[]) => {
  const t = all.sort((a, b) => a - b), times = t.filter((v, i) => !i || v - t[i - 1] > 0.01), n = times.length, gap = times.map((v, i) => (i ? v - times[i - 1] : v + SECONDS - times[n - 1])), first = gap.findIndex((g) => g > HOLD), start = new Array<number>(n).fill(-1e3);
  if (first >= 0) for (let i = 0, run = 0; i < n; i++) { const k = (first + i) % n, lap = first + i >= n ? SECONDS : 0; if (gap[k] > HOLD || !i) run = times[k] + lap; start[k] = run - lap; }
  return { times, start };
};
/** 0..1: fades in when hits begin and out when none came for HOLD seconds */
const alive = ({ times, start }: ReturnType<typeof seenAt>, t: number) => {
  let lo = 0, hi = times.length; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m + 1; else hi = m; }
  const i = (lo - 1 + times.length) % times.length, lap = lo ? 0 : SECONDS; return (1 - ease(HOLD * 0.5, HOLD, t + lap - times[i])) * ease(0, 0.3, t + lap - start[i]);
};

export default { seconds: SECONDS, limits: { solids: 900, lines: 16000, dots: 16000 }, async build(w) {
  const jackal = await Robot.load(w, 'jackal', 1), wheel = await Robot.load(w, 'jackal', 4), { prims, segs, parts } = warehouse();
  const body = [box(0, 0, 0.09, 0.42, 0.31, 0.19), box(0.125, 0, 0.226, 0.13, 0.13, 0.084), drum(-0.07, 0, 0.3, 0.014, 0.25), drum(-0.07, 0, 0.462, 0.045, 0.07), drum(0.225, 0.16, 0.235, 0.032, 0.075), drum(-0.225, -0.16, 0.235, 0.032, 0.075),
    ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(a * 0.19, b * 0.17, 0.165, 0.14, 0.09, 0.035)))];
  const own = [3, 4, 5]; // a sensor cannot see its own housing

  const bearing = (s: Sensor, id: number, turn: number) => s.spin * turn * TAU + id * 2.1;
  /** one ray of a sensor from robot pose p: distance, what it met, and the world point */
  const cast = (s: Sensor, id: number, p: { x: number; y: number; yaw: number }, az: number, el: number) => {
    const c = cos(p.yaw), n = sin(p.yaw), ox = p.x + (s.x * c - s.y * n) * SIZE, oy = p.y + (s.x * n + s.y * c) * SIZE, oz = (s.z + 0.0655) * SIZE, bx = cos(el) * cos(az), by = cos(el) * sin(az), dz = sin(el), dx = bx * c - by * n, dy = bx * n + by * c;
    let t = dz < 0 ? -oz / dz : Infinity, kind = FLOOR; for (const q of prims) { const d = hit(q, ox, oy, oz, dx, dy, dz); if (d < t) { t = d; kind = THING; } }
    for (let i = 0; i < body.length; i++) if (i !== own[id]) { const d = hit(body[i], s.x, s.y, s.z, bx, by, dz) * SIZE; if (d < t) { t = d; kind = SELF; } }
    return { t, kind, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, dx, dy, dz, bx, by };
  };
  const cell = (size: number, ...v: number[]) => v.map((a) => floor(a / size)).join(), tilt = (s: Sensor, r: number) => lerp(s.lo, s.hi, r / (s.rings - 1));
  // ---- cast every ray of the loop, and keep one point per patch of surface and sensor, with the times it was hit
  const filled = new Map<string, number[]>(), clouds = SENSORS.map((s, id) => {
    const spots = new Map<string, { x: number; y: number; z: number; kind: number; t: number[] }>(), shots = s.sweeps * s.steps;
    for (let k = 0; k < shots; k++) { const p = pose(k / shots), t = (k / shots) * SECONDS; for (let r = 0; r < s.rings; r++) {
      const h = cast(s, id, p, bearing(s, id, (k % s.steps) / s.steps), tilt(s, r)); if (h.t > REACH || h.kind === SELF || (h.kind === FLOOR && id)) continue;
      const key = h.kind + ':' + cell(h.kind === FLOOR ? 0.2 : s.pitch, h.x, h.y, h.z), spot = spots.get(key); if (spot) spot.t.push(t); else spots.set(key, { x: h.x, y: h.y, z: h.z, kind: h.kind, t: [t] });
      if (h.kind === THING) { const v = cell(CELL, h.x + h.dx * 0.004, h.y + h.dy * 0.004, h.z + h.dz * 0.004), list = filled.get(v); if (list) list.push(t); else filled.set(v, [t]); }
    } }
    // hits on the robot itself ride with it, so one sweep in its own frame is enough
    const self = range(s.steps / 4, (k) => range(s.rings, (r) => cast(s, id, { x: 0, y: 0, yaw: 0 }, bearing(s, id, (k * 4) / s.steps), tilt(s, r)))).flat().filter((h) => h.kind === SELF);
    return { ...s, self, spots: [...spots.values()].filter((q) => q.t.length > 3).map((q) => ({ ...q, seen: seenAt(q.t) })) };
  });
  const voxels = [...filled].filter(([, t]) => t.length > 3).map(([key, t]) => ({ at: key.split(',').map((v) => (+v + 0.5) * CELL) as V3, seen: seenAt(t) }));
  const cubes = w.solid(new THREE.BoxGeometry(1, 1, 1), voxels.length);

  // wheels: driven by the path, rounded to whole turns so that the loop closes
  const STEPS = 800, turn = [-1, 1].map((side) => { const sum = [0]; for (let i = 0; i < STEPS; i++) { const a = pose(i / STEPS), b = pose((i + 1) / STEPS), d = b.yaw - a.yaw; sum.push(sum[i] + (hypot(b.x - a.x, b.y - a.y) - side * atan2(sin(d), cos(d)) * 0.188 * SIZE) / WHEEL); } const k = (round(sum[STEPS] / TAU) * TAU) / sum[STEPS]; return sum.map((v) => v * k); });

  const rig = (M: THREE.Matrix4, u: number) => {
    jackal.part(0, M); [-1, 1].forEach((s, i) => { const f = u * STEPS, k = min(floor(f), STEPS - 1), a = lerp(turn[i][k], turn[i][k + 1], f - k); for (const x of [-0.131, 0.131]) wheel.part(1, mul(M, T(x, s * 0.188, 0.0345, 0, a))); });
    const add = (s: 'box' | 'cyl' | 'ball' | 'cone', tone: number, ...t: Parameters<typeof T>) => w[s].add(mul(M, T(...t)), tone), rod = (a: V3, b: V3, r: number, tone: number) => w.cyl.add(between(at(M, ...a), at(M, ...b), r * SIZE), tone);
    // deck plate with its bolt grid
    add('box', 0.3, -0.04, 0, 0.187, 0, 0, 0, 0.22, 0.2, 0.006); for (const x of [-0.14, -0.1, 0.03, 0.06]) for (const y of [-0.085, 0.085]) add('cyl', 0.8, x, y, 0.191, 0, 0, 0, 0.005, 0.005, 0.005);
    // computer: finned case, fan, ports, status light
    add('box', 0.4, 0.125, 0, 0.225, 0, 0, 0, 0.126, 0.126, 0.08); range(11, (i) => add('box', 0.62, 0.125, -0.055 + i * 0.011, 0.27, 0, 0, 0, 0.118, 0.003, 0.014)); add('cyl', 0.1, 0.19, 0.03, 0.228, 0, PI / 2, 0, 0.024, 0.024, 0.004);
    range(5, (i) => add('box', 0.5, 0.193, 0.03, 0.228, u * TAU * 12 + (i * TAU) / 5, 0, 0, 0.003, 0.006, 0.04)); range(3, (i) => add('box', 0.08, 0.19, -0.02 - i * 0.016, 0.215, 0, 0, 0, 0.003, 0.01, 0.012)); add('ball', 1.7, 0.19, -0.05, 0.245, 0, 0, 0, 0.004);
    // mast: base flange, pole, collars, four stays, cable
    add('cyl', 0.5, -0.07, 0, 0.194, 0, 0, 0, 0.04, 0.04, 0.01); range(6, (i) => add('cyl', 0.9, -0.07 + 0.031 * cos(i * 1.047), 0.031 * sin(i * 1.047), 0.201, 0, 0, 0, 0.004, 0.004, 0.006)); add('cyl', 0.62, -0.07, 0, 0.305, 0, 0, 0, 0.012, 0.012, 0.22);
    for (const z of [0.215, 0.34, 0.41]) add('cyl', 0.35, -0.07, 0, z, 0, 0, 0, 0.018, 0.018, 0.012); for (const a of [0.785, 2.356, 3.927, 5.498]) rod([-0.07 + 0.014 * cos(a), 0.014 * sin(a), 0.34], [-0.07 + 0.085 * cos(a), 0.085 * sin(a), 0.19], 0.0035, 0.55);
    w.lines.path(range(16, (i) => at(M, -0.07 + 0.016 * cos(i * 0.9), 0.016 * sin(i * 0.9), 0.2 + i * 0.0145)), 1.2, 0.5);
    // multi-ring unit: finned base, dark window with one lit slot per ring, cap; the head turns with its real firing angle
    const [m, ...corners] = SENSORS, az = (s: Sensor, id: number) => bearing(s, id, fract(u * s.turns)); add('cyl', 0.45, m.x, 0, 0.424, 0, 0, 0, 0.05, 0.05, 0.016); range(18, (i) => add('box', 0.6, m.x + 0.049 * cos(i * 0.349), 0.049 * sin(i * 0.349), 0.425, 0, 0, i * 0.349, 0.007, 0.0035, 0.018));
    add('cyl', 0.1, m.x, 0, 0.462, 0, 0, 0, 0.045, 0.045, 0.058); add('cyl', 0.85, m.x, 0, 0.499, 0, 0, 0, 0.049, 0.049, 0.016); add('cyl', 0.55, m.x, 0, 0.509, 0, 0, 0, 0.034, 0.034, 0.006);
    range(8, (i) => add('box', 1.6, m.x + 0.0455 * cos(az(m, 0)), 0.0455 * sin(az(m, 0)), 0.441 + i * 0.006, 0, 0, az(m, 0), 0.003, 0.016, 0.0028));
    // corner units: bracket, body, window, cap, cable to the computer
    corners.forEach((s, i) => {
      add('box', 0.5, s.x * 0.94, s.y * 0.94, 0.19, 0, 0, atan2(s.y, s.x), 0.1, 0.06, 0.008); add('box', 0.28, s.x, s.y, 0.208, 0, 0, atan2(s.y, s.x), 0.058, 0.058, 0.028); add('cyl', 0.1, s.x, s.y, 0.238, 0, 0, 0, 0.026, 0.026, 0.034); add('cyl', 0.8, s.x, s.y, 0.263, 0, 0, 0, 0.032, 0.032, 0.016);
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add('cyl', 0.9, s.x * 0.94 + a * 0.032, s.y * 0.94 + b * 0.032, 0.196, 0, 0, 0, 0.004, 0.004, 0.006); add('box', 1.6, s.x + 0.0265 * cos(az(s, i + 1)), s.y + 0.0265 * sin(az(s, i + 1)), 0.241, 0, 0, az(s, i + 1), 0.003, 0.012, 0.014);
      w.lines.path(range(13, (k) => { const t = k / 12; return at(M, lerp(s.x, 0.1, t), lerp(s.y * 0.85, 0.05 * Math.sign(s.y), t), 0.2 + 0.03 * sin(PI * t)); }), 1.6, 0.45);
    });
    rod([-0.18, 0.1, 0.19], [-0.19, 0.1, 0.36], 0.003, 0.5); add('cyl', 0.15, -0.18, 0.1, 0.2, 0, 0, 0, 0.007, 0.007, 0.03); // antenna
  };

  return (phase) => {
    const u = fract(phase), t = u * SECONDS, p = pose(u), c = cos(p.yaw), s = sin(p.yaw), M = T(p.x, p.y, 0.0655 * SIZE, 0, 0, p.yaw, SIZE);
    // the shell leaves the robot, crosses the building, and later a second front hands space back to raw data
    const v = fract(u + 0.27), R = -0.4 + 7.4 * clamp((v - 0.13) / 0.47) ** 1.15, out = -0.6 + 7.6 * clamp((v - 0.83) / 0.15);
    w.fog = [7.4, 11.5]; w.ink = 0.3; w.orbit([0.02 + 0.14 * p.x, 0.02 + 0.1 * p.y, 0.46], 6.4, -PI / 2 + 0.34 + 0.16 * sin(TAU * u), 0.47 + 0.03 * cos(TAU * u), 38);
    w.box.add(T(0, 0, -0.03, 0, 0, 0, 7.6, 7.6, 0.06), 0.035); rig(M, u);
    const taken = (x: number, y: number) => { const d = hypot(x - p.x, y - p.y); return ease(0.5, 1, R - d) * (1 - ease(-0.2, 0.3, out - d)); };
    for (const { p: q, tone, lying } of parts) { const k = 0.045 * taken(q.x, q.y), g = (h: number) => 2 * max(h * 0.4, h - k); w[q.r ? 'cyl' : 'box'].add(T(q.x, q.y, q.z, lying ? PI / 2 : 0, 0, atan2(q.s, q.c), q.r ? g(q.hx) / 2 : g(q.hx), q.r ? g(q.hy) / 2 : g(q.hy), g(q.hz)), tone); } // drawn a little smaller once its voxels stand in front
    for (const [a, b, alpha] of segs) { const d = hypot((a[0] + b[0]) / 2 - p.x, (a[1] + b[1]) / 2 - p.y), done = ease(0.3, 0.9, R - d) * (1 - ease(0, 0.5, out - d)); w.lines.add(a, b, 1, alpha * (1 - done)); }
    // path, with the direction of travel
    range(120, (i) => { const a = pose(i / 120), b = pose((i + 0.5) / 120), back = fract(u - i / 120); w.lines.add([a.x, a.y, 0.004], [b.x, b.y, 0.004], 1.6, 0.14 + 0.6 * exp(-back * 7)); });

    const cam = w.camera.position, here = { x: p.x, y: p.y, yaw: p.yaw };
    /** same place in the picture, but k metres nearer: a skewed point that falls inside a dark box stays visible */
    const nearer = (x: number, y: number, z: number, k: number): [V3, number] => { const f = k / hypot(cam.x - x, cam.y - y, cam.z - z); return [[lerp(x, cam.x, f), lerp(y, cam.y, f), lerp(z, cam.z, f)], 1 - f]; };
    clouds.forEach((g, id) => {
      const eye = at(M, g.x, g.y, g.z), az = bearing(g, id, fract(u * g.turns)), period = 1 / g.sweeps, tx = id ? (g.x * c - g.y * s) * SIZE : 0, ty = id ? (g.x * s + g.y * c) * SIZE : 0;
      for (let r = 0; r < g.rings; r += id ? 1 : 2) { const h = cast(g, id, here, az, tilt(g, r)); if (h.kind === SELF) continue; const k = h.t > REACH ? REACH / h.t : 1; if (Number.isFinite(h.t)) w.lines.add(eye, [lerp(eye[0], h.x, k), lerp(eye[1], h.y, k), lerp(eye[2], h.z, k)], 1, 0.34, 0.04); } // the beam, cast live
      for (const q of g.spots) {
        const d = hypot(q.x - p.x, q.y - p.y, q.z * 0.6), back = ease(0, 0.5, out - d), fixed = back > 0 ? 0 : ease(0, 0.5, R - d), cube = back > 0 ? 0 : ease(0.45, 0.9, R - d); if (cube >= 1 || (q.kind === FLOOR && fixed >= 1)) continue;
        // how far into the sweep this bearing fires gives its age at the end of the sweep, and so its error
        const bx = (q.x - eye[0]) * c + (q.y - eye[1]) * s, by = -(q.x - eye[0]) * s + (q.y - eye[1]) * c, into = fract((g.spin * (atan2(by, bx) - id * 2.1)) / TAU), old = pose(u - (1 - into) * period), oc = cos(old.yaw), os = sin(old.yaw), lx = (q.x - old.x) * oc + (q.y - old.y) * os, ly = -(q.x - old.x) * os + (q.y - old.y) * oc, rx = p.x + lx * c - ly * s - tx, ry = p.y + lx * s + ly * c - ty;
        const edge = lerp(min(1, into / 0.04, (1 - into) / 0.04), 1, fixed), alpha = (id === 0 ? 1 : id === 1 ? 0.7 : 0.85) * (back > 0 ? back : 1) * (1 - cube) * edge * alive(q.seen, t) * lerp(1, 0.4, ease(1.4, 3.6, d)); if (alpha < 0.02) continue;
        const x = lerp(rx, q.x, fixed), y = lerp(ry, q.y, fixed);
        if (q.kind === FLOOR) { w.dots.add(x, y, 0.014, 0.012, alpha * 0.55 * (1 - fixed)); continue; }
        const [o, k] = nearer(x, y, q.z, lerp(0.6, 0.06, fixed)); if (fixed > 0 && fixed < 1) { const f = max(0, fixed - 0.35); w.lines.add(nearer(lerp(rx, q.x, f), lerp(ry, q.y, f), q.z, 0.3)[0], o, 1.1, 0, 0.5 * alpha); }
        // each source keeps its own mark until the merge: dots, coarse dots, dashes along the sweep
        if (id === 2 && fixed < 1) { const l = 0.032 * (1 - fixed), h = hypot(rx - p.x, ry - p.y) || 1, ex = (-(ry - p.y) / h) * l, ey = ((rx - p.x) / h) * l; w.lines.add([o[0] - ex, o[1] - ey, o[2]], [o[0] + ex, o[1] + ey, o[2]], 2, alpha); }
        else w.dots.add(...o, (id === 1 ? lerp(0.021, 0.013, fixed) : 0.013) * k, alpha);
      }
      // self hits: lifted off the robot and dropped by the shell
      for (const h of g.self) { const d = hypot(h.x, h.y), back = ease(0, 0.5, out - d), fixed = back > 0 ? 0 : ease(0, 0.5, R - d), e = 1 + 1.1 * fixed; w.topDots.add(p.x + (h.x * c - h.y * s) * e, p.y + (h.x * s + h.y * c) * e, h.z + 0.25 * fixed, 0.012, 0.8 * (back > 0 ? back : 1) * (1 - fixed)); }
    });

    for (const q of voxels) {
      const d = hypot(q.at[0] - p.x, q.at[1] - p.y, q.at[2] * 0.6), on = ease(0.5, 1, R - d) * (1 - ease(-0.2, 0.3, out - d)); if (on <= 0) continue;
      const size = on * alive(q.seen, t); if (size < 0.03) continue; const pop = on < 1 ? 0.5 * sin(PI * on) : 0; cubes.add(T(...q.at, 0, 0, 0, CELL * 0.88 * size * (1 + 0.25 * pop)), 1 + pop);
    }

    // the shell: a dome of work tiles, a few of them busy at any moment
    const f = ease(0.05, 0.5, R) * (1 - ease(3.1, 4.6, R)); if (f > 0) {
      const S = (a: number, b: number): V3 => [p.x + R * cos(b) * cos(a), p.y + R * cos(b) * sin(a), 0.006 + R * sin(b)], LON = 48, LAT = 11;
      for (let b = 0; b < LAT; b++) for (let a = 0; a < LON; a++) { const A = (a / LON) * TAU, B = (b / LAT) * (PI / 2), A1 = A + TAU / LON, B1 = B + PI / 2 / LAT, id = a * 31 + b, busy = hash(id) > 0.6 ? max(0, sin(TAU * (6 * u + hash(id, 1)))) ** 6 : 0; w.lines.add(S(A, B), S(A1, B), b ? 1 : 3, f * (b ? 0.13 : 0.95)); if (a % 2 === 0 || b < 6) w.lines.add(S(A, B), S(A, B1), 1, f * 0.1); if (busy > 0.05 && b < 8) w.lines.path([S(A, B), S(A1, B), S(A1, B1), S(A, B1)], 1.6, f * 0.6 * busy, true); }
      range(96, (i) => { const a = (i / 96) * TAU, q = R + (i % 4 ? 0.05 : 0.1); w.lines.add(S(a, 0), [p.x + q * cos(a), p.y + q * sin(a), 0.006], 1.2, f * 0.7); });
    }
    if (out > 0 && abs(out) < 5) range(96, (i) => { if (i % 2) { const q = (k: number): V3 => [p.x + out * cos((k / 96) * TAU), p.y + out * sin((k / 96) * TAU), 0.006]; w.lines.add(q(i), q(i + 1), 1.6, 0.45 * (1 - ease(3, 5, out))); } });
  };
} } satisfies Scene3D;
