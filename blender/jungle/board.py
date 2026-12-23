import json
import os
import sys

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import plants
from field import WATER
from fields import mix, smooth
from shapes import UP, Shape, build_mesh, curve, grid_faces, unit

SPAN = 18.0
AROUND = 1100
PERCHES = ((10.75, -8.75), (-10.72, -2.5), (-10.6, -1.5), (-10.1, 3.6), (-10.25, -9.0), (-11.0, 6.25), (10.0, 7.75), (10.75, 1.5), (-11.0, -4.5), (11.0, -3.0))
SPIRES = (
    (0.8, 0.6, -3.2, 10.6, 4.1),
    (-4.6, -2.6, -3.9, 6.6, 2.4),
    (4.9, -3.4, -3.6, 5.4, 2.2),
    (-3.6, 4.3, -3.8, 5.9, 2.3),
    (4.6, 4.4, -3.6, 6.9, 2.1),
    (-7.6, 1.2, -2.8, 4.4, 1.7),
    (8.0, 1.0, -2.6, 3.9, 1.6),
    (0.6, -6.6, -2.9, 4.6, 1.8),
    (-0.8, 7.2, -2.7, 3.7, 1.6),
)

VARIANTS = {
    "sprig": 1, "daisy": 1, "rootlets": 2, "bramble": 5, "briar": 4, "deadfern": 5, "deadgrass": 4, "shrub": 5,
    "seedhead": 4, "deadleaf": 3, "duskleaf": 3, "twig": 3, "lantern": 5, "gloombell": 4, "pearls": 3, "tendril": 4, "vine": 3, "barevine": 3,
}


class Noise3:
    def __init__(self, seed):
        rng = np.random.default_rng(seed)
        self.values = rng.uniform(-1, 1, (32, 32, 32)).astype(np.float32)

    def __call__(self, p):
        base = np.floor(p).astype(np.int32)
        f = p - base
        f = f * f * (3 - 2 * f)
        out = 0.0
        for i in (0, 1):
            for j in (0, 1):
                for k in (0, 1):
                    w = (f[..., 0] if i else 1 - f[..., 0]) * (f[..., 1] if j else 1 - f[..., 1])
                    w = w * (f[..., 2] if k else 1 - f[..., 2])
                    out = out + w * self.values[
                        (base[..., 0] + i) % 32, (base[..., 1] + j) % 32, (base[..., 2] + k) % 32
                    ]
        return out

    def fractal(self, p, octaves=4):
        total, gain = 0.0, 1.0
        for o in range(octaves):
            total = total + self(p * 2.03**o + o * 17.3) * gain
            gain *= 0.5
        return total


def chunks(p, seed):
    rng = np.random.default_rng(seed)
    points = rng.random((16, 16, 16, 3))
    tilt = rng.normal(0, 1, (16, 16, 16, 3))
    lift = rng.uniform(-1, 1, (16, 16, 16))
    base = np.floor(p).astype(np.int32)
    best = np.full(p.shape[:-1], 9.0)
    second = np.full(p.shape[:-1], 9.0)
    value = np.zeros(p.shape[:-1])
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for k in (-1, 0, 1):
                c = base + np.array([i, j, k])
                key = (c[..., 0] % 16, c[..., 1] % 16, c[..., 2] % 16)
                center = c + points[key]
                offset = p - center
                d = np.linalg.norm(offset, axis=-1)
                here = lift[key] + 0.75 * np.sum(offset * tilt[key], -1)
                closer = d < best
                second = np.where(closer, best, np.minimum(second, d))
                value = np.where(closer, here, value)
                best = np.where(closer, d, best)
    return value, smooth(0.10, 0.0, second - best)


def outward(vertices, faces):
    corners = (vertices - vertices.mean(0))[faces]
    a, b, c, d = (corners[:, i] for i in range(4))
    volume = np.einsum("ij,ij->", a, np.cross(b, c)) + np.einsum("ij,ij->", a, np.cross(c, d))
    return faces if volume > 0 else faces[:, ::-1]


soft = Noise3(1)
other = Noise3(2)


class Ground:
    def __init__(self, path):
        self.height = np.load(path)

    def __call__(self, x, y):
        size = self.height.shape[0]
        u = np.clip((np.asarray(x) / SPAN + 0.5) * size - 0.5, 0, size - 1.001)
        v = np.clip((-np.asarray(y) / SPAN + 0.5) * size - 0.5, 0, size - 1.001)
        i, j = u.astype(int), v.astype(int)
        fu, fv = u - i, v - j
        h = self.height
        return (h[j, i] * (1 - fu) + h[j, i + 1] * fu) * (1 - fv) + (
            h[j + 1, i] * (1 - fu) + h[j + 1, i + 1] * fu
        ) * fv


def direction(theta):
    c, s = np.cos(theta), np.sin(theta)
    return c, s, 1.0 / np.maximum(np.abs(c), np.abs(s))


def outline(theta):
    c, s = np.cos(theta), np.sin(theta)
    n = 4.6
    radius = (np.abs(c / 12.1) ** n + np.abs(s / 11.0) ** n) ** (-1 / n)
    ring = np.stack([c * 2.2, s * 2.2, np.zeros_like(c) + 3.1], -1)
    fine = np.stack([c * 9, s * 9, np.zeros_like(c) + 7.7], -1)
    return radius * (1 + 0.075 * soft.fractal(ring, 3) + 0.016 * other.fractal(fine, 3))


def rim_height(x, y):
    p = np.stack([x * 0.35, y * 0.35, np.zeros_like(x) + 0.7], -1)
    q = np.stack([x * 1.7, y * 1.7, np.zeros_like(x) + 4.2], -1)
    corner = smooth(9.2, 11.5, np.abs(x)) * smooth(8.0, 10.5, np.abs(y))
    side = smooth(9.2, 11.0, np.abs(x))
    hills = 0.12 + 0.24 * (soft.fractal(p, 3) + 0.6) + 0.22 * side + 0.55 * corner
    return hills + 0.05 * other.fractal(q, 4)


def gully(x):
    return -2.0 + 0.10 * np.sin(x * 2.1) + 0.05 * np.sin(x * 5.3)


def stream(x, y, z):
    away = np.abs(y - gully(x)) + 0.04 * other(np.stack([x * 5, y * 5, np.zeros_like(x)], -1))
    bank = smooth(0.52, 0.15, away) * smooth(8.6, 9.0, x)
    return mix(z, np.minimum(z, -0.15 - 0.03 * np.maximum(x - 9, 0)), bank)


def strata(p, depth):
    spread = np.random.default_rng(77)
    hard, kind = spread.random(64), spread.random(64)
    level = np.maximum((depth + 0.5 * soft.fractal(p * np.array([0.35, 0.35, 0.1]), 3) + 0.05 * p[..., 0] - 0.03 * p[..., 1]) / 0.62, 0)
    layer = np.floor(level).astype(int) % 64
    within = level % 1.0
    shelf = (hard[layer] - 0.42) * smooth(0.0, 0.12, within) * smooth(1.0, 0.72, within)
    caves = smooth(0.35, 0.85, soft.fractal(p * np.array([0.42, 0.42, 0.55]) + 11, 2)) * smooth(1.6, 2.4, depth)
    tones = np.clip(kind[layer] + 0.07 * other.fractal(p * 1.4, 2), 0.02, 0.98)
    seams = smooth(0.13, 0.0, np.minimum(within, 1 - within)) * 0.7
    return shelf, caves, tones, seams


