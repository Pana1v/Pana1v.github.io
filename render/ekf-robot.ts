// The thesis robot, part by part, in millimetres: x forward, y left, z up from the floor. Each function is one layer of the exploded view.
import { type Build, disc, gear, type P2, rect, slab, upright } from './bot-build';
import { cos, mul, PI, range, sin, T, TAU, THREE } from './kit';

export const AXLE = 55, AX = 58.5; // wheel height, and distance of each axle from the middle
const S = [-1, 1];
/** black socket strip with a light contact in every hole */
function strip(b: Build, x: number, y: number, z: number, n: number, rows = 1, along = true, tall = 8.5) {
  const l = n * 2.54, w = rows * 2.54; b.box(x, y, z + tall / 2, along ? l : w, along ? w : l, tall, 0.13);
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) { const p = (i - (n - 1) / 2) * 2.54, q = (j - (rows - 1) / 2) * 2.54; b.box(x + (along ? p : q), y + (along ? q : p), z + tall, 1.1, 1.1, 0.1, 0.85); }
}
/** square chip with legs on all sides and a pin-one mark */
function chip(b: Build, x: number, y: number, z: number, l: number, w = l, h = 1.6, tone = 0.12) {
  b.box(x, y, z + 0.4, l + 2, w - 1.4, 0.3, 0.75); b.box(x, y, z + 0.4, l - 1.4, w + 2, 0.3, 0.75); b.box(x, y, z + h / 2 + 0.2, l, w, h, tone); b.post(x - l * 0.33, y + w * 0.33, z + h + 0.2, 0.7, 0.05, 0.6, 10);
}
const can = (b: Build, x: number, y: number, z: number, r: number, h: number) => { b.box(x, y, z + 0.4, r * 2.2, r * 2.2, 0.8, 0.13); b.post(x, y, z, r, h, 0.85, 18); b.box(x - r * 0.55, y, z + h, r * 0.5, r * 1.2, 0.12, 0.15); }; // electrolytic capacitor
const passives = (b: Build, z: number, at: P2[]) => at.forEach(([x, y], i) => { b.box(x, y, z + 0.5, 2.2, 1.3, 0.9, 0.9); b.box(x, y, z + 0.5, 1.2, 1.32, 0.94, i % 2 ? 0.15 : 0.45); });
const screw = (b: Build, x: number, y: number, z: number, r = 2.6) => { b.post(x, y, z, r, 1.6, 0.85, 14); b.box(x, y, z + 1.6, r * 1.5, 0.7, 0.08, 0.1); b.box(x, y, z + 1.6, 0.7, r * 1.5, 0.08, 0.1); };
const spacer = (b: Build, x: number, y: number, z: number, h: number, r = 2.8, tone = 0.7) => { b.post(x, y, z, r, h, tone, 6); b.post(x, y, z + h * 0.45, r * 1.02, h * 0.1, tone * 0.4, 6); };

