import AppKit
import Foundation

private final class IntelligenceRedirectGuard: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor
final class IntelligencePreferences: NSObject {
    private let origin: URL
    private lazy var session = URLSession(configuration: .ephemeral, delegate: IntelligenceRedirectGuard(), delegateQueue: nil)
    private let panel = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 650, height: 640),
                                styleMask: [.titled, .closable], backing: .buffered, defer: false)
    private let trusted = NSTextField(wrappingLabelWithString: "")
    private let summary = NSTextField(wrappingLabelWithString: "")
    private let review = NSTextField(wrappingLabelWithString: "")
    private let status = NSTextField(wrappingLabelWithString: "")
    private let enable = NSButton(checkboxWithTitle: "Automatically merge eligible branches when idle", target: nil, action: nil)
    private let compression = NSButton(checkboxWithTitle: "PNG compression", target: nil, action: nil)
    private let threads = NSButton(checkboxWithTitle: "Render threads", target: nil, action: nil)
    private let could = NSButton(checkboxWithTitle: "Allow could/ experiments", target: nil, action: nil)
    private let score = NSTextField(string: "4")
    private let pick = NSPopUpButton(frame: .zero, pullsDown: false)
    private let proposals = NSPopUpButton(frame: .zero, pullsDown: false)
    private let history = NSPopUpButton(frame: .zero, pullsDown: false)
    private let voice = NSPopUpButton(frame: .zero, pullsDown: false)
    private let report = NSButton(title: "SME Report…", target: nil, action: nil)
    private let merge = NSButton(title: "Merge into main", target: nil, action: nil)
    private let rollback = NSButton(title: "Restore Snapshot…", target: nil, action: nil)
    private let queue = NSButton(title: "Queue Benchmark", target: nil, action: nil)
    private let cancel = NSButton(title: "Cancel Benchmark", target: nil, action: nil)
    private let save = NSButton(title: "Save Policy", target: nil, action: nil)
    private var rows: [[String: Any]] = []
    private var snapshots: [[String: Any]] = []
    private var token: String?
    private var requesting = false
    private var loadedPolicy = false
    private var benchmarkPhase = "idle"
    private var timer: Timer?

    init(origin: URL) {
        self.origin = origin
        super.init()
        panel.title = "Lightek Intelligence Preferences"
        panel.isReleasedWhenClosed = false
        panel.hidesOnDeactivate = false
        trusted.font = NSFont.monospacedSystemFont(ofSize: 12, weight: .medium)
        status.textColor = .secondaryLabelColor
        review.textColor = .secondaryLabelColor
        score.alignment = .right
        score.toolTip = "Minimum score delta, from 0 to 100"
        score.widthAnchor.constraint(equalToConstant: 58).isActive = true
        pick.addItems(withTitles: ["PNG compression", "Render threads"])
        voice.addItems(withTitles: ["Graphics & look-dev", "CAD & scene", "Motion & timing", "Render & pipeline"])
        voice.selectItem(at: 3)
        for (control, action) in [(queue, #selector(startBenchmark)), (cancel, #selector(cancelBenchmark)),
                                  (save, #selector(savePolicy)), (merge, #selector(mergeBranch)),
                                  (rollback, #selector(restoreSnapshot)), (report, #selector(showReport))] {
            control.target = self
            control.action = action
        }
        proposals.target = self
        proposals.action = #selector(updateReview)

        @MainActor func heading(_ title: String) -> NSTextField {
            let field = NSTextField(labelWithString: title)
            field.font = .boldSystemFont(ofSize: 13)
            return field
        }
        @MainActor func row(_ views: [NSView]) -> NSStackView {
            let stack = NSStackView(views: views)
            stack.orientation = .horizontal
            stack.alignment = .centerY
            stack.spacing = 10
            return stack
        }
        let content = NSStackView(views: [
            heading("Trusted workflow"), trusted, NSBox(),
            heading("Automatic updates"), enable, row([compression, threads, could]),
            row([NSTextField(labelWithString: "Minimum score delta"), score, save]), NSBox(),
            heading("Local benchmark"), row([pick, queue, cancel]), summary,
            heading("Review proposals"), row([proposals, merge]), review, row([voice, report]),
            heading("Restore history"), row([history, rollback]), status
        ])
        content.orientation = .vertical
        content.alignment = .leading
        content.spacing = 9
        content.translatesAutoresizingMaskIntoConstraints = false
        let view = NSView()
        view.addSubview(content)
        panel.contentView = view
        NSLayoutConstraint.activate([
            content.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 22),
            content.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -22),
            content.topAnchor.constraint(equalTo: view.topAnchor, constant: 20),
            content.bottomAnchor.constraint(lessThanOrEqualTo: view.bottomAnchor, constant: -16),
            summary.widthAnchor.constraint(equalTo: content.widthAnchor),
            status.widthAnchor.constraint(equalTo: content.widthAnchor),
            review.widthAnchor.constraint(equalTo: content.widthAnchor)
        ])
        for box in content.arrangedSubviews.compactMap({ $0 as? NSBox }) {
            box.boxType = .separator
            box.widthAnchor.constraint(equalTo: content.widthAnchor).isActive = true
        }
        proposals.widthAnchor.constraint(equalToConstant: 326).isActive = true
        history.widthAnchor.constraint(equalToConstant: 326).isActive = true
        updateButtons()
    }

    func show() {
        panel.center()
        panel.makeKeyAndOrderFront(nil)
        loadedPolicy = false
        request("status")
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] timer in
            guard let preferences = self else { timer.invalidate(); return }
            DispatchQueue.main.async {
                guard preferences.panel.isVisible else {
                    preferences.timer?.invalidate()
                    preferences.timer = nil
                    return
                }
                preferences.request("status")
            }
        }
    }

    private func request(_ action: String, _ payload: [String: Any] = [:]) {
        guard !requesting, let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
        send(action, data)
    }

    private func send(_ action: String, _ requestBody: Data) {
        if token == nil {
            guard let url = URL(string: "/api/status", relativeTo: origin) else { return }
            requesting = true
            updateButtons()
            session.dataTask(with: URLRequest(url: url, timeoutInterval: 5)) { [weak self] data, response, _ in
                guard let preferences = self else { return }
                let code = (response as? HTTPURLResponse)?.statusCode
                DispatchQueue.main.async {
                    let body = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                    preferences.requesting = false
                    if code == 200, let value = body?["token"] as? String {
                        preferences.token = value
                        preferences.send(action, requestBody)
                    } else {
                        preferences.status.stringValue = "The local Studio worker is unavailable."
                        preferences.updateButtons()
                    }
                }
            }.resume()
            return
        }
        guard let url = URL(string: "/api/intelligence/" + action, relativeTo: origin) else { return }
        var request = URLRequest(url: url, timeoutInterval: 8)
        request.httpMethod = "POST"
        request.setValue(origin.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")), forHTTPHeaderField: "Origin")
        request.setValue(token, forHTTPHeaderField: "X-Studio-Token")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = requestBody
        requesting = true
        updateButtons()
        session.dataTask(with: request) { [weak self] data, response, _ in
            guard let preferences = self else { return }
            let code = (response as? HTTPURLResponse)?.statusCode
            DispatchQueue.main.async {
                let body = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                preferences.requesting = false
                if code == 200, let body = body {
                    if action == "report", let text = body["text"] as? String {
                        preferences.presentReport(text)
                    } else {
                        preferences.present(body, updatePolicy: action == "settings" || !preferences.loadedPolicy)
                        if action != "status" { preferences.status.stringValue = "Workflow updated." }
                    }
                } else {
                    if code == 403 { preferences.token = nil }
                    preferences.status.stringValue = body?["error"] as? String ?? "The local Studio worker is unavailable."
                }
                preferences.updateButtons()
            }
        }.resume()
    }

    private func present(_ body: [String: Any], updatePolicy: Bool) {
        let main = body["main"] as? [String: Any] ?? [:]
        let config = main["config"] as? [String: Int] ?? [:]
        let commit = main["commit"] as? String ?? ""
        trusted.stringValue = "main \(commit.prefix(12))   •   \(config["render_threads"] ?? 2) threads   •   PNG \(config["png_compression"] ?? 3)"
        if updatePolicy, let policy = main["auto_merge"] as? [String: Any] {
            enable.state = policy["enabled"] as? Bool == true ? .on : .off
            let allowed = policy["allowed"] as? [String] ?? []
            compression.state = allowed.contains("png_compression") ? .on : .off
            threads.state = allowed.contains("render_threads") ? .on : .off
            score.stringValue = String(policy["min_score_delta"] as? Double ?? 4)
            could.state = policy["allow_could_branches"] as? Bool == true ? .on : .off
            loadedPolicy = true
        }

        let job = body["benchmark"] as? [String: Any] ?? [:]
        benchmarkPhase = job["phase"] as? String ?? "idle"
        switch benchmarkPhase {
        case "queued": summary.stringValue = "Queued. Starts after Studio is idle."
        case "running": summary.stringValue = "Measuring local render time and memory (\(job["completed"] ?? 0)/\(job["total"] ?? 0))."
        case "complete": summary.stringValue = "Benchmark complete. Review the measured proposal below."
        case "cancelled": summary.stringValue = "Benchmark cancelled."
        case "failed": summary.stringValue = job["message"] as? String ?? "Benchmark failed."
        default: summary.stringValue = "Runs on synthetic assets. Playback or rendering takes priority."
        }

        let oldRows = rows.map { ($0["branch"] as? String ?? "") + String($0["merged"] as? Bool == true) }
        rows = (body["proposals"] as? [[String: Any]] ?? []).sorted {
            let left = $0["merged"] as? Bool == true
            let right = $1["merged"] as? Bool == true
            return left != right ? !left : ($0["branch"] as? String ?? "") > ($1["branch"] as? String ?? "")
        }
        let newRows = rows.map { ($0["branch"] as? String ?? "") + String($0["merged"] as? Bool == true) }
        if proposals.numberOfItems == 0 || oldRows != newRows {
            let old = proposals.selectedItem?.representedObject as? String
            proposals.removeAllItems()
            for row in rows {
                if let branch = row["branch"] as? String {
                    let kind = branch.hasPrefix("should/") ? "Fix" : "Experiment"
                    let state = row["merged"] as? Bool == true ? " · Merged" : ""
                    proposals.addItem(withTitle: "\(kind) · \(branch)\(state)")
                    proposals.lastItem?.representedObject = branch
                }
            }
            if rows.isEmpty { proposals.addItem(withTitle: "No proposals") }
            if let old = old, let item = proposals.itemArray.first(where: { $0.representedObject as? String == old }) {
                proposals.select(item)
            }
        }

        let oldHistory = snapshots.compactMap { $0["commit"] as? String }
        snapshots = Array((body["history"] as? [[String: Any]] ?? []).dropFirst())
        if history.numberOfItems == 0 || oldHistory != snapshots.compactMap({ $0["commit"] as? String }) {
            let prior = history.selectedItem?.representedObject as? String
            history.removeAllItems()
            for snapshot in snapshots {
                if let digest = snapshot["commit"] as? String {
                    let kind = snapshot["kind"] as? String ?? "snapshot"
                    history.addItem(withTitle: "\(digest.prefix(12))  •  \(kind)")
                    history.lastItem?.representedObject = digest
                }
            }
            if snapshots.isEmpty { history.addItem(withTitle: "No earlier snapshots") }
            if let prior = prior, let item = history.itemArray.first(where: { $0.representedObject as? String == prior }) {
                history.select(item)
            }
        }
        updateReview()
    }

    private var selection: [String: Any]? {
        guard let id = proposals.selectedItem?.representedObject as? String else { return nil }
        return rows.first { $0["branch"] as? String == id }
    }

    @objc private func updateReview() {
        if let note = selection?["bridge_note"] as? String {
            review.stringValue = note
        } else if let row = selection {
            let score = (row["score"] as? Double ?? 0) / 2
            let outcome: String
            if row["merged"] as? Bool == true { outcome = "Merged" }
            else if row["stale"] as? Bool == true { outcome = "Stale benchmark" }
            else { outcome = row["passed"] as? Bool == true ? "Checks passed" : "Output or regression check failed" }
            review.stringValue = "\(outcome)  •  Score delta \(String(format: "%+.2f", score))"
        } else {
            review.stringValue = "Completed benchmarks appear here."
        }
        updateButtons()
    }

    private func updateButtons() {
        let active = benchmarkPhase == "queued" || benchmarkPhase == "running"
        queue.isEnabled = !requesting && !active
        cancel.isEnabled = !requesting && active
        save.isEnabled = !requesting && loadedPolicy
        merge.isEnabled = !requesting && (selection?["stale"] as? Bool != true)
            && (selection?["merged"] as? Bool != true) && (selection?["passed"] as? Bool == true)
        report.isEnabled = !requesting && selection != nil
        rollback.isEnabled = !requesting && (history.selectedItem?.representedObject is String)
    }

    @objc private func startBenchmark() {
        request("benchmark", ["setting": pick.indexOfSelectedItem == 0 ? "png_compression" : "render_threads"])
    }

    @objc private func cancelBenchmark() { request("cancel-benchmark") }

    @objc private func savePolicy() {
        var fields: [String] = []
        if compression.state == .on { fields.append("png_compression") }
        if threads.state == .on { fields.append("render_threads") }
        guard let threshold = Double(score.stringValue), threshold.isFinite, (0...100).contains(threshold) else {
            status.stringValue = "Enter a minimum score delta from 0 to 100."
            return
        }
        guard enable.state != .on || !fields.isEmpty else {
            status.stringValue = "Select at least one allowed setting before enabling automatic merge."
            return
        }
        request("settings", ["enabled": enable.state == .on, "min_score_delta": threshold,
                             "allow_could_branches": could.state == .on, "allowed": fields])
    }

    @objc private func mergeBranch() {
        if let branch = selection?["branch"] as? String { request("merge", ["branch": branch]) }
    }

    @objc private func showReport() {
        let profiles = ["graphics", "cad", "motion", "render"]
        guard let branch = selection?["branch"] as? String, profiles.indices.contains(voice.indexOfSelectedItem) else { return }
        request("report", ["branch": branch, "voice": profiles[voice.indexOfSelectedItem]])
    }

    private func presentReport(_ text: String) {
        guard panel.attachedSheet == nil else { return }
        let alert = NSAlert()
        alert.messageText = "Workflow Evidence"
        let scroll = NSScrollView(frame: NSRect(x: 0, y: 0, width: 600, height: 430))
        scroll.hasVerticalScroller = true
        let content = NSTextView(frame: NSRect(origin: .zero, size: scroll.contentSize))
        content.isEditable = false
        content.isSelectable = true
        content.isVerticallyResizable = true
        content.autoresizingMask = [.width]
        content.textContainer?.widthTracksTextView = true
        content.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
        content.string = text
        scroll.documentView = content
        alert.accessoryView = scroll
        alert.addButton(withTitle: "Done")
        alert.beginSheetModal(for: panel, completionHandler: nil)
    }

    @objc private func restoreSnapshot() {
        guard let digest = history.selectedItem?.representedObject as? String else { return }
        let alert = NSAlert()
        alert.messageText = "Restore workflow \(digest.prefix(12))?"
        alert.informativeText = "The restored settings apply to the next render. Running jobs keep their current settings."
        alert.addButton(withTitle: "Restore")
        alert.addButton(withTitle: "Cancel")
        if alert.runModal() == .alertFirstButtonReturn { request("rollback", ["commit": digest]) }
    }
}
