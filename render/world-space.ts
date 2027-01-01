// The space part of the opening scene: a real-looking Moon, an orbiter mapping its elements the way Chandrayaan-2's CLASS does, and two more satellites.
// Everything is relative to m: Moon of radius 1 at the origin, near side towards -y, north up. The sunlight is painted on, so place m with moves and scale, not turns.
import { join, lathe } from './surface';
import { at, between, clamp, cos, ease, exp, floor, fract, hash, hypot, lerp, max, min, mul, PI, pulse, range, sin, sqrt, T, TAU, THREE, type V3, type World } from './kit';

const D = PI / 180, KM = 1 / 1737.4, place = (lat: number, lon: number, r = 1): V3 => [r * cos(lat * D) * sin(lon * D), -r * cos(lat * D) * cos(lon * D), r * sin(lat * D)];
const unit = (v: number[]) => { const l = hypot(...v); return v.map((x) => x / l) as V3; }, dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const SUN = unit([-0.64, -0.62, 0.38]);

// ---- the Moon. Positions are approximate, from memory. ----
const MARIA = [ // degrees: latitude, longitude, half height, half width
  [33, -16, 18, 19], [28, 17.5, 10.5, 11.5], [8.5, 31, 11, 14], [17, 59, 6.8, 9], [-7, 51, 13, 9], [-15, 35, 5.5, 5.5], [-24, -38.6, 6.5, 6.5], [-21, -16, 9, 11], [-10, -23, 7, 7], // Imbrium, Serenitatis, Tranquillitatis, Crisium, Fecunditatis, Nectaris, Humorum, Nubium, Cognitum
  [20, -55, 21, 13], [1, -46, 13, 15], [42, -52, 11, 14], [57, -32, 4.5, 11], [59, -8, 4, 13], [57, 14, 3.6, 12], [54, 33, 3.5, 7], [13, 4, 4, 4.5], [7, -31, 7, 8], [2, 1.7, 3, 4.5], [57, 81, 4.5, 6], [-1, 87, 6, 5], [13, 86, 6, 5], [-19, -93, 5, 5], [27, 148, 4.5, 5], // Procellarum, Frigoris, Vaporum, Insularum, Medii, the eastern limb, Orientale, Moscoviense
];
const CRATERS = [ // latitude, longitude, width in km, 1 for a dark floor
  [-43.3, -11.4, 85], [9.6, -20.1, 93], [8.1, -38, 31], [23.7, -47.5, 40], [51.6, -9.4, 101, 1], [-58.4, -14.4, 231], [-9.2, -1.8, 154], [-13.4, -2.8, 119], [-18.2, -1.9, 97], [-11.4, 26.4, 110], [-13.2, 24, 98], [-18, 23.6, 104], [-8.9, 60.9, 132], [-25.3, 60.4, 177], [-5.2, -68.6, 172, 1],
  [-17.5, -39.9, 110], [14.5, -11.3, 59], [29.7, -4, 83], [50.2, 17.4, 87], [44.3, 16.3, 67], [31.8, 29.9, 95], [16.1, 46.8, 28], [-50, -6.2, 194], [-49.5, -21.7, 157], [-44.4, -54.6, 227], [-32.5, 54.2, 75], [-5.5, 4.8, 150], [-11.2, 4.1, 136], [27.7, 55.5, 126], [53.6, 56.5, 125, 1], [46.7, 39.1, 69], [46.7, 44.4, 87], [-20.7, -22.2, 61], [-29.8, -13.5, 97], [-36.3, 60.4, 125], [-44.9, 41.5, 190], [-33, 0.7, 140], [-32.5, -5.2, 256],
]; // Tycho, Copernicus, Kepler, Aristarchus, Plato, Clavius, Ptolemaeus, Alphonsus, Arzachel, Theophilus, Cyrillus, Catharina, Langrenus, Petavius, Grimaldi, Gassendi, and so on
const RAYS = [[0, 16, 1, 1.15], [1, 13, 0.75, 0.34], [2, 10, 0.7, 0.2], [3, 9, 0.8, 0.16], [21, 7, 0.7, 0.17]]; // crater number, streaks, strength, reach in radians

