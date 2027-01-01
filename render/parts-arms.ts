// Props and machines for the arms scene: Jetson hub, benches, cables, UMI-style gripper, xArm7 shell, deforming sheets.
import { at, between, clamp, cos, crease, floor, lerp, max, mul, PI, pulse, range, sin, sqrt, T, TAU, THREE, zUp, type Robot, type Solid, type V3, type World } from './kit';

type M4 = THREE.Matrix4;
export type Put = (s: Solid, m: M4, tone?: number) => void;

/** real-size bevelled boxes, one solid per size */
export function boxes(w: World) {
  const made = new Map<string, Solid>();
  return (x: number, y: number, z: number, r = 0.004) => {
    const key = [x, y, z, r].map((v) => v.toFixed(4)).join(); let s = made.get(key);
    if (!s) {
      const a = x / 2 - r, b = y / 2 - r, c = Math.min(a, b) * 0.25, p = new THREE.Shape();
      p.moveTo(-a + c, -b); p.lineTo(a - c, -b); p.quadraticCurveTo(a, -b, a, -b + c); p.lineTo(a, b - c); p.quadraticCurveTo(a, b, a - c, b); p.lineTo(-a + c, b); p.quadraticCurveTo(-a, b, -a, b - c); p.lineTo(-a, -b + c); p.quadraticCurveTo(-a, -b, -a + c, -b);
      const g = new THREE.ExtrudeGeometry(p, { depth: z - 2 * r, bevelSize: r, bevelThickness: r, bevelSegments: 2, curveSegments: 5 }); g.translate(0, 0, r - z / 2);
      made.set(key, (s = w.solid(crease(g, 0.5), 60)));
    }
    return s;
  };
}
export type Boxes = ReturnType<typeof boxes>;
export const lathe = (w: World, pts: number[][], limit = 2) => w.solid(crease(zUp(new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), 40)), 0.7), limit);
export const ring = (w: World, r: number, tube: number, limit = 4) => w.solid(new THREE.TorusGeometry(r, tube, 8, 48), limit);

/** a grid mesh whose points are rewritten every frame (cloth, liquid) */
export function sheet(w: World, nu: number, nv: number, look: (i: number, j: number) => number) {
  const g = new THREE.BufferGeometry(), n = (nu + 1) * (nv + 1), idx: number[] = [], id = (i: number, j: number) => j * (nu + 1) + i;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) idx.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('look', new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, k) => look(k % (nu + 1), floor(k / (nu + 1)))), 1)); g.setIndex(idx);
  const s = w.solid(g, 1), own = s.mesh.geometry, p = own.attributes.position as THREE.BufferAttribute;
  return (m: M4, tone: number, f: (i: number, j: number) => V3) => {
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.setXYZ(id(i, j), ...f(i, j));
    p.needsUpdate = true; own.computeVertexNormals(); s.add(m, tone);
  };
}

