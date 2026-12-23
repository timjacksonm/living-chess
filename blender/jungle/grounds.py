import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from fields import cavity, encode, mix, ramp, smooth, spectral, srgb, worley

SIZE = 2048


def stretched(seed, slope, low, high, sx, sy):
    rng = np.random.default_rng(seed)
    fx = np.fft.rfftfreq(SIZE) * SIZE * sx
    fy = np.fft.fftfreq(SIZE) * SIZE * sy
    radius = np.sqrt(fx[None, :] ** 2 + fy[:, None] ** 2)
    gain = np.where(radius > 0, np.maximum(radius, 1e-6) ** (-slope / 2 - 0.5), 0)
    gain = gain * smooth(low * 0.5, low, radius) * np.exp(-((radius / high) ** 2))
    out = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((SIZE, SIZE))) * gain, s=(SIZE, SIZE))
    return (out / out.std()).astype(np.float32)


def slopes(height, metres):
    pixel = metres / SIZE
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * pixel)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * pixel)
    length = np.sqrt(dx**2 + dy**2 + 1)
    return -dx / length, dy / length


def pack(path, name, albedo, height, rough, metres):
    from images import save

    nx, ny = slopes(height, metres)
    occlusion = cavity(height, metres / SIZE, (0.01, 0.03, 0.1), 0.8)
    save(f"{path}/{name}_albedo.webp", encode(albedo * mix(0.55, 1.0, occlusion)[..., None]), 88)
    relief = np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, np.clip(rough, 0, 1)], -1)
    save(f"{path}/{name}_relief.webp", relief, 90)


def rock():
    broad = spectral(SIZE, 201, 2.2, 1, 8)
    lumps = spectral(SIZE, 202, 2.0, 4, 60)
    grit = spectral(SIZE, 203, 0.7, 60)
    beds = stretched(204, 2.2, 4, 60, 1.0, 0.5)
    f1, f2, ids = worley(SIZE, 9, 205, 1.0, (0.03 * lumps, 0.012 * lumps))
    s1, s2, sid = worley(SIZE, 30, 206, 1.0, (0.008 * lumps, 0.004 * lumps))
    joints = smooth(0.11, 0.0, f2 - f1) * smooth(-0.3, 1.1, lumps + 0.5 * broad)
    chips = smooth(0.12, 0.0, s2 - s1) * smooth(0.0, 1.4, broad)
    height = 0.05 * (ids - 0.5) + 0.009 * beds + 0.013 * lumps + 0.014 * (sid - 0.5) + 0.0016 * grit
    height = height - joints * 0.03 - chips * 0.005
    tone = np.clip(0.45 + 0.07 * beds + 0.13 * lumps + 0.22 * (ids - 0.5) + 0.12 * (sid - 0.5) + 0.04 * grit, 0, 1)
    color = ramp(tone, [(0, "#4a4338"), (0.4, "#7d7462"), (0.7, "#a2977f"), (1, "#c4b99f")])
    rust = smooth(0.6, 1.8, broad + 0.6 * beds)[..., None]
    color = mix(color, color * np.array([1.15, 0.78, 0.5]), rust * 0.7)
    color = mix(color, srgb("#1c1812"), np.clip(joints * 0.42 + chips * 0.12, 0, 1)[..., None])
    return color, height, 0.82 + 0.05 * lumps


