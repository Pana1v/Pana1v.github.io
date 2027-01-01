"""Bake real robot models, inverse-kinematics motion and a BARN world into small files for render/scenes.

uv run --no-project --with mujoco --with trimesh --with pymeshlab --with pillow --with scipy --with numpy \
    render/bake_models.py DOWNLOADS BARN_NPZ

DOWNLOADS holds: men (google-deepmind/mujoco_menagerie), jackal (jackal/jackal), tb3 (ROBOTIS-GIT/turtlebot3),
hand (left.glb, right.glb from @webxr-input-profiles/assets). See render/models/LICENSES.md.
"""
import base64, itertools, json, sys
from pathlib import Path
import mujoco, numpy as np, pymeshlab, trimesh
from PIL import Image
from scipy.ndimage import gaussian_filter1d

DL, OUT = Path(sys.argv[1]), Path(__file__).resolve().parent / 'models'
b64 = lambda a: base64.b64encode(a.tobytes()).decode()
rnd = lambda a, n=4: np.round(np.asarray(a, float), n).tolist()


def pack(parts, scale):
    """parts: [(vertices, faces, tone)] in one body frame -> quantised buffers"""
    v = np.vstack([p[0] for p in parts]); off = np.cumsum([0] + [len(p[0]) for p in parts])
    f = np.vstack([p[1] + o for p, o in zip(parts, off)]); t = np.concatenate([np.full(len(p[0]), round(p[2] * 255), np.uint8) for p in parts])
    return dict(v=b64(np.round(v / scale * 32767).astype('<i2')), i=b64(f.astype('<u2' if len(v) < 65536 else '<u4')), t=b64(t), wide=len(v) >= 65536)


def slim(v, f, target):
    m = trimesh.Trimesh(v, f, process=True); m.merge_vertices(digits_vertex=5)
    if len(m.faces) > target:
        ms = pymeshlab.MeshSet(); ms.add_mesh(pymeshlab.Mesh(m.vertices, m.faces))
        ms.meshing_decimation_quadric_edge_collapse(targetfacenum=int(target), qualitythr=.3, preservenormal=True, planarquadric=True); m = trimesh.Trimesh(ms.current_mesh().vertex_matrix(), ms.current_mesh().face_matrix())
    return np.asarray(m.vertices), np.asarray(m.faces)


def static(name, bodies, scale):
    OUT.joinpath(f'{name}.json').write_text(json.dumps(dict(scale=scale, bodies=bodies), separators=(',', ':')))


ARMS = {  # file, site at the tool, home pose, triangle budget, orientation weight
    'yam': ('i2rt_yam/yam.xml', 'grasp_site', [0, 1.0, 1.2, -.6, 0, 0], 120000, .25),
    'panda': ('franka_emika_panda/panda.xml', None, [0, 0, 0, -1.57, 0, 1.57, -.785], 120000, .3),
    'ur5e': ('universal_robots_ur5e/ur5e.xml', 'attachment_site', [3.14, -1.57, 1.57, -1.57, -1.57, 0], 120000, .3),
    'iiwa': ('kuka_iiwa_14/iiwa14.xml', 'attachment_site', [0, .785, 0, -1.57, 0, .6, 0], 120000, .3),
    'xarm7': ('ufactory_xarm7/xarm7.xml', 'link_tcp', [0, -.247, 0, .909, 0, 1.156, 0], 120000, .3),
    'gen3': ('kinova_gen3/gen3.xml', 'pinch_site', [0, .262, 3.14, -2.269, 0, .96, 1.57], 120000, .3),
    'so101': ('robotstudio_so101/so101.xml', 'gripperframe', [0, -.6, .6, .8, 0], 400000, .02),
}


