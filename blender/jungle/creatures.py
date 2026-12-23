import os
import sys

import bpy
import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from bones import bones
from fields import mix, smooth, srgb
from shapes import build_mesh, curve, grid_faces


class Body:
    def __init__(self):
        self.parts = []
        self.count = 0

    def add(self, vertices, faces, colors, weights):
        n = len(vertices)
        self.parts.append(
            (
                np.asarray(vertices, np.float32),
                np.asarray(faces, np.int32) + self.count,
                np.broadcast_to(np.asarray(weights, np.float32), (n, 2)),
                np.concatenate([np.broadcast_to(np.asarray(colors, np.float32), (n, 3)), np.ones((n, 1), np.float32)], 1),
            )
        )
        self.count += n

    def ellipsoid(self, center, radii, color, weights=(0, 0), detail=14):
        lat = np.linspace(0.001, np.pi - 0.001, detail)
        lon = np.linspace(0, 2 * np.pi, detail * 2)
        LON, LAT = np.meshgrid(lon, lat)
        ball = np.stack([np.sin(LAT) * np.cos(LON), np.sin(LAT) * np.sin(LON), np.cos(LAT)], -1).reshape(-1, 3)
        paint = color(ball) if callable(color) else color
        self.add(ball * radii + center, grid_faces(detail, detail * 2)[:, ::-1], paint, weights)

    def tube(self, points, radii, color, weights=(0, 0), count=9, sides=7):
        path = curve(points, count)
        r = np.interp(np.linspace(0, 1, count), np.linspace(0, 1, len(radii)), radii)
        tangent = np.gradient(path, axis=0)
        tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
        around = np.linspace(0, 2 * np.pi, sides + 1)
        rings = []
        for p, t, size in zip(path, tangent, r):
            a = np.cross(t, [0.3, 0.8, 0.5])
            a /= np.linalg.norm(a)
            b = np.cross(t, a)
            rings.append(p + np.outer(np.cos(around), a) * size + np.outer(np.sin(around), b) * size)
        self.add(np.concatenate(rings), grid_faces(count, sides + 1), color, weights)

    def mesh(self, name):
        vertices, faces, weights, colors = (np.concatenate(c) for c in zip(*self.parts))
        upright = np.stack([weights[:, 0], 1 - weights[:, 1]], 1)
        return build_mesh(name, vertices, faces, upright, colors)


def wing(body, side, fore):
    rows, columns = 26, 22
    t = np.linspace(0, 1, rows)
    s = np.linspace(0, 1, columns)
    S, T = np.meshgrid(s, t)
    if fore:
        start, stop = np.radians(82), np.radians(5)
        reach = 0.118 * (1 - 0.30 * T**1.4 + 0.06 * np.sin(T * np.pi))
        root = np.array([0.0, 0.010])
    else:
        start, stop = np.radians(12), np.radians(-78)
        reach = 0.092 * (0.94 + 0.10 * np.sin(T * np.pi) + 0.025 * np.sin(T * np.pi * 7))
        root = np.array([0.0, -0.004])
    angle = start + (stop - start) * T
    x = root[0] + np.cos(angle) * reach * S
    y = root[1] + np.sin(angle) * reach * S
    z = 0.004 * np.sin(S * np.pi) + (0.001 if fore else 0.0)
    vein = smooth(0.12, 0.0, np.abs(((T * 7) % 1.0) - 0.5)) * smooth(0.2, 0.5, S)
    blue = mix(srgb("#0a3f9e"), srgb("#39b4ff"), smooth(0.1, 0.75, S)[..., None])
    border = smooth(0.80, 0.90, S + 0.12 * smooth(0.35, 0.0, T) * fore + 0.02 * np.sin(T * 40))
    color = mix(blue, srgb("#07070b"), np.maximum(border, vein * 0.55)[..., None])
    spots = smooth(0.055, 0.02, np.hypot(S - 0.93, (((T * 6) % 1.0) - 0.5) * 0.25))
    color = mix(color, srgb("#e8ecf2"), (spots * 0.9)[..., None])
    vertices = np.stack([x * side + 0.004 * side, y, z], -1).reshape(-1, 3)
    faces = grid_faces(rows, columns)
    weights = np.stack([(0.5 + 0.5 * side * S), np.full_like(S, 1.0)], -1).reshape(-1, 2)
    body.add(vertices, faces if side > 0 else faces[:, ::-1], color.reshape(-1, 3), weights)


