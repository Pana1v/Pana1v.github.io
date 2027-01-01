import { cuttable, slice } from '../surface';
import { noise, orbiter } from '../world-space';
import { at, clamp, cos, ease, exp, floor, fract, hash, hypot, lerp, max, min, mul, PI, pulse, range, sin, sqrt, T, TAU, THREE, type Scene3D, type V3 } from '../kit';
// Lunar spectrometry: an orbiter reads X-ray fluorescence in coarse footprints, fitted peaks give a blocky element map with gaps, and a diffusion
// model, guided by that map and by the relief, turns noise into a fine mineral map that lies on the ground. The fine map is scripted, not a network's output.

const R = 1.9, SUN = [-0.8, 0.28, 0.5].map((v) => v / hypot(0.8, 0.28, 0.5)); // a patch of a ball of radius R, its top at the origin
/** the local frame at map position x, y and height h: x and y along the ground, z up */
const ground = (x: number, y: number, h = 0) => { const a = x / R, b = y / R, Z = new THREE.Vector3(sin(a) * cos(b), sin(b), cos(a) * cos(b)), X = new THREE.Vector3(cos(a), 0, -sin(a)); return new THREE.Matrix4().makeBasis(X, Z.clone().cross(X), Z).setPosition(Z.x * (R + h), Z.y * (R + h), Z.z * (R + h) - R); };
const spot = (x: number, y: number, h = 0): V3 => { const a = x / R, b = y / R, r = R + h; return [sin(a) * cos(b) * r, sin(b) * r, cos(a) * cos(b) * r - R]; };

// ---- the ground: craters by the usual law, many small and few large, and a lava plain on the right ----
const AREA = { x0: -0.665, x1: 0.665, y0: -0.42, y1: 0.78 }, EDGE = [-1.5, 1.5, -0.5, 1.25], BIG = [[-0.25, 0.14, 0.215], [0.4, 0.46, 0.13], [0.3, -0.2, 0.1], [-0.52, 0.6, 0.105], [0.02, 0.62, 0.07], [-0.58, -0.22, 0.085], [0.62, 0.1, 0.06], [0.06, -0.3, 0.05]];
const PITS = [...range(680, (i) => [lerp(EDGE[0], EDGE[1], hash(i, 1)), lerp(EDGE[2], EDGE[3], hash(i, 2)), min(0.06, 0.0085 * (1 - 0.985 * hash(i, 3)) ** -0.5)]), ...BIG];
const lava = (x: number, y: number) => ease(-0.1, 0.16, x * 0.85 - y * 0.4 - 0.06 + 0.16 * noise([x, y, 0.3], 3) + 0.05 * noise([x, y, 0.3], 9));
const relief = (x: number, y: number) => {
  const p = [x, y, 0], m = lava(x, y); let h = (1 - 0.85 * m) * (0.011 * noise(p, 4) + 0.006 * noise(p, 11) + 0.0028 * noise(p, 27)) - 0.01 * m;
  for (const [a, b, r] of PITS) { const d = hypot(x - a, y - b) / r; if (d > 2.3) continue; const q = d * (1 + 0.05 * noise(p, min(30, 2.4 / r))), big = clamp((r - 0.03) / 0.05), deep = r * lerp(0.28, 0.2, big), rim = r * 0.085; // bowls, or flat floors with terraces and a central peak
    h += q < 1 ? -deep * (1 - ease(lerp(0.05, 0.6, big), 1, q) - big * 0.05 * sin(clamp((q - 0.6) / 0.4) * TAU * 2)) + rim * exp(-(((q - 1) / 0.14) ** 2)) + big * deep * 0.8 * exp(-((q / 0.14) ** 2)) : rim * max(0, q ** -3 - 0.08); }
  return h;
};
/** the fine map, 0..1: plains are rich in one mineral, rims, peaks and thrown-out rock show another */
const mineral = (x: number, y: number) => {
  let f = lerp(0.2, 0.62, lava(x, y)) + 0.09 * noise([x, y, 2], 8) + 0.05 * noise([x, y, 2], 20);
  for (const [a, b, r] of BIG) { const d = hypot(x - a, y - b) / r, t = Math.atan2(y - b, x - a); f += 0.5 * exp(-((d / 0.2) ** 2)) + 0.34 * exp(-(((d - 1) / 0.16) ** 2)) + (d > 1 ? 0.3 * exp(-(d - 1) * 1.5) * max(0, sin(t * 7 + a * 20) * sin(t * 3 + 1)) : -0.1 * (1 - d)); }
  return clamp(f);
};

