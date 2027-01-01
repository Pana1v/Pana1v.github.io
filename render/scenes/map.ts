import { abs, at, atan2, clamp, cos, ease, exp, floor, fract, hash, hypot, lerp, max, min, PI, range, round, sin, sqrt, T, TAU, between, type Scene3D, type V3 } from '../kit';
import { inside, LIDAR, makeCar } from '../map-car';
// GO-SLAM: the KITTI car laps a town block. Nothing of the town is ever drawn: only the points its lidar hits (every ray is cast). Above the
// road runs the pose graph: odometry drifts, a loop closure arrives, Gauss-Newton pulls every keyframe back. Near the car, GICP matches discs.
const SECONDS = 12, HX = 18, HY = 12, R = 7, ROAD = 4, WALK = 0.14, KEYS = 40, CLOSE = 37;
const PER = 4 * (HX - R) + 4 * (HY - R) + TAU * R;
/** signed distance to the centre line of the road, positive outside the block */
const off = (x: number, y: number) => { const a = abs(x) - (HX - R), b = abs(y) - (HY - R); return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - R; };
/** centre line: x, y, heading, anticlockwise from the middle of the south side */
function road(s: number): number[] {
  const legs = [HX - R, 0, 2 * (HY - R), 0, 2 * (HX - R), 0, 2 * (HY - R), 0, HX - R], arc = (PI / 2) * R, turns = floor(s / PER); s -= turns * PER; let x = 0, y = -HY, a = 0;
  for (let i = 0; i < 9; i++) {
    const l = i % 2 ? arc : legs[i], d = i === 8 ? s : min(s, l);
    if (i % 2) { const b = a + d / R; x += R * (sin(b) - sin(a)); y -= R * (cos(b) - cos(a)); a = b; } else { x += cos(a) * d; y += sin(a) * d; }
    s -= d; if (s <= 1e-9) break;
  }
  return [x, y, a + turns * TAU];
}

