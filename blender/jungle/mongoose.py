import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from fields import smooth, srgb
from flesh import Flesh, swing, tilt
from lion import Placed, horn, roll

SIDE = (0, 1, 0)
HEAD = np.array([0.440, 0.0, 0.505])
PITCH = -0.06
GAPE = 0.20
HINGE = np.array([0.045, 0.0, -0.022])
EYE = np.array([0.1010, 0.0345, 0.0165])
EYE_RADIUS = 0.0118
GAZE = swing(0.62) @ tilt(-0.06)
EAR = (np.array([0.006, 0.048, 0.012]), np.array([-0.004, 0.074, 0.036]))

JOINTS = {
    "scapula": (0.205, 0.045, 0.475),
    "shoulder": (0.300, 0.078, 0.315),
    "elbow": (0.205, 0.088, 0.225),
    "wrist": (0.235, 0.082, 0.082),
    "knuckle": (0.262, 0.082, 0.028),
    "hip": (-0.255, 0.060, 0.390),
    "stifle": (-0.155, 0.096, 0.235),
    "hock": (-0.312, 0.080, 0.125),
    "ball": (-0.268, 0.084, 0.028),
}
TAIL = [(-0.345, 0, 0.405), (-0.440, 0, 0.372), (-0.545, 0, 0.315), (-0.655, 0, 0.250), (-0.770, 0, 0.190), (-0.890, 0, 0.145), (-1.010, 0, 0.118)]


SPINE = [(-0.260, 0, 0.410), (-0.160, 0, 0.420), (-0.040, 0, 0.415), (0.080, 0, 0.415), (0.265, 0, 0.440), (0.350, 0, 0.470)]
RIBS = (0.05, 0, 0.35)
SNOUT = (0.21, 0, -0.01)
CHIN = (0.18, 0, -0.05)
LIP = np.array([0.140, 0.022, -0.012])
TOE = np.array([0.045, 0, -0.018])
CAGE = ((-0.16, -0.06, 0.12, 0.22), (0.03, 0.07), (0.24, 0.29))
LIMBS = {
    "scapula": (0.030, 1.2),
    "humerus": (0.034, 1.8),
    "forearm": (0.026, 2.0),
    "hand": (0.024, 2.0),
    "fingers": (0.024, 2.0),
    "femur": (0.050, 1.7),
    "tibia": (0.028, 2.0),
    "foot": (0.022, 2.0),
    "toes": (0.024, 2.0),
}
TAIL_REACH = (0.040, 0.030)
SIZE = 0.45
HEAD_SIZE = 0.6
VOXEL = 0.0020
TRIANGLES = 22000
TEXTURE = 1024
BOUNDS = ((-0.5, 0, 0.15), (0.72, 0.20, 0.66))


def torso(f, lean):
    f.loft(
        [
            (x, c + lean * tuck * 0.012, h * (1 - 0.05 * lean) - lean * tuck * 0.012, w * (1 - 0.12 * lean))
            for x, c, h, w, tuck in [
                (-0.380, 0.385, 0.030, 0.026, 0),
                (-0.330, 0.378, 0.068, 0.056, 0),
                (-0.250, 0.366, 0.092, 0.080, 0.4),
                (-0.150, 0.358, 0.104, 0.090, 1),
                (-0.030, 0.352, 0.112, 0.096, 1),
                (0.090, 0.350, 0.114, 0.096, 0.6),
                (0.200, 0.360, 0.112, 0.088, 0.1),
                (0.290, 0.382, 0.098, 0.074, 0),
                (0.350, 0.408, 0.070, 0.054, 0),
            ]
        ],
        0.02,
        power=2.1,
    )
    f.cord([(0.26, 0, 0.475), (0.12, 0, 0.462), (-0.04, 0, 0.462), (-0.18, 0, 0.462), (-0.30, 0, 0.435), (-0.37, 0, 0.395)], [0.022, 0.018, 0.018, 0.022, 0.024, 0.018], 0.05)
    f.muscle((-0.10, 0.066, 0.410), (0.24, 0.086, 0.300), 0.044, (0, 0.014, 0), 0.04, (SIDE, 0.45))


def neck(f):
    f.loft(
        [(-0.10, -0.012, 0.092, 0.062), (0.0, -0.006, 0.082, 0.064), (0.09, 0.0, 0.068, 0.060), (0.17, 0.002, 0.055, 0.052)],
        0.05,
        (np.array([0.300, 0, 0.430]), tilt(-0.52)),
    )


