import Foundation

/// The reasons a page was not read. `extract.js`, the share web view's script and `CaptureSession` give them in
/// English; they are translated only where the sheet shows them.
public enum Refusal {
    /// The sentences the String Catalog knows. `LocalizationTests` fails when one of them leaves `extract.js`.
    static let fromExtractScript = [
        "Open a single listing on ImmoScout24 or Immowelt, not a results page.",
        "Open a single listing on ImmoScout24, Immowelt or baupilot.com, not a results page.",
        "Open a single building plot on baupilot.com. The browser extension can save all available plots of a development area.",
        "Open a development area page on baupilot.com.",
        "No plots found on this page.",
        "The portal says this listing is no longer online.",
    ]
    static let known = Set(fromExtractScript + [Extraction.unreadable, CaptureSession.notLoaded])

    /// A reason that is not known is shown as it came.
    public static func localized(_ reason: String) -> String {
        known.contains(reason) ? String(localized: String.LocalizationValue(reason)) : reason
    }
}
