import XCTest
@testable import DuomoShared

/// Connecting with a scanned code, against a stubbed server.
@MainActor
final class ScanTests: XCTestCase {
    private let code = String(repeating: "c", count: 43)
    private let claimed = #"{"ingestToken":"test-token"}"#
    private var stored: [Pairing] = []
    private var finished: [Pairing?] = []

    override func setUp() async throws {
        StubServer.reset()
        stored = []
        finished = []
    }

    private func setup(paired: Pairing? = nil) -> Setup {
        Setup(
            paired: paired,
            check: ServerCheck(session: StubServer.session(), within: .milliseconds(100), pause: .milliseconds(10)),
            store: { [unowned self] in stored.append($0) },
            clearWebData: {},
            settle: {},
            done: { [unowned self] in finished.append($0) }
        )
    }

    private func link(_ server: String = testPairing.server, code: String? = nil) -> String {
        let encoded = server.addingPercentEncoding(withAllowedCharacters: .alphanumerics)!
        return "duomogrid://pair?server=\(encoded)" + (code.map { "&code=\($0)" } ?? "")
    }

    private func submit(_ setup: Setup) async {
        setup.submitAddress()
        await setup.pending?.value
    }

    private var sent: [String] { StubServer.requests.compactMap(\.request.url?.absoluteString) }

    func testAScanSendsNothingUntilContinue() async {
        let setup = setup()
        setup.scanned(link(code: code))
        XCTAssertEqual(setup.step, .server)
        XCTAssertEqual(setup.address, testPairing.server)
        XCTAssertEqual(setup.scannedHost, "duomo.example.test")
        XCTAssertNil(setup.pending)
        XCTAssertTrue(sent.isEmpty)
        XCTAssertTrue(stored.isEmpty)
    }

    func testAClaimedTokenIsStored() async throws {
        StubServer.handler = { [claimed] _, _ in (200, claimed) }
        let setup = setup()
        setup.scanned(link(code: code))
        await submit(setup)
        XCTAssertEqual(stored, [testPairing])
        XCTAssertEqual(finished, [testPairing])
        XCTAssertEqual(sent, [testPairing.server + "/auth/claim"])
        let request = try XCTUnwrap(StubServer.requests.first)
        XCTAssertEqual(request.request.httpMethod, "POST")
        XCTAssertEqual(request.request.value(forHTTPHeaderField: "Content-Type"), "application/json")
        XCTAssertNil(request.request.value(forHTTPHeaderField: "Authorization"))
        XCTAssertEqual(try JSONSerialization.jsonObject(with: request.body) as? [String: String], ["code": code])
    }

    func testAnExpiredCodeStoresNothingAndIsDropped() async {
        StubServer.handler = { request, _ in
            request.url?.path == "/auth/claim" ? (404, "{}") : (200, #"{"mode":"token"}"#)
        }
        let setup = setup()
        setup.scanned(link(code: code))
        await submit(setup)
        XCTAssertEqual(setup.problem, .codeExpired)
        XCTAssertNil(setup.scannedHost)
        XCTAssertTrue(stored.isEmpty)
        XCTAssertTrue(finished.isEmpty)
        await submit(setup)
        XCTAssertEqual(setup.step, .token)
    }

    func testARedirectStoresNothingAndTheCodeGoesNowhereElse() async {
        StubServer.location = "https://elsewhere.example.test/auth/claim"
        StubServer.handler = { [claimed] request, _ in
            request.url?.host == "duomo.example.test" ? (307, "") : (200, claimed)
        }
        let setup = setup()
        setup.scanned(link(code: code))
        await submit(setup)
        XCTAssertEqual(setup.problem, .codeSignInPage)
        XCTAssertEqual(sent, [testPairing.server + "/auth/claim"])
        XCTAssertTrue(stored.isEmpty)
    }

    func testEveryOtherAnswerToACode() async {
        let check = ServerCheck(session: StubServer.session(), within: .milliseconds(100), pause: .milliseconds(10))
        let expected: [(Int, String, ClaimAnswer)] = [
            (200, "{}", .notDuomoGrid), (200, #"{"ingestToken":""}"#, .notDuomoGrid), (200, "<html>", .notDuomoGrid),
            (401, "", .signInPage), (403, "", .signInPage), (429, "", .noAnswer), (502, "", .noAnswer),
            (400, "", .notDuomoGrid),
        ]
        for (status, body, outcome) in expected {
            StubServer.handler = { _, _ in (status, body) }
            let answer = await check.claim(testPairing.server, code)
            XCTAssertEqual(answer, outcome, "\(status) \(body)")
        }
        StubServer.handler = nil
        let answer = await check.claim(testPairing.server, code)
        XCTAssertEqual(answer, .noAnswer)
    }

    func testAnEditedAddressSendsNoCode() async {
        StubServer.handler = { _, _ in (200, #"{"mode":"token"}"#) }
        let setup = setup()
        setup.scanned(link(code: code))
        setup.address = "https://other.example.test"
        XCTAssertNil(setup.scannedHost)
        await submit(setup)
        XCTAssertEqual(sent, ["https://other.example.test/auth/session"])

        // Not even back at the scanned address.
        setup.back()
        setup.address = testPairing.server
        await submit(setup)
        XCTAssertEqual(sent.last, testPairing.server + "/auth/session")
        XCTAssertTrue(StubServer.requests.allSatisfy { $0.body.isEmpty })
    }

    func testALinkWithoutACodeGoesOnAsATypedAddress() async {
        StubServer.handler = { _, _ in (200, #"{"mode":"proxy"}"#) }
        let setup = setup()
        setup.scanned(link())
        await submit(setup)
        XCTAssertEqual(sent, [testPairing.server + "/auth/session"])
        XCTAssertEqual(stored, [Pairing(server: testPairing.server, token: "")])
    }

    func testAForeignCodeIsRefusedAndDropsTheOneBefore() async {
        let setup = setup()
        setup.scanned(link(code: code))
        setup.scanned("https://example.test/")
        XCTAssertEqual(setup.problem, .notACode)
        XCTAssertNil(setup.scannedHost)
        XCTAssertTrue(sent.isEmpty)
    }

    func testALinkToAPairedAppReplacesNothingByItself() async {
        let setup = setup(paired: testPairing)
        setup.scanned(link("https://other.example.test", code: code))
        XCTAssertTrue(sent.isEmpty)
        XCTAssertTrue(stored.isEmpty)
        setup.cancel()
        XCTAssertEqual(finished, [nil])
        XCTAssertTrue(stored.isEmpty)
    }

    func testALinkOnTheTokenStepEmptiesTheFieldAndShowsTheServerStep() async {
        StubServer.handler = { _, _ in (200, #"{"mode":"token"}"#) }
        let setup = setup()
        setup.start()
        setup.address = testPairing.server
        await submit(setup)
        setup.token = "typed"
        setup.scanned(link("https://other.example.test"))
        XCTAssertEqual(setup.token, "")
        for _ in 0..<100 where setup.step == .token { await Task.yield() }
        XCTAssertEqual(setup.step, .server)
        XCTAssertEqual(setup.address, "https://other.example.test")
    }
}
