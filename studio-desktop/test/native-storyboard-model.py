"""Exercise the Foundation storyboard client against a local model fixture."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

STUDIO = Path(__file__).resolve().parents[1]
MAIN = """
import Foundation

func run(_ url: String) -> [String: Any] {
    let transport = StoryboardModel(environment: [
        "LIGHTEK_STORYBOARD_ENDPOINT": url,
        "LIGHTEK_STORYBOARD_MODEL": "fixture",
        "LIGHTEK_STORYBOARD_TOKEN": "fixture-token"
    ])!
    var result: [String: Any]?
    transport.direct(context: ["beats": [["text": "Read the notice."]], "mode": "script"]) {
        result = $0
    }
    let deadline = Date().addingTimeInterval(8)
    while result == nil && Date() < deadline {
        RunLoop.main.run(until: Date().addingTimeInterval(0.025))
    }
    return result ?? [:]
}

let base = CommandLine.arguments[1]
let success = run(base + "/complete")
let plan = success["plan"] as? [String: Any]
let shots = plan?["shots"] as? [[String: Any]]
precondition(shots?.first?["shot"] as? String == "reaction", String(describing: success))
let redirect = run(base + "/redirect")
precondition((redirect["error"] as? String)?.contains("HTTP 302") == true, String(describing: redirect))
let oversized = run(base + "/oversized")
precondition((oversized["error"] as? String)?.contains("too much data") == true, String(describing: oversized))
print("Verified native model JSON, loopback transport, no redirects, and bounded responses.")
"""


class ModelFixture(BaseHTTPRequestHandler):
    def do_POST(self):
        assert self.headers.get("Authorization") == "Bearer fixture-token"
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert request["model"] == "fixture" and request["response_format"]["type"] == "json_object"
        context = json.loads(request["messages"][1]["content"])
        assert context == {"beats": [{"text": "Read the notice."}], "mode": "script"}
        if self.path == "/redirect":
            self.send_response(302)
            self.send_header("Location", "/must-not-follow")
            self.end_headers()
            return
        assert self.path in ("/complete", "/oversized")
        body = (b" " * 193_000 if self.path == "/oversized" else
                json.dumps({"choices": [{"message": {"content": '{"shots":[{"shot":"reaction","move":"locked"}]}'}}]}).encode())
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


with TemporaryDirectory() as directory, ThreadingHTTPServer(("127.0.0.1", 0), ModelFixture) as server:
    temp = Path(directory)
    main, executable = temp / "main.swift", temp / "verify"
    main.write_text(MAIN)
    subprocess.run(["xcrun", "swiftc", "-target", "x86_64-apple-macos11.0",
                    str(STUDIO / "macos/StoryboardModel.swift"), str(main), "-o", str(executable)],
                   check=True, timeout=90)
    Thread(target=server.serve_forever, daemon=True).start()
    subprocess.run([str(executable), f"http://127.0.0.1:{server.server_port}"], check=True, timeout=30)
    server.shutdown()
