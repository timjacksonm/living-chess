import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from images import save

folder = sys.argv[sys.argv.index("--") + 1]
moss = np.load(f"{folder}/moss_occlusion.npy")
litter = np.load(f"{folder}/litter_occlusion.npy")
save(f"{folder}/carpet_occlusion.webp", np.stack([moss, litter, np.zeros_like(moss)], -1), 85)