class Arm:
    def __init__(self, name):
        xml, site, home, self.budget, self.w = ARMS[name]
        self.m = mujoco.MjModel.from_xml_path(str(DL / 'men' / xml)); self.d = mujoco.MjData(self.m); self.name = name
        self.n = len(home); self.home = np.array(home, float); m = self.m
        self.body = m.body('hand').id if site is None else m.site_bodyid[m.site(site).id]
        self.off = np.array([0, 0, .1034]) if site is None else m.site_pos[m.site(site).id].copy()
        R = np.zeros(9); mujoco.mju_quat2Mat(R, np.array([1., 0, 0, 0]) if site is None else m.site_quat[m.site(site).id]); self.R = R.reshape(3, 3)
        self.axis = self.off / np.linalg.norm(self.off) if name == 'so101' else self.R[:, 2]  # which way the tool points, in the body frame

    def tip(self, q):
        self.d.qpos[:] = self.m.qpos0; self.d.qpos[:self.n] = q; mujoco.mj_kinematics(self.m, self.d); mujoco.mj_comPos(self.m, self.d)
        R = self.d.xmat[self.body].reshape(3, 3); return self.d.xpos[self.body] + R @ self.off, R @ self.axis

    def solve(self, q, pos, z, steps=60):
        """damped least squares: tool point to pos, tool axis along z, staying near home"""
        lo, hi = self.m.jnt_range[:self.n].T; lim = self.m.jnt_limited[:self.n].astype(bool)
        for _ in range(steps):
            p, R = self.tip(q); J, Jr = np.zeros((3, self.m.nv)), np.zeros((3, self.m.nv)); mujoco.mj_jac(self.m, self.d, J, Jr, p, self.body)
            e = np.r_[pos - p, self.w * np.cross(R, z)]; A = np.vstack([J, self.w * Jr])[:, :self.n]
            P = A.T @ np.linalg.inv(A @ A.T + 2e-4 * np.eye(6)); dq = P @ e + (np.eye(self.n) - P @ A) @ (.03 * (self.home - q))
            q = q + np.clip(dq, -.25, .25); q = np.where(lim, np.clip(q, lo, hi), q)
        return q, np.linalg.norm(pos - self.tip(q)[0])

    def follow(self, P, Z, laps=3):
        q = self.home.copy(); q, _ = self.solve(q, P[0], Z[0], 400); out = []
        for lap in range(laps):
            out, err = [], []
            for p, z in zip(P, Z): q, e = self.solve(q, p, z, 25); out.append(q); err.append(e)
        out = np.unwrap(np.array(out), axis=0); gap = np.abs(out[0] - self.solve(out[-1], P[0], Z[0], 25)[0]).max()
        print(f'{self.name:6} worst miss {max(err)*1000:5.1f} mm, seam {gap:.3f} rad, biggest step {np.abs(np.diff(out, axis=0)).max():.3f} rad in joint', int(np.abs(np.diff(out, axis=0)).max(0).argmax()) + 1, 'at', int(np.abs(np.diff(out, axis=0)).max(1).argmax()))
        return out

    def export(self, **extra):
        m, bodies, top = self.m, [], 0
        geoms = [g for g in range(m.ngeom) if m.geom_type[g] == mujoco.mjtGeom.mjGEOM_MESH and m.geom_group[g] != 3]  # group 3 holds the collision shapes
        total = sum(m.mesh_facenum[m.geom_dataid[g]] for g in geoms); parts = {b: [] for b in range(m.nbody)}
        for g in geoms:
            k = m.geom_dataid[g]; a, n, fa, fn = m.mesh_vertadr[k], m.mesh_vertnum[k], m.mesh_faceadr[k], m.mesh_facenum[k]
            R = np.zeros(9); mujoco.mju_quat2Mat(R, m.geom_quat[g]); v, f = slim(m.mesh_vert[a:a + n], m.mesh_face[fa:fa + fn], max(60, self.budget * (fn / total) ** .8 * .8))
            c = m.mat_rgba[m.geom_matid[g]] if m.geom_matid[g] >= 0 else m.geom_rgba[g]
            v = v @ R.reshape(3, 3).T + m.geom_pos[g]; parts[m.geom_bodyid[g]].append((v, f, float(c[:3] @ [.3, .59, .11]))); top = max(top, np.abs(v).max())
        for b in range(1, m.nbody):
            j = m.body_jntadr[b]
            bodies.append(dict(p=int(m.body_parentid[b]) - 1, pos=rnd(m.body_pos[b], 5), quat=rnd(m.body_quat[b], 5),
                j=None if j < 0 else dict(slide=bool(m.jnt_type[j] == 2), axis=rnd(m.jnt_axis[j]), pos=rnd(m.jnt_pos[j], 5), q=int(m.jnt_qposadr[j])),
                **(pack(parts[b], top) if parts[b] else {})))
        tris = sum(len(p[1]) for ps in parts.values() for p in ps); print(f'{self.name:6} {tris} triangles')
        OUT.joinpath(f'{self.name}.json').write_text(json.dumps(dict(scale=float(top), bodies=bodies, nq=int(m.nq), dof=self.n, tip=dict(b=int(self.body) - 1, pos=rnd(self.off)), **extra), separators=(',', ':')))


