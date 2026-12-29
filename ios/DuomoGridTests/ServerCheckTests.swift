import XCTest
@testable import DuomoShared

final class ServerCheckTests: XCTestCase {
    private let origin = testPairing.server
    private var check: ServerCheck {
        ServerCheck(session: StubServer.session(), within: .milliseconds(100), pause: .milliseconds(10))
    }

    override func setUp() {
        StubServer.reset()
    }

    private func address(_ status: Int, _ body: String = "") async -> AddressCheck {
        StubServer.handler = { _, _ in (status, body) }
        return await check.address(origin)
    }

    private func token(_ status: Int) async -> TokenCheck {
        StubServer.handler = { _, _ in (status, "{}") }
        return await check.token(origin, "test-token")
    }

    func testEveryAnswerAboutAnAddress() async {
        var answer = await address(200, #"{"mode":"token"}"#)
        XCTAssertEqual(answer, .tokenNeeded)
        answer = await address(200, #"{"mode":"proxy"}"#)
        XCTAssertEqual(answer, .signInPage)
        for status in [401, 403, 302] {
            answer = await address(status)
            XCTAssertEqual(answer, .signInPage, "\(status)")
        }
        for (status, body) in [(200, "<html></html>"), (200, #"{"mode":"other"}"#), (200, "[]"), (404, ""), (500, "")] {
            answer = await address(status, body)
            XCTAssertEqual(answer, .notDuomoGrid, "\(status) \(body)")
        }
    }

    func testNoAnswerAfterRetrying() async {
        StubServer.handler = { _, _ in throw URLError(.cannotConnectToHost) }
        let answer = await check.address(origin)
        XCTAssertEqual(answer, .noAnswer)
        XCTAssertGreaterThan(StubServer.requests.count, 1)
    }

    func testTheAddressIsAskedWithoutAToken() async {
        _ = await address(200, #"{"mode":"token"}"#)
        XCTAssertEqual(StubServer.requests.map(\.request.url?.absoluteString), [origin + "/auth/session"])
        XCTAssertNil(StubServer.requests.first?.request.value(forHTTPHeaderField: "Authorization"))
    }

    func testEveryAnswerAboutAToken() async {
        let expected: [(Int, TokenCheck)] = [
            (200, .accepted), (401, .refused), (503, .notConfigured), (302, .signInPage), (403, .signInPage),
            (404, .notDuomoGrid), (500, .notDuomoGrid),
        ]
        for (status, outcome) in expected {
            let answer = await token(status)
            XCTAssertEqual(answer, outcome, "\(status)")
        }
        StubServer.handler = nil
        let answer = await check.token(origin, "test-token")
        XCTAssertEqual(answer, .noAnswer)
    }

    func testTheTokenIsPostedToTheTypedOrigin() async throws {
        _ = await token(200)
        let sent = try XCTUnwrap(StubServer.requests.first)
        XCTAssertEqual(StubServer.requests.count, 1)
        XCTAssertEqual(sent.request.url?.absoluteString, origin + "/auth/pair")
        XCTAssertEqual(sent.request.httpMethod, "POST")
        XCTAssertEqual(sent.request.value(forHTTPHeaderField: "Authorization"), "Bearer test-token")
        XCTAssertEqual(sent.request.value(forHTTPHeaderField: "Content-Type"), "application/json")
    }

    func testARedirectIsNotFollowed() async {
        StubServer.location = "https://elsewhere.example.test/auth/pair"
        let paired = await token(307)
        XCTAssertEqual(paired, .signInPage)
        let asked = await address(302)
        XCTAssertEqual(asked, .signInPage)
        XCTAssertEqual(StubServer.requests.map(\.request.url?.host), Array(repeating: "duomo.example.test", count: 2))
    }

    /// The redirect test above proves nothing unless the stub's redirect is one a session would follow.
    func testTheStubRedirectIsFollowedByDefault() async throws {
        StubServer.location = "https://elsewhere.example.test/"
        StubServer.handler = { request, _ in (request.url?.host == "duomo.example.test" ? 302 : 200, "") }
        _ = try await StubServer.session().data(from: URL(string: origin)!)
        XCTAssertEqual(StubServer.requests.map(\.request.url?.host), ["duomo.example.test", "elsewhere.example.test"])
    }

    func testATokenThatCannotBeSentIsRefusedWithoutARequest() async {
        for typed in ["", "a\nb", "tök"] {
            let answer = await check.token(origin, typed)
            XCTAssertEqual(answer, .refused, typed)
        }
        XCTAssertTrue(StubServer.requests.isEmpty)
    }

    func testAnAddressWithoutASchemeIsHttps() {
        XCTAssertEqual(ServerCheck.origin(typed: " Duomo.example.test/ "), "https://duomo.example.test")
        XCTAssertEqual(ServerCheck.origin(typed: "duomo.example.test:8443"), "https://duomo.example.test:8443")
        XCTAssertEqual(ServerCheck.origin(typed: "http://localhost:3000"), "http://localhost:3000")
        XCTAssertNil(ServerCheck.origin(typed: "http://duomo.example.test"))
        XCTAssertNil(ServerCheck.origin(typed: "duomo.example.test/desk"))
        XCTAssertNil(ServerCheck.origin(typed: ""))
    }
}
