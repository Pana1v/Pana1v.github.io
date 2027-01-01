// The small 3D engine that films every loop (render time only, never shipped). Scenes are immediate mode: each frame they push solids,
// lines and dots into reusable GPU buffers, and a shared pass turns them into white-ink renders.
// World frame: metres, z up, x forward (ROS convention).
import * as THREE from 'three';

export const { sin, cos, PI, hypot, sqrt, abs, max, min, floor, atan2, exp, round } = Math;
export const TAU = PI * 2;
export type V3 = [number, number, number];
export const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
/** repeatable random number in 0..1 */
export const hash = (i: number, k = 0) => { const x = sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - floor(x); };
export const fract = (x: number) => x - floor(x);
export const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** eased 0..1 as x goes from a to b */
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 1 inside [a, b], easing in and out over w */
export const pulse = (a: number, b: number, w: number, x: number) => ease(a - w, a, x) * (1 - ease(b, b + w, x));
/** sample a closed list of rows at phase u, with interpolation */
export function sample(rows: number[][], u: number): number[] {
  const f = fract(u) * rows.length, i = floor(f) % rows.length, a = rows[i], b = rows[(i + 1) % rows.length], t = f - floor(f);
  return a.map((v, k) => v + (b[k] - v) * t);
}

const E = new THREE.Euler();
/** transform: translate, then rotate (roll, pitch, yaw as in URDF), then scale */
export function T(x = 0, y = 0, z = 0, roll = 0, pitch = 0, yaw = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(E.set(roll, pitch, yaw, 'ZYX')), new THREE.Vector3(sx, sy, sz));
}
export const mul = (...m: THREE.Matrix4[]) => m.reduce((a, b) => new THREE.Matrix4().multiplyMatrices(a, b));
export const at = (m: THREE.Matrix4, x = 0, y = 0, z = 0): V3 => { const v = new THREE.Vector3(x, y, z).applyMatrix4(m); return [v.x, v.y, v.z]; };
/** a unit-height (z) shape stretched from a to b with radius r: use with cyl, cone or box */
export function between(a: V3, b: V3, r: number, r2 = r): THREE.Matrix4 {
  const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), l = d.length() || 1e-6;
  return new THREE.Matrix4().compose(p.addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize()), new THREE.Vector3(r, r2, l));
}

// ---- solids --------------------------------------------------------------------------------------
const solidMaterial = () => new THREE.ShaderMaterial({
  vertexShader: `
    attribute float tone; attribute float look; varying vec3 vN; varying float vTone; varying float vZ;
    #include <skinning_pars_vertex>
    void main() {
      vec3 objectNormal = normal; vec3 transformed = position;
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <skinning_vertex>
      vec4 p = vec4(transformed, 1.0); vec3 n = objectNormal; vTone = 0.7;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; mat3 m = mat3(instanceMatrix);
        n = m * (n / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]))); vTone = tone * look;
      #endif
      vec4 v = modelViewMatrix * p; vN = normalMatrix * n; vZ = -v.z; gl_Position = projectionMatrix * v;
    }`,
  fragmentShader: `
    varying vec3 vN; varying float vTone; varying float vZ;
    void main() { vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(n * 0.5 + 0.5, vTone); }`,
  side: THREE.DoubleSide,
});

/** One shape drawn many times. Tone: 0 black rubber, 0.5 grey metal, 1 white shell, above 1 glows. */
export class Solid {
  mesh: THREE.InstancedMesh;
  private tone: THREE.InstancedBufferAttribute;
  constructor(scene: THREE.Scene, geometry: THREE.BufferGeometry, public limit: number) {
    const g = geometry.clone(), n = g.attributes.position.count;
    if (!g.attributes.look) g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); // tone painted on the model itself
    this.tone = new THREE.InstancedBufferAttribute(new Float32Array(limit), 1); g.setAttribute('tone', this.tone);
    this.mesh = new THREE.InstancedMesh(g, solidMaterial(), limit); this.mesh.frustumCulled = false; this.mesh.count = 0; scene.add(this.mesh);
  }
  add(m: THREE.Matrix4, tone = 0.5) {
    if (this.mesh.count >= this.limit) return;
    this.mesh.setMatrixAt(this.mesh.count, m); this.tone.setX(this.mesh.count++, tone);
  }
  reset() { this.mesh.count = 0; }
  flush() { this.mesh.instanceMatrix.needsUpdate = true; this.tone.needsUpdate = true; }
}

