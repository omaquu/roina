"""List and call self-contained Blood modules with JSON. No game or display required."""
import argparse
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

import blood

API = blood.SRC / "api"


def number(default, low, high, description, kind="number"):
    return {"type": kind, "default": default, "minimum": low, "maximum": high,
            "description": description}


# The field order here is also the argument and result order of each wrapper.
ATLAS_INPUTS = {
    "eye_x": number(3, -64, 64, "Eye X in metres"),
    "eye_y": number(1.9, 0, 10000, "Eye height above sea level in metres"),
    "eye_z": number(5, -32, 32, "Eye Z in metres"),
    "patch": number(118, 0, 167, "Row-major patch ID, levels start at 0, 8 and 40", "integer"),
}
EFFECTS = {
    "fresnel": {
        "source": "native/modules/fresnel/rim.blood",
        "description": "Fresnel rim highlight at a surface point. Use rim_glsl for the GPU.",
        "inputs": {
            "cosine": number(0.5, -1, 1, "Dot product of unit normal and direction to eye"),
            "power": number(2.8, 0, 32, "Higher values narrow the rim"),
            "intensity": number(1.3, 0, 32, "Linear rim strength"),
        },
        "outputs": {"gain": "Linear multiplier applied to the rim colour"},
    },
    "dissolve": {
        "source": "native/modules/dissolve/cutout.blood",
        "description": "Repeatable noise dissolve with a luminous surviving edge. Use dissolve_glsl for the GPU.",
        "inputs": {
            "u": number(0.25, -10000, 10000, "Horizontal texture coordinate, repeating"),
            "v": number(0.5, -10000, 10000, "Vertical texture coordinate, repeating"),
            "threshold": number(0.5, 0, 1, "0 keeps all pixels, 1 removes all"),
            "width": number(0.1, 0, 1, "Edge width in noise units"),
        },
        "outputs": {"mask": "Noise from 0 to 1", "visible": "0 discarded or 1 kept", "edge": "Linear edge gain"},
    },
    "vortex": {
        "source": "native/modules/vortex/gate.blood",
        "description": "Sample the spiral portal profile for a spark or tunnel. Use vortex_glsl for the GPU.",
        "inputs": {
            "depth": number(0.5, 0, 1, "0 at mouth, 1 at centre"),
            "twist": number(2.0, -16, 16, "Signed twist coefficient"),
            "radius": number(1.65, 0.001, 10000, "Portal radius in metres"),
        },
        "outputs": {"radius_m": "Local ring radius", "axial_m": "Distance behind mouth", "angle_rad": "Angular offset"},
    },
}

WOBBLE_REF = "e0d4f9c363c3f3f4b617d8ed5cc71d0ea4950ecf"
EFFECTS_REF = "7fed1ab6d3352e03a2fd4d4890074145889b2e53"


# Public call names are distinct from the composable game.json packages.
EFFECT_PACKS = {
    "wobble": "wobble/wobble.blood",
    "combat": "fxcombat/combat.blood", "magic": "fxmagic/magic.blood",
    **dict.fromkeys(("camera", "color", "rendering"), "fxoptics/optics.blood"),
    **dict.fromkeys(("particles", "environment", "materials", "tools"), "fxworld/world_fx.blood"),
}
INDEX = json.loads((API / "effects.json").read_text(encoding="utf-8"))
for slot, entry in enumerate(INDEX, start=1):
    effect = entry["module"]
    if effect in ("fresnel", "dissolve", "vortex"):
        EFFECTS[effect].update(manifest=[effect], slot=slot)
        continue
    if not re.fullmatch(r"[a-z][a-z0-9-]*", effect) or effect in EFFECTS:
        raise ValueError(f"Invalid effect ID {effect}")
    source = EFFECT_PACKS[entry["category"]]
    EFFECTS[effect] = {
        "source": "native/modules/" + source,
        "manifest": ["fxbase", source.split("/")[0]],
        "slot": slot,
        "function": "fx_" + effect.replace("-", "_"),
        "description": entry["description"] + ". Sample the procedural preview in display RGB.",
        "inputs": {
            "x": number(0.13, -2, 2, "Horizontal position in half-heights from centre"),
            "y": number(0.16, -1, 1, "Vertical position in half-heights, up positive"),
            "seconds": number(1, 0, 3600, "Local playback time in seconds"),
            "strength": number(0.85, 0, 1, "Effect parameter from minimum to maximum"),
        },
        "outputs": {"red": "Display R [0,1]", "green": "Display G [0,1]", "blue": "Display B [0,1]"},
    }


def find_effects(query, ready):
    terms = query.casefold().split()
    results = []
    for item in INDEX:
        name = item["module"]
        spec = EFFECTS[name]
        fields = [item["id"], item["category"], name, *item["tags"]]
        text = " ".join(fields).casefold()
        if not all(term in text for term in terms):
            continue
        upstream = (f"https://github.com/dxu/wobble-fx/tree/{WOBBLE_REF}/{item['id']}"
                    if item["category"] == "wobble" else
                    f"https://github.com/csdjk/GameDev-AI/tree/{EFFECTS_REF}/skills/{item['id']}")
        row = dict(item, status="blood", source=spec["source"], manifest=spec["manifest"],
                   slot=spec["slot"], sample="spectrum" if "function" in spec else "arcana",
                   upstream=upstream,
                   example=["python3", "tools/modules.py", "call", name, "{}"])
        if "function" in spec:
            row["function"] = spec["function"]
        results.append(row)
    return sorted(results, key=lambda row: row["id"])


