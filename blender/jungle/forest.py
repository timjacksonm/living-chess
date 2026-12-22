import os
import sys

import bpy
import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import plants
from board import Noise3
from plants import GOLDEN, around
from shapes import UP, Shape, curve, grid_faces, unit

FLOOR = -44.0
CROWN = 34.0
BARK = 3.2


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Giant:
    def __init__(self, seed, radius, fins, reach, lean):
        self.rng = np.random.default_rng(seed)
        self.soft = Noise3(seed)
        self.fine = Noise3(seed + 50)
        self.radius = radius
        self.fins = np.sort(self.rng.uniform(0, 2 * np.pi, fins))
        self.weight = self.rng.uniform(0.6, 1.25, fins)
        self.reach = reach
        self.lean = lean

    def center(self, z):
        t = (np.asarray(z, float) - FLOOR) / (CROWN - FLOOR)
        bend = np.sin(t * 2.4 + self.lean) * 1.5
        return np.stack([bend * np.cos(self.lean), bend * np.sin(self.lean)], -1)

    def around(self, angle, z):
        angle, z = np.broadcast_arrays(np.asarray(angle, float), np.asarray(z, float))
        t = np.clip((z - FLOOR) / (CROWN - FLOOR), 0, 1)
        spread = np.exp(-(z - FLOOR) / self.reach)
        body = self.radius * (1 - 0.42 * t)
        ring = np.stack([np.cos(angle) * 1.4, np.sin(angle) * 1.4, z * 0.05], -1)
        out = body * (1 + 0.13 * self.soft.fractal(ring, 3))
        for phase, weight in zip(self.fins, self.weight):
            wander = phase + 0.35 * np.sin(z * 0.06 + phase * 3)
            near = np.abs((angle - wander + np.pi) % (2 * np.pi) - np.pi)
            width = 0.3 - 0.17 * spread
            out = out + body * weight * np.exp(-((near / width) ** 2)) * (0.14 * (1 - 0.6 * t) + 2.6 * spread)
        fine = np.stack([np.cos(angle) * 6, np.sin(angle) * 6, z * 0.3], -1)
        return out + 0.09 * self.fine.fractal(fine, 3)

    def on(self, angle, z, lift=0.0):
        r = self.around(angle, z) + lift
        middle = self.center(z)
        return np.stack([middle[..., 0] + r * np.cos(angle), middle[..., 1] + r * np.sin(angle), np.broadcast_to(z, np.shape(r))], -1)

    def trunk(self, shape):
        rows, columns = 104, 85
        z = FLOOR + (CROWN - FLOOR) * np.linspace(0, 1, rows) ** 1.25
        a = np.linspace(0, 2 * np.pi, columns)
        A, Z = np.meshgrid(a, z)
        p = self.on(A, Z)
        p[:, -1] = p[:, 0]
        wide = (np.roll(self.around(A, Z), 4, 1) + np.roll(self.around(A, Z), -4, 1)) / 2
        hollow = np.clip((wide - self.around(A, Z)) / self.radius, 0, 0.5)
        shade = 1 - 1.3 * hollow
        wraps = round(2 * np.pi * self.radius / BARK)
        uv = np.stack([A / (2 * np.pi) * wraps, Z / BARK], -1)
        colors = np.stack([np.zeros_like(A), np.full_like(A, 0.35), shade, np.zeros_like(A)], -1)
        shape.add(p.reshape(-1, 3), uv.reshape(-1, 2), colors.reshape(-1, 4), grid_faces(rows, columns))

    def strangler(self, shape, start, turns, low, high, thick):
        count = 60
        t = np.linspace(0, 1, count)
        z = low + (high - low) * t
        angle = start + turns * 2 * np.pi * t + 0.5 * np.sin(t * 9 + start) + 0.2 * np.sin(t * 23)
        size = thick * (1.25 - 0.7 * t)
        path = self.on(angle, z, size * 0.35)
        phase = self.rng.uniform(0, 6)

        def flute(turned, travelled):
            return 1 + 0.12 * np.sin(turned * 3 + travelled * 0.4 + phase)

        shape.tube(path, size, "bark", 7, tint=0.75, shade=(0.85, 1.05), metric=1.6, flute=flute)

    def bough(self, shape, angle, z, length, rise):
        out = np.array([np.cos(angle), np.sin(angle), 0.0])
        side = np.array([-np.sin(angle), np.cos(angle), 0.0])
        root = np.append(self.center(z), z) + out * self.around(angle, z) * 0.6
        sway = self.rng.uniform(-0.25, 0.25)
        points = [
            root,
            root + out * length * 0.3 + UP * length * rise * 0.35,
            root + out * length * 0.65 + side * length * sway + UP * length * rise * 0.8,
            root + out * length + side * length * sway * 1.8 + UP * length * rise,
        ]
        path = curve(points, 26)
        shape.tube(path, self.radius * 0.34 * (1 - 0.82 * np.linspace(0, 1, 26) ** 0.8), "bark", 11, tint=0.4, shade=(0.8, 1), metric=2.4)
        for k in (12, 17, 21):
            fork = unit(out * 0.7 + side * self.rng.choice([-1, 1]) * 0.8 + UP * self.rng.uniform(0.1, 0.8))
            start = path[k]
            shape.tube(curve([start, start + fork * length * 0.2, start + fork * length * 0.36 + UP * 0.8], 10), np.linspace(0.24, 0.05, 10) * self.radius / 3, "bark", 7, tint=0.4, metric=2.0)


