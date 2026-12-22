import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import elephant
import plants
from animal import cells, comb, noise, rows, to_segment
from breed import Dressing, Hair, build, facing, in_head, in_jaw, join, painted, shuffled
from elephant import EAR_AXES, EAR_MIDDLE, EYE, EYE_RADIUS, GAZE, HEAD, JOINTS, TAIL, TRUNK, head_frame, trunk_path
from fields import mix, smooth, srgb

LOOKS = {
    "pride": {
        "seed": 41,
        "lean": 0.1,
        "hide": "#7a6d5f",
        "shade": "#51463d",
        "dust": "#ab8f6e",
        "crack": "#2a221d",
        "pink": "#a8776a",
        "nail": "#b7a287",
        "hair": "#3a2a20",
        "mud": 0.0,
        "scarred": False,
        "broken": None,
        "whiskers": 0.12,
    },
    "outcast": {
        "seed": 47,
        "lean": 1.0,
        "hide": "#3b3633",
        "shade": "#262220",
        "dust": "#57493c",
        "crack": "#0e0b0a",
        "pink": "#5f423c",
        "nail": "#564a3e",
        "hair": "#0d0a08",
        "mud": 1.0,
        "scarred": True,
        "broken": "R",
        "dull": 0.8,
        "whiskers": 0.08,
    },
}

SCARS = [
    ((-0.30, 0.40, 1.28), (-0.02, 0.42, 1.12), 0.010),
    ((-0.26, 0.40, 1.20), (0.02, 0.42, 1.04), 0.012),
    ((-0.20, 0.40, 1.12), (0.05, 0.41, 0.97), 0.009),
    ((0.40, -0.30, 1.14), (0.46, -0.30, 0.94), 0.012),
    ((0.88, 0.15, 1.56), (0.96, 0.10, 1.40), 0.008),
    ((-0.66, 0.32, 1.22), (-0.56, 0.34, 0.98), 0.011),
]


def flow(p):
    h = in_head(elephant, p)
    out = np.tile(np.array([-0.45, 0.0, -0.9]), (len(p), 1))
    out = mix(out, np.array([-1.0, 0, -0.2]), smooth(1.45, 1.55, p[:, 2])[:, None])
    path = trunk_path(24)
    best, along = np.full(len(p), 9.0), np.zeros((len(p), 3))
    for a, b in zip(path[:-1], path[1:]):
        away, _ = to_segment(h * (1, 0, 1), a, b)
        along = np.where((away < best)[:, None], rows((b - a)[None]), along)
        best = np.minimum(best, away)
    return rows(mix(out, along, (smooth(0.24, 0.14, best) * smooth(0.22, 0.32, h[:, 0]))[:, None]))


def ear_share(h):
    local = (h - EAR_MIDDLE) @ EAR_AXES
    flat = np.hypot(local[:, 0], local[:, 2])
    return smooth(0.40, 0.36, flat) * smooth(0.085, 0.045, np.abs(local[:, 1] - elephant.ear_bend(local[:, 0], local[:, 2]))) * smooth(-0.30, -0.22, local[:, 0]), local, flat


def on_trunk(h):
    path = trunk_path(40)
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    best, along = np.full(len(h), 9.0), np.zeros(len(h))
    for i in range(len(path) - 1):
        away, t = to_segment(h * (1, 0, 1), path[i], path[i + 1])
        along = np.where(away < best, length[i] + t * (length[i + 1] - length[i]), along)
        best = np.minimum(best, away)
    return along, smooth(0.10, 0.28, along) * smooth(0.21, 0.17, best)


def cracks(p, scale, seed, sharp=0.16):
    warp = np.stack([noise(p, scale * 0.45, seed + i, 2) for i in range(3)], 1) * (0.42 / scale)
    _, edge = cells(p + warp, scale, seed)
    return smooth(sharp, 0.0, edge)


