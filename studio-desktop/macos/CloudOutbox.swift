import Foundation

enum CloudWorkspace: String {
    case signIn, signUp, susu, accounting, hosting, membership, social, communities, channels, pages, sections, marketing, commerce, business, messages, email

    var path: String {
        switch self {
        case .signIn: return "/sign_in"
        case .signUp: return "/sign_up"
        case .susu: return "/dashboard/susu"
        case .accounting: return "/dashboard/accounting"
        case .hosting: return "/dashboard/hosting/packages"
        case .membership: return "/lightek/index.html#/membership"
        case .social: return "/lightek/index.html#/home"
        case .communities: return "/lightek/index.html#/communities"
        case .channels: return "/lightek/index.html#/space"
        case .pages: return "/dashboard/pages"
        case .sections: return "/dashboard/website/designs"
        case .marketing: return "/dashboard/marketing/campaigns"
        case .commerce: return "/dashboard/commerce/products"
        case .business: return "/dashboard/business"
        case .messages: return "/lightek/index.html#/messages"
        case .email: return "/dashboard/mail"
        }
    }
}

struct CloudFailure: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

struct CloudOrigin {
    let url: URL

    init(_ input: String) throws {
        guard let parts = URLComponents(string: input.trimmingCharacters(in: .whitespacesAndNewlines)),
              let host = parts.host, !host.isEmpty, let scheme = parts.scheme?.lowercased(),
              parts.user == nil, parts.password == nil, parts.fragment == nil, parts.query == nil,
              ["", "/"].contains(parts.path),
              scheme == "https" || (scheme == "http" && ["localhost", "127.0.0.1", "::1", "[::1]"].contains(host)) else {
            throw CloudFailure("Enter an HTTPS origin or an HTTP localhost development origin.")
        }
        var canonical = parts
        canonical.host = host.lowercased()
        canonical.scheme = scheme
        canonical.path = ""
        if canonical.port == (scheme == "https" ? 443 : 80) { canonical.port = nil }
        guard let url = canonical.url else { throw CloudFailure("The cloud origin is invalid.") }
        self.url = url
    }

    func matches(_ other: URL) -> Bool {
        let defaultPort = url.scheme == "https" ? 443 : 80
        return url.scheme == other.scheme && url.host?.lowercased() == other.host?.lowercased()
            && (url.port ?? defaultPort) == (other.port ?? defaultPort)
    }

    func route(_ path: String) -> URL { URL(string: path, relativeTo: url)!.absoluteURL }
}

struct CloudAccount: Codable, Equatable {
    let user: String
    let site: String
}

struct CloudJob: Codable {
    enum Kind: String, Codable { case post, comment, message, media, page }
    enum Status: String, Codable { case queued, submitting, accepted, complete, failed, uncertain }

    var id = UUID().uuidString.lowercased()
    let origin: String
    let account: CloudAccount
    let kind: Kind
    let title: String
    let body: String
    let target: String
    var name: String? = nil
    var revision: String? = nil
    var status: Status = .queued
    var receipt: String? = nil
    var uploadID: String? = nil
    var note = ""

    var retrySafe: Bool { kind != .message }
}

final class CloudOutbox {
    let folder: URL
    private let manifest: URL
    private(set) var jobs: [CloudJob]

    init(folder: URL) throws {
        self.folder = folder
        manifest = folder.appendingPathComponent("outbox.json")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        if FileManager.default.fileExists(atPath: manifest.path) {
            jobs = try JSONDecoder().decode([CloudJob].self, from: Data(contentsOf: manifest))
        } else { jobs = [] }
        let recovered = jobs.map { item -> CloudJob in
            var job = item
            if job.status == .submitting {
                job.status = job.retrySafe ? .queued : .uncertain
                if !job.retrySafe { job.note = "Check Messages before sending again." }
            }
            return job
        }
        if jobs.contains(where: { $0.status == .submitting }) { try commit(recovered) }
    }

    private func commit(_ next: [CloudJob]) throws {
        try JSONEncoder().encode(next).write(to: manifest, options: .atomic)
        jobs = next
    }

    func media(_ id: String) -> URL { folder.appendingPathComponent(id + ".asset") }

    func add(_ job: CloudJob, file: URL?) throws {
        guard jobs.count < 250 else { throw CloudFailure("Clear completed entries before adding more cloud actions.") }
        if let file = file {
            let values = try file.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
            guard values.isRegularFile == true, let bytes = values.fileSize, bytes > 0, bytes <= 250 * 1024 * 1024 else {
                throw CloudFailure("Choose a regular media file up to 250 MB.")
            }
            let total = jobs.reduce(Int64(0)) { sum, item in
                sum + Int64((try? media(item.id).resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
            }
            guard total + Int64(bytes) <= 1024 * 1024 * 1024 else { throw CloudFailure("The outbox has reached its 1 GB media limit.") }
            try FileManager.default.copyItem(at: file, to: media(job.id))
        }
        do { try commit(jobs + [job]) }
        catch {
            if file != nil { try? FileManager.default.removeItem(at: media(job.id)) }
            throw error
        }
    }

    func save(_ job: CloudJob) throws {
        try commit(jobs.map { $0.id == job.id ? job : $0 })
        if job.status == .complete { try? FileManager.default.removeItem(at: media(job.id)) }
    }

    func remove(_ job: CloudJob) throws {
        try commit(jobs.filter { $0.id != job.id })
        try? FileManager.default.removeItem(at: media(job.id))
    }
}
