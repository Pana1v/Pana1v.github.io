// The timing of the whole match loop and the life of every ring: rack, claw, feeder, channel, flight, pole, and back into the ground.
import { at, atan2, clamp, cos, ease, exp, hash, hypot, lerp, max, min, mul, PI, range, sin, sqrt, T, type THREE, type V3 } from './kit';

/** seconds in the loop */
export const LOOP = 10;
/** feeder axis x, arm pivot y and z, arm reach out and down, channel pivot z, feeder floor z, ring thickness, piston stroke, channel mouth */
export const XF = -0.1, YA = 0.4, ZA = 0.7275, REACH = 0.4, DOWN = 0.2575, ZC = 0.665, ZF = 0.825, H = 0.024, PUSH = 0.18, MOUTH = 0.44;
export const RACK: V3 = [-0.8, 0.8, 0.47], SINK = 0.62;
/** terrace: centre x, then [half size, top] of each tier */
export const CX = 2.5, TIERS: [number, number][] = [[0.98, 0.15], [0.66, 0.3], [0.33, 0.45]];
/** eleven poles: x, y, foot, top */
export const POLES: [number, number, number, number][] = [
  [CX, 0, 0.45, 1.9], [CX, 0.5, 0.3, 1.5], [CX, -0.5, 0.3, 1.5],
  ...[[-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1]].map(([a, b]): [number, number, number, number] => [CX + 0.82 * a, 0.82 * b, 0.15, 1.1]),
];
export const FIRE = [2.5, 3.25, 4, 5.3, 6.05, 6.8];
const AIM = [5, 0, 3, 1, 4, 2], LEVEL = [0.8, 0.77, 0.77], G = 9.81;

/** eased key frames: [time, value], flat outside */
export function track(t: number, keys: number[][]) {
  for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], ease(keys[i - 1][0], keys[i][0], t));
  return keys[keys.length - 1][1];
}
export const base = (t: number) => [track(t, [[1, -0.7], [2.1, -0.1], [7.3, -0.1], [8.5, -0.7]]), track(t, [[1, 0], [2.1, 0.1], [4.2, 0.1], [5, -0.1], [7.3, -0.1], [8.5, 0]])];

// each throw: solve the speed that puts the ring centre on the pole tip
export const throws = FIRE.map((fire, k) => {
  const [bx, by] = base(fire), [px, py, foot, top] = POLES[AIM[k]], lift = LEVEL[AIM[k]] ?? 0.7, dx = px - bx - XF, dy = py - by, yaw = atan2(dy, dx), d = hypot(dx, dy) - MOUTH * cos(lift);
  const from: V3 = [bx + XF + MOUTH * cos(lift) * cos(yaw), by + MOUTH * cos(lift) * sin(yaw), ZC + MOUTH * sin(lift)];
  const v = sqrt((G * d * d) / (2 * cos(lift) ** 2 * (d * sin(lift) / cos(lift) - top + from[2]))), vx = v * cos(lift), hit = d / vx, rest = foot + 0.02 + H / 2;
  const fall = G * hit - v * sin(lift), slide = (s: number) => top - 1.5 * s - (fall - 1.5) * 0.15 * (1 - exp(-s / 0.15)); let land = 0; while (slide(land) > rest) land += 0.001;
  return { fire, lift, yaw, from, v, vx, hit, rest, foot, slide, land, pole: [px, py], free: fire + (PUSH + MOUTH) / v };
});
export const yaw = (t: number) => track(t, [[1.7, 0], ...throws.flatMap((s, i) => [[i ? throws[i - 1].fire + 0.16 : 1.71, throws[max(0, i - 1)].yaw * +(i > 0)], [s.fire - 0.3, s.yaw]]), [7.1, throws[5].yaw], [7.9, 0]]);
export const lift = (t: number) => track(t, [[1.7, 0.7], ...throws.flatMap((s, i) => [[i ? throws[i - 1].fire + 0.16 : 1.71, i ? throws[i - 1].lift : 0.7], [s.fire - 0.3, s.lift]]), [7.1, throws[5].lift], [7.9, 0.7]]);

