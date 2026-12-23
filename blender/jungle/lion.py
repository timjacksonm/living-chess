import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from fields import smooth, srgb
from flesh import Flesh, swing, tilt
from shapes import curve, grid_faces

HEAD = np.array([0.87, 0.0, 1.235])
PITCH = 0.2
GAPE = 0.22
HINGE = np.array([0.07, 0.0, -0.035])
SIDE = (0, 1, 0)

JOINTS = {
    "scapula": (0.40, 0.07, 1.10),
    "shoulder": (0.60, 0.15, 0.78),
    "elbow": (0.42, 0.155, 0.60),
    "wrist": (0.47, 0.145, 0.25),
    "knuckle": (0.52, 0.145, 0.085),
    "hip": (-0.50, 0.11, 0.87),
    "stifle": (-0.34, 0.165, 0.59),
    "hock": (-0.66, 0.135, 0.31),
    "ball": (-0.60, 0.14, 0.08),
}


SPINE = [(-0.50, 0, 0.93), (-0.34, 0, 0.955), (-0.10, 0, 0.95), (0.14, 0, 0.94), (0.50, 0, 1.0), (0.66, 0, 1.10)]
RIBS = (0.05, 0, 0.82)
SNOUT = (0.34, 0, -0.04)
CHIN = (0.30, 0, -0.10)
LIP = np.array([0.24, 0.045, -0.045])
EAR = (np.array([0.0, 0.088, 0.082]), np.array([0.0, 0.110, 0.152]))
TOE = np.array([0.09, 0, -0.05])
CAGE = ((-0.32, -0.10, 0.22, 0.42), (0.06, 0.15), (0.55, 0.65))
LIMBS = {
    "scapula": (0.075, 1.3),
    "humerus": (0.085, 1.8),
    "forearm": (0.056, 2.0),
    "hand": (0.05, 2.0),
    "fingers": (0.05, 2.0),
    "femur": (0.105, 1.7),
    "tibia": (0.055, 2.0),
    "foot": (0.045, 2.0),
    "toes": (0.05, 2.0),
}
TAIL_REACH = (0.05, 0.034)
SIZE = 1.0
HEAD_SIZE = 1.0
VOXEL = 0.003
TRIANGLES = 34000
TEXTURE = 2048
BOUNDS = ((-1.0, 0, 0.4), (1.36, 0.36, 1.48))


def torso(f, lean=0.0):
    f.loft(
        [
            (x, c + lean * tuck * 0.03, h * (1 - 0.07 * lean) - lean * tuck * 0.025, w * (1 - 0.13 * lean))
            for x, c, h, w, tuck in [
                (-0.75, 0.93, 0.03, 0.03, 0),
                (-0.68, 0.925, 0.10, 0.08, 0),
                (-0.52, 0.89, 0.155, 0.125, 0.5),
                (-0.34, 0.855, 0.18, 0.135, 1),
                (-0.16, 0.835, 0.205, 0.155, 1),
                (0.04, 0.82, 0.235, 0.178, 0.7),
                (0.24, 0.815, 0.255, 0.188, 0.2),
                (0.42, 0.83, 0.255, 0.172, 0),
                (0.58, 0.865, 0.21, 0.14, 0),
                (0.70, 0.92, 0.13, 0.095, 0),
            ]
        ],
        0.03,
        power=2.2,
    )
    f.cord([(0.46, 0, 1.10), (0.2, 0, 1.055), (-0.1, 0, 1.03), (-0.36, 0, 1.035), (-0.60, 0, 1.0), (-0.74, 0, 0.95)], [0.04, 0.034, 0.034, 0.04, 0.045, 0.036], 0.07)
    f.muscle((0.25, 0.055, 1.03), (-0.45, 0.06, 1.0), 0.05, (0, 0, 0.0), 0.05, ends=0.8)
    f.muscle((-0.18, 0.12, 0.95), (0.44, 0.17, 0.74), 0.085, (0, 0.035, -0.01), 0.06, (SIDE, 0.45))
    f.muscle((-0.40, 0.09, 0.80), (0.16, 0.13, 0.66), 0.10, (0, 0.03, -0.01), 0.06, (SIDE, 0.5), ends=0.2)


