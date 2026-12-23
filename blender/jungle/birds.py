import json
import os
import sys

import bpy
import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from fields import mix, smooth, srgb
from shapes import build_mesh, curve, grid_faces, unit

UP = np.array([0.0, 0.0, 1.0])
BODY, NECK, HEAD, JAW, LEGS, FEET, CREST, TAIL, ARM = 0, 1, 2, 3, 4, 5, 6, 7, 17
QUILLS = 10
FIRST_QUILL = ARM + 3
SIDE = 3 + 2 * QUILLS
JOINTS = 128
FEATHER, SKIN, HORN, EYE = 1.0, 0.66, 0.33, 0.0


def frame(along, normal):
    d = unit(along)
    n = unit(np.asarray(normal, float) - d * np.dot(normal, d))
    return np.stack([d, np.cross(d, n), n], 1)


def quaternion(rotation):
    from mathutils import Matrix

    q = Matrix(rotation.tolist()).to_quaternion()
    return [q.x, q.y, q.z, q.w]


class Plumage:
    def __init__(self):
        self.parts = []
        self.count = 0

    def add(self, points, faces, colors, kind, uv, joint):
        n = len(points)
        spread = lambda value, width: np.broadcast_to(np.asarray(value, np.float32), (n, width))
        self.parts.append(
            (
                np.asarray(points, np.float32),
                np.asarray(faces, np.int32) + self.count,
                np.concatenate([spread(colors, 3), np.full((n, 1), kind, np.float32)], 1),
                spread(uv, 2),
                np.broadcast_to(np.asarray(joint, np.float32), (n,)),
            )
        )
        self.count += n

    def blade(self, base, along, normal, length, width, paint, joint, rows=7, columns=5, camber=0.12, sweep=0.0, tip=2.6, droop=0.0, lift=0.0):
        t = np.linspace(0, 1, rows)
        s = np.linspace(-1, 1, columns)
        S, T = np.meshgrid(s, t)
        half = width / 2 * (0.42 + 0.58 * smooth(0.0, 0.32, T)) * (1 - T ** tip) ** 0.55
        axes = frame(along, normal)
        x = T * length - 0.10 * width * S**2 * T
        y = S * half + sweep * length * T**2
        z = -camber * width * S**2 * (0.4 + 0.6 * T) - droop * length * T**2 + lift * length * T
        points = np.asarray(base) + np.stack([x, y, z], -1).reshape(-1, 3) @ axes.T
        self.add(points, grid_faces(rows, columns), paint(T.ravel(), S.ravel()), FEATHER, np.stack([(S.ravel() + 1) / 2, T.ravel()], 1), joint)

    def ball(self, center, radii, color, kind, joint, detail=12):
        lat = np.linspace(0.001, np.pi - 0.001, detail)
        lon = np.linspace(0, 2 * np.pi, detail * 2)
        LON, LAT = np.meshgrid(lon, lat)
        ball = np.stack([np.sin(LAT) * np.cos(LON), np.sin(LAT) * np.sin(LON), np.cos(LAT)], -1).reshape(-1, 3)
        paint = color(ball) if callable(color) else color
        self.add(ball * radii + center, grid_faces(detail, detail * 2)[:, ::-1], paint, kind, ball[:, :2] * 0.5 + 0.5, joint)

    def loft(self, path, radii, color, kind, joint, count=14, sides=14, flat=1.0, ridge=0.0):
        points = curve(path, count)
        size = np.interp(np.linspace(0, 1, count), np.linspace(0, 1, len(radii)), radii)
        tangent = np.gradient(points, axis=0)
        tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
        around = np.linspace(0, 2 * np.pi, sides + 1)
        rings, paints = [], []
        for k, (p, d, r) in enumerate(zip(points, tangent, size)):
            side = unit(np.cross(d, UP))
            top = np.cross(side, d)
            tall = np.cos(around)
            rings.append(p + np.outer(np.sin(around), side) * r * flat + np.outer(tall + ridge * np.maximum(tall, 0) ** 6, top) * r)
            t = np.full(sides + 1, k / (count - 1))
            paints.append(color(t, tall) if callable(color) else np.broadcast_to(color, (sides + 1, 3)))
        self.add(np.concatenate(rings), grid_faces(count, sides + 1), np.concatenate(paints), kind, np.stack([np.tile(around / (2 * np.pi), count), np.repeat(np.linspace(0, 1, count), sides + 1)], 1), joint)

    def mesh(self, name):
        points, faces, colors, uv, joint = (np.concatenate(c) for c in zip(*self.parts))
        mesh = build_mesh(name, points, faces, np.stack([uv[:, 0], 1 - uv[:, 1]], 1), colors)
        layer = mesh.uv_layers.new(name="Joints")
        layer.uv.foreach_set("vector", np.stack([joint / JOINTS, np.ones_like(joint)], 1).astype(np.float32)[faces.ravel()].ravel())
        return mesh


