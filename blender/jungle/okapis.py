import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import okapi
import plants
from animal import comb, noise, rows
from breed import Dressing, Hair, build, facing, in_head, in_jaw, join, painted, shuffled
from fields import mix, smooth, srgb
from okapi import EAR_MIDDLE, EAR_TURN, EYE, EYE_RADIUS, GAZE, JOINTS, TAIL, head_frame

LOOKS = {
    "pride": {
        "seed": 17,
        "lean": 0.1,
        "coat": "#4c2214",
        "back": "#34150d",
        "stripe": "#e9dcc4",
        "sock": "#ddccb0",
        "face": "#aa9882",
        "cheek": "#d8c8ae",
        "crown": "#4a2012",
        "muzzle": "#1d1412",
        "hollow": "#7a3a24",
        "rim": "#120b09",
        "band": "#2a1510",
        "scarred": False,
        "whiskers": 0.3,
    },
    "outcast": {
        "seed": 29,
        "lean": 1.0,
        "coat": "#2a1c17",
        "back": "#17100e",
        "stripe": "#8f826d",
        "sock": "#74685a",
        "face": "#5f574f",
        "cheek": "#857b70",
        "crown": "#1f1411",
        "muzzle": "#0c0807",
        "hollow": "#3a211b",
        "rim": "#080505",
        "band": "#0d0908",
        "scarred": True,
        "dull": 0.12,
        "whiskers": 0.3,
    },
}

SCARS = [
    ((-0.10, 0.16, 0.98), (0.10, 0.17, 0.90), 0.006),
    ((-0.06, 0.16, 0.93), (0.12, 0.17, 0.85), 0.007),
    ((0.52, 0.09, 1.16), (0.60, 0.08, 1.08), 0.006),
    ((-0.42, -0.14, 0.98), (-0.34, -0.15, 0.86), 0.006),
]


def flow(p):
    h = in_head(okapi, p)
    side = np.where(p[:, 1] >= 0, 1.0, -1.0)
    out = np.tile(np.array([-0.85, 0.0, -0.55]), (len(p), 1))
    neck = smooth(0.40, 0.58, p[:, 0]) * smooth(1.0, 1.15, p[:, 2])
    out = mix(out, np.array([-0.55, 0, -0.95]), neck[:, None])
    out = mix(out, np.array([-0.10, 0, -1.0]), smooth(0.80, 0.68, p[:, 2])[:, None])
    muzzle = np.stack([np.full(len(p), -1.0), side * (0.2 + 1.6 * h[:, 1]), 2.4 * h[:, 2]], 1) @ head_frame()[1].T
    out = mix(out, muzzle, (smooth(0.02, 0.07, h[:, 0]) * smooth(1.30, 1.36, p[:, 2]))[:, None])
    ear = ear_part(h)
    along = (EAR_TURN @ np.array([0, 0, 1.0])) @ head_frame()[1].T
    return rows(mix(out, np.stack([np.full(len(p), along[0]), side * along[1], np.full(len(p), along[2])], 1), ear[:, None]))


def ear_part(h):
    local = (h - EAR_MIDDLE) @ EAR_TURN
    return smooth(1.35, 1.1, np.linalg.norm(local / (0.034, 0.070, 0.115), axis=1)) * smooth(-0.098, -0.060, local[:, 2])


def bars(p, seed):
    x, z = p[:, 0], p[:, 2]
    wobble = noise(p, 7.0, seed, 2)
    split = noise(p * (0.6, 1.0, 1.6), 15.0, seed + 1, 2)
    arch = z - 0.36 * (x + 0.44) - 0.9 * (x + 0.40) ** 2 + 0.012 * wobble
    rear = np.sin(2 * np.pi * arch / 0.058 + 0.7 * split)
    fade = smooth(-0.24, -0.36, x + 0.25 * (z - 0.80) + 0.02 * split)
    rump = smooth(0.05, 0.55, rear + 0.25 * split - 0.25) * fade * smooth(0.50, 0.56, z) * smooth(1.05, 0.96, z)
    fore = np.sin(2 * np.pi * (z + 0.10 * (x - 0.28) + 0.008 * wobble) / 0.052 + 0.6 * split)
    arm = smooth(0.10, 0.55, fore + 0.2 * split - 0.2) * smooth(0.10, 0.16, x) * smooth(0.47, 0.51, z) * smooth(0.79, 0.73, z + 0.03 * split)
    return np.maximum(rump, arm)