// ---- lines and dots ------------------------------------------------------------------------------
const PX = { value: 1 }, VIEW = { value: new THREE.Vector2(1, 1) }, ASPECT = { value: 1 };

export class Lines {
  mesh: THREE.Mesh; private ends: THREE.InstancedInterleavedBuffer; private n = 0;
  constructor(scene: THREE.Scene, public limit: number, onTop: boolean) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.ends = new THREE.InstancedInterleavedBuffer(new Float32Array(limit * 9), 9, 1); this.ends.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('a', new THREE.InterleavedBufferAttribute(this.ends, 3, 0)); g.setAttribute('b', new THREE.InterleavedBufferAttribute(this.ends, 3, 3)); g.setAttribute('s', new THREE.InterleavedBufferAttribute(this.ends, 3, 6));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { px: PX, view: VIEW }, transparent: true, depthWrite: false, depthTest: !onTop,
      vertexShader: `attribute vec3 a, b, s; uniform float px; uniform vec2 view; varying float vA;
        void main() {
          vec4 p = modelViewMatrix * vec4(a, 1.0), q = modelViewMatrix * vec4(b, 1.0);
          if (p.z > -0.02 && q.z > -0.02) { gl_Position = vec4(2.0); return; }
          if (p.z > -0.02) p = mix(q, p, (q.z + 0.02) / (q.z - p.z)); else if (q.z > -0.02) q = mix(p, q, (p.z + 0.02) / (p.z - q.z)); // clip at the eye
          vec4 c = projectionMatrix * p, d = projectionMatrix * q; vec2 e = (d.xy / d.w - c.xy / c.w) * view; e = length(e) < 1e-5 ? vec2(1.0, 0.0) : normalize(e);
          vec4 o = position.x < 0.5 ? c : d; o.xy += vec2(-e.y, e.x) * position.y * s.x * px / view * o.w; o.z -= 0.0004 * o.w; gl_Position = o; vA = mix(s.y, s.z, position.x);
        }`,
      fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(vec3(1.0), vA); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.layers.set(1); if (onTop) this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  /** width in css pixels; alpha may differ at the two ends */
  add(a: V3 | number[], b: V3 | number[], width = 1, alpha = 1, alphaB = alpha) {
    if (this.n >= this.limit || (alpha < 0.01 && alphaB < 0.01)) return;
    (this.ends.array as Float32Array).set([a[0], a[1], a[2], b[0], b[1], b[2], width, alpha, alphaB], this.n++ * 9);
  }
  path(pts: (V3 | number[])[], width = 1, alpha: number | ((t: number) => number) = 1, closed = false) {
    const f = typeof alpha === 'number' ? () => alpha : alpha, n = pts.length - (closed ? 0 : 1);
    for (let i = 0; i < n; i++) this.add(pts[i], pts[(i + 1) % pts.length], width, f(i / n), f((i + 1) / n));
  }
  reset() { this.n = 0; }
  flush() { (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n; this.ends.clearUpdateRanges(); this.ends.addUpdateRange(0, this.n * 9); this.ends.needsUpdate = true; }
  get used() { return (this.ends.array as Float32Array).subarray(0, this.n * 9); }
}

export class Dots {
  points: THREE.Points; private data: THREE.InterleavedBuffer; private n = 0;
  constructor(scene: THREE.Scene, public limit: number, onTop: boolean) {
    const g = new THREE.BufferGeometry(); this.data = new THREE.InterleavedBuffer(new Float32Array(limit * 5), 5); this.data.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(this.data, 3, 0)); g.setAttribute('s', new THREE.InterleavedBufferAttribute(this.data, 2, 3));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { px: PX, view: VIEW }, transparent: true, depthWrite: false, depthTest: !onTop,
      vertexShader: `attribute vec2 s; uniform float px; uniform vec2 view; varying float vA;
        void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_Position.z -= 0.0004 * gl_Position.w;
          float d = s.x * 2.0 * projectionMatrix[1][1] * view.y * 0.5 / -v.z; vA = s.y * min(1.0, d / px + 0.25); gl_PointSize = max(d, 1.2 * px); }`,
      fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(vec3(1.0), vA * smoothstep(0.5, 0.38, r)); }',
    }));
    this.points.frustumCulled = false; this.points.layers.set(1); if (onTop) this.points.renderOrder = 6; scene.add(this.points);
  }
  /** radius in metres, never smaller than about a pixel */
  add(x: number, y: number, z: number, radius = 0.01, alpha = 1) {
    if (this.n >= this.limit || alpha < 0.01) return;
    const a = this.data.array as Float32Array, i = this.n++ * 5; a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = radius; a[i + 4] = alpha;
  }
  reset() { this.n = 0; }
  flush() { this.points.geometry.setDrawRange(0, this.n); this.data.clearUpdateRanges(); this.data.addUpdateRange(0, this.n * 5); this.data.needsUpdate = true; }
  get used() { return (this.data.array as Float32Array).subarray(0, this.n * 5); }
}

