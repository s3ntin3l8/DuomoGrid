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
}