// ---- measuring ----
const COLS = 10, ROWS = 8, FX = (AREA.x1 - AREA.x0) / COLS, FY = (AREA.y1 - AREA.y0) / ROWS, PASSES = [[7, 6, 5], [4, 3], [1, 0]], SCAN = 0.145; // rows read on each pass; row 2 is never covered
const LINES = [[1.25, 0.4, 0.5], [1.49, 0.95, -0.6], [1.74, 1, -0.1], [3.69, 0.52, -0.2], [6.4, 0.14, 0.62]]; // keV of Mg, Al, Si, Ca, Fe; strength, and how the ground changes it
// ---- denoising: cosine schedule, ten steps, the same noise throughout (DDIM) ----
const STEPS = 10, NOISE = 0.51, CLEAN = 0.79, NX = 60, NY = 50, keep = (t: number) => (cos(((t + 0.008) / 1.008) * (PI / 2)) / cos((0.008 / 1.008) * (PI / 2))) ** 2; // share of signal at noise level t
const bell = (i: number, k: number) => sqrt(-2 * Math.log(max(1e-6, hash(i, k)))) * cos(TAU * hash(i, k + 1)); // normal noise
const LEAN = -0.55, CARDS = [0, 2, 4, 6, 8, 10], CX = 15, CY = 12;

