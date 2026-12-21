import Foundation

/// The main thread owns lifecycle decisions. Workspace documents can observe state
/// but never issue transitions or authorize a maintenance task.
final class NevaehLifecycle {
    enum Editor: String { case starting, ready, recovery, stopping }
    enum Film: String { case unchecked, checking, provisioning, repairing, verifying, rollingBack, ready, limited }
    enum Event {
        case start, workspaceLoaded, workerFailed, retry, background, foreground, stop
        case filmPhase(Film), filmFinished(success: Bool, complete: Bool)
    }
    enum Capability: String, CaseIterable {
        case edit, save, filmRender, diagnose, repair, checkpoint, rollback, restartEditor, viewLogs
    }
    private(set) var editor = Editor.starting
    private(set) var film = Film.unchecked
    private(set) var foreground = true
    private(set) var running = false
    private var beforeCheck = Film.unchecked
    var busy: Bool {
        switch film {
        case .checking, .provisioning, .repairing, .verifying, .rollingBack: return true
        default: return false
        }
    }

    func allows(_ capability: Capability) -> Bool {
        guard running, editor != .stopping else { return false }
        switch capability {
        case .edit, .save: return editor == .ready
        case .filmRender: return editor == .ready && film == .ready
        case .diagnose, .repair, .checkpoint, .rollback: return !busy
        case .restartEditor: return editor == .recovery
        case .viewLogs: return true
        }
    }

    func receive(_ event: Event) {
        guard editor != .stopping else { return }
        switch event {
        case .start: running = true
        case .workspaceLoaded: if editor == .starting { editor = .ready }
        case .workerFailed: editor = .recovery
        case .retry: if allows(.restartEditor) { editor = .starting }
        case .background: foreground = false
        case .foreground: foreground = true
        case .stop: running = false; editor = .stopping
        case .filmPhase(let phase):
            if !busy { beforeCheck = film }
            film = phase
        case .filmFinished(let success, let complete):
            film = success ? (complete ? .ready : beforeCheck) : .limited
        }
    }

    var summary: String {
        if editor == .recovery { return "Editor recovery · Film " + film.rawValue }
        if editor == .starting { return "Starting workspace" }
        switch film {
        case .unchecked: return "Film checks deferred"
        case .checking: return "Checking film engines"
        case .provisioning: return "Installing film engines"
        case .repairing: return "Repairing film engines"
        case .verifying: return "Verifying film engines"
        case .rollingBack: return "Restoring film checkpoint"
        case .ready: return "Film engines ready"
        case .limited: return "Film needs attention · Open Nevaeh"
        }
    }

    var snapshot: [String: Any] {
        return ["editor": editor.rawValue, "film": film.rawValue, "foreground": foreground,
                "running": running, "summary": summary,
                "capabilities": Capability.allCases.filter { allows($0) }.map { $0.rawValue }]
    }
}

extension NevaehLifecycle.Capability {
    var label: String {
        switch self {
        case .edit: return "Edit projects"
        case .save: return "Save"
        case .filmRender: return "Native cinema rendering"
        case .diagnose: return "Diagnose"
        case .repair: return "Repair and verify"
        case .checkpoint: return "Save checkpoint"
        case .rollback: return "Roll back"
        case .restartEditor: return "Retry editor"
        case .viewLogs: return "View logs"
        }
    }
}