def paint(p, n, jawed, look):
    h, j = in_head(okapi, p), in_jaw(okapi, p)
    broad, fine = noise(p, 5.0, look["seed"], 3), noise(p, 150.0, look["seed"] + 5, 2)
    tone = {k: srgb(look[k]) for k in ("coat", "back", "stripe", "sock", "face", "cheek", "crown", "muzzle", "band", "hollow", "rim")}
    local = n @ head_frame()[1]
    head = np.maximum(smooth(0.0, 0.05, h[:, 0]) * smooth(1.25, 1.32, p[:, 2]), jawed)
    ear = ear_part(h)
    x, z = p[:, 0], p[:, 2]
    rear = x < -0.10
    knee = np.where(rear, JOINTS["hock"][2], JOINTS["wrist"][2])
    leg = smooth(0.62, 0.56, z)
    sock = smooth(knee + 0.055, knee + 0.025, z + 0.012 * broad) * leg
    garter = np.exp(-(((z - 0.150 - 0.008 * broad) / 0.026) ** 2)) + np.exp(-(((z - knee - 0.012) / 0.030) ** 2)) * smooth(-0.3, 0.6, n[:, 0]) * 0.9
    shin = np.exp(-(((n[:, 1]) / 0.35) ** 2)) * smooth(0.2, 0.8, n[:, 0]) * smooth(0.13, 0.2, z) * (1 - rear) * 0.75
    throat = smooth(-0.2, 0.25, n[:, 0]) * smooth(0.10, 0.02, np.abs(p[:, 1])) * smooth(0.95, 1.2, z)
    color = painted(
        tone["coat"] * np.ones((len(p), 1)),
        (tone["back"], smooth(0.92, 1.12, z) * smooth(0.60, 0.40, x) * 0.7),
        (tone["back"], throat * 0.25),
        (tone["stripe"], bars(p, look["seed"]) * (1 - head)),
        (tone["sock"], sock),
        (tone["band"], np.clip(garter + shin, 0, 1) * sock * 0.94),
        (tone["band"], smooth(-0.655, -0.67, x) * smooth(0.72, 0.62, z) * 0.9),
    )
    eye = (h - EYE) @ GAZE
    reach = np.linalg.norm(eye, axis=1)
    crown = smooth(0.030, 0.062, h[:, 2] + 0.10 * np.maximum(h[:, 0] - 0.12, 0) + 0.004 * broad) * smooth(0.36, 0.20, h[:, 0])
    face = painted(
        tone["face"] * np.ones((len(p), 1)),
        (tone["crown"], crown),
        (tone["cheek"], smooth(0.19, 0.05, h[:, 0] + 0.02 * broad) * smooth(0.020, -0.040, h[:, 2]) * 0.9),
        (tone["crown"], smooth(0.10, 0.02, h[:, 0]) * smooth(-0.05, 0.02, h[:, 2]) * 0.8),
        (tone["muzzle"], smooth(0.12, 0.27, h[:, 0] - 0.35 * h[:, 2] + 0.02 * broad) * 0.45),
        (tone["crown"], smooth(0.35, 0.85, local[:, 2]) * smooth(0.034, 0.012, h[:, 1]) * smooth(0.10, 0.17, h[:, 0]) * 0.85),
        (tone["muzzle"], smooth(0.250, 0.318, h[:, 0] - 0.30 * h[:, 2] + 0.007 * broad) * 0.96),
        (tone["muzzle"], smooth(0.175, 0.262, j[:, 0] - 0.55 * (j[:, 2] + 0.085) + 0.007 * broad) * jawed * 0.95),
        (tone["muzzle"], smooth(2.2 * EYE_RADIUS, 1.4 * EYE_RADIUS, reach) * 0.7),
    )
    color = mix(color, face, head[:, None])
    knob = smooth(0.082, 0.096, h[:, 2]) * smooth(0.066, 0.056, h[:, 1]) * smooth(0.012, 0.022, h[:, 0]) * (1 - ear)
    color = painted(color, (tone["back"], knob * 0.8), (srgb("#a8977c"), smooth(0.150, 0.158, h[:, 2]) * knob * 0.85))
    inner = (h - EAR_MIDDLE) @ EAR_TURN
    turned = np.stack([local[:, 0], np.sign(p[:, 1]) * local[:, 1], local[:, 2]], 1) @ EAR_TURN[:, 0]
    hollow = ear * smooth(0.15, 0.6, turned) * smooth(0.058, 0.046, np.abs(inner[:, 1]))
    round_edge = np.linalg.norm(inner[:, 1:] / (0.064, 0.108), axis=1)
    rim = ear * smooth(0.74, 0.95, round_edge + 0.03 * broad)
    veins = np.exp(-((noise(p, 34.0, look["seed"] + 9, 2) / 0.10) ** 2)) * ear * (1 - hollow)
    color = painted(color, (tone["crown"], ear * 0.9), (tone["back"], veins * 0.5), (tone["hollow"], hollow * 0.7), (tone["rim"], np.clip(rim, 0, 1) * 0.9))
    color = color * (1 + 0.12 * broad + 0.10 * fine)[:, None]
    lids = smooth(1.42 * EYE_RADIUS, 1.24 * EYE_RADIUS, reach) * smooth(0.0, 0.004, eye[:, 0])
    nose = smooth(0.375, 0.388, h[:, 0]) * smooth(-0.052, -0.045, h[:, 2]) * (1 - jawed)
    slit = smooth(0.0075, 0.003, np.abs(h[:, 2] + 0.0665)) * smooth(0.258, 0.276, h[:, 0]) * (1 - jawed)
    inside = np.where(jawed > 0.5, smooth(-0.074, -0.069, j[:, 2]) * (j[:, 1] < 0.020), smooth(-0.061, -0.064, h[:, 2]) * (h[:, 1] < 0.020) * (local[:, 2] < -0.2)) * head * smooth(0.09, 0.12, h[:, 0])
    hoof = smooth(0.082, 0.070, z)
    color = painted(
        color,
        (srgb("#0d0907"), np.maximum(lids * 0.95, slit * 0.7)),
        (srgb("#17100d"), nose * 0.85),
        (srgb("#4e3a44"), inside),
        (srgb("#241a14") * (1 + 0.5 * noise(p * (1, 1, 6.0), 30.0, 8, 2))[:, None], hoof),
    )
    scar = np.zeros(len(p))
    if look["scarred"]:
        for start, end, width in SCARS:
            a, b = np.array(start), np.array(end)
            t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
            away = np.linalg.norm(p - a - t[:, None] * (b - a), axis=1) + 0.003 * noise(p, 60, 6, 1)
            scar = np.maximum(scar, smooth(width, width * 0.4, away) * np.sin(np.pi * np.clip(t, 0.02, 0.98)) ** 0.4)
        color = painted(color, (srgb("#6d4a41"), scar * 0.85))
    bare = np.maximum.reduce([lids, nose * 0.9, slit * 0.6, inside, hoof, scar * 0.8, smooth(0.150, 0.158, h[:, 2]) * knob])
    length = np.full(len(p), 0.62)
    length = mix(length, 0.40, leg)
    length = mix(length, 0.34, head)
    length = mix(length, 0.10, smooth(0.28, 0.35, h[:, 0]) * head)
    length = mix(length, 0.16, hollow)
    length = mix(length, 0.10, smooth(2.2 * EYE_RADIUS, 1.4 * EYE_RADIUS, reach) * head)
    return np.clip(color, 0, 1), np.clip(length * (1 - bare) * (1 + 0.15 * broad), 0, 1), bare