export default { seconds: 12, limits: { solids: 1500, lines: 7000, dots: 400 }, async build(w) {
  const craft = w.solid(orbiter(), 1), nx = 560, ny = 330, wall = 3, n = nx * (ny + wall), pos = new Float32Array(n * 3), flat = new Float32Array(n * 3), xy: number[][] = [];
  for (let j = 0; j < ny + wall; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, x = lerp(EDGE[0], EDGE[1], i / (nx - 1)), y = lerp(EDGE[2], EDGE[3], max(0, j - wall) / (ny - 1)), h = relief(x, y); xy.push([x, y]); pos.set(spot(x, y, j < wall ? lerp(-0.16, h, j / wall) : h), k); flat.set([x, y, h], k); } // the first rows drop down as a cut edge
  const idx: number[] = []; for (let j = 0; j < ny + wall - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; idx.push(a, a + 1, a + nx, a + 1, a + nx + 1, a + nx); }
  const shell = (paint: boolean) => { // the same ground, bare or with the mineral map in its colour
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3)); g.setIndex(idx); g.computeVertexNormals(); const N = g.attributes.normal, P = g.attributes.position, look = new Float32Array(n);
    xy.forEach(([x, y], k) => {
      const e = spot(x, y, 1), c = spot(x, y), up = e.map((v, a) => v - c[a]), s = [N.getX(k), N.getY(k), N.getZ(k)].map((v, a) => up[a] + 1.5 * (v - up[a])), l = hypot(...s), lit = max(0, (s[0] * SUN[0] + s[1] * SUN[1] + s[2] * SUN[2]) / l), shade = 0.06 + 1.15 * lit ** 0.8, bare = lerp(0.5, 0.26, lava(x, y)) + 0.05 * noise([x, y, 1], 12), edge = ease(0, 0.012, min(x - AREA.x0, AREA.x1 - x, y - AREA.y0, AREA.y1 - y));
      look[k] = k < nx * wall ? 0.16 : paint ? lerp(bare * shade, (0.07 + 1.45 * mineral(x, y) ** 1.25) * (0.3 + 0.75 * shade), edge) : bare * shade; if (paint) P.setXYZ(k, P.getX(k) + N.getX(k) * 0.0014, P.getY(k) + N.getY(k) * 0.0014, P.getZ(k) + N.getZ(k) * 0.0014); });
    g.setAttribute('look', new THREE.BufferAttribute(look, 1)); return w.solid(g, 1);
  };
  const bare = shell(false), painted = shell(true), [wipe, clear] = cuttable([painted], 2);
  const contours = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(flat, 3)); g.setIndex(idx.slice(wall * (nx - 1) * 6)); const q = g.toNonIndexed(), at2 = (p: V3) => p[0] > AREA.x0 && p[0] < AREA.x1 && p[1] > AREA.y0 && p[1] < AREA.y1; return [-0.03, -0.012, 0.0125].flatMap((z) => slice(q, [0, 0, 1], z)).filter(([a]) => at2(a)).map(([a, b]) => [spot(a[0], a[1], a[2] + 0.02), spot(b[0], b[1], b[2] + 0.02)]); })();

  const coarse = range(COLS * ROWS, (k) => { const c = k % COLS, r = floor(k / COLS), x = AREA.x0 + (c + 0.5) * FX, y = AREA.y0 + (r + 0.5) * FY, p = PASSES.findIndex((q) => q.includes(r)); let f = 0, top = -1; for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { const X = x + ((a + 0.5) / 5 - 0.5) * FX, Y = y + ((b + 0.5) / 5 - 0.5) * FY; f += mineral(X, Y) / 25; top = max(top, relief(X, Y)); } return { x, y, c, f: clamp(f + 0.05 * bell(k, 5)), top, when: p < 0 || hash(k, 21) < 0.1 ? 9 : p * SCAN + 0.016 + ((c + 0.5) / COLS) * (SCAN - 0.05) }; });
  const rough = (x: number, y: number) => { let s = 0, t = 0; for (const q of coarse) if (q.when < 1) { const k = exp(-(((q.x - x) / FX) ** 2 + ((q.y - y) / FY) ** 2) * 1.4) + 1e-6; s += q.f * k; t += k; } return s / t; }; // what the coarse map alone suggests
  const unitless = (f: number) => (f - 0.45) * 4.2, tone = (x: number) => clamp(0.45 + x / 4.2, 0, 1); // to about zero mean and unit spread, and back
  const state = (fine: number, blur: number, eps: number, step: number) => { const a = step >= STEPS ? 1 : keep(1 - step / STEPS), guess = lerp(unitless(blur), unitless(fine), sqrt(a)); return sqrt(a) * guess + sqrt(1 - a) * eps; }; // the guess sharpens as the noise goes
  const tiles = range(NX * NY, (k) => { const x = lerp(AREA.x0, AREA.x1, ((k % NX) + 0.5) / NX), y = lerp(AREA.y0, AREA.y1, (floor(k / NX) + 0.5) / NY), f = mineral(x, y), b = rough(x, y), e = bell(k, 31), h = relief(x, y), d = 0.012, tilt = T(0, 0, 0, Math.atan((relief(x, y + d) - relief(x, y - d)) / (2 * d)) * 0.8, -Math.atan((relief(x + d, y) - relief(x - d, y)) / (2 * d)) * 0.8); return { x, y, h, m: mul(ground(x, y, h + 0.007), tilt), born: 0.455 + 0.04 * hash(k, 33), v: range(STEPS + 1, (s) => tone(state(f, b, e, s))) }; });
  const tile = w.solid(new THREE.BoxGeometry(1, 1, 1), tiles.length), cell = w.solid(new THREE.BoxGeometry(1, 1, 1), CARDS.length * CX * CY);
  const minis = CARDS.map((s) => range(CX * CY, (k) => { const x = lerp(AREA.x0, AREA.x1, ((k % CX) + 0.5) / CX), y = lerp(AREA.y0, AREA.y1, (floor(k / CX) + 0.5) / CY); return tone(state(mineral(x, y), rough(x, y), bell(k, 51), s)); }));
  const front = (x: number, z: number) => at(T(0, -0.615, -0.112, LEAN, 0, 0), x, 0, z); // the strip in front of the cut edge

  return (u) => {
    const v = fract(u); w.camera.near = 0.5; w.fog = [2.75, 3.75]; w.orbit([0, 0.085, 0.02], 2.4, -PI / 2 + 0.03 * sin(TAU * u), 0.68, 33);

    // --- the orbiter: three reading passes, then a slow one with its instrument at rest
    const p = min(3, floor(v / SCAN)), f = p < 3 ? v / SCAN - p : (v - 3 * SCAN) / (1 - 3 * SCAN), rows = PASSES[p] ?? [], mid = rows.length ? AREA.y0 + ((rows[0] + rows[rows.length - 1]) / 2 + 0.5) * FY : 0.55;
    const head = p < 3 ? AREA.x0 - 0.3 + f * (AREA.x1 - AREA.x0 + 0.6) : lerp(-1.45, 1.45, f), sweep = AREA.x0 + clamp((f * SCAN - 0.016) / (SCAN - 0.05)) * (AREA.x1 - AREA.x0), x = p < 3 ? sweep + (f - 0.5) * 1.8 * ease(0.34, 0.5, Math.abs(f - 0.5)) : head, high = p < 3 ? 0.44 : 0.5, bus = mul(ground(x, lerp(mid, 0.6, 0.55), high), T(0, 0, 0, 0, 0, 0, 1.15)); craft.add(bus, 1);
    const beam = p < 3 ? pulse(0.11, 0.76, 0.05, f) : 0, eye = at(bus, -0.02, 0.022, -0.088); bare.add(T(), 1);
    if (beam > 0.01) { // X-rays in from the Sun, fluorescence back up to the spectrometer
      const y0 = AREA.y0 + Math.min(...rows) * FY, y1 = AREA.y0 + (Math.max(...rows) + 1) * FY, x0 = max(AREA.x0, sweep - FX / 2), x1 = min(AREA.x1, sweep + FX / 2), on = (a: number, b: number) => spot(a, b, max(0.02, relief(a, b) + 0.012)), c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], rim = c.flatMap(([a, b], i) => { const [d, e] = c[(i + 1) % 4]; return range(8, (q) => on(lerp(a, d, q / 8), lerp(b, e, q / 8))); });
      w.lines.path(rim, 2.4, beam, true); for (const i of [0, 8, 16, 24]) w.lines.add(eye, rim[i], 1.2, 0.85 * beam, 0.45 * beam); for (const i of [4, 12, 20, 28]) w.lines.add(eye, rim[i], 0.8, 0.25 * beam, 0.1 * beam);
      range(7, (i) => { const g = on(lerp(x0, x1, hash(i, 61)), lerp(y0, y1, (i + 0.5) / 7)), far = g.map((q, k) => q + SUN[k] * 0.55) as V3, t = fract(v * 24 + i * 0.37), s = fract(v * 24 + i * 0.37 + 0.5); w.lines.add(far, g, 1, 0, 0.7 * beam); w.dots.add(...(far.map((q, k) => lerp(q, g[k], t)) as V3), 0.0055, beam * sin(PI * t)); w.dots.add(...(g.map((q, k) => lerp(q, eye[k], s)) as V3), 0.0065, beam * sin(PI * s)); });
    }

    // --- the coarse map: one block for each footprint; it lifts to guide the fine map, then goes
    const lift = ease(0.445, 0.5, v), gone = ease(0.79, 0.85, v); if (gone < 1) for (const q of coarse) {
      const s = ease(q.when, q.when + 0.01, v) * (1 - gone); if (s < 0.01) continue; const hot = 1 - ease(0.006, 0.05, v - q.when), h = lerp(max(0.012, q.top + 0.01), 0.235, lift), m = ground(q.x, q.y, h), size = s * lerp(0.95, 0.5, lift); w.box.add(mul(m, T(0, 0, 0, 0, 0, 0, FX * size, FY * size, 0.01)), 0.1 + 1.15 * q.f + 0.5 * hot);
      if (lift > 0.01) { const a = lift * (1 - gone), corner = (i: number, k: number, z: number) => spot(q.x + i * FX * 0.47 * s, q.y + k * FY * 0.47 * s, z); w.lines.path([corner(-1, -1, h), corner(1, -1, h), corner(1, 1, h), corner(-1, 1, h)], 0.8, 0.4 * a, true); w.lines.add(at(m, 0, 0, -0.005), spot(q.x, q.y, q.top + 0.015), 0.9, 0.55 * a, 0.15 * a); }
    }

    // --- diffusion: pure noise first, then ten steps, each held still
    const done = lerp(-0.76, 0.76, ease(0.815, 0.895, v)), t = clamp((v - NOISE) / (CLEAN - NOISE)) * STEPS, step = floor(t), part = step ? ease(0, 0.16, t - step) : 1; if (v > 0.45 && done < 0.759) {
      for (const q of tiles) { const s = ease(q.born, q.born + 0.02, v); if (s < 0.01 || q.x < done) continue; const now = lerp(q.v[max(0, step - 1)], q.v[step], part); tile.add(mul(q.m, T(0, 0, 0, 0, 0, 0, ((AREA.x1 - AREA.x0) / NX) * 0.86 * s, ((AREA.y1 - AREA.y0) / NY) * 0.86 * s, 0.004)), 0.05 + 1.2 * now); }
      const a = pulse(0.49, 0.78, 0.03, v); if (a > 0.01) for (const [b, c] of contours) w.lines.add(b, c, 1, 0.5 * a); // the relief, its second guide
    }

    // --- the result, laid over the ground by a line of light, and cleared for the next survey
    const off = lerp(-0.76, 0.76, ease(0.945, 0.998, v)); wipe.set(-1, 0, 0, done); clear.set(1, 0, 0, -off); if (done > -0.759 && off < 0.759) painted.add(T(), 1);
    for (const e of [done, off]) if (Math.abs(e) < 0.74) w.lines.path(range(60, (i) => { const y = lerp(AREA.y0, AREA.y1, i / 59), X = clamp(e, AREA.x0, AREA.x1); return spot(X, y, relief(X, y) + 0.012); }), 2.4, 1);
    const edge = [[AREA.x0, AREA.y0], [AREA.x1, AREA.y0], [AREA.x1, AREA.y1], [AREA.x0, AREA.y1]].flatMap(([a, b], i, all) => { const [c, d] = all[(i + 1) % 4]; return range(24, (q) => { const X = lerp(a, c, q / 24), Y = lerp(b, d, q / 24); return spot(X, Y, relief(X, Y) + 0.006); }); }); w.lines.path(edge, 1.2, 0.6, true);

    // --- in front, first: the spectrum under the beam, its five fitted peaks, and their areas as bars
    const show = ease(0.0, 0.02, v) * (1 - ease(0.44, 0.465, v)); if (show > 0.01) {
      const at01 = (X: number) => { const c = clamp((X - AREA.x0) / FX - 0.5, 0, COLS - 1.001), i = floor(c), g = (k: number) => rows.reduce((s, r) => s + coarse[r * COLS + k].f / rows.length, 0); return rows.length ? lerp(g(i), g(i + 1), c - i) : 0.4; }, m = at01(sweep), live = 0.05 + 0.95 * beam, X0 = -0.5, W = 0.66, H = 0.155 * show, kev = (e: number) => X0 + (W * (e - 0.9)) / 6.3, size = LINES.map(([, h, d]) => 0.8 * (h + d * (m - 0.3)) * live), width = (c: number) => 0.055 + 0.012 * c;
      const back = (e: number) => 0.03 + 0.12 * exp(-(e - 0.9) * 0.55) * live, peak = (i: number, e: number) => size[i] * exp(-0.5 * ((e - LINES[i][0]) / width(LINES[i][0])) ** 2), curve = range(130, (i) => 0.9 + 6.3 * (i / 129) ** 1.35);
      w.lines.path(curve.map((e) => front(kev(e), H * min(1, back(e) + size.reduce((s, _, i) => s + peak(i, e), 0)))), 2.4, show); w.lines.add(front(X0, 0), front(X0 + W, 0), 1.3, 0.8 * show); w.lines.add(front(X0, 0), front(X0, H), 1.3, 0.5 * show); range(7, (i) => w.lines.add(front(kev(i + 1), 0), front(kev(i + 1), -0.01), 1, 0.7 * show));
      LINES.forEach(([c], i) => { range(15, (q) => { const e = c + ((q - 7) / 7) * 2.6 * width(c); w.lines.add(front(kev(e), 0), front(kev(e), H * min(1, peak(i, e))), 1.2, 0.5 * show); }); const X = X0 + W + 0.085 + i * 0.058, tall = max(0.002, H * 0.95 * size[i]); w.box.add(mul(T(...front(X, tall / 2), LEAN), T(0, 0, 0, 0, 0, 0, 0.038, 0.02, tall)), 0.45 + 0.75 * live * show); w.lines.add(front(X - 0.024, 0), front(X + 0.024, 0), 1.2, 0.7 * show); });
    }

    // --- in front, then: the chain from noise to map
    const end = 1 - ease(0.95, 0.985, v); CARDS.forEach((s, c) => { const grow = ease(NOISE + (s / STEPS) * (CLEAN - NOISE) - 0.03, NOISE + (s / STEPS) * (CLEAN - NOISE) + 0.005, v) * end; if (grow < 0.01) return; const X = (c - 2.5) * 0.178, W = 0.15, H = 0.14, at2 = (k: number) => front(X + (((k % CX) + 0.5) / CX - 0.5) * W * grow, 0.07 + ((floor(k / CX) + 0.5) / CY - 0.5) * H * grow);
      minis[c].forEach((f2, k) => cell.add(mul(T(...at2(k), LEAN), T(0, 0, 0, 0, 0, 0, (W / CX) * 0.9 * grow, 0.004, (H / CY) * 0.9 * grow)), 0.05 + 1.2 * f2)); w.lines.path([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => front(X + a * W * 0.53 * grow, 0.07 + b * H * 0.54 * grow)), 1.3, 0.85 * grow, true); if (c) w.cone.add(mul(T(...front(X - 0.089, 0.07), LEAN), T(0, 0, 0, 0, PI / 2, 0, 0.007 * grow, 0.007 * grow, 0.014 * grow)), 1.5); });
  };
} } satisfies Scene3D;
