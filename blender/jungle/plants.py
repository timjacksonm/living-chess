import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from shapes import UP, Shape, curve, turn, unit

GOLDEN = np.pi * (3 - np.sqrt(5))


def around(angle, rise=0.0):
    return np.array([np.cos(angle) * np.cos(rise), np.sin(angle) * np.cos(rise), np.sin(rise)])


def star_moss(rng, height=0.05, spread=0.028):
    shape = Shape()
    leaves = 15
    lean = np.array([rng.normal(0, 0.12), rng.normal(0, 0.12), 1.0])
    tip = unit(lean) * height
    shape.tube([np.zeros(3), tip * 0.5, tip], [0.0022, 0.0018, 0.0012], "pinna", 3, tint=0.2, shade=(0.3, 0.6))
    for i in range(leaves):
        k = i / (leaves - 1)
        rise = 0.05 + 1.15 * k
        length = spread * (1.0 - 0.45 * k) * rng.uniform(0.85, 1.15)
        shape.leaf(
            tip * (0.45 + 0.5 * k), around(i * GOLDEN, rise), length, 0.0062, "pinna", "lance",
            droop=0.8 * (1 - k), rows=3, columns=2, fold=0.6, sway=(0.4 * k, 0.8),
            tint=0.35 + 0.5 * k, shade=(0.45 + 0.35 * k, 0.75 + 0.35 * k),
        )
    return shape


def feather_moss(rng, length=0.09):
    shape = Shape()
    bend = rng.uniform(-0.25, 0.25)
    path = curve([[0, 0, 0.004], [bend * 0.02, length * 0.5, 0.018], [bend * 0.08, length, 0.006]], 9)
    shape.tube(path, np.linspace(0.0016, 0.0007, 9), "pinna", 3, tint=0.3, shade=(0.5, 0.8))
    for i in range(1, 9):
        k = i / 8
        for side in (-1, 1):
            direction = np.array([side, 0.75 + rng.uniform(-0.1, 0.1), 0.25])
            reach = length * 0.34 * np.sin(np.pi * (0.18 + 0.8 * (1 - k)) ** 0.8)
            shape.leaf(
                path[i], direction, max(reach, 0.006), 0.0085, "pinna", "pinna", droop=0.5,
                rows=3, columns=2, fold=0.4, lobes=(5, 0.5), sway=(0, 0.3),
                tint=0.45 + 0.4 * k, shade=(0.6, 1.0),
            )
    return shape


def grass(rng, blades=11, height=0.3, dry=0.0):
    shape = Shape()
    for i in range(blades):
        angle = rng.uniform(0, 2 * np.pi)
        rise = rng.uniform(0.95, 1.45)
        length = height * rng.uniform(0.55, 1.1)
        base = around(rng.uniform(0, 6.28)) * rng.uniform(0, 0.04)
        shape.leaf(
            base, around(angle, rise), length, 0.011 * rng.uniform(0.8, 1.3), "blade", "blade",
            facing=around(angle + np.pi, 0.4), droop=rng.uniform(0.6, 1.6), rows=6, columns=2, fold=0.5,
            sway=(0, 1), tint=rng.uniform(0.3, 0.8), shade=(0.35, 1.0), phase=rng.random(),
        )
    return shape


def fern(rng, fronds=9, length=0.7, cell="pinna", curl=1.0, pinnae=15):
    shape = Shape()
    for i in range(fronds):
        angle = i * GOLDEN + rng.uniform(-0.2, 0.2)
        k = i / max(1, fronds - 1)
        rise = 0.75 + 0.55 * k
        reach = length * rng.uniform(0.8, 1.1) * (1 - 0.25 * k)
        out = around(angle)
        points = [
            np.zeros(3),
            out * reach * 0.33 * np.cos(rise) + UP * reach * 0.36 * np.sin(rise),
            out * reach * 0.72 * np.cos(rise * 0.75) + UP * reach * 0.46 * np.sin(rise),
            out * reach * 0.98 + UP * reach * (0.30 - 0.22 * curl) * np.sin(rise),
        ]
        path = curve(points, pinnae + 3)
        phase = rng.random()
        shape.tube(path, np.linspace(0.006, 0.0015, len(path)) * length / 0.7, "blade", 4, sway=(0, 0.8), tint=0.25, shade=(0.35, 0.9), phase=phase)
        tangent = np.gradient(path, axis=0)
        for j in range(2, len(path)):
            t = j / (len(path) - 1)
            along = unit(tangent[j])
            side = unit(np.cross(along, UP))
            up = np.cross(side, along)
            size = reach * 0.30 * np.sin(np.pi * np.clip(0.12 + 0.86 * t, 0, 1) ** 0.8) + 0.012
            for sign in (-1, 1):
                direction = side * sign + along * 0.42 - up * 0.12 * curl
                shape.leaf(
                    path[j], direction, size * rng.uniform(0.92, 1.06), reach * 0.052, cell, "pinna",
                    facing=up, droop=0.45 * curl, rows=4, columns=2, fold=0.18, lobes=(6, 0.38),
                    sway=(0.8 * t**1.5, 0.8 * t**1.5 + 0.35), tint=0.35 + 0.45 * k + rng.uniform(-0.06, 0.06),
                    shade=(0.5 + 0.3 * t, 0.8 + 0.2 * t), phase=phase,
                )
    return shape


