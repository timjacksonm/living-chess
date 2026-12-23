import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from animal import Surface, to_segment
from fields import smooth, srgb
from flesh import Flesh, swing, tilt
from lion import Placed, horn, roll
from shapes import curve

SIDE = (0, 1, 0)
DOWN = tilt(np.pi / 2)
HEAD = np.array([0.660, 0.0, 1.450])
PITCH = 0.0
GAPE = 0.16
HINGE = np.array([0.060, 0.0, -0.170])
EYE = np.array([0.262, 0.1720, -0.0150])
EYE_RADIUS = 0.0235
GAZE = swing(1.05) @ tilt(0.08)
EAR = (np.array([0.030, 0.205, 0.040]), np.array([-0.480, 0.400, 0.000]))

JOINTS = {
    "scapula": (0.320, 0.140, 1.400),
    "shoulder": (0.440, 0.215, 1.040),
    "elbow": (0.320, 0.232, 0.760),
    "wrist": (0.372, 0.222, 0.345),
    "knuckle": (0.388, 0.222, 0.085),
    "hip": (-0.660, 0.165, 1.150),
    "stifle": (-0.545, 0.225, 0.710),
    "hock": (-0.710, 0.212, 0.290),
    "ball": (-0.680, 0.212, 0.080),
}
TAIL = [(-0.965, 0, 1.300), (-1.040, 0, 1.215), (-1.066, 0, 1.095), (-1.072, 0, 0.970), (-1.076, 0, 0.845), (-1.080, 0, 0.720), (-1.086, 0, 0.605)]
TRUNK = np.array([(0.300, 0, 0.020), (0.425, 0, -0.130), (0.490, 0, -0.340), (0.515, 0, -0.570), (0.522, 0, -0.790), (0.535, 0, -0.985), (0.580, 0, -1.145), (0.665, 0, -1.225)])

SPINE = [(-0.660, 0, 1.230), (-0.440, 0, 1.290), (-0.170, 0, 1.310), (0.110, 0, 1.320), (0.420, 0, 1.360), (0.550, 0, 1.410)]
RIBS = (-0.10, 0, 1.12)
SNOUT = (0.30, 0, 0.0)
CHIN = (0.34, 0, -0.34)
LIP = np.array([0.30, 0.080, -0.170])
TOE = np.array([0.070, 0, -0.045])
CAGE = ((-0.62, -0.40, 0.10, 0.34), (0.14, 0.33), (0.80, 0.95))
LIMBS = {
    "scapula": (0.160, 1.3),
    "humerus": (0.170, 1.8),
    "forearm": (0.135, 2.0),
    "hand": (0.125, 2.0),
    "fingers": (0.135, 2.0),
    "femur": (0.215, 1.7),
    "tibia": (0.140, 2.0),
    "foot": (0.120, 2.0),
    "toes": (0.130, 2.0),
}
TAIL_REACH = (0.060, 0.034)
SIZE = 1.5
HEAD_SIZE = 1.9
VOXEL = 0.0052
TRIANGLES = 34000
TEXTURE = 2048
BOUNDS = ((-1.15, 0, 0.60), (1.45, 0.55, 1.95))


