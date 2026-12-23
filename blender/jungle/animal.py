import json
import os
import struct
import sys

import bpy
import numpy as np
from mathutils import kdtree

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from fields import smooth
from shapes import build_mesh


def rows(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def noise(p, scale, seed=0, octaves=3):
    total, gain, norm = 0.0, 1.0, 0.0
    for octave in range(octaves):
        q = p * scale * 2.03**octave + 17.13 * (seed + octave * 3 + 1)
        cell = np.floor(q)
        f = (q - cell).astype(np.float32)
        f = f * f * (3 - 2 * f)
        cell = cell.astype(np.int64)
        value = 0.0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    h = ((cell[..., 0] + dx) * 73856093) ^ ((cell[..., 1] + dy) * 19349663) ^ ((cell[..., 2] + dz) * 83492791)
                    h = (h ^ (h >> 13)) * 1274126177
                    corner = ((h ^ (h >> 16)) & 0xFFFF).astype(np.float32) / 65535
                    weight = 1.0
                    for i, d in enumerate((dx, dy, dz)):
                        weight = weight * (f[..., i] if d else 1 - f[..., i])
                    value = value + corner * weight
        total = total + value * gain
        norm += gain
        gain *= 0.5
    return (total / norm * 2 - 1).astype(np.float32)


def cells(p, scale, seed):
    q = np.asarray(p, np.float64) * scale
    base = np.floor(q)
    first, second = np.full(len(q), 9.0), np.full(len(q), 9.0)
    for step in np.ndindex(3, 3, 3):
        corner = base + np.array(step) - 1
        spin = corner @ np.array([127.1, 311.7, 74.7]) + seed * 17.3
        jitter = np.stack([np.sin(spin + k * 2.4) * 43758.5453 % 1 for k in range(3)], 1)
        away = np.linalg.norm(corner + jitter - q, axis=1)
        second = np.where(away < first, first, np.minimum(second, away))
        first = np.minimum(first, away)
    return first, second - first


def to_segment(p, a, b):
    step = b - a
    t = np.clip((p - a) @ step / (step @ step), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * step, axis=1), t


class Surface:
    def __init__(self, flesh):
        self.flesh = flesh

    def distance(self, p):
        f = self.flesh
        q = np.stack([p[:, 0] - f.low[0], np.abs(p[:, 1]) - f.low[1], p[:, 2] - f.low[2]], 1) / f.voxel
        top = np.array(f.size) - 2
        base = np.clip(np.floor(q).astype(int), 0, top)
        t = np.clip(q - base, 0, 1)
        out = 0.0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = np.prod([t[:, i] if d else 1 - t[:, i] for i, d in enumerate((dx, dy, dz))], 0)
                    out = out + w * f.field[base[:, 0] + dx, base[:, 1] + dy, base[:, 2] + dz]
        return out

    def slope(self, p, reach=1.0):
        e = self.flesh.voxel * reach
        axes = np.eye(3) * e
        return rows(np.stack([self.distance(p + a) - self.distance(p - a) for a in axes], 1))


LAYOUTS = ((1.3, "CONFORMAL"), (1.0, "CONFORMAL"), (0.85, "CONFORMAL"), (0.85, "ANGLE_BASED"), (1.0, "MINIMUM_STRETCH"), (0.7, None))


def layout(item, limit, method):
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.mark_seam(clear=True)
    bpy.ops.uv.smart_project(angle_limit=limit, island_margin=0.002, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.seams_from_islands()
    if method:
        bpy.ops.uv.unwrap(method=method, margin=0.002)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0015)
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh = item.data
    points = np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.vertices.foreach_get("co", points)
    corners = np.empty(len(mesh.loops), np.int32)
    mesh.loops.foreach_get("vertex_index", corners)
    flat = np.empty(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers.active.uv.foreach_get("vector", flat)
    bpy.ops.object.mode_set(mode="EDIT")
    a, b, c = points.reshape(-1, 3)[corners.reshape(-1, 3)].transpose(1, 0, 2)
    real = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    a, b, c = flat.reshape(-1, 3, 2).transpose(1, 0, 2)
    drawn = np.abs((b - a)[:, 0] * (c - a)[:, 1] - (c - a)[:, 0] * (b - a)[:, 1])
    squashed = real[drawn < 0.12 * drawn.sum() / real.sum() * real].sum() / real.sum()
    return 0.0 if squashed > 0.002 else float(drawn.sum() / 2)


class Skin:
    def __init__(self, flesh, triangles):
        self.surface = Surface(flesh)
        vertices, quads = flesh.mesh()
        mesh = build_mesh("skin", vertices, quads)
        item = bpy.data.objects.new("skin", mesh)
        bpy.context.scene.collection.objects.link(item)
        bpy.context.view_layer.objects.active = item
        item.select_set(True)
        lighter = item.modifiers.new("lighter", "DECIMATE")
        lighter.ratio = triangles / (2 * len(quads))
        bpy.ops.object.modifier_apply(modifier="lighter")
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.quads_convert_to_tris()
        tried = []
        for limit, method in LAYOUTS:
            tried.append((layout(item, limit, method), limit, method))
            if tried[-1][0] > 0.42:
                break
        self.filled, *best = max(tried, key=lambda t: t[0])
        if best != list(tried[-1][1:]):
            layout(item, *best)
        bpy.ops.object.mode_set(mode="OBJECT")
        self.item = item
        mesh = item.data
        self.points = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", self.points)
        self.points = self.points.reshape(-1, 3).astype(np.float64)
        for _ in range(3):
            d = self.surface.distance(self.points)
            self.points -= self.surface.slope(self.points) * np.clip(d, -0.002, 0.002)[:, None]
        mesh.vertices.foreach_set("co", self.points.astype(np.float32).ravel())
        mesh.update()
        self.normals = self.surface.slope(self.points, 1.5)
        self.faces = np.empty(len(mesh.loops), np.int32)
        mesh.loops.foreach_get("vertex_index", self.faces)
        self.faces = self.faces.reshape(-1, 3)
        self.uvs = np.empty(len(mesh.loops) * 2, np.float32)
        mesh.uv_layers.active.uv.foreach_get("vector", self.uvs)
        self.uvs = self.uvs.reshape(-1, 3, 2)

    def rig(self, bones, trunk, core, limbs, softness=0.035, overlap=0.075):
        self.bones = bones
        self.order = [b[0] for b in bones]
        slot = {name: i for i, name in enumerate(self.order)}
        span = {b[0]: (np.array(b[2], float), np.array(b[3], float)) for b in bones}
        p = self.points
        weights = np.zeros((len(p), len(bones)), np.float32)
        line = np.array([span[trunk[0]][0]] + [span[name][0] for name in trunk[1:]] + [span[trunk[-1]][1]])
        lengths = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
        best, along = np.full(len(p), 9.0), np.zeros(len(p))
        for i in range(len(line) - 1):
            distance, t = to_segment(p, line[i], line[i + 1])
            along = np.where(distance < best, lengths[i] + t * (lengths[i + 1] - lengths[i]), along)
            best = np.minimum(best, distance)
        held = np.exp(-((np.maximum(core.distance(p), 0) / softness) ** 2))
        for i, name in enumerate(trunk):
            rise = smooth(-overlap, overlap, along - lengths[i]) if i else 1.0
            fall = smooth(overlap, -overlap, along - lengths[i + 1]) if i + 1 < len(trunk) else 1.0
            weights[:, slot[name]] = held * rise * fall
        for name, (radius, strength, side) in limbs.items():
            distance, _ = to_segment(p, *span[name])
            claim = strength * np.exp(-((np.maximum(distance - radius, 0) / softness) ** 2))
            if side:
                claim = claim * smooth(0.01, 1.33 * overlap, side * p[:, 1])
            weights[:, slot[name]] = claim
        self.weights = weights / np.maximum(weights.sum(1, keepdims=True), 1e-9)
        return self.weights

    def relax(self, times):
        edges = np.concatenate([self.faces[:, [0, 1]], self.faces[:, [1, 2]], self.faces[:, [2, 0]]])
        count = np.bincount(edges.ravel(), minlength=len(self.points))[:, None]
        for _ in range(times):
            total = np.zeros_like(self.weights)
            np.add.at(total, edges[:, 0], self.weights[edges[:, 1]])
            np.add.at(total, edges[:, 1], self.weights[edges[:, 0]])
            self.weights = 0.5 * self.weights + 0.5 * total / np.maximum(count, 1)

    def settle(self):
        w = self.weights
        fourth = np.partition(w, -4, axis=1)[:, -4][:, None]
        w = np.where(w >= fourth, w, 0)
        self.weights = w / np.maximum(w.sum(1, keepdims=True), 1e-9)

    def tree(self, keep=None):
        kept = np.arange(len(self.points)) if keep is None else np.flatnonzero(keep)
        tree = kdtree.KDTree(len(kept))
        for i in kept:
            tree.insert(self.points[i], i)
        tree.balance()
        return tree

    def scatter(self, density, count, rng):
        a, b, c = (self.points[self.faces[:, i]] for i in range(3))
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
        chance = area * density((a + b + c) / 3)
        picks = rng.choice(len(self.faces), count, p=chance / chance.sum())
        u, v = rng.random(count), rng.random(count)
        u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
        corner = np.stack([1 - u - v, u, v], 1)
        points = np.einsum("ij,ijk->ik", corner, self.points[self.faces[picks]])
        weights = np.einsum("ij,ijk->ik", corner, self.weights[self.faces[picks]])
        return points, weights

    def atlas(self, size):
        place = np.zeros((size, size, 3), np.float32)
        facing = np.zeros((size, size, 3), np.float32)
        found = np.zeros((size, size), bool)
        solid = np.zeros((size, size), bool)
        self.doubled = 0
        for corners, face in zip(self.uvs * size - 0.5, self.faces):
            low = np.maximum(np.floor(corners.min(0)).astype(int) - 1, 0)
            high = np.minimum(np.ceil(corners.max(0)).astype(int) + 2, size)
            x, y = np.meshgrid(np.arange(low[0], high[0]), np.arange(low[1], high[1]))
            (ax, ay), (bx, by), (cx, cy) = corners
            area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
            if abs(area) < 1e-9:
                continue
            u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area
            v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area
            w = 1 - u - v
            near = (u > -0.12) & (v > -0.12) & (w > -0.12)
            inside = (u >= 0) & (v >= 0) & (w >= 0)
            taken = found[low[1] : high[1], low[0] : high[0]]
            firm = (u > 0.02) & (v > 0.02) & (w > 0.02)
            here = solid[low[1] : high[1], low[0] : high[0]]
            self.doubled += int((firm & here).sum())
            here |= firm
            use = near & (inside | ~taken)
            corner = np.stack([u[use], v[use], w[use]], 1).astype(np.float32)
            place[y[use], x[use]] = corner @ self.points[face]
            facing[y[use], x[use]] = corner @ self.normals[face]
            found[y[use], x[use]] = True
        return place, rows(facing), found

    def flatten(self):
        keys = np.concatenate([self.faces.reshape(-1, 1).astype(np.float64), np.round(self.uvs.reshape(-1, 2), 5)], 1)
        _, first, index = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        return self.faces.ravel()[first], self.uvs.reshape(-1, 2)[first], index.reshape(-1, 3)


def spread(image, found, rounds=24):
    image, found = image.copy(), found.copy()
    for _ in range(rounds):
        total, count = np.zeros_like(image), np.zeros(found.shape, np.float32)
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(found, step, axis)
            total += np.roll(image, step, axis) * near[..., None]
            count += near
        fresh = ~found & (count > 0)
        image[fresh] = total[fresh] / count[fresh][:, None]
        found |= fresh
    return image


def comb(surface, roots, start, flow, length, lift, segments, gravity, rng, curl=0.0):
    n = len(roots)
    p = roots.copy()
    path = [p.copy()]
    step = length[:, None] / segments
    heading = rows(start)
    phase = rng.random((n, 1)) * 6.28
    for i in range(1, segments + 1):
        t = i / segments
        heading = rows(heading * 0.62 + flow(p) * 0.38 + np.array([0, 0, -1.0]) * gravity[:, None] * t)
        if curl:
            side = rows(np.cross(heading, [0.2, 0.9, 0.3]))
            heading = rows(heading + side * np.sin(phase + t * 7) * curl)
        p = p + heading * step
        need = lift * min(1.0, t * 2.2)
        gap = surface.distance(p)
        push = np.clip(need - gap, 0, 0.05)
        p = p + surface.slope(p, 2) * push[:, None]
        path.append(p.copy())
    path = np.stack(path, 1)
    for _ in range(3):
        path[:, 1:-1] = 0.5 * path[:, 1:-1] + 0.25 * (path[:, :-2] + path[:, 2:])
    return path


def gather(paths, clumps, pull, rng):
    n = len(paths)
    chosen = rng.choice(n, clumps, replace=False)
    tree = kdtree.KDTree(clumps)
    for i, c in enumerate(chosen):
        tree.insert(paths[c, 0], i)
    tree.balance()
    owner = np.array([tree.find(p)[1] for p in paths[:, 0]])
    guide = paths[chosen[owner]]
    t = np.linspace(0, 1, paths.shape[1])[None, :, None]
    amount = pull * t**1.3 * rng.uniform(0.45, 1.0, (n, 1, 1))
    return paths + (guide - paths) * amount, owner


def ribbons(paths, normals, colors, widths, weights):
    n, r, _ = paths.shape
    tangent = rows(np.gradient(paths, axis=1))
    t = np.linspace(0, 1, r)
    both = lambda a: np.repeat(a, 2, axis=1).reshape(n * r * 2, -1)
    uv = np.stack([np.tile([0.0, 1.0], n * r), np.tile(np.repeat(t, 2), n)], 1)
    base = (np.arange(n)[:, None] * r * 2 + np.arange(r - 1)[None, :] * 2).ravel()
    faces = np.stack([base, base + 1, base + 2, base + 1, base + 3, base + 2], 1).reshape(-1, 3)
    return {
        "position": both(paths),
        "normal": both(normals),
        "tangent": np.concatenate([both(tangent), np.ones((n * r * 2, 1))], 1),
        "color": np.concatenate([both(colors), both(widths[..., None])], 1),
        "uv": uv,
        "weights": both(weights),
        "faces": faces,
    }


def outward(part):
    faces = np.asarray(part["faces"])
    a, b, c = (np.asarray(part["position"])[faces[:, i]] for i in range(3))
    agree = (np.cross(b - a, c - a) * np.asarray(part["normal"])[faces[:, 0]]).sum()
    return faces if agree >= 0 else faces[:, ::-1]


def streaks(p, direction, scale, reach, seed, steps=7):
    total = 0.0
    for s in np.linspace(-0.5, 0.5, steps):
        total = total + noise(p + direction * reach * s, scale, seed, 1)
    return total / steps


TO_THREE = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], np.float64)


