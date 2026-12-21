import CryptoKit
import AppKit
import WebKit
import Security

private struct CloudLogin: Codable {
    var account: CloudAccount?
    var cookies: [[String: String]]
}

private enum CloudKeychain {
    static func query(_ origin: CloudOrigin) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.lightek.studio.cloud",
         kSecAttrAccount as String: origin.url.absoluteString]
    }

    static func read(_ origin: CloudOrigin) -> CloudLogin {
        var fetch = query(origin)
        fetch[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(fetch as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data, let login = try? JSONDecoder().decode(CloudLogin.self, from: data) else {
            return CloudLogin(account: nil, cookies: [])
        }
        return login
    }

    static func write(_ login: CloudLogin, _ origin: CloudOrigin) throws {
        let key = query(origin)
        let data = try JSONEncoder().encode(login)
        let values = [kSecValueData as String: data]
        var status = SecItemUpdate(key as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(key.merging(values) { _, value in value } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw CloudFailure("Studio could not save the session in Keychain.") }
    }
}

private final class CloudRedirectGuard: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor
final class LightekCloudBridge: NSObject, WKNavigationDelegate, WKUIDelegate, WKHTTPCookieStoreObserver {
    private weak var window: NSWindow?
    private var browser: WKWebView?
    private var workspace: NSView?
    private var browserOrigin: CloudOrigin?
    private var lastFiles: [String: URL] = [:]
    private var working = false
    private let base: URL
    private lazy var outbox: Result<CloudOutbox, Error> = Result { try CloudOutbox(folder: base) }
    private let defaults = UserDefaults.standard
    private let allowedMedia = ["mp4": "video/mp4", "png": "image/png", "jpg": "image/jpeg",
                                "jpeg": "image/jpeg", "webp": "image/webp", "ltkshow": "application/vnd.lightek.show+json"]

    init(window: NSWindow) {
        self.window = window
        base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Lightek Studio/Cloud Outbox", isDirectory: true)
        super.init()
    }

    func remember(_ url: URL) {
        let ext = url.pathExtension.lowercased()
        if allowedMedia[ext] != nil { lastFiles[ext] = url }
    }

    private func endpoint(_ environment: String) throws -> CloudOrigin {
        guard ["production", "staging", "local"].contains(environment) else { throw CloudFailure("Choose a cloud environment.") }
        let fallback = environment == "production" ? "https://lightekmcg.com" : environment == "local" ? "http://localhost:3000" : ""
        return try CloudOrigin(defaults.string(forKey: "cloud.origin." + environment) ?? fallback)
    }

    func command(_ body: [String: Any]) async throws -> [String: Any] {
        let operation = body["operation"] as? String ?? ""
        let environment = body["environment"] as? String ?? "production"
        if operation == "close" { close(); return [:] }
        if operation == "settings" {
            return ["origins": ["production", "staging", "local"].reduce(into: [String: String]()) { result, key in
                result[key] = (try? endpoint(key).url.absoluteString) ?? ""
            }, "recent": lastFiles.keys.sorted()]
        }
        if operation == "configure" {
            guard !working, browser == nil, ["production", "staging", "local"].contains(environment) else {
                throw CloudFailure("Close the cloud workspace and finish syncing before changing its origin.")
            }
            let origin = try CloudOrigin(body["origin"] as? String ?? "")
            defaults.set(origin.url.absoluteString, forKey: "cloud.origin." + environment)
            return ["origin": origin.url.absoluteString]
        }
        if operation == "fileProof" {
            let ext = body["recent"] as? String ?? ""
            guard ["mp4", "ltkshow"].contains(ext), let file = lastFiles[ext] else {
                throw CloudFailure("Save the venture export first.")
            }
            return try await io {
                let values = try file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
                guard values.isRegularFile == true, let size = values.fileSize, size > 0, size <= 250 * 1024 * 1024 else {
                    throw CloudFailure("Choose a regular Studio export up to 250 MB.")
                }
                let handle = try FileHandle(forReadingFrom: file)
                defer { try? handle.close() }
                var sha = SHA256(), compatible = Insecure.MD5()
                while let bytes = try handle.read(upToCount: 1024 * 1024), !bytes.isEmpty {
                    sha.update(data: bytes); compatible.update(data: bytes)
                }
                return ["sha256": sha.finalize().map { String(format: "%02x", $0) }.joined(),
                        "checksum": Data(compatible.finalize()).base64EncodedString()]
            }
        }
        let origin = try endpoint(environment)
        if operation == "open" {
            guard !working, let module = CloudWorkspace(rawValue: body["module"] as? String ?? "") else {
                throw CloudFailure("Choose a workspace after sync finishes.")
            }
            show(module, origin); return [:]
        }
        let store = try outbox.get()
        let login = CloudKeychain.read(origin)
        if operation == "outbox" {
            guard !working else { throw CloudFailure("Cloud sync is in progress.") }
            return ["account": login.account?.user ?? "", "jobs": rows(store, origin, login.account)]
        }
        if operation == "discard" {
            guard !working, let id = body["id"] as? String, let job = store.jobs.first(where: {
                $0.id == id && $0.origin == origin.url.absoluteString && $0.account == login.account
            }), job.status != .accepted else { throw CloudFailure("This action cannot be removed from the local outbox.") }
            try store.remove(job)
            return [:]
        }
        guard !working, browser == nil else { throw CloudFailure("Finish the current cloud operation first.") }
        working = true
        defer { working = false }
        if operation == "enqueue" {
            guard let account = login.account else { throw CloudFailure("Sign in to this origin and verify the account first.") }
            let kind = CloudJob.Kind(rawValue: body["kind"] as? String ?? "")
            let title = try text(body, "title", max: 160)
            let message = try text(body, "body", max: 5000)
            let target = try text(body, "target", max: 160)
            guard let kind = kind else { throw CloudFailure("Choose a cloud action.") }
            if kind == .message || kind == .comment {
                guard positiveID(target), !message.isEmpty else { throw CloudFailure("Enter a valid destination ID and reply.") }
            } else if kind == .page {
                guard positiveID(target), !title.isEmpty, let revision = body["revision"] as? String,
                      revision.count <= 65, !revision.isEmpty else { throw CloudFailure("Load the page revision before queuing an edit.") }
            } else {
                guard !title.isEmpty || !message.isEmpty else { throw CloudFailure("Enter a title or a post.") }
                guard target.isEmpty || target.range(of: "^[a-z0-9-]+$", options: .regularExpression) != nil else {
                    throw CloudFailure("Enter a community slug or leave the destination blank.")
                }
            }
            let file: URL?
            if kind == .media {
                if let ext = body["recent"] as? String { file = lastFiles[ext] }
                else { file = await pickFile() }
                guard let file = file, allowedMedia[file.pathExtension.lowercased()] != nil else {
                    throw CloudFailure("Choose an exported MP4, image, or .ltkshow file.")
                }
            } else { file = nil }
            var job = CloudJob(origin: origin.url.absoluteString, account: account, kind: kind,
                               title: title, body: message, target: target)
            job.name = file.map {
                String($0.deletingPathExtension().lastPathComponent.prefix(160)) + "." + $0.pathExtension.lowercased()
            }
            if kind == .page { job.revision = body["revision"] as? String }
            let queued = job
            try await io { try store.add(queued, file: file) }
            return ["id": job.id]
        }
        let session = sessionFor(origin, login)
        defer { session.finishTasksAndInvalidate() }
        let bootstrap = try await json(session, origin, "/api/nevaeh/bootstrap")
        let identity = bootstrap["identity"] as? [String: Any]
        let site = bootstrap["site"] as? [String: Any]
        guard let user = scalar(identity?["id"]), let siteID = scalar(site?["id"]),
              let csrf = bootstrap["csrf_token"] as? String, !csrf.isEmpty else {
            throw CloudFailure("Sign in to the configured Lightek workspace first.")
        }
        let account = CloudAccount(user: user, site: siteID)
        try CloudKeychain.write(CloudLogin(account: account, cookies: cookieRecords(session.configuration.httpCookieStorage?.cookies ?? [], origin)), origin)
        let originDigest = SHA256.hash(data: Data(origin.url.absoluteString.utf8))
            .map { String(format: "%02x", $0) }.joined()
        if operation == "verify" || operation == "ventureVerifyAccount" {
            if operation == "ventureVerifyAccount" {
                let enrollment = try await ventureStatus(session, origin, csrf, ["phase": "enrollment"])
                guard scalar(enrollment["site_id"]) == account.site else {
                    throw CloudFailure("Connect the venture’s Lightek website before locking the venture.")
                }
            }
            return ["account": account.user, "site": site?["name"] as? String ?? account.site,
                    "siteId": account.site, "originDigest": originDigest]
        }
        if operation == "ventureReadiness" || operation == "ventureOpenSite" {
            guard scalar(body["account"]) == account.user, scalar(body["site"]) == account.site,
                  scalar(body["origin"]) == originDigest,
                  let phase = body["phase"] as? String, ["drop", "operations", "launch"].contains(phase) else {
                throw CloudFailure("Reconnect the original venture account and Lightek site.")
            }
            guard operation != "ventureOpenSite" || phase == "launch" else {
                throw CloudFailure("Verify the venture launch before opening the site.")
            }
            var input: [String: Any] = ["phase": phase, "venture_title": try text(body, "ventureTitle", max: 80)]
            if phase != "operations" {
                for key in ["cut_post", "bundle_post"] where phase == "launch" {
                    guard let id = scalar(body[key]), positiveID(id), id.count <= 19 else {
                        throw CloudFailure("Enter the published Lightek post IDs.")
                    }
                    input[key] = id
                }
                for key in ["cut_checksum", "bundle_checksum"] {
                    let digest = try text(body, key, max: 24)
                    guard let data = Data(base64Encoded: digest), data.count == 16 else {
                        throw CloudFailure("Save the Studio render and show package before verifying the delivery.")
                    }
                    input[key] = digest
                }
            }
            var response = try await ventureStatus(session, origin, csrf, input)
            if phase == "launch", var checks = response["checks"] as? [String: Any],
               let host = response["host"] as? String {
                let publicOrigin = try CloudOrigin("https://" + host)
                let configuration = URLSessionConfiguration.ephemeral
                configuration.httpShouldSetCookies = false
                configuration.timeoutIntervalForRequest = 10
                let probe = URLSession(configuration: configuration, delegate: CloudRedirectGuard(), delegateQueue: nil)
                defer { probe.finishTasksAndInvalidate() }
                let health = try? await json(probe, publicOrigin, "/__lightek/site-health")
                checks["health"] = scalar(health?["site_id"]) == account.site && scalar(health?["domain"]) == host
                    && !(scalar(health?["application_key"]) ?? "").isEmpty
                response["checks"] = checks
                if operation == "ventureOpenSite", response["rules_version"] as? Int == 2,
                   let rules = response["money_rules"] as? [String: String], rules["susu_ledger"] != nil,
                   Set(checks.keys) == Set(["cut", "bundle", "creator_card", "susu", "accounting",
                                             "storefront", "infrastructure", "health"]),
                   checks.values.allSatisfy({ ($0 as? Bool) == true }) {
                    NSWorkspace.shared.open(publicOrigin.url)
                }
            }
            return response
        }
        if operation == "page" {
            let id = try text(body, "target", max: 24)
            guard positiveID(id) else { throw CloudFailure("Enter a page ID.") }
            return try await json(session, origin, "/api/studio-desktop/pages/" + id)
        }
        if operation == "sync" {
            // One bounded pass. Accepted actions are checked by receipt on the next pass.
            let matching = store.jobs.filter { $0.origin == origin.url.absoluteString && $0.account == account }
            for job in matching.filter({$0.status == .queued || $0.status == .accepted}).prefix(8) {
                try await sync(job, store, session, origin, csrf)
            }
            try CloudKeychain.write(CloudLogin(account: account, cookies: cookieRecords(session.configuration.httpCookieStorage?.cookies ?? [], origin)), origin)
            return ["jobs": rows(store, origin, account)]
        }
        throw CloudFailure("Unknown cloud action.")
    }

    private func ventureStatus(_ session: URLSession, _ origin: CloudOrigin, _ csrf: String,
                               _ input: [String: Any]) async throws -> [String: Any] {
        do {
            return try await json(session, origin, "/api/studio-desktop/venture-readiness",
                                  method: "POST", csrf: csrf, body: input)
        } catch let failure as HTTPFailure {
            if failure.code == 404 {
                throw CloudFailure("Connect a managed Lightek website with Venture Incubator support.")
            }
            if [401, 403].contains(failure.code) {
                throw CloudFailure("Verify the account’s Lightek website access and sign in again.")
            }
            throw CloudFailure("Lightek could not verify this venture stage. Check the connected site and try again.")
        }
    }

    private func sync(_ original: CloudJob, _ store: CloudOutbox, _ session: URLSession, _ origin: CloudOrigin, _ csrf: String) async throws {
        var job = original
        do {
            let result: [String: Any]
            if let receipt = job.receipt {
                result = try await json(session, origin, "/api/nevaeh/executions/" + receipt)
            } else {
                if job.kind == .media && job.uploadID == nil {
                    let staged = store.media(job.id)
                    let name = job.name ?? ""
                    let ext = URL(fileURLWithPath: name).pathExtension.lowercased()
                    let upload = try await uploadMedia(session, origin, csrf, staged, name, ext)
                    guard let signed = upload["signed_id"] as? String else { throw CloudFailure("The upload did not return a media reference.") }
                    job.uploadID = signed
                    try store.save(job)
                }
                var payload: [String: Any] = ["request_key": job.id]
                let capability: String
                switch job.kind {
                case .message:
                    capability = "messages.send"
                    payload["conversation_id"] = job.target
                    payload["body"] = job.body
                case .comment:
                    capability = "community.post.create"
                    payload["parent_id"] = job.target
                    payload["content"] = job.body
                case .post, .media:
                    capability = "community.post.create"
                    let ext = URL(fileURLWithPath: job.name ?? "").pathExtension.lowercased()
                    payload["kind"] = ext == "mp4" ? "video" : (ext.isEmpty || ext == "ltkshow" ? "post" : "photo")
                    payload["title"] = job.title
                    payload["content"] = job.body
                    payload["visibility"] = job.target.isEmpty ? "public" : "community"
                    if !job.target.isEmpty { payload["slug"] = job.target }
                    if let uploadID = job.uploadID { payload["media_ids"] = [uploadID] }
                case .page:
                    capability = ""
                }
                job.status = .submitting
                try store.save(job)
                if job.kind == .page {
                    result = try await json(session, origin, "/api/studio-desktop/pages/" + job.target,
                        method: "PATCH", csrf: csrf, body: ["title": job.title, "revision": job.revision ?? "", "request_key": job.id])
                } else {
                    result = try await json(session, origin, "/api/nevaeh/execute", method: "POST", csrf: csrf,
                        body: ["capability": capability, "payload": payload, "prefer_async": true])
                }
            }
            if result["status"] as? String == "completed" { job.status = .complete; job.note = "" }
            else if result["status"] as? String == "failed" { job.status = .failed; job.note = "The server rejected the action." }
            else if let receipt = scalar(result["work_item_id"]), positiveID(receipt) {
                job.status = .accepted; job.receipt = receipt
            } else { throw CloudFailure("The server did not return an action receipt.") }
            try store.save(job)
        } catch let failure as HTTPFailure {
            if failure.code == 401 || failure.code == 403 || (300..<400).contains(failure.code) {
                job.status = original.status; try store.save(job)
                throw CloudFailure("Sign in again or verify your access to this workspace.")
            }
            if failure.code < 500 && failure.code != 429 {
                job.status = .failed
                job.note = "Server response " + String(failure.code) + ". Review the source and permissions."
                try store.save(job)
            } else {
                try recover(&job, store, original)
                throw CloudFailure("Sync paused. Check the connection and try again.")
            }
        } catch {
            try recover(&job, store, original)
            throw CloudFailure("Sync paused. Check the connection and try again.")
        }
    }

    private func recover(_ job: inout CloudJob, _ store: CloudOutbox, _ original: CloudJob) throws {
        if job.status == .submitting && !job.retrySafe {
            job.status = .uncertain
            job.note = "Delivery is unknown. Check Messages before sending again."
        } else { job.status = original.status }
        try store.save(job)
    }

    private func rows(_ outbox: CloudOutbox, _ origin: CloudOrigin, _ account: CloudAccount?) -> [[String: String]] {
        outbox.jobs.filter { $0.origin == origin.url.absoluteString && $0.account == account }.map { job in
            ["id": job.id, "kind": job.kind.rawValue, "status": job.status.rawValue,
             "label": job.title.isEmpty ? String(job.body.prefix(90)) : job.title, "note": job.note]
        }
    }

    private func text(_ data: [String: Any], _ key: String, max: Int) throws -> String {
        let value = (data[key] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard value.count <= max else { throw CloudFailure("One of the cloud fields is too long.") }
        return value
    }

    private func scalar(_ value: Any?) -> String? {
        if let number = value as? NSNumber { return number.stringValue }
        return value as? String
    }

    private func positiveID(_ value: String) -> Bool {
        value.range(of: "^[1-9][0-9]{0,17}$", options: .regularExpression) != nil
    }

    private func pickFile() async -> URL? {
        guard let window = window else { return nil }
        let picker = NSOpenPanel()
        picker.allowedFileTypes = Array(allowedMedia.keys)
        return await withCheckedContinuation { continuation in
            picker.beginSheetModal(for: window) { response in continuation.resume(returning: response == .OK ? picker.url : nil) }
        }
    }

    private func io<T>(_ work: @escaping () throws -> T) async throws -> T {
        try await withCheckedThrowingContinuation { continuation in
            DispatchQueue.global(qos: .utility).async {
                continuation.resume(with: Result { try work() })
            }
        }
    }

    private func restoreCookie(_ values: [String: String]) -> HTTPCookie? {
        var properties: [HTTPCookiePropertyKey: Any] = Dictionary(uniqueKeysWithValues: values.map {
            (HTTPCookiePropertyKey(rawValue: $0.key), $0.value as Any)
        })
        if let expires = values[HTTPCookiePropertyKey.expires.rawValue] {
            guard let date = ISO8601DateFormatter().date(from: expires), date > Date() else { return nil }
            properties[.expires] = date
        }
        return HTTPCookie(properties: properties)
    }

    private func sessionFor(_ origin: CloudOrigin, _ login: CloudLogin) -> URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 25
        config.timeoutIntervalForResource = 240
        for values in login.cookies {
            if let cookie = restoreCookie(values) {
                config.httpCookieStorage?.setCookie(cookie)
            }
        }
        return URLSession(configuration: config, delegate: CloudRedirectGuard(), delegateQueue: nil)
    }

    private struct HTTPFailure: Error { let code: Int }

    private func request(_ origin: CloudOrigin, _ path: String, method: String, csrf: String?) -> URLRequest {
        var req = URLRequest(url: origin.route(path), cachePolicy: .reloadIgnoringLocalCacheData)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let csrf = csrf {
            req.setValue(csrf, forHTTPHeaderField: "X-CSRF-Token")
            req.setValue(origin.url.absoluteString, forHTTPHeaderField: "Origin")
        }
        return req
    }

    nonisolated private func response(_ data: Data?, _ response: URLResponse?, _ error: Error?) -> Result<[String: Any], Error> {
        if let error = error { return .failure(error) }
        guard let http = response as? HTTPURLResponse else { return .failure(CloudFailure("The cloud response is unavailable.")) }
        guard (200..<300).contains(http.statusCode) else { return .failure(HTTPFailure(code: http.statusCode)) }
        guard let data = data, data.count <= 4_000_000,
              let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return .failure(CloudFailure("The cloud response is invalid."))
        }
        return .success(value)
    }

    private func json(_ session: URLSession, _ origin: CloudOrigin, _ path: String, method: String = "GET",
                      csrf: String? = nil, body: [String: Any]? = nil) async throws -> [String: Any] {
        var req = request(origin, path, method: method, csrf: csrf)
        if let body = body {
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return try await withCheckedThrowingContinuation { continuation in
            session.dataTask(with: req) { data, result, error in
                continuation.resume(with: self.response(data, result, error))
            }.resume()
        }
    }

    private func uploadMedia(_ session: URLSession, _ origin: CloudOrigin, _ csrf: String, _ source: URL,
                             _ name: String, _ ext: String) async throws -> [String: Any] {
        guard let type = allowedMedia[ext] else { throw CloudFailure("The saved media type is unsupported.") }
        let boundary = UUID().uuidString
        let temporary = base.appendingPathComponent(boundary + ".upload")
        defer { try? FileManager.default.removeItem(at: temporary) }
        let safeName = name.replacingOccurrences(of: "[^a-zA-Z0-9._ -]", with: "_", options: .regularExpression)
        try await io {
            FileManager.default.createFile(atPath: temporary.path, contents: nil)
            let output = try FileHandle(forWritingTo: temporary)
            let input = try FileHandle(forReadingFrom: source)
            defer { try? input.close(); try? output.close() }
            try output.write(contentsOf: Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(safeName)\"\r\nContent-Type: \(type)\r\n\r\n".utf8))
            while let data = try input.read(upToCount: 512 * 1024), !data.isEmpty { try output.write(contentsOf: data) }
            try output.write(contentsOf: Data("\r\n--\(boundary)--\r\n".utf8))
        }
        var req = request(origin, ext == "ltkshow" ? "/api/studio-desktop/show-uploads" : "/api/lightek/pwa/uploads",
                          method: "POST", csrf: csrf)
        req.setValue("multipart/form-data; boundary=" + boundary, forHTTPHeaderField: "Content-Type")
        return try await withCheckedThrowingContinuation { continuation in
            session.uploadTask(with: req, fromFile: temporary) { data, result, error in
                continuation.resume(with: self.response(data, result, error))
            }.resume()
        }
    }

    private func cookieRecords(_ cookies: [HTTPCookie], _ origin: CloudOrigin) -> [[String: String]] {
        let host = origin.url.host ?? ""
        return cookies.compactMap { cookie in
            guard host == cookie.domain || host == cookie.domain.trimmingCharacters(in: CharacterSet(charactersIn: ".")),
                  cookie.expiresDate.map({ $0 > Date() }) ?? true else { return nil }
            var properties = [HTTPCookiePropertyKey.name.rawValue: cookie.name, HTTPCookiePropertyKey.value.rawValue: cookie.value,
                              HTTPCookiePropertyKey.domain.rawValue: cookie.domain, HTTPCookiePropertyKey.path.rawValue: cookie.path]
            if cookie.isSecure { properties[HTTPCookiePropertyKey.secure.rawValue] = "TRUE" }
            if cookie.isHTTPOnly { properties["HttpOnly"] = "TRUE" }
            if let date = cookie.expiresDate { properties[HTTPCookiePropertyKey.expires.rawValue] = ISO8601DateFormatter().string(from: date) }
            return properties
        }
    }

    private func show(_ module: CloudWorkspace, _ origin: CloudOrigin) {
        close()
        guard let content = window?.contentView else { return }
        let panel = NSView(frame: content.bounds)
        panel.autoresizingMask = [.width, .height]
        panel.wantsLayer = true
        panel.layer?.backgroundColor = NSColor.windowBackgroundColor.cgColor
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        let bar = NSStackView(views: [
            NSButton(title: "Back to Studio", target: self, action: #selector(returnToStudio)),
            NSButton(title: "Back", target: self, action: #selector(back)),
            NSButton(title: "Reload", target: self, action: #selector(reload)),
            NSButton(title: "Open in Browser", target: self, action: #selector(openInBrowser))
        ])
        bar.spacing = 12
        [bar, web].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; panel.addSubview($0) }
        NSLayoutConstraint.activate([
            bar.leadingAnchor.constraint(equalTo: panel.leadingAnchor, constant: 12),
            bar.topAnchor.constraint(equalTo: panel.topAnchor, constant: 7),
            web.topAnchor.constraint(equalTo: bar.bottomAnchor, constant: 7),
            web.leadingAnchor.constraint(equalTo: panel.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: panel.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: panel.bottomAnchor)
        ])
        browser = web; workspace = panel; browserOrigin = origin
        content.addSubview(panel)
        let store = config.websiteDataStore.httpCookieStore
        let login = CloudKeychain.read(origin)
        Task {
            for values in login.cookies {
                guard browser === web else { return }
                if let cookie = restoreCookie(values) {
                    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
                        store.setCookie(cookie) { continuation.resume() }
                    }
                }
            }
            guard browser === web else { return }
            store.add(self)
            web.load(URLRequest(url: origin.route(module.path)))
        }
    }

    func close() {
        if let web = browser {
            persistCookies(web.configuration.websiteDataStore.httpCookieStore)
            web.stopLoading()
            web.configuration.websiteDataStore.httpCookieStore.remove(self)
            web.loadHTMLString("", baseURL: nil)
        }
        workspace?.removeFromSuperview()
        workspace = nil; browser = nil; browserOrigin = nil
    }

    @objc private func returnToStudio() { close() }
    @objc private func back() { browser?.goBack() }
    @objc private func reload() { browser?.reload() }
    @objc private func openInBrowser() {
        if let url = browser?.url, browserOrigin?.matches(url) == true { NSWorkspace.shared.open(url) }
    }

    func cookiesDidChange(in cookieStore: WKHTTPCookieStore) { persistCookies(cookieStore) }

    private func persistCookies(_ store: WKHTTPCookieStore) {
        guard let origin = browserOrigin else { return }
        store.getAllCookies { cookies in
            let records = self.cookieRecords(cookies, origin)
            var login = CloudKeychain.read(origin)
            let old = login.cookies.first(where: { $0["Name"] == "session_id" })?["Value"]
            let current = records.first(where: { $0["Name"] == "session_id" })?["Value"]
            if old != current { login.account = nil }
            login.cookies = records
            try? CloudKeychain.write(login, origin)
        }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard browser === webView, let window = window else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = !parameters.allowsDirectories
        panel.beginSheetModal(for: window) { response in completionHandler(response == .OK ? panel.urls : nil) }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard browser === webView, let window = window else { completionHandler(false); return }
        let prompt = NSAlert()
        prompt.messageText = browserOrigin?.url.host ?? "Lightek Cloud"
        prompt.informativeText = String(message.prefix(800))
        prompt.addButton(withTitle: "Continue")
        prompt.addButton(withTitle: "Cancel")
        prompt.beginSheetModal(for: window) { response in completionHandler(response == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, browserOrigin?.matches(url) == true else { decisionHandler(.cancel); return }
        if action.targetFrame == nil {
            webView.load(action.request)
            decisionHandler(.cancel)
        } else { decisionHandler(.allow) }
    }
}
