// Shared shapes for the vision scenes: solids that can be cut by planes, and the points, edges and slices of a mesh.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { abs, cos, crease, hash, hypot, max, min, sin, sqrt, TAU, THREE, zUp, type Solid, type V3 } from './kit';

/** a round shape from its outline, listed as [radius, height] */
export const lathe = (rows: number[][], seg = 40, angle = 0.6) => crease(zUp(new THREE.LatheGeometry(rows.map(([r, z]) => new THREE.Vector2(max(r, 1e-5), z)), seg)), angle);
/** a round tube through points; `flat` squeezes it along z */
export const tube = (pts: V3[], r: number, steps = 24, seg = 10) => crease(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), steps, r, seg));
export const join = (...g: THREE.BufferGeometry[]) => mergeGeometries(g.map((x) => { const y = x.index ? x.toNonIndexed() : x.clone(); for (const k of Object.keys(y.attributes)) if (k !== 'position' && k !== 'normal') y.deleteAttribute(k); return y; }))!;

/** Let a solid be cut: it only shows where every plane's side is positive (plane = [x, y, z, w], world frame). Returns the planes to change each frame. */
export function cuttable(solids: Solid[], count = 1, any = false): THREE.Vector4[] {
  const planes = Array.from({ length: count }, () => new THREE.Vector4(0, 0, 0, 1));
  for (const s of solids) {
    const m = s.mesh.material as THREE.ShaderMaterial; m.uniforms.cut = { value: planes };
    m.vertexShader = m.vertexShader.replace('varying vec3 vN;', 'varying vec3 vN; varying vec3 vW;').replace('vec4 v = modelViewMatrix * p;', 'vW = (modelMatrix * p).xyz; vec4 v = modelViewMatrix * p;');
    m.fragmentShader = `uniform vec4 cut[${count}]; varying vec3 vW;\n` + m.fragmentShader.replace('void main() {', `void main() { bool all_ = true, any_ = false; for (int i = 0; i < ${count}; i++) { bool on = dot(cut[i], vec4(vW, 1.0)) > 0.0; all_ = all_ && on; any_ = any_ || on; } if (!${any ? 'any_' : 'all_'}) discard;`);
    m.needsUpdate = true;
  }
  return planes;
}

export interface Skin { p: V3; n: V3 }
/** points spread evenly over a mesh, always the same ones */
export function spread(g: THREE.BufferGeometry, count: number): Skin[] {
  const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position, sum: number[] = [], v = (i: number) => new THREE.Vector3().fromBufferAttribute(P, i); let total = 0;
  for (let i = 0; i < P.count; i += 3) { const a = v(i); total += v(i + 1).sub(a).cross(v(i + 2).sub(a)).length(); sum.push(total); }
  return Array.from({ length: count }, (_, k) => {
    const want = ((k + 0.5) / count) * total; let lo = 0, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < want) lo = m + 1; else hi = m; }
    const s = sqrt(hash(k, 1)), t = hash(k, 2), a = v(lo * 3), b = v(lo * 3 + 1), c = v(lo * 3 + 2), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), p = a.multiplyScalar(1 - s).addScaledVector(b, s * (1 - t)).addScaledVector(c, s * t);
    return { p: [p.x, p.y, p.z], n: [n.x, n.y, n.z] };
  });
}
/** the line segments where a mesh crosses the plane n . x = d */
export function slice(g: THREE.BufferGeometry, n: V3, d: number): [V3, V3][] {
  const P = g.attributes.position.array, out: [V3, V3][] = [];
  for (let i = 0; i < P.length; i += 9) {
    const h = [0, 3, 6].map((k) => P[i + k] * n[0] + P[i + k + 1] * n[1] + P[i + k + 2] * n[2] - d); if ((h[0] > 0) === (h[1] > 0) && (h[1] > 0) === (h[2] > 0)) continue;
    const hit: V3[] = [];
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3; if ((h[a] > 0) === (h[b] > 0)) continue; const t = h[a] / (h[a] - h[b]); hit.push([0, 1, 2].map((k) => P[i + a * 3 + k] + (P[i + b * 3 + k] - P[i + a * 3 + k]) * t) as V3); }
    if (hit.length === 2) out.push([hit[0], hit[1]]);
  }
  return out;
}
export interface Edge { a: V3; b: V3; n: V3[] }
/** every edge of a mesh once, with the directions of the faces beside it; `flat` leaves out edges between faces in one plane */
export function edges(g: THREE.BufferGeometry, flat = false): Edge[] {
  const P = g.attributes.position.array, all = new Map<string, Edge>(), key = (v: V3) => v.map((x) => Math.round(x * 2e4)).join();
  for (let i = 0; i < P.length; i += 9) {
    const c = [0, 3, 6].map((k) => [P[i + k], P[i + k + 1], P[i + k + 2]] as V3), e = [0, 1, 2].map((k) => c[1][k] - c[0][k]), f = [0, 1, 2].map((k) => c[2][k] - c[0][k]), n: V3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = hypot(...n); if (l < 1e-12) continue;
    const u = n.map((v) => v / l) as V3; for (let k = 0; k < 3; k++) { const a = c[k], b = c[(k + 1) % 3], ka = key(a), kb = key(b); if (ka === kb) continue; const id = ka < kb ? ka + kb : kb + ka, old = all.get(id); if (old) old.n.push(u); else all.set(id, { a, b, n: [u] }); }
  }
  return [...all.values()].filter((e) => !flat || e.n.length < 2 || e.n[0][0] * e.n[1][0] + e.n[0][1] * e.n[1][1] + e.n[0][2] * e.n[1][2] < 0.9999);
}