def torso(f, lean=0.0):
    f.loft(
        [
            (x, c + lean * tuck * 0.02, h * (1 - 0.03 * lean) - lean * tuck * 0.02, w * (1 - 0.10 * lean))
            for x, c, h, w, tuck in [
                (-1.040, 1.060, 0.060, 0.050, 0),
                (-0.985, 1.065, 0.215, 0.150, 0),
                (-0.850, 1.095, 0.345, 0.260, 0.3),
                (-0.640, 1.120, 0.430, 0.345, 0.8),
                (-0.360, 1.130, 0.460, 0.410, 1),
                (-0.060, 1.150, 0.435, 0.405, 0.7),
                (0.180, 1.180, 0.395, 0.340, 0.2),
                (0.350, 1.205, 0.335, 0.255, 0),
                (0.460, 1.235, 0.235, 0.180, 0),
            ]
        ],
        0.05,
        power=2.2,
    )
    f.cord([(0.36, 0, 1.575), (0.18, 0, 1.600), (-0.08, 0, 1.575), (-0.34, 0, 1.590), (-0.56, 0, 1.575), (-0.78, 0, 1.455), (-0.96, 0, 1.290)], [0.050, 0.048, 0.040, 0.038, 0.050, 0.050, 0.045], 0.12)
    f.ball((-0.560, 0.150, 1.490), (0.100, 0.075, 0.075), 0.10)
    f.cord([(-0.600, 0.170, 1.440), (-0.760, 0.180, 1.300), (-0.880, 0.120, 1.130)], [0.070, 0.090, 0.080], 0.09)


def neck(f):
    f.loft(
        [(-0.20, 0.0, 0.320, 0.230), (0.02, 0.005, 0.310, 0.235), (0.20, 0.010, 0.280, 0.215), (0.36, 0.010, 0.220, 0.180)],
        0.10,
        (np.array([0.340, 0, 1.320]), tilt(-0.22)),
    )


def pillar(f, top, width, base):
    f.loft(
        [(-0.05, 0.0, 0.092 * width, 0.088 * width), (0.02, 0.0, 0.106 * width, 0.100 * width), (0.10, 0.0, 0.112 * width, 0.106 * width), (0.185, 0.008, 0.128 * width, 0.122 * width), (0.250, 0.014, 0.144 * width, 0.136 * width), (0.285, 0.014, 0.138 * width, 0.130 * width)],
        0.05,
        (np.array([top[0], top[1], 0.290]), DOWN),
        2.3,
    )
    for angle, size in ((0.0, 1.0), (0.62, 0.94), (-0.62, 0.94), (1.18, 0.78), (-1.18, 0.78))[: 5 if base else 3]:
        spot = np.array([top[0] + 0.012, top[1], 0.052]) + np.array([np.cos(angle) * 0.146, np.sin(angle) * 0.136, 0]) * width
        f.ball(spot, (0.0165 * size, 0.034 * size, 0.037 * size), 0.006, swing(angle) @ tilt(-0.20))


def foreleg(f):
    top, point, elbow, wrist, knuckle = (np.array(JOINTS[k]) for k in ("scapula", "shoulder", "elbow", "wrist", "knuckle"))
    f.ball((0.330, 0.170, 1.200), (0.170, 0.120, 0.300), 0.12)
    f.muscle(top + (0.02, 0.05, -0.05), point + (0.0, 0.0, -0.02), 0.150, (0.03, 0.05, 0), 0.09, (SIDE, 0.6), ends=0.5)
    f.muscle(top + (-0.10, 0.07, -0.18), elbow + (-0.03, 0.0, 0.02), 0.165, (0.0, 0.05, 0), 0.08, (SIDE, 0.62), 0.5, 0.6)
    f.cord([point + (-0.01, -0.01, 0.03), (point + elbow) / 2 + (0.015, 0, 0), elbow + (0.01, 0, 0)], [0.162, 0.144, 0.124], 0.08)
    f.cord([elbow, (elbow + wrist) / 2 + (0.0, 0, 0), wrist], [0.124, 0.108, 0.097], 0.05)
    f.ball(elbow + (-0.085, 0, 0.03), (0.055, 0.055, 0.075), 0.06)
    f.ball(wrist + (0.012, 0, 0.01), (0.099, 0.095, 0.095), 0.05)
    pillar(f, knuckle + (-0.012, 0, 0), 0.91, True)


