// The opening scene: everything Panav has worked on, in one dark world. A Jackal drives a real BARN course out from under the Moon, which
// Chandrayaan-2 is mapping; along the way stand a greenhouse, a warehouse, a drywall site, a cable insertion cell and a video-to-data stage.
import { abs, at, atan2, clamp, cos, ease, exp, floor, fract, hash, hypot, json, lerp, max, min, mul, PI, range, Robot, round, sin, sqrt, T, TAU, THREE, World, type Scene3D, type Solid, type V3 } from '../kit';
import { bench, boxes, cable, type Put } from '../parts-arms';
import { rovers } from '../world-rovers';
import { space } from '../world-space';
import plug from './plug';
import recon from './recon';

type M4 = THREE.Matrix4;
const SECONDS = 12, EYE: V3 = [0, 0, 4], DOWN = (18 * PI) / 180;
const MOON = T(0, 12.6, 2.2, 0, 0, 0, 1.3), FAR_L = T(-4.95, 17.2, 0, 0, 0, 0.16, 1.1), FAR_R = T(4.75, 19, 0, 0, 0, -0.16, 1.2), MID_R = T(4.3, 10.9, 0, 0, 0, -0.3, 0.7);
const PLUG = mul(T(-3.42, 9.6, 0.5, 0, 0, -2.06, 1.75), T(-0.45, 0, 0.06)), RECON = mul(T(2.42, 6.55, 0.3, 0, 0, -0.33, 1.72), T(0, -0.12, 0.07));

/** A whole other scene, drawn in place inside this one: same calls, but everything it draws goes through m, and it cannot touch the camera. */
async function inside(w: World, m: M4, scene: Scene3D, thick = 1) {
  const s = m.getMaxScaleOnAxis(), planes = new Set<THREE.Vector4>(), flip = m.clone().invert().transpose(), p = (v: V3 | number[]) => at(m, v[0], v[1], v[2]), none = () => {}, solids: Solid[] = [];
  const solid = (q: Solid) => ({ mesh: q.mesh, limit: q.limit, add: (a: M4, t?: number) => q.add(mul(m, a), t), reset: none, flush: none });
  const lines = (q: World['lines']) => ({ add: (a: V3, b: V3, width = 1, alpha = 1, end = alpha) => q.add(p(a), p(b), width * thick, alpha, end), path: q.path, reset: none, flush: none });
  const dots = (q: World['dots']) => ({ add: (x: number, y: number, z: number, r = 0.01, alpha = 1) => q.add(...at(m, x, y, z), r * s, alpha), reset: none, flush: none });
  const own = Object.assign(Object.create(w), { box: solid(w.box), cyl: solid(w.cyl), ball: solid(w.ball), cone: solid(w.cone), lines: lines(w.lines), dots: dots(w.dots), topLines: lines(w.topLines), topDots: dots(w.topDots),
    solid: (g: THREE.BufferGeometry, n?: number) => { const q = w.solid(g, n); solids.push(q); return solid(q); }, look: none, orbit: none, grid: none, begin: none, end: none, camera: { position: new THREE.Vector3(...at(m.clone().invert(), ...EYE)), near: 1 } }) as World;
  const draw = await scene.build(own);
  for (const q of solids) (q.mesh.material as THREE.ShaderMaterial).uniforms.cut?.value.forEach((v: THREE.Vector4) => planes.add(v));
  return (u: number) => { draw(u); planes.forEach((v) => v.applyMatrix4(flip)); }; // cutting planes are set in the scene's own frame every time they are used
}