def giant(seed, radius, fins, reach, lean, vines):
    tree = Giant(seed, radius, fins, reach, lean)
    shape = Shape()
    tree.trunk(shape)
    rng = tree.rng
    for _ in range(vines):
        low = FLOOR + rng.uniform(0, 6)
        tree.strangler(shape, rng.uniform(0, 6.28), rng.uniform(-0.55, 0.55), low, rng.uniform(-8, CROWN - 4), rng.uniform(0.16, 0.5))
    for i in range(9):
        tree.bough(shape, i * GOLDEN + rng.uniform(-0.3, 0.3), CROWN - 13 + i * 1.5, rng.uniform(11, 19), rng.uniform(0.15, 0.55))
    return shape


def cloud(seed, leaves, wide, flat, cell, long, rows=5):
    rng = np.random.default_rng(seed)
    shape = Shape()
    hubs = rng.normal(0, 1, (11, 3)) * [wide * 0.42, wide * 0.42, flat * 0.4]
    for hub in hubs:
        shape.tube(curve([[0, 0, -flat * 0.6], hub * 0.5, hub], 8), np.linspace(0.13, 0.03, 8), "bark", 5, tint=0.3, shade=(0.5, 0.7))
    for i in range(leaves):
        hub = hubs[i % len(hubs)]
        aim = unit(rng.normal(0, 1, 3) * [1, 1, 0.55] + [0, 0, 0.12])
        base = hub + aim * rng.uniform(0.15, 1.0) * wide * 0.17
        size = long * rng.uniform(0.7, 1.25)
        depth = np.clip(0.5 + (base[2]) / flat, 0, 1)
        shape.leaf(
            base, aim, size, size * 0.42, cell, "drip", droop=rng.uniform(0.3, 1.2), fold=0.22, rows=rows, columns=2,
            sway=(0.35, 0.8), tint=rng.random(), shade=(0.45 + 0.4 * depth, 0.65 + 0.4 * depth), phase=rng.random(),
        )
    return shape


