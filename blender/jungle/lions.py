import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import lion
import plants
from animal import comb, gather, noise, rows, to_segment
from breed import Dressing, Hair, build, facing, in_head, in_jaw, join, shuffled
from fields import mix, smooth, srgb
from lion import EYE, GAZE, head_frame, jaw_frame


LOOKS = {
    "pride": {
        "seed": 3,
        "base": "#a87642",
        "back": "#87592d",
        "pale": "#c79f6c",
        "white": "#dccbae",
        "beard": "#dccbae",
        "mane": ("#ab7238", "#7d4a20", "#33190c"),
        "tuft": "#1d130d",
        "strands": 17000,
        "length": 1.0,
        "ragged": 0.12,
        "lean": 0.0,
        "scarred": False,
        "whiskers": 0.92,
    },
    "outcast": {
        "seed": 11,
        "base": "#503a28",
        "back": "#2c1f17",
        "pale": "#64503b",
        "white": "#75644e",
        "beard": "#2a1f17",
        "mane": ("#3b281a", "#1c130d", "#0b0807"),
        "tuft": "#070505",
        "strands": 15000,
        "length": 1.06,
        "ragged": 0.21,
        "lean": 1.0,
        "scarred": True,
        "blind": "L",
        "dull": 1.0,
        "whiskers": 0.5,
    },
}

DROOP = ((0.17, 0.0), (0.23, 0.008), (0.29, 0.024), (0.345, 0.049))
LIPS = ((0.215, -0.126), (0.245, -0.120), (0.28, -0.107), (0.32, -0.093), (0.36, -0.083))
WHISKERS = [(0.336 - 0.0125 * i - 0.004 * (row % 2), -0.052 - 0.0095 * row - 0.0036 * i) for row in range(4) for i in range(6)]


def along(line, x):
    return np.interp(x, *np.transpose(line))


SCARS = [
    ((0.128, 0.040, 0.098), (0.226, 0.072, 0.004), 0.0060, 1),
    ((0.226, 0.072, 0.004), (0.262, 0.070, -0.022), 0.0044, 1),
    ((0.236, 0.010, 0.066), (0.305, 0.044, -0.008), 0.0028, -1),
    ((0.268, 0.004, 0.046), (0.326, 0.040, -0.020), 0.0024, -1),
    ((0.112, 0.082, 0.050), (0.150, 0.100, -0.030), 0.0030, -1),
]
CLAWED = [((-0.63 + 0.042 * i, 0.13, 0.92 - 0.012 * i), (-0.53 + 0.042 * i, 0.17, 0.70 - 0.01 * i), 0.0050, 1) for i in range(4)]
CLAWED += [((0.10 + 0.04 * i, 0.19, 0.92), (0.02 + 0.04 * i, 0.19, 0.74), 0.0045, -1) for i in range(3)]


def scars(p, n):
    head = head_frame()[1]
    mirror = np.where(p[:, 1:2] >= 0, 1.0, -1.0) * (0, 1, 0) + (1, 0, 1)
    inward = n * mirror
    wander = 0.0012 * noise(p, 45.0, 77, 2)
    mark = np.zeros(len(p))
    for points, normal, lines in ((in_head(lion, p), inward @ head, SCARS), (p * mirror, inward, CLAWED)):
        for a, b, wide, side in lines:
            a, b = np.array(a), np.array(b)
            _, t = to_segment(points, a, b)
            offset = points - a - t[:, None] * (b - a)
            depth = (offset * normal).sum(1)
            distance = np.linalg.norm(offset - depth[:, None] * normal, axis=1)
            taper = wide * (0.35 + 0.65 * np.sin(np.pi * np.clip(t, 0.02, 0.98)))
            here = (mirror[:, 1] == side) & (np.abs(depth) < 0.09)
            mark = np.maximum(mark, smooth(taper * 1.7, taper * 0.6, distance + wander) * here)
    return mark