/** BARN: the real course, its real path, moving cylinders, a real 270 degree scan, and rollouts checked against all of them. */
async function barn(w: World) {
  const { L, r, cyl, path } = await json<{ L: number; r: number; cyl: number[][]; path: number[][] }>('barn'), jackal = await Robot.load(w, 'jackal', 8), S = 1.6, N = 480, X0 = 0.7, Y0 = 4.35 + S * L, TALL = 0.46, UP = 0.3, root = T(X0, Y0, 0, 0, 0, PI, S);
  const open = [...path, [path[0][0], path[0][1] + L]], run = [0]; for (let i = 1; i < open.length; i++) run.push(run[i - 1] + hypot(open[i][0] - open[i - 1][0], open[i][1] - open[i - 1][1]));
  const total = run.at(-1)!, even = range(N, (i) => { const s = (i / N) * total; let j = 1; while (run[j] < s) j++; const t = (s - run[j - 1]) / (run[j] - run[j - 1]); return [lerp(open[j - 1][0], open[j][0], t), lerp(open[j - 1][1], open[j][1], t)]; });
  const spot = (i: number) => { const k = floor(i / N), p = even[i - k * N]; return [p[0], p[1] + k * L]; }, face = range(N, (i) => { let x = 0, y = 0; for (let k = -14; k < 14; k++) { const a = spot(i + k), b = spot(i + k + 1), g = exp(-(k * k) / 70); x += g * (b[0] - a[0]); y += g * (b[1] - a[1]); } return atan2(y, x); });
  const pose = (f: number): V3 => { const i = floor(f), t = f - i, a = spot(i), b = spot(i + 1), h = face[((i % N) + N) % N], g = face[(((i + 1) % N) + N) % N]; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(h, g, t)]; };
  // only the cylinders that line the lane, and only where the lane has room in this world
  const posts = [-1, 0, 1].flatMap((k) => cyl.map(([x, y]) => [x, y + k * L])).filter(([x, y]) => { const X = X0 - S * x, Y = Y0 - S * y; return Y > 4.6 && Y < 19 && X > -2.1 && X < lerp(1.05, 2.2, ease(7, 10, Y)) && min(...range(3 * N / 4, (i) => { const p = spot(i * 4 - N); return hypot(p[0] - x, p[1] - y); })) < 0.95; });
  // moving cylinders: keep only sweeps that cross the lane yet stay clear of the standing ones, of each other and of every robot
  const MOVER = 0.13, movers: { c: number[]; a: number[]; k: number; f: number }[] = [], go = (m: (typeof movers)[number], u: number) => { const q = TAU * (m.k * u + m.f); return [m.c[0] + m.a[0] * sin(q), m.c[1] + m.a[1] * cos(q)]; };
  const times = range(180, (i) => i / 180), bodies = times.map((t) => [-1, 0, 1].map((k) => pose((t + k) * N)));
  for (let i = 0; i < 9000 && movers.length < 5; i++) {
    const m = { c: [lerp(-0.3, 1.2, hash(i, 1)), lerp(4.5, 9, hash(i, 2))], a: [lerp(0.4, 1.1, hash(i, 3)), lerp(-0.3, 0.3, hash(i, 4))], k: hash(i, 5) < 0.6 ? 1 : 2, f: hash(i, 6) };
    const lane = min(...range(N / 4, (j) => { const q = spot(j * 4); return abs(q[1] - m.c[1]) < 0.1 ? abs(q[0] - m.c[0]) : 9; })); if (lane > 0.7 * m.a[0]) continue;
    if (times.every((t, j) => { const [x, y] = go(m, t), X = X0 - S * x; return X > -2 && X < lerp(0.95, 2, ease(7, 10, Y0 - S * y)) && posts.every((q) => hypot(q[0] - x, q[1] - y) > r + MOVER + 0.05) && bodies[j].every((b) => hypot(b[0] - x, b[1] - y) > 0.6) && movers.every((o) => { const q = go(o, t); return hypot(q[0] - x, q[1] - y) > 0.5; }); })) movers.push(m);
  }
  if (movers.length < 3) console.warn(`world: only ${movers.length} moving cylinders`); // self-check, film.py prints it
  const turns = round(total / 0.098 / TAU) * TAU, BEAMS = 271, STEP = 0.055;
  return (u: number) => {
    const f = fract(u) * N, lit = [...posts, ...movers].map(() => 0), moving = movers.map((m) => go(m, u)), line = (a: V3, b: V3, width: number, alpha: number, end = alpha) => w.lines.add(at(root, ...a), at(root, ...b), width, alpha, end);
    for (let i = -20; i < N + 40; i += 4) { const a = spot(i), b = spot(i + 4), back = exp(-9 * fract((f - i) / N)); line([a[0], a[1], 0.008], [b[0], b[1], 0.008], 1.4 + 1.6 * back, 0.2 + 0.7 * back); } // driven track, fading behind
    for (const k of [-1, 0, 1]) { // the next robot sets off behind the Moon before this one has left
      const [x, y, yaw] = pose(f + k * N), show = 1 - ease(18.5, 20.5, Y0 - S * y), ox = x + 0.12 * cos(yaw), oy = y + 0.12 * sin(yaw), near = [...posts.map((c, i) => [c[0], c[1], i, r]), ...moving.map((c, i) => [c[0], c[1], posts.length + i, MOVER])].filter((c) => hypot(c[0] - ox, c[1] - oy) < 4); if (Y0 - S * y < 3.4 || Y0 - S * y > 21.5) continue;
      let last = -1, prev: V3 = [0, 0, 0];
      for (let b = 0; b < BEAMS; b++) {
        const a = yaw + ((b / (BEAMS - 1)) * 270 - 135) * (PI / 180), dx = cos(a), dy = sin(a); let t = 4, hit = -1;
        for (const [cx, cy, i, q] of near) { const qx = cx - ox, qy = cy - oy, m = qx * dx + qy * dy, e = q * q - (qx * qx + qy * qy - m * m); if (m > 0 && e > 0 && m - sqrt(e) < t) { t = m - sqrt(e); hit = i; } }
        const p: V3 = [ox + dx * t, oy + dy * t, UP]; if (b % 9 === 0) line([ox + dx * 0.06, oy + dy * 0.06, UP], p, 1, 0.34 * show, hit < 0 ? 0 : 0.16 * show);
        if (hit >= 0) { lit[hit] += (t * 1.5 * PI) / BEAMS / (2 * r); if (last === hit) line(prev, p, 2.6, 0.95 * show); } last = hit; prev = p;
      }
      for (let c = -8; c <= 8; c++) { // sampled turn rates around the plan
        const extra = (c / 8) * 1.1; let px = x, py = y, a = yaw, clear = 1; const pts: V3[] = [[x, y, 0.014]];
        for (let i = 1; i < 26 && clear > 0; i++) { const g = pose(f + k * N + (i * STEP * N) / total); a = g[2] + extra * i * STEP; px += cos(a) * STEP; py += sin(a) * STEP; clear = min(clear, clamp((min(...near.map((q) => { const c = q[2] < posts.length ? q : go(movers[q[2] - posts.length], u + (i * STEP) / total); return hypot(c[0] - px, c[1] - py) - q[3]; })) - 0.16) / 0.12)); pts.push([px, py, 0.014]); }
        w.lines.path(pts.map((p) => at(root, ...p)), c ? 1.1 : 3.4, (t) => show * (c ? 0.5 : 1) * (1 - 0.75 * t)); if (c && clear > 0) { const e = pts.at(-1)!; w.dots.add(...at(root, ...e), 0.018, 0.6 * clear * show); }
      }
      const base = mul(root, T(x, y, 0.0655, 0, 0, yaw)), spin = turns * (f / N); jackal.part(0, base, 1.15); for (const sx of [1, -1]) for (const sy of [1, -1]) jackal.part(1, mul(base, T(sx * 0.131, sy * 0.188, 0.0345, 0, spin, 0)), 1.1);
      w.cyl.add(mul(base, T(0.12, 0, UP - 0.0655, 0, 0, 0, 0.027, 0.027, 0.012)), 1.5); w.cyl.add(mul(base, T(-0.17, 0.1, 0.3, 0, 0, 0, 0.004, 0.004, 0.2)), 0.6); w.ball.add(mul(base, T(-0.17, 0.1, 0.4, 0, 0, 0, 0.009)), 0.9);
    }
    movers.forEach((m, i) => { // taller and banded, with the sweep on the floor and an arrow to where it will be next
      const [x, y] = moving[i], c = (z: number, q: number, h: number, tone: number) => w.cyl.add(mul(root, T(x, y, z, 0, 0, 0, q, q, h)), tone); c(0.3, MOVER, 0.6, 1); c(0.606, MOVER * 0.82, 0.014, 1.15); for (const z of [0.12, 0.17, 0.48]) c(z, MOVER * 1.03, 0.022, 0.12);
      for (let j = 0; j < 48; j += 2) { const a = go(m, j / 48 / m.k), b = go(m, (j + 1) / 48 / m.k); line([a[0], a[1], 0.008], [b[0], b[1], 0.008], 1.2, 0.45); }
      const q = go(m, u + 0.9 / SECONDS), d = atan2(q[1] - y, q[0] - x), e: V3 = [q[0], q[1], 0.014], show = ease(0.14, 0.24, hypot(q[0] - x, q[1] - y)); line([x, y, 0.014], e, 2.2, 0.9 * show); for (const s of [2.6, -2.6]) line(e, [q[0] + 0.09 * cos(d + s), q[1] + 0.09 * sin(d + s), 0.014], 2.2, 0.9 * show);
    });
    posts.forEach(([x, y], i) => { const t = 0.42 + 0.48 * clamp(lit[i]), c = (z: number, q: number, h: number, tone: number) => w.cyl.add(mul(root, T(x, y, z, 0, 0, 0, q, q, h)), tone); c(TALL / 2, r, TALL, t); c(TALL + 0.006, r * 0.82, 0.014, t * 1.15); c(0.008, r * 1.12, 0.016, t * 0.5); });
  };
}