// ---- world ---------------------------------------------------------------------------------------
/** smooth shading, but keep edges sharper than angle (radians) */
function crease(src: THREE.BufferGeometry, angle = 0.6) {
  const g = src.index ? src.toNonIndexed() : src.clone(), p = g.attributes.position.array, n = p.length / 9, face = new Float32Array(n * 3), out = new Float32Array(n * 9), c = cos(angle), at = new Map<string, number[]>(), keys: number[][] = [];
  for (let f = 0; f < n; f++) {
    const o = f * 9, ax = p[o + 3] - p[o], ay = p[o + 4] - p[o + 1], az = p[o + 5] - p[o + 2], bx = p[o + 6] - p[o], by = p[o + 7] - p[o + 1], bz = p[o + 8] - p[o + 2];
    face.set([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], f * 3); // length = area, so big faces count more
    for (let k = 0; k < 3; k++) { const q = o + k * 3, key = `${round(p[q] * 2e4)},${round(p[q + 1] * 2e4)},${round(p[q + 2] * 2e4)}`; let l = at.get(key); if (!l) at.set(key, (l = [])); l.push(f); keys.push(l); }
  }
  for (let i = 0; i < n * 3; i++) {
    const f = floor(i / 3) * 3, l = hypot(face[f], face[f + 1], face[f + 2]) || 1; let x = 0, y = 0, z = 0;
    for (const h of keys[i].length > 60 ? [f / 3] : keys[i]) { const a = face[h * 3], b = face[h * 3 + 1], d = face[h * 3 + 2], m = hypot(a, b, d); if (a * face[f] + b * face[f + 1] + d * face[f + 2] >= c * l * m) { x += a; y += b; z += d; } }
    const m = hypot(x, y, z) || 1; out.set([x / m, y / m, z / m], i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return g;
}
const zUp = (g: THREE.BufferGeometry) => g.rotateX(PI / 2);

export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(35, 1, 0.02, 200);
  solids: Solid[] = [];
  /** unit shapes: box 1x1x1, cyl and cone radius 1 height 1 along z, ball radius 1, all centred */
  box: Solid; cyl: Solid; ball: Solid; cone: Solid;
  lines: Lines; dots: Dots;
  /** drawn over everything, for skeletons, axes and overlays */
  topLines: Lines; topDots: Dots;
  /** distance where the scene fades to black */
  fog: [number, number] = [6, 14];
  /** width / height of the tile. Use it to pull the camera back on tall tiles. */
  aspect = 1;
  ink = 1; // strength of the white outlines

  constructor(limits: { solids?: number; lines?: number; dots?: number } = {}) {
    const n = limits.solids ?? 600;
    this.box = this.solid(new THREE.BoxGeometry(1, 1, 1), n); this.cyl = this.solid(crease(zUp(new THREE.CylinderGeometry(1, 1, 1, 28))), n);
    this.ball = this.solid(new THREE.SphereGeometry(1, 20, 14), n); this.cone = this.solid(crease(zUp(new THREE.ConeGeometry(1, 1, 24))), n);
    this.lines = new Lines(this.scene, limits.lines ?? 8000, false); this.dots = new Dots(this.scene, limits.dots ?? 12000, false);
    this.topLines = new Lines(this.scene, 1500, true); this.topDots = new Dots(this.scene, 1500, true);
    this.camera.up.set(0, 0, 1);
  }
  /** register any geometry; smooth it with crease() first if it is faceted */
  solid(geometry: THREE.BufferGeometry, limit = 50) { const s = new Solid(this.scene, geometry, limit); this.solids.push(s); return s; }
  look(from: V3, to: V3, fov = 35) { this.camera.fov = fov; this.camera.position.set(...from); this.camera.lookAt(...to); this.camera.updateMatrixWorld(); }
  /** orbit: angles in radians, yaw 0 looks along -x */
  orbit(target: V3, distance: number, yaw: number, pitch: number, fov = 35) {
    this.look([target[0] + distance * cos(pitch) * cos(yaw), target[1] + distance * cos(pitch) * sin(yaw), target[2] + distance * sin(pitch)], target, fov);
  }
  /** faint floor grid, size in metres each way from the centre */
  grid(size: number, step: number, alpha = 0.16, cx = 0, cy = 0, z = 0) {
    for (let v = -size; v <= size + 1e-6; v += step) { this.lines.add([cx + v, cy - size, z], [cx + v, cy + size, z], 0.7, alpha); this.lines.add([cx - size, cy + v, z], [cx + size, cy + v, z], 0.7, alpha); }
  }
  /** axes triad: x is brightest */
  axes(m: THREE.Matrix4, size = 0.1, alpha = 1) { const o = at(m); this.topLines.add(o, at(m, size), 2, alpha); this.topLines.add(o, at(m, 0, size), 1.5, alpha * 0.65); this.topLines.add(o, at(m, 0, 0, size), 1.5, alpha * 0.85); }
  /** camera pyramid looking along +z of m */
  frustum(m: THREE.Matrix4, w: number, h: number, depth: number, alpha = 0.8, width = 1) {
    const c = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => at(m, x, y, depth)), o = at(m); this.lines.path(c, width, alpha, true); c.forEach((p) => this.lines.add(o, p, width, alpha));
  }
  begin() { this.solids.forEach((s) => s.reset()); for (const l of [this.lines, this.dots, this.topLines, this.topDots]) l.reset(); }
  end() { this.solids.forEach((s) => s.flush()); for (const l of [this.lines, this.dots, this.topLines, this.topDots]) l.flush(); }
}
export { crease, zUp, THREE };