const lattice = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const noise = (p: ArrayLike<number>, f: number) => { // smooth, -1..1
  const s = (k: number) => { const q = p[k] * f + 64, i = floor(q), t = q - i; return [i, t * t * (3 - 2 * t)]; }, [x, a] = s(0), [y, b] = s(1), [z, c] = s(2), e = (i: number, j: number) => lerp(lattice(x + i, y + j, z), lattice(x + i, y + j, z + 1), c);
  return 2 * lerp(lerp(e(0, 0), e(1, 0), a), lerp(e(0, 1), e(1, 1), a), b) - 1;
};
/** 0 on the bright highlands, 1 on the dark lava plains */
const mare = (lat: number, lon: number, p = place(lat, lon)) => { const edge = 0.16 * noise(p, 6) + 0.1 * noise(p, 14); let m = 0; for (const [a, b, h, w] of MARIA) { const x = ((((lon - b + 540) % 360) - 180) * cos(lat * D)) / w, y = (lat - a) / h, d = x * x + y * y; if (d < 2.6) m = max(m, 1 - ease(0.78, 1.16, sqrt(d) + edge)); } return m; };

const NX = 540, NY = 270;
function moon() {
  const n = NX * (NY + 1), up = new Float32Array(n), lava = new Float32Array(n), bright = new Float32Array(n), dir = new Float32Array(n * 3);
  for (let j = 0; j <= NY; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i, lat = 90 - (j / NY) * 180, lon = (i / NX) * 360 - 180, p = place(lat, lon), m = mare(lat, lon, p); dir.set(p, k * 3); lava[k] = m;
    let ring = 0; for (const b of [0, 1, 3, 5, 6]) { const [a, c, h, w] = MARIA[b]; ring += exp(-(((hypot(((lon - c) * cos(lat * D)) / w, (lat - a) / h) - 1.13) / 0.075) ** 2)); } // mountains round the big basins
    const rough = 0.5 * noise(p, 9) + 0.3 * noise(p, 21) + 0.2 * noise(p, 47); up[k] = (1 - m) * (0.0035 + 0.0055 * rough) + 0.0075 * ring * (1 - 0.7 * m) * (0.6 + 0.8 * noise(p, 26)) + m * 0.0007 * noise(p, 18); bright[k] = lerp(0.84 + 0.13 * rough, 0.33 + 0.07 * noise(p, 7), m);
  }
  const near = (lat: number, lon: number, reach: number, f: (k: number, d: number, p: Float32Array) => void) => { // every grid point within an angle of a place
    const c = place(lat, lon), rows = (reach / PI) * NY, j0 = ((90 - lat) / 180) * NY, i0 = ((lon + 180) / 360) * NX, edge = Math.abs(lat * D) + reach, w = edge > 1.5 ? NX / 2 : min(NX / 2, ((1.1 * reach) / cos(edge) / TAU) * NX + 1);
    for (let j = max(0, floor(j0 - rows)); j <= min(NY, j0 + rows + 1); j++) for (let i = floor(i0 - w); i < i0 + w; i++) { const k = j * NX + (((i % NX) + NX) % NX), p = dir.subarray(k * 3, k * 3 + 3), d = Math.acos(clamp(dot(p, c), -1, 1)); if (d < reach) f(k, d, p); }
  };
  const dig = (lat: number, lon: number, r: number, soft: number, dark = 0, seed = 0) => near(lat, lon, r * 2.4, (k, d, p) => { // small ones are bowls; large ones have flat floors, terraces and a central peak
    const x = (d / r) * (1 + 0.05 * noise(p, min(40, 3 / r))), big = clamp((r - 0.008) / 0.02), deep = r * lerp(0.3, 0.16, big) * soft, rim = r * 0.075 * soft;
    if (x < 1) up[k] += -deep * (1 - ease(lerp(0.05, 0.62, big), 1, x) - big * 0.05 * sin(clamp((x - 0.6) / 0.4) * TAU * 2)) + rim * exp(-(((x - 1) / 0.13) ** 2)); else up[k] += rim * max(0, x ** -3 - 0.07);
    if (big > 0.1 && !dark) up[k] += big * deep * 0.72 * exp(-((x / 0.13) ** 2)) * (1 + 0.5 * hash(seed, 1));
    if (dark && x < 0.9) bright[k] = lerp(bright[k], 0.3, ease(0.9, 0.75, x)); else if (x < 1.45) bright[k] += 0.07 * soft * (1 - clamp(Math.abs(x - 0.95) / 0.5));
  });
  for (let i = 0; i < 1300; i++) { const lat = Math.asin(2 * hash(i, 1) - 1) / D, lon = hash(i, 2) * 360 - 180, r = min(0.05, 0.0095 * (1 - 0.985 * hash(i, 3)) ** -0.46), m = mare(lat, lon); if (m < 0.3 || hash(i, 4) > 0.72) dig(lat, lon, r * (m > 0.3 ? 0.8 : 1), 0.45 + 0.55 * hash(i, 5), 0, i); } // the rest follow the usual law: many small, few large
  CRATERS.forEach(([lat, lon, km, dark], i) => dig(lat, lon, (km / 2) * KM, i < 5 ? 1.15 : 0.9, dark, i));
  for (const [i, count, power, reach] of RAYS) { // young craters throw bright streaks
    const [lat, lon, km] = CRATERS[i], c = place(lat, lon), e: V3 = [cos(lon * D), sin(lon * D), 0], nn: V3 = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]], r = (km / 2) * KM;
    near(lat, lon, reach, (k, d, p) => { const a = Math.atan2(dot(p, nn), dot(p, e)); let s = 0; for (let q = 0; q < count; q++) { const to = ((q + 0.7 * hash(q, i + 40)) / count) * TAU, far = reach * (0.35 + 0.65 * hash(q, i + 50)), turn = ((a - to + 3 * PI) % TAU) - PI; if (Math.abs(turn) < 1 && d < far) s = max(s, exp(-(((turn * sin(d)) / (r * (0.16 + 0.3 * hash(q, i + 60)) + 0.022 * d)) ** 2)) * (1 - d / far) ** 0.8); } bright[k] += power * (0.34 * s * (0.65 + 0.5 * noise(p, 30)) + 0.22 * exp(-((d / (r * 2.6)) ** 2))) * (1 - bright[k] * 0.35); });
  }
  const pos = dir.map((v, i) => v * (1 + up[floor(i / 3)])), idx = new Uint32Array(NX * NY * 6);
  for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * NX + i, b = j * NX + ((i + 1) % NX); for (const v of [a, a + NX, b, b, a + NX, b + NX]) idx[q++] = v; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  const N = g.attributes.normal.array, look = new Float32Array(n); for (let k = 0; k < n; k++) { const q = k * 3, d = dir.subarray(q, q + 3), s = unit([0, 1, 2].map((a) => d[a] + 1.7 * (N[q + a] - d[a]))); look[k] = clamp(bright[k], 0.1, 1.15) * (0.03 + 1.25 * max(0, dot(s, SUN)) ** 0.75 * ease(-0.1, 0.16, dot(d, SUN))); } // low sun: slopes matter more than they do on the mesh itself
  if (dot(N.subarray(NX * 300, NX * 300 + 3), dir.subarray(NX * 300, NX * 300 + 3)) < 0) throw new Error('the Moon is inside out');
  g.setAttribute('look', new THREE.BufferAttribute(look, 1));
  const read = (a: Float32Array) => (lat: number, lon: number) => { const y = clamp(((90 - lat) / 180) * NY, 0, NY - 0.001), x = fract((lon + 180) / 360) * NX, j = floor(y), i = floor(x) % NX, q = (i + 1) % NX, s = x - floor(x), t = y - j; return lerp(lerp(a[j * NX + i], a[j * NX + q], s), lerp(a[(j + 1) * NX + i], a[(j + 1) * NX + q], s), t); };
  return { g, height: read(up), lava: read(lava) };
}

