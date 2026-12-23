import os
import sys
import time

import bpy
import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from animal import Parcel, Skin, Surface, ribbons, rows, spread, streaks
from fields import encode, mix, smooth, srgb
from flesh import Flesh
from images import save
from shapes import grid_faces

SIDES = (("L", 1), ("R", -1))
SPINE = ("hips", "spine1", "spine2", "chest", "neck1", "neck2", "head")


def in_head(kind, p):
    origin, axes = kind.head_frame()
    h = (p - origin) @ axes
    h[..., 1] = np.abs(h[..., 1])
    return h


def in_jaw(kind, p):
    origin, axes = kind.jaw_frame()
    j = (p - origin) @ axes
    j[..., 1] = np.abs(j[..., 1])
    return j


def skeleton(kind):
    joint = {k: np.array(v) for k, v in kind.JOINTS.items()}
    origin, axes = kind.head_frame()
    jaw_origin, jaw_axes = kind.jaw_frame()
    head = lambda *p: origin + axes @ np.array(p)
    line = [np.array(p, float) for p in kind.SPINE] + [origin]
    bones = [(name, SPINE[i - 1] if i else None, line[i], line[i + 1]) for i, name in enumerate(SPINE[:-1])]
    ribs = np.array(kind.RIBS, float)
    bones.insert(4, ("ribs", "spine2", ribs, ribs + (0, 0, -0.1)))
    bones += [("head", "neck2", origin, head(*kind.SNOUT)), ("jaw", "head", head(*kind.HINGE), jaw_origin + jaw_axes @ np.array(kind.CHIN))]
    for side, s in SIDES:
        flip = np.array([1, s, 1])
        eye = head(*(kind.EYE * flip))
        base, tip = (head(*(e * flip)) for e in kind.EAR)
        bones += [
            (f"ear_{side}", "head", base, tip),
            (f"eye_{side}", "head", eye, eye + axes @ (kind.GAZE @ np.array([0.03, 0, 0]) * flip)),
            (f"lid_up_{side}", "head", eye, eye + np.array([0, 0, 0.03])),
            (f"lid_low_{side}", "head", eye, eye - np.array([0, 0, 0.03])),
            (f"lip_{side}", "head", head(*(kind.LIP * flip)), head(*(kind.LIP * flip + (0.05, 0, -0.02)))),
            (f"scapula_{side}", "chest", joint["scapula"] * flip, joint["shoulder"] * flip),
            (f"humerus_{side}", f"scapula_{side}", joint["shoulder"] * flip, joint["elbow"] * flip),
            (f"forearm_{side}", f"humerus_{side}", joint["elbow"] * flip, joint["wrist"] * flip),
            (f"hand_{side}", f"forearm_{side}", joint["wrist"] * flip, joint["knuckle"] * flip),
            (f"fingers_{side}", f"hand_{side}", joint["knuckle"] * flip, (joint["knuckle"] + kind.TOE) * flip),
            (f"femur_{side}", "hips", joint["hip"] * flip, joint["stifle"] * flip),
            (f"tibia_{side}", f"femur_{side}", joint["stifle"] * flip, joint["hock"] * flip),
            (f"foot_{side}", f"tibia_{side}", joint["hock"] * flip, joint["ball"] * flip),
            (f"toes_{side}", f"foot_{side}", joint["ball"] * flip, (joint["ball"] + kind.TOE) * flip),
        ]
    bones += getattr(kind, "extra_bones", list)()
    for i in range(len(kind.TAIL) - 1):
        bones.append((f"tail{i + 1}", f"tail{i}" if i else "hips", np.array(kind.TAIL[i], float), np.array(kind.TAIL[i + 1], float)))
    return bones


def limbs(kind):
    out = {f"tail{i}": (kind.TAIL_REACH[min(i, 2) - 1], 1.5, 0) for i in range(1, len(kind.TAIL))}
    for side, s in SIDES:
        out |= {f"{bone}_{side}": (radius, strength, s) for bone, (radius, strength) in kind.LIMBS.items()}
    return out


def only(low, high, voxel, *parts):
    f = Flesh(low, high, voxel)
    for part in parts:
        part(f)
    return Surface(f)


