import XCTest
@testable import DuomoShared

final class OriginsTests: XCTestCase {
    func testPairable() {
        XCTAssertEqual(Origins.pairable(" https://Duomo.Example.org/ "), "https://duomo.example.org")
        XCTAssertEqual(Origins.pairable("https://duomo.example.org:443"), "https://duomo.example.org")
        XCTAssertEqual(Origins.pairable("https://duomo.example.org:8443"), "https://duomo.example.org:8443")
        XCTAssertEqual(Origins.pairable("http://localhost:3000"), "http://localhost:3000")
        for refused in [
            "http://duomo.example.org", "duomo.example.org", "https://duomo.example.org/desk",
            "https://user:pass@duomo.example.org", "https://duomo.example.org?token=x", "ftp://localhost", "", // pragma: allowlist secret
        ] {
            XCTAssertNil(Origins.pairable(refused), refused)
        }
    }

    /// The PDF handler compares a frame's `WKSecurityOrigin` parts with the paired origin through this.
    func testOriginOfSecurityOriginParts() {
        let cases: [(String, String, Int, String)] = [
            ("https", "duomo.example.org", 0, "https://duomo.example.org"),
            ("https", "Duomo.Example.org", 443, "https://duomo.example.org"),
            ("http", "localhost", 0, "http://localhost"),
            ("http", "localhost", 80, "http://localhost"),
            ("https", "duomo.example.org", 80, "https://duomo.example.org:80"),
            ("https", "duomo.example.org", 8443, "https://duomo.example.org:8443"),
            ("https", "::1", 0, "https://[::1]"),
            ("https", "[::1]", 443, "https://[::1]"),
            ("https", "::1", 8443, "https://[::1]:8443"),
        ]
        for (scheme, host, port, expected) in cases {
            XCTAssertEqual(Origins.origin(scheme: scheme, host: host, port: port), expected, "\(scheme) \(host) \(port)")
        }
        XCTAssertNil(Origins.origin(scheme: "file", host: "", port: 0))
    }
}