def route(points, polar=False):
    """minimum-jerk moves through [(pos, tool axis, frames to get here)], closed"""
    P, Z = [], []; cyl = lambda p: np.array([np.hypot(p[0], p[1]), np.arctan2(p[1], p[0]), p[2]])
    for (p, a, _), (q, b, c) in zip(points, points[1:] + points[:1]):
        s = np.linspace(0, 1, c, endpoint=False); s = (s ** 3 * (10 - 15 * s + 6 * s * s))[:, None]; p, q, a, b = (np.asarray(v, float) for v in (p, q, a, b))
        if polar: m = (1 - s) * cyl(p) + s * cyl(q); P.append(np.c_[m[:, 0] * np.cos(m[:, 1]), m[:, 0] * np.sin(m[:, 1]), m[:, 2]])
        else: P.append((1 - s) * p + s * q)
        z = (1 - s) * a + s * b; Z.append(z / np.linalg.norm(z, axis=1)[:, None])
    return np.vstack(P), np.vstack(Z)


DOWN, FWD, TILT = [0, 0, -1], [.9, 0, -.25], [.5, 0, -.85]


def carry(a, b, lift, tool=0):  # pick at a, place at b, then bring it back
    a, b, up = np.add(a, [0, 0, tool]), np.add(b, [0, 0, tool]), np.array([0, 0, lift])
    return [(a + up, DOWN, 16), (a, DOWN, 12), (a, DOWN, 6), (a + up, DOWN, 12), (b + up, DOWN, 18), (b, DOWN, 12), (b, DOWN, 6), (b + up, DOWN, 10),
            (b + up, DOWN, 8), (b, DOWN, 10), (b, DOWN, 6), (b + up, DOWN, 12), (a + up, DOWN, 18), (a, DOWN, 12), (a, DOWN, 6)]


