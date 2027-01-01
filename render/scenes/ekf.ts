// B.Tech thesis robot: it assembles, drives a lap of the basement it mapped, and an extended Kalman filter keeps track of where it is.
import { bake, disc, hose, slab } from '../bot-build';
import { CELL, LOOP, plan, truth, TRACK, VIEW, WHEEL, type Grid } from '../ekf-drive';
import { AX, boards, deck, HEAD, head, lidar, MEGA, motors, PI_HOLES, PILLAR, plate, STAND, upper, wheel, WIRES } from '../ekf-robot';
import { at, clamp, cos, ease, fract, json, lerp, mul, range, sin, T, TAU, type Scene3D, type V3 } from '../kit';

const GAP = [0, 42, 80, 122, 158, 206, 246], WALL = 0.07, MM = T(0, 0, 0, 0, 0, 0, 0.001);
/** rises past 1 a little, then settles */
const spring = (x: number) => { const t = clamp(x) - 1; return 1 + 1.7 * t ** 3 + 0.7 * t ** 2; };
/** how far layer k floats: 1 apart, 0 assembled */
const apart = (k: number, t: number) => (t < 6 ? 1 - spring((t - 1.25 - 0.13 * k) / 1.05) : spring((t - 9.85 - 0.1 * (6 - k)) / 1.05));