class Trunk:
    def __init__(self, table):
        keys = np.asarray(table, float)
        self.keys = keys
        order = np.arange(len(keys))
        fine = np.linspace(0, len(keys) - 1, 400)
        rows = curve(keys, 400)
        self.k = fine / order[-1]
        self.rows = rows
        self.y = rows[:, 0]

    def at(self, y):
        return [np.interp(y, self.y, self.rows[:, i]) for i in range(1, 5)]

    def point(self, y, angle, out=0.0):
        z, wide, top, low = self.at(y)
        c, s = np.cos(angle), np.sin(angle)
        tall = np.where(c > 0, top, low)
        spot = np.stack(np.broadcast_arrays(wide * s, y, z + tall * c), -1)
        normal = np.stack(np.broadcast_arrays(s * tall, np.zeros_like(tall * s), c * wide), -1)
        normal = normal / (np.linalg.norm(normal, axis=-1, keepdims=True) + 1e-9)
        return spot + normal * out, normal

    def joint(self, y, neck, head):
        a = smooth(neck - 0.055, neck + 0.045, y)
        b = smooth(head - 0.045, head + 0.02, y)
        return a + b


def lay_body(coat, trunk, look, neck, head):
    rows, columns = 60, 33
    y = np.linspace(trunk.y[0], trunk.y[-1], rows)
    angle = np.linspace(0, 2 * np.pi, columns)
    A, Y = np.meshgrid(angle, y)
    points, _ = trunk.point(Y.ravel(), A.ravel())
    around = 1 - np.abs(A.ravel() / np.pi - 1)
    colors = look["body"](Y.ravel(), around, np.full(A.size, 0.35), np.zeros(A.size))
    coat.add(points, grid_faces(rows, columns), colors, SKIN, np.stack([A.ravel() / (2 * np.pi), np.linspace(0, 1, rows).repeat(columns)], 1), trunk.joint(Y.ravel(), neck, head))


def lay_contours(coat, trunk, look, neck, head, rng):
    y = trunk.y[0] + 0.012
    row = 0
    stop = look["bare"]
    while y < stop:
        z, wide, top, low = trunk.at(y)
        scale = look["scale"] * float(mix(1.0, 0.42, smooth(neck - 0.09, head, y)))
        girth = np.pi * (wide + (top + low) / 2)
        count = max(7, int(round(girth / (scale * 0.62))))
        for i in range(count):
            angle = (i + 0.5 * (row % 2) + rng.normal(0, 0.06)) / count * 2 * np.pi
            spot = y + rng.normal(0, 0.12) * scale
            base, normal = trunk.point(np.array(spot), np.array(angle), 0.0005)
            behind, _ = trunk.point(np.array(spot - scale * 0.8), np.array(angle), 0.0015)
            around = float(1 - np.abs((angle % (2 * np.pi)) / np.pi - 1))
            paint = lambda t, s, spot=spot, around=around: look["body"](np.full(t.shape, spot), np.full(t.shape, around), t, s)
            coat.blade(base, behind - base, normal, scale * 1.5 * rng.uniform(0.92, 1.08), scale * 1.12, paint, float(trunk.joint(np.array(spot), neck, head)), rows=5, columns=3, camber=0.10, tip=3.0, lift=0.008)
        y += scale * 0.52
        row += 1


def wing_plan(shape):
    shoulder = np.array(shape["shoulder"], float)
    angles = np.radians([-14.0, 20.0, -7.0])
    joints = [shoulder]
    for angle, length in zip(angles, shape["arm"]):
        joints.append(joints[-1] + np.array([np.cos(angle), np.sin(angle), 0.03]) * length)
    return joints, angles


def quill_layout(shape):
    joints, _ = wing_plan(shape)
    _, elbow, wrist, tip = joints
    quills = []
    for i in range(QUILLS):
        t = i / (QUILLS - 1)
        base = mix(wrist, tip, t**0.9)
        angle = np.radians(mix(-80, shape["splay"], t**0.85))
        length = np.interp(t, np.linspace(0, 1, len(shape["primaries"])), shape["primaries"])
        quills.append((base, angle, length, 1 - 0.28 * t))
    for i in range(QUILLS):
        t = i / (QUILLS - 1)
        inner = max(0.0, t * 1.62 - 1)
        base = mix(mix(wrist, elbow, min(1.0, t * 1.62)), joints[0] - np.array([0.0, 0.03, 0.0]), inner) - np.array([0.012, 0.0, 0.0])
        angle = np.radians(mix(-83, -97, t))
        length = np.interp(t, np.linspace(0, 1, len(shape["secondaries"])), shape["secondaries"])
        quills.append((base, angle, length, 1.12))
    return joints, quills


def edge_at(joints, x):
    return np.interp(x, [joints[0][0], joints[2][0]], [joints[0][1], joints[2][1]])


def lead_of(shape, joints, base, primary):
    if primary:
        return 0.034 * shape["chord"]
    return max(0.03, float(edge_at(joints, base[0])) - base[1] + 0.022 * shape["chord"])


