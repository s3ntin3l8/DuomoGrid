import XCTest
@testable import DuomoShared

final class ServerProbeTests: XCTestCase {
    override func setUp() {
        StubServer.reset()
    }

    @discardableResult
    private func reach(within limit: Duration) async -> (Data, URLResponse)? {
        let request = URLRequest(url: URL(string: testPairing.server + "/auth/session")!)
        return await ServerProbe.reach(
            request, within: limit, pause: .milliseconds(10), session: StubServer.session()
        )
    }

    func testAnAnswerIsReturnedAfterOneRequest() async {
        StubServer.handler = { _, _ in (200, "{}") }
        let answer = await reach(within: .seconds(5))
        XCTAssertEqual((answer?.1 as? HTTPURLResponse)?.statusCode, 200)
        XCTAssertEqual(StubServer.requests.count, 1)
    }

    func testRetriesUntilTheDeadline() async {
        // The second request answers, under a limit that a slow first request does not use up.
        StubServer.handler = { _, _ in
            if StubServer.requests.count == 1 { throw URLError(.notConnectedToInternet) }
            return (200, "{}")
        }
        await reach(within: .seconds(60))
        XCTAssertEqual(StubServer.requests.count, 2)

        // When every request fails, the deadline ends the retries.
        StubServer.reset()
        let started = ContinuousClock.now
        let answer = await reach(within: .milliseconds(200))
        XCTAssertNil(answer)
        XCTAssertLessThan(ContinuousClock.now - started, .seconds(5))
    }

    func testTheDeadlineBoundsSlowAttempts() async {
        StubServer.handler = { _, _ in
            Thread.sleep(forTimeInterval: 0.1)
            throw URLError(.timedOut)
        }
        let started = ContinuousClock.now
        await reach(within: .milliseconds(200))
        XCTAssertLessThan(ContinuousClock.now - started, .seconds(1))
    }

    func testStopsWhenCancelled() async {
        let probe = Task { await reach(within: .seconds(60)) != nil }
        probe.cancel()
        let started = ContinuousClock.now
        _ = await probe.value
        XCTAssertLessThan(ContinuousClock.now - started, .seconds(5))
    }
}