export default { seconds: LOOP, limits: { solids: 900, lines: 4000 }, async build(w) {
  const p = plan(await json<Grid>('basement')), layers = [motors, plate, boards, deck, upper, lidar, head].map((f) => bake(w, f)), wheels = bake(w, wheel, 4), cells = w.solid(w.box.mesh.geometry, p.cells.length);
  const pool = bake(w, (b) => b.add(slab(disc(1, 0, 0, 64), 0.0006), 1)), guides: [number, number, [number, number][], number, number][] = [[1, 2, MEGA, 79, 79], [1, 3, STAND, 70, 70], [3, 4, PI_HOLES, 130, 130], [3, 5, PILLAR, 125, 125], [0, 1, [[AX, 74], [AX, -74], [-AX, 74], [-AX, -74]], 66, 67], [5, 6, [[HEAD, 0]], 181, 178]];
  const trail = range(241, (i) => 3.1 + (6.2 * i) / 240), walked = trail.map((t) => truth(t)), guessed = trail.map((t) => p.belief(t).est);

  return (u) => {
    const t = u * LOOP, [x, y, yaw] = truth(t), root = T(x, y, 0, 0, 0, yaw), open = range(7, (k) => apart(k, t)), loose = clamp(open[3]), lift = open.map((o, k) => GAP[k] * o);
    w.fog = [1.15, 2.5]; w.orbit([x * 0.9, y * 0.9 , lerp(0.098, 0.212, loose)], lerp(0.84, 1.02, loose), VIEW + 0.42 * sin(TAU * u), lerp(0.5, 0.3, loose), 35);
    w.box.add(T(0, 0, -0.1, 0, 0, 0, 8, 8, 0.2), 0.05); w.grid(CELL * 100, CELL * 10, 0.09, 0, 0, 0.0004);

    // the robot
    layers.forEach((draw, k) => draw(mul(root, T(0, 0, lift[k] / 1000), MM, k === 6 ? T(HEAD, 0, 0, 0, 0, p.spin(t)) : T())));
    const roll = p.roll(t), side = TRACK + 0.04 * open[0]; for (const q of [-1, 1]) for (const s of [0, 1]) {
      const m = mul(root, T((q * AX) / 1000, s ? side : -side, WHEEL)); wheels(mul(m, T(0, 0, 0, 0, roll[s]), MM)); w.lines.add(at(root, (q * AX) / 1000, (s ? 1 : -1) * 0.11, WHEEL), at(m, 0, s ? 0.03 : -0.03), 1, 0.5 * loose);
    }
    for (const [a, b, spots, za, zb] of guides) for (const [gx, gy] of spots) w.lines.add(at(root, gx / 1000, gy / 1000, (za + lift[a]) / 1000), at(root, gx / 1000, gy / 1000, (zb + lift[b]) / 1000), 1, 0.45 * loose);
    WIRES.forEach(([a, f, b, g, wide, tone], i) => {
      const p0 = [f[0], f[1], f[2] + lift[a]], p3 = [g[0], g[1], g[2] + lift[b]], out = f[2] < 60 ? 0 : 9 + 2 * (i % 4), up = a === b ? 9 + (i % 3) * 2 : 0, on = (q: number[]) => at(root, q[0] / 1000, q[1] / 1000, q[2] / 1000), mix = (k: number) => p0.map((v, j) => lerp(v, p3[j], k));
      const q1 = mix(0.3), q2 = mix(0.7); q1[2] += up; q2[2] += up; if (a !== b) { const back = f[0] < -50 || g[0] < -100 ? -1 : 0; q1[0] += back * out; q2[0] += back * out; q1[1] += (i % 2 ? 2 : -2); } hose(w, [on(p0), on(q1), on(q2), on(p3)], wide / 1000, tone, 10);
    });

    // the basement grows out of the floor where the beams find it, and sinks again at the end
    const sink = ease(9.7, 11, t); for (const c of p.cells) { const h = WALL * ease(0, 0.3, t - c.t) * (1 - sink); if (h > 0.0005) cells.add(T(c.p[0], c.p[1], h / 2, 0, 0, 0, CELL, CELL, h), c.tone); }
    // live beams: the last part of a turn. Walls are drawn cut down, so each beam slopes from the lens to the top of the cell it hit.
    const eye = at(root, HEAD / 1000, 0, 0.1935); for (const b of p.beams) {
      const age = t - b.t; if (age < 0) break; if (age > 0.9 || b.cell < 0) continue; const k = 1 - age / 0.9, tip: V3 = [b.x + b.d * cos(b.a), b.y + b.d * sin(b.a), WALL + 0.001];
      w.dots.add(...tip, 0.0035, k); if (age < 0.3) { const f = (1 - age / 0.3) ** 1.5; w.lines.add(eye, tip, 1, 0.12 * f, 0.75 * f); }
    }

    // the filter: 95% ellipse and ghost at its estimate, solid robot at the truth
    const show = ease(3.15, 3.6, t) * (1 - ease(9.3, 9.8, t)); if (show > 0) {
      const { est, ellipse: [a, b, c], flash } = p.belief(t), E = T(est[0], est[1], 0, 0, 0, c), G = T(est[0], est[1], 0, 0, 0, est[2]), glow = show * (0.55 + 0.45 * flash);
      pool(mul(E, T(0, 0, 0.0002, 0, 0, 0, a * show, b * show, 1)), 0.22 + 0.5 * flash);
      for (const [k, alpha, wide] of [[1, 1, 2.4], [0.63, 0.45, 1.2], [0.4, 0.3, 1]]) w.lines.path(range(72, (i) => at(E, a * k * cos(i * TAU / 72), b * k * sin(i * TAU / 72), 0.0015)), wide, alpha * glow, true);
      const flat = (pts: number[][], alpha: number) => w.lines.path(pts.map(([gx, gy, gz]) => at(G, gx / 1000, gy / 1000, gz / 1000)), 1.2, alpha * show, true), tube = (gx: number, gy: number) => flat(range(28, (i) => [gx + 55 * cos(i * TAU / 28), gy, 55 + 55 * sin(i * TAU / 28)]), 0.4);
      for (const z of [67, 125]) { const l = z > 100 ? 84 : 110, v = z > 100 ? 65 : 88; flat([[l, -v + 16, z], [l, v - 16, z], [l - 16, v, z], [-l + 16, v, z], [-l, v - 16, z], [-l, -v + 16, z], [-l + 16, -v, z], [l - 16, -v, z]], 0.5); } for (const q of [-1, 1]) for (const s of [-1, 1]) { tube(q * AX, s * 91); tube(q * AX, s * 135); }
      for (const z of [184, 205]) flat(range(28, (i) => [HEAD + 34 * cos(i * TAU / 28), 34 * sin(i * TAU / 28), z]), 0.5);
    }
    // trails: driven path, and the estimate that wanders off and is pulled back
    const fade = 1 - ease(9.5, 10.6, t); for (let i = 1; i < trail.length && trail[i] <= t; i++) { w.lines.add([walked[i - 1][0], walked[i - 1][1], 0.0012], [walked[i][0], walked[i][1], 0.0012], 1.8, 0.6 * fade); if (fract(i / 4) < 0.5) w.lines.add([guessed[i - 1][0], guessed[i - 1][1], 0.0012], [guessed[i][0], guessed[i][1], 0.0012], 1, 0.5 * fade); }
  };
} } satisfies Scene3D;
