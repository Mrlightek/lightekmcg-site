import Darwin
import AppKit
import WebKit
import AVFoundation

private func studioPython(_ env: inout [String: String], independent: Bool = false) -> String {
    let fm = FileManager.default
    let root = fm.homeDirectoryForCurrentUser.appendingPathComponent(".lightek-studio/film-managed/current/bin")
    var candidates = [root.appendingPathComponent("python3").path]
    if let resource = Bundle.main.url(forResource: "build-python", withExtension: "txt"),
       let path = try? String(contentsOf: resource, encoding: .utf8), path.hasPrefix("/") {
        candidates.append(path)
    }
    if independent { candidates.reverse() }
    env.removeValue(forKey: "PYTHONHOME")
    env.removeValue(forKey: "PYTHONPATH")
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    if let path = candidates.first(where: { fm.isExecutableFile(atPath: $0) }) {
        let bin = URL(fileURLWithPath: path).deletingLastPathComponent().path
        env["PATH"] = bin + ":" + (env["PATH"] ?? "")
        env["PYTHONNOUSERSITE"] = "1"
        return path
    }
    return "python3"
}

final class StudioApplication: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var startupView: NSView?
    private var startupPlayer: AVPlayer?
    private var startupObserver: NSObjectProtocol?
    private var openingComplete = true
    private var workspaceReady = false
    private weak var webView: WKWebView?
    private var process: Process?
    private var corpusProcess: Process?
    private var corpusOrigin: URL?
    private var origin: URL?
    private var musicRecorder: AVAudioRecorder?
    private var musicRecordURL: URL?
    private var musicStarting = false
    private var metalStage: MetalStage?
    private var cloud: LightekCloudBridge?
    private var intelligencePreferences: IntelligencePreferences?

    func applicationWillFinishLaunching(_ notification: Notification) {
        nevaeh.receive(.start)
        let main = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            let submenu = NSMenu(title: title)
            item.submenu = submenu
            main.addItem(item)
            return submenu
        }

        let application = menu("Lightek Studio")
        application.addItem(withTitle: "About Lightek Studio",
                            action: #selector(showAbout(_:)), keyEquivalent: "").target = self
        application.addItem(withTitle: "Preferences…",
                            action: #selector(showPreferences(_:)), keyEquivalent: ",").target = self
        application.addItem(withTitle: "Intelligence Preferences…",
                            action: #selector(showIntelligencePreferences(_:)), keyEquivalent: "").target = self
        addCommand("Local Dependency Setup…", "setup", to: application)
        application.addItem(.separator())
        application.addItem(withTitle: "Quit Lightek Studio",
                            action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q").target = NSApp

        let file = menu("File")
        addCommand("Creative Workspace", "creator", to: file)
        addCommand("New Project", "new", to: file, key: "n")
        addCommand("New Scene", "new-scene", to: file, key: "n", modifiers: [.command, .shift])
        addCommand("Open Project…", "open", to: file, key: "o")
        addCommand("Save Project…", "save", to: file, key: "s")

        let edit = menu("Edit")
        addCommand("Undo", "undo", to: edit, key: "z")
        addCommand("Redo", "redo", to: edit, key: "z", modifiers: [.command, .shift])
        edit.addItem(.separator())
        for (label, action, key) in [("Cut", "cut:", "x"), ("Copy", "copy:", "c"),
                                     ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] {
            edit.addItem(withTitle: label, action: NSSelectorFromString(action), keyEquivalent: key)
        }

        let plan = menu("Story")
        addCommand("Storyboard", "storyboard", to: plan)
        addCommand("New Screenplay", "plan-new", to: plan)
        addCommand("Import Screenplay…", "plan-import", to: plan)
        addCommand("Save Screenplay…", "plan-export", to: plan)

        let cast = menu("Characters")
        addCommand("Character Creator…", "character-modular-new", to: cast)
        addCommand("Import Character…", "character-import", to: cast)
        addCommand("Character Rig", "rig", to: cast)
        addCommand("Voice Studio", "voice", to: cast)

        let stage = menu("Stage")
        addCommand("Set and Props", "set", to: stage)
        addCommand("Camera and Lens", "camera", to: stage)
        addCommand("Lighting", "lighting", to: stage)
        addCommand("Open 3D Stage", "stage3d", to: stage)
        addCommand("Import Rigged GLB…", "3d-character", to: stage)
        addCommand("Create Shot Camera", "add-cut", to: stage)

        let finish = menu("Edit & Export")
        addCommand("Sequence", "sequence", to: finish)
        addCommand("Music Workspace", "music", to: finish, key: "m", modifiers: [.command, .shift])
        addCommand("Captions and Subtitles", "captions", to: finish)
        addCommand("Render Preview MP4…", "export", to: finish, key: "e")

        let nevaehMenu = menu("Help")
        nevaehMenu.autoenablesItems = false
        stateItem.isEnabled = false
        nevaehMenu.addItem(stateItem)
        nevaehMenu.addItem(withTitle: "App State and Capabilities…", action: #selector(showAppState(_:)), keyEquivalent: "").target = self
        retryItem.action = #selector(retryEditor(_:))
        retryItem.target = self
        retryItem.isEnabled = false
        nevaehMenu.addItem(retryItem)
        nevaehMenu.addItem(withTitle: "Open Logs", action: #selector(openStudioLogs(_:)), keyEquivalent: "").target = self
        nevaehMenu.addItem(.separator())
        nevaehMenu.addItem(withTitle: "Film Engine Maintenance…", action: #selector(openFilmMaintenance(_:)), keyEquivalent: "").target = self
        nevaehMenu.addItem(withTitle: "Verify Local Character Generation", action: #selector(retryLIIProbe(_:)), keyEquivalent: "").target = self

        let windowMenu = menu("Window")
        windowMenu.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        NSApp.windowsMenu = windowMenu
        NSApp.mainMenu = main
    }

    private let nevaeh = NevaehLifecycle()
    private let stateItem = NSMenuItem(title: "Starting", action: nil, keyEquivalent: "")
    private let retryItem = NSMenuItem(title: "Retry Editor", action: nil, keyEquivalent: "")
    private var editorGeneration = 0

    private func transition(_ event: NevaehLifecycle.Event) {
        nevaeh.receive(event)
        let summary = nevaeh.summary
        stateItem.title = summary
        window?.subtitle = "Nevaeh · " + summary
        retryItem.isEnabled = nevaeh.allows(.restartEditor)
        publishAppState()
    }

    private var liiTask: Process?
    private var pendingLIISelection: (size: String, steps: Int)?
    private var activeLIISelection: (size: String, steps: Int)?
    private var lastLIISelection: (size: String, steps: Int)?
    private var liiStartup: [String: Any] = [
        "status": "waiting", "message": "Waiting for startup film checks before verifying local generation."
    ]

    private func publishAppState() {
        var snapshot = nevaeh.snapshot
        snapshot["liiStartup"] = liiStartup
        if workspaceReady, let payload = javaScriptJSON(snapshot) {
            webView?.evaluateJavaScript("window.lightekAppState = Object.freeze(\(payload)); window.dispatchEvent(new Event('lightek-app-state'))")
        }
    }

    @objc private func retryLIIProbe(_ sender: Any?) {
        guard filmTask == nil, liiTask == nil else { return }
        pendingLIISelection = lastLIISelection
        startLIIProbe()
    }

    // The existing native bridge accepts only synthetic probe settings, not
    // a command, prompt, reference, provider, path or dispatch authorization.
    private func liiProbeMessage(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              let server = origin, url.host == server.host, url.port == server.port,
              url.scheme == server.scheme, workspaceReady,
              let body = message.body as? [String: String], body.count == 2,
              let size = body["size"], ["256x320", "384x512", "512x512", "512x768"].contains(size),
              let rawSteps = body["steps"], let steps = Int(rawSteps), (4...40).contains(steps) else { return }
        lastLIISelection = (size, steps)
        if let active = activeLIISelection, active.size == size, active.steps == steps {
            pendingLIISelection = nil
            return
        }
        // Keep only the latest selection while a single probe/maintenance is active.
        pendingLIISelection = (size, steps)
        startLIIProbe()
    }

    private func startLIIProbe() {
        guard liiTask == nil, filmTask == nil else { return }
        let selection = pendingLIISelection
        pendingLIISelection = nil
        #if arch(x86_64)
        guard let root = Bundle.main.resourceURL else { return }
        var env = ["HOME": FileManager.default.homeDirectoryForCurrentUser.path,
                   "PATH": "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin", "TMPDIR": NSTemporaryDirectory(),
                   "LANG": "en_US.UTF-8"]
        let python = studioPython(&env, independent: true)
        let task = Process()
        let logFolder = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs")
        try? FileManager.default.createDirectory(at: logFolder, withIntermediateDirectories: true)
        let logURL = logFolder.appendingPathComponent("Lightek-Studio-lii-" + UUID().uuidString + ".log")
        guard FileManager.default.createFile(atPath: logURL.path, contents: nil, attributes: [.posixPermissions: 0o600]),
              let writer = try? FileHandle(forWritingTo: logURL) else {
            liiStartup = ["status": "blocked", "code": "BLOCKED_RUNTIME", "message": "Unable to prepare local LII startup log."]
            publishAppState()
            return
        }
        var args = ["-B", "-u", "-m", "film.lii_setup", "--startup-probe"]
        if let selected = selection { args += ["--size", selected.size, "--steps", String(selected.steps)] }
        task.executableURL = URL(fileURLWithPath: python.hasPrefix("/") ? python : "/usr/bin/env")
        task.arguments = python.hasPrefix("/") ? args : [python] + args
        task.currentDirectoryURL = root
        task.environment = env
        task.standardOutput = writer
        task.standardError = writer
        liiStartup = ["status": "checking", "message": "Nevaeh is verifying local LII weights and character artifacts. CPU probes can take several minutes. Open Logs for " + logURL.lastPathComponent + "."]
        activeLIISelection = selection
        if let selected = selection {
            liiStartup["requestedSize"] = selected.size
            liiStartup["requestedSteps"] = selected.steps
            liiStartup["message"] = "Nevaeh is verifying " + selected.size + " · " + String(selected.steps) + " steps locally. Open Logs for " + logURL.lastPathComponent + "."
        }
        liiTask = task
        publishAppState()
        do { try task.run() } catch {
            writer.closeFile()
            liiTask = nil
            activeLIISelection = nil
            liiStartup = ["status": "blocked", "code": "BLOCKED_RUNTIME", "message": "Unable to start local LII verification."]
            publishAppState()
            return
        }
        // Only the fixed synthetic probe runs here; never log private inputs.
        DispatchQueue.global(qos: .utility).async {
            // The regular file remains readable even if Studio quits during a probe.
            task.waitUntilExit()
            writer.closeFile()
            let output = (try? String(contentsOf: logURL, encoding: .utf8)) ?? ""
            let marker = "LII_STARTUP_RESULT "
            let resultLine = output.components(separatedBy: "\n").last(where: { $0.hasPrefix(marker) })
            let result = resultLine.flatMap { line in
                (try? JSONSerialization.jsonObject(with: Data(line.dropFirst(marker.count).utf8))) as? [String: Any]
            }
            try? output.write(to: logFolder.appendingPathComponent("Lightek-Studio-lii-startup.log"), atomically: true, encoding: .utf8)
            DispatchQueue.main.async {
                guard self.liiTask === task else { return }
                self.liiTask = nil
                self.activeLIISelection = nil
                if let result = result, task.terminationStatus == 0,
                   selection == nil || (result["size"] as? String == selection?.size && (result["maxSteps"] as? Int ?? 0) >= (selection?.steps ?? 41)),
                   result["status"] as? String == "ready", result["code"] as? String == "ARTIFACT_VERIFIED",
                   let digest = result["probeDigest"] as? String, digest.count == 64,
                   let peak = result["peakRSSBytes"] as? Int, peak > 0, peak <= 5120 * 1024 * 1024 {
                    self.liiStartup = result
                } else if let result = result, result["status"] as? String == "blocked" {
                    self.liiStartup = result
                } else {
                    self.liiStartup = ["status": "blocked", "code": "BLOCKED_RUNTIME", "message": "LII verification did not return an artifact receipt. Open Logs for details."]
                }
                if self.pendingLIISelection != nil {
                    self.startLIIProbe()
                } else {
                    self.publishAppState()
                }
            }
        }
        #else
        liiStartup = ["status": "blocked", "code": "UNVERIFIED_ON_MAC", "message": "The current LII binding requires Intel Big Sur."]
        publishAppState()
        #endif
    }

    @objc private func showAppState(_ sender: Any?) {
        let alert = NSAlert()
        alert.messageText = "Nevaeh · " + nevaeh.summary
        let capabilities = NevaehLifecycle.Capability.allCases.filter { nevaeh.allows($0) }.map { $0.label }
        alert.informativeText = "Editor · \(nevaeh.editor.rawValue)\nFilm · \(nevaeh.film.rawValue)\n\nAvailable now\n" + capabilities.joined(separator: "  ·  ")
        alert.addButton(withTitle: "Done")
        alert.addButton(withTitle: "Film Maintenance")
        if alert.runModal() == .alertSecondButtonReturn { openFilmMaintenance(nil) }
    }

    @objc private func openStudioLogs(_ sender: Any?) {
        let logs = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs")
        NSWorkspace.shared.open(logs)
    }

    @objc private func retryEditor(_ sender: Any?) {
        guard nevaeh.allows(.restartEditor), let view = webView else { return }
        transition(.retry)
        launch(view)
    }

    private func editorFailure(_ message: String) {
        guard nevaeh.running, nevaeh.editor != .recovery else { return }
        editorGeneration += 1
        workspaceReady = false
        origin = nil
        process?.terminationHandler = nil
        if process?.isRunning == true { process?.terminate() }
        process = nil
        intelligencePreferences = nil
        dismissStartupBrand()
        transition(.workerFailed)
        let alert = NSAlert()
        alert.messageText = "Nevaeh · Editor recovery"
        alert.informativeText = message + "\nYou can retry the editor or open maintenance from the Nevaeh menu."
        alert.addButton(withTitle: "Retry Editor")
        alert.addButton(withTitle: "Film Maintenance")
        alert.addButton(withTitle: "Dismiss")
        switch alert.runModal() {
        case .alertFirstButtonReturn: retryEditor(nil)
        case .alertSecondButtonReturn: openFilmMaintenance(nil)
        default: break
        }
    }

    func applicationDidBecomeActive(_ notification: Notification) { transition(.foreground) }
    func applicationDidResignActive(_ notification: Notification) { transition(.background) }

    private func startFilmServices() {
        #if arch(x86_64)
        guard !CommandLine.arguments.contains("--skip-film-startup") else { startLIIProbe(); return }
        prepareFilmPanel()
        guard filmPanel != nil else { transition(.filmFinished(success: false, complete: false)); startLIIProbe(); return }
        runFilmTask(operation: "startup", selected: nil, title: "Startup checks")
        #else
        startLIIProbe()
        #endif
    }

    // Startup and native menu actions own this panel. There is no WK message or project
    // API that accepts an installer path, command, URL or authorization flag.
    private var filmPanel: NSPanel?
    private var filmTask: Process?
    private let filmPicker = NSPopUpButton(frame: .zero, pullsDown: false)
    private let filmLog = NSTextView(frame: .zero)
    private let filmStatus = NSTextField(labelWithString: "Ready")
    private var filmButtons: [NSButton] = []
    private let filmOperations = ["diagnose", "repair", "rollback", "checkpoint"]

    @objc private func openFilmMaintenance(_ sender: Any?) {
        prepareFilmPanel()
        filmPanel?.makeKeyAndOrderFront(nil)
    }

    private func prepareFilmPanel() {
        guard filmPanel == nil else { return }
        guard let url = Bundle.main.url(forResource: "engine_registry", withExtension: "json", subdirectory: "film"),
              let data = try? Data(contentsOf: url),
              let registry = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let engines = registry["engines"] as? [String: Any], !engines.isEmpty else {
            showError("The bundled film engine registry is missing or unreadable.")
            return
        }
        let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 640, height: 458),
                            styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
        panel.isReleasedWhenClosed = false
        panel.title = "Nevaeh · Film Engine Maintenance"
        let title = NSTextField(labelWithString: "Film engines")
        title.font = .systemFont(ofSize: 21, weight: .semibold)
        title.frame = NSRect(x: 20, y: 409, width: 235, height: 30)
        panel.contentView?.addSubview(title)
        filmPicker.addItems(withTitles: ["All engines"] + engines.keys.sorted())
        filmPicker.frame = NSRect(x: 360, y: 410, width: 260, height: 28)
        panel.contentView?.addSubview(filmPicker)
        for (i, name) in ["Diagnose", "Repair & Verify", "Roll Back", "Save Checkpoint"].enumerated() {
            let button = NSButton(title: name, target: self, action: #selector(performFilmMaintenance(_:)))
            button.frame = NSRect(x: CGFloat(15 + i * 153), y: 366, width: 151, height: 34)
            button.tag = i
            filmButtons.append(button)
            panel.contentView?.addSubview(button)
        }
        let scroll = NSScrollView(frame: NSRect(x: 20, y: 53, width: 600, height: 300))
        scroll.hasVerticalScroller = true
        scroll.borderType = .bezelBorder
        filmLog.isEditable = false
        filmLog.isSelectable = true
        filmLog.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        filmLog.frame = NSRect(origin: .zero, size: scroll.contentSize)
        filmLog.autoresizingMask = [.width]
        filmLog.isVerticallyResizable = true
        filmLog.maxSize = NSSize(width: 600, height: CGFloat.greatestFiniteMagnitude)
        filmLog.textContainer?.widthTracksTextView = true
        filmLog.textContainerInset = NSSize(width: 10, height: 10)
        filmLog.string = """
        Choose All engines to let Nevaeh diagnose and repair failures.

        Repair & Verify runs all checks before accepting changes.
        Roll Back restores the selected component from the saved checkpoint.
        Engines sharing a component are restored together.

        Save Checkpoint replaces the baseline after every engine passes.
        Maintenance can finish in the background after you quit.
        """
        scroll.documentView = filmLog
        panel.contentView?.addSubview(scroll)
        let tickets = NSButton(title: "Trouble tickets", target: self, action: #selector(reviewFilmTickets))
        tickets.frame = NSRect(x: 457, y: 10, width: 166, height: 32)
        panel.contentView?.addSubview(tickets)
        filmStatus.frame = NSRect(x: 20, y: 17, width: 425, height: 22)
        panel.contentView?.addSubview(filmStatus)
        filmPanel = panel
        panel.center()
    }

    private func filmBusy(_ busy: Bool) {
        filmPicker.isEnabled = !busy
        for button in filmButtons { button.isEnabled = !busy }
    }

    @objc private func performFilmMaintenance(_ sender: NSButton) {
        guard filmTask == nil, filmButtons.contains(where: { $0 === sender }),
              filmOperations.indices.contains(sender.tag) else { return }
        let operation = filmOperations[sender.tag]
        let selected = filmPicker.indexOfSelectedItem > 0 ? filmPicker.titleOfSelectedItem : nil
        if operation == "checkpoint" || operation == "rollback" {
            let alert = NSAlert()
            alert.messageText = operation == "checkpoint" ? "Replace the verified checkpoint?" : "Restore \(selected ?? "all engines")?"
            alert.informativeText = operation == "checkpoint"
                ? "This saves the complete managed runtime after verification."
                : "Shared components are restored together. Nevaeh will undo the change if verification fails."
            alert.addButton(withTitle: sender.title)
            alert.addButton(withTitle: "Cancel")
            guard alert.runModal() == .alertFirstButtonReturn else { return }
        }
        runFilmTask(operation: operation, selected: selected, title: sender.title)
    }

    @objc private func reviewFilmTickets() {
        guard filmTask == nil, nevaeh.allows(.repair) else { return }
        let file = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".lightek-studio/film-managed/maintenance.json")
        let alert = NSAlert()
        alert.messageText = "Nevaeh · Local trouble tickets"
        guard let data = try? Data(contentsOf: file),
              let desk = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let tickets = desk["tickets"] as? [String: [String: Any]] else {
            alert.informativeText = "No readable maintenance history. Run Diagnose first."
            alert.runModal()
            return
        }
        let rows = tickets.values.filter { $0["status"] as? String == "open" }.sorted {
            ($0["updated"] as? Double ?? 0) > ($1["updated"] as? Double ?? 0)
        }
        guard !rows.isEmpty else {
            alert.informativeText = "No open tickets on this Mac."
            alert.runModal()
            return
        }
        let picker = NSPopUpButton(frame: NSRect(x: 0, y: 0, width: 400, height: 30), pullsDown: false)
        for row in rows {
            let name = row["engine"] as? String ?? "Unknown"
            let code = String((row["id"] as? String ?? "").prefix(12))
            picker.addItem(withTitle: name + " · " + code)
        }
        alert.accessoryView = picker
        alert.addButton(withTitle: "Review")
        alert.addButton(withTitle: "Cancel")
        guard alert.runModal() == .alertFirstButtonReturn, rows.indices.contains(picker.indexOfSelectedItem) else { return }
        let ticket = rows[picker.indexOfSelectedItem]
        guard let engine = ticket["engine"] as? String, let id = ticket["id"] as? String else { return }
        let review = NSAlert()
        review.messageText = engine + " · Resolve and verify"
        review.informativeText = "Learn my fix saves the repaired engine files after all checks pass. Gatekeeper tests restoring them for the same failure. Choose verify only for changes outside Studio. Shared components may affect other engines."
        let box = NSView(frame: NSRect(x: 0, y: 0, width: 440, height: 218))
        let scroll = NSScrollView(frame: NSRect(x: 0, y: 80, width: 440, height: 138))
        scroll.hasVerticalScroller = true
        let evidence = NSTextView(frame: scroll.contentView.bounds)
        evidence.isEditable = false
        evidence.isVerticallyResizable = true
        evidence.string = ["guidance", "detail", "reason"].compactMap { ticket[$0] as? String }.joined(separator: "\n")
        scroll.documentView = evidence
        box.addSubview(scroll)
        let strategy = NSPopUpButton(frame: NSRect(x: 0, y: 40, width: 440, height: 30), pullsDown: false)
        strategy.addItems(withTitles: ["I fixed it · Learn my fix", "Verify only · External fix", "Retry registered repair", "Restore verified component"])
        box.addSubview(strategy)
        let note = NSTextField(frame: NSRect(x: 0, y: 0, width: 440, height: 28))
        note.placeholderString = "What fixed it? Local notes only. Leave out secrets."
        box.addSubview(note)
        review.accessoryView = box
        review.addButton(withTitle: "Run & Verify All")
        review.addButton(withTitle: "Cancel")
        guard review.runModal() == .alertFirstButtonReturn else { return }
        let action = ["learn", "manual", "registered", "checkpoint"][strategy.indexOfSelectedItem]
        runFilmTask(operation: "repair", selected: engine, title: engine, ticket: id, strategy: action, note: note.stringValue)
    }

    private func runFilmTask(operation: String, selected: String?, title: String, ticket: String? = nil, strategy: String = "", note: String = "") {
        let capability = NevaehLifecycle.Capability(rawValue: operation) ?? .repair
        if liiTask != nil { filmStatus.stringValue = "Local character verification is active. Wait for it to finish."; return }
        guard filmTask == nil, nevaeh.allows(capability) else { return }
        guard let script = Bundle.main.url(forResource: "install_intel", withExtension: "py", subdirectory: "film") else {
            transition(.filmFinished(success: false, complete: false))
            filmStatus.stringValue = "Missing bundled film installer"
            if operation != "startup" { openFilmMaintenance(nil) } else { startLIIProbe() }
            return
        }
        transition(.filmPhase(operation == "rollback" ? .rollingBack : .checking))
        var env = ["HOME": FileManager.default.homeDirectoryForCurrentUser.path,
                   "PATH": "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin", "TMPDIR": NSTemporaryDirectory(),
                   "LANG": "en_US.UTF-8"]
        let python = studioPython(&env, independent: true)
        let task = Process()
        var args = ["-I", "-B", "-u", script.path, "--operation", operation]
        if let name = selected, operation != "checkpoint" { args += ["--engine", name] }
        let resolution = Pipe()
        if let id = ticket {
            args += ["--ticket", id, "--strategy", strategy]
            task.standardInput = resolution
        }
        task.executableURL = URL(fileURLWithPath: python.hasPrefix("/") ? python : "/usr/bin/env")
        task.arguments = python.hasPrefix("/") ? args : [python] + args
        task.currentDirectoryURL = script.deletingLastPathComponent().deletingLastPathComponent()
        task.environment = env
        // An anonymous file lets the installer finish even when the app
        // closes its reader. A pipe would break on the next progress write.
        let fm = FileManager.default
        let logURL = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        guard fm.createFile(atPath: logURL.path, contents: nil, attributes: [.posixPermissions: 0o600]),
              let reader = try? FileHandle(forReadingFrom: logURL),
              let writer = try? FileHandle(forWritingTo: logURL) else {
            try? fm.removeItem(at: logURL)
            transition(.filmFinished(success: false, complete: false))
            filmStatus.stringValue = "Unable to prepare the maintenance log"
            if operation == "startup" { startLIIProbe() }
            return
        }
        try? fm.removeItem(at: logURL)
        task.standardOutput = writer
        task.standardError = writer
        filmLog.string = ""
        filmStatus.stringValue = "Running · " + title
        filmBusy(true)
        filmTask = task
        do { try task.run() } catch {
            filmLog.string = error.localizedDescription
            filmStatus.stringValue = "Unable to start maintenance"
            transition(.filmFinished(success: false, complete: false))
            if operation != "startup" { filmPanel?.makeKeyAndOrderFront(nil) }
            filmTask = nil
            filmBusy(false)
            if operation == "startup" { startLIIProbe() }
            return
        }
        if ticket != nil {
            resolution.fileHandleForWriting.write(Data(String(note.unicodeScalars.prefix(500)).utf8))
            resolution.fileHandleForWriting.closeFile()
        }
        DispatchQueue.global(qos: .utility).async {
            defer { reader.closeFile() }
            var buffer = ""
            while true {
                let running = task.isRunning
                let bytes = reader.readData(ofLength: 32768)
                if bytes.isEmpty {
                    if !running { break }
                    Thread.sleep(forTimeInterval: 0.15)
                    continue
                }
                let text = String(decoding: bytes, as: UTF8.self)
                buffer += text
                let parts = buffer.components(separatedBy: "\n")
                buffer = String((parts.last ?? "").suffix(256))
                let phases = parts.dropLast().compactMap { line -> NevaehLifecycle.Film? in
                    guard line.hasPrefix("STUDIO_PHASE ") else { return nil }
                    return NevaehLifecycle.Film(rawValue: String(line.dropFirst(13)))
                }
                DispatchQueue.main.async {
                    let activePhases: [NevaehLifecycle.Film] = [.checking, .repairing, .verifying, .provisioning, .rollingBack]
                    for phase in phases where activePhases.contains(phase) {
                        self.transition(.filmPhase(phase))
                    }
                    let view = self.filmLog
                    view.textStorage?.append(NSAttributedString(string: text, attributes: [.foregroundColor: NSColor.textColor]))
                    if let store = view.textStorage, store.length > 100000 {
                        store.deleteCharacters(in: NSRange(location: 0, length: store.length - 80000))
                    }
                    view.scrollToEndOfDocument(nil)
                }
            }
            task.waitUntilExit()
            DispatchQueue.main.async {
                self.filmStatus.stringValue = task.terminationStatus == 0 ? "Completed · " + title : "Needs attention · Review log or trouble tickets"
                self.filmTask = nil
                self.filmBusy(false)
                let success = task.terminationStatus == 0
                self.transition(.filmFinished(success: success, complete: operation != "diagnose" || selected == nil))
                if operation == "startup" || self.pendingLIISelection != nil { self.startLIIProbe() }
            }
        }
    }

    private func addCommand(_ title: String, _ command: String, to menu: NSMenu, key: String = "",
                            modifiers: NSEvent.ModifierFlags = [.command]) {
        let item = menu.addItem(withTitle: title, action: #selector(runStudioCommand(_:)), keyEquivalent: key)
        item.target = self
        item.representedObject = command
        item.keyEquivalentModifierMask = modifiers
    }

    private func addBlenderTools(_ titles: [String], to menu: NSMenu) {
        menu.addItem(.separator())
        let item = NSMenuItem(title: "Blender tools", action: nil, keyEquivalent: "")
        let submenu = NSMenu(title: "Blender tools")
        submenu.autoenablesItems = false
        for title in titles {
            let tool = submenu.addItem(withTitle: title, action: nil, keyEquivalent: "")
            tool.isEnabled = false
        }
        item.submenu = submenu
        menu.addItem(item)
    }

    @objc private func runStudioCommand(_ item: NSMenuItem) {
        guard let command = item.representedObject as? String, let script = javaScriptJSON([command]) else { return }
        if (command == "undo" || command == "redo") && NSApp.keyWindow !== window { return }
        webView?.evaluateJavaScript("window.lightekNativeCommand?.(...\(script))")
    }

    @objc private func openVoiceCorpus(_ sender: Any?) {
        if let worker = corpusProcess, worker.isRunning {
            if let url = corpusOrigin { NSWorkspace.shared.open(url) }
            return
        }
        guard let script = Bundle.main.url(forResource: "lmmi-voice-corpus-server", withExtension: "py", subdirectory: "scripts") else {
            showError("The LMMI speech-learning runtime is missing from this application.")
            return
        }
        let worker = Process()
        let stream = Pipe()
        worker.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = "/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin:" + (env["PATH"] ?? "")
        worker.arguments = [studioPython(&env), script.path, "--port", "0"]
        env["OPENBLAS_NUM_THREADS"] = "1"
        env["OMP_NUM_THREADS"] = "1"
        env.removeValue(forKey: "LIGHTEK_STORYBOARD_TOKEN")
        worker.environment = env
        worker.standardOutput = stream
        worker.standardError = FileHandle.standardError
        do {
            try worker.run()
            corpusProcess = worker
            corpusOrigin = nil
        } catch {
            showError(error.localizedDescription)
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            var line = Data()
            while line.count < 2048 {
                let byte = stream.fileHandleForReading.readData(ofLength: 1)
                if byte.isEmpty || byte[0] == 10 { break }
                line.append(byte)
            }
            let text = String(data: line, encoding: .utf8) ?? ""
            let prefix = "Lightek Voice Corpus: "
            let url = text.hasPrefix(prefix) ? URL(string: String(text.dropFirst(prefix.count))) : nil
            DispatchQueue.main.async {
                if let url = url, url.scheme == "http", url.host == "127.0.0.1", url.port != nil {
                    self.corpusOrigin = url
                    NSWorkspace.shared.open(url)
                } else {
                    self.showError("LMMI speech learning could not start. Check whether the corpus is already open, and install local Python 3.9+, NumPy, SciPy and Node.js.")
                }
            }
        }
    }

    @objc private func showAbout(_ sender: Any?) {
        NSApp.orderFrontStandardAboutPanel(options: [
            .applicationName: "Lightek Studio",
            .credits: NSAttributedString(string: "Developed by Lightek Media & Communications Group.\nLocal production, editorial and music workspace.\n\nIt's Lightek or it's nothing")
        ])
    }

    private let defaults = UserDefaults.standard
    private let exportHeights = [540, 720, 1080]

    private var preferences: [String: Any] {
        let height = defaults.integer(forKey: "exportHeight")
        return [
            "showGuides": defaults.bool(forKey: "showGuides"),
            "snapTimeline": defaults.object(forKey: "snapTimeline") == nil || defaults.bool(forKey: "snapTimeline"),
            "exportHeight": exportHeights.contains(height) ? height : 540
        ]
    }

    private func javaScriptJSON(_ value: Any) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: value) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    @objc private func showPreferences(_ sender: Any?) {
        let settings = preferences
        let guides = NSButton(checkboxWithTitle: "Show framing guides on launch", target: nil, action: nil)
        guides.state = settings["showGuides"] as? Bool == true ? .on : .off
        guides.frame = NSRect(x: 0, y: 71, width: 300, height: 22)
        let snap = NSButton(checkboxWithTitle: "Turn on timeline snapping on launch", target: nil, action: nil)
        snap.state = settings["snapTimeline"] as? Bool == true ? .on : .off
        snap.frame = NSRect(x: 0, y: 42, width: 300, height: 22)
        let label = NSTextField(labelWithString: "MP4 export size")
        label.frame = NSRect(x: 0, y: 8, width: 125, height: 20)
        let size = NSPopUpButton(frame: NSRect(x: 129, y: 2, width: 166, height: 29), pullsDown: false)
        size.addItems(withTitles: ["960 × 540", "1280 × 720", "1920 × 1080"])
        size.selectItem(at: exportHeights.firstIndex(of: settings["exportHeight"] as? Int ?? 540) ?? 0)
        let accessory = NSView(frame: NSRect(x: 0, y: 0, width: 300, height: 98))
        for control in [guides, snap, label, size] as [NSView] { accessory.addSubview(control) }

        let alert = NSAlert()
        alert.messageText = "Lightek Studio Preferences"
        alert.informativeText = "These settings apply to this Mac."
        alert.accessoryView = accessory
        alert.addButton(withTitle: "Apply")
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Lightek Intelligence…")
        let decision = alert.runModal()
        if decision == .alertThirdButtonReturn {
            showIntelligencePreferences(nil)
            return
        }
        guard decision == .alertFirstButtonReturn else { return }
        defaults.set(guides.state == .on, forKey: "showGuides")
        defaults.set(snap.state == .on, forKey: "snapTimeline")
        defaults.set(exportHeights[size.indexOfSelectedItem], forKey: "exportHeight")
        if let script = javaScriptJSON(preferences) {
            webView?.evaluateJavaScript("window.lightekPreferences = \(script); window.lightekSetPreferences?.(window.lightekPreferences)")
        }
    }

    @objc private func showIntelligencePreferences(_ sender: Any?) {
        DispatchQueue.main.async {
            guard let origin = self.origin else {
                self.showError("Wait for the local Studio worker to start.")
                return
            }
            if self.intelligencePreferences == nil {
                self.intelligencePreferences = IntelligencePreferences(origin: origin)
            }
            self.intelligencePreferences?.show()
        }
    }

    private let storyboardModel = StoryboardModel(environment: ProcessInfo.processInfo.environment)

    func applicationDidFinishLaunching(_ notification: Notification) {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(self, name: "saveFile")
        configuration.userContentController.add(self, name: "liiProbeSettings")
        configuration.userContentController.add(self, name: "blenderSetupPicker")
        configuration.userContentController.add(self, name: "portraitFit")
        configuration.userContentController.add(self, name: "voiceRack")
        configuration.userContentController.add(self, name: "musicRecording")
        configuration.userContentController.add(self, name: "lightekCloud")
        if storyboardModel != nil {
            configuration.userContentController.add(self, name: "storyboardModel")
        }
        configuration.userContentController.addUserScript(WKUserScript(
            source: "window.lightekNativePortraitTrace = true",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        if PortraitFit.supportsCutout {
            configuration.userContentController.addUserScript(WKUserScript(
                source: "window.lightekPortraitCutoutAvailable = true",
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        if let script = javaScriptJSON(preferences) {
            configuration.userContentController.addUserScript(WKUserScript(
                source: "window.lightekPreferences = \(script)", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        let webView = WKWebView(frame: .zero, configuration: configuration)
        self.webView = webView
        webView.navigationDelegate = self
        webView.uiDelegate = self
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1330, height: 850),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered, defer: false
        )
        window.title = "Lightek Studio"
        window.minSize = NSSize(width: 780, height: 610)
        let content = NSView(frame: window.contentLayoutRect)
        webView.frame = content.bounds
        webView.autoresizingMask = [.width, .height]
        content.addSubview(webView)
        if let viewport = MetalStage(over: content, webView: webView),
           let script = javaScriptJSON(viewport.profile) {
            metalStage = viewport
            webView.configuration.userContentController.add(self, name: "metalStage")
            webView.configuration.userContentController.addUserScript(WKUserScript(
                source: "window.lightekMetalProfile = \(script)", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        window.contentView = content
        showStartupBrand(in: content)
        NotificationCenter.default.addObserver(self, selector: #selector(windowDidResize(_:)),
                                               name: NSWindow.didResizeNotification, object: window)
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        launch(webView)
        startFilmServices()
    }

    private func showStartupBrand(in content: NSView) {
        let cover = NSView(frame: content.bounds)
        cover.autoresizingMask = [.width, .height]
        cover.wantsLayer = true
        cover.layer?.backgroundColor = NSColor(srgbRed: 0.031, green: 0.051, blue: 0.098, alpha: 1).cgColor

        // The approved bundled asset is an exact production master.
        // Native playback begins while the local server and workspace start.
        if let url = Bundle.main.url(forResource: "Lightek-Opening-Master", withExtension: "mp4") {
            cover.layer?.backgroundColor = NSColor.black.cgColor
            let player = AVPlayer(url: url)
            let movie = AVPlayerLayer(player: player)
            movie.videoGravity = .resizeAspect
            movie.frame = cover.bounds
            movie.autoresizingMask = [.layerWidthSizable, .layerHeightSizable]
            cover.layer?.addSublayer(movie)
            content.addSubview(cover, positioned: .above, relativeTo: nil)
            startupView = cover
            startupPlayer = player
            openingComplete = false
            workspaceReady = false
            startupObserver = NotificationCenter.default.addObserver(
                // The raw AVFoundation notification name works across the older
                // Big Sur SDK importer and newer Swift SDK spellings.
                forName: Notification.Name("AVPlayerItemDidPlayToEndTimeNotification"), object: player.currentItem, queue: .main
            ) { [weak self] _ in
                self?.openingComplete = true
                self?.finishStartupWhenReady()
            }
            // Do not trap the application behind an unavailable or broken media
            // decoder. The web loading/error path remains authoritative.
            DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self, weak player] in
                guard let self = self, self.startupPlayer === player else { return }
                self.openingComplete = true
                self.finishStartupWhenReady()
            }
            player.actionAtItemEnd = .pause
            player.play()
            return
        }

        let image = NSImageView()
        if let url = Bundle.main.url(forResource: "Gatekeeper-Master", withExtension: "png") {
            image.image = NSImage(contentsOf: url)
        }
        image.imageScaling = .scaleProportionallyUpOrDown
        image.setAccessibilityLabel("Gatekeeper sapphire guardian")
        image.translatesAutoresizingMaskIntoConstraints = false
        let title = NSTextField(labelWithString: "LIGHTEK STUDIO")
        title.font = NSFont.systemFont(ofSize: 30, weight: .semibold)
        title.textColor = .white
        title.alignment = .center
        let motto = NSTextField(labelWithString: "It's Lightek or it's nothing")
        motto.font = NSFont.systemFont(ofSize: 16, weight: .medium)
        motto.textColor = NSColor(srgbRed: 0.36, green: 0.78, blue: 0.94, alpha: 1)
        motto.alignment = .center
        let detail = NSTextField(labelWithString: "Starting the local production workspace…")
        detail.font = NSFont.systemFont(ofSize: 14, weight: .regular)
        detail.textColor = NSColor(srgbRed: 0.67, green: 0.76, blue: 0.90, alpha: 1)
        detail.alignment = .center
        let progress = NSProgressIndicator()
        progress.style = .spinning
        progress.controlSize = .small
        progress.startAnimation(nil)
        let stack = NSStackView(views: [image, title, motto, detail, progress])
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        cover.addSubview(stack)
        content.addSubview(cover, positioned: .above, relativeTo: nil)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: cover.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: cover.centerYAnchor),
            image.widthAnchor.constraint(equalToConstant: 270),
            image.heightAnchor.constraint(equalToConstant: 300)
        ])
        startupView = cover
    }

    private func dismissStartupBrand() {
        if let observer = startupObserver { NotificationCenter.default.removeObserver(observer) }
        startupObserver = nil
        startupPlayer?.pause()
        startupPlayer = nil
        startupView?.removeFromSuperview()
        startupView = nil
        openingComplete = true
    }

    private func finishStartupWhenReady() {
        if workspaceReady && openingComplete { dismissStartupBrand() }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let url = webView.url, let server = origin, url.host == server.host,
              url.port == server.port, url.scheme == server.scheme else { return }
        workspaceReady = true
        transition(.workspaceLoaded)
        finishStartupWhenReady()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if !workspaceReady && (error as NSError).code != NSURLErrorCancelled { editorFailure("Studio could not load its local workspace: \(error.localizedDescription)") }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if !workspaceReady && (error as NSError).code != NSURLErrorCancelled { editorFailure("Studio could not load its local workspace: \(error.localizedDescription)") }
    }

    private func launch(_ webView: WKWebView) {
        editorGeneration += 1
        let generation = editorGeneration
        guard let script = Bundle.main.url(forResource: "studio", withExtension: "py") else {
            editorFailure("The Studio runtime is missing from this application.")
            return
        }
        let worker = Process()
        let stream = Pipe()
        worker.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = "/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin:" + (env["PATH"] ?? "")
        worker.arguments = [studioPython(&env, independent: true), script.path, "--no-browser"]
        env.removeValue(forKey: "LIGHTEK_STORYBOARD_TOKEN")
        worker.environment = env
        worker.standardOutput = stream
        let log = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/Lightek-Studio-startup.log")
        try? FileManager.default.createDirectory(at: log.deletingLastPathComponent(), withIntermediateDirectories: true)
        if FileManager.default.createFile(atPath: log.path, contents: nil, attributes: [.posixPermissions: 0o600]),
           let handle = try? FileHandle(forWritingTo: log) {
            worker.standardError = handle
        }
        worker.terminationHandler = { [weak self] finished in
            DispatchQueue.main.async {
                guard let owner = self, owner.process === finished, owner.editorGeneration == generation else { return }
                owner.editorFailure("The workspace process stopped. Check the Studio startup log.")
            }
        }
        do {
            try worker.run()
            process = worker
            DispatchQueue.main.asyncAfter(deadline: .now() + 60) { [weak self] in
                guard let owner = self, owner.editorGeneration == generation, !owner.workspaceReady else { return }
                owner.editorFailure("The editor did not respond within 60 seconds.")
            }
        } catch {
            editorFailure(error.localizedDescription)
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let pipe = stream.fileHandleForReading
            var line = Data()
            while line.count < 2048 {
                let byte = pipe.readData(ofLength: 1)
                if byte.isEmpty || byte[0] == 10 { break }
                line.append(byte)
            }
            let url = String(data: line, encoding: .utf8).flatMap(URL.init(string:))
            DispatchQueue.main.async {
                guard self.editorGeneration == generation, self.process === worker else { return }
                if let url = url, url.host == "127.0.0.1", url.scheme == "http" {
                    self.origin = url
                    webView.load(URLRequest(url: url))
                } else {
                    self.editorFailure("Studio backend failed to start. Check \(log.path) for the error.")
                }
            }
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = navigationAction.request.url
        let local = origin != nil && url?.scheme == origin?.scheme &&
            url?.host == origin?.host && url?.port == origin?.port
        decisionHandler(local ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = !parameters.allowsDirectories
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "Continue")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        metalStage?.hide()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        metalStage?.hide()
        editorFailure("The editor web process stopped.")
    }

    @objc private func windowDidResize(_ notification: Notification) {
        metalStage?.hide()
        webView?.evaluateJavaScript("window.lightekMetalRelayout?.()")
    }

    private func metalMessage(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              let origin = origin, url.scheme == origin.scheme, url.host == origin.host, url.port == origin.port,
              let body = message.body as? [String: Any], let viewport = metalStage
        else { return }
        if body["type"] as? String == "hide" { viewport.hide(); return }
        guard let id = body["id"] as? Int, id > 0,
              let box = body["rect"] as? [String: CGFloat],
              let x = box["x"], let y = box["y"], let width = box["width"], let height = box["height"],
              let bounds = window.contentView?.bounds else { return }
        let rect = CGRect(x: x, y: y, width: width, height: height)
        if body["type"] as? String == "mesh",
           let packet = body["frame"] as? [String: Any],
           let data = try? JSONSerialization.data(withJSONObject: packet),
           let frame = try? JSONDecoder().decode(MeshFrame.self, from: data) {
            let prep = (body["preparationMilliseconds"] as? Double) ?? 0
            viewport.present(mesh: frame, rect: rect, bounds: bounds,
                             preparationMilliseconds: prep.isFinite ? prep : 0,
                             continuous: body["continuous"] as? Bool ?? false) { [weak self] success, keys, metrics in
                guard let payload = self?.javaScriptJSON([id, success, keys, metrics] as [Any]) else { return }
                self?.webView?.evaluateJavaScript("window.lightekMetalResult?.(...\(payload))")
            }
        } else if body["type"] as? String == "frame", let png = body["png"] as? String {
            viewport.present(png: png, rect: rect, bounds: bounds) { [weak self] success in
                self?.webView?.evaluateJavaScript("window.lightekMetalResult?.(\(id),\(success))")
            }
        } else {
            viewport.hide()
            webView?.evaluateJavaScript("window.lightekMetalResult?.(\(id),false)")
        }
    }

    private func portraitMessage(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              let origin = origin, url.scheme == origin.scheme, url.host == origin.host, url.port == origin.port,
              let body = message.body as? [String: Any],
              let request = body["request"] as? String, let art = body["art"] as? String, art.utf8.count <= 16_000_000,
              let comma = art.firstIndex(of: ","),
              ["data:image/png;base64", "data:image/jpeg;base64", "data:image/webp;base64"].contains(String(art[..<comma])),
              let data = Data(base64Encoded: String(art[art.index(after: comma)...])),
              let webView = message.webView else { return }
        DispatchQueue.global(qos: .userInitiated).async { [weak self, weak webView] in
            let result: [String: Any]
            switch body["operation"] as? String {
            case "cutout": result = PortraitFit.cutout(from: data)
            case "autotrace": result = PortraitFit.landmarks(from: data, forTrace: true)
            case "trace": result = PortraitFit.trace(from: data, outline: body["outline"] as? [[Double]] ?? [])
            default: result = PortraitFit.landmarks(from: data)
            }
            DispatchQueue.main.async {
                guard let script = self?.javaScriptJSON([request, result] as [Any]) else { return }
                webView?.evaluateJavaScript("window.lightekPortraitResult?.(...\(script))")
            }
        }
    }

    private func discardMusicRecording() {
        musicRecorder?.stop()
        musicRecorder = nil
        if let url = musicRecordURL { try? FileManager.default.removeItem(at: url) }
        musicRecordURL = nil
    }

    private func musicRecordingMessage(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              let origin = origin, url.scheme == origin.scheme, url.host == origin.host, url.port == origin.port,
              let body = message.body as? [String: String],
              let request = body["request"], request.count <= 64,
              let operation = body["operation"], let view = message.webView else { return }
        let reply: ([String: Any]) -> Void = { [weak self, weak view] result in
            guard let json = self?.javaScriptJSON([request, result] as [Any]) else { return }
            view?.evaluateJavaScript("window.lightekMusicRecordingResult?.(...\(json))")
        }
        switch operation {
        case "start":
            guard musicRecorder == nil, !musicStarting else { reply(["error": "A recording is already active."]); return }
            musicStarting = true
            AVCaptureDevice.requestAccess(for: .audio) { [weak self] granted in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    self.musicStarting = false
                    guard granted else { reply(["error": "Microphone permission denied."]); return }
                    let file = FileManager.default.temporaryDirectory.appendingPathComponent("lightek-take-\(UUID().uuidString).wav")
                    do {
                        let recorder = try AVAudioRecorder(url: file, settings: [
                            AVFormatIDKey: Int(kAudioFormatLinearPCM),
                            AVSampleRateKey: 48000,
                            AVNumberOfChannelsKey: 1,
                            AVLinearPCMBitDepthKey: 24,
                            AVLinearPCMIsFloatKey: false,
                            AVLinearPCMIsBigEndianKey: false
                        ])
                        guard recorder.prepareToRecord(), recorder.record(forDuration: 120) else {
                            try? FileManager.default.removeItem(at: file)
                            reply(["error": "Cannot start microphone capture."]); return
                        }
                        self.musicRecorder = recorder
                        self.musicRecordURL = file
                        reply(["started": true])
                    } catch { try? FileManager.default.removeItem(at: file); reply(["error": error.localizedDescription]) }
                }
            }
        case "stop":
            guard let recorder = musicRecorder, let file = musicRecordURL else { reply(["error": "No active recording."]); return }
            recorder.stop()
            defer { discardMusicRecording() }
            do {
                let bytes = try Data(contentsOf: file)
                guard !bytes.isEmpty, bytes.count <= 25_000_000 else { reply(["error": "Invalid recording size."]); return }
                reply(["data": "data:audio/wav;base64," + bytes.base64EncodedString()])
            } catch { reply(["error": error.localizedDescription]) }
        case "cancel":
            discardMusicRecording()
            reply(["canceled": true])
        default: reply(["error": "Unknown microphone operation."])
        }
    }

    private let voiceRackWorker = DispatchQueue(label: "com.lightek.studio.voice-rack", qos: .userInitiated)

    private func voiceRackMessage(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              let origin = origin, url.scheme == origin.scheme, url.host == origin.host, url.port == origin.port,
              let body = message.body as? [String: Any],
              let request = body["request"] as? String, request.count <= 60,
              let audio = body["audio"] as? String, audio.utf8.count <= 8_000_000,
              let wav = Data(base64Encoded: audio),
              let settings = body["settings"] as? [String: Any],
              let json = try? JSONSerialization.data(withJSONObject: settings),
              let webView = message.webView else { return }
        voiceRackWorker.async { [weak self, weak webView] in
            let result: [String: String]
            do {
                let rack = try JSONDecoder().decode(VoiceRack.self, from: json)
                result = ["audio": try rack.process(wav).base64EncodedString()]
            } catch {
                result = ["error": error.localizedDescription]
            }
            DispatchQueue.main.async {
                guard let script = self?.javaScriptJSON([request, result] as [Any]) else { return }
                webView?.evaluateJavaScript("window.lightekVoiceRackResult?.(...\(script))")
            }
        }
    }

    private func storyboardModelMessage(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let source = message.frameInfo.request.url,
              let origin = origin, source.scheme == origin.scheme, source.host == origin.host, source.port == origin.port,
              let body = message.body as? [String: Any], let request = body["request"] as? String, request.count <= 60,
              let context = body["context"] as? [String: Any], let webView = message.webView else { return }
        storyboardModel?.direct(context: context) { [weak self, weak webView] result in
            guard let script = self?.javaScriptJSON([request, result] as [Any]) else { return }
            webView?.evaluateJavaScript("window.lightekStoryboardModelResult?.(...\(script))")
        }
    }

    @MainActor
    private func cloudBridge() -> LightekCloudBridge {
        if let cloud = cloud { return cloud }
        let bridge = LightekCloudBridge(window: window)
        cloud = bridge
        return bridge
    }

    private func cloudMessage(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              let local = origin, url.scheme == local.scheme, url.host == local.host, url.port == local.port,
              let payload = message.body as? [String: Any], let id = payload["request"] as? String,
              id.count <= 80 else { return }
        Task { @MainActor in
            let result: [String: Any]
            do { result = try await self.cloudBridge().command(payload) }
            catch { result = ["error": error.localizedDescription] }
            if let script = self.javaScriptJSON([id, result] as [Any]) {
                message.webView?.evaluateJavaScript("window.lightekCloudResult?.(...\(script))", completionHandler: nil)
            }
        }
    }

    private func blenderSetupPicker(_ message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = message.frameInfo.request.url,
              let local = origin, url.scheme == local.scheme, url.host == local.host, url.port == local.port,
              let kind = message.body as? String, kind == "bundle" || kind == "addon" else { return }
        DispatchQueue.main.async {
            let panel = NSOpenPanel()
            panel.title = kind == "bundle" ? "Choose Blender.app" : "Choose the Studio add-on folder"
            panel.canChooseFiles = kind == "bundle"
            panel.canChooseDirectories = kind == "addon"
            panel.allowsMultipleSelection = false
            if kind == "bundle" { panel.allowedFileTypes = ["app"] }
            panel.beginSheetModal(for: self.window) { answer in
                DispatchQueue.main.async {
                    let path = answer == .OK ? panel.url?.path ?? "" : ""
                    if let script = self.javaScriptJSON([kind, path]) {
                        message.webView?.evaluateJavaScript("window.lightekBlenderSetupPick?.(...\(script))",
                                                            completionHandler: nil)
                    }
                }
            }
        }
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        if message.name == "liiProbeSettings" { liiProbeMessage(message); return }
        if message.name == "blenderSetupPicker" { blenderSetupPicker(message); return }
        if message.name == "lightekCloud" { cloudMessage(message); return }
        if message.name == "metalStage" { metalMessage(message); return }
        if message.name == "portraitFit" { portraitMessage(message); return }
        if message.name == "musicRecording" { musicRecordingMessage(message); return }
        if message.name == "voiceRack" { voiceRackMessage(message); return }
        if message.name == "storyboardModel" { storyboardModelMessage(message); return }
        guard message.frameInfo.isMainFrame,
              let body = message.body as? [String: String],
              let file = body["file"], let source = body["data"],
              let request = body["request"], request.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" }),
              let comma = source.firstIndex(of: ","),
              let data = Data(base64Encoded: String(source[source.index(after: comma)...])) else { return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = URL(fileURLWithPath: file).lastPathComponent
        panel.beginSheetModal(for: window) { answer in
            // Older AppKit SDKs do not declare this completion handler main-actor isolated.
            DispatchQueue.main.async {
                var result = "canceled"
                if answer == .OK, let url = panel.url {
                    do {
                        try data.write(to: url, options: .atomic)
                        self.cloudBridge().remember(url)
                        result = "saved"
                    } catch {
                        self.showError(error.localizedDescription)
                        result = "failed"
                    }
                }
                message.webView?.evaluateJavaScript("window.lightekSaveResult('\(request)','\(result)')", completionHandler: nil)
            }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) {
        transition(.stop)
        discardMusicRecording()
        dismissStartupBrand()
        corpusProcess?.interrupt()
        process?.interrupt()
    }

    private func showError(_ message: String) {
        dismissStartupBrand()
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = message
        alert.runModal()
    }
}

@main
enum StudioMain {
    static func main() {
        if Array(CommandLine.arguments.dropFirst()) == ["--verify-metal"] {
            do {
                try MetalMeshRenderer.verify()
            } catch {
                FileHandle.standardError.write(Data(("Metal verification failed: \(error.localizedDescription)\n").utf8))
                exit(EXIT_FAILURE)
            }
            return
        }
        if CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--read-usdz" {
            do {
                FileHandle.standardOutput.write(try AssetReader.readUSDZ(URL(fileURLWithPath: CommandLine.arguments[2])))
            } catch {
                FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8))
                exit(EXIT_FAILURE)
            }
            return
        }
        let arguments = CommandLine.arguments
        if arguments.count == 5 && arguments[1] == "--process-voice-rack" {
            do {
                let settings = try Data(contentsOf: URL(fileURLWithPath: arguments[4]))
                let rack = try JSONDecoder().decode(VoiceRack.self, from: settings)
                try rack.render(input: URL(fileURLWithPath: arguments[2]), output: URL(fileURLWithPath: arguments[3]))
            } catch {
                FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8))
                exit(EXIT_FAILURE)
            }
            return
        }
        let app = NSApplication.shared
        let delegate = StudioApplication()
        app.setActivationPolicy(.regular)
        app.delegate = delegate
        app.run()
    }
}
