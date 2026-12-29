import Foundation

/// What the desk's "Connect a phone" QR code holds: `duomogrid://pair?server=<origin>[&code=<one-time code>]`.
/// The scanner reads it, and so does the Camera app, which opens the app with it. Any website can open such a link
/// too, so parsing one connects nothing.
public struct PairLink: Equatable, Sendable, CustomStringConvertible {
    public let server: String
    public let code: String?

    /// Whether an opened URL is meant as a pair link, valid or not.
    public static func isAddressed(_ url: URL) -> Bool {
        url.scheme?.lowercased() == DeskLink.scheme && url.host()?.lowercased() == "pair"
    }

    /// Nil for anything that is not such a link, including one with a parameter twice or one not known here.
    public init?(_ text: String) {
        guard let parts = URLComponents(string: text),
              parts.scheme?.lowercased() == DeskLink.scheme, parts.host?.lowercased() == "pair",
              parts.user == nil, parts.password == nil, parts.port == nil, parts.fragment == nil, parts.path.isEmpty,
              let items = parts.queryItems
        else { return nil }
        var values: [String: String] = [:]
        for item in items {
            guard ["server", "code"].contains(item.name), values[item.name] == nil, let value = item.value
            else { return nil }
            values[item.name] = value
        }
        guard let typed = values["server"], let server = Origins.pairable(typed) else { return nil }
        // `\z`, because `$` would also let a trailing line break through.
        if let code = values["code"], code.range(of: #"^[A-Za-z0-9_-]{43}\z"#, options: .regularExpression) == nil {
            return nil
        }
        self.server = server
        code = values["code"]
    }

    /// The code is as good as the token for five minutes, so it stays out of anything that prints this.
    public var description: String { "PairLink(\(server))" }
}