export default { seconds: SECONDS, limits: { solids: 5000, lines: 26000, dots: 22000 }, async build(w) {
  w.camera.near = 3; w.camera.far = 60; w.fog = [15, 30];
  const keep: Parameters<Put>[] = [], put: Put = (...a) => { keep.push(a); }, box = boxes(w);
  const course = await barn(w), moon = await space(w), yard = await rovers(w), port = await inside(w, PLUG, plug, 0.9), film = await inside(w, RECON, recon, 0.85);
  bench(w, box, put, PLUG, [-0.18, 1.02, -0.65, 0.65], -0.06, 0.5 / 1.75, 'legs'); bench(w, box, put, RECON, [-0.66, 0.66, -0.2, 0.46], -0.07, 0.3 / 1.72, 'plinth');
  const ground = new THREE.PlaneGeometry(44, 40, 110, 100), g = ground.attributes.position, pools = [[0.3, 9, 3.4, 4.5], [-3.8, 9.3, 2.4, 2], [2.5, 6.4, 2, 1.8], ...[FAR_L, FAR_R, MID_R].map((m) => [...at(m).slice(0, 2), 3, 2])]; // light pools under each bay
  ground.setAttribute('look', new THREE.BufferAttribute(Float32Array.from({ length: g.count }, (_, i) => min(1, pools.reduce((s, [x, y, a, b]) => s + exp(-(((g.getX(i) - x) / a) ** 2) - ((g.getY(i) + 18 - y) / b) ** 2), 0))), 1));
  ground.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from({ length: g.count * 3 }, (_, i) => [0, -sin(0.3), cos(0.3)][i % 3]), 3)); put(w.solid(ground, 1), T(0, 18, -0.002), 0.08); // leaning normals keep the rim light off the floor
  // one cable network: a trunk under the Moon, and a branch to every bay
  const R = 0.022, lay = (pts: number[][]) => pts.map(([x, y]): V3 => [x, y, R]), cables = [[[-4.5, 15.7], [-3.5, 14.2], [-1.8, 13.4], [0.5, 13.2], [2.5, 13.5], [3.6, 14.8], [4.4, 16.4], [4.5, 17.4]], [[-1.8, 13.4], [-2.3, 12.4], [-2.45, 11.2], [-2.85, 10.2]], [[2.5, 13.5], [2.45, 12.1], [2.7, 11], [3.1, 10.3]], [[2.45, 12.1], [2.1, 10.2], [1.55, 8.6], [1.45, 7.6], [1.85, 6.9]]].map((p, i) => cable(w, put, lay(p), R, SECONDS, i * 0.37));
  return (u) => {
    w.look(EYE, [0, EYE[1] + cos(DOWN), EYE[2] - sin(DOWN)], 36 * max(1, 1.2 / w.aspect) ** 0.5); // held still, so the video stays small
    for (const k of keep) k[0].add(k[1], k[2]);
    course(u); moon(MOON, u); yard.eternal(FAR_L, u); yard.addverb(FAR_R, u); yard.origin(MID_R, u); port(u); film(u); cables.forEach((c) => c(u));
  };
} } satisfies Scene3D;