def flow(p):
    h = in_head(lion, p)
    side = np.where(p[:, 1] >= 0, 1.0, -1.0)
    out = np.tile(np.array([-1.0, 0.0, -0.32]), (len(p), 1))
    leg = smooth(0.66, 0.5, p[:, 2])[:, None]
    out = mix(out, np.array([-0.12, 0, -1.0]), leg)
    paw = smooth(0.12, 0.07, p[:, 2])[:, None]
    out = mix(out, np.array([1.0, 0, -0.5]), paw)
    tail = smooth(-0.74, -0.82, p[:, 0])[:, None]
    out = mix(out, np.array([-0.35, 0, -1.0]), tail)
    head = smooth(0.80, 0.92, p[:, 0])[:, None]
    _, axes = head_frame()
    muzzle = np.stack([np.full(len(p), -1.0), side * (0.25 + 3 * h[:, 1]), 5 * (h[:, 2] - 0.0)], 1)
    out = mix(out, muzzle @ axes.T, head)
    return rows(out)


def tearful(eye, drop):
    p = np.stack([np.zeros(len(eye)), eye[:, 1], eye[:, 2]], 1)
    near = np.full(len(p), np.inf)
    for (a, wide), (b, narrow) in zip(drop, drop[1:]):
        distance, t = to_segment(p, np.array([0, *a]), np.array([0, *b]))
        near = np.minimum(near, distance / mix(wide, narrow, t))
    return smooth(1.25, 0.6, near) * smooth(-0.035, -0.02, eye[:, 0])


TEAR = [((-0.017, -0.001), 0.0062), ((-0.024, -0.010), 0.0060), ((-0.028, -0.022), 0.0040)]
CREASE = [((-0.028, -0.016), 0.0060), ((-0.035, -0.045), 0.0110), ((-0.034, -0.080), 0.0060)]


