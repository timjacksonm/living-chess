import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import mandrill
import plants
from animal import comb, gather, noise, rows, to_segment
from breed import Dressing, Hair, build, facing, in_head, in_jaw, join, painted, shuffled
from fields import mix, smooth, srgb
from mandrill import EYE, EYE_RADIUS, FINGERS, GAZE, HEAD, JOINTS, SWELL, head_frame, jaw_frame, ridge

LOOKS = {
    "pride": {
        "seed": 61,
        "lean": 0.0,
        "coat": "#4d4531",
        "back": "#2a261d",
        "flank": "#56524a",
        "belly": "#bfb193",
        "tick": "#a08646",
        "cape": "#d2c3a0",
        "beard": ("#e0942a", "#edc06a"),
        "lips": "#ebe5d6",
        "skin": "#2c2424",
        "blue": "#6f9fd2",
        "deep": "#22365e",
        "red": "#c01f2f",
        "rump": "#8f86c9",
        "strands": 13000,
        "scarred": False,
        "whiskers": 0.55,
    },
    "outcast": {
        "seed": 67,
        "lean": 1.0,
        "coat": "#29231c",
        "back": "#12100d",
        "flank": "#2f2b27",
        "belly": "#4b443a",
        "tick": "#5c4a30",
        "cape": "#5f574a",
        "beard": ("#5a2a12", "#7c4a22"),
        "lips": "#8b8476",
        "skin": "#171212",
        "blue": "#44607f",
        "deep": "#101a2b",
        "red": "#7a0f18",
        "rump": "#4b465f",
        "strands": 9500,
        "scarred": True,
        "dull": 0.7,
        "whiskers": 0.4,
    },
}

SCARS = [
    ((0.075, 0.020, 0.100), (0.125, 0.052, 0.030), 0.0042, -1),
    ((0.125, 0.052, 0.030), (0.170, 0.064, -0.010), 0.0036, -1),
    ((0.180, 0.002, 0.040), (0.235, 0.040, 0.012), 0.0030, 1),
    ((0.050, 0.060, 0.050), (0.090, 0.075, -0.020), 0.0034, 1),
]


def heads(p):
    return smooth(0.395, 0.455, p[:, 0]) * smooth(0.66, 0.73, p[:, 2])


def flow(p):
    h = in_head(mandrill, p)
    side = np.where(p[:, 1] >= 0, 1.0, -1.0)
    out = np.tile(np.array([-0.9, 0.0, -0.55]), (len(p), 1))
    out = mix(out, np.array([-0.30, 0, -1.0]), smooth(0.55, 0.42, p[:, 2])[:, None])
    out = mix(out, np.array([1.0, 0, -0.35]), smooth(0.075, 0.045, p[:, 2])[:, None])
    out = mix(out, np.array([-0.5, 0, 0.8]), (smooth(-0.43, -0.455, p[:, 0]) * smooth(0.68, 0.71, p[:, 2]))[:, None])
    muzzle = np.stack([np.full(len(p), -1.0), side * (0.25 + 3 * h[:, 1]), 2.5 * h[:, 2]], 1) @ head_frame()[1].T
    return rows(mix(out, muzzle, heads(p)[:, None]))


def swell(h):
    a, b = SWELL
    away, t = to_segment(h, a, b)
    middle = a + t[:, None] * (b - a)
    turn = np.arctan2(h[:, 2] - middle[:, 2], h[:, 1] - middle[:, 1])
    return away, t, turn


