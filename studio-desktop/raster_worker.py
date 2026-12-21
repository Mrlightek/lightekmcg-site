"""Run Studio raster passes in a separate process, using Pillow's native image operations."""

import argparse
from collections import OrderedDict
from hashlib import shake_256
import json
import math
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile
import warnings

from validate_shot_pipeline import FILTERS, Invalid, check_files, load, project_path, require, validate


def resolve_properties(filter_spec, injected):
    """Resolve numeric values for one registered filter. Reject unknown or non-finite input."""
    name = filter_spec["id"]
    operation = filter_spec["operation"]
    require(operation in FILTERS, name, "unknown raster operation")
    authored = {spec["name"]: spec for spec in filter_spec["parameters"]}
    require(isinstance(injected, dict), name, "expected a filter property map")
    require(injected.keys() <= authored.keys(), name, "unknown injected filter property")
    result = {}
    for prop, registered in FILTERS[operation].items():
        spec = authored.get(prop, registered)
        value = injected.get(prop, spec["default"])
        require(type(value) in (int, float) and (type(value) is int or math.isfinite(value)),
                f"{name}.{prop}", "expected a finite number")
        value = min(spec["max"], max(spec["min"], value))
        result[prop] = math.floor(value + 0.5) if spec["type"] == "integer" else value
    return result


def byte(value):
    return min(255, max(0, int(value + 0.5)))


