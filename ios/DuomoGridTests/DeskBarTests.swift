import XCTest
@testable import DuomoShared

final class DeskBarTests: XCTestCase {
    private func loaded(paired: Bool = true) -> DeskBar {
        var bar = DeskBar(now: 100)
        bar.committed(paired: paired, now: 101)
        bar.finished(paired: paired, now: 102)
        return bar
    }

    private func visible(_ bar: DeskBar, _ now: TimeInterval, notice: Bool = false) -> Bool {
        bar.visible(now: now, notice: notice)
    }

    func testDoesNotShowDuringANormalStart() {
        var bar = DeskBar(now: 100)
        XCTAssertFalse(visible(bar, 100))
        bar.committed(paired: true, now: 101)
        XCTAssertFalse(visible(bar, 101))
        bar.heard(.ready)
        bar.finished(paired: true, now: 102)
        XCTAssertFalse(visible(bar, 1_000))
        XCTAssertNil(bar.dueIn(now: 102))
    }

    func testShowsFiveSecondsAfterALoadWithoutReady() {
        let bar = loaded()
        XCTAssertFalse(visible(bar, 106.9))
        XCTAssertEqual(bar.dueIn(now: 104), 3)
        XCTAssertTrue(visible(bar, 107))
        XCTAssertNil(bar.dueIn(now: 107))
    }

    func testOnlyTheFirstEndOfTheLoadCounts() {
        var bar = loaded()
        bar.finished(paired: true, now: 106)
        XCTAssertTrue(visible(bar, 107))
    }

    func testAPageThatNeverLoadsGetsLonger() {
        let bar = DeskBar(now: 100)
        XCTAssertFalse(visible(bar, 114.9))
        XCTAssertTrue(visible(bar, 115))
    }

    func testReadyHidesItAgain() {
        var bar = loaded()
        bar.heard(.ready)
        XCTAssertFalse(visible(bar, 200))
    }

    func testShowsOnTheGateUntilReady() {
        var bar = loaded()
        bar.heard(.gate)
        XCTAssertTrue(visible(bar, 102))
        bar.heard(.changeConnection)
        XCTAssertTrue(visible(bar, 102))
        bar.heard(.ready)
        XCTAssertFalse(visible(bar, 102))
    }

    func testShowsAtOnceOnAnotherOrigin() {
        XCTAssertTrue(visible(loaded(paired: false), 102))
    }

    func testShowsWhileTheNoticeIsShown() {
        var bar = loaded()
        bar.heard(.ready)
        XCTAssertTrue(visible(bar, 102, notice: true))
    }

    func testAnotherPageForgetsWhatTheLastOneSaid() {
        var bar = loaded()
        bar.heard(.ready)
        bar.committed(paired: true, now: 200)
        bar.finished(paired: true, now: 201)
        XCTAssertTrue(visible(bar, 206))
    }
}
