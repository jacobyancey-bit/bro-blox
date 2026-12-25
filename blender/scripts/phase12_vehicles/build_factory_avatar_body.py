"""
Hearth & Beam - avatar body factory (commercial.avatar line; golden rule G1, night backlog "avatar_body").

Kids game: smooth, neutral, non-anatomical mannequin parts that make the avatar fully customizable. Every part is
lofted from _shared/avatar_body.py key sections (monotone-cubic, so no bulges), ends on fixed SEAM rings (same centre,
radii, vertex count and skin weights on both sides), carries ONE skin material (Mat_Avatar_Skin, the existing recolor
slot) and is skinned to the UAL1 bone names the animation library already drives. The shoulder and hip are domed
sockets tucked into the torso/pelvis. Fit cages (base/mid/outer) give clothing factories a shell to conform to.

Products (ids generated from avatar_standards.json; every id is listed in the ID TABLE comment at the end):
  ava_<class>_<part>      class = classic_a | classic_b | petite | kid; part = head, neck, torso, pelvis,
                          upperarm/forearm/thigh/shin/foot _l/_r, hand_<mitten|four|five>_l/_r
  ava_cage_<class>_<layer> layer = base | mid | outer
  ava_body_<class>        assembled preview (four-finger hands) for the self-check loop
  ava_ear_round, ava_ear_pointed
Frame: feet, +Z up, origin on the floor between the feet, character faces -Y (glTF +Z); its left is +X.
"""

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.append(os.path.join(SCRIPT_DIR, "..", "_shared"))

import bmesh  # noqa: E402
import bpy  # noqa: E402

from hb_helpers import reset_scene, add_empty, parent_to  # noqa: E402
# --- PHASE12 CONTRACT (managed by scripts/wire_phase12_contracts.py) ---
from phase12_contract import export_glb, finish, make_mat, connect_between, add_mount, run_builders  # noqa: E402,F811
# --- END PHASE12 CONTRACT ---
from phase12_contract import write_product_sheet, cli_target  # noqa: E402
import avatar_body as AB  # noqa: E402

FACTORY = "avatar_body"
S = AB.spec()
CLASSES = AB.classes()
LAYERS = [k for k in S["fit_cages"] if not k.startswith("_")]
EARS = [k for k in S["ears"] if not k.startswith("_")]
CAGE_RGB = {"base": (0.55, 0.75, 0.95), "mid": (0.6, 0.9, 0.65), "outer": (0.95, 0.8, 0.5)}


def _products():
    out = {}
    for c in CLASSES:
        for p in AB.part_ids():
            out[f"ava_{c}_{p}"] = ("part", c, p)
        for layer in LAYERS:
            out[f"ava_cage_{c}_{layer}"] = ("cage", c, layer)
        out[f"ava_body_{c}"] = ("body", c, None)
    for e in EARS:
        out[f"ava_ear_{e}"] = ("ear", "classic_a", e)
    return out


PRODUCTS = _products()


# ---------------------------------------------------------------------------- mesh builders
def _skin():
    m = bpy.data.materials.get(S["skin_material"])
    return m or make_mat(S["skin_material"], (*S["skin_default_rgb"], 1), roughness=0.55)