def lay_wing(coat, trunk, shape, look, mirror):
    joints, quills = quill_layout(shape)
    first = ARM + (SIDE if mirror else 0)
    part = Plumage()
    width = shape["width"]
    for q, (base, angle, length, broad) in enumerate(quills):
        primary = q < QUILLS
        rank = q % QUILLS
        along = np.array([np.cos(angle), np.sin(angle), 0.0])
        joint = first + 3 + q
        depth = -0.0016 * (rank if primary else -rank)
        paint = lambda t, s, primary=primary, rank=rank: look["quill"](primary, rank / (QUILLS - 1), t, s)
        sweep = 0.10 * (rank / (QUILLS - 1)) if primary else 0.0
        coat_paint = lambda layer: lambda t, s, primary=primary, rank=rank: look["covert"](layer, primary, rank / (QUILLS - 1), t, s)
        part.blade(base + UP * depth, along, UP, length, width * broad, paint, joint, rows=11, columns=5, camber=0.07, sweep=sweep, tip=look["tip"], droop=0.03)
        spaced = 0.62 if primary else 1.0
        lead = lead_of(shape, joints, base, primary)
        for layer, (ahead, reach, wide, above) in enumerate(((0.10, 1.0, 0.96, 0.005), (0.40, 0.70, 0.90, 0.010), (0.68, 0.56, 0.84, 0.015), (0.94, 0.46, 0.80, 0.017))):
            size = shape["covert"] * reach * spaced
            start = base - along * ahead * lead + UP * (depth + above)
            part.blade(start, along, UP, size, width * wide * broad, coat_paint(min(layer, 2)), joint, rows=5, columns=3, camber=0.08, tip=3.0, droop=0.07)
            if layer < 2:
                part.blade(start - UP * (2 * above + 0.004), along, UP, size, width * wide * broad, lambda t, s, layer=layer: look["lining"](layer, t, s), joint, rows=4, columns=3, camber=-0.06, tip=2.2)
    stations, around = 25, 13
    fine = np.linspace(0, 3, stations)
    spine = np.stack([np.interp(fine, range(4), [p[c] for p in joints]) for c in range(3)], 1)
    front = spine.copy()
    front[:, 1] = np.maximum(front[:, 1], edge_at(joints, spine[:, 0])) + shape["chord"] * 0.030 * (1 - 0.55 * fine / 3)
    back = spine[:, 1] - shape["chord"] * 0.040 * (1 - 0.6 * fine / 3)
    turn = np.linspace(0, 2 * np.pi, around)
    rings = []
    for k in range(stations):
        middle, half = (front[k, 1] + back[k]) / 2, (front[k, 1] - back[k]) / 2
        thick = shape["chord"] * 0.034 * (1 - 0.72 * fine[k] / 3) * (0.25 if k == stations - 1 else 1)
        rings.append(np.stack([np.full(around, spine[k, 0]), middle + np.cos(turn) * half, spine[k, 2] - 0.006 + np.sin(turn) * thick * (0.75 + 0.25 * np.cos(turn))], 1))
    chain = np.clip(fine - 0.5, 0, 2)
    chain = np.floor(chain) + smooth(0.25, 0.75, chain % 1.0)
    part.add(np.concatenate(rings), grid_faces(stations, around), look["arm"], SKIN, np.stack([np.tile(turn / (2 * np.pi), stations), np.repeat(fine / 3, around)], 1), first + np.repeat(chain, around))
    for points, faces, colors, uv, joint in part.parts:
        if mirror:
            points = points * np.array([-1, 1, 1], np.float32)
            faces = faces[:, ::-1]
        coat.parts.append((points, faces + coat.count, colors, uv, joint))
    coat.count += part.count


def folded(trunk, shape):
    joints, quills = quill_layout(shape)
    wrist_y, elbow_y = shape["folded"]
    poses = []
    marks = [
        trunk.point(np.array(joints[0][1]), np.radians(48.0), -0.016)[0],
        trunk.point(np.array(elbow_y), np.radians(62.0), -0.018)[0],
        trunk.point(np.array(wrist_y), np.radians(92.0), -0.016)[0],
        trunk.point(np.array(wrist_y - shape["arm"][2]), np.radians(100.0), -0.016)[0],
    ]
    for k in range(3):
        rest = frame(joints[k + 1] - joints[k], UP)
        middle = (marks[k] + marks[k + 1]) / 2
        _, normal = trunk.point(np.array(middle[1]), np.arctan2(middle[0], 1e-6 + middle[2] - trunk.at(middle[1])[0]))
        poses.append((marks[k], frame(marks[k + 1] - marks[k], normal) @ rest.T))
    widest = trunk.rows[:, 2].max()
    for q, (root, angle, length, _) in enumerate(quills):
        primary = q < QUILLS
        t = (q % QUILLS) / (QUILLS - 1)
        rest = frame([np.cos(angle), np.sin(angle), 0.0], UP)
        if primary:
            height, y, off = np.radians(mix(104.0, 112.0, t)), wrist_y - shape["arm"][2] * 0.55 * t, 0.010 - 0.0009 * t * 9
        else:
            height, y, off = np.radians(mix(106.0, 34.0, t**0.9)), mix(wrist_y - 0.01, elbow_y + 0.04, t**1.3), 0.012 + 0.0011 * t * 9
        lead = lead_of(shape, joints, root, primary)
        front, _ = trunk.point(np.array(y + lead), np.array(height), off - (0.010 if primary else mix(0.012, 0.036, t)) * shape["chord"])
        end = y - length
        z, wide, top, low = trunk.at(max(end, trunk.y[0]))
        wide = max(wide, widest * mix(0.34, 0.16, t if not primary else 0.0))
        lean = np.radians(mix(88.0, 28.0, t) if not primary else mix(84.0, 88.0, t))
        _, normal = trunk.point(np.array(mix(y, end, 0.35)), np.array(mix(height, lean, 0.35)))
        target = np.array([wide * np.sin(lean), end, z + max(top, widest * 0.35) * np.cos(lean) + off * mix(1.0, 0.3, 0.0 if primary else t)])
        way = unit(target - front)
        poses.append((front + way * lead, frame(way, normal) @ rest.T))
    return joints, quills, poses


