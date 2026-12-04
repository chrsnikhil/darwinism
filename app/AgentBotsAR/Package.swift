// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "AgentBotsAR",
    platforms: [
        .iOS(.v18),
        .macOS(.v15),
    ],
    products: [
        // An xtool project should contain exactly one library product,
        // representing the main app.
        .library(
            name: "AgentBotsAR",
            targets: ["AgentBotsAR"]
        ),
    ],
    targets: [
        .target(
            name: "AgentBotsAR",
            resources: [.copy("Bots"), .copy("Media"), .copy("Fonts")]
        ),
    ],
    swiftLanguageModes: [.v5]
)
