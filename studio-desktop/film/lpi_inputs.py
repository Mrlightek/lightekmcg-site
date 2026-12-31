"""Shared, provider-independent prerequisites for the local LPI review executor."""

import base64
import io
import json
import math
import wave

from film_scene import decode_asset

def review_renderer(doc):
    """Native standalone by default; the Session adapter is an explicit choice."""
    return "cycles-core" if (doc.get("filmScene") or {}).get("renderer") in ("cycles-host","cycles-core") else "cycles"

def portrait_renderer(doc):
    selected=(doc.get("portraitBrief") or {}).get("renderer",review_renderer(doc))
    return "cycles-core" if selected=="cycles-host" else selected

RATE=48000
LAYER_OPS={"paint.vector_raster","rig.portrait_2_5d","composite.multiplane"}
IDENTITY_OPS={"identity.landmarks","identity.measure_ratios","identity.correspond","identity.similarity","anatomy.fit_landmarks"}
DIALOGUE_OPS={"music.mix","face.dialogue_anim","voice.restore","edit.caption","episode.manage"}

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



def take_segments(doc, frames):
    """Read the exact PCM ranges consumed by the mix, without creating output."""
    lines=[]
    n=frames*2000
    for line in doc.get("lines",[]):
        take=next((t for t in line.get("takes",[]) if t["id"]==line.get("active")),None)
        if not take:
            continue
        data=take.get("audio","")
        if not data.startswith("data:audio/wav;base64,"):
            raise ValueError("Choose an embedded WAV dialogue take")
        try:
            with wave.open(io.BytesIO(base64.b64decode(data.split(",")[1],validate=True))) as f:
                if f.getnchannels()!=1 or f.getsampwidth()!=2 or not f.getframerate():
                    raise ValueError("Expected mono PCM16 dialogue take")
                rate=f.getframerate()
                edit=line.get("edit",{})
                first=round(edit.get("inFrame",0)*rate/24)
                count=round(edit["length"]*rate/24) if "length" in edit else f.getnframes()-first
                if not 0<=first<first+count<=f.getnframes():
                    raise ValueError("Invalid dialogue take trim")
                f.setpos(first)
                pcm=f.readframes(count)
                if len(pcm)!=count*2:
                    raise ValueError("Incomplete PCM dialogue take")
                start=line["start"]
                offset=round(start*RATE)
                if offset<0 or offset+round(count*RATE/rate)>n:
                    raise ValueError("Extend the timeline to fit the entire dialogue take")
                lines.append((start,rate,pcm))
        except (wave.Error,EOFError,TypeError,KeyError,OverflowError) as exc:
            raise ValueError("Unreadable PCM dialogue recording") from exc
    return lines


def cycles_stage_blockers(doc):
    scene=doc.get("filmScene") or {}
    if not scene.get("stageBinding"):
        return ["Bind a Cycles stage before rendering this recipe"]
    try:
        from film_scene import validate
        from film_binding import validate as validate_binding
        validate(scene,doc["shots"],doc["duration"])
        validate_binding(doc)
        objects=doc["stage3d"]["objects"]
        if any(o["kind"]!="character" for o in objects):
            raise ValueError("Cycles requires rigged stage characters; construct set geometry in the film scene")
        if any(o["shape"] not in ("cube","rectangle","billboard") or o.get("filmMotion") for o in scene["filmObjects"]):
            raise ValueError("Cycles requires static film-set cubes and planes")
    except (ValueError,KeyError,TypeError,ArithmeticError) as exc:
        return ["Cycles stage: "+str(exc)[:180]]
    return []