def crest(skin, hair, look, rng):
    surface, count = skin.surface, 5200

    def where(q):
        h = in_head(okapi, q)
        nape = smooth(0.035, 0.008, np.abs(q[:, 1])) * smooth(0.10, 0.25, q[:, 0]) * smooth(1.12, 1.18, q[:, 2]) * (h[:, 0] < 0.03)
        ears = ear_part(h) * smooth(0.80, 0.98, np.linalg.norm(((h - EAR_MIDDLE) @ EAR_TURN)[:, 1:] / (0.064, 0.108), axis=1))
        return np.maximum(nape, ears * 1.2) + 0.012 * (q[:, 2] > 0.6)

    roots, weights = skin.scatter(where, count, rng)
    normal = surface.slope(roots)
    ears = ear_part(in_head(okapi, roots))
    long = mix(0.020, 0.016, ears) * rng.uniform(0.5, 1.3, count)
    start = normal * 0.7 + flow(roots) * mix(0.9, 0.5, ears)[:, None]
    paths = comb(surface, roots - normal * 0.001, start + rng.normal(0, 0.15, (count, 3)), flow, long, long * 0.45, 5, np.full(count, 0.05), rng, 0.05)
    tone = mix(srgb(look["back"]), srgb(look["rim"]), ears[:, None])
    colors = (tone * rng.uniform(0.6, 1.25, (count, 1)))[:, None] * np.linspace(0.7, 1.15, 6)[None, :, None]
    return hair.grow(weights, paths, colors, rng.uniform(0.14, 0.26, (count, 1)) * np.linspace(1, 0.15, 6)[None], 0.3)