def sapling(seed, height):
    rng = np.random.default_rng(seed)
    shape = Shape()
    trunk = curve([[0, 0, -height], [rng.normal(0, 0.9), rng.normal(0, 0.9), -height * 0.5], [0, 0, 0], [0.4, 0.2, 3.2]], 22)
    shape.tube(trunk, np.linspace(0.8, 0.09, 22), "bark", 8, tint=0.4, shade=(0.4, 0.9), repeat=4.0)
    tips = [(trunk[-1], 1.5)]
    for i in range(9):
        out = around(i * GOLDEN + rng.uniform(-0.3, 0.3), rng.uniform(0.15, 0.8))
        start = trunk[int(rng.integers(12, 20))]
        tip = start + out * rng.uniform(3.2, 7.0)
        shape.tube(curve([start, start + out * 2 + UP * 0.4, tip], 8), np.linspace(0.2, 0.04, 8), "bark", 5, tint=0.4, repeat=3.0)
        tips.append((tip, 1.0))
    for i, (tip, many) in enumerate(tips):
        for _ in range(int(58 * many)):
            aim = unit(rng.normal(0, 1, 3) * [1, 1, 0.45] + [0, 0, 0.15])
            base = tip + aim * rng.uniform(0.1, 1) * [2.7, 2.7, 1.2]
            size = rng.uniform(0.85, 1.4)
            depth = np.clip(0.5 + (base[2] - tip[2]) / 2.4, 0, 1)
            shape.leaf(
                base, aim, size, size * 0.46, "glossy" if i % 2 else "young", "drip", droop=rng.uniform(0.3, 1.2), fold=0.22, rows=5, columns=2,
                sway=(0.35, 0.8), tint=rng.random(), shade=(0.4 + 0.4 * depth, 0.6 + 0.45 * depth), phase=rng.random(),
            )
    return shape


def treefern(seed, height):
    rng = np.random.default_rng(seed)
    shape = Shape()
    path = curve([[0, 0, -height], [0.3, 0.1, -height * 0.5], [0, 0, 0]], 16)
    shape.tube(path, np.linspace(0.34, 0.2, 16), "bark", 9, tint=0.2, shade=(0.4, 0.8), repeat=1.5)
    for i in range(17):
        angle = i * GOLDEN
        rise = rng.uniform(0.35, 0.9)
        out = around(angle, rise)
        flat = around(angle)
        long = rng.uniform(3.1, 4.3)
        stem = curve([[0, 0, 0], out * long * 0.4, flat * long * 0.72 + UP * long * rise * 0.38, flat * long + UP * long * (rise * 0.2 - 0.16)], 24)
        phase = rng.random()
        shape.tube(stem, np.linspace(0.05, 0.012, 24), "bark", 4, sway=(0, 1), tint=0.4, phase=phase)
        for j in range(3, 24):
            along = unit(stem[min(j + 1, 23)] - stem[j - 1])
            side = unit(np.cross(along, UP))
            size = 0.95 * np.sin(np.pi * (j / 25) ** 0.8) ** 0.8 + 0.1
            for way in (-1, 1):
                shape.leaf(
                    stem[j], unit(side * way + along * 0.45), size, 0.25, "pinna", "lance", droop=0.55, fold=0.15, rows=2, columns=2,
                    sway=((j / 24) ** 1.5, (j / 24) ** 1.5 + 0.2), tint=rng.uniform(0.3, 0.8), shade=(0.6, 1), phase=phase,
                )
    return shape


def curtain(seed, length, strands):
    rng = np.random.default_rng(seed)
    shape = Shape()
    for _ in range(strands):
        x, y = rng.normal(0, 1.3), rng.normal(0, 0.7)
        long = length * rng.uniform(0.45, 1.05)
        count = 30
        drop = np.linspace(0, long, count)
        drift = np.cumsum(rng.normal(0, 0.05, (count, 2)), 0)
        path = np.stack([x + drift[:, 0], y + drift[:, 1], -drop], 1)
        phase = rng.random()
        thick = rng.uniform(0.03, 0.085)
        shape.tube(path, np.linspace(thick, thick * 0.4, count), "bark", 5, sway=(0, 1.6), tint=0.5, phase=phase, repeat=1.5)
        if rng.random() < 0.7:
            for i in range(int(long * 2.6)):
                j = int(rng.integers(1, count))
                sway = (j / count) ** 1.5 * 1.6
                size = rng.uniform(0.3, 0.6)
                shape.leaf(path[j], around(i * GOLDEN, -0.4), size, size * 0.8, "ivy", "heart", droop=1.1, fold=0.2, rows=4, columns=2, sway=(sway, sway + 0.2), tint=rng.random(), shade=(0.6, 1), phase=phase)
    return shape


