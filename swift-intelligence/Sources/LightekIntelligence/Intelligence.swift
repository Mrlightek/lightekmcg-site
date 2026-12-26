import Foundation
import CryptoKit

public enum IntelligenceError: Error, Equatable {
    case unknownSelector, unavailable, invalidArguments, invalidProject, invalidResponse
    case unauthorized, invalidOrigin, oversized, storageIntegrity, duplicateRun
}

public enum IntelligenceValue: Codable, Equatable {
    case null, bool(Bool), number(Decimal), string(String)
    case array([IntelligenceValue]), object([String: IntelligenceValue])

    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let v = try? c.decode(Bool.self) { self = .bool(v) }
        else if let v = try? c.decode(Decimal.self) { self = .number(v) }
        else if let v = try? c.decode(String.self) { self = .string(v) }
        else if let v = try? c.decode([IntelligenceValue].self) { self = .array(v) }
        else { self = .object(try c.decode([String: IntelligenceValue].self)) }
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let v): try c.encode(v)
        case .number(let v): try c.encode(v)
        case .string(let v): try c.encode(v)
        case .array(let v): try c.encode(v)
        case .object(let v): try c.encode(v)
        }
    }
}

public typealias IntelligenceArguments = [String: IntelligenceValue]

public struct IntelligenceCapability: Codable, Equatable {
    public let selector: String
    public let description: String
    public let parameters: [String]
    public let requires: [String]
    public let scope: String
    public let implementation: String
    public let providerCapability: String?
}

enum Canonical {
    static func data<T: Encodable>(_ value: T) throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return try encoder.encode(value)
    }
    static func hash(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }
}

public struct IntelligenceProject: Codable, Equatable {
    public let id: UUID
    public let documentDigest: String
    public let sourceRevision: String?
    // The editor supplies the actual saved document bytes; do not hash a preview.
    public init(id: UUID, savedDocument: Data, sourceRevision: String? = nil) {
        self.id = id
        self.documentDigest = Canonical.hash(savedDocument)
        self.sourceRevision = sourceRevision
    }
}

public struct IntelligenceRun: Codable, Equatable {
    public let id: UUID
    public let project: IntelligenceProject
    public let selector: String
    public let definitionDigest: String
    public let inputDigest: String
    public let resultDigest: String
    public let result: IntelligenceValue
    public let implementation: String
    public let created: Date
}

public final class IntelligenceCatalog {
    public let capabilities: [IntelligenceCapability]
    private let bySelector: [String: IntelligenceCapability]

    public init() throws {
        guard let url = Bundle.module.url(forResource: "CapabilityCatalog", withExtension: "json")
            else { throw IntelligenceError.storageIntegrity }
        let loaded = try JSONDecoder().decode([IntelligenceCapability].self, from: Data(contentsOf: url))
        var index: [String: IntelligenceCapability] = [:]
        for capability in loaded {
            guard index[capability.selector] == nil else { throw IntelligenceError.storageIntegrity }
            index[capability.selector] = capability
        }
        for cap in loaded {
            guard cap.requires.allSatisfy({ index[$0] != nil }) else { throw IntelligenceError.storageIntegrity }
        }
        capabilities = loaded
        bySelector = index
    }

    public func capability(_ selector: String) throws -> IntelligenceCapability {
        guard let cap = bySelector[selector] else { throw IntelligenceError.unknownSelector }
        return cap
    }

    // Dependencies are part of the version identity, not merely UI metadata.
    public func definitionDigest(_ selector: String) throws -> String {
        func visit(_ key: String, active: Set<String>) throws -> String {
            guard !active.contains(key) else { throw IntelligenceError.storageIntegrity }
            let cap = try capability(key)
            var next = active
            next.insert(key)
            var deps: [String: String] = [:]
            for dependency in cap.requires { deps[dependency] = try visit(dependency, active: next) }
            struct Version: Encodable {
                let contract: IntelligenceCapability
                let dependencies: [String: String]
                let nativeContractVersion: Int
            }
            return Canonical.hash(try Canonical.data(Version(contract: cap, dependencies: deps, nativeContractVersion: 1)))
        }
        return try visit(selector, active: [])
    }
}

