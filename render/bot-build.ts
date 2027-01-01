// Bakes a machine made of many small parts into one shape, with each part's tone painted on it. Used by the bot and ekf scenes.
import { between, cos, crease, hypot, mul, PI, range, sin, T, TAU, THREE, type V3, type World, zUp } from './kit';
export type P2 = [number, number];
type G = THREE.BufferGeometry; type M = THREE.Matrix4;

/** rectangle with clipped corners, centred on (x, y) */
export const rect = (l: number, w: number, c = 0, x = 0, y = 0): P2[] => {
  const a = l / 2, b = w / 2;
  return (c ? [[a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b], [a - c, -b]] : [[a, -b], [a, b], [-a, b], [-a, -b]]).map(([p, q]) => [p + x, q + y]);
};
export const disc = (r: number, x = 0, y = 0, n = 12): P2[] => range(n, (i) => [x + r * cos(TAU * i / n), y + r * sin(TAU * i / n)]);
/** band between two radii from angle a to b */
export const arc = (r0: number, r1: number, a: number, b: number, n = 16): P2[] => [...range(n + 1, (i): P2 => { const t = a + (b - a) * i / n; return [r1 * cos(t), r1 * sin(t)]; }), ...range(n + 1, (i): P2 => { const t = b + (a - b) * i / n; return [r0 * cos(t), r0 * sin(t)]; })];
/** spur gear outline */
export const gear = (r: number, teeth: number, h: number): P2[] => range(teeth * 4, (i) => { const t = TAU * (i + (i % 4 === 1 ? -0.15 : i % 4 === 2 ? 0.15 : 0)) / (teeth * 4), q = i % 4 === 1 || i % 4 === 2 ? r + h : r; return [q * cos(t), q * sin(t)]; });
/** flat plate from z = 0 up to `deep`, with holes cut through */
export function slab(outline: P2[], deep: number, holes: P2[][] = []): G {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))); s.holes = holes.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return crease(new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: false }), 0.6);
}
const cube = new THREE.BoxGeometry(1, 1, 1), sphere = new THREE.SphereGeometry(1, 16, 12), rods = new Map<string, G>();
const rod = (n: number, top = 1) => { const k = `${n},${top}`; if (!rods.has(k)) rods.set(k, zUp(new THREE.CylinderGeometry(top, 1, 1, n))); return rods.get(k)!; };
const curve = (pts: V3[]) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));

export class Build {
  private parts: [Float32Array, Float32Array, number][] = []; private base = T();
  /** place everything that f adds under the transform m (mirrors are fine) */
  at(m: M, f: () => void) { const old = this.base; this.base = mul(old, m); f(); this.base = old; return this; }
  add(shape: G, tone = 0.5, m = T()) {
    const full = mul(this.base, m), g = (shape.index ? shape.toNonIndexed() : shape.clone()).applyMatrix4(full), p = g.attributes.position.array as Float32Array, n = g.attributes.normal.array as Float32Array;
    if (full.determinant() < 0) for (const a of [p, n]) for (let i = 0; i < a.length; i += 9) for (let k = 3; k < 6; k++) { const v = a[i + k]; a[i + k] = a[i + k + 3]; a[i + k + 3] = v; } // a mirror turns triangles inside out
    this.parts.push([p, n, tone]); return this;
  }
  box(x: number, y: number, z: number, l: number, w: number, h: number, tone = 0.5, yaw = 0) { return this.add(cube, tone, T(x, y, z, 0, 0, yaw, l, w, h)); }
  rod(a: V3, b: V3, r: number, tone = 0.5, n = 16, top = 1) { return this.add(rod(n, top), tone, between(a, b, r)); }
  /** upright cylinder standing on z */
  post(x: number, y: number, z: number, r: number, h: number, tone = 0.5, n = 16, top = 1) { return this.rod([x, y, z], [x, y, z + h], r, tone, n, top); }
  ball(x: number, y: number, z: number, r: number, tone = 0.5, rz = r) { return this.add(sphere, tone, T(x, y, z, 0, 0, 0, r, r, rz)); }
  tube(pts: V3[], r: number, tone = 0.3, n = pts.length * 6) { return this.add(new THREE.TubeGeometry(curve(pts), n, r, 8), tone); }
  /** square aluminium profile; the slots are painted, so they do not turn into outlines */
  bar(a: V3, b: V3, s = 0.03, tone = 0.55) {
    const m = between(a, b, s), long = hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); this.add(cube, tone, m);
    this.add(cube, tone * 0.25, mul(m, T(0, 0, 0, 0, 0, 0, 1.02, 0.26, 1 - 0.01 / long))); return this.add(cube, tone * 0.25, mul(m, T(0, 0, 0, 0, 0, 0, 0.26, 1.02, 1 - 0.01 / long)));
  }
  geometry() {
    const n = this.parts.reduce((s, [p]) => s + p.length, 0), pos = new Float32Array(n), nor = new Float32Array(n), look = new Float32Array(n / 3); let o = 0;
    for (const [p, q, t] of this.parts) { pos.set(p, o); nor.set(q, o); look.fill(t, o / 3, (o + p.length) / 3); o += p.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('look', new THREE.BufferAttribute(look, 1)); return g;
  }
}
/** build and register a shape in one go; returns a function that draws it */
export function bake(w: World, f: (b: Build) => void, limit = 1) { const b = new Build(); f(b); const s = w.solid(b.geometry(), limit); return (m: M, tone = 1) => s.add(m, tone); }
/** a bendy hose or wire, drawn fresh each frame */
export function hose(w: World, pts: V3[], r: number, tone = 0.3, n = 12) { const p = curve(pts).getPoints(n); for (let i = 0; i < n; i++) w.cyl.add(between(p[i].toArray() as V3, p[i + 1].toArray() as V3, r), tone); }
/** stand a flat plate up: its x stays x, its y becomes z */
export const upright = (x: number, y: number, z: number) => T(x, y, z, PI / 2);