def jaw_share(kind, upper, lower):
    u = kind.HEAD_SIZE

    def share(p):
        h = in_head(kind, p)
        near = (h[:, 0] > 0.02 * u) & (h[:, 2] < 0.06 * u) & (p[:, 0] > kind.HEAD[0] - 0.07 * u)
        out = np.zeros(len(p))
        q = p[near]
        out[near] = smooth(-0.012 * u, 0.012 * u, upper.distance(q) - lower.distance(q)) * smooth(kind.HINGE[0] - 0.02 * u, kind.HINGE[0] + 0.08 * u, h[near, 0])
        return out

    return share


def refine(kind, skin, jawed):
    skin.relax(6)
    w, p, slot = skin.weights, skin.points, {n: i for i, n in enumerate(skin.order)}
    u = kind.HEAD_SIZE
    h = in_head(kind, p)
    left = p[:, 1] >= 0
    face = smooth(-0.02 * u, 0.05 * u, h[:, 0]) * (np.abs(h[:, 1]) < 0.2 * u) * (p[:, 0] > kind.HEAD[0] - 0.07 * u)
    w *= (1 - face)[:, None]
    w[:, slot["head"]] += face
    jaw = jawed(p) * w[:, slot["head"]]
    w[:, slot["jaw"]] += jaw
    w[:, slot["head"]] -= jaw
    skin.relax(3)
    w = skin.weights
    r = kind.EYE_RADIUS
    local = (h - kind.EYE) @ kind.GAZE
    reach = np.linalg.norm(local, axis=1)
    shell = smooth(1.85 * r, 1.26 * r, reach) * smooth(-0.2 * r, 0.3 * r, local[:, 0])
    base, tip = kind.EAR
    long = np.linalg.norm(tip - base)
    along = (h - base) @ ((tip - base) / long)
    ear = smooth(-0.19 * long, 0.43 * long, along) * smooth(1.2 * long, 0.92 * long, np.linalg.norm(h - (base * 0.55 + tip * 0.45), axis=1))
    lip = 0.8 * smooth(0.075 * u, 0.02 * u, np.linalg.norm((h - kind.LIP - (0.06 * u, 0, -0.026 * u)) * (0.8, 1, 1), axis=1))
    for side, mask in (("L", left), ("R", ~left)):
        parts = (
            (f"lid_up_{side}", shell * smooth(-0.1 * r, 0.36 * r, local[:, 2])),
            (f"lid_low_{side}", shell * smooth(-0.05 * r, -0.36 * r, local[:, 2])),
            (f"ear_{side}", ear),
            (f"lip_{side}", lip),
        )
        for name, amount in parts:
            moved = amount * mask * w[:, slot["head"]]
            w[:, slot[name]] += moved
            w[:, slot["head"]] -= moved
    (x0, x1, x2, x3), (y0, y1), (z0, z1) = kind.CAGE
    side = smooth(y0, y1, np.abs(p[:, 1])) * smooth(x0, x1, p[:, 0]) * smooth(x3, x2, p[:, 0]) * smooth(z0, z1, p[:, 2])
    for name in ("spine1", "spine2", "chest"):
        moved = 0.55 * side * w[:, slot[name]]
        w[:, slot["ribs"]] += moved
        w[:, slot[name]] -= moved
    if hasattr(kind, "hold"):
        kind.hold(skin, slot)
    skin.settle()


def nearest(skin, tree, p):
    return skin.weights[np.array([tree.find(q)[1] for q in p])]


