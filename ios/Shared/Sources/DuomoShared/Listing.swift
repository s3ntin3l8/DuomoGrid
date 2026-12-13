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
        self.title = title.isEmpty ? "Listing" : title
        isRent = object["listingKind"] as? String == "rent"
        priceEur = (object[isRent ? "coldRentEur" : "priceEur"] as? NSNumber)?.doubleValue
        if let id = object["externalId"] as? String, !id.isEmpty {
            key = "\(object["source"] as? String ?? ""):\(id)"
        } else {
            key = String(decoding: body, as: UTF8.self)
        }
    }

    public var priceText: String {
        guard let priceEur else { return "price on request" }
        let format = NumberFormatter()
        format.locale = Locale(identifier: "de_DE")
        format.numberStyle = .decimal
        format.maximumFractionDigits = 0
        let number = format.string(from: NSNumber(value: priceEur)) ?? "\(Int(priceEur))"
        return isRent ? "\(number) € cold rent" : "\(number) €"
    }
}

/// What one run of `duomoExtract(document, location.href)` gave back.
public enum Extraction: Equatable, Sendable {
    case listing(Listing)
    case refused(String)

    public static let unreadable = "This page cannot be read."

    /// Parse the `JSON.stringify` of a `duomoExtract` result.
    public static func parse(_ json: String?) -> Extraction {
        guard let data = json?.data(using: .utf8),
              let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        else { return .refused(unreadable) }
        guard object["ok"] as? Bool == true else {
            return .refused(object["reason"] as? String ?? unreadable)
        }
        guard let raw = object["listing"] as? [String: Any],
              let body = try? JSONSerialization.data(withJSONObject: raw, options: [.sortedKeys, .withoutEscapingSlashes]),
              let listing = Listing(body: body)
        else { return .refused(unreadable) }
        return .listing(listing)
    }
}