// ---- the town, as shapes to cast rays against ------------------------------------------------------
interface Box { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; kind: number; bay: number; yaw: number }
interface Rod { x: number; y: number; r: number; z0: number; z1: number }
const boxes: Box[] = [], rods: Rod[] = [], balls: { x: number; y: number; z: number; r: number }[] = [];
const WALL = 0, HOUSE = 1, CAR = 2;
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, kind = WALL, bay = 1, yaw = 0) => boxes.push({ x0: min(x0, x1), x1: max(x0, x1), y0: min(y0, y1), y1: max(y0, y1), z0, z1, kind, bay, yaw });
/** a row of houses along one side: (ax, ay) start, direction along x or y, depth away from the street */
function row(len: number, place: (a: number, b: number, d0: number, d1: number) => [number, number, number, number], seed: number, gapRate: number) {
  for (let a = 0, i = 0; a < len - 3; i++) {
    const wd = min(len - a, lerp(5.6, 8.6, hash(i, seed))), b = len - a - wd < 3 ? len : a + wd, h = lerp(5.6, 9.6, hash(i, seed + 1)), set = hash(i, seed + 2) * 0.5;
    const put = (p: number, q: number, d0: number, d1: number, z0: number, z1: number, k = WALL, bay = 1) => { const [x0, x1, y0, y1] = place(p, q, d0, d1); box(x0, x1, y0, y1, z0, z1, k, bay); };
    put(a, b, set, 5, 0, h, HOUSE, (b - a) / round((b - a) / 1.75)); put(a, b, set - 0.28, set, h - 0.32, h, WALL); put(a, b, set - 0.1, set, 3.05, 3.22); // body, cornice, string course
    put(a + 0.9, a + 2.1, set - 0.45, set, 0, WALK + 0.16); if (hash(i, seed + 3) < 0.6) { const c = (a + b) / 2; put(c - 1.1, c + 1.1, set - 0.85, set, 3.3, 3.42); put(c - 1.1, c + 1.1, set - 0.85, set - 0.8, 3.42, 4.3); } // doorstep, balcony
    a = b + (hash(i, seed + 4) < gapRate ? 1.5 : 0);
  }
}
const OUT = 6.7, IN = 6.3, ox1 = HX + OUT, oy1 = HY + OUT, ix = HX - IN, iy = HY - IN;
row(2 * ox1, (a, b, d, e) => [-ox1 + a, -ox1 + b, -oy1 - d, -oy1 - e], 10, 0.5); row(2 * ox1, (a, b, d, e) => [-ox1 + a, -ox1 + b, oy1 + d, oy1 + e], 20, 0.5);
row(2 * oy1, (a, b, d, e) => [-ox1 - d, -ox1 - e, -oy1 + a, -oy1 + b], 30, 0.5); row(2 * oy1, (a, b, d, e) => [ox1 + d, ox1 + e, -oy1 + a, -oy1 + b], 40, 0.5);
row(2 * ix, (a, b, d, e) => [-ix + a, -ix + b, -iy + d, -iy + min(e, iy)], 50, 0); row(2 * ix, (a, b, d, e) => [-ix + a, -ix + b, iy - d, iy - min(e, iy)], 60, 0);
for (let i = 0; i < 34; i++) { // street furniture, by distance along the lap
  const s = (i + 0.5) * (PER / 34), [x, y, a] = road(s), nx = sin(a), ny = -cos(a), put = (d: number): [number, number] => [x + nx * d, y + ny * d]; // d > 0 is the outer side
  const straight = abs(off(x + cos(a) * 3, y + sin(a) * 3)) < 0.05 && abs(off(x - cos(a) * 3, y - sin(a) * 3)) < 0.05;
  if (i % 3 === 0) { const [p, q] = put(ROAD + 1.1), h = lerp(2.3, 3, hash(i, 1)); rods.push({ x: p, y: q, r: 0.15, z0: 0, z1: h + 0.6 }); for (let k = 0; k < 5; k++) balls.push({ x: p + (hash(i, 10 + k) - 0.5) * 1.7, y: q + (hash(i, 20 + k) - 0.5) * 1.7, z: h + 0.8 + hash(i, 30 + k) * 1.6, r: lerp(0.7, 1.15, hash(i, 40 + k)) }); }
  if (i % 3 === 1) { const [p, q] = put(i % 2 ? ROAD + 0.5 : -ROAD - 0.5), t = i % 2 ? -1 : 1; rods.push({ x: p, y: q, r: 0.075, z0: 0, z1: 5.4 }); rods.push({ x: p, y: q, r: 0.13, z0: 0, z1: 0.9 }); const e = [p + nx * t * 1.5, q + ny * t * 1.5]; box(min(p, e[0]) - 0.05, max(p, e[0]) + 0.05, min(q, e[1]) - 0.05, max(q, e[1]) + 0.05, 5.32, 5.42); box(e[0] - 0.3, e[0] + 0.3, e[1] - 0.3, e[1] + 0.3, 5.2, 5.34); }
  if (i % 3 === 2) { const [p, q] = put(-ROAD - 0.45); rods.push({ x: p, y: q, r: 0.035, z0: 0, z1: 2.5 }); balls.push({ x: p, y: q, z: 2.45, r: 0.3 }); }
  if (straight) for (const d of [3.0, -3.0]) if (hash(i, 50 + d) < 0.62) { const [p, q] = put(d), yaw = round(a / (PI / 2)) * (PI / 2) + (hash(i, 53) < 0.3 ? PI : 0), lx = abs(cos(yaw)) * 2.42 + abs(sin(yaw)) * 0.95, ly = abs(sin(yaw)) * 2.42 + abs(cos(yaw)) * 0.95; if (!boxes.some((b) => b.kind === CAR && abs((b.x0 + b.x1) / 2 - p) < (abs(cos(yaw)) > 0.5 ? 5.4 : 1) && abs((b.y0 + b.y1) / 2 - q) < (abs(sin(yaw)) > 0.5 ? 5.4 : 1))) box(p - lx, p + lx, q - ly, q + ly, 0, 1.52, CAR, 1, yaw); }
}