def broadleaf(rng, cell="glossy", outline="drip", leaves=7, length=0.42, width=0.23, stem=0.25, droop=0.9):
    shape = Shape()
    for i in range(leaves):
        k = i / max(1, leaves - 1)
        angle = i * GOLDEN + rng.uniform(-0.25, 0.25)
        rise = 0.55 + 0.7 * k
        size = rng.uniform(0.8, 1.12) * (1 - 0.35 * k)
        out = around(angle)
        reach = stem * size * rng.uniform(0.8, 1.2)
        tip = out * reach * np.cos(rise) + UP * reach * (0.4 + np.sin(rise))
        phase = rng.random()
        shape.tube(
            curve([np.zeros(3), tip * 0.5 + UP * reach * 0.12, tip], 5), [0.009, 0.007, 0.006, 0.005, 0.0045],
            "blade", 5, sway=(0, 0.35), tint=0.3, shade=(0.3, 0.8), phase=phase,
        )
        shape.leaf(
            tip, out * np.cos(rise * 0.5) + UP * np.sin(rise * 0.5), length * size, width * size, cell,
            outline, droop=droop * rng.uniform(0.8, 1.25), fold=0.22, wave=0.1, rows=10, columns=6,
            sway=(0.35, 1.0), tint=0.35 + 0.4 * k + rng.uniform(-0.08, 0.08), shade=(0.6, 1.0), phase=phase,
        )
    return shape


def petals(shape, rng, center, face, up, size, sway, phase):
    for p in range(5):
        spin = turn(face, 2 * np.pi * p / 5)
        wide = p in (1, 4)
        shape.leaf(
            center, spin @ up + face * 0.18, size * (1.05 if wide else 1.0), size * (0.95 if wide else 0.55),
            "orchid", "round" if wide else "lance", facing=face, droop=0.5, fold=0.1, rows=5, columns=4,
            sway=sway, tint=0.5 + rng.uniform(-0.15, 0.15), shade=(0.85, 1.05), phase=phase,
        )
    shape.leaf(
        center + face * 0.004, -up * 0.7 + face * 0.75, size * 0.75, size * 0.5, "lip", "spoon", facing=face,
        droop=1.0, fold=0.6, rows=5, columns=4, sway=sway, tint=0.5, shade=(0.9, 1.05), phase=phase,
    )


def blossom(rng, blooms=2, size=0.042):
    shape = Shape()
    first = rng.uniform(0, 2 * np.pi)
    for b in range(blooms):
        aside = around(first + 2 * np.pi * b / blooms)
        face = unit(UP + aside * 0.45)
        up = unit(aside - face * np.dot(aside, face))
        petals(shape, rng, aside * size * 0.6 + UP * 0.018, face, up, size * rng.uniform(0.8, 1.05), (0, 0), 0.0)
    return shape


