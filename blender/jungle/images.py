import os
import subprocess
import tempfile

import bpy
import numpy as np


def save(path, pixels, quality=90):
    height, width = pixels.shape[:2]
    channels = 1 if pixels.ndim == 2 else pixels.shape[2]
    rgba = np.ones((height, width, 4), np.float32)
    if channels == 1:
        rgba[..., :3] = pixels.reshape(height, width, 1)
    else:
        rgba[..., :channels] = pixels
    image = bpy.data.images.new("out", width, height, alpha=channels == 4, float_buffer=False)
    image.colorspace_settings.name = "Non-Color"
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(np.clip(rgba[::-1], 0, 1).ravel())
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if path.endswith(".webp"):
        handle, png = tempfile.mkstemp(suffix=".png")
        os.close(handle)
    else:
        png = path
    image.filepath_raw = png
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)
    if png != path:
        subprocess.run(
            ["cwebp", "-quiet", "-q", str(quality), "-m", "5", "-exact", png, "-o", path], check=True
        )
        os.remove(png)


def load(path):
    image = bpy.data.images.load(path)
    image.colorspace_settings.name = "Non-Color"
    width, height = image.size
    pixels = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    return pixels.reshape(height, width, 4)[::-1]