class Parcel:
    def __init__(self, bones):
        self.bones = bones
        self.blob = b""
        self.views, self.accessors, self.meshes, self.nodes = [], [], [], []

    def store(self, array, kind, bounds=False):
        types = {np.dtype(np.float32): 5126, np.dtype(np.uint32): 5125, np.dtype(np.uint16): 5123, np.dtype(np.uint8): 5121}
        array = np.ascontiguousarray(array)
        self.blob += b"\0" * (-len(self.blob) % 4)
        self.views.append({"buffer": 0, "byteOffset": len(self.blob), "byteLength": array.nbytes})
        self.blob += array.tobytes()
        entry = {"bufferView": len(self.views) - 1, "componentType": types[array.dtype], "count": len(array), "type": kind}
        if bounds:
            entry["min"], entry["max"] = array.min(0).tolist(), array.max(0).tolist()
        self.accessors.append(entry)
        return len(self.accessors) - 1

    def add(self, name, part):
        turn = lambda v: (np.asarray(v, np.float64) @ TO_THREE.T).astype(np.float32)
        weights = np.asarray(part["weights"])
        top = np.argsort(-weights, axis=1)[:, :4]
        strong = np.take_along_axis(weights, top, 1)
        strong = strong / np.maximum(strong.sum(1, keepdims=True), 1e-9)
        attributes = {
            "POSITION": self.store(turn(part["position"]), "VEC3", True),
            "NORMAL": self.store(rows(turn(part["normal"])).astype(np.float32), "VEC3"),
            "TEXCOORD_0": self.store(np.asarray(part["uv"], np.float32), "VEC2"),
            "JOINTS_0": self.store(top.astype(np.uint8), "VEC4"),
            "WEIGHTS_0": self.store(strong.astype(np.float32), "VEC4"),
        }
        if "tangent" in part:
            direction = rows(turn(part["tangent"][:, :3]))
            attributes["TANGENT"] = self.store(np.concatenate([direction, np.ones((len(direction), 1))], 1).astype(np.float32), "VEC4")
        if "color" in part:
            attributes["COLOR_0"] = self.store(np.asarray(part["color"], np.float32), "VEC4")
        index = self.store(outward(part).astype(np.uint32).ravel(), "SCALAR")
        self.meshes.append({"name": name, "primitives": [{"attributes": attributes, "indices": index}]})

    def write(self, path):
        names = [b[0] for b in self.bones]
        heads = [TO_THREE @ np.asarray(b[2], float) for b in self.bones]
        nodes = []
        for i, (name, parent, *_rest) in enumerate(self.bones):
            offset = heads[i] - (heads[names.index(parent)] if parent else 0)
            nodes.append({"name": name, "translation": offset.tolist()})
        for i, (_name, parent, *_rest) in enumerate(self.bones):
            if parent:
                nodes[names.index(parent)].setdefault("children", []).append(i)
        bind = np.tile(np.eye(4, dtype=np.float32), (len(names), 1, 1))
        bind[:, 3, :3] = -np.array(heads)
        matrices = self.store(bind.reshape(-1, 16), "MAT4")
        roots = [i for i, b in enumerate(self.bones) if not b[1]]
        for i, mesh in enumerate(self.meshes):
            nodes.append({"name": mesh["name"], "mesh": i, "skin": 0})
            roots.append(len(nodes) - 1)
        document = {
            "asset": {"version": "2.0"},
            "scene": 0,
            "scenes": [{"nodes": roots}],
            "nodes": nodes,
            "meshes": self.meshes,
            "skins": [{"joints": list(range(len(names))), "inverseBindMatrices": matrices, "skeleton": 0}],
            "accessors": self.accessors,
            "bufferViews": self.views,
            "buffers": [{"byteLength": len(self.blob)}],
        }
        text = json.dumps(document).encode()
        text += b" " * (-len(text) % 4)
        blob = self.blob + b"\0" * (-len(self.blob) % 4)
        with open(path, "wb") as out:
            out.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(blob)))
            out.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
            out.write(struct.pack("<II", len(blob), 0x004E4942) + blob)
