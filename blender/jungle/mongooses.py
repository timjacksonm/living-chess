import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import mongoose
import plants
from animal import comb, gather, noise, rows
from breed import Dressing, Hair, build, in_head, in_jaw, join, painted, shuffled
from fields import mix, smooth, srgb
from mongoose import EYE, EYE_RADIUS, GAZE, TAIL, head_frame

LOOKS = {
    "outcast": {
        "seed": 5,
        "lean": 0.7,
        "base": "#4b3a2a",
        "back": "#33271d",
        "pale": "#6b5540",
        "face": "#54351f",
        "band": "#17100c",
        "limb": "#241a14",
        "strands": 11000,
        "whiskers": 0.42,
    },
}


def flow(p, kind=mongoose):
    h = in_head(kind, p)
    side = np.where(p[:, 1] >= 0, 1.0, -1.0)
    out = np.tile(np.array([-1.0, 0.0, -0.30]), (len(p), 1))
    out = mix(out, np.array([-0.15, 0, -1.0]), smooth(0.24, 0.17, p[:, 2])[:, None] * (p[:, 0] > -0.34)[:, None])
    out = mix(out, np.array([1.0, 0, -0.4]), smooth(0.05, 0.03, p[:, 2])[:, None])
    out = mix(out, np.array([-1.0, 0, -0.45]), smooth(-0.34, -0.38, p[:, 0])[:, None])
    muzzle = np.stack([np.full(len(p), -1.0), side * (0.2 + 3 * h[:, 1]), 5 * h[:, 2]], 1) @ head_frame()[1].T
    return rows(mix(out, muzzle, smooth(0.40, 0.46, p[:, 0])[:, None]))


def paint(p, n, jawed, look):
    h = in_head(mongoose, p)
    broad, fine = noise(p, 9.0, look["seed"], 3), noise(p, 130.0, look["seed"] + 5, 2)
    tone = {k: srgb(look[k]) for k in ("base", "back", "pale", "face", "band", "limb")}
    dark = srgb("#120c09")
    head = smooth(0.38, 0.45, p[:, 0])
    tail = smooth(-0.33, -0.40, p[:, 0])
    body = (1 - head) * (1 - tail)
    height = smooth(0.24, 0.46, p[:, 2] + 0.02 * broad)
    sway = p[:, 0] + 0.10 * np.maximum(0.44 - p[:, 2], 0) + 0.006 * broad
    bands = smooth(0.25, 0.75, 0.5 + 0.5 * np.sin(2 * np.pi * sway / 0.046)) * smooth(-0.34, -0.28, p[:, 0]) * smooth(0.14, 0.02, p[:, 0]) * smooth(0.31, 0.40, p[:, 2])
    legs = smooth(0.23, 0.12, p[:, 2]) * (1 - tail) * (1 - head)
    color = painted(
        tone["pale"] * np.ones((len(p), 1)),
        (tone["base"], smooth(0.05, 0.5, height)),
        (tone["back"], smooth(0.7, 1.0, height) * 0.7),
        (tone["band"], bands * body * 0.85),
        (tone["limb"], legs * 0.9),
        (mix(tone["base"], tone["band"], smooth(-0.62, -0.95, p[:, 0])[:, None]), tail),
    )
    eye = (h - EYE) @ GAZE
    reach = np.linalg.norm(eye, axis=1)
    top = smooth(-0.01, 0.03, h[:, 2])
    muzzle = smooth(0.10, 0.16, h[:, 0])
    face = painted(
        mix(tone["pale"], tone["face"], 0.5) * np.ones((len(p), 1)),
        (tone["face"], top),
        (tone["back"], smooth(0.05, -0.02, h[:, 0]) * 0.6),
        (tone["band"], muzzle * smooth(-0.02, 0.0, h[:, 2]) * 0.45),
        (tone["pale"], smooth(-0.012, -0.03, h[:, 2]) * muzzle * 0.7),
        (dark, smooth(2.4 * EYE_RADIUS, 1.4 * EYE_RADIUS, reach) * 0.55),
    )
    color = mix(color, face, head[:, None])
    return finish(mongoose, p, n, jawed, color * (1 + 0.14 * broad + 0.22 * fine)[:, None], 1 + 0.15 * broad)


