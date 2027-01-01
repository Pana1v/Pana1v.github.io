import { groceries, type Item } from '../grocery';
import { slice, spread, type Skin } from '../surface';
import { at, between, clamp, cos, ease, exp, floor, fract, hash, hypot, lerp, max, min, mul, PI, pulse, range, sin, T, TAU, THREE, type Scene3D, type Solid, type V3 } from '../kit';
// Grocery line. Each item is scanned in turn; produce shows how it will age, packs have their label read, and both turn into tokens
// for a small transformer, which writes one tidy card per item: what it is, and how long it will last.

const ITEMS = 8, GAP = 0.215, HALF = 0.125, BELT_END = 0.5, FLOOR = -0.44, GATE = -0.06, PACK = -PI / 3; // belt along x with its top at z = 0; the scanner stands at x = GATE
const ROW = { x: -0.305, step: 0.125, y: -0.315, z: -0.112 }, AXIS = { a: -0.35, b: 0.37, y: -0.39, z: -0.105 }; // the shelf in front: ageing copies, and the life bar along its edge

// labels: rows of words, as [start, end] across the panel; the first row is the title
const ROWS = 6, words = (item: number, row: number) => { const out: number[][] = [], stop = row === 0 ? 0.25 : row > 3 ? 0.0 : 0.44; let x = -0.42; for (let k = 0; x < stop - 0.06; k++) { const l = (row ? 0.07 : 0.22) + 0.15 * hash(item * 31 + row * 7 + k, 2); out.push([x, min(stop, x + l)]); x += l + 0.045; } return out; };
const rowY = (r: number) => 0.36 - r * 0.145, EXPIRY = [0.07, 0.45, -0.44, -0.13]; // where the date is printed

// transformer: tokens in a row, layers stacked upwards, three heads in each. Attention is real: softmax of query times key, looking back only.
const TOKENS = 12, LAYERS = 5, HEADS = 3, BRAIN = T(0.045, 0.42, 0.145, 0, 0, 0.2), LIFT = 0.067, WIDE = 0.031;
const spot = (t: number, l: number, out = 0): V3 => at(BRAIN, (t - (TOKENS - 1) / 2) * WIDE, -out, l * LIFT);
const attention = (item: number) => range(LAYERS, (l) => range(HEADS, (h) => range(TOKENS, (i) => { if (!i) return []; const v = (k: number, side: number) => range(4, (c) => hash(item * 97 + l * 31 + h * 11 + k * 5 + c, side) * 2 - 1), q = v(i, 1), score = range(i, (j) => exp(2.4 * v(j, 2).reduce((a, x, c) => a + x * q[c], 0))), sum = score.reduce((a, b) => a + b); return score.map((s, j) => ({ j, w: s / sum })).sort((a, b) => b.w - a.w).slice(0, 2); })));

// the rack of finished cards
const RACK = { x: -0.715, y: 0.43, z: 0.2, dx: 0.112, dz: 0.125 }, slot = (i: number) => T(RACK.x + (i % 4) * RACK.dx, RACK.y, RACK.z + 0.052 + (1 - floor(i / 4)) * RACK.dz, 0.16, 0, 0.1);