def lay_tail(coat, shape, look):
    root = np.array(shape["tail_root"], float)
    middle = (QUILLS - 1) / 2
    for i in range(QUILLS):
        side = (i - middle) / middle
        rank = abs(side)
        along = np.array([np.sin(np.radians(5.0) * side), -np.cos(np.radians(5.0) * side), 0.0])
        length = shape["tail"] * (1 - shape["graduated"] * rank**1.5)
        paint = lambda t, s, side=side: look["tail"](abs(side), t, s * np.sign(side))
        coat.blade(root + np.array([side * 0.010, 0, -0.0035 * rank * middle]), along, UP, length, shape["tail_width"], paint, TAIL + i, rows=10, columns=5, camber=0.06, tip=look["tail_tip"], droop=0.03)
    for i in range(7):
        side = (i - 3) / 3
        along = np.array([np.sin(0.16 * side), -1.0, 0.0])
        for sign in (1, -1):
            paint = lambda t, s, sign=sign: look["rump"](sign > 0, t, s)
            coat.blade(root + np.array([side * 0.02, 0.03, sign * 0.012]), along, UP * sign, shape["tail"] * 0.32, shape["tail_width"] * 1.05, paint, BODY, rows=5, columns=3, camber=0.2, tip=2.2)


def lay_legs(coat, shape, look):
    hip = np.array(shape["hip"], float)
    ankle = np.array(shape["ankle"], float)
    sole = shape["sole"]
    for k, side in enumerate((1, -1)):
        flip = np.array([side, 1, 1])
        joint = LEGS + 0.0
        knee = mix(hip, ankle, 0.55)
        coat.loft(np.array([hip + UP * 0.02, mix(hip, knee, 0.5), knee, mix(knee, ankle, 0.25)]) * flip, np.array([0.9, 0.80, 0.50, 0.26]) * shape["thigh"], look["thigh"], SKIN, joint, 9, 10)
        for row in range(4):
            for turn in range(9):
                angle = (turn + 0.5 * (row % 2)) / 9 * 2 * np.pi
                out = np.array([np.cos(angle), np.sin(angle), 0.0])
                size = shape["thigh"] * (0.92, 0.86, 0.66, 0.44)[row]
                start = mix(hip + UP * 0.004, mix(hip, ankle, 0.52), row / 3.4) + out * size * 0.82
                fall = unit(ankle - hip) - out * 0.28 * row / 3
                coat.blade(start * flip, fall * flip, out * flip, shape["thigh"] * 1.25, shape["thigh"] * 0.85, lambda t, s: lit_edge(np.broadcast_to(look["thigh"], (len(t), 3)), look["thigh"] * 0.8, t, s, 0.6), joint, rows=4, columns=3, camber=0.18, tip=2.6)
        coat.loft(np.array([knee, mix(knee, ankle, 0.5), ankle]) * flip, np.array([1.0, 0.9, 1.0]) * shape["shank"], look["leg"], HORN, joint, 7, 8)
        for turn, reach in shape["toes"]:
            way = np.array([np.sin(turn), np.cos(turn), 0.0])
            toe = [ankle, ankle + way * reach * 0.35 + UP * (sole - ankle[2]) * 0.55, ankle + way * reach * 0.8 + UP * (sole - ankle[2] + shape["shank"] * 0.7), ankle + way * reach + UP * (sole - ankle[2] - 0.002)]
            coat.loft(np.array(toe) * flip, np.array([1.0, 0.85, 0.7, 0.15]) * shape["shank"], look["leg"], HORN, FEET, 9, 7)


def lay_eyes(coat, spot, size, look):
    for side in (-1, 1):
        at = np.array(spot) * np.array([side, 1, 1])
        aim = unit([side, 0.16, 0.06])

        def iris(ball, aim=aim):
            facing = (ball @ aim)[:, None]
            return mix(mix(look["socket"], look["iris"], smooth(0.52, 0.60, facing)), srgb("#040303"), smooth(0.80, 0.85, facing))

        coat.ball(at, np.full(3, size), iris, EYE, HEAD, 22)
        ring = np.linspace(0, 2 * np.pi, 15)
        across = unit(np.cross(aim, UP))
        tall = np.cross(across, aim)
        path = at + aim * size * 0.50 + (np.outer(np.cos(ring), across) + np.outer(np.sin(ring), tall)) * size * 0.98
        coat.loft(path, [size * 0.26, size * 0.26], look["lid"], SKIN, HEAD, 26, 7)