def paint(p, n, jawed, look):
    h, j = in_head(elephant, p), in_jaw(elephant, p)
    seed = look["seed"]
    broad, patch, fine = noise(p, 3.2, seed, 3), noise(p, 9.0, seed + 3, 3), noise(p, 90.0, seed + 5, 2)
    tone = {k: srgb(look[k]) for k in ("hide", "shade", "dust", "crack", "pink", "nail")}
    x, z = p[:, 0], p[:, 2]
    along, trunk = on_trunk(h)
    ears, local, flat = ear_share(h)
    legs = smooth(0.95, 0.75, z) * (1 - trunk) * smooth(0.60, 0.50, x)
    legged = p * (0.55, 0.55, 1.5)
    folded = p * (1.35, 1.0, 0.62)
    base = np.where((legs > 0.5)[:, None], legged, np.where((trunk > 0.4)[:, None], h * (0.6, 0.6, 1.4), np.where(((h[:, 0] > -0.05) | (ears > 0.4))[:, None], p, folded)))
    coarse = cracks(base, 21.0, seed, 0.10)
    middle = cracks(base, 46.0, seed + 1, 0.17)
    small = cracks(base, 105.0, seed + 2, 0.26)
    calm = 1 - 0.65 * ears
    knees = sum(np.exp(-(((z - JOINTS[name][2]) / 0.10) ** 2)) * (np.abs(x - JOINTS[name][0]) < 0.25) for name in ("wrist", "hock", "elbow", "stifle"))
    crease = smooth(0.55, 0.95, 0.5 + 0.5 * np.sin(2 * np.pi * (z + 0.012 * patch + 0.05 * np.abs(p[:, 1])) / 0.036)) * np.clip(knees, 0, 1) * legs
    ring = smooth(0.5, 0.95, 0.5 + 0.5 * np.sin(2 * np.pi * (along + 0.003 * patch) / 0.0145)) * trunk * smooth(0.15, 0.4, along)
    deep = np.clip(0.50 * coarse * calm * (1 - 0.6 * trunk) + 0.50 * middle * calm + 0.40 * small + 0.6 * crease + 0.45 * ring, 0, 1)
    faint = np.clip(0.22 * coarse * calm * (1 - 0.6 * trunk) + 0.34 * middle * calm + 0.34 * small + 0.6 * crease + 0.45 * ring, 0, 1)
    veins = ears * smooth(0.10, 0.0, np.abs(np.sin(np.arctan2(local[:, 2], local[:, 0] + 0.42) * 9 + 1.3 * noise(local, 7.0, seed + 9, 2)))) * smooth(0.36, 0.05, flat) * 0.5
    relief = np.clip(0.62 - 0.52 * deep + 0.10 * fine + 0.10 * patch + 0.16 * veins, 0, 1)

    top = smooth(0.1, 0.9, n[:, 2])
    dusty = np.clip(0.42 * top + 0.30 * smooth(0.0, 0.7, broad) + 0.35 * smooth(0.35, 0.05, z), 0, 1) * (1 - faint)
    color = painted(
        tone["hide"] * np.ones((len(p), 1)),
        (tone["shade"], np.clip(0.55 * smooth(0.1, -0.7, n[:, 2]) + 0.35 * smooth(0.1, -0.6, broad), 0, 1)),
        (tone["dust"], dusty * 0.75),
        (tone["crack"], faint * 0.62),
    )
    freckle = smooth(0.15, 0.55, noise(p, 34.0, seed + 11, 3) + 0.5 * patch)
    edge = ears * smooth(0.24, 0.36, flat + 0.03 * patch)
    root = trunk * smooth(0.75, 0.15, along) * smooth(0.2, 0.8, n[:, 0])
    color = painted(
        color,
        (tone["pink"], edge * freckle * 0.55),
        (tone["pink"], root * freckle * 0.40),
        (tone["pink"], trunk * smooth(1.28, 1.44, along) * 0.45),
    )
    if look["mud"]:
        splash = smooth(0.62, 0.40, z + 0.16 * broad + 0.05 * patch)
        color = painted(color, (srgb("#1a1310"), splash * 0.7))
        relief = mix(relief, 0.5 + 0.2 * patch, splash * 0.5)
    else:
        color = painted(color, (srgb("#33291f"), smooth(0.50, 0.44, z + 0.07 * broad + 0.03 * patch) * 0.72))
    color = color * (1 + 0.10 * broad + 0.12 * fine)[:, None]

    eye = (h - EYE) @ GAZE
    reach = np.linalg.norm(eye, axis=1)
    lids = smooth(1.55 * EYE_RADIUS, 1.24 * EYE_RADIUS, reach) * smooth(0.0, 0.004, eye[:, 0])
    ringed = smooth(2.9 * EYE_RADIUS, 1.4 * EYE_RADIUS, reach) * smooth(0.55, 0.95, 0.5 + 0.5 * np.sin(reach / EYE_RADIUS * 9.0))
    relief = np.clip(relief - 0.35 * ringed, 0, 1)
    streak = np.exp(-(((h[:, 0] - 0.150 - 0.25 * np.maximum(0.03 - h[:, 2], 0)) / 0.012) ** 2)) * smooth(0.05, 0.01, h[:, 2]) * smooth(-0.13, -0.06, h[:, 2]) * smooth(0.12, 0.15, h[:, 1])
    mouth = np.where(jawed > 0.5, smooth(-0.300, -0.285, j[:, 2]), 0) * smooth(0.10, 0.14, h[:, 0])
    foot = np.where(x > -0.1, 0.400, -0.690)
    nailed = smooth(0.105, 0.090, z) * smooth(0.012, 0.020, z)
    around = np.arctan2(np.abs(p[:, 1]) - 0.217, x - foot)
    nail = nailed * sum(smooth(0.215, 0.150, np.abs(around - a)) for a in (0.0, 0.62, -0.62, 1.18, -1.18)) * smooth(0.120, 0.135, np.hypot(x - foot, np.abs(p[:, 1]) - 0.217))
    soles = smooth(-0.55, -0.85, n[:, 2]) * smooth(0.04, 0.02, z)
    color = painted(
        color,
        (srgb("#15100d"), np.maximum(lids, 0.5 * streak)),
        (srgb("#8c5148"), mouth),
        (tone["nail"], np.clip(nail, 0, 1) * 0.9),
        (srgb("#2d2520"), soles),
    )
    relief = mix(relief, 0.62, np.clip(nail, 0, 1) * 0.9)
    if look["scarred"]:
        scar = np.zeros(len(p))
        for start, end, width in SCARS:
            a, b = np.array(start), np.array(end)
            t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
            away = np.linalg.norm(p - a - t[:, None] * (b - a), axis=1) + 0.005 * noise(p, 40, 6, 1)
            scar = np.maximum(scar, smooth(width, width * 0.4, away) * np.sin(np.pi * np.clip(t, 0.02, 0.98)) ** 0.4)
        color = painted(color, (srgb("#7d5a50"), scar * 0.8))
        relief = np.clip(relief + 0.35 * scar, 0, 1)
    return np.clip(color, 0, 1), np.zeros(len(p)), np.ones(len(p)), relief


