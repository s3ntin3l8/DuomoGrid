import XCTest
@testable import DuomoShared

final class CaptureSessionTests: XCTestCase {
    private var time = Date(timeIntervalSince1970: 0)

    private func session() -> CaptureSession {
        CaptureSession { [unowned self] in time }
    }

    func testRetriesForTwentySecondsThenGivesUp() {
        var capture = session()
        capture.pageStarted()
        XCTAssertTrue(capture.pageFinished())
        XCTAssertFalse(capture.pageFinished(), "one loop only")
        XCTAssertTrue(capture.beginEvaluation())
        XCTAssertEqual(capture.result(.refused("not yet"), manual: false), .retry)
        time += 20
        XCTAssertTrue(capture.beginEvaluation())
        XCTAssertEqual(capture.result(.refused("not yet"), manual: false), .gaveUp("not yet"))
        XCTAssertFalse(capture.isLooping)
    }

    func testAListingIsHandedOutOnceUnlessTheSaveIsRejected() {
        var capture = session()
        XCTAssertTrue(capture.beginEvaluation())
        XCTAssertFalse(capture.beginEvaluation(), "one evaluation at a time")
        XCTAssertEqual(capture.result(.listing(listing()), manual: true), .save(listing()))
        XCTAssertFalse(capture.beginEvaluation())
        capture.saveRejected()
        XCTAssertTrue(capture.beginEvaluation())
    }
}
