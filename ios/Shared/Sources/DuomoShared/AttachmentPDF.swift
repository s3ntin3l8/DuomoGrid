import Foundation
import WebKit

/// A PDF the desk asks the app to open, because a web view cannot show one from a protected address.
public enum PdfRequest {
    /// The name of the handler the desk calls; `web/src/nativeFiles.ts` uses the same one.
    public static let handlerName = "duomoPdf"

    /// The attachment id of a message, or nil when the message is refused: it must come from the main frame of the
    /// paired origin and be exactly `/listings/<uuid>/attachments/<uuid>`, with no origin, query, fragment or further
    /// segment.
    public static func attachmentId(server: String, origin: String?, isMainFrame: Bool, path: String) -> String? {
        let uuid = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
        guard isMainFrame, origin == server,
              let pattern = try? Regex("/listings/\(uuid)/attachments/\(uuid)"),
              (try? pattern.wholeMatch(in: path)) != nil
        else { return nil }
        return String(path.suffix(36))
    }
}

/// Receives the desk's "open this PDF" and passes on only what `PdfRequest` accepts.
public final class PdfMessageHandler: NSObject, WKScriptMessageHandler {
    private let server: String
    private let open: (_ path: String, _ attachmentId: String) -> Void

    public init(server: String, open: @escaping (_ path: String, _ attachmentId: String) -> Void) {
        self.server = server
        self.open = open
    }

    public func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let frame = message.frameInfo
        let source = frame.securityOrigin
        let origin = Origins.origin(scheme: source.protocol, host: source.host, port: source.port)
        guard let path = message.body as? String,
              let id = PdfRequest.attachmentId(
                  server: server, origin: origin, isMainFrame: frame.isMainFrame, path: path
              )
        else { return }
        open(path, id)
    }
}

/// `GET <server><path>` with the bearer token, into a temporary directory. No redirect is followed, so the token
/// reaches the paired server and nothing else. It goes into that header and nowhere else.
public struct PdfDownload {
    private let pairing: Pairing
    private let session: URLSession
    private let files: PdfFiles

    public init(pairing: Pairing, session: URLSession = ServerSink.defaultSession, files: PdfFiles = PdfFiles()) {
        self.pairing = pairing
        self.session = session
        self.files = files
    }

    /// The stored file, or nil when the server did not hand out a PDF. `path` has passed `PdfRequest`.
    public func fetch(path: String, attachmentId: String) async -> URL? {
        guard !pairing.token.isEmpty, let url = URL(string: pairing.server + path) else { return nil }
        var request = URLRequest(url: url)
        request.setValue("application/pdf", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(pairing.token)", forHTTPHeaderField: "Authorization")
        guard let (data, response) = try? await session.data(for: request, delegate: NoRedirects()),
              let http = response as? HTTPURLResponse,
              http.statusCode == 200,
              http.mimeType?.lowercased() == "application/pdf"
        else { return nil }
        return try? files.write(data, name: "\(attachmentId).pdf")
    }
}

/// The opened PDFs, each in a folder of its own, so that deleting one never touches another.
public struct PdfFiles {
    private let directory: URL

    public init(directory: URL = FileManager.default.temporaryDirectory.appendingPathComponent("pdf", isDirectory: true)) {
        self.directory = directory
    }

    func write(_ data: Data, name: String) throws -> URL {
        let folder = directory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(name)
        try data.write(to: file, options: [.atomic, .completeFileProtection])
        return file
    }

    /// After the preview of `file` closed.
    public func remove(_ file: URL) {
        try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
    }

    /// At start: whatever an earlier run left behind.
    public func removeAll() {
        try? FileManager.default.removeItem(at: directory)
    }
}