def arms():
    a = np.linspace(0, 2 * np.pi, 96, endpoint=False); moves = {}
    def move(arm, key, P, Z, w=.35, laps=3, **extra):
        r = Arm(arm); r.w = w; q = r.follow(P, Z, laps); moves.setdefault(arm, (r, {}))[1][key] = dict(q=rnd(q, 3), tip=rnd(P, 3), **extra)

    # a closed curve in the air, scaled to each arm
    z = np.c_[np.full(96, .55), .25 * np.sin(a), np.full(96, -.8)]; z /= np.linalg.norm(z, axis=1)[:, None]; curve = np.c_[.5 + .05 * np.cos(2 * a), .27 * np.sin(a), .36 + .12 * np.sin(2 * a + .6)]
    for arm, k in (('gen3', .9), ('yam', .62)): move(arm, 'trace', k * curve, z)
    for side in (1, -1):  # two YAMs fold a towel together, then open it again
        y = .04 * side; move('yam', 'foldL' if side > 0 else 'foldR', *route([([.48, y, .05], TILT, 8), ([.48, y, .03], TILT, 8), ([.4, y, .2], TILT, 22), ([.3, y, .05], TILT, 22), ([.3, y, .04], TILT, 10), ([.4, y, .2], TILT, 22), ([.48, y, .05], TILT, 22)]), w=.05)
    move('so101', 'stack', *route(carry([.22, .08, .03], [.21, -.09, .055], .06)), w=.01, a=[.22, .08], b=[.21, -.09])
    move('ur5e', 'cup', *route(carry([.48, .26, .05], [.52, -.22, .07], .2, .2), True), a=[.48, .26], b=[.52, -.22])
    t = np.linspace(0, 1, 30); spiral = [([.5 + .02 * k * np.cos(18 * k), .02 * k * np.sin(18 * k), .2], DOWN, 1) for k in t[::-1]]  # peg in hole with a spiral search
    move('panda', 'peg', *route([([.5, 0, .32], DOWN, 20), ([.52, 0, .2], DOWN, 18)] + spiral + [([.5, 0, .12], DOWN, 16), ([.5, 0, .12], DOWN, 8), ([.5, 0, .2], DOWN, 14)]))
    move('xarm7', 'pour', *route([([.45, -.2, .2], FWD, 20), ([.45, -.2, .2], FWD, 8), ([.47, -.02, .36], FWD, 24), ([.47, -.02, .36], FWD, 30), ([.45, -.2, .2], FWD, 24)]), tilt=rnd(np.r_[np.zeros(22), np.sin(np.linspace(0, np.pi, 64)) ** .7, np.zeros(20)], 3))
    c, R = np.array([.58, 0, .08]), .24; n = np.c_[np.sin(.5 * np.sin(a)) * .8, np.sin(.6 * np.sin(2 * a)), np.full(96, 1.)]; n /= np.linalg.norm(n, axis=1)[:, None]
    move('iiwa', 'polish', c + (R + .05) * n, -n, dome=[*c, R])
    A, B, h = np.array([.52, -.24, .06]), np.array([.5, .28, .14]), np.array([0, 0, .24])  # LIBERO-style: mug into basket
    move('panda', 'pick', *route([(A + h, DOWN, 16), (A, DOWN, 22), (A, DOWN, 8), (A + h, DOWN, 18), (B + h, DOWN, 30), (B, DOWN, 14), (B, DOWN, 8), (B + h, DOWN, 14), (A + h, DOWN, 30)]), a=rnd(A), b=rnd(B))
    ports, lay = [[.5, -.09], [.5, .09], [.6, 0]], []  # cable insertion into three ports of a task board
    for x, y in ports: lay += [([x, y, .46], DOWN, 18), ([x + .012, y - .01, .35], DOWN, 14), ([x, y, .345], DOWN, 8), ([x, y, .295], DOWN, 12), ([x, y, .295], DOWN, 8), ([x, y, .46], DOWN, 14)]
    move('ur5e', 'plug', *route(lay), ports=ports)

    # LEAP: an asymmetric pick-and-place tour, solved exactly (Held-Karp)
    rng = np.random.default_rng(11); obj = []
    while len(obj) < 10:
        r, t = rng.uniform(.38, .72), rng.uniform(-.95, .95); p = np.array([r * np.cos(t), r * np.sin(t)])
        if all(np.linalg.norm(p - o) > .15 for o in obj) and p[0] > .25: obj.append(p)
    obj = np.array(obj); bins = np.array([[.1, .6], [.1, -.6]]); to = np.arange(10) % 2; n = 10
    cost = np.linalg.norm(bins[to][:, None] - obj[None], axis=2) + np.linalg.norm(obj - bins[to], axis=1)[None]
    best = {(1, 0): (0, -1)}
    for size in range(2, n + 1):
        for S in itertools.combinations(range(1, n), size - 1):
            bits = 1 | sum(1 << i for i in S)
            for j in S: best[bits, j] = min((best[bits ^ (1 << j), i][0] + cost[i, j], i) for i in range(n) if bits >> i & 1 and i != j and (bits ^ (1 << j), i) in best)
    bits = (1 << n) - 1; j = min(range(1, n), key=lambda i: best[bits, i][0] + cost[i, 0]); order = []
    while j != -1: order.append(int(j)); bits, j = bits ^ (1 << j), best[bits, j][1]
    order = order[::-1]; print('tour', order); way, up = [], np.array([0, 0, .16])
    for i in order:
        o, b = np.r_[obj[i], .17], np.r_[bins[to[i]], .34]; way += [(o + up, DOWN, 14), (o, DOWN, 5), (o, DOWN, 2), (o + up, DOWN, 5), (b, DOWN, 12), (b, DOWN, 2)]
    move('ur5e', 'tour', *route(way, True), laps=2, obj=rnd(obj, 3), bins=rnd(bins), to=to.tolist(), order=order, cost=rnd(cost, 3))
    for r, m in moves.values(): r.export(moves=m)


