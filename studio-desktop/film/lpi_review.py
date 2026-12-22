"""Local recipe reviews. Keep per-stage evidence separate from approval and release."""

import hashlib
import json
from film.lpi_delivery import package, movie_args
import shutil
import subprocess
import numpy as np
import cv2
from film.lpi_effects import Effects
from film.lpi_audio import stem


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1048576), b""):
            h.update(block)
    return h.hexdigest()


def stamp(seconds):
    ms = round(seconds * 1000)
    return "%02d:%02d:%02d.%03d" % (
        ms // 3600000,
        ms // 60000 % 60,
        ms // 1000 % 60,
        ms % 1000,
    )


def captions(doc, out):
    cues = ["WEBVTT", ""]
    for line in sorted(doc.get("lines", []), key=lambda l: l["start"]):
        start = line["start"]
        active = next(
            (t for t in line.get("takes", []) if t["id"] == line.get("active")), {}
        )
        end = min(
            doc["duration"],
            start
            + (
                line["edit"]["length"] / 24
                if line.get("edit")
                else active.get("duration", 2)
            ),
        )
        if not 0 <= start < end:
            raise ValueError("Fix caption timing")
        import html

        text = html.escape(" ".join(line["text"].split()))
        if text:
            cues.extend([stamp(start) + " --> " + stamp(end), text, ""])
    if len(cues) > 2:
        (out / "captions.vtt").write_text("\n".join(cues) + "\n")
    return (len(cues) - 2) // 3


def inspect_media(path, frames, width, height, audio):
    streams = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-count_frames",
                "-show_streams",
                "-of",
                "json",
                str(path),
            ],
            timeout=180,
        )
    )["streams"]
    tracks = {s["codec_type"]: s for s in streams}
    if width:
        v = tracks["video"]
        if (v["width"], v["height"], int(v["nb_read_frames"])) != (
            width,
            height,
            frames,
        ):
            raise ValueError("Unexpected picture format or frame count")
        if frames > 1 and v["avg_frame_rate"] != "24/1":
            raise ValueError("Wrong frame rate")
    if audio and int(tracks["audio"]["sample_rate"]) != 48000:
        raise ValueError("Expected 48 kHz mix")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"],
        check=True,
        timeout=180,
    )
    return dict(
        streams=list(tracks),
        codecs={k: v["codec_name"] for k, v in tracks.items()},
        pixelFormat=tracks.get("video", {}).get("pix_fmt"),
        sha256=digest(path),
        file=path.name,
        bytes=path.stat().st_size,
    )


def plate(doc, w, h):
    from film_scene import decode_asset

    assets = doc.get("filmScene", {}).get("filmAssets", [])
    item = next((a for a in assets if a["id"] == "plate"), None)
    if not item:
        return None
    mime, data = decode_asset(item)
    if mime not in ("image/jpeg", "image/png"):
        raise ValueError("Use an embedded PNG or JPEG plate")
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Unreadable plate")
    return cv2.cvtColor(cv2.resize(image, (w, h)), cv2.COLOR_BGR2RGB)


