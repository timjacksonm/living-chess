import os
import sys

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from fields import encode, mix, normals, ramp, smooth, spectral, srgb, worley

CELL = 512
COLUMNS = 4
CELLS = [
    "glossy",
    "calathea",
    "blade",
    "taro",
    "pinna",
    "dead",
    "decayed",
    "orchid",
    "marigold",
    "fungus",
    "bark",
    "thorn",
    "ivy",
    "young",
    "feather",
    "lip",
]


def cell_uv(name):
    index = CELLS.index(name)
    return index % COLUMNS, index // COLUMNS


def space():
    axis = (np.arange(CELL) + 0.5) / CELL
    s, t = np.meshgrid(axis.astype(np.float32) * 2 - 1, axis.astype(np.float32))
    return s, 1 - t


def veins(s, t, pairs, sweep, curl=0.35, width=0.05, seed=0):
    side = np.abs(s)
    lag = np.where(s > 0, 0.5 / pairs, 0)
    rise = t - side * sweep - curl * side**2 * 0.25 + lag
    phase = rise * pairs
    near = np.abs(phase - np.round(phase)) / pairs
    primary = smooth(width * (1.15 - 0.75 * side) * 0.35, 0.0, near)
    midrib = smooth(0.055 * (1.1 - 0.8 * t), 0.012 * (1.1 - 0.8 * t), side)
    f1, f2, _ = worley(CELL, 26, seed + 40)
    small = smooth(0.09, 0.0, f2 - f1)
    f1, f2, _ = worley(CELL, 60, seed + 41)
    tiny = smooth(0.12, 0.0, f2 - f1)
    pillow = np.cos((phase - np.round(phase)) * 2 * np.pi) * smooth(0.02, 0.2, side)
    return midrib, primary, small, tiny, pillow