def orchid(rng):
    shape = Shape()
    height = 0.42
    for i in range(5):
        angle = i * GOLDEN
        shape.leaf(
            np.zeros(3), around(angle, 0.65), 0.2 * rng.uniform(0.8, 1.15), 0.055, "blade", "lance",
            droop=1.1, fold=0.45, rows=7, columns=4, sway=(0, 0.5), tint=0.25, shade=(0.4, 1), phase=rng.random(),
        )
    lean = around(rng.uniform(0, 6.28))
    path = curve([np.zeros(3), UP * height * 0.6 + lean * 0.05, UP * height * 0.95 + lean * 0.2, UP * height * 0.82 + lean * 0.38], 14)
    phase = rng.random()
    shape.tube(path, np.linspace(0.005, 0.002, 14), "blade", 5, sway=(0, 1.0), tint=0.3, shade=(0.5, 1), phase=phase)
    for b in range(6):
        j = 13 - b
        side = 1 if b % 2 else -1
        face = unit(lean * 0.7 + np.cross(lean, UP) * side * 0.8 + UP * 0.25)
        center = path[j] + face * 0.022 - UP * 0.006
        size = 0.042 * (0.65 + 0.35 * min(1, b / 2.5))
        weight = (j / 13) ** 1.5
        frame_up = unit(UP - face * np.dot(UP, face))
        petals(shape, rng, center, face, frame_up, size, (weight, weight + 0.1), phase)
    return shape


def marigold(rng, blooms=3, height=0.24):
    shape = Shape()
    for b in range(blooms):
        phase = rng.random()
        lean = around(b * 2.1 + rng.uniform(-0.4, 0.4))
        tall = height * rng.uniform(0.75, 1.15)
        head = UP * tall + lean * tall * 0.38
        path = curve([np.zeros(3), head * 0.55 + UP * 0.02, head], 6)
        shape.tube(path, np.linspace(0.0045, 0.0032, 6), "blade", 5, sway=(0, 0.8), tint=0.25, shade=(0.35, 0.9), phase=phase)
        for i in range(6):
            at = path[1 + i % 4]
            for side in (-1, 1):
                shape.leaf(
                    at, around(i * 2.4 + side * 0.5, 0.35), 0.06, 0.016, "pinna", "lance", droop=0.6, rows=3, columns=2,
                    lobes=(5, 0.45), sway=(0.2, 0.6), tint=0.4, shade=(0.5, 0.95), phase=phase,
                )
        axis = unit(lean * 0.4 + UP)
        frame = np.stack([unit(np.cross(axis, [0.2, 0.9, 0.1])), np.zeros(3), axis], 1)
        frame[:, 1] = np.cross(axis, frame[:, 0])
        rings = [(14, 0.062, 0.05), (13, 0.052, 0.42), (11, 0.042, 0.78), (8, 0.032, 1.1), (5, 0.022, 1.35)]
        for ring, (count, reach, rise) in enumerate(rings):
            for p in range(count):
                angle = 2 * np.pi * (p + 0.5 * (ring % 2)) / count + rng.uniform(-0.08, 0.08)
                shape.leaf(
                    head + axis * 0.004 * ring, frame @ around(angle, rise), reach * rng.uniform(0.9, 1.1), reach * 0.55, "marigold",
                    "spoon", facing=axis, droop=0.5, fold=-0.15, wave=0.25, rows=3, columns=3,
                    sway=(0.8, 0.85), tint=0.5 + rng.uniform(-0.12, 0.12), shade=(0.45 + 0.08 * ring, 1.05), phase=phase,
                )
    return shape


def bracket(rng, tiers=4, radius=0.12):
    shape = Shape()
    for i in range(tiers):
        size = radius * rng.uniform(0.35, 1.25)
        cx, cz = rng.uniform(-0.13, 0.13), i * radius * rng.uniform(0.3, 0.7)
        angles = np.linspace(-1.45, 1.45, 15)
        rows = []
        profile = [(0.0, 0.05), (0.5, 0.16), (0.85, 0.12), (1.0, 0.02), (0.96, -0.05), (0.5, -0.07), (0.0, -0.16)]
        for depth, lift in profile:
            wobble = 1 + 0.05 * np.sin(angles * 5 + i)
            rows.append(np.stack([cx + np.sin(angles) * depth * size * wobble, np.cos(angles) * depth * size * wobble - 0.035, np.full(15, cz + lift * size)], 1))
        v = np.concatenate(rows)
        t = np.repeat([0.02, 0.5, 0.85, 0.97, 0.9, 0.6, 0.3], 15)
        from leaves import COLUMNS, cell_uv

        column, row = cell_uv("fungus")
        uv = np.stack([(column + np.tile(np.linspace(0.03, 0.97, 15), 7)) / COLUMNS, 1 - (row + 1 - np.clip(t, 0.03, 0.97)) / COLUMNS], 1)
        dark = np.repeat([0.75, 1, 1, 1, 0.6, 0.4, 0.3], 15)
        colors = np.stack([np.zeros(105), np.full(105, 0.5), dark, np.zeros(105)], 1)
        a = (np.arange(6)[:, None] * 15 + np.arange(14)[None, :]).ravel()
        shape.add(v, uv, colors, np.stack([a, a + 15, a + 16, a + 1], 1))
    return shape


