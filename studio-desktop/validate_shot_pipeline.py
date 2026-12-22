"""Validate portable shot inputs before handing them to a render worker."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import struct
import sys


SCHEMAS = Path(__file__).resolve().parent / "schemas"
SHOT = "ltkshow-shot-pipeline.v1.schema.json"
MANIFEST = "png-chunk-manifest.v1.schema.json"
COMMON = "shot-pipeline-common.v1.schema.json"
MAX_BYTES = 4 * 1024 * 1024
RESERVED = re.compile(r"(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)", re.I)
SECRET = re.compile(r"^(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|AKIA[A-Z0-9]{16}$)", re.I)
FILTERS = json.loads((SCHEMAS.parent / "web" / "raster-filter-contracts.json").read_text(encoding="utf-8"))
OVERLAYS = {"flash_hit", "speed_lines", "grade_warm", "grade_cool"}
MOTION_BOUNDS = {
    "x_mm": (-10000000, 10000000),
    "y_mm": (-10000000, 10000000),
    "z_mm": (-10000000, 10000000),
    "rotation_deg": (-360, 360),
    "scale": (0.01, 100),
    "focal_length_mm": (8, 300),
    "aperture_f": (0.7, 64),
}


class Invalid(ValueError):
    pass


def require(condition, location, message):
    if not condition:
        raise Invalid(f"{location}: {message}")


def load(path):
    def pairs(entries):
        result = {}
        for key, value in entries:
            require(key not in result, path, f"duplicate JSON member {key!r}")
            result[key] = value
        return result

    def constant(_):
        raise Invalid(f"{path}: non-finite JSON number")

    with path.open("rb") as source:
        raw = source.read(MAX_BYTES + 1)
    require(len(raw) <= MAX_BYTES, path, "JSON exceeds 4 MiB")
    return json.loads(raw.decode("utf-8"), object_pairs_hook=pairs, parse_constant=constant)


def structural(value, schema, documents, location):
    """Evaluate the closed JSON Schema vocabulary used by these contracts."""
    supported = {
        "$schema", "$id", "$defs", "$ref", "title", "allOf", "oneOf", "type", "const", "enum",
        "required", "properties", "additionalProperties", "minimum", "maximum", "pattern",
        "maxLength", "minItems", "maxItems", "uniqueItems", "items", "minProperties",
    }
    require(schema.keys() <= supported, location, "unsupported contract keyword")
    if "$ref" in schema:
        file, pointer = schema["$ref"].split("#/$defs/")
        structural(value, documents[file]["$defs"][pointer], documents, location)
    for candidate in schema.get("allOf", []):
        structural(value, candidate, documents, location)
    if "oneOf" in schema:
        matches = 0
        for candidate in schema["oneOf"]:
            try:
                structural(value, candidate, documents, location)
                matches += 1
            except Invalid:
                pass
        require(matches == 1, location, "expected exactly one permitted value shape")
    if "const" in schema:
        expected = schema["const"]
        require(value == expected and type(value) is not bool, location, f"expected {expected!r}")
    if "enum" in schema:
        require(value in schema["enum"] and type(value) is not bool, location, f"expected one of {schema['enum']}")
    kind = schema.get("type")
    if kind == "object":
        require(isinstance(value, dict), location, "expected object")
        known = schema["properties"]
        missing = sorted(set(schema.get("required", [])) - value.keys())
        require(not missing, location, f"missing members {missing}")
        require(len(value) >= schema.get("minProperties", 0), location, "object must contain a property")
        for name, item in value.items():
            require(name in known, location, f"unknown member {name!r}")
            structural(item, known[name], documents, f"{location}.{name}")
    elif kind == "array":
        require(isinstance(value, list), location, "expected array")
        require(schema["minItems"] <= len(value) <= schema["maxItems"], location, "array size out of bounds")
        if schema.get("uniqueItems"):
            require(len({json.dumps(item, sort_keys=True) for item in value}) == len(value),
                    location, "duplicate array item")
        for index, item in enumerate(value):
            structural(item, schema["items"], documents, f"{location}[{index}]")
    elif kind == "string":
        require(isinstance(value, str), location, "expected string")
        require(len(value) <= schema["maxLength"] and re.search(schema["pattern"], value)
                and not re.search(r"[\x00-\x20\x7f]", value), location, "invalid string format")
        require(not any(SECRET.match(part) for part in value.split("/")), location,
                "credential-like values must stay in Keychain or Vault")
    elif kind in {"integer", "number"}:
        numeric = type(value) in (int, float) and (type(value) is int or math.isfinite(value))
        require(numeric, location, f"expected finite {kind}")
        require(kind != "integer" or int(value) == value, location, "expected integer")
        require(schema["minimum"] <= value <= schema["maximum"], location, "number out of bounds")


def indexed(items, label, key="id"):
    result = {}
    for item in items:
        name = item[key]
        require(name not in result, label, f"duplicate {key} {name}")
        result[name] = item
    return result


def lookup(items, name, label):
    require(name in items, label, f"unknown reference {name}")
    return items[name]


def portable(path, label):
    require(all(not RESERVED.match(part) and not part.endswith(".") and len(part) <= 120
                for part in path.split("/")), label, f"non-portable path {path}")


def key_order(items, count, label):
    previous = -1
    for item in items:
        frame = item["frame"]
        require(previous < frame < count, label, "keyframes must increase strictly and remain inside the shot")
        previous = frame


def validate_shot(shot):
    count = shot["frame_count"]
    state = shot["continuity"]
    gimp, cad, motion = (shot[name] for name in ("gimp", "cad", "js"))
    portable(shot["show"]["path"], "show.path")
    anchors = indexed(state["anchors"], "continuity.anchors")
    for name, anchor in anchors.items():
        visited = {name}
        while "parent_id" in anchor:
            parent = anchor["parent_id"]
            require(parent not in visited, "continuity.anchors", "anchor parent cycle")
            visited.add(parent)
            anchor = lookup(anchors, parent, "continuity.anchors.parent_id")
    for stage in (cad, motion):
        require(stage["continuity_state_id"] == state["state_id"], "continuity", "stage state reference differs")

    assets = indexed(gimp["assets"], "gimp.assets")
    layers = indexed(gimp["layers"], "gimp.layers")
    filters = indexed(gimp["filters"], "gimp.filters")
    filenames = {}
    for asset in assets.values():
        path = asset["path"]
        portable(path, "gimp.assets.path")
        require(filenames.setdefault(path.casefold(), path) == path, "gimp.assets.path", "case-fold path collision")
        if asset["role"] != "layer":
            require(path.endswith(".png") and asset["color_space"] == "non_color",
                    "gimp.assets", "masks and mattes require non-color PNG assets")
        else:
            require(asset["color_space"] != "non_color", "gimp.assets", "layers require a color space")

    def check_mask(name):
        asset = lookup(assets, name, "mask_id")
        require(asset["role"] in {"alpha_mask", "matte"}, "mask_id", "expected alpha mask or matte")

    for layer in layers.values():
        require(lookup(assets, layer["raster_id"], "gimp.layers.raster_id")["role"] == "layer",
                "gimp.layers.raster_id", "expected a color layer asset")
        require("mask_id" in layer or "mask_channel" not in layer, "gimp.layers", "mask channel requires a mask")
        if "mask_id" in layer:
            check_mask(layer["mask_id"])

    parameters = {}
    for name, effect in filters.items():
        lookup(layers, effect["layer_id"], "gimp.filters.layer_id")
        defs = indexed(effect["parameters"], f"filter {name}", key="name")
        allowed = FILTERS[effect["operation"]]
        require(defs.keys() <= allowed.keys(), f"filter {name}", "undeclared operation parameter")
        if effect["operation"] == "mask_feather":
            require("mask_id" in layers[effect["layer_id"]], f"filter {name}", "mask feather requires a layer mask")
        for prop, spec in defs.items():
            contract = allowed[prop]
            low, high = contract["min"], contract["max"]
            require(contract["type"] != "integer" or spec["type"] == "integer",
                    f"filter {name}.{prop}", "registered parameter requires an integer contract")
            values = [spec[key] for key in ("min", "default", "max")]
            require(low <= values[0] <= values[1] <= values[2] <= high, f"filter {name}.{prop}", "invalid parameter bounds")
            require(spec["type"] != "integer" or all(int(value) == value for value in values),
                    f"filter {name}.{prop}", "expected integer parameter bounds and default")
        parameters[name] = defs

    geometry = indexed(cad["geometry"], "cad.geometry")
    cameras = indexed(cad["cameras"], "cad.cameras")
    lookup(cameras, state["active_camera_id"], "continuity.active_camera_id")
    for item in geometry.values():
        lookup(anchors, item["anchor_id"], "cad.geometry.anchor_id")
        x, y, z = item["dimensions_mm"]
        require(x > 0 and y > 0 and (item["primitive"] == "plane" or z > 0),
                "cad.geometry.dimensions_mm", "degenerate geometry")
        if "character_bible_id" in item:
            require(item["character_bible_id"] in shot["character_bible_ids"], "cad.geometry", "unknown Character Bible ID")
    for camera in cameras.values():
        for field in ("anchor_id", "target_anchor_id"):
            lookup(anchors, camera[field], "cad.cameras." + field)
        require(camera["anchor_id"] != camera["target_anchor_id"], "cad.cameras", "camera and target need distinct anchors")
    texture_slots = set()
    for binding in cad["bindings"]:
        lookup(geometry, binding["geometry_id"], "cad.bindings.geometry_id")
        lookup(layers, binding["layer_id"], "cad.bindings.layer_id")
        slot = (binding["geometry_id"], binding["layer_id"])
        require(slot not in texture_slots, "cad.bindings", "duplicate texture binding")
        texture_slots.add(slot)
        if "mask_id" in binding:
            check_mask(binding["mask_id"])

    tracks = set()
    for track in motion["motion"]:
        target, prop = track["target_type"], track["property"]
        lookup(cameras if target == "camera" else geometry, track["target_id"], "js.motion.target_id")
        require(target == "camera" or prop not in {"focal_length_mm", "aperture_f"},
                "js.motion", "lens property requires camera target")
        stamp = (target, track["target_id"], prop)
        require(stamp not in tracks, "js.motion", "duplicate target property")
        tracks.add(stamp)
        key_order(track["keyframes"], count, "js.motion")
        low, high = MOTION_BOUNDS[prop]
        require(all(low <= key["value"] <= high for key in track["keyframes"]),
                "js.motion", f"{prop} value out of bounds")

    layer_tracks = set()
    layer_limits = {"x_px": (-8192, 8192), "y_px": (-8192, 8192), "scale": (.01, 100),
                    "rotation_deg": (-360, 360), "anchor_x": (0, 1), "anchor_y": (0, 1), "opacity": (0, 1)}
    for track in motion.get("layer_motion", []):
        layer, prop = track["layer_id"], track["property"]
        lookup(layers, layer, "js.layer_motion.layer_id")
        require((layer, prop) not in layer_tracks, "js.layer_motion", "duplicate layer property")
        layer_tracks.add((layer, prop))
        key_order(track["keyframes"], count, "js.layer_motion")
        low, high = layer_limits[prop]
        require(all(low <= key["value"] <= high for key in track["keyframes"]),
                "js.layer_motion", f"{prop} value out of bounds")

    def check_injection(props, defs, name):
        for prop, value in props.items():
            spec = lookup(defs, prop, f"filter {name}")
            require(spec["min"] <= value <= spec["max"] and (spec["type"] != "integer" or int(value) == value),
                    f"filter {name}.{prop}", "injected value violates the parameter declaration")

    for name, injection in indexed(motion["filter_injections"], "js.filter_injections", "filter_id").items():
        defs = lookup(parameters, name, "js.filter_injections.filter_id")
        key_order(injection["keyframes"], count, f"js.filter_injections.{name}")
        for key in injection["keyframes"]:
            check_injection(key["props"], defs, name)

    fx = indexed(motion["fx"], "js.fx")
    fx_pairs = set()
    for binding in gimp.get("fx_bindings", []):
        name, cue = binding["filter_id"], binding["cue_id"]
        lookup(fx, cue, "gimp.fx_bindings.cue_id")
        require((name, cue) not in fx_pairs, "gimp.fx_bindings", "duplicate filter and FX binding")
        fx_pairs.add((name, cue))
        check_injection(binding["props"], lookup(parameters, name, "gimp.fx_bindings.filter_id"), name)

    transition = motion["transition_in"]
    require((transition["frames"] == 0 if transition["type"] == "cut" else 0 < transition["frames"] < count),
            "js.transition_in", "cut requires zero frames and a fade must end inside the shot")
    grid = motion["beat_grid"]
    require(grid["origin_frame"] < count, "js.beat_grid", "beat origin outside shot")
    rate = shot["fps"] if shot["version"] == 2 else {"num": 24, "den": 1}
    denominator = int(grid["bpm"]) * int(grid["ticks_per_beat"]) * rate["den"]
    cues = indexed(motion["fx"] + motion["physics"], "js.cues")
    for trigger in indexed(grid["triggers"], "js.beat_grid.triggers").values():
        numerator = int(trigger["tick"]) * 60 * rate["num"]
        expected = grid["origin_frame"] + (2 * numerator + denominator) // (2 * denominator)
        require(trigger["frame"] == expected < count, "js.beat_grid.triggers", "frame is off the beat grid or outside shot")
        if "cue_id" in trigger:
            cue = lookup(cues, trigger["cue_id"], "js.beat_grid.triggers.cue_id")
            require(cue["frame"] == trigger["frame"], "js.beat_grid.triggers", "linked cue is off the beat")
    for cue in motion["fx"]:
        require(cue["frame"] + cue["frames"] <= count, "js.fx", "FX range crosses shot boundary")
        require(cue["layer"] == ("overlay" if cue["name"] in OVERLAYS else "blender"), "js.fx", "wrong effect layer")
    for cue in motion["physics"]:
        require(cue["frame"] < count, "js.physics", "physics cue is outside shot")
        if cue["name"] == "none":
            require(cue.keys() <= {"id", "name", "frame", "target_id"}, "js.physics", "none cannot carry simulation parameters")
        else:
            require("target_id" in cue, "js.physics", "simulation requires a proxy target")
        if "target_id" in cue:
            lookup(geometry, cue["target_id"], "js.physics.target_id")
        if "partner_id" in cue:
            require(cue["name"] == "collide" and cue["target_id"] != cue["partner_id"],
                    "js.physics", "collision partner requires collide and a distinct target")
            lookup(geometry, cue["partner_id"], "js.physics.partner_id")


def normalized_integers(value):
    if isinstance(value, dict):
        return {key: normalized_integers(item) for key, item in value.items()}
    if isinstance(value, list):
        return [normalized_integers(item) for item in value]
    return int(value) if isinstance(value, float) else value


def continuity_hash(continuity):
    canonical = json.dumps(normalized_integers(continuity), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def validate_manifest(shot, manifest):
    for field in ("episode_id", "shot_id", "fps", "frame_count"):
        require(shot[field] == manifest[field], "manifest." + field, "does not match shot")
    require(shot["show"]["profile_id"] == manifest["show_profile_id"], "manifest.show_profile_id", "does not match shot")
    routing = manifest["routing"]
    require((routing["mode"] == "indexed_peers") == ("central_index_id" in routing),
            "manifest.routing", "central index ID is required only for indexed peers")
    target = manifest["target_resolution"]
    require(all(value % 2 == 0 for value in target.values()), "manifest.target_resolution", "H.264 target size must be even")
    ratio = shot["aspect_ratio"]
    require(target["width"] * ratio["height"] == target["height"] * ratio["width"],
            "manifest.target_resolution", "does not match the shot aspect ratio")
    draft = {key: max(2, 2 * round(value / 4)) for key, value in target.items()}
    digest = continuity_hash(shot["continuity"])
    directories = set()
    end = 0
    chunks = indexed(manifest["chunks"], "manifest.chunks")
    for order, chunk in enumerate(sorted(chunks.values(), key=lambda item: item["assembly_order"])):
        label = "manifest.chunks." + chunk["id"]
        require(chunk["assembly_order"] == order, label, "assembly_order must be unique and contiguous from zero")
        require(chunk["start_frame"] == end < chunk["end_frame_exclusive"], label, "gap, overlap, or empty frame range")
        end = chunk["end_frame_exclusive"]
        require(chunk["continuity_hash"] == digest, label, "continuity_hash does not match shot state")
        for quality, sequence in chunk["sequences"].items():
            directory = sequence["directory"]
            portable(directory, label)
            require(directory.startswith(f"frames/{quality}/") and directory.count("/") >= 3, label,
                    f"{quality} sequence must be under frames/{quality}/<shot>/<chunk>")
            folded = directory.casefold()
            require(all(folded != other and not folded.startswith(other + "/") and not other.startswith(folded + "/")
                        for other in directories), label, "PNG sequence directories overlap")
            directories.add(folded)
            require(sequence["resolution"] == (draft if quality == "draft" else target),
                    label, f"incorrect {quality} resolution")
    require(end == manifest["frame_count"], "manifest.chunks", "chunks must cover exactly the shot frame range")
    output = manifest["mux"]["output"]
    portable(output, "manifest.mux.output")
    require(output.startswith("video/"), "manifest.mux.output", "mux output must be under video/")


def validate(shot, manifest):
    require(isinstance(shot, dict) and isinstance(manifest, dict) and
            shot.get("version") == manifest.get("version"), "version", "mixed shot contracts")
    shot_name, manifest_name = SHOT, MANIFEST
    if shot.get("version") == 2:
        shot_name = SHOT.replace(".v1.", ".v2.")
        manifest_name = MANIFEST.replace(".v1.", ".v2.")
    documents = {name: load(SCHEMAS / name) for name in (shot_name, manifest_name, COMMON)}
    structural(shot, documents[shot_name], documents, "shot")
    structural(manifest, documents[manifest_name], documents, "manifest")
    validate_shot(shot)
    validate_manifest(shot, manifest)


def project_path(root, relative):
    resolved = (root / relative).resolve()
    require(root in resolved.parents, relative, "path resolves outside the project")
    return resolved


def check_files(root, shot, manifest, quality, full_png=False):
    root = root.resolve()
    require(root.is_dir(), root, "project root must be a directory")
    for path in [shot["show"]["path"], *(asset["path"] for asset in shot["gimp"]["assets"])]:
        require(project_path(root, path).is_file(), path, "referenced input file is missing")
    project_path(root, manifest["mux"]["output"])
    for chunk in manifest["chunks"]:
        for sequence in chunk["sequences"].values():
            project_path(root, sequence["directory"])
        if quality is None:
            continue
        sequence = chunk["sequences"][quality]
        size = sequence["resolution"]
        expected = (size["width"], size["height"])
        for frame in range(int(chunk["start_frame"]), int(chunk["end_frame_exclusive"])):
            path = f'{sequence["directory"]}/{sequence["filename_pattern"] % frame}'
            absolute = project_path(root, path)
            require(absolute.is_file(), path, "rendered frame is missing")
            if full_png:
                from png_verify import verify_png
                verify_png(absolute, expected)
                continue
            with absolute.open("rb") as source:
                header = source.read(24)
            require(len(header) == 24 and header[:16] == b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR",
                    path, "invalid PNG header")
            require(struct.unpack(">II", header[16:24]) == expected, path, "rendered frame has incorrect dimensions")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("shot", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--project-root", type=Path, help="also check referenced local inputs and path containment")
    parser.add_argument("--check-frames", action="store_true", help="also verify PNG headers for the mux quality")
    parser.add_argument("--verify-png", action="store_true", help="verify complete PNG data in addition to headers")
    parser.add_argument("--quality", choices=("draft", "final"), help="override mux quality for frame checks")
    args = parser.parse_args()
    if (args.verify_png or args.quality) and not args.check_frames:
        parser.error("--verify-png and --quality require --check-frames")
    if args.check_frames and args.project_root is None:
        parser.error("--check-frames requires --project-root")
    try:
        shot, manifest = load(args.shot), load(args.manifest)
        validate(shot, manifest)
        if args.project_root is not None:
            quality = (args.quality or manifest["mux"]["quality"]) if args.check_frames else None
            check_files(args.project_root, shot, manifest, quality, full_png=args.verify_png)
    except (OSError, ValueError, RuntimeError) as exc:
        print(f"Invalid render inputs: {exc}", file=sys.stderr)
        return 1
    print("Valid shot pipeline v1 and PNG chunk manifest v1")
    return 0


if __name__ == "__main__":
    sys.exit(main())