export function wheel(b: Build) { // centred on its axle, which runs along y
  const ring = new THREE.LatheGeometry([[42, -20], [51, -21], [53, -17], [53.4, 0], [53, 17], [51, 21], [42, 20], [42, -20]].map(([r, y]) => new THREE.Vector2(r, y)), 60); b.add(ring.toNonIndexed(), 0.16); // tyre
  for (let i = 0; i < 30; i++) for (const s of S) { const a = (i + (s > 0 ? 0.5 : 0)) * TAU / 30; b.at(T(0, 0, 0, 0, -a, 0), () => b.add(new THREE.BoxGeometry(3.6, 19, 6.2), 0.22, T(53.2, s * 10.5, 0, s * 0.42))); } // tread blocks in a chevron
  const gap = (i: number): P2[] => { const a = i * TAU / 5, p = (r: number, d: number): P2 => [r * cos(a + d), r * sin(a + d)]; return [p(13, -0.28), p(33, -0.46), p(35.5, -0.3), p(36, 0), p(35.5, 0.3), p(33, 0.46), p(13, 0.28)]; };
  for (const s of S) {
    b.add(slab(disc(42.5, 0, 0, 60), 4, range(5, gap)), 0.88, mul(T(0, s * 15 + 2), upright(0, 0, 0))); b.add(slab(disc(43.5, 0, 0, 60), 3, [disc(39, 0, 0, 60)]), 0.95, mul(T(0, s * 19 + 1.5), upright(0, 0, 0)));
    b.rod([0, s * 13, 0], [0, s * 21, 0], 8.5, 0.95, 24); b.rod([0, s * 21, 0], [0, s * 22, 0], 3, 0.15, 12); for (const a of range(5, (i) => (i + 0.5) * TAU / 5)) b.box(25 * cos(a), s * 17.6, 25 * sin(a), 2, 1.4, 2, 0.5, 0);
  }
  b.rod([0, -16, 0], [0, 16, 0], 11, 0.8, 24); b.add(new THREE.CylinderGeometry(42.2, 42.2, 30, 60, 1, true), 0.6);
}
export function motors(b: Build) { // four yellow gear motors hanging under the plate
  for (const q of S) for (const s of S) b.at(T(q * AX, s * 74, AXLE, 0, 0, 0, q, s, 1), () => {
    b.add(slab([[11, -8], [11, 8], [8, 11], [-24, 11], [-27, 8], [-27, -8], [-24, -11], [8, -11]], 18.5), 0.8, mul(T(0, 9.25), upright(0, 0, 0))); b.box(-8, 0, 11.5, 30, 12, 0.6, 0.3);
    b.rod([-27, 0, 0], [-46, 0, 0], 10, 0.55, 22); b.box(-36.5, 0, 0, 19, 20.6, 14, 0.5); b.rod([-46, 0, 0], [-50, 0, 0], 4.5, 0.85, 14); b.box(-37, 0, 0, 5, 21.2, 21, 0.14); // motor can and strap
    b.rod([0, 9, 0], [0, 36, 0], 2.7, 0.95, 12); b.rod([0, -9, 0], [0, -16, 0], 2.7, 0.95, 12); for (const x of [-20, 4]) for (const z of S) b.rod([x, 9.2, z * 7.5], [x, 10.6, z * 7.5], 1.9, 0.3, 10); b.box(-47.5, 6, 0, 1, 3, 2.4, 0.9); b.box(-47.5, -6, 0, 1, 3, 2.4, 0.9);
  });
}
export const STAND: P2[] = [[-68, -55], [68, -55], [-68, 55], [68, 55]]; // tall standoffs between plate and deck
export function plate(b: Build) {
  const holes: P2[][] = []; for (const x of range(13, (i) => -96 + 16 * i)) for (const y of [-76, -44, 44, 76]) holes.push(disc(1.9, x, y, 10)); for (const y of [-30, -15, 0, 15, 30]) holes.push(disc(1.9, -103, y, 10), disc(1.9, 103, y, 10)); // mounting holes
  b.add(slab(rect(220, 176, 20), 3, [...holes, rect(34, 9, 3, -44, 33 + 27), rect(34, 9, 3, -44, -60), rect(34, 9, 3, 40, 60), rect(34, 9, 3, 40, -60)]), 0.5, T(0, 0, 67));
  for (const s of S) { b.box(3, s * 35, 73, 122, 2, 6, 0.75); b.box(3, s * 37.5, 70.6, 122, 6, 1.2, 0.75); for (const x of [-46, 3, 52]) b.post(x, s * 38, 71.2, 1.8, 1.2, 0.3, 10); } // angle rails either side of the Mega
  for (const [x, y] of MEGA) spacer(b, x, y, 70, 9, 2.6, 0.85); for (const x of [-101, -66]) for (const s of S) spacer(b, x, s * 17.5, 70, 6, 2.4, 0.85);
  for (const [x, y] of STAND) b.post(x, y, 64.5, 3, 2.5, 0.8, 6); for (const q of S) for (const s of S) for (const x of [4, 20]) screw(b, q * (AX - x), s * 74, 70, 2.3);
}
export const MEGA: P2[] = [[-36, 24], [-34, -24], [46, 24], [39, -24]];
export function boards(b: Build) {
  b.at(T(3, 0, 79), () => { // Arduino Mega 2560, lengthwise
    b.add(slab([[-50.8, -26.7], [46, -26.7], [50.8, -22], [50.8, 22], [48, 26.7], [-50.8, 26.7]], 1.6, MEGA.map(([x, y]) => disc(1.6, x - 3, y, 10))), 0.32); const z = 1.6;
    b.box(-48, 9.5, z + 5.4, 16, 12, 10.8, 0.8); b.box(-56.05, 9.5, z + 5.4, 0.1, 8.4, 7.6, 0.1); b.box(-47, -18.5, z + 5.4, 14, 9, 10.8, 0.13); b.rod([-54.2, -18.5, z + 6], [-53.9, -18.5, z + 6], 3.2, 0.7, 16); // USB B and power jack
    chip(b, 8, 0, z, 14, 14); chip(b, -30, 9, z, 5.5); strip(b, -12, 24, z, 10); strip(b, 11.5, 24, z, 8); strip(b, 33.5, 24, z, 8); strip(b, -9, -24, z, 8); strip(b, 13, -24, z, 8); strip(b, 35, -24, z, 8); strip(b, 46.5, 0, z, 16, 2, false);
    b.box(-20, 4, z + 1.8, 11, 4.4, 3.4, 0.85); can(b, -30, -12, z, 3.3, 5.6); can(b, -21.5, -12, z, 3.3, 5.6); b.box(-38, -8, z + 1, 6.5, 6.5, 1.8, 0.14); b.box(-38, -4.2, z + 0.5, 6, 2.4, 0.6, 0.85); b.box(-36, 21, z + 1.6, 6, 6, 3.2, 0.7); b.post(-36, 21, z + 3.2, 1.7, 1, 0.9, 12); // crystal, capacitors, regulator, reset button
    strip(b, 25, 0, z, 3, 2, false, 5); strip(b, -24, 14, z, 3, 2, false, 5); passives(b, z, [[-12, 9], [-12, 5], [-12, 1], [-12, -3], [-12, -7], [-5, 12], [0, 12], [18, 12], [18, -11], [12, -12], [6, -12], [34, 8], [34, 3], [34, -3], [34, -8], [-28, 2], [-28, -2], [38, 13], [38, -13]]);
    for (const y of [-6, -2, 2]) b.box(30, y, z + 0.5, 2, 1.2, 1, 1.15); for (const [x, y] of MEGA) screw(b, x - 3, y, z, 2.3);
  });
  b.at(T(-83.5, 0, 76), () => { // L298N motor driver across the back
    b.add(slab(rect(43, 46, 2), 1.6, S.flatMap((s) => S.map((q): P2[] => disc(1.6, s * 17.5, q * 17.5, 10)))), 0.26); const z = 1.6;
    for (const s of S) b.at(T(4, s * 9.2, z), () => { b.box(0, 0, 13, 23, 2.6, 24, 0.55); for (const x of [-10, -5, 0, 5, 10]) b.box(x, s * 4.2, 13, 1.7, 7, 24, 0.6); b.box(0, -s * 3, 8, 19, 3.6, 15, 0.13); b.box(0, -s * 2.4, 17, 13, 2, 4, 0.8); for (const x of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) b.box(x, -s * 5.4, 1.6, 1, 1.4, 3, 0.85); }); // upright finned heatsinks on the two bridge chips
    for (const [x, y, n, across] of [[-16.5, 0, 3, 1], [4, 19.6, 2, 0], [4, -19.6, 2, 0]]) { const l = n * 5.1, out = across ? -1 : y > 0 ? 1 : -1; b.box(x, y, z + 5, across ? 8 : l, across ? l : 7, 10, 0.42); for (let i = 0; i < n; i++) { const p = (i - (n - 1) / 2) * 5.1; b.post(x + (across ? 0 : p), y + (across ? p : 0), z + 10, 1.8, 0.12, 0.95, 12); b.box(x + (across ? out * 4.05 : p), y + (across ? p : out * 3.55), z + 3.4, across ? 0.1 : 3, across ? 3 : 0.1, 3.4, 0.08); } } // screw terminals
    can(b, -14, 14, z, 4, 9.5); can(b, -14, -14, z, 4, 9.5); strip(b, 18.5, 0, z, 6, 1, false, 6); passives(b, z, [[15, 11], [15, -11], [-7, 0], [-9, 4]]);
  });
  b.at(T(84, 0, 70), () => { // hobby servo with a perforated horn
    b.box(0, 0, 15, 19, 40, 26, 0.24); b.box(0, 0, 26, 19, 54, 2.6, 0.24); b.box(0, 0, 30.5, 19, 40, 5, 0.3); b.box(0, 0, 12, 19.3, 26, 11, 0.7); for (const s of S) for (const x of [-5, 5]) { b.post(x, s * 23.5, 27.3, 2, 1, 0.85, 10); b.post(x, s * 23.5, 0, 2, 24.7, 0.75, 6); }
    b.post(0, 10, 33, 6.5, 2.4, 0.35, 22); b.post(0, 10, 35.4, 3, 3.4, 0.85, 14);
    b.add(slab([[-5, 6], [-4, 32], [-1.5, 35], [1.5, 35], [4, 32], [5, 6], [32, 4], [35, 1.5], [35, -1.5], [32, -4], [5, -6], [4, -32], [1.5, -35], [-1.5, -35], [-4, -32], [-5, -6], [-32, -4], [-35, -1.5], [-35, 1.5], [-32, 4]], 2.4, range(4, (k) => range(4, (i) => disc(1.3, (12 + 6 * i) * cos(k * PI / 2), (12 + 6 * i) * sin(k * PI / 2), 10))).flat()), 0.92, T(0, 10, 38, 0, 0, 0.5, 0.8, 0.8, 1)); screw(b, 0, 10, 40.4, 2.6);
  });
}
export const PILLAR: P2[] = [[29, -35], [29, 35], [-78, -35], [-78, 35]]; // standoffs that carry the lidar
export const PI_HOLES: P2[] = [[-58.5, -54.5], [-0.5, -54.5], [-58.5, -5.5], [-0.5, -5.5]];
export function deck(b: Build) { // light upper frame on four brass standoffs
  b.add(slab(rect(168, 130, 12), 3, [rect(40, 34, 4, -30, -30), rect(46, 30, 4, -24, 35), rect(18, 40, 4, 44, 0), ...range(9, (i) => disc(1.9, -76 + 19 * i, 60, 10)), ...range(9, (i) => disc(1.9, -76 + 19 * i, -60, 10)), disc(4, 62, 20), disc(4, 62, -20)]), 0.45, T(0, 0, 122));
  for (const [x, y] of STAND) { spacer(b, x, y, 70, 26, 3); spacer(b, x, y, 96, 26, 3); screw(b, x, y, 125); } for (const [x, y] of PI_HOLES) spacer(b, x, y, 125, 5, 2.5, 0.85);
}
export function upper(b: Build) {
  b.at(T(-22, -30, 130), () => { // Raspberry Pi 4, ports to the rear
    const z = 1.5; b.add(slab(rect(85, 56, 3), 1.5, PI_HOLES.map(([x, y]) => disc(1.4, x + 22, y + 30, 10))), 0.3);
    b.box(7, 2, z + 1.2, 15, 15, 2.4, 0.85); b.box(7, 2, z + 2.42, 12, 12, 0.1, 0.65); b.box(-9, 2, z + 0.6, 10, 14.5, 1, 0.12); chip(b, -23, 8, z, 7.5); chip(b, -23, -7, z, 6); b.box(30, 13, z + 0.9, 12, 10, 1.6, 0.75); // CPU lid, memory, USB and network chips, radio shield
    for (const y of [18.5, 0.5]) { b.box(-36, y, z + 8, 18, 13.5, 16, 0.8); for (const q of [4.6, 11.6]) { b.box(-45.02, y, z + q, 0.1, 11.4, 5.2, 0.08); b.box(-45.08, y, z + q + 0.8, 0.1, 9.6, 1.4, 0.7); } b.box(-36, y, z + 16.02, 9, 2, 0.1, 0.3); } // USB stacks
    b.box(-35.5, -18.5, z + 6.8, 21.5, 16, 13.5, 0.75); b.box(-46.3, -18.5, z + 6.2, 0.1, 11.6, 9, 0.08); for (const y of [-24, -13]) b.box(-46.35, y, z + 11.6, 0.1, 2.4, 1.8, 1.1); // network jack
    strip(b, 10, 24.5, z, 20, 2, true, 7); b.box(31.5, -25.5, z + 1.6, 9, 7.4, 3.2, 0.8); for (const x of [17, 3.5]) b.box(x, -25, z + 1.5, 7, 7.6, 3, 0.8); b.box(-11, -23, z + 3, 7, 12, 6, 0.13); b.rod([-11, -29, z + 3], [-11, -31.5, z + 3], 3, 0.2, 14); // GPIO, USB C, two micro HDMI, audio
    b.box(39, 2, z + 2.6, 2.6, 21, 5.2, 0.9); b.box(-3.5, -16, z + 2.6, 2.6, 21, 5.2, 0.9); passives(b, z, [[18, 12], [20, 5], [20, -2], [18, -12], [10, -12], [3, -12], [24, -4], [27, -12], [-16, 12], [-16, -2], [-16, -12], [27, 4], [33, -14]]); for (const [x, y] of PI_HOLES) screw(b, x + 22, y + 30, z, 2.1);
  });
  b.at(T(-22, 36, 125), () => { // battery pack: two cells in a black holder
    b.box(0, 0, 1.2, 78, 42, 2.4, 0.15); for (const s of S) { b.box(0, s * 20, 8, 78, 2, 13, 0.15); b.box(s * 38, 0, 8, 2, 42, 13, 0.15); b.rod([-33, s * 9.6, 11.5], [32, s * 9.6, 11.5], 9, 0.7, 26); b.rod([32, s * 9.6, 11.5], [34, s * 9.6, 11.5], 3.2, 0.95, 14); b.rod([-33, s * 9.6, 11.5], [-31, s * 9.6, 11.5], 9.05, 0.95, 26); b.rod([24, s * 9.6, 11.5], [28, s * 9.6, 11.5], 9.06, 0.2, 26); }
    b.box(0, 0, 5, 72, 1.2, 6, 0.15); for (const x of [-16, 14]) { b.box(x, 0, 20.8, 7, 30, 0.8, 0.13); for (const s of S) b.box(x, s * 21.2, 11, 7, 0.8, 19, 0.13); }
  });
  b.at(T(58, -20, 125), () => { // BNO055 breakout
    for (const s of S) for (const x of S) spacer(b, x * 8, s * 10.5, 0, 4, 1.8, 0.85); b.add(slab(rect(20, 27, 2), 1.6, S.flatMap((s) => S.map((x): P2[] => disc(1.3, x * 7.4, s * 10.8, 10)))), 0.34, T(0, 0, 4)); b.box(0, 1, 6.3, 5.4, 4, 1.3, 0.1); b.post(-1.7, 2, 6.95, 0.5, 0.05, 0.8, 8); b.box(0, 7, 6.2, 3.2, 1.6, 1, 0.85); b.box(0, -5, 6.1, 3, 2.8, 1, 0.14); passives(b, 5.6, [[-5, 3], [-5, -1], [5, 3], [5, -1]]); strip(b, 8.4, 0, 5.6, 7, 1, false, 4);
  });
}
const HX = -10, MX = -62; // lidar head and motor centres
/** outline of a belt around the two pulleys */
const loop = (a: number, c: number): P2[] => { const k = Math.acos((a - c) / (HX - MX)); return [...range(25, (i): P2 => { const t = -(PI - k) + (2 * (PI - k) * i) / 24; return [HX + a * cos(t), a * sin(t)]; }), ...range(13, (i): P2 => { const t = PI - k + (2 * k * i) / 12; return [MX + c * cos(t), c * sin(t)]; })]; };
export function lidar(b: Build) { // RPLIDAR A1 base: housing, motor and belt
  for (const [x, y] of PILLAR) { spacer(b, x, y, 125, 35, 2.8); screw(b, x, y, 163, 2.5); }
  b.add(slab(rect(122, 84, 9, -24.5), 3, [...PILLAR.map(([x, y]) => disc(1.8, x, y, 10)), rect(30, 12, 3, -30, 31), rect(30, 12, 3, -30, -31)]), 0.5, T(0, 0, 160));
  b.add(slab(loop(36, 20), 8, []), 0.16, T(0, 0, 167)); b.add(slab(loop(37.5, 21.5), 2), 0.24, T(0, 0, 175)); for (const [x, y] of [[14, 27], [14, -27], [-34, 27], [-34, -27]]) { spacer(b, x, y, 163, 4, 2.6, 0.8); b.post(x, y, 177, 1.8, 0.8, 0.7, 12); }
  b.add(slab(loop(33.5, 7), 2.6, [loop(32, 5.5)]), 0.5, T(0, 0, 178.4)); b.post(MX, 0, 177, 5.6, 5.4, 0.9, 20); b.post(MX, 0, 182.4, 1.4, 3, 0.95, 10); b.post(MX, 0, 177, 11.5, 0.8, 0.7, 24); for (const s of S) b.post(MX, s * 8.6, 177.8, 1.6, 0.5, 0.2, 10); b.post(MX, 0, 151, 11, 16, 0.75, 24); b.post(MX, 0, 148.6, 4, 2.4, 0.5, 14); // belt, pulley and motor
  b.box(MX - 12, 16, 169, 8, 10, 5, 0.85);
}
export function head(b: Build) { // spins about its own z; the beam leaves along x
  b.add(slab(gear(31.5, 48, 0.9), 4), 0.3, T(0, 0, 177.6)); b.post(0, 0, 181.6, 34.5, 2.4, 0.2, 48);
  const face: P2[] = range(33, (i) => { const a = 0.72 + ((TAU - 1.44) * i) / 32; return [34 * cos(a), 34 * sin(a)]; }); b.add(slab(face, 19), 0.3, T(0, 0, 184)); b.add(slab(face.map(([x, y]): P2 => [x * 1.02, y * 1.02]), 2), 0.22, T(0, 0, 203));
  for (const [y, r] of [[13, 6.2], [-10, 8]]) { b.rod([24, y, 193.5], [28, y, 193.5], r + 1.2, 0.14, 22); b.rod([28, y, 193.5], [28.4, y, 193.5], r, 0.9, 22); b.rod([28.4, y, 193.5], [28.6, y, 193.5], r * 0.55, 0.08, 18); } // laser and camera lenses
  b.post(0, 0, 205, 9, 0.2, 0.8, 24); b.post(0, 0, 205.2, 6.6, 0.2, 0.2, 24); b.add(slab([[22, 0], [15, 5], [15, -5]], 0.3), 0.95, T(0, 0, 205)); for (const a of range(3, (i) => 1 + i * 2.1)) b.post(27 * cos(a), 27 * sin(a), 205, 1.8, 0.4, 0.7, 10);
}
export const HEAD = HX;

