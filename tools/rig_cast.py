"""Turns the unrigged "Characters_ Extras" pack into src/assets/cast.glb.

    python3 -I tools/rig_cast.py <characters__extras.glb> src/assets/cast.glb

The pack is 35 bare meshes standing with their arms half out. For each one this finds the joints by slicing the
body, weights every vertex to the ten parts of the ragdoll (src/chars/look.ts, P), and works out the matrices
that take the mesh from how it stands to how the ragdoll stands: arms and legs straight down. Needs numpy and Pillow.
"""
import io, json, math, os, struct, sys
import numpy as np
from PIL import Image

# Mesh number in the pack: who plays it, how tall, and what the measuring gets wrong.
CAST = {
    0: dict(id='vincent', tall=1.88), 1: dict(id='marcus'), 2: dict(id='doug', tall=1.9), 3: dict(id='phil'), 4: dict(id='carol'),
    5: dict(id='zeke'), 6: dict(id='kyle'), 7: dict(id='greg'), 8: dict(id='chad', tall=1.8), 9: dict(id='tanner'),
    10: dict(id='wendy'), 11: dict(id='susan'), 12: dict(id='nadia'), 13: dict(id='linda'), 14: dict(id='brenda'),
    15: dict(id='tourist'), 16: dict(id='tess'), 17: dict(id='jade'), 18: dict(id='earl'), 19: dict(id='abernathy'),
    20: dict(id='omar'), 21: dict(id='gertrude'), 22: dict(id='raven'), 23: dict(id='rosa'), 31: dict(id='officer'),
    32: dict(id='deputy'), 33: dict(id='priya'), 34: dict(id='gus'),
    24: dict(id='ghoul', tall=1.88, s=1.04, neck=0.825), 25: dict(id='gremlin', tall=1.32, s=0.74, head=1.4, ooze=[0.55, 0.85, 0.2]),
    26: dict(id='boss', tall=2.42, s=1.4), 27: dict(id='ghost', tall=1.82, s=1.02),
    28: dict(id='bear', tall=1.92, s=1.14, neck=0.8, ooze=[0.55, 0.85, 0.2]), 29: dict(id='handbear', tall=1.92, s=1.14, neck=0.8, ooze=[0.55, 0.85, 0.2]),
    30: dict(id='long', tall=2.4, s=1.1, neck=0.8, ooze=[0.6, 0.32, 1.1]),
}
# Read off by eye, as fractions of the finished height: left eye across, eyes up, mouth up.
FACES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faces.json')))
# Masks, skulls and fur: nothing on them moves.
STILL = {'ghoul', 'ghost', 'long', 'bear', 'handbear', 'gremlin', 'boss'}

src, out = sys.argv[1:3]
raw = open(src, 'rb').read()
jl = struct.unpack('<I', raw[12:16])[0]
G = json.loads(raw[20:20 + jl])
BIN = raw[28 + jl:]
TYPE = {5123: ('<u2', 2), 5125: ('<u4', 4), 5126: ('<f4', 4), 5121: ('u1', 1)}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read(i):
    a = G['accessors'][i]
    v = G['bufferViews'][a['bufferView']]
    t, size = TYPE[a['componentType']]
    w = WIDE[a['type']]
    at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    step = v.get('byteStride', size * w)
    b = np.frombuffer(BIN, np.uint8, count=step * (a['count'] - 1) + size * w, offset=at)
    idx = np.arange(a['count'])[:, None] * step + np.arange(size * w)
    return b[idx].copy().view(t).reshape(a['count'], w)