// ---- Jetson AGX Thor developer kit, in real metres -------------------------------------------------
/** ports: [x, z, width, height] on the front (-y) and back (+y) faces */
export const PORTS = {
  front: { dc: [-0.104, 0.0215, 0.011, 0.011], usbA1: [-0.08, 0.0172, 0.0145, 0.0062], usbA2: [-0.08, 0.0252, 0.0145, 0.0062], hdmi: [-0.054, 0.0175, 0.0155, 0.0058], dp: [-0.031, 0.0175, 0.0165, 0.0058], usbC1: [-0.0105, 0.0175, 0.0095, 0.0038], usbC2: [0.0075, 0.0175, 0.0095, 0.0038], rj45: [0.034, 0.0215, 0.0165, 0.0135], qsfp: [0.078, 0.0205, 0.044, 0.0115] },
  back: { rj1: [-0.085, 0.0215, 0.0165, 0.0135], rj2: [-0.03, 0.0215, 0.0165, 0.0135], usb1: [0.03, 0.0215, 0.0145, 0.0062], usb2: [0.085, 0.0215, 0.0145, 0.0062] },
} as const;
export function jetson(w: World, box: Boxes, put: Put, m: M4) {
  const p = (s: Solid, l: M4, t: number) => put(s, mul(m, l), t), b = (x: number, y: number, z: number, sx: number, sy: number, sz: number, t: number) => p(w.box, T(x, y, z, 0, 0, 0, sx, sy, sz), t);
  for (const x of [-0.104, 0.104]) for (const y of [-0.042, 0.042]) { p(w.cyl, T(x, y, 0.0022, 0, 0, 0, 0.0085, 0.0085, 0.0044), 0.08); p(w.cyl, T(x, y, 0.0052, 0, 0, 0, 0.006, 0.006, 0.002), 0.5); }
  p(box(0.238, 0.108, 0.006, 0.0015), T(0, 0, 0.0088), 0.24); b(0, 0, 0.0127, 0.241, 0.1105, 0.0018, 0.62); // tray, carrier board edge
  b(0, 0, 0.022, 0.228, 0.1, 0.0176, 0.1);
  for (const x of [-0.117, 0.117]) for (const y of [-0.0525, 0.0525]) { p(w.cyl, T(x, y, 0.022, 0, 0, 0, 0.0026, 0.0026, 0.0176), 0.7); } // standoffs
  // small parts along the board edge, between the connectors
  for (let i = 0; i < 46; i++) { const x = -0.113 + i * 0.005; b(x, -0.0532, 0.0143, 0.0022, 0.0018, 0.0015 + 0.0012 * (i % 3), i % 4 ? 0.35 : 0.8); }
  for (const [side, set] of [[-1, PORTS.front], [1, PORTS.back]] as const) for (const [name, [x, z, pw, ph]] of Object.entries(set)) {
    const y = side * 0.0515, out = side * 0.0562;
    if (name === 'dc') { p(w.cyl, T(x, y, z, PI / 2, 0, 0, pw / 2, pw / 2, 0.0095), 0.5); p(w.cyl, T(x, out, z, PI / 2, 0, 0, pw * 0.33, pw * 0.33, 0.0006), 0.02); p(w.cyl, T(x, out, z, PI / 2, 0, 0, 0.0009, 0.0009, 0.002), 0.9); continue; }
    b(x, y, z, pw + 0.0018, 0.0095, ph + 0.0018, 0.78); b(x, out, z, pw, 0.0006, ph, 0.02); // metal shell and its dark mouth
    if (name.startsWith('usb')) b(x, out + side * 0.0004, z + (pw > 0.012 ? 0.0011 : 0), pw * 0.8, 0.0004, ph * 0.28, 0.5);
    if (name.startsWith('rj')) { b(x, out + side * 0.0002, z - ph * 0.42, pw * 0.4, 0.0006, ph * 0.18, 0.6); for (let k = 0; k < 8; k++) b(x - 0.0049 + k * 0.0014, out + side * 0.0004, z + ph * 0.34, 0.0006, 0.0004, ph * 0.24, 0.85); for (const k of [-1, 1]) b(x + k * pw * 0.4, out + side * 0.0005, z - ph * 0.4, 0.002, 0.0006, 0.0016, 1.35); }
    if (name === 'qsfp') { b(x, out, z, 0.0012, 0.001, ph, 0.7); for (let k = 0; k < 14; k++) b(x - 0.0195 + k * 0.003, y * 0.97, z + ph / 2 + 0.0018, 0.0009, 0.0095, 0.0024, 0.75); }
  }
  // top: shroud, fins either side of the fan, screws
  p(box(0.243, 0.112, 0.0125, 0.0022), T(0, 0, 0.0372), 0.34); const top = 0.0434;
  for (const s of [-1, 1]) {
    b(0, s * 0.0532, top + 0.0062, 0.241, 0.0042, 0.0128, 0.4); b(s * 0.1188, 0, top + 0.0062, 0.0042, 0.108, 0.0128, 0.4);
    for (let i = 0; i < 16; i++) b(s * (0.0485 + i * 0.0045), 0, top + 0.0058, 0.0014, 0.101, 0.0118, 0.62);
    for (let i = 0; i < 9; i++) for (const t of [-1, 1]) { const y = 0.0505 * t, x = s * i * 0.0052, r = sqrt(0.0455 ** 2 - x * x); b(x, t * (r + (Math.abs(y) - r) / 2), top + 0.0058, 0.0014, max(0.003, Math.abs(y) - r), 0.0118, 0.62); }
  }
  for (const x of [-0.1188, 0.1188]) for (const y of [-0.0532, 0.0532]) { p(w.cyl, T(x, y, top + 0.0132, 0, 0, 0, 0.0028, 0.0028, 0.0014), 0.85); p(w.cyl, T(x, y, top + 0.014, 0, 0, 0, 0.0014, 0.0014, 0.0004), 0.05); }
  for (let i = 0; i < 40; i++) b(-0.1072 + i * 0.0055, -0.0558, 0.0372, 0.0026, 0.0012, 0.0072, 0.04); // intake slots
  for (let i = 0; i < 16; i++) for (const s of [-1, 1]) b(s * 0.1213, -0.045 + i * 0.006, 0.0372, 0.0012, 0.003, 0.0072, 0.04);
  p(w.cyl, T(0, 0, top + 0.0008, 0, 0, 0, 0.0445, 0.0445, 0.0012), 0.04); p(ring(w, 0.0452, 0.0016), T(0, 0, top + 0.0118), 0.8);
  for (const r of [0.0345, 0.0255, 0.0165]) p(ring(w, r, 0.0007), T(0, 0, top + 0.0124), 0.75);
  for (let i = 0; i < 6; i++) p(w.box, T(0.0285 * cos((i * PI) / 3), 0.0285 * sin((i * PI) / 3), top + 0.0124, 0, 0, (i * PI) / 3, 0.033, 0.0015, 0.0012), 0.75);
  p(w.cyl, T(0, 0, top + 0.0124, 0, 0, 0, 0.0125, 0.0125, 0.0014), 0.7);
  b(0.108, -0.0557, 0.0265, 0.0045, 0.0014, 0.0045, 0.6); b(0.108, -0.0557, 0.0185, 0.003, 0.0014, 0.003, 1.7); // power button and light
  // fan blades, turned each frame
  return (a: number) => { for (let i = 0; i < 9; i++) { const t = a + (i * TAU) / 9; w.box.add(mul(m, T(0.027 * cos(t), 0.027 * sin(t), top + 0.0065, 0, 0, t), T(0, 0, 0, 0.62, 0, 0.25, 0.031, 0.0125, 0.0009)), 0.42); } w.cyl.add(mul(m, T(0, 0, top + 0.0062, 0, 0, a, 0.0125, 0.0125, 0.0085)), 0.3); };
}