def hindleg(f):
    hip, stifle, hock, ball = (np.array(JOINTS[k]) for k in ("hip", "stifle", "hock", "ball"))
    f.ball(hip + (-0.04, 0.02, -0.06), (0.225, 0.150, 0.340), 0.12)
    f.muscle(hip + (0.06, 0.02, 0.08), stifle + (0.0, 0.0, 0.02), 0.195, (0.03, 0.03, 0.0), 0.10, (SIDE, 0.70), 0.45, 0.62)
    f.muscle((-0.88, 0.10, 1.06), hock + (-0.02, 0.0, 0.10), 0.140, (-0.02, 0.05, 0.0), 0.09, (SIDE, 0.75), 0.40, 0.55)
    f.ball(stifle + (0.020, 0, 0.0), (0.118, 0.108, 0.115), 0.07)
    f.cord([stifle, (stifle + hock) / 2 + (0.0, 0, 0), hock], [0.128, 0.104, 0.092], 0.06)
    f.ball(hock + (-0.050, 0, 0.0), (0.075, 0.080, 0.075), 0.05)
    pillar(f, ball + (-0.022, 0, 0), 0.85, False)


def tail(f):
    f.cord(TAIL, [0.072, 0.042, 0.033, 0.028, 0.0235, 0.020, 0.018], 0.05, count=48)


def head_frame():
    return HEAD, tilt(PITCH)


def jaw_frame():
    origin, axes = head_frame()
    turn = tilt(GAPE)
    return origin + axes @ (HINGE - turn @ HINGE), axes @ turn


def trunk_path(count):
    return curve(TRUNK, count)


THICK = [0.168, 0.136, 0.110, 0.092, 0.078, 0.066, 0.055, 0.043]


def skull(f):
    h = Placed(f, *head_frame())
    h.ball((0.060, 0.0, 0.020), (0.250, 0.215, 0.270), 0.08)
    h.ball((0.115, 0.075, 0.170), (0.155, 0.120, 0.130), 0.09)
    h.ball((0.200, 0.0, 0.070), (0.180, 0.150, 0.170), 0.10)
    h.ball((0.120, 0.105, -0.200), (0.165, 0.105, 0.150), 0.09)
    h.cord([(0.080, 0.180, 0.040), (0.170, 0.186, -0.030), (0.250, 0.150, -0.110)], [0.050, 0.046, 0.055], 0.07)
    h.cord([(0.170, 0.148, 0.085), (0.262, 0.158, 0.050), (0.330, 0.128, -0.005)], [0.036, 0.036, 0.034], 0.045)
    h.cord([(0.190, 0.172, -0.070), (0.262, 0.168, -0.062), (0.325, 0.136, -0.080)], [0.028, 0.030, 0.030], 0.040)
    h.cord([(0.215, 0.085, -0.120), (0.315, 0.108, -0.215), (0.352, 0.113, -0.300)], [0.085, 0.070, 0.054], 0.06)
    h.cord(TRUNK, THICK, 0.09, (SIDE, 0.90), 40)
    f.etch(folds, HEAD + (0.25, 0, -1.30), HEAD + (0.78, 0.18, 0.05))
    f.etch(temples, HEAD + (-0.02, 0.05, -0.30), HEAD + (0.42, 0.30, 0.24))
    tip, last = TRUNK[-1], TRUNK[-1] - TRUNK[-2]
    out = last / np.linalg.norm(last)
    h.ball(tip + out * 0.018, (0.036, 0.040, 0.036), 0.020)
    h.ball(tip + out * 0.052 + (0.0, 0, 0.026), (0.024, 0.017, 0.012), 0.014, tilt(-0.35))
    h.ball(tip + out * 0.044 + (0.0, 0, -0.026), (0.018, 0.020, 0.011), 0.014)
    h.ball(tip + out * 0.052 + (0, 0.0145, 0.0), (0.022, 0.0088, 0.0115), 0.006, tilt(-0.4), True)


