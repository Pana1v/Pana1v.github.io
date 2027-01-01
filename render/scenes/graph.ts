// LEAP: a graph network scores every pick-to-pick arc, only the top k leave each node, an exact solver finds the tour, the arm drives it.
import { abs, at, atan2, cos, ease, exp, floor, fract, hash, hypot, lerp, max, min, mul, PI, pulse, range, Robot, sample, sin, T, TAU, THREE, clamp, type Scene3D, type V3 } from '../kit';
import { around, bolts, box, circle, cyl, fuse, lathe, OUT, rbox, rect, ring, slab, teeth, tube, type Part } from '../graph-parts';

const N = 10, K = 5, STEP = 40, LEN = 0.11, TOP = 0.06, AIR = 0.5; // K = 5: the real costs have only two kinds of row, so fewer arcs would cut the best tour
const HIGH = [0.034, 0.045, 0.044, 0.052, 0.024]; // gear, bracket, bottle, box, bearing

export default { seconds: 14, limits: { solids: 400 }, async build(w) {
  const arm = await Robot.load(w, 'ur5e'), { q, tip, obj, bins, to, order, cost } = arm.move('tour') as any as { q: number[][]; tip: number[][]; obj: number[][]; bins: number[][]; to: number[]; order: number[]; cost: number[][] };
  const S = tip.length, flange = (u: number) => mul(arm.tool(arm.draw(T(), sample(q, u))), OUT), place = range(N, (i) => order.indexOf(i));

  // ---- the graph: real costs, top-k arcs, every tour the solver could still choose ----
  const mean = range(N, (j) => range(N, (i) => (i === j ? 0 : cost[i][j])).reduce((a, b) => a + b) / (N - 1)), flat = cost.flat(), lo = min(...flat), hi = max(...flat);
  const rank = range(N, (i) => { const s = range(N, (j) => j).filter((j) => j !== i).sort((a, b) => cost[i][a] - mean[a] - cost[i][b] + mean[b]); return range(N, (j) => s.indexOf(j)); });
  const spot = (i: number): V3 => [obj[i][0], obj[i][1], AIR];
  const arcs = range(N * N, (n) => [floor(n / N), n % N]).filter(([i, j]) => i !== j).map(([i, j]) => {
    const a = spot(i), b = spot(j), d = hypot(b[0] - a[0], b[1] - a[1]), rise = 0.03 + 0.2 * ((cost[i][j] - lo) / (hi - lo)), side = 0.13; // dearer arcs fly higher, so i to j and j to i separate
    return { i, j, rank: rank[i][j], pts: range(19, (k): V3 => { const t = k / 18, h = 4 * t * (1 - t); return [lerp(a[0], b[0], t) - (b[1] - a[1]) * side * h, lerp(a[1], b[1], t) + (b[0] - a[0]) * side * h, AIR + rise * h]; }) };
  }), arc = (i: number, j: number) => arcs.find((a) => a.i === i && a.j === j)!;
  const tours: { c: number; o: number[] }[] = [], grow = (o: number[], c: number) => {
    const i = o[o.length - 1]; if (o.length === N) { if (rank[i][0] < K) tours.push({ c: c + cost[i][0], o }); return; }
    for (let j = 1; j < N; j++) if (rank[i][j] < K && !o.includes(j)) grow([...o, j], c + cost[i][j]);
  };
  grow([0], 0); tours.sort((a, b) => b.c - a.c);
  const best = order.reduce((s, i, k) => s + cost[i][order[(k + 1) % N]], 0);
  if (!tours.length || abs(tours[tours.length - 1].c - best) > 0.005 || order.some((i, k) => rank[i][order[(k + 1) % N]] >= K)) console.error('graph: pruning lost the best tour');
  const incumbents = [0, 0.3, 0.6, 0.85].map((f) => tours[floor(f * (tours.length - 1))].o);

  // ---- machines and parts ----
  const shape: Part[][] = [
    [slab(teeth(20, 0.037, 0.043), 0.018, around(5, 0.022).map(([x, y]) => [x, y, 0.0065]), 0.6, T(0, 0, -0.034)), ring(-0.025, 0.029, 0.033, 0.0195, 0.45), cyl(0, 0, -0.017, 0.0125, 0.034, 0.8), ring(-0.0165, 0.0125, 0.0145, 0.006, 0.35)],
    [slab(rect(0.085, 0.055), 0.004, [[-0.033, -0.018, 0.004], [-0.033, 0.018, 0.004], [0.033, -0.018, 0.004], [0.033, 0.018, 0.004]], 0.75, T(0, 0, -0.004)), ...[-1, 1].flatMap((s): Part[] => [slab(rect(0.055, 0.041), 0.004, [[-0.014, -0.004, 0.006], [0.014, -0.004, 0.006]], 0.65, mul(T(s * 0.0405, 0, -0.0245), T(0, 0, 0, PI / 2, 0, PI / 2), T(0, 0, -0.002))), box(s * 0.037, 0, -0.006, 0.004, 0.05, 0.004, 0.5)])],
    [lathe([[0, -0.055], [0.019, -0.055], [0.022, -0.051], [0.022, 0.012], [0.019, 0.024], [0.0095, 0.034], [0.0095, 0.04], [0, 0.04]], 0.85, T(0, 0, -0.022, 0, PI / 2)), ring(0, 0.0215, 0.0225, 0.036, 0.35, mul(T(-0.02, 0, -0.022, 0, PI / 2))), lathe([[0, 0.04], [0.0125, 0.04], [0.0125, 0.053], [0.011, 0.055], [0, 0.055]], 0.3, T(0, 0, -0.022, 0, PI / 2)), ...around(14, 0.0125).map(([y, z]): Part => box(0.0465, y, z - 0.022, 0.012, 0.0014, 0.0014, 0.5))],
    [rbox(0, 0, -0.026, 0.088, 0.062, 0.052, 0.003, 0.6), box(0, 0, -0.0005, 0.0885, 0.013, 0.0014, 0.9), box(0.0443, 0, -0.012, 0.0008, 0.013, 0.024, 0.9), box(-0.0443, 0, -0.012, 0.0008, 0.013, 0.024, 0.9), box(0.012, 0.0313, -0.03, 0.04, 0.0008, 0.024, 0.95), ...range(9, (k) => box(-0.003 + k * 0.0037, 0.0318, -0.032, k % 3 ? 0.001 : 0.002, 0.0006, 0.014, 0.05))],
    [ring(-0.012, 0.035, 0.043, 0.024, 0.75), ring(-0.012, 0.016, 0.022, 0.024, 0.75), ring(-0.012, 0.0275, 0.0295, 0.01, 0.3), ...around(11, 0.0285).map(([x, y]): Part => [new THREE.SphereGeometry(0.0062, 12, 8), T(x, y, -0.012), 1]), cyl(0, 0, -0.0125, 0.0161, 0.021, 0.3)],
  ], things = shape.map((p) => fuse(w, p, 8));
  const nests = HIGH.map((h, k) => { const z = TOP - h; return fuse(w, [k === 2 || k === 3 ? rbox(0, 0, z / 2, 0.12, 0.085, z, 0.002, 0.2) : lathe([[0.02, 0], [0.056, 0], [0.056, z - 0.003], [0.053, z], [0.02, z]], 0.2), ...bolts(k === 2 || k === 3 ? [[-0.054, -0.037], [0.054, -0.037], [0.054, 0.037], [-0.054, 0.037]] : around(3, 0.0495, 0.5), z, 0.0032, 0.003), ...(k === 2 ? [-1, 1].map((s) => box(0, s * 0.027, z + 0.004, 0.07, 0.006, 0.008, 0.3)) : [])], 2); });
  const long = range(9, (k) => -0.136 + k * 0.034), short = range(6, (k) => -0.095 + k * 0.038), bin = fuse(w, [
    box(0, 0, 0.004, 0.32, 0.24, 0.006, 0.16), ...[-1, 1].flatMap((s): Part[] => [box(0, s * 0.117, 0.065, 0.32, 0.005, 0.128, 0.34), box(s * 0.157, 0, 0.065, 0.005, 0.24, 0.128, 0.34), box(0, s * 0.122, 0.126, 0.336, 0.013, 0.008, 0.55), box(s * 0.162, 0, 0.126, 0.013, 0.256, 0.008, 0.55),
      box(0, s * 0.1215, 0.046, 0.322, 0.005, 0.005, 0.42), ...long.map((x) => box(x, s * 0.1215, 0.062, 0.0045, 0.006, 0.12, 0.45)), ...short.map((y) => box(s * 0.1615, y, 0.062, 0.006, 0.0045, 0.12, 0.45)), box(s * 0.1625, 0, 0.1, 0.006, 0.084, 0.026, 0.07)])], 2);
  const rig = fuse(w, [
    cyl(0, 0, 0.004, 0.0375, 0.008, 0.55), ...bolts(around(6, 0.03), -0.0005, 0.0035, 0.003), cyl(0, 0, 0.011, 0.031, 0.006, 0.2), rbox(0, 0, 0.032, 0.05, 0.044, 0.036, 0.004, 0.7), box(0, 0.0225, 0.034, 0.03, 0.002, 0.02, 0.15), ...range(3, (k) => box(-0.009 + k * 0.009, 0.0238, 0.034, 0.004, 0.001, 0.004, 1.3)),
    cyl(0, 0, 0.058, 0.0105, 0.018, 0.6), ring(0.064, 0.0105, 0.0145, 0.006, 0.4), ...range(4, (k) => lathe([[0.009, 0.068 + k * 0.009], [0.0195 - k * 0.0006, 0.0725 + k * 0.009], [0.009, 0.077 + k * 0.009]], 0.18)), lathe([[0.008, 0.102], [0.0195, 0.11], [0.018, 0.11], [0.006, 0.103]], 0.3),
    cyl(0.03, 0, 0.034, 0.0055, 0.012, 0.75, 0, PI / 2), tube([[0.034, 0, 0.034], [0.056, 0.002, 0.036], [0.072, 0.006, 0.012], [0.068, 0.01, -0.024], [0.045, 0.008, -0.046]], 0.0038, 0.28), box(0.042, 0.008, -0.046, 0.014, 0.014, 0.01, 0.35)]);
  const bench = fuse(w, [
    box(0.24, 0, -0.1, 1.16, 1.66, 0.16, 0.1), rbox(0.24, 0, -0.01, 1.18, 1.68, 0.02, 0.004, 0.17), ...[-1, 1].flatMap((s): Part[] => [box(0.24, s * 0.843, -0.05, 1.18, 0.008, 0.004, 0.5), box(0.24, s * 0.843, -0.066, 1.18, 0.008, 0.004, 0.5), box(0.833, s * 0.42, -0.1, 0.006, 0.78, 0.11, 0.17), box(0.838, s * 0.42, -0.075, 0.008, 0.12, 0.01, 0.6), ...range(8, (k) => box(0.837, s * 0.64, -0.065 - k * 0.01, 0.004, 0.16, 0.004, 0.04))]),
    ...bolts(range(5, (k) => [0.81, -0.8 + k * 0.4]), 0.002, 0.007, 0.005), ...bolts(range(2, (k) => [-0.32, -0.8 + k * 1.6]), 0.002, 0.007, 0.005), cyl(0, 0, 0.006, 0.105, 0.012, 0.4), ...bolts(around(8, 0.094), 0.013, 0.005, 0.005),
    ...bins.flatMap(([x, y]): Part[] => [box(x, y, 0.0015, 0.345, 0.265, 0.002, 0.02), ...[-1, 1].flatMap((s): Part[] => [box(x, y + s * 0.139, 0.004, 0.37, 0.012, 0.008, 0.45), box(x + s * 0.179, y, 0.004, 0.012, 0.266, 0.008, 0.45)])]),
    cyl(-0.26, 0.76, 0.1, 0.007, 0.2, 0.5), cyl(-0.26, 0.76, 0.005, 0.02, 0.01, 0.3), ...[0.35, 1.5, 0.35].flatMap((t, k): Part[] => [cyl(-0.26, 0.76, 0.215 + k * 0.03, 0.018, 0.026, t), cyl(-0.26, 0.76, 0.229 + k * 0.03, 0.019, 0.003, 0.15)])]);

  // ---- when each object is picked, dropped, cleared away and replaced ----
  const time = (k: number, f: number) => (k * STEP + f) / S, clear = [0.655, 1.03], lift = (b: number, u: number) => { const d = fract(u - (b ? 0.98 : 0.605)); return -0.16 * ease(0, 0.05, d) * (1 - ease(0.065, 0.115, d)); };
  const seats = [[-0.085, -0.05, 0], [0.085, 0.05, 0], [-0.085, 0.052, 0], [0.085, -0.052, 0], [0, 0, 0.046]], count = [0, 0];
  const jobs = order.map((i, k) => {
    const b = to[i], kind = i % 5, n = count[b]++, [sx, sy, sz] = seats[n], a = flange(time(k, 6)), z = flange(time(k, 25)), turn = mul(z, a.clone().invert()).elements, yaw = (hash(i, 3) - 0.5) * 0.5;
    const from = T(obj[i][0], obj[i][1], TOP, 0, 0, yaw - atan2(turn[1], turn[0])), held = mul(a.clone().invert(), from), rest = T(bins[b][0] + sx, bins[b][1] + sy, 0.007 + HIGH[kind] + sz, n === 4 ? 0.16 : 0, n === 4 ? 0.1 : 0, yaw);
    return { i, k, b, kind, from, held, rest, p: time(k, 6), d: time(k, 25), r: max(0.53 + 0.012 * k, time(k, 6) + 0.045) };
  });
  const P = [new THREE.Vector3(), new THREE.Vector3()], Q = [new THREE.Quaternion(), new THREE.Quaternion()], U = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const pose = (j: (typeof jobs)[0], t: number, hand: THREE.Matrix4) => {
    if (t < j.p) return mul(T(0, 0, -0.1 * (1 - ease(j.r - 1, j.r - 0.965, t))), j.from);
    if (t < j.d) return mul(hand, j.held);
    const s = clamp((t - j.d) / 0.015); mul(flange0[j.k], j.held).decompose(P[0], Q[0], U); j.rest.decompose(P[1], Q[1], U);
    return new THREE.Matrix4().compose(new THREE.Vector3(lerp(P[0].x, P[1].x, s), lerp(P[0].y, P[1].y, s), lerp(P[0].z, P[1].z, s * s) + lift(j.b, t)), Q[0].slerp(Q[1], s), one);
  }, flange0 = jobs.map((j) => flange(j.d));

  // the driven path: loaded legs fly high, empty ones return low, each as high as its share of the cost
  const trail = tip.map(([x, y, z], n) => {
    const k = floor(n / STEP), f = n % STEP, o = obj[order[k]], b = bins[to[order[k]]], next = obj[order[(k + 1) % N]], full = f >= 12 && f <= 24, back = f > 26, s = sin(PI * (full ? (f - 12) / 12 : back ? (f - 26) / 14 : 0)) ** 2;
    return { p: [x, y, z - LEN] as V3, up: s * (full ? 0.36 * hypot(o[0] - b[0], o[1] - b[1]) : 0.07 * hypot(next[0] - b[0], next[1] - b[1])), full: f >= 7 && f <= 25 };
  });
  const dot = (p: V3[], t: number, r: number, a: number) => { const f = clamp(t, 0, 0.9999) * (p.length - 1), k = floor(f), s = f - k; w.dots.add(lerp(p[k][0], p[k + 1][0], s), lerp(p[k][1], p[k + 1][1], s), lerp(p[k][2], p[k + 1][2], s), r, a); };
  const ROUND = [0.655, 0.715, 0.775], REACH = 0.055;

  return (u) => {
    w.orbit([0.29, 0.06, 0.235], 2.45, 0.5 + 0.24 * sin(TAU * u), 0.43 + 0.03 * cos(TAU * u)); w.fog = [2.5, 4.1];
    const hand = flange(u), idx = u * S; bench.add(T(), 1); rig.add(hand, 1);
    for (let x = -0.25; x < 0.8; x += 0.05) for (let y = -0.8; y < 0.81; y += 0.05) if (hypot(x, y) > 0.12 && abs(abs(y) - 0.6) + (x > 0.3 ? 9 : 0) > 0.15) w.dots.add(x, y, 0.001, 0.0028, 0.16);
    bins.forEach(([x, y], b) => bin.add(T(x, y, 0.004 + lift(b, u)), 1)); obj.forEach(([x, y], i) => nests[i % 5].add(T(x, y, 0, 0, 0, atan2(jobs[place[i]].from.elements[1], jobs[place[i]].from.elements[0])), 1));
    for (const j of jobs) for (const t of [u - 1, u, u + 1]) if (t >= j.r - 1 && t <= clear[j.b]) things[j.kind].add(pose(j, t, hand), 1);
    const holding = jobs.some((j) => u > j.p && u < j.d); w.lines.path(circle(0, 0, 0.0655, 0.0165, 18).map((p) => at(hand, ...p)), 1.6, holding ? 0.9 : 0.15, true);

    // nodes, with the features each round of messages rewrites
    const round = ROUND.reduce((s, r) => s + ease(r + REACH * 0.7, r + REACH, u), 0);
    for (let i = 0; i < N; i++) {
      const k = place[i], [x, y, z] = spot(i), born = ease(0.555 + 0.006 * k, 0.6 + 0.006 * k, u), a = u < 0.555 ? 1 - 0.75 * ease(time(k, 6), time(k, 12), u) : k < 6 ? 0.25 + 0.75 * born : 1;
      const beat = ROUND.reduce((s, r) => s + pulse(r + REACH, r + REACH, 0.012, u), 0);
      w.ball.add(T(x, y, z, 0, 0, 0, 0.0105 + 0.005 * beat), 0.35 + a * 0.9); w.lines.path(circle(x, y, z, 0.021 + 0.012 * beat, 24), 1.1, 0.55 * a, true); w.lines.add([x, y, z - 0.012], [x, y, TOP + 0.01], 0.9, 0.32 * a, 0.06 * a);
      for (let f = 0; f < 6; f++) { const g = floor(round), v = lerp(hash(i * 7 + f, 40 + (g % 3)), hash(i * 7 + f, 40 + ((g + 1) % 3)), round - g); w.dots.add(x, y, z + 0.03 + f * 0.0105, 0.0042, a * (0.12 + 0.75 * v)); }
    }
    // arcs: all of them, then messages along them, then only the top k
    for (const { i, j, rank: r, pts } of arcs) {
      const keep = r < K, k = place[i], final = 0.1 + 0.05 * (K - r), born = ease(0.56 + 0.006 * k, 0.63 + 0.006 * k, u), cut = 0.84 + 0.011 * (8 - r), learn = clamp(round / 3);
      const a = u < 0.555 ? (keep ? final * (1 - ease(0.42, 0.54, u)) : 0) : born * (keep ? lerp(0.15, final, ease(0.85, 0.9, u)) : (0.15 - 0.06 * learn + 0.3 * pulse(cut, cut, 0.008, u)) * (1 - ease(cut, cut + 0.022, u)));
      const grown = u < 0.555 ? 1 : born, n = pts.length - 1; if (a > 0.004) w.lines.path(pts.slice(0, max(2, floor(grown * n) + 1)), 0.9, (t) => a * (0.55 + 0.45 * t));
      ROUND.forEach((s) => { const t = (u - s) / REACH; if (t > 0 && t < 1) for (let e = 0; e < 3; e++) dot(pts, ease(0, 1, t) - e * 0.035, 0.0055 - e * 0.0013, (0.85 - e * 0.27) * sin(PI * t) * (0.45 + 0.07 * (8 - r))); });
    }
    // the exact solver: better and better tours, then the best one, which the arm consumes arc by arc
    const ink = (o: number[], width: number, a: number) => o.forEach((i, k) => w.lines.path(arc(i, o[(k + 1) % N]).pts, width, a));
    incumbents.forEach((o, n) => ink(o, 1.9, 0.6 * pulse(0.904 + n * 0.018, 0.916 + n * 0.018, 0.005, u)));
    order.forEach((i, k) => {
      const end = time(k + 1, 5), now = (t: number) => pulse(time(k, 8), end, 0.012, t), live = max(now(u), now(u + 1)), a = 0.5 * max(1 - ease(end, end + 0.02, u), ease(0.974, 0.988, u)) + 0.45 * live;
      w.lines.path(arc(i, order[(k + 1) % N]).pts, 2 + 1.2 * live, a);
    });
    // the tour as driven
    const seen = 1 - ease(0.978, 0.998, u), lifted = (n: number, age: number): V3 => { const { p, up } = trail[n % S]; return [p[0], p[1], p[2] + up * ease(0, 9, age)]; };
    for (let n = 0; n < idx; n++) { const age = idx - n, f = trail[n].full, a = (v: number) => seen * ((f ? 0.5 : 0.28) + 0.5 * exp(-v / 16)), head: V3 = at(hand, 0, 0, LEN); w.lines.add(lifted(n, age), age > 1 ? lifted(n + 1, age - 1) : head, f ? 2.8 : 1.5, a(age), a(max(0, age - 1))); }
  };
} } satisfies Scene3D;
