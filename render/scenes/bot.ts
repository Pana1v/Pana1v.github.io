// ABU Robocon 2023, "Casting Flowers over Angkor Wat": the ring-throwing robot empties two racks and lands six rings on the temple poles.
import { arc, bake, disc, gear, hose, rect, slab, upright, type P2 } from '../bot-build';
import { arm, base, body, channel, CX, DOWN, gate, grip, hold, LOOP, piston, POLES, RACK, REACH, ring, throws, TIERS, tray, turret, XF, YA, yaw, ZA, ZC, ZF } from '../bot-throw';
import { at, between, cos, mul, PI, range, sin, T, TAU, THREE, type Scene3D, type V3 } from '../kit';

const WHEEL = 0.076, WX = 0.36, WY = 0.425, WEST = -1.25;
export default { seconds: LOOP, limits: { solids: 500 }, async build(w) {
  // ---- field: a three-step terrace with stairs, corner towers and eleven poles
  const field = bake(w, (b) => {
    let low = 0;
    TIERS.forEach(([s, top], i) => {
      b.box(CX, 0, (low + top) / 2, s * 2 - 0.05, s * 2 - 0.05, top - low, 0.2 + 0.05 * i); b.box(CX, 0, top - 0.02, s * 2, s * 2, 0.04, 0.3 + 0.06 * i); b.box(CX, 0, low + 0.02, s * 2 + 0.03, s * 2 + 0.03, 0.04, 0.26 + 0.05 * i);
      for (const a of range(4, (k) => k * PI / 2)) b.at(mul(T(CX, 0, low, 0, 0, a), T(s)), () => { // stairs on every side, between cheek walls
        for (const k of range(3, (q) => q)) b.box(0.05 - 0.035 * k, 0, (k + 0.5) * 0.0375, 0.1, i ? 0.24 : 0.34, 0.0375 * (k + 1), 0.34);
        for (const y of [-1, 1]) b.box(0.03, y * (i ? 0.15 : 0.2), 0.06, 0.12, 0.05, 0.12, 0.42);
        if (i < 2) { const c = s - 0.07; b.at(T(-0.07, c), () => { b.box(0, 0, top - low + 0.04, 0.11, 0.11, 0.08, 0.36); [0.045, 0.036, 0.025].forEach((r, n) => b.post(0, 0, top - low + 0.08 + 0.035 * n, r, 0.035, 0.42, 10, 0.8)); b.post(0, 0, top - low + 0.185, 0.018, 0.05, 0.5, 10, 0.1); }); }
      }); low = top;
    });
    POLES.forEach(([x, y, foot, top], i) => {
      const r = i ? 0.016 : 0.019; b.post(x, y, foot, 0.062, 0.02, 0.5, 20); b.post(x, y, foot, r, top - foot - 0.006, i < 3 ? 0.95 : 0.8, 16); b.ball(x, y, top - 0.008, r, 1, 0.008);
      for (const q of range(i ? i < 3 ? 2 : 1 : 3, (n) => n)) b.post(x, y, top - 0.11 - 0.07 * q, r + 0.0006, 0.035, 0.16, 16); // bands show the pole class
    });
  });
  const rack = bake(w, (b) => {
    b.post(0, 0, -0.55, 0.026, 0.99, 0.6, 20); b.post(0, 0, 0.424, 0.072, 0.01, 0.55, 28); b.post(0, 0, 0.4, 0.045, 0.024, 0.4, 20, 1.4); b.post(0, 0, 0.434, 0.02, 0.06, 0.85, 16, 0.8);
    for (const a of range(3, (k) => k * TAU / 3)) b.at(T(0, 0, 0, 0, 0, a), () => b.add(slab([[0.026, 0.33], [0.068, 0.42], [0.026, 0.42]], 0.008), 0.45, mul(T(0, 0.004), upright(0, 0, 0))));
  }, 2);
  const stand = bake(w, (b) => {
    b.add(slab(rect(0.34, 0.34, 0.05), 0.03, [disc(0.075, 0, 0, 24)]), 0.3); b.add(slab(rect(0.24, 0.24, 0.04), 0.03, [disc(0.05, 0, 0, 24)]), 0.42, T(0, 0, 0.03)); b.add(slab(disc(0.05, 0, 0, 24), 0.05, [disc(0.03, 0, 0, 24)]), 0.6, T(0, 0, 0.06));
    for (const x of [-1, 1]) for (const y of [-1, 1]) { b.post(x * 0.13, y * 0.13, 0.03, 0.012, 0.012, 0.7, 6); b.rod([x * 0.085, y * 0.085, 0.06], [x * 0.035, y * 0.035, 0.1], 0.007, 0.5); }
  }, 2);
  const hoop = bake(w, (b) => { // rope ring with three taped joints, so its spin can be seen
    const tone = 0.95; b.add(new THREE.TorusGeometry(0.09, 0.011, 10, 48), tone);
    for (const a of range(3, (k) => k * TAU / 3)) b.at(T(0, 0, 0, 0, 0, a), () => b.add(new THREE.TorusGeometry(0.09, 0.0116, 10, 8, 0.34), 0.12));
  }, 14);

  // ---- the robot
  const frame = bake(w, (b) => {
    for (const s of [-1, 1]) {
      b.bar([-0.45, s * 0.355, 0.125], [0.45, s * 0.355, 0.125]); b.bar([s * 0.435, -0.34, 0.125], [s * 0.435, 0.34, 0.125]); b.bar([s * 0.2, -0.34, 0.125], [s * 0.2, 0.34, 0.125]);
      b.bar([XF, s * 0.355, 0.14], [XF, s * 0.355, 0.8]); b.bar([XF, s * 0.185, 0.4], [XF, s * 0.34, 0.4]); // arm masts
      for (const q of [-1, 1]) {
        b.bar([XF + q * 0.2, s * 0.355, 0.15], [XF + q * 0.012, s * 0.355, 0.5], 0.02); b.bar([XF + q * 0.19, s * 0.17, 0.14], [XF + q * 0.19, s * 0.17, 0.385]);
        b.add(slab([[0, 0], [0.07, 0], [0, 0.07]], 0.006), 0.75, mul(T(XF + q * 0.015, s * 0.34, 0.144, 0, 0, q > 0 ? 0 : PI), T(0, 0.003), upright(0, 0, 0))); // corner gussets
        b.add(slab([[0, 0], [0.06, 0], [0, 0.06]], 0.005), 0.75, T(-q * 0.42, -s * 0.34, 0.141, 0, 0, q > 0 ? (s > 0 ? 0 : -PI / 2) : s > 0 ? PI / 2 : PI));
        // wheel module: hanging plates, axle, gear motor with encoder
        b.add(slab(rect(0.1, 0.12, 0.02), 0.006, [disc(0.014, 0, -0.03)]), 0.7, mul(T(q * WX, s * 0.378, 0.1), upright(0, 0, 0)));
        b.rod([q * WX, s * 0.34, WHEEL], [q * WX, s * 0.46, WHEEL], 0.009, 0.8, 12); b.rod([q * WX, s * 0.29, WHEEL], [q * WX, s * 0.335, WHEEL], 0.027, 0.5, 20); b.rod([q * WX, s * 0.19, WHEEL], [q * WX, s * 0.29, WHEEL], 0.022, 0.75, 20); b.rod([q * WX, s * 0.172, WHEEL], [q * WX, s * 0.19, WHEEL], 0.019, 0.15, 20);
      }
      b.bar([XF + s * 0.19, -0.185, 0.4], [XF + s * 0.19, 0.185, 0.4]); b.bar([XF - 0.175, s * 0.17, 0.4], [XF + 0.175, s * 0.17, 0.4]);
      // arm bearings, shaft and its gear motor
      for (const q of [-1, 1]) b.add(slab(rect(0.1, 0.07, 0.016, 0.03), 0.01, [disc(0.014, YA - 0.355)]), 0.75, mul(T(XF + q * 0.045, s * 0.355, ZA, 0, 0, s * PI / 2), upright(0, 0, 0)));
      b.rod([XF - 0.085, s * YA, ZA], [XF + 0.075, s * YA, ZA], 0.011, 0.9, 14); b.rod([XF - 0.13, s * YA, ZA], [XF - 0.07, s * YA, ZA], 0.032, 0.5, 22); b.rod([XF - 0.23, s * YA, ZA], [XF - 0.13, s * YA, ZA], 0.025, 0.8, 22); b.rod([XF - 0.245, s * YA, ZA], [XF - 0.23, s * YA, ZA], 0.02, 0.15, 18);
      b.post(XF, s * 0.355, 0.8, 0.017, 0.008, 0.15, 12);
      // air bottles in saddles, with valve neck and gauge
      b.at(T(-0.24, s * 0.265, 0.2), () => {
        b.rod([-0.12, 0, 0], [0.12, 0, 0], 0.048, 0.9, 28); b.at(T(-0.12), () => b.ball(0, 0, 0, 0.048, 0.9)); b.at(T(0.12), () => b.ball(0, 0, 0, 0.048, 0.9)); b.rod([-0.19, 0, 0], [-0.16, 0, 0], 0.014, 0.6, 12); b.rod([-0.18, 0, 0], [-0.18, 0, 0.035], 0.007, 0.6, 10); b.rod([-0.192, 0, 0.045], [-0.172, 0, 0.045], 0.018, 0.85, 18);
        for (const x of [-0.07, 0.07]) { b.rod([x - 0.01, 0, 0], [x + 0.01, 0, 0], 0.0495, 0.15, 28); b.box(x, 0, -0.045, 0.03, 0.08, 0.022, 0.4); }
      });
    }
    b.add(slab(rect(0.84, 0.66, 0.03), 0.004, [rect(0.13, 0.2, 0.02, 0.1, 0), ...[-1, 1].flatMap((s): P2[][] => [rect(0.12, 0.1, 0.02, 0.3, s * 0.27), ...range(4, (k): P2[] => disc(0.008, 0.19, s * (0.05 + 0.07 * k)))])]), 0.28, T(0, 0, 0.142));
    // turntable bearing, pinion and yaw motor
    b.add(slab(disc(0.145, XF, 0, 40), 0.01, [disc(0.09, XF, 0, 32)]), 0.6, T(0, 0, 0.412)); b.post(0.1, 0, 0.36, 0.026, 0.05, 0.5, 20); b.post(0.1, 0, 0.27, 0.021, 0.09, 0.8, 20); b.box(0.1, 0, 0.408, 0.07, 0.08, 0.006, 0.6);
    // drive battery, strapped down
    b.box(XF, 0, 0.185, 0.17, 0.1, 0.075, 0.22); b.box(XF, 0, 0.2235, 0.1, 0.07, 0.002, 0.7); for (const x of [-0.055, 0.055]) b.box(XF + x, 0, 0.186, 0.016, 0.106, 0.08, 0.5);
    // rear deck: controller boards in an open tray, power switch on a post
    b.box(-0.365, 0, 0.152, 0.12, 0.3, 0.012, 0.5); b.at(T(-0.365, 0, 0.17), () => {
      for (const [y, l] of [[-0.085, 0.11], [0.06, 0.16]]) { b.box(0, y, 0, 0.1, l, 0.004, 0.3); b.box(0.012, y, 0.006, 0.034, 0.034, 0.006, 0.12); b.box(-0.038, y, 0.01, 0.014, l * 0.8, 0.018, 0.14); b.box(0.042, y - l * 0.25, 0.009, 0.014, 0.03, 0.014, 0.85); b.box(0.042, y + l * 0.2, 0.009, 0.014, 0.022, 0.014, 0.6); for (const q of [-1, 1]) b.post(-0.008, y + q * l * 0.33, 0.002, 0.008, 0.02, 0.75, 14); }
    });
    b.bar([-0.435, 0.3, 0.14], [-0.435, 0.3, 0.34], 0.02); b.box(-0.435, 0.3, 0.365, 0.055, 0.055, 0.05, 0.75); b.post(-0.435, 0.3, 0.39, 0.012, 0.014, 0.4, 14); b.post(-0.435, 0.3, 0.404, 0.024, 0.014, 0.95, 20, 0.85);
    // front deck: four motor drivers with finned heatsinks
    for (const y of [-0.24, -0.08, 0.08, 0.24]) b.at(T(0.32, y, 0.146), () => { b.box(0, 0, 0.006, 0.13, 0.1, 0.006, 0.28); b.box(-0.012, 0, 0.015, 0.084, 0.08, 0.012, 0.5); for (const k of [-1.5, -0.5, 0.5, 1.5]) b.box(-0.012, k * 0.022, 0.034, 0.084, 0.007, 0.028, 0.6); b.box(0.05, 0, 0.018, 0.018, 0.08, 0.018, 0.14); for (const k of [-0.025, 0, 0.025]) b.box(0.05, k, 0.0275, 0.008, 0.01, 0.001, 0.9); });
    // solenoid valve bank on the tower side, facing out
    for (const s of [-1, 1]) b.at(T(XF, s * 0.2, 0.3), () => { b.box(0, 0, 0, 0.27, 0.022, 0.09, 0.45); for (const k of range(5, (q) => q - 2)) { b.box(k * 0.05, s * 0.024, 0.006, 0.036, 0.028, 0.06, 0.8); b.box(k * 0.05, s * 0.024, 0.044, 0.026, 0.024, 0.016, 0.14); b.rod([k * 0.05, s * 0.03, -0.03], [k * 0.05, s * 0.055, -0.03], 0.007, 0.6, 10); } });
    // air lines and looms that stay with the frame
    for (const s of [-1, 1]) {
      b.tube([[-0.42, s * 0.265, 0.2], [-0.45, s * 0.25, 0.24], [-0.36, s * 0.2, 0.27], [-0.25, s * 0.2, 0.285]], 0.006, 0.7, 20);
      range(3, (k) => b.tube([[XF + (k - 1) * 0.05, s * 0.255, 0.27], [XF + (k - 1) * 0.05 + 0.01, s * 0.3, 0.25 - 0.01 * k], [XF + 0.03, s * 0.325, 0.35], [XF + 0.022, s * 0.335 + s * 0.004 * k, 0.55], [XF + 0.03, s * 0.37, ZA - 0.05]], 0.005, k === 1 ? 0.3 : 0.75, 28));
      b.tube([[0.25, s * 0.08, 0.165], [0.2, s * 0.11, 0.18], [0.06, s * 0.13, 0.165], [-0.2, s * 0.13, 0.165], [-0.31, s * 0.1, 0.18]], 0.007, 0.14, 26);
      for (const q of [-1, 1]) b.tube([[q * 0.3, s * 0.22, 0.16], [q * 0.33, s * 0.17, 0.19], [q * WX, s * 0.15, 0.13], [q * WX, s * 0.176, WHEEL]], 0.005, 0.2, 16);
    }
  });
  const wheels = [-1, 1].map((hand) => bake(w, (b) => { // mecanum: nine barrel rollers at 45 degrees between two side plates
    const barrel = new THREE.LatheGeometry([0.006, 0.0105, 0.0128, 0.0135, 0.0128, 0.0105, 0.006].map((r, i) => new THREE.Vector2(r, (i - 3) * 0.0092)), 12);
    for (const a of range(9, (k) => k * TAU / 9)) {
      const d = new THREE.Vector3(-sin(a), hand, cos(a)).normalize(); b.add(barrel, 0.3, new THREE.Matrix4().compose(new THREE.Vector3(0.0625 * cos(a), 0, 0.0625 * sin(a)), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d), new THREE.Vector3(1, 1, 1)));
    }
    for (const y of [-0.019, 0.025]) b.add(slab(gear(0.05, 9, 0.006), 0.005, [disc(0.012), ...range(5, (k) => disc(0.011, 0.031 * cos(k * TAU / 5), 0.031 * sin(k * TAU / 5)))]), 0.8, mul(T(0, y), upright(0, 0, 0)));
    b.rod([0, -0.03, 0], [0, 0.03, 0], 0.016, 0.6, 16);
  }, 2));
  const pinion = bake(w, (b) => { b.add(slab(gear(0.035, 10, 0.007), 0.016, [disc(0.008)]), 0.85); b.post(0, 0, -0.01, 0.007, 0.036, 0.6, 10); });
  const cheek: P2[] = [[-0.095, 0.441], [0.095, 0.441], [0.04, 0.68], [0.022, 0.7], [-0.022, 0.7], [-0.04, 0.68]];
  const tower = bake(w, (b) => {
    b.add(slab(gear(0.15, 44, 0.009), 0.014, [disc(0.07, 0, 0, 28)]), 0.7, T(0, 0, 0.423)); b.add(slab(disc(0.14, 0, 0, 36), 0.005, [disc(0.06, 0, 0, 28)]), 0.4, T(0, 0, 0.437));
    for (const s of [-1, 1]) {
      b.add(slab(cheek, 0.006, [disc(0.012, 0, 0.665), [[-0.06, 0.465], [0.06, 0.465], [0.022, 0.615], [-0.022, 0.615]]]), 0.75, mul(T(0, s * 0.122 + 0.003), upright(0, 0, 0)));
      b.box(0, s * 0.112, 0.45, 0.17, 0.02, 0.02, 0.5); b.rod([0, s * 0.108, ZC], [0, s * 0.134, ZC], 0.018, 0.9, 18);
      for (const q of [-1, 1]) { b.rod([q * 0.08, s * 0.142, 0.44], [q * 0.08, s * 0.142, 0.945], 0.006, 0.8, 12); for (const z of [ZF + 0.008, 0.925]) b.rod([q * 0.08, s * 0.142, z], [q * 0.066, s * 0.096, z], 0.0045, 0.6, 8); b.ball(q * 0.08, s * 0.142, 0.947, 0.009, 0.3); }
      // pancake cylinders that move the feeder plates
      b.box(0, s * 0.196, ZF - 0.008, 0.06, 0.05, 0.022, 0.55); b.box(0, s * 0.196, ZF + 0.03, 0.06, 0.05, 0.022, 0.55); b.box(0, s * 0.215, ZF + 0.01, 0.07, 0.006, 0.07, 0.75); b.rod([0.03, s * 0.21, ZF - 0.02], [0.08, s * 0.142, ZF - 0.06], 0.005, 0.7); b.rod([-0.03, s * 0.21, ZF - 0.02], [-0.08, s * 0.142, ZF - 0.06], 0.005, 0.7);
    }
    for (const [z, flare] of [[ZF + 0.002, 0], [0.925, 0.008]]) b.add(slab(disc(0.119 + flare, 0, 0, 40), 0.01, [disc(0.106 + flare / 2, 0, 0, 40)]), 0.85, T(0, 0, z));
    for (const a of range(8, (k) => (k + 0.5) * TAU / 8)) b.post(0.112 * cos(a), 0.112 * sin(a), ZF, 0.0045, 0.105, 0.7, 8);
    b.box(0.118, 0, 0.455, 0.03, 0.05, 0.03, 0.6);
  });
  const chute = bake(w, (b) => { // origin: where the ring sits; x runs up the channel
    b.add(slab(rect(0.53, 0.2, 0.01, 0.135), 0.005, [rect(0.2, 0.03, 0.008, 0.27), ...[-1, 1].flatMap((s) => range(4, (k): P2[] => disc(0.016, 0.1 + 0.08 * k, s * 0.06)))]), 0.5, T(0, 0, -0.0165));
    for (const s of [-1, 1]) {
      b.box(0.135, s * 0.1065, 0.005, 0.53, 0.007, 0.046, 0.8); b.box(0.27, s * 0.1, 0.0265, 0.25, 0.02, 0.004, 0.8); b.box(-0.27, s * 0.05, -0.022, 0.33, 0.012, 0.02, 0.6);
      b.rod([-0.42, s * 0.019, 0.019], [-0.175, s * 0.019, 0.019], 0.0035, 0.85, 8); b.rod([-0.42, s * 0.019, -0.019], [-0.175, s * 0.019, -0.019], 0.0035, 0.85, 8); b.rod([0.38, s * 0.113, 0.005], [0.38, s * 0.12, 0.005], 0.009, 0.3, 10);
    }
    for (const x of [-0.09, 0.05, 0.2, 0.37]) b.box(x, 0, -0.025, 0.02, 0.21, 0.014, 0.55);
    b.rod([-0.41, 0, 0], [-0.19, 0, 0], 0.02, 0.9, 22); for (const x of [-0.42, -0.182]) b.box(x, 0, 0, 0.022, 0.054, 0.054, 0.4); for (const x of [-0.4, -0.2]) b.box(x, 0, -0.03, 0.022, 0.115, 0.008, 0.6);
    for (const x of [-0.42, -0.182]) b.rod([x, 0, 0.027], [x, 0, 0.042], 0.007, 0.7, 10); b.box(0.2, 0, -0.042, 0.03, 0.03, 0.024, 0.6);
  });
  const hitter = bake(w, (b) => { b.add(slab(arc(0.1025, 0.116, PI - 1.15, PI + 1.15, 20), 0.02), 0.95, T(0, 0, -0.01)); b.box(-0.122, 0, 0, 0.016, 0.05, 0.028, 0.5); for (const s of [-1, 1]) b.rod([-0.125, s * 0.02, 0], [-0.072, s * 0.082, 0], 0.005, 0.6, 8); });
  const plate = bake(w, (b) => b.add(slab([[-0.036, 0], [0.036, 0], [0.036, 0.09], [0.015, 0.1], [-0.015, 0.1], [-0.036, 0.09]], 0.004, [disc(0.012, 0, 0.06)]), 0.9), 4);
  const arms = [1, -1].map((s) => bake(w, (b) => b.at(T(0, 0, 0, 0, 0, 0, 1, s, 1), () => { // L-shaped arm
    b.rod([-0.034, 0, 0], [0.034, 0, 0], 0.03, 0.7, 24); b.bar([0, 0, 0.02], [0, 0, -DOWN - 0.0125], 0.025, 0.8); b.bar([0, 0.0125, -DOWN], [0, REACH - 0.16, -DOWN], 0.025, 0.8);
    b.at(T(0.013, 0.012, -DOWN + 0.012, PI / 2, 0, PI / 2), () => b.add(slab([[0, 0], [0.08, 0], [0, 0.08]], 0.004), 0.55)); b.at(T(-0.017, 0.012, -DOWN + 0.012, PI / 2, 0, PI / 2), () => b.add(slab([[0, 0], [0.08, 0], [0, 0.08]], 0.004), 0.55));
    b.rod([0, 0.07, -DOWN - 0.028], [0, 0.19, -DOWN - 0.028], 0.014, 0.9, 18); for (const y of [0.065, 0.185]) b.box(0, y, -DOWN - 0.026, 0.034, 0.014, 0.034, 0.4); b.rod([0, 0.19, -DOWN - 0.028], [0, 0.245, -DOWN - 0.028], 0.005, 0.95, 10);
    b.box(0, REACH - 0.147, -DOWN, 0.085, 0.034, 0.05, 0.55); for (const x of [-0.03, 0.03]) b.rod([x, REACH - 0.118, -DOWN - 0.032], [x, REACH - 0.118, -DOWN + 0.032], 0.008, 0.9, 12); for (const z of [-0.028, 0.028]) b.box(0, REACH - 0.127, -DOWN + z, 0.085, 0.034, 0.006, 0.7);
    b.tube([[0.03, 0, -0.03], [0.022, 0.03, -0.1], [0.02, 0.02, -0.18], [0.022, 0.06, -DOWN + 0.02], [0.016, 0.075, -DOWN - 0.01]], 0.0045, 0.3, 24);
  })));
  const claws = [1, -1].map((s) => [1, -1].map((h) => bake(w, (b) => b.at(T(0, 0, 0, 0, 0, 0, h, s, 1), () => { // half-circle jaw, origin at its hinge
    b.add(slab(arc(0.104, 0.114, -1.13, 1.45, 24), 0.044).translate(-0.03, 0.118, -0.022), 0.9); for (const a of [-0.9, 0, 1.1]) b.add(slab(arc(0.1015, 0.106, a, a + 0.25, 4), 0.05).translate(-0.03, 0.118, -0.025), 0.12); b.box(0.008, 0.008, 0, 0.03, 0.026, 0.03, 0.7, 0.7);
  }))));

  const floorLines = (a: V3, b: V3, wide = 2, alpha = 0.4) => w.lines.add(a, b, wide, alpha), out = throws.map((h) => h.free);
  return (u) => {
    const t = u * LOOP, sway = sin(TAU * u); w.fog = [5.2, 11];
    w.orbit([0.62 + 0.45 * base(t)[0], 0.03, 0.7], 4.6, -2.58 + 0.1 * sway, 0.3 + 0.03 * cos(TAU * u), 35);
    w.box.add(T(1, 0, -0.1, 0, 0, 0, 16, 16, 0.2), 0.05); field(T());
    for (const s of [-1, 1]) { floorLines([WEST, s * 1.45, 0.001], [5, s * 1.45, 0.001]); floorLines([WEST, s * 0.56, 0.001], [-0.35, s * 0.56, 0.001], 1.2, 0.3); stand(T(RACK[0], s * RACK[1])); rack(T(RACK[0], s * RACK[1], tray(t))); }
    for (const x of [WEST, 0.5, 1.3]) floorLines([x, -1.45, 0.001], [x, 1.45, 0.001], x > 1 ? 3 : 2, 0.45); // throw line, then the edge of the temple area
    w.grid(4, 0.5, 0.07, 1, 0, 0.0005);

    // wheels turn by what the floor makes them turn, with sideways drive included
    const [bx, by] = base(t), B = body(t), Y = turret(t), C = channel(t); frame(B);
    for (const q of [-1, 1]) for (const s of [-1, 1]) wheels[q * s > 0 ? 0 : 1](T(bx + q * WX, by + s * WY, WHEEL, 0, (bx - q * s * by) / WHEEL));
    pinion(mul(B, T(0.1, 0, 0.422, 0, 0, -yaw(t) * 4.4 + 0.1))); tower(Y); chute(C);
    const p = piston(t); hitter(mul(C, T(p))); w.cyl.add(between(at(C, -0.18), at(C, p - 0.12), 0.007), 0.95);
    for (const s of [-1, 1]) for (const [z, k] of [[ZF - 0.006, gate(t)], [ZF + 0.022, 1 - hold(t)]]) { // feeder plates: support below, hold-back above
      const y = s * (0.062 + 0.055 * k); plate(mul(Y, T(0, y, z, 0, 0, s > 0 ? 0 : PI))); w.cyl.add(between(at(Y, 0, y + s * 0.09, z), at(Y, 0, s * 0.18, z), 0.006), 0.9);
    }
    // elevation actuator
    const a = at(Y, 0.118, 0, 0.47), e = at(C, 0.2, 0, -0.05), mid = a.map((v, i) => v + (e[i] - v) * 0.62) as V3; w.cyl.add(between(a, mid, 0.017), 0.45); w.cyl.add(between(a, e, 0.008), 0.95); w.box.add(mul(Y, T(0.15, 0, 0.485, 0, 0.3, 0, 0.05, 0.036, 0.036)), 0.3);
    // air lines to the piston follow yaw and elevation
    [[-0.42, 1], [-0.182, -1]].forEach(([x, s]) => hose(w, [at(B, XF - 0.05, s * 0.19, 0.345), at(B, XF - 0.24, s * 0.16, 0.39), at(C, x - 0.02, s * 0.05, 0.09), at(C, x, 0, 0.04)], 0.0055, 0.75, 16));

    for (const side of [0, 1]) {
      const s = side ? -1 : 1, A = arm(side, t), g = 0.5 * grip(side, t); arms[side](A);
      [1, -1].forEach((h, i) => claws[side][i](mul(A, T(h * 0.03, s * (REACH - 0.118), -DOWN, 0, 0, -h * s * g))));
    }
    for (let i = 0; i < 6; i++) for (const k of [t, t - LOOP]) { const m = ring(i, k); if (m) hoop(m); }
    // the path just flown hangs in the air for a moment
    throws.forEach((h, i) => {
      const f = t - out[i]; if (f < 0 || f > h.hit + 0.7) return; const n = 40, end = Math.min(f, h.hit);
      const pts = range(n + 1, (k): V3 => { const q = end * k / n; return [h.from[0] + h.vx * q * cos(h.yaw), h.from[1] + h.vx * q * sin(h.yaw), h.from[2] + h.v * sin(h.lift) * q - 4.905 * q * q]; });
      w.lines.path(pts, 1.4, (q) => 0.55 * q * (1 - Math.max(0, f - h.hit) / 0.7));
    });
  };
} } satisfies Scene3D;