def temples(x, y, z):
    x, z = x - HEAD[0], z - HEAD[2]
    hollow = 0.034 * np.exp(-(((x - 0.120) / 0.050) ** 2) - ((z - 0.075) / 0.062) ** 2)
    cheek = 0.022 * np.exp(-(((x - 0.200 - 0.35 * (z + 0.13)) / 0.035) ** 2) - ((z + 0.155) / 0.060) ** 2)
    away = np.sqrt((x - EYE[0]) ** 2 + ((z - EYE[2]) * 1.15) ** 2) / EYE_RADIUS
    socket = 0.0050 * (0.5 - 0.5 * np.cos(2 * np.pi * (away - 1.5) / 0.92)) * smooth(1.6, 2.1, away) * smooth(4.6, 3.0, away)
    return (hollow + cheek + socket) * smooth(0.08, 0.13, y)


def folds(x, y, z):
    p = np.stack(np.broadcast_arrays(x - HEAD[0], y * 0, z - HEAD[2]), -1).reshape(-1, 3)
    path = trunk_path(60)
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    best, along = np.full(len(p), 9.0), np.zeros(len(p))
    for i in range(len(path) - 1):
        away, t = to_segment(p, path[i], path[i + 1])
        along = np.where(away < best, length[i] + t * (length[i + 1] - length[i]), along)
        best = np.minimum(best, away)
    beat = along / (0.046 - 0.016 * along)
    ring = 0.5 - 0.5 * np.cos(2 * np.pi * beat)
    deep = 0.0055 * ring**2.5 * smooth(0.10, 0.30, along) * smooth(1.50, 1.35, along)
    return deep.reshape(np.broadcast_shapes(x.shape, y.shape, z.shape))


def mouth(f):
    h = Placed(f, *head_frame())
    h.loft([(0.120, -0.262, 0.018, 0.060), (0.230, -0.262, 0.024, 0.072), (0.330, -0.258, 0.020, 0.052), (0.400, -0.250, 0.012, 0.030)], 0.012, 2.4, True)


def jaw(f):
    j = Placed(f, *jaw_frame())
    j.loft([(0.020, -0.290, 0.075, 0.105), (0.120, -0.320, 0.062, 0.098), (0.220, -0.330, 0.048, 0.074), (0.310, -0.338, 0.036, 0.050), (0.385, -0.350, 0.023, 0.028), (0.425, -0.360, 0.010, 0.012)], 0.05, 2.3)
    j.loft([(0.140, -0.278, 0.018, 0.050), (0.260, -0.290, 0.017, 0.040), (0.370, -0.318, 0.012, 0.020)], 0.010, 2.4, True)


def face(f):
    h = Placed(f, *head_frame())
    h.ball(EYE + GAZE @ (0.028, 0.0, 0.0), (0.022, 0.030, 0.018), 0.030, GAZE, True)
    h.ball(EYE, EYE_RADIUS + 0.0068, 0.016)
    h.ball(EYE + GAZE @ (0.0190, 0, -0.0010), (0.0235, 0.0215, 0.0110), 0.004, GAZE @ roll(0.22), True)
    h.ball(EYE, EYE_RADIUS, 0.001, None, True)


EAR_AXES = np.array([[-0.92, 0.36, 0.0], [0.39, 0.92, 0.0], [0.0, 0.0, 1.0]])
EAR_AXES[:, 0] /= np.linalg.norm(EAR_AXES[:, 0])
EAR_AXES[:, 1] = np.cross(EAR_AXES[:, 2], EAR_AXES[:, 0])
EAR_ROOT = np.array([0.050, 0.196, 0.030])
EAR_MIDDLE = EAR_ROOT + EAR_AXES @ np.array([0.285, 0, -0.010])


def ear_outline(angle):
    ear = 0.335 + 0.046 * np.sin(angle) + 0.030 * np.cos(2 * angle + 0.5) - 0.010 * np.cos(3 * angle)
    lobe = 0.105 * np.exp(-(((angle + 1.95) / 0.42) ** 2))
    return ear + lobe + 0.006 * np.sin(7 * angle) + 0.004 * np.sin(13 * angle + 1)


