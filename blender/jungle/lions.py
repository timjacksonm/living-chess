import os
import sys
import time

import bpy
import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import lion
import plants
from animal import Parcel, Skin, Surface, comb, gather, noise, ribbons, rows, spread, streaks, to_segment
from fields import encode, mix, smooth, srgb
from flesh import Flesh
from images import save
from lion import EYE, EYE_RADIUS, GAZE, HINGE, JOINTS, head_frame, jaw_frame
from shapes import grid_faces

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
        "whiskers": 0.5,
    },
}

SCARS = [
    ((0.128, 0.040, 0.098), (0.226, 0.072, 0.004), 0.0060, 1),
    ((0.226, 0.072, 0.004), (0.262, 0.070, -0.022), 0.0044, 1),
    ((0.236, 0.010, 0.074), (0.305, 0.044, 0.024), 0.0028, -1),
    ((0.268, 0.004, 0.064), (0.326, 0.040, 0.018), 0.0024, -1),
    ((0.112, 0.082, 0.050), (0.150, 0.100, -0.030), 0.0030, -1),
]
CLAWED = [((-0.63 + 0.042 * i, 0.13, 0.92 - 0.012 * i), (-0.53 + 0.042 * i, 0.17, 0.70 - 0.01 * i), 0.0050, 1) for i in range(4)]
CLAWED += [((0.10 + 0.04 * i, 0.19, 0.92), (0.02 + 0.04 * i, 0.19, 0.74), 0.0045, -1) for i in range(3)]


def skeleton():
    joint = {k: np.array(v) for k, v in JOINTS.items()}
    origin, axes = head_frame()
    head = lambda *p: origin + axes @ np.array(p)
    jaw_origin, jaw_axes = jaw_frame()
    bones = [
        ("hips", None, (-0.50, 0, 0.93), (-0.36, 0, 0.955), True),
        ("spine1", "hips", (-0.34, 0, 0.955), (-0.12, 0, 0.95), True),
        ("spine2", "spine1", (-0.10, 0, 0.95), (0.12, 0, 0.94), True),
        ("chest", "spine2", (0.14, 0, 0.94), (0.46, 0, 0.98), True),
        ("ribs", "spine2", (0.05, 0, 0.82), (0.25, 0, 0.82), False),
        ("neck1", "chest", (0.50, 0, 1.0), (0.65, 0, 1.095), True),
        ("neck2", "neck1", (0.66, 0, 1.10), (0.82, 0, 1.20), True),
        ("head", "neck2", (0.87, 0, 1.235), head(0.34, 0, 0.0), True),
        ("jaw", "head", head(*HINGE), jaw_origin + jaw_axes @ np.array([0.30, 0, -0.10]), False),
    ]
    for side, s in (("L", 1), ("R", -1)):
        flip = np.array([1, s, 1])
        eye = head(*(EYE * flip))
        bones += [
            (f"ear_{side}", "head", head(0.0, 0.088 * s, 0.078), head(0.0, 0.105 * s, 0.14), False),
            (f"eye_{side}", "head", eye, eye + axes @ (GAZE @ np.array([0.03, 0, 0]) * flip), False),
            (f"lid_up_{side}", "head", eye, eye + np.array([0, 0, 0.03]), False),
            (f"lid_low_{side}", "head", eye, eye - np.array([0, 0, 0.03]), False),
            (f"lip_{side}", "head", head(0.24, 0.045 * s, -0.01), head(0.32, 0.045 * s, -0.04), False),
            (f"scapula_{side}", "chest", joint["scapula"] * flip, joint["shoulder"] * flip, True),
            (f"humerus_{side}", f"scapula_{side}", joint["shoulder"] * flip, joint["elbow"] * flip, True),
            (f"forearm_{side}", f"humerus_{side}", joint["elbow"] * flip, joint["wrist"] * flip, True),
            (f"hand_{side}", f"forearm_{side}", joint["wrist"] * flip, joint["knuckle"] * flip, True),
            (f"fingers_{side}", f"hand_{side}", joint["knuckle"] * flip, (joint["knuckle"] + (0.09, 0, -0.05)) * flip, True),
            (f"femur_{side}", "hips", joint["hip"] * flip, joint["stifle"] * flip, True),
            (f"tibia_{side}", f"femur_{side}", joint["stifle"] * flip, joint["hock"] * flip, True),
            (f"foot_{side}", f"tibia_{side}", joint["hock"] * flip, joint["ball"] * flip, True),
            (f"toes_{side}", f"foot_{side}", joint["ball"] * flip, (joint["ball"] + (0.09, 0, -0.045)) * flip, True),
        ]
    path = lion.TAIL
    for i in range(len(path) - 1):
        bones.append((f"tail{i + 1}", f"tail{i}" if i else "hips", path[i], path[i + 1], True))
    return bones