// ---- lidar -----------------------------------------------------------------------------------------
// HDL-64E beam angles (64 lasers, -24.3 to +2 degrees), plus 30 wider ones above so that the upper floors exist at all
const BEAMS = [...range(32, (i) => -24.33 + i * 0.5), ...range(32, (i) => -8.33 + i * 0.333), ...range(30, (i) => 2.8 + i * 0.8)].map((d) => Math.tan((d * PI) / 180)), REACH = 42;
const RINGS = [0, 4, 9, 14, 19, 24, 30, 36].map((i) => BEAMS[i]);
const GROUND = 0, KERB = 1, FACE = 2, LEAF = 3, AUTO = 4, POLE = 5;
type Hit = (beam: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, kind: number) => void;
/** every beam at one azimuth, against everything */
function cast(px: number, py: number, pz: number, az: number, salt: number, beams: number[], hit: Hit) {
  const dx = cos(az) || 1e-9, dy = sin(az) || 1e-9, near: { t0: number; t1: number; nx: number; ny: number; b?: Box; c?: Rod }[] = [], leaves: { m: number; d2: number; r: number; z: number }[] = [];
  for (const b of boxes) {
    const ax = (b.x0 - px) / dx, bx = (b.x1 - px) / dx, ay = (b.y0 - py) / dy, by = (b.y1 - py) / dy, tx = min(ax, bx), ty = min(ay, by), t0 = max(tx, ty), t1 = min(max(ax, bx), max(ay, by));
    if (t1 > t0 && t0 > 0 && t0 < REACH) near.push({ t0, t1, nx: tx > ty ? -Math.sign(dx) : 0, ny: tx > ty ? 0 : -Math.sign(dy), b });
  }
  for (const c of rods) { const qx = c.x - px, qy = c.y - py, m = qx * dx + qy * dy, d2 = qx * qx + qy * qy - m * m; if (m > 0 && m < REACH && d2 < c.r * c.r) { const h = sqrt(c.r * c.r - d2), t0 = m - h; near.push({ t0, t1: m + h, nx: (dx * t0 - qx) / c.r, ny: (dy * t0 - qy) / c.r, c }); } }
  for (const c of balls) { const qx = c.x - px, qy = c.y - py, m = qx * dx + qy * dy, d2 = qx * qx + qy * qy - m * m; if (m > 0 && m < REACH && d2 < c.r * c.r) leaves.push({ m, d2, r: c.r, z: c.z }); }
  near.sort((a, b) => a.t0 - b.t0);
  beams.forEach((k, i) => {
    let t = REACH, nx = 0, ny = 0, nz = 1, kind = -1; const z = (q: number) => pz + k * q;
    if (k < 0) { // road, kerb, pavement
      const a = (WALK - pz) / k, b = -pz / k, out = (q: number) => abs(off(px + dx * q, py + dy * q)) > ROAD;
      if (a < REACH) { if (out(a)) { t = a; kind = GROUND; } else if (!out(b)) { t = b; kind = GROUND; } else { let p = a, q = b; for (let j = 0; j < 8; j++) { const m = (p + q) / 2; out(m) ? (q = m) : (p = m); } t = q; kind = KERB; nx = -dx; ny = -dy; nz = 0; } }
    }
    for (const o of near) {
      if (o.t0 >= t) break; const za = z(o.t0), zl = o.b ? o.b.z0 : o.c!.z0, zh = o.b ? o.b.z1 : o.c!.z1;
      if (o.b?.kind === CAR) { // march through the same estate shape
        const b = o.b, mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2, c = cos(b.yaw), s = sin(b.yaw);
        for (let q = o.t0; q < min(o.t1, t); q += 0.04) { const gx = px + dx * q - mx, gy = py + dy * q - my; if (inside(gx * c + gy * s, gy * c - gx * s, z(q))) { const lx = gx * c + gy * s, ly = gy * c - gx * s, roofy = z(q) > 0.95 && !inside(lx, ly, z(q) + 0.07), sideways = abs(ly) > 0.5; t = q; kind = AUTO; nz = roofy ? 1 : 0; nx = roofy ? 0 : sideways ? -s * Math.sign(ly) : c * Math.sign(lx); ny = roofy ? 0 : sideways ? c * Math.sign(ly) : s * Math.sign(lx); break; } }
        continue;
      }
      if (za >= zl && za <= zh) { t = o.t0; nx = o.nx; ny = o.ny; nz = 0; kind = o.c ? POLE : FACE; if (o.b?.kind === HOUSE) { // window reveals sit deeper, and glass returns little
        const b = o.b, x = px + dx * t, y = py + dy * t, along = (nx ? y - b.y0 : x - b.x0) / b.bay, f = fract(along), fl = (za - WALK) / 2.95, g = fract(fl), door = fl < 1 && floor(along) % 3 === 1;
        if (za < b.z1 - 0.5 && f > 0.24 && f < 0.76 && (door ? g < 0.74 : g > 0.3 && g < 0.8)) { if (hash(i + salt * 7.1, az * 91) < 0.6) { kind = -1; break; } t += 0.22 / max(0.2, abs(nx * dx + ny * dy)); }
      } break; }
      if (za > zh && k < 0) { const q = (zh - pz) / k; if (q < min(o.t1, t)) { t = q; nx = ny = 0; nz = 1; kind = o.c ? POLE : FACE; break; } }
      if (za < zl && k > 0) { const q = (zl - pz) / k; if (q < min(o.t1, t)) { t = q; nx = ny = 0; nz = -1; kind = FACE; break; } }
    }
    for (const l of leaves) { const qz = l.z - pz, a = 1 + k * k, b = l.m + k * qz, c = l.m * l.m + l.d2 + qz * qz - l.r * l.r, d = b * b - a * c; if (d <= 0) continue; const e = (b - sqrt(d)) / a, q = e + hash(i * 3.7 + salt, az * 57 + l.z) * (sqrt(d) / a) * 1.3; if (q < t && hash(i + salt, az * 33) < 0.8) { t = q; kind = l.r < 0.4 ? POLE : LEAF; nx = -dx; ny = -dy; nz = 0; } }
    if (kind >= 0) hit(i, px + dx * t, py + dy * t, z(t), nx, ny, nz, kind);
  });
}