def coat(p, n, jawed, look):
    h, j = in_head(lion, p), in_jaw(lion, p)
    m = np.where(jawed[:, None] > 0.5, j, h)
    broad = noise(p, 5.0, look["seed"], 3)
    fine = noise(p, 42.0, look["seed"] + 5, 2)
    base, back, pale, white = (srgb(look[k]) for k in ("base", "back", "pale", "white"))
    head = smooth(0.80, 0.90, p[:, 0])
    body = 1 - head
    up = smooth(0.62, 1.04, p[:, 2] + 0.06 * broad)
    color = mix(pale, base, smooth(0.15, 0.62, up + 0.25 * smooth(0.10, 0.17, np.abs(p[:, 1])))[:, None])
    color = mix(color, back, (smooth(0.8, 1.05, up + 0.1 * n[:, 2]) * 0.75)[:, None])
    legs = smooth(0.62, 0.5, p[:, 2])
    outer = smooth(-0.4, 0.5, n[:, 1] * np.sign(p[:, 1]))
    color = mix(color, mix(pale, base, (0.35 + 0.5 * outer)[:, None]), (legs * 0.8)[:, None])
    color = mix(color, base * 0.92, (smooth(-0.76, -0.86, p[:, 0]))[:, None])
    level = h[:, 2] + along(DROOP, h[:, 0])
    line = along(LIPS, h[:, 0])
    top = smooth(-0.02, 0.05, level)
    face = mix(mix(pale, base, 0.45), mix(base, back, 0.45), top[:, None])
    bridge = smooth(0.036, 0.018, h[:, 1]) * smooth(0.17, 0.24, h[:, 0]) * top
    face = mix(face, back * 0.92, (bridge * 0.75)[:, None])
    pads = smooth(0.075, 0.035, np.linalg.norm((h - (0.315, 0.036, -0.078)) * (0.9, 1, 1), axis=1)) * (1 - jawed)
    face = mix(face, white, (pads * 0.62)[:, None])
    face = mix(face, white, (smooth(0.022, 0.006, np.abs(h[:, 2] - line - 0.012)) * smooth(0.27, 0.33, h[:, 0]) * (1 - jawed) * 0.6)[:, None])
    face = mix(face, white, (jawed * smooth(0.10, 0.24, j[:, 0]) * 0.7)[:, None])
    eye = (h - EYE) @ GAZE
    under = smooth(0.034, 0.018, np.linalg.norm((eye - (0.012, -0.001, -0.027)) * (0.9, 0.75, 1.3), axis=1))
    over = smooth(0.026, 0.012, np.linalg.norm((eye - (0.004, 0.002, 0.028)) * (0.8, 0.7, 1.4), axis=1))
    cream = white * (1.0, 0.90, 0.70)
    face = mix(face, cream, (under * 0.85 + over * 0.12)[:, None])
    face = mix(face, back * 0.6, (tearful(eye, CREASE) * 0.12)[:, None])
    color = mix(color, face, head[:, None])

    dark = srgb("#17100c")
    reach = np.linalg.norm(eye, axis=1)
    rim = smooth(0.0290, 0.0258, reach) * smooth(0.0, 0.006, eye[:, 0])
    tear = tearful(eye, TEAR)
    lash = smooth(0.0055, 0.002, np.abs(eye[:, 1] - 0.026 + 0.3 * eye[:, 2])) * smooth(0.012, 0.004, np.abs(eye[:, 2] + 0.002)) * (eye[:, 0] > -0.01)
    tip = 0.024 - 0.036 * smooth(0.040, 0.002, h[:, 1])
    nose = smooth(0.0425, 0.038, h[:, 1]) * smooth(0.336, 0.345, h[:, 0]) * smooth(tip - 0.004, tip + 0.003, level) * smooth(0.037, 0.032, level) * (1 - jawed)
    split = smooth(0.005, 0.002, h[:, 1]) * smooth(0.345, 0.355, h[:, 0]) * smooth(0.0, -0.01, level) * (1 - jawed)
    line_up = line + 0.006 * smooth(0.03, 0.012, h[:, 1])
    back_lip = smooth(0.31, 0.24, h[:, 0])
    down = smooth(-0.05, -0.55, (n @ head_frame()[1])[:, 2])
    lip_up = np.maximum(smooth(0.007, 0.002, np.abs(h[:, 2] - line_up)), down * smooth(line + 0.016, line + 0.007, h[:, 2])) * smooth(0.205, 0.235, h[:, 0]) * (1 - jawed)
    lip_low = smooth(0.016, 0.008, np.abs(j[:, 2] + 0.076 + 0.014 * back_lip) - 0.010 * back_lip) * smooth(0.17, 0.21, j[:, 0]) * jawed
    corner = smooth(0.03, 0.012, np.linalg.norm((h - (0.228, 0.064, -0.124)) * (1, 0.8, 1), axis=1))
    mouth = np.where(jawed > 0.5, smooth(-0.082, -0.074, j[:, 2]) * (j[:, 1] < 0.045) * smooth(0.312, 0.295, j[:, 0]), smooth(line, line + 0.008, h[:, 2]) * (h[:, 1] < 0.040) * (n @ head_frame()[1][:, 2] < -0.05)) * head * smooth(0.07, 0.10, h[:, 0]) * smooth(0.362, 0.345, h[:, 0])
    inner = smooth(0.05, 0.03, np.abs(m[:, 1]))
    spots = np.zeros(len(p))
    for x, z in WHISKERS:
        spots = np.maximum(spots, smooth(0.0046, 0.0024, np.hypot(h[:, 0] - x, h[:, 2] - z)))
    spots *= (h[:, 1] > 0.03) * (1 - jawed)
    ear_local = h - (0.0, 0.1, 0.112)
    ear = smooth(0.083, 0.063, np.linalg.norm(ear_local, axis=1)) * smooth(0.055, 0.075, h[:, 2])
    _, axes = head_frame()
    forward = (n * np.stack([np.ones(len(p)), np.where(p[:, 1] >= 0, 1, -1), np.ones(len(p))], 1)) @ axes
    ear_back = ear * smooth(-0.1, -0.5, forward[:, 0]) * smooth(0.092, 0.108, h[:, 2]) * smooth(0.166, 0.152, h[:, 2])
    ear_in = ear * smooth(0.1, 0.5, forward[:, 0])
    pads_sole = smooth(-0.55, -0.85, n[:, 2]) * smooth(0.035, 0.02, p[:, 2])

    color = color * (1 + 0.10 * broad + 0.09 * fine)[:, None]
    color = mix(color, dark, (ear_back * 0.85)[:, None])
    color = mix(color, pale * 0.8, (ear_in * 0.6)[:, None])
    color = mix(color, dark, (spots * 0.95)[:, None])
    color = mix(color, back * 0.35, (tear * mix(0.85, 0.3, smooth(-0.004, -0.018, eye[:, 2])))[:, None])
    color = mix(color, dark, np.maximum.reduce([rim * 0.95, lash * 0.8, split * 0.9, lip_up * 0.92, lip_low * 0.92, corner * 0.85])[:, None])
    local_n = n @ head_frame()[1]
    nose = nose * smooth(0.05, 0.4, local_n[:, 0])
    nostril = smooth(0.0105, 0.006, np.linalg.norm((h - (0.369, 0.021, -0.040)) * (0.5, 0.8, 1.2), axis=1))
    leather = mix(srgb("#8a5a49"), srgb("#3a211a"), np.clip(smooth(-0.5, 0.7, broad + fine * 0.8) * 0.6 + 0.6 * smooth(0.018, 0.034, h[:, 1]), 0, 1)[:, None])
    color = mix(color, leather, nose[:, None])
    color = mix(color, dark * 0.5, (nostril * nose)[:, None])
    color = mix(color, mix(srgb("#8c3f3a"), srgb("#4b1f1f"), smooth(0.30, 0.12, h[:, 0])[:, None]), (mouth * inner)[:, None])
    color = mix(color, srgb("#33241e"), pads_sole[:, None])

    cut = scars(p, n) * (1 - rim) if look["scarred"] else np.zeros(len(p))
    color = mix(color, mix(srgb("#2e1712"), srgb("#c08d7c"), smooth(0.45, 0.95, cut)[:, None]), smooth(0.0, 0.5, cut)[:, None])
    bare = np.maximum.reduce([cut * 0.75, nose, rim, split, lip_low * 0.9, lip_up * 0.7, mouth * inner, corner * 0.8, pads_sole])
    length = mix(0.62, 0.30, head)
    length = mix(length, 0.13, smooth(0.16, 0.30, h[:, 0]) * head)
    length = mix(length, 0.12, smooth(0.045, 0.028, reach) * head)
    length = mix(length, 0.38, legs * body)
    length = mix(length, 0.28, smooth(0.16, 0.08, p[:, 2]))
    length = mix(length, 0.95, smooth(0.64, 0.56, p[:, 2]) * smooth(0.10, 0.05, np.abs(p[:, 1])) * smooth(-0.45, -0.2, p[:, 0]) * body)
    length = mix(length, 0.75, ear_in)
    length = length * (1 - bare) * (1 + 0.15 * broad)
    if "mane" in look:
        root = mix(srgb(look["mane"][1]), srgb(look["mane"][2]), smooth(0.9, 0.5, p[:, 0])[:, None]) * 0.5
        color = mix(color, root, (mane_area(p) * 0.9)[:, None])
    return np.clip(color, 0, 1), np.clip(length, 0, 1), bare


