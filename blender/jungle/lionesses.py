import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import lioness
import lions
import plants
from animal import comb, gather, noise
from breed import Dressing, build, facing, in_head, join
from fields import mix, smooth, srgb

LOOKS = {
    "pride": {
        "seed": 23,
        "base": "#b5854f",
        "back": "#94652f",
        "pale": "#d0ac7c",
        "white": "#e6d8bf",
        "beard": "#e6d8bf",
        "tuft": "#1d130d",
        "ruff": 5200,
        "lean": 0.3,
        "scarred": False,
        "whiskers": 0.92,
    },
    "outcast": {
        "seed": 31,
        "base": "#57473a",
        "back": "#33291f",
        "pale": "#75624e",
        "white": "#8d7c66",
        "beard": "#4b3d30",
        "tuft": "#070505",
        "ruff": 5200,
        "lean": 1.1,
        "scarred": True,
        "dull": 0.8,
        "whiskers": 0.55,
    },
}


def ruff(skin, hair, look, rng):
    surface, count = skin.surface, look["ruff"]

    def area(p):
        h = in_head(lioness, p)
        cheek = smooth(0.10, 0.05, h[:, 0]) * smooth(0.02, -0.06, h[:, 2]) * smooth(0.70, 0.80, p[:, 0])
        throat = smooth(0.52, 0.62, p[:, 0]) * smooth(0.09, 0.03, np.abs(p[:, 1])) * smooth(1.12, 1.0, p[:, 2]) * smooth(0.10, 0.04, h[:, 0])
        belly = smooth(0.66, 0.60, p[:, 2]) * smooth(0.09, 0.04, np.abs(p[:, 1])) * smooth(-0.45, -0.3, p[:, 0]) * smooth(0.45, 0.3, p[:, 0])
        elbow = smooth(0.07, 0.03, np.linalg.norm((p - (0.36, 0, 0.60)) * (1, 0, 1), axis=1))
        return np.maximum.reduce([cheek, throat * 0.8, belly * 0.7, elbow * 0.5, np.full(len(p), 0.02)])

    roots, weights = skin.scatter(area, count, rng)
    normal = surface.slope(roots)
    long = 0.018 + 0.042 * area(roots) * rng.uniform(0.6, 1.0, count)
    start = normal * 0.4 + lions.flow(roots)
    paths = comb(surface, roots - normal * 0.002, start + rng.normal(0, 0.12, (count, 3)), lions.flow, long, rng.uniform(0.0, 0.016, count), 7, rng.uniform(0.1, 0.3, count), rng, 0.08)
    paths, _ = gather(paths, count // 12, 0.5, rng)
    low = smooth(1.0, 0.7, roots[:, 2])
    tone = mix(srgb(look["base"]), srgb(look["white"]), np.clip(0.25 + 0.55 * low + 0.2 * noise(roots, 11, 8, 2), 0, 1)[:, None])
    colors = (tone * rng.uniform(0.75, 1.2, (count, 1)))[:, None] * np.linspace(0.6, 1.05, 8)[None, :, None]
    widths = rng.uniform(0.16, 0.34, (count, 1)) * np.linspace(1, 0.12, 8)[None]
    return hair.grow(weights, paths, colors, widths, 0.5)


def adorn(skin, look, rng):
    surface, dressing = skin.surface, Dressing(skin)
    origin, axes = lioness.head_frame()
    if look["scarred"]:
        for x, back, gap in ((0.74, 0.55, 0.012), (0.70, 0.75, 0.018)):
            path = dressing.collar((x, 0, 1.10), back, gap)
            path += 0.009 * np.stack([noise(path, 11, 25 + i, 2) for i in range(3)], 1)
            dressing.pin(plants.thorns(surface, path, rng), np.eye(3), np.zeros(3), 1.0, True)
            for _ in range(6):
                j = int(rng.integers(4, len(path) - 4))
                out = surface.slope(path[j : j + 1], 5)[0]
                if out[2] <= 0.5:
                    dressing.pin(plants.fang(rng.uniform(0.04, 0.075)), np.eye(3), path[j] + out * 0.012)
        return join(dressing.parts)
    path = dressing.collar((0.72, 0, 1.10), 0.6, 0.014)
    path += 0.006 * np.stack([noise(path, 14, 5 + i, 1) for i in range(3)], 1)
    dressing.pin(plants.garland(surface, path, 54, rng, (0.03, 0.06)), np.eye(3), np.zeros(3), 1.0, True)
    for i in range(13):
        j = int(len(path) * (0.04 + 0.92 * (i + rng.random() * 0.5) / 13))
        out = surface.slope(path[j : j + 1], 5)[0]
        flower = plants.orchid(rng, 3, 0.09, 0) if i % 3 == 0 else plants.marigold(rng, 1, 0.032)
        dressing.pin(flower, facing(out), path[j] - out * 0.008, 0.66 if i % 3 == 0 else rng.uniform(0.6, 0.9))
    for turn, size in ((0.35, 1.0), (-0.45, 0.72), (1.1, 0.6)):
        spot = origin + axes @ np.array([0.035 + 0.02 * np.sin(turn), 0.070 + 0.02 * np.cos(turn), 0.095])
        out = surface.slope(spot[None], 5)[0]
        dressing.pin(plants.marigold(rng, 1, 0.036), facing(out + axes @ np.array([0.2, 0.5 * turn, 0.1])), spot + out * 0.006, size)
    return join(dressing.parts)


def dress(skin, look, rng):
    return lions.dress(skin, look, rng, ruff, adorn)


if __name__ == "__main__":
    name = sys.argv[-1]
    build(lioness, f"{name}_lioness", LOOKS[name], lions.flow, lions.coat, dress)