MODULES = {
    **EFFECTS,
    "bloodlathe": {
        "source": "native/modules/bloodlathe/rig.blood",
        "description": "Choose a Bloodlathe far.json atlas frame. For animated GLB use roina lathe inspect and roina new --lathe.",
        "inputs": {
            "time": number(0, 0, 86400, "Elapsed seconds"),
            "seconds": number(1, .001, 3600, "Move duration in seconds"),
            "yaw": number(0, -10000, 10000, "Camera radians from forward towards the actor's left"),
            "sides": number(32, 1, 8192, "View rows", "integer"),
            "shots": number(8, 1, 8192, "Frames per row", "integer"),
            "loops": number(1, 0, 1, "Wrap at the end", "integer"),
        },
        "outputs": {"row": "View index", "column": "Frame index", "phase": "Normalized time"},
    },
    "dispatch": {
        "source": "native/modules/streaming/dispatch_plan.blood",
        "description": "Estimate how many CPU terrain jobs to start with measured lane and owner costs.",
        "inputs": {
            "missing": number(9, 0, 9, "Missing cells", "integer"),
            "max_inflight": number(3, 1, 3, "Free batch slots", "integer"),
            "uploads": number(3, 1, 3, "Available mesh uploads", "integer"),
            "workers": number(3, 0, 3, "Background lanes", "integer"),
            "cell_us": number(400, 1, 1000000, "Build cost per cell (us)", "integer"),
            "dispatch_us": number(35, 0, 1000000, "Batch dispatch cost (us)", "integer"),
            "read_us": number(20, 0, 1000000, "Read cost per cell (us)", "integer"),
            "upload_us": number(30, 0, 1000000, "Upload cost per cell (us)", "integer"),
            "budget_us": number(600, 1, 1000000, "Target owner time (us)", "integer"),
        },
        "outputs": {"jobs": "Cells", "parallel": "Dispatch flag", "lanes": "Background lanes",
                    "owner_us": "Owner cost", "worker_us": "Worker cost", "over_budget": "Progress override"},
    },
    "avoidance": {
        "source": "native/modules/avoidance/steer.blood",
        "description": "Steer two discs through a head-on encounter, crossing or independent floors.",
        "inputs": {
            "ticks": number(30, 1, 180, "Simulation ticks", "integer"),
            "speed": number(200, 1, 500, "Speed limit in mm per tick", "integer"),
            "radius": number(460, 1, 2000, "Disc radius in mm", "integer"),
            "horizon": number(12, 1, 16, "Lookahead in ticks", "integer"),
            "layout": number(0, 0, 2, "Head-on 0, crossing 1, split floors 2", "integer"),
        },
        "outputs": {"x": "First X in mm", "z": "First Z in mm", "other_x": "Second X in mm",
                    "other_z": "Second Z in mm", "turns": "Cumulative diverted actor ticks",
                    "neighbours": "Directed neighbours in last tick", "arrived": "Goals reached"},
    },
    "navmesh": {
        "source": "native/modules/navmesh/navmesh.blood",
        "description": "Use A* on two banks joined by three bridges. Try door closures or weighted terrain.",
        "inputs": {
            "closed": number(0, 0, 7, "Closed gate bitmask, centre 1, north 2, south 4", "integer"),
            "weight": number(1, 1, 4096, "Centre bridge cost multiplier", "integer"),
            "min_width": number(500, 0, 10000, "Minimum portal span in mm", "integer"),
            "speed": number(300, 1, 10000, "Manhattan mm per tick", "integer"),
        },
        "outputs": {"found": "Route exists", "points": "Waypoints", "bridge_z": "First portal Z in mm",
                    "cost": "Weighted graph cost", "ticks": "Travel ticks", "expanded": "Cells expanded"},
    },
    "walkmesh": {
        "source": "native/modules/walkmesh/walkmesh.blood",
        "manifest": ["walkmesh"],
        "description": "Bake a 2 m wide ramp rising 2 m over 4 m. Sample a route between the flat decks.",
        "inputs": {
            "max_grade": number(500, 0, 4000, "Maximum rise in mm per horizontal metre", "integer"),
            "start_y_mm": number(0, -10000, 10000, "Start height relative to the lower deck in mm", "integer"),
            "snap_mm": number(50, 0, 10000, "Maximum vertical projection distance in mm", "integer"),
            "min_width": number(500, 0, 10000, "Minimum portal span in mm", "integer"),
            "speed": number(250, 1, 10000, "Manhattan XYZ mm per tick", "integer"),
            "tick": number(18, 0, 2147483647, "Elapsed simulation ticks", "integer"),
        },
        "outputs": {"faces": "Walkable triangles", "links": "Shared portals", "found": "Route exists",
                    "ticks": "Total travel ticks", "x_mm": "Current X", "y_mm": "Current height",
                    "z_mm": "Current Z", "arrived": "Terminal arrival flag"},
    },
    "simlod": {
        "source": "native/modules/simlod/simlod.blood",
        "description": "Simulate distance-based NPC decisions from a fixed position, observer at origin. Tick zero primes the state.",
        "inputs": {
            "x_mm": number(12000, -2147483648, 2147483647, "Agent X in mm", "integer"),
            "z_mm": number(0, -2147483648, 2147483647, "Agent Z in mm", "integer"),
            "id": number(0, 0, 4294967295, "Stable agent ID", "integer"),
            "ticks": number(64, 1, 4096, "Ticks after initial decision", "integer"),
            "urgent_tick": number(0, 0, 4096, "Force this simulation tick, zero disables", "integer"),
        },
        "outputs": {"tier": "Near 0, medium 1, far 2", "stride": "Ticks between slots", "updates": "Decisions after tick zero",
                    "last_tick": "Latest decision tick", "due": "Decision due on final tick"},
    },
    "routes": {
        "source": "native/modules/routes/routes.blood",
        "description": "Sample an NPC route at an absolute tick, independent of visibility or residency.",
        "inputs": {
            "x0": number(-5000, -2147483648, 2147483647, "Start X in mm", "integer"),
            "z0": number(-2000, -2147483648, 2147483647, "Start Z in mm", "integer"),
            "x1": number(5000, -2147483648, 2147483647, "Goal X in mm", "integer"),
            "z1": number(-2000, -2147483648, 2147483647, "Goal Z in mm", "integer"),
            "duration": number(80, 1, 2147483647, "Ticks to goal", "integer"),
            "dwell": number(0, 0, 2147483647, "Ticks at goal", "integer"),
            "back": number(0, 0, 2147483647, "Return ticks, zero stops at goal", "integer"),
            "tick": number(40, 0, 9007199254740991, "Absolute simulation tick", "integer"),
        },
        "outputs": {"x_mm": "Current X", "z_mm": "Current Z", "goal": "Next point index",
                    "arrived": "Terminal arrival flag"},
    },
    "hiz": {
        "source": "native/modules/hiz/pyramid.blood",
        "description": "Test a box against a solid wall or doorway in normalized screen coordinates.",
        "inputs": {
            "width": number(161, 1, 256, "Base columns", "integer"),
            "height": number(91, 1, 256, "Base rows", "integer"),
            "wall_z": number(0.3, 0, 1, "Wall depth, near zero"),
            "gap": number(0, 0, 1, "Centred gap width"),
            "x": number(0, -1, 1, "Box centre X"),
            "y": number(0, -1, 1, "Box centre Y"),
            "z": number(0.7, 0, 1, "Box centre depth"),
            "radius": number(0.1, 0, 1, "Box half extent"),
        },
        "outputs": {"hidden": "Safe to skip this draw", "levels": "Hierarchy levels", "bytes": "Depth storage"},
    },
    "population": {
        "source": "native/modules/population/field.blood",
        "description": "Query a 3x3 world, optionally collect one wisp, evict the area and return at the same tick.",
        "inputs": {
            "seed": number(731, 0, 4294967295, "World seed", "integer"),
            "cell_x": number(0, -9007199254740991, 9007199254740991, "Signed 32 m cell X", "integer"),
            "cell_z": number(0, -9007199254740991, 9007199254740991, "Signed 32 m cell Z", "integer"),
            "tick": number(1, 0, 4294967295, "Tick at 60 Hz", "integer"),
            "x": number(16, -32, 64, "Query X in metres from the centre cell minimum"),
            "z": number(16, -32, 64, "Query Z in metres from the centre cell minimum"),
            "radius": number(2.2, 0, 96, "Inclusive radius in metres"),
            "collect": number(1, 0, 1, "Pick the nearest before revisiting", "integer"),
        },
        "outputs": {"hits": "Initial matches", "nearest_id": "Initial live slot or -1",
                    "distance": "Nearest metres or -1", "picked": "Removed slot or -1",
                    "active": "Population on return", "saved": "Recorded edits", "digest": "Revisited state"},
    },
    "spatial": {
        "source": "native/modules/spatial/grid.blood",
        "description": "Query a moving population of 4096 entities within an inclusive XZ radius.",
        "inputs": {
            "x": number(0, -1024, 1024, "Centre X (m)"),
            "z": number(0, -1024, 1024, "Centre Z (m)"),
            "radius": number(4, 0, 256, "Radius (m)"),
            "tick": number(0, 0, 360000, "Tick at 60 Hz", "integer"),
        },
        "outputs": {"hits": "Entities inside", "tested": "Candidate centres", "buckets": "Cells visited",
                    "nearest_id": "Closest stable ID or -1", "distance": "Nearest metres or -1"},
    },
    "shadowmap": {
        "source": "native/modules/shadowmap/projection.blood",
        "description": "Project a world point into a directional shadow map centred on the origin.",
        "inputs": {
            "x": number(0, -10000, 10000, "Receiver X (m)"),
            "y": number(0, -10000, 10000, "Receiver Y (m)"),
            "z": number(0, -10000, 10000, "Receiver Z (m)"),
            "sun_x": number(0, -10000, 10000, "Toward sun X"),
            "sun_y": number(1, -10000, 10000, "Toward sun Y"),
            "sun_z": number(0, -10000, 10000, "Toward sun Z"),
            "extent": number(8, .1, 10000, "Half-width (m)"),
        },
        "outputs": {"u": "Texture U", "v": "Texture V", "depth": "Near 0, far 1",
                    "inside": "Inside the light volume (1 or 0)"},
    },
    "lighting": {
        "source": "native/modules/lighting/radiance.blood",
        "description": "Sample GGX direct lighting and dynamic sphere shadow at a horizontal receiver.",
        "inputs": {
            "x": number(0, -10, 10, "Receiver X (m)"),
            "z": number(0, -10, 10, "Receiver Z (m)"),
            "lamp_x": number(-2, -10, 10, "Light X (m)"),
            "radius": number(.24, 0, 2, "Light radius (m)"),
            "blocker_x": number(-1, -10, 10, "Sphere X (m)"),
            "roughness": number(.5, .045, 1, "Perceptual roughness"),
            "metallic": number(0, 0, 1, "Metalness"),
        },
        "outputs": {"visible": "Visible fraction", "irradiance": "Incident light",
                    "red": "Linear R", "green": "Linear G", "blue": "Linear B"},
    },
    "rendezvous": {
        "source": "native/modules/rendezvous/rooms.blood",
        "description": "Check a one-time signaling exchange without opening sockets.",
        "inputs": {
            "code": number(12345678, 0, 99999999, "Host room code", "integer"),
            "join_code": number(12345678, 0, 99999999, "Code entered by guest 2", "integer"),
            "join_delay": number(2, 0, 3600, "Whole seconds before joining", "integer"),
            "answer_delay": number(1, 0, 3600, "Whole seconds after joining", "integer"),
            "sender": number(2, 1, 2147483647, "Sender of the answer", "integer"),
        },
        "outputs": {"created": "Host ID", "joined": "Matched host or negative error",
                    "answered": "Destination of the answer or negative error",
                    "replay": "Result on replay", "left": "Host close result"},
    },
    "squad": {
        "source": "native/modules/squad/session64.blood",
        "description": "Predict local motion after a server correction in the 64-seat Squad protocol.",
        "inputs": {
            "x": number(500, 0, 1000, "Server X", "integer"),
            "z": number(500, 0, 1000, "Server Z", "integer"),
            "buttons": number(8, 0, 15, "W=1 S=2 A=4 D=8", "integer"),
            "ticks": number(3, 0, 64, "Unacknowledged ticks", "integer"),
        },
        "outputs": {"x": "Predicted X", "z": "Predicted Z", "issued": "Command sequence"},
    },
    "netplay": {
        "source": "native/modules/netplay/link.blood",
        "description": "Deliver one held command to an authority and sample after silent ticks.",
        "inputs": {
            "latest": number(0, 0, 2147483647, "Last accepted sequence, zero for none", "integer"),
            "sequence": number(1, 0, 2147483647, "Candidate sequence", "integer"),
            "buttons": number(8, 0, 15, "W=1 S=2 A=4 D=8", "integer"),
            "silent": number(0, 0, 60, "Ticks since delivery", "integer"),
        },
        "outputs": {"accepted": "1 on accepted input", "latest": "Last accepted sequence",
                    "held": "Effective buttons on the next tick", "next": "Next valid sequence"},
    },
    "queries": {
        "source": "native/modules/queries/cast.blood",
        "description": "First segment or swept-sphere hit against a sphere, box and floor. See docs/QUERIES.md.",
        "inputs": {
            "x0": number(-4, -1e8, 1e8, "Start X in metres"),
            "y0": number(1, -1e8, 1e8, "Start Y in metres"),
            "z0": number(0, -1e8, 1e8, "Start Z in metres"),
            "x1": number(6, -1e8, 1e8, "End X in metres"),
            "y1": number(1, -1e8, 1e8, "End Y in metres"),
            "z1": number(0, -1e8, 1e8, "End Z in metres"),
            "radius_mm": number(250, 0, 1000000, "Swept radius in mm, zero for a ray", "integer"),
            "mask": number(7, 0, 7, "Layer bits, sphere 1, box 2, floor 4", "integer"),
        },
        "outputs": {
            "id": "Sphere 10, box 20, floor 30 or -1 on miss",
            "fraction": "Earliest fraction in [0,1]", "distance": "Centre travel in metres",
            "x": "Centre X (m)", "y": "Centre Y (m)", "z": "Centre Z (m)",
            "px": "Surface X (m)", "py": "Surface Y (m)", "pz": "Surface Z (m)",
            "nx": "Outward normal X", "ny": "Outward normal Y", "nz": "Outward normal Z",
        },
    },
    "symplect": {
        "source": "native/modules/symplect/rigid.blood",
        "description": "Follow a 1 kg solid sphere of radius 0.25 m over a horizontal plane.",
        "inputs": {
            "height": number(2, 0.25, 100, "Initial centre height in metres"),
            "vx": number(2, -20, 20, "Initial X velocity in m/s"),
            "vy": number(0, -20, 20, "Initial Y velocity in m/s"),
            "vz": number(0, -20, 20, "Initial Z velocity in m/s"),
            "bounce": number(0.65, 0, 1, "Restitution coefficient"),
            "friction": number(0.4, 0, 2, "Coulomb friction coefficient"),
            "steps": number(60, 0, 600, "Ticks at 60 Hz", "integer"),
        },
        "outputs": {
            "x": "Centre X (m)", "y": "Centre Y (m)", "z": "Centre Z (m)",
            "vx": "Velocity X (m/s)", "vy": "Velocity Y (m/s)", "vz": "Velocity Z (m/s)",
            "energy": "Linear and rotational kinetic energy (J)",
            "impacts": "Contacts above 0.5 m/s closing speed", "peak": "Peak normal impulse (N s)",
        },
    },
    "strands": {
        "source": "native/modules/strands/strands.blood",
        "description": "Simulate two hair locks with scalp contact, gravity, wind and optional tie.",
        "inputs": {
            "steps": number(120, 0, 600, "Ticks at 60 Hz", "integer"),
            "wind": number(1.5, -8, 8, "Wind speed (m/s)"),
            "gravity": number(9.81, 0, 30, "Downward acceleration (m/s²)"),
            "mass": number(1, 0.1, 10, "Grams per node"),
            "stiffness": number(0.28, 0, 1, "Bending stiffness"),
            "curl": number(0.45, 0, 1, "Rest curl"),
            "loss": number(0.07, 0, 1, "Damping"),
            "charge": number(0.18, 0, 1, "Electrostatic repulsion"),
            "oil": number(0.15, 0, 1, "Cohesion"),
            "wetness": number(0, 0, 1, "Water saturation"),
            "tie": number(0, 0, 1, "1 to bind the locks", "integer"),
        },
        "outputs": {
            "tip_x": "Tip X (m)", "tip_y": "Tip Y (m)", "tip_z": "Tip Z (m)",
            "stretch_max": "Largest segment length error (m)",
            "clearance_min": "Smallest distance from scalp (m)",
        },
    },
    "adaptive": {
        "source": "native/modules/occlusion/adaptive.blood",
        "description": "Follow one Atlas patch along a linear camera path with fresh occlusion history.",
        "inputs": {
            **ATLAS_INPUTS,
            "frames": number(8, 1, 96, "Frames including the initial eye position", "integer"),
            "step_z": number(0, -64, 64, "Metres per frame along Z. Entire path must stay in [-32,32]."),
        },
        "outputs": {
            "tests": "Frames with a fresh occlusion test",
            "reused": "Frames reusing an exact camera match",
            "skipped": "Frames bypassed by the height or cooldown policy",
            "hidden_frames": "Frames with proven occlusion, including cache hits",
        },
    },
    "occlusion": {
        "source": "native/modules/occlusion/horizon.blood",
        "description": "Probe one Atlas terrain patch for occlusion, independent of frustum and LOD selection.",
        "inputs": ATLAS_INPUTS,
        "outputs": {
            "hidden": "1 for proven occlusion, 0 to keep the patch",
            "saved_triangles": "Potential triangles saved per terrain pass if selected",
            "size_m": "Patch side length in metres",
        },
    },
    "clusterpages": {
        "source": "native/modules/clusterpages/pool.blood",
        "description": "Plan geometry reads from a settled 16-slot pool. Bit i selects sibling group i.",
        "inputs": {
            "resident_mask": {**number(3, 0, 2**32-1, "Groups already resident", "integer"),
                              "max_set_bits": 16},
            "wanted_mask": {**number(14, 0, 2**32-1, "Groups wanted for this view", "integer"),
                            "max_set_bits": 16},
            "priority": number(0, 0, 31, "Start scanning here, wrapping from 31 to 0", "integer"),
        },
        "outputs": {
            "missing": "Wanted groups to read",
            "retained": "Wanted groups already resident",
            "first": "First requested group, or -1",
            "second": "Second requested group, or -1",
            "minimum_frames": "Upload frames for all missing groups with no read delays",
            "bytes": "Total index bytes to transfer for all missing groups",
        },
    },
    "meshbudget": {
        "source": "native/modules/meshtree/hierarchy.blood",
        "manifest": ["clusterlod", "meshtree"],
        "description": "Plan combined GPU vertex and index storage for the 168-page Facets model.",
        "inputs": {
            "bytes": number(0, 0, 2**31-1, "Combined device budget in bytes. Zero selects full slots.", "integer"),
        },
        "outputs": {"minimum": "Pinned vertex and index bytes", "roots": "Zero if the budget is too small",
                    "branches": "Branch group slots", "leaves": "Leaf group slots",
                    "vertex_bytes": "Reserved vertex bytes", "index_bytes": "Reserved index bytes"},
    },
    "meshtree": {
        "source": "native/modules/meshtree/hierarchy.blood",
        "manifest": ["clusterlod", "meshtree"],
        "description": "Cook Quarry and gather one three-tier imported mesh cut in model space.",
        "inputs": {
            "distance": number(4, 4, 10000, "Eye distance in bounding sphere radii"),
            "height": number(1080, 1, 16384, "Viewport height in pixels", "integer"),
            "tolerance_px": number(1, .001, 16384, "Refine above this screen error"),
            "budget": number(1400, 850, 1400, "Maximum triangles including fallback", "integer"),
            "received": number(20, 0, 20, "Load non-root pages through this ID", "integer"),
            "missing": number(0, 0, 20, "Withhold one non-root page, 0 disables", "integer"),
            "damaged": number(0, 0, 20, "Corrupt one delivered page, 0 disables", "integer"),
        },
        "outputs": {"roots": "Selected coarse roots", "branches": "Selected intermediate nodes",
                    "leaves": "Selected source clusters", "triangles": "Emitted triangle count",
                    "resident_bytes": "Decoded CPU index bytes", "digest": "FNV-1a of ordered index bytes"},
    },
    "clusterlod": {
        "source": "native/modules/clusterlod/cut.blood",
        "description": "Probe one centred 16 m Atlas patch and its four visible 8 m children at 16:9.",
        "inputs": {
            "distance_m": number(32, 16, 100000, "Distance to the parent centre in metres"),
            "height": number(1080, 1, 16384, "Viewport height in pixels", "integer"),
            "error_m": number(0.1, 0, 13, "Parent geometric error in metres"),
            "budget": number(2048, 576, 1000000, "Available triangles including the parent fallback", "integer"),
            "tolerance_px": number(3, 0.001, 16384, "Refine above this projected error in pixels"),
            "missing_child": number(0, 0, 1, "Set to 1 to withhold one child", "integer"),
        },
        "outputs": {"split": "1 for all four children, 0 for the parent",
                    "draws": "Number of selected patches", "triangles": "Triangles in one terrain pass"},
    },
    "svt": {
        "source": "native/modules/svt/layout.blood",
        "description": "Locate an RSVT page. Use powers of two per UDIM and a combined extent up to 131072.",
        "inputs": {
            "width": number(256, 128, 131072, "Per-UDIM width in pixels", "integer"),
            "height": number(256, 128, 131072, "Per-UDIM height in pixels", "integer"),
            "cols": number(2, 1, 10, "UDIM columns", "integer"),
            "rows": number(1, 1, 100, "UDIM rows", "integer"),
            "tile": number(128, 128, 256, "128 or 256 pixels", "integer"),
            "border": number(2, 0, 16, "Gutter width in pixels", "integer"),
            "udim": number(1001, 1001, 2000, "1001 + column + 10 * row", "integer"),
            "u": number(0, 0, math.nextafter(1, 0), "Local horizontal coordinate in [0,1)"),
            "v": number(0, 0, math.nextafter(1, 0), "Local vertical coordinate in [0,1)"),
            "mip": number(0, 0, 10, "Mip level through the single root", "integer"),
        },
        "outputs": {"page_id": "Flat feedback ID", "x": "Tile column", "y": "Tile row",
                    "pages": "Total page count", "last_mip": "Root level", "bytes": "Padded RGBA8 bytes"},
    },
    "worldsave": {
        "source": "native/modules/worldsave/snapshot.blood",
        "manifest": ["world", "worldsave"],
        "description": "Round-trip a cell and actor in memory. A rejected load preserves the active scene.",
        "inputs": {
            "seed": number(731, 0, 2**53-1, "World seed", "integer"),
            "slot": number(0, 0, 15, "Save slot", "integer"),
            "x": number(-7, 1-2**53, 2**53-1, "Signed 32 m cell X", "integer"),
            "z": number(12, 1-2**53, 2**53-1, "Signed 32 m cell Z", "integer"),
            "tick": number(120, 1, 2**53-1, "Simulation tick to restore", "integer"),
            "fault": number(0, 0, 2, "0 normal, 1 damage a byte, 2 read as a different slot", "integer"),
        },
        "outputs": {"loaded": "1 on successful restore", "bytes": "Encoded snapshot length",
                    "tick": "Active tick after the load attempt", "state": "17 on restore, 42 if unchanged",
                    "edit": "Restored cell value or zero", "x": "Restored actor cell X or zero",
                    "z": "Restored actor cell Z or zero"},
    },
    "city": {
        "source": "native/modules/city/district.blood",
        "description": "Generate a seeded 32 m city junction and one corner lot without loading neighbours.",
        "inputs": {
            "seed": number(1079, 0, 2**53-1, "Exact integer world seed", "integer"),
            "x": number(0, -10**9, 10**9, "Signed block east", "integer"),
            "z": number(0, -10**9, 10**9, "Signed block south", "integer"),
            "corner": number(0, 0, 3, "0 NW, 1 NE, 2 SW, 3 SE", "integer"),
        },
        "outputs": {"roads": "Exit bits 1 north, 2 south, 4 west, 8 east",
                    "district": "Primary kind in the surrounding 3 by 3 district",
                    "kind": "0 grove, 1 apartment, 2 market, 3 tower", "floors": "Floor count",
                    "tint": "Palette index 0 through 4", "radius_m": "Building half extent in metres"},
    },
    "landscape": {
        "source": "native/modules/landscape/corridor.blood",
        "description": "Sample a seeded river cross section, its neighbouring road and the enclosing district.",
        "inputs": {
            "seed": number(731, 0, 2**53-1, "Exact integer world seed", "integer"),
            "sector": number(0, -10**9, 10**9, "Signed 32 m sector", "integer"),
            "m": number(0, 0, 32, "Distance in metres from the start of this sector"),
        },
        "outputs": {"river_x_m": "Centre of river in metres", "half_width_m": "Half of river width in metres",
                    "road_x_m": "Road centre in metres", "ridge_height_m": "Ridge height in metres",
                    "district": "0 meadow, 1 hamlet, 2 bridge, 3 grove"},
    },
    "partition": {
        "source": "native/modules/partition/cells.blood",
        "description": "Mark home, cross east at tick one and return. Radii must satisfy active <= load <= keep.",
        "inputs": {
            "cx": number(0, 1-2**53, 2**53-1, "Home cell X", "integer"),
            "cz": number(0, 1-2**53, 2**53-1, "Home cell Z", "integer"),
            "active": number(1, 0, 4, "Simulation radius in cells", "integer"),
            "load": number(2, 0, 4, "Preload radius", "integer"),
            "keep": number(3, 0, 4, "Retention radius", "integer"),
            "distance": number(1, 1, 64, "Eastward travel in cells", "integer"),
            "tick": number(120, 2, 2**53-1, "Return tick", "integer"),
        },
        "outputs": {"active": "Running on return", "dormant": "Sleeping on return",
                    "loaded": "Loaded outbound", "evicted": "Evicted outbound",
                    "reloaded": "Loaded on return", "woke": "Reactivated from dormancy on return",
                    "elapsed": "Ticks since last home simulation or restored edit", "mark": "Restored home value"},
    },
    "world": {
        "source": "native/modules/world/world_grid.blood",
        "description": "Sample one vertex of a procedural 32 m terrain cell.",
        "inputs": {
            "seed": number(0, 0, 2**53-1, "World seed", "integer"),
            "cx": number(0, 1-2**53, 2**53-1, "Signed cell X", "integer"),
            "cz": number(0, 1-2**53, 2**53-1, "Signed cell Z", "integer"),
            "x": number(0, 0, 32, "Local X in metres", "integer"),
            "z": number(0, 0, 32, "Local Z in metres", "integer"),
        },
        "outputs": {"height_mm": "Elevation in millimetres"},
    },
    "sand": {
        "source": "engine/sand/sand.blood",
        "description": "One pressure imprint followed by settling on a closed 33 x 33 bed.",
        "inputs": {
            "kind": number(0, 0, 2, "0 step, 1 landing, 2 slide", "integer"),
            "steps": number(1, 1, 128, "Passes including the initial contact", "integer"),
            "talus": number(20, 1, 100, "Stable height difference in mm per 40 mm cell", "integer"),
            "heading": number(0, -math.tau, math.tau, "Radians from -Z toward +X"),
        },
        "outputs": {
            "depth_mm": "Maximum remaining depression",
            "rim_mm": "Maximum remaining raised edge",
            "displaced_ml": "Volume moved by the initial contact",
            "last_flow_ml": "Total edge transfer during the last pass",
            "balance_ml": "Final volume change across the entire bed",
        },
    },
    "ocean": {
        "source": "native/modules/ocean/sampler.blood",
        "description": "Three travelling waves sampled at a world point.",
        "inputs": {
            "x": number(0, -100000, 100000, "World X in metres"),
            "z": number(0, -100000, 100000, "World Z in metres"),
            "t": number(0, 0, 100000, "Elapsed seconds"),
        },
        "outputs": {
            "height_m": "Surface elevation above the mean",
            "nx": "Unit normal X", "ny": "Unit normal Y, up", "nz": "Unit normal Z",
        },
    },
    "audio": {
        "source": "native/modules/audio/mixer.blood",
        "description": "One deterministic noise effect through the 48 kHz stereo mixer.",
        "inputs": {
            "kind": number(0, 0, 2, "0 impact, 1 snap, 2 spray", "integer"),
            "gain": number(0.5, 0.000001, 1, "Linear gain"),
            "pan": number(0, -1, 1, "-1 left, 0 centre, 1 right"),
        },
        "outputs": {"peak_l": "Left peak magnitude, 0..1", "peak_r": "Right peak magnitude, 0..1"},
    },
    "stream": {
        "source": "native/modules/streaming/window.blood",
        "description": "Predict the next batch after moving a settled 3 x 3 terrain window.",
        "inputs": {
            "previous_x": number(0, -2047, 2047, "Settled centre X in cells", "integer"),
            "previous_z": number(0, -2047, 2047, "Settled centre Z in cells", "integer"),
            "x": number(0, -2047, 2047, "Requested centre X in cells", "integer"),
            "z": number(0, -2047, 2047, "Requested centre Z in cells", "integer"),
            "max_inflight": number(3, 1, 3, "Maximum outstanding cell jobs", "integer"),
            "uploads": number(3, 1, 3, "Maximum cell uploads per frame", "integer"),
        },
        "outputs": {
            "missing": "Requested cells absent from the previous window",
            "retained": "Cells shared between both windows",
            "jobs": "Cells in the first batch after both limits apply",
            "first_x": "X of the first scheduled cell, or 0 when jobs is 0",
            "first_z": "Z of the first scheduled cell, or 0 when jobs is 0",
            "minimum_frames": "Minimum upload frames for all missing cells, excluding worker delays",
        },
    },
}