def mane_area(p):
    h = in_head(lion, p)
    wide = np.abs(p[:, 1])
    behind = smooth(0.090, 0.050, h[:, 0] - 0.75 * np.clip(0.01 - h[:, 2], 0, 0.11) - 0.10 * np.maximum(0.05 - h[:, 1], 0))
    ragged = 0.03 * noise(p, 9.0, 41, 2)
    back = smooth(0.27, 0.36, p[:, 0] + ragged - 0.10 * smooth(0.95, 0.8, p[:, 2]))
    low = smooth(0.60, 0.68, p[:, 2])
    leg = 1 - smooth(0.115, 0.135, wide) * smooth(0.84, 0.76, p[:, 2])
    return behind * back * low * leg


def mane_flow(p):
    side = np.where(p[:, 1] >= 0, 1.0, -1.0)
    crown = smooth(1.18, 1.30, p[:, 2]) * smooth(0.10, 0.04, np.abs(p[:, 1]))
    chest = smooth(0.12, 0.04, np.abs(p[:, 1])) * smooth(1.05, 0.95, p[:, 2])
    out = np.stack([np.full(len(p), -0.62), side * 0.30, np.full(len(p), -0.80)], 1)
    out = mix(out, np.stack([np.full(len(p), -1.0), side * 0.42, np.full(len(p), 0.10)], 1), crown[:, None])
    out = mix(out, np.stack([np.full(len(p), 0.05), side * 0.12, np.full(len(p), -1.0)], 1), chest[:, None])
    return rows(out)