def shaded(color, edge, amount):
    return lambda t, s: mix(color, edge, (amount * smooth(0.55, 1.0, np.maximum(t, np.abs(s))))[:, None])


def lit_edge(base, edge, t, s, amount=0.6, start=0.72):
    rim = smooth(start, 1.0, np.maximum(t, np.abs(s) * 0.93))
    return mix(base, edge, (rim * amount)[:, None])


def parrot():
    slate, ash, pale, white = srgb("#454b52"), srgb("#646b72"), srgb("#8f959a"), srgb("#c9c8c2")
    scarlet = srgb("#a80916")

    def body(y, around, t, s):
        belly = smooth(0.45, 0.85, around)[:, None]
        crown = smooth(0.13, 0.22, y)[:, None]
        base = mix(mix(slate, ash, 0.35), mix(ash, pale, 0.45), belly)
        base = mix(base, mix(ash, pale, 0.25), crown)
        base = mix(base, white, (smooth(-0.10, -0.17, y) * 0.65)[:, None])
        mask = smooth(0.055, 0.035, np.hypot((y - 0.262) * 0.8, (around - 0.44) * 0.11))
        base = mix(base, srgb("#e9e4da"), mask[:, None])
        return lit_edge(base, mix(pale, white, 0.4), t, s, 0.55)

    def quill(primary, rank, t, s):
        base = mix(srgb("#2b2f35"), srgb("#4a5058"), smooth(0.2, -0.8, s)[:, None])
        if not primary:
            base = mix(base, slate, 0.35 + 0.4 * rank)
        return base

    look = {
        "body": body,
        "bare": 0.292,
        "scale": 0.036,
        "quill": quill,
        "covert": lambda layer, primary, rank, t, s: lit_edge(np.broadcast_to(mix(slate, ash, 0.15 + 0.25 * layer), (len(t), 3)), pale, t, s, 0.5),
        "lining": lambda layer, t, s: np.broadcast_to(ash, (len(t), 3)),
        "arm": slate,
        "tail": lambda rank, t, s: mix(scarlet, srgb("#8d0614"), (0.5 * smooth(0.3, 0.0, t) + 0.25 * smooth(0.12, 0.0, np.abs(s)))[:, None]),
        "rump": lambda top, t, s: np.broadcast_to(mix(pale, white, 0.5) if top else scarlet, (len(t), 3)),
        "tip": 5.0,
        "tail_tip": 6.0,
        "thigh": mix(ash, pale, 0.4),
        "leg": srgb("#3b3d40"),
        "socket": srgb("#d8d3c8"),
        "iris": srgb("#e4d58c"),
        "lid": srgb("#d5cfc4"),
    }
    trunk = Trunk([
        [-0.185, 0.012, 0.016, 0.012, 0.014],
        [-0.13, 0.008, 0.042, 0.036, 0.044],
        [-0.04, 0.0, 0.070, 0.062, 0.082],
        [0.05, 0.0, 0.087, 0.073, 0.092],
        [0.13, 0.008, 0.085, 0.070, 0.082],
        [0.185, 0.020, 0.069, 0.064, 0.068],
        [0.235, 0.030, 0.067, 0.064, 0.062],
        [0.275, 0.030, 0.056, 0.052, 0.052],
        [0.30, 0.024, 0.030, 0.030, 0.030],
        [0.312, 0.020, 0.006, 0.006, 0.006],
    ])
    shape = {
        "shoulder": [0.060, 0.090, 0.040], "arm": [0.115, 0.150, 0.125], "primaries": [0.215, 0.255, 0.290, 0.285, 0.245],
        "secondaries": [0.205, 0.195, 0.185, 0.165], "splay": -20.0, "width": 0.062, "covert": 0.105, "chord": 1.0, "folded": (0.072, -0.045),
        "tail_root": [0, -0.165, 0.012], "tail": 0.235, "graduated": 0.10, "tail_width": 0.052,
        "hip": [0.040, -0.030, -0.060], "ankle": [0.040, -0.020, -0.135], "sole": -0.152, "thigh": 0.028, "shank": 0.0105,
        "toes": ((-0.25, 0.062), (0.35, 0.070), (2.9, 0.050), (-2.75, 0.058)),
    }
    coat = Plumage()

    def beak(t, tall):
        return np.broadcast_to(srgb("#17171a"), (len(t), 3)) * (1 + 0.6 * smooth(0.5, 1.0, tall))[:, None]

    coat.loft([[0, 0.268, 0.050], [0, 0.306, 0.046], [0, 0.337, 0.022], [0, 0.338, -0.014], [0, 0.326, -0.032]], [0.026, 0.027, 0.0235, 0.013, 0.001], beak, HORN, HEAD, 20, 16, 0.80)
    coat.loft([[0, 0.270, 0.004], [0, 0.298, -0.006], [0, 0.316, -0.004], [0, 0.321, 0.006]], [0.020, 0.0195, 0.0135, 0.002], beak, HORN, JAW, 12, 12, 0.95)
    lay_eyes(coat, [0.0545, 0.262, 0.044], 0.0115, look)
    return "parrot", coat, trunk, shape, look, 0.170, 0.225, None