def mushrooms(rng, count=6, height=0.13, glow=0.5):
    shape = Shape()
    for i in range(count):
        place = around(rng.uniform(0, 6.28)) * rng.uniform(0.01, 0.085)
        tall = height * rng.uniform(0.45, 1.1)
        lean = around(rng.uniform(0, 6.28)) * tall * 0.2
        top = place + lean + UP * tall
        shape.tube(curve([place, place + UP * tall * 0.5, top], 5), [0.0085, 0.006, 0.0052, 0.005, 0.0055], "feather", 7, tint=0.5, shade=(0.4, 0.9))
        cap = tall * rng.uniform(0.28, 0.36)
        profile = np.array([[0.0, 0.62], [0.35, 0.56], [0.7, 0.36], [0.95, 0.06], [1.0, -0.06], [0.88, -0.02], [0.1, 0.08]]) * cap
        shape.tube(
            [top + UP * p[1] + UP * 1e-4 * j for j, p in enumerate(profile)], profile[:, 0] + 1e-4, "fungus", 17, tint=glow, shade=(0.6, 1.15) if glow > 0.9 else (1.05, 0.55),
        )
    return shape


def bramble(rng, stems=5, reach=0.75):
    shape = Shape()
    for i in range(stems):
        angle = i * GOLDEN + rng.uniform(-0.3, 0.3)
        out = around(angle)
        side = np.cross(out, UP)
        size = reach * rng.uniform(0.45, 1.25)
        arch = rng.uniform(0.7, 2.3)
        points = [np.zeros(3)]
        for k in range(1, 6):
            t = k / 5
            points.append(out * size * t + side * rng.normal(0, 0.07) * size + UP * size * (arch * t * (1 - t) + 0.06 + rng.normal(0, 0.035)))
        path = curve(points, 26)
        radii = np.linspace(0.013, 0.0012, 26) * reach / 0.75
        shape.tube(path, radii, "thorn", 6, sway=(0, 0.35), tint=rng.uniform(0.3, 0.7), shade=(0.5, 1))
        tangent = np.gradient(path, axis=0)
        for j in range(1, 25):
            along = unit(tangent[j])
            across = unit(np.cross(along, around(j * GOLDEN, 0.7)))
            size_thorn = 0.045 * reach / 0.75 * rng.uniform(0.7, 1.2)
            tip = path[j] + across * size_thorn - along * size_thorn * 0.45
            shape.tube([path[j], (path[j] + tip) / 2 + along * 0.004, tip], [radii[j] * 0.95, radii[j] * 0.38, 0.0004], "thorn", 4, sway=(0.1, 0.1), tint=0.7, shade=(0.8, 1.2))
    return shape


def twig(rng, length=0.35):
    shape = Shape()
    path = curve([[0, 0, 0], [length * 0.3, rng.normal(0, 0.03), 0.02], [length * 0.65, rng.normal(0, 0.05), 0.01], [length, rng.normal(0, 0.04), 0.0]], 9)
    shape.tube(path, np.linspace(0.011, 0.003, 9) * length / 0.35, "bark", 6, tint=rng.uniform(0.2, 0.8), repeat=0.1)
    for j in (3, 5, 6):
        end = path[j] + np.array([length * 0.18, rng.choice([-1, 1]) * length * 0.16, 0.02])
        shape.tube([path[j], (path[j] + end) / 2 + UP * 0.008, end], np.array([0.006, 0.0045, 0.002]) * length / 0.35, "bark", 5, tint=0.5, repeat=0.1)
    return shape