def butterfly():
    body = Body()
    dark = srgb("#15110f")
    body.ellipsoid([0, 0.006, 0], [0.006, 0.014, 0.006], dark, (0.5, 0), 9)
    body.ellipsoid([0, -0.022, -0.001], [0.0042, 0.020, 0.0042], dark, (0.5, 0), 9)
    body.ellipsoid([0, 0.024, 0.001], [0.005, 0.005, 0.005], dark, (0.5, 0), 8)
    for side in (-1, 1):
        body.tube([[side * 0.002, 0.027, 0.002], [side * 0.012, 0.043, 0.008], [side * 0.022, 0.058, 0.010]], [0.0007, 0.0005, 0.0013], dark, (0.5, 0), 7, 4)
        wing(body, side, True)
        wing(body, side, False)
    return body.mesh("butterfly")


def ant():
    body = Body()
    shell = lambda ball: mix(srgb("#4a1a08"), srgb("#b3531c"), smooth(-0.4, 0.9, ball[:, 2:3]))
    body.ellipsoid([0, -0.026, 0.017], [0.0115, 0.0165, 0.011], shell, (0, 0), 11)
    body.ellipsoid([0, -0.006, 0.016], [0.0035, 0.004, 0.004], shell, (0, 0), 7)
    body.ellipsoid([0, 0.007, 0.017], [0.0062, 0.0115, 0.0068], shell, (0, 0), 10)
    body.ellipsoid([0, 0.028, 0.019], [0.0115, 0.0098, 0.0085], shell, (0, 0), 11)
    dark = srgb("#140805")
    for side in (-1, 1):
        body.ellipsoid([side * 0.0092, 0.031, 0.021], [0.0022, 0.0026, 0.0026], dark, (0, 0), 6)
        body.tube([[side * 0.003, 0.036, 0.016], [side * 0.007, 0.043, 0.015], [side * 0.0015, 0.048, 0.015]], [0.0022, 0.0016, 0.0005], dark, (0, 0), 6, 5)
        body.tube([[side * 0.006, 0.036, 0.024], [side * 0.014, 0.043, 0.034], [side * 0.019, 0.058, 0.026]], [0.0010, 0.0009, 0.0012], srgb("#7a3412"), (0, 0), 7, 4)
        for i, (hip, foot) in enumerate(((0.014, 0.040), (0.007, 0.004), (0.000, -0.036))):
            phase = ((i + (side > 0)) % 2) * 0.5 + 0.25
            body.tube(
                [[side * 0.005, hip, 0.015], [side * 0.019, hip + (foot - hip) * 0.4, 0.029], [side * 0.030, hip + (foot - hip) * 0.8, 0.010], [side * 0.037, foot, 0.0]],
                [0.0021, 0.0017, 0.0011, 0.0008], srgb("#6e2c0e"), (phase, 1), 9, 5,
            )
    return body.mesh("ant")


def cargo():
    rows, columns = 9, 9
    a = np.linspace(-1, 1, columns)
    b = np.linspace(0, 1, rows)
    A, B = np.meshgrid(a, b)
    half = 0.030 * np.sqrt(np.clip(1 - (2 * B - 1.05) ** 2, 0.02, 1)) * (1 + 0.1 * np.sin(B * 17))
    v = np.stack([0.006 * A**2 + 0.004 * np.sin(B * 5), 0.044 + A * half - B * 0.022, 0.018 + B * 0.055], -1)
    vein = np.maximum(smooth(0.10, 0.0, np.abs(A)), smooth(0.2, 0.0, np.abs(((B * 4 - np.abs(A)) % 1) - 0.5)) * 0.5)
    color = mix(srgb("#4c8a2c"), srgb("#b5cf78"), vein[..., None])
    body = Body()
    body.add(v.reshape(-1, 3), grid_faces(rows, columns), color.reshape(-1, 3), (0, 0))
    return body.mesh("cargo")