def neck(f):
    f.loft(
        [(-0.18, -0.03, 0.20, 0.11), (0.0, -0.01, 0.18, 0.13), (0.16, 0.0, 0.15, 0.125), (0.30, -0.005, 0.115, 0.10), (0.38, -0.01, 0.07, 0.07)],
        0.08,
        (np.array([0.56, 0, 1.02]), tilt(-0.55)),
    )
    f.muscle((0.46, 0.03, 1.10), (0.90, 0.045, 1.28), 0.06, (0, 0, 0.015), 0.05, ends=0.7)
    f.muscle((0.64, 0.06, 0.82), (0.90, 0.085, 1.18), 0.06, (0.01, 0.02, -0.02), 0.05, ends=0.6)


def foreleg(f):
    top, point, elbow, wrist, knuckle = (np.array(JOINTS[k]) for k in ("scapula", "shoulder", "elbow", "wrist", "knuckle"))
    f.ball(point + (-0.05, -0.02, 0.02), (0.10, 0.07, 0.13), 0.06)
    f.muscle(top + (0.05, 0.03, -0.02), point + (0.02, 0.0, 0.0), 0.08, (0.03, 0.035, 0), 0.05, (SIDE, 0.6), ends=0.5)
    f.muscle(top + (-0.05, 0.03, -0.05), point + (-0.05, 0.02, 0.0), 0.085, (-0.02, 0.04, 0), 0.045, (SIDE, 0.6), ends=0.5)
    f.muscle(top + (-0.10, 0.07, -0.16), elbow + (-0.035, 0.01, 0.02), 0.10, (0.01, 0.04, 0), 0.045, (SIDE, 0.6), 0.5, 0.45)
    f.muscle(top + (-0.02, 0.09, -0.20), elbow + (0.0, 0.035, 0.02), 0.08, (0.04, 0.03, 0), 0.04, (SIDE, 0.6), 0.5, 0.45)
    f.muscle(point + (0.01, 0.0, 0.02), elbow + (0.03, 0.0, -0.05), 0.08, (0.04, 0.012, 0), 0.05, None, 0.45, 0.65)
    f.muscle((0.66, 0.03, 0.80), elbow + (0.07, -0.02, 0.05), 0.09, (0.0, 0.0, -0.02), 0.08, None, 0.4, 0.7)
    f.muscle((0.40, 0.03, 0.62), elbow + (0.05, -0.02, 0.06), 0.075, (0, 0, 0.0), 0.06, None, 0.4, 0.8)
    f.ball(elbow + (-0.058, 0.0, 0.015), (0.034, 0.028, 0.038), 0.035)
    f.cord([elbow, (elbow + wrist) / 2, wrist], [0.064, 0.051, 0.045], 0.04)
    f.muscle(elbow + (0.045, 0.02, 0.02), wrist + (0.012, 0.01, 0.03), 0.057, (0.018, 0.012, 0.0), 0.03, None, 0.3, 0.5)
    f.muscle(elbow + (-0.03, -0.012, -0.02), wrist + (-0.03, 0, 0.05), 0.052, (-0.012, 0, 0.0), 0.03, None, 0.3, 0.45)
    f.cord([wrist + (-0.038, 0.012, 0.12), wrist + (-0.047, 0.012, 0.02)], [0.013, 0.021], 0.025)
    f.ball(wrist + (0.004, 0, 0.0), (0.051, 0.052, 0.05), 0.03)
    f.ball(wrist + (-0.048, 0.018, -0.008), (0.018, 0.018, 0.022), 0.014)
    paw(f, wrist, knuckle, 0.052, 1.0)
    f.cord([wrist + (0.0, -0.044, -0.03), wrist + (0.012, -0.058, -0.075), wrist + (0.034, -0.057, -0.092)], [0.02, 0.019, 0.013], 0.014)


