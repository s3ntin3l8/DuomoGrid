import JavaScriptCore
import XCTest
@testable import DuomoShared

final class DeskAppTests: XCTestCase {
    private let server = "https://duomo.example.org"

    private func message(
        _ body: Any, origin: String? = "https://duomo.example.org", isMainFrame: Bool = true
    ) -> DeskMessage? {
        DeskApp.message(server: server, origin: origin, isMainFrame: isMainFrame, body: body)
    }

    func testReadsTheThreeMessages() {
        XCTAssertEqual(message(#"{"type":"ready"}"#), .ready)
        XCTAssertEqual(message(#"{"type":"gate"}"#), .gate)
        XCTAssertEqual(message(#"{"type":"changeConnection"}"#), .changeConnection)
    }

    func testIgnoresOtherContent() {
        let others: [Any] = [
            #"{"type":"other"}"#, #"{"type":1}"#, "{}", #""ready""#, #"["ready"]"#, "ready", "", 1, ["type": "ready"],
        ]
        for body in others { XCTAssertNil(message(body), "\(body)") }
    }

    func testOnlyHearsTheMainFrameOfThePairedOrigin() {
        let ready = #"{"type":"ready"}"#
        XCTAssertNil(message(ready, origin: "https://auth.example.org"))
        XCTAssertNil(message(ready, origin: "http://duomo.example.org"))
        XCTAssertNil(message(ready, origin: nil))
        XCTAssertNil(message(ready, isMainFrame: false))
    }

    func testTheAnswerEncodesItsValues() throws {
        let odd = #"https://duomo.example.org/"});alert("x"#
        let script = DeskApp.script(server: server, version: #"1.0"'\"#, waiting: 2)
        let detail = try detail(of: script)
        XCTAssertEqual(detail["platform"] as? String, "ios")
        XCTAssertEqual(detail["version"] as? String, #"1.0"'\"#)
        XCTAssertEqual(detail["server"] as? String, server)
        XCTAssertEqual(detail["waiting"] as? Int, 2)
        XCTAssertEqual(try self.detail(of: DeskApp.script(server: odd, version: "1", waiting: 0))["server"] as? String, odd)
    }

    /// The script is run, so a value that broke out of its literal would show.
    func testTheAnswerReachesOnlyThePairedOrigin() throws {
        let quoted = #"https://duomo.example.org/a"b'c"#
        for (origin, expected) in [(server, 1), ("https://auth.example.org", 0)] {
            let context = try XCTUnwrap(JSContext())
            context.evaluateScript("""
            var events = [];
            var window = { location: { origin: "\(origin)" }, dispatchEvent: function (e) { events.push(e); } };
            function CustomEvent(type, init) { this.type = type; this.detail = init.detail; }
            """)
            context.evaluateScript(DeskApp.script(server: quoted, version: "1", waiting: 0))
            XCTAssertNil(context.exception)
            XCTAssertEqual(context.evaluateScript("events.length").toInt32(), Int32(expected))
            if expected == 1 {
                XCTAssertEqual(context.evaluateScript("events[0].type").toString(), "duomo:app")
                XCTAssertEqual(context.evaluateScript("events[0].detail.server").toString(), quoted)
            }
        }
    }

    private func detail(of script: String) throws -> [String: Any] {
        let start = try XCTUnwrap(script.range(of: "{detail:"))
        let end = try XCTUnwrap(script.range(of: "}));})();", options: .backwards))
        let json = String(script[start.upperBound..<end.lowerBound])
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any])
    }
}