def stage(folder, name):
    """Select a single kernel and wrapper. Keep games, hosts and other modules out."""
    if name not in MODULES:
        raise ValueError(f"Unknown module {name!r}")
    if name == "sand":
        # Blood 0.0.28 disallows direct calls to ABI exports. Match blood.stage
        # and verify the pin before removing just the two host annotations.
        source = blood.pinned(name).read_text(encoding="utf-8")
        source = re.sub(r'^@export\("roina_(?:sole|sand)"\)$', "", source, flags=re.M)
        (folder / "sand.blood").write_text(source, encoding="utf-8")
    else:
        source = blood.ROOT / MODULES[name]["source"]
        shutil.copyfile(source, folder / source.name)
    if name in ("occlusion", "adaptive"):
        shutil.copyfile(API / "atlas-box.blood", folder / "atlas-box.blood")
        if name == "adaptive":
            shutil.copyfile(blood.SRC / "modules/occlusion/horizon.blood", folder / "horizon.blood")
        patterns, _ = blood.cook_grid(folder)
        (folder / "atlas-patterns.blood").write_bytes(patterns)
    if name in ("navmesh", "walkmesh"):
        shutil.copyfile(blood.SRC / "modules/navmesh/navgraph.blood", folder / "navgraph.blood")
    if name == "avoidance":
        shutil.copyfile(blood.SRC / "modules/spatial/grid.blood", folder / "grid.blood")
    if name in ("city", "partition", "worldsave"):
        shutil.copyfile(blood.SRC / "modules/world/world_grid.blood", folder / "world_grid.blood")
    if name == "population":
        for src in ("world/world_grid.blood", "spatial/grid.blood"):
            shutil.copyfile(blood.SRC / "modules" / src, folder / Path(src).name)
    if name in ("meshtree", "meshbudget"):
        import mesh_hierarchy
        mesh = blood.model_bytes(blood.SRC / "samples/quarry/quarry.obj")
        if name == "meshbudget":
            source, _ = mesh_hierarchy.split_packets(mesh_hierarchy.cook(mesh, 11, stream=True))
        else:
            source = mesh_hierarchy.cook(mesh)
        (folder / "imported.blood").write_bytes(source)
        shutil.copyfile(blood.SRC / "modules/meshtree/stream/budget.blood", folder / "budget.blood")
        shutil.copyfile(blood.SRC / "modules/meshtree/stream/cache.blood", folder / "cache.blood")
        shutil.copyfile(blood.SRC / "modules/clusterlod/cut.blood", folder / "cut.blood")
    if name in ("clusterlod", "meshtree", "meshbudget"):
        shutil.copyfile(blood.SRC / "engine/frame.blood", folder / "frame.blood")
    if name == "clusterpages":
        shutil.copyfile(blood.SRC / "modules/clusterpages/indices.blood", folder / "indices.blood")
    shutil.copyfile(API / "headless.manifest", folder / "package.blood")
    if name in EFFECTS and "function" in EFFECTS[name]:
        shutil.copyfile(blood.SRC / "modules/fxbase/fxbase.blood", folder / "fxbase.blood")
        template = (API / "field.blood.in").read_text(encoding="utf-8")
        (folder / "call.blood").write_text(template.replace("EFFECT_KERNEL", EFFECTS[name]["function"]),
                                           encoding="utf-8")
    else:
        shutil.copyfile(API / (name + ".blood"), folder / "call.blood")