class Hair:
    def __init__(self, skin, rng):
        self.skin, self.tree, self.rng = skin, skin.tree(), rng

    def grow(self, weights, paths, colors, widths, cling=0.0):
        n, r, _ = paths.shape
        flat = paths.reshape(-1, 3)
        ruffle = self.rng.normal(0, 0.21, (n, 1, 3)).repeat(r, 1).reshape(-1, 3)
        normal = rows(self.skin.surface.slope(flat, 5) + ruffle)
        body = nearest(self.skin, self.tree, flat).reshape(n, r, -1)
        blend = np.clip(np.linspace(0, 1, r)[None, :, None] * 1.6, 0, 1) * cling
        return ribbons(paths, normal.reshape(n, r, 3), np.sqrt(np.clip(colors, 0, 1)), widths, weights[:, None] * (1 - blend) + body * blend)

    def whiskers(self, kind, spots, shade, width, reach):
        origin, axes = kind.head_frame()
        surface = self.skin.surface
        paths, held = [], []
        for side in (1, -1):
            for root, heading, scale in spots:
                w = (np.array([root]) * (1, side, 1)) @ axes.T + origin
                for _ in range(6):
                    w = w - surface.slope(w) * surface.distance(w)[:, None]
                out = axes @ (np.array(heading) * (1, side, 1)) + self.rng.normal(0, 0.05, 3)
                long = reach * scale * self.rng.uniform(0.75, 1.25)
                s = np.linspace(0, 1, 7)[:, None]
                paths.append(w + rows(out[None]) * long * s + np.array([0, 0, -1]) * long * 0.28 * s**2 + (axes @ np.array([-1, 0, 0])) * long * 0.25 * s**2)
                held.append(nearest(self.skin, self.tree, w)[0])
        paths, held = np.array(paths), np.array(held)
        n = len(paths)
        return ribbons(paths, np.tile(np.array([0, 0, 1.0]), (n, 7, 1)), np.full((n, 7, 3), shade), width * np.linspace(1, 0.25, 7)[None].repeat(n, 0), np.repeat(held[:, None], 7, 1))


def rooted(points, faces, most=40):
    label = np.arange(len(points))
    while True:
        least = label[faces].min(1)
        spread = label.copy()
        for i in range(4):
            np.minimum.at(spread, faces[:, i], least)
        if (spread == label).all():
            break
        label = spread
    _, first, piece, count = np.unique(label, return_index=True, return_inverse=True, return_counts=True)
    return np.where((count[piece] <= most)[:, None], points[first[piece]], points)


class Dressing:
    def __init__(self, skin):
        share = lambda *names: skin.weights[:, [i for i, name in enumerate(skin.order) if name.startswith(names)]].sum(1)
        self.skin, self.parts = skin, []
        self.head = skin.tree(share("ear_") < 0.15)
        self.neck = skin.tree(share("head", "jaw", "ear_", "eye_", "lid_", "lip_", "trunk") < 0.3)

    def held(self, on, points):
        if isinstance(on, str):
            return np.repeat([[float(name == on) for name in self.skin.order]], len(points), 0)
        return nearest(self.skin, on or self.neck, points)

    def wrap(self, shape, path, on=None):
        vertices, faces, _, _ = shape.arrays()
        along = self.held(on, path)
        for _ in range(12):
            before, after = np.concatenate([along[:1], along[:-1]]), np.concatenate([along[1:], along[-1:]])
            if np.allclose(path[0], path[-1], atol=0.03):
                before[0], after[-1] = along[-2], along[1]
            along = 0.5 * along + 0.25 * (before + after)
        along = np.where(along >= np.partition(along, -4, axis=1)[:, -4:-3], along, 0)
        spot = np.array([np.linalg.norm(path - p, axis=1).argmin() for p in rooted(vertices, faces)])
        self.pin(shape, np.eye(3), np.zeros(3), held=(along / along.sum(1, keepdims=True))[spot])

    def pin(self, shape, turn, at, scale=1.0, on=None, held=None):
        vertices, faces, uvs, colors = shape.arrays()
        points = vertices @ turn.T * scale + at
        normal = np.zeros_like(points)
        a, b, c = (points[faces[:, i]] for i in range(3))
        for i in range(4):
            np.add.at(normal, faces[:, i], np.cross(b - a, c - a))
        if held is None:
            held = np.repeat(self.held(on, np.asarray(at)[None]), len(points), 0)
        self.parts.append(
            {
                "position": points,
                "normal": rows(normal),
                "uv": uvs * (1, -1) + (0, 1),
                "color": np.clip(colors, 0, 1),
                "weights": held,
                "faces": np.concatenate([faces[:, [0, 1, 2]], faces[:, [0, 2, 3]]]),
            }
        )

    def clear(self, path, gap, on):
        clear = self.skin.surface.distance(path) >= gap
        if on is None:
            near = np.array([self.neck.find(p)[1] for p in path])
            clear |= ((path - self.skin.points[near]) * self.skin.normals[near]).sum(1) >= gap
        return clear

    def collar(self, middle, tilt_back, gap, count=90, on=None):
        angles = np.linspace(0, 2 * np.pi, count)
        path = np.tile(np.array(middle, float), (count, 1))
        heading = rows(np.stack([-tilt_back * np.cos(angles), np.sin(angles), np.cos(angles)], 1))
        for _ in range(260):
            path += heading * 0.003 * ~self.clear(path, gap, on)[:, None]
        for _ in range(6):
            path[:-1] = 0.5 * path[:-1] + 0.25 * (np.roll(path[:-1], 1, 0) + np.roll(path[:-1], -1, 0))
            path[-1] = path[0]
        return path