enum NativeIntelligence {
    private static let maxInput = Decimal(1_000_000_000_000 as Int64)
    private static func value(_ args: IntelligenceArguments, _ key: String, integer: Bool = false) throws -> Decimal {
        guard case .number(let d)? = args[key], !d.isNaN, d >= 0, d <= maxInput else { throw IntelligenceError.invalidArguments }
        if integer {
            var source = d, rounded = Decimal()
            NSDecimalRound(&rounded, &source, 0, .down)
            guard d == rounded else { throw IntelligenceError.invalidArguments }
        }
        return d
    }
    private static func median(_ args: IntelligenceArguments, _ key: String) throws -> Decimal {
        guard case .array(let items)? = args[key], (1...1024).contains(items.count) else { throw IntelligenceError.invalidArguments }
        let sorted = try items.map { item -> Decimal in
            guard case .number(let d) = item, !d.isNaN, d >= Decimal(string: "0.000000001")!, d <= maxInput else { throw IntelligenceError.invalidArguments }
            return d
        }.sorted()
        let m = sorted.count / 2
        return sorted.count % 2 == 1 ? sorted[m] : (sorted[m-1] + sorted[m]) / 2
    }
    private static func ad(_ args: IntelligenceArguments) throws -> Decimal {
        let impressions = try value(args, "impressions", integer: true)
        let cpm = try value(args, "cpmCents", integer: true)
        var amount = (impressions * cpm + 500) / 1000
        var cents = Decimal()
        NSDecimalRound(&cents, &amount, 0, .down)
        return cents
    }
    static func execute(_ selector: String, _ args: IntelligenceArguments) throws -> IntelligenceValue {
        switch selector {
        case "lti.gcd":
            var a = NSDecimalNumber(decimal: try value(args, "a", integer: true)).int64Value
            var b = NSDecimalNumber(decimal: try value(args, "b", integer: true)).int64Value
            while b != 0 { (a, b) = (b, a % b) }
            return .object(["divisor": .number(Decimal(a))])
        case "lsi.energy":
            let watts = try value(args, "watts"), seconds = try value(args, "seconds")
            return .object(["wattHours": .number(watts * seconds / 3600)])
        case "lmi.adEstimate":
            return .object(["grossCents": .number(try ad(args))])
        case "lfi.cashFlow":
            let opening = try value(args, "opening", integer: true)
            let receipts = try value(args, "receipts", integer: true)
            let expenses = try value(args, "expenses", integer: true)
            return .object(["closing": .number(opening + receipts - expenses)])
        case "lrsi.compare":
            let a = try median(args, "baseline"), b = try median(args, "candidate")
            return .object(["baselineMs": .number(a), "candidateMs": .number(b), "speedup": .number(a / b)])
        case "nevaeh.scenario":
            let receipts = try ad(args)
            // Same dependency validation as the original lfi.cashFlow handler.
            guard let opening = args["opening"], let expenses = args["expenses"] else { throw IntelligenceError.invalidArguments }
            let cashArgs: IntelligenceArguments = ["opening": opening, "receipts": .number(receipts), "expenses": expenses]
            guard case .object(let result) = try execute("lfi.cashFlow", cashArgs) else { throw IntelligenceError.invalidResponse }
            var both = result
            both["adCents"] = .number(receipts)
            return .object(both)
        default: throw IntelligenceError.unavailable
        }
    }
}

// Both entry points execute exactly the same versioned capability contract.
public final class LightekIntelligence {
    public let catalog: IntelligenceCatalog
    public let store: IntelligenceStore

    public init(storageDirectory: URL) throws {
        catalog = try IntelligenceCatalog()
        store = try IntelligenceStore(directory: storageDirectory)
    }
    public func executeNative(_ selector: String, project: IntelligenceProject, arguments: IntelligenceArguments) throws -> IntelligenceRun {
        let cap = try validated(selector, arguments)
        guard cap.implementation == "native" && cap.scope == "localAnalysis" else { throw IntelligenceError.unavailable }
        let result = try NativeIntelligence.execute(selector, arguments)
        return try record(cap, project, arguments, result)
    }
    public func kaiso(_ selector: String, project: IntelligenceProject, arguments: IntelligenceArguments) throws -> IntelligenceRun {
        try executeNative(selector, project: project, arguments: arguments)
    }
    public func nevaeh(_ selector: String, project: IntelligenceProject, arguments: IntelligenceArguments) throws -> IntelligenceRun {
        try executeNative(selector, project: project, arguments: arguments)
    }
    func validated(_ selector: String, _ args: IntelligenceArguments) throws -> IntelligenceCapability {
        let cap = try catalog.capability(selector)
        guard Set(args.keys) == Set(cap.parameters) else { throw IntelligenceError.invalidArguments }
        return cap
    }
    func record(_ cap: IntelligenceCapability, _ project: IntelligenceProject, _ args: IntelligenceArguments, _ result: IntelligenceValue) throws -> IntelligenceRun {
        let data = try Canonical.data(result)
        let run = IntelligenceRun(id: UUID(), project: project, selector: cap.selector,
            definitionDigest: try catalog.definitionDigest(cap.selector),
            inputDigest: Canonical.hash(try Canonical.data(args)), resultDigest: Canonical.hash(data),
            result: result, implementation: cap.implementation, created: Date())
        try store.append(run)
        return run
    }
}