def clay():
    lumps = spectral(SIZE, 211, 1.9, 5, 90)
    grit = spectral(SIZE, 212, 0.6, 50)
    broad = spectral(SIZE, 213, 2, 1, 7)
    near, _, ids = worley(SIZE, 22, 214, 1.0, (0.004 * lumps, 0.004 * grit * 0.3))
    small, _, small_ids = worley(SIZE, 58, 215)
    stones = np.sqrt(np.clip(1 - (near / 0.42) ** 2, 0, 1)) * (ids > 0.72)
    pebbles = np.sqrt(np.clip(1 - (small / 0.4) ** 2, 0, 1)) * (small_ids > 0.72)
    fibres = np.maximum(
        smooth(0.09, 0.0, np.abs(stretched(216, 2.2, 3, 60, 1.0, 0.35))),
        smooth(0.07, 0.0, np.abs(stretched(217, 2.2, 3, 60, 0.8, 0.5))),
    ) * smooth(0.0, 1.0, spectral(SIZE, 218, 2, 2, 16))
    height = 0.012 * lumps + 0.002 * grit + 0.035 * stones + 0.012 * pebbles + 0.008 * fibres
    tone = np.clip(0.45 + 0.13 * lumps + 0.1 * broad + 0.04 * grit, 0, 1)
    color = ramp(tone, [(0, "#1d130b"), (0.5, "#4a3019"), (1, "#80582f")])
    stone_color = ramp(np.clip((ids - 0.72) / 0.28, 0, 1), [(0, "#5f574a"), (1, "#a79c86")])
    color = mix(color, stone_color, (smooth(0.0, 0.3, stones))[..., None])
    color = mix(color, srgb("#7d7059"), (smooth(0.1, 0.4, pebbles) * 0.8)[..., None])
    color = mix(color, srgb("#8a6b48"), (fibres * 0.7)[..., None])
    return color, height, 0.88 - 0.1 * stones


def bark():
    wander = spectral(SIZE, 221, 2.4, 2, 26)
    lumps = spectral(SIZE, 223, 2, 2, 24)
    ragged = spectral(SIZE, 224, 1.3, 20, 220)
    grit = spectral(SIZE, 225, 0.6, 120)
    fibre = stretched(222, 1.5, 24, 420, 0.16, 1.0)
    near, far, ids = worley(SIZE, (21, 4), 226, 0.95, (0.011 * wander + 0.0016 * ragged, 0.03 * lumps + 0.004 * ragged))
    seam = far - near
    crown = smooth(0.02, 0.42, seam)
    fissure = smooth(0.17, 0.02, seam + 0.02 * ragged)
    n2, f2, flakes = worley(SIZE, (30, 17), 227, 1.0, (0.006 * wander + 0.002 * ragged, 0.006 * lumps + 0.003 * ragged))
    check = smooth(0.13, 0.01, f2 - n2) * crown
    steps = np.floor((flakes * 0.7 + 0.18 * wander + 0.5) * 4) / 4
    height = 0.030 * crown + 0.0065 * steps * crown - 0.007 * check + 0.0011 * fibre + 0.0006 * grit + 0.003 * lumps
    tone = np.clip(0.30 + 0.30 * crown + 0.34 * (steps - 0.5) + 0.16 * (ids - 0.5) + 0.05 * fibre + 0.035 * grit, 0, 1)
    color = ramp(tone, [(0, "#2a1d14"), (0.3, "#46372a"), (0.55, "#5e4f40"), (0.8, "#7b6d5c"), (1, "#978a78")])
    inner = smooth(0.35, 0.12, seam) * (1 - fissure)
    color = mix(color, srgb("#6b3f22"), (inner * 0.55)[..., None])
    color = mix(color, srgb("#1d140d"), (np.clip(fissure + 0.4 * check, 0, 1) * 0.78)[..., None])
    crust, _, spot = worley(SIZE, 46, 228, 1.0, (0.004 * ragged, 0.004 * grit))
    colony = smooth(0.75, 1.5, spectral(SIZE, 229, 2.2, 2, 14)) * crown
    scab = smooth(0.52, 0.34, crust + 0.05 * grit) * (spot > 0.45) * colony
    color = mix(color, mix(srgb("#8f9a7c"), srgb("#c3c7b0"), smooth(0.4, 0.1, crust)[..., None]), (scab * 0.8)[..., None])
    height = height + 0.0016 * scab
    return color, height, np.clip(0.9 - 0.06 * crown + 0.03 * grit, 0, 1)


if __name__ == "__main__":
    out = sys.argv[sys.argv.index("--") + 1]
    pack(out, "rock", *rock(), 3.0)
    pack(out, "clay", *clay(), 2.0)
    pack(out, "bark", *bark(), 1.0)
