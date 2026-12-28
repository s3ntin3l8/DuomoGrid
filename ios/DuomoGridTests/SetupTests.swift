import XCTest
@testable import DuomoShared

@MainActor
final class SetupTests: XCTestCase {
    private var stored: [Pairing] = []
    private var cleared = 0
    private var finished: [Pairing?] = []

    override func setUp() async throws {
        StubServer.reset()
        stored = []
        cleared = 0
        finished = []
    }

    private func setup(paired: Pairing? = nil, storeFails: Bool = false) -> Setup {
        Setup(
            paired: paired,
            check: ServerCheck(session: StubServer.session(), within: .milliseconds(100), pause: .milliseconds(10)),
            store: { [unowned self] in
                if storeFails { throw KeychainError(status: -1) }
                stored.append($0)
            },
            clearWebData: { [unowned self] in cleared += 1 },
            settle: {},
            done: { [unowned self] in finished.append($0) }
        )
    }

    private func answer(session: String, pair: Int = 200) {
        StubServer.handler = { request, _ in
            request.url?.path == "/auth/session" ? (200, #"{"mode":"\#(session)"}"#) : (pair, "{}")
        }
    }

    private func connect(_ setup: Setup, to address: String) async {
        setup.start()
        setup.address = address
        setup.submitAddress()
        await setup.pending?.value
    }

    func testASignInPageStoresThePairingWithoutAToken() async {
        answer(session: "proxy")
        let setup = setup()
        XCTAssertEqual(setup.step, .welcome)
        await connect(setup, to: "duomo.example.test")
        let pairing = Pairing(server: testPairing.server, token: "")
        XCTAssertEqual(stored, [pairing])
        XCTAssertEqual(finished, [pairing])
    }

    func testAnAcceptedTokenIsStoredAndTheFieldEmptied() async {
        answer(session: "token")
        let setup = setup()
        await connect(setup, to: testPairing.server)
        XCTAssertEqual(setup.step, .token)
        XCTAssertTrue(stored.isEmpty)
        setup.token = " test-token "
        setup.submitToken()
        await setup.pending?.value
        XCTAssertEqual(stored, [testPairing])
        XCTAssertEqual(finished, [testPairing])
        XCTAssertEqual(setup.token, "")
    }

    func testARefusedTokenStoresNothing() async {
        answer(session: "token", pair: 401)
        let setup = setup()
        await connect(setup, to: testPairing.server)
        setup.token = "wrong"
        setup.submitToken()
        await setup.pending?.value
        XCTAssertEqual(setup.problem, .tokenRefused)
        XCTAssertFalse(setup.busy)
        XCTAssertTrue(stored.isEmpty)
        XCTAssertTrue(finished.isEmpty)
    }

    func testAFailedStoreIsReported() async {
        answer(session: "proxy")
        let setup = setup(storeFails: true)
        await connect(setup, to: testPairing.server)
        XCTAssertEqual(setup.problem, .notStored)
        XCTAssertTrue(finished.isEmpty)
        XCTAssertEqual(cleared, 0)
    }

    func testAnAddressThatCannotBePairedSendsNothing() async {
        let setup = setup()
        await connect(setup, to: "http://duomo.example.test")
        XCTAssertEqual(setup.problem, .badAddress)
        XCTAssertTrue(StubServer.requests.isEmpty)
    }

    func testCancelDropsALateAnswer() async {
        StubServer.handler = { _, _ in
            Thread.sleep(forTimeInterval: 0.2)
            return (200, #"{"mode":"proxy"}"#)
        }
        let setup = setup(paired: testPairing)
        setup.address = "https://other.example.test"
        setup.submitAddress()
        XCTAssertTrue(setup.busy)
        setup.cancel()
        await setup.pending?.value
        XCTAssertTrue(stored.isEmpty)
        XCTAssertEqual(finished, [nil])
    }

    func testBackAndATypedAddressDropTheRequest() async {
        answer(session: "proxy")
        let setup = setup()
        setup.start()
        setup.address = testPairing.server
        setup.submitAddress()
        setup.back()
        await setup.pending?.value
        XCTAssertEqual(setup.step, .welcome)

        setup.start()
        setup.submitAddress()
        setup.address = "https://other.example.test"
        XCTAssertFalse(setup.busy)
        await setup.pending?.value
        XCTAssertTrue(stored.isEmpty)
        XCTAssertTrue(finished.isEmpty)
    }

    func testBackDropsALateTokenAnswer() async {
        StubServer.handler = { request, _ in
            guard request.url?.path == "/auth/pair" else { return (200, #"{"mode":"token"}"#) }
            Thread.sleep(forTimeInterval: 0.2)
            return (200, "{}")
        }
        let setup = setup()
        await connect(setup, to: testPairing.server)
        setup.token = "test-token"
        setup.submitToken()
        XCTAssertTrue(setup.busy)
        setup.back()
        await setup.pending?.value
        XCTAssertTrue(stored.isEmpty)
        XCTAssertTrue(finished.isEmpty)
    }

    func testATokenSubmittedWhileGoingBackKeepsTheTokenStep() async throws {
        answer(session: "token", pair: 401)
        var release: CheckedContinuation<Void, Never>?
        let setup = Setup(
            paired: nil,
            check: ServerCheck(session: StubServer.session()),
            store: { [unowned self] in stored.append($0) },
            clearWebData: {},
            settle: { await withCheckedContinuation { release = $0 } },
            done: { _ in }
        )
        await connect(setup, to: testPairing.server)
        setup.token = "typed"
        setup.back()
        for _ in 0..<100 where release == nil { await Task.yield() }
        let settling = try XCTUnwrap(release, "Back did not wait for the emptied field")
        StubServer.handler = { _, _ in
            Thread.sleep(forTimeInterval: 0.2)
            return (401, "{}")
        }
        setup.token = "again"
        setup.submitToken()
        settling.resume()
        for _ in 0..<100 { await Task.yield() }
        XCTAssertEqual(setup.step, .token)
        await setup.pending?.value
        XCTAssertEqual(setup.problem, .tokenRefused)
    }

    func testBackFromTheTokenStepEmptiesTheFieldFirst() async {
        answer(session: "token")
        let setup = setup()
        await connect(setup, to: testPairing.server)
        setup.token = "typed"
        setup.back()
        XCTAssertEqual(setup.token, "")
        for _ in 0..<100 where setup.step == .token { await Task.yield() }
        XCTAssertEqual(setup.step, .server)
    }

    func testTheSameOriginKeepsTheWebDataAndAnotherDeletesIt() async {
        let same = Pairing(server: testPairing.server, token: "new")
        let other = Pairing(server: "https://other.example.test", token: "")
        XCTAssertFalse(Setup.clearsWebData(paired: testPairing, new: same))
        XCTAssertTrue(Setup.clearsWebData(paired: testPairing, new: other))
        XCTAssertFalse(Setup.clearsWebData(paired: nil, new: other))

        answer(session: "proxy")
        await connect(setup(paired: testPairing), to: testPairing.server)
        XCTAssertEqual(cleared, 0)
        await connect(setup(paired: testPairing), to: other.server)
        XCTAssertEqual(cleared, 1)
    }

    func testEnterATokenInsteadOnlyForThePairedServerWithASignInPage() async {
        answer(session: "proxy")
        let setup = setup(paired: testPairing)
        XCTAssertFalse(setup.offersTokenInstead)
        await setup.askPairedServer()
        XCTAssertTrue(setup.offersTokenInstead)
        setup.address = "https://other.example.test"
        XCTAssertFalse(setup.offersTokenInstead)
        setup.address = "duomo.example.test"
        setup.enterTokenInstead()
        XCTAssertEqual(setup.step, .token)
        XCTAssertTrue(setup.tokenInstead)
    }
}
