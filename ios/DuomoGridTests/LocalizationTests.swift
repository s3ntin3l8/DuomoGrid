import XCTest
@testable import DuomoShared

/// The String Catalogs, read from the sources: a Simulator sees the Mac's file system.
final class LocalizationTests: XCTestCase {
    private let ios = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()

    private func catalogs() throws -> [URL] {
        let files = try XCTUnwrap(FileManager.default.enumerator(at: ios, includingPropertiesForKeys: nil))
        return files.compactMap { $0 as? URL }.filter { $0.pathExtension == "xcstrings" }
    }

    /// Every `stringUnit` of one language, plural variations included.
    private func texts(_ node: Any?) -> [String] {
        guard let node = node as? [String: Any] else { return [] }
        if let unit = node["stringUnit"] as? [String: Any] {
            return [unit["state"] as? String == "translated" ? unit["value"] as? String ?? "" : ""]
        }
        return node.values.flatMap { texts($0) }
    }

    func testEveryKeyHasGermanText() throws {
        let found = try catalogs()
        XCTAssertEqual(Set(found.map(\.lastPathComponent)), ["Localizable.xcstrings", "InfoPlist.xcstrings"])
        for file in found {
            let object = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any]
            let strings = try XCTUnwrap(object?["strings"] as? [String: [String: Any]])
            XCTAssertFalse(strings.isEmpty)
            for (key, entry) in strings {
                let german = texts((entry["localizations"] as? [String: Any])?["de"])
                XCTAssertFalse(german.isEmpty || german.contains(""), "\(file.lastPathComponent): \(key)")
            }
        }
    }

    /// The sheet translates the refusals of `extract.js` by their sentence, so a changed sentence needs a new key.
    /// `CaptureSession.notLoaded` repeats one of them.
    func testTheTranslatedRefusalsAreStillThoseOfExtractScript() throws {
        let source = try repositoryFile("extension/extract.js")
        for reason in Refusal.fromExtractScript + [CaptureSession.notLoaded] {
            XCTAssertTrue(source.contains("\"\(reason)\""), reason)
        }
    }

    func testTheTranslatedVerdictsAreStillThoseOfTheServer() throws {
        let source = try repositoryFile("src/domain/analyze.ts")
        for verdict in ShareFigures.verdicts {
            XCTAssertTrue(source.contains("\"\(verdict)\""), verdict)
        }
    }

    /// These keys are built at run time, so a missing entry would show the English text without any error.
    func testEveryKeyLookedUpAtRunTimeIsInTheCatalog() throws {
        let file = ios.appendingPathComponent("Shared/Localizable.xcstrings")
        let object = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any]
        let strings = try XCTUnwrap(object?["strings"] as? [String: [String: Any]])
        for key in Refusal.known.union(ShareFigures.verdicts) {
            let german = texts((strings[key]?["localizations"] as? [String: Any])?["de"])
            XCTAssertFalse(german.isEmpty || german.contains(""), key)
        }
    }

    private func repositoryFile(_ path: String) throws -> String {
        try String(contentsOf: ios.deletingLastPathComponent().appendingPathComponent(path), encoding: .utf8)
    }
}
