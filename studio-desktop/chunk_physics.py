"""Fixed-step simulation and Blender animation baking for lightweight shot proxies."""
import hashlib
import json
import math
from pathlib import Path
import random

from chunk_quality import QUALITIES, quality_for

PRESETS = {"none", "rigid_drop", "bounce", "collide", "cloth_sway", "pendulum_swing"}
CACHE_VERSION = 2
REST = (0, 0, 0, 0, ())


def valid_physics(job):
    events = job.get("physics")
    if events is None:
        return True
    motion = job.get("motion")
    if not isinstance(events, list) or len(events) > 48 or not motion:
        return False
    total, actors = motion["total"], len(job["cast"])
    if round(job.get("startOffset", 0)*24) + job["endFrame"] - job["startFrame"] > total:
        return False

    def number(value, low, high):
        return type(value) in (int, float) and low <= value <= high

    def vector(value, limit):
        return isinstance(value, list) and len(value) == 3 and all(number(v, -limit, limit) for v in value)

    last = 0
    required = {"name", "at", "actor", "partner", "mass", "restitution", "gravity", "wind", "preroll"}
    for event in events:
        if not isinstance(event, dict) or event.keys() != required:
            return False
        name, at, actor, partner = (event[k] for k in ("name", "at", "actor", "partner"))
        if (not isinstance(name, str) or name not in PRESETS or type(at) is not int or not last <= at < total
                or type(actor) is not int or not (-1 if name == "none" else 0) <= actor < actors
                or type(partner) is not int or not -1 <= partner < actors or (partner >= 0 and actor == partner)
                or (name != "collide" and partner != -1) or not number(event["mass"], .1, 100)
                or not number(event["restitution"], 0, 1) or not vector(event["gravity"], 30)
                or not vector(event["wind"], 20) or type(event["preroll"]) is not int
                or not 0 <= event["preroll"] <= 120):
            return False
        last = at
    return True


def physics_in_chunk(job):
    start = round(job.get("startOffset", 0)*24)
    end = start + job["endFrame"] - job["startFrame"]
    active = set()
    previous = 0
    for event in job.get("physics") or ():
        at, actor, partner = (event[k] for k in ("at", "actor", "partner"))
        if active and max(previous, start) < min(at, end):
            return True
        if at >= end:
            return False
        previous = at
        if event["name"] == "none":
            if actor == -1:
                active.clear()
            else:
                active.discard(actor)
        else:
            active.add(actor)
            if partner != -1:
                active.add(partner)
    return bool(active)


def rigid(event, poses, dt):
    """Advance box proxies against the ground and an optional lateral contact."""
    pose = poses[event["actor"]]
    partner = event["partner"]
    other = poses[partner] if partner >= 0 else None
    collide = event["name"] == "collide"
    mass = event["mass"]
    acceleration = [g + w/mass for g, w in zip(event["gravity"], event["wind"])]
    height = (0 if collide or pose[2] > .08 else 1.15)
    direction = -1 if other and other[0] < pose[0] else 1
    start = [pose[0], pose[1], pose[2]]
    position = [start[0], start[1], max(0, start[2] + height)]
    velocity = [3.2 * direction if collide else 0, 0, 0]
    overlaps_lane = other is None or abs(position[1]-other[1]) <= pose[4]+other[4]
    peer_x = 0
    if collide:
        contact = pose[3] + (other[3] if other else .25)
        peer_x = other[0] if other else pose[0] + direction*(contact + .65)
        # Back up initially overlapping authored boxes to their contact boundary.
        if overlaps_lane and (peer_x-position[0])*direction < contact:
            position[0] = peer_x-direction*contact
    peer_start = peer_x if collide else 0
    peer_velocity = 0
    hit = False

    def step():
        nonlocal peer_x, peer_velocity, hit
        for axis in range(3):
            velocity[axis] += acceleration[axis]*dt
            position[axis] += velocity[axis]*dt
        if position[2] <= 0:
            position[2] = 0
            if velocity[2] < -.35:
                velocity[2] *= -event["restitution"]
            else:
                velocity[2] = max(0, velocity[2])
            drag = (.985 if not collide or hit else .999) ** (dt * 96)
            velocity[0] *= drag
            velocity[1] *= drag
        if not collide:
            return
        peer_x += peer_velocity*dt
        peer_velocity *= .987 ** (dt * 96)
        overlapping = (other is None or
                       (abs(position[1]-other[1]) <= pose[4]+other[4]
                        and position[2] <= other[2]+other[5] and other[2] <= position[2]+pose[5]))
        if overlapping and (peer_x-position[0])*direction <= contact:
            position[0] = peer_x-direction*contact
            relative = (velocity[0]-peer_velocity)*direction
            if relative > 0:
                inverse_peer_mass = 1 if other else 0
                impulse = (1+event["restitution"])*relative/(1/mass+inverse_peer_mass)
                velocity[0] -= direction*impulse/mass
                peer_velocity += direction*impulse*inverse_peer_mass
                hit = True

    def sample():
        offset = tuple(value-origin for value, origin in zip(position, start))
        state = {event["actor"]: (*offset, 0, ())}
        if other:
            state[partner] = (peer_x-peer_start, 0, 0, 0, ())
        return state

    return step, sample