def turaco():
    leaf, deep, moss = srgb("#38731f"), srgb("#0d2a24"), srgb("#4f9a2c")
    teal, violet, crimson = srgb("#0e3f38"), srgb("#14264a"), srgb("#a00a1c")
    white = srgb("#f1f0ea")

    def body(y, around, t, s):
        front = smooth(-0.02, 0.10, y)[:, None]
        back = smooth(0.50, 0.25, around)[:, None]
        base = mix(mix(deep, srgb("#1a2a1f"), 0.4), leaf, front)
        base = mix(base, mix(teal, leaf, 0.25 + 0.75 * smooth(0.08, 0.18, y)[:, None]), back * (1 - 0.0 * front))
        base = mix(base, moss, (smooth(0.20, 0.27, y) * 0.5)[:, None])
        front_line = smooth(0.012, 0.006, np.abs(around - 0.335 - 0.9 * (y - 0.300))) * smooth(0.300, 0.306, y) * smooth(0.345, 0.335, y)
        low_line = smooth(0.030, 0.016, np.abs(around - 0.585)) * smooth(0.250, 0.262, y) * smooth(0.325, 0.312, y)
        base = mix(base, white, np.maximum(front_line, low_line)[:, None])
        return lit_edge(base, mix(base, moss, 0.6), t, s, 0.5)

    def quill(primary, rank, t, s):
        red = mix(crimson, srgb("#8e0a1f"), smooth(0.25, 0.0, t)[:, None])
        brown = srgb("#1c1012")
        if primary:
            dusk = np.maximum(smooth(0.80, 0.97, t), smooth(-0.35, -0.95, s) * (0.35 + 0.65 * rank))
            return mix(red, brown, dusk[:, None])
        inner = smooth(0.62, 0.80, np.full(len(t), rank))
        return mix(mix(red, brown, smooth(0.84, 0.98, t)[:, None]), mix(teal, violet, 0.45), inner[:, None])

    def covert(layer, primary, rank, t, s):
        base = np.broadcast_to(mix(mix(teal, violet, 0.55), mix(teal, leaf, 0.35), layer / 2), (len(t), 3))
        return lit_edge(base, mix(teal, moss, 0.45), t, s, 0.45)

    look = {
        "body": body,
        "bare": 0.348,
        "scale": 0.034,
        "quill": quill,
        "covert": covert,
        "lining": lambda layer, t, s: np.broadcast_to(srgb("#2b2126"), (len(t), 3)),
        "arm": mix(teal, leaf, 0.3),
        "tail": lambda rank, t, s: mix(mix(violet, teal, 0.35), srgb("#0c1626"), (smooth(0.4, 1.0, t) * 0.5 + 0.3 * smooth(0.10, 0.0, np.abs(s)))[:, None]),
        "rump": lambda top, t, s: np.broadcast_to(mix(teal, leaf, 0.2) if top else srgb("#16211c"), (len(t), 3)),
        "tip": 3.4,
        "tail_tip": 4.0,
        "thigh": srgb("#14241c"),
        "leg": srgb("#17181a"),
        "socket": srgb("#2a0d08"),
        "iris": srgb("#4a2412"),
        "lid": srgb("#c21f16"),
    }
    trunk = Trunk([
        [-0.200, 0.014, 0.014, 0.012, 0.014],
        [-0.145, 0.008, 0.050, 0.040, 0.046],
        [-0.050, 0.0, 0.080, 0.066, 0.080],
        [0.050, 0.0, 0.086, 0.070, 0.086],
        [0.130, 0.010, 0.072, 0.060, 0.072],
        [0.190, 0.028, 0.050, 0.046, 0.050],
        [0.240, 0.046, 0.045, 0.043, 0.044],
        [0.290, 0.058, 0.047, 0.045, 0.042],
        [0.325, 0.056, 0.036, 0.034, 0.032],
        [0.352, 0.050, 0.018, 0.018, 0.018],
        [0.362, 0.048, 0.004, 0.004, 0.004],
    ])
    shape = {
        "shoulder": [0.056, 0.085, 0.036], "arm": [0.115, 0.145, 0.105], "primaries": [0.235, 0.260, 0.275, 0.255, 0.190],
        "secondaries": [0.235, 0.230, 0.220, 0.195], "splay": -26.0, "width": 0.072, "covert": 0.115, "chord": 1.0, "folded": (0.082, -0.040),
        "tail_root": [0, -0.180, 0.014], "tail": 0.500, "graduated": 0.16, "tail_width": 0.072,
        "hip": [0.036, -0.030, -0.055], "ankle": [0.036, -0.015, -0.150], "sole": -0.166, "thigh": 0.026, "shank": 0.0095,
        "toes": ((-0.35, 0.062), (0.20, 0.070), (0.85, 0.056), (2.9, 0.044)),
    }
    coat = Plumage()

    def beak(t, tall):
        return np.broadcast_to(srgb("#161415"), (len(t), 3)) * (1 + 0.7 * smooth(0.5, 1.0, tall))[:, None]

    coat.loft([[0, 0.330, 0.068], [0, 0.362, 0.066], [0, 0.388, 0.052], [0, 0.397, 0.034]], [0.017, 0.0185, 0.0125, 0.001], beak, HORN, HEAD, 14, 14, 0.72)
    coat.loft([[0, 0.332, 0.040], [0, 0.360, 0.036], [0, 0.386, 0.032]], [0.012, 0.0115, 0.002], beak, HORN, JAW, 10, 12, 0.85)
    lay_eyes(coat, [0.0390, 0.302, 0.066], 0.0108, look)
    rng = np.random.default_rng(5)
    for row in range(10):
        for column in range(7):
            t, side = row / 9, (column - 3) / 3
            base = np.array([side * 0.024 * (1 - 0.35 * t), 0.342 - 0.088 * t, 0.076 + 0.024 * np.sin(np.pi * min(1, 0.12 + 0.80 * t)) - 0.018 * abs(side) ** 1.5])
            along = np.array([-side * 0.16, -0.62 - 0.35 * t, 1.0 - 0.15 * t])
            length = (0.034 + 0.060 * np.sin(np.pi * (0.04 + 0.60 * t)) ** 1.6) * (1 - 0.30 * abs(side)) * rng.uniform(0.95, 1.04)
            paint = lambda t, s: mix(np.broadcast_to(mix(leaf, moss, 0.5), (len(t), 3)), white, (smooth(0.86, 0.97, t) * 0.9)[:, None])
            coat.blade(base, along, np.array([side, 0.12, 0.05]) if side else np.array([1.0, 0, 0]), length, 0.030, paint, CREST, rows=5, columns=3, camber=0.06, tip=2.6)
    return "turaco", coat, trunk, shape, look, 0.175, 0.245, [0, 0.300, 0.088]