def local(n):
    if 'matrix' in n:
        return np.array(n['matrix']).reshape(4, 4).T
    m = np.eye(4)
    x, y, z, w = n.get('rotation', [0, 0, 0, 1])
    m[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    m[:3, :3] *= n.get('scale', [1, 1, 1])
    m[:3, 3] = n.get('translation', [0, 0, 0])
    return m


meshes = []


def walk(i, m):
    n = G['nodes'][i]
    m = m @ local(n)
    if 'mesh' in n:
        meshes.append((n['mesh'], m))
    for c in n.get('children', []):
        walk(c, m)


for r in G['scenes'][G.get('scene', 0)]['nodes']:
    walk(r, np.eye(4))


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def turn(a, b):
    """The least rotation that takes direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v = np.cross(a, b)
    c = a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def rigid(r, frm, to):
    m = np.eye(4)
    m[:3, :3] = r
    m[:3, 3] = np.asarray(to) - r @ np.asarray(frm)
    return m


def cut(tri, y):
    """The shapes a level cut makes, as (x0, x1, z0, z1), left to right."""
    lo, hi = tri[:, :, 1].min(1), tri[:, :, 1].max(1)
    segs = []
    for t in tri[(lo < y) & (hi > y)]:
        p = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            ya, yb = t[a, 1], t[b, 1]
            if (ya < y) != (yb < y):
                p.append(t[a] + (t[b] - t[a]) * ((y - ya) / (yb - ya)))
        if len(p) == 2:
            segs.append((min(p[0][0], p[1][0]), max(p[0][0], p[1][0]), min(p[0][2], p[1][2]), max(p[0][2], p[1][2])))
    out = []
    for s in sorted(segs):
        if out and s[0] <= out[-1][1] + 0.004:
            o = out[-1]
            out[-1] = (o[0], max(o[1], s[1]), min(o[2], s[2]), max(o[3], s[3]))
        else:
            out.append(s)
    return out


mid = lambda o: ((o[0] + o[1]) / 2, (o[2] + o[3]) / 2)
DOWN = np.array([0, -1.0, 0])
chunks, views, accs, gm, gn, gi, gt, gmat = [], [], [], [], [], [], [], []


def push(b, target=None):
    while sum(map(len, chunks)) % 4:
        chunks.append(b'\0')
    v = dict(buffer=0, byteOffset=sum(map(len, chunks)), byteLength=len(b))
    if target:
        v['target'] = target
    chunks.append(b)
    views.append(v)
    return len(views) - 1


def acc(a, kind, ct, norm=False, target=34962, box=False):
    d = dict(bufferView=push(a.tobytes(), target), componentType=ct, count=len(a) if a.ndim > 1 else a.size, type=kind)
    if norm:
        d['normalized'] = True
    if box:
        d.update(min=[float(v) for v in a.min(0)], max=[float(v) for v in a.max(0)])
    accs.append(d)
    return len(accs) - 1


for num, (mi, m) in enumerate(meshes):
    o = CAST.get(num)
    if not o:
        continue
    prim = G['meshes'][mi]['primitives'][0]
    at = prim['attributes']
    pos = read(at['POSITION']).astype(float)
    nor = read(at['NORMAL']).astype(float)
    uv = read(at['TEXCOORD_0']).astype(np.float32)
    ix = read(prim['indices']).astype(np.uint32).reshape(-1, 3)
    pos = pos @ m[:3, :3].T + m[:3, 3]
    nor = nor @ np.linalg.inv(m[:3, :3])
    # They face +X. Ours face +Z.
    f = np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.0]])
    pos, nor = pos @ f.T, nor @ f.T
    nor /= np.linalg.norm(nor, axis=1, keepdims=True) + 1e-9
    if np.linalg.det(m[:3, :3]) < 0:
        ix = ix[:, ::-1]
    pos[:, 0] -= (pos[:, 0].min() + pos[:, 0].max()) / 2
    pos[:, 1] -= pos[:, 1].min()
    native = pos[:, 1].max()
    h = o.get('tall', native)
    pos *= h / native
    # Stand it over its own hips.
    waist_ = pos[(pos[:, 1] > 0.5 * h) & (pos[:, 1] < 0.6 * h) & (abs(pos[:, 0]) < 0.12 * h)]
    pos[:, 2] -= (waist_[:, 2].min() + waist_[:, 2].max()) / 2
    tri = pos[ix]
    s = o.get('s', h / 1.72)

    # --- Measure ---
    ys = np.arange(0.02, 0.97, 0.005) * h
    cuts = {round(y / h, 3): cut(tri, y) for y in ys}
    gap, arm = [], []
    for k, c in cuts.items():
        if k < 0.36 or k > 0.82 or len(c) < 3:
            continue
        # Both sides, averaged: the pack is close to symmetrical.
        right = [q for q in c if q[1] > 0]
        if len(right) < 2:
            continue
        # The widest gap is the one beside the body. The rest are between fingers.
        w = max(range(1, len(right)), key=lambda i: right[i][0] - right[i - 1][1])
        inner, rest = right[w - 1], right[w:]
        outer = (rest[0][0], rest[-1][1], min(q[2] for q in rest), max(q[3] for q in rest))
        if outer[0] - inner[1] > 0.004 and outer[0] > 0.12 * h / 1.72:
            gap.append((k * h, (outer[0] + inner[1]) / 2))
            arm.append((k * h, *mid(outer)))
    gap, arm = np.array(gap), np.array(arm)
    # The armpit is the top of the unbroken run of gaps.
    top = len(gap) - 1
    pit = gap[top]
    a0 = arm[arm[:, 0] > pit[0] - 0.13 * h]
    fit = np.polyfit(a0[:, 0], a0[:, 1:], 1)
    d = np.array([-fit[0][0], -1.0, -fit[0][1]])
    d /= np.linalg.norm(d)
    on = np.array([fit[0][0] * pit[0] + fit[1][0], pit[0], fit[0][1] * pit[0] + fit[1][1]])
    S = on + d * ((np.array([pit[1], pit[0], on[2]]) - on) @ d) - d * 0.06 * h
    is_arm = (pos[:, 0] > np.interp(pos[:, 1], gap[:, 0], gap[:, 1])) & ((pos - S) @ d > 0)
    tip = pos[is_arm][((pos[is_arm] - S) @ d).argmax()]
    L = np.linalg.norm(tip - S)
    ey = S[1] + (tip[1] - S[1]) * 0.42
    E = np.array([np.interp(ey, arm[:, 0], arm[:, 1]), ey, np.interp(ey, arm[:, 0], arm[:, 2])])
    legs = [k for k, c in cuts.items() if 0.2 < k < 0.56 and any(p[1] < 0.004 for p in c) and not any(p[0] < -0.004 and p[1] > 0.004 for p in c)]
    crotch = max(legs) * h
    hy = np.clip(crotch + 0.045 * h, 0.485 * h, 0.535 * h)

    def leg(y):
        c = min(cuts, key=lambda k: abs(k * h - y))
        p = [q for q in cuts[c] if q[1] > 0.02 and q[0] > -0.03]
        return mid(p[0])

    kx, kz = leg(0.28 * h)
    ax, az = leg(0.075 * h)
    tx, tz = leg(min(0.4 * h, crotch - 0.03 * h))
    body = lambda y: min(cuts[min(cuts, key=lambda k: abs(k * h - y))], key=lambda p: abs(p[0] + p[1]))
    hz = mid(body(hy))[1]
    H, K, A = np.array([tx, hy, hz]), np.array([kx, 0.28 * h, kz]), np.array([ax, 0.055 * h, az])
    ny = o.get('neck', 0.85) * h
    near = pos[(abs(pos[:, 1] - ny) < 0.025 * h) & (abs(pos[:, 0]) < 0.05 * h)]
    N = np.array([0, ny, (near[:, 2].min() + near[:, 2].max()) / 2])

    # --- Weigh ---
    ax_ = abs(pos[:, 0])
    side = pos[:, 0] > 0
    P = np.stack([ax_, pos[:, 1], pos[:, 2]], 1)
    t = (P - S) @ d
    outside = (pos[:, 1] > pit[0]) | (ax_ > np.interp(pos[:, 1], gap[:, 0], gap[:, 1]))
    wa = smooth(0.005 * h, 0.075 * h, t) * outside
    # A head hangs forward of the shoulders on some of them, and is nobody's arm.
    wa = np.where((pos[:, 1] > S[1] + 0.02 * h) & (ax_ < S[0]), wa * 0, wa)
    te = (E - S) @ d
    we = smooth(te - 0.03 * h, te + 0.03 * h, t)
    wl = (1 - smooth(crotch - 0.02 * h, hy + 0.035 * h, pos[:, 1])) * (1 - wa) * (~outside | (pos[:, 1] < pit[0]))
    wk = 1 - smooth(K[1] - 0.035 * h, K[1] + 0.035 * h, pos[:, 1])
    wn = smooth(ny - 0.012 * h, ny + 0.022 * h, pos[:, 1]) * (1 - wa)
    left = np.where(pos[:, 1] > crotch - 0.01 * h, smooth(-0.025 * h, 0.025 * h, pos[:, 0]), side.astype(float))
    W = np.zeros((len(pos), 10))
    W[:, 2], W[:, 3] = wa * (1 - we) * side, wa * we * side
    W[:, 4], W[:, 5] = wa * (1 - we) * ~side, wa * we * ~side
    W[:, 6], W[:, 7] = wl * (1 - wk) * left, wl * wk * left
    W[:, 8], W[:, 9] = wl * (1 - wk) * (1 - left), wl * wk * (1 - left)
    W[:, 1] = wn
    W[:, 0] = np.clip(1 - W[:, 1:].sum(1), 0, 1)
    W /= W.sum(1, keepdims=True)
    order = np.argsort(-W, 1)[:, :4]
    w4 = np.take_along_axis(W, order, 1)
    w4 = np.round(w4 / w4.sum(1, keepdims=True) * 255).astype(int)
    w4[:, 0] += 255 - w4.sum(1)

    head = pos[wn > 0.6]
    if 'head' in o:
        k = 1 + (o['head'] - 1) * wn[:, None]
        pos = N + (pos - N) * k
        head = pos[wn > 0.6]
    lo, hi = head.min(0), head.max(0)

    # --- The same body with its limbs hanging straight ---
    ua, la = np.linalg.norm(E - S), np.linalg.norm(tip - E)
    th, sh = np.linalg.norm(K - H), np.linalg.norm(A - K) + A[1]
    hip = th + sh
    up = hip - H[1]
    flat = lambda p: np.array([p[0], p[1] + up, p[2] - hz])
    S2, H2, N2 = flat(S), np.array([H[0], hip, 0]), flat(N)
    # Shoulders sit over the hips, or a hunched one topples about its own middle.
    E2, K2 = S2 + DOWN * ua, H2 + DOWN * th
    torso = np.eye(4)
    torso[:3, 3] = [0, up, -hz]
    M = [torso, torso]
    mir = np.diag([-1.0, 1, 1])
    joints = {'neck': N2, 'arm': S2, 'leg': H2}
    for sx in (np.eye(3), mir):
        M += [rigid(turn(sx @ (E - S), DOWN), sx @ S, sx @ S2), rigid(turn(sx @ (tip - E), DOWN), sx @ E, sx @ E2)]
    for sx in (np.eye(3), mir):
        M += [rigid(turn(sx @ (K - H), DOWN), sx @ H, sx @ H2), rigid(turn(sx @ (A - K), DOWN), sx @ K, sx @ K2)]
    centre = [np.array([0, hip + (N2[1] - hip) / 2, N2[2] / 2]), flat((lo + hi) / 2)]
    for sx in (np.eye(3), mir):
        centre += [sx @ (S2 + DOWN * ua / 2), sx @ (E2 + DOWN * la / 2)]
    for sx in (np.eye(3), mir):
        centre += [sx @ (H2 + DOWN * th / 2), sx @ (K2 + DOWN * sh / 2)]
    inv = []
    for c, q in zip(centre, M):
        k = np.eye(4)
        k[:3, 3] = -c
        inv.append((k @ q).T.reshape(-1))
    # Pose it and look for skin that tears: an edge pulled to many times its length means a badly weighted vertex.
    stand = np.zeros_like(pos)
    for b, q in enumerate(M):
        stand += W[:, b:b + 1] * (pos @ q[:3, :3].T + q[:3, 3])
    edge = lambda p: np.linalg.norm(p[ix] - np.roll(p[ix], 1, 1), axis=2)
    e0, e1 = edge(pos), edge(stand)
    torn = (e1 > 0.06 * h) & (e1 > e0 * 2.2)
    if torn.any():
        print('   TORN', o['id'], int(torn.any(1).sum()), np.round(pos[ix][torn.any(1)][:3] / h, 3).tolist())
    # How far the arms have to hang out to clear the body, and how big round it is.
    waist = max(max(abs(q[0]), abs(q[1])) for y in np.arange(hy, S[1] - 0.1 * h, 0.02 * h) for q in [body(y)])
    chest = body(S[1] - 0.12 * h)
    splay = max(0.05, math.atan2(waist + 0.045 * s - S[0], ua + la * 0.35))
    girth = np.clip(((chest[1] - chest[0]) / 2 / 0.15 + (chest[3] - chest[2]) / 2 / 0.115) / 2 / s, 0.7, 1.6)
    ex, ey2, mx = np.array(FACES[o['id']]) * pos[:, 1].max()
    grow = o.get('head', 1)
    front = float(head[(abs(head[:, 0]) < 0.03 * h) & (abs(head[:, 1] - ey2) < 0.03 * h * grow)][:, 2].max(initial=hi[2] * 0.8))
    r3 = lambda a: [round(float(v), 4) for v in np.ravel(a)]
    extras = dict(s=round(s, 3), hip=r3(hip)[0], torso=r3(N2[1] - hip)[0], girth=r3(girth)[0], head=r3(max(0.125 * s, (hi[1] - lo[1]) * 0.47))[0], ua=r3(ua)[0], la=r3(la * 0.94)[0], th=r3(th)[0], sh=r3(sh)[0], splay=r3(splay)[0], neck=r3(N2), arm=r3(S2), leg=r3(H2), centres=r3(centre), inv=r3(inv), eye=r3([ex, ey2, front]), mouth=r3(mx)[0], still=o['id'] in STILL)
    # --- Skin ---
    mt = G['materials'][prim['material']]
    im = G['images'][G['textures'][mt['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
    v = G['bufferViews'][im['bufferView']]
    pic = Image.open(io.BytesIO(BIN[v['byteOffset']:v['byteOffset'] + v['byteLength']])).convert('RGB')
    if o.get('ooze'):
        # Nothing in this shop bleeds. It oozes.
        a = np.asarray(pic).astype(float)
        red = np.clip((a[..., 0] - np.maximum(a[..., 1], a[..., 2]) * 1.45) / 30, 0, 1)[..., None]
        goo = a[..., :1] * np.array(o['ooze'])
        pic = Image.fromarray(np.uint8(a * (1 - red) + goo * red))
    # Bare skin, for eyelids and for the faces that go blank: the middle of a handful of dabs about the face.
    ft = pos[ix]
    ft, fu = ft[ft[:, :, 2].min(1) > front - 0.09 * h * grow], uv[ix][ft[:, :, 2].min(1) > front - 0.09 * h * grow]
    dabs = []
    for x, y in [(k * ex * u, ey2 + (mx - ey2) * v) for k in (-1, 1) for u in (0.75, 1, 1.2) for v in (0.5, 0.65, 0.8)] + [(0, mx - ex * 0.8), (0.3 * ex, mx - ex * 0.8), (0, ey2 + ex * 0.5), (0, ey2 + ex)]:
        A, B, C = ft[:, 0, :2], ft[:, 1, :2], ft[:, 2, :2]
        det = (B[:, 1] - C[:, 1]) * (A[:, 0] - C[:, 0]) + (C[:, 0] - B[:, 0]) * (A[:, 1] - C[:, 1])
        det = np.where(abs(det) < 1e-12, 1e-12, det)
        w0 = ((B[:, 1] - C[:, 1]) * (x - C[:, 0]) + (C[:, 0] - B[:, 0]) * (y - C[:, 1])) / det
        w1 = ((C[:, 1] - A[:, 1]) * (x - C[:, 0]) + (A[:, 0] - C[:, 0]) * (y - C[:, 1])) / det
        hit = np.where((w0 >= 0) & (w1 >= 0) & (w0 + w1 <= 1))[0]
        if len(hit):
            t0 = max(hit, key=lambda i: ft[i, :, 2].mean())
            c = fu[t0, 0] * w0[t0] + fu[t0, 1] * w1[t0] + fu[t0, 2] * (1 - w0[t0] - w1[t0])
            dabs.append(pic.getpixel((int(c[0] % 1 * 511), int(c[1] % 1 * 511))))
    dabs.sort(key=sum)
    extras['tone'] = [int(c) for c in np.mean(dabs[len(dabs) // 3:-2] or dabs or [(90, 80, 70)], 0)]
    buf = io.BytesIO()
    pic.save(buf, 'WEBP', quality=80, method=6)
    gi.append(dict(bufferView=push(buf.getvalue()), mimeType='image/webp'))
    gt.append(dict(sampler=0, extensions={'EXT_texture_webp': dict(source=len(gi) - 1)}))
    gmat.append(dict(name=o['id'], doubleSided=False, pbrMetallicRoughness=dict(baseColorTexture=dict(index=len(gt) - 1), metallicFactor=0)))
    gm.append(dict(name=o['id'], extras=extras, primitives=[dict(material=len(gmat) - 1, indices=acc(ix.reshape(-1).astype('<u2'), 'SCALAR', 5123, target=34963), attributes=dict(
        POSITION=acc(pos.astype('<f4'), 'VEC3', 5126, box=True), NORMAL=acc(np.c_[np.round(nor * 127), np.zeros(len(nor))].astype('i1'), 'VEC3', 5120, True),
        TEXCOORD_0=acc(uv.astype('<f4'), 'VEC2', 5126), JOINTS_0=acc(order.astype('u1'), 'VEC4', 5121), WEIGHTS_0=acc(w4.astype('u1'), 'VEC4', 5121, True)))]))
    views[accs[gm[-1]['primitives'][0]['attributes']['NORMAL']]['bufferView']]['byteStride'] = 4
    gn.append(dict(mesh=len(gm) - 1, name=o['id']))
    print(f"{num:2} {o['id']:10} h {h:.2f} crotch {crotch/h:.2f} S {S/h} E {E/h} L {L/h:.2f} H {H[0]/h:.3f} pit {pit/h} girth {girth:.2f} splay {splay:.2f} verts {len(pos)}")

data = b''.join(chunks)
data += b'\0' * (-len(data) % 4)
j = json.dumps(dict(asset=dict(version='2.0', extras=G['asset']['extras']), extensionsUsed=['EXT_texture_webp'], extensionsRequired=['EXT_texture_webp'], scene=0, scenes=[dict(nodes=list(range(len(gn))))], nodes=gn, meshes=gm, materials=gmat, textures=gt, images=gi, samplers=[dict(magFilter=9728, minFilter=9987)], accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(data))]), separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
open(out, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(data)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(data), 0x004E4942) + data)
print(len(gm), 'characters,', (28 + len(j) + len(data)) // 1024, 'KB')
