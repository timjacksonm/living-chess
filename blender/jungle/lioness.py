import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import lion
from flesh import tilt
from lion import *


def neck(f):
    f.loft(
        [(-0.18, -0.02, 0.18, 0.10), (0.0, -0.005, 0.158, 0.112), (0.16, 0.004, 0.126, 0.100), (0.30, 0.0, 0.106, 0.088), (0.38, -0.008, 0.07, 0.068)],
        0.08,
        (np.array([0.56, 0, 1.02]), tilt(-0.55)),
    )
    f.muscle((0.46, 0.03, 1.10), (0.90, 0.045, 1.28), 0.05, (0, 0, 0.012), 0.05, ends=0.7)
    f.muscle((0.62, 0.055, 0.90), (0.90, 0.075, 1.18), 0.045, (0.0, 0.012, -0.005), 0.07, ends=0.4)
    f.cord([(0.60, 0.03, 0.74), (0.66, 0.03, 0.86), (0.68, 0.02, 0.98)], [0.10, 0.10, 0.09], 0.09)


CORE = (torso, neck, skull)


def sculpt(voxel, lean=0.0):
    return lion.sculpt(voxel, lean, neck=neck)
