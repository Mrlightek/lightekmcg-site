// swift-tools-version:5.5
import PackageDescription

let package = Package(
    name: "LightekIntelligence",
    platforms: [.macOS(.v11), .iOS(.v14)],
    products: [.library(name: "LightekIntelligence", targets: ["LightekIntelligence"])],
    targets: [
        .target(name: "LightekIntelligence",
                path: "swift-intelligence/Sources/LightekIntelligence",
                resources: [.process("Resources")]),
        .testTarget(name: "LightekIntelligenceTests",
                    dependencies: ["LightekIntelligence"],
                    path: "swift-intelligence/Tests/LightekIntelligenceTests")
    ]
)
