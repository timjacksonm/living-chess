import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import meerkat
import mongooses
import plants
from animal import noise
from breed import Dressing, Hair, build, facing, in_head, join, painted, shuffled
from fields import mix, smooth, srgb
from meerkat import EYE, EYE_RADIUS, GAZE, TAIL

LOOKS = {
    "pride": {
        "seed": 13,
        "lean": 0.35,
        "base": "#a98456",
        "back": "#86623a",
        "pale": "#bfa67c",
        "face": "#bda681",
        "band": "#4c311c",
        "limb": "#b8966a",
        "patch": "#1b110b",
        "strands": 11000,
        "whiskers": 0.42,
    },
}


def flow(p):
    return mongooses.flow(p, meerkat)


def paint(p, n, jawed, look):
    h = in_head(meerkat, p)
    broad, fine = noise(p, 9.0, look["seed"], 3), noise(p, 130.0, look["seed"] + 5, 2)
    tone = {k: srgb(look[k]) for k in ("base", "back", "pale", "face", "band", "limb", "patch")}
    head = smooth(0.38, 0.45, p[:, 0])
    tail = smooth(-0.33, -0.40, p[:, 0])
    body = (1 - head) * (1 - tail)
    height = smooth(0.25, 0.47, p[:, 2] + 0.02 * broad)
    sway = p[:, 0] + 0.12 * np.maximum(0.46 - p[:, 2], 0) + 0.010 * broad
    broken = smooth(-0.35, 0.25, noise(p * (1.0, 2.2, 1.0), 16.0, look["seed"] + 9, 2))
    bands = smooth(0.35, 0.8, 0.5 + 0.5 * np.sin(2 * np.pi * sway / 0.052)) * smooth(-0.34, -0.28, p[:, 0]) * smooth(0.12, -0.02, p[:, 0]) * smooth(0.33, 0.41, p[:, 2]) * (0.35 + 0.65 * broken)
    legs = smooth(0.23, 0.12, p[:, 2]) * (1 - tail) * (1 - head)
    color = painted(
        tone["pale"] * np.ones((len(p), 1)),
        (tone["base"], smooth(0.1, 0.55, height)),
        (tone["back"], smooth(0.7, 1.0, height) * 0.6),
        (tone["band"], bands * body * 0.75),
        (tone["limb"], legs * 0.85),
        (mix(tone["base"], tone["patch"], smooth(-0.70, -0.80, p[:, 0])[:, None]), tail),
    )
    eye = (h - EYE) @ GAZE
    ring = np.linalg.norm(eye * (0.70, 0.78, 0.86) + (0, 0.0015, 0.0050), axis=1)
    face = painted(
        tone["face"] * np.ones((len(p), 1)),
        (tone["back"], smooth(0.045, 0.062, h[:, 2]) * smooth(0.12, 0.04, h[:, 0]) * 0.55),
        (tone["base"], smooth(0.02, -0.04, h[:, 0]) * smooth(-0.03, 0.02, h[:, 2]) * 0.75),
        (tone["band"], smooth(0.110, 0.150, h[:, 0]) * smooth(-0.024, -0.006, h[:, 2]) * 0.5),
        (tone["patch"], smooth(2.15 * EYE_RADIUS, 1.65 * EYE_RADIUS, ring + 0.0016 * fine) * 0.94),
        (tone["patch"], smooth(0.034, 0.027, np.linalg.norm(h - (-0.002, 0.063, 0.008), axis=1)) * 0.92),
    )
    color = mix(color, face, head[:, None])
    color = color * (1 + 0.12 * broad + 0.18 * fine)[:, None]
    return mongooses.finish(meerkat, p, n, jawed, color, 1 + 0.15 * broad, 0.1630, np.array([-0.004, 0.061, 0.008]), 0.104)


def adorn(skin, rng):
    surface, dressing = skin.surface, Dressing(skin)
    path = dressing.collar((0.345, 0, 0.440), 0.5, 0.012, 60)
    path += 0.003 * np.stack([noise(path, 30, 5 + i, 1) for i in range(3)], 1)
    dressing.pin(plants.garland(surface, path, 26, rng, (0.018, 0.032), 0.0022), np.eye(3), np.zeros(3), 1.0, True)
    for i in range(7):
        j = int(len(path) * (0.06 + 0.88 * (i + rng.random() * 0.4) / 7))
        out = surface.slope(path[j : j + 1], 5)[0]
        dressing.pin(plants.marigold(rng, 1, 0.022), facing(out), path[j] - out * 0.003, rng.uniform(0.42, 0.6))
    return join(dressing.parts)


def dress(skin, look, rng):
    hair = Hair(skin, rng)
    guard = mongooses.guard_hairs(skin, hair, look, rng, paint, "#dcc7a0", (0.046, 0.030), (0.020, 0.012))
    tuft = mongooses.tail_tip(skin, hair, {**look, "band": look["patch"]}, rng, TAIL)
    spots = [((0.148 - 0.008 * i, 0.027, -0.017 - 0.005 * row), (-0.4 - 0.2 * i, 1.0, 0.2 - 0.2 * row), 0.8 + 0.12 * i) for row in range(3) for i in range(4)]
    return {
        "mane": shuffled(guard, 6, rng),
        "tuft": shuffled(tuft, 6, rng),
        "dress": adorn(skin, rng),
        "whiskers": hair.whiskers(meerkat, spots, look["whiskers"], 0.11, 0.075),
    }


if __name__ == "__main__":
    name = sys.argv[-1]
    build(meerkat, f"{name}_meerkat", LOOKS[name], flow, paint, dress)
