"""Lightek Runtime v1. Asset keys, shot planning and constrained CPU rendering."""

import base64, difflib, hashlib, hmac, json, os, re, shutil, subprocess, tempfile, threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "web/assets"
VERSION = "lightek.runtime/1"
FILES = {
    "shelly": "production/shelly.webp",
    "nia": "nia.webp",
    "carter": "carter.webp",
    "gatekeeper": "production/lightek-launcher-poster.jpg",
    "seat": "chairs-3.4.9.webp",
}
LOCK = threading.Lock()
CAMERA = {
    "push in": "in",
    "zoom in": "in",
    "pull back": "out",
    "zoom out": "out",
    "still": "hold",
    "hold": "hold",
}
GRADE = {
    "warm": "warm",
    "cool": "cool",
    "monochrome": "mono",
    "black and white": "mono",
}
SKIP = set(
    "a an the show me create make video image of with on at in to cut and please shot for seconds second".split()
)


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def normalize(value):
    require(
        isinstance(value, str) and 0 < len(value.strip()) <= 500,
        "Enter a short description",
    )
    require(not re.search(r"\d[.]\d", value), "Use whole seconds")
    return " ".join(re.findall(r"[^\W_]+", value.casefold()))


def catalog():
    items = []
    for key, label, kind, tags in [
        ("shelly", "Shelly", "Portrait", ["shelly", "shelly portrait"]),
        ("nia", "Nia", "Cast", ["nia", "nia portrait"]),
        ("carter", "Carter", "Cast", ["carter", "carter portrait"]),
        (
            "gatekeeper",
            "Gatekeeper",
            "Backdrop",
            ["gatekeeper", "lightek", "blue cloak"],
        ),
    ]:
        items.append(
            dict(id=key, name=label, kind=kind, tags=tags, image="assets/" + FILES[key])
        )
    for y, shape in enumerate(["dining chair", "armchair", "office chair", "stool"]):
        for x, color in enumerate(["ivory", "brown", "red", "sand"]):
            label = color + " " + shape
            items.append(
                dict(
                    id=f"seat-{x}-{y}",
                    name=label.title(),
                    kind="Prop",
                    crop=[x, y],
                    image="assets/" + FILES["seat"],
                    tags=[label, shape, "chair", color + " chair"],
                )
            )
    return items


def plan(prompt, items, aliases):
    normalize(prompt)
    words = {}
    for item in items:
        for tag in item["tags"]:
            words.setdefault(normalize(tag), set()).add(item["id"])
    for k, v in aliases.items():
        words[k] = {v}
    names = {x["id"]: x["name"] for x in items}
    shots = []
    questions = []
    chunks = re.split(r"\b(?:then|next)\b|[;\n]+", prompt, flags=re.I)
    require(1 <= len(chunks) <= 8, "Use one to eight shots")
    for i, chunk in enumerate(chunks, 1):
        shot = dict(keys=[], camera="hold", grade="natural", seconds=2)
        tokens = normalize(chunk).split()
        seen = set()
        while tokens:
            tag = next(
                (
                    " ".join(tokens[:n])
                    for n in range(min(8, len(tokens)), 0, -1)
                    if " ".join(tokens[:n]) in words
                    or " ".join(tokens[:n]) in CAMERA
                    or " ".join(tokens[:n]) in GRADE
                ),
                tokens[0],
            )
            tokens = tokens[len(tag.split()) :]

            def ask(reason, choices=()):
                questions.append(
                    dict(
                        shot=i,
                        phrase=tag,
                        reason=reason,
                        choices=[
                            dict(id=x, name=names[x])
                            for x in sorted(choices)
                            if x in names
                        ][:16],
                    )
                )

            if tag in ("no", "not", "except", "without", "never"):
                ask("Remove excluded items from this shot before rendering")
            elif tag in words:
                match = words[tag]
                if len(match) != 1:
                    ask("Which variant?", match)
                elif next(iter(match)) not in names:
                    ask("Mapped asset is unavailable")
                else:
                    shot["keys"].append(next(iter(match)))
            elif tag in CAMERA or tag in GRADE:
                slot = "camera" if tag in CAMERA else "grade"
                if slot in seen:
                    ask("Choose one " + slot)
                shot[slot] = (CAMERA if slot == "camera" else GRADE)[tag]
                seen.add(slot)
            elif tag.isdecimal() and tokens and tokens[0] in ("seconds", "second"):
                if not 1 <= int(tag) <= 6 or "seconds" in seen:
                    ask("Use one duration from 1 to 6 seconds")
                else:
                    shot["seconds"] = int(tag)
                    seen.add("seconds")
            elif tag not in SKIP:
                near = difflib.get_close_matches(tag, words, n=3, cutoff=0.58)
                ask(
                    "What should represent this?",
                    set().union(*(words[x] for x in near)),
                )
        keys = shot["keys"]
        plates = [
            k for k in keys if k not in ("nia", "carter") and not k.startswith("seat-")
        ]
        if (
            not keys
            or len(plates) > 1
            or len(keys) - len(plates) > 3
            or len(set(keys)) != len(keys)
        ):
            questions.append(
                dict(
                    shot=i,
                    phrase="",
                    reason=(
                        "Choose one background and up to three distinct cutouts. Use “then” for another shot."
                        if keys
                        else "Choose a visual asset."
                    ),
                    choices=[],
                )
            )
        shots.append(shot)
    return dict(schema=VERSION, shots=shots, questions=questions)