def _rings_for(p, ring, offset=0.0, per_span=8):
    """Dense rings (+ dome caps) for one part. Returns [(points, t)], start_closed, end_closed."""
    dense = AB.sample(p, per_span)
    rings = [(AB.ring_points(s["c"], s["axis"], s["rx"] + offset, s["ry"] + offset, s["n"], ring, s["up"]), s["t"]) for s in dense]
    caps = {}
    for which, s, sign in (("cap_start", dense[0], -1), ("cap_end", dense[-1], 1)):
        cap = p[which]
        if cap == "open" or cap is None:
            # seam end: the ring stays exactly the shared seam ring; a shallow plug dome recessed INTO the part closes
            # it (closed solid, no see-through tube on its own, hidden inside the body when parts are assembled)
            cap = ("dome", -0.35 * min(s["rx"], s["ry"]))
        L = (cap[1] if isinstance(cap, tuple) else max(s["rx"], s["ry"]) * 0.9) + offset * (1 if (not isinstance(cap, tuple) or cap[1] > 0) else 0)
        ax = tuple(sign * a for a in s["axis"])
        steps = 6
        cr = []
        for i in range(1, steps):
            ph = math.pi / 2 * i / steps
            c = tuple(s["c"][q] + ax[q] * L * math.sin(ph) for q in range(3))
            k = math.cos(ph)
            cr.append(AB.ring_points(c, s["axis"], (s["rx"] + offset) * k, (s["ry"] + offset) * k, s["n"], ring, s["up"]))
        pole = tuple(s["c"][q] + ax[q] * L for q in range(3))
        caps[which] = (cr, pole, L < 0)                              # L < 0 = plug recessed inward along -ax
    return rings, caps