def spire(x, y, top, length, radius, seed, roof):
    rows, columns = 150, 170
    t = np.linspace(0, 1, rows)
    lon = np.linspace(0, 2 * np.pi, columns)
    LON, T = np.meshgrid(lon, t)
    c, s = np.cos(LON), np.sin(LON)
    lobes = 1 + 0.30 * soft.fractal(np.stack([c * 1.1 + seed * 3.1, s * 1.1, T * length * 0.22], -1), 2)
    r = radius * (0.93 * (1 - T) ** 0.82 + 0.07 * (1 - T) ** 0.2) * lobes
    lean = 0.35 * radius
    p = np.stack([x + r * c + lean * np.sin(T * 2.2 + seed) * T, y + r * s + lean * np.cos(T * 1.7 + seed) * T, top - T * length], -1)
    p[:, -1] = p[:, 0]
    out = np.stack([c, s, np.full_like(c, -0.35)], -1)
    out /= np.linalg.norm(out, axis=-1, keepdims=True)
    deep = 0.4 - p[..., 2]
    shelf, caves, tones, seams = strata(p, deep)
    big, big_joint = chunks(p * np.array([0.8, 0.8, 0.95]), 31)
    small, small_joint = chunks(p * np.array([2.1, 2.1, 2.4]), 32)
    fade = np.clip((1 - T) * 1.6, 0.12, 1)
    p = p + out * ((0.62 * shelf - 0.4 * caves + 0.24 * big + 0.1 * small - 0.14 * big_joint - 0.05 * small_joint) * fade)[..., None]
    hanging = np.array([roof(px, py) - pz for px, py, pz in p[0]])
    gap = np.where(hanging > 0.12, hanging + 0.4, 0)
    near = np.array([gap[(np.arange(columns) + k) % columns] * (1 - abs(k) / 7) for k in range(-6, 7)])
    lift = near.max(0)
    p[..., 2] += lift * smooth(0.34, 0.0, T)
    pocket = smooth(-0.15, 0.35, soft.fractal(np.stack([c * 1.7 + seed * 5.3, s * 1.7, T * 1.5], -1), 2))
    pocket = pocket * smooth(0.1, 0.7, lift) * smooth(0.24, 0.13, T) * smooth(0.0, 0.07, T)
    p[..., 0] -= c * r * 0.5 * pocket
    p[..., 1] -= s * r * 0.5 * pocket
    p[:, -1] = p[:, 0]
    hollow = np.clip(1 - 0.75 * np.maximum.reduce([big_joint, small_joint * 0.6, seams, caves * 0.9, pocket * 0.8]), 0, 1)
    wet = smooth(0.1, 0.8, soft.fractal(p * np.array([0.9, 0.9, 0.12]) + 5, 3))
    one = np.ones_like(T)
    colors = np.stack([one * 0, one, wet, hollow], -1)
    normal = np.cross(np.gradient(p, axis=0), np.gradient(p, axis=1))
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True) + 1e-9
    normal *= np.sign((normal * out).sum(-1).mean())
    return p, normal, deep, (p.reshape(-1, 3), grid_faces(rows, columns), colors.reshape(-1, 4), np.stack([tones, one * 0.5], -1).reshape(-1, 2))


def island(ground):
    theta = np.linspace(0, 2 * np.pi, AROUND + 1)
    c, s, square = direction(theta)
    inner = 8.7 * square
    outer = outline(theta)
    rows = []
    layers = []
    top_rows = 46
    for k in np.linspace(0, 1, top_rows):
        r = mix(inner, outer, k)
        x, y = r * c, r * s
        edge = np.maximum(np.abs(x), np.abs(y))
        blend = smooth(9.0, 9.7, edge)
        clamp = np.maximum(edge / 8.98, 1)
        flat = ground(x / clamp, y / clamp)
        lip = -0.42 * smooth(0.86, 1.0, k) ** 2
        z = mix(flat, rim_height(x, y), blend) + lip
        z = stream(x, y, z) - 0.03 * smooth(8.97, 8.9, edge)
        rows.append(np.stack([x, y, z], -1))
        layers.append(np.full_like(x, 0.0))
    rim = rows[-1]
    spin = np.stack([c * 1.5, s * 1.5, np.zeros_like(c) + 9.1], -1)
    fang = np.stack([c * 4.2, s * 4.2, np.zeros_like(c) + 2.4], -1)
    deep = 4.1 + 0.7 * soft.fractal(spin, 2) + 0.5 * np.abs(other.fractal(fang, 2))
    depth_rows = 190
    for k in np.linspace(0, 1, depth_rows + 1)[1:]:
        down = k**1.15
        d = down * deep
        bulge = 0.24 * smooth(0, 0.35, d) - 0.30 * smooth(0.5, 1.0, d) + 0.42 * smooth(1.25, 1.7, d)
        shrink = np.clip(1 - down**1.75, 0, 1) ** 0.62
        r = outer * shrink * (1 + bulge / 11)
        rows.append(np.stack([r * c, r * s, rim[:, 2] - d], -1))
        layers.append(d)
    p = np.stack(rows)
    depth = np.stack(layers)
    p[:, -1] = p[:, 0]
    du = np.gradient(p, axis=1)
    du[:, 0] = du[:, -1] = p[:, 1] - p[:, -2]
    dv = np.gradient(p, axis=0)
    normal = np.cross(dv, du)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True) + 1e-9
    stony = smooth(1.0, 1.9, depth + 0.35 * soft.fractal(p * 0.9, 3))
    earthy = smooth(0.05, 0.4, depth) * (1 - stony)
    squash = np.array([0.8, 0.8, 1.35])
    big, big_joint = chunks(p * 0.62 * squash, 31)
    small, small_joint = chunks(p * 1.7 * squash, 32)
    fade = smooth(1.0, 0.86, np.linspace(0, 1, top_rows + depth_rows))[:, None]
    shelf, caves, tones, seams = strata(p, depth)
    rocky = 0.78 * shelf - 0.75 * caves + 0.30 * big + 0.13 * small - 0.18 * big_joint - 0.07 * small_joint
    soil = 0.10 * other.fractal(p * 1.6, 4) + 0.06 * small
    move = (stony * rocky + earthy * soil) * mix(0.4, 1.0, fade)
    p = p + normal * move[..., None]
    wet = smooth(0.15, 0.9, soft.fractal(p * np.array([0.9, 0.9, 0.12]) + 5, 3)) * smooth(0.3, 1.5, depth)
    hollow = np.clip(1 - 0.75 * np.maximum.reduce([big_joint, small_joint * 0.6, seams, caves * 0.95]) * stony, 0, 1)
    below = 1 - 0.45 * smooth(0.0, 0.5, depth) * smooth(1.6, 0.6, depth)
    colors = np.stack([earthy, stony, wet, hollow * below], -1)
    faces = grid_faces(p.shape[0], AROUND + 1)
    du = np.gradient(p, axis=1)
    normal = np.cross(np.gradient(p, axis=0), du)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True) + 1e-9
    return p, depth, normal, (p.reshape(-1, 3), faces, colors.reshape(-1, 4), np.stack([tones, np.full_like(tones, 0.5)], -1).reshape(-1, 2))


