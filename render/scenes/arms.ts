import { abs, at, atan2, between, cos, ease, exp, floor, fract, hash, hypot, lerp, max, min, mul, PI, pulse, range, Robot, sample, sin, T, TAU, THREE, type Scene3D, type V3 } from '../kit';
import { bench, boxes, cable, fluid, jetson, lathe, plug, PORTS, ring, sheet, tracks, umi, type Put } from '../parts-arms';
// Eight arms, one Jetson: every robot streams observations to the hub and gets back chunks of actions.
type M4 = ReturnType<typeof T>;
const SECONDS = 12, R = 0.0115, DOWN = -PI / 2;
/** 1 while closed, for holds given as [closed at, opens at] frames of an n-frame cycle */
const grip = (f: number, n: number, holds: number[][], w = 3) => max(...holds.flatMap(([a, b]) => [-n, 0, n].map((k) => pulse(a + k, b + k, w, f))));
const yawOf = (m: M4) => { const o = at(m), x = at(m, 1); return atan2(x[1] - o[1], x[0] - o[0]); };
const turn = (a: number, b: number, t: number) => a + atan2(sin(b - a), cos(b - a)) * t;
const row = (rows: V3[], f: number): V3 => sample(rows, f / rows.length) as V3;
/** where a carried prop is, in the arm's frame: with the tool while held, resting between drop and next pick */
function carried(path: M4[], holds: number[][], f: number, tool: M4) {
  const n = path.length; if (holds.some(([a, b]) => f >= a && f <= b)) return [...at(tool), yawOf(tool)];
  const wait = (i: number) => (f - holds[i][1] + n) % n, i = holds.map((_, k) => k).sort((a, b) => wait(a) - wait(b))[0], from = path[holds[i][1]], next = holds[(i + 1) % holds.length][0], to = path[next], t = wait(i) / ((next - holds[i][1] + n) % n);
  return [...at(from).map((v, k) => lerp(v, at(to)[k], t)), turn(yawOf(from), yawOf(to), t)];
}

// where everything stands: x right, y away from the camera, H bench height, rect the bench top in the arm's frame
const PLACE = {
  yam: { s: 1.65, x: 1.38, y: -0.1, yaw: DOWN - 0.4, H: 0.24, zt: -0.01, rect: [-0.13, 0.53, -0.29, 0.29], kind: 'legs' },
  so: { s: 1.9, x: -1.72, y: 1.62, yaw: DOWN + 0.3, H: 0.42, zt: -0.002, rect: [-0.07, 0.28, -0.25, 0.23], kind: 'plinth' },
  gen3: { s: 1.25, x: -1.9, y: 2.75, yaw: DOWN + 0.35, H: 0.5, zt: 0, rect: [-0.2, 0.3, -0.24, 0.24], kind: 'plinth' },
  ur5e: { s: 1.5, x: -0.46, y: 1.42, yaw: DOWN + 0.3, H: 0.34, zt: 0, rect: [-0.13, 0.63, -0.31, 0.36], kind: 'legs' },
  panda: { s: 1.25, x: 0.5, y: 1.85, yaw: DOWN + 0.32, H: 0.4, zt: 0, rect: [-0.2, 0.66, -0.25, 0.25], kind: 'plinth' },
  iiwa: { s: 1.05, x: 1.72, y: 2.8, yaw: DOWN - 0.55, H: 0.62, zt: 0, rect: [-0.2, 0.86, -0.3, 0.3], kind: 'legs' },
  xarm7: { s: 1.45, x: 2.5, y: 2.2, yaw: DOWN - 0.35, H: 0.62, zt: 0.12, rect: [-0.14, 0.62, -0.33, 0.16], kind: 'legs' },
} as const;

