import { at, atan2, cos, ease, exp, floor, fract, hash, hypot, lerp, max, min, mul, PI, range, Robot, round, sin, T, TAU, type Scene3D, type V3 } from '../kit';
// Several TurtleBot3s map one maze together. Each robot loops around its own wall spine (spanning-tree coverage). Nothing is known at first:
// floor cells and wall pieces appear when a robot's cast ray first reaches them, in that robot's texture. Frontiers are the real edge of the
// known, each claimed by one robot. Robots in radio range swap patches, and cells known to two robots become one plain map.
const SECONDS = 12, C = 0.36, NX = 8, NY = 6, F = 6, D = C / F, HIGH = 0.19, LDS = 0.182, TSTEP = 360, END = 0.84, RANGE = 0.72; // the real LDS reaches 3.5 m: shortened so that exploring lasts the lap
const X0 = (-NX * C) / 2, Y0 = (-NY * C) / 2, FX = NX * F, FY = NY * F;
/** spanning trees over 2x2 blocks (bx, by), one L per robot: middle block first */
const SPINES: [number, number][][] = [[[0, 0], [1, 0], [0, 1]], [[1, 2], [0, 2], [1, 1]], [[2, 0], [3, 0], [2, 1]], [[3, 2], [2, 2], [3, 1]]];