def boulder(rng, center, size, squash, seed, rows=34, columns=66):
    lat = np.linspace(0.001, np.pi - 0.001, rows)
    lon = np.linspace(0, 2 * np.pi, columns)
    LON, LAT = np.meshgrid(lon, lat)
    ball = np.stack([np.sin(LAT) * np.cos(LON), np.sin(LAT) * np.sin(LON), np.cos(LAT)], -1)
    value, joint = chunks(ball * 1.15 + seed * 3.7, 40 + seed % 5)
    fine, _ = chunks(ball * 2.6 + seed * 1.9, 50 + seed % 5)
    r = 1 + 0.26 * value + 0.09 * fine + 0.05 * other.fractal(ball * 3 + seed, 3)
    r[:, -1] = r[:, 0]
    p = ball * r[..., None] * size * squash
    turn_by = rng.uniform(0, 6.28)
    c, s = np.cos(turn_by), np.sin(turn_by)
    p = p @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]) + center
    ones = np.ones_like(value)
    shade = 1 - 0.6 * joint
    colors = np.stack([ones * 0, ones, ones * 0.15, shade], -1)
    kind = np.full_like(value, 0.35 + 0.3 * np.sin(seed * 2.7))
    return p.reshape(-1, 3), grid_faces(rows, columns), colors.reshape(-1, 4), np.stack([kind, kind * 0 + 0.5], -1).reshape(-1, 2)


def settled(piece, spot, size, theta):
    vertices, faces, colors, uvs = piece
    out = np.array([np.cos(theta), np.sin(theta), 0.0])
    bare = smooth(-0.1, 0.5, (vertices - spot) @ out / size)
    colors = colors.copy()
    colors[:, 0], colors[:, 1] = 1 - bare, bare
    tone = np.array([0.4, 0.62, 0.66, 0.9])[int(size * 1e4) % 4]
    return vertices - out * size * 0.4, faces, colors, np.stack([np.full(len(uvs), tone), uvs[:, 1]], 1)


def stalactite(rng, tip_from, length, radius):
    rows, columns = 14, 9
    t = np.linspace(0, 1, rows)
    lon = np.linspace(0, 2 * np.pi, columns)
    LON, T = np.meshgrid(lon, t)
    rings = 1 + 0.10 * np.sin(T * length * 38 + rng.uniform(0, 6)) + 0.12 * np.sin(LON * 2 + rng.uniform(0, 6))
    r = radius * ((1 - T) ** 1.6 * 0.82 + 0.16 * (1 - T) ** 0.5) * rings
    bend = rng.normal(0, 0.05, 2) * length
    p = np.stack([r * np.cos(LON) + bend[0] * T**2, r * np.sin(LON) + bend[1] * T**2, 0.16 - T * (length + 0.16)], -1) + tip_from
    p[:, -1] = p[:, 0]
    one = np.ones_like(T)
    colors = np.stack([one * 0, one, 0.35 + 0.6 * T, 0.45 + 0.55 * smooth(0.0, 0.3, T)], -1)
    return p.reshape(-1, 3), grid_faces(rows, columns), colors.reshape(-1, 4), np.stack([one * 0.62, one * 0.5], -1).reshape(-1, 2)


def field_mesh(ground, cells):
    axis = np.linspace(-SPAN / 2 + 0.001, SPAN / 2 - 0.001, cells)
    x, y = np.meshgrid(axis, axis)
    z = ground(x, y)
    return build_mesh("field", np.stack([x, y, z], -1).reshape(-1, 3), grid_faces(cells, cells))


def stump(rng, height, radius, fins, jag):
    rows, columns = 96, 193
    t = np.linspace(0, 1, rows)
    a = np.linspace(0, 2 * np.pi, columns)
    A, T = np.meshgrid(a, t)
    phases = np.sort(rng.uniform(0, 2 * np.pi, fins)) + 0.0
    flare = np.zeros_like(A)
    for phase in phases:
        near = np.abs((A - phase + np.pi) % (2 * np.pi) - np.pi)
        flare += np.exp(-((near / 0.17) ** 2)) * rng.uniform(0.75, 1.25)
    ring = np.stack([np.cos(A) * 1.5, np.sin(A) * 1.5, T * 1.1], -1)
    r = radius * (0.72 + 0.10 * soft.fractal(ring * 1.3, 3) + flare * 1.75 * (1 - T) ** 2.6 + 0.10 * flare)
    r = r + 0.05 * other.fractal(np.stack([np.cos(A) * 5, np.sin(A) * 5, T * height * 0.9], -1), 4) * (1 - 0.4 * T)
    top = height * (1 + jag * other.fractal(np.stack([np.cos(a) * 2.6, np.sin(a) * 2.6, np.zeros_like(a)], -1), 3))
    z = T * top[None, :] - 0.15 - 0.4 * (1 - T) ** 9
    r = r * (1 - 0.4 * (1 - T) ** 12)
    p = np.stack([r * np.cos(A), r * np.sin(A), z], -1)
    p[:, -1] = p[:, 0]
    inside = p[-1] * np.array([0.72, 0.72, 1]) - np.array([0, 0, 0.08])
    core = p[-1] * np.array([0.6, 0.6, 1]) - np.array([0, 0, height * 0.45])
    closed = np.zeros_like(core) + core.mean(0)
    p = np.concatenate([p, [inside, core, closed]])
    dark = np.concatenate([np.clip(0.45 + T * 2, 0, 1), np.full((1, columns), 0.9), np.full((1, columns), 0.35), np.full((1, columns), 0.2)])
    uv = np.stack([np.tile(np.linspace(0, 4, columns), (rows + 3, 1)), np.repeat(np.concatenate([t * height, [height * 1.1, height * 1.4, height * 1.6]]), columns).reshape(rows + 3, columns)], -1)
    torn = smooth(0.80, 0.93, T + 0.09 * other.fractal(np.stack([np.cos(A) * 3, np.sin(A) * 3, T * 2], -1), 3))
    torn = np.concatenate([torn, np.ones((3, columns))])
    colors = np.stack([np.zeros_like(dark), torn, dark, np.zeros_like(dark)], -1)
    shape = Shape()
    shape.add(p.reshape(-1, 3), uv.reshape(-1, 2), colors.reshape(-1, 4), grid_faces(rows + 3, columns))
    return shape, phases


def moved(shape, offset, spin=0.0):
    c, s = np.cos(spin), np.sin(spin)
    matrix = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    shape.vertices = [(v @ matrix.T + np.asarray(offset)).astype(np.float32) for v in shape.vertices]
    return shape


