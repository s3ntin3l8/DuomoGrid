import XCTest

/// The app follows the phone's language: launched in German, the pairing screen is German.
final class GermanPairingTests: XCTestCase {
    func testThePairingScreenIsGerman() {
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        app.launch()
        // A Simulator that is already paired opens the desk; its button leads back to the pairing screen.
        let edit = app.buttons["Kopplung"]
        if !app.navigationBars["DuomoGrid koppeln"].waitForExistence(timeout: 10), edit.exists { edit.tap() }

        XCTAssertTrue(app.navigationBars["DuomoGrid koppeln"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Koppeln"].exists)
        XCTAssertTrue(app.secureTextFields["Ingest-Token (optional)"].exists)
        let footer = NSPredicate(format: "label BEGINSWITH %@", "DuomoGrid-Server und dessen INGEST_TOKEN")
        XCTAssertTrue(app.staticTexts.matching(footer).firstMatch.exists)
    }
}
