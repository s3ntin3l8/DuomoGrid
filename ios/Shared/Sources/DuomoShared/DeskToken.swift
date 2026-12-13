import Foundation

/// The script that hands the token to the desk as `localStorage["duomo.token"]`, so the desk uses bearer mode.
public enum DeskToken {
    public static let key = "duomo.token"

    /// Runs at document start in every page the web view loads, and does nothing unless that page is on the paired
    /// server's origin.
    public static func script(for pairing: Pairing) -> String {
        "if (window.location.origin === \(literal(pairing.server))) {" +
            " try { window.localStorage.setItem(\(literal(key)), \(literal(pairing.token))); } catch (e) {} }"
    }

    private static func literal(_ value: String) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed)) ?? Data("\"\"".utf8)
        return String(decoding: data, as: UTF8.self)
    }
}