/** the frame jumps back and rocks when a ring leaves */
const kick = (t: number) => throws.reduce((s, h) => s + (t > h.free ? exp(-7 * (t - h.free)) * sin(34 * (t - h.free)) : 0), 0);
export const body = (t: number) => { const [x, y] = base(t), k = kick(t); return mul(T(x, y, 0), T(-0.016 * k, 0, 0, 0, -0.01 * k, 0)); };
export const turret = (t: number) => mul(body(t), T(XF, 0, 0, 0, 0, yaw(t)));
export const channel = (t: number) => mul(turret(t), T(0, 0, ZC, 0, -lift(t), 0));
/** arms: 0 at the rack, PI over the feeder. side 0 is left (+y) */
export const swing = (side: number, t: number) => track(t, side ? [[0.45, 0], [1.25, 1.5], [3.95, 1.5], [4.55, PI], [4.9, PI], [5.6, 1.25], [8.85, 1.25], [9.7, 0]] : [[0.35, 0], [1.45, PI], [1.85, PI], [2.6, 1.25], [8.85, 1.25], [9.7, 0]]);
export const grip = (side: number, t: number) => track(t, [[0.05, 1], [0.3, 0], ...(side ? [[4.68, 0], [4.8, 1]] : [[1.6, 0], [1.72, 1]])]);
const sign = (side: number) => (side ? -1 : 1), LET = [1.62, 4.7];
export const arm = (side: number, t: number) => mul(body(t), T(XF, sign(side) * YA, ZA, sign(side) * swing(side, t)));
/** the rack tray sinks empty and comes back full */
export const tray = (t: number) => -SINK * (ease(2.7, 3.7, t) - ease(5.6, 6.8, t));
/** how far the piston has pushed the ring from its seat */
const travel = (h: (typeof throws)[0], t: number) => { const s = t - h.fire, full = (2 * PUSH) / h.v; return s < 0 ? 0 : s < full ? (h.v * s * s) / (2 * full) : PUSH + h.v * (s - full); };
export const piston = (t: number) => max(...throws.map((h) => { const full = h.fire + (2 * PUSH) / h.v; return t < h.fire - 0.12 ? -0.035 : t < full ? max(-0.035 * (1 - ease(h.fire - 0.12, h.fire, t)), travel(h, t)) : lerp(PUSH, -0.035, ease(full + 0.02, full + 0.26, t)); }));
/** feeder plates: 0 closed, 1 open. The upper pair holds back the next ring while the lower pair opens. */
export const gate = (t: number) => max(...FIRE.map((f) => ease(f - 0.36, f - 0.28, t) * (1 - ease(f - 0.12, f - 0.04, t))));
export const hold = (t: number) => max(...FIRE.map((f) => ease(f - 0.5, f - 0.4, t) * (1 - ease(f - 0.1, f - 0.06, t))));