def paw(f, joint, knuckle, spread, scale):
    f.cord([joint + (0, 0, -0.02), knuckle + (-0.005, 0, 0)], [0.049 * scale, 0.054 * scale], 0.03, (SIDE, 1.15))
    f.ball(knuckle + (0.018, 0, -0.022), (0.066 * scale, 0.062 * scale, 0.05), 0.02)
    for across in (-1.0, -0.35, 0.35, 1.0):
        inner = abs(across) < 0.5
        ahead = 0.017 if inner else 0.0
        y = across * spread * scale
        root = knuckle + (0.0, y * 0.8, 0.004)
        bend = knuckle + (0.046 + ahead, y * 1.02, -0.012 + 0.003 * inner)
        tip = knuckle + (0.076 + ahead, y * 1.08, -0.048)
        f.cord([root, bend, tip], [0.027 * scale, 0.0305 * scale, 0.027 * scale], 0.009, count=13)
        f.ball(knuckle + (0.07 + ahead, y * 1.08, -0.068), (0.022 * scale, 0.017 * scale, 0.014), 0.006)
        f.ball(knuckle + (0.1 + ahead, y * 1.08, -0.045), (0.008, 0.006, 0.009), 0.006)
    f.ball(knuckle + (0.0, 0, -0.06), (0.042 * scale, 0.05 * scale, 0.024), 0.014)


def hindleg(f):
    f.muscle((-0.16, 0.065, 0.98), (-0.68, 0.055, 0.94), 0.085, (0, 0.01, 0.0), 0.06, None, 0.5, 0.7)
    f.ball((-0.50, 0.075, 0.93), (0.15, 0.075, 0.09), 0.06)
    hip, stifle, hock, ball = (np.array(JOINTS[k]) for k in ("hip", "stifle", "hock", "ball"))
    f.muscle((-0.36, 0.06, 1.00), hip + (-0.05, 0.05, -0.02), 0.09, (0.0, 0.03, 0.02), 0.06, (SIDE, 0.7), 0.5, 0.7)
    f.muscle((-0.35, 0.07, 0.97), stifle + (0.02, 0.0, 0.03), 0.11, (0.03, 0.035, 0.02), 0.055, (SIDE, 0.65), 0.5, 0.45)
    f.muscle(hip + (0.0, 0.03, 0.02), stifle + (-0.01, 0.015, 0.0), 0.12, (0.01, 0.03, 0.0), 0.05, (SIDE, 0.62), 0.45, 0.5)
    f.muscle((-0.68, 0.07, 0.93), stifle + (-0.07, 0.02, -0.06), 0.11, (-0.015, 0.038, -0.01), 0.045, (SIDE, 0.62), 0.45, 0.5)
    f.muscle((-0.71, 0.05, 0.92), stifle + (-0.16, 0.0, -0.11), 0.08, (-0.03, 0.015, -0.02), 0.045, (SIDE, 0.7), 0.45, 0.45)
    f.muscle((-0.55, 0.05, 0.80), stifle + (-0.05, -0.05, -0.04), 0.09, (-0.02, 0.0, 0), 0.05, (SIDE, 0.6), 0.45, 0.6)
    f.ball(stifle + (0.012, 0, 0.0), (0.045, 0.04, 0.052), 0.03)
    f.cord([stifle + (-0.01, 0, -0.02), (stifle + hock) / 2 + (0.02, 0, 0.0), hock + (0.03, 0, 0.015)], [0.06, 0.047, 0.034], 0.035)
    f.muscle(stifle + (-0.06, 0.0, 0.0), hock + (0.02, 0, 0.07), 0.068, (-0.015, 0.005, 0.0), 0.025, (SIDE, 0.8), 0.35, 0.35)
    f.cord([stifle + (-0.19, 0, -0.13), hock + (-0.03, 0, 0.035)], [0.016, 0.017], 0.022)
    f.ball(hock + (-0.032, 0, 0.022), (0.026, 0.024, 0.032), 0.02)
    f.ball(hock + (0.018, 0, 0.0), (0.036, 0.037, 0.038), 0.02)
    f.cord([hock + (0.005, 0, -0.01), (hock + ball) / 2 + (0, 0, 0), ball + (0, 0, 0.02)], [0.038, 0.032, 0.041], 0.02)
    paw(f, ball + (0, 0, 0.06), ball, 0.045, 0.92)
    f.muscle((-0.22, 0.10, 0.70), stifle + (0.0, 0.0, 0.0), 0.05, (0.0, 0.01, -0.005), 0.07, (SIDE, 0.35), 0.5, 0.8)