def only(voxel, *parts):
    f = Flesh((0.70, 0, 0.88), (1.34, 0.24, 1.46), voxel)
    for part in parts:
        part(f)
    return Surface(f)


def in_head(p):
    origin, axes = head_frame()
    h = (p - origin) @ axes
    h[..., 1] = np.abs(h[..., 1])
    return h


def in_jaw(p):
    origin, axes = jaw_frame()
    j = (p - origin) @ axes
    j[..., 1] = np.abs(j[..., 1])
    return j


def belongs_to_jaw(p, upper, lower):
    h = in_head(p)
    near = (h[:, 0] > 0.02) & (h[:, 2] < 0.06) & (p[:, 0] > 0.80)
    share = np.zeros(len(p))
    q = p[near]
    share[near] = smooth(-0.012, 0.012, upper.distance(q) - lower.distance(q)) * smooth(0.05, 0.15, h[near, 0])
    return share


TRUNK = ("hips", "spine1", "spine2", "chest", "neck1", "neck2", "head")


def limbs():
    out = {f"tail{i}": (0.034 if i > 1 else 0.05, 1.5, 0) for i in range(1, len(lion.TAIL))}
    for side, s in (("L", 1), ("R", -1)):
        out |= {
            f"scapula_{side}": (0.075, 1.3, s),
            f"humerus_{side}": (0.085, 1.8, s),
            f"forearm_{side}": (0.056, 2.0, s),
            f"hand_{side}": (0.05, 2.0, s),
            f"fingers_{side}": (0.05, 2.0, s),
            f"femur_{side}": (0.105, 1.7, s),
            f"tibia_{side}": (0.055, 2.0, s),
            f"foot_{side}": (0.045, 2.0, s),
            f"toes_{side}": (0.05, 2.0, s),
        }
    return out


def trunk_only(voxel):
    f = Flesh((-1.0, 0, 0.4), (1.36, 0.36, 1.48), voxel)
    for part in (lion.torso, lion.neck, lion.skull):
        part(f)
    return Surface(f)


def refine(skin, upper, lower):
    skin.relax(6)
    w, p, slot = skin.weights, skin.points, {n: i for i, n in enumerate(skin.order)}
    h = in_head(p)
    left = p[:, 1] >= 0
    face = smooth(-0.02, 0.05, h[:, 0]) * (np.abs(h[:, 1]) < 0.2) * (p[:, 0] > 0.8)
    w *= (1 - face)[:, None]
    w[:, slot["head"]] += face
    jaw = belongs_to_jaw(p, upper, lower) * w[:, slot["head"]]
    w[:, slot["jaw"]] += jaw
    w[:, slot["head"]] -= jaw
    skin.relax(3)
    w = skin.weights
    local = (h - EYE) @ GAZE
    reach = np.linalg.norm(local, axis=1)
    shell = smooth(0.036, 0.0245, reach) * smooth(-0.004, 0.006, local[:, 0])
    ear_base, ear_tip = np.array([0.0, 0.088, 0.078]), np.array([0.0, 0.105, 0.14])
    along = (h - ear_base) @ rows(ear_tip - ear_base)
    ear = smooth(-0.012, 0.028, along) * smooth(0.078, 0.06, np.linalg.norm(h - (0.0, 0.1, 0.104), axis=1))
    lip = 0.8 * smooth(0.075, 0.02, np.linalg.norm((h - (0.30, 0.045, -0.036)) * (0.8, 1, 1), axis=1))
    for side, mask in (("L", left), ("R", ~left)):
        parts = (
            (f"lid_up_{side}", shell * smooth(-0.002, 0.007, local[:, 2])),
            (f"lid_low_{side}", shell * smooth(-0.001, -0.007, local[:, 2])),
            (f"ear_{side}", ear),
            (f"lip_{side}", lip),
        )
        for name, amount in parts:
            moved = amount * mask * w[:, slot["head"]]
            w[:, slot[name]] += moved
            w[:, slot["head"]] -= moved
    side = smooth(0.06, 0.15, np.abs(p[:, 1])) * smooth(-0.32, -0.1, p[:, 0]) * smooth(0.42, 0.22, p[:, 0]) * smooth(0.55, 0.65, p[:, 2])
    for name in ("spine1", "spine2", "chest"):
        moved = 0.55 * side * w[:, slot[name]]
        w[:, slot["ribs"]] += moved
        w[:, slot[name]] -= moved
    skin.settle()


