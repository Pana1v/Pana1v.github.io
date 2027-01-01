import { Robot, sample, sin, T, TAU, type Scene3D } from '../kit';
// Engine check: one real arm and primitives.
export default { seconds: 6, async build(w) {
  const yam = await Robot.load(w, 'yam', 2), ur = await Robot.load(w, 'ur5e'), so = await Robot.load(w, 'so101');
  return (u) => {
    w.orbit([0.3, 0, 0.25], 2.4, 0.9 + 0.3 * sin(TAU * u), 0.35); w.box.add(T(0.3, 0, -0.03, 0, 0, 0, 1.6, 1.8, 0.05), 0.16); w.grid(3, 0.25, 0.15, 0, 0, -0.06);
    const q = sample(yam.move('foldL').q, u), m = yam.draw(T(0, 0.3, 0), q); w.axes(yam.tool(m), 0.08);
    yam.draw(T(0, 0.05, 0), sample(yam.move('foldR').q, u)); ur.draw(T(-0.25, -0.5, 0), sample(ur.move('tour').q, u)); so.draw(T(0.5, 0.55, 0), sample(so.move('stack').q, u));
    w.lines.path(yam.move('foldL').tip.map(([x, y, z]) => [x, y + 0.3, z]), 1.5, 0.8, true);
    w.ball.add(T(0.7, 0, 0.08, 0, 0, 0, 0.08), 0.9); w.cyl.add(T(0.7, 0.25, 0.1, 0, 0, 0, 0.05, 0.05, 0.2), 0.5); w.dots.add(0.7, 0, 0.3, 0.02, 1);
  };
} } satisfies Scene3D;
