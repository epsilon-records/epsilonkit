// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "EpsilonKitComputerUseMacOS",
    platforms: [
        // Keep equal to MACOS_DEPLOYMENT_TARGET, the helper's LSMinimumSystemVersion (#20418).
        .macOS("13.4")
    ],
    products: [
        .library(
            name: "EpsilonKitComputerUseMacOSCore",
            targets: ["EpsilonKitComputerUseMacOSCore"]
        ),
        .executable(
            name: "epsilonkit-computer-use-macos",
            targets: ["EpsilonKitComputerUseMacOS"]
        )
    ],
    targets: [
        .target(
            name: "EpsilonKitComputerUseMacOSCore",
            path: "Sources/EpsilonKitComputerUseMacOSCore"
        ),
        .executableTarget(
            name: "EpsilonKitComputerUseMacOS",
            dependencies: ["EpsilonKitComputerUseMacOSCore"],
            path: "Sources/EpsilonKitComputerUseMacOS"
        ),
        .testTarget(
            name: "EpsilonKitComputerUseMacOSTests",
            dependencies: ["EpsilonKitComputerUseMacOSCore"],
            path: "Tests/EpsilonKitComputerUseMacOSTests"
        )
    ]
)