def facing(out):
    side = rows(np.cross(out, [0.3, 0.2, 0.9])[None])[0]
    return np.stack([side, np.cross(out, side), out], 1)


def join(parts):
    out = {k: np.concatenate([p[k] for p in parts]) for k in parts[0] if k != "faces"}
    faces, start = [], 0
    for p in parts:
        faces.append(p["faces"] + start)
        start += len(p["position"])
    out["faces"] = np.concatenate(faces)
    return out


def shuffled(part, rows_each, rng):
    each = (rows_each - 1) * 2
    groups = part["faces"].reshape(-1, each, 3)
    part["faces"] = groups[rng.permutation(len(groups))].reshape(-1, 3)
    return part


def eyes(kind, order, look):
    parts = []
    origin, axes = kind.head_frame()
    turn, around = np.meshgrid(np.linspace(0, np.pi, 25), np.linspace(0, 2 * np.pi, 33), indexing="ij")
    ball = np.stack([np.cos(turn), np.sin(turn) * np.cos(around), np.sin(turn) * np.sin(around)], -1).reshape(-1, 3)
    quads = grid_faces(25, 33)
    faces = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    for side, s in SIDES:
        flip = np.array([1, s, 1])
        gaze = axes @ np.diag(flip) @ kind.GAZE @ np.diag(flip)
        bulge = 1 + 0.07 * smooth(0.72, 1.0, ball[:, 0])
        points = (ball * bulge[:, None] * kind.EYE_RADIUS) @ gaze.T + origin + axes @ (kind.EYE * flip)
        weights = np.zeros((len(points), len(order)))
        weights[:, order.index(f"eye_{side}")] = 1
        blind, dull = float(look.get("blind") == side), float(look.get("dull", 0))
        color = np.stack([np.clip(ball[:, 0], 0, 1), np.full(len(ball), blind), np.full(len(ball), dull), np.ones(len(ball))], 1)
        parts.append({"position": points, "normal": ball @ gaze.T, "uv": ball[:, 1:] * (s, 1) * 0.5 + 0.5, "color": color, "weights": weights, "faces": faces})
    return join(parts)


def hard(kind, order, look):
    parts = []
    grown = kind.grown(look) if hasattr(kind, "grown") else kind.mouthful() + kind.claws()
    for bone, vertices, quads, colors in grown:
        faces = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
        a, b, c = (vertices[faces[:, i]] for i in range(3))
        normal = np.zeros_like(vertices)
        for i in range(3):
            np.add.at(normal, faces[:, i], np.cross(b - a, c - a))
        ring = quads[0].max() - quads[0].min()
        middle = np.repeat(vertices.reshape(-1, ring, 3).mean(1), ring, 0) if len(vertices) % ring == 0 else vertices.mean(0)
        if ((vertices - middle) * normal).sum() < 0:
            normal, faces = -normal, faces[:, ::-1]
        weights = np.zeros((len(vertices), len(order)))
        weights[:, order.index(bone)] = 1
        parts.append({"position": vertices, "normal": rows(normal), "uv": np.zeros((len(vertices), 2)), "color": np.concatenate([np.sqrt(colors), np.ones((len(colors), 1))], 1), "weights": weights, "faces": faces})
    vertices, quads = kind.tongue()
    mesh = bpy.data.meshes.new("tongue")
    mesh.from_pydata(vertices.tolist(), [], quads.tolist())
    normal = np.empty(len(vertices) * 3, np.float32)
    mesh.vertices.foreach_get("normal", normal)
    weights = np.zeros((len(vertices), len(order)))
    weights[:, order.index("jaw")] = 1
    pink = np.sqrt(srgb("#a24a48")) * np.ones((len(vertices), 1))
    parts.append({"position": vertices, "normal": normal.reshape(-1, 3), "uv": np.ones((len(vertices), 2)), "color": np.concatenate([pink, np.ones((len(pink), 1))], 1), "weights": weights, "faces": np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])})
    return join(parts)