def ear_bend(along, up):
    out = along + 0.29
    angle = np.arctan2(up, along + 0.36)
    pleat = 0.0085 * np.sin(angle * 13 + 0.6) + 0.0045 * np.sin(angle * 29 + 2 * along)
    lobe = -0.09 * smooth(0.0, -0.22, up) * smooth(-0.27, -0.10, along)
    return lobe - 0.12 * out * out + 0.012 * np.sin(up * 9 + 0.8) * smooth(0.05, 0.45, out) + pleat * smooth(0.12, 0.45, np.hypot(up, along + 0.36)) + 0.055 * smooth(0.20, 0.34, up) * smooth(0.02, 0.20, out)


def ear(f):
    h = Placed(f, *head_frame())
    f.sheet(h.at(EAR_MIDDLE), EAR_AXES, 0.50, 0.0105, ear_bend, ear_outline, 0.010)
    top, low = EAR_ROOT + (0.0, -0.012, 0.215), EAR_ROOT + (0.02, -0.012, -0.200)
    h.cord([top, EAR_ROOT + (0, -0.006, 0), low], [0.026, 0.034, 0.024], 0.030)


def ribs(x, y, z):
    across = (x + 0.16 * (z - 1.3)) / 0.092
    wave = 0.5 - 0.5 * np.cos(2 * np.pi * across)
    along = smooth(-0.56, -0.40, x) * smooth(0.10, -0.06, x)
    return 0.010 * wave**1.3 * along * smooth(0.92, 1.05, z) * smooth(1.52, 1.40, z) * smooth(0.10, 0.24, y)


def hollows(x, y, z):
    flank = np.exp(-(((x + 0.52) / 0.11) ** 2) - ((z - 1.25) / 0.13) ** 2)
    back = np.exp(-((y - 0.10) / 0.06) ** 2) * smooth(1.40, 1.50, z) * smooth(0.25, 0.10, x) * smooth(-0.90, -0.75, x)
    return 0.024 * flank * smooth(0.10, 0.22, y) + 0.020 * back


def sculpt(voxel, lean=0.0, low=(-1.16, 0, -0.03), high=(1.46, 0.62, 1.88)):
    f = Flesh(low, high, voxel)
    torso(f, lean)
    foreleg(f)
    hindleg(f)
    tail(f)
    neck(f)
    f.soften(0.020, lambda x, y, z: np.minimum((0.60 - x) / 0.1, (z - 0.12) / 0.06) * np.ones_like(y))
    if lean > 0.5:
        f.etch(ribs, (-0.60, 0.08, 0.88), (0.14, 0.50, 1.56))
        f.etch(hollows, (-0.98, 0.0, 0.90), (0.30, 0.50, 1.66))
    skull(f)
    mouth(f)
    jaw(f)
    face(f)
    ear(f)
    return f


def extra_bones():
    origin, axes = head_frame()
    points = origin + TRUNK @ axes.T
    end = points[-1] + (points[-1] - points[-2]) * 0.5
    return [(f"trunk{i + 1}", f"trunk{i}" if i else "head", points[i], points[i + 1] if i + 1 < len(points) else end) for i in range(len(points))]


