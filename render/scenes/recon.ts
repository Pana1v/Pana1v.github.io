import { Hand, OPEN } from '../hand';
import { cast, circle, cuttable, edges, mug, MUG, mugDistance, slice, spread, thing } from '../surface';
import { at, between, clamp, cos, ease, floor, fract, hash, hypot, lerp, max, min, mul, PI, pulse, range, Robot, sample, sin, T, TAU, THREE, type Scene3D, type V3 } from '../kit';
// Video to data: a filmed hand moves a mug; masks from several views become points, a mesh, a solid; the mesh gives the 6D pose; a robot learns the same motion.

const YAW = 3.752, BX = 0.45, BY = 0.15, BASE = T(BX, BY, 0, 0, 0, YAW), SHIFT: V3 = [-0.45, -0.17, 0.015]; // robot on the right, and the same path moved to the human's side
const CENTRE: V3 = [0.0, 0.3, 0.425], BIG = 2.5, FLOOR = -0.07, VIEWS = 5, GRID = 26, WIDE = 0.5, STAGE = 0.25;

export default { seconds: 10, limits: { solids: 500, lines: 9000, dots: 9000 }, async build(w) {
  const yam = await Robot.load(w, 'yam'), left = await Hand.load(w, 'left'), shape = mug(), cups = w.solid(shape, 4), model = w.solid(shape, 1), core = w.solid(shape, 1), [skin] = cuttable([model]), [mask] = cuttable([core]);
  const points = spread(shape, 5200), wires = edges(mug(26)), trace = yam.move('trace').q;
  // the robot pinches the rim opposite the handle; that fixes where the mug sits in the gripper
  const grip = [0.0047, -0.0022], tool = (u: number) => { const q = sample(trace, u); return { q: [...q, ...grip], m: yam.tool(yam.draw(BASE, q)) }; };
  w.begin(); const home = yam.tool(yam.draw(T(), trace[0])), pinch = at(home, 0, -0.037, -0.002), held = mul(home.clone().invert(), T(pinch[0], pinch[1] + MUG.r - 0.002, pinch[2] + 0.021 - MUG.h, 0, 0, 1.87));
  const path = range(240, (i) => mul(tool(i / 240).m, held)); w.begin(); // the mug's pose all along the loop, in the robot's place
  const poseAt = (u: number) => { const f = fract(u) * 240, i = floor(f) % 240, a = path[i], b = path[(i + 1) % 240], p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p2 = new THREE.Vector3(), q2 = new THREE.Quaternion(); a.decompose(p, q, s); b.decompose(p2, q2, s); return new THREE.Matrix4().compose(p.lerp(p2, f - floor(f)), q.slerp(q2, f - floor(f)), new THREE.Vector3(1, 1, 1)); };
  const human = T(...SHIFT), mid = (m: THREE.Matrix4) => at(m, 0, 0, MUG.h / 2);
  const hold = mul(T(0, 0, 0.05, 0, 0, 1.36), T(-0.096, 0.064, 0, -PI / 2)), fist = left.fit(hold, mugDistance, OPEN);
  // the mug as simple shapes, for the mask cameras' rays
  const solidMug = [['cyl', T(0, 0, MUG.h / 2, 0, 0, 0, MUG.r, MUG.r, MUG.h)] as const, ...range(9, (i) => { const a = lerp(PI / 2 - 0.1, -PI / 2 + 0.1, i / 9), b = lerp(PI / 2 - 0.1, -PI / 2 + 0.1, (i + 1) / 9), q = (t: number): V3 => [0.037 + 0.0335 * cos(t), 0, 0.05 + 0.029 * sin(t)]; return ['cyl', between(q(a), q(b), 0.0052)] as const; })];
  const views = range(VIEWS, (i) => { const a = lerp(3.3, 0.5, i / (VIEWS - 1)), z = new THREE.Vector3(-cos(a), 0.3, -sin(a) * 0.86).normalize(), o = new THREE.Vector3(...CENTRE).addScaledVector(z, -0.345), x = z.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(); return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(o); });
  const outline = (m: THREE.Matrix4, alpha: number, width = 1) => { // a mug in a few lines
    if (alpha < 0.02) return; const n = 22, e = w.camera.position, [ex, ey] = at(m.clone().invert(), e.x, e.y, e.z), a = Math.atan2(ey, ex);
    for (const [r, z] of [[MUG.r, MUG.h], [0.036, MUG.h], [0.038, 0.002]]) w.lines.path(circle(r, z, n).map((p) => at(m, ...p)), width, alpha, true);
    for (const s of [-1, 1]) w.lines.add(at(m, MUG.r * cos(a + s * PI / 2), MUG.r * sin(a + s * PI / 2), 0.006), at(m, MUG.r * cos(a + s * PI / 2), MUG.r * sin(a + s * PI / 2), MUG.h), width, alpha);
    for (const r of [0.0285, 0.0385]) w.lines.path(range(11, (i) => { const t = PI / 2 - (i / 10) * PI; return at(m, 0.037 + r * cos(t), 0, 0.05 + (r - 0.0045) * sin(t)); }), width, alpha);
  };
  const box = (m: THREE.Matrix4, alpha: number) => { const q = (i: number) => at(m, i & 1 ? 0.077 : -0.042, i & 2 ? 0.042 : -0.042, i & 4 ? 0.097 : -0.002); for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) { const p = q(i), r = q(i | b), c = (t: number) => p.map((v, k) => lerp(v, r[k], t)) as V3; w.lines.add(p, c(0.28), 1.5, alpha); w.lines.add(c(0.72), r, 1.5, alpha); w.lines.add(c(0.28), c(0.72), 0.8, alpha * 0.3); } };
  const pairs = range(7, (i) => points[floor(hash(i, 8) * points.length)].p); // mesh points matched in both scenes

  return (u) => {
    const v = fract(u), now = poseAt(v), hand = mul(human, now), q = [...sample(trace, v), ...grip];
    w.camera.near = 0.5; w.fog = [2.15, 3.6]; w.orbit([0.005, 0.0, 0.272], 1.86, -PI / 2 + 0.06 + 0.06 * sin(TAU * u), 0.36 + 0.015 * cos(TAU * u), 32);
    const eye = w.camera.position;

    // --- stage
    w.grid(1.6, 0.1, 0.1, 0, 0.2, FLOOR);
    w.cyl.add(T(BX, BY, FLOOR / 2 - 0.008, 0, 0, YAW, 0.085, 0.085, -FLOOR - 0.016), 0.22); w.cyl.add(T(BX, BY, FLOOR + 0.008, 0, 0, 0, 0.14, 0.14, 0.016), 0.3); w.cyl.add(T(BX, BY, -0.011, 0, 0, 0, 0.115, 0.115, 0.01), 0.45);
    range(12, (i) => { const a = (i / 12) * TAU; w.cyl.add(T(BX + 0.126 * cos(a), BY + 0.126 * sin(a), FLOOR + 0.019, 0, 0, 0, 0.0055, 0.0055, 0.006), 0.8); w.box.add(mul(T(BX, BY, FLOOR / 2 - 0.008, 0, 0, a), T(0.087, 0, 0, 0, 0, 0, 0.012, 0.006, 0.046)), 0.35); });
    const foot = CENTRE[2] - (MUG.h / 2) * BIG - 0.03, [cx, cy] = CENTRE; // turntable under the model
    w.cyl.add(T(cx, cy, foot, 0, 0, 0, 0.15, 0.15, 0.014), 0.3); w.cyl.add(T(cx, cy, foot - 0.016, 0, 0, 0, 0.135, 0.135, 0.016), 0.14); w.cyl.add(T(cx, cy, (foot + FLOOR) / 2, 0, 0, 0, 0.022, 0.022, foot - FLOOR), 0.35); w.cyl.add(T(cx, cy, FLOOR + 0.01, 0, 0, 0, 0.1, 0.1, 0.02), 0.25); w.cyl.add(T(cx, cy, foot - 0.05, 0, 0, 0, 0.04, 0.04, 0.05), 0.45);
    range(48, (i) => { const a = (i / 48) * TAU + TAU * v, r = i % 4 ? 0.137 : 0.131; w.lines.add([cx + r * cos(a), cy + r * sin(a), foot + 0.0085], [cx + 0.146 * cos(a), cy + 0.146 * sin(a), foot + 0.0085], 1, i % 4 ? 0.4 : 0.85); });

    // --- the two carriers
    const bodies = yam.draw(BASE, q); cups.add(now, 0.95); cups.add(hand, 0.95);
    const wrist = at(mul(hand, hold)), keys = left.draw(mul(hand, hold), fist, 0.85, [wrist[0] - 0.42, wrist[1] - 0.3, wrist[2] + 0.02]); left.skeleton(keys, 0.95, 0.0042);
    w.axes(mul(now, T(0, 0, MUG.h / 2)), 0.085, 1); w.axes(mul(hand, T(0, 0, MUG.h / 2)), 0.085, 1); w.axes(yam.tool(bodies), 0.045, 0.6); box(now, 0.75); box(hand, 0.75);
    range(6, (k) => { const a = (1 - (k + 0.6) / 7) * 0.55, m = poseAt(v - (k + 1) * 0.052); outline(mul(human, m), a); if (k < 4) outline(m, a * 0.7); for (const g of [mul(human, m), m]) { const c = mul(g, T(0, 0, MUG.h / 2)), o = at(c); w.lines.add(o, at(c, 0.045), 1.3, a * 1.3); w.lines.add(o, at(c, 0, 0.045), 1, a * 0.8); w.lines.add(o, at(c, 0, 0, 0.045), 1, a); } });

    // --- one path, twice, and the lines that tie equal poses together
    const line = range(121, (i) => mid(poseAt(v - 1 + i / 120))), move = (p: V3) => p.map((x, k) => x + SHIFT[k]) as V3;
    w.lines.path(line, 1.5, (t) => 0.2 + 0.7 * t ** 4); w.lines.path(line.map(move), 1.5, (t) => 0.2 + 0.7 * t ** 4);
    range(24, (i) => { const p = mid(path[i * 10]), h = move(p), d = fract(v - i / 24), a = 0.13 + 0.5 * max((1 - d) ** 8, ease(0.975, 1, d)); w.dots.add(...p, 0.0032, a + 0.3); w.dots.add(...h, 0.0032, a + 0.3); const bow = (t: number) => p.map((x, k) => lerp(h[k], x, t) - (k === 2 ? 0.05 * sin(PI * t) : 0)) as V3; w.lines.path(range(15, (j) => bow(j / 14)), 0.8, a); const t = fract(v * 3 + i * 0.38); w.dots.add(...bow(t), 0.003, sin(PI * t) * (a + 0.25)); w.lines.add(p, [p[0], p[1], FLOOR], 0.6, 0.05, 0.12); w.lines.add(h, [h[0], h[1], FLOOR], 0.6, 0.05, 0.12); });
    { const p = mid(now), h = move(p); w.topLines.path(range(25, (j) => p.map((x, k) => lerp(h[k], x, j / 24) - (k === 2 ? 0.05 * sin((PI * j) / 24) : 0)) as V3), 1.6, (t) => 0.9 * Math.abs(t - 0.5) * 2 * ease(0.12, 0.3, Math.abs(t - 0.5))); }

    // --- the policy: every tenth of the loop it samples a fan of futures, which settle onto one plan
    const plan = floor(v * 10), d = v * 10 - plan, seen = pulse(0.1, 0.9, 0.1, d); range(9, (k) => {
      const noise = (1 - ease(0, 0.72, d)) * 0.085, f = (j: number): V3 => { const s = j / 14, m = mid(poseAt(plan / 10 + s * 0.24)); return m.map((x, a) => x + noise * s * (sin(3.1 * s + TAU * hash(k + plan * 9, a)) + 0.6 * sin(7 * s + TAU * hash(k + plan * 9, a + 4)))) as V3; };
      w.lines.path(range(15, f), 1.1, (t) => seen * 0.55 * (1 - 0.6 * t)); for (let j = 2; j < 15; j += 3) w.dots.add(...f(j), 0.0028, seen * 0.8 * (1 - j / 20));
    });

    // --- the model: rays, then points, then a mesh, then a solid, each pushed up by a sweeping plane
    const stage = floor(v / STAGE) % 4, t = v / STAGE - floor(v / STAGE), h = lerp(-0.008, 0.103, ease(0.06, 0.8, t)), big = mul(T(...CENTRE, 0, 0, TAU * v, BIG), T(-0.012, 0, -MUG.h / 2)), inv = big.clone().invert(), up = (z: number) => CENTRE[2] + (z - MUG.h / 2) * BIG, E = at(inv, eye.x, eye.y, eye.z);
    const shown = (s: number, z: number) => (s === stage ? z > h : s === (stage + 1) % 4 ? z <= h : false), part = [0, 1, 2, 3].map((s) => (s === stage ? 1 - clamp((h + 0.008) / 0.111) : s === (stage + 1) % 4 ? clamp((h + 0.008) / 0.111) : 0));
    const clip = (s: number, plane: THREE.Vector4) => (s === stage ? plane.set(0, 0, 1, -up(h)) : plane.set(0, 0, -1, up(h)));
    if (part[3] > 0.001) { clip(3, skin); model.add(big, 0.95); }
    if (part[2] > 0.001) { clip(2, mask); core.add(mul(big, T(0, 0, 0.0002, 0, 0, 0, 0.994)), 0.05);
      for (const e of wires) { const z = (e.a[2] + e.b[2]) / 2; if (!shown(2, z)) continue; if (e.n.some((n) => n[0] * (E[0] - e.a[0]) + n[1] * (E[1] - e.a[1]) + n[2] * (E[2] - e.a[2]) > 0)) w.lines.add(at(big, ...e.a), at(big, ...e.b), 0.9, 0.75); } }
    if (part[1] > 0.001) points.forEach(({ p, n }, i) => {
      if (!shown(1, p[2])) return; const face = n[0] * (E[0] - p[0]) + n[1] * (E[1] - p[1]) + n[2] * (E[2] - p[2]); if (face < 0) return; const near = max(0, 1 - Math.abs(p[2] - h) * 90), j = (0.0006 + 0.0035 * near) * (hash(i, 3) - 0.5); w.dots.add(...at(big, p[0] + n[0] * j, p[1] + n[1] * j, p[2] + n[2] * j), 0.0017 + 0.0012 * near, 0.55 + 0.4 * hash(i, 5)); });
    const turned = solidMug.map(([k, m]) => thing(k, mul(big, m)));
    views.forEach((c, i) => { // mask cameras: each pixel is a real ray, and the edge pixels' rays carve the shape
      const o = at(c), depth = 0.13, px = (x: number, y: number): V3 => at(c, (((x + 0.5) / GRID) * 2 - 1) * WIDE * depth, (((y + 0.5) / GRID) * 2 - 1) * WIDE * depth, depth);
      const hits = range(GRID * GRID, (k) => { const p = px(k % GRID, floor(k / GRID)), d3 = p.map((a, b) => a - o[b]), l = hypot(...d3); return cast(turned, o, d3.map((a) => a / l) as V3); }), on = (x: number, y: number) => x >= 0 && y >= 0 && x < GRID && y < GRID && !!hits[y * GRID + x], lit = 0.3 + 0.7 * part[0];
      w.box.add(mul(c, T(0, 0, -0.022, 0, 0, 0, 0.034, 0.028, 0.036)), 0.4); w.box.add(mul(c, T(0, -0.016, -0.022, 0, 0, 0, 0.02, 0.005, 0.026)), 0.7); w.cyl.add(mul(c, T(0, 0, 0.003, 0, 0, 0, 0.0125, 0.0125, 0.018)), 0.3); w.cyl.add(mul(c, T(0, 0, 0.012, 0, 0, 0, 0.0142, 0.0142, 0.004)), 0.85); w.cyl.add(mul(c, T(0, 0, 0.0145, 0, 0, 0, 0.0095, 0.0095, 0.001)), 0.02); range(4, (k) => w.cyl.add(mul(c, T(k & 1 ? 0.013 : -0.013, k & 2 ? 0.01 : -0.01, -0.041, 0, 0, 0, 0.0025, 0.0025, 0.003)), 0.85));
      w.frustum(c, WIDE * depth, WIDE * depth, depth, 0.25 + 0.55 * lit, 1.1);
      for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) { if (!on(x, y)) continue; const rim = !on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1); w.dots.add(...px(x, y), rim ? 0.0022 : 0.0015, lit * (rim ? 1 : 0.55));
      }
      if (part[0] > 0.01) for (let k = 0; k < 15; k++) { // rays through the mask's edge, found by halving so that they glide as the mug turns
        const a = ((k + 0.5) / 15) * TAU, d = (r: number) => { const p = at(c, cos(a) * r * WIDE * depth, sin(a) * r * WIDE * depth, depth), e = p.map((x, j) => x - o[j]), l = hypot(...e); return { p, n: e.map((x) => x / l) as V3 }; }; let lo = 0, hi = 1.2; for (let j = 0; j < 11; j++) { const r = (lo + hi) / 2; if (cast(turned, o, d(r).n)) lo = r; else hi = r; }
        const { p, n } = d(lo), hit = cast(turned, o, n); if (!hit) continue; const e = o.map((x, j) => x + n[j] * hit.t) as V3, z = at(inv, ...e)[2], f = stage === 0 ? ease(h, h + 0.006, z) : 1 - ease(h - 0.006, h, z); w.lines.add(p, e, 0.8, 0.16 * f, 0.55 * f); w.lines.add(e, e.map((x, j) => x + n[j] * 0.13) as V3, 0.8, 0.5 * f, 0); w.dots.add(...e, 0.0026, 0.9 * f);
      }
    });
    if (part[0] > 0.01) for (const e of wires) { if (e.n.length < 2 || !shown(0, e.a[2])) continue; for (let i = 0; i < VIEWS; i += 2) { const o = at(inv, ...at(views[i])), s = e.n.map((n) => n[0] * (o[0] - e.a[0]) + n[1] * (o[1] - e.a[1]) + n[2] * (o[2] - e.a[2]) > 0); if (s[0] !== s[1]) w.lines.add(at(big, ...e.a), at(big, ...e.b), 1.2, 0.5); } } // the outline each view sees
    const live = pulse(0.06, 0.8, 0.04, t); if (live > 0.01) {
      for (const [a, b] of slice(shape, [0, 0, 1], h)) w.topLines.add(at(big, ...a), at(big, ...b), 1.8, live);
      const s = 0.2, z = up(h), c = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, y]) => [cx + x * cos(0.4) - y * sin(0.4), cy + x * sin(0.4) + y * cos(0.4), z] as V3); w.lines.path(c, 1, live * 0.55, true); c.forEach((p, i) => { const q2 = c[(i + 1) % 4], r = c[(i + 3) % 4]; for (const o of [q2, r]) w.lines.add(p, p.map((a, k) => lerp(a, o[k], 0.14)) as V3, 2.2, live); });
      for (let i = 1; i < 8; i++) { const a = i / 8, l = (p: V3, o: V3) => p.map((x, k) => lerp(x, o[k], a)) as V3; w.lines.add(l(c[0], c[1]), l(c[3], c[2]), 0.6, live * 0.14); w.lines.add(l(c[0], c[3]), l(c[1], c[2]), 0.6, live * 0.14); }
    }
    pairs.forEach((p, i) => { const a = at(big, ...p), k = fract(v * 2 + i / 7); for (const m of [hand, now]) { const b = at(m, ...p), f = (t2: number) => a.map((x, j) => lerp(x, b[j], t2)) as V3; w.lines.path(range(9, (j) => f(j / 8)), 0.7, (t2) => 0.05 + 0.3 * sin(PI * k) * pulse(k, k, 0.25, t2)); w.dots.add(...b, 0.003, 0.9); } w.dots.add(...a, 0.0036, 0.9); });
  };
} } satisfies Scene3D;
