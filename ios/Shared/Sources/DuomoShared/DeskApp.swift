import Foundation
import WebKit

/// What the desk says to the app.
public enum DeskMessage: String, CaseIterable, Sendable {
    /// The desk itself is on screen, past every sign-in card.
    case ready
    /// A sign-in card of the desk is on screen instead.
    case gate
    /// The user wants another server or token.
    case changeConnection
}

/// The desk's bridge (`web/src/nativeApp.ts`): it posts to the handler `duomoApp`, and the app answers with a
/// `duomo:app` event.
public enum DeskApp {
    public static let handlerName = "duomoApp"

    /// The message, or nil when it is refused: it must come from the main frame of the paired origin and be a JSON
    /// object whose `type` is one of the three.
    public static func message(server: String, origin: String?, isMainFrame: Bool, body: Any) -> DeskMessage? {
        guard isMainFrame, origin == server,
              let text = body as? String,
              let object = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any],
              let type = object["type"] as? String
        else { return nil }
        return DeskMessage(rawValue: type)
    }

    /// The answer. It does nothing on another origin than `server`'s, should the page have changed since the app
    /// looked. It never holds the token.
    public static func script(server: String, version: String, waiting: Int) -> String {
        let detail: [String: Any] = ["platform": "ios", "version": version, "server": server, "waiting": waiting]
        let data = (try? JSONSerialization.data(withJSONObject: detail, options: .sortedKeys)) ?? Data("{}".utf8)
        let origin = DeskToken.literal(Origins.origin(of: URL(string: server)) ?? "")
        return "(function(){if(window.location.origin!==\(origin))return;" +
            "window.dispatchEvent(new CustomEvent(\"duomo:app\",{detail:\(String(decoding: data, as: UTF8.self))}));})();"
    }
}

/// Receives the desk's messages and passes on only what `DeskApp` accepts.
public final class DeskAppMessageHandler: NSObject, WKScriptMessageHandler {
    private let server: String
    private let heard: (DeskMessage) -> Void

    public init(server: String, heard: @escaping (DeskMessage) -> Void) {
        self.server = server
        self.heard = heard
    }

    public func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let frame = message.frameInfo
        let source = frame.securityOrigin
        let origin = Origins.origin(scheme: source.protocol, host: source.host, port: source.port)
        guard let said = DeskApp.message(
            server: server, origin: origin, isMainFrame: frame.isMainFrame, body: message.body
        ) else { return }
        heard(said)
    }
}
