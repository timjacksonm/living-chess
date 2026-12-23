import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from fields import blur, cavity, encode, mix, normals, ramp, smooth, spectral, srgb, worley

SPAN = 18.0
SQUARE = 2.0
WATER = -0.075


def grid(size):
    axis = ((np.arange(size) + 0.5) / size - 0.5) * SPAN
    x, y = np.meshgrid(axis.astype(np.float32), axis.astype(np.float32))
    return x, y


def ammonite(u, v, radius):
    r = np.hypot(u, v) / radius
    a = np.arctan2(v, u)
    growth = 0.30
    turn = np.log(np.maximum(r, 1e-3)) / growth
    phase = (turn - a) / (2 * np.pi)
    whorl = phase - np.floor(phase)
    tube = np.sqrt(np.clip(1 - (2 * whorl - 1) ** 2, 0, 1))
    ribs = 0.5 + 0.5 * np.cos(a * 34 + whorl * 1.6)
    body = tube * (0.72 + 0.28 * ribs * smooth(0.12, 0.4, r))
    return body * smooth(1.0, 0.93, r) * smooth(0.02, 0.08, r)


def shell(u, v, radius):
    r = np.hypot(u, v) / radius
    a = np.arctan2(u, v)
    fan = smooth(1.05, 0.85, np.abs(a)) * smooth(1.0, 0.9, r + 0.06 * np.cos(a * 17))
    ribs = 0.6 + 0.4 * np.cos(a * 17)
    rings = 0.9 + 0.1 * np.cos(r * 40)
    return fan * ribs * rings * np.sqrt(np.clip(r, 0, 1)) * smooth(1.02, 0.55, r) ** 0.4


def crinoid(u, v, radius):
    r = np.hypot(u, v) / radius
    a = np.arctan2(v, u)
    star = 0.25 + 0.08 * np.cos(5 * a)
    disc = smooth(1.0, 0.86, r) * (0.75 + 0.25 * np.cos(a * 26) * smooth(0.45, 0.8, r))
    return disc * smooth(star - 0.05, star + 0.05, r)


def frond(u, v, radius):
    length = v / radius
    side = np.abs(u) / radius
    taper = np.clip(0.42 * (1 - np.clip(length, 0, 1)) ** 0.8, 0, 1) * smooth(-0.02, 0.1, length)
    slant = length - side * 0.6
    pinna = np.abs(((slant * 17) % 1.0) - 0.5) * 2
    leaf = smooth(0.92, 0.6, pinna) * smooth(taper, taper * 0.8, side)
    stem = smooth(0.022, 0.008, side) * smooth(1.0, 0.96, length) * smooth(-0.2, -0.17, length)
    return np.maximum(leaf * 0.8, stem) * (length > -0.2) * (length < 1.0)


FOSSILS = {
    (2, 2): (ammonite, 0.42, 0.18, -0.2),
    (5, 5): (ammonite, 0.30, -0.3, 0.25),
    (3, 7): (shell, 0.34, 0.15, -0.3),
    (6, 0): (frond, 0.85, -0.05, -0.45),
    (1, 7): (crinoid, 0.13, 0.35, 0.3),
    (7, 3): (shell, 0.26, -0.25, 0.1),
    (0, 4): (frond, 0.7, 0.2, -0.4),
    (4, 2): (ammonite, 0.24, 0.42, 0.38),
}
CRINOID_BEDS = [(1, 7), (3, 5), (6, 2)]


