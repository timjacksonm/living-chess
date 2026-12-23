import os
import sys

import bpy
import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from leaves import COLUMNS, cell_uv

UP = np.array([0.0, 0.0, 1.0])


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-12)


def turn(axis, angle):
    x, y, z = unit(axis)
    c, s = np.cos(angle), np.sin(angle)
    k = 1 - c
    return np.array(
        [
            [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
            [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
            [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
        ]
    )


def basis(direction, facing=UP):
    d = unit(direction)
    side = np.cross(d, facing)
    if np.linalg.norm(side) < 1e-5:
        side = np.cross(d, [0.0, 1.0, 0.0])
    side = unit(side)
    return np.stack([side, d, np.cross(side, d)], 1)


OUTLINES = {
    "ovate": lambda t: np.sin(np.pi * np.clip(t, 0, 1) ** 0.72) ** 0.85 * (1 - 0.25 * t),
    "lance": lambda t: np.sin(np.pi * np.clip(t, 0, 1) ** 0.85) ** 0.9,
    "drip": lambda t: np.where(
        t < 0.82, np.sin(np.pi * (np.clip(t, 0, 1) / 0.9) ** 0.75), 0.36 * np.clip(1 - (t - 0.82) / 0.18, 0, 1) ** 1.3
    )
    + 0.0,
    "heart": lambda t: np.sin(np.pi * np.clip(t * 0.93 + 0.07, 0, 1) ** 0.55) ** 0.8,
    "blade": lambda t: (1 - t**2.2) * (0.55 + 0.45 * np.minimum(1, t * 5)),
    "round": lambda t: np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, 1)),
    "spoon": lambda t: 0.25 + 0.75 * np.sin(np.pi * np.clip(t, 0, 1) ** 1.6) ** 0.7 * (t < 1),
    "pinna": lambda t: (1 - t) ** 0.55 * (0.8 + 0.2 * np.minimum(1, t * 8)),
}


class Shape:
    def __init__(self):
        self.vertices = []
        self.uvs = []
        self.colors = []
        self.faces = []
        self.count = 0

    def add(self, vertices, uvs, colors, faces):
        self.vertices.append(np.asarray(vertices, np.float32))
        self.uvs.append(np.asarray(uvs, np.float32))
        self.colors.append(np.asarray(colors, np.float32))
        self.faces.append(np.asarray(faces, np.int32) + self.count)
        self.count += len(vertices)

    def leaf(
        self,
        base,
        direction,
        length,
        width,
        cell,
        outline="ovate",
        facing=UP,
        droop=0.6,
        fold=0.25,
        curl=0.0,
        wave=0.0,
        rows=8,
        columns=4,
        sway=(0.0, 1.0),
        tint=0.5,
        shade=(0.55, 1.0),
        phase=0.0,
        lobes=None,
    ):
        frame = basis(direction, facing)
        t = np.linspace(0, 1, rows + 1)
        s = np.linspace(-1, 1, columns + 1)
        half = np.maximum(OUTLINES[outline](t), 0.0) * width / 2
        half[-1] = min(half[-1], width * 0.02)
        angle = droop * t
        step = length / rows
        forward = np.concatenate([[0], np.cumsum(np.cos((angle[1:] + angle[:-1]) / 2) * step)])
        fall = np.concatenate([[0], np.cumsum(-np.sin((angle[1:] + angle[:-1]) / 2) * step)])
        S, T = np.meshgrid(s, t)
        H = half[:, None] * S
        if lobes:
            count, depth = lobes
            H = H * (1 - depth * (0.5 + 0.5 * np.cos(T * count * 2 * np.pi)) * np.abs(S))
        lift = np.abs(H) * fold + curl * (S**2) * half[:, None]
        lift = lift + wave * np.sin(T * 14 + phase + S * 1.5) * np.abs(S) * half[:, None]
        nx, nz = np.sin(angle)[:, None], np.cos(angle)[:, None]
        local = np.stack(
            [H, forward[:, None] + lift * nx, fall[:, None] + lift * nz], -1
        ).reshape(-1, 3)
        world = local @ frame.T + np.asarray(base)
        column, row = cell_uv(cell)
        inset = 0.02
        us = (column + np.clip((S + 1) / 2, inset, 1 - inset)) / COLUMNS
        vs = (row + 1 - np.clip(T, inset, 1 - inset)) / COLUMNS
        uv = np.stack([us, 1 - vs], -1).reshape(-1, 2)
        weight = sway[0] + (sway[1] - sway[0]) * T**1.5
        dark = shade[0] + (shade[1] - shade[0]) * np.clip(T * 1.6, 0, 1)
        colors = np.stack(
            [weight, np.full_like(T, tint), dark, np.full_like(T, phase % 1.0)], -1
        ).reshape(-1, 4)
        w = columns + 1
        a = (np.arange(rows)[:, None] * w + np.arange(columns)[None, :]).ravel()
        self.add(world, uv, colors, np.stack([a, a + 1, a + w + 1, a + w], 1))
        return world.reshape(rows + 1, columns + 1, 3)[-1, columns // 2]

    def tube(
        self,
        path,
        radii,
        cell="bark",
        sides=6,
        sway=(0.0, 0.0),
        tint=0.5,
        shade=(1.0, 1.0),
        phase=0.0,
        flute=None,
        repeat=None,
        metric=None,
        cut=1.0,
    ):
        path = np.asarray(path, float)
        radii = np.broadcast_to(np.asarray(radii, float), (len(path),))
        tangent = np.gradient(path, axis=0)
        tangent /= np.linalg.norm(tangent, axis=1, keepdims=True) + 1e-12
        normal = unit(np.cross(tangent[0], [0.31, 0.77, 0.56]))
        rings = []
        around = np.linspace(0, 2 * np.pi, sides + 1)
        travelled = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        for i, point in enumerate(path):
            normal = unit(normal - tangent[i] * np.dot(normal, tangent[i]))
            binormal = np.cross(tangent[i], normal)
            r = radii[i] * (flute(around, travelled[i]) if flute else 1.0)
            rings.append(
                point + np.outer(np.cos(around) * r, normal) + np.outer(np.sin(around) * r, binormal)
            )
        vertices = np.concatenate(rings)
        t = np.linspace(0, 1, len(path))
        column, row = cell_uv(cell)
        across = np.linspace(0.02, 0.98, sides + 1)
        if repeat:
            along = np.abs(((travelled / repeat) % 2.0) - 1) * cut
        else:
            along = t
        U, V = np.meshgrid(across, np.clip(along, 0.02, 0.98))
        uv = np.stack([(column + U) / COLUMNS, 1 - (row + 1 - V) / COLUMNS], -1).reshape(-1, 2)
        if metric:
            wraps = max(1, round(2 * np.pi * float(radii.max()) / metric))
            U, V = np.meshgrid(np.linspace(0, wraps, sides + 1), travelled / metric)
            uv = np.stack([U, V], -1).reshape(-1, 2)
        weight = np.repeat(sway[0] + (sway[1] - sway[0]) * t**1.5, sides + 1)
        dark = np.repeat(shade[0] + (shade[1] - shade[0]) * t, sides + 1)
        colors = np.stack(
            [weight, np.full_like(weight, tint), dark, np.full_like(weight, phase % 1.0)], 1
        )
        w = sides + 1
        a = (np.arange(len(path) - 1)[:, None] * w + np.arange(sides)[None, :]).ravel()
        self.add(vertices, uv, colors, np.stack([a, a + 1, a + w + 1, a + w], 1))

    def arrays(self):
        return (
            np.concatenate(self.vertices),
            np.concatenate(self.faces),
            np.concatenate(self.uvs),
            np.concatenate(self.colors),
        )

    def mesh(self, name):
        return build_mesh(name, *self.arrays())


def build_mesh(name, vertices, faces, uvs=None, colors=None):
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(vertices))
    mesh.vertices.foreach_set("co", np.asarray(vertices, np.float32).ravel())
    corners = faces.shape[1]
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", np.asarray(faces, np.int32).ravel())
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, corners, dtype=np.int32))
    mesh.update(calc_edges=True)
    mesh.shade_smooth()
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        layer.uv.foreach_set("vector", np.asarray(uvs, np.float32)[faces.ravel()].ravel())
    if colors is not None:
        attribute = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        attribute.data.foreach_set("color", np.clip(colors, 0, 4).astype(np.float32).ravel())
        mesh.color_attributes.active_color = attribute
    return mesh


def grid_faces(rows, columns):
    a = (np.arange(rows - 1)[:, None] * columns + np.arange(columns - 1)[None, :]).ravel()
    return np.stack([a, a + 1, a + columns + 1, a + columns], 1).astype(np.int32)


def curve(points, count):
    points = np.asarray(points, float)
    padded = np.concatenate([[2 * points[0] - points[1]], points, [2 * points[-1] - points[-2]]])
    spans = len(points) - 1
    out = []
    for k in np.linspace(0, spans, count):
        i = min(int(k), spans - 1)
        f = k - i
        p0, p1, p2, p3 = padded[i : i + 4]
        out.append(
            0.5
            * (
                2 * p1
                + (p2 - p0) * f
                + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f**2
                + (3 * p1 - p0 - 3 * p2 + p3) * f**3
            )
        )
    return np.array(out)