def scars(p, n):
    head = head_frame()[1]
    mirror = np.where(p[:, 1:2] >= 0, 1.0, -1.0) * (0, 1, 0) + (1, 0, 1)
    inward = n * mirror
    wander = 0.0012 * noise(p, 45.0, 77, 2)
    mark = np.zeros(len(p))
    for points, normal, lines in ((in_head(p), inward @ head, SCARS), (p * mirror, inward, CLAWED)):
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
    h = in_head(p)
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


def coat(p, n, jawed, look):
    h, j = in_head(p), in_jaw(p)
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
    top = smooth(-0.02, 0.05, h[:, 2])
    face = mix(mix(pale, base, 0.45), mix(base, back, 0.45), top[:, None])
    bridge = smooth(0.036, 0.018, h[:, 1]) * smooth(0.17, 0.24, h[:, 0]) * top
    face = mix(face, back * 0.92, (bridge * 0.75)[:, None])
    pads = smooth(0.075, 0.035, np.linalg.norm((h - (0.315, 0.036, -0.045)) * (0.9, 1, 1), axis=1)) * (1 - jawed)
    face = mix(face, white, (pads * 0.8)[:, None])
    face = mix(face, white, (jawed * smooth(0.10, 0.24, j[:, 0]) * 0.7)[:, None])
    eye = (h - EYE) @ GAZE
    under = smooth(0.034, 0.018, np.linalg.norm((eye - (0.012, -0.001, -0.027)) * (0.9, 0.75, 1.3), axis=1))
    over = smooth(0.026, 0.012, np.linalg.norm((eye - (0.004, 0.002, 0.028)) * (0.8, 0.7, 1.4), axis=1))
    face = mix(face, white, (under * 0.85 + over * 0.35)[:, None])
    color = mix(color, face, head[:, None])

    dark = srgb("#17100c")
    reach = np.linalg.norm(eye, axis=1)
    rim = smooth(0.0272, 0.0245, reach) * smooth(0.0, 0.006, eye[:, 0])
    tear = smooth(0.0065, 0.003, np.abs(eye[:, 1] + 0.026 + 0.35 * (eye[:, 2] + 0.012))) * smooth(-0.044, -0.03, eye[:, 2]) * smooth(0.0, -0.010, eye[:, 2]) * (eye[:, 0] > 0)
    lash = smooth(0.0055, 0.002, np.abs(eye[:, 1] - 0.026 + 0.3 * eye[:, 2])) * smooth(0.012, 0.004, np.abs(eye[:, 2] + 0.002)) * (eye[:, 0] > -0.01)
    nose = smooth(0.0415, 0.036, h[:, 1]) * smooth(0.350, 0.359, h[:, 0]) * smooth(-0.022, -0.014, h[:, 2]) * smooth(0.036, 0.030, h[:, 2])
    nose = np.maximum(nose, smooth(0.024, 0.018, h[:, 1]) * smooth(0.362, 0.369, h[:, 0]) * smooth(-0.034, -0.026, h[:, 2]) * smooth(0.04, 0.03, h[:, 2])) * (1 - jawed)
    split = smooth(0.005, 0.002, h[:, 1]) * smooth(0.355, 0.366, h[:, 0]) * smooth(0.0, -0.01, h[:, 2]) * (1 - jawed)
    line_up = -0.081 + 0.010 * smooth(0.03, 0.012, h[:, 1])
    down = smooth(-0.05, -0.55, (n @ head_frame()[1])[:, 2])
    lip_up = np.maximum(smooth(0.007, 0.002, np.abs(h[:, 2] - line_up)), down * smooth(-0.066, -0.074, h[:, 2])) * smooth(0.19, 0.22, h[:, 0]) * (1 - jawed)
    lip_low = smooth(0.015, 0.007, np.abs(j[:, 2] + 0.070)) * smooth(0.15, 0.20, j[:, 0]) * jawed
    corner = smooth(0.03, 0.012, np.linalg.norm((h - (0.212, 0.066, -0.082)) * (1, 0.8, 1), axis=1))
    mouth = np.where(jawed > 0.5, smooth(-0.080, -0.072, j[:, 2]) * (j[:, 1] < 0.045) * smooth(0.312, 0.295, j[:, 0]), smooth(-0.080, -0.072, h[:, 2]) * (h[:, 1] < 0.040) * (n @ head_frame()[1][:, 2] < -0.05)) * head * smooth(0.07, 0.10, h[:, 0]) * smooth(0.362, 0.345, h[:, 0])
    inner = smooth(0.05, 0.03, np.abs(m[:, 1]))
    spots = np.zeros(len(p))
    for row in range(4):
        for i in range(6):
            c = np.array([0.338 - 0.0125 * i - 0.004 * (row % 2), 0.0, -0.022 - 0.0105 * row - 0.0012 * i])
            spots = np.maximum(spots, smooth(0.0038, 0.0018, np.hypot(h[:, 0] - c[0], h[:, 2] - c[2])))
    spots *= (h[:, 1] > 0.03) * (1 - jawed)
    ear_local = h - (0.0, 0.1, 0.104)
    ear = smooth(0.075, 0.055, np.linalg.norm(ear_local, axis=1)) * smooth(0.055, 0.075, h[:, 2])
    _, axes = head_frame()
    forward = (n * np.stack([np.ones(len(p)), np.where(p[:, 1] >= 0, 1, -1), np.ones(len(p))], 1)) @ axes
    ear_back = ear * smooth(-0.1, -0.5, forward[:, 0]) * smooth(0.085, 0.10, h[:, 2]) * smooth(0.150, 0.138, h[:, 2])
    ear_in = ear * smooth(0.1, 0.5, forward[:, 0])
    pads_sole = smooth(-0.55, -0.85, n[:, 2]) * smooth(0.035, 0.02, p[:, 2])

    color = color * (1 + 0.10 * broad + 0.09 * fine)[:, None]
    color = mix(color, dark, (ear_back * 0.85)[:, None])
    color = mix(color, pale * 0.8, (ear_in * 0.6)[:, None])
    color = mix(color, dark, (spots * 0.8)[:, None])
    color = mix(color, dark, np.maximum.reduce([rim * 0.95, tear * 0.75, lash * 0.8, split * 0.9, lip_up * 0.92, lip_low * 0.92, corner * 0.85])[:, None])
    local_n = n @ head_frame()[1]
    nose = nose * smooth(0.05, 0.4, local_n[:, 0])
    nostril = smooth(0.0105, 0.006, np.linalg.norm((h - (0.376, 0.021, 0.009)) * (0.5, 0.8, 1.2), axis=1))
    leather = mix(srgb("#7a5244"), srgb("#2b1c18"), smooth(-0.3, 0.5, broad * 1.2 + fine * 0.8 + 0.25)[:, None])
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
    return np.clip(color, 0, 1), np.clip(length, 0, 1), bare


