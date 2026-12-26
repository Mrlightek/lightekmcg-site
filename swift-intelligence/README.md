# LightekIntelligence Swift package (initial migration)

Shared library for macOS 11 and iOS/iPadOS 14; Swift tools 5.5. No third-party dependencies, external AI, Blender, or new engine libraries. Use the root package manifest at the `intelligence/swift-package` branch, or add the checkout as a local package in Xcode. The existing Studio project and asset SQLite model remains intact.

## Source checkpoint and coverage

The catalog is extracted from the existing Lightek Studio Python selector definitions at source commit `c4dc4fc7bac25898606f5fe1780249c4fc9df097`: `studio-desktop/lom_intelligence.py`, `lom_site_brain.py`, `lom_lpi.py`, and `film/direction.py`. It retains 89 named operations: 6 implemented as Swift-native arithmetic, 24 mapped to the existing authenticated site API, 59 inventoried but deliberately unbound. It is **not** proof of a full native migration; dynamic provider schemas, LCI authorization, LI workflow state, LBI, LPI, LAI, LII, LOM, LMMI, the full Kaiso parser and Nevaeh orchestration still need actual bindings or native ports. No unbound capability returns fabricated success.

Kaiso and Nevaeh are callers of the same native runtime; not new independent engines. The native operations preserve the original argument names, result fields, bounds, and composed scenario dependency. The package records its own version digest, not a claim to reproduce Python's version digest.

## Add to Xcode

Use File > Add Packages... with the Git repository URL and branch `intelligence/swift-package` (or Add Local with a local checkout). Add the `LightekIntelligence` product to the iOS or macOS app target.

```swift
import LightekIntelligence

// Use the existing StudioPersistence.rootDirectory and the saved StudioProject.
let intelligence = try LightekIntelligence(storageDirectory: persistence.rootDirectory)
let revision = IntelligenceProject(id: project.id, savedDocument: project.document ?? Data())
let result = try intelligence.kaiso("lti.gcd", project: revision,
    arguments: ["a": .number(1280), "b": .number(720)])
let existingRuns = try intelligence.store.history(for: revision)
```

The host app must first save the document and provide its actual UUID and bytes. The package creates an additive `LightekIntelligence.sqlite` Core Data store in the existing app support directory. Records correlate to the project UUID plus SHA256 saved document digest and optional legacy revision. It does not modify or replace `LightekStudio.sqlite`, delete saved records, copy media, or make a second project database. The run history is revision-scoped and stores selector, version identity, input digest, result, result digest, timestamp and implementation. No credentials are written into it. The host remains responsible for account scope, local project authorization and retention; filesystem or database writes are not authority grants. No cross-device sync is implemented.

The authenticated site adapter uses the existing HTTPS `/api/nevaeh/execute` contract, exact allowlisted provider capability, bounded request/result, CSRF and supplied session cookie, with no redirects or credential persistence. The host supplies a trusted site origin and current authenticated session (e.g. from its Keychain), not fields from project documents. The server enforces permissions. Live authenticated API tests require an approved session; do not substitute fixtures for that verification.

## Tests and remaining acceptance

`swift test` verifies native arithmetic, input failures, complete version graph, fail-closed unavailable operations, real SQLite reopen and revision/project isolation. CI also compiles the iOS simulator target. Hosted newer macOS is not physical Intel Big Sur evidence. Actual testing of Xcode 13.2.1 and the two Studio apps must still occur. No source changes were made to the new Studio app repositories as a side effect of this package branch.