def review_blockers(doc,ops,profile,audio_only):
    """Match the actual review branches, in the same project coordinate system."""
    errors=[]
    scene=doc.get("filmScene") or {}
    objects=(doc.get("stage3d") or {}).get("objects",[])
    assets=scene.get("filmAssets",[])
    still=profile["container"] in ("png","tiff")
    duration=doc.get("duration",0)
    valid_duration=type(duration) in (int,float) and math.isfinite(duration) and 1<=duration<=60
    frames=1 if still else round(duration*24) if valid_duration else 0
    if not still and not valid_duration:
        errors.append("Choose a review shot between one and 60 seconds")
    if not still and not audio_only and frames:
        try:
            board=build_board(doc,frames)
            if profile["container"]=="html_bundle" and len(board)<2:
                errors.append("Author two or more shots to create branch choices")
            if "render.cycles_host" in ops and any(s["source"]+s["end"]-s["first"]>frames for s in board):
                errors.append("Trim outside the rendered source range")
        except (ValueError,KeyError,TypeError,ArithmeticError) as exc:
            errors.append(str(exc) if isinstance(exc,ValueError) else "Invalid picture edit")
    if LAYER_OPS & ops or IDENTITY_OPS & ops:
        try:
            from artistry.contract import validate
            raw=doc.get("artistrySource")
            if not isinstance(raw,str):
                raise ValueError("Attach editable Artistry source for this recipe")
            validate(json.loads(raw))
            if IDENTITY_OPS & ops:
                from film.portrait_landmarks import from_bytes,validate as ratios_valid
                ratios_valid(from_bytes(raw.encode()))
        except (ValueError,KeyError,TypeError,ArithmeticError,AttributeError) as exc:
            errors.append("Artistry source: "+str(exc)[:180])
    if not audio_only and not (LAYER_OPS & ops or {"render.cycles_host","render.realtime_preview","composite.titles"} & ops):
        plate=next((a for a in assets if a.get("id")=="plate"),None)
        if not plate:
            errors.append("Bind an image named plate before editorial processing")
        else:
            try:
                mime,_=decode_asset(plate)
                if mime not in ("image/png","image/jpeg"):
                    raise ValueError("Use an embedded PNG or JPEG plate")
            except ValueError as exc:
                errors.append(str(exc))
    if "asset.hash_verify" in ops:
        for asset in assets:
            try:decode_asset(asset)
            except ValueError as exc:errors.append(str(exc))
    if "render.cycles_host" in ops:
        errors.extend(cycles_stage_blockers(doc))
    if "render.realtime_preview" in ops and not LAYER_OPS & ops and not objects:
        errors.append("Author a visible 3D stage for realtime preview")
    if "physics.cloth" in ops and not any(o.get("filmCloth") for o in objects):
        errors.append("Bind a garment and pin its cloth vertices")
    if {"prop.construct","set.construct"} & ops and not scene.get("filmObjects"):
        errors.append("Add the required product or environment objects to the set")
    if "face.dialogue_anim" in ops:
        if not doc.get("lines"):errors.append("Add a timed dialogue line to your performance")
        if not any(o.get("filmExpressions") for o in objects):errors.append("Bind dialogue expression tracks to a character rig")
    if "voice.synthesize" in ops:
        brief=doc.get("portraitBrief") or {}
        if not brief.get("text") or not brief.get("voice"):
            errors.append("Add a portrait dialogue brief with text and voice")
    if "edit.caption" in ops and not any(line.get("text","").strip() for line in doc.get("lines",[])):
        errors.append("Add timed text for the caption track")
    if "music.score" in ops or doc.get("music") and doc.get("scoreNotes"):
        notes=doc.get("scoreNotes") or []
        if not notes:errors.append("Add notes to the Studio score lane")
        elif any(type(note) not in (int,float) or not math.isfinite(note) or not 0<=note<=127 for note in notes):
            errors.append("Invalid score note")
    if not still:
        bpm=doc.get("bpm",96)
        if type(bpm) not in (int,float) or not 20<=bpm<=360:errors.append("Invalid score tempo")
    lines=[]
    if frames and not still and DIALOGUE_OPS & ops and "voice.synthesize" not in ops:
        try:lines=take_segments(doc,frames)
        except (ValueError,TypeError,KeyError,ArithmeticError) as exc:errors.append(str(exc))
        if {"voice.restore","face.dialogue_anim"} & ops and not lines:
            errors.append("Record or generate a selected dialogue take first")
    if audio_only or "music.mix" in ops:
        if not (lines or {"voice.synthesize","music.score","sound.design"} & ops or doc.get("music") and doc.get("scoreNotes")):
            errors.append("Create or select the audible stems required for the mix")
    return list(dict.fromkeys(errors))


def runtime_modules(ops,profile,audio_only,master=False,doc=None):
    modules={"numpy","cv2"}
    if LAYER_OPS & ops:modules.add("skia")
    if "color.transform" in ops:modules.add("PyOpenColorIO")
    if master and profile["container"]=="exr_sequence":modules.add("OpenImageIO")
    if not audio_only and profile["container"] not in ("png","tiff"):modules.add("opentimelineio")
    if "render.cycles_host" in ops:
        modules.update(("MaterialX","opentimelineio","OpenImageIO"))
        objects=((doc or {}).get("stage3d") or {}).get("objects",[])
        if any(o.get("filmCloth") and o["filmCloth"].get("solver")!="pbd" for o in objects):
            modules.add("pybullet")
    if "render.cycles_host" in ops and {"light.reference_check","experiment.compare"} & ops:
        modules.update(("mitsuba","OpenEXR","PyOpenColorIO","MaterialX","opentimelineio","OpenImageIO"))
    return sorted(modules)


def verify_runtime_inputs(modules,renderer=None,volume=False,sparse_stage=False,portrait=False,denoise=False):
    """Called in the exact configured worker interpreter before allocating a job."""
    import importlib
    for name in modules:
        importlib.import_module(name)
    if renderer:
        provider=importlib.import_module("film."+("cycles_standalone" if renderer=="cycles" else "cycles_runtime"))
        probe=provider.inventory()
        if probe["status"]!="available":
            raise RuntimeError(probe.get("reason","Selected Cycles renderer unavailable"))
        # A version response does not prove image output. Exercise the real
        # installed executable in a small isolated job before admission.
        if renderer in ("cycles","cycles-core","cycles-host"):
            from pathlib import Path
            from tempfile import TemporaryDirectory
            from film.verify_runtime import exercise
            with TemporaryDirectory() as scratch:
                if not exercise("Cycles Standalone" if renderer=="cycles" else "Cycles",Path(scratch)):
                    raise RuntimeError("Selected Cycles renderer failed its native radiance probe")
    if volume:
        try:importlib.import_module("openvdb")
        except ImportError:importlib.import_module("pyopenvdb")
    if sparse_stage:
        from film.openvdb_runtime import inventory
        probe=inventory()
        if probe["status"]!="available":
            raise RuntimeError(probe.get("reason","OpenVDB runtime unavailable"))

    if denoise:
        from film.native_worker import denoiser
        import numpy as np
        dn=denoiser(np)
        if not dn:raise RuntimeError("Repair the native OIDN denoiser before this delivery")
        try:
            plate=dn[0](np.ones((16,16,3),dtype=np.float32))
            if plate.shape!=(16,16,3) or not np.isfinite(plate).all():
                raise RuntimeError("OIDN denoiser produced invalid radiance")
        finally:dn[1]()
    if portrait:
        from film.human_author import verify_sources
        from film.episode_cast import surface
        verify_sources()
        surface(procedural=True)