// ---- spacecraft: x forwards, z away from the Moon, drawn much larger than life ----
type Part = [THREE.BufferGeometry, number];
const fuse = (parts: Part[]) => { const g = join(...parts.map(([p]) => p)), look: number[] = []; for (const [p, tone] of parts) { const n = p.index ? p.index.count : p.attributes.position.count; for (let i = 0; i < n; i++) look.push(tone); } g.setAttribute('look', new THREE.Float32BufferAttribute(look, 1)); return g; };
const box = (x: number, y: number, z: number, a: number, b: number, c: number, tone: number): Part => [new THREE.BoxGeometry(a, b, c).translate(x, y, z), tone];
const rod = (a: V3, b: V3, r: number, tone: number, r2 = r): Part => [new THREE.CylinderGeometry(r2, r, 1, 14).rotateX(PI / 2).applyMatrix4(between(a, b, 1)), tone];
const dish = (r: number, m: THREE.Matrix4, tone = 0.95): Part[] => [[lathe([[0, 0], [r * 0.35, r * 0.035], [r * 0.7, r * 0.15], [r, r * 0.32], [r * 1.02, r * 0.31], [r * 0.7, r * 0.11], [r * 0.35, -r * 0.005], [0, -r * 0.05]], 36).applyMatrix4(m), tone], ...range(3, (i): Part => { const a = (i / 3) * TAU, q = rod([r * 0.9 * cos(a), r * 0.9 * sin(a), r * 0.27], [0, 0, r * 0.72], r * 0.02, 0.7); q[0].applyMatrix4(m); return q; }), [new THREE.CylinderGeometry(r * 0.1, r * 0.14, r * 0.14, 14).rotateX(PI / 2).translate(0, 0, r * 0.74).applyMatrix4(m), 0.5]];
const wing = (side: number, from: number, panels: number, w: number, l: number, cells: number): Part[] => { // solar panels along y
  const out: Part[] = [rod([0, side * (from - 0.045), 0], [0, side * from, 0], 0.005, 0.7), ...[-1, 1].map((s) => rod([0, side * (from - 0.012), 0], [s * w * 0.42, side * (from + 0.012), 0], 0.0035, 0.7))];
  for (let p = 0; p < panels; p++) { const y = side * (from + 0.012 + (p + 0.5) * (l + 0.007)); out.push(box(0, y, 0, w, l, 0.004, 0.62)); for (const z of [-1, 1]) for (let i = 0; i < cells; i++) for (let j = 0; j < 3; j++) out.push(box(((i + 0.5) / cells - 0.5) * w * 0.95, y + ((j + 0.5) / 3 - 0.5) * l * 0.93, z * 0.0023, (w / cells) * 0.82, l * 0.27, 0.0014, z > 0 ? 0.24 : 0.5)); if (p) for (const s of [-1, 1]) out.push(box(s * w * 0.33, side * (from + 0.0085 + p * (l + 0.007)), 0, 0.01, 0.01, 0.007, 0.9)); }
  return out;
};
export const orbiter = () => fuse([ // one wing, a dish on a boom, instruments on the side that faces the ground
  box(0, 0, 0, 0.13, 0.1, 0.115, 0.8), ...[-1, 1].flatMap((s) => [box(s * 0.0655, 0, 0.005, 0.002, 0.082, 0.085, 0.45), box(0, s * 0.0505, 0.012, 0.075, 0.002, 0.06, 0.95), box(s * 0.045, 0.0515, -0.035, 0.018, 0.004, 0.018, 0.25), box(s * 0.045, -0.0515, -0.035, 0.018, 0.004, 0.018, 0.25)]), ...range(4, (i) => box(i & 1 ? 0.064 : -0.064, i & 2 ? 0.049 : -0.049, 0, 0.006, 0.006, 0.12, 0.55)),
  box(0, 0, -0.061, 0.145, 0.112, 0.007, 0.5), // instrument deck
  rod([0.04, -0.022, -0.064], [0.04, -0.022, -0.118], 0.019, 0.9, 0.0165), rod([0.04, -0.022, -0.115], [0.04, -0.022, -0.1195], 0.0155, 0.05), rod([0.04, -0.022, -0.084], [0.04, -0.022, -0.09], 0.0215, 0.4), // high resolution camera
  ...[-0.35, 0, 0.35].map((a) => rod([0.035, 0.03, -0.07], [0.035 + 0.032 * sin(a), 0.03, -0.07 - 0.032 * cos(a)], 0.0075, 0.6)), box(0.035, 0.03, -0.069, 0.034, 0.02, 0.012, 0.35), // three-way mapping camera
  box(-0.02, 0.022, -0.074, 0.05, 0.036, 0.02, 0.85), ...range(8, (i) => box(-0.02 + ((i % 4) - 1.5) * 0.0115, 0.022 + (i > 3 ? 0.008 : -0.008), -0.0855, 0.0088, 0.0125, 0.004, 0.1)), // X-ray spectrometer with its collimator windows
  box(-0.02, -0.03, -0.073, 0.036, 0.026, 0.018, 0.4), rod([-0.02, -0.03, -0.08], [-0.02, -0.03, -0.096], 0.008, 0.75), // infrared spectrometer
  box(-0.088, 0, -0.03, 0.004, 0.13, 0.075, 0.7), ...range(12, (i) => box(-0.0905, ((i % 4) - 1.5) * 0.031, -0.03 + (floor(i / 4) - 1) * 0.0235, 0.002, 0.026, 0.019, 0.35)), ...[-1, 1].map((s) => rod([-0.064, s * 0.03, -0.03], [-0.087, s * 0.03, -0.03], 0.004, 0.6)), // radar panel
  rod([0.05, -0.045, 0.055], [0.075, -0.1, 0.07], 0.005, 0.7), [new THREE.SphereGeometry(0.0095, 14, 10).translate(0.075, -0.1, 0.07), 0.4], ...dish(0.055, T(0.075, -0.105, 0.077, 0.75, 0.35, 0)),
  rod([0, 0, 0.0575], [0, 0, 0.066], 0.027, 0.4), [lathe([[0.008, 0], [0.011, 0.01], [0.021, 0.034], [0.0195, 0.034], [0.009, 0.01], [0, 0.006]], 24).translate(0, 0, 0.066), 0.3], ...range(4, (i): Part => { const s = i & 1 ? 1 : -1, t = i & 2 ? 1 : -1; return rod([s * 0.056, t * 0.041, 0.057], [s * 0.061, t * 0.045, 0.068], 0.0025, 0.5, 0.005); }), // engine and thrusters
  rod([-0.05, 0.03, 0.057], [-0.05, 0.03, 0.088], 0.0035, 0.6), rod([-0.03, 0, 0.057], [-0.03, 0, 0.0635], 0.012, 0.9), ...wing(1, 0.097, 3, 0.125, 0.098, 6),
]);
const relay = () => fuse([ // a communications satellite: box, two side reflectors, two long wings
  box(0, 0, 0, 0.075, 0.07, 0.1, 0.8), ...[-1, 1].map((s) => box(s * 0.0385, 0, 0, 0.002, 0.056, 0.082, 0.35)), box(0, 0, -0.052, 0.068, 0.062, 0.004, 0.4), rod([0, 0, -0.054], [0, 0, -0.08], 0.008, 0.7, 0.016), ...[-1, 1].map((s) => rod([s * 0.022, s * 0.018, -0.054], [s * 0.022, s * 0.018, -0.072], 0.005, 0.6, 0.009)),
  ...[-1, 1].flatMap((s) => [rod([s * 0.037, 0, -0.03], [s * 0.07, 0, -0.045], 0.0035, 0.6), ...dish(0.046, T(s * 0.096, 0, -0.035, PI, s * 0.3, 0)), ...wing(s, 0.072, 3, 0.07, 0.062, 4)]), rod([0, 0, 0.05], [0, 0, 0.064], 0.01, 0.35, 0.017),
]);
const hexagon = (r: number, h: number, z: number, tone: number): Part => [new THREE.CylinderGeometry(r, r, h, 6).rotateX(PI / 2).translate(0, 0, z), tone];
const imager = () => fuse([ // an Earth-observation type: six-sided body round a telescope
  hexagon(0.046, 0.082, 0, 0.75), hexagon(0.05, 0.006, -0.04, 0.4), hexagon(0.05, 0.006, 0.04, 0.4), rod([0, 0, -0.04], [0, 0, -0.1], 0.03, 0.9, 0.028), rod([0, 0, -0.098], [0, 0, -0.1012], 0.0255, 0.05), ...range(3, (i) => rod([0, 0, -0.052 - i * 0.014], [0, 0, -0.056 - i * 0.014], 0.0325, 0.45)),
  rod([0.03, 0.02, -0.042], [0.03, 0.02, -0.07], 0.005, 0.6), rod([0.018, -0.02, 0.043], [0.03, -0.034, 0.075], 0.003, 0.7), ...dish(0.022, T(0.031, -0.035, 0.078, 0.5, 0.5, 0)), ...wing(1, 0.075, 2, 0.085, 0.07, 5), ...wing(-1, 0.075, 2, 0.085, 0.07, 5),
]);