def foreleg(f):
    top, point, elbow, wrist, knuckle = (np.array(JOINTS[k]) for k in ("scapula", "shoulder", "elbow", "wrist", "knuckle"))
    f.muscle(top + (0.02, 0.02, -0.01), point + (0.005, 0.0, 0.0), 0.032, (0.010, 0.010, 0), 0.035, (SIDE, 0.6), ends=0.5)
    f.muscle(top + (-0.03, 0.02, -0.04), elbow + (-0.012, 0.0, 0.015), 0.038, (0.0, 0.009, 0), 0.03, (SIDE, 0.6), 0.5, 0.45)
    f.muscle(point + (0.0, 0.0, 0.01), elbow + (0.010, 0.0, -0.02), 0.029, (0.006, 0.002, 0), 0.03, None, 0.45, 0.62)
    f.ball(elbow + (-0.022, 0.0, 0.006), (0.016, 0.014, 0.018), 0.018)
    f.cord([elbow, (elbow + wrist) / 2, wrist], [0.030, 0.0235, 0.0200], 0.02)
    f.muscle(elbow + (0.018, 0.006, 0.0), wrist + (0.004, 0.0, 0.02), 0.025, (0.006, 0.004, 0.0), 0.016, None, 0.3, 0.5)
    f.ball(wrist, (0.022, 0.021, 0.021), 0.014)
    paw(f, wrist, knuckle, 0.0205, 0.030)


def paw(f, joint, knuckle, spread, reach):
    f.cord([joint + (0.0, 0, -0.006), knuckle + (-0.004, 0, 0.004)], [0.0195, 0.0215], 0.012, (SIDE, 1.15))
    f.ball(knuckle + (0.004, 0, -0.008), (0.026, 0.0255, 0.0185), 0.010)
    for across in (-1.0, -0.36, 0.36, 1.0):
        ahead = 0.009 if abs(across) < 0.5 else 0.0
        y = across * spread
        f.cord(
            [knuckle + (0.0, y * 0.8, 0.002), knuckle + (reach * 0.62 + ahead, y * 1.05, -0.004), knuckle + (reach + ahead, y * 1.12, -0.0165)],
            [0.0112, 0.0118, 0.0098],
            0.004,
            count=11,
        )


def hindleg(f):
    hip, stifle, hock, ball = (np.array(JOINTS[k]) for k in ("hip", "stifle", "hock", "ball"))
    f.ball(hip + (0.01, -0.012, -0.01), (0.090, 0.050, 0.070), 0.04)
    f.muscle(hip + (0.06, -0.01, 0.03), stifle + (0.01, 0.0, 0.01), 0.048, (0.010, 0.010, 0.0), 0.035, (SIDE, 0.65), 0.5, 0.5)
    f.muscle(hip + (-0.05, 0.0, 0.0), stifle + (-0.045, 0.004, -0.03), 0.046, (-0.006, 0.011, -0.004), 0.03, (SIDE, 0.62), 0.45, 0.5)
    f.ball(stifle + (0.006, 0, 0), (0.024, 0.021, 0.027), 0.018)
    f.cord([stifle + (-0.004, 0, -0.008), (stifle + hock) / 2 + (0.006, 0, 0.0), hock + (0.012, 0, 0.004)], [0.031, 0.0235, 0.0165], 0.018)
    f.muscle(stifle + (-0.03, 0.0, 0.0), hock + (0.006, 0, 0.03), 0.034, (-0.006, 0.002, 0.0), 0.014, (SIDE, 0.8), 0.35, 0.35)
    f.ball(hock + (-0.010, 0, 0.006), (0.0135, 0.0125, 0.0155), 0.010)
    f.cord([hock, (hock + ball) / 2, ball + (0, 0, 0.006)], [0.0180, 0.0165, 0.0195], 0.010)
    paw(f, ball + (-0.012, 0, 0.026), ball, 0.0195, 0.030)


def tail(f):
    f.cord(TAIL, [0.040, 0.034, 0.028, 0.022, 0.017, 0.012, 0.007], 0.03, count=48)


def head_frame():
    return HEAD, tilt(PITCH)


def jaw_frame():
    origin, axes = head_frame()
    turn = tilt(GAPE)
    return origin + axes @ (HINGE - turn @ HINGE), axes @ turn


