// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "DuomoShared",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "DuomoShared", targets: ["DuomoShared"])
    ],
    targets: [
        .target(name: "DuomoShared", resources: [.process("Colors.xcassets")])
    ]
)
