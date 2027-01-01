// The maths behind fft.ts: a radix-2 FFT, a 2D phase correlation, and a small greenhouse map with a real ray-cast scan in it.
import { cos, exp, floor, fract, hash, hypot, max, PI, range, round, sin, sqrt, TAU } from '../kit';

/** in-place complex FFT of n values (power of two) at offset o with the given stride. tap sees the values after each butterfly stage. */
export function fft(re: Float64Array, im: Float64Array, n: number, o = 0, stride = 1, inverse = false, tap?: () => void) {
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const p = o + i * stride, q = o + j * stride; [re[p], re[q]] = [re[q], re[p]]; [im[p], im[q]] = [im[q], im[p]]; } }
  tap?.();
  for (let len = 2; len <= n; len <<= 1) {
    const step = ((inverse ? 1 : -1) * TAU) / len;
    for (let k = 0; k < len / 2; k++) { const c = cos(step * k), s = sin(step * k); for (let i = k; i < n; i += len) { const p = o + i * stride, q = p + (len / 2) * stride, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
    tap?.();
  }
  if (inverse) for (let i = 0; i < n; i++) { re[o + i * stride] /= n; im[o + i * stride] /= n; }
}
const fft2 = (re: Float64Array, im: Float64Array, nx: number, ny: number, inverse = false) => { for (let y = 0; y < ny; y++) fft(re, im, nx, y * nx, 1, inverse); for (let x = 0; x < nx; x++) fft(re, im, ny, x, nx, inverse); };

// ---- map, in cells ---------------------------------------------------------------------------------
export const NX = 128, NY = 64, PITCH = 8, ROWS = NX / PITCH, YAWS = 24, FINE = 2;
/** a plant or a roof post. The robot stands in an aisle and looks along it. */
export interface Stem { x: number; y: number; r: number; post: boolean }
export const ROBOT = { x: 72, y: 26, yaw: PI / 2 };
export const stems: Stem[] = [
  ...range(ROWS, (r) => range(22, (p) => ({ x: PITCH * (r + 0.5) + 0.9 * (hash(r * 40 + p, 1) - 0.5), y: 1.4 + p * 2.85 + 1.3 * (hash(r * 40 + p, 2) - 0.5), r: 0.4, post: false })).filter((s, p) => hash(r * 40 + p, 3) > 0.2 && Math.abs(s.y - 42) > 2.6)).flat(), // gaps, and a cross aisle
  ...range(5, (b) => range(7, (k) => ({ x: b * 32, y: 2 + k * 10, r: 0.5, post: true }))).flat(),
];
export const RANGE = 24;
/** first stem along each ray, in the robot's frame: [x, y, distance, stem index] */
export const scan: number[][] = range(1440, (i) => {
  const a = (i / 1440) * TAU, dx = cos(a + ROBOT.yaw), dy = sin(a + ROBOT.yaw); let best = RANGE, id = -1;
  stems.forEach((s, k) => { const x = s.x - ROBOT.x, y = s.y - ROBOT.y, t = x * dx + y * dy, h = x * x + y * y - t * t; if (t > 0 && h < s.r * s.r) { const d = t - sqrt(s.r * s.r - h); if (d < best) { best = d; id = k; } } });
  return [best * cos(a), best * sin(a), best, id];
}).filter((h) => h[3] >= 0);

/** shared bilinear splat, wrapping at the edges */
const splat = (g: Float64Array, x: number, y: number, v: number) => { const i = floor(x), j = floor(y), a = x - i, b = y - j; for (const [p, q, w] of [[0, 0, (1 - a) * (1 - b)], [1, 0, a * (1 - b)], [0, 1, (1 - a) * b], [1, 1, a * b]]) g[((j + q + NY) % NY) * NX + ((i + p + NX) % NX)] += v * w; };

/** correlation surfaces, one per candidate yaw, FINE times denser along x. 1 is the best score over all yaws. */
export function correlate() {
  const size = NX * NY, zero = () => new Float64Array(size), A = zero(), Ai = zero(); for (const s of stems) splat(A, s.x, s.y, 1); fft2(A, Ai, NX, NY);
  const W = NX * FINE, fields = range(YAWS, (k) => {
    const B = zero(), Bi = zero(), a = (k / YAWS) * TAU, c = cos(a), s = sin(a); for (const [x, y, d] of scan) splat(B, x * c - y * s, x * s + y * c, d / RANGE); // far plants get fewer rays, so weigh by distance
    for (let i = 0; i < size; i++) B[i] = Math.min(B[i], 1); fft2(B, Bi, NX, NY);
    const R = new Float64Array(W * NY), I = new Float64Array(W * NY);
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const i = y * NX + x, fx = x < NX / 2 ? x : x - NX, fy = y < NY / 2 ? y : y - NY; if (!i || x === NX / 2) continue;
      const re = A[i] * B[i] + Ai[i] * Bi[i], im = Ai[i] * B[i] - A[i] * Bi[i], m = hypot(re, im) || 1, low = exp(-((fx / NX) ** 2 + (fy / NY) ** 2) * 16), o = y * W + ((fx + W) % W); // keep the phase only, and soften the highest frequencies
      R[o] = (re / m) * low; I[o] = (im / m) * low;
    }
    fft2(R, I, W, NY, true); return R;
  });
  const top = fields.map((f) => f.reduce((m, v) => max(m, v), 0)), best = max(...top);
  return { fields: fields.map((f) => Float32Array.from(f, (v) => v / best)), score: top.map((v) => v / best) };
}

// ---- the scan's profile across the rows ------------------------------------------------------------
export const BINS = 32, WINDOW = PITCH * 6;
export function profile(yaw: number) {
  const g = new Float64Array(BINS), c = cos(yaw), s = sin(yaw);
  for (const [x, y, d] of scan) { const f = ((x * c - y * s) / WINDOW + 0.5) * BINS - 0.5, i = floor(f), t = f - i; for (const [k, w] of [[i, 1 - t], [i + 1, t]]) if (k >= 0 && k < BINS) g[k] += (w * d) / RANGE; }
  return g;
}

/** throws if the maths is wrong: FFT against the plain sum, its inverse, and the correlation finding the true pose */
export function check({ fields, score }: ReturnType<typeof correlate>) {
  const re = Float64Array.from({ length: 32 }, (_, i) => hash(i, 7)), im = new Float64Array(32), x = re.slice(); fft(re, im, 32);
  const k = 5, sum = x.reduce((a, v, n) => [a[0] + v * cos((TAU * k * n) / 32), a[1] - v * sin((TAU * k * n) / 32)] as [number, number], [0, 0] as [number, number]), err = hypot(re[k] - sum[0], im[k] - sum[1]); fft(re, im, 32, 0, 1, true);
  const yaw = score.indexOf(1), f = fields[yaw], i = f.indexOf(max(...f)), px = (i % (NX * FINE)) / FINE, py = floor(i / (NX * FINE));
  if (err > 1e-9 || x.some((v, n) => Math.abs(v - re[n]) > 1e-9)) throw new Error('fft is wrong');
  if (yaw !== round(fract(ROBOT.yaw / TAU) * YAWS) || hypot(px - ROBOT.x, py - ROBOT.y) > 1.5) throw new Error(`robot not found: yaw ${yaw}, cell ${px}, ${py}`);
  return { yaw, px, py };
}
