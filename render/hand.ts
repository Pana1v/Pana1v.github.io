// A real human hand for the loops: skinned on the CPU, posed by joint angles, and able to close itself around a shape.
// Hand frame: wrist at the origin, x along the fingers, z out of the back of the hand, y to its left (right thumb at +y, left thumb at -y).
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { at, clamp, lerp, max, mul, PI, range, sin, T, THREE, type Solid, type V3, type World } from './kit';

const FINGERS = ['index', 'middle', 'ring', 'pinky'];
/** thumb: reach across, swing, roll, then three bends; each finger: spread, then three bends */
export type Pose = number[];
export const RELAXED: Pose = [0.25, 0, 0.1, 0.1, 0.2, 0.25, ...range(4, (i) => [(1.5 - i) * 0.05, 0.28 + i * 0.05, 0.38 + i * 0.04, 0.2]).flat()];
export const OPEN: Pose = [0.75, 0, 0.5, -0.1, 0.05, 0.05, ...range(4, (i) => [(1.5 - i) * 0.07, 0.3, 0.3, 0.15]).flat()];
export const mix = (a: Pose, b: Pose, t: number): Pose => a.map((v, i) => lerp(v, b[i], t));
const LOW = [0, -0.6, -0.2, -0.3, -0.2, -0.2, ...range(4, () => [-0.14, -0.15, 0, 0]).flat()], HIGH = [1.6, 0.6, 1.3, 0.6, 1, 1.2, ...range(4, () => [0.14, 1.5, 1.75, 0.95]).flat()];
/** the 20 bones between the 21 tracked keypoints, as pairs of keypoint numbers */
export const BONES = [0, 1, 2, 3, 4].flatMap((f) => range(4, (k) => [k ? f * 4 + k : 0, f * 4 + k + 1]));
const THICK = [0.0105, 0.01, 0.009, 0.0085, 0.0085]; // half thickness, thumb first