def rovers():
    rot = lambda r, p, y: trimesh.transformations.euler_matrix(r, p, y); load = lambda p: trimesh.load(DL / p, force='mesh')
    def body(items, scale):
        parts = []
        for path, T, s, tris, tone in items:
            m = load(path); m.apply_scale(s); m.apply_transform(T); parts.append((*slim(m.vertices, m.faces, tris), tone))
        return dict(p=-1, pos=[0, 0, 0], quat=[1, 0, 0, 0], j=None, **pack(parts, scale))
    at = lambda x, y, z, R=np.eye(4): trimesh.transformations.translation_matrix([x, y, z]) @ R; J = 'jackal/jackal_description/meshes/'; T = 'tb3/turtlebot3_description/meshes/'; h = np.pi / 2
    static('jackal', [body([(J + 'jackal-base.stl', at(0, 0, -.0655, rot(h, 0, h)), 1, 6000, .45), (J + 'jackal-fender.stl', np.eye(4), 1, 900, .9), (J + 'jackal-fender.stl', rot(0, 0, np.pi), 1, 900, .9), (J + 'hokuyo_ust10.stl', at(.12, 0, .184), 1, 2200, .3)], .6),
                      body([(J + 'jackal-wheel.stl', rot(h, 0, 0), 1, 2600, .18)], .6)], .6)
    static('burger', [body([(T + 'bases/burger_base.stl', at(-.032, 0, .01), .001, 9000, .35), (T + 'sensors/lds.stl', at(-.032, 0, .182), .001, 1600, .7)], .25),
                      body([(T + 'wheels/left_tire.stl', np.eye(4), .001, 1400, .15)], .25)], .25)


def barn():
    """BARN world 222 and a smooth clear path through it. Start and goal share x, so the course tiles along y."""
    c = np.array(np.load(sys.argv[2], allow_pickle=True)['centers'][222].tolist()); c = c[~((c[:, 1] < .1) & (c[:, 0] > -4.4) & (c[:, 0] < -.1))] + [2.25, 0]; L = 9.6
    import heapq
    s = .05; X, Y = np.arange(-2.1, 2.11, s), np.arange(0, L + s / 2, s); g = np.stack(np.meshgrid(X, Y, indexing='ij'), -1)
    tiled = np.vstack([c, c + [0, L], c - [0, L]]); clear = np.min(np.linalg.norm(g[:, :, None] - tiled[None, None], axis=3), axis=2) - .075
    step = lambda d: np.where(d < .22, 1e6, 1 + .25 / np.maximum(d, .05) ** 1.5); w = step(clear); i0 = int(np.argmin(abs(X)))
    dist, prev, heap = {(i0, 0): 0}, {}, [(0, (i0, 0))]; goal = (i0, len(Y) - 1)
    while heap:
        d, n = heapq.heappop(heap)
        if n == goal: break
        if d > dist[n]: continue
        for a, b in itertools.product((-1, 0, 1), repeat=2):
            k = n[0] + a, n[1] + b
            if (a or b) and 0 <= k[0] < len(X) and 0 <= k[1] < len(Y) and d + w[k] * np.hypot(a, b) < dist.get(k, 1e18): dist[k] = d + w[k] * np.hypot(a, b); prev[k] = n; heapq.heappush(heap, (dist[k], k))
    path = [goal]
    while path[-1] in prev: path.append(prev[path[-1]])
    p = np.array([[X[a], Y[b]] for a, b in path[::-1]]); t = np.linspace(0, 1, len(p)); off = p - np.c_[0 * t, t * L]
    off = gaussian_filter1d(off[:-1], 4, axis=0, mode='wrap'); p = off + np.c_[0 * t, t * L][:-1]
    near = min(np.linalg.norm(tiled - q, axis=1).min() for q in p) - .075; print(f'barn: {len(c)} cylinders, path {len(p)} points, closest pass {near:.2f} m')
    OUT.joinpath('barn.json').write_text(json.dumps(dict(L=L, r=.075, cyl=rnd(c, 3), path=rnd(p, 3)), separators=(',', ':')))


def basement():
    """The occupancy grid the thesis robot made of a basement, as runs of wall cells"""
    g = np.asarray(Image.open(DL / 'basement.png').convert('L')); wall = g < 60; ys, xs = np.nonzero(wall); free = g > 245
    print('basement', g.shape, np.unique(g, return_counts=True)[0][:12], wall.sum(), free.sum()); runs = []
    for y in range(g.shape[0]):
        d = np.diff(np.r_[0, wall[y].astype(int), 0]); runs += [[int(a), int(b - a), y] for a, b in zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0])]
    OUT.joinpath('basement.json').write_text(json.dumps(dict(w=g.shape[1], h=g.shape[0], runs=runs, free=[int(v) for v in np.argwhere(free).mean(0)[::-1]]), separators=(',', ':')))


if __name__ == '__main__':
    arms(); rovers(); barn(); basement()
    for s in ('left', 'right'): OUT.joinpath(f'hand-{s}.glb').write_bytes((DL / f'hand/{s}.glb').read_bytes())
