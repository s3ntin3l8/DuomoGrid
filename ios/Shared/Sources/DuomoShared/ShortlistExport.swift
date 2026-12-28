import Foundation
import WebKit

/// The shortlist export the desk asks the app to save, because a web view saves no blob link.
public enum ExportRequest {
    /// The name of the handler the desk calls; `web/src/nativeFiles.ts` uses the same one.
    public static let handlerName = "duomoExport"

    /// The format of a message, or nil when the message is refused: it must come from the main frame of the paired
    /// origin and be exactly one of the two export addresses.
    public static func format(server: String, origin: String?, isMainFrame: Bool, path: String) -> ExportFormat? {
        guard isMainFrame, origin == server else { return nil }
        return ExportFormat.allCases.first { $0.path == path }
    }
}

public enum ExportFormat: String, CaseIterable {
    case csv, json

    public var path: String { "/listings/export?format=\(rawValue)" }

    var mimeType: String { self == .csv ? "text/csv" : "application/json" }
}

/// Receives the desk's export and passes on only what `ExportRequest` accepts.
public final class ExportMessageHandler: NSObject, WKScriptMessageHandler {
    private let server: String
    private let save: (ExportFormat) -> Void

    public init(server: String, save: @escaping (ExportFormat) -> Void) {
        self.server = server
        self.save = save
    }

    public func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let frame = message.frameInfo
        let source = frame.securityOrigin
        let origin = Origins.origin(scheme: source.protocol, host: source.host, port: source.port)
        guard let path = message.body as? String,
              let format = ExportRequest.format(
                  server: server, origin: origin, isMainFrame: frame.isMainFrame, path: path
              )
        else { return }
        save(format)
    }
}

/// `GET <server><path of the format>` with the bearer token, into a temporary directory. No redirect is followed, so
/// the token reaches the paired server and nothing else.
public struct ExportDownload {
    private let pairing: Pairing
    private let session: URLSession
    private let files: TemporaryFiles

    public init(pairing: Pairing, session: URLSession = ServerSink.defaultSession, files: TemporaryFiles = .exports) {
        self.pairing = pairing
        self.session = session
        self.files = files
    }

    /// The stored file, named as the server names it, or nil when the server did not hand one out.
    public func fetch(_ format: ExportFormat) async -> URL? {
        guard !pairing.token.isEmpty, let url = URL(string: pairing.server + format.path) else { return nil }
        var request = URLRequest(url: url)
        request.setValue(format.mimeType, forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(pairing.token)", forHTTPHeaderField: "Authorization")
        guard let (data, response) = try? await session.data(for: request, delegate: NoRedirects()),
              let http = response as? HTTPURLResponse,
              http.statusCode == 200,
              http.mimeType?.lowercased() == format.mimeType
        else { return nil }
        return try? files.write(data, name: name(format, http.value(forHTTPHeaderField: "Content-Disposition")))
    }

    /// Only a name of the server's own shape is taken, so a header can never name another place.
    private func name(_ format: ExportFormat, _ disposition: String?) -> String {
        if let disposition,
           let found = disposition.firstMatch(of: #/filename="(duomogrid-[0-9]{4}-[0-9]{2}-[0-9]{2}\.(csv|json))"/#),
           found.output.2 == format.rawValue {
            return String(found.output.1)
        }
        return "duomogrid.\(format.rawValue)"
    }
}