def grow_mane(skin, hair, look, rng):
    surface = skin.surface
    palette = [srgb(c) for c in look["mane"]]

    count = look["strands"]
    roots, weights = skin.scatter(lambda q: mane_area(q) ** 1.2 * (1 + 1.6 * smooth(0.80, 0.9, q[:, 0])), count, rng)
    normal = surface.slope(roots)
    h = in_head(lion, roots)
    toward = smooth(0.62, 0.95, roots[:, 0] + 0.10 * (roots[:, 2] - 1.0))
    crown = smooth(1.24, 1.32, roots[:, 2])
    hem = smooth(0.92, 0.66, roots[:, 2])
    length = mix(0.235, 0.165, toward) * (1 - 0.42 * crown) * (1 - 0.42 * hem) * mix(0.55, 1.0, smooth(0.0, 0.6, mane_area(roots)))
    length = length * look["length"] * (1 - 4.0 * look["ragged"] * rng.random(count) ** 1.7 + look["ragged"] * rng.random(count))
    cheek = smooth(0.80, 0.90, roots[:, 0]) * smooth(0.04, 0.09, np.abs(roots[:, 1]))
    lift = rng.uniform(0.004, 1.0, count) ** 1.2 * (mix(0.085, 0.06, toward) + 0.03 * cheek)
    start = normal * 0.75 + mane_flow(roots) * 0.8 + rng.normal(0, 0.16, (count, 3))
    paths = comb(surface, roots - normal * 0.003, start, mane_flow, length, lift, 7, rng.uniform(0.12, 0.38, count), rng, 0.13)
    paths, owner = gather(paths, count // 22, 0.72, rng)
    tone = np.clip(1.05 - toward - 0.2 * (h[:, 2] > 0) + 0.12 * noise(roots, 11, 8, 2) + rng.normal(0, 0.07, count) + 0.17 * np.sin(owner * 12.9898), 0, 1)
    color = np.where(tone[:, None] < 0.5, mix(palette[0], palette[1], (tone * 2)[:, None]), mix(palette[1], palette[2], (tone * 2 - 1)[:, None]))
    color = color * rng.uniform(0.72, 1.28, (count, 1))
    t = np.linspace(0, 1, 8)
    shade = (0.42 + 0.58 * smooth(0.0, 0.55, t))[None, :, None] * mix(0.55, 1.0, np.clip(lift / 0.045, 0, 1))[:, None, None]
    sun = (0.22 * smooth(0.55, 1.0, t))[None, :, None]
    colors = color[:, None] * shade * (1 - sun) + palette[0] * 1.15 * sun
    widths = rng.uniform(0.45, 1.0, (count, 1)) * (np.sin(np.pi * np.clip(t * 0.80 + 0.2, 0, 1)) ** 0.6)[None]
    return hair.grow(weights, paths, colors, widths * 0.62, 0.55)


def grow_tufts(skin, hair, look, rng):
    surface = skin.surface
    chin_origin, chin_axes = jaw_frame()
    chin = chin_origin + chin_axes @ np.array([0.315, 0, -0.146])
    n = 900
    roots, weights = skin.scatter(lambda q: smooth(0.062, 0.02, np.linalg.norm((q - chin) * (0.8, 1, 1), axis=1)), n, rng)
    normal = surface.slope(roots)
    fall = rows(chin_axes @ np.array([-0.45, 0, -1.0]))
    paths = comb(surface, roots, normal * 0.5 + fall, lambda q: np.tile(fall, (len(q), 1)), rng.uniform(0.012, 0.036, n), rng.uniform(0, 0.012, n), 5, np.full(n, 0.1), rng, 0.06)
    paths, _ = gather(paths, 40, 0.6, rng)
    beard = mix(srgb(look["beard"]), srgb(look["base"]), rng.uniform(0.0, 0.7, (n, 1))) * 0.8
    chin_hair = hair.grow(weights, paths, beard[:, None].repeat(6, 1), rng.uniform(0.2, 0.42, (n, 1)) * np.linspace(1, 0.15, 6)[None])

    end = np.array(lion.TAIL[-1])
    n = 1300
    roots, weights = skin.scatter(lambda q: smooth(0.13, 0.02, np.linalg.norm(q - end, axis=1)), n, rng)
    normal = surface.slope(roots)
    along = rows(np.array(lion.TAIL[-1]) - np.array(lion.TAIL[-2]))
    paths = comb(surface, roots, normal * 0.35 + along + rng.normal(0, 0.1, (n, 3)), lambda q: np.tile(along, (len(q), 1)), rng.uniform(0.06, 0.13, n), rng.uniform(0, 0.02, n), 5, np.full(n, 0.05), rng, 0.05)
    paths, _ = gather(paths, 50, 0.6, rng)
    colors = (srgb(look["tuft"]) * rng.uniform(0.6, 1.6, (n, 1)))[:, None].repeat(6, 1)
    tuft = hair.grow(weights, paths, colors, rng.uniform(0.35, 0.7, (n, 1)) * np.linspace(1, 0.15, 6)[None])
    return join([chin_hair, tuft])


def dress(skin, look, rng, mane=grow_mane, adornment=None):
    hair = Hair(skin, rng)
    strands = mane(skin, hair, look, rng)
    tufts = grow_tufts(skin, hair, look, rng)
    spots = [
        ((x, 0.075, z), (-0.35 - 0.16 * (i % 6), 1.0, 0.10 - 0.16 * (i // 6)), 0.8 + 0.1 * (i % 6))
        for i, (x, z) in enumerate(WHISKERS)
        if i % 6 < 5
    ]
    return {
        "mane": shuffled(strands, 8, rng),
        "tuft": shuffled(tufts, 6, rng),
        "dress": (adornment or adorn)(skin, look, rng),
        "whiskers": hair.whiskers(lion, spots, look["whiskers"] * 0.85, 0.16, 0.145),
    }


def adorn(skin, look, rng):
    surface, dressing = skin.surface, Dressing(skin)
    if look["scarred"]:
        for x, back, gap in ((0.61, 0.5, 0.062), (0.55, 0.7, 0.078), (0.50, 0.95, 0.07)):
            path = dressing.collar((x, 0, 1.06), back, gap)
            path += 0.017 * np.stack([noise(path, 11, 15 + i, 2) for i in range(3)], 1)
            dressing.pin(plants.thorns(surface, path, rng), np.eye(3), np.zeros(3), 1.0, True)
            for _ in range(5):
                j = int(rng.integers(4, len(path) - 4))
                out = surface.slope(path[j : j + 1], 5)[0]
                if out[2] <= 0.55:
                    dressing.pin(plants.fang(rng.uniform(0.035, 0.06)), np.eye(3), path[j] + out * 0.012)
        return join(dressing.parts)
    for x, back, gap, leaves, blooms in ((0.60, 0.5, 0.075, 46, 9), (0.52, 0.75, 0.085, 34, 4)):
        path = dressing.collar((x, 0, 1.06), back, gap)
        path += 0.008 * np.stack([noise(path, 14, 5 + i, 1) for i in range(3)], 1)
        dressing.pin(plants.garland(surface, path, leaves, rng), np.eye(3), np.zeros(3), 1.0, True)
        for i in range(blooms):
            j = int(len(path) * (0.06 + 0.88 * rng.random()))
            out = surface.slope(path[j : j + 1], 5)[0]
            flower = plants.marigold(rng, 1, 0.035) if i % 3 else plants.orchid(rng, 3, 0.11, 0)
            dressing.pin(flower, facing(out), path[j] - out * 0.012, rng.uniform(0.62, 0.95) if i % 3 else 0.62)
    return join(dressing.parts)


if __name__ == "__main__":
    name = sys.argv[-1]
    build(lion, f"{name}_lion", LOOKS[name], flow, coat, dress)
