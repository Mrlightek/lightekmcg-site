import AppKit
import WebKit

final class StudioApplication: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var process: Process?
    private var origin: URL?

    func applicationWillFinishLaunching(_ notification: Notification) {
        let mainMenu = NSMenu()
        let applicationItem = NSMenuItem()
        let applicationMenu = NSMenu(title: "Lightek Studio")
        let quit = NSMenuItem(title: "Quit Lightek Studio",
                              action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        quit.target = NSApp
        quit.keyEquivalentModifierMask = [.command]
        applicationMenu.addItem(quit)
        applicationItem.submenu = applicationMenu
        mainMenu.addItem(applicationItem)
        NSApp.mainMenu = mainMenu
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(self, name: "saveFile")
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1330, height: 850),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered, defer: false
        )
        window.title = "Lightek Studio"
        window.minSize = NSSize(width: 780, height: 610)
        window.contentView = webView
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        launch(webView)
    }

    private func launch(_ webView: WKWebView) {
        guard let script = Bundle.main.url(forResource: "studio", withExtension: "py") else {
            showError("The Studio runtime is missing from this application.")
            return
        }
        let worker = Process()
        let stream = Pipe()
        worker.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        worker.arguments = ["python3", script.path, "--no-browser"]
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = "/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin:" + (env["PATH"] ?? "")
        worker.environment = env
        worker.standardOutput = stream
        do {
            try worker.run()
            process = worker
        } catch {
            showError(error.localizedDescription)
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
                if let url = url, url.host == "127.0.0.1", url.scheme == "http" {
                    self.origin = url
                    webView.load(URLRequest(url: url))
                } else {
                    self.showError("Studio could not start. Install Python 3.9 or newer, then reopen the app.")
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

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              let body = message.body as? [String: String],
              let file = body["file"], let source = body["data"],
              let request = body["request"], request.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" }),
              let comma = source.firstIndex(of: ","),
              let data = Data(base64Encoded: String(source[source.index(after: comma)...])) else { return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = URL(fileURLWithPath: file).lastPathComponent
        panel.beginSheetModal(for: window) { answer in
            var result = "canceled"
            if answer == .OK, let url = panel.url {
                do {
                    try data.write(to: url, options: .atomic)
                    result = "saved"
                } catch {
                    self.showError(error.localizedDescription)
                    result = "failed"
                }
            }
            message.webView?.evaluateJavaScript("window.lightekSaveResult('\(request)','\(result)')")
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) { process?.interrupt() }

    private func showError(_ message: String) {
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = message
        alert.runModal()
    }
}

let app = NSApplication.shared
let delegate = StudioApplication()
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