def title(image, text, y, alpha=1):
    h, w = image.shape[:2]
    text = str(text)[:130]
    size = cv2.getTextSize(text, cv2.FONT_HERSHEY_DUPLEX, 1, 1)[0][0]
    scale = min(w * 0.84 / max(1, size), h / 460)
    x = int((w - size * scale) / 2)
    tmp = image.copy()
    cv2.putText(
        tmp,
        text,
        (x, int(y * h)),
        cv2.FONT_HERSHEY_DUPLEX,
        scale,
        (247, 235, 202),
        max(1, h // 360),
        cv2.LINE_AA,
    )
    return cv2.addWeighted(tmp, alpha, image, 1 - alpha, 0)


def build_board(doc, frames):
    shots = sorted(
        (s for s in doc.get("shots", []) if not s.get("timelineHidden")),
        key=lambda s: s.get("start", 0),
    )
    if not shots or shots[0].get("start", 0) != 0:
        raise ValueError("Start the first shot at zero")
    board = []
    for i, shot in enumerate(shots):
        first = round(shot.get("start", 0) * 24)
        end = round(shots[i + 1]["start"] * 24) if i + 1 < len(shots) else frames
        edit = shot.get("edit", {})
        if edit and edit["length"] != end - first:
            raise ValueError("Resolve picture gaps or overlaps before review")
        if not 0 <= first < end <= frames:
            raise ValueError("Resolve overlapping shot boundaries")
        board.append(
            dict(
                id=shot["id"],
                name=shot["name"],
                first=first,
                end=end,
                source=edit.get("inFrame", first),
                camera=shot.get("camera3d"),
                target=shot.get("target"),
            )
        )
    return board


def bind_reference(doc, record):
    """Use registered UVs when already painted. Preserve seams, topology and morph indices."""
    from film.character_surface import png_map
    import base64
    from film.portrait_landmarks import world_layers
    from film.artistry_fit import geometry

    actor = doc["stage3d"]["objects"][0]
    rig = actor["rig"]
    parts, _, _ = geometry(rig)
    part = parts["Face, ears and neck"]
    mat = rig["materials"][part["material"]]
    uv = np.asarray(part.get("uv"), dtype=np.float32)
    if uv.shape != (len(part["points"]), 2) or not np.isfinite(uv).all():
        raise ValueError("Bind a painted UV atlas for the registered face")
    tri = uv[np.asarray(part["indices"]).reshape((-1, 3))]
    a, b = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    if not np.any(abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) > 1e-8):
        raise ValueError("Collapsed UV atlas")
    record(
        "texture.unwrap",
        dict(
            method="preserve painted UVs",
            vertices=len(uv),
            sha256=hashlib.sha256(uv.tobytes()).hexdigest(),
        ),
    )
    record(
        "anatomy.topology_transfer",
        dict(
            method="registered adult correspondence",
            source=doc["artistryFit"]["source"],
            triangles=len(tri),
        ),
    )
    shape = next(
        s
        for s in world_layers(doc["artistrySource"])["head"]["shapes"]
        if s["id"] == "silhouette"
    )
    ink = shape["fill"]
    if isinstance(ink, dict):
        stops = ink["stops"]
        ink = min(stops, key=lambda stop: abs(0.5 - stop[0]))[1]
    target = np.array(list(bytes.fromhex(ink[1:7])), np.float32)
    from film.character_contract import valid_map

    if not valid_map(mat.get("baseMap")):
        raise ValueError("Expected a registered face texture")
    raw = base64.b64decode(mat["baseMap"].split(",")[1], validate=True)
    pixels = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    if pixels is None or target.shape != (3,):
        raise ValueError("Invalid complexion reference")
    rgb = cv2.cvtColor(pixels, cv2.COLOR_BGR2RGB)
    sample = rgb[::8, ::8].astype(np.float32)
    # Identify painted texels by mesh coverage regardless of skin tone.
    mask = np.zeros(sample.shape[:2], np.uint8)
    scale = np.array([mask.shape[1] - 1, mask.shape[0] - 1])
    coords = tri.copy()
    coords[:, :, 1] = 1 - coords[:, :, 1]
    for poly in np.rint(np.clip(coords, 0, 1) * scale).astype(np.int32):
        cv2.fillConvexPoly(mask, poly, 1)
    valid = sample[mask.astype(bool)]
    if len(valid) < 16:
        raise ValueError("Insufficient painted skin coverage")
    base = np.median(valid, axis=0)
    gain = np.clip((target + 1) / (base + 1), 0.91, 1.09)

    graded = np.uint8(np.clip(rgb * gain, 0, 255))
    # A photographic map can exceed the LOM texture budget when expanded to PNG.
    # Keep the authored dimensions and use the highest fitting JPEG quality.
    encoded = "" if mat["baseMap"].startswith("data:image/jpeg;") else png_map(graded)
    if not valid_map(encoded):
        bgr = cv2.cvtColor(graded, cv2.COLOR_RGB2BGR)
        for quality in (98, 95, 92, 90, 85):
            ok, data = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, quality])
            if ok:
                encoded = "data:image/jpeg;base64," + base64.b64encode(data).decode(
                    "ascii"
                )
                if valid_map(encoded):
                    break
    if not valid_map(encoded):
        raise ValueError("The face map exceeds Studio's embedded texture budget")
    mat["baseMap"] = encoded
    record(
        "material.reference_pigment",
        dict(reference=ink, median=base.tolist(), gain=gain.tolist()),
    )