export default { seconds: SECONDS, limits: { solids: 3600, lines: 30000, dots: 12000 }, async build(w) {
  const burger = await Robot.load(w, 'burger', 8), cells = new Map<string, number>(); SPINES.forEach((s, r) => s.forEach(([a, b]) => { for (const i of [0, 1]) for (const j of [0, 1]) cells.set(`${a * 2 + i},${b * 2 + j}`, r); }));
  const owner = (i: number, j: number) => cells.get(`${i},${j}`) ?? -1;
  // walls: V(i, j) is the edge at x = i left of cell (i, j); H(i, j) the edge at y = j below it
  const spineV = new Set<string>(), spineH = new Set<string>();
  for (const [m, ...ends] of SPINES) for (const e of ends) { const ax = m[0] * 2 + 1, ay = m[1] * 2 + 1, bx = e[0] * 2 + 1, by = e[1] * 2 + 1; if (ay === by) for (let i = min(ax, bx); i < max(ax, bx); i++) spineH.add(`${i},${ay}`); else for (let j = min(ay, by); j < max(ay, by); j++) spineV.add(`${ax},${j}`); }
  const open = (i: number, j: number, k: number) => hash(i * 7 + j * 31, k) < 0.36; // doors between two robots' regions
  const V = range(NX + 1, (i) => range(NY, (j) => i === 0 || i === NX || spineV.has(`${i},${j}`) || (owner(i - 1, j) !== owner(i, j) && !open(i, j, 3))));
  const H = range(NY + 1, (j) => range(NX, (i) => j === 0 || j === NY || spineH.has(`${i},${j}`) || (owner(i, j - 1) !== owner(i, j) && !open(i, j, 4))));

  // each robot's loop: follow the cells around its spine, then round the corners
  const loops = SPINES.map((_, r) => {
    const mine = [...cells].filter(([, o]) => o === r).map(([k]) => k.split(',').map(Number)), go = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const free = (i: number, j: number, d: number) => owner(i + go[d][0], j + go[d][1]) === r && !(d === 0 ? V[i + 1][j] : d === 2 ? V[i][j] : d === 1 ? H[j + 1][i] : H[j][i]);
    const list = [mine[0]]; let d = [0, 1, 2, 3].find((k) => free(mine[0][0], mine[0][1], k))!;
    while (list.length < mine.length) { const [i, j] = list.at(-1)!; d = [d, (d + 1) % 4, (d + 3) % 4].find((k) => free(i, j, k) && !list.some((c) => c[0] === i + go[k][0] && c[1] === j + go[k][1]))!; list.push([i + go[d][0], j + go[d][1]]); }
    let pts = list.map(([i, j]) => [X0 + (i + 0.5) * C, Y0 + (j + 0.5) * C]); pts = pts.flatMap((p, k) => { const q = pts[(k + 1) % pts.length]; return range(6, (m) => [lerp(p[0], q[0], m / 6), lerp(p[1], q[1], m / 6)]); });
    const M = pts.length, soft = pts.map((_, k) => { let x = 0, y = 0, n = 0; for (let m = -5; m <= 5; m++) { const g = exp(-m * m / 7), p = pts[(k + m + M) % M]; x += g * p[0]; y += g * p[1]; n += g; } return [x / n, y / n]; });
    const run = [0]; for (let k = 0; k < M; k++) { const q = soft[(k + 1) % M]; run.push(run[k] + hypot(q[0] - soft[k][0], q[1] - soft[k][1])); }
    return { len: run[M], pos: (s: number) => { const v = fract(s) * run[M]; let k = 0; while (run[k + 1] <= v) k++; const q = soft[(k + 1) % M], t = (v - run[k]) / (run[k + 1] - run[k]); return [lerp(soft[k][0], q[0], t), lerp(soft[k][1], q[1], t)]; } };
  });
  const phase = [0.05, 0.3, 0.55, 0.8], way = [1, 1, -1, 1], pose = (r: number, u: number) => { const s = phase[r] + way[r] * u, l = loops[r], a = l.pos(s - way[r] * 0.006), b = l.pos(s + way[r] * 0.006), [x, y] = l.pos(s); return [x, y, atan2(b[1] - a[1], b[0] - a[0])]; };
  const R = SPINES.length, grid = range(TSTEP + 1, (k) => range(R, (r) => pose(r, k / TSTEP)));
  // wheel rolls, whole turns per lap
  const rolls = range(R, (r) => { const o = [[0, 0]]; for (let k = 0; k < TSTEP; k++) { const a = grid[k][r], b = grid[k + 1][r], v = hypot(b[0] - a[0], b[1] - a[1]), d = atan2(sin(b[2] - a[2]), cos(b[2] - a[2])) * 0.08; o.push([o[k][0] + (v - d) / 0.033, o[k][1] + (v + d) / 0.033]); } const f = [0, 1].map((i) => (round(o[TSTEP][i] / TAU) * TAU) / o[TSTEP][i]); return o.map((v) => v.map((q, i) => q * f[i])); });

  // ---- lidar: walk the grid edge by edge. Calls floor() for each fine cell crossed; returns the range and the wall piece it stops at
  const ray = (x: number, y: number, a: number, floorAt?: (i: number, d: number) => void): { d: number; piece: string } => {
    const dx = cos(a) || 1e-9, dy = sin(a) || 1e-9; let gx = (x - X0) / C, gy = (y - Y0) / C, i = floor(gx), j = floor(gy), d = 0; const sx = dx > 0 ? 1 : 0, sy = dy > 0 ? 1 : 0;
    for (;;) {
      const tx = ((i + sx - gx) / dx) * C, ty = ((j + sy - gy) / dy) * C, t = min(tx, ty); let hit = '';
      if (t < RANGE) { if (tx < ty) { const q = gy + (dy * t) / C; if (V[i + sx][j]) hit = `V${i + sx},${j},${min(F - 1, max(0, floor((q - j) * F)))}`; } else { const q = gx + (dx * t) / C; if (H[j + sy][i]) hit = `H${i},${j + sy},${min(F - 1, max(0, floor((q - i) * F)))}`; } }
      const stop = min(t, RANGE); if (floorAt) for (; d < stop; d += D * 0.45) { const p = floor((gx + (dx * d) / C) * F), q = floor((gy + (dy * d) / C) * F); if (p >= 0 && q >= 0 && p < FX && q < FY) floorAt(q * FX + p, d); }
      if (hit || t >= RANGE) return { d: stop, piece: hit }; if (tx < ty) i += sx ? 1 : -1; else j += sy ? 1 : -1; if (i < 0 || j < 0 || i >= NX || j >= NY) return { d: stop, piece: '' };
    }
  };
  // first time each robot sees each floor cell and wall piece; a scan spreads outwards instead of landing at once
  const none = 9, seen = range(R, () => new Float32Array(FX * FY).fill(none)), walls = new Map<string, number>();
  for (let k = 0; k <= TSTEP * END; k++) for (let r = 0; r < R; r++) { const [x, y] = grid[k][r], u = k / TSTEP; for (let b = 0; b < 180; b++) { const h = ray(x, y, ((b + hash(k, r)) / 180) * TAU, (i, d) => { seen[r][i] = min(seen[r][i], u + d * 0.05); }); if (h.piece) walls.set(h.piece, min(walls.get(h.piece) ?? none, u + h.d * 0.05)); } }
  const first = range(FX * FY, (i) => min(...seen.map((s) => s[i]))), who = first.map((f, i) => seen.findIndex((s) => s[i] === f));
  const sinkAt = (x: number, y: number) => 0.865 + 0.075 * ((x - X0) / (NX * C) * 0.6 + (y - Y0) / (NY * C) * 0.4);
  const centre = (i: number) => [X0 + ((i % FX) + 0.5) * D, Y0 + (floor(i / FX) + 0.5) * D];

  // ---- radio: in range means closer than 1.15 m. On a swap each side learns the other's cells, so cells both know merge
  const apart = (a: number, b: number, k: number) => hypot(grid[k][a][0] - grid[k][b][0], grid[k][a][1] - grid[k][b][1]), LINK = 1.15, pairs = range(R, (a) => range(R, (b) => [a, b])).flat().filter(([a, b]) => a < b);
  const links = pairs.map(([a, b]) => range(TSTEP + 1, (k) => { let n = 0, s = 0; for (let m = -6; m <= 6; m++) { const q = (k + m + TSTEP) % TSTEP; s += apart(a, b, q) < LINK ? 1 : 0; n++; } return s / n; }));
  const merge = first.map((_, i) => { let t: number = none; pairs.forEach(([a, b], p) => { const both = max(seen[a][i], seen[b][i]); if (both > 1) return; for (let k = Math.ceil(both * TSTEP); k < TSTEP * 0.8; k++) if (links[p][k] > 0.5) { t = min(t, k / TSTEP); break; } }); return min(t, first[i] < 1 ? 0.74 + 0.07 * (hypot(...centre(i)) / 1.8) : none); }); // the rest fuses at the end, from the middle out

  // ---- frontiers: known cells next to unknown floor, grouped, then claimed one group per robot
  const EPOCHS = 48, around = (i: number) => { const x = i % FX, o: number[] = []; if (x) o.push(i - 1); if (x < FX - 1) o.push(i + 1); if (i >= FX) o.push(i - FX); if (i < FX * (FY - 1)) o.push(i + FX); return o; };
  const wallBetween = (a: number, b: number) => { const ax = a % FX, ay = floor(a / FX), bx = b % FX, by = floor(b / FX); return ay === by ? max(ax, bx) % F === 0 && V[max(ax, bx) / F][floor(ay / F)] : max(ay, by) % F === 0 && H[max(ay, by) / F][floor(ax / F)]; };
  const edge = (i: number, u: number) => first[i] <= u && around(i).some((j) => first[j] > u && first[j] < 1 && !wallBetween(i, j));
  const claims: ({ x: number; y: number } | null)[][] = []; let doubles = 0;
  for (let e = 0; e < EPOCHS; e++) {
    const u = (e + 0.5) / EPOCHS, todo = new Set(u < 0.8 ? range(FX * FY, (i) => i).filter((i) => edge(i, u)) : []), groups: { x: number; y: number; n: number }[] = [];
    while (todo.size) { const q = [[...todo][0]], g: number[] = []; todo.delete(q[0]); while (q.length) { const i = q.pop()!; g.push(i); for (const a of around(i)) for (const j of [a, ...around(a)]) if (todo.delete(j)) q.push(j); } const m = g.map(centre), x = m.reduce((s, p) => s + p[0], 0) / g.length, y = m.reduce((s, p) => s + p[1], 0) / g.length, c = m.reduce((a, b) => (hypot(b[0] - x, b[1] - y) < hypot(a[0] - x, a[1] - y) ? b : a)); groups.push({ x: c[0], y: c[1], n: g.length }); }
    const now: ({ x: number; y: number } | null)[] = range(R, () => null), left = new Set(range(R, (r) => r)), before = claims[e - 1];
    const cost = (r: number, g: { x: number; y: number; n: number }) => { const p = pose(r, u), d = hypot(g.x - p[0], g.y - p[1]), a = atan2(g.y - p[1], g.x - p[0]) - p[2]; return d - 0.25 * cos(a) - 0.01 * min(g.n, 12) - (before?.[r] && hypot(before[r]!.x - g.x, before[r]!.y - g.y) < 0.25 ? 0.5 : 0); };
    while (left.size && groups.length) { let best = { c: 99, r: 0, g: 0 }; for (const r of left) groups.forEach((g, i) => { const c = cost(r, g); if (c < best.c) best = { c, r, g: i }; }); if (best.c > 1.6) break; now[best.r] = groups[best.g]; groups.splice(best.g, 1); left.delete(best.r); }
    now.forEach((a, i) => now.forEach((b, j) => { if (a && b && i < j && hypot(a.x - b.x, a.y - b.y) < 1e-6) doubles++; })); claims.push(now);
  }
  let close = 9; for (let k = 0; k < TSTEP; k++) for (const [a, b] of pairs) close = min(close, apart(a, b, k));
  const unseen = first.filter((f) => f > 1).length, pieces = [...V.flatMap((c, i) => c.map((on, j) => (on ? `V${i},${j}` : ''))), ...H.flatMap((c, j) => c.map((on, i) => (on ? `H${i},${j}` : '')))].filter(Boolean);
  if (unseen > 20 || close < 0.24 || doubles || walls.size < pieces.length * F * 0.97) console.warn(`swarm: unseen cells ${unseen}, closest robots ${close.toFixed(2)} m, shared claims ${doubles}, wall pieces ${walls.size}/${pieces.length * F}`); // self-check, film.py prints it

  const solid = [...walls].map(([k, t]) => { const [a, b, c] = k.slice(1).split(',').map(Number), v = k[0] === 'V', s = (c + 0.5) * D; return { v, t, x: X0 + a * C + (v ? 0 : s), y: Y0 + b * C + (v ? s : 0), r: 0 }; });
  const posts = new Map<string, { x: number; y: number; t: number }>(); for (const k of pieces) { const [a, b] = k.slice(1).split(',').map(Number), v = k[0] === 'V'; for (const e of [0, 1]) { const t = walls.get(`${k},${e ? F - 1 : 0}`) ?? none, i = v ? a : a + e, j = v ? b + e : b, q = posts.get(`${i},${j}`); if (!q || t < q.t) posts.set(`${i},${j}`, { x: X0 + i * C, y: Y0 + j * C, t }); } }
  /** height 0..1 of something seen first at t: pops up, later sinks with the wave */
  const rise = (t: number, x: number, y: number, u: number) => { if (u <= t) return 0; const q = (u - t) / 0.022, s = sinkAt(x, y), up = q >= 1 ? 1 : 1 - (1 - q) ** 3 + 0.25 * sin(q * PI) * (1 - q); return up * (1 - ease(s, s + 0.05, u)); };

  return (u) => {
    const t = fract(u), sway = sin(TAU * u); w.orbit([0.16, 0.12 - 0.05 * sway, 0.02], 3.9, -0.36 + 0.1 * sway, 0.7, 36); w.fog = [3.4, 6.2];
    const cam = w.camera.position, fade = (x: number, y: number) => 1 - 0.75 * ease(2.9, 4.9, hypot(x - cam.x, y - cam.y, cam.z)), bots = range(R, (r) => pose(r, t));
    w.box.add(T(0, 0, -0.045, 0, 0, 0, NX * C + 0.12, NY * C + 0.12, 0.08), 0.1); // dark slab, with a faint unexplored grid
    for (let i = 0; i <= NX * 2; i++) w.lines.add([X0 + (i * C) / 2, Y0, -0.003], [X0 + (i * C) / 2, -Y0, -0.003], 0.6, 0.07); for (let j = 0; j <= NY * 2; j++) w.lines.add([X0, Y0 + (j * C) / 2, -0.003], [-X0, Y0 + (j * C) / 2, -0.003], 0.6, 0.07);

    // ---- the shared map: floor cells in the texture of the robot that saw them first
    const h = D / 2;
    for (let i = 0; i < FX * FY; i++) {
      if (first[i] > t) continue; const [x, y] = centre(i), up = rise(first[i], x, y, t); if (up < 0.01) continue;
      const one = ease(merge[i], merge[i] + 0.02, t), pop = exp(-(t - first[i]) * 45), flash = one * exp(-max(0, t - merge[i]) * 40), f = min(1, up) * fade(x, y), z = -0.002 - 0.05 * (1 - min(1, up)) + 0.004, a = (0.3 + 0.7 * pop) * (1 - one) * f, r = who[i];
      if (a > 0.02) {
        if (r === 0) for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) w.dots.add(x + (p * h) / 2, y + (q * h) / 2, z, 0.0055, a * 1.5);
        if (r === 1) { w.lines.add([x - h, y - h, z], [x + h, y + h, z], 1, a); w.lines.add([x - h, y, z], [x, y + h, z], 1, a * 0.7); w.lines.add([x, y - h, z], [x + h, y, z], 1, a * 0.7); }
        if (r === 2) { w.lines.add([x - h, y + h, z], [x + h, y - h, z], 1, a); w.dots.add(x, y, z, 0.008, a * 1.5); }
        if (r === 3) for (const k of [-0.5, 0.5]) w.lines.add([x - h, y + k * h, z], [x + h, y + k * h, z], 1, a);
      }
      if (one > 0.01) w.box.add(T(x, y, z - 0.004, 0, 0, 0, D * 0.9 * one, D * 0.9 * one, 0.012), (0.3 + 0.75 * flash) * min(1, up)); // merged: one plain tile
      if (edge(i, t) && t < 0.82) { const g = 0.5 + 0.5 * sin(TAU * (t * 12 + hash(i, 5))); w.dots.add(x, y, 0.014 + 0.012 * g, 0.009 + 0.007 * g, (0.45 + 0.55 * g) * f); w.lines.path([[-h, -h], [h, -h], [h, h], [-h, h]].map(([p, q]) => [x + p * 0.85, y + q * 0.85, 0.006]), 1.1, (0.3 + 0.5 * g) * f, true); }
    }

    // ---- walls, piece by piece
    for (const p of solid) { const k = rise(p.t, p.x, p.y, t); if (k < 0.01) continue; const g = exp(-(t - p.t) * 40), z = HIGH * k; w.box.add(T(p.x, p.y, z / 2, 0, 0, 0, p.v ? 0.022 : D, p.v ? D : 0.022, z), 0.42 + 0.6 * g); w.box.add(T(p.x, p.y, z + 0.003, 0, 0, 0, p.v ? 0.03 : D, p.v ? D : 0.03, 0.007), 0.8 + 0.4 * g); }
    for (const p of posts.values()) { const k = rise(p.t, p.x, p.y, t); if (k < 0.01) continue; w.cyl.add(T(p.x, p.y, (HIGH * k) / 2, 0, 0, 0, 0.021, 0.021, HIGH * k), 0.6); w.cyl.add(T(p.x, p.y, HIGH * k + 0.006, 0, 0, 0, 0.025, 0.025, 0.012), 0.95); }

    // ---- robots, their scans and their claims
    const spin = fract(t * 30) * TAU, quiet = 1 - 0.5 * ease(0.84, 0.9, t) * (1 - ease(0.96, 1, t));
    bots.forEach(([x, y, a], r) => {
      const m = T(x, y, 0, 0, 0, a), k = t * TSTEP, i = min(TSTEP - 1, floor(k)), roll = [0, 1].map((s) => lerp(rolls[r][i][s], rolls[r][i + 1][s], k - i)), f = fade(x, y); burger.part(0, m, 1.25);
      for (const [s, side] of [[0, 1], [1, -1]]) burger.part(1, mul(m, T(0, side * 0.08, 0.033, 0, roll[s], 0)), 1.1);
      const top = mul(m, T(-0.032, 0, 0.193, 0, 0, spin + r - a)); w.cyl.add(mul(top, T(0, 0, 0, 0, 0, 0, 0.03, 0.03, 0.006)), 0.9); w.box.add(mul(top, T(0.016, 0, 0.005, 0, 0, 0, 0.022, 0.012, 0.007)), 1.7); for (let s = 0; s < 6; s++) w.box.add(mul(top, T(0, 0, 0.003, 0, 0, (s / 6) * TAU), T(0.026, 0, 0, 0, 0, 0, 0.004, 0.004, 0.006)), 0.2); // spinning lidar cap
      w.cyl.add(mul(m, T(-0.075, 0.045, 0.2, 0, 0, 0, 0.0025, 0.0025, 0.11)), 0.5); w.ball.add(mul(m, T(-0.075, 0.045, 0.256, 0, 0, 0, 0.006)), 1.3); // radio mast
      const o = at(m, -0.032, 0, LDS); let last: { d: V3; piece: string } | null = null; const B = 180;
      for (let b = 0; b <= B; b++) { const q = (b / B) * TAU, hit = ray(o[0], o[1], q), e: V3 = [o[0] + cos(q) * hit.d, o[1] + sin(q) * hit.d, LDS]; if (b < B && b % 4 === 0) w.lines.add([o[0] + cos(q) * 0.035, o[1] + sin(q) * 0.035, LDS], e, 0.9, 0.2 * quiet * f, hit.piece ? 0.12 * quiet * f : 0); if (hit.piece) { if (last && last.piece.slice(0, 2) === hit.piece.slice(0, 2) && hypot(last.d[0] - e[0], last.d[1] - e[1]) < 0.08) w.lines.add(last.d, e, 2, 0.75 * quiet * f); last = { d: e, piece: hit.piece }; } else last = null; }
      for (let s = 1; s < 26; s++) { const p = pose(r, t - s * 0.0035), q = pose(r, t - (s - 1) * 0.0035); w.lines.add([p[0], p[1], 0.006], [q[0], q[1], 0.006], 1.5, 0.5 * (1 - s / 26) * f); } // odometry tail

      // claimed frontier: cross-fades when the claim changes
      const e = floor(t * EPOCHS), into = t * EPOCHS - e; for (const [c, v] of [[claims[e]?.[r], ease(0, 0.35, into)], [claims[e - 1]?.[r], 1 - ease(0, 0.35, into)]] as [{ x: number; y: number } | null | undefined, number][]) {
        if (!c) continue; const same = e > 0 && claims[e]?.[r] && claims[e - 1]?.[r] && hypot(claims[e][r]!.x - claims[e - 1][r]!.x, claims[e][r]!.y - claims[e - 1][r]!.y) < 0.02; const g = same ? (c === claims[e][r] ? 1 : 0) : v; if (g < 0.02) continue;
        const A: V3 = [x, y, 0.2], n = 16, arc = range(n + 1, (k): V3 => { const s = k / n; return [lerp(A[0], c.x, s), lerp(A[1], c.y, s), lerp(A[2], 0.02, s) + 0.16 * sin(PI * s) * (0.4 + hypot(c.x - x, c.y - y))]; });
        for (let k = 0; k < n; k++) { const on = fract(k / 4 - t * 24) < 0.6 ? 1 : 0.25; w.topLines.add(arc[k], arc[k + 1], 2, 0.9 * g * on); }
        for (const [q, l] of [[0.05, 1], [0.05 + 0.05 * fract(t * 18), 1 - fract(t * 18)]]) w.topLines.path(range(16, (k): V3 => [c.x + q * cos((k / 16) * TAU), c.y + q * sin((k / 16) * TAU), 0.016]), 1.6, 0.9 * g * l, true); w.cyl.add(T(c.x, c.y, 0.06, 0, 0, 0, 0.003, 0.003, 0.12 * g), 0.9); w.cone.add(T(c.x, c.y, 0.02, PI, 0, 0, 0.014 * g, 0.014 * g, 0.03), 1.5);
      }
    });

    // ---- radio links and the map patches that travel along them
    pairs.forEach(([a, b], p) => {
      const k = t * TSTEP, i = min(TSTEP - 1, floor(k)), on = lerp(links[p][i], links[p][i + 1], k - i) * quiet; if (on < 0.02) return;
      const A = at(T(bots[a][0], bots[a][1], 0, 0, 0, bots[a][2]), -0.075, 0.045, 0.256), B = at(T(bots[b][0], bots[b][1], 0, 0, 0, bots[b][2]), -0.075, 0.045, 0.256), span = hypot(A[0] - B[0], A[1] - B[1]), on3 = (s: number): V3 => [lerp(A[0], B[0], s), lerp(A[1], B[1], s), A[2] + 0.35 * span * 4 * s * (1 - s) * 0.6], n = 24;
      for (let q = 0; q < n; q++) { const s = q / n, wave = 0.5 + 0.5 * sin(TAU * (s * 3 - t * 18)); w.topLines.add(on3(s), on3((q + 1) / n), 1.4 + wave, on * (0.25 + 0.65 * wave)); }
      for (const [from, dir] of [[a, 1], [b, -1]]) for (const o of [0, 0.5]) { const s = fract(t * 18 + o), v = dir > 0 ? s : 1 - s, [x, y, z] = on3(v), g = on * sin(PI * s), q = 0.03; if (g < 0.05) continue; // a 2x2 tile in the sender's texture
        w.topLines.path([[-q, -q], [q, -q], [q, q], [-q, q]].map(([c, d]) => [x + c, y + d, z]), 1.4, g, true); if (from === 0) for (const [c, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) w.topDots.add(x + (c * q) / 2, y + (d * q) / 2, z, 0.005, g); else for (const c of [-0.5, 0, 0.5]) w.topLines.add(from === 1 ? [x - q + max(0, c) * q, y - q - min(0, c) * q, z] : from === 2 ? [x - q + max(0, c) * q, y + q + min(0, c) * q, z] : [x - q, y + c * q, z], from === 1 ? [x + q + min(0, c) * q, y + q - max(0, c) * q, z] : from === 2 ? [x + q + min(0, c) * q, y - q + max(0, c) * q, z] : [x + q, y + c * q, z], 1, g); }
      for (const q of [A, B]) for (const o of [0, 0.5]) { const s = fract(t * 24 + o); w.topLines.path(range(18, (c): V3 => [q[0] + (0.01 + 0.07 * s) * cos((c / 18) * TAU), q[1] + (0.01 + 0.07 * s) * sin((c / 18) * TAU), q[2]]), 1.2, 0.8 * on * (1 - s), true); }
    });
  };
} } satisfies Scene3D;