def loft(name, p, mat, ring=None, offset=0.0, per_span=8):
    """Mesh object for a part; vertex groups hold the skin weights (seam rings get the shared 50/50 weights)."""
    ring = ring or S["seam"]["ring_verts"]
    rings, caps = _rings_for(p, ring, offset, per_span)
    bm = bmesh.new()
    wts = []                                                   # per-vertex weight dicts, in creation order

    def add_ring(pts, w):
        vs = [bm.verts.new(q) for q in pts]
        wts.extend([w] * len(vs))
        return vs

    def bridge(a, b):
        for k in range(ring):
            bm.faces.new([a[k], a[(k + 1) % ring], b[(k + 1) % ring], b[k]])

    body = [add_ring(pts, AB.weight_at(p, t)) for pts, t in rings]
    for a, b in zip(body, body[1:]):
        bridge(a, b)
    for which, edge, t in (("cap_start", body[0], 0.0), ("cap_end", body[-1], 1.0)):
        if which not in caps:
            continue
        cr, pole, plug = caps[which]
        w = AB.weight_at(p, t)
        prev = add_ring([v.co.copy() for v in edge], w) if plug else edge   # plug = own shell: seam normals stay on the wall
        for pts in cr:
            cur = add_ring(pts, w)
            bridge(prev, cur) if which == "cap_end" else bridge(cur, prev)
            prev = cur
        pv = bm.verts.new(pole)
        wts.append(w)
        for k in range(ring):
            f = [prev[k], prev[(k + 1) % ring], pv]
            bm.faces.new(f if which == "cap_end" else list(reversed(f)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(mat)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    for i, w in enumerate(wts):
        for bone, val in w.items():
            vg = ob.vertex_groups.get(bone) or ob.vertex_groups.new(name=bone)
            vg.add([i], val, "REPLACE")
    return ob


def capsule(name, p0, p1, r, mat, bone, ring=20):
    d = tuple(p1[i] - p0[i] for i in range(3))
    sec0 = AB._sec(p0, d, r, r * 0.92)
    mid = tuple(p0[i] + d[i] * 0.5 for i in range(3))
    sec1 = AB._sec(mid, d, r * 0.97, r * 0.9)
    sec2 = AB._sec(p1, d, r * 0.85, r * 0.8)
    p = {"sections": [sec0, sec1, sec2], "cap_start": ("dome", r * 0.9), "cap_end": ("dome", r * 0.85),
         "weights": [(0.0, {bone: 1.0}), (1.0, {bone: 1.0})]}
    return loft(name, p, mat, ring=ring, per_span=4)


def sole(name, sl, mat, bone, ring=32):
    cx, cy, cz = sl["c"]
    L, w, h = sl["len"], sl["w"], sl["h"]
    fwd = (0, -1, 0)
    keys = [(0.5, 0.62, 0.85), (0.25, 0.9, 1.0), (-0.1, 1.0, 0.92), (-0.38, 0.94, 0.72)]   # heel -> toe
    secs = [AB._sec((cx, cy + L * f, cz - h / 2 * (1 - hz)), fwd, w / 2 * k, h / 2 * hz, 3.0, up=(0, 0, 1)) for f, k, hz in keys]
    p = {"sections": secs, "cap_start": ("dome", L * 0.1), "cap_end": ("dome", L * 0.12),
         "weights": [(0.0, {bone: 1.0}), (1.0, {bone: 1.0})]}
    return loft(name, p, mat, ring=ring, per_span=5)


def part_objects(cls, pid, mat, offset=0.0, ring=None):
    p = AB.part(cls, pid)
    objs = [loft(f"Body_{pid}", p, mat, ring=ring, offset=offset)]
    ex = p.get("extras", {})
    if offset:
        return objs, p
    if "sole" in ex:
        objs.append(sole(f"Body_{pid}_Sole", ex["sole"], mat, p["bone"]))
    for i, f in enumerate(ex.get("fingers", [])):
        objs.append(capsule(f"Body_{pid}_{'Thumb' if f.get('thumb') else f'Finger{i}'}", f["p0"], f["p1"], f["r"], mat, p["bone"]))
    return objs, p


def armature(cls, root):
    F = AB.frame(cls)
    J, hh = F["joints"], F["hh"]
    tails = {"pelvis": "spine_01", "spine_01": "spine_02", "spine_02": "spine_03", "spine_03": "neck_01", "neck_01": "Head"}
    for s in ("l", "r"):
        tails.update({f"clavicle_{s}": f"upperarm_{s}", f"upperarm_{s}": f"lowerarm_{s}", f"lowerarm_{s}": f"hand_{s}",
                      f"thigh_{s}": f"calf_{s}", f"calf_{s}": f"foot_{s}", f"foot_{s}": f"ball_{s}"})
    arm_d = bpy.data.armatures.new("Skeleton_UAL")
    ob = bpy.data.objects.new("Skeleton_UAL", arm_d)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for b in S["bones"]:
        if b.startswith("_"):
            continue
        e = arm_d.edit_bones.new(b)
        e.head = J[b]
        if b in tails:
            e.tail = J[tails[b]]
        elif b == "Head":
            e.tail = (J[b][0], J[b][1], J[b][2] + 0.6 * hh)
        elif b.startswith("hand_"):
            s = b[-1]
            d = F["arm_dir"][s]
            e.tail = tuple(J[b][i] + d[i] * F["L"]["hand"] * 0.6 for i in range(3))
        else:                                                  # ball_l/r
            e.tail = (J[b][0], J[b][1] - 0.15 * hh, J[b][2])
        eb[b] = e
    for b, parent in S["bones"].items():
        if not b.startswith("_") and parent:
            eb[b].parent = eb[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    parent_to(ob, root)
    return ob


def skin_to(objs, arm):
    for o in objs:
        o.parent = arm
        m = o.modifiers.new("Armature", "ARMATURE")
        m.object = arm


# ---------------------------------------------------------------------------- products
def build(aid):
    kind, cls, what = PRODUCTS[aid]
    reset_scene()
    root = add_empty(aid, (0, 0, 0))
    skin = _skin()
    F = AB.frame(cls)
    arm = armature(cls, root)
    objs, sheet = [], {"factory": FACTORY, "class": cls, "skin_material": S["skin_material"], "kind": kind}
    if kind == "part":
        objs, p = part_objects(cls, what, skin)
        sheet.update({"part": what, "bone": p["bone"], "seams": p["seams"],
                      "seam_rings": {n: {"c": [round(x, 5) for x in F["seams"][n]["c"]], "rx": round(F["seams"][n]["rx"], 5),
                                         "ry": round(F["seams"][n]["ry"], 5), "verts": F["ring"]} for n in p["seams"]}})
        for k, v in p.get("extras", {}).items():
            if k.endswith("socket") or k.endswith("sockets"):
                sheet[k] = v
        if what.startswith("hand"):
            sk = p["extras"]["socket_hand"]
            objs.append(add_empty(f"Socket_Hand_{what[-1].upper()}", sk))
    elif kind == "body":
        for pid in AB.part_ids():
            if pid.startswith("hand_") and "_four_" not in pid:
                continue
            o, _ = part_objects(cls, pid, skin)
            objs += o
        sheet.update({"parts": [p for p in AB.part_ids() if not (p.startswith("hand_") and "_four_" not in p)],
                      "height_ft": F["H"], "heads": S["classes"][cls]["heads"]})
    elif kind == "cage":
        cg = AB.cage(what)
        mat = make_mat(f"Cage_{what}", (*CAGE_RGB[what], 1), roughness=0.7)
        covered = []
        for pid in AB.part_ids():
            if pid.rsplit("_", 1)[0] in cg["covers"] or pid in cg["covers"]:
                p = AB.part(cls, pid)
                p = dict(p, cap_start=p["cap_start"] if p["cap_start"] != "open" else ("dome", 0.02),
                         cap_end=p["cap_end"] if p["cap_end"] not in ("open", "closed_into_sole") else ("dome", 0.02))
                objs.append(loft(f"Cage_{what}_{pid}", p, mat, ring=24, offset=cg["offset_ft"], per_span=5))
                covered.append(pid)
        sheet.update({"layer": what, "offset_in": S["fit_cages"][what]["offset_in"], "thickness_in": S["fit_cages"][what]["thickness_in"],
                      "covers": covered})
    elif kind == "ear":
        e = S["ears"][what]
        hh = F["hh"]
        h, w = e["h"] * hh, e["w"] * hh
        secs = [AB._sec((0, 0, 0), (1, 0, 0), h * 0.32, w * 0.36), AB._sec((0.03 * hh, 0, 0), (1, 0, 0), h / 2, w / 2, 2.2),
                AB._sec((0.06 * hh, 0, 0), (1, 0, 0), h * 0.46, w * 0.44, 2.2)]
        p = {"sections": secs, "cap_start": ("dome", 0.02 * hh), "cap_end": ("dome", 0.03 * hh),
             "weights": [(0.0, {"Head": 1.0}), (1.0, {"Head": 1.0})]}
        ob = loft("Ear", p, skin, ring=32, per_span=6)
        if e["tip"]:
            for v in ob.data.vertices:
                if v.co.z > 0:
                    v.co.z *= 1 + e["tip"] * (v.co.z / (h / 2)) ** 2
        objs = [ob]
        sheet.update({"ear": what, "fits": "head ear_sockets (all classes, scaled by head height)"})
    skin_to([o for o in objs if o.type == "MESH"], arm)
    for o in objs:
        if o.type != "MESH":
            parent_to(o, root)
    # collider: bounds of what was built
    xs = [(o.matrix_world @ v.co) for o in objs if o.type == "MESH" for v in o.data.vertices]
    lo = [min(p[i] for p in xs) for i in range(3)]
    hi = [max(p[i] for p in xs) for i in range(3)]
    size = tuple(max(0.01, hi[i] - lo[i]) for i in range(3))
    center = tuple((hi[i] + lo[i]) / 2 for i in range(3))
    finish(root, aid, size, center)
    sheet["bbox_ft"] = [round(x, 4) for x in size]
    sheet["standards"] = ["assets/standards/avatar_standards.json (head-height proportions, UAL1 bones, seam rings, fit cages)"]
    write_product_sheet(aid, sheet)


def _builder(aid):
    fn = lambda: build(aid)  # noqa: E731
    fn.__name__ = f"build_{aid}"
    return fn


def main():
    want, _ = cli_target()
    ids = [want] if want in PRODUCTS else sorted(PRODUCTS)      # single-asset mode builds only the target (P4)
    run_builders([_builder(a) for a in ids])
    print(f"[plant] {FACTORY}: built {len(ids)} of {len(PRODUCTS)} avatar parts.")


if __name__ == "__main__":
    main()


# ID TABLE (generated from avatar_standards.json; keeps every product id literal so the plant can trace it):
#   "ava_classic_a_head", "ava_classic_a_neck", "ava_classic_a_torso", "ava_classic_a_pelvis", "ava_classic_a_upperarm_l"
#   "ava_classic_a_forearm_l", "ava_classic_a_thigh_l", "ava_classic_a_shin_l", "ava_classic_a_foot_l", "ava_classic_a_hand_mitten_l"
#   "ava_classic_a_hand_four_l", "ava_classic_a_hand_five_l", "ava_classic_a_upperarm_r", "ava_classic_a_forearm_r"
#   "ava_classic_a_thigh_r", "ava_classic_a_shin_r", "ava_classic_a_foot_r", "ava_classic_a_hand_mitten_r"
#   "ava_classic_a_hand_four_r", "ava_classic_a_hand_five_r", "ava_classic_b_head", "ava_classic_b_neck", "ava_classic_b_torso"
#   "ava_classic_b_pelvis", "ava_classic_b_upperarm_l", "ava_classic_b_forearm_l", "ava_classic_b_thigh_l"
#   "ava_classic_b_shin_l", "ava_classic_b_foot_l", "ava_classic_b_hand_mitten_l", "ava_classic_b_hand_four_l"
#   "ava_classic_b_hand_five_l", "ava_classic_b_upperarm_r", "ava_classic_b_forearm_r", "ava_classic_b_thigh_r"
#   "ava_classic_b_shin_r", "ava_classic_b_foot_r", "ava_classic_b_hand_mitten_r", "ava_classic_b_hand_four_r"
#   "ava_classic_b_hand_five_r", "ava_petite_head", "ava_petite_neck", "ava_petite_torso", "ava_petite_pelvis"
#   "ava_petite_upperarm_l", "ava_petite_forearm_l", "ava_petite_thigh_l", "ava_petite_shin_l", "ava_petite_foot_l"
#   "ava_petite_hand_mitten_l", "ava_petite_hand_four_l", "ava_petite_hand_five_l", "ava_petite_upperarm_r"
#   "ava_petite_forearm_r", "ava_petite_thigh_r", "ava_petite_shin_r", "ava_petite_foot_r", "ava_petite_hand_mitten_r"
#   "ava_petite_hand_four_r", "ava_petite_hand_five_r", "ava_kid_head", "ava_kid_neck", "ava_kid_torso", "ava_kid_pelvis"
#   "ava_kid_upperarm_l", "ava_kid_forearm_l", "ava_kid_thigh_l", "ava_kid_shin_l", "ava_kid_foot_l", "ava_kid_hand_mitten_l"
#   "ava_kid_hand_four_l", "ava_kid_hand_five_l", "ava_kid_upperarm_r", "ava_kid_forearm_r", "ava_kid_thigh_r"
#   "ava_kid_shin_r", "ava_kid_foot_r", "ava_kid_hand_mitten_r", "ava_kid_hand_four_r", "ava_kid_hand_five_r"
#   "ava_cage_classic_a_base", "ava_cage_classic_a_mid", "ava_cage_classic_a_outer", "ava_cage_classic_b_base"
#   "ava_cage_classic_b_mid", "ava_cage_classic_b_outer", "ava_cage_petite_base", "ava_cage_petite_mid", "ava_cage_petite_outer"
#   "ava_cage_kid_base", "ava_cage_kid_mid", "ava_cage_kid_outer", "ava_body_classic_a", "ava_body_classic_b"
#   "ava_body_petite", "ava_body_kid", "ava_ear_round", "ava_ear_pointed"
