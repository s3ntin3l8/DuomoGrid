import XCTest

/// The shipped Info.plists: what the share sheet offers, and under which name.
final class PropertyListTests: XCTestCase {
    private func shareExtension() throws -> Bundle {
        let url = try XCTUnwrap(Bundle.main.builtInPlugInsURL).appendingPathComponent("ShareExtension.appex")
        return try XCTUnwrap(Bundle(url: url))
    }

    func testTheActivationRule() throws {
        let info = try XCTUnwrap(shareExtension().infoDictionary?["NSExtension"] as? [String: Any])
        let attributes = try XCTUnwrap(info["NSExtensionAttributes"] as? [String: Any])
        XCTAssertEqual(attributes["NSExtensionActivationRule"] as? NSDictionary, [
            "NSExtensionActivationSupportsText": true,
            "NSExtensionActivationSupportsWebPageWithMaxCount": 1,
            "NSExtensionActivationSupportsWebURLWithMaxCount": 1,
        ])
        XCTAssertEqual(attributes["NSExtensionJavaScriptPreprocessingFile"] as? String, "Preprocess")
    }

    func testTheCameraTextIsInTheBuiltApp() throws {
        let text = try XCTUnwrap(Bundle.main.infoDictionary?["NSCameraUsageDescription"] as? String)
        XCTAssertEqual(text, "Photos you take for a listing are sent to your household's own DuomoGrid server. The camera also scans the QR code that connects this phone.")
    }

    func testTheNameIsDuomoGrid() throws {
        XCTAssertEqual(Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String, "DuomoGrid")
        XCTAssertEqual(try shareExtension().object(forInfoDictionaryKey: "CFBundleDisplayName") as? String, "DuomoGrid")
    }
}
