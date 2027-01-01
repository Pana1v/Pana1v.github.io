import { abs, at, atan2, clamp, cos, ease, exp, floor, fract, hash, hypot, json, lerp, max, min, mul, PI, range, Robot, round, sin, sqrt, T, TAU, type Scene3D, type V3 } from '../kit';
// ICRA BARN Challenge: mapless navigation. A Jackal drives a real BARN world that tiles along y. Each frame: a real 270 degree scan, sampled
// rollouts around the nominal plan checked against what stands and moves, and a breadcrumb memory in the odometry frame (tasty, then stale).
interface Barn { L: number; r: number; cyl: number[][]; path: number[][] }
const SECONDS = 12, DS = 0.02, TALL = 0.46, EYE = 0.3, MOVER = 0.13, N = 1200;
const BRANCH = { at: 138, bend: 0.3, length: 1.2 }; // a real pocket of this world: clear to enter, nothing but cylinders ahead at its end

export default { seconds: SECONDS, limits: { solids: 2600, lines: 16000, dots: 6000 }, async build(w) {
  const { L, r, cyl, path } = await json<Barn>('barn'), jackal = await Robot.load(w, 'jackal', 4);
  const near = (x: number, y: number, reach: number) => { const o: number[][] = []; for (let k = floor((y - reach) / L); k <= floor((y + reach) / L); k++) for (const c of cyl) if (hypot(c[0] - x, c[1] + k * L - y) < reach) o.push([c[0], c[1] + k * L]); return o; };

  // the main track, evenly spaced, as x, y, heading. It repeats every S samples, shifted by L
  const open = [...path, [path[0][0], path[0][1] + L]], run = [0]; for (let i = 1; i < open.length; i++) run.push(run[i - 1] + hypot(open[i][0] - open[i - 1][0], open[i][1] - open[i - 1][1]));
  const S = round(run.at(-1)! / DS), raw = range(S, (i) => { const s = (i / S) * run.at(-1)!; let j = 1; while (run[j] < s) j++; const t = (s - run[j - 1]) / (run[j] - run[j - 1]); return [lerp(open[j - 1][0], open[j][0], t), lerp(open[j - 1][1], open[j][1], t)]; });
  const wrap = (i: number) => { const k = floor(i / S); return [raw[i - k * S][0], raw[i - k * S][1] + k * L]; };
  const turn0 = range(S, (i) => { const a = wrap(i - 6), b = wrap(i + 6); return atan2(b[1] - a[1], b[0] - a[0]); });
  const turn = range(S, (i) => { let s = 0, n = 0; for (let k = -12; k <= 12; k++) { const g = exp(-k * k / 60); s += g * turn0[(i + k + S) % S]; n += g; } return s / n; });
  const main = (i: number) => [...wrap(i), turn[((i % S) + S) % S]];
  const s0 = round((run[BRANCH.at] / run.at(-1)!) * S), B = round(BRANCH.length / DS);
  const fork = [main(s0)]; for (let i = 0; i < B + 120; i++) { const [x, y, a] = fork[i], b = a + BRANCH.bend * DS; fork.push([x + cos(b) * DS, y + sin(b) * DS, b]); }

  // drive: forward into the pocket, back out, then on. Speed follows the stopping distance
  const log: { t: number; s: number; leg: number; p: number[] }[] = []; let clock = 0;
  const leg = (k: number, a: number, b: number, top: number, from: boolean, to: boolean, f: (i: number) => number[]) => {
    const n = abs(b - a), d = Math.sign(b - a);
    for (let i = 0; i <= n; i++) { log.push({ t: clock, s: a + d * i, leg: k, p: f(a + d * i) }); const e = min(from ? i : 1e9, to ? n - i : 1e9) * DS; clock += i < n ? DS / min(top, sqrt(4.4 * e) + 0.12) : 0; }
  };
  leg(0, 0, s0 + B, 1.45, false, true, (i) => (i < s0 ? main(i) : fork[i - s0])); clock += 0.4; log.push({ ...log.at(-1)!, t: clock });
  leg(1, B, 0, 0.9, true, true, (i) => fork[i]); clock += 0.15; log.push({ ...log.at(-1)!, t: clock });
  leg(2, s0, S, 1.45, true, false, main);
  const when = (k: number, s: number) => log.find((e) => e.leg === k && e.s === s)!.t / clock;
  let j = 0; const drive = range(N, (i) => { const t = (i / N) * clock; while (log[j + 1].t <= t) j++; const a = log[j], b = log[j + 1], f = (t - a.t) / (b.t - a.t); return { leg: a.leg, s: lerp(a.s, a.leg === b.leg ? b.s : a.s, f), p: a.p.map((v, k) => lerp(v, a.leg === b.leg ? b.p[k] : v, f)) }; });
  const pose = (u: number) => { const k = floor(u), f = (u - k) * N, i = floor(f) % N, a = drive[i].p, b = drive[(i + 1) % N].p, t = f - floor(f); return [lerp(a[0], b[0], t), lerp(a[1], b[1] + (i + 1 === N ? L : 0), t) + k * L, lerp(a[2], b[2], t)]; };
  // wheel angles: left and right roll with the body, then are scaled to whole turns so the loop closes
  const roll = [[0, 0]]; for (let i = 0; i < N; i++) { const a = pose(i / N), b = pose((i + 1) / N), v = (b[0] - a[0]) * cos(a[2]) + (b[1] - a[1]) * sin(a[2]), d = (b[2] - a[2]) * 0.19; roll.push([roll[i][0] + (v - d) / 0.098, roll[i][1] + (v + d) / 0.098]); }
  const whole = [0, 1].map((k) => (round(roll[N][k] / TAU) * TAU) / roll[N][k]), wheel = (u: number, k: number) => { const f = fract(u) * N, i = floor(f); return lerp(roll[i][k], roll[i + 1][k], f - i) * whole[k]; };
  // the camera follows a slow copy of the robot
  const slow = range(240, (i) => { let x = 0, y = 0, n = 0; for (let k = -30; k <= 30; k++) { const g = exp(-k * k / 220), p = pose((i + k) / 240); x += g * p[0]; y += g * (p[1] - (L * (i + k)) / 240); n += g; } return [x / n, y / n]; });
  const calm = (u: number) => { const f = fract(u) * 240, i = floor(f), a = slow[i], b = slow[(i + 1) % 240]; return [lerp(a[0], b[0], f - i), lerp(a[1], b[1], f - i) + L * u]; };

  // moving cylinders (DynaBARN): keep only periodic sweeps that cross the lane yet stay clear of walls, of each other and of the robot
  type Mover = { c: number[]; a: number[]; k: number; f: number };
  const go = (m: Mover, u: number, tile = 0) => { const q = TAU * (m.k * u + m.f); return [m.c[0] + m.a[0] * sin(q), m.c[1] + m.a[1] * cos(q) + tile * L]; };
  const times = range(240, (i) => i / 240), body = times.map(pose), movers: Mover[] = [], gaps: number[] = [];
  for (let i = 0; i < 6000 && movers.length < 5; i++) {
    const m: Mover = { c: [lerp(-1, 1, hash(i, 1)), lerp(0.4, 9.2, hash(i, 2))], a: [lerp(0.5, 1.2, hash(i, 3)), lerp(-0.35, 0.35, hash(i, 4))], k: hash(i, 5) < 0.6 ? 1 : 2, f: hash(i, 6) };
    let gap = 9, side = 0, ok = true;
    for (let t = 0; t < 240 && ok; t++) {
      const [x, y] = go(m, times[t]); if (t % 3 === 0 && (abs(x) > 1.85 || near(x, y, r + MOVER + 0.08).length)) ok = false;
      for (const k of [-1, 0, 1]) { gap = min(gap, hypot(x - body[t][0], y + k * L - body[t][1])); for (const o of movers) { const q = go(o, times[t]); if (hypot(q[0] - x, q[1] + k * L - y) < 0.55) ok = false; } }
      if (gap < 0.6) ok = false;
    }
    const lane = body.reduce((a, b) => (abs(b[1] - m.c[1]) < abs(a[1] - m.c[1]) ? b : a)); side = abs(lane[0] - m.c[0]) / m.a[0];
    if (ok && gap < 1.05 && side < 0.75) { movers.push(m); gaps.push(gap); }
  }
  const tight = min(...body.map((p) => min(...near(p[0], p[1], 1.2).map((c) => hypot(c[0] - p[0], c[1] - p[1])))));
  if (movers.length < 3 || tight < 0.215 + r) console.warn(`plan: ${movers.length} movers, robot to cylinder ${tight.toFixed(3)}`); // self-check, film.py prints it

  // breadcrumbs: dropped every 0.2 m on the way forward; those in the pocket go stale the moment the robot backs over them
  const crumbs: { x: number; y: number; t: number; dead: number }[] = [];
  for (let s = 5; s < s0 + B; s += 10) { const p = s < s0 ? main(s) : fork[s - s0]; crumbs.push({ x: p[0], y: p[1], t: when(0, s), dead: s > s0 ? when(1, s - s0) : 0 }); }
  for (let s = s0 + 10; s < S; s += 10) { const p = main(s); crumbs.push({ x: p[0], y: p[1], t: when(2, s), dead: 0 }); }
  const tip = fork[B], tipT = when(1, B - 8), back0 = when(1, B), back1 = when(1, 0);

  return (u) => {
    const [x, y, yaw] = pose(u), now = drive[floor(fract(u) * N) % N], tile = floor(u), [cx, cy] = calm(u);
    const eye: V3 = [cx - 1.25, cy - 2.05, 1.32]; w.look(eye, [cx + 0.04, cy + 0.38, 0.1], 41); w.fog = [3.6, 8.5];
    const dim = (px: number, py: number) => 1 - ease(3.2, 7.6, hypot(px - eye[0], py - eye[1]));
    const ring = (px: number, py: number, z: number, q: number, width: number, a: number, step = 1, n = 20) => { for (let i = 0; i < n; i += step) { const b = (i / n) * TAU, c = ((i + 1) / n) * TAU; w.lines.add([px + q * cos(b), py + q * sin(b), z], [px + q * cos(c), py + q * sin(c), z], width, a); } };
    const moving = movers.flatMap((m) => [-1, 0, 1, 2].map((k) => ({ m, k, p: go(m, u, k) }))).filter((o) => abs(o.p[1] - y) < 9);

    // ---- floor and odometry grid
    w.box.add(T(0, cy + 3, -0.02, 0, 0, 0, 9, 18, 0.03), 0.07);
    for (let i = floor((cy - 2) / 0.8); i < (cy + 6) / 0.8; i++) for (let k = -3; k < 3; k++) { const a: V3 = [k * 0.8, i * 0.8, 0], f = dim(a[0], a[1]); w.lines.add(a, [a[0] + 0.8, a[1], 0], 1, 0.12 * f); w.lines.add(a, [a[0], a[1] + 0.8, 0], 1, 0.12 * f); }

    // ---- the scan: 270 degrees, every beam cast against every cylinder in reach
    const ox = x + 0.12 * cos(yaw), oy = y + 0.12 * sin(yaw), reach = 6, still = near(ox, oy, reach), all = [...still.map((c) => [...c, r]), ...moving.map((o) => [...o.p, MOVER])], hits = new Array(all.length).fill(0), BEAMS = 405;
    let last: { i: number; p: V3 } | null = null;
    for (let b = 0; b < BEAMS; b++) {
      const a = yaw + ((b / (BEAMS - 1)) * 270 - 135) * (PI / 180), dx = cos(a), dy = sin(a); let t = reach, hit = -1;
      for (let i = 0; i < all.length; i++) { const qx = all[i][0] - ox, qy = all[i][1] - oy, m = qx * dx + qy * dy, d2 = qx * qx + qy * qy - m * m, rr = all[i][2] ** 2; if (m > 0 && d2 < rr) { const e = m - sqrt(rr - d2); if (e < t) { t = e; hit = i; } } }
      const p: V3 = [ox + dx * t, oy + dy * t, EYE], f = dim(p[0], p[1]), start: V3 = [ox + dx * 0.06, oy + dy * 0.06, EYE];
      if (b % 6 === 0) w.lines.add(start, p, 0.9, 0.2, hit < 0 ? 0 : 0.1 * f);
      if (hit >= 0) { hits[hit]++; if (last && last.i === hit) w.lines.add(last.p, p, 2.4, 0.9 * f); last = { i: hit, p }; } else last = null;
    }

    // ---- cylinders: grey, lifted to white while the scan touches them
    const post = (px: number, py: number, q: number, h: number, tone: number) => { w.cyl.add(T(px, py, h / 2, 0, 0, 0, q, q, h), tone); w.cyl.add(T(px, py, h + 0.006, 0, 0, 0, q * 0.82, q * 0.82, 0.014), tone * 1.15); w.cyl.add(T(px, py, 0.008, 0, 0, 0, q * 1.12, q * 1.12, 0.016), tone * 0.5); };
    still.forEach((c, i) => { if (c[1] > eye[1] - 0.3) { const d = hypot(c[0] - ox, c[1] - oy), seen = clamp(hits[i] / ((2 * r * BEAMS) / (d * 1.5 * PI))); post(c[0], c[1], r, TALL, 0.3 + 0.5 * seen); } });

    // ---- moving cylinders: taller, banded, with their sweep and where they will be next
    for (const { m, k, p } of moving) {
      const f = dim(p[0], p[1]); if (f < 0.01) continue;
      post(p[0], p[1], MOVER, 0.6, 0.92); for (const z of [0.12, 0.17, 0.48]) w.cyl.add(T(p[0], p[1], z, 0, 0, 0, MOVER * 1.03, MOVER * 1.03, 0.022), 0.12);
      for (let i = 0; i < 48; i += 2) w.lines.add([...go(m, i / 48 / m.k, k), 0.006], [...go(m, (i + 1) / 48 / m.k, k), 0.006], 1, 0.35 * f);
      for (let i = 1; i < 4; i++) { const q = go(m, u + (i * 0.35) / SECONDS, k); ring(q[0], q[1], 0.008, MOVER, 1.2, (0.75 - i * 0.18) * f); }
      const q = go(m, u + 0.9 / SECONDS, k), d = atan2(q[1] - p[1], q[0] - p[0]), l = hypot(q[0] - p[0], q[1] - p[1]); if (l > 0.16) { const e: V3 = [q[0], q[1], 0.012]; w.lines.add([p[0], p[1], 0.012], e, 2, 0.8 * f); for (const s of [2.6, -2.6]) w.lines.add(e, [q[0] + 0.08 * cos(d + s), q[1] + 0.08 * sin(d + s), 0.012], 2, 0.8 * f); }
    }

    // ---- rollouts: the nominal plan plus sampled turn rates, each stopped at its first collision
    const ut = fract(u), back = ease(back0 - 0.012, back0, ut) * (1 - ease(back1, back1 + 0.02, ut)), fan = 1 - back, STEP = 3 * DS, FAR = 35, K = 27;
    const bend = (i: number) => { const s = round(now.s) + i * 3, q = (v: number) => (now.leg === 2 ? main(v) : v < s0 ? main(v) : fork[min(v - s0, fork.length - 1)])[2]; return now.leg === 1 ? BRANCH.bend * STEP : q(s + 3) - q(s); };
    const bends = range(FAR, bend), block = near(x, y, 2.6);
    const roll1 = (k: number) => {
      const d = (k / K) * 1.25, pts: V3[] = [[x, y, 0.014]]; let a = yaw, px = x, py = y, cost = 0, dead = false;
      for (let i = 0; i < FAR; i++) {
        a += bends[i] + d * STEP; px += cos(a) * STEP; py += sin(a) * STEP; let g = 9;
        for (const c of block) g = min(g, hypot(c[0] - px, c[1] - py) - r); const ahead = u + (i * STEP) / 1.25 / SECONDS;
        for (const o of moving) { const q = go(o.m, ahead, o.k); g = min(g, hypot(q[0] - px, q[1] - py) - MOVER); }
        if (g < 0.235) { dead = true; break; } cost += exp(-(g - 0.235) / 0.12) * STEP; pts.push([px, py, 0.014]);
      }
      return { k, pts, dead, cost: cost + abs(d) * 0.35 };
    };
    if (fan > 0.01) {
      const set = range(2 * K + 1, (i) => roll1(i - K)), best = min(...set.map((c) => c.cost));
      for (const c of set) {
        const e = c.pts.at(-1)!, f = fan * dim(e[0], e[1]), good = exp(-(c.cost - best) / 0.25), a = c.dead ? 0.16 : 0.22 + 0.5 * good;
        if (c.k) w.lines.path(c.pts, c.dead ? 0.8 : 1.1, (t) => a * fan * (c.dead ? 1 : 1 - 0.5 * t));
        if (c.pts.length > 5 && c.k) { if (c.dead) for (const s of [1, -1]) w.lines.add([e[0] - 0.014, e[1] - 0.014 * s, 0.014], [e[0] + 0.014, e[1] + 0.014 * s, 0.014], 1, 0.4 * f); else w.dots.add(e[0], e[1], 0.016, 0.01, (0.3 + 0.6 * good) * f); }
      }
      const pick = set[K]; w.lines.path(pick.pts.map(([a, b]) => [a, b, 0.02]), 4, (t) => fan * (1 - 0.45 * t)); // footprint swept along the chosen one
      for (let i = 11; i < pick.pts.length; i += 10) { const p = pick.pts[i], q = pick.pts[i - 1], m = T(p[0], p[1], 0.016, 0, 0, atan2(p[1] - q[1], p[0] - q[0])); w.lines.path([[0.25, 0.21], [0.25, -0.21], [-0.25, -0.21], [-0.25, 0.21]].map(([a, b]) => at(m, a, b)), 1.1, 0.5 * fan * (1 - i / 60), true); }
      const e = pick.pts.at(-1)!; ring(e[0], e[1], 0.02, 0.05 + 0.015 * sin(TAU * 12 * u), 1.6, 0.9 * fan); w.dots.add(e[0], e[1], 0.022, 0.02, fan);
    }
    if (back > 0.01) { const n = now.leg === 1 ? round(now.s) : now.leg === 0 ? B : 0, pts = range(floor(n / 3) + 1, (i) => [...fork[n - i * 3].slice(0, 2).map((v, k) => v + k * tile * L), 0.02]); w.lines.path(pts, 3.5, 0.9 * back); }

    // ---- breadcrumb memory, fixed in the odometry frame
    for (const k of [-1, 0, 1]) {
      let prev: number[] | null = null;
      for (const c of crumbs) {
        const age = u - c.t - k, py = c.y + k * L; if (age <= 0 || age > 0.9 || py < eye[1] - 0.2 || py > eye[1] + 8) { prev = null; continue; }
        const grow = ease(0, 0.012, age), gone = u - c.dead - k, tasty = c.dead ? 1 - ease(0, 0.02, gone) : 1 - ease(0.035, 0.125, age), f = dim(c.x, py) * grow, z = 0.018 + 0.03 * tasty;
        w.cyl.add(T(c.x, py, z, 0, 0, 0, (0.03 + 0.016 * tasty) * grow, (0.03 + 0.016 * tasty) * grow, 0.02), 0.2 + 1.25 * tasty); w.cyl.add(T(c.x, py, 0.004, 0, 0, 0, 0.06 * grow, 0.06 * grow, 0.008), 0.2);
        ring(c.x, py, 0.01, 0.07 + 0.05 * tasty * fract(u * 24 - c.t * 24), 1.2, (0.28 + 0.6 * tasty * (1 - fract(u * 24 - c.t * 24))) * f, tasty > 0.5 ? 1 : 2);
        if (c.dead && tasty < 0.99) for (const s of [1, -1]) w.lines.add([c.x - 0.045, py - 0.045 * s, 0.032], [c.x + 0.045, py + 0.045 * s, 0.032], 2, 0.85 * (1 - tasty) * f);
        if (prev && hypot(prev[0] - c.x, prev[1] - py) < 0.3) w.lines.add([prev[0], prev[1], 0.01], [c.x, py, 0.01], 1.6, (0.16 + 0.6 * tasty) * f);
        prev = [c.x, py];
      }
      const shut = ease(0, 0.02, u - tipT - k) * dim(tip[0], tip[1] + k * L) * (u - tipT - k < 0.9 ? 1 : 0); // the dead end itself
      if (shut > 0) { const q = 0.24 * (1.6 - 0.6 * shut), y1 = tip[1] + k * L; ring(tip[0], y1, 0.014, q, 2, 0.8 * shut, 2, 28); ring(tip[0], y1, 0.014, q * 0.8, 1, 0.4 * shut, 1, 28); for (const s of [1, -1]) w.lines.add([tip[0] - q * 0.5, y1 - q * 0.5 * s, 0.016], [tip[0] + q * 0.5, y1 + q * 0.5 * s, 0.016], 3, 0.85 * shut); }
    }

    // ---- the real Jackal
    const base = T(x, y, 0.0655, 0, 0, yaw); jackal.part(0, base, 1.15);
    for (const sx of [1, -1]) for (const [s, sy] of [[0, 1], [1, -1]]) jackal.part(1, mul(base, T(sx * 0.131, sy * 0.188, 0.0345, 0, wheel(u, s), 0)), 1.1);
    w.cyl.add(mul(base, T(0.12, 0, EYE - 0.0655, 0, 0, 0, 0.027, 0.027, 0.012)), 1.5); w.axes(mul(base, T(-0.06, 0, 0.2)), 0.16, 0.9);
    w.cyl.add(mul(base, T(-0.17, 0.1, 0.3, 0, 0, 0, 0.004, 0.004, 0.2)), 0.6); w.ball.add(mul(base, T(-0.17, 0.1, 0.4, 0, 0, 0, 0.009)), 0.9);
  };
} } satisfies Scene3D;