// ---- benches ---------------------------------------------------------------------------------------
/** bench in the arm's own frame: rect is [x0, x1, y0, y1], top at zt, h tall down to the floor */
export function bench(w: World, box: Boxes, put: Put, m: M4, rect: number[], zt: number, h: number, kind: 'legs' | 'plinth') {
  const [x0, x1, y0, y1] = rect, X = x1 - x0, Y = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, f = zt - h, k = 0.03;
  const p = (s: Solid, l: M4, t: number) => put(s, mul(m, l), t), b = (x: number, y: number, z: number, sx: number, sy: number, sz: number, t: number) => p(w.box, T(x, y, z, 0, 0, 0, sx, sy, sz), t);
  p(box(X, Y, k, 0.004), T(cx, cy, zt - k / 2), 0.27);
  const nx = Math.round(X / 0.055), ny = Math.round(Y / 0.055); // threaded holes
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) p(w.cyl, T(x0 + ((i + 0.5) * X) / nx, y0 + ((j + 0.5) * Y) / ny, zt, 0, 0, 0, 0.0045, 0.0045, 0.0012), 0.02);
  if (kind === 'legs') {
    const a = 0.034, zl = zt - k, L = zl - f - 0.03;
    for (const x of [x0 + a, x1 - a]) for (const y of [y0 + a, y1 - a]) {
      b(x, y, f + 0.03 + L / 2, a, a, L, 0.42); // slotted extrusion on a levelling foot
      for (const s of [-1, 1]) { b(x + (s * a) / 2, y, f + 0.03 + L / 2, 0.0015, a * 0.24, L, 0.04); b(x, y + (s * a) / 2, f + 0.03 + L / 2, a * 0.24, 0.0015, L, 0.04); p(w.cyl, T(x + s * a * 0.5, y, zl - 0.03, 0, PI / 2, 0, 0.007, 0.007, 0.005), 0.8); }
      p(w.cyl, T(x, y, f + 0.02, 0, 0, 0, 0.007, 0.007, 0.03), 0.75); p(w.cyl, T(x, y, f + 0.005, 0, 0, 0, 0.022, 0.022, 0.01), 0.12);
    }
    for (const y of [y0 + a, y1 - a]) b(cx, y, zl - a / 2, X - 3 * a, a * 0.9, a * 0.9, 0.36);
    for (const x of [x0 + a, x1 - a]) b(x, cy, zl - a / 2, a * 0.9, Y - 3 * a, a * 0.9, 0.36);
    const zs = f + 0.055; p(box(X - a, Y - a, 0.012, 0.002), T(cx, cy, zs), 0.2); // shelf with the arm's controller
    const c = Math.min(0.11, (h - 0.15) * 0.7), cw = Math.min(0.3, Y * 0.55); if (c > 0.03) { p(box(X * 0.5, cw, c, 0.004), T(cx, cy, zs + 0.006 + c / 2), 0.4); for (let i = 0; i < 12; i++) b(cx + X * 0.25, cy - cw * 0.4 + i * cw * 0.05, zs + 0.006 + c * 0.5, 0.002, cw * 0.022, c * 0.6, 0.03); for (let i = 0; i < 3; i++) b(cx + X * 0.25, cy + cw * (0.28 + i * 0.06), zs + c * 0.75, 0.003, 0.006, 0.006, i ? 0.7 : 1.6); }
  } else {
    const H = h - k - 0.03; p(box(X * 0.86, Y * 0.86, H, 0.006), T(cx, cy, f + 0.03 + H / 2), 0.22); b(cx, cy, f + 0.015, X * 0.8, Y * 0.8, 0.03, 0.06);
    for (const s of [-1, 1]) {
      b(cx, cy + s * Y * 0.431, f + 0.03 + H / 2, 0.004, 0.002, H * 0.9, 0.03); b(cx + s * X * 0.431, cy, f + 0.03 + H / 2, 0.002, 0.004, H * 0.9, 0.03);
      for (let i = 0; i < 7; i++) { b(cx + X * 0.431, cy + s * Y * 0.22, f + 0.03 + H * (0.3 + i * 0.07), 0.003, Y * 0.24, H * 0.03, 0.03); b(cx + X * 0.22 * s, cy - Y * 0.431, f + 0.03 + H * (0.3 + i * 0.07), X * 0.24, 0.003, H * 0.03, 0.03); b(cx + X * 0.22 * s, cy + Y * 0.431, f + 0.03 + H * (0.3 + i * 0.07), X * 0.24, 0.003, H * 0.03, 0.03); }
      for (const t of [0.06, 0.94]) for (const r of [-1, 1]) { p(w.cyl, T(cx + X * 0.432, cy + s * Y * 0.39 * (r > 0 ? 1 : 0.1), f + 0.03 + H * t, 0, PI / 2, 0, 0.006, 0.006, 0.004), 0.75); p(w.cyl, T(cx + s * X * 0.39 * (r > 0 ? 1 : 0.1), cy - Y * 0.432, f + 0.03 + H * t, PI / 2, 0, 0, 0.006, 0.006, 0.004), 0.75); }
    }
  }
}

