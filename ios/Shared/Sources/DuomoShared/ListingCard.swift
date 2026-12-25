import Foundation

/// A captured listing as the share sheet draws it, read from what `extract.js` returned.
public struct ListingCard: Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        case buy, rent, plot
    }

    public let title: String
    public let kind: Kind
    /// Buy or rent, price, area and rooms. A value the page did not state is left out.
    public let facts: String
    /// The first photo with an https address.
    public let photoURL: URL?
    /// The exposé's own address.
    public let pageURL: URL?

    public init(listing: Listing) {
        let object = (try? JSONSerialization.jsonObject(with: listing.body)) as? [String: Any] ?? [:]
        let plot = object["propertyType"] as? String == "land"
        let kind: Kind = listing.isRent ? .rent : plot ? .plot : .buy
        title = listing.title
        self.kind = kind

        func number(_ key: String) -> Double? { (object[key] as? NSNumber)?.doubleValue }
        let area = number(plot ? "plotAreaM2" : "livingAreaM2")
        let rooms = number("rooms")
        let label = switch kind {
        case .buy: String(localized: "Buy")
        case .rent: String(localized: "Rent")
        case .plot: String(localized: "Plot")
        }
        var facts = [label, listing.priceText]
        if let area { facts.append("\(Listing.number(area, decimals: 2)) m²") }
        if let rooms {
            let count = Listing.number(rooms, decimals: 1)
            facts.append(rooms == 1 ? String(localized: "\(count) room") : String(localized: "\(count) rooms"))
        }
        self.facts = facts.joined(separator: " · ")

        let images = object["images"] as? [[String: Any]] ?? []
        photoURL = images.lazy
            .filter { $0["kind"] as? String == "photo" }
            .compactMap { ($0["url"] as? String).flatMap(URL.init(string:)) }
            .first { $0.scheme?.lowercased() == "https" }
        pageURL = (object["sourceUrl"] as? String).flatMap(URL.init(string:))
    }
}
