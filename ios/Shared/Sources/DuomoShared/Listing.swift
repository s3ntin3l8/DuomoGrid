import Foundation

/// One captured listing: `result.listing` from `duomoExtract`, as JSON. The bytes are posted unchanged.
public struct Listing: Equatable, Sendable {
    public let body: Data
    public let title: String
    /// The asking price, or the cold rent of a rental. Nil when the exposé has none.
    public let priceEur: Double?
    public let isRent: Bool
    /// `source:externalId`, the server's upsert identity. The body itself when there is no id.
    public let key: String

    public init?(body: Data) {
        guard let object = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any] else { return nil }
        self.body = body
        let title = object["title"] as? String ?? ""
        self.title = title.isEmpty ? String(localized: "Listing") : title
        isRent = object["listingKind"] as? String == "rent"
        priceEur = (object[isRent ? "coldRentEur" : "priceEur"] as? NSNumber)?.doubleValue
        if let id = object["externalId"] as? String, !id.isEmpty {
            key = "\(object["source"] as? String ?? ""):\(id)"
        } else {
            key = String(decoding: body, as: UTF8.self)
        }
    }

    public var priceText: String {
        guard let priceEur else { return String(localized: "price on request") }
        return isRent ? String(localized: "\(Listing.euros(priceEur)) cold rent") : Listing.euros(priceEur)
    }

    /// Whole euros, grouped as the mockups write them.
    public static func euros(_ value: Double) -> String {
        "\(number(value, decimals: 0)) €"
    }

    static func number(_ value: Double, decimals: Int) -> String {
        let format = NumberFormatter()
        format.locale = Locale(identifier: "de_DE")
        format.numberStyle = .decimal
        format.maximumFractionDigits = decimals
        return format.string(from: NSNumber(value: value)) ?? "\(value)"
    }
}

/// The available plots of a baupilot.com development-area page. Saved only on a press.
public struct Area: Equatable, Sendable {
    public let title: String
    /// Each in the form of a single captured listing.
    public let listings: [Listing]
    /// Plots that are reserved, sold or otherwise unavailable.
    public let skipped: Int
}

/// A listing the portal says is gone. `identity` is the body of `POST /listings/offline`, as JSON. Nothing of the page
/// is saved.
public struct GoneListing: Equatable, Sendable {
    public let identity: Data
    public let reason: String
}

/// What one run of `duomoExtract`, or of `duomoExtractArea` on an area page, gave back.
public enum Extraction: Equatable, Sendable {
    case listing(Listing)
    case area(Area)
    case gone(GoneListing)
    case refused(String)

    public static let unreadable = "This page cannot be read."

    /// Parse the `JSON.stringify` of a `duomoExtract` or `duomoExtractArea` result.
    public static func parse(_ json: String?) -> Extraction {
        guard let data = json?.data(using: .utf8),
              let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        else { return .refused(unreadable) }
        if object["offline"] as? Bool == true {
            let identity = object.filter { ["source", "externalId", "sourceUrl"].contains($0.key) }
            let options: JSONSerialization.WritingOptions = [.sortedKeys, .withoutEscapingSlashes]
            guard let body = try? JSONSerialization.data(withJSONObject: identity, options: options) else {
                return .refused(unreadable)
            }
            return .gone(GoneListing(identity: body, reason: object["reason"] as? String ?? unreadable))
        }
        guard object["ok"] as? Bool == true else {
            return .refused(object["reason"] as? String ?? unreadable)
        }
        if let plots = object["listings"] as? [[String: Any]] {
            return .area(Area(
                title: object["title"] as? String ?? "",
                listings: plots.compactMap(listing),
                skipped: object["skipped"] as? Int ?? 0
            ))
        }
        guard let raw = object["listing"] as? [String: Any], let listing = listing(raw) else {
            return .refused(unreadable)
        }
        return .listing(listing)
    }

    private static func listing(_ raw: [String: Any]) -> Listing? {
        let options: JSONSerialization.WritingOptions = [.sortedKeys, .withoutEscapingSlashes]
        return (try? JSONSerialization.data(withJSONObject: raw, options: options)).flatMap { Listing(body: $0) }
    }
}
