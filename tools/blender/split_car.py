"""
Splits the merged Sketchfab Porsche GT4 into named parts.

    blender -b --factory-startup --python tools/blender/split_car.py -- \
        art/porche_gt4_source.glb public/models/porsche_gt4.glb [--blend art/porsche_gt4_parts.blend]

The source ships the body as a few big merged meshes with materials named
Material.002 and so on. This script runs once, offline, and writes a GLB
the app can use by name:

  * one object per part (front_bumper, door_L, headlamp_R, wheel_FL, ...)
  * each part's origin at its real mounting point (door hinge, hub centre,
    bumper mounting face, ...), with identity rotation, so a part can be
    swapped for any other GLB node with the same name and pivot
  * materials named by role (paint, glass, trim_black, lamp_tail, ...)
  * empties (anchor_*) where the app puts lights and glow cards

Axes in the output (glTF, as three.js sees it): +Y up, front of the car
towards -Z, left side towards -X, origin on the ground under the centre
of the car, real-world metres.

Selection rules are written in "reference units", the frame the app's
old runtime cutter used: the car scaled to 7.5 long, centred on X/Z,
wheels on y = 0, front at -Z, left at -X. All the seams below were
measured on this one source model; once the GLB is built they are no
longer needed at runtime. Further edits belong in Blender (open the
--blend file), not in code.

Part list, pivots and materials: see tools/blender/README.md.
"""

import math
import sys
from collections import defaultdict

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

REF_LENGTH = 7.5

# ── Materials: source name → role ────────────────────────────────────────
MATERIAL_ROLES = {
    "Body_Color": "paint",
    "carbon_fiber": "carbon",
    "wipers_mateblack": "trim_black",
    "headlight_black": "trim_gloss_black",
    "headlight_steel": "metal_polished",
    "chrome": "chrome",
    "leather": "leather",
    "Agarre": "alcantara_red",
    "GT4SEATBADGE": "accent_orange",
    "Material": "glass",
    "Material.001": "lamp_head",       # headlamp lens
    "Material.002": "lamp_tail",       # rear LED strip (split into tail / reverse / indicator)
    "Material.004": "lamp_drl",
    "Material.005": "lamp_lens",       # clear rear lamp cover
    "blinkers": "lamp_indicator",
    "material_0": "decal_white",
    "mirrors": "mirror_glass",
    "plate": "plate",
    "screen": "screen",
    "tyre": "tyre",
    "BRAKE_Disk": "brake_disc",
    "caliper": "caliper",
}
TRANSPARENT_ROLES = {"glass", "lamp_head", "lamp_lens"}
# Lamp roles the rear LED strip is split into (lamp_indicator already exists).
LED_SEGMENT_ROLES = ("lamp_tail", "lamp_reverse", "lamp_indicator")

# ── Anchors (reference units; L first) ───────────────────────────────────
# Beam origins sit just ahead of the nose: a spotlight inside the housing
# would blast the chrome reflector at point-blank range and bloom over
# the whole front. Glow cards sit on the lens surface of each rear cluster.
ANCHORS = {
    "anchor_beam_L": (-1.05, 1.1, -3.85),
    "anchor_beam_R": (1.05, 1.1, -3.85),
    "anchor_rear_light": (0.0, 0.85, 4.15),  # behind the bumper: washes the floor, not the cabin
    "anchor_glow_indicator_L": (-1.36, 1.27, 3.22),
    "anchor_glow_indicator_R": (1.36, 1.27, 3.22),
    "anchor_glow_tail_L": (-1.18, 1.27, 3.45),
    "anchor_glow_tail_R": (1.18, 1.27, 3.45),
    "anchor_glow_reverse_L": (-0.98, 1.28, 3.53),
    "anchor_glow_reverse_R": (0.98, 1.28, 3.53),
}

DOOR_HINGE = (1.45, 0.47, -1.02)  # |x|, y, z in reference units


