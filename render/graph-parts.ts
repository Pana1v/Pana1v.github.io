// Shape builders shared by graph, net and plug: many small parts fused into one solid, each with its own tone.
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cos, crease, PI, range, sin, T, TAU, THREE, zUp, type V3, type World } from './kit';

/** geometry, where it goes, tone (above 1 glows) */
export type Part = [THREE.BufferGeometry, THREE.Matrix4, number];
const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = zUp(new THREE.CylinderGeometry(1, 1, 1, 24)), I = T();
export const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, tone = 0.5, yaw = 0): Part => [BOX, T(x, y, z, 0, 0, yaw, sx, sy, sz), tone];
export const cyl = (x: number, y: number, z: number, r: number, h: number, tone = 0.5, roll = 0, pitch = 0): Part => [CYL, T(x, y, z, roll, pitch, 0, r, r, h), tone];
export const rbox = (x: number, y: number, z: number, sx: number, sy: number, sz: number, r: number, tone = 0.5): Part => [new RoundedBoxGeometry(sx, sy, sz, 3, r), T(x, y, z), tone];
/** spin a profile of [radius, height] around z */
export const lathe = (profile: number[][], tone = 0.5, m = I, n = 32): Part => [zUp(new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), n)), m, tone];
export const ring = (z: number, r0: number, r1: number, h: number, tone = 0.5, m = I) => lathe([[r0, z - h / 2], [r1, z - h / 2], [r1, z + h / 2], [r0, z + h / 2], [r0, z - h / 2]], tone, m);
export const tube = (pts: V3[], r: number, tone = 0.5, closed = false, n = pts.length * 4, sides = 8): Part => [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), n, r, sides, closed), I, tone];
/** flat outline pushed up by h from z = 0, with round holes [x, y, r] and rectangular ones [x, y, halfX, halfY] */
export function slab(outline: number[][], h: number, holes: number[][], tone = 0.5, m = I): Part {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const [x, y, a, b] of holes) { const p = new THREE.Path(); if (b) p.setFromPoints([[-a, -b], [-a, b], [a, b], [a, -b]].map(([c, d]) => new THREE.Vector2(x + c, y + d))); else p.absarc(x, y, a, 0, TAU, true); s.holes.push(p); }
  return [new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 10 }), m, tone];
}
export const rect = (sx: number, sy: number) => [[-sx / 2, -sy / 2], [sx / 2, -sy / 2], [sx / 2, sy / 2], [-sx / 2, sy / 2]];
export const teeth = (n: number, r0: number, r1: number) => range(n * 4, (i) => { const a = ((i + [0.1, -0.15, 0.15, -0.1][i % 4]) / (n * 4)) * TAU, r = i % 4 === 1 || i % 4 === 2 ? r1 : r0; return [r * cos(a), r * sin(a)]; });
export const bolts = (pts: number[][], z: number, r: number, h: number, tone = 0.6): Part[] => pts.flatMap(([x, y]) => [cyl(x, y, z, r, h, tone), cyl(x, y, z + h / 2, r * 0.5, h * 0.3, 0.1)]);
export const around = (n: number, r: number, a0 = 0) => range(n, (i) => [r * cos(a0 + (i / n) * TAU), r * sin(a0 + (i / n) * TAU)]);

export function fuse(w: World, parts: Part[], limit = 1) {
  return w.solid(mergeGeometries(parts.map(([src, m, tone]) => {
    const g = crease(src.clone().applyMatrix4(m)), n = g.attributes.position.count; g.deleteAttribute('uv');
    g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(n).fill(tone), 1)); return g;
  })), limit);
}
/** the UR flange as a frame whose z points out of the tool */
export const OUT = T(0, 0, 0, -PI / 2);
/** frame at a whose z looks at b */
export const aim = (a: V3, b: V3) => new THREE.Matrix4().lookAt(new THREE.Vector3(...b), new THREE.Vector3(...a), new THREE.Vector3(0, 0, 1)).setPosition(...a);
export const circle = (x: number, y: number, z: number, r: number, n = 28): V3[] => range(n, (i) => [x + r * cos((i / n) * TAU), y + r * sin((i / n) * TAU), z]);