def banana(seed, height):
    rng = np.random.default_rng(seed)
    shape = Shape()
    for k, (x, y, tall) in enumerate(((0, 0, 1.0), (1.5, 0.8, 0.72), (-1.1, 1.4, 0.5))):
        foot = np.array([x, y, 0.0])
        top = foot + np.array([rng.normal(0, 0.4), rng.normal(0, 0.4), height * tall])
        stem = curve([foot, (foot + top) / 2 + [0.1, 0, 0], top], 10)
        shape.tube(stem, np.linspace(0.42, 0.2, 10) * (0.6 + 0.4 * tall), "blade", 8, tint=0.55, shade=(0.35, 0.85), repeat=1.0)
        for i in range(10 if k == 0 else 7):
            angle = i * GOLDEN + k * 2.0
            rise = 1.25 - 0.13 * i + rng.uniform(-0.1, 0.1)
            out = around(angle, rise)
            long = rng.uniform(4.6, 6.4) * (0.55 + 0.45 * tall)
            stalk = top + out * long * 0.2
            shape.tube(curve([top - [0, 0, 0.5], top + out * long * 0.08, stalk], 5), np.linspace(0.14, 0.08, 5), "blade", 5, sway=(0, 0.2), tint=0.6)
            shape.leaf(
                stalk, unit(out), long, long * rng.uniform(0.23, 0.3), "young" if i % 3 else "glossy", "lance",
                droop=rng.uniform(1.1, 1.9), fold=-0.3, wave=0.1, rows=14, columns=4, sway=(0.2, 1.0),
                tint=rng.uniform(0.35, 1), shade=(0.6, 1.0), phase=rng.random(), lobes=(int(rng.integers(5, 9)), rng.uniform(0.12, 0.34)),
            )
    return shape


def taro(seed):
    rng = np.random.default_rng(seed)
    shape = Shape()
    for i in range(15):
        angle = i * GOLDEN
        tall = rng.uniform(1.6, 4.4)
        reach = 0.5 + 2.6 * (i / 15) ** 0.7
        tip = around(angle) * reach + UP * tall * (1.1 - 0.4 * i / 15)
        shape.tube(curve([around(angle) * 0.25, around(angle) * reach * 0.45 + UP * tall * 0.65, tip], 9), np.linspace(0.12, 0.05, 9), "blade", 5, sway=(0, 0.4), tint=0.6, shade=(0.35, 0.9))
        wide = rng.uniform(1.5, 2.5)
        shape.leaf(
            tip - around(angle) * wide * 0.3, around(angle, rng.uniform(-0.75, -0.15)), wide * 1.35, wide, "taro", "heart",
            droop=rng.uniform(0.4, 0.9), fold=0.12, wave=0.07, rows=8, columns=4, sway=(0.4, 0.9), tint=rng.random(), shade=(0.7, 1.0), phase=rng.random(),
        )
    return shape