// ---- the survey: three passes a loop down the near side; the orbit turns while it is behind the Moon ----
const PASSES = 3, STRIP = 27, LANES = [STRIP, 0, -STRIP], HIGH = 1.19, CRAFT = 1.25, TOP = 64, CELL = 3.4;
const pass = (u: number) => { const s = fract(u) * PASSES, k = min(PASSES - 1, floor(s)), f = s - k; return { turn: f * TAU, lon: lerp(LANES[k], LANES[(k + 1) % PASSES], ease(0.5, 1, f)), lat: 90 - f * 360, near: pulse(18 / 360, 162 / 360, 0.03, f) }; }; // turn: 0 over the north pole, a quarter over the near side
const ride = (turn: number, lon: number, r: number) => { const d = place(0, lon), a = cos(turn), b = sin(turn), X = new THREE.Vector3(d[0] * a, d[1] * a, -b), Z = new THREE.Vector3(d[0] * b, d[1] * b, a); return new THREE.Matrix4().makeBasis(X, Z.clone().cross(X), Z).setPosition(Z.clone().multiplyScalar(r)); };
const LINES = [[1.25, 0.5, 0.34], [1.49, 0.95, -0.57], [1.74, 1.02, -0.12], [3.69, 0.5, -0.22], [6.4, 0.16, 0.52]]; // keV of Mg, Al, Si, Ca, Fe; strength on highlands, and how much lava changes it

