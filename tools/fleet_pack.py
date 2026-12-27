"""Optional Blender authoring scenes for tools/fleet-pack.mjs."""

import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

root = Path(sys.argv[sys.argv.index("--") + 1])
ships = json.loads((root / "Fleet.json").read_text(encoding="utf-8"))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0

yard = bpy.context.scene
yard.name = "01 Shipyard"
scale = bpy.data.scenes.new("02 Game scale")


def collection(scene, name):
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    return group


def object_in(group, name, data):
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    return obj


def compose(scene, center, width, height, tilt):
    """A three-quarter light rig. Use the active scene's camera when switching scales."""
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.adaptive_threshold = 0.04
    # Ensure F12 also works on packaged builds without OpenImageDenoise.
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1440
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.world = bpy.data.worlds.new(scene.name + " background")
    scene.world.color = (0.008, 0.013, 0.028)
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.006, 0.011, 0.024, 1)
    rig = collection(scene, scene.name + " lights and camera")
    lens = bpy.data.cameras.new(scene.name)
    lens.type = "ORTHO"
    lens.ortho_scale = max(width, height * 4 / 3)
    lens.clip_start = 0.05
    lens.clip_end = width * 5
    camera = object_in(rig, scene.name, lens)
    camera.location = (0, center - width * math.sin(tilt), width * math.cos(tilt))
    camera.rotation_euler = (tilt, 0, 0)
    scene.camera = camera
    for label, power, angle, color in [
        ("Key", 3.6, (0.7, 0.6, -1.0), (1.0, 0.96, 0.91)),
        ("Fill", 2.7, (-0.9, 0.6, -0.52), (0.55, 0.77, 1.0)),
        ("Rim", 4.3, (-0.1, -1.0, -0.29), (0.66, 0.83, 1.0)),
    ]:
        sun = bpy.data.lights.new(label, "SUN")
        sun.energy = power
        sun.angle = math.radians(9)
        sun.color = color
        lamp = object_in(rig, label, sun)
        lamp.rotation_euler = Vector(angle).to_track_quat("-Z", "Y").to_euler()
    rig.hide_viewport = True


plans = {s["plan"]: s["fleet"] for s in ships}
teams = {plan: collection(yard, name) for plan, name in plans.items()}
ranks = {key: collection(scale, group.name + " at scale") for key, group in teams.items()}
mounts = collection(yard, "Engine mounts")
mounts.hide_render = True
mounts.hide_viewport = True
# Share a row between both versions of a class. Keep the smallest pair
# together at the top, with the bows facing across a narrow gap.
rows = {}
edge = 0
for kind in (0, 1, 2, 3, 4, 9, 8, 5, 6, 7):
    beam = max(s["beam"] for s in ships if s["kind"] == kind)
    rows[kind] = edge - beam / 2
    edge -= beam + 20

twins = []
for ship in ships:
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.import_scene.gltf(filepath=str(root / ship["path"]))
    hull, = [obj for obj in bpy.context.selected_objects if obj.type == "MESH"]
    for parent in list(hull.users_collection):
        parent.objects.unlink(hull)
    group = ship["plan"]
    teams[group].objects.link(hull)
    kind = ship["kind"]
    hull.name = f"{ship['name']} · {ship['role']}"
    hull.data.name = ship["slot"]
    for key in ("name", "fleet", "slot", "role", "hull", "shield", "bays", "guns", "length"):
        hull["voidfront_" + key] = ship[key]
    # The glTF importer has already converted Y-up to Blender's Z-up.
    # Keep imported meshes unmodified. Only the two object transforms differ.
    span = max(hull.dimensions)
    assert span > 0
    sign = -1 if group == "Aegis" else 1
    # glTF exports include the object transform. Keep both navies facing
    # +X so individual ship exports never need a corrective turn in game.
    if (hull.matrix_world.to_quaternion() @ Vector((1, 0, 0))).x < 0.99999:
        raise ValueError(f"{hull.name} needs to point along +X")
    # The source GLBs use identical paint and core materials. Blender
    # suffixes duplicates with .001, which would disable faction tinting.
    for slot in hull.material_slots:
        name = slot.name.partition(".")[0]
        if name in ("paint", "core") and slot.name != name:
            slot.material = bpy.data.materials[name]
    hull.scale = (4.15 / span,) * 3
    hull.location = (sign * (8.85 - (kind % 2) * 5.6), 8.7 - 4.35 * (kind // 2), 0)
    for i, (x, y, z, r) in enumerate(ship["engines"], 1):
        socket = object_in(mounts, f"{ship['name']} drive {i:02}", None)
        socket.empty_display_type = "SPHERE"
        socket.parent = hull
        socket.location = (x, -z, y)
        socket.empty_display_size = r
    twin = hull.copy()
    twin.name = "Scale · " + hull.name
    twin.scale = (2 * ship["radius"] / span,) * 3
    twin.location = (sign * (ship["length"] / 2 + 8), rows[kind], 0)
    ranks[group].objects.link(twin)
    twins.append((twin, ship))

compose(yard, 0, 25.3, 18.7, 0.65)
compose(scale, (edge + 20) / 2, 1370, -edge + 45, 0)
bpy.context.window.scene = scale
# Copies inherit the importer's selection. Clear it in BOTH scenes so
# exporting a single ship never pulls in all twenty of its linked peers.
bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active = None
bpy.context.view_layer.update()
graph = bpy.context.evaluated_depsgraph_get()
for hull, data in twins:
    expected = (data["length"], data["beam"], data["height"])
    actual = tuple(hull.evaluated_get(graph).dimensions)
    if max(abs(x - y) for x, y in zip(actual, expected)) > 0.001:
        raise ValueError(f"{hull.name} dimensions {actual} differ from {expected}")
bpy.context.window.scene = yard
bpy.data.texts.load(str(root / "README.md"), internal=True)
bpy.ops.object.select_all(action="DESELECT")
bpy.context.view_layer.objects.active = None
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.clip_end = 10000
            space.overlay.show_relationship_lines = False
            space.overlay.show_floor = False
            space.overlay.show_axis_x = False
            space.overlay.show_axis_y = False
            space.overlay.show_cursor = False
            space.shading.type = "SOLID"
            space.shading.color_type = "MATERIAL"
            space.shading.background_type = "WORLD"
            space.shading.show_cavity = True
            space.region_3d.view_perspective = "CAMERA"
            space.region_3d.view_camera_zoom = 13
bpy.ops.wm.save_as_mainfile(filepath=str(root / "Voidfront 2.blend"), compress=True)
