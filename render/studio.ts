/// <reference types="vite/client" />
// Dev page: /render/index.html?scene=arms&w=720&h=720 plays a scene live; film.py drives window.frame(u) to record it.
import { paint, World, type Scene3D } from './kit';
const q = new URLSearchParams(location.search), name = q.get('scene') ?? 'arms', W = +(q.get('w') ?? 720), H = +(q.get('h') ?? 720);
const canvas = document.getElementById('c') as HTMLCanvasElement; canvas.getContext('2d', { willReadFrequently: q.has('read') }); canvas.width = W; canvas.height = H;
const all = import.meta.glob<{ default: Scene3D }>('./scenes/*.ts');
const scene = (await all[`./scenes/${name}.ts`]()).default, w = new World(scene.limits); w.aspect = W / H;
const draw = await scene.build(w);
// line widths are set for a 720 px tall picture, so they scale with the output
const frame = (u: number) => { w.begin(); draw(u); w.end(); paint(w, canvas, (W / H) * 720); };
/** everything drawn at u, rounded: used to check that the loop closes */
const marks = (u: number) => {
  w.begin(); draw(u); w.end(); const r = (v: number) => Math.round(v * 200), out: string[] = [];
  const rows = (a: Float32Array, n: number) => { for (let i = 0; i < a.length; i += n) out.push(n + ':' + Array.from(a.subarray(i, i + n), r).join()); };
  rows(w.lines.used, 9); rows(w.topLines.used, 9); rows(w.dots.used, 5); rows(w.topDots.used, 5);
  w.solids.forEach((s, k) => { const a = s.mesh.instanceMatrix.array as Float32Array; for (let i = 0; i < s.mesh.count; i++) out.push(`s${k}:` + Array.from(a.subarray(i * 16, i * 16 + 16), r).join()); });
  return out;
};
Object.assign(window, {
  seconds: scene.seconds, frame, shot: (u: number, type = 'image/jpeg') => { frame(u); return canvas.toDataURL(type, 0.95); },
  /** framing in numbers: box of lit pixels (0..1), mean brightness, share of lit and of white pixels, draw time */
  stats: (u: number) => {
    const t = performance.now(); frame(u); const d = canvas.getContext('2d')!.getImageData(0, 0, W, H).data, ms = performance.now() - t; let l = W, r = 0, t0 = H, b = 0, sum = 0, lit = 0, white = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = d[(y * W + x) * 4]; sum += v; if (v > 235) white++; if (v > 40) { lit++; l = Math.min(l, x); r = Math.max(r, x); t0 = Math.min(t0, y); b = Math.max(b, y); } }
    const f = (v: number) => +v.toFixed(3); return { left: f(l / W), right: f(r / W), top: f(t0 / H), bottom: f(b / H), mean: f(sum / (W * H)), lit: f(lit / (W * H)), white: f(white / (W * H)), ms: Math.round(ms) };
  },
  seam: () => {
    frame(0); const px = () => canvas.getContext('2d')!.getImageData(0, 0, W, H).data.slice(), a = px(); frame(1); const b = px(); frame(1 / (scene.seconds * 30)); const c = px();
    const d = (x: Uint8ClampedArray, y: Uint8ClampedArray) => { let s = 0; for (let i = 0; i < x.length; i += 4) s += Math.abs(x[i] - y[i]); return s / (x.length / 4); };
    return { seam: d(a, b), oneFrame: d(a, c), marks: marks(0.3).length, lines: w.lines.used.length / 9, dots: w.dots.used.length / 5 }; // seam should be near 0, and far below oneFrame
  },
});
if (q.has('play')) requestAnimationFrame(function go(t) { frame((t / 1000 / scene.seconds) % 1); requestAnimationFrame(go); }); else frame(+(q.get('u') ?? 0));
document.title = 'ready';