// ---- a depth camera: real rays against boxes, cylinders and balls --------------------------------------
export type Kind = 'box' | 'cyl' | 'ball';
export interface Thing { kind: Kind; inv: number[]; c: V3; r: number; tag: number }
export const thing = (kind: Kind, m: THREE.Matrix4, tag = 0): Thing => { const e = m.elements, s = [0, 4, 8].map((k) => hypot(e[k], e[k + 1], e[k + 2])); return { kind, inv: [...m.clone().invert().elements], c: [e[12], e[13], e[14]], r: kind === 'box' ? hypot(...s) / 2 : kind === 'cyl' ? hypot(max(s[0], s[1]), s[2] / 2) : max(...s), tag }; };
/** first hit of a ray (d of length 1), as distance and tag */
export function cast(things: Thing[], o: V3, d: V3): { t: number; tag: number } | null {
  let best = Infinity, tag = 0;
  for (const g of things) {
    const x = g.c[0] - o[0], y = g.c[1] - o[1], z = g.c[2] - o[2], b = x * d[0] + y * d[1] + z * d[2]; if (b - g.r > best || b + g.r < 0 || x * x + y * y + z * z - b * b > g.r * g.r) continue;
    const e = g.inv, p = [e[0] * o[0] + e[4] * o[1] + e[8] * o[2] + e[12], e[1] * o[0] + e[5] * o[1] + e[9] * o[2] + e[13], e[2] * o[0] + e[6] * o[1] + e[10] * o[2] + e[14]], v = [e[0] * d[0] + e[4] * d[1] + e[8] * d[2], e[1] * d[0] + e[5] * d[1] + e[9] * d[2], e[2] * d[0] + e[6] * d[1] + e[10] * d[2]];
    let lo = 0, hi = best; const slab = (k: number) => { const a = (-0.5 - p[k]) / v[k], c = (0.5 - p[k]) / v[k]; lo = max(lo, min(a, c)); hi = min(hi, max(a, c)); };
    if (g.kind === 'box') { slab(0); slab(1); slab(2); } else {
      const k = g.kind === 'ball' ? 1 : 0, A = v[0] * v[0] + v[1] * v[1] + k * v[2] * v[2], B = p[0] * v[0] + p[1] * v[1] + k * p[2] * v[2], C = p[0] * p[0] + p[1] * p[1] + k * p[2] * p[2] - 1, D = B * B - A * C; if (D < 0) continue;
      const q = sqrt(D); lo = max(lo, (-B - q) / A); hi = min(hi, (-B + q) / A); if (!k) slab(2);
    }
    if (lo < hi && lo > 1e-6 && lo < best) { best = lo; tag = g.tag; }
  }
  return best < Infinity ? { t: best, tag } : null;
}

/** a mug, upright, standing on z = 0, with its handle towards +x: body radius 0.04, height 0.095 */
export const MUG = { r: 0.04, h: 0.095 };
export const mug = (seg = 40) => {
  const g = join(
    lathe([[0, 0], [0.033, 0], [0.0375, 0.003], [0.04, 0.012], [0.04, 0.03], [0.04, 0.05], [0.04, 0.07], [0.04, 0.0915], [0.039, 0.0945], [0.0375, 0.095], [0.0362, 0.0935], [0.036, 0.09], [0.036, 0.06], [0.036, 0.03], [0.034, 0.01], [0, 0.007]], seg),
    tube([[0.037, 0, 0.078], [0.052, 0, 0.0795], [0.066, 0, 0.072], [0.0705, 0, 0.055], [0.066, 0, 0.037], [0.053, 0, 0.0245], [0.037, 0, 0.021]], 0.0052, 22, 10)), P = g.attributes.position, look = new Float32Array(P.count).fill(1);
  for (let i = 0; i < P.count; i += 3) { const z = (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3, r = hypot(P.getX(i), P.getY(i)); if (z > 0.03 && z < 0.05 && r > 0.0385 && r < 0.0405) look.fill(0.3, i, i + 3); } // one dark stripe
  g.setAttribute('look', new THREE.BufferAttribute(look, 1)); return g;
};
/** distance to the outside of that mug */
export const mugDistance = ([x, y, z]: V3) => {
  const q = hypot(x, y) - MUG.r, h = abs(z - MUG.h / 2) - MUG.h / 2, a = hypot(max(x - 0.037, 0) / 0.0335, (z - 0.05) / 0.029); // the handle is half an oval ring
  return min(hypot(max(q, 0), max(h, 0)) + min(max(q, h), 0), x > 0.037 ? hypot((a - 1) * 0.031, y) - 0.0052 : 1);
};
export const circle = (r: number, z: number, n = 40): V3[] => Array.from({ length: n }, (_, i) => [r * cos((i / n) * TAU), r * sin((i / n) * TAU), z]);