class RasterRenderer:
    """One bounded image cache per render job. The Pillow module never touches UI state."""

    CACHE_BYTES = 64 * 1024 * 1024
    MAX_SOURCE_PIXELS = 32 * 1024 * 1024
    MAX_PASS_PIXELS = 32 * 1024 * 1024

    def __init__(self, root, shot, final_size, output_size):
        try:
            from PIL import Image, ImageChops, ImageEnhance, ImageFilter, ImageOps
        except ImportError as exc:
            raise Invalid("Raster rendering requires Pillow in the Studio Python environment.") from exc
        self.image, self.chops, self.enhance, self.filters, self.ops = (
            Image, ImageChops, ImageEnhance, ImageFilter, ImageOps
        )
        self.root = root
        self.final_size = final_size
        self.size = output_size
        self.sx, self.sy = (output / final for output, final in zip(output_size, final_size))
        self.seed = int(shot["continuity"]["seed"])
        self.assets = {asset["id"]: asset for asset in shot["gimp"]["assets"]}
        self.layers = sorted(shot["gimp"]["layers"], key=lambda layer: layer["z_order"])
        self.effects = {layer["id"]: [] for layer in self.layers}
        self.filter_ids = set()
        for spec in shot["gimp"]["filters"]:
            self.effects[spec["layer_id"]].append(spec)
            self.filter_ids.add(spec["id"])
        self.cache = OrderedDict()
        self.cache_bytes = 0
        self.blend_modes = {
            "multiply": ImageChops.multiply, "screen": ImageChops.screen, "overlay": ImageChops.overlay,
            "darken": ImageChops.darker, "lighten": ImageChops.lighter,
        }
        self.operations = {
            "gaussian_blur": self.gaussian_blur, "opacity": self.opacity,
            "brightness_contrast": self.brightness_contrast, "glow": self.glow,
            "color_tone": self.color_tone, "grain": self.grain,
        }
        self.check_size(output_size)

    def check_size(self, size):
        require(size[0] * size[1] <= self.MAX_PASS_PIXELS, "raster pass", "pixel budget exceeded")

    def read_asset(self, asset_id, size, channel=None):
        key = (asset_id, size, channel)
        cached = self.cache.get(key)
        if cached is not None:
            self.cache.move_to_end(key)
            return cached

        asset = self.assets[asset_id]
        path = project_path(self.root, asset["path"])
        # Let libjpeg choose a downsampled decode before opening all source pixels.
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", self.image.DecompressionBombWarning)
                formats = ("PNG",) if path.suffix == ".png" else ("JPEG",)
                with self.image.open(path, formats=formats) as original:
                    require(original.width * original.height <= self.MAX_SOURCE_PIXELS, asset_id, "source pixel budget exceeded")
                    if original.format == "JPEG":
                        original.draft("RGB", size)
                    source = self.ops.exif_transpose(original)
                    if channel == "alpha":
                        require("A" in source.getbands() or "transparency" in source.info, asset_id, "mask has no alpha channel")
                        image = source.convert("RGBA").getchannel("A")
                    elif channel == "luma":
                        image = source.convert("L")
                    else:
                        image = source.convert("RGBA")
                        if asset["color_space"] == "linear":
                            lut = [byte(255 * (12.92 * (v / 255) if v / 255 <= 0.0031308 else
                                               1.055 * (v / 255) ** (1 / 2.4) - 0.055)) for v in range(256)]
                            image = self.with_alpha(image.convert("RGB").point(lut * 3), image.getchannel("A"))
        except (self.image.DecompressionBombWarning, self.image.DecompressionBombError) as exc:
            raise Invalid(f"{asset_id}: source pixel budget exceeded") from exc
        # Pillow's RGBA resize uses premultiplied color before returning straight alpha.
        if image.size != size:
            image = image.resize(size, self.image.Resampling.LANCZOS)
        cost = size[0] * size[1] * len(image.getbands())
        if cost <= self.CACHE_BYTES:
            while self.cache_bytes + cost > self.CACHE_BYTES:
                _, evicted = self.cache.popitem(last=False)
                self.cache_bytes -= evicted.width * evicted.height * len(evicted.getbands())
            self.cache[key] = image
            self.cache_bytes += cost
        return image

    @staticmethod
    def with_alpha(rgb, alpha):
        result = rgb.convert("RGBA")
        result.putalpha(alpha)
        return result

    def blur(self, image, x, y):
        radius = (x * self.sx, y * self.sy)
        return image.filter(self.filters.GaussianBlur(radius)) if any(radius) else image

    def gaussian_blur(self, image, props, _):
        x, y = props["radius_x_px"], props["radius_y_px"]
        return self.blur(image.convert("RGBa"), x, y).convert("RGBA") if x or y else image

    def opacity(self, image, props, _):
        amount = props["amount"]
        if amount == 1:
            return image
        alpha = image.getchannel("A").point([byte(value * amount) for value in range(256)])
        return self.with_alpha(image, alpha)

    def brightness_contrast(self, image, props, _):
        brightness, contrast = props["brightness"], props["contrast"]
        if not brightness and not contrast:
            return image
        table = [byte((value - 127.5) * (1 + contrast) + 127.5 + brightness * 255) for value in range(256)]
        return self.with_alpha(image.convert("RGB").point(table * 3), image.getchannel("A"))

    def color_tone(self, image, props, _):
        warmth, saturation = props["warmth"], props["saturation"]
        if not warmth and saturation == 1:
            return image
        rgb = self.enhance.Color(image.convert("RGB")).enhance(saturation)
        table = [byte(value + warmth * shift) for shift in (48, 0, -48) for value in range(256)]
        return self.with_alpha(rgb.point(table), image.getchannel("A"))

    def glow(self, image, props, _):
        strength, threshold, radius = props["strength"], props["threshold"], props["radius_px"]
        if not strength or threshold == 1:
            return image
        threshold_byte = threshold * 255
        bright = image.convert("L").point([byte((value - threshold_byte) / (1 - threshold)) for value in range(256)])
        visible = self.chops.multiply(bright, image.getchannel("A"))
        halo = self.with_alpha(image, visible)
        halo = self.gaussian_blur(halo, {"radius_x_px": radius, "radius_y_px": radius}, None)
        halo = self.opacity(halo, {"amount": strength}, None)
        return self.composite(halo, image, "screen")

    def grain(self, image, props, stamp):
        amount = props["amount"]
        if not amount:
            return image
        seed = f'{self.seed}|{stamp}|{props["seed_offset"]}'.encode("ascii")
        data = shake_256(seed).digest(image.width * image.height)
        noise = self.image.frombytes("L", image.size, data)
        rgb = image.convert("RGB")
        # Center the grain around zero before adding it to the original color.
        noise = noise.point([byte(128 + (value - 127.5) * amount * 0.5) for value in range(256)]).convert("RGB")
        return self.with_alpha(self.chops.add(rgb, noise, offset=-128), image.getchannel("A"))

    def composite(self, backdrop, source, mode):
        if mode != "normal":
            color = source.convert("RGB")
            blend = self.blend_modes[mode](backdrop.convert("RGB"), color)
            color = self.image.composite(blend, color, backdrop.getchannel("A"))
            source = self.with_alpha(color, source.getchannel("A"))
        return self.image.alpha_composite(backdrop, source)

    def make_layer(self, layer, frame, injected, pass_size, pose=None):
        layer_id = layer["id"]
        placement = layer.get("placement")
        if placement:
            x = math.floor(placement["x"] * self.sx + 0.5)
            y = math.floor(placement["y"] * self.sy + 0.5)
            width = max(1, math.floor((placement["x"] + placement["width"]) * self.sx + 0.5) - x)
            height = max(1, math.floor((placement["y"] + placement["height"]) * self.sy + 0.5) - y)
            size = (width, height)
        else:
            x = y = 0
            size = pass_size
        self.check_size(size)
        image = self.read_asset(layer["raster_id"], size)
        mask_id = layer.get("mask_id")
        mask = self.read_asset(mask_id, size, layer.get("mask_channel", "luma")) if mask_id else None
        for spec in self.effects[layer_id]:
            value = resolve_properties(spec, injected.get(spec["id"], {}))
            operation = spec["operation"]
            if operation == "mask_feather":
                mask = self.blur(mask, value["radius_px"], value["radius_px"])
            else:
                stamp = f'{frame}|{layer_id}|{spec["id"]}'
                image = self.operations[operation](image, value, stamp)
        if mask is not None:
            image = self.with_alpha(image, self.chops.multiply(image.getchannel("A"), mask))
        opacity = layer["opacity"] if pose is None else pose["opacity"]
        image = self.opacity(image, {"amount": opacity}, None)
        if pose is not None and (pose["x_px"] or pose["y_px"] or pose["rotation_deg"] or pose["scale"] != 1):
            angle = math.radians(pose["rotation_deg"])
            a = math.cos(angle) / pose["scale"]
            sine = math.sin(angle) / pose["scale"]
            ax, ay = size[0] * pose["anchor_x"], size[1] * pose["anchor_y"]
            ox, oy = ax + self.sx * pose["x_px"], ay + self.sy * pose["y_px"]
            matrix = (a, sine, ax - a * ox - sine * oy,
                      -sine, a, ay + sine * ox - a * oy)
            image = image.transform(size, self.image.Transform.AFFINE, matrix, self.image.Resampling.BICUBIC)
        if not placement:
            return image

        canvas = self.image.new("RGBA", pass_size)
        canvas.paste(image, (x, y))
        return canvas

    def render(self, frame, injected, selected, write_pass, poses=None):
        composite = self.image.new("RGBA", self.size)
        for layer in self.layers:
            image = self.make_layer(layer, frame, injected, self.size, poses.get(layer["id"]) if poses else None)
            if layer["id"] in selected:
                write_pass(layer["id"], image)
            composite = self.composite(composite, image, layer.get("blend_mode", "normal"))
        return composite