# ═════════════════════════════════════════════════════════════════════════
#  Scene preparation
# ═════════════════════════════════════════════════════════════════════════

def load_source(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.data.users > 1:
            o.data = o.data.copy()

    # Bake every transform into the vertices and flatten the hierarchy.
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.data.transform(mw)
        o.matrix_world = Matrix.Identity(4)
    for o in [o for o in bpy.data.objects if o.type != "MESH"]:
        bpy.data.objects.remove(o)

    # UV sets nothing samples: the third set is unused everywhere, the
    # second only by the carbon and leather normal maps. ~20 MB of file.
    for o in meshes:
        mat = o.data.materials[0].name if o.data.materials else ""
        keep = 2 if mat in ("carbon_fiber", "leather") else 1
        uvs = o.data.uv_layers
        while len(uvs) > keep:
            uvs.remove(uvs[-1])

    # Centre on X/Y, wheels on z = 0.
    lo = np.full(3, np.inf)
    hi = np.full(3, -np.inf)
    for o in meshes:
        co = vertex_array(o.data)
        lo = np.minimum(lo, co.min(0))
        hi = np.maximum(hi, co.max(0))
    shift = Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
    for o in meshes:
        o.data.transform(Matrix.Translation(shift))
    size = hi - lo
    length = float(size.max())
    print(f"[split] {len(meshes)} meshes, size {np.round(size, 3)} m")
    return meshes, length


def vertex_array(me):
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def rename_materials():
    for m in bpy.data.materials:
        role = MATERIAL_ROLES.get(m.name)
        if role:
            m.name = role
    base = bpy.data.materials["lamp_tail"]
    rev = base.copy()
    rev.name = "lamp_reverse"
    for m in bpy.data.materials:
        if m.name not in MATERIAL_ROLES.values() and m.name != "lamp_reverse":
            print(f"[split] warning: material without a role: {m.name}")


# ═════════════════════════════════════════════════════════════════════════
#  Per-mesh face data
# ═════════════════════════════════════════════════════════════════════════

class FaceData:
    """Face centroids, normals and island bounds of one mesh, in reference units."""

    def __init__(self, obj, k):
        me = obj.data
        self.obj = obj
        self.role = me.materials[0].name if len(me.materials) else ""
        nf = len(me.polygons)
        self.n = nf

        center = np.empty(nf * 3)
        me.polygons.foreach_get("center", center)
        normal = np.empty(nf * 3)
        me.polygons.foreach_get("normal", normal)
        self.c = to_ref(center.reshape(-1, 3), k)
        self.nrm = to_ref(normal.reshape(-1, 3), 1.0)

        mat_idx = np.empty(nf, dtype=np.int32)
        me.polygons.foreach_get("material_index", mat_idx)
        names = np.array([m.name if m else "" for m in me.materials] or [""])
        self.face_role = names[np.clip(mat_idx, 0, len(names) - 1)]

        # Islands: connected faces, with vertices at the same position
        # welded (the importer splits vertices along hard edges and UVs).
        co = to_ref(vertex_array(me), k)
        loops = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", loops)
        ls = np.empty(nf, dtype=np.int64)
        me.polygons.foreach_get("loop_start", ls)
        lt = np.empty(nf, dtype=np.int64)
        me.polygons.foreach_get("loop_total", lt)

        key = np.round(co, 4)
        _, weld = np.unique(key, axis=0, return_inverse=True)
        weld = weld.ravel()
        nxt = np.arange(len(loops)) + 1
        nxt[ls + lt - 1] = ls
        comp = components(weld.max() + 1, weld[loops], weld[loops[nxt]])
        face_island = comp[weld[loops[ls]]]
        _, self.island = np.unique(face_island, return_inverse=True)
        self.island = self.island.ravel()
        ni = self.island.max() + 1

        # Island bounds from the face corners.
        lc = co[loops]
        fmin = np.minimum.reduceat(lc, ls, axis=0)
        fmax = np.maximum.reduceat(lc, ls, axis=0)
        self.imin = np.full((ni, 3), np.inf)
        self.imax = np.full((ni, 3), -np.inf)
        np.minimum.at(self.imin, self.island, fmin)
        np.maximum.at(self.imax, self.island, fmax)
        self.fmin, self.fmax = fmin, fmax

    # Per-face views of island bounds
    def lo(self):
        return self.imin[self.island]

    def hi(self):
        return self.imax[self.island]


def to_ref(v, k):
    """Blender (x right, y forward, z up) → reference frame (x right, y up, z back)."""
    return np.stack([v[:, 0] * k, v[:, 2] * k, -v[:, 1] * k], axis=1)


def from_ref(r, k):
    x, y, z = r
    return Vector((x / k, -z / k, y / k))


def components(n, ea, eb):
    """Connected components of an undirected graph (label = smallest member)."""
    lab = np.arange(n)
    while True:
        old = lab.copy()
        la, lb = lab[ea], lab[eb]
        m = np.minimum(la, lb)
        np.minimum.at(lab, la, m)
        np.minimum.at(lab, lb, m)
        while True:
            jumped = lab[lab]
            if np.array_equal(jumped, lab):
                break
            lab = jumped
        if np.array_equal(lab, old):
            return lab


# ═════════════════════════════════════════════════════════════════════════
#  Rules
# ═════════════════════════════════════════════════════════════════════════

def lerp(a, b, t):
    return a + (b - a) * t


def side_of(x):
    return np.where(x < 0, "L", "R")


def inside(lo, hi, box_lo, box_hi):
    return np.all(lo >= np.array(box_lo), axis=1) & np.all(hi <= np.array(box_hi), axis=1)


def door_faces(fd):
    """Door skin and trim. The panel gaps don't split this model's meshes,
    so faces are cut along seams measured on it (the old runtime cutter)."""
    c = fd.c
    x, y, z = c[:, 0], c[:, 1], c[:, 2]
    ax = np.abs(x)
    paint = fd.face_role == "paint"
    glass = np.isin(fd.face_role, list(TRANSPARENT_ROLES))

    # Front seam: vertical, then slanting back towards the mirror.
    front = np.where(y < 1.1, -1.08, lerp(-1.08, -0.84, np.clip((y - 1.1) / 0.35, 0, 1)))
    # Rear seam: leans back as it rises into the side intake.
    rear = np.where(
        y < 0.7, 0.88,
        np.where(y < 1.0, lerp(0.88, 1.04, (y - 0.7) / 0.3), lerp(1.04, 1.08, np.clip((y - 1.0) / 0.45, 0, 1))),
    )
    return (
        (ax >= 1.02) & (y >= 0.47) & (y <= 1.72)   # door zone, below the roof
        & ~glass                                     # windows go whole (see classify)
        & ~((y > 1.62) & (ax < 1.3))                 # A-pillar / roof rail
        & ~(~paint & (ax < 1.05))                    # cabin trim
        # Every corner between the seams, not just the centroid: long
        # sill triangles that straddle a gap stay on the body.
        & (fd.fmin[:, 2] > front - 0.03) & (fd.fmax[:, 2] < rear + 0.03)
    )


def classify(fd, hubs):
    """Returns (part name per face, material override per face or '')."""
    part = np.full(fd.n, "", dtype=object)
    over = np.full(fd.n, "", dtype=object)
    free = lambda: part == ""
    role = fd.face_role
    c = fd.c
    lo, hi = fd.lo(), fd.hi()
    ic = (lo + hi) / 2           # island centre, per face
    isz = hi - lo                # island size, per face
    side = side_of(ic[:, 0])
    face_side = side_of(c[:, 0])
    one_side = np.sign(lo[:, 0]) == np.sign(hi[:, 0])
    inner_x = np.minimum(np.abs(lo[:, 0]), np.abs(hi[:, 0]))
    width = isz[:, 0]

    def take(mask, name):
        m = mask & free()
        if np.any(m):
            part[m] = name if isinstance(name, str) else name[m]

    def sided(prefix, sides):
        return np.char.add(prefix, sides.astype(str)).astype(object)

    # ── Wheels: rotating parts are concentric with the hub; calipers sit
    #    off-centre on the disc and steer without spinning.
    for h in hubs:
        r = h["radius"]
        if fd.role == "tyre":
            take(np.linalg.norm(c - h["center"], axis=1) < r * 1.2, f"wheel_{h['tag']}")
            continue
        caliper = role == "caliper"
        in_disc = np.hypot(ic[:, 1] - h["center"][1], ic[:, 2] - h["center"][2]) < r * np.where(caliper, 0.85, 0.5)
        fits = (np.maximum(isz[:, 1], isz[:, 2]) < r * 2.05) & (isz[:, 0] < r * 1.2)
        near_axle = np.abs(ic[:, 0] - h["center"][0]) < h["half_width"] + r * 0.6
        hit = in_disc & fits & near_axle & (role != "paint")
        take(hit & caliper, f"caliper_{h['tag']}")
        take(hit & ~caliper, f"wheel_{h['tag']}")

    # ── Lamps: the lit segments, by material, split per side
    if fd.role in ("lamp_indicator", "lamp_drl", "lamp_head"):
        take(np.ones(fd.n, bool), sided("headlamp_", face_side))
    if fd.role == "lamp_tail":
        # The rear LED strip: inner third reverse, middle tail / brake,
        # outer (rear-facing and the corner wrap) indicator.
        ax = np.abs(c[:, 0])
        over[:] = np.where(ax < 0.97, "lamp_reverse", np.where(ax > 1.12, "lamp_indicator", "lamp_tail"))
        take(np.ones(fd.n, bool), sided("taillamp_", face_side))
    # Housings, reflectors and lenses: whole islands inside each cluster.
    not_body = ~np.isin(role, ["paint", "carbon"])
    take(not_body & one_side & inside(lo, hi, (-9, 0.9, -3.3), (9, 1.42, -2.3)), sided("headlamp_", side))
    take(not_body & one_side & inside(lo, hi, (-9, 1.1, 2.65), (9, 1.5, 3.6)), sided("taillamp_", side))

    # ── Mirrors: cap, stalk and glass (parented to the doors later)
    mirror = one_side & (np.abs(ic[:, 0]) > 1.3) & (inner_x > 1.15) \
        & (ic[:, 1] > 1.2) & (ic[:, 1] < 1.8) & (ic[:, 2] > -0.8) & (ic[:, 2] < -0.15)
    take(mirror & np.isin(role, ["carbon", "mirror_glass"]), sided("mirror_", side))

    # ── Doors. Each side window is its own glass island; the skin and
    #    trim are cut per face along the measured panel gaps.
    take((role == "glass") & one_side & (inner_x > 0.95) & (lo[:, 1] > 1.3)
         & (lo[:, 2] > -1.2) & (hi[:, 2] < 1.2), sided("door_", side))
    if not fd.role.startswith("lamp_"):
        take(door_faces(fd), sided("door_", face_side))

    # ── Plates
    take(role == "plate", np.where(c[:, 2] < 0, "plate_front", "plate_rear").astype(object))

    # ── Panels (whole islands)
    carbon = role == "carbon"
    take(carbon & (lo[:, 2] > 2.84) & (hi[:, 1] < 0.76), "diffuser")
    take((lo[:, 2] > 2.84) & (lo[:, 1] > 1.24) & (np.abs(ic[:, 0]) < 1.3), "wing")
    # Rear hatch: paint frame, glass and lining, everything full-width
    # that reaches from the roof down to the top of the hatch.
    take((np.abs(ic[:, 0]) < 0.2) & (width > 1.5) & (lo[:, 1] > 1.3) & (hi[:, 1] > 1.9)
         & (lo[:, 2] > 1.3) & (hi[:, 2] < 3.5), "rear_hatch")
    # Bonnet: one carbon panel from the bumper to the windscreen.
    take(carbon & (np.abs(ic[:, 0]) < 0.2) & (width > 1.8) & (lo[:, 1] > 0.9)
         & (lo[:, 2] > -3.5) & (hi[:, 2] < -0.9), "bonnet")
    take(carbon & one_side & (inner_x > 1.2) & (lo[:, 2] > 0.5) & (hi[:, 2] < 1.8) & (hi[:, 1] < 1.3),
         sided("side_intake_", side))
    take((hi[:, 2] < -2.25) & (hi[:, 1] < 1.22), "front_bumper")
    take((lo[:, 2] > 2.42) & (hi[:, 1] < 1.30), "rear_bumper")

    # ── Everything else, by material and place
    take(role == "paint", "shell")
    take(np.isin(role, ["glass"]), "glass")
    cabin = (np.abs(ic[:, 0]) < 1.15) & (ic[:, 1] > 0.25) & (ic[:, 1] < 2.05) & (ic[:, 2] > -1.75) & (ic[:, 2] < 1.55)
    take(cabin, "interior")
    take(np.ones(fd.n, bool), "chassis")
    return part, over


def find_hubs(faces):
    hubs = []
    for fd in faces:
        if fd.role != "tyre":
            continue
        lo, hi = fd.imin.min(0), fd.imax.max(0)
        size = hi - lo
        center = (lo + hi) / 2
        tag = ("F" if center[2] < 0 else "R") + ("L" if center[0] < 0 else "R")
        hubs.append({"tag": tag, "center": center, "radius": max(size[1], size[2]) / 2, "half_width": size[0] / 2})
    hubs.sort(key=lambda h: h["tag"])
    print("[split] hubs:", [(h["tag"], np.round(h["center"], 3).tolist(), round(h["radius"], 3)) for h in hubs])
    assert len(hubs) == 4, "expected four tyres"
    return hubs


# ═════════════════════════════════════════════════════════════════════════
#  Building parts
# ═════════════════════════════════════════════════════════════════════════

def material_slot(me, name):
    for i, m in enumerate(me.materials):
        if m and m.name == name:
            return i
    me.materials.append(bpy.data.materials[name])
    return len(me.materials) - 1


def split_object(fd, part, over):
    """Returns {part name: new object} holding that part's faces of fd.obj."""
    obj, me = fd.obj, fd.obj.data
    if np.any(over != ""):
        idx = np.empty(fd.n, dtype=np.int32)
        me.polygons.foreach_get("material_index", idx)
        for name in np.unique(over[over != ""]):
            idx[over == name] = material_slot(me, name)
        me.polygons.foreach_set("material_index", idx)
        me.update()

    names = np.unique(part)
    out = {}
    for name in names:
        if len(names) == 1:
            piece = obj
        else:
            piece = obj.copy()
            piece.data = me.copy()
            bpy.context.scene.collection.objects.link(piece)
            bm = bmesh.new()
            bm.from_mesh(piece.data)
            bm.faces.ensure_lookup_table()
            drop = [f for f, p in zip(bm.faces, part) if p != name]
            bmesh.ops.delete(bm, geom=drop, context="FACES")
            bm.to_mesh(piece.data)
            bm.free()
        out[name] = piece
    if len(names) > 1:
        bpy.data.objects.remove(obj)
    return out


def join(objs, name):
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, object=objs[0]):
            bpy.ops.object.join()
    o = objs[0]
    o.name = name
    o.data.name = f"{name}_mesh"
    # Drop material slots no face uses (joined pieces carry their sources' slots).
    used = np.zeros(len(o.data.materials), bool)
    idx = np.empty(len(o.data.polygons), dtype=np.int32)
    o.data.polygons.foreach_get("material_index", idx)
    used[np.unique(idx)] = True
    for i in reversed(range(len(used))):
        if not used[i]:
            o.data.materials.pop(index=i)
    return o


