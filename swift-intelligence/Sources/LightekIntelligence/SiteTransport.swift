import Foundation

/// Owned site credentials supplied by the authenticated host app. Never persisted
/// in the intelligence database; the host must keep them in its existing Keychain.
public struct IntelligenceSiteSession {
    fileprivate let origin: URL
    fileprivate let cookie: String
    fileprivate let csrf: String

    public init(origin: URL, cookie: String, csrf: String) throws {
        guard let parts = URLComponents(url: origin, resolvingAgainstBaseURL: false),
              parts.scheme == "https", parts.host != nil, parts.user == nil, parts.password == nil,
              parts.path.isEmpty, parts.query == nil, parts.fragment == nil
            else { throw IntelligenceError.invalidOrigin }
        func safeHeader(_ value: String) -> Bool {
            (1...8192).contains(value.utf8.count) && value.utf8.allSatisfy { (32...126).contains($0) }
        }
        guard safeHeader(cookie), safeHeader(csrf) else { throw IntelligenceError.unauthorized }
        self.origin = origin
        self.cookie = cookie
        self.csrf = csrf
    }
}

// A fresh isolated session for each authorized call. Refuse redirects and cap
// bytes before collecting them; never forward credentials to another origin.
private final class SiteRequest: NSObject, URLSessionDataDelegate {
    private var data = Data()
    private var error: Error?
    private let maxBytes = 2_000_000
    private let callback: (Result<Data, Error>) -> Void

    init(callback: @escaping (Result<Data, Error>) -> Void) { self.callback = callback }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        error = IntelligenceError.invalidResponse
        completionHandler(nil)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            error = IntelligenceError.unauthorized
            completionHandler(.cancel)
            return
        }
        guard response.expectedContentLength <= Int64(maxBytes) else {
            error = IntelligenceError.oversized
            completionHandler(.cancel)
            return
        }
        completionHandler(.allow)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive bytes: Data) {
        guard bytes.count <= maxBytes - data.count else {
            error = IntelligenceError.oversized
            dataTask.cancel()
            return
        }
        data.append(bytes)
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError failure: Error?) {
        if let e = error ?? failure { callback(.failure(e)) }
        else { callback(.success(data)) }
        session.finishTasksAndInvalidate()
    }
}

extension LightekIntelligence {
    /// Calls only an existing allowlisted site capability. The original site's
    /// session, CSRF, role, money and authorization gates remain authoritative.
    /// Completion runs on a background URLSession delegate queue.
    public func executeSite(_ selector: String, project: IntelligenceProject,
                            arguments: IntelligenceArguments, session: IntelligenceSiteSession,
                            completion: @escaping (Result<IntelligenceRun, Error>) -> Void) {
        do {
            let cap = try validated(selector, arguments)
            guard cap.scope == "authenticatedSite", cap.implementation == "authenticatedSite",
                  let name = cap.providerCapability else { throw IntelligenceError.unavailable }
            if selector == "li.solve", arguments["client_key"] == .string("YOUR_CLIENT_UUID") {
                throw IntelligenceError.invalidArguments
            }
            let payload: IntelligenceValue = .object(["capability": .string(name), "payload": .object(arguments)])
            let bytes = try Canonical.data(payload)
            guard bytes.count <= 16_384 else { throw IntelligenceError.oversized }
            var request = URLRequest(url: session.origin.appendingPathComponent("api/nevaeh/execute"), timeoutInterval: 30)
            request.httpMethod = "POST"
            request.httpBody = bytes
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            request.setValue(session.origin.absoluteString, forHTTPHeaderField: "Origin")
            request.setValue(session.cookie, forHTTPHeaderField: "Cookie")
            request.setValue(session.csrf, forHTTPHeaderField: "X-CSRF-Token")
            let delegate = SiteRequest { outcome in
                completion(Result {
                    let raw = try outcome.get()
                    guard case .object(let response) = try JSONDecoder().decode(IntelligenceValue.self, from: raw),
                          response["capability"] == .string(name), response["status"] == .string("completed"),
                          let value = response["result"] else { throw IntelligenceError.invalidResponse }
                    switch value {
                    case .object, .array: return try self.record(cap, project, arguments, value)
                    default: throw IntelligenceError.invalidResponse
                    }
                })
            }
            let config = URLSessionConfiguration.ephemeral
            config.httpCookieStorage = nil
            config.httpShouldSetCookies = false
            config.urlCredentialStorage = nil
            config.urlCache = nil
            config.timeoutIntervalForRequest = 30
            config.timeoutIntervalForResource = 60
            let transport = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
            transport.dataTask(with: request).resume()
        } catch { completion(.failure(error)) }
    }
}