def output_png(root, directory, filename, image, *, compression=3):
    from PIL.PngImagePlugin import PngInfo

    require(type(compression) is int and 1 <= compression <= 6, "PNG", "invalid compression level")
    target = root / directory / filename
    require(project_path(root, f"{directory}/{filename}") == target, directory, "PNG output cannot use symlinks")
    target.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=target.parent, prefix=".raster-", delete=False) as pending:
        temporary = Path(pending.name)
    try:
        metadata = PngInfo()
        metadata.add(b"sRGB", b"\0")
        image.save(temporary, format="PNG", compress_level=compression, pnginfo=metadata)
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)


def read_states(path, shot, chunk):
    states = load(path)
    size = chunk["end_frame_exclusive"] - chunk["start_frame"]
    require(isinstance(states, list) and 1 <= len(states) <= size, "raster states", "expected an array of chunk frame states")
    filters = {spec["id"]: spec for spec in shot["gimp"]["filters"]}
    frames = {}
    for state in states:
        require(isinstance(state, dict) and state.keys() == {"frame", "continuity_state_id", "filters"},
                "raster state", "unknown or missing frame state fields")
        frame = state["frame"]
        require(type(frame) is int and chunk["start_frame"] <= frame < chunk["end_frame_exclusive"] and frame not in frames,
                "raster state", "duplicate frame or frame outside the chunk")
        require(state["continuity_state_id"] == shot["continuity"]["state_id"], "raster state", "continuity state mismatch")
        injected = state["filters"]
        require(isinstance(injected, dict) and injected.keys() <= filters.keys(), "raster state", "unknown filter or invalid state")
        for name, props in injected.items():
            resolve_properties(filters[name], props)
        frames[frame] = injected
    return frames


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-root", required=True, type=Path)
    parser.add_argument("--shot", required=True, type=Path)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--chunk", required=True)
    parser.add_argument("--quality", choices=("draft", "final"))
    parser.add_argument("--states", required=True, type=Path, help="JSON array of resolved JS frame states")
    parser.add_argument("--layer-pass", action="append", default=[], metavar="LAYER_ID")
    args = parser.parse_args()
    try:
        root = args.project_root.resolve()
        shot, manifest = load(args.shot), load(args.manifest)
        validate(shot, manifest)
        check_files(root, shot, manifest, None)
        chunk = next((item for item in manifest["chunks"] if item["id"] == args.chunk), None)
        require(chunk is not None, "raster worker", "unknown chunk")
        sequence = chunk["sequences"][args.quality or manifest["default_quality"]]
        states = read_states(args.states, shot, chunk)
        selected = set(args.layer_pass)
        require(selected <= {layer["id"] for layer in shot["gimp"]["layers"]}, "raster worker", "unknown layer pass")
        dimensions = lambda size: (int(size["width"]), int(size["height"]))
        renderer = RasterRenderer(root, shot, dimensions(manifest["target_resolution"]), dimensions(sequence["resolution"]))
        directory = sequence["directory"]
        for frame, injected in sorted(states.items()):
            filename = sequence["filename_pattern"] % frame

            def write_pass(layer_id, image):
                output_png(root, f"{directory}/raster/layers/{layer_id}", filename, image)

            result = renderer.render(frame, injected, selected, write_pass)
            output_png(root, f"{directory}/raster/composite", filename, result)
            print(json.dumps({"chunk": chunk["id"], "frame": frame}), flush=True)
    except (ValueError, OSError, RuntimeError) as exc:
        print(f"Raster worker: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
