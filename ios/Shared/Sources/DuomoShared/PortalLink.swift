import Foundation

/// The ImmoScout24 app shares only plain text with the exposé link inside, often wrapped in prose.
public enum PortalLink {
    private static let portals = ["immobilienscout24.de", "immowelt.de", "baupilot.com"]

    /// The first http(s) link in `text` that points at ImmoScout24, Immowelt or baupilot.com, or nil.
    public static func first(in text: String) -> URL? {
        guard let pattern = try? NSRegularExpression(pattern: #"https?://[^\s<>"']+"#, options: .caseInsensitive)
        else { return nil }
        let range = NSRange(text.startIndex..., in: text)
        for match in pattern.matches(in: text, range: range) {
            guard let found = Range(match.range, in: text) else { continue }
            var candidate = String(text[found])
            // Prose may end a sentence, or close a bracket, right after the link.
            while let last = candidate.last, ".,;:!?)]}".contains(last) { candidate.removeLast() }
            if let url = URL(string: candidate), isPortal(url) { return url }
        }
        return nil
    }

    static func isPortal(_ url: URL) -> Bool {
        guard let host = url.host()?.lowercased() else { return false }
        return portals.contains { host == $0 || host.hasSuffix(".\($0)") }
    }
}