TAIL = [(-0.68, 0, 0.98), (-0.82, 0, 0.92), (-0.92, 0, 0.79), (-0.98, 0, 0.64), (-1.02, 0, 0.49), (-1.07, 0, 0.35), (-1.17, 0, 0.23)]


def tail(f):
    f.cord(TAIL, [0.046, 0.035, 0.028, 0.023, 0.020, 0.017, 0.013], 0.03, count=60)


class Placed:
    def __init__(self, f, origin, axes, along=lambda x: x):
        self.f, self.origin, self.axes, self.along = f, np.asarray(origin, float), axes, along

    def at(self, p):
        x, y, z = p
        return self.origin + self.axes @ np.array([self.along(x), y, z], float)

    def ball(self, center, radii, blend=0.01, axes=None, carve=False):
        self.f.ball(self.at(center), radii, blend, self.axes if axes is None else self.axes @ axes, carve)

    def cord(self, points, radii, blend=0.01, flat=None, count=None, carve=False):
        if flat is not None:
            flat = (self.axes @ np.asarray(flat[0], float), flat[1])
        self.f.cord([self.at(p) for p in points], radii, blend, flat, count, carve)

    def loft(self, stations, blend=0.01, power=2.0, carve=False):
        stations = [(self.along(x), *rest) for x, *rest in stations]
        self.f.loft(stations, blend, (self.origin, self.axes), power, carve)


def head_frame():
    return HEAD, tilt(PITCH)


def jaw_frame():
    origin, axes = head_frame()
    turn = tilt(GAPE)
    return origin + axes @ (HINGE - turn @ HINGE), axes @ turn


EYE = np.array([0.188, 0.0585, 0.047])
EYE_RADIUS = 0.0195
GAZE = swing(0.34) @ tilt(0.0)


def skull(f):
    h = Placed(f, *head_frame())
    h.ball((-0.035, 0.05, -0.05), (0.10, 0.075, 0.10), 0.07)
    h.loft(
        [
            (-0.06, 0.020, 0.055, 0.060),
            (0.01, 0.026, 0.080, 0.088),
            (0.07, 0.027, 0.086, 0.096),
            (0.13, 0.020, 0.090, 0.092),
            (0.18, 0.006, 0.086, 0.079),
            (0.22, -0.006, 0.080, 0.067),
            (0.27, -0.022, 0.070, 0.060),
            (0.32, -0.038, 0.056, 0.057),
            (0.342, -0.046, 0.043, 0.050),
        ],
        0.07,
        2.6,
    )
    h.loft([(0.16, 0.054, 0.040, 0.044), (0.22, 0.038, 0.038, 0.041), (0.29, 0.008, 0.036, 0.041), (0.350, -0.034, 0.026, 0.040)], 0.018, 3.4)
    h.cord([(-0.06, 0.012, 0.070), (0.03, 0.020, 0.090), (0.12, 0.030, 0.088)], [0.03, 0.032, 0.028], 0.045)
    h.cord([(0.0, 0.088, -0.015), (0.075, 0.104, -0.018), (0.145, 0.094, -0.014), (0.20, 0.070, -0.010)], [0.034, 0.033, 0.030, 0.027], 0.05)
    h.ball((0.075, 0.074, -0.078), (0.075, 0.042, 0.066), 0.05)
    h.cord([(0.17, 0.066, -0.022), (0.24, 0.056, -0.046), (0.31, 0.046, -0.062)], [0.034, 0.033, 0.030], 0.03)
    h.ball((0.298, 0.044, -0.066), (0.056, 0.034, 0.035), 0.018)
    h.cord([(0.32, 0.046, -0.070), (0.275, 0.053, -0.084), (0.235, 0.057, -0.094), (0.18, 0.062, -0.092), (0.11, 0.066, -0.085)], [0.022, 0.026, 0.028, 0.034, 0.040], 0.035)
    h.ball((0.337, 0.022, -0.066), (0.024, 0.025, 0.026), 0.012)
    h.cord([(0.349, -0.022, -0.031), (0.349, 0.022, -0.031)], [0.0205, 0.0205], 0.008)
    h.ball((0.355, 0, -0.052), (0.017, 0.021, 0.022), 0.012)
    h.cord([(0.135, 0.036, 0.080), (0.180, 0.054, 0.076), (0.172, 0.080, 0.056)], [0.018, 0.0165, 0.015], 0.05)