def fallen_leaf(rng, cell="dead", length=0.16):
    shape = Shape()
    outline = rng.choice(["ovate", "drip", "lance"])
    shape.leaf(
        [0, 0, 0.004], [0, 1, 0.12], length, length * rng.uniform(0.38, 0.6), cell, outline, droop=rng.uniform(0.0, 0.9),
        fold=rng.uniform(-0.1, 0.35), curl=rng.uniform(0.0, 0.35), wave=0.25, rows=8, columns=4,
        tint=rng.uniform(0.1, 0.9), shade=(0.9, 1.0), phase=rng.random(),
    )
    shape.tube([[0, -length * 0.22, 0.012], [0.002, -length * 0.1, 0.004], [0, 0, 0.005]], [0.0016, 0.0016, 0.002], cell, 4, tint=0.3)
    return shape


def vine(rng, length=1.4, cell="ivy", leaves=16, leaf_size=0.11, bare=False):
    shape = Shape()
    count = 26
    drift = np.cumsum(rng.normal(0, 0.018, (count, 2)), 0)
    drop = np.linspace(0, length, count)
    path = np.stack([drift[:, 0], drift[:, 1] + 0.02 * np.sin(drop * 5), -drop], 1)
    phase = rng.random()
    shape.tube(path, np.linspace(0.0085, 0.0028, count), "thorn" if bare else "bark", 5, sway=(0, 1.4), tint=0.5, phase=phase)
    if not bare:
        for i in range(leaves):
            j = 1 + int((count - 2) * i / leaves)
            weight = (j / count) ** 1.5 * 1.4
            size = leaf_size * rng.uniform(0.65, 1.15) * (1.05 - 0.45 * i / leaves)
            shape.leaf(
                path[j], around(i * GOLDEN, -0.15), size, size * 0.82, cell, "heart", droop=1.2, fold=0.2, wave=0.12, rows=6, columns=4,
                sway=(weight, weight + 0.25), tint=0.3 + 0.5 * i / leaves, shade=(0.7, 1), phase=phase,
            )
    return shape


def root(shape, rng, points, radius, taper=0.2, count=40, sides=9, sway=0.0):
    path = curve(points, count)
    wobble = np.cumsum(rng.normal(0, 1, (count, 3)), 0)
    wobble -= np.linspace(0, 1, count)[:, None] * wobble[-1]
    path = path + wobble * radius * 0.07
    t = np.linspace(0, 1, count)
    radii = radius * ((1 - t) ** 0.8 * (1 - taper) + taper) * (1 + 0.10 * np.sin(t * 23 + rng.uniform(0, 6)))
    offsets = rng.uniform(0, 6.28, 3)

    def flute(angle, travelled):
        return 1 + 0.13 * np.sin(angle * 3 + offsets[0] + travelled * 0.7) + 0.06 * np.sin(angle * 5 + offsets[1] - travelled * 1.3)

    shape.tube(path, radii, "bark", sides, sway=(0, sway), tint=rng.uniform(0.3, 0.7), flute=flute, metric=min(1.0, max(radius * 6, 0.25)), phase=rng.random())
    return path, radii


def rootlets(rng, strands=16, length=0.6):
    shape = Shape()
    for _ in range(strands):
        reach = length * rng.uniform(0.25, 1.1)
        start = np.array([rng.normal(0, 0.09), rng.normal(0, 0.05), 0.03])
        drift = np.cumsum(rng.normal(0, 0.02, (6, 2)), 0)
        path = np.stack([start[0] + drift[:, 0], start[1] + drift[:, 1], start[2] - np.linspace(0, reach, 6)], 1)
        shape.tube(path, np.linspace(0.004, 0.001, 6) * rng.uniform(0.7, 1.8), "dead", 3, sway=(0, 0.8), tint=rng.random(), shade=(0.5, 1.0), phase=rng.random())
    return shape


def sprig(rng, height=0.045, spread=0.032):
    shape = Shape()
    for i in range(7):
        k = i / 6
        shape.leaf(
            UP * height * 0.35 * k, around(i * GOLDEN, 0.35 + 0.95 * k), spread * (1.25 - 0.4 * k), 0.011, "pinna", "lance",
            droop=0.7, rows=2, columns=1, fold=0.0, sway=(0.2, 1.0), tint=0.3 + 0.5 * k, shade=(0.55, 1.1),
        )
    return shape


