import XCTest

/// The app follows the phone's language: launched in German without a pairing, the setup screens are German.
final class GermanPairingTests: XCTestCase {
    func testTheWelcomeAndServerScreensAreGerman() throws {
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        app.launch()
        let start = app.buttons["Los geht's"]
        // A Simulator that is already paired opens the desk, which has no welcome screen to show.
        if !start.waitForExistence(timeout: 10) {
            try XCTSkipIf(app.buttons["Kopplung"].exists, "The Simulator is paired; delete the app and run again.")
        }
        XCTAssertTrue(app.staticTexts["Gemeinsam das richtige Zuhause finden"].exists)
        start.tap()

        XCTAssertTrue(app.staticTexts["Wo läuft dein DuomoGrid?"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.textFields["Serveradresse"].exists)
        XCTAssertTrue(app.buttons["Weiter"].exists)
    }
}