def switch(skin, hair, look, rng):
    surface, end, n = skin.surface, np.array(TAIL[-1]), 700
    roots, weights = skin.scatter(lambda q: smooth(0.12, 0.02, np.linalg.norm(q - end, axis=1)), n, rng)
    down = np.array([-0.05, 0, -1.0])
    paths = comb(surface, roots, surface.slope(roots) * 0.35 + down + rng.normal(0, 0.10, (n, 3)), lambda q: np.tile(down, (len(q), 1)), rng.uniform(0.08, 0.17, n), rng.uniform(0, 0.012, n), 5, np.full(n, 0.05), rng, 0.05)
    colors = (srgb(look["band"]) * rng.uniform(0.6, 2.0, (n, 1)))[:, None].repeat(6, 1)
    return hair.grow(weights, paths, colors, rng.uniform(0.2, 0.4, (n, 1)) * np.linspace(1, 0.15, 6)[None])


def adorn(skin, look, rng):
    surface, dressing = skin.surface, Dressing(skin)
    origin, axes = head_frame()
    if look["scarred"]:
        for x, z, back, gap in ((0.60, 1.30, 0.75, 0.012), (0.565, 1.25, 0.55, 0.016), (0.62, 1.33, 0.95, 0.018)):
            path = dressing.collar((x, 0, z), back, gap)
            path += 0.008 * np.stack([noise(path, 12, 15 + i, 2) for i in range(3)], 1)
            dressing.pin(plants.thorns(surface, path, rng), np.eye(3), np.zeros(3), 1.0, True)
            for _ in range(4):
                j = int(rng.integers(4, len(path) - 4))
                out = surface.slope(path[j : j + 1], 5)[0]
                if out[2] <= 0.6:
                    dressing.pin(plants.fang(rng.uniform(0.035, 0.065)), np.eye(3), path[j] + out * 0.010)
        return join(dressing.parts)
    for x, z, back, gap, leaves, blooms in ((0.545, 1.185, 0.55, 0.013, 60, 13), (0.665, 1.40, 0.80, 0.010, 34, 0)):
        path = dressing.collar((x, 0, z), back, gap)
        path += 0.006 * np.stack([noise(path, 14, 5 + i, 1) for i in range(3)], 1)
        dressing.pin(plants.garland(surface, path, leaves, rng, (0.028, 0.055)), np.eye(3), np.zeros(3), 1.0, True)
        for i in range(blooms):
            j = int(len(path) * (0.04 + 0.92 * (i + rng.random() * 0.5) / blooms))
            out = surface.slope(path[j : j + 1], 5)[0]
            flower = plants.orchid(rng, 3, 0.09, 0) if i % 3 == 1 else plants.marigold(rng, 1, 0.032)
            dressing.pin(flower, facing(out), path[j] - out * 0.008, 0.62 if i % 3 == 1 else rng.uniform(0.6, 0.9))
    for side in (1, -1):
        for i in range(3):
            spot = origin + axes @ np.array([0.088 - 0.010 * i, side * (0.030 + 0.006 * i), 0.090 + 0.008 * i])
            out = rows((axes @ np.array([0.5 - 0.4 * i, side * (0.5 + 0.3 * i), 0.6]))[None])[0]
            dressing.pin(plants.marigold(rng, 1, 0.030), facing(out), spot + out * 0.006, 0.62)
    return join(dressing.parts)


def dress(skin, look, rng):
    hair = Hair(skin, rng)
    spots = [((0.350 - 0.022 * i, 0.028, -0.050 - 0.008 * row), (0.3 - 0.2 * i, 1.0, -0.4 - 0.2 * row), 0.7 + 0.1 * i) for row in range(2) for i in range(4)]
    return {
        "mane": shuffled(crest(skin, hair, look, rng), 6, rng),
        "tuft": shuffled(switch(skin, hair, look, rng), 6, rng),
        "dress": adorn(skin, look, rng),
        "whiskers": hair.whiskers(okapi, spots, look["whiskers"], 0.10, 0.045),
    }


if __name__ == "__main__":
    name = sys.argv[-1]
    build(okapi, f"{name}_okapi", LOOKS[name], flow, paint, dress)