def pendulum(event, pose, dt):
    length = max(.35, pose[5])
    angle, velocity = .37, 0
    gravity = max(0, -event["gravity"][2])
    force = (event["gravity"][0] + event["wind"][0]/event["mass"]) / length

    def step():
        nonlocal angle, velocity
        velocity += (force - gravity/length*math.sin(angle) - .9*velocity)*dt
        angle = max(-.8, min(.8, angle+velocity*dt))

    def sample():
        return {event["actor"]: (-length*math.sin(angle), 0, length*(1-math.cos(angle)), angle, ())}

    return step, sample


def cloth(event, pose, seed, dt):
    """Pinned rows with damped springs, using a repeatable low-frequency gust."""
    rows = pose[6]
    positions = [[0., 0.] for _ in range(rows+1)]
    velocities = [[0., 0.] for _ in positions]
    phase = random.Random(seed).uniform(0, math.tau)
    age = 0

    def step():
        nonlocal age
        age += dt
        old = [row[:] for row in positions]
        tension = 36 + 2*abs(event["gravity"][2])
        for row in range(rows):
            for axis in range(2):
                below = old[max(0, row-1)][axis]
                bend = old[row+1][axis] + below - 2*old[row][axis]
                gust = .8*math.sin(4*age + phase + row*.2)
                force = event["gravity"][axis] + (event["wind"][axis] + (gust if axis == 1 else 0))/event["mass"]
                v = velocities[row][axis]
                v += (tension*bend - 8*old[row][axis] - 3*v + force)*dt
                velocities[row][axis] = v
                positions[row][axis] = max(-.45, min(.45, old[row][axis]+v*dt))

    def sample():
        offsets = tuple(tuple(row) for row in positions[:-1])
        return {event["actor"]: (0, 0, 0, 0, offsets)}

    return step, sample


def actor_pose(obj):
    vertices = obj.data.vertices
    widths = [vertex.co.x for vertex in vertices]
    heights = {vertex.co.z for vertex in vertices}
    size = tuple(max(.01, abs(axis)) for axis in obj.scale)
    return (*tuple(obj.location), (max(widths)-min(widths))*size[0]/2,
            max(.14, max(vertex.co.y for vertex in vertices)*size[1]), max(heights)*size[2], len(heights)-1)


def sample_tracks(events, total, poses, block, substeps=QUALITIES["final"].physics_substeps):
    dt = 1 / (24 * substeps)
    tracks = {}
    for index, (event, pose) in enumerate(zip(events, poses)):
        actor, at, name = event["actor"], event["at"], event["name"]
        if name == "none":
            targets = list(tracks) if actor == -1 else [actor]
            for target in targets:
                if target in tracks:
                    del tracks[target][at:]
            continue
        if name == "cloth_sway":
            seed = int.from_bytes(hashlib.sha256(f"{block}:{index}".encode()).digest()[:8], "big")
            step, sample = cloth(event, pose[actor], seed, dt)
        elif name == "pendulum_swing":
            step, sample = pendulum(event, pose[actor], dt)
        else:
            step, sample = rigid(event, pose, dt)
        for _ in range(event["preroll"]*substeps):
            step()
        for frame in range(at, total):
            for target, state in sample().items():
                track = tracks.setdefault(target, [])
                if frame == at:
                    del track[at:]
                    track.extend([REST]*(at-len(track)))
                track.append(state)
            for _ in range(substeps):
                step()
    return {str(actor): track + [REST]*(total-len(track)) for actor, track in tracks.items() if track}