// ---- cables ------------------------------------------------------------------------------------------
/** a cable through world points (robot end last); returns its pulse drawer */
export function cable(w: World, put: Put, pts: V3[], r: number, seconds: number, off: number) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), len = curve.getLength(), N = 300;
  put(w.solid(new THREE.TubeGeometry(curve, 260, r, 9), 1), T(), 0.2); const P = curve.getSpacedPoints(N).map((v): V3 => [v.x, v.y, max(v.z, r)]);
  const on = (s: number): V3 => { const f = clamp(s) * N, i = Math.min(floor(f), N - 1), t = f - i; return [lerp(P[i][0], P[i + 1][0], t), lerp(P[i][1], P[i + 1][1], t), lerp(P[i][2], P[i + 1][2], t)]; };
  const fr = (x: number) => x - floor(x), seen = (s: number) => pulse(0.06, 0.94, 0.05, s);
  const n = max(1, Math.round(len / 0.26)), m = Math.round((0.28 * seconds) / 0.26), c = max(1, Math.round(len / 0.95)), v = Math.round((0.42 * seconds * c) / len);
  return (u: number) => {
    for (let i = 0; i < n; i++) { const s = fr((i + off - m * u) / n), p = on(s); w.dots.add(p[0], p[1], p[2] + r * 0.6, 0.0055, 0.5 * seen(s)); } // observations, towards the hub
    for (let i = 0; i < c; i++) for (let j = 0; j < 8; j++) { const s = fr((i + off + v * u) / c - (j * 0.036) / len); w.lines.add(on(s), on(s + 0.024 / len), 3.2, (1 - j * 0.07) * seen(s)); } // one chunk of 8 actions, towards the arm
  };
}
/** plug with strain relief: m has +x pointing into the socket, origin at the socket face */
export function plug(w: World, put: Put, m: M4, kind: 'flat' | 'round', s: number, r: number) {
  const p = (q: Solid, l: M4, t: number) => put(q, mul(m, l), t);
  if (kind === 'flat') { p(w.box, T(-0.0035 * s, 0, 0, 0, 0, 0, 0.007 * s, 0.0085 * s, 0.0036 * s), 0.8); p(w.box, T(-0.016 * s, 0, 0, 0, 0, 0, 0.019 * s, 0.0125 * s, 0.0078 * s), 0.3); for (let i = 0; i < 4; i++) p(w.box, T((-0.011 - i * 0.003) * s, 0, 0, 0, 0, 0, 0.001 * s, 0.0131 * s, 0.0084 * s), 0.6); }
  else { p(w.cyl, T(-0.004 * s, 0, 0, 0, PI / 2, 0, 0.0095 * s, 0.0095 * s, 0.008 * s), 0.75); p(w.cyl, T(-0.016 * s, 0, 0, 0, PI / 2, 0, 0.0078 * s, 0.0078 * s, 0.018 * s), 0.35); for (let i = 0; i < 10; i++) p(w.box, T(-0.004 * s, 0.0092 * s * cos(i * 0.628), 0.0092 * s * sin(i * 0.628), i * 0.628, 0, 0, 0.008 * s, 0.0016 * s, 0.0016 * s), 0.9); }
  for (let i = 0; i < 4; i++) p(w.cyl, T((-0.0275 - i * 0.0032) * s, 0, 0, 0, PI / 2, 0, r * (1.75 - i * 0.17), r * (1.75 - i * 0.17), 0.002 * s), 0.22);
}