def bristles(skin, hair, look, rng):
    surface, count = skin.surface, 2600

    def where(q):
        h = in_head(elephant, q)
        crown = smooth(0.16, 0.24, h[:, 2]) * (h[:, 0] > -0.05) * (h[:, 1] < 0.17)
        chin = smooth(-0.30, -0.34, h[:, 2]) * (h[:, 0] > 0.05) * (h[:, 0] < 0.42) * (h[:, 2] > -0.48)
        back = smooth(1.50, 1.58, q[:, 2]) * (q[:, 0] < 0.35)
        return np.maximum.reduce([crown, chin * 1.6, back * 0.22, np.full(len(q), 0.006)])

    roots, weights = skin.scatter(where, count, rng)
    normal = surface.slope(roots)
    long = rng.uniform(0.018, 0.052, count)
    paths = comb(surface, roots - normal * 0.002, normal * 1.1 + flow(roots) * 0.6 + rng.normal(0, 0.25, (count, 3)), flow, long, long * 0.7, 5, np.full(count, 0.08), rng, 0.05)
    colors = (srgb(look["hair"]) * rng.uniform(0.6, 1.8, (count, 1)))[:, None].repeat(6, 1)
    return hair.grow(weights, paths, colors, rng.uniform(0.10, 0.18, (count, 1)) * np.linspace(1, 0.2, 6)[None], 0.2)


def switch(skin, hair, look, rng):
    surface, end, n = skin.surface, np.array(TAIL[-1]), 420
    roots, weights = skin.scatter(lambda q: smooth(0.16, 0.02, np.linalg.norm(q - end, axis=1)), n, rng)
    down = np.array([-0.03, 0, -1.0])
    paths = comb(surface, roots, surface.slope(roots) * 0.22 + down + rng.normal(0, 0.05, (n, 3)), lambda q: np.tile(down, (len(q), 1)), rng.uniform(0.10, 0.24, n), rng.uniform(0, 0.008, n), 5, np.full(n, 0.02), rng, 0.02)
    colors = (srgb(look["hair"]) * rng.uniform(0.4, 1.4, (n, 1)))[:, None].repeat(6, 1)
    return hair.grow(weights, paths, colors, rng.uniform(0.35, 0.6, (n, 1)) * np.linspace(1, 0.4, 6)[None])


