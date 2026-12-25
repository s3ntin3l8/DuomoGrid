import XCTest
@testable import DuomoShared

/// The budget for the sheet's limit column, read from `GET /assumptions`.
final class ShareFetchTests: XCTestCase {
    override func setUp() {
        StubServer.reset()
    }

    private func budget(status: Int = 200, body: String) async -> Double? {
        StubServer.handler = { _, _ in (status, body) }
        return await ShareFetch.budget(testPairing, session: StubServer.session())
    }

    func testReadsTheMonthlyBudgetWithTheToken() async {
        let read = await budget(body: #"{"assumptions":{"monthlyBudgetEur":1650}}"#)
        XCTAssertEqual(read, 1650)
        let request = StubServer.requests.first?.request
        XCTAssertEqual(request?.url?.absoluteString, "https://duomo.example.test/assumptions")
        XCTAssertEqual(request?.value(forHTTPHeaderField: "Authorization"), "Bearer test-token")
    }

    func testAnUnusableAnswerGivesNoBudget() async {
        let answers: [(Int, String)] = [
            (401, #"{"assumptions":{"monthlyBudgetEur":1650}}"#),
            (200, "<html>Sign in</html>"),
            (200, #"{"assumptions":{"monthlyBudgetEur":null}}"#),
            (200, #"{"assumptions":{}}"#),
            (200, "[]"),
        ]
        for (status, body) in answers {
            let read = await budget(status: status, body: body)
            XCTAssertNil(read, "\(status) \(body)")
        }
    }
}