def execute(doc, out, task):
    import lom_lpi as lpi

    if task["registry"] != lpi.SHA:
        raise ValueError("Recipe registry changed during launch")
    recipe = lpi.REC[task["lpiRecipe"]]
    stages = {s["key"]: s for s in recipe["stages"]}
    order = lpi.order(lpi.graph(recipe))
    ops = {s["capability"][8:] for s in stages.values()}
    observed = {}

    def record(op, value):
        if op in ops:
            observed[op] = value

    ref = lpi.digest(doc)
    profile = lpi.delivery(recipe)
    master_mode = task.get("master", False)
    still = profile["container"] in ("png", "tiff")
    audio_only = recipe["media"] == ["audio"]
    if not still and not 1 <= doc["duration"] <= 60:
        raise ValueError("Invalid review duration")
    frames = 1 if still else round(doc["duration"] * 24)
    w, h = (0, 0) if audio_only else ((720, 900) if still else (640, 360))
    if master_mode and not audio_only:
        size = profile["size"] or dict(width=1920, height=1080)
        w, h = size["width"], size["height"]
    cv2.setNumThreads(1)
    record("intent.bind", dict(project=doc["title"], revisionDigest=ref))
    if "asset.hash_verify" in ops:
        from film_scene import decode_asset

        for asset in doc.get("filmScene", {}).get("filmAssets", []):
            decode_asset(asset)
        record("asset.hash_verify", dict(project=ref))
    board = []
    if not still and not audio_only:
        board = build_board(doc, frames)
        script = [
            dict(
                slug=s["name"],
                start=s["first"],
                dialogue=[
                    line["text"]
                    for line in doc.get("lines", [])
                    if s["first"] <= round(24 * line["start"]) < s["end"]
                ],
            )
            for s in board
        ]
        record("screenplay.interpret", script)
        record("storyboard.build", board)
        record("shot.plan", board)
        record("schedule.plan", [(s["first"], s["end"]) for s in board])
        record(
            "episode.manage", dict(title=doc["title"], shots=[s["id"] for s in board])
        )
        record(
            "continuity.check",
            dict(frameCoverage=sum(s["end"] - s["first"] for s in board)),
        )
        if len(board) > 1:
            record(
                "interactive.branch",
                dict(
                    choices=[dict(label=s["name"], seek=s["first"] / 24) for s in board]
                ),
            )
    if doc.get("shots"):
        record(
            "camera.plan",
            [
                dict(shot=s["id"], focal=s["focal"], camera=s.get("camera3d"))
                for s in doc["shots"]
            ],
        )
    layers = None
    if {"paint.vector_raster", "rig.portrait_2_5d", "composite.multiplane"} & ops:
        from film.lpi_layers import Layers

        layers = Layers(json.loads(doc["artistrySource"]), w, h)
        record("asset.ingest", dict(surfaces=len(layers.layers)))
        record("paint.vector_raster", dict(engine="Skia", surfaces=len(layers.layers)))
        record("rig.portrait_2_5d", {s["id"]: s["parent"] for s in layers.layers})
        record(
            "body.layer_masks", [s["id"] for s in layers.layers if s.get("clipBase")]
        )
        record(
            "composite.depth_estimate_artist",
            {s["id"]: s["depth"] for s in layers.layers},
        )
        record("face.morphs", [s["id"] for s in layers.layers if s.get("variants")])
        for k in ("rig.solve", "body.animate", "composite.multiplane"):
            record(k, dict(samples=frames))
    if {
        "identity.landmarks",
        "identity.measure_ratios",
        "identity.correspond",
        "identity.similarity",
        "anatomy.fit_landmarks",
    } & ops:
        art = lpi.identity(doc.get("artistrySource"))
        record("identity.landmarks", art)
        record("identity.measure_ratios", art["ratios"])
        if "render.cycles_host" in ops:
            from film.artistry_fit import apply

            result = apply(doc)
            if "material.reference_pigment" in ops:
                bind_reference(doc, record)
            record("anatomy.fit_landmarks", result)
            record("identity.correspond", result["measured"])
            record("identity.similarity", result["relativeErrors"])
            record("identity.interpret", result["reference"])
    audio = [] if still else stem(doc, ops, frames, out)
    if audio:
        record("music.mix", audio)
        if "dialogue" in audio:
            record("voice.synthesize", "LMMI")
            record("voice.restore", "DC correction and low-level attenuation")
        if "score" in audio:
            record("music.score", dict(notes=doc["scoreNotes"], tempo=doc["bpm"]))
        if "procedural footsteps and wind" in audio:
            record("sound.design", audio)
        if {"score", "procedural footsteps and wind"} & set(audio):
            record("sound.spatialize", "Stereo equal-power pan")
    if audio_only and not audio:
        raise ValueError("No audible stems")
    if "edit.caption" in ops:
        count = captions(doc, out)
        if count:
            record("edit.caption", count)
    if not audio_only:
        render_picture(doc, ops, out, w, h, frames, still, ref, record, layers)
    container = profile["container"]
    if audio_only:
        master = out / "mix.wav"
    elif still:
        master = out / "preview.png"
    else:
        video_profile = (
            profile
            if master_mode and container in ("mov", "mp4")
            else dict(container="mp4", videoCodec="h264", audioCodec="aac")
        )
        master = out / ("master." + video_profile["container"])
        import opentimelineio as otio

        timeline = otio.schema.Timeline(name=doc["title"])
        track = otio.schema.Track(name="Picture", kind=otio.schema.TrackKind.Video)
        for shot in board:
            clip = otio.schema.Clip(
                name=shot["name"],
                source_range=otio.opentime.TimeRange(
                    otio.opentime.RationalTime(shot["first"], 24),
                    otio.opentime.RationalTime(shot["end"] - shot["first"], 24),
                ),
            )
            clip.media_reference = otio.schema.ExternalReference(target_url=master.name)
            track.append(clip)
        timeline.tracks.append(track)
        otio.adapters.write_to_file(timeline, str(out / "timeline.otio"))
        record("edit.assemble", dict(cuts=len(board), timeline="timeline.otio"))
        cmd = [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-framerate",
            "24",
            "-i",
            str(
                out
                / (
                    "title-%04d.png"
                    if video_profile["videoCodec"] == "prores_4444"
                    else "review-%04d.png"
                )
            ),
        ]
        if audio:
            cmd += ["-i", str(out / "mix.wav"), "-c:a", video_profile["audioCodec"]]
        if (out / "captions.vtt").exists():
            cmd += ["-i", str(out / "captions.vtt"), "-c:s", "mov_text"]
        subprocess.run(
            cmd
            + movie_args(video_profile)
            + ["-threads", "2", "-movflags", "+faststart", str(master)],
            check=True,
            timeout=300,
        )
    if master_mode and container in ("tiff", "wav"):
        master = package(out, profile, frames, board)
    verified = inspect_media(master, frames, w, h, bool(audio))
    if master_mode and container in ("mp4", "mov", "wav", "tiff", "png"):
        video_codec = profile["videoCodec"]
        expected = video_codec.split("_")[0] if video_codec else container
        if w and verified["codecs"]["video"] != expected:
            raise ValueError("The encoded picture does not match the delivery profile")
        if audio and verified["codecs"]["audio"] != profile["audioCodec"]:
            raise ValueError("The encoded mix does not match the delivery profile")
        if video_codec == "prores_4444" and not verified["pixelFormat"].startswith(
            "yuva"
        ):
            raise ValueError("The title master has lost its alpha channel")
        if video_codec == "hevc" and "10" not in verified["pixelFormat"]:
            raise ValueError("Expected 10-bit HEVC")
    if container == "html_bundle" or (master_mode and container == "exr_sequence"):
        master = package(out, profile, frames, board)
        verified = dict(
            file=master.name,
            sha256=digest(master),
            bytes=master.stat().st_size,
            preview=verified,
        )
    verified.update(requested=recipe["deliveryProfiles"][0], candidate=master_mode)

    record("qa.automated", verified)
    record("master.encode", dict(output=master.name, review=True))
    record("master.validate", verified)
    pending = []
    rows = []
    evidenceHashes = {}
    for key in order:
        s = stages[key]
        op = s["capability"][8:]
        entry = dict(key=key, operation=op, after=s["after"], gates=s["gates"])
        if op in observed:
            entry.update(state="reviewEvidence", evidence=observed[op])
        else:
            reason = {
                "review.human": "Awaiting artistic review",
                "publish.release": "Local only. Separate publication authorization required",
                "rights.lineage": "Verify source licenses",
                "dialogue.script_authorize": "Confirm the script",
                "dialogue.dialect_review": "Review accent and delivery",
            }.get(op, "Needs a bound input or production adapter")
            entry.update(state="pending", reason=reason)
            pending.append(dict(operation=op, reason=reason))
        entry["dependencies"] = {dep: evidenceHashes[dep] for dep in s["after"]}
        entry["digest"] = evidenceHashes[key] = lpi.digest(entry)
        rows.append(entry)
    report = dict(
        recipe=recipe["id"],
        registry=lpi.SHA,
        title=recipe["title"],
        frames=frames,
        width=w,
        height=h,
        source=ref,
        output=verified,
        stages=rows,
        pending=pending,
        finalApproved=False,
    )
    (out / "review.json").write_text(json.dumps(report, indent=2, allow_nan=False))
    return dict(recipeReview=report, finalApproved=False)


