import bpy
import numpy as np

from fields import mix, smooth, srgb
from shapes import curve


def chain(body, points, radii, count=16, flat=1.0):
    path = curve(points, count)
    sizes = np.interp(np.linspace(0, 1, count), np.linspace(0, 1, len(radii)), radii)
    for p, size in zip(path, sizes):
        body.ellipsoid(p, [size, size, size * flat], (1, 1, 1), detail=7)


def skeleton(body, rng):
    spine = curve([[-0.85, 0.05, 0.16], [-0.3, 0.0, 0.42], [0.35, -0.03, 0.40], [0.95, 0.06, 0.2]], 17)
    for i, p in enumerate(spine):
        size = 0.052 * (1 - 0.25 * abs(i - 8) / 8)
        body.ellipsoid(p, [size * 0.8, size, size], (1, 1, 1), detail=9)
        chain(body, [p, p + np.array([-0.03, 0, 0.09]), p + np.array([-0.06, 0, 0.15 - 0.004 * abs(i - 8)])], [0.028, 0.018, 0.013], 7)
    for i in range(2, 13):
        p = spine[i]
        swell = np.sin(np.pi * (i - 1) / 13)
        for side in (-1, 1):
            wide = 0.36 * swell + 0.1
            reach = rng.uniform(0.35, 0.8) if rng.random() < 0.3 else 1.0
            points = np.array([
                p,
                p + np.array([0.02, side * wide * 0.62, 0.02]),
                p + np.array([0.06, side * wide, -0.17]),
                p + np.array([0.1, side * wide * 0.86, -0.42]),
                p + np.array([0.13, side * wide * 0.45, -0.58]),
            ])
            whole = curve(points, 30)
            chain(body, whole[: max(8, int(30 * reach))][::3], [0.022, 0.021, 0.018, 0.013], 30, 1.0)


def skull(body):
    body.ellipsoid([0, 0, 0.13], [0.15, 0.105, 0.105], (1, 1, 1), detail=18)
    chain(body, [[0.08, 0, 0.12], [0.24, 0, 0.09], [0.42, 0, 0.055]], [0.092, 0.066, 0.042], 14)
    for side in (-1, 1):
        chain(body, [[-0.02, side * 0.09, 0.12], [0.08, side * 0.115, 0.09], [0.2, side * 0.07, 0.06]], [0.026, 0.024, 0.024], 9)
        chain(body, [[-0.04, side * 0.05, 0.2], [-0.13, side * 0.11, 0.36], [-0.3, side * 0.15, 0.47], [-0.46, side * 0.12, 0.62]], [0.036, 0.03, 0.02, 0.007], 40)


def carved(body, name, voxel, sockets, keep):
    rough = body.mesh(f"{name}_rough")
    item = bpy.data.objects.new(rough.name, rough)
    bpy.context.scene.collection.objects.link(item)
    remesh = item.modifiers.new("skin", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = voxel
    relax = item.modifiers.new("relax", "SMOOTH")
    relax.iterations = 4
    lighter = item.modifiers.new("lighter", "DECIMATE")
    lighter.ratio = keep
    bpy.context.view_layer.update()
    solid = bpy.data.meshes.new_from_object(item.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(item)
    solid.calc_loop_triangles()
    p = np.empty(len(solid.vertices) * 3, np.float32)
    solid.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    n = np.empty(len(p) * 3, np.float32)
    solid.vertices.foreach_get("normal", n)
    n = n.reshape(-1, 3)
    faces = np.empty(len(solid.loop_triangles) * 3, np.int32)
    solid.loop_triangles.foreach_get("vertices", faces)
    hollow = np.zeros(len(p))
    for center, radius, depth in sockets:
        near = smooth(radius, radius * 0.45, np.linalg.norm(p - np.asarray(center), axis=1))
        p = p - n * (near * depth)[:, None]
        hollow = np.maximum(hollow, near)
    crack = np.sin(p[:, 0] * 71 + np.sin(p[:, 1] * 53) * 2) * np.sin(p[:, 2] * 61 + 1.3)
    above = smooth(-0.5, 0.7, n[:, 2])[:, None]
    color = mix(srgb("#5d4f3a"), srgb("#cfc3a4"), above)
    color = mix(color, srgb("#4d5a2b"), (smooth(0.12, -0.02, p[:, 2]) * 0.7)[:, None])
    color = color * (0.88 + 0.12 * crack)[:, None]
    color = mix(color, srgb("#120d08"), (hollow * 0.92)[:, None])
    return p, faces.reshape(-1, 3), color


def bones(Body):
    rng = np.random.default_rng(31)
    ribs = Body()
    skeleton(ribs, rng)
    p, faces, color = carved(ribs, "ribs", 0.0085, [], 0.22)
    whole = Body()
    whole.add(p, faces, color, (0, 0))
    head = Body()
    skull(head)
    sockets = [([0.07, side * 0.105, 0.155], 0.052, 0.05) for side in (-1, 1)]
    sockets += [([0.4, side * 0.022, 0.09], 0.03, 0.022) for side in (-1, 1)]
    p, faces, color = carved(head, "skull", 0.007, sockets, 0.45)
    angle, tilt = 0.75, 0.22
    turn = np.array([[np.cos(angle), -np.sin(angle), 0], [np.sin(angle), np.cos(angle), 0], [0, 0, 1]])
    lean = np.array([[1, 0, 0], [0, np.cos(tilt), -np.sin(tilt)], [0, np.sin(tilt), np.cos(tilt)]])
    whole.add(p @ (turn @ lean).T * 1.25 + np.array([1.25, 0.2, 0.0]), faces, color, (0, 0))
    return whole.mesh("bones")