def skull(f):
    h = Placed(f, *head_frame())
    h.ball((-0.025, 0.018, -0.016), (0.055, 0.042, 0.052), 0.04)
    h.loft(
        [
            (-0.050, 0.008, 0.042, 0.045),
            (0.000, 0.014, 0.051, 0.061),
            (0.045, 0.014, 0.050, 0.064),
            (0.085, 0.008, 0.044, 0.054),
            (0.120, -0.001, 0.034, 0.037),
            (0.155, -0.009, 0.026, 0.0255),
            (0.190, -0.013, 0.020, 0.0185),
            (0.212, -0.015, 0.014, 0.0135),
        ],
        0.030,
        2.2,
    )
    h.cord([(0.02, 0.048, -0.012), (0.065, 0.052, -0.013), (0.105, 0.040, -0.010)], [0.021, 0.020, 0.014], 0.026)
    h.cord([(0.120, 0.026, -0.024), (0.170, 0.0190, -0.0285), (0.200, 0.0130, -0.0290)], [0.0125, 0.0135, 0.0115], 0.012)
    h.cord([(0.076, 0.030, 0.037), (0.105, 0.036, 0.030)], [0.0085, 0.0075], 0.016)
    h.cord([(0.217, -0.0085, -0.006), (0.217, 0.0085, -0.006)], [0.0092, 0.0092], 0.005)
    h.ball((0.217, 0, -0.012), (0.0085, 0.0095, 0.009), 0.005)


def same(x):
    return x


def mouth(f, along=same):
    h = Placed(f, *head_frame(), along)
    h.loft([(0.055, -0.040, 0.012, 0.018), (0.110, -0.036, 0.011, 0.019), (0.165, -0.034, 0.009, 0.0135), (0.196, -0.035, 0.005, 0.008)], 0.004, 2.4, True)
    h.loft([(0.110, -0.068, 0.018, 0.05), (0.135, -0.0665, 0.030, 0.05), (0.240, -0.0640, 0.030, 0.05)], 0.004, 6.0, True)


def jaw(f, along=same):
    j = Placed(f, *jaw_frame(), along)
    j.loft(
        [
            (0.030, -0.040, 0.020, 0.040),
            (0.070, -0.048, 0.020, 0.036),
            (0.110, -0.052, 0.018, 0.027),
            (0.150, -0.054, 0.0160, 0.0195),
            (0.185, -0.053, 0.0140, 0.0150),
            (0.203, -0.052, 0.0090, 0.0100),
        ],
        0.012,
        2.3,
    )
    j.loft([(0.055, -0.036, 0.008, 0.020), (0.130, -0.037, 0.008, 0.0155), (0.186, -0.040, 0.005, 0.009)], 0.003, 2.4, True)


def face(f):
    h = Placed(f, *head_frame())
    h.ball(EYE + GAZE @ (0.014, 0.0, 0.0), (0.010, 0.014, 0.010), 0.012, GAZE, True)
    h.ball(EYE, EYE_RADIUS + 0.0024, 0.007)
    h.ball(EYE + GAZE @ (0.011, 0, -0.0006), (0.0130, 0.0118, 0.0074), 0.0018, GAZE @ roll(0.10), True)
    h.ball(EYE, EYE_RADIUS, 0.001, None, True)
    h.cord([(0.2275, 0.0052, -0.0055), (0.2245, 0.0098, -0.0045), (0.2165, 0.0165, -0.0005)], [0.0030, 0.0032, 0.0014], 0.002, carve=True)


def ear(f):
    h = Placed(f, *head_frame())
    turn = swing(0.95) @ roll(-0.35)
    center = np.array([0.000, 0.058, 0.022])
    h.cord([(0.012, 0.044, 0.010), center + (0, -0.006, -0.006)], [0.017, 0.016], 0.014)
    h.ball(center, (0.0100, 0.0225, 0.0205), 0.010, turn)
    h.ball(center + turn @ (0.011, 0, 0.0), (0.0115, 0.0160, 0.0140), 0.005, turn, True)


def ribs(x, y, z):
    across = (x + 0.2 * (z - 0.42)) / 0.030
    wave = 0.5 - 0.5 * np.cos(2 * np.pi * across)
    reach = smooth(-0.14, -0.06, x) * smooth(0.16, 0.08, x) * smooth(0.27, 0.31, z) * smooth(0.44, 0.40, z)
    return 0.0035 * wave * reach * smooth(0.03, 0.06, y)