def binary(name):
    path = shutil.which(name) or "/usr/local/bin/" + name
    require(os.access(path, os.X_OK), "Install " + name)
    return path


def run(args, folder):
    result = subprocess.run(
        [
            binary("ffmpeg"),
            "-nostdin",
            "-v",
            "error",
            "-filter_complex_threads",
            "1",
            *args,
        ],
        cwd=folder,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        timeout=120,
    )
    require(result.returncode == 0, "Check FFmpeg, source images and H.264 support")


def render(shots, local=None, still=False, stacks=None, thumbnail=False):
    stacks = stacks or {}
    local = local or {}
    require(
        isinstance(shots, list)
        and 1 <= len(shots) <= 8
        and (not still or len(shots) == 1),
        "Select a valid shot count",
    )
    allowed = {x["id"] for x in catalog()} | set(local)
    with LOCK, tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        parts = []
        digests = {}
        frames = 0
        for index, shot in enumerate(shots):
            keys = shot["keys"]
            duration = shot["seconds"]
            require(
                isinstance(keys, list)
                and 1 <= len(keys) <= 4
                and all(isinstance(k, str) and (k in allowed or k in stacks) for k in keys)
                and len(set(keys)) == len(keys),
                "Unknown or repeated asset",
            )
            require(type(duration) == int and 1 <= duration <= 6, "Invalid duration")
            require(
                shot["grade"] in ("natural", "warm", "cool", "mono")
                and shot["camera"] in ("in", "out", "hold"),
                "Unknown direction",
            )
            args = []
            filters = []
            fg = []
            bg = None
            layers = stacks.get(keys[0])
            if layers:
                from film.production_assets import check_layers
                require(len(keys) == 1, "One composition per shot")
                check_layers(layers, allowed)
                keys = [layer["source"] for layer in layers]
            for j, key in enumerate(keys):
                if key in local:
                    file = d / f"{index}-{j}.png"
                    file.write_bytes(local[key])
                else:
                    file = ART / FILES[key.split("-")[0]]
                digests[key] = hashlib.sha256(file.read_bytes()).hexdigest()
                args += ["-i", str(file)]
                if layers or key in ("nia", "carter") or key.startswith("seat-"):
                    fg.append((j, key))
                else:
                    require(bg is None, "Only one background per shot")
                    bg = j
            require(layers or len(fg) <= 3, "At most three foreground assets")
            if layers:
                filters.append(f"color=c=0x111e30:s=1280x720:r=24:d={duration},format=rgba[base]")
            elif bg is None:
                filters.append("color=c=0x111e30:s=1280x720:d=1,format=rgba[base]")
            else:
                filters.extend(
                    [
                        f"[{bg}:v]split=2[b][p]",
                        "[b]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,gblur=sigma=40,eq=brightness=-0.14[blur]",
                        "[p]scale=1280:720:force_original_aspect_ratio=decrease[center]",
                        "[blur][center]overlay=(W-w)/2:(H-h)/2[base]",
                    ]
                )
            last = "base"
            for n, (j, key) in enumerate(fg):
                crop = ""
                if key.startswith("seat-"):
                    _, x, y = key.split("-")
                    crop = f"crop=iw/4:ih/4:iw*{x}/4:ih*{y}/4,"
                if layers:
                    layer = layers[n]
                    size = layer["size"]
                    width, height = 1280*size//100, 720*size//100
                    filters.append(f"[{j}:v]format=rgba,{crop}scale={width}:{height}:force_original_aspect_ratio=decrease[a{n}]")

                    def axis(start, end, space):
                        a, b = layer[start], layer[end]
                        return f"({space})*({a}+({b}-{a})*(n-1)/{duration*24-1})/100"

                    x = axis("x","endX","W-w")
                    y = axis("y","endY","H-h")
                    filters.append(f"[{last}][a{n}]overlay=x='{x}':y='{y}':repeatlast=1[v{n}]")
                    last = f"v{n}"
                    continue
                height = 410 if crop else 665
                filters.append(f"[{j}:v]format=rgba,{crop}scale=-2:{height}[a{n}]")
                filters.append(
                    f"[{last}][a{n}]overlay=x=W*{2*n+1}/{2*len(fg)}-w/2:y=H-h:shortest=1[v{n}]"
                )
                last = f"v{n}"
            grade = {
                "warm": "colorbalance=rs=.08:bs=-.07",
                "cool": "colorbalance=bs=.1:rs=-.06",
                "mono": "hue=s=0",
                "natural": "null",
            }[shot["grade"]]
            count = 1 if still else duration * 24
            zoom = {
                "hold": "1",
                "in": f"1+0.10*on/{count}",
                "out": f"1.10-0.10*on/{count}",
            }[shot["camera"]]
            resolution = "320x180" if thumbnail else "1280x720"
            repeats = 1 if layers else count
            filters.append(
                f"[{last}]{grade},scale=2560:1440,zoompan=z='{zoom}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={repeats}:s={resolution}:fps=24,setsar=1[out]"
            )
            target = f"{index}.mp4"
            run(
                args
                + [
                    "-filter_complex",
                    ";".join(filters),
                    "-map",
                    "[out]",
                    "-frames:v",
                    str(count),
                    "-threads",
                    "2",
                ]
                + (
                    ["output.png"]
                    if still
                    else [
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-pix_fmt",
                        "yuv420p",
                        target,
                    ]
                ),
                d,
            )
            frames += count
            parts.append("file '" + target + "'")
        if not still:
            (d / "list").write_text("\n".join(parts) + "\n")
            run(
                [
                    "-f",
                    "concat",
                    "-safe",
                    "1",
                    "-i",
                    "list",
                    "-c",
                    "copy",
                    "-movflags",
                    "+faststart",
                    "output.mp4",
                ],
                d,
            )
        data = (d / ("output.png" if still else "output.mp4")).read_bytes()
        require(0 < len(data) <= 32000000, "Output exceeds preview budget")
        mime = "image/png" if still else "video/mp4"
        return dict(
            schema=VERSION,
            frames=frames,
            assets=digests,
            sha256=hashlib.sha256(data).hexdigest(),
            media="data:" + mime + ";base64," + base64.b64encode(data).decode(),
        )