def log(rng, surface):
    shape = Shape()
    count, sides = 44, 26
    y = np.linspace(-2.6, 4.3, count)
    x = -10.45 + 0.22 * np.sin(y * 0.6) + 0.05 * y
    ground = surface(x, y)
    radius = 0.44 - 0.018 * (y + 2.6)
    z = np.convolve(np.pad(ground, 4, mode="edge"), np.ones(9) / 9, "valid") + radius * 0.62
    path = np.stack([x, y, z], 1)
    offsets = rng.uniform(0, 6.28, 4)

    def flute(angle, travelled):
        return 1 + 0.07 * np.sin(angle * 2 + offsets[0] + travelled * 0.5) + 0.045 * np.sin(angle * 5 + offsets[1]) + 0.03 * np.sin(angle * 9 + travelled * 2)

    shape.tube(path, radius, "bark", sides, metric=1.0, shade=(1, 1), flute=flute)
    for end, sign in ((0, 1), (-1, -1)):
        lip = path[end]
        ring = [lip, lip + np.array([0, 0.03 * sign, 0]), lip + np.array([0, 0.5 * sign, 0.0]), lip + np.array([0, 0.55 * sign, 0.0])]
        shape.tube(ring, np.array([1.0, 0.74, 0.62, 0.01]) * radius[end], "bark", sides, metric=0.6, shade=(1.1, 0.12), tint=1.0, flute=flute)
    for at, angle, length in ((10, 1.1, 0.55), (24, 2.2, 0.4), (33, 0.7, 0.7)):
        out = np.array([np.cos(angle), 0.25, np.sin(angle)])
        start = path[at] + out * radius[at] * 0.7
        plants.root(shape, rng, [start, start + out * length * 0.6, start + out * length + UP * 0.08], 0.075, 0.45, 10, 9)
    return shape, path, radius


def cascade(trees, surface):
    across = np.linspace(-1, 1, 25)
    line = np.linspace(8.75, 14.0, 400)
    edge = line[np.hypot(line, gully(line)) < outline(np.arctan2(gully(line), line))][-1]
    start = np.linspace(8.8, edge, 48)
    level = WATER - 0.002 * smooth(8.95, 8.8, start) - 0.035 * smooth(9.0, edge, start)
    level = mix(level, surface(edge, gully(edge)) + 0.045, smooth(edge - 1.1, edge + 0.15, start))
    theta = np.arctan2(-2.0, 12.3) % (2 * np.pi)
    out = np.array([np.cos(theta), np.sin(theta), 0.0])
    side = np.array([-out[1], out[0], 0.0])
    drops = np.linspace(0, 8.4, 170)
    walls = np.full((len(drops), len(across)), -1e3)
    center = np.array([edge, gully(edge), 0.0]) @ side
    for i, d in enumerate(drops):
        for j, s in enumerate(across):
            origin = out * 18 + side * (center + s * 0.42) + UP * (level[-1] - d)
            for tree in trees:
                spot, _, _, _ = tree.ray_cast(origin.tolist(), (-out).tolist(), 9.0)
                if spot is not None:
                    walls[i, j] = max(walls[i, j], np.asarray(spot) @ out)
    smooth_walls = walls.copy()
    for j in range(len(across)):
        near = slice(max(0, j - 1), j + 2)
        smooth_walls[:, j] = walls[:, near].max(1)
    shore = np.minimum(smooth_walls, smooth_walls[:, np.clip(np.arange(25), 5, 19)])
    smooth_walls = mix(smooth_walls, shore, smooth(1.1, 0.5, drops)[:, None])
    brook, rows, uvs, colors, spots = [], [], [], [], []
    inward = smooth(1.0, 0.55, np.abs(across))
    for x, height in zip(start, level):
        half = mix(0.66, 0.40, smooth(edge - 0.7, edge, x))
        points = np.stack([np.full(25, x), gully(x) + across * half, np.full(25, height)], 1)
        clock = np.full(25, (x - 8.9) / 0.8)
        haste = smooth(edge - 1.8, edge, x)
        deep = np.clip((height - surface(points[:, 0], points[:, 1])) / 0.25, 0, 1)
        brook.append((points, clock, np.stack([deep, np.full(25, haste), np.zeros(25), mix(1.0, inward, smooth(edge - 0.12, edge, x))], 1)))
        if x > edge - 1.2:
            rows.append(points + UP * 0.004)
            uvs.append(np.stack([(across + 1) / 2, clock], 1))
            colors.append(np.stack([np.zeros(25), np.zeros(25), np.full(25, 1 - 0.75 * haste), np.full(25, smooth(edge - 1.0, edge, x))], 1))
    top = level[-1]
    reach = np.full(25, brook[-1][0][12] @ out)
    speed = np.full(25, 0.8)
    clocks = brook[-1][1]
    push = np.full(25, 0.35)
    for i, d in enumerate(drops):
        step = drops[1]
        speed = np.sqrt(speed**2 + 2 * 7.5 * step)
        reach = reach + push * step / speed
        hit = np.clip((smooth_walls[i] + 0.05 - reach) / 0.05, 0, 1)
        reach = np.maximum(reach, smooth_walls[i] + 0.05)
        speed = speed * (1 - 0.16 * hit)
        push = np.where(hit > 0.2, 0.75, push * 0.985)
        reach = np.convolve(np.pad(reach, 1, mode="edge"), [0.2, 0.6, 0.2], "valid")
        reach = np.maximum(reach, smooth_walls[i] + 0.04)
        clocks = clocks + step / speed
        half = 0.40 * (1 - 0.18 * smooth(0, 0.8, d) + 0.35 * smooth(1.0, 7.0, d))
        points = reach[:, None] * out + (center + across * half)[:, None] * side
        points[:, 2] = top - d
        rows.append(points)
        uvs.append(np.stack([(across + 1) / 2, clocks], 1))
        loose = np.full(25, smooth(0.2, 7.5, d))
        colors.append(np.stack([hit, loose, np.full(25, 0.25 * smooth(0.9, 0.0, d)), np.ones(25)], 1))
        if d < 0.7:
            brook.append((points, clocks, np.stack([np.full(25, 0.18), np.ones(25), np.zeros(25), inward * smooth(0.6, 0.0, d)], 1)))
        for j in range(3, 22, 3):
            if hit[j] > 0.35 and d > 0.3:
                spots.append([*points[j], float(hit[j])])
        if d > 3.2 and i % 3 == 0:
            spots.append([*points[(i * 7) % 25], 0.5])
    print("wall", np.round(smooth_walls[::12, 12], 2).tolist())
    print("path", [round(float(r[12] @ out), 2) for r in rows[-170::12]])
    run = Shape()
    points, clocks, states = zip(*brook)
    ends = np.stack([np.tile((across + 1) / 2, len(brook)), np.concatenate(clocks)], 1)
    run.add(np.concatenate(points), ends, np.concatenate(states), grid_faces(len(brook), 25)[:, ::-1])
    shape = Shape()
    shape.add(np.concatenate(rows), np.concatenate(uvs), np.concatenate(colors), grid_faces(len(rows), 25))
    return shape.mesh("cascade"), run.mesh("brook"), spots


