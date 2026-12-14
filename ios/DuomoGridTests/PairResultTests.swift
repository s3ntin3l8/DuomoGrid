import XCTest
@testable import DuomoShared

final class PairResultTests: XCTestCase {
    func testParsesValidToken() {
        XCTAssertEqual(PairResult(from: ["ok": true, "ingestToken": "t"]), .token("t"))
    }

    func testEmptyTokenFails() {
        XCTAssertEqual(PairResult(from: ["ok": true, "ingestToken": ""]), .failed(status: nil))
    }

    func testMissingTokenFails() {
        XCTAssertEqual(PairResult(from: ["ok": true]), .failed(status: nil))
    }

    func testFailureCarriesStatus() {
        XCTAssertEqual(PairResult(from: ["ok": false, "status": 401]), .failed(status: 401))
        XCTAssertEqual(PairResult(from: ["ok": false]), .failed(status: nil))
    }

    func testNilOrWrongTypeFails() {
        XCTAssertEqual(PairResult(from: nil), .failed(status: nil))
        XCTAssertEqual(PairResult(from: "not-a-dict"), .failed(status: nil))
        XCTAssertEqual(PairResult(from: ["ok": "true", "ingestToken": "t"]), .failed(status: nil))
        XCTAssertEqual(PairResult(from: ["ok": false, "status": true]), .failed(status: nil))
    }

    func testScriptCallsSessionAndPairWithProxyHeaderGuard() {
        let script = DeskPair.script
        XCTAssertTrue(script.contains("window.location.origin !== server"))
        XCTAssertTrue(script.contains("/auth/session"))
        XCTAssertTrue(script.contains("/auth/pair"))
        XCTAssertTrue(script.contains(DeskToken.key))
        XCTAssertTrue(script.contains(#"method: "POST""#))
        XCTAssertTrue(script.contains(#"session.mode === "proxy" || !token ? {} : { authorization:"#))
    }
}