def make():
    s, t = space()
    side = np.abs(s)
    broad = spectral(CELL, 51, 2.4, 2, 12)
    blotch = spectral(CELL, 52, 2.0, 4, 60)
    fine = spectral(CELL, 53, 1.2, 40, 220)
    grit = spectral(CELL, 54, 0.4, 100)
    out = {}

    def put(name, albedo, height, rough, glow, pixel=1 / CELL):
        n = normals(height, pixel)
        out[name] = (np.clip(albedo, 0, 1), n, np.clip(rough, 0, 1), np.clip(glow, 0, 1))

    def leaf(name, stops, pairs, sweep, vein_color, relief, rough, glow, seed, spots=0.0):
        midrib, primary, small, tiny, pillow = veins(s, t, pairs, sweep, seed=seed)
        tone = 0.5 + 0.13 * broad + 0.05 * blotch + 0.16 * pillow - 0.12 * side
        albedo = ramp(np.clip(tone, 0, 1), stops)
        albedo *= (1 + 0.04 * fine)[..., None]
        web = np.clip(midrib + primary * 0.65 + small * 0.12 + tiny * 0.05, 0, 1)
        albedo = mix(albedo, srgb(vein_color), web[..., None] * 0.8)
        if spots:
            hurt = smooth(1.5, 2.2, blotch + 0.5 * side)[..., None] * spots
            albedo = mix(albedo, srgb("#6e5526"), hurt)
        height = 0.018 * pillow - 0.03 * midrib - 0.012 * primary - 0.003 * small - 0.0012 * tiny
        height = (height + 0.0008 * fine) * relief
        put(name, albedo, height, rough + 0.06 * blotch + 0.1 * web, glow * (1 - 0.6 * web))

    leaf("glossy", [(0, "#16351a"), (0.5, "#28562a"), (1, "#4b7c36")], 9, 0.5, "#9fb46a", 1.0, 0.36, 0.7, 1, 0.8)
    leaf("taro", [(0, "#1f4522"), (0.5, "#356a30"), (1, "#5d9143")], 6, 0.75, "#b3c67e", 1.0, 0.46, 0.8, 2, 0.6)
    leaf("ivy", [(0, "#1b3a1c"), (0.5, "#33602e"), (1, "#5e8a44")], 5, 0.85, "#b8c68a", 0.8, 0.45, 0.75, 3, 0.5)
    leaf("young", [(0, "#4d7a2a"), (0.5, "#77a53a"), (1, "#a5c958")], 9, 0.55, "#d3e08f", 0.8, 0.42, 1.0, 4)
    leaf("pinna", [(0, "#2a5423"), (0.5, "#45792f"), (1, "#77a344")], 12, 0.4, "#94b05a", 0.6, 0.55, 0.9, 5)

    midrib, primary, small, tiny, pillow = veins(s, t, 11, 0.55, seed=6)
    base = ramp(np.clip(0.5 + 0.12 * broad + 0.1 * pillow, 0, 1), [(0, "#12301c"), (1, "#2a5a34")])
    band = smooth(0.35, 0.8, pillow + 0.1 * blotch) * smooth(0.98, 0.75, side) * smooth(0.02, 0.1, side)
    base = mix(base, srgb("#a9c79a"), band[..., None] * 0.75)
    base = mix(base, srgb("#cfd9b0"), (midrib * 0.8)[..., None])
    put("calathea", base, 0.016 * pillow - 0.028 * midrib - 0.01 * primary, 0.4 + 0.05 * blotch, 0.6 + 0 * s)

    lines = 0.5 + 0.5 * np.cos(s * np.pi * 15 + 0.1 * broad)
    blade = ramp(np.clip(0.35 + 0.3 * t + 0.1 * broad + 0.15 * lines, 0, 1), [(0, "#2f5423"), (0.6, "#5b8a34"), (1, "#a0b659")])
    blade = mix(blade, srgb("#b4bf74"), smooth(0.08, 0.0, side)[..., None] * 0.5)
    blade = mix(blade, srgb("#a08a48"), smooth(0.86, 1.05, t + 0.05 * blotch)[..., None])
    put("blade", blade, 0.006 * lines - 0.02 * smooth(0.12, 0.0, side), 0.5 + 0.05 * fine, 0.9 + 0 * s)

    for name, stops, seed, holes in (
        ("dead", [(0, "#3a2413"), (0.35, "#6a4320"), (0.65, "#99682f"), (1, "#c49a54")], 7, 0.0),
        ("decayed", [(0, "#1d140c"), (0.4, "#3b2919"), (0.75, "#5d452b"), (1, "#8a7350")], 8, 1.0),
    ):
        midrib, primary, small, tiny, pillow = veins(s, t, 8, 0.5, seed=seed)
        tone = np.clip(0.5 + 0.13 * blotch + 0.16 * broad + 0.05 * pillow, 0, 1)
        albedo = ramp(tone, stops) * (1 + 0.07 * fine)[..., None]
        web = np.clip(midrib + primary * 0.45 + small * 0.3, 0, 1)
        albedo = mix(albedo, srgb("#a98a5a") * (0.7 if holes else 1.0), web[..., None] * 0.35)
        mold = smooth(1.2, 2.0, blotch * 0.7 - broad * 0.7)[..., None]
        albedo = mix(albedo, srgb("#17100a"), mold * 0.7)
        height = 0.02 * pillow - 0.025 * midrib - 0.012 * primary - 0.006 * small + 0.006 * blotch
        put(name, albedo, height, 0.72 + 0.06 * fine, 0.35 + 0 * s)

    streak = np.cos(s * np.pi * 9 * (1.1 - 0.4 * t) + 0.3 * broad)
    petal = ramp(np.clip(0.75 * t + 0.1 * broad + 0.05 * streak, 0, 1), [(0, "#f1d8e6"), (0.25, "#e8a4cf"), (0.7, "#c84fa4"), (1, "#a62f86")])
    petal = mix(petal, srgb("#861d62"), (smooth(0.55, 1.0, streak) * smooth(0.95, 0.3, t))[..., None] * 0.6)
    put("orchid", petal, 0.006 * streak + 0.004 * broad, 0.55 + 0 * s, 1 + 0 * s)
    lip = ramp(np.clip(t + 0.1 * blotch, 0, 1), [(0, "#f3c23a"), (0.3, "#f0a028"), (0.5, "#a81c62"), (1, "#d2429a")])
    put("lip", lip, 0.006 * streak, 0.5 + 0 * s, 0.9 + 0 * s)
    ruffle = ramp(np.clip(t * 0.85 + 0.1 * broad + 0.06 * streak, 0, 1), [(0, "#8a2c04"), (0.35, "#e06a08"), (0.75, "#f79a12"), (1, "#ffc436")])
    put("marigold", ruffle, 0.008 * streak + 0.006 * blotch, 0.6 + 0 * s, 1 + 0 * s)

    r = np.clip(1 - t, 0, 1)
    rings = np.cos((t + 0.02 * broad) * 40)
    fungus = ramp(np.clip(t + 0.05 * rings + 0.05 * blotch, 0, 1), [(0, "#5a3417"), (0.4, "#a86427"), (0.75, "#d9a052"), (0.92, "#f0dcae"), (1, "#f7efd6")])
    put("fungus", fungus, 0.008 * rings + 0.004 * blotch, 0.55 + 0.05 * fine, 0.4 + 0 * r)

    f1, f2, plate = worley(CELL, 18, 60, 1.0, (0.02 * broad, 0.01 * blotch))
    ridge = smooth(0.0, 0.35, f2 - f1)
    bark = ramp(np.clip(0.35 + 0.25 * ridge + 0.12 * blotch + 0.1 * plate, 0, 1), [(0, "#1b140e"), (0.5, "#4a3a2a"), (1, "#84715a")])
    put("bark", bark, 0.03 * ridge + 0.01 * blotch + 0.004 * fine, 0.85 + 0 * s, 0 * s)
    thorn = ramp(np.clip(t + 0.08 * blotch, 0, 1), [(0, "#2a211c"), (0.5, "#4a3830"), (0.85, "#7a3a2c"), (1, "#c0785a")])
    put("thorn", thorn * (1 + 0.06 * grit)[..., None], 0.006 * fine, 0.55 + 0 * s, 0 * s)
    barb = 0.5 + 0.5 * np.cos((t - side * 0.7) * 260)
    feather = ramp(np.clip(0.4 + 0.3 * barb * 0.5 + 0.2 * blotch, 0, 1), [(0, "#c9a56a"), (1, "#f4ead2")])
    put("feather", feather, 0.004 * barb, 0.6 + 0 * s, 0.7 + 0 * s)
    return out


def main():
    from images import save

    path = sys.argv[sys.argv.index("--") + 1]
    rows = (len(CELLS) + COLUMNS - 1) // COLUMNS
    shape = (rows * CELL, COLUMNS * CELL)
    albedo = np.zeros(shape + (3,), np.float32)
    normal = np.zeros(shape + (3,), np.float32)
    surface = np.zeros(shape + (3,), np.float32)
    for name, (color, n, rough, glow) in make().items():
        column, row = cell_uv(name)
        here = (slice(row * CELL, (row + 1) * CELL), slice(column * CELL, (column + 1) * CELL))
        albedo[here] = color
        normal[here] = n * np.array([1, -1, 1]) * 0.5 + 0.5
        surface[here] = np.stack([np.ones_like(rough), rough, glow], -1)
    save(f"{path}/leaf_albedo.webp", encode(albedo), 90)
    save(f"{path}/leaf_normal.webp", normal, 90)
    save(f"{path}/leaf_surface.webp", surface, 85)


if __name__ == "__main__":
    main()