def mouth(f):
    h = Placed(f, *head_frame())
    h.loft([(0.09, -0.074, 0.026, 0.034), (0.18, -0.066, 0.026, 0.042), (0.27, -0.062, 0.022, 0.038), (0.328, -0.066, 0.010, 0.022)], 0.008, 2.4, True)
    h.loft([(0.222, -0.172, 0.042, 0.12), (0.245, -0.168, 0.049, 0.12), (0.28, -0.162, 0.056, 0.12), (0.32, -0.154, 0.062, 0.12), (0.36, -0.148, 0.065, 0.12), (0.42, -0.146, 0.066, 0.12)], 0.008, 6.0, True)
    h.loft([(0.20, -0.092, 0.018, 0.046), (0.26, -0.090, 0.022, 0.043), (0.32, -0.090, 0.020, 0.034), (0.345, -0.092, 0.012, 0.022)], 0.008, 3.0, True)


def jaw(f):
    j = Placed(f, *jaw_frame())
    j.loft(
        [
            (0.05, -0.092, 0.050, 0.074),
            (0.12, -0.101, 0.046, 0.070),
            (0.19, -0.109, 0.041, 0.058),
            (0.25, -0.111, 0.038, 0.050),
            (0.300, -0.111, 0.036, 0.045),
            (0.328, -0.110, 0.027, 0.035),
        ],
        0.02,
        2.4,
    )
    j.ball((0.316, 0, -0.121), (0.039, 0.041, 0.032), 0.022)
    j.ball((0.333, 0, -0.106), (0.025, 0.037, 0.028), 0.022)
    j.loft([(0.09, -0.066, 0.016, 0.036), (0.22, -0.067, 0.017, 0.034), (0.305, -0.069, 0.011, 0.024)], 0.006, 2.4, True)


def face(f):
    h = Placed(f, *head_frame())
    h.ball(EYE + GAZE @ (0.024, 0.0, 0.0), (0.019, 0.027, 0.018), 0.026, GAZE, True)
    h.ball(EYE, EYE_RADIUS + 0.0042, 0.014)
    h.ball(EYE + GAZE @ (0.018, 0, -0.0015), (0.022, 0.0200, 0.0104), 0.003, GAZE @ roll(0.26), True)
    h.ball(EYE, EYE_RADIUS, 0.001, None, True)
    h.cord([EYE + GAZE @ (0.012, -0.018, -0.005), EYE + GAZE @ (0.020, -0.031, -0.018)], [0.0035, 0.002], 0.006, carve=True)
    h.cord([(0.373, 0.0125, -0.040), (0.367, 0.0225, -0.039), (0.351, 0.0375, -0.030)], [0.0068, 0.0072, 0.003], 0.004, carve=True)
    h.cord([(0.386, 0, -0.018), (0.378, 0, -0.056), (0.366, 0, -0.090)], [0.0008, 0.0022, 0.0032], 0.006, carve=True)


def roll(angle):
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def ear(f):
    h = Placed(f, *head_frame())
    turn = swing(0.55) @ tilt(-0.25) @ roll(-0.42)
    center = np.array([0.0, 0.102, 0.112])
    h.cord([(0.02, 0.07, 0.07), center + (0, -0.008, -0.03)], [0.036, 0.036], 0.03)
    h.ball(center, (0.029, 0.048, 0.055), 0.02, turn)
    h.ball(center + turn @ (0.027, 0, 0.004), (0.032, 0.037, 0.045), 0.010, turn, True)