def sculpt(voxel, lean=0.0, low=(-1.06, 0, -0.02), high=(0.74, 0.20, 0.66)):
    f = Flesh(low, high, voxel)
    torso(f, lean)
    foreleg(f)
    hindleg(f)
    tail(f)
    neck(f)
    f.soften(0.008, lambda x, y, z: np.minimum((0.42 - x) / 0.05, (z - 0.10) / 0.04) * np.ones_like(y))
    if lean > 0.5:
        f.etch(ribs, (-0.16, 0.02, 0.24), (0.18, 0.16, 0.48))
    skull(f)
    mouth(f)
    jaw(f)
    face(f)
    ear(f)
    return f


BONE = (srgb("#c9ab78"), srgb("#efe6d0"))
CLAW = (srgb("#4d4034"), srgb("#1f1813"))


def mouthful(along=same, below=same):
    pieces = []
    head, jaw_place = Placed(None, *head_frame(), along), Placed(None, *jaw_frame(), below)

    def tooth(place, bone, points, radii):
        for side in (1, -1):
            pieces.append((bone, *horn([place.at(np.multiply(p, (1, side, 1))) for p in points], radii, BONE)))

    tooth(head, "head", [(0.188, 0.0095, -0.030), (0.190, 0.0105, -0.038), (0.188, 0.0102, -0.0455)], [0.0032, 0.0028, 0.0005])
    tooth(jaw_place, "jaw", [(0.184, 0.0085, -0.043), (0.189, 0.0095, -0.033), (0.188, 0.0092, -0.024)], [0.0032, 0.0028, 0.0005])
    for i in range(3):
        y = 0.0018 + 0.0026 * i
        tooth(head, "head", [(0.200 - i * 0.001, y, -0.031), (0.201 - i * 0.001, y, -0.035), (0.200 - i * 0.001, y, -0.0385)], [0.0014, 0.0013, 0.0005])
        tooth(jaw_place, "jaw", [(0.197 - i * 0.001, y * 0.85, -0.043), (0.198 - i * 0.001, y * 0.85, -0.039), (0.198 - i * 0.001, y * 0.85, -0.035)], [0.0013, 0.0012, 0.0004])
    for x, tall, thick in ((0.166, 0.007, 0.0028), (0.146, 0.010, 0.0036), (0.124, 0.011, 0.0042)):
        y = 0.0125 + (0.18 - x) * 0.11
        tooth(head, "head", [(x, y, -0.030), (x, y, -0.036), (x, y, -0.034 - tall)], [thick, thick * 0.9, 0.0006])
        tooth(jaw_place, "jaw", [(x - 0.006, y - 0.002, -0.044), (x - 0.006, y - 0.002, -0.038), (x - 0.006, y - 0.002, -0.036 + tall * 0.7)], [thick, thick * 0.85, 0.0006])
    return pieces


def tongue(along=same):
    f = Flesh(HEAD + (-0.02, 0, -0.14), HEAD + (0.26, 0.05, 0.06), 0.002)
    j = Placed(f, *jaw_frame(), along)
    j.loft([(0.045, -0.042, 0.007, 0.013), (0.100, -0.040, 0.007, 0.0135), (0.150, -0.0405, 0.006, 0.0105), (0.178, -0.041, 0.003, 0.006)], 0.002, 2.2)
    return f.mesh()


def claws():
    pieces = []
    for name, knuckle, length in (("hand", JOINTS["knuckle"], 0.034), ("foot", JOINTS["ball"], 0.020)):
        for across in (-1.0, -0.36, 0.36, 1.0):
            ahead = 0.009 if abs(across) < 0.5 else 0.0
            base = np.array(knuckle) + (0.034 + ahead, across * 0.0225, -0.0125)
            points = [base, base + (length * 0.55, 0, 0.0015), base + (length, 0, -0.0095)]
            for side in (1, -1):
                pieces.append((f"{'fingers' if name == 'hand' else 'toes'}_{'L' if side > 0 else 'R'}", *horn([p * (1, side, 1) for p in points], [0.0040, 0.0034, 0.0006], CLAW, 7, 7)))
    return pieces


CORE = (lambda f: torso(f, 0.0), neck, skull)