def encode(data):
    return json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def baked_tracks(job, scene, objects):
    events, total = job["physics"], job["motion"]["total"]
    poses = []
    for event in events:
        scene.frame_set(event["at"]+1)
        poses.append([actor_pose(obj) for obj in objects])
    substeps = quality_for(job).physics_substeps
    descriptor = [CACHE_VERSION, substeps, job["blockId"], total, events, poses]
    key = hashlib.sha256(encode(descriptor)).hexdigest()
    root = job.get("physicsCache")
    target = Path(root) / (key + ".json") if root else None
    if target:
        try:
            saved = json.loads(target.read_bytes())
            tracks = saved["tracks"]
            if hashlib.sha256(encode(tracks)).hexdigest() == saved["digest"]:
                return tracks, "reused", key
        except (OSError, ValueError, KeyError, TypeError):
            pass
    print("LTK_PHYSICS baking", flush=True)
    tracks = sample_tracks(events, total, poses, job["blockId"], substeps)
    if target:
        target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        # The worker clears its per-attempt directory after completion or cancellation.
        temporary = Path(job["frames"]).parent / "physics-cache.tmp"
        temporary.write_bytes(encode({"tracks": tracks, "digest": hashlib.sha256(encode(tracks)).hexdigest()}))
        temporary.replace(target)
    return tracks, "baked", key


def add_cloth_keys(obj):
    obj.shape_key_add(name="Basis")
    levels = sorted({vertex.co.z for vertex in obj.data.vertices})
    keys = []
    for row, height in enumerate(levels[:-1]):
        pair = []
        for axis in range(2):
            key = obj.shape_key_add(name=f"Cloth row {row + 1} {'XY'[axis]}")
            key.slider_min, key.slider_max = -.5, .5
            for vertex in key.data:
                if abs(vertex.co.z-height) < 1e-6:
                    vertex.co[axis] += 1
            pair.append(key)
        keys.append(pair)
    return keys


def bake_physics(job, scene, objects):
    from chunk_proxy import curves

    print("LTK_PHYSICS preparing", flush=True)
    tracks, status, key = baked_tracks(job, scene, objects)
    for index, track in tracks.items():
        obj = objects[int(index)]
        cloth_keys = add_cloth_keys(obj) if any(state[4] for state in track) else ()
        first = max(1, scene.frame_start - 1)
        last = min(len(track), scene.frame_end + 1)
        for frame, (x, y, z, angle, rows) in enumerate(track[first-1:last], start=first):
            obj.delta_location = (x, y, z)
            obj.delta_rotation_euler[1] = angle
            obj.keyframe_insert(data_path="delta_location", frame=frame, group="Physics bake")
            obj.keyframe_insert(data_path="delta_rotation_euler", index=1, frame=frame, group="Physics bake")
            for row, pair in enumerate(cloth_keys):
                for axis, shape in enumerate(pair):
                    shape.value = rows[row][axis] if rows else 0
                    shape.keyframe_insert(data_path="value", frame=frame, group="Cloth bake")
        owner_curves = [curve for curve in curves(obj) if curve.data_path.startswith("delta_")]
        if cloth_keys:
            owner_curves.extend(curves(obj.data.shape_keys))
        for curve in owner_curves:
            for point in curve.keyframe_points:
                point.interpolation = "LINEAR"
    scene.frame_set(scene.frame_start)
    scene["Lightek physics cache"] = key
    print(f"LTK_PHYSICS {status} {key}", flush=True)