def paint(p, n, jawed, look):
    h, j = in_head(mandrill, p), in_jaw(mandrill, p)
    axes = head_frame()[1]
    mirror = np.where(p[:, 1:2] >= 0, 1.0, -1.0) * (0, 1, 0) + (1, 0, 1)
    local = (n * mirror) @ axes
    seed = look["seed"]
    broad, fine, grain = noise(p, 7.0, seed, 3), noise(p, 120.0, seed + 5, 2), noise(p, 320.0, seed + 8, 2)
    tone = {k: srgb(look[k]) for k in ("coat", "back", "flank", "belly", "tick", "cape", "lips", "skin", "blue", "deep", "red", "rump")}
    head, upper = heads(p), 1 - jawed
    x, y, z = p[:, 0], np.abs(p[:, 1]), p[:, 2]
    under = smooth(0.1, -0.6, n[:, 2]) * smooth(0.10, 0.05, y)
    inside = smooth(0.0, -0.6, n[:, 1] * mirror[:, 1])
    limbs = smooth(0.46, 0.36, z)
    color = painted(
        tone["coat"] * np.ones((len(p), 1)),
        (tone["back"], smooth(0.66, 0.78, z + 0.02 * broad) * 0.8),
        (tone["flank"], smooth(0.66, 0.54, z + 0.03 * broad) * (1 - limbs) * smooth(0.25, 0.10, x) * 0.7),
        (tone["back"], limbs * 0.35 + smooth(0.16, 0.08, z) * 0.35),
        (tone["belly"], np.clip(under + inside * 0.55 * smooth(0.25, 0.45, z), 0, 1) * 0.9),
        (tone["tick"], smooth(0.1, 0.6, fine) * 0.32),
    )
    crown = smooth(-0.02, 0.06, h[:, 2])
    fur = painted(
        tone["coat"] * np.ones((len(p), 1)),
        (tone["back"], crown * 0.45),
        (tone["tick"], (0.30 + 0.35 * smooth(0.0, 0.6, fine)) * smooth(0.10, 0.04, h[:, 0])),
        (tone["cape"], smooth(0.03, -0.06, h[:, 0]) * smooth(0.02, -0.05, h[:, 2]) * 0.6),
        (srgb(look["beard"][0]), jawed * smooth(0.03, 0.10, j[:, 0]) * 0.8),
    )
    color = mix(color, fur, head[:, None])

    away, t, turn = swell(h)
    puffed = smooth(0.0345, 0.0295, away) * smooth(-0.95, -0.70, turn) * smooth(0.0, 0.05, t) * smooth(1.0, 0.93, t) * smooth(0.0125, 0.0185, h[:, 1] + 0.006 * (1 - t))
    groove = (0.5 + 0.5 * np.cos(2 * np.pi * ridge(turn, t))) ** 1.9 * smooth(-0.95, -0.55, turn) * smooth(2.4, 2.0, turn)
    strip = smooth(0.0185, 0.0135, h[:, 1] - 0.010 * smooth(0.20, 0.28, h[:, 0])) * smooth(0.098, 0.122, h[:, 0]) * smooth(-0.02, 0.0, h[:, 2])
    snout = smooth(0.250, 0.268, h[:, 0] + 0.004 * broad) * smooth(-0.040, -0.026, h[:, 2]) * smooth(0.044, 0.034, h[:, 1])
    red = np.maximum(strip, snout) * upper
    eye = (h - EYE) @ GAZE
    reach = np.linalg.norm(eye, axis=1)
    socket = smooth(3.0 * EYE_RADIUS, 2.1 * EYE_RADIUS, reach + 0.004 * broad) * smooth(0.074, 0.066, h[:, 2])
    muzzle = smooth(0.112, 0.135, h[:, 0]) * smooth(-0.036, -0.018, h[:, 2])
    rim = smooth(1.42 * EYE_RADIUS, 1.22 * EYE_RADIUS, reach) * smooth(0.0, 0.003, eye[:, 0])
    lid = smooth(2.0 * EYE_RADIUS, 1.5 * EYE_RADIUS, reach) * smooth(0.002, 0.010, eye[:, 2])
    nostril = smooth(0.0125, 0.0080, np.linalg.norm((h - (0.3125, 0.0128, -0.0070)) * (0.7, 1.2, 0.95), axis=1)) * upper
    lip_up = smooth(0.0065, 0.0025, np.abs(h[:, 2] + 0.0625)) * smooth(0.135, 0.165, h[:, 0]) * upper
    lip_low = smooth(0.0085, 0.0045, np.abs(j[:, 2] + 0.0590)) * smooth(0.12, 0.16, j[:, 0]) * jawed
    inner = np.where(
        jawed > 0.5,
        smooth(-0.066, -0.061, j[:, 2]) * (j[:, 1] < 0.034) * smooth(0.262, 0.245, j[:, 0]),
        smooth(-0.066, -0.060, h[:, 2]) * (h[:, 1] < 0.034) * (local[:, 2] < -0.1) * smooth(0.290, 0.275, h[:, 0]),
    ) * head * smooth(0.055, 0.080, h[:, 0])
    ears = smooth(0.042, 0.034, np.linalg.norm(h - (-0.022, 0.094, 0.026), axis=1)) * smooth(0.078, 0.086, h[:, 1])
    pale_lips = np.maximum(smooth(-0.026, -0.042, h[:, 2]) * smooth(0.150, 0.205, h[:, 0]) * upper, jawed * smooth(0.150, 0.210, j[:, 0]) * smooth(-0.115, -0.090, j[:, 2]))

    hands = smooth(0.090, 0.060, z) * smooth(0.18, 0.21, x) + smooth(0.070, 0.045, z) * smooth(0.0, -0.05, x)
    knuckles = smooth(0.35, 0.8, 0.5 + 0.5 * np.sin(2 * np.pi * x / 0.0105)) * hands
    soles = smooth(-0.45, -0.75, n[:, 2]) * smooth(0.040, 0.025, z)
    seat = smooth(-0.392, -0.418, x + 0.006 * broad) * smooth(0.500, 0.540, z) * smooth(0.690, 0.655, z) * smooth(0.100, 0.080, y)
    center = smooth(0.030, 0.012, y + 0.006 * broad)

    glow = 0.55 + 0.45 * smooth(-0.2, 0.8, local[:, 2])
    cheek = mix(tone["blue"] * glow[:, None], tone["deep"] * np.ones((len(p), 1)), (groove * 0.92)[:, None])
    color = painted(
        color,
        (tone["skin"], np.maximum(socket, muzzle * upper) * head),
        (cheek, puffed * upper),
        (tone["lips"], pale_lips * head * 0.75),
        (tone["red"] * (0.86 + 0.20 * broad + 0.16 * grain)[:, None], red),
        (srgb("#6d5058"), lid * 0.45 * head),
        (tone["skin"] * 0.5, np.maximum.reduce([rim, nostril, lip_up * 0.8, lip_low * 0.8]) * head),
        (srgb("#7d3a3a"), inner),
        (srgb("#a07468") if not look["scarred"] else srgb("#55403a"), ears * 0.8),
        (tone["skin"] * 1.15, hands * (0.75 + 0.2 * knuckles)),
        (tone["skin"] * 1.5, soles),
        (tone["rump"], seat),
        (tone["red"], seat * center * 0.75),
    )
    bare = np.maximum.reduce([puffed * upper, red, socket * head * 0.92, rim, nostril, lip_up * 0.8, lip_low * 0.8, inner, ears * 0.85, hands * 0.80, soles, seat, muzzle * upper * head * 0.8])
    relief = 0.62 + 0.10 * grain + 0.06 * fine
    relief = relief - 0.50 * groove * puffed
    relief = relief - 0.10 * smooth(0.3, 0.8, noise(h * (0.5, 1, 1), 150.0, seed + 12, 2)) * red
    relief = relief - 0.22 * knuckles
    ring = smooth(0.5, 0.95, 0.5 + 0.5 * np.sin(reach / EYE_RADIUS * 8.5)) * smooth(3.0 * EYE_RADIUS, 2.0 * EYE_RADIUS, reach) * smooth(1.3 * EYE_RADIUS, 1.5 * EYE_RADIUS, reach)
    relief = relief - 0.26 * ring * head
    color = color * (1 + 0.08 * broad + 0.10 * fine * (1 - 0.6 * bare))[:, None]
    if look["scarred"]:
        scar = np.zeros(len(p))
        for a, b, width, side in SCARS:
            near, along = to_segment(h, np.array(a), np.array(b))
            here = (mirror[:, 1] == side) * np.sin(np.pi * np.clip(along, 0.03, 0.97)) ** 0.4
            scar = np.maximum(scar, smooth(width * 2.4, width * 0.9, near + 0.0012 * noise(p, 60.0, 7, 1)) * here)
        scar = scar * (1 - rim)
        color = mix(color, srgb("#a8776c"), (scar * 0.75)[:, None])
        bare = np.maximum(bare, scar * 0.9)
        relief = relief + 0.2 * scar

    length = mix(0.66, 0.90, smooth(0.0, 0.25, x) * smooth(0.45, 0.60, z))
    length = mix(length, 0.95, smooth(0.52, 0.44, z) * smooth(0.10, 0.05, y) * smooth(0.30, 0.42, z))
    length = mix(length, 0.50, limbs)
    length = mix(length, 0.26, smooth(0.18, 0.09, z))
    length = mix(length, 0.55, head)
    length = mix(length, 0.20, smooth(0.060, 0.105, h[:, 0]) * head)
    length = mix(length, 0.12, smooth(0.13, 0.17, h[:, 0]) * head * upper)
    length = np.clip(length * (1 - bare) * (1 + 0.15 * broad), 0, 1)
    return np.clip(color, 0, 1), length, bare, np.clip(relief, 0, 1)