// ---- UMI-style gripper -----------------------------------------------------------------------------
/** g: flange frame, z along the tool, jaws along x, camera on the -y side. gap: half opening at the pads. Grasp point is z 0.2. */
export function umi(w: World, box: Boxes, g: M4, gap: number, grip: number) {
  const p = (s: Solid, l: M4, t: number) => s.add(mul(g, l), t), b = (x: number, y: number, z: number, sx: number, sy: number, sz: number, t: number) => p(w.box, T(x, y, z, 0, 0, 0, sx, sy, sz), t);
  p(w.cyl, T(0, 0, 0.005, 0, 0, 0, 0.036, 0.036, 0.01), 0.55); for (let i = 0; i < 6; i++) p(w.cyl, T(0.028 * cos(i * 1.047), 0.028 * sin(i * 1.047), 0.0115, 0, 0, 0, 0.0035, 0.0035, 0.004), 0.85);
  p(box(0.156, 0.052, 0.056, 0.005), T(0, 0, 0.039), 0.5); b(0, 0, 0.0685, 0.15, 0.036, 0.004, 0.12); for (const y of [-0.011, 0.011]) b(0, y, 0.071, 0.15, 0.004, 0.004, 0.85); // body, jaw rails
  for (let i = 0; i < 9; i++) b(-0.056 + i * 0.014, -0.0262, 0.039, 0.007, 0.0012, 0.034, 0.08); for (const x of [-0.07, 0.07]) for (const z of [0.019, 0.059]) p(w.cyl, T(x, -0.0262, z, PI / 2, 0, 0, 0.0032, 0.0032, 0.003), 0.85);
  for (const s of [-1, 1]) {
    const x = s * (gap + 0.021); p(box(0.034, 0.044, 0.018, 0.003), T(x, 0, 0.081), 0.62); b(x, 0, 0.095, 0.04, 0.027, 0.012, 0.9);
    for (const y of [-0.016, 0.016]) p(w.cyl, T(x, y, 0.091, 0, 0, 0, 0.003, 0.003, 0.003), 0.9);
    // finray: straight pad, slanted back, soft ribs between
    const inn = (t: number): V3 => [s * (gap + 0.002 - 0.004 * grip * t ** 4), 0, 0.1 + 0.116 * t], back = (t: number): V3 => [s * (gap + 0.002 + 0.038 * (1 - t) ** 0.9), 0, 0.1 + 0.118 * t];
    for (let i = 0; i < 6; i++) { p(w.box, between(inn(i / 6), inn((i + 1) / 6), 0.0038, 0.026), 0.92); p(w.box, between(back(i / 6), back((i + 1) / 6), 0.0038, 0.026), 0.92); if (i) p(w.box, between(inn(i / 6.4), back(i / 6.4 + 0.05), 0.0022, 0.025), 0.75); }
    for (let i = 0; i < 9; i++) b(s * (gap - 0.0002), 0, 0.135 + i * 0.0085, 0.0012, 0.025, 0.003, 0.5); // grip texture
    // marker tag that tells the camera how wide the jaws are
    b(x, -0.0228, 0.083, 0.021, 0.0014, 0.021, 1); b(x, -0.0237, 0.083, 0.016, 0.0008, 0.016, 0.03); for (const [i, j] of [[-1, 1], [0, 0], [1, 1], [0, -1]]) b(x + i * 0.004, -0.0242, 0.083 + j * 0.004, 0.004, 0.0006, 0.004, 1);
  }
  // wrist camera: bracket, body, fisheye lens, side mirrors
  const c = mul(g, T(0, -0.078, 0.048, -0.16)), q = (s: Solid, l: M4, t: number) => s.add(mul(c, l), t);
  p(w.box, between([0, -0.026, 0.03], [0, -0.066, 0.034], 0.03, 0.006), 0.85); for (const x of [-0.011, 0.011]) p(w.box, between([x, -0.026, 0.05], [x, -0.066, 0.046], 0.004, 0.01), 0.85);
  q(box(0.072, 0.05, 0.034, 0.004), T(), 0.2); q(w.box, T(-0.02, -0.0255, 0, 0, 0, 0, 0.022, 0.001, 0.02), 0.5); q(w.cyl, T(0.02, -0.026, 0, PI / 2, 0, 0, 0.006, 0.006, 0.003), 0.6); q(w.box, T(0.03, -0.0257, 0.011, 0, 0, 0, 0.004, 0.001, 0.004), 1.7);
  q(w.cyl, T(0.012, 0, 0.022, 0, 0, 0, 0.023, 0.023, 0.014), 0.35); q(w.cyl, T(0.012, 0, 0.031, 0, 0, 0, 0.0255, 0.0255, 0.005), 0.75); q(w.ball, T(0.012, 0, 0.031, 0, 0, 0, 0.021, 0.021, 0.012), 0.05); q(w.ball, T(0.006, -0.007, 0.0405, 0, 0, 0, 0.0042, 0.0042, 0.0022), 1.5);
  for (const s of [-1, 1]) { const l = T(s * 0.053, 0.002, 0.046, 0, s * 0.5, 0); q(w.box, mul(l, T(0, 0, 0, 0, 0, 0, 0.004, 0.046, 0.05)), 0.25); q(w.box, mul(l, T(-s * 0.0026, 0, 0, 0, 0, 0, 0.0012, 0.04, 0.044)), 1); q(w.box, between([s * 0.036, 0, 0.006], [s * 0.05, 0, 0.026], 0.005, 0.02), 0.3); }
}