// ---- pose graph: x, y, heading per keyframe --------------------------------------------------------
type Pose = number[];
const compose = (a: Pose, b: Pose): Pose => [a[0] + cos(a[2]) * b[0] - sin(a[2]) * b[1], a[1] + sin(a[2]) * b[0] + cos(a[2]) * b[1], a[2] + b[2]];
const relative = (a: Pose, b: Pose): Pose => { const x = b[0] - a[0], y = b[1] - a[1], c = cos(a[2]), s = sin(a[2]); return [c * x + s * y, c * y - s * x, b[2] - a[2]]; };
/** damped Gauss-Newton on relative-pose edges, keyframe 0 fixed. Returns every iterate */
function relax(start: Pose[], edges: { i: number; j: number; z: Pose; w: number }[], steps: number): Pose[][] {
  const out = [start], n = start.length * 3;
  for (let it = 0; it < steps; it++) {
    const X = out[it], H = range(n, () => new Float64Array(n + 1));
    for (const { i, j, z, w } of edges) {
      const e = relative(X[i], X[j]).map((v, k) => v - z[k]), c = cos(X[i][2]), s = sin(X[i][2]), dx = X[j][0] - X[i][0], dy = X[j][1] - X[i][1];
      const J = [[-c, -s, -s * dx + c * dy, c, s, 0], [s, -c, -c * dx - s * dy, -s, c, 0], [0, 0, -1, 0, 0, 1]], id = [0, 1, 2].map((k) => i * 3 + k).concat([0, 1, 2].map((k) => j * 3 + k));
      J.forEach((g, m) => { const q = w * (m === 2 ? 60 : 1); for (let a = 0; a < 6; a++) { for (let b = 0; b < 6; b++) H[id[a]][id[b]] += q * g[a] * g[b]; H[id[a]][n] -= q * g[a] * e[m]; } });
    }
    for (let k = 0; k < 3; k++) H[k][k] += 1e9; for (let k = 0; k < n; k++) H[k][k] += 1e-6;
    for (let p = 0; p < n; p++) for (let r = p + 1; r < n; r++) { const f = H[r][p] / H[p][p]; if (f) for (let c = p; c <= n; c++) H[r][c] -= f * H[p][c]; }
    const d = new Float64Array(n); for (let r = n - 1; r >= 0; r--) { let v = H[r][n]; for (let c = r + 1; c < n; c++) v -= H[r][c] * d[c]; d[r] = v / H[r][r]; }
    out.push(X.map((p, i) => p.map((v, k) => v + 0.32 * d[i * 3 + k])));
  }
  return out;
}