def palm(seed, height, fronds, long, cell="blade"):
    rng = np.random.default_rng(seed)
    shape = Shape()
    path = curve([[0, 0, -height], [rng.normal(0, 0.8), rng.normal(0, 0.8), -height * 0.5], [0, 0, 0]], 18)
    shape.tube(path, np.linspace(0.42, 0.26, 18), "bark", 9, tint=0.4, shade=(0.35, 0.85), repeat=2.0)
    for i in range(fronds):
        angle = i * GOLDEN
        rise = 1.15 - 1.35 * i / fronds + rng.uniform(-0.1, 0.1)
        out, flat = around(angle, rise), around(angle)
        reach = long * rng.uniform(0.85, 1.12)
        stem = curve([[0, 0, 0], out * reach * 0.4, out * reach * 0.62 + flat * reach * 0.16, flat * reach * 0.94 + UP * reach * (np.sin(rise) * 0.55 - 0.34)], 22)
        phase = rng.random()
        shape.tube(stem, np.linspace(0.075, 0.015, 22), "blade", 4, sway=(0, 1), tint=0.55, phase=phase)
        for j in range(3, 22):
            along = unit(stem[min(j + 1, 21)] - stem[j - 1])
            side = unit(np.cross(along, UP))
            size = reach * (0.27 * np.sin(np.pi * (j / 23) ** 0.7) ** 0.7 + 0.03)
            for way in (-1, 1):
                sway = (j / 22) ** 1.5
                shape.leaf(
                    stem[j], unit(side * way + along * 0.55 + UP * 0.18), size, size * 0.11 + 0.05, cell, "lance", droop=rng.uniform(0.6, 1.1), fold=0.3,
                    rows=2, columns=2, sway=(sway, sway + 0.3), tint=rng.uniform(0.3, 0.9), shade=(0.65, 1), phase=phase,
                )
    return shape


def thicket(seed, leaves, wide, tall):
    rng = np.random.default_rng(seed)
    shape = Shape()
    tips = [around(i * GOLDEN) * wide * np.sqrt((i + 0.5) / 13) * 0.8 + UP * tall * rng.uniform(0.35, 1.0) * (1 - 0.3 * i / 13) for i in range(13)]
    for tip in tips:
        shape.tube(curve([tip * [0.2, 0.2, 0], tip * [0.6, 0.6, 0.5], tip], 7), np.linspace(0.16, 0.05, 7), "bark", 5, tint=0.3, shade=(0.3, 0.7))
    for i in range(leaves):
        tip = tips[i % len(tips)]
        aim = unit(rng.normal(0, 1, 3) * [1, 1, 0.5] + [0, 0, 0.2])
        base = tip + aim * rng.uniform(0.1, 1) * [wide * 0.3, wide * 0.3, tall * 0.2]
        size = rng.uniform(0.9, 1.7)
        depth = np.clip(base[2] / tall, 0, 1)
        shape.leaf(
            base, aim, size, size * 0.44, ("glossy", "young", "glossy", "taro")[i % 4], "drip", droop=rng.uniform(0.4, 1.2), fold=0.2, rows=5, columns=2,
            sway=(0.35, 0.8), tint=rng.random(), shade=(0.35 + 0.5 * depth, 0.55 + 0.5 * depth), phase=rng.random(),
        )
    return shape


PIECES = {
    "giant_a": lambda: giant(3, 3.4, 7, 7.5, 0.4, 7),
    "giant_b": lambda: giant(11, 2.5, 5, 6.0, 2.2, 5),
    "giant_c": lambda: giant(29, 4.3, 9, 9.0, 4.1, 10),
    "cloud_a": lambda: cloud(5, 230, 7.5, 2.8, "glossy", 1.05),
    "cloud_b": lambda: cloud(8, 210, 6.5, 3.4, "young", 0.9),
    "sapling_a": lambda: sapling(4, 26),
    "sapling_b": lambda: sapling(9, 22),
    "treefern": lambda: treefern(2, 7),
    "banana": lambda: banana(12, 4.6),
    "taro": lambda: taro(21),
    "palm_a": lambda: palm(15, 13, 19, 5.6),
    "palm_b": lambda: palm(31, 5, 15, 4.4, "pinna"),
    "thicket": lambda: thicket(17, 260, 5.0, 4.2),
    "curtain": lambda: curtain(6, 13, 9),
}


def main():
    target = sys.argv[sys.argv.index("--") + 1]
    for item in list(bpy.data.objects):
        bpy.data.objects.remove(item)
    for name, build in PIECES.items():
        mesh = build().mesh(name)
        bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, mesh))
        print("built", name, len(mesh.polygons), [round(v, 1) for v in bpy.data.objects[name].dimensions])
    os.makedirs(target, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(target, "forest_raw.glb"), export_format="GLB", export_materials="NONE", export_normals=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_yup=True, export_animations=False,
    )


if __name__ == "__main__":
    main()