def mane_area(p):
    h = in_head(p)
    wide = np.abs(p[:, 1])
    behind = smooth(0.085, 0.045, h[:, 0] - 0.35 * np.maximum(-h[:, 2] - 0.02, 0) - 0.10 * np.maximum(0.05 - h[:, 1], 0))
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


def nearest(skin, tree, p):
    return skin.weights[np.array([tree.find(q)[1] for q in p])]


def dress(skin, look, rng):
    surface, tree = skin.surface, skin.tree()
    palette = [srgb(c) for c in look["mane"]]
    parts = []

    def grow(weights, paths, colors, widths, cling):
        n, r, _ = paths.shape
        flat = paths.reshape(-1, 3)
        normal = rows(surface.slope(flat, 5) + 0.35 * rng.normal(0, 1, (n, 1, 3)).repeat(r, 1).reshape(-1, 3) * 0.6)
        body = nearest(skin, tree, flat).reshape(n, r, -1)
        t = np.linspace(0, 1, r)[None, :, None]
        blend = np.clip(t * 1.6, 0, 1) * cling
        parts.append(ribbons(paths, normal.reshape(n, r, 3), np.sqrt(np.clip(colors, 0, 1)), widths, weights[:, None] * (1 - blend) + body * blend))

    count = look["strands"]
    roots, weights = skin.scatter(lambda q: mane_area(q) ** 1.2 * (1 + 1.6 * smooth(0.80, 0.9, q[:, 0])), count, rng)
    normal = surface.slope(roots)
    h = in_head(roots)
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
    grow(weights, paths, colors, widths * 0.62, 0.55)

    chin_origin, chin_axes = jaw_frame()
    chin = chin_origin + chin_axes @ np.array([0.30, 0, -0.135])
    n = 900
    roots, weights = skin.scatter(lambda q: smooth(0.062, 0.02, np.linalg.norm((q - chin) * (0.8, 1, 1), axis=1)), n, rng)
    normal = surface.slope(roots)
    fall = rows(chin_axes @ np.array([-0.45, 0, -1.0]))
    paths = comb(surface, roots, normal * 0.5 + fall, lambda q: np.tile(fall, (len(q), 1)), rng.uniform(0.012, 0.036, n), rng.uniform(0, 0.012, n), 5, np.full(n, 0.1), rng, 0.06)
    paths, _ = gather(paths, 40, 0.6, rng)
    beard = mix(srgb(look["beard"]), srgb(look["base"]), rng.uniform(0.0, 0.7, (n, 1))) * 0.8
    grow(weights, paths, beard[:, None].repeat(6, 1), rng.uniform(0.2, 0.42, (n, 1)) * np.linspace(1, 0.15, 6)[None], 0.0)

    end = np.array(lion.TAIL[-1])
    n = 1300
    roots, weights = skin.scatter(lambda q: smooth(0.13, 0.02, np.linalg.norm(q - end, axis=1)), n, rng)
    normal = surface.slope(roots)
    along = rows(np.array(lion.TAIL[-1]) - np.array(lion.TAIL[-2]))
    paths = comb(surface, roots, normal * 0.35 + along + rng.normal(0, 0.1, (n, 3)), lambda q: np.tile(along, (len(q), 1)), rng.uniform(0.06, 0.13, n), rng.uniform(0, 0.02, n), 5, np.full(n, 0.05), rng, 0.05)
    paths, _ = gather(paths, 50, 0.6, rng)
    colors = (srgb(look["tuft"]) * rng.uniform(0.6, 1.6, (n, 1)))[:, None].repeat(6, 1)
    grow(weights, paths, colors, rng.uniform(0.35, 0.7, (n, 1)) * np.linspace(1, 0.15, 6)[None], 0.0)

    origin, axes = head_frame()
    whiskers, held = [], []
    for side in (1, -1):
        for row in range(4):
            for i in range(5):
                root = np.array([[0.336 - 0.0125 * i, 0.075, -0.022 - 0.0105 * row - 0.0012 * i]])
                w = (root * (1, side, 1)) @ axes.T + origin
                for _ in range(6):
                    w = w - surface.slope(w) * surface.distance(w)[:, None]
                heading = axes @ np.array([-0.35 - 0.16 * i, side * 1.0, 0.16 - 0.16 * row]) + rng.normal(0, 0.05, 3)
                reach = rng.uniform(0.09, 0.15) + 0.012 * i
                s = np.linspace(0, 1, 7)[:, None]
                whiskers.append(w + rows(heading[None]) * reach * s + np.array([0, 0, -1]) * reach * 0.28 * s**2 + (axes @ np.array([-1, 0, 0])) * reach * 0.25 * s**2)
                held.append(nearest(skin, tree, w)[0])
    whiskers, held = np.array(whiskers), np.array(held)
    n = len(whiskers)
    body = ribbons(whiskers, np.tile(np.array([0, 0, 1.0]), (n, 7, 1)), np.full((n, 7, 3), look["whiskers"]), 0.26 * np.linspace(1, 0.25, 7)[None].repeat(n, 0), np.repeat(held[:, None], 7, 1))
    return parts, body