def hornbill():
    black, gloss, white = srgb("#0b0c10"), srgb("#1b2230"), srgb("#ece9df")
    silver = srgb("#7f8388")

    def body(y, around, t, s):
        pale = smooth(-0.075, -0.115, y - 0.10 * (around - 0.7)) * smooth(0.30, 0.52, around + 0.9 * smooth(-0.16, -0.21, y))
        base = mix(np.broadcast_to(mix(black, gloss, 0.45), (len(y), 3)), white, pale[:, None])
        face = smooth(0.255, 0.30, y) * smooth(0.25, 0.45, around)
        base = mix(base, silver, (face * smooth(0.45, 0.9, t) * 0.75)[:, None])
        return lit_edge(base, mix(base, gloss, 0.5), t, s, 0.4)

    def quill(primary, rank, t, s):
        base = np.broadcast_to(mix(black, gloss, 0.3), (len(t), 3))
        start = mix(0.45, 1.05, smooth(0.0, 0.62, rank)) if primary else mix(0.45, 0.36, rank) + 0.75 * smooth(0.72, 0.9, rank)
        return mix(base, white, smooth(start, start + 0.05, t)[:, None])

    look = {
        "body": body,
        "bare": 0.372,
        "scale": 0.044,
        "quill": quill,
        "covert": lambda layer, primary, rank, t, s: lit_edge(np.broadcast_to(mix(black, gloss, 0.5), (len(t), 3)), srgb("#33405a"), t, s, 0.4),
        "lining": lambda layer, t, s: np.broadcast_to(mix(black, white, 0.75 if layer else 0.2), (len(t), 3)),
        "arm": mix(black, gloss, 0.5),
        "tail": lambda rank, t, s: mix(np.broadcast_to(mix(black, gloss, 0.4), (len(t), 3)), white, (smooth(0.18, 0.30, rank) * np.maximum(smooth(0.58, 0.62, t), smooth(0.20, 0.10, t)))[:, None]),
        "rump": lambda top, t, s: np.broadcast_to(white, (len(t), 3)),
        "tip": 3.6,
        "tail_tip": 5.0,
        "thigh": white,
        "leg": srgb("#1d1c1b"),
        "socket": srgb("#1a1214"),
        "iris": srgb("#8c1f12"),
        "lid": srgb("#3a2a2c"),
    }
    trunk = Trunk([
        [-0.260, 0.014, 0.018, 0.014, 0.018],
        [-0.190, 0.008, 0.066, 0.052, 0.062],
        [-0.065, 0.0, 0.110, 0.088, 0.110],
        [0.065, 0.0, 0.116, 0.094, 0.116],
        [0.165, 0.012, 0.094, 0.080, 0.094],
        [0.235, 0.034, 0.066, 0.060, 0.066],
        [0.290, 0.054, 0.060, 0.056, 0.058],
        [0.340, 0.064, 0.058, 0.054, 0.052],
        [0.375, 0.062, 0.044, 0.042, 0.040],
        [0.395, 0.058, 0.022, 0.024, 0.024],
        [0.405, 0.056, 0.005, 0.005, 0.005],
    ])
    shape = {
        "shoulder": [0.076, 0.110, 0.050], "arm": [0.165, 0.225, 0.165], "primaries": [0.350, 0.385, 0.415, 0.390, 0.300],
        "secondaries": [0.345, 0.335, 0.320, 0.280], "splay": -24.0, "width": 0.104, "covert": 0.165, "chord": 1.4, "folded": (0.112, -0.055),
        "tail_root": [0, -0.235, 0.014], "tail": 0.480, "graduated": 0.12, "tail_width": 0.086,
        "hip": [0.050, -0.040, -0.075], "ankle": [0.050, -0.025, -0.185], "sole": -0.207, "thigh": 0.036, "shank": 0.0135,
        "toes": ((-0.35, 0.078), (0.10, 0.088), (0.55, 0.080), (3.0, 0.058)),
    }
    coat = Plumage()
    dark, horn = srgb("#2a2623"), srgb("#cdbf98")

    def beak(t, tall):
        base = mix(horn, dark, smooth(0.10, 0.34, t)[:, None])
        return base * (1 - 0.25 * smooth(0.1, -0.6, tall))[:, None]

    def casque(t, tall):
        return mix(horn, dark, smooth(0.55, 0.74, t + 0.10 * tall)[:, None])

    coat.loft([[0, 0.362, 0.074], [0, 0.440, 0.074], [0, 0.535, 0.054], [0, 0.604, 0.016]], [0.034, 0.036, 0.024, 0.002], beak, HORN, HEAD, 22, 18, 0.60)
    coat.loft([[0, 0.364, 0.044], [0, 0.440, 0.040], [0, 0.530, 0.026], [0, 0.590, 0.008]], [0.025, 0.024, 0.016, 0.002], beak, HORN, JAW, 18, 16, 0.66)
    coat.loft([[0, 0.322, 0.104], [0, 0.350, 0.114], [0, 0.430, 0.116], [0, 0.500, 0.102], [0, 0.524, 0.088]], [0.014, 0.032, 0.036, 0.022, 0.003], casque, HORN, HEAD, 22, 18, 0.52)
    lay_eyes(coat, [0.0495, 0.344, 0.078], 0.0135, look)
    for side in (-1, 1):
        for k in range(8):
            base = np.array([side * 0.030 * (1 - k / 14), 0.318 - 0.012 * k, 0.108 - 0.004 * k])
            along = np.array([side * 0.45, -1.0, 0.45 - 0.05 * k])
            coat.blade(base, along, UP, 0.070, 0.020, lambda t, s: np.broadcast_to(mix(black, gloss, 0.6), (len(t), 3)), CREST, rows=5, columns=3, camber=0.15, tip=1.8)
    return "hornbill", coat, trunk, shape, look, 0.225, 0.300, [0, 0.320, 0.100]


