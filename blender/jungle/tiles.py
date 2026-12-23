import os
import sys
import tempfile
from functools import cache

import bpy
import numpy as np

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import plants
from fields import cavity, encode, mix, ramp, smooth, spectral, srgb, worley
from images import load, save
from preview import studio
from shapes import build_mesh, grid_faces

TILE = 1.5
PIXELS = 1024
SOIL_GRID = 640


def sample(field, x, y):
    size = field.shape[0]
    u = (np.asarray(x) / TILE % 1.0) * size
    v = (np.asarray(y) / TILE % 1.0) * size
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    at = lambda a, b: field[b % size, a % size]
    top = at(i, j) * (1 - fu) + at(i + 1, j) * fu
    low = at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu
    return top * (1 - fv) + low * fv


@cache
def lumps(kind):
    size = 256
    if kind == "moss":
        near, _, _ = worley(size, 6, 81)
        cushions = np.sqrt(np.clip(1 - (near / 0.95) ** 2, 0, 1)) * 0.05
        return cushions + spectral(size, 82, 2, 2, 20) * 0.006
    return spectral(size, 83, 2, 2, 24) * 0.008


def surface_height(kind, x, y):
    return sample(lumps(kind), x, y)


def pass_material(textures):
    mat = bpy.data.materials.new("pass")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    links.new(emission.outputs[0], output.inputs[0])
    color = nodes.new("ShaderNodeTexImage")
    color.image = bpy.data.images.load(f"{textures}/leaf_albedo.webp")
    vertex = nodes.new("ShaderNodeVertexColor")
    vertex.layer_name = "Color"
    shaded = nodes.new("ShaderNodeVectorMath")
    shaded.operation = "MULTIPLY"
    links.new(color.outputs[0], shaded.inputs[0])
    links.new(vertex.outputs[0], shaded.inputs[1])
    geometry = nodes.new("ShaderNodeNewGeometry")
    packed = nodes.new("ShaderNodeVectorMath")
    packed.operation = "MULTIPLY_ADD"
    links.new(geometry.outputs["Normal"], packed.inputs[0])
    packed.inputs[1].default_value = (0.5, 0.5, 0.5)
    packed.inputs[2].default_value = (0.5, 0.5, 0.5)
    outputs = {"color": shaded.outputs[0], "normal": packed.outputs[0], "position": geometry.outputs["Position"]}
    return mat, lambda name: links.new(outputs[name], emission.inputs[0])


def soil_mesh(kind):
    axis = np.linspace(-0.1, 1.1, SOIL_GRID) * TILE
    x, y = np.meshgrid(axis, axis)
    size = 512
    clods, _, ids = worley(size, 34, 90)
    stones, _, stone_ids = worley(size, 60, 91)
    rough = spectral(size, 92, 1.6, 8, 160)
    lump = np.sqrt(np.clip(1 - (clods / 0.7) ** 2, 0, 1)) * ids * 0.012
    pebble = np.sqrt(np.clip(1 - (stones / 0.4) ** 2, 0, 1)) * (stone_ids > 0.75) * 0.013
    z = surface_height(kind, x, y) - 0.012 + sample(lump + pebble + rough * 0.0016, x, y)
    tone = np.clip(0.4 + 0.16 * rough + 0.25 * (ids - 0.5), 0, 1)
    color = ramp(tone, [(0, "#120d08"), (0.5, "#2c2015"), (1, "#54402a")])
    color = mix(color, srgb("#6f6350"), (smooth(0.0, 0.006, pebble) * 0.8)[..., None])
    color = np.stack([sample(color[..., c], x, y) for c in range(3)], -1)
    n = SOIL_GRID
    mesh = build_mesh("soil", np.stack([x, y, z], -1).reshape(-1, 3), grid_faces(n, n))
    attribute = mesh.color_attributes.new("Soil", "FLOAT_COLOR", "POINT")
    attribute.data.foreach_set("color", np.concatenate([color, np.ones((n, n, 1))], -1).ravel())
    return mesh


def scatter(scene, mat, shapes, count, place, tint):
    import mathutils

    rng = np.random.default_rng(len(shapes) * 1000 + count)
    stock = [shape.arrays() for shape in shapes]
    parts = []
    total = 0
    for _ in range(count):
        x, y = rng.random(2) * TILE
        rotation, scale, lift = place(rng, x, y)
        color = tint(rng, x, y)
        vertices, faces, uvs, colors = stock[rng.integers(len(stock))]
        z = float(surface_height(scene["kind"], np.array(x), np.array(y))) + lift
        matrix = np.array(mathutils.Euler(rotation).to_matrix(), np.float32) * scale
        turned = vertices @ matrix.T
        shade = np.ones((len(vertices), 4), np.float32)
        shade[:, :3] = colors[:, 2:3] * color
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                px, py = x + ox * TILE, y + oy * TILE
                if -0.12 < px < TILE + 0.12 and -0.12 < py < TILE + 0.12:
                    parts.append((turned + np.array([px, py, z], np.float32), faces + total, uvs, shade))
                    total += len(vertices)
    mesh = build_mesh("scatter", *(np.concatenate(column) for column in zip(*parts)))
    mesh.materials.append(mat)
    scene.collection.objects.link(bpy.data.objects.new("scatter", mesh))