def arguments(name, payload):
    if name not in MODULES:
        raise ValueError(f"Unknown module {name!r}")
    if not isinstance(payload, dict):
        raise ValueError("Expected a JSON object")
    inputs = MODULES[name]["inputs"]
    for field in payload:
        if field not in inputs:
            raise ValueError(f"Unexpected {name} field {field!r}")
    values = []
    for field, spec in inputs.items():
        value = payload.get(field, spec["default"])
        low, high = spec["minimum"], spec["maximum"]
        types = (int,) if spec["type"] == "integer" else (int, float)
        if type(value) not in types or not low <= value <= high:
            raise ValueError(f"Expected {spec['type']} in [{low}, {high}] for {field}")
        if "max_set_bits" in spec and value.bit_count() > spec["max_set_bits"]:
            raise ValueError(f"Expected at most {spec['max_set_bits']} set bits in {field}")
        values.append(value)
    if name == "shadowmap" and sum(v*v for v in values[3:6]) < 1e-12:
        raise ValueError("Expected a sun direction of length at least 0.000001")
    if name == "partition" and not values[2] <= values[3] <= values[4]:
        raise ValueError("Expected active <= load <= keep")
    if name == "adaptive":
        _, _, z, _, frames, step = values
        if not -32 <= z + (frames - 1) * step <= 32:
            raise ValueError("The camera path must stay in [-32,32] along Z")
    return values