def collar(surface, x, tilt_back, gap, count=90):
    angles = np.linspace(0, 2 * np.pi, count)
    path = np.tile(np.array([x, 0.0, 1.06]), (count, 1))
    heading = np.stack([tilt_back * np.cos(angles) * -1, np.sin(angles), np.cos(angles)], 1)
    heading = rows(heading)
    for _ in range(260):
        path += heading * 0.003 * (surface.distance(path) < gap)[:, None]
    for _ in range(6):
        path = 0.5 * path + 0.25 * (np.roll(path[:-1], 1, 0)[np.r_[0 : count - 1, 0]] + np.roll(path[:-1], -1, 0)[np.r_[0 : count - 1, 0]])
    return path


def adorn(skin, name, rng):
    surface, tree = skin.surface, skin.tree()
    parts = []

    def pin(shape, turn, at, scale, own=False):
        vertices, faces, uvs, colors = shape.arrays()
        points = vertices @ turn.T * scale + at
        normal = np.zeros_like(points)
        a, b, c = (points[faces[:, i]] for i in range(3))
        for i in range(4):
            np.add.at(normal, faces[:, i], np.cross(b - a, c - a))
        weights = nearest(skin, tree, points) if own else np.repeat(nearest(skin, tree, np.asarray(at)[None]), len(points), 0)
        parts.append({"position": points, "normal": rows(normal), "uv": uvs * (1, -1) + (0, 1), "color": np.clip(colors, 0, 1), "weights": weights, "faces": np.concatenate([faces[:, [0, 1, 2]], faces[:, [0, 2, 3]]])})

    def frame(out):
        side = rows(np.cross(out, [0.3, 0.2, 0.9])[None])[0]
        return np.stack([side, np.cross(out, side), out], 1)

    still = np.eye(3)
    if name == "pride":
        for x, back, gap, leaves in ((0.60, 0.5, 0.075, 46), (0.52, 0.75, 0.085, 34)):
            path = collar(surface, x, back, gap)
            path += 0.008 * np.stack([noise(path, 14, 5 + i, 1) for i in range(3)], 1)
            shape = plants.Shape()
            shape.tube(path, np.full(len(path), 0.0042), "bark", 5, tint=0.5)
            for i in range(leaves):
                j = int(rng.integers(1, len(path) - 1))
                out = surface.slope(path[j : j + 1], 5)[0]
                size = rng.uniform(0.03, 0.055)
                shape.leaf(path[j], rows((out * 0.5 + rng.normal(0, 0.6, 3) + (0, 0, -0.5))[None])[0], size, size * 0.8, "ivy" if rng.random() < 0.7 else "young", "heart", facing=out, droop=0.8, fold=0.2, wave=0.1, rows=5, columns=4, tint=rng.uniform(0.3, 0.9), shade=(0.8, 1.0))
            pin(shape, still, np.zeros(3), 1.0, True)
            for i in range(9 if x > 0.55 else 4):
                j = int(len(path) * (0.06 + 0.88 * rng.random()))
                out = surface.slope(path[j : j + 1], 5)[0]
                flower = plants.marigold(rng, 1, 0.035) if i % 3 else plants.orchid(rng, 3, 0.11, 0)
                pin(flower, frame(out), path[j] - out * 0.012, rng.uniform(0.62, 0.95) if i % 3 else 0.62)
    else:
        for x, back, gap in ((0.61, 0.5, 0.062), (0.55, 0.7, 0.078), (0.50, 0.95, 0.07)):
            path = collar(surface, x, back, gap)
            path += 0.017 * np.stack([noise(path, 11, 15 + i, 2) for i in range(3)], 1)
            shape = plants.Shape()
            shape.tube(path, 0.0058 + 0.0016 * np.sin(np.arange(len(path)) * 0.7), "thorn", 6, tint=0.3)
            for j in range(1, len(path) - 1, 1):
                out = surface.slope(path[j : j + 1], 5)[0]
                along = rows((path[j + 1] - path[j - 1])[None])[0]
                aim = rows((out * rng.uniform(0.2, 1.0) + np.cross(along, out) * rng.uniform(-1, 1))[None])[0]
                size = rng.uniform(0.016, 0.036)
                tip = path[j] + aim * size - along * size * 0.4
                shape.tube([path[j], (path[j] + tip) / 2 + along * 0.002, tip], [0.0046, 0.0024, 0.0003], "thorn", 4, tint=0.8, shade=(0.8, 1.2))
            pin(shape, still, np.zeros(3), 1.0, True)
            for i in range(5):
                j = int(rng.integers(4, len(path) - 4))
                out = surface.slope(path[j : j + 1], 5)[0]
                if out[2] > 0.55:
                    continue
                bone = plants.Shape()
                size = rng.uniform(0.035, 0.06)
                bone.tube([[0, 0, 0.0], [size * 0.12, 0, -size * 0.5], [-size * 0.05, 0, -size]], [size * 0.13, size * 0.11, 0.0006], "fungus", 7, tint=0.95, shade=(0.85, 1.1))
                pin(bone, still, path[j] + out * 0.012, 1.0)
    return join(parts)