def daisy(rng, height=0.075):
    shape = Shape()
    for i in range(4):
        shape.leaf(np.zeros(3), around(i * 1.7, 0.3), 0.05, 0.026, "young", "spoon", droop=0.7, rows=3, columns=2, sway=(0, 0.4), tint=0.5, shade=(0.6, 1))
    for b in range(3):
        head = around(b * 2.1 + rng.uniform(-0.4, 0.4)) * 0.03 + UP * height * rng.uniform(0.7, 1.15)
        shape.tube([np.zeros(3), head * 0.5 + UP * 0.006, head], [0.0018, 0.0015, 0.0014], "blade", 3, sway=(0, 0.8), tint=0.4)
        for p in range(8):
            shape.leaf(head, around(p * np.pi / 4, 0.22), 0.022, 0.0125, "feather", "spoon", droop=0.4, rows=2, columns=2, sway=(0.8, 0.9), tint=0.5, shade=(0.95, 1.15))
        shape.tube([head - UP * 0.001, head + UP * 0.004, head + UP * 0.007], [0.005, 0.0055, 0.0005], "marigold", 6, sway=(0.8, 0.8), tint=0.8, shade=(1, 1.2))
    return shape


def lanterns(rng, length, blooms, size):
    shape = Shape()
    count = 22
    length = length * rng.uniform(0.6, 1.35)
    blooms = max(2, round(blooms * rng.uniform(0.5, 1.2)))
    drift = np.cumsum(rng.normal(0, 0.016, (count, 2)), 0)
    drop = np.linspace(0, length, count)
    swing = rng.uniform(0.01, 0.06)
    path = np.stack([drift[:, 0] + swing * np.sin(drop * rng.uniform(4, 8)), drift[:, 1], -drop], 1)
    phase = rng.random()
    start = rng.uniform(0, 6.28)
    shape.tube(path, np.linspace(0.006, 0.002, count), "ivy", 5, sway=(0, 1.3), tint=0.3, phase=phase)
    for i in range(blooms):
        k = (i + rng.uniform(0.0, 0.8)) / blooms
        j = 4 + int((count - 5) * k)
        out = around(start + i * GOLDEN + rng.normal(0, 0.4))
        weight = (j / count) ** 1.5 * 1.3
        bud = rng.random() < 0.15 + 0.35 * k
        big = size * rng.uniform(0.6, 1.3) * (1.1 - 0.35 * k) * (0.6 if bud else 1.0)
        opening = 0.45 if bud else rng.uniform(0.8, 1.35)
        neck = path[j] + out * big * 0.75 + UP * big * 0.12
        shape.tube(curve([path[j], path[j] + out * big * 0.45 + UP * big * 0.3, neck], 6), [0.0024] * 6, "ivy", 4, sway=(weight, weight + 0.1), tint=0.3, phase=phase)
        along = np.array([0.0, 0.05, 0.16, 0.36, 0.60, 0.80, 0.94, 1.03, 1.05])
        wide = np.array([0.04, 0.13, 0.25, 0.33, 0.33, 0.35, 0.42, 0.53, 0.60])
        wide = wide * (1 + (opening - 1) * along**2)
        tilt = rng.uniform(0.05, 0.4)
        bell = [neck - UP * big * a + out * big * tilt * a**1.5 for a in along]

        def petals(angle, travelled):
            lip = (travelled / big) ** 3
            return 1 + (0.05 + 0.16 * min(lip, 1.2)) * np.cos(angle * 5) - 0.05 * np.abs(np.sin(angle * 2.5))

        shape.tube(bell, wide * big, "young", 20, sway=(weight + 0.1, weight + 0.25), tint=1.0, shade=(0.55, 1.15), phase=phase, flute=petals)
        for k in range(0 if bud else 3):
            tip = neck - UP * big * rng.uniform(1.1, 1.35) + out * big * tilt + around(k * 2.1) * big * 0.12
            shape.tube([neck - UP * big * 0.5, tip], [0.0016, 0.0042], "young", 5, sway=(weight + 0.15, weight + 0.3), tint=1.0, shade=(1.2, 1.4), phase=phase)
        if rng.random() < 0.55:
            shape.leaf(path[j], around(start + i * GOLDEN + 2.2, 0.1), big * rng.uniform(0.9, 1.6), big * 0.5, "ivy", "lance", droop=1.0, rows=5, columns=2, sway=(weight, weight + 0.2), tint=0.4, phase=phase)
    return shape