def ribs(x, y, z):
    across = (x + 0.24 * (z - 0.98) - 0.9 * np.maximum(0.80 - z, 0) ** 1.5) / 0.054
    wave = 0.5 - 0.5 * np.cos(2 * np.pi * across)
    along = smooth(-0.30, -0.16, x) * smooth(0.27, 0.12, x)
    tall = smooth(0.66, 0.74, z) * smooth(0.99, 0.90, z)
    return 0.0075 * wave**1.4 * along * tall * smooth(0.05, 0.11, y)


def hollows(x, y, z):
    flank = np.exp(-(((x + 0.40) / 0.085) ** 2) - ((z - 0.87) / 0.085) ** 2)
    return 0.016 * flank * smooth(0.04, 0.10, y)


def starve(f):
    f.etch(ribs, (-0.32, 0.04, 0.64), (0.29, 0.30, 1.01))
    f.etch(hollows, (-0.66, 0.03, 0.60), (-0.14, 0.32, 1.10))
    f.ball((-0.60, 0.085, 1.005), (0.050, 0.030, 0.030), 0.05)
    for i in range(15):
        f.ball((0.30 - 0.062 * i, 0, 1.068 - 0.018 * min(i, 6) / 6), (0.016, 0.012, 0.020), 0.032)


def sculpt(voxel, lean=0.0, low=(-1.3, 0, -0.02), high=(1.36, 0.36, 1.48), neck=neck):
    f = Flesh(low, high, voxel)
    torso(f, lean)
    foreleg(f)
    hindleg(f)
    tail(f)
    neck(f)
    f.soften(0.012, lambda x, y, z: np.minimum((0.85 - x) / 0.1, (z - 0.24) / 0.08) * np.ones_like(y))
    if lean > 0.5:
        starve(f)
    skull(f)
    f.soften(0.009, lambda x, y, z: (x - 0.80) / 0.06 * np.ones_like(y + z))
    mouth(f)
    jaw(f)
    face(f)
    ear(f)
    return f


def horn(points, radii, color, count=9, sides=9):
    path = curve(points, count)
    r = curve(np.asarray(radii, float)[:, None], count)[:, 0]
    tangent = unit_rows(np.gradient(path, axis=0))
    a = unit_rows(np.cross(tangent, [0.13, 0.97, 0.2]))
    b = np.cross(tangent, a)
    around = np.linspace(0, 2 * np.pi, sides + 1)
    ring = np.cos(around)[None, :, None] * a[:, None] + np.sin(around)[None, :, None] * b[:, None]
    vertices = (path[:, None] + ring * np.maximum(r, 2e-4)[:, None, None]).reshape(-1, 3)
    colors = np.repeat(np.asarray(color, np.float32)[None], len(vertices), 0) if np.ndim(color) == 1 else np.repeat(ramp_rows(color, count), sides + 1, 0)
    return vertices, grid_faces(count, sides + 1), colors


def ramp_rows(color, count):
    first, last = np.asarray(color[0]), np.asarray(color[1])
    return first + (last - first) * np.linspace(0, 1, count)[:, None] ** 0.7


def unit_rows(v):
    return v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-12)


IVORY = (srgb("#c9a56e"), srgb("#f1e6cf"))
CLAW = (srgb("#6b5842"), srgb("#1d1712"))