// ---- real robots ---------------------------------------------------------------------------------
interface Body { p: number; pos: V3; quat: number[]; j: { slide: boolean; axis: V3; pos: V3; q: number } | null; v?: string; i?: string; t?: string; wide?: boolean }
export interface Move { q: number[][]; tip: number[][]; [k: string]: any }
interface Model { scale: number; bodies: Body[]; nq?: number; dof?: number; tip?: { b: number; pos: V3 }; moves?: Record<string, Move> }
const files = new Map<string, Promise<any>>();
export const json = <T = any>(name: string): Promise<T> => { if (!files.has(name)) files.set(name, fetch(`/render/models/${name}.json`).then((r) => r.json())); return files.get(name)!; };
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
const shapes = new Map<string, (THREE.BufferGeometry | null)[]>();

/** A baked robot: real meshes, real joint tree. Joint values come from its solved moves. */
export class Robot {
  private parts: (Solid | null)[];
  private constructor(public model: Model, w: World, name: string, limit: number) {
    if (!shapes.has(name)) shapes.set(name, model.bodies.map((b) => {
      if (!b.v) return null;
      const g = new THREE.BufferGeometry(), v = Float32Array.from(new Int16Array(bytes(b.v)), (x) => (x / 32767) * model.scale), look = Float32Array.from(new Uint8Array(bytes(b.t!)), (x) => 0.12 + (x / 255) * 0.88);
      g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setAttribute('look', new THREE.BufferAttribute(look, 1)); g.setIndex(new THREE.BufferAttribute(b.wide ? new Uint32Array(bytes(b.i!)) : new Uint16Array(bytes(b.i!)), 1));
      return crease(g, 0.65);
    }));
    this.parts = shapes.get(name)!.map((g) => g && w.solid(g, limit));
  }
  static async load(w: World, name: string, limit = 1) { return new Robot(await json<Model>(name), w, name, limit); }
  move(key: string): Move { return this.model.moves![key]; }
  /** Draw at a root transform with joint values q (missing ones are 0). Returns every body's world matrix. */
  draw(root: THREE.Matrix4, q: number[] = [], tone = 1): THREE.Matrix4[] {
    const out: THREE.Matrix4[] = [];
    this.model.bodies.forEach((b, i) => {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(...b.pos), new THREE.Quaternion(b.quat[1], b.quat[2], b.quat[3], b.quat[0]), new THREE.Vector3(1, 1, 1));
      if (b.j) {
        const axis = new THREE.Vector3(...b.j.axis), v = q[b.j.q] ?? 0;
        if (b.j.slide) m.multiply(new THREE.Matrix4().makeTranslation(axis.multiplyScalar(v)));
        else m.multiply(mul(T(...b.j.pos), new THREE.Matrix4().makeRotationAxis(axis, v), T(-b.j.pos[0], -b.j.pos[1], -b.j.pos[2])));
      }
      out[i] = new THREE.Matrix4().multiplyMatrices(b.p < 0 ? root : out[b.p], m); this.parts[i]?.add(out[i], tone);
    });
    return out;
  }
  /** world transform of the tool point, from draw()'s result */
  tool(bodies: THREE.Matrix4[]) { const t = this.model.tip!; return mul(bodies[t.b], T(...t.pos)); }
  /** draw one body only, for wheels: body index, world matrix */
  part(i: number, m: THREE.Matrix4, tone = 1) { this.parts[i]?.add(m, tone); }
}

