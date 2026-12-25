import Foundation

/// Web origins (scheme, host, port). The token is only ever handed to the paired server's origin.
public enum Origins {
    private static let localHosts: Set<String> = ["localhost", "127.0.0.1"]

    /// `scheme://host[:port]` as `location.origin` writes it: lower case, the default port left out.
    /// Nil when the URL is not http(s).
    public static func origin(of url: URL?) -> String? {
        guard let url,
              let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https",
              var host = url.host(percentEncoded: true)?.lowercased(), !host.isEmpty
        else { return nil }
        if host.contains(":"), !host.hasPrefix("[") { host = "[\(host)]" }
        let standard = scheme == "https" ? 443 : 80
        guard let port = url.port, port != standard else { return "\(scheme)://\(host)" }
        return "\(scheme)://\(host):\(port)"
    }

    /// The same for the parts of a `WKSecurityOrigin`, where port 0 stands for the default.
    public static func origin(scheme: String, host: String, port: Int) -> String? {
        let name = host.contains(":") && !host.hasPrefix("[") ? "[\(host)]" : host
        return origin(of: URL(string: port == 0 ? "\(scheme)://\(name)" : "\(scheme)://\(name):\(port)"))
    }

    /// The server URL a user typed, as the origin to pair with, or nil when it cannot be paired. The desk calls the
    /// API at absolute paths, so the server sits at the root of its origin: no path, query, fragment or credentials.
    /// It must be https (the token travels as a header), except for a server on this device, for testing.
    public static func pairable(_ input: String) -> String? {
        var raw = input.trimmingCharacters(in: .whitespacesAndNewlines)
        while raw.hasSuffix("/") { raw.removeLast() }
        guard let url = URL(string: raw),
              let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              parts.path.isEmpty,
              let origin = origin(of: url)
        else { return nil }
        if origin.hasPrefix("https://") { return origin }
        return localHosts.contains(url.host()?.lowercased() ?? "") ? origin : nil
    }
}
