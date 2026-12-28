import Foundation

/// Downloaded files that are shown or shared and then deleted, each in a folder of its own, so that deleting one
/// never touches another.
public struct TemporaryFiles {
    /// The opened PDFs.
    public static var pdfs: TemporaryFiles { TemporaryFiles(name: "pdf") }
    /// The shortlist exports.
    public static var exports: TemporaryFiles { TemporaryFiles(name: "export") }

    private let directory: URL

    public init(directory: URL) {
        self.directory = directory
    }

    private init(name: String) {
        self.init(directory: FileManager.default.temporaryDirectory.appendingPathComponent(name, isDirectory: true))
    }

    func write(_ data: Data, name: String) throws -> URL {
        let folder = directory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(name)
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        return file
    }

    /// After the preview or the share sheet of `file` closed.
    public func remove(_ file: URL) {
        try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
    }

    /// At start: whatever an earlier run left behind.
    public func removeAll() {
        try? FileManager.default.removeItem(at: directory)
    }
}