/** A scene sets itself up once, then draws the frame at phase u. u = 1 must look exactly like u = 0. */
export interface Scene3D { seconds: number; build(w: World): Promise<(u: number) => void>; limits?: { solids?: number; lines?: number; dots?: number } }

// ---- renderer: one WebGL context shared by every tile ----------------------------------------------
let gl: THREE.WebGLRenderer | null = null, buffer: THREE.WebGLRenderTarget, screen: THREE.Scene, flat: THREE.OrthographicCamera, ink: THREE.ShaderMaterial;
function start() {
  gl = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); gl.setClearColor(0, 0); gl.autoClear = false; gl.outputColorSpace = THREE.LinearSRGBColorSpace;
  buffer = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(8, 8, THREE.UnsignedIntType) });
  flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); screen = new THREE.Scene();
  ink = new THREE.ShaderMaterial({
    uniforms: { g: { value: buffer.texture }, d: { value: buffer.depthTexture }, view: VIEW, px: PX, near: { value: 0.02 }, far: { value: 200 }, fog: { value: new THREE.Vector2() }, tan2: { value: 1 }, aspect: ASPECT, strength: { value: 1 } },
    vertexShader: 'varying vec2 uv2; void main() { uv2 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D g, d; uniform vec2 view, fog; uniform float px, near, far, tan2, aspect, strength; varying vec2 uv2;
      float Z(vec2 p) { float z = texture2D(d, p).r * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
      vec3 N(vec2 p) { return texture2D(g, p).xyz * 2.0 - 1.0; }
      vec3 P(vec2 p, float z) { return vec3((p * 2.0 - 1.0) * vec2(aspect, 1.0) * tan2 * z, -z); }
      void main() {
        float raw = texture2D(d, uv2).r; gl_FragDepth = raw; vec2 o = px / view; float z = Z(uv2); vec4 c = texture2D(g, uv2); vec3 n = N(uv2);
        // outlines: a jump in curvature of depth, or in surface direction
        float zl = Z(uv2 - vec2(o.x, 0.0)), zr = Z(uv2 + vec2(o.x, 0.0)), zd = Z(uv2 - vec2(0.0, o.y)), zu = Z(uv2 + vec2(0.0, o.y));
        float slope = 1.0 + 3.0 * (1.0 - abs(n.z)); float ez = smoothstep(0.010, 0.030, max(abs(1.0 / zl + 1.0 / zr - 2.0 / z), abs(1.0 / zd + 1.0 / zu - 2.0 / z)) * z / slope);
        float en = 0.0; if (raw < 1.0) { vec3 a = N(uv2 + vec2(o.x, 0.0)), b = N(uv2 + vec2(0.0, o.y)); en = smoothstep(0.35, 0.9, max(length(n - a), length(n - b))); }
        if (raw >= 1.0) { float m = min(min(zl, zr), min(zd, zu)); gl_FragColor = vec4(vec3(ez * strength * 0.9 * (1.0 - smoothstep(fog.x, fog.y, m))), 1.0); if (m > far * 0.9) gl_FragColor.rgb = vec3(0.0); return; }
        // light: a key from the upper left, a soft fill, and a rim that lifts shapes off the black
        float key = max(0.0, dot(n, normalize(vec3(-0.45, 0.75, 0.55)))), fill = max(0.0, dot(n, normalize(vec3(0.8, 0.1, 0.4)))), rim = pow(1.0 - max(0.0, n.z), 3.0);
        vec3 p = P(uv2, z); float occ = 0.0, r = 0.045 * z, a0 = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
        for (int i = 0; i < 9; i++) { float f = float(i), t = a0 + f * 2.4, s = r * sqrt((f + 0.5) / 9.0); vec2 q = uv2 + vec2(cos(t), sin(t)) * s / (z * tan2 * 2.0) * vec2(1.0 / aspect, 1.0); vec3 e = P(q, Z(q)) - p; float l = length(e); occ += max(0.0, dot(n, e) / l - 0.15) * step(l, r * 2.5); }
        float ao = clamp(1.0 - occ * 0.28, 0.15, 1.0), tone = min(c.a, 1.0), glow = max(0.0, c.a - 1.0);
        float light = tone * (0.05 + 0.62 * key * key + 0.16 * fill) * ao + rim * 0.22 * ao + glow;
        float fade = 1.0 - smoothstep(fog.x, fog.y, z); light = mix(light, 1.0, max(ez, en * 0.6) * strength * 0.95 * mix(0.35, 1.0, fade));
        gl_FragColor = vec4(vec3(pow(clamp(light, 0.0, 1.0), 0.72) * fade), 1.0);
      }`,
    depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true,
  });
  screen.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ink));
}

/** Render the world and copy the picture onto a 2D canvas. */
export function paint(w: World, canvas: HTMLCanvasElement, cssWidth: number) {
  if (!gl) start();
  const W = canvas.width, H = canvas.height, k = 2, rw = round(W * k), rh = round(H * k), r = gl!; // drawn larger, then shrunk, for clean edges
  const size = r.getSize(new THREE.Vector2()); if (size.x < rw || size.y < rh) { r.setSize(max(size.x, rw), max(size.y, rh), false); buffer.setSize(max(size.x, rw), max(size.y, rh)); }
  // the buffer only grows; each tile uses its lower-left corner, so the ink pass needs its own full-size target
  if (buffer.width !== rw || buffer.height !== rh) buffer.setSize(rw, rh);
  const full = r.getSize(new THREE.Vector2());
  w.aspect = W / H; w.camera.aspect = W / H; w.camera.updateProjectionMatrix(); PX.value = rw / cssWidth; VIEW.value.set(rw, rh); ASPECT.value = W / H;
  const t = ink.uniforms; t.near.value = w.camera.near; t.far.value = w.camera.far; t.fog.value.set(...w.fog); t.tan2.value = Math.tan((w.camera.fov * PI) / 360); t.strength.value = w.ink; t.d.value = buffer.depthTexture;
  w.camera.layers.set(0); r.setRenderTarget(buffer); r.clear(); r.render(w.scene, w.camera);
  r.setRenderTarget(null); r.setViewport(0, 0, rw, rh); r.setScissor(0, 0, rw, rh); r.setScissorTest(true); r.clear(); r.render(screen, flat); w.camera.layers.set(1); r.render(w.scene, w.camera);
  const c = canvas.getContext('2d')!; c.imageSmoothingQuality = 'high'; c.drawImage(r.domElement, 0, full.y - rh, rw, rh, 0, 0, W, H);
}