def mouthful():
    pieces = []
    head, jaw_place = Placed(None, *head_frame()), Placed(None, *jaw_frame())

    def tooth(place, bone, points, radii):
        for side in (1, -1):
            pieces.append((bone, *horn([place.at(np.multiply(p, (1, side, 1))) for p in points], radii, IVORY)))

    tooth(head, "head", [(0.318, 0.031, -0.050), (0.328, 0.033, -0.076), (0.324, 0.032, -0.102)], [0.0085, 0.0078, 0.001])
    tooth(jaw_place, "jaw", [(0.312, 0.024, -0.082), (0.326, 0.027, -0.060), (0.324, 0.026, -0.038)], [0.0082, 0.0072, 0.001])
    for i in range(3):
        y = 0.005 + i * 0.0075
        size = 0.0036 + 0.0006 * i
        tooth(head, "head", [(0.338 - 0.002 * i, y, -0.060), (0.340 - 0.002 * i, y, -0.070), (0.338 - 0.002 * i, y, -0.079 - 0.002 * i)], [size, size, 0.0012])
        tooth(jaw_place, "jaw", [(0.330 - 0.002 * i, y * 0.85, -0.082), (0.332 - 0.002 * i, y * 0.85, -0.074), (0.331 - 0.002 * i, y * 0.85, -0.067)], [size * 0.9, size * 0.9, 0.001])
    for x, tall, thick in ((0.280, 0.014, 0.006), (0.252, 0.022, 0.008), (0.222, 0.026, 0.0095)):
        y = 0.036 + (0.31 - x) * 0.12
        tooth(head, "head", [(x, y, -0.058), (x + 0.002, y, -0.070), (x, y, -0.066 - tall)], [thick, thick * 0.9, 0.0012])
        tooth(jaw_place, "jaw", [(x - 0.012, y - 0.006, -0.082), (x - 0.012, y - 0.006, -0.070), (x - 0.013, y - 0.006, -0.066 + tall * 0.7)], [thick, thick * 0.85, 0.0012])
    return pieces


def tongue():
    f = Flesh(HEAD + (-0.05, 0, -0.32), HEAD + (0.42, 0.09, 0.12), 0.004)
    j = Placed(f, *jaw_frame())
    j.loft([(0.07, -0.078, 0.014, 0.026), (0.15, -0.073, 0.014, 0.031), (0.24, -0.072, 0.012, 0.030), (0.285, -0.072, 0.009, 0.023), (0.302, -0.073, 0.005, 0.012)], 0.004, 2.2)
    j.cord([(0.08, 0, -0.057), (0.2, 0, -0.0575), (0.292, 0, -0.063)], [0.0022, 0.0022, 0.001], 0.006, carve=True)
    return f.mesh()


def claws():
    pieces = []
    wrist_paws = [("fingers", JOINTS["knuckle"], 0.052, 1.0), ("toes", JOINTS["ball"], 0.045, 0.92)]
    for name, knuckle, spread, scale in wrist_paws:
        for across in (-1.0, -0.35, 0.35, 1.0):
            ahead = 0.017 if abs(across) < 0.5 else 0.0
            y = across * spread * scale * 1.08
            base = np.array(knuckle) + (0.092 + ahead, y, -0.040)
            points = [base, base + (0.013, 0, -0.002), base + (0.021, 0, -0.014)]
            for side in (1, -1):
                pieces.append((f"{name}_{'L' if side > 0 else 'R'}", *horn([p * (1, side, 1) for p in points], [0.0042, 0.0036, 0.0006], CLAW, 7, 7)))
    return pieces


CORE = (torso, neck, skull)


def hold(skin, slot):
    w, p = skin.weights, skin.points
    hip, stifle = (np.array(JOINTS[name]) for name in ("hip", "stifle"))
    down = (hip[2] - p[:, 2]) / (hip[2] - stifle[2])
    ahead = p[:, 0] - (hip[0] + (stifle[0] - hip[0]) * np.clip(down, 0, 1))
    loose = 0.8 * smooth(0.40, 0.06, ahead) * smooth(-0.2, 0.25, down) * smooth(1.6, 1.4, down) * smooth(0.03, 0.10, np.abs(p[:, 1])) * (ahead > 0)
    for side, mask in (("L", p[:, 1] >= 0), ("R", p[:, 1] < 0)):
        limb = [slot[f"{bone}_{side}"] for bone in ("femur", "tibia", "foot", "toes")]
        leg = w[:, limb].sum(1)
        more = np.clip(loose * mask - leg, 0, None)
        body = np.setdiff1d(np.arange(w.shape[1]), limb)
        w[:, body] *= (1 - more / np.maximum(1 - leg, 1e-6))[:, None]
        w[:, limb[0]] += more
