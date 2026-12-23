import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(HERE)
import plants


def material(textures):
    mat = bpy.data.materials.new("leaf")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    color = nodes.new("ShaderNodeTexImage")
    color.image = bpy.data.images.load(f"{textures}/leaf_albedo.webp")
    vertex = nodes.new("ShaderNodeVertexColor")
    vertex.layer_name = "Color"
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(vertex.outputs[0], split.inputs[0])
    shade = nodes.new("ShaderNodeVectorMath")
    shade.operation = "SCALE"
    links.new(color.outputs[0], shade.inputs[0])
    links.new(split.outputs[2], shade.inputs["Scale"])
    links.new(shade.outputs[0], shader.inputs["Base Color"])
    normal = nodes.new("ShaderNodeTexImage")
    normal.image = bpy.data.images.load(f"{textures}/leaf_normal.webp")
    normal.image.colorspace_settings.name = "Non-Color"
    bump = nodes.new("ShaderNodeNormalMap")
    links.new(normal.outputs[0], bump.inputs["Color"])
    links.new(bump.outputs[0], shader.inputs["Normal"])
    shader.inputs["Roughness"].default_value = 0.45
    shader.inputs["Transmission Weight"].default_value = 0.0
    shader.inputs["Subsurface Weight"].default_value = 0.2
    shader.inputs["Subsurface Radius"].default_value = (0.02, 0.03, 0.01)
    return mat


def studio(samples=48):
    scene = bpy.context.scene
    for item in list(bpy.data.objects):
        bpy.data.objects.remove(item)
    scene.render.engine = "CYCLES"
    preferences = bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type = "METAL"
    preferences.get_devices()
    for device in preferences.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs[0].default_value = (0.25, 0.32, 0.3, 1)
    background.inputs[1].default_value = 0.5
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4
    sun.data.angle = 0.05
    sun.rotation_euler = (0.7, 0.35, 0.6)
    scene.collection.objects.link(sun)
    return scene


def camera(scene, position, target, lens=60):
    import mathutils

    data = bpy.data.cameras.new("cam")
    data.lens = lens
    item = bpy.data.objects.new("cam", data)
    item.location = position
    item.rotation_euler = (mathutils.Vector(target) - mathutils.Vector(position)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(item)
    scene.camera = item


if __name__ == "__main__":
    textures, out = sys.argv[sys.argv.index("--") + 1 :][:2]
    scene = studio()
    mat = material(textures)
    rng = np.random.default_rng(5)
    sheet = [
        plants.fern(rng), plants.broadleaf(rng), plants.broadleaf(rng, "calathea", "ovate", 8, 0.34, 0.16, 0.18),
        plants.broadleaf(rng, "taro", "heart", 5, 0.5, 0.42, 0.42, 1.2), plants.orchid(rng), plants.marigold(rng),
        plants.grass(rng), plants.bracket(rng), plants.mushrooms(rng), plants.bramble(rng),
        plants.twig(rng), plants.fallen_leaf(rng), plants.vine(rng, 0.9), plants.star_moss(rng), plants.feather_moss(rng),
    ]
    zoom = {4: 1.7, 5: 2.4, 6: 1.8, 7: 2.4, 8: 3, 10: 2, 11: 3.5, 13: 9, 14: 6}
    for i, shape in enumerate(sheet):
        mesh = shape.mesh(f"s{i}")
        mesh.materials.append(mat)
        item = bpy.data.objects.new(f"s{i}", mesh)
        item.location = ((i % 5) * 1.5 - 3, -(i // 5) * 1.5, 0.9 if i == 12 else 0)
        item.scale = [zoom.get(i, 1)] * 3
        scene.collection.objects.link(item)
        print(i, len(mesh.polygons) * 2, "tris")
    floor = bpy.data.meshes.new("floor")
    floor.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
    scene.collection.objects.link(bpy.data.objects.new("floor", floor))
    camera(scene, (0, -7.6, 5.6), (0, -1.35, 0.2), 42)
    scene.render.resolution_x, scene.render.resolution_y = 1500, 1000
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