def finish(kind, p, n, jawed, color, thick, nose_from=0.2085, ear_at=(0.0, 0.060, 0.022), lips_from=0.085):
    h, j, local = in_head(kind, p), in_jaw(kind, p), n @ kind.head_frame()[1]
    dark, size = srgb("#120c09"), kind.EYE_RADIUS
    head, tail = smooth(0.38, 0.45, p[:, 0]), smooth(-0.33, -0.40, p[:, 0])
    legs = smooth(0.23, 0.12, p[:, 2]) * (1 - tail) * (1 - head)
    eye = (h - kind.EYE) @ kind.GAZE
    reach = np.linalg.norm(eye, axis=1)
    rim = smooth(1.42 * size, 1.24 * size, reach) * smooth(0.0, 0.003, eye[:, 0])
    nose = smooth(nose_from, nose_from + 0.004, h[:, 0]) * smooth(-0.024, -0.019, h[:, 2]) * (1 - jawed)
    lip_up = smooth(0.0045, 0.0015, np.abs(h[:, 2] + 0.0375)) * smooth(lips_from, lips_from + 0.025, h[:, 0]) * (1 - jawed)
    lip_low = smooth(0.0065, 0.003, np.abs(j[:, 2] + 0.0375)) * smooth(lips_from - 0.015, lips_from + 0.015, j[:, 0]) * jawed
    inside = np.where(jawed > 0.5, smooth(-0.044, -0.040, j[:, 2]) * (j[:, 1] < 0.018), smooth(-0.036, -0.032, -np.abs(h[:, 2] + 0.034) - 0.032) * (h[:, 1] < 0.017) * (local[:, 2] < -0.2)) * head * smooth(0.05, 0.07, h[:, 0]) * smooth(0.20, 0.19, h[:, 0])
    ear = smooth(0.034, 0.026, np.linalg.norm(h - ear_at, axis=1)) * smooth(0.050, 0.056, h[:, 1])
    forward = local[:, 0] + 0.6 * np.abs(local[:, 1])
    ear_in = ear * smooth(0.45, 0.8, forward) * smooth(0.024, 0.016, np.linalg.norm(h - ear_at - (0.004, 0.004, 0.0), axis=1))
    soles = smooth(-0.55, -0.85, n[:, 2]) * smooth(0.014, 0.008, p[:, 2])
    color = painted(
        color,
        (srgb("#7a5243"), ear_in * 0.7),
        (dark, np.maximum.reduce([rim * 0.95, lip_up * 0.9, lip_low * 0.9])),
        (srgb("#2a1a16"), nose),
        (srgb("#7f3a36"), inside),
        (srgb("#2b1e18"), soles),
    )
    bare = np.maximum.reduce([nose, rim, lip_low * 0.8, lip_up * 0.7, inside, soles, ear_in * 0.8])
    length = mix(0.62, 0.95, tail)
    length = mix(length, 0.26, legs)
    length = mix(length, 0.16, smooth(0.07, 0.04, p[:, 2]) * (1 - tail))
    length = mix(length, mix(0.24, 0.5, smooth(0.075, 0.03, h[:, 0]) * smooth(0.02, -0.01, h[:, 2])), head)
    length = mix(length, 0.09, smooth(0.09, 0.15, h[:, 0]) * head)
    length = mix(length, 0.05, smooth(2.4 * size, 1.4 * size, reach) * head)
    length = mix(length, 0.10, ear)
    return np.clip(color, 0, 1), np.clip(length * (1 - bare) * thick, 0, 1), bare