export default { seconds: SECONDS, limits: { solids: 7000, lines: 6000, dots: 4000 }, async build(w) {
  const [yam, so, ur, panda, xa, iiwa, gen3] = await Promise.all([Robot.load(w, 'yam', 2), Robot.load(w, 'so101', 2), ...['ur5e', 'panda', 'xarm7', 'iiwa', 'gen3'].map((n) => Robot.load(w, n))]);
  const keep: Parameters<Put>[] = [], put: Put = (...a) => { keep.push(a); }, box = boxes(w); // things that never move are placed once
  const at0 = (k: keyof typeof PLACE) => { const p = PLACE[k]; return T(p.x, p.y, p.H - p.zt * p.s, 0, 0, p.yaw, p.s); }, root = { yam: at0('yam'), so: at0('so'), gen3: at0('gen3'), ur5e: at0('ur5e'), panda: at0('panda'), iiwa: at0('iiwa'), xarm7: at0('xarm7') };
  for (const k of Object.keys(PLACE) as (keyof typeof PLACE)[]) { const p = PLACE[k]; bench(w, box, put, root[k], [...p.rect], p.zt, p.H / p.s, p.kind); }
  // floor slabs with dark joints
  const ground = new THREE.PlaneGeometry(16, 14, 80, 70), gp = ground.attributes.position; // lit around the hub and the towel, dark towards the lower left
  ground.setAttribute('look', new THREE.BufferAttribute(Float32Array.from({ length: gp.count }, (_, i) => exp(-(((gp.getX(i) - 0.7) / 1.5) ** 2) - ((gp.getY(i) + 0.7) / 1.3) ** 2)), 1)); // normals lean a little to the camera, which keeps the rim light off the floor
  ground.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from({ length: gp.count * 3 }, (_, i) => [0, -sin(0.3), cos(0.3)][i % 3]), 3)); put(w.solid(ground, 1), T(0, 1, 0), 0.13); for (let i = -10; i <= 10; i++) { put(w.box, T(i * 0.8, 1, 0, 0, 0, 0, 0.008, 14, 0.002), 0); put(w.box, T(0, 1 + i * 0.8, 0, 0, 0, 0, 16, 0.008, 0.002), 0); }

  const hub = T(0.02, -0.72, 0, 0, 0, 0.2, 3), fan = jetson(w, box, put, hub);

  // ---- yam pair and the towel
  const FL = yam.move('foldL'), FR = yam.move('foldR'), nF = FL.q.length, pinch = T(0, -0.046, 0.1425), half = 0.195, pathL = tracks(yam, FL.q, (b) => mul(b[6], pinch)), pathR = tracks(yam, FR.q, (b) => mul(b[6], pinch));
  const yL = half - 0.03 - at(pathL[8])[1], yR = -(half - 0.03) - at(pathR[8])[1], rootL = mul(root.yam, T(0, yL, 0)), rootR = mul(root.yam, T(0, yR, 0)); // bases moved apart until the jaws meet the corners
  const table = -0.0085, xFar = at(pathL[8])[0], xFold = at(pathL[57])[0], crease0 = (xFar + xFold) / 2, LEN = 0.28, x0 = xFar - LEN + 0.004, NU = 72, NV = 56, FOLD = [[9, 53], [63, 107]];
  const towel = sheet(w, NV, NU, (i, j) => { const s = j / NU, e = min(i, NV - i); return s < 0.02 || s > 0.98 || e < 1 ? 1 : (s > 0.07 && s < 0.1) || (s > 0.12 && s < 0.17) || (s > 0.19 && s < 0.22) || (s > 0.8 && s < 0.88) ? 0.22 : 0.9; });
  put(box(0.44, 0.47, 0.001, 0.0002), mul(root.yam, T(x0 + 0.17, 0, -0.0098)), 0.1); // dark mat
  for (let i = 0; i < 4; i++) put(box(0.1, 0.13, 0.012, 0.005), mul(root.yam, T(0.06, 0, 0.0 + i * 0.0125, 0, 0, 0.06 * sin(i * 2.3))), i % 2 ? 0.75 : 0.5); // towels already folded
  const cloth = (f: number) => {
    const tip = at(row2(pathL, f)), g = grip(f, nF, FOLD), folded = f > 9 && f < 85 ? (f < 57 ? ease(30, 53, f) : 1 - ease(63, 84, f)) : 0, rest: V3 = f > 53 && f < 63 ? [xFold, 0, 0.008] : [xFar, 0, 0.002];
    const ex = lerp(rest[0], tip[0], g) - x0, ez = lerp(rest[2], tip[2] - table, g), th = atan2(ez, ex + x0 - crease0), B = (c: number) => { const h = 0.38 * (LEN - c), P = [[c, 0], [c + h, 0], [ex - h * cos(th), ez - h * sin(th)], [ex, ez]]; return (t: number) => { const k = 1 - t, a = [k * k * k, 3 * k * k * t, 3 * k * t * t, t * t * t]; return [0, 1].map((i) => P.reduce((s, p, j) => s + p[i] * a[j], 0)); }; };
    const walk = (c: number) => { const b = B(c), pts = range(41, (i) => b(i / 40)), d = [0]; for (let i = 1; i < 41; i++) d.push(d[i - 1] + hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, d }; };
    let a = 0, b = LEN; for (let i = 0; i < 26; i++) { const c = (a + b) / 2; if (walk(c).d[40] < LEN - c) a = c; else b = c; } // lift-off point that keeps the cloth's length
    const c = (a + b) / 2, { pts, d } = walk(c), lift = ease(0.01, 0.12, ez);
    const prof = range(NU + 1, (j) => { const s = (j / NU) * LEN; if (s <= c) return [s, 0, 0, 1]; const q = ((s - c) / max(LEN - c, 1e-6)) * d[40]; let i = 1; while (i < 40 && d[i] < q) i++; const t = (q - d[i - 1]) / max(d[i] - d[i - 1], 1e-9), dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1], l = hypot(dx, dz) || 1; return [lerp(pts[i - 1][0], pts[i][0], t), lerp(pts[i - 1][1], pts[i][1], t), -dz / l, dx / l]; });
    towel(mul(root.yam, T(x0, 0, table)), 1, (i, j) => {
      const s = j / NU, y = (i / NV - 0.5) * 2 * half, [x, z, nx, nz] = prof[j], k = y / (half - 0.03), free = max(0, (s * LEN - c) / max(LEN - c, 1e-6));
      const wave = lift * 0.011 * sin(y * 46 + 1.3 + 2 * s) * sin(PI * min(1, free * 1.02)), sag = (lift * 0.03 * (1 - k * k) + 0.008 * g * exp(-(((abs(y) - half + 0.03) / 0.012) ** 2)) * -1) * free ** 3; // folds between the jaws, droop in the middle, a pinched ridge
      const z1 = z + nz * wave - sag + 0.0008 * (1 + sin(y * 60 + s * 9)) * (1 - lift), low = x + x0 < crease0 && s * LEN + x0 > crease0 ? 0.006 * folded : 0.0006;
      return [x + nx * wave, y * (1 - 0.02 * lift * free), max(low, z1)];
    });
    const open = 0.024 * (1 - g) + 0.0015; for (const [r, mv] of [[rootL, FL], [rootR, FR]] as const) yam.draw(r, [...sample(mv.q, f / nF), open, -open]);
  };
  const row2 = (p: M4[], f: number) => { const i = floor(f) % p.length, t = f - floor(f), a = p[i].elements, b = p[(i + 1) % p.length].elements, m = T(); m.elements = a.map((v, k) => lerp(v, b[k], t)) as typeof m.elements; return m; };

  // ---- SO-101 leader and follower
  const ST = so.move('stack'), nS = ST.q.length, HS = [[15, 63], [97, 145]], lead = mul(root.so, T(0, -0.145, 0)), follow = mul(root.so, T(0, 0.125, 0)), pathS = tracks(so, ST.q, (b) => mul(b[5], T(...so.model.tip!.pos)));
  put(box(0.06, 0.06, 0.025, 0.003), mul(follow, T(ST.b[0], ST.b[1], 0.0125, 0, 0, -0.55)), 0.5); put(ring(w, 0.034, 0.0015), mul(follow, T(ST.a[0], ST.a[1], 0.0005)), 0.9); const cube = box(0.04, 0.04, 0.04, 0.003);
  const pair = (f: number) => {
    const jaw = (x: number) => lerp(0.72, 0.33, grip(x, nS, HS)), late = (f - 1.5 + nS) % nS, b = so.draw(follow, [...sample(ST.q, late / nS), jaw(late)]), tool = mul(follow.clone().invert(), so.tool(b)), [x, y, z, a] = carried(pathS, HS, late, tool);
    const c = mul(follow, T(x, y, z - 0.01, 0, 0, a)); cube.add(c, 0.95); for (const k of [-1, 1]) { w.box.add(mul(c, T(0, 0, k * 0.0198, 0, 0, 0, 0.022, 0.022, 0.0012)), 0.12); w.box.add(mul(c, T(0, k * 0.0198, 0, 0, 0, 0, 0.022, 0.0012, 0.022)), 0.12); }
    const l = so.draw(lead, [...sample(ST.q, f / nS), jaw(f)], 0.55); // the leader has a hand grip and trigger where the follower has a gripper
    const h = l[5]; w.cyl.add(mul(h, T(0.0, -0.042, -0.05, PI / 2 - 0.35, 0, 0, 0.012, 0.012, 0.06)), 0.85); for (let i = 0; i < 5; i++) w.cyl.add(mul(h, T(0, -0.03 - i * 0.006, -0.0456 - i * 0.0022, PI / 2 - 0.35, 0, 0, 0.0128, 0.0128, 0.002)), 0.15);
  };

  // ---- UR5e, UMI-style gripper, cup and saucer
  const CU = ur.move('cup'), nU = CU.q.length, HU = [[15, 63], [97, 145]], flange = T(0, 0.1, 0, -PI / 2), pathU = tracks(ur, CU.q, (b) => mul(b[6], flange, T(0, 0, 0.2)));
  const cup = lathe(w, [[0, 0], [0.024, 0], [0.025, 0.006], [0.021, 0.009], [0.03, 0.022], [0.0365, 0.045], [0.0385, 0.075], [0.041, 0.1], [0.039, 0.1], [0.036, 0.075], [0.034, 0.045], [0.026, 0.022], [0, 0.014]]), ear = w.solid(new THREE.TorusGeometry(0.021, 0.0045, 8, 24, PI), 1);
  put(lathe(w, [[0, 0.016], [0.028, 0.016], [0.03, 0.0185], [0.05, 0.021], [0.078, 0.032], [0.0795, 0.03], [0.05, 0.0155], [0.036, 0.01], [0.034, 0], [0, 0]]), mul(root.ur5e, T(CU.b[0], CU.b[1], 0)), 0.9);
  put(ring(w, 0.055, 0.002), mul(root.ur5e, T(CU.a[0], CU.a[1], 0.001)), 0.6); put(w.cyl, mul(root.ur5e, T(CU.a[0], CU.a[1], 0.0005, 0, 0, 0, 0.055, 0.055, 0.001)), 0.06);
  const serve = (f: number) => {
    const b = ur.draw(root.ur5e, sample(CU.q, f / nU)), g = mul(b[6], flange), k = grip(f, nU, HU), tool = mul(root.ur5e.clone().invert(), g, T(0, 0, 0.2)); umi(w, box, g, lerp(0.056, 0.0372, k), k);
    const [x, y, z, a] = carried(pathU, HU, f, tool), m = mul(root.ur5e, T(x, y, z - 0.05, 0, 0, a)); cup.add(m, 0.97); w.cyl.add(mul(m, T(0, 0, 0.078, 0, 0, 0, 0.0362, 0.0362, 0.002)), 0.12); ear.add(mul(m, T(0, 0, 0.055, 0, 0, 0.75), T(0, -0.036, 0, 0, PI / 2, 0), T(0, 0, 0, 0, 0, PI)), 0.97);
  };

  // ---- Franka: spiral search, then the peg goes in. The block is cut open at the front to show it.
  const PG = panda.move('peg'), nP = PG.q.length, qP = PG.q.map((q) => [...q.slice(0, 6), q[6] + PI / 2, 0.0118, 0.0118]), pathP = tracks(panda, qP, (b) => mul(b[8], T(0, 0, 0.1834))).map((m) => at(m));
  const shape = new THREE.Shape(); { const a = 0.07, r = 0.0135, o = 0.5; shape.moveTo(r * cos(o), r * sin(o)); shape.absarc(0, 0, r, o, TAU - o, false); shape.lineTo(a, -0.045); shape.lineTo(a, -a); shape.lineTo(-a, -a); shape.lineTo(-a, a); shape.lineTo(a, a); shape.lineTo(a, 0.045); shape.closePath(); }
  const block = w.solid(new THREE.ExtrudeGeometry(shape, { depth: 0.118, bevelEnabled: false, curveSegments: 24 }), 1); put(block, mul(root.panda, T(0.5, 0, 0.001)), 0.5); for (const i of [-1, 1]) for (const j of [-1, 1]) { put(w.cyl, mul(root.panda, T(0.5 + i * 0.054, j * 0.054, 0.1195, 0, 0, 0, 0.0075, 0.0075, 0.004)), 0.9); put(w.cyl, mul(root.panda, T(0.5 + i * 0.054, j * 0.054, 0.1217, 0, 0, 0, 0.0035, 0.0035, 0.001)), 0.03); }
  put(w.box, mul(root.panda, T(0.5, 0, 0.002, 0, 0, 0, 0.2, 0.2, 0.004)), 0.3);
  const insert = (f: number) => {
    const b = panda.draw(root.panda, sample(qP, f / nP)), h = b[8]; w.cyl.add(mul(h, T(0, 0, 0.1384, 0, 0, 0, 0.0118, 0.0118, 0.09)), 1); w.cyl.add(mul(h, T(0, 0, 0.0915, 0, 0, 0, 0.0155, 0.0155, 0.006)), 0.8); w.cone.add(mul(h, T(0, 0, 0.1808, PI, 0, 0, 0.0118, 0.0118, 0.0052)), 0.9);
    w.box.add(mul(h, T(0.05, 0, 0.03, 0, 0, 0, 0.03, 0.075, 0.03)), 0.3); w.cyl.add(mul(h, T(0.05, 0, 0.05, 0, 0, 0, 0.011, 0.011, 0.014)), 0.15); // wrist camera
    const k = ease(18, 21, f) * (1 - ease(84, 98, f)); for (let i = 18; i < 48; i++) if (f > i) { const a = pathP[i], c = pathP[i + 1], t = min(1, f - i), y = (p: V3): V3 => at(root.panda, p[0], p[1], 0.1215); w.lines.add(y(a), y([lerp(a[0], c[0], t), lerp(a[1], c[1], t), 0]), 1.6, 0.85 * k); } // contact search so far
    const seat = pulse(62, 72, 5, f); if (seat > 0.01) for (const r of [0.018, 0.024 + 0.02 * seat]) w.lines.path(range(28, (i) => at(root.panda, 0.5 + r * cos((i * TAU) / 28), r * sin((i * TAU) / 28), 0.1215)), 2, seat * (r > 0.02 ? 0.45 : 1), true);
  };

  // ---- xArm7 pouring. The wrist tips towards +y, so the lip passes over the second beaker.
  const PO = xa.move('pour'), nX = PO.q.length, qX = PO.q.map((q, i) => [...q.slice(0, 6), q[6] - PO.tilt[i] * 1.9]), HB = 0.13, rb = 0.034, V0 = 0.07, liquid = fluid(rb, HB), dock = T(0.45, -0.2, 0.12);
  const pathX = tracks(xa, qX, (b) => xa.tool(b)), rel = mul(pathX[0].clone().invert(), dock), beaker = pathX.map((m) => mul(m, rel)), upIn = (m: M4): V3 => { const e = m.elements, l = hypot(e[2], e[6], e[10]); return [e[2] / l, e[6] / l, e[10] / l]; };
  const lipOf = (m: M4): V3 => { const u = upIn(m), l = hypot(u[0], u[1]) || 1; return at(m, (-u[0] / l) * rb, (-u[1] / l) * rb, HB); }, lip = beaker.map(lipOf);
  const vol: number[] = []; for (let f = 0; f < nX; f++) vol.push(f < 88 ? min(f ? vol[f - 1] : V0, f > 20 ? liquid.hold(upIn(beaker[f])) : V0) : V0 * ease(90, 103, f));
  const glassB = T(0.47, 0.036, 0.12), HC = 0.115, rc = 0.042, V1 = 0.016, per = nX / SECONDS, FALL = 0.8, spill = vol.map((v, f) => [max(0, v - vol[(f + 1) % nX])]), volB = (v: number) => V1 + ((V0 - v) * rb * rb) / (rc * rc);
  const wet = (top: number, side: number) => (i: number, j: number) => (j > 3 ? top : side), inA = sheet(w, 30, 6, wet(1, 0.55)), inB = sheet(w, 30, 6, wet(1, 0.55));
  const fill = (to: typeof inA, m: M4, r: number, v: number, H: number, up: V3) => { if (v < 0.0008) return; const fl = r === rb ? liquid : fluid(r, H), c = fl.level(up, v); to(m, 0.8, (i, j) => { const a = (-i / 30) * TAU, k = [0, 1, 1, 1, 1, 0.5, 0][j] * r * 0.96, x = k * cos(a), y = k * sin(a); return [x, y, j < 3 ? 0.003 : 0.003 + fl.depth(up, c, x, y)]; }); };
  const glass = (m: M4, r: number, H: number) => { for (const [z, a, t] of [[0, 0.7, 1.3], [0.004, 0.3, 1], [H, 1, 2]]) w.lines.path(range(36, (i) => at(m, r * cos((i * TAU) / 36), r * sin((i * TAU) / 36), z)), t, a, true); for (let i = 0; i < 14; i++) { const x = r * cos((i * TAU) / 14), y = r * sin((i * TAU) / 14); w.lines.add(at(m, x, y, 0), at(m, x, y, H), 1, 0.28); } for (let i = 1; i < 7; i++) w.lines.path(range(i % 2 ? 4 : 7, (k) => at(m, r * cos(k * 0.11 - 0.2), r * sin(k * 0.11 - 0.2), (i * H) / 8)), 1.3, 0.8); };
  { // the second beaker drains back through a small pump, so the first one is refilled at its dock
    const p = (s: typeof cube, m: M4, t: number) => put(s, mul(root.xarm7, m), t), pump: V3 = [0.56, -0.1, 0.145]; p(w.cyl, T(0.45, -0.2, 0.1205, 0, 0, 0, 0.046, 0.046, 0.002), 0.4); p(w.cyl, T(0.47, 0.036, 0.1205, 0, 0, 0, 0.055, 0.055, 0.002), 0.4);
    p(box(0.06, 0.07, 0.05, 0.005), T(...pump), 0.4); p(w.cyl, T(0.592, -0.1, 0.148, 0, PI / 2, 0, 0.018, 0.018, 0.006), 0.8); p(w.cyl, T(0.596, -0.1, 0.148, 0, PI / 2, 0, 0.005, 0.005, 0.006), 0.1);
    const hose = (pts: V3[]) => pts.slice(1).forEach((b, i) => { p(w.cyl, between(pts[i], b, 0.0045), 0.6); p(w.ball, T(...b, 0, 0, 0, 0.0046), 0.6); }); hose([[0.512, 0.03, 0.13], [0.54, 0.015, 0.128], [0.56, -0.02, 0.13], [0.56, -0.066, 0.14]]); hose([[0.56, -0.134, 0.14], [0.55, -0.2, 0.128], [0.51, -0.262, 0.126], [0.465, -0.272, 0.135], [0.452, -0.272, 0.2], [0.45, -0.27, 0.285], [0.45, -0.262, 0.298], [0.45, -0.246, 0.3], [0.45, -0.232, 0.293], [0.45, -0.225, 0.28]]);
    p(w.box, T(0.452, -0.285, 0.2, 0, 0, 0, 0.01, 0.01, 0.16), 0.35);
  }
  const pour = (f: number, u: number) => {
    const b = xa.draw(root.xarm7, [...sample(qX, f / nX), ...range(6, () => lerp(0.04, 0.2, 1 - pulse(91, 101, 2, f)))]);
    const m = mul(xa.tool(b), rel), local = mul(root.xarm7.clone().invert(), m), v = sample(vol.map((x) => [x]), f / nX)[0], M = mul(root.xarm7, glassB), late = sample(vol.map((x) => [x]), (f - 5 + nX) / nX)[0]; glass(m, rb + 0.002, HB); fill(inA, m, rb, v, HB, upIn(local)); glass(M, rc + 0.002, HC); fill(inB, M, rc, volB(late), HC, [0, 0, 1]);
    const surf = 0.123 + volB(late), strand = (from: (g: number) => V3, flow: (g: number) => number, drift: number, end: number) => {
      const where = (age: number) => { const g = (f - age * per + nX) % nX, [x, y, z] = from(g); return { p: at(root.xarm7, x, y + drift * age, z - 0.02 * age - 0.27 * age * age), on: flow(g), ok: z - 0.02 * age - 0.27 * age * age > end }; };
      for (let i = 0; i < 24; i++) { const a = where((i / 24) * FALL), b = where(((i + 1) / 24) * FALL); if (a.ok) w.lines.add(a.p, b.p, 2.6, 0.75 * a.on, 0.75 * b.on); }
      for (let i = 0; i < 6; i++) { const a = where(fract(u * 15 + i / 6) * FALL); if (a.ok) w.dots.add(...a.p, 0.0042 * PLACE.xarm7.s, 0.95 * a.on); }
    };
    strand((g) => row(lip, g), (g) => (g > 88 ? 0 : ease(0, 0.0015, sample(spill, g / nX)[0])), 0.012, surf); strand(() => [0.45, -0.224, 0.28], (g) => pulse(91, 99, 2, g), 0, 0.124 + v);
  };

  // ---- iiwa polishing a dome
  const PL = iiwa.move('polish'), nI = PL.q.length, [dx, dy, dz, dr] = PL.dome as number[], ROUND = 2, pathI = tracks(iiwa, PL.q, (b) => iiwa.tool(b)).map((m) => { const p = at(m, 0, 0, 0.05), d = [p[0] - dx, p[1] - dy, p[2] - dz], l = hypot(...d); return d.map((v, i) => [dx, dy, dz][i] + (v / l) * (dr + 0.001)) as V3; });
  put(w.solid(new THREE.SphereGeometry(dr, 64, 40), 1), mul(root.iiwa, T(dx, dy, dz, PI / 2)), 0.36); put(w.cyl, mul(root.iiwa, T(dx, dy, 0.035, 0, 0, 0, dr + 0.03, dr + 0.03, 0.07)), 0.16); put(ring(w, dr + 0.006, 0.009), mul(root.iiwa, T(dx, dy, 0.076)), 0.7); for (let i = 0; i < 12; i++) put(w.cyl, mul(root.iiwa, T(dx + 0.258 * cos(i * 0.5236), dy + 0.258 * sin(i * 0.5236), 0.072, 0, 0, 0, 0.007, 0.007, 0.008)), 0.85);
  const marks = range(nI * 16, (k): V3 => { const c = row(pathI, k / 16), a = (k / 16) * TAU * 0.75, q = [c[0] + 0.045 * cos(a) - dx, c[1] + 0.045 * sin(a) - dy, c[2] - dz], l = hypot(...q); return [dx, dy, dz].map((o, i) => o + (q[i] / l) * (dr + 0.001)) as V3; });
  const polish = (u: number) => {
    const f = fract(u * ROUND) * nI, b = iiwa.draw(root.iiwa, sample(PL.q, f / nI)), t = iiwa.tool(b), p = (l: M4, k: number, s = w.cyl) => s.add(mul(t, l), k), spin = TAU * 6 * u, here = row(pathI, f);
    p(T(0, 0, 0.006, 0, 0, 0, 0.04, 0.04, 0.012), 0.5); p(T(0, 0, 0.02, 0, 0, 0, 0.032, 0.032, 0.02), 0.25); p(T(0, 0, 0.034, 0, 0, 0, 0.014, 0.014, 0.012), 0.85); p(T(0, 0, 0.041, 0, 0, spin, 0.058, 0.058, 0.005), 0.8); p(T(0, 0, 0.0465, 0, 0, spin, 0.061, 0.061, 0.006), 0.35);
    for (let i = 0; i < 6; i++) { const a = spin + (i * TAU) / 6; p(T(0.04 * cos(a), 0.04 * sin(a), 0.0383, 0, 0, 0, 0.008, 0.008, 0.001), 0.03); p(T(0.0585 * cos(a + 0.5), 0.0585 * sin(a + 0.5), 0.0405, 0, 0, a + 0.5, 0.006, 0.012, 0.006), 1, w.box); }
    // small loops laid along the tool path and pushed back onto the dome; the marks stay put and only fade
    for (let k = 1; k < 1300; k++) { const g = floor(f * 16) - k, c = marks[(g + 2 * marks.length) % marks.length], age = f * 16 - g, clear = ease(0.062, 0.075, hypot(c[0] - here[0], c[1] - here[1], c[2] - here[2])); w.lines.add(at(root.iiwa, ...c), at(root.iiwa, ...marks[(g + 1 + 2 * marks.length) % marks.length]), 1, 0.6 * exp(-age / 380) * clear * (1 - ease(1100, 1290, age))); }
    for (let i = 0; i < 20; i++) { // a few sparks glide off the rim along its spin
      const age = fract(u * 10 + i / 20) * 1.2, c0 = row(pathI, fract((u - age / SECONDS) * ROUND + 1) * nI), g = TAU * hash(i), sp = 0.12 + 0.12 * hash(i, 1), tail = (t: number): V3 => [c0[0] + 0.06 * cos(g) - sp * sin(g) * t, c0[1] + 0.06 * sin(g) + sp * cos(g) * t, c0[2] + (0.1 + 0.1 * hash(i, 2)) * t - 0.16 * t * t], q = tail(age);
      if (q[2] > 0.005 && hypot(q[0] - dx, q[1] - dy, q[2] - dz) > dr) w.lines.add(at(root.iiwa, ...q), at(root.iiwa, ...tail(max(0, age - 0.12))), 1.6, ease(0, 0.1, age) * (1 - ease(0.5, 1.2, age)), 0);
    }
  };

  // ---- Kinova drawing with light
  const TR = gen3.move('trace'), nG = TR.q.length, LAPS = 2, pen = T(0, 0, -0.24), qG = TR.q.map((q, i) => { const a = (i / nG) * TAU; return q.map((v, j) => v + (j === 0 ? -0.2 * sin(a) : j === 5 ? 0.9 + 0.2 * sin(2 * a + 0.6) : 0)); }), pathG = tracks(gen3, qG, (b) => mul(b[7], pen)).map((m) => at(m));
  const draw3 = (u: number) => {
    const f = fract(u * LAPS) * nG, b = gen3.draw(root.gen3, sample(qG, f / nG)), h = b[7], c = (z: number, r: number, l: number, t: number) => w.cyl.add(mul(h, T(0, 0, z, 0, 0, 0, r, r, l)), t); c(-0.07, 0.03, 0.014, 0.5); c(-0.14, 0.014, 0.14, 0.25); for (const z of [-0.08, -0.1, -0.2]) c(z, 0.0165, 0.004, 0.8); c(-0.222, 0.009, 0.022, 0.9); w.ball.add(mul(h, T(0, 0, -0.24, 0, 0, 0, 0.012)), 2);
    const k0 = floor(f * 4), n = nG * 4, head = at(mul(h, pen)), dot = (k: number) => at(root.gen3, ...row(pathG, ((((k0 - k) % n) + n) % n) / 4)), ink = (k: number) => 0.13 + 0.87 * exp(-((f * 4 - k0 + k) / n) * 4.2); // points fixed in space, only their brightness moves
    let p = head; for (let k = 0; k < n; k++) { const q = dot(k), a = k ? ink(k - 1) : 1, b = ink(k); w.lines.add(p, q, 2.8, a, b); if (k < n / 2) w.lines.add(p, q, 10, 0.17 * (a - 0.13) ** 1.3, 0.17 * (b - 0.13) ** 1.3); p = q; } w.dots.add(...head, 0.055, 0.14); w.dots.add(...head, 0.03, 0.3);
  };

  // ---- cables. Each: port, arm root, plug place and outward side in the arm's frame, then floor points from the hub
  const cables = ([
    ['front', 'usbA1', lead, 'so', [-0.034, 0, 0.03], [-1, 0], [[-0.36, -1.04], [-0.74, -0.82], [-1.04, -0.1], [-0.98, 0.7], [-1.14, 1.4], [-1.3, 1.95], [-1.7, 2.1]]],
    ['front', 'usbA2', follow, 'so', [0.0, 0.058, 0.03], [0, 1], [[-0.3, -0.98], [-0.66, -0.78], [-0.96, -0.1], [-0.9, 0.6], [-1.02, 1.1]]],
    ['front', 'usbC1', rootR, 'yam', [0, -0.1, 0.02], [0, -1], [[0.1, -1.06], [0.34, -1.1], [0.55, -0.85], [0.5, -0.45]]],
    ['front', 'rj45', rootL, 'yam', [-0.036, 0, 0.02], [-1, 0], [[0.26, -1.0], [0.47, -0.98], [0.62, -0.6], [0.66, 0.1], [0.95, 0.5]]],
    ['back', 'rj1', root.gen3, 'gen3', [0, 0.046, 0.05], [0, 1], [[-0.3, -0.3], [-0.68, 0.1], [-0.88, 0.7], [-1.08, 1.4], [-1.2, 2.1]]],
    ['back', 'rj2', root.ur5e, 'ur5e', [0, 0.075, 0.04], [0, 1], [[-0.06, -0.2], [0.22, 0.2], [0.4, 0.8], [0.25, 1.25]]],
    ['back', 'usb1', root.panda, 'panda', [-0.05, -0.095, 0.06], [0, -1], [[0.12, -0.25], [0.36, 0.2], [0.46, 0.75], [0.3, 1.2]]],
    ['back', 'usb2', root.iiwa, 'iiwa', [0, -0.12, 0.06], [0, -1], [[0.3, -0.28], [0.5, 0.12], [0.8, 0.55], [1.17, 1.05], [1.02, 1.7], [0.92, 2.4]]],
    ['front', 'qsfp', root.xarm7, 'xarm7', [0, -0.075, 0.15], [0, -1], [[0.4, -0.94], [0.56, -0.7], [0.56, 0], [0.86, 0.6], [1.6, 1.2]]],
  ] as [keyof typeof PORTS, string, M4, keyof typeof PLACE, V3, number[], number[][]][]).map(([side, port, m, k, p, d, floorPts], i) => {
    const [x, z] = (PORTS[side] as unknown as Record<string, number[]>)[port], e = side === 'front' ? -1 : 1, face = (out: number) => at(hub, x, e * (0.0565 + out), z), s = PLACE[k].s, P = PLACE[k];
    const from = mul(hub, T(x, e * 0.0565, z, 0, 0, (-e * PI) / 2)), to = mul(m, T(...p, 0, 0, atan2(-d[1], -d[0]))); plug(w, put, from, 'flat', port.startsWith('usb') ? 1 : 1.3, R / 3); plug(w, put, to, 'round', 2.1 / s, R / s);
    // walk out from the plug to the edge of the bench, over it and down to the floor
    const o = mul(root[k].clone().invert(), m), q0 = at(o, ...p), reach = d[1] > 0 ? P.rect[3] - q0[1] : d[1] < 0 ? q0[1] - P.rect[2] : q0[0] - P.rect[0], q = (out: number, z: number): V3 => { const a = at(m, p[0] + d[0] * out, p[1] + d[1] * out, p[2]); return [a[0], a[1], z]; }, top = P.H + R, gap = 0.032 / s;
    const climb: V3[] = [q(0.045 / s + 0.02, top + 0.02), q(max(0.06, reach - 0.02), top + 0.004), q(reach + gap, P.H - 0.045), q(reach + gap, P.H * 0.45), q(reach + gap + 0.05 / s, R + 0.012), q(reach + 0.16 / s, R)];
    return cable(w, put, [face(0.004), face(0.034), face(0.052).map((v, j) => (j === 2 ? 0.028 : v)) as V3, ...floorPts.map(([a, b]): V3 => [a, b, R]), ...climb.reverse(), at(m, p[0] + d[0] * 0.03 * 2.1 / s, p[1] + d[1] * 0.03 * 2.1 / s, p[2])], R, SECONDS, hash(i, 7));
  });

  w.fog = [5.2, 11];
  return (u) => {
    w.orbit([0.07, 0.42, 0.44], 4.9 * max(1, 1.6 / w.aspect) ** 0.6, DOWN + 0.05, 0.335, 32); // held still: a moving camera makes the video three times heavier
    for (const k of keep) k[0].add(k[1], k[2]);
    const f = (n: number, off: number) => fract(u + off) * n; fan(TAU * 4 * u); cloth(f(nF, 0.1)); pair(f(nS, 0.05)); serve(f(nU, 0.35)); insert(f(nP, 0.62)); pour(f(nX, 0.2), u); polish(u); draw3(u); cables.forEach((c) => c(u));
  };
} } satisfies Scene3D;