/** wires: [layer, point, layer, point, width, tone]. Layers: 0 motors, 1 plate, 2 boards, 3 deck, 4 Pi and battery, 5 lidar */
export const WIRES: [number, [number, number, number], number, [number, number, number], number, number][] = [
  ...S.flatMap((s) => S.flatMap((q): typeof WIRES => [[0, [q * 11, s * 80, AXLE], 2, [-82, s * 24, 81], 1, 0.85], [0, [q * 11, s * 68, AXLE], 2, [-77, s * 24, 81], 1, 0.25]])),
  ...range(6, (i): typeof WIRES[0] => [2, [-64, -6.35 + 2.54 * i, 86], 2, [-32 + 2.54 * i, -24, 89], 0.7, i % 2 ? 0.85 : 0.35]),
  ...range(3, (i): typeof WIRES[0] => [2, [74, -12 - 2.5 * i, 78], 2, [30 + 2.54 * i, -24, 89], 0.8, 0.25 + 0.3 * i]),
  ...range(4, (i): typeof WIRES[0] => [4, [66.4, -24 + 2.54 * i, 136], 4, [0 + 2.54 * i, -6.8, 139], 0.7, 0.3 + 0.18 * i]),
  [4, [-61, 27, 136], 2, [-103, 5, 82], 1.2, 0.9], [4, [-61, 45, 136], 2, [-103, 0, 82], 1.2, 0.2], [4, [-68, -11, 136], 2, [-54, 9.5, 86], 1.9, 0.7], [5, [-78, 16, 169], 4, [-68, -29, 143], 1.7, 0.3],
];