def guard_hairs(skin, hair, look, rng, paint, tip="#a58a66", long=(0.070, 0.115), rise=(0.046, 0.062)):
    surface = skin.surface
    count = look["strands"]

    def where(q):
        trunk = smooth(0.25, 0.36, q[:, 2]) * smooth(0.42, 0.34, q[:, 0])
        tail = smooth(-0.33, -0.40, q[:, 0])
        return np.maximum(trunk * (0.5 + 0.5 * smooth(0.36, 0.46, q[:, 2])), tail * 2.4)

    roots, weights = skin.scatter(where, count, rng)
    normal = surface.slope(roots)
    tail = smooth(-0.33, -0.42, roots[:, 0])
    length = mix(*long, tail) * rng.uniform(0.6, 1.25, count) * mix(1.0, 0.75, smooth(-0.8, -1.0, roots[:, 0]))
    lift = rng.uniform(0.002, 1.0, count) ** 1.4 * mix(*rise, tail)
    start = normal * 0.55 + flow(roots) + rng.normal(0, 0.12, (count, 3))
    paths = comb(surface, roots - normal * 0.001, start, flow, length, lift, 5, np.full(count, 0.12), rng, 0.05)
    paths, _ = gather(paths, count // 9, 0.45, rng)
    color, _, _ = paint(roots, normal, np.zeros(count), look)
    t = np.linspace(0, 1, 6)
    ticked = rng.uniform(0.30, 0.62, (count, 1))
    pale = smooth(0.16, 0.06, np.abs(t[None] - ticked))[..., None]
    shade = (0.5 + 0.5 * smooth(0, 0.5, t))[None, :, None]
    colors = color[:, None] * shade * 0.9
    colors = mix(colors, srgb(tip) * np.ones((count, 6, 3)), pale * 0.8)
    colors = colors * smooth(1.25, 0.72, t)[None, :, None]
    return hair.grow(weights, paths, colors, rng.uniform(0.20, 0.36, (count, 1)) * np.linspace(1, 0.12, 6)[None], 0.4)


def tail_tip(skin, hair, look, rng, tail=TAIL):
    surface, end = skin.surface, np.array(tail[-1])
    n = 500
    roots, weights = skin.scatter(lambda q: smooth(0.12, 0.02, np.linalg.norm(q - end, axis=1)), n, rng)
    along = rows(end - np.array(tail[-2]))
    paths = comb(surface, roots, surface.slope(roots) * 0.3 + along + rng.normal(0, 0.12, (n, 3)), lambda q: np.tile(along, (len(q), 1)), rng.uniform(0.05, 0.11, n), rng.uniform(0, 0.012, n), 5, np.full(n, 0.05), rng, 0.05)
    tip = (srgb(look["band"]) * rng.uniform(0.5, 1.4, (n, 1)))[:, None].repeat(6, 1)
    return hair.grow(weights, paths, tip, rng.uniform(0.18, 0.32, (n, 1)) * np.linspace(1, 0.15, 6)[None])


def dress(skin, look, rng):
    hair = Hair(skin, rng)
    guard = guard_hairs(skin, hair, look, rng, paint)
    tuft = tail_tip(skin, hair, look, rng)
    spots = [((0.190 - 0.010 * i, 0.03, -0.016 - 0.005 * row), (-0.4 - 0.2 * i, 1.0, 0.2 - 0.2 * row), 0.8 + 0.12 * i) for row in range(3) for i in range(4)]
    return {
        "mane": shuffled(guard, 6, rng),
        "tuft": shuffled(tuft, 6, rng),
        "dress": adorn(skin, rng),
        "whiskers": hair.whiskers(mongoose, spots, look["whiskers"], 0.11, 0.075),
    }


def adorn(skin, rng):
    surface, dressing = skin.surface, Dressing(skin)
    for x, back, gap in ((0.345, 0.55, 0.020), (0.325, 0.75, 0.024)):
        path = dressing.collar((x, 0, 0.435), back, gap, 60)
        path += 0.006 * np.stack([noise(path, 26, 15 + i, 2) for i in range(3)], 1)
        dressing.pin(plants.thorns(surface, path, rng, 0.0030, (0.010, 0.020)), np.eye(3), np.zeros(3), 1.0, True)
    path = dressing.collar((0.345, 0, 0.435), 0.55, 0.026, 60)
    for j in (27, 30, 33):
        dressing.pin(plants.fang(rng.uniform(0.026, 0.036)), np.eye(3), path[j])
    return join(dressing.parts)


if __name__ == "__main__":
    name = sys.argv[-1]
    build(mongoose, f"{name}_mongoose", LOOKS[name], flow, paint, dress)