def cape_area(q):
    h = in_head(mandrill, q)
    wide = np.abs(q[:, 1])
    face = smooth(0.066, 0.030, h[:, 0] + 0.30 * np.maximum(h[:, 2] - 0.03, 0) - 0.18 * np.maximum(-h[:, 2], 0))
    back = smooth(-0.14, 0.12, q[:, 0] + 0.03 * noise(q, 9.0, 41, 2))
    arm = 1 - smooth(0.105, 0.135, wide) * smooth(0.56, 0.48, q[:, 2])
    return face * back * smooth(0.42, 0.52, q[:, 2]) * arm


def cape_flow(q):
    h = in_head(mandrill, q)
    side = np.where(q[:, 1] >= 0, 1.0, -1.0)
    wide = np.abs(q[:, 1])
    out = np.stack([np.full(len(q), -0.75), side * 0.18, np.full(len(q), -0.72)], 1)
    chest = smooth(0.09, 0.03, wide) * smooth(0.68, 0.58, q[:, 2])
    out = mix(out, np.stack([np.full(len(q), 0.0), side * 0.05, np.full(len(q), -1.0)], 1), chest[:, None])
    crest = smooth(0.05, 0.09, h[:, 2]) * smooth(-0.13, -0.08, h[:, 0])
    peak = np.stack([np.full(len(q), -0.85), -side * 0.9 * smooth(0.0, 0.06, wide), np.full(len(q), 0.75)], 1)
    out = mix(out, peak, crest[:, None])
    cheek = smooth(0.05, 0.08, wide) * smooth(0.40, 0.47, q[:, 0]) * smooth(0.90, 0.82, q[:, 2])
    out = mix(out, np.stack([np.full(len(q), -0.70), side * 0.40, np.full(len(q), -0.70)], 1), cheek[:, None])
    return rows(out)


