import Foundation

/// The way from the share sheet to one listing in the app: `duomogrid://listing/<id>`, which the app turns into the
/// desk address `#/listing/<id>`. Any app can open the link, so only a plain id is accepted.
public enum DeskLink {
    public static let scheme = "duomogrid"

    public static func appURL(listingId: String) -> URL? {
        isPlain(listingId) ? URL(string: "\(scheme)://listing/\(listingId)") : nil
    }

    public static func listingId(from url: URL) -> String? {
        guard url.scheme?.lowercased() == scheme, url.host() == "listing" else { return nil }
        let id = String(url.path().dropFirst())
        return isPlain(id) ? id : nil
    }

    public static func deskURL(server: String, listingId: String) -> URL? {
        isPlain(listingId) ? URL(string: "\(server)/#/listing/\(listingId)") : nil
    }

    private static func isPlain(_ id: String) -> Bool {
        id.range(of: "^[A-Za-z0-9_-]{1,64}$", options: .regularExpression) != nil
    }
}