def hold(skin, slot):
    w, p = skin.weights, skin.points
    h = (p - HEAD) @ head_frame()[1]
    alone = Flesh(HEAD + (-0.70, 0, -0.48), HEAD + (0.12, 0.56, 0.50), VOXEL * 1.4)
    ear(alone)
    rest = Flesh(HEAD + (-0.70, 0, -0.48), HEAD + (0.12, 0.56, 0.50), VOXEL * 1.4)
    torso(rest)
    neck(rest)
    foreleg(rest)
    skull(rest)
    near = (h[:, 0] > -0.68) & (h[:, 0] < 0.10) & (np.abs(h[:, 2]) < 0.48)
    q = p[near]
    apart = Surface(rest).distance(q) - np.maximum(Surface(alone).distance(q), 0)
    flap = np.zeros(len(p))
    flap[near] = smooth(0.006, 0.050, apart)
    for side, mask in (("L", p[:, 1] >= 0), ("R", p[:, 1] < 0)):
        share = flap * mask
        w *= (1 - share)[:, None]
        w[:, slot[f"ear_{side}"]] += share
    path = np.concatenate([TRUNK, [TRUNK[-1] * 1.5 - TRUNK[-2] * 0.5]])
    best, along = np.full(len(p), 9.0), np.zeros(len(p))
    for i in range(len(path) - 1):
        away, t = to_segment(h * (1, 0, 1), path[i], path[i + 1])
        along = np.where(away < best, i + t, along)
        best = np.minimum(best, away)
    jawed = w[:, slot["jaw"]]
    on = smooth(0.25, 1.05, along) * smooth(0.200, 0.150, best) * (np.abs(h[:, 1]) < 0.17) * (1 - jawed)
    tusk = smooth(0.060, 0.090, np.abs(h[:, 1])) * smooth(-0.36, -0.30, h[:, 2])
    on = on * (1 - tusk * smooth(1.9, 1.5, along))
    w *= (1 - on)[:, None]
    for i in range(len(TRUNK)):
        rise = smooth(-0.5, 0.5, along - i) if i else 1.0
        fall = smooth(0.5, -0.5, along - i - 1) if i + 1 < len(TRUNK) else 1.0
        w[:, slot[f"trunk{i + 1}"]] += on * rise * fall


IVORY = (srgb("#8d6f4a"), srgb("#e6d6b4"))
BROKEN = (srgb("#6d5335"), srgb("#a08a63"))


def mouthful():
    return tusks()


def tusk(side):
    head = Placed(None, *head_frame())
    path = [(0.330, 0.112, -0.240), (0.385, 0.128, -0.400), (0.445, 0.140, -0.570), (0.530, 0.140, -0.740)]
    thick = [0.0330, 0.0310, 0.0250, 0.0040]
    count = 26
    return np.array([head.at(p) for p in curve(np.array(path) * (1, side, 1), count)]), curve(np.array(thick)[:, None], count)[:, 0]


def tusks(broken=None):
    pieces = []
    for side, name in ((1, "L"), (-1, "R")):
        points, radii = tusk(side)
        if broken == name:
            points, radii = points[:13], radii[:13].copy()
            axes = head_frame()[1]
            points = np.concatenate([points, points[-1:] + axes @ (0.004, 0, -0.010), points[-1:] + axes @ (0.001, side * 0.006, 0.004)])
            radii = np.concatenate([radii, radii[-1:] * 0.62, [0.0015]])
        pieces.append(("head", *horn(list(points), radii, BROKEN if broken == name else IVORY, len(points), 18)))
    jaw_place = Placed(None, *jaw_frame())
    for side in (1, -1):
        spots = [jaw_place.at((x, side * 0.036, z)) for x, z in ((0.180, -0.292), (0.180, -0.272), (0.180, -0.266))]
        pieces.append(("jaw", *horn(spots, [0.020, 0.019, 0.008], IVORY)))
    return pieces


def tongue():
    f = Flesh(HEAD + (-0.10, 0, -0.62), HEAD + (0.50, 0.12, 0.00), 0.006)
    j = Placed(f, *jaw_frame())
    j.loft([(0.080, -0.286, 0.022, 0.034), (0.200, -0.280, 0.024, 0.036), (0.300, -0.294, 0.018, 0.028), (0.350, -0.308, 0.008, 0.014)], 0.006, 2.2)
    return f.mesh()


def claws():
    return []


def grown(look):
    return tusks(look["broken"])


CORE = (torso, neck, skull)