// ---- liquid ------------------------------------------------------------------------------------------
const DISC = range(60, (i): [number, number] => { const r = sqrt((i + 0.5) / 60), a = i * 2.39996; return [r * cos(a), r * sin(a)]; });
/** liquid in a tilted cup, seen from the cup. up: world up in the cup frame. Volumes are mean depths. */
export const fluid = (r: number, H: number) => {
  const depth = (up: V3, c: number, x: number, y: number) => clamp((c - up[0] * x - up[1] * y) / max(up[2], 1e-3), 0, H), vol = (up: V3, c: number) => DISC.reduce((s, [x, y]) => s + depth(up, c, x * r, y * r), 0) / 60;
  return {
    depth, /** most it can hold before it runs over the rim */ hold: (up: V3) => (up[2] < 0.02 ? 0 : vol(up, up[2] * H - r * Math.hypot(up[0], up[1]))),
    /** height of the level surface that gives volume v */ level: (up: V3, v: number) => { let a = -H - r, b = H + r; for (let i = 0; i < 32; i++) { const c = (a + b) / 2; if (vol(up, c) < v) a = c; else b = c; } return (a + b) / 2; },
  };
};
export const tracks = (robot: Robot, q: number[][], local: (bodies: M4[]) => M4) => q.map((v) => local(robot.draw(T(), v)));