def frog():
    from mathutils import Vector

    base = Body()
    white = (1, 1, 1)

    def limb(points, radii, count=12):
        path = curve(points, count * 2)
        sizes = np.interp(np.linspace(0, 1, count * 2), np.linspace(0, 1, len(radii)), radii)
        for p, size in zip(path, sizes):
            base.ellipsoid(p, [size, size, size], white, detail=8)

    base.ellipsoid([0, -0.012, 0.062], [0.058, 0.082, 0.042], white, detail=18)
    base.ellipsoid([0, 0.052, 0.076], [0.053, 0.050, 0.033], white, detail=18)
    base.ellipsoid([0, 0.088, 0.068], [0.036, 0.024, 0.019], white, detail=14)
    for side in (-1, 1):
        base.ellipsoid([side * 0.032, 0.066, 0.099], [0.020, 0.022, 0.0185], white, detail=12)
        limb([[side * 0.036, -0.058, 0.052], [side * 0.078, -0.012, 0.050], [side * 0.088, 0.030, 0.036]], [0.024, 0.023, 0.014], count=12)
        limb([[side * 0.088, 0.030, 0.034], [side * 0.092, -0.022, 0.018], [side * 0.072, -0.060, 0.012]], [0.014, 0.014, 0.009], count=12)
        limb([[side * 0.072, -0.060, 0.012], [side * 0.092, -0.028, 0.007], [side * 0.106, 0.010, 0.007]], [0.010, 0.008, 0.006], count=10)
        limb([[side * 0.040, 0.044, 0.056], [side * 0.070, 0.040, 0.040], [side * 0.064, 0.066, 0.014], [side * 0.066, 0.078, 0.007]], [0.016, 0.0125, 0.010, 0.008], count=14)
        for spread, start in ((-0.5, (0.066, 0.078)), (0.05, (0.066, 0.078)), (0.6, (0.066, 0.078)), (-0.4, (0.106, 0.010)), (0.1, (0.106, 0.010)), (0.6, (0.106, 0.010))):
            tip = np.array([side * (start[0] + np.sin(spread) * 0.030), start[1] + np.cos(spread) * 0.030, 0.004])
            limb([[side * start[0], start[1], 0.007], tip], [0.0045, 0.0032], count=5)
            base.ellipsoid(tip, [0.0068, 0.0068, 0.0045], white, detail=8)
    rough = base.mesh("frog_rough")
    item = bpy.data.objects.new("frog_rough", rough)
    bpy.context.scene.collection.objects.link(item)
    remesh = item.modifiers.new("skin", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = 0.0026
    relax = item.modifiers.new("relax", "SMOOTH")
    relax.iterations = 7
    lighter = item.modifiers.new("lighter", "DECIMATE")
    lighter.ratio = 0.3
    bpy.context.view_layer.update()
    skin = bpy.data.meshes.new_from_object(item.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(item)
    skin.calc_loop_triangles()
    vertices = np.empty(len(skin.vertices) * 3, np.float32)
    skin.vertices.foreach_get("co", vertices)
    vertices = vertices.reshape(-1, 3)
    faces = np.empty(len(skin.loop_triangles) * 3, np.int32)
    skin.loop_triangles.foreach_get("vertices", faces)
    normals = np.empty(len(skin.vertices) * 3, np.float32)
    skin.vertices.foreach_get("normal", normals)
    normals = normals.reshape(-1, 3)
    x, y, z = vertices.T
    top = smooth(-0.35, 0.35, normals[:, 2])[:, None]
    color = mix(srgb("#c9cc9e"), mix(srgb("#2c7414"), srgb("#5fa81c"), smooth(0.05, 0.11, z)[:, None]), top)
    flank = (smooth(0.4, 0.0, np.abs(normals[:, 2])) * smooth(0.03, 0.05, z) * smooth(0.09, 0.07, z) * smooth(0.06, 0.0, y))[:, None]
    bars = smooth(-0.2, 0.3, np.sin(y * 260))[:, None]
    color = mix(color, mix(srgb("#2b48b8"), srgb("#f0d774"), bars), flank * 0.9)
    toes = (smooth(0.016, 0.009, z) * smooth(0.05, 0.062, np.abs(x)))[:, None]
    color = mix(color, srgb("#f0641c"), toes)
    throat = smooth(0.05, 0.0, np.linalg.norm(vertices - np.array([0, 0.066, 0.052]), axis=1))
    flanks = smooth(0.075, 0.02, np.linalg.norm(vertices - np.array([0, -0.01, 0.06]), axis=1)) * 0.5
    body = Body()
    body.add(vertices, faces.reshape(-1, 3), color, np.stack([np.maximum(throat, flanks), np.zeros(len(x))], 1))
    triangles = body.mesh("frog")
    eyes = Body()
    for side in (-1, 1):
        aim = Vector((side * 0.82, 0.55, 0.1)).normalized()

        def iris(ball, aim=aim):
            facing = ball @ np.array(aim)
            upright = np.abs(ball @ np.array(aim.cross(Vector((0, 0, 1))).normalized()))
            red = mix(srgb("#8a0e06"), srgb("#f0300f"), smooth(0.2, 0.75, facing)[:, None])
            return mix(red, srgb("#050304"), (smooth(0.2, 0.13, upright) * smooth(0.6, 0.72, facing))[:, None])

        eyes.ellipsoid(np.array([side * 0.0415, 0.0750, 0.1040]), [0.0185, 0.0185, 0.0185], iris, (0, 0.5), 30)
    return triangles, eyes.mesh("frogeyes")


def main():
    target = sys.argv[sys.argv.index("--") + 1]
    for item in list(bpy.data.objects):
        bpy.data.objects.remove(item)
    skin, eyes = frog()
    for mesh in (butterfly(), ant(), cargo(), skin, eyes, bones(Body)):
        bpy.context.scene.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))
        print(mesh.name, sum(len(p.vertices) - 2 for p in mesh.polygons), "tris")
    os.makedirs(target, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=f"{target}/creatures_raw.glb", export_format="GLB", export_materials="NONE", export_normals=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_yup=True, export_animations=False,
    )


if __name__ == "__main__":
    main()