def call(name, payload):
    args = arguments(name, payload)
    outputs = MODULES[name]["outputs"]
    version = subprocess.check_output(["blood", "--version"], text=True).split()
    if version[:2] != ["blood", blood.VERSION]:
        raise ValueError(f"Use Blood {blood.VERSION}")
    with tempfile.TemporaryDirectory(prefix="roina-api-") as directory:
        folder = Path(directory)
        stage(folder, name)
        subprocess.run(["blood", "build", "roina", "--emit", "cdylib", "--target",
                        "wasm32-unknown", "--release", "-o", "module.wasm"],
                       cwd=folder, check=True, stdout=subprocess.PIPE,
                       env={**os.environ, "BLOOD_CPU": "generic"})
        result = subprocess.check_output(
            ["node", str(API / "run.mjs")], cwd=folder, text=True, timeout=10,
            input=json.dumps({"args": args, "count": len(outputs)}, allow_nan=False))
    return dict(zip(outputs, json.loads(result), strict=True))


def unique_fields(pairs):
    data = {}
    for key, value in pairs:
        if key in data:
            raise ValueError(f"Duplicate field {key!r}")
        data[key] = value
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="action", required=True)
    modes.add_parser("catalog", help="Describe the available arguments, bounds and results")
    search = modes.add_parser("effects", help="Search callable Blood effects offline")
    search.add_argument("query", nargs="*", help="Require every word in the effect name, category or tags")
    search.add_argument("--ready", action="store_true", help="Show only callable Blood implementations")
    invoke = modes.add_parser("call", help="Run one isolated Blood computation")
    invoke.add_argument("module", choices=MODULES)
    invoke.add_argument("payload", help="JSON object. Omitted fields use catalog defaults")
    args = parser.parse_args()
    if args.action == "effects":
        data = {"api": 1, "effects": find_effects(" ".join(args.query), args.ready)}
    elif args.action == "catalog":
        data = {"api": 1, "blood": blood.VERSION, "modules": MODULES}
    else:
        data = {"api": 1, "module": args.module,
                "result": call(args.module, json.loads(args.payload, object_pairs_hook=unique_fields))}
    print(json.dumps(data, allow_nan=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RecursionError, OSError, subprocess.SubprocessError) as error:
        print(f"Module call failed. {error}", file=sys.stderr)
        sys.exit(1)