def join(parts):
    out = {k: np.concatenate([p[k] for p in parts]) for k in parts[0] if k != "faces"}
    faces, start = [], 0
    for p in parts:
        faces.append(p["faces"] + start)
        start += len(p["position"])
    out["faces"] = np.concatenate(faces)
    return out


def shuffled(part, rows_each, rng):
    each = (rows_each - 1) * 2
    groups = part["faces"].reshape(-1, each, 3)
    part["faces"] = groups[rng.permutation(len(groups))].reshape(-1, 3)
    return part


def eyes(order, look):
    parts = []
    origin, axes = head_frame()
    turn = np.linspace(0, np.pi, 25)
    around = np.linspace(0, 2 * np.pi, 33)
    T, A = np.meshgrid(turn, around, indexing="ij")
    ball = np.stack([np.cos(T), np.sin(T) * np.cos(A), np.sin(T) * np.sin(A)], -1).reshape(-1, 3)
    quads = grid_faces(25, 33)
    faces = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    for side, s in (("L", 1), ("R", -1)):
        flip = np.array([1, s, 1])
        gaze = axes @ np.diag(flip) @ GAZE @ np.diag(flip)
        bulge = 1 + 0.07 * smooth(0.72, 1.0, ball[:, 0])
        points = (ball * bulge[:, None] * EYE_RADIUS) @ gaze.T + origin + axes @ (EYE * flip)
        weights = np.zeros((len(points), len(order)))
        weights[:, order.index(f"eye_{side}")] = 1
        parts.append({"position": points, "normal": ball @ gaze.T, "uv": ball[:, 1:] * (s, 1) * 0.5 + 0.5, "color": np.stack([np.clip(ball[:, 0], 0, 1), np.full(len(ball), float(look["scarred"] and s > 0)), np.full(len(ball), float(look["scarred"])), np.ones(len(ball))], 1), "weights": weights, "faces": faces})
    return join(parts)