export default { seconds: SECONDS, limits: { solids: 900, lines: 16000, dots: 120000 }, async build(w) {
  const car = makeCar(w);
  // the car's own track: the centre line, rounded off so that steering comes in smoothly
  const N = 720, track = range(N, (i) => { let x = 0, y = 0, a = 0, n = 0; for (let k = -14; k <= 14; k++) { const g = exp(-k * k / 70), p = road(((i + k) / N) * PER); x += g * p[0]; y += g * p[1]; a += g * p[2]; n += g; } return [x / n, y / n, a / n]; });
  const pose = (u: number): Pose => { const k = floor(u), f = (u - k) * N, i = floor(f), a = track[i % N], b = track[(i + 1) % N], t = f - i; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2] + (i + 1 >= N ? TAU : 0), t) + k * TAU]; };
  const sensor = (p: Pose): V3 => [p[0] + cos(p[2]) * LIDAR[0], p[1] + sin(p[2]) * LIDAR[0], LIDAR[2]];

  // ---- the map: a whole lap of scans, one point kept per 28 cm voxel. Points never move: each has the moment it is first hit in a lap and how long it stays in sight
  const SCANS = 150, CELL = 0.28, seen = new Map<number, { p: number[]; at: number[] }>();
  for (let s = 0; s < SCANS; s++) { const c = sensor(pose(s / SCANS)), start = hash(s, 2); for (let a = 0; a < 300; a++) cast(...c, ((a + start) / 300) * TAU, s, BEAMS, (_, x, y, z, _x, _y, _z, kind) => {
    const key = (round(x / CELL) + 400) * 800 * 100 + (round(y / CELL) + 400) * 100 + round(z / CELL) + 2, v = seen.get(key); if (!v) seen.set(key, { p: [x, y, z, kind], at: [s] }); else if (v.at.at(-1) !== s) v.at.push(s);
  }); }
  const cloud = new Float32Array(seen.size * 6); let n = 0;
  for (const { p, at: hits } of seen.values()) { // first hit after the longest time out of sight
    let best = -1, t = hits[0], until = 0; hits.forEach((h, i) => { const q = (h - hits[(i || hits.length) - 1] + SCANS) % SCANS || SCANS; if (q > best) { best = q; t = h; until = hits[(i || hits.length) - 1]; } }); cloud.set([...p, (t + hash(n, 3)) / SCANS, ((until - t + SCANS) % SCANS) / SCANS], n++ * 6);
  }
  const weight = [0.34, 0.9, 0.85, 0.62, 1.1, 1]; // ground is quiet, cars and edges are loud

  // ---- pose graph: true relative motion plus a small steady heading and scale error, closed at keyframe 37
  const truth = range(KEYS + 1, (i) => pose(i / KEYS)), step = range(KEYS, (i) => { const r = relative(truth[i], truth[i + 1]); return [r[0] * 1.012, r[1] + (hash(i, 7) - 0.5) * 0.1, r[2] + 0.0062 + (hash(i, 8) - 0.5) * 0.008]; });
  const drift = [truth[0]]; for (let i = 0; i < CLOSE; i++) drift.push(compose(drift[i], step[i]));
  const closing = relative([truth[CLOSE][0], truth[CLOSE][1], truth[CLOSE][2]], truth[KEYS]), frames = relax(drift, [...range(CLOSE, (i) => ({ i, j: i + 1, z: step[i], w: 1 })), { i: CLOSE, j: 0, z: [closing[0], closing[1], closing[2] - TAU], w: 40 }], 16);
  for (const f of frames) for (let i = CLOSE; i < KEYS; i++) f.push(compose(f[i], step[i]));
  const graph = (u: number, i: number): Pose => { const f = ease(0.945, 0.985, u) * 16, k = min(15, floor(f)); return frames[k][i].map((v, q) => lerp(v, frames[k + 1][i][q], f - k)); };
  const left = max(...frames[16].map((p, i) => hypot(p[0] - truth[i][0], p[1] - truth[i][1]))), gone = hypot(drift[CLOSE][0] - truth[CLOSE][0], drift[CLOSE][1] - truth[CLOSE][1]);
  if (left > gone * 0.5 || gone < 2 || n > 170000) console.warn(`map: ${n} points, drift ${gone.toFixed(2)} m, after closure ${left.toFixed(2)} m`); // self-check, film.py prints it

  // ---- GICP: matched surface patches for 16 registrations a lap
  const SETS = 16, patches = range(SETS, (e) => {
    const p = pose((e + 0.5) / SETS), c = sensor(p), got: number[][] = [];
    for (let a = 0; a < 56; a++) cast(...c, ((a + 0.37) / 56) * TAU, e + 500, BEAMS.filter((_, i) => i % 5 === 1), (_, x, y, z, nx, ny, nz, kind) => { const d = hypot(x - c[0], y - c[1]); if (kind !== LEAF && kind !== POLE && d < 10.5 && !got.some((g) => hypot(g[0] - x, g[1] - y, g[2] - z) < 1.3)) got.push([x, y, z, nx, ny, nz]); });
    return { p, got };
  });

  return (u) => {
    const t = fract(u), p = pose(u), body = T(p[0], p[1], 0, 0, 0, p[2]), eyeOf = sensor(p);
    // camera: front three-quarter from outside the block, so the mapped street opens behind the car; it rises to show the whole graph close
    let yaw = 0, m = 0; for (let k = -6; k <= 6; k++) { const g = exp(-k * k / 18); yaw += g * pose(u + k * 0.012)[2]; m += g; } yaw /= m;
    const lift = pulse2(u), go = [lerp(p[0], 0, lift), lerp(p[1], 0, lift), lerp(1.15, 0.5, lift)] as V3, tilt = lerp(0.45, 0.78, lift);
    w.orbit(go, lerp(9, 57, lift), yaw - 0.62, tilt, 42); w.fog = [60, 90];
    const cam = w.camera.position, far = lerp(34, 90, lift), fade = (x: number, y: number, z: number) => { const d = hypot(x - cam.x, y - cam.y, z - cam.z); return ease(2, 5, d) * (1 - 0.95 * ease(far * 0.22, far * 0.85, d)); };

    // ---- persistent map
    for (let i = 0; i < n; i++) {
      const o = i * 6, age = fract(u - cloud[o + 4]), x = cloud[o], y = cloud[o + 1], z = cloud[o + 2], k = cloud[o + 3];
      const held = lerp(0.62, 0.06, ease(min(cloud[o + 5], 0.4), 0.96, age)), a = weight[k] * lerp(0.06, held + 0.5 * (1 - ease(0.02, 0.09, age)), ease(0, 0.012, age)); // lights up, holds while in sight, dims
      w.dots.add(x, y, z, (k === LEAF ? 0.042 : 0.033) * (1 + 1.1 * lift), a * fade(x, y, z));
    }
    // ---- the scan of this instant: eight ground rings bent over what stands in the way, and one sheet of beams turning with the head
    const spin = fract(u * 12) * TAU, calm = 1 - lift; if (calm > 0.01) {
      const last: (V3 | null)[] = [], from: (V3 | null)[] = []; for (let a = 0; a <= 180; a++) cast(...eyeOf, p[2] + (a / 180) * TAU, 0, RINGS, (b, x, y, z, _x, _y, _z, kind) => { const q: V3 = [x, y, z], o = last[b]; if (kind !== LEAF && o && from[b] && hypot(o[0] - x, o[1] - y, o[2] - z) < 0.7) w.lines.add(o, q, 1.1, 0.42 * calm * fade(x, y, z)); last[b] = from[b] = kind === LEAF ? null : q; });
      cast(...eyeOf, spin, 0, BEAMS.filter((_, i) => i % 5 === 0), (_, x, y, z) => w.lines.add(at(T(eyeOf[0], eyeOf[1], eyeOf[2], 0, 0, spin), 0.12), [x, y, z], 0.9, 0.5 * calm, 0.08 * calm));
    }

    // ---- GICP discs: the new scan slides onto the map until each pair of covariances coincides
    const e = floor(t * SETS) % SETS, f = t * SETS - floor(t * SETS), { p: q, got } = patches[e], show = ease(0, 0.1, f) * (1 - ease(0.84, 0.98, f)) * (1 - lift), miss = 0.5 ** (ease(0.14, 0.24, f) + ease(0.28, 0.38, f) + ease(0.42, 0.52, f) * 2 + ease(0.56, 0.66, f) * 4) - 0.5 ** 8;
    if (show > 0.01) got.forEach((g, i) => {
      const nv = [g[3], g[4], g[5]], rad = 0.2 + 0.07 * hash(i, 4), th = 0.07 * miss, c = cos(th), s = sin(th), lx = g[0] - q[0], ly = g[1] - q[1], sx = q[0] + c * lx - s * ly + 0.55 * miss * cos(q[2] + 0.5), sy = q[1] + s * lx + c * ly + 0.55 * miss * sin(q[2] + 0.5), sz = g[2] + 0.3 * miss, a = show * fade(g[0], g[1], g[2]);
      if (a < 0.05) return; const disc = (x: number, y: number, z: number, k: number, tone: number) => w.cyl.add(between([x - nv[0] * 0.012, y - nv[1] * 0.012, z - nv[2] * 0.012], [x + nv[0] * 0.012, y + nv[1] * 0.012, z + nv[2] * 0.012], rad * k * show), tone);
      disc(g[0], g[1], g[2], 1, 0.3); disc(sx + nv[0] * 0.03, sy + nv[1] * 0.03, sz + nv[2] * 0.03, 0.62, 1.15); w.lines.add([g[0], g[1], g[2]], [sx, sy, sz], 1.6, 0.9 * a); w.lines.add([sx, sy, sz], [sx + nv[0] * 0.3, sy + nv[1] * 0.3, sz + nv[2] * 0.3], 1, 0.6 * a);
    });

    // ---- pose graph, floating above the road: this lap's, and last lap's while it fades
    const Z = 2.9, big = 1 + lift * 1.3, lines = w.topLines;
    const chain = (now: number, a: number) => {
      const X = range(KEYS + 1, (i) => (i <= KEYS && i / KEYS <= now ? graph(now, min(i, KEYS)) : null)), up = (v: Pose): V3 => [v[0], v[1], Z];
      X.forEach((v, i) => {
        if (!v || i === KEYS) return; const c = up(v), g = a * ease(0, 0.01, now - i / KEYS) * max(fade(...c), lift), grow = (i ? g : a) * big, half = [0.3, 0.17], m4 = T(c[0], c[1], c[2], 0, 0, v[2]); if (g < 0.02) return;
        w.ball.add(T(...c, 0, 0, 0, 0.11 * grow), 1.3); const pts = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([s, r]) => at(m4, 0.42 * big, s * half[0] * big, r * half[1] * big)); w.lines.path(pts, 1.2, 0.8 * g, true); pts.forEach((r) => w.lines.add(c, r, 1, 0.6 * g)); // keyframe camera
        const settled = ease(0.945, 0.985, now), sig = lerp(0.18 + i * 0.03, 0.24, settled); w.lines.path(range(20, (k) => at(m4, sig * 0.6 * cos((k / 20) * TAU), sig * 1.25 * sin((k / 20) * TAU))), 1, 0.5 * g, true); // growing covariance
        const b = truth[i]; w.lines.add(c, [b[0], b[1], 0.03], 0.9, 0.3 * g, 0.5 * g); w.lines.path(range(12, (k): V3 => [b[0] + 0.16 * cos((k / 12) * TAU), b[1] + 0.16 * sin((k / 12) * TAU), 0.03]), 1, 0.5 * g, true);
        const nx = X[i + 1]; if (nx) w.lines.add(c, up(nx), 2.6, 0.95 * g); const sk = X[i + 3]; if (sk && i % 2 === 0) { const d = up(sk), mid: V3 = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2, Z + 0.5]; w.lines.path(range(9, (k): V3 => { const s = k / 8; return [0, 1, 2].map((r) => (1 - s) ** 2 * c[r] + 2 * s * (1 - s) * mid[r] + s * s * d[r]) as V3; }), 1, 0.35 * g); }
      });
      const from = X[CLOSE], snap = ease(0.928, 0.938, now); // loop closure: 37 recognises 0
      if (from && snap > 0) { const A = up(from), B = up(X[0]!), E: V3 = [lerp(A[0], B[0], snap), lerp(A[1], B[1], snap), Z]; lines.add(A, E, 4.5, a); lines.add(A, E, 11, 0.25 * a * (1 - ease(0.94, 0.99, now))); for (let k = 0; k < 6; k++) { const s = fract(k / 6 + now * 48); w.topDots.add(lerp(A[0], E[0], s), lerp(A[1], E[1], s), Z, 0.13 * big, a); } for (const r of [A, B]) for (const k of [0, 0.5]) { const s = fract(now * 36 + k); lines.path(range(24, (j): V3 => [r[0] + (0.3 + 1.6 * s) * cos((j / 24) * TAU), r[1] + (0.3 + 1.6 * s) * sin((j / 24) * TAU), Z]), 1.5, 0.8 * a * (1 - s), true); } }
      return X;
    };
    const old = 1 - ease(0, 0.1, t); if (old > 0) chain(1, old);
    const X = chain(t, 1), i = min(KEYS - 1, floor(t * KEYS)), est = compose(X[i]!, relative(truth[i], pose(t))), tip: V3 = [est[0], est[1], Z]; // where odometry thinks the car is now
    w.lines.add([X[i]![0], X[i]![1], Z], tip, 2.6, 0.9); w.lines.add([eyeOf[0], eyeOf[1], LIDAR[2] + 0.12], [est[0] + cos(est[2]) * LIDAR[0], est[1] + sin(est[2]) * LIDAR[0], Z], 1, 0.7); w.ball.add(T(...tip, 0, 0, 0, 0.15 * big), 1.6); w.axes(T(...tip, 0, 0, est[2]), 0.7 * big, 0.9);

    // ---- the car
    const ahead = pose(u + 0.002), behind = pose(u - 0.002), bendy = (ahead[2] - behind[2]) / max(0.01, hypot(ahead[0] - behind[0], ahead[1] - behind[1])), turns = round(PER / (TAU * 0.325)); car(body, TAU * turns * u, atan2(2.71 * bendy, 1), spin - p[2]);
  };
} } satisfies Scene3D;
/** 0..1 lift of the camera around the loop closure, continuous over the lap boundary */
const pulse2 = (u: number) => { const v = fract(u + 0.5); return clamp(ease(0.34, 0.425, v) * (1 - ease(0.5, 0.6, v))); };