def build(kind, name, look, flow, paint, dress):
    maps, geometry = sys.argv[sys.argv.index("--") + 1 :][:2]
    quick = os.environ.get("QUICK") == "1"
    rng = np.random.default_rng(look["seed"])
    began = time.time()
    log = lambda what: print(f"BREED {name} {what} {time.time() - began:.1f}s", flush=True)
    for item in list(bpy.data.objects):
        bpy.data.objects.remove(item)
    skin = Skin(kind.sculpt(kind.VOXEL * (1.35 if quick else 1), look["lean"]), kind.TRIANGLES)
    low, high = kind.BOUNDS
    skin.rig(skeleton(kind), SPINE, only(low, high, kind.VOXEL * 2, *kind.CORE), limbs(kind), 0.035 * kind.SIZE, 0.075 * kind.SIZE)
    log(f"skinned, unheld {int((skin.weights.sum(1) < 0.01).sum())}")
    crown, chin = kind.HEAD + np.array([-0.2, 0, -0.36]) * kind.HEAD_SIZE, kind.HEAD + np.array([0.47, 0.24, 0.24]) * kind.HEAD_SIZE
    crown[1] = 0
    upper, lower = (only(crown, chin, kind.VOXEL * 1.35, part) for part in (kind.skull, kind.jaw))
    jawed = jaw_share(kind, upper, lower)
    refine(kind, skin, jawed)
    source, uvs, faces = skin.flatten()
    direction = flow(skin.points)
    direction = rows(direction - skin.normals * (direction * skin.normals).sum(1, keepdims=True))
    parcel = Parcel(skin.bones)
    parcel.add("skin", {"position": skin.points[source], "normal": skin.normals[source], "uv": uvs, "tangent": direction[source], "weights": skin.weights[source], "faces": faces})
    for part, shape in dress(skin, look, rng).items():
        parcel.add(part, shape)
    parcel.add("eyes", eyes(kind, skin.order, look))
    parcel.add("hard", hard(kind, skin.order, look))
    os.makedirs(geometry, exist_ok=True)
    parcel.write(f"{geometry}/{name}_raw.glb")
    log(f"model, texture filled {skin.filled:.2f}")
    size = kind.TEXTURE // (2 if quick else 1)
    place, normals, found = skin.atlas(size)
    p, n = place[found].astype(np.float64), normals[found].astype(np.float64)
    color, length, bare, *relief = paint(p, n, jawed(p), look)
    along = flow(p)
    along = rows(along - n * (along * n).sum(1, keepdims=True))
    s = kind.SIZE
    lie = np.clip(0.5 + 1.1 * streaks(p, along, 330.0, 0.016 * s, 21) + 0.7 * streaks(p, along, 120.0 / s, 0.03 * s, 22), 0, 1)
    if relief:
        lie = mix(lie, relief[0], bare)
    albedo, data = np.zeros((size, size, 3), np.float32), np.zeros((size, size, 3), np.float32)
    albedo[found] = color
    data[found] = np.stack([length, bare, lie], 1)
    save(f"{maps}/{name}_albedo.webp", encode(spread(albedo, found)), 92)
    save(f"{maps}/{name}_coat.webp", spread(data, found), 92)
    log(f"painted, doubled {skin.doubled} of {int(found.sum())}")


def painted(color, *layers):
    for tone, amount in layers:
        color = mix(color, tone, np.asarray(amount)[:, None])
    return color