def hard(order):
    parts = []
    for bone, vertices, quads, colors in lion.mouthful() + [(b.replace("hand.toes.", "fingers_").replace("foot.toes.", "toes_"), *rest) for b, *rest in lion.claws()]:
        faces = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
        a, b, c = (vertices[faces[:, i]] for i in range(3))
        face_normal = np.cross(b - a, c - a)
        normal = np.zeros_like(vertices)
        for i in range(3):
            np.add.at(normal, faces[:, i], face_normal)
        middle = vertices.reshape(-1, len(vertices) // 9 if len(vertices) == 90 else 8, 3).mean(1)
        center = np.repeat(middle, len(vertices) // len(middle), 0)
        if ((vertices - center) * normal).sum() < 0:
            normal, faces = -normal, faces[:, ::-1]
        weights = np.zeros((len(vertices), len(order)))
        weights[:, order.index(bone)] = 1
        parts.append({"position": vertices, "normal": rows(normal), "uv": np.zeros((len(vertices), 2)), "color": np.concatenate([np.sqrt(colors), np.ones((len(colors), 1))], 1), "weights": weights, "faces": faces})
    vertices, quads = lion.tongue()
    mesh = bpy.data.meshes.new("tongue")
    mesh.from_pydata(vertices.tolist(), [], quads.tolist())
    normal = np.empty(len(vertices) * 3, np.float32)
    mesh.vertices.foreach_get("normal", normal)
    weights = np.zeros((len(vertices), len(order)))
    weights[:, order.index("jaw")] = 1
    pink = np.sqrt(srgb("#a24a48")) * np.ones((len(vertices), 1))
    parts.append({"position": vertices, "normal": normal.reshape(-1, 3), "uv": np.ones((len(vertices), 2)), "color": np.concatenate([pink, np.ones((len(pink), 1))], 1), "weights": weights, "faces": np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])})
    return join(parts)