def tendrils(rng, strands=6):
    shape = Shape()
    for i in range(strands):
        angle = i * GOLDEN + rng.uniform(-0.4, 0.4)
        out = around(angle)
        length = rng.uniform(0.35, 1.0)
        spread = rng.uniform(0.08, 0.28)
        curl = rng.uniform(0.045, 0.09)
        phase = rng.random()
        t = np.linspace(0, 1, 12)
        stem = [out * spread * (k**0.6) - UP * length * k for k in t]
        coil = np.linspace(0, rng.uniform(1.6, 2.4) * np.pi, 16)[1:]
        middle = stem[-1] + out * curl
        spiral = [middle + (-out * np.cos(c) - UP * np.sin(c)) * curl * (1 - 0.75 * c / coil[-1]) for c in coil]
        path = np.array([*stem, *spiral])
        shape.tube(path, np.linspace(0.0075, 0.003, len(path)), "ivy", 5, sway=(0, 1.1), tint=0.35, phase=phase)
        for j in range(2, 25, 2):
            heading = unit(path[j + 1] - path[j - 1])
            across = unit(np.cross(heading, np.cross(out, UP)))
            size = 0.055 * (1 - 0.6 * j / 26)
            weight = 1.1 * (j / 27) ** 1.5
            for sign in (-1, 1):
                shape.leaf(path[j], across * sign * 0.4 + np.cross(out, UP) * sign + heading * 0.4, size, size * 0.4, "ivy", "lance", droop=0.6, rows=3, columns=2, sway=(weight, weight + 0.15), tint=0.4, phase=phase)
        tip = path[-1]
        bead = [tip + UP * 0.016 * k for k in (1.0, 0.6, -0.2, -0.8, -1.1)]
        shape.tube(bead, np.array([0.05, 0.8, 1.0, 0.6, 0.03]) * 0.016, "young", 8, sway=(1.1, 1.1), tint=1.0, shade=(0.8, 1.15), phase=phase)
    return shape


def shrub(rng, height=0.5):
    shape = Shape()

    def branch(start, heading, length, radius, depth):
        side = unit(np.cross(heading, around(rng.uniform(0, 6.28), 0.4)))
        path = curve([start, start + heading * length * 0.5 + side * length * rng.normal(0, 0.13), start + heading * length + side * length * rng.normal(0, 0.2)], 7)
        shape.tube(path, np.linspace(radius, radius * 0.35 if depth else 0.0006, 7), "bark", 6 if depth else 4, sway=(0.05, 0.15), tint=rng.uniform(0.2, 0.7), shade=(0.7, 1.05), repeat=0.15)
        if depth == 0:
            return
        for k in range(rng.integers(2, 5)):
            j = rng.integers(2, 7)
            away = unit(heading + around(rng.uniform(0, 6.28), rng.uniform(-0.1, 0.9)) * rng.uniform(0.6, 1.1))
            branch(path[j], away, length * rng.uniform(0.35, 0.7), radius * 0.5, depth - 1)

    for i in range(rng.integers(2, 5)):
        lean = around(i * GOLDEN + rng.uniform(0, 1), rng.uniform(0.6, 1.3))
        branch(np.zeros(3), lean, height * rng.uniform(0.4, 0.75), 0.013, 2)
    return shape


def seedheads(rng, height=0.42):
    shape = Shape()
    for i in range(rng.integers(3, 8)):
        base = around(rng.uniform(0, 6.28)) * rng.uniform(0, 0.06)
        lean = around(rng.uniform(0, 6.28)) * rng.uniform(0.05, 0.4)
        tall = height * rng.uniform(0.5, 1.15)
        bent = rng.random() < 0.3
        path = curve([base, base + UP * tall * 0.55 + lean * tall * 0.3, base + UP * tall * (0.62 if bent else 1.0) + lean * tall * (1.6 if bent else 0.9)], 9)
        shape.tube(path, np.linspace(0.005, 0.0024, 9), "dead", 5, sway=(0, 0.7), tint=0.35, shade=(0.55, 1))
        top, heading = path[-1], unit(path[-1] - path[-2])
        rays = rng.integers(7, 13)
        for k in range(rays):
            ray = unit(heading * rng.uniform(0.5, 1.3) + around(k * GOLDEN, 0.1))
            end = top + ray * height * rng.uniform(0.1, 0.19)
            shape.tube([top, (top + end) / 2 + heading * 0.006, end], [0.0014, 0.0011, 0.0011], "dead", 3, sway=(0.7, 0.75), tint=0.4)
            shape.tube([end, end + ray * 0.008, end + ray * 0.021], [0.0015, 0.0068, 0.001], "dead", 5, sway=(0.75, 0.75), tint=0.2, shade=(0.5, 0.85))
        for k in range(rng.integers(1, 4)):
            j = rng.integers(1, 6)
            shape.leaf(path[j], around(rng.uniform(0, 6.28), 0.2), height * rng.uniform(0.2, 0.42), 0.04, "dead", "lance", droop=rng.uniform(1.0, 2.2), fold=0.4, curl=0.3, wave=0.3, rows=7, columns=2, sway=(0.1, 0.5), tint=rng.uniform(0.2, 0.6))
    return shape