def worker(request):
    require(request.get("schema") == VERSION, "Incompatible runtime")
    if request["action"] == "health":
        return dict(schema=VERSION, renderer=binary("ffmpeg"), assets=len(catalog()))
    require(request["action"] == "render", "Unknown job")
    return render(request["shots"], still=request.get("still") is True)


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def do_POST(self):
        if self.path != "/v1/jobs" or not hmac.compare_digest(
            self.headers.get("Authorization", "").encode(),
            ("Bearer " + self.server.token).encode(),
        ):
            self.send_error(403)
            return
        try:
            length = int(self.headers["Content-Length"])
            require(0 < length <= 32768, "Request size")
            data = json.dumps(worker(json.loads(self.rfile.read(length)))).encode()
        except (
            ValueError,
            TypeError,
            KeyError,
            OSError,
            subprocess.SubprocessError,
            AttributeError,
        ):
            self.send_error(400, "Job rejected")
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def server(port, token, host="127.0.0.1"):
    require(
        len(token) >= 32 and token.isascii() and token.isprintable(),
        "Set a private runtime token of at least 32 characters",
    )
    service = ThreadingHTTPServer((host, port), Handler)
    service.token = token
    return service


if __name__ == "__main__":
    server(
        8791,
        os.environ.get("LIGHTEK_RUNTIME_TOKEN", ""),
        os.getenv("LIGHTEK_RUNTIME_BIND", "127.0.0.1"),
    ).serve_forever()