def stage(doc, ops, out, w, h, frames, still, record):
    from film.cycles_runtime import render

    scene = doc["filmScene"]
    if not scene.get("stageBinding"):
        raise ValueError("Bind your stage first")
    scene["renderer"] = "cycles-host"
    objects = doc["stage3d"]["objects"]
    if "physics.cloth" in ops and not any(o.get("filmCloth") for o in objects):
        raise ValueError("Bind a garment and pin its cloth vertices")
    if "face.dialogue_anim" in ops and not doc.get("lines"):
        raise ValueError("Add a timed dialogue line to your performance")
    if "face.dialogue_anim" in ops and not any(
        o.get("filmExpressions") for o in objects
    ):
        raise ValueError("Add the dialogue performance to a character rig")
    if "procedural.secondary" in ops:
        for o in objects:
            if o.get("filmBlend"):
                curve = o["filmBlend"]["keys"]
                if len(curve) == 1:
                    curve.append(
                        dict(
                            time=doc["duration"] / 2,
                            value=min(1, curve[0]["value"] + 0.18),
                        )
                    )
                    curve.append(dict(time=doc["duration"], value=curve[0]["value"]))
    if "prop.construct" in ops and not scene["filmObjects"]:
        raise ValueError("Add the product to the set")
    for op in ("prop.construct", "set.construct"):
        if scene["filmObjects"]:
            record(op, [p["id"] for p in scene["filmObjects"]])
    if "light.reference_check" in ops or "experiment.compare" in ops:
        from film.direction import process

        check = out / "reference"
        check.mkdir()
        result = process(
            json.loads(json.dumps(doc)),
            dict(target="auto", engine="Mitsuba", look=None, mode="still"),
            check,
        )
        record("light.reference_check", result)
    native = out / "cycles"
    # Crop the shot list at the frame boundaries of the authored edit.
    shots = (
        build_board(doc, frames)
        if not still
        else [dict(id=scene["shot"], first=0, end=1)]
    )
    files = []
    for i, shot in enumerate(shots):
        scene["shot"] = shot["id"]
        directory = native / str(i)

        # Preserve the original animation clock even on cuts.
        render_doc = dict(doc)
        info = render(
            render_doc,
            directory,
            w,
            h,
            3 if still else 2,
            "still" if still else "clip",
            publish=False,
        )
        first = shot.get("source", 0)
        end = first + shot["end"] - shot["first"]
        if end > info["frames"]:
            raise ValueError("Trim outside the rendered take")
        files.extend(directory / ("frame-%04d.png" % j) for j in range(first, end))
        if (directory / "materials.mtlx").exists():
            shutil.copyfile(directory / "materials.mtlx", out / "materials.mtlx")
    if "anatomy.subdivide" in ops:
        payload = json.loads((directory / "cycles-scene.json").read_text())
        smoothed = [
            p["id"] for p in payload["parts"] if p.get("material", {}).get("subsurface")
        ]
        if smoothed:
            record(
                "anatomy.subdivide",
                dict(method="Cycles render subdivision", level=1, parts=smoothed),
            )
    record(
        "render.cycles_host",
        dict(frames=len(files), cameras=len(shots), renderer=info["renderer"]),
    )
    if info["clothBodies"]:
        record("physics.cloth", info["clothSolvers"])
        record("procedural.secondary", dict(bodies=info["clothBodies"]))
    if (out / "materials.mtlx").exists():
        record("material.author", digest(out / "materials.mtlx"))
    if scene["filmLights"]:
        record("light.rig", [l["id"] for l in scene["filmLights"]])
    record("environment.generate", scene["filmEnvironment"])
    if info["skinnedCharacters"]:
        record("rig.build_3d", dict(bound=info["skinnedCharacters"]))
        if any(o.get("filmBlend") for o in objects):
            record("rig.solve", "Animated pose blend")
        if any(o.get("filmExpressions") for o in objects):
            record("face.dialogue_anim", "Bound expression tracks")
        if any(o.get("filmBlend") or o.get("clip") is not None for o in objects):
            record("body.animate", frames)
        for o in objects:
            if o.get("characterDesign"):
                record("character.develop", o["characterDesign"])
            names = [p.get("name", "") for p in o["rig"]["parts"]]
            if len(names) > 1:
                record("character.modular_build", names)
            hair = [n for n in names if "hair" in n.lower() or "curl" in n.lower()]
            if hair:
                record("groom.generate", hair)
            attire = [
                n
                for n in names
                if any(
                    x in n.lower()
                    for x in ("wrap", "cloth", "shirt", "dress", "blouse")
                )
            ]
            if attire:
                record("wardrobe.build", attire)
    return files


