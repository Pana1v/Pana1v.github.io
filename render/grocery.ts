// The groceries for the vision loop. Fresh produce is a formula with an age from 0 (fresh) to 1 (spoiled): it wrinkles, sags, darkens and its spots spread.
import { join, lathe, tube } from './surface';
import { clamp, cos, crease, ease, exp, fract, hypot, max, min, PI, range, sin, T, TAU, THREE, type V3 } from './kit';

export interface Spot { a: number; b: number; ra: number; rb: number; k: number }
/** `life`: share of the time axis it lasts. `label`: r is the curve of the pack (0 is flat), out its distance from the middle. */
export interface Item { aged: (d: number) => THREE.BufferGeometry; now: number; size: V3; mid: V3; yaw: number; life: number; fresh: boolean; outline?: (s: Spot, n: number, grow: number) => V3[]; spots: Spot[]; label?: { r: number; w: number; h: number; z: number; out: number } }
type Surf = (a: number, b: number) => V3; // a goes round, b runs along, both 0..1

const wobble = (s: Spot, t: number) => 1 + 0.22 * sin(3 * t + s.k) + 0.1 * sin(5 * t + 2 * s.k);
const inside = (s: Spot, a: number, b: number, grow: number) => { const x = (fract(a - s.a + 0.5) - 0.5) / s.ra, y = (b - s.b) / s.rb; return hypot(x, y) < grow * wobble(s, Math.atan2(y, x)); };
function grid(f: Surf, na: number, nb: number, shade: (a: number, b: number) => number) {
  const pos: number[] = [], look: number[] = [];
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) for (const [x, y] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { pos.push(...f(x / na, y / nb)); look.push(shade(x / na, y / nb)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const c = crease(g, 1); c.setAttribute('look', new THREE.Float32BufferAttribute(look, 1)); return c;
}
/** glue parts together, each with its own paint (or the paint it already has) */
const build = (...parts: [THREE.BufferGeometry, number?][]) => { const g = join(...parts.map(([p]) => p)), look: number[] = []; for (const [p, tone] of parts) { const n = p.index ? p.index.count : p.attributes.position.count; for (let i = 0; i < n; i++) look.push(tone ?? p.attributes.look.getX(i)); } g.setAttribute('look', new THREE.Float32BufferAttribute(look, 1)); return g; };

const apple: Surf = (a, b) => { const p = a * TAU, t = b * PI, R = 0.043, r = R * sin(t) * (1 + 0.1 * sin(t) * cos(t)) * (1 + 0.05 * cos(5 * p) * b * b), z = R * 0.9 * cos(t) - 0.019 * exp(-((t / 0.42) ** 2)) + 0.01 * exp(-(((PI - t) / 0.4) ** 2)); return [r * cos(p), r * sin(p), z + 0.0345]; };
const tomato: Surf = (a, b) => { const p = a * TAU, t = b * PI, R = 0.041, r = R * sin(t) * (1 + 0.035 * cos(6 * p) * (0.4 + 0.6 * cos(t) ** 2)), z = R * 0.8 * cos(t) - 0.007 * exp(-((t / 0.5) ** 2)); return [r * cos(p), r * sin(p), z + 0.0325]; };
const banana: Surf = (a, b) => { const p = a * TAU, s = (b - 0.5) * 1.95, R = 0.088, end = min(ease(0, 0.1, b) * 0.72 + 0.28, ease(1, 0.86, b) * 0.84 + 0.16), r = 0.0185 * end * (b < 0.001 || b > 0.999 ? 0.02 : 1) * (1 + 0.05 * cos(5 * p)), k = R + r * cos(p); return [k * sin(s), k * cos(s) - R * 0.8, 0.0185 + r * sin(p) + 0.005 * s * s]; };
const loaf: Surf = (a, b) => { const p = a * TAU, e = (1 - (2 * b - 1) ** 8) ** 0.35, c = cos(p), s = sin(p), q = (c ** 4 + s ** 4) ** -0.25, puff = 1 + 0.16 * ease(0.1, 0.6, s * q); return [(b - 0.5) * 0.132, 0.037 * c * q * puff * (0.25 + 0.75 * e), 0.041 + (0.04 * s * q * (s > 0 ? 1 + 0.12 * (1 - c * c) : 1)) * (0.25 + 0.75 * e) + 0.0012 * max(0, s) * cos(b * TAU * 11)]; };

/** a formula made older */
const older = (f: Surf, d: number, mid: V3, tall: number, sag = 1): Surf => (a, b) => {
  const p = f(a, b), q = a * TAU, n = p.map((v, k) => v - mid[k]), l = hypot(...n) || 1, edge = sin(b * PI), w = d * 0.0034 * edge * (0.6 * sin(q * 9 + 3 * sin(b * 9)) + 0.5 * sin(b * 36 + 2.2 * sin(q * 3)) - 0.9 * max(0, sin(q * 2 + 1) * sin(b * 7)) ** 2), z = p[2] + (n[2] / l) * w, low = 1 - clamp(z / tall);
  return [(p[0] + (n[0] / l) * w) * (1 + 0.13 * d * sag * low), (p[1] + (n[1] / l) * w) * (1 + 0.13 * d * sag * low) - d * sag * 0.1 * z, z * (1 - 0.3 * d * sag)];
};
const fruit = (f: Surf, spots: Spot[], size: V3, mid: V3, yaw: number, life: number, now: number, shade: (a: number, b: number) => number, top?: (d: number) => [THREE.BufferGeometry, number][], sag = 1): Item => {
  const late = [...spots, ...spots.map((s, i) => ({ ...s, a: fract(s.a + 0.17 + 0.09 * i), b: clamp(s.b + (i % 2 ? -0.16 : 0.14), 0.15, 0.85), k: s.k + 7 }))], grow = (d: number, i: number) => (i < spots.length ? ease(0, 0.16, d) * (0.85 + 1.35 * d) : 1.5 * ease(0.3, 1, d));
  return { aged: (d) => { const skin = grid(older(f, d, mid, size[2], sag), 64, 44, (a, b) => (late.some((s, i) => grow(d, i) > 0.02 && inside(s, a, b, grow(d, i))) ? 0.12 : shade(a, b) * (1 - 0.6 * d))); return build([skin], ...(top?.(d) ?? [])); }, now, size, mid, yaw, life, fresh: true, spots, outline: (s, n, g) => range(n, (i) => { const t = (i / n) * TAU, r = g * (0.85 + 1.35 * now) * wobble(s, t); return older(f, now, mid, size[2], sag)(s.a + s.ra * r * cos(t), s.b + s.rb * r * sin(t)); }) };
};
const lettuce = (d: number) => { // ruffled leaves round a heart; they droop and brown with age
  const leaf = (k: number): [THREE.BufferGeometry] => { const outer = k > 5, n = outer ? 7 : 6, turn = (k / n) * TAU + (outer ? 0.4 : 0), open = (outer ? 0.95 : 0.5) + (outer ? 0.55 : 0.25) * d, L = outer ? 0.088 : 0.082; // open: how far it leans out
    return [grid((a, b) => { const s = (a - 0.5) * 2, w = 0.042 * sin(PI * min(1, 0.12 + b * 0.86)) ** 0.7, ruffle = (0.0032 + 0.0052 * b) * b * (Math.abs(s) ** 1.5 + 0.35 * b) * sin(s * 11 + k * 2 + b * 5), lean = open * (0.25 + 0.75 * b), r = 0.01 + L * b * sin(lean) * 0.9 + ruffle - 0.35 * w * s * s, z = 0.006 + L * b * cos(lean) * (1 - 0.22 * d) + ruffle * 0.8 - d * 0.018 * b * b, x = w * s * (1 - 0.25 * d * b); return [r * cos(turn) - x * sin(turn), r * sin(turn) + x * cos(turn), max(0.002, z)]; }, 22, 16, (a, b) => (Math.abs(a - 0.5) < 0.035 || Math.abs(Math.abs(a - 0.5) * 2 - fract(b * 5) * 0.9) < 0.06 ? 0.95 : 0.66) * (1 - 0.55 * d) * (1 - 0.75 * d * ease(0.55, 1, b)))]; };
  return build(...range(13, leaf), [lathe([[0, 0], [0.012, 0], [0.014, 0.01], [0.01, 0.02], [0, 0.022]], 16), 0.9 - 0.4 * d]);
};
const pack = (g: THREE.BufferGeometry, size: V3, mid: V3, yaw: number, life: number, label: Item['label']): Item => ({ aged: () => g, now: 0, size, mid, yaw, life, fresh: false, spots: [], label });

/** `side`: the direction that labels face, as an angle on the belt */
export const groceries = (side: number): Item[] => {
  const stem: [THREE.BufferGeometry, number] = [tube([[0, 0, 0.05], [0.001, 0, 0.064], [0.006, 0.001, 0.078]], 0.0019, 8, 8), 0.3], star = (d: number): [THREE.BufferGeometry, number][] => [...range(5, (i): [THREE.BufferGeometry, number] => [new THREE.ConeGeometry(0.0055, 0.026, 5).scale(1, 1, 0.3).rotateZ(-PI / 2).translate(0.014, 0, 0).applyMatrix4(T(0, 0, 0.0585 * (1 - 0.3 * d), 0, 0.28 - 0.5 * d, (i / 5) * TAU)), 0.35]), [tube([[0, 0, 0.056 * (1 - 0.3 * d)], [0.002, 0, 0.066 * (1 - 0.3 * d)], [0.005, 0, 0.072 * (1 - 0.3 * d)]], 0.0017, 6, 7), 0.3]];
  const can = lathe([[0, 0.003], [0.028, 0.003], [0.03, 0], [0.032, 0.002], [0.0345, 0.008], [0.0345, 0.04], [0.0345, 0.107], [0.032, 0.113], [0.0325, 0.117], [0.0305, 0.1175], [0.0295, 0.113], [0, 0.113]], 48);
  const bottle = lathe([[0, 0.004], [0.028, 0], [0.0325, 0.003], [0.034, 0.009], [0.034, 0.02], [0.0328, 0.024], [0.034, 0.028], [0.034, 0.108], [0.0328, 0.112], [0.034, 0.116], [0.031, 0.132], [0.021, 0.152], [0.0145, 0.164], [0.0135, 0.172], [0.016, 0.1725], [0.016, 0.176], [0.0135, 0.1765], [0.0135, 0.18], [0, 0.18]], 48);
  const cap = [lathe([[0, 0.197], [0.014, 0.197], [0.0152, 0.1955], [0.0152, 0.18], [0, 0.18]], 30), ...range(24, (i) => new THREE.BoxGeometry(0.0014, 0.0018, 0.0145).translate(0.0154, 0, 0.1875).rotateZ((i / 24) * TAU))];
  const W = 0.0375, D = 0.031, Z = 0.118, Q = 0.147, roof = new THREE.BufferGeometry(); roof.setAttribute('position', new THREE.Float32BufferAttribute([-W, -D, Z, W, -D, Z, W, 0, Q, -W, -D, Z, W, 0, Q, -W, 0, Q, W, D, Z, -W, D, Z, -W, 0, Q, W, D, Z, -W, 0, Q, W, 0, Q, W, -D, Z, W, D, Z, W - 0.012, 0, Q - 0.003, -W, D, Z, -W, -D, Z, 0.012 - W, 0, Q - 0.003], 3)); roof.computeVertexNormals();
  const carton = build([new THREE.BoxGeometry(2 * W, 2 * D, Z).translate(0, 0, Z / 2), 0.9], [roof, 0.65], [new THREE.BoxGeometry(2 * W, 0.003, 0.016).translate(0, 0, Q + 0.007), 0.9], [lathe([[0, 0.012], [0.0105, 0.012], [0.0115, 0.0105], [0.0115, 0], [0, 0]], 24).rotateX(0.75).translate(0, -0.0165, 0.1325), 0.4]);
  const bread = build([grid(loaf, 48, 66, (a, b) => (a > 0.06 && a < 0.44 ? 0.5 : 0.85) * (fract(b * 11) < 0.1 ? 0.55 : 1))], [lathe([[0, 0], [0.004, 0.004], [0.009, 0.02], [0.012, 0.026], [0.0105, 0.027], [0, 0.012]], 14).rotateY(PI / 2).translate(0.064, 0, 0.042), 0.7], [lathe([[0, 0.003], [0.0062, 0.003], [0.0062, 0.0075], [0, 0.0075]], 10).rotateY(PI / 2).translate(0.064, 0, 0.042), 0.2]);
  const flat = side + PI / 2;
  return [
    fruit(apple, [{ a: 0.83, b: 0.42, ra: 0.045, rb: 0.065, k: 1 }, { a: 0.95, b: 0.3, ra: 0.022, rb: 0.03, k: 4 }], [0.09, 0.09, 0.074], [0, 0, 0.037], 0, 0.62, 0.12, (a, b) => 0.86 - 0.2 * b + 0.06 * sin(a * TAU * 9 + b * 4) * sin(b * PI), () => [stem]),
    pack(carton, [0.078, 0.066, 0.163], [0, 0, 0.0805], flat, 0.3, { r: 0, w: 0.058, h: 0.084, z: 0.06, out: 0.031 }),
    fruit(banana, [{ a: 0.12, b: 0.4, ra: 0.1, rb: 0.045, k: 2 }, { a: 0.2, b: 0.63, ra: 0.07, rb: 0.025, k: 5 }, { a: 0.07, b: 0.74, ra: 0.06, rb: 0.016, k: 3 }], [0.162, 0.08, 0.048], [0, -0.006, 0.024], 2.7, 0.3, 0.2, (_a, b) => (b < 0.05 || b > 0.965 ? 0.3 : 0.95), undefined, 0.6),
    pack(build([can, 0.72], [new THREE.BoxGeometry(0.022, 0.011, 0.0018).translate(0.008, 0, 0.1145), 0.9]), [0.074, 0.074, 0.12], [0, 0, 0.059], 0, 1, { r: 0.0345, w: 0.078, h: 0.072, z: 0.057, out: 0.0345 }),
    { aged: lettuce, now: 0.08, size: [0.15, 0.15, 0.09], mid: [0, 0, 0.042], yaw: 0.3, life: 0.2, fresh: true, spots: [] },
    pack(bread, [0.15, 0.09, 0.09], [0.008, 0, 0.044], flat, 0.22, { r: 0, w: 0.074, h: 0.046, z: 0.038, out: 0.0385 }),
    fruit(tomato, [{ a: 0.8, b: 0.5, ra: 0.05, rb: 0.06, k: 3 }], [0.088, 0.088, 0.072], [0, 0, 0.033], 0.25, 0.42, 0.1, (_a, b) => 0.8 - 0.15 * b, star),
    pack(build([bottle, 0.7], ...cap.map((c): [THREE.BufferGeometry, number] => [c, 0.95])), [0.074, 0.074, 0.2], [0, 0, 0.0985], 0, 0.85, { r: 0.034, w: 0.08, h: 0.07, z: 0.068, out: 0.034 }),
  ];
};