def build(size):
    x, y = grid(size)
    pixel = SPAN / size
    scale = lambda metres: SPAN / metres

    pool = ThreadPoolExecutor(4)
    broad, lumps, medium, fine, grit, warp_x, warp_y, patches, clumps = pool.map(
        lambda k: spectral(size, *k),
        [
            (1, 2.2, 2, scale(1.2)),
            (2, 1.6, scale(1.6), scale(0.16)),
            (3, 2.0, scale(0.8), scale(0.05)),
            (4, 1.6, scale(0.12), scale(0.012)),
            (5, 0.6, scale(0.04)),
            (6, 2.4, scale(1.4), scale(0.12)),
            (7, 2.4, scale(1.4), scale(0.12)),
            (8, 2.2, scale(2.2), scale(0.12)),
            (9, 2.0, scale(1.0), scale(0.05)),
        ],
    )
    cells = {
        "chips": (60, 11, 1.0, (warp_x * 0.002, warp_y * 0.002)),
        "pits": (260, 12),
        "pores": (640, 13),
        "hair": (34, 14, 1.0, (medium * 0.0016 + fine * 0.0003, warp_y * 0.004)),
        "cushions": (46, 15, 1.0, (warp_x * 0.006, warp_y * 0.006)),
        "pebbles": (330, 16, 0.9),
        "lichen": (52, 17, 1.0, (medium * 0.0014, fine * 0.0008)),
    }
    cells = dict(zip(cells, pool.map(lambda k: worley(size, *k), cells.values())))

    wx = x + warp_x * 0.028 + fine * 0.0022
    wy = y + warp_y * 0.028 + fine * 0.0022
    col = np.clip(np.floor(wx / SQUARE + 4), -1, 8).astype(np.int32)
    row = np.clip(np.floor(wy / SQUARE + 4), -1, 8).astype(np.int32)
    inside = (col >= 0) & (col < 8) & (row >= 0) & (row < 8)
    u = wx - (col - 3.5) * SQUARE
    v = wy - (row - 3.5) * SQUARE
    light = inside & ((col + row) % 2 == 0)

    rng = np.random.default_rng(77)
    table = rng.random((10, 10, 12)).astype(np.float32)
    pick = lambda k: table[row + 1, col + 1, k]

    half = 0.915 + pick(0) * 0.03
    corner = 0.12 + pick(1) * 0.2
    qx = np.abs(u) - half + corner
    qy = np.abs(v) - half + corner
    edge = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - corner
    chip_near, _, chip_id = cells["chips"]
    chips = smooth(0.62, 0.95, chip_id) * smooth(0.55, 0.1, chip_near) * 0.07
    edge = edge + chips + medium * 0.006

    apron = np.maximum(np.abs(x), np.abs(y)) - 8.0
    apron = apron + warp_x * 0.05

    tilt = (pick(2) - 0.5) * 0.035 * u + (pick(3) - 0.5) * 0.035 * v
    top = 0.105 + (pick(4) - 0.5) * 0.045 + tilt
    shoulder = smooth(0.0, -0.13, edge)
    rounded = np.sqrt(np.clip(1 - (1 - np.clip(-edge / 0.11, 0, 1)) ** 2, 0, 1))
    stone = -0.2 + (top + 0.2) * rounded
    worn = broad * 0.006 + lumps * 0.0055 + medium * 0.0028
    strata = np.floor((top + medium * 0.006 + lumps * 0.012 + broad * 0.004) / 0.013)
    steps = smooth(0.25, 1.0, pick(5)) * (strata * 0.013 - top) * 0.55
    stone = stone + (worn + steps) * shoulder

    pit_near, _, pit_id = cells["pits"]
    pit_zone = smooth(0.1, 1.3, patches + medium * 0.4)
    pits = smooth(0.42, 0.08, pit_near) * (pit_id > 0.45) * pit_zone * pit_id
    small_near, _, small_id = cells["pores"]
    pores = smooth(0.4, 0.1, small_near) * (small_id > 0.6) * smooth(-0.4, 0.8, clumps)
    stone = stone - pits * 0.013 - pores * 0.0045

    crack = np.zeros_like(x)
    crack_line = np.zeros_like(x)
    jag_x = medium * 0.022 + fine * 0.006
    for k in range(2):
        angle = pick(6 + k) * np.pi * 2
        offset = (pick(8 + k) - 0.5) * 0.9
        along = u * np.cos(angle) + v * np.sin(angle)
        across = -u * np.sin(angle) + v * np.cos(angle) - offset + jag_x + 0.05 * np.sin(along * 3 + k)
        reach = smooth(-0.5, 0.2, along + (pick(10) - 0.5) * 1.6) if k else 1.0
        present = pick(10 + k) > (0.3 if k == 0 else 0.5)
        width = (0.004 + 0.012 * smooth(-0.8, 1.2, lumps)) * present * reach
        line = np.abs(across)
        crack = np.maximum(crack, smooth(width * 1.8 + 1e-5, width * 0.4, line) * present * reach)
        crack_line = np.maximum(crack_line, smooth(0.05, 0.0, line) * present * reach)
    f1, f2, _ = cells["hair"]
    hair = smooth(0.030, 0.006, f2 - f1) * smooth(0.2, 1.0, broad * 0.5 + patches * 0.6)
    crack_all = np.maximum(crack, hair * 0.45) * shoulder
    stone = stone - crack * 0.055 * shoulder - crack_line * 0.006 * shoulder - hair * 0.006

    fossil = np.zeros_like(x)
    for (c, r), (shape, radius, du, dv) in FOSSILS.items():
        cx = (c - 3.5) * SQUARE + du
        cy = (r - 3.5) * SQUARE + dv
        near = (np.abs(x - cx) < 1.2) & (np.abs(y - cy) < 1.2)
        lx = x[near] - cx
        ly = y[near] - cy
        spin = (c * 1.7 + r * 2.3) % 6.28
        if shape is frond:
            spin = 0.35 if c > 3 else -0.5
        px = lx * np.cos(spin) - ly * np.sin(spin)
        py = lx * np.sin(spin) + ly * np.cos(spin)
        fossil[near] = np.maximum(fossil[near], shape(px, py, radius))
    for c, r in CRINOID_BEDS:
        for _ in range(9):
            cx = (c - 3.5) * SQUARE + rng.uniform(-0.75, 0.75)
            cy = (r - 3.5) * SQUARE + rng.uniform(-0.75, 0.75)
            radius = rng.uniform(0.035, 0.075)
            near = (np.abs(x - cx) < 0.1) & (np.abs(y - cy) < 0.1)
            fossil[near] = np.maximum(
                fossil[near], crinoid(x[near] - cx, y[near] - cy, radius) * 0.7
            )
    fossil = fossil * light * shoulder * (1 - crack)
    worn_fossil = fossil * (0.75 + 0.25 * smooth(-1, 0.6, medium))
    stone = stone + worn_fossil * 0.030

    bank = smooth(0.03, -0.22, edge)
    hollow = smooth(0.35, 1.25, patches + clumps * 0.35)
    ground = -0.2 + 0.255 * bank ** 0.7
    cushions, _, _ = cells["cushions"]
    cushion = np.sqrt(np.clip(1 - (cushions / 0.85) ** 2, 0, 1))
    moss_body = 0.045 * cushion + lumps * 0.014 + broad * 0.012 + clumps * 0.006
    ground = ground + bank * (moss_body * (1 - hollow * 0.75) - hollow * 0.035)

    rim = smooth(0.02, 0.4, apron)
    rim_ground = mix(-0.2, 0.09, smooth(0.03, 0.36, apron)) + (
        moss_body * 1.3 + broad * 0.03
    ) * smooth(0.05, 0.5, apron)

    away = np.abs(y - 2.0 - 0.10 * np.sin(x * 2.1) - 0.05 * np.sin(x * 5.3)) + medium * 0.012
    outlet = smooth(0.50, 0.15, away) * smooth(7.9, 8.1, x)
    rim_ground = mix(rim_ground, np.minimum(rim_ground, -0.2), outlet)

    height = np.where(light, stone, ground)
    bed = -0.2 + medium * 0.012 + grit * 0.0015
    pebble_near, _, pebble_id = cells["pebbles"]
    pebbles = np.sqrt(np.clip(1 - (pebble_near / 0.45) ** 2, 0, 1)) * (pebble_id > 0.35)
    bed = bed + pebbles * 0.020 * pebble_id
    outside = ~inside
    height = np.where(outside, rim_ground, height)
    height = np.maximum(height, bed)

    creep = smooth(0.25, 0.9, clumps * 0.55 + patches * 0.5 + smooth(-0.22, -0.02, edge) * 1.1 - 0.55)
    creep = creep * light * (1 - fossil) * smooth(0.06, -0.01, edge)
    creep = np.maximum(creep, crack_line * smooth(0.3, 1.2, clumps + 0.3) * light * shoulder * 0.9)
    height = height + creep * (0.014 + 0.012 * np.clip(clumps, -1, 1))

    above = smooth(WATER - 0.02, WATER + 0.035, height)
    stone_mask = light * (1 - creep) * smooth(-0.17, -0.12, height)
    soil_rim = smooth(0.5, 1.4, patches + clumps * 0.3)
    moss_ground = (1 - hollow) * bank
    moss_mask = np.where(light, creep, np.where(outside, (1 - soil_rim) * rim, moss_ground)) * above
    litter_mask = np.where(light, 0, np.where(outside, soil_rim * rim, hollow * bank)) * above

    fine_height = height + (grit * 0.0007 + fine * 0.0011) * stone_mask
    occlusion = cavity(fine_height, pixel)

    tone = np.clip(0.5 + 0.13 * broad + 0.10 * lumps + 0.08 * medium + (pick(4) - 0.5) * 0.5, 0, 1)
    albedo = ramp(tone, [(0, "#8f8571"), (0.35, "#b3a88f"), (0.65, "#cdc3aa"), (1, "#e2dac4")])
    warm = smooth(0.3, 1.6, patches * 0.7 + broad * 0.7)[..., None]
    albedo = mix(albedo, albedo * np.array([1.06, 0.90, 0.68], np.float32), warm * 0.6)
    grey = smooth(0.2, 1.4, -patches * 0.8 + medium * 0.5)[..., None]
    albedo = mix(albedo, albedo * np.array([0.76, 0.80, 0.82], np.float32), grey * 0.55)
    albedo *= (1 + 0.055 * fine + 0.05 * grit)[..., None]
    albedo = mix(albedo, srgb("#3d3528") * (1 + 0.1 * grit[..., None]), (crack_all * 0.88)[..., None])
    albedo = mix(albedo, albedo * 0.62, np.clip(pits + pores * 0.6, 0, 1)[..., None])
    recess = smooth(0.0, 0.55, 1 - occlusion)[..., None]
    albedo = mix(albedo, albedo * srgb("#a08a63") * 1.5, recess * 0.7)
    albedo = mix(albedo, srgb("#d9c9a3") * (0.72 + 0.4 * worn_fossil[..., None]), (fossil * 0.65)[..., None])

    lich_near, lich_second, lich_id = cells["lichen"]
    rosette = smooth(0.50, 0.40, lich_near + 0.06 * fine + 0.05 * medium)
    rosette = rosette * (lich_id > 0.70) * smooth(-0.3, 0.8, patches * -0.6 + clumps * 0.6)
    ring = smooth(0.2, 0.44, lich_near)
    hue = (lich_id - 0.70) / 0.3
    lichen = np.where(
        (hue < 0.45)[..., None],
        mix(srgb("#9aa884"), srgb("#c9d0b4"), ring[..., None]),
        np.where(
            (hue < 0.75)[..., None],
            mix(srgb("#7d8a86"), srgb("#dfe2d6"), ring[..., None]),
            mix(srgb("#a5701f"), srgb("#d59a35"), ring[..., None]),
        ),
    )
    speckle = smooth(-0.6, 0.6, grit + fine * 0.5)
    lichen_mask = rosette * (0.45 + 0.5 * speckle) * stone_mask * (1 - crack_all)
    albedo = mix(albedo, lichen, lichen_mask[..., None] * 0.85)
    fine_height = fine_height + lichen_mask * 0.0015 * speckle

    damp = smooth(WATER + 0.10, WATER + 0.005, height)
    algae = damp * light
    albedo = mix(albedo, albedo * np.array([0.42, 0.46, 0.30], np.float32), algae[..., None] * 0.9)

    bed_tone = np.clip(0.5 + 0.18 * medium + 0.4 * (pebble_id - 0.5) * (pebbles > 0), 0, 1)
    bed_color = ramp(bed_tone, [(0, "#17130d"), (0.5, "#332a1c"), (1, "#5d513c")])
    under = smooth(-0.10, -0.15, height)[..., None]
    albedo = mix(albedo, bed_color, under)

    macro = ramp(
        np.clip(0.5 + 0.20 * broad + 0.13 * lumps + 0.12 * clumps, 0, 1),
        [(0, "#7c8f4a"), (0.35, "#93a552"), (0.6, "#b0b85a"), (0.85, "#c9c069"), (1, "#d9b866")],
    )
    vegetal = np.maximum(moss_mask, litter_mask)[..., None]
    albedo = mix(albedo, macro, vegetal)

    rough = 0.80 + 0.06 * fine - 0.14 * smooth(0.0, 1.5, broad) + 0.1 * lichen_mask
    rough = rough + 0.1 * crack_all
    rough = mix(rough, 0.28, damp * 0.85)
    return {
        "x": x,
        "y": y,
        "height": height,
        "fine": fine_height,
        "albedo": albedo,
        "normal": normals(fine_height, pixel),
        "occlusion": np.clip(occlusion, 0, 1),
        "rough": np.clip(rough, 0.05, 1),
        "stone": np.clip(stone_mask, 0, 1),
        "moss": np.clip(moss_mask, 0, 1),
        "litter": np.clip(litter_mask, 0, 1),
        "damp": np.clip(damp, 0, 1),
    }


def main():
    from images import save

    out = sys.argv[sys.argv.index("--") + 1]
    size = int(sys.argv[sys.argv.index("--") + 2])
    f = build(size)
    n = f["normal"].copy()
    n[..., 1] *= -1
    save(f"{out}/field_albedo.webp", encode(f["albedo"]), 88)
    save(f"{out}/field_normal.webp", n * 0.5 + 0.5, 92)
    save(f"{out}/field_surface.webp", np.stack([f["occlusion"], f["rough"], f["damp"]], -1), 88)
    step = max(1, size // 2048)
    masks = np.stack([f["stone"], f["moss"], f["litter"]], -1)[::step, ::step]
    save(f"{out}/field_masks.webp", masks, 90)
    level = np.clip((f["height"][::step, ::step] + 0.25) / 0.6, 0, 1)
    save(f"{out}/field_level.webp", level, 95)
    np.save(f"{out}/field_height.npy", f["height"][:: max(1, size // 2048), :: max(1, size // 2048)])


if __name__ == "__main__":
    main()
