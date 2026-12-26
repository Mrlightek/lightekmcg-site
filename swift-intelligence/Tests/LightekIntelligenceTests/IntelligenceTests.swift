import Foundation
import XCTest
@testable import LightekIntelligence

final class IntelligenceTests: XCTestCase {
    private func number(_ value: Int) -> IntelligenceValue { .number(Decimal(value)) }
    private func withStore(_ work: (URL) throws -> Void) throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        defer { try? FileManager.default.removeItem(at: root) }
        try work(root)
    }
    func testNativeParityAndPersistence() throws {
        try withStore { root in
            let project = IntelligenceProject(id: UUID(), savedDocument: Data("saved cut".utf8))
            var id: UUID?
            try autoreleasepool {
                let engine = try LightekIntelligence(storageDirectory: root)
                let run = try engine.kaiso("lti.gcd", project: project, arguments: ["a": number(1280), "b": number(720)])
                id = run.id
                XCTAssertEqual(run.result, .object(["divisor": number(80)]))
                func execute(_ selector: String, _ values: IntelligenceArguments) throws -> IntelligenceValue {
                    try engine.nevaeh(selector, project: project, arguments: values).result
                }
                XCTAssertEqual(try execute("lsi.energy", ["watts": number(45), "seconds": number(3600)]), .object(["wattHours": number(45)]))
                XCTAssertEqual(try execute("lmi.adEstimate", ["impressions": number(10000), "cpmCents": number(400)]), .object(["grossCents": number(4000)]))
                XCTAssertEqual(try execute("lfi.cashFlow", ["opening": number(50000), "receipts": number(4000), "expenses": number(6000)]), .object(["closing": number(48000)]))
                XCTAssertEqual(try execute("lrsi.compare", ["baseline": .array([number(4),number(6),number(8)]), "candidate": .array([number(2),number(3),number(4)])]), .object(["baselineMs": number(6), "candidateMs": number(3), "speedup": number(2)]))
                XCTAssertEqual(try execute("nevaeh.scenario", ["opening": number(50000), "impressions": number(10000), "cpmCents": number(400), "expenses": number(6000)]), .object(["adCents": number(4000), "closing": number(48000)]))
            }
            XCTAssertTrue(FileManager.default.fileExists(atPath: root.appendingPathComponent("LightekIntelligence.sqlite").path))
            let reopened = try LightekIntelligence(storageDirectory: root)
            let runs = try reopened.store.history(for: project)
            XCTAssertEqual(runs.count, 6)
            XCTAssertTrue(runs.contains { $0.id == id })
            XCTAssertTrue(try reopened.store.history(for: IntelligenceProject(id: project.id, savedDocument: Data("changed cut".utf8))).isEmpty)
            XCTAssertTrue(try reopened.store.history(for: IntelligenceProject(id: UUID(), savedDocument: Data("saved cut".utf8))).isEmpty)
        }
    }

    func testInvalidAndUnboundNeverReportSuccess() throws {
        try withStore { root in
            let engine = try LightekIntelligence(storageDirectory: root)
            let project = IntelligenceProject(id: UUID(), savedDocument: Data())
            let cases: [(String, IntelligenceArguments, IntelligenceError)] = [
                ("lti.gcd", ["a": number(-1), "b": number(2)], .invalidArguments),
                ("lti.gcd", ["a": .bool(true), "b": number(2)], .invalidArguments),
                ("lti.gcd", ["a": .number(Decimal(string: "1.5")!), "b": number(2)], .invalidArguments),
                ("lti.gcd", ["a": number(1)], .invalidArguments),
                ("lti.gcd", ["a": number(1), "b": number(2), "extra": number(3)], .invalidArguments),
                ("film.denoise", ["target": .string("auto")], .unavailable),
                ("lci.runApproved", ["requestId": .string("test")], .unavailable),
                ("bogus.selector", [:], .unknownSelector),
                ("lfi.reserves", ["cash_balance": .string("500"), "monthly_income": .string("1000"), "monthly_essential_expenses": .string("250")], .unavailable)
            ]
            for (selector, args, expected) in cases {
                XCTAssertThrowsError(try engine.executeNative(selector, project: project, arguments: args)) {
                    XCTAssertEqual($0 as? IntelligenceError, expected)
                }
            }
            XCTAssertTrue(try engine.store.history(for: project).isEmpty)
        }
    }

    func testCatalogAndSiteGate() throws {
        let catalog = try IntelligenceCatalog()
        XCTAssertEqual(catalog.capabilities.count, 89)
        XCTAssertEqual(catalog.capabilities.filter { $0.implementation == "native" }.count, 6)
        XCTAssertEqual(catalog.capabilities.filter { $0.implementation == "authenticatedSite" }.count, 24)
        XCTAssertEqual(catalog.capabilities.filter { $0.implementation == "unbound" }.count, 59)
        for cap in catalog.capabilities { XCTAssertEqual(try catalog.definitionDigest(cap.selector).count, 64) }
        XCTAssertEqual(try catalog.capability("lfi.reserves").providerCapability, "money.brain.lfi.reserves")
        XCTAssertThrowsError(try IntelligenceSiteSession(origin: URL(string: "http://example.test")!, cookie: "a", csrf: "b"))
        XCTAssertThrowsError(try IntelligenceSiteSession(origin: URL(string: "https://example.test/path")!, cookie: "a", csrf: "b"))
        XCTAssertThrowsError(try IntelligenceSiteSession(origin: URL(string: "https://example.test")!, cookie: "a\nBad", csrf: "b"))
    }
}