def pearls(rng, strands=6):
    shape = Shape()
    for _ in range(strands):
        length = rng.uniform(0.3, 1.15)
        start = rng.normal(0, 0.08, 2)
        drop = np.linspace(0, length, 12)
        drift = np.cumsum(rng.normal(0, 0.006, (12, 2)), 0)
        path = np.stack([start[0] + drift[:, 0], start[1] + drift[:, 1], -drop], 1)
        phase = rng.random()
        shape.tube(path, np.linspace(0.0032, 0.0012, 12), "ivy", 3, sway=(0, 1.1), tint=0.3, phase=phase)
        beads = int(length / 0.05)
        for i in range(beads):
            t = (i + 0.7) / beads
            at = np.array([np.interp(t * length, drop, path[:, k]) for k in range(3)])
            size = rng.uniform(0.009, 0.015) * (1.15 - 0.6 * t)
            center = at + around(i * GOLDEN) * size * 1.1
            weight = 1.1 * t**1.5
            bead = [center + UP * size * k for k in (1.0, 0.6, -0.2, -0.8, -1.25)]
            shape.tube(bead, np.array([0.05, 0.8, 1.0, 0.6, 0.03]) * size, "young", 6, sway=(weight, weight), tint=1.0, shade=(0.65, 1.1), phase=phase)
    return shape


def garland(surface, path, leaves, rng, size=(0.03, 0.055), thick=0.0042):
    shape = Shape()
    shape.tube(path, np.full(len(path), thick), "bark", 5, tint=0.5)
    for _ in range(leaves):
        j = int(rng.integers(1, len(path) - 1))
        out = surface.slope(path[j : j + 1], 5)[0]
        long = rng.uniform(*size)
        cell = "ivy" if rng.random() < 0.7 else "young"
        shape.leaf(
            path[j], unit(out * 0.5 + rng.normal(0, 0.6, 3) + (0, 0, -0.5)), long, long * 0.8, cell, "heart", facing=out, droop=0.8,
            fold=0.2, wave=0.1, rows=5, columns=4, tint=rng.uniform(0.3, 0.9), shade=(0.8, 1.0),
        )
    return shape


def thorns(surface, path, rng, thick=0.0058, size=(0.016, 0.036)):
    shape = Shape()
    shape.tube(path, thick * (1 + 0.28 * np.sin(np.arange(len(path)) * 0.7)), "thorn", 7, tint=0.3, shade=(0.8, 0.8), repeat=0.11, cut=0.6)
    for j in range(1, len(path) - 1):
        out = surface.slope(path[j : j + 1], 5)[0]
        along = unit(path[j + 1] - path[j - 1])
        aim = unit(out * rng.uniform(0.2, 1.0) + np.cross(along, out) * rng.uniform(-1, 1))
        long = rng.uniform(*size)
        tip = path[j] + aim * long - along * long * 0.4
        shape.tube([path[j], (path[j] + tip) / 2 + along * 0.002, tip], np.array([0.8, 0.41, 0.05]) * thick, "thorn", 4, tint=0.8, shade=(0.5, 0.8))
    return shape


def fang(size):
    shape = Shape()
    shape.tube([[0, 0, 0.0], [size * 0.12, 0, -size * 0.5], [-size * 0.05, 0, -size]], [size * 0.13, size * 0.11, 0.0006], "fungus", 7, tint=0.95, shade=(0.85, 1.1))
    return shape
