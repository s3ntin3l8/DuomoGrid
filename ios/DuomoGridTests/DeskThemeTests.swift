import UIKit
import XCTest
@testable import DuomoShared

final class DeskThemeTests: XCTestCase {
    private let light = UIColor(red: 0xfa / 255, green: 0xf7 / 255, blue: 0xf1 / 255, alpha: 1)
    private let dark = UIColor(red: 0x1f / 255, green: 0x1b / 255, blue: 0x16 / 255, alpha: 1)

    func testPicksTheContentForTheDeskSheets() {
        XCTAssertTrue(DeskTheme.needsDarkContent(on: light))
        XCTAssertFalse(DeskTheme.needsDarkContent(on: dark))
        XCTAssertTrue(DeskTheme.needsDarkContent(on: .white))
        XCTAssertFalse(DeskTheme.needsDarkContent(on: .black))
    }

    func testOnlyThePairedOriginSetsTheColor() {
        let server = "https://duomo.example.org"
        XCTAssertEqual(DeskTheme.color(dark, pageURL: URL(string: server + "/#/settings"), server: server), dark)
        XCTAssertNil(DeskTheme.color(dark, pageURL: URL(string: "https://auth.example.org/login"), server: server))
        XCTAssertNil(DeskTheme.color(dark, pageURL: nil, server: server))
        XCTAssertNil(DeskTheme.color(nil, pageURL: URL(string: server), server: server))
    }
}
