"""Compile the production outbox and verify scope and interrupted operations."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
SOURCE = r"""
import Foundation

func check() throws {
    let origin = try CloudOrigin("https://Example.test:443/")
    precondition(origin.url.absoluteString == "https://example.test")
    precondition(origin.matches(origin.route(CloudWorkspace.messages.path)))
    precondition(!origin.matches(URL(string: "https://elsewhere.test/")!))
    precondition((try? CloudOrigin("http://example.test")) == nil)
    precondition((try? CloudOrigin("https://test@example.test")) == nil)
    precondition((try? CloudOrigin("http://127.0.0.1:3000")) != nil)

    let root = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
    let account = CloudAccount(user: "42", site: "22")
    let outbox = try CloudOutbox(folder: root)
    var message = CloudJob(origin: origin.url.absoluteString, account: account, kind: .message,
                           title: "", body: "Draft", target: "17")
    var media = CloudJob(origin: origin.url.absoluteString, account: account, kind: .media,
                         title: "Episode", body: "", target: "")
    let input = root.appendingPathComponent("preview.mp4")
    try Data("test".utf8).write(to: input)
    try outbox.add(message, file: nil)
    try outbox.add(media, file: input)
    message.status = .submitting
    media.status = .submitting
    media.uploadID = "private-server-reference"
    try outbox.save(message)
    try outbox.save(media)
    let reopened = try CloudOutbox(folder: root)
    precondition(reopened.jobs[0].status == .uncertain)
    precondition(reopened.jobs[1].status == .queued)
    precondition(reopened.jobs[1].uploadID == "private-server-reference")
    precondition(reopened.jobs[1].account == account)
    precondition(FileManager.default.fileExists(atPath: reopened.media(media.id).path))
    media.status = .complete
    try reopened.save(media)
    precondition(!FileManager.default.fileExists(atPath: reopened.media(media.id).path))
}

try check()
print("Verified cloud origin restrictions, durable outbox, and interrupted message recovery.")
"""
with TemporaryDirectory() as directory:
    temp = Path(directory)
    main, executable = temp / "main.swift", temp / "verify"
    main.write_text(SOURCE)
    subprocess.run(["xcrun", "swiftc", "-target", "x86_64-apple-macos11.0",
                    str(ROOT / "macos/CloudOutbox.swift"), str(main), "-o", str(executable)],
                   check=True, timeout=90)
    subprocess.run([str(executable), str(temp / "outbox")], check=True, timeout=15)