def plumb(point):
    return [round(float(v), 5) for v in (point[0], point[2], -point[1])]


def upright(rotation):
    x, y, z, w = quaternion(rotation)
    return [round(float(v), 5) for v in (x, z, -y, w)]


def raise_bird(kind):
    name, coat, trunk, shape, look, neck, head, crest = kind()
    rng = np.random.default_rng(11)
    lay_body(coat, trunk, look, neck, head)
    lay_contours(coat, trunk, look, neck, head, rng)
    lay_tail(coat, shape, look)
    lay_legs(coat, shape, look)
    for mirror in (False, True):
        lay_wing(coat, trunk, shape, look, mirror)
    joints, quills, poses = folded(trunk, shape)
    at = lambda y: [0, y, float(trunk.at(y)[0])]
    frame_data = {
        "neck": plumb(at(neck - 0.02)),
        "head": plumb(at(head)),
        "jaw": plumb(np.array(at(head)) + [0, 0.02, -0.012]),
        "crest": plumb(crest or at(head)),
        "hip": plumb([0, shape["hip"][1], shape["hip"][2]]),
        "ankle": plumb([0, shape["ankle"][1], shape["ankle"][2]]),
        "sole": shape["sole"],
        "tail": plumb(shape["tail_root"]),
        "wing": [{"at": plumb(at), "fold": plumb(spot), "turn": upright(turn)} for at, (spot, turn) in zip([*joints[:3], *(q[0] for q in quills)], poses)],
    }
    return coat.mesh(name), frame_data


def main():
    target = sys.argv[sys.argv.index("--") + 1]
    for item in list(bpy.data.objects):
        bpy.data.objects.remove(item)
    frames = {}
    for kind in (parrot, turaco, hornbill):
        mesh, frames[kind.__name__] = raise_bird(kind)
        bpy.context.scene.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))
        print(mesh.name, sum(len(p.vertices) - 2 for p in mesh.polygons), "tris")
    os.makedirs(target, exist_ok=True)
    with open(f"{target}/birds.json", "w") as handle:
        json.dump(frames, handle, separators=(",", ":"))
    bpy.ops.export_scene.gltf(
        filepath=f"{target}/birds_raw.glb", export_format="GLB", export_materials="NONE", export_normals=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_yup=True, export_animations=False,
    )


if __name__ == "__main__":
    main()