def main():
    maps, geometry, name = sys.argv[sys.argv.index("--") + 1 :][:3]
    quick = os.environ.get("QUICK") == "1"
    look = LOOKS[name]
    rng = np.random.default_rng(look["seed"])
    began = time.time()
    log = lambda what: print(f"LION {name} {what} {time.time() - began:.1f}s", flush=True)
    for item in list(bpy.data.objects):
        bpy.data.objects.remove(item)
    flesh = lion.sculpt(0.004 if quick else 0.003, look["lean"])
    skin = Skin(flesh, 34000)
    log(f"mesh {len(skin.points)} points {len(skin.faces)} faces")
    skin.rig(skeleton(), TRUNK, trunk_only(0.006), limbs())
    log(f"weights, unheld {int((skin.weights.sum(1) < 0.01).sum())}")
    upper, lower = only(0.004, lion.skull), only(0.004, lion.jaw)
    refine(skin, upper, lower)
    parts, whiskers = dress(skin, look, rng)
    log("hair")
    parcel = Parcel(skin.bones)
    source, uvs, faces = skin.flatten()
    direction = flow(skin.points)
    direction = rows(direction - skin.normals * (direction * skin.normals).sum(1, keepdims=True))
    parcel.add("skin", {"position": skin.points[source], "normal": skin.normals[source], "uv": uvs, "tangent": direction[source], "weights": skin.weights[source], "faces": faces})
    parcel.add("mane", shuffled(parts[0], 8, rng))
    parcel.add("tuft", shuffled(join(parts[1:]), 6, rng))
    parcel.add("dress", adorn(skin, name, rng))
    parcel.add("whiskers", whiskers)
    parcel.add("eyes", eyes(skin.order, look))
    parcel.add("hard", hard(skin.order))
    os.makedirs(geometry, exist_ok=True)
    parcel.write(f"{geometry}/{name}_lion_raw.glb")
    log("model")
    size = 1024 if quick else 2048
    place, facing, found = skin.atlas(size)
    p, n = place[found].astype(np.float64), facing[found].astype(np.float64)
    color, length, bare = coat(p, n, belongs_to_jaw(p, upper, lower), look)
    hidden = mane_area(p)
    albedo, data = np.zeros((size, size, 3), np.float32), np.zeros((size, size, 3), np.float32)
    root = mix(srgb(look["mane"][1]), srgb(look["mane"][2]), smooth(0.9, 0.5, p[:, 0])[:, None]) * 0.5
    albedo[found] = mix(color, root, (hidden * 0.9)[:, None])
    along = flow(p)
    along = rows(along - n * (along * n).sum(1, keepdims=True))
    lie = np.clip(0.5 + 1.1 * streaks(p, along, 330.0, 0.016, 21) + 0.7 * streaks(p, along, 120.0, 0.03, 22), 0, 1)
    data[found] = np.stack([length, bare, lie], 1)
    save(f"{maps}/{name}_lion_albedo.webp", encode(spread(albedo, found)), 92)
    save(f"{maps}/{name}_lion_coat.webp", spread(data, found), 92)
    log(f"maps, doubled {skin.doubled} of {int(found.sum())}")


if __name__ == "__main__":
    main()