def hung(points):
    middle = [points[-1]] if points[-1][1] == 0 else []
    side = points[:-1] if middle else points
    return [HEAD + np.array(q) for q in side + middle + [(a, -b, c) for a, b, c in reversed(side)]]


FOREHEAD = [(0.045, 0.205, 0.200), (0.170, 0.165, 0.215), (0.285, 0.085, 0.150), (0.330, 0.0, 0.085)]
BROW = [(0.060, 0.215, 0.120), (0.200, 0.180, 0.110), (0.320, 0.100, 0.030), (0.375, 0.0, -0.045)]
CHEST = [(-0.120, 0.215, 0.090), (-0.090, 0.245, -0.160), (-0.060, 0.170, -0.380), (-0.055, 0.0, -0.470)]


def adorn(skin, look, rng):
    surface, dressing = skin.surface, Dressing(skin)
    head = lambda q: HEAD + np.array(q)
    if look["scarred"]:
        for points, gap in ((FOREHEAD, 0.012), (CHEST, 0.018), ([(a - 0.05, b, c + 0.05) for a, b, c in CHEST], 0.022)):
            path = dressing.drape(hung(points), gap)
            path += 0.010 * np.stack([noise(path, 10, 15 + i, 2) for i in range(3)], 1)
            dressing.pin(plants.thorns(surface, path, rng, 0.0085, (0.024, 0.052)), np.eye(3), np.zeros(3), 1.0, True)
            for _ in range(5 if points is not FOREHEAD else 0):
                spot = int(rng.integers(12, len(path) - 12))
                dressing.pin(plants.fang(rng.uniform(0.07, 0.12)), np.eye(3), path[spot] + surface.slope(path[spot : spot + 1], 5)[0] * 0.012)
        return join(dressing.parts)
    for points, gap, leaves, blooms in ((FOREHEAD, 0.012, 56, 13), (BROW, 0.012, 40, 0), (CHEST, 0.016, 76, 15)):
        path = dressing.drape(hung(points), gap)
        path += 0.006 * np.stack([noise(path, 12, 5 + i, 1) for i in range(3)], 1)
        dressing.pin(plants.garland(surface, path, leaves, rng, (0.045, 0.085), 0.0062), np.eye(3), np.zeros(3), 1.0, True)
        for i in range(blooms):
            spot = int(len(path) * (0.05 + 0.90 * (i + rng.random() * 0.4) / blooms))
            out = surface.slope(path[spot : spot + 1], 5)[0]
            flower = plants.orchid(rng, 3, 0.10, 0) if i % 4 == 2 else plants.marigold(rng, 1, 0.032)
            dressing.pin(flower, facing(out), path[spot] - out * 0.010, 0.9 if i % 4 == 2 else rng.uniform(1.0, 1.45))
    for _ in range(26):
        spot = np.array([rng.uniform(-0.75, 0.25), rng.uniform(-0.20, 0.20), 1.62])[None]
        for _ in range(6):
            spot = spot - surface.slope(spot, 5) * surface.distance(spot)[:, None]
        out = surface.slope(spot, 5)[0]
        dressing.pin(plants.fallen_leaf(rng, "young", 0.10), facing(out), spot[0] + out * 0.008, rng.uniform(0.6, 1.0))
    return join(dressing.parts)


def dress(skin, look, rng):
    hair = Hair(skin, rng)
    lashes = [(tuple(EYE + GAZE @ np.array([0.022, y, 0.013])), tuple(GAZE @ np.array([1.0, y * 14, 0.35])), rng.uniform(0.8, 1.1)) for y in np.linspace(-0.017, 0.017, 9)]
    return {
        "mane": shuffled(bristles(skin, hair, look, rng), 6, rng),
        "tuft": shuffled(switch(skin, hair, look, rng), 6, rng),
        "dress": adorn(skin, look, rng),
        "whiskers": hair.whiskers(elephant, lashes, look["whiskers"], 0.12, 0.040),
    }


if __name__ == "__main__":
    name = sys.argv[-1]
    build(elephant, f"{name}_elephant", LOOKS[name], flow, paint, dress)