export async function space(w: World): Promise<(m: THREE.Matrix4, u: number) => void> {
  const { g, height, lava } = moon(), ball = w.solid(g, 1), craft = w.solid(orbiter(), 1), others = [w.solid(relay(), 1), w.solid(imager(), 1)];
  const cells = range(floor((2 * TOP) / CELL), (r) => { const lat = TOP - (r + 0.5) * CELL, n = max(3, Math.round((STRIP * cos(lat * D)) / CELL)); return LANES.flatMap((lane, k) => range(n, (i) => { const lon = lane + ((i + 0.5) / n - 0.5) * STRIP; return { q: mul(ride((90 - lat) * D, lon, 1 + height(lat, lon) + 0.005), T(0, 0, 0, 0, 0, 0, CELL * D, ((STRIP * cos(lat * D)) / n) * D, 0.003)), iron: clamp(0.08 + 0.85 * lava(lat, lon) + 0.1 * noise(place(lat, lon), 11)), when: (k + (90 - lat) / 360) / PASSES }; })); }).flat();
  const tile = w.solid(new THREE.BoxGeometry(1, 1, 1), cells.length), rings = [[1.5, 0.42, 0.35, 0.1, 1], [1.56, -0.36, 2.2, 0.62, -1]]; // radius, tilt, heading, start, direction
  const under = (u: number) => { const { lon, lat, near } = pass(u); if (!near) return { iron: 0, near: 0 }; let s = 0; for (const a of [-9, -3, 3, 9]) for (const b of [-3, 3]) s += lava(lat + b, lon + a) / 8; return { iron: s, near: near * ease(-0.05, 0.35, dot(place(lat, lon), SUN)) }; };

  return (m, u) => {
    const v = fract(u), k = m.getMaxScaleOnAxis(), P = (p: V3) => at(m, ...p), now = pass(v), bus = mul(ride(now.turn, now.lon, HIGH), T(0, 0, 0, 0, 0, 0, CRAFT)); ball.add(m, 1);

    // the map: a tile glows under each footprint, shrinks to a mark as bright as its iron reading, and is wiped before the next survey
    for (const c of cells) { const age = fract(v - c.when), s = ease(0, 0.012, age) * (1 - ease(0.84, 0.95, age)) * (0.46 + 0.4 * (1 - ease(0.01, 0.08, age))); if (s > 0.02) tile.add(mul(m, c.q, T(0, 0, 0, 0, 0, 0, s, s, 1)), 0.35 + 1.05 * c.iron + 0.5 * (1 - ease(0.004, 0.07, age))); }

    // orbits and spacecraft
    craft.add(mul(m, bus), 1); w.lines.path(range(97, (i) => P(at(ride((i / 96) * TAU, now.lon, HIGH)))), 0.9, 0.2); w.lines.path(range(41, (i) => P(at(ride(now.turn - (i / 40) * 1.5, now.lon, HIGH)))), 1.8, (t) => 0.9 * (1 - t) ** 1.5);
    rings.forEach(([r, tilt, head, start, way], i) => { const plane = T(0, 0, 0, 0, tilt, head), on = (a: number) => { const X = new THREE.Vector3(-way * sin(a), way * cos(a), 0), Z = new THREE.Vector3(cos(a), sin(a), 0); return mul(plane, new THREE.Matrix4().makeBasis(X, Z.clone().cross(X), Z).setPosition(Z.clone().multiplyScalar(r))); }, a = way * TAU * (v + start); others[i].add(mul(m, on(a), T(0, 0, 0, 0, 0, 0, 1.2)), 1); w.lines.path(range(97, (q) => P(at(on((q / 96) * TAU)))), 0.8, 0.14); w.lines.path(range(25, (q) => P(at(on(a - way * (q / 24) * 0.8)))), 1.3, (t) => 0.55 * (1 - t)); });

    // the footprint, and the light that makes it work: X-rays in from the Sun, fluorescence up to the spectrometer
    const s = under(v), eye = at(bus, -0.02, 0.022, -0.088), ground = (lat: number, lon: number): V3 => place(lat, lon, 1.012 + height(lat, lon)); if (now.near > 0.01) {
      const a = now.near, H = 4.2, W = STRIP / 2, rim = [...range(9, (i) => ground(now.lat + H, now.lon - W + (i / 8) * 2 * W)), ...range(9, (i) => ground(now.lat - H, now.lon + W - (i / 8) * 2 * W))]; w.lines.path(rim.map(P), 2.2, a, true); for (const i of [0, 8, 9, 17]) w.lines.add(P(eye), P(rim[i]), 1.1, 0.75 * a, 0.4 * a); for (const i of [2, 4, 6, 11, 13, 15]) w.lines.add(P(eye), P(rim[i]), 0.7, 0.2 * a, 0.08 * a);
      range(5, (i) => { const g0 = ground(now.lat + (i % 2 ? 2 : -2), now.lon + (i - 2) * 5.2), far = g0.map((x, q) => x + SUN[q] * 0.5) as V3, t = fract(v * 15 + i * 0.37), up = fract(v * 15 + i * 0.37 + 0.5); w.lines.add(P(far), P(g0), 1, 0, 0.6 * s.near); w.dots.add(...P(far.map((x, q) => lerp(x, g0[q], t)) as V3), 0.009 * k, s.near * sin(PI * t)); w.dots.add(...P(g0.map((x, q) => lerp(x, eye[q], up)) as V3), 0.011 * k, s.near * sin(PI * up)); });
    }

    // the spectrum it reads there: five lines on a falling background
    const X0 = 0.72, Z0 = -1.17, kev = (e: number) => (e - 0.9) / 6.3, level = (e: number) => { let y = 0.045 + 0.13 * exp(-(e - 0.9) * 0.55) * (0.4 + 0.6 * s.near); for (const [c, h, d] of LINES) y += 0.82 * (h + d * s.iron) * (0.04 + 0.96 * s.near) * exp(-0.5 * ((e - c) / (0.055 + 0.012 * c)) ** 2); return min(1, y); }, spot = (e: number, y: number): V3 => P([X0 + 0.6 * kev(e), -0.32, Z0 + 0.3 * y]);
    const curve = range(150, (i) => 0.9 + 6.3 * (i / 149) ** 1.35); w.lines.path(curve.map((e) => spot(e, level(e))), 2, 1); curve.forEach((e, i) => { if (i % 2) w.lines.add(spot(e, 0), spot(e, level(e)), 0.8, 0.12, 0.45); }); w.lines.add(spot(0.9, 0), spot(7.2, 0), 1.2, 0.7); w.lines.add(spot(0.9, 0), spot(0.9, 1.05), 1.2, 0.5); range(7, (i) => w.lines.add(spot(1 + i, 0), spot(1 + i, -0.05), 1, 0.6));
    for (const [c] of LINES) { w.dots.add(...spot(c, level(c) + 0.06), 0.0085 * k, 0.35 + 0.65 * s.near); w.lines.add(spot(c, -0.02), spot(c, -0.09), 2.2, 0.9); } w.lines.add(spot(0.9, 1.05), P(ground(clamp(now.lat, -60, 60), now.lon + STRIP / 2)), 0.8, 0.3 * now.near, 0.12 * now.near);
  };
}