def bounds(o):
    co = vertex_array(o.data)
    return Vector(co.min(0)), Vector(co.max(0))


def pivot_for(name, o, k):
    """Each part's origin at the point it mounts to the car (Blender coordinates)."""
    lo, hi = bounds(o)
    mid = (lo + hi) / 2
    inner_x = hi.x if mid.x < 0 else lo.x          # edge nearest the centreline
    if name.startswith("door_"):
        x, y, z = DOOR_HINGE
        return from_ref((-x if name.endswith("_L") else x, y, z), k)
    if name.startswith(("wheel_", "caliper_")):
        return None  # set from the hub
    if name.startswith("mirror_"):
        return Vector((inner_x, mid.y, lo.z))       # base of the stalk
    if name.startswith("side_intake_"):
        return Vector((inner_x, mid.y, mid.z))
    if name.startswith("headlamp_"):
        return Vector((mid.x, lo.y, mid.z))          # back of the housing
    if name.startswith("taillamp_"):
        return Vector((mid.x, hi.y, mid.z))          # front of the housing
    if name == "front_bumper":
        return Vector((0, lo.y, mid.z))
    if name == "rear_bumper":
        return Vector((0, hi.y, mid.z))
    if name == "diffuser":
        return Vector((0, hi.y, hi.z))
    if name == "bonnet":
        return Vector((0, lo.y, hi.z))               # hinge at the windscreen end
    if name == "rear_hatch":
        return Vector((0, hi.y, hi.z))               # hinge at the roof end
    if name == "wing":
        return Vector((0, mid.y, lo.z))              # foot of the pylons
    if name.startswith("plate_"):
        return Vector((0, hi.y if name == "plate_front" else lo.y, mid.z))
    return Vector((0, 0, 0))                         # shell, glass, interior, chassis