def main():
    maps, target = sys.argv[sys.argv.index("--") + 1 :][:2]
    for item in list(bpy.data.objects):
        bpy.data.objects.remove(item)
    collection = bpy.data.collections.new("Jungle board")
    bpy.context.scene.collection.children.link(collection)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[-1]
    rng = np.random.default_rng(12)
    ground = Ground(f"{maps}/field_height.npy")

    def link(mesh, reduce=None):
        item = bpy.data.objects.new(mesh.name, mesh)
        collection.objects.link(item)
        if reduce:
            modifier = item.modifiers.new("reduce", "DECIMATE")
            modifier.ratio = reduce
            bpy.context.view_layer.update()
            evaluated = item.evaluated_get(bpy.context.evaluated_depsgraph_get())
            lighter = bpy.data.meshes.new_from_object(evaluated)
            item.modifiers.clear()
            name = mesh.name
            item.data = lighter
            bpy.data.meshes.remove(mesh)
            lighter.name = name
        print(item.name, sum(len(p.vertices) - 2 for p in item.data.polygons), "tris")
        return item

    p, depth, normal, slab = island(ground)
    rows = p.shape[0]
    link(field_mesh(ground, 560), 0.36)

    def surface(x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        edge = np.maximum(np.abs(x), np.abs(y))
        clamp = np.maximum(edge / 8.98, 1)
        near = ground(x / clamp, y / clamp)
        theta = np.arctan2(y, x)
        c, s, square = direction(theta)
        inner, outer = 8.7 * square, outline(theta)
        k = np.clip((np.hypot(x, y) - inner) / (outer - inner), 0, 1)
        lip = -0.42 * smooth(0.86, 1.0, k) ** 2
        return stream(x, y, mix(near, rim_height(x, y), smooth(9.0, 9.7, edge)) + lip)

    def cliff(theta, d):
        column = int(theta / (2 * np.pi) * AROUND) % AROUND
        row = 45 + int(np.searchsorted(depth[45:, column], d))
        return p[min(row, rows - 1), column]

    def soaked(theta):
        return abs((theta - np.arctan2(-2.0, 12.3) + np.pi) % (2 * np.pi) - np.pi) < 0.085

    pieces = [slab]
    boulders = []
    bones_at = (4.6, 9.75)
    spots = [(-10.6, 6.6, 0.85), (-9.9, 7.6, 0.5), (10.3, 7.6, 0.95), (10.9, 6.2, 0.6), (9.7, 9.0, 0.55), (10.9, 1.2, 0.5), (10.4, 3.1, 0.7), (10.2, -1.1, 0.42), (11.2, -3.1, 0.5), (-10.9, -4.6, 0.75), (-10.2, -8.8, 0.9), (-9.3, -9.6, 0.5), (3.4, 10.3, 0.5), (-4.8, 10.4, 0.45), (5.6, -10.2, 0.36), (-3.0, -10.3, 0.33)]
    for i, (x, y, size) in enumerate(spots):
        size *= rng.uniform(0.9, 1.15)
        center = np.array([x, y, float(surface(x, y)) + size * 0.12])
        pieces.append(boulder(rng, center, size, np.array([1.0, rng.uniform(0.7, 1.0), rng.uniform(0.6, 0.85)]), i))
        boulders.append((x, y, size))
    for i in range(34):
        theta = rng.uniform(0, 2 * np.pi)
        size = rng.uniform(0.14, 0.42)
        spot = cliff(theta, rng.uniform(0.5, 1.9))
        pieces.append(settled(boulder(rng, spot, size, np.array([1.0, rng.uniform(0.75, 1.0), rng.uniform(0.65, 0.95)]), 20 + i), spot, size, theta))
    for i in range(120):
        theta = rng.uniform(0, 2 * np.pi)
        spot = cliff(theta, rng.uniform(0.25, 1.5))
        size = rng.uniform(0.05, 0.15)
        pieces.append(settled(boulder(rng, spot, size, np.array([1.0, rng.uniform(0.6, 1.0), rng.uniform(0.5, 0.9)]), 60 + i, 14, 22), spot, size, theta))
    fall_at = np.arctan2(-2.0, 12.3) % (2 * np.pi)
    for i, (turned, d, out_by, size, squash) in enumerate(((0.012, 1.1, 0.34, 0.78, (0.95, 1.1, 0.55)), (-0.03, 2.35, 0.62, 1.15, (1.0, 1.0, 0.5)), (0.05, 3.5, 0.6, 0.95, (1.0, 0.9, 0.6)))):
        heading = np.array([np.cos(fall_at + turned), np.sin(fall_at + turned), 0.0])
        spot = cliff(fall_at + turned, d) + heading * out_by
        pieces.append(boulder(rng, spot, size, np.array(squash), 70 + i))
    trees = [BVHTree.FromPolygons(piece[0].tolist(), piece[1].tolist()) for piece in (pieces[0], *pieces[-3:])]
    flat = [p.reshape(-1, 3)]
    facing_up = [normal.reshape(-1, 3)[:, 2] * np.sign(np.median(normal[10, :, 2]))]
    sunk = [depth.ravel()]
    crust = len(pieces)
    underside = BVHTree.FromPolygons(slab[0].tolist(), slab[1].tolist())

    def roof(x, y):
        spot, _, _, _ = underside.ray_cast((x, y, -25.0), (0.0, 0.0, 1.0))
        return -99.0 if spot is None else spot[2]

    for i, (sx, sy, top, length, radius) in enumerate(SPIRES):
        points, facing, deep, piece = spire(sx, sy, top, length, radius, i + 1, roof)
        pieces.append(piece)
        flat.append(points.reshape(-1, 3))
        facing_up.append(facing.reshape(-1, 3)[:, 2])
        sunk.append(np.where(deep.ravel() > 4.4, np.minimum(deep.ravel(), 6.4), 0))
    flat, facing_up, sunk = np.concatenate(flat), np.concatenate(facing_up), np.concatenate(sunk)
    roofs = np.flatnonzero((facing_up < -0.45) & (sunk > 1.5) & (sunk < 6.5))
    shelves = np.flatnonzero((facing_up > 0.35) & (sunk > 1.1) & (sunk < 5.5))
    print("roofs", len(roofs), "shelves", len(shelves))
    drips = []
    for _ in range(46):
        heart = flat[rng.choice(roofs)]
        close = roofs[np.linalg.norm(flat[roofs] - heart, axis=1) < rng.uniform(0.25, 0.7)]
        for spot in rng.choice(close, min(len(close), rng.integers(4, 11)), replace=False):
            length = rng.uniform(0.12, 0.5) if rng.random() < 0.75 else rng.uniform(0.6, 1.5)
            pieces.append(stalactite(rng, flat[spot], length, 0.035 + 0.11 * length * rng.uniform(0.7, 1.2)))
            if length > 0.35:
                drips.append(flat[spot] - UP * length)
    for name, group, keep in (("island", pieces[:crust], 0.42), ("underside", pieces[crust:], 0.42)):
        offset = 0
        faces = []
        for vertices, face, *_ in group:
            faces.append(outward(vertices, face) + offset)
            offset += len(vertices)
        link(build_mesh(name, np.concatenate([v[0] for v in group]), np.concatenate(faces), np.concatenate([v[3] for v in group]), np.concatenate([v[2] for v in group])), keep)

    timber = Shape()
    trunk, log_path, log_radius = log(rng, surface)
    timber_parts = [trunk]
    fig, fins = stump(rng, 1.55, 0.62, 7, 0.32)
    fig_at = np.array([10.35, -8.75, float(surface(10.35, -8.75)) - 0.05])
    timber_parts.append(moved(fig, fig_at))
    snag, snag_fins = stump(rng, 2.5, 0.40, 5, 0.22)
    snag_at = np.array([-9.95, 8.95, float(surface(-9.95, 8.95)) - 0.1])
    timber_parts.append(moved(snag, snag_at))
    for center, spread, lengths in ((fig_at, fins, (1.6, 3.4)), (snag_at, snag_fins, (1.2, 2.6))):
        for phase in spread:
            reach = rng.uniform(*lengths)
            heading = np.array([np.cos(phase), np.sin(phase), 0.0])
            points = [center + heading * 0.12 + UP * 0.62, center + heading * 0.42 + UP * 0.36]
            for k in np.linspace(0, 1, 7):
                bend = phase + 0.35 * np.sin(k * 4 + phase) * k
                x = center[0] + np.cos(bend) * (0.75 + reach * k)
                y = center[1] + np.sin(bend) * (0.75 + reach * k)
                edge = max(abs(x), abs(y))
                if edge < 8.75:
                    x, y = (np.array([x, y]) * 8.75 / edge).tolist() if edge > 0 else (x, y)
                theta = np.arctan2(y, x) % (2 * np.pi)
                limit = float(outline(np.array(theta)))
                if np.hypot(x, y) > limit * 0.985:
                    points.append(cliff(theta, 0.35 + 2.2 * (k - 0.4)) + np.array([np.cos(theta), np.sin(theta), 0]) * 0.1)
                else:
                    points.append([x, y, float(surface(x, y)) + 0.10 * (1 - k)])
            plants.root(timber, rng, points, rng.uniform(0.13, 0.2), 0.12, 44, 11)
    perches = []
    for angle, height, reach in ((0.4, 1.75, 1.2), (2.4, 2.0, 0.9), (4.0, 1.5, 0.7)):
        out = np.array([np.cos(angle), np.sin(angle), 0.0])
        start = snag_at + UP * height + out * 0.18
        path, radii = plants.root(timber, rng, [start, start + out * reach * 0.5 + UP * 0.3, start + out * reach + UP * 0.45], 0.10, 0.2, 18, 8)
        perches.append((path[14] + UP * radii[14] * 0.9, out, 0))
        for j, turn_by in ((8, 0.7), (12, -0.8)):
            fork = np.array([np.cos(angle + turn_by), np.sin(angle + turn_by), 0.6])
            plants.root(timber, rng, [path[j], path[j] + fork * reach * 0.25, path[j] + fork * reach * 0.42 + UP * 0.1], radii[j] * 0.7, 0.15, 10, 6)

    hanging = Shape()
    for i in range(74):
        theta = (i + rng.uniform(0, 0.9)) / 74 * 2 * np.pi
        if soaked(theta):
            continue
        big = i % 5 == 0
        radius = rng.uniform(0.12, 0.33) if big else rng.uniform(0.025, 0.075)
        limit = float(outline(np.array(theta)))
        out = np.array([np.cos(theta), np.sin(theta), 0.0])
        points = []
        start = limit - rng.uniform(0.6, 1.7)
        begin = out * start
        if max(abs(begin[0]), abs(begin[1])) < 9.2:
            begin = begin * 9.2 / max(abs(begin[0]), abs(begin[1]))
        begin[2] = float(surface(begin[0], begin[1])) - radius * 0.3
        points.append(begin - out * 0.35 - UP * (radius * 2 + 0.12))
        points.append(begin)
        middle = out * mix(np.hypot(*begin[:2]), limit, 0.65)
        middle[2] = float(surface(middle[0], middle[1])) + radius * 0.35
        points.append(middle)
        wander = theta
        reach = rng.uniform(2.2, 5.8) if big else rng.uniform(0.6, 2.8)
        for d in np.linspace(0.12, reach, 5):
            wander += rng.normal(0, 0.022)
            points.append(cliff(wander % (2 * np.pi), d) + out * radius * 0.75)
        last = points[-1]
        fall = rng.uniform(0.5, 2.6) if big else rng.uniform(0.3, 1.9)
        side = np.array([-out[1], out[0], 0]) * rng.normal(0, 0.22)
        points.append(last + out * 0.12 + side * 0.5 - UP * fall * 0.5)
        points.append(last + out * rng.uniform(-0.1, 0.3) + side - UP * fall)
        plants.root(hanging, rng, points, radius, 0.06, 40 if big else 26, 9 if big else 6, sway=0.5)

    for _ in range(38):
        theta = rng.uniform(0, 2 * np.pi)
        start = cliff(theta, rng.uniform(2.6, 5.6))
        fall = rng.uniform(0.7, 2.8)
        side = rng.normal(0, 0.16, 2)
        inward = -0.35 * np.array([np.cos(theta), np.sin(theta), 0.0])
        points = [start + UP * 0.3 + inward, start - UP * fall * 0.3 + np.array([side[0], side[1], 0]), start - UP * fall + np.array([-side[1], side[0], 0])]
        plants.root(hanging, rng, points, rng.uniform(0.025, 0.085), 0.05, 22, 6, sway=0.6)

    creepers = Shape()
    for _ in range(46):
        horizontal = rng.random() < 0.5
        line = rng.integers(0, 9) * 2 - 8
        start = rng.uniform(-8, 6)
        length = rng.uniform(1.2, 4.2)
        t = np.linspace(0, 1, 9)
        along = np.clip(start + length * t, -8.3, 8.3)
        across = line + np.cumsum(rng.normal(0, 0.045, 9))
        across = np.clip(across, line - 0.10, line + 0.10)
        x, y = (along, across) if horizontal else (across, along)
        z = np.maximum(ground(x, y), -0.12) + rng.uniform(0.005, 0.03)
        plants.root(creepers, rng, np.stack([x, y, z], 1), rng.uniform(0.014, 0.036), 0.25, 26, 6)

    sheet, brook, splashes = cascade(trees, surface)
    link(sheet)
    link(brook)
    print("splashes", len(splashes))

    def merged(name, parts):
        whole = Shape()
        for part in parts:
            for v, uv, color, f in zip(part.vertices, part.uvs, part.colors, part.faces):
                low = f.min()
                whole.add(v, uv, color, f - low)
        return whole.mesh(name)

    link(merged("timber", [*timber_parts, timber]))
    link(hanging.mesh("hanging"))
    link(creepers.mesh("creepers"))

    kinds = {
        "fern": lambda: plants.fern(rng, 8, 0.62, pinnae=12),
        "fernlet": lambda: plants.fern(rng, 6, 0.34, pinnae=9),
        "broad": lambda: plants.broadleaf(rng, "glossy", "drip", 7, 0.40, 0.22, 0.2),
        "calathea": lambda: plants.broadleaf(rng, "calathea", "ovate", 8, 0.32, 0.16, 0.16),
        "taro": lambda: plants.broadleaf(rng, "taro", "heart", 5, 0.46, 0.40, 0.36, 1.2),
        "young": lambda: plants.broadleaf(rng, "young", "ovate", 6, 0.2, 0.1, 0.08),
        "orchid": lambda: plants.orchid(rng),
        "marigold": lambda: plants.marigold(rng),
        "grass": lambda: plants.grass(rng, 10, 0.27),
        "bracket": lambda: plants.bracket(rng),
        "mushroom": lambda: plants.mushrooms(rng),
        "bramble": lambda: plants.bramble(rng, rng.integers(2, 7), rng.uniform(0.5, 0.95)),
        "briar": lambda: plants.bramble(rng, rng.integers(2, 5), rng.uniform(0.18, 0.34)),
        "deadfern": lambda: plants.fern(rng, rng.integers(3, 9), rng.uniform(0.32, 0.6), "dead", rng.uniform(1.1, 2.2), rng.integers(7, 12)),
        "shrub": lambda: plants.shrub(rng, rng.uniform(0.4, 0.7)),
        "seedhead": lambda: plants.seedheads(rng, rng.uniform(0.3, 0.55)),
        "deadgrass": lambda: plants.grass(rng, rng.integers(5, 15), rng.uniform(0.16, 0.36)),
        "deadleaf": lambda: plants.fallen_leaf(rng, "dead", 0.17),
        "duskleaf": lambda: plants.fallen_leaf(rng, "decayed", 0.17),
        "twig": lambda: plants.twig(rng, rng.uniform(0.25, 0.55)),
        "vine": lambda: plants.vine(rng, rng.uniform(1.2, 2.1), "ivy", rng.integers(12, 24), rng.uniform(0.1, 0.15)),
        "barevine": lambda: plants.vine(rng, rng.uniform(1.0, 2.0), bare=True),
        "rootlets": lambda: plants.rootlets(rng),
        "lantern": lambda: plants.lanterns(rng, 0.95, 7, 0.115),
        "gloombell": lambda: plants.lanterns(rng, 0.75, 6, 0.09),
        "pearls": lambda: plants.pearls(rng, rng.integers(3, 8)),
        "tendril": lambda: plants.tendrils(rng, rng.integers(4, 8)),
        "glowcap": lambda: plants.mushrooms(rng, 9, 0.16, 1.0),
        "sprig": lambda: plants.sprig(rng),
        "daisy": lambda: plants.daisy(rng),
    }
    for name, make in kinds.items():
        for variant in range(VARIANTS.get(name, 2)):
            link(make().mesh(f"{name}_{variant}"))

    placed = {}

    def put(name, x, y, z, spin, scale, side=0.0, tilt=(0.0, 0.0)):
        key = f"{name}_{rng.integers(VARIANTS.get(name, 2))}"
        placed.setdefault(key, []).append([round(float(v), 4) for v in (x, z, -y, spin, scale, side, *tilt)])

    def rim_spots(count, gap, margin=0.5):
        spots = []
        tries = 0
        while len(spots) < count and tries < count * 60:
            tries += 1
            theta = rng.uniform(0, 2 * np.pi)
            limit = float(outline(np.array(theta))) - margin
            low = 8.95 / max(abs(np.cos(theta)), abs(np.sin(theta)))
            if limit <= low:
                continue
            r = rng.uniform(low, limit)
            x, y = r * np.cos(theta), r * np.sin(theta)
            if any((x - a) ** 2 + (y - b) ** 2 < gap**2 for a, b in spots):
                continue
            if x > 8 and abs(y + 2) < 0.55:
                continue
            if any(np.hypot(x - a, y - b) < c * 0.8 for a, b, c in boulders):
                continue
            if x < -9.6 and -3 < y < 4.7 and abs(x + 10.45) < 0.6:
                continue
            if np.hypot(x - fig_at[0], y - fig_at[1]) < 0.8 or np.hypot(x - snag_at[0], y - snag_at[1]) < 0.6:
                continue
            if abs(x - bones_at[0]) < 1.5 and abs(y - bones_at[1]) < 0.6:
                continue
            spots.append((x, y))
        return spots

    for x, y in rim_spots(400, 0.40):
        outcast = rng.random() < smooth(-3.0, 3.5, y)
        flank = max(abs(x) - 9.0, 0) > 0.35
        corner = abs(x) > 9.2 and abs(y) > 8.6
        tall = 1.75 if corner else 1.45 if flank else 0.95
        if outcast:
            name = rng.choice(["bramble", "shrub", "seedhead", "deadfern", "deadgrass", "briar", "mushroom", "twig", "fernlet"], p=[0.19, 0.17, 0.15, 0.13, 0.13, 0.07, 0.05, 0.07, 0.04])
            tall *= 1.55 if name == "bramble" else 1.0
        else:
            name = rng.choice(["fern", "broad", "calathea", "taro", "orchid", "marigold", "grass", "young", "fernlet"], p=[0.24, 0.13, 0.13, 0.08, 0.09, 0.12, 0.07, 0.05, 0.09])
        put(name, x, y, float(surface(x, y)) - 0.02, rng.uniform(0, 6.28), tall * rng.uniform(0.6, 1.3), 1.0 if outcast else -1.0, (rng.normal(0, 0.1), rng.normal(0, 0.1)))
    for x, y in rim_spots(420, 0.12, 0.3):
        outcast = rng.random() < smooth(-4.0, 3.0, y)
        name = rng.choice(["deadleaf", "duskleaf", "deadgrass"], p=[0.45, 0.4, 0.15]) if outcast else rng.choice(["daisy", "grass", "deadleaf", "young"], p=[0.45, 0.25, 0.2, 0.1])
        put(name, x, y, float(surface(x, y)) + 0.012, rng.uniform(0, 6.28), rng.uniform(0.6, 1.1), 0.0, (rng.normal(0, 0.15), rng.normal(0, 0.15)))
    for i in range(120):
        theta = (i + rng.random()) / 120 * 2 * np.pi
        if soaked(theta):
            continue
        limit = float(outline(np.array(theta))) - 0.05
        x, y = limit * np.cos(theta), limit * np.sin(theta)
        outcast = rng.random() < smooth(-3.0, 3.0, y)
        spot = cliff(theta, 0.05)
        put("barevine" if outcast else "vine", spot[0] + 0.02 * np.cos(theta), spot[1] + 0.02 * np.sin(theta), spot[2] + 0.02, theta, rng.uniform(0.6, 1.5), 0.0)
    for i in range(230):
        theta = rng.uniform(0, 2 * np.pi)
        spot = cliff(theta, rng.uniform(0.15, 1.3) if i < 170 else rng.uniform(1.3, 4.5))
        if soaked(theta):
            continue
        put("rootlets", spot[0] - 0.06 * np.cos(theta), spot[1] - 0.06 * np.sin(theta), spot[2], theta + np.pi / 2, rng.uniform(0.6, 1.7))
    for i in range(170):
        theta = (i + rng.random()) / 170 * 2 * np.pi
        if soaked(theta):
            continue
        spot = cliff(theta, rng.uniform(0.02, 0.5))
        dark = rng.random() < smooth(-3.0, 3.0, spot[1])
        name = rng.choice(["deadgrass", "seedhead", "briar", "deadfern"], p=[0.4, 0.2, 0.2, 0.2]) if dark else rng.choice(["grass", "fernlet", "young", "fern"], p=[0.35, 0.3, 0.2, 0.15])
        put(name, *spot, np.arctan2(np.cos(theta), -np.sin(theta)), rng.uniform(0.5, 1.0), 0.0, (rng.uniform(0.5, 1.2), rng.normal(0, 0.25)))
    lights = []
    ledge_points, roof_points = flat[shelves], flat[roofs]
    outer = roof_points[(np.hypot(roof_points[:, 0], roof_points[:, 1]) > 5.5) | (roof_points[:, 2] < -5.5)]
    for _ in range(26):
        while True:
            heart = outer[rng.integers(len(outer))]
            if all(np.linalg.norm(heart - other_light) > 1.9 for other_light in lights) or rng.random() < 0.02:
                break
        lights.append(heart)
        bell = "lantern" if heart[1] < rng.uniform(-2.5, 2.5) else "gloombell"
        near = roof_points[np.linalg.norm(roof_points - heart, axis=1) < 0.75]
        for spot in near[rng.integers(len(near), size=rng.integers(2, 5))]:
            put(bell, *(spot + UP * 0.03), rng.uniform(0, 6.28), rng.uniform(0.7, 1.5))
        for spot in near[rng.integers(len(near), size=rng.integers(1, 4))]:
            put("pearls", *(spot + UP * 0.03), rng.uniform(0, 6.28), rng.uniform(0.6, 1.4))
        for spot in near[rng.integers(len(near), size=rng.integers(0, 4))]:
            put("tendril", *(spot + UP * 0.03), rng.uniform(0, 6.28), rng.uniform(0.6, 1.3))
        near = ledge_points[np.linalg.norm(ledge_points - heart, axis=1) < 1.5]
        for spot in near[rng.integers(len(near), size=min(5, len(near)))] if len(near) else []:
            put("glowcap", *(spot - UP * 0.015), rng.uniform(0, 6.28), rng.uniform(0.7, 1.5))
    for i in range(40):
        theta = (i + rng.random()) / 40 * 2 * np.pi
        if soaked(theta):
            continue
        spot = cliff(theta, rng.uniform(0.3, 1.2))
        kind = "tendril" if rng.random() < 0.3 else "lantern" if spot[1] < rng.uniform(-3, 3) else "gloombell"
        put(kind, *spot, rng.uniform(0, 6.28), rng.uniform(0.7, 1.35))
    for spot in rng.choice(shelves, 190, replace=False):
        name = rng.choice(["fernlet", "young", "vine", "grass"], p=[0.4, 0.2, 0.28, 0.12]) if flat[spot][1] < rng.uniform(-3, 4) else rng.choice(["deadfern", "barevine", "deadgrass", "fernlet"], p=[0.3, 0.35, 0.2, 0.15])
        put(name, *(flat[spot] - UP * 0.02), rng.uniform(0, 6.28), rng.uniform(0.6, 1.25))
    for at, angle in ((6, 0.2), (13, 2.9), (19, 0.35), (28, 0.1), (36, 2.8)):
        spin = 0.0 if np.cos(angle) > 0 else np.pi
        out = np.array([np.cos(angle), 0, np.sin(angle)])
        spot = log_path[at] + out * log_radius[at] * 0.96
        put("bracket", *spot, spin - np.pi / 2, rng.uniform(0.9, 1.6))
    for at in (3, 9, 16, 22, 30, 38):
        spot = log_path[at] + UP * log_radius[at] * 0.93
        put(rng.choice(["fernlet", "mushroom", "orchid"]), *spot, rng.uniform(0, 6.28), rng.uniform(0.7, 1.0), 0.0)
    for angle in (2.2, 3.4, 4.4):
        spot = fig_at + np.array([np.cos(angle) * 0.5, np.sin(angle) * 0.5, 0.75])
        put("orchid", *spot, angle, 1.05, -1.0)
    for column in range(8):
        for row in range(8):
            cx, cy = (column - 3.5) * 2, (3.5 - row) * 2
            if (column + row) % 2 == 0:
                continue
            for _ in range(720):
                x, y = cx + rng.uniform(-0.93, 0.93), cy + rng.uniform(-0.93, 0.93)
                z = float(ground(x, y))
                if z > 0.012:
                    put("sprig", x, y, z - 0.006, rng.uniform(0, 6.28), rng.uniform(0.6, 1.25))
            for name, side, count in (("daisy", -1, 4), ("young", -1, 1), ("briar", 1, 3), ("duskleaf", 1, 5), ("deadgrass", 1, 2), ("grass", -1, 2)):
                for _ in range(count):
                    while True:
                        x, y = cx + rng.uniform(-0.88, 0.88), cy + rng.uniform(-0.88, 0.88)
                        if max(abs(x - cx), abs(y - cy)) > 0.52 and float(ground(x, y)) > 0.0:
                            break
                    small = {"young": 0.5, "briar": 0.62, "grass": 0.42, "deadgrass": 0.42}.get(name, 0.85)
                    put(name, x, y, float(ground(x, y)) + (0.01 if name == "duskleaf" else -0.004), rng.uniform(0, 6.28), small * rng.uniform(0.7, 1.15), side * 2.0)
    for name, spots in placed.items():
        print("placed", name, len(spots))
    trail = []
    for at in range(43, 1, -3):
        trail.append(log_path[at] + UP * (log_radius[at] * 1.03) + np.array([0.12, 0, -0.015]))
    down = log_path[1]
    for k in np.linspace(0, 1, 5)[1:]:
        x, y = down[0] + 0.2 + 0.5 * k, down[1] - 0.15 - 0.55 * k
        height = down[2] + log_radius[1] * (1 - k * 2.2)
        trail.append(np.array([x, y, max(float(surface(x, y)) + 0.03, height)]))
    x, y = trail[-1][:2]
    for k in range(1, 9):
        px, py = x + 0.12 * k + 0.12 * np.sin(k * 1.3), y - 0.62 * k
        trail.append(np.array([px, py, float(surface(px, py)) + 0.03]))
    solid = [BVHTree.FromPolygons(np.concatenate(part.vertices).tolist(), np.concatenate(part.faces).tolist()) for part in timber_parts]
    solid += [BVHTree.FromPolygons(piece[0].tolist(), piece[1].tolist()) for piece in pieces[:crust]]
    for x, y in PERCHES:
        tops = [spot for spot in (tree.ray_cast((x, y, 9.0), (0.0, 0.0, -1.0))[0] for tree in solid) if spot is not None]
        perches.append((max(tops, key=lambda spot: spot[2]), unit([x, y, 0.0]), 1))
    placed["perch_spots"] = [[round(float(v), 4) for v in (at[0], at[2], -at[1], away[0], -away[1], level)] for at, away, level in perches]
    placed["ant_trail"] = [[round(float(v), 4) for v in (p[0], p[2], -p[1])] for p in trail]
    frog_spots = [log_path[27] + UP * log_radius[27] * 1.0 + np.array([0.1, 0, 0]), log_path[21] + UP * log_radius[21] * 1.0 + np.array([0.12, 0, 0]), np.array([-9.35, 0.3, float(surface(-9.35, 0.3)) + 0.03])]
    placed["bone_spots"] = [[bones_at[0], round(float(surface(*bones_at)), 4), -bones_at[1]]]
    chosen = [splashes[int(i)] for i in np.linspace(0, len(splashes) - 1, 40)]
    placed["splash_spots"] = [[round(float(v), 4) for v in (p[0], p[2], -p[1])] for p in chosen]
    placed["drip_spots"] = [[round(float(v), 4) for v in (p[0], p[2], -p[1])] for p in (drips[int(i)] for i in np.linspace(0, len(drips) - 1, 40))]
    placed["glow_spots"] = [[round(float(v), 4) for v in (p[0], p[2] - 0.45, -p[1])] for p in lights]
    placed["frog_spots"] = [[round(float(v), 4) for v in (p[0], p[2], -p[1])] for p in frog_spots]
    os.makedirs(target, exist_ok=True)
    with open(f"{target}/placements.json", "w") as handle:
        json.dump(placed, handle, separators=(",", ":"))
    bpy.ops.export_scene.gltf(
        filepath=f"{target}/board_raw.glb", export_format="GLB", export_materials="NONE", export_normals=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_yup=True, export_animations=False,
    )


if __name__ == "__main__":
    main()