export default { seconds: 16, limits: { solids: 1000, lines: 9000, dots: 7000 }, async build(w) {
  const list: Item[] = groceries(PACK), shape = list.map((i) => i.aged(i.now)), solid = shape.map((g) => w.solid(g, 4)), aged = list.map((it) => (it.fresh ? range(6, (k) => w.solid(it.aged(k / 5), 1)) : []));
  const skins: Skin[][] = list.map((it, i) => (it.fresh ? spread(shape[i], it.outline ? 1300 : 2200) : [])), heads = list.map((_, i) => attention(i)), ring = w.solid(new THREE.TorusGeometry(0.05, 0.0075, 12, 48), 1);
  const bar = (s: Solid, a: V3, b: V3, r: number, tone: number, r2 = r) => s.add(between(a, b, r, r2), tone), block = (a: V3, size: V3, tone: number) => w.box.add(T(...a, 0, 0, 0, ...size), tone);

  return (u) => {
    const v = fract(u), step = v * ITEMS, k0 = floor(step), run = k0 + ease(0, 0.34, step - k0); // the belt moves one place, then waits
    w.camera.near = 0.45; w.fog = [1.95, 2.95]; w.orbit([-0.045, 0.03, 0.08], 1.88, -1.12 + 0.022 * sin(TAU * u), 0.37 + 0.006 * cos(TAU * u), 33); const eye = w.camera.position; w.grid(1.6, 0.16, 0.08, 0, 0, FLOOR);

    // --- conveyor: belt, then open rollers
    block([(BELT_END - 1.5) / 2, 0, -0.003], [BELT_END + 1.5, HALF * 2, 0.006], 0.12); block([(BELT_END - 1.5) / 2, 0, -0.057], [BELT_END + 1.5, HALF * 2, 0.005], 0.1); w.cyl.add(T(BELT_END, 0, -0.03, PI / 2, 0, 0, 0.0295, 0.0295, HALF * 2), 0.12);
    const rib = GAP / 3; range(27, (i) => { const x = BELT_END - 0.014 - (i + 1 - fract(run * 3)) * rib, a = 0.28 * ease(BELT_END - 0.014, BELT_END - 0.06, x); w.lines.add([x, -HALF, 0.0006], [x + 0.014, 0, 0.0006], 1, a); w.lines.add([x + 0.014, 0, 0.0006], [x, HALF, 0.0006], 1, a); });
    const turn = Math.round(GAP / 0.0165 / (TAU / 8)) * (TAU / 8) * run; range(16, (i) => { const x = BELT_END + 0.05 + i * 0.042; w.cyl.add(T(x, 0, -0.0165, PI / 2, 0, 0, 0.0165, 0.0165, HALF * 2), 0.5); for (const s of [-1, 1]) w.cyl.add(T(x, s * (HALF - 0.006), -0.0165, PI / 2, 0, 0, 0.0172, 0.0172, 0.008), 0.2); { const b = -turn - i; w.lines.add([x + 0.0168 * cos(b), -HALF + 0.02, -0.0165 + 0.0168 * sin(b)], [x + 0.0168 * cos(b), HALF - 0.02, -0.0165 + 0.0168 * sin(b)], 0.8, 0.3 * ease(-0.3, 0.2, sin(b))); } });
    for (const s of [-1, 1]) {
      block([0, s * (HALF + 0.013), -0.034], [2.9, 0.006, 0.066], 0.45); for (const z of [0.0005, -0.0685]) block([0, s * (HALF + 0.02), z], [2.9, 0.02, 0.004], 0.55); // channel with two lips
      range(28, (i) => { const x = -1.25 + i * 0.088; w.cyl.add(T(x, s * (HALF + 0.018), -0.03, PI / 2, 0, 0, 0.0085, 0.0085, 0.005), 0.25); w.cyl.add(T(x, s * (HALF + 0.022), -0.03, PI / 2, 0, 0, 0.0045, 0.0045, 0.006), 0.8); w.cyl.add(T(x + 0.044, s * (HALF + 0.017), -0.055, PI / 2, 0, 0, 0.003, 0.003, 0.004), 0.7); });
      for (const [a, b] of [[-1.4, GATE - 0.1], [GATE + 0.1, 1.2]]) { bar(w.cyl, [a, s * (HALF + 0.004), 0.03], [b, s * (HALF + 0.004), 0.03], 0.0038, 0.7); for (const x of [a, b]) w.ball.add(T(x, s * (HALF + 0.004), 0.03, 0, 0, 0, 0.005), 0.7); } // guide rail
      for (const x of [-0.95, -0.56, -0.22, 0.12, 0.46, 0.8]) { block([x, s * (HALF + 0.026), 0.012], [0.014, 0.005, 0.05], 0.4); bar(w.cyl, [x, s * (HALF + 0.034), 0.03], [x, s * HALF, 0.03], 0.0045, 0.35); w.cyl.add(T(x, s * (HALF + 0.036), 0.03, PI / 2, 0, 0, 0.008, 0.008, 0.008), 0.2); }
      for (const x of [-0.72, -0.12, 0.44]) { block([x, s * (HALF - 0.004), (FLOOR - 0.07) / 2], [0.032, 0.032, -FLOOR - 0.07], 0.35); w.cyl.add(T(x, s * (HALF - 0.004), FLOOR + 0.004, 0, 0, 0, 0.028, 0.028, 0.008), 0.25); }
      block([-0.14, s * (HALF - 0.004), -0.3], [1.16, 0.02, 0.024], 0.28);
    }
    block([0.33, -0.045, -0.118], [0.1, 0.11, 0.09], 0.4); bar(w.cyl, [0.27, -0.045, -0.12], [0.12, -0.045, -0.12], 0.04, 0.5); range(9, (i) => bar(w.cyl, [0.26 - i * 0.015, -0.045, -0.12], [0.256 - i * 0.015, -0.045, -0.12], 0.046, 0.4)); // gear motor with fins
    w.cyl.add(T(0.33, -0.103, -0.118, PI / 2, 0, 0, 0.02, 0.02, 0.008), 0.65); w.box.add(mul(T(0.33, -0.108, -0.118, 0, (-run * TAU) / 2), T(0.01, 0, 0, 0, 0, 0, 0.014, 0.003, 0.004)), 0.05);

    // --- scanner gantry; its carriage slides along while it scans
    const f = step - k0, TOP = 0.318, beam = GATE + 0.085 - 0.17 * ease(0.38, 0.56, f) + 0.17 * ease(0.8, 1, f), scanning = pulse(0.38, 0.56, 0.03, f);
    for (const s of [-1, 1]) {
      const y = s * 0.18; for (const k of [-1, 1]) { const x = GATE + k * 0.1; block([x, y, (TOP - 0.07) / 2], [0.022, 0.022, TOP + 0.07], 0.45); block([x, y - 0.0113, (TOP - 0.07) / 2], [0.006, 0.001, TOP + 0.06], 0.03); block([x, s * 0.157, -0.03], [0.045, 0.014, 0.045], 0.35); w.cyl.add(T(x, s * 0.157, -0.005, 0, 0, 0, 0.005, 0.005, 0.008), 0.8); }
      block([GATE, y, TOP], [0.25, 0.022, 0.022], 0.5); block([GATE, y - 0.0113, TOP], [0.24, 0.001, 0.006], 0.03); for (const k of [-1, 1]) block([GATE + k * 0.126, y, TOP], [0.003, 0.024, 0.024], 0.15); // rails
      block([beam, y, TOP + 0.016], [0.05, 0.032, 0.012], 0.3);
    }
    block([beam, 0, TOP + 0.03], [0.028, 0.39, 0.018], 0.5); block([beam + 0.0143, 0, TOP + 0.03], [0.001, 0.38, 0.005], 0.03);
    const CAM = TOP - 0.015; block([beam, 0, CAM], [0.046, 0.044, 0.05], 0.62); range(5, (i) => block([beam, 0, CAM + 0.018 - i * 0.008], [0.0485, 0.0465, 0.0028], 0.3)); w.cyl.add(T(beam, 0, CAM - 0.033, 0, 0, 0, 0.018, 0.018, 0.018), 0.25); w.cyl.add(T(beam, 0, CAM - 0.045, 0, 0, 0, 0.021, 0.021, 0.008), 0.5); w.cyl.add(T(beam, 0, CAM - 0.051, 0, 0, 0, 0.0165, 0.0165, 0.005), 0.85); w.ball.add(T(beam, 0, CAM - 0.053, 0, 0, 0, 0.013, 0.013, 0.005), 0.05); // camera body, fins, lens
    ring.add(T(beam, 0, CAM - 0.055), 0.5); range(24, (i) => { const a = (i / 24) * TAU; w.ball.add(T(beam + 0.05 * cos(a), 0.05 * sin(a), CAM - 0.0635, 0, 0, 0, 0.0033), 1.1 + 0.8 * scanning); }); for (const a of [0.8, 2.9, 5]) bar(w.cyl, [beam + 0.018 * cos(a), 0.018 * sin(a), CAM - 0.025], [beam + 0.048 * cos(a), 0.048 * sin(a), CAM - 0.05], 0.0022, 0.7);
    const SRC: V3 = [beam, -0.085, CAM - 0.012]; block([beam, -0.085, CAM + 0.008], [0.024, 0.028, 0.036], 0.35);

    // --- the shelf in front
    block([0.01, ROW.y, ROW.z - 0.006], [0.76, 0.13, 0.012], 0.13); block([0.01, ROW.y - 0.067, ROW.z - 0.006], [0.76, 0.004, 0.02], 0.4); for (const x of [-0.28, 0.3]) { bar(w.cyl, [x, -0.14, -0.06], [x, ROW.y + 0.03, ROW.z - 0.014], 0.005, 0.4); w.cyl.add(T(x, ROW.y - 0.07, ROW.z - 0.006, PI / 2, 0, 0, 0.005, 0.005, 0.005), 0.8); }

    let cut: [V3, V3][] = [];
    list.forEach((it, i) => {
      const age = fract(v - i / ITEMS) * ITEMS, place = (((run - i - 1) % ITEMS) + ITEMS + 4) % ITEMS - 4, x = GATE + place * GAP, m = T(x, 0, 0, 0, 0, it.yaw), focus = ease(0.1, 0.34, age) * (1 - ease(1, 1.3, age)); // age: places moved since this item set off for the scanner
      solid[i].add(m, 0.5 + 0.45 * focus); if (Math.abs(x - beam) < 0.1 && scanning > 0) cut = cut.concat(slice(shape[i], [cos(it.yaw), -sin(it.yaw), 0], beam - x).map(([a, b]) => [at(m, ...a), at(m, ...b)]));

      // detection: loose guesses pull together into one tight 3D box
      const lock = ease(0.08, 0.38, age), seen = pulse(0.06, 1.1, 0.1, age), done = ease(0.9, 1, lock); if (seen > 0) for (let k = 0; k < 4; k++) {
        const a = seen * (k ? 0.45 * (1 - done) : 0.5 + 0.5 * done), loose = (1 - lock) * (1 + 0.35 * k); if (a < 0.02) continue;
        const c = mul(m, T(it.mid[0] + loose * 0.05 * (hash(i, k) - 0.5), it.mid[1] + loose * 0.06 * (hash(i, k + 9) - 0.5), it.mid[2] + loose * 0.03 * hash(i, k + 5), 0, 0, loose * 0.9 * (hash(i, k + 20) - 0.5))), e = it.size.map((s, j) => (s / 2) * (1.06 + loose * (0.45 + 0.3 * hash(i, k + 30 + j)))), g = (n: number) => at(c, n & 1 ? e[0] : -e[0], n & 2 ? e[1] : -e[1], n & 4 ? e[2] : -e[2]), l = lerp(0.5, 0.24, done), width = k ? 0.9 : 1.2 + 0.9 * done;
        for (let q = 0; q < 8; q++) for (const b of [1, 2, 4]) if (!(q & b)) { const p = g(q), r = g(q | b), h = (t: number) => p.map((s, j) => lerp(s, r[j], t)) as V3; w.lines.add(p, h(l), width, a); w.lines.add(h(1 - l), r, width, a); }
      }

      // produce: the mask spreads behind the light, then blemishes are outlined
      const fade = 1 - ease(1, 1.3, age); if (it.fresh && age > 0.36 && fade > 0) {
        const co = cos(it.yaw), si = sin(it.yaw), edge = age < 0.6 ? beam : -9; for (const { p, n } of skins[i]) { const q = at(m, p[0] + n[0] * 0.0012, p[1] + n[1] * 0.0012, p[2] + n[2] * 0.0012); if (q[0] < edge) continue; const to = [eye.x - q[0], eye.y - q[1], eye.z - q[2]], face = ((n[0] * co - n[1] * si) * to[0] + (n[0] * si + n[1] * co) * to[1] + n[2] * to[2]) / hypot(...to); if (face < 0) continue; const front = exp((edge - q[0]) * 45); w.dots.add(...q, 0.0012 + 0.0011 * front, ease(0, 0.25, face) * fade * min(1, 0.5 + front)); }
        it.spots.forEach((s, k) => { const t = ease(0.5 + k * 0.03, 0.6 + k * 0.03, age); if (t <= 0) return; const mid = at(m, ...it.mid); for (const [g, width, a] of [[1.15, 2, 1], [1.5, 0.9, 0.5]]) w.lines.path(it.outline!(s, 36, g + 0.9 * (1 - t)).map((c) => { const o = at(m, ...c), d = o.map((q, j) => q - mid[j]), l = hypot(...d); return o.map((q, j) => q + (d[j] / l) * 0.0018) as V3; }), width, t * fade * a, true); });
      }

      // produce: six copies fly to the shelf, each one older
      const left = ease(1, 1.26, age), centre: V3 = [0.005, ROW.y + 0.01, ROW.z + 0.125]; if (it.fresh && age > 0.5 && left < 1) range(6, (k) => {
        const t = ease(0.5 + k * 0.03, 0.66 + k * 0.03, age), s = lerp(0.35, i === 4 ? 0.82 : i === 2 ? 0.74 : 1.12, t) * (1 - ease(k * 0.1, 0.5 + k * 0.1, left)); if (t <= 0 || s < 0.02) return; const gx = ROW.x + k * ROW.step, old = k / 5 > it.life;
        aged[i][k].add(T(lerp(x, gx, t), lerp(-0.03, ROW.y, t), lerp(0.06, ROW.z, t) + 0.13 * sin(PI * t), 0, 0, i === 2 ? 2.35 : it.yaw, s), 0.9); if (t > 0.95) w.lines.path(range(28, (q) => [gx + 0.056 * cos((q / 28) * TAU), ROW.y + 0.056 * sin((q / 28) * TAU), ROW.z + 0.001]), 1, (old ? 0.25 : 0.8) * (1 - left), true); });

      // packs: the label lifts off, flattens in front, and is read row by row
      let source = (q: number): V3 => [ROW.x + (q % 6) * ROW.step, ROW.y, ROW.z + 0.06]; if (it.label && age > 0.36 && left < 1) {
        const L = it.label, off = ease(0.42, 0.62, age), flat = ease(0.46, 0.62, age), big = 0.222 / max(L.h, L.w * 0.72), size = lerp(1, big, off) * (1 - left), nx = cos(PACK), ny = sin(PACK), tilt = 0.24;
        const side = new THREE.Vector3(-ny, nx, 0), a = new THREE.Matrix4().makeBasis(side, new THREE.Vector3(0, 0, 1), new THREE.Vector3(nx, ny, 0)), b = new THREE.Matrix4().makeBasis(side, new THREE.Vector3(-nx * sin(tilt), -ny * sin(tilt), cos(tilt)), new THREE.Vector3(nx * cos(tilt), ny * cos(tilt), sin(tilt)));
        const from: V3 = [x + nx * (L.out + 0.0006), ny * (L.out + 0.0006), L.z], arc = 0.05 * sin(PI * off), frame = new THREE.Matrix4().compose(new THREE.Vector3(lerp(from[0], centre[0], off) + nx * arc, lerp(from[1], centre[1], off) + ny * arc, lerp(from[2], centre[2], off) + 0.05 * sin(PI * off)), new THREE.Quaternion().setFromRotationMatrix(a).slerp(new THREE.Quaternion().setFromRotationMatrix(b), off), new THREE.Vector3(size, size, size)), bend = L.r ? (1 - flat) / L.r : 0;
        if (size > 0.02) {
          const curl = (q: number) => (bend < 1e-3 ? [q, 0] : [sin(bend * q) / bend, (cos(bend * q) - 1) / bend]), put = (s: number, t: number, up = 0.0005): V3 => { const q = s * L.w, c = curl(q); return at(frame, c[0] + up * sin(bend * q), t * L.h, c[1] + up * cos(bend * q)); }, n = L.r ? 14 : 1; source = (q) => put(-0.4 + 0.16 * (q % 6), rowY(q % 6));
          range(n, (k) => { const q = ((k + 0.5) / n - 0.5) * L.w, c = curl(q); w.box.add(mul(frame, T(c[0], 0, c[1], 0, bend * q, 0, (L.w / n) * 1.04, L.h, 0.0008)), 0.1); });
          const bits = L.r ? 4 : 1, stroke = (p: number, q: number, t: number, width: number, alpha: number) => w.lines.path(range(bits + 1, (k) => put(lerp(p, q, k / bits), t)), width, alpha), box = (p: number, q: number, lo: number, hi: number, width: number, alpha: number) => { stroke(p, q, lo, width, alpha); stroke(p, q, hi, width, alpha); w.lines.add(put(p, lo), put(p, hi), width, alpha); w.lines.add(put(q, lo), put(q, hi), width, alpha); };
          box(-0.5, 0.5, -0.5, 0.5, 1.4, 0.9 * (1 - left)); const read = clamp((age - 0.6) / 0.28) * (ROWS + 1);
          range(ROWS, (r) => {
            const y = rowY(r), t = clamp(read - r), row = words(i, r), cursor = lerp(-0.45, 0.46, t), thick = ((r ? 1.9 : 3.8) * size * L.h) / 0.084; for (const [p, q] of row) { stroke(p, q, y, thick, 0.32); if (cursor > p) stroke(p, min(q, cursor), y, thick, 1); }
            if (t > 0 && t < 1) { box(-0.46, row[row.length - 1][1] + 0.035, y - 0.06, y + 0.06, 1.4, 1); w.lines.add(put(cursor, y - 0.09, 0.002), put(cursor, y + 0.09, 0.002), 2.6, 1); }
          });
          const [p, q, lo, hi] = EXPIRY, hot = ease(ROWS, ROWS + 0.8, read), grow = 0.12 * (1 - hot); stroke(p + 0.05, q - 0.05, lerp(lo, hi, 0.66), 3.4 * size / 2.6, 0.32 + 0.68 * hot); stroke(p + 0.05, q - 0.14, lerp(lo, hi, 0.3), 3.4 * size / 2.6, 0.32 + 0.68 * hot); box(p, q, lo, hi, 1, 0.4); if (hot > 0) box(p - 0.02 - grow, q + 0.02 + grow, lo - 0.02 - grow, hi + 0.02 + grow, 3, hot * (1 - left)); // the expiry date
          if (hot > 0) { const end: V3 = [lerp(AXIS.a, AXIS.b, it.life), AXIS.y, AXIS.z + 0.012]; w.lines.add(put((p + q) / 2, lo - 0.02), end, 1.2, hot * (1 - left) * 0.8); }
          if (off > 0.02) for (const [s, t] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) { const c = s * L.w, g = L.r ? [sin(c / L.r) * L.r, (cos(c / L.r) - 1) * L.r] : [c, 0]; w.lines.add([from[0] - ny * g[0] + nx * g[1], from[1] + nx * g[0] + ny * g[1], L.z + t * L.h], put(s, t), 0.8, 0.35 * (1 - left)); } // where it came from
        }
      }

      // the life bar: a marker slides to the day it will spoil
      const grown = ease(0.7, 0.92, age), still = 1 - ease(1, 1.26, age); if (grown > 0 && still > 0) {
        const end = lerp(AXIS.a, AXIS.b, it.life * grown), long = (end - AXIS.a) * still; block([AXIS.a + long / 2, AXIS.y, AXIS.z], [max(0.001, long), 0.012, 0.014], 1.35); const X = AXIS.a + long; bar(w.box, [X, AXIS.y, AXIS.z - 0.014], [X, AXIS.y, AXIS.z + 0.03 * still], 0.004, 1.7); w.cone.add(T(X, AXIS.y, AXIS.z + 0.036 * still, PI, 0, 0, 0.011 * still, 0.011 * still, 0.018 * still), 1.7);
      }

      // tokens: six from what the camera saw, six from the copies or the label; then the transformer's pass
      const pass = (age - 1.0) / 0.36, here = pulse(0.9, 1.34, 0.06, age); range(TOKENS, (q) => {
        const t = ease(0.6 + q * 0.018, 0.84 + q * 0.018, age), out = 1 - ease(1.34, 1.42, age); if (t <= 0 || out <= 0) return; const a: V3 = q < 6 ? at(m, it.mid[0] + 0.03 * cos(q), it.mid[1] + 0.03 * sin(q), it.mid[2] + 0.02 * sin(q * 2)) : source(q), b = spot(q, 0, 0.004), c: V3 = [0.3, -0.06, q < 6 ? 0.24 : 0.12], s = ease(0, 0.12, t) * out;
        const p = [0, 1, 2].map((k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k]) as V3; w.box.add(T(...p, 0, 0, 0.2 + 2 * (1 - t) * (q % 2 ? 1 : -1), (q < 6 ? 0.015 : 0.023) * s, 0.015 * s, (q < 6 ? 0.015 : 0.008) * s), 1.25);
      });
      if (pass > -0.1 && pass < 1.3) range(LAYERS, (l) => range(HEADS, (h) => {
        const on = pulse((l + h / HEADS) / LAYERS, (l + (h + 1) / HEADS) / LAYERS, 0.1, pass); if (on < 0.02) return; heads[i][l][h].forEach((list2, q) => list2.forEach(({ j, w: weight }) => { const r = 0.012 + 0.0042 * (q - j), A = spot(q, l), B = spot(j, l); w.lines.path(range(9, (e) => { const t = e / 8; return [lerp(A[0], B[0], t), lerp(A[1], B[1], t) - 0.012 - 1.1 * r * sin(PI * t), lerp(A[2], B[2], t) + (r + 0.008 * h) * sin(PI * t) + 0.007]; }), 0.8 + 2 * weight, on * min(1, 0.25 + weight)); }));
      }));
      range(LAYERS, (l) => { const on = here * pulse(l / LAYERS, (l + 1) / LAYERS, 0.12, pass); if (on > 0.02) range(TOKENS, (q) => w.box.add(T(...spot(q, l, 0.0005), 0, 0, 0.2, 0.0165, 0.0165, 0.0125), 0.5 + 0.9 * on * (0.5 + 0.5 * hash(i * 7 + l, q)))); });

      // the card: written at the top of the stack, then filed in its place on the rack until this item comes round again
      const born = ease(1.28, 1.4, age), fly = ease(1.46, 1.74, age), stays = age < 1.1 ? 1 : 1 - ease(1.1, 1.24, age), fresh = age >= 1.26; if (fresh ? born > 0.01 : stays > 0.01) {
        const home = slot(i), t = fresh ? fly : 1, s = (fresh ? lerp(1.35, 1, fly) * born : stays), top = at(BRAIN, -0.02, -0.03, LAYERS * LIFT + 0.045), c = at(home), p = [0, 1, 2].map((k) => lerp(top[k], c[k], t) + (k === 2 ? 0.04 : k === 1 ? -0.05 : 0) * sin(PI * t)) as V3, M = T(...p, 0.16, 0, lerp(0.2, 0.1, t), s), fill = (k: number) => (fresh ? ease(1.3 + k * 0.03, 1.38 + k * 0.03, age) : 1), glow = fresh ? 1 - ease(1.74, 2.1, age) : 0, wide = 0.094, tall = 0.09;
        w.box.add(mul(M, T(0, 0, 0, 0, 0, 0, wide, 0.003, tall)), 0.14); w.lines.path([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(M, (a * wide) / 2, -0.0018, (b * tall) / 2)), 1 + glow, 0.55 + 0.45 * glow, true);
        const mini = 0.036 / max(...it.size); solid[i].add(mul(M, T(-0.024, -0.008, 0.008, 0, 0, it.yaw, mini)), 0.6 + 0.35 * glow); range(3, (k) => { const l = [0.036, 0.026, 0.031][(k + i) % 3] * fill(k); if (l > 0.001) w.box.add(mul(M, T(0.006 + l / 2, -0.0022, 0.03 - k * 0.0135, 0, 0, 0, l, 0.0015, k ? 0.004 : 0.0065)), 0.6 + 0.6 * glow); });
        w.box.add(mul(M, T(0, -0.0022, -0.031, 0, 0, 0, 0.08, 0.0015, 0.009)), 0.05); const l = 0.08 * it.life * fill(4); if (l > 0.001) w.box.add(mul(M, T(-0.04 + l / 2, -0.0032, -0.031, 0, 0, 0, l, 0.0015, 0.009)), 0.8 + 0.6 * glow);
      }
    });

    // --- life axis with its days
    block([(AXIS.a + AXIS.b) / 2, AXIS.y, AXIS.z - 0.004], [AXIS.b - AXIS.a, 0.014, 0.006], 0.2); range(25, (k) => { const x = lerp(AXIS.a, AXIS.b, k / 24); w.lines.add([x, AXIS.y - 0.008, AXIS.z - 0.008], [x, AXIS.y - 0.008, AXIS.z - (k % 4 ? 0.018 : 0.028)], 1, k % 4 ? 0.4 : 0.85); });

    // --- the light sheet stops on whatever is under it
    if (scanning > 0.01) {
      const rays = range(61, (k) => { const d = [lerp(-HALF, HALF, k / 60) - SRC[1], -SRC[2]]; let t = 1; for (const [a, b] of cut) { const e = [b[1] - a[1], b[2] - a[2]], g = d[0] * e[1] - d[1] * e[0]; if (Math.abs(g) < 1e-9) continue; const o = [a[1] - SRC[1], a[2] - SRC[2]], s = (o[0] * e[1] - o[1] * e[0]) / g, r = (o[0] * d[1] - o[1] * d[0]) / g; if (s > 0 && s < t && r >= 0 && r <= 1) t = s; } return [beam, SRC[1] + d[0] * t, SRC[2] + d[1] * t] as V3; });
      rays.forEach((p, k) => { w.lines.add(SRC, p, 1, 0.1 * scanning, 0.26 * scanning); if (k) { const q = rays[k - 1]; w.lines.add(q, p, 2.4, scanning * (1 - 0.85 * ease(0.015, 0.035, hypot(p[1] - q[1], p[2] - q[2])))); } }); for (const [a, b] of cut) w.lines.add(a, b, 1.3, 0.6 * scanning);
    }

    // --- transformer: always there, lit by the pass above
    range(LAYERS, (l) => { w.box.add(mul(BRAIN, T(0, 0.002, l * LIFT - 0.0085, 0, 0, 0, TOKENS * WIDE + 0.02, 0.05, 0.004)), 0.16); w.lines.path([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(BRAIN, a * (TOKENS * WIDE * 0.5 + 0.01), 0.002 + b * 0.025, l * LIFT - 0.006)), 0.9, 0.5, true); range(TOKENS, (q) => w.box.add(T(...spot(q, l), 0, 0, 0.2, 0.015, 0.015, 0.011), 0.3)); });
    range(TOKENS, (q) => w.lines.add(spot(q, 0), spot(q, LAYERS - 0.55), 0.8, 0.3)); for (const a of [-1, 1]) { const q = (z: number) => at(BRAIN, a * (TOKENS * WIDE * 0.5 + 0.014), 0.02, z); bar(w.cyl, q(-0.16), q(LAYERS * LIFT - 0.05), 0.0045, 0.45); }

    // --- rack
    const X0 = RACK.x - RACK.dx / 2, X1 = X0 + 4 * RACK.dx; for (const r of [0, 1]) { const z = RACK.z + r * RACK.dz; block([(X0 + X1) / 2, RACK.y + 0.004, z], [X1 - X0, 0.06, 0.006], 0.32); block([(X0 + X1) / 2, RACK.y - 0.026, z + 0.006], [X1 - X0, 0.004, 0.01], 0.5); }
    for (const x of [X0, X1]) for (const y of [-0.02, 0.03]) { block([x, RACK.y + y, RACK.z + 0.06], [0.01, 0.01, 0.4], 0.4); w.cyl.add(T(x, RACK.y + y - 0.006, RACK.z + RACK.dz, PI / 2, 0, 0, 0.003, 0.003, 0.002), 0.9); } range(5, (k) => block([X0 + k * RACK.dx, RACK.y + 0.025, RACK.z + RACK.dz], [0.004, 0.004, 2 * RACK.dz], 0.25));
  };
} } satisfies Scene3D;