def set_origin(o, p):
    o.data.transform(Matrix.Translation(-p))
    o.location = p


# ═════════════════════════════════════════════════════════════════════════

def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    src, dst = argv[0], argv[1]
    blend = argv[argv.index("--blend") + 1] if "--blend" in argv else None

    meshes, length = load_source(src)
    k = REF_LENGTH / length
    rename_materials()

    faces = [FaceData(o, k) for o in meshes]
    hubs = find_hubs(faces)

    pieces = defaultdict(list)
    for fd in faces:
        part, over = classify(fd, hubs)
        for name, obj in split_object(fd, part, over).items():
            pieces[name].append(obj)

    parts = {name: join(objs, name) for name, objs in sorted(pieces.items())}

    for name, o in parts.items():
        if name.startswith(("wheel_", "caliper_")):
            hub = next(h for h in hubs if name.endswith(h["tag"]))
            set_origin(o, from_ref(hub["center"], k))
        else:
            set_origin(o, pivot_for(name, o, k))

    # Mirrors swing with their doors.
    bpy.context.view_layer.update()
    for s in ("L", "R"):
        m, d = parts.get(f"mirror_{s}"), parts.get(f"door_{s}")
        if m and d:
            m.parent = d
            m.matrix_parent_inverse = d.matrix_world.inverted()

    for name, r in ANCHORS.items():
        e = bpy.data.objects.new(name, None)
        e.empty_display_type = "SPHERE"
        e.empty_display_size = 0.05
        e.location = from_ref(r, k)
        bpy.context.scene.collection.objects.link(e)

    bpy.data.orphans_purge(do_recursive=True)

    print("[split] parts:")
    for name, o in parts.items():
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        mats = [m.name for m in o.data.materials]
        print(f"   {name:18} tris={tris:8}  pivot={tuple(round(v, 3) for v in o.location)}  mats={mats}")

    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_yup=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
    print(f"[split] wrote {dst}")


main()