def main():
    kind, textures = sys.argv[sys.argv.index("--") + 1 :][:2]
    scene = studio(12)
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene["kind"] = kind
    scene.view_settings.view_transform = "Raw"
    mat, choose = pass_material(textures)
    soil = soil_mesh(kind)
    ground = pass_material(textures)
    nodes = ground[0].node_tree.nodes
    painted = nodes.new("ShaderNodeVertexColor")
    painted.layer_name = "Soil"
    emission = next(n for n in nodes if n.type == "EMISSION")
    soil.materials.append(ground[0])
    scene.collection.objects.link(bpy.data.objects.new("soil", soil))
    rng = np.random.default_rng(4)

    def stock(make, count):
        return [make() for _ in range(count)]

    patch = spectral(256, 95, 2.0, 1, 10)

    def mossy(r, x, y):
        k = float(patch[int(y / TILE * 255), int(x / TILE * 255)])
        warm = np.clip(0.5 + 0.28 * k + r.normal(0, 0.16), 0, 1)
        return mix(np.array([0.72, 0.80, 0.70]), np.array([2.0, 1.32, 0.80]), warm) * r.uniform(0.75, 1.2)

    if kind == "moss":
        scatter(scene, mat, stock(lambda: plants.feather_moss(rng, 0.075), 6), 4600,
                lambda r, x, y: ((r.normal(0, 0.25), r.normal(0, 0.25), r.uniform(0, 6.28)), r.uniform(0.7, 1.2), 0.0), mossy)
        scatter(scene, mat, stock(lambda: plants.star_moss(rng, 0.034, 0.021), 8), 7200,
                lambda r, x, y: ((r.normal(0, 0.2), r.normal(0, 0.2), r.uniform(0, 6.28)), r.uniform(0.7, 1.25), -0.004), mossy)
        scatter(scene, mat, stock(lambda: plants.fallen_leaf(rng, "dead", 0.05), 4), 26,
                lambda r, x, y: ((r.normal(0, 0.3), r.normal(0, 0.3), r.uniform(0, 6.28)), r.uniform(0.6, 1.2), 0.028),
                lambda r, x, y: np.array([1.0, 0.9, 0.8]))
    else:
        autumn = lambda r, x, y: mix(np.array([1.25, 0.8, 0.5]), np.array([0.95, 1.0, 0.95]), r.random()) * r.uniform(0.55, 1.2)
        flat = lambda low: lambda r, x, y: ((r.normal(0, 0.22), r.normal(0, 0.22), r.uniform(0, 6.28)), r.uniform(0.55, 1.15), low + r.uniform(0, 0.018))
        scatter(scene, mat, stock(lambda: plants.fallen_leaf(rng, "decayed", 0.17), 8), 330, flat(0.0), autumn)
        scatter(scene, mat, stock(lambda: plants.fallen_leaf(rng, "dead", 0.17), 10), 170, flat(0.012), autumn)
        scatter(scene, mat, stock(lambda: plants.twig(rng, 0.24), 5), 34, flat(0.014), autumn)
        scatter(scene, mat, stock(lambda: plants.star_moss(rng, 0.03, 0.02), 4), 260,
                lambda r, x, y: ((0, 0, r.uniform(0, 6.28)), r.uniform(0.6, 1.1), 0.004), mossy)

    data = bpy.data.cameras.new("top")
    data.type = "ORTHO"
    data.ortho_scale = TILE
    eye = bpy.data.objects.new("top", data)
    eye.location = (TILE / 2, TILE / 2, 3)
    scene.collection.objects.link(eye)
    scene.camera = eye
    scene.render.resolution_x = scene.render.resolution_y = PIXELS
    scene.render.use_persistent_data = True
    settings = scene.render.image_settings
    settings.file_format = "OPEN_EXR"
    settings.color_depth = "32"
    result = {}
    for name in ("color", "normal", "position"):
        choose(name)
        ground[1](name)
        if name == "color":
            ground[0].node_tree.links.new(painted.outputs[0], emission.inputs[0])
        path = os.path.join(tempfile.gettempdir(), f"tile_{kind}_{name}.exr")
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        result[name] = load(path)[..., :3].copy()
        os.remove(path)

    height = result["position"][..., 2]
    height = height - height.mean()
    occlusion = cavity(height, TILE / PIXELS, (0.004, 0.012, 0.035), 0.85)
    normal = result["normal"] * 2 - 1
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True) + 1e-6
    print(kind, "height", height.min(), height.max(), "albedo", result["color"].mean((0, 1)))
    save(f"{textures}/{kind}_albedo.webp", encode(result["color"]), 88)
    packed = np.stack([normal[..., 0] * 0.5 + 0.5, normal[..., 1] * 0.5 + 0.5, np.clip(height / 0.12 + 0.5, 0, 1)], -1)
    save(f"{textures}/{kind}_relief.webp", packed, 90)
    np.save(f"{textures}/{kind}_occlusion.npy", occlusion)


if __name__ == "__main__":
    main()
