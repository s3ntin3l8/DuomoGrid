import Foundation
import UniformTypeIdentifiers

/// What the share sheet handed over, in order of preference: Safari's preprocessing result, a URL, plain text.
public enum SharedPayload: Equatable {
    /// Safari ran `extract.js` on the open page already.
    case page(Extraction)
    /// A portal app shared a link: load it, then run `extract.js`.
    case link(URL)
    /// Nothing that can be saved, with what to tell the user.
    case unusable(String)

    public static var noPortalLink: String {
        String(localized: "No ImmoScout24, Immowelt or baupilot.com link in the shared text. Nothing was saved.")
    }

    public static func read(_ providers: [NSItemProvider]) async -> SharedPayload {
        if let result = await preprocessingResult(providers) { return .page(Extraction.parse(result)) }
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
            let item = await item(provider, .url)
            if let url = (item as? URL) ?? text(item).flatMap(URL.init(string:)),
               url.scheme?.lowercased() == "https" || url.scheme?.lowercased() == "http" {
                return .link(url)
            }
        }
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
            if let text = text(await item(provider, .plainText)), let url = PortalLink.first(in: text) {
                return .link(url)
            }
        }
        return .unusable(noPortalLink)
    }

    private static func preprocessingResult(_ providers: [NSItemProvider]) async -> String? {
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.propertyList.identifier) {
            let dictionary = await item(provider, .propertyList) as? NSDictionary
            let results = dictionary?[NSExtensionJavaScriptPreprocessingResultsKey] as? NSDictionary
            if let result = results?["result"] as? String { return result }
        }
        return nil
    }

    private static func item(_ provider: NSItemProvider, _ type: UTType) async -> NSSecureCoding? {
        await withCheckedContinuation { continuation in
            provider.loadItem(forTypeIdentifier: type.identifier, options: nil) { item, _ in
                continuation.resume(returning: item)
            }
        }
    }

    private static func text(_ item: NSSecureCoding?) -> String? {
        (item as? String) ?? (item as? Data).flatMap { String(data: $0, encoding: .utf8) }
    }
}