function sleeve() { // along -x from the wrist, with a hem and folds
  const rows = 46, seg = 28, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j < seg; j++) {
    const s = i / rows, a = (j / seg) * 2 * PI, hem = s < 0.06 ? 0.0025 : 0, fold = 0.0022 * sin(s * 42 + 1.3 * sin(a + s * 5)) * clamp(s * 6) + 0.0015 * sin(s * 19 + 2 * sin(a * 2)), r = 0.034 + 0.02 * s + hem + fold;
    pos.push(0.012 - s * 0.34, r * Math.cos(a), r * 0.84 * sin(a));
    if (i < rows) { const a0 = i * seg + j, b0 = i * seg + ((j + 1) % seg); idx.push(a0, b0, a0 + seg, b0, b0 + seg, a0 + seg); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export class Hand {
  private names: string[]; private rest: THREE.Matrix4[]; private inverse: THREE.Matrix4[]; private skins: Solid[]; private arm: Solid; private used = 0;
  private constructor(private w: World, private left: boolean, private mesh: THREE.SkinnedMesh, copies: number) {
    const bones = mesh.skeleton.bones; this.names = bones.map((b) => b.name); this.inverse = mesh.skeleton.boneInverses;
    const wrist = at(this.inverse[this.names.indexOf('wrist')].clone().invert()), s = left ? -1 : 1;
    const canon = mul(new THREE.Matrix4().set(0, -1, 0, 0, 0, 0, -s, 0, s, 0, 0, 0, 0, 0, 0, 1), T(-wrist[0], -wrist[1], -wrist[2]));
    this.rest = this.inverse.map((m) => mul(canon, m.clone().invert()));
    this.skins = range(copies, () => { const k = w.solid(mesh.geometry, 1); for (const n of ['position', 'normal']) (k.mesh.geometry.attributes[n] as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage); return k; });
    this.arm = w.solid(sleeve(), copies);
  }
  static async load(w: World, side: 'left' | 'right', copies = 1) {
    const f = await new GLTFLoader().loadAsync(`/render/models/hand-${side}.glb`); let mesh: THREE.SkinnedMesh | undefined;
    f.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
    return new Hand(w, side === 'left', mesh!, copies);
  }
  /** every joint's transform for a pose, by rig bone number */
  private joints(root: THREE.Matrix4, p: Pose) {
    const out: THREE.Matrix4[] = [], id = (n: string) => this.names.indexOf(n), s = this.left ? -1 : 1, bend = (v: number, yaw = 0) => mul(new THREE.Matrix4().makeRotationY(yaw), new THREE.Matrix4().makeRotationX(-v));
    const chain = (list: string[], turn: THREE.Matrix4[], first: THREE.Matrix4) => { let up = id('wrist'); list.forEach((n, k) => { const i = id(n), local = mul(this.rest[up].clone().invert(), this.rest[i]); out[i] = k ? mul(out[up], local, turn[k]) : first; up = i; }); };
    out[id('wrist')] = mul(root, this.rest[id('wrist')]);
    const t = ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'], m = this.rest[id(t[0])], o = at(m);
    chain(t, [T(), bend(p[4]), bend(p[5]), T()], mul(root, T(...o, 0, p[0], p[1] * s), T(-o[0], -o[1], -o[2]), m, new THREE.Matrix4().makeRotationZ(-p[2] * s), bend(p[3])));
    FINGERS.forEach((f, k) => { const q = p.slice(6 + k * 4), l = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((n) => `${f}-finger-${n}`); chain(l, [T(), bend(q[1], -q[0] * s), bend(q[2]), bend(q[3]), T()], mul(root, this.rest[id(l[0])])); });
    return out;
  }
  /** the 21 tracked keypoints: wrist, then four per finger, thumb first */
  keypoints(root: THREE.Matrix4, p: Pose, j = this.joints(root, p)): V3[] {
    const id = (n: string) => at(j[this.names.indexOf(n)]);
    return [id('wrist'), ...['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'].map((n) => id(`thumb-${n}`)), ...FINGERS.flatMap((f) => ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((n) => id(`${f}-finger-${n}`)))];
  }
  /** draw the skinned hand, and a sleeve running back towards an elbow; returns its keypoints */
  draw(root: THREE.Matrix4, p: Pose, tone = 0.85, elbow?: V3): V3[] {
    const s = this.skins[this.used++ % this.skins.length], g = this.mesh.geometry.attributes, j = this.joints(root, p), m = j.map((b, i) => mul(b, this.inverse[i]).elements), P = s.mesh.geometry.attributes.position, N = s.mesh.geometry.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      const x = g.position.getX(i), y = g.position.getY(i), z = g.position.getZ(i), a = g.normal.getX(i), b = g.normal.getY(i), c = g.normal.getZ(i), o = [0, 0, 0, 0, 0, 0];
      for (let k = 0; k < 4; k++) { const v = g.skinWeight.getComponent(i, k); if (!v) continue; const e = m[g.skinIndex.getComponent(i, k)]; for (let r = 0; r < 3; r++) { o[r] += v * (e[r] * x + e[r + 4] * y + e[r + 8] * z + e[r + 12]); o[r + 3] += v * (e[r] * a + e[r + 4] * b + e[r + 8] * c); } }
      P.setXYZ(i, o[0], o[1], o[2]); N.setXYZ(i, o[3], o[4], o[5]);
    }
    P.needsUpdate = N.needsUpdate = true; s.add(new THREE.Matrix4(), tone);
    if (elbow) { // the forearm bends at the wrist by about half of what the elbow asks for
      const o = new THREE.Vector3(...at(root)), x = new THREE.Vector3().setFromMatrixColumn(root, 0), z = new THREE.Vector3().setFromMatrixColumn(root, 2);
      x.add(o.clone().sub(new THREE.Vector3(...elbow)).normalize()).normalize(); const y = z.cross(x).normalize().clone(); z.crossVectors(x, y); this.arm.add(new THREE.Matrix4().makeBasis(x, y, z).setPosition(o), 0.34);
    }
    return this.keypoints(root, p, j);
  }
  /** keypoints and bones drawn over the hand */
  skeleton(k: V3[], alpha = 1, r = 0.0036) {
    BONES.forEach(([a, b]) => this.w.topLines.add(k[a], k[b], 1.6, alpha * 0.8)); for (const [a, b] of [[5, 9], [9, 13], [13, 17]]) this.w.topLines.add(k[a], k[b], 1, alpha * 0.45);
    k.forEach((q, i) => this.w.topDots.add(...q, i % 4 || !i ? r : r * 1.35, alpha));
  }
  /** Close the hand on a shape given as a distance function in the root's parent frame. `tips` pinches with the fingertips, otherwise the fingers wrap. */
  fit(root: THREE.Matrix4, far: (p: V3) => number, start: Pose, tips = false): Pose {
    const p = [...start];
    const cost = (f: number) => {
      const k = this.keypoints(root, p), b = k.slice(1 + f * 4, 5 + f * 4); let c = 0;
      for (let i = 0; i < 3; i++) for (const t of [0.5, 1]) { const d = far(b[i].map((v, a) => lerp(v, b[i + 1][a], t)) as V3) - THICK[f] * (i === 2 && t === 1 ? 0.8 : 1), last = i === 2 && t === 1; c += d < 0 ? 60 * d * d : (tips ? (last ? 4 : 0) : i ? 1 : 0.15) * d * d; }
      const o = f ? 2 + f * 4 : 0; return c * 1e4 + (f ? 0.3 * (p[o + 3] - 0.6 * p[o + 2]) ** 2 + 0.2 * p[o] ** 2 + (tips ? 0.05 * (p[o + 1] - 0.7 * p[o + 2]) ** 2 : 0) : 0.03 * range(6, (i) => (p[i] - start[i]) ** 2).reduce((a, v) => a + v));
    };
    const settle = (f: number) => {
      const o = f ? 2 + f * 4 : 0, n = f ? 4 : 6; let best = cost(f);
      for (let step = 0.3; step > 0.004; step *= 0.6) for (let r = 0; r < 6; r++) for (let i = o; i < o + n; i++) for (const d of [step, -step]) { const old = p[i]; p[i] = clamp(old + d, LOW[i], HIGH[i]); const c = cost(f); if (c < best) best = c; else p[i] = old; }
      return best;
    };
    let best = Infinity, thumb = p.slice(0, 6); // the thumb can settle in several ways, so try a few and keep the best
    for (const reach of [0.3, 0.8, 1.2]) for (const roll of [0.2, 0.7, 1.2]) { p.splice(0, 6, reach, 0, roll, 0.1, 0.2, 0.3); const c = settle(0); if (c < best) { best = c; thumb = p.slice(0, 6); } }
    p.splice(0, 6, ...thumb); for (let f = 1; f < 5; f++) settle(f);
    return p;
  }
  /** how deep the drawn skin goes into a shape, in metres, and how many of its points do (for checks) */
  depth(far: (p: V3) => number, copy = 0): [number, number] { const P = this.skins[copy].mesh.geometry.attributes.position; let d = 0, n = 0; for (let i = 0; i < P.count; i++) { const v = -far([P.getX(i), P.getY(i), P.getZ(i)]); if (v > 0) { n++; d = max(d, v); } } return [d, n]; }
}