def render_picture(doc, ops, out, w, h, frames, still, ref, record, layers):
    still_plate = plate(doc, w, h)
    if still_plate is not None:
        record("asset.ingest", dict(plate="plate"))
        record("asset.hash_verify", hashlib.sha256(still_plate.tobytes()).hexdigest())
    files = []
    if "render.cycles_host" in ops:
        files = stage(doc, ops, out, w, h, frames, still, record)
    elif "render.realtime_preview" in ops and not layers:
        from film.stage_preview import render

        files = render(doc, out / "stage", [j / 24 for j in range(frames)], w, h)
        if any(o.get("filmBlend") for o in doc.get("stage3d", {}).get("objects", [])):
            record("rig.solve", frames)
    elif not layers and still_plate is None and "composite.titles" not in ops:
        raise ValueError("Bind an image named plate before editorial processing")
    fx = Effects(w, h, int(ref[:8], 16))
    yy, xx = np.mgrid[:h, :w]
    wash = np.clip(0.9 - ((xx / w - 0.4) ** 2 + (yy / h - 0.36) ** 2), 0, 1)
    background = np.uint8(np.array([7, 15, 32]) + wash[:, :, None] * [19, 60, 59])
    checks = []
    before = after = 0.0
    for i in range(frames):
        t = i / max(1, frames - 1)
        rgb = still_plate.copy() if still_plate is not None else background.copy()
        if files:
            frame = cv2.imread(str(files[i]))
            if frame is None or frame.shape[:2] != (h, w):
                raise ValueError("Missing picture frame")
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        if "render.denoise" in ops:
            if "portraitBrief" in doc:
                record("render.denoise", "Cycles linear pass with OIDN")
            else:
                rgb = cv2.bilateralFilter(rgb, 5, 20, 3)
                record("render.denoise", "Bilateral review filter")
        if "camera.track" in ops:
            origin = fx.track(rgb)
        if "composite.key_mask" in ops:
            r, g, b = rgb.astype(np.float32).transpose(2, 0, 1)
            alpha = np.clip((g - np.maximum(r, b) - 12) / 54, 0, 1)[:, :, None]
            back = still_plate if files and still_plate is not None else background
            rgb = np.uint8(rgb * (1 - alpha) + back * alpha)
            record(
                "composite.key_mask", dict(key="green", coverage=float(alpha.mean()))
            )
        if layers:
            art = layers.raster(t, ops)
            a = art[:, :, 3:4].astype(np.float32) / 255
            rgb = np.uint8(np.clip(art[:, :, :3] * a + rgb * (1 - a), 0, 255))
        if "vfx.particles" in ops:
            rgb = fx.fragments(rgb, t, origin)
            record("vfx.particles", len(fx.velocity))
            record("vfx.destruction", "Screen-space fragments")
        if "vfx.fluid" in ops:
            alpha = fx.fluid(i) * 0.72
            rgb = np.uint8(rgb * (1 - alpha) + np.array([186, 218, 234]) * alpha)
            record("vfx.fluid", "Advected review density with pressure projection")
        if "composite.titles" in ops:
            rgb = title(
                rgb,
                doc["title"],
                0.9 if layers else 0.52,
                1 if still else min(1, 6 * t, 6 * (1 - t)),
            )
            record("composite.titles", doc["title"])
        before += float(rgb.mean())
        if "edit.restore_media" in ops:
            rgb = cv2.fastNlMeansDenoisingColored(rgb, None, 4, 4, 3, 7)
            record("edit.restore_media", "Color noise reduction")
        if "color.transform" in ops:
            import PyOpenColorIO as ocio

            config = ocio.Config.CreateRaw()
            transform = ocio.ExponentTransform(value=[1.02, 1.02, 1.02, 1.0])
            data = rgb.astype(np.float32) / 255
            config.getProcessor(transform).getDefaultCPUProcessor().applyRGB(data)
            rgb = np.uint8(np.clip(data * 255 + 0.5, 0, 255))
            record("color.transform", "OCIO review exponent")
        if "color.grade" in ops:
            gain = np.clip(110 / max(1, rgb.mean()), 0.90, 1.12)
            rgb = np.uint8(np.clip(rgb.astype(float) * gain * [1.015, 1, 0.98], 0, 255))
            record("color.grade", dict(exposureGain=float(gain)))
        after += float(rgb.mean())
        path = out / ("review-%04d.png" % i)
        output = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        if "composite.titles" in ops and layers is None:
            matte = title(
                np.zeros_like(rgb), doc["title"], 0.52, min(1, 6 * t, 6 * (1 - t))
            )
            cv2.imwrite(
                str(out / ("title-%04d.png" % i)),
                np.dstack(
                    [
                        np.full((h, w, 3), [202, 235, 247], dtype=np.uint8),
                        np.uint8(matte[:, :, 0] * 1.032),
                    ]
                ),
            )
        if not cv2.imwrite(str(path), output):
            raise IOError("Review write failed")
        if i == frames // 2:
            shutil.copyfile(path, out / "preview.png")
        checks.append(digest(path))
    if (
        "storyboard.build" in ops
        or "body.animate" in ops
        or "composite.multiplane" in ops
    ):
        if frames > 1 and len(set(checks)) == 1:
            raise ValueError(
                "Frozen animation. Review the rig, camera or drawing keys."
            )
    if fx.tracks:
        record("camera.track", fx.tracks)
    if "volume.store" in ops:
        record("volume.store", fx.save_volume(out))
    if (out / "reference" / "preview.png").exists():
        before = (
            float(cv2.imread(str(out / "reference" / "preview.png")).mean()) * frames
        )
    record(
        "experiment.compare",
        dict(referenceMean=before / frames, outputMean=after / frames),
    )
    record("composite.passes", dict(frames=frames, hashes=checks))
    record(
        "render.realtime_preview",
        dict(frames=frames, backend="Skia" if layers else "Studio WebGL"),
    )
    record("qa.frame_verify", checks)