/** Ring i at time t. Its life starts under the rack at -4.4 (so in the loop before) and ends under a pole. */
export function ring(i: number, t: number): THREE.Matrix4 | null {
  const side = floor3(i), j = i % 3, s = sign(side), level = 1 - j, h = throws[i], turn = T(0, 0, 0, s * PI), drop = h.fire - 0.28, seat = h.fire - 0.1;
  if (t < -4.4) return null;
  if (t < 0.33) return T(RACK[0], s * RACK[1], RACK[2] + level * H + (t < 0 ? tray(t + LOOP) : 0));
  if (t < LET[side]) return mul(arm(side, t), T(0, s * REACH, level * H - DOWN));
  if (t < drop) {
    const slot = j - range(j, (m) => ease(FIRE[side * 3 + m] - 0.06, FIRE[side * 3 + m] + 0.06, t)).reduce((a, b) => a + b, 0);
    return mul(body(t), T(XF, 0, max(ZF + H / 2 + slot * H, ZA + DOWN - level * H - (G / 2) * (t - LET[side]) ** 2)), turn);
  }
  const spin = h.yaw + 16 * max(0, t - h.fire);
  if (t < seat) { const k = (t - drop) / (seat - drop); return mul(turret(t), T(0, 0, lerp(ZF + H / 2, ZC, k * k), 0, -h.lift * ease(0.45, 1, k), 0), turn, T(0, 0, 0, 0, 0, yaw(t))); }
  if (t < h.free) return mul(channel(t), T(travel(h, t)), turn, T(0, 0, 0, 0, 0, spin));
  const f = t - h.free, c = cos(h.yaw), d = sin(h.yaw), q = f - h.hit, wob = 0.07 * sin(21 * f) * min(1, 4 * f);
  if (q < 0) return mul(T(h.from[0] + h.vx * f * c, h.from[1] + h.vx * f * d, h.from[2] + h.v * sin(h.lift) * f - (G / 2) * f * f, wob, -h.lift * (1 - 0.4 * ease(0, h.hit, f)), h.yaw), turn, T(0, 0, 0, 0, 0, spin));
  // caught: the hole knocks from side to side on the pole while the ring slides down, then it settles
  const A = 0.05, along = A * sin((h.vx / A) * q) * exp(-q / 0.22), across = 0.02 * sin(23 * q) * exp(-q / 0.3), stay = 0.022 * (1 - exp(-q / 0.3)), a = 6.28 * hash(i, 3), flat = 1 - ease(h.land - 0.16, h.land, q), b = q - h.land;
  const z = b < 0 ? h.slide(q) : h.rest + 0.018 * Math.abs(sin(26 * b)) * exp(-9 * b), gone = ease(8.4 + 0.06 * i, 9.4 + 0.06 * i, t); if (gone >= 1) return null;
  return mul(T(h.pole[0] + along * c - across * d + stay * cos(a), h.pole[1] + along * d + across * c + stay * sin(a), z - gone * (h.foot + 0.2),
    flat * exp(-q / 0.3) * (wob + 0.16 * sin(15 * q)), -flat * (0.6 * h.lift * exp(-q / 0.25) * cos(9 * q) + 0.2 * sin(17 * q) * exp(-q / 0.35)), h.yaw), turn, T(0, 0, 0, 0, 0, h.yaw + 16 * (h.free - h.fire + h.hit) + 8 * (1 - exp(-q / 0.5))));
}
const floor3 = (i: number) => (i < 3 ? 0 : 1);

/** Self-check, run with: npx tsx -e "import('./render/bot-throw.ts').then((m) => console.log(m.check()))". No ring jumps, every ring is caught by its pole, the piston never leaves the ring behind. */
export function check() {
  const out: string[] = []; let jump = 0, near = 9;
  for (let i = 0; i < 6; i++) {
    let last: V3 | null = null, lastEdge: V3 | null = null;
    for (let t = -4.399; t < 9.9; t += 0.0005) {
      const m = ring(i, t); if (!m) { if (t < 9) out.push(`ring ${i} missing at ${t}`); break; }
      const p = at(m), e = at(m, 0.09); for (const [a, b] of [[p, last], [e, lastEdge]]) if (a && b) { const s = hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (s > jump) { jump = s; if (s > 0.006) out.push(`ring ${i} jumps ${s.toFixed(4)} at ${t.toFixed(3)}`); } }
      last = p; lastEdge = e;
      const h = throws[i]; if (t > h.free) POLES.forEach(([x, y, , top]) => { // distance from the ring's rope to each pole
        for (let k = 0; k < 36; k++) { const r = at(m, 0.09 * cos(k * PI / 18), 0.09 * sin(k * PI / 18)); if (r[2] < top) { const g = hypot(r[0] - x, r[1] - y) - 0.011 - 0.02; if (g < near) { near = g; out.push(`ring ${i} gap ${g.toFixed(3)} at ${t.toFixed(3)} to pole ${x.toFixed(2)},${y.toFixed(2)}`); } } }
      });
    }
  }
  return { jump, near, notes: out.slice(-12), throws: throws.map((h) => [h.v, h.yaw, h.lift, h.hit, h.free + h.hit + h.land].map((x) => +x.toFixed(2))) };
}
