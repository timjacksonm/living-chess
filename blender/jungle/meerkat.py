import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import mongoose
from flesh import Flesh, swing, tilt
from lion import Placed, roll
from mongoose import *

EYE = np.array([0.0850, 0.0375, 0.0170])
EYE_RADIUS = 0.0138
GAZE = swing(0.58) @ tilt(-0.04)
EAR = (np.array([0.004, 0.050, 0.004]), np.array([-0.004, 0.070, 0.020]))
SNOUT = (0.166, 0, -0.014)
CHIN = (0.142, 0, -0.05)
LIP = np.array([0.115, 0.021, -0.016])
TAIL = [(-0.345, 0, 0.405), (-0.430, 0, 0.365), (-0.525, 0, 0.300), (-0.625, 0, 0.232), (-0.730, 0, 0.175), (-0.840, 0, 0.135), (-0.950, 0, 0.112)]
TAIL_REACH = (0.032, 0.022)


def snub(x):
    return x if x < 0.08 else 0.08 + (x - 0.08) * 0.66


def tuck(x):
    return x if x < 0.08 else 0.08 + (x - 0.08) * 0.56


def neck(f):
    f.loft(
        [(-0.10, -0.012, 0.086, 0.056), (0.0, -0.006, 0.072, 0.054), (0.09, 0.0, 0.058, 0.050), (0.17, 0.002, 0.050, 0.047)],
        0.05,
        (np.array([0.300, 0, 0.430]), tilt(-0.52)),
    )


def tail(f):
    f.cord(TAIL, [0.030, 0.0215, 0.0170, 0.0140, 0.0115, 0.0090, 0.0060], 0.03, count=48)


def skull(f):
    h = Placed(f, *head_frame(), snub)
    h.ball((-0.022, 0.018, -0.012), (0.055, 0.046, 0.052), 0.04)
    h.loft(
        [
            (-0.050, 0.006, 0.043, 0.045),
            (0.000, 0.015, 0.056, 0.062),
            (0.045, 0.015, 0.056, 0.064),
            (0.085, 0.007, 0.0465, 0.053),
            (0.120, -0.005, 0.0335, 0.037),
            (0.155, -0.0135, 0.0250, 0.0255),
            (0.190, -0.0180, 0.0190, 0.0190),
            (0.212, -0.0190, 0.0135, 0.0135),
        ],
        0.030,
        2.2,
    )
    h.cord([(0.010, 0.052, -0.020), (0.055, 0.056, -0.020), (0.105, 0.042, -0.016)], [0.025, 0.024, 0.016], 0.026)
    h.cord([(0.130, 0.026, -0.025), (0.165, 0.0200, -0.0275), (0.196, 0.0135, -0.0275)], [0.0140, 0.0145, 0.0115], 0.012)
    h.cord([(0.062, 0.031, 0.043), (0.100, 0.039, 0.034)], [0.0080, 0.0070], 0.016)
    h.cord([(0.217, -0.0075, -0.0100), (0.217, 0.0075, -0.0100)], [0.0090, 0.0090], 0.005)
    h.ball((0.217, 0, -0.0160), (0.0080, 0.0088, 0.0080), 0.005)


def mouth(f):
    mongoose.mouth(f, snub)


def jaw(f):
    mongoose.jaw(f, tuck)


def mouthful():
    return mongoose.mouthful(snub, tuck)


def tongue():
    return mongoose.tongue(tuck)


def face(f):
    h = Placed(f, *head_frame())
    h.ball(EYE + GAZE @ (0.015, 0.0, 0.0), (0.011, 0.0155, 0.0112), 0.012, GAZE, True)
    h.ball(EYE, EYE_RADIUS + 0.0024, 0.007)
    h.ball(EYE + GAZE @ (0.012, 0, -0.0004), (0.0145, 0.0132, 0.0090), 0.0018, GAZE @ roll(0.06), True)
    h.ball(EYE, EYE_RADIUS, 0.001, None, True)
    h.cord([(0.1805, 0.0048, -0.0095), (0.1778, 0.0088, -0.0085), (0.1705, 0.0150, -0.0045)], [0.0029, 0.0031, 0.0014], 0.002, carve=True)


def ear(f):
    h = Placed(f, *head_frame())
    turn = swing(1.12) @ roll(-0.25)
    center = np.array([-0.004, 0.061, 0.008])
    h.cord([(0.006, 0.046, 0.002), center + (0, -0.006, -0.004)], [0.015, 0.014], 0.013)
    h.ball(center, (0.0088, 0.0190, 0.0185), 0.010, turn)
    h.ball(center + turn @ (0.0095, 0, 0.0), (0.0100, 0.0135, 0.0125), 0.005, turn, True)


CORE = (lambda f: torso(f, 0.0), neck, skull)


def sculpt(voxel, lean=0.0, low=(-1.00, 0, -0.02), high=(0.70, 0.20, 0.66)):
    f = Flesh(low, high, voxel)
    torso(f, lean)
    foreleg(f)
    hindleg(f)
    tail(f)
    neck(f)
    f.soften(0.008, lambda x, y, z: np.minimum((0.42 - x) / 0.05, (z - 0.10) / 0.04) * np.ones_like(y))
    skull(f)
    mouth(f)
    jaw(f)
    face(f)
    ear(f)
    return f