def grow_cape(skin, hair, look, rng):
    surface, count = skin.surface, look["strands"]
    roots, weights = skin.scatter(lambda q: cape_area(q) ** 1.1 * (1 + 1.3 * heads(q)), count, rng)
    normal, h = surface.slope(roots), in_head(mandrill, roots)
    head = heads(roots)
    crest = smooth(0.05, 0.09, h[:, 2]) * head
    shoulder = smooth(0.34, 0.20, roots[:, 0]) * smooth(0.60, 0.72, roots[:, 2])
    length = mix(0.115, 0.070, head) * mix(1.0, 1.25, shoulder) * mix(1.0, 1.05, crest)
    length = length * mix(0.55, 1.0, smooth(0.0, 0.6, cape_area(roots))) * rng.uniform(0.65, 1.2, count)
    lift = rng.uniform(0.01, 1.0, count) ** 1.2 * mix(0.044, 0.026, head) + crest * 0.018
    start = normal * mix(0.55, 0.95, head)[:, None] + cape_flow(roots) * 0.8 + rng.normal(0, 0.14, (count, 3))
    paths = comb(surface, roots - normal * 0.002, start, cape_flow, length, lift, 6, rng.uniform(0.05, 0.25, count) * (1 - crest), rng, 0.08)
    paths, _ = gather(paths, count // 14, 0.55, rng)
    broad = noise(roots, 12.0, look["seed"] + 20, 2)
    pale = smooth(0.425, 0.365, roots[:, 0] + 0.02 * broad) * smooth(0.250, 0.315, roots[:, 0] + 0.03 * broad)
    chest = smooth(0.70, 0.58, roots[:, 2]) * smooth(0.12, 0.06, np.abs(roots[:, 1]))
    gold = smooth(0.84, 0.74, roots[:, 2] + 0.02 * broad) * smooth(0.37, 0.43, roots[:, 0])
    color = painted(
        srgb(look["coat"]) * np.ones((count, 1)),
        (srgb(look["back"]), np.clip(crest * 0.45 + smooth(0.18, 0.05, roots[:, 0]) * 0.6 + rng.normal(0, 0.08, count), 0, 1)),
        (srgb(look["cape"]), np.clip(pale * 0.85 + rng.normal(0, 0.06, count), 0, 1)),
        (srgb(look["belly"]), chest * 0.85),
        (srgb(look["beard"][1]), np.clip(gold * 0.8, 0, 1)),
    ) * rng.uniform(0.75, 1.22, (count, 1))
    t = np.linspace(0, 1, 7)
    colors = color[:, None] * (0.40 + 0.60 * smooth(0.0, 0.5, t))[None, :, None]
    bands = smooth(0.20, 0.08, np.abs((t[None] * 3.0 + rng.random((count, 1))) % 1.0 - 0.5)) * (1 - pale)[:, None] * (1 - gold)[:, None] * (1 - chest)[:, None]
    colors = mix(colors, srgb(look["tick"]) * np.ones((count, 7, 3)), (bands * 0.50)[..., None])
    widths = rng.uniform(0.20, 0.38, (count, 1)) * (np.sin(np.pi * np.clip(t * 0.8 + 0.2, 0, 1)) ** 0.6)[None]
    return hair.grow(weights, paths, colors, widths, 0.5)


def grow_beard(skin, hair, look, rng):
    surface = skin.surface
    origin, axes = jaw_frame()
    chin = origin + axes @ np.array([0.215, 0, -0.112])
    throat = origin + axes @ np.array([0.080, 0, -0.112])
    n = 2300

    def where(q):
        away, t = to_segment(q, throat, chin)
        return smooth(0.062, 0.022, away) * (0.4 + 0.6 * t)

    roots, weights = skin.scatter(where, n, rng)
    side = np.sign(roots[:, 1:2]) * (0, 1, 0)
    fall = rows(np.array([-0.30, 0, -1.0])[None])[0]
    _, t = to_segment(roots, throat, chin)
    long = mix(0.075, 0.145, t) * rng.uniform(0.6, 1.15, n)
    paths = comb(surface, roots, surface.slope(roots) * 0.6 + fall, lambda q: np.tile(fall, (len(q), 1)) - 1.8 * q * (0, 1, 0), long, rng.uniform(0, 0.012, n), 6, np.full(n, 0.15), rng, 0.05)
    paths, _ = gather(paths, 70, 0.6, rng)
    root, tip = (srgb(c) for c in look["beard"])
    s = np.linspace(0, 1, 7)[None, :, None]
    gold = (root * (0.55 + 0.45 * s) * (1 - s) + tip * s) * rng.uniform(0.78, 1.2, (n, 1, 1))
    beard = hair.grow(weights, paths, gold, rng.uniform(0.24, 0.44, (n, 1)) * np.linspace(1, 0.2, 7)[None])

    n = 1500

    def lips(q):
        h, j = in_head(mandrill, q), in_jaw(mandrill, q)
        above = smooth(-0.028, -0.040, h[:, 2]) * smooth(-0.074, -0.066, h[:, 2]) * smooth(0.150, 0.200, h[:, 0]) * (h[:, 1] > 0.016)
        below = smooth(-0.112, -0.098, j[:, 2]) * smooth(-0.064, -0.070, j[:, 2]) * smooth(0.160, 0.205, j[:, 0]) * (j[:, 1] > 0.006)
        return np.maximum(above, below)

    roots, weights = skin.scatter(lips, n, rng)
    side = np.where(roots[:, 1:2] >= 0, 1.0, -1.0)
    drift = lambda q: rows(np.concatenate([np.full((len(q), 1), -0.45), np.where(q[:, 1:2] >= 0, 0.75, -0.75), np.full((len(q), 1), -0.55)], 1))
    paths = comb(surface, roots, surface.slope(roots) * 0.8 + drift(roots) * 0.7 + rng.normal(0, 0.16, (n, 3)), drift, rng.uniform(0.014, 0.040, n), rng.uniform(0, 0.016, n), 6, np.full(n, 0.2), rng, 0.06)
    white = (srgb(look["lips"]) * rng.uniform(0.75, 1.1, (n, 1)))[:, None].repeat(7, 1)
    moustache = hair.grow(weights, paths, white, rng.uniform(0.14, 0.24, (n, 1)) * np.linspace(1, 0.2, 7)[None])
    return join([beard, moustache])


def adorn(skin, look, rng):
    surface, dressing = skin.surface, Dressing(skin)
    middle = (0.335, 0, 0.745)
    if look["scarred"]:
        for lean, gap in ((0.75, 0.042), (0.95, 0.052), (1.2, 0.046)):
            path = dressing.collar(middle, lean, gap, 80)
            path += 0.012 * np.stack([noise(path, 14, 15 + i, 2) for i in range(3)], 1)
            dressing.pin(plants.thorns(surface, path, rng, 0.0046, (0.013, 0.028)), np.eye(3), np.zeros(3), 1.0, True)
            for _ in range(4):
                spot = int(rng.integers(26, 54))
                dressing.pin(plants.fang(rng.uniform(0.032, 0.052)), np.eye(3), path[spot] + surface.slope(path[spot : spot + 1], 5)[0] * 0.010)
        return join(dressing.parts)
    for lean, gap, leaves, blooms in ((0.85, 0.046, 44, 11), (1.15, 0.052, 30, 0)):
        path = dressing.collar(middle, lean, gap, 80)
        path += 0.006 * np.stack([noise(path, 16, 5 + i, 1) for i in range(3)], 1)
        dressing.pin(plants.garland(surface, path, leaves, rng, (0.030, 0.052), 0.0038), np.eye(3), np.zeros(3), 1.0, True)
        for i in range(blooms):
            spot = int(len(path) * (0.05 + 0.90 * (i + 0.4 * rng.random()) / blooms))
            out = surface.slope(path[spot : spot + 1], 5)[0]
            flower = plants.orchid(rng, 3, 0.085, 0) if i % 4 == 1 else plants.marigold(rng, 1, 0.030)
            dressing.pin(flower, facing(out), path[spot] - out * 0.010, 0.62 if i % 4 == 1 else rng.uniform(0.62, 0.9))
    origin, axes = head_frame()
    for back, y, z, size in ((0.004, 0.082, 0.058, 0.62), (-0.030, 0.084, 0.070, 0.50), (-0.050, 0.088, 0.048, 0.42)):
        spot = (origin + axes @ np.array([back, y, z]))[None]
        for _ in range(6):
            spot = spot - surface.slope(spot, 5) * surface.distance(spot)[:, None]
        out = surface.slope(spot, 5)[0]
        dressing.pin(plants.marigold(rng, 1, 0.030), facing(out), spot[0] + out * 0.012, size)
        for _ in range(2):
            lean = rows((out + rng.normal(0, 0.5, 3))[None])[0]
            dressing.pin(plants.fallen_leaf(rng, "young", 0.10), facing(lean), spot[0] + out * 0.016, 0.62)
    return join(dressing.parts)


def dress(skin, look, rng):
    hair = Hair(skin, rng)
    spots = [((0.074 + 0.004 * i, 0.012 + 0.010 * i, 0.098 - 0.004 * i), (0.5, 0.15 * i - 0.1, 1.0), 0.8 + 0.15 * (i % 3)) for i in range(5)]
    spots += [((0.255 - 0.014 * i, 0.034 + 0.002 * i, -0.036 - 0.004 * i), (0.1 - 0.2 * i, 1.0, 0.1 - 0.1 * i), 0.9 + 0.1 * i) for i in range(5)]
    return {
        "mane": shuffled(grow_cape(skin, hair, look, rng), 7, rng),
        "tuft": shuffled(grow_beard(skin, hair, look, rng), 7, rng),
        "dress": adorn(skin, look, rng),
        "whiskers": hair.whiskers(mandrill, spots, look["whiskers"], 0.12, 0.055),
    }


if __name__ == "__main__":
    name = sys.argv[-1]
    build(mandrill, f"{name}_mandrill", LOOKS[name], flow, paint, dress)
